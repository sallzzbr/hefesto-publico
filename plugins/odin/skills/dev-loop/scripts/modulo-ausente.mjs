#!/usr/bin/env node
// Módulo ausente no portão TDD (odin 4.0.3, issue 231). Uma reprodução que falha porque o próprio
// teste importa um módulo que a entrega vai criar é o comportamento ausente, não infraestrutura
// quebrada. Quem decide isso é o controlador do harness, e ele não confia na palavra do mecânico:
// este script roda o comando do teste, lê na saída do runner o erro de módulo ausente, resolve o
// caminho relativo ao arquivo de teste e mede a existência de cada candidato na worktree (fs) e na
// base (git). O harness confere unidades, apoio e o resto; aqui só se mede.
//
// Uso, da raiz do workspace: node modulo-ausente.mjs [--compacto] [--aliases <json>] <baseRef> <arquivo de teste> <comando>
//                           node modulo-ausente.mjs --conferir-aliases <json> <baseRef>
// Saída: JSON em stdout com `conferencia`, o CRC-32 da serialização canônica (chaves em ordem).
// `--compacto` (4.0.4) é a forma que o harness pede: o mecânico transcreve o JSON, e a forma
// completa (base, teste, comando e uns 45 candidatos por módulo) tinha uns 6 KB por teste; com 28
// testes a transcrição falhou no parse. Ver `compactar`.
//
// Formatos reconhecidos: Jest (`Cannot find module 'X' from 'Y'`), Vite/Vitest (`Failed to resolve
// import "X" from "Y"`), Node ESM (`Cannot find module 'X' imported from Y`) e Node CJS
// (`Cannot find module 'X'` seguido de `Require stack:`). `Cannot find package` sai como externo.
// Alias de import (4.0.5): só o declarado em `importAliases` do contrato de qualidade, passado em
// `--aliases`, e conferido aqui contra o mapa estático da fonte declarada, lida na base (ver
// `conferirAlias`). Alias não declarado, não conferido ou de config em JS sai como externo, com o
// motivo em `aliasRecusado`, e o harness o recusa.
// Python (issue 296): em teste `.py`, lê `No module named 'app.novo'` e `cannot import name 'novo' from 'app'`
// (pacote) e mede o módulo em cada pasta do projeto onde o interpretador o procurou (ver `procuraDoPython`).
// `--conferir-aliases` (4.0.6) é o ensaio do portão: confere cada alias declarado na fonte da base,
// sem rodar teste, e devolve `{ aliases: [{ prefix, motivo }], conferencia }`, motivo '' quando confere.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, relative, resolve, posix, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from './crc32.mjs';

// Extensões que um resolvedor JS/TS tenta, na ordem. O harness tem uma cópia; o teste compara as duas.
// As variantes de plataforma (React Native/Expo) entram para que `constants.web.ts` existente não
// deixe `constants` passar por ausente.
export const EXTENSOES_DE_MODULO = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.json',
  ...['.ios', '.android', '.native', '.web'].flatMap(p => ['.ts', '.tsx', '.js', '.jsx'].map(e => p + e))];
const TROCA_TS = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };

// Caminhos que o import pode ter procurado: o próprio caminho, com cada extensão, `index.*` do
// diretório e, para `./x.js` em TS, o `.ts` correspondente. Mesma lista no harness.
export function candidatosDoModulo(p) {
  const lista = [];
  if (p !== '.') lista.push(p, ...EXTENSOES_DE_MODULO.map(e => p + e));
  const ext = Object.keys(TROCA_TS).find(e => p.endsWith(e));
  if (ext && p.length > ext.length) lista.push(...TROCA_TS[ext].map(t => p.slice(0, -ext.length) + t));
  const dir = p === '.' ? '' : p + '/';
  lista.push(...EXTENSOES_DE_MODULO.map(e => dir + 'index' + e));
  return [...new Set(lista)];
}

// Módulo Python (issue 296): em cada pasta onde o interpretador procurou ("." é a raiz), a pasta, o arquivo, o pacote
// e a fonte de extensão compilada, que existe sem que o módulo carregue. Mesma função no harness.
export function candidatosPython(esp, pastas) {
  const nome = esp.split('.').pop();
  return pastas.map(p => p === '.' ? nome : `${p}/${nome}`).flatMap(alvo => [alvo, `${alvo}.py`, `${alvo}/__init__.py`, `${alvo}.pyx`, `${alvo}.pyi`]);
}

// `inverso`: o importador vem antes do especificador na mensagem. `[\s#]*` aceita o prefixo `# ` que o
// TAP do node --test põe nas linhas de stderr. O importador vai até o fim da linha ou até a aspa que o fecha: a
// pasta do projeto pode ter espaço ou apóstrofo no nome (issue 296), e aspa seguida de mais caminho é do nome.
const IMPORTADOR = String.raw`['"]?((?:[^'"\r\n]|['"](?=[^'"\r\n]*[\\/]))+)`;
const PADROES = [
  { formato: 'jest', re: /Cannot find module '([^'\n]+)' from '([^'\n]+)'/g },
  { formato: 'vite', re: /Failed to resolve import "([^"\n]+)" from "([^"\n]+)"/g },
  { formato: 'vite-node', re: new RegExp(String.raw`Failed to load url ([^\n]+?) \(resolved id: [^\n]*?\) in ${IMPORTADOR}`, 'g') },
  { formato: 'typescript', inverso: true, re: /([^\s'"()]+?)(?::\d+:\d+ - |\(\d+,\d+\): )error TS2307: Cannot find module '([^'\n]+)'/g },
  { formato: 'node-esm', re: new RegExp(`Cannot find module '([^\\n]+?)' imported from ${IMPORTADOR}`, 'g') },
  { formato: 'node-cjs', re: /Cannot find module '([^'\n]+)'[ \t]*\r?\n[\s#]*Require stack:[ \t]*\r?\n[\s#]*- ([^\r\n]+)/g },
  { formato: 'pacote', re: new RegExp(`Cannot find package '([^'\\n]+)' imported from ${IMPORTADOR}`, 'g') },
];

// Jest com moduleNameMapper (4.0.5): quando o mapper casa e o destino não existe, o jest-resolve não diz
// `Cannot find module`, e sim `Could not locate module X mapped as:` seguido do caminho mapeado, sem o
// importador. Ele sai do primeiro quadro `at ... (arquivo:linha:coluna)` fora de node_modules até o
// próximo erro ou suíte; sem quadro, importador vazio, e o harness recusa.
const MAPEADO = /Could not locate module ([^\n]+?) mapped as:[ \t]*\r?\n[\s#]*([^\r\n]+?)\.?[ \t]*\r?\n/g;
const QUADRO = /^[\s#]*at (?:[^\n]*? \()?([^\n]+?):\d+:\d+\)?[ \t]*$/gm;
function errosMapeados(saida) {
  const achados = [];
  for (const m of saida.matchAll(MAPEADO)) {
    const inicio = m.index + m[0].length;
    const fim = [saida.indexOf('Could not locate module', inicio), saida.indexOf('\u25cf ', inicio)].filter(i => i >= 0).reduce((a, b) => Math.min(a, b), saida.length);
    const quadro = [...saida.slice(inicio, fim).matchAll(QUADRO)].map(q => q[1]).find(f => !f.split(/[\\/]/).includes('node_modules'));
    achados.push({ pos: m.index, formato: 'jest-mapper', especificador: m[1], importador: quadro ?? '', mapeadoComo: m[2] });
  }
  return achados;
}

// Python: quem importou é o último quadro antes do erro (`arquivo:linha: in <module>` no pytest, `File "arquivo",
// line N` no unittest e no interpretador). `cannot import name` só é módulo quando a origem é um pacote.
// `'loja' is not a package`: `loja.py` está no lugar do pacote que a entrega vai criar.
const ERRO_PYTHON = /^[ \t#]*(?:E[ \t]+)?(?:ModuleNotFoundError: No module named '([^'\s/\\]+)'(; '[^'\s]+' is not a package)?|ImportError: cannot import name '([^'\s/\\]+)' from '([^'\s/\\]+)' \((?:unknown location|[^\n]*[\\/]__init__\.py)\))(?:\. Did you mean: [^\n]*)?[ \t]*\r?$/gm;
const QUADRO_PYTHON = /^[ \t#]*(?:File "([^"\n]+)", line \d+|(\S[^\n]*?):\d+: in )/gm;
function errosPython(saida) {
  const quadros = [...saida.matchAll(QUADRO_PYTHON)];
  let anterior = 0;
  return [...saida.matchAll(ERRO_PYTHON)].map(m => {
    const quadro = quadros.filter(q => q.index >= anterior && q.index < m.index).at(-1);
    anterior = m.index;
    return { pos: m.index, formato: m[1] ? 'python' : 'python-nome', especificador: m[1] ?? `${m[4]}.${m[3]}`, importador: quadro?.[1] ?? quadro?.[2] ?? '', ...(m[2] ? { paiSemPacote: true } : {}) };
  });
}

// Erros de módulo ausente na saída, na ordem em que aparecem, sem repetição.
export function errosDeModulo(texto, python = false) {
  // Cor não faz parte da mensagem, e nas linhas de comentário o TAP do Node escreve `#` como `\#`.
  const saida = texto.replace(/\x1b\[[\d;]*[A-Za-z]/g, '').replace(/^[ \t]*# .*$/gm, l => l.replaceAll('\\#', '#'));
  const achados = [...errosMapeados(saida), ...(python ? errosPython(saida) : [])];
  for (const { formato, re, inverso } of PADROES) {
    for (const m of saida.matchAll(re)) {
      const importador = (inverso ? m[1] : m[2]).trim().replace(/(?:\.\s+Does the file exist\?.*|\s+\{|\.)$/, '');
      achados.push({ pos: m.index, formato, especificador: inverso ? m[2] : m[1], importador });
    }
  }
  const vistos = new Set();
  return achados.sort((a, b) => a.pos - b.pos).filter(a => {
    const chave = JSON.stringify([a.especificador, a.importador]);
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  }).map(({ pos, ...resto }) => resto);
}

function semUrl(p) {
  if (!p.startsWith('file://')) return p;
  try { return fileURLToPath(p); } catch { return p; }
}
// Path relativo à raiz, ou null se cair fora. Aceita a grafia física e a lógica da raiz (macOS /tmp).
function relativoDaRaiz(abs, raizes) {
  for (const raiz of raizes) {
    const rel = relative(raiz, abs).split('\\').join('/');
    if (rel && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)) return posix.normalize(rel);
    if (rel === '') return '.';
  }
  return null;
}

// ── Alias de import declarado (4.0.5) ─────────────────────────────────────────
// A SPEC declara { prefix, target, source }: `~/` → `apps/app/src`, conferido em `apps/app/tsconfig.json`.
// O script lê a fonte NA BASE, sem executar código, e confere que o mapa estático leva o prefixo ao
// destino: tsconfig/jsconfig (`compilerOptions.paths["~/*"]` com um destino só, relativo a baseUrl ou ao
// arquivo; `extends` não é seguido), Jest em JSON (`moduleNameMapper` em package.json ou
// jest.config.json, `^~/(.*)$` → `<rootDir>/src/$1`, sem rootDir próprio) e Babel em JSON (`alias` do
// module-resolver). O alias só vale para teste dentro do diretório da fonte. Devolve null ou o motivo.
const ESCAPE_REGEX = /[.*+?^${}()|[\]\\/]/g
export function semComentariosNemVirgulaFinal(texto) {
  const percorrer = (entrada, aoAchar) => {
    let saida = '', emString = false
    for (let i = 0; i < entrada.length; i++) {
      const c = entrada[i]
      if (emString) { saida += c; if (c === '\\') saida += entrada[++i] ?? ''; else if (c === '"') emString = false; continue }
      if (c === '"') { emString = true; saida += c; continue }
      const pulo = aoAchar(entrada, i)
      if (pulo === null) saida += c
      else i = pulo - 1
    }
    return saida
  }
  const semComentarios = percorrer(texto, (t, i) => t[i] === '/' && t[i + 1] === '/' ? (t.indexOf('\n', i) + 1 || t.length)
    : t[i] === '/' && t[i + 1] === '*' ? (t.indexOf('*/', i + 2) < 0 ? t.length : t.indexOf('*/', i + 2) + 2) : null)
  return percorrer(semComentarios, (t, i) => t[i] === ',' && /^\s*[}\]]/.test(t.slice(i + 1)) ? i + 1 : null)
}
const objeto = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const diretorioDaFonte = source => posix.dirname(source) === '.' ? '' : posix.dirname(source)
// O alias vale para o teste que mora sob o diretório da fonte e cuja fonte o confirma na base.
export function conferirAlias(alias, teste, ler, especificador) {
  const dir = diretorioDaFonte(alias.source)
  if (dir && !teste.startsWith(dir + '/')) return `o teste fica fora de ${dir}, onde ${alias.source} vale`
  return conferirFonteDoAlias(alias, ler, especificador)
}

// Em paths, uma chave exata vence. Entre curingas que casam, vale o maior prefixo
// antes do asterisco. Empate conserva a primeira chave na ordem do arquivo.
function regraDoImport(paths, esp) {
  if (Object.hasOwn(paths, esp)) return { chave: esp, trecho: '' }
  let melhor = null
  for (const chave of Object.keys(paths)) {
    const i = chave.indexOf('*')
    if (i < 0 || i <= (melhor?.inicio ?? -1) || i !== chave.lastIndexOf('*')) continue
    const fim = chave.slice(i + 1)
    if (esp.length >= i + fim.length && esp.startsWith(chave.slice(0, i)) && esp.endsWith(fim)) {
      melhor = { chave, inicio: i, trecho: esp.slice(i, esp.length - fim.length) }
    }
  }
  return melhor
}

// Recuse caminhos absolutos antes de posix.join, que apagaria a raiz de /src/*.
// A fonte pode ser de outro SO. Só aceitamos caminhos relativos com barras normais.
const caminhoRelativo = p => typeof p === 'string' && !posix.isAbsolute(p) && !/[:\\]/.test(p)

// No ensaio só há o prefixo. No portão também conferimos o import concreto.
export function conferirFonteDoAlias({ prefix, target, source }, ler, especificador) {
  const dir = diretorioDaFonte(source)
  const nome = posix.basename(source)
  const tipo = /^(?:ts|js)config(?:\.[^/]+)?\.json$/.test(nome) ? 'tsconfig' : ['package.json', 'jest.config.json'].includes(nome) ? 'jest'
    : ['.babelrc', '.babelrc.json', 'babel.config.json'].includes(nome) ? 'babel' : null
  if (!tipo) return `${source} não é lido sem executar código: só tsconfig/jsconfig, package.json (jest), jest.config.json e Babel em JSON`
  let texto, json
  try { texto = ler(source) }
  catch { return `${source} ausente na base ou ilegível` }
  try { json = JSON.parse(semComentariosNemVirgulaFinal(texto)) }
  catch (e) { return `${source} não foi lido na base como JSON: ${e.message.slice(0, 80)}` }
  const destinoDe = rel => posix.normalize(posix.join(dir || '.', rel)).replace(/\/+$/, '')
  if (tipo === 'tsconfig') {
    const co = objeto(json) && objeto(json.compilerOptions) ? json.compilerOptions : null
    const alvos = co && objeto(co.paths) ? co.paths[prefix + '*'] : undefined
    if (!Array.isArray(alvos)) return `${source} não tem compilerOptions.paths["${prefix}*"] (extends não é seguido)`
    if (alvos.length !== 1 || typeof alvos[0] !== 'string') return `compilerOptions.paths["${prefix}*"] precisa de um destino só, terminado em /*`
    if (!caminhoRelativo(alvos[0])) return `compilerOptions.paths["${prefix}*"] exige destino relativo`
    if (!alvos[0].endsWith('/*') || alvos[0].indexOf('*') !== alvos[0].length - 1) return `compilerOptions.paths["${prefix}*"] exige um único curinga final /*`
    if (co.baseUrl !== undefined && !caminhoRelativo(co.baseUrl)) return 'compilerOptions.baseUrl absoluto ou fora do formato'
    const destinoTS = rel => destinoDe(posix.join(co.baseUrl ?? '.', rel))
    const achado = destinoTS(alvos[0].slice(0, -2))
    if (achado !== target) return `compilerOptions.paths["${prefix}*"] leva a ${achado}, não a ${target}`
    if (especificador === undefined) return null
    const regra = regraDoImport(co.paths, especificador)
    if (!regra) return `compilerOptions.paths não cobre ${especificador}`
    if (regra.chave === prefix + '*') return null
    const valores = co.paths[regra.chave]
    const campo = `compilerOptions.paths["${regra.chave}"]`
    if (!Array.isArray(valores) || valores.length !== 1 || !caminhoRelativo(valores[0]) || valores[0].split('*').length > 2) {
      return `${campo} exige um único destino relativo verificável`
    }
    if (!regra.trecho && valores[0].includes('*')) return `${campo} usa curinga sem captura`
    const efetivo = destinoTS(valores[0].replace('*', () => regra.trecho))
    const esperado = posix.join(target, especificador.slice(prefix.length))
    return efetivo === esperado ? null : `${campo} leva a ${efetivo}, não a ${esperado}`
  }
  if (tipo === 'jest') {
    const jest = nome === 'package.json' ? (objeto(json) ? json.jest : undefined) : json
    if (!objeto(jest) || !objeto(jest.moduleNameMapper)) return `${source} não tem moduleNameMapper${nome === 'package.json' ? ' em jest' : ''}`
    if (jest.rootDir !== undefined) return 'rootDir próprio do Jest não é conferido'
    const chaves = [`^${prefix}(.*)$`, `^${prefix.replace(ESCAPE_REGEX, '\\$&')}(.*)$`]
    const chave = Object.keys(jest.moduleNameMapper).find(k => chaves.includes(k))
    const valor = chave === undefined ? undefined : jest.moduleNameMapper[chave]
    if (typeof valor !== 'string' || !valor.startsWith('<rootDir>/') || !valor.endsWith('/$1')) return `moduleNameMapper sem ^${prefix}(.*)$ → <rootDir>/<destino>/$1`
    const achado = destinoDe(valor.slice('<rootDir>/'.length, -'/$1'.length))
    return achado === target ? null : `moduleNameMapper leva ${prefix} a ${achado}, não a ${target}`
  }
  const plugin = objeto(json) && Array.isArray(json.plugins) ? json.plugins.find(p => Array.isArray(p) && ['module-resolver', 'babel-plugin-module-resolver'].includes(p[0])) : undefined
  const valor = plugin && objeto(plugin[1]) && objeto(plugin[1].alias) ? plugin[1].alias[prefix.slice(0, -1)] : undefined
  if (typeof valor !== 'string') return `${source} não tem alias "${prefix.slice(0, -1)}" no module-resolver`
  if (!caminhoRelativo(valor)) return 'o module-resolver exige destino relativo'
  const achado = destinoDe(valor)
  return achado === target ? null : `o module-resolver leva ${prefix} a ${achado}, não a ${target}`
}
// Lê a fonte na base: o alias que vale é o que o repositório já tinha, não um que o portão criou.
function lerDaBase(base) {
  return source => execFileSync('git', ['cat-file', 'blob', `${base}:${source}`], { env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024 }).toString('utf8')
}
// Ensaio do portão (4.0.6): cada alias declarado conferido na fonte da base, na ordem da declaração.
// A conferência amarra base e declaração: a resposta de outro pedido não confere.
export function conferirAliasesNaBase(base, declarados, ler = lerDaBase(base)) {
  const aliases = declarados.map(a => ({ prefix: a.prefix, motivo: conferirFonteDoAlias(a, ler) ?? '' }))
  return { aliases, conferencia: crc32(JSON.stringify(ordenado({ base, declarados, aliases }))) }
}

export function aliasDoImport(aliases, esp) {
  return aliases.filter(a => esp.startsWith(a.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0]
}

// Classifica e resolve um erro. O especificador relativo resolve a partir do arquivo de teste; o
// importador da mensagem precisa ser esse arquivo (Jest e Vite o mostram relativo ao pacote).
// Cada alias traz a conferência do import concreto ou o motivo de uma recusa prévia.
export function resolverErro(erro, teste, raizes, aliases = []) {
  const { formato, especificador } = erro;
  const importador = semUrl(erro.importador);
  let importadorRel = null;
  if (isAbsolute(importador)) importadorRel = relativoDaRaiz(importador, raizes);
  else {
    const n = posix.normalize(importador.split('\\').join('/').replace(/^\.\//, ''));
    if (n !== '..' && !n.startsWith('../')) importadorRel = n;
  }
  // Texto que o runner ponha depois do caminho, separado por espaço, não muda quem importou.
  if (importadorRel?.startsWith(teste) && /^[.:,;)]?\s/.test(importadorRel.slice(teste.length))) importadorRel = teste;
  const importadorConfere = !!importadorRel && (importadorRel === teste || teste.endsWith('/' + importadorRel));
  if (formato.startsWith('python')) return { formato, especificador, importador: erro.importador, importadorConfere, tipo: formato, resolvido: null };
  const esp = semUrl(especificador);
  let tipo, resolvido = null;
  if (formato === 'pacote') tipo = 'externo';
  else if (esp === '.' || esp === '..' || esp.startsWith('./') || esp.startsWith('../')) {
    let r = posix.normalize(posix.join(posix.dirname(teste), esp));
    if (r.length > 1) r = r.replace(/\/+$/, '');
    if (r === '..' || r.startsWith('../') || posix.isAbsolute(r)) tipo = 'fora';
    else { tipo = 'relativo'; resolvido = r; }
  } else if (isAbsolute(esp)) {
    const r = relativoDaRaiz(esp, raizes);
    if (r === null) tipo = 'fora';
    else { tipo = 'absoluto'; resolvido = r; }
  } else tipo = 'externo';
  let aliasRecusado = null;
  const alias = tipo === 'externo' && formato !== 'pacote' ? aliasDoImport(aliases, esp) : undefined;
  const motivo = alias?.conferir ? alias.conferir(esp) : alias?.motivo;
  if (motivo) aliasRecusado = `${alias.prefix}: ${motivo}`;
  else if (alias) {
    const r = posix.normalize(posix.join(alias.target, esp.slice(alias.prefix.length))).replace(/\/+$/, '');
    if (r === alias.target || r.startsWith(alias.target + '/')) { tipo = 'alias'; resolvido = r; }
    else tipo = 'fora';
  }
  // O Jest já diz para onde mapeou: precisa ser o caminho que a declaração conferida dá.
  if (formato === 'jest-mapper' && tipo === 'alias') {
    const mapeado = isAbsolute(semUrl(erro.mapeadoComo ?? '')) ? relativoDaRaiz(semUrl(erro.mapeadoComo), raizes) : null;
    if (mapeado !== resolvido) { aliasRecusado = `o Jest mapeou ${esp} para ${String(erro.mapeadoComo).slice(0, 80)}, não para ${resolvido}`; tipo = 'externo'; resolvido = null; }
  } else if (formato === 'jest-mapper') {
    // Mapeado sem alias declarado, ou especificador relativo/absoluto redirecionado pelo mapper: o arquivo
    // que faltou é o do mapper, não o que a resolução daqui mediria.
    if (!aliasRecusado) aliasRecusado = `${esp} foi mapeado pelo Jest para ${String(erro.mapeadoComo).slice(0, 80)} sem alias declarado em importAliases`;
    tipo = 'externo'; resolvido = null;
  }
  // Arquivo dentro de node_modules é de pacote, mesmo quando o Node ESM o relata por caminho absoluto.
  if (resolvido !== null && resolvido.split('/').includes('node_modules')) { tipo = 'externo'; resolvido = null; }
  return { formato, especificador, importador: erro.importador, importadorConfere, tipo, resolvido, ...(aliasRecusado ? { aliasRecusado } : {}) };
}

// Ausente só conta se o diretório existente mais próximo continua dentro da raiz física: um pai que é
// link para fora faria a entrega "criar" o módulo fora do workspace (`fora`).
function naWorktree(raiz, p) {
  try {
    const s = lstatSync(resolve(raiz, p));
    return s.isSymbolicLink() ? 'link' : s.isFile() ? 'arquivo' : s.isDirectory() ? 'diretorio' : 'outro';
  } catch (e) {
    if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e;
  }
  let pai = posix.dirname(p);
  for (;;) {
    try { lstatSync(resolve(raiz, pai)); break; }
    catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e; }
    pai = posix.dirname(pai);
  }
  const rel = relative(raiz, realpathSync(resolve(raiz, pai)));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)) ? 'ausente' : 'fora';
}
// Tipo de cada path na árvore da base, relativo ao cwd. Com -t o ls-tree mostra a entrada de um diretório pedido mesmo quando outro path pedido o faz descer nele; só a entrada exata de cada path conta.
function naBase(base, paths) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
  for (const k of ['GIT_LITERAL_PATHSPECS', 'GIT_GLOB_PATHSPECS', 'GIT_NOGLOB_PATHSPECS', 'GIT_ICASE_PATHSPECS']) delete env[k];
  const saida = paths.length ? execFileSync('git', ['--literal-pathspecs', 'ls-tree', '-zt', base + '^{tree}', '--', ...paths], { env, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString('utf8') : '';
  const tipos = new Map(saida.split('\0').filter(Boolean).map(linha => {
    const tab = linha.indexOf('\t');
    const [modo, tipo] = linha.slice(0, tab).split(' ');
    return [linha.slice(tab + 1), tipo === 'tree' ? 'diretorio' : tipo === 'commit' ? 'submodulo' : modo === '120000' ? 'link' : 'arquivo'];
  }));
  return Object.fromEntries(paths.map(p => [p, tipos.get(p) ?? 'ausente']));
}

function ordenado(v) {
  if (Array.isArray(v)) return v.map(ordenado);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenado(v[k])]));
  return v;
}

// Roda o comando do teste. Em Python, `odin_procurado.py` entra como sitecustomize e anota onde cada módulo foi
// procurado; a última busca por um nome é a que falhou.
function executar(comando, raiz, python) {
  const timeout = Number(process.env.ODIN_MODULO_TIMEOUT_MS) > 0 ? Number(process.env.ODIN_MODULO_TIMEOUT_MS) : 300000;
  const opcoes = { shell: true, cwd: raiz, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout };
  if (!python) return { proc: spawnSync(comando, opcoes) };
  const temporario = mkdtempSync(join(tmpdir(), 'odin-procurado-'));
  try {
    const anotacao = join(temporario, 'buscas');
    copyFileSync(new URL('odin_procurado.py', import.meta.url), join(temporario, 'sitecustomize.py'));
    const env = { ...process.env, ODIN_PROCURADO: anotacao, PYTHONPATH: [temporario, process.env.PYTHONPATH].filter(Boolean).join(delimiter) };
    const proc = spawnSync(comando, { ...opcoes, env });
    const linhas = existsSync(anotacao) ? readFileSync(anotacao, 'utf8').split('\n').filter(Boolean) : [];
    return { proc, buscas: new Map(linhas.map(l => l.split('\0')).map(([nome, ...pastas]) => [nome, pastas])) };
  } finally {
    rmSync(temporario, { recursive: true, force: true });
  }
}

const temPython = dir => {
  let itens;
  try { itens = readdirSync(dir, { withFileTypes: true }); } catch { return false; }
  return itens.some(i => i.isFile() && i.name.endsWith('.py')) || itens.some(i => i.isDirectory() && temPython(join(dir, i.name)));
};
// Pastas do projeto onde o Python procurou o módulo do erro, na ordem dele: a do pacote pai ou, no nome de topo, as do
// sys.path. Sem `procurado`, o interpretador não mostrou a busca. `semPython` é a pasta comum do projeto (docker/) que o
// Python toma por pacote quando a dependência de mesmo nome não está instalada.
export const LIMITE_PASTAS = 20;
function procuraDoPython({ especificador, paiSemPacote }, buscas, raizes, raiz) {
  const pai = especificador.split('.').slice(0, -1);
  const busca = buscas.get(paiSemPacote ? pai.join('.') : especificador);
  if (!busca) return {};
  let procurado = [...new Set(busca.map(p => relativoDaRaiz(p, raizes)))].filter(p => p !== null && !/(?:^|\/)(?:site|dist)-packages(?:\/|$)/.test(p)).slice(0, LIMITE_PASTAS);
  if (paiSemPacote) procurado = procurado.map(p => posix.join(p, pai.at(-1))).filter(p => naWorktree(raiz, p + '.py') === 'arquivo').slice(0, 1);
  const semPython = !paiSemPacote && pai.length > 0 && procurado.length > 0 && !procurado.some(p => temPython(resolve(raiz, p)));
  return { procurado, ...(semPython ? { semPython } : {}) };
}

export function medir(base, teste, comando, raiz = process.cwd(), declarados = null) {
  if (!/^(?:HEAD|[0-9a-f]{40}|[0-9a-f]{64})$/.test(base ?? '')) throw new Error('baseRef precisa ser HEAD ou SHA completo em minúsculas');
  if (typeof teste !== 'string' || !teste || isAbsolute(teste) || /[:\\]/.test(teste) || posix.normalize(teste) !== teste || teste.startsWith('../')) throw new Error(`arquivo de teste inválido: ${teste}`);
  if (typeof comando !== 'string' || !comando.trim()) throw new Error('comando vazio');
  execFileSync('git', ['rev-parse', '--verify', '--quiet', base + '^{commit}'], { stdio: ['ignore', 'ignore', 'pipe'] });
  // Capture as fontes antes do comando, mesmo quando a referência é HEAD.
  const ler = lerDaBase(base);
  const aliases = (declarados ?? []).map(a => {
    let texto;
    try { texto = ler(a.source); }
    catch { return { ...a, motivo: `${a.source} ausente na base ou ilegível` }; }
    return { ...a, conferir: esp => conferirAlias(a, teste, () => texto, esp) };
  });
  const fisica = realpathSync(raiz);
  // macOS: /tmp e /var são links para /private/...; as duas grafias da raiz valem.
  const raizes = [...new Set([resolve(raiz), fisica].flatMap(r => [r, /^\/private\/(?:tmp|var)\//.test(r) ? r.slice('/private'.length) : /^\/(?:tmp|var)\//.test(r) ? '/private' + r : r]))];
  const python = teste.endsWith('.py');
  const { proc, buscas } = executar(comando, raiz, python);
  if (proc.error || proc.signal) throw new Error(`o comando não terminou: ${proc.error?.message ?? proc.signal}`);
  const modulos = errosDeModulo(`${proc.stdout ?? ''}\n${proc.stderr ?? ''}`, python)
    .map(e => ({ ...resolverErro(e, teste, raizes, aliases), ...(e.formato.startsWith('python') ? procuraDoPython(e, buscas, raizes, fisica) : {}) }));
  const caminhos = m => m.formato.startsWith('python') ? candidatosPython(m.especificador, m.procurado ?? []) : m.resolvido === null ? [] : candidatosDoModulo(m.resolvido);
  const baseTipos = naBase(base, [...new Set(modulos.flatMap(caminhos))]);
  for (const m of modulos) m.candidatos = caminhos(m).map(p => ({ path: p, worktree: naWorktree(fisica, p), base: baseTipos[p] }));
  const resultado = { base, teste, comando, ...(declarados ? { aliases: declarados } : {}), exitCode: proc.status, modulos };
  return { ...resultado, conferencia: crc32(JSON.stringify(ordenado(resultado))) };
}

// Forma compacta (4.0.4): só o que o controlador confere, num tamanho que não depende do comando nem
// do volume da saída do runner (há teto de módulos por teste). `alvo` = CRC-32 de [base, teste, comando], recalculado pelo controlador.
// Por módulo, `candidatos` = CRC-32 da lista de caminhos que o script mediu (o controlador calcula a
// mesma lista a partir de `resolvido`) e `presentes` = só os candidatos que não estão ausentes na
// worktree e na base, com os dois estados. Um candidato fora de `presentes` está ausente nos dois.
// `importador` só sai quando não confere com o teste, para a recusa citar quem importou, cortado em
// LIMITE_IMPORTADOR caracteres: ele só ilustra a recusa. Entradas idênticas (o mesmo import relatado por
// dois formatos) saem uma vez. Só os LIMITE_MODULOS primeiros módulos entram, e `modulosNaSaida` conta
// todos: com mais erros de módulo que isso, o controlador recusa o teste. Assim o tamanho da linha tem
// teto, por mais erros de módulo que o runner imprima (revisão adversarial da 4.0.4).
export const LIMITE_MODULOS = 5;
export const LIMITE_IMPORTADOR = 120;
export function compactar({ base, teste, comando, aliases, exitCode, modulos }) {
  const vistos = new Set();
  const unicos = modulos.map(m => ({
    especificador: m.especificador,
    tipo: m.tipo,
    ...(m.resolvido !== null ? { resolvido: m.resolvido } : {}),
    ...(m.procurado ? { procurado: m.procurado } : {}),
    ...(m.semPython ? { semPython: true } : {}),
    importadorConfere: m.importadorConfere,
    ...(m.importadorConfere ? {} : { importador: m.importador.slice(0, LIMITE_IMPORTADOR) }),
    ...(m.aliasRecusado ? { aliasRecusado: m.aliasRecusado.slice(0, LIMITE_IMPORTADOR) } : {}),
    candidatos: crc32(JSON.stringify(m.candidatos.map(c => c.path))),
    presentes: m.candidatos.filter(c => c.worktree !== 'ausente' || c.base !== 'ausente'),
  })).filter(m => {
    const chave = JSON.stringify(ordenado(m));
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
  const r = {
    // Com --aliases, o alvo amarra também a declaração: medir com outra lista é medir outra coisa.
    alvo: crc32(JSON.stringify(aliases ? [base, teste, comando, ordenado(aliases)] : [base, teste, comando])),
    exitCode,
    modulosNaSaida: unicos.length,
    modulos: unicos.slice(0, LIMITE_MODULOS),
  };
  return { ...r, conferencia: crc32(JSON.stringify(ordenado(r))) };
}

// Node 22 anterior a import.meta.main também precisa reconhecer o caminho por link.
export function executadoDiretamente(meta) {
  if (meta.main !== undefined) return meta.main;
  try { return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(meta.url)); }
  catch { return false; }
}

if (executadoDiretamente(import.meta)) {
  try {
    const args = process.argv.slice(2);
    const compacto = args[0] === '--compacto';
    if (compacto) args.shift();
    const lerDeclarados = (opcao, texto) => {
      const lista = JSON.parse(texto);
      if (!Array.isArray(lista) || !lista.length || lista.some(a => !objeto(a) || Object.keys(a).sort().join() !== 'prefix,source,target'
        || !/^[^./\s*][^\s*]*\/$/.test(a.prefix) || [a.target, a.source].some(p => typeof p !== 'string' || !p || p === '.' || p.endsWith('/') || posix.normalize(p) !== p || p.startsWith('../') || posix.isAbsolute(p) || /[:\\]/.test(p)))) {
        throw new Error(`${opcao}: lista de { prefix, target, source } com prefixo terminado em / e caminhos relativos à raiz`);
      }
      return lista;
    };
    if (args[0] === '--conferir-aliases') {
      if (compacto || args.length !== 3) throw new Error('uso: modulo-ausente.mjs --conferir-aliases <json> <baseRef>');
      process.stdout.write(JSON.stringify(conferirAliasesNaBase(args[2], lerDeclarados('--conferir-aliases', args[1]))) + '\n');
    } else {
      let declarados = null;
      if (args[0] === '--aliases') {
        declarados = lerDeclarados('--aliases', args[1]);
        args.splice(0, 2);
      }
      if (args.length !== 3) throw new Error('uso: modulo-ausente.mjs [--compacto] [--aliases <json>] <baseRef> <arquivo de teste> <comando>');
      const [base, teste, comando] = args;
      const { conferencia, ...medido } = medir(base, teste, comando, process.cwd(), declarados);
      process.stdout.write(JSON.stringify(compacto ? compactar(medido) : { ...medido, conferencia }) + '\n');
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
