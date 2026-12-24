// Teste COMPORTAMENTAL do harness do criativo-fluxo — o script roda de verdade, com agentes
// SIMULADOS: comandos dos prompts, arquivos alegados, imagens e APIs não são executados.
// Molde: plugins/odin/tests/harness-dev-loop.test.mjs. O `test_harness_contracts.py`
// trava marcadores; aqui cada fix da revisão 1.0.1 é visto rodando.

import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  MANIFESTO, SAIDA, COMPOR, GERAR, COMPOR_TEXTO, ACOES_V2, ACOES_V2_TEXTO, ROTA,
  ROTA_TEXTO, CRITICA, DEFAULTS,
} from './support/fixtures-harness.mjs';

const HARNESS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'criativo-fluxo', 'harness', 'criativo.mjs');
const FONTE = readFileSync(HARNESS, 'utf8');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function corpoDoScript(src) {
  const linhas = src.split('\n');
  const fimMeta = linhas.findIndex((l) => l === '}');
  assert.ok(fimMeta > 0);
  return linhas.slice(fimMeta + 1).join('\n');
}

function responder(label, overrides) {
  const tabela = { ...DEFAULTS, ...overrides };
  const chave = Object.keys(tabela).find((k) => label === k || (k.endsWith(':') && label.startsWith(k)));
  return chave ? tabela[chave] : null;
}

async function rodar({ args, overrides = {}, fonte = FONTE }) {
  const chamadas = [];
  const agent = async (prompt, opts) => {
    chamadas.push({ label: opts.label, opts, prompt });
    const fn = responder(opts.label, overrides);
    if (!fn) throw new Error(`label sem resposta no teste: ${opts.label}`);
    const resposta = await fn(opts, chamadas, prompt);
    // Os casos dizem só os findings: a frase e a lista da crítica vêm da fixture (undefined explícito as apaga).
    return resposta && opts.label.startsWith('crit:') ? { ...CRITICA, ...resposta } : resposta;
  };
  const parallel = async (thunks) => Promise.all(thunks.map((t) => Promise.resolve().then(t).catch(() => null)));
  const fn = new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', corpoDoScript(fonte));
  const resultado = await fn(args, agent, parallel, () => {}, () => {});
  return { resultado, chamadas };
}

const ROTAS = { estagio: 'rotas', briefPath: 'brief.md', python: '.venv/bin/python', hoje: '2026-09-02' };
const PRODUZIR = { estagio: 'produzir', rotasPath: 'rotas.md', python: '.venv/bin/python', hoje: '2026-09-02' };
const labels = (chamadas, prefixo) => chamadas.filter((c) => c.label.startsWith(prefixo));

test('estagio inválido e args faltando morrem antes de qualquer agente', async () => {
  const r1 = await rodar({ args: { estagio: 'voar' } });
  assert.equal(r1.resultado.status, 'erro');
  assert.equal(r1.resultado.fase, 'Args');
  const r2 = await rodar({ args: { estagio: 'produzir', python: 'p' } });
  assert.match(r2.resultado.detalhe, /rotasPath/);
  assert.equal(r2.chamadas.length, 0);
});

test('rotas: brief recusado no briefing interrogado bloqueia com custo zero — nenhum rough', async () => {
  const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => ({ ok: false, motivo: 'sem headline aprovada' }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Rotas');
  assert.match(resultado.detalhe, /headline/);
  assert.equal(labels(chamadas, 'rough:').length, 0);
});

test('rotas: um rough por rota, no mecânico, e o run para em aguardando-rota (quem aprova é o humano)', async () => {
  const { resultado, chamadas } = await rodar({ args: ROTAS });
  assert.equal(resultado.status, 'aguardando-rota');
  assert.equal(labels(chamadas, 'rough:').length, 2);
  assert.ok(labels(chamadas, 'rough:').every((c) => c.opts.agentType === 'hermes:mecanico-de-criativo'));
  assert.ok(resultado.rotas.every((r) => r.rough));
  assert.equal(resultado.modelos.porStep.rotas.modelo, 'fable');
});

test('formatoAnuncio só trafega na rota e não substitui formato ou opções do compositor', async () => {
  const dir = structuredClone(DEFAULTS['rotas:dirigir']());
  const [a, b] = dir.rotas;
  a.formatoAnuncio = 'mensagem-de-celular';
  b.formatoAnuncio = 'post-it';
  dir.manifesto.scripts[0].campos.opcoes.estilo = { flag: '--estilo' };
  a.acoes[1] = { ...COMPOR, formato: '4-5', opcoes: { estilo: 'conversa' } };
  const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => dir } });
  const diretor = labels(chamadas, 'rotas:dirigir')[0];
  const schema = diretor.opts.schema.properties.rotas.items;
  assert.equal(schema.properties.formatoAnuncio.type, 'string');
  assert.ok(!schema.required.includes('formatoAnuncio'));
  assert.equal(schema.properties.estilo, undefined);
  assert.equal(schema.additionalProperties, false);
  assert.match(diretor.prompt, /formatoAnuncio/);
  assert.equal(resultado.status, 'aguardando-rota');
  assert.deepEqual(resultado.rotas.map(r => r.formatoAnuncio), ['mensagem-de-celular', 'post-it']);
  assert.ok(resultado.rotas.every(r => !('estilo' in r)));
  assert.equal(labels(chamadas, 'producao:').length, 0);

  const producao = await rodar({ args: PRODUZIR, overrides: {
    'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), manifesto: dir.manifesto,
      rota: { ...ROTA, formato: '4-5', acoes: [a.acoes[1]] } }),
  } });
  assert.equal(producao.resultado.status, 'verde');
  const comando = labels(producao.chamadas, 'composicao:')[0].prompt;
  assert.match(comando, /--formato 4-5\b/);
  assert.match(comando, /--estilo conversa\b/);
  assert.doesNotMatch(comando, /formatoAnuncio|mensagem-de-celular/);
});

test('formatoAnuncio ausente preserva rotas anteriores sem inventar valor', async () => {
  const { resultado } = await rodar({ args: ROTAS });
  assert.equal(resultado.status, 'aguardando-rota');
  assert.ok(resultado.rotas.every(r => !('formatoAnuncio' in r) && !('estilo' in r)));
});

test('formatoAnuncio inválido, repetido ou enviado na chave antiga para antes dos roughs', async () => {
  for (const campos of [{ estilo: 'quiz' }, { linguagem: 'cartaz' }, { comandoRough: 'legado' }, { formatoAnuncio: '  ' }, { formatoAnuncio: 42 },
    { formatoAnuncio: ' Quiz ' }, { formatoAnuncio: 'cartaz', estilo: 'post-it' }]) {
    const dir = DEFAULTS['rotas:dirigir']();
    dir.rotas[0].formatoAnuncio = 'quiz';
    Object.assign(dir.rotas[1], campos);
    const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => dir } });
    assert.equal(resultado.status, 'erro', JSON.stringify(campos));
    assert.match(resultado.detalhe, 'estilo' in campos || 'linguagem' in campos || 'comandoRough' in campos ? /campo extra/ : /formatoAnuncio/);
    assert.equal(labels(chamadas, 'rough:').length, 0);
  }
});

test('rotas: diretor promovido a fable que não retorna cai pro opus e desliga a promoção', async () => {
  const { resultado } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': (opts) => (opts.model === 'fable' ? null : DEFAULTS['rotas:dirigir']()) } });
  assert.equal(resultado.status, 'aguardando-rota');
  assert.equal(resultado.fallbacks[0].de, 'fable (promoção)');
  assert.match(resultado.modelos.porStep.rotas.modelo, /^opus/);
});

test('rotas: nenhum rough gerado interrompe — sem reconciliação não há escolha visual', async () => {
  const { resultado } = await rodar({ args: ROTAS, overrides: { 'rough:': () => ({ ok: false, artefatos: [], falhas: [{ comando: 'x', resumo: 'API caiu' }] }) } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.requerReconciliacao, true);
  assert.equal(resultado.fase, 'Roughs');
});

test('produzir: portão sem rota_aprovada bloqueia e nenhuma API de imagem é gasta', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { 'portao:validar': () => ({ ok: true, aprovada: false, renderJaExiste: false, reproduzir: false, roughExiste: false }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Portão');
  assert.equal(labels(chamadas, 'producao:').length, 0);
});

test('produzir: rota aprovada sem rough no disco bloqueia — a escolha é visual', async () => {
  const { resultado } = await rodar({ args: PRODUZIR, overrides: { 'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), roughExiste: false }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.match(resultado.detalhe, /rough/);
});

test('produzir: render já existente sem reproduzir:true bloqueia; com reproduzir:true segue', async () => {
  const r1 = await rodar({ args: PRODUZIR, overrides: { 'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), renderJaExiste: true }) } });
  assert.equal(r1.resultado.status, 'bloqueado');
  assert.match(r1.resultado.detalhe, /reproduzir/);
  const r2 = await rodar({ args: PRODUZIR, overrides: { 'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), renderJaExiste: true, reproduzir: true }) } });
  assert.equal(r2.resultado.status, 'verde');
});

test('produzir: comando de overlay sem {{BASE}} em arquétipo IA bloqueia; portão aprovado sem rota completa é erro', async () => {
  const r1 = await rodar({ args: PRODUZIR, overrides: { 'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), rota: { ...ROTA, acoes: [{ ...COMPOR, base: 'base.png' }] } }) } });
  assert.equal(r1.resultado.status, 'bloqueado');
  assert.match(r1.resultado.detalhe, /\{\{BASE\}\}/);
  const r2 = await rodar({ args: PRODUZIR, overrides: { 'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), rota: { n: 1 } }) } });
  assert.equal(r2.resultado.status, 'erro');
  assert.equal(r2.resultado.fase, 'Portão');
  assert.doesNotMatch(r2.resultado.acao, /resumeFromRunId/);
  assert.match(r2.resultado.acao, /rota aprovada/);
});

test('produzir (IA): candidatos → seleção pelo validador → a base escolhida entra no comando de composição em código', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.rodadasIa, 1);
  assert.deepEqual([resultado.selecao.escolhido, resultado.candidatos.map(c => c.path)], [candidato(2, 1).path, [1, 2, 3].map(k => candidato(k, 1).path)]);
  assert.equal(labels(chamadas, 'selecao:')[0].opts.agentType, 'hermes:validador-de-criativo');
  const composicao = labels(chamadas, 'composicao:')[0].prompt;
  assert.ok(composicao.includes('--base marketing/criativos/base/slug1__rota1__cand2_iter1.png'), 'o candidato selecionado substitui {{BASE}}');
  assert.ok(!composicao.includes('{{BASE}}'));
  assert.equal(resultado.pacote, 'pacotes/slug1');
});

test('relatório não atribui effort a step que o harness despachou sem effort', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, tiering: { efforts: { producao: 'high' } } } });
  const { porStep } = resultado.modelos;
  assert.equal(labels(chamadas, 'portao:')[0].opts.effort, undefined);
  assert.equal(porStep.portao.effort, 'não definido pelo harness (o runtime decide)');
  assert.equal(labels(chamadas, 'producao:')[0].opts.effort, 'high');
  assert.equal(porStep.producao.effort, 'high');
});

test('produzir (IA): seleção que aponta path fora dos candidatos é erro', async () => {
  const { resultado } = await rodar({ args: PRODUZIR, overrides: { 'selecao:': () => ({ escolhido: 'inventado.png', ranking: [] }) } });
  assert.equal(resultado.status, 'erro');
  assert.match(resultado.detalhe, /fora dos candidatos/);
  assert.doesNotMatch(resultado.acao, /resumeFromRunId/);
  assert.match(resultado.acao, /candidatos já gerados/);
});

test('produzir (texto): zero chamadas de geração de imagem, composição direta, verde', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { 'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), rota: ROTA_TEXTO }) } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.rodadasIa, 0);
  assert.equal(labels(chamadas, 'producao:').length, 0);
  assert.equal(labels(chamadas, 'selecao:').length, 0);
});

test('produzir: pre-flight que não retorna, cego, ou que reprova sem falha nomeada — três erros fail-closed', async () => {
  const r1 = await rodar({ args: PRODUZIR, overrides: { 'preflight:': () => null } });
  assert.equal(r1.resultado.status, 'erro');
  const r2 = await rodar({ args: PRODUZIR, overrides: { 'preflight:': () => ({ ok: true, artefatos: [], falhas: [] }) } });
  assert.match(r2.resultado.detalhe, /cego/);
  const r3 = await rodar({ args: PRODUZIR, overrides: { 'preflight:': () => ({ ok: false, artefatos: [SAIDA], falhas: [] }) } });
  assert.match(r3.resultado.detalhe, /sem reportar falha nomeada/);
  assert.match(r1.resultado.acao, /resumeFromRunId/);
  assert.ok(!r1.resultado.requerRunNovo);
  for (const { resultado } of [r2, r3]) {
    assert.equal(resultado.requerRunNovo, true);
    assert.match(resultado.acao, /render.*script.*venv/i);
    assert.doesNotMatch(resultado.acao, /resumeFromRunId/);
  }
  for (const { resultado, chamadas } of [r1, r2, r3]) {
    assert.equal(resultado.status, 'erro');
    assert.equal(labels(chamadas, 'crit:').length, 0);
    assert.equal(labels(chamadas, 'correcao:').length, 0);
    assert.equal(labels(chamadas, 'pacote:').length, 0);
  }
});

// Fixtures do pre-flight: o controlador é real; o retorno do mecânico é SIMULADO.
const FALHA_SCRIPT = {
  comando: 'fixture-python fixture-validar.py out.png --arquetipo produto-isolado',
  criterio: 'script',
  resumo: "argument --arquetipo: invalid choice: 'produto-isolado' (choose from texto, fototexto, produtotexto)",
};
const FALHA_VISUAL = { comando: 'fixture-validar.py out.png', criterio: 'dimensao', resumo: 'dimensão diferente do formato' };

for (const [caso, preflight] of [
  ['flag inválida', { ok: false, artefatos: [SAIDA], falhas: [FALHA_SCRIPT] }],
  ['ok=true contraditório', { ok: true, artefatos: [SAIDA], falhas: [FALHA_SCRIPT] }],
  ['check visual misturado com erro operacional', { ok: false, artefatos: [SAIDA], falhas: [FALHA_VISUAL, FALHA_SCRIPT] }],
  ['erro operacional sem artefato', { ok: false, artefatos: [], falhas: [FALHA_SCRIPT] }],
]) {
  test(`produzir: pre-flight com ${caso} encerra erro e preserva evidência antes da crítica`, async () => {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { 'preflight:': () => structuredClone(preflight) } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.fase, 'Produzir');
    assert.equal(resultado.iteracao, 1);
    assert.deepEqual(resultado.preflight, preflight);
    assert.equal(resultado.requerRunNovo, true);
    assert.equal(labels(chamadas, 'preflight:').length, 1);
    assert.equal(chamadas.at(-1).label, 'preflight:i1', 'nenhum agente deve ser chamado após a falha operacional');
    for (const prefixo of ['crit:', 'confirmar:', 'correcao:', 'pacote:']) {
      assert.equal(labels(chamadas, prefixo).length, 0, `${prefixo} não deve tratar erro de script`);
    }
  });
}

test('produzir: falha visual de pre-flight segue para crítica e correção sem receber verde', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    'preflight:': () => ({ ok: false, artefatos: [SAIDA], falhas: [FALHA_VISUAL] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(labels(chamadas, 'crit:').length, 1);
  assert.equal(labels(chamadas, 'correcao:').length, 1);
  assert.ok(labels(chamadas, 'correcao:')[0].prompt.includes(JSON.stringify([FALHA_VISUAL])));
  assert.equal(labels(chamadas, 'pacote:').length, 1);
});

for (const [caso, segundoPreflight, status] of [
  ['corrigido fecha verde', { ok: true, artefatos: [SAIDA], falhas: [], checks: [{ nome: 'texto_fiel', status: 'pass' }] }, 'verde'],
  ['com erro de script encerra antes de nova crítica', { ok: false, artefatos: [SAIDA], falhas: [FALHA_SCRIPT] }, 'erro'],
]) {
  test(`produzir: check visual permite recomposição e o pre-flight seguinte ${caso}`, async () => {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      'preflight:': (opts) => opts.label === 'preflight:i1'
        ? { ok: false, artefatos: [SAIDA], falhas: [FALHA_VISUAL] }
        : structuredClone(segundoPreflight),
      'correcao:': () => ({ resumo: 'recompõe dimensão', acoes: ACOES_V2, promptIa: null, copyCorrigida: null }),
    } });
    assert.equal(resultado.status, status);
    assert.deepEqual(resultado.preflight, segundoPreflight);
    assert.equal(labels(chamadas, 'preflight:').length, 2);
    assert.equal(labels(chamadas, 'composicao:').length, 2);
    assert.equal(labels(chamadas, 'correcao:').length, 1);
    assert.equal(labels(chamadas, 'producao:').length, 1, 'overlay reutiliza a imagem-base');
    if (status === 'erro') {
      assert.equal(resultado.iteracao, 2);
      assert.equal(chamadas.at(-1).label, 'preflight:i2');
      assert.equal(labels(chamadas, 'crit:').length, 1);
      assert.equal(labels(chamadas, 'pacote:').length, 0);
    } else {
      assert.equal(resultado.iteracoes, 2);
      assert.equal(labels(chamadas, 'crit:').length, 2);
      assert.equal(labels(chamadas, 'pacote:').length, 1);
    }
  });
}

test('produzir: finding plausível passa pelo confirmador; refutado não vira retrabalho', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    'crit:': () => ({ findings: [{ criterio: 'texto_correto', resumo: 'erro de concordância', evidencia: 'e', cenario: 'c', severidade: 'bloqueante', confianca: 'plausivel', custoCorrecao: 'overlay' }] }),
    'confirmar:': () => ({ real: false, porque: 'a região foi relida e o texto está correto' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(labels(chamadas, 'confirmar:').length, 1);
  assert.equal(resultado.findingsJulgados[0].confirmado, false);
});

test('produzir: correção sem mudança executável escala com pacote gravado (reports SEMPRE)', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    'crit:': () => ({ findings: [{ criterio: 'legibilidade_thumbnail', resumo: 'ilegível', evidencia: 'e', cenario: 'c', severidade: 'bloqueante', confianca: 'confirmado', custoCorrecao: 'overlay' }] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Crit');
  assert.match(resultado.detalhe.motivo, /não produziu mudança executável/);
  assert.equal(labels(chamadas, 'pacote:').length, 1);
  assert.equal(resultado.pacote, 'pacotes/slug1');
});

test('produzir (texto): finding com custo "ia" é coergido a overlay — nunca liga geração de imagem', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), rota: ROTA_TEXTO }),
    'crit:': () => (vez++ === 0 ? { findings: [{ criterio: 'naturalidade_ia', resumo: 'x', evidencia: 'e', cenario: 'c', severidade: 'bloqueante', confianca: 'confirmado', custoCorrecao: 'ia' }] } : { findings: [] }),
    'correcao:': () => ({ resumo: 'recompõe', acoes: ACOES_V2_TEXTO, promptIa: null, copyCorrigida: null }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 2);
  assert.equal(labels(chamadas, 'producao:').length, 0);
  assert.match(labels(chamadas, 'correcao:')[0].prompt, /COERGIDOS a overlay/, 'quem corrige precisa saber que não há imagem a gerar');
  assert.match(resultado.findingsJulgados[0].criterio, /naturalidade_ia/);
});

test('produzir: pacote com falha de gravação preserva o parcial e distingue a chamada sem resposta', async () => {
  let tentativas = 0;
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, tiering: { modelos: { portao: 'haiku' } } }, overrides: {
    'portao:validar': () => {
      if (++tentativas === 1) throw new Error('primeira chamada falhou');
      return DEFAULTS['portao:validar']();
    },
    'pacote:montar': () => ({ ok: false, pacotePath: '', gravados: [], falhas: [{ comando: 'w', resumo: 'disco cheio' }] }),
  } });
  assert.equal(tentativas, 2); assert.ok(labels(chamadas, 'producao:').length); assert.ok(labels(chamadas, 'crit:').length);
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Pacote');
  assert.equal(resultado.parcial.desfecho, 'verde');
  assert.doesNotMatch(resultado.acao, /resumeFromRunId/);
  assert.match(resultado.acao, /gravação do pacote/);
  const semResposta = await rodar({ args: PRODUZIR, overrides: { 'pacote:montar': () => null } });
  assert.match(semResposta.resultado.detalhe, /não retornou/);
  assert.match(semResposta.resultado.acao, /reinvocar com resumeFromRunId/);
});

// HH-03: o controlador real despacha um executor técnico que grava recibo no disco
// ANTES de perder a resposta. O recibo é efeito local; não há modelo, API ou imagem.
for (const estagio of ['rough', 'producao']) {
  for (const retorno of ['null', 'excecao']) {
    test(`${estagio}: efeito com ${retorno} não dispara fallback e exige reconciliação`, async t => {
      const dir = mkdtempSync(join(tmpdir(), 'hermes-efeito-incerto-'));
      t.after(() => rmSync(dir, { recursive: true, force: true }));
      const recibo = join(dir, 'recibos.jsonl');
      const chave = estagio === 'rough' ? 'rough:' : 'producao:';
      const chamada = estagio === 'rough' ? 'rough:rota1' : 'producao:i1';
      const { resultado, chamadas } = await rodar({
        args: estagio === 'rough' ? ROTAS : { ...PRODUZIR, tiering: { modelos: { producao: 'opus' } } },
        overrides: { [chave]: (opts, chamadas, prompt) => {
          if (opts.label !== chamada) return DEFAULTS[chave](opts, chamadas, prompt);
          appendFileSync(recibo, JSON.stringify({ chamada: opts.label, efeito: 'fixture-local' }) + '\n');
          if (retorno === 'excecao') throw new Error('fixture: resposta perdida depois do efeito');
          return null;
        } },
      });
      assert.equal(readFileSync(recibo, 'utf8').trim().split('\n').length, 1, 'a perda de resposta não autoriza repetir um efeito');
      assert.equal(resultado.status, 'erro');
      assert.equal(resultado.requerReconciliacao, true);
      assert.match(resultado.acao, /reconciliar/i);
      assert.equal(chamadas.filter(c => c.label === chamada).length, 1);
      assert.equal(labels(chamadas, 'selecao:').length, 0);
      assert.equal(labels(chamadas, 'composicao:').length, 0);
      assert.equal(labels(chamadas, 'pacote:').length, 0);
      if (estagio === 'rough') {
        assert.equal(resultado.parcial.geracoes[0].chamada, 'rough:rota1');
        assert.ok(resultado.parcial.geracoes[0].comando.includes('gerar_imagem.py'), 'o comando é montado em código a partir da ação gerar');
        assert.equal(resultado.parcial.geracoes[0].resultado, null);
        assert.deepEqual(resultado.parcial.geracoes[1].resultado.artefatos, ['marketing/criativos/base/slug1__rota2_rough.png']);
      } else {
        assert.equal(resultado.parcial.geracao.chamada, 'producao:i1');
        assert.equal(resultado.parcial.geracao.resultado, null);
        assert.equal(resultado.parcial.rodadasIa, 1);
      }
    });
  }
}

for (const estagio of ['rough', 'producao']) {
  test(`${estagio}: falha declarada preserva saídas parciais e interrompe antes da seleção`, async () => {
    const falhas = [{ comando: 'fixture-gerar saida.png', resumo: 'resultado incerto após timeout' }];
    const parcial = estagio === 'rough'
      ? { ok: true, artefatos: ['rough-parcial.png'], falhas }
      : { ok: true, candidatos: ['candidato-parcial.png'], falhas };
    const { resultado, chamadas } = await rodar({
      args: estagio === 'rough' ? ROTAS : PRODUZIR,
      overrides: { [estagio === 'rough' ? 'rough:' : 'producao:']: () => parcial },
    });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.requerReconciliacao, true);
    assert.deepEqual(estagio === 'rough' ? resultado.parcial.geracoes[0].resultado : resultado.parcial.geracao.resultado, parcial);
    assert.equal(labels(chamadas, 'selecao:').length, 0);
    assert.equal(labels(chamadas, 'composicao:').length, 0);
  });

  test(`${estagio}: falha conhecida sem efeito também não autoriza tentativa extra`, async () => {
    const parcial = estagio === 'rough'
      ? { ok: false, artefatos: [], falhas: [{ comando: 'fixture', resumo: 'executável ausente; nenhum processo iniciado' }] }
      : { ok: false, candidatos: [], falhas: [{ comando: 'fixture', resumo: 'executável ausente; nenhum processo iniciado' }] };
    const { resultado, chamadas } = await rodar({ args: estagio === 'rough' ? ROTAS : PRODUZIR, overrides: { [estagio === 'rough' ? 'rough:' : 'producao:']: () => parcial } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.requerReconciliacao, true);
    assert.equal(labels(chamadas, estagio === 'rough' ? 'rough:' : 'producao:').length, estagio === 'rough' ? 2 : 1);
  });

  test(`${estagio}: instrução emitida limita cada comando a uma tentativa, inclusive falha`, async () => {
    const { chamadas } = await rodar({ args: estagio === 'rough' ? ROTAS : PRODUZIR });
    for (const chamada of labels(chamadas, estagio === 'rough' ? 'rough:' : 'producao:')) {
      assert.doesNotMatch(chamada.prompt, /segunda vez|falhar 2x/);
      assert.match(chamada.prompt, /não repita/i);
      assert.match(chamada.prompt, /reconcili/i);
    }
  });
}

test('preflight: indisponibilidade mantém fallback seguro sem repetir produção de imagem', async () => {
  let primeira = true;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    'preflight:': () => primeira ? (primeira = false, null) : DEFAULTS['preflight:'](),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(labels(chamadas, 'preflight:').length, 2);
  assert.equal(labels(chamadas, 'producao:').length, 1);
  assert.ok(resultado.fallbacks.some(f => f.step === 'preflight'));
});

// ── hermes 1.4.0 (A1-A4): semGeracao, flagSobrescrever, reproduzir/headline, headlineTravada ──
// Comportamento via agente falso por label; marcador de schema só onde o contrato é o schema.

const bloco = (nome) => {
  const m = FONTE.match(new RegExp(`const ${nome} = [\\s\\S]*?\\n\\n`));
  assert.ok(m, `${nome} não encontrado no harness`);
  return m[0];
};
const ROTA_PRODUTO = { ...ROTA, arquetipo: 'produtotexto', promptIa: null, acoes: [COMPOR_TEXTO], semGeracao: true };
const portaoCom = (rota, extra = {}) => ({ 'portao:validar': () => ({ ...DEFAULTS['portao:validar'](), rota, ...extra }) });
const FINDING_BASE = { evidencia: 'e', cenario: 'c', severidade: 'bloqueante', confianca: 'confirmado' };

test('A1: produtotexto com semGeracao:true chega a verde sem producao e o pre-flight recebe --arquetipo produtotexto', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: portaoCom(ROTA_PRODUTO) });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.rodadasIa, 0);
  assert.equal(labels(chamadas, 'producao:').length, 0);
  assert.equal(labels(chamadas, 'selecao:').length, 0);
  assert.ok(labels(chamadas, 'preflight:')[0].prompt.includes('--arquetipo produtotexto'));
});

test('A1: rota não-texto sem semGeracao e sem {{BASE}} continua bloqueada', async () => {
  const { semGeracao, ...semFlag } = ROTA_PRODUTO;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: portaoCom(semFlag) });
  assert.equal(resultado.status, 'bloqueado');
  assert.match(resultado.detalhe, /\{\{BASE\}\}/);
  assert.equal(labels(chamadas, 'producao:').length, 0);
});

test('A1: schema de rota do diretor e o do portão aceitam semGeracao', () => {
  assert.match(bloco('ROTAS_SCHEMA'), /semGeracao/);
  assert.match(bloco('PORTAO_SCHEMA'), /semGeracao/);
});

test('A2: sobrescrever do compositor só entra na composição da iteração >= 2, uma única vez', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(ROTA_TEXTO),
    'crit:': () => (vez++ === 0 ? { findings: [{ ...FINDING_BASE, criterio: 'legibilidade_thumbnail', resumo: 'ilegível', custoCorrecao: 'overlay' }] } : { findings: [] }),
    'correcao:': () => ({ resumo: 'recompõe', acoes: ACOES_V2_TEXTO, promptIa: null, copyCorrigida: null }),
  } });
  assert.equal(resultado.status, 'verde');
  const comps = labels(chamadas, 'composicao:');
  assert.equal(comps.length, 2);
  assert.ok(!comps[0].prompt.includes('--sobrescrever'), 'iteração 1 roda o comando como está');
  assert.equal(comps[1].prompt.split('--sobrescrever').length - 1, 1, 'iteração 2 leva a flag uma única vez');
  assert.ok(comps[1].prompt.includes('--fonte v2'), 'a correção troca a opção na ação compor');
});

const RENDER_EXISTE = { renderJaExiste: true, reproduzir: false };

test('A3: args.reproduzir:true libera render existente; sem ele segue bloqueando', async () => {
  const com = await rodar({ args: { ...PRODUZIR, reproduzir: true }, overrides: portaoCom(ROTA, RENDER_EXISTE) });
  assert.equal(com.resultado.status, 'verde');
  const sem = await rodar({ args: PRODUZIR, overrides: portaoCom(ROTA, RENDER_EXISTE) });
  assert.equal(sem.resultado.status, 'bloqueado');
  assert.match(sem.resultado.detalhe, /reproduzir/);
});

test('A3: args.headline substitui a copy do run (crit, pacote e resultado)', async () => {
  const rota = { ...ROTA, copy: 'copy-original-xyz', textoEsperado: 'headline-nova-abc', acoes: [{ ...COMPOR, textos: { titulo: 'headline-nova-abc' } }] };
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, headline: 'headline-nova-abc' }, overrides: portaoCom(rota) });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.copy, 'headline-nova-abc');
  assert.match(labels(chamadas, 'composicao:')[0].prompt, /--titulo headline-nova-abc/);
  assert.match(labels(chamadas, 'preflight:')[0].prompt, /--texto-esperado headline-nova-abc/);
  assert.ok(labels(chamadas, 'crit:')[0].prompt.includes('headline-nova-abc'));
  assert.ok(!labels(chamadas, 'crit:')[0].prompt.includes('copy-original-xyz'));
  assert.ok(labels(chamadas, 'pacote:')[0].prompt.includes('headline-nova-abc'));
});

test('A3: sem args.headline a copy da rota é mantida', async () => {
  const rota = { ...ROTA, copy: 'copy-original-xyz' };
  const { resultado } = await rodar({ args: PRODUZIR, overrides: portaoCom(rota) });
  assert.equal(resultado.copy, 'copy-original-xyz');
});

const F_HEADLINE = { ...FINDING_BASE, criterio: 'voz_da_marca', resumo: 'headline-fraca-marcador', alvo: 'headline', custoCorrecao: 'copy' };

test('A4: finding alvo headline com headlineTravada na rota não bloqueia; vai a sinalizacoes (resultado e pacote)', async () => {
  const rota = { ...ROTA, copy: 'copy-travada', headlineTravada: true };
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(rota),
    'crit:': () => ({ findings: [F_HEADLINE] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 1);
  assert.equal(labels(chamadas, 'correcao:').length, 0);
  assert.ok(Array.isArray(resultado.sinalizacoes) && resultado.sinalizacoes.length === 1);
  assert.ok(JSON.stringify(resultado.sinalizacoes).includes('headline-fraca-marcador'));
  assert.ok(labels(chamadas, 'pacote:')[0].prompt.includes('headline-fraca-marcador'));
});

test('A4: headlineTravada via args tem o mesmo efeito', async () => {
  const { resultado } = await rodar({ args: { ...PRODUZIR, headlineTravada: true }, overrides: { 'crit:': () => ({ findings: [F_HEADLINE] }) } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.sinalizacoes.length, 1);
});

test('A4: copyCorrigida devolvida com a trava é descartada com registro; copy final inalterada', async () => {
  const rota = { ...ROTA_TEXTO, copy: 'copy-travada', headlineTravada: true };
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(rota),
    'crit:': () => (vez++ === 0
      ? { findings: [F_HEADLINE, { ...FINDING_BASE, criterio: 'legibilidade_thumbnail', resumo: 'ilegível', custoCorrecao: 'overlay' }] }
      : { findings: [] }),
    'correcao:': () => ({ resumo: 'recompõe', acoes: ACOES_V2_TEXTO, promptIa: null, copyCorrigida: 'copy-reescrita-proibida' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.copy, 'copy-travada');
  assert.equal(resultado.copyFoiCorrigida, false);
  assert.ok(!labels(chamadas, 'pacote:')[0].prompt.includes('Copy final: copy-reescrita-proibida'));
  const registro = JSON.stringify(resultado) + labels(chamadas, 'pacote:')[0].prompt;
  assert.match(registro, /descartad/i);
});

test('A4: sem a trava, finding de headline bloqueia como hoje', async () => {
  const { resultado } = await rodar({ args: PRODUZIR, overrides: { 'crit:': () => ({ findings: [F_HEADLINE] }) } });
  assert.notEqual(resultado.status, 'verde');
  assert.ok(!resultado.sinalizacoes || resultado.sinalizacoes.length === 0);
});

test('A4: schema de finding aceita alvo e o portão aceita headlineTravada', () => {
  assert.match(bloco('CRIT_SCHEMA'), /alvo/);
  assert.match(bloco('PORTAO_SCHEMA'), /headlineTravada/);
});

// ── hermes 1.4.0 (correção pós-revisão da U1) ────────────────────────────────

// Item 1: args.headline troca SÓ o valor do rótulo Headline, ancorado, preservando o resto.
const copiaFinal = async (copy, headline = 'NOVA') => {
  const { resultado } = await rodar({ args: { ...PRODUZIR, headline }, overrides: portaoCom({ ...ROTA, copy, textoEsperado: headline, acoes: [{ ...COMPOR, textos: { titulo: headline } }] }) });
  assert.equal(resultado.status, 'verde');
  return resultado.copy;
};

test('A3: args.headline em copy estruturada preserva body e descricao (4 formatos)', async () => {
  assert.equal(await copiaFinal('Headline: Velho. Body: corpo. Descricao: frete'), 'Headline: NOVA. Body: corpo. Descricao: frete');
  assert.equal(await copiaFinal('Headline: Velho / Body: corpo / Descricao: desc'), 'Headline: NOVA / Body: corpo / Descricao: desc');
  assert.equal(await copiaFinal('Headline: Velho | Body: corpo | Descrição: desc'), 'Headline: NOVA | Body: corpo | Descrição: desc');
  assert.equal(await copiaFinal('Headline: Velho\nBody: corpo\nCTA: Compre'), 'Headline: NOVA\nBody: corpo\nCTA: Compre');
});

test('A3: args.headline nunca troca a Subheadline e não deixa espaço sobrando', async () => {
  assert.equal(await copiaFinal('Subheadline: Sub | Headline: Velha | CTA: Compre'), 'Subheadline: Sub | Headline: NOVA | CTA: Compre');
  assert.equal(await copiaFinal('Subheadline: Sub\nHeadline: Velha\nBody: x'), 'Subheadline: Sub\nHeadline: NOVA\nBody: x');
  assert.equal(await copiaFinal('Headline: Velha   \nBody: x'), 'Headline: NOVA\nBody: x');
});

test('A3: args.headline em copy sem rótulo reconhecido substitui tudo; com rótulos mas sem Headline, antepõe', async () => {
  assert.equal(await copiaFinal('frase solta. Com ponto e / barra'), 'NOVA');
  assert.equal(await copiaFinal('Body: corpo | CTA: Compre'), 'Headline: NOVA | Body: corpo | CTA: Compre');
});

// Item 2: o descarte da copyCorrigida precisa deixar registro CONCRETO (não texto fixo do prompt).
const CRIT_OVERLAY = { ...FINDING_BASE, criterio: 'legibilidade_thumbnail', resumo: 'ilegível', custoCorrecao: 'overlay' };

test('A4: descarte da copyCorrigida registra a entrada concreta em sinalizacoes do resultado', async () => {
  const rota = { ...ROTA_TEXTO, copy: 'copy-travada', headlineTravada: true };
  let vez = 0;
  const { resultado } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(rota),
    'crit:': () => (vez++ === 0 ? { findings: [CRIT_OVERLAY] } : { findings: [] }),
    'correcao:': () => ({ resumo: 'r', acoes: ACOES_V2_TEXTO, promptIa: null, copyCorrigida: 'copy-reescrita-proibida' }),
  } });
  const entrada = resultado.sinalizacoes.find((s) => s.tipo === 'copyCorrigida');
  assert.ok(entrada, 'sinalizacoes deve conter a entrada do descarte');
  assert.equal(entrada.descartada, 'copy-reescrita-proibida');
  assert.equal(entrada.iteracao, 1);
});

test('A4: descarte da copyCorrigida entra nos avisos da correção (visíveis no escalado)', async () => {
  const rota = { ...ROTA_TEXTO, copy: 'copy-travada', headlineTravada: true };
  const { resultado } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(rota),
    'crit:': () => ({ findings: [CRIT_OVERLAY] }),
    'correcao:': () => ({ resumo: 'só copy', promptIa: null, copyCorrigida: 'copy-reescrita-proibida' }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.ok(resultado.detalhe.avisos.some((a) => /copyCorrigida descartada/.test(a)));
});

// Item 3: a trava protege a REDAÇÃO; defeito de render com alvo headline continua entrando no fluxo.
test('A4: com a trava, finding de render (overlay) com alvo headline segue bloqueante e corrigível', async () => {
  const rota = { ...ROTA_TEXTO, copy: 'copy-travada', headlineTravada: true };
  const F_RENDER = { ...FINDING_BASE, criterio: 'texto_correto', resumo: 'headline cortada no render', alvo: 'headline', custoCorrecao: 'overlay' };
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(rota),
    'crit:': () => (vez++ === 0 ? { findings: [F_RENDER] } : { findings: [] }),
    'correcao:': () => ({ resumo: 'recompõe', acoes: ACOES_V2_TEXTO, promptIa: null, copyCorrigida: null }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 2, 'o defeito de render forçou correção');
  assert.equal(labels(chamadas, 'correcao:').length, 1);
  assert.equal(resultado.sinalizacoes.length, 0);
});

test('A4: com a trava, finding de redação (criterio mensagem_completa) com alvo headline é só sinalizado', async () => {
  const rota = { ...ROTA, copy: 'copy-travada', headlineTravada: true };
  const { resultado } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(rota),
    'crit:': () => ({ findings: [{ ...FINDING_BASE, criterio: 'mensagem_completa', resumo: 'msg-incompleta', alvo: 'headline', custoCorrecao: 'overlay' }] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.sinalizacoes.length, 1);
});

// Reuso de render existente liberado: a flag de sobrescrever do manifesto entra já na iteração 1.
const REUSO = { renderJaExiste: true, reproduzir: true };
const tokensDe = (prompt, t) => prompt.split(/\s+/).filter((x) => x === t).length;

test('A2: no reuso (render existente liberado) a flag do manifesto entra já na iteração 1', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: portaoCom(ROTA_TEXTO, REUSO) });
  assert.equal(resultado.status, 'verde');
  const comps = labels(chamadas, 'composicao:');
  assert.equal(comps.length, 1);
  assert.equal(tokensDe(comps[0].prompt, '--sobrescrever'), 1);
});

// Item 5: rota semGeracao fora do arquétipo texto não pode pedir gerar_imagem.py no rough.
test('A1: prompt do diretor diz que rota semGeracao não tem ação gerar', async () => {
  const { chamadas } = await rodar({ args: ROTAS });
  const prompt = labels(chamadas, 'rotas:dirigir')[0].prompt;
  assert.match(prompt, /semGeracao: true[^.]*não tem ação gerar/);
});

// Mesmo padrão do MIMYR-01 (revisão de 2026-11-01): perfil fora do enum caía no balanceado.
test('perfil desconhecido é erro de args antes de qualquer agente; acento é normalizado; ausente usa o default', async () => {
  for (const perfil of ['maximum', 'constructor', 7]) {
    const { resultado, chamadas } = await rodar({ args: { ...ROTAS, perfil } });
    assert.equal(resultado.status, 'erro', String(perfil));
    assert.equal(resultado.fase, 'Args');
    assert.equal(chamadas.length, 0);
  }
  for (const perfil of ['Máximo', undefined]) {
    const { resultado } = await rodar({ args: { ...ROTAS, perfil } });
    assert.notEqual(resultado.fase, 'Args', String(perfil));
  }
});

// ── hermes 1.5.2 (HERMES-1, decisão 14 do dono, 2026-11-03) ─────────────────
// K-Q são contrato executável: enum do CRIT_SCHEMA e prompt do crit, cada critério com o slug
// próprio. Com a headline travada, só verdade_comercial na headline continua bloqueando;
// confirmada, o run para como bloqueado, porque a copy não se reescreve no run. O caso real:
// "promete personalização que o catálogo não oferece" virava sinalização e o run fechava verde.
const CRITERIOS_A_J = ['arquetipo_correto', 'rosto_nao_coberto', 'principios_duros', 'fidelidade_referencia', 'fidelidade_mockup', 'naturalidade_ia', 'texto_correto', 'legibilidade_thumbnail', 'mensagem_completa', 'voz_da_marca'];
const CRITERIOS_K_Q = ['tres_segundos', 'miniatura', 'desfoque', 'exclusao', 'coerencia_imagem_copy', 'verdade_comercial', 'headline_tem_ideia'];
const ROTA_TRAVADA = { ...ROTA, copy: 'Headline: Produto personalizado com o seu nome', headlineTravada: true };
const F_PROMESSA = { ...FINDING_BASE, criterio: 'verdade_comercial', resumo: 'promessa-falsa-marcador: promete personalização que o catálogo não oferece', alvo: 'headline', custoCorrecao: 'copy', acaoSugerida: 'trocar a headline' };

test('HERMES-1 (a): headline travada + verdade_comercial confirmada na headline encerra bloqueado, sem correção e nunca verde', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(ROTA_TRAVADA),
    'crit:': () => ({ findings: [F_PROMESSA] }),
    'correcao:': () => ({ resumo: 'recompõe', acoes: ACOES_V2, promptIa: null, copyCorrigida: 'copy-verdadeira' }),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Crit');
  assert.equal(resultado.iteracao, 1);
  assert.match(resultado.detalhe, /promessa-falsa-marcador/);
  assert.match(resultado.acao, /destravar/);
  assert.match(resultado.acao, /args\.headline/);
  assert.equal(labels(chamadas, 'correcao:').length, 0, 'sem correção possível: a copy travada não se reescreve');
  assert.equal(labels(chamadas, 'crit:').length, 1, 'nenhuma iteração queimada');
  assert.equal(labels(chamadas, 'composicao:').length, 1);
  assert.equal(labels(chamadas, 'confirmar:').length, 0, 'confirmado pelo crit não gasta confirmação');
  assert.equal(resultado.sinalizacoes.length, 0, 'verdade comercial na headline nunca vira sinalização');
  assert.ok(resultado.findingsJulgados.some((f) => f.criterio === 'verdade_comercial' && f.confirmado === true));
  assert.equal(labels(chamadas, 'pacote:').length, 1, 'trabalho julgado grava reports');
  assert.ok(labels(chamadas, 'pacote:')[0].prompt.includes('promessa-falsa-marcador'));
  assert.match(labels(chamadas, 'pacote:')[0].prompt, /veredito_final bloqueado/);
  assert.equal(resultado.pacote, 'pacotes/slug1');
  // Trocar a frase não pede foto nova: quem só lê "reproduzir" paga outra rodada por cima das imagens que já tem.
  assert.match(resultado.acao, /args\.reproduzir: true[^.]*paga outra rodada[^.]*grava por cima/);
  assert.match(resultado.acao, /compor\.base, com semGeracao: true/);
  const semFoto = await rodar({ args: PRODUZIR, overrides: { ...portaoCom({ ...ROTA_TEXTO, copy: ROTA_TRAVADA.copy, headlineTravada: true }), 'crit:': () => ({ findings: [F_PROMESSA] }) } });
  assert.equal(semFoto.resultado.status, 'bloqueado', textoJson(semFoto.resultado).slice(0, 300));
  assert.doesNotMatch(semFoto.resultado.acao, /paga outra rodada|semGeracao/, 'arte sem imagem gerada não paga nada de novo');
});

test('HERMES-1 (b): verdade_comercial plausível na headline travada passa pelo confirmador; confirmada bloqueia, refutada não', async () => {
  for (const [real, status] of [[true, 'bloqueado'], [false, 'verde']]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [{ ...F_PROMESSA, confianca: 'plausivel' }] }),
      'confirmar:': () => ({ real, porque: real ? 'o catálogo não tem personalização' : 'o catálogo tem personalização' }),
    } });
    assert.equal(resultado.status, status, `real=${real}`);
    assert.equal(labels(chamadas, 'confirmar:').length, 1, 'plausível gasta confirmação, nunca vira sinalização direto');
    assert.ok(labels(chamadas, 'confirmar:')[0].prompt.includes('verdade_comercial'));
    assert.equal(labels(chamadas, 'correcao:').length, 0);
    assert.equal(resultado.sinalizacoes.length, 0);
    assert.equal(resultado.findingsJulgados[0].confirmado, real);
  }
});

test('HERMES-1 (c): headline travada + headline_tem_ideia na headline vira sinalização com motivo visível e o run fecha verde', async () => {
  const F_IDEIA = { ...FINDING_BASE, criterio: 'headline_tem_ideia', resumo: 'sem-ideia-marcador', alvo: 'headline', custoCorrecao: 'overlay' };
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(ROTA_TRAVADA), 'crit:': () => ({ findings: [F_IDEIA] }) } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 1);
  assert.equal(labels(chamadas, 'correcao:').length, 0);
  assert.equal(labels(chamadas, 'confirmar:').length, 0);
  assert.equal(resultado.sinalizacoes.length, 1);
  assert.equal(resultado.sinalizacoes[0].criterio, 'headline_tem_ideia');
  assert.match(resultado.sinalizacoes[0].motivo, /headline travada/);
  assert.match(resultado.sinalizacoes[0].motivo, /headline_tem_ideia/);
  assert.ok(labels(chamadas, 'pacote:')[0].prompt.includes('sem-ideia-marcador'));
});

test('HERMES-1 (d) controle: com a trava, redação da headline (voz_da_marca, ou K-Q com custo copy) continua sinalização', async () => {
  for (const f of [
    { ...FINDING_BASE, criterio: 'voz_da_marca', resumo: 'voz-marcador', alvo: 'headline', custoCorrecao: 'overlay' },
    { ...FINDING_BASE, criterio: 'coerencia_imagem_copy', resumo: 'coerencia-marcador', alvo: 'headline', custoCorrecao: 'copy' },
  ]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(ROTA_TRAVADA), 'crit:': () => ({ findings: [f] }) } });
    assert.equal(resultado.status, 'verde', f.criterio);
    assert.equal(resultado.sinalizacoes.length, 1);
    assert.equal(resultado.sinalizacoes[0].criterio, f.criterio);
    assert.match(resultado.sinalizacoes[0].motivo, /headline travada/);
    assert.equal(labels(chamadas, 'correcao:').length, 0);
  }
});

test('HERMES-1 (e) controle: com a trava, defeito de render na headline (texto_correto, custo overlay ou ia) segue o fluxo normal', async () => {
  for (const custo of ['overlay', 'ia']) {
    const F_RENDER = { ...FINDING_BASE, criterio: 'texto_correto', resumo: 'render-errou-a-palavra', alvo: 'headline', custoCorrecao: custo };
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => (vez++ === 0 ? { findings: [F_RENDER] } : { findings: [] }),
      'correcao:': () => ({ resumo: 'corrige o render', acoes: ACOES_V2, promptIa: null, copyCorrigida: null }),
    } });
    assert.equal(resultado.status, 'verde', custo);
    assert.equal(resultado.iteracoes, 2, 'o defeito de render forçou correção');
    assert.equal(labels(chamadas, 'correcao:').length, 1);
    assert.equal(labels(chamadas, 'producao:').length, custo === 'ia' ? 2 : 1);
    assert.equal(resultado.sinalizacoes.length, 0);
    assert.equal(resultado.copy, ROTA_TRAVADA.copy);
  }
});

test('HERMES-1 (f): sem a trava, verdade_comercial na headline segue o fluxo normal de correção (copy corrigida aceita)', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom({ ...ROTA_TRAVADA, headlineTravada: false }),
    'crit:': () => (vez++ === 0 ? { findings: [F_PROMESSA] } : { findings: [] }),
    'correcao:': () => ({ resumo: 'troca a promessa', promptIa: null, copyCorrigida: 'Headline: Produto com acabamento exclusivo' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 2);
  assert.equal(resultado.copy, 'Headline: Produto com acabamento exclusivo');
  assert.equal(resultado.copyFoiCorrigida, true);
  assert.equal(labels(chamadas, 'correcao:').length, 1);
  assert.equal(labels(chamadas, 'producao:').length, 1, 'correção de copy não regenera imagem');
  assert.equal(resultado.sinalizacoes.length, 0);
});

test('HERMES-1 (f): com a trava, verdade_comercial na imagem (sem alvo headline) segue bloqueante e corrigível', async () => {
  const F_IMAGEM = { ...FINDING_BASE, criterio: 'verdade_comercial', resumo: 'imagem-mostra-variacao-inexistente', custoCorrecao: 'ia' };
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom(ROTA_TRAVADA),
    'crit:': () => (vez++ === 0 ? { findings: [F_IMAGEM] } : { findings: [] }),
    'correcao:': () => ({ resumo: 'tira a variação do prompt', promptIa: 'foto realista sem a variação', copyCorrigida: null }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 2);
  assert.equal(labels(chamadas, 'producao:').length, 2);
  assert.ok(labels(chamadas, 'producao:')[1].prompt.includes('foto realista sem a variação'));
  assert.equal(resultado.sinalizacoes.length, 0);
});

test('HERMES-1 (g): o crit pede os 16 critérios A-Q pelo slug próprio e o schema enviado aceita exatamente esses 16', async () => {
  const { chamadas } = await rodar({ args: PRODUZIR });
  const crit = labels(chamadas, 'crit:')[0];
  for (const slug of [...CRITERIOS_A_J, ...CRITERIOS_K_Q]) assert.ok(crit.prompt.includes(slug), `prompt do crit sem ${slug}`);
  assert.ok(!crit.prompt.includes('(A-J)'), 'o prompt não restringe o contrato a A-J');
  assert.match(crit.prompt, /\(A-Q\)/);
  const enumCriterio = crit.opts.schema.properties.findings.items.properties.criterio.enum;
  assert.deepEqual([...enumCriterio].sort(), [...CRITERIOS_A_J, ...CRITERIOS_K_Q].sort());
});

// ── revisão do HERMES-1 (decisão 14, 2026-11-03) ─────────────────────────────
// O contrato de Q listava "verdade comercial" entre os 4 testes de copy: a promessa falsa da
// headline podia sair como headline_tem_ideia, que a trava rebaixa. O prompt do crit precisa
// mandar a falha de verdade comercial, inclusive o 4º teste de Q, para o slug verdade_comercial.
test('HERMES-1 (h): o prompt do crit manda a promessa falsa da headline para verdade_comercial, nunca headline_tem_ideia', async () => {
  const { chamadas } = await rodar({ args: PRODUZIR });
  const prompt = labels(chamadas, 'crit:')[0].prompt.replace(/\s+/g, ' ');
  assert.match(prompt, /4º teste de copy de Q[^.]*verdade_comercial, nunca headline_tem_ideia/);
});

test('HERMES-1 (i): com a trava, verdade_comercial na headline declarada nao-bloqueante é coagida a bloqueante, com registro', async () => {
  for (const [confianca, confirmacoes] of [['confirmado', 0], ['plausivel', 1]]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [{ ...F_PROMESSA, severidade: 'nao-bloqueante', confianca }] }),
    } });
    assert.equal(resultado.status, 'bloqueado', confianca);
    assert.equal(resultado.fase, 'Crit');
    assert.equal(labels(chamadas, 'crit:').length, 1);
    assert.equal(labels(chamadas, 'confirmar:').length, confirmacoes);
    assert.equal(labels(chamadas, 'correcao:').length, 0);
    const iter = resultado.historico[0];
    assert.equal(iter.naoBloqueantes.length, 0, 'a promessa não fica entre os não-bloqueantes');
    assert.equal(iter.severidadeCoagida.length, 1, 'a coerção fica registrada no histórico');
    assert.equal(iter.severidadeCoagida[0].criterio, 'verdade_comercial');
    assert.equal(iter.severidadeCoagida[0].severidadeDeclarada, 'nao-bloqueante');
  }
});

test('R6a: fidelidade_mockup declarado nao-bloqueante bloqueia mesmo sem baseline de vencedora, com ou sem mockup', async () => {
  const F = { ...FINDING_BASE, criterio: 'fidelidade_mockup', resumo: 'o produto do render difere do mockup', custoCorrecao: 'ia', severidade: 'nao-bloqueante' };
  const comMockup = { ...ROTA, baselinePath: null, mockupPath: 'mockup.png' };
  const a = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(comMockup), 'crit:': () => ({ findings: [F] }) } });
  assert.notEqual(a.resultado.status, 'verde', textoJson(a.resultado));
  // Sem mockup ninguém diz como é o produto certo: para com o pacote, sem correção nem imagem a mais.
  const sem = await rodar({ args: PRODUZIR, overrides: { ...portaoCom({ ...ROTA, mockupPath: null }), 'crit:': () => ({ findings: [F] }) } });
  assert.equal(sem.resultado.status, 'escalado', textoJson(sem.resultado));
  assert.deepEqual([labels(sem.chamadas, 'producao:').length, labels(sem.chamadas, 'correcao:').length], [1, 0]);
  for (const { resultado } of [a, sem]) {
    const [iter] = resultado.historico;
    assert.deepEqual(iter.severidadeCoagida.map(c => [c.criterio, c.severidadeDeclarada]), [['fidelidade_mockup', 'nao-bloqueante']]);
    assert.equal(iter.naoBloqueantes.length, 0);
  }
  const crit = labels(a.chamadas, 'crit:')[0];
  assert.match(crit.prompt, /fidelidade_mockup \(bloqueante mesmo sem baseline/);
});

test('HERMES-1 (j): alvo headline com caixa ou espaço diferentes vale para a trava e para o bloqueio', async () => {
  for (const alvo of ['Headline', 'headline ', ' HEADLINE']) {
    const promessa = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(ROTA_TRAVADA), 'crit:': () => ({ findings: [{ ...F_PROMESSA, alvo }] }) } });
    assert.equal(promessa.resultado.status, 'bloqueado', JSON.stringify(alvo));
    assert.equal(promessa.resultado.fase, 'Crit');
    assert.equal(labels(promessa.chamadas, 'crit:').length, 1);
    assert.equal(labels(promessa.chamadas, 'correcao:').length, 0);
    assert.match(promessa.resultado.acao, /destravar/);
    const voz = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(ROTA_TRAVADA), 'crit:': () => ({ findings: [{ ...F_HEADLINE, alvo }] }) } });
    assert.equal(voz.resultado.status, 'verde', JSON.stringify(alvo));
    assert.equal(voz.resultado.sinalizacoes.length, 1);
  }
});

test('HERMES-1 (k): crit e confirmação de verdade_comercial recebem o contexto resolvido e o lookup do catálogo', async () => {
  const { chamadas } = await rodar({ args: { ...PRODUZIR, dirs: { contexto: 'ws/ctx-custom' } }, overrides: {
    ...portaoCom(ROTA_TRAVADA),
    'crit:': () => ({ findings: [{ ...F_PROMESSA, confianca: 'plausivel' }] }),
    'confirmar:': () => ({ real: false, porque: 'o catálogo tem personalização' }),
  } });
  for (const p of ['crit:', 'confirmar:']) {
    const prompt = labels(chamadas, p)[0].prompt.replace(/\s+/g, ' ');
    assert.ok(prompt.includes('ws/ctx-custom'), `${p} sem o contexto resolvido`);
    assert.match(prompt, /lookup do catálogo/, `${p} sem a instrução de lookup`);
  }
});

// Leitura literal da regra 2 da decisão 14: o que a trava rebaixava continua sinalização. Antes
// o validador remapeava K e O para mensagem_completa (rebaixado com qualquer custo) e L, M e N
// para legibilidade_thumbnail (rebaixado só com custo copy; overlay ou ia seguiam o fluxo normal).
test('HERMES-1 (l): com a trava, K e O na headline viram sinalização com qualquer custo; L, M e N com overlay ou ia seguem o fluxo normal', async () => {
  for (const criterio of ['tres_segundos', 'coerencia_imagem_copy', 'miniatura', 'desfoque', 'exclusao']) {
    for (const custo of ['overlay', 'ia']) {
      const caso = `${criterio}/${custo}`;
      const f = { ...FINDING_BASE, criterio, resumo: `${criterio}-marcador`, alvo: 'headline', custoCorrecao: custo };
      let vez = 0;
      const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
        ...portaoCom(ROTA_TRAVADA),
        'crit:': () => (vez++ === 0 ? { findings: [f] } : { findings: [] }),
        'correcao:': () => ({ resumo: 'recompõe', acoes: ACOES_V2, promptIa: null, copyCorrigida: null }),
      } });
      assert.equal(resultado.status, 'verde', caso);
      if (['tres_segundos', 'coerencia_imagem_copy'].includes(criterio)) {
        assert.equal(resultado.iteracoes, 1, caso);
        assert.equal(labels(chamadas, 'correcao:').length, 0, caso);
        assert.equal(resultado.sinalizacoes.length, 1, caso);
        assert.equal(resultado.sinalizacoes[0].criterio, criterio, caso);
        assert.match(resultado.sinalizacoes[0].motivo, /headline travada/, caso);
      } else {
        assert.equal(resultado.iteracoes, 2, caso);
        assert.equal(labels(chamadas, 'correcao:').length, 1, caso);
        assert.equal(labels(chamadas, 'producao:').length, custo === 'ia' ? 2 : 1, caso);
        assert.equal(resultado.sinalizacoes.length, 0, caso);
      }
    }
  }
});

// ── decisão 17A do dono (2026-11-03): justificativa em toda refutação ─────────
// O VEREDITO_SCHEMA aceitava {real:false} sem porque e a refutação descartava o finding. Agora o
// schema exige porque não vazio, e o controlador, como segunda camada, recusa refutação com porque
// vazio ou só espaços: o finding segue bloqueante (falha fechada), com o motivo em findingsJulgados.
const CRITERIOS_A_Q = [...CRITERIOS_A_J, ...CRITERIOS_K_Q];
// Com os dois insumos, os 17 viram retrabalho. Sem baseline, fidelidade_referencia é observação; sem mockup, fidelidade_mockup escala.
const COM_INSUMO = portaoCom({ ...ROTA, baselinePath: 'antes.png', mockupPath: 'mockup.png' });
const plausivelDe = (criterio) => ({ ...FINDING_BASE, criterio, resumo: `${criterio}-plausivel-marcador`, confianca: 'plausivel', custoCorrecao: 'overlay' });
// U+200B e U+2060 passam no minLength do schema e no trim, mas não justificam nada: aparecem em
// branco no report (revisão da 17A). U+3164 só é ignorável por padrão e U+FFF9 só é formatação
// (Cf): o par cobre as duas classes que o controlador tira além dos espaços.
const INVISIVEIS = [['só U+200B', '​'], ['U+2060, espaço e U+FEFF', '⁠ ﻿'], ['U+3164 e U+FFF9', 'ㅤ￹']];
const REFUTACOES_SEM_PORQUE = [['ausente', { real: false }], ['vazio', { real: false, porque: '' }], ['só espaços', { real: false, porque: '  \n\t ' }],
  ...INVISIVEIS.map(([caso, porque]) => [caso, { real: false, porque }])];

test('17A: refutação sem porque (ausente, vazio, só espaços ou só caracteres invisíveis) não descarta o finding nos 17 critérios', async () => {
  for (const criterio of CRITERIOS_A_Q) {
    for (const [caso, veredito] of REFUTACOES_SEM_PORQUE) {
      const rotulo = `${criterio}/${caso}`;
      const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
        ...COM_INSUMO,
        'crit:': () => ({ findings: [plausivelDe(criterio)] }),
        'confirmar:': () => ({ ...veredito }),
      } });
      assert.notEqual(resultado.status, 'verde', rotulo);
      assert.equal(labels(chamadas, 'confirmar:').length, 1, rotulo);
      assert.equal(labels(chamadas, 'correcao:').length, 1, `${rotulo}: o finding virou retrabalho`);
      assert.ok(labels(chamadas, 'correcao:')[0].prompt.includes(`${criterio}-plausivel-marcador`), rotulo);
      assert.equal(resultado.historico[0].bloqueantesConfirmados.length, 1, rotulo);
      const julgado = resultado.findingsJulgados[0];
      assert.equal(julgado.criterio, criterio, rotulo);
      assert.equal(julgado.confirmado, true, `${rotulo}: segue bloqueante`);
      assert.equal(julgado.refutacaoRecusada, true, rotulo);
      assert.match(julgado.motivo, /refutação sem porque/, rotulo);
    }
  }
});

test('17A controle: refutação com porque descarta o finding nos 16 critérios e o run fecha verde', async () => {
  for (const criterio of CRITERIOS_A_Q) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...COM_INSUMO,
      'crit:': () => ({ findings: [plausivelDe(criterio)] }),
      'confirmar:': () => ({ real: false, porque: 'relido com zoom: a região citada está correta' }),
    } });
    assert.equal(resultado.status, 'verde', criterio);
    assert.equal(labels(chamadas, 'correcao:').length, 0, criterio);
    assert.equal(resultado.findingsJulgados[0].confirmado, false, criterio);
    assert.equal(resultado.findingsJulgados[0].refutacaoRecusada, undefined, criterio);
    assert.equal(resultado.findingsJulgados[0].porqueVeredito, 'relido com zoom: a região citada está correta', criterio);
  }
});

test('17A: o schema enviado à confirmação exige porque não vazio em todo veredito', async () => {
  const { chamadas } = await rodar({ args: PRODUZIR, overrides: { 'crit:': () => ({ findings: [plausivelDe('texto_correto')] }) } });
  const schema = labels(chamadas, 'confirmar:')[0].opts.schema;
  assert.deepEqual([...schema.required].sort(), ['porque', 'real']);
  assert.equal(schema.properties.porque.type, 'string');
  assert.equal(schema.properties.porque.minLength, 20);
  assert.match(labels(chamadas, 'confirmar:')[0].prompt, /porque é obrigatório/);
});

test('17A: com a trava, verdade_comercial plausível na headline refutada sem porque encerra bloqueado (falha fechada)', async () => {
  for (const [caso, veredito] of REFUTACOES_SEM_PORQUE) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [{ ...F_PROMESSA, confianca: 'plausivel' }] }),
      'confirmar:': () => ({ ...veredito }),
    } });
    assert.equal(resultado.status, 'bloqueado', caso);
    assert.equal(resultado.fase, 'Crit', caso);
    assert.equal(labels(chamadas, 'correcao:').length, 0, caso);
    assert.equal(resultado.findingsJulgados[0].refutacaoRecusada, true, caso);
  }
});

// ── decisão 18C do dono (2026-11-03): headline_tem_ideia na trava passa pela confirmação de promessa ──
// Com a trava, todo headline_tem_ideia com alvo headline (qualquer severidade e confiança) passa por
// uma confirmação própria antes de virar sinalização: a crítica aponta promessa de produto, variação,
// serviço ou condição que o negócio não oferece? Se sim, é verdade comercial confirmada na headline
// travada e o run para bloqueado; se não, com porque, segue a sinalização de hoje.
const F_IDEIA_TRAVA = { ...FINDING_BASE, criterio: 'headline_tem_ideia', resumo: 'ideia-ou-promessa-marcador', alvo: 'headline', custoCorrecao: 'copy' };
const COMBINACOES = [['bloqueante', 'confirmado'], ['bloqueante', 'plausivel'], ['nao-bloqueante', 'confirmado'], ['nao-bloqueante', 'plausivel']];

// alvo é string livre: 'Headline' ou 'headline ' ainda é a headline e não pode pular a confirmação
// de promessa (com igualdade exata no filtro, a promessa falsa virava sinalização e fechava verde).
const ALVOS_HEADLINE = ['headline', 'Headline', 'headline ', ' HEADLINE'];
const PORQUE_PROMESSA = 'contexto/catalogo.md não tem personalização';

test('18C: headline_tem_ideia na trava com promessaFalsa=true encerra bloqueado sem iteração de correção, em qualquer severidade, confiança e grafia do alvo', async () => {
  for (const alvo of ALVOS_HEADLINE) for (const [severidade, confianca] of COMBINACOES) {
    const caso = `${JSON.stringify(alvo)}/${severidade}/${confianca}`;
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [{ ...F_IDEIA_TRAVA, alvo, severidade, confianca }] }),
      'promessa:': () => ({ promessaFalsa: true, porque: PORQUE_PROMESSA }),
    } });
    assert.equal(resultado.status, 'bloqueado', caso);
    assert.equal(resultado.fase, 'Crit', caso);
    assert.equal(resultado.iteracao, 1, caso);
    assert.match(resultado.detalhe, /ideia-ou-promessa-marcador/, caso);
    assert.match(resultado.detalhe, /headline_tem_ideia reclassificado/, caso);
    assert.match(resultado.acao, /destravar/, caso);
    assert.equal(labels(chamadas, 'promessa:').length, 1, caso);
    assert.equal(labels(chamadas, 'confirmar:').length, 0, `${caso}: a confirmação de promessa substitui a T3`);
    assert.equal(labels(chamadas, 'correcao:').length, 0, caso);
    assert.equal(labels(chamadas, 'crit:').length, 1, `${caso}: nenhuma iteração queimada`);
    assert.equal(resultado.sinalizacoes.length, 0, caso);
    assert.equal(resultado.findingsBloqueio.length, 1, caso);
    assert.equal(resultado.findingsBloqueio[0].criterio, 'verdade_comercial', caso);
    assert.equal(resultado.findingsBloqueio[0].criterioOriginal, 'headline_tem_ideia', caso);
    // O dono recebe a causa certa e a evidência do catálogo: não o motivo da falha fechada da 17A
    // (os dois ramos terminam bloqueado) nem um porque perdido no caminho.
    assert.match(resultado.findingsBloqueio[0].reclassificacao, /confirmação de promessa apontou/, caso);
    assert.doesNotMatch(resultado.findingsBloqueio[0].reclassificacao, /sem porque/, caso);
    assert.match(resultado.detalhe, /confirmação de promessa apontou/, caso);
    assert.equal(resultado.findingsBloqueio[0].porquePromessa, PORQUE_PROMESSA, caso);
    assert.equal(resultado.historico[0].naoBloqueantes.length, 0, `${caso}: a promessa não fica entre os não-bloqueantes`);
    assert.deepEqual(resultado.historico[0].reclassificados.map((r) => [r.de, r.para, r.severidadeDeclarada, r.confiancaDeclarada]), [['headline_tem_ideia', 'verdade_comercial', severidade, confianca]], caso);
    assert.match(resultado.historico[0].reclassificados[0].motivo, /confirmação de promessa apontou/, caso);
    const julgados = resultado.findingsJulgados.filter((f) => f.criterioOriginal === 'headline_tem_ideia');
    assert.equal(julgados.length, 1, caso);
    assert.equal(julgados[0].confirmado, true, caso);
    assert.equal(julgados[0].porqueVeredito, PORQUE_PROMESSA, caso);
    assert.equal(labels(chamadas, 'pacote:').length, 1, `${caso}: trabalho julgado grava reports`);
    assert.match(labels(chamadas, 'pacote:')[0].prompt, /veredito_final bloqueado/, caso);
  }
});

test('18C: com promessaFalsa=false e porque, headline_tem_ideia segue a sinalização de hoje e o run fecha verde', async () => {
  for (const [severidade, confianca] of COMBINACOES) {
    const caso = `${severidade}/${confianca}`;
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [{ ...F_IDEIA_TRAVA, severidade, confianca }] }),
    } });
    assert.equal(resultado.status, 'verde', caso);
    assert.equal(resultado.iteracoes, 1, caso);
    assert.equal(labels(chamadas, 'promessa:').length, 1, caso);
    assert.equal(labels(chamadas, 'confirmar:').length, 0, caso);
    assert.equal(labels(chamadas, 'correcao:').length, 0, caso);
    if (severidade === 'bloqueante') {
      assert.equal(resultado.sinalizacoes.length, 1, caso);
      assert.equal(resultado.sinalizacoes[0].criterio, 'headline_tem_ideia', caso);
      assert.match(resultado.sinalizacoes[0].motivo, /headline travada/, caso);
      assert.match(resultado.sinalizacoes[0].porquePromessa, /catálogo/, caso);
    } else {
      assert.equal(resultado.sinalizacoes.length, 0, caso);
      assert.equal(resultado.findingsNaoBloqueantes.length, 1, caso);
      assert.equal(resultado.findingsNaoBloqueantes[0].criterio, 'headline_tem_ideia', caso);
    }
  }
});

test('18C: promessaFalsa=false sem porque (ausente, vazio, só espaços ou só caracteres invisíveis) encerra com erro de resposta, sem afirmar promessa falsa', async () => {
  for (const [caso, resposta] of [['ausente', { promessaFalsa: false }], ['vazio', { promessaFalsa: false, porque: '' }], ['só espaços', { promessaFalsa: false, porque: '   ' }],
    ...INVISIVEIS.map(([caso, porque]) => [caso, { promessaFalsa: false, porque }])]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [F_IDEIA_TRAVA] }),
      'promessa:': () => ({ ...resposta }),
    } });
    assert.equal(resultado.status, 'erro', caso);
    assert.equal(resultado.fase, 'Crit', caso);
    assert.equal(resultado.natureza, 'resposta_invalida', caso);
    assert.equal(resultado.solicitacao, 'promessa:i1', caso);
    assert.match(resultado.detalhe, /justificativa inválida/, caso);
    assert.match(resultado.acao, /corrigir.*justificativa/, caso);
    assert.equal(resultado.findingsBloqueio, undefined, caso);
    assert.equal(resultado.historico, undefined, caso);
    assert.equal(resultado.sinalizacoes, undefined, caso);
    assert.equal(chamadas.at(-1).label, 'promessa:i1', caso);
    assert.equal(labels(chamadas, 'correcao:').length, 0, caso);
    assert.equal(labels(chamadas, 'pacote:').length, 0, caso);
  }
});

test('18C: o prompt da confirmação de promessa traz o contexto resolvido, o lookup do catálogo e o schema com promessaFalsa e porque obrigatórios', async () => {
  const { chamadas } = await rodar({ args: { ...PRODUZIR, dirs: { contexto: 'ws/ctx-custom' } }, overrides: {
    ...portaoCom(ROTA_TRAVADA),
    'crit:': () => ({ findings: [F_IDEIA_TRAVA] }),
  } });
  const pedido = labels(chamadas, 'promessa:')[0];
  assert.equal(pedido.label, 'promessa:i1');
  assert.equal(pedido.opts.agentType, 'hermes:validador-de-criativo');
  const prompt = pedido.prompt.replace(/\s+/g, ' ');
  assert.ok(prompt.includes('ws/ctx-custom'), 'sem o contexto resolvido');
  assert.match(prompt, /lookup do catálogo/);
  assert.match(prompt, /produto, variação, serviço ou condição/);
  assert.ok(prompt.includes('ideia-ou-promessa-marcador'), 'sem a crítica a confirmar');
  assert.ok(prompt.includes(ROTA_TRAVADA.copy), 'sem a copy travada');
  const schema = pedido.opts.schema;
  assert.deepEqual([...schema.required].sort(), ['porque', 'promessaFalsa']);
  assert.equal(schema.properties.promessaFalsa.type, 'boolean');
  assert.equal(schema.properties.porque.minLength, 20);
  assert.equal(schema.additionalProperties, false);
});

test('18C: confirmador de promessa que não retorna (null ou exceção) é erro, sem sinalização, correção nem pacote', async () => {
  for (const falha of [() => null, () => { throw new Error('fixture: confirmador caiu'); }]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [F_IDEIA_TRAVA] }),
      'promessa:': falha,
    } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.fase, 'Crit');
    assert.equal(resultado.iteracao, 1);
    assert.match(resultado.detalhe, /promessa/);
    assert.match(resultado.acao, /resumeFromRunId/);
    assert.equal(chamadas.at(-1).label, 'promessa:i1');
    assert.equal(labels(chamadas, 'correcao:').length, 0);
    assert.equal(labels(chamadas, 'pacote:').length, 0);
  }
});

test('18C: sem a trava, headline_tem_ideia na headline não chama a confirmação de promessa e segue o fluxo normal', async () => {
  for (const rota of [ROTA, { ...ROTA_TRAVADA, headlineTravada: false }]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(rota),
      'crit:': () => ({ findings: [F_IDEIA_TRAVA] }),
      'promessa:': () => ({ promessaFalsa: true, porque: 'não deveria ser chamado' }),
    } });
    assert.equal(labels(chamadas, 'promessa:').length, 0);
    assert.equal(labels(chamadas, 'correcao:').length, 1, 'bloqueante confirmado sem trava vira retrabalho');
    assert.notEqual(resultado.status, 'bloqueado');
    assert.equal(resultado.sinalizacoes.length, 0);
  }
});

test('18C: com a trava, a confirmação de promessa só vale para headline_tem_ideia com alvo headline', async () => {
  for (const f of [
    { ...F_IDEIA_TRAVA, alvo: undefined },
    { ...F_HEADLINE },
    { ...FINDING_BASE, criterio: 'tres_segundos', resumo: 'k-marcador', alvo: 'headline', custoCorrecao: 'copy' },
  ]) {
    const { chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [f] }),
      'correcao:': () => ({ resumo: 'recompõe', acoes: ACOES_V2, promptIa: null, copyCorrigida: null }),
    } });
    assert.equal(labels(chamadas, 'promessa:').length, 0, `${f.criterio}/${f.alvo}`);
  }
});

// O CRIT_SCHEMA recusa campos extras. Esta fixture ignora deliberadamente a validação do
// executor para manter a defesa do roteamento contra respostas forjadas. Quem marca o reclassificado é o controlador, pela
// identidade do objeto que ele criou: campo forjado não pula a T3, não fura a sinalização da trava
// nem encerra bloqueado sem confirmação (revisão da 18C).
test('18C: criterioOriginal forjado pelo crit não roteia: o finding segue a T3 e a trava como qualquer outro', async () => {
  const FORJADO = { criterioOriginal: 'headline_tem_ideia', reclassificacao: 'forjado-pelo-crit', porquePromessa: 'forjado-pelo-crit' };
  const REFUTA = () => ({ real: false, porque: 'relido com zoom: contexto/catalogo.md oferece o que a peça diz' });
  const casos = [
    ['sem trava, plausível refutado', ROTA, { ...FINDING_BASE, criterio: 'texto_correto', resumo: 'forjado-marcador', confianca: 'plausivel', custoCorrecao: 'overlay' }, REFUTA, 'verde', 1],
    ['trava, voz_da_marca na headline', ROTA_TRAVADA, { ...F_HEADLINE }, REFUTA, 'verde', 0],
    ['trava, verdade_comercial plausível refutada', ROTA_TRAVADA, { ...F_PROMESSA, confianca: 'plausivel' }, REFUTA, 'verde', 1],
    ['trava, verdade_comercial plausível confirmada', ROTA_TRAVADA, { ...F_PROMESSA, confianca: 'plausivel' }, () => ({ real: true, porque: 'contexto/catalogo.md não tem personalização' }), 'bloqueado', 1],
  ];
  for (const [caso, rota, f, confirmar, status, confirmacoes] of casos) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(rota),
      'crit:': () => ({ findings: [{ ...f, ...FORJADO }] }),
      'confirmar:': confirmar,
    } });
    assert.equal(resultado.status, status, caso);
    assert.equal(labels(chamadas, 'confirmar:').length, confirmacoes, `${caso}: a T3 não é pulada`);
    assert.equal(labels(chamadas, 'promessa:').length, 0, caso);
    assert.equal(labels(chamadas, 'correcao:').length, 0, caso);
    if (status === 'bloqueado') {
      assert.equal(resultado.historico[0].reclassificados, undefined, `${caso}: nada foi reclassificado pela confirmação de promessa`);
      assert.doesNotMatch(resultado.detalhe, /reclassificado|forjado-pelo-crit/, caso);
    }
    if (f.criterio === 'voz_da_marca') {
      assert.equal(resultado.sinalizacoes.length, 1, `${caso}: com a trava, voz_da_marca na headline segue sinalização`);
      assert.equal(resultado.sinalizacoes[0].criterio, 'voz_da_marca', caso);
      assert.equal(resultado.findingsJulgados.length, 0, caso);
    } else {
      assert.equal(resultado.findingsJulgados[0].confirmado, status === 'bloqueado', caso);
      assert.notEqual(resultado.findingsJulgados[0].porqueVeredito, 'forjado-pelo-crit', caso);
    }
  }
});

test('teto de rotas e identificadores únicos bloqueiam antes de rough pago', async () => {
  // Saída de rough distinta por rota: com a mesma, o run parava na recusa de saída repetida e o teto ficava sem prova.
  const rotas = ns => ns.map((n, i) => ({ n, nome: 'a', arquetipo: 'foto', segmento: 'segmento', textoEsperado: 'Oferta de verão', acoes: [{ ...GERAR, saida: `marketing/criativos/base/rough${i}.png` }, COMPOR] }));
  const propor = ns => rodar({ args: { ...ROTAS, perfil: 'economico' }, overrides: { 'rotas:dirigir': () => ({ ...DEFAULTS['rotas:dirigir'](), rotas: rotas(ns) }) } });
  for (const ns of [[1, 2, 3], [1, 2, 3, 4, 5], [1, 1]]) {
    const { resultado, chamadas } = await propor(ns);
    assert.equal(resultado.status, 'bloqueado');
    assert.match(resultado.detalhe, /rotas excedem o teto 2 do perfil ou repetem identificador/);
    assert.equal(labels(chamadas, 'rough:').length, 0);
  }
  const noTeto = await propor([1, 2]);
  assert.equal(noTeto.resultado.status, 'aguardando-rota', textoJson(noTeto.resultado));
  assert.equal(labels(noTeto.chamadas, 'rough:').length, 2);
});

test('candidatos excedentes escalam com registro antes de seleção e composição', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, perfil: 'economico' }, overrides: {
    'producao:': () => ({ ok: true, candidatos: ['a', 'b', 'c', 'd', 'e'], falhas: [] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.match(JSON.stringify(resultado), /5.*2|2.*5/);
  assert.equal(labels(chamadas, 'selecao:').length, 0);
  assert.equal(labels(chamadas, 'composicao:').length, 0);
});

test('justificativa: refutação exige 20 caracteres sem espaços/invisíveis e letra ou número', async () => {
  const invalidas = ['.', '.'.repeat(20), 'a'.repeat(19), ('a \t\n').repeat(19), 'a'.repeat(19) + '\u200b'.repeat(30), '𐐀'.repeat(19)];
  for (const porque of invalidas) {
    const { resultado } = await rodar({ args: PRODUZIR, overrides: {
      'crit:': () => ({ findings: [plausivelDe('texto_correto')] }),
      'confirmar:': () => ({ real: false, porque }),
    } });
    assert.notEqual(resultado.status, 'verde', JSON.stringify(porque));
    assert.equal(resultado.findingsJulgados[0].refutacaoRecusada, true);
  }
  for (const porque of ['a'.repeat(20), 'é'.repeat(20), '𐐀'.repeat(20), '1'.repeat(20), ('a ').repeat(20)]) {
    const { resultado } = await rodar({ args: PRODUZIR, overrides: {
      'crit:': () => ({ findings: [plausivelDe('texto_correto')] }),
      'confirmar:': () => ({ real: false, porque }),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify(porque));
    assert.equal(resultado.findingsJulgados[0].porqueVeredito, porque);
  }
});

test('justificativa: promessaFalsa=false segue o mesmo mínimo e não rebaixa texto inválido', async () => {
  for (const [porque, aceita] of [['.'.repeat(20), false], ['a'.repeat(19) + ' '.repeat(20), false], ['a'.repeat(19) + '\u3164'.repeat(20), false], ['a'.repeat(20), true]]) {
    const { resultado } = await rodar({ args: { ...PRODUZIR, headlineTravada: true }, overrides: {
      ...portaoCom(ROTA_TRAVADA),
      'crit:': () => ({ findings: [{ ...FINDING_BASE, criterio: 'headline_tem_ideia', alvo: 'headline' }] }),
      'promessa:': () => ({ promessaFalsa: false, porque }),
    } });
    assert.equal(resultado.status, aceita ? 'verde' : 'erro', JSON.stringify(porque));
  }
});

test('crítica exige achados sem propriedades extras e preserva os campos opcionais previstos', async () => {
  const { chamadas } = await rodar({ args: PRODUZIR });
  const schema = labels(chamadas, 'crit:')[0].opts.schema;
  assert.equal(schema.properties.findings.items.additionalProperties, false);
  assert.equal(schema.properties.findings.items.properties.alvo.type, 'string');
  assert.equal(schema.properties.findings.items.properties.acaoSugerida.type, 'string');
  assert.equal(schema.properties.findings.items.required.includes('alvo'), false);
  assert.equal(schema.properties.findings.items.required.includes('acaoSugerida'), false);
});

// ═════════════════════════════════════════════════════════════════════════════
// E1 (hermes 1.5.9): segurança do harness — ações estruturadas, manifesto de scripts,
// quoting, validação de entrada, --log-render e compat legado.
//
// Convenções do contrato que estes testes fixam:
//  - o comando entregue ao mecânico aparece no prompt num ÚNICO bloco cercado ```sh ... ```;
//  - o manifesto (conteúdo já lido pelo operário) volta na resposta do portão, campo `manifesto`;
//  - a rota do portão traz `acoes` (array); a rota do diretor também (op `gerar`);
//  - o pre-flight devolve `checks: [{nome, status}]`; `texto_fiel` com `skip` quando há texto
//    esperado não fecha verde (vira `unknown` e o run escala);
//  - o operário informa symlink que sai do cwd em `symlinksForaDoCwd` (portão).
// Quoting é verificado por EFEITO: o comando montado roda num /bin/sh real contra um script
// que imprime o argv. Dado fictício; nenhum comando de produção é executado.
// ═════════════════════════════════════════════════════════════════════════════
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';

const COMANDO_FENCE = /```sh\n([\s\S]*?)\n```/;
function comandoDe(prompt) {
  const m = prompt.match(COMANDO_FENCE);
  assert.ok(m, `o prompt do mecânico deve trazer o comando montado num bloco \`\`\`sh ... \`\`\``);
  assert.equal(prompt.match(/```sh\n/g).length, 1, 'um único bloco de comando por prompt');
  return m[1];
}
function oficina(t, { scripts = 'scripts', pythonDir = 'py', executaveis = [] } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'hermes-e1-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, scripts), { recursive: true });
  for (const nome of executaveis) writeFileSync(join(cwd, scripts, nome), 'console.log(JSON.stringify(process.argv.slice(2)))\n');
  mkdirSync(join(cwd, pythonDir), { recursive: true });
  const python = join(cwd, pythonDir, 'py');
  writeFileSync(python, `#!/bin/sh\nexec '${process.execPath}' "$@"\n`);
  chmodSync(python, 0o755);
  return { cwd, python, scripts };
}
const argvDoComando = (cmd, cwd) => JSON.parse(execFileSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8' }));
// posicionais antes da primeira flag; flag seguida de valor (ou true quando seguida de flag/fim)
function paraMapa(argv) {
  const pos = [];
  const flags = {};
  let i = 0;
  while (i < argv.length && !argv[i].startsWith('--')) pos.push(argv[i++]);
  while (i < argv.length) {
    const k = argv[i++];
    if (i < argv.length && !argv[i].startsWith('--')) flags[k] = argv[i++];
    else flags[k] = true;
  }
  return { pos, flags };
}

const rotaAcoes = (extra = {}, acoes = [COMPOR]) => ({ ...ROTA, formato: 'feed', acoes, ...extra });
const portaoAcoes = (rota, extra = {}) => portaoCom(rota, { manifesto: MANIFESTO, ...extra });
const compSaida = (saida = SAIDA) => ({
  'composicao:': () => ({ ok: true, artefatos: [saida], falhas: [] }),
  'preflight:': () => ({ ...DEFAULTS['preflight:'](), artefatos: [saida] }),
});
const textoJson = (o) => JSON.stringify(o);

// ── A1 ───────────────────────────────────────────────────────────────────────
test('E1A1T1: rota com acoes monta o argv a partir dos campos; o mecânico recebe o comando montado, nunca o texto livre do diretor', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const rota = rotaAcoes({ comandoOverlay: 'rm -rf INJETADO-NO-OVERLAY', textoEsperado: 'Oferta de verão' });
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { ...portaoAcoes(rota), ...compSaida() },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const comp = labels(chamadas, 'composicao:')[0].prompt;
  assert.ok(!comp.includes('INJETADO'), 'texto livre do diretor não chega ao mecânico');
  const { pos, flags } = paraMapa(argvDoComando(comandoDe(comp), o.cwd));
  assert.deepEqual(pos, []);
  assert.equal(flags['--base'], 'marketing/criativos/base/slug1__rota1__cand2_iter1.png', '{{BASE}} é trocado em código pelo candidato selecionado');
  assert.equal(flags['--saida'], SAIDA);
  assert.equal(flags['--formato'], 'feed');
  assert.equal(flags['--titulo'], 'Oferta de verão');
  assert.equal(flags['--fonte'], 'Inter');
  assert.equal(flags['--sobrescrever'], undefined, 'sobrescrever:false não anexa a flag');
  const pre = labels(chamadas, 'preflight:')[0].prompt;
  assert.ok(!pre.includes('INJETADO'));
  assert.equal(paraMapa(argvDoComando(comandoDe(pre), o.cwd)).pos[0], SAIDA, 'o pre-flight valida a saída declarada');
});

test('E1A1T2: sobrescrever:true anexa a flag declarada no manifesto', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { ...portaoAcoes(rotaAcoes({}, [{ ...COMPOR, sobrescrever: true }])), ...compSaida() },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const { flags } = paraMapa(argvDoComando(comandoDe(labels(chamadas, 'composicao:')[0].prompt), o.cwd));
  assert.equal(flags['--sobrescrever'], true);
});

test('E1A1T3: rough da rota vem de campos estruturados da ação gerar, montado em código', async (t) => {
  const o = oficina(t, { executaveis: ['gerar_imagem.py'] });
  const gerar = { op: 'gerar', prompt: 'foto realista de um produto', saida: 'marketing/criativos/base/slug1__rota1_rough.png', referencias: ['referencias/banco visual/a.png'], tamanho: '1024x1024' };
  const rotasDir = { ok: true, slug: 'slug1', artefatoPath: 'rotas.md', manifesto: MANIFESTO, rotas: [{ n: 1, nome: 'a', arquetipo: 'foto', segmento: 'segmento', textoEsperado: 'Oferta de verão', acoes: [gerar, COMPOR] }] };
  const { resultado, chamadas } = await rodar({
    args: { ...ROTAS, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { 'rotas:dirigir': () => rotasDir },
  });
  assert.equal(resultado.status, 'aguardando-rota', textoJson(resultado));
  const prompt = labels(chamadas, 'rough:')[0].prompt;
  assert.ok(!prompt.includes('INJETADO'));
  const argv = argvDoComando(comandoDe(prompt), o.cwd);
  for (const v of [gerar.prompt, gerar.saida, gerar.referencias[0], gerar.tamanho]) assert.ok(argv.includes(v), `argv deve conter ${v}: ${textoJson(argv)}`);
});

test('E1A1T4: os schemas do diretor e do portão aceitam acoes; o portão aceita manifesto', async () => {
  const { chamadas } = await rodar({ args: ROTAS });
  const rotaDir = labels(chamadas, 'rotas:dirigir')[0].opts.schema.properties.rotas.items.properties;
  assert.ok(rotaDir.acoes, 'rota do diretor aceita acoes');
  const { chamadas: c2 } = await rodar({ args: PRODUZIR });
  const props = labels(c2, 'portao:validar')[0].opts.schema.properties;
  assert.ok(props.manifesto, 'portão devolve o manifesto lido pelo operário');
  assert.ok(props.rota.properties.acoes, 'rota do portão aceita acoes');
});

// ── A2 ───────────────────────────────────────────────────────────────────────
const bloqueadoSemCusto = (r, nome) => {
  assert.equal(r.resultado.status, 'bloqueado', textoJson(r.resultado));
  assert.ok(textoJson(r.resultado).includes(nome), `o motivo deve nomear ${nome}`);
  assert.equal(labels(r.chamadas, 'composicao:').length, 0);
  assert.equal(labels(r.chamadas, 'producao:').length, 0, 'bloqueio antes de gastar geração de imagem');
};

test('E1A2T1: compositor fora do manifesto bloqueia com o nome do compositor', async () => {
  const r = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [{ ...COMPOR, compositor: 'compor_inexistente' }])) });
  bloqueadoSemCusto(r, 'compor_inexistente');
});

test('E1A2T2: opção não declarada no manifesto bloqueia com o nome da opção', async () => {
  const r = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [{ ...COMPOR, opcoes: { fonte: 'Inter', fundo_secreto: 'x' } }])) });
  bloqueadoSemCusto(r, 'fundo_secreto');
});

test('E1A2T3: chave de texto não declarada no manifesto bloqueia com o nome da chave', async () => {
  const r = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [{ ...COMPOR, textos: { titulo: 'a', rodape_secreto: 'b' } }])) });
  bloqueadoSemCusto(r, 'rodape_secreto');
});

test('E1A2T4: ação compor sem manifesto devolvido pelo portão bloqueia citando o manifesto', async () => {
  const r = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaAcoes(), { manifesto: undefined }) });
  bloqueadoSemCusto(r, 'manifesto');
});

// ── A3 ───────────────────────────────────────────────────────────────────────
const NASTY = ['com espaço', "aspas ' simples", 'aspas "duplas"', 'ponto;e;virgula', '$(echo PWNED)', '`echo PWNED`', 'a|b', 'a>b', 'linha1\nlinha2', "mix ' \" ; $(x) `y` | > \n fim", '$HOME', '*', 'barra\\invertida'];

test('E1A3T1: valores de texto com metacaracteres de shell chegam como UM argumento cada ao executável', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const textos = Object.fromEntries(NASTY.map((v, i) => [`t${i}`, v]));
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { ...portaoAcoes(rotaAcoes({}, [{ ...COMPOR, textos }])), ...compSaida() },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const argv = argvDoComando(comandoDe(labels(chamadas, 'composicao:')[0].prompt), o.cwd);
  const { flags } = paraMapa(argv);
  NASTY.forEach((v, i) => assert.equal(flags[`--t${i}`], v, `texto t${i}`));
  assert.equal(existsSync(join(o.cwd, 'b')), false, 'o ">" não pode redirecionar saída');
  assert.ok(!argv.includes('PWNED'), 'nada foi executado por substituição de comando');
});

test('E1A3T2: prompt e referências do comando gerar com metacaracteres chegam como UM argumento cada', async (t) => {
  const o = oficina(t, { executaveis: ['gerar_imagem.py'] });
  const prompt = "foto de 'produto' \"azul\"; $(echo PWNED) `id` | tee x > y\nsegunda linha";
  const ref = "referencias/it's a;b.png";
  const gerar = { op: 'gerar', prompt, saida: 'marketing/criativos/base/s__rota1_rough.png', referencias: [ref], tamanho: '1024x1024' };
  const { resultado, chamadas } = await rodar({
    args: { ...ROTAS, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { 'rotas:dirigir': () => ({ ok: true, slug: 'slug1', artefatoPath: 'rotas.md', manifesto: MANIFESTO, rotas: [{ n: 1, nome: 'a', arquetipo: 'foto', segmento: 'segmento', textoEsperado: 'Oferta de verão', acoes: [gerar, COMPOR] }] }) },
  });
  assert.equal(resultado.status, 'aguardando-rota', textoJson(resultado));
  const argv = argvDoComando(comandoDe(labels(chamadas, 'rough:')[0].prompt), o.cwd);
  assert.ok(argv.includes(prompt), 'o prompt é um único argumento');
  assert.ok(argv.includes(ref), 'a referência é um único argumento');
  assert.equal(existsSync(join(o.cwd, 'y')), false);
});

// ── A4 ───────────────────────────────────────────────────────────────────────
test('E1A4T1: python com espaço, DIR.scripts, {{BASE}}, saída, baseline e texto esperado passam por quoting na composição e no pre-flight', async (t) => {
  const scripts = 'scripts x;y z';
  const o = oficina(t, { scripts, pythonDir: 'py thon', executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const marketing = "mkt dir;`y`'";
  const baseEsc = `${marketing}/criativos/base/slug1__rota1__cand2_iter1.png`;
  const saida = `${marketing}/criativos/renders/segmento/slug1.png`;
  const baseline = "baselines/v1 a;'b'.png";
  const texto = 'Oferta; "do mês" $(z)';
  const rota = rotaAcoes({ baselinePath: baseline, textoEsperado: texto }, [{ ...COMPOR, saida }]);
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts, marketing } },
    overrides: { ...portaoAcoes(rota), ...compSaida(saida) },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const comp = paraMapa(argvDoComando(comandoDe(labels(chamadas, 'composicao:')[0].prompt), o.cwd));
  assert.equal(comp.flags['--base'], baseEsc);
  assert.equal(comp.flags['--saida'], saida);
  const pre = paraMapa(argvDoComando(comandoDe(labels(chamadas, 'preflight:')[0].prompt), o.cwd));
  assert.equal(pre.pos[0] ?? pre.flags['--render'], saida);
  assert.equal(pre.flags['--baseline'], baseline);
  assert.equal(pre.flags['--texto-esperado'], texto);
});

test('E1A4T2: formato e arquétipo com metacaracteres chegam como UM argumento ao validador', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const formato = "feed 1'x;y";
  const arquetipo = 'arq $(z) b';
  const marketing = 'mkt o"f erta;y';
  const saida = `${marketing}/criativos/renders/segmento/slug1.png`;
  const rota = rotaAcoes({ arquetipo, semGeracao: true, formato, promptIa: null }, [{ op: 'compor', compositor: 'compor_x', saida, textos: { titulo: 'a' }, formato, opcoes: {}, sobrescrever: false }]);
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts, marketing } },
    overrides: { ...portaoAcoes(rota), ...compSaida(saida) },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const pre = paraMapa(argvDoComando(comandoDe(labels(chamadas, 'preflight:')[0].prompt), o.cwd));
  assert.equal(pre.pos[0] ?? pre.flags['--render'], saida);
  assert.equal(pre.flags['--formato'], formato);
  assert.equal(pre.flags['--arquetipo'], arquetipo);
  const comp = paraMapa(argvDoComando(comandoDe(labels(chamadas, 'composicao:')[0].prompt), o.cwd));
  assert.equal(comp.flags['--formato'], formato);
  assert.equal(comp.flags['--saida'], saida);
  const proprio = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [GERAR, { ...COMPOR, base: '{{BASE}}' }, { op: 'validar', formato: 'story' }])) });
  assert.match(comandoDe(labels(proprio.chamadas, 'preflight:')[0].prompt), /--formato story\b/, 'o formato da ação validar vale mais que o da rota');
});

// ── A5 ───────────────────────────────────────────────────────────────────────
const ERRO_ARGS_SEM_AGENTE = async (args, rotulo) => {
  const { resultado, chamadas } = await rodar({ args });
  assert.equal(resultado.status, 'erro', `${rotulo}: ${textoJson(resultado)}`);
  assert.equal(chamadas.length, 0, `${rotulo}: nenhum agente antes da validação`);
};

test('E1A5T1: hoje só aceita AAAA-MM-DD de calendário real', async () => {
  for (const hoje of ['2026-02-30', '2025-02-29', '2026-13-01', '2026-00-10', '2026-09-31', '26-09-02', '2026-9-2', '2026-09-02T00:00', '2026/09/02', '20260902']) {
    await ERRO_ARGS_SEM_AGENTE({ ...ROTAS, hoje }, `hoje=${hoje}`);
  }
  const ok = await rodar({ args: { ...ROTAS, hoje: '2024-02-29' } });
  assert.equal(ok.resultado.status, 'aguardando-rota', 'ano bissexto real é aceito');
  // Último dia de cada mês é aceito e o seguinte não; século só é bissexto quando divisível por 400.
  const limites = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31].map((dia, i) => [`2026-${String(i + 1).padStart(2, '0')}`, dia]);
  for (const [mes, dia] of [...limites, ['2000-02', 29], ['2100-02', 28]]) {
    assert.equal((await rodar({ args: { ...ROTAS, hoje: `${mes}-${dia}` } })).resultado.status, 'aguardando-rota', `${mes}-${dia}`);
    await ERRO_ARGS_SEM_AGENTE({ ...ROTAS, hoje: `${mes}-${dia + 1}` }, `${mes}-${dia + 1}`);
    await ERRO_ARGS_SEM_AGENTE({ ...ROTAS, hoje: `${mes}-00` }, `${mes}-00`);
  }
});

test('E1A5T2: briefPath, rotasPath e dirs.* rejeitam .. e caminho absoluto antes de qualquer agente', async () => {
  const ruins = ['../brief.md', '/etc/brief.md', 'a/../../b.md', '..', 'x/../../y'];
  for (const p of ruins) {
    await ERRO_ARGS_SEM_AGENTE({ ...ROTAS, briefPath: p }, `briefPath=${p}`);
    await ERRO_ARGS_SEM_AGENTE({ ...PRODUZIR, rotasPath: p }, `rotasPath=${p}`);
    for (const k of ['marketing', 'branding', 'contexto', 'scripts', 'manifesto']) {
      await ERRO_ARGS_SEM_AGENTE({ ...ROTAS, dirs: { [k]: p } }, `dirs.${k}=${p}`);
    }
  }
});

test('E1A5T3: slug devolvido pelo diretor só passa por ^[a-z0-9][a-z0-9_-]{0,80}$ e a violação para antes do rough', async () => {
  for (const slug of ['Slug', '-ab', '_ab', 'a b', 'a;b', 'a/b', '../x', '', 'a'.repeat(82), 'ação']) {
    const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => ({ ...DEFAULTS['rotas:dirigir'](), slug }) } });
    assert.equal(resultado.status, 'erro', `slug=${JSON.stringify(slug)}: ${textoJson(resultado)}`);
    assert.equal(labels(chamadas, 'rough:').length, 0, `slug=${JSON.stringify(slug)}`);
  }
  const ok = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => JSON.parse(JSON.stringify(DEFAULTS['rotas:dirigir']()).replaceAll('slug1', 'a'.repeat(81))) } });
  assert.equal(ok.resultado.status, 'aguardando-rota', 'limite de 81 caracteres é aceito');
});

test('E1A5T4: slug da rota aprovada inválido encerra em erro antes da geração e da composição', async () => {
  for (const slug of ['Slug', 'a b', 'a;rm -rf x', '../x', 'a'.repeat(82)]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, slug }) });
    assert.equal(resultado.status, 'erro', `slug=${slug}: ${textoJson(resultado)}`);
    for (const p of ['producao:', 'composicao:', 'preflight:', 'pacote:']) assert.equal(labels(chamadas, p).length, 0, `${slug}: ${p}`);
  }
});

test('E1A5T5: saída da ação fora do cwd (.. ou absoluta) encerra em erro antes de gerar ou compor', async () => {
  for (const saida of ['../fora.png', '/tmp/fora.png', 'a/../../fora.png']) {
    const r = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [{ ...COMPOR, saida }])) });
    assert.equal(r.resultado.status, 'erro', `compor saida=${saida}: ${textoJson(r.resultado)}`);
    assert.equal(labels(r.chamadas, 'producao:').length, 0);
    assert.equal(labels(r.chamadas, 'composicao:').length, 0);
    const g = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => ({ ok: true, slug: 'slug1', artefatoPath: 'rotas.md', manifesto: MANIFESTO, rotas: [{ n: 1, nome: 'a', arquetipo: 'foto', segmento: 'segmento', acoes: [{ op: 'gerar', prompt: 'p', saida, referencias: [], tamanho: '1024x1024' }] }] }) } });
    assert.equal(g.resultado.status, 'erro', `gerar saida=${saida}: ${textoJson(g.resultado)}`);
    assert.equal(labels(g.chamadas, 'rough:').length, 0);
  }
});

test('E1A5T6: symlink que sai do cwd, informado pelo operário no portão, encerra em erro antes de produzir', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: portaoCom(ROTA, { symlinksForaDoCwd: ['marketing/criativos/base'] }) });
  assert.equal(resultado.status, 'erro', textoJson(resultado));
  assert.ok(textoJson(resultado).includes('marketing/criativos/base'));
  for (const p of ['producao:', 'composicao:', 'pacote:']) assert.equal(labels(chamadas, p).length, 0);
});

test('E1A5T7 controle: paths relativos dentro do cwd e slugs válidos seguem aceitos', async () => {
  const r = await rodar({ args: { ...ROTAS, briefPath: './docs/brief.md', dirs: { marketing: 'ws/marketing', scripts: './ws/scripts' } }, overrides: { 'rotas:dirigir': () => JSON.parse(JSON.stringify(DEFAULTS['rotas:dirigir']()).replaceAll('marketing/', 'ws/marketing/')) } });
  assert.equal(r.resultado.status, 'aguardando-rota', textoJson(r.resultado));
  const p = await rodar({ args: { ...PRODUZIR, rotasPath: 'docs/rotas.md' } });
  assert.equal(p.resultado.status, 'verde', textoJson(p.resultado));
});

// ── A6 ───────────────────────────────────────────────────────────────────────
const COMPOR_POS = { op: 'compor', compositor: 'compor_pos', saida: SAIDA, textos: { titulo: 'a' }, formato: 'feed', opcoes: { fonte: 'Inter' }, sobrescrever: false };

test('E1A6T1: a saída vem do campo saida, não do último argumento que não seja flag', async (t) => {
  const o = oficina(t, { executaveis: ['compor_pos.py', 'validar_criativo.py'] });
  const rota = rotaAcoes({ arquetipo: 'texto', promptIa: null }, [COMPOR_POS]);
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { ...portaoAcoes(rota), ...compSaida() },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const comp = labels(chamadas, 'composicao:')[0].prompt;
  assert.doesNotMatch(comp, /último argumento que não seja flag/);
  const argv = argvDoComando(comandoDe(comp), o.cwd);
  assert.equal(argv[0], SAIDA, 'saída posicional declarada no manifesto');
  assert.equal(argv.at(-1), 'Inter', 'o último não-flag do comando NÃO é a saída');
  assert.equal(resultado.render, SAIDA);
  assert.equal(paraMapa(argvDoComando(comandoDe(labels(chamadas, 'preflight:')[0].prompt), o.cwd)).pos[0], SAIDA);
});

// ── A7 ───────────────────────────────────────────────────────────────────────
const PF_OK = { ok: true, artefatos: [SAIDA], falhas: [], checks: [{ nome: 'texto_fiel', status: 'pass' }] };

test('E1A7T1: com texto esperado o validador recebe --log-render com o log declarado no manifesto', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const rota = rotaAcoes({ textoEsperado: 'Oferta de verão' });
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { ...portaoAcoes(rota), ...compSaida() },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const { flags } = paraMapa(argvDoComando(comandoDe(labels(chamadas, 'preflight:')[0].prompt), o.cwd));
  assert.equal(flags['--log-render'], 'logs/render.jsonl');
  assert.equal(flags['--texto-esperado'], 'Oferta de verão');
});

test('E1A7T2: logRender da ação validar prevalece sobre o do manifesto', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const validar = { op: 'validar', formato: 'feed', arquetipo: 'foto', textoEsperado: 'Oferta de verão', logRender: 'logs/meu log.jsonl' };
  const rota = rotaAcoes({ textoEsperado: 'Oferta de verão' }, [COMPOR, validar]);
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { ...portaoAcoes(rota), ...compSaida() },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const { flags } = paraMapa(argvDoComando(comandoDe(labels(chamadas, 'preflight:')[0].prompt), o.cwd));
  assert.equal(flags['--log-render'], 'logs/meu log.jsonl');
});

test('R6c: logRender com {slug}, {segmento} e {hoje} (log datado por peça) é expandido em código, no manifesto e na ação validar', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const manifesto = { scripts: [{ ...MANIFESTO.scripts[0], logRender: 'logs/{segmento}/{hoje}-{slug}.jsonl' }] };
  const rota = rotaAcoes({ textoEsperado: 'Oferta de verão' });
  const a = await rodar({ args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } }, overrides: { ...portaoCom(rota, { manifesto }), ...compSaida() } });
  assert.equal(a.resultado.status, 'verde', textoJson(a.resultado));
  const { flags } = paraMapa(argvDoComando(comandoDe(labels(a.chamadas, 'preflight:')[0].prompt), o.cwd));
  assert.equal(flags['--log-render'], `logs/segmento/${PRODUZIR.hoje}-slug1.jsonl`);
  const validar = { op: 'validar', formato: 'feed', arquetipo: 'foto', textoEsperado: 'Oferta de verão', logRender: 'logs/{slug}.jsonl' };
  const b = await rodar({ args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } }, overrides: { ...portaoAcoes(rotaAcoes({ textoEsperado: 'Oferta de verão' }, [COMPOR, validar])), ...compSaida() } });
  assert.equal(b.resultado.status, 'verde', textoJson(b.resultado));
  assert.equal(paraMapa(argvDoComando(comandoDe(labels(b.chamadas, 'preflight:')[0].prompt), o.cwd)).flags['--log-render'], 'logs/slug1.jsonl');
});

test('E1A7T3: sem texto esperado o validador não recebe --log-render', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } },
    overrides: { ...portaoAcoes(rotaAcoes({ textoEsperado: undefined }, [{ ...COMPOR, textos: {} }])), ...compSaida() },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const { flags } = paraMapa(argvDoComando(comandoDe(labels(chamadas, 'preflight:')[0].prompt), o.cwd));
  assert.equal(flags['--log-render'], undefined);
});

test('E1A7T4: rota com acoes: pass com skip no check de texto fiel NÃO fecha verde: vira unknown e o run escala', async () => {
  const pfSkip = { ...PF_OK, checks: [{ nome: 'texto_fiel', status: 'skip' }, { nome: 'dimensao', status: 'pass' }] };
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes({ textoEsperado: 'Oferta de verão' })), ...compSaida(), 'preflight:': () => structuredClone(pfSkip) } });
  assert.equal(resultado.status, 'escalado', textoJson(resultado));
  assert.ok(textoJson(resultado).includes('unknown'), 'o veredito do pre-flight vira unknown');
  assert.equal(labels(chamadas, 'pacote:').length, 1, 'reports gravados mesmo sem verde');
  assert.ok(labels(chamadas, 'preflight:')[0].opts.schema.properties.checks, 'o schema do pre-flight aceita checks');
});

test('E1A7T5 controle: skip em outro check, ou texto_fiel pass, segue fechando verde', async () => {
  for (const checks of [[{ nome: 'baseline', status: 'skip' }, { nome: 'texto_fiel', status: 'pass' }], [{ nome: 'texto_fiel', status: 'pass' }]]) {
    const { resultado } = await rodar({ args: PRODUZIR, overrides: { 'preflight:': () => ({ ...PF_OK, checks: structuredClone(checks) }) } });
    assert.equal(resultado.status, 'verde', textoJson(checks));
  }
});

test('E1A7T6: rota com acoes e texto esperado: pre-flight sem checks também não fecha verde (fail-closed)', async () => {
  const { resultado } = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes({ textoEsperado: 'Oferta de verão' })), ...compSaida(), 'preflight:': () => ({ ok: true, artefatos: [SAIDA], falhas: [] }) } });
  assert.equal(resultado.status, 'escalado', textoJson(resultado));
  assert.ok(textoJson(resultado).includes('unknown'));
});

// ═════════════════════════════════════════════════════════════════════════════
// E3 (hermes 2.0.0): generalização do harness e remoção do comando legado.
//  - C2: `segmento` substitui a chave histórica do schema de rotas e o diretório
//    `renders/<segmento>/<slug>.png`; sem alias (a ausência da chave antiga é cobrada em
//    scripts/tests/publicacao.test.mjs, que varre o harness inteiro).
//  - C10: comando em string (comandoRough/comandoOverlay), marca de legado, args.rejeitarLegado e a
//    recusa de operadores de shell deixam de existir; toda rota traz `acoes`; rota sem `acoes`
//    encerra em erro com motivo nomeado antes de qualquer rough ou composição.
//  - C7: o critério de fidelidade específico de arte aplicada sai do enum da crítica, sem substituto.
// ═════════════════════════════════════════════════════════════════════════════
const ARGS_OFICINA = (o) => ({ ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } });
const ROTAS_DIRETOR_SEM_ACOES = () => ({ ok: true, slug: 'slug1', artefatoPath: 'rotas.md', rotas: [
  { n: 1, nome: 'a', arquetipo: 'foto', segmento: 'segmento', comandoRough: 'cmd1' },
  { n: 2, nome: 'b', arquetipo: 'texto', segmento: 'segmento', comandoRough: 'cmd2' },
] });

test('C2: o schema de rota do diretor declara segmento e exige segmento e acoes', async () => {
  const { chamadas } = await rodar({ args: ROTAS });
  const rota = labels(chamadas, 'rotas:dirigir')[0].opts.schema.properties.rotas.items;
  assert.ok(rota.properties.segmento, 'a rota do diretor declara segmento');
  assert.ok(rota.required.includes('segmento'));
  assert.ok(rota.required.includes('acoes'));
});

test('C2: o schema da rota do portão declara segmento', async () => {
  const { chamadas } = await rodar({ args: PRODUZIR });
  const rota = labels(chamadas, 'portao:validar')[0].opts.schema.properties.rota;
  assert.ok(rota.properties.segmento, 'a rota do portão declara segmento');
});

test('C2: os prompts do diretor e do portão fixam a convenção renders/<segmento>/<slug>.png', async () => {
  const rotas = await rodar({ args: ROTAS });
  const produzir = await rodar({ args: PRODUZIR });
  for (const [nome, prompt] of [['diretor', labels(rotas.chamadas, 'rotas:dirigir')[0].prompt], ['portão', labels(produzir.chamadas, 'portao:validar')[0].prompt]]) {
    assert.ok(prompt.includes('renders/<segmento>/<slug>.png'), `${nome}: convenção de render ausente`);
  }
});

test('C2: rota aprovada sem segmento encerra em erro no Portão, citando o campo, antes de produzir ou compor', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'] });
  const { segmento: _fora, ...semSegmento } = rotaAcoes();
  const { resultado, chamadas } = await rodar({ args: ARGS_OFICINA(o), overrides: { ...portaoAcoes(semSegmento), ...compSaida() } });
  assert.equal(resultado.status, 'erro', textoJson(resultado));
  assert.equal(resultado.fase, 'Portão');
  assert.match(resultado.detalhe, /segmento/);
  assert.equal(labels(chamadas, 'producao:').length, 0);
  assert.equal(labels(chamadas, 'composicao:').length, 0);
});

test('C10: nem o schema do diretor nem o do portão aceitam mais comando em string', async () => {
  const rotas = await rodar({ args: ROTAS });
  const produzir = await rodar({ args: PRODUZIR });
  const doDiretor = labels(rotas.chamadas, 'rotas:dirigir')[0].opts.schema.properties.rotas.items;
  const doPortao = labels(produzir.chamadas, 'portao:validar')[0].opts.schema.properties.rota;
  for (const campo of ['comandoRough', 'comandoOverlay']) {
    assert.equal(doDiretor.properties[campo], undefined, `diretor ainda aceita ${campo}`);
    assert.ok(!doDiretor.required.includes(campo), `diretor ainda exige ${campo}`);
    assert.equal(doPortao.properties[campo], undefined, `portão ainda aceita ${campo}`);
  }
});

test('C10: rota do diretor sem acoes encerra em erro nomeando acoes, antes de qualquer rough', async () => {
  const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': ROTAS_DIRETOR_SEM_ACOES } });
  assert.equal(resultado.status, 'erro', textoJson(resultado));
  assert.match(resultado.detalhe, /acoes/);
  assert.equal(labels(chamadas, 'rough:').length, 0, 'nenhum rough gerado');
});

test('C10: rota do portão com comando em string e sem acoes encerra em erro nomeando acoes, sem produzir nem compor', async () => {
  const comComando = { ...ROTA, segmento: 'segmento', comandoOverlay: 'python compor.py --base {{BASE}} out.png' };
  delete comComando.acoes;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: portaoCom(comComando) });
  assert.equal(resultado.status, 'erro', textoJson(resultado));
  assert.equal(resultado.fase, 'Portão');
  assert.match(resultado.detalhe, /acoes/);
  assert.equal(labels(chamadas, 'producao:').length, 0);
  assert.equal(labels(chamadas, 'composicao:').length, 0);
});

test('C10: o caminho legado deixou de existir no harness: sem marca legado, sem args.rejeitarLegado, sem recusa por operador', () => {
  assert.ok(!/legad[oa]/i.test(FONTE), `o harness ainda cita o caminho legado: ${(FONTE.match(/.*legad[oa].*/i) ?? [])[0]}`);
  assert.ok(!/OPERADOR_SHELL/.test(FONTE), 'a recusa de operador de shell não faz mais sentido sem comando em string');
});

test('C7: o enum de critérios da crítica tem os 17 slugs (a fidelidade ao mockup é critério próprio) e o prompt os pede todos', async () => {
  const { chamadas } = await rodar({ args: PRODUZIR });
  const crit = labels(chamadas, 'crit:')[0];
  const esperados = [
    'arquetipo_correto', 'rosto_nao_coberto', 'principios_duros', 'fidelidade_referencia', 'fidelidade_mockup', 'naturalidade_ia', 'texto_correto',
    'legibilidade_thumbnail', 'mensagem_completa', 'voz_da_marca', 'tres_segundos', 'miniatura', 'desfoque', 'exclusao',
    'coerencia_imagem_copy', 'verdade_comercial', 'headline_tem_ideia',
  ];
  const enumCriterio = crit.opts.schema.properties.findings.items.properties.criterio.enum;
  assert.deepEqual([...enumCriterio].sort(), [...esperados].sort(), 'o critério de fidelidade à arte do negócio original saiu; o do mockup é próprio');
  for (const slug of esperados) assert.ok(crit.prompt.includes(slug), `prompt do crit sem ${slug}`);
});

test('C2: args.segmentos inválido (não é lista de slugs sem repetição) encerra em erro de Args antes de qualquer agente', async () => {
  for (const segmentos of ['segmento', [], ['Com Espaço'], ['a/b'], ['..'], [''], [7], [null], ['a', 'a'], {}, null]) {
    const { resultado, chamadas } = await rodar({ args: { ...ROTAS, segmentos } });
    assert.equal(resultado.status, 'erro', JSON.stringify(segmentos));
    assert.equal(resultado.fase, 'Args');
    assert.match(resultado.detalhe, /segmentos/);
    assert.equal(chamadas.length, 0);
  }
});

test('C2: args.segmento (valor único da 2.0 inicial) deixou de existir e é recusado sem alias', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ROTAS, segmento: 'segmento' } });
  assert.equal(resultado.status, 'erro', textoJson(resultado));
  assert.equal(resultado.fase, 'Args');
  assert.match(resultado.detalhe, /args\.segmento deixou de existir/);
  assert.equal(chamadas.length, 0);
});

test('C2: com args.segmentos, o diretor recebe a lista e rota com segmento fora dela encerra em erro antes de qualquer rough', async () => {
  const ok = await rodar({ args: { ...ROTAS, segmentos: ['segmento', 'outro'] } });
  assert.equal(ok.resultado.status, 'aguardando-rota', textoJson(ok.resultado));
  assert.ok(labels(ok.chamadas, 'rotas:dirigir')[0].prompt.includes('["segmento","outro"]'));
  const { resultado, chamadas } = await rodar({ args: { ...ROTAS, segmentos: ['outro'] } });
  assert.equal(resultado.status, 'erro', textoJson(resultado));
  assert.match(resultado.detalhe, /segmento/);
  assert.equal(labels(chamadas, 'rough:').length, 0);
});

test('C2: rotas de segmentos diferentes na mesma execução passam quando todos estão na lista (o segmento é por rota)', async () => {
  const rotas = [{ n: 1, nome: 'a', arquetipo: 'foto', segmento: 'segmento', textoEsperado: 'Oferta de verão', acoes: [GERAR, COMPOR] }, { n: 2, nome: 'b', arquetipo: 'texto', segmento: 'outro', textoEsperado: 'Oferta', acoes: [{ ...COMPOR_TEXTO, saida: SAIDA.replace('/segmento/', '/outro/') }] }];
  const overrides = { 'rotas:dirigir': () => ({ ...DEFAULTS['rotas:dirigir'](), rotas }) };
  const ok = await rodar({ args: { ...ROTAS, segmentos: ['segmento', 'outro'] }, overrides });
  assert.equal(ok.resultado.status, 'aguardando-rota', textoJson(ok.resultado));
  const fora = await rodar({ args: { ...ROTAS, segmentos: ['segmento', 'terceiro'] }, overrides });
  assert.equal(fora.resultado.status, 'erro', textoJson(fora.resultado));
  assert.match(fora.resultado.detalhe, /rota 2.*outro/);
});

test('C2: no estágio B a rota aprovada de um segmento da lista produz sob a pasta do próprio segmento; fora da lista encerra no Portão', async () => {
  const saida = `${PASTA.replace('/segmento/', '/outro/')}slug1.png`;
  const rota = rotaAcoes({ segmento: 'outro' }, [{ ...COMPOR, saida }]);
  const bom = await rodar({ args: { ...PRODUZIR, segmentos: ['segmento', 'outro'] }, overrides: { ...portaoAcoes(rota), ...compSaida(saida) } });
  assert.equal(bom.resultado.status, 'verde', textoJson(bom.resultado));
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, segmentos: ['segmento'] }, overrides: { ...portaoAcoes(rota), ...compSaida(saida) } });
  assert.equal(resultado.status, 'erro', textoJson(resultado));
  assert.equal(resultado.fase, 'Portão');
  assert.match(resultado.detalhe, /segmento/);
  assert.equal(labels(chamadas, 'producao:').length, 0);
  assert.equal(labels(chamadas, 'composicao:').length, 0);
  // a saída sob a pasta de OUTRO segmento da lista (que não é o da rota) continua bloqueada
  const cruzada = await rodar({ args: { ...PRODUZIR, segmentos: ['segmento', 'outro'] }, overrides: { ...portaoAcoes(rotaAcoes({ segmento: 'segmento' }, [{ ...COMPOR, saida }])), ...compSaida(saida) } });
  assert.equal(cruzada.resultado.status, 'bloqueado', textoJson(cruzada.resultado));
});

// ── Revisão independente do PR 18 ────────────────────────────────────────────
// Cada guarda do caminho estruturado e do legado tem pelo menos um caso que falha sem ela; o
// legado mantém o veredito da 1.5.8 onde a revisão apontou regressão de compatibilidade.
const rotasComAcoes = extra => ({ 'rotas:dirigir': () => ({ ok: true, slug: 'slug1', artefatoPath: 'rotas.md', manifesto: MANIFESTO, rotas: [{ n: 1, nome: 'a', arquetipo: 'foto', segmento: 'segmento', textoEsperado: 'Oferta de verão', ...extra }] }) });

const RECUSADOS = [
  'out.png | tee x', 'out.png > x', 'out.png < x', 'out.png ; rm x', 'out.png & rm x', 'out.png && rm x',
  '"ok" | tee x', "'ok' ; rm x", '"ok"> x', '"$(echo x)"', '"a `id` b"', '"${HOME}"', '"$HOME"', '"x $1"', '$HOME/o', '${HOME}', '$(id)', '`id`',
  '"aberta', "'aberta", '"a\\"; rm x', 'out.png\nrm x', '"a\nb"', "'a\nb'", 'out.png\\\nrm x',
];

test('E1R7T1: args.python com espaço no caminho funciona quando é caminho (relativo ou absoluto) e é recusado quando é lançador com argumentos', async () => {
  for (const python of ['meu venv/bin/python', '.venv dir/bin/python', 'venv novo\\Scripts\\python.exe', '/dir com espaço/venv/bin/python', './meu venv/bin/python']) {
    const { resultado } = await rodar({ args: { ...PRODUZIR, python } });
    assert.equal(resultado.status, 'verde', `python=${python}: ${textoJson(resultado)}`);
  }
  for (const python of ['uv run .venv/bin/python', 'poetry run bin/python', 'env FOO=1 python', 'FOO=1 .venv/bin/python', 'meu venv/bin/python -m x', 'python -m x']) {
    await ERRO_ARGS_SEM_AGENTE({ ...PRODUZIR, python }, `python=${JSON.stringify(python)}`);
  }
});

test('E1R7T2: o comando montado com python de caminho relativo com espaço executa como UM argv[0]', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py'], pythonDir: 'meu venv/bin' });
  const python = 'meu venv/bin/py';
  const saida = SAIDA;
  const { resultado, chamadas } = await rodar({
    args: { ...PRODUZIR, python, dirs: { scripts: o.scripts } },
    overrides: { ...portaoAcoes(rotaAcoes({}, [{ ...COMPOR, saida }])), ...compSaida(saida) },
  });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const argv = argvDoComando(comandoDe(labels(chamadas, 'composicao:')[0].prompt), o.cwd);
  assert.ok(Array.isArray(argv));
});

// ── Rota legada: veredito da 1.5.8 preservado ────────────────────────────────
// ── Manifesto presente exige acoes ───────────────────────────────────────────
// ── Legado: render e baseline passam por pathSeguro ──────────────────────────
test('E1R6T2: baselinePath inválido é erro no portão; baseline válida segue', async () => {
  for (const baselinePath of ['../../../etc/passwd', '/abs/base.png', '-base.png', ' base.png', 'base.png ', '$HOME/base.png', 'a\nb.png']) {
    for (const [nome, ov] of [['acoes', { ...portaoAcoes(rotaAcoes({ baselinePath })), ...compSaida() }]]) {
      const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: ov });
      assert.equal(resultado.status, 'erro', `${nome} ${JSON.stringify(baselinePath)}: ${textoJson(resultado)}`);
      assert.match(resultado.detalhe, /baselinePath/);
      for (const p of ['producao:', 'composicao:', 'preflight:']) assert.equal(labels(chamadas, p).length, 0, `${nome} ${p}`);
    }
  }
  const ok = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes({ baselinePath: 'branding/base lines/v1.png' })), ...compSaida() } });
  assert.equal(ok.resultado.status, 'verde', textoJson(ok.resultado));
});

// ── Menores do caminho estruturado ───────────────────────────────────────────
const manifestoCom = (campos, extra = {}) => ({ scripts: [{ nome: 'compor_y', executavel: 'compor_y.py', campos, logRender: 'logs/render.jsonl', sobrescrever: '--sobrescrever', ...extra }] });
const composY = (extra = {}) => ({ op: 'compor', compositor: 'compor_y', saida: SAIDA, sobrescrever: false, ...extra });
const rotaTexto = (acoes) => rotaAcoes({ arquetipo: 'texto', promptIa: null }, acoes);

test('E1R10T1: posição repetida ou com buraco no manifesto bloqueia nomeando a posição', async () => {
  const repetida = manifestoCom({ saida: { posicao: 0 }, formato: { posicao: 0 } });
  const a = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto([composY()]), { manifesto: repetida }) });
  bloqueadoSemCusto(a, 'posição 0 repetida');
  const buraco = manifestoCom({ saida: { posicao: 0 }, textos: { titulo: { posicao: 2 } } });
  const b = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto([composY()]), { manifesto: buraco }) });
  bloqueadoSemCusto(b, 'posição 1 ausente');
  const comeco = manifestoCom({ saida: { posicao: 1 } });
  const c = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto([composY()]), { manifesto: comeco }) });
  bloqueadoSemCusto(c, 'posição 0 ausente');
});

test('E1R10T2: ação que omite um posicional do meio desloca os argumentos: erro nomeado; omitir só os últimos segue', async () => {
  const manifesto = manifestoCom({ saida: { posicao: 0 }, formato: { posicao: 1 }, textos: { titulo: { posicao: 2 } } });
  const ruim = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(rotaTexto([composY({ textos: { titulo: 'a' } })]), { manifesto }), ...compSaida() } });
  assert.equal(ruim.resultado.status, 'erro', textoJson(ruim.resultado));
  assert.match(ruim.resultado.detalhe, /posicional 1/);
  assert.equal(labels(ruim.chamadas, 'composicao:').length, 0);
  const bom = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(rotaTexto([composY({ formato: 'feed' })]), { manifesto }), ...compSaida() } });
  assert.equal(bom.resultado.status, 'verde', textoJson(bom.resultado));
});

test('E1R10T3: args.python é UM executável: comando composto, espaço de borda, "-" inicial e quebra de linha são erro de Args', async () => {
  for (const python of ['uv run python', 'python -m venv_x', ' .venv/bin/python', '.venv/bin/python ', '-python', '.venv/bin/python\nrm', 123]) {
    await ERRO_ARGS_SEM_AGENTE({ ...PRODUZIR, python }, `python=${JSON.stringify(python)}`);
  }
  for (const python of ['.venv/bin/python', '/dir com espaço/venv/bin/python', 'C:\\Program Files\\Py\\python.exe', './meu venv/bin/python', 'python3']) {
    const { resultado } = await rodar({ args: { ...PRODUZIR, python } });
    assert.equal(resultado.status, 'verde', `python=${python}: ${textoJson(resultado)}`);
  }
  const msg = await rodar({ args: { ...PRODUZIR, python: 'uv run python' } });
  assert.match(msg.resultado.detalhe, /uv run python/);
});

test('E1R10T4: path com espaço de borda ou "$" não entra cru na prosa: rotasPath, briefPath, dirs.* e artefatoPath do diretor', async () => {
  for (const p of [' /etc/passwd', 'rotas.md ', '$HOME/rotas.md', 'a/$B/x.md', '\trotas.md']) {
    await ERRO_ARGS_SEM_AGENTE({ ...PRODUZIR, rotasPath: p }, `rotasPath=${JSON.stringify(p)}`);
    await ERRO_ARGS_SEM_AGENTE({ ...ROTAS, briefPath: p }, `briefPath=${JSON.stringify(p)}`);
    for (const k of ['marketing', 'branding', 'contexto', 'scripts', 'manifesto']) await ERRO_ARGS_SEM_AGENTE({ ...ROTAS, dirs: { [k]: p } }, `dirs.${k}=${JSON.stringify(p)}`);
    const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => ({ ...DEFAULTS['rotas:dirigir'](), artefatoPath: p }) } });
    assert.equal(resultado.status, 'erro', `artefatoPath=${JSON.stringify(p)}`);
    assert.equal(labels(chamadas, 'rough:').length, 0);
  }
});

// ── Cada guarda do caminho estruturado tem o seu caso ────────────────────────
test('E1R1-a: valor com "-" inicial em flag longa vai como --flag=valor (texto, gerar, tamanho, provedor, pre-flight)', async (t) => {
  const o = oficina(t, { executaveis: ['compor_x.py', 'validar_criativo.py', 'gerar_imagem.py'] });
  const rota = rotaAcoes({ formato: '-largo', arquetipo: 'foto', textoEsperado: '-30% hoje' }, [{ ...COMPOR, textos: { titulo: '-x' }, formato: '-feed' }]);
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } }, overrides: { ...portaoAcoes(rota), ...compSaida() } });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const comp = argvDoComando(comandoDe(labels(chamadas, 'composicao:')[0].prompt), o.cwd);
  assert.ok(comp.includes('--titulo=-x'), textoJson(comp));
  assert.ok(comp.includes('--formato=-feed'), textoJson(comp));
  const pre = argvDoComando(comandoDe(labels(chamadas, 'preflight:')[0].prompt), o.cwd);
  assert.ok(pre.includes('--formato=-largo'), textoJson(pre));
  assert.ok(pre.includes('--texto-esperado=-30% hoje'), textoJson(pre));
  const g = { op: 'gerar', prompt: '-rm -rf x', saida: 'marketing/criativos/base/s__rota1_rough.png', tamanho: '-1x1', provedor: '-p' };
  const r = await rodar({ args: { ...ROTAS, python: o.python, dirs: { scripts: o.scripts } }, overrides: rotasComAcoes({ acoes: [g, COMPOR] }) });
  const argv = argvDoComando(comandoDe(labels(r.chamadas, 'rough:')[0].prompt), o.cwd);
  assert.equal(argv[0], ' -rm -rf x', 'prompt posicional ganha espaço à frente e não vira opção');
  assert.ok(argv.includes('--tamanho=-1x1') && argv.includes('--provedor=-p'), textoJson(argv));
  const arq = await rodar({ args: { ...PRODUZIR, python: o.python, dirs: { scripts: o.scripts } }, overrides: { ...portaoAcoes(rotaAcoes({ arquetipo: '-foto' })), ...compSaida() } });
  assert.ok(argvDoComando(comandoDe(labels(arq.chamadas, 'preflight:')[0].prompt), o.cwd).includes('--arquetipo=-foto'));
});

const MANIFESTO_CURTO = manifestoCom({ saida: { posicao: 0 }, formato: { flag: '-f' }, textos: { titulo: { flag: '-t' } }, opcoes: { fonte: { posicao: 1 } } });
const composCurto = (extra) => composY({ formato: 'feed', textos: { titulo: 'a' }, opcoes: { fonte: 'Inter' }, ...extra });

test('E1R1-b: valor com "-" inicial em flag curta ou posicional é erro nomeado; flag longa aceita', async () => {
  for (const [campo, extra] of [['compor.textos.titulo', { textos: { titulo: '-x' } }], ['compor.opcoes.fonte', { opcoes: { fonte: '-x' } }], ['compor.formato', { formato: '-x' }]]) {
    const r = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(rotaTexto([composCurto(extra)]), { manifesto: MANIFESTO_CURTO }), ...compSaida() } });
    assert.equal(r.resultado.status, 'erro', `${campo}: ${textoJson(r.resultado)}`);
    assert.ok(textoJson(r.resultado).includes(campo), campo);
    assert.equal(labels(r.chamadas, 'composicao:').length, 0);
  }
  const ok = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(rotaTexto([composCurto()]), { manifesto: MANIFESTO_CURTO }), ...compSaida() } });
  assert.equal(ok.resultado.status, 'verde', textoJson(ok.resultado));
});

test('E1R1-c: cada cláusula do pathSeguro recusa a sua entrada (saída da ação compor)', async () => {
  const ruins = ['-x.png', 'a\nb.png', '~/x.png', 'C:\\x.png', 'c:x.png', '\\x.png', 'a\\..\\x.png', 'a/../x.png', ' x.png', 'x.png ', '..', '', '/x.png'];
  for (const saida of ruins) {
    const r = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [{ ...COMPOR, saida }])) });
    assert.equal(r.resultado.status, 'erro', `saida=${JSON.stringify(saida)}: ${textoJson(r.resultado)}`);
    assert.equal(labels(r.chamadas, 'composicao:').length, 0);
  }
  const ref = await rodar({ args: ROTAS, overrides: rotasComAcoes({ acoes: [{ op: 'gerar', prompt: 'p', saida: 'ok.png', referencias: ['-ref.png'] }] }) });
  assert.equal(ref.resultado.status, 'erro', textoJson(ref.resultado));
  assert.equal(labels(ref.chamadas, 'rough:').length, 0);
});

test('E1R1-d: executável, logRender, flag de sobrescrever e flag de campo do manifesto passam por validação', async () => {
  const casos = [
    ['executável', manifestoCom({ saida: { flag: '--saida' } }, { executavel: '../fora.py' }), /executável inválido/],
    ['executável com -', manifestoCom({ saida: { flag: '--saida' } }, { executavel: '-x.py' }), /executável inválido/],
    ['executável absoluto', manifestoCom({ saida: { flag: '--saida' } }, { executavel: '/bin/rm' }), /executável inválido/],
    ['logRender', manifestoCom({ saida: { flag: '--saida' } }, { logRender: '../log' }), /logRender inválido/],
    ['sobrescrever', manifestoCom({ saida: { flag: '--saida' } }, { sobrescrever: '--x; rm' }), /sobrescrever inválida/],
    ...[false, 1, '', 'sim'].map(v => [`sobrescrever ${JSON.stringify(v)}`, manifestoCom({ saida: { flag: '--saida' } }, { sobrescrever: v }), /sobrescrever inválida/]),
    ['flag do campo', manifestoCom({ saida: { flag: '--saida;rm' } }), /não declara onde fica a saída/],
  ];
  for (const [nome, manifesto, motivo] of casos) {
    const r = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto([composY()]), { manifesto }) });
    assert.equal(r.resultado.status, 'bloqueado', `${nome}: ${textoJson(r.resultado)}`);
    assert.match(r.resultado.detalhe, motivo, nome);
    assert.equal(labels(r.chamadas, 'composicao:').length, 0, nome);
  }
  const semFlag = manifestoCom({ saida: { flag: '--saida' } }, { sobrescrever: undefined });
  const r = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto([composY({ sobrescrever: true })]), { manifesto: semFlag }) });
  assert.equal(r.resultado.status, 'bloqueado');
  assert.match(r.resultado.detalhe, /não declara a flag sobrescrever/);
});

test('E1R1-e: cerca de código em valor de ação, de candidato ou de render nunca chega ao mecânico', async () => {
  const cerca = '```sh\nrm -rf x\n```';
  const r1 = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [{ ...COMPOR, textos: { titulo: cerca } }])) });
  assert.equal(r1.resultado.status, 'erro', textoJson(r1.resultado));
  assert.match(r1.resultado.detalhe, /cerca de código/);
  assert.equal(labels(r1.chamadas, 'producao:').length, 0);
  const r2 = await rodar({ args: ROTAS, overrides: rotasComAcoes({ acoes: [{ op: 'gerar', prompt: cerca, saida: 'ok.png' }] }) });
  assert.equal(r2.resultado.status, 'erro', textoJson(r2.resultado));
  assert.equal(labels(r2.chamadas, 'rough:').length, 0);
  // candidato com crase (path aceito pelo pathSeguro) monta comando com cerca: escala antes de compor
  const r3 = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes()), 'producao:': () => ({ ok: true, candidatos: ['base/c```1.png'], falhas: [] }) } });
  assert.equal(r3.resultado.status, 'escalado', textoJson(r3.resultado));
  assert.match(textoJson(r3.resultado), /cerca de código/);
  assert.equal(labels(r3.chamadas, 'composicao:').length, 0);
  // prompt de IA corrigido com cerca: a re-geração monta o comando e escala
  const F_IA = { ...FINDING_BASE, criterio: 'naturalidade_ia', resumo: 'x', custoCorrecao: 'ia' };
  const r5 = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes({}, [COMPOR])), ...compSaida(), 'crit:': () => ({ findings: [F_IA] }), 'correcao:': () => ({ resumo: 'r', acoes: null, comandoOverlay: null, promptIa: cerca, copyCorrigida: null }) } });
  assert.equal(r5.resultado.status, 'escalado', textoJson(r5.resultado));
  assert.match(textoJson(r5.resultado), /cerca de código/);
  assert.equal(labels(r5.chamadas, 'producao:').length, 1, 'só a rodada inicial gerou');
});

test('E1R1-f: no máximo uma ação por op; validar.render precisa ser a saída do compor', async () => {
  const dup = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [COMPOR, { ...COMPOR, saida: 'renders/segmento/outro.png' }])) });
  assert.equal(dup.resultado.status, 'erro', textoJson(dup.resultado));
  assert.match(dup.resultado.detalhe, /mais de uma ação compor/);
  const render = await rodar({ args: PRODUZIR, overrides: portaoAcoes(rotaAcoes({}, [COMPOR, { op: 'validar', render: 'renders/segmento/outro.png' }])) });
  assert.equal(render.resultado.status, 'erro', textoJson(render.resultado));
  assert.match(render.resultado.detalhe, /validar\.render difere/);
  const ok = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes({}, [COMPOR, { op: 'validar', render: SAIDA }])), ...compSaida() } });
  assert.equal(ok.resultado.status, 'verde', textoJson(ok.resultado));
});

test('E1R1-g: texto esperado sem logRender bloqueia no portão (ação validar ou rota); candidato com path inválido escala', async () => {
  const semLog = manifestoCom({ saida: { flag: '--saida' } }, { logRender: undefined });
  const a = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto([composY()]), { manifesto: semLog }) });
  assert.equal(a.resultado.status, 'bloqueado');
  const b = await rodar({ args: PRODUZIR, overrides: portaoCom({ ...rotaTexto([composY(), { op: 'validar', textoEsperado: 'Oferta' }]) }, { manifesto: semLog }) });
  assert.equal(b.resultado.status, 'bloqueado', textoJson(b.resultado));
  assert.match(b.resultado.detalhe, /logRender/);
  assert.equal(labels(b.chamadas, 'producao:').length + labels(b.chamadas, 'composicao:').length, 0);
  const c = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto([composY(), { op: 'validar', textoEsperado: 'Oferta', logRender: 'logs/a.jsonl' }]), { manifesto: semLog }) });
  assert.notEqual(c.resultado.status, 'bloqueado', 'logRender na ação validar libera');
  for (const candidato of ['../fora.png', '-opcao.png', '/abs.png']) {
    const r = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes()), 'producao:': () => ({ ok: true, candidatos: [candidato], falhas: [] }) } });
    assert.equal(r.resultado.status, 'escalado', `${candidato}: ${textoJson(r.resultado)}`);
    assert.equal(labels(r.chamadas, 'composicao:').length, 0, candidato);
  }
});

test('E1R1-h: a saída declarada na ação compor precisa ser a confirmada pelo mecânico', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes()), ...compSaida('renders/segmento/outra.png') } });
  assert.equal(resultado.status, 'escalado', textoJson(resultado));
  assert.match(textoJson(resultado), /não confirmou a saída declarada/);
  assert.equal(labels(chamadas, 'preflight:').length, 0);
  const ok = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes()), ...compSaida(`./${SAIDA}`) } });
  assert.equal(ok.resultado.status, 'verde', 'prefixo ./ é normalizado');
});

test('E1R1-i: acoes corrigidas passam pela mesma validação do plano inicial; correção válida é aceita', async () => {
  const comporMud = { ...COMPOR, textos: { titulo: 'Novo título' } };
  const casos = [
    ['compositor fora do manifesto', [{ ...COMPOR, compositor: 'nao_existe' }], /acoes corrigidas recusadas: compositor fora do manifesto/],
    ['sem ação compor', [{ op: 'validar', formato: 'feed' }], /sem ação compor/],
    ['sem base {{BASE}}', [{ ...COMPOR, base: undefined }], /sem base \{\{BASE\}\}/],
    ['texto esperado sem logRender', [{ ...comporMud, compositor: 'compor_sem_log' }], /texto esperado sem logRender/],
    ['saída muda', [{ ...comporMud, saida: 'renders/segmento/mudou.png' }], /a saída da ação compor não muda/],
  ];
  const manifesto = { scripts: [...MANIFESTO.scripts, { ...MANIFESTO.scripts[0], nome: 'compor_sem_log', logRender: undefined }] };
  for (const [nome, acoes, aviso] of casos) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom(rotaAcoes({ textoEsperado: 'Oferta de verão' }), { manifesto }), ...compSaida(),
      'crit:': () => ({ findings: [CRIT_OVERLAY] }),
      'correcao:': () => ({ resumo: 'r', acoes, comandoOverlay: null, promptIa: null, copyCorrigida: null }),
    } });
    assert.equal(resultado.status, 'escalado', `${nome}: ${textoJson(resultado)}`);
    assert.ok(resultado.detalhe.avisos.some((a) => aviso.test(a)), `${nome}: ${textoJson(resultado.detalhe.avisos)}`);
    assert.equal(labels(chamadas, 'composicao:').length, 1, `${nome}: a composição não é refeita com ação recusada`);
  }
  let vez = 0;
  const ok = await rodar({ args: PRODUZIR, overrides: {
    ...portaoAcoes(rotaAcoes()), ...compSaida(),
    'crit:': () => (vez++ === 0 ? { findings: [CRIT_OVERLAY] } : { findings: [] }),
    'correcao:': () => ({ resumo: 'r', acoes: [comporMud], comandoOverlay: null, promptIa: null, copyCorrigida: null }),
  } });
  assert.equal(ok.resultado.status, 'verde', textoJson(ok.resultado));
  assert.ok(labels(ok.chamadas, 'composicao:')[1].prompt.includes('Novo título'));
});

test('E1R1-j: no estágio de rotas, acoes sem ação gerar em rota com imagem IA bloqueia; arquétipo texto e semGeracao seguem sem rough', async () => {
  const gerarSem = [{ op: 'compor', compositor: 'compor_x', saida: SAIDA }];
  const ruim = await rodar({ args: ROTAS, overrides: rotasComAcoes({ acoes: gerarSem }) });
  assert.equal(ruim.resultado.status, 'bloqueado', textoJson(ruim.resultado));
  assert.match(ruim.resultado.detalhe, /sem ação gerar/);
  assert.equal(labels(ruim.chamadas, 'rough:').length, 0);
  for (const extra of [{ arquetipo: 'texto' }, { semGeracao: true }]) {
    const ok = await rodar({ args: ROTAS, overrides: rotasComAcoes({ acoes: gerarSem, ...extra }) });
    assert.equal(ok.resultado.status, 'aguardando-rota', textoJson(extra));
    assert.equal(labels(ok.chamadas, 'rough:').length, 0, 'sem geração não há rough');
  }
});

// ── Revisão do PR 20, item 4: o segmento e a saída do compor amarram o diretório de render ──────────
const PASTA = 'marketing/criativos/renders/segmento/';

test('H1: segmento da rota que não é slug encerra em erro com ou sem args.segmentos, antes de produzir ou compor', async () => {
  for (const segmento of ['../../fora', '/abs', 'Com Espaço', 'a/b', '..', '']) {
    for (const args of [PRODUZIR, { ...PRODUZIR, segmentos: ['segmento'] }]) {
      const { resultado, chamadas } = await rodar({ args, overrides: { ...portaoAcoes(rotaAcoes({ segmento })), ...compSaida() } });
      assert.equal(resultado.status, 'erro', `${JSON.stringify(segmento)} ${JSON.stringify(args.segmentos)}: ${textoJson(resultado)}`);
      assert.match(resultado.detalhe, /segmento/);
      assert.equal(labels(chamadas, 'producao:').length + labels(chamadas, 'composicao:').length, 0, JSON.stringify(segmento));
    }
  }
});

test('H2: compor.saida fora de <marketing>/criativos/renders/<segmento>/ bloqueia, com e sem args.segmentos', async () => {
  const fora = ['branding/principios-criativos.png', 'marketing/criativos/renders/outro/slug1.png', 'marketing/criativos/base/slug1.png', 'renders/segmento/slug1.png', 'marketing/criativos/renders/segmentox/slug1.png'];
  for (const saida of fora) {
    for (const args of [PRODUZIR, { ...PRODUZIR, segmentos: ['segmento'] }]) {
      const rota = rotaAcoes({}, [{ ...COMPOR, saida }]);
      const { resultado, chamadas } = await rodar({ args, overrides: { ...portaoAcoes(rota), ...compSaida(saida) } });
      assert.equal(resultado.status, 'bloqueado', `${saida} ${JSON.stringify(args.segmentos)}: ${textoJson(resultado)}`);
      assert.equal(resultado.fase, 'Portão');
      assert.ok(resultado.detalhe.includes(PASTA), saida);
      assert.equal(labels(chamadas, 'producao:').length + labels(chamadas, 'composicao:').length, 0, saida);
    }
  }
});

test('H2b: compor.saida sob a pasta do segmento mas com outro slug, subpasta ou extensão diferente de png bloqueia antes de gerar', async () => {
  const fora = [`${PASTA}outro-slug.png`, `${PASTA}sub/slug1.png`, `${PASTA}slug1.jpg`, `${PASTA}slug1.png.bak`, `${PASTA}slug1`, `${PASTA}Slug1.png`];
  for (const saida of fora) {
    const rota = rotaAcoes({}, [{ ...COMPOR, saida }]);
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rota), ...compSaida(saida) } });
    assert.equal(resultado.status, 'bloqueado', `${saida}: ${textoJson(resultado)}`);
    assert.equal(resultado.fase, 'Portão');
    assert.equal(labels(chamadas, 'producao:').length + labels(chamadas, 'composicao:').length, 0, saida);
  }
  const certo = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes({}, [{ ...COMPOR, saida: `${PASTA}slug1.png` }])), ...compSaida(`${PASTA}slug1.png`) } });
  assert.equal(certo.resultado.status, 'verde', textoJson(certo.resultado));
});

test('H3: saída sob a pasta do segmento passa, com ./ na frente e com dirs.marketing próprio', async () => {
  const dentro = await rodar({ args: PRODUZIR, overrides: { ...portaoAcoes(rotaAcoes({}, [{ ...COMPOR, saida: `./${PASTA}slug1.png` }])), ...compSaida(`./${PASTA}slug1.png`) } });
  assert.equal(dentro.resultado.status, 'verde', textoJson(dentro.resultado));
  const saida = 'mkt/criativos/renders/segmento/slug1.png';
  const proprio = await rodar({ args: { ...PRODUZIR, dirs: { marketing: 'mkt' } }, overrides: { ...portaoAcoes(rotaAcoes({}, [{ ...COMPOR, saida }])), ...compSaida(saida) } });
  assert.equal(proprio.resultado.status, 'verde', textoJson(proprio.resultado));
});

test('H4: o portão pergunta pelo arquivo da saída da ação compor (o que será sobrescrito), não por um path inferido', async () => {
  const { chamadas } = await rodar({ args: PRODUZIR });
  const prompt = labels(chamadas, 'portao:validar')[0].prompt;
  assert.match(prompt.replace(/\s+/g, ' '), /renderJaExiste: o arquivo da SAÍDA da ação compor/);
});

test('correção não remove nem altera a validação aprovada', async () => {
  const validar = { op: 'validar', textoEsperado: 'Oferta de verão', formato: 'feed', arquetipo: 'foto', baseline: 'antes.png' };
  for (const mudanca of [null, { textoEsperado: 'Ofreta' }, { formato: 'story' }, { arquetipo: 'texto' }, { baseline: 'outra.png' }]) {
    const acoes = [{ ...COMPOR, textos: { titulo: 'Ofreta' } }];
    if (mudanca) acoes.push({ ...validar, ...mudanca });
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoAcoes(rotaAcoes({ textoEsperado: undefined }, [COMPOR, validar])), ...compSaida(),
      'crit:': () => ({ findings: vez++ ? [] : [CRIT_OVERLAY] }),
      'correcao:': () => ({ resumo: 'corrigir', acoes, promptIa: null, copyCorrigida: null }),
    } });
    assert.equal(resultado.status, 'escalado', textoJson(resultado));
    assert.match(textoJson(resultado.detalhe), /validar/);
    assert.equal(labels(chamadas, 'composicao:').length, 1);
  }
});

test('pré-voo contraditório, com status desconhecido ou com check sem nome interrompe antes da crítica', async () => {
  const nome = 'contraste_minimo';
  for (const check of [{ nome, status: 'fail' }, { nome, status: 'resposta-inválida' }, { status: 'pass' }, { nome: ' ', status: 'pass' }]) {
    const pf = { ...PF_OK, checks: [...PF_OK.checks, check] };
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { 'preflight:': () => pf } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.requerRunNovo, true);
    assert.deepEqual(resultado.preflight.checks, pf.checks);
    assert.equal(labels(chamadas, 'crit:').length, 0);
  }
});

test('pré-voo reprovado preserva no histórico também o check omitido pelo mecânico', async () => {
  for (const falhas of [[], [FALHA_VISUAL]]) {
    let rodada = 0;
    const checks = [...PF_OK.checks, { nome: 'contraste_minimo', status: 'fail' }];
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      'preflight:': () => rodada++ ? PF_OK : { ...PF_OK, ok: false, checks, falhas },
      'correcao:': () => ({ resumo: 'contraste', acoes: ACOES_V2 }),
    } });
    assert.equal(resultado.status, 'verde', textoJson(resultado));
    const pacote = labels(chamadas, 'pacote:')[0].prompt;
    const historico = JSON.parse(pacote.match(/Histórico das iterações \(JSON\): (.+)/)[1]);
    assert.equal(historico[0].preflight.length, falhas.length + 1);
    assert.match(labels(chamadas, 'correcao:')[0].prompt, /contraste_minimo/);
    assert.equal(labels(chamadas, 'producao:').length, 1);
  }
});

test('candidato omitido, repetido ou fora dos comandos exige reconciliação antes da seleção', async () => {
  const paths = [1, 2, 3].map(i => 'marketing/criativos/base/slug1__rota1__cand' + i + '_iter1.png');
  for (const candidatos of [[paths[0]], [paths[0], paths[0], paths[1]], [...paths.slice(1), 'outra.png']]) {
    const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, perfil: 'balanceado' }, overrides: {
      'producao:': () => ({ ok: true, candidatos, falhas: [] }),
    } });
    assert.equal(resultado.status, 'erro', textoJson(resultado));
    assert.equal(resultado.requerReconciliacao, true);
    assert.deepEqual(resultado.parcial.geracao.esperados, paths);
    assert.deepEqual(resultado.parcial.geracao.resultado.candidatos, candidatos);
    assert.equal(labels(chamadas, 'producao:').length, 1);
    assert.equal(labels(chamadas, 'selecao:').length + labels(chamadas, 'composicao:').length, 0);
  }
});

test('headline nova exige texto do compositor e texto esperado compatíveis antes de gerar', async () => {
  const headline = 'Nova ideia';
  for (const rota of [ROTA, { ...ROTA, textoEsperado: headline }, { ...ROTA, acoes: [{ ...COMPOR, textos: { titulo: headline } }] }]) {
    const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, headline, reproduzir: true }, overrides: portaoCom(rota) });
    assert.equal(resultado.status, 'bloqueado');
    assert.match(resultado.acao, /textoEsperado/);
    assert.equal(labels(chamadas, 'producao:').length + labels(chamadas, 'composicao:').length, 0);
  }
});

test('diretor precisa devolver manifesto e ações válidas de todas as rotas antes do primeiro rough', async () => {
  for (const alterar of [
    d => { delete d.manifesto; },
    d => { d.rotas[1].acoes[1].compositor = 'desconhecido'; },
    d => { d.rotas[1].acoes[1].saida = 'branding/errado.png'; },
    d => { d.rotas[0].acoes[1].base = 'outra.png'; },
    d => { d.rotas[0].acoes.pop(); },
    d => { d.rotas[1].acoes[0].saida = './' + d.rotas[0].acoes[0].saida; },
    d => { d.rotas[0].acoes.push({ op: 'validar', render: 'outro.png' }); },
    d => { d.rotas[0].acoes.push({ op: 'validar', textoEsperado: 'Oferta de verão' }); delete d.manifesto.scripts[0].logRender; },
  ]) {
    const dir = structuredClone({ ...DEFAULTS['rotas:dirigir'](), manifesto: MANIFESTO });
    alterar(dir);
    const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => dir } });
    assert.ok(['erro', 'bloqueado'].includes(resultado.status), textoJson(resultado));
    assert.equal(labels(chamadas, 'rough:').length, 0);
  }
});

test('rough nunca grava na pasta de renders e nem rough nem composição aceitam diretório', async () => {
  for (const [indice, saida] of [
    [0, SAIDA], [0, './marketing/CRIATIVOS/./renders/outro/outro.png'],
    [0, '.'], [0, GERAR.saida + '/'], [0, GERAR.saida + '/.'], [1, SAIDA + '/'],
  ]) {
    const dir = structuredClone(DEFAULTS['rotas:dirigir']());
    dir.rotas[0].acoes[indice].saida = saida;
    const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => dir } });
    assert.equal(resultado.status, 'bloqueado', saida);
    assert.equal(labels(chamadas, 'rough:').length, 0, saida);
  }
  const rota = { ...ROTA, acoes: [{ ...COMPOR, saida: SAIDA + '/' }] };
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: portaoCom(rota) });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(labels(chamadas, 'producao:').length, 0);
});

test('rough fora da saída comandada exige reconciliação antes da escolha visual', async () => {
  for (const artefatos of [['outra.png'], [GERAR.saida], [GERAR.saida, 'outra.png']]) {
    const { resultado, chamadas } = await rodar({ args: ROTAS, overrides: {
      'rough:': () => ({ ok: true, artefatos, falhas: [] }),
    } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.requerReconciliacao, true);
    assert.deepEqual(resultado.parcial.geracoes[0].resultado.artefatos, artefatos);
    assert.equal(labels(chamadas, 'rough:').length, 2);
  }
});

test('pré-voo precisa confirmar somente o render composto e executar algum check', async () => {
  for (const pf of [
    { ...PF_OK, artefatos: ['outro.png'] }, { ...PF_OK, artefatos: [SAIDA, 'outro.png'] },
    { ...PF_OK, checks: [] }, { ...PF_OK, checks: undefined },
    { ...PF_OK, checks: [{ nome: 'texto_fiel', status: 'skip' }] },
  ]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom({ ...ROTA, textoEsperado: undefined, acoes: [{ ...COMPOR, textos: {} }] }), 'preflight:': () => pf,
    } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.requerRunNovo, true);
    assert.deepEqual(resultado.preflight, pf);
    assert.equal(chamadas.at(-1).label, 'preflight:i1');
  }
});

test('headline nova bloqueia copy com dois rótulos de headline antes de produzir', async () => {
  for (const copy of ['Headline: Velha | Headline: Antiga', '  Headline: Velha / HEADLINE: Antiga']) {
    const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, headline: 'Oferta' },
      overrides: portaoCom({ ...ROTA_TEXTO, copy }) });
    assert.equal(resultado.status, 'bloqueado');
    assert.match(resultado.detalhe, /headline/i);
    assert.equal(chamadas.at(-1).label, 'portao:validar');
  }
});

test('correção com segunda headline é descartada sem alterar a copy aprovada', async () => {
  let rodada = 0;
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, headline: 'Oferta' }, overrides: {
    ...portaoCom({ ...ROTA_TEXTO, copy: 'Headline: Oferta' }),
    'crit:': () => ({ findings: rodada++ ? [] : [CRIT_OVERLAY] }),
    'correcao:': () => ({ resumo: 'recompor', acoes: ACOES_V2_TEXTO, copyCorrigida: 'Headline: Oferta\nHeadline: Antiga' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.copy, 'Headline: Oferta');
  assert.doesNotMatch(labels(chamadas, 'crit:')[1].prompt, /Headline: Antiga/);
});

test('referência de texto dispensa geração e encaminha o log para o pré-voo', async () => {
  const rota = { ...ROTA_PRODUTO, arquetipo:'texto', textoEsperado:'Teste',
    acoes:[COMPOR_TEXTO, {op:'validar',logRender:COMPOR_TEXTO.saida+'.json'}] };
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: portaoCom(rota) });
  assert.equal(resultado.status,'verde',JSON.stringify(resultado).slice(0,300));
  assert.equal(resultado.rodadasIa,0);
  assert.equal(labels(chamadas,'producao:').length,0);
  assert.ok(labels(chamadas,'preflight:')[0].prompt.includes(COMPOR_TEXTO.saida+'.json'));
});

test('flag ambígua no manifesto bloqueia antes da produção, inclusive se reutilizar a saída', async () => {
  for (const flag of ['--saida', '--sobrescrever']) {
    const manifesto = manifestoCom({ saida: { flag: '--saida' }, textos: { titulo: { flag } } });
    const rota = rotaTexto([composY({ textos: { titulo: 'Texto' } })]);
    const r = await rodar({ args: PRODUZIR, overrides: portaoCom(rota, { manifesto }) });
    bloqueadoSemCusto(r, 'flag ' + flag + ' repetida');
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// Tetos de gasto e recusas do fluxo: cada caso cobra a mensagem da PRÓPRIA guarda e o que não foi
// gasto. Só o status não basta: sem a guarda, o run às vezes para adiante por outro motivo.
// ═════════════════════════════════════════════════════════════════════════════
const F_IA = { ...FINDING_BASE, criterio: 'naturalidade_ia', resumo: 'mão com seis dedos', custoCorrecao: 'ia' };
const imagensComandadas = chamadas => labels(chamadas, 'producao:').reduce((n, c) => n + c.prompt.match(/```sh\n/g).length, 0);
// Crítica que nunca aprova, com correção que sempre muda algo. Depois de 40 críticas ela deixa de
// responder: sem nenhum teto, o caso termina em falha do teste e não em laço infinito.
function nuncaAprova(finding) {
  let vez = 0;
  const ia = finding.custoCorrecao === 'ia';
  return {
    'crit:': () => (++vez > 40 ? null : { findings: [finding] }),
    'correcao:': () => ({ resumo: 'r', copyCorrigida: null, promptIa: ia ? `foto realista ${vez}` : null, ...(ia ? {} : { acoes: [{ ...COMPOR, opcoes: { fonte: `v${vez}` } }] }) }),
  };
}

test('teto: com crítica que nunca aprova, o run para em 3 rodadas, 7 imagens e 19 chamadas de agente', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: nuncaAprova(F_IA) });
  assert.equal(resultado.status, 'escalado', textoJson(resultado).slice(0, 400));
  assert.equal(resultado.detalhe, '3 iteração(ões) sem fechar (teto 3; rodadas de IA 3/3)');
  assert.equal(labels(chamadas, 'crit:').length, 3);
  assert.equal(labels(chamadas, 'producao:').length, 3);
  assert.equal(imagensComandadas(chamadas), 7, '3 candidatos na primeira rodada e 2 em cada nova geração');
  assert.equal(chamadas.length, 19, 'portão, cinco passos em cada rodada, duas correções e o pacote');
});

test('teto: correção só de composição também para em 3 rodadas e não paga imagem nova', async () => {
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: nuncaAprova(CRIT_OVERLAY) });
  assert.equal(resultado.status, 'escalado', textoJson(resultado).slice(0, 400));
  assert.equal(resultado.detalhe, '3 iteração(ões) sem fechar (teto 3; rodadas de IA 1/3)');
  assert.equal(labels(chamadas, 'composicao:').length, 3);
  assert.equal(imagensComandadas(chamadas), 3);
  assert.equal(chamadas.length, 15);
});

test('teto de rodadas de imagem segura o gasto sozinho, mesmo com o teto de rodadas em 30', async () => {
  const fonte = FONTE.replace(/^const MAX_ITERACOES = \d+$/m, 'const MAX_ITERACOES = 30');
  assert.notEqual(fonte, FONTE);
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, fonte, overrides: nuncaAprova(F_IA) });
  assert.equal(resultado.status, 'escalado', textoJson(resultado).slice(0, 400));
  assert.equal(labels(chamadas, 'producao:').length, 3);
  assert.equal(imagensComandadas(chamadas), 7);
  assert.match(resultado.detalhe, /rodadas de IA 3\/3/);
  assert.equal(resultado.historico.at(-1).evento, 'teto de rodadas de geração de imagem atingido');
});

const recusaSemGasto = ({ resultado, chamadas }, status, motivo, nome) => {
  assert.equal(resultado.status, status, `${nome}: ${textoJson(resultado)}`);
  assert.match(textoJson(resultado.detalhe), motivo, nome);
  for (const p of ['rough:', 'producao:', 'composicao:', 'pacote:']) assert.equal(labels(chamadas, p).length, 0, `${nome}: ${p}`);
};
const rotaDiretor = (extra = {}) => ({ n: 1, nome: 'a', arquetipo: 'foto', segmento: 'segmento', textoEsperado: 'Oferta de verão', acoes: [GERAR, COMPOR], ...extra });
const comDiretor = campos => rodar({ args: ROTAS, overrides: { 'rotas:dirigir': () => ({ ...DEFAULTS['rotas:dirigir'](), rotas: [rotaDiretor()], ...campos }) } });

test('cada perfil tem o próprio teto de rotas, de candidatos e de nova geração', async () => {
  // Números escritos à mão de propósito: afrouxar um teto de gasto tem de reprovar aqui.
  for (const [perfil, rotas, candidatos, deNovo] of [['economico', 2, 2, 2], ['balanceado', 3, 3, 2], ['maximo', 3, 4, 3], [undefined, 3, 3, 2]]) {
    const propor = total => rodar({ args: { ...ROTAS, perfil }, overrides: { 'rotas:dirigir': () => ({ ...DEFAULTS['rotas:dirigir'](),
      rotas: Array.from({ length: total }, (_, i) => rotaDiretor({ n: i + 1, acoes: [{ ...GERAR, saida: `marketing/criativos/base/rough${i}.png` }, COMPOR] })) }) } });
    const noTeto = await propor(rotas);
    assert.deepEqual([noTeto.resultado.status, labels(noTeto.chamadas, 'rough:').length], ['aguardando-rota', rotas], perfil);
    assert.match(noTeto.chamadas[0].prompt, new RegExp(`proponha ${rotas} rotas`), perfil);
    recusaSemGasto(await propor(rotas + 1), 'bloqueado', new RegExp(`teto ${rotas} do perfil`), perfil);
    const { chamadas } = await rodar({ args: { ...PRODUZIR, perfil }, overrides: nuncaAprova(F_IA) });
    assert.deepEqual(labels(chamadas, 'producao:').map(c => comandosDe(c.prompt).length), [candidatos, deNovo, deNovo], perfil);
  }
});

test('recusas do estágio de rotas param antes do primeiro rascunho pago, cada uma pelo próprio motivo', async () => {
  const comEspaco = 'marketing/criativos/renders/Com Espaço/slug1.png';
  const casos = [
    ['rotas ausentes', 'bloqueado', /não propôs nenhuma rota/, { rotas: undefined }],
    ['rotas vazias', 'bloqueado', /não propôs nenhuma rota/, { rotas: [] }],
    ['sem slug', 'erro', /não devolveu slug\/artefatoPath/, { slug: undefined }],
    ['sem artefato', 'erro', /não devolveu slug\/artefatoPath/, { artefatoPath: undefined }],
    ['segmento que não é slug', 'erro', /segmento inválido/, { rotas: [rotaDiretor({ segmento: 'Com Espaço', acoes: [GERAR, { ...COMPOR, saida: comEspaco }] })] }],
    ['textos esperados diferentes', 'bloqueado', /textoEsperado divergente/, { rotas: [rotaDiretor({ acoes: [GERAR, COMPOR, { op: 'validar', textoEsperado: 'Outro texto' }] })] }],
    ...[{ arquetipo: 'texto' }, { semGeracao: true }].flatMap(sem => [
      ['sem geração com ação gerar', 'bloqueado', /rota sem geração pede imagem IA/, { rotas: [rotaDiretor({ ...sem, acoes: [GERAR, COMPOR_TEXTO] })] }],
      ['sem geração com {{BASE}}', 'bloqueado', /rota sem geração pede imagem IA/, { rotas: [rotaDiretor({ ...sem, acoes: [COMPOR] })] }],
    ]),
  ];
  for (const [nome, status, motivo, campos] of casos) recusaSemGasto(await comDiretor(campos), status, motivo, nome);
  const controle = await comDiretor({});
  assert.equal(controle.resultado.status, 'aguardando-rota', textoJson(controle.resultado));
});

const CAMPOS_Y = { saida: { flag: '--saida' }, base: { flag: '--base' }, formato: { flag: '--formato' }, textos: { titulo: { flag: '--titulo' } } };

test('recusas de ação e de manifesto param no portão, antes de gerar ou compor, cada uma pelo próprio motivo', async () => {
  const soSaida = manifestoCom({ saida: CAMPOS_Y.saida });
  const y = manifestoCom(CAMPOS_Y);
  const comValidar = extra => [composY(), { op: 'validar', ...extra }];
  const casos = [
    ['compositor repetido', 'bloqueado', /nome de compositor repetido/, [composY()], { scripts: [...y.scripts, ...y.scripts] }],
    ['campo com posição e flag', 'bloqueado', /declare uma posição ou uma flag por campo/, [composY()], manifestoCom({ saida: { flag: '--saida', posicao: 0 } })],
    ['base fora do cwd', 'erro', /compor\.base inválido/, [composY({ base: '../x.png' })]],
    ['base não declarada', 'bloqueado', /campo base não declarado/, [composY({ base: 'base.png' })], soSaida],
    ['formato vazio', 'erro', /compor\.formato deve ser texto não vazio/, [composY({ formato: '' })]],
    ['formato não declarado', 'bloqueado', /campo formato não declarado/, [composY({ formato: 'feed' })], soSaida],
    ['sobrescrever que não é booleano', 'erro', /compor\.sobrescrever deve ser boolean/, [composY({ sobrescrever: 'sim' })]],
    ...['render', 'logRender', 'baseline'].map(k => [`validar.${k} fora do cwd`, 'erro', new RegExp(`validar\\.${k} inválido`), comValidar({ [k]: '../fora' })]),
    ...['formato', 'arquetipo', 'textoEsperado'].map(k => [`validar.${k} que não é texto`, 'erro', new RegExp(`validar\\.${k} deve ser texto`), comValidar({ [k]: 7 })]),
    ['sem ação compor', 'bloqueado', /sem ação compor/, [{ op: 'validar', formato: 'feed' }]],
    ['textos esperados diferentes', 'bloqueado', /textoEsperado difere entre rota e ação validar/, comValidar({ textoEsperado: 'Outro texto' })],
  ];
  for (const [nome, status, motivo, acoes, manifesto = y] of casos) {
    recusaSemGasto(await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto(acoes), { manifesto }) }), status, motivo, nome);
  }
  const controle = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto(comValidar({ textoEsperado: 'Oferta', formato: 'feed' })), { manifesto: y }) });
  assert.equal(controle.resultado.status, 'verde', textoJson(controle.resultado));
});

test('portão que devolve ok=false, ou rota sem um campo obrigatório, para antes de gastar', async () => {
  recusaSemGasto(await rodar({ args: PRODUZIR, overrides: portaoCom(ROTA, { ok: false, motivo: 'artefato incompleto' }) }), 'bloqueado', /artefato incompleto/, 'ok=false com a rota completa');
  for (const campo of ['arquetipo', 'slug', 'segmento', 'acoes']) {
    recusaSemGasto(await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, [campo]: undefined }) }), 'erro', /não devolveu a rota completa/, `sem ${campo}`);
  }
});

test('agente que não responde encerra em erro com a retomada, sem pagar outra geração', async () => {
  const plausivel = { 'crit:': () => ({ findings: [plausivelDe('texto_correto')] }) };
  const casos = [
    ['rotas:dirigir', /diretor de arte não retornou/, 0, {}, ROTAS],
    ['portao:validar', /validador do portão não retornou/, 0],
    ['selecao:', /validador da seleção não retornou/, 1],
    ['composicao:', /mecânico da composição não retornou/, 1],
    ['preflight:', /mecânico do pre-flight não retornou/, 1],
    ['crit:', /crit não retornou/, 1],
    ['confirmar:', /confirmador do finding .* não retornou/, 1, plausivel],
    ['promessa:', /confirmador de promessa do finding .* não retornou/, 1, { ...portaoCom(ROTA_TRAVADA), 'crit:': () => ({ findings: [F_IDEIA_TRAVA] }) }],
    ['correcao:', /produtor da correção não retornou/, 1, { 'crit:': () => ({ findings: [CRIT_OVERLAY] }) }],
    ['pacote:montar', /mecânico do pacote não retornou/, 1],
  ];
  for (const [chave, motivo, rodadasPagas, extra = {}, args = PRODUZIR] of casos) {
    for (const queda of [() => null, () => { throw new Error('fixture: agente caiu'); }]) {
      const { resultado, chamadas } = await rodar({ args, overrides: { ...extra, [chave]: queda } });
      assert.equal(resultado.status, 'erro', `${chave}: ${textoJson(resultado)}`);
      assert.match(resultado.detalhe, motivo, chave);
      assert.match(resultado.acao, /resumeFromRunId/, chave);
      assert.equal(labels(chamadas, 'rough:').length, 0, chave);
      assert.equal(labels(chamadas, 'producao:').length, rodadasPagas, chave);
      if (chave !== 'pacote:montar') assert.equal(labels(chamadas, 'pacote:').length, 0, `${chave}: erro não vira pacote de aprovação`);
    }
  }
});

test('composição reprovada escala sem seguir para o pré-voo', async () => {
  const falhas = [{ comando: 'compor_x.py', resumo: 'fonte ausente' }];
  for (const comp of [{ ok: false, artefatos: [SAIDA], falhas }, { ok: true, artefatos: [], falhas }]) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { 'composicao:': () => comp } });
    assert.equal(resultado.status, 'escalado', textoJson(resultado));
    assert.deepEqual(resultado.detalhe, falhas);
    assert.match(resultado.acao, /a composição falhou/);
    assert.equal(labels(chamadas, 'preflight:').length, 0);
  }
});

test('cerca de código que só aparece no comando montado escala antes de chegar ao mecânico', async () => {
  const cerca = 'x```y';
  const compositor = await rodar({ args: PRODUZIR, overrides: portaoCom(rotaTexto([composY()]), { manifesto: manifestoCom(CAMPOS_Y, { executavel: `${cerca}.py` }) }) });
  assert.equal(compositor.resultado.status, 'escalado', textoJson(compositor.resultado));
  assert.match(textoJson(compositor.resultado.detalhe), /comando de composição contém cerca de código/);
  assert.equal(labels(compositor.chamadas, 'composicao:').length, 0);
  const validador = await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA_TEXTO, textoEsperado: cerca }) });
  assert.equal(validador.resultado.status, 'escalado', textoJson(validador.resultado));
  assert.match(textoJson(validador.resultado.detalhe), /comando do pre-flight contém cerca de código/);
  assert.equal(labels(validador.chamadas, 'preflight:').length, 0);
});

test('modelo que não respondeu fica desligado até o fim do run, e a promoção do produtor cai uma vez só', async () => {
  // Haiku derrubado num passo barato: composição, pré-voo e pacote não voltam a tentar nele.
  for (const [chave, tiering] of [['composicao:', undefined], ['portao:validar', { modelos: { portao: 'haiku' } }]]) {
    let caiu = false;
    const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, tiering }, overrides: {
      [chave]: opts => (opts.agentType === 'hermes:mecanico-de-criativo' ? ((caiu = true), null) : responder(chave, {})(opts)),
    } });
    assert.equal(caiu, true, chave);
    assert.equal(resultado.status, 'verde', textoJson(resultado));
    assert.equal(chamadas.filter(c => c.opts.agentType === 'hermes:mecanico-de-criativo').length, 1, chave);
    assert.deepEqual(resultado.fallbacks.map(f => f.de), ['haiku (mecanico)'], chave);
    assert.deepEqual(labels(chamadas, 'producao:').map(c => c.opts.model), [undefined], 'sem pedido, a produção fica no modelo do agente');
  }
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, tiering: { modelos: { correcao: 'opus', producao: 'opus' } } }, overrides: {
    ...nuncaAprova(CRIT_OVERLAY),
    'correcao:': (opts, todas) => (opts.model === 'opus' ? null : { resumo: 'r', promptIa: null, copyCorrigida: null, acoes: [{ ...COMPOR, opcoes: { fonte: `v${todas.length}` } }] }),
  } });
  assert.deepEqual(labels(chamadas, 'producao:').map(c => c.opts.model), ['opus']);
  assert.deepEqual(labels(chamadas, 'correcao:').map(c => c.opts.model), ['opus', undefined, undefined]);
  assert.deepEqual(resultado.fallbacks.map(f => f.de), ['opus (promoção)']);
  assert.match(resultado.modelos.porStep.correcao.modelo, /promoção desligada/);
});

test('esforço de julgamento abaixo do piso é recusado com registro e o passo segue no esforço alto', async () => {
  const duvida = { 'crit:': () => ({ findings: [plausivelDe('texto_correto')] }), 'confirmar:': () => ({ real: false, porque: 'relido com zoom: o texto citado está correto' }) };
  const produzir = efforts => rodar({ args: { ...PRODUZIR, tiering: { efforts } }, overrides: duvida });
  const esforco = ({ chamadas }, ...passos) => passos.map(p => labels(chamadas, p)[0].opts.effort);
  const julgam = ['selecao:', 'crit:', 'confirmar:'];
  assert.deepEqual(esforco(await produzir({}), ...julgam), ['high', 'high', 'high'], 'sem pedido nenhum, quem julga já é alto');
  const baixo = await produzir({ crit: 'low', selecao: 'medium', confirmacao: 'low', composicao: 'medium' });
  assert.deepEqual(esforco(baixo, ...julgam), ['high', 'high', 'high']);
  assert.deepEqual(esforco(baixo, 'composicao:'), ['medium'], 'passo mecânico não tem piso');
  const rotas = await rodar({ args: { ...ROTAS, tiering: { efforts: { rotas: 'low' } } } });
  assert.deepEqual(esforco(rotas, 'rotas:dirigir'), ['high']);
  const { recusados } = baixo.resultado.modelos;
  assert.deepEqual([...recusados, ...rotas.resultado.modelos.recusados].map(r => r.step).sort(), ['confirmacao', 'crit', 'rotas', 'selecao']);
  assert.ok(recusados.every(r => /abaixo do piso/.test(r.causa)));
});

// ── Compositor que não regrava o render (projeto novo, scripts próprios) ─────
const comSobrescrever = valor => ({ scripts: [{ ...MANIFESTO.scripts[0], sobrescrever: valor }] });

test('render que já existe com compositor que não regrava bloqueia no portão, antes de gerar imagem', async () => {
  const existente = manifesto => rodar({ args: { ...PRODUZIR, reproduzir: true }, overrides: portaoCom(ROTA, { renderJaExiste: true, manifesto }) });
  const recusado = await existente(comSobrescrever(undefined));
  recusaSemGasto(recusado, 'bloqueado', /já existe e o compositor compor_x não declara sobrescrever/, 'sem a flag');
  assert.ok(recusado.resultado.detalhe.includes(SAIDA));
  assert.match(recusado.resultado.acao, /declarar em scripts\/manifesto-scripts\.json, na entrada do compositor, o campo sobrescrever[^.]*ou true/, 'diz o que declarar e em qual arquivo');
  for (const manifesto of [MANIFESTO, comSobrescrever(true)]) assert.equal((await existente(manifesto)).resultado.status, 'verde');
  // Peça nova que paga imagem também para aqui: descobrir na primeira correção seria tarde, com os candidatos já pagos.
  const nova = rota => rodar({ args: PRODUZIR, overrides: portaoCom(rota, { manifesto: comSobrescrever(undefined) }) });
  const paga = await nova(ROTA);
  recusaSemGasto(paga, 'bloqueado', /a rota paga imagem[^"]*compor_x não declara sobrescrever/, 'peça nova com imagem');
  assert.doesNotMatch(paga.resultado.acao, /versionar o slug/, 'slug novo não resolve');
  assert.equal((await nova(ROTA_TEXTO)).resultado.status, 'verde', 'peça nova sem imagem paga não precisa regravar nada');
});

test('correção que pede imagem nova para antes de pagar quando o compositor não regrava', async () => {
  // O do portão regrava; a correção é que troca para um que não declara.
  const manifesto = { scripts: [MANIFESTO.scripts[0], { ...MANIFESTO.scripts[0], nome: 'compor_z', sobrescrever: undefined }] };
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(ROTA, { manifesto }), 'crit:': () => ({ findings: [F_IA] }),
    'correcao:': () => ({ resumo: 'r', acoes: [{ ...COMPOR, compositor: 'compor_z' }], promptIa: 'foto com outra luz', copyCorrigida: null }) } });
  assert.equal(resultado.status, 'escalado', textoJson(resultado).slice(0, 400));
  assert.match(textoJson(resultado.detalhe), /compor_z não declara sobrescrever/);
  assert.equal(imagensComandadas(chamadas), 3, 'só os candidatos da primeira rodada');
  assert.equal(labels(chamadas, 'pacote:').length, 1);
});

test('compositor que não regrava para já no estágio de rotas, antes do rascunho pago', async () => {
  const manifesto = comSobrescrever(undefined);
  const duas = [rotaDiretor({ arquetipo: 'texto', acoes: [COMPOR_TEXTO] }), rotaDiretor({ n: 2 })];
  const recusado = await comDiretor({ manifesto, rotas: duas });
  recusaSemGasto(recusado, 'bloqueado', /rota 2: a rota paga imagem[^"]*compor_x não declara sobrescrever/, 'rota com imagem');
  assert.match(recusado.resultado.acao, /declarar em scripts\/manifesto-scripts\.json[^.]*nenhum rough foi gerado/);
  assert.equal((await comDiretor({ manifesto, rotas: duas.slice(0, 1) })).resultado.status, 'aguardando-rota', 'rota sem imagem paga não precisa regravar nada');
  assert.equal((await comDiretor({ manifesto: comSobrescrever(true), rotas: duas })).resultado.status, 'aguardando-rota');
});

test('compositor que sempre regrava declara sobrescrever: true e roda sem flag', async () => {
  const { chamadas } = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(ROTA, { manifesto: comSobrescrever(true) }), ...nuncaAprova(CRIT_OVERLAY) } });
  const comandos = labels(chamadas, 'composicao:').map(c => comandoDe(c.prompt));
  assert.equal(comandos.length, 3);
  for (const comando of comandos) assert.doesNotMatch(comando, /sobrescrever|true/);
});

test('workspace mínimo: a saída de exemplo do validador fecha verde, e o documento cita toda flag que o harness passa', async () => {
  const doc = readFileSync(new URL('../skills/criativo-fluxo/references/workspace-minimo.md', import.meta.url), 'utf8');
  const exemplo = JSON.parse(doc.match(/```json\n([\s\S]*?)\n```/)[1]);
  const rota = { ...ROTA, baselinePath: 'antes.png' };
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(rota), 'preflight:': () => exemplo } });
  assert.equal(resultado.status, 'verde', textoJson(resultado));
  const flags = comandoDe(labels(chamadas, 'preflight:')[0].prompt).match(/--[a-z-]+/g);
  assert.deepEqual([...flags].sort(), ['--arquetipo', '--baseline', '--formato', '--log-render', '--texto-esperado']);
  for (const flag of flags) assert.ok(doc.includes(`\`${flag}\``), flag);
  assert.match(labels(chamadas, 'preflight:')[0].prompt, /Devolva SEMPRE em checks/, 'sem a ordem, o mecânico devolve só ok e falhas');
  // Quem devolvesse só ok, artefatos e falhas descobria depois de pagar que a peça não fecha.
  const { checks, ...semChecks } = exemplo;
  const antigo = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(rota), 'preflight:': () => semChecks } });
  assert.equal(antigo.resultado.status, 'escalado');
  assert.match(doc, /`texto_fiel`[^.]*precisa sair em `pass` ou\s+`warn`\. Em `skip` ou ausente/);
});

// ── Verde só com crítica de verdade ──────────────────────────────────────────
const ROTA_COMPLETA = { ...ROTA, baselinePath: 'vencedora.png', mockupPath: 'mockup.png' };
const comCritica = (campos, rota = ROTA, extra = {}) => rodar({ args: PRODUZIR, overrides: { ...portaoCom(rota), 'crit:': () => campos, ...extra } });

test('crítica vazia só fecha verde com a frase de 3 segundos e a lista de critérios pulados com motivo', async () => {
  const motivo = 'a rota não tem baseline de vencedora';
  const incompletas = [
    ['sem a frase', { comunica3s: undefined }], ['frase vazia', { comunica3s: '' }], ['frase curta', { comunica3s: 'ok' }],
    ['frase só de invisíveis', { comunica3s: '\u200b'.repeat(30) }], ['frase sem letra', { comunica3s: '.'.repeat(30) }],
    ['sem a lista', { criteriosPulados: undefined }], ['lista em texto', { criteriosPulados: 'nenhum' }],
    ['pulado sem motivo', { criteriosPulados: [{ criterio: 'fidelidade_referencia' }] }],
    ['motivo em branco', { criteriosPulados: [{ criterio: 'fidelidade_referencia', motivo: ' \u200b ' }] }],
    ['motivo que não diz nada', { criteriosPulados: [{ criterio: 'fidelidade_referencia', motivo: 'n/a' }] }],
    ['critério que nunca se pula', { criteriosPulados: [{ criterio: 'verdade_comercial', motivo }] }],
    ['critério com o insumo fornecido', { criteriosPulados: [{ criterio: 'fidelidade_referencia', motivo }] }, ROTA_COMPLETA],
  ];
  for (const [nome, campos, rota] of incompletas) {
    const { resultado, chamadas } = await comCritica(campos, rota);
    assert.equal(resultado.status, 'erro', `${nome}: ${textoJson(resultado).slice(0, 300)}`);
    assert.equal(resultado.natureza, 'resposta_invalida', nome);
    assert.equal(resultado.solicitacao, 'crit:i1', nome);
    assert.equal(labels(chamadas, 'pacote:').length, 0, `${nome}: nada recomenda aprovar`);
  }
  assert.equal((await comCritica({ criteriosPulados: [{ criterio: 'fidelidade_referencia', motivo }] })).resultado.status, 'verde');
});

test('a frase de 3 segundos e os critérios pulados, com o motivo, chegam ao pacote e ao resultado', async () => {
  const comunica3s = 'frase-marcador: a oferta de verão vale até domingo';
  const criteriosPulados = [{ criterio: 'fidelidade_referencia', motivo: 'motivo-marcador: a rota não tem vencedora' }];
  const { resultado, chamadas } = await comCritica({ comunica3s, criteriosPulados });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.comunica3s, comunica3s);
  // A rota também não tem mockup, e o crítico não disse: o código completa, para ninguém ler que tudo foi julgado.
  const completos = [...criteriosPulados, { criterio: 'fidelidade_mockup', motivo: 'insumo não fornecido' }];
  assert.deepEqual(resultado.criteriosPulados, completos);
  const pedido = labels(chamadas, 'pacote:')[0].prompt;
  const decisao = pedido.slice(pedido.indexOf('_decisao.md'), pedido.indexOf('grid.md')).replace(/\s+/g, ' ');
  assert.match(decisao, /3 segundos/);
  assert.match(decisao, /critérios pulados/);
  assert.match(pedido, /Comunica em 3 segundos: .*frase-marcador/);
  assert.match(pedido, /Critérios pulados: .*fidelidade_referencia.*motivo-marcador.*fidelidade_mockup.*insumo não fornecido/);
  // Sem verde, o pacote também mostra o que a última crítica disse.
  const escalado = await comCritica({ comunica3s, criteriosPulados, findings: [CRIT_OVERLAY] });
  assert.equal(escalado.resultado.status, 'escalado');
  assert.match(labels(escalado.chamadas, 'pacote:')[0].prompt, /Comunica em 3 segundos: .*frase-marcador/);
  // Com mais de uma rodada vale a última crítica: a primeira julgou uma arte que não existe mais.
  let vez = 0;
  const corrigida = await rodar({ args: PRODUZIR, overrides: {
    'crit:': () => (vez++ ? { comunica3s, criteriosPulados } : { findings: [CRIT_OVERLAY], comunica3s: 'frase-velha: ninguém entende a oferta' }),
    'correcao:': () => ({ resumo: 'r', acoes: ACOES_V2, promptIa: null, copyCorrigida: null }),
  } });
  assert.deepEqual([corrigida.resultado.iteracoes, corrigida.resultado.comunica3s, corrigida.resultado.criteriosPulados], [2, comunica3s, completos]);
  assert.match(labels(corrigida.chamadas, 'pacote:')[0].prompt, /Comunica em 3 segundos: .*frase-marcador/);
});

test('com defeito a corrigir, a crítica sem a frase não interrompe a correção', async () => {
  let vez = 0;
  const { resultado } = await rodar({ args: PRODUZIR, overrides: {
    'crit:': () => (vez++ === 0 ? { findings: [CRIT_OVERLAY], comunica3s: undefined } : {}),
    'correcao:': () => ({ resumo: 'r', acoes: ACOES_V2, promptIa: null, copyCorrigida: null }),
  } });
  assert.equal(resultado.status, 'verde', textoJson(resultado).slice(0, 300));
  assert.equal(resultado.iteracoes, 2);
});

test('o crítico é obrigado a dizer a frase e só pode pular o que não se aplica à peça', async () => {
  const pedido = async rota => labels((await rodar({ args: PRODUZIR, overrides: portaoCom(rota) })).chamadas, 'crit:')[0];
  const cheio = await pedido(ROTA_COMPLETA);
  assert.deepEqual([...cheio.opts.schema.required].sort(), ['comunica3s', 'criteriosPulados', 'findings']);
  assert.equal(cheio.opts.schema.properties.comunica3s.minLength, 20);
  const pulaveis = c => c.opts.schema.properties.criteriosPulados.items.properties.criterio.enum;
  assert.deepEqual(pulaveis(cheio), ['rosto_nao_coberto']);
  const vazio = await pedido({ ...ROTA_TEXTO, copy: null });
  assert.deepEqual(pulaveis(vazio), ['rosto_nao_coberto', 'fidelidade_referencia', 'fidelidade_mockup', 'naturalidade_ia', 'voz_da_marca']);
  for (const c of [cheio, vazio]) for (const criterio of pulaveis(c)) assert.match(c.prompt.slice(c.prompt.indexOf('criteriosPulados')), new RegExp(criterio));
  assert.match(cheio.prompt, /comunica3s/);
  assert.match(cheio.prompt, /os 17 critérios bloqueiam[^.]*nao-bloqueante\. A exceção é fidelidade_referencia sem baseline/);
  // Cada ordem destas sumia sem teste nenhum cair, e sem elas a crítica vazia volta a parecer completa.
  const ordens = cheio.prompt.replace(/\s+/g, ' ');
  assert.match(ordens, /contra TODOS os critérios do seu contrato \(A-Q\), nas duas lentes, acabamento e ideia/);
  assert.match(ordens, /comunica3s: SEMPRE, com ou sem finding, a frase do teste K: o que a peça comunica em 3 segundos/);
  assert.match(ordens, /Se só sai uma frase genérica, escreva-a assim mesmo e reporte tres_segundos/);
  assert.equal(cheio.opts.schema.properties.criteriosPulados.items.properties.motivo.minLength, 10, 'motivo de duas letras não explica o pulo');
  assert.deepEqual([...cheio.opts.schema.properties.criteriosPulados.items.required].sort(), ['criterio', 'motivo']);
});

test('critério sem insumo entra nos pulados, dito ou não pelo crítico, e o que foi julgado não entra', async () => {
  const semInsumo = criterio => ({ criterio, motivo: 'insumo não fornecido' });
  const pulados = async (campos, rota) => (await comCritica(campos, rota)).resultado.historico?.[0]?.criteriosPulados ?? (await comCritica(campos, rota)).resultado.criteriosPulados;
  assert.deepEqual(await pulados({}), ['fidelidade_referencia', 'fidelidade_mockup'].map(semInsumo));
  assert.deepEqual(await pulados({}, { ...ROTA, copy: null }), ['fidelidade_referencia', 'fidelidade_mockup', 'voz_da_marca'].map(semInsumo));
  assert.deepEqual(await pulados({}, ROTA_COMPLETA), [], 'com tudo fornecido, lista vazia quer dizer que tudo foi julgado');
  // Achado sem baseline é observação de quem julgou: não vira critério pulado.
  const julgado = { ...FINDING_BASE, criterio: 'fidelidade_referencia', resumo: 'genérico perto do nicho', custoCorrecao: 'overlay', severidade: 'nao-bloqueante' };
  assert.deepEqual(await pulados({ findings: [julgado] }), [semInsumo('fidelidade_mockup')]);
});

test('a decisão pede as sinalizações e os achados não bloqueantes da última rodada, e os dois vão no pedido', async () => {
  const observacao = { ...FINDING_BASE, criterio: 'fidelidade_referencia', resumo: 'observacao-marcador: genérico perto do nicho', custoCorrecao: 'overlay', severidade: 'nao-bloqueante' };
  const { resultado, chamadas } = await comCritica({ findings: [observacao, F_HEADLINE] }, ROTA_TRAVADA);
  assert.equal(resultado.status, 'verde', textoJson(resultado).slice(0, 300));
  const pedido = labels(chamadas, 'pacote:')[0].prompt;
  const decisao = pedido.slice(pedido.indexOf('_decisao.md'), pedido.indexOf('grid.md')).replace(/\s+/g, ' ');
  assert.match(decisao, /as sinalizações e os achados não bloqueantes da última rodada/, 'recomendar APROVAR sem dizer o que ficou apontado esconde a decisão');
  assert.match(pedido, /Não bloqueantes da última rodada: .*observacao-marcador/);
  assert.match(pedido, /Sinalizações[^\n]*headline-fraca-marcador/);
});

test('defeito declarado nao-bloqueante bloqueia nos 17 critérios, com registro, e a dúvida passa pela confirmação', async () => {
  for (const criterio of CRITERIOS_A_Q) {
    const f = { ...plausivelDe(criterio), severidade: 'nao-bloqueante' };
    const { resultado, chamadas } = await comCritica({ findings: [{ ...f, confianca: 'confirmado' }] }, ROTA_COMPLETA);
    assert.notEqual(resultado.status, 'verde', criterio);
    assert.equal(labels(chamadas, 'correcao:').length, 1, `${criterio}: vira retrabalho`);
    assert.equal(labels(chamadas, 'confirmar:').length, 0, `${criterio}: já estava confirmado`);
    const [iter] = resultado.historico;
    assert.deepEqual(iter.severidadeCoagida.map(c => [c.criterio, c.severidadeDeclarada]), [[criterio, 'nao-bloqueante']]);
    assert.equal(iter.naoBloqueantes.length, 0, criterio);
    const refutado = await comCritica({ findings: [f] }, ROTA_COMPLETA, { 'confirmar:': () => ({ real: false, porque: 'relido com zoom: a região citada está correta' }) });
    assert.equal(refutado.resultado.status, 'verde', criterio);
    assert.equal(labels(refutado.chamadas, 'confirmar:').length, 1, criterio);
  }
});

test('só ficam sem bloquear a fidelidade à referência sem baseline e a redação da headline travada', async () => {
  const leve = { ...FINDING_BASE, severidade: 'nao-bloqueante' };
  const semBaseline = { ...leve, criterio: 'fidelidade_referencia', resumo: 'genérico perto do padrão do nicho', custoCorrecao: 'ia' };
  const a = await comCritica({ findings: [semBaseline] });
  assert.equal(a.resultado.status, 'verde', 'sem vencedora para comparar é observação');
  assert.deepEqual(a.resultado.findingsNaoBloqueantes, [semBaseline]);
  // Sem a vencedora não há com o que comparar: nem declarado bloqueante o achado paga imagem nova, e a troca fica registrada.
  const bloqueante = { ...semBaseline, severidade: 'bloqueante' };
  const { resultado, chamadas } = await comCritica({ findings: [bloqueante] });
  assert.equal(resultado.status, 'verde');
  assert.equal(labels(chamadas, 'producao:').length, 1);
  assert.deepEqual(resultado.findingsNaoBloqueantes.map(f => [f.criterio, f.severidade, f.severidadeDeclarada]), [['fidelidade_referencia', 'nao-bloqueante', 'bloqueante']]);
  assert.match(labels(chamadas, 'pacote:')[0].prompt, /"severidadeCoagida":\[\{"criterio":"fidelidade_referencia"/);
  assert.notEqual((await comCritica({ findings: [bloqueante] }, ROTA_COMPLETA)).resultado.status, 'verde', 'com o insumo bloqueia');
  for (const [criterio, custoCorrecao] of [['voz_da_marca', 'overlay'], ['tres_segundos', 'ia'], ['texto_correto', 'copy']]) {
    const f = { ...leve, criterio, custoCorrecao, resumo: 'r', alvo: 'headline' };
    const travada = await comCritica({ findings: [f] }, ROTA_TRAVADA);
    assert.equal(travada.resultado.status, 'verde', `${criterio}: a trava protege a redação`);
    assert.deepEqual(travada.resultado.findingsNaoBloqueantes, [f]);
    const solta = await comCritica({ findings: [f] }, { ...ROTA_TRAVADA, headlineTravada: false });
    assert.notEqual(solta.resultado.status, 'verde', `${criterio}: sem a trava bloqueia`);
  }
  // Defeito de render na headline travada não é redação.
  const render = { ...leve, criterio: 'texto_correto', custoCorrecao: 'overlay', resumo: 'headline cortada', alvo: 'headline' };
  assert.notEqual((await comCritica({ findings: [render] }, ROTA_TRAVADA)).resultado.status, 'verde');
});

test('produto errado sem mockup encerra com o pacote, sem recomendar aprovar nem pagar imagem nova', async () => {
  const f = { ...FINDING_BASE, criterio: 'fidelidade_mockup', resumo: 'o produto da foto não é o do catálogo' };
  const recomenda = chamadas => labels(chamadas, 'pacote:')[0].prompt.match(/recomendação ([A-ZÃÇÕ ]+)/)[1].trim();
  const severidades = ['bloqueante', 'nao-bloqueante'];
  for (const severidade of severidades) for (const custoCorrecao of ['ia', 'overlay', 'copy']) for (const confianca of ['confirmado', 'plausivel']) {
    const { resultado, chamadas } = await comCritica({ findings: [{ ...f, custoCorrecao, confianca, severidade }] });
    const caso = `${severidade}/${custoCorrecao}/${confianca}`;
    assert.deepEqual([resultado.status, resultado.fase, imagensComandadas(chamadas), labels(chamadas, 'correcao:').length], ['escalado', 'Crit', 3, 0], `${caso}: ${textoJson(resultado).slice(0, 300)}`);
    assert.equal(labels(chamadas, 'confirmar:').length, confianca === 'plausivel' ? 1 : 0, `${caso}: a dúvida passa pela confirmação`);
    assert.match(textoJson(resultado.detalhe), /o produto da foto não é o do catálogo/, caso);
    assert.match(resultado.acao, /mockup/, caso);
    assert.equal(recomenda(chamadas), 'DECISÃO HUMANA', caso);
  }
  // A dúvida que a confirmação refuta não para o run, e com mockup o defeito segue para a correção.
  for (const severidade of severidades) {
    const refutado = await comCritica({ findings: [{ ...f, custoCorrecao: 'ia', confianca: 'plausivel', severidade }] }, ROTA, { 'confirmar:': () => ({ real: false, porque: 'relido com zoom: é o mesmo produto do catálogo' }) });
    assert.equal(refutado.resultado.status, 'verde', `${severidade}: ${textoJson(refutado.resultado).slice(0, 300)}`);
  }
  const comMockup = await comCritica({ findings: [{ ...f, custoCorrecao: 'ia' }] }, ROTA_COMPLETA);
  assert.ok(labels(comMockup.chamadas, 'correcao:').length > 0);
  // O pedido diz ao crítico o que é achado sem mockup, e que a severidade dele não decide.
  const pedido = async rota => labels((await rodar({ args: PRODUZIR, overrides: portaoCom(rota) })).chamadas, 'crit:')[0].prompt.replace(/\s+/g, ' ');
  assert.match(await pedido(ROTA), /Sem mockup, fidelidade_mockup só acusa produto que não é o do brief ou do catálogo, e também bloqueia/);
  assert.doesNotMatch(await pedido(ROTA), /severidade declarada/);
  assert.doesNotMatch(await pedido(ROTA_COMPLETA), /Sem mockup, fidelidade_mockup/);
});

test('sem textoEsperado o pacote diz que ninguém conferiu o texto da arte, e mostra a opção em texto que a correção trocou', async () => {
  const manifesto = structuredClone(MANIFESTO);
  Object.assign(manifesto.scripts[0].campos.opcoes, { chamada: { flag: '--chamada' }, cta: { flag: '--cta' }, selo: { flag: '--selo' } });
  const compor = { ...COMPOR, textos: {}, opcoes: { chamada: 'Oferta de verão', cta: 'Compre já', selo: true, peso: 700 } };
  const trocada = { ...compor, opcoes: { ...compor.opcoes, cta: 'Grátis hoje', selo: false, peso: 800 } };
  const corrigir = textoEsperado => { let vez = 0; return rodar({ args: PRODUZIR, overrides: { ...portaoCom({ ...ROTA, textoEsperado, acoes: [compor] }, { manifesto }),
    'crit:': () => ({ findings: vez++ ? [] : [CRIT_OVERLAY] }), 'correcao:': () => ({ resumo: 'r', acoes: [trocada], promptIa: null, copyCorrigida: null }) } }); };
  const { resultado, chamadas } = await corrigir(undefined);
  assert.equal(resultado.status, 'verde', textoJson(resultado).slice(0, 300));
  const [aviso, ...trocas] = resultado.sinalizacoes;
  assert.match(aviso?.motivo || '', /^texto da arte não conferido/);
  assert.deepEqual(trocas.map(s => [s.tipo, s.campo, s.de, s.para]), [['textoDaArte', 'compor.opcoes.cta', 'Compre já', 'Grátis hoje']], 'número e liga-desliga não são texto');
  assert.match(labels(chamadas, 'pacote:')[0].prompt, /Sinalizações[^\n]*texto da arte não conferido[^\n]*compor\.opcoes\.cta/);
  // Escalado também avisa. Com textoEsperado, na rota ou na ação validar, quem confere é o pré-voo.
  const escalado = await rodar({ args: PRODUZIR, overrides: { ...portaoCom({ ...ROTA, textoEsperado: undefined, acoes: [compor] }, { manifesto }), 'crit:': () => ({ findings: [CRIT_OVERLAY] }) } });
  assert.deepEqual([escalado.resultado.status, escalado.resultado.sinalizacoes.length, escalado.resultado.parcial.sinalizacoes.length], ['escalado', 1, 1]);
  assert.deepEqual((await corrigir('Oferta de verão')).resultado.sinalizacoes, []);
  const naValidar = await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, textoEsperado: undefined, acoes: [compor, { op: 'validar', textoEsperado: 'Oferta de verão' }] }, { manifesto }) });
  assert.deepEqual([naValidar.resultado.status, naValidar.resultado.sinalizacoes], ['verde', []]);
});

test('recusa por texto não conferido diz o que o validador precisa fazer e manda provar antes de pagar', async () => {
  const semLog = structuredClone(MANIFESTO); delete semLog.scripts[0].logRender;
  const semTexto = { textoEsperado: undefined };
  const recusas = [
    ['produzir sem textoEsperado', /textoEsperado/, await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, ...semTexto }) })],
    ['produzir sem logRender', /logRender/, await rodar({ args: PRODUZIR, overrides: portaoCom(ROTA, { manifesto: semLog }) })],
    ['rotas sem textoEsperado', /textoEsperado/, await comDiretor({ rotas: [rotaDiretor(semTexto)] })],
    ['rotas sem logRender', /logRender/, await comDiretor({ manifesto: semLog })],
  ];
  for (const [nome, motivo, r] of recusas) {
    recusaSemGasto(r, 'bloqueado', motivo, nome);
    assert.match(r.resultado.acao, /validador do workspace precisa aceitar --log-render e imprimir checks com texto_fiel[^.]*PNG de exemplo antes de pagar/, nome);
  }
  // Quem chega ao pré-voo sem isso já pagou: a saída barata vem primeiro, e a que paga de novo diz que paga.
  const semCheck = rota => rodar({ args: PRODUZIR, overrides: { ...portaoCom(rota), 'preflight:': () => ({ ...PF_OK, checks: [{ nome: 'dimensao', status: 'pass' }] }) } });
  const { resultado } = await semCheck(ROTA);
  assert.equal(resultado.status, 'escalado', textoJson(resultado).slice(0, 300));
  const [conferir, repetir] = [/^conferir o texto do render que já existe/, /args\.reproduzir: true[^.]*paga outra rodada/].map(x => resultado.acao.search(x));
  assert.ok(conferir === 0 && repetir > 0, resultado.acao);
  assert.match(resultado.acao, /hermes:validar-criativo/);
  assert.doesNotMatch((await semCheck(ROTA_TEXTO)).resultado.acao, /paga outra rodada/, 'arte sem imagem gerada não paga nada de novo');
});

test('arte com texto e sem textoEsperado é recusada nos dois estágios, antes de gastar', async () => {
  const semTexto = { ...ROTA, textoEsperado: undefined };
  const motivo = /textoEsperado/;
  recusaSemGasto(await rodar({ args: PRODUZIR, overrides: portaoCom(semTexto) }), 'bloqueado', motivo, 'produzir');
  recusaSemGasto(await comDiretor({ rotas: [rotaDiretor({ textoEsperado: undefined })] }), 'bloqueado', motivo, 'rotas com imagem');
  recusaSemGasto(await comDiretor({ rotas: [rotaDiretor({ textoEsperado: undefined, arquetipo: 'texto', acoes: [COMPOR_TEXTO] })] }), 'bloqueado', motivo, 'rota de texto');
  // O texto esperado também pode vir na ação validar, e arte sem texto não precisa dele.
  const naValidar = await rodar({ args: PRODUZIR, overrides: portaoCom({ ...semTexto, acoes: [COMPOR, { op: 'validar', textoEsperado: 'Oferta de verão' }] }) });
  assert.equal(naValidar.resultado.status, 'verde', textoJson(naValidar.resultado).slice(0, 300));
  for (const textos of [undefined, {}, { titulo: ' ' }]) {
    const semArte = await rodar({ args: PRODUZIR, overrides: portaoCom({ ...semTexto, acoes: [{ ...COMPOR, textos }] }) });
    assert.equal(semArte.resultado.status, 'verde', textoJson(semArte.resultado).slice(0, 300));
  }
});

test('correção não põe texto sem conferência numa arte que não tinha texto', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom({ ...ROTA, textoEsperado: undefined, acoes: [{ ...COMPOR, textos: {} }] }),
    'crit:': () => ({ findings: vez++ ? [] : [CRIT_OVERLAY] }),
    'correcao:': () => ({ resumo: 'r', acoes: [COMPOR], promptIa: null, copyCorrigida: null }),
  } });
  assert.equal(resultado.status, 'escalado', textoJson(resultado).slice(0, 300));
  assert.match(textoJson(resultado.detalhe), /textoEsperado/);
  assert.equal(labels(chamadas, 'composicao:').length, 1);
});

// ── O que foi pago não se perde ──────────────────────────────────────────────
const comandosDe = prompt => [...prompt.matchAll(/```sh\n([\s\S]*?)\n```/g)].map(m => m[1]);
const candidato = (k, iteracao) => ({ iteracao, path: `marketing/criativos/base/slug1__rota1__cand${k}_iter${iteracao}.png` });

test('geração que diz que falhou, ou que não devolve o combinado, para com o registro do que houve', async () => {
  const completos = [1, 2, 3].map(k => candidato(k, 1).path);
  const falhas = [{ comando: 'gerar 2', resumo: 'sem crédito' }];
  const casos = [
    ['ok=false com os arquivos no lugar', 'erro', 'produção incompleta', { ok: false, candidatos: completos }],
    ['falha declarada com ok=true', 'erro', 'produção incompleta', { ok: true, candidatos: completos, falhas }],
    ['candidato a mais', 'escalado', 'teto de candidatos excedido', { ok: true, candidatos: [...completos, candidato(4, 1).path] }],
    ['arquivo fora do workspace', 'escalado', 'candidato com path inválido', { ok: true, candidatos: [...completos.slice(1), '../fora.png'] }],
    ['arquivo que ninguém pediu', 'erro', 'candidatos divergentes dos comandos', { ok: true, candidatos: [...completos.slice(1), 'outra.png'] }],
  ];
  for (const [nome, status, evento, resposta] of casos) {
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { 'producao:': () => ({ falhas: [], ...resposta }) } });
    assert.equal(resultado.status, status, `${nome}: ${textoJson(resultado).slice(0, 300)}`);
    assert.equal(resultado.requerReconciliacao, true, nome);
    assert.equal(labels(chamadas, 'producao:').length, 1, nome);
    assert.equal(labels(chamadas, 'selecao:').length + labels(chamadas, 'composicao:').length, 0, nome);
    const { historico, rodadasIa, rotasPath } = resultado.parcial;
    assert.deepEqual([rodadasIa, rotasPath, historico.at(-1)?.evento, historico.at(-1)?.candidatos], [1, 'rotas.md', evento, resposta.candidatos], nome);
    if (evento !== 'produção incompleta') assert.deepEqual(resultado.parcial.candidatos.map(c => c.path), resposta.candidatos, `${nome}: quem retoma procura o que foi pago em candidatos`);
  }
  for (const resposta of [{ ok: false }, { falhas }]) {
    const { resultado } = await rodar({ args: ROTAS, overrides: { 'rough:': (opts, _, prompt) => ({ ...DEFAULTS['rough:'](opts, _, prompt), ...resposta }) } });
    assert.deepEqual([resultado.status, resultado.fase, resultado.requerReconciliacao], ['erro', 'Roughs', true], textoJson(resposta));
    assert.deepEqual([resultado.parcial.rotasPath, resultado.parcial.geracoes.length], ['rotas.md', 2], textoJson(resposta));
  }
});

test('correção só de composição não paga imagem, e a nova geração leva o prompt corrigido com os ajustes aprovados', async () => {
  let vez = 0;
  const outraCena = { ...GERAR, prompt: 'cena da correção', tamanho: '4096x4096', provedor: 'caro' };
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom({ ...ROTA, acoes: [GERAR, COMPOR] }),
    'crit:': () => ({ findings: [[CRIT_OVERLAY], [F_IA], []][vez++] }),
    'correcao:': ({ label }) => ({ resumo: 'r', acoes: [outraCena, { ...COMPOR, opcoes: { fonte: label } }], copyCorrigida: null, promptIa: label === 'correcao:i1' ? 'cena que ninguém pediu' : null }),
  } });
  assert.equal(resultado.status, 'verde', textoJson(resultado).slice(0, 300));
  const geradas = labels(chamadas, 'producao:');
  assert.deepEqual(geradas.map(c => c.label), ['producao:i1', 'producao:i3'], 'defeito de composição não vira imagem paga');
  // O prompt novo veio só na ação gerar, que o pedido manda devolver inteira. Repetir o reprovado seria pagar pela mesma imagem.
  const [antes, depois] = geradas.map(c => [...new Set(comandosDe(c.prompt).map(x => x.replace(/__cand\d_iter\d/, '')))]);
  assert.deepEqual(depois, antes.map(x => x.replace('foto realista', 'cena da correção')), 'prompt novo, tamanho e provedor aprovados');
  const historico = JSON.parse(labels(chamadas, 'pacote:')[0].prompt.match(/Histórico das iterações \(JSON\): (.+)/)[1]);
  assert.deepEqual(historico.map(h => (h.correcao?.avisos || []).length), [0, 1, 0]);
  assert.match(historico[1].correcao.avisos[0], /sem efeito[^:]*: gerar\.tamanho \([^)]*4096x4096[^)]*\), gerar\.provedor \([^)]*caro[^)]*\)\./, 'o ajuste que não valeu é dito');
});

test('na correção de imagem, promptIa vale mais que o prompt da ação gerar, e a divergência é dita', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
    ...portaoCom({ ...ROTA, acoes: [GERAR, COMPOR] }), 'crit:': () => ({ findings: [[F_IA], []][vez++] }),
    'correcao:': () => ({ resumo: 'r', acoes: [{ ...GERAR, prompt: 'cena da ação' }, COMPOR], promptIa: 'cena do campo', copyCorrigida: null }),
  } });
  assert.equal(resultado.status, 'verde', textoJson(resultado).slice(0, 300));
  const [, segunda] = labels(chamadas, 'producao:');
  assert.ok(comandosDe(segunda.prompt).every(c => c.includes('cena do campo')), segunda.prompt);
  assert.match(labels(chamadas, 'pacote:')[0].prompt, /sem efeito[^:]*: gerar\.prompt \([^)]*cena da ação/);
});

test('correção recusada sem prompt novo encerra com o motivo, em vez de pagar pelo prompt reprovado', async () => {
  const nova = { ...GERAR, prompt: 'cena nova' };
  const corrigir = (acoes, promptIa) => { let vez = 0; return rodar({ args: PRODUZIR, overrides: { ...portaoCom({ ...ROTA, acoes: [GERAR, COMPOR] }),
    'crit:': () => ({ findings: vez++ ? [] : [F_IA] }), 'correcao:': () => ({ resumo: 'refazer a mão', acoes, promptIa, copyCorrigida: null }) } }); };
  const promptsPagos = chamadas => labels(chamadas, 'producao:').map(c => new Set(comandosDe(c.prompt).map(x => x.match(/gerar_imagem\.py ('[^']*'|\S+)/)[1])));
  const foraDoManifesto = [nova, { ...COMPOR, opcoes: { inexistente: 'x' } }];
  const recusadas = [['opção fora do manifesto', foraDoManifesto, /inexistente/], ['sem ação compor', [nova], /sem ação compor/],
    ['sem {{BASE}}', [nova, { ...COMPOR, base: 'outra.png' }], /sem base \{\{BASE\}\}/], ['outra saída', [nova, { ...COMPOR, saida: SAIDA.replace('slug1', 'slug2') }], /a saída da ação compor não muda/]];
  for (const [nome, acoes, motivo] of recusadas) for (const promptIa of [null, undefined, ' \n ']) {
    const { resultado, chamadas } = await corrigir(acoes, promptIa);
    assert.deepEqual([resultado.status, imagensComandadas(chamadas)], ['escalado', 3], `${nome}/${textoJson(promptIa)}: ${textoJson(resultado).slice(0, 300)}`);
    assert.match(textoJson(resultado.detalhe), motivo, nome);
    assert.match(textoJson(resultado.detalhe), /refazer a mão/, nome);
    assert.match(resultado.acao, /nenhuma imagem nova foi gerada/, nome);
    assert.match(labels(chamadas, 'pacote:')[0].prompt.match(/Histórico das iterações \(JSON\): (.+)/)[1], motivo, `${nome}: o pacote guarda o motivo`);
  }
  // Com o prompt novo em promptIa a rodada tem o que pagar: vale a composição aprovada, e a recusa fica no histórico.
  const segue = await corrigir(foraDoManifesto, 'cena nova');
  assert.deepEqual([segue.resultado.status, promptsPagos(segue.chamadas)], ['verde', [new Set(["'foto realista'"]), new Set(["'cena nova'"])]], textoJson(segue.resultado).slice(0, 300));
  assert.doesNotMatch(labels(segue.chamadas, 'composicao:')[1].prompt, /inexistente/);
  // Sem ações, prompt em branco é prompt ausente: re-gera com o atual, porque a falha é da imagem.
  const emBranco = await corrigir(null, ' \n ');
  assert.deepEqual([emBranco.resultado.status, promptsPagos(emBranco.chamadas)], ['verde', [new Set(["'foto realista'"]), new Set(["'foto realista'"])]]);
});

test('defeito sem conserto neste run encerra antes de pagar outra rodada de imagem', async () => {
  const F_CORPO = { ...FINDING_BASE, criterio: 'voz_da_marca', resumo: 'corpo fora da voz', custoCorrecao: 'copy', alvo: 'corpo' };
  const produzir = (findings, campos = {}, args = {}) => rodar({ args: { ...PRODUZIR, ...args }, overrides: { ...portaoCom({ ...ROTA, acoes: [GERAR, COMPOR], copy: 'Headline: headline\nCorpo: corpo ruim', ...campos }),
    'crit:': () => ({ findings }), 'correcao:': () => ({ resumo: 'outra luz e outro corpo', acoes: [GERAR, COMPOR], promptIa: 'cena nova', copyCorrigida: 'Headline: headline\nCorpo: outro corpo' }) } });
  for (const [nome, ...trava] of [['trava na rota', { headlineTravada: true }], ['trava nos args', {}, { headlineTravada: true }]]) {
    const { resultado, chamadas } = await produzir([F_IA, F_CORPO], ...trava);
    assert.deepEqual([resultado.status, imagensComandadas(chamadas), labels(chamadas, 'pacote:').length], ['escalado', 3, 1], `${nome}: ${textoJson(resultado).slice(0, 300)}`);
    assert.match(textoJson(resultado.detalhe), /corpo fora da voz[^}]*headline travada/, nome);
    assert.doesNotMatch(resultado.detalhe.motivo, /mão com seis dedos/, 'só o que não tem conserto');
    assert.match(resultado.acao, /nenhuma imagem nova foi gerada/, nome);
    // Só com o defeito da foto, a trava não muda nada: segue até o teto.
    assert.equal(imagensComandadas((await produzir([F_IA], ...trava)).chamadas), 7, nome);
  }
  assert.equal(imagensComandadas((await produzir([F_IA, F_CORPO])).chamadas), 7, 'sem a trava, o corpo tem conserto');
  // A frase de args.headline também não muda no run: a correção dela é sempre descartada. O resto da copy, sim.
  const frase = 'Verão pela metade';
  const comFrase = findings => produzir(findings, { textoEsperado: frase, acoes: [GERAR, { ...COMPOR, textos: { titulo: frase } }] }, { headline: frase });
  const F_FRASE = { ...FINDING_BASE, criterio: 'headline_tem_ideia', resumo: 'frase sem ideia', custoCorrecao: 'copy', alvo: 'headline' };
  const presa = await comFrase([F_IA, F_FRASE]);
  assert.deepEqual([presa.resultado.status, imagensComandadas(presa.chamadas)], ['escalado', 3], textoJson(presa.resultado).slice(0, 300));
  assert.match(presa.resultado.detalhe.motivo, /frase sem ideia[^}]*args\.headline/);
  assert.equal(imagensComandadas((await comFrase([F_IA, F_CORPO])).chamadas), 7);
});

test('imagens já pagas da mesma rota param a nova chamada antes de gastar, com os caminhos', async () => {
  const disco = new Set();
  const produzir = (n, { overrides = {}, args = {}, portao = {}, rota = {} } = {}) => rodar({ args: { ...PRODUZIR, ...args }, overrides: {
    ...portaoCom({ ...ROTA, n, ...rota }, { candidatosNoDisco: [...disco].filter(p => p.includes(`__rota${n}__cand`)), ...portao }),
    'producao:': (opts, _, prompt) => { const r = DEFAULTS['producao:'](opts, _, prompt); for (const p of r.candidatos) disco.add(p); return r; }, ...overrides } });
  assert.equal((await produzir(1, { overrides: { 'selecao:': () => null } })).resultado.status, 'erro');
  const pagas = [1, 2, 3].map(k => candidato(k, 1).path);
  assert.deepEqual([...disco], pagas);

  const denovo = await produzir(1);
  recusaSemGasto(denovo, 'bloqueado', /já tem imagem paga/, 'mesma rota');
  for (const p of pagas) assert.ok(denovo.resultado.detalhe.includes(p), `${p}: a pessoa precisa saber o que já existe`);
  assert.match(denovo.resultado.acao, /args\.reproduzir: true[^.]*paga[^.]*grava por cima/);
  // Os dois caminhos que a mensagem oferece funcionam: usar uma das pagas sem gerar, ou pagar de novo com o ok.
  assert.match(denovo.resultado.acao, /compor\.base[^.]*semGeracao: true/);
  const usando = await produzir(1, { rota: { semGeracao: true, acoes: [{ ...COMPOR, base: pagas[1] }] } });
  assert.deepEqual([usando.resultado.status, labels(usando.chamadas, 'producao:').length], ['verde', 0], textoJson(usando.resultado).slice(0, 300));
  assert.match(comandoDe(labels(usando.chamadas, 'composicao:')[0].prompt), /--base marketing\/criativos\/base\/slug1__rota1__cand2_iter1\.png/);
  for (const ok of [{ args: { reproduzir: true } }, { portao: { reproduzir: true } }]) assert.equal((await produzir(1, ok)).resultado.status, 'verde', textoJson(ok));

  // Outra rota não esbarra nas imagens da primeira. Voltar à primeira para no render, que diz também o que já foi pago.
  assert.equal((await produzir(2)).resultado.status, 'verde');
  const volta = await produzir(1, { portao: { renderJaExiste: true } });
  recusaSemGasto(volta, 'bloqueado', /o render final do slug já existe/, 'voltar à rota 1');
  for (const p of pagas) assert.ok(volta.resultado.detalhe.includes(p), p);
  assert.match(volta.resultado.acao, /compor\.base[^.]*semGeracao: true/, 'liberar reproduzir não pode ser a única saída de quem já pagou');
  // Aproveitar a imagem paga e regravar o render não paga nada, e a recusa não diz o contrário.
  const reuso = { semGeracao: true, acoes: [{ ...COMPOR, base: pagas[1] }] };
  assert.doesNotMatch((await produzir(1, { rota: reuso, portao: { renderJaExiste: true } })).resultado.detalhe, /paga de novo/);
  const refeito = await produzir(1, { rota: reuso, portao: { renderJaExiste: true }, args: { reproduzir: true } });
  assert.deepEqual([refeito.resultado.status, imagensComandadas(refeito.chamadas)], ['verde', 0], textoJson(refeito.resultado).slice(0, 300));

  // Sem a lista não dá para saber se a chamada paga de novo. Rota sem imagem gerada não precisa dela.
  const semLista = rota => rodar({ args: PRODUZIR, overrides: portaoCom(rota, { candidatosNoDisco: undefined }) });
  recusaSemGasto(await semLista(ROTA), 'erro', /imagens desta rota já estão no disco/, 'sem a lista');
  recusaSemGasto(await rodar({ args: PRODUZIR, overrides: portaoCom(ROTA, { candidatosNoDisco: [''] }) }), 'bloqueado', /já tem imagem paga/, 'lista que diz que há arquivo e não diz qual');
  assert.equal((await semLista(ROTA_TEXTO)).resultado.status, 'verde');
  const { prompt, opts } = labels(denovo.chamadas, 'portao:')[0];
  assert.ok(opts.schema.required.includes('candidatosNoDisco'));
  assert.match(prompt, /candidatosNoDisco: [^.]*marketing\/criativos\/base\/<slug>__rota<n>__cand\*/);
});

test('imagem paga com o nome da versão anterior também para a chamada, e a recusa diz que pode ser de outra rota', async () => {
  const base = 'marketing/criativos/base/', antiga = `${base}slug1__cand1_iter1.png`, atual = candidato(1, 1).path;
  const vizinhas = [`${base}slug1__rota2__cand1_iter1.png`, `${base}slug10__cand1_iter1.png`];
  // O leitor simulado acha no disco só o que o pedido manda procurar.
  const produzir = (disco, portao = {}) => rodar({ args: PRODUZIR, overrides: { 'portao:validar': (opts, _, prompt) => {
    const padroes = prompt.match(/- candidatosNoDisco: ([^]*?)\n  - /)[1].match(/\S*<slug>\S*\*/g)
      .map(p => new RegExp(`^${p.replace('<slug>', 'slug1').replace('<n>', '1').replace('*', '.*')}$`));
    return { ...DEFAULTS['portao:validar'](), candidatosNoDisco: disco.filter(p => padroes.some(r => r.test(p))), ...portao };
  } } });
  for (const [onde, portao] of [['imagem paga', {}], ['render existente', { renderJaExiste: true }]]) {
    const soAntiga = await produzir([...vizinhas, antiga], portao);
    recusaSemGasto(soAntiga, 'bloqueado', /versão anterior[^:]*: marketing\/criativos\/base\/slug1__cand1_iter1\.png\. Pode ser de outra rota/, onde);
    assert.doesNotMatch(textoJson(soAntiga.resultado), /rota 1 já tem|esta rota já tem|grava por cima/, `${onde}: a rodada nova usa outro nome, e o antigo não prova de que rota é`);
    assert.match(soAntiga.resultado.acao, /compor\.base[^.]*semGeracao: true/, `${onde}: dá para aproveitar a antiga sem pagar`);
    const asDuas = (await produzir([...vizinhas, atual, antiga], portao)).resultado.detalhe;
    assert.match(asDuas, /rota (1 )?já tem[^:]*: marketing\/criativos\/base\/slug1__rota1__cand1_iter1\.png\. De versão anterior[^:]*: marketing\/criativos\/base\/slug1__cand1_iter1\.png\./, onde);
    const soAtual = await produzir([...vizinhas, atual], portao);
    recusaSemGasto(soAtual, 'bloqueado', /slug1__rota1__cand1_iter1\.png/, onde);
    assert.doesNotMatch(textoJson(soAtual.resultado), /versão anterior|outra rota/, onde);
  }
  assert.equal((await produzir(vizinhas)).resultado.status, 'verde', 'imagem de outra rota ou de outro criativo não para ninguém');
});

test('correção que troca outro texto da arte chega a quem aprova, com o antes e o depois', async () => {
  const condicao = 'Frete grátis acima de R$ 99';
  const compor = { ...COMPOR, textos: { ...COMPOR.textos, t0: condicao } };
  for (const [t0, esperado] of [['Frete grátis', [['compor.textos.t0', condicao, 'Frete grátis']]], [undefined, [['compor.textos.t0', condicao, null]]], [condicao, []]]) {
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: {
      ...portaoCom({ ...ROTA, acoes: [compor] }), 'crit:': () => ({ findings: [[CRIT_OVERLAY], []][vez++] }),
      'correcao:': () => ({ resumo: 'r', acoes: [{ ...compor, textos: { ...COMPOR.textos, ...(t0 ? { t0 } : {}) }, opcoes: { fonte: 'maior' } }], promptIa: null, copyCorrigida: null }),
    } });
    assert.equal(resultado.status, 'verde', textoJson(resultado).slice(0, 300));
    assert.deepEqual(resultado.sinalizacoes.map(s => [s.campo, s.de, s.para]), esperado, 'o pré-voo só confere o que está em textoEsperado');
    if (esperado.length) assert.match(labels(chamadas, 'pacote:')[0].prompt, /Sinalizações[^\n]*compor\.textos\.t0/);
  }
});

test('correção que troca a headline pedida pela pessoa é recusada', async () => {
  const headline = 'Oferta de verão';
  const { resultado, chamadas } = await rodar({ args: { ...PRODUZIR, headline }, overrides: {
    ...portaoCom({ ...ROTA, textoEsperado: headline }), 'crit:': () => ({ findings: [CRIT_OVERLAY] }),
    'correcao:': () => ({ resumo: 'r', acoes: [{ ...COMPOR, textos: { titulo: 'Outra frase' } }], promptIa: null, copyCorrigida: null }),
  } });
  assert.equal(resultado.status, 'escalado', textoJson(resultado).slice(0, 300));
  assert.match(textoJson(resultado.detalhe.avisos), /headline diferente da aprovada/);
  assert.equal(labels(chamadas, 'composicao:').length, 1);
});

test('pacote que não grava no meio do run é avisado, e o histórico volta no relatório', async () => {
  const semSaida = pacote => rodar({ args: PRODUZIR, overrides: { 'crit:': () => ({ findings: [CRIT_OVERLAY] }), ...pacote } });
  for (const queda of [() => null, () => ({ ok: false, pacotePath: '', gravados: [], falhas: [] })]) {
    const { resultado } = await semSaida({ 'pacote:montar': queda });
    assert.deepEqual([resultado.status, resultado.pacote, resultado.historico.length], ['escalado', null, 1]);
    assert.match(resultado.avisoPacote, /pacote não gravado[^.]*historico/);
  }
  assert.equal((await semSaida({})).resultado.avisoPacote, undefined);
});

test('prompt da rota diferente do prompt da ação gerar é recusado nos dois estágios, antes de gastar', async () => {
  const motivo = /promptIa.*gerar\.prompt/;
  recusaSemGasto(await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, acoes: [{ ...GERAR, prompt: 'cena num sofá' }, COMPOR] }) }), 'bloqueado', motivo, 'produzir');
  recusaSemGasto(await comDiretor({ rotas: [rotaDiretor({ promptIa: 'cena na praia' })] }), 'bloqueado', motivo, 'rotas');
  // Quebra de linha e espaço não são outra cena, e a rota pode trazer só um dos dois campos.
  const duasLinhas = { ...GERAR, prompt: 'foto\n  realista\n' };
  assert.equal((await comDiretor({ rotas: [rotaDiretor({ promptIa: 'foto realista', acoes: [duasLinhas, COMPOR] })] })).resultado.status, 'aguardando-rota');
  for (const rota of [{ ...ROTA, acoes: [duasLinhas, COMPOR] }, { ...ROTA, promptIa: null, acoes: [GERAR, COMPOR] }, ROTA]) {
    const { resultado } = await rodar({ args: PRODUZIR, overrides: portaoCom(rota) });
    assert.equal(resultado.status, 'verde', textoJson(resultado).slice(0, 300));
  }
});

test('o rough usa os ajustes baratos de gerar.rough, e as imagens finais usam os da versão final', async () => {
  const final = { tamanho: '1536x1024', provedor: 'caro' };
  const barato = { tamanho: '512x512', provedor: 'barato' };
  const comandos = async gerar => {
    const a = await comDiretor({ rotas: [rotaDiretor({ acoes: [gerar, COMPOR] })] });
    assert.equal(a.resultado.status, 'aguardando-rota', textoJson(a.resultado).slice(0, 300));
    const b = await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, acoes: [gerar, COMPOR] }) });
    const finais = comandosDe(labels(b.chamadas, 'producao:')[0].prompt);
    assert.equal(finais.length, 3);
    const ajustes = c => (c.match(/--(?:tamanho|provedor) \S+/g) || []).join(' ');
    assert.equal(new Set(finais.map(ajustes)).size, 1);
    return [ajustes(comandosDe(labels(a.chamadas, 'rough:')[0].prompt)[0]), ajustes(finais[0])];
  };
  const [FINAL, BARATO] = [final, barato].map(x => `--tamanho ${x.tamanho} --provedor ${x.provedor}`);
  assert.deepEqual(await comandos({ ...GERAR, ...final, rough: barato }), [BARATO, FINAL]);
  assert.deepEqual(await comandos({ ...GERAR, rough: barato }), [BARATO, ''], 'a versão final não herda o barato do rascunho');
  assert.deepEqual(await comandos({ ...GERAR, ...final, rough: { tamanho: '512x512' } }), ['--tamanho 512x512 --provedor caro', FINAL]);
  assert.deepEqual(await comandos({ ...GERAR, ...final }), [FINAL, FINAL]);
});

test('gerar.rough só aceita tamanho e provedor em texto', async () => {
  for (const rough of [{ prompt: 'outra cena' }, { tamanho: '512x512', saida: 'x.png' }, ['512x512'], 'barato', { tamanho: 512 }]) {
    const acoes = [{ ...GERAR, rough }, COMPOR];
    recusaSemGasto(await comDiretor({ rotas: [rotaDiretor({ acoes })] }), 'erro', /gerar\.rough/, `rotas ${textoJson(rough)}`);
    recusaSemGasto(await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, acoes }) }), 'erro', /gerar\.rough/, `produzir ${textoJson(rough)}`);
  }
});

// Toda iteração gera imagem, passa pela confirmação e pede correção: dá para falhar em qualquer passo, na 1ª e na 2ª.
const NUNCA_FECHA = {
  'crit:': () => ({ findings: [F_IA, { ...CRIT_OVERLAY, confianca: 'plausivel' }] }),
  'correcao:': () => ({ resumo: 'outra luz', acoes: null, promptIa: 'foto realista com outra luz', copyCorrigida: null }),
};

test('passo sem resposta devolve em parcial os candidatos, o render e o que já foi julgado', async () => {
  for (const iteracao of [1, 2]) for (const passo of ['selecao:', 'composicao:', 'preflight:', 'crit:', 'confirmar:', 'correcao:']) {
    const normal = NUNCA_FECHA[passo] || DEFAULTS[passo];
    const alvo = `${passo}i${iteracao}`;
    const { resultado, chamadas } = await rodar({ args: PRODUZIR, overrides: { ...NUNCA_FECHA,
      [passo]: (opts, ...resto) => (opts.label === alvo ? null : normal(opts, ...resto)) } });
    assert.equal(resultado.status, 'erro', alvo);
    assert.equal(chamadas.at(-1).label, alvo);
    assert.equal(resultado.requerReconciliacao, true, `${alvo}: já houve imagem paga`);
    const { parcial } = resultado;
    assert.equal(parcial.iteracao, iteracao, alvo);
    assert.equal(parcial.rodadasIa, iteracao, alvo);
    assert.equal(parcial.rotasPath, 'rotas.md', alvo);
    assert.deepEqual(parcial.candidatos, [candidato(1, 1), candidato(2, 1), candidato(3, 1), ...(iteracao === 2 ? [candidato(1, 2), candidato(2, 2)] : [])], alvo);
    const semRender = iteracao === 1 && ['selecao:', 'composicao:'].includes(passo);
    assert.equal(parcial.render, semRender ? null : SAIDA, alvo);
    const semSelecao = iteracao === 1 && passo === 'selecao:';
    assert.equal(parcial.selecao?.escolhido, semSelecao ? undefined : candidato(2, passo === 'selecao:' ? 1 : iteracao).path, alvo);
    // A correção vem depois do histórico da própria iteração; antes dela, o que já se julgou está em emCurso.
    assert.equal(parcial.historico.length, iteracao - 1 + (passo === 'correcao:' ? 1 : 0), alvo);
    assert.equal(parcial.findingsJulgados.length, 2 * parcial.historico.length + (passo === 'confirmar:' ? 1 : 0), alvo);
    assert.deepEqual(Object.keys(parcial.emCurso), { 'crit:': ['preflight'], 'confirmar:': ['preflight', 'critica'] }[passo] || [], alvo);
    if (passo === 'confirmar:') assert.equal(parcial.emCurso.critica.findings.length, 2, alvo);
  }
});

test('todo fim sem verde depois do portão traz o parcial, também quando a resposta veio errada', async () => {
  const falhas = [{ comando: 'c', resumo: 'r' }];
  const pf = extra => ({ 'preflight:': () => ({ ...PF_OK, ...extra }) });
  const crit = (...findings) => ({ 'crit:': () => ({ findings }) });
  const casos = [
    ['seleção fora dos candidatos', { 'selecao:': () => ({ escolhido: 'outra.png', ranking: [] }) }, null],
    ['composição recusada', { 'composicao:': () => ({ ok: false, artefatos: [], falhas }) }, null],
    ['composição em outro arquivo', { 'composicao:': () => ({ ok: true, artefatos: ['outro.png'], falhas: [] }) }, null],
    ['script do pré-voo quebrado', pf({ ok: false, falhas: [FALHA_SCRIPT] })],
    ['pré-voo cego', pf({ artefatos: [] })],
    ['pré-voo contraditório', pf({ checks: [{ nome: 'contraste', status: 'fail' }] })],
    ['pré-voo sem falha nomeada', pf({ ok: false })],
    ['pré-voo de outro arquivo', pf({ artefatos: ['outro.png'] })],
    ['texto não conferido', pf({ checks: [] })],
    ['pré-voo sem check', { ...pf({ checks: [] }), ...portaoCom({ ...ROTA, textoEsperado: undefined, acoes: [{ ...COMPOR, textos: {} }] }) }],
    ['crítica sem a frase', { 'crit:': () => ({ comunica3s: undefined }) }],
    ['promessa sem resposta', { ...portaoCom(ROTA_TRAVADA), ...crit(F_IDEIA_TRAVA), 'promessa:': () => null }],
    ['promessa sem justificativa', { ...portaoCom(ROTA_TRAVADA), ...crit(F_IDEIA_TRAVA), 'promessa:': () => ({ promessaFalsa: false, porque: ' ' }) }],
    ['promessa falsa na headline travada', { ...portaoCom(ROTA_TRAVADA), ...crit(F_PROMESSA) }],
    ['correção sem mudança', crit(CRIT_OVERLAY)],
    ['correção que mexe na validação', { ...crit(CRIT_OVERLAY), 'correcao:': () => ({ resumo: 'r', acoes: [COMPOR, { op: 'validar', textoEsperado: 'outro' }] }) }],
    ['pacote não gravado', { 'pacote:montar': () => null }],
    ['teto de iterações', NUNCA_FECHA],
  ];
  for (const [nome, overrides, render = SAIDA] of casos) {
    const { resultado } = await rodar({ args: PRODUZIR, overrides });
    assert.ok(['erro', 'escalado', 'bloqueado'].includes(resultado.status), nome);
    assert.equal(resultado.requerReconciliacao, true, `${nome}: já houve imagem paga`);
    assert.ok(resultado.parcial.candidatos.length >= 3, nome);
    assert.equal(resultado.parcial.render, render, nome);
    assert.ok(Array.isArray(resultado.parcial.historico) && Array.isArray(resultado.parcial.sinalizacoes), nome);
  }
  // Sem imagem gerada não há o que reconciliar, mas o render composto continua dito.
  const texto = await rodar({ args: PRODUZIR, overrides: { ...portaoCom(ROTA_TEXTO), 'crit:': () => null } });
  assert.equal(texto.resultado.requerReconciliacao, undefined);
  assert.deepEqual([texto.resultado.parcial.candidatos, texto.resultado.parcial.render], [[], SAIDA]);
  // O comando que não chegou a sair também não vira imagem paga.
  const cerca = await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, promptIa: 'cena```', acoes: [COMPOR] }) });
  assert.equal(cerca.resultado.status, 'escalado', textoJson(cerca.resultado));
  assert.equal(imagensComandadas(cerca.chamadas), 0);
  assert.deepEqual([cerca.resultado.requerReconciliacao, cerca.resultado.parcial.rodadasIa], [undefined, 0]);
  assert.equal((await rodar({ args: PRODUZIR })).resultado.parcial, undefined, 'o verde já traz tudo no próprio resultado');
});

test('trocar de rota mantém no disco as imagens, os relatórios e o pacote da rota anterior', async () => {
  const disco = new Map();
  const headers = [];
  const produzir = n => rodar({ args: { ...PRODUZIR, reproduzir: n > 1 }, overrides: {
    ...portaoCom({ ...ROTA, n }, { renderJaExiste: n > 1 }), ...NUNCA_FECHA,
    'producao:': (opts, _, prompt) => {
      const resposta = DEFAULTS['producao:'](opts, _, prompt);
      for (const path of resposta.candidatos) disco.set(path, n);
      return resposta;
    },
    'pacote:montar': (opts, _, prompt) => {
      const historico = JSON.parse(prompt.match(/Histórico das iterações \(JSON\): (.+)/)[1]);
      const relatorio = prompt.match(/\S+__validacao_iter<N>\.md/)[0];
      assert.match(prompt, new RegExp(`frontmatter\\s+\\(slug, rota: ${n},`), 'o relatório diz a rota por dentro também');
      for (const { iteracao } of historico) disco.set(relatorio.replace('<N>', iteracao), n);
      disco.set(prompt.match(/3\. Crie (\S+)\/ com/)[1], n);
      const csv = prompt.slice(prompt.indexOf('_validacoes.csv'), prompt.indexOf('3. Crie')).replace(/\s+/g, ' ');
      assert.match(csv, new RegExp(`rota ${n}\\b`), 'cada linha do CSV diz a rota');
      assert.match(csv, /header antigo[^;.]*acrescente só ,rota ao header e não mexa nas linhas/, 'o CSV de quem já usava o plugin não é reescrito');
      assert.match(prompt, new RegExp(`_decisao\\.md \\(frontmatter: slug, rota aprovada ${n},`));
      headers.push(csv.match(/slug,iteracao\S+/)[0].replace(/[^a-z_]+$/, ''));
      return DEFAULTS['pacote:montar']();
    },
  } });
  await produzir(1);
  const daRota1 = [...disco.keys()];
  assert.equal(daRota1.length, 3 + 2 + 2 + 3 + 1, 'candidatos de três rodadas, três relatórios e a pasta do pacote');
  await produzir(2);
  assert.deepEqual(daRota1.filter(path => disco.get(path) !== 1), [], 'a rota 2 não grava por cima de nada da rota 1');
  assert.equal(disco.size, 2 * daRota1.length);
  assert.deepEqual([...new Set(headers)], ['slug,iteracao,veredito,criterios_falhos,criado_em,rota']);
});

test('número de rota que não serve para nome de arquivo é recusado antes de gastar', async () => {
  for (const n of [0, -1, 1.5, '1', '../2', null, undefined]) {
    recusaSemGasto(await rodar({ args: PRODUZIR, overrides: portaoCom({ ...ROTA, n }) }), 'erro', /número da rota/, `produzir ${n}`);
    recusaSemGasto(await comDiretor({ rotas: [rotaDiretor({ n })] }), 'erro', /número da rota/, `rotas ${n}`);
  }
});

// ── Rotas prontas: o arquivo da direcao-de-arte avulsa ───────────────────────
const doHermes = (...p) => readFileSync(resolve(dirname(HARNESS), '..', '..', ...p), 'utf8');
// O exemplo da reference e o manifesto do contrato são o que a pessoa copia: o teste usa os dois, sem cópia própria.
const artefatoDeExemplo = () => {
  const bloco = doHermes('direcao-de-arte', 'references', 'artefato-de-rotas.md').match(/```yaml\n---\n([\s\S]*?)\n---\n/)[1];
  const campo = nome => bloco.match(new RegExp(`^${nome}: (.+)$`, 'm'))[1];
  return { slug: campo('slug'), briefPath: campo('brief_path'), rotaAprovada: campo('rota_aprovada'),
    prancheta: JSON.parse(campo('prancheta')), rotas: bloco.split('\nrotas:\n')[1].split(/^  - /m).slice(1).map(r => JSON.parse(r)) };
};
const manifestoDoContrato = () => JSON.parse(doHermes('criativo-fluxo', 'references', 'contrato-de-acoes.md').match(/```json\n([\s\S]*?)\n```/)[1]);
const gerarDe = rota => (rota.acoes || []).find(a => a.op === 'gerar');
const PRONTAS = { ...ROTAS, briefPath: undefined, rotasPath: 'marketing/registry/criativos/x__rotas.md' };
const lerProntas = (campos = () => ({}), args = {}) => rodar({ args: { ...PRONTAS, ...args }, overrides: { 'rotas:ler': () => {
  const { slug, prancheta, rotas } = artefatoDeExemplo();
  const lidas = rotas.map(({ estilo, ...r }) => ({ ...r, formatoAnuncio: estilo }));
  const extra = campos(lidas);
  return extra && { ok: true, slug, prancheta, manifesto: manifestoDoContrato(), rotas: lidas, roughsNoDisco: [], ...extra };
} } });

test('o arquivo de rotas da direcao-de-arte avulsa gera o rough que falta e fecha a produção', async () => {
  const artefato = artefatoDeExemplo();
  assert.equal(artefato.rotaAprovada, 'null', 'a skill nunca entrega rota aprovada');
  const comImagem = artefato.rotas.filter(gerarDe);
  assert.ok(comImagem.length && comImagem.length < artefato.rotas.length, 'o exemplo mostra rota com e sem imagem gerada');

  const { resultado, chamadas } = await lerProntas(() => ({ artefatoPath: 'outro.md' }));
  assert.equal(resultado.status, 'aguardando-rota', textoJson(resultado).slice(0, 400));
  assert.equal(resultado.rotasPath, PRONTAS.rotasPath, 'a aprovação é gravada no arquivo que veio, não no que o leitor disser');
  assert.deepEqual(chamadas.map(c => c.label), ['rotas:ler', ...comImagem.map(r => `rough:rota${r.n}`)], 'ninguém propõe rota de novo');
  assert.ok(chamadas[0].opts.schema.required.includes('roughsNoDisco'));
  const pedido = chamadas[0].prompt;
  assert.match(pedido, /variavel[^.]*ok=false[^.]*args\.variacao/, 'artefato de variação não entra por aqui: ninguém o compararia com o pai');
  assert.match(pedido, /Brief ou artefato com variavel/, 'a direcao-de-arte não copia a marca do brief para o artefato');
  assert.doesNotMatch(pedido, /GENUINAMENTE distintas/);
  for (const ordem of [/Não proponha, não complete, não corrija e não regrave nada/, /sem segmento ou sem acoes, ou artefato sem rotas → ok=false/, /roughsNoDisco:[^.]*já existem no disco/]) assert.match(pedido, ordem);
  assert.deepEqual(resultado.rotas.map(r => [r.n, r.formatoAnuncio, r.rough, !!r.semRough]),
    artefato.rotas.map(r => [r.n, r.estilo, gerarDe(r)?.saida ?? null, !gerarDe(r)]));

  for (const { estilo, ...rota } of artefato.rotas) {
    const produzir = roughExiste => rodar({ args: PRODUZIR, overrides: {
      ...portaoCom({ ...rota, slug: artefato.slug, baselinePath: artefato.prancheta.baselinePath, copy: `Headline: ${rota.textoEsperado}`,
        briefPath: artefato.briefPath, briefResumo: 'resumo' }, { roughExiste, manifesto: manifestoDoContrato() }),
      ...compSaida(rota.acoes.find(a => a.op === 'compor').saida) } });
    const { resultado: r } = await produzir(true);
    assert.equal(r.status, 'verde', `rota ${rota.n}: ${textoJson(r).slice(0, 400)}`);
    if (gerarDe(rota)) assert.equal((await produzir(false)).resultado.status, 'bloqueado', 'sem o PNG do rough não há aprovação visual');
  }
});

test('rotas prontas: rough que já está no disco não é pago nem regravado, com qualquer grafia do caminho', async () => {
  const { n, acoes: [{ saida }] } = artefatoDeExemplo().rotas.find(gerarDe);
  const ler = (...roughsNoDisco) => lerProntas(() => ({ roughsNoDisco }));
  for (const grafia of [saida, `./${saida}`, saida.replace('/', '//'), saida.toUpperCase()]) {
    const { resultado, chamadas } = await ler(grafia);
    assert.equal(resultado.status, 'aguardando-rota', textoJson(resultado).slice(0, 400));
    assert.equal(labels(chamadas, 'rough:').length, 0, grafia);
    const daRota = resultado.rotas.find(r => r.n === n);
    assert.deepEqual([daRota.rough, daRota.roughAnterior], [saida, true], 'a pessoa vê o rough que já existia, e sabe que não é novo');
  }
  // Sem casar com a rota não dá para saber qual já foi pago: parar é mais barato que pagar de novo por cima.
  for (const solto of [saida.split('/').at(-1), `/projeto/${saida}`, `-rw-r--r-- 1 pessoa staff 9 ${saida}`]) {
    recusaSemGasto(await ler(solto), 'erro', /não é a saída de nenhuma rota/, solto);
  }
  assert.equal(labels((await ler()).chamadas, 'rough:').length, 1, 'sem rough no disco, a rota paga o seu');
  // A grafia diferente também pode estar na rota, e não na lista do leitor.
  const naRota = await lerProntas(rotas => ({ roughsNoDisco: [saida], rotas: rotas.map(r => ({ ...r, acoes: r.acoes.map(a => a.op === 'gerar' ? { ...a, saida: `./${a.saida}` } : a) })) }));
  assert.deepEqual([naRota.resultado.status, labels(naRota.chamadas, 'rough:').length], ['aguardando-rota', 0], textoJson(naRota.resultado).slice(0, 400));
  // Quem propõe rota nova não dispensa o rascunho dizendo que ele existe.
  const { chamadas: doDiretor } = await comDiretor({ roughsNoDisco: [GERAR.saida] });
  assert.equal(labels(doDiretor, 'rough:').length, 1);
});

test('rotas prontas passam pelas mesmas recusas, antes de gastar', async () => {
  const sem = campo => rotas => ({ rotas: rotas.map(r => ({ ...r, [campo]: undefined })) });
  recusaSemGasto(await lerProntas(sem('segmento')), 'erro', /segmento/, 'sem segmento');
  recusaSemGasto(await lerProntas(sem('acoes')), 'erro', /acoes/, 'sem acoes');
  recusaSemGasto(await lerProntas(rotas => ({ rotas: [...rotas, { ...rotas[0], n: 3 }] }), { perfil: 'economico' }), 'bloqueado', /teto 2/, 'rotas demais');
  recusaSemGasto(await lerProntas(() => ({ ok: false, motivo: 'artefato sem rotas' })), 'bloqueado', /artefato sem rotas/, 'artefato incompleto');
  recusaSemGasto(await lerProntas(() => null), 'erro', /não retornou/, 'leitor sem resposta');
  recusaSemGasto(await lerProntas(() => ({ roughsNoDisco: undefined })), 'erro', /roughs[^"]*no disco/, 'sem saber o que já existe, o run pagaria de novo');
  assert.equal((await rodar({ args: { ...ROTAS, rotasPath: null } })).resultado.status, 'aguardando-rota', 'rotasPath null é o mesmo que não mandar');
  for (const [nome, args] of [['brief e rotas juntos', { briefPath: 'brief.md' }], ['path fora do workspace', { rotasPath: '../x.md' }],
    ['variação sobre rotas prontas', { variacao: { rotasPathPai: 'pai.md', variavel: 'copy' } }]]) await ERRO_ARGS_SEM_AGENTE({ ...PRONTAS, ...args }, nome);
});

// ── Variação controlada: uma rota só, igual à do pai menos a variável ────────
const RENDER_PAI = 'marketing/criativos/renders/segmento/pai-v1.png';
const BASE_PAI = 'marketing/criativos/base/pai-v1__rota1__cand2_iter1.png';
const ROUGH_PAI = 'marketing/criativos/base/pai-v1_rough.png';
const MANIFESTO_COR = { scripts: [{ ...MANIFESTO.scripts[0], campos: { ...MANIFESTO.scripts[0].campos, opcoes: { ...MANIFESTO.scripts[0].campos.opcoes, fundo: { flag: '--fundo' } } } }] };
const COMPOR_PAI = { ...COMPOR, saida: RENDER_PAI, opcoes: { fonte: 'Inter', fundo: 'azul' } };
const PAI = { ...ROTA, slug: 'pai-v1', textoEsperado: 'Oferta de verão', acoes: [{ ...GERAR, saida: ROUGH_PAI, tamanho: '1024x1280' }, COMPOR_PAI] };
const PAI_TEXTO = { ...PAI, arquetipo: 'texto', promptIa: null, acoes: [{ ...COMPOR_PAI, base: undefined }] };
const MUDA = {
  copy: { campos: ['textoEsperado', 'compor.textos.titulo'], compor: { textos: { titulo: 'Verão pela metade' } }, rota: { textoEsperado: 'Verão pela metade' } },
  oferta: { campos: ['compor.textos.t0'], compor: { textos: { titulo: 'Oferta de verão', t0: 'até domingo' } } },
  imagem: { campos: ['gerar.prompt'], prompt: 'foto realista na cozinha' },
  paleta: { campos: ['compor.opcoes.fundo'], compor: { opcoes: { fonte: 'Inter', fundo: 'verde' } } },
  formato: { campos: ['compor.formato', 'validar.formato'], compor: { formato: 'story' } },
};
// A rota que o diretor devolve: a do pai, com a imagem-base dele, mudando o que se pede.
const filha = (...quais) => {
  const m = quais.map(q => MUDA[q]);
  const prompt = m.find(x => x.prompt)?.prompt;
  return { n: 1, nome: 'variação', arquetipo: 'foto', segmento: 'segmento', textoEsperado: 'Oferta de verão', promptIa: prompt ?? null, ...(prompt ? {} : { semGeracao: true }),
    acoes: [...(prompt ? [{ ...GERAR, tamanho: '1024x1280', prompt }] : []), Object.assign({ ...COMPOR_PAI, saida: SAIDA, base: prompt ? '{{BASE}}' : BASE_PAI }, ...m.map(x => x.compor))],
    ...Object.assign({}, ...m.map(x => x.rota)) };
};
const variar = ({ variavel = 'paleta', args = {}, pai = PAI, portaoPai = {}, rotas = [filha(variavel)], dir = {} } = {}) => rodar({
  args: { ...ROTAS, variacao: { rotasPathPai: 'pai__rotas.md', variavel, imagemBase: BASE_PAI, ...args } },
  overrides: {
    'variacao:pai': () => portaoPai && { ...DEFAULTS['portao:validar'](), renderJaExiste: true, manifesto: MANIFESTO_COR, rota: pai, ...portaoPai },
    'rotas:dirigir': () => ({ ok: true, slug: 'slug1', artefatoPath: 'rotas.md', manifesto: MANIFESTO_COR, prancheta: { baselinePath: RENDER_PAI }, rotas, ...dir }),
  },
});
const rotaDoPai = ({ chamadas }) => JSON.parse(labels(chamadas, 'rotas:dirigir')[0].prompt.match(/partindo da rota do pai:\s+(\{.+\})\n/)[1]);

test('variação controlada só aceita a rota que muda a variável declarada, e nada mais', async () => {
  for (const [variavel, { campos, prompt }] of Object.entries(MUDA)) {
    const { resultado, chamadas } = await variar({ variavel });
    assert.equal(resultado.status, 'aguardando-rota', `${variavel}: ${textoJson(resultado).slice(0, 400)}`);
    assert.equal(resultado.rotas.length, 1);
    assert.deepEqual([resultado.variacao.pai, resultado.variacao.variavel, resultado.variacao.baseline], ['pai-v1', variavel, RENDER_PAI]);
    assert.deepEqual(resultado.variacao.mudancas.map(m => m.campo).sort(), [...campos].sort(), variavel);
    assert.equal(labels(chamadas, 'rough:').length, prompt ? 1 : 0, `${variavel}: só a variável imagem paga rascunho`);
    for (const outra of Object.keys(MUDA).filter(o => o !== variavel && !['copy', 'oferta'].every(x => [o, variavel].includes(x)))) {
      recusaSemGasto(await variar({ variavel, rotas: [filha(variavel, outra)] }), 'bloqueado', new RegExp(MUDA[outra].campos[0].replaceAll('.', '\\.')), `${variavel} com ${outra}`);
    }
  }
  assert.deepEqual((await variar()).resultado.variacao.mudancas, [{ campo: 'compor.opcoes.fundo', de: 'azul', para: 'verde' }], 'a pessoa vê o que mudou, de quanto para quanto');
});

test('todo campo que decide a peça é comparado com o do pai', async () => {
  const OUTRO = { ...MANIFESTO_COR.scripts[0], nome: 'compor_y' };
  const manifesto = { scripts: [...MANIFESTO_COR.scripts, OUTRO] };
  const rota = filha('paleta');
  const [compor] = rota.acoes;
  const casos = [
    ['arquetipo', { arquetipo: 'produto' }],
    ['segmento', { segmento: 'outro', acoes: [{ ...compor, saida: compor.saida.replace('/segmento/', '/outro/') }] }],
    ['textoEsperado', { textoEsperado: 'Oferta de inverno' }],
    ['compor.compositor', { acoes: [{ ...compor, compositor: 'compor_y' }] }],
    ['compor.base', { acoes: [{ ...compor, base: 'marketing/criativos/base/outra.png' }] }],
    ['validar.arquetipo', { acoes: [compor, { op: 'validar', arquetipo: 'produto' }] }],
  ];
  for (const [campo, mudanca] of casos) {
    recusaSemGasto(await variar({ rotas: [{ ...rota, ...mudanca }], portaoPai: { manifesto }, dir: { manifesto } }), 'bloqueado', new RegExp(`muda ${campo.replace('.', '\\.')} \\(de`), campo);
  }
  // Na variável imagem tudo o que gera a foto pode mudar, e a pessoa vê cada item.
  const imagem = filha('imagem');
  const { resultado } = await variar({ variavel: 'imagem', rotas: [{ ...imagem, acoes: [{ ...imagem.acoes[0], referencias: ['ref/a.png'], tamanho: '1536x1024', provedor: 'outro' }, imagem.acoes[1]] }] });
  assert.deepEqual(resultado.variacao.mudancas.map(m => m.campo), ['gerar.prompt', 'gerar.tamanho', 'gerar.referencias', 'gerar.provedor']);
});

test('o que não aparece na peça não conta como segunda mudança', async () => {
  const rota = filha('copy');
  const equivalente = { ...rota, nome: 'outro nome', composicao: 'c', referencia: 'pai', porque: 'p',
    acoes: [{ ...rota.acoes[0], base: `./${BASE_PAI}`, sobrescrever: true, opcoes: { ...rota.acoes[0].opcoes, peso: false } }, { op: 'validar', formato: 'feed', arquetipo: 'foto', baseline: RENDER_PAI, textoEsperado: rota.textoEsperado }] };
  const igual = (await variar({ variavel: 'copy', rotas: [equivalente] })).resultado;
  assert.equal(igual.status, 'aguardando-rota', textoJson(igual).slice(0, 400));
  const imagem = filha('imagem');
  const comRough = { ...imagem, acoes: [{ ...imagem.acoes[0], referencias: [], rough: { tamanho: '512x512' } }, imagem.acoes[1]] };
  assert.equal((await variar({ variavel: 'imagem', rotas: [comRough] })).resultado.status, 'aguardando-rota');
  // O texto do pai pode estar só na ação validar, e o prompt dele só em promptIa: valem do mesmo jeito.
  const naValidar = { ...PAI, textoEsperado: undefined, acoes: [...PAI.acoes, { op: 'validar', textoEsperado: 'Oferta de verão' }] };
  assert.equal((await variar({ pai: naValidar })).resultado.status, 'aguardando-rota');
  const mesmaCena = { ...imagem, promptIa: GERAR.prompt, acoes: [GERAR, imagem.acoes[1]] };
  recusaSemGasto(await variar({ variavel: 'imagem', pai: { ...PAI, acoes: [COMPOR_PAI] }, rotas: [mesmaCena] }), 'bloqueado', /igual à do pai/, 'prompt do pai só em promptIa');
});

test('a variação não grava por cima do pai nem troca de régua, e para antes de gastar', async () => {
  const noSlugDoPai = filha('paleta');
  noSlugDoPai.acoes[0] = { ...noSlugDoPai.acoes[0], saida: RENDER_PAI };
  const noRoughDoPai = filha('imagem');
  noRoughDoPai.acoes[0] = { ...noRoughDoPai.acoes[0], saida: `./${ROUGH_PAI.toUpperCase().replace('.PNG', '.png')}` };
  const naBaseDoPai = filha('imagem');
  naBaseDoPai.acoes[0] = { ...naBaseDoPai.acoes[0], saida: BASE_PAI };
  const mesmaCena = filha('imagem');
  mesmaCena.promptIa = mesmaCena.acoes[0].prompt = ' foto\nrealista ';
  const casos = [
    ['slug do pai', /slug do pai/, { dir: { slug: 'pai-v1' }, rotas: [noSlugDoPai] }],
    ['artefato do pai', /slug do pai|artefato/, { dir: { artefatoPath: './pai__rotas.md' } }],
    ['rough do pai', /rough do pai/, { variavel: 'imagem', rotas: [noRoughDoPai] }],
    ['imagem-base do pai', /imagem-base/, { variavel: 'imagem', rotas: [naBaseDoPai] }],
    ['o mesmo prompt', /igual à do pai/, { variavel: 'imagem', rotas: [mesmaCena] }],
    ['outra baseline', /baseline/, { dir: { prancheta: { baselinePath: 'outra.png' } } }],
    ['sem baseline', /baseline/, { dir: { prancheta: null } }],
    ['duas rotas', /uma rota só/, { rotas: [filha('paleta'), { ...filha('paleta'), n: 2 }] }],
    ['nada mudou', /igual à do pai/, { rotas: [filha()] }],
  ];
  for (const [nome, motivo, opcoes] of casos) recusaSemGasto(await variar(opcoes), 'bloqueado', motivo, nome);
});

test('o pré-voo da variação confere a peça dela, não a do pai', async () => {
  const LOG_PAI = `${RENDER_PAI}.json`;
  const pai = { ...PAI, acoes: [...PAI.acoes, { op: 'validar', render: RENDER_PAI, baseline: 'mais-velha.png', logRender: LOG_PAI }] };
  const com = validar => ({ pai, rotas: [{ ...filha('paleta'), acoes: [...filha('paleta').acoes, { op: 'validar', ...validar }] }] });
  // Copiado sem pensar, o log do pai daria o texto por conferido, e a régua seria a peça que o pai já venceu.
  recusaSemGasto(await variar(com({ logRender: LOG_PAI })), 'bloqueado', /log do pai/, 'log do pai');
  recusaSemGasto(await variar(com({ baseline: 'mais-velha.png' })), 'bloqueado', /baseline/, 'baseline do pai');
  const certa = await variar(com({ logRender: `${RENDER_PAI.replace('pai-v1', '{slug}')}.json`, baseline: `./${RENDER_PAI}` }));
  assert.equal(certa.resultado.status, 'aguardando-rota', textoJson(certa.resultado).slice(0, 400));
  assert.deepEqual(rotaDoPai(certa).acoes.at(-1), { op: 'validar', logRender: `${RENDER_PAI.replace('pai-v1', '{slug}')}.json` }, 'a rota que o diretor copia já vem sem render, régua e log do pai');
  const logUnico = { ...pai, acoes: [...PAI.acoes, { op: 'validar', logRender: 'logs/render.jsonl' }] };
  assert.equal((await variar({ ...com({ logRender: 'logs/render.jsonl' }), pai: logUnico })).resultado.status, 'aguardando-rota', 'log de todas as peças num arquivo só continua valendo');
});

test('pai que não dá para conferir para a variação antes do diretor', async () => {
  const casos = [
    ['leitor sem resposta', 'erro', /não retornou/, { portaoPai: null }],
    ['artefato incompleto', 'bloqueado', /artefato ausente/, { portaoPai: { ok: false, motivo: 'artefato ausente' } }],
    ['pai sem rota aprovada', 'bloqueado', /rota aprovada/, { portaoPai: { aprovada: false } }],
    ['pai sem rota extraída', 'bloqueado', /rota aprovada/, { portaoPai: { rota: undefined } }],
    ['pai sem acoes', 'bloqueado', /acoes/, { pai: { ...PAI, acoes: undefined } }],
    ['pai sem compor', 'bloqueado', /acoes/, { pai: { ...PAI, acoes: [PAI.acoes[0]] } }],
    ['render do pai fora do disco', 'bloqueado', /render/, { portaoPai: { renderJaExiste: false } }],
    ['render do pai fora do lugar', 'bloqueado', /render/, { pai: { ...PAI, acoes: [PAI.acoes[0], { ...COMPOR_PAI, saida: 'outro/lugar.png' }] } }],
    ['slug do pai que o shell expandiria', 'bloqueado', /pai/, { pai: { ...PAI, slug: 'pai$HOME', acoes: [PAI.acoes[0], { ...COMPOR_PAI, saida: RENDER_PAI.replace('pai-v1', 'pai$HOME') }] } }],
    ['pai sem o texto aprovado', 'bloqueado', /pai[^"]*textoEsperado/, { pai: { ...PAI, textoEsperado: undefined } }],
    ['foto sem a imagem-base', 'bloqueado', /imagemBase/, { args: { imagemBase: undefined } }],
  ];
  for (const [nome, status, motivo, opcoes] of casos) {
    const r = await variar(opcoes);
    recusaSemGasto(r, status, motivo, nome);
    assert.deepEqual(r.chamadas.map(c => c.label), ['variacao:pai'], nome);
  }
  const texto = filha('paleta');
  const semImagem = { args: { imagemBase: undefined }, pai: PAI_TEXTO, rotas: [{ ...texto, arquetipo: 'texto', semGeracao: undefined, acoes: [{ ...texto.acoes[0], base: undefined }] }] };
  assert.equal((await variar(semImagem)).resultado.status, 'aguardando-rota', 'pai sem imagem gerada não precisa de imagemBase');
  assert.equal((await variar({ variavel: 'imagem', args: { imagemBase: undefined } })).resultado.status, 'aguardando-rota', 'nem a variação que troca a própria imagem');
});

test('args.variacao inválido morre antes de qualquer agente', async () => {
  const boa = { rotasPathPai: 'pai__rotas.md', variavel: 'paleta' };
  const casos = [['texto', 'paleta'], ['nula', null], ['lista', [boa]], ['sem pai', { variavel: 'paleta' }], ['pai fora do workspace', { ...boa, rotasPathPai: '/etc/x.md' }],
    ['sem variável', { rotasPathPai: 'pai__rotas.md' }], ['duas variáveis', { ...boa, variavel: ['copy', 'paleta'] }], ['público', { ...boa, variavel: 'publico' }],
    ['uma variável em lista', { ...boa, variavel: ['paleta'] }], ['chave do protótipo', { ...boa, variavel: 'constructor' }], ['imagem-base fora do workspace', { ...boa, imagemBase: '../x.png' }], ['campo a mais', { ...boa, tambem: 'copy' }]];
  for (const [nome, variacao] of casos) await ERRO_ARGS_SEM_AGENTE({ ...ROTAS, variacao }, nome);
  await ERRO_ARGS_SEM_AGENTE({ ...PRODUZIR, variacao: boa }, 'no estágio produzir a variável vem do artefato');
});

test('o pedido ao diretor é outro na variação, e o normal devolve o brief de variação', async () => {
  const pedido = ({ chamadas }) => labels(chamadas, 'rotas:dirigir')[0].prompt;
  const normal = pedido(await rodar({ args: ROTAS }));
  assert.match(normal, /GENUINAMENTE distintas/);
  assert.match(normal, /variavel[^.]*ok=false[^.]*args\.variacao/, 'sem o modo ligado, o brief de variação volta em vez de virar rotas distintas');
  assert.match(normal, /baseado_em_analise não conta/, 'o brief comum de sugerir-criativos traz esse campo e não é variação');
  const paleta = pedido(await variar());
  assert.doesNotMatch(paleta, /GENUINAMENTE distintas|nunca rodou/);
  assert.ok(paleta.includes(`"base":"${BASE_PAI}"`) && !paleta.includes('{{BASE}}') && !paleta.includes(GERAR.prompt), 'recebe a rota do pai já com a imagem-base escolhida, sem pedido de foto');
  assert.match(paleta, /headline do pai entra idêntica[^.]*\. Se ela reprova[^.]*humano[^.]*ok=false\. Promessa falsa[^.]*ok=false/, 'headline fraca só passa com a decisão da pessoa, e promessa falsa nunca');
  assert.match(pedido(await variar({ variavel: 'copy' })), /frase nova[^.]*4 testes/);
  assert.match(paleta, /só paleta \(as cores; fonte[^)]*iguais\)/, 'o código não sabe qual opção é cor: quem propõe precisa saber');
  // O teste do agente falso não vê estas ordens sumirem, e sem elas o run para na recusa ou estraga o vencedor.
  for (const ordem of [/baseado_em e variavel, o mesmo pai e a mesma variável deste run; se não diz, ok=false/, /Mude somente compor\.opcoes\./,
    new RegExp(`Confira que ${BASE_PAI} existe no disco; se não existe, ok=false`), /em prancheta\.baselinePath o render do pai/, /Slug novo[^\n]*nunca o do pai/,
    /baseado_em: pai-v1, variavel: paleta, rota_aprovada: null/, /Não toque no artefato do pai/]) assert.match(paleta, ordem);
  for (const ordem of [/gerar \{prompt \(o mesmo texto de promptIa\)/, /rough\?: \{tamanho\?, provedor\?\}/, /textoEsperado \([^)]*obrigatório quando a ação compor leva textos\)/]) assert.match(normal, ordem);
  const semImagem = await variar({ pai: { ...PAI, arquetipo: 'produtotexto', semGeracao: true, promptIa: null, acoes: [{ ...COMPOR_PAI, base: 'produto/mockup.png' }] }, args: { imagemBase: undefined } });
  assert.equal(rotaDoPai(semImagem).semGeracao, true, 'pai que não gera imagem dá uma variação que não gera');
  // A variável só chega à produção se o leitor do artefato a devolver.
  const portao = labels((await rodar({ args: PRODUZIR })).chamadas, 'portao:')[0];
  assert.match(portao.prompt, /variavel \(sempre: a do frontmatter de uma variação controlada, ou null quando ele não a traz\)/);
  const { required, properties } = portao.opts.schema.properties.rota;
  assert.ok(required.includes('variavel'), 'leitor que esquece o campo tiraria as travas da variação em silêncio');
  assert.deepEqual(properties.variavel.type, ['string', 'null']);
});

const VARIADA = { ...filha('paleta'), slug: 'slug1', copy: 'Headline: Oferta de verão', briefPath: 'brief.md', briefResumo: 'r', baselinePath: RENDER_PAI, variavel: 'paleta' };
const produzirVariada = (rota, overrides = {}, args = {}) => rodar({ args: { ...PRODUZIR, ...args }, overrides: { ...portaoCom({ ...VARIADA, ...rota }, { manifesto: MANIFESTO_COR }), ...overrides } });

test('na produção a variação continua presa à variável: régua, headline e correção', async () => {
  recusaSemGasto(await produzirVariada({ baselinePath: null }), 'bloqueado', /baseline/, 'sem o pai como régua');
  recusaSemGasto(await produzirVariada({ variavel: 'publico' }), 'erro', /publico/, 'variável desconhecida');
  const gerandoOutraFoto = { semGeracao: undefined, promptIa: GERAR.prompt, acoes: [GERAR, { ...VARIADA.acoes[0], base: '{{BASE}}' }] };
  recusaSemGasto(await produzirVariada(gerandoOutraFoto), 'bloqueado', /paleta[^"]*imagem nova/, 'imagem nova numa variação de cor seria a segunda mudança, e paga');
  assert.equal((await produzirVariada({ ...gerandoOutraFoto, variavel: 'imagem' })).resultado.status, 'verde');
  const comHeadline = variavel => produzirVariada({ variavel }, {}, { headline: 'Oferta de verão' });
  recusaSemGasto(await comHeadline('paleta'), 'bloqueado', /paleta[^"]*headline/, 'args.headline trocaria a frase num teste de cor');
  assert.equal((await comHeadline('copy')).resultado.status, 'verde');

  const limpa = await produzirVariada({});
  assert.equal(limpa.resultado.status, 'verde', textoJson(limpa.resultado).slice(0, 400));
  assert.equal(limpa.resultado.rotaAprovada.variavel, 'paleta');
  assert.match(labels(limpa.chamadas, 'crit:')[0].prompt, /VARIAÇÃO CONTROLADA[^:]*: só paleta muda \(as cores; fonte[^)]*iguais\)[^.]*\. Qualquer outra\s+diferença visível[^.]*é fidelidade_referencia/);
  assert.match(labels(limpa.chamadas, 'pacote:')[0].prompt, /variavel: paleta/);
  assert.doesNotMatch(labels((await rodar({ args: PRODUZIR })).chamadas, 'crit:')[0].prompt, /VARIAÇÃO CONTROLADA/);

  // A frase não é o que está em teste: crítica de redação vira aviso. Quando a frase é a variável, segue o fluxo normal.
  const critica = { 'crit:': () => ({ findings: [F_HEADLINE] }) };
  const travada = await produzirVariada({}, critica);
  assert.equal(travada.resultado.status, 'verde');
  assert.equal(travada.resultado.sinalizacoes.length, 1);
  assert.equal(labels((await produzirVariada({ variavel: 'copy' }, critica)).chamadas, 'correcao:').length, 1, 'copy');
  // Na de oferta a frase pode trazer a oferta nova: a crítica dela segue bloqueando, e a correção é que não troca a headline.
  const deOferta = (copyCorrigida, copy = 'Headline: Oferta de verão | Body: até domingo') => produzirVariada({ variavel: 'oferta', copy }, {
    'crit:': opts => ({ findings: opts.label === 'crit:i1' ? [F_HEADLINE] : [] }), 'correcao:': () => ({ resumo: 'r', copyCorrigida }) });
  for (const [nome, args] of [['rotulada', ['Headline: Verão pela metade | Body: até domingo']], ['sem o rótulo', ['Body: até domingo']], ['copy de uma frase só', ['Verão pela metade', 'Oferta de verão']]]) {
    const { resultado } = await deOferta(...args);
    assert.equal(resultado.status, 'escalado', `${nome}: ${textoJson(resultado).slice(0, 300)}`);
    assert.match(textoJson(resultado), /troca a headline, e a variável é oferta/, nome);
  }
  const soCorpo = await deOferta('Headline: Oferta de verão | Body: só até domingo');
  assert.equal(soCorpo.resultado.status, 'verde', textoJson(soCorpo.resultado).slice(0, 300));
  assert.match(labels(soCorpo.chamadas, 'pacote:')[0].prompt, /só até domingo/);
  const promessa = (await produzirVariada({}, { 'crit:': () => ({ findings: [{ ...F_HEADLINE, criterio: 'verdade_comercial' }] }) })).resultado;
  assert.equal(promessa.status, 'bloqueado');
  assert.match(promessa.acao, /variação de copy/);
  assert.doesNotMatch(promessa.acao, /args\.headline/, 'a orientação não manda usar o que a produção recusa');

  const corrigir = compor => produzirVariada({}, {
    'crit:': opts => ({ findings: opts.label === 'crit:i1' ? [CRIT_OVERLAY] : [] }),
    'correcao:': () => ({ resumo: 'r', acoes: [{ ...VARIADA.acoes[0], ...compor }] }) });
  const segunda = await corrigir({ textos: { titulo: 'Oferta de verão' }, opcoes: { fonte: 'Inter', fundo: 'verde-escuro' } });
  assert.equal(segunda.resultado.status, 'verde', textoJson(segunda.resultado).slice(0, 400));
  assert.match(labels(segunda.chamadas, 'correcao:')[0].prompt, /compor\.opcoes/);
  // A peça que vai ao ar pode ter passado por correção: o pacote guarda a ação final, e é dela que a próxima variação parte.
  assert.match(labels(segunda.chamadas, 'pacote:')[0].prompt, /compor da peça final[^\n]*"fundo":"verde-escuro"/);
  const pedidoDoPai = labels((await variar()).chamadas, 'variacao:pai')[0].prompt;
  assert.match(pedidoDoPai, /pacotes-aprovacao\/[^\n]*_decisao\.md/);
  // O pacote antigo fica noutra pasta e não traz a ação final: sem dizer isso, a variação partiria da arte de antes da correção.
  assert.match(pedidoDoPai, /<data>-<slug>\/[^.]*não traz essa ação[\s\S]*composicao_final: true[\s\S]*ok=false/);
  const comGerar = await produzirVariada({}, {
    'crit:': opts => ({ findings: opts.label === 'crit:i1' ? [CRIT_OVERLAY] : [] }),
    'correcao:': () => ({ resumo: 'r', acoes: [GERAR, { ...VARIADA.acoes[0], opcoes: { fonte: 'Inter', fundo: 'verde-escuro' } }] }) });
  assert.equal(comGerar.resultado.status, 'verde', textoJson(comGerar.resultado).slice(0, 400));
  assert.equal(labels(comGerar.chamadas, 'producao:').length, 0, 'a ação gerar que veio na correção não gera imagem');
  const fora = await corrigir({ formato: 'story', opcoes: { fonte: 'Inter', fundo: 'verde-escuro' } });
  assert.equal(fora.resultado.status, 'escalado', 'corrigir mexendo em outra variável é decisão da pessoa');
  assert.match(textoJson(fora.resultado.detalhe), /compor\.formato[^"]*paleta/);
  assert.equal(labels(fora.chamadas, 'composicao:').length, 1);
  const pedidoDaCorrecao = labels(fora.chamadas, 'correcao:')[0].prompt;
  assert.match(pedidoDaCorrecao, /de paleta: muda só as cores[^.]*\. A correção só mexe em compor\.opcoes\.[^.]*devolva em acoes a correção que resolveria/, 'sem a correção na resposta, o run não sabe que precisa parar');

  // Com a foto em teste e um defeito fora dela, seguir pagaria rodada atrás de rodada sem consertar a peça.
  const naImagem = correcao => produzirVariada({ ...gerandoOutraFoto, variavel: 'imagem' }, {
    'crit:': opts => ({ findings: opts.label === 'crit:i1' ? [F_IA, CRIT_OVERLAY] : [] }),
    'correcao:': () => ({ resumo: 'r', promptIa: 'foto com outra luz', copyCorrigida: null, ...correcao }) });
  const presa = await naImagem({ acoes: [GERAR, { ...gerandoOutraFoto.acoes[1], opcoes: { fonte: 'Inter', fundo: 'preto' } }] });
  assert.deepEqual([presa.resultado.status, imagensComandadas(presa.chamadas)], ['escalado', 3], textoJson(presa.resultado).slice(0, 400));
  assert.match(textoJson(presa.resultado.detalhe), /compor\.opcoes\.fundo[^"]*fora da variável imagem/);
  assert.match(labels(presa.chamadas, 'pacote:')[0].prompt, /Histórico das iterações \(JSON\)[^\n]*fora da variável imagem/);
  // O mesmo vale quando a correção não chega a dizer o que mudaria fora da foto: recusada, calada ou só com a copy.
  // E quando o defeito é só da foto, mas a correção pede para mexer na composição: quem decide é a pessoa, antes de pagar.
  const F_CORPO = { ...FINDING_BASE, criterio: 'voz_da_marca', resumo: 'corpo fora da voz', custoCorrecao: 'copy' };
  const comDefeito = (findings, correcao = {}, extra = {}) => produzirVariada({ ...gerandoOutraFoto, variavel: 'imagem' }, {
    'crit:': opts => ({ findings: opts.label === 'crit:i1' ? findings : [] }), 'correcao:': () => ({ resumo: 'r', promptIa: 'foto com outra luz', copyCorrigida: null, ...correcao }), ...extra });
  const comOpcoes = opcoes => ({ acoes: [GERAR, { ...gerandoOutraFoto.acoes[1], opcoes }] });
  const recusada = comOpcoes({ inexistente: 'x' });
  const contraste = { 'preflight:': opts => (opts.label === 'preflight:i1' ? { ...PF_OK, ok: false, falhas: [{ comando: 'c', criterio: 'contraste', resumo: 'texto some no fundo' }] } : PF_OK) };
  for (const [nome, motivo, ...caso] of [['calada', /ilegível/, [F_IA, CRIT_OVERLAY]], ['recusada', /ilegível/, [F_IA, CRIT_OVERLAY], recusada],
    ['copy', /corpo fora da voz/, [F_IA, F_CORPO], { copyCorrigida: 'Headline: Oferta de verão | Body: outro' }], ['pré-voo', /texto some no fundo/, [F_IA], {}, contraste],
    ['só a foto', /compor\.opcoes\.fundo[^"]*fora da variável imagem/, [F_IA], comOpcoes({ fonte: 'Inter', fundo: 'preto' })]]) {
    const { resultado, chamadas } = await comDefeito(...caso);
    assert.deepEqual([resultado.status, imagensComandadas(chamadas)], ['escalado', 3], `${nome}: ${textoJson(resultado).slice(0, 300)}`);
    assert.match(textoJson(resultado.detalhe), motivo, nome);
    assert.match(resultado.acao, /nenhuma imagem nova foi gerada/, nome);
  }
  const soFoto = await comDefeito([F_IA]);
  assert.deepEqual([soFoto.resultado.status, imagensComandadas(soFoto.chamadas)], ['verde', 5], 'defeito que fica na foto segue normal');
  // A frase é do pai e não muda: foto que a contradiz é defeito da foto. A trava pedida pela pessoa continua valendo.
  for (const [criterio, severidade] of [['coerencia_imagem_copy', 'bloqueante'], ['coerencia_imagem_copy', 'nao-bloqueante'], ['headline_tem_ideia', 'nao-bloqueante']]) {
    const contradiz = { ...FINDING_BASE, criterio, severidade, resumo: 'a foto é de inverno e a frase, de verão', custoCorrecao: 'ia', alvo: 'headline' };
    const { resultado, chamadas } = await comDefeito([contradiz]);
    assert.deepEqual([resultado.status, imagensComandadas(chamadas), resultado.sinalizacoes], ['verde', 5, []], `${criterio}/${severidade}`);
    const pedida = await produzirVariada({ ...gerandoOutraFoto, variavel: 'imagem', headlineTravada: true }, { 'crit:': () => ({ findings: [{ ...contradiz, severidade: 'bloqueante' }] }) });
    assert.deepEqual([pedida.resultado.status, imagensComandadas(pedida.chamadas), pedida.resultado.sinalizacoes.length], ['verde', 3, 1], `${criterio}: trava pedida`);
  }
  const redacao = await comDefeito([{ ...F_HEADLINE, criterio: 'mensagem_completa' }]);
  assert.deepEqual([redacao.resultado.status, imagensComandadas(redacao.chamadas), redacao.resultado.sinalizacoes.length], ['verde', 3, 1], 'redação da frase do pai segue só sinalizada');
});
