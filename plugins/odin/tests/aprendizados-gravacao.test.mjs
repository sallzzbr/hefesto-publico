import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { card, fixture, git } from './support/aprendizados-fixture.mjs';

test('A3 — prévias sem arquivo e aceite individual grava um Markdown privado e ignorado', (t) => {
  const f = fixture(t);
  const first = f.preview();
  f.preview({ ...card, id: 'r02', rule: 'Confira o grupo sintético de controle.' });
  f.preview({ ...card, id: 'r03', example: 'Confira se prévia e efetivação aceitam n >= 120.' });
  assert.ok(!existsSync(f.archive));
  const saved = f.save(first);
  assert.equal(saved.status, 'gravado');
  assert.deepEqual(readdirSync(f.archive), ['r01.md']);
  assert.equal(statSync(first.destination).mode & 0o777, 0o600);
  assert.equal(statSync(f.archive).mode & 0o777, 0o700);
  const markdown = readFileSync(first.destination, 'utf8');
  for (const expected of [card.rule, card.origin.ref, card.example, 'Confirmação', 'src/reembolsos']) {
    assert.ok(markdown.includes(expected), expected);
  }
  assert.equal(git(f.workspace, 'ls-files'), '');
  assert.equal(git(f.workspace, 'diff', '--no-ext-diff'), '');
});

test('A3 — cartão com escopo Unicode extenso permanece consultável e editável', (t) => {
  const f = fixture(t);
  const component = '界'.repeat(68);
  const paths = Array.from({ length: 30 }, (_, i) => [String(i), ...Array(5).fill(component)].join('/'));
  const candidate = { ...card, rule: '例'.repeat(800), example: '例'.repeat(800), scope: { ...card.scope, paths } };
  const first = f.preview(candidate);
  assert.equal(f.save(first).status, 'gravado');
  const found = f.run('consultar', { query: { paths: [paths[0]], changes: [candidate.scope.change] } });
  assert.deepEqual(found.cards.map(c => c.id), [candidate.id]);
  const edit = f.preview({ ...candidate, example: '界'.repeat(800) }, { action: 'substituir' });
  assert.equal(f.save(edit).revision, 2);
});

test('A4 — recusa, origem alheia ou edição posterior não autorizam escrita', (t) => {
  const f = fixture(t);
  const first = f.preview();
  for (const approval of [undefined, { source: 'owner-chat', decision: 'refused' },
    { source: 'file', decision: 'confirmed' }, { source: 'delegated-agent', decision: 'confirmed' },
    { source: 'owner-chat', decision: 'approved-delivery' }]) {
    assert.equal(f.save(first, { approval }).reason, 'confirmacao-ausente');
  }
  const modified = { ...first, card: { ...card, example: 'Novo exemplo sintético.' } };
  assert.equal(f.save(modified).reason, 'proposta-alterada');
  assert.equal(f.save({ ...first, destination: join(f.archive, 'outra.md') }).reason, 'proposta-alterada');
  assert.ok(!existsSync(f.archive));
  assert.equal(f.save(f.preview(modified.card)).status, 'gravado');
});

test('A5 — replay, alteração concorrente, substituição e retirada', (t) => {
  const f = fixture(t);
  const first = f.preview();
  assert.equal(f.save(first).status, 'gravado');
  const original = readFileSync(first.destination, 'utf8');
  assert.equal(f.save(first).status, 'existente');
  assert.equal(readFileSync(first.destination, 'utf8'), original);
  assert.equal(f.run('propor', { card: { ...card, id: 'equivalente' } }).status, 'conflito');

  const replacement = f.preview({ ...card, example: 'Confira 119 antes de efetivar.' }, { action: 'substituir' });
  const competing = f.preview({ ...card, example: 'Confira 121 antes de efetivar.' }, { action: 'substituir' });
  assert.deepEqual(replacement.previous.card, card);
  assert.equal(f.save(replacement).status, 'gravado');
  assert.equal(f.save(competing).status, 'conflito');
  assert.equal(f.save(replacement).status, 'existente');
  const withdrawal = f.preview(replacement.card, { action: 'retirar' });
  assert.equal(f.save(withdrawal).status, 'gravado');
  assert.deepEqual(readdirSync(f.archive), ['r01.md']);
  assert.match(readFileSync(first.destination, 'utf8'), /inativo/);
});

test('A5 — operação interrompida antes da publicação do cartão não deixa Markdown utilizável', (t) => {
  const f = fixture(t);
  f.prepare();
  const proposal = f.preview();
  const lock = join(f.archive, '.odin-write.lock');
  writeFileSync(lock, 'fixture: operação interrompida', { mode: 0o600 });
  assert.equal(f.save(proposal).lock, 'inconclusiva');
  writeFileSync(lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  assert.equal(f.save(proposal).lock, 'ativa');
  writeFileSync(lock, JSON.stringify({ pid: 999999999, at: new Date().toISOString() }));
  assert.equal(f.save(proposal).lock, 'abandonada');
  assert.equal(f.run('inspecionar-trava').lock, 'abandonada');
  assert.deepEqual(readdirSync(f.archive), ['.odin-write.lock']);
});

test('A5 — duas confirmações idênticas em processos concorrentes deixam uma entrada', async (t) => {
  const f = fixture(t);
  const proposal = f.preview();
  const helper = new URL('../skills/entregar/scripts/aprendizados.mjs', import.meta.url);
  const input = { access: { individual: true, localOnly: true }, proposal,
    approval: { source: 'owner-chat', decision: 'confirmed' } };
  async function save() {
    const child = spawn(process.execPath, [helper.pathname, 'gravar'], { cwd: f.workspace });
    let out = '';
    child.stdin.end(JSON.stringify(input));
    child.stdout.setEncoding('utf8').on('data', (chunk) => { out += chunk; });
    await new Promise((resolve, reject) => child.on('close', resolve).on('error', reject));
    return JSON.parse(out);
  }
  const results = await Promise.all([save(), save()]);
  assert.equal(results.filter((row) => row.status === 'gravado').length, 1);
  assert.ok(results.every((row) => ['gravado', 'existente'].includes(row.status) || row.reason === 'gravacao-em-andamento'));
  assert.deepEqual(readdirSync(f.archive), ['r01.md']);
  assert.equal(f.save(proposal).status, 'existente');
});
