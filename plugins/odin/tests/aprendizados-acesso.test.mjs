import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { card, fixture, git, query } from './support/aprendizados-fixture.mjs';

test('A1 — chat individual pode obter prévia e sessão compartilhada não lê nem grava', (t) => {
  const f = fixture(t);
  assert.equal(f.run('propor', { card, access: { individual: false, localOnly: true } }).reason, 'sessao-nao-individual');
  assert.equal(f.run('consultar', { query, access: { individual: false, localOnly: true } }).status, 'indisponivel');
  const proposal = f.preview();
  assert.deepEqual(proposal.card, card);
  assert.equal(proposal.destination, join(f.archive, 'r01.md'));
  assert.equal(f.save(proposal, { access: { individual: false, localOnly: true } }).status, 'indisponivel');
  assert.ok(!existsSync(join(f.workspace, '.odin')));
});

test('A2 — Git, saída da raiz, permissões e redirecionamento bloqueiam sem fallback', (t) => {
  const f = fixture(t);
  assert.equal(f.run('propor', { card, archive: '../outside' }).reason, 'caminho-invalido');
  assert.equal(f.run('propor', { card, access: { individual: true } }).reason, 'localidade-nao-confirmada');
  assert.equal(f.run('propor', { card, archive: 'not-ignored' }).reason, 'destino-nao-ignorado');
  f.prepare();
  chmodSync(f.archive, 0o755);
  assert.equal(f.run('consultar', { query }).reason, 'permissoes-inseguras');
  chmodSync(f.archive, 0o700);
  if (process.platform === 'darwin') {
    execFileSync('/bin/chmod', ['+a', 'everyone allow list,search', f.archive]);
    assert.equal(f.run('consultar', { query }).reason, 'permissoes-inseguras');
    execFileSync('/bin/chmod', ['-N', f.archive]);
  }
  const file = join(f.archive, 'r01.md');
  writeFileSync(file, 'rastreado', { mode: 0o600 });
  git(f.workspace, 'add', '-f', '.odin/aprendizados/r01.md');
  assert.equal(f.run('consultar', { query }).reason, 'destino-rastreado');
  git(f.workspace, '-c', 'user.name=Sintético', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'arquivo em HEAD');
  git(f.workspace, 'rm', '-f', '--cached', '.odin/aprendizados/r01.md');
  assert.equal(f.run('consultar', { query }).reason, 'destino-rastreado');
  git(f.workspace, '-c', 'user.name=Sintético', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'remover do HEAD');
  const moved = join(f.workspace, '.odin/moved');
  renameSync(f.archive, moved);
  symlinkSync(moved, f.archive, 'dir');
  assert.equal(f.run('consultar', { query }).reason, 'caminho-redirecionado');

  const local = fixture(t, { useGit: false });
  const installed = join(local.workspace, 'pacote');
  const scripts = join(installed, 'skills/entregar/scripts');
  mkdirSync(scripts, { recursive: true });
  mkdirSync(join(installed, '.claude-plugin'));
  writeFileSync(join(installed, '.claude-plugin/plugin.json'), '{}');
  for (const file of ['aprendizados.mjs', 'aprendizados-acesso.mjs']) {
    copyFileSync(new URL('../skills/entregar/scripts/' + file, import.meta.url), join(scripts, file));
  }
  const packaged = fixture(t, { useGit: false, helper: join(scripts, 'aprendizados.mjs') });
  assert.equal(packaged.run('propor', { card }, installed).reason, 'destino-no-pacote');
  assert.ok(!existsSync(join(installed, '.odin')));
});

test('A2 — substituição do diretório depois da prévia invalida o destino', (t) => {
  const f = fixture(t);
  f.prepare();
  const proposal = f.preview();
  renameSync(f.archive, join(f.workspace, '.odin/original'));
  mkdirSync(f.archive, { mode: 0o700 });
  assert.equal(f.save(proposal).status, 'conflito');
  assert.equal(f.save(proposal, { archive: 'outro-destino' }).reason, 'destino-alterado');
  assert.ok(!existsSync(proposal.destination));
});

test('A8 — worktree só acessa o acervo persistente com associação explícita', (t) => {
  const f = fixture(t);
  git(f.workspace, 'add', 'revisao.md');
  git(f.workspace, '-c', 'user.name=Sintético', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  const proposal = f.preview();
  assert.equal(f.save(proposal).status, 'gravado');
  const linked = join(f.workspace, 'work-linked');
  const other = join(f.workspace, 'work-other');
  git(f.workspace, 'worktree', 'add', '--detach', linked);
  git(f.workspace, 'worktree', 'add', '--detach', other);
  assert.equal(f.run('consultar', { query, workspace: f.workspace }, other).reason, 'workspace-nao-vinculado');
  assert.equal(f.run('consultar', { query }, other).status, 'ausente');
  const result = f.run('consultar', { query, workspace: f.workspace, linked: true }, linked);
  assert.equal(result.cards[0].id, 'r01');
});

test('A2 — primeiro uso prepara apenas a exclusão Git local após aceite próprio', (t) => {
  const f = fixture(t);
  const exclude = join(f.workspace, '.git/info/exclude');
  const original = Buffer.from('# configuração preexistente sem quebra final');
  writeFileSync(exclude, original);
  assert.equal(f.run('propor', { card }).reason, 'destino-nao-ignorado');
  const proposed = f.run('propor-exclusao');
  assert.equal(proposed.status, 'proposto');
  assert.equal(proposed.destination, exclude);
  assert.equal(proposed.pattern, '/.odin/aprendizados/');
  assert.deepEqual(readFileSync(exclude), original);
  assert.equal(f.run('preparar-exclusao', { proposal: proposed }).reason, 'confirmacao-ausente');
  const written = f.run('preparar-exclusao', { proposal: proposed,
    approval: { source: 'owner-chat', decision: 'confirmed' } });
  assert.equal(written.status, 'preparado');
  assert.equal(readFileSync(exclude, 'utf8'), original.toString() + '\n/.odin/aprendizados/\n');
  assert.ok(!existsSync(join(f.workspace, '.odin')));
  assert.ok(!existsSync(join(f.workspace, '.gitignore')));
  const candidate = f.preview();
  assert.equal(f.save(candidate, { approval: undefined }).reason, 'confirmacao-ausente');
  assert.equal(f.save(candidate).status, 'gravado');
});
