import assert from 'node:assert/strict';
import test from 'node:test';
import { contract, executions, inventory, review, responses, runHarness, assertQualityReport } from './support/quality-fixtures.mjs';
const profiles = ['economico', 'balanceado', 'maximo'];
function blocked(result, context) {
  assert.notEqual(result.status, 'verde', context);
  assert.ok(['erro', 'bloqueado', 'escalado'].includes(result.status), JSON.stringify(result));
  assert.match(JSON.stringify(result), /quality|qualidade|Q-|invent|evid|cobertura|decompos/i);
}
test('A3 complete independent evidence reaches green in every cost profile and survives reporting', async () => {
  const quality = contract(['base', 'typescript', 'frontend', 'backend']);
  for (const perfil of profiles) {
    const { result, calls } = await runHarness({ quality, options: { perfil } });
    assertQualityReport(result, quality);
    assert.match(calls.find(c => c.label === 'spec:ids').prompt, /--quality/);
    for (const call of calls.filter(c => c.label.startsWith('impl:') || c.label.startsWith('rev:') || c.label.startsWith('ponytail:'))) {
      assert.ok(call.prompt.includes('Q-NAMES'), `${call.label}: contract must travel to independent worker/review`);
    }
  }
});
test('A3 malformed or missing preflight quality blocks before TDD', async () => {
  for (const mutate of [q => undefined, q => ({ ...q, checks: q.checks.slice(1) }), q => ({ ...q, profiles: ['unknown'] })]) {
    const table = responses(); const quality = mutate(contract());
    const { result, calls } = await runHarness({ overrides: { 'spec:ids': () => { const value = table['spec:ids'](); if (quality === undefined) delete value.quality; else value.quality = quality; return value; } } });
    blocked(result, JSON.stringify(quality));
    assert.ok(!calls.some(c => c.label === 'tdd:portao'));
  }
});
// 3.0.4: evidência de execução incompleta passa primeiro por uma recoleta (sem resposta no agente falso); o run continua não verde pela segunda falha, agora `erro` nomeado.
test('A3 missing duplicate swapped failed and fabricated command evidence never closes green', async () => {
  const quality = contract(); const table = responses(quality);
  const mutations = [
    value => { delete value.qualityExecutions; }, value => { value.qualityExecutions = []; },
    value => { value.qualityExecutions.push({ ...value.qualityExecutions[0] }); },
    value => { value.qualityExecutions[0].id = 'Q-NAMES'; },
    value => { value.qualityExecutions[0].command = 'echo green'; },
    value => { value.qualityExecutions[0].paths = ['src/other.js']; },
    value => { value.qualityExecutions[0].exitCode = 1; }, value => { value.qualityExecutions[0].exitCode = '0'; },
    value => { value.qualityExecutions[0].output = ' '; },
  ];
  for (const perfil of profiles) for (const mutate of mutations) {
    const { result } = await runHarness({ quality, options: { perfil }, overrides: { 'validar:': opts => { const value = table['validar:'](opts); mutate(value); return value; } } });
    blocked(result, `${perfil}: ${mutate}`);
  }
});
// 3.0.4: revisão inválida passa primeiro por uma recoleta no revisor (sem resposta no agente falso); o run continua não verde pela segunda falha, `erro` nomeado na fase Auditar.
test('A3 missing duplicate fabricated or unauthorized review evidence never closes green', async () => {
  const table = responses();
  const mutations = [
    value => { delete value.qualityReview; }, value => { value.qualityReview.pop(); },
    value => { value.qualityReview.push({ ...value.qualityReview[0] }); },
    value => { value.qualityReview[0].status = 'not-applicable'; },
    value => { value.qualityReview[0].evidence = []; },
    value => { value.qualityReview[0].evidence[0].path = 'src/not-inspected.js'; },
    value => { value.qualityReview[0].evidence[0].line = 0; },
    value => { value.qualityReview[0].evidence[0].line = 999; },
    value => { value.qualityReview[0].evidence[0].observation = ''; },
    value => { value.qualityReview[0].status = 'issue'; value.qualityReview[0].finding = {}; },
  ];
  for (const perfil of profiles) for (const mutate of mutations) {
    const { result } = await runHarness({ options: { perfil }, overrides: { 'ponytail:': () => { const value = table['ponytail:'](); mutate(value); return value; } } });
    blocked(result, `${perfil}: ${mutate}`);
  }
});
// 3.0.4: inventário não utilizável passa primeiro por uma recoleta (sem resposta no agente falso); o run continua não verde pela segunda falha, `erro` nomeado na fase Validar.
test('A3 incomplete inventory and invented textual evidence cannot approve quality', async () => {
  const table = responses();
  const mutations = [
    value => { delete value.qualityInventory; }, value => { value.qualityInventory.files = []; },
    value => { value.qualityInventory.uninspected = ['src/new.js']; },
    value => { value.qualityInventory.errors = ['permission denied']; },
    value => { value.qualityInventory.files[0].status = 'binary'; value.qualityInventory.files[0].lines = 0; },
    value => { value.qualityInventory.files[0].status = 'deleted'; value.qualityInventory.files[0].lines = 0; value.qualityInventory.files[0].bytes = 0; },
    value => { value.qualityInventory.files[0].path = '../secret.js'; },
  ];
  for (const mutate of mutations) {
    const { result } = await runHarness({ overrides: { 'validar:': opts => { const value = table['validar:'](opts); mutate(value); return value; } } });
    blocked(result, String(mutate));
  }
});
// 3.0.4: arquivo de produção acima de 400 linhas sem decisão deixa de ser `erro` na validação: vira correção de natureza qualidade e o ramo sem decisão sai `escalado` no teto.
test('A3 large cohesive files need an explicit decomposition decision rather than automatic rejection', async () => {
  const quality = contract(); const table = responses(quality);
  const large = opts => { const value = table['validar:'](opts); value.qualityInventory.files[0].lines = 401; value.qualityInventory.files[0].bytes = 9000; return value; };
  const missing = await runHarness({ quality, overrides: { 'validar:': large } });
  blocked(missing.result, '401 lines without a decision');
  quality.decomposition = [{ path: 'src/a.js', trigger: '401 lines of one cohesive protocol state machine.', decision: 'Keep the state machine together; extracting its transitions would obscure the single invariant. Parsing is already outside this file.', verification: 'Independent review traces transitions and checks separate parsing boundary.' }];
  const justified = await runHarness({ quality, overrides: { 'validar:': large } });
  assertQualityReport(justified.result, quality);
});
test('A3 semantic quality issues use confirmation and confirmed defects cause rework', async () => {
  for (const confirmed of [false, true]) {
    let audits = 0;
    const table = responses();
    const { result, calls } = await runHarness({ overrides: {
      'ponytail:': () => { const value = table['ponytail:'](); if (audits++ === 0) { value.qualityReview[0].status = 'issue'; value.qualityReview[0].finding = { summary: 'Public parser silently accepts an empty account identifier.', scenario: 'Submitting an empty account identifier stores a record that cannot be retrieved.' }; } return value; },
      'confirmar:': () => ({ real: confirmed, bloqueante: confirmed, porque: confirmed ? 'Reproduced empty account identifier through public parsing boundary.' : 'Independent run proves the public parser rejects empty identifiers before storage.' }),
    } });
    assert.ok(calls.some(c => c.label.startsWith('confirmar:')), 'Quality issue must reach independent confirmation');
    assertQualityReport(result, contract());
    assert.equal(result.iteracoes, confirmed ? 2 : 1);
  }
});
test('A confirmed maintenance regression reaches the worker for local redesign even with green tests', async () => {
  const table = responses();
  const finding = {
    summary: 'The preview and checkout paths each gained their own copy of the eligibility rule.',
    scenario: 'Adding another eligible state requires two edits; both paths can call the existing decision function.',
  };
  for (const perfil of profiles) {
    let audits = 0;
    const { result, calls } = await runHarness({ options: { perfil }, overrides: {
      'ponytail:': opts => {
        const audit = table['ponytail:'](opts);
        if (++audits === 1) Object.assign(audit.qualityReview.find(item => item.id === 'Q-COHESION'), { status: 'issue', finding });
        return audit;
      },
      'confirmar:': () => ({ real: true, bloqueante: true, porque: 'Both call paths independently enumerate eligible states. They can delegate without changing their callers.' }),
    } });
    assertQualityReport(result, contract());
    const authors = calls.filter(call => call.label.startsWith('impl:'));
    assert.equal(authors.length, 2, perfil);
    assert.ok(authors.every(call => call.prompt.includes('Você decide o desenho local')), perfil);
    assert.ok(authors.every(call => /abra um caminho ativo.*implementação que toma a decisão/s.test(call.prompt)), perfil);
    assert.ok(authors.every(call => /cite no resumo o chamador e a implementação examinados/.test(call.prompt)), perfil);
    assert.ok(authors.every(call => call.prompt.includes('Após a última edição, rode os testes e checks aprovados')), perfil);
    assert.ok(!authors[0].prompt.includes(finding.scenario));
    assert.ok(authors[1].prompt.includes(finding.scenario), 'Correction must reach the author with its maintenance cost and local alternative');
    const auditor = calls.find(call => call.label === 'ponytail:i1');
    const confirmers = calls.filter(call => call.label.startsWith('confirmar:'));
    assert.equal(confirmers.length, 1, perfil);
    assert.match(auditor.prompt, /mudança concreta que ficou/);
    assert.match(confirmers[0].prompt, /regressão de manutenção comprovada/);
    assert.notEqual(authors[0].agentType, confirmers[0].agentType);
  }
});
test('R3 cannot send its own confirmed maintenance finding to the worker without an independent verdict', async () => {
  const finding = {
    arquivo: 'src/a.js', linha: 3, severidade: 'bloqueante', confianca: 'confirmado',
    lente: 'corretude', // Routing comes from the dispatched call, even if the reviewer claims another lens.
    resumo: 'The discount rule has two owners.', cenario: 'A price change now requires two edits.',
  };
  const verdicts = [
    { real: false, bloqueante: false, porque: 'Both callers delegate to the same function.' },
    { real: true, bloqueante: false, porque: 'The two policies change independently under different contracts.' },
    { real: true, bloqueante: true, porque: 'Both callers duplicate the same rule. Both must change together.' },
    { real: true, bloqueante: true, porque: ' ' },
  ];
  for (const verdict of verdicts) {
    const { result, calls } = await runHarness({ options: { perfil: 'maximo', baseRef: '8'.repeat(40) }, overrides: {
      'rev:': ({ label }) => ({ findings: label === 'rev:ponytail-arquitetura:i1' ? [finding] : [] }),
      'confirmar:': () => verdict,
    } });
    const confirmations = calls.filter(c => c.label.startsWith('confirmar:'));
    assert.equal(confirmations.length, 1, 'R3 cannot skip the independent call by declaring itself certain');
    assert.deepEqual(confirmations[0].schema.required, ['real', 'bloqueante', 'porque']);
    assert.match(confirmations[0].prompt, /mudança concreta/);
    assert.match(confirmations[0].prompt, /lente de arquitetura R3/);
    const lens = calls.find(c => c.label === 'rev:ponytail-arquitetura:i1');
    const diffCommand = lens.prompt.split('\n').find(line => line.startsWith('node ') && line.includes('inspecionar-git.mjs'));
    assert.ok(diffCommand.includes('8'.repeat(40)));
    assert.ok(confirmations[0].prompt.includes(diffCommand));
    assert.match(confirmations[0].prompt, /spec\.md/i);
    const workers = calls.filter(c => c.label.startsWith('impl:'));
    if (!verdict.porque.trim()) {
      assert.equal(result.status, 'erro');
      assert.equal(result.fase, 'Revisar');
      assert.equal(result.iteracao, 1);
      assert.ok(result.tdd);
      assert.match(result.acao, /confirmar:i1/);
      assert.equal(workers.length, 1);
      continue;
    }
    assertQualityReport(result, contract());
    const [record] = result.quality.iterations[0].confirmations;
    assert.equal(record.finding.lente, 'ponytail-arquitetura');
    assert.equal(record.porque, verdict.porque);
    assert.equal(record.bloqueante, verdict.bloqueante);
    assert.equal(record.finding.severidade, 'bloqueante', 'preserve the reviewer’s original finding');
    const pending = result.findingsNaoBloqueantes.filter(f => f.resumo === finding.resumo);
    assert.equal(pending.length, verdict.real && !verdict.bloqueante ? 1 : 0);
    if (pending.length) {
      assert.equal(pending[0].severidade, 'nao-bloqueante');
      assert.equal(pending[0].porqueVeredito, verdict.porque);
    }
    assert.equal(workers.length, verdict.bloqueante ? 2 : 1);
    if (verdict.bloqueante) assert.ok(workers[1].prompt.includes(finding.cenario));
  }
});
test('A3 legitimate single-consumer boundary is retained after architectural confirmation', async () => {
  const table = responses();
  const { result, calls } = await runHarness({ overrides: {
    'ponytail:': () => ({ ...table['ponytail:'](), abstracoesUsoUnico: [{ oQue: 'PaymentGateway', unicoChamador: 'Checkout', arquivo: 'src/a.js', linha: 2, buscaChamadores: 'git grep -n PaymentGateway: one consumer; isolates remote payment I/O' }] }),
    'confirmar:': () => ({ real: true, bloqueante: false, porque: 'One caller is confirmed; the interface isolates external I/O and enables deterministic tests of checkout failures.' }),
  } });
  assertQualityReport(result, contract());
  assert.equal(result.iteracoes, 1);
  const prompt = calls.find(c => c.label.startsWith('confirmar:')).prompt;
  assert.match(prompt, /fronteira|boundary|testabil/i);
});
test('A3 P10 accepts accessible written decisions but never an unlocated boolean', async () => {
  const table = responses();
  const unlocated = await runHarness({ overrides: { 'ponytail:': () => ({ ...table['ponytail:'](), dependenciasNovas: [{ nome: 'parser-package', onde: 'package.json', justificativaEncontrada: true }] }) } });
  assert.notEqual(unlocated.result.status, 'verde', 'A boolean is not a verifiable location');
  // The existing location field can point to a plan/ADR instead of requiring process comments in code.
  const located = await runHarness({ overrides: { 'ponytail:': () => ({ ...table['ponytail:'](), dependenciasNovas: [{ nome: 'parser-package', onde: 'docs/plans/spec.md:42 — P1-P5 examined: installed parsers cannot read this approved binary protocol.', justificativaEncontrada: true }] }) } });
  assertQualityReport(located.result, contract());
});
test('A3 approved dispensations and nontext limitations use explicit SPEC evidence', async () => {
  const quality = contract();
  quality.checks.find(c => c.id === 'Q-ERRORS').applicability = 'not-applicable';
  quality.checks.find(c => c.id === 'Q-ERRORS').reason = 'Only static labels change; no new failing operation exists in this scope.';
  assertQualityReport((await runHarness({ quality })).result, quality);
  for (const status of ['binary', 'deleted']) {
    const table = responses(quality);
    const { result } = await runHarness({ quality, overrides: {
      'validar:': opts => { const value = table['validar:'](opts); value.qualityInventory.files[0] = { path: 'src/a.js', lines: 0, bytes: status === 'deleted' ? 0 : 240, status }; return value; },
      'ponytail:': () => { const value = table['ponytail:'](); for (const item of value.qualityReview) item.evidence = [{ path: 'docs/plans/spec.md', line: 1, observation: status === 'deleted' ? 'The SPEC records deletion; inspected base behavior and remaining callers, with no textual worktree file to cite.' : 'The SPEC records binary classification; inspected format metadata and its consumer, without inventing source lines.' }]; return value; },
    } });
    assertQualityReport(result, quality);
  }
});
