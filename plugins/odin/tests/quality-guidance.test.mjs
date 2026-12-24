import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { baseIds, specialtyIds, contract, runHarness } from './support/quality-fixtures.mjs';
const read = path => { const url = new URL('../' + path, import.meta.url); assert.ok(existsSync(url), `Missing quality guidance: ${path}`); return readFileSync(url, 'utf8'); };
test('A4 concrete single-source guidance reaches planning Solo workers and reviewers', async () => {
  const source = read('skills/dev-loop/references/quality-contract.md');
  const authoring = read('skills/dev-loop/references/autoria-de-codigo.md');
  for (const id of baseIds) assert.ok(authoring.includes(`| ${id} |`), id);
  assert.match(authoring, /JSDoc/i);
  for (const term of [/400/, /decompos/i, /conven|projeto/i, /\(autoria-de-codigo\.md\)/]) assert.match(source, term);
  // The worker reads the authoring rules only: the contract is for whoever plans, measures or audits.
  assert.ok(Buffer.byteLength(authoring) < 9000, 'the authoring file is what every worker reads');
  assert.match(read('agents/operario.md'), /autoria-de-codigo\.md/);
  assert.doesNotMatch(read('agents/operario.md'), /quality-contract\.md/);
  for (const path of ['skills/dev-loop/SKILL.md', 'skills/entregar/SKILL.md', 'agents/revisor.md']) {
    assert.match(read(path), /quality-contract\.md/, `${path} must resolve the same quality source`);
  }
  for (const path of ['skills/dev-loop/SKILL.md', 'skills/entregar/SKILL.md']) {
    const solo = read(path);
    assert.match(solo, /revisão independente pendente/i, path);
    assert.match(solo, /revisão humana no PR/i, path);
    assert.match(solo, /contexto (?:independente )?autorizado/i, path);
  }
  assert.match(source, /Solo por si só não autoriza despachar agentes/);
  const ponytail = read('skills/dev-loop/references/escada-ponytail.md');
  for (const forbidden of [/Cabe em uma linha\? Escreva uma linha/, /Não crie abstração para uso único/, /Menos arquivos possível/, /Diff pequeno é qualidade/, /no próprio código/, /deixa \*\*UM\*\* check/, /Simplificação deliberada vira comentário/]) assert.doesNotMatch(ponytail, forbidden);
  assert.match(ponytail, /coes|responsabil|decompos/i);
  assert.match(ponytail, /ADR|plano|SPEC/);
  const quality = contract(['base', ...Object.keys(specialtyIds)]);
  const { calls } = await runHarness({ quality, options: { perfil: 'maximo' } });
  assert.match(calls.find(c => c.label === 'tdd:portao').prompt, /interface do chamador com um oráculo independente/);
  for (const call of calls.filter(c => /^(impl:|rev:|ponytail:)/.test(c.label))) {
    for (const id of quality.checks.map(c => c.id)) assert.ok(call.prompt.includes(id), `${call.label} missing ${id}`);
    assert.match(call.prompt, /decomposition|decompos/i);
  }
});
