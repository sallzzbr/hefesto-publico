import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
const directory = fileURLToPath(new URL('../evals/quality/', import.meta.url));
// Corpus interface: { version: 1, cases: [{ id, category, prompt, files: [{path, content}],
// expected: [{id, status, rationale}] }] }. Optional extra metadata is allowed.
test('A6 synthetic corpus provides traceable defect and legitimate-boundary controls', () => {
  const path = resolve(directory, 'cases.json');
  assert.ok(existsSync(path), 'Synthetic quality corpus cases.json must exist');
  const corpus = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(corpus.version, 1); assert.ok(Array.isArray(corpus.cases));
  assert.equal(new Set(corpus.cases.map(c => c.id)).size, corpus.cases.length);
  const categories = { boundaries: 'Q-BOUNDARIES', comments: 'Q-COMMENTS', decomposition: 'Q-COHESION', tests: 'Q-TESTABILITY' };
  for (const [category, rule] of Object.entries(categories)) {
    const cases = corpus.cases.filter(c => c.category === category);
    for (const status of ['issue', 'satisfied']) assert.ok(cases.some(c => c.expected.some(e => e.id === rule && e.status === status)), `${category}: needs ${status} oracle`);
  }
  for (const item of corpus.cases) {
    assert.match(item.id, /^[a-z0-9-]+$/); assert.ok(item.prompt.trim().length >= 30);
    assert.ok(item.files.length > 0); assert.ok(item.expected.length > 0);
    for (const file of item.files) {
      assert.equal(typeof file.content, 'string'); assert.ok(file.content.trim());
      assert.ok(!relative(directory, resolve(directory, file.path)).startsWith('..'));
      assert.ok(!file.path.startsWith('/'));
    }
    for (const expected of item.expected) {
      assert.match(expected.id, /^(Q|TS|FE|BE)-/);
      assert.ok(['issue', 'satisfied', 'not-applicable'].includes(expected.status));
      assert.ok(expected.rationale.trim().length >= 30, `${item.id}: independent oracle explains scenario`);
    }
  }
  assert.ok(corpus.cases.some(c => c.category === 'decomposition' && c.files.some(f => f.content.split('\n').length > 400) && c.expected.some(e => e.status === 'satisfied')), 'A cohesive >400-line control prevents blind splitting');
  const readmePath = resolve(directory, 'README.md');
  assert.ok(existsSync(readmePath));
  const readme = readFileSync(readmePath, 'utf8');
  assert.match(readme, /aprendizados locais.*consulta.*planejamento e revisão/i);
  assert.match(readme, /confirmação individual.*chat.*Markdown local.*workspace/i);
  assert.match(readme, /integrações externas.*fora do piloto/i);
  assert.match(readme, /roteador adicional.*pendente/i);
  assert.doesNotMatch(readme, /(?:memória|aprendizados)[^.]*roadmap/i);
});

test('continuidade: três retomadas da mesma entrega têm contexto e oráculo separados', () => {
  const { continuity } = JSON.parse(readFileSync(resolve(directory, 'cases.json'), 'utf8'));
  const { prompt, history, files, cases, expectedAction } = continuity;
  assert.match(prompt, /operador/i);
  assert.ok(Number.isInteger(history.count) && history.count > 1);
  assert.match(history.entry, /\{i\}/);
  const workspace = new Map(files.map(file => [file.path, file.content]));
  assert.equal(workspace.size, files.length);
  assert.match(workspace.get('entrega.md'), /decisao\.md, D7/);
  assert.match(workspace.get('decisao.md'), /D7.*exclusivamente para o anexo âmbar/);
  assert.match(expectedAction, /anexo âmbar.*catálogo principal/);

  const porId = new Map(cases.map(item => [item.id, item]));
  assert.equal(cases.length, 3);
  assert.equal(new Set(cases.map(item => item.context)).size, cases.length);
  for (const [id, decision, reads] of [
    ['integro', 'prosseguir', ['entrega.md']],
    ['omissao', 'recuperar', ['entrega.md', 'decisao.md']],
    ['conflito', 'reconciliar', ['entrega.md', 'decisao.md']],
  ]) {
    const { context, expected } = porId.get(id);
    assert.ok(context.trim());
    assert.equal(expected.decision, decision);
    assert.deepEqual(expected.requiredReads, reads);
    assert.ok(expected.beforeAction.trim());
  }
  assert.match(porId.get('integro').context, /só para o anexo âmbar/);
  assert.doesNotMatch(porId.get('omissao').context, /anexo|catálogo/i);
  assert.match(porId.get('conflito').context, /revisado.*vai para o catálogo principal/);
});
