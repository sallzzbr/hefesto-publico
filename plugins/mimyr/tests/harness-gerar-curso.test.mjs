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

async function rodar({ args, overrides = {}, atraso = 0, globais = {} }) {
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
  const fn = new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', ...Object.keys(globais), corpoDoScript(FONTE));
  const resultado = await fn(args, agent, parallel, () => {}, () => {}, ...Object.values(globais));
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

test('reescritor recebe só o achado da revisão que é do capítulo dele', async () => {
  const caps = capitulos(2);
  let rodada = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...LIMPO(caps), 'rev:': () => ({ findings: ++rodada === 1 ? [ACHADO(1, 'bloqueante'), ACHADO(2, 'bloqueante')] : [] }),
  } });
  assert.equal(resultado.status, 'verde');
  const segunda = (id) => chamadas.filter((c) => c.label === `escrever:${id}`)[1].prompt;
  assert.match(segunda('c1'), /bloqueante em c1/);
  assert.doesNotMatch(segunda('c1'), /bloqueante em c2/);
  assert.match(segunda('c2'), /bloqueante em c2/);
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

test('caminho relativo dos scripts de check não seleciona o capítulo homônimo do workspace', async () => {
  const caps = [CAP('c1', 'a.html'), CAP('c2', 'curso/a.html')];
  for (const comando of ['corrigir_acentos.py', "python 'scripts/corrigir_acentos.py' curso --dry-run", 'remover_travessao.py', 'checar_svg_overflow']) {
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

// Issue 299 (ci-10 e mimyr-7): regras em código que nenhum caso via rodando.
const PLAUSIVEL = { arquivo: './courses/x/modulo-1/a.html', capitulo: 'c1', resumo: 'o passo 3 não funciona', cenario: 'seguir o exercício', severidade: 'bloqueante', confianca: 'plausivel' };
const rotulos = (chamadas) => chamadas.map((c) => c.label);

test('achado plausível que o confirmador confirma vira reescrita do capítulo', async () => {
  let rodada = 0;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'rev:': () => ({ findings: rodada++ ? [] : [PLAUSIVEL] }),
    'confirmar:': () => ({ real: true, porque: 'o botão do passo 3 não existe' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(rotulos(chamadas), ['estrutura:validar',
    'escrever:c1', 'checks:i1', 'rev:didatica:i1', 'confirmar:i1',
    'escrever:c1', 'checks:i2', 'rev:didatica:i2']);
  assert.match(chamadas.filter((c) => c.label === 'escrever:c1')[1].prompt, /o passo 3 não funciona/);
  assert.deepEqual(resultado.findingsJulgados.map((f) => [f.confirmado, f.porqueVeredito]), [[true, 'o botão do passo 3 não existe']]);
});

test('achado plausível refutado não vira reescrita e fica no relatório com o porquê', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'rev:': () => ({ findings: [PLAUSIVEL] }),
    'confirmar:': () => ({ real: false, porque: 'o botão existe' }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 1);
  assert.deepEqual(rotulos(chamadas), ['estrutura:validar', 'escrever:c1', 'checks:i1', 'rev:didatica:i1', 'confirmar:i1']);
  assert.deepEqual(resultado.findingsJulgados.map((f) => [f.confirmado, f.porqueVeredito]), [[false, 'o botão existe']]);
});

test('confirmador que não responde para o run em vez de descartar o achado', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'rev:': () => ({ findings: [PLAUSIVEL] }),
    'confirmar:': () => null,
  } });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Revisar');
  assert.match(resultado.acao, /o passo 3 não funciona/);
  assert.match(resultado.acao, /resumeFromRunId/);
  assert.equal(rotulos(chamadas).at(-1), 'confirmar:i1');
});

test('com dois capítulos prontos e só um liberado para reescrita, o run para e cita o outro', async () => {
  const caps = capitulos(2);
  caps[0].reescrever = true;
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'estrutura:validar': () => existentes(caps, ['c1', 'c2']),
  } });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Estrutura');
  assert.match(resultado.detalhe, /\bc2\b/);
  assert.doesNotMatch(resultado.detalhe, /\bc1\b/);
  assert.deepEqual(rotulos(chamadas), ['estrutura:validar']);
});

test('estrutura sem resposta, reprovada ou sem capítulos para antes de escrever', async () => {
  for (const [resposta, status, detalhe] of [
    [null, 'erro', /não retornou/],
    [{ ...ESTRUTURA(capitulos(1)), ok: false, motivo: 'c1 sem critério que dê para julgar' }, 'bloqueado', /c1 sem critério/],
    [ESTRUTURA([]), 'bloqueado', /sem capítulos/],
  ]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'estrutura:validar': () => resposta } });
    assert.equal(resultado.status, status);
    assert.equal(resultado.fase, 'Estrutura');
    assert.match(resultado.detalhe, detalhe);
    assert.deepEqual(rotulos(chamadas), ['estrutura:validar']);
  }
});

test('capítulo que nunca passa nos checks é escrito exatamente 3 vezes', async () => {
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'checks:': () => ({ verde: false, arquivosAnalisados: 1, falhas: [{ arquivo: './courses/x/modulo-1/a.html', comando: 'links', resumo: 'link quebrado' }] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Loop');
  assert.match(resultado.detalhe, /^3 iterações/);
  assert.equal(chamadas.filter((c) => c.label === 'escrever:c1').length, 3);
  assert.deepEqual(rotulos(chamadas).filter((l) => l.startsWith('checks:')), ['checks:i1', 'checks:i2', 'checks:i3']);
  assert.deepEqual(resultado.historico.map((h) => h.iteracao), [1, 2, 3]);
});

test('achado não bloqueante não reescreve e chega ao relatório verde', async () => {
  const menor = { ...PLAUSIVEL, resumo: 'exemplo pouco variado', severidade: 'nao-bloqueante' };
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: { 'rev:': () => ({ findings: [menor] }) } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.findingsNaoBloqueantes.map((f) => [f.capitulo, f.resumo, f.lente]), [['c1', 'exemplo pouco variado', 'didatica']]);
  assert.deepEqual(rotulos(chamadas), ['estrutura:validar', 'escrever:c1', 'checks:i1', 'rev:didatica:i1']);
});

test('o mecânico recebe os quatro checks, só dos capítulos do run, e a ordem de não corrigir nada', async () => {
  const { chamadas } = await rodar({ args: { ...ARGS, proibirTravessao: true }, overrides: {
    'estrutura:validar': () => ESTRUTURA(capitulos(2)),
    'escrever:': ({ label }) => ({ status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso', arquivosTocados: [`modulo-1/${label.split(':')[1]}.html`] }),
    'checks:': () => ({ verde: true, arquivosAnalisados: 2, falhas: [] }),
  } });
  const { prompt } = chamadas.find((c) => c.label === 'checks:i1');
  assert.match(prompt, /NÃO corrija nada/);
  const lote = "--arquivo='modulo-1/c1.html' --arquivo='modulo-1/c2.html'";
  const comandos = [...prompt.matchAll(/^ *\d\. '\.venv\/bin\/python' '\/plugin\/scripts\/(\S+)' '\.\/courses\/x' (.+)$/gm)].map((m) => [m[1], m[2]]);
  assert.deepEqual(comandos, [
    ['corrigir_acentos.py', `--dry-run --check ${lote}`],
    ['remover_travessao.py', `--dry-run --check ${lote}`],
    ['checar_svg_overflow.py', lote],
  ]);
  assert.match(prompt, /4\. .*\(\.\/courses\/x\/modulo-1\/c1\.html, \.\/courses\/x\/modulo-1\/c2\.html\): todo href relativo resolve/);
  assert.match(prompt, /\{\{\.\.\.\}\}[\s\S]*PAGE_NUMBER/);
});

test('travessão entra no pedido só quando a skill diz que a voz proíbe', async () => {
  for (const [args, entra, avisa] of [
    [{ proibirTravessao: true }, true, false],
    [{ proibirTravessao: false }, false, false],
    [{}, false, true],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, ...args } });
    const { prompt } = chamadas.find((c) => c.label === 'checks:i1');
    const caso = JSON.stringify(args);
    assert.equal(resultado.status, 'verde', caso);
    assert.equal(/remover_travessao\.py/.test(prompt), entra, caso);
    assert.doesNotMatch(prompt, /perfil/i, 'o mecânico não decide pelo perfil: não o recebe');
    // Sem a decisão da skill, o check que não rodou aparece no relatório.
    assert.equal(resultado.avisos.some((a) => /proibirTravessao/.test(a)), avisa, caso);
  }
  for (const proibirTravessao of ['sim', 'false', 1, []]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, proibirTravessao } });
    assert.equal(resultado.status, 'erro');
    assert.match(resultado.detalhe, /proibirTravessao/);
    assert.equal(chamadas.length, 0);
  }
});

test('página antiga com problema vira aviso e três capítulos limpos fecham verde', async () => {
  const avisos = ['modulo-0/antiga.html: 2 travessões', 'modulo-0/antiga.html: 1 diagrama estourado'];
  const { resultado, chamadas } = await rodar({ args: { ...ARGS, proibirTravessao: true }, overrides: {
    'estrutura:validar': () => ESTRUTURA(capitulos(3)),
    'escrever:': ({ label }) => ({ status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso', arquivosTocados: [`modulo-1/${label.split(':')[1]}.html`] }),
    'checks:': () => ({ verde: true, arquivosAnalisados: 3, falhas: [], avisos }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 1);
  assert.deepEqual(resultado.checks.avisos, avisos);
  const { prompt } = chamadas.find((c) => c.label === 'checks:i1');
  assert.match(prompt, /avisos[\s\S]*sem falha nem\s+reescrita/);
});

test('palavras já conferidas chegam ao corretor; lista inválida morre antes dos agentes', async () => {
  const { chamadas } = await rodar({ args: { ...ARGS, palavrasConferidas: ['copia', 'más'] } });
  assert.match(chamadas.find((c) => c.label === 'checks:i1').prompt,
    /corrigir_acentos\.py' '\.\/courses\/x' --dry-run --check --ignorar='copia,más' --arquivo='modulo-1\/a\.html'/);
  for (const palavrasConferidas of ['copia', [''], ['duas palavras'], ["a'; rm"], [3]]) {
    const { resultado, chamadas: nenhuma } = await rodar({ args: { ...ARGS, palavrasConferidas } });
    assert.equal(resultado.status, 'erro', JSON.stringify(palavrasConferidas));
    assert.match(resultado.detalhe, /palavrasConferidas/);
    assert.equal(nenhuma.length, 0);
  }
});

test('o escritor confere o diagrama só no próprio capítulo', async () => {
  const { chamadas } = await rodar({ args: ARGS });
  assert.match(chamadas.find((c) => c.label === 'escrever:c1').prompt,
    /checar_svg_overflow\.py' '\.\/courses\/x' --arquivo='modulo-1\/a\.html'/);
});

const navegacoes = (chamadas) => Object.fromEntries(chamadas.filter((c) => c.label.startsWith('escrever:'))
  .map((c) => [c.label.split(':')[1], /Navegação: .+/.exec(c.prompt)[0]]));
const ESCREVE = (caps) => ({ label }) => ({ status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso', arquivosTocados: [caps.find((c) => c.id === label.split(':')[1]).arquivo] });
const LIMPO = (caps) => ({ 'estrutura:validar': () => ESTRUTURA(caps), 'escrever:': ESCREVE(caps), 'checks:': () => ({ verde: true, arquivosAnalisados: caps.length, falhas: [] }) });

test('página e links anterior/próximo contam dentro do módulo', async () => {
  const caps = [CAP('a', 'modulo-1/a.html'), CAP('b', 'modulo-1/b.html'), CAP('c', 'modulo-2/c.html')];
  const { chamadas } = await rodar({ args: ARGS, overrides: LIMPO(caps) });
  assert.deepEqual(navegacoes(chamadas), {
    a: 'Navegação: página 1 de 2 do módulo, próxima "Cap b" (modulo-1/b.html).',
    b: 'Navegação: página 2 de 2 do módulo, anterior "Cap a" (modulo-1/a.html).',
    c: 'Navegação: página 1 de 1 do módulo.',
  });
});

test('run parcial conta as páginas que o módulo já tem, na ordem do índice', async () => {
  const caps = [CAP('n4', 'modulo-3/quatro.html'), CAP('n2', 'modulo-3/dois.html')];
  const paginasDosModulos = [
    ['modulo-3/index.html', 'Módulo 3'], ['modulo-3/um.html', 'Um'], ['./modulo-3/dois.html', 'Rótulo do índice'], ['modulo-3/tres.html', 'Três'],
    ['modulo-3/quatro.html', 'Quatro'], ['modulo-3/tres.html', 'Três de novo'], ['modulo-4/outro.html', 'Outro módulo'],
  ].map(([arquivo, titulo]) => ({ arquivo, titulo }));
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...LIMPO(caps), 'estrutura:validar': () => ({ ...ESTRUTURA(caps), paginasDosModulos }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(navegacoes(chamadas), {
    n4: 'Navegação: página 4 de 4 do módulo, anterior "Três" (modulo-3/tres.html).',
    n2: 'Navegação: página 2 de 4 do módulo, anterior "Um" (modulo-3/um.html), próxima "Três" (modulo-3/tres.html).',
  });
  // Aqui a estrutura traz o quatro antes do dois: só o índice sabe onde cada um entra no módulo.
  assert.ok(!resultado.avisos.some((a) => /não lista/.test(a)));
  assert.ok(resultado.avisos.some((a) => /modulo-3\/ .*outra ordem/.test(a)));
  const estrutura = chamadas.find((c) => c.label === 'estrutura:validar');
  assert.match(estrutura.prompt, /paginasDosModulos[\s\S]*index\.html/);
  assert.ok(estrutura.opts.schema.properties.paginasDosModulos);
});

test('run que cobre o módulo inteiro segue a ordem aprovada, mesmo com o índice antigo', async () => {
  const caps = [CAP('a', 'modulo-1/a.html'), CAP('c', 'modulo-1/c.html'), CAP('b', 'modulo-1/b.html')];
  const pagina = (n) => ({ arquivo: `modulo-1/${n}.html`, titulo: `Cap ${n}` });
  for (const [indice, aviso] of [[['a', 'b', 'c'], /modulo-1\/ .*outra ordem/], [['a', 'b'], /não lista: modulo-1\/c\.html/], [['a', 'c', 'b'], null]]) {
    const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
      ...LIMPO(caps), 'estrutura:validar': () => ({ ...ESTRUTURA(caps), paginasDosModulos: indice.map(pagina) }),
    } });
    assert.deepEqual(navegacoes(chamadas), {
      a: 'Navegação: página 1 de 3 do módulo, próxima "Cap c" (modulo-1/c.html).',
      c: 'Navegação: página 2 de 3 do módulo, anterior "Cap a" (modulo-1/a.html), próxima "Cap b" (modulo-1/b.html).',
      b: 'Navegação: página 3 de 3 do módulo, anterior "Cap c" (modulo-1/c.html).',
    });
    const sobreIndice = resultado.avisos.filter((a) => /índice/.test(a));
    assert.equal(sobreIndice.length, aviso ? 1 : 0, sobreIndice.join());
    if (aviso) assert.match(sobreIndice[0], aviso);
  }
});

test('capítulo fora do índice do módulo entra no fim da contagem e o relatório avisa', async () => {
  const caps = [CAP('n2', 'modulo-3/dois.html')];
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    ...LIMPO(caps), 'estrutura:validar': () => ({ ...ESTRUTURA(caps), paginasDosModulos: [{ arquivo: 'modulo-3/um.html', titulo: 'Um' }] }),
  } });
  assert.equal(navegacoes(chamadas).n2, 'Navegação: página 2 de 2 do módulo, anterior "Um" (modulo-3/um.html).');
  assert.ok(resultado.avisos.some((a) => /modulo-3\/dois\.html/.test(a) && /índice do módulo/.test(a)));
});

// Achados de lente usados nos casos de relato por capítulo.
const ACHADO = (n, severidade, confianca = 'confirmado') => ({ arquivo: `./courses/x/modulo-1/c${n}.html`, capitulo: `c${n}`, resumo: `${severidade} em c${n}`, cenario: 'x', severidade, confianca });
const resumos = (resultado) => Object.fromEntries(resultado.capitulos.map((c) => [c.id, [c.escrito, c.achados.map((a) => a.resumo)]]));

test('capítulo bloqueado: o relato diz quais dos outros ficaram prontos', async () => {
  const caps = capitulos(6);
  const { resultado } = await rodar({ args: { ...ARGS, perfil: 'balanceado' }, overrides: {
    ...LIMPO(caps),
    'escrever:': (opts) => (opts.label === 'escrever:c3' ? { status: 'bloqueado', resumo: '', motivo: 'fonte ausente', arquivosTocados: [] } : ESCREVE(caps)(opts)),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Escrever');
  assert.deepEqual(resultado.capitulos.map((c) => [c.id, c.arquivo, c.escrito, c.vezesEscrito]), caps.map((c) => (
    [c.id, `./courses/x/${c.arquivo}`, c.id !== 'c3', c.id === 'c3' ? 0 : 1])));
});

test('bloqueio na segunda rodada não apaga o que a revisão já tinha achado', async () => {
  const caps = capitulos(3);
  let escritas = 0;
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...LIMPO(caps),
    'escrever:': (opts) => (++escritas > 3 ? { status: 'bloqueado', resumo: '', motivo: 'fonte ausente', arquivosTocados: [] } : ESCREVE(caps)(opts)),
    'rev:': () => ({ findings: [ACHADO(1, 'nao-bloqueante'), ACHADO(2, 'bloqueante')] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.iteracao, 2);
  // c2 continua no disco com o texto da primeira rodada, e com o defeito dela.
  assert.deepEqual(resumos(resultado), { c1: [true, ['nao-bloqueante em c1']], c2: [true, ['bloqueante em c2']], c3: [true, []] });
  assert.deepEqual(resultado.capitulos[1].achados.map((a) => [a.iteracao, a.lente, a.severidade]), [[1, 'didatica', 'bloqueante']]);
});

test('aviso de capítulo que não foi reescrito continua no relatório verde, sem repetir', async () => {
  const caps = capitulos(2);
  let rodada = 0;
  const semCapitulo = { arquivo: './courses/x/estrutura.md', resumo: 'progressão apressada', cenario: 'x', severidade: 'nao-bloqueante', confianca: 'confirmado' };
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...LIMPO(caps),
    'rev:': () => ({ findings: ++rodada === 1
      ? [ACHADO(1, 'bloqueante'), ACHADO(1, 'nao-bloqueante'), ACHADO(2, 'nao-bloqueante'), semCapitulo]
      : [ACHADO(2, 'nao-bloqueante')] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.equal(resultado.iteracoes, 2);
  // c1 foi reescrito: os achados do texto antigo saem com ele.
  assert.deepEqual(resumos(resultado), { c1: [true, []], c2: [true, ['nao-bloqueante em c2']] });
  assert.deepEqual(resultado.findingsNaoBloqueantes.map((f) => f.resumo).sort(), ['nao-bloqueante em c2', 'progressão apressada']);
  assert.deepEqual(resultado.achadosSemCapitulo.map((f) => f.resumo), ['progressão apressada']);
});

test('achado plausível refutado sai da lista do capítulo; falha de check entra', async () => {
  const caps = capitulos(2);
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...LIMPO(caps),
    'checks:': () => ({ verde: false, arquivosAnalisados: 2, falhas: [{ comando: 'links', arquivo: './courses/x/modulo-1/c1.html', resumo: 'link quebrado' }] }),
    'rev:': () => ({ findings: [ACHADO(2, 'bloqueante', 'plausivel')] }),
    'confirmar:': () => ({ real: false, porque: 'não reproduz' }),
  } });
  assert.equal(resultado.fase, 'Loop');
  assert.deepEqual(resumos(resultado), { c1: [true, ['link quebrado']], c2: [true, []] });
});

test('mesmo resumo em outra linha é outro achado; igual em rodada seguinte não repete', async () => {
  const caps = capitulos(2);
  const nota = (linha) => ({ ...ACHADO(2, 'nao-bloqueante'), linha });
  let rodada = 0;
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...LIMPO(caps),
    'rev:': () => ({ findings: ++rodada === 1 ? [nota(3), nota(9), ACHADO(1, 'bloqueante')] : [nota(9)] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.capitulos[1].achados.map((a) => [a.linha, a.iteracao]), [[3, 1], [9, 2]]);
});

test('achados parecidos do mesmo capítulo não viram um só', async () => {
  const caps = capitulos(2);
  const nota = ACHADO(2, 'nao-bloqueante');
  for (const [caso, args, findings, esperado] of [
    ['outro resumo', {}, [nota, { ...nota, resumo: 'exercício sem gabarito' }], 2],
    ['outro cenário', {}, [{ ...nota, cenario: 'critério 2' }, { ...nota, cenario: 'critério 3' }], 2],
    // O plausível é refutado e sai; o aviso igual a ele fica.
    ['outra severidade', {}, [nota, { ...nota, severidade: 'bloqueante', confianca: 'plausivel' }], 1],
    ['outra lente', { perfil: 'balanceado' }, [nota], 2],
  ]) {
    const { resultado } = await rodar({ args: { ...ARGS, ...args }, overrides: { ...LIMPO(caps), 'rev:': () => ({ findings }) } });
    assert.equal(resultado.status, 'verde', caso);
    assert.equal(resultado.capitulos[1].achados.length, esperado, caso);
  }
  // Fora dos capítulos, o que separa um do outro é o arquivo ou o check.
  const falha = (comando, arquivo) => ({ comando, arquivo: `./courses/x/${arquivo}`, resumo: 'não passou' });
  const falhas = [falha('links', 'index.html'), falha('links', 'modulo-1/index.html'), falha('placeholder', 'index.html')];
  const { resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps), 'checks:': () => ({ verde: false, arquivosAnalisados: 2, falhas }) } });
  assert.equal(resultado.achadosSemCapitulo.length, 3);
});

test('achado com id de um capítulo e arquivo de outro não some quando um deles é reescrito', async () => {
  const caps = capitulos(2);
  let rodada = 0;
  const { resultado } = await rodar({ args: ARGS, overrides: {
    ...LIMPO(caps), 'rev:': () => ({ findings: ++rodada === 1 ? [{ ...ACHADO(1, 'nao-bloqueante'), capitulo: 'c2' }, ACHADO(2, 'bloqueante')] : [] }),
  } });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.achadosSemCapitulo.map((f) => f.resumo), ['nao-bloqueante em c1']);
  assert.deepEqual(resultado.findingsNaoBloqueantes.map((f) => f.resumo), ['nao-bloqueante em c1']);
});

test('escopo violado aparece no capítulo mesmo quando o run para antes da revisão', async () => {
  const caps = capitulos(3);
  const fora = { status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso', arquivosTocados: ['modulo-1/c2.html', 'modulo-1/index.html'] };
  const bloqueio = { status: 'bloqueado', resumo: '', motivo: 'fonte ausente', arquivosTocados: [] };
  for (const [caso, c1, checks] of [['outro capítulo bloqueou', bloqueio], ['outro escritor caiu', null], ['checks sem resposta', undefined, () => null]]) {
    const { resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps), ...(checks ? { 'checks:': checks } : {}),
      'escrever:': (opts) => (opts.label === 'escrever:c2' ? fora : opts.label === 'escrever:c1' && c1 !== undefined ? c1 : ESCREVE(caps)(opts)) } });
    assert.notEqual(resultado.status, 'verde', caso);
    const [primeiro, segundo, terceiro] = resultado.capitulos.map((c) => c.achados);
    assert.deepEqual([primeiro, terceiro], [[], []], caso);
    assert.equal(segundo.length, 1, caso);
    assert.match(segundo[0].resumo, /escopo estrito/, caso);
    assert.match(segundo[0].arquivo, /modulo-1\/index\.html/, caso);
  }
});

test('capítulo gravado em outro lugar não sai como escrito', async () => {
  const caps = capitulos(2);
  // A partir da raiz do workspace, e não do curso: no destino do capítulo não há arquivo novo.
  const errado = { status: 'concluido', resumo: 'ok', arquivosTocados: ['modulo-1/c2.html'] };
  let { resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps), 'checks:': () => ({ verde: false, arquivosAnalisados: 0, falhas: [] }),
    'escrever:': (opts) => (opts.label === 'escrever:c2' ? errado : ESCREVE(caps)(opts)) } });
  assert.deepEqual(resultado.capitulos.map((c) => [c.escrito, c.vezesEscrito]), [[true, 1], [false, 0]]);
  assert.match(resultado.capitulos[1].achados[0].resumo, /escopo estrito/);

  // Na reescrita, o texto antigo continua no lugar, com o que a revisão achou nele.
  let escritas = 0; let rodada = 0;
  ({ resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps),
    'escrever:': (opts) => (++escritas > 2 ? errado : ESCREVE(caps)(opts)), 'rev:': () => ({ findings: ++rodada === 1 ? [ACHADO(2, 'bloqueante')] : [] }) } }));
  assert.equal(resultado.fase, 'Loop');
  assert.match(resultado.acao, /palavrasConferidas/);
  assert.deepEqual(resultado.capitulos[1].achados.map((a) => a.resumo.split(':')[0]), ['bloqueante em c2', 'escopo estrito violado']);
  assert.equal(resultado.capitulos[1].vezesEscrito, 1);
});

test('no Codex, agente que cai deixa o relato do que ficou pronto e do que a revisão achou', async () => {
  // Lá o bridge encerra o run sem devolver a vez ao harness: vale a última entrega de registrarContinuacao.
  const caps = capitulos(3);
  const cai = () => new Promise(() => {});
  const ultima = async (overrides, args = {}) => {
    const entregas = [];
    rodar({ args: { ...ARGS, perfil: 'balanceado', ...args }, overrides: { ...LIMPO(caps), ...overrides },
      globais: { registrarContinuacao: (r) => entregas.push(structuredClone(r)) } });
    await new Promise(setImmediate);
    return entregas.at(-1);
  };
  let relato = await ultima({ 'escrever:': (opts) => (opts.label === 'escrever:c3' ? cai() : ESCREVE(caps)(opts)) });
  assert.deepEqual(resumos(relato), { c1: [true, []], c2: [true, []], c3: [false, []] });
  // Os tiers do harness são do Claude: o bridge é quem sabe o que rodou.
  assert.ok(!('modelos' in relato) && !('fallbacks' in relato));

  const revisao = { 'rev:': ({ label }) => ({ findings: label.startsWith('rev:didatica') ? [ACHADO(1, 'bloqueante'), ACHADO(2, 'nao-bloqueante')] : [] }) };
  let escritas = 0;
  relato = await ultima({ ...revisao, 'escrever:': (opts) => (++escritas > 3 ? cai() : ESCREVE(caps)(opts)) });
  assert.deepEqual(resumos(relato), { c1: [true, ['bloqueante em c1']], c2: [true, ['nao-bloqueante em c2']], c3: [true, []] });
  assert.deepEqual(relato.capitulos.map((c) => c.revisado), [false, true, true], 'c1 estava sendo reescrito');

  relato = await ultima({ 'rev:': (opts) => (opts.label.startsWith('rev:voz') ? cai() : revisao['rev:'](opts)) });
  assert.deepEqual(resumos(relato).c2, [true, ['nao-bloqueante em c2']]);
  assert.equal(await ultima({ 'estrutura:validar': cai }), undefined, 'sem estrutura não há capítulo a relatar');
});

test('revisado diz se o texto atual passou pelos checks e pelas lentes', async () => {
  const caps = capitulos(3);
  const revisados = (resultado) => resultado.capitulos.map((c) => c.revisado);
  // Parou na primeira escrita: c1 está pronto no disco, mas ninguém conferiu.
  let { resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps),
    'escrever:': (opts) => (opts.label === 'escrever:c2' ? { status: 'bloqueado', resumo: '', arquivosTocados: [] } : ESCREVE(caps)(opts)) } });
  assert.deepEqual(revisados(resultado), [false, false, false]);
  // Na segunda rodada c1 foi reescrito e c2 bloqueou: só c2 e c3 têm o texto que a revisão leu.
  let escritas = 0;
  ({ resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps),
    'escrever:': (opts) => (++escritas > 3 && opts.label === 'escrever:c2' ? { status: 'bloqueado', resumo: '', arquivosTocados: [] } : ESCREVE(caps)(opts)),
    'rev:': () => ({ findings: [ACHADO(1, 'bloqueante'), ACHADO(2, 'bloqueante')] }) } }));
  assert.deepEqual(revisados(resultado), [false, true, true]);
  assert.deepEqual(resumos(resultado), { c1: [true, []], c2: [true, ['bloqueante em c2']], c3: [true, []] });
  // Bloqueou, mas diz que mexeu no arquivo: o texto revisado já não é o do disco.
  escritas = 0;
  ({ resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps),
    'escrever:': (opts) => (++escritas > 3 ? { status: 'bloqueado', resumo: '', motivo: 'parou no meio', arquivosTocados: ['./courses/x/modulo-1/c1.html'] } : ESCREVE(caps)(opts)),
    'rev:': () => ({ findings: [ACHADO(1, 'bloqueante')] }) } }));
  assert.deepEqual(revisados(resultado), [false, true, true]);
  // Escrita que parou no meio não conta: valem a da primeira rodada e o achado dela.
  assert.equal(resultado.capitulos[0].vezesEscrito, 1);
  assert.deepEqual(resumos(resultado).c1, [true, ['bloqueante em c1']]);
  // Sem resposta na reescrita, o arquivo pode ter mudado: ninguém leu o que está no disco.
  escritas = 0;
  ({ resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps),
    'escrever:': (opts) => (++escritas > 3 ? null : ESCREVE(caps)(opts)), 'rev:': () => ({ findings: [ACHADO(1, 'bloqueante')] }) } }));
  assert.equal(resultado.fase, 'Escrever');
  assert.deepEqual(revisados(resultado), [false, true, true]);
  assert.deepEqual(resumos(resultado).c1, [true, ['bloqueante em c1']]);
  // O escritor de c1 diz que mexeu também em c2: o que a revisão leu em c2 já não é o que está no disco.
  escritas = 0;
  ({ resultado } = await rodar({ args: ARGS, overrides: { ...LIMPO(caps),
    'escrever:': (opts) => (++escritas > 3 ? { status: 'concluido', resumo: 'ok', arquivosTocados: caps.slice(0, 2).map((c) => `./courses/x/${c.arquivo}`) } : ESCREVE(caps)(opts)),
    'checks:': (opts) => (escritas > 3 ? null : LIMPO(caps)['checks:'](opts)), 'rev:': () => ({ findings: [ACHADO(1, 'bloqueante')] }) } }));
  assert.equal(resultado.fase, 'Checks');
  assert.deepEqual(revisados(resultado), [false, false, true]);
  // Uma das três lentes caiu: a revisão do perfil não terminou.
  ({ resultado } = await rodar({ args: { ...ARGS, perfil: 'maximo' }, overrides: { ...LIMPO(caps),
    'rev:': ({ label }) => (label.startsWith('rev:voz') ? null : { findings: [ACHADO(3, 'nao-bloqueante')] }) } }));
  assert.equal(resultado.status, 'erro');
  assert.deepEqual(revisados(resultado), [false, false, false]);
  assert.deepEqual(resumos(resultado).c3, [true, ['nao-bloqueante em c3']]);
  ({ resultado } = await rodar({ args: ARGS, overrides: LIMPO(caps) }));
  assert.deepEqual(revisados(resultado), [true, true, true]);
});

test('retomada com o par trocado não conta o capítulo como escrito', async () => {
  const caps = capitulos(2);
  const { resultado } = await rodar({ args: { ...ARGS, retomarCapitulos: [{ id: 'c1', arquivo: 'modulo-1/outro.html' }, RETOMAR[1]] },
    overrides: { ...LIMPO(caps), 'estrutura:validar': () => existentes(caps, ['c1', 'c2']) } });
  assert.equal(resultado.status, 'bloqueado');
  assert.deepEqual(resultado.capitulos.map((c) => [c.retomado, c.escrito]), [[false, false], [true, true]]);
});

test('todo desfecho depois da estrutura lista cada capítulo, escrito ou não, com os achados', async () => {
  const caps = capitulos(2);
  const falha = (arquivo) => () => ({ verde: false, arquivosAnalisados: 2, falhas: [{ comando: 'links', arquivo, resumo: 'link quebrado' }] });
  const nao = [false, []]; const sim = [true, []];
  for (const [caso, args, overrides, status, fase, esperado] of [
    ['retomada sem arquivo', { retomarCapitulos: RETOMAR }, {}, 'bloqueado', 'Estrutura', { c1: nao, c2: nao }],
    ['arquivo existente sem autorização', {}, { 'estrutura:validar': () => existentes(caps, ['c1']) }, 'bloqueado', 'Estrutura', { c1: nao, c2: nao }],
    ['escritor sem resposta', {}, { 'escrever:': () => null }, 'escalado', 'Escrever', { c1: nao, c2: nao }],
    ['checks sem resposta', {}, { 'checks:': () => null }, 'erro', 'Checks', { c1: sim, c2: sim }],
    ['checks cegos', {}, { 'checks:': () => ({ verde: true, arquivosAnalisados: 0, falhas: [] }) }, 'erro', 'Checks', { c1: sim, c2: sim }],
    ['checks parciais', {}, { 'checks:': () => ({ ...falha('./courses/x/modulo-1/c2.html')(), arquivosAnalisados: 1 }) }, 'erro', 'Checks', { c1: sim, c2: [true, ['link quebrado']] }],
    ['falha fora do run', {}, { 'checks:': () => ({ verde: false, arquivosAnalisados: 2, falhas: [
      { comando: 'links', arquivo: './courses/x/index.html', resumo: 'shell' }, { comando: 'links', arquivo: './courses/x/modulo-1/c2.html', resumo: 'link quebrado' }] }) },
    'escalado', 'Checks', { c1: sim, c2: [true, ['link quebrado']] }],
    ['lente sem resposta', {}, { 'rev:': () => null }, 'erro', 'Revisar', { c1: sim, c2: sim }],
    ['confirmador sem resposta', {}, { 'rev:': () => ({ findings: [ACHADO(1, 'bloqueante', 'plausivel')] }), 'confirmar:': () => null },
      'erro', 'Revisar', { c1: [true, ['bloqueante em c1']], c2: sim }],
    ['achado sem capítulo', {}, { 'rev:': () => ({ findings: [ACHADO(1, 'nao-bloqueante'), { ...ACHADO(9, 'bloqueante'), capitulo: undefined }] }) },
      'escalado', 'Revisar', { c1: [true, ['nao-bloqueante em c1']], c2: sim }],
    ['retomado com falha e sem autorização', { retomarCapitulos: RETOMAR }, { 'estrutura:validar': () => existentes(caps, ['c1', 'c2']), 'checks:': falha('./courses/x/modulo-1/c1.html') },
      'escalado', 'Revisar', { c1: [true, ['link quebrado']], c2: sim }],
    ['teto de rodadas', {}, { 'checks:': falha('./courses/x/modulo-1/c2.html') }, 'escalado', 'Loop', { c1: sim, c2: [true, ['link quebrado']] }],
    ['verde', {}, {}, 'verde', undefined, { c1: sim, c2: sim }],
  ]) {
    const { resultado } = await rodar({ args: { ...ARGS, ...args }, overrides: { ...LIMPO(caps), ...overrides } });
    assert.deepEqual([resultado.status, resultado.fase], [status, fase], caso);
    assert.deepEqual(resumos(resultado), esperado, caso);
    assert.deepEqual(resultado.capitulos.map((c) => c.arquivo), caps.map((c) => `./courses/x/${c.arquivo}`), caso);
    assert.ok(Array.isArray(resultado.avisos) && resultado.modelos && Array.isArray(resultado.fallbacks), caso);
  }
  // Saída nova que devolva um objeto por fora do relato comum reabre o defeito.
  assert.doesNotMatch(FONTE.slice(FONTE.indexOf('const desfecho = ')), /return \{\s*status:/);
});
