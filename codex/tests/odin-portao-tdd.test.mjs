// Portão TDD do odin 2.5.0 e do porte 2.6.0 na distribuição Codex: o controlador é a cópia sincronizada, então o
// que se prova aqui é que o bridge transporta os args novos, valida os schemas novos e devolve o
// relatório com a continuidade registrada; e que a skill nativa ensina a montar esses args.
// As mesmas fixtures alimentam o replay e a suíte Claude.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { entrega } from '../../plugins/odin/tests/support/entrega-mutacao.mjs';
import { rotaCodex } from '../../plugins/odin/tests/support/skill-completa.mjs';
import * as odinFixtures from '../../plugins/odin/tests/support/fixtures-harness.mjs';
import { hashDeApoio, specification } from '../../plugins/odin/tests/support/quality-fixtures.mjs';
import { iniciar as iniciarBridge, proximo, responder as responderBridge } from '../runtime/bridge.mjs';

const CODEX = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PACOTE = join(CODEX, 'plugins', 'odin');
const ler = (rel) => readFileSync(join(PACOTE, rel), 'utf8');

const iniciar = (root, run, args) => iniciarBridge(root, run, odinFixtures.argsComOrigemFixture(args));
async function responder(root, run, id, envelope) {
  if (envelope.resultado?.ok && Array.isArray(envelope.resultado.ids) && !Object.hasOwn(envelope.resultado, 'baseConferida')) {
    const atual = await proximo(root, run);
    const pedido = atual.solicitacoes?.find(p => p.id === id && p.label === 'spec:ids');
    if (pedido) envelope = { ...envelope, resultado: odinFixtures.preflightDaFixture(envelope.resultado, pedido.prompt) };
  }
  return responderBridge(root, run, id, envelope);
}

function fixtures(args = ARGS) {
  const specPath = args.specPath.startsWith(`${args.workspaceRoot}/`) ? args.specPath.slice(args.workspaceRoot.length + 1) : args.specPath;
  const defaults = {
    ...odinFixtures.DEFAULTS,
    'validar:': pedido => {
      const resultado = odinFixtures.DEFAULTS['validar:'](pedido);
      const spec = resultado.qualityInventory.files.find(file => file.path === 'docs/plans/spec.md');
      spec.path = specPath;
      return resultado;
    },
  };
  return { ...odinFixtures, DEFAULTS: defaults };
}

// Recusa do bridge (schema) sem virar falha do replay: para provar que o schema novo é imposto.
async function recusa(t, args, overrides, label) {
  const dir = mkdtempSync(join(tmpdir(), 'codex-odin-recusa-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { DEFAULTS } = fixtures(args);
  const tabela = { ...DEFAULTS, ...overrides };
  let saida = await iniciar(PACOTE, join(dir, 'run'), args);
  while (saida.status === 'aguardando') {
    const pedido = saida.solicitacoes.at(-1);
    const chave = Object.keys(tabela).find((k) => pedido.label === k || (k.endsWith(':') && pedido.label.startsWith(k)));
    if (pedido.label === label) return assert.rejects(() => responder(PACOTE, join(dir, 'run'), pedido.id, { resultado: tabela[chave](pedido) }), /schema/);
    saida = await responder(PACOTE, join(dir, 'run'), pedido.id, { resultado: tabela[chave](pedido) });
  }
  assert.fail(`o run terminou sem pedir ${label}`);
}

async function replay(t, args, overrides = {}, retomar = () => false, observacao = () => ({})) {
  const dir = mkdtempSync(join(tmpdir(), 'codex-odin-portao-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { DEFAULTS } = fixtures(args);
  const tabela = { ...DEFAULTS, ...overrides };
  const chamadas = [];
  let saida = await iniciar(PACOTE, join(dir, 'run'), args);
  while (saida.status === 'aguardando') {
    assert.ok(chamadas.length < 100, 'replay não convergiu');
    const pedido = saida.solicitacoes.at(-1);
    const chave = Object.keys(tabela).find((k) => pedido.label === k || (k.endsWith(':') && pedido.label.startsWith(k)));
    assert.ok(chave, `fixture ausente para ${pedido.label}`);
    chamadas.push(pedido);
    if (retomar(pedido)) {
      const run = join(dir, 'run');
      const cli = (...args) => JSON.parse(execFileSync(process.execPath, [join(PACOTE, 'runtime/bridge.mjs'), ...args], { encoding: 'utf8' }));
      assert.deepEqual(cli('proximo', run), saida, 'outro processo deve recuperar o mesmo pedido pendente');
      const arquivo = join(run, 'resposta.json');
      writeFileSync(arquivo, JSON.stringify({ resultado: tabela[chave](pedido) }));
      saida = cli('responder', run, pedido.id, arquivo);
      continue;
    }
    // Recusa do bridge (schema) é desfecho do controlador sob teste: vira asserção, não exceção solta.
    try { const resultado = tabela[chave](pedido); saida = await responder(PACOTE, join(dir, 'run'), pedido.id, { resultado, ...observacao(pedido) }); }
    catch (e) { assert.fail(`bridge recusou a resposta de ${pedido.label}: ${e.message}`); }
  }
  assert.equal(saida.status, 'concluido');
  return { resultado: saida.resultado, chamadas, runDir: join(dir, 'run') };
}

const ARGS = { workspaceRoot: '/workspace', scriptsDir: '/plugin/scripts', specPath: 'spec.md', branch: 'feat/x', perfil: 'economico', validacoes: ['npm test'], hoje: '2026-11-01' };
// Tipo de cada critério vem da coluna Tipo da SPEC (2.6.0): reprodução por default.
const specCom = (DEFAULTS, ids, preservacao = []) => ({
  'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), ok: true, ids, erros: [], verificacoesComplementares: {}, tipos: Object.fromEntries(ids.map((id) => [id, preservacao.includes(id) ? 'preservacao' : 'reproducao'])) }),
  'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), criterios: ids.map((id) => ({ id, texto: `faz ${id}` })), unidades: [{ id: 'U1', titulo: 'u1', arquivos: 'src/a.js', criterios: ids }] }),
});

test('interrupção do Odin preserva decisão de SPEC e unidades concluídas da iteração no terminal e na retomada', async t => {
  const { DEFAULTS } = fixtures();
  const tmp = mkdtempSync(join(tmpdir(), 'codex-odin-interrupcao-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  for (const [perfil, teto] of [['maximo', false], ['maximo', true], ['economico', false]]) {
    const run = join(tmp, `${perfil}-${teto ? 'teto' : 'furo'}`);
    const unidades = Array.from({ length: 6 }, (_, i) => ({
      id: `U${i + 1}`, titulo: `Unidade ${i + 1}`, arquivos: `src/unidade-${i + 1}.js`, criterios: ['C1'],
    }));
    let saida = await iniciar(PACOTE, run, { ...ARGS, perfil });
    async function entregar(label, envelope) {
      const pedido = saida.solicitacoes.find(s => s.label === label);
      assert.ok(pedido, `pedido esperado: ${label}`);
      saida = await responder(PACOTE, run, pedido.id, envelope);
    }
    while (saida.solicitacoes[0].fase !== 'Implementar') {
      const pedido = saida.solicitacoes[0];
      const resposta = DEFAULTS[pedido.label](pedido);
      if (pedido.label === 'spec:validar') resposta.unidades = unidades;
      await entregar(pedido.label, { resultado: resposta });
    }
    // No perfil paralelo, os quatro primeiros resultados formam um lote anterior ao erro.
    // Responder fora de ordem também comprova a identidade de cada unidade no replay.
    for (const id of (perfil === 'maximo' ? [3, 2, 1, 4] : [1, 2, 3, 4])) {
      if (id === 1) {
        const bloqueada = { status: 'bloqueada', resumo: 'SPEC omissa', consulta: { decisaoNecessaria: 'Qual política usar?' } };
        await entregar('impl:U1', { resultado: bloqueada });
        if (teto) {
          for (let consulta = 0; consulta < 2; consulta++) {
            await entregar('consulta:U1', { resultado: { furoNaSpec: false, decisao: 'Usar política vigente', porque: 'Mantém o contrato' } });
            await entregar('impl:U1', { resultado: bloqueada });
          }
        } else {
          await entregar('consulta:U1', { resultado: { furoNaSpec: true, decisao: 'Consultar o dono', porque: 'Falta escolher a política' } });
        }
      } else {
        await entregar(`impl:U${id}`, { resultado: { status: 'concluida', resumo: `feito ${id}` } });
      }
    }
    const pendente = saida.solicitacoes.find(s => s.label === 'impl:U6');
    await entregar('impl:U5', { erro: 'executor interrompido' });
    assert.equal(saida.status, 'concluido');
    assert.equal(saida.solicitacoes, undefined);
    assert.equal(saida.resultado.status, 'escalado');
    assert.match(saida.resultado.motivo, /decisão humana/i);
    assert.deepEqual(saida.resultado.unidades.map(u => [u.unidade, u.status]), [
      ['U1', 'escalada'], ['U2', 'concluida'], ['U3', 'concluida'], ['U4', 'concluida'],
    ]);
    const escalada = saida.resultado.unidades[0];
    if (teto) {
      assert.match(escalada.motivo, /teto de consultas/);
      assert.equal(escalada.consulta.decisaoNecessaria, 'Qual política usar?');
      assert.equal(escalada.decisao, undefined, 'a última consulta não foi respondida');
    } else {
      assert.match(escalada.motivo, /Falta escolher a política/);
      assert.equal(escalada.pergunta, 'Qual política usar?');
      assert.equal(escalada.decisao, 'Consultar o dono');
    }
    assert.equal(saida.resultado.unidades[2].resumo, 'feito 3');
    assert.deepEqual(saida.resultado.falhasOperacionais.map(s => s.label), ['impl:U5']);
    assert.deepEqual(saida.resultado.solicitacoesInterrompidas.map(s => s.label), perfil === 'maximo' ? ['impl:U6'] : []);
    assert.deepEqual(await proximo(PACOTE, run), saida);
    if (pendente) await assert.rejects(responder(PACOTE, run, pendente.id, { resultado: { status: 'concluida', resumo: 'tardio' } }), /pendente/);
  }
});

test('erro operacional na segunda implementação mantém apenas os desfechos atuais', async t => {
  const { DEFAULTS } = fixtures();
  const tmp = mkdtempSync(join(tmpdir(), 'codex-odin-iteracao-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const run = join(tmp, 'run');
  let saida = await iniciar(PACOTE, run, { ...ARGS, perfil: 'maximo' });
  let iteracao = 1;
  let implementacoes = 0;
  for (let chamadas = 0; saida.status === 'aguardando'; chamadas++) {
    assert.ok(chamadas < 40, 'o replay deveria terminar na segunda implementação');
    const pedido = saida.solicitacoes[0];
    if (pedido.label === 'impl:U2' && iteracao === 2) {
      saida = await responder(PACOTE, run, pedido.id, { erro: 'executor interrompido' });
      break;
    }
    const chave = Object.keys(DEFAULTS).find(k => pedido.label === k || (k.endsWith(':') && pedido.label.startsWith(k)));
    const resposta = DEFAULTS[chave](pedido);
    if (pedido.label === 'spec:validar') {
      resposta.unidades.push({ id: 'U2', titulo: 'segunda', arquivos: 'src/b.js', criterios: ['C1'] });
    } else if (pedido.label.startsWith('impl:')) {
      implementacoes++;
      resposta.resumo = `implementação na rodada ${iteracao}`;
    } else if (pedido.label === 'validar:i1') {
      resposta.verde = false;
      resposta.falhas = [{ comando: 'npm test', resumo: 'paridade inválida', natureza: 'funcional', evidencia: 'esperado 0, recebido 1' }];
      iteracao = 2;
    }
    saida = await responder(PACOTE, run, pedido.id, { resultado: resposta });
  }
  assert.equal(implementacoes, 3);
  assert.equal(saida.resultado.status, 'erro', JSON.stringify(saida));
  assert.deepEqual(saida.resultado.unidades.map(u => [u.unidade, u.resumo]), [['U1', 'implementação na rodada 2']]);
  assert.deepEqual(saida.resultado.falhasOperacionais.map(s => s.label), ['impl:U2']);
  assert.deepEqual(await proximo(PACOTE, run), saida);
});

test('skill nativa e execução Codex ensinam tipos de teste, exceção, rebaseline e reuso', () => {
  const skill = ler('skills/dev-loop/SKILL.md');
  const exec = rotaCodex(PACOTE);
  for (const termo of ['reprodução', 'preservação', 'autorizacoesTdd', 'rebaselineTdd']) assert.ok(skill.includes(termo), `SKILL.md nativa sem "${termo}"`);
  for (const termo of ['autorizacoesTdd', 'rebaselineTdd', 'validacaoAnterior', 'validacaoFinal', 'vermelhoConfirmado', 'state.json', 'run novo', '--impressao']) {
    assert.ok(exec.includes(termo), `rota do Codex sem "${termo}"`);
  }
  assert.match(exec, /nunca reverta|não reverta/i);
});

// A versão não é fixada: cada release do pacote mudaria este caso sem mudar o que ele prova (o piso
// 1.0.2 e a entrada da versão publicada no CHANGELOG, além da 1.0.0 que abriu o contrato).
test('odin Codex com CHANGELOG', () => {
  const { version } = JSON.parse(ler('.codex-plugin/plugin.json'));
  const [maior, menor, correcao] = version.split('.').map(Number);
  assert.ok(maior > 1 || (maior === 1 && (menor > 0 || correcao >= 2)), `odin Codex ${version} abaixo do piso 1.0.2`);
  assert.match(ler('CHANGELOG.md'), /^## 1\.0\.0(\s|$)/m);
  assert.match(ler('CHANGELOG.md'), new RegExp(`^## ${version.replaceAll('.', '\\.')}(\\s|$)`, 'm'));
});

test('replay Codex: suíte mista com 4 regressões vermelhas e 6 controles verdes fecha verde', async (t) => {
  const { DEFAULTS, repro, controle, idsDoSchema, execucao } = fixtures();
  const ids = Array.from({ length: 10 }, (_, i) => `C${i + 1}`);
  const testes = ids.map((id, i) => i < 4 ? repro(id) : controle(id));
  testes[4].tipo = 'reproducao'; // O controle T5 foi declarado com o tipo errado.
  const { resultado, chamadas, runDir } = await replay(t, ARGS, {
    ...specCom(DEFAULTS, ids, ids.slice(4)),
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes }),
    'recoleta:tipos:tdd': () => ({ tipos: { T5: 'preservacao' } }),
    'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), execucoes: idsDoSchema(o).map((x, i) => execucao(x, i >= 4)) }),
  });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.tdd.reproducoes.length, 4);
  assert.equal(resultado.tdd.preservacoes.length, 6);
  const estado = JSON.parse(readFileSync(join(runDir, 'state.json'), 'utf8'));
  const portaoId = chamadas.find(c => c.label === 'tdd:portao').id;
  assert.equal(estado.respostas[portaoId].resultado.testes[4].tipo, 'reproducao', 'a declaração original é evidência do portão');
  const recoletas = chamadas.filter(c => c.label === 'recoleta:tipos:tdd');
  assert.equal(recoletas.length, 1);
  assert.deepEqual(estado.respostas[recoletas[0].id].resultado, { tipos: { T5: 'preservacao' } });
  const retomado = await proximo(PACOTE, runDir);
  assert.equal(retomado.resultado.status, 'verde');
  assert.deepEqual(retomado.resultado.tdd, resultado.tdd);
  assert.ok(retomado.resultado.modelos.execucoes.some(e => e.id === recoletas[0].id), 'a retomada preserva a execução do revisor');
});

const AUT = { criterios: ['C1'], evidencia: 'run anterior bloqueado: C1 só preserva comportamento', autorizacao: 'pode seguir com C1 sem vermelho', autorizadoPor: 'dono', registradaEm: '2026-11-01' };

test('replay Codex: autorização nos args do run novo dá continuidade sem editar controlador nem estado', async (t) => {
  const { DEFAULTS, controle, idsDoSchema, execucao } = fixtures();
  // Exceção humana exige perfil máximo (decisão do dono, 2026-11-02): três lentes no replay.
  const { resultado, chamadas } = await replay(t, { ...ARGS, perfil: 'maximo', autorizacoesTdd: [AUT] }, {
    ...specCom(DEFAULTS, ['C1'], ['C1']),
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [controle('C1')] }),
    'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), execucoes: idsDoSchema(o).map((x) => execucao(x, true)) }),
  });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.equal(resultado.tdd.vermelhoConfirmado, false);
  assert.deepEqual(resultado.tdd.continuidade.autorizacoes[0].criteriosCobertos, ['C1']);
  assert.equal(resultado.tdd.continuidade.autorizacoes[0].autorizacao, AUT.autorizacao);
  assert.equal(chamadas.filter((c) => c.label.startsWith('rev:')).length, 3);
});

test('replay Codex: autorização fora do perfil máximo encerra em Args sem pedir trabalho', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'codex-odin-perfil-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const perfil of ['economico', 'balanceado']) {
    const saida = await iniciar(PACOTE, join(dir, perfil), { ...ARGS, perfil, autorizacoesTdd: [AUT] });
    assert.equal(saida.status, 'concluido');
    assert.equal(saida.resultado.status, 'erro');
    assert.equal(saida.resultado.fase, 'Args');
    assert.equal(saida.resultado.acao, 'reinvocar em run novo com perfil maximo');
  }
});

test('replay Codex: o bridge impõe o schema novo do preflight (tipos) e da execução independente (alterações)', async (t) => {
  const { DEFAULTS } = fixtures();
  await recusa(t, ARGS, { 'spec:ids': () => ({ ok: true, ids: ['C1'], erros: [], verificacoesComplementares: {} }) }, 'spec:ids');
  await recusa(t, ARGS, { 'tdd:vermelho': (o) => { const r = DEFAULTS['tdd:vermelho'](o); delete r.alteracoes; return r; } }, 'tdd:vermelho');
});

test('bridge Odin recusa base do PR divergente e origem ausente antes de qualquer pedido', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'codex-odin-origem-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [i, args] of [
    ARGS,
    { ...ARGS, baseRef: 'a'.repeat(40) },
    { ...ARGS, origemBase: { step5: 'a'.repeat(40), baseRef: 'b'.repeat(40) } },
    { ...ARGS, origemBase: { step5: 'a'.repeat(40) }, baseRef: 'b'.repeat(40) },
  ].entries()) {
    const out = await iniciarBridge(PACOTE, join(dir, String(i)), args);
    assert.equal(out.status, 'concluido');
    assert.equal(out.resultado.fase, 'Args');
    assert.equal(out.resultado.numeros.agentes.chamadas, 0);
  }
  for (const [i, retorno] of [{}, { baseConferida: 'b'.repeat(40) }].entries()) {
    const run = join(dir, `preflight-${i}`);
    const out = await iniciarBridge(PACOTE, run, { ...ARGS, origemBase: { step5: 'a'.repeat(40) } });
    assert.equal(out.status, 'aguardando');
    const [pedido] = out.solicitacoes;
    assert.equal(pedido.label, 'spec:ids');
    const final = await responderBridge(PACOTE, run, pedido.id, { resultado: { ...odinFixtures.DEFAULTS['spec:ids'](), ...retorno } });
    assert.equal(final.status, 'concluido');
    assert.equal(final.resultado.status, 'bloqueado');
    assert.match(final.resultado.detalhe, /conferência Git da origem/);
  }
});

test('replay Codex: declaração recolhida uma vez e hashes dos helpers reais permitem retomar com a worktree intacta', async (t) => {
  const pai = realpathSync(mkdtempSync(join(tmpdir(), 'codex-odin-apoio-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  const workspace = join(pai, 'workspace');
  mkdirSync(join(workspace, 'src'), { recursive: true });
  mkdirSync(join(workspace, 'tests'));
  const opts = { cwd: workspace, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } };
  delete opts.env.NODE_TEST_CONTEXT;
  const git = (...args) => execFileSync('git', args, opts).trim();
  const scriptsDir = join(PACOTE, 'shared/skills/dev-loop/scripts');
  const node = (nome, ...args) => execFileSync(process.execPath, [join(scriptsDir, nome), ...args], opts);
  const script = (nome, ...args) => JSON.parse(node(nome, ...args));
  const commit = mensagem => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', mensagem);
  const { DEFAULTS, repro, TESTE } = fixtures();
  const apoio = 'tests/valor.json', producao = 'src/a.js';
  git('init', '-qb', 'principal');
  writeFileSync(join(workspace, producao), 'module.exports = 1;\n');
  writeFileSync(join(workspace, 'spec.md'), specification(DEFAULTS['spec:ids']().quality));
  git('add', producao, 'spec.md');
  commit('base');
  const aprovado = git('rev-parse', 'HEAD');
  git('switch', '-qc', 'entrega');
  writeFileSync(join(workspace, producao), 'module.exports = 2;\n');
  git('add', producao); commit('checkpoint do Solo');
  git('branch', '-f', 'principal', 'HEAD');
  const segundo = 'src/b.js';
  writeFileSync(join(workspace, segundo), 'module.exports = 3;\n');
  git('add', segundo); commit('segundo checkpoint');
  const sha = node('inspecionar-git.mjs', 'base-loop', JSON.stringify({ step5: aprovado })).trim();
  assert.equal(sha, aprovado);
  const basePr = git('merge-base', 'principal', 'HEAD');
  assert.equal(git('diff', '--name-only', basePr, 'HEAD'), segundo);
  writeFileSync(join(workspace, apoio), '2\n');
  writeFileSync(join(workspace, TESTE), "require('node:test')('C1', () => require('node:assert/strict').equal(require('../src/a.js'), require('./valor.json')));\n");
  const args = { ...ARGS, workspaceRoot: workspace, scriptsDir, branch: 'entrega', origemBase: { step5: sha }, vermelhoNaBase: true };
  const divergente = await iniciarBridge(PACOTE, join(pai, 'pr-divergente'), { ...args, baseRef: basePr });
  assert.equal(divergente.status, 'concluido');
  assert.equal(divergente.resultado.fase, 'Args');
  assert.equal(divergente.resultado.numeros.agentes.chamadas, 0);
  const statusInicial = git('status', '--porcelain=v1');
  const diffInicial = git('diff', sha);
  const hashes = () => script('hashes-testes.mjs', JSON.stringify([TESTE, apoio]));
  const hashesIniciais = hashes();
  const medir = cwd => spawnSync(process.execPath, ['--test', '--test-name-pattern=C1', TESTE], { ...opts, cwd });
  const bytesIniciais = readFileSync(join(workspace, TESTE));
  for (const caso of [
    { local: 'A', mapa: 'ilegivel', vinculo: 'completo', leituras: 1 },
    { local: 'A', mapa: 'A', vinculo: 'completo', leituras: 0 },
    { local: 'A', mapa: 'A', vinculo: 'legado', leituras: 1 },
    { local: 'B', mapa: 'ilegivel', vinculo: 'completo', erro: /outra origem/ },
    { local: 'B', mapa: 'B', vinculo: 'completo', erro: /outra origem/ },
    { local: 'B', mapa: 'B', vinculo: 'ausente', erro: /executor precisa conferir/ },
    { local: 'B', mapa: 'B', vinculo: 'ausente', removerTeste: true, erro: /ausente/ },
    { local: 'A', mapa: 'B', vinculo: 'completo', erro: /não executou os testes atuais/ },
    { local: 'A', mapa: 'B', vinculo: 'legado', leituras: 1, erro: /não executou os testes atuais/ },
  ]) {
    writeFileSync(join(workspace, TESTE), bytesIniciais);
    const soMapaTrocado = caso.local === 'A' && caso.mapa === 'B';
    let registroDaCopia, execucaoDaCopia;
    const { resultado, chamadas } = await replay(t, args, {
      'spec:ids': o => {
        const cmd = o.prompt.match(/```bash\n\s*(.*?)\n/)[1];
        const medicao = spawnSync('sh', ['-c', cmd], opts);
        assert.equal(medicao.status, 0, medicao.stdout + medicao.stderr);
        const preflight = JSON.parse(medicao.stdout);
        assert.equal(preflight.baseConferida, aprovado);
        return preflight;
      },
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')], apoio: [apoio, producao] }),
      'recoleta:apoio:tdd': () => ({ apoio: [apoio] }),
      'tdd:vermelho': o => {
        const basePedida = /copia-base\.mjs' criar '([0-9a-f]+)'/.exec(o.prompt)?.[1];
        assert.equal(basePedida, aprovado);
        const copia = script('copia-base.mjs', 'criar', basePedida, JSON.stringify([TESTE]), '--apoio', JSON.stringify([apoio]), '--pai', pai, '--recibo', 'original');
        assert.equal(copia.sha, aprovado);
        registroDaCopia = copia.dir + '.recibo.json';
        assert.deepEqual(Object.keys(copia.hashesDosTestes), [TESTE]);
        const vermelho = medir(copia.dir);
        assert.equal(vermelho.status, 1, vermelho.stdout + vermelho.stderr);
        assert.match(vermelho.stdout, /ERR_ASSERTION/);
        execucaoDaCopia = { dir: copia.dir, sha, origem: 'cwd do spawn de T1 e stdout de criação e remoção' };
        if (caso.vinculo === 'completo') execucaoDaCopia.hashesDosTestes = copia.hashesDosTestes;
        if (soMapaTrocado) writeFileSync(join(workspace, TESTE), "require('node:test')('C1', () => {});\n");
        const outra = caso.local === 'B' || caso.mapa === 'B' ? script('copia-base.mjs', 'criar', sha, JSON.stringify([TESTE]), '--apoio', JSON.stringify([apoio]), '--pai', pai, '--recibo', 'original') : null;
        if (soMapaTrocado) assert.notDeepEqual(copia.hashesDosTestes, outra.hashesDosTestes);
        if (caso.removerTeste) rmSync(join(workspace, TESTE));
        script('copia-base.mjs', 'remover', copia.dir);
        if (outra) script('copia-base.mjs', 'remover', outra.dir);
        const hashesDosTestes = hashes();
        const mapas = { A: copia.hashesDosTestes, B: outra?.hashesDosTestes, ilegivel: { [TESTE]: null, [apoio]: hashesDosTestes[apoio] } };
        return { ...DEFAULTS['tdd:vermelho'](o), hashesDosTestes, alteracoes: script('inspecionar-git.mjs', 'alteracoes', sha),
          copiaBase: { dir: caso.local === 'B' ? outra.dir : copia.dir, sha: copia.sha, removida: true, vinculados: [], hashesDosTestes: mapas[caso.mapa] } };
      },
      'recoleta:hashes-copia:tdd': pedido => {
        assert.ok(pedido.prompt.includes(JSON.stringify(registroDaCopia)));
        const { dir, sha, hashesDosTestes } = JSON.parse(readFileSync(registroDaCopia, 'utf8'));
        return { dir, sha, hashesDosTestes };
      },
      'ponytail:': o => {
        const basePedida = /inspecionar-git\.mjs' diff '\[[^'\n]*\]' '([0-9a-f]+)'/.exec(o.prompt)?.[1];
        assert.equal(basePedida, aprovado);
        const diff = script('inspecionar-git.mjs', 'diff', '[]', basePedida);
        assert.deepEqual([...diff.rastreados.matchAll(/^diff --git a\/(.*?) b\//gm)].map(m => m[1]), [producao, segundo]);
        return DEFAULTS['ponytail:'](o);
      },
      'validar:': o => {
        assert.equal(medir(workspace).status, 0);
        const r = DEFAULTS['validar:'](o);
        r.qualityInventory.files.push({ path: apoio, status: 'text', lines: 1, bytes: 2 });
        return { ...r, hashesDosTestes: hashes() };
      },
    }, undefined, p => p.label === 'tdd:vermelho' && caso.vinculo !== 'ausente' ? { execucaoDaCopia } : {});
    assert.equal(chamadas.filter(c => c.label === 'recoleta:hashes-copia:tdd').length, caso.leituras ?? 0);
    if (caso.erro) {
      assert.match(resultado.detalhe, caso.erro);
      assert.equal(resultado.fase, 'TDD');
      assert.ok(!chamadas.some(p => p.label.startsWith('impl:')));
      assert.equal(resultado.tdd.vermelhoConfirmado, false);
      if (caso.local === 'B') assert.equal(resultado.tdd.copia, null);
      continue;
    }
    assert.match(resultado.tdd.copia.origemDosHashes, /cwd do spawn de T1/);
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.deepEqual(resultado.tdd.apoio, [apoio]);
    assert.deepEqual(resultado.tdd.implementacaoPreexistente.arquivos, [producao, segundo]);
    assert.equal(chamadas.filter(c => c.label === 'recoleta:apoio:tdd').length, 1);
    assert.equal(chamadas.filter(c => c.label === 'tdd:vermelho').length, 1);
    assert.deepEqual(hashes(), hashesIniciais);
    assert.equal(git('diff', sha), diffInicial);
    assert.equal(git('status', '--porcelain=v1'), statusInicial);
  }
});

test('replay Codex: retomada com vermelho na base mede na cópia e fecha verde sem continuidade', async (t) => {
  const { DEFAULTS, repro, idsDoSchema, execucao, TESTE, HASH_A, HASH_B } = fixtures();
  // Execução coerente (decisão 13, furo 3): a cópia é da baseRef pedida, e alteracoes resolveu a
  // mesma base para o mesmo sha. Um sha arbitrário na cópia agora é erro TDD, não vermelho na base.
  // Desde a decisão 24 a baseRef é o SHA completo, e os dois shas são iguais a ela.
  const shaBase = `abc1234${'f'.repeat(33)}`;
  const base = { ...ARGS, baseRef: shaBase, vermelhoNaBase: true };
  const dir = '/tmp/odin-base-Ab123c';
  const observacao = p => p.label === 'tdd:vermelho' ? { execucaoDaCopia: { dir, sha: shaBase, origem: 'evento T1 do executor', hashesDosTestes: { [TESTE]: HASH_A } } } : {};
  const naCopia = (hash) => (o) => ({ ...DEFAULTS['tdd:vermelho'](o), execucoes: idsDoSchema(o).map((x) => execucao(x, false)),
    alteracoes: { comparadoCom: shaBase, sha: shaBase, alterados: [TESTE, 'src/a.js'], adicionados: [TESTE] },
    copiaBase: { dir, sha: shaBase, hashesDosTestes: { [TESTE]: hash }, removida: true, vinculados: [] } });
  const ok = await replay(t, base, { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')] }), 'tdd:vermelho': naCopia(HASH_A) }, undefined, observacao);
  assert.equal(ok.resultado.status, 'verde', JSON.stringify(ok.resultado));
  assert.equal(ok.resultado.tdd.modo, 'base');
  assert.equal(ok.resultado.tdd.continuidade, null);
  assert.ok(ok.chamadas.find((c) => c.label === 'tdd:vermelho').prompt.includes(`copia-base.mjs' criar '${shaBase}'`));
  const divergente = await replay(t, base, { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')] }), 'tdd:vermelho': naCopia(HASH_B) }, undefined, observacao);
  assert.equal(divergente.resultado.status, 'erro');
  assert.equal(divergente.resultado.fase, 'TDD');
  // Na base o "não" do operário diz que os testes não estão prontos ou não cobrem o critério: bloqueia.
  const nao = await replay(t, base, { 'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1')], problemas: ['o teste de C1 não cobre o caso de borda'] }), 'tdd:vermelho': naCopia(HASH_A) }, undefined, observacao);
  assert.equal(nao.resultado.status, 'bloqueado', JSON.stringify(nao.resultado));
  assert.equal(nao.resultado.motivo, 'nao-confirmado');
  assert.ok(!nao.chamadas.some((c) => c.label.startsWith('impl:')));
  await recusa(t, base, { 'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1')] }), 'tdd:vermelho': (o) => { const r = naCopia(HASH_A)(o); delete r.copiaBase; return r; } }, 'tdd:vermelho');
});

// Decisão 24 do dono (2026-11-03): baseRef só como SHA completo. O bridge entrega o erro de Args do
// controlador sincronizado antes de qualquer pedido de trabalho, com o valor e o comando do SHA.
test('replay Codex: baseRef que não é SHA completo encerra em Args sem pedir trabalho', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'codex-odin-baseref-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const sha = `abc1234${'f'.repeat(33)}`;
  for (const [i, baseRef] of ['main', 'v3.24.0', '20261103', sha.slice(0, 7), sha.slice(0, 39), 'HEAD~1', 42].entries()) {
    const saida = await iniciar(PACOTE, join(dir, `run-${i}`), { ...ARGS, baseRef, vermelhoNaBase: true });
    assert.equal(saida.status, 'concluido', JSON.stringify(baseRef));
    assert.equal(saida.resultado.status, 'erro', JSON.stringify(baseRef));
    assert.equal(saida.resultado.fase, 'Args', JSON.stringify(baseRef));
    assert.ok(saida.resultado.detalhe.includes(`recebi ${JSON.stringify(baseRef)}`), saida.resultado.detalhe);
    assert.ok(saida.resultado.acao.includes("git rev-parse --verify '<ref>^{commit}'"), saida.resultado.acao);
    assert.ok(saida.resultado.acao.includes('origem aprovada'), saida.resultado.acao);
  }
  for (const baseRef of [sha, '0123456789abcdef'.repeat(4)]) {
    const saida = await iniciar(PACOTE, join(dir, `ok-${baseRef.length}`), { ...ARGS, baseRef, vermelhoNaBase: true });
    assert.equal(saida.status, 'aguardando', `${baseRef.length} hex: o run segue para o trabalho`);
  }
});

test('replay Codex: rebaseline com validação anterior igual reaproveita a suíte longa', async (t) => {
  const { DEFAULTS, repro, idsDoSchema, execucao, IMP_C } = fixtures();
  const reb = { criteriosAprovados: ['C1'], motivo: 'retomada tardia', autorizadoPor: 'dono', registradaEm: '2026-11-01', validacaoAnterior: { impressao: IMP_C, comandos: ['npm test'], verde: true } };
  const { resultado, chamadas } = await replay(t, { ...ARGS, rebaselineTdd: reb }, {
    'tdd:portao': () => ({ vermelhoConfirmado: false, testes: [repro('C1')] }),
    'tdd:vermelho': (o) => ({ ...DEFAULTS['tdd:vermelho'](o), execucoes: idsDoSchema(o).map((x) => execucao(x, true)) }),
  });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(resultado.tdd.continuidade.rebaseline.implementacaoAnterior.criterios, ['C1']);
  assert.equal(resultado.validacoesReaproveitadas.length, 1);
  assert.ok(chamadas.some((c) => c.label === 'impressao:i1' && c.papel === 'odin:mecanico'));
});

// 2.6.0, parte 2: o bridge valida schema com additionalProperties:false no IMPL_SCHEMA e no
// AUDITORIA_SCHEMA, e enum aninhado em falhas. Campo novo que só existisse no prompt seria recusado
// aqui como "campo extra" (o semCriacao da outra 2.5 era recusado pelo schema da 2.5.0).
test('replay Codex: semCriacao, criacoesSemRelato e buscaChamadores passam pelo bridge, e a impressão exclui a SPEC', async (t) => {
  const { DEFAULTS } = fixtures();
  const { resultado, chamadas } = await replay(t, ARGS, {
    'impl:': () => ({ status: 'concluida', resumo: 'corrigi o comando do README', escada: [], semCriacao: true, arquivosTocados: ['README.md'] }),
    'validar:': o => { const value = DEFAULTS['validar:'](o); value.qualityInventory.files.push({ path: 'README.md', lines: 12, bytes: 240, status: 'text' }); return value; },
    'ponytail:': (pedido) => ({ ...DEFAULTS['ponytail:'](pedido), criacoesSemRelato: [], abstracoesUsoUnico: [{ arquivo: 'src/a.js', oQue: 'Wrapper', unicoChamador: 'src/b.js', buscaChamadores: 'git grep -n -w Wrapper: 3' }] }),
    'confirmar:': () => ({ real: false, bloqueante: false, porque: 'três chamadores' }),
  });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(resultado.ponytail.escada, [{ iteracao: 1, unidade: 'U1', semCriacao: true, arquivos: ['README.md'] }]);
  assert.match(chamadas.find((c) => c.label === 'validar:i1').prompt, /--impressao '\["spec\.md"\]'/);
  assert.deepEqual(resultado.validacaoFinal.excluidos, ['spec.md']);
  assert.match(chamadas.find((c) => c.label === 'confirmar:i1').prompt, /git grep -n -w Wrapper: 3/);
});

test('replay Codex: falha só de ambiente encerra como erro de ambiente, e natureza fora do enum é recusada', async (t) => {
  const { DEFAULTS } = fixtures();
  const ambiente = {
    comando: 'uv run pytest', resumo: 'a ferramenta falhou ao abrir o cache', natureza: 'ambiente',
    evidencia: 'PermissionError: [Errno 13] Permission denied: ~/.cache/uv',
  };
  const { resultado, chamadas } = await replay(t, { ...ARGS, validacoes: ['uv run pytest'] }, { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [ambiente] }) });
  assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
  assert.equal(resultado.fase, 'Validar');
  assert.equal(resultado.motivo, 'ambiente');
  assert.ok(!chamadas.some((c) => c.label.startsWith('ponytail:')), 'a falha de ambiente não vira correção nem revisão');
  await recusa(t, ARGS, { 'validar:': (o) => ({ ...DEFAULTS['validar:'](o), verde: false, falhas: [{ comando: 'npm test', resumo: 'x', natureza: 'infra' }] }) }, 'validar:i1');
});

test('cópia sincronizada do helper de hashes calcula a impressão da worktree no pacote Codex', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'codex-odin-impressao-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...a) => { const r = spawnSync('git', a, { cwd: dir, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  git('init', '-q');
  writeFileSync(join(dir, 'a.js'), 'x\n');
  git('add', 'a.js');
  git('-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'f');
  const script = join(PACOTE, 'shared', 'skills', 'dev-loop', 'scripts', 'hashes-testes.mjs');
  const r = spawnSync(process.execPath, [script, '--impressao'], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(JSON.parse(r.stdout).impressao, /^[a-f0-9]{64}-[a-f0-9]{8}$/);
});

// Iteração 2 (revisão adversarial): o modo Solo e a entregar nativos ainda descreviam o portão antigo.
test('Solo e entregar nativos usam reprodução e preservação, não o portão antigo', () => {
  const exec = ler('skills/dev-loop/references/desfecho-e-solo.md');
  const solo = exec.slice(exec.indexOf('Solo permitido'));
  assert.match(solo, /reprodução/);
  assert.match(solo, /preservação/);
  const entregar = ler('skills/entregar/SKILL.md');
  assert.doesNotMatch(entregar, /Software exige testes vermelhos pelo motivo correto/);
  assert.match(entregar, /reprodução/);
});

// Decisão do dono de 2026-11-03: no Solo, a exceção ao portão passa para o Loop no perfil máximo.
// Estes casos travam a INSTRUÇÃO ESCRITA das skills nativas e das cópias em shared, não o
// comportamento do agente: o bridge prova o erro de Args fora do perfil maximo (replay acima);
// o Solo não passa pelo bridge, então nada aqui prova que um agente obedece ao que está escrito.
const plano = (texto) => texto.replace(/\s+/g, ' ');
const trecho = (texto, inicio, fim) => {
  const i = texto.indexOf(inicio);
  assert.ok(i >= 0, `marcador ausente: ${inicio}`);
  const j = fim ? texto.indexOf(fim, i + inicio.length) : texto.length;
  assert.ok(j >= 0, `marcador ausente: ${fim}`);
  return texto.slice(i, j);
};
const EXCECAO = /sem (nenhuma reprodução )?vermelh|nenhuma reprodução vermelha|autorizacoesTdd|exceção humana|a exceção/i;
const PERFIL_MAXIMO = /perfil (\*\*)?(`maximo`|[Mm]áximo)/;
const CONTEXTO_LOOP = /Loop|harness|dev-loop|script|\brun\b|Args/i;
// "sem passar para o Loop" não sai do Solo: a negação logo antes não conta como passagem.
const SAI_DO_SOLO = /(?<!sem |não )passa(r)? (a entrega )?para (o modo Loop|o Loop|este Loop|cá)|nunca segue no Solo|não segue no Solo/;
// Mesma heurística da suíte Claude (portao-tdd-docs.test.mjs): exceção condicionada ao perfil
// máximo sem dizer que é no Loop, ou exceção no Solo sem mandar a entrega para o Loop, cite
// perfil ou não.
const frasesAmbiguas = (texto) => plano(texto).split(/\.\s/).filter((f) => EXCECAO.test(f) && (
  (PERFIL_MAXIMO.test(f) && !CONTEXTO_LOOP.test(f)) ||
  (/\bSolo\b/.test(f) && !SAI_DO_SOLO.test(f))
));

test('decisão 12: a heurística reprova frase que deixa a exceção seguir no Solo, com ou sem perfil', () => {
  for (const f of [
    'No Solo, a entrega segue sem nenhuma reprodução vermelha com a frase do dono citada literalmente no Log. ',
    'No Solo, a exceção vale no perfil `maximo`, sem passar para o Loop. ',
    'Sem nenhuma reprodução vermelha, a exceção vale no perfil `maximo`. ',
  ]) assert.equal(frasesAmbiguas(f).length, 1, f);
  for (const f of [
    'No Solo, a exceção não segue: a entrega passa para o Loop no perfil `maximo`. ',
    'A exceção só vale no perfil `maximo` do bridge (fora dele é erro de Args). ',
  ]) assert.deepEqual(frasesAmbiguas(f), [], f);
});

test('decisão 12: a entregar nativa manda a exceção do Solo para o Loop no perfil maximo, com opt-in registrado', () => {
  const passo = plano(trecho(ler('skills/entregar/SKILL.md'), '\n5. Software exige', '\n6. '));
  assert.match(passo, /nunca segue no Solo/);
  assert.match(passo, /passa para o Loop \(dev-loop\) no perfil `maximo`/);
  assert.match(passo, /run novo com `autorizacoesTdd`/);
  assert.match(passo, /citada literalmente/);
  assert.match(passo, /opt-in de custo[^;]*registrado no Log/);
  assert.match(passo, /escopo e custo não aumentaram/);
  assert.match(passo, /bloqueada no portão/);
  // Sem subagentes não há Loop: bloqueia sem pedir o opt-in.
  assert.match(passo, /sem subagentes para o Loop \(aí sem pedir o opt-in\), fica bloqueada no portão/);
  assert.match(passo, /Vale por fase, critério a critério/);
  assert.match(passo, /fases já implementadas no Solo[^.]*`baseRef` do Log com `vermelhoNaBase: true`[^.]*`autorizacoesTdd` cobre só os critérios sem vermelho/);
  assert.match(passo, /sem `vermelhoNaBase`, o portão bloqueia com `implementacao-preexistente`/);
});

test('decisão 12: dev-loop nativa e execução separam o harness (maximo ou erro de Args) do Solo (passa para o Loop)', () => {
  const passo4 = ler('skills/dev-loop/SKILL.md').split('\n').find((l) => l.startsWith('4. Ausência de vermelho')) ?? '';
  assert.match(passo4, /perfil `maximo` \(fora dele é erro de Args antes de qualquer agente\)/);
  assert.match(passo4, /No Solo não há exceção[^.]*passa para este Loop no perfil `maximo`/);
  assert.match(passo4, /opt-in[^.]*registrado no Log/);
  assert.match(passo4, /Sem esse opt-in, ou sem subagentes, fica bloqueada no portão/);
  assert.match(passo4, /passa para cá com fases já implementadas no Solo[^.]*`baseRef` \+ `vermelhoNaBase: true`[^.]*só os critérios sem vermelho/);
  const solo = plano(trecho(ler('skills/dev-loop/references/desfecho-e-solo.md'), 'Solo permitido'));
  assert.match(solo, /o Solo não segue com exceção, nem com autorrevisão pelas lentes do perfil `maximo`/);
  assert.match(solo, /passa para o Loop[^.]*perfil `maximo`[^.]*`autorizacoesTdd`/);
  assert.match(solo, /opt-in de custo[^.]*registrado no Log/);
  assert.match(solo, /bloqueada no portão/);
  assert.match(solo, /Vale por fase, critério a critério, mesmo ao lado de outras reproduções vermelhas/);
  assert.match(solo, /fases já implementadas no Solo[^.]*`baseRef` \+ `vermelhoNaBase: true`[^.]*só os critérios sem vermelho/);
  assert.match(plano(ler('skills/dev-loop/references/args.md')), /`vermelhoNaBase: true` \(usa a `baseRef` conferida\): retomada com a implementação já na worktree, inclusive fases já implementadas no Solo quando a entrega passa para o Loop/);
});

test('decisão 12: a cópia em shared do resumo canônico separa os modos', () => {
  const portao = plano(trecho(ler('shared/skills/dev-loop/references/escada-ponytail.md'), '## 🔴 Portão TDD (resumo canônico)', 'No harness esses invariantes'));
  assert.doesNotMatch(portao, /citada literalmente e no perfil `maximo`/);
  assert.match(trecho(portao, '**Harness do `dev-loop`:**', '**Solo da `entregar`'), /só vale no perfil `maximo`[^]*erro na fase `Args`/);
  const solo = trecho(portao, '**Solo da `entregar`');
  assert.match(solo, /nunca segue no Solo/);
  assert.match(solo, /passa para o modo Loop \(skill `dev-loop`\) no perfil `maximo`/);
  assert.match(solo, /opt-in de custo do Loop[^.]*registrado no Log/);
  assert.match(solo, /Vale por fase, critério a critério/);
  assert.match(solo, /fases já implementadas no Solo[^.]*`vermelhoNaBase: true`/);
  const spec = plano(ler('shared/skills/dev-loop/references/spec-template.md'));
  assert.match(spec, /não abre o portão sem autorização registrada do dono num Loop em perfil `maximo` \(no Solo, a entrega passa para o Loop/);
});

test('decisão 12: nenhuma doc do pacote odin condiciona a exceção ao perfil máximo fora do Loop, nem a deixa seguir no Solo', () => {
  for (const rel of ['skills/entregar/SKILL.md', 'skills/dev-loop/SKILL.md', ...['execucao', 'plano-e-modelos', 'args', 'portao-no-bridge', 'validacao-e-revisao-no-bridge', 'desfecho-e-solo'].map(f => `skills/dev-loop/references/${f}.md`), 'RUNTIME.md',
    'shared/skills/dev-loop/references/escada-ponytail.md', 'shared/skills/entregar/CONTRATO.md', 'shared/skills/dev-loop/CONTRATO.md',
    'shared/skills/entregar/references/planejamento-da-spec.md', 'shared/skills/entregar/references/commit-e-pr.md',
    'shared/skills/entregar/references/continuidade-e-retomada.md', 'shared/skills/dev-loop/references/spec-template.md',
    'shared/skills/dev-loop/references/portao-tdd.md', 'shared/skills/dev-loop/references/entrada-e-plano-de-custo.md',
    'shared/skills/dev-loop/references/fallback-sequencial.md', 'shared/skills/dev-loop/references/desfechos.md',
    'shared/skills/entregar/references/implementacao-e-validacao.md']) {
    assert.deepEqual(frasesAmbiguas(ler(rel)), [], `codex/plugins/odin/${rel}`);
  }
});

test('bridge Odin devolve erro de Args sem despacho quando validacoes chega como texto', async t => {
  const { resultado, chamadas } = await replay(t, { ...ARGS, validacoes: 'npm test' });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.fase, 'Args');
  assert.match(resultado.detalhe, /validacoes/);
  assert.deepEqual(chamadas, []);
});

test('bridge Odin pede evidência antes de aceitar uma falha de ambiente relatada', async t => {
  const { DEFAULTS } = fixtures();
  const falhaSemProva = { comando: 'comando-fora-do-plano', resumo: 'falhou', natureza: 'ambiente' };
  const falhaVerificada = { comando: 'npm test', resumo: 'cache sem permissão', natureza: 'ambiente', evidencia: 'EACCES: permission denied ao criar o cache do runner' };
  const { resultado, chamadas } = await replay(t, ARGS, {
    'validar:': p => ({ ...DEFAULTS['validar:'](p), verde: false, falhas: [falhaSemProva] }),
    'recoleta:falhas:': () => ({ falhas: [falhaVerificada] }),
  });
  assert.equal(chamadas.filter(c => c.label === 'recoleta:falhas:i1').length, 1);
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 1);
  assert.equal(resultado.motivo, 'ambiente');
  assert.deepEqual(resultado.detalhe, [falhaVerificada]);
});

test('bridge Odin transporta a recoleta sem transformar vermelho sem causa em três implementações', async t => {
  const { DEFAULTS } = fixtures();
  const { resultado, chamadas } = await replay(t, ARGS, {
    'validar:': p => ({ ...DEFAULTS['validar:'](p), verde: false, falhas: [] }),
    'recoleta:falhas:': () => ({ falhas: [] }),
  });
  assert.equal(resultado.status, 'erro');
  assert.equal(resultado.campo, 'falhas');
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 1);
  assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:falhas:')).length, 1);
});

for (const alterado of [false, true]) {
  test(`bridge retoma a segunda implementação com a divergência da SPEC e preserva o inventário anterior: rascunho ${alterado ? 'alterado' : 'intacto'}`, async t => {
    const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'odin-rascunho-')));
    t.after(() => rmSync(workspace, { recursive: true, force: true }));
    const scriptsDir = join(PACOTE, 'shared/skills/dev-loop/scripts');
    const args = { ...ARGS, workspaceRoot: workspace, scriptsDir };
    const { DEFAULTS, TESTE, repro, execucao } = fixtures(args);
    const comando = repro('C1').comando;
    const sintaxe = 'SyntaxError: missing ) after argument list';
    const evidencia = 'EACCES: permission denied ao abrir o cache';
    const rascunho = 'notas-locais.txt';
    const opcoes = { cwd: workspace, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } };
    const git = (...params) => execFileSync('git', params, opcoes);
    git('init', '-q');
    mkdirSync(join(workspace, 'src'));
    mkdirSync(join(workspace, 'tests'));
    writeFileSync(join(workspace, args.specPath), '# SPEC\n');
    writeFileSync(join(workspace, 'src/a.js'), 'export const a = 1;\n');
    git('add', '--', args.specPath, 'src/a.js');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
    const origem = git('rev-parse', 'HEAD').trim();
    args.origemBase = { step5: origem };
    writeFileSync(join(workspace, rascunho), 'inicial\n');
    const inventario = p => {
      const pathsJson = /inspecionar-git\.mjs' quality(?: --recibo)? '(\[[^'\n]*\])'/.exec(p.prompt)[1];
      return JSON.parse(execFileSync(process.execPath, [join(scriptsDir, 'inspecionar-git.mjs'), 'quality', ...(p.prompt.includes(' --recibo') ? ['--recibo', pathsJson, origem, '--pedido', / --pedido '([^']+)'/.exec(p.prompt)[1]] : [pathsJson, origem])], opcoes));
    };
    let implementacoes = 0;
    const { resultado, chamadas } = await replay(t, args, {
      'spec:inventario': p => ({ qualityInventory: inventario(p) }),
      'tdd:portao': () => {
        writeFileSync(join(workspace, TESTE), '// teste da SPEC\n');
        return DEFAULTS['tdd:portao']();
      },
      'tdd:inventario': p => ({ qualityInventory: inventario(p) }),
      'impl:': p => {
        implementacoes++;
        if (alterado && implementacoes === 1) writeFileSync(join(workspace, rascunho), 'mudanca\n');
        if (implementacoes === 2) {
          assert.ok(p.prompt.includes(sintaxe));
          assert.ok(p.prompt.includes(evidencia));
          assert.equal(p.prompt.includes(rascunho), alterado);
          if (alterado) {
            assert.match(p.prompt, /Arquivo preexistente alterado sem relato/);
            return { ...DEFAULTS['impl:'](p), arquivosTocados: ['src/a.js', rascunho] };
          }
        }
        return DEFAULTS['impl:'](p);
      },
      'validar:': p => {
        const resposta = { ...DEFAULTS['validar:'](p), qualityInventory: inventario(p) };
        if (p.label === 'validar:i2') {
          assert.equal(resposta.qualityInventory.files.some(f => f.path === rascunho), alterado);
          return resposta;
        }
        return { ...resposta, verde: false, execucoes: [{ ...execucao('T1', false, 'infra', 0), resumo: sintaxe }],
          falhas: [{ comando, natureza: 'ambiente', resumo: 'cache inacessível', evidencia }] };
      },
    }, p => p.label === 'impl:U1' && implementacoes === 1);
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.equal(implementacoes, 2);
    assert.deepEqual(chamadas.filter(c => /^(spec:|tdd:)/.test(c.label)).map(c => c.label),
      ['spec:ids', 'spec:validar', 'spec:inventario', 'tdd:portao', 'tdd:vermelho', 'tdd:inventario']);
    assert.equal(readFileSync(join(workspace, rascunho), 'utf8'), alterado ? 'mudanca\n' : 'inicial\n');
    assert.equal(git('ls-files', '--others', '--exclude-standard', '--', rascunho).trim(), rascunho);
  });
}

async function replayMedicaoParcial(t, testeAlteraProducao) {
  const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'odin-medicao-')));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const scriptsDir = join(PACOTE, 'shared/skills/dev-loop/scripts');
  const args = { ...ARGS, workspaceRoot: workspace, scriptsDir };
  const { DEFAULTS, repro, controle } = fixtures(args);
  const caminho = 'tests/test_valor.py';
  const modulo = 'tests.test_valor.Valor.test_controle';
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const comandoControle = `${python} -m unittest -v tests/test_valor.py -k '*.Valor.test_controle'`;
  const comandoRepro = `${python} -m unittest tests/test_valor.py -k '*.Valor.test_novo'`;
  const opcoes = { cwd: workspace, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_CONFIG_NOSYSTEM: '1', PYTHONDONTWRITEBYTECODE: '1' } };
  const git = (...params) => execFileSync('git', params, opcoes);
  const script = (nome, ...params) => JSON.parse(execFileSync(process.execPath, [join(scriptsDir, nome), ...params], opcoes));
  const hashes = () => script('hashes-testes.mjs', JSON.stringify([caminho]));
  const impressao = () => script('hashes-testes.mjs', '--impressao').impressao;
  const medidos = [];
  function medir(id, comando, pedido) {
    assert.ok(pedido.prompt.includes(comando), 'o comando executado precisa ser o que o mecânico recebeu');
    const recebido = pedido.prompt.split(`- ${id} (`)[1].match(/^[^\n`]*`([^`]+)`/)[1];
    assert.ok(recebido.includes('unittest-arquivo.py'), recebido);
    const proc = spawnSync(recebido, { ...opcoes, shell: true });
    assert.ifError(proc.error);
    const saida = proc.stdout + proc.stderr;
    assert.match(saida, /Ran 1 test\b/);
    if (proc.status !== 0) assert.match(saida, /AssertionError: 1 != 2/);
    medidos.push([pedido.label, id, proc.status]);
    const linhas = saida.trim().split(/\r?\n/);
    const resumo = proc.status === 0 ? linhas.at(-1) : linhas.find(linha => linha.startsWith('AssertionError:'));
    return { teste: id, exitCode: proc.status, exitZero: proc.status === 0, tipoFalha: proc.status === 0 ? 'nenhuma' : 'assercao', casos: 1, resumo,
      resultadosDosCasos: [{ nome: comando === comandoControle ? modulo : 'tests.test_valor.Valor.test_novo', resultado: proc.status ? 'assercao' : 'passou' }],
      ...(comando === comandoControle ? { resultadoUnittest: linhas[0] } : {}) };
  }
  git('init', '-q');
  mkdirSync(join(workspace, 'tests'));
  writeFileSync(join(workspace, 'tests/__init__.py'), '');
  mkdirSync(join(workspace, 'src'));
  writeFileSync(join(workspace, 'src/a.js'), '1\n');
  writeFileSync(join(workspace, 'spec.md'), 'C1 e C2\n');
  git('add', '.');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'base');
  const testes = [
    { ...repro('C1', caminho), casosPrevistos: ['tests.test_valor.Valor.test_novo'], comando: comandoRepro },
    { ...controle('C2', caminho), casosPrevistos: [modulo], comando: python + ' -m unittest ' + modulo },
  ];
  const { resultado, chamadas, runDir } = await replay(t, args, {
    ...specCom(DEFAULTS, ['C1', 'C2'], ['C2']),
    'tdd:portao': () => {
      writeFileSync(join(workspace, caminho), [
        'import unittest', 'from pathlib import Path', "valor = int(Path('src/a.js').read_text())", 'class Valor(unittest.TestCase):',
        '    def test_novo(self):',
        ...(testeAlteraProducao ? ["        self.addCleanup(lambda: Path('src/a.js').write_text('2'))"] : []),
        '        self.assertEqual(valor, 2)',
        testeAlteraProducao ? '    def test_controle(self): self.assertEqual(valor, 2)' : '    def test_controle(self): self.assertGreater(valor, 0)', '',
      ].join('\n'));
      return { vermelhoConfirmado: true, testes };
    },
    'recoleta:comandos:tdd': p => {
      assert.ok(p.prompt.includes(modulo));
      assert.ok(p.prompt.includes(caminho));
      return { comandos: { T2: comandoControle } };
    },
    'tdd:vermelho': p => {
      const impressaoAntes = impressao();
      const execucoes = [medir('T1', comandoRepro, p)];
      return { ...DEFAULTS['tdd:vermelho'](p), execucoes, hashesDosTestes: hashes(),
        impressaoAntes, impressaoWorktree: impressao(), alteracoes: script('inspecionar-git.mjs', 'alteracoes') };
    },
    'recoleta:execucoes:tdd': p => {
      assert.ok(!p.prompt.includes(comandoRepro), 'o vermelho já medido fica fora do pedido');
      const impressaoAntes = impressao();
      return { impressaoAntes, execucoes: [medir('T2', comandoControle, p)], hashesDosTestes: hashes(), impressaoWorktree: impressao() };
    },
    'impl:': p => {
      assert.equal(medidos.length, 2);
      writeFileSync(join(workspace, 'src/a.js'), '2\n');
      return DEFAULTS['impl:'](p);
    },
    'validar:': p => {
      const resposta = DEFAULTS['validar:'](p);
      resposta.qualityInventory = script('inspecionar-git.mjs', 'quality', JSON.stringify(['src/a.js', caminho, 'spec.md']));
      return { ...resposta, execucoes: [medir('T1', comandoRepro, p), medir('T2', comandoControle, p)], hashesDosTestes: hashes() };
    },
  }, p => p.label === 'recoleta:comandos:tdd' || p.label === 'recoleta:execucoes:tdd');
  if (testeAlteraProducao) {
    assert.equal(resultado.status, 'erro', JSON.stringify(resultado));
    assert.equal(resultado.campo, 'execucoes');
    assert.notEqual(resultado.medicaoParcial.impressaoAntes, resultado.medicaoParcial.impressaoWorktree);
    assert.deepEqual(medidos, [['tdd:vermelho', 'T1', 1]]);
    assert.ok(!chamadas.some(c => c.label === 'recoleta:execucoes:tdd' || c.label.startsWith('impl:')));
    return;
  }
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(medidos, [['tdd:vermelho', 'T1', 1], ['recoleta:execucoes:tdd', 'T2', 0], ['validar:i1', 'T1', 0], ['validar:i1', 'T2', 0]]);
  assert.deepEqual(chamadas.slice(0, 9).map(c => c.label), ['spec:ids', 'spec:validar', 'spec:inventario', 'tdd:portao',
    'recoleta:comandos:tdd', 'tdd:vermelho', 'recoleta:execucoes:tdd', 'tdd:inventario', 'impl:U1']);
  const { respostas } = JSON.parse(readFileSync(join(runDir, 'state.json')));
  assert.equal(respostas[chamadas[3].id].resultado.testes[1].comando, python + ' -m unittest ' + modulo);
  assert.deepEqual(respostas[chamadas[5].id].resultado.execucoes.map(e => e.teste), ['T1']);
  const [controleRecebido] = respostas[chamadas[6].id].resultado.execucoes;
  assert.match(controleRecebido.resultadoUnittest, /^test_controle .* \.\.\. ok$/);
  assert.equal(resultado.tdd.execucoes[1].resultadoUnittest, controleRecebido.resultadoUnittest);
}

test('bridge recupera a declaração por módulo e mede o caso ausente em outro processo', t => replayMedicaoParcial(t, false));
test('bridge recusa combinar medições quando o primeiro teste altera a produção', t => replayMedicaoParcial(t, true));

test('o mecânico mede somente o argumento de arquivo protegido e retoma o pedido em outro processo', async t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'odin-comando-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'pkg'));
  const scripts = join(PACOTE, 'shared/skills/dev-loop/scripts');
  const arquivo = 'a.test.js';
  const vizinho = 'pkg/a.test.js';
  const teste = (nome, expressao) => `require('node:test')('${nome}', () => require('node:assert/strict').ok(${expressao}));\n`;
  writeFileSync(join(root, arquivo), teste('a.test.js raiz', 'require("./valor")'));
  writeFileSync(join(root, vizinho), teste('a.test.js vizinho', 'true'));
  const args = { ...ARGS, workspaceRoot: root, scriptsDir: scripts };
  const { DEFAULTS, execucao } = fixtures(args);
  const comandos = [
    ['node --test pkg/a.test.js', false],
    ['node --test --test-name-pattern=a.test.js pkg/a.test.js', false],
    ['node --test --test-name-pattern a.test.js pkg/a.test.js', false],
    ['node --test --test-name-pattern=a.test.js "./a.test.js"', true],
  ];
  const hashes = () => JSON.parse(execFileSync(process.execPath, [join(scripts, 'hashes-testes.mjs'), JSON.stringify([arquivo])], { cwd: root }));
  for (const [comando, pertence] of comandos) {
    writeFileSync(join(root, 'valor.js'), 'module.exports = false;\n');
    const opts = { cwd: root, shell: true, encoding: 'utf8', env: { ...process.env } };
    delete opts.env.NODE_TEST_CONTEXT;
    const medir = () => spawnSync(comando, opts);
    const observado = medir();
    assert.equal(observado.status, pertence ? 1 : 0, observado.stdout);
    assert.match(observado.stdout, pertence ? /a.test.js raiz/ : /a.test.js vizinho/);
    const executarPedido = pedido => {
      const recebido = /- T1 \([^\n)]+\): `([^`\n]+)`/.exec(pedido.prompt)?.[1];
      assert.equal(recebido, comando);
      const saida = spawnSync(recebido, opts);
      assert.match(saida.stdout, /a\.test\.js raiz/);
      return [{ ...execucao('T1', saida.status === 0), resultadosDosCasos: [{ nome: 'a.test.js raiz', resultado: saida.status ? 'assercao' : 'passou' }] }];
    };
    const { resultado, chamadas } = await replay(t, args, {
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ criterio: 'C1', casosPrevistos: ['a.test.js raiz'], tipo: 'reproducao', path: arquivo, comando, motivoFalha: 'o valor deveria ser verdadeiro' }] }),
      'tdd:vermelho': p => ({ execucoes: executarPedido(p), hashesDosTestes: hashes(), alteracoes: { comparadoCom: 'HEAD', alterados: [arquivo], adicionados: [arquivo] }, acrescimos: odinFixtures.acrescimosDoPedido(p.prompt) }),
      'impl:': () => { writeFileSync(join(root, 'valor.js'), 'module.exports = true;\n'); return DEFAULTS['impl:'](); },
      'validar:': p => ({ ...DEFAULTS['validar:'](p), hashesDosTestes: hashes(), execucoes: executarPedido(p), qualityInventory: DEFAULTS['spec:inventario'](p).qualityInventory }),
    }, p => p.label === 'tdd:vermelho');
    assert.deepEqual(chamadas.filter(c => c.label === 'tdd:vermelho').map(c => c.label), pertence ? ['tdd:vermelho'] : [], comando);
    assert.equal(resultado.status, pertence ? 'verde' : 'bloqueado', resultado.detalhe);
    if (!pertence) assert.match(resultado.detalhe, /próprio arquivo protegido/);
  }
});

test('unittest só mede o arquivo protegido quando o import corresponde ao caminho selecionado', async t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'odin-origem-unittest-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scriptsDir = join(PACOTE, 'shared/skills/dev-loop/scripts');
  const args = { ...ARGS, workspaceRoot: root, scriptsDir };
  const { DEFAULTS, repro, execucao } = fixtures(args);
  const arquivo = 'tests/test_widget.py';
  const cmd = (process.platform === 'win32' ? 'python' : 'python3') + ' -B -m unittest ' + arquivo;
  mkdirSync(join(root, 'tests/test_widget'), { recursive: true });
  writeFileSync(join(root, 'tests/__init__.py'), '');
  const fonte = valor => "import unittest\nclass Widget(unittest.TestCase):\n    def test_widget(self):\n        self.assertTrue(" + valor + ")\n";
  writeFileSync(join(root, arquivo), fonte('False'));
  writeFileSync(join(root, 'tests/test_widget/__init__.py'), fonte('True'));
  const opcoes = { cwd: root, shell: true, encoding: 'utf8' };
  assert.equal(spawnSync(cmd, opcoes).status, 0, 'o unittest sem conferência executa o pacote vizinho');
  const hashesDosTestes = JSON.parse(execFileSync(process.execPath, [join(scriptsDir, 'hashes-testes.mjs'), JSON.stringify([arquivo])], { cwd: root }));
  let medicao;
  const { resultado, chamadas } = await replay(t, args, {
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [{ ...repro('C1', arquivo), comando: cmd }] }),
    'tdd:vermelho': p => {
      const recebido = /- T1 \([^\n)]+\): `([^`\n]+)`/.exec(p.prompt)[1];
      medicao = spawnSync(recebido, opcoes);
      // Classificação errada do mecânico: só o código real do adaptador veta este falso vermelho.
      const r = execucao('T1', false, 'assercao', 1);
      return { ...DEFAULTS['tdd:vermelho'](p), execucoes: [{ ...r, exitCode: medicao.status, resumo: medicao.stderr.trim() }], hashesDosTestes, alteracoes: { comparadoCom: 'HEAD', alterados: [arquivo], adicionados: [arquivo] } };
    },
  }, p => p.label === 'tdd:vermelho');
  assert.equal(medicao.status, 86);
  assert.match(medicao.stderr, /Origem do unittest divergente.*test_widget.*__init__\.py/);
  assert.equal(resultado.fase, 'TDD');
  assert.ok(!chamadas.some(c => c.label.startsWith('impl:')));
});

for (const interromper of [false, true]) test('retomada em outro processo preserva o reforço tardio com ' + (interromper ? 'erro operacional' : 'morte medida'), async t => {
  const dir = mkdtempSync(join(tmpdir(), 'odin-bridge-reforco-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = join(dir, 'run');
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [join(PACOTE, 'runtime/bridge.mjs'), ...args], { encoding: 'utf8' }));
  const retomadas = [];
  async function transporte(args, agente) {
    let saida = await iniciar(PACOTE, run, args);
    while (saida.status === 'aguardando') {
      const pedido = saida.solicitacoes[0];
      if (pedido.label === 'reforco:arvore:entrada:i4' || retomadas.length) {
        assert.deepEqual(cli('proximo', run), saida);
        retomadas.push(pedido.label);
        const envelope = interromper && pedido.label === 'ponytail:i4'
          ? { erro: 'executor interrompido' }
          : { resultado: await agente(pedido.prompt, pedido), modeloEfetivo: 'fixture-controlada' };
        const resposta = join(dir, 'resposta.json');
        writeFileSync(resposta, JSON.stringify(envelope));
        saida = cli('responder', run, pedido.id, resposta);
      } else {
        const resultado = await agente(pedido.prompt, pedido);
        saida = await responder(PACOTE, run, pedido.id, { resultado, modeloEfetivo: 'fixture-controlada' });
      }
    }
    assert.deepEqual(cli('proximo', run), saida);
    return saida.resultado;
  }
  const diretorioScripts = join(PACOTE, 'shared/skills/dev-loop/scripts');
  const { resultado, medidas } = await entrega(t, { tardia: true, transporte, diretorioScripts });
  if (interromper) {
    assert.equal(resultado.status, 'erro');
    assert.equal(resultado.fase, 'Auditar');
    assert.deepEqual(resultado.continuacao.fases, ['Implementar', 'Validar', 'Auditar']);
    assert.equal(resultado.continuacao.pedidos[0].unidade, 'U1');
    assert.equal(resultado.falhasOperacionais[0].label, 'ponytail:i4');
    assert.equal(medidas.length, 1);
    return;
  }
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(retomadas, ['reforco:arvore:entrada:i4', 'impl:U1', 'reforco:arvore:autoria:i4', 'validar:i4', 'ponytail:i4',
    'rev:corretude:i4', 'rev:seguranca-bordas:i4', 'mutar:medir:i4', 'hashes:reforco:i4', 'reforco:arvore:fim:i4']);
  assert.equal(medidas[1].mutantes[0].mortoPor, 'node --test a.test.js');
  assert.deepEqual(resultado.continuacao.fases, ['Implementar', 'Validar', 'Auditar', 'Revisar', 'Mutar']);
});

test('bridge escala a primeira ausência da troca real medida após reescrita, inclusive com zero candidatos', async t => {
  const raiz = mkdtempSync(join(tmpdir(), 'odin-mutante-ausente-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  for (const [nome, reescrita] of [['outra-troca', 'module.exports = n => n !== -1;\n'], ['sem-candidatos', 'module.exports = Boolean;\n']]) {
    const run = join(raiz, nome);
    const transporte = async (args, agente) => {
      let estado = await iniciar(PACOTE, run, args);
      while (estado.status === 'aguardando') {
        const p = estado.solicitacoes[0];
        estado = await responder(PACOTE, run, p.id, { resultado: await agente(p.prompt, p) });
      }
      assert.deepEqual(await proximo(PACOTE, run), estado);
      return estado.resultado;
    };
    const { resultado, medidas, chamadas, root } = await entrega(t, {
      diretorioScripts: join(PACOTE, 'shared/skills/dev-loop/scripts'), transporte, reforcar: false,
      intervir: { implementacao({ unidade, rodada, escrever, arquivosTocados }) {
        if (unidade === 'U1' && rodada === 2) {
          escrever('src/a.js', reescrita);
          arquivosTocados.push('src/a.js');
        }
      } },
    });
    assert.equal(medidas.length, 2);
    const original = medidas[0].mutantes.find(m => m.de === '>=');
    assert.equal(original.resultado, 'sobrevivente');
    assert.equal(medidas[1].mutantes.some(m => m.de === '>='), false);
    assert.equal(medidas[1].candidatos === 0, nome === 'sem-candidatos');
    assert.equal(medidas[1].worktreeIntacta, true);
    assert.equal(readFileSync(join(root, 'src/a.js'), 'utf8'), reescrita);
    assert.equal(resultado.status, 'escalado');
    assert.equal(resultado.motivo, 'mutante-real-ausente');
    assert.equal(resultado.iteracao, 2);
    assert.equal(resultado.detalhe[0].id, original.id);
    assert.equal(resultado.mutacao.mortos ?? 0, 0);
    assert.equal(chamadas.some(c => c.label === 'validar:i3' || c.label === 'confirmar:mutante:i2'), false);
  }
});

test('bridge preserva o veredito que exige emenda humana do teste congelado e encerra na primeira revisão', async t => {
  const { DEFAULTS, TESTE } = fixtures();
  const resultadoDaLente = { arquivo: TESTE, linha: 5, resumo: 'fixture antecipa o efeito', cenario: 'O teste passa com a produção removida.',
    severidade: 'bloqueante', confianca: 'confirmado' };
  const veredito = { real: true, corrigivelSemEditarTeste: false, porque: 'A fixture escreve o resultado antes do comando de produção.' };
  const { resultado, chamadas, runDir } = await replay(t, ARGS, {
    'rev:': o => ({ ...DEFAULTS['rev:'](o), findings: [resultadoDaLente] }),
    'confirmar:': p => {
      assert.match(p.prompt, /preservando os bytes do teste/);
      return veredito;
    },
  }, p => p.label === 'confirmar:i1');
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Revisar');
  assert.equal(resultado.motivo, 'defeito-em-teste-congelado');
  assert.equal(resultado.iteracao, 1);
  assert.equal(resultado.detalhe.path, TESTE);
  assert.equal(resultado.detalhe.porque, veredito.porque);
  assert.equal(resultado.detalhe.hashCongelado, 'a'.repeat(64));
  assert.match(resultado.acao, /run novo.*baseRef.*vermelhoNaBase: true/);
  const pedido = chamadas.find(p => p.label === 'confirmar:i1');
  const estado = JSON.parse(readFileSync(join(runDir, 'state.json'), 'utf8'));
  assert.deepEqual(estado.respostas[pedido.id].resultado, veredito);
  assert.equal(chamadas.some(p => p.label === 'validar:i2'), false);
});

test('Mutar distingue medidor indisponível de falha do agente sem perder a evidência da entrega', async t => {
  const temporary = mkdtempSync(join(tmpdir(), 'odin-bridge-medidor-'));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const scripts = join(PACOTE, 'shared/skills/dev-loop/scripts');
  const finais = {};
  for (const caso of ['mediu', 'processo', 'agente', 'pendente']) {
    const run = join(temporary, caso);
    const falhasDoMedidor = [];
    async function transporte(args, agente) {
      let saida = await iniciar(PACOTE, run, args);
      while (saida.status === 'aguardando') {
        const p = saida.solicitacoes[0];
        const envelope = caso === 'agente' && p.label === 'mutar:medir:i1'
          ? { erro: 'executor interrompido antes de chamar o medidor' }
          : { resultado: await agente(p.prompt, p) };
        saida = await responder(PACOTE, run, p.id, envelope);
      }
      const cli = execFileSync(process.execPath, [join(PACOTE, 'runtime/bridge.mjs'), 'proximo', run], { encoding: 'utf8' });
      assert.deepEqual(JSON.parse(cli), saida);
      return saida.resultado;
    }
    const { resultado, medidas } = await entrega(t, {
      diretorioScripts: scripts, transporte, reforcar: caso === 'mediu',
      intervir: { medicao(c, { root, env }) {
        if (caso !== 'processo' && !(caso === 'pendente' && c.iteracao > 1)) return;
        const cmd = c.prompt.match(/\x60\x60\x60bash\n\s*(.*?)\n/)[1];
        const pai = join(root, 'temporario-ausente');
        const shellQuote = process.platform === 'win32' ? '"' + pai + '"' : "'" + pai.replaceAll("'", "'\\''") + "'";
        const proc = spawnSync(cmd + ' --pai ' + shellQuote, { cwd: root, env, shell: true, encoding: 'utf8' });
        assert.ifError(proc.error);
        assert.equal(proc.status, 1);
        assert.equal(proc.stdout, '');
        assert.match(proc.stderr, /^ERRO: diretório pai da cópia não existe:/);
        const falhaDoMedidor = { exitCode: proc.status, stderr: proc.stderr };
        falhasDoMedidor.push(falhaDoMedidor);
        return { falhaDoMedidor };
      } },
    });
    finais[caso] = resultado;
    if (caso === 'processo' || caso === 'pendente') {
      assert.deepEqual(resultado.mutacao.falhaDoMedidor, falhasDoMedidor.at(-1));
      assert.equal(resultado.mutacao.fase, 'Mutar');
      assert.equal(resultado.mutacao.status, 'nao-medida');
      assert.match(resultado.mutacao.causa, /diretório pai da cópia não existe/);
      assert.equal(resultado.numeros.mutantes, null);
      assert.ok(resultado.tdd.vermelhoConfirmado);
      assert.ok(resultado.quality.iterations.length);
      assert.ok(resultado.modelos.execucoes.every(e => e.erro === null));
    }
    if (caso === 'pendente') {
      assert.equal(medidas.length, 1);
      assert.equal(resultado.status, 'escalado');
      assert.equal(resultado.historico[0].findings[0].origem, 'mutacao');
      assert.ok(resultado.historico.at(-1).findings.some(f => f.origem === 'mutacao-pendente'));
    }
  }
  assert.equal(finais.mediu.status, 'verde');
  assert.equal(finais.mediu.mutacao.status, 'medida');
  assert.equal(finais.mediu.mutacao.mortos, 1);
  assert.equal(finais.processo.status, 'verde');
  assert.equal(finais.processo.validacaoFinal.verde, true);
  assert.ok(finais.processo.ponytail);
  assert.ok(finais.processo.findingsNaoBloqueantes.length);
  assert.equal(finais.agente.status, 'erro');
  assert.equal(finais.agente.falhasOperacionais[0].fase, 'Mutar');
  assert.match(finais.agente.falhasOperacionais[0].erro, /executor interrompido/);
});

test('histórico do bridge preserva a resposta aninhada da SPEC enquanto a verificação original segue no despacho', async t => {
  const { DEFAULTS } = fixtures();
  const instrucao = 'Conferir a nitidez do texto na revisão visual.';
  for (const informado of [false, true]) {
    const spec = DEFAULTS['spec:validar']();
    const C2 = { id: 'C2', texto: 'Texto legível', ...(informado ? { verificacaoComplementar: 'Texto interpretado pelo agente.' } : {}) };
    spec.criterios.push(C2);
    spec.unidades[0].criterios.push('C2');
    const original = structuredClone(spec);
    const { resultado, chamadas, runDir } = await replay(t, ARGS, {
      'spec:ids': () => ({ ...DEFAULTS['spec:ids'](), ids: ['C1', 'C2'], tipos: { C1: 'reproducao', C2: 'reproducao' }, verificacoesComplementares: { C2: instrucao } }),
      'spec:validar': () => spec,
    }, p => p.label === 'tdd:portao');
    const pedido = chamadas.find(p => p.label === 'spec:validar');
    const portao = chamadas.find(p => p.label === 'tdd:portao');
    assert.deepEqual(resultado.verificacoesManuaisPendentes, [{ criterio: 'C2', verificacao: instrucao }]);
    const terminal = JSON.parse(execFileSync(process.execPath, [join(PACOTE, 'runtime/bridge.mjs'), 'proximo', runDir], { encoding: 'utf8' }));
    assert.deepEqual(terminal.resultado, resultado);
    const estado = JSON.parse(readFileSync(join(runDir, 'state.json'), 'utf8'));
    assert.deepEqual(estado.respostas[pedido.id].resultado, original);
    assert.ok(portao.prompt.includes(instrucao));
    assert.match(portao.prompt, /texto nos nomes dos casos e mensagens de asserção/);
    assert.deepEqual(spec, original);
  }
});

test('teste legado aprovado muda com hashes de ambos os estados e conflito fora da lista escala na primeira validação', async t => {
  const { DEFAULTS } = fixtures();
  const scriptDir = join(PACOTE, 'shared/skills/dev-loop/scripts');
  const arquivo = 'tests/legado.test.cjs';
  const caso = 'decisão para zero';
  const comando = 'node --test ' + arquivo;
  const fonte = 'src/a.js';
  const legado = aceita => `require('node:test')('${caso}', () => require('node:assert/strict').equal(require('../src/a.js'), ${aceita}));\n`;
  for (const cenario of ['aprovado', 'vermelho-sem-aprovacao', 'editado-sem-aprovacao']) {
    const aprovado = cenario === 'aprovado';
    const editado = cenario !== 'vermelho-sem-aprovacao';
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'odin-teste-legado-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
    delete env.NODE_TEST_CONTEXT;
    const opts = { cwd: root, env, encoding: 'utf8' };
    const git = (...args) => execFileSync('git', args, opts).trim();
    const escrever = (path, valor) => writeFileSync(join(root, path), valor);
    mkdirSync(join(root, 'tests'));
    mkdirSync(join(root, 'src'));
    escrever(fonte, 'module.exports = false;\n');
    escrever(arquivo, legado(false));
    // Issue 229: a unidade dona do legado vem da tabela de unidades, lida por script.
    const unidades = '\n## Unidades de trabalho\n| # | Unidade | Arquivos/área | Contrato | Critérios que cobre |\n|---|---|---|---|---|\n' +
      `| U1 | unidade 1 | \`${fonte}\`, \`${arquivo}\` | n/a | C1 |\n`;
    escrever('spec.md', specification(DEFAULTS['spec:ids']().quality) + unidades + '\n## Testes existentes que esta entrega altera\n' + (aprovado
      ? '| Arquivo | Caso | Critério | Antes | Depois | Aprovado por |\n|---|---|---|---|---|---|\n' +
        `| ${arquivo} | ${caso} | C1 | recusa zero | aceita zero | Responsável |\n`
      : 'Nenhum, conferido com `rg fonte tests`.\n'));
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
    const baseRef = git('rev-parse', 'HEAD');
    const script = (nome, ...argv) => JSON.parse(execFileSync(process.execPath, [join(scriptDir, nome + '.mjs'), ...argv], opts));
    const teste = () => spawnSync(process.execPath, ['--test', arquivo], opts);
    assert.equal(teste().status, 0);
    const antes = script('hashes-testes', JSON.stringify([arquivo]))[arquivo].split('-')[0];
    const medirBase = p => {
      assert.match(p.prompt, /hashes-testes\.mjs.*--base/);
      assert.ok(p.prompt.includes(baseRef));
      return { hashesDosTestes: script('hashes-testes', '--base', baseRef, JSON.stringify([arquivo])) };
    };
    const { resultado, chamadas } = await replay(t, { ...ARGS, workspaceRoot: root, scriptsDir: scriptDir, baseRef, validacoes: [comando] }, {
      'spec:ids': () => script('spec-ids', 'spec.md', '--quality'),
      'spec:validar': () => {
        const spec = DEFAULTS['spec:validar']();
        spec.unidades[0].arquivos += ' ' + arquivo;
        return spec;
      },
      'spec:hashes-legados': medirBase,
      'tdd:vermelho': p => ({ ...DEFAULTS['tdd:vermelho'](p), alteracoes: { comparadoCom: baseRef, sha: baseRef, alterados: [], adicionados: [] } }),
      'impl:': p => {
        escrever(fonte, 'module.exports = true;\n');
        const resposta = DEFAULTS['impl:'](p);
        if (aprovado) assert.ok(p.prompt.includes('aceita zero') && p.prompt.includes(arquivo));
        if (editado) {
          escrever(arquivo, legado(true));
          resposta.arquivosTocados = [fonte, arquivo];
        }
        return resposta;
      },
      'validar:': p => {
        const proc = teste();
        assert.equal(proc.status, editado ? 0 : 1, proc.stdout);
        const resposta = { ...DEFAULTS['validar:'](p), ...DEFAULTS['spec:inventario'](p) };
        if (aprovado) Object.assign(resposta.hashesDosTestes, script('hashes-testes', JSON.stringify([arquivo])));
        if (!editado) {
          assert.match(proc.stdout, /ERR_ASSERTION/);
          resposta.verde = false;
          resposta.falhas = [{ comando, resumo: 'O caso antigo rejeita o comportamento de C1', natureza: 'funcional',
            evidencia: proc.stdout, testeLegado: { path: arquivo, caso, criterio: 'C1' } }];
        }
        return resposta;
      },
      'ponytail:': p => {
        const resposta = DEFAULTS['ponytail:'](p);
        if (editado && !aprovado) {
          const diff = git('diff', baseRef, '--', arquivo);
          assert.ok(diff.includes(legado(true).trim()));
          resposta.forasDeEscopo = [{ arquivo, oQue: diff, testeLegado: { path: arquivo, caso, criterio: 'C1' } }];
        }
        return resposta;
      },
      'legados:conflito:': medirBase,
      'legados:auditoria:': medirBase,
    }, p => p.label === 'spec:hashes-legados' || p.label.startsWith('legados:'));
    assert.equal(chamadas.filter(p => p.label === 'validar:i1').length, 1);
    assert.ok(!chamadas.some(p => p.label === 'validar:i2'));
    if (aprovado) {
      assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
      const depois = script('hashes-testes', JSON.stringify([arquivo]))[arquivo].split('-')[0];
      assert.notEqual(antes, depois);
      assert.deepEqual(resultado.tdd.testesLegados.map(({ path, hashAntes, hashDepois, aprovadoPor }) => [path, hashAntes, hashDepois, aprovadoPor]), [[arquivo, antes, depois, 'Responsável']]);
    } else if (!editado) {
      assert.equal(resultado.status, 'escalado');
      assert.equal(resultado.fase, 'Validar');
      assert.equal(resultado.motivo, 'teste-legado-em-conflito');
      assert.deepEqual(resultado.detalhe.map(f => f.testeLegado), [{ path: arquivo, caso, criterio: 'C1' }]);
      assert.equal(readFileSync(join(root, arquivo), 'utf8'), legado(false));
    } else {
      assert.equal(resultado.status, 'escalado');
      assert.equal(resultado.fase, 'Auditar');
      assert.equal(resultado.motivo, 'teste-legado-editado-sem-aprovacao');
      assert.deepEqual(resultado.detalhe.map(f => f.testeLegado), [{ path: arquivo, caso, criterio: 'C1' }]);
    }
  }
});

test('o bridge fecha inventário sem histórico, negado ou de outro run e só abre com stdout do próprio pedido', async t => {
  const pai = realpathSync(mkdtempSync(join(tmpdir(), 'odin-pedidos-')));
  t.after(() => rmSync(pai, { recursive: true, force: true }));
  const workspace = join(pai, 'repo'), scripts = join(PACOTE, 'shared/skills/dev-loop/scripts');
  mkdirSync(join(workspace, 'src'), { recursive: true });
  writeFileSync(join(workspace, 'src/a.js'), '1\n');
  writeFileSync(join(workspace, 'spec.md'), 'SPEC\n');
  const opts = { cwd: workspace, encoding: 'utf8' };
  execFileSync('git', ['init', '-q'], opts);
  execFileSync('git', ['add', '.'], opts);
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'base'], opts);
  const { DEFAULTS } = fixtures();
  const origem = execFileSync('git', ['rev-parse', 'HEAD'], opts).trim();
  const paths = JSON.stringify(['src/a.js', 'spec.md']);
  let anterior;
  for (const caso of ['zero', 'negado', 'valido', 'inacessivel', 'trocado', 'atualizado', 'outro-workspace']) {
    const run = join(pai, caso);
    let r = await iniciar(PACOTE, run, { ...ARGS, workspaceRoot: workspace + '/', scriptsDir: scripts, origemBase: { step5: origem } });
    for (const label of ['spec:ids', 'spec:validar']) {
      const p = r.solicitacoes[0];
      assert.equal(p.label, label);
      const resultado = DEFAULTS[label]();
      if (label === 'spec:ids') resultado.raizMedida = caso === 'outro-workspace' ? pai : workspace;
      r = await responder(PACOTE, run, p.id, { resultado });
      if (r.status === 'concluido') break;
    }
    if (caso === 'outro-workspace') {
      assert.equal(r.resultado.causa, 'raiz-divergente');
      continue;
    }
    const p = r.solicitacoes[0];
    assert.equal(p.label, 'spec:inventario');
    const pedido = / --pedido '([^']+)'/.exec(p.prompt)[1];
    const medir = (script, args) => JSON.parse(execFileSync(process.execPath, [join(scripts, script), ...args, '--pedido', pedido], opts));
    let envelope;
    if (caso === 'zero') {
      t.after(() => rmSync(join(tmpdir(), 'odin-inventario-' + pedido + '.json'), { force: true }));
      envelope = { resultado: { qualityInventory: medir('recuperar-inventario.mjs', [paths, origem]) } };
    } else if (caso === 'negado' || caso === 'inacessivel') {
      const causa = caso === 'negado' ? '1 chamada; permissão negada pela ferramenta' : 'histórico inacessível; contagem desconhecida';
      envelope = { erro: p.id + ' ' + causa };
    } else if (caso === 'trocado') {
      writeFileSync(join(workspace, 'src/a.js'), '1\n'.repeat(450));
      envelope = { resultado: { qualityInventory: anterior } };
    } else {
      anterior = medir('inspecionar-git.mjs', ['quality', '--recibo', paths, origem]);
      envelope = { resultado: { qualityInventory: anterior } };
    }
    r = await responder(PACOTE, run, p.id, envelope);
    if (caso === 'zero' || caso === 'valido') assert.equal(r.solicitacoes[0].label, 'tdd:portao');
    else {
      assert.equal(r.status, 'concluido');
      if (envelope.erro) assert.equal(r.resultado.falhasOperacionais[0].erro, envelope.erro);
      else if (caso === 'trocado') assert.equal(r.resultado.causa, 'historico-inacessivel');
      else assert.match(r.resultado.detalhe, /450 linhas/);
    }
  }
});
import { conferirCasos, conferirPortaoDeAlias } from '../../plugins/odin/tests/support/casos-runner.mjs';
for (const modo of ['ambiguo', 'parametrizado', 'troca']) {
  test('identidade dos casos no bridge com Node real: ' + modo, async t => {
    const { DEFAULTS } = fixtures();
    await conferirCasos(t, overrides => replay(t, ARGS, overrides), DEFAULTS,
      specCom(DEFAULTS, ['A1', 'A10'], modo === 'ambiguo' ? [] : ['A10']), modo);
  });
}

test('Balanceado despacha duas revisões conforme o risco da SPEC', async t => {
  const instrucao = ler('skills/dev-loop/references/plano-e-modelos.md');
  assert.doesNotMatch(instrucao, /balanceado, corretude\+segurança\/bordas/i);
  assert.match(instrucao, /regra-compartilhada.*?R3.*?permissao.*?R2/);
  for (const [tipo, lente] of [['regra-compartilhada', 'ponytail-arquitetura'], ['permissao', 'seguranca-bordas']]) {
    const riscoRevisao = { tipo, justificativa: tipo === 'permissao' ? 'Somente o titular cancela.' : 'Prévia e cancelamento aplicam o mesmo prazo.' };
    const args = { ...ARGS, perfil: 'balanceado', riscoRevisao };
    const { resultado, chamadas } = await replay(t, args);
    const revisoes = chamadas.filter(c => c.label.startsWith('rev:'));
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.deepEqual(revisoes.map(c => c.label), ['rev:corretude:i1', 'rev:' + lente + ':i1']);
    assert.deepEqual(resultado.quality.revisaoBalanceada, { ...riscoRevisao, despachos: [{ iteracao: 1, lente }] });
    if (tipo === 'regra-compartilhada') assert.match(revisoes[1].prompt, /Quem usa a regra.*Qual teste verifica a concordância/);
  }
});

test('bridge remapeia tipo disponível preservando identidade, contrato canônico e preferência do papel', async t => {
  const { resultado, chamadas } = await replay(t, { ...ARGS, scriptsDir: join(PACOTE, 'shared/skills/dev-loop/scripts'), papeis: { revisor: 'leitor' }, execucaoCodex: { papeis: { 'odin:revisor': { effort: 'high' } } } });
  assert.equal(resultado.status, 'verde');
  const revisoes = chamadas.filter(c => c.papel === 'odin:revisor');
  assert.ok(revisoes.length);
  for (const c of revisoes) {
    assert.equal(c.tipoAgente, 'leitor');
    assert.equal(c.effort, 'high');
    assert.equal(c.modeloSolicitado, null);
    assert.ok(c.prompt.includes(ler('shared/agents/revisor.md').replaceAll('${CLAUDE_PLUGIN_ROOT}', join(PACOTE, 'shared'))));
  }
  assert.ok(chamadas.filter(c => c.papel !== 'odin:revisor').every(c => !c.tipoAgente));
});

test('replay Codex: ensaio de preservação impede uma falsa prontidão sem despachar TDD', async t => {
  const { DEFAULTS, controle } = fixtures();
  const { resultado, chamadas } = await replay(t, { ...ARGS, ensaio: { testes: [controle('C1')] } },
    specCom(DEFAULTS, ['C1'], ['C1']));
  assert.equal(resultado.ensaio.pronto, false);
  assert.deepEqual(resultado.ensaio.bloqueios.map(b => b.motivo), ['sem-vermelho']);
  assert.deepEqual(chamadas.map(c => c.label), ['spec:ids', 'spec:validar', 'spec:inventario']);
});

test('autonomia: o bridge retoma a recoleta sem refazer a implementação e encerra na quarta rodada', async t => {
  const { DEFAULTS, IMP_C, IMP_D } = fixtures();
  const { resultado, chamadas, runDir } = await replay(t, { ...ARGS, rodadasExtras: 1 }, {
    'impl:': () => ({ ...DEFAULTS['impl:'](), escada: [] }),
    'recoleta:escada:': () => ({ escada: [], semCriacao: true }),
    'validar:': o => {
      const i = Number(o.label.split(':i')[1]);
      return { ...DEFAULTS['validar:'](o), ...(i >= 2 ? { impressaoWorktree: i === 2 ? IMP_C : IMP_D } : {}),
        verde: i >= 3, falhas: i < 3 ? [{ comando: 'npm test', natureza: 'funcional', resumo: 'soma errada', evidencia: 'AssertionError' }] : [] };
    },
    'rev:': o => ({ ...DEFAULTS['rev:'](o), findings: o.label.endsWith('i3') ? [{ arquivo: 'src/a.js', linha: 2, resumo: 'faltou zero', cenario: 'entrada vazia', severidade: 'bloqueante', confianca: 'confirmado' }] : [] }),
  }, pedido => pedido.label === 'recoleta:escada:U1:i1');
  assert.equal(resultado.status, 'verde');
  assert.equal(chamadas.filter(c => c.label === 'impl:U1').length, 4);
  const recoleta = chamadas.find(c => c.label === 'recoleta:escada:U1:i1');
  assert.equal(recoleta.papel, 'odin:revisor');
  assert.deepEqual(recoleta.schema.required, ['escada', 'semCriacao']);
  assert.equal(resultado.recoletas.filter(r => r.chamada === recoleta.label).length, 1);
  assert.equal(resultado.quality.autonomia.relatos.filter(r => r.recuperado).length, 4);
  assert.deepEqual((await proximo(PACOTE, runDir)).resultado.quality.autonomia, resultado.quality.autonomia);
});

const aprovacaoEstrategia = { decisao: 'continuar', dentroDaSpec: true, causa: 'falta normalizar o último caso', risco: 'erro de precisão',
  estrategia: 'Manter a mesma correção no último consumidor', verificacao: 'Comparar valores inteiros e decimais' };
function roteiroAdaptativo() {
  const { DEFAULTS } = fixtures();
  return {
    'ponytail:': o => ({ ...DEFAULTS['ponytail:'](o), poda: { antes: 'função usada em a.js:2', depois: 'continua em uso', candidatos: [] } }),
    'validar:': o => {
      const i = Number(o.label.split(':i')[1]);
      const falhas = Array.from({ length: 6 - i }, (_, k) => ({ comando: 'npm test', caso: 'caso ' + k, resumo: 'erro na soma',
        natureza: 'funcional', evidencia: 'caso ' + k + ' obteve 3 em vez de 4' }));
      return { ...DEFAULTS['validar:'](o), impressaoWorktree: hashDeApoio('worktree', 'abcdef'[i - 1]), verde: !falhas.length, falhas };
    },
    'estrategia:': () => aprovacaoEstrategia,
  };
}
test('adaptativo: o bridge retoma o parecer do arquiteto com o modelo aprovado e contabiliza só os pedidos reais', async t => {
  const args = { ...ARGS, orcamentoChamadas: 31, execucaoCodex: { papeis: { 'odin:arquiteto': { modelo: 'gpt-exemplo', effort: 'high' } } } };
  const { resultado, chamadas, runDir } = await replay(t, args, roteiroAdaptativo(), o => o.label === 'estrategia:i5');
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.numeros.iteracoes, 6);
  assert.equal(chamadas.length, 31);
  assert.deepEqual(resultado.numeros.orcamento, { limite: 31, usadas: 31, restantes: 0 });
  const avaliador = chamadas.find(c => c.label === 'estrategia:i5');
  assert.equal(avaliador.papel, 'odin:arquiteto');
  assert.equal(avaliador.modeloSolicitado, 'gpt-exemplo');
  assert.equal(avaliador.effort, 'high');
  assert.ok(chamadas.filter(c => c.papel !== 'odin:arquiteto').every(c => c.modeloSolicitado === null));
  assert.deepEqual((await proximo(PACOTE, runDir)).resultado.numeros.orcamento, resultado.numeros.orcamento);
});
test('adaptativo: sem saldo para avaliar e corrigir, o replay preserva a quinta rodada e os bloqueios', async t => {
  const { resultado, chamadas } = await replay(t, { ...ARGS, orcamentoChamadas: 30 }, roteiroAdaptativo());
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.quality.autonomia.parada, 'orcamento-esgotado');
  assert.equal(resultado.historico.at(-1).validacoes[0].caso, 'caso 0');
  assert.equal(chamadas.length, 26);
  assert.equal(resultado.numeros.orcamento.restantes, 4);
  assert.ok(!chamadas.some(o => o.label === 'estrategia:i5'));
});

test('adaptativo: o replay de consultas paralelas em ordem inversa respeita o teto e preserva todos os despachos', async t => {
  const { DEFAULTS } = fixtures();
  const unidades = ['U1', 'U2'].map(id => ({ id, titulo: id, arquivos: 'src/' + id + '.js', criterios: ['C1'] }));
  const tentativas = new Map();
  const orcamentoChamadas = 13;
  // replay responde ao último pedido disponível. U2 chega antes de U1 e ambas precisam de duas consultas.
  const { resultado, chamadas, runDir } = await replay(t, { ...ARGS, perfil: 'balanceado', orcamentoChamadas }, {
    'spec:validar': () => ({ ...DEFAULTS['spec:validar'](), unidades }),
    'impl:': o => {
      const tentativa = (tentativas.get(o.label) || 0) + 1;
      tentativas.set(o.label, tentativa);
      return tentativa <= 2
        ? { status: 'bloqueada', resumo: 'Dúvida de arquitetura', consulta: { decisaoNecessaria: 'Qual política usar?' } }
        : { ...DEFAULTS['impl:'](), arquivosTocados: ['src/' + o.label.split(':')[1] + '.js'] };
    },
  }, o => o.label === 'consulta:U1');
  assert.equal(chamadas.find(o => o.label.startsWith('impl:')).label, 'impl:U2');
  assert.ok(chamadas.length <= orcamentoChamadas, `${chamadas.length} despachos para um teto de ${orcamentoChamadas}`);
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.numeros.orcamento.usadas, chamadas.length);
  const ids = chamadas.map(c => c.id).sort();
  assert.deepEqual(resultado.modelos.execucoes.map(c => c.id).sort(), ids);
  assert.deepEqual((await proximo(PACOTE, runDir)).resultado.modelos.execucoes.map(c => c.id).sort(), ids);
});

test('235: o bridge só despacha a implementação pelo alias que leva ao módulo declarado', async t => {
  await conferirPortaoDeAlias(t, join(PACOTE, 'shared/skills/dev-loop/scripts'),
    (args, overrides) => replay(t, { ...ARGS, ...args }, overrides));
});
