import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executarProcesso, planoPython, verificarAlvo, conferirPytest, prepararMutacao } from '../../../scripts/manutencao.mjs';

test('manutenção preserva saída e código real de erro do subprocesso', () => {
  assert.equal(executarProcesso(process.execPath, ['-e', 'process.exit(7)']), 7);
});
test('manutenção não converte executável ausente em sucesso', () => {
  assert.equal(executarProcesso(join(tmpdir(), 'hefesto-python-inexistente'), []), 1);
});
test('manutenção executa sem shell e preserva argumentos com espaços', () => {
  assert.equal(executarProcesso(process.execPath, ['-e', 'if(process.argv[1] !== "a b;$HOME") process.exit(9)', 'a b;$HOME']), 0);
});
test('pytest preserva flags, ambiente e interpretador explícito em Windows', () => {
  const p = planoPython('pytest', 'hermes', { PYTHON: 'C:\\Python com espaço\\python.exe', EXISTENTE: 'sim' }, 'win32');
  assert.equal(p.command, 'C:\\Python com espaço\\python.exe');
  assert.deepEqual(p.args, ['-m','pytest','-p','no:cacheprovider','-q','plugins/hermes/tests']);
  assert.equal(p.env.EXISTENTE, 'sim');
  assert.equal(p.env.PYTHONDONTWRITEBYTECODE, '1');
  assert.equal(p.env.PYTEST_DISABLE_PLUGIN_AUTOLOAD, '1');
  assert.equal(planoPython('pytest','mimyr',{},'win32').command, 'python');
  assert.equal(planoPython('pytest','mimyr',{},'darwin').command, 'python3');
});
test('cobertura mantém piso 90 e argumentos inválidos são recusados', () => {
  const p = planoPython('cobertura', 'hestia', {});
  assert.deepEqual(p.args, ['-m','pytest','-p','no:cacheprovider','-p','pytest_cov','-q','--cov=plugins/hestia/scripts','--cov-report=term-missing','--cov-fail-under=90','plugins/hestia/tests']);
  assert.throws(() => planoPython('cobertura','hermes',{}));
  assert.throws(() => planoPython('pytest','../outro',{}));
});
test('premutation exige arquivo alvo, recusando ausência e diretório', () => {
  const root = mkdtempSync(join(tmpdir(), 'hefesto-premutation-'));
  try {
    assert.throws(() => verificarAlvo(root), /alvo/);
    const target = join(root, 'plugins/hefesto/skills/validar-plugin/scripts/validar.mjs');
    mkdirSync(target, { recursive: true });
    assert.throws(() => verificarAlvo(root), /alvo/);
    rmSync(target, { recursive: true });
    writeFileSync(target, 'conteúdo');
    assert.doesNotThrow(() => verificarAlvo(root));
    assert.throws(() => prepararMutacao(root), /regua-decisao/);
    mkdirSync(join(root, 'plugins/hermes/skills/regua-decisao/scripts'), { recursive: true });
    writeFileSync(join(root, 'plugins/hermes/skills/regua-decisao/scripts/regua-decisao.mjs'), 'conteúdo');
    assert.doesNotThrow(() => prepararMutacao(root));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('piso de pytest mede a última execução e exige testes suficientes', () => {
  assert.equal(conferirPytest('134 passed in 1.45s\n', 134), 134);
  for (const saida of ['133 passed in 0.1s', '134 passed in 1s\n1 passed in 1s','134 passed in 1s\ninterrompido','', '134 skipped in 1s']) {
    assert.throws(() => conferirPytest(saida, 134));
  }
});
test('skip de plataforma fica limitado a um caso autorizado no macOS', () => {
  const resultado = '128 passed, 1 skipped, 2 warnings in 2.31s';
  assert.throws(() => conferirPytest(resultado, 129, 0, 'darwin'));
  assert.throws(() => conferirPytest(resultado, 129, 1, 'linux'));
  assert.throws(() => conferirPytest('128 passed, 2 skipped in 2.31s', 129, 1, 'darwin'));
  assert.throws(() => conferirPytest('128 passed in 2.31s', 129, 1, 'darwin'));
  const motivo = 'SKIPPED [1] tests/test_fixture.py:123: o macOS recusa nome de arquivo fora do UTF-8 (EILSEQ)';
  assert.throws(() => conferirPytest(resultado, 129, 1, 'darwin'));
  assert.throws(() => conferirPytest('SKIPPED [1] teste.py:1: outro caso\n'+resultado, 129, 1, 'darwin'));
  assert.equal(conferirPytest(motivo+'\n'+resultado, 129, 1, 'darwin'), 128);
});
