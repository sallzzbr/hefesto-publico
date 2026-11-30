import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { legacyDefaults, pathsDoComandoDeHashes } from './support/quality-fixtures.mjs';
import { ARGS, rodarMutar, TESTE } from './support/mutar-fixtures.mjs';

const scripts = resolve(import.meta.dirname, '../skills/dev-loop/scripts');
const defaults = legacyDefaults();
const apoio = 'tests/apoio.js';
const raiz = 'a.test.js';
const vizinho = 'pkg/a.test.js';
const specPath = 'docs/plans/spec.md';
const validar = 'node --test ' + TESTE;
const teste = (nome, expressao) => `require('node:test')('${nome}', () => { ${expressao} });\n`;
const forte = (nome, prefixo) => teste(nome, `require('node:assert/strict').equal(require('${prefixo}src/a.js')(0), true)`);
const confirmacao = 'A entrada zero deve ser aceita e a troca passa a recusá-la.';

async function entrega(t, { comando = 'node --test a.test.js', autor = 'U1', area1 = './src/a.js', area2 = 'src/b.js', manual = false, correcaoExtra = false } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'odin-entrega-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const escrever = (path, valor) => writeFileSync(join(root, path), valor);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  delete env.NODE_TEST_CONTEXT;
  const exec = (bin, argv) => execFileSync(bin, argv, { cwd: root, env, encoding: 'utf8' });
  const helper = (nome, ...argv) => JSON.parse(exec(process.execPath, [join(scripts, nome + '.mjs'), ...argv]));
  const hashes = paths => ({ hashesDosTestes: helper('hashes-testes', JSON.stringify(paths)) });
  const impressao = (excluidos, novos) => helper('hashes-testes', '--impressao', JSON.stringify(excluidos), JSON.stringify(novos)).impressao;
  for (const dir of ['src', 'pkg', 'tests', 'docs/plans']) mkdirSync(join(root, dir), { recursive: true });
  exec('git', ['init', '-q']);
  escrever('src/a.js', 'module.exports = () => null;\n');
  escrever('src/b.js', 'module.exports = 0;\n');
  escrever(vizinho, forte('a.test.js vizinho', '../'));
  escrever(specPath, 'Critério C2: conferir contraste no preview.\n');
  exec('git', ['add', '.']);
  exec('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base']);
  const args = { ...ARGS, workspaceRoot: root, scriptsDir: scripts, validacoes: [validar] };
  const medidas = [];
  const execucoes = [];
  const executarTeste = (p, opts) => {
    const comandoRecebido = /- T1 \([^\n)]+\): `([^`\n]+)`/.exec(p)[1];
    const r = spawnSync(comandoRecebido, { cwd: root, env, shell: true, encoding: 'utf8' });
    assert.match(r.stdout, /C1/);
    execucoes.push([opts.label, r.status]);
    return [{ teste: 'T1', exitZero: r.status === 0, casos: 1, tipoFalha: r.status ? 'assercao' : 'nenhuma', resumo: r.status ? 'AssertionError: tipo esperado boolean' : 'C1 passou' }];
  };
  const { resultado, chamadas } = await rodarMutar({ args, overrides: {
    'spec:ids': () => ({ ...defaults['spec:ids'](), ...(manual && { ids: ['C1', 'C2'], tipos: { C1: 'reproducao', C2: 'reproducao' }, verificacoesComplementares: { C2: 'conferir contraste no preview' } }) }),
    'spec:validar': () => {
      const spec = defaults['spec:validar']();
      if (manual) spec.criterios.push({ id: 'C2', texto: 'contraste legível' });
      spec.unidades = [{ ...spec.unidades[0], arquivos: area1, criterios: spec.criterios.map(c => c.id) }, { id: 'U2', titulo: 'segunda', arquivos: area2, criterios: ['C1'] }];
      return spec;
    },
    'tdd:portao': () => {
      escrever(apoio, 'exports.tipo = "boolean";\n');
      escrever(TESTE, teste('C1', "require('node:assert/strict').equal(typeof require('../src/a.js')(1), require('./apoio').tipo)"));
      return { ...defaults['tdd:portao'](), apoio: [apoio] };
    },
    'tdd:vermelho': (o, c, p) => ({ ...defaults['tdd:vermelho'](o), execucoes: executarTeste(p, o), ...hashes([TESTE, apoio]), alteracoes: { comparadoCom: 'HEAD', alterados: [TESTE, apoio], adicionados: [TESTE, apoio] } }),
    'impl:': (o, c) => {
      const id = o.label.split(':')[1];
      const rodada = c.filter(p => p.label === o.label).length;
      if (rodada === 1) escrever(id === 'U1' ? 'src/a.js' : 'src/b.js', id === 'U1' ? 'module.exports = n => n >= 0;\n' : 'module.exports = 1;\n');
      const arquivosTocados = rodada === 1 ? [id === 'U1' ? 'src/a.js' : 'src/b.js'] : [];
      const reforcos = [];
      if (correcaoExtra && rodada === 3 && id === 'U2') { escrever('src/b.js', 'module.exports = 2;\n'); arquivosTocados.push('src/b.js'); }
      if (rodada >= 2 && id === autor) {
        escrever(raiz, comando.includes(vizinho) ? teste('a.test.js raiz', '') : forte('a.test.js raiz', './'));
        arquivosTocados.push(raiz);
        reforcos.push({ path: raiz, comando, mutante: medidas[0].mutantes[0].id });
      }
      return { ...defaults['impl:'](), arquivosTocados, reforcos };
    },
    'validar:': (o, c, p) => {
      exec(process.execPath, ['--test', TESTE]);
      return { ...defaults['validar:'](o), execucoes: executarTeste(p, o), ...hashes(pathsDoComandoDeHashes(p)), qualityInventory: defaults['spec:inventario'](o, c, p).qualityInventory, impressaoWorktree: impressao([specPath], []) };
    },
    'hashes:reforco:': (o, c, p) => hashes(pathsDoComandoDeHashes(p)),
    'rev:': o => {
      if (correcaoExtra && o.label === 'rev:corretude:i2') return { findings: [{ arquivo: 'src/b.js', linha: 1, resumo: 'corrigir o valor de U2', cenario: 'U2 deveria retornar 2', severidade: 'bloqueante', confianca: 'confirmado' }] };
      return { findings: o.label.startsWith('rev:corretude:') ? [{ arquivo: 'src/b.js', linha: 1, resumo: 'observação da segunda unidade', cenario: 'leitura', severidade: 'nao-bloqueante', confianca: 'confirmado' }] : [] };
    },
  }, mutar: c => {
    const medicao = JSON.parse(execFileSync(c.prompt.match(/\x60\x60\x60bash\n\s*(.*?)\n/)[1], { cwd: root, env, shell: true, encoding: 'utf8' }));
    medidas.push(medicao);
    return medicao;
  }, confirmarMutante: () => ({ real: true, porque: confirmacao }) });
  assert.ok(medidas.length, JSON.stringify([resultado.fase, resultado.detalhe, resultado.acao]));
  return { resultado, chamadas, medidas, execucoes, root, impressao, escrever };
}

test('reforço medido pertence a uma unidade e só seu comando congela o arquivo', async t => {
  const { resultado, chamadas, medidas, execucoes } = await entrega(t);
  const pedidos = id => chamadas.filter(c => c.label === 'impl:' + id).map(c => c.prompt);
  assert.equal(medidas[0].mutantes[0].resultado, 'sobrevivente');
  assert.equal(medidas[1].mutantes[0].mortoPor, 'node --test a.test.js');
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.mutacao.reforcos[0].aceito, true);
  assert.match(pedidos('U1')[1], /src\/a.js:1/);
  assert.ok(pedidos('U1')[1].includes(confirmacao));
  assert.match(pedidos('U1')[1], /declare em reforcos\[\]/);
  assert.equal(pedidos('U2').length, 2);
  assert.ok(!pedidos('U2')[1].includes(confirmacao), 'a outra unidade também recebeu o pedido de reforço');
  assert.deepEqual(execucoes, [['tdd:vermelho', 1], ['validar:i1', 0], ['validar:i2', 0]]);
  for (const m of medidas) assert.ok(m.worktreeIntacta && m.removida && m.controle.ok);
});

for (const [nome, opcoes] of [
  ['homônimo', { comando: 'node --test pkg/a.test.js' }],
  ['path como valor de opção', { comando: 'node --test --test-name-pattern a.test.js pkg/a.test.js' }],
  ['unidade sem a atribuição', { autor: 'U2' }],
]) test('reforço recusado antes da medição por ' + nome, async t => {
  const { resultado, medidas, chamadas } = await entrega(t, opcoes);
  assert.equal(medidas.length, 1, 'o comando divergente chegou ao mecânico na segunda medição');
  assert.ok(!chamadas.some(c => c.label.startsWith('hashes:reforco:')));
  assert.equal(resultado.status, 'escalado');
  assert.match(JSON.stringify(resultado.historico), /reforco-recusado/);
});

test('responsabilidade ambígua preserva as duas unidades e escala antes de repetir a implementação', async t => {
  const { resultado, chamadas } = await entrega(t, { area2: 'src/' });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.fase, 'Mutar');
  assert.deepEqual(resultado.unidades.map(u => u.status), ['concluida', 'concluida']);
  assert.equal(resultado.mutacao.sobreviventes.length, 1);
  for (const id of ['U1', 'U2', 'src/a.js']) assert.ok(resultado.acao.includes(id));
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 2);
});

test('pedido pendente atravessa uma correção de revisão da outra unidade', async t => {
  const { resultado, chamadas } = await entrega(t, { correcaoExtra: true });
  const ultima = id => chamadas.filter(c => c.label === 'impl:' + id).at(-1).prompt;
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.iteracoes, 3);
  assert.ok(ultima('U1').includes(confirmacao));
  assert.ok(!ultima('U2').includes(confirmacao));
  assert.match(ultima('U2'), /corrigir o valor de U2/);
  assert.ok(!ultima('U1').includes('corrigir o valor de U2'));
  assert.ok(!chamadas.some(c => c.label === 'mutar:medir:i2'));
});

test('arquivo sem unidade exige atribuição explícita e conserva a medição', async t => {
  const { resultado, chamadas } = await entrega(t, { area1: 'src/a/' });
  assert.equal(resultado.fase, 'Mutar');
  assert.equal(resultado.status, 'escalado');
  assert.match(resultado.acao, /src\/a\.js.*nenhuma área/);
  assert.equal(resultado.unidades.length, 2);
  assert.equal(chamadas.filter(c => c.label.startsWith('impl:')).length, 2);
});

test('verificação manual conserva a medição e decide a continuidade pelo resultado de cada observação', async t => {
  const { resultado, chamadas, medidas, root, escrever, impressao } = await entrega(t, { manual: true });
  assert.equal(resultado.fase, 'VerificacaoManual', JSON.stringify(resultado.detalhe));
  assert.equal(resultado.mutacao?.status, 'medida', 'o terminal perdeu a mutação efetivamente medida');
  assert.equal(resultado.mutacao.mortos, 1);
  assert.equal(resultado.mutacao.reforcos[0].aceito, true);
  assert.equal(resultado.numeros.iteracoes, 2);
  assert.ok(resultado.paraConferir.some(p => p.includes('src/a.js')));
  assert.equal(resultado.findingsNaoBloqueantes[0].resumo, 'observação da segunda unidade');
  assert.deepEqual(resultado.verificacoesManuaisPendentes, [{ criterio: 'C2', verificacao: 'conferir contraste no preview' }]);
  const dir = mkdtempSync(join(tmpdir(), 'odin-manual-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const relatorio = join(dir, 'relatorio.json');
  const registros = join(dir, 'evidencias.json');
  writeFileSync(relatorio, JSON.stringify(resultado));
  for (const [observacoes, destino] of [
    [[], 'pendente'],
    [[{ criterio: 'C2', resultado: 'aprovado', evidencia: '' }], 'pendente'],
    [[{ criterio: 'C2', resultado: 'reprovado', evidencia: 'A legenda ficou ilegível no preview.' }], 'corrigir'],
    [[{ criterio: 'C2', resultado: 'aprovado', evidencia: 'A legenda ficou legível nos dois temas no preview.' }], 'Step 8'],
  ]) {
    writeFileSync(registros, JSON.stringify(observacoes.map(obs => ({ ...obs, verificacao: 'conferir contraste no preview', impressao: resultado.validacaoFinal.impressao }))));
    const decisao = JSON.parse(execFileSync(process.execPath, [join(scripts, 'continuar-manual.mjs'), relatorio, registros], { cwd: root }));
    assert.equal(decisao.destino, destino);
    if (destino === 'Step 8') {
      escrever(specPath, readFileSync(join(root, specPath), 'utf8') + '[Step 7] C2 aprovado · ' + observacoes[0].evidencia);
      const v = resultado.validacaoFinal;
      assert.equal(impressao(v.excluidos, v.excluidosNaoRastreados), v.impressao);
      assert.deepEqual(v.comandos, [validar]);
    }
  }
  escrever('src/b.js', 'module.exports = 3;\n');
  const anterior = JSON.parse(execFileSync(process.execPath, [join(scripts, 'continuar-manual.mjs'), relatorio, registros], { cwd: root }));
  assert.equal(anterior.destino, 'revalidar', 'o relatório anterior à correção não libera o Step 8');
  const v = resultado.validacaoFinal;
  const atualizada = { ...v, impressao: impressao(v.excluidos, v.excluidosNaoRastreados) };
  writeFileSync(relatorio, JSON.stringify({ ...resultado, validacaoFinal: atualizada }));
  const velha = JSON.parse(execFileSync(process.execPath, [join(scripts, 'continuar-manual.mjs'), relatorio, registros], { cwd: root }));
  assert.equal(velha.destino, 'pendente', 'a observação anterior não vale para a árvore recém-validada');
  writeFileSync(registros, JSON.stringify([{ criterio: 'C2', verificacao: 'navegar por teclado', resultado: 'aprovado', evidencia: 'A ordem de tabulação está correta.' }]));
  const conflito = spawnSync(process.execPath, [join(scripts, 'continuar-manual.mjs'), relatorio, registros], { encoding: 'utf8' });
  assert.equal(conflito.status, 1);
  assert.match(conflito.stderr, /verificação literal/);
  assert.deepEqual(chamadas.filter(c => ['spec:ids', 'tdd:portao', 'tdd:vermelho'].includes(c.label)).map(c => c.label), ['spec:ids', 'tdd:portao', 'tdd:vermelho']);
  assert.equal(medidas.length, 2);
});
