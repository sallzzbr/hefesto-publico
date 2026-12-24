#!/usr/bin/env node
// Mutação textual das linhas que a entrega acrescentou (odin 3.1.0, fase Mutar do dev-loop). Mede se
// os testes da SPEC (e os reforços aceitos) percebem uma troca de comportamento no código novo. A
// worktree nunca é tocada: cada mutante é aplicado numa cópia descartável, e o script confere no fim
// que a worktree está como estava.
//
//   medir <baseRef|HEAD> '<excluidos-json>' '<comandos-json>'
//         [--vincular '<json>'] [--pai <dir>] [--max <n, até 20>] [--timeout <segundos por comando>]
//         [--prioridade '<json [{id?, path, trecho, operador, de, para}]>'] [--reforcos '<json>']
//         [--projeto '<json de comandos>']
//
// Cada mutante traz `mortoPor`: o primeiro comando que o derrubou (null se sobreviveu), para o harness
// só aceitar reforço cujo comando matou o mutante. Com reforços todos os comandos rodam e
// `tambemMortoPor` registra as mortes adicionais. `resultado` é morto, sobrevivente ou nao-medido (com
// `motivo`). Com o controle verde, saída 85 (o arquivo não carregou) é morte, e 86 (sem prova do arquivo
// executado) deixa só aquele mutante sem medição. O campo `trecho` traz a linha original sem espaços nas pontas,
// que com path, operador, de e para identifica a mesma troca quando a linha muda de número.
// `--projeto` traz testes que já existiam (provas legadas, suíte do projeto). Só o sobrevivente roda contra eles, até 5 vezes
// o `--timeout` no total: se um ficar vermelho, um teste antigo já percebe a troca e ela sai morta (issue 297). O que não
// passa sem a troca fica fora, com o código de saída em `testesDoProjeto`; `vivoEm` lista os que seguiram verdes com ela.
// O teste precisa ler a cópia, onde está o mutante (issue 296). Na cópia isolada, o pacote do monorepo que o
// `node_modules` alcança por link aponta para a pasta dele na cópia, e o `uv run` tem ambiente próprio. Se o controle
// não passa assim, a medição volta às pastas reais. Sobrevivente que algum comando pode cobrir pela pasta real (pacote
// que só abre compilado, instalação Python editável) sai como nao-medido: ali não há mutante para perceber.
// A amostra: o rodízio por arquivo decide a cota de cada um; dentro dele, um mutante por linha, com
// passo uniforme do começo ao fim (decisão do dono, 2026-11-16: antes saíam só as primeiras linhas);
// só o teto que sobra volta às outras trocas de uma linha já amostrada.
// uv e pnpm 11 sincronizam a pasta de dependências antes do comando e, pelo link, regravariam a do projeto com o
// caminho da cópia: o uv recebe outro ambiente ou a ordem de não sincronizar, e a conferência do pnpm é desligada.
// `vinculosAlterados` lista o que ainda assim mudou nessas pastas.
// `--prioridade` põe antes, dentro do teto, a mesma troca de um sobrevivente real pendente.
// Saída: um JSON em stdout com `conferencia`, o CRC-32 da serialização canônica (chaves em ordem
// alfabética, sem espaços) do resto, no mesmo algoritmo do `crc32` do harness, que recalcula e recusa
// transcrição errada. Erro de argumento ou de ambiente sai diferente de 0 com a mensagem em stderr,
// nunca com JSON parcial.
//
// Operadores textuais, sem AST: comparação, lógicos, booleanos e `return <expr>` (vira null/None).
// Comentário, texto entre aspas, regex e template não geram mutante; o resíduo (texto de JSX, genéricos) vira
// sobrevivente que o confirmador de equivalência descarta. `<` e `>` soltos só valem com espaço dos
// dois lados, para não tocar em seta, genérico e anotação de tipo.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, constants, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, parse, posix, relative, sep } from 'node:path';
import { impressoesDaMutacao } from './hashes-testes.mjs';
import { crc32 } from './crc32.mjs';
import { dentro, git, gitEnv as env, lstatExiste, pacotesDaPasta, parseOptionPairs, relativoSeguro, resolveCopyParent, retratoDosVinculos, vinculosAlterados, writeGitBlocker } from './copia-descartavel.mjs';

const LIMITE = 20;
const TIMEOUT_PADRAO = 120;
// `uv run` sincroniza o ambiente antes do comando; `--no-sync` usa o que encontra, sem gravar nele.
const USA_UV_RUN = /\buv\s+run\b(?!.*\s--no-sync\b)/;
const ELEGIVEL = /\.(?:js|mjs|cjs|ts|tsx|jsx|py)$/;
// Só arquivo regular de texto UTF-8 conta e vira mutante: link simbólico seria lido pelo alvo (que pode
// estar fora do workspace) e binário não tem linha a mutar.
const textoRegular = p => {
  if (!lstatSync(p).isFile()) return false;
  const bytes = readFileSync(p);
  return !bytes.includes(0) && Buffer.from(bytes.toString('utf8'), 'utf8').equals(bytes);
};
const listaJson = (texto, nome, { vazio, item, descricao }) => {
  let v;
  try { v = JSON.parse(texto); } catch { throw new Error(`${nome}: JSON inválido`); }
  if (!Array.isArray(v) || (!vazio && !v.length) || !v.every(item)) throw new Error(`${nome}: esperado array JSON${vazio ? '' : ' não vazio'} de ${descricao ?? (item === relativoSeguro ? 'paths relativos' : 'comandos (texto não vazio)')}`);
  return v;
};
const comandoNaoVazio = c => typeof c === 'string' && c.trim();

const ordenado = v => Array.isArray(v) ? v.map(ordenado)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenado(v[k])])) : v;

function opcoes(resto) {
  const o = parseOptionPairs(resto, ['--vincular', '--pai', '--max', '--timeout', '--prioridade', '--reforcos', '--projeto']);
  const inteiro = (nome, padrao) => {
    if (o[nome] === undefined) return padrao;
    if (!/^[1-9]\d*$/.test(o[nome])) throw new Error(`--${nome}: inteiro positivo esperado`);
    return Number(o[nome]);
  };
  return {
    pai: o.pai,
    vincular: o.vincular === undefined ? [] : listaJson(o.vincular, '--vincular', { vazio: true, item: relativoSeguro }).map(p => posix.normalize(p)),
    max: Math.min(inteiro('max', LIMITE), LIMITE),
    timeout: inteiro('timeout', TIMEOUT_PADRAO),
    reforcos: o.reforcos === undefined ? [] : listaJson(o.reforcos, '--reforcos', { vazio: true, item: relativoSeguro }),
    projeto: o.projeto === undefined ? [] : listaJson(o.projeto, '--projeto', { vazio: true, item: comandoNaoVazio }),
    prioridade: o.prioridade === undefined ? [] : listaJson(o.prioridade, '--prioridade', { vazio: true, item: x => x && typeof x === 'object' && relativoSeguro(x.path) && (x.id === undefined || typeof x.id === 'string') && ['trecho', 'operador', 'de', 'para'].every(k => typeof x[k] === 'string' && x[k]), descricao: 'objetos { path, trecho, operador, de, para }' }),
  };
}

// Marca, caractere a caractere, o que é código. Ficam de fora comentário (`//`, `/* */` em JS; `#` em Python), texto
// entre aspas (e aspas triplas em Python), regex e template literal inteiro, com o que houver em `${ }`.
const ANTES_DE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
// Barra seguida de nome de tag e `>`, ou de letra que não é flag, é texto de JSX.
const REGEX = /\/(?:[^\\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/(?![\w.:-]*>)[dgimsuvy]*(?![\w$])/y;
const PALAVRA = /[\w$\u0080-\uffff]+/y;
function mascaraDeCodigo(texto, py) {
  const n = texto.length;
  const codigo = new Uint8Array(n);
  const casar = (regex, i) => { regex.lastIndex = i; return regex.exec(texto)?.[0]; };
  // Uma entrada por `${` aberto, com as chaves abertas dentro dele. `operando`: a barra seguinte divide; sem ele, abre regex.
  let chaves = [], parenteses = [], inicioDoTemplate = -1, solta = -1, operando = false, palavra = '', i = 0;
  // Avança o texto do template até a crase que o fecha ou o próximo `${`.
  const seguirTemplate = () => {
    while (i < n && texto[i] !== '`' && !texto.startsWith('${', i)) i += texto[i] === '\\' ? 2 : 1;
    if (texto[i] === '$') { chaves.push(0); operando = false; i += 2; } else if (i < n) { operando = true; i++; if (!chaves.length) inicioDoTemplate = -1; }
  };
  for (;;) {
    if (i >= n) {
      if (inicioDoTemplate < 0) return codigo;
      // Crase que nunca fecha não abre template: retoma logo depois dela, para não esconder o resto do arquivo.
      solta = inicioDoTemplate; i = solta; inicioDoTemplate = -1; chaves = []; parenteses = [];
    }
    const c = texto[i];
    if ((!py && c === '/' && texto[i + 1] === '/') || (py && c === '#')) { while (i < n && texto[i] !== '\n') i++; continue; }
    if (!py && c === '/' && texto[i + 1] === '*') { const f = texto.indexOf('*/', i + 2); i = f < 0 ? n : f + 2; continue; }
    if (c === '"' || c === "'") {
      const aspas = py && texto.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      i += aspas.length;
      while (i < n && !texto.startsWith(aspas, i)) {
        if (texto[i] === '\\') i++;
        else if (aspas === c && texto[i] === '\n') break;
        i++;
      }
      i = Math.min(n, i + (texto.startsWith(aspas, i) ? aspas.length : 0));
      operando = true;
      continue;
    }
    if (!py) {
      if (c === '`' && i !== solta) { if (!chaves.length) inicioDoTemplate = i; i++; seguirTemplate(); continue; }
      if (c === '}' && chaves.at(-1) === 0) { chaves.pop(); i++; seguirTemplate(); continue; }
      const regex = c === '/' && !operando && casar(REGEX, i);
      if (regex) { i += regex.length; operando = true; continue; }
      if (chaves.length && (c === '{' || c === '}')) chaves[chaves.length - 1] += c === '{' ? 1 : -1;
      if (c === '(') parenteses.push(/^(?:if|while|for|with)$/.test(palavra));
    }
    const inteira = casar(PALAVRA, i);
    const passo = inteira?.length ?? ((c === '+' || c === '-') && texto[i + 1] === c ? 2 : 1);
    if (!chaves.length) codigo.fill(1, i, i + passo);
    if (inteira || !/\s/.test(c)) {
      palavra = inteira && texto[i - 1] !== '.' ? inteira : '';
      if (inteira) operando = !ANTES_DE_REGEX.has(palavra);
      else if (passo === 1) {
        const antes = texto[i - 1];
        operando = c === ')' ? !parenteses.pop()
          : c === '!' ? operando && texto[i + 1] !== '=' && !/\s/.test(antes) // `total!` do TypeScript segue valor
            : c === '>' ? antes !== '=' : c === '.' ? antes !== '.' : !'([{,;:=&|?+'.includes(c);
      }
    }
    i += passo;
  }
}

const COMPARACAO = /(?<![<>=!])(?:===|!==|==|!=|>=|<=)(?!=)|(?<=\s)[<>](?=\s)/g;
const TROCA_COMPARACAO = { '===': '!==', '!==': '===', '==': '!=', '!=': '==', '>=': '<', '<=': '>', '>': '<=', '<': '>=' };
const equilibrado = expr => {
  let nivel = 0;
  for (const ch of expr) { if ('([{'.includes(ch)) nivel++; else if (')]}'.includes(ch) && --nivel < 0) return false; }
  return nivel === 0;
};

// Mutantes de uma linha (`linha` com o que não é código trocado por \u0001), ordenados pela coluna.
function mutantesDaLinha(linha, codigo, py) {
  const achados = [];
  const mira = (operador, regex, para) => { for (const m of codigo.matchAll(regex)) achados.push({ operador, inicio: m.index, fim: m.index + m[0].length, de: m[0], para: para(m[0]) }); };
  mira('comparacao', COMPARACAO, de => TROCA_COMPARACAO[de]);
  if (py) {
    mira('logico', /(?<![\w.])(?:and|or)(?!\w)/g, de => (de === 'and' ? 'or' : 'and'));
    mira('booleano', /(?<![\w.])(?:True|False)(?!\w)/g, de => (de === 'True' ? 'False' : 'True'));
  } else {
    mira('logico', /&&|\|\|/g, de => (de === '&&' ? '||' : '&&'));
    mira('booleano', /(?<![\w.$])(?:true|false)(?![\w$])/g, de => (de === 'true' ? 'false' : 'true'));
  }
  const ret = /(?<![\w.$])return\s+/.exec(codigo);
  if (ret) {
    const inicio = ret.index + ret[0].length;
    const fimExpr = codigo.indexOf(';', inicio);
    const bruto = codigo.slice(inicio, fimExpr < 0 ? codigo.length : fimExpr);
    const expr = bruto.trim();
    const neutro = py ? /^(?:None|True|False)$/ : /^(?:null|undefined|true|false)$/;
    if (expr && !neutro.test(expr) && !/[\u0001]/.test(expr) && equilibrado(expr) && !/[,(\[{+\-*/%&|^<>=?:.\\]$/.test(expr)) {
      achados.push({ operador: 'retorno', inicio, fim: inicio + bruto.trimEnd().length, de: linha.slice(inicio, inicio + bruto.trimEnd().length), para: py ? 'None' : 'null' });
    }
  }
  const vistos = {};
  return achados.sort((a, b) => a.inicio - b.inicio || a.operador.localeCompare(b.operador)).map(m => ({ ...m, ocorrencia: vistos[m.operador] = (vistos[m.operador] ?? -1) + 1 }));
}

const DIFF = ['diff', '-M', '--no-color', '--no-ext-diff', '--no-textconv', '--inter-hunk-context=0'];
// Caminho é literal: `src/[id].js` não pode casar com `src/i.js`.
const linhasDoDiff = (sha, paths, env = {}) => {
  const linhas = new Set();
  for (const h of git([...DIFF, '-U0', sha, '--', ...paths], { env: { ...env, GIT_LITERAL_PATHSPECS: '1' } }).split('\n')) {
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(h);
    if (m) for (let k = 0; k < Number(m[2] ?? 1); k++) linhas.add(Number(m[1]) + k);
  }
  return linhas;
};

// Linhas acrescentadas em cada arquivo movido, contra a origem na base (issue 296). O Git só reconhece a mudança
// com o destino no índice, e no Loop ele ainda não está lá: um índice temporário, cópia do real, recebe os
// arquivos novos sem gravar nada no repositório.
function linhasDosMovidos(sha, novos, pai) {
  const dir = mkdtempSync(join(pai, 'odin-indice-'));
  copiasAtuais.add(dir);
  try {
    const real = git(['rev-parse', '--git-path', 'index']).trim();
    const env = { GIT_INDEX_FILE: join(dir, 'index') };
    if (existsSync(real)) copyFileSync(real, env.GIT_INDEX_FILE);
    const vazio = git(['hash-object', '--stdin']).trim();
    git(['-c', 'core.splitIndex=false', 'update-index', '-z', '--index-info'], { env, input: novos.map(p => `100644 ${vazio}\t${p}\0`).join('') });
    const campos = git([...DIFF, '--name-status', '-z', '--diff-filter=R', sha, '--'], { env }).split('\0');
    const movidos = new Map();
    for (let i = 0; i + 2 < campos.length; i += 3) if (novos.includes(campos[i + 2])) movidos.set(campos[i + 2], linhasDoDiff(sha, [campos[i + 1], campos[i + 2]], env));
    return movidos;
  } finally {
    rmSync(dir, { recursive: true, force: true });
    copiasAtuais.delete(dir);
  }
}

// Linhas (1-based) acrescentadas por arquivo elegível contra a base: o diff dos arquivos rastreados e dos
// movidos, e o arquivo inteiro para o que a base não tem (novo, commitado ou não, não ignorado).
function linhasAcrescentadas(sha, excluidos, arquivos, pai) {
  const naBase = new Set(git(['ls-tree', '-r', '--name-only', '-z', sha]).split('\0').filter(Boolean));
  const elegivel = p => ELEGIVEL.test(p) && !excluidos.has(p) && arquivos.has(p) && textoRegular(p);
  const alterados = git(['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', '--diff-filter=ACMT', sha, '--']).split('\0').filter(Boolean);
  const porArquivo = new Map();
  const elegiveis = [...new Set([...alterados, ...arquivos])].sort().filter(elegivel);
  const novos = elegiveis.filter(p => !naBase.has(p));
  const movidos = novos.length && [...naBase].some(p => !arquivos.has(p)) ? linhasDosMovidos(sha, novos, resolveCopyParent(realpathSync('.'), pai)) : new Map();
  for (const p of elegiveis) {
    if (!naBase.has(p) && !movidos.has(p)) {
      // Arquivo novo: toda a extensão do arquivo, contada pelos segmentos do split (inclui o vazio final).
      porArquivo.set(p, { novo: true, total: readFileSync(p, 'utf8').split('\n').length });
      continue;
    }
    const linhas = movidos.get(p) ?? linhasDoDiff(sha, [p]);
    if (linhas.size) porArquivo.set(p, { novo: false, linhas, total: linhas.size });
  }
  return porArquivo;
}

function candidatosDe(porArquivo) {
  const porPath = new Map();
  for (const [path, info] of porArquivo) {
    // `linhasAcrescentadas` já deixou de fora link simbólico e binário (`textoRegular`).
    const bytes = readFileSync(path);
    const arquivoSha256 = createHash('sha256').update(bytes).digest('hex');
    const texto = bytes.toString('utf8');
    const py = path.endsWith('.py');
    const codigo = mascaraDeCodigo(texto, py);
    const linhas = texto.split('\n');
    const lista = [];
    const contagens = new Map();
    for (const linha of linhas) {
      const trecho = linha.trim();
      contagens.set(trecho, (contagens.get(trecho) ?? 0) + 1);
    }
    let offset = 0;
    linhas.forEach((linha, idx) => {
      const numero = idx + 1;
      if (info.novo || info.linhas.has(numero)) {
        // Por unidade UTF-16, como a máscara: iterar por code point deslocaria o corte depois de um emoji.
        let soCodigo = '';
        for (let k = 0; k < linha.length; k++) soCodigo += codigo[offset + k] ? linha[k] : '\u0001';
        for (const m of mutantesDaLinha(linha, soCodigo, py)) {
          lista.push({ id: `${path}:${numero}:${m.operador}:${m.ocorrencia}`, path, arquivoSha256, linha: numero, trecho: linha.trim(), trechoUnico: contagens.get(linha.trim()) === 1, operador: m.operador, de: m.de, para: m.para, aplicar: linha.slice(0, m.inicio) + m.para + linha.slice(m.fim) });
        }
      }
      offset += linha.length + 1;
    });
    if (lista.length) porPath.set(path, lista);
  }
  return porPath;
}

const mesmaTroca = (p, c) => c.path === p.path && c.trecho === p.trecho && c.operador === p.operador && c.de === p.de && c.para === p.para;
function amostra(porPath, max, prioridade) {
  const todos = [...porPath.values()].flat();
  const saida = [];
  for (const p of prioridade) {
    const iguais = todos.filter(x => !saida.includes(x) && mesmaTroca(p, x));
    const c = iguais.find(x => x.id === p.id) ?? iguais.find(x => !p.id || x.id.split(':').at(-1) === p.id.split(':').at(-1));
    if (c && saida.length < max) saida.push(c);
  }
  const paths = [...porPath.keys()].sort();
  const porLinha = new Map(paths.map(p => {
    const vistas = new Set();
    return [p, porPath.get(p).filter(c => !saida.includes(c) && !vistas.has(c.linha) && vistas.add(c.linha))];
  }));
  const cota = new Map(paths.map(p => [p, 0]));
  let resta = max - saida.length;
  while (resta > 0 && paths.some(p => cota.get(p) < porLinha.get(p).length)) {
    for (const p of paths) if (resta > 0 && cota.get(p) < porLinha.get(p).length) { cota.set(p, cota.get(p) + 1); resta--; }
  }
  for (const p of paths) {
    const linhas = porLinha.get(p), k = cota.get(p);
    for (let i = 0; i < k; i++) saida.push(linhas[Math.floor((i * linhas.length) / k)]);
  }
  // Teto sobrando (entrega com menos linhas que o teto): as outras trocas das mesmas linhas, em rodízio.
  const filas = paths.map(p => porPath.get(p).filter(c => !saida.includes(c)));
  while (saida.length < max && filas.some(f => f.length)) for (const f of filas) if (f.length && saida.length < max) saida.push(f.shift());
  return saida;
}

function digestDaWorktree(arquivos) {
  const h = createHash('sha256');
  for (const p of [...arquivos].sort()) {
    const st = lstatSync(p);
    h.update(`${p}\0${st.mode}\0`);
    h.update(st.isSymbolicLink() ? readlinkSync(p) : st.isFile() ? readFileSync(p) : '');
  }
  return h.digest('hex');
}

function arquivosDaWorktree() {
  return new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(p => {
    if (!p) return false;
    try { const st = lstatSync(p); return st.isFile() || st.isSymbolicLink(); } catch { return false; }
  }));
}

// Pacotes do projeto numa pasta de dependências, onde são links: [nome ali, pasta dele no projeto].
const pacotesDoProjeto = (root, pasta) => pacotesDaPasta(join(root, pasta)).flatMap(nome => {
  let alvo;
  try { alvo = lstatSync(join(root, pasta, nome)).isSymbolicLink() && realpathSync(join(root, pasta, nome)); } catch { return []; }
  const pacote = alvo && dentro(root, alvo) ? relative(root, alvo).split(sep).join('/') : null;
  return pacote === null || pacote.split('/').includes('node_modules') ? [] : [[nome, pacote]];
});
// O node_modules de um pacote alcançado alcança outros. `pacotes` guarda o link que leva a cada um.
function alcance(root, vincular) {
  const pastas = [...vincular], pacotes = new Map();
  for (const pasta of pastas) for (const [nome, pacote] of pacotesDoProjeto(root, pasta)) {
    if (pacotes.has(pacote)) continue;
    pacotes.set(pacote, posix.join(pasta, nome));
    pastas.push(posix.join(pacote, 'node_modules'));
  }
  return { pastas: [...new Set(pastas)], pacotes };
}
// O pacote serve a partir da cópia se alguma entrada dele está nela: `dist` fora do Git só existe na pasta real.
function abreNaCopia(root, dir, pacote) {
  const na = join(dir, pacote);
  if (!lstatExiste(na) || !lstatSync(na).isDirectory()) return false;
  let manifesto = {};
  try { manifesto = JSON.parse(readFileSync(join(na, 'package.json'), 'utf8')); } catch { /* sem manifesto vale o index */ }
  const textos = v => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (/^types|package\.json$/.test(k) ? [] : textos(x))) : []);
  const entradas = textos([manifesto.main, manifesto.module, manifesto.exports]).map(e => posix.normalize(e).split('/')[0]).filter(e => existsSync(join(root, pacote, e)));
  return !entradas.length || entradas.some(e => existsSync(join(na, e)));
}

// `isolada`: os links dos pacotes do projeto levam à cópia. `reais` traz os links dos que seguem lidos da pasta real.
function criarCopia(root, arquivos, pai, vincular, pacotes, isolada) {
  const dir = mkdtempSync(join(pai, 'odin-mutar-'));
  copiasAtuais.add(dir);
  try {
    for (const p of arquivos) {
      const destino = join(dir, p);
      mkdirSync(dirname(destino), { recursive: true });
      const st = lstatSync(p);
      if (st.isSymbolicLink()) symlinkSync(readlinkSync(p), destino);
      else { copyFileSync(p, destino); chmodSync(destino, (st.mode & 0o777) | 0o200); } // o mutante precisa poder gravar
    }
    // Link relativo a diretório pede privilégio no Windows: lá os pacotes seguem na pasta real.
    const naCopia = new Set(isolada && process.platform !== 'win32' ? [...pacotes.keys()].filter(p => abreNaCopia(root, dir, p)) : []);
    for (const p of new Set([...vincular, ...[...naCopia].map(pacote => posix.join(pacote, 'node_modules'))])) {
      const origem = join(root, p), destino = join(dir, p);
      if (!existsSync(origem) || !lstatSync(origem).isDirectory()) continue;
      // Cada componente até o vínculo precisa ser diretório real da cópia: um link copiado (lib -> ../x)
      // levaria o vínculo para fora dela. Mesma defesa do `destinoSeguro` de copia-base.mjs.
      let atual = dir;
      for (const parte of dirname(p).split('/').filter(x => x && x !== '.')) {
        atual = join(atual, parte);
        if (!lstatExiste(atual)) mkdirSync(atual);
        else if (lstatSync(atual).isSymbolicLink() || !lstatSync(atual).isDirectory()) throw new Error(`--vincular ${p}: ${relative(dir, atual)} é link simbólico ou arquivo na cópia; o vínculo não é criado através dele`);
      }
      if (lstatExiste(destino)) continue;
      const proprios = new Map(pacotesDoProjeto(root, p).filter(([, pacote]) => naCopia.has(pacote)));
      if (!proprios.size) { symlinkSync(origem, destino, process.platform === 'win32' ? 'junction' : undefined); continue; }
      // Um link por item: dependência externa leva à pasta real; pacote do projeto, por caminho relativo, à cópia dele.
      const ligar = nome => symlinkSync(proprios.has(nome) ? relative(dirname(join(destino, nome)), join(dir, proprios.get(nome))) : join(origem, nome), join(destino, nome));
      mkdirSync(destino);
      for (const nome of readdirSync(origem)) {
        if (![...proprios.keys()].some(x => x.startsWith(nome + '/'))) { ligar(nome); continue; }
        mkdirSync(join(destino, nome));
        for (const x of readdirSync(join(origem, nome))) ligar(`${nome}/${x}`);
      }
    }
    writeGitBlocker(dir);
    return { dir, reais: [...pacotes].filter(([pacote]) => !naCopia.has(pacote)).map(([, link]) => link) };
  } catch (e) {
    descartar(dir);
    throw e;
  }
}

// Roda o comando num grupo de processos próprio e, no timeout, mata o grupo inteiro: o laço infinito
// que o mutante provoca mora num filho do shell, e matar só o shell o deixaria órfão consumindo CPU.
// Falha ao iniciar o comando é ambiente e interrompe a medição; nunca vale como mutante morto.
// Sinal (o Bash que estoura o próprio timeout, Ctrl-C) pula o `finally`: sem isto a cópia ficava no
// diretório temporário e o comando em andamento seguia órfão. Limpa, sai com 128+n e nada em stdout.
let pararComando = null;
const copiasAtuais = new Set();
const descartar = dir => { rmSync(dir, { recursive: true, force: true }); copiasAtuais.delete(dir); };
for (const [sinal, n] of [['SIGTERM', 15], ['SIGINT', 2], ['SIGHUP', 1]]) process.on(sinal, () => {
  pararComando?.();
  for (const dir of copiasAtuais) rmSync(dir, { recursive: true, force: true });
  process.stderr.write(`mutantes.mjs interrompido por ${sinal}; cópia removida, nada medido\n`);
  process.exit(128 + n);
});
const rodar = (comando, cwd, timeout, ambiente) => new Promise((ok, falha) => {
  const win = process.platform === 'win32';
  // O bytecode diz de qual pasta o Python importou cada arquivo: PYTHONDONTWRITEBYTECODE vazio é desligado, e o -B sai.
  // Ele vai para o prefixo temporário, então nada muda para o teste.
  const semB = comando.replace(/(\bpython[\d.]*['"]?)((?:\s+-[Bu])+)(?=\s)/g, (_, python, opcoes) => python + opcoes.replace(/\s+-B/g, ''));
  const filho = spawn(semB, { cwd, shell: true, env: { ...env, PYTHONDONTWRITEBYTECODE: '', pnpm_config_verify_deps_before_run: 'false', ...ambiente }, stdio: 'ignore', detached: !win });
  let estourou = false;
  const matar = () => {
    try { if (win) spawnSync('taskkill', ['/pid', String(filho.pid), '/T', '/F'], { stdio: 'ignore' }); else process.kill(-filho.pid, 'SIGKILL'); } catch { /* grupo já encerrado */ }
  };
  pararComando = matar;
  const relogio = setTimeout(() => { estourou = true; matar(); }, timeout * 1000);
  filho.on('error', e => { clearTimeout(relogio); matar(); pararComando = null; falha(new Error(`ambiente: não foi possível executar o comando (${e.code ?? e.message}): ${comando}`)); });
  filho.on('close', status => { clearTimeout(relogio); matar(); pararComando = null; ok(estourou ? -1 : status ?? -1); });
});

// Cada comando roda numa cópia da cópia, que some em seguida: a sobra de um teste que falhou (banco, arquivo) não
// derruba o mutante seguinte, e controle e mutante partem do mesmo ponto.
async function executarTeste(comando, copia, { trocar, observar } = {}) {
  // CPython pode reutilizar bytecode se tamanho e mtime coincidirem após a troca.
  // Um prefixo novo por comando também isola caches pré-existentes da cópia e do ambiente.
  const temporario = mkdtempSync(join(dirname(copia.dir), 'odin-teste-'));
  copiasAtuais.add(temporario);
  try {
    const cwd = join(temporario, 'workspace'), cachePython = join(temporario, 'pycache');
    cpSync(copia.dir, cwd, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
    trocar?.(cwd);
    const status = await rodar(comando, cwd, copia.timeout, { ...copia.ambiente, PYTHONPYCACHEPREFIX: cachePython });
    observar?.(cachePython);
    return status;
  } finally { descartar(temporario); }
}

// Troca o conteúdo de um arquivo na cópia do comando.
const troca = ({ path, id = path }, novo) => dir => {
  const alvo = join(dir, path);
  if (lstatSync(alvo).isSymbolicLink() || !dentro(dir, realpathSync(alvo))) throw new Error(`alvo do mutante fora da cópia: ${id}`);
  const original = readFileSync(alvo, 'utf8'), trocado = novo(original);
  if (trocado === original) throw new Error(`mutante não alterou os bytes: ${id}`);
  writeFileSync(alvo, trocado);
};

// O bytecode guarda o caminho de origem: diz quais destes arquivos o Python importou da pasta real.
function importadosDaPastaReal(cachePython, root, paths) {
  let compilados;
  try { compilados = readdirSync(cachePython, { recursive: true }); } catch { return []; }
  return paths.filter(p => compilados.some(c => {
    if (!c.endsWith('.pyc') || !basename(c).startsWith(basename(p, '.py') + '.')) return false;
    try { return realpathSync(join(parse(root).root, dirname(c), basename(p))) === join(root, p); } catch { return false; }
  }));
}

// Quem o desliga (no conftest ou na variável do comando) tira essa prova. O `git grep` sai 1 quando não acha.
const desligaBytecode = comandos => {
  if (comandos.some(c => c.includes('PYTHONDONTWRITEBYTECODE'))) return true;
  try { git(['grep', '--untracked', '-qF', 'dont_write_bytecode', '--', '*.py']); return true; } catch { return false; }
};

async function medir(baseRef, excluidosJson, comandosJson, resto) {
  const root = realpathSync(git(['rev-parse', '--show-toplevel']).trim());
  if (root !== realpathSync(process.cwd())) throw new Error('execute da raiz física do workspace');
  if (typeof baseRef !== 'string' || !/^[A-Za-z0-9._/~^@{}-]+$/.test(baseRef) || baseRef.startsWith('-') || baseRef.includes('..')) throw new Error(`base inválida: ${baseRef}`);
  const excluidos = new Set(listaJson(excluidosJson, 'excluídos', { vazio: true, item: relativoSeguro }).map(p => posix.normalize(p)));
  const comandos = listaJson(comandosJson, 'comandos', { vazio: false, item: comandoNaoVazio });
  const opts = opcoes(resto);
  const comUv = [...comandos, ...opts.projeto].some(c => USA_UV_RUN.test(c));
  let sha;
  try { sha = git(['rev-parse', '--verify', '--quiet', `${baseRef}^{commit}`]).trim(); } catch { sha = ''; }
  if (!/^[0-9a-f]{40,64}$/.test(sha)) throw new Error(`base não resolve para commit: ${baseRef}`);

  // Uma medição continua útil sem impressão (ex.: submódulo), mas não autoriza reuso.
  let impressoes = { arvore: null, arvoreComIndice: null };
  const arquivos = arquivosDaWorktree();
  const antes = digestDaWorktree(arquivos);
  const porArquivo = linhasAcrescentadas(sha, excluidos, arquivos, opts.pai);
  const porPath = candidatosDe(porArquivo);
  const candidatos = [...porPath.values()].reduce((s, l) => s + l.length, 0);
  const sorteados = candidatos ? amostra(porPath, opts.max, opts.prioridade) : [];
  const acrescentadas = Object.fromEntries([...porArquivo].map(([p, i]) => [p, i.total]));

  let controle = { ok: false, execucoes: [] };
  const mutantes = [], testesDoProjeto = [];
  let removida = true;
  let alterados = [];
  if (sorteados.length) {
    const pai = realpathSync(resolveCopyParent(root, opts.pai));
    // De uma cópia dentro do projeto (--pai ignorado) o Node subiria até o node_modules da raiz, vinculado ou não.
    const vincular = [...new Set([...opts.vincular.map(p => posix.join(p)), ...(dentro(root, pai) && existsSync(join(root, 'node_modules')) ? ['node_modules'] : [])])];
    const { pastas, pacotes } = alcance(root, vincular);
    const retrato = retratoDosVinculos(root, pastas);
    for (const isolada of [true, false]) {
      const copia = { ...criarCopia(root, arquivos, pai, vincular, pacotes, isolada), timeout: opts.timeout };
      const uv = copia.dir + '-uv';
      copiasAtuais.add(uv);
      if (comUv) copia.ambiente = isolada ? { UV_PROJECT_ENVIRONMENT: uv } : { UV_NO_SYNC: '1' };
      try {
        // Os bytes de dependências vinculadas e alvos fora da cópia não estão na impressão.
        if (!vincular.length) {
          try {
            const linksInternos = [...arquivos].every(p => {
              const naCopia = join(copia.dir, p);
              return !lstatSync(naCopia).isSymbolicLink() || dentro(copia.dir, realpathSync(naCopia));
            });
            if (linksInternos) impressoes = impressoesDaMutacao(root, opts.reforcos);
          } catch { /* sem impressão: julgar novamente */ }
        }
        const doPython = [...new Set(sorteados.map(m => m.path))].filter(p => p.endsWith('.py'));
        const lidoDaPastaReal = new Map();
        controle = { ok: false, execucoes: [] };
        for (const comando of comandos) {
          const observar = cache => { for (const p of importadosDaPastaReal(cache, root, doPython)) if (!lidoDaPastaReal.has(p)) lidoDaPastaReal.set(p, comando); };
          controle.execucoes.push({ comando, exitCode: await executarTeste(comando, copia, { observar }) });
        }
        controle.ok = controle.execucoes.every(e => e.exitCode === 0);
        if (!controle.ok) {
          // Pacote que precisa de arquivo fora do Git ou runner que o uv não instalaria: tenta como o projeto roda.
          if (isolada && (comUv || copia.reais.length < pacotes.size)) continue;
          break;
        }
        const comTroca = new Map(sorteados.map(m => [m.id, troca(m, texto => texto.split('\n').map((l, i) => (i === m.linha - 1 ? m.aplicar : l)).join('\n'))]));
        for (const m of sorteados) {
          const comandosQueMataram = [];
          let semProva;
          const trocar = comTroca.get(m.id);
          for (const c of comandos) {
            const status = await executarTeste(c, copia, { trocar });
            // Com o controle verde, 85 (falha de carga) é efeito do mutante: os testes perceberam. 86 não diz se perceberam.
            if (status === 86) semProva ??= c;
            else if (status !== 0) {
              comandosQueMataram.push(c);
              if (!opts.reforcos.length) break;
            }
          }
          const { aplicar: _aplicar, ...publico } = m;
          const [mortoPor = null, ...tambemMortoPor] = comandosQueMataram;
          mutantes.push({
            ...publico, resultado: mortoPor !== null ? 'morto' : semProva ? 'nao-medido' : 'sobrevivente', mortoPor,
            ...(tambemMortoPor.length ? { tambemMortoPor } : {}),
            ...(mortoPor === null && semProva ? { motivo: `medição sem prova do arquivo executado (saída 86): ${semProva}` } : {}),
          });
        }
        // A sobrevivência só vale se todo comando podia ver o mutante.
        const vivos = path => mutantes.filter(m => m.path === path && m.resultado === 'sobrevivente');
        const semBytecode = doPython.length > 0 && desligaBytecode(comandos);
        for (const path of new Set(mutantes.map(m => m.path))) {
          if (!vivos(path).length) continue;
          let motivo = lidoDaPastaReal.has(path) ? `este comando importa ${path} da pasta real, onde não há mutante: ${lidoDaPastaReal.get(path)}` : null;
          const [, link] = [...pacotes].find(([pacote]) => copia.reais.length && dentro(join(root, pacote), join(root, path))) ?? [];
          const duvida = link ? `${copia.reais.includes(link) ? link : copia.reais[0]} leva a um pacote lido da pasta real (só abre compilado ou com arquivo fora do Git)`
            : semBytecode && path.endsWith('.py') ? 'o projeto ou o comando desliga o bytecode do Python, que diria de qual pasta o arquivo foi lido' : null;
          // Com o arquivo quebrado de propósito, quem segue verde lê a pasta real ou não o carrega: pode cobrir a linha.
          for (const c of motivo || !duvida ? [] : comandos) {
            if (await executarTeste(c, copia, { trocar: troca({ path }, () => ')(\n') }) !== 0) continue;
            motivo = `${duvida}; com ${path} quebrado de propósito na cópia, este comando segue verde: ${c}`;
            break;
          }
          if (motivo) for (const m of vivos(path)) Object.assign(m, { resultado: 'nao-medido', motivo });
        }
        // Só vermelho observado, com o comando verde sem a troca, prova que um teste antigo a percebe: 86 e tempo esgotado não.
        const sobraram = mutantes.filter(m => m.resultado === 'sobrevivente');
        if (sobraram.length) for (const comando of opts.projeto) testesDoProjeto.push({ comando, exitCode: await executarTeste(comando, copia) });
        const prazo = Date.now() + 5 * opts.timeout * 1000;
        for (const m of sobraram) {
          m.vivoEm = [];
          for (const { comando } of testesDoProjeto.filter(e => e.exitCode === 0)) {
            if (Date.now() > prazo) break;
            const status = await executarTeste(comando, copia, { trocar: comTroca.get(m.id) });
            if (status === 0) m.vivoEm.push(comando);
            if (status <= 0 || status === 86) continue;
            Object.assign(m, { resultado: 'morto', mortoPor: comando });
            delete m.vivoEm;
            break;
          }
        }
        break;
      } finally {
        for (const dir of [copia.dir, uv]) descartar(dir);
        removida = !existsSync(copia.dir) && !existsSync(uv);
      }
    }
    alterados = vinculosAlterados(retrato, retratoDosVinculos(root, pastas));
  }
  const resultado = {
    ...impressoes, base: baseRef, candidatos, amostrados: mutantes.length, linhasAcrescentadas: acrescentadas, controle, mutantes, testesDoProjeto, removida,
    vinculosAlterados: alterados,
    worktreeIntacta: digestDaWorktree(arquivos) === antes && [...arquivosDaWorktree()].sort().join('\0') === [...arquivos].sort().join('\0'),
  };
  return { ...resultado, conferencia: crc32(JSON.stringify(ordenado(resultado))) };
}

try {
  const [modo, a, b, c, ...resto] = process.argv.slice(2);
  if (modo !== 'medir' || a === undefined || b === undefined || c === undefined) throw new Error("uso: mutantes.mjs medir <baseRef|HEAD> '<excluidos-json>' '<comandos-json>' [--vincular '<json>'] [--pai <dir>] [--max <n>] [--timeout <s>] [--prioridade '<json>'] [--reforcos '<json>'] [--projeto '<json>']");
  console.log(JSON.stringify(await medir(a, b, c, resto)));
} catch (e) {
  console.error(`ERRO: ${e.message}`);
  process.exitCode = 1;
}
