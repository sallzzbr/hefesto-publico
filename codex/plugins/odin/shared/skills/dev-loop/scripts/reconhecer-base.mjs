#!/usr/bin/env node
// Reconhecimento da base (odin 4.0.8, P4 e P6 de odin-codigo-existente). Em código existente, o operário
// redescobria a cada run fatos que um script mede com certeza: gerenciador de pacotes, pacote dono de
// cada arquivo, runner e forma do comando que o portão aceita, aliases de import, onde os testes moram,
// tamanho dos arquivos-alvo e testes que já os importam. Este script mede esses fatos NA BASE, pelo git,
// sem executar código do projeto, e imprime a seção `## Base existente` da SPEC. A seção termina numa
// linha de medição com o CRC-32 do texto; o `spec-ids.mjs` recalcula e reprova a seção editada à mão.
// O que o script não mede (resultado dos testes na base, restrições do CLAUDE.md) fica no Step 4a.
//
// Uso, da raiz do workspace:
//   node reconhecer-base.mjs [--perfil <arquivo>] <baseRef> <alvo>...   seção da SPEC
//   node reconhecer-base.mjs --salvar-perfil <arquivo> <baseRef> <alvo>...   perfil da base, completo
// `alvo`: caminho relativo à raiz, como na coluna Arquivos/área das unidades; diretório termina em /.
// `--perfil` (P6) lê o perfil salvo no workspace, compara cada pacote com a medição nova e traz os
// comandos validados que ainda valem. `--salvar-perfil` imprime o arquivo do perfil remedido, com os
// pacotes do perfil anterior e os dos alvos, preservando as seções que o dono edita. O script nunca
// escreve arquivo: a skill grava o perfil depois do OK do dono.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { crc32 } from './crc32.mjs';
import { aliasDoImport, candidatosDoModulo, conferirAlias, conferirFonteDoAlias, executadoDiretamente, semComentariosNemVirgulaFinal } from './modulo-ausente.mjs';

// Mesmos números do limite de linhas do harness (LIMITE_DE_LINHAS e a margem de crescimento da 4.0.5).
export const LIMITE_LINHAS = 400;
export const MARGEM_CRESCIMENTO = 40;
const LIMITE_TESTES_POR_ALVO = 15;
export const TITULO_SECAO = 'Base existente';
export const TITULO_MEDIDO = 'Medido';
const CABECALHO_PACOTES = ['Pacote', 'Runner', 'Comando derivado', 'Config do runner', 'Aliases conferidos', 'Testes'];
// Colunas cuja mudança invalida um comando validado; a contagem de testes só informa.
const COLUNAS_DO_COMANDO = ['Runner', 'Comando derivado', 'Config do runner', 'Aliases conferidos'];
const RUNNERS_JS = ['jest', 'vitest', 'mocha'];
const MARCADOR = /^Medido por reconhecer-base\.mjs na base ([0-9a-f]{40}|[0-9a-f]{64}); conferência ([0-9a-f]{8})\.$/;

// --- leitura da base -------------------------------------------------------------------------
function git(args, opcoes = {}) {
  return execFileSync('git', args, { env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_LITERAL_PATHSPECS: '1' }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024, ...opcoes });
}
export function abrirBase(baseRef) {
  let sha;
  if (typeof baseRef !== 'string' || !baseRef || baseRef.startsWith('-')) throw new Error(`base inválida: ${JSON.stringify(baseRef)}`);
  try { sha = git(['rev-parse', '--verify', '--quiet', `${baseRef}^{commit}`]).toString().trim(); }
  catch { throw new Error(`base ${baseRef} não é um commit deste repositório`); }
  const arquivos = git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', sha]).toString('utf8').split('\0').filter(Boolean);
  const conjunto = new Set(arquivos);
  const cache = new Map();
  const ler = p => {
    if (!cache.has(p)) {
      let conteudo = null;
      if (conjunto.has(p)) {
        try { conteudo = git(['cat-file', 'blob', `${sha}:${p}`]); } catch { conteudo = null; }
      }
      cache.set(p, conteudo);
    }
    return cache.get(p);
  };
  const lerTexto = p => { const b = ler(p); if (b === null) throw new Error(`${p} ausente na base`); return b.toString('utf8'); };
  // git grep na árvore da base: [{ path, linha, texto }]. Sem achado, o git sai 1.
  const grep = (padrao, pathspecs = []) => {
    let saida;
    try { saida = git(['grep', '--no-color', '-I', '-n', '--null', '-E', '-e', padrao, sha, '--', ...pathspecs]).toString('utf8'); }
    catch (e) { if (e.status === 1) return []; throw new Error(`git grep falhou: ${String(e.stderr ?? e.message).trim().slice(0, 200)}`); }
    return saida.split('\n').filter(Boolean).map(l => {
      const [caminho, linha, ...texto] = l.split('\0');
      return { path: caminho.slice(sha.length + 1), linha: Number(linha), texto: texto.join('\0') };
    });
  };
  return { sha, arquivos, conjunto, ler, lerTexto, grep };
}

// Mesma contagem do inventário (inspecionar-git.mjs): null para binário.
export function linhasDeTexto(bytes) {
  if (bytes.includes(0)) return null;
  let texto;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return null; }
  return !texto.length ? 0 : texto.split('\n').length - (texto.endsWith('\n') ? 1 : 0);
}

const objeto = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const json = (base, p) => {
  const b = base.ler(p);
  if (b === null) return undefined;
  try { return JSON.parse(b.toString('utf8')); } catch { return null; }
};
const juntar = (dir, nome) => dir === '.' ? nome : `${dir}/${nome}`;
const crases = s => '`' + s + '`';
const celula = s => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

// Mesma forma da coluna Arquivos/área (spec-ids.mjs): `./` inicial é aceito, colchetes de rota
// dinâmica são literais; `..`, caminho absoluto, glob, crase e barra invertida não.
export function validarAlvo(alvo) {
  const bruto = typeof alvo === 'string' ? alvo.replace(/^(?:\.\/)+/, '') : alvo;
  const p = typeof bruto === 'string' && bruto.endsWith('/') ? bruto.slice(0, -1) : bruto;
  if (typeof bruto !== 'string' || !p || p === '.' || p === '..' || posix.normalize(p) !== p || p.startsWith('../') || posix.isAbsolute(p)
    || /[\x00-\x1f\\:*?{}`|]/.test(bruto)) {
    throw new Error(`alvo inválido: ${JSON.stringify(alvo)} (caminho relativo à raiz, sem .., glob, crase ou barra invertida)`);
  }
  return { alvo: bruto, path: p, diretorio: bruto.endsWith('/') };
}

// --- repositório ---------------------------------------------------------------------------------
const LOCKS = [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['package-lock.json', 'npm'], ['bun.lock', 'bun'], ['bun.lockb', 'bun'], ['uv.lock', 'uv'], ['poetry.lock', 'poetry']];
export function medirRepositorio(base) {
  const raiz = json(base, 'package.json');
  const declarado = objeto(raiz) && typeof raiz.packageManager === 'string' ? raiz.packageManager : null;
  const locks = LOCKS.filter(([f]) => base.conjunto.has(f));
  const nomes = [...new Set([...(declarado ? [declarado.split('@')[0]] : []), ...locks.map(([, g]) => g).filter(g => !['uv', 'poetry'].includes(g))])];
  const fontes = [...(declarado ? [`\`packageManager\` ${declarado}`] : []), ...locks.map(([f]) => crases(f))];
  const gerenciador = nomes.length === 1 ? nomes[0] : nomes.length ? 'ambíguo' : null;
  let workspaces = null;
  if (base.conjunto.has('pnpm-workspace.yaml')) {
    const linhas = base.lerTexto('pnpm-workspace.yaml').split(/\r?\n/);
    const inicio = linhas.findIndex(l => /^packages:\s*(?:#.*)?$/.test(l));
    const globs = [];
    for (const l of inicio < 0 ? [] : linhas.slice(inicio + 1)) {
      if (!l.trim() || /^\s*#/.test(l)) continue;
      const m = /^\s*-\s+['"]?([^'"#]+?)['"]?\s*(?:#.*)?$/.exec(l);
      if (m) globs.push(m[1]); else break;
    }
    workspaces = { globs, fonte: 'pnpm-workspace.yaml' };
  } else if (objeto(raiz) && (Array.isArray(raiz.workspaces) || objeto(raiz.workspaces))) {
    const globs = Array.isArray(raiz.workspaces) ? raiz.workspaces : Array.isArray(raiz.workspaces.packages) ? raiz.workspaces.packages : [];
    workspaces = { globs: globs.filter(g => typeof g === 'string'), fonte: 'package.json' };
  }
  const python = locks.find(([, g]) => ['uv', 'poetry'].includes(g))?.[1] ?? null;
  return { gerenciador, fontes, workspaces, python };
}

// --- pacotes -------------------------------------------------------------------------------------
export function pacotesDaBase(base) {
  return new Set(base.arquivos.filter(p => /(?:^|\/)(?:package\.json|pyproject\.toml)$/.test(p) && !p.split('/').includes('node_modules')).map(p => posix.dirname(p)));
}
export function pacoteDe(path, pacotes) {
  let dir = posix.dirname(path);
  for (;;) {
    if (pacotes.has(dir)) return dir;
    if (dir === '.') return null;
    dir = posix.dirname(dir);
  }
}

const EXT_JS = /\.[cm]?[jt]sx?$/;
export function ehTeste(p) {
  if (/\.py$/.test(p)) return /(?:^|\/)test_[^/]*\.py$|_test\.py$/.test(p);
  // Em `test/` ou `tests/` (mocha, node --test), todo módulo JS conta como teste.
  return EXT_JS.test(p) && (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(p) || p.split('/').some(s => ['__tests__', 'test', 'tests'].includes(s)));
}

function dependencias(manifesto) {
  if (!objeto(manifesto)) return {};
  return { ...(objeto(manifesto.dependencies) ? manifesto.dependencies : {}), ...(objeto(manifesto.devDependencies) ? manifesto.devDependencies : {}) };
}

// Aliases que a fonte estática do pacote declara, já conferidos por conferirFonteDoAlias (P2, 4.0.5).
export function aliasesDoPacote(base, dir) {
  const achados = [];
  const ler = source => base.lerTexto(source);
  const propor = (prefix, target, source) => {
    if (!/^[^./\s*][^\s*]*\/$/.test(prefix) || !target || target === '.' || target.startsWith('../') || posix.isAbsolute(target)) return;
    if (conferirFonteDoAlias({ prefix, target, source }, ler) === null) achados.push({ prefix, target, source });
  };
  const destino = (source, rel) => posix.normalize(posix.join(posix.dirname(source), rel)).replace(/\/+$/, '');
  for (const nome of ['tsconfig.json', 'jsconfig.json']) {
    const source = juntar(dir, nome);
    if (!base.conjunto.has(source)) continue;
    let cfg;
    try { cfg = JSON.parse(semComentariosNemVirgulaFinal(base.lerTexto(source))); } catch { continue; }
    const co = objeto(cfg) && objeto(cfg.compilerOptions) ? cfg.compilerOptions : null;
    if (!co || !objeto(co.paths)) continue;
    for (const [chave, alvos] of Object.entries(co.paths)) {
      if (!chave.endsWith('/*') || !Array.isArray(alvos) || alvos.length !== 1 || typeof alvos[0] !== 'string' || !alvos[0].endsWith('/*')) continue;
      if (typeof (co.baseUrl ?? '.') !== 'string') continue;
      propor(chave.slice(0, -1), destino(source, posix.join(co.baseUrl ?? '.', alvos[0].slice(0, -2))), source);
    }
  }
  for (const [nome, chaveJest] of [['package.json', 'jest'], ['jest.config.json', null]]) {
    const source = juntar(dir, nome);
    const cfg = json(base, source);
    const jest = chaveJest ? (objeto(cfg) ? cfg[chaveJest] : undefined) : cfg;
    if (!objeto(jest) || !objeto(jest.moduleNameMapper)) continue;
    for (const [chave, valor] of Object.entries(jest.moduleNameMapper)) {
      const m = /^\^(.+)\(\.\*\)\$$/.exec(chave);
      if (!m || typeof valor !== 'string' || !valor.startsWith('<rootDir>/') || !valor.endsWith('/$1')) continue;
      propor(m[1].replace(/\\(.)/g, '$1'), destino(source, valor.slice('<rootDir>/'.length, -'/$1'.length)), source);
    }
  }
  for (const nome of ['.babelrc', '.babelrc.json', 'babel.config.json']) {
    const source = juntar(dir, nome);
    const cfg = json(base, source);
    const plugin = objeto(cfg) && Array.isArray(cfg.plugins) ? cfg.plugins.find(p => Array.isArray(p) && ['module-resolver', 'babel-plugin-module-resolver'].includes(p[0])) : undefined;
    const alias = plugin && objeto(plugin[1]) && objeto(plugin[1].alias) ? plugin[1].alias : {};
    for (const [chave, valor] of Object.entries(alias)) if (typeof valor === 'string') propor(chave + '/', destino(source, valor), source);
  }
  const vistos = new Set();
  return achados.filter(a => { const k = a.prefix + '\0' + a.target; if (vistos.has(k)) return false; vistos.add(k); return true; });
}
const CONFIGS_EM_CODIGO = {
  jest: ['jest.config.js', 'jest.config.ts', 'jest.config.mjs', 'jest.config.cjs'],
  vitest: ['vitest.config.ts', 'vitest.config.mts', 'vitest.config.js', 'vitest.config.mjs', 'vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs'],
  mocha: ['.mocharc.js', '.mocharc.cjs', '.mocharc.json', '.mocharc.yml', '.mocharc.yaml'],
};
function configDoRunner(base, dir, runner) {
  const partes = [];
  if (runner === 'jest') {
    const pacote = json(base, juntar(dir, 'package.json'));
    const fontes = [];
    if (objeto(pacote) && objeto(pacote.jest)) fontes.push([juntar(dir, 'package.json') + ' (jest)', pacote.jest]);
    const arquivo = json(base, juntar(dir, 'jest.config.json'));
    if (objeto(arquivo)) fontes.push([juntar(dir, 'jest.config.json'), arquivo]);
    for (const [fonte, cfg] of fontes) {
      const detalhes = ['preset', 'testEnvironment'].filter(k => typeof cfg[k] === 'string').map(k => `${k} ${cfg[k]}`);
      for (const k of ['setupFiles', 'setupFilesAfterEnv']) if (Array.isArray(cfg[k]) && cfg[k].length) detalhes.push(`${k} ${cfg[k].filter(x => typeof x === 'string').join(', ')}`);
      partes.push(crases(fonte) + (detalhes.length ? `: ${detalhes.join('; ')}` : ''));
    }
  }
  for (const nome of CONFIGS_EM_CODIGO[runner] ?? []) {
    const p = juntar(dir, nome);
    if (base.conjunto.has(p)) partes.push(crases(p) + (/\.(?:json|ya?ml)$/.test(nome) ? '' : ' (código, não lido)'));
  }
  return partes;
}

function pythonDoPacote(base, dir) {
  const py = base.ler(juntar(dir, 'pyproject.toml'))?.toString('utf8') ?? '';
  const pytest = /^\s*\[tool\.pytest/m.test(py) || /\bpytest\b/.test(py) || ['pytest.ini', 'conftest.py'].some(n => base.conjunto.has(juntar(dir, n)) || base.conjunto.has(n));
  return pytest ? 'pytest' : base.arquivos.some(p => p.startsWith(dir === '.' ? '' : dir + '/') && /(?:^|\/)test_[^/]*\.py$/.test(p)) ? 'unittest' : null;
}

// Forma do comando que o portão TDD aceita (loop.mjs, comandoDoTeste). Em monorepo pnpm, o runner que
// só o pacote declara roda com -C e o alvo fica relativo ao pacote (4.0.1).
// Devolve { comando } ou { motivo } quando não há forma que o portão aceite.
export function comandoDerivado({ runner, origem, dir, carregadores = [] }, repo) {
  const bin = runner === 'vitest' ? 'vitest run' : runner;
  if (runner === 'node --test') return { comando: ['node', ...carregadores, '--test', '<teste>'].join(' ') };
  if (runner === 'pytest') return { comando: `${repo.python ? `${repo.python} run ` : ''}pytest <teste>` };
  if (runner === 'unittest') return { comando: 'python -m unittest <teste>' };
  if (origem === 'pacote' && dir !== '.') {
    if (repo.gerenciador === 'pnpm') return { comando: `pnpm -C ${dir} exec ${bin} <teste relativo a ${dir}>` };
    return { motivo: repo.gerenciador === 'ambíguo' ? 'gerenciador ambíguo: confira no Step 4a qual vale' : 'sem forma aceita pelo portão: runner só no pacote fora do pnpm' };
  }
  const nota = origem === 'raiz' ? ' (runner da raiz: confira no Step 4a se a config do pacote vale)' : '';
  if (repo.gerenciador === 'pnpm') return { comando: `pnpm exec ${bin} <teste>`, nota };
  if (repo.gerenciador === 'yarn') return { comando: `yarn exec -- ${bin} <teste>`, nota };
  return { comando: `npx --no-install ${bin} <teste>`, nota };
}

export function medirPacote(base, dir, repo, pacotes) {
  const manifesto = json(base, juntar(dir, 'package.json'));
  const raiz = dir === '.' ? manifesto : json(base, 'package.json');
  const deps = dependencias(manifesto), depsRaiz = dependencias(raiz);
  const runners = [];
  for (const r of RUNNERS_JS) {
    if (r in deps) runners.push({ runner: r, origem: 'pacote', fonte: juntar(dir, 'package.json') });
    else if (dir !== '.' && r in depsRaiz) runners.push({ runner: r, origem: 'raiz', fonte: 'package.json' });
  }
  const scriptTeste = objeto(manifesto) && objeto(manifesto.scripts) && typeof manifesto.scripts.test === 'string' ? manifesto.scripts.test : '';
  const nodeTest = /\bnode\b([^&|;]*?)--test(?![-\w])/.exec(scriptTeste);
  if (!runners.length && nodeTest) {
    // Carregador antes de --test (tsx, ts-node) faz parte do comando: sem ele o teste não carrega.
    const carregadores = [...nodeTest[1].matchAll(/(--import|--require|-r)[ =](\S+)/g)].flatMap(m => [m[1], m[2]]);
    runners.push({ runner: 'node --test', origem: 'pacote', fonte: `${juntar(dir, 'package.json')} (scripts.test)`, carregadores });
  }
  if (!runners.length && base.conjunto.has(juntar(dir, 'pyproject.toml'))) {
    const py = pythonDoPacote(base, dir);
    if (py) runners.push({ runner: py, origem: 'pacote', fonte: juntar(dir, 'pyproject.toml') });
  }
  const aliases = aliasesDoPacote(base, dir);
  const prefixoDir = dir === '.' ? '' : dir + '/';
  const testes = base.arquivos.filter(p => p.startsWith(prefixoDir) && ehTeste(p) && pacoteDe(p, pacotes) === dir);
  const emTests = testes.filter(p => p.split('/').includes('__tests__')).length;
  const emDirTests = testes.filter(p => !p.split('/').includes('__tests__') && /(?:^|\/)tests?\//.test(p.slice(prefixoDir.length))).length;
  const contagem = [];
  if (testes.length - emTests - emDirTests) contagem.push(`${testes.length - emTests - emDirTests} ao lado do código`);
  if (emTests) contagem.push(`${emTests} em \`__tests__/\``);
  if (emDirTests) contagem.push(`${emDirTests} em \`test/\` ou \`tests/\``);
  // Estilo de import dos testes JS: por alias conferido e relativo que sobe diretório.
  const testesJs = new Set(testes.filter(p => EXT_JS.test(p)));
  const estilo = [];
  if (testesJs.size) {
    const pathspec = dir === '.' ? [] : [prefixoDir];
    const contar = padrao => new Set(base.grep(padrao, pathspec).map(h => h.path).filter(p => testesJs.has(p))).size;
    for (const prefix of [...new Set(aliases.map(a => a.prefix))]) {
      const n = contar(`['"]${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
      if (n) estilo.push(`${n} ${n === 1 ? 'importa' : 'importam'} por \`${prefix}\``);
    }
    const relativos = contar(`['"]\\.\\./`);
    if (relativos) estilo.push(`${relativos} por \`../\``);
  }
  return {
    dir, runners, aliases,
    config: runners.flatMap(r => configDoRunner(base, dir, r.runner)),
    testes: contagem.length ? contagem.join(', ') + (estilo.length ? `; ${estilo.join(', ')}` : '') : 'nenhum',
    comandos: runners.map(r => comandoDerivado({ ...r, dir }, repo)),
  };
}

export function linhaDoPacote(m) {
  const runner = m.runners.length ? m.runners.map(r => `${r.runner} (${crases(r.fonte)})`).join('; ') : 'nenhum declarado';
  const comandos = m.runners.length ? m.comandos.map(c => c.comando ? crases(c.comando) + (c.nota ?? '') : c.motivo).join('; ') : '—';
  const config = m.config.length ? m.config.join('; ') : '—';
  const aliases = m.aliases.length ? m.aliases.map(a => `\`${a.prefix}\` → \`${a.target}\` (\`${a.source}\`)`).join('; ') : '—';
  return '| ' + [crases(m.dir), runner, comandos, config, aliases, m.testes].map(celula).join(' | ') + ' |';
}

// --- alvos ---------------------------------------------------------------------------------------
function medirAlvo(base, { path, diretorio }, pacotes) {
  const pacote = pacoteDe(diretorio ? path + '/x' : path, pacotes);
  if (diretorio) {
    const n = base.arquivos.filter(p => p.startsWith(path + '/')).length;
    return { path: path + '/', pacote, naBase: n ? `diretório, ${n} arquivo${n === 1 ? '' : 's'}` : 'não', linhas: '—', limite: '—' };
  }
  if (/\.(?:md|markdown)$/i.test(path)) return { path, pacote, naBase: base.conjunto.has(path) ? 'sim' : 'não', linhas: '—', limite: 'fora da medição (Markdown)' };
  if (!base.conjunto.has(path)) return { path, pacote, naBase: 'não', linhas: '—', limite: `novo: passar de ${LIMITE_LINHAS} exige decisão` };
  const linhas = linhasDeTexto(base.ler(path) ?? Buffer.alloc(0));
  if (linhas === null) return { path, pacote, naBase: 'sim', linhas: 'binário', limite: '—' };
  return { path, pacote, naBase: 'sim', linhas: String(linhas), limite: linhas > LIMITE_LINHAS ? `já acima: crescer mais de ${MARGEM_CRESCIMENTO} exige decisão` : 'abaixo' };
}

// Testes da base que importam o alvo por caminho relativo ou por alias conferido do pacote do teste.
// Import por nome de pacote e módulo Python não são seguidos.
export function testesQueImportam(base, path, pacotes, aliasesPorPacote) {
  // Nomes pelos quais o alvo é importado: o próprio (`Botao.web`), sem sufixo de plataforma (`Botao`)
  // e, para `index.*`, o diretório, `index` e os especificadores `.` e `..`.
  const nome = posix.basename(path).replace(/\.[^.]+$/, '');
  const nomes = new Set([nome, nome.replace(/\.(?:ios|android|native|web)$/, '')]);
  const barril = nomes.has('index');
  if (barril) nomes.add(posix.basename(posix.dirname(path)));
  const esc = [...nomes].filter(n => n && n !== '.').map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const padrao = `['"]([^'"]*/)?(${esc.join('|')})(\\.[A-Za-z]+)*/?['"]` + (barril ? `|['"]\\.\\.?/?['"]` : '');
  const achados = new Set();
  for (const hit of base.grep(padrao)) {
    if (!ehTeste(hit.path) || !EXT_JS.test(hit.path) || hit.path === path) continue;
    const aliases = aliasesPorPacote(pacoteDe(hit.path, pacotes));
    // Só o especificador de import, require, import() ou mock: outra string na linha não conta.
    for (const [, , spec] of hit.texto.matchAll(/(?:\bfrom|\bimport|\brequire|\brequireActual|\.mock)\s*\(?\s*(['"])([^'"\n]+?)\1/g)) {
      let alvo = null;
      if (spec === '.' || spec === '..' || spec.startsWith('./') || spec.startsWith('../')) alvo = posix.normalize(posix.join(posix.dirname(hit.path), spec));
      else {
        const a = aliasDoImport(aliases, spec);
        if (a && !conferirAlias(a, hit.path, base.lerTexto, spec)) alvo = posix.normalize(posix.join(a.target, spec.slice(a.prefix.length)));
      }
      if (alvo && candidatosDoModulo(alvo.replace(/\/+$/, '') || '.').includes(path)) achados.add(hit.path);
    }
  }
  return [...achados].sort();
}

// --- seção carimbada -----------------------------------------------------------------------------
const normalizar = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
// Linhas de cada seção de nível 2 com o título dado, do heading até o próximo heading ATX de nível 1
// ou 2, quebra temática (`---`) ou heading setext. A cerca de código fecha só com o mesmo caractere
// e ao menos o mesmo tamanho, como no CommonMark.
export function secoesDeNivel2(texto, titulo) {
  const secoes = [];
  let atual = null, cerca = null;
  for (const linha of texto.split(/\r?\n/)) {
    const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(linha);
    if (f) {
      if (!cerca) cerca = { c: f[1][0], n: f[1].length };
      else if (f[1][0] === cerca.c && f[1].length >= cerca.n && !f[2].trim()) cerca = null;
    } else if (!cerca) {
      const h = /^(#{1,2})\s+(.+?)\s*#*\s*$/.exec(linha);
      if (h) {
        atual = h[1].length === 2 && normalizar(h[2]) === normalizar(titulo) ? [] : null;
        if (atual) secoes.push(atual);
      } else if (atual && (/^ {0,3}(=+|-{2,})\s*$/.test(linha) || /^ {0,3}([*_-])(?: *\1){2,} *$/.test(linha))) {
        const anterior = atual.at(-1) ?? '';
        if (/^ {0,3}(=+|-{2,})\s*$/.test(linha) && anterior.trim() && !/^\s*\|/.test(anterior)) atual.pop();
        atual = null;
        continue;
      }
    }
    if (atual) atual.push(linha);
  }
  return secoes;
}
// Texto conferido: espaço final, linhas vazias no fim, forma Unicode e alinhamento das tabelas não
// contam, para um formatador de Markdown (prettier) não invalidar a medição.
const linhaCanonica = x => {
  const l = x.normalize('NFC').replace(/\s+$/, '');
  if (!/^\s*\|/.test(l)) return l;
  const c = l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(v => v.trim());
  return '| ' + c.map(v => /^:?-+:?$/.test(v) ? '---' : v).join(' | ') + ' |';
};
const corpoCanonico = linhas => {
  const l = linhas.map(linhaCanonica);
  while (l.length && !l.at(-1)) l.pop();
  return l.join('\n');
};
export function carimbar(linhas, sha) {
  const corpo = corpoCanonico(linhas);
  return `${corpo}\n\nMedido por reconhecer-base.mjs na base ${sha}; conferência ${crc32(corpo)}.`;
}
// Confere uma seção carimbada: { sha } quando o texto é o que o script imprimiu, ou { motivo }.
export function conferirCarimbo(linhas) {
  const l = linhas.map(x => x.normalize('NFC').replace(/\s+$/, ''));
  while (l.length && !l.at(-1)) l.pop();
  const m = MARCADOR.exec(l.at(-1) ?? '');
  if (!m) return { motivo: 'sem a linha de medição do reconhecer-base.mjs no fim da seção' };
  const corpo = corpoCanonico(l.slice(0, -1));
  const esperado = crc32(corpo);
  if (esperado !== m[2]) return { motivo: `o texto diverge da medição (conferência ${m[2]}, o texto dá ${esperado}): gere de novo com reconhecer-base.mjs e cole sem editar` };
  return { sha: m[1], corpo };
}
// Para o spec-ids.mjs: erros da seção Base existente da SPEC. SPEC sem a seção segue válida.
export function errosDaBaseExistente(texto, baseAprovada) {
  const secoes = secoesDeNivel2(texto, TITULO_SECAO);
  if (!secoes.length) return [];
  if (secoes.length > 1) return [`${TITULO_SECAO}: seção duplicada`];
  const r = conferirCarimbo(secoes[0]);
  if (r.motivo) return [`${TITULO_SECAO}: ${r.motivo}`];
  if (baseAprovada && r.sha !== baseAprovada) {
    return [`${TITULO_SECAO}: medição em ${r.sha} diverge da origem aprovada ${baseAprovada}. Gere a seção inteira com reconhecer-base.mjs no SHA aprovado e revise as diferenças antes de retomar. Preserve a worktree.`];
  }
  return [];
}

// --- perfil salvo (P6) ---------------------------------------------------------------------------
const celulas = linha => linha.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
const semCrases = c => c.replace(/^`|`$/g, '');
function tabelaApos(linhas, cabecalho0) {
  const i = linhas.findIndex(l => /^\s*\|/.test(l) && celulas(l)[0] === cabecalho0);
  if (i < 0) return { cabecalho: null, linhas: [] };
  const cabecalho = celulas(linhas[i]);
  const corpo = [];
  for (const l of linhas.slice(i + 2)) { if (!/^\s*\|/.test(l)) break; corpo.push(l.trim()); }
  return { cabecalho, linhas: corpo };
}
// Seções de nível 2 do perfil, na ordem, para preservar as do dono. Só heading ATX encerra:
// `---` em Notas é do dono.
function blocosDeNivel2(texto) {
  const blocos = [];
  let atual = null, cerca = null;
  for (const linha of texto.split(/\r?\n/)) {
    const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(linha);
    if (f) {
      if (!cerca) cerca = { c: f[1][0], n: f[1].length };
      else if (f[1][0] === cerca.c && f[1].length >= cerca.n && !f[2].trim()) cerca = null;
    } else if (!cerca) {
      const h = /^(#{1,2})\s+(.+?)\s*#*\s*$/.exec(linha);
      if (h) { atual = h[1].length === 2 ? { titulo: normalizar(h[2]), linhas: [] } : null; if (atual) blocos.push(atual); }
    }
    if (atual) atual.linhas.push(linha);
  }
  return blocos;
}
export function lerPerfil(texto) {
  const medido = secoesDeNivel2(texto, TITULO_MEDIDO);
  const pacotesListados = medido.length ? tabelaApos(medido[0], 'Pacote').linhas.map(l => semCrases(celulas(l)[0])) : [];
  const blocos = blocosDeNivel2(texto).filter(b => b.titulo !== normalizar(TITULO_MEDIDO));
  const comandos = blocos.find(b => b.titulo === normalizar('Comandos validados'));
  const validados = comandos ? tabelaApos(comandos.linhas, 'Pacote').linhas.map(l => celulas(l)) : [];
  const comum = { pacotesListados, blocos, validados };
  if (medido.length !== 1) return { motivo: medido.length ? 'seção Medido duplicada' : 'sem a seção Medido', ...comum };
  const r = conferirCarimbo(medido[0]);
  if (r.motivo) return { motivo: `seção Medido: ${r.motivo}`, ...comum };
  const gerenciador = medido[0].find(l => /^- Gerenciador:/.test(l)) ?? '';
  const linhasPacotes = new Map(tabelaApos(medido[0], 'Pacote').linhas.map(l => [semCrases(celulas(l)[0]), l]));
  return { sha: r.sha, gerenciador, linhasPacotes, ...comum };
}

// Situação de cada pacote medido diante do perfil: 'confere', 'testes' (só a contagem mudou),
// 'mudou' (runner, comando, config ou aliases) ou 'fora'. Gerenciador diferente muda todos.
// Comando validado só vale sem ressalva em pacote 'confere' ou 'testes' de um perfil íntegro.
function situacaoDosPacotes(perfil, repoLinhas, medidas) {
  const repoMudou = !perfil.motivo && perfil.gerenciador !== repoLinhas[0];
  const situacao = new Map();
  for (const m of medidas) {
    const salva = perfil.motivo ? undefined : perfil.linhasPacotes.get(m.dir);
    if (!salva) { situacao.set(m.dir, { estado: 'fora', diferentes: [] }); continue; }
    const antes = celulas(salva), agora = celulas(linhaDoPacote(m));
    const diferentes = CABECALHO_PACOTES.filter((_, i) => antes[i] !== agora[i]);
    const estado = repoMudou || diferentes.some(c => COLUNAS_DO_COMANDO.includes(c)) ? 'mudou' : diferentes.length ? 'testes' : 'confere';
    situacao.set(m.dir, { estado, diferentes });
  }
  return { repoMudou, situacao, valido: dir => ['confere', 'testes'].includes(situacao.get(dir)?.estado) };
}

function linhasDoRepositorio(repo) {
  return [
    `- Gerenciador: ${repo.gerenciador ?? 'nenhum detectado'}${repo.fontes.length ? ` (${repo.fontes.join('; ')})` : ''}`,
    `- Workspaces: ${repo.workspaces ? (repo.workspaces.globs.length ? repo.workspaces.globs.map(crases).join(', ') : 'nenhum padrão') + ` (\`${repo.workspaces.fonte}\`)` : 'não declarados'}`,
  ];
}
const tabelaDePacotes = medidas => [
  '| ' + CABECALHO_PACOTES.join(' | ') + ' |',
  '| ' + CABECALHO_PACOTES.map(() => '---').join(' | ') + ' |',
  ...medidas.map(linhaDoPacote),
];

function compararComPerfil(perfil, arquivo, repoLinhas, medidas) {
  const saida = ['', '### Perfil salvo', ''];
  if (perfil.motivo) return [...saida, `Perfil \`${arquivo}\` ignorado: ${perfil.motivo}.`];
  saida.push(`Perfil \`${arquivo}\`, medido na base ${perfil.sha.slice(0, 12)}.`, '');
  const { repoMudou, situacao, valido } = situacaoDosPacotes(perfil, repoLinhas, medidas);
  if (repoMudou) saida.push('- Repositório: o gerenciador diverge do perfil; reconfira todos os comandos validados.');
  for (const m of medidas) {
    const { estado, diferentes } = situacao.get(m.dir);
    saida.push(`- \`${m.dir}\`: ${estado === 'fora' ? 'fora do perfil' : diferentes.length ? `diverge em ${diferentes.join(', ')}` : 'confere'}.`);
  }
  for (const v of perfil.validados) {
    const dir = semCrases(v[0] ?? '');
    if (!situacao.has(dir)) continue;
    const [, comando = '', teste = '', resultado = '', baseV = '', data = ''] = v;
    const ressalva = valido(dir) ? '' : ' Reconfira: o pacote mudou desde o perfil.';
    saida.push(`- Comando validado em \`${dir}\`: ${comando} com ${teste}, ${resultado} na base ${baseV} em ${data}.${ressalva}`);
  }
  return saida;
}

// --- montagem ------------------------------------------------------------------------------------
function medirTudo(baseRef, alvosBrutos, pacotesExtras = []) {
  const alvos = alvosBrutos.map(validarAlvo);
  const base = abrirBase(baseRef);
  const repo = medirRepositorio(base);
  const pacotes = pacotesDaBase(base);
  const cacheAliases = new Map();
  const aliasesPorPacote = dir => {
    if (dir === null) return [];
    if (!cacheAliases.has(dir)) cacheAliases.set(dir, aliasesDoPacote(base, dir));
    return cacheAliases.get(dir);
  };
  const medidosAlvos = alvos.map(a => medirAlvo(base, a, pacotes));
  const dirs = [...new Set([...medidosAlvos.map(a => a.pacote).filter(d => d !== null), ...pacotesExtras.filter(d => pacotes.has(d))])].sort();
  const medidas = dirs.map(d => medirPacote(base, d, repo, pacotes));
  return { base, repo, pacotes, alvos, medidosAlvos, medidas, aliasesPorPacote };
}

export function secaoDaSpec(baseRef, alvosBrutos, { perfil = null, arquivoPerfil = null } = {}) {
  if (!alvosBrutos.length) throw new Error('informe ao menos um alvo');
  const { base, repo, pacotes, alvos, medidosAlvos, medidas, aliasesPorPacote } = medirTudo(baseRef, alvosBrutos);
  const repoLinhas = linhasDoRepositorio(repo);
  const linhas = [
    `## ${TITULO_SECAO}`, '',
    'Fatos medidos na base por `reconhecer-base.mjs`, sem executar código do projeto. Não são decisão: valide o comando na base com um teste existente (Step 4a) e decida tipos, testes existentes e decomposição nas seções próprias.',
    '', '### Repositório', '', ...repoLinhas,
    '', '### Pacotes dos arquivos-alvo', '',
    ...(medidas.length ? tabelaDePacotes(medidas) : ['Nenhum arquivo-alvo dentro de um pacote com `package.json` ou `pyproject.toml`.']),
  ];
  // O contrato aceita um destino por prefixo. As medições e os imports locais continuam por pacote.
  const porPrefixo = Map.groupBy(medidas.flatMap(m => m.aliases), a => a.prefix);
  const aliases = [];
  for (const [prefix, grupo] of porPrefixo) {
    const destinos = [...new Set(grupo.map(a => a.target))];
    if (destinos.length === 1) aliases.push(grupo[0]);
    else linhas.push('', `Conflito de alias ${crases(prefix)} entre ${destinos.map(crases).join(', ')}. Omitido de importAliases. Separe o escopo por pacote ou use imports relativos se a convenção permitir.`);
  }
  if (aliases.length) linhas.push('', `importAliases para o contrato de qualidade: \`${JSON.stringify(aliases.map(({ prefix, target, source }) => ({ prefix, target, source })))}\``);
  linhas.push('', '### Arquivos-alvo', '', '| Arquivo | Na base | Linhas | Pacote | Limite de 400 linhas |', '|---|---|---|---|---|',
    ...medidosAlvos.map(a => '| ' + [crases(a.path), a.naBase, a.linhas, a.pacote === null ? '—' : crases(a.pacote), a.limite].map(celula).join(' | ') + ' |'));
  linhas.push('', '### Testes da base que importam os alvos', '');
  for (const a of alvos) {
    if (a.diretorio) continue;
    let texto;
    if (/\.py$/.test(a.path)) texto = 'não medido (import Python não é resolvido)';
    else if (!EXT_JS.test(a.path)) texto = 'não medido (não é módulo JS/TS)';
    else if (!base.conjunto.has(a.path)) texto = 'arquivo novo';
    else {
      const t = testesQueImportam(base, a.path, pacotes, aliasesPorPacote);
      texto = t.length ? t.slice(0, LIMITE_TESTES_POR_ALVO).map(crases).join(', ') + (t.length > LIMITE_TESTES_POR_ALVO ? ` e mais ${t.length - LIMITE_TESTES_POR_ALVO}` : '') : 'nenhum por caminho relativo ou alias conferido';
    }
    linhas.push(`- ${crases(a.path)}: ${texto}`);
  }
  linhas.push('', 'Rode estes testes na base (Step 4a) e separe os que ficam iguais (controle de preservação), os que mudam com aprovação (testes existentes que esta entrega altera) e os que provam preservação (prova legada).');
  if (perfil) linhas.push(...compararComPerfil(perfil, arquivoPerfil, repoLinhas, medidas));
  return carimbar(linhas, base.sha);
}

// Perfil remedido. Linha de Comandos validados cujo pacote mudou, sumiu da base ou não pode ser
// comparado (perfil anterior sem a parte medida íntegra) sai, listada em `removidos`: guardá-la
// faria a entrega seguinte ler "confere" contra uma medição nova. As outras seções do dono ficam.
export function perfilCompleto(baseRef, alvosBrutos, anterior) {
  const { base, repo, medidas } = medirTudo(baseRef, alvosBrutos, anterior?.pacotesListados ?? []);
  const repoLinhas = linhasDoRepositorio(repo);
  const medido = carimbar([
    `## ${TITULO_MEDIDO}`, '', '### Repositório', '', ...repoLinhas, '', '### Pacotes', '',
    ...(medidas.length ? tabelaDePacotes(medidas) : ['Nenhum pacote medido.']),
  ], base.sha);
  const { valido } = anterior ? situacaoDosPacotes(anterior, repoLinhas, medidas) : { valido: () => false };
  const removidos = [];
  const semFimVazio = linhas => { const l = [...linhas]; while (l.length && !l.at(-1).trim()) l.pop(); return l.join('\n'); };
  const blocos = (anterior?.blocos ?? []).map(b => {
    if (b.titulo !== normalizar('Comandos validados')) return semFimVazio(b.linhas);
    const i = b.linhas.findIndex(l => /^\s*\|/.test(l) && celulas(l)[0] === 'Pacote');
    return semFimVazio(b.linhas.filter((l, k) => {
      if (i < 0 || k < i + 2 || !/^\s*\|/.test(l) || b.linhas.slice(i, k).some(x => !/^\s*\|/.test(x))) return true;
      const dir = semCrases(celulas(l)[0]);
      if (valido(dir)) return true;
      removidos.push(dir);
      return false;
    }));
  });
  if (!blocos.some(b => /^##\s+Comandos validados/.test(b))) blocos.unshift(['## Comandos validados', '', '| Pacote | Comando | Teste existente | Resultado | Base | Data |', '| --- | --- | --- | --- | --- | --- |'].join('\n'));
  if (!blocos.some(b => /^##\s+Notas/.test(b))) blocos.push('## Notas');
  const texto = [
    '# Perfil da base (odin)', '',
    'Gerado por `reconhecer-base.mjs --salvar-perfil`. A seção Medido é refeita pelo script e conferida pelo carimbo; não a edite.',
    '', medido, '', ...blocos.flatMap(b => [b, '']),
  ].join('\n');
  return { texto, removidos: [...new Set(removidos)] };
}

if (executadoDiretamente(import.meta)) {
  try {
    const args = process.argv.slice(2);
    const lerArquivo = arquivo => { try { return readFileSync(arquivo, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
    if (args[0] === '--salvar-perfil') {
      if (args.length < 4) throw new Error('uso: reconhecer-base.mjs --salvar-perfil <arquivo> <baseRef> <alvo>...');
      const texto = lerArquivo(args[1]);
      const { texto: perfil, removidos } = perfilCompleto(args[2], args.slice(3), texto === null ? null : lerPerfil(texto));
      if (removidos.length) console.error(`Comandos validados removidos (o pacote mudou ou não pôde ser comparado): ${removidos.join(', ')}`);
      process.stdout.write(perfil);
    } else {
      let perfil = null, arquivoPerfil = null;
      if (args[0] === '--perfil') {
        if (!args[1]) throw new Error('uso: reconhecer-base.mjs --perfil <arquivo> <baseRef> <alvo>...');
        arquivoPerfil = args[1];
        const texto = lerArquivo(arquivoPerfil);
        perfil = texto === null ? { motivo: 'arquivo ausente' } : lerPerfil(texto);
        args.splice(0, 2);
      }
      if (args.length < 2 || args[0].startsWith('--')) throw new Error('uso: reconhecer-base.mjs [--perfil <arquivo>] <baseRef> <alvo>...');
      process.stdout.write(secaoDaSpec(args[0], args.slice(1), { perfil, arquivoPerfil }) + '\n');
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
