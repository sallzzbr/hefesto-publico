import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashesDeTestes } from '../../skills/dev-loop/scripts/hashes-testes.mjs';

// Só os papéis do Workflow são simulados. Os comandos do pedido passam pelo node:test.
export async function conferirCasos(t, executar, defaults, spec, modo) {
  const raiz = mkdtempSync(join(tmpdir(), 'odin-casos-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  mkdirSync(join(raiz, 'tests'));
  const arquivo = 'tests/a.test.js';
  const hashes = () => hashesDeTestes([arquivo], realpathSync(raiz));
  writeFileSync(join(raiz, arquivo), `
const test = require('node:test');
const assert = require('node:assert/strict');
const valor = require('../valor');
test('A1', () => assert.ok(true));
test('A10', () => assert.equal(valor, 1));
const segundo = require('node:fs').existsSync('troca') ? 3 : 2;
for (const [parametro, obtido, esperado] of [[1, valor, 1], [segundo, 2, 2]]) {
  test('param ' + parametro, () => assert.equal(obtido, esperado));
}
test('controle', () => assert.ok(true));
`);
  writeFileSync(join(raiz, 'valor.js'), 'module.exports = 0;');
  const ambiguo = modo === 'ambiguo';
  const declaracoes = ambiguo
    ? [['A1', 'A1', ['A1']], ['A10', 'A10', ['A10']]]
    : [['A1', 'param', ['param 1', 'param 2']], ['A10', 'controle', ['controle']]];
  const testes = declaracoes.map(([criterio, filtro, casosPrevistos], i) => ({
    criterio, path: arquivo, tipo: !ambiguo && i === 1 ? 'preservacao' : 'reproducao',
    comando: `node --test --test-reporter=tap --test-name-pattern=${filtro} ${arquivo}`,
    motivoFalha: 'valor medido', casosPrevistos,
  }));
  const medidas = [];
  const medir = (pedido, prompt) => [...prompt.matchAll(/- (T\d+) \([^\n)]+\): `([^`\n]+)`/g)].map(([, teste, comando]) => {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const proc = spawnSync(comando, { cwd: raiz, env, shell: true, encoding: 'utf8' });
    assert.ok([0, 1].includes(proc.status), proc.stderr);
    const resultados = [...proc.stdout.matchAll(/^(not ok|ok) \d+ - (.+)$/gm)]
      .filter(m => !/ # (?:SKIP|TODO)/.test(m[2]))
      .map(([, status, nome]) => ({ nome, resultado: status === 'ok' ? 'passou' : 'assercao' }));
    assert.equal(resultados.length, Number(/^# pass (\d+)/m.exec(proc.stdout)[1]) + Number(/^# fail (\d+)/m.exec(proc.stdout)[1]));
    if (proc.status) assert.match(proc.stdout, /ERR_ASSERTION/);
    medidas.push({ teste, resultados });
    return { teste, exitZero: proc.status === 0, exitCode: proc.status, casos: resultados.length,
      resumo: resultados.map(c => c.nome + ' ' + c.resultado).join(', '),
      tipoFalha: proc.status ? 'assercao' : 'nenhuma',
      // A mesma fixture pode reproduzir o falso verde na versão anterior do bridge.
      ...(pedido.schema.properties.execucoes.items.properties.resultadosDosCasos ? { resultadosDosCasos: resultados } : {}),
    };
  });
  const { resultado, chamadas } = await executar({
    ...spec,
    'tdd:portao': () => ({ vermelhoConfirmado: true, testes }),
    'tdd:vermelho': (o, _c, p) => ({ ...defaults['tdd:vermelho'](o), execucoes: medir(o, p ?? o.prompt), hashesDosTestes: hashes() }),
    'impl:': (...args) => {
      writeFileSync(join(raiz, 'valor.js'), 'module.exports = 1;');
      if (modo === 'troca') {
        // A seleção mudou apesar do mesmo número de verdes e do mesmo arquivo de teste.
        writeFileSync(join(raiz, 'troca'), '');
      }
      return defaults['impl:'](...args);
    },
    'validar:': (o, _c, p) => ({ ...defaults['validar:'](o), execucoes: medir(o, p ?? o.prompt), hashesDosTestes: hashes() }),
  });
  assert.ok(medidas.length >= 2, JSON.stringify(resultado));
  if (ambiguo) {
    assert.deepEqual(medidas[0].resultados, [{ nome: 'A1', resultado: 'passou' }, { nome: 'A10', resultado: 'assercao' }]);
    t.diagnostic(`A1: ${JSON.stringify(medidas[0].resultados)}, A10: ${JSON.stringify(medidas[1].resultados)}, controlador: ${resultado.status}`);
    assert.equal(resultado.status, 'bloqueado');
    assert.equal(resultado.tdd.vermelhoConfirmado, false);
    assert.deepEqual(resultado.tdd.execucoes[0].resultadosDosCasos, medidas[0].resultados);
    assert.ok(!chamadas.some(c => c.label.startsWith('impl:')));
  } else if (modo === 'troca') {
    assert.equal(resultado.status, 'escalado');
    assert.ok(resultado.historico.every(h => h.findings.some(f => /casos previstos/.test(f.resumo))));
  } else {
    assert.equal(resultado.status, 'verde', JSON.stringify(resultado));
    assert.deepEqual(resultado.tdd.execucoes[0].resultadosDosCasos, medidas[0].resultados);
    assert.deepEqual(medidas.slice(-2).map(m => m.resultados.map(c => [c.nome, c.resultado])), [
      [['param 1', 'passou'], ['param 2', 'passou']], [['controle', 'passou']],
    ]);
  }
}
