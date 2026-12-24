import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { confirmacao, entrega, scripts, specPath, validar } from './support/entrega-mutacao.mjs';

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

for (const equivalencia of ['intacta', 'indexada', 'producao-indexada', 'mudou']) test('dois sobreviventes com a evidência da equivalência ' + equivalencia, async t => {
  const { resultado, medidas, julgamentos } = await entrega(t, { equivalencia });
  assert.deepEqual(medidas[0].mutantes.map(m => m.resultado), ['sobrevivente', 'sobrevivente']);
  const [real, equivalente] = medidas[1].mutantes;
  assert.equal(real.mortoPor, 'node --test a.test.js');
  const { arquivoSha256: antes, ...original } = medidas[0].mutantes[1];
  const { arquivoSha256: depois, ...remedida } = equivalente;
  assert.deepEqual(remedida, original, 'a troca permanece na mesma linha');
  const mudou = equivalencia === 'mudou';
  assert.equal(antes !== depois, mudou);
  assert.equal(medidas[0].arvore !== medidas[1].arvore, mudou);
  if (equivalencia === 'producao-indexada') assert.notEqual(medidas[0].arvoreComIndice, medidas[1].arvoreComIndice);
  assert.deepEqual(julgamentos, mudou ? [[1, 'U1'], [1, 'U2'], [2, 'U2']] : [[1, 'U1'], [1, 'U2']]);
  assert.equal(resultado.status, mudou ? 'escalado' : 'verde');
  const [veredito] = mudou ? resultado.mutacao.sobreviventes : resultado.mutacao.equivalentes;
  assert.equal(veredito.julgadaEm, mudou ? 2 : 1);
});

test('o parecer real reaproveitado bloqueia até que uma medição prove a morte', async t => {
  const { resultado, medidas, julgamentos } = await entrega(t, { reforcar: false });
  assert.deepEqual(julgamentos, [[1, 'U1']]);
  assert.deepEqual(medidas.map(m => m.mutantes[0].resultado), Array(3).fill('sobrevivente'));
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.mutacao.sobreviventes[0].porque, confirmacao);
});

test('primeira mutação no teto envia o pedido a U1 e volta às fases normais uma vez', async t => {
  const { resultado, medidas, chamadas, execucoes, julgamentos } = await entrega(t, { tardia: true });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(julgamentos, [[3, 'U1']]);
  assert.deepEqual(resultado.continuacao.fases, ['Implementar', 'Validar', 'Auditar', 'Revisar', 'Mutar']);
  assert.deepEqual(resultado.continuacao.pedidos.map(p => p.unidade), ['U1']);
  assert.equal(chamadas.filter(c => c.label === 'impl:U1').length, 4);
  assert.equal(chamadas.filter(c => c.label === 'impl:U2').length, 3);
  assert.ok(chamadas.filter(c => c.label === 'impl:U1').at(-1).prompt.includes(confirmacao));
  assert.doesNotMatch(chamadas.filter(c => c.label === 'impl:U1').at(-1).prompt, /a não ser que um teste do projeto/, 'a rodada restrita só aceita arquivo novo');
  assert.deepEqual(medidas.map(m => m.mutantes[0].mortoPor), [null, 'node --test a.test.js']);
  assert.equal(resultado.mutacao.reforcos[0].aceito, true);
  assert.deepEqual(execucoes, [['tdd:vermelho', 1], ['validar:i1', 0], ['validar:i2', 0], ['validar:i3', 0], ['validar:i4', 0]]);
});

test('dois reforços com cobertura sobreposta provam a morte dos dois alvos atribuídos', async t => {
  const intervir = { autoria: ({ escrever, arquivosTocados, reforcos }) => {
    const forte = "require('node:test')('borda', () => require('node:assert/strict').deepEqual(require('./src/a.js')(0), [true, true]));\n";
    escrever('a.test.js', forte);
    escrever('b.test.js', forte);
    arquivosTocados.push('b.test.js');
    reforcos.push({ path: 'b.test.js', comando: 'node --test b.test.js', mutante: 'src/a.js:1:comparacao:1' });
  } };
  const { resultado, medidas } = await entrega(t, { tardia: true, duasTrocas: true, intervir });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado.detalhe));
  assert.deepEqual(resultado.mutacao.reforcos.map(r => r.aceito), [true, true]);
  assert.deepEqual(medidas[1].mutantes.map(m => [m.mortoPor, ...m.tambemMortoPor]), Array(2).fill(['node --test a.test.js', 'node --test b.test.js']));
});

test('resíduo de outro comando não comprova a morte pelo reforço atribuído', async t => {
  const intervir = { autoria: ({ escrever, arquivosTocados, reforcos }) => {
    escrever('a.test.js', "require('node:test')('borda', () => { const r = require('./src/a.js')(0); if (r.includes(false)) require('node:fs').writeFileSync('falha.log', 'erro'); require('node:assert/strict').deepEqual(r, [true, true]); });\n");
    escrever('b.test.js', "require('node:test')('sem resíduo', () => require('node:assert/strict').equal(require('node:fs').existsSync('falha.log'), false));\n");
    arquivosTocados.push('b.test.js');
    reforcos.push({ path: 'b.test.js', comando: 'node --test b.test.js', mutante: 'src/a.js:1:comparacao:1' });
  } };
  const { resultado, medidas } = await entrega(t, { tardia: true, duasTrocas: true, intervir });
  assert.equal(resultado.status, 'escalado');
  assert.deepEqual(resultado.detalhe.semProva.map(r => r.path), ['b.test.js']);
  assert.equal(medidas[1].controle.ok, true);
  for (const m of medidas[1].mutantes) {
    assert.equal(m.mortoPor, 'node --test a.test.js');
    assert.equal(m.tambemMortoPor, undefined);
  }
});

const achadoFuncional = { arquivo: 'src/b.js', linha: 1, resumo: 'cálculo incorreto', cenario: 'entrada sem valor', severidade: 'bloqueante', confianca: 'confirmado' };

for (const [nome, intervir, ultimaFase] of [
  ['teste fraco', { autoria: ({ escrever }) => escrever('a.test.js', "require('node:test')('sem borda', () => {});\n") }, 'Mutar'],
  ['segundo reforço sem prova própria', { autoria: ({ escrever, arquivosTocados, reforcos }) => {
    escrever('extra.test.js', "require('node:test')('extra', () => {});\n");
    arquivosTocados.push('extra.test.js');
    reforcos.push({ path: 'extra.test.js', comando: 'node --test extra.test.js', mutante: reforcos[0].mutante });
  } }, 'Mutar'],
  ['controle vermelho', { autoria: ({ escrever }) => escrever('a.test.js', "require('node:test')('controle falha', () => { throw Error('controle'); });\n") }, 'Mutar'],
  ['bloqueante funcional na revisão', { revisao: label => label === 'rev:corretude:i4' && achadoFuncional }, 'Revisar'],
  ['alteração de produção só no índice', { autoria: ({ escrever, exec }) => {
    escrever('src/b.js', 'module.exports = [9, 9];\n');
    exec('git', ['add', 'src/b.js']);
    escrever('src/b.js', 'module.exports = [2, 3];\n');
  } }, 'Validar'],
  ['outro reforço no índice', { autoria: ({ escrever, exec }) => {
    const bom = exec('git', ['hash-object', '-w', 'a.test.js']).trim();
    escrever('a.test.js', '// sem teste no índice\n');
    exec('git', ['add', 'a.test.js']);
    escrever('a.test.js', exec('git', ['cat-file', 'blob', bom]));
  } }, 'Validar'],
  ['produção não relatada', { autoria: ({ escrever }) => escrever('src/b.js', 'module.exports = 99;\n') }, 'Validar'],
  ['teste congelado', { autoria: ({ escrever }) => escrever('tests/a.test.js', '// removeu a asserção\n') }, 'Validar'],
  ['apoio congelado', { autoria: ({ escrever }) => escrever('tests/apoio.js', 'exports.tipo = "string";\n') }, 'Validar'],
  ['árvore alterada antes do pedido', { conferencia: (label, escrever) => { if (label.includes(':entrada:')) escrever('src/b.js', 'module.exports = 9;\n'); } }, 'Implementar'],
  ['árvore alterada depois da medição', { conferencia: (label, escrever) => { if (label.includes(':fim:')) escrever('a.test.js', '// editado depois da medição\n'); } }, 'Mutar'],
]) test('rodada de reforço encerra com ' + nome, async t => {
  const { resultado, medidas, chamadas } = await entrega(t, { tardia: true, intervir });
  assert.equal(resultado.status, 'escalado', JSON.stringify(resultado));
  assert.equal(resultado.continuacao.fases.at(-1), ultimaFase);
  assert.equal(resultado.numeros.iteracoes, 4);
  assert.ok(!chamadas.some(c => c.label.includes(':i5')));
  assert.equal(chamadas.filter(c => c.label === 'impl:U1').length, ultimaFase === 'Implementar' ? 3 : 4);
  assert.equal(medidas.length, ultimaFase === 'Mutar' ? 2 : 1);
  if (nome === 'segundo reforço sem prova própria') assert.equal(resultado.detalhe.semProva[0].path, 'extra.test.js');
  if (nome === 'árvore alterada depois da medição') assert.equal(resultado.mutacao.reforcos[0].aceito, false);
  if (nome === 'controle vermelho') assert.deepEqual(medidas[1].controle.execucoes.map(e => e.exitCode), [0, 1]);
  if (nome === 'teste fraco') assert.equal(medidas[1].mutantes[0].resultado, 'sobrevivente');
  if (nome === 'bloqueante funcional na revisão') {
    assert.equal(resultado.historico.at(-1).findings[0].resumo, achadoFuncional.resumo);
    assert.match(resultado.acao, /a rodada restrita de reforço não fechou, e ela é a última/);
  }
});

test('um pedido de mutação e um bloqueante funcional no teto não abrem a rodada extra', async t => {
  const intervir = { revisao: label => /^rev:corretude:i[23]$/.test(label) && achadoFuncional };
  const { resultado, medidas, chamadas } = await entrega(t, { reforcar: false, intervir });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.continuacao, undefined);
  assert.equal(medidas.length, 1);
  assert.equal(resultado.mutacao.sobreviventes.length, 1);
  assert.equal(resultado.historico.at(-1).findings[0].resumo, achadoFuncional.resumo);
  assert.ok(!chamadas.some(c => c.label.includes(':i4')));
});

// Issue 297: `pkg/a.test.js` já existia e falha com a troca que o teste da SPEC deixa passar.
const antigo = 'node --test pkg/a.test.js';
test('297: teste antigo do projeto que já percebe a troca evita o pedido de reforço', async t => {
  const { resultado, medidas, chamadas } = await entrega(t, { validacoes: [validar, antigo] });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(medidas.map(m => m.mutantes[0].mortoPor), [antigo]);
  assert.deepEqual(resultado.mutacao.mortosPeloProjeto.map(m => m.comando), [antigo]);
  assert.equal(chamadas.filter(c => c.label === 'impl:U1').length, 1);
});

test('297: teste antigo que a medição não rodou pode ser declarado como reforço', async t => {
  const implementacao = ({ unidade, rodada, arquivosTocados, reforcos }) => {
    if (unidade !== 'U1' || rodada !== 2) return;
    arquivosTocados.push('pkg/a.test.js');
    reforcos.push({ path: 'pkg/a.test.js', comando: antigo, mutante: 'src/a.js:1:comparacao:0' });
  };
  const { resultado, medidas } = await entrega(t, { reforcar: false, intervir: { implementacao } });
  assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
  assert.deepEqual(medidas.map(m => m.mutantes[0].mortoPor), [null, antigo]);
  assert.equal(resultado.mutacao.reforcos[0].aceito, true);
});
