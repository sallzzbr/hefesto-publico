// Repositórios reais descartáveis. Nenhuma conta, remoto ou hook pessoal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { delimiter, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const CLI = resolve(import.meta.dirname, '../skills/dev-loop/scripts/inspecionar-git.mjs');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
function fixture(fn) {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-git-read-')));
  const git = (...args) => { const p = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' }); assert.equal(p.status, 0, p.stderr); return p.stdout; };
  const cli = (mode, paths, cwd = root) => spawnSync(process.execPath, [CLI, mode, JSON.stringify(paths)], { cwd, env, encoding: 'utf8', timeout: 10000 });
  try {
    git('init', '-q'); mkdirSync(resolve(root, 'src'));
    writeFileSync(resolve(root, 'src/a.js'), 'original\n'); writeFileSync(resolve(root, 'outside.md'), 'old\n');
    git('add', '--', 'src/a.js', 'outside.md');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'fixture');
    return fn({ root, git, cli });
  } finally { rmSync(root, { recursive: true, force: true }); }
}
test('diff inclui staged, unstaged e novo autorizado sem ler nota fora do escopo nem alterar índice', () => fixture(({ root, git, cli }) => {
  writeFileSync(resolve(root, 'src/a.js'), 'staged_version\n'); git('add', '--', 'src/a.js');
  writeFileSync(resolve(root, 'src/a.js'), 'working_version\n');
  writeFileSync(resolve(root, "src/new ' [x].js"), 'new_authorized\n');
  writeFileSync(resolve(root, 'local-note.md'), 'PRIVATE_FIXTURE_NOT_TO_READ\n');
  const before = readFileSync(resolve(root, '.git/index'));
  const p = cli('diff', ["src/new ' [x].js"]); assert.equal(p.status, 0, p.stderr);
  const out = JSON.parse(p.stdout);
  assert.match(out.rastreados, /working_version/); assert.match(out.staged, /staged_version/);
  assert.deepEqual(out.novos.map(x => x.path), ["src/new ' [x].js"]); assert.equal(out.novos[0].conteudo, 'new_authorized\n');
  assert.deepEqual(out.novosNaoIncluidos, ['local-note.md']); assert.ok(!p.stdout.includes('PRIVATE_FIXTURE_NOT_TO_READ'));
  assert.deepEqual(readFileSync(resolve(root, '.git/index')), before);
}));
test('stage alheio preexistente bloqueia e permanece intacto após adicionar apenas path autorizado', () => fixture(({ root, git, cli }) => {
  writeFileSync(resolve(root, 'outside.md'), 'unrelated\n'); git('add', '--', 'outside.md');
  writeFileSync(resolve(root, 'src/a.js'), 'authorized\n'); git('add', '--', 'src/a.js');
  const before = readFileSync(resolve(root, '.git/index'));
  const p = cli('staged', ['src/a.js']); assert.equal(p.status, 1); const out = JSON.parse(p.stdout);
  assert.equal(out.ok, false); assert.deepEqual(out.foraDoEscopo, ['outside.md']);
  assert.deepEqual(readFileSync(resolve(root, '.git/index')), before);
}));
test('stage usa paths literais: curinga não autoriza arquivo vizinho; exclusão autorizada passa', () => fixture(({ root, git, cli }) => {
  git('rm', '--', 'src/a.js');
  assert.equal(cli('staged', ['src/*.js']).status, 1);
  const p = cli('staged', ['src/a.js']); assert.equal(p.status, 0, p.stderr);
  assert.deepEqual(JSON.parse(p.stdout).paths, ['src/a.js']);
}));
test('stage vazio não autoriza commit e rename exige origem e destino no escopo', () => fixture(({ git, cli }) => {
  assert.equal(cli('staged', ['src/a.js']).status, 1);
  git('mv', '--', 'src/a.js', 'src/b.js');
  assert.equal(cli('staged', ['src/b.js']).status, 1);
  assert.equal(cli('staged', ['src/a.js', 'src/b.js']).status, 0);
}));
test('diff recusa symlink para arquivo externo sem ler conteúdo', () => fixture(({ root, cli }) => {
  const external = resolve(root, '../external-' + root.split('/').at(-1)); writeFileSync(external, 'EXTERNAL_FIXTURE\n');
  try { symlinkSync(external, resolve(root, 'link.txt')); const p = cli('diff', ['link.txt']); assert.equal(p.status, 1); assert.ok(!p.stdout.includes('EXTERNAL_FIXTURE')); }
  finally { rmSync(external); }
}));
test('diff recusa path inválido e cwd sem repo sem produzir diagnóstico de sucesso', () => fixture(({ root, cli }) => {
  for (const paths of [['../outside'], ['/absolute'], ['.git/config'], [''], 'src/a.js']) {
    const p = cli('diff', paths); assert.equal(p.status, 1); assert.equal(p.stdout, '');
  }
  const p = cli('diff', [], tmpdir()); assert.equal(p.status, 1); assert.equal(p.stdout, '');
}));
test('diff diagnostica declarado ignorado ou ausente, mas não confunde deleção já visível no diff', () => fixture(({ root, git, cli }) => {
  writeFileSync(resolve(root, '.gitignore'), 'build/\n'); mkdirSync(resolve(root, 'build'));
  writeFileSync(resolve(root, 'build/output.js'), 'IGNORED_CONTENT_NOT_TO_READ\n');
  git('rm', '--', 'src/a.js');
  const p = cli('diff', ['build/output.js', 'missing.js', 'src/a.js']); assert.equal(p.status, 0, p.stderr);
  const out = JSON.parse(p.stdout);
  assert.deepEqual(out.declaradosNaoInspecionados, ['build/output.js', 'missing.js']);
  assert.ok(!p.stdout.includes('IGNORED_CONTENT_NOT_TO_READ')); assert.match(out.rastreados, /deleted file/);
}));

// 2.6.0: base da entrega. Implementação commitada antes do loop (checkpoint do Solo, run
// anterior) não aparece no diff contra HEAD: auditoria e lentes revisavam só o não commitado.
// `alteracoes` mede o que mudou desde a base para o portão TDD e separa o que a entrega CRIA.
function comImplementacaoCommitada(fn) {
  return fixture(({ root, git, cli }) => {
    const base = git('rev-parse', 'HEAD').trim();
    writeFileSync(resolve(root, 'src/a.js'), 'IMPLEMENTADO_COMMITADO\n');
    writeFileSync(resolve(root, 'src/criado.js'), 'export const criado = 1;\n');
    git('add', '--', 'src/a.js', 'src/criado.js');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'checkpoint');
    mkdirSync(resolve(root, 'tests'));
    writeFileSync(resolve(root, 'tests/a.test.js'), 'teste atual da SPEC\n');
    const raw = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
    return fn({ root, git, cli, raw, base });
  });
}
test('diff com base mostra implementação já commitada que o diff contra HEAD esconde', () => comImplementacaoCommitada(({ raw, base }) => {
  const head = raw('diff', '[]'); assert.equal(head.status, 0, head.stderr);
  const contraHead = JSON.parse(head.stdout);
  assert.doesNotMatch(contraHead.rastreados, /IMPLEMENTADO_COMMITADO/); assert.equal(contraHead.comparadoCom, 'HEAD');
  const p = raw('diff', '[]', base); assert.equal(p.status, 0, p.stderr);
  const contraBase = JSON.parse(p.stdout);
  assert.match(contraBase.rastreados, /\+IMPLEMENTADO_COMMITADO/); assert.match(contraBase.rastreados, /src\/criado\.js/);
  assert.equal(contraBase.comparadoCom, base); assert.equal(contraBase.staged, '', 'staged continua contra HEAD');
}));
test('alteracoes com base lista o commitado desde a base e o não rastreado; sem base, só o não commitado', () => comImplementacaoCommitada(({ root, raw, base }) => {
  const antes = readFileSync(resolve(root, '.git/index'));
  const p = raw('alteracoes', base); assert.equal(p.status, 0, p.stderr);
  const comBase = JSON.parse(p.stdout);
  assert.deepEqual(comBase.alterados, ['src/a.js', 'src/criado.js', 'tests/a.test.js']);
  assert.equal(comBase.comparadoCom, base); assert.equal(comBase.sha, base);
  const s = raw('alteracoes'); assert.equal(s.status, 0, s.stderr);
  const semBase = JSON.parse(s.stdout);
  assert.deepEqual(semBase.alterados, ['tests/a.test.js']); assert.equal(semBase.comparadoCom, 'HEAD');
  assert.deepEqual(readFileSync(resolve(root, '.git/index')), antes, 'índice intacto');
}));
test('alteracoes separa em adicionados o que a base não tem, sem contar modificado nem recriado', () => comImplementacaoCommitada(({ root, git, raw, base }) => {
  // outside.md existe na base: apagado e commitado, depois recriado sem rastrear. Não é criação.
  git('rm', '-q', '--', 'outside.md');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'remove');
  writeFileSync(resolve(root, 'outside.md'), 'recriado\n');
  writeFileSync(resolve(root, 'src/novo-nao-rastreado.js'), 'export const n = 1;\n');
  const out = JSON.parse(raw('alteracoes', base).stdout);
  assert.deepEqual(out.adicionados, ['src/criado.js', 'src/novo-nao-rastreado.js', 'tests/a.test.js']);
  assert.ok(out.alterados.includes('outside.md') && out.alterados.includes('src/a.js'));
}));
test('argumento extra e base malformada, inexistente ou de intervalo saem 1 sem stdout', () => comImplementacaoCommitada(({ raw, base }) => {
  for (const args of [
    ['diff', '[]', base, 'extra'], ['diff', '[]', base, '--parte'], ['diff', '[]', '-x'], ['diff', '[]', '--output=/tmp/x'], ['diff', '[]', 'HEAD~1..HEAD'], ['diff', '[]', 'HEAD~1 HEAD'], ['diff', '[]', 'naoexiste'],
    ['staged', '["src/a.js"]', 'HEAD'], ['alteracoes', base, 'extra'], ['alteracoes', '-x'], ['alteracoes', 'main...HEAD'], ['alteracoes', '[]'],
    ['outro', '[]'], ['diff'],
  ]) {
    const p = raw(...args);
    assert.equal(p.status, 1, args.join(' ')); assert.equal(p.stdout, '', args.join(' ')); assert.match(p.stderr, /ERRO:/);
  }
}));

test('diff e alteracoes recusam filtros ativos antes de qualquer execução clean/process', () => fixture(({ root, git, cli }) => {
  writeFileSync(resolve(root, '.gitattributes'), 'src/a.js filter=probe\n');
  writeFileSync(resolve(root, 'src/a.js'), 'mudança real\n');
  for (const tipo of ['clean', 'process']) {
    git('config', `filter.probe.${tipo}`, 'echo executado > efeito-filtro; cat');
    for (const modo of ['diff', 'alteracoes']) {
      const p = modo === 'diff' ? cli(modo, ['src/a.js']) : spawnSync(process.execPath, [CLI, modo], { cwd: root, env, encoding: 'utf8' });
      assert.equal(p.status, 1, `${modo}: ${p.stderr}`);
      assert.equal(p.stdout, ''); assert.match(p.stderr, /filtro Git .* ativo/);
      assert.equal(existsSync(resolve(root, 'efeito-filtro')), false);
    }
    git('config', '--unset', `filter.probe.${tipo}`);
  }
}));

test('configuração de filtro sem atributo aplicável não bloqueia inspeção', () => fixture(({ root, git, cli }) => {
  git('config', 'filter.probe.clean', 'echo executado > efeito-filtro; cat');
  writeFileSync(resolve(root, 'src/a.js'), 'mudança real\n');
  const p = cli('diff', ['src/a.js']); assert.equal(p.status, 0, p.stderr);
  assert.match(JSON.parse(p.stdout).rastreados, /mudança real/);
  assert.equal(existsSync(resolve(root, 'efeito-filtro')), false);
}));

test('nomes de driver iguais às sentinelas de check-attr não burlam a guarda', () => fixture(({ root, git, cli }) => {
  writeFileSync(resolve(root, 'src/a.js'), 'mudança real\n');
  for (const nome of ['set', 'unset', 'unspecified']) {
    writeFileSync(resolve(root, '.gitattributes'), `src/a.js filter=${nome}\n`);
    git('config', `filter.${nome}.clean`, 'echo executado > efeito-filtro; cat');
    const p = cli('diff', ['src/a.js']);
    assert.equal(p.status, 1, nome); assert.match(p.stderr, /filtro Git clean ativo/);
    assert.equal(existsSync(resolve(root, 'efeito-filtro')), false, nome);
  }
}));

// ── odin 3.0.3: nome canônico do git quando o pedido difere só na caixa (A19, A20) ────────────────
// Operário e contrato escrevem `src/Novo.js` para o arquivo que o git guarda como `src/novo.js`. Com
// `core.ignoreCase=true` o git trata os dois como o mesmo arquivo, e o inventário reportava "ausente".
// Todo caso liga ou desliga `core.ignoreCase` explicitamente: o default do `git init` depende do SO.
const identidade = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null'];
const saida = p => JSON.parse(p.stdout);
const porPedido = lista => [...lista].sort((a, b) => (a.requested < b.requested ? -1 : 1));

test('A19: com core.ignoreCase=true, pedido que difere só na caixa de um nome do git é medido pelo nome do git e devolve aliases', () => fixture(({ root, git, cli }) => {
  git('config', 'core.ignoreCase', 'true');
  writeFileSync(resolve(root, 'src/novo.js'), 'linha 1\nlinha 2\n');
  const p = cli('quality', ['src/A.js', 'src/Novo.js']);
  assert.equal(p.status, 0, p.stderr);
  const out = saida(p);
  assert.deepEqual(porPedido(out.aliases), [{ requested: 'src/A.js', path: 'src/a.js' }, { requested: 'src/Novo.js', path: 'src/novo.js' }]);
  const medido = Object.fromEntries(out.files.map(f => [f.path, f]));
  assert.deepEqual(medido['src/a.js'], { path: 'src/a.js', lines: 1, bytes: 9, status: 'text' }, 'rastreado: medido pelo nome do git');
  assert.deepEqual(medido['src/novo.js'], { path: 'src/novo.js', lines: 2, bytes: 16, status: 'text' }, 'não rastreado e não ignorado: medido pelo nome do git');
  for (const nome of ['src/A.js', 'src/Novo.js', 'src/a.js', 'src/novo.js']) {
    assert.ok(!out.uninspected.includes(nome), `${nome} não fica em uninspected: ${out.uninspected}`);
    assert.ok(!out.errors.some(e => e.includes(nome)), `${nome} não fica em errors: ${out.errors}`);
  }
  assert.ok(!out.files.some(f => f.path === 'src/A.js' || f.path === 'src/Novo.js'), 'o nome pedido não vira entrada de files');
}));

test('A20: sem ignoreCase, com dois nomes do git iguais sem caixa ou sem nome correspondente, o pedido segue ausente e sem aliases; nome exato do git não ganha o campo', () => fixture(({ root, git, cli }) => {
  const ausente = (paths, nome) => {
    const p = cli('quality', paths);
    assert.equal(p.status, 1, `${nome}: ${p.stdout}`);
    const out = saida(p);
    assert.ok(out.errors.some(e => e.includes(paths[0]) && e.includes('arquivo ausente ou ignorado')), `${nome}: ${out.errors}`);
    assert.ok(out.uninspected.includes(paths[0]), nome);
    assert.equal(Object.hasOwn(out, 'aliases'), false, `${nome}: sem aliases`);
  };
  git('config', 'core.ignoreCase', 'false');
  ausente(['src/A.js'], 'ignoreCase=false');
  // Dois nomes do git iguais sob dobra ASCII: o índice é montado com ignoreCase desligado e a
  // consulta roda com ele ligado; nenhum dos dois é "o" nome, então não há troca.
  const blob = git('hash-object', '-w', '--', 'src/a.js').trim();
  git('update-index', '--add', '--cacheinfo', `100644,${blob},src/x.js`);
  git('update-index', '--add', '--cacheinfo', `100644,${blob},src/X.js`);
  git(...identidade, 'commit', '-qm', 'dois nomes');
  git('config', 'core.ignoreCase', 'true');
  ausente(['src/x.JS'], 'dois nomes do git iguais sem caixa');
  ausente(['src/zzz.js'], 'nenhum nome do git corresponde');
  const exato = cli('quality', ['src/a.js']);
  assert.equal(exato.status, 0, exato.stderr);
  assert.equal(Object.hasOwn(saida(exato), 'aliases'), false, 'pedido que já é nome do git devolve o JSON sem o campo aliases');
}));

// 4.0.10 (issue 245): relato escrito a partir do pacote num monorepo.
const comPacotes = fn => fixture(({ root, git, cli }) => {
  for (const dir of ['apps/m/src/feat', 'apps/n/src/feat', 'apps/n/src/outro']) mkdirSync(resolve(root, dir), { recursive: true });
  writeFileSync(resolve(root, 'apps/m/src/feat/use.ts'), 'export const a = 1\n');
  writeFileSync(resolve(root, 'apps/n/src/feat/repetido.ts'), 'base\n');
  writeFileSync(resolve(root, 'apps/m/src/feat/repetido.ts'), 'base\n');
  writeFileSync(resolve(root, 'apps/n/src/outro/parado.ts'), 'base\n');
  git('add', '--', 'apps');
  git(...identidade, 'commit', '-qm', 'pacotes');
  const relatados = (pedidos, marcados) => spawnSync(process.execPath, [CLI, 'quality', JSON.stringify(pedidos), 'HEAD', '--relatados', JSON.stringify(marcados)], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
  return fn({ root, git, cli, relatados });
});
test('4.0.10: pedido do relato escrito a partir do pacote é medido pelo único nome da entrega que termina nele e sai em naRaiz', () => comPacotes(({ root, relatados }) => {
  writeFileSync(resolve(root, 'apps/m/src/feat/use.ts'), 'export const a = 2\nexport const b = 3\n');
  writeFileSync(resolve(root, 'apps/m/src/feat/novo.ts'), 'novo\n');
  const p = relatados(['src/a.js', 'src/feat/use.ts', 'feat/novo.ts'], ['src/feat/use.ts', 'feat/novo.ts']);
  assert.equal(p.status, 0, p.stderr);
  const out = saida(p);
  assert.deepEqual(porPedido(out.naRaiz), [{ requested: 'feat/novo.ts', path: 'apps/m/src/feat/novo.ts' }, { requested: 'src/feat/use.ts', path: 'apps/m/src/feat/use.ts' }]);
  const medido = Object.fromEntries(out.files.map(f => [f.path, f]));
  assert.deepEqual(medido['apps/m/src/feat/use.ts'], { path: 'apps/m/src/feat/use.ts', lines: 2, bytes: 38, status: 'text' }, 'rastreado alterado');
  assert.deepEqual(medido['apps/m/src/feat/novo.ts'], { path: 'apps/m/src/feat/novo.ts', lines: 1, bytes: 5, status: 'text' }, 'novo não rastreado');
  assert.deepEqual(out.errors, []);
  assert.deepEqual(out.uninspected, []);
  assert.ok(!out.files.some(f => f.path === 'src/feat/use.ts' || f.path === 'feat/novo.ts'), 'o nome relatado não vira entrada de files');
}));
test('4.0.10: sem marca de relato, com dois nomes, com o nome fora da entrega ou com o nome do arquivo de pendências, o pedido segue ausente e sem naRaiz', () => comPacotes(({ root, git, cli, relatados }) => {
  writeFileSync(resolve(root, 'apps/m/src/feat/use.ts'), 'mudou\n');
  writeFileSync(resolve(root, 'apps/m/src/feat/repetido.ts'), 'mudou\n');
  const ausente = (p, pedido, nome) => {
    assert.equal(p.status, 1, `${nome}: ${p.stdout}`);
    const out = saida(p);
    assert.ok(out.errors.includes(`${pedido}: arquivo ausente ou ignorado: ${pedido}`), `${nome}: ${out.errors}`);
    assert.equal(Object.hasOwn(out, 'naRaiz'), false, `${nome}: sem naRaiz`);
  };
  ausente(cli('quality', ['src/feat/use.ts']), 'src/feat/use.ts', 'pedido sem --relatados (alvo aprovado, teste, apoio, SPEC)');
  ausente(relatados(['src/a.js', 'src/feat/use.ts'], ['src/a.js']), 'src/feat/use.ts', 'pedido fora da marca de relato');
  ausente(relatados(['src/feat/repetido.ts'], ['src/feat/repetido.ts']), 'src/feat/repetido.ts', 'dois nomes do git terminam no pedido, um só alterado');
  ausente(relatados(['outro/parado.ts'], ['outro/parado.ts']), 'outro/parado.ts', 'nome único, mas sem alteração contra a base');
  ausente(relatados(['feat/x.ts'], ['feat/x.ts']), 'feat/x.ts', 'nenhum nome termina no pedido');
  mkdirSync(resolve(root, 'docs'));
  writeFileSync(resolve(root, 'docs/pendencias.md'), 'nota\n');
  ausente(spawnSync(process.execPath, [CLI, 'quality', '["pendencias.md"]', 'HEAD', 'docs/pendencias.md', '--relatados', '["pendencias.md"]'], { cwd: root, env, encoding: 'utf8' }), 'pendencias.md', 'o único nome é o arquivo de pendências');
  git('add', '--', 'apps');
  const exato = relatados(['apps/m/src/feat/use.ts'], ['apps/m/src/feat/use.ts']);
  assert.equal(exato.status, 0, exato.stderr);
  assert.equal(Object.hasOwn(saida(exato), 'naRaiz'), false, 'pedido que já é nome do git devolve o JSON sem naRaiz');
}));
test('4.0.10: --relatados recusa marca fora dos pedidos, JSON que não é lista e combinação com --recibo', () => comPacotes(({ root, relatados }) => {
  for (const [marcados, nome] of [[['src/b.js'], 'marca fora dos pedidos'], [{ a: 1 }, 'objeto']]) {
    const p = relatados(['src/a.js'], marcados);
    assert.equal(p.status, 1, nome);
    assert.match(saida(p).errors.join(';'), /--relatados exige/, nome);
  }
  const comRecibo = spawnSync(process.execPath, [CLI, 'quality', '--recibo', '["src/a.js"]', 'HEAD', '--relatados', '[]', '--pedido', '00000000-0000-0000-0000-000000000000'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(comRecibo.status, 1, comRecibo.stdout);
}));

test('4.0.10: pedido do relato que existe no disco, mesmo ignorado, nunca é trocado pelo nome do pacote', () => comPacotes(({ root, relatados }) => {
  writeFileSync(resolve(root, 'apps/m/src/feat/use.ts'), 'mudou\n');
  mkdirSync(resolve(root, 'src/feat'), { recursive: true });
  writeFileSync(resolve(root, 'src/feat/use.ts'), 'gerado\n');
  writeFileSync(resolve(root, '.git/info/exclude'), 'src/feat/use.ts\n');
  const p = relatados(['src/feat/use.ts'], ['src/feat/use.ts']);
  assert.equal(p.status, 1, p.stdout);
  const out = saida(p);
  assert.ok(out.errors.includes('src/feat/use.ts: arquivo ausente ou ignorado: src/feat/use.ts'), out.errors.join(';'));
  assert.equal(Object.hasOwn(out, 'naRaiz'), false);
}));
test('4.0.10: nome resolvido com flag skip-worktree ou assume-unchanged no índice é recusado como o pedido direto', () => comPacotes(({ root, git }) => {
  const base = git('rev-parse', 'HEAD').trim();
  writeFileSync(resolve(root, 'apps/m/src/feat/use.ts'), 'commitado depois da base\n');
  git('add', '--', 'apps/m/src/feat/use.ts');
  git(...identidade, 'commit', '-qm', 'depois da base');
  git('update-index', '--assume-unchanged', '--', 'apps/m/src/feat/use.ts');
  const p = spawnSync(process.execPath, [CLI, 'quality', '["feat/use.ts"]', base, '--relatados', '["feat/use.ts"]'], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
  assert.equal(p.status, 1, p.stdout);
  assert.match(saida(p).errors.join(';'), /flag Git skip-worktree ou assume-unchanged no índice: apps\/m\/src\/feat\/use\.ts/);
}));

test('quality nomeia dois-pontos de arquivo não rastreado e respeita o ignore do Git', { skip: process.platform === 'win32' }, () => fixture(({ root, cli }) => {
  const nome = 'src/saída:12.txt';
  writeFileSync(resolve(root, nome), 'saída da fixture\n');
  const recusado = cli('quality', ['src/a.js']);
  assert.equal(recusado.status, 1, recusado.stderr);
  assert.deepEqual(JSON.parse(recusado.stdout), {
    files: [], uninspected: [], errors: [`nome com dois-pontos não suportado pelo inventário: ${JSON.stringify(nome)}`],
  });
  writeFileSync(resolve(root, '.git/info/exclude'), nome + '\n');
  const aceito = cli('quality', ['src/a.js']);
  assert.equal(aceito.status, 0, aceito.stderr);
  assert.deepEqual(JSON.parse(aceito.stdout).errors, []);
  assert.ok(existsSync(resolve(root, nome)));
}));

test('timeout de quality nomeia git diff e o limite; ajustar o ambiente permite concluir', { skip: process.platform === 'win32' }, () => fixture(({ root }) => {
  const comandos = resolve(root, '.git');
  const realGit = spawnSync('/bin/sh', ['-c', 'command -v git'], { env, encoding: 'utf8' }).stdout.trim();
  writeFileSync(resolve(comandos, 'git'), `#!/bin/sh
if [ "$3" = diff ]; then sleep "$ATRASO_DIFF"; fi
exec "$GIT_REAL_FIXTURE" "$@"
`, { mode: 0o755 });
  const medir = (limite, atraso = '0.6') => spawnSync(process.execPath, [CLI, 'quality', '["src/a.js"]'], {
    cwd: root, env: { ...env, PATH: comandos + delimiter + env.PATH, GIT_REAL_FIXTURE: realGit, ATRASO_DIFF: atraso, ODIN_GIT_TIMEOUT_MS: limite },
    encoding: 'utf8', timeout: 30000,
  });
  // O limite vale para todo comando git: com folga curta, a máquina ocupada estourava outro comando antes do diff.
  const curto = medir('2000', '3');
  assert.equal(curto.status, 1, curto.stderr);
  assert.match(JSON.parse(curto.stdout).errors.join(' '), /git diff excedeu o limite de 2000 ms.*ODIN_GIT_TIMEOUT_MS/);
  const suficiente = medir('5000');
  assert.equal(suficiente.status, 0, suficiente.stderr);
  assert.equal(JSON.parse(suficiente.stdout).files[0].path, 'src/a.js');
  for (const valor of ['0', '-1', '1.5', 'NaN', '2147483648']) {
    const invalido = medir(valor);
    assert.equal(invalido.status, 1, valor);
    assert.match(JSON.parse(invalido.stdout).errors[0], /^ODIN_GIT_TIMEOUT_MS deve ser um inteiro/);
  }
}));

// ── acrescimos (4.0.9, P7 de "odin em código existente") ─────────────────────────────────────────
// Arquivo de teste da SPEC que já existia na base: só pode ganhar linhas, e nenhuma marca de foco ou
// pulo pode aparecer mais vezes do que na base. A conferência é o CRC-32 dos campos medidos.
import { crc32 as crcDoScript } from '../skills/dev-loop/scripts/crc32.mjs';
function comTesteDaBase(fn) {
  return fixture(({ root, git }) => {
    mkdirSync(resolve(root, 'tests'));
    const LEGADO = "describe('legado', () => {\n  it('soma', () => {\n    expect(1 + 1).toBe(2);\n  });\n});\n";
    writeFileSync(resolve(root, 'tests/legado.test.js'), LEGADO);
    writeFileSync(resolve(root, 'tests/sem-quebra.test.js'), "it('a', () => {})\nit('b', () => {})");
    writeFileSync(resolve(root, 'tests/db.test.js'), "it('pagina', () => { listar({ skip: 10 }); it.only; });\n");
    git('add', '--', 'tests');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'testes da base');
    const base = git('rev-parse', 'HEAD').trim();
    const medir = (paths, ref = base) => spawnSync(process.execPath, [CLI, 'acrescimos', JSON.stringify(paths), ref], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
    const lido = (paths, ref) => { const p = medir(paths, ref); assert.equal(p.status, 0, p.stderr); return JSON.parse(p.stdout); };
    return fn({ root, base, LEGADO, medir, lido, escrever: (path, texto) => writeFileSync(resolve(root, path), texto) });
  });
}
const porPath = out => Object.fromEntries(out.arquivos.map(a => [a.path, a]));
test('acrescimos: casos acrescentados no meio e no fim, CRLF e falta de quebra final não contam como alteração', () => comTesteDaBase(({ base, LEGADO, lido, escrever }) => {
  // Sem quebra no fim do arquivo atual: a quebra final da base não conta como linha removida.
  escrever('tests/legado.test.js', LEGADO.replace("  it('soma'", "  it('novo', () => {\n    expect(f()).toBe(3);\n  });\n  it('soma'") + "it('no fim', () => {});");
  escrever('tests/sem-quebra.test.js', "it('a', () => {})\r\nit('b', () => {})\r\nit('c', () => {})\r\n");
  escrever('tests/novo.test.js', "it.only('x', () => {});\n");
  const out = lido(['tests/legado.test.js', 'tests/sem-quebra.test.js', 'tests/novo.test.js']);
  assert.equal(out.comparadoCom, base); assert.equal(out.sha, base);
  const a = porPath(out);
  assert.deepEqual(a['tests/legado.test.js'], { ...a['tests/legado.test.js'], naBase: true, removidas: 0, primeiraAusente: null, acrescentadas: 4, marcas: [] });
  assert.equal(a['tests/sem-quebra.test.js'].acrescentadas, 1);
  assert.deepEqual([a['tests/sem-quebra.test.js'].naBase, a['tests/sem-quebra.test.js'].removidas], [true, 0]);
  // Arquivo que a base não tem fica fora da regra, mesmo com .only.
  assert.deepEqual([a['tests/novo.test.js'].naBase, a['tests/novo.test.js'].removidas, a['tests/novo.test.js'].marcas], [false, 0, []]);
  for (const x of out.arquivos) assert.equal(x.conferencia, crcDoScript(JSON.stringify([x.path, base, x.naBase, x.removidas, x.primeiraAusente, x.acrescentadas, x.marcas])), x.path);
}));
test('acrescimos: linha da base alterada, removida ou arquivo apagado conta, com a primeira linha ausente', () => comTesteDaBase(({ LEGADO, lido, escrever, root }) => {
  escrever('tests/legado.test.js', LEGADO.replace('toBe(2)', 'toBeDefined()'));
  let a = porPath(lido(['tests/legado.test.js']))['tests/legado.test.js'];
  assert.deepEqual([a.removidas, a.primeiraAusente], [1, 3]);
  escrever('tests/legado.test.js', LEGADO.replace("    expect(1 + 1).toBe(2);\n", ''));
  a = porPath(lido(['tests/legado.test.js']))['tests/legado.test.js'];
  assert.deepEqual([a.removidas, a.primeiraAusente], [1, 3]);
  // Reordenar também tira a linha da ordem da base.
  escrever('tests/legado.test.js', "describe('legado', () => {\n    expect(1 + 1).toBe(2);\n  it('soma', () => {\n  });\n});\n");
  assert.ok(porPath(lido(['tests/legado.test.js']))['tests/legado.test.js'].removidas > 0);
  rmSync(resolve(root, 'tests/legado.test.js'));
  a = porPath(lido(['tests/legado.test.js']))['tests/legado.test.js'];
  assert.deepEqual([a.naBase, a.removidas, a.primeiraAusente], [true, 5, 1]);
}));
test('acrescimos: marca de foco ou pulo acrescentada conta; a que a base já tinha e skip numérico não', () => comTesteDaBase(({ LEGADO, lido, escrever }) => {
  for (const [linha, marca] of [
    ["  it.only('novo', () => {});", '.only'], ["  test.skip('x', () => {});", '.skip'], ["  describe.skipIf(true)('x', () => {});", '.skip'],
    ["  xit('x', () => {});", 'fit/xit'], ["  fdescribe('x', () => {});", 'fit/xit'], ["  test('x', { skip: true }, () => {});", 'only/skip/todo: true'],
    ["  test('x', { todo: 'depois' }, () => {});", 'only/skip/todo: true'], ['pytestmark = pytest.mark.skip', '.skip'], ['@pytest.mark.skipif(True, reason="x")', '.skipif'],
    ['@pytest.mark.xfail', 'xfail'], ['pytestmark = []', 'pytestmark'], ['    self.skipTest("x")', 'skipTest/SkipTest/skipIf/expectedFailure'], ['    this.skip();', '.skip'],
    ['raise unittest.SkipTest("x")', 'skipTest/SkipTest/skipIf/expectedFailure'], ['pytest.importorskip("nao_existe")', 'importorskip'], ['__test__ = False', '__test__'],
    ['def load_tests(loader, tests, pattern):', 'load_tests'], ["  test.concurrent.only('x', () => {});", '.only'], ["  test('x', { skip: 'depois' }, () => {});", 'only/skip/todo: true'],
    ["  it.todo('depois');", '.todo'], ["  test.runIf(false)('x', () => {});", '.runIf'],
  ]) {
    escrever('tests/legado.test.js', `${LEGADO}${linha}\n`);
    const a = porPath(lido(['tests/legado.test.js']))['tests/legado.test.js'];
    assert.equal(a.removidas, 0, linha); assert.ok(a.marcas.includes(marca), `${linha}: ${JSON.stringify(a.marcas)}`);
  }
  // Código comum com nome parecido não é marca: fit de modelo, skip de consulta, todo de dado.
  escrever('tests/legado.test.js', `${LEGADO}it('modelo', () => { model.fit(X, y); q.skip(3); expect({ todo: 'leite' }.todo).toBeTruthy(); });\n`);
  assert.deepEqual(porPath(lido(['tests/legado.test.js']))['tests/legado.test.js'].marcas, []);
  // Python: def test_ repetido esconde o caso da base.
  escrever('tests/legado.test.js', `${LEGADO}def test_soma():\n    assert True\n`);
  escrever('tests/db.test.js', "it('pagina', () => { listar({ skip: 10 }); it.only; });\n");
  assert.deepEqual(porPath(lido(['tests/legado.test.js']))['tests/legado.test.js'].marcas, []);
  escrever('tests/legado.test.js', `${LEGADO}def test_soma():\n    assert True\ndef test_soma():\n    pass\n`);
  assert.deepEqual(porPath(lido(['tests/legado.test.js']))['tests/legado.test.js'].marcas, ['def test_ repetido']);
  // db.test.js já tinha um it.only: o mesmo número de ocorrências não é marca nova. skip: 10 é paginação.
  escrever('tests/db.test.js', "it('pagina', () => { listar({ skip: 10 }); it.only; });\nit('outra', () => { listar({ skip: 20, take: 5 }); });\n");
  assert.deepEqual(porPath(lido(['tests/db.test.js']))['tests/db.test.js'].marcas, []);
}));
test('acrescimos exige base, recusa path inválido, argumento extra, binário e filtro ativo', () => comTesteDaBase(({ root, base, medir, escrever }) => {
  for (const args of [['acrescimos', '["tests/legado.test.js"]'], ['acrescimos', '["tests/legado.test.js"]', base, 'extra'], ['acrescimos', '["../fora.js"]', base], ['acrescimos', '"x"', base], ['acrescimos', '["tests/legado.test.js"]', '-x']]) {
    const p = spawnSync(process.execPath, [CLI, ...args], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
    assert.equal(p.status, 1, args.join(' ')); assert.equal(p.stdout, '', args.join(' ')); assert.match(p.stderr, /ERRO:/);
  }
  // Na base, o teste é um link: não é arquivo regular.
  symlinkSync('legado.test.js', resolve(root, 'tests/link.test.js'));
  const gitFixture = (...a) => spawnSync('git', a, { cwd: root, env, encoding: 'utf8' });
  gitFixture('add', '--', 'tests/link.test.js');
  gitFixture('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'link');
  const comLink = spawnSync(process.execPath, [CLI, 'acrescimos', '["tests/link.test.js"]', 'HEAD'], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
  assert.equal(comLink.status, 1); assert.match(comLink.stderr, /não é arquivo regular/);
  writeFileSync(resolve(root, 'tests/legado.test.js'), Buffer.from([0x61, 0x00, 0x62]));
  let p = medir(['tests/legado.test.js']); assert.equal(p.status, 1); assert.match(p.stderr, /binário/);
  escrever('tests/legado.test.js', 'x\n');
  writeFileSync(resolve(root, '.gitattributes'), 'tests/legado.test.js filter=probe\n');
  spawnSync('git', ['config', 'filter.probe.clean', 'echo executado > efeito-filtro; cat'], { cwd: root, env });
  p = medir(['tests/legado.test.js']); assert.equal(p.status, 1); assert.match(p.stderr, /filtro Git .* ativo/);
  assert.equal(existsSync(resolve(root, 'efeito-filtro')), false);
}));

test('acrescimos: import da base que só ganhou nomes, espaço no fim e BOM valem como a linha da base; nome tirado não', () => comTesteDaBase(({ root, lido, escrever }) => {
  const BASE = "import { a } from './x';\nimport def, { b as c } from \"../y\";\nfrom m.n import p\nfrom q import (r, s)\n\nit('a', () => {});\n";
  escrever('tests/imports.test.js', BASE);
  const git = (...a) => { const r = spawnSync('git', a, { cwd: root, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  git('add', '--', 'tests/imports.test.js');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'imports');
  const medir = texto => { escrever('tests/imports.test.js', texto); return porPath(lido(['tests/imports.test.js'], 'HEAD'))['tests/imports.test.js']; };
  let a = medir("\uFEFFimport { a, novo } from './x';  \nimport def, { b as c, d } from \"../y\";\nfrom m.n import p, novo\nfrom q import (r, s, t)\n\t\nit('a', () => {});\nit('b', () => {});\n");
  assert.deepEqual([a.removidas, a.acrescentadas, a.marcas], [0, 1, []]);
  for (const [nome, texto] of [
    ['nome tirado', BASE.replace('{ a }', '{ novo }')],
    ['outro módulo', BASE.replace("'./x'", "'./z'")],
    ['default trocado', BASE.replace('import def,', 'import outro,')],
    ['python de outro módulo', BASE.replace('from m.n import p', 'from m.o import p')],
  ]) {
    a = medir(texto);
    assert.equal(a.removidas, 1, nome);
  }
}));

// 297 (odin-11): a ferramenta de shell do agente corta a saída acima de 30.000 caracteres sem avisar no lugar
// certo. Acima do limite, `diff` devolve um índice, e cada parte cabe numa resposta.
const LIMITE_DA_SAIDA = 28000;
const linhas = (n, texto) => Array.from({ length: n }, (_, i) => `${texto} ${i} "aspas" \\ barra\n`).join('');
function emPartes(raw, args) {
  const inteira = raw('diff', ...args); assert.equal(inteira.status, 0, inteira.stderr);
  assert.ok(inteira.stdout.length <= LIMITE_DA_SAIDA + 1, `índice com ${inteira.stdout.length} caracteres`);
  const indice = JSON.parse(inteira.stdout);
  const partes = Array.from({ length: indice.partes }, (_, i) => {
    const p = raw('diff', ...args, '--parte', String(i + 1)); assert.equal(p.status, 0, p.stderr);
    assert.ok(p.stdout.length <= LIMITE_DA_SAIDA + 1, `parte ${i + 1} com ${p.stdout.length} caracteres`);
    const parte = JSON.parse(p.stdout); assert.equal(parte.parte, i + 1); assert.equal(parte.partes, indice.partes);
    return parte;
  });
  return { indice, partes, junto: campo => partes.map(p => p[campo]).join('') };
}
test('297: quality marca o arquivo pedido que não tem mudança contra a base', () => fixture(({ root, git }) => {
  const base = git('rev-parse', 'HEAD').trim(), todos = ['outside.md', 'src/a.js'];
  const rodar = (...a) => { const p = spawnSync(process.execPath, [CLI, 'quality', ...a], { cwd: root, env, encoding: 'utf8', timeout: 10000 }); assert.equal(p.status, 0, p.stderr); return JSON.parse(p.stdout); };
  const inalterados = (...paths) => rodar(JSON.stringify(paths), base).inalterados;
  const escrever = texto => writeFileSync(resolve(root, 'src/a.js'), texto);
  assert.deepEqual(inalterados(...todos), todos);
  escrever('mudou\n');
  assert.deepEqual(inalterados(...todos), ['outside.md']);
  git('add', '--', 'src/a.js'); escrever('original\n');
  assert.deepEqual(inalterados(...todos), ['outside.md'], 'o próximo commit ainda levaria a mudança');
  escrever('mudou\n');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'muda');
  assert.deepEqual(inalterados(...todos), ['outside.md'], 'mudança já commitada na branch segue no diff');
  writeFileSync(resolve(root, 'src/novo.js'), 'novo\n'); rmSync(resolve(root, 'outside.md'));
  assert.equal(inalterados(...todos, 'src/novo.js'), undefined, 'novo e removido são mudança');
  escrever('original\n');
  assert.deepEqual(inalterados('src/a.js', 'src/novo.js'), ['src/a.js'], 'desfeito volta a ser igual à base');
  // O recibo da Spec é copiado com conferência e não usa a marca: fica como era.
  assert.ok(!Object.hasOwn(rodar('--recibo', JSON.stringify(['src/a.js']), base, '--pedido', '123e4567-e89b-42d3-a456-426614174000'), 'inalterados'));
}));
test('297: diff acima do limite devolve índice com o tamanho de cada arquivo, e as partes somam o diff inteiro', () => fixture(({ root, git }) => {
  const raw = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
  const escrever = (path, texto) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), texto); };
  const base = { 'src/medio.js': linhas(20, 'base'), 'src/removido.js': linhas(30, 'some'), 'src/velho.js': linhas(40, 'igual'), 'src/tipo.js': 'vira link\n', 'src/ação "x".js': 'antes\n', 'src/recriado': linhas(1200, 'texto da base') };
  for (const [path, texto] of Object.entries(base)) escrever(path, texto);
  git('add', '-A'); git(...identidade, 'commit', '-qm', 'base');
  const ref = git('rev-parse', 'HEAD').trim();
  escrever('src/medio.js', linhas(200, 'medio')); escrever('src/ação "x".js', 'depois\n');
  rmSync(resolve(root, 'src/removido.js')); git('mv', 'src/velho.js', 'src/novo-nome.js');
  rmSync(resolve(root, 'src/tipo.js')); symlinkSync('medio.js', resolve(root, 'src/tipo.js'));
  escrever('src/a.js', linhas(1500, 'grande')); git('add', 'src/a.js');
  escrever('src/novo.js', linhas(1200, 'novo')); escrever('src/curto.js', 'curto\n'); escrever('src/dados.bin', Buffer.from([0, 1, 2]));
  git('rm', '-q', '--cached', 'src/recriado'); escrever('src/recriado', Buffer.from([0, 9]));
  escrever('nota.md', 'fora do escopo\n');
  const novos = ['src/novo.js', 'src/curto.js', 'src/dados.bin', 'src/recriado'];
  const { indice, partes, junto } = emPartes(raw, [JSON.stringify([...novos, 'ausente.js']), ref]);

  assert.ok(indice.partes > 3); assert.equal(indice.limite, LIMITE_DA_SAIDA); assert.ok(indice.tamanhoTotal > LIMITE_DA_SAIDA);
  assert.match(indice.leitura, /--parte 1.*--parte \d+/s);
  assert.deepEqual(indice.declaradosNaoInspecionados, ['ausente.js']); assert.deepEqual(indice.novosNaoIncluidos, ['nota.md']);
  assert.equal(indice.rastreados, undefined); assert.equal(indice.novos, undefined);
  const esperados = ['src/a.js', 'src/ação "x".js', 'src/medio.js', 'src/novo-nome.js', 'src/removido.js', 'src/tipo.js', ...novos];
  assert.deepEqual(indice.indice.map(f => f.path).sort(), [...esperados].sort());
  const tamanho = Object.fromEntries(indice.indice.map(f => [f.path, f.tamanho]));
  assert.ok(tamanho['src/a.js'] > tamanho['src/medio.js'] && tamanho['src/medio.js'] > tamanho['src/curto.js']);

  // Nada some nem muda entre o diff do Git e a soma das partes.
  const porTrecho = texto => texto.split(/(?<=\n)(?=diff --git )/).sort();
  assert.deepEqual(porTrecho(junto('rastreados')), porTrecho(git('diff', ref, '--'))); assert.deepEqual(porTrecho(junto('staged')), porTrecho(git('diff', '--cached', '--')));
  const conteudo = path => partes.flatMap(p => p.novos).filter(n => n.path === path).map(n => n.conteudo).join('');
  assert.equal(conteudo('src/novo.js'), linhas(1200, 'novo')); assert.equal(conteudo('src/curto.js'), 'curto\n');
  for (const path of ['src/dados.bin', 'src/recriado']) assert.deepEqual(partes.flatMap(p => p.novos).filter(n => n.path === path), [{ path, binario: true, conteudo: null }]);

  // O índice diz em que parte cada arquivo está; o que não cabe numa parte fica no fim, em partes só dele.
  for (const { path, parte: onde } of indice.indice) {
    const [de, ate = de] = onde.split('-').map(Number);
    partes.forEach((p, i) => assert.equal(p.arquivos.some(a => a === path || a.startsWith(`${path} (trecho `)), i + 1 >= de && i + 1 <= ate, `${path} na parte ${i + 1}`));
    if (ate > de) for (const p of partes.slice(de - 1, ate)) assert.equal(p.arquivos.length, 1, path);
  }
  const grandes = indice.indice.map(f => f.parte.includes('-'));
  assert.ok(grandes[0] === false && grandes.at(-1) && grandes.lastIndexOf(false) < grandes.indexOf(true), JSON.stringify(indice.indice));
}));
test('297: diff que cabe no limite sai como sempre; linha maior que o limite e centenas de arquivos também cabem em partes', () => fixture(({ root, git }) => {
  const raw = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: root, env, encoding: 'utf8', timeout: 20000, maxBuffer: 1 << 26 });
  writeFileSync(resolve(root, 'src/a.js'), 'curto\n');
  const curto = raw('diff', '[]'); assert.equal(curto.status, 0, curto.stderr);
  assert.deepEqual(Object.keys(JSON.parse(curto.stdout)), ['comparadoCom', 'rastreados', 'staged', 'novos', 'declaradosNaoInspecionados', 'novosNaoIncluidos']);
  const unica = JSON.parse(raw('diff', '[]', '--parte', '1').stdout);
  assert.deepEqual([unica.partes, unica.arquivos, unica.rastreados], [1, ['src/a.js'], JSON.parse(curto.stdout).rastreados]);
  for (const parte of ['0', '2', '']) {
    const p = raw('diff', '[]', '--parte', parte); assert.equal(p.status, 1, parte); assert.equal(p.stdout, '', parte); assert.match(p.stderr, /parte/, parte);
  }

  const minificado = `${'😀"\u0001'.repeat(4000)}\n`;
  writeFileSync(resolve(root, 'src/min.js'), minificado);
  const deUmaLinha = emPartes(raw, ['["src/min.js"]']);
  assert.equal(deUmaLinha.partes.flatMap(p => p.novos).map(n => n.conteudo).join(''), minificado);
  // Emoji ocupa duas posições do texto. Nas três linhas o corte cai em lugares diferentes, um deles no meio de um emoji, que vai inteiro para a parte seguinte.
  writeFileSync(resolve(root, 'src/emoji.js'), [0, 1, 2].map(n => `${'a'.repeat(n)}${'😀"'.repeat(8000)}\n`).join(''));
  const deEmoji = emPartes(raw, ['["src/emoji.js"]']).partes.flatMap(p => p.novos).map(n => n.conteudo);
  assert.ok(deEmoji.length > 3 && deEmoji.every(c => c.isWellFormed()), 'nenhuma parte termina com meio emoji');

  // Cor e formato de submódulo da configuração da pessoa não mudam a leitura.
  git('config', 'color.ui', 'always'); git('config', 'diff.submodule', 'log');
  mkdirSync(resolve(root, 'muitos'));
  const muitos = Array.from({ length: 330 }, (_, i) => `muitos/arquivo-com-nome-comprido-para-encher-o-indice-${String(i).padStart(3, '0')}.js`);
  for (const path of muitos) writeFileSync(resolve(root, path), 'antes\n');
  mkdirSync(resolve(root, 'sub'));
  const submodulo = sha => git('update-index', '--add', '--cacheinfo', `160000,${sha},sub`);
  submodulo('1'.repeat(40));
  git('add', 'src', 'muitos'); git(...identidade, 'commit', '-qm', 'muitos');
  submodulo('2'.repeat(40));
  for (const path of muitos) writeFileSync(resolve(root, path), 'depois\n');
  for (let i = 0; i < 500; i++) writeFileSync(resolve(root, `sobra-com-nome-comprido-para-encher-a-lista-${i}.txt`), 'x\n');
  const { indice, partes } = emPartes(raw, ['[]']);
  assert.deepEqual(partes.flatMap(p => p.arquivos), [...muitos, 'sub'], 'cada parte diz os arquivos que traz, mesmo os que não couberam no índice');
  assert.equal(indice.indice.length + indice.omitidos.indice, 331);
  assert.equal(indice.novosNaoIncluidos.length + indice.omitidos.novosNaoIncluidos, 500);
}));
