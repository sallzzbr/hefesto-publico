import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const reversao = 'Restaure o valor anterior ou remova a entrada se ela foi criada para o teste.';
const normalizar = texto => (texto.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).join(' ');

const reversaoPlugin = 'Desabilitar afeta o pacote inteiro, incluindo as outras skills e componentes. ' + reversao;
const gatilhoBloqueado = 'bloqueado na configuração lida';
const ativacao = 'desconhecida';

function stringToml(valor) {
  const texto = valor.match(/^("(?:[^"\\]|\\.)*"|'[^']*')\s*(?:#.*)?$/)?.[1];
  if (!texto) return undefined;
  if (texto.startsWith("'")) return texto.slice(1, -1);
  try { return JSON.parse(texto); } catch { return undefined; }
}

// Subconjunto das tabelas gravadas pelo CLI. Outras formas exigem confirmação no cliente.
function declaracoesCodex(raw, caminho) {
  const plugins = new Map(), projetos = new Map(), skills = [];
  let secao, skill, multilinha;
  let temListaSkills = false, listaSkillsIncompleta = false, tabelaSkills = false;
  for (const linha of (raw || '').split(/\r?\n/)) {
    if (multilinha) {
      if (linha.includes(multilinha)) multilinha = undefined;
      continue;
    }
    const longa = linha.match(/^\s*[^#=]+=[ \t]*("""|''')/);
    if (longa) {
      if (!linha.slice(longa.index + longa[0].length).includes(longa[1])) multilinha = longa[1];
      continue;
    }
    if (/^\s*\[/.test(linha)) {
      secao = linha.match(/^\s*\[\s*(plugins|projects)\s*\.\s*("(?:[^"\\]|\\.)*"|'[^']*')\s*\]\s*(?:#.*)?$/);
      if (secao?.[1] === 'projects') projetos.set(stringToml(secao[2]), undefined);
      tabelaSkills = /^\s*\[\s*skills\s*\]\s*(?:#.*)?$/.test(linha);
      skill = /^\s*\[\[\s*skills\s*\.\s*config\s*\]\]\s*(?:#.*)?$/.test(linha) ? {} : undefined;
      if (skill) { skills.push(skill); temListaSkills = true; }
      continue;
    }
    const configSkills = tabelaSkills && linha.match(/^\s*(?:config|"config"|'config')\s*=\s*(.*)$/);
    if (configSkills) {
      temListaSkills = true;
      listaSkillsIncompleta = !/^\[\s*\]\s*(?:#.*)?$/.test(configSkills[1]);
    }
    const campo = linha.match(/^\s*(enabled|trust_level|path|name)\s*=\s*(.+)$/);
    if (!campo) continue;
    const [, chave, rawValor] = campo;
    const flag = rawValor.match(/^(true|false)\s*(?:#.*)?$/)?.[1];
    if (skill) {
      if (chave === 'enabled' && flag) skill.valorDeclarado = flag === 'true';
      if (chave === 'path' || chave === 'name') skill[chave] = stringToml(rawValor);
    } else if (secao?.[1] === 'plugins' && chave === 'enabled' && flag) {
      const id = stringToml(secao[2]);
      if (id) plugins.set(id, { caminho, chave: 'plugins."' + id + '".enabled', valorDeclarado: flag === 'true', reversao: reversaoPlugin });
    } else if (secao?.[1] === 'projects' && chave === 'trust_level') {
      projetos.set(stringToml(secao[2]), stringToml(rawValor));
    }
  }
  return { caminho, plugins, projetos, skills: listaSkillsIncompleta ? [] : skills.filter(s =>
    typeof s.valorDeclarado === 'boolean' && Boolean(s.path) !== Boolean(s.name)), temListaSkills, listaSkillsIncompleta };
}

function nomeQualificado(skill) {
  return skill.plugin ? skill.plugin + ':' + skill.nome : skill.nome;
}

function resumoCandidata({ runtime, nome, caminho, estado, plugin, versao, gatilhoPorDescricao }) {
  return { runtime, nome, caminho, estado, plugin, versao, gatilhoPorDescricao, ativacao };
}

export function compararPedidos(skills, pedidos) {
  const descricoes = skills.filter(s => s.descricao).map(s => [s, normalizar(s.descricao)]);
  return pedidos.map(pedido => {
    const frase = normalizar(pedido);
    const encontradas = descricoes
      .filter(([, descricao]) => frase && ` ${descricao} `.includes(` ${frase} `))
      .map(([skill]) => skill);
    const sobreposicoes = [];
    for (const runtime of ['Claude', 'Codex']) {
      const candidatas = encontradas.filter(s => s.runtime === runtime && s.gatilhoPorDescricao !== gatilhoBloqueado);
      const pares = [], caminhos = new Set(), nomes = new Set();
      for (const [indice, a] of candidatas.entries()) {
        for (const b of candidatas.slice(indice + 1)) {
          if (nomeQualificado(a) === nomeQualificado(b)) continue;
          if (a.plugin && a.plugin === b.plugin && a.instalacao !== b.instalacao) continue;
          pares.push([resumoCandidata(a), resumoCandidata(b)]);
          for (const skill of [a, b]) {
            caminhos.add(skill.caminho);
            nomes.add(nomeQualificado(skill));
          }
        }
      }
      if (pares.length) sobreposicoes.push({ runtime, nomes: [...nomes].sort(), caminhos: [...caminhos], ativacao, pares });
    }
    return { pedido, correspondencias: encontradas.map(resumoCandidata), sobreposicoes };
  });
}

export function ambiente(root, env = process.env, home = homedir()) {
  const codex = resolve(env.CODEX_HOME || join(home, '.codex'));
  const claude = resolve(env.CLAUDE_CONFIG_DIR || join(home, '.claude'));
  const pastas = [], skills = [], limites = [], plugins = [];
  function listar(dir) {
    try { return readdirSync(dir, { withFileTypes: true }); }
    catch (e) { if (e.code !== 'ENOENT') limites.push({ caminho: dir, erro: e.code }); return []; }
  }
  function texto(path) {
    try {
      const info = statSync(path);
      if (!info.isFile() || info.size > 2_000_000) throw Error('tipo ou tamanho fora do limite');
      return readFileSync(path, 'utf8');
    } catch (e) { if (e.code !== 'ENOENT') limites.push({ caminho: path, erro: e.code || e.message }); return null; }
  }
  function json(path) {
    const raw = texto(path);
    if (raw === null) return {};
    try { return JSON.parse(raw) || {}; }
    catch { limites.push({ caminho: path, erro: 'JSON inválido' }); return {}; }
  }
  function catalogar(dir, runtime, origem, opcoes = {}) {
    const { plugin = null, versao = null, estado = 'fonte local', escopo = origem, configuracao, instalacao = null } = opcoes;
    if (!existsSync(dir)) return;
    pastas.push({ caminho: dir, runtime, origem, estado });
    function visitar(folder, nivel, ancestrais) {
      let real;
      try { real = realpathSync(folder); }
      catch (e) { limites.push({ caminho: folder, erro: e.code }); return; }
      if (ancestrais.includes(real)) return;
      const path = join(folder, 'SKILL.md');
      const raw = nivel ? texto(path) : null;
      if (!raw) {
        if (nivel >= 5) { limites.push({ caminho: folder, erro: 'limite de profundidade' }); return; }
        for (const entry of listar(folder)) {
          if (entry.name.startsWith('.') || (!entry.isDirectory() && !entry.isSymbolicLink())) continue;
          const child = join(folder, entry.name);
          if (entry.isSymbolicLink()) {
            try { if (!statSync(child).isDirectory()) continue; }
            catch (e) { limites.push({ caminho: child, erro: e.code }); continue; }
          }
          visitar(child, nivel + 1, [...ancestrais, real]);
        }
        return;
      }
      const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
      const campo = key => fm?.match(new RegExp('^' + key + ':[ \\t]*(.+)$', 'm'))?.[1]?.trim().replace(/^(['"])(.*)\1$/, '$2');
      const nome = campo('name') || basename(folder);
      const realSkill = realpathSync(path);
      const controle = configuracao || (runtime === 'Claude'
        ? overridesClaude.get(nome) || { caminho: escopo === 'usuário' ? settingsClaudeUsuario : localClaude,
          chave: 'skillOverrides.' + nome, reversao }
        : controleSkillCodex(nome, path, realSkill));
      const desabilitada = controle.valorDeclarado === false || controle.valorDeclarado === 'off';
      const manualClaude = runtime === 'Claude' && /^disable-model-invocation:[ \t]*true[ \t]*(?:#.*)?$/m.test(fm || '');
      const descricaoOculta = ['user-invocable-only', 'name-only'].includes(controle.valorDeclarado);
      const estadoSkill = !plugin && desabilitada ? 'desabilitada na configuração lida' : estado;
      const gatilhoPorDescricao = desabilitada || manualClaude || descricaoOculta
        ? gatilhoBloqueado : 'a confirmar no cliente';
      const descricao = campo('description');
      const bloco = /^[|>][-+]?$/;
      const descricaoBloco = fm?.match(/^description:[ \t]*[|>][-+]?\r?\n((?:[ \t]+[^\r\n]*(?:\r?\n|$))+)/m)?.[1];
      skills.push({ runtime, origem, plugin, versao, estado: estadoSkill, escopo, configuracao: controle,
        nome, caminho: path, real: realSkill, instalacao, gatilhoPorDescricao, ativacao, hash: createHash('sha256').update(raw).digest('hex'),
        descricao: bloco.test(descricao) ? descricaoBloco?.trim().replace(/\s+/g, ' ') || null : descricao || null });
    }
    visitar(dir, 0, []);
  }
  let dir = root;
  const projeto = [];
  while (true) {
    projeto.unshift(dir);
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) break;
    dir = dirname(dir);
  }
  // Fora de Git, mantenha o diagnóstico de projeto na raiz solicitada.
  if (!existsSync(join(projeto[0], '.git'))) projeto.splice(0, projeto.length, root);
  const enabledClaude = new Map(), overridesClaude = new Map();
  const settingsClaudeUsuario = join(claude, 'settings.json');
  let raizLocalClaude = process.platform === 'win32' || projeto[0] === home ? root : projeto[0];
  if (raizLocalClaude !== home && textoWorktree(raizLocalClaude)) {
    const lista = spawnSync('git', ['-C', raizLocalClaude, 'worktree', 'list', '--porcelain', '-z'], {
      encoding: 'utf8', timeout: 2000, windowsHide: true,
    });
    if (lista.status === 0 && lista.stdout.startsWith('worktree ')) raizLocalClaude = lista.stdout.split('\0')[0].slice(9);
  }
  function textoWorktree(raiz) {
    try { return statSync(join(raiz, '.git')).isFile(); } catch { return false; }
  }
  const localClaude = join(raizLocalClaude, '.claude/settings.local.json');
  const configCodex = join(codex, 'config.toml');
  const usuarioCodex = declaracoesCodex(texto(configCodex), configCodex);
  const confiancaCodex = usuarioCodex.projetos.has(root) ? usuarioCodex.projetos.get(root) : usuarioCodex.projetos.get(projeto[0]);
  const camadasCodex = [usuarioCodex];
  for (const p of projeto) {
    const file = join(p, '.codex/config.toml');
    if (confiancaCodex === 'trusted') camadasCodex.push(declaracoesCodex(texto(file), file));
    else if (existsSync(file)) limites.push({ caminho: file, erro: confiancaCodex === 'untrusted'
      ? 'configuração de projeto ignorada: não confiável no perfil lido'
      : 'configuração de projeto pendente de confirmação de confiança' });
  }
  const flags = new Map(camadasCodex.flatMap(c => [...c.plugins]));
  const camadaSkills = camadasCodex.findLast(c => c.temListaSkills);
  if (camadaSkills?.listaSkillsIncompleta) limites.push({
    caminho: camadaSkills.caminho, erro: 'formato de skills.config não reconhecido; confirme as regras no cliente',
  });
  function controleSkillCodex(nome, caminho, real) {
    const regra = camadaSkills?.skills.findLast(s => s.name === nome || s.path === caminho || s.path === real);
    if (regra) return { caminho: camadaSkills.caminho, chave: 'skills.config', seletor: regra.path || regra.name,
      tipoSeletor: regra.path ? 'path' : 'name', valorDeclarado: regra.valorDeclarado, reversao };
    return { caminho: camadaSkills?.caminho || configCodex, chave: 'skills.config', seletor: caminho, tipoSeletor: 'path', reversao };
  }
  function componentesPlugin(base, runtime) {
    const manifesto = json(join(base, runtime === 'Claude' ? '.claude-plugin/plugin.json' : '.codex-plugin/plugin.json'));
    const convencoes = [
      ['skills', 'skills', 'skills'], ['hooks', 'hooks', 'hooks/hooks.json'],
      ['MCP', 'mcpServers', '.mcp.json'], ['agentes', 'agents', 'agents'], ['comandos', 'commands', 'commands'],
      ['LSP', 'lspServers', '.lsp.json'], ['apps', 'apps', '.app.json'],
    ];
    return convencoes.filter(([, chave, caminho]) => manifesto[chave] || existsSync(join(base, caminho))).map(([nome]) => nome);
  }
  function lerDeclaracoesClaude(caminho) {
    const config = json(caminho);
    for (const [id, valorDeclarado] of Object.entries(config.enabledPlugins || {})) {
      if (typeof valorDeclarado === 'boolean') {
        enabledClaude.set(id, { caminho, chave: 'enabledPlugins.' + id, valorDeclarado, reversao: reversaoPlugin });
      }
    }
    for (const [nome, valorDeclarado] of Object.entries(config.skillOverrides || {})) {
      if (['on', 'off', 'name-only', 'user-invocable-only'].includes(valorDeclarado)) {
        overridesClaude.set(nome, { caminho, chave: 'skillOverrides.' + nome, valorDeclarado, reversao });
      }
    }
  }
  lerDeclaracoesClaude(settingsClaudeUsuario);
  lerDeclaracoesClaude(join(root, '.claude/settings.json'));
  if (raizLocalClaude !== root) lerDeclaracoesClaude(join(root, '.claude/settings.local.json'));
  lerDeclaracoesClaude(localClaude);
  catalogar(join(home, '.agents/skills'), 'Codex', 'usuário');
  catalogar(join(codex, 'skills'), 'Codex', 'usuário (perfil)');
  catalogar(join(codex, 'skills/.system'), 'Codex', 'sistema');
  catalogar(join(claude, 'skills'), 'Claude', 'usuário');
  for (const p of projeto) {
    catalogar(join(p, '.agents/skills'), 'Codex', 'projeto', { escopo: p });
    catalogar(join(p, '.claude/skills'), 'Claude', 'projeto', { escopo: p });
  }
  const registry = json(join(claude, 'plugins/installed_plugins.json')).plugins || {};
  for (const [id, items] of Object.entries(registry)) {
    if (!Array.isArray(items)) continue;
    for (const it of items) {
      if (!it?.installPath || typeof it.installPath !== 'string') continue;
      const projetoPlugin = typeof it.projectPath === 'string' ? resolve(it.projectPath) : null;
      const applies = projetoPlugin === null || projeto.includes(projetoPlugin);
      const arquivoDoEscopo = it.scope === 'project' && projetoPlugin ? join(applies ? root : projetoPlugin, '.claude/settings.json')
        : it.scope === 'local' && projetoPlugin ? join(projetoPlugin === projeto[0] ? raizLocalClaude : projetoPlugin, '.claude/settings.local.json')
        : it.scope === 'user' ? settingsClaudeUsuario : null;
      const configuracao = applies && enabledClaude.get(id) || {
        caminho: arquivoDoEscopo, chave: 'enabledPlugins.' + id, reversao: reversaoPlugin,
      };
      const valor = configuracao.valorDeclarado;
      const estado = !applies ? 'outro projeto' : valor === true ? 'habilitado na configuração lida'
        : valor === false ? 'desabilitado na configuração lida' : 'ativação desconhecida';
      const presente = existsSync(it.installPath);
      plugins.push({ runtime: 'Claude', id, versao: it.version, escopo: it.scope, caminho: it.installPath, presente, estado, configuracao, ativacao,
        componentes: presente && applies ? componentesPlugin(it.installPath, 'Claude') : [] });
      if (applies && presente) catalogar(join(it.installPath, 'skills'), 'Claude', 'plugin registrado', {
        plugin: id, versao: it.version, estado, escopo: projetoPlugin || it.scope || 'desconhecido', configuracao, instalacao: it.installPath,
      });
    }
  }
  const cache = join(codex, 'plugins/cache');
  for (const market of listar(cache).filter(x => x.isDirectory())) {
    const m = join(cache, market.name);
    for (const pkg of listar(m).filter(x => x.isDirectory())) {
      const base = join(m, pkg.name);
      const id = pkg.name + '@' + market.name;
      for (const v of listar(base).filter(x => x.isDirectory())) {
        const path = join(base, v.name);
        const configuracao = flags.get(id) || {
          caminho: configCodex, chave: 'plugins."' + id + '".enabled', reversao: reversaoPlugin,
        };
        const valor = configuracao.valorDeclarado;
        const estado = valor === true ? 'plugin habilitado na configuração lida; versão em cache'
          : valor === false ? 'plugin desabilitado na configuração lida; versão em cache' : 'cache; ativação desconhecida';
        plugins.push({ runtime: 'Codex', id, caminho: path, versao: v.name, estado, presente: true, configuracao, ativacao, componentes: componentesPlugin(path, 'Codex') });
        catalogar(join(path, 'skills'), 'Codex', 'cache de plugin', {
          plugin: id, versao: v.name, estado, escopo: 'cache do perfil', configuracao, instalacao: path,
        });
      }
    }
  }
  const grupos = new Map();
  for (const skill of skills) {
    const chave = skill.runtime + '/' + skill.nome;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(skill);
  }
  const sobreposicoes = [];
  for (const [chave, rows] of grupos) {
    if (rows.length < 2) continue;
    const origens = new Set(rows.map(r => r.plugin || r.origem));
    const tipo = new Set(rows.map(r => r.real)).size === 1 ? 'mesmo arquivo por mais de um caminho'
      : origens.size === 1 && rows.every(r => r.origem === 'cache de plugin') ? 'versões em cache'
      : new Set(rows.map(r => r.hash)).size === 1 ? 'conteúdo idêntico' : 'conteúdo diferente';
    sobreposicoes.push({ chave, tipo, caminhos: rows.map(r => r.caminho) });
  }
  const papeis = [
    [claude, 'perfil Claude'], [join(claude, 'projects'), 'históricos por projeto'], [join(claude, 'plugins/marketplaces'), 'fontes de marketplace Claude'],
    [codex, 'perfil Codex'], [cache, 'cópias de plugins Codex'], [join(codex, 'worktrees'), 'worktrees do aplicativo (local padrão)'],
    [join(codex, 'sessions'), 'históricos de sessão Codex'],
  ].filter(([path]) => existsSync(path)).map(([caminho, funcao]) => ({ caminho, funcao }));
  return { raiz: root, raizProjeto: projeto[0], papeis, pastas, plugins, skills, sobreposicoes, limites, uso: 'desconhecido; arquivos no disco não medem invocações' };
}
