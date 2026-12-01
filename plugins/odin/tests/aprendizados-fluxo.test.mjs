import assert from 'node:assert/strict';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { card, fixture, query } from './support/aprendizados-fixture.mjs';

test('A6 — consultar na SPEC e no review requer path e condição pertinentes', (t) => {
  const f = fixture(t);
  assert.equal(f.save(f.preview()).status, 'gravado');
  assert.deepEqual(f.run('mapear', { query: { paths: ['src/reembolsos'] } }).changes, [card.scope.change]);
  assert.deepEqual(f.run('mapear', { query: { paths: ['src/notificacoes'] } }).changes, []);
  const spec = f.run('consultar', { query: { ...query, paths: ['src/reembolsos'] } });
  const review = f.run('consultar', { query });
  for (const result of [spec, review]) {
    assert.deepEqual(result.cards, [card]);
    assert.deepEqual(result.issues, []);
  }
  assert.deepEqual(f.run('consultar', { query: { ...query, paths: ['src/notificacoes/worker.mjs'] } }).cards, []);
  assert.deepEqual(f.run('consultar', { query: { ...query, paths: ['src/reembolsos-legado/previa.mjs'] } }).cards, []);
  assert.deepEqual(f.run('consultar', { query: { ...query, changes: ['cor-do-botao'] } }).cards, []);
});

test('A7 — ausência, inválidos, inativos, fonte indisponível e conflito são distinguíveis', (t) => {
  const f = fixture(t);
  assert.equal(f.run('consultar', { query }).status, 'ausente');
  for (const id of ['r01', 'inativo', 'danificado', 'sem-fonte', 'em-conflito']) {
    if (id !== 'r01') writeFileSync(join(f.workspace, id + '.md'), '## r01\n');
    const candidate = id === 'r01' ? card : { ...card, id, rule: 'Regra sintética de ' + id,
      origin: { ...card.origin, ref: id + '.md#r01' } };
    const proposal = f.preview(candidate);
    assert.equal(f.save(proposal).status, 'gravado');
    if (id === 'inativo') assert.equal(f.save(f.preview(candidate, { action: 'retirar' })).status, 'gravado');
  }
  unlinkSync(join(f.workspace, 'sem-fonte.md'));
  const invalidFile = join(f.archive, 'danificado.md');
  const changed = readFileSync(invalidFile, 'utf8').replace('Regra sintética', 'Regra editada por fora');
  writeFileSync(invalidFile, changed);
  const result = f.run('consultar', { query: { ...query, conflicts: ['em-conflito'] } });
  assert.deepEqual(result.cards, [card]);
  assert.deepEqual(result.issues, [
    { id: 'danificado', reason: 'cartao-invalido' },
    { id: 'em-conflito', reason: 'conflito-com-entrega' },
    { id: 'sem-fonte', reason: 'origem-indisponivel' },
  ]);
  assert.equal(readFileSync(invalidFile, 'utf8'), changed);
});
