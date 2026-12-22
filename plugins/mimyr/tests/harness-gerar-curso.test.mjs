// Teste COMPORTAMENTAL do harness do gerar-curso — o script roda de verdade, com agentes falsos.
// Molde: plugins/odin/tests/harness-dev-loop.test.mjs. O `test_harness_contracts.py` continua
// travando marcadores e sintaxe; aqui cada invariante "em código" é visto rodando.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { CAP, DEFAULTS } from './support/fixtures-harness.mjs';

const HARNESS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'gerar-curso', 'harness', 'curso.mjs');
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

async function rodar({ args, overrides = {}, atraso = 0 }) {
  const chamadas = [];
  let ativos = 0; let maxAtivos = 0;
  const agent = async (prompt, opts) => {
    chamadas.push({ label: opts.label, opts, prompt });
    const fn = responder(opts.label, overrides);
    if (!fn) throw new Error(`label sem resposta no teste: ${opts.label}`);
    ativos++; maxAtivos = Math.max(maxAtivos, ativos);
    if (atraso) await new Promise((r) => setTimeout(r, atraso));
    ativos--;
    return fn(opts, chamadas);
  };
  const parallel = async (thunks) => Promise.all(thunks.map((t) => Promise.resolve().then(t).catch(() => null)));
  const fn = new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', corpoDoScript(FONTE));
  const resultado = await fn(args, agent, parallel, () => {}, () => {});
  return { resultado, chamadas, maxAtivos };
}

const ARGS = { cursoDir: './courses/x', estruturaPath: './courses/x/estrutura.md', perfil: 'economico', scriptsDir: '/plugin/scripts', python: '.venv/bin/python', hoje: '2026-09-02' };
const capitulos = (n) => Array.from({ length: n }, (_, i) => CAP(`c${i + 1}`, `modulo-1/c${i + 1}.html`));

test('args sem os campos obrigatórios morrem antes de qualquer agente', async () => {
  const { resultado, chamadas } = await rodar({ args: { cursoDir: './courses/x' } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Args');
  assert.match(resultado.detalhe, /estruturaPath, perfil, scriptsDir, python/);
  assert.equal(chamadas.length, 0);
});

test('estrutura sem marca de aprovação humana bloqueia antes de escrever uma linha', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'estrutura:validar': () => ({ ok: true, aprovada: false, capitulos: [CAP('c1', 'a.html')], capitulosComArquivoExistente: [] }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Estrutura');
  assert.ok(!chamadas.some((c) => c.label.startsWith('escrever:')));
});

test('capítulo com arquivo já existente sem reescrever:true bloqueia — o run não sobrescreve conteúdo publicado', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'estrutura:validar': () => ({ ...DEFAULTS['estrutura:validar'](), capitulosComArquivoExistente: ['c1'] }) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.match(resultado.detalhe, /c1/);
});

test('escritor que toca arquivo fora do próprio capítulo é bloqueante automático, sem confirmação', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: ['./courses/x/modulo-1/a.html', './courses/x/index.html'] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Loop');
  assert.match(resultado.historico[0].findings[0].resumo, /escopo estrito/);
  assert.ok(!chamadas.some((c) => c.label.startsWith('confirmar:')));
});

test('checks que não retornam abortam; checks cegos (0 arquivos com trabalho) também', async () => {
  const r1 = await rodar({ args: ARGS, overrides: { 'checks:': () => null } });
  assert.equal(r1.resultado.status, 'erro');
  assert.equal(r1.resultado.fase, 'Checks');
  const r2 = await rodar({ args: ARGS, overrides: { 'checks:': () => ({ verde: true, arquivosAnalisados: 0, falhas: [] }) } });
  assert.equal(r2.resultado.status, 'erro');
  assert.match(r2.resultado.acao, /cegos/);
  assert.match(r1.resultado.acao, /resumeFromRunId/);
  assert.ok(!r1.resultado.requerRunNovo);
  assert.equal(r2.resultado.requerRunNovo, true);
  assert.match(r2.resultado.acao, /capítulos.*venv.*checks/i);
  assert.doesNotMatch(r2.resultado.acao, /resumeFromRunId/);
});

test('falha de check fora dos capítulos do run escala pro humano em vez de queimar o teto', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'checks:': () => ({ verde: false, arquivosAnalisados: 1, falhas: [{ comando: 'corrigir_acentos', arquivo: './courses/x/index.html', resumo: 'acento' }] }) } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Checks');
});

test('falha de check num capítulo do run reescreve só esse capítulo na iteração seguinte', async () => {
  let vez = 0;
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, overrides: {
    'estrutura:validar': () => ({ ok: true, aprovada: true, capitulos: capitulos(3), capitulosComArquivoExistente: [] }),
    'escrever:': (opts) => ({ status: 'concluido', resumo: 'ok', arquivosTocados: [`./courses/x/modulo-1/${/escrever:(\S+)/.exec(opts.label)[1]}.html`] }),
    'checks:': () => (vez++ === 0
      ? { verde: false, arquivosAnalisados: 3, falhas: [{ comando: 'remover_travessao', arquivo: './courses/x/modulo-1/c2.html:12', resumo: 'travessão' }] }
      : { verde: true, arquivosAnalisados: 3, falhas: [] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 2);
  const escritas = chamadas.filter((c) => c.label.startsWith('escrever:')).map((c) => c.label);
  assert.deepEqual(escritas, ['escrever:c1', 'escrever:c2', 'escrever:c3', 'escrever:c2']);
});

test('lente que não retorna aborta o run — no perfil econômico seria verde sem revisão', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'rev:': () => null } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Revisar');
});

test('finding bloqueante confirmado sem capítulo mapeável é furo de estrutura: escala', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: { 'rev:': () => ({ findings: [{ arquivo: './courses/x/estrutura.md', resumo: 'progressão quebrada', cenario: 'c', severidade: 'bloqueante', confianca: 'confirmado' }] }) } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Revisar');
});

test('caminho verde: checks no haiku, relatório por capítulo e modelo efetivo por execução', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.capitulos.length, 1);
  assert.equal(resultado.capitulos[0].vezesEscrito, 1);
  assert.equal(resultado.modelos.porStep.checks.modelo, 'haiku');
  assert.equal(resultado.modelos.porStep.escrever.modelo, 'sonnet');
  assert.equal(chamadas.find((c) => c.label === 'checks:i1').opts.agentType, 'mimyr:mecanico-de-curso');
});

test('relatório não atribui effort a step que o harness despachou sem effort', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, tiering: { efforts: { estrutura: 'high' } } } });
  const { porStep } = resultado.modelos;
  assert.equal(chamadas.find((c) => c.label.startsWith('escrever:')).opts.effort, undefined);
  assert.equal(porStep.escrever.effort, 'não definido pelo harness (o runtime decide)');
  assert.equal(chamadas.find((c) => c.label.startsWith('estrutura')).opts.effort, 'high');
  assert.equal(porStep.estrutura.effort, 'high');
});

test('escritor promovido a opus que não retorna cai pro sonnet e o relatório registra a execução real', async () => {
  const { resultado } = await rodar({ args: { ...ARGS, tiering: { modelos: { escrever: 'opus' } } }, overrides: {
    'escrever:': (opts) => (opts.model === 'opus' ? null : DEFAULTS['escrever:'](opts)),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.fallbacks.length, 1);
  assert.match(resultado.modelos.porStep.escrever.modelo, /^sonnet/);
});

test('perfil balanceado escreve em paralelo com teto de 4 escritores simultâneos', async () => {
  const { resultado, maxAtivos } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, atraso: 5, overrides: {
    'estrutura:validar': () => ({ ok: true, aprovada: true, capitulos: capitulos(7), capitulosComArquivoExistente: [] }),
    'escrever:': (opts) => ({ status: 'concluido', resumo: 'ok', arquivosTocados: [`./courses/x/modulo-1/${/escrever:(\S+)/.exec(opts.label)[1]}.html`] }),
    'checks:': () => ({ verde: true, arquivosAnalisados: 7, falhas: [] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.ok(maxAtivos > 1 && maxAtivos <= 4, `concorrência observada: ${maxAtivos}`);
});

// OM-03: ok/aprovada não substituem a consistência dos dados extraídos.
const ESTRUTURA = (caps) => ({ ok: true, aprovada: true, capitulos: caps, capitulosComArquivoExistente: [] });
for (const [nome, caps] of [
  ['objetivo vazio', [{ ...CAP('c1', 'a.html'), objetivo: '' }]],
  ['objetivo em branco', [{ ...CAP('c1', 'a.html'), objetivo: ' \t ' }]],
  ['critérios vazios', [{ ...CAP('c1', 'a.html'), criterios: [] }]],
  ['critério em branco', [{ ...CAP('c1', 'a.html'), criterios: ['explica X', '  '] }]],
  ['id vazio', [CAP(' ', 'a.html')]],
  ['ids repetidos', [CAP('c1', 'a.html'), CAP('c1', 'b.html')]],
  ['ids equivalentes após trim', [CAP('c1', 'a.html'), CAP(' c1 ', 'b.html')]],
  ['arquivos iguais', [CAP('c1', 'a.html'), CAP('c2', 'a.html')]],
  ['arquivos equivalentes', [CAP('c1', 'modulo-1/a.html'), CAP('c2', './modulo-1//a.html')]],
  ['arquivo vazio', [CAP('c1', '')]],
  ['arquivo absoluto', [CAP('c1', '/courses/fora/a.html')]],
  ['escape de arquivo', [CAP('c1', '../fora/a.html')]],
  ['traversal mesmo dentro do curso', [CAP('c1', 'modulo-1/../a.html')]],
]) {
  test(`OM-03: ${nome} bloqueia antes de despachar qualquer escritor`, async () => {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, overrides: {
      'estrutura:validar': () => ESTRUTURA(caps),
    } });
    assert.equal(resultado.status, 'bloqueado');
    assert.equal(resultado.fase, 'Estrutura');
    assert.ok(!chamadas.some(c => c.label.startsWith('escrever:')));
  });
}

test('OM-03: dois capítulos disjuntos preservam seus destinos e critérios', async () => {
  const caps = [CAP('c1', 'modulo-1/a.html'), CAP('c2', 'modulo-1/b.html')];
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, overrides: {
    'estrutura:validar': () => ESTRUTURA(caps),
    'checks:': () => ({ verde: true, arquivosAnalisados: 2, falhas: [] }),
    'escrever:': (opts) => ({ status: 'concluido', resumo: 'ok', arquivosTocados: [`./courses/x/${caps.find(c => `escrever:${c.id}` === opts.label).arquivo}`] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.capitulos.map(c => c.arquivo), caps.map(c => `./courses/x/${c.arquivo}`));
  assert.equal(chamadas.filter(c => c.label.startsWith('escrever:')).length, 2);
});

// OM-02: identidade lexical completa, sem fingir acesso a filesystem do Workflow.
for (const [nome, arquivo] of [
  ['outro curso', './courses/outro/modulo-1/a.html'],
  ['prefixo enganoso', './courses/x/evilmodulo-1/a.html'],
  ['traversal para outro curso', './courses/x/../outro/modulo-1/a.html'],
  ['relato absoluto sem base conhecida', '/outro/workspace/courses/x/modulo-1/a.html'],
]) {
  test(`OM-02: ${nome} não é o capítulo autorizado`, async () => {
    const { resultado } = await rodar({ args: ARGS, overrides: {
      'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: [arquivo] }),
    } });
    assert.equal(resultado.status, 'escalado');
    assert.equal(resultado.fase, 'Loop');
    assert.ok(resultado.historico.every(h => h.findings.some(f => f.origem === 'escopo-estrito')));
  });
}
for (const [nome, args, arquivo, baseArquivosTocados] of [
  ['relativo ao curso', ARGS, 'modulo-1/a.html', 'curso'],
  ['relativo ao workspace', ARGS, 'courses/x/modulo-1/a.html'],
  ['absoluto no curso absoluto', { ...ARGS, cursoDir: '/workspace/courses/x' }, '/workspace/courses/x/modulo-1/a.html'],
  ['absoluto com workspace explícito', { ...ARGS, workspaceRoot: '/workspace' }, '/workspace/courses/x/modulo-1/a.html'],
  ['relativo com curso absoluto e workspace explícito', { ...ARGS, cursoDir: '/workspace/courses/x', workspaceRoot: '/workspace' }, './courses/x/modulo-1/a.html'],
  ['Windows absoluto', { ...ARGS, cursoDir: 'C:\\workspace\\courses\\x' }, 'C:\\workspace\\courses\\x\\modulo-1\\a.html'],
]) {
  test(`OM-02: aceita identidade inequívoca ${nome}`, async () => {
    const { resultado } = await rodar({ args, overrides: {
      'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: [arquivo], ...(baseArquivosTocados ? { baseArquivosTocados } : {}) }),
    } });
    assert.equal(resultado.status, 'verde');
  });
}

test('OM-02: relato relativo não troca de base para coincidir com outro arquivo', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'estrutura:validar': () => ESTRUTURA([CAP('c1', 'courses/x/a.html')]),
    'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: ['courses/x/a.html'] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Loop');
});

test('OM-02: base curso explícita resolve o mesmo relato dentro do curso', async () => {
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'estrutura:validar': () => ESTRUTURA([CAP('c1', 'courses/x/a.html')]),
    'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: ['courses/x/a.html'], baseArquivosTocados: 'curso' }),
  } });
  assert.equal(resultado.status, 'verde');
});

// Achado MIMYR-01 da revisão de 2026-11-01: perfil fora do enum caía em silêncio no econômico.
test('perfil com acento é normalizado; perfil desconhecido é erro de args antes de qualquer agente', async () => {
  const ok = await rodar({ args: { ...ARGS, perfil: 'Máximo' } });
  assert.ok(ok.chamadas.some(c => /precisao-tecnica/.test(c.label)), 'máximo roda a lente de precisão técnica');
  for (const perfil of ['maximum', 'constructor', 7]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil } });
    assert.equal(resultado.status, 'erro', String(perfil));
    assert.equal(resultado.fase, 'Args');
    assert.equal(chamadas.length, 0);
  }
  const semPerfil = await rodar({ args: { ...ARGS, perfil: undefined } });
  assert.equal(semPerfil.resultado.fase, 'Args', 'perfil continua obrigatório');
});

test('correções ficam no capítulo exato mesmo com nomes sobrepostos e linha/coluna', async () => {
  let rodada = 0;
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'balanceado', templatesDir: './site/templates' }, overrides: {
    'estrutura:validar': () => ({ ok: true, aprovada: true, capitulos: [CAP('c1', 'intro.html'), CAP('c2', 'pre-intro.html')], capitulosComArquivoExistente: [] }),
    'escrever:': ({ label }) => ({ status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso', arquivosTocados: [label === 'escrever:c1' ? 'intro.html' : 'pre-intro.html'] }),
    'checks:': () => ++rodada === 1 ? { verde: false, arquivosAnalisados: 2, falhas: [{ arquivo: './courses/x/pre-intro.html:12:3', comando: 'check', resumo: 'FALHA_EXCLUSIVA_C2' }] } : { verde: true, arquivosAnalisados: 2, falhas: [] },
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(chamadas.filter(c => c.label === 'escrever:c1').length, 1);
  assert.equal(chamadas.filter(c => c.label === 'escrever:c2').length, 2);
  assert.match(chamadas.find(c => c.label === 'escrever:c1').prompt, /site\/templates\/subpage.html/);
  assert.match(chamadas.find(c => c.label === 'escrever:c1').prompt, /checar_svg_overflow.py/);
});

test('reescritores paralelos recebem somente suas falhas e verde declarado não apaga falha', async () => {
  let rodada = 0;
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, overrides: {
    'estrutura:validar': () => ({ ok: true, aprovada: true, capitulos: [CAP('c1', 'a.html'), CAP('c2', 'b.html')], capitulosComArquivoExistente: [] }),
    'escrever:': ({ label }) => ({ status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso', arquivosTocados: [label === 'escrever:c1' ? 'a.html' : 'b.html'] }),
    'checks:': () => ({ verde: true, arquivosAnalisados: 2, falhas: ++rodada === 1 ? ['a', 'b'].map(x => ({ arquivo: `./courses/x/${x}.html`, comando: 'check', resumo: `EXCLUSIVA_${x}` })) : [] }),
  } });
  assert.equal(resultado.status, 'verde');
  const escritas = chamadas.filter(c => c.label === 'escrever:c1');
  assert.equal(escritas.length, 2);
  assert.match(escritas[1].prompt, /EXCLUSIVA_a/);
  assert.doesNotMatch(escritas[1].prompt, /EXCLUSIVA_b/);
});

test('comando de checks preserva espaço, apóstrofo e expansão shell como argumentos literais POSIX', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync, mkdirSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'mimyr-shell-'));
  try {
    const scripts = join(dir, "scripts com ' e $(false)");
    mkdirSync(scripts);
    const script = join(scripts, 'corrigir_acentos.py');
    writeFileSync(script, 'console.log(JSON.stringify(process.argv.slice(2)))');
    const cursoDir = join(dir, "curso com ' e $(false)");
    const { chamadas } = await rodar({ args: { ...ARGS, cursoDir, scriptsDir: scripts, python: process.execPath }, overrides: {
      'escrever:': () => ({ status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso', arquivosTocados: ['modulo-1/a.html'] }),
    } });
    const comando = chamadas.find(c => c.label === 'checks:i1').prompt.match(/1\. (.+)/)[1];
    assert.deepEqual(JSON.parse(execFileSync('/bin/sh', ['-c', comando], { encoding: 'utf8' })), [cursoDir, '--dry-run', '--check', '--arquivo=modulo-1/a.html']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('campo capitulo extra em falha mecânica não roteia arquivo fora do curso', async () => {
  let rodada = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'checks:': () => ++rodada === 1
      ? { verde: false, arquivosAnalisados: 1, falhas: [{ arquivo: './shell.html', capitulo: 'c1', comando: 'check', resumo: 'falha fora dos capítulos' }] }
      : { verde: true, arquivosAnalisados: 1, falhas: [] },
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Checks');
  assert.equal(chamadas.filter(c => c.label.startsWith('checks:')).length, 1);
});

test('acentos usam capítulos do run e avisos externos não provocam reescrita', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'checks:': () => ({ verde: true, arquivosAnalisados: 1, falhas: [], avisos: ['indice.html'] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.checks.avisos, ['indice.html']);
  assert.match(chamadas.find(c => c.label === 'checks:i1').prompt, /--arquivo='modulo-1\/a.html'/);
});

test('caminho relativo do check de acentos não seleciona o capítulo homônimo do workspace', async () => {
  const caps = [CAP('c1', 'a.html'), CAP('c2', 'curso/a.html')];
  for (const comando of ['corrigir_acentos.py', "python 'scripts/corrigir_acentos.py' curso --dry-run"]) {
    let vez = 0;
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, cursoDir: 'curso', workspaceRoot: '/work' }, overrides: {
      'estrutura:validar': () => ({ ...DEFAULTS['estrutura:validar'](), capitulos: caps }),
      'escrever:': ({ label }) => ({ status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso',
        arquivosTocados: [caps.find(c => label === 'escrever:' + c.id).arquivo] }),
      'checks:': () => vez++ ? { verde: true, arquivosAnalisados: 2, falhas: [] }
        : { verde: false, arquivosAnalisados: 2, falhas: [{ comando, arquivo: 'curso/a.html', resumo: 'tecnico' }] },
    } });
    assert.equal(resultado.status, 'verde');
    const escritas = chamadas.filter(c => c.label.startsWith('escrever:'));
    assert.deepEqual(escritas.map(c => c.label), ['escrever:c1', 'escrever:c2', 'escrever:c2']);
    assert.match(escritas.at(-1).prompt, /tecnico/);
  }
});

test('check negativo sem falhas explicadas interrompe antes de consumir lentes', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, perfil: 'maximo' }, overrides: {
    'checks:': () => ({ verde: false, arquivosAnalisados: 1, falhas: [] }),
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Checks');
  assert.equal(resultado.requerRunNovo, true);
  assert.match(resultado.detalhe, /sem falhas/);
  assert.deepEqual(chamadas.map(c => c.label), ['estrutura:validar', 'escrever:c1', 'checks:i1']);
});

test('relatório conserva a última declaração de cada escritor depois da correção seletiva', async () => {
  let rodada = 0;
  const { resultado } = await rodar({ args: ARGS, overrides: {
    'estrutura:validar': () => ESTRUTURA(capitulos(3)),
    'escrever:': ({ label }) => {
      const id = label.split(':')[1];
      return { status: 'concluido', resumo: 'ok', arquivosTocados: [`modulo-1/${id}.html`], baseArquivosTocados: 'curso',
        tempoLeituraMin: rodada + 7, criteriosAtendidos: [id + '-' + rodada] };
    },
    'checks:': () => ++rodada === 1
      ? { verde: false, arquivosAnalisados: 3, falhas: [{ arquivo: 'modulo-1/c2.html', comando: 'links', resumo: 'link' }] }
      : { verde: true, arquivosAnalisados: 3, falhas: [] },
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.capitulos.map(c => [c.tempoLeituraMin, c.criteriosAtendidosDeclarados, c.vezesEscrito]),
    [[7, ['c1-0'], 1], [8, ['c2-1'], 2], [7, ['c3-0'], 1]]);
});

test('escrita concluída sem destino relatado não avança aos checks', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: [] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Escrever');
  assert.match(resultado.detalhe[0].motivo, /arquivosTocados/);
  assert.equal(chamadas.length, 2);
});

test('uma medição parcial, fracionada ou inflada não comprova todos os capítulos', async () => {
  for (const arquivosAnalisados of [1, 11.5, 13, undefined]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      'estrutura:validar': () => ESTRUTURA(capitulos(12)),
      'escrever:': ({ label }) => ({ status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso',
        arquivosTocados: ['modulo-1/' + label.split(':')[1] + '.html'] }),
      'checks:': () => ({ verde: true, arquivosAnalisados, falhas: [] }),
    } });
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.fase, 'Checks');
    assert.match(resultado.detalhe, /12/);
    assert.equal(chamadas.at(-1).label, 'checks:i1');
  }
});

const existentes = (caps, ids) => ({ ...ESTRUTURA(caps), capitulosComArquivoExistente: ids });
const RETOMAR = capitulos(2).map(({ id, arquivo }) => ({ id, arquivo }));

test('retomada completa executa checks e revisão sem despachar escritores', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, retomarCapitulos: RETOMAR }, overrides: {
    'estrutura:validar': () => existentes(capitulos(2), ['c1', 'c2']),
    'checks:': () => ({ verde: true, arquivosAnalisados: 2, falhas: [] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(chamadas.map(c => c.label), ['estrutura:validar', 'checks:i1', 'rev:didatica:i1']);
  assert.ok(resultado.capitulos.every(c => c.retomado && c.vezesEscrito === 0));
});

test('retomada parcial escreve só o capítulo faltante e examina todos', async () => {
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, retomarCapitulos: RETOMAR.slice(0, 1) }, overrides: {
    'estrutura:validar': () => existentes(capitulos(2), ['c1']),
    'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: ['modulo-1/c2.html'], baseArquivosTocados: 'curso' }),
    'checks:': () => ({ verde: true, arquivosAnalisados: 2, falhas: [] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(chamadas.map(c => c.label), ['estrutura:validar', 'escrever:c2', 'checks:i1', 'rev:didatica:i1']);
  assert.match(chamadas[2].prompt, /--arquivo='modulo-1\/c1.html'/);
  assert.deepEqual(resultado.capitulos.map(c => c.vezesEscrito), [0, 1]);
});

test('retomada rejeita declaração inválida, destino trocado, ausente e arquivo existente não declarado', async () => {
  for (const [retomarCapitulos, ids] of [
    [true, []], [[null], []], [[RETOMAR[0], RETOMAR[0]], ['c1']],
    [[{ ...RETOMAR[0], arquivo: 'outro.html' }], ['c1']],
    [[{ ...RETOMAR[0], id: 'outro' }], ['c1']],
    [RETOMAR, ['c1']], [[RETOMAR[0]], ['c1', 'c2']],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, retomarCapitulos }, overrides: {
      'estrutura:validar': () => existentes(capitulos(2), ids),
    } });
    assert.ok(['erro', 'bloqueado'].includes(resultado.status), JSON.stringify(retomarCapitulos));
    assert.ok(chamadas.every(c => c.label === 'estrutura:validar'));
  }
});

test('retomar não autoriza sobrescrever capítulo com falha sem reescrever explícito', async () => {
  for (const autorizado of [false, true]) {
    let rodada = 0;
    const caps = capitulos(2);
    caps[1].reescrever = autorizado;
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, retomarCapitulos: RETOMAR }, overrides: {
      'estrutura:validar': () => existentes(caps, ['c1', 'c2']),
      'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: ['modulo-1/c2.html'], baseArquivosTocados: 'curso' }),
      'checks:': () => ++rodada === 1
        ? { verde: false, arquivosAnalisados: 2, falhas: [{ arquivo: 'modulo-1/c2.html', comando: 'links', resumo: 'link' }] }
        : { verde: true, arquivosAnalisados: 2, falhas: [] },
    } });
    assert.equal(resultado.status, autorizado ? 'verde' : 'escalado');
    assert.deepEqual(chamadas.map(c => c.label).filter(l => l.startsWith('escrever:')), autorizado ? ['escrever:c2'] : []);
    if (!autorizado) assert.match(resultado.acao, /reescrever/);
  }
});

test('revisão na retomada exige concordância entre o id declarado e o arquivo a corrigir', async () => {
  for (const arquivo of ['modulo-1/c1.html', 'modulo-1/c2.html:10']) {
    let rodada = 0;
    const caps = capitulos(2);
    caps[1].reescrever = true;
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, retomarCapitulos: RETOMAR }, overrides: {
      'estrutura:validar': () => existentes(caps, ['c1', 'c2']),
      'checks:': () => ({ verde: true, arquivosAnalisados: 2, falhas: [] }),
      'rev:': () => ({ findings: rodada++ ? [] : [{
        arquivo, capitulo: 'c2', resumo: 'critério ausente', cenario: 'exercício sem instrução',
        severidade: 'bloqueante', confianca: 'confirmado', origem: 'escopo-estrito',
      }] }),
      'escrever:': () => ({ status: 'concluido', resumo: 'ok', arquivosTocados: ['modulo-1/c2.html'], baseArquivosTocados: 'curso' }),
    } });
    const consistente = arquivo.startsWith('modulo-1/c2.html');
    assert.equal(resultado.status, consistente ? 'verde' : 'escalado');
    assert.deepEqual(chamadas.map(c => c.label).filter(l => l.startsWith('escrever:')), consistente ? ['escrever:c2'] : []);
  }
});

test('escritores e revisão L2 usam o mesmo perfil resolvido pelo Bragir', async () => {
  const perfilDeVozPath = './editorial/estilo aprovado.md';
  const { chamadas, resultado } = await rodar({args:{...ARGS,perfil:'balanceado',perfilDeVozPath}});
  assert.equal(resultado.status,'verde');
  for (const prefixo of ['escrever:', 'rev:voz:']) {
    const agentes = chamadas.filter(c=>c.label.startsWith(prefixo));
    assert.ok(agentes.length);
    for (const {prompt} of agentes) {
      assert.ok(prompt.includes(perfilDeVozPath));
      assert.doesNotMatch(prompt, /perfil-de-voz\.md/);
    }
  }
});

test('status do escritor ausente ou inválido interrompe o lote antes dos checks', async () => {
  for (const resposta of [{}, { status: 'ok', arquivosTocados: [] }, { status: 'concluido', arquivosTocados: [null] }]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'escrever:': () => resposta } });
    assert.equal(resultado.status, 'escalado');
    assert.equal(resultado.fase, 'Escrever');
    assert.equal(resultado.detalhe[0].status, 'erro');
    assert.equal(chamadas.length, 2);
  }
});
