// Utilitários comuns das cópias descartáveis do workspace (`copia-base.mjs` e `mutantes.mjs`): git sem
// fsmonitor nem locks opcionais, validação de path relativo, escolha do diretório pai, o gitfile que
// impede o git de subir da cópia ao repositório que a contém e o retrato das pastas vinculadas.
import { execFileSync } from 'node:child_process';
import { accessSync, constants, existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, posix, relative, resolve } from 'node:path';

export const gitEnv = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
delete gitEnv.GIT_DIFF_OPTS; // passaria por cima do -U0
export const git = (args, { env, input } = {}) => execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args], {
  env: { ...gitEnv, ...env }, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120000, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
});
export const dentro = (base, alvo) => { const r = relative(base, alvo); return r === '' || (!isAbsolute(r) && r !== '..' && !r.startsWith('../') && !r.startsWith('..\\')); };
export const lstatExiste = p => { try { lstatSync(p); return true; } catch { return false; } };
// Um parâmetro só: serve de callback de `every` e é comparado por identidade em `mutantes.mjs`.
export const relativoSeguro = p => typeof p === 'string' && p.trim() && p === p.trim() && !isAbsolute(p) && !/[:\\\x00-\x1f]/.test(p) && !p.split('/').some(x => x === '..' || x.toLowerCase() === '.git');

// Pares `--nome valor`; nome fora de `aceitas` ou sem valor é erro. O parsing de cada valor é do script.
export function parseOptionPairs(resto, aceitas) {
  const o = {};
  for (let i = 0; i < resto.length; i += 2) {
    if (!aceitas.includes(resto[i]) || resto[i + 1] === undefined) throw new Error(`opção inválida: ${resto[i]}`);
    o[resto[i].slice(2)] = resto[i + 1];
  }
  return o;
}

// Diretório pai da cópia: `--pai` ou o temporário do sistema, existente e gravável; dentro do workspace só
// se ignorado pelo Git, senão a cópia vira arquivo novo da entrega.
export function resolveCopyParent(root, paiInformado) {
  const origem = paiInformado ? '--pai' : 'TMPDIR/tmpdir do sistema';
  const pai = resolve(paiInformado ?? tmpdir());
  if (!existsSync(pai)) throw new Error(`diretório pai da cópia não existe: ${pai} (${origem}). Crie-o ou passe --pai <dir gravável>.`);
  try { accessSync(pai, constants.W_OK); }
  catch (e) { throw new Error(`diretório pai da cópia não é gravável: ${pai} (${e.code}; ${origem}). Passe --pai <dir gravável fora do workspace> ou ajuste TMPDIR; isto é ambiente, não falha do teste.`); }
  if (dentro(root, realpathSync(pai))) {
    try { git(['check-ignore', '-q', relative(root, realpathSync(pai)) || '.']); }
    catch { throw new Error(`diretório pai da cópia (${origem}) dentro do workspace precisa ser ignorado pelo Git: ${pai}. Passe --pai <dir ignorado ou fora do workspace>.`); }
  }
  return pai;
}

// Sem .git própria, `git` rodado na cópia subiria ao repositório que a contém e operaria no índice e nas
// refs do projeto. Um gitfile inválido por sintaxe faz o git falhar ali; nenhum path copiado o torna válido.
export const writeGitBlocker = dir => writeFileSync(join(dir, '.git'), 'odin: copia descartavel sem repositorio\n');

const listar = dir => { try { return readdirSync(dir).sort(); } catch { return []; } };
// Pacotes de uma pasta de dependências, com os de `@escopo`. Nome com ponto fica de fora: runner e gerenciador
// gravam ali cache e data de conferência, que mudam sem mudar dependência nenhuma.
export const pacotesDaPasta = dir => listar(dir).flatMap(n => (n.startsWith('.') ? [] : n.startsWith('@') ? listar(join(dir, n)).map(x => `${n}/${x}`) : [n]));
export const ehVenv = dir => existsSync(join(dir, 'pyvenv.cfg'));
// `uv run` instala o projeto no ambiente, com o caminho de onde roda. Sem projeto no pyproject.toml, ou com
// managed = false, ele usa o ambiente que encontra e não muda o que está nele.
export function uvInstalaProjeto(dir) {
  let toml;
  try { toml = readFileSync(join(dir, 'pyproject.toml'), 'utf8'); } catch { return false; }
  return /^[ \t]*\[[ \t]*(?:project|tool\.uv\.workspace)[ \t]*\]/m.test(toml) && !/^[ \t]*managed[ \t]*=[ \t]*false\b/m.test(toml);
}

// Retrato leve das pastas de `--vincular` no projeto (issue 296): para onde cada link aponta e, num ambiente Python,
// o que os arquivos de instalação editável dizem. uv e pnpm 11 sincronizam antes do comando e, pela pasta vinculada,
// gravariam na do projeto o caminho da cópia, que some em seguida. O Git ignora essas pastas e não acusa a mudança.
export function retratoDosVinculos(root, paths) {
  const retrato = {};
  const anotar = (p, comConteudo = false) => {
    const real = join(root, p);
    try {
      const st = lstatSync(real);
      retrato[p] = st.isSymbolicLink() ? `link para ${readlinkSync(real)}` : comConteudo ? readFileSync(real, 'utf8') : st.isDirectory() ? 'pasta' : 'arquivo';
    } catch { /* ausente: a comparação acusa quem existia só de um lado */ }
  };
  for (const pasta of paths) {
    for (const n of pacotesDaPasta(join(root, pasta))) anotar(posix.join(pasta, n));
    anotar(posix.join(pasta, '.modules.yaml'), true);
    if (!ehVenv(join(root, pasta))) continue;
    anotar(posix.join(pasta, 'pyvenv.cfg'), true);
    const lib = posix.join(pasta, 'lib');
    for (const site of ['', ...listar(join(root, lib)).filter(n => n.startsWith('python'))].map(n => posix.join(lib, n, 'site-packages'))) {
      for (const n of listar(join(root, site)).filter(n => n !== '__pycache__')) anotar(posix.join(site, n), /\.pth$|^__editable__.*\.py$/.test(n));
    }
  }
  return retrato;
}

// Paths que mudaram entre dois retratos, até dez: a lista vai no JSON que um agente transcreve.
export function vinculosAlterados(antes, depois) {
  const mudaram = [...new Set([...Object.keys(antes), ...Object.keys(depois)])].filter(p => antes[p] !== depois[p]).sort();
  if (mudaram.length) process.stderr.write(`AVISO: pasta de dependência do projeto mudou enquanto a cópia estava em uso: ${mudaram.slice(0, 10).join(', ')}. Ela pode ter ficado apontando para a cópia, que foi removida. Para refazer: uv sync (uv) ou CI=true pnpm install (pnpm).\n`);
  return mudaram.length > 10 ? [...mudaram.slice(0, 10), `e mais ${mudaram.length - 10}`] : mudaram;
}
