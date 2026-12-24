// Controladores reais e fixtures das suítes Claude existentes, transportadas pelo bridge.
// Não executa modelos, comandos de workspace, conectores ou geração de imagem.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { iniciar, proximo, responder } from '../runtime/bridge.mjs';
import { estimar, revisaoHarness } from '../plugins/odin/shared/skills/dev-loop/scripts/preflight-loop.mjs';

import { argsComOrigemFixture, preflightDaFixture, DEFAULTS as odinFixtures } from '../../plugins/odin/tests/support/fixtures-harness.mjs';
import { DEFAULTS as mimyrFixtures } from '../../plugins/mimyr/tests/support/fixtures-harness.mjs';
import { CRITICA, DEFAULTS as hermesFixtures } from '../../plugins/hermes/tests/support/fixtures-harness.mjs';

const CODEX = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixturesPorPlugin = { odin: odinFixtures, mimyr: mimyrFixtures, hermes: hermesFixtures };

async function completar(t, { plugin, args, overrides = {}, identidades = false }) {
  const dir = mkdtempSync(join(tmpdir(), `codex-controller-${plugin}-`));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pacote = join(CODEX, 'plugins', plugin);
  const run = join(dir, 'run');
  const fixtures = { ...fixturesPorPlugin[plugin], ...overrides };
  const chamadas = [];
  const idsRespondidos = new Set();
  const qualityPaths = new Set([args.specPath]);
  let saida = await iniciar(pacote, run, plugin === 'odin' ? argsComOrigemFixture(args) : args);
  while (saida.status === 'aguardando') {
    assert.ok(chamadas.length < 100, 'replay não convergiu em 100 respostas de fixture');
    assert.ok(saida.solicitacoes.length > 0, 'aguardando sem solicitação');
    // Responde o último pedido para exercitar ordem inversa nos lotes paralelos.
    const pedido = saida.solicitacoes.at(-1);
    assert.ok(!idsRespondidos.has(pedido.id), `pedido já respondido reapareceu: ${pedido.label}`);
    const chave = Object.keys(fixtures).find(k => pedido.label === k || (k.endsWith(':') && pedido.label.startsWith(k)));
    assert.ok(chave, `fixture ausente para ${pedido.label}`);
    let resultado = fixtures[chave](pedido);
    if (plugin === 'odin' && pedido.label === 'spec:ids') resultado = preflightDaFixture(resultado, pedido.prompt);
    if (plugin === 'odin') {
      if (pedido.label === 'spec:ids') {
        for (const check of resultado.quality.checks) for (const path of check.paths) qualityPaths.add(path);
      }
      if (pedido.label === 'tdd:portao') {
        for (const item of resultado.testes) qualityPaths.add(item.path);
        for (const path of resultado.apoio || []) qualityPaths.add(path);
      }
      if (pedido.label.startsWith('impl:')) for (const path of resultado.arquivosTocados || []) qualityPaths.add(path);
      if (pedido.label.startsWith('validar:') && !Object.hasOwn(overrides, chave)) {
        resultado.qualityInventory = { ...resultado.qualityInventory,
          files: [...qualityPaths].map(path => ({ path, lines: 12, bytes: 240, status: 'text' })) };
      }
    }
    chamadas.push(pedido);
    idsRespondidos.add(pedido.id);
    saida = await responder(pacote, run, pedido.id, {
      resultado, modeloEfetivo: 'fixture-sem-modelo',
      ...(identidades ? { agenteId: 'executor-fixture:' + pedido.papel } : {}),
    });
  }
  assert.equal(saida.status, 'concluido');
  assert.deepEqual(await proximo(pacote, run), saida, 'retomada terminal deve preservar o relatório');
  assert.equal(saida.resultado.modelos.runtime, 'codex');
  assert.equal(saida.resultado.modelos.execucoes.length, chamadas.length);
  assert.ok(saida.resultado.modelos.execucoes.every(e => e.modelo === 'fixture-sem-modelo'));
  if (plugin === 'odin') {
    const { agentes, duracaoMs } = saida.resultado.numeros;
    const porFase = {};
    for (const c of chamadas) porFase[c.fase] = (porFase[c.fase] || 0) + 1;
    assert.equal(agentes.chamadas, chamadas.length);
    assert.deepEqual(agentes.porFase, porFase);
    assert.equal(agentes.agentesDistintos, identidades ? new Set(chamadas.map(c => c.papel)).size : null);
    assert.ok(Number.isFinite(duracaoMs) && duracaoMs >= 0);
    assert.deepEqual(saida.resultado.harness, {
      revisao: revisaoHarness(readFileSync(join(pacote, 'shared/skills/dev-loop/harness/loop.mjs'), 'utf8')).revisao,
      versaoPlugin: JSON.parse(readFileSync(join(pacote, '.codex-plugin/plugin.json'))).version,
    });
  }
  return { resultado: saida.resultado, chamadas };
}

const DATA = '2026-09-06';

test('Odin real: SPEC → TDD → implementação → auditoria → três lentes → verde via replay', async t => {
  const { resultado, chamadas } = await completar(t, {
    plugin: 'odin',
    identidades: true,
    args: {
      workspaceRoot: '/workspace', scriptsDir: '/plugin/scripts', specPath: 'spec.md', branch: 'feat/x', perfil: 'maximo', validacoes: ['npm test'], hoje: DATA,
      execucaoCodex: { papeis: { 'odin:mecanico': { modelo: 'gpt-5.6-luna', effort: 'medium' } } },
    },
  });
  assert.equal(resultado.status, 'verde');
  // 3.0.4: as duas medições cedo (`spec:inventario` e `tdd:inventario`) entram em todo run;
  // 3.1.0: o perfil máximo acrescenta a medição `mutar:medir` da fase Mutar.
  const custo = estimar({ perfil: 'maximo', unidades: 1, iteracoes: 1, testesExecutaveis: true });
  assert.equal(custo.piso, 12);
  assert.equal(custo.chamadasAoFecharNaIteracao, 13);
  assert.equal(chamadas.length, custo.chamadasAoFecharNaIteracao);
  assert.equal(chamadas.filter(c => c.label === 'mutar:medir:i1').length, 1);
  for (const label of ['spec:inventario', 'tdd:vermelho', 'tdd:inventario', 'validar:i1', 'mutar:medir:i1']) {
    const pedido = chamadas.find(c => c.label === label);
    assert.equal(pedido.papel, 'odin:mecanico', label);
    assert.equal(pedido.modeloSolicitado, 'gpt-5.6-luna', label);
    assert.equal(pedido.effort, 'medium', label);
  }
  assert.deepEqual(chamadas.slice(0, 6).map(c => c.label), ['spec:ids', 'spec:validar', 'spec:inventario', 'tdd:portao', 'tdd:vermelho', 'tdd:inventario']);
  assert.equal(chamadas.filter(c => c.label.startsWith('rev:')).length, 3);
  assert.ok(chamadas.some(c => c.label.startsWith('ponytail:')));
});

for (const [perfil, esperado] of [['economico', 10], ['balanceado', 12]]) {
  test('Odin via bridge fecha no cenário previsto do perfil ' + perfil, async t => {
    const { resultado, chamadas } = await completar(t, {
      plugin: 'odin',
      args: { workspaceRoot: '/workspace', scriptsDir: '/plugin/scripts', specPath: 'spec.md', branch: 'feat/x', perfil, hoje: DATA },
    });
    const custo = estimar({ perfil, unidades: 1, iteracoes: 1, testesExecutaveis: true });
    assert.equal(resultado.status, 'verde');
    assert.deepEqual(chamadas.slice(0, custo.fixas.length).map(c => c.label), custo.fixas);
    assert.equal(chamadas.length, esperado);
    assert.equal(custo.chamadasAoFecharNaIteracao, esperado);
  });
}

test('Odin via bridge preserva a telemetria do erro operacional no replay', async t => {
  const config = {
    plugin: 'odin',
    args: { workspaceRoot: '/workspace', scriptsDir: '/plugin/scripts', specPath: 'spec.md', branch: 'feat/x', perfil: 'economico', hoje: DATA },
  };
  const { pacote, run, pedido } = await ateSolicitacao(t, config, 'spec:ids');
  const saida = await responder(pacote, run, pedido.id, { erro: 'executor de fixture interrompido' });
  assert.equal(saida.resultado.status, 'erro');
  assert.deepEqual(saida.resultado.numeros.agentes, {
    chamadas: 1, porFase: { Spec: 1 }, porPapel: { mecanico: 1 }, porChamada: { 'spec:ids': 1 }, agentesDistintos: null, interrompidosSemResposta: 0,
  });
  assert.ok(Number.isFinite(saida.resultado.numeros.duracaoMs));
  assert.deepEqual(await proximo(pacote, run), saida);
});

test('Odin via bridge recolhe nota do inventário uma vez e preserva a recusa literal por dois-pontos', async t => {
  const nota = 'Checks de revisão foram delegados ao auditor';
  const nome = 'saída:12.txt';
  const recusa = `nome com dois-pontos não suportado pelo inventário: ${JSON.stringify(nome)}`;
  const { resultado, chamadas } = await completar(t, {
    plugin: 'odin',
    args: { workspaceRoot: '/workspace', scriptsDir: '/plugin/scripts', specPath: 'docs/plans/spec.md', branch: 'feat/x', perfil: 'economico', validacoes: ['npm test'], hoje: DATA },
    overrides: {
      'validar:': pedido => {
        const value = odinFixtures['validar:'](pedido);
        value.qualityInventory.uninspected.push(nota);
        return value;
      },
      'recoleta:quality-inventory:': () => ({ qualityInventory: { files: [], uninspected: [], errors: [recusa] } }),
    },
  });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.motivo, 'caminho-com-dois-pontos');
  assert.equal(resultado.detalhe, recusa);
  const recoletas = chamadas.filter(c => c.label.startsWith('recoleta:'));
  assert.equal(recoletas.length, 1);
  assert.equal(resultado.numeros.agentes.porChamada[recoletas[0].label], 1);
  assert.ok(recoletas[0].prompt.includes(nota));
  assert.equal(chamadas.at(-1).id, recoletas[0].id);
});

test('Mimyr real: estrutura → capítulo → checks → três lentes → verde via replay', async t => {
  const { resultado, chamadas } = await completar(t, {
    plugin: 'mimyr',
    args: { cursoDir: './courses/x', estruturaPath: './courses/x/estrutura.md', perfil: 'maximo', scriptsDir: '/plugin/scripts', python: '.venv/bin/python', hoje: DATA },
  });
  assert.equal(resultado.status, 'verde');
  assert.equal(chamadas.length, 6);
  assert.equal(resultado.capitulos.length, 1);
  assert.equal(resultado.capitulos[0].vezesEscrito, 1);
  assert.equal(chamadas.filter(c => c.label.startsWith('rev:')).length, 3);
  assert.equal(chamadas[0].label, 'estrutura:validar');
});

test('Hermes pelo bridge: replay mantém a falha de pré-voo e um run novo segue até o pacote', async t => {
  const config = {
    plugin: 'hermes',
    args: { estagio: 'produzir', rotasPath: 'rotas.md', perfil: 'maximo', python: '.venv/bin/python', hoje: DATA },
  };
  const { pacote, run, pedido } = await ateSolicitacao(t, config, 'preflight:');
  const falhou = await responder(pacote, run, pedido.id, {
    resultado: { ok: false, artefatos: ['render.png'], falhas: [], checks: [] },
  });
  assert.equal(falhou.resultado.requerRunNovo, true);
  assert.match(falhou.resultado.detalhe, /sem reportar falha nomeada/);
  assert.deepEqual(await proximo(pacote, run), falhou);
  const { resultado, chamadas } = await completar(t, config);
  const novoPreflight = chamadas.find(c => c.label === pedido.label);
  assert.equal(novoPreflight.prompt, pedido.prompt); assert.notEqual(novoPreflight.id, pedido.id);
  assert.equal(resultado.status, 'verde');
  assert.equal(chamadas.length, 7);
  assert.equal(resultado.rodadasIa, 1);
  assert.equal(resultado.pacote, 'pacotes/slug1');
  const composicao = chamadas.find(c => c.label.startsWith('composicao:'));
  assert.match(composicao.prompt, /--base marketing\/criativos\/base\/slug1__rota1__cand2_iter1\.png --saida marketing\/criativos\/renders\/segmento\/slug1\.png/);
  assert.ok(!composicao.prompt.includes('{{BASE}}'));
  assert.equal(chamadas.find(c => c.label.startsWith('selecao:')).papel, 'hermes:validador-de-criativo');
});

// HERMES-1 (decisão 14 do dono, 2026-11-03): o bridge valida o enum do schema; com o enum só
// A-J, a resposta do crit com verdade_comercial era recusada. Com a headline travada, verdade
// comercial confirmada na headline encerra bloqueado sem correção, nunca verde.
test('Hermes real: headline travada com verdade_comercial confirmada encerra bloqueado via replay', async t => {
  const promessa = { criterio: 'verdade_comercial', resumo: 'promete personalização que o catálogo não oferece', evidencia: 'headline do render', cenario: 'cliente compra esperando o próprio nome na peça', severidade: 'bloqueante', confianca: 'confirmado', custoCorrecao: 'copy', alvo: 'headline' };
  const { resultado, chamadas } = await completar(t, {
    plugin: 'hermes',
    args: { estagio: 'produzir', rotasPath: 'rotas.md', perfil: 'maximo', python: '.venv/bin/python', hoje: DATA, headlineTravada: true },
    overrides: { 'crit:': () => ({ ...CRITICA, findings: [promessa] }) },
  });
  assert.equal(resultado.status, 'bloqueado');
  assert.equal(resultado.fase, 'Crit');
  assert.match(resultado.detalhe, /personalização/);
  assert.equal(chamadas.filter(c => c.label.startsWith('crit:')).length, 1);
  assert.ok(!chamadas.some(c => c.label.startsWith('correcao:')));
  assert.equal(chamadas.at(-1).label, 'pacote:montar');
});

test('Hermes real: formatoAnuncio passa pelo bridge sem alterar o contrato local do compositor', async t => {
  const { resultado, chamadas } = await completar(t, {
    plugin: 'hermes',
    args: { estagio: 'rotas', briefPath: 'brief.md', python: '.venv/bin/python', hoje: DATA },
    overrides: { 'rotas:dirigir': () => {
      const dir = structuredClone(hermesFixtures['rotas:dirigir']());
      dir.rotas[0].formatoAnuncio = 'mensagem-de-celular';
      dir.rotas[1].formatoAnuncio = 'post-it';
      dir.manifesto.scripts[0].campos.opcoes.estilo = { flag: '--estilo' };
      dir.rotas[0].acoes[1] = { ...dir.rotas[0].acoes[1], formato: '4-5', opcoes: { estilo: 'conversa' } };
      return dir;
    } },
  });
  assert.equal(resultado.status, 'aguardando-rota');
  assert.deepEqual(resultado.rotas.map(r => r.formatoAnuncio), ['mensagem-de-celular', 'post-it']);
  assert.ok(resultado.rotas.every(r => !('estilo' in r)));
  assert.equal(chamadas.filter(c => c.label.startsWith('rough:')).length, 2);
});

test('Hermes real: rotas prontas e variação controlada passam pelo bridge com os schemas próprios', async t => {
  const args = { estagio: 'rotas', python: '.venv/bin/python', hoje: DATA };
  const { artefatoPath, ...prontas } = hermesFixtures['rotas:dirigir']();
  const lidas = await completar(t, { plugin: 'hermes', args: { ...args, rotasPath: 'prontas__rotas.md' },
    overrides: { 'rotas:ler': () => ({ ...prontas, roughsNoDisco: [prontas.rotas[0].acoes[0].saida] }) } });
  assert.equal(lidas.resultado.status, 'aguardando-rota');
  assert.equal(lidas.resultado.rotasPath, 'prontas__rotas.md');
  assert.deepEqual(lidas.chamadas.map(c => c.label), ['rotas:ler', 'rough:rota2'], 'o rough que já existe não é pago de novo');

  const portao = hermesFixtures['portao:validar']();
  const pai = { ...portao.rota, slug: 'pai', arquetipo: 'texto', promptIa: null };
  const compor = { ...pai.acoes[0], base: undefined };
  const { base, ...doPai } = { ...compor, saida: compor.saida.replace('slug1', 'pai') };
  const { base: _, ...daFilha } = { ...compor, textos: { titulo: 'Verão pela metade' } };
  const variada = await completar(t, { plugin: 'hermes', args: { ...args, briefPath: 'brief.md', variacao: { rotasPathPai: 'pai__rotas.md', variavel: 'copy' } },
    overrides: {
      'variacao:pai': () => ({ ...portao, renderJaExiste: true, rota: { ...pai, acoes: [doPai] } }),
      'rotas:dirigir': () => ({ ...prontas, artefatoPath, prancheta: { baselinePath: doPai.saida },
        rotas: [{ n: 1, nome: 'frase nova', arquetipo: 'texto', segmento: pai.segmento, textoEsperado: 'Verão pela metade', acoes: [daFilha] }] }),
    } });
  assert.equal(variada.resultado.status, 'aguardando-rota', JSON.stringify(variada.resultado));
  assert.deepEqual(variada.chamadas.map(c => c.papel), ['hermes:produtor-de-criativo', 'hermes:diretor-de-arte']);
  assert.deepEqual(variada.resultado.variacao.mudancas.map(m => m.campo), ['textoEsperado', 'compor.textos.titulo']);
});

// No bridge a queda de um subagente encerra o run sem voltar ao corpo do fluxo: sem o registro, o que já foi pago sumia da resposta.
test('Hermes real: subagente que cai depois da geração paga devolve em continuacao o que já existe', async t => {
  const args = { estagio: 'produzir', rotasPath: 'rotas.md', python: '.venv/bin/python', hoje: DATA };
  const cair = async (passo, overrides) => {
    const { pacote, run, pedido } = await ateSolicitacao(t, { plugin: 'hermes', args, overrides }, passo);
    const { status, resultado } = await responder(pacote, run, pedido.id, { erro: 'o subagente caiu' });
    assert.deepEqual([status, resultado.status], ['concluido', 'erro'], passo);
    return resultado.continuacao;
  };
  assert.notEqual((await cair('portao:'))?.requerReconciliacao, true, 'antes de pagar não há o que reconciliar');
  assert.deepEqual([(await cair('producao:')).requerReconciliacao], [true], 'a geração pode ter saído antes da queda');
  const defeito = { 'crit:': () => ({ ...CRITICA, findings: [{ criterio: 'legibilidade_thumbnail', resumo: 'ilegível', evidencia: 'e', cenario: 'c', severidade: 'bloqueante', confianca: 'confirmado', custoCorrecao: 'overlay' }] }) };
  for (const [passo, comRender, overrides] of [['selecao:', false], ['composicao:', false], ['crit:', true], ['correcao:', true, defeito], ['pacote:', true]]) {
    const { requerReconciliacao, parcial } = await cair(passo, overrides);
    assert.deepEqual([requerReconciliacao, parcial.candidatos.length, !!parcial.render], [true, 3, comRender], passo);
  }
});

test('Hermes real: rascunho que cai devolve em continuacao os que já foram pagos', async t => {
  const args = { estagio: 'rotas', briefPath: 'brief.md', python: '.venv/bin/python', hoje: DATA };
  for (const respondidos of [0, 1]) {
    const { pacote, run } = await ateSolicitacao(t, { plugin: 'hermes', args }, 'rough:');
    const pedidos = (await proximo(pacote, run)).solicitacoes;
    assert.deepEqual(pedidos.map(p => p.label), ['rough:rota1', 'rough:rota2']);
    if (respondidos) await responder(pacote, run, pedidos[0].id, { resultado: hermesFixtures['rough:'](pedidos[0]) });
    const { status, resultado } = await responder(pacote, run, pedidos[1].id, { erro: 'o subagente caiu' });
    assert.deepEqual([status, resultado.status], ['concluido', 'erro']);
    const { requerReconciliacao, parcial } = resultado.continuacao || {};
    assert.equal(requerReconciliacao, true, 'o que já saiu pode ter sido cobrado');
    assert.equal(parcial.rotasPath, 'rotas.md');
    assert.deepEqual(parcial.geracoes.map(g => [g.chamada, g.resultado?.artefatos ?? null]),
      [['rough:rota1', respondidos ? ['marketing/criativos/base/slug1__rota1_rough.png'] : null], ['rough:rota2', null]]);
    assert.ok(parcial.geracoes.every(g => g.comando.includes(g.saida)), 'quem reconcilia precisa do comando e do arquivo');
  }
  // Antes do primeiro rascunho não há o que reconciliar.
  const { pacote, run, pedido } = await ateSolicitacao(t, { plugin: 'hermes', args }, 'rotas:');
  assert.equal((await responder(pacote, run, pedido.id, { erro: 'o subagente caiu' })).resultado.continuacao, undefined);
});

test('Hermes real: bridge recusa chave antiga da rota e preserva o pedido pendente', async t => {
  const { pacote, run, pedido } = await ateSolicitacao(t, {
    plugin: 'hermes',
    args: { estagio: 'rotas', briefPath: 'brief.md', python: '.venv/bin/python', hoje: DATA },
  }, 'rotas:dirigir');
  const dir = hermesFixtures['rotas:dirigir']();
  for (const campo of ['estilo', 'linguagem']) {
    const resposta = structuredClone(dir);
    resposta.rotas[0][campo] = 'post-it';
    await assert.rejects(responder(pacote, run, pedido.id, { resultado: resposta }), new RegExp('campo extra ' + campo));
  }
  const proxima = await proximo(pacote, run);
  assert.deepEqual(proxima.solicitacoes.map(s => s.id), [pedido.id]);
});

test('Hermes real: rotas e roughs param na escolha visual sem iniciar produção via replay', async t => {
  const { resultado, chamadas } = await completar(t, {
    plugin: 'hermes',
    args: { estagio: 'rotas', briefPath: 'brief.md', perfil: 'maximo', python: '.venv/bin/python', hoje: DATA },
  });
  assert.equal(resultado.status, 'aguardando-rota');
  assert.equal(chamadas.length, 3);
  assert.equal(resultado.rotas.length, 2);
  assert.ok(resultado.rotas.every(r => r.rough));
  assert.ok(!chamadas.some(c => c.label.startsWith('producao:')));
  assert.deepEqual(chamadas.filter(c => c.label.startsWith('rough:')).map(c => c.label), ['rough:rota2', 'rough:rota1']);
});

// Decisões 17A e 18C do dono (2026-11-03): toda refutação traz porque, e com a headline travada
// o headline_tem_ideia da headline passa por uma confirmação de promessa própria antes de virar
// sinalização. O bridge valida a resposta contra o schema da solicitação: sem porque, recusa.
const IDEIA_NA_HEADLINE = { criterio: 'headline_tem_ideia', resumo: 'headline não tem ideia: só nomeia a personalização', evidencia: 'headline do render', cenario: 'leitor não reconhece verdade específica', severidade: 'bloqueante', confianca: 'confirmado', custoCorrecao: 'copy', alvo: 'headline' };
const ARGS_TRAVADA = { estagio: 'produzir', rotasPath: 'rotas.md', perfil: 'maximo', python: '.venv/bin/python', hoje: DATA, headlineTravada: true };
const HERMES = { plugin: 'hermes' };

test('Hermes real: confirmação de promessa da headline travada passa pelo bridge com o schema novo', async t => {
  for (const [promessaFalsa, status] of [[false, 'verde'], [true, 'bloqueado']]) {
    const { resultado, chamadas } = await completar(t, {
      ...HERMES, args: ARGS_TRAVADA,
      overrides: {
        'crit:': () => ({ ...CRITICA, findings: [IDEIA_NA_HEADLINE] }),
        'promessa:': () => ({ promessaFalsa, porque: promessaFalsa ? 'o catálogo não tem personalização' : 'o catálogo tem personalização; a crítica é só de ideia' }),
      },
    });
    assert.equal(resultado.status, status, `promessaFalsa=${promessaFalsa}`);
    const pedidos = chamadas.filter(c => c.label.startsWith('promessa:'));
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].papel, 'hermes:validador-de-criativo');
    assert.deepEqual([...pedidos[0].schema.required].sort(), ['porque', 'promessaFalsa']);
    assert.equal(pedidos[0].schema.properties.porque.minLength, 20);
    assert.ok(!chamadas.some(c => c.label.startsWith('correcao:')));
    if (promessaFalsa) {
      assert.match(resultado.detalhe, /headline_tem_ideia reclassificado/);
      // Causa e evidência certas, não o motivo da falha fechada (os dois ramos terminam bloqueado).
      assert.match(resultado.detalhe, /confirmação de promessa apontou/);
      assert.doesNotMatch(resultado.detalhe, /sem porque/);
      assert.equal(resultado.findingsBloqueio[0].porquePromessa, 'o catálogo não tem personalização');
    } else assert.equal(resultado.sinalizacoes[0].criterio, 'headline_tem_ideia');
  }
});

// Avança o replay com as fixtures até a primeira solicitação cujo label começa com o prefixo.
async function ateSolicitacao(t, { plugin, args, overrides = {} }, prefixo) {
  const dir = mkdtempSync(join(tmpdir(), `codex-controller-${plugin}-`));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pacote = join(CODEX, 'plugins', plugin);
  const run = join(dir, 'run');
  const fixtures = { ...fixturesPorPlugin[plugin], ...overrides };
  let saida = await iniciar(pacote, run, plugin === 'odin' ? argsComOrigemFixture(args) : args);
  for (let i = 0; saida.status === 'aguardando' && i < 100; i++) {
    const alvo = saida.solicitacoes.find(s => s.label.startsWith(prefixo));
    if (alvo) return { pacote, run, pedido: alvo };
    const pedido = saida.solicitacoes.at(-1);
    const chave = Object.keys(fixtures).find(k => pedido.label === k || (k.endsWith(':') && pedido.label.startsWith(k)));
    assert.ok(chave, `fixture ausente para ${pedido.label}`);
    saida = await responder(pacote, run, pedido.id, { resultado: plugin === 'odin' && pedido.label === 'spec:ids' ? preflightDaFixture(fixtures[chave](pedido), pedido.prompt) : fixtures[chave](pedido), modeloEfetivo: 'fixture-sem-modelo' });
  }
  assert.fail(`o controlador não emitiu solicitação ${prefixo} (status ${saida.status})`);
}

test('Hermes real: o bridge recusa veredito e confirmação de promessa sem porque', async t => {
  const { alvo: _alvo, ...SEM_ALVO } = IDEIA_NA_HEADLINE;
  const casos = [
    ['confirmar:', { args: { ...ARGS_TRAVADA, headlineTravada: false }, overrides: { 'crit:': () => ({ ...CRITICA, findings: [{ ...SEM_ALVO, criterio: 'texto_correto', confianca: 'plausivel', custoCorrecao: 'overlay' }] }) } }, 'real', { real: false, porque: 'relido com zoom: a palavra está correta' }],
    ['promessa:', { args: ARGS_TRAVADA, overrides: { 'crit:': () => ({ ...CRITICA, findings: [IDEIA_NA_HEADLINE] }) } }, 'promessaFalsa', { promessaFalsa: false, porque: 'o catálogo tem personalização' }],
  ];
  for (const [prefixo, config, campo, valida] of casos) {
    const { pacote, run, pedido } = await ateSolicitacao(t, { ...HERMES, ...config }, prefixo);
    await assert.rejects(responder(pacote, run, pedido.id, { resultado: { [campo]: false } }), /campo obrigatório porque/, `${prefixo} sem porque`);
    await assert.rejects(responder(pacote, run, pedido.id, { resultado: { [campo]: false, porque: '' } }), /texto curto/, `${prefixo} com porque vazio`);
    await assert.rejects(responder(pacote, run, pedido.id, { resultado: { [campo]: false, porque: 'a'.repeat(19) } }), /texto curto/, `${prefixo} abaixo de 20`);
    const saida = await responder(pacote, run, pedido.id, { resultado: valida, modeloEfetivo: 'fixture-sem-modelo' });
    assert.ok(!saida.solicitacoes?.some(s => s.id === pedido.id), `${prefixo}: resposta válida aceita depois das recusas`);
  }
});

test('Hermes pelo bridge: espaços e pontuação não contornam o mínimo da refutação', async t => {
  const { alvo: _alvo, ...semAlvo } = IDEIA_NA_HEADLINE;
  for (const promessa of [false, true]) {
    for (const [porque, aceita] of [['.'.repeat(20), false], [('a ').repeat(19), false], ['a'.repeat(19) + '\u200b'.repeat(20), false], ['é'.repeat(20), true]]) {
      const { resultado } = await completar(t, { ...HERMES,
        args: promessa ? ARGS_TRAVADA : { ...ARGS_TRAVADA, headlineTravada: false },
        overrides: {
          'crit:': () => ({ ...CRITICA, findings: [promessa ? IDEIA_NA_HEADLINE : { ...semAlvo, criterio: 'texto_correto', confianca: 'plausivel', custoCorrecao: 'overlay' }] }),
          'confirmar:': () => ({ real: false, porque }),
          'promessa:': () => ({ promessaFalsa: false, porque }),
        },
      });
      if (aceita) assert.equal(resultado.status, 'verde');
      else if (promessa) {
        assert.equal(resultado.status, 'erro');
        assert.equal(resultado.natureza, 'resposta_invalida');
        assert.equal(resultado.solicitacao, 'promessa:i1');
        assert.equal(resultado.findingsBloqueio, undefined);
        assert.match(resultado.acao, /corrigir.*justificativa/);
      } else assert.notEqual(resultado.status, 'verde', `${promessa}/${JSON.stringify(porque)}`);
    }
  }
});

test('Hermes pelo bridge: campo extra no achado é recusado sem alterar o estado', async t => {
  const { pacote, run, pedido } = await ateSolicitacao(t, { ...HERMES, args: ARGS_TRAVADA }, 'crit:');
  const antes = readFileSync(join(run, 'state.json'), 'utf8');
  for (const campo of ['campoExtra', 'criterioOriginal', 'reclassificacao', 'porquePromessa']) {
    const findings = [{ ...IDEIA_NA_HEADLINE, [campo]: 'valor não previsto' }];
    await assert.rejects(responder(pacote, run, pedido.id, { resultado: { ...CRITICA, findings } }), new RegExp(`campo extra ${campo}`));
    assert.equal(readFileSync(join(run, 'state.json'), 'utf8'), antes, campo);
  }
  const valido = { ...IDEIA_NA_HEADLINE, acaoSugerida: 'rever a headline' };
  const depois = await responder(pacote, run, pedido.id, { resultado: { ...CRITICA, findings: [valido] } });
  assert.ok(!depois.solicitacoes?.some(s => s.id === pedido.id), 'alvo e acaoSugerida continuam permitidos');
  assert.equal(depois.status, 'aguardando');
  assert.ok(depois.solicitacoes.some(s => s.label.startsWith('promessa:')));
});

test('Hermes pelo bridge: crítica sem a frase, sem a lista ou com pulo indevido é recusada antes de virar verde', async t => {
  const args = { estagio: 'produzir', rotasPath: 'rotas.md', perfil: 'maximo', python: '.venv/bin/python', hoje: DATA };
  const { pacote, run, pedido } = await ateSolicitacao(t, { ...HERMES, args }, 'crit:');
  const motivo = 'a rota não traz vencedora para comparar';
  for (const [campos, recusa] of [
    [{ comunica3s: undefined }, /campo obrigatório comunica3s/],
    [{ criteriosPulados: undefined }, /campo obrigatório criteriosPulados/],
    [{ comunica3s: 'ok' }, /texto curto/],
    [{ criteriosPulados: [{ criterio: 'fidelidade_referencia', motivo: 'sem' }] }, /texto curto/],
    [{ criteriosPulados: [{ criterio: 'verdade_comercial', motivo }] }, /enum/],
  ]) {
    const resultado = JSON.parse(JSON.stringify({ ...CRITICA, ...campos }));
    await assert.rejects(responder(pacote, run, pedido.id, { resultado }), recusa, JSON.stringify(campos));
  }
  const saida = await responder(pacote, run, pedido.id, { resultado: { ...CRITICA, criteriosPulados: [{ criterio: 'fidelidade_referencia', motivo }] } });
  assert.equal(saida.solicitacoes[0].label, 'pacote:montar');
});
