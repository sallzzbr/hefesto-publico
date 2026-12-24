// `mutantes.mjs medir` rodando de verdade contra repositórios git descartáveis (odin 3.1.0).
// Mede o EFEITO: o mutante chega ao comando (um verificador que conhece o original o mata), nunca
// toca a worktree (um sentinela que lê a worktree real sobrevive e o `git status` não muda), a cópia
// some, o resultado é o mesmo para a mesma entrada e a conferência (CRC-32 canônico, definido em
// `support/mutar-fixtures.mjs`) bate com a que o harness recalcula. Nenhuma conta, remoto ou hook.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { conferenciaDe } from './support/mutar-fixtures.mjs';

const SCRIPT = resolve(import.meta.dirname, '../skills/dev-loop/scripts/mutantes.mjs');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
// O comando precisa existir no plugin antes de qualquer medição: a ausência é o comportamento que falta (asserção), não erro de import.
const medir = (cwd, base, excluidos, comandos, ...extra) => (assert.ok(existsSync(SCRIPT), 'A3: o plugin ainda não oferece o comando medir de mutação (mutantes.mjs medir não implementado)'), spawnSync(process.execPath, [SCRIPT, 'medir', base, JSON.stringify(excluidos), JSON.stringify(comandos), ...extra], { cwd, env, encoding: 'utf8', timeout: 120000 }));
const saida = p => { assert.equal(p.status, 0, `status ${p.status}: ${p.stderr}`); return JSON.parse(p.stdout); };

const VELHO = 'export function velho(a, b) {\n  return a > b;\n}\n';
const NOVO_JS = [
  'export function classe(n) {',
  '  // se n > 0 e n < 5 isto é comentário',
  '  const texto = "n >= 10 && true";',
  '  if (n >= 10 && n !== 99) {',
  '    return true;',
  '  }',
  '  return false;',
  '}',
  '',
].join('\n');
const NOVO_PY = ['def maior(a, b):', '    # return a > b  (comentário)', '    texto = "a > b"', '    if a >= b:', '        return True', '    return False', ''].join('\n');
const SEQUENCIA = prefixo => Array.from({ length: 30 }, (_, i) => `const ${prefixo}${i} = n >= ${i};`).join('\n') + '\n';

// Repositório com uma base commitada; devolve a raiz, o git e o SHA da base. A entrega (arquivos novos
// e linhas acrescentadas) fica na worktree, sem commit, salvo quando o caso commita.
function repo(t) {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-repo-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => { const p = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' }); assert.equal(p.status, 0, p.stderr); return p.stdout.trim(); };
  const commit = msg => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', msg);
  git('init', '-q');
  for (const d of ['src', 'tests', 'check']) mkdirSync(join(root, d));
  writeFileSync(join(root, 'src/velho.js'), VELHO);
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
  git('add', '.'); commit('base');
  const base = git('rev-parse', 'HEAD');
  const escrever = (path, texto) => writeFileSync(join(root, path), texto);
  return { root, git, commit, base, escrever };
}

// Verificadores (excluídos da mutação): `mata-tudo` conhece o texto original dos arquivos e sai 1 se
// algum mudou NA CÓPIA; `sentinela` sai 1 se rodar dentro da worktree real ou se ela mudar.
function verificadores({ root, escrever }, originais) {
  escrever('check/snap.json', JSON.stringify(originais));
  escrever('check/mata-tudo.mjs', "import { readFileSync } from 'node:fs';\nconst o = JSON.parse(readFileSync('check/snap.json', 'utf8'));\nprocess.exit(Object.entries(o).every(([p, t]) => readFileSync(p, 'utf8') === t) ? 0 : 1);\n");
  escrever('check/parcial.mjs', "import { readFileSync } from 'node:fs';\nconst o = JSON.parse(readFileSync('check/snap.json', 'utf8'));\nconst linha = (t) => t.split('\\n')[3];\nprocess.exit(linha(readFileSync('src/novo.js', 'utf8')) === linha(o['src/novo.js']) ? 0 : 1);\n");
  escrever('check/sentinela.mjs', `import { readFileSync, realpathSync } from 'node:fs';\nconst o = JSON.parse(readFileSync('check/snap.json', 'utf8'));\nconst raiz = ${JSON.stringify(root)};\nif (realpathSync('.') === raiz) process.exit(1);\nprocess.exit(Object.entries(o).every(([p, t]) => readFileSync(raiz + '/' + p, 'utf8') === t) ? 0 : 1);\n`);
}
const VERIFICADORES = ['check/snap.json', 'check/mata-tudo.mjs', 'check/parcial.mjs', 'check/sentinela.mjs'];

function entrega(r) {
  r.escrever('src/novo.js', NOVO_JS);
  r.escrever('src/regra.py', NOVO_PY);
  r.escrever('src/velho.js', VELHO + 'export function novo(a) {\n  return a === 3;\n}\n');
  r.escrever('tests/novo.test.js', 'export const igual = (a, b) => a > b;\n');
  r.escrever('README.md', 'a > b e a >= b são só texto\n');
  verificadores(r, { 'src/novo.js': NOVO_JS, 'src/regra.py': NOVO_PY, 'src/velho.js': VELHO + 'export function novo(a) {\n  return a === 3;\n}\n' });
}
const EXCLUIDOS = ['tests/novo.test.js', ...VERIFICADORES];
const MATA_TUDO = 'node check/mata-tudo.mjs';

test('A3: gera mutantes só nas linhas acrescentadas dos arquivos elegíveis, fora de comentário e de texto entre aspas', t => {
  const r = repo(t); entrega(r);
  const out = saida(medir(r.root, 'HEAD', EXCLUIDOS, [MATA_TUDO]));
  const porArquivo = a => out.mutantes.filter(m => m.path === a);
  const linhas = a => new Set(porArquivo(a).map(m => m.linha));
  assert.ok(out.candidatos >= 1 && out.amostrados === Math.min(out.candidatos, 20), JSON.stringify(out));
  for (const l of [4, 5, 7]) assert.ok(linhas('src/novo.js').has(l), `src/novo.js sem mutante na linha ${l}`);
  for (const l of [1, 2, 3, 6, 8]) assert.ok(!linhas('src/novo.js').has(l), `src/novo.js: linha ${l} é comentário, texto, chave ou declaração`);
  for (const l of [4, 5, 6]) assert.ok(linhas('src/regra.py').has(l), `src/regra.py sem mutante na linha ${l}`);
  for (const l of [1, 2, 3]) assert.ok(!linhas('src/regra.py').has(l), `src/regra.py: linha ${l} é comentário, texto ou declaração`);
  assert.deepEqual([...linhas('src/velho.js')], [5], 'arquivo existente: só a linha acrescentada, não o return da base');
  assert.ok(!out.mutantes.some(m => m.path === 'tests/novo.test.js' || m.path === 'README.md' || m.path.startsWith('check/')), 'excluídos e extensões fora da lista não geram mutante');
  for (const m of out.mutantes) assert.ok(m.id && m.operador && typeof m.de === 'string' && typeof m.para === 'string' && m.de !== m.para, JSON.stringify(m));
  assert.equal(new Set(out.mutantes.map(m => m.id)).size, out.mutantes.length, 'id único por mutante');
  const acrescentadas = Object.fromEntries(Object.entries(out.linhasAcrescentadas).map(([k, v]) => [k, Array.isArray(v) ? v.length : v]));
  assert.equal(acrescentadas['src/novo.js'], 9, 'arquivo novo conta todas as linhas');
  assert.equal(acrescentadas['src/velho.js'], 3);
  assert.ok(!('tests/novo.test.js' in acrescentadas) && !('README.md' in acrescentadas));
});

test('A3: o mutante chega ao comando, nunca toca a worktree e a cópia some; a conferência é o CRC-32 canônico', t => {
  const r = repo(t); entrega(r);
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-pai-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  const antes = { status: r.git('status', '--porcelain'), novo: readFileSync(join(r.root, 'src/novo.js'), 'utf8'), index: readFileSync(join(r.root, '.git/index')) };
  const mata = saida(medir(r.root, 'HEAD', EXCLUIDOS, [MATA_TUDO], '--pai', pai));
  assert.ok(mata.mutantes.length > 0);
  assert.ok(mata.mutantes.every(m => m.resultado === 'morto'), 'o verificador que conhece o original mata todos: o byte mudou na cópia');
  const sentinela = saida(medir(r.root, 'HEAD', EXCLUIDOS, ['node check/sentinela.mjs'], '--pai', pai));
  assert.ok(sentinela.controle.ok, 'o controle roda na cópia e a worktree real está como o original');
  assert.ok(sentinela.mutantes.length > 0 && sentinela.mutantes.every(m => m.resultado === 'sobrevivente'), 'a worktree real nunca é mutada');
  for (const out of [mata, sentinela]) {
    assert.equal(out.removida, true);
    assert.equal(out.worktreeIntacta, true);
    assert.equal(out.conferencia, conferenciaDe(out));
    assert.deepEqual(out.controle.execucoes.map(e => e.exitCode), [0]);
    assert.equal(out.controle.ok, true);
  }
  assert.deepEqual(readdirSync(pai), [], 'a cópia descartável foi removida do diretório pai');
  assert.equal(r.git('status', '--porcelain'), antes.status);
  assert.equal(readFileSync(join(r.root, 'src/novo.js'), 'utf8'), antes.novo);
  assert.ok(antes.index.equals(readFileSync(join(r.root, '.git/index'))), 'índice intacto');
});

test('A3: comando parcial separa morto de sobrevivente pela linha mutada', t => {
  const r = repo(t); entrega(r);
  const out = saida(medir(r.root, 'HEAD', EXCLUIDOS, ['node check/parcial.mjs']));
  const doNovo = out.mutantes.filter(m => m.path === 'src/novo.js');
  assert.ok(doNovo.filter(m => m.linha === 4).every(m => m.resultado === 'morto'), 'o verificador olha a linha 4');
  assert.ok(doNovo.filter(m => m.linha !== 4).length > 0 && doNovo.filter(m => m.linha !== 4).every(m => m.resultado === 'sobrevivente'));
});

test('A3: mesma entrada, mesma saída (mutantes, ordem, ids e conferência)', t => {
  const r = repo(t); entrega(r);
  const a = saida(medir(r.root, 'HEAD', EXCLUIDOS, [MATA_TUDO]));
  const b = saida(medir(r.root, 'HEAD', EXCLUIDOS, [MATA_TUDO]));
  assert.deepEqual(a, b);
});

test('medição Python lê o mutante mesmo com um pyc válido para o tamanho e mtime do controle', t => {
  const r = repo(t);
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-pyc-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  r.escrever('.gitignore', 'node_modules/\n__pycache__/\n');
  r.escrever('regra.py', 'aceita = 10 == 10\n');
  r.escrever('check/testar.py', [
    'import os, py_compile, sys',
    'from pathlib import Path',
    'sys.path.insert(0, str(Path.cwd()))',
    'fonte = Path("regra.py")',
    'timestamp = 1_700_000_000',
    'os.utime(fonte, (timestamp, timestamp))',
    'cache = Path("__pycache__") / ("regra." + sys.implementation.cache_tag + ".pyc")',
    'if not cache.exists():',
    '    py_compile.compile(str(fonte), cfile=str(cache), doraise=True,',
    '                       invalidation_mode=py_compile.PycInvalidationMode.TIMESTAMP)',
    'cabecalho = cache.read_bytes()[:16]',
    'if (cabecalho[4:8] != bytes(4) or',
    '        int.from_bytes(cabecalho[8:12], "little") != timestamp or',
    '        int.from_bytes(cabecalho[12:16], "little") != fonte.stat().st_size):',
    '    sys.exit(85)',
    'from regra import aceita',
    'assert aceita is True',
    '',
  ].join('\n'));
  // Controle também na árvore real. Seu cache continua lá e os bytes devem ficar intactos.
  const controle = spawnSync(python, ['check/testar.py'], { cwd: r.root, env, encoding: 'utf8' });
  assert.equal(controle.status, 0, controle.stderr);
  const dirCache = join(r.root, '__pycache__');
  const caches = readdirSync(dirCache).map(p => [p, readFileSync(join(dirCache, p))]);
  const antes = r.git('status', '--porcelain');
  const comando = '"' + python + '" check/testar.py';
  const rodadas = [];
  for (let i = 0; i < 2; i++) {
    const out = saida(medir(r.root, r.base, ['check/testar.py'], [comando], '--pai', pai));
    assert.deepEqual(out.controle, { ok: true, execucoes: [{ comando, exitCode: 0 }] });
    const troca = out.mutantes.find(m => m.path === 'regra.py' && m.de === '==' && m.para === '!=');
    assert.equal(troca?.mortoPor, comando, JSON.stringify(out.mutantes));
    assert.equal(troca.resultado, 'morto');
    assert.equal(out.worktreeIntacta, true);
    assert.equal(out.removida, true);
    rodadas.push(out);
  }
  assert.deepEqual(rodadas[0], rodadas[1]);
  assert.deepEqual(readdirSync(pai), []);
  assert.equal(r.git('status', '--porcelain'), antes);
  assert.deepEqual(readdirSync(dirCache).map(p => [p, readFileSync(join(dirCache, p))]), caches);
});

test('A3: no máximo 20 por run, cota em rodízio por arquivo, um por linha espalhado do começo ao fim, sem fingir cobertura total', t => {
  const r = repo(t);
  r.escrever('src/b1.js', SEQUENCIA('x')); r.escrever('src/b2.js', SEQUENCIA('y'));
  const out = saida(medir(r.root, 'HEAD', [], ['node -e "0"']));
  assert.ok(out.candidatos >= 60, `candidatos ${out.candidatos}`);
  assert.equal(out.amostrados, 20);
  assert.equal(out.mutantes.length, 20);
  for (const arquivo of ['src/b1.js', 'src/b2.js']) {
    const deste = out.mutantes.filter(m => m.path === arquivo);
    assert.equal(deste.length, 10, `${arquivo}: rodízio por arquivo`);
    const linhas = deste.map(m => m.linha);
    assert.equal(new Set(linhas).size, linhas.length, `${arquivo}: no máximo um mutante por linha`);
    // Decisão do dono (2026-11-16): a amostra cobre o arquivo inteiro, não só as primeiras linhas.
    assert.equal(Math.min(...linhas), 1, `${arquivo}: começa na primeira linha acrescentada`);
    assert.ok(Math.max(...linhas) >= 25, `${arquivo}: chega ao fim das linhas acrescentadas (${linhas})`);
  }
  assert.ok(out.mutantes.every(m => m.resultado === 'sobrevivente'), 'comando que não testa nada: todos sobrevivem');
});

test('A3: --max reduz o teto', t => {
  const r = repo(t); r.escrever('src/b1.js', SEQUENCIA('x'));
  const out = saida(medir(r.root, 'HEAD', [], ['node -e "0"'], '--max', '5'));
  assert.equal(out.amostrados, 5);
  assert.ok(out.candidatos >= 30);
});

test('A3: com baseRef mede o que a entrega acrescentou desde a base, inclusive commitado; HEAD só enxerga a worktree', t => {
  const r = repo(t);
  r.escrever('src/novo.js', NOVO_JS); r.git('add', '.'); r.commit('entrega commitada');
  const comBase = saida(medir(r.root, r.base, [], ['node -e "0"']));
  assert.ok(comBase.candidatos > 0 && comBase.mutantes.every(m => m.path === 'src/novo.js'), JSON.stringify(comBase));
  const comHead = saida(medir(r.root, 'HEAD', [], ['node -e "0"']));
  assert.equal(comHead.candidatos, 0, 'nada acrescentado depois do HEAD');
});

test('A3: sem candidato devolve zero, nunca mutante inventado', t => {
  const r = repo(t); r.escrever('README.md', 'só texto a > b\n');
  const out = saida(medir(r.root, 'HEAD', [], ['node -e "0"']));
  assert.equal(out.candidatos, 0);
  assert.equal(out.amostrados, 0);
  assert.deepEqual(out.mutantes, []);
});

test('A3: controle que falha não roda mutante e fica registrado', t => {
  const r = repo(t); entrega(r);
  const out = saida(medir(r.root, 'HEAD', EXCLUIDOS, ['node -e "process.exit(3)"']));
  assert.equal(out.controle.ok, false);
  assert.deepEqual(out.controle.execucoes.map(e => e.exitCode), [3]);
  assert.deepEqual(out.mutantes.filter(m => m.resultado === 'morto'), [], 'falha de ambiente nunca vira mutante morto');
  assert.equal(out.removida, true);
  assert.equal(out.conferencia, conferenciaDe(out));
});

test('A3: --vincular dá à cópia as dependências do workspace por symlink', t => {
  const r = repo(t); entrega(r);
  mkdirSync(join(r.root, 'node_modules/pkg'), { recursive: true });
  writeFileSync(join(r.root, 'node_modules/pkg/ok.txt'), 'ok');
  const com = saida(medir(r.root, 'HEAD', EXCLUIDOS, ['node -e "require(\'fs\').readFileSync(\'node_modules/pkg/ok.txt\')"'], '--vincular', JSON.stringify(['node_modules'])));
  assert.equal(com.controle.ok, true);
  const sem = saida(medir(r.root, 'HEAD', EXCLUIDOS, ['node -e "require(\'fs\').readFileSync(\'node_modules/pkg/ok.txt\')"']));
  assert.equal(sem.controle.ok, false, 'sem --vincular a dependência não existe na cópia');
});

test('A3: argumento inválido sai com erro e mensagem, sem JSON parcial', t => {
  const r = repo(t); entrega(r);
  assert.equal(saida(medir(r.root, 'HEAD', EXCLUIDOS, [MATA_TUDO])).controle.ok, true, 'o mesmo comando com argumentos válidos funciona');
  for (const [args, nome] of [[['medir', 'HEAD', 'não é json', '["node -e 0"]'], 'excluídos inválidos'], [['medir', '--inexistente', '[]', '["node -e 0"]'], 'base inválida'], [['sorteio'], 'subcomando desconhecido']]) {
    const p = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: r.root, env, encoding: 'utf8', timeout: 60000 });
    assert.notEqual(p.status, 0, nome);
    assert.equal(p.stdout.trim(), '', `${nome}: nada em stdout`);
    assert.ok(p.stderr.trim().length > 0, `${nome}: mensagem em stderr`);
  }
  const fora = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-fora-')));
  t.after(() => rmSync(fora, { recursive: true, force: true }));
  const p = spawnSync(process.execPath, [SCRIPT, 'medir', 'HEAD', '[]', '["node -e 0"]'], { cwd: fora, env, encoding: 'utf8', timeout: 60000 });
  assert.notEqual(p.status, 0, 'fora de um repositório git');
  assert.equal(p.stdout.trim(), '');
});

const pausa = ms => new Promise(ok => setTimeout(ok, ms));
const vivo = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('A3: interrompido por sinal, remove a cópia e encerra o comando em andamento, sem JSON parcial', async t => {
  const r = repo(t); entrega(r);
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-pai-')));
  const pidf = join(realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-pid-'))), 'pid');
  t.after(() => { rmSync(pai, { recursive: true, force: true }); rmSync(dirname(pidf), { recursive: true, force: true }); });
  const lento = `node -e "require('fs').writeFileSync(${JSON.stringify(pidf).replace(/"/g, "'")}, String(process.pid)); setTimeout(() => {}, 60000)"`;
  assert.ok(existsSync(SCRIPT), 'A3: o plugin ainda não oferece o comando medir de mutação');
  const p = spawn(process.execPath, [SCRIPT, 'medir', 'HEAD', JSON.stringify(EXCLUIDOS), JSON.stringify([lento]), '--pai', pai], { cwd: r.root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  p.stdout.on('data', d => { stdout += d; });
  const saiu = new Promise(ok => p.on('close', (code, sinal) => ok({ code, sinal })));
  for (let i = 0; i < 300 && !existsSync(pidf); i++) await pausa(100);
  assert.ok(existsSync(pidf), 'o comando de controle começou');
  const filho = Number(readFileSync(pidf, 'utf8'));
  p.kill('SIGTERM');
  const fim = await saiu;
  for (let i = 0; i < 50 && vivo(filho); i++) await pausa(100);
  assert.notEqual(fim.code, 0, `sai diferente de 0 (${JSON.stringify(fim)})`);
  assert.equal(stdout.trim(), '', 'nada em stdout');
  assert.deepEqual(readdirSync(pai), [], 'a cópia descartável foi removida');
  assert.equal(vivo(filho), false, 'o comando em andamento não fica órfão');
});

test('A3: link simbólico e arquivo binário não contam como linhas acrescentadas', t => {
  const r = repo(t); entrega(r);
  const fora = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-alvo-')));
  t.after(() => rmSync(fora, { recursive: true, force: true }));
  writeFileSync(join(fora, 'alvo.js'), 'const a = 1 >= 2;\nconst b = true;\n');
  symlinkSync(join(fora, 'alvo.js'), join(r.root, 'src/link.js'));
  writeFileSync(join(r.root, 'src/binario.js'), Buffer.from([0x63, 0x00, 0x3e, 0x3d, 0x0a, 0xff, 0xfe]));
  const out = saida(medir(r.root, 'HEAD', EXCLUIDOS, [MATA_TUDO]));
  assert.ok(!Object.hasOwn(out.linhasAcrescentadas, 'src/link.js'), JSON.stringify(out.linhasAcrescentadas));
  assert.ok(!Object.hasOwn(out.linhasAcrescentadas, 'src/binario.js'), JSON.stringify(out.linhasAcrescentadas));
  assert.ok(Object.hasOwn(out.linhasAcrescentadas, 'src/novo.js'), 'o arquivo de texto continua contado');
});

test('A3: --vincular nunca escreve através de link simbólico da cópia (fora dela)', t => {
  const r = repo(t); entrega(r);
  // `lib` aponta para ../<nome> relativo: na worktree é um irmão dela; na cópia, um irmão da cópia dentro de --pai.
  const nome = `odin-mut-lib-${process.pid}-${Date.now()}`;
  const irmao = resolve(r.root, '..', nome);
  mkdirSync(join(irmao, 'node_modules'), { recursive: true });
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-pai-')));
  mkdirSync(join(pai, nome));
  t.after(() => { rmSync(irmao, { recursive: true, force: true }); rmSync(pai, { recursive: true, force: true }); });
  symlinkSync(`../${nome}`, join(r.root, 'lib'));
  r.git('add', 'lib'); r.commit('lib');
  medir(r.root, 'HEAD', EXCLUIDOS, [MATA_TUDO], '--vincular', JSON.stringify(['lib/node_modules']), '--pai', pai);
  assert.ok(!existsSync(join(pai, nome, 'node_modules')), 'o vínculo não pode nascer fora da cópia');
});

test('A3: cada mutante traz o trecho original da linha (sem espaços nas pontas), que o identifica entre medições', t => {
  const r = repo(t); entrega(r);
  const out = saida(medir(r.root, 'HEAD', EXCLUIDOS, [MATA_TUDO]));
  const original = { 'src/novo.js': NOVO_JS, 'src/regra.py': NOVO_PY };
  for (const m of out.mutantes.filter(x => original[x.path])) assert.equal(m.trecho, original[m.path].split('\n')[m.linha - 1].trim(), m.id);
  assert.equal(out.conferencia, conferenciaDe(out));
});

test('A3: --prioridade põe o mutante pendente (mesmo path, trecho e troca) na amostra antes do resto, dentro do teto', t => {
  const r = repo(t);
  r.escrever('src/b1.js', SEQUENCIA('x')); r.escrever('src/b2.js', SEQUENCIA('y'));
  const pendente = { path: 'src/b1.js', trecho: 'const x29 = n >= 29;', operador: 'comparacao', de: '>=', para: '<' };
  const fantasma = { path: 'src/b1.js', trecho: 'const x99 = n >= 99;', operador: 'comparacao', de: '>=', para: '<' };
  const sem = saida(medir(r.root, 'HEAD', [], ['node -e "0"'], '--max', '6'));
  assert.ok(!sem.mutantes.some(m => m.path === pendente.path && m.linha === 30), 'sem prioridade a linha 30 fica fora desta amostra');
  const com = saida(medir(r.root, 'HEAD', [], ['node -e "0"'], '--max', '6', '--prioridade', JSON.stringify([pendente, fantasma])));
  assert.equal(com.amostrados, 6, 'a prioridade conta no teto');
  const [primeiro] = com.mutantes;
  assert.deepEqual([primeiro.path, primeiro.linha, primeiro.trecho, primeiro.de, primeiro.para], ['src/b1.js', 30, pendente.trecho, '>=', '<']);
  assert.ok(!com.mutantes.some(m => m.trecho === fantasma.trecho), 'pendente sem candidato não é inventado');
  r.escrever('src/b1.js', '\n' + SEQUENCIA('x'));
  const deslocada = saida(medir(r.root, 'HEAD', [], ['node -v'], '--max', '1', '--prioridade', JSON.stringify([{ ...pendente, id: primeiro.id }])));
  assert.equal(deslocada.mutantes[0].linha, 31);
  assert.equal(deslocada.mutantes[0].trecho, pendente.trecho);
  const invalida = medir(r.root, 'HEAD', [], ['node -e "0"'], '--prioridade', '[{"path":"src/b1.js"}]');
  assert.notEqual(invalida.status, 0, '--prioridade sem trecho e troca é argumento inválido');
  assert.equal(invalida.stdout.trim(), '');
});

test('312-R4: --pai inexistente sai com a mensagem de copia-base, com a origem, sem JSON', t => {
  const r = repo(t);
  r.escrever('src/novo.js', NOVO_JS);
  const p = medir(r.root, 'HEAD', [], ['node -e "0"'], '--pai', join(r.root, 'nao-existe'));
  assert.notEqual(p.status, 0);
  assert.equal(p.stdout.trim(), '');
  assert.match(p.stderr, /diretório pai da cópia não existe: .*nao-existe \(--pai\)\. Crie-o ou passe --pai <dir gravável>\./);
});

test('296: mutante que quebra a carga conta como morto, e saída sem prova descarta só aquele mutante', t => {
  const r = repo(t);
  const original = ["const app = 2 >= 1;", "if (!app) throw new Error('não carrega');", 'exports.prova = () => 3 >= 1;', 'exports.maior = n => n >= 0;', 'exports.livre = n => n === 9;', ''].join('\n');
  r.escrever('src/regra.js', original);
  // Mesmos códigos do recibo-runner: 85 é falha de carga com o arquivo identificado, 86 é medição sem prova.
  r.escrever('check/recibo.js', "let m;\ntry { m = require('../src/regra'); } catch { process.exit(85); }\nif (!m.prova()) process.exit(86);\nprocess.exit(m.maior(0) ? 0 : 1);\n");
  r.escrever('check/outro.js', "process.exit(require('../src/regra').prova() ? 0 : 1);\n");
  const excluidos = ['check/recibo.js', 'check/outro.js'];
  const recibo = 'node check/recibo.js';
  const out = saida(medir(r.root, 'HEAD', excluidos, [recibo]));
  assert.equal(out.controle.ok, true);
  assert.deepEqual(out.mutantes.map(m => [m.linha, m.resultado, m.mortoPor]), [
    [1, 'morto', recibo], [3, 'nao-medido', null], [4, 'morto', recibo], [5, 'sobrevivente', null],
  ], 'os outros mutantes seguem medidos');
  assert.match(out.mutantes[1].motivo, /sem prova.*node check\/recibo\.js/);
  // Outro comando que derruba o mutante prova a morte, apesar da medição sem prova do primeiro.
  const dois = saida(medir(r.root, 'HEAD', excluidos, [recibo, 'node check/outro.js']));
  const prova = dois.mutantes.find(m => m.linha === 3);
  assert.deepEqual([prova.resultado, prova.mortoPor, prova.motivo], ['morto', 'node check/outro.js', undefined]);
  // A parada total fica para o controle: sem ele verde, nenhum mutante roda.
  r.escrever('src/regra.js', original.replace('2 >= 1', '0 >= 1'));
  const semControle = saida(medir(r.root, 'HEAD', excluidos, [recibo]));
  assert.deepEqual([semControle.controle.ok, semControle.controle.execucoes[0].exitCode, semControle.mutantes], [false, 85, []]);
});

test('296: arquivo movido conta só as linhas acrescentadas contra a origem, sem gravar nada no repositório', t => {
  const antigo = SEQUENCIA('x');
  const linhas = antigo.split('\n');
  linhas.splice(12, 0, 'const extra = n >= 999;');
  const movido = linhas.join('\n');
  const montar = () => {
    const r = repo(t);
    r.escrever('src/antigo.js', antigo); r.escrever('src/n.js', SEQUENCIA('y'));
    r.git('add', '.'); r.commit('antes da mudança');
    return { ...r, base: r.git('rev-parse', 'HEAD') };
  };
  const tirar = r => rmSync(join(r.root, 'src/antigo.js'));
  const objetos = r => readdirSync(join(r.root, '.git'), { recursive: true }).sort();
  for (const [nome, preparar] of [
    ['fora do índice, como no Loop', r => { tirar(r); r.escrever('src/novo.js', movido); }],
    // Configuração do projeto que desligaria a detecção ou gravaria índice compartilhado no .git.
    ['com diff.renames=false e core.splitIndex=true', r => { r.git('config', 'diff.renames', 'false'); r.git('config', 'core.splitIndex', 'true'); tirar(r); r.escrever('src/novo.js', movido); }],
    ['com git mv', r => { r.git('mv', 'src/antigo.js', 'src/novo.js'); r.escrever('src/novo.js', movido); }],
    ['já commitado', r => { r.git('mv', 'src/antigo.js', 'src/novo.js'); r.escrever('src/novo.js', movido); r.git('add', '.'); r.commit('move'); }],
  ]) {
    const r = montar(); preparar(r);
    const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-pai-')));
    t.after(() => rmSync(pai, { recursive: true, force: true }));
    const antes = [readFileSync(join(r.root, '.git/index')), objetos(r)];
    const out = saida(medir(r.root, r.base, [], ['node -v'], '--pai', pai));
    assert.deepEqual(readdirSync(pai), [], `${nome}: nada fica no diretório das cópias`);
    assert.deepEqual(out.linhasAcrescentadas, { 'src/novo.js': 1 }, nome);
    assert.deepEqual(out.mutantes.map(m => [m.path, m.linha, m.trecho]), [['src/novo.js', 13, 'const extra = n >= 999;']], nome);
    assert.deepEqual([readFileSync(join(r.root, '.git/index')), objetos(r)], antes, `${nome}: índice e objetos do projeto intactos`);
    assert.equal(out.worktreeIntacta, true);
  }
  // Nome com colchetes é caminho, não padrão: as linhas de src/n.js não entram na conta de src/[n].js.
  const r = montar(); tirar(r);
  r.escrever('src/[n].js', movido); r.escrever('src/n.js', SEQUENCIA('y') + 'const a = n >= 77;\nconst b = n >= 78;\n');
  assert.deepEqual(saida(medir(r.root, r.base, [], ['node -v'])).linhasAcrescentadas, { 'src/[n].js': 1, 'src/n.js': 2 });
  // Cópia de um arquivo que continua no projeto não é mudança, mesmo quando a entrega apaga um terceiro.
  const c = montar();
  c.escrever('src/novo.js', movido); rmSync(join(c.root, 'src/n.js'));
  assert.deepEqual(saida(medir(c.root, c.base, [], ['node -v'])).linhasAcrescentadas, { 'src/novo.js': movido.split('\n').length });
  // Mudança sem linha nova não tem o que medir.
  r.escrever('src/[n].js', antigo); r.escrever('src/n.js', SEQUENCIA('y'));
  const pura = saida(medir(r.root, r.base, [], ['node -v']));
  assert.deepEqual([pura.linhasAcrescentadas, pura.candidatos], [{}, 0]);
});

test('296: a sobra de um comando não derruba o mutante seguinte, e arquivo só leitura também recebe mutante', t => {
  const r = repo(t);
  r.escrever('src/regra.js', 'exports.maior = (a, b) => a >= b;\nexports.livre = n => n >= 9;\n');
  chmodSync(join(r.root, 'src/regra.js'), 0o444);
  // Falha antes da limpeza (banco ou pasta que fica no disco) e comando verde que não limpa: os dois recusam a sobra.
  r.escrever('check/falha.js', "const fs = require('fs');\nfs.mkdirSync('saida');\nif (!require('../src/regra').maior(3, 3)) process.exit(1);\nfs.rmdirSync('saida');\n");
  r.escrever('check/deixa.js', "require('../src/regra');\nrequire('fs').mkdirSync('banco');\n");
  const comandos = ['node check/deixa.js', 'node check/falha.js'];
  const out = saida(medir(r.root, 'HEAD', ['check/falha.js', 'check/deixa.js'], comandos));
  assert.equal(out.controle.ok, true);
  assert.deepEqual(out.mutantes.map(m => [m.linha, m.resultado, m.mortoPor]), [[1, 'morto', comandos[1]], [2, 'sobrevivente', null]]);
});

test('296: crase ou aspa em regex e template dentro de template não escondem código nem criam mutante', t => {
  const r = repo(t);
  const casos = [
    ['crase na regex', "const s = t.replace(/`/g, '_');", []],
    ['crase na regex, com código na mesma linha', 'const s = /`/.test(t) && n >= 3;', ['&&', '>=']],
    ['aspa na regex', "const s = /'/.test(t) && n >= 3;", ['&&', '>=']],
    ['barra e aspa dentro de classe', "const s = /[/']/.test(t) && n >= 3;", ['&&', '>=']],
    ['barra escapada na regex', "const s = /\\/'/.test(t) && n >= 3;", ['&&', '>=']],
    ['regex depois de seta e de palavra-chave', "const s = t => /`/.test(t), k = typeof /'/ === n;", ['===']],
    ['regex depois do parêntese de if', "if (t) /'/.exec(t) && f(n);", ['&&']],
    ['operador dentro da regex não é código', 'const s = /a && b >= c/.test(t);', []],
    ['template com aspa dentro de template', "const s = `a ${t ? `it's` : ''} b`;", []],
    ['texto do template de dentro', 'const s = `a ${t ? `n >= 10 && true` : 0} b`;', []],
    ['objeto antes do template de dentro', 'const s = `a ${f({ b: 1 }, `n >= 10`)} b`;', []],
    ['comentário e regex dentro de ${}', 'const s = `a ${t /* ` */ + /`/.source} n >= 10`;', []],
    ['divisão não é regex', 'const s = a / b, k = n >= 3 && c / d;', ['&&', '>=']],
    ['divisão depois de parêntese, colchete e incremento', 'const s = (a + b) / 2 >= v[0] / 3 && i++ / 4 >= k / 5;', ['&&', '>=', '>=']],
    ['fechamento de tag não é regex', 'const s = <p>{t && <b>x</b>} {n >= 3 && <i>y</i>}</p>;', ['&&', '&&', '>=']],
    ['texto de JSX que começa com barra', 'const s = <p>{v}<small>/mês {t && b} / ano</small></p>;', ['&&']],
    ['texto de JSX fechado por tag com nome de flag', 'const s = <i>valor: /mês {t && b}</i>;', ['&&']],
    ['texto de JSX com duas barras', 'const s = <p>valor: /mês {t && b} ou /ano</p>;', ['&&']],
    ['crase solta que nunca fecha', 'const s = <p>crase ` solta</p>;', []],
    ['crase solta com ${ depois', 'const s = <p>crase ` solta ${n}</p>;', []],
    ['crase solta com ${ que o apóstrofo deixa aberto', "const s = <p>crase ` solta ${n ? <b>don't</b> : null}</p>;", []],
    ['crase escapada dentro do template', 'const s = `a \\` n >= 10`;', []],
  ];
  // Um arquivo por caso, em lotes que cabem no teto da amostra. A linha seguinte mostra se o caso escondeu o resto.
  for (let i = 0; i < casos.length; i += 6) {
    const lote = casos.slice(i, i + 6).map((c, k) => [`src/m${i + k}.jsx`, ...c]);
    for (const [path, , linha] of lote) r.escrever(path, `${linha}\nconst fim = n >= 1;\n`);
    const out = saida(medir(r.root, 'HEAD', [], ['node -v']));
    assert.equal(out.amostrados, out.candidatos, 'o lote inteiro cabe na amostra');
    for (const [path, nome, linha, trocas] of lote) {
      const de = n => out.mutantes.filter(m => m.path === path && m.linha === n).map(m => m.de).sort();
      assert.deepEqual([de(1), de(2)], [trocas, ['>=']], `${nome}: ${linha}`);
      rmSync(join(r.root, path));
    }
  }
});

test('296: o que vem antes da barra diz se ela abre regex ou divide', t => {
  const r = repo(t);
  // Aspa tomada por texto, ou divisão tomada por regex, esconderia o `&&` da mesma linha.
  const linhas = [
    ...['return', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await'].map(palavra => `x = ${palavra} /'/.test(t) && n;`),
    "while (t) /'/.exec(t) && f(n);", "x = t => /'/.test(t) && n;", "x = !/'/.test(t) && n;", "x = [.../'/.exec(t)] && n;", 'x = t! / b && c / d;',
    "x = 'a' / b && c / d;", 'x = /a/ / b && c / d;', 'x = `a` / b && c / d;', 'x = { a: 1 } / b && c / d;', 'x = i-- / b && c / d;', 'x = t.return / b && c / d;',
  ];
  for (let i = 0; i < linhas.length; i += 20) {
    const lote = linhas.slice(i, i + 20);
    r.escrever('src/barra.js', lote.join('\n') + '\n');
    const out = saida(medir(r.root, 'HEAD', [], ['node -v']));
    assert.equal(out.amostrados, out.candidatos, 'todas as linhas do lote cabem na amostra');
    assert.deepEqual(out.mutantes.map(m => [m.linha, m.de]), lote.map((_, k) => [k + 1, '&&']), JSON.stringify(out.mutantes.map(m => m.trecho)));
  }
});

test('296: a medição acusa a worktree alterada por um comando, no conteúdo ou com arquivo novo', t => {
  for (const [nome, path, texto] of [['conteúdo de arquivo que já existia', 'src/velho.js', 'export const trocado = 1;\n'], ['arquivo novo', 'src/surgiu.js', 'x\n']]) {
    const r = repo(t); r.escrever('src/regra.js', 'module.exports = n => n >= 0;\n');
    r.escrever('check/grava.js', `require('fs').writeFileSync(${JSON.stringify(join(r.root, path))}, ${JSON.stringify(texto)});\n`);
    const out = saida(medir(r.root, 'HEAD', ['check/grava.js'], ['node check/grava.js']));
    assert.equal(readFileSync(join(r.root, path), 'utf8'), texto);
    assert.equal(out.worktreeIntacta, false, nome);
  }
});

test('296: no timeout morre também o processo que o comando abriu', { skip: process.platform === 'win32' }, async t => {
  const r = repo(t); r.escrever('src/regra.js', 'module.exports = n => n >= 0;\n');
  const pasta = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-neto-')));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const pidf = join(pasta, 'pid');
  r.escrever('check/pai.js', `const neto = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });\nrequire('fs').writeFileSync(${JSON.stringify(pidf)}, String(neto.pid));\nsetTimeout(() => {}, 60000);\n`);
  const out = saida(medir(r.root, 'HEAD', ['check/pai.js'], ['node check/pai.js'], '--timeout', '2'));
  assert.deepEqual([out.controle.ok, out.controle.execucoes[0].exitCode], [false, -1]);
  const neto = Number(readFileSync(pidf, 'utf8'));
  t.after(() => { if (vivo(neto)) process.kill(neto, 'SIGKILL'); });
  for (let i = 0; i < 20 && vivo(neto); i++) await pausa(50);
  assert.equal(vivo(neto), false, 'o neto não fica órfão');
});

test('296: pasta trocada por link depois de indexada não deixa o mutante sair da cópia', t => {
  const r = repo(t);
  r.escrever('src/regra.js', 'module.exports = n => n >= 0;\n');
  r.git('add', 'src/regra.js');
  const fora = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-pasta-')));
  t.after(() => rmSync(fora, { recursive: true, force: true }));
  const real = join(fora, 'regra.js');
  writeFileSync(real, 'module.exports = n => n >= 0;\n');
  rmSync(join(r.root, 'src'), { recursive: true }); symlinkSync(fora, join(r.root, 'src'));
  r.escrever('check/olha.js', `const fs = require('fs');\nfs.appendFileSync(${JSON.stringify(join(fora, 'visto.txt'))}, fs.readFileSync(${JSON.stringify(real)}, 'utf8'));\n`);
  const p = medir(r.root, 'HEAD', ['check/olha.js'], ['node check/olha.js']);
  assert.notEqual(p.status, 0, p.stdout);
  assert.match(p.stderr, /alvo do mutante fora da cópia: src\/regra\.js/);
  assert.ok(!readFileSync(join(fora, 'visto.txt'), 'utf8').includes('n < 0'), 'o arquivo de fora nunca recebe o mutante');
});

test('296: configuração de diff do repositório não roda programa nem esconde as linhas da entrega', { skip: process.platform === 'win32' }, t => {
  for (const [nome, configurar] of [
    ['diff.external', (r, programa) => r.git('config', 'diff.external', programa)],
    ['textconv', (r, programa) => { r.escrever('.gitattributes', '*.js diff=meu\n'); r.git('config', 'diff.meu.textconv', programa); }],
    ['cor sempre ligada', r => r.git('config', 'color.ui', 'always')],
    ['trechos juntados', r => r.git('config', 'diff.interHunkContext', '50')],
    ['contexto pelo ambiente', () => { env.GIT_DIFF_OPTS = '-u10'; t.after(() => { delete env.GIT_DIFF_OPTS; }); }],
  ]) {
    const r = repo(t);
    r.escrever('src/velho.js', 'export const antes = a => a === 1;\n' + VELHO + 'export const novo = a => a === 3;\n');
    const pasta = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-diff-')));
    t.after(() => rmSync(pasta, { recursive: true, force: true }));
    const programa = join(pasta, 'programa.sh'), marca = join(pasta, 'rodou');
    writeFileSync(programa, `#!/bin/sh\necho x >> '${marca}'\necho fixo\n`, { mode: 0o755 });
    configurar(r, programa);
    const out = saida(medir(r.root, 'HEAD', [], ['node -v']));
    assert.deepEqual(out.linhasAcrescentadas, { 'src/velho.js': 2 }, nome);
    assert.equal(existsSync(marca), false, `${nome}: o programa configurado não roda`);
  }
});

test('o recibo do Vitest vincula o resultado ao arquivo e aos casos que realmente executaram', t => {
  const r = repo(t);
  const protegido = 'tests/a.test.js';
  const medidor = resolve(import.meta.dirname, '../skills/dev-loop/scripts/recibo-runner.mjs');
  r.escrever('check/runner.js', [
    "const fs = require('node:fs');",
    "const saida = process.argv.find(a => a.startsWith('--outputFile=')).slice('--outputFile='.length);",
    "fs.copyFileSync('recibo.json', saida);",
    "fs.writeFileSync('destino.txt', saida);",
    "console.log('JSON report written to ' + saida);",
    "process.exit(Number(process.argv.at(-1)));",
  ].join('\n'));
  const suite = (path, status) => ({ name: join(r.root, path), assertionResults: [{ status }] });
  for (const [suites, status, esperado] of [
    [[suite(protegido, 'passed')], 0, 0], [[suite(protegido, 'failed')], 1, 1],
    [[suite(protegido, 'passed'), suite('pkg/a.test.js', 'passed')], 0, 86],
    [[suite('pkg/a.test.js', 'failed')], 1, 86], [[suite(protegido, 'skipped')], 0, 86],
    [[suite(protegido, 'passed')], 1, 86], [[suite(protegido, 'failed')], 0, 86],
    [[{ name: join(r.root, protegido), assertionResults: [], status: 'failed', message: 'Cannot find novo.js' }], 1, 85],
  ]) {
    r.escrever('recibo.json', JSON.stringify({ testResults: suites }));
    const p = spawnSync(process.execPath, [medidor, 'vitest', protegido, 'node check/runner.js', String(status)], { cwd: r.root, encoding: 'utf8' });
    assert.equal(p.status, esperado, p.stderr);
    if (esperado === 85) assert.match(p.stderr, /Cannot find novo\.js/);
    // Casos verdes com saída diferente de zero: a mensagem diz que foi um limite global e como desligá-lo (issue 296).
    if (status === 1 && suites[0].assertionResults[0]?.status === 'passed') assert.match(p.stderr, /passaram e o runner saiu 1.*limite global.*cobertura mínima.*--coverage\.enabled=false/);
    const criado = readFileSync(join(r.root, 'destino.txt'), 'utf8');
    assert.ok(!criado.startsWith(r.root + '/') && !existsSync(dirname(criado)), 'o recibo externo e seu diretório devem ser removidos');
  }
});

test('o Mocha só atribui falha a um caso encerrado no arquivo protegido', t => {
  const r = repo(t), protegido = 'tests/a.test.js';
  const medidor = resolve(import.meta.dirname, '../skills/dev-loop/scripts/recibo-runner.mjs');
  r.escrever('check/mocha.js', "require('fs').copyFileSync('recibo.json', process.env.ODIN_RECIBO); process.exit(1);\n");
  const caso = { fullTitle: 'suite caso', file: join(r.root, protegido) };
  const hook = { ...caso, fullTitle: 'suite "before all" hook for "caso"' };
  for (const [tests, passes, failures, exit] of [
    [[caso], [], [caso], 1], [[], [], [hook], 86], [[caso], [caso], [hook], 86],
  ]) {
    r.escrever('recibo.json', JSON.stringify({ tests, passes, failures }));
    const p = spawnSync(process.execPath, [medidor, 'mocha', protegido, 'node check/mocha.js', ''], { cwd: r.root, encoding: 'utf8' });
    assert.equal(p.status, exit, p.stderr);
  }
});

test('unicidade da linha considera também o código preexistente fora da amostra', t => {
  const r = repo(t);
  const linha = '  n => n >= 0,\n';
  r.escrever('src/a.js', 'module.exports = [\n' + linha + '];\n');
  r.git('add', 'src/a.js'); r.commit('uma função');
  r.escrever('src/a.js', 'module.exports = [\n' + linha.repeat(2) + '];\n');
  const medida = saida(medir(r.root, 'HEAD', [], ['node -v'], '--max', '1'));
  assert.equal(medida.amostrados, 1);
  assert.equal(medida.mutantes[0].trechoUnico, false);
});

test('um vínculo ou um link externo permite medir, mas deixa a árvore sem impressão de reuso', t => {
  const r = repo(t);
  r.escrever('src/a.js', 'module.exports = n => n >= 0;\n');
  const medirArvore = (...opcoes) => {
    const m = saida(medir(r.root, 'HEAD', [], ['node -v'], ...opcoes));
    assert.equal(m.mutantes[0].resultado, 'sobrevivente');
    return m.arvore;
  };
  assert.ok(medirArvore());
  mkdirSync(join(r.root, 'node_modules'));
  assert.equal(medirArvore('--vincular', '["node_modules"]'), null);
  symlinkSync(join(r.root, 'src/a.js'), join(r.root, 'src/link.js'));
  assert.equal(medirArvore(), null, 'o link absoluto na cópia lê os bytes da worktree');
});

// ── Issue 297: --projeto, os testes que já existiam ─────────────────────────────────────────────────────────────────
const REGRA_297 = ['exports.spec = n => n >= 0;', 'exports.antigo = n => n >= 1;', 'exports.livre = n => n === 9;', ''].join('\n');
const SPEC_297 = 'node check/spec.js', SUITE_297 = 'node check/suite.js';
// A suíte do projeto deixa um rastro fora da cópia a cada execução. `seCair` é o que ela faz quando percebe a troca.
function comSuite(t, seCair = 'process.exit(1)') {
  const r = repo(t), rastro = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-mut-rastro-')));
  t.after(() => rmSync(rastro, { recursive: true, force: true }));
  r.escrever('src/regra.js', REGRA_297);
  r.escrever('check/spec.js', "process.exit(require('../src/regra').spec(0) ? 0 : 1);\n");
  r.escrever('check/suite.js', `require('fs').appendFileSync(${JSON.stringify(join(rastro, 'vezes'))}, 'x');\nif (!require('../src/regra').antigo(1)) ${seCair};\n`);
  const vezes = () => existsSync(join(rastro, 'vezes')) ? readFileSync(join(rastro, 'vezes'), 'utf8').length : 0;
  return { r, vezes, medirCom: (projeto, ...extra) => medir(r.root, 'HEAD', ['check/spec.js', 'check/suite.js'], [SPEC_297], '--projeto', JSON.stringify(projeto), ...extra) };
}
const desfechos = out => out.mutantes.map(m => [m.linha, m.resultado, m.mortoPor, m.vivoEm]);

test('297: o sobrevivente roda contra os testes do projeto, e a troca que um deles percebe sai morta', t => {
  const { r, vezes, medirCom } = comSuite(t);
  const out = saida(medirCom([SUITE_297]));
  assert.deepEqual(desfechos(out), [[1, 'morto', SPEC_297, undefined], [2, 'morto', SUITE_297, undefined], [3, 'sobrevivente', null, [SUITE_297]]]);
  assert.deepEqual(out.testesDoProjeto, [{ comando: SUITE_297, exitCode: 0 }]);
  assert.equal(vezes(), 3, 'o controle e os dois sobreviventes: quem a SPEC já derrubou não roda de novo');
  assert.equal(out.conferencia, conferenciaDe(out));
  // Quem já morreu num comando do projeto não segue para o próximo.
  assert.deepEqual(desfechos(saida(medirCom([SUITE_297, 'node -v']))), [[1, 'morto', SPEC_297, undefined], [2, 'morto', SUITE_297, undefined], [3, 'sobrevivente', null, [SUITE_297, 'node -v']]]);
  // Sem sobrevivente não há o que conferir: a suíte do projeto nem roda.
  r.escrever('src/regra.js', REGRA_297.split('\n')[0] + '\nexports.antigo = () => 1;\n');
  const semVivos = saida(medirCom([SUITE_297]));
  assert.deepEqual([desfechos(semVivos), semVivos.testesDoProjeto, vezes()], [[[1, 'morto', SPEC_297, undefined]], [], 6]);
  assert.deepEqual(saida(medir(r.root, 'HEAD', [], ['node -v'])).testesDoProjeto, [], 'sem --projeto o campo segue presente');
});

test('297: suíte do projeto que não passa sem a troca, some sem prova ou estoura o tempo não prova proteção', t => {
  const vermelha = comSuite(t);
  vermelha.r.escrever('src/regra.js', REGRA_297.replace('n >= 1', 'n >= 2'));
  const semControle = saida(vermelha.medirCom([SUITE_297]));
  assert.deepEqual(desfechos(semControle).slice(1), [[2, 'sobrevivente', null, []], [3, 'sobrevivente', null, []]]);
  assert.deepEqual(semControle.testesDoProjeto, [{ comando: SUITE_297, exitCode: 1 }]);
  assert.equal(semControle.controle.ok, true, 'o controle da medição é só dos testes da SPEC');
  assert.equal(vermelha.vezes(), 1, 'sem controle verde ela não roda contra mutante');
  for (const [nome, seCair, extra] of [['sem prova', 'process.exit(86)', []], ['tempo esgotado', 'setInterval(() => {}, 1000)', ['--timeout', '3']]]) {
    const out = saida(comSuite(t, seCair).medirCom([SUITE_297], ...extra));
    assert.deepEqual(desfechos(out)[1], [2, 'sobrevivente', null, []], nome);
  }
  const doisComandos = saida(comSuite(t, 'process.exit(86)').medirCom([SUITE_297, 'node -e "process.exit(require(\'./src/regra\').antigo(1) ? 0 : 1)"']));
  assert.equal(desfechos(doisComandos)[1][1], 'morto', 'o comando seguinte ainda pode provar');
});

test('297: a conferência com os testes do projeto tem prazo total, e o que não coube fica de fora da lista', t => {
  const { r, vezes, medirCom: _medirCom } = comSuite(t);
  r.escrever('src/regra.js', REGRA_297 + Array.from({ length: 6 }, (_, i) => `exports.livre${i} = n => n === ${i};\n`).join(''));
  // Relógio que anda 200 s por consulta: com o prazo de 5 vezes o timeout padrão (600 s), cabem três execuções.
  r.escrever('check/relogio.mjs', 'let agora = 0;\nDate.now = () => (agora += 200_000);\n');
  const p = spawnSync(process.execPath, ['--import', join(r.root, 'check/relogio.mjs'), SCRIPT, 'medir', 'HEAD', JSON.stringify(['check/spec.js', 'check/suite.js', 'check/relogio.mjs']), JSON.stringify([SPEC_297]), '--projeto', JSON.stringify([SUITE_297])], { cwd: r.root, env, encoding: 'utf8', timeout: 120000 });
  const vivos = saida(p).mutantes.filter(m => m.linha > 1);
  assert.equal(vezes(), 4, 'o controle e três sobreviventes');
  assert.deepEqual(vivos.map(m => [m.resultado, m.vivoEm?.length]), [['morto', undefined], ['sobrevivente', 1], ['sobrevivente', 1], ...Array(5).fill(['sobrevivente', 0])]);
});
