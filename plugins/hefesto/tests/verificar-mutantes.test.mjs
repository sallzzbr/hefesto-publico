// Guard real em cópia descartável; relatórios sintéticos, não mutation de produto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const GUARD = resolve(import.meta.dirname, '../../../scripts/verificar-mutantes.mjs');
const report = groups => ({ files: { 'plugins/hefesto/skills/validar-plugin/scripts/validar.mjs': { mutants: groups.flatMap(([status, count]) => Array.from({ length: count }, (_, id) => ({ id: String(id), status }))) } } });
function run(t, data, inicio = 1, alvo = 'validar') {
  const root = mkdtempSync(join(tmpdir(), 'hefesto-mutant-guard-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts')); mkdirSync(join(root, 'reports/mutation'), { recursive: true });
  writeFileSync(join(root, 'reports/mutation/inicio.json'), JSON.stringify({inicio}));
  copyFileSync(GUARD, join(root, 'scripts/verificar-mutantes.mjs'));
  const arquivo = alvo === 'regua' ? 'regua.json' : 'mutation.json';
  if (data !== undefined) writeFileSync(join(root, 'reports/mutation', arquivo), typeof data === 'string' ? data : JSON.stringify(data));
  return spawnSync(process.execPath, [join(root, 'scripts/verificar-mutantes.mjs'), alvo], { encoding: 'utf8', timeout: 10000 });
}
// Cada caso retira ou inclui estados no denominador. Contar erro operacional faria
// passar os casos insuficientes; rejeitar sobreviventes confundiria volume e score.
for (const [name, groups, expected] of [
  ['1600 Killed medem volume suficiente', [['Killed', 1600]], 0],
  ['Timeout conta como mutante válido', [['Timeout', 1600]], 0],
  ['Survived e NoCoverage são válidos mesmo com score zero', [['Survived', 800], ['NoCoverage', 800]], 0],
  ['RuntimeError isolado não prova volume', [['RuntimeError', 1600]], 1],
  ['erro operacional não completa 1599 válidos até o piso', [['Killed', 1599], ['RuntimeError', 221]], 1],
  ['ignorados e falhas de compilação não provam volume', [['Ignored', 800], ['CompileError', 800]], 1],
  ['Ignored não completa 1599 válidos até o piso', [['Killed', 1599], ['Ignored', 1]], 1],
  ['CompileError não completa 1599 válidos até o piso', [['Killed', 1599], ['CompileError', 1]], 1],
  ['erros excluídos não invalidam 1600 resultados válidos', [['Killed', 1600], ['RuntimeError', 30], ['CompileError', 20], ['Ignored', 0]], 0],
  ['excesso de ignorados reprova mesmo com volume válido', [['Killed', 1617], ['Ignored', 30]], 1],
  ['status desconhecido não conta como válido', [['Unexpected', 1600]], 1],
  ['status desconhecido reprova também junto de volume suficiente', [['Killed', 1600], ['Unexpected', 1]], 1],
  ['status ausente não conta como válido', [[undefined, 1600]], 1],
  ['mutantes pendentes não são medição concluída', [['Pending', 1600]], 1],
  ['pendente junto de volume válido ainda indica relatório incompleto', [['Killed', 1600], ['Pending', 1]], 1],
  ['zero mutantes reprova', [], 1],
  ['1599 válidos ainda são insuficientes', [['Killed', 1599]], 1],
]) {
  test(name, t => {
    const r = run(t, report(groups));
    assert.equal(r.status, expected, r.stdout + r.stderr);
    if (expected !== 0) assert.equal(r.stdout, '', 'não anunciar medição válida ao reprovar');
  });
}
test('relatório ausente, JSON inválido ou estrutura malformada não equivale a sucesso', t => {
  for (const data of [undefined, '{', null, { files: [] }, { files: { 'a.js': { mutants: {} } } }]) {
    const r = run(t, data); assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.equal(r.stdout, '');
  }
});
test('files como array não vira mapa válido mesmo quando contém 1600 resultados', t => {
  const r = run(t, { files: [report([['Killed', 1600]]).files['plugins/hefesto/skills/validar-plugin/scripts/validar.mjs']] });
  assert.equal(r.status, 1, r.stdout + r.stderr);
});
test('arquivo sem lista mutants não pode sumir da medição quando outro já fornece o piso', t => {
  const data = report([['Killed', 1600]]); data.files['missing.js'] = {};
  const r = run(t, data); assert.equal(r.status, 1, r.stdout + r.stderr);
});
test('um relatório anterior ao início registrado não vale para esta execução', t => {
  const r = run(t, report([['Killed', 1617]]), Date.now() + 60000);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /anterior/);
});
test('volume de outro alvo não substitui o que se pretendia mutar', t => {
  const dados = report([['Killed',1617]]);
  const r = run(t, {files: {'outro.mjs': Object.values(dados.files)[0]}});
  assert.equal(r.status, 1);
});

test('régua tem piso próprio e relatório independente', t => {
  const fonte = 'plugins/hermes/skills/regua-decisao/scripts/regua-decisao.mjs';
  for (const [quantidade, status] of [[809, 1], [810, 0]]) {
    const dados = Object.values(report([['Killed', quantidade]]).files)[0];
    const r = run(t, { files: { [fonte]: dados } }, 1, 'regua');
    assert.equal(r.status, status, r.stderr);
  }
});
