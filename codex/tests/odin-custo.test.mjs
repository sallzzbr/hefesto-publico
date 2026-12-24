import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { proximo } from '../runtime/bridge.mjs';
import { argsComOrigemFixture, preflightDaFixture } from '../../plugins/odin/tests/support/fixtures-harness.mjs';
import { args, chaveDaResposta, responses } from '../../plugins/odin/tests/support/quality-fixtures.mjs';

const pacote = resolve(import.meta.dirname, '../plugins/odin');
const catalogo = [
  { modelo: 'gpt-coleta', efforts: ['low', 'high'], papeis: ['mecanico'] },
  { modelo: 'gpt-codigo', efforts: ['medium', 'high'], papeis: ['operario'] },
  { modelo: 'gpt-juizo', efforts: ['low', 'high', 'ultra'], papeis: ['arquiteto', 'revisor'] },
];
const mapa = { papeis: {
  'odin:mecanico': { modelo: 'gpt-coleta', effort: 'low' },
  'odin:operario': { modelo: 'gpt-codigo', effort: 'medium' },
  'odin:arquiteto': { modelo: 'gpt-juizo', effort: 'high' },
  'odin:revisor': { modelo: 'gpt-juizo', effort: 'high' },
} };

function ambiente(t) {
  const pasta = mkdtempSync(join(tmpdir(), 'odin custo '));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const run = join(pasta, 'run local');
  const arquivo = (nome, json) => {
    const destino = join(pasta, nome);
    writeFileSync(destino, JSON.stringify(json));
    return destino;
  };
  const argumentos = (extras = {}) => arquivo('args.json', argsComOrigemFixture({ ...args, ...extras }));
  function cli(...argv) {
    const r = spawnSync(process.execPath, [join(pacote, 'runtime/odin.mjs'), ...argv], { cwd: pasta, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
    const corpo = JSON.parse(r.stdout);
    assert.equal(r.stdout, JSON.stringify(corpo) + '\n');
    return corpo;
  }
  const estado = () => readFileSync(join(run, 'state.json'), 'utf8');
  return { cli, run, pasta, arquivo, argumentos, estado };
}

function responderFixture(pedido, tabela) {
  const resultado = tabela[chaveDaResposta(pedido.label, tabela, {})](pedido);
  return { resultado: pedido.label === 'spec:ids' ? preflightDaFixture(resultado, pedido.prompt) : resultado };
}

test('plano Odin escolhe por aptidão e esforço disponível sem abrir um run', t => {
  const { cli, pasta, arquivo } = ambiente(t);
  const nativa = nome => readFileSync(join(pacote, 'skills/dev-loop/references', nome), 'utf8');
  const guia = nativa('plano-e-modelos.md');
  const entrega = readFileSync(join(pacote, 'skills/entregar/SKILL.md'), 'utf8');
  assert.match(entrega, /Antes do opt-in do Loop, .*plano-e-modelos\.md#plano-de-custo-e-instalação.*mapa opcional de modelos por papel/);
  assert.match(nativa('execucao.md'), /fork_turns: "none"/);
  const exemplo = JSON.parse(guia.split('### Propor o roteamento')[1].split('```json')[1].split('```')[0]);
  assert.deepEqual(cli('plano', arquivo('modelos.json', exemplo)), mapa);
  const entrada = arquivo('modelos.json', catalogo);
  assert.deepEqual(cli('plano', entrada), mapa);
  const alternativo = [
    { modelo: 'gpt-novo', efforts: ['xhigh'], papeis: ['revisor'] },
    { modelo: 'gpt-outro', efforts: ['high'], papeis: ['revisor'] },
  ];
  assert.deepEqual(cli('plano', arquivo('modelos.json', alternativo)),
    { papeis: { 'odin:revisor': { modelo: 'gpt-novo', effort: 'xhigh' } } });
  assert.deepEqual(readdirSync(pasta), ['modelos.json']);
});

test('plano Odin não inventa esforço, rebaixa revisão ou aceita papel desconhecido', t => {
  const { cli, arquivo } = ambiente(t);
  for (const alteracao of [
    { modelo: 'sonnet' }, { efforts: ['low'] }, { papeis: ['autor'] },
    { efforts: [] }, { papeis: [] }, { custo: 4 }, { modelo: 'gpt-falso ' },
  ]) {
    assert.throws(() => cli('plano', arquivo('host.json', [{ ...catalogo[2], ...alteracao }])), /modelo|esforço|papel|catálogo/);
  }
});

test('resumo Odin preserva os pedidos integrais, roteamento aprovado e relatório do bridge', async t => {
  const { cli, arquivo, argumentos, run, estado } = ambiente(t);
  const tabela = responses();
  const plano = cli('plano', arquivo('catalogo.json', catalogo));
  let saida = cli('iniciar', run, argumentos({ papeis: { revisor: 'leitor' } }), arquivo('aprovado.json', plano));
  const papeis = new Set();
  const enviados = new Set();
  let anterior = 0, atual = 0;
  while (saida.status === 'aguardando') {
    assert.ok(enviados.size < 20);
    const antes = estado();
    const lista = await proximo(pacote, run);
    assert.deepEqual(saida, cli('proximo', run));
    const resumo = saida.solicitacoes[0];
    const pedido = cli('pedido', run, resumo.id);
    assert.equal(estado(), antes);
    assert.deepEqual(pedido, lista.solicitacoes[0]);
    anterior += Buffer.byteLength(JSON.stringify(lista, null, 2)) + 1;
    atual += Buffer.byteLength(JSON.stringify(saida)) + Buffer.byteLength(JSON.stringify(pedido)) + 2;
    assert.ok(!enviados.has(pedido.id));
    enviados.add(pedido.id);
    assert.ok(!('prompt' in resumo) && !('schema' in resumo));
    assert.ok(JSON.stringify(resumo).length < JSON.stringify(pedido).length / 2);
    assert.equal(resumo.tipoAgente, pedido.tipoAgente);
    if (pedido.papel === 'odin:revisor') assert.equal(resumo.tipoAgente, 'leitor');
    const pref = mapa.papeis[pedido.papel];
    assert.equal(pedido.modeloSolicitado, pref.modelo);
    assert.equal(pedido.effort, pref.effort);
    assert.deepEqual(resumo.parametros, { model: pref.modelo, reasoning_effort: pref.effort });
    papeis.add(pedido.papel);
    saida = cli('responder', run, pedido.id, arquivo('resposta.json', responderFixture(pedido, tabela)));
    assert.throws(() => cli('pedido', run, pedido.id), /pendente/);
  }
  assert.deepEqual(papeis, new Set(['odin:mecanico', 'odin:operario', 'odin:revisor']));
  assert.ok(atual < anterior, 'deve reduzir bytes mesmo contando o pedido integral de cada executor');
  assert.equal(saida.resultado.status, 'verde');
  assert.equal(saida.resultado.modelos.execucoes.length, enviados.size);
  for (const e of saida.resultado.modelos.execucoes) {
    assert.equal(e.modeloSolicitado, mapa.papeis[e.papel].modelo);
    assert.equal(e.modelo, 'não informado pelo executor');
  }
  assert.deepEqual(saida, await proximo(pacote, run));
  assert.deepEqual(saida, cli('proximo', run));
});

test('roteamento no replay paralelo preserva os IDs e encaminha a consulta ao arquiteto', t => {
  const { cli, arquivo, argumentos, run } = ambiente(t);
  const unidades = ['U1', 'U2'].map(id => ({ id, titulo: id, arquivos: 'src/' + id + '.js', criterios: ['C1'] }));
  const tabela = responses();
  const validar = tabela['spec:validar'];
  tabela['spec:validar'] = () => ({ ...validar(), unidades });
  let saida = cli('iniciar', run, argumentos({ perfil: 'balanceado', orcamentoChamadas: 60 }), arquivo('mapa.json', mapa));
  for (let i = 0; i < 10 && saida.solicitacoes?.length === 1; i++) {
    const p = cli('pedido', run, saida.solicitacoes[0].id);
    saida = cli('responder', run, p.id, arquivo('resposta.json', responderFixture(p, tabela)));
  }
  assert.deepEqual(saida.solicitacoes.map(p => p.label), ['impl:U1', 'impl:U2']);
  const [u1, u2] = saida.solicitacoes;
  const pedido = cli('pedido', run, u1.id);
  assert.deepEqual(u2.parametros, { model: 'gpt-codigo', reasoning_effort: 'medium' });
  const bloqueio = arquivo('consulta.json', { resultado: {
    status: 'bloqueada', resumo: 'Dúvida de arquitetura', consulta: { decisaoNecessaria: 'Qual política usar?' },
  } });
  assert.deepEqual(cli('responder', run, u2.id, bloqueio).solicitacoes, [u1]);
  assert.throws(() => cli('pedido', run, u2.id), /pendente/);
  assert.deepEqual(cli('pedido', run, u1.id), pedido);
  const consultas = cli('responder', run, u1.id, bloqueio);
  assert.deepEqual(consultas, cli('proximo', run));
  const consulta = consultas.solicitacoes.find(p => p.label === 'consulta:U1');
  assert.equal(consulta.papel, 'odin:arquiteto');
  assert.deepEqual(consulta.parametros, { model: 'gpt-juizo', reasoning_effort: 'high' });
  assert.equal(cli('pedido', run, consulta.id).modeloSolicitado, 'gpt-juizo');
});

test('mapa aprovado não substitui preferências existentes nem cria run se inválido', t => {
  const { cli, argumentos, arquivo, run } = ambiente(t);
  const plano = arquivo('aprovado.json', mapa);
  assert.throws(() => cli('iniciar', run, argumentos({ execucaoCodex: { papeis: {} } }), plano), /execucaoCodex/);
  assert.throws(() => cli('iniciar', run, argumentos(), arquivo('errado.json', catalogo)), /mapa|execucaoCodex/);
  assert.throws(() => cli('iniciar', run, argumentos(), arquivo('errado.json', {})), /mapa/);
  for (const pref of [{}, { modelo: 'gpt-juizo', effort: 'low' }, { effort: 'high' }]) {
    const invalido = { papeis: { 'odin:arquiteto': pref } };
    assert.throws(() => cli('iniciar', run, argumentos(), arquivo('errado.json', invalido)), /mapa/);
  }
  assert.equal(existsSync(run), false);
});

test('sem mapa, nada de override e leitura por id não contorna schema, lock ou fingerprint', async t => {
  const { cli, argumentos, arquivo, run, estado } = ambiente(t);
  const [r] = cli('iniciar', run, argumentos()).solicitacoes;
  assert.deepEqual(r.parametros, {});
  const antes = estado();
  assert.throws(() => cli('pedido', run, r.id.slice(0, 8)), /pendente/);
  assert.throws(() => cli('responder', run, r.id, arquivo('ruim.json', { resultado: {} })), /schema/);
  const lock = join(run, '.lock');
  writeFileSync(lock, 'em uso');
  const falha = arquivo('falha.json', { erro: 'host indisponível' });
  assert.throws(() => cli('responder', run, r.id, falha), /lock/);
  rmSync(lock);
  assert.equal(estado(), antes);
  writeFileSync(join(run, 'state.json'), JSON.stringify({ ...JSON.parse(antes), fingerprint: 'incompativel' }));
  assert.throws(() => cli('pedido', run, r.id), /fonte do pacote mudou/);
  writeFileSync(join(run, 'state.json'), antes);
  const fim = cli('responder', run, r.id, falha);
  assert.equal(fim.resultado.status, 'erro');
  assert.deepEqual(fim, await proximo(pacote, run));
});
