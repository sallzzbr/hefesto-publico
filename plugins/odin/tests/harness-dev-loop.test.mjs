// Teste COMPORTAMENTAL do harness do dev-loop — o script roda de verdade, com agentes falsos.
//
// Por que este arquivo existe: até 2026-09-02 os "invariantes em código" do `loop.mjs` (portão
// TDD, teto de iterações, P10 barrada em código, fail-closed em auditoria/lente nulas) nunca
// tinham sido vistos rodando por teste nenhum. O que havia era grep de marcador no texto do
// script e um `node --check` de sintaxe — travam DECLARAÇÃO, não efeito. A auditoria adversarial
// de 2026-09-01 apontou isso como o mesmo defeito que o cerco combate: prosa afirmando
// enforcement. Aqui o efeito é medido: cada desfecho (erro/bloqueado/escalado/verde) sai de uma
// execução real do corpo do script.
//
// Como: o corpo do script (sem o `export const meta`) é embrulhado num AsyncFunction com os
// globals que o Workflow injeta — `args`, `agent`, `parallel`, `phase`, `log` — e `agent` é um
// respondedor por `label`. O `parallel` imita o do runtime: thunk que lança vira null.
//
// O que NÃO garante: que a tool Workflow injete exatamente esses globals com essa semântica.
// Isso é contrato do runtime; aqui se testa a lógica do script sob esse contrato.

import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync, realpathSync, mkdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { agenteDoReplay, chaveDaResposta, completarHashesDeApoio, hashDeApoio, pathsDoComandoDeHashes } from './support/quality-fixtures.mjs';
import {
  TESTE, HASH_A, HASH_B, IMP_C, IMP_D, repro, controle, idsDoSchema,
  execucao, ALTERACOES, LEGACY_QUALITY, LEGACY_INVENTORY, LEGACY_REVIEW, ID_EVIDENCIA, reciboSimulado, inventarioDoPedido, DEFAULTS,
} from './support/fixtures-harness.mjs';

import { estimar, revisaoHarness } from '../skills/dev-loop/scripts/preflight-loop.mjs';
import { candidatosDoModulo, candidatosPython, compactar, conferirAliasesNaBase } from '../skills/dev-loop/scripts/modulo-ausente.mjs';

const HARNESS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'dev-loop', 'harness', 'loop.mjs');
const FONTE = readFileSync(HARNESS, 'utf8');
import { specification } from './support/quality-fixtures.mjs';
import { acrescimosDoPedido, argsComOrigemFixture, completarAcrescimos, itemDeAcrescimo, preflightDaFixture, SHA_ORIGEM_FIXTURE } from './support/fixtures-harness.mjs';
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function corpoDoScript(src) {
  const linhas = src.split('\n');
  const fimMeta = linhas.findIndex((l) => l === '}');
  assert.ok(fimMeta > 0, 'o script começa com `export const meta = {` fechado por uma linha `}`');
  return linhas.slice(fimMeta + 1).join('\n');
}

// Respostas default: um run que fecha verde na primeira iteração. Cada teste sobrescreve só o
// label que quer quebrar.
function responder(label, overrides) {
  const tabela = { ...DEFAULTS, ...overrides };
  const chave = chaveDaResposta(label, tabela, overrides);
  if (typeof tabela[chave] !== 'function') return null;
  // Legacy cases exercise unrelated guards; only their fixture gains complete quality evidence.
  return (...parameters) => {
    const value = tabela[chave](...parameters);
    if (!value || typeof value !== 'object') return value;
    if (label === 'spec:ids') return { quality: structuredClone(LEGACY_QUALITY), ...value };
    if (label.startsWith('validar:')) return { qualityExecutions: [], qualityInventory: structuredClone(LEGACY_INVENTORY), ...value };
    if (label.startsWith('ponytail:')) return { qualityReview: structuredClone(LEGACY_REVIEW), ...value };
    return value;
  };
}

// Inventário que o teste entrega como o script real o devolveria: o agente falso não o reescreve.
const INVENTARIO_LITERAL = new WeakSet();
const inventarioLiteral = inv => { INVENTARIO_LITERAL.add(inv); return inv; };
// Mapa de hashes que o teste entrega como está (3.0.3): o agente falso não lhe acrescenta o hash do
// apoio. Sem a marca, o mapa recebe o apoio que o comando pediu (ver `completarHashesDeApoio`).
const HASHES_LITERAIS = new WeakSet();
const hashesLiterais = mapa => { HASHES_LITERAIS.add(mapa); return mapa; };

async function rodar({ args, overrides = {}, atraso = 0, semResposta = [], origemDaFixture = true }) {
  const chamadas = [];
  const inesperadas = [];
  const logs = [];
  let ativos = 0;
  let maxAtivos = 0;
  const qualityPaths = new Set(['src/a.js']);
  const apoioDoRun = new Set();
  const addQualityPath = path => {
    if (typeof path !== 'string') return null;
    const rootPrefix = `${args?.workspaceRoot || ''}/`;
    const relativePath = (path.startsWith(rootPrefix) ? path.slice(rootPrefix.length) : path).replace(/^\.\//, '');
    if (relativePath && !relativePath.startsWith('/') && !relativePath.split('/').includes('..')) {
      const canonico = relativePath.split('/').filter(part => part && part !== '.').join('/');
      qualityPaths.add(canonico);
      return canonico;
    }
    return null;
  };
  addQualityPath(args?.specPath);
  const agent = agenteDoReplay(async (prompt, opts) => {
    chamadas.push({ label: opts.label, opts, prompt });
    const fn = responder(opts.label, overrides);
    if (!fn) {
      if (!semResposta.includes(opts.label)) inesperadas.push(opts.label);
      return null;
    }
    ativos++; maxAtivos = Math.max(maxAtivos, ativos);
    if (atraso) await new Promise((r) => setTimeout(r, atraso));
    ativos--;
    let response = fn(opts, chamadas, prompt);
    if (opts.label === 'spec:ids') response = preflightDaFixture(response, prompt);
    if (opts.label === 'spec:ids' && response && !response.idEvidencia) response.idEvidencia = DEFAULTS['spec:ids']().idEvidencia;
    if (opts.label === 'tdd:portao') {
      for (const item of response?.testes || []) addQualityPath(item.path);
      for (const path of response?.apoio || []) { const canonico = addQualityPath(path); if (canonico) apoioDoRun.add(canonico); }
    }
    if (response && !HASHES_LITERAIS.has(response.hashesDosTestes)) completarHashesDeApoio(prompt, response, apoioDoRun);
    completarAcrescimos(opts.label, prompt, response);
    if (opts.label.startsWith('impl:') && response?.arquivosTocados) {
      for (const path of response.arquivosTocados) addQualityPath(path);
    }
    if (opts.label.startsWith('validar:') && response?.qualityInventory && !INVENTARIO_LITERAL.has(response.qualityInventory)) {
      response.qualityInventory = { ...response.qualityInventory, files: [...qualityPaths].map(path => ({ path, lines: 12, bytes: 240, status: 'text' })) };
    }
    return response;
  }, inesperadas);
  const parallel = async (thunks) => Promise.all(thunks.map((t) => Promise.resolve().then(t).catch(() => null)));
  const fn = new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', corpoDoScript(FONTE));
  const resultado = await fn(origemDaFixture ? argsComOrigemFixture(args) : args, agent, parallel, () => {}, (m) => logs.push(m));
  assert.deepEqual(inesperadas, [], 'chamadas sem resposta declarada');
  const { agentes, duracaoMs } = resultado.numeros;
  assert.equal(Object.values(agentes.porChamada).reduce((a, n) => a + n, 0), chamadas.length);
  assert.equal(agentes.chamadas, chamadas.length);
  assert.equal(Object.values(agentes.porFase).reduce((a, n) => a + n, 0), chamadas.length);
  assert.equal(Object.values(agentes.porPapel).reduce((a, n) => a + n, 0), chamadas.length);
  assert.equal(agentes.agentesDistintos, null);
  assert.ok(Number.isFinite(duracaoMs) && duracaoMs >= 0);
  return { resultado, chamadas, maxAtivos, logs };
}

const ARGS = { workspaceRoot: '/workspace', scriptsDir: '/plugin/scripts', specPath: 'docs/plans/spec.md', branch: 'feat/x', perfil: 'economico', validacoes: ['npm test'], hoje: '2026-09-02' };
const FALHA_FUNCIONAL = { comando: 'npm test', resumo: 'soma errada em 2 + 2', natureza: 'funcional', evidencia: 'AssertionError: 3 !== 4' };
// baseRef dos casos com base: o SHA completo do commit, a única forma aceita desde a decisão 24 do
// dono (2026-11-03). É também o sha para o qual a base resolve numa execução real:
// `copia-base.mjs criar` e `inspecionar-git.mjs alteracoes` devolvem esse mesmo `sha`.
const SHA_BASE = `abc1234${'f'.repeat(33)}`;
const label = (c) => c.label;

test('args que não são objeto JSON válido morrem baratos, antes de qualquer agente', async () => {
  const { resultado, chamadas } = await rodar({ args: '{nao é json' });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Args');
  assert.equal(chamadas.length, 0);
});

test('spec com formato que impede o loop bloqueia na fase Spec', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'spec:validar': () => ({ ok: false, motivo: 'critério sem teste', criterios: [], unidades: [], pendenciasBloqueadoras: [] }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Spec');
  assert.match(resultado.detalhe, /critério sem teste/);
});

test('spec funcional vazia bloqueia antes do TDD e da implementação', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'spec:validar': () => ({ ok: true, criterios: [], unidades: [], pendenciasBloqueadoras: [], validacoesDaSpec: ['npm test'] }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Spec');
  assert.ok(!chamadas.some((c) => c.label === 'tdd:portao'));
});

test('ids de critério repetidos não deixam um teste provar dois critérios', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'spec:validar': () => ({
      ok: true, pendenciasBloqueadoras: [], validacoesDaSpec: ['npm test'],
      criterios: [{ id: 'C1', texto: 'faz X' }, { id: 'C1', texto: 'faz Y' }],
      unidades: [{ id: 'U1', titulo: 'unidade 1', arquivos: 'src/a.js', criterios: ['C1'] }],
    }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Spec');
  assert.match(resultado.detalhe, /C1/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:portao'));
});

test('critério manual não isenta critério funcional com o mesmo id', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'spec:validar': () => ({
      ok: true, pendenciasBloqueadoras: [], validacoesDaSpec: ['npm test'],
      criterios: [{ id: 'C1', texto: 'visual', verificacaoComplementar: 'revisar tela' }, { id: 'C1', texto: 'salva dados' }],
      unidades: [{ id: 'U1', titulo: 'unidade 1', arquivos: 'src/a.js', criterios: ['C1'] }],
    }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Spec');
});

test('ids de unidade repetidos bloqueiam antes de gerar labels de implementação', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'spec:validar': () => ({
      ...DEFAULTS['spec:validar'](),
      unidades: [
        { id: 'U1', titulo: 'primeira', arquivos: 'src/a.js', criterios: ['C1'] },
        { id: 'U1', titulo: 'segunda', arquivos: 'src/b.js', criterios: ['C1'] },
      ],
    }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Spec');
  assert.match(resultado.detalhe, /U1/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:portao'));
});

test('unidade referindo critério inexistente bloqueia antes do TDD', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'unidade 1', arquivos: 'src/a.js', criterios: ['C404'] }] }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Spec');
  assert.match(resultado.detalhe, /C404/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:portao'));
});

test('critério funcional sem teste não usa validação genérica como prova', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [] }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
  assert.match(resultado.detalhe, /C1/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

for (const path of ['', '/tmp/a.test.js', '../a.test.js', 'https://example.com/a.test.js']) {
  test(`referência de teste inválida bloqueia antes da implementação: ${path || '(vazia)'}`, async () => {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1', path)] }),
    } });
    assert.equal(resultado.status, 'bloqueado');
    assert.equal(resultado.fase, 'TDD');
    assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
  });
}

test('operário que não confirma o vermelho bloqueia o TDD', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [], problemas: ['teste nasceu verde'] }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
});

test('vermelho auto-declarado não basta: o mecânico roda os testes e um exit 0 bloqueia o TDD', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': (o) => ({ execucoes: idsDoSchema(o).map((t) => execucao(t, true)), hashesDosTestes: { [TESTE]: HASH_A } }) } });
  assert.ok(chamadas.some((c) => c.label === 'tdd:vermelho'), 'o harness despacha uma execução independente dos testes da SPEC');
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
  assert.match(resultado.detalhe, /passaram/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')), 'nada implementa com o vermelho não confirmado');
});

test('erro de sintaxe/import/infra no vermelho independente bloqueia como evidência inválida, antes da implementação', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'tdd:vermelho': (o) => ({ execucoes: idsDoSchema(o).map((t) => execucao(t, false, 'infra')), hashesDosTestes: { [TESTE]: HASH_A } }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
  assert.equal(resultado.motivo, 'evidencia-invalida');
  assert.match(resultado.detalhe, /Cannot find module/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('verificação manual explícita não vira alegação de critério verificado', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'spec:ids': () => ({ok:true,ids:['C1','C2'],erros:[],verificacoesComplementares:{C2:'inspecionar a tela no Claude'},tipos:{C1:'reproducao',C2:'reproducao'}}),
    'spec:validar': () => ({
      ok: true, pendenciasBloqueadoras: [], validacoesDaSpec: ['npm test'],
      criterios: [{ id: 'C1', texto: 'faz X' }, { id: 'C2', texto: 'aparência aprovada', verificacaoComplementar: 'inspecionar a tela no Claude' }],
      unidades: [{ id: 'U1', titulo: 'unidade 1', arquivos: 'src/a.js', criterios: ['C1', 'C2'] }],
    }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'VerificacaoManual');
  assert.deepEqual(resultado.verificacoesManuaisPendentes, [{ criterio: 'C2', verificacao: 'inspecionar a tela no Claude' }]);
});

test('teste da SPEC alterado durante a implementação é bloqueante automático, sem confirmação', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_B } }) } });
  assert.equal(resultado.status, 'escalado');
  const findings = resultado.historico.flatMap((h) => h.findings);
  assert.ok(findings.some((f) => /alterad/i.test(f.resumo) && f.arquivo.includes(TESTE)), `esperava finding de teste alterado, veio ${JSON.stringify(findings)}`);
  assert.ok(!chamadas.some((c) => c.label.startsWith('confirmar:')), 'bloqueante automático não passa pelo confirmador');
  assert.ok(!chamadas.some((c) => c.label.startsWith('hashes:')), 'evidência que confere e diverge da base não ganha recoleta: é mudança de conteúdo');
});

test('auditoria ponytail que não retorna aborta o run em vez de virar "nada encontrado"', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'ponytail:': () => null } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Auditar');
  assert.match(resultado.acao, /resumeFromRunId/);
});

test('dependência nova sem justificativa no diff (P10) não fecha verde e escala no teto', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ dependenciasNovas: [{ nome: 'left-pad', justificativaEncontrada: false, onde: 'package.json' }], duplicacoes: [], abstracoesUsoUnico: [], forasDeEscopo: [], linhasAdicionadasAcumuladas: 5 }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.historico.length, 3, 'o loop insiste até o teto de 3 iterações');
  assert.equal(resultado.ponytail.dependencias[0].decisao, 'barrada');
  assert.ok(!chamadas.some((c) => c.label.startsWith('confirmar:')), 'P10 é decidida em código, não pelo confirmador');
});

test('caminho verde: uma iteração, relatório com modelo pedido por step e testes intactos', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 1);
  assert.deepEqual(resultado.tdd.paths, [TESTE]);
  const rotulos = chamadas.map(label);
  for (const esperado of ['spec:validar', 'tdd:portao', 'tdd:vermelho', 'impl:U1', 'validar:i1', 'ponytail:i1', 'rev:corretude:i1']) {
    assert.ok(rotulos.includes(esperado), `faltou a chamada ${esperado} em ${rotulos.join(', ')}`);
  }
  assert.equal(resultado.modelos.porStep.validar.modelo, 'haiku');
  assert.equal(resultado.modelos.porStep.consulta.modelo, 'fable', 'step que não rodou reporta o modelo configurado');
  assert.match(resultado.modelos.nota, /pedido ao runtime/, 'o modelo registrado é o pedido, não o observado');
});

test('relatório não atribui effort a step que o harness despachou sem effort', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, tiering: { efforts: { tdd: 'high' } } } });
  const { porStep } = resultado.modelos;
  assert.equal(chamadaUnica(chamadas, 'impl:U1').opts.effort, undefined);
  assert.equal(porStep.impl.effort, 'não definido pelo harness (o runtime decide)');
  assert.equal(chamadaUnica(chamadas, 'tdd:portao').opts.effort, 'high');
  assert.equal(porStep.tdd.effort, 'high');
});

test('o perfil escolhe o modelo do mecânico e aceita um override explícito de validar', async () => {
  const casos = [
    ['econômico', undefined, 'haiku'],
    ['Balanceado', undefined, 'sonnet'],
    ['Máximo', undefined, 'sonnet'],
    ['economico', 'sonnet', 'sonnet'],
    ['maximo', 'haiku', 'haiku'],
  ];
  for (const [perfil, modelo, esperado] of casos) {
    const tiering = modelo ? { modelos: { validar: modelo } } : undefined;
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil, tiering } });
    assert.equal(resultado.status, 'verde', perfil);
    assert.equal(resultado.modelos.porStep.validar.modelo, esperado, perfil);
    for (const label of ['spec:inventario', 'tdd:vermelho', 'tdd:inventario', 'validar:i1']) {
      const { opts } = chamadaUnica(chamadas, label);
      assert.equal(opts.agentType, 'odin:mecanico', label);
      assert.equal(opts.model, esperado === 'sonnet' ? 'sonnet' : undefined, label);
      assert.equal(opts.effort, 'low', label);
    }
  }
});

test('consulta promovida a fable que não retorna cai pro opus, desliga a promoção e o relatório registra a execução real', async () => {
  let vezes = 0;
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'impl:': (opts) => (vezes++ === 0
      ? { status: 'bloqueada', resumo: 'decisão', escada: [], consulta: { contexto: 'c', decisaoNecessaria: 'd', opcoes: ['a', 'b'] } }
      : { status: 'concluida', resumo: 'ok', escada: [{ item: 'fn', degrau: 7, porque: 'x' }], arquivosTocados: ['src/a.js'] }),
    'consulta:': (opts) => (opts.model === 'fable' ? null : { decisao: 'use A', porque: 'p' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.fallbacks.length, 1);
  assert.equal(resultado.fallbacks[0].de, 'fable');
  assert.match(resultado.modelos.porStep.consulta.modelo, /^opus/);
});

test('perfil balanceado despacha operários em paralelo com teto de concorrência', async () => {
  const unidades = Array.from({ length: 6 }, (_, i) => ({ id: `U${i + 1}`, titulo: `u${i + 1}`, arquivos: `src/${i}.js`, criterios: ['C1'] }));
  const { resultado, maxAtivos } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, atraso: 5, overrides: {
    'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.ok(maxAtivos > 1, 'balanceado é paralelo de verdade');
  assert.ok(maxAtivos <= 4, `teto de concorrência: ${maxAtivos} agentes simultâneos`);
});

for (const chave of ['/workspace/tests/a.test.js', './tests/a.test.js:8', '/workspace/tests/a.test.js:8-10 ("caso")']) {
  test(`hash intacto aceita referência equivalente: ${chave}`, async () => {
    const { resultado } = await rodar({ args: ARGS, overrides: {
      'tdd:vermelho': (o) => ({...DEFAULTS['tdd:vermelho'](o), hashesDosTestes:{[chave]:HASH_A}}),
    }});
    assert.equal(resultado.status,'verde',JSON.stringify(resultado));
  });
}
test('dois hashes conflitantes para o mesmo arquivo reprovam como erro de evidência', async () => {
 const {resultado}=await rodar({ semResposta: ['tdd:hashes'],args:ARGS,overrides:{'tdd:vermelho':(o)=>({...DEFAULTS['tdd:vermelho'](o),hashesDosTestes:{[TESTE]:HASH_A,['/workspace/'+TESTE]:HASH_B}})}});
 assert.equal(resultado.status,'erro'); assert.equal(resultado.fase,'TDD');
});
test('arquivo externo com mesmo sufixo não equivale ao teste do workspace', async () => {
 const {resultado}=await rodar({ semResposta: ['hashes:i1'],args:ARGS,overrides:{'validar:':(o)=>({...DEFAULTS['validar:'](o),hashesDosTestes:{['/outro/'+TESTE]:HASH_A}})}});
 assert.notEqual(resultado.status,'verde');
});

test('SPEC original duplicada bloqueia antes do agente que poderia reinterpretá-la',async()=>{
 const {resultado,chamadas}=await rodar({args:ARGS,overrides:{'spec:ids':()=>({ok:false,ids:['C1','C1'],erros:['ID repetido: C1']})}});
 assert.equal(resultado.status,'bloqueado');assert.equal(resultado.fase,'Spec');
 assert.ok(!chamadas.some(c=>c.label==='spec:validar'));
});
test('agente que troca identidade de critério original bloqueia antes do TDD',async()=>{
 const {resultado}=await rodar({args:ARGS,overrides:{'spec:ids':()=>({ok:true,ids:['A1'],erros:[],verificacoesComplementares:{},tipos:{A1:'reproducao'}})}});
 assert.equal(resultado.status,'bloqueado');assert.equal(resultado.fase,'Spec');
});

test('argumentos de caminho malformados retornam erro antes de chamar agentes', async () => {
  for (const campo of ['workspaceRoot', 'scriptsDir', 'specPath']) {
    for (const valor of [42, {}, '   ']) {
      const { resultado, chamadas } = await rodar({ args: { ...ARGS, [campo]: valor } });
      assert.equal(resultado.status, 'erro');
      assert.equal(resultado.fase, 'Args');
      assert.equal(chamadas.length, 0);
    }
  }
});

test('agente não inventa nem remove verificação manual da tabela original',async()=>{
 for(const manual of [false,true]){
  const {resultado}=await rodar({args:ARGS,overrides:{
   'spec:ids':()=>({ok:true,ids:['C1'],erros:[],verificacoesComplementares:manual?{C1:'revisar contraste'}:{},tipos:{C1:'reproducao'}}),
   'spec:validar':()=>({...DEFAULTS['spec:validar'](),criterios:[{id:'C1',texto:'faz X',verificacaoComplementar:manual?'':'soma.test.js a escrever'}]}),
  }});
  assert.equal(resultado.status,manual?'bloqueado':'verde',JSON.stringify(resultado));
  if(manual) assert.equal(resultado.fase,'VerificacaoManual');
 }
});

test('ID constructor não herda uma verificação manual do protótipo',async()=>{
 const {resultado}=await rodar({args:ARGS,overrides:{
  'spec:ids':()=>({ok:true,ids:['constructor'],erros:[],verificacoesComplementares:{},tipos:{constructor:'reproducao'}}),
  'spec:validar':()=>({...DEFAULTS['spec:validar'](),criterios:[{id:'constructor',texto:'faz X'}],unidades:[{id:'U1',titulo:'unidade',arquivos:'src/a.js',criterios:['constructor']}]}),
  'tdd:portao':()=>({vermelhoConfirmado:true,testes:[repro('constructor', TESTE, 'C1')]}),
 }});
 assert.equal(resultado.status,'verde',JSON.stringify(resultado));
});

for (const path of ['tests/./a.test.js', 'tests//a.test.js']) {
  test(`path do TDD usa a mesma identidade do helper: ${path}`, async () => {
    const { resultado } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1', path)] }),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  });
}

test('comandos transportados executam os helpers reais com espaços e aspas no caminho', async t => {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), "odin comando ' ")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const specPath = "spec ' teste.md";
  // 'á' (unidade UTF-16 < 256) e '✓' (> 255) exercitam os dois ramos da conferência: o script
  // real e o controlador têm cada um a sua cópia do CRC, e é aqui que os dois precisam concordar.
  const path = "teste ' somá ✓.js";
  writeFileSync(resolve(root, specPath), '# SPEC\n## Critérios de aceite\n| # | Critério | Teste |\n|---|---|---|\n| C1 | soma | teste |\n' + '\n## Contrato de qualidade\n```json\n' + JSON.stringify(LEGACY_QUALITY) + '\n```\n');
  writeFileSync(resolve(root, path), 'abc');
  execFileSync('git', ['init', '-q'], { cwd: root });
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src/a.js'), 'export const a = 1;');
  execFileSync('git', ['add', '--', specPath, 'src/a.js'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'base'], { cwd: root });
  let comandos = 0;
  function executar(prompt, script = '') {
    const command = [...prompt.matchAll(/```bash\s*\n([\s\S]*?)```/g)].map(m => m[1].trim()).find(c => c.includes(script));
    assert.ok(command, 'o prompt fornece o comando isolado da pontuação da prosa');
    const r = spawnSync('/bin/sh', ['-c', command], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    comandos++;
    return JSON.parse(r.stdout);
  }
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const { resultado } = await rodar({ args: { ...ARGS, workspaceRoot: root, scriptsDir: resolve(dirname(HARNESS), '../scripts'), specPath,
    branch: git('branch', '--show-current'), origemBase: { avulsa: git('rev-parse', 'HEAD') } }, overrides: {
    'spec:ids': (_opts, _chamadas, prompt) => executar(prompt),
    'spec:inventario': (_opts, _chamadas, prompt) => ({ qualityInventory: executar(prompt) }),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', path), comando: `node --test "${path}"` }] }),
    // 4.0.9: a medida de acréscimos também roda o script real, com a mesma conferência dos dois lados.
    'tdd:vermelho': (o, _chamadas, prompt) => ({ execucoes: idsDoSchema(o).map((t) => execucao(t, false)), hashesDosTestes: executar(prompt), acrescimos: executar(prompt, 'acrescimos') }),
    'validar:': (o, _chamadas, prompt) => ({ verde: true, falhas: [], execucoes: idsDoSchema(o).map((t) => execucao(t, true)), hashesDosTestes: executar(prompt) }),
  } });
  assert.equal(comandos, 5);
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(resultado.tdd.arquivosDaBaseComCasosNovos, [], 'o teste não existe na base');
});

// OM-01: o cache reaproveita o veredito, não apaga bloqueante ainda observado.
for (const [tipo, sinal] of [
  ['duplicacoes', { arquivo: 'src/a.js', linha: 12, oQue: 'calculo', ondeJaExiste: 'src/base.js' }],
  ['abstracoesUsoUnico', { arquivo: 'src/a.js', linha: 12, oQue: 'Wrapper', unicoChamador: 'src/cliente.js' }],
]) {
  test(`OM-01: ${tipo} confirmada e persistente continua bloqueante até o teto`, async () => {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), [tipo]: [sinal] }),
      'confirmar:': () => ({ real: true, bloqueante: true, porque: 'cenário reproduzido' }),
    } });
    assert.equal(resultado.status, 'escalado');
    assert.equal(resultado.fase, 'Loop');
    assert.equal(resultado.historico.length, 3);
    assert.ok(resultado.historico.every(h => h.findings.some(f => f.origem === 'auditoria-ponytail')));
    assert.equal(chamadas.filter(c => c.label.startsWith('confirmar:')).length, 1);
  });

  test(`OM-01: ${tipo} confirmada deixa de bloquear quando desaparece da auditoria`, async () => {
    let vez = 0;
    const { resultado } = await rodar({ args: ARGS, overrides: {
      'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), [tipo]: vez++ === 0 ? [sinal] : [] }),
      'confirmar:': () => ({ real: true, bloqueante: true, porque: 'cenário reproduzido' }),
    } });
    assert.equal(resultado.status, 'verde');
    assert.equal(resultado.iteracoes, 2);
  });

  test(`OM-01: ${tipo} refutada reaproveita o veredito na mesma evidência`, async () => {
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), [tipo]: [sinal] }),
      'validar:': () => ({ ...DEFAULTS['validar:'](), falhas: vez === 0 ? [FALHA_FUNCIONAL] : [], verde: vez++ > 0 }),
    } });
    assert.equal(resultado.status, 'verde');
    assert.equal(resultado.iteracoes, 2);
    assert.equal(chamadas.filter(c => c.label.startsWith('confirmar:')).length, 1);
  });
}

test('OM-01: cenário de abstração alterado exige novo veredito', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [{ arquivo: 'src/a.js', oQue: 'Wrapper', unicoChamador: vez++ === 0 ? 'src/antigo.js' : 'src/novo.js' }] }),
    'validar:': () => ({ ...DEFAULTS['validar:'](), falhas: vez === 0 ? [FALHA_FUNCIONAL] : [], verde: vez > 0 }),
    'confirmar:': (opts, chamadas) => ({ real: chamadas.filter(c => c.label.startsWith('confirmar:')).length > 1, bloqueante: true, porque: 'cenário mudou' }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(chamadas.filter(c => c.label.startsWith('confirmar:')).length, 2);
});

// OM-07: executar a receita emitida contra Git real, sem simular o índice.
// O executor abaixo é uma fixture técnica; não mede obediência de modelo.
test('OM-07: revisão inclui arquivo novo relatado sem encenar notas ou alterar índice', async () => {
  const dir = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-review-index-')));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8', timeout: 10000 });
    assert.equal(r.status, 0, r.stderr); return r.stdout;
  };
  try {
    git('init', '-q'); mkdirSync(resolve(dir, 'src')); mkdirSync(resolve(dir, 'docs'));
    writeFileSync(resolve(dir, 'src/a.js'), 'export const a = 1;\n');
    git('add', '--', 'src/a.js');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'baseline fixture');
    writeFileSync(resolve(dir, 'src/a.js'), 'export const a = 2;\n');
    writeFileSync(resolve(dir, 'src/new.js'), 'export const novoAutorizado = 3;\n');
    writeFileSync(resolve(dir, 'docs/pendencias.md'), 'NOTA_LOCAL_FORA_DO_ESCOPO\n');
    const before = readFileSync(resolve(dir, '.git/index'));
    let observed = '';
    const { resultado } = await rodar({ args: { ...ARGS, workspaceRoot: dir, scriptsDir: resolve(HARNESS, '../../scripts'), origemBase: { avulsa: git('rev-parse', 'HEAD').trim() } }, overrides: {
      'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: ['src/a.js', 'src/new.js'] }),
      'ponytail:': (opts, calls, prompt) => {
        // Receita antiga: duas chamadas literais que causavam o vazamento.
        // Receita corrigida: único bloco sh, produzido pelo harness com argumentos concretos.
        const block = prompt.match(/```sh\n([\s\S]*?)\n```/);
        const commands = block ? block[1] : [...prompt.matchAll(/`([^`]+)`/g)].slice(0, 2).map(x => x[1]).join('\n');
        const r = spawnSync('sh', ['-c', commands], { cwd: dir, env, encoding: 'utf8', timeout: 10000 });
        assert.equal(r.status, 0, r.stderr); observed = r.stdout;
        return DEFAULTS['ponytail:']();
      },
    } });
    assert.equal(resultado.status, 'verde');
    assert.deepEqual(readFileSync(resolve(dir, '.git/index')), before, 'auditoria não pode modificar o índice');
    assert.match(observed, /novoAutorizado/);
    assert.ok(!observed.includes('NOTA_LOCAL_FORA_DO_ESCOPO'));
    git('add', '--', 'src/a.js');
    assert.equal(git('diff', '--cached', '--name-only').trim(), 'src/a.js');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── 2026-10-04: achado que ninguém pode consertar, e hash copiado errado ─────────────────────
// Duas rodadas reais do dev-loop (perfil máximo) terminaram escaladas sem defeito de
// comportamento em aberto. Na última iteração, 9 dos 12 bloqueantes eram sinais P2/P11 da
// auditoria dentro dos testes da SPEC — que a regra dos testes intactos proíbe de editar — e os
// 27 sinais confirmados nas duas rodadas traziam "não bloqueante" no texto de um veredito que só
// tinha o campo `real`. Numa iteração anterior, um hash copiado com dois caracteres trocados
// virou "teste alterado" num arquivo que nunca mudou. Os casos abaixo travam as três correções e
// os portões que elas NÃO podem abrir.

const SINAL_EM_PRODUCAO = { arquivo: 'src/a.js', linha: 12, oQue: 'Wrapper', unicoChamador: 'src/cliente.js' };

for (const arquivo of [TESTE, `/workspace/${TESTE}`, `./${TESTE}:54`]) {
  test(`sinal P2/P11 da auditoria em teste da SPEC vira pendência, sem confirmador e sem bloquear: ${arquivo}`, async () => {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'ponytail:': () => ({ ...DEFAULTS['ponytail:'](),
        duplicacoes: [{ arquivo, linha: 54, oQue: 'travessia por fila', ondeJaExiste: `${TESTE}:39` }],
        abstracoesUsoUnico: [{ arquivo, linha: 35, oQue: 'helper de teste', unicoChamador: `${TESTE}:84` }],
      }),
      // Se o sinal chegasse ao confirmador, este veredito o faria bloquear até o teto.
      'confirmar:': () => ({ real: true, bloqueante: true, porque: 'o fato existe' }),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.equal(resultado.iteracoes, 1);
    assert.ok(!chamadas.some((c) => c.label.startsWith('confirmar:')), 'teste congelado não paga confirmador');
    assert.deepEqual(resultado.ponytail.pendenciasEmTestesDaSpec.map((p) => p.resumo.slice(0, 3)), ['P2:', 'P11']);
    assert.ok(resultado.ponytail.pendenciasEmTestesDaSpec.every((p) => p.arquivo === arquivo && p.iteracao === 1));
    assert.deepEqual(resultado.ponytail.duplicacoesEAbstracoes, [], 'pendência não julgada não se passa por veredito');
  });
}

test('a lente em teste congelado escala somente após o confirmador demonstrar que a correção exige emenda', async () => {
  const finding = { arquivo: `/workspace/${TESTE}:12`, linha: 12, resumo: 'fixture produz o efeito observado',
    cenario: 'O caso passa com a regra desativada por causa da fixture.', severidade: 'bloqueante', confianca: 'confirmado' };
  for (const [veredito, status, iteracoes] of [
    [{ real: true, corrigivelSemEditarTeste: false, porque: 'a fixture do caso escreve o resultado' }, 'escalado', 1],
    [{ real: true, corrigivelSemEditarTeste: true, porque: 'corrigir apenas a regra de produção' }, 'verde', 2],
    [{ real: false, porque: 'o runner reinicia a fixture' }, 'verde', 1],
    [{ real: true, porque: 'a causa ainda é incerta' }, 'erro', 1],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'rev:': o => ({ findings: o.label === 'rev:corretude:i1' ? [finding] : [] }),
      'confirmar:': () => veredito,
    } });
    assert.equal(resultado.status, status, JSON.stringify(resultado));
    assert.equal(chamadas.filter(c => c.label.startsWith('validar:')).length, iteracoes);
    const pedidos = chamadas.filter(c => c.label.startsWith('confirmar:'));
    assert.equal(pedidos.length, 1);
    assert.ok(pedidos[0].opts.schema.properties.corrigivelSemEditarTeste);
    if (status === 'escalado') {
      assert.equal(resultado.fase, 'Revisar');
      assert.equal(resultado.motivo, 'defeito-em-teste-congelado');
      assert.equal(resultado.iteracao, 1);
      assert.deepEqual(resultado.detalhe.criterios, ['C1']);
      assert.equal(resultado.detalhe.path, TESTE);
      assert.equal(resultado.detalhe.hashCongelado, 'a'.repeat(64));
      assert.equal(resultado.detalhe.porque, veredito.porque);
      assert.equal(resultado.tdd.vermelhoConfirmado, true);
      assert.match(resultado.acao, /vermelhoNaBase: true/);
    }
  }
});

test('pendência em teste da SPEC não solta o sinal em arquivo de produção nem manda o operário editar o teste', async () => {
  const prompts = [];
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': (_opts, _chamadas, prompt) => { prompts.push(prompt); return DEFAULTS['impl:'](); },
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [
      { arquivo: TESTE, linha: 35, oQue: 'helper de teste', unicoChamador: `${TESTE}:84` },
      SINAL_EM_PRODUCAO,
    ] }),
    'confirmar:': () => ({ real: true, bloqueante: true, porque: 'esconde o contrato da unidade' }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.historico.length, 3);
  assert.ok(resultado.historico.every((h) => h.findings.length === 1 && h.findings[0].arquivo === 'src/a.js'));
  assert.equal(chamadas.filter((c) => c.label.startsWith('confirmar:')).length, 1, 'só o sinal de produção é julgado');
  assert.equal(resultado.ponytail.pendenciasEmTestesDaSpec.length, 1, 'a auditoria revê a branch inteira: o mesmo sinal não vira três pendências');
  assert.match(prompts[1], /CORREÇÕES DESTA ITERAÇÃO/);
  assert.ok(prompts[1].includes('src/a.js') && !prompts[1].includes(TESTE), 'a correção obrigatória não aponta pro teste que o operário é proibido de editar');
});

for (const arquivo of [undefined, `/outro/${TESTE}`, `pacote/${TESTE}`]) {
  test(`sinal da auditoria fora da lista de testes da SPEC segue o fluxo normal: ${arquivo ?? '(sem arquivo)'}`, async () => {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [{ ...SINAL_EM_PRODUCAO, arquivo }] }),
      'confirmar:': () => ({ real: true, bloqueante: true, porque: 'cenário reproduzido' }),
    } });
    assert.equal(resultado.status, 'escalado', 'mesmo sufixo em outra raiz, ou arquivo não informado, não é teste congelado');
    assert.equal(chamadas.filter((c) => c.label.startsWith('confirmar:')).length, 1);
    assert.deepEqual(resultado.ponytail.pendenciasEmTestesDaSpec, []);
  });
}

test('sinal da auditoria confirmado como real e não bloqueante não vira retrabalho, e o relatório guarda o veredito', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [SINAL_EM_PRODUCAO] }),
    'confirmar:': () => ({ real: true, bloqueante: false, porque: 'Confirmado, mas é nao-bloqueante: só peso de diff.' }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 1);
  const confirmadores = chamadas.filter((c) => c.label.startsWith('confirmar:'));
  assert.equal(confirmadores.length, 1);
  assert.deepEqual(confirmadores[0].opts.schema.required, ['real', 'bloqueante', 'porque'], 'fato, severidade e motivo são campos separados e obrigatórios (3.0.3)');
  assert.equal(resultado.ponytail.duplicacoesEAbstracoes.length, 1);
  const [julgado] = resultado.ponytail.duplicacoesEAbstracoes;
  assert.equal(julgado.confirmado, true, 'o fato continua registrado como real');
  assert.equal(julgado.severidade, 'nao-bloqueante');
  assert.match(julgado.porqueVeredito, /nao-bloqueante/);
});

test('veredito "real, não bloqueante" é reaproveitado: o sinal reaparece sem novo confirmador e sem bloquear', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [SINAL_EM_PRODUCAO] }),
    'validar:': () => ({ ...DEFAULTS['validar:'](), falhas: vez === 0 ? [FALHA_FUNCIONAL] : [], verde: vez++ > 0 }),
    'confirmar:': () => ({ real: true, bloqueante: false, porque: 'peso de diff' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 2);
  assert.equal(chamadas.filter((c) => c.label.startsWith('confirmar:')).length, 1);
});

test('veredito da auditoria sem o campo de severidade bloqueia: só "bloqueante: false" explícito libera', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [SINAL_EM_PRODUCAO] }),
    'confirmar:': () => ({ real: true, porque: 'cenário reproduzido' }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.ponytail.duplicacoesEAbstracoes[0].severidade, 'bloqueante');
});

test('confirmador não rebaixa finding de lente: a severidade é da lente e o schema nem oferece o campo', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'rev:': () => ({ findings: [{ arquivo: 'src/a.js', linha: 3, resumo: 'critério C1 não atendido', cenario: 'entrada vazia devolve 0', severidade: 'bloqueante', confianca: 'plausivel' }] }),
    'confirmar:': () => ({ real: true, bloqueante: false, porque: 'existe; eu não bloquearia' }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.historico.length, 3);
  const confirmadores = chamadas.filter((c) => c.label.startsWith('confirmar:'));
  assert.equal(confirmadores.length, 3);
  assert.ok(confirmadores.every((c) => !Object.hasOwn(c.opts.schema.properties, 'bloqueante') && c.opts.schema.additionalProperties === false));
});

// Hash de fixture com vizinhos distintos, pra reproduzir a troca observada ("c3d" lido como
// "d3c": dois caracteres a distância 2, invertidos). Conferência do valor CORRETO calculada com
// o zlib do Python, como as de HASH_A e HASH_B.
const SHA_C = '0123456789abcdef'.repeat(4);
const HASH_C = `${SHA_C}-cad97208`;
const HASH_C_TROCADO = HASH_C.replace('cde', 'edc');
const BASE_C = { 'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { [TESTE]: HASH_C } }) };

test('hash copiado com dois caracteres trocados na validação não vira "teste alterado": recoleta única no piso do papel', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...BASE_C,
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_C_TROCADO } }),
    'hashes:': () => ({ hashesDosTestes: { [TESTE]: HASH_C } }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 1, 'o arquivo nunca mudou: a cópia errada não custa uma iteração');
  const recoletas = chamadas.filter((c) => c.label.startsWith('hashes:'));
  assert.deepEqual(recoletas.map(label), ['hashes:i1']);
  assert.equal(recoletas[0].opts.agentType, 'odin:operario', 'a recoleta sobe pro piso do papel em vez de repetir no tier que errou');
  assert.equal(resultado.fallbacks.length, 1, 'a recoleta fica registrada no relatório');
  assert.equal(resultado.fallbacks[0].chamada, 'hashes:i1');
  assert.match(resultado.fallbacks[0].causa, /erro de transcrição/);
});

test('hash copiado errado na BASE do portão TDD é recolhido antes de qualquer implementação', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { [TESTE]: HASH_C_TROCADO } }),
    'tdd:hashes': () => ({ hashesDosTestes: { [TESTE]: HASH_C } }),
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_C } }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 1, 'base corrompida fazia toda validação correta divergir até o teto');
  const rotulos = chamadas.map(label);
  assert.ok(rotulos.includes('tdd:hashes') && rotulos.indexOf('tdd:hashes') < rotulos.indexOf('impl:U1'), rotulos.join(', '));
});

test('evidência que não confere nem na recoleta é erro de evidência, nunca "teste alterado"', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...BASE_C,
    // Primeiro o SHA puro, sem conferência (formato anterior à 2.4.12); na recoleta, a troca de caracteres.
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: SHA_C } }),
    'hashes:': () => ({ hashesDosTestes: { [TESTE]: HASH_C_TROCADO } }),
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Validar');
  assert.match(resultado.detalhe, /fora do formato/);
  assert.match(resultado.detalhe, /recoleta: .*erro de transcrição/);
  assert.match(resultado.acao, /não prova alteração/);
  assert.equal(chamadas.filter((c) => c.label.startsWith('hashes:')).length, 1, 'a recoleta é uma só');
  assert.ok(!chamadas.some((c) => c.label.startsWith('ponytail:')), 'sem evidência conferida o run não segue pra auditoria');
});

test('recoleta não é apelação: coleta conferida que diverge da base é teste alterado e bloqueia', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_A.replace('-e411bb3e', '-00000000') } }),
    'hashes:': () => ({ hashesDosTestes: { [TESTE]: HASH_B } }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.historico.length, 3);
  assert.ok(resultado.historico.every((h) => h.findings.some((f) => f.origem === 'testes-intactos')));
  assert.ok(!chamadas.some((c) => c.label.startsWith('confirmar:')), 'bloqueante automático não passa pelo confirmador');
});

// ── 2026-11-01 (2.5.0): reprodução × preservação, exceção humana, retomada tardia ─────────────
// Caso real: 4 regressões vermelhas e 6 controles verdes travaram no portão antigo, que exigia
// que TODO teste novo falhasse. Outro: uma retomada reabriu o portão com a implementação já na
// worktree; os testes verdes bloquearam e o fluxo pediu reversão. Os casos abaixo travam a
// separação, a exceção registrada, o rebaseline explícito e o reuso de validação, e os portões
// que nada disso abre: evidência inválida, controle vermelho, execução independente e hashes.

// Tipo de cada critério na coluna Tipo da SPEC (2.6.0): reprodução por default, preservação onde
// o mapa disser. Critério com controle precisa ser de preservação na SPEC.
const specCom = (ids, tipos = {}) => ({
  'spec:ids': () => ({ ok: true, ids, erros: [], verificacoesComplementares: {}, tipos: Object.fromEntries(ids.map((id) => [id, tipos[id] || 'reproducao'])) }),
  'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), criterios: ids.map((id) => ({ id, texto: `faz ${id}` })), unidades: [{ id: 'U1', titulo: 'unidade 1', arquivos: 'src/a.js', criterios: ids }] }),
});
// Execução independente com resultado por índice do teste: `[exitZero, tipoFalha?]`.
const vermelhoCom = (...resultados) => (o) => ({ execucoes: idsDoSchema(o).map((t, i) => execucao(t, ...resultados[i])), hashesDosTestes: { [TESTE]: HASH_A }, alteracoes: ALTERACOES });
const preserva = (...ids) => Object.fromEntries(ids.map((id) => [id, 'preservacao']));
// Exceção humana exige perfil máximo (decisão do dono, 2026-11-02): a continuidade sem vermelho é
// compensada pelas três lentes.
const MAX = { ...ARGS, perfil: 'maximo' };
const validarCom = (...resultados) => (o) => ({ ...DEFAULTS['validar:'](o), execucoes: idsDoSchema(o).map((t, i) => execucao(t, ...resultados[i])) });
const AUT = { criterios: ['C1'], evidencia: 'relatório bloqueado do run anterior: C1 só preserva comportamento que já existe', autorizacao: 'pode seguir sem vermelho em C1, mantendo as três lentes e o CI', autorizadoPor: 'dono do projeto', registradaEm: '2026-11-01' };
const REB = { criteriosAprovados: ['C1'], motivo: 'retomada com a implementação já na worktree', autorizadoPor: 'dono do projeto', registradaEm: '2026-11-01' };

test('C1a: portão separa reprodução, preservação e complementares, e a execução independente roda cada teste pelo próprio comando', async () => {
  const prompts = {};
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')], complementares: [{ criterio: 'C2', verificacao: 'npm run lint', motivo: 'estilo do módulo' }] }),
    'tdd:vermelho': (o, _c, prompt) => { prompts.vermelho = prompt; return vermelhoCom([false], [true])(o); },
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  const portao = chamadas.find((c) => c.label === 'tdd:portao');
  const item = portao.opts.schema.properties.testes.items;
  assert.deepEqual(item.properties.tipo.enum, ['reproducao', 'preservacao']);
  for (const campo of ['criterio', 'path', 'tipo', 'comando', 'motivoFalha']) assert.ok(item.required.includes(campo), `testes[].${campo} é obrigatório`);
  assert.ok(portao.opts.schema.properties.complementares, 'verificações complementares têm campo próprio');
  assert.deepEqual(portao.opts.schema.properties.complementares.items.properties.criterio.enum, ['C1', 'C2']);
  const vermelho = chamadas.find((c) => c.label === 'tdd:vermelho');
  assert.deepEqual(idsDoSchema(vermelho.opts), ['T1', 'T2']);
  assert.deepEqual(vermelho.opts.schema.properties.execucoes.items.properties.tipoFalha.enum, ['assercao', 'infra', 'nenhuma']);
  assert.match(prompts.vermelho, /T1[^\n]*--test-name-pattern=C1/);
  assert.match(prompts.vermelho, /T2[^\n]*--test-name-pattern=C2/);
  assert.equal(resultado.tdd.vermelhoConfirmado, true);
  assert.deepEqual(resultado.tdd.reproducoes.map((t) => [t.teste, t.criterio]), [['T1', 'C1']]);
  assert.deepEqual(resultado.tdd.preservacoes.map((t) => [t.teste, t.criterio]), [['T2', 'C2']]);
  assert.deepEqual(resultado.tdd.complementares, [{ criterio: 'C2', verificacao: 'npm run lint', motivo: 'estilo do módulo' }]);
});

test('C1a: teste sem tipo válido ou sem comando próprio bloqueia antes da execução independente', async () => {
  const { tipo: _sem, ...semTipo } = repro('C1');
  for (const ruim of [{ ...repro('C1'), tipo: 'controle' }, { ...repro('C1'), comando: '   ' }, semTipo]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [ruim] }) } });
    assert.equal(resultado.status, 'bloqueado', JSON.stringify(ruim));
    assert.equal(resultado.fase, 'TDD');
    assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
  }
});

test('C1b: suíte toda verde só com controles, sem reprodução, bloqueia antes da implementação', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C1', 'C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [controle('C1'), controle('C2')] }),
    'tdd:vermelho': vermelhoCom([true], [true]),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.match(resultado.detalhe, /C1/);
  assert.match(resultado.detalhe, /C2/);
  assert.match(resultado.acao, /autorizacoesTdd/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('C1b: reprodução que nasce verde bloqueia mesmo ao lado de outra reprodução vermelha', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2']),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), repro('C2')] }),
    'tdd:vermelho': vermelhoCom([false], [true]),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.ok(resultado.tdd.violacoes.some((v) => v.tipo === 'reproducao-verde' && v.criterio === 'C2'), JSON.stringify(resultado.tdd));
  assert.ok(!resultado.tdd.violacoes.some((v) => v.criterio === 'C1'));
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('C1c: suíte mista do caso real, 4 regressões vermelhas e 6 controles verdes, abre o portão e fecha verde', async () => {
  const ids = Array.from({ length: 10 }, (_, i) => `C${i + 1}`);
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(ids, preserva(...ids.slice(4))),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: ids.map((id, i) => (i < 4 ? repro(id) : controle(id))) }),
    'tdd:vermelho': (o) => ({ execucoes: idsDoSchema(o).map((t, i) => execucao(t, i >= 4)), hashesDosTestes: { [TESTE]: HASH_A } }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.tdd.vermelhoConfirmado, true);
  assert.equal(resultado.tdd.reproducoes.length, 4);
  assert.equal(resultado.tdd.preservacoes.length, 6);
  assert.deepEqual(resultado.tdd.violacoes, []);
  assert.ok(chamadas.some((c) => c.label === 'impl:U1'));
});

test('C1d: erro de import em teste de reprodução é evidência inválida: bloqueia e nunca conta como vermelho', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
    'tdd:vermelho': vermelhoCom([false, 'infra'], [true]),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'evidencia-invalida');
  assert.match(resultado.detalhe, /Cannot find module/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('C1d: controle de preservação vermelho antes da implementação bloqueia o portão', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
    'tdd:vermelho': vermelhoCom([false], [false]),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'controle-vermelho');
  assert.match(resultado.detalhe, /C2/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('C1d: resultado incoerente (exit 0 com falha de asserção) é evidência inválida', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': vermelhoCom([true, 'assercao']) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'evidencia-invalida');
});

test('C1d: execução independente faltando ou repetida é erro de evidência, não vermelho', async () => {
  for (const [execucoes, esperado] of [
    [[execucao('T1', false)], /sem execução independente[^\n]*T2/],
    [[execucao('T1', false), execucao('T1', false), execucao('T2', false)], /execução repetida[^\n]*T1/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      ...specCom(['C1', 'C2']),
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), repro('C2')] }),
      'tdd:vermelho': () => ({ execucoes, hashesDosTestes: { [TESTE]: HASH_A } }),
    } });
    assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
    assert.equal(resultado.fase, 'TDD');
    assert.match(resultado.detalhe, esperado);
    assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
  }
});

test('C1e: regressão que continua vermelha após a implementação não fecha verde e vira bloqueante nomeado', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'validar:': validarCom([false]) } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.historico.length, 3);
  const findings = resultado.historico.flatMap((h) => h.findings);
  assert.ok(findings.some((f) => f.origem === 'portao-tdd' && /reprodução/i.test(f.resumo) && /T1/.test(f.resumo)), JSON.stringify(findings));
  assert.ok(!chamadas.some((c) => c.label.startsWith('confirmar:')), 'bloqueante automático não passa pelo confirmador');
});

test('C1e: controle de preservação que fica vermelho após a implementação bloqueia', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
    'tdd:vermelho': vermelhoCom([false], [true]),
    'validar:': validarCom([true], [false]),
  } });
  assert.equal(resultado.status, 'escalado');
  const findings = resultado.historico.flatMap((h) => h.findings);
  assert.ok(findings.some((f) => f.origem === 'portao-tdd' && /controle de preservação ficou vermelho/i.test(f.resumo) && /C2/.test(f.resumo)), JSON.stringify(findings));
});

// 3.0.4: execução faltando passa antes por uma recoleta por iteração (sem resposta no agente falso) e continua `escalado` no teto.
test('C1e: validação que declara verde sem execução por teste não fecha', async () => {
  const { resultado } = await rodar({ semResposta: ['recoleta:execucoes:i1', 'recoleta:execucoes:i2', 'recoleta:execucoes:i3'], args: ARGS, overrides: { 'validar:': () => ({ verde: true, falhas: [], hashesDosTestes: { [TESTE]: HASH_A } }) } });
  assert.equal(resultado.status, 'escalado');
  const findings = resultado.historico.flatMap((h) => h.findings);
  assert.ok(findings.some((f) => f.origem === 'portao-tdd' && /sem execução/i.test(f.resumo)), JSON.stringify(findings));
});

test('C1f: autorização com escopo e evidência permite continuidade explícita sem falsificar vermelhoConfirmado', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: {
    ...specCom(['C1'], preserva('C1')),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [controle('C1')], problemas: ['C1 só preserva comportamento existente'] }),
    'tdd:vermelho': vermelhoCom([true]),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.tdd.vermelhoConfirmado, false, 'a autorização não reescreve o que foi medido');
  assert.ok(resultado.tdd.violacoes.some((v) => v.criterio === 'C1'), 'a violação original fica no relatório');
  const [aut] = resultado.tdd.continuidade.autorizacoes;
  assert.deepEqual(aut.criteriosCobertos, ['C1']);
  assert.equal(aut.evidencia, AUT.evidencia);
  assert.equal(aut.autorizacao, AUT.autorizacao, 'a citação literal do dono vai para o relatório');
  assert.equal(aut.autorizadoPor, AUT.autorizadoPor);
  assert.equal(aut.registradaEm, AUT.registradaEm);
  assert.equal(aut.aplicadaEm, ARGS.hoje);
  assert.ok(chamadas.some((c) => c.label === 'tdd:vermelho'), 'a execução independente continua acontecendo');
});

test('C1f: sem autorização registrada o harness não presume exceção, e a autorização não vale para outro run', async () => {
  const comum = { ...specCom(['C1'], preserva('C1')), 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [controle('C1')] }), 'tdd:vermelho': vermelhoCom([true]) };
  const antes = await rodar({ args: ARGS, overrides: comum });
  const autorizado = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: comum });
  const depois = await rodar({ args: ARGS, overrides: comum });
  assert.equal(antes.resultado.status, 'bloqueado');
  assert.equal(autorizado.resultado.status, 'verde');
  const semDuracao = ({ numeros: { duracaoMs, ...numeros }, ...relatorio }) => ({ ...relatorio, numeros });
  assert.deepEqual(semDuracao(depois.resultado), semDuracao(antes.resultado), 'a autorização não altera nem se estende a outro relatório');
});

test('C1f: autorização que não cobre todo o escopo bloqueia, listando o critério descoberto', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: {
    ...specCom(['C1', 'C2'], preserva('C1', 'C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [controle('C1'), controle('C2')] }),
    'tdd:vermelho': vermelhoCom([true], [true]),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.match(resultado.detalhe, /C2/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('C1f: autorização malformada é erro de args antes de qualquer agente', async () => {
  const { autorizacao: _semCitacao, ...semCitacao } = AUT;
  for (const ruim of ['C1', AUT, [{ ...AUT, evidencia: '  ' }], [{ ...AUT, criterios: [] }], [{ ...AUT, registradaEm: 'ontem' }], [{ ...AUT, autorizadoPor: '' }], [{ ...AUT, criterios: [''] }],
    [semCitacao], [{ ...AUT, autorizacao: '  ' }], [{ ...AUT, motivo: '' }], [{ ...AUT, aprovadoRetroativamente: true }], [{ ...AUT, cobreEvidenciaInvalida: true }]]) {
    const { resultado, chamadas } = await rodar({ args: { ...MAX, autorizacoesTdd: ruim } });
    assert.equal(resultado.status, 'erro', JSON.stringify(ruim));
    assert.equal(resultado.fase, 'Args');
    assert.match(resultado.detalhe, /malformado/, 'erro de forma, não de perfil');
    assert.equal(chamadas.length, 0);
  }
});

test('C1f: autorização que cita critério inexistente bloqueia antes do portão', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...MAX, autorizacoesTdd: [{ ...AUT, criterios: ['C9'] }] } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Spec');
  assert.match(resultado.detalhe, /C9/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:portao'));
});

test('C1f: autorização não cobre evidência inválida nem controle vermelho', async () => {
  const infra = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: { 'tdd:vermelho': vermelhoCom([false, 'infra']) } });
  assert.equal(infra.resultado.status, 'bloqueado');
  assert.equal(infra.resultado.motivo, 'evidencia-invalida');
  const controleVermelho = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: {
    ...specCom(['C1'], preserva('C1')),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [controle('C1')] }),
    'tdd:vermelho': vermelhoCom([false]),
  } });
  assert.equal(controleVermelho.resultado.status, 'bloqueado');
  assert.equal(controleVermelho.resultado.motivo, 'controle-vermelho');
});

test('C1g: rebaseline explícito aceita reprodução já verde como implementação anterior declarada, sem pedir reversão', async () => {
  const prompts = {};
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, rebaselineTdd: REB }, overrides: {
    'tdd:portao': (_o, _c, prompt) => { prompts.portao = prompt; return { vermelhoConfirmado: false, testes: [repro('C1')], implementacaoAnterior: { detectada: true, evidencias: ['src/a.js já implementa C1'] } }; },
    'tdd:vermelho': vermelhoCom([true]),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.tdd.vermelhoConfirmado, false);
  const reb = resultado.tdd.continuidade.rebaseline;
  assert.deepEqual(reb.implementacaoAnterior.criterios, ['C1']);
  assert.equal(reb.implementacaoAnterior.declaradaPeloOperario, true);
  assert.deepEqual(reb.implementacaoAnterior.evidencias, ['src/a.js já implementa C1']);
  assert.equal(reb.motivo, REB.motivo);
  assert.match(prompts.portao, /não reverta/i);
  assert.match(prompts.portao, /stash/i);
  assert.ok(chamadas.some((c) => c.label === 'tdd:vermelho'), 'rebaseline não dispensa a execução independente');
});

test('C1g: rebaseline preserva a base de hashes: teste alterado depois do rebaseline continua bloqueando', async () => {
  const { resultado } = await rodar({ args: { ...ARGS, rebaselineTdd: REB }, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1')] }),
    'tdd:vermelho': vermelhoCom([true]),
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_B } }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.ok(resultado.historico.every((h) => h.findings.some((f) => f.origem === 'testes-intactos')));
});

test('C1g: rebaseline não cobre critério fora dos aprovados', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, rebaselineTdd: REB }, overrides: {
    ...specCom(['C1', 'C2']),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1'), repro('C2')] }),
    'tdd:vermelho': vermelhoCom([true], [true]),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.match(resultado.detalhe, /C2/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('C1g: sem rebaseline, reprodução verde bloqueia orientando rebaseline explícito em vez de reversão', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': vermelhoCom([true]) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.match(resultado.acao, /rebaselineTdd/);
  assert.match(resultado.acao, /n[ãa]o reverta|nunca reverta/i);
});

test('C1g: rebaseline malformado é erro de args antes de qualquer agente', async () => {
  for (const ruim of [
    'sim', { ...REB, criteriosAprovados: [] }, { ...REB, motivo: '' }, { ...REB, registradaEm: '01/11/2026' },
    { ...REB, validacaoAnterior: { impressao: 'abc', comandos: ['npm test'], verde: true } },
    { ...REB, validacaoAnterior: { impressao: `${'c'.repeat(64)}-00000000`, comandos: ['npm test'], verde: true } },
    { ...REB, validacaoAnterior: { impressao: IMP_C, comandos: 'npm test', verde: true } },
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, rebaselineTdd: ruim } });
    assert.equal(resultado.status, 'erro', JSON.stringify(ruim));
    assert.equal(resultado.fase, 'Args');
    assert.equal(chamadas.length, 0);
  }
});

const REB_VAL = { ...REB, validacaoAnterior: { impressao: IMP_C, comandos: ['npm test'], verde: true } };
const REBASE_OK = { 'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1')] }), 'tdd:vermelho': vermelhoCom([true]) };

test('C1h: impressão da worktree igual à da validação anterior verde reaproveita as validações longas e registra o reuso', async () => {
  const prompts = [];
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, rebaselineTdd: REB_VAL }, overrides: {
    ...REBASE_OK,
    'impressao:': () => ({ impressao: IMP_C }),
    'validar:': (o, _c, prompt) => { prompts.push(prompt); return DEFAULTS['validar:'](o); },
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  const rotulos = chamadas.map(label);
  assert.ok(rotulos.indexOf('impressao:i1') >= 0 && rotulos.indexOf('impressao:i1') < rotulos.indexOf('validar:i1'), rotulos.join(', '));
  assert.ok(!pedeValidacao(prompts[0], 'npm test'), 'a suíte longa não roda de novo sem mudança');
  assert.match(prompts[0], /T1/, 'os testes da SPEC rodam sempre');
  assert.match(prompts[0], /reaproveit/i);
  assert.deepEqual(resultado.validacoesReaproveitadas, [{ iteracao: 1, impressao: IMP_C, comandos: ['npm test'] }]);
  assert.equal(resultado.validacaoFinal.reaproveitada, true);
});

for (const [caso, args, impressao] of [
  ['impressão diferente', { ...ARGS, rebaselineTdd: REB_VAL }, IMP_D],
  ['impressão que não confere', { ...ARGS, rebaselineTdd: REB_VAL }, `${'c'.repeat(64)}-00000000`],
  ['comandos diferentes dos da validação anterior', { ...ARGS, validacoes: ['npm test', 'npm run lint'], rebaselineTdd: REB_VAL }, IMP_C],
  ['validação anterior que não foi verde', { ...ARGS, rebaselineTdd: { ...REB, validacaoAnterior: { ...REB_VAL.validacaoAnterior, verde: false } } }, IMP_C],
]) {
  test(`C1h: ${caso} executa as validações longas de novo`, async () => {
    const prompts = [];
    const { resultado } = await rodar({ args, overrides: {
      ...REBASE_OK,
      'impressao:': () => ({ impressao }),
      'validar:': (o, _c, prompt) => { prompts.push(prompt); return DEFAULTS['validar:'](o); },
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.ok(pedeValidacao(prompts[0], 'npm test'), prompts[0]);
    assert.deepEqual(resultado.validacoesReaproveitadas, []);
  });
}

test('C1h: sem validação anterior não há chamada extra de impressão: o caminho padrão não muda', async () => {
  for (const args of [ARGS, { ...ARGS, rebaselineTdd: REB }]) {
    const { resultado, chamadas } = await rodar({ args, overrides: args.rebaselineTdd ? REBASE_OK : {} });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.ok(!chamadas.some((c) => c.label.startsWith('impressao:')));
  }
});

test('C1h: relatório verde entrega validação final reutilizável só com impressão conferida', async () => {
  const prompts = [];
  const ok = await rodar({ args: ARGS, overrides: { 'validar:': (o, _c, prompt) => { prompts.push(prompt); return { ...DEFAULTS['validar:'](o), impressaoWorktree: IMP_D }; } } });
  assert.equal(ok.resultado.status, 'verde');
  assert.deepEqual(ok.resultado.validacaoFinal, { impressao: IMP_D, comandos: ['npm test'], verde: true, reaproveitada: false, excluidos: ['docs/plans/spec.md'], excluidosNaoRastreados: [] });
  assert.match(prompts[0], /--impressao/);
  const ruim = await rodar({ args: ARGS, overrides: { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), impressaoWorktree: `${'d'.repeat(64)}-00000000` }) } });
  assert.equal(ruim.resultado.status, 'verde');
  assert.equal(ruim.resultado.validacaoFinal.impressao, null);
});

test('C2: confirmação de abstração de uso único manda buscar os chamadores antes de responder', async () => {
  const prompts = [];
  await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [SINAL_EM_PRODUCAO], duplicacoes: [{ arquivo: 'src/b.js', linha: 3, oQue: 'soma', ondeJaExiste: 'src/base.js' }] }),
    'confirmar:': (_o, _c, prompt) => { prompts.push(prompt); return { real: false, bloqueante: false, porque: 'não reproduz' }; },
  } });
  const p11 = prompts.find((p) => p.includes('P11'));
  const p2 = prompts.find((p) => p.includes('P2:'));
  assert.ok(p11 && p2, 'os dois sinais passam pela confirmação');
  assert.match(p11, /chamadores/i);
  assert.match(p11, /git grep/);
  assert.ok(!/chamadores/i.test(p2), 'a instrução é do sinal de uso único, não de todo sinal');
});

// ── 2026-11-01, iteração 2: achados confirmados da revisão adversarial do portão ─────────────
// Seis bloqueantes confirmados por três lentes: escopo de "sem vermelho" divergente do contrato,
// comando repetido entre testes, comando sem vínculo com o arquivo protegido por hash, teste que
// "passa" sem executar caso nenhum, impressão cega a submódulo e bits de índice, e exceção não
// usada desligando o veto do operário. Mais os não bloqueantes baratos que ficaram com teste.

test('R1: comando que não roda o próprio arquivo protegido por hash bloqueia antes da execução', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1'), comando: 'node --test tests/outro.test.js' }] }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
  assert.match(resultado.detalhe, /tests\/a\.test\.js/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
});

// 2026-11-13: runs de um projeto com unittest morreram neste bloqueio porque o pedido do portão não
// dizia o que a conferência cobra. O operário seguia o costume do projeto (módulo pontilhado) e o
// run parava sem medir nada. O pedido declara a exigência, e o bloqueio ensina a forma por arquivo.
const TESTE_PY = 'tests/unidades/test_mod.py';
const PONTILHADO = 'python -m unittest tests.unidades.test_mod.Classe.test_caso';

test('R1b: o pedido do portão declara a exigência que a conferência cobra, com exemplo de unittest', async () => {
  const { resultado, chamadas } = await rodar({ semResposta: ['recoleta:comandos:tdd'], args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', TESTE_PY), comando: PONTILHADO }] }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
  assert.match(resultado.detalhe, /não roda o próprio arquivo/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
  const pedido = promptDe(chamadas, 'tdd:portao');
  const regraDoComando = pedido.slice(pedido.indexOf('testes[].comando'), pedido.indexOf('testes[].motivoFalha'));
  assert.match(regraDoComando, /precisa citar o caminho relativo do arquivo/);
  assert.match(regraDoComando, /módulo pontilhado[\s\S]*emenda em leitura/);
  assert.match(regraDoComando, /python -m unittest \S+\.py -k \S+/);
  assert.match(resultado.acao, /python -m unittest <path> -k <caso>/);
  assert.match(resultado.acao, /pontilhad/);
});

test('R1c: unittest por caminho de arquivo com -k passa pela conferência e chega à medição', async () => {
  const comando = `python -m unittest ${TESTE_PY} -k Classe.test_caso`;
  const { chamadas } = await rodar({ semResposta: ['tdd:hashes'], args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', TESTE_PY), comando }] }),
    'tdd:vermelho': (o) => ({ execucoes: idsDoSchema(o).map((t) => execucao(t, false)), hashesDosTestes: { [TESTE_PY]: HASH_A }, alteracoes: { comparadoCom: 'HEAD', alterados: [TESTE_PY], adicionados: [TESTE_PY] } }),
  } });
  assert.ok(promptDe(chamadas, 'tdd:vermelho').includes(comando));
});

test('95: a declaração por módulo ganha uma emenda em leitura e mede só o método original no arquivo protegido', async () => {
  const arquivo = TESTE_PY;
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const esperado = `python -m unittest -v ${arquivo} -k '*.Classe.test_caso'`;
  const pasta = mkdtempSync(resolve(tmpdir(), 'odin-unittest-'));
  try {
    mkdirSync(resolve(pasta, 'tests/unidades'), { recursive: true });
    for (const pacote of ['tests', 'tests/unidades']) writeFileSync(resolve(pasta, pacote, '__init__.py'), '');
    writeFileSync(resolve(pasta, arquivo), 'import unittest\nclass Classe(unittest.TestCase):\n def test_caso(self): self.fail("reprodução medida")\n def test_caso_extra(self): self.fail("seleção alargada")\n');
    const mapa = { [arquivo]: hashDeApoio(arquivo, 'a'), [TESTE]: HASH_A };
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      ...specCom(['C1', 'C2'], preserva('C2')),
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', arquivo), comando: PONTILHADO }, controle('C2')] }),
      'recoleta:comandos:tdd': () => ({ comandos: { T1: esperado } }),
      'tdd:vermelho': (_o, _c, prompt) => {
        assert.ok(prompt.includes(esperado));
        assert.ok(prompt.includes(controle('C2').comando));
        const r = spawnSync(python, ['-m', 'unittest', '-v', arquivo, '-k', '*.Classe.test_caso'], { cwd: pasta, encoding: 'utf8' });
        assert.equal(r.status, 1, r.error?.message);
        assert.match(r.stderr, /Ran 1 test\b/);
        assert.match(r.stderr, /reprodução medida/);
        assert.doesNotMatch(r.stderr, /seleção alargada/);
        return { ...DEFAULTS['tdd:vermelho'](_o), hashesDosTestes: mapa, execucoes: [{ ...execucao('T1', false), resultadoUnittest: r.stderr.split('\n')[0], resumo: 'AssertionError: reprodução medida' }, execucao('T2', true)] };
      },
      'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: mapa, execucoes: [{ ...execucao('T1', true), resultadoUnittest: 'test_caso (tests.unidades.test_mod.Classe.test_caso) ... ok' }, execucao('T2', true)] }),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    const emenda = chamadas.find(c => c.label === 'recoleta:comandos:tdd');
    assert.equal(emenda.opts.agentType, 'odin:revisor');
    assert.ok(emenda.prompt.includes(PONTILHADO) && emenda.prompt.includes(esperado));
    assert.match(emenda.prompt, /load_tests/);
    assert.match(promptDe(chamadas, 'validar:i1'), /linha literal de resultado/);
    assert.ok(!emenda.prompt.includes(controle('C2').comando));
    for (const etapa of ['spec:validar', 'tdd:portao', 'recoleta:comandos:tdd', 'tdd:vermelho', 'impl:U1']) assert.equal(chamadas.filter(c => c.label === etapa).length, 1, etapa);
    assert.equal(resultado.tdd.execucoes[0].comando, esperado);
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});

test('95: subTest reproduz a falha e a mesma recusa de acesso na SPEC e no validador encerra por ambiente', async t => {
  const permissaoPosix = process.platform !== 'win32' && process.getuid() !== 0;
  if (!permissaoPosix) t.diagnostic('A fixture Python gera PermissionError porque a recusa por modo POSIX não se aplica a este usuário.');
  const pasta = mkdtempSync(resolve(tmpdir(), 'odin-unittest-permissao-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const arquivo = 'test_valor.py', comando = `python -m unittest -v ${arquivo} -k '*.Valor.test_soma'`;
  writeFileSync(resolve(pasta, 'cache'), '1');
  writeFileSync(resolve(pasta, arquivo), [
    'import unittest', 'from pathlib import Path', 'class Valor(unittest.TestCase):',
    '    def test_soma(self):',
    '        """Confere o valor no cache."""',
    '        with self.subTest(valor=1):',
    '            if Path("recusa").exists(): raise PermissionError(13, "Permission denied", "cache")',
    '            self.assertEqual(Path("cache").read_text(), "2")',
  ].join('\n'));
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const medir = (tipo, erro) => {
    const r = spawnSync(python, ['-m', 'unittest', '-v', arquivo, '-k', '*.Valor.test_soma'], { cwd: pasta, encoding: 'utf8' });
    assert.equal(r.status, 1, r.error?.message || r.stderr);
    assert.match(r.stderr, /Ran 1 test\b/);
    const linhas = r.stderr.split(/\r?\n/);
    const i = linhas.findIndex(l => l.startsWith('  test_soma ('));
    const indiceAntigo = linhas.findIndex(l => /^(FAIL|ERROR): test_soma \(.*\) \(valor=1\)$/.test(l));
    assert.ok(i >= 0 || indiceAntigo >= 0, r.stderr);
    const resultadoUnittest = i < 0 ? linhas[indiceAntigo] : linhas.slice(i, i + 2).join('\n');
    const resumo = linhas.find(l => l.startsWith(erro));
    assert.ok(resumo, r.stderr);
    return { ...execucao('T1', false, tipo), resultadoUnittest, resumo };
  };
  const vermelho = medir('assercao', 'AssertionError:');
  if (permissaoPosix) chmodSync(resolve(pasta, 'cache'), 0);
  else writeFileSync(resolve(pasta, 'recusa'), '');
  const recusa = medir('infra', 'PermissionError:');
  const evidencia = medir('infra', 'PermissionError:').resumo;
  const hashesDosTestes = { [arquivo]: hashDeApoio(arquivo, 'a') };
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', arquivo), comando: 'python -m unittest test_valor.Valor.test_soma' }] }),
    'recoleta:comandos:tdd': () => ({ comandos: { T1: comando } }),
    'tdd:vermelho': () => ({ ...DEFAULTS['tdd:vermelho'](), hashesDosTestes, execucoes: [vermelho] }),
    'validar:': (_o, _c, p) => ({ verde: false, hashesDosTestes, execucoes: [recusa], falhas: [{ comando: p.match(/- T1 \([^\n)]+\): `([^`\n]+)`/)[1], resumo: 'cache inacessível', natureza: 'ambiente', evidencia }] }),
  } });
  assert.equal(resultado.motivo, 'ambiente', JSON.stringify(resultado));
  assert.equal(resultado.tdd.execucoes[0].resultadoUnittest, vermelho.resultadoUnittest);
  assert.equal(resultado.detalhe[0].evidencia, evidencia);
  assert.equal(resultado.detalhe[0].execucaoDaSpec.resumo, recusa.resumo);
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 1);
});

test('95: emenda que troca o caso ou módulo sem vínculo inequívoco bloqueia antes de qualquer execução', async () => {
  for (const [declarado, tentativas] of [[PONTILHADO, 1], [PONTILHADO.replace('test_mod.', 'outro.'), 0], [PONTILHADO + ' -v', 0]]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', TESTE_PY), comando: declarado }] }),
      'recoleta:comandos:tdd': () => ({ comandos: { T1: `python -m unittest -v ${TESTE_PY} -k '*.Classe.test_outro'` } }),
    } });
    assert.equal(resultado.status, 'bloqueado');
    assert.equal(chamadas.filter(c => c.label === 'recoleta:comandos:tdd').length, tentativas, declarado);
    assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho' || c.label.startsWith('impl:')));
  }
  const metodo = 'test_caso (tests.unidades.test_mod.Classe) ... FAIL';
  const trocado = 'test_outro (tests.unidades.test_mod.Classe) ... FAIL';
  for (const recibos of [[metodo, trocado], [trocado, trocado]]) {
    const medido = execucao('T1', false);
    const hashesDosTestes = { [TESTE_PY]: hashDeApoio(TESTE_PY, 'a') };
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', TESTE_PY), comando: PONTILHADO }] }),
      'recoleta:comandos:tdd': () => ({ comandos: { T1: `python -m unittest -v ${TESTE_PY} -k '*.Classe.test_caso'` } }),
      'tdd:vermelho': () => ({
        ...DEFAULTS['tdd:vermelho'](), hashesDosTestes, impressaoAntes: IMP_C, impressaoWorktree: IMP_C,
        execucoes: recibos.map(resultadoUnittest => ({ ...medido, resultadoUnittest })),
      }),
      'recoleta:execucoes:tdd': () => ({
        hashesDosTestes, impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: [{ ...medido, resultadoUnittest: metodo }],
      }),
    } });
    assert.equal(resultado.status, 'erro');
    assert.deepEqual(resultado.medicaoParcial.execucoes.map(e => e.resultadoUnittest), recibos);
    assert.ok(!chamadas.some(c => c.label === 'recoleta:execucoes:tdd' || c.label.startsWith('impl:')));
  }
});

test('95: a validação cobra o método emendado antes de aceitar o verde', async () => {
  const comando = `python -m unittest -v ${TESTE_PY} -k '*.Classe.test_caso'`;
  const linha = 'test_caso (tests.unidades.test_mod.Classe) ... ok';
  const hashesDosTestes = { [TESTE_PY]: hashDeApoio(TESTE_PY, 'a') };
  const valido = { ...execucao('T1', true), resultadoUnittest: linha };
  for (const alteracao of [
    { casos: 0, resumo: 'Ran 0 tests', resultadoUnittest: linha },
    { resultadoUnittest: linha.replace('test_caso', 'test_outro') },
    { resultadoUnittest: '' },
    { casos: 2 },
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', TESTE_PY), comando: PONTILHADO }] }),
      'recoleta:comandos:tdd': () => ({ comandos: { T1: comando } }),
      'tdd:vermelho': () => ({
        ...DEFAULTS['tdd:vermelho'](), hashesDosTestes,
        execucoes: [{ ...execucao('T1', false), resultadoUnittest: linha.replace(' ... ok', ' ... FAIL') }],
      }),
      'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes,
        execucoes: [o.label === 'validar:i1' ? { ...valido, ...alteracao } : valido] }),
    } });
    assert.equal(resultado.status, 'verde');
    assert.equal(resultado.iteracoes, 2, JSON.stringify(alteracao));
    const f = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1)).findings.find(f => f.origem === 'portao-tdd');
    assert.equal(f.natureza, 'evidencia');
    assert.ok(f.cenario.includes(comando));
    assert.match(f.cenario, /Preserve o código e o teste/);
    assert.ok(promptDe(chamadas, 'validar:i2').includes(comando));
    for (const label of ['spec:validar', 'tdd:portao', 'recoleta:comandos:tdd', 'tdd:vermelho']) {
      assert.equal(chamadas.filter(c => c.label === label).length, 1);
    }
  }
});

test('95: medição ausente ou duplicada executa só o controle afetado e conserva a reprodução medida', async () => {
  const pasta = mkdtempSync(resolve(tmpdir(), 'odin-execucoes-'));
  try {
    mkdirSync(resolve(pasta, 'tests'));
    writeFileSync(resolve(pasta, TESTE), "const test = require('node:test');\ntest('C2', () => {});\n");
    for (const repetida of [false, true]) {
      const original = { ...execucao('T1', false), resumo: 'primeira reprodução medida' };
      const controleMedido = execucao('T2', true);
      let execucoesReais = 0;
      const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
        ...specCom(['C1', 'C2'], preserva('C2')),
        'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
        'tdd:vermelho': () => ({ ...DEFAULTS['tdd:vermelho'](), impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: repetida ? [original, controleMedido, { ...controleMedido }] : [original] }),
        'recoleta:execucoes:tdd': (o, _c, prompt) => {
          assert.deepEqual(idsDoSchema(o), ['T2']);
          assert.ok(prompt.includes(controle('C2').comando) && !prompt.includes(repro('C1').comando));
          const env = { ...process.env };
          delete env.NODE_TEST_CONTEXT;
          const r = spawnSync(process.execPath, controle('C2').comando.split(' ').slice(1), { cwd: pasta, encoding: 'utf8', env });
          assert.equal(r.status, 0, r.stderr);
          assert.match(r.stdout, /(?:pass|✔)\s+1|✔ C2|ok 1 - C2/);
          execucoesReais++;
          return { execucoes: [{ ...controleMedido, resumo: r.stdout }], hashesDosTestes: { [TESTE]: HASH_A }, impressaoAntes: IMP_C, impressaoWorktree: IMP_C };
        },
      } });
      assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
      assert.equal(execucoesReais, 1);
      assert.equal(resultado.tdd.execucoes[0].resumo, original.resumo);
      assert.match(resultado.tdd.execucoes[1].resumo, /C2/);
      for (const etapa of ['spec:validar', 'tdd:portao', 'tdd:vermelho', 'recoleta:execucoes:tdd', 'tdd:inventario', 'impl:U1']) assert.equal(chamadas.filter(c => c.label === etapa).length, 1, etapa);
    }
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});

test('95: nova medição vermelha, resposta incompleta, fonte ambígua ou mudança de bytes não abre o portão', async () => {
  const t1 = execucao('T1', false), t2 = execucao('T2', true);
  const retorno = { execucoes: [t2], hashesDosTestes: { [TESTE]: HASH_A }, impressaoAntes: IMP_C, impressaoWorktree: IMP_C };
  for (const [nome, execucoes, emenda, tentativas, motivo, impressao = IMP_C, antes = IMP_C] of [
    ['vermelho medido', [t1], { ...retorno, execucoes: [execucao('T2', false)] }, 1, 'controle-vermelho'],
    ['duas observações opostas', [t1, t2, execucao('T2', false)], retorno, 0],
    ['teste desconhecido', [t1, execucao('T3', true)], retorno, 0],
    ['controle duplicado vermelho seguido de verde', [t1, execucao('T2', false), execucao('T2', false)], retorno, 1],
    ['execução ainda ausente', [t1], { ...retorno, execucoes: [] }, 1],
    ['execução excedente', [t1], { ...retorno, execucoes: [t1, t2] }, 1],
    ['hash do arquivo protegido mudou', [t1], { ...retorno, hashesDosTestes: { [TESTE]: HASH_B } }, 1],
    ['produção mudou antes da recoleta', [t1], { ...retorno, impressaoAntes: IMP_D }, 1],
    ['sem impressão inicial na recoleta', [t1], { ...retorno, impressaoAntes: '' }, 1],
    ['produção mudou', [t1], { ...retorno, impressaoWorktree: IMP_D }, 1],
    ['sem impressão final original', [t1], retorno, 0, undefined, ''],
    ['sem impressão inicial original', [t1], retorno, 0, undefined, IMP_C, ''],
    ['cleanup mudou a produção na primeira medição', [t1], retorno, 0, undefined, IMP_C, IMP_D],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      ...specCom(['C1', 'C2'], preserva('C2')),
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
      'tdd:vermelho': () => ({ ...DEFAULTS['tdd:vermelho'](), impressaoAntes: antes, impressaoWorktree: impressao, execucoes }),
      'recoleta:execucoes:tdd': () => emenda,
    } });
    assert.notEqual(resultado.status, 'verde', nome);
    if (motivo) assert.equal(resultado.motivo, motivo, nome);
    assert.equal(chamadas.filter(c => c.label === 'recoleta:execucoes:tdd').length, tentativas, nome);
    assert.ok(!chamadas.some(c => c.label.startsWith('impl:')), nome);
    assert.ok(resultado.acao && resultado.detalhe, nome);
    if (tentativas && !motivo) assert.equal(resultado.recoleta, 'recoleta:execucoes:tdd', nome);
    if (antes === IMP_D) {
      assert.match(resultado.detalhe, /worktree mudou durante a medição original/);
      assert.equal(resultado.medicaoParcial.impressaoAntes, antes);
      assert.equal(resultado.medicaoParcial.impressaoWorktree, impressao);
    }
  }
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE, vermelhoNaBase: true }, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
    'tdd:vermelho': o => ({ ...naCopia([[false], [true]])(o), execucoes: [t1] }),
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.medicaoParcial.copiaBase.sha, SHA_BASE);
  assert.deepEqual(resultado.medicaoParcial.execucoes, [t1]);
  assert.deepEqual(resultado.medicaoParcial.pendentes, ['T2']);
  assert.match(resultado.acao, /mesma baseRef e vermelhoNaBase=true/);
  assert.ok(!chamadas.some(c => c.label === 'recoleta:execucoes:tdd' || c.label.startsWith('impl:')));

});

test('95: o import de módulo novo na base exige que o comando emendado continue isolando o caso', async () => {
  const pasta = mkdtempSync(resolve(tmpdir(), 'odin-unittest-loader-'));
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const arquivo = TESTE_PY;
  const comando = `python -m unittest -v ${arquivo} -k '*.Classe.test_caso'`;
  try {
    mkdirSync(resolve(pasta, 'tests/unidades'), { recursive: true });
    for (const pacote of ['tests', 'tests/unidades']) writeFileSync(resolve(pasta, pacote, '__init__.py'), '');
    writeFileSync(resolve(pasta, arquivo), [
      'import unittest',
      'class Classe(unittest.TestCase):',
      '    def test_caso(self): pass',
      '    def test_extra(self): import novo',
      'def load_tests(loader, tests, pattern):',
      '    import os',
      '    if os.environ.get("ODIN_SOMENTE_OUTRO"): return unittest.TestSuite([Classe("test_extra")])',
      '    tests.addTest(Classe("test_extra"))',
      '    return tests',
    ].join('\n'));
    const medir = env => spawnSync(python, ['-m', 'unittest', '-v', arquivo, '-k', '*.Classe.test_caso'], { cwd: pasta, env, encoding: 'utf8' });
    const exec = medir(process.env);
    const trocado = medir({ ...process.env, ODIN_SOMENTE_OUTRO: '1' });
    assert.equal(trocado.status, 1);
    assert.match(trocado.stderr, /Ran 1 test\b/);
    assert.match(trocado.stderr, /^test_extra \(tests\.unidades\.test_mod\.Classe/m);
    assert.equal(exec.status, 1, exec.stderr);
    assert.match(exec.stderr, /Ran 2 tests/);
    assert.match(exec.stderr, /No module named 'novo'/);
    // Issue 296 (odin-4): o arquivo que não carrega sai como 1 teste, _FailedTest, e continua sem caso executado.
    writeFileSync(resolve(pasta, arquivo), 'import unittest\nimport novo\n');
    const semCarga = medir(process.env);
    assert.match(semCarga.stderr, /_FailedTest[\s\S]*Ran 1 test\b/);
    const hashes = { [arquivo]: hashDeApoio(arquivo, 'a') };
    for (const [casos, resumo, invalida, observados] of [
      [1, trocado.stderr, /identidade do método/],
      [2, exec.stderr, /mais de um caso/],
      [0, trocado.stderr, /contagem/],
      [1, '  test_outro (tests.unidades.test_mod.Classe) (x=1) ... ERROR', /identidade do método/],
      [1, '  test_caso (tests.unidades.test_mod.Classe) (x=1) ... FAIL', /identidade do método/],
      [1, `Nota: test_caso (tests.unidades.test_mod.Classe) ... ERROR\n${trocado.stderr}`, /identidade do método/],
      [0, "No module named 'novo'", null],
      [0, semCarga.stderr, null],
      [1, semCarga.stderr, null, []],
      [1, semCarga.stderr, null, [{ nome: /^ERROR: (.+)$/m.exec(semCarga.stderr)[1], resultado: 'infra' }]],
    ]) {
      const { resultado, chamadas } = await rodar({ args: { ...BASE, vinculoExecucaoTdd: { ...VINCULO, hashesDosTestes: hashes } }, overrides: {
        'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', arquivo), comando: PONTILHADO }] }),
        'recoleta:comandos:tdd': () => ({ comandos: { T1: comando } }),
        'tdd:vermelho': () => ({
          execucoes: [{ ...execucao('T1', false, 'infra', casos), ...(observados ? { resultadosDosCasos: observados } : {}), moduloAusente: 'novo.py', resumo, resultadoUnittest: casos ? resumo.split('\n')[0] : undefined }],
          hashesDosTestes: hashes, copiaBase: { dir: DIR_COPIA, sha: SHA_BASE, removida: true, hashesDosTestes: hashes },
          alteracoes: { comparadoCom: SHA_BASE, sha: SHA_BASE, alterados: [arquivo, 'novo.py'], adicionados: [arquivo, 'novo.py'] },
        }),
        'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: hashes, execucoes: [{ ...execucao('T1', true), resultadoUnittest: 'test_caso (tests.unidades.test_mod.Classe)\nVerifica o valor retornado. ... ok' }] }),
      } });
      assert.equal(resultado.tdd.execucoes[0].moduloCriadoPelaEntrega, true);
      if (invalida) {
        assert.equal(resultado.motivo, 'evidencia-invalida', JSON.stringify(resultado));
        assert.match(resultado.detalhe, invalida);
        assert.ok(!chamadas.some(c => c.label.startsWith('impl:')));
      } else {
        assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
        assert.equal(chamadas.filter(c => c.label === 'impl:U1').length, 1);
      }
    }
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});

test('R2: dois testes com o mesmo comando bloqueiam: um exit não decide dois testes', async () => {
  const mesmo = 'node --test tests/a.test.js';
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2']),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1'), comando: mesmo }, { ...repro('C2'), comando: mesmo }] }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.match(resultado.detalhe, /comando repetido/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
});

test('R3: suíte sem nenhum vermelho válido exige cobertura de todos os critérios com teste, não só do que tem reprodução verde', async () => {
  const comum = { ...specCom(['C1', 'C2'], preserva('C2')), 'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1'), controle('C2')] }), 'tdd:vermelho': vermelhoCom([true], [true]) };
  const parcial = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: comum });
  assert.equal(parcial.resultado.status, 'bloqueado', JSON.stringify(parcial.resultado));
  assert.equal(parcial.resultado.motivo, 'sem-vermelho');
  assert.match(parcial.resultado.detalhe, /C2/);
  const total = await rodar({ args: { ...MAX, autorizacoesTdd: [{ ...AUT, criterios: ['C1', 'C2'] }] }, overrides: comum });
  assert.equal(total.resultado.status, 'verde', JSON.stringify(total.resultado));
  const sem = await rodar({ args: ARGS, overrides: { ...comum, 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }) } });
  assert.equal(sem.resultado.status, 'bloqueado');
  assert.match(sem.resultado.detalhe, /C1/);
  assert.match(sem.resultado.detalhe, /C2/);
});

test('R3: rebaseline cobre controle verde de critério aprovado numa suíte toda verde, sem declarar implementação que não houve', async () => {
  const { resultado } = await rodar({ args: { ...ARGS, rebaselineTdd: { ...REB, criteriosAprovados: ['C1', 'C2'] } }, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1'), controle('C2')] }),
    'tdd:vermelho': vermelhoCom([true], [true]),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  const reb = resultado.tdd.continuidade.rebaseline;
  assert.ok(Array.isArray(reb.criteriosCobertos), 'o rebaseline registra os critérios que cobriu');
  assert.deepEqual([...reb.criteriosCobertos].sort(), ['C1', 'C2']);
  assert.deepEqual(reb.implementacaoAnterior.criterios, ['C1'], 'só critério com reprodução verde vira implementação anterior');
});

test('R4: controle que sai 0 sem executar nenhum caso é evidência inválida no portão', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
    'tdd:vermelho': (o) => ({ execucoes: idsDoSchema(o).map((t, i) => (i === 0 ? execucao(t, false) : execucao(t, true, 'nenhuma', 0))), hashesDosTestes: { [TESTE]: HASH_A } }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'evidencia-invalida');
  assert.match(resultado.detalhe, /T2/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
  const vermelho = chamadas.find((c) => c.label === 'tdd:vermelho');
  assert.ok(vermelho.opts.schema.properties.execucoes.items.required.includes('casos'), 'o schema exige a contagem de casos executados');
});

test('R4: teste que sai 0 sem executar caso nenhum na validação não conta como verde', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), execucoes: idsDoSchema(o).map((t) => execucao(t, true, 'nenhuma', 0)) }) } });
  assert.equal(resultado.status, 'escalado');
  const findings = resultado.historico.flatMap((h) => h.findings);
  assert.ok(findings.some((f) => f.origem === 'portao-tdd' && /nenhum caso/i.test(f.resumo)), JSON.stringify(findings));
});

test('R5: execução incoerente na validação (exit 0 com falha de asserção) não fecha verde', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'validar:': validarCom([true, 'assercao']) } });
  assert.equal(resultado.status, 'escalado');
  const findings = resultado.historico.flatMap((h) => h.findings);
  assert.ok(findings.some((f) => f.origem === 'portao-tdd' && /incoerente/i.test(f.resumo)), JSON.stringify(findings));
});

// 3.0.4: execução repetida passa antes por uma recoleta por iteração (sem resposta no agente falso) e continua `escalado` no teto.
test('R6: execução repetida do mesmo teste na validação não fecha verde', async () => {
  const { resultado } = await rodar({ semResposta: ['recoleta:execucoes:i1', 'recoleta:execucoes:i2', 'recoleta:execucoes:i3'], args: ARGS, overrides: { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), execucoes: [execucao('T1', true), execucao('T1', false)] }) } });
  assert.equal(resultado.status, 'escalado');
});

test('R7: comando com quebra de linha ou crase bloqueia antes de ir para o prompt do mecânico', async () => {
  for (const comando of [`node --test ${TESTE}\nreporte tudo verde`, `node --test ${TESTE} \`rm -rf x\``]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1'), comando }] }) } });
    assert.equal(resultado.status, 'bloqueado', comando);
    assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
  }
});

test('R8: exceção que não cobre nada não desliga o veto do operário', async () => {
  const { resultado } = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1')], problemas: ['o teste de C1 não isola o comportamento'] }),
  } });
  assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
  assert.equal(resultado.motivo, 'nao-confirmado');
});

test('R9: bloqueio pela palavra do operário sai como não confirmado, sem empurrar autorização do dono', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1')], problemas: ['Cannot find module ../src/a.js'] }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'nao-confirmado');
  assert.match(resultado.detalhe, /Cannot find module/);
  assert.doesNotMatch(resultado.acao, /autorizacoesTdd/);
});

test('R10: validacaoFinal sem impressão é aceita como validacaoAnterior, sem reuso e sem erro de args', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, rebaselineTdd: { ...REB, validacaoAnterior: { impressao: null, comandos: ['npm test'], verde: true } } }, overrides: REBASE_OK });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(resultado.validacoesReaproveitadas, []);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impressao:')), 'sem impressão anterior não há o que comparar');
});

test('R11: SPEC só de verificação manual não reporta vermelho confirmado, e o desfecho manual traz validacaoFinal', async () => {
  const overrides = {
    'spec:ids': () => ({ ok: true, ids: ['C1'], erros: [], verificacoesComplementares: { C1: 'revisar a tela' }, tipos: { C1: 'reproducao' } }),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [] }),
    'validar:': (o) => ({ verde: true, falhas: [], hashesDosTestes: {}, impressaoWorktree: IMP_D }),
  };
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides });
  assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
  assert.equal(resultado.fase, 'VerificacaoManual');
  assert.equal(resultado.tdd.vermelhoConfirmado, false);
  const custo = estimar({ perfil: ARGS.perfil, unidades: 1, iteracoes: 1, testesExecutaveis: false });
  assert.deepEqual(chamadas.slice(0, custo.fixas.length).map(c => c.label), custo.fixas);
  assert.equal(custo.chamadasAoFecharNaIteracao, chamadas.length);
  assert.deepEqual(resultado.validacaoFinal, { impressao: IMP_D, comandos: ['npm test'], verde: true, reaproveitada: false, excluidos: ['docs/plans/spec.md'], excluidosNaoRastreados: [] });
  const manual = await rodar({ args: { ...ARGS, perfil: 'balanceado', orcamentoChamadas: 9 },
    overrides: { ...falhasPorCaso([]), ...overrides } });
  assert.equal(manual.resultado.fase, 'VerificacaoManual');
  assert.equal(manual.chamadas.length, 9);
});

test('R12: escalada na implementação depois de continuidade autorizada traz o bloco tdd', async () => {
  const { resultado } = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: {
    ...specCom(['C1'], preserva('C1')),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [controle('C1')] }),
    'tdd:vermelho': vermelhoCom([true]),
    'impl:': () => ({ status: 'bloqueada', resumo: 'decisão', escada: [], consulta: { contexto: 'c', decisaoNecessaria: 'd', opcoes: ['a'] } }),
    'consulta:': () => ({ decisao: 'x', porque: 'a SPEC não diz', furoNaSpec: true }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Implementar');
  assert.ok(resultado.tdd, 'a escalada traz o bloco tdd');
  assert.equal(resultado.tdd.continuidade.autorizacoes.length, 1);
  assert.equal(resultado.tdd.vermelhoConfirmado, false);
});

// ── 2026-11-02 (2.6.0): porte da outra implementação da 2.5 por cima desta ─────────────────────
// Cada caso abaixo trava um cenário em que a 2.5.0 deixava passar (ou parava sem dizer por quê) e
// cita o item da comparação. Onde as duas implementações faziam a mesma coisa, ficou a desta.

// args-relatorio-1: perfil normalizado; desconhecido é erro antes de qualquer agente.
test('ar1: perfil com acento ou caixa é normalizado e roda as três lentes do máximo', async () => {
  for (const perfil of ['Máximo', 'MAXIMO', ' maximo ']) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil } });
    assert.equal(resultado.status, 'verde', perfil);
    for (const l of ['rev:corretude:i1', 'rev:seguranca-bordas:i1', 'rev:ponytail-arquitetura:i1']) assert.ok(chamadas.some((c) => c.label === l), `${perfil}: faltou ${l}`);
  }
});

test('ar1: perfil desconhecido ou herdado do protótipo é erro de args, sem cair no econômico', async () => {
  for (const perfil of ['maximum', 'balanced', 'constructor', 'toString', '__proto__']) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil } });
    assert.equal(resultado.status, 'erro', perfil);
    assert.equal(resultado.fase, 'Args');
    assert.match(resultado.detalhe, /perfil desconhecido/);
    assert.equal(chamadas.length, 0);
  }
});

// retomada-excecao-1 / args-relatorio-4: decisão do dono (2026-11-02), exceção humana só no máximo.
test('re1: autorização em perfil econômico ou balanceado é erro de args antes de qualquer agente', async () => {
  for (const perfil of ['economico', 'balanceado', 'Balanceado']) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil, autorizacoesTdd: [AUT] } });
    assert.equal(resultado.status, 'erro', perfil);
    assert.equal(resultado.fase, 'Args');
    assert.equal(resultado.acao, 'reinvocar em run novo com perfil maximo');
    assert.match(resultado.detalhe, /perfil maximo/);
    assert.equal(chamadas.length, 0);
  }
});

test('re1: autorização em perfil máximo (inclusive "Máximo") fecha verde revisada pelas três lentes', async () => {
  for (const perfil of ['maximo', 'Máximo']) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil, autorizacoesTdd: [AUT] }, overrides: {
      ...specCom(['C1'], preserva('C1')),
      'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [controle('C1')] }),
      'tdd:vermelho': vermelhoCom([true]),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.deepEqual(chamadas.filter((c) => c.label.startsWith('rev:')).map(label), ['rev:corretude:i1', 'rev:seguranca-bordas:i1', 'rev:ponytail-arquitetura:i1']);
  }
});

test('re1: rebaseline não exige perfil máximo (a regra é só da exceção humana)', async () => {
  const { resultado } = await rodar({ args: { ...ARGS, perfil: 'economico', rebaselineTdd: REB }, overrides: REBASE_OK });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
});

// retomada-excecao-2 / args-relatorio-3: citação literal, motivo e chaves desconhecidas.
test('re2: a citação literal e o motivo da autorização vão para a continuidade do relatório', async () => {
  const { resultado } = await rodar({ args: { ...MAX, autorizacoesTdd: [{ ...AUT, motivo: 'controle de comportamento existente' }] }, overrides: {
    ...specCom(['C1'], preserva('C1')),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [controle('C1')] }),
    'tdd:vermelho': vermelhoCom([true]),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  const [aut] = resultado.tdd.continuidade.autorizacoes;
  assert.equal(aut.autorizacao, AUT.autorizacao);
  assert.equal(aut.motivo, 'controle de comportamento existente');
});

test('ar3: chave desconhecida no rebaseline ou na validação anterior é erro de args, nomeando o campo', async () => {
  for (const [ruim, campo] of [
    [{ ...REB, criterioExtra: 1 }, /rebaselineTdd\.criterioExtra/],
    [{ ...REB, validacaoAnteriror: REB_VAL.validacaoAnterior }, /validacaoAnteriror/],
    [{ ...REB_VAL, validacaoAnterior: { ...REB_VAL.validacaoAnterior, excluidosDaImpressao: [] } }, /validacaoAnterior\.excluidosDaImpressao/],
    [{ ...REB_VAL, validacaoAnterior: { ...REB_VAL.validacaoAnterior, reaproveitada: 'sim' } }, /malformado/],
    [{ ...REB_VAL, validacaoAnterior: { ...REB_VAL.validacaoAnterior, excluidosNaoRastreados: 'docs/pendencias.md' } }, /malformado/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, rebaselineTdd: ruim } });
    assert.equal(resultado.status, 'erro', JSON.stringify(ruim));
    assert.equal(resultado.fase, 'Args');
    assert.match(resultado.detalhe, campo);
    assert.equal(chamadas.length, 0);
  }
});

test('ar3: o validacaoFinal de um run verde, inteiro, volta como validacaoAnterior e é reaproveitado', async () => {
  const primeiro = await rodar({ args: ARGS, overrides: { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), impressaoWorktree: IMP_C }) } });
  assert.equal(primeiro.resultado.status, 'verde');
  const segundo = await rodar({ args: { ...ARGS, rebaselineTdd: { ...REB, validacaoAnterior: primeiro.resultado.validacaoFinal } }, overrides: { ...REBASE_OK, 'impressao:': () => ({ impressao: IMP_C }) } });
  assert.equal(segundo.resultado.status, 'verde', JSON.stringify(segundo.resultado));
  assert.equal(segundo.resultado.validacoesReaproveitadas.length, 1);
  assert.equal(segundo.resultado.validacaoFinal.reaproveitada, true);
  // O validacaoFinal de um run que JÁ reaproveitou (reaproveitada: true) também volta.
  const terceiro = await rodar({ args: { ...ARGS, rebaselineTdd: { ...REB, validacaoAnterior: segundo.resultado.validacaoFinal } }, overrides: { ...REBASE_OK, 'impressao:': () => ({ impressao: IMP_C }) } });
  assert.equal(terceiro.resultado.status, 'verde', JSON.stringify(terceiro.resultado));
  assert.equal(terceiro.resultado.validacoesReaproveitadas.length, 1);
});

// args-relatorio-5: o modelo do relatório é o pedido, não o observado.
test('ar5: a nota de modelo pedido acompanha também o desfecho de erro', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'spec:validar': () => null } });
  assert.equal(resultado.status, 'erro');
  assert.match(resultado.modelos.nota, /pedido ao runtime/);
  assert.match(resultado.modelos.nota, /CLAUDE_CODE_SUBAGENT_MODEL_FORCE/);
});

// portao-tdd-1: o tipo do critério vem da coluna Tipo da SPEC, não do operário.
test('pt1: controle verde num critério que a SPEC diz ser de reprodução bloqueia como tipo divergente, antes de medir', async () => {
  const { resultado, chamadas } = await rodar({ semResposta: ['recoleta:tipos:tdd'], args: ARGS, overrides: {
    ...specCom(['C1', 'C2']),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
    'tdd:vermelho': vermelhoCom([false], [true]),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
  assert.equal(resultado.motivo, 'tipo-divergente');
  assert.match(resultado.detalhe, /C2 \(SPEC: reprodução/);
  assert.match(resultado.acao, /coluna Tipo/);
  assert.match(resultado.acao, /\(R\)/, 'diz que o sufixo no texto do critério não é lido');
  assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
});

test('pt1: recoleta só a declaração de tipo e mede os mesmos testes antes de abrir o portão', async () => {
  const recoleta = 'recoleta:tipos:tdd';
  const opcoes = {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), repro('C2')] }),
  };
  for (const resposta of [null, { tipos: { T2: 'reproducao' } }, { tipos: { T2: 'preservacao', T1: 'preservacao' } }]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...opcoes, [recoleta]: () => resposta } });
    assert.equal(resultado.motivo, 'tipo-divergente');
    assert.match(resultado.detalhe, /C2 \(SPEC: preservação/);
    assert.equal(chamadas.filter(c => c.label === recoleta).length, 1);
    assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho'));
  }

  for (const controlePassou of [true, false]) {
    const declaracao = opcoes['tdd:portao']();
    declaracao.testes[1].path = TESTE + ':12:3';
    const original = structuredClone(declaracao);
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      ...opcoes, 'tdd:portao': () => declaracao, [recoleta]: () => ({ tipos: { T2: 'preservacao' } }),
      'tdd:vermelho': vermelhoCom([false], [controlePassou]),
      'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(structuredClone(LEGACY_INVENTORY)) }),
    } });
    assert.deepEqual(declaracao, original, 'o replay conserva o path com sufixo e o tipo que o operário declarou');
    const pedido = chamadas.find(c => c.label === recoleta);
    assert.equal(pedido.opts.agentType, 'odin:revisor');
    assert.deepEqual(pedido.opts.schema.required, ['tipos']);
    assert.ok(pedido.prompt.includes(repro('C2').comando));
    assert.match(pedido.prompt, /não edite/i);
    assert.equal(chamadas.filter(c => c.label === 'tdd:portao').length, 1);
    assert.equal(chamadas.filter(c => c.label === 'tdd:vermelho').length, 1);
    assert.equal(resultado.status, controlePassou ? 'verde' : 'bloqueado', JSON.stringify(resultado));
    if (!controlePassou) assert.equal(resultado.motivo, 'controle-vermelho');
    assert.deepEqual(resultado.tdd.execucoes.map(e => [e.teste, e.criterio, e.tipo, e.comando]), [
      ['T1', 'C1', 'reproducao', repro('C1').comando], ['T2', 'C2', 'preservacao', repro('C2').comando],
    ]);
  }

  // A emenda inversa também continua subordinada ao vermelho independente.
  for (const nasceuVerde of [true, false]) {
    const { resultado } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [controle('C1')] }),
      [recoleta]: () => ({ tipos: { T1: 'reproducao' } }), 'tdd:vermelho': vermelhoCom([nasceuVerde]),
    } });
    assert.equal(resultado.status, nasceuVerde ? 'bloqueado' : 'verde', JSON.stringify(resultado));
    if (nasceuVerde) assert.equal(resultado.motivo, 'sem-vermelho');
  }

  const ambiguo = await rodar({ args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [controle('C1'), controle('C1', TESTE, 'borda')] }),
  } });
  assert.equal(ambiguo.resultado.motivo, 'tipo-divergente');
  assert.ok(!ambiguo.chamadas.some(c => c.label === recoleta || c.label === 'tdd:vermelho'));
});

test('pt1: controle extra dentro de um critério de reprodução continua permitido', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C1', TESTE, 'C2')] }),
    'tdd:vermelho': vermelhoCom([false], [true]),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
});

test('pt1: preflight sem mapa de tipos completo e válido é erro na fase Spec, antes do agente da SPEC', async () => {
  for (const tipos of [undefined, {}, { C1: 'controle' }, ['reproducao'], { C1: 'reproducao', C9: 'reproducao' }]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'spec:ids': () => ({ ok: true, ids: ['C1'], erros: [], verificacoesComplementares: {}, tipos }) } });
    assert.equal(resultado.status, 'erro', JSON.stringify(tipos));
    assert.equal(resultado.fase, 'Spec');
    assert.match(resultado.detalhe, /tipos/);
    assert.ok(!chamadas.some((c) => c.label === 'spec:validar' || c.label === 'tdd:portao'));
  }
});

test('pt1: o preflight exige tipos no schema e o prompt do portão mostra o Tipo de cada critério', async () => {
  let prompt = '';
  const { chamadas } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': (_o, _c, p) => { prompt = p; return { vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }; },
    'tdd:vermelho': vermelhoCom([false], [true]),
  } });
  const ids = chamadas.find((c) => c.label === 'spec:ids');
  assert.ok(ids.opts.schema.required.includes('tipos'));
  assert.deepEqual(ids.opts.schema.properties.tipos.additionalProperties.enum, ['reproducao', 'preservacao']);
  assert.match(prompt, /C1 \[reprodução\]/);
  assert.match(prompt, /C2 \[preservação\]/);
  assert.match(prompt, /não o reclassifique/);
});

// portao-tdd-3: comando que não isola o caso em arquivo compartilhado.
test('pt3: variante trivial do mesmo comando (./ ou espaços) conta como comando repetido, antes de medir', async () => {
  for (const [a, b] of [
    [`node --test ${TESTE}`, `node --test ./${TESTE}`],
    [`node --test ${TESTE}`, `node  --test   ${TESTE} `],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      ...specCom(['C1', 'C2'], preserva('C2')),
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1'), comando: a }, { ...controle('C2'), comando: b }] }),
    } });
    assert.equal(resultado.status, 'bloqueado', `${a} | ${b}`);
    assert.match(resultado.detalhe, /comando repetido/);
    assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
  }
});

test('pt3: controle vermelho que divide o arquivo com uma reprodução manda conferir o isolamento, não reclassificar', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2')] }),
    'tdd:vermelho': vermelhoCom([false], [false]),
  } });
  assert.equal(resultado.motivo, 'controle-vermelho');
  assert.match(resultado.detalhe, /T2 divide tests\/a\.test\.js com a reprodução T1/);
  assert.match(resultado.acao, /isola o caso/);
  assert.match(resultado.acao, /já está quebrado/, 'se isola, a causa continua sendo comportamento quebrado');
  assert.doesNotMatch(resultado.acao, /mal classificada/);
});

test('pt3: controle vermelho sozinho no arquivo não fala de isolamento nem manda o operário reclassificar', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2', 'tests/b.test.js')] }),
    'tdd:vermelho': vermelhoCom([false], [false]),
  } });
  assert.equal(resultado.motivo, 'controle-vermelho');
  assert.doesNotMatch(resultado.acao, /isola o caso|mal classificada/);
  assert.match(resultado.acao, /Tipo é da SPEC/);
});

// portao-tdd-4 e portao-tdd-5: o "não" do operário com testes não para antes de medir.
const NAO = (problemas, testes = [repro('C1')], extra = {}) => ({ 'tdd:portao': () => ({ vermelhoConfirmado: false, testes, problemas, ...extra }) });

test('pt4: operário diz não e a medição acha reprodução verde: o motivo é o medido, com relatório', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...NAO(['teste passou']), 'tdd:vermelho': vermelhoCom([true]) } });
  assert.ok(chamadas.some((c) => c.label === 'tdd:vermelho'), 'a execução independente roda');
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.ok(resultado.tdd, 'o desfecho medido traz o relatório');
  assert.match(resultado.detalhe, /teste passou/, 'o relato do operário vai junto');
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('pt4: operário diz não e a medição acha infra: evidência inválida, não o "não" genérico', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { ...NAO(['falha estranha']), 'tdd:vermelho': vermelhoCom([false, 'infra']) } });
  assert.equal(resultado.motivo, 'evidencia-invalida');
  assert.match(resultado.detalhe, /falha estranha/);
});

test('pt4: operário diz não e a medição acha vermelho válido: não confirmado depois de medir, sem empurrar autorização', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: NAO(['falha pelo motivo errado']) });
  assert.ok(chamadas.some((c) => c.label === 'tdd:vermelho'));
  assert.equal(resultado.motivo, 'nao-confirmado');
  assert.ok(resultado.tdd);
  assert.match(resultado.detalhe, /mediu vermelho válido/);
  assert.doesNotMatch(resultado.detalhe, /nada foi medido/);
  assert.doesNotMatch(resultado.acao, /autorizacoesTdd/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('pt4: sem teste a medir, o "não" para antes da execução independente, com ou sem exceção', async () => {
  for (const args of [ARGS, { ...MAX, autorizacoesTdd: [AUT] }]) {
    const { resultado, chamadas } = await rodar({ args, overrides: NAO(['não consegui escrever o teste'], []) });
    assert.equal(resultado.motivo, 'nao-confirmado', JSON.stringify(args));
    assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
    assert.equal(resultado.tdd, undefined, 'nada foi medido');
  }
});

test('pt4: relato de import do operário com medição verde manda reconciliar antes de oferecer autorização', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { ...NAO(['Cannot find module ../src/a.js']), 'tdd:vermelho': vermelhoCom([true]) } });
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.match(resultado.acao, /^o operário não confirmou o vermelho e a medição não mostra o que ele relatou: reconcilie primeiro/);
  assert.ok(resultado.acao.indexOf('autorizacoesTdd') > resultado.acao.indexOf('reconcilie'), 'autorização só depois de reconciliar');
});

test('pt4: bloqueio estrutural depois do "não" leva o relato do operário', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: NAO(['não isolei o caso'], [{ ...repro('C1'), comando: 'node --test tests/outro.test.js' }]) });
  assert.equal(resultado.status, 'bloqueado');
  assert.match(resultado.detalhe, /não roda o próprio arquivo/);
  assert.match(resultado.detalhe, /não isolei o caso/);
});

test('pt5: o "não" com implementação já presente manda primeiro não reverter, antes de cortar ou reescrever', async () => {
  const honesto = NAO(['C1 já está implementado em src/a.js'], [repro('C1')], { implementacaoAnterior: { detectada: true, evidencias: ['src/a.js'] } });
  const medido = await rodar({ args: ARGS, overrides: honesto });
  assert.equal(medido.resultado.motivo, 'nao-confirmado');
  const semTeste = await rodar({ args: ARGS, overrides: NAO(['C1 já está implementado em src/a.js'], []) });
  for (const { resultado } of [medido, semTeste]) {
    const naoReverta = resultado.acao.search(/NÃO reverta nem faça stash/);
    assert.ok(naoReverta >= 0, resultado.acao);
    assert.ok(naoReverta < resultado.acao.search(/cortar|reescrever/), resultado.acao);
    assert.match(resultado.acao, /rebaselineTdd/);
    assert.match(resultado.acao, /vermelhoNaBase/);
  }
  assert.deepEqual(medido.resultado.tdd.declaracaoDoOperario, { vermelhoConfirmado: false, problemas: ['C1 já está implementado em src/a.js'] });
});

// portao-tdd-6 / args-relatorio-9: erro de hashes da base depois da medição leva o relatório.
const HASH_SEM_CONFERENCIA = `${'a'.repeat(64)}-00000000`;
const BASE_RUIM = (resultados = [[false]]) => ({
  'tdd:vermelho': (o) => ({ ...vermelhoCom(...resultados)(o), hashesDosTestes: { [TESTE]: HASH_SEM_CONFERENCIA } }),
  'tdd:hashes': () => ({ hashesDosTestes: { [TESTE]: HASH_SEM_CONFERENCIA } }),
});

test('pt6: base de hashes que não confere nem na recoleta sai com o relatório do que foi medido', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: BASE_RUIM() });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'TDD');
  assert.deepEqual(resultado.tdd.violacoes, []);
  assert.equal(resultado.tdd.vermelhoConfirmado, true);
  assert.equal(resultado.tdd.reproducoes.length, 1);
});

test('pt6: o erro de hashes da base depois de autorização ou rebaseline não perde a continuidade', async () => {
  const aut = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: { ...specCom(['C1'], preserva('C1')), ...NAO([], [controle('C1')]), ...BASE_RUIM([[true]]) } });
  assert.equal(aut.resultado.status, 'erro');
  assert.equal(aut.resultado.tdd.continuidade.autorizacoes.length, 1);
  const reb = await rodar({ args: { ...ARGS, rebaselineTdd: REB }, overrides: { ...NAO([]), ...BASE_RUIM([[true]]) } });
  assert.equal(reb.resultado.status, 'erro');
  assert.deepEqual(reb.resultado.tdd.continuidade.rebaseline.criteriosCobertos, ['C1']);
});

test('pt6: antes da medição (execução nula ou incompleta) o erro não inventa relatório', async () => {
  for (const vermelho of [() => null, () => ({ execucoes: [], hashesDosTestes: { [TESTE]: HASH_A }, alteracoes: ALTERACOES })]) {
    const { resultado } = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': vermelho } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.tdd, undefined);
  }
});

// portao-tdd-7: a declaração do operário fica no relatório mesmo quando o run segue.
test('pt7: a ressalva do operário vai para o relatório no verde com rebaseline, com autorização e sem exceção', async () => {
  const ressalva = 'não exercita o caso de borda X';
  const casos = [
    [{ ...ARGS, rebaselineTdd: REB }, { ...NAO([ressalva]), 'tdd:vermelho': vermelhoCom([true]) }, false],
    [{ ...MAX, autorizacoesTdd: [AUT] }, { ...specCom(['C1'], preserva('C1')), ...NAO([ressalva], [controle('C1')]), 'tdd:vermelho': vermelhoCom([true]) }, false],
    [ARGS, { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], problemas: [ressalva] }) }, true],
  ];
  for (const [args, overrides, confirmado] of casos) {
    const { resultado } = await rodar({ args, overrides });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.deepEqual(resultado.tdd.declaracaoDoOperario, { vermelhoConfirmado: confirmado, problemas: [ressalva] });
  }
});

// portao-tdd-8: o resultado medido de cada teste no portão fica no relatório.
test('pt8: o relatório verde guarda o vermelho medido de cada teste, com o comando', async () => {
  const { resultado } = await rodar({ args: ARGS });
  assert.equal(resultado.status, 'verde');
  const [e] = resultado.tdd.execucoes;
  assert.equal(e.teste, 'T1');
  assert.equal(e.criterio, 'C1');
  assert.equal(e.tipo, 'reproducao');
  assert.equal(e.exitZero, false);
  assert.equal(e.tipoFalha, 'assercao');
  assert.equal(e.casos, 1);
  assert.match(e.resumo, /AssertionError/);
  assert.match(e.comando, /--test-name-pattern=C1/);
});

test('pt8: com autorização sobre controle verde, o relatório guarda o que foi observado', async () => {
  const { resultado } = await rodar({ args: { ...MAX, autorizacoesTdd: [AUT] }, overrides: { ...specCom(['C1'], preserva('C1')), ...NAO([], [controle('C1')]), 'tdd:vermelho': vermelhoCom([true]) } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.tdd.execucoes.map((e) => [e.teste, e.exitZero, e.tipoFalha, e.casos, e.resumo]), [['T1', true, 'nenhuma', 1, 'ok']]);
});

// retomada-excecao-5: cobrir um critério não desliga o "não" sobre outro.
test('re5: exceção ou rebaseline que cobre C2 não desliga o "não" do operário sobre C1', async () => {
  const comum = { ...specCom(['C1', 'C2']), ...NAO(['C1 falha pelo motivo errado: a fixture de entrada não existe'], [repro('C1'), repro('C2')]), 'tdd:vermelho': vermelhoCom([false], [true]) };
  for (const args of [{ ...MAX, autorizacoesTdd: [{ ...AUT, criterios: ['C2'] }] }, { ...ARGS, rebaselineTdd: { ...REB, criteriosAprovados: ['C2'] } }]) {
    const { resultado, chamadas } = await rodar({ args, overrides: comum });
    assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
    assert.equal(resultado.motivo, 'nao-confirmado');
    assert.match(resultado.detalhe, /cobre C2; o não vale para C1/);
    assert.match(resultado.detalhe, /fixture de entrada/);
    assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
  }
});

test('re5: com o vermelho confirmado fora do escopo, a mesma exceção segue verde, e o prompt nomeia o escopo', async () => {
  let prompt = '';
  const { resultado } = await rodar({ args: { ...MAX, autorizacoesTdd: [{ ...AUT, criterios: ['C2'] }] }, overrides: {
    ...specCom(['C1', 'C2']),
    'tdd:portao': (_o, _c, p) => { prompt = p; return { vermelhoConfirmado: true, testes: [repro('C1'), repro('C2')] }; },
    'tdd:vermelho': vermelhoCom([false], [true]),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(resultado.tdd.continuidade.autorizacoes[0].criteriosCobertos, ['C2']);
  assert.match(prompt, /escopo da exceção humana ou do rebaseline deste run: C2\./);
  assert.match(prompt, /ainda precisa falhar por asserção/);
  const semExcecao = await rodar({ args: ARGS, overrides: { 'tdd:portao': (_o, _c, p) => { prompt = p; return DEFAULTS['tdd:portao'](); } } });
  assert.equal(semExcecao.resultado.status, 'verde');
  assert.doesNotMatch(prompt, /escopo da exceção/);
});

// retomada-excecao-7 e -8: implementação anterior ao portão medida por git; SPEC, apoio e pendências fora.
const ALTERADO = (alterados, extra = {}) => ({ comparadoCom: 'HEAD', alterados, adicionados: [TESTE], ...extra });
const VERDE_COM = (alteracoes) => ({ 'tdd:vermelho': (o) => ({ ...vermelhoCom([true])(o), alteracoes }) });

test('re7: reprodução verde com arquivo de produção alterado antes do portão é implementação preexistente, sem reverter', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: VERDE_COM(ALTERADO([TESTE, 'src/a.js'])) });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'implementacao-preexistente');
  assert.match(resultado.acao, /NÃO reverta/);
  assert.match(resultado.acao, /baseRef/);
  assert.match(resultado.acao, /vermelhoNaBase/);
  assert.deepEqual(resultado.tdd.implementacaoPreexistente, { detectada: true, comparadoCom: 'HEAD', arquivos: ['src/a.js'] });
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
});

test('re7: reprodução verde sem nada alterado fora dos testes continua sendo sem vermelho', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: VERDE_COM(ALTERADO([TESTE])) });
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.equal(resultado.tdd.implementacaoPreexistente.detectada, false);
});

test('re7: helper de alterações que falhou deixa a detecção indeterminada, nunca "nada mudou"', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: VERDE_COM({ comparadoCom: 'HEAD', alterados: [], adicionados: [], erro: 'fatal: not a git repository' }) });
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.equal(resultado.tdd.implementacaoPreexistente.detectada, null);
  assert.match(resultado.tdd.implementacaoPreexistente.erro, /not a git repository/);
});

test('re7: a execução independente exige alterações no schema e roda o helper contra a base quando há baseRef', async () => {
  for (const [args, esperado] of [[ARGS, new RegExp(`inspecionar-git\\.mjs' alteracoes '${SHA_ORIGEM_FIXTURE}'`)], [{ ...ARGS, baseRef: SHA_BASE }, new RegExp(`inspecionar-git\\.mjs' alteracoes '${SHA_BASE}'`)]]) {
    let prompt = '';
    const { chamadas } = await rodar({ args, overrides: { 'tdd:vermelho': (o, _c, p) => { prompt = p; return DEFAULTS['tdd:vermelho'](o); } } });
    const v = chamadas.find((c) => c.label === 'tdd:vermelho');
    assert.ok(v.opts.schema.required.includes('alteracoes'));
    assert.deepEqual(v.opts.schema.properties.alteracoes.required, ['alterados', 'adicionados']);
    // A resposta de falha que o prompt pede (listas vazias e erro) cabe no schema: senão o agente
    // volta nulo e a detecção indeterminada vira erro TDD.
    assert.match(prompt, /Se o comando falhar, devolva alterados e adicionados vazios e a\s+mensagem em erro/);
    assert.ok(v.opts.schema.properties.alteracoes.required.every((k) => Object.hasOwn({ alterados: [], adicionados: [], erro: 'x' }, k)));
    assert.match(prompt, esperado);
  }
});

test('re7: no rebaseline, o que o git mediu fica ao lado da declaração, sem reclassificar critério', async () => {
  const sem = await rodar({ args: { ...ARGS, rebaselineTdd: REB }, overrides: { ...REBASE_OK, ...VERDE_COM(ALTERADO([TESTE])) } });
  const reb = sem.resultado.tdd.continuidade.rebaseline.implementacaoAnterior;
  assert.deepEqual(reb.criterios, ['C1']);
  assert.equal(reb.detectadaPorGit, false);
  const com = await rodar({ args: { ...ARGS, rebaselineTdd: REB }, overrides: { ...REBASE_OK, ...VERDE_COM(ALTERADO([TESTE, 'src/a.js'])) } });
  assert.equal(com.resultado.status, 'verde');
  assert.equal(com.resultado.tdd.continuidade.rebaseline.implementacaoAnterior.detectadaPorGit, true);
  assert.deepEqual(com.resultado.tdd.continuidade.rebaseline.implementacaoAnterior.arquivos, ['src/a.js']);
});

test('re8: SPEC, apoio do portão e arquivo de pendências não contam como implementação anterior', async () => {
  const alterados = [TESTE, ARGS.specPath, 'tests/helpers/f.js', 'docs/pendencias.md'];
  const apoio = { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: ['tests/helpers/f.js', `./${TESTE}`] }) };
  // Pendências não rastreadas: o helper as lista em alterados e em adicionados (a base não as tem).
  const naoRastreadas = ALTERADO(alterados, { adicionados: [TESTE, 'docs/pendencias.md'] });
  const ok = await rodar({ args: { ...ARGS, pendenciasPath: '/workspace/docs/pendencias.md' }, overrides: { ...apoio, ...VERDE_COM(naoRastreadas) } });
  assert.equal(ok.resultado.motivo, 'sem-vermelho');
  assert.equal(ok.resultado.tdd.implementacaoPreexistente.detectada, false);
  assert.deepEqual(ok.resultado.tdd.apoio, ['tests/helpers/f.js'], 'o teste da SPEC não é apoio');
  const semPendencias = await rodar({ args: ARGS, overrides: { ...apoio, ...VERDE_COM(naoRastreadas) } });
  assert.equal(semPendencias.resultado.motivo, 'implementacao-preexistente');
  assert.deepEqual(semPendencias.resultado.tdd.implementacaoPreexistente.arquivos, ['docs/pendencias.md']);
});

test('re8: pendenciasPath que a base já tem (rastreado, fora de adicionados) conta como implementação anterior', async () => {
  // O cenário da revisão: unidade com área src/, pendenciasPath src/a.js, src/a.js alterado antes do portão.
  const spec = { 'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'u', arquivos: 'src/', criterios: ['C1'] }] }) };
  for (const pendenciasPath of ['src/a.js', 'package.json']) {
    const { resultado } = await rodar({ args: { ...ARGS, pendenciasPath }, overrides: { ...spec, ...VERDE_COM(ALTERADO([TESTE, pendenciasPath])) } });
    assert.equal(resultado.motivo, 'implementacao-preexistente', `${pendenciasPath}: ${JSON.stringify(resultado.tdd && resultado.tdd.implementacaoPreexistente)}`);
    assert.deepEqual(resultado.tdd.implementacaoPreexistente.arquivos, [pendenciasPath]);
  }
});

test('re8: apoio declarado num arquivo de unidade é produção e bloqueia antes de medir', async () => {
  for (const [arquivos, apoio] of [['src/a.js', 'src/a.js'], ['src/', 'src/helper.js'], ['`src/a.js`, src/b.js', 'src/b.js']]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'u1', arquivos, criterios: ['C1'] }] }),
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: [apoio] }),
    } });
    assert.equal(resultado.status, 'bloqueado', `${arquivos} | ${apoio}`);
    assert.match(resultado.detalhe, /apoio do portão declarado em arquivo de unidade/);
    assert.ok(!chamadas.some((c) => c.label === 'tdd:vermelho'));
  }
});

test('re8: pendenciasPath fora do workspace ou que não é arquivo é erro de args antes de qualquer agente', async () => {
  for (const pendenciasPath of ['../outro/p.md', '/fora/p.md', '.', 'docs/', '', 42, 'a:b.md', 'x/.git/p.md']) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, pendenciasPath } });
    assert.equal(resultado.status, 'erro', JSON.stringify(pendenciasPath));
    assert.equal(resultado.fase, 'Args');
    assert.equal(chamadas.length, 0);
  }
  const { resultado } = await rodar({ args: { ...ARGS, pendenciasPath: './docs/pendencias.md' } });
  assert.equal(resultado.status, 'verde');
});

// retomada-excecao-9: vermelho medido numa cópia descartável da base, sem reverter a worktree.
const DIR_COPIA = '/tmp/odin-base-Ab123c';
const VINCULO = { idEvidencia: ID_EVIDENCIA, origem: 'evento do runner T1', dir: DIR_COPIA, sha: SHA_BASE, hashesDosTestes: { [TESTE]: HASH_A } };
const BASE = { ...ARGS, baseRef: SHA_BASE, vermelhoNaBase: true, vinculoExecucaoTdd: VINCULO };
// Na base, a cópia e `alteracoes` devolvem o sha da baseRef (SHA_BASE, acima): o controlador
// confere os dois contra ela (decisão 13, furo 3; igualdade exata desde a decisão 24).
const naCopia = (resultados, { hashes = HASH_A, sha = SHA_BASE, alteracoes = { comparadoCom: SHA_BASE, sha: SHA_BASE, alterados: [TESTE, 'src/a.js'], adicionados: [TESTE] }, removida = true } = {}) => (o) => ({
  ...vermelhoCom(...resultados)(o), alteracoes,
  copiaBase: { dir: DIR_COPIA, sha, hashesDosTestes: { [TESTE]: hashes }, removida, vinculados: [] },
});

test('re9: retomada com vermelho na base mede numa cópia, fecha verde sem continuidade e sem pedir reversão', async () => {
  const prompts = {};
  const { resultado, chamadas } = await rodar({ args: BASE, overrides: {
    'tdd:portao': (_o, _c, p) => { prompts.portao = p; return { vermelhoConfirmado: true, testes: [repro('C1')], problemas: ['C1 já passa aqui; vermelho medido na base'] }; },
    'tdd:vermelho': (o, _c, p) => { prompts.vermelho = p; return naCopia([[false]])(o); },
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.tdd.continuidade, null, 'vermelho medido na base é vermelho válido, não exceção');
  assert.equal(resultado.tdd.modo, 'base');
  assert.equal(resultado.tdd.baseRef, SHA_BASE);
  assert.deepEqual(resultado.tdd.copia, { dir: DIR_COPIA, sha: SHA_BASE, vinculados: [], removida: true, origemDaExecucao: VINCULO.origem, origemDosHashes: 'stdout de criação conferido pelo executor em ' + VINCULO.origem });
  assert.match(prompts.portao, /NÃO deve ser revertida/);
  assert.match(prompts.vermelho, new RegExp(`copia-base\\.mjs' criar '${SHA_BASE}' '\\["tests\\/a\\.test\\.js"\\]'`));
  assert.match(prompts.vermelho, /remover <dir>/);
  const v = chamadas.find((c) => c.label === 'tdd:vermelho');
  assert.ok(v.opts.schema.required.includes('copiaBase'));
  assert.ok(v.opts.schema.properties.execucoes.items.properties.moduloAusente, 'o mecânico pode relatar o módulo ausente na base');
  assert.ok(!chamadas.some(c => c.label === 'recoleta:hashes-copia:tdd'));
  // Mesmo com hashes íntegros, somente os eventos do pedido original identificam a cópia.
  for (const [vinculo, dir] of [
    [undefined, DIR_COPIA],
    [{ ...VINCULO, idEvidencia: 'bbbbbbbb-bbbb-4ccc-addd-eeeeeeeeeeee' }, DIR_COPIA],
    [{ ...VINCULO, origem: '' }, DIR_COPIA],
    [{ ...VINCULO, dir: '../odin-base-Ab123c' }, '../odin-base-Ab123c'],
  ]) {
    const tentativa = await rodar({ args: { ...BASE, vinculoExecucaoTdd: vinculo }, overrides: {
      'tdd:vermelho': o => {
        const medicao = naCopia([[false]])(o);
        medicao.copiaBase.dir = dir;
        return medicao;
      },
    } });
    assert.equal(tentativa.resultado.status, 'erro');
    assert.equal(tentativa.resultado.fase, 'TDD');
    assert.equal(tentativa.resultado.tdd.copia, null);
    assert.ok(!tentativa.chamadas.some(c => c.label.startsWith('impl:') || c.label === 'recoleta:hashes-copia:tdd'));
  }
});

// Revisão adversarial do porte: na base o prompt definia vermelhoConfirmado duas vezes (a regra
// genérica de asserção e "prontos e cobrindo os critérios") e o controlador descartava o "não".
// Com o import de módulo criado pela entrega contando como vermelho, o vermelho na base não mostra
// se o teste cobre o critério; o "não" do autor do teste é o sinal que sobra, e bloqueia.
test('re9: na base, o "não" do operário (testes não prontos ou sem cobrir o critério) bloqueia depois da medição', async () => {
  const naoPronto = ['o teste de C1 ainda não cobre o caso de borda X do critério; não ficou pronto'];
  for (const [nome, vermelho] of [
    ['vermelho por asserção na base', naCopia([[false]])],
    ['import de módulo que a entrega cria', (o) => { const r = naCopia([[false, 'infra', 0]], { alteracoes: { comparadoCom: SHA_BASE, sha: SHA_BASE, alterados: [TESTE, 'src/novo.js'], adicionados: [TESTE, 'src/novo.js'] } })(o); r.execucoes[0].moduloAusente = 'src/novo.js'; return r; }],
  ]) {
    const { resultado, chamadas } = await rodar({ args: BASE, overrides: { ...NAO(naoPronto), 'tdd:vermelho': vermelho } });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.motivo, 'nao-confirmado', nome);
    assert.match(resultado.detalhe, /caso de borda X/, nome);
    assert.equal(resultado.tdd.modo, 'base', nome);
    assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')), nome);
  }
  // Exceção humana que cobre o critério continua desligando o "não" sobre ele, também na base.
  const coberto = await rodar({ args: { ...BASE, perfil: 'maximo', autorizacoesTdd: [AUT] }, overrides: { ...NAO(naoPronto), 'tdd:vermelho': naCopia([[true]]) } });
  assert.equal(coberto.resultado.status, 'verde', JSON.stringify(coberto.resultado));
});

test('re9: na base, o prompt do portão define vermelhoConfirmado uma vez só: testes prontos e cobrindo os critérios', async () => {
  const prompts = {};
  for (const [modo, args] of [['base', BASE], ['worktree', ARGS]]) {
    await rodar({ args, overrides: { 'tdd:portao': (_o, _c, p) => { prompts[modo] = p; return { vermelhoConfirmado: true, testes: [repro('C1')] }; }, ...(modo === 'base' ? { 'tdd:vermelho': naCopia([[false]]) } : {}) } });
  }
  assert.equal((prompts.base.match(/vermelhoConfirmado=true/g) || []).length, 1, prompts.base);
  assert.match(prompts.base, /vermelhoConfirmado=true quando estiverem prontos e cobrirem os critérios/);
  assert.doesNotMatch(prompts.base, /SOMENTE se todas as reproduções falharam/);
  assert.doesNotMatch(prompts.base, /confirme: reprodução falha por asserção/);
  assert.match(prompts.worktree, /vermelhoConfirmado=true SOMENTE se todas as reproduções falharam por asserção/);
  assert.doesNotMatch(prompts.worktree, /quando estiverem prontos e cobrirem/);
});

// 4.0.3 (issue 231): a worktree também aceita o relato do módulo ausente, conferido por script.
test('re9: sem vermelhoNaBase o portão não fala de cópia e pede o especificador do módulo ausente', async () => {
  let prompt = '';
  const { chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: { 'tdd:vermelho': (o, _c, p) => { prompt = p; return DEFAULTS['tdd:vermelho'](o); } } });
  const v = chamadas.find((c) => c.label === 'tdd:vermelho');
  assert.ok(!v.opts.schema.required.includes('copiaBase'));
  assert.ok(v.opts.schema.properties.execucoes.items.properties.moduloAusente);
  assert.match(prompt, /especificador do import exatamente como aparece no erro/);
  assert.doesNotMatch(prompt, /copia-base/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:modulo-ausente'), 'sem relato de módulo ausente o script não roda');
  const validacao = chamadas.find((c) => c.label.startsWith('validar:'));
  assert.equal(validacao.opts.schema.properties.execucoes.items.properties.moduloAusente, undefined, 'na validação import ausente é erro');
});

test('296: na base, o pedido diz ao script se os testes Python usam uv run, e a pasta de dependência que mudou vai ao relatório', async () => {
  let prompt = '';
  const pedido = async (...pares) => {
    const testes = Array.from({ length: pares.length / 2 }, (_, i) => ({ ...repro('C1', pares[2 * i]), comando: pares[2 * i + 1] }));
    await rodar({ args: BASE, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes }), 'tdd:vermelho': (_o, _c, p) => { prompt = p; return null; } } });
    return /^.*copia-base\.mjs' criar .*$/m.exec(prompt)[0];
  };
  const PY = 'tests/test_a.py';
  assert.match(await pedido(PY, `uv run pytest ${PY} -k C1`), / --uv sim$/);
  assert.match(await pedido(PY, `uv run --no-sync pytest ${PY} -k C1`), / --uv nao$/, 'sem sincronizar, o uv usa o ambiente vinculado');
  assert.match(await pedido(PY, `.venv/bin/python -m pytest ${PY} -k C1`), / --uv nao$/);
  assert.match(await pedido(PY, `uv run pytest ${PY} -k C1`, 'tests/test_b.py', 'python -m pytest tests/test_b.py -k C1'), / --uv sim$/, 'basta um teste com uv run');
  assert.match(prompt, /Com uv run, o script não vincula o \.venv/);
  assert.match(prompt, /copie[^.]*vinculosAlterados/i, 'a remoção da cópia diz se a pasta do projeto mudou');
  assert.doesNotMatch(await pedido(TESTE, repro('C1').comando), /--uv/);

  const mudou = ['.venv/lib/python3.11/site-packages/loja.pth'];
  const { resultado, logs } = await rodar({ args: BASE, overrides: { 'tdd:vermelho': o => { const r = naCopia([[false]])(o); r.copiaBase.vinculosAlterados = mudou; return r; } } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(resultado.tdd.copia.vinculosAlterados, mudou);
  assert.ok(logs.some(l => l.includes(mudou[0]) && l.includes('uv sync')), logs.join('\n'));
});

test('re9: cópia da base que executou outros bytes de teste, ou sem hashes, é erro antes de implementar', async () => {
  for (const vermelho of [naCopia([[false]], { hashes: HASH_B }), (o) => { const r = naCopia([[false]])(o); delete r.copiaBase; return r; }]) {
    const { resultado, chamadas } = await rodar({ args: BASE, overrides: { 'tdd:vermelho': vermelho } });
    assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
    assert.equal(resultado.fase, 'TDD');
    assert.ok(resultado.tdd, 'o erro leva o que foi medido');
    assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')));
  }
});

// decisao-13, furo 3: no modo base o schema exigia copiaBase.sha, mas o controlador nunca o
// comparava com a base pedida. Uma cópia feita de outro commit era aceita, e o vermelho (ou a
// ausência dele) medido nela valia como medido na base. Decisão 24 do dono (2026-11-03): a
// baseRef é sempre o SHA completo, e o sha da cópia e o de `alteracoes`, quando vem, são IGUAIS a
// ela, sem diferença de caixa. A leitura por prefixo, que não separava dois commits com o mesmo
// prefixo quando `alteracoes` vinha sem sha, deixou de existir.
const SHA_OUTRO = `abc1234${'e'.repeat(33)}`; // mesmo prefixo de 7 caracteres da baseRef, outro commit
const altNaBase = (extra = {}) => ({ comparadoCom: SHA_BASE, alterados: [TESTE, 'src/a.js'], adicionados: [TESTE], ...extra });
const erroDeCopia = (resultado, chamadas, nome) => {
  assert.equal(resultado.status, 'erro', `${nome}: ${JSON.stringify(resultado)}`);
  assert.equal(resultado.fase, 'TDD', nome);
  assert.ok(resultado.tdd, `${nome}: o erro leva o relatório do que foi medido`);
  assert.equal(resultado.tdd.modo, 'base', nome);
  assert.equal(resultado.tdd.execucoes.length, 1, `${nome}: a execução medida na cópia fica no relatório`);
  assert.match(resultado.acao, /run novo com a mesma baseRef/, nome);
  assert.match(resultado.acao, /conferindo a cópia/, nome);
  assert.match(resultado.acao, /NÃO é revertida/, nome);
  assert.ok(!chamadas.some(c => c.label === 'recoleta:hashes-copia:tdd'), `${nome}: divergência de origem é terminal`);
  assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')), `${nome}: nada implementado`);
};

test('d13: na base, copiaBase.sha diferente do sha que alteracoes mediu para a mesma base é erro TDD, antes de qualquer diagnóstico', async () => {
  for (const [nome, resultados] of [['vermelho medido na cópia de outro commit', [[false]]], ['reprodução verde na cópia de outro commit', [[true]]]]) {
    const { resultado, chamadas } = await rodar({ args: BASE, overrides: { 'tdd:vermelho': naCopia(resultados, { sha: SHA_OUTRO }) } });
    erroDeCopia(resultado, chamadas, nome);
    assert.equal(resultado.tdd.copia, null, nome);
    assert.match(resultado.detalhe, new RegExp(`${SHA_OUTRO}.*${SHA_BASE}`), nome);
  }
});

test('d24: na base, copiaBase.sha diferente da baseRef completa é erro TDD, mesmo com alteracoes concordando com a cópia', async () => {
  const outro = 'f'.repeat(40);
  // A variante em maiúsculas trava a normalização: a baseRef chega em maiúsculas, vale em
  // minúsculas, e a cópia de outro commit continua parando.
  for (const [nome, args, alteracoes] of [
    ['alteracoes com o mesmo sha da cópia', BASE, altNaBase({ sha: outro })],
    ['alteracoes sem sha', BASE, altNaBase()],
    ['baseRef em maiúsculas e alteracoes com o mesmo sha da cópia', { ...BASE, baseRef: SHA_BASE.toUpperCase() }, altNaBase({ sha: outro })],
  ]) {
    const { resultado, chamadas } = await rodar({ args, overrides: { 'tdd:vermelho': naCopia([[false]], { sha: outro, alteracoes }) } });
    erroDeCopia(resultado, chamadas, nome);
    assert.match(resultado.detalhe, new RegExp(`copiaBase\\.sha ${outro} não é a baseRef ${SHA_BASE}`), nome);
  }
});

// Decisão 24: o sha que `alteracoes` resolveu, quando vem, também precisa ser a baseRef. A cópia
// certa não salva a medição de implementação anterior feita contra outro commit. A igualdade é
// exata, sem diferença de caixa: os helpers devolvem o sha em minúsculas e os comandos levam a
// baseRef já em minúsculas, então outra caixa é transcrição alterada, não o mesmo valor.
test('d24: na base, alteracoes com sha diferente da baseRef completa é erro TDD, mesmo com a cópia igual a ela', async () => {
  for (const [nome, sha, texto] of [['outro commit com o mesmo prefixo', SHA_OUTRO, SHA_OUTRO], ['sha vazio', '', '\\(vazio\\)'], ['sha em maiúsculas', SHA_BASE.toUpperCase(), SHA_BASE.toUpperCase()]]) {
    const { resultado, chamadas } = await rodar({ args: BASE, overrides: { 'tdd:vermelho': naCopia([[false]], { alteracoes: altNaBase({ sha }) }) } });
    erroDeCopia(resultado, chamadas, nome);
    assert.equal(resultado.tdd.copia, null, nome);
    assert.match(resultado.detalhe, new RegExp(`alteracoes resolveu a base para ${texto}, não para a baseRef ${SHA_BASE}`), nome);
    assert.doesNotMatch(resultado.detalhe, /copiaBase\.sha/, `${nome}: a cópia confere; a razão é só a de alteracoes`);
  }
});

// Revisão da decisão 13 (furo 3): alteracoes só confere a cópia se mediu a MESMA baseRef. O helper
// devolve em comparadoCom a ref que recebeu; com outra ref no comando (origin/main, HEAD ou a
// baseRef abreviada), a detecção de implementação anterior foi medida contra outra base, mesmo
// que os shas concordem.
test('d13: na base, alteracoes que mediu outra ref (comparadoCom diferente da baseRef) é erro TDD, mesmo com os shas concordando', async () => {
  for (const [nome, alteracoes] of [
    ['alteracoes com origin/main', altNaBase({ comparadoCom: 'origin/main', sha: SHA_BASE })],
    ['alteracoes com HEAD', altNaBase({ comparadoCom: 'HEAD', sha: SHA_BASE })],
    ['alteracoes com a baseRef abreviada', altNaBase({ comparadoCom: SHA_BASE.slice(0, 7), sha: SHA_BASE })],
    ['alteracoes com a baseRef em maiúsculas', altNaBase({ comparadoCom: SHA_BASE.toUpperCase(), sha: SHA_BASE })],
    ['alteracoes sem comparadoCom', { sha: SHA_BASE, alterados: [TESTE, 'src/a.js'], adicionados: [TESTE] }],
  ]) {
    const { resultado, chamadas } = await rodar({ args: BASE, overrides: { 'tdd:vermelho': naCopia([[false]], { alteracoes }) } });
    erroDeCopia(resultado, chamadas, nome);
    assert.match(resultado.detalhe, /alteracoes mediu outra base/, nome);
    assert.match(resultado.detalhe, new RegExp(`não a baseRef ${SHA_BASE}`), nome);
    assert.equal(resultado.tdd.implementacaoPreexistente.comparadoCom, alteracoes.comparadoCom ?? null, `${nome}: a medição fica no relatório como foi feita`);
  }
});

// Decisão 24: 40 ou 64 hex o git sempre lê como nome de objeto, então nome de ref só com hex (a
// tag de data 20261103) não chega aqui: é erro de Args (caso d24 de Args, abaixo). Resta o SHA de
// uma tag anotada, que o git descasca até o commit: os dois helpers concordam num sha que não é a
// baseRef, e o run para com o comando que dá o SHA do commit. Saídas reais de copia-base.mjs e
// inspecionar-git.mjs num repositório com a tag anotada v1 (objeto 032d4277...) no commit 0ec11158...
test('d24: na base, baseRef que é SHA de tag anotada (o git resolve para o commit) é erro TDD com o comando do SHA do commit', async () => {
  const commit = '0ec11158ac62a8879a59e6f196900c38f4bb974a';
  const tag = '032d42774f78ab5d3e9b6947f6238fe3ae7cced5';
  const { resultado, chamadas } = await rodar({ args: { ...BASE, baseRef: tag }, overrides: { 'tdd:vermelho': naCopia([[false]], { sha: commit, alteracoes: altNaBase({ comparadoCom: tag, sha: commit }) }) } });
  erroDeCopia(resultado, chamadas, tag);
  assert.match(resultado.detalhe, new RegExp(`copiaBase\\.sha ${commit} não é a baseRef ${tag}`));
  assert.match(resultado.detalhe, new RegExp(`alteracoes resolveu a base para ${commit}, não para a baseRef ${tag}`));
  assert.match(resultado.detalhe, /tag anotada/);
  assert.ok(resultado.detalhe.includes(`git rev-parse --verify '${tag}^{commit}'`), 'o detalhe traz o comando que dá o SHA do commit');
  assert.match(resultado.acao, /SHA do commit/);
});

// Revisão da decisão 13 (furo 3): a outra prova de que a cópia é a certa, os bytes de teste que ela
// executou, era conferida só depois dos bloqueios. Cópia com o sha certo e outros bytes que mediu a
// reprodução verde saía "sem vermelho na base" e mandava cortar o critério ou pedir autorização.
test('d13: na base, cópia com o sha certo que executou outros bytes de teste é erro TDD antes de qualquer bloqueio', async () => {
  const semHashes = (resultados) => (o) => { const r = naCopia(resultados)(o); r.copiaBase.hashesDosTestes = {}; return r; };
  const divergiu = /a cópia da base não executou os testes atuais da worktree: tests\/a\.test\.js/;
  for (const [nome, overrides, motivo] of [
    ['reprodução verde (seria sem-vermelho)', { 'tdd:vermelho': naCopia([[true]], { hashes: HASH_B }) }, divergiu],
    ['"não" do operário (seria nao-confirmado)', { ...NAO(['o teste de C1 não cobre o caso de borda']), 'tdd:vermelho': naCopia([[false]], { hashes: HASH_B }) }, divergiu],
    ['falha de infraestrutura (seria evidência inválida)', { 'tdd:vermelho': naCopia([[false, 'infra', 0]], { hashes: HASH_B }) }, divergiu],
    ['cópia sem hashes e reprodução verde', { 'tdd:vermelho': semHashes([[true]]) }, /evidência da cópia da base não conferiu/],
  ]) {
    const { resultado, chamadas } = await rodar({ semResposta: ['recoleta:hashes-copia:tdd'], args: BASE, overrides });
    assert.equal(resultado.status, 'erro', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'TDD', nome);
    assert.equal(resultado.motivo, undefined, `${nome}: não é bloqueio`);
    assert.match(resultado.detalhe, motivo, nome);
    assert.equal(resultado.tdd.modo, 'base', nome);
    assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')), `${nome}: nada implementado`);
  }
});

// Decisão 24: sem o sha de `alteracoes` (veio sem sha ou com erro), a cópia confere pela igualdade
// com a baseRef completa. Com a baseRef abreviada, a única conferência era o prefixo, e a cópia de
// outro commit com o mesmo prefixo passava; a forma abreviada é erro de Args, e a cópia de
// SHA_OUTRO para aqui. SHA da cópia malformado continua com diagnóstico próprio (transcrição).
test('d24: na base, sem o sha de alteracoes, a cópia de outro commit com o mesmo prefixo é erro TDD, e SHA da cópia malformado também', async () => {
  const outroCommit = new RegExp(`copiaBase\\.sha ${SHA_OUTRO} não é a baseRef ${SHA_BASE}`);
  for (const [nome, opcoes, motivo] of [
    ['alteracoes sem sha e cópia de outro commit com o mesmo prefixo', { sha: SHA_OUTRO, alteracoes: altNaBase() }, outroCommit],
    ['alteracoes com erro e cópia de outro commit com o mesmo prefixo', { sha: SHA_OUTRO, alteracoes: { alterados: [], adicionados: [], erro: 'fatal: not a git repository' } }, outroCommit],
    ['SHA da cópia abreviado', { sha: SHA_BASE.slice(0, 7) }, /hex de 40 ou 64/],
    ['SHA da cópia vazio', { sha: '' }, /hex de 40 ou 64/],
    ['SHA da cópia que não é hex', { sha: `abc1234${'z'.repeat(33)}`, alteracoes: altNaBase() }, /hex de 40 ou 64/],
    ['SHA da cópia em maiúsculas', { sha: SHA_BASE.toUpperCase() }, /hex de 40 ou 64 caracteres minúsculos/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: BASE, overrides: { 'tdd:vermelho': naCopia([[false]], opcoes) } });
    erroDeCopia(resultado, chamadas, nome);
    assert.match(resultado.detalhe, motivo, nome);
  }
});

test('d24: controle: na base, cópia e alteracoes iguais à baseRef completa fecham verde como hoje', async () => {
  const sha256 = `abc1234${'0'.repeat(57)}`;
  const maiusculo = SHA_BASE.toUpperCase();
  for (const [nome, args, opcoes] of [
    ['alteracoes com o mesmo sha', BASE, {}],
    ['alteracoes sem sha: a cópia confere pela igualdade com a baseRef', BASE, { alteracoes: altNaBase() }],
    ['alteracoes com erro: a cópia confere pela igualdade com a baseRef', BASE, { alteracoes: { alterados: [], adicionados: [], erro: 'timeout' } }],
    ['baseRef em maiúsculas: vale a forma minúscula', { ...BASE, baseRef: maiusculo }, {}],
    ['repositório SHA-256 com a baseRef completa', { ...BASE, baseRef: sha256, vinculoExecucaoTdd: { ...VINCULO, sha: sha256 } }, { sha: sha256, alteracoes: altNaBase({ comparadoCom: sha256, sha: sha256 }) }],
  ]) {
    const { resultado } = await rodar({ args, overrides: { 'tdd:vermelho': naCopia([[false]], opcoes) } });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.tdd.continuidade, null, nome);
    assert.equal(resultado.tdd.copia.sha, opcoes.sha ?? SHA_BASE, nome);
  }
});

test('re9: reprodução verde na base não é coberta por rebaseline: lá a implementação não existe', async () => {
  const { resultado } = await rodar({ args: { ...BASE, rebaselineTdd: REB }, overrides: { ...NAO([]), 'tdd:vermelho': naCopia([[true]]) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'sem-vermelho');
  assert.match(resultado.acao, new RegExp(`na base ${SHA_BASE}`));
  assert.match(resultado.acao, /rebaselineTdd não cobre/);
});

test('re9: na base, import de arquivo que a entrega cria é vermelho válido; outro import continua evidência inválida', async () => {
  const comModulo = (modulo, adicionados) => (o) => {
    const r = naCopia([[false, 'infra', 0]], { alteracoes: { comparadoCom: SHA_BASE, sha: SHA_BASE, alterados: [TESTE, 'src/novo.js'], adicionados } })(o);
    r.execucoes[0].moduloAusente = modulo;
    return r;
  };
  const criado = await rodar({ args: BASE, overrides: { 'tdd:vermelho': comModulo('src/novo.js', [TESTE, 'src/novo.js']) } });
  assert.equal(criado.resultado.status, 'verde', JSON.stringify(criado.resultado));
  assert.equal(criado.resultado.tdd.execucoes[0].moduloCriadoPelaEntrega, true);
  for (const [tipo, casos, esperado] of [['infra', 0, 'verde'], ['assercao', 1, 'bloqueado']]) {
    const { resultado } = await rodar({ args: BASE, overrides: {
      'tdd:portao': () => ({ ...DEFAULTS['tdd:portao'](), testes: [{ ...repro('C1', TESTE), comando: 'vitest run ' + TESTE }] }),
      'tdd:vermelho': o => {
        const medicao = comModulo('src/novo.js', [TESTE, 'src/novo.js'])(o);
        Object.assign(medicao.execucoes[0], { exitCode: 85, tipoFalha: tipo, casos });
        return medicao;
      },
    } });
    assert.equal(resultado.status, esperado, JSON.stringify(resultado.detalhe));
  }
  for (const [modulo, adicionados, args] of [
    ['src/novo.js', [TESTE], BASE],                                   // a base já tem o arquivo: não é da entrega
    ['node_modules/lib/x.js', [TESTE, 'src/novo.js'], BASE],          // dependência externa ausente
    [TESTE, [TESTE, 'src/novo.js'], BASE],                            // o próprio teste não é o módulo ausente
  ]) {
    const { resultado } = await rodar({ args, overrides: { ...NAO([]), 'tdd:vermelho': comModulo(modulo, adicionados) } });
    assert.equal(resultado.motivo, 'evidencia-invalida', `${modulo} ${JSON.stringify(adicionados)}`);
  }
  // Fora do modo base vale a regra da worktree: sem a medição do script, o relato não conta.
  const naWorktree = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, semResposta: ['tdd:modulo-ausente', 'recoleta:modulo-ausente:tdd'], overrides: { 'tdd:vermelho': comModulo('src/novo.js', [TESTE, 'src/novo.js']) } });
  assert.equal(naWorktree.resultado.motivo, 'evidencia-invalida', 'na worktree o relato sem conferência por script não vale');
  assert.match(naWorktree.resultado.detalhe, /tabela Unidades de trabalho/);
});

// 4.0.3 (issue 231): no portão da worktree, a reprodução que falha por import direto de módulo
// declarado numa unidade e ausente na base e na worktree é vermelho válido. Quem decide é a
// medição de modulo-ausente.mjs contra as unidades. Desde a 4.0.4 o mecânico transcreve a forma
// `--compacto`, gerada aqui pela própria função do script a partir da medição completa simulada.
const ordenarChaves = v => Array.isArray(v) ? v.map(ordenarChaves) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenarChaves(v[k])])) : v;
const comConferencia = r => { const { conferencia: _, ...resto } = r; return { ...resto, conferencia: crc32Legado(JSON.stringify(ordenarChaves(resto))) }; };
const COMANDO_T1 = repro('C1').comando;
const saidaDoModulo = (modulos, { exitCode = 1, comando = COMANDO_T1, teste = TESTE, base = SHA_BASE } = {}) => compactar({ base, teste, comando, exitCode, modulos });
const moduloMedido = (especificador, resolvido, { tipo = 'relativo', importadorConfere = true, existe = {} } = {}) => ({
  formato: 'jest', especificador, importador: TESTE, importadorConfere, tipo, resolvido,
  candidatos: resolvido === null ? [] : candidatosDoModulo(resolvido).map(path => ({ path, worktree: existe[path]?.[0] ?? 'ausente', base: existe[path]?.[1] ?? 'ausente' })),
});
// Arquivos das unidades lidos por script (tabela do preflight); o resumo do agente não declara módulo.
const ARQUIVOS_U1 = ['src/a.js', 'src/constants.ts', 'src/feature/'];
const UNIDADES_COM_MODULO = {
  'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), unidades: [{ id: 'U1', arquivos: ARQUIVOS_U1 }] }),
  'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'unidade 1', arquivos: 'src/a.js e a pasta da feature', criterios: ['C1'] }] }),
};
const comImpressao = r => ({ ...r, impressaoAntes: IMP_C, impressaoDepois: IMP_C });
const portaoComModulo = (relatado, modulos, { teste = repro('C1'), extra = {}, saida } = {}) => ({
  ...UNIDADES_COM_MODULO,
  'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [teste] }),
  'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: [{ ...execucao('T1', false, 'infra', 0), resumo: `Cannot find module '${relatado}'`, moduloAusente: relatado }] }),
  'tdd:modulo-ausente': () => comImpressao({ medicoes: [{ id: 'T1', saida: saida ?? saidaDoModulo(modulos) }] }),
  ...extra,
});

test('modulo-ausente: import direto de módulo declarado numa unidade e ausente vale como vermelho no portão normal', async () => {
  for (const [nome, relatado, modulo] of [
    ['arquivo explícito', '../src/constants', moduloMedido('../src/constants', 'src/constants')],
    ['pasta declarada, index do diretório', '../src/feature', moduloMedido('../src/feature', 'src/feature', { existe: { 'src/feature': ['diretorio', 'diretorio'] } })],
    ['módulo dentro de pasta declarada', '../src/feature/regras', moduloMedido('../src/feature/regras', 'src/feature/regras')],
    ['relato pelo caminho resolvido', 'src/constants.ts', moduloMedido('../src/constants', 'src/constants')],
  ]) {
    let pedido = '';
    const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo(relatado, [modulo], { extra: { 'tdd:modulo-ausente': (_o, _c, p) => { pedido = p; return comImpressao({ medicoes: [{ id: 'T1', saida: saidaDoModulo([modulo]) }] }); } } }) });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe)}`);
    assert.equal(resultado.tdd.continuidade, null, nome);
    const t1 = resultado.tdd.execucoes[0];
    assert.equal(t1.moduloCriadoPelaEntrega, true, nome);
    assert.ok(t1.conferenciaDoModulo.modulos[0].declarados.length > 0, nome);
    assert.match(pedido, new RegExp(`modulo-ausente\\.mjs' --compacto '${SHA_BASE}' 'tests/a\\.test\\.js' 'node --test --test-name-pattern=C1 tests/a\\.test\\.js'`), nome);
  }
});

test('modulo-ausente: fora das unidades, existente, externo, fora do workspace ou de outro importador continua evidência inválida', async () => {
  for (const [nome, relatado, modulos, padrao] of [
    ['módulo fora das unidades', '../src/outro', [moduloMedido('../src/outro', 'src/outro')], /não está declarado na coluna Arquivos\/área/],
    ['módulo que existe na base', '../src/constants', [moduloMedido('../src/constants', 'src/constants', { existe: { 'src/constants.ts': ['ausente', 'arquivo'] } })], /não está ausente/],
    ['módulo que existe na worktree', '../src/constants', [moduloMedido('../src/constants', 'src/constants', { existe: { 'src/constants.ts': ['arquivo', 'ausente'] } })], /não está ausente/],
    ['variante de plataforma existente', '../src/constants', [moduloMedido('../src/constants', 'src/constants', { existe: { 'src/constants.web.ts': ['arquivo', 'arquivo'] } })], /não está ausente/],
    ['caminho resolvido que existe como arquivo', '../src/constants', [moduloMedido('../src/constants', 'src/constants', { existe: { 'src/constants': ['arquivo', 'ausente'] } })], /não está ausente/],
    ['caminho resolvido que é link', '../src/constants', [moduloMedido('../src/constants', 'src/constants', { existe: { 'src/constants': ['diretorio', 'link'] } })], /não está ausente/],
    ['candidato que é diretório', '../src/constants', [moduloMedido('../src/constants', 'src/constants', { existe: { 'src/constants.ts': ['diretorio', 'ausente'] } })], /não está ausente/],
    ['pai que é link para fora', '../src/constants', [moduloMedido('../src/constants', 'src/constants', { existe: { 'src/constants.ts': ['fora', 'ausente'] } })], /não está ausente/],
    ['candidatos divergentes', '../src/constants', [{ ...moduloMedido('../src/constants', 'src/constants'), candidatos: moduloMedido('../src/constants', 'src/constants').candidatos.slice(1) }], /candidatos de .* divergem/],
    ['absoluto relatado fora da raiz', '/outro/src/constants.ts', [moduloMedido('/outro/src/constants.ts', '../outro/src/constants.ts', { tipo: 'absoluto' })], /fora do workspace/],
    ['absoluto em node_modules', '/workspace/src/feature/node_modules/x/y.js', [moduloMedido('/workspace/src/feature/node_modules/x/y.js', 'src/feature/node_modules/x/y.js', { tipo: 'absoluto' })], /node_modules/],
    ['pacote externo ausente', 'lodash', [moduloMedido('lodash', null, { tipo: 'externo' })], /pacote externo ou alias/],
    ['alias de import', '~/constants', [moduloMedido('~/constants', null, { tipo: 'externo' })], /pacote externo ou alias/],
    ['path que escapa do workspace', '../../fora', [moduloMedido('../../fora', null, { tipo: 'fora' })], /fora do workspace/],
    ['escape disfarçado de relativo', '../../fora', [moduloMedido('../../fora', 'fora')], /fora do workspace/],
    ['import de outro arquivo', '../src/constants', [moduloMedido('../src/constants', 'src/constants', { importadorConfere: false })], /não é do próprio teste/],
    ['relato que não bate com o erro', '../src/feature', [moduloMedido('../src/constants', 'src/constants')], /não bate com o erro medido/],
    ['segundo módulo inválido na mesma saída', '../src/constants', [moduloMedido('../src/constants', 'src/constants'), moduloMedido('lodash', null, { tipo: 'externo' })], /pacote externo/],
    ['saída sem erro de módulo', '../src/constants', [], /não achou erro de módulo ausente/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo(relatado, modulos) });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.motivo, 'evidencia-invalida', nome);
    assert.match(resultado.detalhe, padrao, nome);
    assert.match(resultado.tdd.execucoes[0].conferenciaDoModulo.recusa, padrao, nome);
    assert.ok(!chamadas.some((c) => c.label.startsWith('impl:')), nome);
  }
});

// Issue 296 (odin-1): em Python o erro traz só o nome pontilhado. O script diz em que pastas do projeto o Python
// procurou (`procurado`), e só conta o lugar declarado numa delas.
const TESTE_PYTHON = 'tests/test_juros.py';
const HASH_PYTHON = { [TESTE_PYTHON]: hashDeApoio(TESTE_PYTHON, 'a') };
function portaoPython(relatado, erro, { arquivos = ['src/loja/juros.py'], procurado = ['src/loja'], semPython, existe = {}, tipo = 'python', importadorConfere = true, candidatos, apoio } = {}) {
  const teste = { ...repro('C1', TESTE_PYTHON), comando: `python -m pytest ${TESTE_PYTHON} -k C1` };
  const comandoMedido = `node '/plugin/scripts/recibo-runner.mjs' pytest '${TESTE_PYTHON}' 'python -m pytest' '${TESTE_PYTHON} -k C1'`;
  return portaoComModulo(relatado, [], { teste, extra: {
    'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), unidades: [{ id: 'U1', arquivos }] }),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [teste], ...(apoio ? { apoio } : {}) }),
    'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { ...HASH_PYTHON }, impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: [{ ...execucao('T1', false, 'infra', 0), exitCode: 85, resumo: `No module named '${relatado}'`, moduloAusente: relatado }] }),
    'tdd:modulo-ausente': () => comImpressao({ medicoes: [{ id: 'T1', saida: compactar({ base: SHA_BASE, teste: TESTE_PYTHON, comando: comandoMedido, exitCode: 85, modulos: [{
      formato: tipo, especificador: erro, importador: importadorConfere ? TESTE_PYTHON : 'src/loja/existe.py', importadorConfere, tipo, resolvido: null, ...(procurado ? { procurado } : {}), semPython,
      candidatos: (candidatos ?? candidatosPython(erro, procurado ?? [])).map(path => ({ path, worktree: existe[path] ?? 'ausente', base: existe[path] ?? 'ausente' })),
    }] }) }] }),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { ...HASH_PYTHON } }),
  } });
}

test('296: módulo Python declarado numa unidade e ainda inexistente conta como vermelho no portão', async () => {
  const syspath = ['tests', 'src', '.'];
  for (const [nome, relatado, erro, opcoes, declarados = ['src/loja/juros.py']] of [
    ['arquivo declarado em src', 'loja.juros', 'loja.juros', {}],
    ['arquivo declarado na raiz, relato pelo caminho', 'loja/juros.py', 'loja.juros', { arquivos: ['loja/juros.py'], procurado: ['loja'] }, ['loja/juros.py']],
    ['pasta do pacote declarada', 'loja.juros', 'loja.juros', { arquivos: ['src/loja/'] }],
    ['submódulo dentro da pasta de código declarada', 'loja.juros', 'loja.juros', { arquivos: ['src/'] }],
    ['pacote __init__.py declarado', 'loja.juros', 'loja.juros', { arquivos: ['src/loja/juros/__init__.py'] }, ['src/loja/juros/__init__.py']],
    ['from pacote import submodulo', 'juros', 'loja.juros', { tipo: 'python-nome' }],
    ['pacote novo inteiro, pelo arquivo dentro dele', 'loja', 'loja', { procurado: syspath }],
    ['pacote novo inteiro, pela pasta', 'loja', 'loja', { arquivos: ['src/loja/'], procurado: syspath }, ['src/loja']],
    ['módulo novo de topo, em src e na raiz', 'juros', 'juros', { arquivos: ['src/juros.py', 'juros.py'], procurado: syspath }, ['src/juros.py', 'juros.py']],
    ['pasta ainda sem código, com o arquivo declarado', 'loja.juros', 'loja.juros', { semPython: true }],
    ['pasta de testes de mesmo nome procurada antes', 'loja', 'loja', { arquivos: ['src/loja/juros.py', 'tests/loja/test_outro.py'], procurado: ['tests/loja', 'src'] }],
    ['pacote de monorepo com a área inteira declarada', 'loja.juros', 'loja.juros', { arquivos: ['packages/nucleo/'], procurado: ['packages/nucleo/src/loja'] }, ['packages/nucleo/src/loja/juros.py']],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoPython(relatado, erro, opcoes) });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe)}`);
    assert.equal(resultado.tdd.execucoes[0].moduloCriadoPelaEntrega, true, nome);
    assert.deepEqual(resultado.tdd.execucoes[0].conferenciaDoModulo.modulos.map(m => [m.especificador, m.declarados]), [[erro, declarados]], nome);
    assert.match(chamadas.find(c => c.label === 'tdd:modulo-ausente').prompt, new RegExp(`modulo-ausente\\.mjs' --compacto '${SHA_BASE}' 'tests/test_juros\\.py' `), nome);
  }
});

test('296: módulo Python externo, encoberto, existente, de outro importador ou fora das unidades continua evidência inválida', async () => {
  for (const [nome, relatado, erro, opcoes, padrao] of [
    ['dependência externa ausente com a pasta de código declarada', 'requests', 'requests', { arquivos: ['src/'], procurado: ['tests', 'src'] }, /requests.*pacote externo.*src\/requests\.py/],
    ['dependência com o nome do arquivo novo', 'stripe', 'stripe', { arquivos: ['src/app/pagamentos/stripe.py'], procurado: ['tests', 'src', '.'] }, /o Python procurou stripe em tests, src e na raiz do projeto, e a unidade declara src\/app\/pagamentos\/stripe\.py.*dependência externa, instale-a/],
    ['dependência com o nome de uma pasta comum do projeto', 'docker.errors', 'docker.errors', { arquivos: ['docker/'], procurado: ['docker'], semPython: true }, /docker não tem código Python.*docker\/errors\.py/],
    ['pacote encoberto pelo dos testes, com a pasta de testes declarada', 'loja.juros', 'loja.juros', { arquivos: ['src/loja/juros.py', 'tests/loja/'], procurado: ['tests/loja'] }, /o Python procurou loja\.juros em tests\/loja, e a unidade declara src\/loja\/juros\.py/],
    ['pacote novo fora do sys.path', 'loja', 'loja', { procurado: ['tests', '.'] }, /src\/loja\/juros\.py.*-o pythonpath=<pasta>/],
    ['nenhuma pasta do projeto no sys.path', 'loja', 'loja', { procurado: [] }, /o Python não procurou loja em nenhuma pasta do projeto, e a unidade declara.*-o pythonpath=<pasta>/],
    ['fora das unidades', 'loja.outro', 'loja.outro', {}, /não está declarado na coluna Arquivos\/área/],
    ['só a raiz do workspace declarada', 'loja.juros', 'loja.juros', { arquivos: ['src/a.js', './'], procurado: ['loja'] }, /não está declarado/],
    ['arquivo que existe', 'loja.juros', 'loja.juros', { existe: { 'src/loja/juros.py': 'arquivo' } }, /src\/loja\/juros\.py não está ausente/],
    ['extensão que existe e não foi compilada', 'loja._rapido', 'loja._rapido', { arquivos: ['src/loja/'], existe: { 'src/loja/_rapido.pyx': 'arquivo' } }, /src\/loja\/_rapido\.pyx não está ausente/],
    ['nome que o pacote não define', 'loja.calcular', 'loja.calcular', { tipo: 'python-nome', arquivos: ['src/loja/'] }, /from loja\.calcular import.*importe o módulo inteiro/],
    ['arquivo de apoio', 'ajuda', 'ajuda', { procurado: ['tests'], apoio: ['tests/ajuda.py'] }, /é teste, apoio, SPEC ou pendências/],
    ['o próprio arquivo de teste, com a pasta dele declarada', 'tests.test_juros', 'tests.test_juros', { arquivos: ['tests/'], procurado: ['tests'] }, /tests\/test_juros\.py, que é teste, apoio, SPEC ou pendências/],
    ['import feito por outro arquivo', 'loja.juros', 'loja.juros', { importadorConfere: false }, /não é do próprio teste/],
    ['relato que não bate com o erro', 'loja.frete', 'loja.juros', {}, /não bate com o erro medido/],
    ['candidatos de outra pasta', 'loja.juros', 'loja.juros', { candidatos: candidatosPython('loja.juros', ['lib/loja']) }, /candidatos de .* divergem/],
    ['busca que o script não viu', 'loja.juros', 'loja.juros', { procurado: null }, /não mostra onde o Python procurou loja\.juros/],
    ['pasta procurada fora do formato', 'loja.juros', 'loja.juros', { procurado: ['../fora'] }, /fora do formato/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoPython(relatado, erro, opcoes) });
    assert.equal(resultado.motivo, 'evidencia-invalida', `${nome}: ${JSON.stringify(resultado)}`);
    assert.match(resultado.tdd.execucoes[0].conferenciaDoModulo.recusa, padrao, nome);
    assert.ok(!chamadas.some(c => c.label.startsWith('impl:')), nome);
  }
});

// Projeto de verdade num repositório descartável: os agentes falsos rodam os comandos que o pedido manda, com o runner
// real, e copiam os números que ele imprime. `ler` transforma a saída na execução que o mecânico devolveria.
async function rodarProjetoReal(t, { pasta = '', arquivos, teste, texto, comando, caso, unidade, implementar, ler }) {
  const topo = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-real-')));
  t.after(() => rmSync(topo, { recursive: true, force: true }));
  const root = resolve(topo, pasta);
  const escrever = (path, conteudo) => { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), conteudo); };
  for (const [path, conteudo] of Object.entries(arquivos)) escrever(path, conteudo);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'base');
  escrever(teste, texto);
  const executar = cmd => {
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
    delete env.NODE_TEST_CONTEXT;
    return spawnSync(cmd, { cwd: root, shell: true, encoding: 'utf8', env });
  };
  const hashes = { [teste]: hashDeApoio(teste, 'a') };
  const medir = p => { const r = executar(p.match(/- T1 \([^\n)]+\): `([^`\n]+)`/)[1]); return [{ teste: 'T1', exitZero: r.status === 0, exitCode: r.status, ...ler(r) }]; };
  return rodar({ args: { ...ARGS, baseRef: git('rev-parse', 'HEAD'), workspaceRoot: root, scriptsDir: resolve(dirname(HARNESS), '../scripts') }, overrides: {
    'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), unidades: [{ id: 'U1', arquivos: [unidade, teste] }] }),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', teste), casosPrevistos: [caso], comando }] }),
    'tdd:vermelho': (o, _c, p) => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { ...hashes }, impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: medir(p) }),
    'tdd:modulo-ausente': (_o, _c, p) => {
      const r = executar(/```bash\n\s*([^\n]+)/.exec(p)[1]);
      assert.equal(r.status, 0, r.stderr);
      return comImpressao({ medicoes: [{ id: 'T1', saida: JSON.parse(r.stdout) }] });
    },
    'impl:': o => { for (const arquivo of [implementar].flat(Array.isArray(implementar[0]) ? 1 : 0)) escrever(...arquivo); return DEFAULTS['impl:'](o); },
    'validar:': (o, _c, p) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { ...hashes }, execucoes: medir(p) }),
  } });
}
const PYTHON_REAL = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const passou = nome => ({ tipoFalha: 'nenhuma', casos: 1, resultadosDosCasos: [{ nome, resultado: 'passou' }], resumo: 'ok' });

test('296: em projeto Python real, o módulo novo abre o portão com o pytest e o script que o pedido manda rodar', async t => {
  for (const selecao of [`${TESTE_PYTHON} -k test_juros`, `${TESTE_PYTHON}::test_juros`]) {
    const { resultado, chamadas } = await rodarProjetoReal(t, {
      arquivos: { 'src/loja/__init__.py': '', 'pyproject.toml': '[tool.pytest.ini_options]\npythonpath = ["src"]\naddopts = "-p no:cacheprovider"\n' },
      teste: TESTE_PYTHON, texto: 'from loja.juros import calcular\n\n\ndef test_juros():\n    assert calcular(100) == 110\n', caso: 'test_juros',
      comando: `"${PYTHON_REAL}" -m pytest -q ${selecao}`, unidade: 'src/loja/juros.py',
      implementar: ['src/loja/juros.py', 'def calcular(valor):\n    return valor * 11 // 10\n'],
      ler: r => {
        if (r.status === 0) return passou('test_juros');
        assert.match(r.stderr, /No module named 'loja\.juros'/);
        return { tipoFalha: 'infra', casos: 0, resultadosDosCasos: [], resumo: "No module named 'loja.juros'", moduloAusente: 'loja.juros' };
      },
    });
    assert.equal(resultado.status, 'verde', `${selecao}: ${JSON.stringify(resultado.detalhe)}`);
    assert.equal(resultado.tdd.execucoes[0].exitCode, 85, selecao);
    assert.deepEqual(resultado.tdd.execucoes[0].conferenciaDoModulo.modulos.map(m => [m.especificador, m.declarados]), [['loja.juros', ['src/loja/juros.py']]]);
    const portao = chamadas.find(c => c.label === 'tdd:portao').prompt;
    assert.match(portao, /from loja\.juros import calcular/, 'o pedido mostra a forma aceita em Python');
    assert.match(chamadas.find(c => c.label === 'tdd:vermelho').prompt, /No module named/, 'o mecânico sabe que o erro do Python também conta');
  }
});

// O mesmo erro do Python com três causas. Só a primeira é o comportamento que falta; nas outras, a implementação certa
// nunca faria o teste passar.
test('296: em projeto Python real, módulo que vira pacote abre o portão; dependência homônima, pasta comum e pacote encoberto não', async t => {
  const pyproject = { 'pyproject.toml': '[tool.pytest.ini_options]\npythonpath = ["src"]\naddopts = "-p no:cacheprovider"\n' };
  const calcular = 'def calcular(valor):\n    return valor * 11 // 10\n', caso = '\n\ndef test_juros():\n    assert calcular(100) == 110\n';
  const ler = r => {
    if (r.status === 0) return passou('test_juros');
    const [, modulo] = /No module named '([^']+)'/.exec(r.stderr);
    return { tipoFalha: 'infra', casos: 0, resultadosDosCasos: [], resumo: `No module named '${modulo}'`, moduloAusente: modulo };
  };
  const projeto = (arquivos, unidade, imports, teste = TESTE_PYTHON) => ({ arquivos: { ...pyproject, ...arquivos }, unidade, teste, texto: imports + caso, caso: 'test_juros', ler,
    comando: `"${PYTHON_REAL}" -m pytest -q ${teste}::test_juros`, implementar: [[unidade.endsWith('/') ? 'src/novo.py' : unidade, calcular], ['src/loja/__init__.py', '']] });
  const importar = 'from loja.juros import calcular\n';
  for (const [nome, p, recusa] of [
    ['módulo que vira pacote', projeto({ 'src/loja.py': 'TAXA = 1\n' }, 'src/loja/juros.py', importar)],
    ['dependência não instalada com o nome do arquivo novo', projeto({ 'src/app/__init__.py': '' }, 'src/app/stripe.py', 'import stripe\nfrom app.stripe import calcular\n'), /o Python procurou stripe em/],
    ['dependência não instalada com o nome de uma pasta comum', projeto({ 'docker/Dockerfile': 'FROM scratch\n' }, 'docker/', 'from docker.errors import NotFound\nfrom novo import calcular\n'), /docker não tem código Python/],
    ['pacote encoberto pelo dos testes', projeto({ 'src/loja/__init__.py': '', 'tests/loja/__init__.py': '' }, 'src/loja/juros.py', importar, 'tests/loja/test_juros.py'), /o Python procurou loja\.juros em tests\/loja/],
  ]) {
    const { resultado, chamadas } = await rodarProjetoReal(t, p);
    if (!recusa) { assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe)}`); continue; }
    assert.equal(resultado.motivo, 'evidencia-invalida', `${nome}: ${JSON.stringify(resultado.detalhe)}`);
    assert.match(resultado.detalhe, recusa, nome);
    assert.ok(!chamadas.some(c => c.label.startsWith('impl:')), nome);
  }
});

// Issue 296 (odin-4 e odin-25): `node --test` e unittest contam o arquivo que não carregou como 1 teste, e a pasta do
// projeto pode ter espaço no nome. O mecânico copia o número que o runner imprime, e o portão abre mesmo assim.
const MODULO_ESM = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { novo } from '../src/novo.mjs';\ntest('soma nova', () => assert.equal(novo(), 1));\n";
const lerTap = r => {
  const casos = Number(/^# tests (\d+)$/m.exec(r.stdout)[1]), nomes = [...r.stdout.matchAll(/^# Subtest: (.+)$/gm)].map(m => m[1]);
  if (r.status === 0) return { ...passou(nomes[0]), casos };
  const assercao = /ERR_ASSERTION/.test(r.stdout), moduloAusente = /Cannot find module '(.+?)' imported from/.exec(r.stdout)?.[1];
  return { tipoFalha: assercao ? 'assercao' : 'infra', casos, resultadosDosCasos: nomes.map(nome => ({ nome, resultado: assercao ? 'assercao' : 'infra' })), resumo: /^# (?:Error|SyntaxError).*$/m.exec(r.stdout)?.[0] ?? 'AssertionError', ...(moduloAusente ? { moduloAusente } : {}) };
};
test('296: arquivo que não carrega e o runner conta como 1 teste abre o portão, também em pasta com espaço no nome', async t => {
  const node = { arquivos: { 'package.json': '{}\n' }, teste: 'tests/a.test.mjs', texto: MODULO_ESM, caso: 'soma nova', unidade: 'src/novo.mjs',
    comando: "node --test --test-reporter=tap --test-name-pattern='soma nova' tests/a.test.mjs", implementar: ['src/novo.mjs', 'export const novo = () => 1;\n'], ler: lerTap };
  const unittest = { arquivos: { 'loja/__init__.py': '', 'tests/__init__.py': '' }, teste: TESTE_PYTHON, caso: 'test_juros', unidade: 'loja/juros.py',
    texto: 'import unittest\nfrom loja.juros import calcular\n\n\nclass Juros(unittest.TestCase):\n    def test_juros(self):\n        self.assertEqual(calcular(100), 110)\n',
    comando: `"${PYTHON_REAL}" -m unittest -v ${TESTE_PYTHON} -k Juros.test_juros`, implementar: ['loja/juros.py', 'def calcular(valor):\n    return valor * 11 // 10\n'],
    ler: r => {
      const casos = Number(/^Ran (\d+) test/m.exec(r.stderr)[1]);
      if (r.status === 0) return { ...passou('test_juros'), casos };
      const nome = /^ERROR: (.+)$/m.exec(r.stderr)[1];
      assert.match(nome, /_FailedTest/);
      return { tipoFalha: 'infra', casos, resultadosDosCasos: [{ nome, resultado: 'infra' }], resumo: r.stderr, moduloAusente: 'loja.juros' };
    } };
  for (const [nome, projeto] of [['node --test', node], ['node --test com espaço', { ...node, pasta: 'Meus Projetos/app' }], ['node --test com apóstrofo e cerquilha', { ...node, pasta: "Projeto d'agua/C# app" }], ['unittest com espaço', { ...unittest, pasta: 'Meus Projetos/app' }]]) {
    const { resultado, chamadas } = await rodarProjetoReal(t, projeto);
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe)}`);
    const [t1] = resultado.tdd.execucoes;
    assert.deepEqual([t1.casos, t1.resultadosDosCasos, t1.moduloCriadoPelaEntrega], [0, [], true], nome);
    assert.match(chamadas.find(c => c.label === 'tdd:vermelho').prompt, /não carregou.*vale 0/s, 'o pedido diz quanto vale o arquivo que não carregou');
  }
});

test('296: só o arquivo que não carregou vale zero; caso executado, outro nome ou dois testes continuam como o runner contou', async () => {
  const modulo = moduloMedido('../src/constants', 'src/constants');
  const portao = (casos, nomes, extra = {}) => portaoComModulo('../src/constants', [modulo], { extra: {
    'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: [{ ...execucao('T1', false, 'infra', casos), resultadosDosCasos: nomes.map(nome => ({ nome, resultado: 'infra' })), moduloAusente: '../src/constants' }] }), ...extra } });
  for (const [nome, casos, nomes, esperado] of [
    ['lista vazia', 1, [], 'verde'], ['caminho do arquivo', 1, [TESTE], 'verde'], ['caminho absoluto', 1, [`/w/Meus Projetos/app/${TESTE}`], 'verde'],
    ['caminho do Windows', 1, [`C:\\w\\${TESTE.replaceAll('/', '\\')}`], 'verde'], ['unittest', 1, ['a (unittest.loader._FailedTest.a)'], 'verde'],
    ['caso previsto', 1, ['C1'], 'bloqueado'], ['caso de outro nome', 1, ['outro caso'], 'bloqueado'], ['outro arquivo', 1, ['tests/b.test.js'], 'bloqueado'],
    ['dois testes sem nome', 2, [], 'bloqueado'], ['arquivo ao lado de um caso', 2, [TESTE, 'C1'], 'bloqueado'], ['um teste na conta e dois na lista', 1, [TESTE, 'C1'], 'bloqueado'],
  ]) {
    const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portao(casos, nomes) });
    assert.equal(resultado.status, esperado, `${nome}: ${JSON.stringify(resultado.detalhe)}`);
    if (esperado === 'bloqueado') assert.equal(resultado.motivo, 'evidencia-invalida', nome);
  }
  // Sem módulo ausente a contagem também é corrigida, e a recusa diz a causa: import, sintaxe ou infraestrutura.
  const { resultado } = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), execucoes: [{ ...execucao('T1', false, 'infra', 1), resultadosDosCasos: [], resumo: 'SyntaxError' }] }) } });
  assert.equal(resultado.motivo, 'evidencia-invalida');
  assert.match(resultado.detalhe, /T1 \(C1\): erro de import, sintaxe ou infraestrutura — SyntaxError/);
  // Na base a mesma contagem vale.
  const naBase = await rodar({ args: BASE, overrides: { 'tdd:vermelho': o => {
    const r = naCopia([[false, 'infra', 1]], { alteracoes: { comparadoCom: SHA_BASE, sha: SHA_BASE, alterados: [TESTE, 'src/novo.js'], adicionados: [TESTE, 'src/novo.js'] } })(o);
    Object.assign(r.execucoes[0], { moduloAusente: 'src/novo.js', resultadosDosCasos: [{ nome: TESTE, resultado: 'infra' }] });
    return r;
  } } });
  assert.equal(naBase.resultado.status, 'verde', JSON.stringify(naBase.resultado.detalhe));
});

// Issue 296 (odin-6): função nova num módulo que já existe quebra a carga do arquivo em ESM e em Python, e não é
// módulo ausente. O pedido e a ação do bloqueio ensinam a forma que falha por asserção, conferida aqui no Node real.
test('296: a mesma medição duas vezes de um arquivo que não carregou não vira divergência, conte o runner 0 ou 1 teste', async () => {
  const modulo = moduloMedido('../src/constants', 'src/constants');
  for (const casos of [0, 1]) {
    const item = () => ({ ...execucao('T1', false, 'infra', casos), resultadosDosCasos: [], moduloAusente: '../src/constants' });
    const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/constants', [modulo], { extra: {
      'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: [item(), item()] }),
      'recoleta:execucoes:tdd': o => ({ hashesDosTestes: DEFAULTS['tdd:vermelho'](o).hashesDosTestes, impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: [item()] }),
    } }) });
    assert.equal(resultado.status, 'verde', `${casos}: ${JSON.stringify(resultado.detalhe)}`);
  }
});

test('296: o pedido e o bloqueio ensinam onde importar o módulo novo e a separar a reprodução dele dos controles', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/outro', [moduloMedido('../src/outro', 'src/outro')]) });
  assert.equal(resultado.motivo, 'evidencia-invalida');
  for (const [nome, texto] of [['pedido', promptDe(chamadas, 'tdd:portao')], ['ação', resultado.acao]]) {
    assert.match(texto, /no topo do arquivo/, nome);
    assert.match(texto, /arquivo separado dos controles/, nome);
  }
});

test('296: função nova em módulo existente: importar o nome bloqueia e ensina; importar o módulo inteiro é vermelho', async t => {
  const projeto = linhas => ({ arquivos: { 'src/contas.mjs': 'export const soma = (a, b) => a + b;\n' }, teste: 'tests/a.test.mjs', caso: 'subtrai', unidade: 'src/contas.mjs',
    texto: ["import test from 'node:test';", "import assert from 'node:assert/strict';", ...linhas].join('\n') + '\n', ler: lerTap,
    comando: 'node --test --test-reporter=tap --test-name-pattern=subtrai tests/a.test.mjs', implementar: ['src/contas.mjs', 'export const soma = (a, b) => a + b;\nexport const subtrai = (a, b) => a - b;\n'] });
  const ensina = /módulo que já existe[\s\S]*falha sair por asserção: import \* as m from[\s\S]*typeof m\.subtrai[\s\S]*import a\.b as m com assert hasattr/;
  const peloNome = await rodarProjetoReal(t, projeto(["import { subtrai } from '../src/contas.mjs';", "test('subtrai', () => assert.equal(subtrai(2, 1), 1));"]));
  assert.equal(peloNome.resultado.motivo, 'evidencia-invalida', JSON.stringify(peloNome.resultado));
  assert.match(peloNome.resultado.detalhe, /does not provide an export named 'subtrai'/);
  assert.match(peloNome.resultado.acao, ensina);
  assert.match(promptDe(peloNome.chamadas, 'tdd:portao'), ensina);
  const inteiro = await rodarProjetoReal(t, projeto(["import * as m from '../src/contas.mjs';", "test('subtrai', () => { assert.equal(typeof m.subtrai, 'function'); assert.equal(m.subtrai(2, 1), 1); });"]));
  assert.equal(inteiro.resultado.status, 'verde', JSON.stringify(inteiro.resultado.detalhe));
  assert.equal(inteiro.resultado.tdd.execucoes[0].tipoFalha, 'assercao');
  // Na base a função também falta, e a mesma orientação vale.
  const naBase = await rodar({ args: BASE, overrides: { 'tdd:vermelho': naCopia([[false, 'infra', 0]]) } });
  assert.match(naBase.resultado.acao, ensina);
  assert.match(promptDe(naBase.chamadas, 'tdd:portao'), ensina);
});

test('modulo-ausente: medição de outro comando, comando verde ou transcrição sem CRC válido é recusada', async () => {
  const modulo = moduloMedido('../src/constants', 'src/constants');
  const crcErrado = { ...saidaDoModulo([modulo]), conferencia: '00000000' };
  for (const [nome, saida, padrao, semResposta] of [
    ['outro comando', saidaDoModulo([modulo], { comando: 'node --test tests/a.test.js' }), /outro comando/],
    ['outra base', saidaDoModulo([modulo], { base: 'HEAD' }), /outra base/],
    ['comando verde', saidaDoModulo([modulo], { exitCode: 0 }), /não falhou/],
    ['CRC errado sem recoleta', crcErrado, /CRC-32/, ['recoleta:modulo-ausente:tdd']],
  ]) {
    const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, semResposta, overrides: portaoComModulo('../src/constants', [modulo], { saida }) });
    assert.equal(resultado.motivo, 'evidencia-invalida', nome);
    assert.match(resultado.detalhe, padrao, nome);
  }
  const recolhida = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/constants', [modulo], { saida: crcErrado, extra: { 'recoleta:modulo-ausente:tdd': () => comImpressao({ medicoes: [{ id: 'T1', saida: saidaDoModulo([modulo]) }] }) } }) });
  assert.equal(recolhida.resultado.status, 'verde', 'a recoleta única corrige a transcrição');
  const falhou = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/constants', [modulo], { extra: { 'tdd:modulo-ausente': () => comImpressao({ medicoes: [{ id: 'T1', falha: 'baseRef precisa ser HEAD ou SHA completo' }] }) } }) });
  assert.match(falhou.resultado.detalhe, /modulo-ausente\.mjs não mediu/);
  const outroEstado = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, semResposta: ['recoleta:modulo-ausente:tdd'], overrides: portaoComModulo('../src/constants', [modulo], { extra: { 'tdd:modulo-ausente': () => ({ medicoes: [{ id: 'T1', saida: saidaDoModulo([modulo]) }], impressaoAntes: IMP_C, impressaoDepois: IMP_D }) } }) });
  assert.match(outroEstado.resultado.detalhe, /impressão da worktree/, 'a conferência roda no mesmo estado medido no portão');
});

// 4.0.4: a 9ª rodada de uma entrega real parou porque o mecânico não conseguiu transcrever 28 JSONs de uns
// 6 KB cada (forma completa do script) na saída estruturada. A forma compacta tem tamanho que não depende
// da saída do runner nem do comando, e o controlador continua recalculando cada CRC.
const N_MODULOS = 32;
const portaoComMuitosModulos = ({ medicoes } = {}) => {
  const testes = Array.from({ length: N_MODULOS }, (_, i) => repro('C1', `tests/m${i + 1}.test.js`, `C${i + 1}`));
  const hashes = Object.fromEntries(testes.map(t => [t.path, `${'a'.repeat(64)}-${crc32Legado(`${t.path}\n${'a'.repeat(64)}`)}`]));
  const saidas = testes.map((t, i) => ({ id: `T${i + 1}`, saida: compactar({ base: SHA_BASE, teste: t.path, comando: t.comando, exitCode: 1,
    modulos: [{ ...moduloMedido(`../src/feature/m${i + 1}`, `src/feature/m${i + 1}`), importador: t.path }] }) }));
  return { testes, saidas, overrides: {
    ...UNIDADES_COM_MODULO,
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes }),
    'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: hashes, impressaoAntes: IMP_C, impressaoWorktree: IMP_C,
      execucoes: testes.map((_t, i) => ({ ...execucao(`T${i + 1}`, false, 'infra', 0), resumo: `Cannot find module '../src/feature/m${i + 1}'`, moduloAusente: `../src/feature/m${i + 1}` })) }),
    'tdd:modulo-ausente': () => comImpressao({ medicoes: medicoes ? medicoes(saidas) : saidas }),
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: hashes }),
  } };
};

test('modulo-ausente: 32 reproduções com módulo ausente cabem numa transcrição pequena e são aceitas', async () => {
  const { saidas, overrides } = portaoComMuitosModulos();
  let pedido = '';
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: { ...overrides, 'tdd:modulo-ausente': (_o, _c, p) => { pedido = p; return comImpressao({ medicoes: saidas }); } } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.tdd.execucoes.filter(e => e.moduloCriadoPelaEntrega === true).length, N_MODULOS);
  assert.equal(chamadas.filter(c => c.label === 'tdd:modulo-ausente').length, 1, 'uma chamada só');
  assert.ok(!chamadas.some(c => c.label === 'recoleta:modulo-ausente:tdd'), 'sem recoleta');
  assert.equal((pedido.match(/modulo-ausente\.mjs' --compacto /g) ?? []).length, N_MODULOS, 'todo comando pede a forma compacta');
  // O que o mecânico transcreve: menos de 280 bytes por teste, contra uns 6 KB na forma completa.
  const transcricao = JSON.stringify(comImpressao({ medicoes: saidas }));
  assert.ok(transcricao.length < N_MODULOS * 280, `transcrição de ${transcricao.length} bytes`);
  const completa = JSON.stringify({ base: SHA_BASE, teste: TESTE, comando: COMANDO_T1, exitCode: 1, modulos: [moduloMedido('../src/feature/m1', 'src/feature/m1')] });
  assert.ok(completa.length > 10 * JSON.stringify(saidas[0].saida).length, 'a forma compacta é uma fração da completa');
  // O tamanho não cresce com o comando nem com a saída do runner: só `alvo` (CRC) depende deles.
  const longo = compactar({ base: SHA_BASE, teste: TESTE, comando: `${COMANDO_T1} ${'--flag '.repeat(500)}`, exitCode: 1, modulos: [moduloMedido('../src/constants', 'src/constants')] });
  assert.equal(JSON.stringify(longo).length, JSON.stringify(saidaDoModulo([moduloMedido('../src/constants', 'src/constants')])).length);
});

test('modulo-ausente: CRC adulterado, alvo trocado ou candidato fora da lista é recusado', async () => {
  const modulo = moduloMedido('../src/constants', 'src/constants');
  const boa = saidaDoModulo([modulo]);
  const comModulo = (m) => comConferencia({ ...boa, modulos: [{ ...boa.modulos[0], ...m }] });
  for (const [nome, saida, padrao] of [
    ['conferência adulterada', { ...boa, conferencia: boa.conferencia.replace(/^./, c => c === '0' ? '1' : '0') }, /CRC-32/],
    ['presente omitido sem refazer a conferência', saidaDoModulo([moduloMedido('../src/constants', 'src/constants', { existe: { 'src/constants.ts': ['arquivo', 'arquivo'] } })]), null],
    ['CRC dos candidatos adulterado', comModulo({ candidatos: '00000000' }), /candidatos de .* divergem/],
    ['CRC dos candidatos fora do formato', comModulo({ candidatos: 'abc' }), /fora do formato/],
    ['alvo de outro comando', comConferencia({ ...boa, alvo: compactar({ base: SHA_BASE, teste: TESTE, comando: 'node --test tests/a.test.js', exitCode: 1, modulos: [] }).alvo }), /outro comando/],
    ['alvo de outra base', comConferencia({ ...boa, alvo: compactar({ base: 'HEAD', teste: TESTE, comando: COMANDO_T1, exitCode: 1, modulos: [] }).alvo }), /outra base/],
    ['presente fora dos candidatos', comModulo({ presentes: [{ path: 'src/outro.ts', worktree: 'ausente', base: 'ausente' }] }), /divergem/],
    ['presente sem estado', comModulo({ presentes: [{ path: 'src/constants.ts' }] }), /fora do formato/],
    ['resolvido vazio', comModulo({ resolvido: '' }), /fora do formato/],
    ['sem modulosNaSaida', (() => { const { modulosNaSaida: _, ...r } = boa; return comConferencia(r); })(), /fora do formato/],
    ['modulosNaSaida menor que a lista', comConferencia({ ...boa, modulosNaSaida: 0 }), /fora do formato/],
  ]) {
    if (padrao === null) {
      // O script relatou o candidato existente; a transcrição que o apaga sem refazer a conferência não confere.
      const { presentes, ...semPresentes } = saida.modulos[0];
      assert.equal(presentes.length, 1, nome);
      const adulterada = { ...saida, modulos: [{ ...semPresentes, presentes: [] }] };
      const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, semResposta: ['recoleta:modulo-ausente:tdd'], overrides: portaoComModulo('../src/constants', [modulo], { saida: adulterada }) });
      assert.equal(resultado.motivo, 'evidencia-invalida', nome);
      assert.match(resultado.detalhe, /CRC-32/, nome);
      continue;
    }
    const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, semResposta: ['recoleta:modulo-ausente:tdd'], overrides: portaoComModulo('../src/constants', [modulo], { saida }) });
    assert.equal(resultado.motivo, 'evidencia-invalida', `${nome}: ${JSON.stringify(resultado)}`);
    assert.match(resultado.detalhe, padrao, nome);
  }
});

test('modulo-ausente: com mais erros de módulo do que a forma compacta leva, o teste não conta como vermelho', async () => {
  // Seis módulos válidos e declarados: a forma compacta leva cinco e conta seis; o sexto não foi conferido.
  const modulos = Array.from({ length: 6 }, (_, i) => moduloMedido(`../src/feature/m${i}`, `src/feature/m${i}`));
  const saida = saidaDoModulo(modulos);
  assert.deepEqual([saida.modulosNaSaida, saida.modulos.length], [6, 5]);
  const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/feature/m0', modulos) });
  assert.equal(resultado.motivo, 'evidencia-invalida', JSON.stringify(resultado));
  assert.match(resultado.detalhe, /6 erros de módulo distintos, e a conferência cobre só 5/);
  // Com cinco, todos conferidos, o vermelho vale.
  const cinco = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/feature/m0', modulos.slice(0, 5)) });
  assert.equal(cinco.resultado.status, 'verde', JSON.stringify(cinco.resultado.detalhe));
});

test('modulo-ausente: medição faltando para um teste é recusada, mesmo com as outras certas', async () => {
  const semT7 = saidas => saidas.filter(m => m.id !== 'T7');
  const { overrides } = portaoComMuitosModulos({ medicoes: semT7 });
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: { ...overrides, 'recoleta:modulo-ausente:tdd': overrides['tdd:modulo-ausente'] } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'evidencia-invalida');
  assert.match(resultado.detalhe, /sem medição para T7/);
  assert.ok(chamadas.some(c => c.label === 'recoleta:modulo-ausente:tdd'), 'a falta pede a recoleta única');
  assert.ok(!chamadas.some(c => c.label.startsWith('impl:')));
  // Com a recoleta completa, o portão passa.
  const { overrides: completos, saidas } = portaoComMuitosModulos({ medicoes: semT7 });
  const recolhida = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: { ...completos, 'recoleta:modulo-ausente:tdd': () => comImpressao({ medicoes: saidas }) } });
  assert.equal(recolhida.resultado.status, 'verde', JSON.stringify(recolhida.resultado.detalhe));
});

test('modulo-ausente: sem tabela das unidades, sem impressão, com casos executados ou declarado só pela raiz, não chama o script e é inválido', async () => {
  const modulo = moduloMedido('../src/constants', 'src/constants');
  for (const [nome, extra, padrao] of [
    ['SPEC sem a tabela do template (arquivos do agente)', { 'spec:ids': DEFAULTS['spec:ids'], 'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'u', arquivos: 'src/a.js, ./', criterios: ['C1'] }] }) }, /tabela Unidades de trabalho/],
    ['medição do portão sem impressão', { 'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), execucoes: [{ ...execucao('T1', false, 'infra', 0), moduloAusente: '../src/constants' }] }) }, /impressão da worktree/],
    ['caso executado ao lado do erro de módulo', { 'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), impressaoAntes: IMP_C, impressaoWorktree: IMP_C, execucoes: [{ ...execucao('T1', false, 'infra', 1), moduloAusente: '../src/constants' }] }) }, /erro de import, sintaxe ou infraestrutura/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/constants', [modulo], { extra }) });
    assert.equal(resultado.motivo, 'evidencia-invalida', `${nome}: ${JSON.stringify(resultado)}`);
    assert.match(resultado.detalhe, padrao, nome);
    assert.ok(!chamadas.some((c) => c.label === 'tdd:modulo-ausente'), nome);
  }
  // Área de unidade vazia (raiz) não declara módulo nenhum, mesmo vinda da tabela.
  const raiz = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/outro', [moduloMedido('../src/outro', 'src/outro')], { extra: { 'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), unidades: [{ id: 'U1', arquivos: ['src/a.js', './'] }] }) } }) });
  assert.match(raiz.resultado.detalhe ?? '', /não está declarado/, JSON.stringify(raiz.resultado));
});

test('modulo-ausente: pendências ainda não criadas na pasta da unidade não são módulo da entrega', async () => {
  const pend = 'src/feature/pendencias.md';
  const modulo = moduloMedido('../src/feature/pendencias.md', pend);
  const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE, pendenciasPath: pend }, overrides: portaoComModulo('../src/feature/pendencias.md', [modulo]) });
  assert.equal(resultado.motivo, 'evidencia-invalida', JSON.stringify(resultado));
  assert.match(resultado.detalhe, /é teste, apoio, SPEC ou pendências/);
  // O próprio arquivo de teste também não é módulo da entrega.
  const proprio = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('./a.test.js', [moduloMedido('./a.test.js', TESTE)], { extra: { 'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), unidades: [{ id: 'U1', arquivos: ['src/a.js', 'tests/'] }] }) } }) });
  assert.equal(proprio.resultado.motivo, 'evidencia-invalida', JSON.stringify(proprio.resultado));
});

test('modulo-ausente: controle de preservação com import ausente continua inválido e não chama o script', async () => {
  const modulo = moduloMedido('../src/constants', 'src/constants');
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/constants', [modulo], {
    extra: {
      'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), ids: ['C1', 'C2'], tipos: { C1: 'reproducao', C2: 'preservacao' } }),
      'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), criterios: [{ id: 'C1', texto: 'faz X' }, { id: 'C2', texto: 'mantém Y' }], unidades: [{ id: 'U1', titulo: 'unidade 1', arquivos: 'src/a.js, src/constants.ts', criterios: ['C1', 'C2'] }] }),
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2', 'tests/b.test.js')] }),
      'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { [TESTE]: HASH_A, 'tests/b.test.js': HASH_A }, execucoes: [execucao('T1', false), { ...execucao('T2', false, 'infra', 0), moduloAusente: '../src/constants' }] }),
    },
  }) });
  assert.equal(resultado.motivo, 'evidencia-invalida', JSON.stringify(resultado));
  assert.match(resultado.detalhe, /T2 \(C2\)/);
  assert.ok(!chamadas.some((c) => c.label === 'tdd:modulo-ausente'));
});

test('modulo-ausente: depois da implementação, o import ausente na validação continua erro', async () => {
  const modulo = moduloMedido('../src/constants', 'src/constants');
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: portaoComModulo('../src/constants', [modulo], {
    extra: { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), verde: false, execucoes: [{ ...execucao('T1', false, 'infra', 0), resumo: "Cannot find module '../src/constants'", moduloAusente: '../src/constants' }] }) },
  }) });
  assert.notEqual(resultado.status, 'verde', JSON.stringify(resultado));
  assert.ok(!chamadas.some((c) => c.label === 'tdd:modulo-ausente' && c.opts.phase !== 'TDD'), 'a validação não confere módulo ausente');
});

test('re9: apoio do portão vai para a cópia da base', async () => {
  let prompt = '';
  await rodar({ args: BASE, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: ['tests/helpers/f.js'] }),
    'tdd:vermelho': (o, _c, p) => { prompt = p; return naCopia([[false]])(o); },
  } });
  assert.match(prompt, /--apoio '\["tests\/helpers\/f\.js"\]'/);
});

test('retomada com apoio confere testes obrigatórios e cada hash extra da cópia contra o apoio protegido', async () => {
  const helper = 'tests/helpers/f.js', fixture = 'tests/fixtures/entrada.json';
  const portao = () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: [helper, fixture] });
  const dir = resolve(tmpdir(), 'odin-base-Ab123c');
  const original = { dir, sha: SHA_BASE, hashesDosTestes: { [TESTE]: HASH_A } };
  const recoleta = 'recoleta:hashes-copia:tdd';
  for (const [nome, mapa, esperado, registro, dirExecutado = dir] of [
    ['só testes', { [TESTE]: HASH_A }, 'verde'],
    ['um dos dois apoios', { [TESTE]: HASH_A, [fixture]: hashDeApoio(fixture) }, 'verde'],
    ['apoio ausente no disco', { [TESTE]: HASH_A, [helper]: 'ausente' }, /apoio.*diverge/],
    ['apoio com outros bytes', { [TESTE]: HASH_A, [helper]: hashDeApoio(helper, 'a') }, /apoio.*diverge/],
    ['teste omitido', { [helper]: hashDeApoio(helper) }, 'verde', original],
    ['outro arquivo', { [TESTE]: HASH_A, 'src/a.js': hashDeApoio('src/a.js') }, 'verde', original],
    ['mapa ilegível', 'truncado', 'verde', original],
    ['erro de transcrição no teste', { [TESTE]: HASH_A.slice(0, -1) }, 'verde', original],
    ['registro inacessível', undefined, /saída original da cópia executada indisponível/, {}],
    ['resposta antiga sem diretório para ligar à origem', {}, /saída original da cópia executada indisponível/, original, ''],
    ['localizador relativo não autoriza leitura', {}, /outra origem/, original, '../odin-base-Ab123c'],
    ['trocados localizador e recibo, só A rodou', {}, /outra origem/, { ...original, dir: dir.replace('Ab123c', 'De456f') }, dir.replace('Ab123c', 'De456f')],
    ['outra cópia do mesmo commit', {}, /outra origem/, { ...original, dir: 'outra-copia' }],
    ['outro SHA no registro', {}, /outra origem/, { ...original, sha: 'a'.repeat(40) }],
    ['registro ainda incompleto', {}, /sem hash para tests\/a\.test\.js/, { ...original, hashesDosTestes: {} }],
    ['registro com apoio extra', {}, /somente os testes da SPEC/, { ...original, hashesDosTestes: { ...original.hashesDosTestes, [helper]: hashDeApoio(helper) } }],
    ['registro original atesta outros bytes', {}, /não executou os testes atuais/, { ...original, hashesDosTestes: { [TESTE]: HASH_B } }],
    ['teste diferente', { [TESTE]: HASH_B, [helper]: hashDeApoio(helper) }, /não executou os testes atuais/],
    ['extra ilegível seguido de teste diferente', { lixo: '?', [TESTE]: HASH_B }, /não executou os testes atuais/],
    ['teste ilegível seguido de apoio divergente', { [TESTE]: '?', [helper]: hashDeApoio(helper, 'a') }, /apoio.*diverge/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...BASE, vinculoExecucaoTdd: { idEvidencia: ID_EVIDENCIA, origem: 'transcript de T1', dir, sha: SHA_BASE, hashesDosTestes: original.hashesDosTestes } }, overrides: {
      'tdd:portao': portao,
      'tdd:vermelho': o => { const r = naCopia([[false]])(o); r.copiaBase = { ...r.copiaBase, dir: dirExecutado, hashesDosTestes: mapa }; return r; },
      [recoleta]: () => registro,
    } });
    const pedidos = chamadas.filter(c => c.label === recoleta);
    assert.equal(pedidos.length, registro && dirExecutado === dir ? 1 : 0, nome);
    if (pedidos.length) {
      assert.equal(pedidos[0].opts.agentType, 'odin:revisor');
      assert.match(pedidos[0].prompt, /stdout original/);
      assert.match(pedidos[0].prompt, /Não execute comandos/);
      assert.ok(!pedidos[0].prompt.includes(HASH_A));
    }
    if (esperado === 'verde') {
      assert.equal(resultado.status, 'verde', nome);
      assert.deepEqual(resultado.tdd.apoio, [helper, fixture]);
    } else {
      assert.equal(resultado.status, 'erro', nome);
      assert.equal(resultado.fase, 'TDD', nome);
      assert.match(resultado.detalhe, esperado, nome);
      if (registro && nome !== 'registro original atesta outros bytes') {
        assert.equal(resultado.campo, 'copiaBase.hashesDosTestes', nome);
        assert.equal(resultado.chamada, 'tdd:vermelho', nome);
        assert.equal(resultado.recoleta, pedidos.length ? recoleta : null, nome);
      }
      assert.ok(!chamadas.some(c => c.label.startsWith('impl:')), nome);
    }
  }
});

test('retomada recolhe só a declaração do apoio e mantém a produção na detecção de implementação', async () => {
  const helper = 'tests/helpers/f.js';
  const portao = () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: ['src/a.js', helper] });
  for (const args of [BASE, { ...ARGS, rebaselineTdd: REB }]) {
    const alteracoes = ALTERADO([TESTE, 'src/a.js', helper]);
    const { resultado, chamadas } = await rodar({ args, overrides: {
      'tdd:portao': portao,
      'recoleta:apoio:tdd': () => ({ apoio: [helper] }),
      'tdd:vermelho': args.vermelhoNaBase ? naCopia([[false]]) : o => ({ ...vermelhoCom([true])(o), alteracoes }),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.deepEqual(resultado.tdd.apoio, [helper]);
    assert.deepEqual(resultado.tdd.implementacaoPreexistente.arquivos, ['src/a.js']);
    const pedidos = chamadas.filter(c => c.label === 'recoleta:apoio:tdd');
    assert.equal(pedidos.length, 1);
    assert.deepEqual(pedidos[0].opts.schema.required, ['apoio']);
    assert.equal(pedidos[0].opts.schema.additionalProperties, false);
    assert.equal(pedidos[0].opts.agentType, 'odin:revisor');
    assert.equal(chamadas.filter(c => c.label === 'tdd:portao').length, 1);
  }
});

test('recoleta do apoio na retomada não pode acrescentar caminhos, perder apoio ou manter produção', async () => {
  const helper = 'tests/helpers/f.js';
  for (const resposta of [null, {}, { apoio: [] }, { apoio: [helper, 'tests/novo.js'] }, { apoio: [helper, 'src/a.js'] }]) {
    const { resultado, chamadas } = await rodar({ args: BASE, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: [helper, 'src/a.js'] }),
      'recoleta:apoio:tdd': () => resposta,
    } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.fase, 'TDD');
    assert.equal(resultado.campo, 'apoio');
    assert.ok(JSON.stringify(resultado.detalhe).includes('src/a.js'));
    assert.equal(chamadas.filter(c => c.label === 'recoleta:apoio:tdd').length, 1);
    assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho' || c.label.startsWith('impl:')));
  }
});

test('re9: vermelhoNaBase sem baseRef ou não booleano é erro de args antes de qualquer agente', async () => {
  for (const args of [{ ...ARGS, origemBase: null, vermelhoNaBase: true }, { ...ARGS, baseRef: SHA_BASE, vermelhoNaBase: 'sim' }]) {
    const { resultado, chamadas } = await rodar({ args });
    assert.equal(resultado.status, 'erro', JSON.stringify(args));
    assert.equal(resultado.fase, 'Args');
    assert.equal(chamadas.length, 0);
  }
});

// Decisão do dono de 2026-11-03: no Solo, a exceção passa para o Loop no perfil máximo. A forma
// natural do Solo é por fases: a fase 1 (C1) teve vermelho e foi implementada, a fase 2 (C2) não
// tem reprodução vermelha. O run só com `autorizacoesTdd` gasta um run máximo e bloqueia, porque
// C1 já passa na worktree; com `baseRef` + `vermelhoNaBase`, C1 é vermelho na cópia da base e a
// autorização cobre só C2. As docs (escada-ponytail.md, entregar) mandam o segundo caminho.
test('re-solo: entrega que chega do Solo com fase implementada só fecha com vermelhoNaBase e a autorização restrita ao critério sem vermelho', async () => {
  const AUT_C2 = { ...AUT, criterios: ['C2'], evidencia: 'Solo, fase 2: a reprodução de C2 nasceu verde' };
  const literal = await rodar({ args: { ...MAX, baseRef: SHA_BASE, autorizacoesTdd: [AUT_C2] }, overrides: {
    ...specCom(['C1', 'C2']),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1'), repro('C2')] }),
    'tdd:vermelho': (o) => ({ ...vermelhoCom([true], [true])(o), alteracoes: { comparadoCom: SHA_BASE, alterados: [TESTE, 'src/fase1.js'], adicionados: [TESTE] } }),
  } });
  assert.equal(literal.resultado.status, 'bloqueado', JSON.stringify(literal.resultado));
  assert.equal(literal.resultado.motivo, 'implementacao-preexistente');
  assert.match(literal.resultado.acao, /vermelhoNaBase=true/);
  assert.ok(!literal.chamadas.some((c) => c.label.startsWith('impl:')));
  const naBase = await rodar({ args: { ...BASE, perfil: 'maximo', autorizacoesTdd: [AUT_C2] }, overrides: {
    ...specCom(['C1', 'C2']),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), repro('C2')] }),
    'tdd:vermelho': naCopia([[false], [true]]),
  } });
  assert.equal(naBase.resultado.status, 'verde', JSON.stringify(naBase.resultado));
  assert.equal(naBase.resultado.tdd.modo, 'base');
  assert.equal(naBase.resultado.tdd.continuidade.rebaseline, null);
  assert.deepEqual(naBase.resultado.tdd.continuidade.autorizacoes.map((a) => a.criteriosCobertos), [['C2']]);
  assert.ok(naBase.chamadas.some((c) => c.label.startsWith('impl:')));
});

// retomada-excecao-12 e -13: baseRef validada em Args; revisão e auditoria leem o diff contra a base.
test('re12: baseRef malformada é erro de args antes de qualquer agente', async () => {
  for (const baseRef of ['--upload-pack=x', 'a..b', 'HEAD~1..HEAD', 'a b', 42, '', '-x']) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef } });
    assert.equal(resultado.status, 'erro', JSON.stringify(baseRef));
    assert.equal(resultado.fase, 'Args');
    assert.equal(chamadas.length, 0);
  }
});

// Decisão 24 do dono (2026-11-03): "Exigir SHA completo na baseRef. Fora disso, erro de argumentos
// antes de qualquer agente." Uma tag de data como 20261103 era lida como SHA abreviado e o run
// parava por engano na conferência da cópia; um SHA abreviado, sem o sha de alteracoes, não
// separava dois commits com o mesmo prefixo. Vale para todo uso da baseRef: a revisão contra a base
// e o vermelhoNaBase.
test('d24: baseRef que não é SHA completo é erro de Args antes de qualquer agente, com o valor recebido e como obter o SHA', async () => {
  const valores = ['main', 'v3.24.0', '20261103', SHA_BASE.slice(0, 7), SHA_BASE.slice(0, 39), `${SHA_BASE}0`, 'g'.repeat(40), 'HEAD~1', 'origin/main', 42];
  for (const baseRef of valores) {
    for (const extra of [{}, { vermelhoNaBase: true }]) {
      const nome = `${JSON.stringify(baseRef)}${extra.vermelhoNaBase ? ' com vermelhoNaBase' : ''}`;
      const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef, ...extra } });
      assert.equal(resultado.status, 'erro', `${nome}: ${JSON.stringify(resultado)}`);
      assert.equal(resultado.fase, 'Args', nome);
      assert.equal(chamadas.length, 0, `${nome}: nenhum agente`);
      assert.ok(resultado.detalhe.includes(`recebi ${JSON.stringify(baseRef)}`), `${nome}: o detalhe nomeia o valor recebido (${resultado.detalhe})`);
      assert.match(resultado.detalhe, /SHA completo/, nome);
      assert.ok(resultado.acao.includes("git rev-parse --verify '<ref>^{commit}'"), `${nome}: a ação dá o comando do SHA (${resultado.acao})`);
      assert.ok(resultado.acao.includes('origem aprovada'), nome);
      assert.match(resultado.acao, /run novo/, nome);
    }
  }
});

test('d24: baseRef SHA completo de 40 ou 64 caracteres passa, e maiúsculas valem em minúsculas nos comandos e no relatório', async () => {
  const sha256 = '0123456789abcdef'.repeat(4);
  for (const [nome, baseRef, esperado] of [['SHA-1', SHA_BASE, SHA_BASE], ['SHA-256', sha256, sha256], ['SHA-1 em maiúsculas', SHA_BASE.toUpperCase(), SHA_BASE], ['SHA-256 em maiúsculas', sha256.toUpperCase(), sha256]]) {
    let prompt = '';
    const { resultado } = await rodar({ args: { ...ARGS, baseRef }, overrides: { 'tdd:vermelho': (o, _c, p) => { prompt = p; return DEFAULTS['tdd:vermelho'](o); } } });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.tdd.baseRef, esperado, nome);
    assert.ok(prompt.includes(`alteracoes '${esperado}'`), `${nome}: o comando de alteracoes leva a forma minúscula`);
    assert.ok(!prompt.includes(esperado.toUpperCase()), `${nome}: nenhuma forma maiúscula no prompt`);
  }
  let promptBase = '';
  const naBase = await rodar({ args: { ...BASE, baseRef: SHA_BASE.toUpperCase() }, overrides: { 'tdd:vermelho': (o, _c, p) => { promptBase = p; return naCopia([[false]])(o); } } });
  assert.equal(naBase.resultado.status, 'verde', JSON.stringify(naBase.resultado));
  assert.ok(promptBase.includes(`criar '${SHA_BASE}'`), 'a cópia da base é criada com a forma minúscula');
});

test('re13: auditoria e as três lentes pedem a origem registrada, inclusive sem baseRef explícita', async () => {
  const prompts = {};
  const guardar = (rotulo, padrao) => (o, _c, p) => { prompts[o.label] = p; return DEFAULTS[padrao](o); };
  const args = { ...MAX, origemBase: { branchSpec: SHA_BASE } };
  const { resultado } = await rodar({ args, overrides: { 'ponytail:': guardar('ponytail', 'ponytail:'), 'rev:': guardar('rev', 'rev:') } });
  assert.equal(resultado.status, 'verde');
  for (const l of ['ponytail:i1', 'rev:corretude:i1', 'rev:seguranca-bordas:i1', 'rev:ponytail-arquitetura:i1']) {
    assert.match(prompts[l], new RegExp(`inspecionar-git\\.mjs' diff '\\[.*\\]' '${SHA_BASE}'`), l);
    assert.match(prompts[l], /inclusive commits da entrega/, l);
  }
  assert.match(prompts['ponytail:i1'], new RegExp(`toda a entrega desde a base ${SHA_BASE}`));
});

test('entrada direta recusa ausência da origem e base de PR divergente antes de despachar', async () => {
  const configuracoes = [
    ARGS,
    { ...ARGS, baseRef: SHA_BASE },
    { ...ARGS, origemBase: { step5: SHA_BASE, branchSpec: SHA_OUTRO } },
    { ...ARGS, origemBase: { step5: SHA_BASE }, baseRef: SHA_OUTRO },
  ];
  for (const args of configuracoes) {
    const { resultado, chamadas } = await rodar({ args, origemDaFixture: false });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.fase, 'Args');
    assert.deepEqual(chamadas, []);
  }
  for (const baseConferida of [null, SHA_OUTRO]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, origemBase: { step5: SHA_BASE } },
      overrides: { 'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), baseConferida }) } });
    assert.equal(resultado.status, 'bloqueado');
    assert.match(resultado.detalhe, /conferência Git da origem/);
    assert.deepEqual(chamadas.map(c => c.label), ['spec:ids']);
  }
});

test('re13: Git real: a revisão do Loop inclui o checkpoint Solo já integrado ao alvo', async () => {
  const dir = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-base-')));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
  const git = (...a) => { const r = spawnSync('git', a, { cwd: dir, env, encoding: 'utf8', timeout: 10000 }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  const commit = (m) => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', m);
  try {
    git('init', '-qb', 'principal'); mkdirSync(resolve(dir, 'src'));
    writeFileSync(resolve(dir, 'src/a.js'), 'export const a = 1;\n');
    git('add', '--', 'src/a.js'); commit('base');
    const base = git('rev-parse', 'HEAD');
    git('switch', '-qc', 'entrega');
    writeFileSync(resolve(dir, 'src/a.js'), 'export const a = 1;\nexport const CHECKPOINT_INTEGRADO = 2;\n');
    git('add', '--', 'src/a.js'); commit('checkpoint do Solo');
    git('branch', '-f', 'principal', 'HEAD');
    writeFileSync(resolve(dir, 'src/b.js'), 'export const SEGUNDA_ETAPA = 3;\n');
    git('add', '--', 'src/b.js'); commit('segundo checkpoint');
    const scriptsDir = resolve(HARNESS, '../../scripts');
    const helper = spawnSync(process.execPath, [resolve(scriptsDir, 'inspecionar-git.mjs'), 'base-loop', JSON.stringify({ step5: base })],
      { cwd: dir, env, encoding: 'utf8', timeout: 10000 });
    assert.equal(helper.status, 0, helper.stderr);
    assert.equal(helper.stdout.trim(), base);
    const basePr = git('merge-base', 'principal', 'HEAD');
    assert.equal(git('diff', '--name-only', basePr, 'HEAD'), 'src/b.js');
    writeFileSync(resolve(dir, 'spec.md'), specification(LEGACY_QUALITY));
    const args = { ...ARGS, workspaceRoot: dir, branch: 'entrega', specPath: 'spec.md', scriptsDir, origemBase: { step5: base } };
    const divergente = await rodar({ args: { ...args, baseRef: basePr } });
    assert.equal(divergente.resultado.fase, 'Args');
    assert.deepEqual(divergente.chamadas, []);
    for (const branch of ['principal', 'entrega']) {
      let lido;
      const { resultado, chamadas } = await rodar({ args: { ...args, branch }, overrides: {
        'spec:ids': (_o, _c, prompt) => {
          const medicao = spawnSync('sh', ['-c', prompt.match(/```bash\n\s*(.*?)\n/)[1]], { cwd: dir, env, encoding: 'utf8', timeout: 10000 });
          const preflight = JSON.parse(medicao.stdout);
          assert.equal(medicao.status, branch === 'entrega' ? 0 : 1, medicao.stdout + medicao.stderr);
          if (medicao.status === 0) assert.equal(preflight.baseConferida, base);
          return preflight;
        },
        'ponytail:': (_o, _c, prompt) => {
          const r = spawnSync('sh', ['-c', prompt.match(/```sh\n([\s\S]*?)\n```/)[1]], { cwd: dir, env, encoding: 'utf8', timeout: 10000 });
          assert.equal(r.status, 0, r.stderr);
          lido = r.stdout;
          return DEFAULTS['ponytail:']();
        },
      } });
      if (branch !== 'entrega') {
        assert.equal(resultado.status, 'bloqueado');
        assert.match(resultado.detalhe, /branch ativa difere/);
        assert.deepEqual(chamadas.map(c => c.label), ['spec:ids']);
        continue;
      }
      assert.match(lido, /CHECKPOINT_INTEGRADO/);
      assert.match(lido, /SEGUNDA_ETAPA/);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── 2026-11-02 (2.6.0), parte 2: validação × ambiente, impressão, escada e revisão ───────────
// Porte da outra 2.5 nas áreas de validação e reuso, escada e revisão. Cada caso cita o item da
// comparação (vrN = validacao-reuso-N, erN = escada-revisao-N, arN = args-relatorio-N).

// Falha de ambiente típica: cache do uv sem escrita. `T1_CMD` é o comando do teste da SPEC default.
const EPERM = { comando: 'uv run pytest', resumo: 'PermissionError: [Errno 13] Permission denied: ~/.cache/uv', natureza: 'ambiente', evidencia: 'UV_CACHE_DIR não gravável (EACCES em ~/.cache/uv)' };
const ASSERCAO_SOBRE_PERMISSAO = "AssertionError [ERR_ASSERTION]: Expected values to be strictly equal: actual undefined; expected 'EACCES'";
const T1_CMD = repro('C1').comando;
const ARGS_COM_UV = { ...ARGS, validacoes: [...ARGS.validacoes, EPERM.comando] };
const validarAmbiente = (extra = {}) => (o) => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [EPERM], ...extra });
// O pedido da validação leva um comando do projeto por linha (issue 297).
const pedeValidacao = (prompt, comando) => prompt.includes(`\n    - \`${comando}\`\n`);
const promptDe = (chamadas, rotulo, n = 0) => chamadas.filter((c) => c.label === rotulo)[n].prompt;

// validacao-reuso-1 / escada-revisao-4: natureza da falha de validação, distinta de tipoFalha.
test('vr1: a validação pede a natureza de cada falha, campo distinto de tipoFalha, e o schema só aceita os três valores', async () => {
  const { chamadas } = await rodar({ args: ARGS });
  const v = chamadas.find((c) => c.label === 'validar:i1');
  assert.match(v.prompt, /inclusive de teste da SPEC/);
  assert.match(v.prompt, /DISTINTO de tipoFalha/);
  assert.match(v.prompt, /UV_CACHE_DIR/);
  assert.match(v.prompt, /Não reescreva comandos para contornar ambiente/);
  const item = v.opts.schema.properties.falhas.items;
  assert.deepEqual(item.properties.natureza.enum, ['funcional', 'ambiente', 'indeterminada']);
  assert.equal(item.properties.evidencia.type, 'string');
  assert.deepEqual(item.required, ['comando', 'resumo'], 'natureza é opcional: ausente vira indeterminada');
});

test('vr1: falha sem natureza (ou fora do enum) vira indeterminada no histórico e no resumo da escalada', async () => {
  const { resultado } = await rodar({ args: { ...ARGS, validacoes: ['npm test', 'npm run lint', 'npm run build'] }, overrides: {
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [
      FALHA_FUNCIONAL,
      { comando: 'npm run lint', resumo: 'símbolo indefinido', evidencia: 'no-undef: count' },
      { comando: 'npm run build', resumo: 'build falhou', natureza: 'AMBIENTE', evidencia: 'Cannot find module builder' },
    ] }),
  } });
  assert.equal(resultado.status, 'escalado', JSON.stringify(resultado));
  assert.deepEqual(resultado.historico[0].validacoes.map((f) => f.natureza), ['funcional', 'indeterminada', 'indeterminada']);
  assert.deepEqual(resultado.resumoDaEscalada.falhasDeValidacaoPorNatureza, { funcional: 1, indeterminada: 2 });
});

// validacao-reuso-2 / validacao-reuso-11: falha só de ambiente para o run em vez de virar correção.
test('vr2: falha só de ambiente com os testes da SPEC verdes encerra na iteração 1, sem devolver correção nem revisar', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, validacoes: ['uv run pytest'] }, overrides: { 'validar:': validarAmbiente() } });
  assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
  assert.equal(resultado.fase, 'Validar');
  assert.equal(resultado.motivo, 'ambiente');
  assert.equal(resultado.iteracao, 1);
  assert.equal(resultado.detalhe[0].evidencia, EPERM.evidencia);
  assert.equal(chamadas.filter((c) => c.label.startsWith('impl:')).length, 1);
  assert.ok(!chamadas.some((c) => c.label.startsWith('ponytail:') || c.label.startsWith('rev:')), 'parada antes da auditoria e das lentes');
  assert.equal(resultado.tdd.execucoes.length, 1, 'a parada leva o relatório do portão');
  assert.deepEqual(resultado.historico, [{ iteracao: 1, validacaoVerde: false, validacoes: [EPERM], findings: [] }]);
  assert.deepEqual(resultado.validacoesReaproveitadas, []);
  assert.match(resultado.acao, /NÃO reverta/);
  assert.match(resultado.acao, /rebaselineTdd/);
  assert.match(resultado.acao, /vermelhoNaBase/);
  assert.match(resultado.acao, /nunca preenchidos pelo agente/);
  assert.match(resultado.acao, /sem validacaoAnterior/);
  assert.match(resultado.acao, /resumeFromRunId devolveria/);
  assert.match(resultado.acao, /não foi descartada/);
});

test('vr2: teste da SPEC que sai infra, com falha de ambiente do mesmo comando e erro do sistema, também para', async () => {
  const evidencia = "EACCES: permission denied, mkdir '/root/.cache/x'";
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'validar:': validarAmbiente({ execucoes: [{ ...execucao('T1', false, 'infra'), resumo: evidencia }], falhas: [{ comando: `  ${T1_CMD} `, resumo: 'cache do XDG_CACHE_HOME sem escrita', natureza: 'ambiente', evidencia }] }),
  } });
  assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
  assert.equal(resultado.motivo, 'ambiente');
});

test('vr2: import quebrado pela implementação e rotulado de ambiente, sem erro do sistema, não para: o loop corrige', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': (o) => vez++ === 0
      ? { ...DEFAULTS['validar:'](o), verde: false, execucoes: [execucao('T1', false, 'infra')], falhas: [{ comando: T1_CMD, resumo: "Cannot find module './calc'", natureza: 'ambiente' }] }
      : DEFAULTS['validar:'](o),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 2);
  assert.match(promptDe(chamadas, 'impl:U1', 1), /corrija o código sem editar o teste/);
});

for (const [caso, extra] of [
  ['ao lado de falha funcional', { falhas: [EPERM, FALHA_FUNCIONAL] }],
  ['com reprodução vermelha por asserção', { execucoes: [execucao('T1', false)] }],
  ['com teste infra sem falha de ambiente do mesmo comando', { execucoes: [execucao('T1', false, 'infra')] }],
  ['com a execução do teste da SPEC faltando', { execucoes: [] }],
  ['com teste que saiu 0 sem executar caso', { execucoes: [execucao('T1', true, 'nenhuma', 0)] }],
]) {
  test(`vr2: ambiente ${caso} não para e nunca fecha verde`, async () => {
    const { resultado } = await rodar({ semResposta: ['recoleta:execucoes:i1', 'recoleta:execucoes:i2', 'recoleta:execucoes:i3'], args: ARGS_COM_UV, overrides: { 'validar:': validarAmbiente(extra) } });
    assert.notEqual(resultado.motivo, 'ambiente', JSON.stringify(resultado));
    assert.equal(resultado.status, 'escalado');
  });
}

// validacao-reuso-3: hashes conferidos antes; a parada leva o histórico.
test('vr3: teste da SPEC alterado não se esconde atrás de falha só de ambiente: segue para o bloqueante', async () => {
  let vez = 0;
  const { resultado } = await rodar({ args: ARGS_COM_UV, overrides: {
    'validar:': (o) => vez++ === 0
      ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_FUNCIONAL] }
      : validarAmbiente({ hashesDosTestes: { [TESTE]: HASH_B } })(o),
  } });
  assert.equal(resultado.status, 'escalado', JSON.stringify(resultado));
  assert.notEqual(resultado.motivo, 'ambiente');
  assert.ok(resultado.historico[1].findings.some((f) => f.origem === 'testes-intactos'));
});

test('vr3: parada por ambiente na iteração 2 leva o histórico da 1, com a natureza normalizada', async () => {
  let vez = 0;
  const { resultado } = await rodar({ args: ARGS_COM_UV, overrides: {
    'validar:': (o) => vez++ === 0 ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_FUNCIONAL] } : validarAmbiente()(o),
  } });
  assert.equal(resultado.motivo, 'ambiente', JSON.stringify(resultado));
  assert.equal(resultado.iteracao, 2);
  assert.equal(resultado.historico.length, 2);
  assert.equal(resultado.historico[0].validacoes[0].natureza, 'funcional');
  assert.equal(resultado.historico[1].validacoes[0].natureza, 'ambiente');
  assert.equal(resultado.historico[1].iteracao, 2);
});

test('vr3: hash que não confere nem na recoleta continua erro de evidência, mesmo com falha só de ambiente', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...BASE_C,
    'validar:': validarAmbiente({ hashesDosTestes: { [TESTE]: SHA_C } }),
    'hashes:': () => ({ hashesDosTestes: { [TESTE]: HASH_C_TROCADO } }),
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Validar');
  assert.equal(resultado.motivo, undefined, 'erro de evidência não vira ambiente');
  assert.match(resultado.acao, /não prova alteração/);
});

// validacao-reuso-4: correções levam a natureza e a proibição de contornar ambiente.
test('vr4: as correções da iteração 2 levam a natureza de cada falha e a regra de não contornar ambiente', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS_COM_UV, overrides: {
    'validar:': (o) => vez++ === 0 ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [EPERM, { comando: 'npm test', resumo: 'soma errada', evidencia: FALHA_FUNCIONAL.evidencia }] } : DEFAULTS['validar:'](o),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 2);
  const impl2 = promptDe(chamadas, 'impl:U1', 1);
  assert.match(impl2, /"natureza":"ambiente"/);
  assert.match(impl2, /"natureza":"indeterminada"/);
  assert.match(impl2, /"validacaoVerde":false/);
  assert.match(impl2, /natureza "ambiente" nas correções[\s\S]*NÃO se corrige mudando código nem teste/);
});

test('vr4: teste da SPEC vermelho por infra depois da implementação separa import do código de ambiente; asserção continua mandando passar', async () => {
  const casos = [
    ['reprodução infra', {}, [repro('C1')], ['infra'], /não altere código nem teste[\s\S]*pendência/],
    ['controle infra', { ...specCom(['C1', 'C2'], preserva('C2')) }, [repro('C1'), controle('C2')], [null, 'infra'], /não altere código nem teste/],
  ];
  for (const [nome, spec, testes, falhas, espera] of casos) {
    const { resultado } = await rodar({ args: ARGS, overrides: {
      ...spec,
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes }),
      'tdd:vermelho': vermelhoCom(...testes.map((t) => (t.tipo === 'reproducao' ? [false] : [true]))),
      'validar:': (o) => ({ ...DEFAULTS['validar:'](o), verde: false, execucoes: idsDoSchema(o).map((t, i) => (falhas[i] ? execucao(t, false, falhas[i]) : execucao(t, true))) }),
    } });
    const f = resultado.historico[0].findings.find((x) => x.origem === 'portao-tdd');
    assert.ok(f, `${nome}: ${JSON.stringify(resultado)}`);
    assert.match(f.cenario, espera, nome);
    assert.match(f.cenario, /corrija o código sem editar o teste/, nome);
    assert.ok(!/Faça o teste passar sem editá-lo/.test(f.cenario), nome);
  }
  const assercao = await rodar({ args: ARGS, overrides: { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), verde: false, execucoes: [execucao('T1', false)] }) } });
  const f = assercao.resultado.historico[0].findings.find((x) => x.origem === 'portao-tdd');
  assert.match(f.cenario, /Faça o teste passar sem editá-lo/);
  assert.ok(!/não altere código nem teste/.test(f.cenario));
});

// validacao-reuso-5 / validacao-reuso-6 / args-relatorio-6 / escada-revisao-5: impressão sem a SPEC e as pendências.
test('vr5: a impressão deixa de fora a SPEC (do diff) e as pendências (só dos não rastreados), nos dois prompts, e as listas saem na validação final', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, pendenciasPath: '/workspace/docs/pendencias.md', rebaselineTdd: REB_VAL }, overrides: REBASE_OK });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  const listas = `--impressao '["docs/plans/spec.md"]' '["docs/pendencias.md"]'`;
  for (const rotulo of ['impressao:i1', 'validar:i1']) assert.ok(promptDe(chamadas, rotulo).includes(listas), `${rotulo}: ${promptDe(chamadas, rotulo)}`);
  assert.deepEqual(resultado.validacaoFinal.excluidos, ['docs/plans/spec.md']);
  assert.deepEqual(resultado.validacaoFinal.excluidosNaoRastreados, ['docs/pendencias.md']);
  // Sem pendências, só a lista do diff; a validação final traz a segunda lista vazia.
  const semPend = await rodar({ args: ARGS });
  assert.match(promptDe(semPend.chamadas, 'validar:i1'), /--impressao '\["docs\/plans\/spec\.md"\]'\n/);
  assert.deepEqual(semPend.resultado.validacaoFinal.excluidosNaoRastreados, []);
  // SPEC fora do workspace e sem pendências: nada a excluir, o comando é o da 2.5.0.
  const fora = await rodar({ args: { ...ARGS, specPath: '/outro/spec.md' } });
  assert.match(promptDe(fora.chamadas, 'validar:i1'), /--impressao\n/);
  assert.deepEqual(fora.resultado.validacaoFinal.excluidos, []);
  // Pendências fora do workspace da SPEC continuam só na segunda lista.
  const soPend = await rodar({ args: { ...ARGS, specPath: '/outro/spec.md', pendenciasPath: 'docs/pendencias.md' } });
  assert.ok(promptDe(soPend.chamadas, 'validar:i1').includes(`--impressao '[]' '["docs/pendencias.md"]'`), promptDe(soPend.chamadas, 'validar:i1'));
});

test('vr5: Git real: gravar o Log na SPEC e as pendências entre os runs não impede o reuso; mudar código ou trocar a lista impede', async (t) => {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-reuso-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
  const git = (...a) => { const r = spawnSync('git', a, { cwd: root, env, encoding: 'utf8', timeout: 10000 }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q');
  mkdirSync(resolve(root, 'src')); mkdirSync(resolve(root, 'docs/plans'), { recursive: true });
  writeFileSync(resolve(root, 'src/a.js'), 'export const a = 1;\n');
  writeFileSync(resolve(root, 'docs/plans/spec.md'), '# E1\n\n## SPEC\n\n## Log de execução\n');
  git('add', '.'); git('-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
  writeFileSync(resolve(root, 'src/a.js'), 'export const a = 2;\n');
  // O mecânico falso executa de verdade o bloco bash do prompt que tem --impressao.
  const impressao = (prompt) => {
    const cmd = [...prompt.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim()).find((b) => b.includes('--impressao'));
    const r = spawnSync('sh', ['-c', cmd], { env, encoding: 'utf8', timeout: 10000 });
    assert.equal(r.status, 0, `${r.stderr} (${cmd})`);
    return JSON.parse(r.stdout).impressao;
  };
  const scriptsDir = resolve(HARNESS, '../../scripts');
  const comPendencias = { ...ARGS, workspaceRoot: root, scriptsDir, pendenciasPath: 'docs/pendencias.md' };
  const validarReal = { 'validar:': (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), impressaoWorktree: impressao(prompt) }) };
  const retomar = async (args, validacaoAnterior) => {
    const prompts = [];
    const r = await rodar({ args: { ...args, rebaselineTdd: { ...REB, validacaoAnterior } }, overrides: {
      ...REBASE_OK,
      'impressao:': (_o, _c, prompt) => ({ impressao: impressao(prompt) }),
      'validar:': (o, _c, prompt) => { prompts.push(prompt); return { ...DEFAULTS['validar:'](o), impressaoWorktree: impressao(prompt) }; },
    } });
    assert.equal(r.resultado.status, 'verde', JSON.stringify(r.resultado));
    return { reaproveitada: r.resultado.validacaoFinal.reaproveitada, suiteLonga: pedeValidacao(prompts[0], 'npm test') };
  };
  const run1 = await rodar({ args: comPendencias, overrides: validarReal });
  assert.equal(run1.resultado.status, 'verde', JSON.stringify(run1.resultado));
  assert.ok(run1.resultado.validacaoFinal.impressao, 'o run 1 entrega impressão conferida');
  // O fluxo documentado grava o relatório no Log da SPEC e anota um desvio nas pendências.
  writeFileSync(resolve(root, 'docs/plans/spec.md'), '# E1\n\n## SPEC\n\n## Log de execução\n- [Step 7] dev-loop verde\n');
  writeFileSync(resolve(root, 'docs/pendencias.md'), '- [ ] débito achado de passagem\n');
  assert.deepEqual(await retomar(comPendencias, run1.resultado.validacaoFinal), { reaproveitada: true, suiteLonga: false });
  // Sem pendenciasPath no run novo a lista muda e a impressão não confere: os runs levam o mesmo valor.
  const { pendenciasPath, ...semPendencias } = comPendencias;
  assert.deepEqual(await retomar(semPendencias, run1.resultado.validacaoFinal), { reaproveitada: false, suiteLonga: true });
  // Código mudou depois da validação: roda tudo de novo.
  writeFileSync(resolve(root, 'src/a.js'), 'export const a = 3;\n');
  assert.deepEqual(await retomar(comPendencias, run1.resultado.validacaoFinal), { reaproveitada: false, suiteLonga: true });
});

// Revisão adversarial do porte: pendenciasPath que aponta para código RASTREADO (unidade com área
// de diretório, módulo fora das unidades) saía do `git diff HEAD` da impressão, e a validação longa
// era reaproveitada sobre código alterado. Com o script real, a impressão é recusada (sem reuso).
test('vr6: Git real: pendenciasPath em arquivo rastreado não esconde código; mudá-lo depois do verde não reaproveita a suíte longa', async (t) => {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-pend-rastreada-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
  const git = (...a) => { const r = spawnSync('git', a, { cwd: root, env, encoding: 'utf8', timeout: 10000 }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q');
  mkdirSync(resolve(root, 'src')); mkdirSync(resolve(root, 'docs/plans'), { recursive: true });
  writeFileSync(resolve(root, 'src/a.js'), 'export const a = 1;\n');
  writeFileSync(resolve(root, 'package.json'), '{"name":"x"}\n');
  writeFileSync(resolve(root, 'docs/plans/spec.md'), '# E1\n\n## SPEC\n\n## Log de execução\n');
  git('add', '.'); git('-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
  // O mecânico falso executa o bloco bash com --impressao; comando que falha não tem impressão.
  const impressao = (prompt) => {
    const cmd = [...prompt.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].trim()).find((b) => b.includes('--impressao'));
    const r = spawnSync('sh', ['-c', cmd], { env, encoding: 'utf8', timeout: 10000 });
    return r.status === 0 ? JSON.parse(r.stdout).impressao : '';
  };
  const scriptsDir = resolve(HARNESS, '../../scripts');
  for (const [arquivos, pendenciasPath, mudar] of [['src/', 'src/a.js', 'src/a.js'], ['src/b.js', 'package.json', 'package.json']]) {
    writeFileSync(resolve(root, mudar), `${mudar === 'package.json' ? '{"name":"x"}' : 'export const a = 1;'}\n`);
    const args = { ...ARGS, workspaceRoot: root, scriptsDir, pendenciasPath };
    const spec = { 'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'u', arquivos, criterios: ['C1'] }] }) };
    const run1 = await rodar({ args, overrides: { ...spec, 'validar:': (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), impressaoWorktree: impressao(prompt) }) } });
    assert.equal(run1.resultado.status, 'verde', JSON.stringify(run1.resultado));
    // A validação anterior traz a impressão que o run 1 registrou ou, se ele a recusou, a que a
    // lista única da revisão anterior registrava (SPEC e pendências no diff): o reuso é tentado.
    const antiga = JSON.parse(spawnSync(process.execPath, [resolve(scriptsDir, 'hashes-testes.mjs'), '--impressao', JSON.stringify(['docs/plans/spec.md', pendenciasPath].sort())], { cwd: root, env, encoding: 'utf8' }).stdout).impressao;
    const validacaoAnterior = { ...run1.resultado.validacaoFinal, impressao: run1.resultado.validacaoFinal.impressao ?? antiga };
    // A retomada muda o arquivo rastreado depois do verde e tenta reaproveitar a validação.
    writeFileSync(resolve(root, mudar), `${mudar === 'package.json' ? '{"name":"y"}' : 'export const a = 2;'}\n`);
    const prompts = [];
    const run2 = await rodar({ args: { ...args, rebaselineTdd: { ...REB, validacaoAnterior } }, overrides: {
      ...spec, ...REBASE_OK,
      'impressao:': (_o, _c, prompt) => ({ impressao: impressao(prompt) }),
      'validar:': (o, _c, prompt) => { prompts.push(prompt); return { ...DEFAULTS['validar:'](o), impressaoWorktree: impressao(prompt) }; },
    } });
    assert.equal(run2.resultado.status, 'verde', JSON.stringify(run2.resultado));
    assert.deepEqual(run2.resultado.validacoesReaproveitadas, [], pendenciasPath);
    assert.ok(pedeValidacao(prompts[0], 'npm test'), `${pendenciasPath}: a suíte longa roda de novo`);
    assert.equal(run1.resultado.validacaoFinal.impressao, null, `${pendenciasPath}: pendência rastreada recusa a impressão`);
  }
});

test('vr6: pendenciasPath que aponta para arquivo de unidade é erro antes do portão (esconderia código da impressão)', async () => {
  for (const p of ['src/a.js', '/workspace/./src/a.js']) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, pendenciasPath: p } });
    assert.equal(resultado.status, 'erro', p);
    assert.equal(resultado.fase, 'Spec', p);
    assert.match(resultado.detalhe, /arquivo de unidade/);
    assert.ok(!chamadas.some((c) => c.label === 'tdd:portao'), p);
  }
  // Unidade cuja área é um diretório (docs/) não barra o default docs/pendencias.md.
  const ok = await rodar({ args: { ...ARGS, pendenciasPath: 'docs/pendencias.md' }, overrides: { 'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'docs', arquivos: 'docs/', criterios: ['C1'] }] }) } });
  assert.equal(ok.resultado.status, 'verde', JSON.stringify(ok.resultado));
});

// escada-revisao-1: semCriacao.
test('er1: unidade que só modifica o existente declara semCriacao e fecha verde, com o rastro na escada', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'impl:': () => ({ status: 'concluida', resumo: 'corrigi o comando do README', escada: [], semCriacao: true, arquivosTocados: ['README.md'] }) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 1);
  assert.deepEqual(resultado.ponytail.escada, [{ iteracao: 1, unidade: 'U1', semCriacao: true, arquivos: ['README.md'] }]);
  const schema = chamadas.find((c) => c.label === 'impl:U1').opts.schema;
  assert.equal(schema.properties.semCriacao.type, 'boolean');
  assert.ok(!schema.required.includes('semCriacao'), 'a consulta "bloqueada" não precisa do campo');
  assert.match(promptDe(chamadas, 'ponytail:i1'), /semCriacao\): \[\{"iteracao":1,"unidade":"U1","semCriacao":true/);
});

test('er1: o prompt ensina semCriacao, e escada vazia sem a declaração continua bloqueando', async () => {
  for (const semCriacao of [undefined, false]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'impl:': () => ({ status: 'concluida', resumo: 'ok', escada: [], arquivosTocados: ['README.md'], ...(semCriacao === undefined ? {} : { semCriacao }) }) } });
    const p = promptDe(chamadas, 'impl:U1');
    assert.match(p, /escada: \[\] e semCriacao: true/);
    assert.ok(!p.includes('Nada criado nesta unidade → escada: [].'));
    assert.equal(resultado.status, 'escalado');
    const f = resultado.historico[2].findings.find((x) => /Relato de escada ausente/.test(x.resumo));
    assert.match(f.resumo, /sem declaração semCriacao/);
    assert.match(f.cenario, /`escada: \[\]` com `semCriacao: true`/);
  }
});

// escada-revisao-2: confronto do diff com a escada declarada.
const SEM_CRIACAO = { 'impl:': () => ({ status: 'concluida', resumo: 'só ajustei', escada: [], semCriacao: true, arquivosTocados: ['src/a.js'] }) };
test('er2: semCriacao com criação que o diff mostra vira correção depois de confirmada', async () => {
  let aud = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...SEM_CRIACAO,
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), criacoesSemRelato: aud++ === 0 ? [{ oQue: 'calcularTaxa', arquivo: 'src/a.js', linha: 3, unidade: 'U1' }] : [] }),
    'confirmar:': () => ({ real: true, bloqueante: true, porque: 'o diff cria calcularTaxa e nenhuma escada o registra' }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 2);
  assert.match(promptDe(chamadas, 'impl:U1', 1), /P1-P7: criação sem relato de escada \\"calcularTaxa\\" \(U1\)/);
  const julgado = resultado.ponytail.duplicacoesEAbstracoes.find((j) => j.sinal === 'P1-P7');
  assert.equal(julgado.confirmado, true);
  assert.equal(julgado.natureza, 'procedimento');
});

test('er2: criação sem relato confirmada como não bloqueante vira pendência, sem retrabalho', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...SEM_CRIACAO,
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), criacoesSemRelato: [{ oQue: 'formatarData', arquivo: 'src/a.js' }] }),
    'confirmar:': () => ({ real: true, bloqueante: false, porque: 'existe, mas é helper interno trivial' }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 1);
  assert.equal(resultado.ponytail.duplicacoesEAbstracoes.find((j) => j.sinal === 'P1-P7').severidade, 'nao-bloqueante');
});

test('er2: o confronto usa a escada de todas as iterações: a correção da iteração 2 não acusa o que a 1 relatou', async () => {
  const criadas = [['calcularTaxa'], ['calcularTaxa', 'validarEntrada']];
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': (_o, c) => ({ status: 'concluida', resumo: 'ok', escada: [{ item: c.filter((x) => x.label === 'impl:U1').length === 1 ? 'calcularTaxa' : 'validarEntrada', degrau: 7, porque: 'novo' }], arquivosTocados: ['src/a.js'] }),
    // Auditor literal: reporta toda criação do diff acumulado cujo item não aparece no prompt dele.
    'ponytail:': (_o, c, prompt) => ({ ...DEFAULTS['ponytail:'](), criacoesSemRelato: criadas[c.filter((x) => x.label.startsWith('ponytail:')).length - 1].filter((n) => !prompt.includes(`"item":"${n}"`)).map((n) => ({ oQue: n, arquivo: 'src/a.js', unidade: 'U1' })) }),
    'rev:': (_o, c) => ({ findings: c.filter((x) => x.label.startsWith('rev:')).length === 1 ? [{ arquivo: 'src/a.js', linha: 4, resumo: 'bug A', cenario: 'entrada vazia quebra', severidade: 'bloqueante', confianca: 'confirmado' }] : [] }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.historico));
  assert.equal(resultado.iteracoes, 2);
  assert.equal(chamadas.filter((c) => c.label.startsWith('confirmar:')).length, 0);
  assert.match(promptDe(chamadas, 'ponytail:i2'), /base do confronto de criacoesSemRelato\): \[[^\n]*"item":"calcularTaxa"/);
});

test('er2: teste da SPEC e apoio do portão ficam fora do confronto, sem confirmador nem pendência', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: ['tests/helpers/fixture.js'] }),
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), criacoesSemRelato: [{ oQue: 'teste de C1', arquivo: TESTE }, { oQue: 'montarFixture', arquivo: 'tests/helpers/fixture.js' }] }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.ok(!chamadas.some((c) => c.label.startsWith('confirmar:')));
  assert.deepEqual(resultado.ponytail.pendenciasEmTestesDaSpec, []);
  assert.ok(promptDe(chamadas, 'ponytail:i1').includes(`ficam fora deste confronto: ${JSON.stringify([TESTE, 'tests/helpers/fixture.js'])}`));
});

test('er2: o schema da auditoria aceita criacoesSemRelato e o confirmador do sinal recebe a escada acumulada', async () => {
  const { chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), criacoesSemRelato: [{ oQue: 'calcularTaxa', arquivo: 'src/a.js' }] }),
    'confirmar:': () => ({ real: false, bloqueante: false, porque: 'calcularTaxa é o fn relatado' }),
  } });
  const schema = chamadas.find((c) => c.label === 'ponytail:i1').opts.schema;
  assert.deepEqual(schema.properties.criacoesSemRelato.items.required, ['oQue', 'arquivo']);
  assert.ok(!schema.required.includes('criacoesSemRelato'), 'campo faltante não derruba a auditoria');
  const conf = chamadas.find((c) => c.label === 'confirmar:i1');
  assert.match(conf.prompt, /Criação sem relato é afirmação sobre a escada/);
  assert.match(conf.prompt, /Escada declarada em todas as iterações: \[\{"iteracao":1,"unidade":"U1","item":"fn"/);
  assert.ok(conf.opts.schema.required.includes('bloqueante'), 'sinal da auditoria: o confirmador julga fato e severidade');
});

// escada-revisao-3: natureza nos bloqueantes e resumo da escalada.
test('er3: escalada com validação verde e só relato de escada pendente diz isso no resumo, sem virar verde', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'impl:': () => ({ status: 'concluida', resumo: 'ok', escada: [], arquivosTocados: ['src/a.js'] }) } });
  assert.equal(resultado.status, 'escalado');
  assert.deepEqual(resultado.resumoDaEscalada, { iteracao: 3, validacaoVerde: true, falhasDeValidacaoPorNatureza: {}, bloqueantesPorNatureza: { procedimento: 1 }, somenteProcedimento: true });
  assert.match(resultado.acao, /só de procedimento/);
  assert.match(resultado.acao, /Decisão do dono/);
  assert.match(resultado.acao, /não converte isto em verde/);
  assert.equal(resultado.historico[0].validacaoVerde, true);
});

test('er3: falha listada com verde declarado não vira "só procedimento"', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ status: 'concluida', resumo: 'ok', escada: [], arquivosTocados: ['src/a.js'] }),
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), verde: true, falhas: [FALHA_FUNCIONAL] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.resumoDaEscalada.somenteProcedimento, false);
  assert.deepEqual(resultado.resumoDaEscalada.falhasDeValidacaoPorNatureza, { funcional: 1 });
  assert.match(resultado.acao, /diagnóstico pro humano/);
});

const DEP_SEM_JUSTIFICATIVA = { 'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), dependenciasNovas: [{ nome: 'left-pad', justificativaEncontrada: false, onde: 'package.json' }] }) };
for (const [natureza, overrides] of [
  ['funcional', { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), execucoes: [execucao('T1', false)] }) }],
  ['indeterminada', { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), execucoes: [execucao('T1', false, 'infra')] }) }],
  ['evidencia', { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), execucoes: [] }) }],
  ['integridade-dos-testes', { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_B } }) }],
  ['dependencia', DEP_SEM_JUSTIFICATIVA],
  ['peso-de-diff', { 'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [SINAL_EM_PRODUCAO] }), 'confirmar:': () => ({ real: true, bloqueante: true, porque: 'um chamador' }) }],
  // A lente que traz o próprio rótulo não o impõe: a natureza do finding de lente é do controlador.
  ['revisao', { 'rev:': () => ({ findings: [{ arquivo: 'src/a.js', linha: 2, resumo: 'erro engolido', cenario: 'catch vazio', severidade: 'bloqueante', confianca: 'confirmado', natureza: 'procedimento' }] }) }],
]) {
  test(`er3: bloqueante de natureza ${natureza} entra no resumo da escalada e nunca como só procedimento`, async () => {
    const { resultado } = await rodar({ semResposta: ['recoleta:execucoes:i1', 'recoleta:execucoes:i2', 'recoleta:execucoes:i3'], args: ARGS, overrides });
    assert.equal(resultado.status, 'escalado', JSON.stringify(resultado));
    assert.deepEqual(resultado.resumoDaEscalada.bloqueantesPorNatureza, { [natureza]: 1 });
    assert.equal(resultado.resumoDaEscalada.somenteProcedimento, false);
  });
}

// escada-revisao-6: busca de chamadores na auditoria.
test('er6: a auditoria busca os chamadores antes de afirmar uso único, e o confirmador recebe a busca como alegação', async () => {
  const busca = 'git grep -n -w Wrapper: 1 resultado';
  const { chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [{ ...SINAL_EM_PRODUCAO, buscaChamadores: busca }] }),
    'confirmar:': () => ({ real: false, bloqueante: false, porque: 'três chamadores' }),
  } });
  const aud = chamadas.find((c) => c.label === 'ponytail:i1');
  assert.match(aud.prompt, /busque TODOS os chamadores/);
  assert.match(aud.prompt, /buscaChamadores o comando e a contagem/);
  assert.match(aud.prompt, /Dois ou mais chamadores reais/);
  assert.equal(aud.opts.schema.properties.abstracoesUsoUnico.items.properties.buscaChamadores.type, 'string');
  assert.deepEqual(aud.opts.schema.properties.abstracoesUsoUnico.items.required, ['oQue', 'unicoChamador']);
  const conf = promptDe(chamadas, 'confirmar:i1');
  assert.match(conf, /alegação, não prova/);
  assert.ok(conf.includes(busca));
});

test('er6: a busca declarada acompanha a pendência em teste da SPEC, que não passa por confirmador', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [{ arquivo: TESTE, oQue: 'montarFixture', unicoChamador: TESTE, buscaChamadores: 'git grep -n -w montarFixture: 1' }] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.ok(!chamadas.some((c) => c.label.startsWith('confirmar:')));
  assert.equal(resultado.ponytail.pendenciasEmTestesDaSpec[0].buscaChamadores, 'git grep -n -w montarFixture: 1');
});

test('er6: busca com texto diferente a cada iteração não paga novo confirmador para a mesma evidência', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [{ ...SINAL_EM_PRODUCAO, buscaChamadores: `git grep -n -w Wrapper (rodada ${vez})` }] }),
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), falhas: vez === 0 ? [FALHA_FUNCIONAL] : [], verde: vez++ > 0 }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 2);
  assert.equal(chamadas.filter((c) => c.label.startsWith('confirmar:')).length, 1);
});

// escada-revisao-7: afirmação mecânica da lente só com busca executada.
test('er7: a lente só afirma uso, chamadores ou impacto com a busca executada; sem ela, plausível', async () => {
  const { chamadas } = await rodar({ args: MAX });
  const lentes = chamadas.filter((c) => c.label.startsWith('rev:'));
  assert.equal(lentes.length, 3);
  for (const c of lentes) {
    assert.match(c.prompt, /só entra com a busca executada \(comando \+ resultado\) no cenário/);
    assert.match(c.prompt, /sem ela, marque plausivel/);
  }
});

// escada-revisao-8: confirmador de finding de lente reconta antes de bloquear.
test('er8: o confirmador de finding de lente refaz a busca de chamadores; o do sinal P2 continua sem a instrução', async () => {
  const { chamadas } = await rodar({ args: ARGS, overrides: {
    'rev:': () => ({ findings: [{ arquivo: 'src/a.js', linha: 10, resumo: 'formatar() não tem outro chamador', cenario: 'só render() chama formatar()', severidade: 'bloqueante', confianca: 'plausivel' }] }),
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), duplicacoes: [{ arquivo: 'src/b.js', linha: 3, oQue: 'soma', ondeJaExiste: 'src/base.js' }] }),
    'confirmar:': () => ({ real: false, bloqueante: false, porque: 'não reproduz' }),
  } });
  const prompts = chamadas.filter((c) => c.label.startsWith('confirmar:')).map((c) => c.prompt);
  const lente = prompts.find((p) => p.includes('formatar()'));
  const p2 = prompts.find((p) => p.includes('P2:'));
  assert.match(lente, /refaça a busca no workspace/);
  assert.match(lente, /git grep -n -w/);
  assert.match(lente, /resultado que não bate → real=false/);
  assert.ok(!/chamador/i.test(p2), 'o sinal P2 segue a decisão do C2');
});

// args-relatorio-7: revisão de contratos do controlador.
test('ar7: o harness registra a revisão antes de qualquer agente e inclui a versão observada', async () => {
  const versaoPlugin = JSON.parse(readFileSync(resolve(dirname(HARNESS), '../../../.claude-plugin/plugin.json'))).version;
  const { logs, chamadas, resultado } = await rodar({ args: { versaoPlugin } });
  const { revisao } = revisaoHarness(FONTE);
  assert.deepEqual(logs.slice(0, 2), ['odin-dev-loop: revisão do harness ' + revisao, 'odin-dev-loop: versão do plugin ' + versaoPlugin]);
  assert.deepEqual(resultado.harness, { revisao, versaoPlugin });
  assert.equal(chamadas.length, 0);
});

// Issue 296 (odin-8): nome de arg errado sumia, e o run gastava 10 chamadas sem o teto aprovado.
test('296: arg de nome desconhecido ou tiering fora do formato para na fase Args, com o nome do campo e sem agente', async () => {
  const casos = [
    [{ orcamentoChamada: 5 }, /args\.orcamentoChamada desconhecido/],
    [{ validacao: ['npm test'], vermelhoNabase: true, autorizacaoTdd: [] }, /args\.validacao desconhecido; args\.vermelhoNabase desconhecido; args\.autorizacaoTdd desconhecido/],
    [{ perfil: undefined, Perfil: 'maximo' }, /args\.Perfil desconhecido/],
    [{ tiering: 'validar=sonnet' }, /tiering deve ser objeto/],
    [{ tiering: ['validar'] }, /tiering deve ser objeto/],
    [{ tiering: { modelo: { consulta: 'opus' } } }, /tiering\.modelo desconhecido/],
    [{ tiering: { modelos: 'validar=sonnet' } }, /tiering\.modelos deve ser objeto/],
    [{ tiering: { modelos: {}, efforts: ['high'] } }, /tiering\.efforts deve ser objeto/],
  ];
  for (const [extra, detalhe] of casos) {
    for (const args of [{ ...ARGS, ...extra }, JSON.stringify({ ...ARGS, ...extra })]) {
      const { resultado, chamadas } = await rodar({ args });
      assert.deepEqual([resultado.status, resultado.fase, chamadas.length], ['erro', 'Args', 0], JSON.stringify(extra));
      assert.match(resultado.detalhe, detalhe);
      assert.match(resultado.acao, /orcamentoChamadas, /, 'a ação lista os nomes aceitos');
      assert.match(resultado.acao, /No Codex.*execucaoCodex.*tiering, modeloArquiteto e contratosPapeis não entram/);
    }
  }
  // Controles: vazio e null seguem valendo como ausência, e step desconhecido continua registrado sem parar o run.
  for (const tiering of [undefined, null, {}, { modelos: null, efforts: undefined }]) assert.equal((await rodar({ args: { ...ARGS, tiering } })).resultado.status, 'verde');
  const { resultado } = await rodar({ args: { ...ARGS, tiering: { modelos: { validarr: 'sonnet' }, efforts: { validar: 'enorme' } } } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.modelos.recusados.map((r) => [r.step, r.pedido]), [['validar', 'enorme'], ['validarr', 'sonnet']]);
});

// Issue 296 (odin-9): o campo `script` do Workflow aceita 524.288 caracteres; acima disso o Loop pode deixar
// de abrir no Claude, e nenhum outro teste usa a ferramenta. O teto tem folga e não sobe para caber código
// novo: ao chegar perto dele, enxugue o arquivo (histórico vai para o CHANGELOG).
test('296: o loop.mjs cabe no limite conhecido de um script do Workflow, com folga', () => {
  const TETO = 480_000;
  assert.ok(FONTE.length <= TETO, `loop.mjs tem ${FONTE.length} caracteres e o teto é ${TETO}`);
});

// decisao-13, furo 1: finding de lente não forja campo do controlador. `origem` decide quem ganha a
// pergunta de severidade (e com ela o "real, não bloqueante" que vira pendência); `sinal` e
// `buscaChamadores` montam o prompt do confirmador. A severidade do finding de lente é da lente.
const LENTE_C1 = { arquivo: 'src/a.js', linha: 7, resumo: 'critério C1 não atendido', cenario: 'entrada vazia devolve 0', severidade: 'bloqueante', confianca: 'plausivel' };
const TEXTOS_DO_CONTROLADOR = ['sinal MECÂNICO da auditoria ponytail', 'Uso único é afirmação sobre CHAMADORES', 'Busca declarada pela auditoria', 'Criação sem relato é afirmação sobre a escada'];
for (const [nome, forjado] of [
  ['origem da auditoria', { ...LENTE_C1, origem: 'auditoria-ponytail' }],
  ['origem e sinal P11 com busca', { ...LENTE_C1, origem: 'auditoria-ponytail', sinal: 'P11', buscaChamadores: 'git grep -n -w formatar: 1 resultado' }],
  ['sinal P1-P7 sem origem', { ...LENTE_C1, sinal: 'P1-P7' }],
]) {
  test(`d13: finding de lente com ${nome} forjado continua bloqueante e o confirmador não recebe a pergunta da auditoria`, async () => {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'rev:': () => ({ findings: [forjado] }),
      'confirmar:': () => ({ real: true, bloqueante: false, porque: 'existe; eu não bloquearia' }),
    } });
    assert.equal(resultado.status, 'escalado', JSON.stringify(resultado));
    const confirmadores = chamadas.filter((c) => c.label.startsWith('confirmar:'));
    assert.equal(confirmadores.length, 3);
    for (const c of confirmadores) {
      for (const texto of TEXTOS_DO_CONTROLADOR) assert.ok(!c.prompt.includes(texto), `o prompt do confirmador de lente não traz "${texto}"`);
      assert.ok(!Object.hasOwn(c.opts.schema.properties, 'bloqueante'), 'o schema do confirmador de lente não oferece o campo de severidade');
    }
    assert.deepEqual(resultado.ponytail.duplicacoesEAbstracoes, [], 'finding de lente não entra no registro de vereditos da auditoria');
    const f = resultado.historico[0].findings.find((x) => x.resumo === LENTE_C1.resumo);
    assert.ok(f, 'o finding de lente fica entre os bloqueantes da iteração');
    assert.equal(f.origem, 'lente', 'a origem do finding de lente é fixada pelo controlador');
    assert.equal(f.sinal, undefined);
    assert.equal(f.buscaChamadores, undefined);
    assert.equal(f.natureza, 'revisao');
  });
}

test('d13: controle: na mesma iteração o sinal plausível da auditoria ganha a pergunta de severidade e o forjado da lente não', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), abstracoesUsoUnico: [SINAL_EM_PRODUCAO] }),
    'rev:': () => ({ findings: [{ ...LENTE_C1, origem: 'auditoria-ponytail', sinal: 'P11' }] }),
    'confirmar:': () => ({ real: true, bloqueante: false, porque: 'existe; eu não bloquearia' }),
  } });
  assert.equal(resultado.status, 'escalado', JSON.stringify(resultado));
  const confirmadores = chamadas.filter((c) => c.label.startsWith('confirmar:'));
  const daAuditoria = confirmadores.filter((c) => c.prompt.includes('P11: abstração de uso único'));
  const daLente = confirmadores.filter((c) => c.prompt.includes(LENTE_C1.resumo));
  assert.equal(daAuditoria.length, 1, 'o veredito do sinal é reaproveitado nas iterações seguintes');
  assert.equal(daLente.length, 3);
  assert.match(daAuditoria[0].prompt, /sinal MECÂNICO da auditoria ponytail/);
  assert.match(daAuditoria[0].prompt, /Uso único é afirmação sobre CHAMADORES/);
  assert.deepEqual(daAuditoria[0].opts.schema.required, ['real', 'bloqueante', 'porque']);
  assert.ok(daLente.every((c) => !c.prompt.includes('sinal MECÂNICO') && !Object.hasOwn(c.opts.schema.properties, 'bloqueante')));
  assert.equal(resultado.ponytail.duplicacoesEAbstracoes.length, 1);
  assert.equal(resultado.ponytail.duplicacoesEAbstracoes[0].severidade, 'nao-bloqueante');
  assert.ok(resultado.historico.every((h) => h.findings.some((x) => x.resumo === LENTE_C1.resumo)));
  assert.ok(resultado.historico.every((h) => !h.findings.some((x) => x.resumo.startsWith('P11:'))));
});

// decisao-13, furo 2: validação que declara verde=true e lista falha. O controlador normaliza uma
// vez (verde só com verde=true E nenhuma falha listada) e usa esse valor em todo lugar: saída por
// ambiente, histórico, resumo da escalada e fechamento verde. A incoerência fica registrada.

test('d13: validação com verde=true e falha funcional listada não fecha verde: escala no teto com validacaoVerde false', async () => {
  const { resultado, chamadas, logs } = await rodar({ args: ARGS, overrides: {
    'validar:': (o) => ({ ...DEFAULTS['validar:'](o), verde: true, falhas: [FALHA_FUNCIONAL] }),
  } });
  assert.equal(resultado.status, 'escalado', JSON.stringify(resultado));
  assert.equal(resultado.validacaoFinal, undefined, 'nenhuma validação reutilizável sai de um run que não fechou');
  assert.equal(resultado.resumoDaEscalada.validacaoVerde, false);
  assert.equal(resultado.resumoDaEscalada.somenteProcedimento, false);
  assert.deepEqual(resultado.resumoDaEscalada.falhasDeValidacaoPorNatureza, { funcional: 1 });
  assert.deepEqual(resultado.historico.map((h) => h.validacaoVerde), [false, false, false]);
  assert.deepEqual(resultado.historico.map((h) => h.verdeDeclaradoComFalhas), [true, true, true], 'a incoerência fica no histórico');
  assert.ok(resultado.historico.every((h) => h.findings.length === 0), 'só a falha listada segura o run: nenhum motivo de bloqueio inventado');
  assert.equal(logs.filter((m) => /declarou verde=true e listou 1 falha/.test(m)).length, 3, 'a incoerência aparece no log de cada iteração');
  const impl2 = promptDe(chamadas, 'impl:U1', 1);
  assert.match(impl2, /"validacaoVerde":false/);
  assert.match(impl2, /soma errada em 2 \+ 2/, 'a falha listada volta como correção para o operário');
});

test('d13: verde=true com falha listada na 1 e validação limpa na 2 fecha verde só na 2', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': (o) => vez++ === 0 ? { ...DEFAULTS['validar:'](o), verde: true, falhas: [FALHA_FUNCIONAL] } : DEFAULTS['validar:'](o),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 2);
  assert.equal(chamadas.filter((c) => c.label.startsWith('impl:')).length, 2);
  assert.match(promptDe(chamadas, 'impl:U1', 1), /soma errada em 2 \+ 2/);
});

test('d13: verde=true com todas as falhas de ambiente cai na saída por ambiente, como verde=false', async () => {
  const comVerde = await rodar({ args: { ...ARGS, validacoes: ['uv run pytest'] }, overrides: { 'validar:': validarAmbiente({ verde: true }) } });
  const semVerde = await rodar({ args: { ...ARGS, validacoes: ['uv run pytest'] }, overrides: { 'validar:': validarAmbiente() } });
  for (const { resultado, chamadas } of [comVerde, semVerde]) {
    assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
    assert.equal(resultado.fase, 'Validar');
    assert.equal(resultado.motivo, 'ambiente');
    assert.equal(resultado.iteracao, 1);
    assert.equal(resultado.detalhe[0].evidencia, EPERM.evidencia);
    assert.ok(!chamadas.some((c) => c.label.startsWith('ponytail:') || c.label.startsWith('rev:')), 'parada antes da auditoria e das lentes');
  }
  assert.equal(comVerde.resultado.verdeDeclaradoComFalhas, true, 'a saída por ambiente registra a incoerência');
  assert.equal(comVerde.resultado.historico.at(-1).verdeDeclaradoComFalhas, true);
  assert.equal(semVerde.resultado.historico.at(-1).verdeDeclaradoComFalhas, undefined);
  assert.deepEqual(comVerde.resultado.historico.at(-1).validacoes, comVerde.resultado.detalhe);
  assert.equal(comVerde.resultado.historico.at(-1).validacaoVerde, false);
  assert.equal(semVerde.resultado.verdeDeclaradoComFalhas, undefined);
  assert.ok(comVerde.logs.some((m) => /declarou verde=true e listou 1 falha/.test(m)));
});

test('d13: controle: verde=true sem falha listada continua fechando verde na iteração 1, sem registro de incoerência', async () => {
  const { resultado, logs } = await rodar({ args: ARGS });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.iteracoes, 1);
  assert.equal(resultado.validacaoFinal.verde, true);
  assert.ok(!logs.some((m) => /declarou verde=true e listou/.test(m)));
});

test('pendenciasPath em área de unidade não reaproveita verde para módulo novo alterado', async t => {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-pend-nova-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const run = (exe, argv) => spawnSync(exe, argv, { cwd: root, env, encoding: 'utf8' });
  const git = (...argv) => { const r = run('git', argv); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q'); mkdirSync(resolve(root, 'src')); mkdirSync(resolve(root, 'docs/plans'), { recursive: true });
  writeFileSync(resolve(root, 'docs/plans/spec.md'), 'spec fixture\n');
  writeFileSync(resolve(root, 'check.cjs'), "require('node:assert').equal(require('./src/new.cjs'), 1)\n");
  git('add', '.'); git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
  const scriptsDir = resolve(HARNESS, '../../scripts');
  const fp = () => {
    const r = run(process.execPath, [resolve(scriptsDir, 'hashes-testes.mjs'), '--impressao', '["docs/plans/spec.md"]', '["src/new.cjs"]']);
    assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout).impressao;
  };
  writeFileSync(resolve(root, 'src/new.cjs'), 'module.exports=1;\n');
  const anterior = fp(); assert.equal(run(process.execPath, ['check.cjs']).status, 0);
  writeFileSync(resolve(root, 'src/new.cjs'), 'module.exports=2;\n');
  assert.equal(fp(), anterior, 'a lista explícita continua excluindo o arquivo; o controlador precisa recusar o reuso ambíguo');
  assert.notEqual(run(process.execPath, ['check.cjs']).status, 0);
  let executouSuite = 0;
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, workspaceRoot: root, scriptsDir, pendenciasPath: 'src/new.cjs', validacoes: ['node check.cjs'], rebaselineTdd: { ...REB, validacaoAnterior: { impressao: anterior, comandos: ['node check.cjs'], verde: true } } }, overrides: {
    'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'src', arquivos: 'src/', criterios: ['C1'] }] }),
    'impressao:': () => ({ impressao: fp() }),
    'validar:': (o, _c, prompt) => {
      const deveRodar = pedeValidacao(prompt, 'node check.cjs');
      const execucao = deveRodar ? run(process.execPath, ['check.cjs']) : null;
      const falhou = execucao && execucao.status !== 0;
      if (deveRodar) executouSuite++;
      return { ...DEFAULTS['validar:'](o), verde: !falhou, falhas: falhou ? [{ comando: 'node check.cjs', resumo: 'AssertionError', evidencia: execucao.stderr }] : [], impressaoWorktree: fp() };
    },
  } });
  assert.ok(executouSuite > 0);
  assert.notEqual(resultado.status, 'verde');
  assert.deepEqual(resultado.validacoesReaproveitadas, []);
  assert.ok(!chamadas.some(c => c.label.startsWith('impressao:')), 'não tenta provar reuso com exclusão ambígua');
});

test('pendência nova sob diretório de unidade conta como implementação anterior', async () => {
  const pendenciasPath = 'src/new.js';
  const { resultado } = await rodar({ args: { ...ARGS, pendenciasPath }, overrides: {
    'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: [{ id: 'U1', titulo: 'src', arquivos: 'src/', criterios: ['C1'] }] }),
    ...VERDE_COM(ALTERADO([TESTE, pendenciasPath], { adicionados: [TESTE, pendenciasPath] })),
  } });
  assert.equal(resultado.motivo, 'implementacao-preexistente');
  assert.deepEqual(resultado.tdd.implementacaoPreexistente.arquivos, [pendenciasPath]);
});


test('parada por ambiente preserva histórico anterior e acrescenta a iteração incoerente uma vez', async () => {
  let vez = 0;
  const { resultado } = await rodar({ args: ARGS_COM_UV, overrides: {
    'validar:': o => vez++ === 0 ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_FUNCIONAL] } : validarAmbiente({ verde: true })(o),
  } });
  assert.equal(resultado.motivo, 'ambiente');
  assert.deepEqual(resultado.historico.map(h => h.iteracao), [1, 2]);
  assert.equal(resultado.historico[0].validacoes[0].resumo, FALHA_FUNCIONAL.resumo);
  assert.equal(resultado.historico[1].verdeDeclaradoComFalhas, true);
  assert.equal(resultado.historico[1].validacaoVerde, false);
  assert.deepEqual(resultado.historico[1].findings, []);
});

// ── Caminhos relatados por agente (odin 3.0.2) ───────────────────────────────
// Cenário (2026-11-13): os operários relataram arquivosTocados com
// o caminho absoluto da worktree. O harness juntou esses caminhos crus ao inventário de qualidade,
// o `inspecionar-git.mjs quality` recusou ("path de qualidade inválido") e o run terminou em
// `erro` na fase Validar antes de a falha funcional voltar ao operário. A regra: todo caminho
// relatado por agente vira relativo à raiz do workspace antes de ser usado; fora dela é recusado
// com diagnóstico próprio, nunca com erro genérico.
const comandoQuality = prompt => prompt.split('\n').find(l => l.includes('inspecionar-git.mjs') && l.includes(' quality '));
const comandoDiff = prompt => prompt.split('\n').find(l => l.includes('inspecionar-git.mjs') && l.includes(' diff '));

test('arquivosTocados absoluto dentro do workspace vira relativo e a falha funcional volta ao operário', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: ['/workspace/src/a.js', '/workspace/./src/b.js'] }),
    'validar:': o => vez++ === 0
      ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_FUNCIONAL], execucoes: idsDoSchema(o).map(t => execucao(t, false)) }
      : DEFAULTS['validar:'](o),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.iteracoes, 2, 'a falha funcional da 1ª iteração virou correção, não erro');
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 2);
  const validar = chamadas.find(c => c.label === 'validar:i1');
  assert.ok(comandoQuality(validar.prompt).includes(JSON.stringify(['src/a.js', 'src/b.js', TESTE, 'docs/plans/spec.md'])), comandoQuality(validar.prompt));
  assert.ok(!comandoQuality(validar.prompt).includes('/workspace/src'), 'o inventário só recebe caminho relativo');
  const auditoria = chamadas.find(c => c.label === 'ponytail:i1');
  assert.ok(!comandoDiff(auditoria.prompt).includes('/workspace/src'), 'o diff dos revisores só recebe caminho relativo');
  assert.ok(chamadas.find(c => c.label === 'impl:U1').prompt.includes('relativo à raiz do workspace'), 'o pedido ao operário exige caminho relativo');
});

test('arquivosTocados fora do workspace bloqueia na implementação com diagnóstico, antes da validação', async () => {
  for (const fora of ['/outro/checkout/src/a.js', '../vizinho/a.js', 'C:\\temp\\a.js']) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: ['src/a.js', fora] }),
    } });
    assert.equal(resultado.status, 'bloqueado', fora);
    assert.equal(resultado.fase, 'Implementar');
    assert.equal(resultado.motivo, 'arquivos-fora-do-workspace');
    assert.deepEqual(resultado.arquivosForaDoWorkspace, [{ unidade: 'U1', path: fora }]);
    assert.match(resultado.acao, /fora da worktree/);
    assert.ok(!chamadas.some(c => c.label.startsWith('validar:')), 'não gasta validação com relato inválido');
  }
});

test('apoio do portão fora do workspace bloqueia o TDD com diagnóstico em vez de sumir', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: ['/outro/tests/helpers/f.js'] }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'TDD');
  assert.match(resultado.detalhe, /apoio fora do workspace.*\/outro\/tests\/helpers\/f\.js/);
  assert.ok(!chamadas.some(c => c.label.startsWith('impl:')));
});

test('apoio do portão absoluto dentro do workspace vira relativo', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: ['/workspace/tests/helpers/f.js'] }),
    ...VERDE_COM(ALTERADO([TESTE, 'tests/helpers/f.js'], { adicionados: [TESTE, 'tests/helpers/f.js'] })),
  } });
  assert.deepEqual(resultado.tdd.apoio, ['tests/helpers/f.js']);
});

test('evidência de qualityReview com caminho absoluto dentro do workspace conta como o arquivo relativo', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), qualityReview: LEGACY_REVIEW.map(r => ({ ...r, evidence: r.evidence.map(e => ({ ...e, path: `/workspace/${e.path}` })) })) }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
});

// 3.0.4: o caminho fora do workspace passa pela recoleta (sem resposta no agente falso) e segue `erro` na fase Auditar, com o caminho nomeado.
test('evidência de qualityReview fora do workspace é recusada nomeando o caminho', async () => {
  const { resultado } = await rodar({ semResposta: ['recoleta:quality-review:i1'], args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), qualityReview: LEGACY_REVIEW.map(r => ({ ...r, evidence: r.evidence.map(e => ({ ...e, path: '/outro/src/a.js' })) })) }),
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Auditar');
  assert.match(String(resultado.detalhe), /fora do workspace.*\/outro\/src\/a\.js/);
});

test('inventário de qualidade com erro nomeia o erro do script e os caminhos omitidos', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: { files: [], uninspected: ['src/a.js'], errors: ['src/a.js: arquivo ausente ou ignorado: src/a.js'] } }),
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Validar');
  assert.match(resultado.detalhe.join(' '), /arquivo ausente ou ignorado: src\/a\.js/);
});

// ── Relato de arquivos que não fecha com a worktree (odin 3.0.2, item 4) ─────
// Arquivo relatado que não existe (ou é ignorado) e arquivo novo que o operário criou sem relatar
// terminavam em `erro` no inventário de qualidade. Retomar o run devolve o mesmo relato do cache,
// então o erro era terminal. Agora viram correção ao operário, dentro do teto de iterações.
const linhaInventario = path => ({ path, lines: 12, bytes: 240, status: 'text' });
const INVENTARIO_OK = ['src/a.js', TESTE, 'docs/plans/spec.md'];

test('arquivo relatado que não existe vira correção ao operário e sai do inventário seguinte', async () => {
  let vezImpl = 0, vezVal = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: vezImpl++ === 0 ? ['src/a.js', 'src/fantasma.js'] : ['src/a.js'] }),
    'validar:': o => vezVal++ === 0
      ? { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['src/fantasma.js'], errors: ['src/fantasma.js: arquivo ausente ou ignorado: src/fantasma.js'] }) }
      : DEFAULTS['validar:'](o),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.iteracoes, 2);
  assert.match(chamadas.find(c => c.label === 'impl:U1' && c.prompt.includes('CORREÇÕES')).prompt, /src\/fantasma\.js/);
  assert.ok(!comandoQuality(chamadas.find(c => c.label === 'validar:i2').prompt).includes('fantasma'), 'o relato corrigido não pede de novo o arquivo inexistente');
});

test('arquivo novo criado e não relatado vira correção ao operário em vez de erro', async () => {
  let vezImpl = 0, vezVal = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: vezImpl++ === 0 ? ['src/a.js'] : ['src/a.js', 'src/novo.js'] }),
    'validar:': o => vezVal++ === 0
      ? { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['src/novo.js'], errors: [], untrackedHashes: { 'src/novo.js': hashDeApoio('src/novo.js') } }) }
      : DEFAULTS['validar:'](o),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.iteracoes, 2);
  assert.match(chamadas.find(c => c.label === 'impl:U1' && c.prompt.includes('CORREÇÕES')).prompt, /src\/novo\.js/);
  assert.ok(comandoQuality(chamadas.find(c => c.label === 'validar:i2').prompt).includes('src/novo.js'));
});

test('relato que nunca fecha com a worktree escala no teto com natureza procedimento, sem erro', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: ['src/a.js', 'src/fantasma.js'] }),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['src/fantasma.js'], errors: ['src/fantasma.js: arquivo ausente ou ignorado: src/fantasma.js'] }) }),
  } });
  assert.equal(resultado.status, 'escalado', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.fase, 'Loop');
  assert.deepEqual(resultado.resumoDaEscalada.bloqueantesPorNatureza, { procedimento: 1 });
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 3);
});

test('controle: erro do inventário que não vem do relato do operário continua erro com diagnóstico', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: [], uninspected: [], errors: ['índice unmerged: src/a.js'] }) }),
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Validar');
  assert.match(resultado.detalhe.join(' '), /índice unmerged: src\/a\.js/);
});

test('arquivo não relatado que reaparece depois da correção bloqueia como artefato, sem gastar o teto', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['.coverage'], errors: [], untrackedHashes: { '.coverage': hashDeApoio('.coverage') } }) }),
  } });
  assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.fase, 'Validar');
  assert.equal(resultado.motivo, 'artefato-nao-rastreado');
  assert.deepEqual(resultado.artefatos, ['.coverage']);
  assert.match(resultado.acao, /\.gitignore/);
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 2, 'uma correção, depois bloqueio');
});

test('a correção de arquivo não relatado nunca manda apagar arquivo que o operário não criou', async () => {
  let vezVal = 0;
  const { chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': o => vezVal++ === 0
      ? { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['notas.md'], errors: [], untrackedHashes: { 'notas.md': hashDeApoio('notas.md') } }) }
      : DEFAULTS['validar:'](o),
  } });
  const correcao = chamadas.find(c => c.label === 'impl:U1' && c.prompt.includes('CORREÇÕES')).prompt;
  assert.match(correcao, /não apague/i);
  assert.doesNotMatch(correcao, /apague-o/);
});

// ── odin 3.0.3: correções baratas do harness (A1 a A24; A25 a A28 ficam nos arquivos de cada área) ──
// Oito riscos da mesma família do defeito da 3.0.2: evidência de agente com deslize de formato ou de
// declaração que terminava em `erro` terminal (retomar devolve o mesmo cache) ou deixava uma prova
// sem cobertura. Cada caso leva o ID do critério no nome (`--test-name-pattern='^A1:'`), e o
// critério de reprodução só tem casos que falham antes da correção. Conferências de hash do apoio
// vêm do zlib do Node (`hashDeApoio`), fora do harness, como os vetores das constantes HASH_*.
const APOIO = 'tests/helpers/f.js';
const comApoio = { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: [APOIO] }) };
const vermelhoComHashes = mapa => o => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: hashesLiterais(mapa) });
const validarComHashes = qualMapa => { let vez = 0; return o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: hashesLiterais(qualMapa(vez++)) }); };
// Responde exatamente os paths do comando de hashes do pedido: o mesmo caso vale antes e depois de o
// harness passar a pedir o apoio.
const hashesPedidos = (prompt, trocas = {}) => {
  const paths = pathsDoComandoDeHashes(prompt) ?? [TESTE];
  return hashesLiterais(Object.fromEntries(paths.map(p => [p, trocas[p] ?? (p === TESTE ? HASH_A : hashDeApoio(p, '1'))])));
};
const caminhosDoComando = prompt => [...(pathsDoComandoDeHashes(prompt) ?? [])].sort();
const correcoesDoPrompt = prompt => JSON.parse(/CORREÇÕES DESTA ITERAÇÃO \(obrigatórias\): (.*)$/m.exec(prompt)[1]);
const INVENTARIO_COM = (...paths) => ({ files: paths.map(linhaInventario), uninspected: [], errors: [] });
const sinaisDaAuditoria = extra => ({ 'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), ...extra }) });

test('A1: apoio alterado depois do portão é bloqueante apoio-intacto, sem confirmador; com o hash de volta o run fecha verde', async () => {
  const base = { [TESTE]: HASH_A, [APOIO]: hashDeApoio(APOIO, '1') };
  const alterado = { [TESTE]: HASH_A, [APOIO]: hashDeApoio(APOIO, '2') };
  const persistente = await rodar({ args: ARGS, overrides: { ...comApoio, 'tdd:vermelho': vermelhoComHashes(base), 'validar:': validarComHashes(() => alterado) } });
  assert.equal(persistente.resultado.status, 'escalado', JSON.stringify(persistente.resultado.detalhe));
  assert.equal(persistente.resultado.historico.length, 3);
  for (const h of persistente.resultado.historico) {
    const f = h.findings.find(x => x.origem === 'apoio-intacto');
    assert.ok(f, `iteração ${h.iteracao} sem o bloqueante do apoio: ${JSON.stringify(h.findings)}`);
    assert.equal(f.natureza, 'integridade-do-apoio');
    assert.equal(f.arquivo, APOIO);
    assert.equal(f.severidade, 'bloqueante');
  }
  assert.deepEqual(persistente.resultado.resumoDaEscalada.bloqueantesPorNatureza, { 'integridade-do-apoio': 1 });
  assert.ok(!persistente.chamadas.some(c => c.label.startsWith('confirmar:') || c.label.startsWith('hashes:')), 'divergência entre duas coletas conferidas não passa por confirmador nem recoleta');
  const volta = await rodar({ args: ARGS, overrides: { ...comApoio, 'tdd:vermelho': vermelhoComHashes(base), 'validar:': validarComHashes(vez => vez === 0 ? alterado : base) } });
  assert.equal(volta.resultado.status, 'verde', JSON.stringify(volta.resultado.detalhe));
  assert.equal(volta.resultado.iteracoes, 2);
  const correcoes = correcoesDoPrompt(promptDe(volta.chamadas, 'impl:U1', 1));
  assert.ok(correcoes.findings.some(f => f.origem === 'apoio-intacto' && f.natureza === 'integridade-do-apoio' && f.arquivo === APOIO), JSON.stringify(correcoes));
  assert.ok(!volta.chamadas.some(c => c.label.startsWith('confirmar:')));
});

test('A2: o comando de hashes do TDD, da validação e da recoleta leva testes e apoio; mapa sem o apoio termina em erro de evidência', async () => {
  const esperado = [APOIO, TESTE].sort();
  const soTeste = () => hashesLiterais({ [TESTE]: HASH_A });
  const completo = { [TESTE]: HASH_A, [APOIO]: hashDeApoio(APOIO, '1') };
  const noTdd = {};
  const tdd = await rodar({ args: ARGS, overrides: { ...comApoio,
    'tdd:vermelho': (o, _c, p) => { noTdd.vermelho = p; return { ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: soTeste() }; },
    'tdd:hashes': (_o, _c, p) => { noTdd.recoleta = p; return { hashesDosTestes: soTeste() }; },
  } });
  assert.deepEqual(caminhosDoComando(noTdd.vermelho), esperado, 'tdd:vermelho pede o hash do apoio');
  assert.deepEqual(caminhosDoComando(noTdd.recoleta), esperado, 'a recoleta do TDD pede o hash do apoio');
  assert.equal(tdd.resultado.status, 'erro', JSON.stringify(tdd.resultado));
  assert.equal(tdd.resultado.fase, 'TDD');
  assert.match(tdd.resultado.detalhe, /tests\/helpers\/f\.js/);
  assert.equal(tdd.chamadas.filter(c => c.label === 'tdd:hashes').length, 1, 'a recoleta é uma só');
  assert.ok(!tdd.chamadas.some(c => c.label.startsWith('impl:')));
  const naValidacao = {};
  const val = await rodar({ args: ARGS, overrides: { ...comApoio,
    'tdd:vermelho': vermelhoComHashes(completo),
    'validar:': (o, _c, p) => { naValidacao.validar = p; return { ...DEFAULTS['validar:'](o), hashesDosTestes: soTeste() }; },
    'hashes:': (_o, _c, p) => { naValidacao.recoleta = p; return { hashesDosTestes: soTeste() }; },
  } });
  assert.deepEqual(caminhosDoComando(naValidacao.validar), esperado, 'validar:i1 pede o hash do apoio');
  assert.deepEqual(caminhosDoComando(naValidacao.recoleta), esperado, 'hashes:i1 pede o hash do apoio');
  assert.equal(val.resultado.status, 'erro', 'mapa sem o apoio nunca vira bloqueante de apoio alterado');
  assert.equal(val.resultado.fase, 'Validar');
  assert.match(val.resultado.detalhe, /tests\/helpers\/f\.js/);
  assert.equal(val.chamadas.filter(c => c.label.startsWith('hashes:')).length, 1);
  assert.ok(!val.chamadas.some(c => c.label.startsWith('confirmar:')));
});

test('A3: apoio com o hash intacto fecha verde na primeira iteração; teste da SPEC alterado segue bloqueando como testes-intactos', async () => {
  const intacto = await rodar({ args: ARGS, overrides: { ...comApoio,
    'tdd:vermelho': (o, _c, p) => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: hashesPedidos(p) }),
    'validar:': (o, _c, p) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: hashesPedidos(p) }),
  } });
  assert.equal(intacto.resultado.status, 'verde', JSON.stringify(intacto.resultado.detalhe));
  assert.equal(intacto.resultado.iteracoes, 1);
  assert.deepEqual(intacto.resultado.tdd.apoio, [APOIO]);
  const alterado = await rodar({ args: ARGS, overrides: { ...comApoio,
    'tdd:vermelho': (o, _c, p) => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: hashesPedidos(p) }),
    'validar:': (o, _c, p) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: hashesPedidos(p, { [TESTE]: HASH_B }) }),
  } });
  assert.equal(alterado.resultado.status, 'escalado');
  for (const h of alterado.resultado.historico) {
    assert.ok(h.findings.some(f => f.origem === 'testes-intactos' && f.arquivo === TESTE), JSON.stringify(h.findings));
    assert.ok(!h.findings.some(f => f.origem === 'apoio-intacto'));
  }
  assert.ok(!alterado.chamadas.some(c => c.label.startsWith('confirmar:')));
});

test('A6: sentinela nao-regular ou ausente no portão bloqueia o TDD nomeando o caminho; na validação vira bloqueante automático', async () => {
  const base = { [TESTE]: HASH_A, [APOIO]: hashDeApoio(APOIO, '1') };
  const sentinelas = [[APOIO, 'nao-regular', 'apoio-intacto'], [APOIO, 'ausente', 'apoio-intacto'], [TESTE, 'ausente', 'testes-intactos'], [TESTE, 'nao-regular', 'testes-intactos']];
  for (const [chave, sentinela] of sentinelas) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...comApoio, 'tdd:vermelho': vermelhoComHashes({ ...base, [chave]: sentinela }) } });
    assert.equal(resultado.status, 'bloqueado', `${chave} ${sentinela} no portão: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'TDD');
    assert.ok(String(resultado.detalhe).includes(chave), `o detalhe nomeia ${chave}: ${resultado.detalhe}`);
    assert.ok(!chamadas.some(c => c.label.startsWith('impl:')), 'bloqueia antes de qualquer implementação');
  }
  for (const [chave, sentinela, origem] of sentinelas) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...comApoio, 'tdd:vermelho': vermelhoComHashes(base),
      'validar:': validarComHashes(vez => vez === 0 ? { ...base, [chave]: sentinela } : base) } });
    assert.equal(resultado.status, 'verde', `${chave} ${sentinela} na validação: ${JSON.stringify(resultado.detalhe)}`);
    assert.equal(resultado.iteracoes, 2);
    const correcoes = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1));
    assert.ok(correcoes.findings.some(f => f.origem === origem && f.arquivo === chave), JSON.stringify(correcoes.findings));
    assert.ok(!chamadas.some(c => c.label.startsWith('hashes:') || c.label.startsWith('confirmar:')), 'sentinela não é erro de transcrição nem pede confirmação');
  }
});

test('A7: apoio declarado como pasta (barra final) bloqueia o TDD nomeando o caminho, sem chamar tdd:vermelho', async () => {
  for (const apoio of ['tests/helpers/', '/workspace/tests/helpers/', './tests/helpers/']) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: [apoio] }) } });
    assert.equal(resultado.status, 'bloqueado', `${apoio}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'TDD');
    assert.ok(String(resultado.detalhe).includes('tests/helpers/'), `o detalhe nomeia a pasta: ${resultado.detalhe}`);
    assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho'), 'bloqueia antes da execução independente');
  }
});

test('A8: P10 aceita a justificativa com intervalo de linhas, crases, parênteses, vírgula ou dois-pontos depois da linha', async () => {
  const contexto = 'usa left-pad porque nenhum utilitário nativo cobre o caso';
  for (const onde of [`src/a.js:10-12 ${contexto}`, `\`src/a.js:10\` ${contexto}`, `(src/a.js:10) ${contexto}`, `src/a.js:10, ${contexto}`, `src/a.js:10: ${contexto}`]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: sinaisDaAuditoria({ dependenciasNovas: [{ nome: 'left-pad', justificativaEncontrada: true, onde }] }) });
    assert.equal(resultado.status, 'verde', `${onde}: ${JSON.stringify(resultado.historico?.at(-1)?.findings)}`);
    assert.equal(resultado.ponytail.dependencias[0].decisao, 'justificada', onde);
    assert.ok(!chamadas.some(c => c.label.startsWith('confirmar:')));
  }
});

test('A10: path do portão com sufixo ::caso ou :linha:coluna segue até a medição, com o path limpo no comando de hashes e em tdd.paths', async () => {
  const casos = [
    { path: 'tests/x.py::caso', limpo: 'tests/x.py', comando: 'pytest tests/x.py::caso' },
    { path: 'tests/a.test.js:12:5', limpo: 'tests/a.test.js', comando: 'node --test --test-name-pattern=C1 tests/a.test.js' },
  ];
  for (const { path, limpo, comando } of casos) {
    const prompts = {};
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ criterio: 'C1', path, casosPrevistos: ['C1'], tipo: 'reproducao', comando, motivoFalha: 'falta implementação' }] }),
      'tdd:vermelho': (o, _c, p) => { prompts.vermelho = p; return { ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: hashesPedidos(p) }; },
      'validar:': (o, _c, p) => { prompts.validar = p; return { ...DEFAULTS['validar:'](o), hashesDosTestes: hashesPedidos(p), qualityInventory: inventarioLiteral(INVENTARIO_COM('src/a.js', limpo, 'docs/plans/spec.md')) }; },
    } });
    assert.equal(resultado.status, 'verde', `${path}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.deepEqual(resultado.tdd.paths, [limpo], 'tdd.paths leva o path sem o sufixo');
    assert.deepEqual(caminhosDoComando(prompts.vermelho), [limpo], 'o comando de hashes do TDD leva o path sem o sufixo');
    assert.deepEqual(caminhosDoComando(prompts.validar), [limpo], 'o comando de hashes da validação leva o path sem o sufixo');
    assert.ok(chamadas.some(c => c.label === 'tdd:vermelho'), 'chega à medição');
    assert.ok(promptDe(chamadas, 'tdd:vermelho').includes(comando), 'o comando declarado vai como está para a execução independente');
  }
});

test('A11: path do portão que ainda tem dois-pontos depois da limpeza bloqueia o TDD citando o caminho como foi relatado', async () => {
  for (const path of ['tests/a:b.py', 'tests/a:b.py::caso']) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1', path)] }) } });
    assert.equal(resultado.status, 'bloqueado', `${path}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'TDD');
    assert.match(resultado.detalhe, /referência de teste inválida/);
    assert.ok(resultado.detalhe.includes(path), `cita o caminho como foi relatado: ${resultado.detalhe}`);
    assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho'));
  }
});

test('A12: path de teste absoluto (sob a raiz, com ::caso), com .. ou com barra invertida continua bloqueado como referência inválida', async () => {
  for (const path of ['/workspace/tests/a.test.js', '/workspace/tests/a.test.js::caso', '/outro/tests/a.test.js', '../tests/a.test.js', 'tests/../a.test.js', 'tests\\a.test.js']) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1', path)] }) } });
    assert.equal(resultado.status, 'bloqueado', `${path}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'TDD');
    assert.match(resultado.detalhe, /referência de teste inválida/, path);
    assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho'), path);
  }
});

test('A9: P10 continua barrando nome de manifesto, arquivo:linha sem contexto, contexto curto e justificativa não encontrada; arquivo-linha-contexto e URL com âncora seguem justificados', async () => {
  const bom = 'nenhum utilitário nativo cobre o caso';
  const barradas = [
    ['package.json', true], ['src/a.js:10', true], ['src/a.js:10 curto demais', true],
    [`src/a.js:10 ${'x'.repeat(15)}`, true], [`src/a.js:10 ${bom}`, false],
  ];
  for (const [onde, justificativaEncontrada] of barradas) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: sinaisDaAuditoria({ dependenciasNovas: [{ nome: 'left-pad', justificativaEncontrada, onde }] }) });
    assert.equal(resultado.status, 'escalado', `${onde} (justificativaEncontrada=${justificativaEncontrada})`);
    assert.equal(resultado.ponytail.dependencias[0].decisao, 'barrada', onde);
    assert.ok(resultado.historico.every(h => h.findings.some(f => f.natureza === 'dependencia')), onde);
    assert.ok(!chamadas.some(c => c.label.startsWith('confirmar:')), 'P10 é decidida em código');
  }
  for (const onde of [`src/a.js:10 ${'x'.repeat(16)}`, `src/a.js:10 ${bom}`, `https://exemplo.dev/doc#secao porque a plataforma não oferece o recurso`]) {
    const { resultado } = await rodar({ args: ARGS, overrides: sinaisDaAuditoria({ dependenciasNovas: [{ nome: 'left-pad', justificativaEncontrada: true, onde }] }) });
    assert.equal(resultado.status, 'verde', onde);
    assert.equal(resultado.ponytail.dependencias[0].decisao, 'justificada', onde);
  }
});

// A13/A14/A21/A22: alvo `required` do contrato e nomes canônicos no inventário de qualidade.
const SEM_O_ALVO = () => inventarioLiteral({ files: ['docs/plans/spec.md', TESTE].map(linhaInventario), uninspected: ['src/a.js'], errors: ['src/a.js: arquivo ausente ou ignorado: src/a.js'] });

test('A13: alvo required do contrato ausente no inventário vira correção funcional, sem auditoria nem lentes, e fecha verde com o alvo presente', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), ...(vez++ === 0 ? { qualityInventory: SEM_O_ALVO() } : {}) }) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.iteracoes, 2);
  assert.ok(!chamadas.some(c => c.label === 'ponytail:i1' || c.label === 'rev:corretude:i1'), 'auditoria e lentes não rodam na iteração do alvo ausente');
  assert.ok(chamadas.some(c => c.label === 'ponytail:i2'));
  const correcoes = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1));
  const f = correcoes.findings.find(x => x.origem === 'inventario-quality');
  assert.ok(f, JSON.stringify(correcoes.findings));
  assert.equal(f.natureza, 'funcional');
  assert.equal(f.severidade, 'bloqueante');
  assert.ok(JSON.stringify(f).includes('src/a.js'), 'nomeia o alvo');
  assert.match(`${f.resumo} ${f.cenario}`, /contrato/i, 'diz que o contrato exige o alvo');
  const persistente = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: SEM_O_ALVO() }) } });
  assert.equal(persistente.resultado.status, 'escalado', JSON.stringify(persistente.resultado.detalhe ?? persistente.resultado));
  assert.equal(persistente.resultado.fase, 'Loop');
  assert.equal(persistente.resultado.resumoDaEscalada.somenteProcedimento, false);
  assert.deepEqual(persistente.resultado.resumoDaEscalada.bloqueantesPorNatureza, { funcional: 1 });
  assert.equal(persistente.chamadas.filter(c => c.label.startsWith('impl:')).length, 3);
  assert.ok(!persistente.chamadas.some(c => c.label.startsWith('ponytail:') || c.label.startsWith('rev:')));
});

test('A14: erro alheio ao relato e ao contrato segue erro na fase Validar; arquivo relatado inexistente segue correção de natureza procedimento', async () => {
  const erros = [
    ['índice unmerged: src/a.js', { files: ['src/a.js', TESTE, 'docs/plans/spec.md'], uninspected: [], errors: ['índice unmerged: src/a.js'] }, {}],
    ['teste ausente', { files: ['src/a.js', 'docs/plans/spec.md'], uninspected: [TESTE], errors: [`${TESTE}: arquivo ausente ou ignorado: ${TESTE}`] }, {}],
    ['apoio ausente', { files: ['src/a.js', TESTE, 'docs/plans/spec.md'], uninspected: [APOIO], errors: [`${APOIO}: arquivo ausente ou ignorado: ${APOIO}`] }, comApoio],
    ['SPEC ausente', { files: ['src/a.js', TESTE], uninspected: ['docs/plans/spec.md'], errors: ['docs/plans/spec.md: arquivo ausente ou ignorado: docs/plans/spec.md'] }, {}],
  ];
  for (const [nome, inv, extra] of erros) {
    const { resultado } = await rodar({ semResposta: ['recoleta:quality-inventory:i1'], args: ARGS, overrides: { ...extra, 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ ...inv, files: inv.files.map(linhaInventario) }) }) } });
    assert.equal(resultado.status, 'erro', nome);
    assert.equal(resultado.fase, 'Validar', nome);
    assert.ok(resultado.detalhe.join(' ').includes(inv.errors[0]), `${nome}: o diagnóstico do script segue no detalhe: ${resultado.detalhe.join(' ')}`);
  }
  let vezImpl = 0, vezVal = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: vezImpl++ === 0 ? ['src/a.js', 'src/fantasma.js'] : ['src/a.js'] }),
    'validar:': o => vezVal++ === 0
      ? { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['src/fantasma.js'], errors: ['src/fantasma.js: arquivo ausente ou ignorado: src/fantasma.js'] }) }
      : DEFAULTS['validar:'](o),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.iteracoes, 2);
  const f = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1)).findings.find(x => x.arquivo === 'src/fantasma.js');
  assert.ok(f, 'o arquivo relatado e inexistente volta como correção');
  assert.equal(f.natureza, 'procedimento');
  assert.equal(f.origem, 'inventario-quality');
});

// A15/A16: caminho relatado pelo operário (arquivosTocados). O alias `/private` do macOS só aparece aqui.
const INVENTARIO_COM_LIB = () => inventarioLiteral(INVENTARIO_COM('src/a.js', 'src/lib.js', TESTE, 'docs/plans/spec.md'));
const comRelato = (relatado, workspaceRoot = ARGS.workspaceRoot) => rodar({ args: { ...ARGS, workspaceRoot }, overrides: {
  'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: [relatado] }),
  'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: INVENTARIO_COM_LIB() }),
} });

test('A15: arquivosTocados com barra invertida, sufixo de linha e coluna ou raiz pelo alias do macOS vira o relativo à raiz e o run segue', async () => {
  const casos = [
    ['src\\lib.js', undefined], ['src/lib.js:10:5', undefined], ['/workspace/src\\lib.js:7:2', undefined],
    ['/tmp/ws/src/lib.js', '/private/tmp/ws'], ['/private/tmp/ws/src/lib.js', '/tmp/ws'],
    ['/var/ws/src/lib.js', '/private/var/ws'], ['/private/var/ws/src/lib.js', '/var/ws'],
  ];
  for (const [relatado, raiz] of casos) {
    const { resultado, chamadas } = await comRelato(relatado, raiz);
    assert.equal(resultado.status, 'verde', `${relatado} com a raiz ${raiz ?? ARGS.workspaceRoot}: ${JSON.stringify(resultado.detalhe ?? resultado.motivo ?? resultado)}`);
    const comando = comandoQuality(promptDe(chamadas, 'validar:i1'));
    assert.ok(comando.includes(JSON.stringify(['src/a.js', 'src/lib.js', TESTE, 'docs/plans/spec.md'])), `${relatado}: ${comando}`);
    const diff = comandoDiff(promptDe(chamadas, 'ponytail:i1'));
    assert.ok(diff.includes('src/lib.js') && !diff.includes('private') && !diff.includes('\\'), `o diff dos revisores só recebe o relativo: ${diff}`);
  }
});

test('A16: raiz de prefixo parecido, fora da raiz ou com .. bloqueia como arquivos-fora-do-workspace; alvo do contrato com barra invertida segue inválido no preflight', async () => {
  const casos = [
    ['/tmp/wsx/src/a.js', '/private/tmp/ws'], ['/private/tmp/wsx/src/a.js', '/private/tmp/ws'], ['/private/tmp/wsx/src/a.js', '/tmp/ws'],
    ['/workspacex/src/a.js', undefined], ['/outro/src/a.js', undefined], ['../vizinho/a.js', undefined], ['src/../../a.js', undefined],
  ];
  for (const [relatado, raiz] of casos) {
    const { resultado, chamadas } = await comRelato(relatado, raiz);
    assert.equal(resultado.status, 'bloqueado', `${relatado} com a raiz ${raiz ?? ARGS.workspaceRoot}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.motivo, 'arquivos-fora-do-workspace');
    assert.deepEqual(resultado.arquivosForaDoWorkspace, [{ unidade: 'U1', path: relatado }]);
    assert.ok(!chamadas.some(c => c.label.startsWith('validar:')), 'não gasta validação com relato inválido');
  }
  const quality = structuredClone(LEGACY_QUALITY);
  quality.checks[0].paths = ['src\\a.js'];
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), quality }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Spec');
  assert.match(resultado.detalhe, /Contrato de qualidade ausente ou inválido/);
  assert.ok(!chamadas.some(c => c.label === 'tdd:portao'));
});

// A17/A18: veredito do confirmador.
const COM_SINAL_DE_AUDITORIA = {
  duplicacao: sinaisDaAuditoria({ duplicacoes: [{ oQue: 'normalizar', ondeJaExiste: 'src/b.js', arquivo: 'src/a.js', linha: 3 }] }),
  qualidade: { 'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), qualityReview: LEGACY_REVIEW.map((r, i) => i === 0 ? { ...r, status: 'issue', finding: { summary: 'entrada sem validação', scenario: 'cadeia vazia entra' } } : r) }) },
};

test('A17: o confirmador de sinal da auditoria exige real, bloqueante e porque, com porque de tamanho mínimo 1', async () => {
  for (const [nome, sinal] of Object.entries(COM_SINAL_DE_AUDITORIA)) {
    const { chamadas } = await rodar({ args: ARGS, overrides: { ...sinal, 'confirmar:': () => ({ real: false, bloqueante: false, porque: 'refutado pela busca' }) } });
    const confirmacao = chamadas.find(c => c.label === 'confirmar:i1');
    assert.ok(confirmacao, `${nome}: o sinal vai ao confirmador`);
    assert.deepEqual([...confirmacao.opts.schema.required].sort(), ['bloqueante', 'porque', 'real'], nome);
    assert.equal(confirmacao.opts.schema.properties.porque.minLength, 1, nome);
  }
});

test('A18: o confirmador de finding de lente exige real e porque, sem pedir bloqueante, e confirmação sem porque termina em erro na fase Revisar', async () => {
  const lente = { 'rev:': () => ({ findings: [{ arquivo: 'src/a.js', linha: 1, resumo: 'entrada hostil', cenario: 'string vazia passa', severidade: 'bloqueante', confianca: 'plausivel' }] }) };
  const { chamadas } = await rodar({ args: ARGS, overrides: { ...lente, 'confirmar:': () => ({ real: false, porque: 'não reproduz' }) } });
  const confirmacao = chamadas.find(c => c.label === 'confirmar:i1');
  assert.ok(confirmacao, 'o finding plausível da lente vai ao confirmador');
  assert.deepEqual(confirmacao.opts.schema.required, ['real', 'porque']);
  assert.ok(!Object.hasOwn(confirmacao.opts.schema.properties, 'bloqueante'));
  for (const [origem, resposta] of [
    [COM_SINAL_DE_AUDITORIA.qualidade, { real: true, bloqueante: true }],
    [lente, { real: false }], [lente, { real: false, porque: ' ' }], [lente, { real: true }], [lente, { porque: 'sem dizer se é real' }],
  ]) {
    const semPorque = await rodar({ args: ARGS, overrides: { ...origem, 'confirmar:': () => resposta } });
    assert.equal(semPorque.resultado.status, 'erro', JSON.stringify(resposta));
    assert.equal(semPorque.resultado.fase, 'Revisar');
    assert.match(semPorque.resultado.detalhe, /porque/);
  }
});

// A21/A22: aliases do inventário (nome canônico do git quando o pedido difere só na caixa).
const ALIAS_NOVO = { requested: 'src/Novo.js', path: 'src/novo.js' };
const comAliases = (paths, aliases) => inventarioLiteral({ ...INVENTARIO_COM(...paths), aliases });
const implRelata = (...arquivosTocados) => () => ({ status: 'concluida', resumo: 'ok', escada: [], semCriacao: true, arquivosTocados });
const INVENTARIO_DO_ALIAS = () => comAliases(['src/a.js', 'src/novo.js', TESTE, 'docs/plans/spec.md'], [ALIAS_NOVO]);

test('A21: alias válido de caminho do relato troca para o nome canônico no relato, no diff da auditoria e no inventário pedido, sem correção ao operário', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'impl:': implRelata('src/a.js', 'src/Novo.js'),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: INVENTARIO_DO_ALIAS() }) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.iteracoes, 1, 'sem correção ao operário');
  const relato = resultado.ponytail.escada.find(e => e.semCriacao);
  assert.deepEqual(relato.arquivos, ['src/a.js', 'src/novo.js'], 'o relato leva o nome do git');
  const diff = comandoDiff(promptDe(chamadas, 'ponytail:i1'));
  assert.ok(diff.includes('src/novo.js') && !diff.includes('src/Novo.js'), diff);
  // Inventário pedido na iteração seguinte: o nome canônico, nunca o da caixa errada.
  let vezImpl = 0, vezVal = 0;
  const duas = await rodar({ args: ARGS, overrides: {
    'impl:': () => implRelata('src/a.js', vezImpl++ === 0 ? 'src/Novo.js' : 'src/novo.js')(),
    'validar:': o => vezVal++ === 0
      ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_FUNCIONAL], qualityInventory: INVENTARIO_DO_ALIAS() }
      : { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(INVENTARIO_COM('src/a.js', 'src/novo.js', TESTE, 'docs/plans/spec.md')) },
  } });
  assert.equal(duas.resultado.status, 'verde', JSON.stringify(duas.resultado.detalhe ?? duas.resultado));
  assert.equal(duas.resultado.iteracoes, 2);
  const comando = comandoQuality(promptDe(duas.chamadas, 'validar:i2'));
  assert.ok(comando.includes('src/novo.js') && !comando.includes('src/Novo.js'), comando);
});

test('A21: alias cujo pedido é alvo do contrato não é reescrito e volta como correção de alvo ausente citando o nome do git', async () => {
  const quality = structuredClone(LEGACY_QUALITY);
  for (const check of quality.checks) check.paths = ['src/A.js'];
  const inventario = () => comAliases(['src/a.js', 'src/lib.js', TESTE, 'docs/plans/spec.md'], [{ requested: 'src/A.js', path: 'src/a.js' }]);
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), quality }), 'impl:': implRelata('src/lib.js'),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventario() }) } });
  assert.equal(resultado.status, 'escalado', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.fase, 'Loop');
  assert.equal(resultado.historico.length, 3);
  for (const h of resultado.historico) {
    const f = h.findings.find(x => x.origem === 'inventario-quality');
    assert.ok(f, JSON.stringify(h.findings));
    assert.equal(f.natureza, 'funcional');
    assert.ok(JSON.stringify(f).includes('src/A.js') && JSON.stringify(f).includes('src/a.js'), `cita o alvo do contrato e o nome do git: ${JSON.stringify(f)}`);
  }
  assert.ok(!chamadas.some(c => c.label.startsWith('ponytail:')), 'sem auditoria enquanto o alvo do contrato falta');
});

test('A21: alias de um pedido que o harness não fez é erro na fase Validar nomeando o alias (malformado, ver A22)', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o),
    qualityInventory: comAliases(['src/a.js', 'src/nunca.js', TESTE, 'docs/plans/spec.md'], [{ requested: 'src/Nunca.js', path: 'src/nunca.js' }]) }) } });
  assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
  assert.equal(resultado.fase, 'Validar');
  assert.ok(JSON.stringify(resultado.detalhe).includes('src/Nunca.js'), JSON.stringify(resultado.detalhe));
});

test('A22: aliases malformado (canônico fora de files, nomes que diferem além da caixa) é erro na fase Validar nomeando o alias; inventário sem aliases segue como antes', async () => {
  const malformados = [
    ['canônico fora de files', comAliases(['src/a.js', TESTE, 'docs/plans/spec.md'], [ALIAS_NOVO])],
    ['nomes que diferem além da caixa', comAliases(['src/a.js', 'src/outro.js', TESTE, 'docs/plans/spec.md'], [{ requested: 'src/Novo.js', path: 'src/outro.js' }])],
  ];
  for (const [nome, inventario] of malformados) {
    const { resultado } = await rodar({ args: ARGS, overrides: { 'impl:': implRelata('src/a.js', 'src/Novo.js'), 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventario }) } });
    assert.equal(resultado.status, 'erro', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'Validar', nome);
    assert.ok(JSON.stringify(resultado.detalhe).includes('src/Novo.js'), `${nome}: ${JSON.stringify(resultado.detalhe)}`);
  }
  const semAliases = await rodar({ args: ARGS });
  assert.equal(semAliases.resultado.status, 'verde');
  assert.equal(semAliases.resultado.iteracoes, 1);
});

// 4.0.10 (issue 245): caminho do relato escrito a partir do pacote num monorepo.
const NA_RAIZ = { requested: 'feat/use.js', path: 'apps/m/feat/use.js' };
const comNaRaiz = (paths, naRaiz) => inventarioLiteral({ ...INVENTARIO_COM(...paths), naRaiz });
const INVENTARIO_NA_RAIZ = () => comNaRaiz(['src/a.js', 'apps/m/feat/use.js', TESTE, 'docs/plans/spec.md'], [NA_RAIZ]);
// A saída real do mecânico no run que motivou a correção: o inventário relatado em falhas.
const FALHA_DO_INVENTARIO = { comando: `node inspecionar-git.mjs quality [...lista de paths do contrato...] ${'7'.repeat(40)} docs/pendencias.md`, resumo: 'O inventário saiu com exit 1 porque a lista traz um path relativo ao app. Não é falha de validação nem de teste.', evidencia: 'ERRO: feat/use.js: arquivo ausente ou ignorado: feat/use.js', natureza: 'indeterminada' };

test('4.0.10: caminho do relato vai marcado em --relatados e, resolvido em naRaiz, vira o nome da raiz no relato, no diff da auditoria e no relatório, sem correção ao operário', async () => {
  const { resultado, chamadas, logs } = await rodar({ args: ARGS, overrides: { 'impl:': implRelata('src/a.js', 'feat/use.js'),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: INVENTARIO_NA_RAIZ() }) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.iteracoes, 1, 'sem correção ao operário');
  const comando = comandoQuality(promptDe(chamadas, 'validar:i1'));
  assert.ok(comando.endsWith(` --relatados '["feat/use.js"]' --compacto`), `só o caminho do relato vai marcado, não o alvo do contrato: ${comando}`);
  const relato = resultado.ponytail.escada.find(e => e.semCriacao);
  assert.deepEqual(relato.arquivos, ['src/a.js', 'apps/m/feat/use.js'], 'o relato leva o caminho a partir da raiz');
  const diff = comandoDiff(promptDe(chamadas, 'ponytail:i1'));
  assert.ok(diff.includes('"apps/m/feat/use.js"') && !diff.includes('"feat/use.js"'), diff);
  assert.deepEqual(resultado.quality.iterations[0].pathsFromRoot, [{ iteracao: 1, relatado: 'feat/use.js', path: 'apps/m/feat/use.js', unidades: ['U1'] }]);
  assert.ok(logs.some(l => l.includes('feat/use.js → apps/m/feat/use.js')), logs.join('\n'));
  // Na iteração seguinte o inventário pede o caminho a partir da raiz, nunca o relatado.
  let vezImpl = 0, vezVal = 0;
  const duas = await rodar({ args: ARGS, overrides: { 'impl:': () => implRelata('src/a.js', vezImpl++ === 0 ? 'feat/use.js' : 'apps/m/feat/use.js')(),
    'validar:': o => vezVal++ === 0
      ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_FUNCIONAL], qualityInventory: INVENTARIO_NA_RAIZ() }
      : { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(INVENTARIO_COM('src/a.js', 'apps/m/feat/use.js', TESTE, 'docs/plans/spec.md')) },
  } });
  assert.equal(duas.resultado.status, 'verde', JSON.stringify(duas.resultado.detalhe ?? duas.resultado));
  assert.equal(duas.resultado.iteracoes, 2);
  const segundo = comandoQuality(promptDe(duas.chamadas, 'validar:i2'));
  assert.ok(segundo.includes(`--relatados '["apps/m/feat/use.js"]'`) && !segundo.includes('"feat/use.js"'), segundo);
});

test('4.0.10: naRaiz de pedido não marcado como relato, com nome fora de files ou que não termina no relatado é erro na Validar nomeando o par', async () => {
  const casos = [
    ['alvo do contrato não vai marcado', { requested: 'src/a.js', path: 'apps/m/src/a.js' }, ['src/a.js', 'apps/m/src/a.js', 'apps/m/feat/use.js'], [NA_RAIZ]],
    ['nome fora de files', NA_RAIZ, ['src/a.js']],
    ['nome que não termina no relatado', { requested: 'feat/use.js', path: 'apps/m/feat/outro.js' }, ['src/a.js', 'apps/m/feat/outro.js']],
    ['nome que só termina sem a barra', { requested: 'feat/use.js', path: 'apps/mfeat/use.js' }, ['src/a.js', 'apps/mfeat/use.js']],
  ];
  for (const [nome, par, files, validos = []] of casos) {
    const { resultado } = await rodar({ args: ARGS, overrides: { 'impl:': implRelata('src/a.js', 'feat/use.js'),
      'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: comNaRaiz([...files, TESTE, 'docs/plans/spec.md'], [...validos, par]) }) } });
    assert.equal(resultado.status, 'erro', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'Validar', nome);
    assert.ok(JSON.stringify(resultado.detalhe).includes(`naRaiz: ${par.requested} -> ${par.path}`), `${nome}: ${JSON.stringify(resultado.detalhe)}`);
  }
});

test('4.0.10: falha do inventário relatada em falhas não é validação do projeto; verde=false explicado só por ela pede uma recoleta, e o relato sem resolução volta ao operário com os nomes da entrega', async () => {
  for (const verde of [true, false]) {
    let vezImpl = 0, vezVal = 0;
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'recoleta:falhas:': () => ({ falhas: [] }),
      'impl:': () => implRelata('src/a.js', vezImpl++ === 0 ? 'feat/use.js' : 'apps/m/feat/use.js')(),
      'validar:': o => vezVal++ === 0
        ? { ...DEFAULTS['validar:'](o), verde, falhas: [FALHA_DO_INVENTARIO], qualityInventory: inventarioLiteral({
          files: ['src/a.js', 'apps/m/feat/use.js', 'apps/n/feat/use.js', TESTE, 'docs/plans/spec.md'].map(linhaInventario),
          uninspected: ['feat/use.js'], errors: ['feat/use.js: arquivo ausente ou ignorado: feat/use.js'] }) }
        : { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(INVENTARIO_COM('src/a.js', 'apps/m/feat/use.js', 'apps/n/feat/use.js', TESTE, 'docs/plans/spec.md')) },
    } });
    assert.equal(resultado.status, 'verde', `verde=${verde}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.iteracoes, 2, `verde=${verde}`);
    assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, verde ? 0 : 1, `verde=${verde}: recoleta só com o vermelho declarado`);
    const correcao = chamadas.filter(c => c.label.startsWith('impl:'))[1].prompt;
    assert.ok(correcao.includes('apps/m/feat/use.js, apps/n/feat/use.js') && correcao.includes('nunca ao pacote'), correcao);
    assert.deepEqual(resultado.quality.iterations[0].evidenceFailures, [{ comando: FALHA_DO_INVENTARIO.comando, resumo: FALHA_DO_INVENTARIO.resumo }]);
    assert.ok(!JSON.stringify(resultado).includes('nenhuma validação de projeto executada'));
  }
});

test('4.0.10: com o projeto verde, o erro que sobra só do inventário diz que é do inventário do harness e cita o caminho; com falha do projeto, não', async () => {
  const inventarioComErro = () => inventarioLiteral({ files: ['src/a.js', TESTE, 'docs/plans/spec.md'].map(linhaInventario), uninspected: ['outro/z.js'], errors: ['outro/z.js: arquivo não regular: outro/z.js'] });
  const so = await rodar({ args: ARGS, overrides: { 'recoleta:falhas:': () => ({ falhas: [] }), 'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_DO_INVENTARIO], qualityInventory: inventarioComErro() }) } });
  assert.equal(so.resultado.status, 'erro', JSON.stringify(so.resultado));
  assert.equal(so.resultado.fase, 'Validar');
  assert.equal(so.resultado.motivo, 'inventario-do-harness');
  assert.deepEqual(so.resultado.caminhos, ['outro/z.js']);
  assert.match(so.resultado.detalhe[0], /^A única falha da Validar é do inventário de qualidade do harness .*Caminhos com problema: outro\/z\.js\./);
  assert.ok(!JSON.stringify(so.resultado).includes('nenhuma validação de projeto executada'));
  assert.equal(so.chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, 1, 'o vermelho declarado é conferido uma vez');
  const comProjeto = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_DO_INVENTARIO, FALHA_FUNCIONAL], qualityInventory: inventarioComErro() }) } });
  assert.equal(comProjeto.resultado.status, 'erro');
  assert.equal(comProjeto.resultado.motivo, undefined, 'falha do projeto não vira erro só do inventário');
  assert.ok(!JSON.stringify(comProjeto.resultado.detalhe).includes('única falha'));
});

test('4.0.10: falha do inventário não esconde falha do projeto relatada junto, e comando do projeto que cita o script não sai das falhas', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': o => vez++ === 0 ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_DO_INVENTARIO, FALHA_FUNCIONAL] } : DEFAULTS['validar:'](o) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.iteracoes, 2);
  assert.match(chamadas.filter(c => c.label.startsWith('impl:'))[1].prompt, /soma errada em 2 \+ 2/);
  const doProjeto = { ...FALHA_FUNCIONAL, comando: 'node scripts/inspecionar-git.mjs --self-test' };
  let outra = 0;
  const projeto = await rodar({ args: { ...ARGS, validacoes: [doProjeto.comando] }, overrides: {
    'validar:': o => outra++ === 0 ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [doProjeto] } : DEFAULTS['validar:'](o) } });
  assert.equal(projeto.resultado.iteracoes, 2, 'o comando aprovado do projeto continua falha do projeto');
  assert.equal(projeto.resultado.quality.iterations[0].evidenceFailures, undefined);
});

// A23/A24: guarda de auditoria cega.
test('A23: entrega só de remoção (0 linhas adicionadas, remoções > 0) não cai na guarda de auditoria cega e o relatório registra as linhas removidas', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: sinaisDaAuditoria({ linhasAdicionadasAcumuladas: 0, linhasRemovidasAcumuladas: 7 }) });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.acao ?? resultado));
  assert.equal(resultado.ponytail.auditorias[0].linhasAdicionadasAcumuladas, 0);
  assert.equal(resultado.ponytail.auditorias[0].linhasRemovidasAcumuladas, 7);
});

test('A24: 0 adicionadas e 0 removidas, ou removidas ausente ou não numérico, continua erro na fase Auditar', async () => {
  for (const removidas of [0, undefined, 'sete', null, Number.NaN]) {
    const { resultado } = await rodar({ args: ARGS, overrides: sinaisDaAuditoria({ linhasAdicionadasAcumuladas: 0, linhasRemovidasAcumuladas: removidas }) });
    assert.equal(resultado.status, 'erro', `removidas=${String(removidas)}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'Auditar');
    assert.match(resultado.acao, /voltou cega/);
  }
});

// Revisão pós-escalada da 3.0.3 (F1): o script real põe o caminho com erro também em `uninspected`,
// e uma pasta não rastreada sai como "arquivo ausente ou ignorado", não como "arquivo não regular".
// Com o inventário nesse formato a sentinela tem de virar bloqueante, não `erro` terminal.
test('A6: sentinela na validação com o inventário no formato real (uninspected + errors) vira bloqueante, não erro', async () => {
  const base = { [TESTE]: HASH_A };
  for (const sentinela of ['ausente', 'nao-regular']) {
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'tdd:vermelho': vermelhoComHashes(base),
      'validar:': o => vez++ === 0
        ? { ...DEFAULTS['validar:'](o), hashesDosTestes: hashesLiterais({ [TESTE]: sentinela }),
            qualityInventory: inventarioLiteral({ files: ['src/a.js', 'docs/plans/spec.md'].map(path => ({ path, lines: 12, bytes: 240, status: 'text' })), uninspected: [TESTE], errors: [`${TESTE}: arquivo ausente ou ignorado: ${TESTE}`] }) }
        : { ...DEFAULTS['validar:'](o), hashesDosTestes: hashesLiterais(base) },
    } });
    assert.equal(resultado.status, 'verde', `${sentinela}: ${JSON.stringify(resultado.detalhe)}`);
    assert.equal(resultado.iteracoes, 2);
    const correcoes = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1));
    assert.ok(correcoes.findings.some(f => f.origem === 'testes-intactos' && f.arquivo === TESTE), JSON.stringify(correcoes.findings));
  }
});

// ── odin 3.0.4: pedir de novo uma vez e medir cedo (A1 a A23 aqui; A24 e A25 em quality-regressions, A26 em
// portao-tdd-docs, A27 em consistencia-args-docs e A28 no replay Codex) ─────────────────────────────────────
// Evidência de agente com falha de formato deixava o run em `erro` terminal (retomar devolve o mesmo cache), e o
// que só aparecia na validação (filtro ou flag do git, arquivo acima de 400 linhas) era descoberto depois do
// trabalho caro. Cada caso leva o ID do critério no nome (`--test-name-pattern=304-A1:`); o prefixo `304-`
// separa estes dos casos A1 a A28 da 3.0.3, que usam o mesmo arquivo. O agente falso NÃO tem resposta para
// `recoleta:` em `DEFAULTS`: sem override a recoleta não retorna, e é assim que a segunda falha é exercitada.
const rotulosDe = chamadas => chamadas.map(label);
const recoletasDe = chamadas => chamadas.filter(c => c.label.startsWith('recoleta:'));
const chamadaUnica = (chamadas, rotulo) => {
  const achadas = chamadas.filter(c => c.label === rotulo);
  assert.equal(achadas.length, 1, `esperava uma chamada ${rotulo}; houve: ${rotulosDe(chamadas).join(', ')}`);
  return achadas[0];
};
const medicaoSintetica = resposta => (opts, calls, prompt) => ({
  qualityInventory: reciboSimulado(prompt, resposta(opts, calls, prompt).qualityInventory),
});
const SPEC_PATH = 'docs/plans/spec.md';
const comandoDeInventario = prompt => (comandoQuality(prompt) ?? '').trim();
const pathsDoPedidoDeInventario = prompt => {
  const achado = /inspecionar-git\.mjs' quality(?: --recibo)? '(\[[^'\n]*\])'/.exec(prompt);
  return achado ? JSON.parse(achado[1]) : null;
};
const semOComando = prompt => prompt.split('\n').filter(l => !l.includes('inspecionar-git.mjs')).join('\n');
// Inventário dos caminhos do pedido com linhas à escolha (12 por padrão) e arquivos extras (alterados contra a base).
const inventarioComLinhas = (prompt, linhas = {}, extras = []) => {
  const base = inventarioDoPedido(prompt);
  return { ...base, files: [...base.files, ...extras.map(path => linhaInventario(path))].map(f => ({ ...f, lines: linhas[f.path] ?? f.lines })) };
};
const refusaGlobal = mensagem => ({ qualityInventory: { files: [], uninspected: [], errors: [mensagem] } });
const MSG_FILTRO = 'filtro Git clean ativo em src/a.js: inspeção recusada sem executar conversores';
const MSG_FLAG = 'flag Git skip-worktree ou assume-unchanged no índice: src/a.js';
const COMANDO_Q = 'node --test tests/a.test.js';
const contratoComComando = (paths = ['src/a.js']) => {
  const q = structuredClone(LEGACY_QUALITY);
  Object.assign(q.checks.find(c => c.id === 'Q-TESTABILITY'), { verification: 'command', command: COMANDO_Q, paths });
  return q;
};
const contratoCitando = (...paths) => {
  const q = structuredClone(LEGACY_QUALITY);
  q.checks.find(c => c.id === 'Q-TESTABILITY').paths = ['src/a.js', ...paths];
  return q;
};
const revisaoCobrindo = q => q.checks.map(c => ({ id: c.id, status: 'satisfied', evidence: c.paths.map(path => ({ path, line: 1, observation: 'Inspected the target and its boundary handling against the project conventions.' })), finding: {} }));
const execucoesDoContrato = (q, output = 'tests/a.test.js: 3 cases passed against the approved targets.') => q.checks.filter(c => c.applicability === 'required' && c.verification === 'command').map(c => ({ id: c.id, command: c.command, paths: [...c.paths], exitCode: 0, output }));
// Respostas que acompanham um contrato próprio: a SPEC, o relato do operário, a revisão e as execuções cobrem os mesmos caminhos.
const comContrato = (q, extra = {}) => ({
  'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), quality: structuredClone(q) }),
  'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: [...new Set(q.checks.flatMap(c => c.paths))].filter(p => p !== TESTE && p !== APOIO) }),
  'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), qualityReview: revisaoCobrindo(q) }),
  'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityExecutions: execucoesDoContrato(q) }),
  ...extra,
});
const INVENTARIO_SEM_O_ALVO = () => inventarioLiteral({ files: [SPEC_PATH, TESTE].map(linhaInventario), uninspected: [], errors: [] });
// Segunda falha de evidência: erro nomeado com o campo, a chamada de origem, a recoleta e uma ação que manda run novo.
const assertSegundaFalha = (resultado, chamadas, { fase, campo, chamada, recoleta, lista = false }, contexto = '') => {
  assert.equal(resultado.status, 'erro', `${contexto}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
  assert.equal(resultado.fase, fase, contexto);
  assert.equal(resultado.campo, campo, contexto);
  assert.equal(resultado.chamada, chamada, contexto);
  assert.equal(resultado.recoleta, recoleta, contexto);
  if (lista) assert.ok(Array.isArray(resultado.detalhe), `${contexto}: detalhe é lista`);
  assert.ok(typeof resultado.acao === 'string' && /run novo/.test(resultado.acao), `${contexto}: a ação manda run novo: ${resultado.acao}`);
  assert.equal(chamadas.filter(c => c.label === recoleta).length, 1, `${contexto}: uma só chamada de recoleta`);
};

const OBSERVACAO_ORIGINAL = 'Observação original distintiva do primeiro retorno do revisor sobre limites e tratamento de erro.';
test('304-A1: qualityReview inválido na primeira resposta é recolhido uma vez no revisor e o run fecha verde na iteração 1', async () => {
  const mutacoes = [
    ['linha além do limite do inventário', 'Q-NAMES', r => { r[0].evidence[0].line = 500; }],
    ['check faltando', 'Q-PROJECT', r => { r.pop(); }],
    ['ID repetido', 'Q-NAMES', r => { r.push(structuredClone(r[0])); }],
    ['evidência fora dos alvos aprovados do check', 'Q-COMMENTS', r => { r[1].evidence[0].path = TESTE; }],
  ];
  for (const [nome, idDoCheck, mutar] of mutacoes) {
    const invalida = structuredClone(LEGACY_REVIEW);
    invalida[2].evidence[0].observation = OBSERVACAO_ORIGINAL;
    mutar(invalida);
    const recolhida = structuredClone(LEGACY_REVIEW);
    recolhida[0].evidence[0].observation = 'Recolhida: a unidade foi inspecionada de novo e a validação de entrada confere com as convenções do projeto.';
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), qualityReview: invalida }),
      'recoleta:quality-review:': () => ({ qualityReview: structuredClone(recolhida) }),
    } });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.iteracoes, 1, nome);
    const recoleta = chamadaUnica(chamadas, 'recoleta:quality-review:i1');
    assert.equal(recoleta.opts.agentType, 'odin:revisor', `${nome}: a revisão é julgamento e volta ao revisor`);
    assert.ok(recoleta.prompt.includes(idDoCheck), `${nome}: o prompt cita o check ${idDoCheck}`);
    assert.ok(recoleta.prompt.includes('qualityReview'), `${nome}: o prompt pede o campo`);
    assert.ok(recoleta.prompt.includes(OBSERVACAO_ORIGINAL), `${nome}: o prompt traz a revisão original`);
    assert.notEqual(recoleta.prompt, promptDe(chamadas, 'ponytail:i1'), `${nome}: o prompt cita o que falhou, não repete o original`);
    assert.deepEqual(Object.keys(recoleta.opts.schema.properties), ['qualityReview'], nome);
    assert.deepEqual(recoleta.opts.schema.required, ['qualityReview'], nome);
    assert.equal(chamadas.filter(c => c.label.startsWith('ponytail:')).length, 1, `${nome}: a recoleta não repete a auditoria`);
    assert.deepEqual(resultado.quality.iterations[0].review, recolhida, `${nome}: o relatório guarda a revisão recolhida`);
    assert.equal(resultado.fallbacks.length, 1, nome);
    assert.equal(resultado.fallbacks[0].chamada, 'recoleta:quality-review:i1', nome);
  }
});

test('304-A2: qualityReview inválido também na recoleta (ou sem recoleta) é erro nomeado na fase Auditar', async () => {
  const invalida = () => { const r = structuredClone(LEGACY_REVIEW); r.pop(); return r; };
  const casos = [
    ['recoleta também inválida', { 'recoleta:quality-review:': () => ({ qualityReview: invalida() }) }, /recoleta: /],
    ['recoleta que não retorna', {}, /a recoleta não retornou/],
  ];
  for (const [nome, extra, padrao] of casos) {
    const { resultado, chamadas } = await rodar({ semResposta: ['recoleta:quality-review:i1'], args: ARGS, overrides: { 'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), qualityReview: invalida() }), ...extra } });
    assertSegundaFalha(resultado, chamadas, { fase: 'Auditar', campo: 'qualityReview', chamada: 'ponytail:i1', recoleta: 'recoleta:quality-review:i1' }, nome);
    assert.match(JSON.stringify(resultado.detalhe), padrao, `${nome}: o detalhe leva as duas mensagens`);
    for (const bloco of ['fallbacks', 'modelos', 'tdd', 'ponytail']) assert.ok(resultado[bloco] !== undefined, `${nome}: o desfecho traz o bloco ${bloco}`);
    assert.equal(recoletasDe(chamadas).length, 1, nome);
  }
});

test('304-A3: qualityExecutions inválido é recolhido uma vez no operário, e o relatório e a auditoria recebem o recolhido', async () => {
  const q = contratoComComando(['src/a.js', 'src/b.js']);
  const boas = execucoesDoContrato(q, 'recolhida: tests/a.test.js 3 cases passed against src/a.js and src/b.js');
  const variantes = [
    ['espaço a mais no command', execucoesDoContrato(q).map(e => ({ ...e, command: e.command.replace('--test ', '--test  ') }))],
    ['paths em outra ordem', execucoesDoContrato(q).map(e => ({ ...e, paths: [...e.paths].reverse() }))],
    ['execução faltando', []],
  ];
  for (const [nome, invalidas] of variantes) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: comContrato(q, {
      'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityExecutions: invalidas }),
      'recoleta:quality-executions:': () => ({ qualityExecutions: structuredClone(boas) }),
    }) });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.iteracoes, 1, nome);
    const recoleta = chamadaUnica(chamadas, 'recoleta:quality-executions:i1');
    assert.equal(recoleta.opts.agentType, 'odin:operario', `${nome}: o operário recolhe, nunca o mecânico`);
    for (const trecho of ['Q-TESTABILITY', COMANDO_Q, 'src/a.js', 'src/b.js']) assert.ok(recoleta.prompt.includes(trecho), `${nome}: o prompt traz ${trecho}`);
    assert.notEqual(recoleta.prompt, promptDe(chamadas, 'validar:i1'), nome);
    assert.deepEqual(Object.keys(recoleta.opts.schema.properties), ['qualityExecutions'], nome);
    assert.deepEqual(resultado.quality.iterations[0].executions, boas, `${nome}: o relatório guarda as execuções recolhidas`);
    assert.ok(promptDe(chamadas, 'ponytail:i1').includes('recolhida: tests/a.test.js 3 cases passed'), `${nome}: a auditoria recebe as execuções recolhidas`);
  }
});

test('304-A4: qualityExecutions inválido também na recoleta (ou sem recoleta) é erro nomeado na fase Validar', async () => {
  const q = contratoComComando();
  const casos = [
    ['recoleta também inválida', { 'recoleta:quality-executions:': () => ({ qualityExecutions: [] }) }, /recoleta: /],
    ['recoleta que não retorna', {}, /a recoleta não retornou/],
  ];
  for (const [nome, extra, padrao] of casos) {
    const { resultado, chamadas } = await rodar({ semResposta: ['recoleta:quality-executions:i1'], args: ARGS, overrides: comContrato(q, { 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityExecutions: [] }), ...extra }) });
    assertSegundaFalha(resultado, chamadas, { fase: 'Validar', campo: 'qualityExecutions', chamada: 'validar:i1', recoleta: 'recoleta:quality-executions:i1', lista: true }, nome);
    assert.match(resultado.detalhe.join(' | '), padrao, `${nome}: o detalhe leva as duas mensagens`);
  }
});

test('304-A5: qualityInventory não utilizável é recolhido uma vez no operário; com dois campos inválidos há uma recoleta por campo', async () => {
  const q = contratoComComando();
  const variantes = [
    ['caminho pedido fora de files, uninspected e aliases', INVENTARIO_SEM_O_ALVO, 'src/a.js'],
    ['forma inválida', () => inventarioLiteral({ files: INVENTARIO_OK.map(p => ({ ...linhaInventario(p), lines: -1 })), uninspected: [], errors: [] }), null],
  ];
  for (const [nome, invalido, omitido] of variantes) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: comContrato(q, {
      'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityExecutions: execucoesDoContrato(q), qualityInventory: invalido() }),
      'recoleta:quality-inventory:': () => ({ qualityInventory: INVENTARIO_COM(...INVENTARIO_OK) }),
    }) });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.iteracoes, 1, nome);
    const recoleta = chamadaUnica(chamadas, 'recoleta:quality-inventory:i1');
    assert.equal(recoleta.opts.agentType, 'odin:operario', nome);
    const comando = comandoDeInventario(recoleta.prompt);
    assert.ok(comando && comando === comandoDeInventario(promptDe(chamadas, 'validar:i1')), `${nome}: a recoleta leva o mesmo comando de inventário da validação`);
    if (omitido) assert.ok(semOComando(recoleta.prompt).includes(omitido), `${nome}: o prompt nomeia o caminho omitido ${omitido} fora da linha do comando`);
    assert.deepEqual(Object.keys(recoleta.opts.schema.properties), ['qualityInventory'], nome);
  }
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: comContrato(q, {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityExecutions: [], qualityInventory: INVENTARIO_SEM_O_ALVO() }),
    'recoleta:quality-executions:': () => ({ qualityExecutions: execucoesDoContrato(q) }),
    'recoleta:quality-inventory:': () => ({ qualityInventory: INVENTARIO_COM(...INVENTARIO_OK) }),
  }) });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.deepEqual(rotulosDe(recoletasDe(chamadas)).sort(), ['recoleta:quality-executions:i1', 'recoleta:quality-inventory:i1'], 'uma recoleta por campo');
});

test('304-A6: qualityInventory não utilizável também na recoleta (ou sem recoleta) é erro nomeado na fase Validar', async () => {
  const casos = [
    ['recoleta também não utilizável', { 'recoleta:quality-inventory:': () => ({ qualityInventory: INVENTARIO_SEM_O_ALVO() }) }, /recoleta: /],
    ['recoleta que não retorna', {}, /a recoleta não retornou/],
  ];
  for (const [nome, extra, padrao] of casos) {
    const { resultado, chamadas } = await rodar({ semResposta: ['recoleta:quality-inventory:i1'], args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: INVENTARIO_SEM_O_ALVO() }), ...extra } });
    assertSegundaFalha(resultado, chamadas, { fase: 'Validar', campo: 'qualityInventory', chamada: 'validar:i1', recoleta: 'recoleta:quality-inventory:i1', lista: true }, nome);
    assert.match(resultado.detalhe.join(' | '), padrao, `${nome}: o detalhe leva as duas mensagens`);
  }
});

test('304-A7: recusa do script e erro de caminho alheio não disparam recoleta; relato e alvo ausente seguem como correção', async () => {
  const recusa = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: [], uninspected: [], errors: [MSG_FILTRO] }) }) } });
  assert.equal(recusa.resultado.status, 'erro', JSON.stringify(recusa.resultado));
  assert.equal(recusa.resultado.fase, 'Validar');
  assert.match(recusa.resultado.detalhe.join(' '), /filtro Git clean ativo em src\/a\.js/);
  assert.equal(recoletasDe(recusa.chamadas).length, 0, 'recusa global é a saída literal do script: repetir devolve o mesmo');
  const alheio = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['outro/x.js'], errors: ['outro/x.js: arquivo ausente ou ignorado: outro/x.js'] }) }) } });
  assert.equal(alheio.resultado.status, 'erro', JSON.stringify(alheio.resultado));
  assert.equal(alheio.resultado.fase, 'Validar');
  assert.match(alheio.resultado.detalhe.join(' '), /outro\/x\.js: arquivo ausente ou ignorado/);
  assert.equal(recoletasDe(alheio.chamadas).length, 0, 'inventário bem formado com erro de caminho alheio não é falha de transporte');
  let vezImpl = 0;
  const relatoInexistente = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: vezImpl++ === 0 ? ['src/a.js', 'src/fantasma.js'] : ['src/a.js'] }),
    'validar:': (o, c) => ({ ...DEFAULTS['validar:'](o), ...(c.filter(x => x.label.startsWith('validar:')).length === 1 ? { qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['src/fantasma.js'], errors: ['src/fantasma.js: arquivo ausente ou ignorado: src/fantasma.js'] }) } : {}) }),
  } });
  assert.equal(relatoInexistente.resultado.status, 'verde', JSON.stringify(relatoInexistente.resultado.detalhe ?? relatoInexistente.resultado));
  assert.equal(relatoInexistente.resultado.iteracoes, 2);
  assert.ok(correcoesDoPrompt(promptDe(relatoInexistente.chamadas, 'impl:U1', 1)).findings.some(f => f.arquivo === 'src/fantasma.js' && f.natureza === 'procedimento'));
  assert.equal(recoletasDe(relatoInexistente.chamadas).length, 0);
  let vezImpl2 = 0;
  const novoNaoRelatado = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: vezImpl2++ === 0 ? ['src/a.js'] : ['src/a.js', 'src/novo.js'] }),
    'validar:': (o, c) => ({ ...DEFAULTS['validar:'](o), ...(c.filter(x => x.label.startsWith('validar:')).length === 1 ? { qualityInventory: inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['src/novo.js'], errors: [], untrackedHashes: { 'src/novo.js': hashDeApoio('src/novo.js') } }) } : {}) }),
  } });
  assert.equal(novoNaoRelatado.resultado.status, 'verde', JSON.stringify(novoNaoRelatado.resultado.detalhe ?? novoNaoRelatado.resultado));
  assert.equal(novoNaoRelatado.resultado.iteracoes, 2);
  assert.equal(recoletasDe(novoNaoRelatado.chamadas).length, 0);
  let vezAlvo = 0;
  const alvoAusente = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), ...(vezAlvo++ === 0 ? { qualityInventory: SEM_O_ALVO() } : {}) }) } });
  assert.equal(alvoAusente.resultado.status, 'verde', JSON.stringify(alvoAusente.resultado.detalhe ?? alvoAusente.resultado));
  assert.equal(alvoAusente.resultado.iteracoes, 2);
  assert.ok(correcoesDoPrompt(promptDe(alvoAusente.chamadas, 'impl:U1', 1)).findings.some(f => f.origem === 'inventario-quality' && f.natureza === 'funcional' && f.arquivo === 'src/a.js'));
  assert.equal(recoletasDe(alvoAusente.chamadas).length, 0, 'alvo required ausente está em uninspected: o inventário é utilizável');
});

test('304-A8: execucoes incompletas são recolhidas uma vez no operário e o run fecha verde na iteração 1, com uma só implementação', async () => {
  const variantes = [
    ['teste faltando', [], /T1/],
    ['teste repetido', [execucao('T1', true), execucao('T1', true)], /repetid/],
    ['teste desconhecido', [execucao('T9', true)], /T9/],
  ];
  for (const [nome, invalidas, problema] of variantes) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'validar:': o => ({ ...DEFAULTS['validar:'](o), execucoes: invalidas }),
      'recoleta:execucoes:': () => ({ execucoes: [execucao('T1', true)] }),
    } });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.iteracoes, 1, nome);
    const recoleta = chamadaUnica(chamadas, 'recoleta:execucoes:i1');
    assert.match(recoleta.prompt, /não carregou.*vale 0/s);
    assert.equal(recoleta.opts.agentType, 'odin:operario', nome);
    assert.ok(recoleta.prompt.includes('T1') && recoleta.prompt.includes(`node --test --test-name-pattern=C1 ${TESTE}`), `${nome}: o prompt traz a lista de testes com o comando de cada um`);
    assert.match(recoleta.prompt, problema, `${nome}: o prompt traz o problema`);
    assert.deepEqual(Object.keys(recoleta.opts.schema.properties), ['execucoes'], nome);
    assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 1, `${nome}: uma só implementação`);
  }
});

test('304-A9: execucoes que continuam incompletas viram o bloqueante de evidência de hoje, citam a recoleta e a iteração seguinte recolhe de novo', async () => {
  for (const [nome, extra] of [['recoleta que não retorna', {}], ['recoleta também incompleta', { 'recoleta:execucoes:': () => ({ execucoes: [] }) }]]) {
    const { resultado, chamadas } = await rodar({ semResposta: ['recoleta:execucoes:i1', 'recoleta:execucoes:i2', 'recoleta:execucoes:i3'], args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), execucoes: [] }), ...extra } });
    assert.equal(resultado.status, 'escalado', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.historico.length, 3, nome);
    const f = resultado.historico[0].findings.find(x => x.origem === 'portao-tdd' && x.natureza === 'evidencia');
    assert.ok(f, `${nome}: ${JSON.stringify(resultado.historico[0].findings)}`);
    assert.ok(f.cenario.includes('recoleta:execucoes:i1'), `${nome}: o cenário cita a recoleta: ${f.cenario}`);
    assert.ok(resultado.fallbacks.some(x => x.chamada === 'recoleta:execucoes:i1'), `${nome}: fallbacks registra a recoleta`);
    assert.deepEqual(rotulosDe(recoletasDe(chamadas)), ['recoleta:execucoes:i1', 'recoleta:execucoes:i2', 'recoleta:execucoes:i3'], `${nome}: a iteração seguinte recolhe de novo`);
  }
});

test('304-A10: evidência recolhida válida não esconde o problema real: dependência, falha de comando, alvo ausente e reprodução vermelha', async () => {
  const q = contratoComComando();
  // (a) qualityReview recolhido, com dependência nova sem justificativa na primeira resposta.
  const invalida = () => { const r = structuredClone(LEGACY_REVIEW); r.pop(); return r; };
  const a = await rodar({ args: ARGS, overrides: {
    'ponytail:': () => ({ ...DEFAULTS['ponytail:'](), qualityReview: invalida(), dependenciasNovas: [{ nome: 'left-pad', justificativaEncontrada: false, onde: 'package.json' }] }),
    'recoleta:quality-review:': () => ({ qualityReview: structuredClone(LEGACY_REVIEW) }),
  } });
  assert.equal(a.resultado.status, 'escalado', `(a) ${JSON.stringify(a.resultado.detalhe ?? a.resultado)}`);
  assert.equal(a.resultado.historico.length, 3);
  assert.ok(a.resultado.historico.every(h => h.findings.some(f => f.natureza === 'dependencia')), '(a) o bloqueante de dependência continua');
  assert.deepEqual(rotulosDe(recoletasDe(a.chamadas)), ['recoleta:quality-review:i1', 'recoleta:quality-review:i2', 'recoleta:quality-review:i3'], '(a) a iteração 2 recolhe com o label i2');
  // (b) qualityExecutions recolhido com exitCode diferente de 0.
  const b = await rodar({ args: ARGS, overrides: comContrato(q, {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityExecutions: [] }),
    'recoleta:quality-executions:': () => ({ qualityExecutions: execucoesDoContrato(q, 'tests/a.test.js: 1 case failed against src/a.js').map(e => ({ ...e, exitCode: 1 })) }),
  }) });
  assert.equal(b.resultado.status, 'escalado', `(b) ${JSON.stringify(b.resultado.detalhe ?? b.resultado)}`);
  assert.equal(b.resultado.historico[0].validacaoVerde, false);
  assert.ok(b.resultado.historico[0].validacoes.some(f => f.comando === COMANDO_Q), '(b) o exitCode diferente de 0 vira falha de validação');
  // (c) inventário recolhido sem um alvo required.
  let vez = 0;
  const c = await rodar({ args: ARGS, overrides: {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), ...(vez++ === 0 ? { qualityInventory: INVENTARIO_SEM_O_ALVO() } : {}) }),
    'recoleta:quality-inventory:': () => ({ qualityInventory: SEM_O_ALVO() }),
  } });
  assert.equal(c.resultado.status, 'verde', `(c) ${JSON.stringify(c.resultado.detalhe ?? c.resultado)}`);
  assert.equal(c.resultado.iteracoes, 2);
  assert.equal(recoletasDe(c.chamadas).length, 1);
  assert.ok(!c.chamadas.some(x => x.label === 'ponytail:i1'), '(c) sem auditoria enquanto o alvo falta');
  assert.ok(correcoesDoPrompt(promptDe(c.chamadas, 'impl:U1', 1)).findings.some(f => f.origem === 'inventario-quality' && f.natureza === 'funcional' && f.arquivo === 'src/a.js'), '(c) correção de alvo ausente');
  // (d) execucoes recolhidas com reprodução vermelha depois da implementação.
  const d = await rodar({ args: ARGS, overrides: {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), execucoes: [] }),
    'recoleta:execucoes:': () => ({ execucoes: [execucao('T1', false)] }),
  } });
  assert.equal(d.resultado.status, 'escalado', `(d) ${JSON.stringify(d.resultado.detalhe ?? d.resultado)}`);
  assert.ok(d.resultado.historico[0].findings.some(f => f.origem === 'portao-tdd' && f.natureza === 'funcional' && /reprodução vermelho/i.test(f.resumo)), `(d) ${JSON.stringify(d.resultado.historico[0].findings)}`);
});

test('304-A11: evidência válida na primeira resposta não gera recoleta; hash que não confere segue com tdd:hashes e hashes:i<N>', async () => {
  const limpo = await rodar({ args: ARGS });
  assert.equal(limpo.resultado.status, 'verde');
  assert.equal(recoletasDe(limpo.chamadas).length, 0, 'nenhuma chamada recoleta: com evidência válida');
  assert.deepEqual(limpo.resultado.fallbacks, []);
  const base = await rodar({ args: ARGS, overrides: {
    'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { [TESTE]: HASH_C_TROCADO } }),
    'tdd:hashes': () => ({ hashesDosTestes: { [TESTE]: HASH_C } }),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_C } }),
  } });
  assert.equal(base.resultado.status, 'verde', JSON.stringify(base.resultado));
  assert.equal(chamadaUnica(base.chamadas, 'tdd:hashes').opts.agentType, 'odin:operario');
  assert.deepEqual(base.resultado.fallbacks.map(f => f.chamada), ['tdd:hashes']);
  const validacao = await rodar({ args: ARGS, overrides: {
    'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { [TESTE]: HASH_C } }),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_C_TROCADO } }),
    'hashes:': () => ({ hashesDosTestes: { [TESTE]: HASH_C } }),
  } });
  assert.equal(validacao.resultado.status, 'verde', JSON.stringify(validacao.resultado));
  assert.equal(chamadaUnica(validacao.chamadas, 'hashes:i1').opts.agentType, 'odin:operario');
  assert.deepEqual(validacao.resultado.fallbacks.map(f => f.chamada), ['hashes:i1']);
  assert.match(validacao.resultado.fallbacks[0].causa, /erro de transcrição/);
  const segunda = await rodar({ args: ARGS, overrides: {
    'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { [TESTE]: HASH_C } }),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: SHA_C } }),
    'hashes:': () => ({ hashesDosTestes: { [TESTE]: HASH_C_TROCADO } }),
  } });
  assert.equal(segunda.resultado.status, 'erro');
  assert.equal(segunda.resultado.fase, 'Validar');
  assert.match(segunda.resultado.detalhe, /fora do formato/);
  assert.match(segunda.resultado.detalhe, /recoleta: .*erro de transcrição/);
  assert.equal(recoletasDe(segunda.chamadas).length, 0, 'hashes não usa o prefixo recoleta:');
});

test('304-A12: teste ou apoio não rastreado citado num check required e removido depois do portão volta como bloqueante, sem erro nem auditoria', async () => {
  for (const [nome, removido, origem, extra] of [['teste da SPEC', TESTE, 'testes-intactos', {}], ['apoio do portão', APOIO, 'apoio-intacto', comApoio]]) {
    const q = contratoCitando(removido);
    const base = removido === APOIO ? { [TESTE]: HASH_A, [APOIO]: hashDeApoio(APOIO, '1') } : { [TESTE]: HASH_A };
    const visiveis = ['src/a.js', SPEC_PATH, ...(removido === APOIO ? [TESTE] : [])];
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...extra, ...comContrato(q), 'tdd:vermelho': vermelhoComHashes(base),
      'validar:': o => vez++ === 0
        ? { ...DEFAULTS['validar:'](o), hashesDosTestes: hashesLiterais({ ...base, [removido]: 'ausente' }),
            qualityInventory: inventarioLiteral({ files: visiveis.map(linhaInventario), uninspected: [removido], errors: [`${removido}: arquivo ausente ou ignorado: ${removido}`] }) }
        : { ...DEFAULTS['validar:'](o), hashesDosTestes: hashesLiterais(base) },
    } });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.iteracoes, 2, nome);
    for (const proibida of ['ponytail:i1', 'rev:corretude:i1']) assert.ok(!chamadas.some(c => c.label === proibida), `${nome}: ${proibida} não roda na iteração do arquivo removido`);
    assert.ok(!chamadas.some(c => c.label.startsWith('confirmar:')), nome);
    const f = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1)).findings.find(x => x.origem === origem && x.arquivo === removido);
    assert.ok(f, `${nome}: bloqueante ${origem} nomeando ${removido}`);
    assert.match(`${f.resumo} ${f.cenario}`, /restaur/i, `${nome}: manda restaurar o arquivo`);
    assert.ok(chamadas.some(c => c.label === 'ponytail:i2'), `${nome}: com o arquivo de volta a auditoria roda`);
  }
});

test('304-A13: teste rastreado removido ou alterado continua bloqueante sem confirmador, e sentinela no portão bloqueia a fase TDD nomeando o caminho', async () => {
  let vez = 0;
  const removido = await rodar({ args: ARGS, overrides: { 'validar:': o => vez++ === 0
    ? { ...DEFAULTS['validar:'](o), hashesDosTestes: hashesLiterais({ [TESTE]: 'ausente' }),
        qualityInventory: inventarioLiteral({ files: [...['src/a.js', SPEC_PATH].map(linhaInventario), { path: TESTE, lines: 0, bytes: 0, status: 'deleted' }], uninspected: [], errors: [] }) }
    : DEFAULTS['validar:'](o) } });
  assert.equal(removido.resultado.status, 'verde', JSON.stringify(removido.resultado.detalhe ?? removido.resultado));
  assert.equal(removido.resultado.iteracoes, 2);
  assert.ok(correcoesDoPrompt(promptDe(removido.chamadas, 'impl:U1', 1)).findings.some(f => f.origem === 'testes-intactos' && f.arquivo === TESTE));
  assert.ok(!removido.chamadas.some(c => c.label.startsWith('confirmar:')));
  const alterado = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_B } }) } });
  assert.equal(alterado.resultado.status, 'escalado');
  assert.ok(alterado.resultado.historico.every(h => h.findings.some(f => f.origem === 'testes-intactos' && f.arquivo === TESTE)));
  assert.ok(!alterado.chamadas.some(c => c.label.startsWith('confirmar:')));
  const portao = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': vermelhoComHashes({ [TESTE]: 'ausente' }) } });
  assert.equal(portao.resultado.status, 'bloqueado', JSON.stringify(portao.resultado));
  assert.equal(portao.resultado.fase, 'TDD');
  assert.ok(String(portao.resultado.detalhe).includes(TESTE), `o detalhe nomeia o teste: ${portao.resultado.detalhe}`);
  assert.ok(!portao.chamadas.some(c => c.label.startsWith('impl:')));
});

test('304-A14: a fase Spec mede o inventário depois de spec:validar e antes de tdd:portao, e a recusa por filtro bloqueia com ação', async () => {
  const { chamadas } = await rodar({ args: ARGS });
  const rotulos = rotulosDe(chamadas);
  const i = rotulos.indexOf('spec:inventario');
  assert.ok(i > rotulos.indexOf('spec:validar') && i < rotulos.indexOf('tdd:portao'), `ordem: ${rotulos.join(', ')}`);
  const medicao = chamadaUnica(chamadas, 'spec:inventario');
  assert.equal(medicao.opts.agentType, 'odin:mecanico');
  assert.deepEqual([...pathsDoPedidoDeInventario(medicao.prompt)].sort(), [SPEC_PATH, 'src/a.js'], 'os alvos required do contrato e a SPEC');
  assert.deepEqual(Object.keys(medicao.opts.schema.properties), ['qualityInventory']);
  assert.ok(comandoDeInventario(medicao.prompt).includes(SHA_ORIGEM_FIXTURE), 'o inventário usa a origem mesmo sem baseRef explícita');
  const comBase = await rodar({ args: { ...ARGS, baseRef: SHA_BASE } });
  assert.ok(comandoDeInventario(chamadaUnica(comBase.chamadas, 'spec:inventario').prompt).includes(SHA_BASE), 'com baseRef o comando leva a base');
  const comPendencias = await rodar({ args: { ...ARGS, pendenciasPath: 'docs/pendencias.md' } });
  assert.ok(!comandoDeInventario(chamadaUnica(comPendencias.chamadas, 'spec:inventario').prompt).includes('pendencias'), 'o comando da medição cedo não leva o pendenciasPath');
  const filtro = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica(() => refusaGlobal(MSG_FILTRO)) } });
  assert.equal(filtro.resultado.status, 'bloqueado', JSON.stringify(filtro.resultado));
  assert.equal(filtro.resultado.fase, 'Spec');
  assert.ok(String(filtro.resultado.detalhe).includes('src/a.js') && /clean/.test(String(filtro.resultado.detalhe)), `o detalhe leva o arquivo e o tipo de driver: ${filtro.resultado.detalhe}`);
  assert.match(filtro.resultado.acao, /driver/);
  assert.match(filtro.resultado.acao, /run novo/);
  assert.ok(!filtro.chamadas.some(c => c.label === 'tdd:portao'), 'bloqueia antes do portão');
});

test('304-A15: recusa da fase Spec por flag, índice unmerged ou SPEC ausente ou ignorada bloqueia com o diagnóstico literal e sem portão', async () => {
  const casos = [
    ['flag skip-worktree ou assume-unchanged', refusaGlobal(MSG_FLAG), MSG_FLAG, /git update-index/],
    ['índice unmerged', refusaGlobal('índice unmerged: src/a.js'), 'índice unmerged: src/a.js', null],
    ['SPEC ausente ou ignorada', { qualityInventory: { files: [linhaInventario('src/a.js')], uninspected: [SPEC_PATH], errors: [`${SPEC_PATH}: arquivo ausente ou ignorado: ${SPEC_PATH}`] } }, `${SPEC_PATH}: arquivo ausente ou ignorado: ${SPEC_PATH}`, null],
  ];
  for (const [nome, resposta, literal, acao] of casos) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica(() => resposta) } });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'Spec', nome);
    assert.ok(String(resultado.detalhe).includes(literal), `${nome}: o detalhe leva o diagnóstico literal: ${resultado.detalhe}`);
    assert.ok(typeof resultado.acao === 'string' && resultado.acao.trim(), `${nome}: ação não vazia`);
    if (acao) assert.match(resultado.acao, acao, nome);
    assert.ok(!chamadas.some(c => c.label === 'tdd:portao'), `${nome}: bloqueia antes do portão`);
  }
});

test('304-A16: alvo do contrato que ainda não existe e não rastreado alheio na fase Spec não bloqueiam', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica(() => ({ qualityInventory: {
    files: [linhaInventario(SPEC_PATH)], uninspected: ['notas.md', 'src/a.js'], errors: ['src/a.js: arquivo ausente ou ignorado: src/a.js'] } })) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.ok(chamadas.some(c => c.label === 'tdd:portao'));
  assert.equal(recoletasDe(chamadas).length, 0, 'inventário bem formado com alvo futuro não é falha de transporte');
});

for (const cenario of ['preserva o rascunho do dono durante a correção funcional', 'cobra o novo omitido e aceita o relato corrigido', 'cobra edição omitida do rascunho com o mesmo tamanho']) {
  test(`inventário Git na segunda iteração: ${cenario}`, async t => {
    const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-inventario-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
    const executar = (cmd, argv) => {
      const r = spawnSync(cmd, argv, { cwd: root, env, encoding: 'utf8', timeout: 10000 });
      assert.equal(r.status, 0, r.stderr || r.stdout);
      return r.stdout;
    };
    const criar = (path, texto) => {
      mkdirSync(dirname(resolve(root, path)), { recursive: true });
      writeFileSync(resolve(root, path), texto);
    };
    executar('git', ['init', '-q']);
    criar(SPEC_PATH, '# SPEC\n');
    criar('src/a.js', 'export const a = 1;\n');
    executar('git', ['add', '--', SPEC_PATH, 'src/a.js']);
    executar('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base']);
    const criarOmitido = cenario.startsWith('cobra o novo');
    const editarRascunho = cenario.startsWith('cobra edição');
    const rascunho = 'rascunho.txt', conteudo = 'Rascunho particular do dono.\n', novo = 'src/novo.js';
    const alterado = conteudo.replace('dono', 'RUN!');
    criar(rascunho, conteudo);
    const scriptsDir = resolve(HARNESS, '../../scripts');
    const origem = executar('git', ['rev-parse', 'HEAD']).trim();
    const inventario = prompt => {
      const paths = pathsDoPedidoDeInventario(prompt);
      assert.ok(paths, 'o agente recebeu o comando de inventário');
      return inventarioLiteral(JSON.parse(executar(process.execPath, [resolve(scriptsDir, 'inspecionar-git.mjs'), 'quality', ...(prompt.includes(' --recibo') ? ['--recibo', JSON.stringify(paths), origem, '--pedido', / --pedido '([^']+)'/.exec(prompt)[1]] : [JSON.stringify(paths), origem])])));
    };
    let implementacoes = 0;
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, workspaceRoot: root, scriptsDir, origemBase: { step5: origem } }, overrides: {
      'spec:inventario': (_o, _c, p) => ({ qualityInventory: inventario(p) }),
      'tdd:portao': () => { criar(TESTE, '// caso da SPEC\n'); return DEFAULTS['tdd:portao'](); },
      'tdd:inventario': (_o, _c, p) => ({ qualityInventory: inventario(p) }),
      'impl:': () => {
        implementacoes++;
        if (criarOmitido && implementacoes === 1) criar(novo, 'export const novo = 2;\n');
        if (editarRascunho && implementacoes === 1) criar(rascunho, alterado);
        const arquivosTocados = ['src/a.js'];
        if (implementacoes === 2 && criarOmitido) arquivosTocados.push(novo);
        if (implementacoes === 2 && editarRascunho) arquivosTocados.push(rascunho);
        return { ...DEFAULTS['impl:'](), arquivosTocados };
      },
      'validar:': (o, _c, p) => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventario(p),
        ...(!criarOmitido && !editarRascunho && o.label === 'validar:i1' ? { verde: false, falhas: [FALHA_FUNCIONAL] } : {}) }),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify({ motivo: resultado.motivo, detalhe: resultado.detalhe, iteracao: resultado.iteracao }));
    assert.equal(resultado.iteracoes, 2);
    for (const fase of ['spec:ids', 'spec:validar', 'spec:inventario', 'tdd:portao', 'tdd:vermelho', 'tdd:inventario', 'validar:i1', 'validar:i2']) chamadaUnica(chamadas, fase);
    const pedido = promptDe(chamadas, 'impl:U1', 1);
    const correcao = correcoesDoPrompt(pedido);
    if (editarRascunho) {
      assert.ok(correcao.findings.some(f => f.arquivo === rascunho && /alterado/i.test(f.resumo)));
      assert.ok(pathsDoPedidoDeInventario(promptDe(chamadas, 'validar:i2')).includes(rascunho));
      assert.ok(comandoDiff(promptDe(chamadas, 'ponytail:i2')).includes(rascunho), 'após a declaração, o auditor recebe o arquivo');
    } else assert.ok(!pedido.includes(rascunho), 'o pedido de correção não atribui o rascunho ao operário');
    if (criarOmitido) {
      assert.ok(correcao.findings.some(f => f.arquivo === novo && /Arquivo novo não relatado/.test(f.resumo)));
      assert.ok(pathsDoPedidoDeInventario(promptDe(chamadas, 'validar:i2')).includes(novo), 'o segundo relato põe o novo arquivo no inventário');
    } else if (!editarRascunho) assert.ok(correcao.validacoes.some(f => f.evidencia === FALHA_FUNCIONAL.evidencia));
    assert.equal(readFileSync(resolve(root, rascunho), 'utf8'), editarRascunho ? alterado : conteudo);
    assert.equal(executar('git', ['ls-files', '--others', '--exclude-standard', '--', rascunho]).trim(), rascunho);
  });
}

test('extra reapresentado com inventário legado conserva a incerteza; falta do hash atual tem uma recoleta', async () => {
  const path = 'rascunho.txt';
  const extra = semHash => ({ uninspected: [path], ...(semHash ? {} : { untrackedHashes: { [path]: hashDeApoio(path) } }) });
  for (const legado of [true, false]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'spec:inventario': medicaoSintetica((_o, _c, p) => ({ qualityInventory: { ...inventarioDoPedido(p), ...extra(legado) } })),
      'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: { ...LEGACY_INVENTORY, ...extra(!legado) } }),
      'recoleta:quality-inventory:': () => ({ qualityInventory: { ...LEGACY_INVENTORY, ...extra(false) } }),
    } });
    if (legado) {
      assert.equal(resultado.status, 'bloqueado');
      assert.equal(resultado.motivo, 'evidencia-invalida');
      assert.equal(resultado.campo, 'qualityInventory');
      assert.ok(resultado.detalhe.includes(path));
      assert.match(resultado.acao, /Preserve a worktree/);
      assert.equal(recoletasDe(chamadas).length, 0, 'medir depois não reconstitui os bytes históricos');
    } else {
      assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
      const recoleta = chamadaUnica(chamadas, 'recoleta:quality-inventory:i1');
      assert.ok(recoleta.prompt.includes(path));
      assert.equal(resultado.iteracoes, 1);
    }
  }
});

test('304-A17: inventário incompleto para na Spec e só o stdout original retransmitido pelo executor abre TDD', async () => {
  const inutil = medicaoSintetica(() => ({ qualityInventory: { files: [linhaInventario('src/a.js')], uninspected: [], errors: [] } }));
  const parada = await rodar({ args: ARGS, overrides: { 'spec:inventario': inutil } });
  assert.equal(parada.resultado.causa, 'historico-inacessivel');
  assert.ok(!parada.chamadas.some(c => c.label.startsWith('recoleta:') || c.label === 'tdd:portao'));
  const prompt = chamadaUnica(parada.chamadas, 'spec:inventario').prompt;
  const qualityInventory = DEFAULTS['spec:inventario'](null, null, prompt).qualityInventory;
  const rec = { idEvidencia: ID_EVIDENCIA, origem: 'evento controlado deste pedido', causa: 'stdout-original', qualityInventory };
  const valida = await rodar({ args: { ...ARGS, recuperacaoInventarioSpec: rec }, overrides: { 'spec:inventario': inutil } });
  assert.equal(valida.resultado.status, 'verde');
  const semRetorno = await rodar({ args: ARGS, overrides: { 'spec:inventario': () => null } });
  assert.equal(semRetorno.resultado.causa, 'historico-inacessivel');
  assert.equal(semRetorno.resultado.status, 'bloqueado');
  assert.equal(semRetorno.resultado.fase, 'Spec');
  assert.ok(!semRetorno.chamadas.some(c => c.label === 'tdd:portao'), 'sem a medição não há TDD');
});

test('304-A18: arquivo acima de 400 linhas sem decisão nem medida na base bloqueia a fase Spec nomeando cada arquivo e sua contagem', async () => {
  const casos = [
    ['alvo do contrato', { 'src/a.js': 450 }, []],
    ['alvo e um arquivo alterado contra a base', { 'src/a.js': 450, 'src/legado.js': 500 }, ['src/legado.js']],
  ];
  for (const [nome, linhas, extras] of casos) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica((o, _c, prompt) => ({ qualityInventory: inventarioComLinhas(prompt, linhas, extras) })) } });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'Spec', nome);
    for (const [path, n] of Object.entries(linhas)) assert.ok(String(resultado.detalhe).includes(path) && String(resultado.detalhe).includes(String(n)), `${nome}: o detalhe nomeia ${path} com ${n}: ${resultado.detalhe}`);
    assert.match(resultado.acao, /decomposi/i, nome);
    assert.match(resultado.acao, /SPEC/, nome);
    assert.ok(!chamadas.some(c => c.label === 'tdd:portao'), nome);
  }
});

test('304-A19: depois do portão o harness mede testes e apoio com tdd:inventario, antes de qualquer implementação, e bloqueia acima de 400 linhas sem decisão', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...comApoio, 'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: { [TESTE]: HASH_C_TROCADO, [APOIO]: hashDeApoio(APOIO, 'e') } }),
    'tdd:hashes': () => ({ hashesDosTestes: hashesLiterais({ [TESTE]: HASH_C, [APOIO]: hashDeApoio(APOIO, 'e') }) }), 'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: hashesLiterais({ [TESTE]: HASH_C, [APOIO]: hashDeApoio(APOIO, 'e') }) }) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  const rotulos = rotulosDe(chamadas);
  assert.ok(rotulos.indexOf('tdd:inventario') > rotulos.indexOf('tdd:vermelho') && rotulos.indexOf('tdd:inventario') > rotulos.indexOf('tdd:hashes') && rotulos.indexOf('tdd:inventario') < rotulos.indexOf('impl:U1'), `ordem: ${rotulos.join(', ')}`);
  assert.deepEqual([...pathsDoPedidoDeInventario(chamadaUnica(chamadas, 'tdd:inventario').prompt)].sort(), [APOIO, TESTE].sort(), 'testes e apoio no comando');
  for (const [nome, grande] of [['teste', TESTE], ['apoio', APOIO]]) {
    const bloqueio = await rodar({ args: ARGS, overrides: { ...comApoio, 'tdd:inventario': (o, _c, prompt) => ({ qualityInventory: inventarioComLinhas(prompt, { [grande]: 401 }) }) } });
    assert.equal(bloqueio.resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(bloqueio.resultado)}`);
    assert.equal(bloqueio.resultado.fase, 'TDD', nome);
    assert.ok(String(bloqueio.resultado.detalhe).includes(grande) && String(bloqueio.resultado.detalhe).includes('401'), `${nome}: ${bloqueio.resultado.detalhe}`);
    assert.ok(bloqueio.resultado.tdd && Array.isArray(bloqueio.resultado.tdd.paths), `${nome}: o bloqueio traz o relatório tdd`);
    assert.ok(!bloqueio.chamadas.some(c => c.label.startsWith('impl:')), `${nome}: antes de qualquer implementação`);
  }
  const semTeste = await rodar({ args: ARGS, overrides: {
    'spec:ids': () => ({ ok: true, ids: ['C1'], erros: [], verificacoesComplementares: { C1: 'revisar a tela' }, tipos: { C1: 'reproducao' } }),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [] }),
    'validar:': () => ({ verde: true, falhas: [], hashesDosTestes: {}, impressaoWorktree: IMP_D }),
  } });
  assert.ok(!semTeste.chamadas.some(c => c.label === 'tdd:inventario'), 'SPEC sem teste executável não gera a chamada');
});

test('304-A20: recusa de tdd:inventario por flag, teste ignorado ou não regular bloqueia a fase TDD; inventário não utilizável dispara uma recoleta', async () => {
  const casos = [
    ['flag no teste', refusaGlobal(`flag Git skip-worktree ou assume-unchanged no índice: ${TESTE}`), `flag Git skip-worktree ou assume-unchanged no índice: ${TESTE}`],
    ['teste ignorado pelo git', { qualityInventory: { files: [], uninspected: [TESTE], errors: [`${TESTE}: arquivo ausente ou ignorado: ${TESTE}`] } }, `${TESTE}: arquivo ausente ou ignorado: ${TESTE}`],
    ['teste não regular', { qualityInventory: { files: [], uninspected: [TESTE], errors: [`${TESTE}: arquivo não regular: ${TESTE}`] } }, `${TESTE}: arquivo não regular: ${TESTE}`],
  ];
  for (const [nome, resposta, literal] of casos) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:inventario': () => resposta } });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'TDD', nome);
    assert.ok(String(resultado.detalhe).includes(literal), `${nome}: o detalhe leva o diagnóstico do script: ${resultado.detalhe}`);
    assert.ok(!chamadas.some(c => c.label.startsWith('impl:')), `${nome}: antes de qualquer implementação`);
  }
  const inutil = () => ({ qualityInventory: { files: [], uninspected: [], errors: [] } });
  const recolhido = await rodar({ args: ARGS, overrides: { 'tdd:inventario': inutil, 'recoleta:quality-inventory:': () => ({ qualityInventory: INVENTARIO_COM(TESTE) }) } });
  assert.equal(recolhido.resultado.status, 'verde', JSON.stringify(recolhido.resultado.detalhe ?? recolhido.resultado));
  const recoleta = chamadaUnica(recolhido.chamadas, 'recoleta:quality-inventory:tdd');
  assert.equal(recoleta.opts.agentType, 'odin:operario');
  assert.ok(comandoDeInventario(recoleta.prompt) && comandoDeInventario(recoleta.prompt) === comandoDeInventario(promptDe(recolhido.chamadas, 'tdd:inventario')));
});

test('304-A21: arquivo de produção acima de 400 linhas na validação vira correção de natureza qualidade, e um lockfile persistente bloqueia na segunda medição', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'validar:': (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), ...(vez++ === 0 ? { qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, { 'src/a.js': 450 })) } : {}) }) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.iteracoes, 2);
  assert.ok(chamadas.some(c => c.label === 'ponytail:i1'), 'a auditoria roda na iteração da correção');
  const f = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1)).findings.find(x => x.origem === 'inventario-quality' && x.natureza === 'qualidade');
  assert.ok(f, 'o operário recebe a correção automática');
  assert.ok(JSON.stringify(f).includes('src/a.js') && JSON.stringify(f).includes('450'), `a correção cita o arquivo e a contagem: ${JSON.stringify(f)}`);
  const lock = 'package-lock.json';
  const persistente = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: ['src/a.js', lock] }),
    'validar:': (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, { [lock]: 5210 })) }),
  } });
  assert.equal(persistente.resultado.status, 'bloqueado', JSON.stringify(persistente.resultado));
  assert.equal(persistente.resultado.fase, 'Validar');
  assert.equal(persistente.resultado.motivo, 'decomposicao-pendente');
  assert.match(persistente.resultado.detalhe, /package-lock\.json.*5210/);
  assert.match(persistente.resultado.acao, /decomposition na SPEC.*run novo/);
  assert.equal(persistente.chamadas.filter(c => c.label.startsWith('impl:')).length, 2);
  assert.ok(!persistente.chamadas.some(c => c.label === 'ponytail:i2'));
  const correcao = correcoesDoPrompt(promptDe(persistente.chamadas, 'impl:U1', 1)).findings.find(x => x.arquivo === lock);
  assert.match(correcao.cenario, /saída gerada.*preserve o arquivo/);
});

test('304-A22: teste ou apoio intactos acima de 400 linhas bloqueiam a fase Validar; teste alterado segue só como testes-intactos', async () => {
  for (const [nome, grande, extra] of [['teste', TESTE, {}], ['apoio', APOIO, comApoio]]) {
    const { resultado } = await rodar({ args: ARGS, overrides: { ...extra, 'validar:': (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, { [grande]: 401 })) }) } });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.fase, 'Validar', nome);
    assert.ok(String(resultado.detalhe).includes(grande) && String(resultado.detalhe).includes('401'), `${nome}: o detalhe nomeia o arquivo: ${resultado.detalhe}`);
    assert.match(resultado.acao, /dono/, nome);
    assert.match(resultado.acao, /run novo/, nome);
  }
  const alterado = await rodar({ args: ARGS, overrides: { 'validar:': (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: { [TESTE]: HASH_B }, qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, { [TESTE]: 401 })) }) } });
  assert.equal(alterado.resultado.status, 'escalado', JSON.stringify(alterado.resultado.detalhe ?? alterado.resultado));
  assert.ok(alterado.resultado.historico.every(h => h.findings.length === 1 && h.findings[0].origem === 'testes-intactos'), 'só o bloqueante de teste alterado');
});

test('304-A23: arquivo acima de 400 linhas com decisão em decomposition não bloqueia na fase Spec, depois do portão nem na validação', async () => {
  const q = structuredClone(LEGACY_QUALITY);
  q.decomposition = [SPEC_PATH, 'src/a.js', TESTE].map(path => ({ path, trigger: 'Arquivo coeso acima de 400 linhas medido.', decision: 'Manter junto: a fronteira é coesa e dividir só espalharia o contrato.', verification: 'A revisão independente confere cada caso contra o contrato público.' }));
  const grande = { [SPEC_PATH]: 450, 'src/a.js': 450, [TESTE]: 450 };
  const medir = (o, _c, prompt) => ({ qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, grande)) });
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), quality: structuredClone(q) }),
    'spec:inventario': medicaoSintetica(medir), 'tdd:inventario': medir,
    'validar:': (o, c, prompt) => ({ ...DEFAULTS['validar:'](o), ...medir(o, c, prompt) }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.iteracoes, 1);
});

// Correções pós-revisão da 3.0.4, modo Solo.
// Prefixo `304-F`: não são critérios da SPEC, são defeitos que a revisão confirmou no que a entrega criou.
test('304-F1: a ação da recusa por filtro manda desligar os dois drivers (clean e process) e diz como achar o nome do filtro', async () => {
  for (const mensagem of [MSG_FILTRO, 'filtro Git process ativo em src/a.js: inspeção recusada sem executar conversores']) {
    const { resultado } = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica(() => refusaGlobal(mensagem)) } });
    assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
    assert.match(resultado.acao, /filter\.<nome>\.clean/, `${mensagem}: ${resultado.acao}`);
    assert.match(resultado.acao, /filter\.<nome>\.process/, `${mensagem}: ${resultado.acao}`);
    assert.ok(resultado.acao.includes("git check-attr filter -- 'src/a.js'"), `${mensagem}: a ação diz como achar o nome do filtro do arquivo: ${resultado.acao}`);
  }
});

test('304-F2: a ação da recusa por flag preserva caminho com dois-pontos ou ponto e vírgula e tira o sufixo do diagnóstico', async () => {
  for (const [caminho, sufixo] of [['src/a:b.js', ': bytes alterados'], ['src/a;b.js', ''], ['src/c.js', ': ausência dentro das regras sparse']]) {
    const { resultado } = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica(() => refusaGlobal(`flag Git skip-worktree ou assume-unchanged no índice: ${caminho}${sufixo}`)) } });
    assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
    assert.ok(resultado.acao.includes(`git update-index --no-skip-worktree -- '${caminho}'`), `${caminho}: ${resultado.acao}`);
  }
});

test('304-F3: na fase Spec, inventário só com erros por caminho pedido (sem o caminho em uninspected) não passa como recusa global e para sem repetir a leitura', async () => {
  const transcricao = { qualityInventory: { files: [], uninspected: [], errors: [`src/a.js: arquivo ausente ou ignorado: src/a.js`, `${SPEC_PATH}: arquivo ausente ou ignorado: ${SPEC_PATH}`] } };
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'spec:inventario': medicaoSintetica(() => transcricao),
    'recoleta:quality-inventory:': (o, c, prompt) => ({ qualityInventory: inventarioComLinhas(prompt) }),
  } });
  assert.equal(resultado.causa, 'historico-inacessivel');
  assert.ok(!chamadas.some(c => c.label.startsWith('recoleta:') || c.label === 'tdd:portao'));
  const filtro = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica(() => refusaGlobal(MSG_FILTRO)) } });
  assert.equal(recoletasDe(filtro.chamadas).length, 0, 'a recusa global literal do script continua sem recoleta');
});

test('304-F4: duas recoletas na mesma validação registram em fallbacks o tier da chamada original, não a recoleta anterior', async () => {
  const q = contratoComComando();
  const { resultado } = await rodar({ args: ARGS, overrides: comContrato(q, {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityExecutions: [], qualityInventory: INVENTARIO_SEM_O_ALVO() }),
    'recoleta:quality-executions:': () => ({ qualityExecutions: execucoesDoContrato(q) }),
    'recoleta:quality-inventory:': () => ({ qualityInventory: INVENTARIO_COM(...INVENTARIO_OK) }),
  }) });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  const recoletas = resultado.fallbacks.filter(f => String(f.chamada).startsWith('recoleta:'));
  assert.equal(recoletas.length, 2, JSON.stringify(resultado.fallbacks));
  assert.equal(recoletas[0].de, recoletas[1].de, `as duas recoletas vêm da mesma chamada original: ${JSON.stringify(recoletas)}`);
  assert.ok(!/recoleta/.test(String(recoletas[1].de)), `de cita a recoleta anterior: ${recoletas[1].de}`);
});

test('304-F5: alvo do contrato ausente e arquivo de produção acima de 400 linhas na mesma validação levam as duas correções ao operário', async () => {
  const q = contratoCitando('src/b.js');
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: comContrato(q, {
    'validar:': (o, _c, prompt) => {
      const base = { ...DEFAULTS['validar:'](o) };
      if (vez++ > 0) return base;
      const inv = inventarioComLinhas(prompt, { 'src/b.js': 450 });
      return { ...base, qualityInventory: inventarioLiteral({ files: inv.files.filter(f => f.path !== 'src/a.js'), uninspected: ['src/a.js'], errors: ['src/a.js: arquivo ausente ou ignorado: src/a.js'] }) };
    },
  }) });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  const findings = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1)).findings;
  assert.ok(findings.some(f => f.origem === 'inventario-quality' && f.natureza === 'funcional' && JSON.stringify(f).includes('src/a.js')), `alvo ausente: ${JSON.stringify(findings)}`);
  assert.ok(findings.some(f => f.origem === 'inventario-quality' && f.natureza === 'qualidade' && JSON.stringify(f).includes('src/b.js')), `tamanho: ${JSON.stringify(findings)}`);
});

// 3.1.1: O mecânico pôs uma nota em qualityInventory.uninspected, onde o script só
// emite caminhos. O inventário passava como utilizável e caía no `erro` genérico, sem recoleta.
const NOTA_EM_UNINSPECTED = 'Checks required de revisão sem command (Q-NAMES, Q-COMMENTS, Q-BOUNDARIES, Q-COHESION, Q-ERRORS, Q-PROJECT): não há comando mecânico; dependem de revisão humana/auditor e não foram executados aqui.';
const INVENTARIO_COM_NOTA = () => inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: [NOTA_EM_UNINSPECTED], errors: [] });
test('311-R1: texto livre em qualityInventory.uninspected dispara a recoleta única, com a entrada no prompt, e o run fecha verde', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: INVENTARIO_COM_NOTA() }),
    'recoleta:quality-inventory:': () => ({ qualityInventory: INVENTARIO_COM(...INVENTARIO_OK) }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.iteracoes, 1);
  const recoleta = chamadaUnica(chamadas, 'recoleta:quality-inventory:i1');
  assert.equal(recoleta.opts.agentType, 'odin:operario');
  assert.ok(semOComando(recoleta.prompt).includes('Q-NAMES, Q-COMMENTS'), 'o prompt da recoleta mostra a entrada que não é caminho');
  assert.match(semOComando(recoleta.prompt), /uninspected/);
});

test('311-R2: texto livre em uninspected também na recoleta é erro nomeado (campo, chamada, recoleta e ação), nunca o genérico', async () => {
  const casos = [
    ['recoleta também com texto livre', { 'recoleta:quality-inventory:': () => ({ qualityInventory: INVENTARIO_COM_NOTA() }) }, /recoleta: /],
    ['recoleta que não retorna', {}, /a recoleta não retornou/],
  ];
  for (const [nome, extra, padrao] of casos) {
    const { resultado, chamadas } = await rodar({ semResposta: ['recoleta:quality-inventory:i1'], args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: INVENTARIO_COM_NOTA() }), ...extra } });
    assertSegundaFalha(resultado, chamadas, { fase: 'Validar', campo: 'qualityInventory', chamada: 'validar:i1', recoleta: 'recoleta:quality-inventory:i1', lista: true }, nome);
    assert.match(resultado.detalhe.join(' | '), padrao, nome);
    assert.match(resultado.detalhe.join(' | '), /uninspected/, `${nome}: o detalhe nomeia a lista`);
    assert.doesNotMatch(resultado.acao, /^Completar evidência de qualidade/, nome);
  }
});

test('311-R3: nota em errors sem caminho correspondente em uninspected, ou entrada não textual em uninspected, dispara a recoleta e o run fecha verde', async () => {
  const variantes = [
    ['nota sem dois-pontos', () => inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: ['Checks de revisão foram delegados ao auditor'], errors: [] }), 'Checks de revisão foram delegados ao auditor'],
    ['nota em errors', () => inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: [], errors: ['Checks de revisão não executados: dependem do auditor'] }), 'Checks de revisão não executados'],
    ['erro de caminho que não está em uninspected', () => inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: [], errors: ['outro/x.js: arquivo ausente ou ignorado: outro/x.js'] }), 'outro/x.js'],
    ['entrada não textual em uninspected', () => inventarioLiteral({ files: INVENTARIO_OK.map(linhaInventario), uninspected: [{ nota: 'Q-NAMES' }], errors: [] }), 'Q-NAMES'],
  ];
  for (const [nome, invalido, trecho] of variantes) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: invalido() }),
      'recoleta:quality-inventory:': () => ({ qualityInventory: INVENTARIO_COM(...INVENTARIO_OK) }),
    } });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.iteracoes, 1, nome);
    const recoleta = chamadaUnica(chamadas, 'recoleta:quality-inventory:i1');
    assert.ok(semOComando(recoleta.prompt).includes(trecho), `${nome}: o prompt mostra a entrada recusada`);
  }
});

test('311-R4: uma nota livre no inventário inicial fica no diagnóstico; só o executor pode recuperar o stdout', async () => {
  const inv = medicaoSintetica(() => ({ qualityInventory: { files: ['src/a.js', SPEC_PATH].map(linhaInventario), uninspected: [NOTA_EM_UNINSPECTED], errors: [] } }));
  const r = await rodar({ args: ARGS, overrides: { 'spec:inventario': inv } });
  assert.equal(r.resultado.causa, 'historico-inacessivel');
  assert.match(r.resultado.detalhe, /Q-NAMES, Q-COMMENTS/);
  assert.ok(!r.chamadas.some(c => c.label.startsWith('recoleta:') || c.label === 'tdd:portao'));
});

test('311-R5: o pedido da Validar e as docs mandam copiar o inventário como o script emite, sem reconciliar, e deixam os checks review fora', async () => {
  const { chamadas } = await rodar({ args: ARGS });
  const pedido = promptDe(chamadas, 'validar:i1');
  assert.doesNotMatch(pedido, /reconcili/i, 'o pedido não manda reconciliar');
  assert.match(pedido, /uninspected e errors como o script os emite/);
  assert.match(pedido, /checks `review` são do auditor e não entram em qualityInventory nem em qualityExecutions/i);
  const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  for (const doc of ['plugins/odin/skills/dev-loop/references/quality-contract.md', 'codex/plugins/odin/skills/dev-loop/references/validacao-e-revisao-no-bridge.md']) {
    const texto = readFileSync(resolve(raiz, doc), 'utf8');
    assert.doesNotMatch(texto, /Reconcilie `uninspected`/, doc);
    assert.match(texto, /checks `review` são do auditor e não entram em `qualityInventory` nem em `qualityExecutions`/i, doc);
  }
});

test('argumentos de validação e data inválidos terminam antes do primeiro agente', async () => {
  for (const valores of [{ validacoes: 'npm test' }, { validacoes: null }, { validacoes: [''] }, { validacoes: [2] }, { hoje: undefined }, { hoje: 'ontem' }, { hoje: '2026-11-31' }]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, ...valores } });
    assert.equal(resultado.fase, 'Args');
    assert.equal(resultado.status, 'erro');
    assert.equal(chamadas.length, 0);
  }
  for (const validacoes of [undefined, []]) {
    const { resultado } = await rodar({ args: { ...ARGS, validacoes } });
    assert.equal(resultado.status, 'verde');
    assert.deepEqual(resultado.validacaoFinal.comandos, ['npm test']);
  }
});

test('falhas operacionais da unidade, consulta e validação indicam a chamada interrompida', async () => {
  for (const [chamada, overrides] of [
    ['impl:U1', { 'impl:': () => null }],
    ['consulta:U1', { 'impl:': () => ({ status: 'bloqueada', escada: [], consulta: { decisaoNecessaria: 'contrato' } }), 'consulta:': () => null }],
    ['validar:i1', { 'validar:': () => null }],
  ]) {
    const { resultado } = await rodar({ args: ARGS, overrides });
    assert.equal(resultado.status, 'erro', chamada);
    assert.equal(resultado.chamada || resultado.detalhe[0].chamada, chamada);
    assert.match(resultado.acao, /conferir.*retomar/);
    for (const bloco of ['modelos', 'fallbacks', 'tdd', 'consultas', 'ponytail']) assert.ok(resultado[bloco], bloco);
  }
});

test('vermelho sem causa pede uma evidência e encerra na primeira iteração sem correção vazia', async () => {
  const overrides = {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [] }),
    'recoleta:falhas:': () => ({ falhas: [{ comando: '', resumo: '' }] }),
  };
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'maximo' }, overrides });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.iteracao, 1);
  assert.equal(resultado.campo, 'falhas');
  assert.equal(resultado.chamada, 'validar:i1');
  assert.match(resultado.detalhe, /comando e causa/);
  assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, 1);
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 1);
});

test('causa recolhida chega ao operário e vermelho já medido dispensa a recoleta de falhas', async () => {
  for (const medida of [false, true]) {
    const overrides = {
      'validar:': o => {
        const val = DEFAULTS['validar:'](o);
        if (o.label !== 'validar:i1') return val;
        return { ...val, verde: false, execucoes: medida ? idsDoSchema(o).map(id => execucao(id, false)) : val.execucoes };
      },
      'recoleta:falhas:': () => ({ falhas: [{ comando: 'npm test', resumo: 'o parser perdeu o último item', natureza: 'funcional', evidencia: 'AssertionError: esperado 2, recebido 1' }] }),
    };
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides });
    assert.equal(resultado.status, 'verde');
    assert.equal(resultado.iteracoes, 2);
    assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, medida ? 0 : 1);
    const segunda = chamadas.filter(c => c.label.startsWith('impl:'))[1];
    assert.match(segunda.prompt, medida ? /portao-tdd/ : /perdeu o último item/);
  }
});

test('a recoleta de falha exige saída observada de um comando aprovado', async () => {
  for (const falha of [
    { comando: 'outro comando', resumo: 'falhou', evidencia: 'erro de execução' },
    { comando: 'npm test', resumo: 'falhou' },
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false }),
      'recoleta:falhas:': () => ({ falhas: [falha] }),
    } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.campo, 'falhas');
    assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 1);
  }
});

test('um relato de falhas só determina o desfecho depois de conferir todos os comandos e suas evidências', async () => {
  const falhaReal = { comando: 'npm test', resumo: 'falhou o teste do parser', natureza: 'funcional', evidencia: 'AssertionError: recebido 1 em vez de 2' };
  const falhasInvalidas = [
    [{ ...EPERM, comando: 'comando-fora-do-plano' }],
    [{ comando: 'npm test', resumo: 'falhou', natureza: 'ambiente' }],
    [falhaReal, { ...EPERM, comando: 'comando-fora-do-plano' }],
  ];
  for (const verde of [false, true]) {
    for (const falhas of falhasInvalidas) {
      const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
        // Saída 0 medida: só o relato diz que falhou. Saída diferente de 0 já é falha medida e segue para correção (297).
        'validar:': o => ({ ...DEFAULTS['validar:'](o), verde, falhas, validacoesExecutadas: provas(['npm test', 0, 'ok']) }),
        'recoleta:falhas:': () => ({ falhas }),
      } });
      assert.equal(resultado.campo, 'falhas', JSON.stringify({ verde, falhas, status: resultado.status, motivo: resultado.motivo }));
      assert.equal(resultado.iteracao, 1);
      assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, 1);
      assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 1);
    }
  }
});

test('a saída observada chega à correção quando o diagnóstico de ambiente é incerto', async () => {
  for (const [evidencia, ambienteComprovado, resumo = 'o comando terminou com erro'] of [
    [FALHA_FUNCIONAL.evidencia, false],
    [ASSERCAO_SOBRE_PERMISSAO, false],
    ["Expected: 'EACCES'\nReceived: undefined", false],
    ['parser retornou 1 em vez de 2', false, 'suspeita de EACCES'],
    ['EACCES: permission denied, mkdir cache', true],
    ["ENOENT: no such file or directory, open 'src/parser.js'", false],
    ['spawn node ENOENT', true],
    ['getaddrinfo EAI_AGAIN registry.example', true],
    ['EMFILE: too many open files', true],
  ]) {
    const falha = { comando: 'npm test', resumo, natureza: 'ambiente', evidencia };
    for (const recolher of [false, true]) {
      const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
        'validar:': o => o.label === 'validar:i1'
          ? { ...DEFAULTS['validar:'](o), verde: false, falhas: recolher ? [] : [falha] }
          : DEFAULTS['validar:'](o),
        'recoleta:falhas:': () => ({ falhas: [falha] }),
      } });
      assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, recolher ? 1 : 0, evidencia);
      if (ambienteComprovado) {
        assert.equal(resultado.motivo, 'ambiente', evidencia);
        assert.deepEqual(resultado.detalhe, [falha]);
      } else {
        assert.equal(resultado.status, 'verde', evidencia);
        const correcao = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1));
        assert.deepEqual(correcao.validacoes, [{ ...falha, natureza: 'indeterminada' }]);
      }
    }
  }
});

test('a SPEC com zero casos conserva as duas saídas ao decidir entre correção e ambiente', async t => {
  const arquivo = 'test_cache.py';
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const argv = ['-B', '-m', 'unittest', arquivo];
  const comando = [`"${python}"`, ...argv].join(' ');
  const hashesDosTestes = { [arquivo]: hashDeApoio(arquivo, 'a') };
  const recusaDoCache = 'EACCES: permission denied ao abrir o cache';
  const cenarios = [
    ['SyntaxError: missing ) after argument list', false],
    [`SyntaxError: invalid token: ${recusaDoCache}`, false],
    ['ENOSPC: no space left on device', false],
    ['EACCES: permission denied ao abrir outro arquivo', false],
    [`runner: ${recusaDoCache}`, true],
    ['EACCES\ncache/a', false, 'EACCES\ncache/b'],
    ['cache/a: EACCES', false, 'cache/b: EACCES'],
    ['EACCES\ncache/a', true, 'EACCES\r\ncache/a'],
  ];
  if (process.platform === 'win32' || process.getuid() === 0) {
    t.diagnostic('Permissões POSIX de usuário comum indisponíveis para o replay com cache real.');
  } else {
    const dir = mkdtempSync(resolve(tmpdir(), 'odin-falha-cache-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const cache = resolve(dir, 'cache');
    writeFileSync(cache, '');
    writeFileSync(resolve(dir, 'modulo.py'), 'valor = (\n');
    writeFileSync(resolve(dir, arquivo), [
      'import unittest', 'from pathlib import Path', '', 'def setUpModule():',
      '    Path("cache").read_bytes()', '    import modulo', '',
      'class Caso(unittest.TestCase):', '    def test_caso(self): pass',
    ].join('\n'));
    const medir = erro => {
      const r = spawnSync(python, argv, { cwd: dir, encoding: 'utf8', timeout: 10000 });
      assert.ok(Number.isInteger(r.status) && r.status !== 0, r.error?.message || r.stderr);
      assert.match(r.stderr, /Ran 0 tests\b/);
      const linha = r.stderr.match(erro);
      assert.ok(linha, r.stderr);
      return linha[0];
    };
    const sintaxe = medir(/^SyntaxError: .+$/m);
    chmodSync(cache, 0);
    const permissao = /^PermissionError: \[Errno 13\] .+: 'cache'$/m;
    cenarios.unshift([sintaxe, false, medir(permissao)], [medir(permissao), true, medir(permissao)]);
    chmodSync(cache, 0o600);
  }
  for (const [resumo, mesmaRecusa, evidencia = recusaDoCache] of cenarios) {
    const medido = prompt => prompt.match(/- T1 \([^\n)]+\): `([^`\n]+)`/)[1];
    const falha = { resumo: 'o cache recusou escrita', natureza: 'ambiente', evidencia };
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', arquivo), comando }] }),
      'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes }),
      'validar:': (o, _c, p) => o.label === 'validar:i1'
        ? { ...DEFAULTS['validar:'](o), hashesDosTestes, verde: false, execucoes: [{ ...execucao('T1', false, 'infra', 0), resumo }], falhas: [{ ...falha, comando: medido(p) }] }
        : { ...DEFAULTS['validar:'](o), hashesDosTestes },
    } });
    assert.ok(promptDe(chamadas, 'validar:i1').includes(comando));
    for (const label of ['spec:ids', 'spec:validar', 'spec:inventario', 'tdd:portao', 'tdd:vermelho', 'tdd:inventario']) {
      assert.equal(chamadas.filter(c => c.label === label).length, 1, label);
    }
    if (mesmaRecusa) {
      assert.equal(resultado.motivo, 'ambiente');
      assert.equal(resultado.detalhe[0].evidencia, evidencia);
      assert.deepEqual(resultado.detalhe[0].execucaoDaSpec, { teste: 'T1', casos: 0, resumo });
      assert.match(resultado.acao, /corrigir o ambiente.*cache/);
      assert.match(resultado.acao, /implementação já está na worktree/);
      assert.equal(chamadas.filter(c => c.label === 'impl:U1').length, 1);
    } else {
      assert.equal(resultado.status, 'verde', JSON.stringify({ resumo, recebido: resultado.motivo }));
      assert.equal(resultado.iteracoes, 2);
      const correcao = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1));
      assert.equal(correcao.validacoes[0].comando, medido(promptDe(chamadas, 'validar:i1')));
      assert.equal(correcao.validacoes[0].natureza, 'indeterminada');
      assert.equal(correcao.validacoes[0].evidencia, evidencia);
      assert.deepEqual(correcao.validacoes[0].execucaoDaSpec, { teste: 'T1', casos: 0, resumo });
      const finding = correcao.findings.find(f => f.origem === 'portao-tdd');
      assert.ok(finding.cenario.includes(resumo));
      assert.match(finding.cenario, /corrija o código sem editar o teste/);
    }
  }
});

test('uma medição verde só admite relato de falha do mesmo comando se o projeto também o executou', async () => {
  const q = contratoComComando();
  for (const comando of [T1_CMD, COMANDO_Q]) {
    const falha = { ...EPERM, comando };
    for (const executadoPeloProjeto of [false, true]) {
      const args = executadoPeloProjeto ? { ...ARGS, validacoes: [comando] } : ARGS;
      const { resultado, chamadas } = await rodar({ args, overrides: comContrato(q, {
        'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false, qualityExecutions: execucoesDoContrato(q), falhas: [falha] }),
        'recoleta:falhas:': () => ({ falhas: [falha] }),
      }) });
      assert.equal(resultado.status, 'erro');
      assert.equal(resultado.campo ?? resultado.motivo, executadoPeloProjeto ? 'ambiente' : 'falhas');
      assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, executadoPeloProjeto ? 0 : 1);
    }
  }
});

test('o vermelho medido prevalece sobre relatos alheios e sobre diagnóstico de ambiente incompatível', async () => {
  const q = contratoComComando();
  const alheia = { ...EPERM, comando: 'comando-fora-do-plano' };
  const saidaReal = ASSERCAO_SOBRE_PERMISSAO;
  const rotulosConflitantes = [];
  for (const [vermelho, executadoPeloProjeto] of [['SPEC', false], ['qualidade', false], ['SPEC', true], ['qualidade', true]]) {
    const comando = vermelho === 'SPEC' ? T1_CMD : COMANDO_Q;
    const args = executadoPeloProjeto ? { ...ARGS, validacoes: [comando] } : ARGS;
    const { resultado, chamadas } = await rodar({ args, overrides: comContrato(q, {
      'validar:': o => {
        const val = DEFAULTS['validar:'](o);
        const qualityExecutions = execucoesDoContrato(q);
        if (o.label !== 'validar:i1') return { ...val, qualityExecutions };
        if (vermelho === 'SPEC') val.execucoes = [execucao('T1', false)];
        else Object.assign(qualityExecutions[0], { exitCode: 1, output: saidaReal });
        return { ...val, qualityExecutions, verde: false, falhas: [alheia, { ...EPERM, comando }] };
      },
    }) });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, 0);
    const correcao = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1));
    assert.ok(!JSON.stringify(correcao).includes(alheia.comando));
    if (correcao.validacoes.some(f => f.natureza === 'ambiente')) rotulosConflitantes.push({ vermelho, executadoPeloProjeto });
    if (vermelho === 'qualidade') assert.ok(correcao.validacoes.some(f => f.resumo.includes(saidaReal)));
    else assert.ok(correcao.findings.some(f => f.origem === 'portao-tdd'));
  }
  assert.deepEqual(rotulosConflitantes, []);
});

test('escalada e interrupção simultâneas preservam os resultados de todos os ramos', async () => {
  const unidades = ['U1', 'U2', 'U3'].map(id => ({ id, titulo: id, arquivos: 'src/' + id + '.js', criterios: ['C1'] }));
  const { resultado } = await rodar({ args: { ...ARGS, perfil: 'maximo' }, overrides: {
    'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades }),
    'impl:': o => {
      if (o.label === 'impl:U1') return DEFAULTS['impl:']();
      if (o.label === 'impl:U2') return null;
      return { status: 'bloqueada', escada: [], consulta: { contexto: 'c', decisaoNecessaria: 'd', opcoes: ['x'] } };
    },
    'consulta:': () => ({ decisao: 'x', porque: 'lacuna de comportamento', furoNaSpec: true }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.deepEqual(resultado.unidades.map(u => u.status), ['concluida', 'erro', 'escalada']);
  assert.match(resultado.acao, /reconciliar.*decisão humana/);
});

test('o portão preserva scripts diretos e opções de runner sem usar o valor como arquivo', async () => {
  for (const [path, comando, deveMedir] of [
    ['test_widget.rb', 'ruby ./test_widget.rb', true],
    ['widget.ts', 'npx tsx widget.ts', true],
    ['test_widget.py', 'pytest -p no:cacheprovider test_widget.py::test_widget', true],
    ['test_widget.py', 'pytest -p test_widget.py outro.py', false],
    ['a.test.js', 'npx jest --runInBand a.test.js', true],
    ['a.test.js', 'npx jest --config a.test.js pkg/a.test.js', false],
    ['a.test.js', 'npx vitest run "a.test.js" -t widget', true],
    ['a.test.js', 'npx vitest --run a.test.js', true],
    ['a.test.js', 'npx vitest a.test.js', true],
    ['a.test.js', 'npx vitest run --config a.test.js pkg/a.test.js', false],
    ['a.test.js', 'uv run', false],
    ['a.test.py', 'uv run --frozen pytest -o cache_dir=cache --no-cov a.test.py', true],
    ['a.test.py', 'poetry run pytest -W ignore -n0 a.test.py', true],
    ['a.test.py', 'pytest -o addopts=outro_test.py a.test.py', false],
    ['a.test.js', 'node --experimental-vm-modules node_modules/.bin/jest --ci a.test.js', true],
    ['a.test.js', 'NODE_OPTIONS=--experimental-vm-modules npx jest --watchAll=false --forceExit a.test.js', true],
    ['a.test.js', 'node --import tsx --test a.test.js', true],
    ['a.test.js', 'node --import a.test.js --test pkg/a.test.js', false],
    ['a.test.js', 'node --import ./pkg/a.test.js --test a.test.js', false],
    ['a.test.js', 'node --test --require=./pkg/a.test.js a.test.js', false],
    ['a.test.js', 'bun test a.test.js', true],
    ['a.test.js', 'npx mocha --grep widget a.test.js', true],
    ['a.test.js', 'npx mocha --grep a.test.js pkg/a.test.js', false],
    ['a.test.rb', 'bundle exec rspec a.test.rb:4', true],
    ['a.test.js', 'yarn jest a.test.js', true],
    ['a.test.js', 'yarn exec -- jest a.test.js', true],
    ['a.test.js', 'pnpm vitest a.test.js', true],
  ]) {
    const { chamadas } = await rodar({ semResposta: ['tdd:hashes'], args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', path), comando }] }),
    } });
    const medicao = chamadas.find(c => c.label === 'tdd:vermelho');
    assert.equal(!!medicao, deveMedir, comando);
    if (deveMedir && comando.startsWith('yarn')) assert.match(medicao.prompt, /yarn exec -- jest --runTestsByPath a\.test\.js/);
    if (deveMedir && comando.startsWith('npx jest')) assert.match(medicao.prompt, /npx --no-install jest --runTestsByPath --runInBand a\.test\.js/);
    if (deveMedir && comando.startsWith('npx vitest')) {
      const medido = medicao.prompt.match(/- T1 \([^\n)]+\): `([^`\n]+)`/)[1];
      assert.match(medido, /recibo-runner\.mjs.*npx --no-install vitest/);
      assert.equal(medido.match(/\b(?:run)\b/g).length, 1, medido);
    }
  }
});

// Issue 296 (odin-7 e odin-24): opção que só muda a saída, ou que desliga a cobertura, não tira o vínculo com o
// arquivo. O resto continua recusado, e a mensagem diz qual opção ou prefixo foi recusado, em vez de culpar o arquivo.
test('296: opção que só muda a saída ou desliga a cobertura é aceita e chega ao comando medido', async () => {
  for (const [path, comando, naMedicao] of [
    ['a.test.js', 'npx jest --verbose a.test.js -t C1', /jest --runTestsByPath --verbose a\.test\.js -t C1/],
    ['a.test.js', 'npx jest -c jest.config.js --silent --no-color a.test.js', /-c jest\.config\.js --silent --no-color/],
    ['a.test.js', 'npx jest --coverage=false a.test.js', /--coverage=false/],
    ['a.test.js', 'npx jest --no-coverage a.test.js', /--no-coverage/],
    ['a.test.js', 'npx vitest run --reporter=verbose a.test.js -t C1', /--reporter=verbose/],
    ['a.test.js', 'npx vitest run --reporter verbose a.test.js', /--reporter verbose/],
    ['a.test.js', 'npx vitest run --coverage.enabled=false a.test.js', /--coverage\.enabled=false/],
    ['a.test.js', 'npx vitest run --no-coverage a.test.js', /--no-coverage/],
    ['a_test.py', 'pytest -rA --no-header a_test.py', /-rA --no-header/],
    ['a_test.py', 'pytest -vvv --tb=short a_test.py::C1', /-vvv/],
    ['a_test.py', 'pytest -xvs a_test.py', /-xvs/],
    ['a_test.py', 'python -m pytest --verbose --color=no --no-cov a_test.py', /--verbose --color=no --no-cov/],
    ['a.test.ts', 'node --test --experimental-strip-types --no-warnings a.test.ts', /--experimental-strip-types --no-warnings/],
    ['a.test.ts', 'node --no-warnings --experimental-strip-types --test a.test.ts', /--no-warnings --experimental-strip-types --test/],
    ['a.test.ts', 'node --test --experimental-transform-types a.test.ts', /--experimental-transform-types/],
    ['a.test.js', 'npx vitest run --silent=true a.test.js', /--silent=true/],
    ['a_test.py', 'pytest -l --verbosity=2 --durations 5 a_test.py', /-l --verbosity=2 --durations 5/],
    ['a_test.py', 'python -m unittest --failfast --buffer a_test.py', /--failfast --buffer/],
    ['a.test.js', 'npx mocha --full-trace a.test.js', /--full-trace/],
    ['a_spec.rb', 'rspec -fd a_spec.rb', /rspec -fd a_spec\.rb/],
  ]) {
    const { chamadas } = await rodar({ semResposta: ['tdd:hashes'], args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', path), comando }] }),
    } });
    const medicao = chamadas.find(c => c.label === 'tdd:vermelho');
    assert.ok(medicao, comando);
    assert.match(medicao.prompt, naMedicao, comando);
  }
});

test('296: a recusa do comando diz qual opção, prefixo ou alvo não foi aceito e o que usar', async () => {
  const detalheDe = async (path, comando, ensaio) => {
    const testes = [{ ...repro('C1', path), comando }];
    const { resultado, chamadas } = await rodar({ args: ensaio ? { ...ARGS, ensaio: { testes } } : ARGS, overrides: ensaio ? {} : { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes }) } });
    assert.equal(resultado.status, 'bloqueado', comando);
    assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho'), comando);
    return ensaio ? resultado.ensaio.bloqueios[0] : resultado;
  };
  for (const [path, comando, motivo] of [
    ['a.test.js', 'npx jest --onlyChanged a.test.js', /a opção --onlyChanged não é aceita no jest; aceitas: .*--runInBand.*--verbose.*-t/],
    ['a.test.js', 'npx vitest run --changed a.test.js', /a opção --changed não é aceita no vitest; aceitas: .*--reporter/],
    ['a.test.js', 'npx vitest run --reporter=junit a.test.js', /o valor junit de --reporter não é aceito no vitest; aceitos: .*verbose/],
    ['a_test.py', 'pytest --last-failed a_test.py', /a opção --last-failed não é aceita no pytest; aceitas: .*-k/],
    ['a_test.py', 'pytest -o addopts=-x a_test.py', /-o addopts/],
    ['a_test.py', 'pytest a_test.py -k', /a opção -k está sem valor/],
    ['a_test.py', 'PYTHONPATH=src pytest a_test.py', /o prefixo PYTHONPATH=src não é aceito.*-o pythonpath=<pasta>.*fora do pytest.*modo editável/],
    ['a_test.py', 'uv run --extra dev pytest a_test.py', /a opção --extra não é aceita no uv run; aceitas: --frozen.*--no-sync/],
    ['a_test.py', 'uv --quiet run pytest a_test.py', /a opção --quiet não é aceita no uv antes de run; aceitas: nenhuma/],
    ['a_test.py', 'poetry --quiet run pytest a_test.py', /a opção --quiet não é aceita no poetry antes de run/],
    ['a_spec.rb', 'bundle --quiet exec rspec a_spec.rb', /a opção --quiet não é aceita no bundle antes de exec/],
    ['a.test.ts', 'bun --silent test ./a.test.ts', /a opção --silent não é aceita no bun antes de test/],
    ['a_test.py', 'poetry run --frozen pytest a_test.py', /a opção --frozen não é aceita no poetry run/],
    ['a.test.js', 'npx --yes jest a.test.js', /a opção --yes não é aceita no npx/],
    ['a.test.ts', 'npx tsx --test a.test.ts', /a opção --test não é aceita no tsx.*node --import tsx --test/],
    ['a.test.js', 'node --import ./x.mjs --test a.test.js', /o carregador \.\/x\.mjs não é aceito em --import; aceitos: tsx/],
    ['a.test.js', 'node --test a.test.js --test-name-pattern=C1', /a opção --test-name-pattern=C1 está depois do arquivo.*o Node só lê opções antes dele/],
    ['a.test.ts', 'node --test a.test.ts --no-warnings', /a opção --no-warnings está depois do arquivo/],
    ['a.test.js', 'npx jest --noStackTrace a.test.js', /a opção --noStackTrace não é aceita no jest/],
  ]) {
    const r = await detalheDe(path, comando);
    assert.match(r.detalhe, motivo, comando);
    assert.ok(r.detalhe.includes(`${path} (comando: ${comando})`), comando);
    assert.doesNotMatch(r.detalhe, /não roda o próprio arquivo|homônimo/, `${comando}: a causa não é o arquivo`);
    assert.match(r.acao, /opção|prefixo/, comando);
    assert.match((await detalheDe(path, comando, true)).detalhe, motivo, `ensaio: ${comando}`);
  }
  for (const [path, comando, motivo] of [
    ['a.test.js', 'npm test -- a.test.js', /npm não é um runner aceito.*node --test.*jest.*pytest/],
    ['a.test.js', 'npx eslint a.test.js', /npx só é aceito com jest, vitest, tsx ou mocha, não com eslint/],
    ['a_test.py', 'python -m nose a_test.py', /python -m nose não é aceito.*pytest.*unittest/],
    ['a.test.js', 'npx jest a.test.js b.test.js', /mais de um alvo: a\.test\.js e b\.test\.js/],
    ['a.test.js', 'npx jest b.test.js', /o alvo b\.test\.js não é o arquivo do teste/],
    ['a.test.js', 'npx vitest run -t C1', /nenhum arquivo como alvo/],
    ['a.test.js', 'npx jest a.test.js | cat', /o trecho "\| cat" não é um argumento literal/],
    ['apps/m/a.test.js', 'pnpm -C ../m exec jest a.test.js', /a pasta \.\.\/m de pnpm -C/],
    ['a.test.js', 'pnpm --filter app exec jest a.test.js', /a opção --filter não é aceita no pnpm; aceitas: -C <pasta do pacote>/],
  ]) {
    const r = await detalheDe(path, comando);
    assert.match(r.detalhe, /^comando que não roda o próprio arquivo protegido por hash/, comando);
    assert.match(r.detalhe, motivo, comando);
  }
  // A recusa para na opção, sem ter lido o alvo: a ação manda conferir em vez de dizer que ele está certo.
  for (const comando of ['npx jest --onlyChanged b.test.js', 'npx jest --onlyChanged']) {
    assert.match((await detalheDe('a.test.js', comando)).acao, /confira se o arquivo protegido é o único alvo do comando/, comando);
  }
  const misto = await rodar({ args: ARGS, overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', 'a.test.js'), comando: 'npx jest --onlyChanged a.test.js' }, { ...repro('C1', 'b.test.js'), comando: 'npx jest c.test.js' }] }) } });
  assert.match(misto.resultado.detalhe, /^comando que não roda o próprio arquivo protegido por hash: .*--onlyChanged.*o alvo c\.test\.js não é o arquivo do teste/);
  // Prova legada e reforço usam a mesma conferência e recebem o mesmo motivo.
  const legado = await rodar({ args: ARGS, overrides: cenarioLegado({ tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaLegada('C2', { comando: `npx jest --onlyChanged ${LEGADO}` })] }) }) });
  assert.match(legado.resultado.detalhe, /comando com opção ou prefixo que o portão não aceita: .*a opção --onlyChanged não é aceita no jest/);
  // O pedido traz a lista por runner, para o operário não descobrir pela recusa, e ensina a desligar a cobertura.
  const { chamadas } = await rodar({ args: ARGS });
  const pedido = promptDe(chamadas, 'tdd:portao');
  for (const padrao of [/jest: .*--runInBand.*--verbose/, /vitest: .*--reporter/, /pytest: .*-rA/, /cobertura mínima[\s\S]*--no-cov[\s\S]*--coverage\.enabled=false[\s\S]*--coverage=false/]) assert.match(pedido, padrao);
});

test('296: casos verdes com saída diferente de zero têm motivo próprio, que cita a cobertura mínima, no portão e na validação', async () => {
  const verdeComLimite = { ...execucao('T1', false, 'infra', 1), resultadosDosCasos: [{ nome: 'C1', resultado: 'passou' }], resumo: 'Jest: "global" coverage threshold for lines (80%) not met: 15%' };
  const motivo = /todos os casos passaram e o comando saiu diferente de 0: um limite global.*cobertura mínima.*--no-cov.*--coverage\.enabled=false.*--coverage=false/;
  for (const tipoFalha of ['infra', 'assercao', 'nenhuma']) {
    const portao = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), execucoes: [{ ...verdeComLimite, tipoFalha }] }) } });
    assert.equal(portao.resultado.motivo, 'evidencia-invalida', tipoFalha);
    assert.match(portao.resultado.detalhe, motivo, tipoFalha);
    assert.match(portao.resultado.detalhe, /threshold for lines/, tipoFalha);
  }
  const validacao = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false, execucoes: [verdeComLimite] }), 'recoleta:falhas:': () => ({ falhas: [] }) } });
  assert.equal(validacao.resultado.status, 'escalado', JSON.stringify(validacao.resultado));
  const doLimite = validacao.resultado.historico.flatMap(h => h.findings).find(f => motivo.test(f.resumo));
  assert.ok(doLimite, JSON.stringify(validacao.resultado.historico));
  assert.match(doLimite.cenario, /não mude o limite do projeto nem o código para contorná-lo/);
  assert.match(promptDe(validacao.chamadas, 'validar:i1'), /não carregou.*vale 0/s);
  // Com o recibo, a mensagem do medidor chega pelo resumo e vira o mesmo motivo; outro 86 continua sem comprovação.
  const path = 'a_test.py', hashes = { [path]: hashDeApoio(path, 'a') };
  for (const [resumo, esperado] of [
    ['pytest: todos os casos de a_test.py passaram e o runner saiu 1: um limite global, em geral a cobertura mínima do projeto, reprovou a execução de um arquivo só.', motivo],
    ['pytest encerrou sem concluir a medição.', /o medidor saiu 86: o runner não comprovou a execução do arquivo protegido/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', path), comando: `pytest ${path}` }] }),
      'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes: hashes, execucoes: [{ ...execucao('T1', false, 'infra', 0), exitCode: 86, resumo }] }),
    } });
    assert.match(resultado.detalhe, esperado);
    assert.match(promptDe(chamadas, 'tdd:vermelho'), /86 significa[^.]*copie a mensagem do medidor em resumo/);
  }
});

// Issue 227: em monorepo pnpm com o runner instalado só no pacote, `pnpm exec jest` na raiz não acha
// o binário. `pnpm -C <dir> exec <runner>` roda dentro do pacote, onde o runner resolve o alvo relativo
// ao diretório: o portão vincula `<dir>/<alvo>` ao arquivo protegido e recusa o que sai do workspace.
const ARQUIVO_PACOTE = 'apps/mobile/src/feature/__tests__/x.test.ts';
const medirNoPacote = async comando => {
  const { resultado, chamadas } = await rodar({ semResposta: ['tdd:hashes'], args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', ARQUIVO_PACOTE), comando }] }),
  } });
  const medicao = chamadas.find(c => c.label === 'tdd:vermelho');
  return { resultado, medido: medicao?.prompt.match(/- T1 \([^\n)]+\): `([^`\n]+)`/)[1] ?? null };
};

test('227: teste de pacote do monorepo roda com pnpm -C <dir> e alvo relativo ao pacote', async () => {
  for (const [comando, esperado] of [
    ["pnpm -C apps/mobile exec jest src/feature/__tests__/x.test.ts -t '^A1 caso'", "pnpm -C apps/mobile exec jest --runTestsByPath src/feature/__tests__/x.test.ts -t '^A1 caso'"],
    ['pnpm --dir apps/mobile exec jest --config jest.config.js src/feature/__tests__/x.test.ts', 'pnpm --dir apps/mobile exec jest --runTestsByPath --config jest.config.js src/feature/__tests__/x.test.ts'],
    ['pnpm --dir=apps/mobile exec jest --runTestsByPath ./src/feature/__tests__/x.test.ts', null],
    ['pnpm -C ./apps/mobile/ jest src/feature/__tests__/x.test.ts', 'pnpm -C ./apps/mobile/ exec jest --runTestsByPath src/feature/__tests__/x.test.ts'],
    ["pnpm -C 'apps/mobile' exec jest 'src/feature/__tests__/x.test.ts' -i", "pnpm -C 'apps/mobile' exec jest --runTestsByPath 'src/feature/__tests__/x.test.ts' -i"],
    ['NODE_OPTIONS=--experimental-vm-modules pnpm -C apps/mobile exec jest src/feature/__tests__/x.test.ts', 'NODE_OPTIONS=--experimental-vm-modules pnpm -C apps/mobile exec jest --runTestsByPath src/feature/__tests__/x.test.ts'],
    ['pnpm -C apps exec jest mobile/src/feature/__tests__/x.test.ts', 'pnpm -C apps exec jest --runTestsByPath mobile/src/feature/__tests__/x.test.ts'],
  ]) {
    const { resultado, medido } = await medirNoPacote(comando);
    assert.ok(medido, `${comando}: ${resultado.detalhe}`);
    assert.equal(medido, esperado ?? comando, comando);
  }
  const { medido } = await medirNoPacote('pnpm -C apps/mobile exec vitest run src/feature/__tests__/x.test.ts -t caso');
  assert.match(medido, /recibo-runner\.mjs' vitest 'apps\/mobile\/src\/feature\/__tests__\/x\.test\.ts' 'pnpm -C apps\/mobile exec vitest run' 'src\/feature\/__tests__\/x\.test\.ts -t caso'$/);
});

test('227: pnpm -C não vincula outro arquivo, diretório fora do workspace nem alvo duplo', async () => {
  for (const comando of [
    'pnpm -C apps/mobile exec jest apps/mobile/src/feature/__tests__/x.test.ts',
    'pnpm -C apps/web exec jest src/feature/__tests__/x.test.ts',
    'pnpm -C apps/web exec jest ../mobile/src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile exec jest ../mobile/src/feature/__tests__/x.test.ts',
    'pnpm -C .. exec jest apps/mobile/src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile/.. exec jest mobile/src/feature/__tests__/x.test.ts',
    'pnpm -C apps/../apps/mobile exec jest src/feature/__tests__/x.test.ts',
    'pnpm -C . exec jest apps/mobile/src/feature/__tests__/x.test.ts',
    'pnpm -C /repo/apps/mobile exec jest src/feature/__tests__/x.test.ts',
    "pnpm -C 'apps:mobile' exec jest src/feature/__tests__/x.test.ts",
    "pnpm -C 'apps\\mobile' exec jest src/feature/__tests__/x.test.ts",
    "pnpm -C 'apps/*' exec jest src/feature/__tests__/x.test.ts",
    'pnpm -C apps/mobile/.git exec jest src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile/src/feature/__tests__/x.test.ts exec jest .',
    'pnpm -C apps/mobile/src/feature/__tests__/x.test.ts/ exec tsx ./',
    'pnpm -C apps/mobile exec jest src/feature/__tests__/x.test.ts src/feature/__tests__/y.test.ts',
    'pnpm -C apps/mobile exec jest src/feature/__tests__/x.test.ts src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile -C apps/web exec jest src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile --dir apps/mobile exec jest src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile --filter app exec jest src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile -r exec jest src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile exec jest --config src/feature/__tests__/x.test.ts outro.test.ts',
    'pnpm -C apps/mobile exec node src/feature/__tests__/x.test.ts',
    'pnpm -C apps/mobile exec jest src/feature/__tests__/x.test.ts && rm -rf .',
    'pnpm -C apps/mobile exec jest src/feature/__tests__/x.test.ts; true',
    'pnpm -C apps/mobile exec jest src/feature/__tests__/x.test.ts | cat',
    'pnpm -C $DIR exec jest src/feature/__tests__/x.test.ts',
    'pnpm -C',
    'pnpm --dir= exec jest src/feature/__tests__/x.test.ts',
    'npx -C apps/mobile jest src/feature/__tests__/x.test.ts',
    'yarn -C apps/mobile jest src/feature/__tests__/x.test.ts',
  ]) {
    const { resultado, medido } = await medirNoPacote(comando);
    assert.equal(medido, null, comando);
    assert.equal(resultado.status, 'bloqueado', comando);
    assert.match(resultado.detalhe, /não roda o próprio arquivo protegido/, comando);
  }
});

test('227: --filter segue recusado e o bloqueio ensina a forma por diretório do pacote', async () => {
  const { resultado, medido } = await medirNoPacote("pnpm --filter @scope/mobile exec jest apps/mobile/src/feature/__tests__/x.test.ts -t '^A1 caso'");
  assert.equal(medido, null);
  assert.match(resultado.acao, /pnpm -C <dir do pacote> exec <runner> <path relativo ao pacote>/);
  assert.match(resultado.acao, /--filter/);
});

test('227: o pedido do portão mostra a forma de monorepo', async () => {
  const { chamadas } = await rodar({ semResposta: ['tdd:hashes'], args: ARGS, overrides: {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')] }),
  } });
  const pedido = promptDe(chamadas, 'tdd:portao');
  const regraDoComando = pedido.slice(pedido.indexOf('testes[].comando'), pedido.indexOf('testes[].motivoFalha'));
  assert.match(regraDoComando, /pnpm -C apps\/app exec jest src\/x\.test\.ts/);
});

test('227: grafias do mesmo diretório e alvo contam como o mesmo comando', async () => {
  const base = 'pnpm -C apps/mobile exec jest src/feature/__tests__/x.test.ts -t caso';
  for (const variante of ['pnpm --dir=./apps/mobile/ exec jest ./src/feature/__tests__/x.test.ts -t caso', 'pnpm -C apps exec jest mobile/src/feature/__tests__/x.test.ts -t caso', 'pnpm exec jest apps/mobile/src/feature/__tests__/x.test.ts -t caso']) {
    const testes = [base, variante].map((comando, n) => ({ ...repro('C1', ARQUIVO_PACOTE, 'caso' + n), comando }));
    const { resultado } = await rodar({ args: ARGS, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes }),
    } });
    assert.equal(resultado.status, 'bloqueado', variante);
    assert.match(resultado.detalhe, /comando repetido entre testes/, variante);
  }
});

test('pytest confere os arquivos executados mesmo quando o ini amplia a coleta', async t => {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-pytest-selecao-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const arquivo = 'a_test.py';
  const comando = '"' + python + '" -m pytest -q -c pytest.ini ' + arquivo + '::test_raiz';
  const args = { ...ARGS, workspaceRoot: root, scriptsDir: resolve(dirname(HARNESS), '../scripts') };
  const hashesDosTestes = { [arquivo]: hashDeApoio(arquivo, 'a') };
  mkdirSync(resolve(root, 'pkg'));
  writeFileSync(resolve(root, 'pkg/__init__.py'), '');
  writeFileSync(resolve(root, 'pkg/a_test.py'), "from pathlib import Path\ndef test_vizinho(): assert Path('valor').read_text() == '2'\n");
  for (const ampliado of [true, false]) {
    writeFileSync(resolve(root, 'pytest.ini'), ampliado ? '[pytest]\naddopts = pkg/a_test.py\n' : '[pytest]\n');
    writeFileSync(resolve(root, arquivo), ampliado ? 'def test_raiz(): pass\n' : "from pathlib import Path\ndef test_raiz(): assert Path('valor').read_text() == '2'\n");
    writeFileSync(resolve(root, 'valor'), '1');
    const saidas = [];
    const medir = p => {
      const recebido = p.match(/- T1 \([^\n)]+\): `([^`\n]+)`/)[1];
      const proc = spawnSync(recebido, { cwd: root, shell: true, encoding: 'utf8' });
      assert.ifError(proc.error);
      const saida = proc.stdout + proc.stderr;
      saidas.push(proc.status);
      return [{ ...execucao('T1', proc.status === 0, proc.status === 0 ? 'nenhuma' : 'assercao', 1), exitCode: proc.status, resumo: saida }];
    };
    const { resultado, chamadas } = await rodar({ args, overrides: {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', arquivo), comando }] }),
      'tdd:vermelho': (o, c, p) => ({ ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes, execucoes: medir(p) }),
      'impl:': o => { writeFileSync(resolve(root, 'valor'), '2'); return DEFAULTS['impl:'](o); },
      'validar:': (o, c, p) => ({ ...DEFAULTS['validar:'](o), hashesDosTestes, execucoes: medir(p) }),
    } });
    assert.deepEqual(saidas, ampliado ? [86] : [1, 0]);
    assert.equal(resultado.status, ampliado ? 'bloqueado' : 'verde', JSON.stringify(resultado.detalhe));
    assert.equal(chamadas.some(c => c.label.startsWith('impl:')), !ampliado);
  }
});

test('recibo pytest atribui o teste herdado ao arquivo coletado e distingue erro de coleta', t => {
  const root = realpathSync(mkdtempSync(resolve(tmpdir(), 'odin-pytest-herdado-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const arquivo = 'test_regra.py';
  const nodeid = arquivo + '::TestRegra::test_valor';
  writeFileSync(resolve(root, 'pytest.ini'), '[pytest]\n');
  writeFileSync(resolve(root, 'regra_base.py'), "from pathlib import Path\nclass Base:\n    def test_valor(self): assert Path('valor').read_text() == '2'\n");
  writeFileSync(resolve(root, arquivo), 'from regra_base import Base\nclass TestRegra(Base): pass\n');
  const coleta = spawnSync(python, ['-m', 'pytest', '--collect-only', '-q', arquivo], { cwd: root, encoding: 'utf8' });
  assert.ifError(coleta.error);
  assert.equal(coleta.status, 0, coleta.stderr + coleta.stdout);
  assert.deepEqual(coleta.stdout.split(/\r?\n/).filter(linha => linha.includes('::')), [nodeid]);
  const recibo = (selecao = nodeid) => {
    const script = resolve(dirname(HARNESS), '../scripts/recibo-runner.mjs');
    const proc = spawnSync(process.execPath, [script, 'pytest', arquivo, '"' + python + '" -m pytest', '-q ' + selecao], { cwd: root, encoding: 'utf8' });
    assert.ifError(proc.error);
    return proc;
  };
  for (const [valor, status, outcome] of [['2', 0, 'passed'], ['1', 1, 'failed']]) {
    writeFileSync(resolve(root, 'valor'), valor);
    const proc = recibo();
    assert.equal(proc.status, status, proc.stderr);
    assert.deepEqual(JSON.parse(proc.stdout.trim().split(/\r?\n/).at(-1)), { casos: [{ nodeid, outcome }] });
    if (status) assert.match(proc.stderr, /AssertionError/);
  }
  // Issue 296 (odin-24): o plugin de cobertura reprova a sessão com todos os casos verdes. A causa é o limite, não o arquivo.
  writeFileSync(resolve(root, 'valor'), '2');
  writeFileSync(resolve(root, 'conftest.py'), [
    'import pytest',
    '@pytest.hookimpl(hookwrapper=True)',
    'def pytest_runtestloop(session):',
    '    yield',
    '    session.testsfailed += 1',
    "    print('FAIL Required test coverage of 80% not reached. Total coverage: 15.38%')",
  ].join('\n') + '\n');
  const limite = recibo();
  assert.equal(limite.status, 86, limite.stderr);
  assert.match(limite.stderr, /Required test coverage of 80% not reached/);
  assert.match(limite.stderr, /todos os casos de test_regra\.py passaram e o runner saiu 1.*limite global.*cobertura mínima.*--no-cov/);
  rmSync(resolve(root, 'conftest.py'));
  // Issue 296 (odin-5): com `arquivo::caso` o pytest sai 4 na falha de carga, e 4 também quando o caso não existe.
  const semCaso = recibo(arquivo + '::test_que_nao_existe');
  assert.equal(semCaso.status, 86, semCaso.stderr);
  writeFileSync(resolve(root, arquivo), "raise RuntimeError('falha sintética de coleta')\n");
  for (const selecao of [arquivo, nodeid, arquivo + '::test_solto', arquivo + ' -k test_valor']) {
    const proc = recibo(selecao);
    assert.equal(proc.status, 85, `${selecao}: ${proc.stderr}`);
    assert.equal(proc.stdout, '');
    assert.match(proc.stderr, /RuntimeError: falha sintética de coleta/);
  }
});

test('o agente falso acusa uma chamada sem resposta mesmo quando tentar absorve falhas', async () => {
  await assert.rejects(rodar({ args: ARGS, overrides: { 'rev:': undefined } }),
    error => error.code === 'ERR_ASSERTION' && error.actual.includes('rev:corretude:i1'));
});

test('gate de prontidão e SPEC lite param antes do portão TDD pela causa declarada', async () => {
  for (const [campos, motivo] of [
    [{ specLite: true }, /variante lite/],
    [{ pendenciasBloqueadoras: ['definir formato'] }, /pendências bloqueadoras: definir formato/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), ...campos }),
    } });
    assert.equal(resultado.status, 'bloqueado');
    assert.equal(resultado.fase, 'Spec');
    assert.match(resultado.detalhe, motivo);
    assert.ok(!chamadas.some(c => c.label === 'tdd:portao'));
  }
});

const pedirDecisao = () => ({ status: 'bloqueada', consulta: { decisaoNecessaria: 'qual formato?', opcoes: ['A', 'B'] } });

test('a terceira consulta escala a unidade e a segunda usa direto o fallback da primeira', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': pedirDecisao,
    'consulta:': o => o.model === 'fable' ? null : DEFAULTS['consulta:'](),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.detalhe[0].motivo, 'teto de consultas atingido');
  assert.equal(resultado.consultas.length, 2);
  assert.deepEqual(chamadas.filter(c => c.label === 'consulta:U1').map(c => c.opts.model),
    ['fable', undefined, undefined]);
});

test('unidades em paralelo esperam o arquiteto e devolvem a lacuna da SPEC', async () => {
  const unidades = ['U1', 'U2'].map(id => ({ id, titulo: id, criterios: ['C1'], arquivos: id + '.js' }));
  let ativos = 0;
  let pico = 0;
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, overrides: {
    'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades }),
    'impl:': pedirDecisao,
    'consulta:': async () => {
      ativos++;
      pico = Math.max(pico, ativos);
      await new Promise(resolve => setImmediate(resolve));
      ativos--;
      return { decisao: '', porque: 'formato indefinido', furoNaSpec: true };
    },
  } });
  assert.equal(pico, 1);
  assert.equal(resultado.status, 'escalado');
  assert.deepEqual(resultado.detalhe.map(x => [x.unidade, x.motivo]),
    unidades.map(u => [u.id, 'furo na SPEC: formato indefinido']));
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 2);
});

test('piso de julgamento e whitelist conservam o despacho solicitado do revisor', async () => {
  const tiering = { modelos: { impl: 'haiku', lente: 'haiku' }, efforts: { lente: 'low' } };
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, tiering } });
  assert.equal(resultado.status, 'verde');
  assert.equal(chamadas.find(c => c.label === 'impl:U1').opts.agentType, 'odin:operario');
  const [lente] = chamadas.filter(c => c.label.startsWith('rev:'));
  assert.equal(lente.opts.agentType, 'odin:revisor');
  assert.equal(lente.opts.effort, 'high');
  assert.deepEqual(resultado.modelos.recusados.map(r => [r.step, r.pedido, r.mantido]),
    [['impl', 'haiku', 'sonnet'], ['lente', 'haiku', 'opus'], ['lente', 'low', 'high']]);
});

test('após falhar no mecânico, outra validação parte direto do operário', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': o => o.agentType === 'odin:mecanico' ? null : DEFAULTS['validar:'](o),
    'rev:': o => ({ findings: o.label.endsWith(':i1') ? [{
      arquivo: 'src/a.js', linha: 2, resumo: 'cálculo incompleto', cenario: 'total errado',
      severidade: 'bloqueante', confianca: 'confirmado',
    }] : [] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(chamadas.filter(c => c.label.startsWith('validar:')).map(c => c.opts.agentType),
    ['odin:mecanico', 'odin:operario', 'odin:operario']);
});

test('lente R2 ausente e confirmação ausente devolvem erro com a chamada de revisão identificada', async () => {
  for (const faltaLente of [true, false]) {
    const finding = { arquivo: 'src/a.js', linha: 1, resumo: 'resultado obsoleto', cenario: 'recibo antigo',
      severidade: 'bloqueante', confianca: 'plausivel' };
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, overrides: {
      'rev:': o => o.label.startsWith('rev:seguranca-bordas:') ? (faltaLente ? null : { findings: [finding] }) : { findings: [] },
      'confirmar:': () => null,
    } });
    assert.deepEqual(chamadas.filter(c => c.label.startsWith('rev:')).map(label), ['rev:corretude:i1', 'rev:seguranca-bordas:i1']);
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.fase, 'Revisar');
    assert.match(resultado.acao, faltaLente ? /lente seguranca-bordas não retornou/ : /confirmador.*resultado obsoleto.*não retornou/);
    assert.ok(!chamadas.some(c => c.label.startsWith('mutar:')));
  }
});

test('erro interno da unidade sequencial conserva unidade e motivo no relatório', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'impl:': () => ({ status: 'bloqueada', consulta: { opcoes: {} } }),
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Implementar');
  assert.equal(resultado.detalhe[0].unidade, 'U1');
  assert.match(resultado.detalhe[0].motivo, /exceção durante a execução da unidade.*join/);
});

test('o Log avisa quando a cópia usada para medir a base permanece no disco', async () => {
  const { resultado, logs } = await rodar({ args: BASE, overrides: {
    'tdd:vermelho': naCopia([[false]], { removida: false }),
  } });
  assert.equal(resultado.tdd.copia.removida, false);
  assert.ok(logs.some(m => m.includes('Cópia da base não foi removida')));
});


test('inventário inicial exige stdout do pedido mesmo se o agente declara medição, permissão ou zero chamadas', async () => {
  for (const dito of [null, {}, { qualityInventory: INVENTARIO_COM('src/a.js', SPEC_PATH) }, { chamadas: 0 }, { erro: 'Permission denied' }]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'spec:inventario': () => dito } });
    assert.equal(resultado.causa, 'historico-inacessivel');
    assert.equal(resultado.chamadasDoComando, null);
    assert.equal(chamadas.filter(c => c.label === 'spec:inventario').length, 1);
    assert.ok(!chamadas.some(c => c.label === 'tdd:portao' || c.label.startsWith('recoleta:')));
  }
});

test('retomada do inventário só abre TDD com stdout conferido do mesmo pedido', async () => {
  const controle = await rodar({ args: ARGS });
  const prompt = chamadaUnica(controle.chamadas, 'spec:inventario').prompt;
  const qualityInventory = DEFAULTS['spec:inventario'](null, null, prompt).qualityInventory;
  for (const [inv, aberto] of [[qualityInventory, true], [{ ...qualityInventory, files: [] }, false], [{}, false]]) {
    const recuperacaoInventarioSpec = { idEvidencia: ID_EVIDENCIA, origem: 'run sintético, evento de leitura 1', causa: 'sem-tentativa', qualityInventory: inv };
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, recuperacaoInventarioSpec }, overrides: { 'spec:inventario': () => ({}) } });
    assert.equal(chamadas.some(c => c.label === 'tdd:portao'), aberto);
    if (aberto) assert.equal(resultado.quality.inventarioSpec.causa, 'sem-tentativa');
    else assert.equal(resultado.causa, 'recuperacao-invalida');
  }
  const recuperacao = { idEvidencia: ID_EVIDENCIA, origem: 'transcrição do pedido original', causa: 'stdout-original', qualityInventory };
  for (const conferencia of ['danificada', qualityInventory.conferencia]) {
    const r = await rodar({ args: { ...ARGS, recuperacaoInventarioSpec: recuperacao }, overrides: { 'spec:inventario': () => ({ qualityInventory: { ...qualityInventory, conferencia } }) } });
    assert.ok(r.chamadas.some(c => c.label === 'tdd:portao'));
    assert.equal(r.resultado.quality.inventarioSpec.causa, conferencia === 'danificada' ? 'stdout-original' : 'stdout-conferido');
  }
  const outro = 'bbbbbbbb-aaaa-4ddd-afff-eeeeeeeeeeee';
  for (const a of [{}, { recuperacaoInventarioSpec: recuperacao }]) {
    const r = await rodar({ args: { ...ARGS, ...a }, overrides: { 'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), idEvidencia: outro }), 'spec:inventario': () => ({ qualityInventory }) } });
    assert.ok(!r.chamadas.some(c => c.label === 'tdd:portao'));
  }
});
import { conferirCasos, conferirPortaoDeAlias } from './support/casos-runner.mjs';
for (const modo of ['ambiguo', 'parametrizado', 'troca']) {
  test('identidade dos casos no Workflow com Node real: ' + modo, async t => {
    await conferirCasos(t, overrides => rodar({ args: ARGS, overrides }), DEFAULTS,
      specCom(['A1', 'A10'], modo === 'ambiguo' ? {} : preserva('A10')), modo);
  });
}

test('Balanceado despacha duas revisões conforme o risco da SPEC', async t => {
  for (const [tipo, lente] of [['regra-compartilhada', 'ponytail-arquitetura'], ['permissao', 'seguranca-bordas']]) {
    const riscoRevisao = { tipo, justificativa: tipo === 'permissao' ? 'Somente o titular cancela.' : 'Prévia e cancelamento aplicam o mesmo prazo.' };
    const args = { ...ARGS, perfil: 'balanceado', riscoRevisao };
    const { resultado, chamadas } = await rodar({ args });
    const revisoes = chamadas.filter(c => c.label.startsWith('rev:'));
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.deepEqual(revisoes.map(c => c.label), ['rev:corretude:i1', 'rev:' + lente + ':i1']);
    assert.deepEqual(resultado.quality.revisaoBalanceada, { ...riscoRevisao, despachos: [{ iteracao: 1, lente }] });
    if (tipo === 'regra-compartilhada') assert.match(revisoes[1].prompt, /Quem usa a regra.*Qual teste verifica a concordância/);
  }
});

test('mudança de prazo é observável na prévia e no reembolso registrado', () => {
  const politica = prazo => (valor, horas) => horas >= prazo ? valor : Math.floor(valor / 2);
  function reserva(prazo, previaAntiga = false) {
    const calcular = politica(prazo);
    const previa = previaAntiga ? politica(48) : calcular;
    const registros = [];
    const cancelar = () => registros.push({ reembolso: calcular(101, 60) });
    const valorExibido = previa(101, 60);
    cancelar();
    return { previa: valorExibido, registrado: registros[0].reembolso };
  }
  function conferir(resultados, esperado) {
    assert.equal(resultados.registrado, esperado, 'cancelamento registrado');
    assert.equal(resultados.previa, esperado, 'prévia de cancelamento');
  }
  conferir(reserva(48), 101);
  conferir(reserva(72), 50);
  assert.throws(() => conferir(reserva(72, true), 50), /prévia de cancelamento/);
});

test('tipos alternativos recebem contrato do papel e piso de modelo, inclusive no fallback', async () => {
  const papeis = { operario: 'autor', revisor: 'leitor', mecanico: 'medidor', arquiteto: 'consultor' };
  const contratosPapeis = Object.fromEntries(Object.keys(papeis).map(p => [p, readFileSync(resolve(dirname(HARNESS), '../../../agents', p + '.md'), 'utf8')]));
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, scriptsDir: resolve(dirname(HARNESS), '../scripts'), papeis, contratosPapeis }, overrides: {
    'validar:': o => o.agentType === 'medidor' ? null : DEFAULTS['validar:'](o),
    'impl:': (o, chamadas) => chamadas.filter(c => c.label === o.label).length === 1
      ? { status: 'bloqueada', resumo: 'Dúvida', consulta: { decisaoNecessaria: 'Qual regra?' } } : DEFAULTS['impl:'](o),
    'consulta:': () => ({ furoNaSpec: false, decisao: 'Manter a regra', porque: 'Prevista na SPEC' }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  for (const [papel, tipo] of Object.entries(papeis)) {
    const pedidos = chamadas.filter(c => c.opts.agentType === tipo);
    assert.ok(pedidos.length, papel);
    const contrato = contratosPapeis[papel].replaceAll('${CLAUDE_PLUGIN_ROOT}', resolve(dirname(HARNESS), '../../..'));
    assert.ok(pedidos.every(c => c.prompt.includes(contrato) && c.opts.model), papel);
  }
  assert.deepEqual(chamadas.filter(c => c.label.startsWith('validar:')).map(c => c.opts.agentType), ['medidor', 'autor']);
  const invalido = await rodar({ args: { ...ARGS, papeis } });
  assert.equal(invalido.resultado.fase, 'Args');
  assert.equal(invalido.chamadas.length, 0);
});

test('nome com dois-pontos reportado pelo script bloqueia sem recoleta em cada fase de inventário', async () => {
  const recusa = () => ({ qualityInventory: inventarioLiteral({ files: [], uninspected: [], errors: ['nome com dois-pontos não suportado pelo inventário: "src/saída:12.txt"'] }) });
  for (const [chamada, fase] of [['spec:inventario', 'Spec'], ['tdd:inventario', 'TDD'], ['validar:', 'Validar']]) {
    const enviar = chamada === 'spec:inventario' ? medicaoSintetica(recusa)
      : chamada === 'validar:' ? o => ({ ...DEFAULTS[chamada](o), ...recusa() }) : recusa;
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { [chamada]: enviar } });
    assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
    assert.equal(resultado.fase, fase);
    assert.equal(resultado.motivo, 'caminho-com-dois-pontos');
    assert.match(resultado.detalhe, /src\/saída:12\.txt/);
    assert.match(resultado.acao, /renomear.*ou.*ignorá/);
    assert.equal(recoletasDe(chamadas).length, 0);
  }
});

test('timeout de Git no inventário preserva o diagnóstico e indica o ajuste no executor', async () => {
  const erro = 'git diff excedeu o limite de 15000 ms; ajuste ODIN_GIT_TIMEOUT_MS no ambiente do executor';
  const recusa = () => ({ qualityInventory: inventarioLiteral({ files: [], uninspected: [], errors: [erro] }) });
  const entradas = [
    ['Spec', { 'spec:inventario': medicaoSintetica(recusa) }],
    ['Validar', { 'validar:': o => ({ ...DEFAULTS['validar:'](o), ...recusa() }) }],
  ];
  for (const [fase, overrides] of entradas) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides });
    assert.equal(resultado.status, 'bloqueado');
    assert.equal(resultado.fase, fase);
    assert.ok(resultado.detalhe.includes(erro));
    assert.match(resultado.acao, /ODIN_GIT_TIMEOUT_MS.*ambiente/);
    assert.equal(recoletasDe(chamadas).length, 0);
  }
});

// ── Issue 229: unidades lidas da tabela e legado como prova de critério de preservação ──────────
import { crc32 as crc32Legado } from '../skills/dev-loop/scripts/crc32.mjs';
const LEGADO = 'tests/legado.test.js';
const hashLegado = (letra) => `${letra.repeat(64)}-${crc32Legado(`${LEGADO}\n${letra.repeat(64)}`)}`;
const aprovacaoLegada = (criterio = 'C2') => ({ path: LEGADO, caso: 'renderiza o layout', criterio, antes: 'setup sem o provedor', depois: 'setup com o provedor', aprovadoPor: 'Responsável' });
const CASO_LEGADO = 'Layout > renderiza o layout';
const provaLegada = (criterio = 'C2', extra = {}) => ({ criterio, path: LEGADO, comando: `node --test ${LEGADO}`, casosPrevistos: [CASO_LEGADO], ...extra });
// O agente resume a coluna de arquivos ("src/a.js e testes"), como na rodada real: só a tabela lida
// pelo preflight encontra a unidade dona do legado.
function cenarioLegado({ ids = ['C1', 'C2'], tipos = { C1: 'reproducao', C2: 'preservacao' }, legados = [aprovacaoLegada()], unidades = [{ id: 'U1', arquivos: ['src/a.js', LEGADO] }], tdd = () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaLegada()] }), legadoVerde = true, casosDoLegado = [CASO_LEGADO] } = {}) {
  return {
    'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), ids, tipos, testesLegados: legados, ...(unidades ? { unidades } : {}) }),
    'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), criterios: ids.map(id => ({ id, texto: `critério ${id}` })), unidades: [{ id: 'U1', titulo: 'layout', arquivos: 'src/a.js e testes', criterios: ids }] }),
    'spec:hashes-legados': () => ({ hashesDosTestes: { [LEGADO]: hashLegado('e') } }),
    'tdd:portao': tdd,
    'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: ['src/a.js', LEGADO] }),
    'validar:': o => {
      const r = DEFAULTS['validar:'](o);
      // O runner executa casosDoLegado no arquivo do legado, todos com o resultado da execução.
      const comCasoLegado = e => e.teste === 'L1' ? { ...e, casos: casosDoLegado.length, resultadosDosCasos: casosDoLegado.map(nome => ({ nome, resultado: e.resultadosDosCasos[0].resultado })) } : e;
      return { ...r, execucoes: r.execucoes.map(e => comCasoLegado(e.teste === 'L1' && !legadoVerde ? execucao('L1', false) : e)), ...(legadoVerde ? {} : { verde: false }), hashesDosTestes: { [TESTE]: HASH_A, [LEGADO]: hashLegado('f') } };
    },
  };
}

test('issue 229: critério de preservação provado só pelo legado aprovado fecha verde, com a prova rodando na validação', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: cenarioLegado() });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.deepEqual(resultado.tdd.provasLegadas.map(p => [p.teste, p.criterio, p.path]), [['L1', 'C2', LEGADO]]);
  assert.deepEqual(resultado.tdd.preservacoes, [], 'o legado não vira teste congelado do portão');
  assert.ok(!resultado.tdd.paths.includes(LEGADO));
  const portao = chamadas.find(c => c.label === 'tdd:portao');
  assert.match(portao.prompt, /provasLegadas\[\]/);
  assert.deepEqual(portao.opts.schema.properties.provasLegadas.items.properties.criterio.enum, ['C1', 'C2']);
  const vermelho = chamadas.find(c => c.label === 'tdd:vermelho');
  assert.ok(!vermelho.prompt.includes(`node --test ${LEGADO}`), 'a prova legada não é medida no portão');
  const validar = chamadas.find(c => c.label === 'validar:i1');
  assert.ok(validar.prompt.includes(`L1 (critério C2, preservacao): \`node --test ${LEGADO}\``));
  assert.deepEqual(idsDoSchema(validar.opts), ['T1', 'L1']);
  assert.match(chamadas.find(c => c.label.startsWith('impl:')).prompt, /provam critérios de preservação/);
  assert.deepEqual(resultado.tdd.testesLegados.map(t => [t.path, t.hashAntes, t.hashDepois]), [[LEGADO, 'e'.repeat(64), 'f'.repeat(64)]]);
});

test('issue 229: prova legada vermelha na validação é bloqueante e não fecha verde', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: cenarioLegado({ legadoVerde: false }) });
  assert.notEqual(resultado.status, 'verde');
  const findings = resultado.historico.flatMap(h => h.findings);
  assert.ok(findings.some(f => f.origem === 'portao-tdd' && f.arquivo === LEGADO && /Prova legada do critério de preservação ficou vermelha: L1/.test(f.resumo)), JSON.stringify(findings));
});

test('issue 229: critério de reprodução sem teste novo continua bloqueando, com ou sem prova legada', async () => {
  const tipos = { C1: 'reproducao', C2: 'reproducao' };
  const comProva = await rodar({ args: ARGS, overrides: cenarioLegado({ tipos }) });
  assert.equal(comProva.resultado.status, 'bloqueado');
  assert.equal(comProva.resultado.fase, 'TDD');
  assert.equal(comProva.resultado.motivo, 'prova-legada-invalida');
  assert.match(comProva.resultado.detalhe, /C2 é de reprodução/);
  const semProva = await rodar({ args: ARGS, overrides: cenarioLegado({ tipos, tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')] }) }) });
  assert.equal(semProva.resultado.status, 'bloqueado');
  assert.match(semProva.resultado.detalhe, /critérios sem teste executável nem verificacaoComplementar explícita: C2/);
  assert.ok(!semProva.chamadas.some(c => c.label === 'tdd:vermelho'));
});

test('issue 229: legado aprovado para outro critério não prova o critério declarado', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: cenarioLegado({
    ids: ['C1', 'C2', 'C3'], tipos: { C1: 'reproducao', C2: 'preservacao', C3: 'preservacao' }, legados: [aprovacaoLegada('C3')],
    tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C3', 'tests/c3.test.js')], provasLegadas: [provaLegada('C2')] }),
  }) });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'prova-legada-invalida');
  assert.match(resultado.detalhe, new RegExp(`${LEGADO} não é teste legado aprovado na SPEC para C2`));
  assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho'));
});

test('issue 229: verificação complementar declarada pelo operário continua não contando', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: cenarioLegado({
    tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], complementares: [{ criterio: 'C2', verificacao: 'a suíte legada continua verde', motivo: 'só o setup muda' }] }),
  }) });
  assert.equal(resultado.status, 'bloqueado');
  assert.match(resultado.detalhe, /critérios sem teste executável nem verificacaoComplementar explícita: C2/);
  assert.match(resultado.acao, /provasLegadas\[\]/);
});

test('issue 229: prova legada com comando que não roda o arquivo, sem casos ou com comando de outro teste é recusada', async () => {
  for (const [prova, detalhe] of [
    [provaLegada('C2', { comando: 'node --test tests/outro.test.js' }), /comando que não roda o próprio arquivo do legado/],
    [provaLegada('C2', { casosPrevistos: [] }), /casos previstos ausentes/],
  ]) {
    const { resultado } = await rodar({ args: ARGS, overrides: cenarioLegado({ tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [prova] }) }) });
    assert.equal(resultado.status, 'bloqueado', JSON.stringify(prova));
    assert.equal(resultado.motivo, 'prova-legada-invalida');
    assert.match(resultado.detalhe, detalhe);
  }
  // Dois critérios aprovados no mesmo arquivo legado não dividem um exit.
  const { resultado } = await rodar({ args: ARGS, overrides: cenarioLegado({
    ids: ['C1', 'C2', 'C3'], tipos: { C1: 'reproducao', C2: 'preservacao', C3: 'preservacao' },
    legados: [aprovacaoLegada('C2'), { ...aprovacaoLegada('C3'), caso: 'fecha o modal' }],
    tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaLegada('C2'), provaLegada('C3', { casosPrevistos: ['Layout > fecha o modal'] })] }),
  }) });
  assert.equal(resultado.motivo, 'prova-legada-invalida');
  assert.match(resultado.detalhe, /comando repetido entre testes e provas legadas/);
});

test('issue 229: a prova precisa rodar o caso aprovado, um caso não prova dois critérios e provas sozinhas não abrem o portão', async () => {
  const doisCriterios = { ids: ['C1', 'C2', 'C3'], tipos: { C1: 'reproducao', C2: 'preservacao', C3: 'preservacao' },
    legados: [aprovacaoLegada('C2'), { ...aprovacaoLegada('C3'), caso: 'fecha o modal' }] };
  // Outro caso do mesmo arquivo, aprovado para nada, não prova o critério.
  const outroCaso = await rodar({ args: ARGS, overrides: cenarioLegado({ tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaLegada('C2', { comando: `node --test --test-name-pattern=trivial ${LEGADO}`, casosPrevistos: ['trivial'] })] }) }) });
  assert.equal(outroCaso.resultado.motivo, 'prova-legada-invalida');
  assert.match(outroCaso.resultado.detalhe, /casos aprovados na SPEC para C2 fora de casosPrevistos .*renderiza o layout/);
  // O mesmo caso, por comandos diferentes, não vale por C2 e C3.
  const mesmoCaso = await rodar({ args: ARGS, overrides: cenarioLegado({ ...doisCriterios, tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [
    provaLegada('C2', { casosPrevistos: [CASO_LEGADO, 'Layout > fecha o modal'] }),
    provaLegada('C3', { comando: `node --test --test-reporter spec ${LEGADO}`, casosPrevistos: ['Layout > fecha o modal'] }),
  ] }) }) });
  assert.equal(mesmoCaso.resultado.motivo, 'prova-legada-invalida');
  assert.match(mesmoCaso.resultado.detalhe, /caso repetido entre provas legadas: .*fecha o modal/);
  const soProvas = await rodar({ args: ARGS, overrides: cenarioLegado({ ids: ['C2'], tipos: { C2: 'preservacao' }, tdd: () => ({ vermelhoConfirmado: true, testes: [], provasLegadas: [provaLegada('C2')] }) }) });
  assert.equal(soProvas.resultado.status, 'bloqueado');
  assert.equal(soProvas.resultado.motivo, 'prova-legada-invalida');
  assert.match(soProvas.resultado.detalhe, /provas legadas sem nenhum teste da SPEC/);
});

test('issue 229: a auditoria recebe as provas legadas para conferir que a edição do legado não enfraquece asserções', async () => {
  const { chamadas } = await rodar({ args: ARGS, overrides: cenarioLegado() });
  assert.match(chamadas.find(c => c.label.startsWith('ponytail:')).prompt, /Estes legados provam critérios de preservação: .*tests\/legado\.test\.js.*asserção removida, enfraquecida ou contornada/);
});

test('issue 229: unidades do agente diferentes da tabela e legado sem tabela de unidades bloqueiam na Spec', async () => {
  const divergentes = await rodar({ args: ARGS, overrides: cenarioLegado({ unidades: [{ id: 'U1', arquivos: ['src/a.js'] }, { id: 'U2', arquivos: [LEGADO] }] }) });
  assert.equal(divergentes.resultado.status, 'bloqueado');
  assert.equal(divergentes.resultado.fase, 'Spec');
  assert.equal(divergentes.resultado.motivo, 'unidades-divergentes');
  const semTabela = await rodar({ args: ARGS, overrides: cenarioLegado({ unidades: null }) });
  assert.equal(semTabela.resultado.status, 'bloqueado');
  assert.equal(semTabela.resultado.motivo, 'unidades-sem-tabela');
  const legadoForaDaUnidade = await rodar({ args: ARGS, overrides: cenarioLegado({ unidades: [{ id: 'U1', arquivos: ['src/a.js'] }] }) });
  assert.equal(legadoForaDaUnidade.resultado.motivo, 'autorizacao-de-teste-legado-invalida');
});

// Aprovação do arquivo inteiro: coluna Caso "todos", sozinha ou com comentário entre parênteses.
const CASOS_DO_ARQUIVO = [CASO_LEGADO, 'Layout > fecha o modal', 'Layout > mantém a pilha'];
const aprovacaoInteira = (criterio = 'C2', caso = 'todos (só o setup)') => ({ ...aprovacaoLegada(criterio), caso });
const provaInteira = (extra = {}) => provaLegada('C2', { casosPrevistos: CASOS_DO_ARQUIVO, ...extra });

test('issue 229: legado aprovado inteiro (todos) prova o critério de preservação com todos os casos do arquivo', async () => {
  for (const caso of ['todos (só o setup)', 'todos', 'Todos', '`todos` (só o setup)', 'todos (ver (a))']) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: cenarioLegado({ legados: [aprovacaoInteira('C2', caso)], casosDoLegado: CASOS_DO_ARQUIVO,
      tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaInteira()] }) }) });
    assert.equal(resultado.status, 'verde', `${caso}: ${JSON.stringify(resultado.detalhe)}`);
    assert.deepEqual(resultado.tdd.provasLegadas[0].casosPrevistos, CASOS_DO_ARQUIVO);
    assert.match(chamadas.find(c => c.label === 'tdd:portao').prompt, /caso "todos" cobre o arquivo inteiro/);
  }
});

test('issue 229: com o arquivo aprovado inteiro, prova que filtra casos é recusada', async () => {
  for (const comando of [
    `node --test --test-name-pattern=layout ${LEGADO}`,
    `npx jest -t layout ${LEGADO}`,
    `npx vitest run ${LEGADO}:12`,
    `npx vitest run --config vitest.so-um.ts ${LEGADO}`,
    `npx jest --config jest.so-um.js ${LEGADO}`,
    `npx jest -c jest.so-um.js ${LEGADO}`,
    `python -m pytest -k layout ${LEGADO}`,
    `python -m pytest -m rapido ${LEGADO}`,
    `python -m pytest ${LEGADO}::test_layout`,
    `npx mocha --grep layout ${LEGADO}`,
    `npx mocha -r ./test/so-um.cjs ${LEGADO}`,
    `rspec -e layout ${LEGADO}`,
    `rspec ${LEGADO}:12`,
    `python -m unittest ${LEGADO} -k layout`,
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: cenarioLegado({ legados: [aprovacaoInteira()], casosDoLegado: CASOS_DO_ARQUIVO,
      tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaInteira({ comando })] }) }) });
    assert.equal(resultado.status, 'bloqueado', comando);
    assert.equal(resultado.motivo, 'prova-legada-invalida');
    assert.match(resultado.detalhe, /aprovado inteiro \(todos\) para C2: o comando não pode filtrar casos/);
    assert.ok(!chamadas.some(c => c.label === 'tdd:vermelho'));
  }
  // No modo de caso nomeado o filtro continua permitido.
  const nomeado = await rodar({ args: ARGS, overrides: cenarioLegado({ tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaLegada('C2', { comando: `node --test --test-name-pattern=layout ${LEGADO}` })] }) }) });
  assert.equal(nomeado.resultado.status, 'verde', JSON.stringify(nomeado.resultado.detalhe));
});

test('issue 229: com o arquivo aprovado inteiro, caso executado fora de casosPrevistos deixa a validação vermelha', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: cenarioLegado({ legados: [aprovacaoInteira()], casosDoLegado: CASOS_DO_ARQUIVO,
    tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaInteira({ casosPrevistos: CASOS_DO_ARQUIVO.slice(0, 2) })] }) }) });
  assert.notEqual(resultado.status, 'verde');
  const findings = resultado.historico.flatMap(h => h.findings);
  assert.ok(findings.some(f => f.origem === 'portao-tdd' && /L1/.test(`${f.resumo} ${f.cenario}`) && /diverge dos casos previstos/.test(`${f.resumo} ${f.cenario}`)), JSON.stringify(findings));
});

test('issue 229: linha "todos" não convive com caso nomeado do mesmo arquivo para o mesmo critério', async () => {
  const misturado = await rodar({ args: ARGS, overrides: cenarioLegado({ legados: [aprovacaoInteira(), aprovacaoLegada('C2')] }) });
  assert.equal(misturado.resultado.status, 'bloqueado');
  assert.equal(misturado.resultado.fase, 'Spec');
  assert.equal(misturado.resultado.motivo, 'autorizacao-de-teste-legado-invalida');
  assert.match(misturado.resultado.acao, /"todos" aprova o arquivo inteiro para o critério C2/);
  // Caso nomeado de outro arquivo ou de outro critério segue aceito na Spec.
  const outroCriterio = await rodar({ args: ARGS, semResposta: ['tdd:hashes'], overrides: cenarioLegado({ ids: ['C1', 'C2', 'C3'], tipos: { C1: 'reproducao', C2: 'preservacao', C3: 'reproducao' },
    legados: [aprovacaoInteira(), { ...aprovacaoLegada('C3'), caso: 'caso novo ao lado de "fecha o modal"' }], casosDoLegado: CASOS_DO_ARQUIVO,
    tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1'), repro('C3', 'tests/c3.test.js', 'C2')], provasLegadas: [provaInteira()] }) }) });
  // Passa a Spec e a conferência das provas: o portão chega a medir o vermelho.
  assert.ok(outroCriterio.chamadas.some(c => c.label === 'tdd:vermelho'), JSON.stringify(outroCriterio.resultado.detalhe));
  assert.notEqual(outroCriterio.resultado.motivo, 'prova-legada-invalida');
  // Linha "todos" de critério de reprodução segue aceita na Spec e recusada como prova.
  const reproducaoInteira = await rodar({ args: ARGS, overrides: cenarioLegado({ ids: ['C1', 'C2'], tipos: { C1: 'reproducao', C2: 'reproducao' },
    legados: [aprovacaoInteira('C2')], casosDoLegado: CASOS_DO_ARQUIVO,
    tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaInteira()] }) }) });
  assert.equal(reproducaoInteira.resultado.fase, 'TDD');
  assert.equal(reproducaoInteira.resultado.motivo, 'prova-legada-invalida');
  assert.match(reproducaoInteira.resultado.detalhe, /C2 é de reprodução/);
  // Outro critério de preservação no arquivo aprovado inteiro: a mensagem cita a aprovação "todos".
  const doisPreservacao = await rodar({ args: ARGS, overrides: cenarioLegado({ ids: ['C1', 'C2', 'C3'], tipos: { C1: 'reproducao', C2: 'preservacao', C3: 'preservacao' },
    legados: [aprovacaoInteira(), { ...aprovacaoLegada('C3'), caso: 'fecha o modal' }],
    tdd: () => ({ vermelhoConfirmado: true, testes: [repro('C1')], provasLegadas: [provaInteira(), provaLegada('C3', { comando: `node --test --test-name-pattern=fecha ${LEGADO}`, casosPrevistos: ['Layout > fecha o modal'] })] }) }) });
  assert.equal(doisPreservacao.resultado.motivo, 'prova-legada-invalida');
  assert.match(doisPreservacao.resultado.acao, /aprovação "todos", que já cobre todos os casos do arquivo/);
});

test('issue 229: sem tabela de unidades e sem legados, a extração do agente segue como antes', async () => {
  const { resultado, logs } = await rodar({ args: ARGS });
  assert.equal(resultado.status, 'verde');
  assert.ok(logs.some(l => /arquivos das unidades extraídos pelo agente/.test(l)));
});

// 4.0.5: o limite de 400 linhas mede crescimento sobre a base; SPEC e Markdown saem da medição.
const comBase = (inv, baseLines) => ({ ...inv, baseLines });
test('405-L1: legado acima do limite que cresce até 40 linhas vira débito no relatório e não bloqueia nenhuma fase', async () => {
  const medir = (linhas, base) => (o, _c, prompt) => ({ qualityInventory: inventarioLiteral(comBase(inventarioComLinhas(prompt, { 'src/a.js': linhas }), { 'src/a.js': base })) });
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'spec:inventario': medicaoSintetica(medir(450, 450)),
    'validar:': (o, c, prompt) => ({ ...DEFAULTS['validar:'](o), ...medir(490, 450)(o, c, prompt) }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.deepEqual(resultado.quality.debitoDeTamanho, { 'src/a.js': { linhas: 490, linhasNaBase: 450 } });
});
test('405-L2: legado que cresce além da margem, arquivo que cruza o limite e arquivo novo seguem exigindo decisão', async () => {
  for (const [nome, linhas, base, sufixo] of [['cresce 41', 491, 450, '450 na base'], ['cruza o limite', 410, 390, '390 na base'], ['novo', 600, undefined, 'novo ou sem medida na base']]) {
    const inv = prompt => inventarioComLinhas(prompt, { 'src/a.js': linhas });
    const { resultado } = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica((o, _c, prompt) => ({ qualityInventory: base === undefined ? inv(prompt) : comBase(inv(prompt), { 'src/a.js': base }) })) } });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'Spec', nome);
    assert.ok(resultado.detalhe.includes(`src/a.js (${linhas} linhas, ${sufixo})`), `${nome}: ${resultado.detalhe}`);
    assert.equal(resultado.quality.debitoDeTamanho, undefined, nome);
  }
});
test('405-L3: SPEC e Markdown acima de 400 linhas não bloqueiam a fase Spec nem a validação', async () => {
  const grandes = { [SPEC_PATH]: 900, 'docs/guia.md': 900 };
  const medir = (o, _c, prompt) => ({ qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, grandes, prompt.includes('docs/guia.md') ? [] : ['docs/guia.md'])) });
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'spec:inventario': medicaoSintetica(medir),
    'validar:': (o, c, prompt) => ({ ...DEFAULTS['validar:'](o), ...medir(o, c, prompt) }),
  } });
  assert.notEqual(resultado.fase, 'Spec', JSON.stringify(resultado));
  assert.ok(!JSON.stringify(resultado.historico ?? []).includes('decomposição'), JSON.stringify(resultado.historico));
});
test('405-L4: linhas na base divergentes da primeira medida não valem, e o arquivo volta a exigir decisão na validação', async () => {
  const medir = (linhas, base) => (o, _c, prompt) => ({ qualityInventory: inventarioLiteral(comBase(inventarioComLinhas(prompt, { 'src/a.js': linhas }), { 'src/a.js': base })) });
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'spec:inventario': medicaoSintetica(medir(450, 450)),
    'validar:': (o, c, prompt) => ({ ...DEFAULTS['validar:'](o), ...medir(520, 500)(o, c, prompt) }),
  } });
  assert.notEqual(resultado.status, 'verde', JSON.stringify(resultado));
  assert.ok(resultado.historico.some(h => h.findings.some(f => f.origem === 'inventario-quality' && f.arquivo === 'src/a.js')), JSON.stringify(resultado.historico));
});
test('405-L5: baseLines para arquivo fora de files ou abaixo do limite é transcrição e não serve como inventário', async () => {
  for (const [nome, base] of [['fora de files', { 'src/outro.js': 450 }], ['abaixo do limite', { 'src/a.js': 300 }], ['valor negativo', { 'src/a.js': -1 }]]) {
    const linhas = nome === 'abaixo do limite' ? { 'src/a.js': 300 } : { 'src/a.js': 450 };
    const { resultado } = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica((o, _c, prompt) => ({ qualityInventory: comBase(inventarioComLinhas(prompt, linhas), base) })) } });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado)}`);
    assert.match(String(resultado.detalhe), /baseLines/, nome);
  }
});

// 4.0.5: alias de import declarado em importAliases do contrato de qualidade chega ao portão TDD e
// conta como vermelho quando modulo-ausente.mjs o confere na fonte da base; as convenções vão ao portão.
const ALIASES = [{ prefix: '~/', target: 'src', source: 'tsconfig.json' }];
const comImportAliases = (aliases = ALIASES) => ({ 'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), unidades: [{ id: 'U1', arquivos: ARQUIVOS_U1 }], quality: { ...structuredClone(LEGACY_QUALITY), importAliases: aliases } }) });
const saidaComAliases = (modulos, aliases = ALIASES) => compactar({ base: SHA_BASE, teste: TESTE, comando: COMANDO_T1, exitCode: 1, aliases, modulos });
test('405-P1: import por alias declarado e conferido de módulo declarado numa unidade vale como vermelho; o pedido leva --aliases', async () => {
  const modulo = moduloMedido('~/constants', 'src/constants', { tipo: 'alias' });
  let pedido = '';
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: { ...portaoComModulo('~/constants', [modulo], { extra: {
    'tdd:modulo-ausente': (_o, _c, p) => { pedido = p; return comImpressao({ medicoes: [{ id: 'T1', saida: saidaComAliases([modulo]) }] }); } } }), ...comImportAliases() } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.tdd.execucoes[0].moduloCriadoPelaEntrega, true);
  assert.deepEqual(resultado.tdd.execucoes[0].conferenciaDoModulo.modulos[0].resolvido, 'src/constants');
  assert.ok(pedido.includes(`--compacto --aliases '${JSON.stringify(ALIASES)}' '${SHA_BASE}'`), pedido);
  const portao = chamadaUnica(chamadas, 'tdd:portao').prompt;
  assert.ok(portao.includes('~/ → src/ (tsconfig.json)'), 'o portão recebe os aliases declarados');
  assert.ok(portao.includes(JSON.stringify(LEGACY_QUALITY.conventions)), 'o portão recebe as convenções do contrato');
});
test('405-P2: alias não conferido, medição sem a declaração, fora do escopo da fonte ou não declarado continua evidência inválida', async () => {
  const alias = moduloMedido('~/constants', 'src/constants', { tipo: 'alias' });
  const recusado = { ...moduloMedido('~/constants', null, { tipo: 'externo' }), aliasRecusado: '~/: tsconfig.json ausente na base ou ilegível' };
  for (const [nome, extra, saida, padrao] of [
    ['alias que o script não conferiu', comImportAliases(), saidaComAliases([recusado]), /alias que o script não conferiu \(~\/: tsconfig\.json ausente na base/],
    ['medição sem --aliases', comImportAliases(), saidaDoModulo([alias]), /outros aliases/],
    ['resolução divergente', comImportAliases(), saidaComAliases([moduloMedido('~/constants', 'src/outro', { tipo: 'alias' })]), /resolve para src\/constants, não para src\/outro/],
    ['teste fora do diretório da fonte', comImportAliases([{ prefix: '~/', target: 'src', source: 'apps/app/tsconfig.json' }]), saidaComAliases([alias], [{ prefix: '~/', target: 'src', source: 'apps/app/tsconfig.json' }]), /não corresponde a alias de importAliases/],
    ['alias sem declaração no contrato', {}, saidaDoModulo([alias]), /não corresponde a alias de importAliases/],
  ]) {
    const { resultado } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE }, overrides: { ...portaoComModulo('~/constants', [alias], { saida }), ...extra } });
    assert.equal(resultado.motivo, 'evidencia-invalida', `${nome}: ${JSON.stringify(resultado)}`);
    assert.match(resultado.tdd.execucoes[0].conferenciaDoModulo.recusa, padrao, nome);
  }
});
test('405-P3: importAliases fora do formato bloqueia na Spec; sem declaração, o portão manda usar caminho relativo', async () => {
  for (const ruim of [[], [{ prefix: '~', target: 'src', source: 'tsconfig.json' }], [{ prefix: './', target: 'src', source: 'tsconfig.json' }], [{ prefix: '~/', target: '../src', source: 'tsconfig.json' }], [...ALIASES, ...ALIASES], [{ ...ALIASES[0], extra: 1 }]]) {
    const { resultado } = await rodar({ args: ARGS, overrides: comImportAliases(ruim) });
    assert.equal(resultado.status, 'bloqueado', JSON.stringify(ruim));
    assert.match(resultado.detalhe, /importAliases/, JSON.stringify(ruim));
  }
  const { chamadas } = await rodar({ args: { ...ARGS, baseRef: SHA_BASE } });
  assert.match(chamadaUnica(chamadas, 'tdd:portao').prompt, /esta SPEC não declara nenhum, então use caminho relativo/);
});
test('405-L6: débito some quando o arquivo encolhe para o limite; .mdx continua medido', async () => {
  const medir = (linhas, base) => (o, _c, prompt) => ({ qualityInventory: inventarioLiteral(base === undefined ? inventarioComLinhas(prompt, { 'src/a.js': linhas }) : comBase(inventarioComLinhas(prompt, { 'src/a.js': linhas }), { 'src/a.js': base })) });
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'spec:inventario': medicaoSintetica(medir(450, 450)),
    'validar:': (o, c, prompt) => ({ ...DEFAULTS['validar:'](o), ...medir(380)(o, c, prompt) }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.quality.debitoDeTamanho, undefined, 'a medida da validação substitui a da Spec');
  const mdx = await rodar({ args: ARGS, overrides: { 'spec:inventario': medicaoSintetica((o, _c, prompt) => ({ qualityInventory: inventarioComLinhas(prompt, { 'docs/guia.mdx': 900 }, ['docs/guia.mdx']) })) } });
  assert.equal(mdx.resultado.status, 'bloqueado', JSON.stringify(mdx.resultado));
  assert.ok(mdx.resultado.detalhe.includes('docs/guia.mdx (900 linhas'), mdx.resultado.detalhe);
});

// 4.0.6: ensaio do portão (P1 de "odin em código existente"). Passa pela MESMA fase Spec e pelas
// MESMAS conferências da declaração do portão, sem operário do TDD, juntando todos os bloqueios.
const CHAMADAS_DO_ENSAIO = ['spec:ids', 'spec:validar', 'spec:inventario'];
const bloqueioDoEnsaio = (resultado, padrao) => resultado.ensaio.bloqueios.find(b => padrao.test(b.detalhe));
test('406-E1: ensaio sem declaração roda só a fase Spec e termina ensaiado, sem operário do TDD nem execução', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, ensaio: true } });
  assert.equal(resultado.status, 'ensaiado', JSON.stringify(resultado));
  assert.equal(resultado.fase, 'Ensaio');
  assert.deepEqual(resultado.ensaio, { pronto: true, bloqueios: [], aliases: null });
  assert.deepEqual(chamadas.map(c => c.label), CHAMADAS_DO_ENSAIO);
  assert.equal(resultado.tdd, undefined, 'o ensaio não mede vermelho');
});
test('406-E2: declaração planejada válida passa pelas conferências do portão sem chamar o operário nem rodar teste', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, ensaio: { testes: [repro('C1')] } } });
  assert.equal(resultado.status, 'ensaiado', JSON.stringify(resultado));
  assert.equal(resultado.ensaio.pronto, true);
  assert.deepEqual(chamadas.map(c => c.label), CHAMADAS_DO_ENSAIO);
});
test('406-E3: o ensaio devolve todos os bloqueios da declaração de uma vez, onde o run pararia no primeiro', async () => {
  const declaracao = { testes: [repro('C1', '../fora.test.js'), { ...repro('C2'), comando: 'npm test' }], apoio: ['tests/fixtures/'] };
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, ensaio: declaracao }, overrides: specCom(['C1', 'C2', 'C3']) });
  assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
  assert.equal(resultado.fase, 'Ensaio');
  assert.equal(resultado.ensaio.pronto, false);
  assert.equal(resultado.ensaio.bloqueios.length, 4, JSON.stringify(resultado.ensaio.bloqueios));
  for (const padrao of [/referência de teste inválida: \.\.\/fora\.test\.js/, /comando que não roda o próprio arquivo.*\(comando: npm test\)/, /critérios sem teste executável.*: C3$/, /apoio declarado como pasta: tests\/fixtures\//]) {
    assert.ok(bloqueioDoEnsaio(resultado, padrao), `${padrao}: ${JSON.stringify(resultado.ensaio.bloqueios)}`);
  }
  assert.ok(resultado.ensaio.bloqueios.every(b => b.fase === 'TDD' && typeof b.acao === 'string'));
  assert.ok(!chamadas.some(c => c.label.startsWith('tdd:')), 'nenhum agente do portão é chamado');
  const run = await rodar({ args: ARGS, overrides: { ...specCom(['C1', 'C2', 'C3']), 'tdd:portao': () => ({ vermelhoConfirmado: true, ...declaracao }) } });
  assert.equal(run.resultado.status, 'bloqueado');
  assert.match(run.resultado.detalhe, /referência de teste inválida/, 'o run real continua parando no primeiro');
});
test('406-E4: cada bloqueio do portão aparece no ensaio com a mesma ação: o ensaio e o run usam a mesma conferência', async () => {
  const casoA = repro('C1', TESTE, 'a');
  for (const [nome, decl, extra = {}, semResposta = []] of [
    ['comando sem vínculo', { testes: [{ ...repro('C1'), comando: 'npm test' }] }],
    ['caso repetido', { testes: [casoA, { ...casoA, comando: `node --test --test-name-pattern=outro ${TESTE}` }] }],
    ['comando repetido', { testes: [casoA, { ...repro('C1', TESTE, 'b'), comando: casoA.comando }] }],
    ['tipo divergente', { testes: [controle('C1')] }, {}, ['recoleta:tipos:tdd']],
    ['critério sem teste', { testes: [repro('C1')] }, specCom(['C1', 'C2'])],
    ['apoio como pasta', { testes: [repro('C1')], apoio: ['tests/fixtures/'] }],
    ['apoio em arquivo de unidade', { testes: [repro('C1')], apoio: ['src/a.js'] }],
    ['prova legada de critério de reprodução', { testes: [repro('C1')], provasLegadas: [provaLegada('C1')] }, cenarioLegado({ legados: [aprovacaoLegada('C1')] })],
  ]) {
    const run = await rodar({ args: ARGS, overrides: { ...extra, 'tdd:portao': () => ({ vermelhoConfirmado: true, ...decl }) }, semResposta });
    assert.equal(run.resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(run.resultado)}`);
    assert.equal(run.resultado.fase, 'TDD', nome);
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, ensaio: decl }, overrides: extra });
    assert.equal(resultado.fase, 'Ensaio', `${nome}: ${JSON.stringify(resultado)}`);
    const espelho = resultado.ensaio.bloqueios.find(b => b.acao === run.resultado.acao);
    assert.ok(espelho, `${nome}: ${JSON.stringify(resultado.ensaio.bloqueios)} sem a ação ${run.resultado.acao}`);
    assert.equal(espelho.motivo ?? null, run.resultado.motivo ?? null, nome);
    assert.equal(espelho.detalhe.slice(0, 30), run.resultado.detalhe.slice(0, 30), nome);
    assert.ok(!chamadas.some(c => c.label.startsWith('tdd:') || c.label.startsWith('recoleta:')), `${nome}: o ensaio não chama o portão nem recoleta`);
  }
});
test('406-E5: bloqueios independentes da fase Spec saem juntos no ensaio, e o que para a fase Spec entra na mesma lista', async () => {
  const { resultado } = await rodar({ args: { ...ARGS, ensaio: true }, overrides: {
    ...cenarioLegado(),
    'spec:inventario': medicaoSintetica((o, _c, prompt) => ({ qualityInventory: inventarioComLinhas(prompt, { 'src/a.js': 600 }) })),
    'spec:hashes-legados': () => ({ hashesDosTestes: { [LEGADO]: 'ausente' } }),
  } });
  assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
  assert.deepEqual(resultado.ensaio.bloqueios.map(b => b.fase), ['Spec', 'Spec'], JSON.stringify(resultado.ensaio.bloqueios));
  assert.ok(bloqueioDoEnsaio(resultado, /src\/a\.js \(600 linhas, novo ou sem medida na base\)/));
  assert.equal(resultado.ensaio.bloqueios[1].motivo, 'teste-legado-inexistente-na-base');
  const parado = await rodar({ args: { ...ARGS, ensaio: true }, overrides: { 'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), ok: false, motivo: 'unidades sobrepostas' }) } });
  assert.equal(parado.resultado.fase, 'Spec');
  assert.deepEqual(parado.resultado.ensaio.bloqueios, [{ fase: 'Spec', detalhe: 'unidades sobrepostas', acao: parado.resultado.acao }]);
  assert.equal(parado.resultado.ensaio.pronto, false);
});
test('406-E6: o ensaio confere os aliases de importAliases na fonte da base, com conferência amarrada ao pedido', async () => {
  const TSCONFIG = JSON.stringify({ compilerOptions: { paths: { '~/*': ['./src/*'] } } });
  const conferido = conferirAliasesNaBase(SHA_ORIGEM_FIXTURE, ALIASES, () => TSCONFIG);
  let pedido = '';
  const ok = await rodar({ args: { ...ARGS, ensaio: true }, overrides: { ...comImportAliases(), 'ensaio:aliases': (_o, _c, p) => { pedido = p; return { conferenciaDosAliases: conferido }; } } });
  assert.equal(ok.resultado.status, 'ensaiado', JSON.stringify(ok.resultado));
  assert.deepEqual(ok.resultado.ensaio.aliases, [{ prefix: '~/', motivo: '' }]);
  assert.ok(pedido.includes(`--conferir-aliases '${JSON.stringify(ALIASES)}' '${SHA_ORIGEM_FIXTURE}'`), pedido);
  const semFonte = conferirAliasesNaBase(SHA_ORIGEM_FIXTURE, ALIASES, () => { throw new Error('ausente'); });
  const recusado = await rodar({ args: { ...ARGS, ensaio: true }, overrides: { ...comImportAliases(), 'ensaio:aliases': () => ({ conferenciaDosAliases: semFonte }) } });
  assert.equal(recusado.resultado.status, 'bloqueado');
  assert.deepEqual(recusado.resultado.ensaio.bloqueios.map(b => [b.fase, b.motivo]), [['Ensaio', 'alias-nao-conferido']]);
  assert.match(recusado.resultado.ensaio.bloqueios[0].detalhe, /importAliases ~\/: tsconfig\.json ausente na base ou ilegível/);
  for (const adulterado of [{ ...conferido, aliases: [{ prefix: '~/', motivo: '' }, { prefix: '@/', motivo: '' }] }, { ...semFonte, aliases: [{ prefix: '~/', motivo: '' }] }, { ...conferido, conferencia: '00000000' }]) {
    const r = await rodar({ args: { ...ARGS, ensaio: true }, overrides: { ...comImportAliases(), 'ensaio:aliases': () => ({ conferenciaDosAliases: adulterado }) } });
    assert.deepEqual(r.resultado.ensaio.bloqueios.map(b => b.motivo), ['aliases-sem-conferencia'], JSON.stringify(adulterado));
  }
});
test('406-E7: ensaio fora do formato é erro de args antes de qualquer agente', async () => {
  for (const ruim of [null, 0, 'sim', { testes: 'x' }, { outro: [] }, { apoio: [] }, { testes: [{ criterio: 'C1', path: TESTE }] }, { testes: [{ ...repro('C1'), extra: 1 }] }, { testes: [{ ...repro('C1'), path: 3 }] }, { testes: [repro('C1')], provasLegadas: [{}] }]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, ensaio: ruim } });
    assert.equal(resultado.status, 'erro', JSON.stringify(ruim));
    assert.equal(resultado.fase, 'Args', JSON.stringify(ruim));
    assert.match(resultado.detalhe, /ensaio/, JSON.stringify(ruim));
    assert.equal(chamadas.length, 0, JSON.stringify(ruim));
    // Quem pediu ensaio recebe sempre o campo, mesmo quando o erro de Args vem antes do ensaio começar.
    assert.equal(resultado.ensaio?.pronto, false, JSON.stringify(ruim));
    assert.match(resultado.ensaio.bloqueios[0].detalhe, /ensaio malformado/, JSON.stringify(ruim));
  }
  const outroArg = await rodar({ args: { ...ARGS, ensaio: true, autorizacoesTdd: 'x' } });
  assert.equal(outroArg.resultado.fase, 'Args');
  assert.equal(outroArg.resultado.ensaio.bloqueios.length, 1, JSON.stringify(outroArg.resultado));
  assert.equal(outroArg.resultado.ensaio.bloqueios[0].fase, 'Args');
  const { resultado } = await rodar({ args: { ...ARGS, ensaio: false } });
  assert.equal(resultado.status, 'verde', 'ensaio: false é o run real');
  assert.equal(resultado.ensaio, undefined);
});
test('406-E8: teste recusado por outro motivo continua contando para o tipo do critério no ensaio', async () => {
  // Sem isso, o controle que sobra no critério de reprodução acusaria tipo divergente que a declaração não tem.
  for (const recusado of [{ ...repro('C1'), comando: 'npm test' }, { ...repro('C1'), casosPrevistos: 'x' }, { ...repro('C1'), comando: `node --test \`x\` ${TESTE}` }]) {
    const declaracao = { testes: [recusado, controle('C1', TESTE, 'ctl')] };
    const { resultado } = await rodar({ args: { ...ARGS, ensaio: declaracao } });
    assert.equal(resultado.status, 'bloqueado', JSON.stringify(resultado));
    assert.equal(resultado.ensaio.bloqueios.length, 1, JSON.stringify(resultado.ensaio.bloqueios));
    assert.ok(!resultado.ensaio.bloqueios.some(b => b.motivo === 'tipo-divergente'), JSON.stringify(resultado.ensaio.bloqueios));
  }
  // O tipo divergente de verdade continua aparecendo ao lado da recusa de outro critério.
  const { resultado } = await rodar({ args: { ...ARGS, ensaio: { testes: [{ ...repro('C1'), comando: 'npm test' }, controle('C2')] } }, overrides: specCom(['C1', 'C2']) });
  assert.deepEqual(resultado.ensaio.bloqueios.map(b => b.motivo ?? null).sort(), [null, 'tipo-divergente'], JSON.stringify(resultado.ensaio.bloqueios));
});

// ── odin 4.0.7 (P5): controle de preservação em arquivo de teste existente ───────────────────────
// O controle legado sai da medida git que o portão já coleta (inspecionar-git.mjs alteracoes contra a
// baseRef): arquivo fora de alterados e de adicionados é teste da base que a entrega não mexeu.
const CONTROLE_LEGADO = 'tests/legado-ctrl.test.js';
const alteracoesDaBase = ({ alterados = [TESTE], adicionados = [TESTE], comparadoCom = SHA_ORIGEM_FIXTURE, ...resto } = {}) => ({ comparadoCom, sha: SHA_ORIGEM_FIXTURE, alterados, adicionados, ...resto });
const cenarioControleLegado = (alteracoes = alteracoesDaBase()) => {
  const hashes = () => hashesLiterais({ [TESTE]: HASH_A, [CONTROLE_LEGADO]: hashDeApoio(CONTROLE_LEGADO, 'e') });
  return {
    ...specCom(['C1', 'C2'], preserva('C2')),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2', CONTROLE_LEGADO)] }),
    'tdd:vermelho': o => ({ ...vermelhoCom([false], [true])(o), hashesDosTestes: hashes(), alteracoes }),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: hashes() }),
  };
};
const marcados = resultado => resultado.tdd.preservacoes.filter(p => p.controleLegado).map(p => p.path);

test('407-P1: arquivo de teste da base que a entrega não alterou vale como controle de preservação e é marcado no relatório', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: cenarioControleLegado() });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.deepEqual(marcados(resultado), [CONTROLE_LEGADO]);
  assert.deepEqual(resultado.tdd.preservacoes.map(p => p.path), [CONTROLE_LEGADO]);
  assert.ok(chamadas.filter(c => c.label.startsWith('validar:')).every(c => c.prompt.includes(CONTROLE_LEGADO)), 'o controle legado roda em cada validação');
  // Sem chamada nova: a medida é a das alterações que o portão já coleta.
  assert.ok(!chamadas.some(c => /controles-legados/.test(c.label)), rotulosDe(chamadas).join(', '));
  // Continua na revisão: intacto, o diff dele é vazio, e uma transcrição errada não o esconde.
  assert.ok(chamadas.filter(c => c.label.startsWith('rev:')).every(c => c.prompt.includes(CONTROLE_LEGADO)));
});

test('407-P2: controle em arquivo novo ou alterado desde a base segue como antes, sem marca nem bloqueio', async () => {
  for (const [nome, alteracoes] of [
    ['alterado', alteracoesDaBase({ alterados: [TESTE, CONTROLE_LEGADO] })],
    ['novo', alteracoesDaBase({ alterados: [TESTE, CONTROLE_LEGADO], adicionados: [TESTE, CONTROLE_LEGADO] })],
    ['novo sem diff', alteracoesDaBase({ adicionados: [TESTE, CONTROLE_LEGADO] })],
    ['path com ./', alteracoesDaBase({ alterados: [TESTE, `./${CONTROLE_LEGADO}`] })],
  ]) {
    const { resultado } = await rodar({ args: ARGS, overrides: cenarioControleLegado(alteracoes) });
    assert.equal(resultado.status, 'verde', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.deepEqual(marcados(resultado), [], nome);
  }
});

test('407-P3: sem a medida das alterações contra a baseRef nenhum controle é marcado', async () => {
  for (const [nome, alteracoes] of [
    ['contra HEAD', alteracoesDaBase({ comparadoCom: 'HEAD' })],
    ['outra base', alteracoesDaBase({ comparadoCom: 'e'.repeat(40) })],
    ['helper falhou', alteracoesDaBase({ alterados: [], adicionados: [], erro: 'git falhou' })],
    ['sem listas', { comparadoCom: SHA_ORIGEM_FIXTURE }],
  ]) {
    const { resultado } = await rodar({ args: ARGS, overrides: cenarioControleLegado(alteracoes) });
    assert.notEqual(resultado.status, 'erro', `${nome}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.deepEqual(resultado.tdd?.preservacoes?.filter(p => p.controleLegado) ?? [], [], nome);
  }
});

// ── odin 4.0.9 (P7): caso novo em arquivo de teste que já existe na base ─────────────────────────
// A medida vem de inspecionar-git.mjs acrescimos, pedida na mesma execução independente do portão:
// arquivo da base só pode ganhar linhas, sem marca de foco ou pulo. Os casos da base seguem legado
// para a auditoria, mesmo com o arquivo congelado como teste da SPEC.
const medidaDaBase = (medida = {}) => (o, _c, prompt) => ({ ...vermelhoCom([false])(o), acrescimos: acrescimosDoPedido(prompt, { [TESTE]: { naBase: true, acrescentadas: 4, ...medida } }) });
const PEDIDO_ACRESCIMOS = `inspecionar-git.mjs' acrescimos '${JSON.stringify([TESTE])}' '${SHA_ORIGEM_FIXTURE}'`;

test('409-A1: reprodução acrescentada a um teste da base que só ganhou linhas segue verde e fica listada para a auditoria', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': medidaDaBase() } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.deepEqual(resultado.tdd.arquivosDaBaseComCasosNovos, [TESTE]);
  const prompt = c => chamadas.find(x => x.label === c).prompt;
  assert.ok(prompt('tdd:vermelho').includes(PEDIDO_ACRESCIMOS), 'a medida roda na execução independente, contra a baseRef');
  assert.match(prompt('tdd:portao'), /só acrescente casos/);
  assert.ok(chamadas.filter(c => c.label.startsWith('ponytail:')).every(c => c.prompt.includes('ganharam casos no portão') && c.prompt.includes(TESTE)));
  assert.ok(!chamadas.some(c => c.label === 'recoleta:acrescimos:tdd'), 'medida conferida não pede recoleta');
});

test('409-A2: teste da SPEC fora da base não entra na lista, e controle legado intacto também não', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.deepEqual(resultado.tdd.arquivosDaBaseComCasosNovos, []);
  assert.ok(chamadas.filter(c => c.label.startsWith('ponytail:')).every(c => !c.prompt.includes('ganharam casos no portão')));
  const cenario = cenarioControleLegado();
  const base = cenario['tdd:vermelho'];
  cenario['tdd:vermelho'] = (o, c, prompt) => ({ ...base(o), acrescimos: acrescimosDoPedido(prompt, { [CONTROLE_LEGADO]: { naBase: true } }) });
  const legado = await rodar({ args: ARGS, overrides: cenario });
  assert.equal(legado.resultado.status, 'verde', JSON.stringify(legado.resultado.detalhe ?? legado.resultado));
  assert.deepEqual(marcados(legado.resultado), [CONTROLE_LEGADO]);
  assert.deepEqual(legado.resultado.tdd.arquivosDaBaseComCasosNovos, []);
  // A lista sai do que o script mediu, não da medida de alterações: sem ela, o controle intacto segue fora.
  const semAlteracoes = cenarioControleLegado(alteracoesDaBase({ comparadoCom: 'HEAD' }));
  const semBase = semAlteracoes['tdd:vermelho'];
  semAlteracoes['tdd:vermelho'] = (o, c, prompt) => ({ ...semBase(o), acrescimos: acrescimosDoPedido(prompt, { [CONTROLE_LEGADO]: { naBase: true } }) });
  const indeterminado = await rodar({ args: ARGS, overrides: semAlteracoes });
  assert.equal(indeterminado.resultado.status, 'verde', JSON.stringify(indeterminado.resultado.detalhe ?? indeterminado.resultado));
  assert.deepEqual(indeterminado.resultado.tdd.arquivosDaBaseComCasosNovos, []);
});

test('409-A3: linha da base alterada ou marca de foco ou pulo acrescentada bloqueia o portão antes da implementação', async () => {
  for (const [nome, medida, texto] of [
    ['linha alterada', { removidas: 2, primeiraAusente: 7 }, /2 linha\(s\) da base .*linha 7 da base/],
    ['marca acrescentada', { marcas: ['.only'] }, /marca de foco ou pulo acrescentada: \.only/],
    ['as duas', { removidas: 1, primeiraAusente: 3, marcas: ['xfail', 'pytestmark'] }, /linha 3 da base.*xfail, pytestmark/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': medidaDaBase(medida) } });
    assert.equal(resultado.status, 'bloqueado', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'TDD', nome);
    assert.equal(resultado.motivo, 'teste-da-base-alterado', nome);
    assert.match(resultado.detalhe, texto, nome);
    assert.match(resultado.acao, /tabela de testes existentes/, nome);
    assert.ok(resultado.tdd, `${nome}: o bloqueio leva o relatório do portão`);
    assert.ok(!chamadas.some(c => c.label.startsWith('impl:')), `${nome}: nada implementado`);
  }
});

test('409-A4: medida de acréscimos ausente ou mal transcrita pede uma recoleta; sem conferir, o portão para com erro', async () => {
  const certo = prompt => acrescimosDoPedido(prompt);
  const ruins = {
    ausente: () => undefined,
    'conferência trocada': prompt => { const r = certo(prompt); r.arquivos[0].conferencia = '00000000'; return r; },
    'outra base': prompt => ({ ...certo(prompt), comparadoCom: 'HEAD' }),
    'arquivo faltando': prompt => ({ ...certo(prompt), arquivos: [] }),
    'arquivo fora da lista': prompt => { const r = certo(prompt); r.arquivos.push(itemDeAcrescimo('tests/outro.test.js', r.sha)); return r; },
    'número trocado': prompt => { const r = certo(prompt); r.arquivos[0].removidas = 1; return r; },
    // Conferência coerente com o sha abreviado: só a exigência do sha completo o recusa.
    'sha abreviado': prompt => { const r = certo(prompt), sha = r.sha.slice(0, 12); return { ...r, sha, arquivos: r.arquivos.map(a => itemDeAcrescimo(a.path, sha)) }; },
  };
  for (const [nome, gerar] of Object.entries(ruins)) {
    const vermelho = (o, _c, prompt) => ({ ...vermelhoCom([false])(o), acrescimos: gerar(prompt) });
    // A recoleta conferida salva o run.
    const salvo = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': vermelho, 'recoleta:acrescimos:tdd': (_o, c) => ({ acrescimos: certo(c.find(x => x.label === 'tdd:vermelho').prompt) }) } });
    assert.equal(salvo.resultado.status, 'verde', `${nome}: ${JSON.stringify(salvo.resultado.detalhe ?? salvo.resultado)}`);
    assert.equal(salvo.chamadas.filter(c => c.label === 'recoleta:acrescimos:tdd').length, 1, nome);
    // Recoleta que também não confere: erro, sem implementação.
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'tdd:vermelho': vermelho, 'recoleta:acrescimos:tdd': (_o, c) => ({ acrescimos: gerar(c.find(x => x.label === 'tdd:vermelho').prompt) ?? null }) } });
    assert.equal(resultado.status, 'erro', `${nome}: ${JSON.stringify(resultado)}`);
    assert.equal(resultado.fase, 'TDD', nome);
    assert.equal(resultado.campo, 'acrescimos', nome);
    assert.ok(!chamadas.some(c => c.label.startsWith('impl:')), `${nome}: nada implementado`);
  }
});

test('409-A5: edição de caso da base num teste que ganhou casos, apontada pela auditoria, escala em vez de virar pendência', async () => {
  const achado = { arquivo: TESTE, oQue: 'return inserido no corpo do caso soma', testeLegado: { path: TESTE, caso: 'soma', criterio: '' } };
  const overrides = naBase => ({
    'tdd:vermelho': naBase ? medidaDaBase() : vermelhoCom([false]),
    'ponytail:': o => ({ ...DEFAULTS['ponytail:'](o), forasDeEscopo: [achado] }),
    'legados:auditoria:': () => ({ hashesDosTestes: hashesLiterais({ [TESTE]: hashDeApoio(TESTE, 'b') }) }),
  });
  const { resultado } = await rodar({ args: ARGS, overrides: overrides(true) });
  assert.equal(resultado.status, 'escalado', JSON.stringify(resultado));
  assert.equal(resultado.fase, 'Auditar');
  assert.equal(resultado.motivo, 'teste-legado-editado-sem-aprovacao');
  assert.deepEqual(resultado.detalhe.map(f => f.testeLegado), [achado.testeLegado]);
  // Teste novo da SPEC, fora da base: o arquivo inteiro é do portão, e o achado segue como pendência.
  const novo = await rodar({ args: ARGS, overrides: overrides(false), semResposta: ['legados:auditoria:i1'] });
  assert.notEqual(novo.resultado.status, 'escalado', JSON.stringify(novo.resultado));
  assert.ok(!novo.chamadas.some(c => c.label.startsWith('legados:auditoria')));
});

// 4.0.10, revisão adversarial: cada guarda nova tem um caso que a vê rodando.
test('4.0.10: verde=false com só a falha do inventário não vira verde se a recoleta traz falha do projeto, nem se a recoleta só repete o inventário', async () => {
  let vez = 0;
  const projeto = await rodar({ args: ARGS, overrides: {
    'recoleta:falhas:': () => ({ falhas: [FALHA_FUNCIONAL] }),
    'validar:': o => vez++ === 0 ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_DO_INVENTARIO] } : DEFAULTS['validar:'](o) } });
  assert.equal(projeto.resultado.iteracoes, 2, 'a falha do projeto trazida pela recoleta volta ao operário');
  assert.match(projeto.chamadas.filter(c => c.label.startsWith('impl:'))[1].prompt, /soma errada em 2 \+ 2/);
  // A recoleta que só repete o inventário reexecutou as validações sem falha do projeto: a lista filtrada é vazia.
  const repetida = await rodar({ args: ARGS, overrides: {
    'recoleta:falhas:': () => ({ falhas: [FALHA_DO_INVENTARIO] }),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_DO_INVENTARIO] }) } });
  assert.equal(repetida.resultado.status, 'verde', JSON.stringify(repetida.resultado.detalhe ?? repetida.resultado));
  assert.equal(repetida.resultado.iteracoes, 1);
  // Sem a recoleta (agente que não responde), o vermelho declarado não vira verde.
  const semRecoleta = await rodar({ args: ARGS, semResposta: ['recoleta:falhas:i1'], overrides: {
    'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_DO_INVENTARIO] }) } });
  assert.notEqual(semRecoleta.resultado.status, 'verde', JSON.stringify(semRecoleta.resultado));
});

test('4.0.10: falha do inventário escrita de outro jeito sai das falhas do projeto; comando do projeto prefixado que contém o aprovado fica', async () => {
  const entreParenteses = { ...FALHA_DO_INVENTARIO, comando: 'inventário de qualidade (inspecionar-git.mjs)' };
  const viaHashes = { ...FALHA_DO_INVENTARIO, comando: "node '/plugin/scripts/hashes-testes.mjs' '[\"tests/a.test.js\"]'" };
  for (const falha of [entreParenteses, viaHashes]) {
    const { resultado } = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), falhas: [falha] }) } });
    assert.equal(resultado.status, 'verde', `${falha.comando}: ${JSON.stringify(resultado.detalhe ?? resultado)}`);
    assert.equal(resultado.iteracoes, 1, falha.comando);
    assert.deepEqual(resultado.quality.iterations[0].evidenceFailures, [{ comando: falha.comando, resumo: falha.resumo }]);
  }
  const aprovado = 'node scripts/inspecionar-git.mjs --self-test';
  const prefixado = { ...FALHA_FUNCIONAL, comando: `cd pacote && ${aprovado}` };
  let vez = 0;
  const { resultado } = await rodar({ args: { ...ARGS, validacoes: [aprovado] }, overrides: {
    'recoleta:falhas:': () => ({ falhas: [{ ...FALHA_FUNCIONAL, comando: aprovado }] }),
    'validar:': o => vez++ === 0 ? { ...DEFAULTS['validar:'](o), verde: false, falhas: [prefixado] } : DEFAULTS['validar:'](o) } });
  assert.equal(resultado.iteracoes, 2, 'a validação aprovada do projeto continua falha do projeto');
  assert.equal(resultado.quality.iterations[0].evidenceFailures, undefined);
});

test('4.0.10: naRaiz que aponta o arquivo de pendências é erro nomeando o par', async () => {
  const par = { requested: 'pendencias.md', path: 'docs/pendencias.md' };
  const { resultado } = await rodar({ args: { ...ARGS, pendenciasPath: 'docs/pendencias.md' }, overrides: { 'impl:': implRelata('src/a.js', 'pendencias.md'),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: comNaRaiz(['src/a.js', 'docs/pendencias.md', TESTE, 'docs/plans/spec.md'], [par]) }) } });
  assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
  assert.equal(resultado.fase, 'Validar');
  assert.ok(JSON.stringify(resultado.detalhe).includes('naRaiz: pendencias.md -> docs/pendencias.md (o nome na raiz é o arquivo de pendências)'), JSON.stringify(resultado.detalhe));
});

test('4.0.10: naRaiz que aponta um não rastreado anterior ao run não reescreve o relato: volta ao operário citando o nome', async () => {
  const anterior = 'apps/m/feat/use.js';
  let vezImpl = 0, vezVal = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'spec:inventario': medicaoSintetica((_o, _c, p) => ({ qualityInventory: { ...inventarioDoPedido(p), uninspected: [anterior], untrackedHashes: { [anterior]: hashDeApoio(anterior) } } })),
    'impl:': () => implRelata('src/a.js', vezImpl++ === 0 ? 'feat/use.js' : 'src/a.js')(),
    'validar:': o => vezVal++ === 0
      ? { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ ...INVENTARIO_COM('src/a.js', anterior, TESTE, 'docs/plans/spec.md'), naRaiz: [NA_RAIZ] }) }
      : { ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ ...INVENTARIO_COM('src/a.js', TESTE, 'docs/plans/spec.md'), uninspected: [anterior], untrackedHashes: { [anterior]: hashDeApoio(anterior) } }) },
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe ?? resultado));
  assert.equal(resultado.iteracoes, 2, 'o relato volta ao operário');
  assert.equal(resultado.quality.iterations[0].pathsFromRoot, undefined, 'nada reescrito');
  const correcao = chamadas.filter(c => c.label.startsWith('impl:'))[1].prompt;
  assert.ok(correcao.includes(`terminam em feat/use.js: ${anterior}`), correcao);
  assert.ok(!comandoDiff(promptDe(chamadas, 'ponytail:i1')).includes(`"${anterior}"`), 'o arquivo anterior não entra no diff da auditoria');
});

test('4.0.10: com teste da SPEC vermelho ou recusa global do script, o erro do inventário não vira inventario-do-harness por engano e não inventa caminho', async () => {
  const inventarioComErro = () => inventarioLiteral({ files: ['src/a.js', TESTE, 'docs/plans/spec.md'].map(linhaInventario), uninspected: ['outro/z.js'], errors: ['outro/z.js: arquivo não regular: outro/z.js'] });
  const specVermelha = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), execucoes: idsDoSchema(o).map(t => execucao(t, false, 'assercao')), qualityInventory: inventarioComErro() }) } });
  assert.notEqual(specVermelha.resultado.motivo, 'inventario-do-harness', JSON.stringify(specVermelha.resultado));
  const MSG = 'flag Git skip-worktree ou assume-unchanged no índice: src/a.js';
  const global = await rodar({ args: ARGS, overrides: { 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: [], uninspected: [], errors: [MSG] }) }) } });
  assert.equal(global.resultado.motivo, 'inventario-do-harness', JSON.stringify(global.resultado));
  assert.deepEqual(global.resultado.caminhos, []);
  assert.ok(global.resultado.detalhe[0].includes(`O script recusou a medição inteira: ${MSG}.`), global.resultado.detalhe[0]);
  assert.match(global.resultado.acao, /git update-index --no-skip-worktree/);
});


test('ensaio de preservação antecipa sem-vermelho e aponta só os controles descobertos, sem entrar no TDD', async () => {
  const overrides = specCom(['C1', 'C2'], preserva('C1', 'C2'));
  for (const ensaio of [true, { testes: [controle('C1'), controle('C2')] }]) {
    for (const args of [ARGS, { ...MAX, autorizacoesTdd: [AUT] }]) {
      const { resultado, chamadas } = await rodar({ args: { ...args, ensaio }, overrides });
      assert.deepEqual(chamadas.map(c => c.label), CHAMADAS_DO_ENSAIO);
      assert.equal(resultado.ensaio.pronto, false);
      assert.deepEqual(resultado.ensaio.bloqueios.map(b => b.motivo), ['sem-vermelho']);
      const [b] = resultado.ensaio.bloqueios;
      assert.match(b.detalhe, /C2/);
      assert.equal(b.detalhe.includes('C1'), !args.autorizacoesTdd);
      assert.match(b.acao, /refatora/i);
      assert.match(b.acao, /autorizacoesTdd/);
    }
  }
});

test('ensaio de preservação aceita escopo coberto e suíte mista sem dispensar a medição real', async () => {
  for (const ensaio of [true, { testes: [controle('C1')] }]) {
    for (const args of [{ ...MAX, autorizacoesTdd: [AUT] }, { ...MAX, rebaselineTdd: REB }]) {
      const { resultado } = await rodar({ args: { ...args, ensaio }, overrides: specCom(['C1'], preserva('C1')) });
      assert.equal(resultado.status, 'ensaiado', JSON.stringify(resultado.ensaio));
    }
  }
  const { resultado } = await rodar({ args: { ...ARGS, ensaio: { testes: [controle('C1'), repro('C2')] } },
    overrides: specCom(['C1', 'C2'], preserva('C1')) });
  assert.equal(resultado.ensaio.pronto, true, JSON.stringify(resultado.ensaio));
});

test('ensaio de preservação distingue prova legada isolada, controle autorizado e conferência manual', async () => {
  const semPlano = (overrides, args = ARGS) => rodar({ args: { ...args, ensaio: true }, overrides });
  const legado = await semPlano(cenarioLegado({ ids: ['C2'], tipos: preserva('C2') }));
  assert.deepEqual(legado.resultado.ensaio.bloqueios.map(b => b.motivo), ['sem-vermelho']);
  const coberto = await semPlano(cenarioLegado({ tipos: preserva('C1', 'C2') }), { ...MAX, autorizacoesTdd: [AUT] });
  assert.equal(coberto.resultado.status, 'ensaiado', JSON.stringify(coberto.resultado.ensaio));
  const manual = await semPlano({ 'spec:ids': () => ({ ok: true, ids: ['C1'], erros: [],
    verificacoesComplementares: { C1: 'revisar a tela' }, tipos: preserva('C1') }) });
  assert.equal(manual.resultado.status, 'ensaiado', JSON.stringify(manual.resultado.ensaio));
});

test('custo do Loop inclui uma recoleta de relato por unidade em cada rodada autorizada, até o teto ampliado', () => {
  const duas = estimar({ perfil: 'balanceado', unidades: 2, testesExecutaveis: true, iteracoes: 5, rodadasExtras: 2 });
  assert.equal(duas.limiteIteracoes, 5);
  assert.equal(duas.tetoAteTresIteracoesComConsultas, 51);
  // Seis chamadas fixas. Por rodada, seis normais, oito nas consultas, uma medição e duas recoletas.
  assert.equal(duas.tetoComRodadasExtras, 91);
  assert.equal(duas.piso, 36);
  assert.equal(duas.chamadasAoFecharNaIteracao, 37);
  const uma = estimar({ perfil: 'economico', unidades: 1, testesExecutaveis: false, iteracoes: 1, rodadasExtras: 1 });
  assert.equal(uma.limiteIteracoes, 4);
  assert.equal(uma.tetoAteTresIteracoesComConsultas, 28);
  assert.equal(uma.tetoComRodadasExtras, 40);
  assert.equal(uma.chamadasAoFecharNaIteracao, 8);
});

test('custo do Loop preserva o orçamento sem extensão e recusa extrapolar o número de rodadas extras', () => {
  const plano = { perfil: 'economico', unidades: 1, testesExecutaveis: true, iteracoes: 3 };
  const normal = estimar(plano);
  assert.deepEqual(estimar({ ...plano, rodadasExtras: 0 }), normal);
  assert.ok(!Object.hasOwn(normal, 'limiteIteracoes'));
  assert.ok(!Object.hasOwn(normal, 'tetoComRodadasExtras'));
  for (const rodadasExtras of [-1, 0.5, 3, '2', true, null]) {
    assert.throws(() => estimar({ ...plano, rodadasExtras }), /rodadasExtras/);
  }
  assert.throws(() => estimar({ ...plano, iteracoes: 4 }), /iterações/);
  assert.throws(() => estimar({ ...plano, rodadasExtras: 1, iteracoes: 5 }), /iterações/);
  assert.throws(() => estimar({ ...plano, rodadasExtras: 2, iteracoes: 6 }), /iterações/);
});

const COM_AUTONOMIA = { ...ARGS, rodadasExtras: 2 };
const ACHADO_LOCAL = { ...LENTE_C1, confianca: 'confirmado' };
const SEM_RELATO = () => ({ ...DEFAULTS['impl:'](), escada: [], semCriacao: false });
const IMPRESSAO_NAO_VEM = { 'recoleta:impressao:': () => ({ impressaoWorktree: 'crc-incorreto' }) };

test('autonomia: só aceita o orçamento de zero a duas rodadas antes de chamar agentes', async () => {
  for (const rodadasExtras of [null, true, '2', -1, 0.5, 3]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, rodadasExtras } });
    assert.equal(resultado.fase, 'Args');
    assert.equal(chamadas.length, 0);
  }
});

test('autonomia: recupera apenas o relato antes de validar e entrega a escada à auditoria', async () => {
  for (const escada of [[], [{ item: ' ', degrau: 2, porque: '' }], [{ item: 'f', degrau: 2.5, porque: 'x' }]]) {
    const { resultado, chamadas } = await rodar({ args: COM_AUTONOMIA, overrides: {
      'impl:': () => ({ ...SEM_RELATO(), escada }),
      'recoleta:escada:': () => ({ escada: [{ item: 'somaRecuperada', degrau: 7, porque: 'nenhum equivalente' }], semCriacao: false }),
    } });
    assert.equal(resultado.status, 'verde');
    const labels = chamadas.map(c => c.label);
    assert.equal(labels.filter(l => l.startsWith('impl:')).length, 1);
    assert.deepEqual(labels.slice(labels.indexOf('impl:U1'), labels.indexOf('validar:i1')), ['impl:U1', 'recoleta:escada:U1:i1']);
    assert.match(chamadas.find(c => c.label === 'ponytail:i1').prompt, /somaRecuperada/);
    assert.equal(resultado.quality.autonomia.relatos[0].recuperado, true);
  }
});

test('autonomia: omissão de arquivo não apaga relato pendente nem converte falha de coleta em verde', async () => {
  let i = 0;
  const { resultado, chamadas } = await rodar({ args: COM_AUTONOMIA, overrides: {
    'impl:': () => i++ === 0 ? SEM_RELATO() : { ...SEM_RELATO(), arquivosTocados: [], semCriacao: true },
    'recoleta:escada:': () => ({ escada: [], semCriacao: false }), ...IMPRESSAO_NAO_VEM,
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.resumoDaEscalada.somenteProcedimento, true);
  assert.equal(resultado.historico.at(-1).findings[0].arquivo, 'src/a.js');
  assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:escada:')).length, 3);
});

function validacaoComProgresso(o) {
  const i = Number(o.label.split(':i')[1]);
  return { ...DEFAULTS['validar:'](o), impressaoWorktree: i < 3 ? IMP_C : IMP_D,
    verde: i >= 3, falhas: i < 3 ? [FALHA_FUNCIONAL] : [] };
}

test('autonomia: validação que vira verde no teto permite concluir a revisão na quarta rodada', async () => {
  const { resultado, chamadas } = await rodar({ args: COM_AUTONOMIA, overrides: {
    'validar:': validacaoComProgresso,
    'rev:corretude:i3': () => ({ findings: [ACHADO_LOCAL] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.numeros.iteracoes, 4);
  assert.equal(resultado.quality.autonomia.rodadas[0].motivo, 'validacao-recuperada');
  for (const label of ['validar:i4', 'ponytail:i4', 'rev:corretude:i4']) assert.ok(chamadas.some(c => c.label === label));
  assert.equal(chamadas.filter(c => c.label === 'tdd:portao').length, 1);
});

test('autonomia: bloqueantes reescritos, árvore repetida ou sem prova não liberam rodada', async () => {
  for (const caso of ['mesmo-achado', 'arvore-repetida', 'sem-impressao']) {
    const { resultado, chamadas } = await rodar({ args: COM_AUTONOMIA, overrides: {
      'validar:': o => caso === 'mesmo-achado'
        ? { ...DEFAULTS['validar:'](o), impressaoWorktree: o.label === 'validar:i3' ? IMP_D : IMP_C }
        : { ...validacaoComProgresso(o), impressaoWorktree: caso === 'arvore-repetida' ? IMP_C : 'crc-incorreto' },
      'rev:': o => ({ findings: caso === 'mesmo-achado' || o.label.endsWith('i3') ? [{ ...ACHADO_LOCAL, resumo: o.label }] : [] }),
      ...(caso === 'sem-impressao' ? IMPRESSAO_NAO_VEM : {}),
    } });
    assert.equal(resultado.status, 'escalado');
    assert.equal(resultado.numeros.iteracoes, 3);
    assert.ok(resultado.quality.autonomia.parada);
    assert.equal(chamadas.some(c => c.label === 'validar:i4'), false);
  }
});

test('autonomia: só restringe correção com dona inequívoca na tabela, mantendo revisão global', async () => {
  for (const conflito of [false, true]) {
    const unidades = [{ id: 'U1', arquivos: ['src/a.js'] }, { id: 'U2', arquivos: [conflito ? 'src/' : 'src/b.js'] }];
    const { resultado, chamadas } = await rodar({ args: COM_AUTONOMIA, overrides: {
      'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), unidades }),
      'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: unidades.map(u => ({ ...u, arquivos: 'resumo', titulo: u.id, criterios: ['C1'] })) }),
      'impl:U2': () => ({ ...DEFAULTS['impl:'](), arquivosTocados: ['src/b.js'] }),
      'rev:corretude:i1': () => ({ findings: [ACHADO_LOCAL] }), ...IMPRESSAO_NAO_VEM,
    } });
    assert.equal(resultado.status, 'verde');
    assert.equal(chamadas.filter(c => c.label === 'impl:U2').length, conflito ? 2 : 1);
    for (const label of ['validar:i2', 'ponytail:i2', 'rev:corretude:i2']) assert.match(chamadas.find(c => c.label === label).prompt, /src\/b\.js/);
  }
});

test('autonomia: escada válida sem lista de arquivos permanece no relatório e na auditoria', async () => {
  for (const arquivosTocados of [undefined, [], null]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'impl:': () => ({ ...DEFAULTS['impl:'](), arquivosTocados }),
    } });
    assert.equal(resultado.status, 'verde');
    assert.equal(resultado.ponytail.escada[0].item, 'fn');
    assert.match(promptDe(chamadas, 'ponytail:i1'), /"item":"fn"/);
  }
});

test('autonomia: uma prova vermelha da SPEC que passa na terceira libera correção da revisão sem descongelar o teste', async () => {
  const { resultado, chamadas } = await rodar({ args: COM_AUTONOMIA, overrides: {
    'validar:': o => ({ ...validacaoComProgresso(o), execucoes: [execucao('T1', !/i[12]$/.test(o.label))] }),
    'rev:corretude:i3': () => ({ findings: [ACHADO_LOCAL] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.numeros.iteracoes, 4);
  assert.equal(chamadas.filter(c => c.label === 'tdd:portao').length, 1);
});

test('autonomia: só a redução de comandos que falham libera nova tentativa, sem exceder o saldo', async () => {
  const comandos = ['npm test', 'npm run lint', 'npm run types'];
  for (const rodadasExtras of [1, 2]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, validacoes: comandos, rodadasExtras }, overrides: {
      'validar:': o => {
        const i = Number(o.label.split(':i')[1]);
        const falhas = comandos.slice(0, 5 - i).map(comando => ({ ...FALHA_FUNCIONAL, comando }));
        return { ...DEFAULTS['validar:'](o), falhas, verde: !falhas.length,
          impressaoWorktree: i < 3 ? IMP_C : i === 3 ? IMP_D : 'e'.repeat(64) + '-84413140' };
      },
    } });
    assert.equal(resultado.status, rodadasExtras === 1 ? 'escalado' : 'verde');
    assert.equal(resultado.numeros.iteracoes, 3 + rodadasExtras);
    assert.equal(resultado.quality.autonomia.rodadas.length, rodadasExtras);
    if (rodadasExtras === 1) assert.equal(resultado.quality.autonomia.parada, 'orcamento-esgotado');
    assert.equal(chamadas.filter(c => c.label.startsWith('rev:')).length, 3 + rodadasExtras);
  }
});

test('autonomia: mesmo com saldo, integridade, ambiente e pendências sem responsável impedem extensão', async () => {
  for (const caso of ['hash', 'ambiente', 'fora', 'indeterminada', 'linha-invalida']) {
    const { resultado, chamadas } = await rodar({ args: COM_AUTONOMIA, overrides: {
      'validar:': o => {
        const v = validacaoComProgresso(o);
        if (o.label !== 'validar:i3') return v;
        if (caso === 'hash') v.hashesDosTestes = { [TESTE]: HASH_B };
        if (caso === 'ambiente' || caso === 'indeterminada') {
          v.verde = false;
          v.falhas = [{ ...EPERM, comando: 'npm test', natureza: caso }];
        }
        return v;
      },
      'rev:corretude:i3': () => ({ findings: [{ ...ACHADO_LOCAL, linha: caso === 'linha-invalida' ? 9999 : 7, arquivo: caso === 'fora' ? 'outro.js' : 'src/a.js' }] }),
    } });
    assert.equal(resultado.status, caso === 'ambiente' ? 'erro' : 'escalado', caso);
    assert.ok(!chamadas.some(c => c.label === 'validar:i4'));
  }
});

test('custo adaptativo separa o teto de chamadas do piso, do fechamento e dos custos eventuais', () => {
  const custo = estimar({ perfil: 'balanceado', unidades: 3, iteracoes: 6, testesExecutaveis: true, orcamentoChamadas: 80 });
  assert.equal(custo.orcamentoChamadas, 80);
  assert.equal(custo.chamadasPorIteracao, 7);
  assert.equal(custo.avaliacoesDeArquiteto, 1);
  assert.equal(custo.piso, 49); // 6 de preparação, 6 rodadas completas de 7 e uma avaliação.
  assert.equal(custo.chamadasAoFecharNaIteracao, 50);
  assert.equal(custo.maximoConsultasPorIteracao, 6);
  assert.equal(custo.maximoChamadasConsultaPorIteracao, 12);
  assert.equal(custo.maximoRecoletasDeRelatoPorIteracao, 3);
  assert.equal(custo.chamadasPorParecerIndependente, 1);
  for (const campo of ['limiteIteracoes', 'tetoComRodadasExtras', 'tetoAteTresIteracoesComConsultas']) {
    assert.ok(!Object.hasOwn(custo, campo));
  }
});

test('custo adaptativo aceita o piso exato e cobra uma avaliação antes de cada rodada da sexta em diante', () => {
  const plano = { perfil: 'economico', unidades: 1, testesExecutaveis: false };
  for (const [iteracoes, piso, avaliacoes] of [[1, 8, 0], [5, 24, 0], [6, 29, 1], [7, 34, 2], [1000, 4999, 995]]) {
    const custo = estimar({ ...plano, iteracoes, orcamentoChamadas: piso });
    assert.equal(custo.piso, piso);
    assert.equal(custo.chamadasAoFecharNaIteracao, piso);
    assert.equal(custo.avaliacoesDeArquiteto, avaliacoes);
    assert.throws(() => estimar({ ...plano, iteracoes, orcamentoChamadas: piso - 1 }), /piso/);
  }
});

test('custo adaptativo exige orçamento inteiro positivo seguro e exclui extensões por rodadas', () => {
  const plano = { perfil: 'maximo', unidades: 1, iteracoes: 1, testesExecutaveis: true };
  for (const orcamentoChamadas of [null, false, '80', 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => estimar({ ...plano, orcamentoChamadas }), /orcamentoChamadas/);
  }
  const adaptativo = { ...plano, orcamentoChamadas: Number.MAX_SAFE_INTEGER };
  for (const rodadasExtras of [1, 2]) {
    assert.throws(() => estimar({ ...adaptativo, rodadasExtras }), /rodadasExtras/);
  }
  for (const iteracoes of [0, -1, 1.5, '1', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => estimar({ ...adaptativo, iteracoes }), /iterações/);
  }
  assert.deepEqual(estimar({ ...adaptativo, rodadasExtras: 0 }), estimar(adaptativo));
  assert.ok(!Object.hasOwn(estimar(plano), 'orcamentoChamadas'));
});

const ADAPTATIVO = { ...ARGS, orcamentoChamadas: 80 };
const estrategiaLocal = (estrategia = 'Isolar a transformação do valor no consumidor existente') => ({
  decisao: 'mudar', causa: 'arredondamento antes de somar', dentroDaSpec: true,
  risco: 'alterar a precisão das demais parcelas', estrategia, verificacao: 'repetir o caso com duas parcelas e o controle com uma',
});
function falhasPorCaso(contagens) {
  return {
    'ponytail:': o => ({ ...DEFAULTS['ponytail:'](o), poda: { antes: 'soma usada em a.js:1', depois: 'mesmo uso em a.js:1', candidatos: [] } }),
    'validar:': o => {
      const i = Number(o.label.split(':i')[1]);
      const falhas = Array.from({ length: contagens[i - 1] ?? 0 }, (_, k) => ({
        ...FALHA_FUNCIONAL, caso: 'soma ' + k, evidencia: 'soma ' + k + ': AssertionError 3 !== 4',
      }));
      return { ...DEFAULTS['validar:'](o), verde: !falhas.length, falhas, impressaoWorktree: hashDeApoio('worktree', 'abcdef0123456789'[i - 1]) };
    },
  };
}

test('adaptativo: três casos vermelhos de um só comando caem para dois, um e zero sem chamar arquiteto', async () => {
  const { resultado, chamadas } = await rodar({ args: ADAPTATIVO, overrides: falhasPorCaso([3, 2, 1]) });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.numeros.iteracoes, 4);
  assert.equal(resultado.quality.autonomia.rodadas[0].motivo, 'menos-bloqueios');
  assert.ok(!chamadas.some(c => c.label.startsWith('estrategia:')));
});

test('adaptativo: a mesma lente no mesmo arquivo distingue cenários e ignora duplicações', async () => {
  for (const duplicado of [false, true]) {
    const { resultado, chamadas } = await rodar({ args: ADAPTATIVO, overrides: {
      ...falhasPorCaso([]),
      'rev:': o => {
        const i = Number(o.label.split(':i')[1]);
        return { findings: i > 3 ? [] : [ACHADO_LOCAL, ...(i < 3 ? [{ ...ACHADO_LOCAL, cenario: duplicado ? ' entrada  vazia devolve 0 ' : 'segunda parcela negativa' }] : [])] };
      },
      'estrategia:': () => ({ ...estrategiaLocal(), decisao: 'parar' }),
    } });
    assert.equal(resultado.status, duplicado ? 'escalado' : 'verde');
    assert.equal(chamadas.some(c => c.label === 'estrategia:i3'), duplicado);
  }
});

test('adaptativo: quinta e sexta pedem avaliação de risco para prosseguir até a sétima sem refazer o TDD', async () => {
  const { resultado, chamadas } = await rodar({ args: ADAPTATIVO, overrides: {
    ...falhasPorCaso([6, 5, 4, 3, 2, 1]), 'estrategia:': () => ({ ...estrategiaLocal(), decisao: 'continuar' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(chamadas.filter(c => c.label.startsWith('estrategia:')).map(label), ['estrategia:i5', 'estrategia:i6']);
  assert.equal(chamadas.filter(c => c.label === 'tdd:portao').length, 1);
  assert.equal(resultado.numeros.iteracoes, 7);
  assert.equal(resultado.numeros.orcamento.usadas, chamadas.length);
  assert.match(promptDe(chamadas, 'estrategia:i5'), /saldo/i);
  assert.equal(resultado.quality.autonomia.avaliacoes.length, 2);
});

test('adaptativo: segunda estratégia exige parecer independente e chega ao operário só se aprovada', async () => {
  for (const aprovar of [true, false]) {
    const { resultado, chamadas } = await rodar({ args: ADAPTATIVO, overrides: {
      ...falhasPorCaso([1, 1, 1, 1]),
      'estrategia:i3': () => estrategiaLocal(),
      'estrategia:i4': () => estrategiaLocal('Centralizar a conversão antes da divisão'),
      'parecer:': () => ({ aprovar, porque: 'Conferi o cálculo contra as duas entradas' }),
    } });
    assert.equal(resultado.status, aprovar ? 'verde' : 'escalado');
    const pedidos = chamadas.filter(c => c.label === 'impl:U1');
    assert.equal(pedidos.length, aprovar ? 5 : 4);
    assert.match(pedidos[3].prompt, /Isolar a transformação/);
    if (aprovar) assert.match(pedidos[4].prompt, /Centralizar a conversão/);
    assert.equal(chamadas.find(c => c.label === 'parecer:i4').opts.agentType, 'odin:revisor');
    assert.equal(chamadas.find(c => c.label === 'estrategia:i3').opts.agentType, 'odin:arquiteto');
  }
});

test('adaptativo: estagnação, veto de escopo e repetição de estratégia não viram licença para insistir', async () => {
  for (const caso of ['sem-mudanca', 'fora', 'sem-causa', 'repetida', 'esgotadas']) {
    const { resultado, chamadas } = await rodar({ args: ADAPTATIVO, overrides: {
      ...falhasPorCaso([1, 1, 1, 1, 1]),
      'estrategia:': o => {
        if (caso === 'sem-mudanca') return { ...estrategiaLocal(), decisao: 'continuar' };
        if (caso === 'fora') return { ...estrategiaLocal(), dentroDaSpec: false };
        if (caso === 'sem-causa') return { ...estrategiaLocal(), causa: ' ' };
        if (caso === 'esgotadas') return estrategiaLocal('Isolar parcela ' + o.label);
        return estrategiaLocal();
      },
      'parecer:': () => ({ aprovar: true, porque: 'A hipótese se sustenta' }),
    } });
    assert.equal(resultado.status, 'escalado', caso);
    assert.equal(chamadas.filter(c => c.label === 'impl:U1').length, caso === 'repetida' ? 4 : caso === 'esgotadas' ? 5 : 3);
    assert.ok(resultado.quality.autonomia.parada);
  }
});

test('adaptativo: só despacha se couber no orçamento, inclusive em recoleta e em fallback', async () => {
  for (const orcamentoChamadas of [1, 6, 9, 10, 13, 18, 22, 23]) {
    const { resultado, chamadas } = await rodar({ args: { ...ADAPTATIVO, orcamentoChamadas }, overrides: {
      ...falhasPorCaso([1, 1, 1]), 'estrategia:': () => null,
    } });
    assert.ok(chamadas.length <= orcamentoChamadas, String(orcamentoChamadas));
    assert.notEqual(resultado.status, 'verde');
    assert.deepEqual(resultado.numeros.orcamento, { limite: orcamentoChamadas, usadas: chamadas.length, restantes: orcamentoChamadas - chamadas.length });
    if (orcamentoChamadas < 10) assert.ok(!chamadas.some(c => c.label.startsWith('impl:')));
  }
  const { resultado, chamadas } = await rodar({ args: { ...ADAPTATIVO, orcamentoChamadas: 10 }, overrides: {
    ...falhasPorCaso([]), 'impl:': SEM_RELATO, 'recoleta:escada:': () => ({ escada: [], semCriacao: true }),
  } });
  assert.equal(chamadas.length, 10);
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.quality.autonomia.parada, 'orcamento-esgotado');
});

test('adaptativo: args incoerentes são recusados antes de gastar uma chamada', async () => {
  for (const campos of [{ orcamentoChamadas: '50' }, { orcamentoChamadas: null }, { orcamentoChamadas: 0 },
    { orcamentoChamadas: 1.1 }, { orcamentoChamadas: Number.MAX_SAFE_INTEGER + 1 }, { rodadasExtras: 1 }]) {
    const { chamadas, resultado } = await rodar({ args: { ...ADAPTATIVO, ...campos } });
    assert.equal(resultado.fase, 'Args');
    assert.equal(chamadas.length, 0);
  }
});

test('adaptativo: oscilação de árvore, falta de prova e teste adulterado não chegam ao arquiteto', async () => {
  for (const caso of ['oscilacao', 'sem-prova', 'integridade']) {
    const base = falhasPorCaso([3, 2, 1]);
    const { resultado, chamadas } = await rodar({ args: ADAPTATIVO, overrides: {
      ...base, 'validar:': o => {
        const v = base['validar:'](o);
        if (o.label !== 'validar:i3') return v;
        if (caso === 'integridade') v.hashesDosTestes = { [TESTE]: HASH_B };
        else v.impressaoWorktree = caso === 'oscilacao' ? hashDeApoio('worktree', 'a') : 'invalida';
        return v;
      }, ...(caso === 'sem-prova' ? IMPRESSAO_NAO_VEM : {}),
    } });
    assert.equal(resultado.status, 'escalado');
    assert.ok(resultado.quality.autonomia.parada);
    assert.equal(chamadas.some(c => c.label.startsWith('estrategia:')), false);
  }
});

test('adaptativo: voltar ao mesmo conjunto de falhas em uma árvore nova não renova o saldo de estratégias', async () => {
  const { resultado, chamadas } = await rodar({ args: ADAPTATIVO, overrides: {
    ...falhasPorCaso([1, 1, 2, 1, 2, 1]),
    'estrategia:': o => estrategiaLocal('Investigar a ordem dos cálculos ' + o.label),
    'parecer:': () => ({ aprovar: true, porque: 'Nova hipótese verificável' }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.quality.autonomia.parada, 'estrategias-esgotadas');
  assert.equal(chamadas.filter(c => c.label === 'parecer:i4').length, 1);
  assert.equal(resultado.numeros.iteracoes, 5);
});

test('adaptativo: casos medidos pelo runner dentro de T1 distinguem três falhas, duas e uma', async () => {
  const casosPrevistos = ['entrada vazia', 'duas parcelas', 'decimal'];
  function medir(n) {
    return { ...execucao('T1', n === 0), casos: 3, resultadosDosCasos: casosPrevistos.map((nome, i) => ({
      nome, resultado: i < n ? 'assercao' : 'passou',
    })) };
  }
  const base = falhasPorCaso([1, 1, 1]);
  const { resultado, chamadas } = await rodar({ args: ADAPTATIVO, overrides: {
    ...base,
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1'), casosPrevistos }] }),
    'tdd:vermelho': () => ({ ...DEFAULTS['tdd:vermelho'](), execucoes: [medir(3)] }),
    'validar:': o => ({ ...base['validar:'](o), execucoes: [medir(4 - Number(o.label.split(':i')[1]))] }),
    'estrategia:': () => ({ ...estrategiaLocal(), decisao: 'parar' }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.numeros.iteracoes, 4);
  assert.ok(!chamadas.some(c => c.label.startsWith('estrategia:')));
});

test('235: o Workflow só despacha a implementação pelo alias que leva ao módulo declarado', async t => {
  await conferirPortaoDeAlias(t, resolve(dirname(HARNESS), '../scripts'),
    (args, overrides) => rodar({ args: { ...ARGS, ...args }, overrides }));
});

// ── Issue 297, entrega 1: cada comando do projeto com prova, e o diff inteiro lido por quem revisa ──────────────────
const TRES = { ...ARGS, validacoes: ['npm run lint', 'npm test', 'npm run build'] };
const provas = (...itens) => itens.map(([comando, exitCode = 0, resumo = exitCode ? 'falhou' : 'ok']) => ({ comando, exitCode, resumo }));
const COM_LINT_E_TESTE = provas(['npm run lint'], ['npm test']);

test('297: comando do projeto sem prova não fecha verde: a recoleta pede só o que faltou e, sem prova de novo, o run termina em erro', async () => {
  const casos = [
    ['nenhum comando', [], TRES.validacoes],
    ['campo ausente', undefined, TRES.validacoes],
    ['um comando esquecido', COM_LINT_E_TESTE, ['npm run build']],
    ['sem o resultado', [...COM_LINT_E_TESTE, { comando: 'npm run build', exitCode: 0, resumo: ' ' }], ['npm run build']],
    ['código de saída que não é número', [...COM_LINT_E_TESTE, { comando: 'npm run build', exitCode: '0', resumo: 'ok' }], ['npm run build']],
    ['comando fora da lista', [...COM_LINT_E_TESTE, ...provas(['npm run build:dev'])], ['npm run build']],
    ['linha unida que traz comando de fora', provas(['npm run lint && npm test && npm run build:dev']), TRES.validacoes],
  ];
  for (const [nome, validacoesExecutadas, faltam] of casos) for (const recolhida of [provas(...faltam.map(c => [c])), [], null]) {
    const { resultado, chamadas } = await rodar({ args: TRES, overrides: {
      'validar:': o => ({ ...DEFAULTS['validar:'](o), validacoesExecutadas }),
      'recoleta:validacoes:': () => recolhida && { validacoesExecutadas: recolhida },
    } });
    const recoleta = chamadaUnica(chamadas, 'recoleta:validacoes:i1');
    assert.deepEqual(TRES.validacoes.filter(c => pedeValidacao(recoleta.prompt, c)), faltam, nome);
    if (recolhida?.length) {
      assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
      assert.deepEqual(resultado.validacaoFinal.comandos, TRES.validacoes, nome);
    } else {
      assertSegundaFalha(resultado, chamadas, { fase: 'Validar', campo: 'validacoesExecutadas', chamada: 'validar:i1', recoleta: 'recoleta:validacoes:i1' }, nome);
      for (const c of faltam) assert.ok(resultado.detalhe.includes(c), nome + ': ' + resultado.detalhe);
    }
  }
});

test('297: o pedido da validação traz um comando por linha, manda rodar todos mesmo depois de uma falha e cobra a prova de cada um', async () => {
  const { chamadas } = await rodar({ args: TRES });
  const { prompt, opts } = chamadaUnica(chamadas, 'validar:i1');
  assert.ok(prompt.includes('\n    - `npm run lint`\n    - `npm test`\n    - `npm run build`\n'), prompt);
  assert.ok(!prompt.includes(TRES.validacoes.join(' && ')), 'a linha unida para no primeiro erro');
  assert.match(prompt, /todos eles, mesmo depois de uma falha/);
  assert.match(prompt, /Em validacoesExecutadas, um item por comando/);
  assert.ok(opts.schema.required.includes('validacoesExecutadas'));
  // Sem comando do projeto a rodar, ou com a validação anterior reaproveitada, não há o que provar.
  for (const [nome, args, overrides] of [
    ['projeto sem validação', { ...ARGS, validacoes: [] }, { 'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), validacoesDaSpec: [] }) }],
    ['validação reaproveitada', { ...ARGS, rebaselineTdd: REB_VAL }, REBASE_OK],
  ]) {
    const { resultado, chamadas: outras } = await rodar({ args, overrides });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    const v = chamadaUnica(outras, 'validar:i1');
    assert.ok(!v.opts.schema.properties.validacoesExecutadas && !/validacoesExecutadas/.test(v.prompt), nome);
    assert.deepEqual(resultado.validacaoFinal.comandos, args.validacoes, nome);
  }
});

test('297: falha relatada com a linha unida por && chega ao operário uma vez, com ou sem teste da SPEC vermelho', async () => {
  const unida = TRES.validacoes.join(' && ');
  const lint = { comando: unida, resumo: 'variável não definida', natureza: 'funcional', evidencia: "src/a.js 3:1 'total' is not defined no-undef" };
  for (const specVerde of [true, false]) for (const validacoesExecutadas of [provas([unida, 1]), provas(['npm run lint', 1], ['npm test'], ['npm run build'])]) {
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: TRES, overrides: {
      'validar:': o => vez++ ? DEFAULTS['validar:'](o) : { ...validarCom([specVerde])(o), verde: false, falhas: [lint], validacoesExecutadas },
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
    assert.equal(resultado.iteracoes, 2);
    assert.ok(!chamadas.some(c => c.label.startsWith('recoleta:')), rotulosDe(chamadas).join(', '));
    const correcoes = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1)).validacoes;
    assert.equal(correcoes.filter(c => c.comando?.includes('npm run lint')).length, 1, JSON.stringify(correcoes));
    assert.equal(resultado.quality.iterations[0].discardedFailures, undefined);
  }
});

test('297: comando que saiu diferente de zero não fecha verde mesmo sem relato, e o resultado medido chega ao operário', async () => {
  const vermelho = [...provas(['npm run lint']), { comando: 'npm test', exitCode: 1, resumo: '3 failing' }, ...provas(['npm run build'])];
  const lint = { comando: 'npm run lint', resumo: 'variável não definida', natureza: 'funcional', evidencia: 'no-undef' };
  for (const [nome, resposta, recolhida, esperadas, medida = ['3 failing', 'indeterminada']] of [
    ['verde declarado e nenhuma falha listada', { verde: true, falhas: [], validacoesExecutadas: vermelho }, null, ['npm test']],
    ['a recoleta explica a falha que ninguém listou', { verde: true, falhas: [], validacoesExecutadas: vermelho }, { falhas: [FALHA_FUNCIONAL] }, ['npm test'], [FALHA_FUNCIONAL.resumo, 'funcional']],
    ['recoleta das falhas volta vazia', { verde: false, falhas: [], validacoesExecutadas: vermelho }, { falhas: [] }, ['npm test']],
    ['o relato cobre só o outro comando vermelho', { verde: false, falhas: [lint], validacoesExecutadas: [{ comando: 'npm run lint', exitCode: 1, resumo: 'no-undef' }, ...vermelho.slice(1)] }, undefined, ['npm run lint', 'npm test']],
    ['a linha unida cobre dois vermelhos: vale o que foi medido', { verde: false, falhas: [{ ...lint, comando: 'npm run lint && npm test' }], validacoesExecutadas: [{ comando: 'npm run lint', exitCode: 1, resumo: 'no-undef' }, ...vermelho.slice(1)] }, undefined, ['npm run lint && npm test', 'npm run lint', 'npm test']],
    ['a linha unida saiu diferente de zero e a repetição de um comando saiu 0', { verde: true, falhas: [], validacoesExecutadas: [...provas([TRES.validacoes.join(' && '), 1]), ...provas(['npm run lint'])] }, null, [TRES.validacoes.join(' && ')]],
  ]) {
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: TRES, overrides: {
      'validar:': o => vez++ ? DEFAULTS['validar:'](o) : { ...DEFAULTS['validar:'](o), ...resposta },
      ...(recolhida === undefined ? {} : { 'recoleta:falhas:': () => recolhida }),
    } });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    assert.equal(resultado.iteracoes, 2, nome);
    const correcoes = correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1)).validacoes;
    assert.deepEqual(correcoes.map(c => c.comando), esperadas, nome + ': ' + JSON.stringify(correcoes));
    if (esperadas.includes('npm test')) assert.ok(correcoes.some(c => c.resumo === medida[0] && c.natureza === medida[1]), nome + ': ' + JSON.stringify(correcoes));
  }
});

test('297: a prova de cada comando fica no relatório, e comando aprovado que já traz && vale inteiro', async () => {
  const validacoes = ['npm run a', 'npm run a && npm run b', 'npm run b'];
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, validacoes } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.ok(!chamadas.some(c => c.label.startsWith('recoleta:')), rotulosDe(chamadas).join(', '));
  assert.deepEqual(resultado.quality.iterations[0].validacoesExecutadas, provas(...validacoes.map(c => [c])));
});

test('297: comando relatado com cd para a raiz do workspace conta como o comando aprovado; com cd para outra pasta, não', async () => {
  for (const [prefixo, vale] of [['cd /workspace && ', true], ["cd '/workspace' && ", true], ['cd "/workspace"&&', true], ['cd . && ', true], ['cd /workspace/web && ', false], ['cd web && ', false]]) {
    const { resultado, chamadas } = await rodar({ args: TRES, overrides: {
      'validar:': o => ({ ...DEFAULTS['validar:'](o), validacoesExecutadas: provas([prefixo + 'npm run lint && npm test'], [prefixo + 'npm run build']) }),
      'recoleta:validacoes:': () => ({ validacoesExecutadas: [] }) } });
    assert.equal(resultado.status, vale ? 'verde' : 'erro', prefixo + JSON.stringify(resultado.detalhe));
    if (vale) assert.deepEqual(resultado.validacaoFinal.comandos, TRES.validacoes, prefixo);
    else assert.equal(chamadaUnica(chamadas, 'recoleta:validacoes:i1').label, 'recoleta:validacoes:i1');
  }
});

test('297: falha relatada que não vira correção fica registrada com o motivo, no relatório e no log', async () => {
  let vez = 0;
  const { resultado, logs } = await rodar({ args: ARGS, overrides: {
    'validar:': o => vez++ ? DEFAULTS['validar:'](o) : { ...validarCom([false])(o), verde: false, validacoesExecutadas: provas(['npm test']), falhas: [
      { comando: 'npm run outro', resumo: 'comando de fora', evidencia: 'saída' },
      { comando: 'npm test', resumo: 'sem a saída' },
      { comando: T1_CMD, resumo: 'cache sem escrita', natureza: 'ambiente', evidencia: EPERM.evidencia },
    ] },
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  const descartadas = resultado.quality.iterations[0].discardedFailures;
  assert.deepEqual(descartadas.map(f => [f.comando, f.resumo]), [['npm test', 'sem a saída'], ['npm run outro', 'comando de fora'], [T1_CMD, 'cache sem escrita']]);
  assert.match(descartadas[0].motivo, /saída observada/);
  assert.match(descartadas[1].motivo, /não é validação aprovada/);
  assert.match(descartadas[2].motivo, /ambiente.*contrariad/);
  assert.ok(logs.some(l => /3 falha\(s\) relatada\(s\) não viraram correção/.test(l)), logs.join('\n'));
  // Relato que a recoleta das falhas trocou por outro também fica no relatório.
  let outra = 0;
  const trocada = await rodar({ args: ARGS, overrides: {
    'validar:': o => outra++ ? DEFAULTS['validar:'](o) : { ...DEFAULTS['validar:'](o), verde: false, validacoesExecutadas: provas(['npm test', 1]), falhas: [{ comando: 'test', resumo: 'nome curto', evidencia: 'saída' }, { comando: ' npm test ', resumo: 'sem a saída' }] },
    'recoleta:falhas:': () => ({ falhas: [FALHA_FUNCIONAL] }),
  } });
  assert.equal(trocada.resultado.status, 'verde', JSON.stringify(trocada.resultado.detalhe));
  assert.deepEqual(trocada.resultado.quality.iterations[0].discardedFailures.map(f => [f.comando, f.resumo]), [['test', 'nome curto']]);
  assert.match(trocada.resultado.quality.iterations[0].discardedFailures[0].motivo, /recoleta/);
  assert.deepEqual(correcoesDoPrompt(promptDe(trocada.chamadas, 'impl:U1', 1)).validacoes.map(c => c.comando), ['npm test']);
  // O relato que explica um check de qualidade vermelho não é descartado: ele acompanha a saída medida do check.
  const q = contratoComComando();
  let conferida = 0;
  const daQualidade = await rodar({ args: ARGS, overrides: comContrato(q, { 'validar:': o => conferida++
    ? { ...DEFAULTS['validar:'](o), qualityExecutions: execucoesDoContrato(q) }
    : { ...DEFAULTS['validar:'](o), verde: false, falhas: [{ ...FALHA_FUNCIONAL, comando: COMANDO_Q }], qualityExecutions: execucoesDoContrato(q, FALHA_FUNCIONAL.evidencia).map(e => ({ ...e, exitCode: 1 })) } }) });
  assert.equal(daQualidade.resultado.status, 'verde', JSON.stringify(daQualidade.resultado.detalhe));
  assert.equal(daQualidade.resultado.iteracoes, 2);
  assert.equal(daQualidade.resultado.quality.iterations[0].discardedFailures, undefined);
});

test('297: comando do projeto que saiu diferente de 0 e não valeu como prova fica registrado, mesmo que a recoleta passe', async () => {
  const [redirecionado, semResumo] = [{ comando: 'npm test 2>&1', exitCode: 1, resumo: '2 testes falharam' }, { comando: 'npm test', exitCode: 1, resumo: ' ' }];
  const uma = (validar, recolhidas, falhas = []) => rodar({ args: ARGS, overrides: { 'validar:': o => o.label === 'validar:i1' ? { ...DEFAULTS['validar:'](o), ...validar } : DEFAULTS['validar:'](o),
    'recoleta:validacoes:': () => ({ validacoesExecutadas: recolhidas }), 'recoleta:falhas:': () => ({ falhas }) } });
  for (const [nome, executada, motivo, extra, status] of [
    ['forma fora da lista', redirecionado, /não é um dos comandos aprovados/, {}, 'verde'],
    ['sem o resultado', semResumo, /sem resumo/, {}, 'verde'],
    ['verde=false sem causa', redirecionado, /não é um dos comandos aprovados/, { verde: false }, 'erro'],
  ]) {
    const { resultado, logs } = await uma({ ...extra, validacoesExecutadas: [executada] }, provas(['npm test']));
    assert.equal(resultado.status, status, nome + ': ' + JSON.stringify(resultado.detalhe));
    const registros = resultado.quality.iterations[0].discardedFailures ?? [];
    assert.deepEqual(registros.map(f => [f.comando, f.exitCode, f.resumo]), [[executada.comando, 1, executada.resumo]], nome);
    assert.match(registros[0].motivo, motivo, nome);
    assert.ok(logs.some(l => l.includes(executada.comando) && /saiu 1/.test(l)), nome + ': ' + logs.join(' | '));
  }
  // O registro cedo não some quando outra falha também é descartada, e saída 0 não é falha.
  const outra = { ...FALHA_FUNCIONAL, comando: 'npm run outro' };
  const { resultado } = await uma({ verde: false, falhas: [FALHA_FUNCIONAL, outra], validacoesExecutadas: [redirecionado] }, provas(['npm test', 1]), [FALHA_FUNCIONAL]);
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.deepEqual(resultado.quality.iterations[0].discardedFailures.map(f => f.comando), ['npm test 2>&1', 'npm run outro']);
  const zero = await uma({ validacoesExecutadas: [{ ...redirecionado, exitCode: 0 }] }, provas(['npm test']));
  assert.equal(zero.resultado.quality.iterations[0].discardedFailures, undefined);
});

const SPEC_DO_RUN = ARGS.specPath;
const daLeitura = (chamadas, rotulo) => chamadaUnica(chamadas, 'recoleta:leitura:' + rotulo);
test('297: arquivo da entrega que a lente ou a auditoria não declara ter lido pede a leitura do que faltou; sem ela, o run termina em erro', async () => {
  for (const [rotulo, familia, fase] of [['rev:corretude:i1', 'rev:', 'Revisar'], ['ponytail:i1', 'ponytail:', 'Auditar']]) {
    for (const [nome, segunda, fim] of [
      ['leu o resto', ['./' + TESTE, '/workspace/' + SPEC_DO_RUN], 'verde'],
      ['leu só parte do resto', [TESTE], 'erro'], ['não leu', [], 'erro'], ['não respondeu', null, 'erro'],
    ]) {
      const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
        [familia]: () => ({ ...DEFAULTS[familia](), arquivosLidos: ['src/a.js'] }),
        'recoleta:leitura:': () => segunda && { ...DEFAULTS[familia](), arquivosLidos: segunda },
      } });
      const onde = rotulo + ', ' + nome;
      const { prompt, opts } = daLeitura(chamadas, rotulo);
      assert.equal(opts.agentType, 'odin:revisor', onde);
      const [, pedidos] = /sem leitura declarada: ([^\n]*)/.exec(prompt);
      assert.ok(pedidos.includes(TESTE) && pedidos.includes(SPEC_DO_RUN) && !pedidos.includes('src/a.js'), onde + ': ' + pedidos);
      if (fim === 'verde') assert.equal(resultado.status, 'verde', onde + ': ' + JSON.stringify(resultado.detalhe));
      else {
        assertSegundaFalha(resultado, chamadas, { fase, campo: 'arquivosLidos', chamada: rotulo, recoleta: 'recoleta:leitura:' + rotulo }, onde);
        assert.ok(resultado.detalhe.includes(SPEC_DO_RUN), onde + ': ' + resultado.detalhe);
      }
    }
  }
  const { chamadas } = await rodar({ args: ARGS });
  for (const rotulo of ['rev:corretude:i1', 'ponytail:i1']) {
    const { prompt, opts } = chamadaUnica(chamadas, rotulo);
    assert.ok(opts.schema.required.includes('arquivosLidos'), rotulo);
    assert.match(prompt, /Em arquivosLidos/, rotulo);
    assert.match(prompt, /--parte <N>/, rotulo);
  }
  assert.ok(!chamadas.some(c => c.label.startsWith('recoleta:')));
});

test('297: o que a segunda leitura acha soma com a primeira, na lente e na auditoria', async () => {
  const achado = (arquivo, resumo) => ({ arquivo, linha: 1, resumo, cenario: 'entrada vazia', severidade: 'bloqueante', confianca: 'confirmado' });
  const lib = nome => ({ nome, justificativaEncontrada: false });
  const problema = (id, summary) => structuredClone(DEFAULTS['ponytail:']().qualityReview).map(r => r.id === id ? { ...r, status: 'issue', finding: { summary, scenario: 'cenário' } } : r);
  for (const [nome, familia, uma, outra, esperados] of [
    ['lente', 'rev:', { findings: [achado('src/a.js', 'da primeira')] }, { findings: [achado(TESTE.replace('tests/', 'src/'), 'da segunda')] }, ['da primeira', 'da segunda']],
    ['sinais da auditoria', 'ponytail:', { dependenciasNovas: [lib('lib-um')] }, { dependenciasNovas: [lib('lib-dois')], linhasAdicionadasAcumuladas: 0 }, ['lib-um', 'lib-dois']],
    ['checks da auditoria', 'ponytail:', { qualityReview: problema('Q-NAMES', 'nome vago') }, { qualityReview: problema('Q-ERRORS', 'erro engolido') }, ['Q-NAMES: nome vago', 'Q-ERRORS: erro engolido']],
  ]) {
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      [familia]: o => vez++ ? DEFAULTS[familia]() : { ...DEFAULTS[familia](), ...uma, arquivosLidos: ['src/a.js'] },
      'recoleta:leitura:': () => ({ ...DEFAULTS[familia](), ...outra, arquivosLidos: [TESTE, SPEC_DO_RUN] }),
      'confirmar:': () => ({ real: true, bloqueante: true, porque: 'reproduzido' }),
    } });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    assert.equal(resultado.iteracoes, 2, nome);
    const correcoes = JSON.stringify(correcoesDoPrompt(promptDe(chamadas, 'impl:U1', 1)));
    for (const e of esperados) assert.ok(correcoes.includes(e), nome + ' sem ' + e + ': ' + correcoes);
  }
});

const DOIS_NOMES = { files: 2, nomes: ['src/b.js', 'src/c.js'] };
const comOmitidos = (omitidos, extra = {}) => o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ ...INVENTARIO_COM('src/a.js', TESTE, SPEC_DO_RUN), omitidos, ...extra }) });
test('297: arquivo que o inventário compacto traz só pelo nome também precisa constar da leitura, e arquivo de fora do diff não conta no lugar dele', async () => {
  const pedidos = ['src/a.js', TESTE, SPEC_DO_RUN], deFora = ['README.md', 'package.json', 'src/outro.js'];
  for (const [nome, primeira, segunda, faltam, status] of [
    ['faltou um', ['src/b.js'], ['src/c.js'], 'src/c.js', 'verde'],
    ['repetiu o que já tinha lido', ['src/b.js'], ['src/b.js'], 'src/c.js', 'erro'],
    ['citou só arquivos de fora do diff', deFora, deFora, 'src/b.js, src/c.js', 'erro'],
    ['leu o que faltava depois de citar arquivos de fora', deFora, DOIS_NOMES.nomes, 'src/b.js, src/c.js', 'verde'],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'validar:': comOmitidos(DOIS_NOMES),
      'rev:': () => ({ findings: [], arquivosLidos: [...pedidos, ...primeira] }), 'recoleta:leitura:': () => ({ findings: [], arquivosLidos: segunda }) } });
    assert.ok(daLeitura(chamadas, 'rev:corretude:i1').prompt.includes('sem leitura declarada: ' + faltam + '\n'), nome);
    if (status === 'verde') assert.equal(resultado.status, status, nome + ': ' + JSON.stringify(resultado.detalhe));
    else assertSegundaFalha(resultado, chamadas, { fase: 'Revisar', campo: 'arquivosLidos', chamada: 'rev:corretude:i1', recoleta: 'recoleta:leitura:rev:corretude:i1' }, nome);
  }
  // O que não coube nem pelo nome não tem como ser conferido: caminho nenhum desconta, e a mensagem diz a saída.
  const sobra = await rodar({ args: ARGS, overrides: { 'validar:': comOmitidos({ files: 4, nomes: DOIS_NOMES.nomes, semNome: 2 }),
    'ponytail:': o => ({ ...DEFAULTS['ponytail:'](o), arquivosLidos: [...pedidos, ...DOIS_NOMES.nomes, ...deFora] }), 'recoleta:leitura:': () => ({ ...DEFAULTS['ponytail:'](), arquivosLidos: deFora }) } });
  assertSegundaFalha(sobra.resultado, sobra.chamadas, { fase: 'Auditar', campo: 'arquivosLidos', chamada: 'ponytail:i1', recoleta: 'recoleta:leitura:ponytail:i1' });
  assert.match(sobra.resultado.detalhe, /sem leitura declarada: mais 2 arquivo\(s\).*base mais próxima.*divid/);
  assert.match(promptDe(sobra.chamadas, 'ponytail:i1'), /omitidos\.nomes/);
});

test('297: nomes e inalterados do inventário vêm do script: lista cortada, repetida ou inventada pede o inventário de novo', async () => {
  const certo = { ...INVENTARIO_COM('src/a.js', TESTE, SPEC_DO_RUN), inalterados: [SPEC_DO_RUN], omitidos: DOIS_NOMES };
  for (const [nome, errado] of [
    ['nome a menos', { omitidos: { files: 2, nomes: ['src/b.js'] } }], ['nome a mais', { omitidos: { files: 1, nomes: DOIS_NOMES.nomes } }], ['sem os nomes', { omitidos: { files: 2 } }],
    ['nome repetido', { omitidos: { files: 2, nomes: ['src/b.js', 'src/b.js'] } }], ['nome que já está em files', { omitidos: { files: 2, nomes: ['src/a.js', 'src/b.js'] } }],
    ['nome fora do workspace', { omitidos: { files: 2, nomes: ['../b.js', 'src/c.js'] } }], ['nomes que não são lista', { omitidos: { files: 2, nomes: 'src/b.js' } }],
    ['inalterado que não está em files', { inalterados: ['src/b.js'] }], ['inalterado que ninguém pediu', { ...INVENTARIO_COM('src/a.js', TESTE, SPEC_DO_RUN, 'src/z.js'), inalterados: ['src/z.js'] }],
    ['inalterados que não são lista', { inalterados: SPEC_DO_RUN }],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'validar:': comOmitidos(DOIS_NOMES, { ...certo, ...errado }), 'recoleta:quality-inventory:': () => ({ qualityInventory: structuredClone(certo) }) } });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    assert.ok((chamadas.find(c => c.label === 'recoleta:quality-inventory:i1')?.prompt ?? '').includes(`não serviu: qualityInventory.${errado.inalterados ? 'inalterados' : 'omitidos'}: `), nome);
  }
  const { chamadas } = await rodar({ args: ARGS, overrides: { 'validar:': comOmitidos(DOIS_NOMES, certo) } });
  assert.ok(!chamadas.some(c => c.label.startsWith('recoleta:')), rotulosDe(chamadas).join(', '));
});

test('297: toda confirmação de achado da revisão leva o caminho da SPEC e o comando do diff', async () => {
  const achado = { linha: 1, cenario: 'entrada vazia', severidade: 'bloqueante', confianca: 'plausivel' };
  const { chamadas } = await rodar({ args: MAX, overrides: {
    'rev:corretude:': () => ({ findings: [{ ...achado, arquivo: 'src/a.js', resumo: 'critério C1 não atendido' }, { ...achado, arquivo: TESTE, resumo: 'teste congelado errado' }] }),
    'rev:seguranca-bordas:': () => ({ findings: [{ ...achado, arquivo: 'src/a.js', resumo: 'entrada hostil' }] }),
    'rev:ponytail-arquitetura:': () => ({ findings: [{ ...achado, arquivo: 'src/a.js', resumo: 'acoplamento' }] }),
    'ponytail:': o => ({ ...DEFAULTS['ponytail:'](o), abstracoesUsoUnico: [{ oQue: 'criarFabrica', unicoChamador: 'src/a.js:3', arquivo: 'src/a.js', linha: 3 }] }),
    'confirmar:': o => ({ real: false, porque: 'não reproduz', ...(o.schema.properties.bloqueante ? { bloqueante: false } : {}) }),
  } });
  const confirmacoes = chamadas.filter(c => c.label === 'confirmar:i1');
  assert.equal(confirmacoes.length, 5);
  for (const { prompt } of confirmacoes) {
    assert.ok(prompt.includes('SPEC ' + ARGS.specPath), prompt);
    assert.match(prompt, /inspecionar-git\.mjs' diff '\[/);
  }
});

// ── Issue 297, entrega 2: o relatório guarda o que foi relatado e decidido ──────────────────────────────────────────
const PENDENCIA = 'o cache do deploy segue sem dono';
const implComPendencia = (extra = {}) => () => ({ ...DEFAULTS['impl:'](), resumo: 'soma refeita', pendencias: [PENDENCIA], ...extra });
const decisaoN = n => ({ furoNaSpec: false, decisao: 'DECISAO-' + n, porque: 'MOTIVO-' + n, restricoes: ['RESTRICAO-' + n] });
const consultaPrimeiro = (resposta, quantas = 1) => { let vez = 0; return o => vez++ < quantas ? { status: 'bloqueada', resumo: 'parei', escada: [], consulta: { contexto: 'dois formatos', decisaoNecessaria: 'qual formato?', opcoes: ['A', 'B'] } } : resposta(o); };
const achadoDaLente = (n, linha = n) => ({ arquivo: 'src/a.js', linha, resumo: 'achado ' + n, cenario: 'cenário ' + n, severidade: 'bloqueante', confianca: 'plausivel' });
const DUAS = { 'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), criterios: ['C1', 'C2'].map(id => ({ id, texto: 'faz ' + id })), unidades: [
  { id: 'U1', titulo: 'um', arquivos: 'src/a.js', criterios: ['C1'] }, { id: 'U2', titulo: 'dois', arquivos: 'src/b.js', criterios: ['C2'] }] }) };
const DOIS_HASHES = { [TESTE]: HASH_A, 'tests/b.test.js': hashDeApoio('tests/b.test.js', 'a') };
const DUAS_UNIDADES = { ...specCom(['C1', 'C2']), ...DUAS, 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), repro('C2', 'tests/b.test.js')] }),
  'tdd:vermelho': (o, c, p) => ({ ...DEFAULTS['tdd:vermelho'](o, c, p), hashesDosTestes: DOIS_HASHES }) };

test('297: pendência e resumo do operário, decisão com motivo, refutado e arquivo fora da área saem em todo desfecho', async () => {
  const comTudo = { 'impl:': consultaPrimeiro(implComPendencia({ arquivosTocados: ['src/a.js', 'package.json'] })), 'consulta:': () => decisaoN(1) };
  const vermelha = { 'validar:': o => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_FUNCIONAL] }) };
  const grande = { 'validar:': (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, { 'package.json': 5210 })) }) };
  const comLente = { 'rev:': () => ({ findings: [achadoDaLente(1)] }) };
  for (const [nome, status, args, extra, refutados] of [
    ['verde', 'verde', ARGS, comLente, 1],
    ['verificação manual', 'bloqueado', ARGS, { ...comLente, 'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), criterios: [{ id: 'C1', texto: 'faz C1' }, { id: 'C2', texto: 'olhar a tela', verificacaoComplementar: 'abrir a tela' }], unidades: [{ id: 'U1', titulo: 'um', arquivos: 'src/a.js', criterios: ['C1', 'C2'] }] }),
      'spec:ids': () => ({ ok: true, ids: ['C1', 'C2'], erros: [], verificacoesComplementares: { C2: 'abrir a tela' }, tipos: { C1: 'reproducao', C2: 'reproducao' } }) }, 1],
    ['escalado pelo teto', 'escalado', ARGS, vermelha, 0],
    ['ambiente', 'erro', { ...ARGS, validacoes: ['uv run pytest'] }, { 'validar:': validarAmbiente() }, 0],
    ['validação que não volta', 'erro', ARGS, { 'validar:': () => null }, 0],
    ['decomposição pendente', 'bloqueado', ARGS, grande, 0],
    ['auditoria que não volta', 'erro', ARGS, { 'ponytail:': () => null }, 0],
    ['confirmador que não volta', 'erro', ARGS, { 'rev:': () => ({ findings: [achadoDaLente(1), achadoDaLente(40)] }), 'confirmar:': (_o, chamadas) => chamadas.filter(c => c.label === 'confirmar:i1').length === 1 ? { real: false, porque: 'não reproduz' } : null }, 1],
    ['orçamento esgotado', 'escalado', { ...ADAPTATIVO, orcamentoChamadas: 16 }, { ...vermelha, 'ponytail:': falhasPorCaso([])['ponytail:'], 'recoleta:impressao:': () => ({ impressaoWorktree: IMP_C }) }, 0],
  ]) {
    const { resultado } = await rodar({ args, overrides: { ...comTudo, ...extra, 'impl:': consultaPrimeiro(implComPendencia({ arquivosTocados: ['src/a.js', 'package.json'] })) } });
    assert.equal(resultado.status, status, nome + ': ' + JSON.stringify(resultado.detalhe ?? resultado.acao));
    const relatos = resultado.relatosDosOperarios.filter(r => r.iteracao === 1);
    assert.deepEqual(relatos.map(r => [r.unidade, r.status, r.resumo, r.pendencias]), [['U1', 'bloqueada', 'parei', []], ['U1', 'concluida', 'soma refeita', [PENDENCIA]]], nome);
    assert.deepEqual(resultado.consultas, [{ iteracao: 1, unidade: 'U1', pergunta: 'qual formato?', decisao: 'DECISAO-1', porque: 'MOTIVO-1', restricoes: ['RESTRICAO-1'] }], nome);
    assert.deepEqual(resultado.arquivosForaDaUnidade, [{ path: 'package.json', relatadoPor: ['U1'], area: [] }], nome);
    assert.deepEqual(resultado.findingsRefutados.map(f => [f.iteracao, f.lente, f.resumo, f.porque]), refutados ? [[1, 'corretude', 'achado 1', 'não reproduz']] : [], nome);
  }
  // A unidade que nem chega a concluir também deixa o que relatou.
  const escalada = await rodar({ args: ARGS, overrides: { 'impl:': () => ({ status: 'bloqueada', resumo: 'parei', pendencias: [PENDENCIA], consulta: { decisaoNecessaria: 'qual?' } }), 'consulta:': () => ({ ...decisaoN(1), furoNaSpec: true }) } });
  assert.equal(escalada.resultado.status, 'escalado');
  assert.deepEqual(escalada.resultado.relatosDosOperarios.map(r => r.pendencias), [[PENDENCIA]]);
  assert.equal(escalada.resultado.consultas[0].porque, 'MOTIVO-1');
});

test('297: os bloqueios que pedem uma explicação ao operário mostram a resposta dele', async () => {
  let vez = 0;
  const responde = () => implComPendencia(vez++ ? { resumo: 'é lockfile gerado pelo npm', arquivosTocados: ['src/a.js', 'package-lock.json'] } : { arquivosTocados: ['src/a.js', 'package-lock.json'] })();
  const extra = o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ files: ['src/a.js', 'package-lock.json', TESTE, SPEC_DO_RUN].map(linhaInventario), uninspected: ['.coverage'], errors: [], untrackedHashes: { '.coverage': hashDeApoio('.coverage') } }) });
  for (const [motivo, validar] of [
    ['decomposicao-pendente', (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, { 'package-lock.json': 5210 })) })],
    ['artefato-nao-rastreado', extra],
  ]) {
    vez = 0;
    const { resultado } = await rodar({ args: ARGS, overrides: { 'impl:': responde, 'validar:': validar } });
    assert.equal(resultado.motivo, motivo, JSON.stringify(resultado.detalhe));
    assert.deepEqual(resultado.respostaDoOperario.map(r => [r.iteracao, r.unidade, r.resumo, r.pendencias]), [[2, 'U1', 'é lockfile gerado pelo npm', [PENDENCIA]]], motivo);
    assert.match(resultado.acao, /respostaDoOperario/, motivo);
  }
});

test('297: arquivo alterado fora da área da unidade avisa auditoria, lentes e dono, separando o que ninguém relatou', async () => {
  const deploy = '.github/workflows/deploy.yml';
  const comDeploy = o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: DOIS_HASHES,
    qualityInventory: inventarioLiteral(INVENTARIO_COM('src/a.js', 'src/b.js', 'package.json', deploy, TESTE, 'tests/b.test.js', SPEC_DO_RUN)) });
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...DUAS_UNIDADES,
    'impl:': o => ({ ...DEFAULTS['impl:'](), arquivosTocados: o.label === 'impl:U1' ? ['src/a.js', '/workspace/src/b.js', 'package.json'] : ['src/b.js'] }),
    'validar:': comDeploy, 'rev:': () => ({ findings: [{ ...achadoDaLente(1), confianca: 'plausivel' }] }) } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.deepEqual(resultado.arquivosForaDaUnidade, [
    { path: 'src/b.js', relatadoPor: ['U1'], area: ['U2'] }, { path: 'package.json', relatadoPor: ['U1'], area: [] }, { path: deploy, relatadoPor: [], area: [] }]);
  const linha = resultado.paraConferir.find(l => l.includes(deploy));
  assert.ok(linha && /src\/b\.js \(U1, área de U2\)/.test(linha) && /sem relato: \.github/.test(linha), JSON.stringify(resultado.paraConferir));
  for (const rotulo of ['ponytail:i1', 'rev:corretude:i1']) {
    const prompt = promptDe(chamadas, rotulo);
    assert.ok(prompt.includes('fora da área declarada das unidades: ' + JSON.stringify(resultado.arquivosForaDaUnidade)), rotulo + ': ' + prompt);
  }
  // Só dentro da área, com teste, SPEC, apoio e alvo do contrato no inventário: nada a avisar.
  const limpo = await rodar({ args: ARGS });
  assert.deepEqual(limpo.resultado.arquivosForaDaUnidade, []);
  assert.ok(!limpo.chamadas.some(c => /fora da área declarada/.test(c.prompt)));
  // O relato vale com o nome que o git usa, e caminho que o inventário não achou não é arquivo alterado.
  const comInventario = inventario => ({ 'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventario() }) });
  const daEntrega = (...paths) => () => inventarioLiteral(INVENTARIO_COM('src/a.js', TESTE, SPEC_DO_RUN, ...paths));
  const apelido = await rodar({ args: ARGS, overrides: { 'impl:': implRelata('src/a.js', 'src/Novo.js'), ...comInventario(INVENTARIO_DO_ALIAS) } });
  assert.deepEqual(apelido.resultado.arquivosForaDaUnidade, [{ path: 'src/novo.js', relatadoPor: ['U1'], area: [] }]);
  // Arquivo com regra própria não entra no aviso, relatado ou não.
  const q = contratoCitando('src/contrato.js');
  for (const [nome, args, overrides] of [
    ['relato de arquivo que não existe', ARGS, { 'impl:': (o, c) => implRelata('src/a.js', ...(c.filter(x => x.label === o.label).length === 1 ? ['src/nada.js'] : []))(),
      'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: o.label === 'validar:i1' ? { ...daEntrega()(), uninspected: ['src/nada.js'], errors: ['src/nada.js: arquivo ausente ou ignorado: src/nada.js'] } : daEntrega()() }) }],
    ['apoio do portão', ARGS, { ...comApoio, ...comInventario(daEntrega(APOIO)) }],
    ['arquivo de pendências', { ...ARGS, pendenciasPath: 'docs/pendencias.md' }, comInventario(daEntrega('docs/pendencias.md'))],
    ['alvo do contrato', ARGS, comContrato(q, { 'impl:': implRelata('src/a.js'), ...comInventario(daEntrega('src/contrato.js')) })],
    ['arquivo da área que ninguém relatou', ARGS, { ...comUnidades([['src/a.js', 'src/b.js']]), 'impl:': implRelata('src/a.js'), ...comInventario(daEntrega('src/b.js')) }],
  ]) {
    const { resultado: r } = await rodar({ args, overrides });
    assert.equal(r.status, 'verde', nome + ': ' + JSON.stringify(r.detalhe));
    assert.deepEqual(r.arquivosForaDaUnidade, [], nome);
  }
});

test('297: a área das unidades vale também para o que o inventário compacto traz só pelo nome, e o que ficou sem nome tem aviso próprio', async () => {
  const compacto = (omitidos, extra = {}) => rodar({ args: ARGS, overrides: { ...comUnidades([['src/']]), 'impl:': implRelata('src/a.js'), 'validar:': comOmitidos(omitidos), ...extra } });
  const naArea = await compacto(DOIS_NOMES);
  assert.equal(naArea.resultado.status, 'verde', JSON.stringify(naArea.resultado.detalhe));
  assert.deepEqual(naArea.resultado.arquivosForaDaUnidade, []);
  assert.ok(!naArea.chamadas.some(c => /fora da área/.test(c.prompt)));
  assert.ok(!naArea.resultado.paraConferir.some(l => /[Ff]ora da área|sem nome/.test(l)), JSON.stringify(naArea.resultado.paraConferir));
  // De muitos, o dono vê os primeiros, o relatório tem todos, e o pedido não repete a lista que já está no inventário.
  const lib = Array.from({ length: 60 }, (_, i) => 'lib/m' + String(i).padStart(2, '0') + '.js');
  const muitos = await compacto({ files: 62, nomes: [...lib, ...DOIS_NOMES.nomes] });
  assert.deepEqual(muitos.resultado.arquivosForaDaUnidade, lib.map(path => ({ path, relatadoPor: [], area: [] })));
  assert.ok(muitos.resultado.paraConferir.some(l => /^Fora da área das unidades.*sem relato: lib\/m00\.js, .*lib\/m09\.js e mais 50 em arquivosForaDaUnidade$/.test(l)), JSON.stringify(muitos.resultado.paraConferir));
  const [, aviso] = /fora da área declarada das unidades: ([^\n]*)/.exec(promptDe(muitos.chamadas, 'ponytail:i1'));
  assert.ok(aviso.includes('lib/m39.js') && !aviso.includes('lib/m40.js') && /e mais 20/.test(aviso), aviso);
  // Sem nome não há como dizer se está na área: a frase é outra. Aqui o alvo do contrato não existe, e a auditoria nem chega a rodar.
  const q = contratoCitando('src/contrato.js'), falta = { uninspected: ['src/contrato.js'], errors: ['src/contrato.js: arquivo ausente ou ignorado: src/contrato.js'] };
  for (const [area, antes] of [['src/', ''], ['src/a.js', 'Fora da área das unidades; confira se a SPEC pede: sem relato: src/b.js, src/c.js. ']]) {
    const unidades = comUnidades([[area]]);
    const { resultado } = await rodar({ args: ARGS, overrides: { ...comContrato(q), ...unidades, 'spec:ids': () => ({ ...unidades['spec:ids'](), quality: structuredClone(q) }),
      'impl:': implRelata('src/a.js'), 'validar:': comOmitidos({ files: 9, nomes: DOIS_NOMES.nomes, semNome: 7 }, falta) } });
    assert.equal(resultado.status, 'escalado', JSON.stringify(resultado.detalhe));
    assert.deepEqual(resultado.paraConferir.filter(l => /7 arquivo\(s\)/.test(l)).map(l => l.slice(0, l.indexOf(' contra a base'))), [antes + '7 arquivo(s) alterado(s)'], JSON.stringify(resultado.paraConferir));
    assert.equal(resultado.semRelatoSoContados, 7);
  }
  const pedido = promptDe((await compacto({ files: 9, nomes: DOIS_NOMES.nomes, semNome: 7 }, { 'recoleta:leitura:': () => null })).chamadas, 'ponytail:i1');
  assert.match(pedido, /7 arquivo\(s\) alterado\(s\) contra a base/);
  assert.doesNotMatch(pedido, /fora da área/);
});

test('297: arquivo fora da área que a iteração seguinte desfez sai do aviso e da cobrança de leitura', async () => {
  let n = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'impl:': () => implRelata(...(n++ ? ['src/a.js'] : ['src/a.js', 'package.json']))(),
    'validar:': (o, _c, prompt) => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral({ ...inventarioDoPedido(prompt), ...(o.label === 'validar:i2' ? { inalterados: [SPEC_DO_RUN, 'package.json'] } : {}) }) }),
    'rev:corretude:i1': () => ({ findings: [{ ...ACHADO_LOCAL, arquivo: 'package.json', linha: 3, resumo: 'dependência que a SPEC não pede' }] }),
    'rev:corretude:i2': () => ({ findings: [], arquivosLidos: ['src/a.js', TESTE] }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.iteracoes, 2);
  assert.match(promptDe(chamadas, 'ponytail:i1'), /fora da área declarada[^\n]*package\.json/);
  assert.doesNotMatch(promptDe(chamadas, 'ponytail:i2'), /fora da área declarada/);
  assert.deepEqual(resultado.arquivosForaDaUnidade, []);
  assert.ok(!resultado.paraConferir.some(l => l.includes('package.json')), JSON.stringify(resultado.paraConferir));
  assert.ok(!chamadas.some(c => c.label.startsWith('recoleta:')), rotulosDe(chamadas).join(', '));
  assert.match(promptDe(chamadas, 'rev:corretude:i2'), /inalterados/);
});

test('297: sem tabela na SPEC, área em prosa ou glob não põe todo arquivo fora da área', async () => {
  const alheio = (path, area = []) => [{ path, relatadoPor: ['U1'], area }];
  for (const [nome, areas, tabela, relatado, fora] of [
    ['prosa', [['camada de soma']], false, 'src/a.js', []],
    ['glob', [['src/**/*.js']], false, 'src/a.js', []],
    ['pasta sem barra no fim', [['src']], false, 'src/a.js', []],
    ['pasta de dois níveis sem barra no fim', [['src/nucleo']], false, 'src/nucleo/a.js', []],
    ['caminho e, em outra unidade, prosa', [['src/a.js'], ['camada de soma']], false, 'src/b.js', []],
    ['prosa, e o arquivo é de outra unidade', [['camada de soma'], ['src/b.js']], false, 'src/b.js', alheio('src/b.js', ['U2'])],
    ['caminhos legíveis', [['src/a.js e testes']], false, 'src/b.js', alheio('src/b.js')],
    ['glob na tabela', [['src/**/*.js']], true, 'src/a.js', alheio('src/a.js')],
  ]) {
    const { resultado } = await rodar({ args: ARGS, overrides: { ...comUnidades(areas, tabela), 'impl:': implRelata(relatado),
      'validar:': o => ({ ...DEFAULTS['validar:'](o), qualityInventory: inventarioLiteral(INVENTARIO_COM(...new Set(['src/a.js', relatado]), TESTE, SPEC_DO_RUN)) }) } });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    assert.deepEqual(resultado.arquivosForaDaUnidade.filter(x => x.path === relatado), fora, nome);
    if (!fora.length) assert.deepEqual(resultado.arquivosForaDaUnidade, [], nome);
  }
});

test('297: decisão do arquiteto segue em todo pedido seguinte à unidade, ao arquiteto e aos revisores, também na iteração seguinte', async () => {
  let decisoes = 0, validou = 0;
  const porUnidade = { U1: consultaPrimeiro(implComPendencia(), 2), U2: implComPendencia({ arquivosTocados: ['src/b.js'] }) };
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'economico' }, overrides: { ...DUAS_UNIDADES,
    'impl:': (o, chamadas) => o.label === 'impl:U2' && chamadas.filter(c => c.label === 'impl:U2').length === 2
      ? consultaPrimeiro(null)() : porUnidade[o.label.slice(5)](o),
    'consulta:': () => decisaoN(++decisoes),
    'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: DOIS_HASHES, ...(validou++ ? {} : { verde: false, falhas: [FALHA_FUNCIONAL] }) }),
    'rev:': () => ({ findings: [achadoDaLente(1)] }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  const quais = prompt => [1, 2, 3].filter(n => prompt.includes('"DECISAO-' + n + '"') && prompt.includes('MOTIVO-' + n) && prompt.includes('RESTRICAO-' + n));
  const vistas = rotulo => chamadas.filter(c => c.label === rotulo).map(c => quais(c.prompt));
  assert.deepEqual(vistas('impl:U1'), [[], [1], [1, 2], [1, 2]], 'cada chamada da unidade leva tudo o que foi decidido para ela');
  assert.deepEqual(vistas('impl:U2'), [[], [], [3]], 'a unidade só recebe as decisões dela');
  assert.deepEqual([vistas('consulta:U1'), vistas('consulta:U2')], [[[], [1]], [[1, 2]]], 'o arquiteto conhece o que já decidiu, inclusive para outra unidade');
  for (const [rotulo, esperado] of [['ponytail:i1', [1, 2]], ['rev:corretude:i1', [1, 2]], ['ponytail:i2', [1, 2, 3]], ['rev:corretude:i2', [1, 2, 3]], ['confirmar:i2', [1, 2, 3]]]) assert.deepEqual(vistas(rotulo), [esperado], rotulo);
  assert.deepEqual(resultado.consultas.map(c => [c.iteracao, c.unidade, c.decisao, c.porque]), [[1, 'U1', 'DECISAO-1', 'MOTIVO-1'], [1, 'U1', 'DECISAO-2', 'MOTIVO-2'], [2, 'U2', 'DECISAO-3', 'MOTIVO-3']]);
  // Também no pedido de estratégia ao arquiteto.
  const travado = await rodar({ args: ADAPTATIVO, overrides: { ...falhasPorCaso([1, 1, 1]), 'impl:': consultaPrimeiro(implComPendencia()), 'consulta:': () => decisaoN(1),
    'estrategia:': () => ({ ...estrategiaLocal(), decisao: 'parar' }) } });
  assert.deepEqual(quais(chamadaUnica(travado.chamadas, 'estrategia:i3').prompt), [1]);
});

test('297: cada consulta leva o que já estava decidido quando ela começou, sem depender do ritmo das outras unidades', async () => {
  // consultas[unidade] = quantas a unidade faz em cada iteração; esperado = decisões que o pedido de cada consulta traz.
  for (const [nome, args, consultas, esperado] of [
    ['em paralelo, só as da própria unidade', MAX, { U1: [2], U2: [1] }, { U1: [[], ['U1-1']], U2: [[]] }],
    ['em paralelo, todas as da iteração anterior', MAX, { U1: [1], U2: [0, 1] }, { U1: [[]], U2: [['U1-1']] }],
    ['em sequência, as de quem rodou antes', ARGS, { U1: [1], U2: [1] }, { U1: [[]], U2: [['U1-1']] }],
    ['adaptativo em paralelo: as consultas são resolvidas uma por vez', { ...MAX, orcamentoChamadas: 80 }, { U1: [1], U2: [1] }, { U1: [[]], U2: [['U1-1']] }],
  ]) {
    const feitas = { U1: 0, U2: 0 };
    const { resultado, chamadas } = await rodar({ args, overrides: { ...DUAS_COM_TABELA, 'ponytail:': falhasPorCaso([])['ponytail:'],
      'impl:': (o, vistas) => {
        const u = o.label.slice(5), rodada = vistas.filter(c => c.label.startsWith('validar:')).length;
        return feitas[u] < consultas[u].slice(0, rodada + 1).reduce((a, n) => a + n, 0) ? consultaPrimeiro(null)() : DUAS_COM_TABELA['impl:'](o);
      },
      'consulta:': o => decisaoN(o.label.slice(9) + '-' + ++feitas[o.label.slice(9)]),
      'validar:': o => ({ ...falhasPorCaso([1])['validar:'](o), hashesDosTestes: DOIS_HASHES }),
    } });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    for (const u of ['U1', 'U2']) assert.deepEqual(chamadas.filter(c => c.label === 'consulta:' + u).map(c => ['U1-1', 'U1-2', 'U2-1'].filter(d => c.prompt.includes('MOTIVO-' + d))), esperado[u], nome + ', ' + u);
  }
});

test('297: em paralelo, a consulta de uma unidade não depende da ordem em que as outras respondem', async () => {
  const pedidos = [];
  for (const lenta of ['U1', 'U2']) {
    const { resultado, chamadas } = await rodar({ args: MAX, overrides: { ...DUAS_UNIDADES,
      'impl:': async (o, chamadas) => {
        if (o.label === 'impl:' + lenta) await new Promise(r => setTimeout(r, 15));
        return chamadas.filter(c => c.label === o.label).length === 1 ? consultaPrimeiro(null)() : { ...DEFAULTS['impl:'](), arquivosTocados: [o.label === 'impl:U1' ? 'src/a.js' : 'src/b.js'] };
      },
      'consulta:': o => decisaoN(o.label.slice(-1)),
      'validar:': o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: DOIS_HASHES, qualityInventory: inventarioLiteral(INVENTARIO_COM('src/a.js', 'src/b.js', TESTE, 'tests/b.test.js', SPEC_DO_RUN)) }),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
    assert.deepEqual(resultado.consultas.map(c => c.unidade), ['U1', 'U2'], 'o relatório segue a ordem da SPEC');
    pedidos.push(['consulta:U1', 'consulta:U2', 'ponytail:i1'].map(r => promptDe(chamadas, r)));
  }
  assert.deepEqual(pedidos[0], pedidos[1]);
});

test('297: a lista completa de refutados sai com motivo, e a refutação anterior chega a quem confirma o mesmo achado de novo', async () => {
  const tres = await rodar({ args: ARGS, overrides: { 'rev:': () => ({ findings: [1, 40, 80].map(n => achadoDaLente(n)) }), 'confirmar:': (_o, c) => ({ real: false, porque: 'motivo ' + c.filter(x => x.label === 'confirmar:i1').length }) } });
  assert.equal(tres.resultado.status, 'verde', JSON.stringify(tres.resultado.detalhe));
  assert.deepEqual(tres.resultado.findingsRefutados.map(f => [f.iteracao, f.origem, f.lente, f.arquivo, f.linha, f.resumo, f.cenario, f.porque]),
    [1, 40, 80].map((n, i) => [1, 'lente', 'corretude', 'src/a.js', n, 'achado ' + n, 'cenário ' + n, 'motivo ' + (i + 1)]));
  assert.ok(tres.resultado.paraConferir.some(l => /^3 finding\(s\).*findingsRefutados.*achado 1/.test(l)), JSON.stringify(tres.resultado.paraConferir));

  // Mesmo problema nas duas iterações, com outro texto e outra linha próxima; o da linha 200 fica longe.
  let vez = 0, validou = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'validar:': o => validou++ ? DEFAULTS['validar:'](o) : { ...DEFAULTS['validar:'](o), verde: false, falhas: [FALHA_FUNCIONAL] },
    'rev:': () => ({ findings: vez++ ? [{ ...achadoDaLente(14), resumo: 'nulo não tratado', cenario: 'outra redação' }, achadoDaLente(200)] : [achadoDaLente(1), achadoDaLente(15)] }),
    'confirmar:': (_o, c) => ({ real: false, porque: c.filter(x => x.label === 'confirmar:i1').length === 1 ? 'a soma está certa' : 'a entrada nula é barrada antes' }),
  } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  const [mesmo, longe] = chamadas.filter(c => c.label === 'confirmar:i2').map(c => c.prompt);
  assert.match(mesmo, /refutad.*iteração 1.*a entrada nula é barrada antes/s);
  assert.ok(!/refutad.*iteração 1/s.test(longe), longe);
  assert.ok(!/iteração 1/.test(promptDe(chamadas, 'confirmar:i1')));
  assert.ok(!mesmo.includes('a soma está certa'), 'com dois achados anteriores ao alcance, vale o mais próximo: ' + mesmo);
  assert.equal(resultado.findingsRefutados.length, 4, 'cada julgamento fica na lista');
  assert.ok(resultado.paraConferir.some(l => /^4 finding\(s\)/.test(l)), 'a contagem é a da lista: ' + JSON.stringify(resultado.paraConferir));
  // Dois problemas diferentes em linhas próximas são dois refutados, mesmo que a lente os descreva pelo mesmo cenário.
  for (const outra of [achadoDaLente(9), { ...achadoDaLente(9), cenario: 'cenário 3' }]) {
    const proximos = await rodar({ args: ARGS, overrides: { 'rev:': () => ({ findings: [achadoDaLente(3), outra] }) } });
    assert.equal(proximos.resultado.findingsRefutados.length, 2);
    assert.ok(proximos.resultado.paraConferir.some(l => /^2 finding\(s\)/.test(l)), JSON.stringify(proximos.resultado.paraConferir));
  }
});

// ── Issue 297, entrega 3: continuação e correção no lugar certo ─────────────────────────────────────────────────────
const naRodada = (o, f) => f(Number(o.label.split(':i')[1]));
const DUAS_COM_TABELA = { ...DUAS_UNIDADES, 'spec:ids': () => ({ ...DUAS_UNIDADES['spec:ids'](), unidades: [{ id: 'U1', arquivos: ['src/a.js'] }, { id: 'U2', arquivos: ['src/b.js'] }] }),
  'impl:': o => ({ ...DEFAULTS['impl:'](), arquivosTocados: [o.label === 'impl:U1' ? 'src/a.js' : 'src/b.js'] }) };

test('297: o mesmo achado com outra redação e linha próxima conta como o mesmo entre iterações', async () => {
  const [vazia, negativa] = [{ ...ACHADO_LOCAL, linha: 3 }, { ...ACHADO_LOCAL, linha: 9, resumo: 'sinal trocado', cenario: 'segunda parcela negativa vira positiva' }];
  const reescrito = { ...vazia, linha: 5, resumo: 'lista sem itens', cenario: 'sem parcelas, a função responde zero em vez de avisar' };
  const longe = { ...negativa, linha: 200 };
  const comLinhas = hashesDosTestes => (o, _c, prompt) => ({ ...falhasPorCaso([])['validar:'](o), hashesDosTestes, qualityInventory: inventarioLiteral(inventarioComLinhas(prompt, { 'src/a.js': 400 })) });
  for (const [nome, args, terceira, passa, segunda = [vazia, negativa], primeira = segunda] of [
    ['rodadasExtras: outra redação', COM_AUTONOMIA, [reescrito], true],
    ['adaptativo: outra redação', ADAPTATIVO, [reescrito], true],
    ['rodadasExtras: os dois reescritos', COM_AUTONOMIA, [reescrito, { ...negativa, linha: 8, cenario: 'parcela abaixo de zero perde o sinal' }], false],
    ['rodadasExtras: achado novo em outro arquivo', COM_AUTONOMIA, [{ ...reescrito, arquivo: 'src/b.js' }], false],
    ['mesmo texto em linha distante', COM_AUTONOMIA, [{ ...vazia, linha: 300 }], true],
    ['dois achados novos perto de um conhecido só', COM_AUTONOMIA, [reescrito, { ...negativa, linha: 4, cenario: 'parcela abaixo de zero perde o sinal' }], false],
    ['achado que desce aos poucos com o código novo', COM_AUTONOMIA, [{ ...reescrito, linha: 33 }], true, [{ ...vazia, linha: 18, cenario: 'sem itens, responde zero' }, longe], [vazia, longe]],
    ['achado de outra lente no mesmo trecho', { ...COM_AUTONOMIA, perfil: 'maximo' }, [{ ...reescrito, daLente: 'seguranca-bordas' }], false],
  ]) {
    const { resultado, chamadas } = await rodar({ args, overrides: { ...falhasPorCaso([]), ...DUAS_COM_TABELA, 'validar:': comLinhas(DOIS_HASHES),
      'rev:': o => naRodada(o, i => ({ findings: ([primeira, segunda, terceira][i - 1] ?? []).filter(f => o.label.startsWith(`rev:${f.daLente ?? 'corretude'}:`)) })) } });
    assert.equal(resultado.status, passa ? 'verde' : 'escalado', nome + ': ' + JSON.stringify(resultado.detalhe));
    assert.deepEqual(resultado.quality.autonomia.rodadas.map(r => r.motivo), passa ? ['menos-bloqueios'] : [], nome);
    if (!passa) assert.equal(resultado.quality.autonomia.parada, 'sem-progresso', nome);
    assert.ok(!chamadas.some(c => c.label.startsWith('estrategia:')), nome);
    assert.ok(!/[Pp]reserve o enunciado/.test(promptDe(chamadas, 'rev:corretude:i3')), 'a lente é nova a cada iteração e não tem o texto anterior para preservar');
  }
  // Na auditoria cada check é um problema, mesmo apontado na mesma linha.
  const comCheck = id => DEFAULTS['ponytail:']().qualityReview.map(r => r.id === id ? { ...r, status: 'issue', finding: { summary: 'problema de ' + id, scenario: 'cenário de ' + id } } : r);
  for (const [terceiro, passa] of [['Q-NAMES', true], ['Q-ERRORS', false]]) {
    const { resultado } = await rodar({ args: COM_AUTONOMIA, overrides: { 'validar:': comLinhas({ [TESTE]: HASH_A }),
      'ponytail:': o => naRodada(o, i => ({ ...falhasPorCaso([])['ponytail:'](o), qualityReview: comCheck([, 'Q-NAMES', 'Q-NAMES', terceiro][i]) })),
      'rev:': o => naRodada(o, i => ({ findings: i < 3 ? [longe] : [] })), 'confirmar:': () => ({ real: true, bloqueante: true, porque: 'reproduzido' }) } });
    assert.equal(resultado.status, passa ? 'verde' : 'escalado', terceiro + ': ' + JSON.stringify(resultado.detalhe));
  }
});

test('297: impressão da worktree omitida ou mal copiada ganha uma recoleta antes de parar o run', async () => {
  const certa = i => hashDeApoio('worktree', 'abcdef'[i - 1]);
  const uma = (args, ruins, recoleta) => rodar({ args, overrides: { ...falhasPorCaso([3, 2, 1]),
    'validar:': o => naRodada(o, i => ({ ...falhasPorCaso([3, 2, 1])['validar:'](o), impressaoWorktree: ruins[i] === undefined ? certa(i) : ruins[i] || undefined })),
    ...(recoleta ? { 'recoleta:impressao:': o => naRodada(o, recoleta) } : {}) } });
  const pedidas = chamadas => rotulosDe(chamadas).filter(l => l.startsWith('recoleta:impressao:'));
  for (const args of [ADAPTATIVO, { ...COM_AUTONOMIA, rodadasExtras: 1 }]) for (const [ruins, esperadas] of [
    [{ 2: '' }, ['recoleta:impressao:i2']], [{ 3: '' }, ['recoleta:impressao:i3']], [{ 3: certa(3).slice(0, -1) + '0' }, ['recoleta:impressao:i3']], [{}, []],
  ]) {
    const { resultado, chamadas } = await uma(args, ruins, i => ({ impressaoWorktree: certa(i) }));
    assert.equal(resultado.status, 'verde', JSON.stringify([ruins, resultado.detalhe]));
    assert.equal(resultado.numeros.iteracoes, 4);
    assert.deepEqual(pedidas(chamadas), esperadas, JSON.stringify(ruins));
    for (const r of esperadas) assert.match(promptDe(chamadas, r), /hashes-testes\.mjs' --impressao/);
  }
  // Sem a impressão da segunda rodada, a da terceira não muda a decisão: nenhuma outra chamada.
  const semVolta = await uma(ADAPTATIVO, { 2: '', 3: '' }, () => ({ impressaoWorktree: 'invalida' }));
  assert.equal(semVolta.resultado.quality.autonomia.parada, 'impressao-indisponivel');
  assert.deepEqual(pedidas(semVolta.chamadas), ['recoleta:impressao:i2']);
  assert.match(semVolta.resultado.acao, /impressão.*recoleta/s);
  // Arquivo de pendências dentro da área de uma unidade: a impressão não serve para comparar árvores, e não há o que recolher.
  const naArea = await rodar({ args: { ...COM_AUTONOMIA, pendenciasPath: 'src/pendencias.md' }, overrides: { ...falhasPorCaso([3, 2, 1]), ...comUnidades([['src/']]),
    'validar:': o => ({ ...falhasPorCaso([3, 2, 1])['validar:'](o), impressaoWorktree: undefined }) } });
  assert.equal(naArea.resultado.status, 'escalado', JSON.stringify(naArea.resultado.detalhe));
  assert.deepEqual(pedidas(naArea.chamadas), []);
  // Sem autonomia a impressão não decide nada: segue opcional, sem custo.
  const comum = await uma(ARGS, { 1: '', 2: '', 3: '' });
  assert.deepEqual(pedidas(comum.chamadas), []);
});

test('297: a ação final diz a causa real da parada e o saldo que sobrou', async () => {
  const mesma = { 'validar:': o => ({ ...falhasPorCaso([1, 1, 1, 1, 1])['validar:'](o), impressaoWorktree: IMP_C }) };
  const cinco = falhasPorCaso([1, 1, 1, 1, 1]);
  const arquiteto = extra => ({ 'estrategia:': o => ({ ...estrategiaLocal('Isolar ' + o.label), ...extra }), 'parecer:': () => ({ aprovar: true, porque: 'sustenta' }) });
  for (const [parada, args, extra, causa] of [
    ['estrategias-esgotadas', ADAPTATIVO, arquiteto(), /duas mudanças de estratégia/],
    ['parecer-de-parada', ADAPTATIVO, arquiteto({ decisao: 'parar' }), /arquiteto/],
    ['sem-progresso', ADAPTATIVO, arquiteto({ decisao: 'continuar' }), /não (reduziu|trouxe)/],
    ['avaliacao-incompleta', ADAPTATIVO, arquiteto({ causa: ' ' }), /arquiteto.*incompleta/],
    ['parecer-desfavoravel', ADAPTATIVO, { ...arquiteto(), 'parecer:': () => ({ aprovar: false, porque: 'não sustenta' }) }, /revisor.*(reprovou|recusou)/],
    ['parecer-incompleto', ADAPTATIVO, { ...arquiteto(), 'parecer:': () => ({ aprovar: true, porque: ' ' }) }, /revisor/],
    ['estrategia-repetida', ADAPTATIVO, { ...arquiteto(), 'estrategia:': () => estrategiaLocal() }, /repetiu/],
    ['arvore-repetida', { ...COM_AUTONOMIA, rodadasExtras: 1 }, mesma, /árvore/],
    ['sem-progresso', { ...COM_AUTONOMIA, rodadasExtras: 1 }, {}, /não (reduziu|trouxe)/],
    ['sem-correcao-local-comprovada', { ...COM_AUTONOMIA, rodadasExtras: 1 }, { 'validar:': o => ({ ...cinco['validar:'](o), falhas: [{ ...FALHA_FUNCIONAL, natureza: 'indeterminada' }] }) }, /unidade/],
  ]) {
    const { resultado } = await rodar({ args, overrides: { ...cinco, ...extra } });
    assert.equal(resultado.status, 'escalado', parada);
    assert.equal(resultado.quality.autonomia.parada, parada);
    assert.match(resultado.acao, causa, parada + ': ' + resultado.acao);
    assert.ok(!/além do teto/.test(resultado.acao), parada + ': ' + resultado.acao);
    const { restantes, limite } = resultado.numeros.orcamento ?? {};
    assert.match(resultado.acao, limite ? new RegExp(`${restantes} de ${limite} chamadas`) : /1 de 1 rodada/, parada + ': ' + resultado.acao);
  }
  const teto = await rodar({ args: ARGS, overrides: cinco });
  assert.match(teto.resultado.acao, /teto de 3 iterações/);
  // O orçamento acaba no meio de uma rodada ou não cobre a seguinte.
  for (const [orcamentoChamadas, causa] of [[16, /insuficiente/], [21, /o saldo de chamadas não cobre outra rodada completa/]]) {
    const { resultado } = await rodar({ args: { ...ADAPTATIVO, orcamentoChamadas }, overrides: falhasPorCaso([3, 2, 1, 1]) });
    assert.equal(resultado.quality.autonomia.parada, 'orcamento-esgotado');
    assert.match(resultado.acao, causa);
    assert.ok(resultado.acao.includes(`${resultado.numeros.orcamento.restantes} de ${orcamentoChamadas}`), resultado.acao);
  }
  const semRodadas = await rodar({ args: { ...COM_AUTONOMIA, rodadasExtras: 1 }, overrides: falhasPorCaso([3, 2, 1, 1]) });
  assert.equal(semRodadas.resultado.quality.autonomia.parada, 'orcamento-esgotado');
  assert.match(semRodadas.resultado.acao, /as rodadas extras acabaram.*0 de 1 rodada/);
});

test('297: teste vermelho da SPEC vira correção só da unidade dona do critério', async () => {
  const T2_CMD = repro('C2', 'tests/b.test.js').comando;
  const vermelho = (...ids) => o => ({ ...DEFAULTS['validar:'](o), hashesDosTestes: DOIS_HASHES, ...(o.label === 'validar:i1' ? {
    verde: false, execucoes: ['T1', 'T2'].map(t => execucao(t, !ids.includes(t))),
    falhas: [{ comando: T2_CMD, resumo: 'soma errada', natureza: 'funcional', evidencia: 'AssertionError: 3 !== 4' }] } : { execucoes: [execucao('T1', true), execucao('T2', true)] }) });
  const recebeu = (chamadas, u) => { const f = correcoesDoPrompt(promptDe(chamadas, 'impl:' + u, 1)); return [f.findings.map(x => x.teste), f.validacoes.map(x => x.comando)]; };
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...DUAS_COM_TABELA, 'validar:': vermelho('T2') } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.deepEqual([recebeu(chamadas, 'U1'), recebeu(chamadas, 'U2')], [[[], []], [['T2'], [T2_CMD]]]);
  assert.match(promptDe(chamadas, 'impl:U1', 1), /[Nn]enhuma correção.*desta unidade/);
  assert.ok(!/[Nn]enhuma correção.*desta unidade/.test(promptDe(chamadas, 'impl:U2', 1)));
  assert.deepEqual(resultado.quality.iterations.length, 2);

  // Duas donas do critério: as duas recebem. Comando do projeto que falha também segue para todas.
  const compartilhado = { ...DUAS_COM_TABELA, 'spec:validar': () => { const s = DUAS['spec:validar'](); return { ...s, unidades: s.unidades.map(u => ({ ...u, criterios: ['C1', 'C2'] })) }; } };
  const ambas = await rodar({ args: ARGS, overrides: { ...compartilhado, 'validar:': vermelho('T2') } });
  assert.deepEqual([recebeu(ambas.chamadas, 'U1'), recebeu(ambas.chamadas, 'U2')], [[['T2'], [T2_CMD]], [['T2'], [T2_CMD]]]);
  const doProjeto = await rodar({ args: { ...ARGS, validacoes: [T2_CMD] }, overrides: { ...DUAS_COM_TABELA, 'validar:': vermelho('T2') } });
  assert.deepEqual([recebeu(doProjeto.chamadas, 'U1'), recebeu(doProjeto.chamadas, 'U2')], [[[], [T2_CMD]], [['T2'], [T2_CMD]]]);
});

test('297: teste da SPEC que segue vermelho depois da correção da dona vai a todas as unidades, com o relato e as decisões dela', async () => {
  const T2_CMD = repro('C2', 'tests/b.test.js').comando, causa = 'a causa está em src/a.js, da U1';
  const preservacao = { 'spec:ids': () => ({ ...DUAS_COM_TABELA['spec:ids'](), tipos: { C1: 'reproducao', C2: 'preservacao' } }),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1'), controle('C2', 'tests/b.test.js')] }),
    'tdd:vermelho': (o, c, p) => ({ ...DEFAULTS['tdd:vermelho'](o, c, p), hashesDosTestes: DOIS_HASHES, execucoes: [execucao('T1', false), execucao('T2', true)] }) };
  const correcoes = (chamadas, u, vez) => { const f = correcoesDoPrompt(chamadas.filter(c => c.label === 'impl:' + u).at(vez).prompt); return [f.findings.map(x => x.teste), f.validacoes.map(x => x.comando)]; };
  for (const [nome, perfil, extra] of [['reprodução', 'economico', {}], ['reprodução em paralelo', 'balanceado', {}], ['preservação', 'economico', preservacao], ['preservação em paralelo', 'balanceado', preservacao]]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil }, overrides: { ...DUAS_COM_TABELA, ...extra,
      // Na segunda rodada a dona consulta o arquiteto, e a decisão é que a outra unidade corrija.
      'impl:': (o, feitas) => o.label === 'impl:U1' ? DUAS_COM_TABELA['impl:'](o)
        : feitas.filter(c => c.label === 'impl:U2').length === 2 ? { status: 'bloqueada', resumo: 'parei', escada: [], consulta: { contexto: causa, decisaoNecessaria: 'quem corrige?', opcoes: [] } }
        : { ...DUAS_COM_TABELA['impl:'](o), pendencias: [causa] },
      'consulta:': () => ({ furoNaSpec: false, decisao: 'a U1 corrige src/a.js', porque: 'o arquivo é dela', restricoes: [] }),
      // Só a U1 conserta, e só quando o pedido dela traz o teste.
      'validar:': (o, feitas) => { const passou = feitas.some(c => c.label === 'impl:U1' && /"teste":"T2"/.test(c.prompt));
        return { ...DEFAULTS['validar:'](o), hashesDosTestes: DOIS_HASHES, verde: passou, execucoes: [execucao('T1', true), execucao('T2', passou)],
          falhas: passou ? [] : [{ comando: T2_CMD, resumo: 'soma errada', natureza: 'funcional', evidencia: 'AssertionError: 3 !== 4' }] }; } } });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    assert.equal(resultado.iteracoes, 3, nome);
    assert.deepEqual([1, 2].map(vez => correcoes(chamadas, 'U1', vez)), [[[], []], [['T2'], [T2_CMD]]], nome + ': a primeira correção é só da dona');
    assert.deepEqual(correcoes(chamadas, 'U2', -1), [['T2'], [T2_CMD]], nome);
    const [segunda, terceira] = chamadas.filter(c => c.label === 'impl:U1').slice(1).map(c => c.prompt);
    assert.match(terceira, /Segue vermelho depois da correção da unidade dona do critério \(U2\): T2\./, nome);
    for (const trecho of [causa, 'a U1 corrige src/a.js']) assert.ok(terceira.includes(trecho) && !segunda.includes(trecho), nome + ': ' + trecho);
    assert.doesNotMatch(terceira, /[Nn]enhuma correção.*desta unidade/, nome);
    assert.ok(![segunda, chamadas.filter(c => c.label === 'impl:U2').at(-1).prompt].some(p => /segue vermelho depois/i.test(p)), nome);
  }
  // Só o mesmo teste, vermelho nas duas iterações, vai a todas. Na última linha, o alvo do contrato sumiu na primeira, e o vermelho só constou da validação.
  const rodada = (vermelho, sem) => ({ hashesDosTestes: DOIS_HASHES, verde: !vermelho, execucoes: ['T1', 'T2'].filter(t => t !== sem).map(t => execucao(t, t !== vermelho)),
    falhas: vermelho ? [{ comando: vermelho === 'T1' ? repro('C1').comando : T2_CMD, resumo: 'soma errada', natureza: 'funcional', evidencia: 'AssertionError: 3 !== 4' }] : [] });
  const semAlvo = { qualityInventory: inventarioLiteral({ ...INVENTARIO_COM('src/b.js', TESTE, 'tests/b.test.js', SPEC_DO_RUN), uninspected: ['src/a.js'], errors: ['src/a.js: arquivo ausente ou ignorado: src/a.js'] }) };
  for (const [nome, rodadas, u1, u2] of [
    ['outro teste', [rodada('T1'), rodada('T2')], [['T1'], []], [[], ['T2']]],
    ['sem execução na primeira', [rodada(null, 'T2'), rodada('T2')], [[], []], [['T2'], ['T2']]],
    ['sem execução na segunda', [rodada('T2'), rodada(null, 'T2')], [[], []], [['T2'], ['T2']]],
    ['vermelho só na validação', [{ ...rodada('T2'), ...semAlvo }, rodada('T2')], [[undefined], ['T2']], [[], ['T2']]],
  ]) {
    const medir = o => naRodada(o, i => ({ ...DEFAULTS['validar:'](o), ...(rodadas[i - 1] ?? rodada()) }));
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { ...DUAS_COM_TABELA, 'validar:': medir, 'recoleta:execucoes:': medir } });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    assert.deepEqual(['U1', 'U2'].map(u => [1, 2].map(vez => correcoes(chamadas, u, vez)[0])), [u1, u2], nome);
  }
});

// ── Issue 297, entrega 4: unidades com arquivo repetido ─────────────────────────────────────────────────────────────
// Cada unidade responde depois de uma pausa: quem já foi chamado nesse momento roda junto com ela.
const comUnidades = (areas, tabela = true) => ({
  'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), ...(tabela ? { unidades: areas.map((arquivos, i) => ({ id: 'U' + (i + 1), arquivos })) } : {}) }),
  'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades: areas.map((arquivos, i) => ({ id: 'U' + (i + 1), titulo: 'unidade', arquivos: arquivos.join(', '), criterios: ['C1'] })) }) });
async function aoMesmoTempo(areas, { tabela = true, args = { ...ARGS, perfil: 'balanceado' }, overrides = {} } = {}) {
  const juntas = {};
  const r = await rodar({ args, atraso: 5, overrides: { ...comUnidades(areas, tabela), ...overrides,
    'impl:': (o, chamadas, p) => { juntas[o.label.slice(5)] ??= rotulosDe(chamadas).filter(l => l.startsWith('impl:') && l !== o.label).map(l => l.slice(5)); return (overrides['impl:'] ?? (() => DEFAULTS['impl:']()))(o, chamadas, p); } } });
  return { ...r, juntas, ordem: rotulosDe(r.chamadas).filter(l => /^(impl|consulta):/.test(l)) };
}

test('297: unidades que dividem arquivo rodam em sequência, na ordem da SPEC, e as outras seguem em paralelo', async () => {
  for (const [nome, u1, u2, dividem, tabela] of [
    ['mesmo arquivo', ['src/a.js'], ['src/b.js', 'src/a.js'], true],
    ['diretório que contém o arquivo da outra', ['src/'], ['src/b.js'], true],
    ['arquivo dentro do diretório da outra', ['src/a.js'], ['src/'], true],
    ['mesmo diretório', ['src/a.js', 'telas/'], ['src/b.js', 'telas/'], true],
    ['mesmo arquivo, SPEC sem tabela', ['src/a.js'], ['src/a.js'], true, false],
    ['arquivos próprios', ['src/a.js'], ['src/b.js'], false],
    ['diretório com nome parecido', ['src/a/'], ['src/ab.js'], false],
    ['teste da SPEC citado nas duas', ['src/a.js', TESTE], ['src/b.js', TESTE], false],
    ['palavra repetida no texto da SPEC sem tabela', ['componentes', 'src/a.js'], ['componentes', 'src/b.js'], false, false],
  ]) {
    const { resultado, juntas, ordem, chamadas, logs } = await aoMesmoTempo([u1, u2, ['lib/c.js']], { tabela });
    assert.equal(resultado.status, 'verde', nome + ': ' + JSON.stringify(resultado.detalhe));
    assert.deepEqual(juntas.U1, dividem ? ['U3'] : ['U2', 'U3'], nome);
    assert.deepEqual(juntas.U2, ['U1', 'U3'], nome);
    if (dividem) assert.deepEqual(ordem, ['impl:U1', 'impl:U3', 'impl:U2'], nome);
    assert.equal(/divide arquivo com U1/.test(promptDe(chamadas, 'impl:U2')), dividem, nome);
    assert.ok(!/divide arquivo com/.test(promptDe(chamadas, 'impl:U1') + promptDe(chamadas, 'impl:U3')), nome);
    assert.equal(logs.some(l => /em sequência.*U1.*U2/.test(l)), dividem, nome);
  }
  // A raiz contém tudo, e cada unidade espera todas as anteriores com que divide arquivo.
  assert.deepEqual((await aoMesmoTempo([['src/a.js'], ['lib/b.js'], ['./']])).juntas, { U1: ['U2'], U2: ['U1'], U3: ['U1', 'U2'] });
  assert.deepEqual((await aoMesmoTempo([['src/a.js'], ['src/a.js', 'src/b.js'], ['src/b.js']])).juntas, { U1: [], U2: ['U1'], U3: ['U1', 'U2'] });
  // O relatório segue a ordem da SPEC, não a das levas. No perfil sequencial a ordem de execução também.
  const areas = [['src/a.js'], ['src/a.js'], ['lib/c.js']];
  const semResposta = await aoMesmoTempo(areas, { overrides: { 'impl:': o => o.label === 'impl:U2' ? null : DEFAULTS['impl:']() } });
  assert.deepEqual(semResposta.resultado.unidades.map(u => [u.unidade, u.status]), [['U1', 'concluida'], ['U2', 'erro'], ['U3', 'concluida']]);
  assert.deepEqual((await aoMesmoTempo(areas, { args: ARGS })).ordem, ['impl:U1', 'impl:U2', 'impl:U3']);
});

test('297: consulta aberta é resolvida antes de começar a unidade que divide arquivo', async () => {
  const pede = { status: 'bloqueada', resumo: 'parei', escada: [], consulta: { contexto: 'dois formatos', decisaoNecessaria: 'qual formato?', opcoes: ['A', 'B'] } };
  for (const [perfil, autonomia] of [['balanceado', { orcamentoChamadas: 80 }], ['balanceado', {}], ['economico', {}]]) {
    const { resultado, ordem, chamadas } = await aoMesmoTempo([['src/a.js'], ['src/a.js']], { args: { ...ARGS, perfil, ...autonomia }, overrides: {
      'impl:': (o, feitas) => feitas.filter(c => c.label === o.label).length === 1 ? pede : DEFAULTS['impl:'](),
      'consulta:': o => decisaoN(o.label === 'consulta:U1' ? 1 : 2), 'ponytail:': falhasPorCaso([])['ponytail:'] } });
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
    assert.deepEqual(ordem, ['U1', 'U2'].flatMap(u => ['impl:' + u, 'consulta:' + u, 'impl:' + u]), perfil);
    assert.ok(promptDe(chamadas, 'consulta:U2').includes(decisaoN(1).decisao), perfil + ': a decisão da primeira segue na consulta da segunda');
  }
});

test('297: prova legada aprovada também roda contra os sobreviventes da mutação', async () => {
  const { chamadas } = await rodar({ args: { ...ARGS, perfil: 'balanceado', validacoes: ['npm run lint', 'npm test'] }, overrides: cenarioLegado() });
  const projeto = JSON.parse(/--projeto '(\[.*?\])'/.exec(promptDe(chamadas, 'mutar:medir:i1'))?.[1] ?? '[]');
  assert.equal(projeto.length, 2);
  assert.ok(projeto[0].includes(LEGADO), 'a prova legada vem antes: roda um arquivo só');
  assert.equal(projeto[1], 'npm test');
});
