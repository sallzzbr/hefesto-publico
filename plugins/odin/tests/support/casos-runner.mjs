import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULTS, IMP_C, TESTE, execucao, repro } from './fixtures-harness.mjs';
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

// A medição lê a configuração versionada e a falha de import do próprio node:test.
// O executor e a implementação depois do portão são simulados nos dois clientes.
export async function conferirPortaoDeAlias(t, scriptsDir, executar) {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'odin-alias-')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  delete env.NODE_TEST_CONTEXT;
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  git('init', '-q');
  const paths = { '~/*': ['src/*'], '~/constants': ['outros/constants'], '~/feature/*': ['outros/*'] };
  writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify({ compilerOptions: { paths } }));
  writeFileSync(join(cwd, 'tsconfig.abs.json'), JSON.stringify({ compilerOptions: { paths: { '~/*': ['/src/*'] } } }));
  git('add', '.');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
  const baseRef = git('rev-parse', 'HEAD');
  mkdirSync(join(cwd, 'tests'));
  const teste = { ...repro('C1'), comando: 'node --test --test-reporter=tap ' + TESTE };
  for (const [source, esp, aceito] of [
    ['tsconfig.json', '~/livre', true], ['tsconfig.json', '~/constants', false],
    ['tsconfig.json', '~/feature/foo', false], ['tsconfig.abs.json', '~/livre', false],
  ]) {
    writeFileSync(join(cwd, TESTE), "require('" + esp + "');\n");
    const importAliases = [{ prefix: '~/', target: 'src', source }];
    const { resultado, chamadas } = await executar({ baseRef, scriptsDir, workspaceRoot: cwd }, {
      'spec:ids': () => {
        const spec = DEFAULTS['spec:ids']();
        spec.quality.importAliases = importAliases;
        spec.unidades = [{ id: 'U1', arquivos: ['src/'] }];
        return spec;
      },
      'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [teste] }),
      'tdd:vermelho': o => ({ ...DEFAULTS['tdd:vermelho'](o), impressaoAntes: IMP_C, impressaoWorktree: IMP_C,
        execucoes: [{ ...execucao('T1', false, 'infra', 0), moduloAusente: esp }] }),
      'tdd:modulo-ausente': (o, _c, prompt) => {
        const args = ['--compacto', '--aliases', JSON.stringify(importAliases), baseRef, TESTE, teste.comando];
        assert.ok((prompt ?? o.prompt).includes("--aliases '" + args[2] + "'"));
        const saida = JSON.parse(execFileSync(process.execPath, [join(scriptsDir, 'modulo-ausente.mjs'), ...args], { cwd, env, encoding: 'utf8' }));
        return { impressaoAntes: IMP_C, impressaoDepois: IMP_C, medicoes: [{ id: 'T1', saida }] };
      },
    });
    const medida = resultado.tdd?.execucoes[0];
    assert.equal(medida?.moduloCriadoPelaEntrega, aceito, source + ' ' + esp);
    assert.equal(chamadas.some(c => c.label.startsWith('impl:')), aceito);
    if (aceito) assert.equal(medida.conferenciaDoModulo.modulos[0].resolvido, 'src/livre');
    else {
      assert.equal(resultado.motivo, 'evidencia-invalida');
      assert.match(medida.conferenciaDoModulo.recusa, /paths/);
    }
  }
}
