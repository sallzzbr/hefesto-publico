import { SHA_ORIGEM_FIXTURE } from './support/fixtures-harness.mjs';
// Fase Mutar do harness do dev-loop (odin 3.1.0), vista rodando: o corpo do `loop.mjs` é embrulhado
// num AsyncFunction com agentes falsos por label (ver `support/mutar-fixtures.mjs`). O script real
// de mutantes é medido em `mutantes.test.mjs`; aqui o agente falso do mecânico devolve o JSON dele,
// com a conferência (CRC-32) calculada fora do harness.
//
// Contrato assumido pelos casos (fixado no apoio): resultado do mutante 'morto' ou 'sobrevivente',
// JSON do script nos campos de topo da resposta do mecânico, campos do relatório `mutacao`
// (status, candidatos, amostrados, mortos, sobreviventes, equivalentes), `paraConferir` e `numeros`.

import assert from 'node:assert/strict';
import test from 'node:test';
import { hashDeApoio, pathsDoComandoDeHashes } from './support/quality-fixtures.mjs';
import { DEFAULTS as defaults } from './support/fixtures-harness.mjs';
import {
  ARGS, SHA_BASE, TESTE, argumentosDoComandoMutar, conferenciaDe, medicoes, mutante, numerosDe, qtd, rodarMutar,
} from './support/mutar-fixtures.mjs';

const COMANDO_SPEC = `node --test --test-name-pattern=C1 ${TESTE}`;
const repro = (path = TESTE) => ({ criterio: 'C1', path, casosPrevistos: ['C1'], tipo: 'reproducao', comando: COMANDO_SPEC, motivoFalha: 'falta implementação' });
const IMPL_OK = { status: 'concluida', resumo: 'ok', escada: [{ item: 'fn', degrau: 7, porque: 'nada reusável' }], arquivosTocados: ['src/a.js'] };
const REFORCO = 'tests/reforco-a.test.js';
const COMANDO_REFORCO = `node --test ${REFORCO}`;
const SOBREVIVENTE = mutante(2, 'sobrevivente', { de: 'a >= b', para: 'a < b' });
const MORTO_2 = { ...SOBREVIVENTE, resultado: 'morto' };
// O mesmo mutante derrubado pelo comando do reforço (só assim o reforço vale).
const MORTO_2_PELO_REFORCO = { ...MORTO_2, mortoPor: COMANDO_REFORCO };
const soNumero = (c, n) => c.label.endsWith(`:i${n}`);
const mutacaoDe = r => r.resultado.mutacao ?? {};
const textoDe = v => JSON.stringify(v ?? null);
const implDaChamada = (chamadas, n) => chamadas.filter(c => c.label.startsWith('impl:'))[n];

test('A1: perfil balanceado mede mutação depois da revisão, com um comando único do script e a base da entrega', async () => {
  const { resultado, chamadas } = await rodarMutar({
    args: { ...ARGS, baseRef: SHA_BASE, pendenciasPath: 'docs/pendencias.md' },
    overrides: { 'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro()], apoio: ['tests/helper.mjs'] }) },
    mutar: c => c.evidencia({ candidatos: 7, amostrados: 4, mutantes: [mutante(1), mutante(2), mutante(3), mutante(4)] }),
  });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  const medidas = medicoes(chamadas);
  assert.deepEqual(medidas.map(c => c.label), ['mutar:medir:i1']);
  const rotulos = chamadas.map(c => c.label);
  const posMutar = rotulos.indexOf('mutar:medir:i1');
  for (const l of rotulos.filter(l => l.startsWith('rev:') || l.startsWith('ponytail:'))) assert.ok(rotulos.indexOf(l) < posMutar, `${l} vem antes da fase Mutar`);
  const prompt = medidas[0].prompt;
  assert.equal(prompt.match(/medir\s+'?[0-9a-f]{40}/g)?.length, 1, 'um único comando de mutantes.mjs medir');
  const a = argumentosDoComandoMutar(prompt);
  assert.equal(a.base, SHA_BASE);
  for (const excluido of [TESTE, 'tests/helper.mjs', 'docs/plans/spec.md', 'docs/pendencias.md']) assert.ok(a.excluidos.includes(excluido), `excluídos sem ${excluido}: ${a.excluidos}`);
  assert.deepEqual(a.comandos, [COMANDO_SPEC], 'só os comandos dos testes da SPEC (e reforços aceitos), não as validações do projeto');
  assert.equal(medidas[0].opts.agentType, chamadas.find(c => c.label === 'validar:i1').opts.agentType, 'o mecânico mede, como nas validações');
  const m = mutacaoDe({ resultado });
  assert.equal(m.candidatos, 7);
  assert.equal(m.amostrados, 4);
  assert.equal(qtd(m.mortos), 4);
  assert.equal(qtd(m.sobreviventes), 0);
});

test('A1: a medição usa a origem aprovada quando baseRef é inferida', async () => {
  const { chamadas } = await rodarMutar({});
  assert.equal(medicoes(chamadas).length, 1, 'a fase Mutar roda no perfil balanceado');
  assert.equal(argumentosDoComandoMutar(medicoes(chamadas)[0].prompt).base, SHA_ORIGEM_FIXTURE);
});

test('A1-controle: iteração que não fecharia verde não mede mutação', async () => {
  const { resultado, chamadas } = await rodarMutar({ overrides: {
    'validar:': o => ({ ...defaults['validar:'](o), verde: false, falhas: [{
      comando: 'npm test', resumo: 'total incorreto', natureza: 'funcional', evidencia: 'AssertionError: 2 !== 3',
    }] }),
  } });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.historico[0].validacoes[0].natureza, 'funcional');
  assert.equal(medicoes(chamadas).length, 0, 'sem validação verde não há o que mutar');
});

test('A2: perfil econômico não chama a fase Mutar e registra nao-medida por perfil', async () => {
  const { resultado, chamadas } = await rodarMutar({ args: { ...ARGS, perfil: 'economico' } });
  assert.equal(resultado.status, 'verde');
  assert.equal(medicoes(chamadas).length, 0);
  assert.ok(!chamadas.some(c => /^(mutar|confirmar:mutante)/.test(c.label)), 'nenhuma chamada da fase');
  assert.equal(mutacaoDe({ resultado }).status, 'nao-medida');
  assert.match(textoDe(resultado.mutacao), /perfil economico/);
});

test('A4: sobrevivente real volta ao operário com path:linha, a troca e o pedido de reforço; o reforço só vale com o mutante morto', async () => {
  let impls = 0;
  const { resultado, chamadas } = await rodarMutar({
    overrides: { 'impl:': () => (++impls === 1 ? IMPL_OK : { ...IMPL_OK, arquivosTocados: ['src/a.js', REFORCO], reforcos: [{ path: REFORCO, comando: COMANDO_REFORCO, mutante: SOBREVIVENTE.id }] }) },
    mutar: c => c.evidencia({ candidatos: 5, amostrados: 2, mutantes: [mutante(1), c.iteracao === 1 ? SOBREVIVENTE : MORTO_2_PELO_REFORCO] }),
    confirmarMutante: () => ({ real: true, porque: 'com a igual a b a saída muda' }),
  });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.equal(resultado.iteracoes, 2);
  assert.equal(resultado.mutacao.reforcos.find(r => r.path === REFORCO).aceito, true);
  assert.deepEqual(resultado.arquivosForaDaUnidade, [], 'o reforço pedido não é arquivo alheio');
  const correcao = implDaChamada(chamadas, 1).prompt;
  assert.ok(correcao.includes('src/a.js:4'), 'path:linha do sobrevivente');
  assert.ok(correcao.includes('a >= b') && correcao.includes('a < b'), 'a troca feita');
  assert.match(correcao, /refor[cç]o/i, 'pede caso novo em arquivo de reforço');
  const [primeira, segunda] = [medicoes(chamadas, 1)[0], medicoes(chamadas, 2)[0]].map(c => argumentosDoComandoMutar(c.prompt));
  assert.deepEqual(primeira.comandos, [COMANDO_SPEC]);
  assert.deepEqual(segunda.comandos, [COMANDO_SPEC, COMANDO_REFORCO], 'o comando do reforço entra depois dos da SPEC');
  assert.ok(segunda.excluidos.includes(REFORCO), 'o reforço não é mutado');
  assert.ok(!primeira.excluidos.includes(REFORCO));
});

test('A4: reforço aceito é protegido por hash nas validações seguintes (reforco-intacto)', async () => {
  let impls = 0;
  const { resultado, chamadas } = await rodarMutar({
    letraDoReforco: iteracao => (iteracao >= 3 ? 'f' : 'e'),
    overrides: { 'impl:': () => (++impls === 2 ? { ...IMPL_OK, arquivosTocados: ['src/a.js', REFORCO], reforcos: [{ path: REFORCO, comando: COMANDO_REFORCO, mutante: SOBREVIVENTE.id }] } : IMPL_OK) },
    // i1: um sobrevivente; i2: o do reforço morre e surge outro, então a iteração 3 acontece.
    mutar: c => c.evidencia({ candidatos: 5, amostrados: 3, mutantes: c.iteracao === 1 ? [mutante(1), SOBREVIVENTE] : [mutante(1), MORTO_2_PELO_REFORCO, mutante(3, 'sobrevivente')] }),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'escalado', textoDe(resultado));
  const v3 = chamadas.find(c => c.label === 'validar:i3');
  assert.ok(pathsDoComandoDeHashes(v3.prompt).includes(REFORCO), 'a validação seguinte pede o hash do reforço aceito');
  const achados = resultado.historico.flatMap(h => h.findings);
  assert.ok(achados.some(f => f.origem === 'reforco-intacto' && f.arquivo === REFORCO), textoDe(achados));
});

test('A4: reforço em path proibido (teste da SPEC) é recusado e volta como correção, sem entrar nos comandos', async () => {
  const forjado = { path: TESTE, comando: `node --test --test-name-pattern=forjado ${TESTE}`, mutante: SOBREVIVENTE.id };
  const { resultado, chamadas } = await rodarMutar({
    overrides: { 'impl:': () => ({ ...IMPL_OK, reforcos: [forjado] }) },
    mutar: c => c.evidencia({ candidatos: 3, amostrados: 2, mutantes: [mutante(1), SOBREVIVENTE] }),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'escalado');
  for (const c of medicoes(chamadas)) assert.ok(!c.prompt.includes('forjado'), 'comando do reforço recusado não é medido');
  assert.ok(resultado.historico.flatMap(h => h.findings).some(f => /refor[cç]o/i.test(textoDe(f)) && textoDe(f).includes(TESTE)), textoDe(resultado.historico));
});

test('A5: sobrevivente equivalente não bloqueia e aparece em equivalentes com o porquê do revisor', async () => {
  const { resultado, chamadas } = await rodarMutar({
    mutar: c => c.evidencia({ candidatos: 4, amostrados: 3, mutantes: [mutante(1), mutante(3), SOBREVIVENTE] }),
    confirmarMutante: () => ({ real: false, porque: 'a troca só altera a mensagem de log' }),
  });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.equal(resultado.iteracoes, 1);
  const confirmacao = chamadas.find(c => c.label === 'confirmar:mutante:i1');
  assert.ok(confirmacao, 'cada sobrevivente vai ao confirmador');
  assert.ok(confirmacao.prompt.includes('src/a.js:4') && confirmacao.prompt.includes('a >= b') && confirmacao.prompt.includes('a < b'));
  assert.equal(confirmacao.opts.agentType, chamadas.find(c => c.label === 'rev:corretude:i1').opts.agentType, 'quem confirma é o revisor');
  const m = mutacaoDe({ resultado });
  assert.equal(qtd(m.sobreviventes), 0);
  assert.equal(qtd(m.equivalentes), 1);
  assert.match(textoDe(m.equivalentes), /só altera a mensagem de log/);
  assert.match(textoDe(m.equivalentes), /src\/a\.js/);
});

test('A5: confirmador de mutante que não retorna é erro nomeado, não verde', async () => {
  const { resultado } = await rodarMutar({
    mutar: c => c.evidencia({ candidatos: 3, amostrados: 2, mutantes: [mutante(1), SOBREVIVENTE] }),
    confirmarMutante: () => null,
  });
  assert.equal(resultado.status, 'erro');
});

test('A6: sobrevivente real que persiste até o teto escala com path:linha, troca, testes que rodaram e ação de reforço', async () => {
  const { resultado, chamadas } = await rodarMutar({
    mutar: c => c.evidencia({ candidatos: 3, amostrados: 2, mutantes: [mutante(1), SOBREVIVENTE] }),
    confirmarMutante: () => ({ real: true, porque: 'com a igual a b a saída muda' }),
  });
  assert.equal(resultado.status, 'escalado');
  assert.notEqual(resultado.status, 'erro');
  assert.equal(medicoes(chamadas).length, 3, 'cada iteração que chega verde mede de novo, até o teto');
  const sobreviventes = mutacaoDe({ resultado }).sobreviventes;
  assert.equal(qtd(sobreviventes), 1);
  const texto = textoDe(sobreviventes);
  assert.ok(texto.includes('src/a.js') && /\b4\b/.test(texto), 'path:linha');
  assert.ok(texto.includes('a >= b') && texto.includes('a < b'), 'a troca');
  assert.ok(texto.includes(COMANDO_SPEC), 'os testes que rodaram');
  assert.match(resultado.acao, /refor[cç]/i);
  const achados = resultado.historico.flatMap(h => h.findings);
  assert.ok(achados.some(f => f.natureza === 'mutacao' && f.arquivo === 'src/a.js' && f.linha === 4), textoDe(achados));
});

const naoMedida = { status: 'verde', iteracoes: 1 };
const casosDeNaoMedicao = [
  ['controle sem mutante falha', c => c.evidencia({ controleOk: false, mutantes: [], candidatos: 5, amostrados: 0 }), /controle/i],
  ['cópia não removida', c => c.evidencia({ removida: false }), /remov|c[oó]pia/i],
  ['worktree não ficou intacta', c => c.evidencia({ worktreeIntacta: false }), /worktree/i],
  ['nenhum candidato', c => c.evidencia({ mutantes: [], candidatos: 0, amostrados: 0 }), /candidat/i],
  ['script sem resposta', () => null, /./],
  ['conferência errada nas duas tentativas', c => ({ ...c.evidencia({}), conferencia: 'deadbeef' }), /confer|evid[eê]ncia/i],
];
for (const [nome, mutar, causa] of casosDeNaoMedicao) {
  test(`A7: ${nome} vira nao-medida com a causa e o run segue o desfecho que teria sem a fase`, async () => {
    const { resultado, chamadas } = await rodarMutar({ mutar });
    assert.equal(resultado.status, naoMedida.status, textoDe(resultado));
    assert.equal(resultado.iteracoes, naoMedida.iteracoes);
    const m = mutacaoDe({ resultado });
    assert.equal(m.status, 'nao-medida');
    assert.match(textoDe(m), causa);
    assert.ok(!qtd(m.mortos), 'ambiente e evidência ruim nunca viram mutante morto');
    assert.ok(!/100\s*%/.test(textoDe(m)), 'zero candidato nunca vira "100% morto"');
    assert.ok(!chamadas.some(c => c.label.startsWith('confirmar:mutante')));
  });
}

test('A7: evidência que não confere ganha uma única recoleta, e a segunda vale', async () => {
  const { resultado, chamadas } = await rodarMutar({ mutar: c => (c.tentativa === 1 ? { ...c.evidencia({}), conferencia: 'deadbeef' } : c.evidencia({})) });
  assert.equal(medicoes(chamadas, 1).length, 2);
  assert.equal(resultado.status, 'verde');
  assert.notEqual(mutacaoDe({ resultado }).status, 'nao-medida');
  assert.equal(qtd(mutacaoDe({ resultado }).mortos), 2);
});

test('A7: evidência que não confere nem na recoleta chama o mecânico só duas vezes', async () => {
  const { chamadas } = await rodarMutar({ mutar: c => ({ ...c.evidencia({}), conferencia: 'deadbeef' }) });
  assert.equal(medicoes(chamadas, 1).length, 2);
});

test('A7: reforço declarado cujo comando falha no controle volta ao operário como correção', async () => {
  let impls = 0;
  const { resultado, chamadas } = await rodarMutar({
    overrides: { 'impl:': () => (++impls === 2 ? { ...IMPL_OK, arquivosTocados: ['src/a.js', REFORCO], reforcos: [{ path: REFORCO, comando: COMANDO_REFORCO, mutante: SOBREVIVENTE.id }] } : IMPL_OK) },
    mutar: c => {
      if (c.iteracao === 1) return c.evidencia({ candidatos: 3, amostrados: 2, mutantes: [mutante(1), SOBREVIVENTE] });
      if (c.iteracao === 2) return c.evidencia({ controleOk: false, mutantes: [], candidatos: 3, amostrados: 0, execucoes: c.comandos.map(comando => ({ comando, exitCode: comando === COMANDO_REFORCO ? 1 : 0 })) });
      return c.evidencia({ candidatos: 3, amostrados: 2, mutantes: [mutante(1), MORTO_2] });
    },
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.equal(resultado.iteracoes, 3, 'a iteração 2 não fecha como nao-medida: o reforço quebrado volta como correção');
  const correcao = implDaChamada(chamadas, 2).prompt;
  assert.ok(correcao.includes(REFORCO) || correcao.includes(COMANDO_REFORCO), 'a correção cita o reforço que falhou no controle');
});

const rev = (label, resumo) => label === 'rev:corretude:i1'
  ? { findings: [{ arquivo: 'src/a.js', linha: 2, resumo, cenario: 'entrada nula', severidade: 'bloqueante', confianca: 'plausivel' }] }
  : { findings: [] };

test('o Workflow preserva o diagnóstico do processo de Mutar e recolhe medição parcial misturada ao erro', async () => {
  const falhaDoMedidor = { exitCode: 1, stderr: 'ERRO: diretório pai da cópia não existe\n' };
  for (const misturada of [false, true]) {
    const { resultado, chamadas } = await rodarMutar({
      mutar: c => misturada && c.tentativa === 1 ? { ...c.evidencia({}), falhaDoMedidor } : { falhaDoMedidor },
    });
    assert.equal(resultado.status, 'verde');
    assert.equal(resultado.validacaoFinal.verde, true);
    assert.deepEqual(resultado.mutacao.falhaDoMedidor, falhaDoMedidor);
    assert.equal(resultado.mutacao.status, 'nao-medida');
    assert.equal(resultado.mutacao.fase, 'Mutar');
    assert.equal(resultado.numeros.mutantes, null);
    assert.equal(chamadas.some(c => c.label === 'recoleta:mutacao:i1'), misturada);
  }
});

test('A8: verde traz paraConferir na prioridade da SPEC, com até quatro linhas, e numeros', async () => {
  const { resultado } = await rodarMutar({
    overrides: { 'rev:': (o) => rev(o.label, 'falta checagem de nulo') },
    confirmarFinding: () => ({ real: false, porque: 'a entrada nula é validada antes' }),
    mutar: c => c.evidencia({ candidatos: 7, amostrados: 4, linhasAcrescentadas: { 'src/a.js': 5, 'src/b.js': 9 }, mutantes: [mutante(1), mutante(3), mutante(4), SOBREVIVENTE] }),
    confirmarMutante: () => ({ real: false, porque: 'a troca só altera o log' }),
  });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  const linhas = resultado.paraConferir;
  assert.ok(Array.isArray(linhas) && linhas.length === 3, textoDe(linhas));
  assert.match(linhas[0], /equivalente/i, 'primeiro: mutação com equivalentes');
  assert.ok(linhas[1].includes('falta checagem de nulo'), 'segundo: finding bloqueante refutado');
  assert.ok(linhas[2].includes('src/b.js') && linhas[2].includes('inspecionar-git.mjs') && linhas[2].includes('diff'), 'terceiro: arquivo com mais linhas acrescentadas e o comando do diff');
  const numeros = numerosDe(resultado.numeros);
  for (const n of [7, 4, 3, 1]) assert.ok(numeros.includes(n), `numeros sem ${n}: ${textoDe(resultado.numeros)}`);
});

test('A8: mutação medida e sem ressalvas deixa só a linha do arquivo com mais linhas acrescentadas', async () => {
  const { resultado } = await rodarMutar({
    mutar: c => c.evidencia({ linhasAcrescentadas: { 'src/a.js': 5, 'src/b.js': 9 } }),
  });
  assert.equal(resultado.status, 'verde');
  assert.ok(Array.isArray(resultado.paraConferir), 'o relatório traz paraConferir');
  assert.equal(resultado.paraConferir.length, 1);
  assert.ok(resultado.paraConferir[0].includes('src/b.js'));
});

test('A8: sem medição (perfil econômico) a linha de arquivo não aparece e a mutação não medida vem primeiro', async () => {
  const { resultado } = await rodarMutar({ args: { ...ARGS, perfil: 'economico' } });
  assert.equal(resultado.status, 'verde');
  assert.ok(Array.isArray(resultado.paraConferir), 'o relatório traz paraConferir');
  assert.match(resultado.paraConferir[0], /n[aã]o medida/i);
  assert.ok(!resultado.paraConferir.some(l => l.includes('inspecionar-git.mjs')));
  assert.ok(resultado.paraConferir.length <= 3);
});

test('A8: escalado também traz paraConferir e numeros', async () => {
  const { resultado } = await rodarMutar({
    mutar: c => c.evidencia({ candidatos: 3, amostrados: 2, mutantes: [mutante(1), SOBREVIVENTE] }),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'escalado');
  assert.ok(Array.isArray(resultado.paraConferir) && resultado.paraConferir.length >= 1 && resultado.paraConferir.length <= 3);
  assert.ok(numerosDe(resultado.numeros).includes(3), textoDe(resultado.numeros));
});

test('A4: reforço não é aceito quando o mutante citado morre por outro comando (mortoPor), nem protegido por hash', async () => {
  let impls = 0;
  const { resultado, chamadas } = await rodarMutar({
    overrides: { 'impl:': () => (++impls === 2 ? { ...IMPL_OK, arquivosTocados: ['src/a.js', REFORCO], reforcos: [{ path: REFORCO, comando: COMANDO_REFORCO, mutante: SOBREVIVENTE.id }] } : IMPL_OK) },
    // i2: o mesmo id aparece morto, mas pelo comando da SPEC (o id é posicional: a linha pode ser outra troca);
    // surge outro sobrevivente para a iteração 3 acontecer e mostrar se o reforço ganhou hash.
    mutar: c => c.evidencia({ candidatos: 5, amostrados: 3, mutantes: c.iteracao === 1 ? [mutante(1), SOBREVIVENTE] : [mutante(1), { ...MORTO_2, mortoPor: COMANDO_SPEC }, mutante(3, 'sobrevivente')] }),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'escalado', textoDe(resultado));
  const v3 = chamadas.find(c => c.label === 'validar:i3');
  assert.ok(!(pathsDoComandoDeHashes(v3.prompt) ?? []).includes(REFORCO), 'reforço que não derrubou o mutante não é congelado por hash');
  const declarado = (resultado.mutacao?.reforcos ?? []).find(x => x.path === REFORCO);
  assert.equal(declarado?.aceito, false, textoDe(resultado.mutacao));
});

test('A4: mutante morto sem mortoPor, ou com mortoPor fora dos comandos pedidos, é evidência inválida (nao-medida)', async () => {
  for (const mortoPor of [undefined, 'node --test outro.test.js']) {
    const { resultado } = await rodarMutar({
      // A chave presente (mesmo undefined, que some no JSON) impede o apoio de preencher o default.
      mutar: c => c.evidencia({ mutantes: [{ ...mutante(1), mortoPor }], candidatos: 1, amostrados: 1 }),
    });
    const m = mutacaoDe({ resultado });
    assert.equal(m.status, 'nao-medida', `mortoPor ${mortoPor}: ${textoDe(m)}`);
    assert.match(textoDe(m.causa), /mortoPor/);
  }
});

// Decisão do dono (2026-11-16): sobrevivente real só sai de cena com prova. A medição seguinte recebe a
// mesma troca (path, trecho, operador, de, para) em --prioridade; se ela não reaparece, o run não fecha verde.
const MESMA_TROCA_EM_6 = { ...MORTO_2, id: 'src/a.js:6:comparacao:0', linha: 6 };

test('A4: o sobrevivente real pendente vai em --prioridade na medição seguinte, identificado pelo trecho e pela troca', async () => {
  const { resultado, chamadas } = await rodarMutar({
    mutar: c => c.evidencia({ candidatos: 5, amostrados: 2, mutantes: [mutante(1), c.iteracao === 1 ? SOBREVIVENTE : MORTO_2] }),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.deepEqual(argumentosDoComandoMutar(medicoes(chamadas, 1)[0].prompt).prioridade, []);
  const [pendente] = argumentosDoComandoMutar(medicoes(chamadas, 2)[0].prompt).prioridade;
  assert.deepEqual(pendente, { id: SOBREVIVENTE.id, path: SOBREVIVENTE.path, trecho: SOBREVIVENTE.trecho, operador: SOBREVIVENTE.operador, de: SOBREVIVENTE.de, para: SOBREVIVENTE.para });
});

test('A4: sobrevivente real ausente escala na primeira medição válida sem a troca', async () => {
  for (const novaMedicao of [{ mutantes: [mutante(1)] }, { candidatos: 0, amostrados: 0, mutantes: [], controleOk: false }]) {
    const { resultado, chamadas } = await rodarMutar({
      mutar: c => c.evidencia(c.iteracao === 1 ? { mutantes: [SOBREVIVENTE] } : novaMedicao),
      confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
    });
    assert.equal(resultado.status, 'escalado', textoDe(resultado));
    assert.equal(resultado.fase, 'Mutar');
    assert.equal(resultado.motivo, 'mutante-real-ausente');
    assert.equal(resultado.iteracao, 2);
    assert.equal(chamadas.some(c => c.label === 'validar:i3'), false);
    assert.deepEqual(resultado.mutacao.naoReencontrados, ['src/a.js:4']);
    assert.equal(resultado.detalhe[0].trecho, SOBREVIVENTE.trecho);
    assert.equal(resultado.detalhe[0].de, SOBREVIVENTE.de);
    assert.equal(resultado.detalhe[0].para, SOBREVIVENTE.para);
    assert.equal(resultado.detalhe[0].porque, 'muda a saída');
    assert.ok(resultado.historico.at(-1).findings.some(f => f.origem === 'mutacao-pendente'));
    assert.match(resultado.acao, /prova de morte/);
  }
});

test('A4: o reforço vale pela mesma troca mesmo quando o id muda de linha', async () => {
  let impls = 0;
  const { chamadas } = await rodarMutar({
    overrides: { 'impl:': () => (++impls === 2 ? { ...IMPL_OK, arquivosTocados: ['src/a.js', REFORCO], reforcos: [{ path: REFORCO, comando: COMANDO_REFORCO, mutante: SOBREVIVENTE.id }] } : IMPL_OK) },
    mutar: c => c.evidencia({ candidatos: 5, amostrados: 3, mutantes: c.iteracao === 1 ? [mutante(1), SOBREVIVENTE] : [mutante(1), { ...MESMA_TROCA_EM_6, mortoPor: COMANDO_REFORCO }, mutante(7, 'sobrevivente')] }),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  const v3 = chamadas.find(c => c.label === 'validar:i3');
  assert.ok(v3, 'a iteração 3 acontece');
  assert.ok(pathsDoComandoDeHashes(v3.prompt).includes(REFORCO), 'o reforço que derrubou a mesma troca é congelado por hash');
});

test('A4: com sobrevivente real pendente, medição nao-medida não fecha verde', async () => {
  const { resultado } = await rodarMutar({
    mutar: c => (c.iteracao === 1
      ? c.evidencia({ candidatos: 3, amostrados: 2, mutantes: [mutante(1), SOBREVIVENTE] })
      : c.evidencia({ controleOk: false, mutantes: [], candidatos: 3, amostrados: 0 })),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'escalado', textoDe(resultado));
  assert.equal(resultado.fase, 'Loop');
  assert.equal(resultado.mutacao.iteracao, 3);
});

test('A1: o pedido de medição manda rodar em segundo plano e esperar o fim, sem o timeout padrão do Bash', async () => {
  const { chamadas } = await rodarMutar({});
  const prompt = medicoes(chamadas)[0].prompt;
  assert.match(prompt, /segundo plano/i, 'a medição leva minutos: o timeout padrão do Bash a mataria e ela viraria nao-medida');
  assert.match(prompt, /esper[ea]/i);
});

test('a confirmação de um sobrevivente só se encerra com prova da morte da mesma troca', async () => {
  const { resultado, chamadas } = await rodarMutar({
    mutar: c => c.evidencia({ mutantes: [SOBREVIVENTE] }),
    confirmarMutante: c => c.iteracao === 1 ? { real: true, porque: 'a igualdade muda o retorno' } : { real: false, porque: 'talvez a igualdade seja equivalente' },
  });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.mutacao.mortos, 0);
  assert.equal(resultado.mutacao.sobreviventes[0].porque, 'a igualdade muda o retorno');
  assert.equal(resultado.mutacao.sobreviventes[0].reavaliacao, 'talvez a igualdade seja equivalente');
  assert.equal(resultado.mutacao.sobreviventes[0].julgadaEm, 1);
  assert.equal(resultado.mutacao.sobreviventes[0].reavaliadaEm, 3);
  assert.match(implDaChamada(chamadas, 2).prompt, /a igualdade muda o retorno/);
});

test('a morte de uma troca nova no mesmo id posicional conserva o pedido original', async () => {
  const nova = { ...SOBREVIVENTE, trecho: 'if (outraEntrada >= b) {' };
  const { resultado } = await rodarMutar({
    mutar: c => c.evidencia({ mutantes: [c.iteracao === 1 ? SOBREVIVENTE : { ...nova, resultado: 'morto' }] }),
    confirmarMutante: () => ({ real: true, porque: 'muda o retorno na igualdade' }),
  });
  assert.equal(resultado.status, 'escalado');
  assert.equal(resultado.mutacao.mortos, 1);
  assert.deepEqual(resultado.mutacao.naoReencontrados, ['src/a.js:4']);
});

test('a morte de uma linha idêntica não encerra o pedido da ocorrência removida', async () => {
  const irma = { ...SOBREVIVENTE, trechoUnico: false, resultado: 'morto' };
  const viva = { ...irma, id: 'src/a.js:5:comparacao:0', linha: 5, resultado: 'sobrevivente' };
  const { resultado } = await rodarMutar({
    mutar: c => c.evidencia({ mutantes: c.iteracao === 1 ? [irma, viva] : [{ ...irma, trechoUnico: true }] }),
    confirmarMutante: () => ({ real: true, porque: 'a segunda função rejeita a igualdade' }),
  });
  assert.equal(resultado.status, 'escalado');
  assert.deepEqual(resultado.mutacao.naoReencontrados, ['src/a.js:5']);
});

test('arquivo intacto identifica a morte da ocorrência repetida mesmo sem impressão global', async () => {
  const a = { ...SOBREVIVENTE, trechoUnico: false, arquivoSha256: 'f'.repeat(64), resultado: 'morto' };
  const b = { ...a, id: 'src/a.js:5:comparacao:0', linha: 5, resultado: 'sobrevivente' };
  const { resultado } = await rodarMutar({
    mutar: c => c.evidencia({ mutantes: [a, c.iteracao === 1 ? b : { ...b, resultado: 'morto' }] }),
    confirmarMutante: () => ({ real: true, porque: 'a segunda ocorrência muda o retorno' }),
  });
  assert.equal(resultado.status, 'verde');
  assert.deepEqual(resultado.mutacao.naoReencontrados, []);
});

test('id posicional idêntico em linha repetida exige os mesmos bytes do arquivo', async () => {
  for (const assinaturaAtual of ['e'.repeat(64), undefined]) {
    const viva = { ...SOBREVIVENTE, trechoUnico: false, arquivoSha256: 'f'.repeat(64) };
    const outra = { ...viva, resultado: 'morto', arquivoSha256: assinaturaAtual };
    const { resultado } = await rodarMutar({
      mutar: c => c.evidencia({ mutantes: [c.iteracao === 1 ? viva : outra] }),
      confirmarMutante: () => ({ real: true, porque: 'a igualdade muda o retorno' }),
    });
    assert.equal(resultado.status, 'escalado');
    assert.deepEqual(resultado.mutacao.naoReencontrados, ['src/a.js:4']);
  }
});

test('o dono não pode declarar seu próprio arquivo de produção como reforço', async () => {
  const path = 'src/a.js';
  const comando = 'node --test ' + path;
  let chamadasImpl = 0;
  const { resultado, chamadas } = await rodarMutar({
    overrides: { 'impl:': () => ++chamadasImpl === 1 ? IMPL_OK : {
      ...IMPL_OK, reforcos: [{ path, comando, mutante: SOBREVIVENTE.id }],
    } },
    mutar: c => c.evidencia({ mutantes: [SOBREVIVENTE], candidatos: 1, amostrados: 1 }),
    confirmarMutante: () => ({ real: true, porque: 'a igualdade muda o resultado' }),
  });
  assert.ok(resultado.historico.flatMap(i => i.findings).some(f =>
    f.origem === 'reforco-recusado' && f.arquivo === path && /arquivo de produção/.test(f.resumo)));
  for (const c of medicoes(chamadas)) assert.ok(!argumentosDoComandoMutar(c.prompt).comandos.includes(comando));
});

test('4.0.10: reforço declarado a partir do pacote é recusado dizendo o caminho a partir da raiz, sem ir à medição', async () => {
  const path = 'tests/reforco-a.test.js';
  const comando = `pnpm -C pkg exec vitest run ${path}`;
  let chamadasImpl = 0;
  const { resultado, chamadas } = await rodarMutar({
    overrides: { 'impl:': () => ++chamadasImpl === 1 ? IMPL_OK : {
      ...IMPL_OK, reforcos: [{ path, comando, mutante: SOBREVIVENTE.id }],
    } },
    mutar: c => c.evidencia({ mutantes: [SOBREVIVENTE], candidatos: 1, amostrados: 1 }),
    confirmarMutante: () => ({ real: true, porque: 'a igualdade muda o resultado' }),
  });
  const recusa = resultado.historico.flatMap(i => i.findings).find(f => f.origem === 'reforco-recusado' && f.arquivo === path);
  assert.ok(recusa, textoDe(resultado.historico));
  assert.match(recusa.resumo, /escrito a partir do pacote pkg; declare pkg\/tests\/reforco-a\.test\.js, o caminho a partir da raiz/);
  for (const c of medicoes(chamadas)) assert.ok(!argumentosDoComandoMutar(c.prompt).comandos.includes(comando));
  // Sem -C, o motivo continua o de antes; opção recusada é dita como opção.
  for (const [recusado, motivo] of [['node --test tests/outro.test.js', /não cita o path do reforço/], [`npx jest --onlyChanged ${path}`, /comando com opção ou prefixo que o portão não aceita: a opção --onlyChanged/]]) {
    let vez = 0;
    const outro = await rodarMutar({
      overrides: { 'impl:': () => ++vez === 1 ? IMPL_OK : { ...IMPL_OK, reforcos: [{ path, comando: recusado, mutante: SOBREVIVENTE.id }] } },
      mutar: c => c.evidencia({ mutantes: [SOBREVIVENTE], candidatos: 1, amostrados: 1 }),
      confirmarMutante: () => ({ real: true, porque: 'a igualdade muda o resultado' }),
    });
    const recusas = outro.resultado.historico.flatMap(i => i.findings).filter(f => f.origem === 'reforco-recusado');
    assert.ok(recusas.some(f => motivo.test(f.resumo)), textoDe(recusas));
  }
});

// Issue 296: teste que importa o pacote do monorepo pelo nome, ou o pacote Python editável, lê a pasta real. O script
// devolve esses mutantes como nao-medido; o harness não pode contá-los como mortos nem como falta de teste.
const PACOTE = 'packages/shared/index.js';
const MOTIVO = 'apps/app/node_modules/@x/shared leva à pasta real; com o arquivo quebrado de propósito na cópia, os testes seguem verdes';
const semMedicao = n => mutante(n, 'nao-medido', { path: PACOTE, id: `${PACOTE}:${n + 2}:comparacao:0`, motivo: MOTIVO });

test('296: mutante sem medição não conta como morto nem vai ao confirmador, e o relatório diz o motivo', async () => {
  const { resultado, chamadas } = await rodarMutar({ mutar: c => c.evidencia({ mutantes: [mutante(1), semMedicao(2), semMedicao(3)] }) });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.ok(!chamadas.some(c => c.label.startsWith('confirmar:mutante')));
  assert.equal(resultado.mutacao.status, 'medida');
  assert.equal(resultado.mutacao.mortos, 1);
  assert.equal(qtd(resultado.mutacao.sobreviventes), 0);
  assert.deepEqual(resultado.mutacao.naoMedidos, [{ path: PACOTE, motivo: MOTIVO, mutantes: 2 }]);
  assert.match(resultado.paraConferir[0], /2 .*sem medição.*packages\/shared\/index\.js.*pasta real/);
});

test('296: a conferência rápida cita juntos o que ficou sem medição, por motivo, e o equivalente', async () => {
  const { resultado } = await rodarMutar({
    mutar: c => c.evidencia({ mutantes: [mutante(1), SOBREVIVENTE, semMedicao(2), { ...semMedicao(3), motivo: 'outro motivo' }] }),
    confirmarMutante: () => ({ real: false, porque: 'só muda o log' }),
  });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.deepEqual(resultado.mutacao.naoMedidos, [{ path: PACOTE, motivo: MOTIVO, mutantes: 1 }, { path: PACOTE, motivo: 'outro motivo', mutantes: 1 }]);
  assert.match(resultado.paraConferir[0], /1 mutante\(s\) sem medição.*outro motivo.*1 sobrevivente\(s\) julgado\(s\) equivalente\(s\).*só muda o log/);
});

test('296: nenhum mutante medido deixa a mutação nao-medida com o motivo do script', async () => {
  const { resultado } = await rodarMutar({ mutar: c => c.evidencia({ mutantes: [semMedicao(1), semMedicao(2)] }) });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.equal(resultado.mutacao.status, 'nao-medida');
  assert.ok(resultado.mutacao.causa.includes(`${PACOTE}: ${MOTIVO}`), resultado.mutacao.causa);
  assert.equal(resultado.numeros.mutantes, null);
});

test('296: troca real pendente que volta sem medição continua bloqueando', async () => {
  const { resultado } = await rodarMutar({
    mutar: c => c.evidencia({ mutantes: [mutante(1), c.iteracao === 1 ? SOBREVIVENTE : { ...SOBREVIVENTE, resultado: 'nao-medido', motivo: MOTIVO }] }),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'escalado', textoDe(resultado));
  const pendente = resultado.historico.at(-1).findings.find(f => f.origem === 'mutacao-pendente');
  assert.match(pendente.resumo, /src\/a\.js:4.*ficou sem medição/);
  assert.ok(pendente.cenario.includes(MOTIVO));
});

test('296: pasta de dependência que mudou durante a medição vira nao-medida com o path e o conserto', async () => {
  const pth = '.venv/lib/python3.11/site-packages/loja.pth';
  const { resultado } = await rodarMutar({ mutar: c => c.evidencia({ vinculosAlterados: [pth] }) });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.equal(resultado.mutacao.status, 'nao-medida');
  for (const trecho of [pth, 'uv sync', 'CI=true pnpm install']) assert.ok(resultado.mutacao.causa.includes(trecho), resultado.mutacao.causa);
});

test('296: nao-medido sem motivo ou com mortoPor, e evidência sem a lista de vínculos, são recusados', async () => {
  const { motivo: _motivo, ...semMotivo } = semMedicao(2);
  for (const [parcial, causa] of [
    [{ mutantes: [mutante(1), semMotivo] }, /motivo/],
    [{ mutantes: [mutante(1), { ...semMedicao(2), mortoPor: COMANDO_SPEC }] }, /mortoPor/],
    [{ vinculosAlterados: undefined }, /vinculosAlterados/],
  ]) {
    const { resultado, chamadas } = await rodarMutar({ mutar: c => {
      // `undefined` some no JSON: a chave ausente é o que o mecânico que esquece o campo devolveria.
      const ev = JSON.parse(JSON.stringify(c.evidencia({ ...parcial, ...(Object.hasOwn(parcial, 'vinculosAlterados') ? { vinculosAlterados: null } : {}) })));
      return ev;
    } });
    assert.equal(resultado.mutacao.status, 'nao-medida');
    assert.match(resultado.mutacao.causa, causa);
    assert.equal(medicoes(chamadas, 1).length, 2, 'uma recoleta');
  }
});

test('296: o pedido da medição avisa do pacote lido da pasta real e manda copiar os campos novos', async () => {
  const { chamadas } = await rodarMutar({});
  const [medida] = medicoes(chamadas);
  assert.match(medida.prompt, /só alcançaria pela pasta real.*nao-medido, com motivo.*Não troque o comando/s);
  assert.match(medida.prompt, /worktreeIntacta, vinculosAlterados, conferencia/);
  assert.deepEqual(medida.opts.schema.properties.mutantes.items.properties.resultado.enum, ['morto', 'sobrevivente', 'nao-medido']);
  assert.ok(medida.opts.schema.properties.vinculosAlterados && medida.opts.schema.properties.mutantes.items.properties.motivo);
});

// ── Issue 297: antes de pedir teste novo, a fase confere os testes que o projeto já tinha ───────────────────────────
test('297: a medição leva os comandos de teste do projeto para rodar só contra os sobreviventes', async () => {
  const projetoDe = async validacoes => argumentosDoComandoMutar(medicoes((await rodarMutar({ args: { ...ARGS, validacoes } })).chamadas)[0].prompt);
  const a = await projetoDe(['npm run lint', 'npm run build', 'npm test', COMANDO_SPEC, 'npx prettier --check tests', 'cd /workspace && npm test', 'pytest -q', 'npm test ']);
  assert.deepEqual(a.comandos, [COMANDO_SPEC], 'a medição principal segue só com os testes da SPEC');
  assert.deepEqual(a.projeto, ['npm test', 'pytest -q'], 'lint, build, formatação e comando preso à worktree real não dizem se um teste percebe a troca, e o da SPEC já foi medido');
  const { chamadas } = await rodarMutar({ args: { ...ARGS, validacoes: ['npm run lint'] } });
  assert.ok(!medicoes(chamadas)[0].prompt.includes('--projeto'));
});

test('297: troca que um teste antigo do projeto já percebe não vira pedido de teste novo', async () => {
  const { resultado, chamadas } = await rodarMutar({
    mutar: c => c.evidencia({ mutantes: [mutante(1), { ...MORTO_2, mortoPor: 'npm test' }] }),
    confirmarMutante: () => ({ real: true, porque: 'muda a saída' }),
  });
  assert.equal(resultado.status, 'verde', textoDe(resultado));
  assert.equal(resultado.iteracoes, 1);
  assert.ok(!chamadas.some(c => c.label.startsWith('confirmar:mutante')));
  assert.equal(resultado.mutacao.mortos, 2);
  assert.deepEqual(resultado.mutacao.mortosPeloProjeto, [{ local: 'src/a.js:4', de: 'a >= b', para: 'a < b', comando: 'npm test' }]);
  const { resultado: soSpec } = await rodarMutar({});
  assert.ok(!Object.hasOwn(soSpec.mutacao, 'mortosPeloProjeto'), 'sem morte pelo projeto o relatório não muda');
});

test('297: o pedido de reforço cita só o que foi medido, sem dizer que nada protege a linha', async () => {
  for (const [nome, parcial, rodaram] of [
    ['suíte do projeto medida', {}, [COMANDO_SPEC, 'npm test']],
    ['suíte que não passa na cópia', { mutantes: [mutante(1), { ...SOBREVIVENTE, vivoEm: [] }], testesDoProjeto: [{ comando: 'npm test', exitCode: 1 }] }, [COMANDO_SPEC]],
    ['suíte que ficou sem tempo', { mutantes: [mutante(1), { ...SOBREVIVENTE, vivoEm: [] }] }, [COMANDO_SPEC]],
  ]) {
    const { resultado, chamadas } = await rodarMutar({
      mutar: c => c.evidencia({ mutantes: [mutante(1), SOBREVIVENTE], ...parcial }),
      confirmarMutante: () => ({ real: true, porque: 'com a igual a b a saída muda' }),
    });
    assert.equal(resultado.status, 'escalado', nome);
    assert.deepEqual(resultado.mutacao.sobreviventes[0].testes, rodaram, nome);
    const confirmacao = chamadas.find(c => c.label === 'confirmar:mutante:i1').prompt;
    assert.ok(confirmacao.includes(JSON.stringify(rodaram)), nome);
    assert.match(confirmacao, /[Nn]enhum outro teste do projeto foi medido/, nome);
    const pedido = implDaChamada(chamadas, 1).prompt;
    assert.doesNotMatch(pedido, /nada protege|não derruba nenhum teste/, nome);
    assert.match(pedido, /nenhum dos testes medidos/, nome);
    assert.ok(pedido.includes(`(${rodaram.join(' | ')})`), nome);
    assert.match(pedido, /a não ser que um teste do projeto já falhe com a troca, e declare/, nome);
    const [{ cenario }] = JSON.parse(/CORREÇÕES DESTA ITERAÇÃO \(obrigatórias\): (.*)$/m.exec(pedido)[1]).findings;
    assert.match(cenario, /caso novo em ARQUIVO DE REFORÇO.*a não ser que um teste do projeto já falhe com a troca/, nome + ': a correção e o pedido dizem a mesma coisa');
  }
});

test('297: evidência que não mostra a conferência com os testes do projeto é recusada', async () => {
  const viva = { ...SOBREVIVENTE, vivoEm: ['npm test'] };
  const semLista = { mutantes: [mutante(1), { ...SOBREVIVENTE, vivoEm: [] }] };
  for (const [nome, parcial] of [
    ['sem o campo', { testesDoProjeto: null }],
    ['sobrevivente sem a conferência', { ...semLista, testesDoProjeto: [] }],
    ['comando que ninguém pediu', { testesDoProjeto: [{ comando: 'npm test', exitCode: 0 }, { comando: 'outro', exitCode: 0 }] }],
    ['sem código de saída', { ...semLista, testesDoProjeto: [{ comando: 'npm test' }] }],
    ['vivo em comando que não passou sem a troca', { mutantes: [viva], testesDoProjeto: [{ comando: 'npm test', exitCode: 1 }] }],
    ['vivo sem a lista', { mutantes: [{ ...SOBREVIVENTE, vivoEm: null }] }],
    ['morto por comando que não passou sem a troca', { mutantes: [{ ...MORTO_2, mortoPor: 'npm test' }], testesDoProjeto: [{ comando: 'npm test', exitCode: 1 }] }],
    ['tambemMortoPor do projeto', { mutantes: [{ ...MORTO_2, mortoPor: COMANDO_SPEC, tambemMortoPor: ['npm test'] }] }],
  ]) {
    const { resultado, chamadas } = await rodarMutar({ mutar: c => {
      const ev = c.evidencia({ mutantes: [mutante(1), SOBREVIVENTE], ...parcial });
      return parcial.testesDoProjeto === null ? c.evidencia({ mutantes: [mutante(1), SOBREVIVENTE], testesDoProjeto: 'ausente' }) : ev;
    } });
    assert.equal(resultado.mutacao.status, 'nao-medida', nome);
    assert.match(resultado.mutacao.causa, /testesDoProjeto|vivoEm|mortoPor/i, nome);
    assert.equal(medicoes(chamadas, 1).length, 2, nome + ': uma recoleta');
  }
});

test('297: a decisão do arquiteto chega a quem confirma o sobrevivente', async () => {
  let vez = 0;
  const { chamadas } = await rodarMutar({ mutar: c => c.evidencia({ mutantes: [mutante(1), SOBREVIVENTE] }), overrides: {
    'impl:': () => vez++ ? IMPL_OK : { status: 'bloqueada', resumo: 'parei', escada: [], consulta: { contexto: 'dois formatos', decisaoNecessaria: 'qual formato?', opcoes: ['A', 'B'] } },
    'consulta:': () => ({ furoNaSpec: false, decisao: 'usar o formato A', porque: 'é o do consumidor atual', restricoes: [] }),
  } });
  const pedido = chamadas.find(c => c.label === 'confirmar:mutante:i1').prompt;
  assert.ok(pedido.includes('usar o formato A') && pedido.includes('é o do consumidor atual'), pedido);
});

test('297: a parada antes da rodada restrita de reforço diz que o arquiteto não a aprovou', async () => {
  const rodada = o => Number(o.label.split(':i')[1]);
  const { resultado, chamadas } = await rodarMutar({
    args: { ...ARGS, orcamentoChamadas: 80 },
    overrides: {
      'validar:': (o, c, p) => {
        const falhas = Array.from({ length: Math.max(0, 5 - rodada(o)) }, (_, k) => ({ comando: 'npm test', caso: 'soma ' + k, resumo: 'soma errada', natureza: 'funcional', evidencia: `soma ${k}: AssertionError` }));
        return { ...defaults['validar:'](o, c, p), verde: !falhas.length, falhas, impressaoWorktree: hashDeApoio('worktree', 'abcdef'[rodada(o)]) };
      },
      'ponytail:': (o, c, p) => ({ ...defaults['ponytail:'](o, c, p), poda: { antes: 'soma usada em a.js:1', depois: 'mesmo uso em a.js:1', candidatos: [] } }),
      'estrategia:': () => ({ decisao: 'mudar', causa: 'teste fraco', dentroDaSpec: true, risco: 'baixo', estrategia: 'reescrever a soma', verificacao: 'rodar a suíte' }),
    },
    mutar: c => {
      const { conferencia, ...ev } = c.evidencia({ mutantes: [mutante(1), SOBREVIVENTE] });
      const medida = { ...ev, arvoreComIndice: hashDeApoio('worktree', 'a') };
      return { ...medida, conferencia: conferenciaDe(medida) };
    },
    confirmarMutante: () => ({ real: true, porque: 'com a igual a b a saída muda' }),
  });
  assert.equal(resultado.status, 'escalado', textoDe(resultado));
  assert.equal(resultado.quality.autonomia.parada, 'reforco-restrito');
  assert.ok(!chamadas.some(c => c.label.endsWith(':i6')));
  assert.match(resultado.acao, /o arquiteto não aprovou a rodada restrita de reforço.*\d+ de 80 chamadas/);
});
