import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { args, contract, executions, hashDeApoio, inventory, review, responses, root, runHarness, assertQualityReport } from './support/quality-fixtures.mjs';
const profiles = ['economico', 'balanceado', 'maximo'];
function blocked(result, status, phase, cause, detail) {
  assert.equal(result.status, status);
  assert.equal(result.fase, phase);
  if (cause) assert.equal(result.campo ?? result.motivo, cause);
  assert.match(String(result.detalhe), detail);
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
    blocked(result, 'bloqueado', 'Spec', null, /Contrato de qualidade ausente ou inválido/);
    assert.ok(!calls.some(c => c.label === 'tdd:portao'));
  }
});
// 3.0.4: evidência de execução incompleta passa primeiro por uma recoleta (sem resposta no agente falso); o run continua não verde pela segunda falha, agora `erro` nomeado.
test('A3 missing duplicate swapped failed and fabricated command evidence never closes green', async () => {
  const quality = contract(); const table = responses(quality);
  const mutations = [
    [value => { delete value.qualityExecutions; }, /ausente ou não é lista/],
    [value => { value.qualityExecutions = []; }, /sem execução/],
    [value => { value.qualityExecutions.push({ ...value.qualityExecutions[0] }); }, /execução repetida/],
    [value => { value.qualityExecutions[0].id = 'Q-NAMES'; }, /execução fora do contrato/],
    [value => { value.qualityExecutions[0].command = 'echo green'; }, /command difere/],
    [value => { value.qualityExecutions[0].paths = ['src/other.js']; }, /paths diferem/],
    [value => { value.qualityExecutions[0].exitCode = '0'; }, /exige exitCode inteiro/],
    [value => { value.qualityExecutions[0].output = ' '; }, /output não vazio/],
  ];
  for (const perfil of profiles) for (const [mutate, reason] of mutations) {
    const { result } = await runHarness({ quality, options: { perfil }, overrides: { 'validar:': opts => { const value = table['validar:'](opts); mutate(value); return value; } } });
    blocked(result, 'erro', 'Validar', 'qualityExecutions', reason);
  }
});
// 3.0.4: revisão inválida passa primeiro por uma recoleta no revisor (sem resposta no agente falso); o run continua não verde pela segunda falha, `erro` nomeado na fase Auditar.
test('A3 missing duplicate fabricated or unauthorized review evidence never closes green', async () => {
  const table = responses();
  const mutations = [
    [value => { delete value.qualityReview; }, /ausente ou não é lista/],
    [value => { value.qualityReview.pop(); }, /sem entrada/],
    [value => { value.qualityReview.push({ ...value.qualityReview[0] }); }, /ID repetido/],
    [value => { value.qualityReview[0].status = 'not-applicable'; }, /check required/],
    [value => { value.qualityReview[0].evidence = []; }, /evidence vazia/],
    [value => { value.qualityReview[0].evidence[0].path = 'src/not-inspected.js'; }, /não consta como texto/],
    [value => { value.qualityReview[0].evidence[0].line = 0; }, /line que não é inteiro/],
    [value => { value.qualityReview[0].evidence[0].line = 999; }, /linha 999/],
    [value => { value.qualityReview[0].evidence[0].observation = ''; }, /sem observation/],
    [value => { value.qualityReview[0].status = 'issue'; value.qualityReview[0].finding = {}; }, /finding inválido/],
  ];
  for (const perfil of profiles) for (const [mutate, reason] of mutations) {
    const { result } = await runHarness({ options: { perfil }, overrides: { 'ponytail:': () => { const value = table['ponytail:'](); mutate(value); return value; } } });
    blocked(result, 'erro', 'Auditar', 'qualityReview', reason);
  }
});
// 3.0.4: inventário não utilizável passa primeiro por uma recoleta (sem resposta no agente falso); o run continua não verde pela segunda falha, `erro` nomeado na fase Validar.
test('A3 incomplete inventory and invented textual evidence cannot approve quality', async () => {
  const table = responses();
  const cases = [
    [value => { delete value.qualityInventory; }, 'erro', 'Validar', 'qualityInventory', /ausentes do inventário/],
    [value => { value.qualityInventory.files = []; }, 'erro', 'Validar', 'qualityInventory', /ausentes do inventário/],
    [value => { value.qualityInventory.uninspected = ['src/new.js']; value.qualityInventory.untrackedHashes = { 'src/new.js': hashDeApoio('src/new.js') }; }, 'bloqueado', 'Validar', 'artefato-nao-rastreado', /src\/new.js/],
    [value => { value.qualityInventory.errors = ['permission denied']; }, 'erro', 'Validar', 'qualityInventory', /permission denied/],
    [value => { value.qualityInventory.files[0].status = 'binary'; value.qualityInventory.files[0].lines = 0; }, 'erro', 'Auditar', 'qualityReview', /não consta como texto/],
    [value => { Object.assign(value.qualityInventory.files[0], { status: 'deleted', lines: 0, bytes: 0 }); }, 'erro', 'Auditar', 'qualityReview', /não consta como texto/],
    [value => { value.qualityInventory.files[0].path = '../secret.js'; }, 'erro', 'Validar', 'qualityInventory', /mal formados/],
  ];
  for (const [mutate, ...expected] of cases) {
    const { result } = await runHarness({ overrides: { 'validar:': opts => { const value = table['validar:'](opts); mutate(value); return value; } } });
    blocked(result, ...expected);
  }
});
// O arquivo grande recebe uma correção. Se persistir, a SPEC precisa da decisão do dono.
test('A3 large cohesive files need an explicit decomposition decision rather than automatic rejection', async () => {
  const quality = contract(); const table = responses(quality);
  const large = opts => { const value = table['validar:'](opts); value.qualityInventory.files[0].lines = 401; value.qualityInventory.files[0].bytes = 9000; return value; };
  const missing = await runHarness({ quality, overrides: { 'validar:': large } });
  blocked(missing.result, 'bloqueado', 'Validar', 'decomposicao-pendente', /src\/a.js.*401/);
  assert.equal(missing.result.iteracao, 2);
  assert.match(missing.result.historico.at(-1).findings[0].resumo, /src\/a.js tem 401 linhas/);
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

test('A3 failed approved command returns its measured exit to correction', async () => {
  const table = responses();
  for (const perfil of profiles) {
    const { result, calls } = await runHarness({ options: { perfil }, overrides: {
      'validar:': opts => {
        const v = table['validar:'](opts);
        v.qualityExecutions[0].exitCode = 1;
        return v;
      },
    } });
    blocked(result, 'escalado', 'Loop', null, /iterações sem fechar/);
    assert.match(calls.filter(c => c.label === 'impl:U1')[1].prompt, /Q-TESTABILITY/);
    assert.equal(result.quality.iterations.at(-1).executions[0].exitCode, 1);
  }
});

test('R2 leva as perguntas ao revisor e o cenário confirmado à correção da unidade', async () => {
  const exemplos = [
    ['operação ainda usa o objeto conferido', 'o nome passou a identificar outra ficha'],
    ['erro de enumeração, lista vazia legítima e timeout', 'a listagem esgotou o prazo e o resumo informou zero'],
    ['recibo de sucesso confere o estado remoto atual', 'o recibo anterior ainda diz aceito'],
    ['quem é seu dono', 'outro grupo consegue ler a ficha'],
    ['parser e a ferramenta que consome o mesmo dado concordam', 'a ferramenta escolhe a última declaração do grupo'],
    ['campo inesperado pode levar conteúdo sensível', 'a anotação da ficha aparece no evento público'],
  ];
  for (const [pergunta, cenario] of exemplos) {
    const { result, calls } = await runHarness({ options: { perfil: 'balanceado' }, overrides: {
      'rev:': o => ({ findings: o.label === 'rev:seguranca-bordas:i1' ? [{
        arquivo: 'src/a.js', linha: 2, resumo: 'resultado incorreto', cenario, confianca: 'plausivel', severidade: 'bloqueante',
      }] : [] }),
      'confirmar:': () => ({ real: true, porque: cenario }),
    } });
    assert.equal(result.status, 'verde');
    assert.ok(calls.find(c => c.label === 'rev:seguranca-bordas:i1').prompt.split('\n')[0].includes(pergunta));
    assert.ok(calls.find(c => c.label === 'confirmar:i1').prompt.includes(cenario));
    const impl = calls.filter(c => c.label === 'impl:U1');
    assert.equal(impl.length, 2);
    assert.ok(impl[1].prompt.includes(cenario));
    assert.match(result.quality.limitations.join(' '), /passadas internas/);
  }
});

test('erro do agente falso reprova o replay mesmo quando o controlador trata a ausência', async () => {
  for (const erro of [new Error('resposta sintética inválida'), null, undefined]) {
    await assert.rejects(runHarness({ overrides: {
      'rev:': () => Promise.reject(erro),
    } }), new RegExp(`rev:corretude:i1.*${erro?.message ?? erro}`));
  }
});

test('contrato compacto reduz os pedidos sem perder uma regra, uma exceção ou o comando original', async () => {
  for (const quality of [contract(), contract(['base', 'typescript', 'backend', 'frontend'])]) {
    quality.checks[0].reason = 'Identificador visível em "API", sem abreviar.';
    quality.checks.find(c => c.id === 'Q-ERRORS').applicability = 'not-applicable';
    const { result, calls } = await runHarness({ quality, options: { perfil: 'maximo' } });
    assertQualityReport(result, quality);
    assert.deepEqual(result.quality.contract, quality);
    const pedidos = calls.filter(c => /^(impl|validar|ponytail|rev):/.test(c.label));
    assert.equal(pedidos.length, 6);
    for (const { prompt, label } of pedidos) {
      const texto = prompt.match(/Contrato de qualidade aprovado .*?: (\{.*\})\. Leia `\//)[1];
      assert.ok(Buffer.byteLength(texto) < Buffer.byteLength(JSON.stringify(quality)), label);
      const { checks, ...resto } = JSON.parse(texto);
      const reconstituido = checks.itens.map(c => ({ ...checks.comuns, ...c }));
      assert.deepEqual({ ...resto, checks: reconstituido }, quality, label);
    }
  }
});

// Com autonomia, a segunda rodada pede de novo a impressão que faltou (issue 297). Aqui ela vem, uma por rodada.
const impressaoDaRodada = opts => hashDeApoio('worktree', opts.label === 'validar:i1' ? 'a' : 'b');
test('autonomia: achado de qualidade com evidência em duas unidades chega às duas, mesmo se a falha está no segundo arquivo', async () => {
  const quality = contract();
  quality.checks.find(c => c.id === 'Q-NAMES').paths.push('src/b.js');
  const table = responses(quality);
  const unidades = [{ id: 'U1', arquivos: ['src/a.js'] }, { id: 'U2', arquivos: ['src/b.js'] }];
  const finding = { summary: 'Nome ambíguo no segundo arquivo', scenario: 'src/b.js expõe id_x ao consumidor que espera idCliente.' };
  const { result, calls } = await runHarness({ quality, options: { rodadasExtras: 1 }, overrides: {
    'spec:ids': () => ({ ...table['spec:ids'](), unidades }),
    'spec:validar': () => ({ ...table['spec:validar'](), unidades: unidades.map(u => ({ id: u.id, titulo: u.id, arquivos: u.arquivos[0], criterios: ['C1'] })) }),
    'impl:U2': () => ({ ...table['impl:'](), arquivosTocados: ['src/b.js'] }),
    'validar:': opts => {
      const value = table['validar:'](opts);
      value.qualityInventory.files.push({ path: 'src/b.js', lines: 8, bytes: 120, status: 'text' });
      value.impressaoWorktree = impressaoDaRodada(opts);
      return value;
    },
    'ponytail:': opts => {
      const audit = table['ponytail:'](opts);
      const check = audit.qualityReview.find(c => c.id === 'Q-NAMES');
      check.evidence.push({ path: 'src/b.js', line: 2, observation: 'Confira o identificador exportado para o consumidor.' });
      if (opts.label === 'ponytail:i1') Object.assign(check, { status: 'issue', finding });
      return audit;
    },
    'confirmar:': () => ({ real: true, bloqueante: true, porque: 'A leitura de idCliente devolve undefined.' }),
  } });
  assertQualityReport(result, quality);
  for (const { id } of unidades) {
    const pedidos = calls.filter(c => c.label === 'impl:' + id);
    assert.equal(pedidos.length, 2, id);
    assert.ok(pedidos[1].prompt.includes(finding.scenario), id);
  }
});

const provaDeDesuso = {
  privado: true, usosNaBase: 1, usosAtuais: 0, semUsoDinamico: true,
  busca: 'git grep -n --untracked normalizar encontrou só a declaração. Na base, src/a.js:9 também chamava.',
  dinamicos: 'Função local sem export, registro, reflexão nem efeitos de inicialização.',
};
const candidatoPoda = { arquivo: 'src/a.js', linha: 2, simbolo: 'normalizar', ...provaDeDesuso };
const poda = {
  antes: 'src/a.js:9 chamava normalizar no fluxo de entrada.',
  depois: 'O diff substituiu a chamada em src/a.js:9 pela validação compartilhada.',
  candidatos: [candidatoPoda],
};
const vereditoPoda = { ...provaDeDesuso, real: true, bloqueante: true, porque: 'Confirmei a perda do chamador no diff.' };
const reexame = { arquivo: 'src/a.js', simbolo: 'normalizar', removido: true, evidencia: 'git grep --untracked normalizar já não encontra o símbolo em src/a.js.' };
function ensaiarPoda(auditoria, veredito, { semTabela, removidas = 1, segunda = {} } = {}) {
  const table = responses();
  const unidades = [{ id: 'U1', arquivos: ['src/a.js'] }];
  const revisao = { ...poda, depois: reexame.evidencia, reexame: [reexame], candidatos: [], ...segunda };
  return runHarness({ options: { orcamentoChamadas: 80 }, overrides: {
    'spec:ids': () => ({ ...table['spec:ids'](), ...(semTabela ? {} : { unidades }) }),
    'validar:': opts => ({ ...table['validar:'](opts), impressaoWorktree: impressaoDaRodada(opts) }),
    'ponytail:': opts => ({ ...table['ponytail:'](opts), linhasRemovidasAcumuladas: removidas,
      poda: opts.label === 'ponytail:i1' ? auditoria : revisao }),
    'recoleta:poda:i1': () => ({ poda: auditoria }),
    'recoleta:poda:i2': () => ({ poda: revisao }),
    'confirmar:': () => veredito,
  } });
}

test('poda: último uso removido pela entrega exige confirmação e correção pela unidade antes de repetir todos os portões', async () => {
  const { result, calls } = await ensaiarPoda(poda, vereditoPoda);
  assert.equal(result.status, 'verde', JSON.stringify(result.detalhe));
  const pedidos = calls.filter(c => c.label === 'impl:U1');
  assert.equal(pedidos.length, 2);
  assert.match(pedidos[0].prompt, /evoluir .*existente/);
  assert.doesNotMatch(pedidos[0].prompt, /Para cada correção com sinal poda/);
  assert.match(pedidos[1].prompt, /Para cada correção com sinal poda/);
  const auditorias = calls.filter(c => c.label.startsWith('ponytail:'));
  assert.ok(!Object.hasOwn(auditorias[0].schema.properties.poda.properties, 'reexame'));
  assert.ok(Object.hasOwn(auditorias[1].schema.properties.poda.properties, 'reexame'));
  assert.match(pedidos[1].prompt, /normalizar/);
  assert.match(pedidos[1].prompt, /"sinal":"poda"/);
  const confirmacao = calls.find(c => c.label === 'confirmar:i1').prompt;
  assert.match(confirmacao, /somente leitura/i);
  assert.ok(confirmacao.includes(`SPEC ${args.specPath}`), confirmacao);
  assert.match(confirmacao, /inspecionar-git\.mjs' diff '\[/);
  assert.deepEqual(calls.slice(calls.indexOf(pedidos[1]) + 1).map(c => c.label), ['validar:i2', 'ponytail:i2', 'rev:corretude:i2']);
  assert.deepEqual(result.quality.iterations[0].poda, poda);
  assert.match(calls.find(c => c.label === 'ponytail:i2').prompt, /normalizar/);
  assert.deepEqual(result.quality.iterations[1].poda.reexame, [reexame]);
});

test('poda: citar o nome, trocar o arquivo, duplicar ou contradizer o reexame não salda o pedido', async () => {
  const presente = { ...reexame, removido: false, evidencia: 'normalizar continua em src/a.js:2.' };
  for (const segunda of [
    { depois: 'normalizar ainda existe.', reexame: undefined },
    { reexame: [{ ...reexame, arquivo: 'src/b.js' }] },
    { reexame: [{ ...reexame, simbolo: 'outra' }] },
    { reexame: [reexame, reexame] },
    { reexame: [{ ...reexame, evidencia: ' ' }] },
    { reexame: [{ ...reexame, removido: 'false' }] },
    { reexame: [presente] },
    { reexame: [presente], candidatos: [{ ...candidatoPoda, arquivo: 'src/b.js' }] },
    { reexame: [reexame], candidatos: [{ ...candidatoPoda, privado: false }] },
  ]) {
    const { result, calls } = await ensaiarPoda(poda, vereditoPoda, { segunda });
    assert.equal(result.status, 'erro', JSON.stringify(segunda));
    assert.equal(result.campo, 'poda');
    assert.equal(calls.filter(c => c.label === 'recoleta:poda:i2').length, 1);
  }
});

test('poda: reexame com uso possível no mesmo arquivo preserva o símbolo como pendência', async () => {
  const segunda = { depois: 'Registro possivelmente dinâmico em src/a.js:7.',
    reexame: [{ ...reexame, removido: false, evidencia: 'Declaração preservada em src/a.js:2.' }],
    candidatos: [{ ...candidatoPoda, semUsoDinamico: false, dinamicos: 'Registro por nome.' }] };
  const { result, calls } = await ensaiarPoda(poda, vereditoPoda, { segunda });
  assert.equal(result.status, 'verde');
  assert.equal(result.findingsNaoBloqueantes[0].arquivo, reexame.arquivo);
  assert.equal(result.findingsNaoBloqueantes[0].simbolo, reexame.simbolo);
  assert.equal(calls.filter(c => c.label.startsWith('confirmar:')).length, 1);
  assert.ok(calls.find(c => c.label === 'ponytail:i2').schema.properties.poda.properties.reexame);
});

test('poda: ambiguidade, dívida anterior, testes, API, uso dinâmico e ausência de dona ficam como pendência', async () => {
  for (const alteracao of [{ privado: false }, { usosNaBase: 0 }, { usosAtuais: 1 }, { semUsoDinamico: false },
    { dinamicos: ' ' }, { busca: '' }, { linha: 99 }, { arquivo: 'tests/a.test.js' }, { arquivo: 'src/fora.js' }, { semTabela: true }, { removidas: 0 }]) {
    const { semTabela, removidas, ...dados } = alteracao;
    const { result, calls } = await ensaiarPoda({ ...poda, candidatos: [{ ...candidatoPoda, ...dados }] }, undefined, { semTabela, removidas });
    assert.equal(result.status, 'verde', JSON.stringify(alteracao));
    assert.equal(result.findingsNaoBloqueantes[0].sinal, 'poda');
    assert.equal(calls.some(c => c.label.startsWith('confirmar:')), false);
    assert.equal(calls.filter(c => c.label.startsWith('impl:')).length, 1);
  }
});

test('poda: veredito genérico ou contraditório não autoriza remoção', async () => {
  for (const prova of [{}, { ...provaDeDesuso, usosAtuais: 1 }, { ...provaDeDesuso, semUsoDinamico: false }]) {
    const { result, calls } = await ensaiarPoda(poda, { real: true, bloqueante: true, porque: 'Vi o diff.', ...prova });
    assert.equal(result.status, 'verde');
    assert.equal(result.findingsNaoBloqueantes[0].sinal, 'poda');
    assert.equal(calls.filter(c => c.label.startsWith('impl:')).length, 1);
  }
});

test('poda: ausência de evidência após recoleta impede verde e execução anterior mantém o pedido original', async () => {
  for (const incompleta of [undefined, { ...poda, depois: '' }]) {
    const { result, calls } = await ensaiarPoda(incompleta);
    assert.equal(result.campo, 'poda');
    assert.equal(result.status, 'erro');
    assert.equal(calls.filter(c => c.label === 'recoleta:poda:i1').length, 1);
  }
  const { result, calls } = await runHarness();
  assert.equal(result.status, 'verde');
  const auditoria = calls.find(c => c.label === 'ponytail:i1');
  assert.ok(!Object.hasOwn(auditoria.schema.properties, 'poda'));
  assert.doesNotMatch(auditoria.prompt, /\bpoda\b/i);
});

test('297: dois símbolos sem uso em linhas próximas são achados diferentes entre rodadas', async () => {
  const table = responses();
  const outro = { ...candidatoPoda, simbolo: 'formatar', linha: 4 };
  const lente = { arquivo: 'src/a.js', linha: 1, resumo: 'soma errada', cenario: 'entrada vazia', severidade: 'bloqueante', confianca: 'confirmado' };
  for (const [terceiro, passa] of [[candidatoPoda, true], [outro, false]]) {
    const candidatos = { 1: [candidatoPoda], 2: [candidatoPoda], 3: [terceiro] };
    const daRodada = i => ({ ...poda, candidatos: candidatos[i] ?? [], ...(i > 1 ? { reexame: candidatos[i - 1].map(c => ({ ...reexame, simbolo: c.simbolo, removido: !(candidatos[i] ?? []).some(x => x.simbolo === c.simbolo) })) } : {}) });
    const rodada = opts => Number(opts.label.split(':i')[1]);
    const { result, calls } = await runHarness({ options: { orcamentoChamadas: 80 }, overrides: {
      'spec:ids': () => ({ ...table['spec:ids'](), unidades: [{ id: 'U1', arquivos: ['src/a.js'] }] }),
      'validar:': opts => ({ ...table['validar:'](opts), impressaoWorktree: hashDeApoio('worktree', 'abcdef'[rodada(opts)]) }),
      'ponytail:': opts => ({ ...table['ponytail:'](opts), linhasRemovidasAcumuladas: 1, poda: daRodada(rodada(opts)) }),
      'rev:': opts => ({ findings: rodada(opts) < 3 ? [lente] : [] }),
      'confirmar:': () => vereditoPoda,
      'estrategia:': () => ({ decisao: 'parar', causa: 'causa', dentroDaSpec: true, risco: 'risco', estrategia: 'estratégia', verificacao: 'verificação' }),
    } });
    assert.equal(result.status, passa ? 'verde' : 'escalado', terceiro.simbolo + ': ' + JSON.stringify(result.detalhe));
    assert.equal(calls.some(c => c.label === 'estrategia:i3'), !passa, terceiro.simbolo);
  }
});

// The agent runs in the user's project, where the plugin references do not exist: every one of them travels as the
// absolute path of a real file. A remapped role gets the contract as text, so its variable has to be resolved too.
test('every plugin reference in a request is the absolute path of an existing file, in both distributions', async () => {
  const quality = contract(['base', 'typescript', 'frontend', 'backend']), table = responses(quality);
  const roles = ['operario', 'arquiteto', 'revisor', 'mecanico'], projectFiles = [...inventory(quality).files.map(f => f.path), 'AGENTS.md', 'CLAUDE.md'];
  const nth = (calls, family) => calls.filter(c => c.label.startsWith(family)).length;
  const finding = { arquivo: 'src/a.js', linha: 2, resumo: 'missing zero', cenario: 'empty input', severidade: 'bloqueante', confianca: 'plausivel' };
  for (const home of ['plugins/odin', 'codex/plugins/odin/shared']) {
    const plugin = join(root, home), scriptsDir = join(plugin, 'skills/dev-loop/scripts');
    const contratosPapeis = Object.fromEntries(roles.map(r => [r, readFileSync(join(plugin, 'agents', `${r}.md`), 'utf8')]));
    for (const remap of [{}, { papeis: Object.fromEntries(roles.map(r => [r, `own-${r}`])), contratosPapeis }]) {
      const { calls } = await runHarness({ quality, options: { perfil: 'maximo', scriptsDir, ...remap }, overrides: {
        'impl:': (o, calls) => nth(calls, 'impl:') === 1 ? { status: 'bloqueada', resumo: 'doubt', consulta: { decisaoNecessaria: 'which rule?' } } : table['impl:'](o),
        'ponytail:': (o, calls) => ({ ...table['ponytail:'](o), ...(nth(calls, 'ponytail:') === 1 ? { qualityReview: [] } : {}) }),
        'recoleta:quality-review:i1': () => ({ qualityReview: review(quality) }),
        'rev:': (_o, calls) => ({ findings: nth(calls, 'rev:') === 1 ? [finding] : [] }),
        'confirmar:': () => ({ real: true, bloqueante: true, porque: 'reproduced' }),
      } });
      const seen = [];
      for (const { label, prompt } of calls) {
        assert.ok(!prompt.includes('${CLAUDE_PLUGIN_ROOT}'), `${label}: the variable only expands in the plugin's own agent`);
        const cited = prompt.replaceAll(plugin, '<plugin>').match(/[^\s`'"()[\],;]+\.md\b/g)?.filter(p => !projectFiles.includes(p)) ?? [];
        for (const path of cited) assert.ok(path.startsWith('<plugin>/') && existsSync(path.replace('<plugin>', plugin)), `${label}: ${path}`);
        seen.push(...cited.map(p => `${label.split(':')[0]} ${p.split('/').at(-1)}`));
      }
      // Who reads what: without this list a request that stopped citing its reference would pass.
      const profile = ['quality-typescript.md', 'quality-frontend.md', 'quality-backend.md'], audit = ['quality-contract.md', 'autoria-de-codigo.md', ...profile];
      for (const [family, files] of [['impl', ['autoria-de-codigo.md', ...profile]], ['validar', ['quality-contract.md', ...profile]],
        ['ponytail', [...audit, 'escada-ponytail.md']], ['recoleta', audit], ['rev', audit]]) {
        for (const file of files) assert.ok(seen.includes(`${family} ${file}`), `${family} lost ${file}`);
      }
      assert.ok(!seen.includes('impl quality-contract.md'), 'the worker does not open the whole contract');
      for (const family of ['consulta', 'confirmar']) assert.ok(calls.some(c => c.label.startsWith(`${family}:`)), `${family} was not exercised`);
    }
  }
});
