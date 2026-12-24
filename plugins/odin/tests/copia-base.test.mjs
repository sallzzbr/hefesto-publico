// Cópia descartável da base (`copia-base.mjs`, retomada tardia com vermelhoNaBase) contra
// repositórios Git reais e descartáveis. Nenhuma conta, remoto ou hook pessoal. Mede o EFEITO:
// a cópia tem o código da base e os testes atuais, a worktree, o índice e as refs do projeto
// ficam intactos, e nenhuma falha deixa cópia órfã ou escreve fora dela. `alteracoes` e `diff`
// com base ficam em `inspecionar-git.test.mjs`; a impressão, em `impressao-worktree.test.mjs`.
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, statSync, truncateSync, writeFileSync, chmodSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as esperar } from 'node:timers/promises';
import { basename, delimiter, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const SCRIPTS = resolve(import.meta.dirname, '../skills/dev-loop/scripts');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
const node = (cwd, script, ...args) => spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { cwd, env, encoding: 'utf8', timeout: 30000 });

function repo(t) {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-base-repo-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => { const p = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' }); assert.equal(p.status, 0, p.stderr); return p.stdout.trim(); };
  const commit = msg => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', msg);
  git('init', '-q'); mkdirSync(join(root, 'src')); mkdirSync(join(root, 'tests'));
  writeFileSync(join(root, 'src/soma.js'), 'export const soma = (a, b) => a - b;\n');
  writeFileSync(join(root, '.gitignore'), 'node_modules/\n.cache/\n');
  git('add', '.'); commit('base com defeito');
  const base = git('rev-parse', 'HEAD');
  // Implementação JÁ commitada antes do portão (retomada tardia) + teste novo não rastreado.
  writeFileSync(join(root, 'src/soma.js'), 'export const soma = (a, b) => a + b;\n');
  git('add', '.'); commit('implementação anterior ao portão');
  writeFileSync(join(root, 'tests/soma.test.js'), 'teste atual da SPEC\n');
  return { root, git, base };
}

test('copia-base materializa a base com os testes atuais, devolve hashes e não toca worktree, índice nem refs', t => {
  const { root, git, base } = repo(t);
  const antes = { index: readFileSync(join(root, '.git/index')), head: git('rev-parse', 'HEAD'), status: git('status', '--porcelain') };
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-base-pai-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  mkdirSync(join(root, 'node_modules'));
  const p = node(root, 'copia-base.mjs', 'criar', base, JSON.stringify(['tests/soma.test.js']), '--pai', pai, '--vincular', JSON.stringify(['node_modules', 'inexistente']));
  assert.equal(p.status, 0, p.stderr);
  const out = JSON.parse(p.stdout);
  assert.equal(out.sha, base);
  assert.ok(out.dir.startsWith(pai));
  assert.equal(readFileSync(join(out.dir, 'src/soma.js'), 'utf8'), 'export const soma = (a, b) => a - b;\n', 'a cópia tem o código da BASE, não a implementação');
  assert.equal(readFileSync(join(out.dir, 'tests/soma.test.js'), 'utf8'), 'teste atual da SPEC\n');
  assert.deepEqual(out.vinculados, ['node_modules']);
  const hashWorktree = JSON.parse(node(root, 'hashes-testes.mjs', JSON.stringify(['tests/soma.test.js'])).stdout);
  assert.deepEqual(out.hashesDosTestes, hashWorktree, 'mesmo formato e mesmos bytes da worktree');
  assert.ok(antes.index.equals(readFileSync(join(root, '.git/index'))), 'índice do projeto intacto');
  assert.equal(git('rev-parse', 'HEAD'), antes.head);
  assert.equal(git('status', '--porcelain'), antes.status, 'worktree intacta');
  assert.equal(git('worktree', 'list').split('\n').length, 1, 'nenhuma worktree registrada no repositório');

  const r = node(root, 'copia-base.mjs', 'remover', out.dir);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(out.dir));
  assert.ok(existsSync(join(root, 'node_modules')), 'remover a cópia não apaga o alvo do symlink');
});

test('copia-base recusa ref inválida, opção desconhecida e diretório pai dentro do workspace não ignorado', t => {
  const { root, base } = repo(t);
  for (const args of [
    ['criar', '--upload-pack=x', '["tests/soma.test.js"]'],
    ['criar', 'naoexiste', '["tests/soma.test.js"]'],
    ['criar', base, '["../fora.js"]'],
    ['criar', base, '["tests/soma.test.js"]', '--pai'],
    ['criar', base, '["tests/soma.test.js"]', '--outra', 'x'],
    ['criar', base, '["tests/soma.test.js"]', '--pai', join(root, 'src')],
  ]) {
    const p = node(root, 'copia-base.mjs', ...args);
    assert.equal(p.status, 1, `${args.join(' ')} deveria falhar`);
    assert.match(p.stderr, /ERRO:/);
  }
  mkdirSync(join(root, '.cache'));
  const ok = node(root, 'copia-base.mjs', 'criar', base, '["tests/soma.test.js"]', '--pai', join(root, '.cache'));
  assert.equal(ok.status, 0, `diretório ignorado dentro do workspace é aceito: ${ok.stderr}`);
});

test('copia-base com diretório pai sem escrita diz qual path e que é ambiente', t => {
  if (process.getuid?.() === 0) {
    // root ignora permissão de diretório: medir o EFEITO com um pai inexistente, que falha igual
    // para qualquer usuário e exercita a mesma mensagem de diagnóstico.
    const { root, base } = repo(t);
    const p = node(root, 'copia-base.mjs', 'criar', base, '["tests/soma.test.js"]', '--pai', join(root, 'nao-existe'));
    assert.equal(p.status, 1);
    assert.match(p.stderr, /não existe: .*nao-existe/);
    return;
  }
  const { root, base } = repo(t);
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-base-ro-')));
  t.after(() => { chmodSync(pai, 0o700); rmSync(pai, { recursive: true, force: true }); });
  chmodSync(pai, 0o500);
  const p = node(root, 'copia-base.mjs', 'criar', base, '["tests/soma.test.js"]', '--pai', pai);
  assert.equal(p.status, 1);
  assert.match(p.stderr, /não é gravável: .*EACCES.*ambiente/);
});

test('remover só apaga diretório criado pelo helper', t => {
  const dir = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-nao-copia-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'importante.txt'), 'x');
  const p = node(dir, 'copia-base.mjs', 'remover', dir);
  assert.equal(p.status, 1);
  assert.ok(existsSync(join(dir, 'importante.txt')));
});

test('copia-base sobrepõe arquivos de apoio do portão sem incluí-los nos hashes protegidos', t => {
  const { root, base } = repo(t);
  mkdirSync(join(root, 'tests/helpers'));
  writeFileSync(join(root, 'tests/helpers/fabrica.js'), 'export const fabrica = () => 1;\n');
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-base-apoio-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  const p = node(root, 'copia-base.mjs', 'criar', base, '["tests/soma.test.js"]', '--pai', pai, '--apoio', '["tests/helpers/fabrica.js"]');
  assert.equal(p.status, 0, p.stderr);
  const out = JSON.parse(p.stdout);
  assert.equal(readFileSync(join(out.dir, 'tests/helpers/fabrica.js'), 'utf8'), 'export const fabrica = () => 1;\n');
  assert.deepEqual(out.apoio, ['tests/helpers/fabrica.js']);
  assert.deepEqual(Object.keys(out.hashesDosTestes), ['tests/soma.test.js']);
  assert.equal(node(root, 'copia-base.mjs', 'criar', base, '["tests/soma.test.js"]', '--apoio', '["../fora.js"]').status, 1);
});

// Achados da lente de segurança (revisão adversarial do diff).
test('copia-base não escreve através de symlink commitado na base (nem absoluto para dentro do workspace)', t => {
  const { root, git } = repo(t);
  const commit = msg => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', msg);
  // Base nova onde tests/ é symlink absoluto para spec/ (rastreado); depois a worktree volta a ter tests/ real.
  mkdirSync(join(root, 'spec')); writeFileSync(join(root, 'spec/soma.test.js'), 'rastreado original\n');
  rmSync(join(root, 'tests'), { recursive: true, force: true });
  symlinkSync(join(root, 'spec'), join(root, 'tests'));
  git('add', '-A'); commit('base com symlink');
  const baseLink = git('rev-parse', 'HEAD');
  rmSync(join(root, 'tests')); mkdirSync(join(root, 'tests')); writeFileSync(join(root, 'tests/soma.test.js'), 'teste novo\n');
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-base-link-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  const p = node(root, 'copia-base.mjs', 'criar', baseLink, '["tests/soma.test.js"]', '--pai', pai);
  assert.equal(p.status, 1, p.stdout);
  assert.match(p.stderr, /symlink/);
  assert.equal(readFileSync(join(root, 'spec/soma.test.js'), 'utf8'), 'rastreado original\n', 'arquivo rastreado do workspace intacto');
  assert.deepEqual(readdirSync(pai), [], 'falha depois de criar a cópia não deixa a base para trás');
});

// Issue 296 (odin-29): as travas que protegem os arquivos da pessoa. Cada caso falha sem a trava que descreve.
const COMMIT = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null'];
const pastaTemporaria = (t, nome) => { const d = realpathSync(mkdtempSync(resolve(tmpdir(), nome))); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const criarCopia = (cwd, ref, pai, ...resto) => node(cwd, 'copia-base.mjs', 'criar', ref, '["tests/soma.test.js"]', '--pai', pai, ...resto);

test('296: teste que na base é link absoluto vira arquivo da cópia, e o alvo real do projeto fica intacto', t => {
  const { root, git } = repo(t);
  const pai = pastaTemporaria(t, 'odin-base-final-');
  const teste = join(root, 'tests/soma.test.js');
  const comoBase = preparar => {
    rmSync(teste, { recursive: true, force: true }); preparar();
    git('add', '-A'); git(...COMMIT, 'commit', '-qm', 'base');
    rmSync(teste, { recursive: true, force: true }); writeFileSync(teste, 'teste novo\n');
    return git('rev-parse', 'HEAD');
  };
  mkdirSync(join(root, 'spec')); writeFileSync(join(root, 'spec/alvo.test.js'), 'arquivo real do projeto\n');
  const p = criarCopia(root, comoBase(() => symlinkSync(join(root, 'spec/alvo.test.js'), teste)), pai);
  assert.equal(readFileSync(join(root, 'spec/alvo.test.js'), 'utf8'), 'arquivo real do projeto\n');
  assert.equal(p.status, 0, p.stderr);
  const { dir } = JSON.parse(p.stdout);
  assert.ok(lstatSync(join(dir, 'tests/soma.test.js')).isFile());
  assert.equal(readFileSync(join(dir, 'tests/soma.test.js'), 'utf8'), 'teste novo\n');
  rmSync(dir, { recursive: true });
  // Pasta no lugar do teste: a mensagem diz qual path, e a cópia pela metade não fica para trás.
  const pasta = criarCopia(root, comoBase(() => { mkdirSync(teste); writeFileSync(join(teste, 'x.js'), 'x\n'); }), pai);
  assert.equal(pasta.status, 1);
  assert.match(pasta.stderr, /destino é diretório na base: tests\/soma\.test\.js/);
  assert.deepEqual(readdirSync(pai), []);
});

test('296: teste ou apoio que leva para fora do workspace, ou que não é arquivo, é recusado antes da cópia', t => {
  const { root, base } = repo(t);
  const pai = pastaTemporaria(t, 'odin-base-origem-'), fora = pastaTemporaria(t, 'odin-base-fora-');
  writeFileSync(join(fora, 'alheio.js'), 'conteúdo de fora\n');
  const pasta = criarCopia(root, base, pai, '--apoio', '["src"]');
  assert.equal(pasta.status, 1);
  assert.match(pasta.stderr, /teste ou apoio fora do workspace ou não regular: src$/m);
  symlinkSync(join(fora, 'alheio.js'), join(root, 'tests/apoio.js'));
  const apoio = criarCopia(root, base, pai, '--apoio', '["tests/apoio.js"]');
  assert.match(apoio.stderr, /teste ou apoio fora do workspace ou não regular: tests\/apoio\.js/);
  rmSync(join(root, 'tests/soma.test.js')); symlinkSync(join(fora, 'alheio.js'), join(root, 'tests/soma.test.js'));
  const teste = criarCopia(root, base, pai);
  assert.match(teste.stderr, /teste ou apoio fora do workspace ou não regular: tests\/soma\.test\.js/);
  assert.deepEqual([apoio.status, teste.status, readdirSync(pai)], [1, 1, []]);
});

test('296: árvore da base com caminho para fora ou link no meio do caminho não escreve fora da cópia', t => {
  const { root } = repo(t);
  const pai = pastaTemporaria(t, 'odin-base-arvore-'), fora = pastaTemporaria(t, 'odin-base-alvo-');
  const git = (input, ...args) => { const p = spawnSync('git', args, { cwd: root, env, input, encoding: 'utf8' }); assert.equal(p.status, 0, p.stderr); return p.stdout.trim(); };
  const blob = texto => git(texto, 'hash-object', '-w', '--stdin');
  const arvore = (...linhas) => git(linhas.map(l => l + '\n').join(''), 'mktree');
  const commit = raiz => git('', ...COMMIT, 'commit-tree', raiz, '-m', 'x');
  const interna = arvore(`100644 blob ${blob('x')}\tescapou.txt`);
  for (const [raiz, mensagem] of [
    [arvore(`040000 tree ${interna}\t..`), /path ou entrada inválida na base/],
    [arvore(`040000 tree ${interna}\t.`), /path ou entrada inválida na base/],
    [arvore(`120000 blob ${blob(fora)}\tatalho`, `040000 tree ${interna}\tatalho`), /symlink ou arquivo no caminho da base: atalho\/escapou\.txt/],
  ]) {
    const p = criarCopia(root, commit(raiz), pai);
    assert.equal(p.status, 1, p.stdout);
    assert.match(p.stderr, mensagem);
    assert.deepEqual([readdirSync(pai), readdirSync(fora)], [[], []], 'nada escrito fora da cópia, que também não fica para trás');
  }
});

test('296: blob ausente ou acima do limite para a cópia e diz qual arquivo', t => {
  const { root, git, base } = repo(t);
  const pai = pastaTemporaria(t, 'odin-base-blob-');
  truncateSync(join(root, 'src/soma.js'), 64 * 1024 * 1024 + 1);
  git('add', 'src'); git(...COMMIT, 'commit', '-qm', 'arquivo enorme');
  const enorme = criarCopia(root, 'HEAD', pai);
  const oid = git('rev-parse', `${base}:src/soma.js`);
  rmSync(join(root, '.git/objects', oid.slice(0, 2), oid.slice(2)));
  const ausente = criarCopia(root, base, pai);
  for (const p of [enorme, ausente]) {
    assert.equal(p.status, 1, p.stdout);
    assert.match(p.stderr, /blob ausente, inválido ou acima de 64 MiB: src\/soma\.js/);
  }
  assert.deepEqual(readdirSync(pai), []);
});

test('296: criar fora da raiz do workspace é recusado', t => {
  const { root, base } = repo(t);
  const pai = pastaTemporaria(t, 'odin-base-raiz-');
  const p = criarCopia(join(root, 'src'), base, pai);
  assert.equal(p.status, 1, p.stdout);
  assert.match(p.stderr, /execute da raiz física do workspace/);
  assert.deepEqual(readdirSync(pai), []);
});

test('296: remover recusa caminho relativo e pasta com marca sem o sha', t => {
  const { root, base } = repo(t);
  const pai = pastaTemporaria(t, 'odin-base-remover-');
  const { dir } = JSON.parse(criarCopia(root, base, pai).stdout);
  const relativo = node(pai, 'copia-base.mjs', 'remover', basename(dir));
  assert.equal(relativo.status, 1, relativo.stdout);
  assert.match(relativo.stderr, /caminho absoluto/);
  assert.ok(existsSync(join(dir, 'src/soma.js')));
  for (const marca of ['{}', 'null']) {
    writeFileSync(join(dir, '.odin-copia-base'), marca);
    const p = node(root, 'copia-base.mjs', 'remover', dir);
    assert.equal(p.status, 1, p.stdout);
    assert.match(p.stderr, /sem marca de cópia da base; nada removido/);
    assert.ok(existsSync(join(dir, 'src/soma.js')));
  }
});

test('copia-base com teste inexistente falha antes de criar a cópia', t => {
  const { root, base } = repo(t);
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-base-orfa-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  assert.equal(node(root, 'copia-base.mjs', 'criar', base, '["tests/nao-existe.test.js"]', '--pai', pai).status, 1);
  assert.deepEqual(readdirSync(pai), []);
});

test('git dentro da cópia não alcança o repositório do workspace, mesmo com --pai ignorado dentro dele', t => {
  const { root, base } = repo(t);
  mkdirSync(join(root, '.cache'));
  const out = JSON.parse(node(root, 'copia-base.mjs', 'criar', base, '["tests/soma.test.js"]', '--pai', join(root, '.cache')).stdout);
  const r = spawnSync('git', ['status', '--porcelain'], { cwd: out.dir, env, encoding: 'utf8' });
  assert.notEqual(r.status, 0, 'git falha dentro da cópia em vez de subir ao workspace');
});


test('TMPDIR dentro do workspace e não ignorado é recusado, e a mensagem nomeia o TMPDIR', t => {
  const { root, base } = repo(t);
  mkdirSync(join(root, 'tmp-local'));
  const p = spawnSync(process.execPath, [join(SCRIPTS, 'copia-base.mjs'), 'criar', base, '["tests/soma.test.js"]'], { cwd: root, env: { ...env, TMPDIR: join(root, 'tmp-local') }, encoding: 'utf8', timeout: 30000 });
  assert.equal(p.status, 1, p.stdout);
  assert.match(p.stderr, /TMPDIR.*ignorado pelo Git/);
  assert.doesNotMatch(p.stderr, /^ERRO: --pai/);
  assert.deepEqual(readdirSync(join(root, 'tmp-local')), [], 'nenhuma cópia criada dentro do workspace');
});

test('bloqueador Git permanece inválido mesmo com metadata de repositório na base', t => {
  const { root, git } = repo(t);
  mkdirSync(join(root, '.odin-copia-base-sem-repositorio'));
  writeFileSync(join(root, '.odin-copia-base-sem-repositorio/HEAD'), git('rev-parse', 'HEAD') + '\n');
  writeFileSync(join(root, '.odin-copia-base-sem-repositorio/commondir'), join(root, '.git') + '\n');
  git('add', '.odin-copia-base-sem-repositorio');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'metadata na base');
  const p = node(root, 'copia-base.mjs', 'criar', 'HEAD', '["tests/soma.test.js"]');
  assert.equal(p.status, 0, p.stderr);
  const out = JSON.parse(p.stdout);
  t.after(() => rmSync(out.dir, { recursive: true, force: true }));
  const r = spawnSync('git', ['update-ref', 'refs/heads/escape', git('rev-parse', 'HEAD')], { cwd: out.dir, env, encoding: 'utf8' });
  assert.notEqual(r.status, 0, r.stdout);
  assert.equal(git('for-each-ref', '--format=%(refname)', 'refs/heads/escape'), '');
});

test('materializar blobs não executa smudge/process e preserva bytes binários e modo executável', t => {
  const { root, git } = repo(t);
  writeFileSync(join(root, '.gitattributes'), '*.bin filter=probe\n');
  const bytes = Buffer.from([0, 255, 128, 13, 10]);
  writeFileSync(join(root, 'programa.bin'), bytes); chmodSync(join(root, 'programa.bin'), 0o755);
  git('add', '.gitattributes', 'programa.bin');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'blob binário');
  for (const tipo of ['smudge', 'process']) {
    git('config', `filter.probe.${tipo}`, 'echo executado > efeito-filtro; cat');
    const p = node(root, 'copia-base.mjs', 'criar', 'HEAD', '["tests/soma.test.js"]');
    assert.equal(p.status, 0, p.stderr);
    const out = JSON.parse(p.stdout); t.after(() => rmSync(out.dir, { recursive: true, force: true }));
    assert.equal(existsSync(join(root, 'efeito-filtro')), false, tipo);
    assert.deepEqual(readFileSync(join(out.dir, 'programa.bin')), bytes);
    // O teste real de modo usa o filesystem, não saída de diff.
    assert.ok((statSync(join(out.dir, 'programa.bin')).mode & 0o111) !== 0);
  }
});

test('marca reservada na base é recusada sem sobrescrever metadata nem deixar cópia órfã', t => {
  const { root, git } = repo(t);
  writeFileSync(join(root, '.odin-copia-base'), '{}'); git('add', '.odin-copia-base');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'colisão');
  const pai = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-reserva-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  const p = node(root, 'copia-base.mjs', 'criar', 'HEAD', '["tests/soma.test.js"]', '--pai', pai);
  assert.equal(p.status, 1); assert.deepEqual(readdirSync(pai), []);
});

test('recibo original permanece após remoção e nova medição recebe outro diretório', t => {
  const { root, base } = repo(t);
  const pai = realpathSync(mkdtempSync(join(tmpdir(), 'odin-recibos-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  const medir = () => node(root, 'copia-base.mjs', 'criar', base, '["tests/soma.test.js"]', '--pai', pai, '--recibo', 'original');
  const primeira = medir();
  assert.equal(primeira.status, 0, primeira.stderr);
  const { dir } = JSON.parse(primeira.stdout);
  assert.equal(node(root, 'copia-base.mjs', 'remover', dir).status, 0);
  const segunda = medir();
  assert.equal(segunda.status, 0, segunda.stderr);
  assert.notEqual(JSON.parse(segunda.stdout).dir, dir);
  assert.ok(!existsSync(dir));
  assert.equal(readFileSync(dir + '.recibo.json', 'utf8'), primeira.stdout);
});

test('tentativa adicional lê o resultado reservado mesmo depois de a árvore mudar; interrupção consome a tentativa', t => {
  const { root } = repo(t);
  const id = randomUUID(), reserva = join(tmpdir(), 'odin-inventario-' + id + '.json');
  t.after(() => rmSync(reserva, { force: true }));
  const medir = (paths = '["src/soma.js"]') => node(root, 'recuperar-inventario.mjs', paths, '--pedido', id);
  const primeira = medir();
  assert.equal(primeira.status, 0, primeira.stderr);
  const inv = JSON.parse(primeira.stdout);
  assert.match(inv.conferencia, /^[0-9a-f]{8}$/);
  writeFileSync(join(root, 'src/soma.js'), '\n'.repeat(50));
  const segunda = medir();
  assert.equal(segunda.status, 0);
  assert.equal(segunda.stdout, primeira.stdout);
  assert.equal(medir('["outro.js"]').status, 2, 'outra chave não reinicia a reserva do mesmo pedido');
  writeFileSync(reserva, '');
  assert.equal(medir().status, 2);
});

test('copia-base interrompida com blobs ainda pendentes limpa a cópia e só abre um Git em lote', { skip: process.platform === 'win32' }, async t => {
  const { root, base } = repo(t);
  const local = realpathSync(mkdtempSync(join(tmpdir(), 'odin-base-sinal-')));
  t.after(() => rmSync(local, { recursive: true, force: true }));
  const pai = join(local, 'copies');
  const chamadas = join(local, 'git.log');
  mkdirSync(pai);
  writeFileSync(join(local, 'git'), `#!/bin/sh
if [ "$1" = cat-file ]; then
  printf '%s\n' "$2" >> "$LOG_GIT_FIXTURE"
  if [ "$2" = --batch ]; then
    IFS= read -r oid
    printf '%s\n' "$oid" | git_real cat-file --batch
    exec sleep 30
  fi
fi
exec git_real "$@"
`.replaceAll('git_real', '"$GIT_REAL_FIXTURE"'), { mode: 0o755 });
  const realGit = spawnSync('/bin/sh', ['-c', 'command -v git'], { env, encoding: 'utf8' }).stdout.trim();
  const child = spawn(process.execPath, [join(SCRIPTS, 'copia-base.mjs'), 'criar', base, '["tests/soma.test.js"]', '--pai', pai, '--recibo', 'original'],
    { cwd: root, env: { ...env, PATH: local + delimiter + env.PATH, LOG_GIT_FIXTURE: chamadas, GIT_REAL_FIXTURE: realGit } });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  const fim = once(child, 'close');
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  const limite = Date.now() + 4000;
  let escrita = false;
  while (Date.now() < limite && child.exitCode === null) {
    escrita = readdirSync(pai).some(dir => existsSync(join(pai, dir, '.gitignore')));
    if (escrita) break;
    await esperar(10);
  }
  assert.ok(escrita, 'o Git entregou pelo menos um blob antes da interrupção');
  assert.equal(readFileSync(chamadas, 'utf8'), '--batch\n');
  assert.equal(child.kill('SIGTERM'), true);
  assert.deepEqual(await fim, [143, null]);
  assert.equal(stdout, '');
  assert.deepEqual(readdirSync(pai), [], 'não sobra árvore parcial nem recibo');
});
