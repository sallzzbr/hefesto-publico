import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { caminhosDoPlugin, descrever, lerCabecalho } from './componentes.mjs';

const voltar = 'Restaure o valor anterior ou remova a entrada se ela foi criada para o teste.';
const reversao = { skill: voltar, plugin: 'Desabilitar afeta o pacote inteiro, incluindo as outras skills e componentes. ' + voltar };
export const normalizar = texto => (texto.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).join(' ');

const gatilhoAberto = 'a confirmar no cliente';
const gatilhoBloqueado = 'bloqueado na configuração lida';
const gatilhoEncoberto = 'encoberto por item de mesmo nome';
const gatilhoDigitado = 'sem descrição; só abre quando digitado';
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
      if (id) plugins.set(id, { caminho, chave: 'plugins."' + id + '".enabled', valorDeclarado: flag === 'true' });
    } else if (secao?.[1] === 'projects' && chave === 'trust_level') {
      projetos.set(stringToml(secao[2]), stringToml(rawValor));
    }
  }
  return { caminho, plugins, projetos, skills: listaSkillsIncompleta ? [] : skills.filter(s =>
    typeof s.valorDeclarado === 'boolean' && Boolean(s.path) !== Boolean(s.name)), temListaSkills, listaSkillsIncompleta };
}

export function nomeQualificado(skill) {
  return skill.plugin ? skill.plugin + ':' + skill.nome : skill.nome;
}

function resumoCandidata({ tipo, runtime, nome, caminho, estado, plugin, versao, gatilhoPorDescricao, encobertoPor }) {
  return { tipo, runtime, nome, caminho, estado, plugin, versao, gatilhoPorDescricao, encobertoPor, ativacao };
}

export function compararPedidos(itens, pedidos) {
  const descricoes = itens.filter(s => s.descricao).map(s => [s, normalizar(s.descricao)]);
  return pedidos.map(pedido => {
    const frase = normalizar(pedido);
    const encontradas = descricoes
      .filter(([, descricao]) => frase && ` ${descricao} `.includes(` ${frase} `))
      .map(([item]) => item);
    const sobreposicoes = [];
    for (const runtime of ['Claude', 'Codex']) {
      // Agente é escolhido em outra lista do cliente, então não disputa com skill e comando.
      const candidatas = encontradas.filter(s => s.runtime === runtime && s.tipo !== 'agente' && s.gatilhoPorDescricao === gatilhoAberto);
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
  const pastas = [], skills = [], comandos = [], agentes = [], plugins = [];
  // `limites` são falhas de leitura, que deixam a medição de espaço parcial. `avisos` são regras do
  // cliente sobre o que foi lido. A saída junta os dois.
  const limites = [], avisos = [];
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
  function registrar(destino, tipo, path, raw, cabecalho, nome, opcoes) {
    const { runtime, origem, plugin = null, versao = null, estado = 'fonte local', escopo = origem, configuracao, instalacao = null, vistos } = opcoes;
    const real = realpathSync(path);
    if (vistos?.has(real)) return;
    vistos?.add(real);
    const { campos } = cabecalho, claudeCode = runtime === 'Claude';
    const { descricao, soDigitado, aviso } = descrever(tipo, runtime, Boolean(plugin), cabecalho);
    if (aviso) avisos.push({ caminho: path, erro: aviso });
    const controle = configuracao || (tipo === 'agente' ? {} : claudeCode
      ? overridesClaude.get(nome) || { caminho: escopo === 'usuário' ? settingsClaudeUsuario : localClaude, chave: 'skillOverrides.' + nome }
      : controleSkillCodex(nome, path, real));
    const desabilitado = controle.valorDeclarado === false || controle.valorDeclarado === 'off';
    const manual = claudeCode && /^(?:true|yes|on|1)$/i.test(campos.get('disable-model-invocation') ?? '');
    const descricaoOculta = ['user-invocable-only', 'name-only'].includes(controle.valorDeclarado);
    const nomeDeclarado = campos.get('name');
    destino.push({ tipo, runtime, origem, plugin, versao, estado: !plugin && desabilitado ? 'desabilitada na configuração lida' : estado,
      escopo, configuracao: controle, nome, ...(nomeDeclarado && nomeDeclarado !== nome ? { nomeDeclarado } : {}), caminho: path, real, instalacao,
      gatilhoPorDescricao: desabilitado || manual || descricaoOculta ? gatilhoBloqueado : soDigitado ? gatilhoDigitado : gatilhoAberto,
      ativacao, hash: createHash('sha256').update(raw).digest('hex'), descricao });
  }
  // Percorre as pastas sem repetir ancestrais. `abrir` devolve true quando a pasta já foi resolvida.
  function percorrer(folder, partes, ancestrais, abrir, arquivo) {
    let real;
    try { real = realpathSync(folder); }
    catch (e) { limites.push({ caminho: folder, erro: e.code }); return; }
    if (ancestrais.includes(real) || abrir(folder, partes)) return;
    if (partes.length >= 6) { limites.push({ caminho: folder, erro: 'limite de profundidade' }); return; }
    for (const entry of listar(folder)) {
      const child = join(folder, entry.name);
      let pasta = entry.isDirectory();
      if (entry.name.startsWith('.')) continue;
      if (entry.isSymbolicLink()) {
        try { pasta = statSync(child).isDirectory(); }
        catch (e) { limites.push({ caminho: child, erro: e.code }); continue; }
      }
      if (pasta) percorrer(child, [...partes, entry.name], [...ancestrais, real], abrir, arquivo);
      else arquivo?.(child, partes, entry.name);
    }
  }
  function catalogar(dir, runtime, origem, opcoes = {}) {
    if (!existsSync(dir)) return;
    const { estado = 'fonte local', direta = false } = opcoes, dados = { ...opcoes, runtime, origem };
    pastas.push({ caminho: dir, runtime, origem, estado });
    percorrer(dir, [], [], (folder, partes) => {
      const path = join(folder, 'SKILL.md'), raw = texto(path), nivel = partes.length;
      const ePlugin = runtime === 'Claude' && nivel === 1 && !opcoes.plugin && existsSync(join(folder, '.claude-plugin/plugin.json'));
      // O SKILL.md da raiz dessa pasta continua sendo uma skill comum, registrada aqui embaixo.
      if (ePlugin) catalogarPluginEmPasta(folder, origem, opcoes.escopo ?? origem, raw ? [realpathSync(path)] : []);
      // O Codex lê SKILL.md em até seis níveis de pasta, também dentro de outra skill.
      const pronta = runtime === 'Codex' ? nivel === 6 : direta || ePlugin || (nivel > 0 && Boolean(raw));
      if (!raw) return pronta;
      if (runtime === 'Claude' && nivel !== (direta ? 0 : 1)) {
        // Já registrado quando a pasta dele também foi declarada pelo plugin.
        if (!opcoes.vistos?.has(realpathSync(path))) avisos.push({ caminho: path, erro: 'SKILL.md fora do alcance: o Claude lê só um nível de pastas em skills' });
        return pronta;
      }
      // No Claude vale o nome da pasta; no SKILL.md solto e no Codex, o do cabeçalho.
      const cabecalho = lerCabecalho(raw), daPasta = runtime === 'Claude' && nivel;
      registrar(skills, 'skill', path, raw, cabecalho, !daPasta && cabecalho.campos.get('name') || basename(folder), dados);
      return pronta;
    });
  }
  function catalogarArquivos(alvo, tipo, origem, opcoes = {}) {
    if (!existsSync(alvo)) return;
    const destino = tipo === 'comando' ? comandos : agentes, dados = { ...opcoes, runtime: 'Claude', origem };
    function ler(path, partes, arquivo) {
      const raw = arquivo.endsWith('.md') ? texto(path) : null;
      if (raw === null) return;
      const cabecalho = lerCabecalho(raw), { campos, naoLidos, temCabecalho } = cabecalho, base = arquivo.slice(0, -3);
      if (tipo === 'comando') registrar(destino, tipo, path, raw, cabecalho, [...partes, base].join(':'), dados);
      else if (opcoes.plugin) registrar(destino, tipo, path, raw, cabecalho, [...partes, campos.get('name') || base].join(':'), dados);
      // Fora de plugin, o agente precisa dos dois campos. Texto sem cabeçalho é só documentação.
      else if (campos.get('name') && (campos.get('description') || naoLidos.has('description'))) registrar(destino, tipo, path, raw, cabecalho, campos.get('name'), dados);
      else if (temCabecalho) avisos.push({ caminho: path, erro: 'agente sem name ou description no cabeçalho; o Claude não o carrega' });
    }
    if (!statSync(alvo).isDirectory()) { ler(alvo, [], basename(alvo)); return; }
    pastas.push({ caminho: alvo, runtime: 'Claude', origem, estado: opcoes.estado ?? 'fonte local' });
    percorrer(alvo, [], [], (folder, partes) => {
      const path = join(folder, 'SKILL.md'), raw = tipo === 'comando' && partes.length ? texto(path) : null;
      if (raw) registrar(destino, tipo, path, raw, lerCabecalho(raw), partes.join(':'), dados);
      return Boolean(raw);
    }, ler);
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
      tipoSeletor: regra.path ? 'path' : 'name', valorDeclarado: regra.valorDeclarado };
    return { caminho: camadaSkills?.caminho || configCodex, chave: 'skills.config', seletor: caminho, tipoSeletor: 'path' };
  }
  function lerManifesto(base, runtime) {
    // O Codex aceita o manifesto Claude quando o próprio falta.
    const opcoes = [...(runtime === 'Codex' ? ['.codex-plugin/plugin.json'] : []), '.claude-plugin/plugin.json'].map(p => join(base, p));
    const caminho = opcoes.find(p => existsSync(p)) ?? opcoes[0];
    return { caminho, dados: json(caminho) };
  }
  function componentesPlugin(base, manifesto) {
    const convencoes = [
      ['skills', 'skills', 'skills'], ['hooks', 'hooks', 'hooks/hooks.json'],
      ['MCP', 'mcpServers', '.mcp.json'], ['agentes', 'agents', 'agents'], ['comandos', 'commands', 'commands'],
      ['LSP', 'lspServers', '.lsp.json'], ['apps', 'apps', '.app.json'],
    ];
    return convencoes.filter(([, chave, caminho]) => manifesto.dados[chave] || existsSync(join(base, caminho))).map(([nome]) => nome);
  }
  const arquivoMercados = join(claude, 'plugins/known_marketplaces.json'), mercados = json(arquivoMercados), catalogos = new Map();
  function entradaDoMercado(id) {
    const corte = id.lastIndexOf('@'), mercado = id.slice(corte + 1);
    if (!catalogos.has(mercado)) {
      const { installLocation: local, source } = mercados[mercado] ?? {};
      const interno = typeof local === 'string' ? join(local, '.claude-plugin/marketplace.json') : arquivoMercados;
      const caminho = existsSync(interno) ? interno : local ?? arquivoMercados;
      const lista = caminho === arquivoMercados ? null : json(caminho).plugins;
      if (!Array.isArray(lista)) limites.push({ caminho, erro: `catálogo do marketplace ${mercado} não lido; o que ele declara sobre os plugins ficou fora` });
      if (source?.source === 'directory') avisos.push({ caminho: local, erro: 'marketplace em pasta local: o Claude lê os plugins desta fonte, e o inventário leu a cópia instalada' });
      catalogos.set(mercado, { caminho, lista: Array.isArray(lista) ? lista : [] });
    }
    const { caminho, lista } = catalogos.get(mercado);
    return { caminho, dados: lista.find(p => p?.name === id.slice(0, corte)) ?? {} };
  }
  // Pasta de skills com plugin.json é o plugin `nome@skills-dir`, ligado por padrão.
  function catalogarPluginEmPasta(base, origem, escopo, vistos) {
    const manifesto = lerManifesto(base, 'Claude'), { name: nome, version: versao = null } = manifesto.dados, id = nome + '@skills-dir';
    const avisar = erro => avisos.push({ caminho: manifesto.caminho, erro: 'plugin em pasta de skills: ' + erro });
    const anterior = plugins.find(p => p.id === id);
    if (origem === 'projeto' && escopo !== root) return avisar('o Claude só o carrega em sessão aberta em ' + escopo);
    if (anterior) return avisar(`tem o mesmo nome de ${anterior.caminho}, que vem antes`);
    if (origem === 'projeto') avisar('o Claude só o carrega se a pasta do projeto foi aceita como confiável');
    const configuracao = enabledClaude.get(id) || { caminho: settingsClaudeUsuario, chave: 'enabledPlugins.' + id }, valor = configuracao.valorDeclarado;
    const estado = valor === false ? 'desabilitado na configuração lida' : valor ? 'habilitado na configuração lida' : 'habilitado por padrão';
    if (typeof nome === 'string') plugins.push({ runtime: 'Claude', id, versao, escopo, caminho: base, presente: true, estado, configuracao, ativacao, componentes: componentesPlugin(base, manifesto) });
    catalogarPlugin('Claude', base, { manifesto }, 'plugin em pasta de skills', { plugin: id, versao, estado, escopo, configuracao, vistos });
  }
  function catalogarPlugin(runtime, base, fontes, origem, opcoes) {
    const { skills: pastasSkills, comandos: deComandos, agentes: deAgentes, avisos: doManifesto } = caminhosDoPlugin(runtime, base, fontes);
    avisos.push(...doManifesto);
    const dados = { ...opcoes, instalacao: base, vistos: new Set(opcoes.vistos) };
    // As pastas mais fundas vêm antes, para a varredura da raiz reconhecer o que já foi registrado.
    for (const pasta of pastasSkills.toSorted((a, b) => b.length - a.length)) {
      catalogar(pasta, runtime, origem, { ...dados, direta: existsSync(join(pasta, 'SKILL.md')) });
    }
    for (const alvo of deComandos) catalogarArquivos(alvo, 'comando', origem, dados);
    for (const alvo of deAgentes) catalogarArquivos(alvo, 'agente', origem, dados);
  }
  function lerDeclaracoesClaude(caminho) {
    const config = json(caminho);
    for (const [id, valorDeclarado] of Object.entries(config.enabledPlugins || {})) {
      if (typeof valorDeclarado === 'boolean') {
        enabledClaude.set(id, { caminho, chave: 'enabledPlugins.' + id, valorDeclarado });
      }
    }
    for (const [nome, valorDeclarado] of Object.entries(config.skillOverrides || {})) {
      if (['on', 'off', 'name-only', 'user-invocable-only'].includes(valorDeclarado)) {
        overridesClaude.set(nome, { caminho, chave: 'skillOverrides.' + nome, valorDeclarado });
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
  catalogarArquivos(join(claude, 'commands'), 'comando', 'usuário');
  catalogarArquivos(join(claude, 'agents'), 'agente', 'usuário');
  for (const p of projeto) {
    catalogar(join(p, '.agents/skills'), 'Codex', 'projeto', { escopo: p });
    catalogar(join(p, '.claude/skills'), 'Claude', 'projeto', { escopo: p });
    catalogarArquivos(join(p, '.claude/commands'), 'comando', 'projeto', { escopo: p });
    catalogarArquivos(join(p, '.claude/agents'), 'agente', 'projeto', { escopo: p });
  }
  for (const pasta of new Set([join(codex, 'prompts'), join(codex, 'agents'), ...projeto.map(p => join(p, '.codex/agents'))])) {
    if (existsSync(pasta)) avisos.push({ caminho: pasta, erro: 'prompts e agentes do Codex ficam fora do inventário' });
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
        caminho: arquivoDoEscopo, chave: 'enabledPlugins.' + id,
      };
      const valor = configuracao.valorDeclarado;
      const estado = !applies ? 'outro projeto' : valor === true ? 'habilitado na configuração lida'
        : valor === false ? 'desabilitado na configuração lida' : 'ativação desconhecida';
      const presente = existsSync(it.installPath);
      const manifesto = presente && applies ? lerManifesto(it.installPath, 'Claude') : null;
      plugins.push({ runtime: 'Claude', id, versao: it.version, escopo: it.scope, caminho: it.installPath, presente, estado, configuracao, ativacao,
        componentes: manifesto ? componentesPlugin(it.installPath, manifesto) : [] });
      if (manifesto) catalogarPlugin('Claude', it.installPath, { manifesto, entrada: entradaDoMercado(id) }, 'plugin registrado', {
        plugin: id, versao: it.version, estado, escopo: projetoPlugin || it.scope || 'desconhecido', configuracao,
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
          caminho: configCodex, chave: 'plugins."' + id + '".enabled',
        };
        const valor = configuracao.valorDeclarado;
        const estado = valor === true ? 'plugin habilitado na configuração lida; versão em cache'
          : valor === false ? 'plugin desabilitado na configuração lida; versão em cache' : 'cache; ativação desconhecida';
        const manifesto = lerManifesto(path, 'Codex');
        plugins.push({ runtime: 'Codex', id, caminho: path, versao: v.name, estado, presente: true, configuracao, ativacao, componentes: componentesPlugin(path, manifesto) });
        catalogarPlugin('Codex', path, { manifesto }, 'cache de plugin', { plugin: id, versao: v.name, estado, escopo: 'cache do perfil', configuracao });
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
  // Itens do Claude com o mesmo nome: no plugin o comando vem antes da skill; fora dele a skill vem antes
  // do comando e o pessoal antes do projeto. Entre agentes, o projeto mais próximo vem antes do pessoal.
  const distancia = i => (i.origem === 'usuário' ? 0 : projeto.length - projeto.indexOf(i.escopo));
  const posicao = i => (i.tipo === 'agente' ? [0, i.origem === 'usuário' ? projeto.length + 1 : distancia(i)]
    : i.plugin ? [i.tipo === 'comando' ? 0 : 1, 0] : [i.tipo === 'skill' ? 0 : 1, distancia(i)]);
  const porNome = Map.groupBy([...skills, ...comandos, ...agentes].filter(i => i.runtime === 'Claude'),
    i => JSON.stringify([i.tipo === 'agente', i.instalacao, i.nome]));
  for (const grupo of porNome.values()) {
    grupo.sort((a, b) => posicao(a)[0] - posicao(b)[0] || posicao(a)[1] - posicao(b)[1]);
    const [vence, ...resto] = grupo, encobertos = resto.filter(i => i.real !== vence.real);
    if (!encobertos.length) continue;
    // Um item só manual abre ao ser digitado, mas o modelo recebe a descrição do próximo da ordem.
    const anunciado = grupo.find(i => i.gatilhoPorDescricao === gatilhoAberto);
    for (const item of encobertos) {
      item.encobertoPor = vence.caminho;
      if (item !== anunciado && item.gatilhoPorDescricao === gatilhoAberto) item.gatilhoPorDescricao = gatilhoEncoberto;
    }
    sobreposicoes.push({ chave: 'Claude/' + nomeQualificado(vence), tipo: `${vence.tipo} encobre ${[...new Set(encobertos.map(i => i.tipo))].join(' e ')}`,
      caminhos: [vence, ...encobertos].map(i => i.caminho), vence: vence.caminho });
  }
  const papeis = [
    [claude, 'perfil Claude'], [join(claude, 'projects'), 'históricos por projeto'], [join(claude, 'plugins/marketplaces'), 'fontes de marketplace Claude'],
    [codex, 'perfil Codex'], [cache, 'cópias de plugins Codex'], [join(codex, 'worktrees'), 'worktrees do aplicativo (local padrão)'],
    [join(codex, 'sessions'), 'históricos de sessão Codex'],
  ].filter(([path]) => existsSync(path)).map(([caminho, funcao]) => ({ caminho, funcao }));
  return { raiz: root, raizProjeto: projeto[0], uso: 'desconhecido; arquivos no disco não medem invocações',
    sobreposicoes, limites: [...limites, ...avisos], falhasDeLeitura: limites, reversao, papeis, pastas, plugins, skills, comandos, agentes };
}
