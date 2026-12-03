#!/usr/bin/env node
// Módulo ausente no portão TDD (odin 4.0.3, issue 231). Uma reprodução que falha porque o próprio
// teste importa um módulo que a entrega vai criar é o comportamento ausente, não infraestrutura
// quebrada. Quem decide isso é o controlador do harness, e ele não confia na palavra do mecânico:
// este script roda o comando do teste, lê na saída do runner o erro de módulo ausente, resolve o
// caminho relativo ao arquivo de teste e mede a existência de cada candidato na worktree (fs) e na
// base (git). O harness confere unidades, apoio e o resto; aqui só se mede.
//
// Uso, da raiz do workspace: node modulo-ausente.mjs [--compacto] <baseRef> <arquivo de teste> <comando>
// Saída: JSON em stdout com `conferencia`, o CRC-32 da serialização canônica (chaves em ordem).
// `--compacto` (4.0.4) é a forma que o harness pede: o mecânico transcreve o JSON, e a forma
// completa (base, teste, comando e uns 45 candidatos por módulo) tinha uns 6 KB por teste; com 28
// testes a transcrição falhou no parse. Ver `compactar`.
//
// Formatos reconhecidos: Jest (`Cannot find module 'X' from 'Y'`), Vite/Vitest (`Failed to resolve
// import "X" from "Y"`), Node ESM (`Cannot find module 'X' imported from Y`) e Node CJS
// (`Cannot find module 'X'` seguido de `Require stack:`). `Cannot find package` sai como externo.
// Limitação: alias de import (`~/x`, `@/x`, moduleNameMapper, paths do tsconfig) e módulos Python
// não são resolvidos; saem como externos e o harness os recusa.
import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, posix, sep } from 'node:path';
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

// `inverso`: o importador vem antes do especificador na mensagem. `[\s#]*` aceita o prefixo `# ` que o
// TAP do node --test põe nas linhas de stderr.
const PADROES = [
  { formato: 'jest', re: /Cannot find module '([^'\n]+)' from '([^'\n]+)'/g },
  { formato: 'vite', re: /Failed to resolve import "([^"\n]+)" from "([^"\n]+)"/g },
  { formato: 'vite-node', re: /Failed to load url ([^\s()]+) \(resolved id: [^)\n]*\) in ([^\s'"]+?)\.?(?=\s|$)/g },
  { formato: 'typescript', inverso: true, re: /([^\s'"()]+?)(?::\d+:\d+ - |\(\d+,\d+\): )error TS2307: Cannot find module '([^'\n]+)'/g },
  { formato: 'node-esm', re: /Cannot find module '([^'\n]+)' imported from ['"]?([^\s'"]+)/g },
  { formato: 'node-cjs', re: /Cannot find module '([^'\n]+)'[ \t]*\r?\n[\s#]*Require stack:[ \t]*\r?\n[\s#]*- ([^\r\n]+)/g },
  { formato: 'pacote', re: /Cannot find package '([^'\n]+)' imported from ['"]?([^\s'"]+)/g },
];

// Erros de módulo ausente na saída, na ordem em que aparecem, sem repetição.
export function errosDeModulo(saida) {
  const achados = [];
  for (const { formato, re, inverso } of PADROES) {
    for (const m of saida.matchAll(re)) achados.push({ pos: m.index, formato, especificador: inverso ? m[2] : m[1], importador: (inverso ? m[1] : m[2]).trim() });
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

// Classifica e resolve um erro. O especificador relativo resolve a partir do arquivo de teste; o
// importador da mensagem precisa ser esse arquivo (Jest e Vite o mostram relativo ao pacote).
export function resolverErro(erro, teste, raizes) {
  const { formato, especificador } = erro;
  const importador = semUrl(erro.importador);
  let importadorRel = null;
  if (isAbsolute(importador)) importadorRel = relativoDaRaiz(importador, raizes);
  else {
    const n = posix.normalize(importador.split('\\').join('/').replace(/^\.\//, ''));
    if (n !== '..' && !n.startsWith('../')) importadorRel = n;
  }
  const importadorConfere = !!importadorRel && (importadorRel === teste || teste.endsWith('/' + importadorRel));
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
  // Arquivo dentro de node_modules é de pacote, mesmo quando o Node ESM o relata por caminho absoluto.
  if (resolvido !== null && resolvido.split('/').includes('node_modules')) { tipo = 'externo'; resolvido = null; }
  return { formato, especificador, importador: erro.importador, importadorConfere, tipo, resolvido };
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

export function medir(base, teste, comando, raiz = process.cwd()) {
  if (!/^(?:HEAD|[0-9a-f]{40}|[0-9a-f]{64})$/.test(base ?? '')) throw new Error('baseRef precisa ser HEAD ou SHA completo em minúsculas');
  if (typeof teste !== 'string' || !teste || isAbsolute(teste) || /[:\\]/.test(teste) || posix.normalize(teste) !== teste || teste.startsWith('../')) throw new Error(`arquivo de teste inválido: ${teste}`);
  if (typeof comando !== 'string' || !comando.trim()) throw new Error('comando vazio');
  execFileSync('git', ['rev-parse', '--verify', '--quiet', base + '^{commit}'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const fisica = realpathSync(raiz);
  // macOS: /tmp e /var são links para /private/...; as duas grafias da raiz valem.
  const raizes = [...new Set([resolve(raiz), fisica].flatMap(r => [r, /^\/private\/(?:tmp|var)\//.test(r) ? r.slice('/private'.length) : /^\/(?:tmp|var)\//.test(r) ? '/private' + r : r]))];
  const timeout = Number(process.env.ODIN_MODULO_TIMEOUT_MS) > 0 ? Number(process.env.ODIN_MODULO_TIMEOUT_MS) : 300000;
  const proc = spawnSync(comando, { shell: true, cwd: raiz, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout });
  if (proc.error || proc.signal) throw new Error(`o comando não terminou: ${proc.error?.message ?? proc.signal}`);
  const modulos = errosDeModulo(`${proc.stdout ?? ''}\n${proc.stderr ?? ''}`).map(e => resolverErro(e, teste, raizes));
  const paths = [...new Set(modulos.filter(m => m.resolvido !== null).flatMap(m => candidatosDoModulo(m.resolvido)))];
  const baseTipos = naBase(base, paths);
  for (const m of modulos) {
    m.candidatos = m.resolvido === null ? [] : candidatosDoModulo(m.resolvido).map(p => ({ path: p, worktree: naWorktree(fisica, p), base: baseTipos[p] }));
  }
  const resultado = { base, teste, comando, exitCode: proc.status, modulos };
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
export function compactar({ base, teste, comando, exitCode, modulos }) {
  const vistos = new Set();
  const unicos = modulos.map(m => ({
    especificador: m.especificador,
    tipo: m.tipo,
    ...(m.resolvido !== null ? { resolvido: m.resolvido } : {}),
    importadorConfere: m.importadorConfere,
    ...(m.importadorConfere ? {} : { importador: m.importador.slice(0, LIMITE_IMPORTADOR) }),
    candidatos: crc32(JSON.stringify(m.candidatos.map(c => c.path))),
    presentes: m.candidatos.filter(c => c.worktree !== 'ausente' || c.base !== 'ausente'),
  })).filter(m => {
    const chave = JSON.stringify(ordenado(m));
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
  const r = {
    alvo: crc32(JSON.stringify([base, teste, comando])),
    exitCode,
    modulosNaSaida: unicos.length,
    modulos: unicos.slice(0, LIMITE_MODULOS),
  };
  return { ...r, conferencia: crc32(JSON.stringify(ordenado(r))) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const compacto = args[0] === '--compacto';
    const [base, teste, comando] = compacto ? args.slice(1) : args;
    const { conferencia, ...medido } = medir(base, teste, comando);
    process.stdout.write(JSON.stringify(compacto ? compactar(medido) : { ...medido, conferencia }) + '\n');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
