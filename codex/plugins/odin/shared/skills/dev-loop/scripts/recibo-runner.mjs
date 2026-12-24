// O filtro do Vitest e a configuração do Mocha ou pytest podem selecionar outros arquivos.
// O recibo do runner identifica a origem dos casos que produziram o resultado.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const [formato, arquivo, runner, argumentos] = process.argv.slice(2);
let temporario;
try {
  temporario = mkdtempSync(join(tmpdir(), 'odin-recibo-'));
  const saida = join(temporario, 'resultado.json');
  const referencia = process.platform === 'win32' ? '"%ODIN_RECIBO%"' : '"$ODIN_RECIBO"';
  const destino = formato === 'mocha' ? '--reporter-option output=' : '--outputFile=';
  let reporter = `--reporter=json ${destino}${referencia}`;
  const env = { ...process.env, ODIN_RECIBO: saida };
  if (formato === 'pytest') {
    const plugin = 'odin_pytest_recibo';
    copyFileSync(new URL(plugin + '.py', import.meta.url), join(temporario, plugin + '.py'));
    env.PYTHONPATH = [temporario, env.PYTHONPATH].filter(Boolean).join(delimiter);
    reporter = '-p ' + plugin;
  }
  const comando = `${runner} ${reporter} ${argumentos}`;
  const proc = spawnSync(comando, { shell: true, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env });
  if (proc.stderr) process.stderr.write(proc.stderr);
  if (proc.status !== 0 && proc.stdout) process.stderr.write(proc.stdout);
  if (proc.error || proc.signal) throw new Error(proc.error?.message ?? proc.signal);
  const json = readFileSync(saida, 'utf8');
  const recibo = JSON.parse(json);
  let arquivos, executados, falhas, erroDeCarga;
  if (formato === 'mocha') {
    const encerrados = recibo.tests;
    // Falhas de hooks aparecem em failures mesmo quando nenhum teste chegou ao fim.
    if (recibo.failures.some(f => !encerrados.some(t => t.file === f.file && t.fullTitle === f.fullTitle))) throw new Error('O Mocha relatou uma falha fora dos casos executados.');
    arquivos = encerrados.map(t => t.file);
    executados = recibo.passes.length + recibo.failures.length;
    falhas = recibo.failures.length;
  } else if (formato === 'vitest') {
    arquivos = recibo.testResults.map(s => s.name);
    const casos = recibo.testResults.flatMap(s => s.assertionResults);
    executados = casos.filter(c => ['passed', 'failed'].includes(c.status)).length;
    falhas = casos.filter(c => c.status === 'failed').length;
    if (recibo.testResults.length === 1 && casos.length === 0) {
      const suite = recibo.testResults[0];
      if (suite.status === 'failed' && typeof suite.message === 'string') erroDeCarga = suite.message.trim();
    }
  } else if (formato === 'pytest') {
    ({ arquivos, executados, falhas } = recibo);
    if (recibo.erros.length) {
      if (executados) throw new Error('pytest: falha de preparação ou encerramento ao lado de casos executados.');
      erroDeCarga = recibo.erros.join('\n');
    }
    // Pytest usa 1 para falhas de teste. Interrupção, erro interno ou de uso nunca provam morte. Com
    // `arquivo::caso` ele sai 4 (caso não achado) quando o arquivo não carrega: só o erro de carga separa os dois.
    if (!(erroDeCarga ? [1, 2, 4] : [0, 1]).includes(proc.status)) throw new Error('pytest encerrou sem concluir a medição.');
  } else throw new Error('Reporter de arquivo desconhecido.');
  if (!arquivos.length || arquivos.some(p => resolve(p) !== resolve(arquivo))) throw new Error(`${formato} precisa executar somente ${arquivo}. Seleção observada: ${JSON.stringify(arquivos)}`);
  if (erroDeCarga && proc.status !== 0) {
    console.error(erroDeCarga);
    process.exitCode = 85; // arquivo atribuído, falhou ao carregar antes dos casos
  } else {
    if (executados && !falhas && proc.status !== 0) {
      const desligar = { pytest: '--no-cov', vitest: '--coverage.enabled=false' }[formato];
      throw new Error(`${formato}: todos os casos de ${arquivo} passaram e o runner saiu ${proc.status}: um limite global, em geral a cobertura mínima do projeto, reprovou a execução de um arquivo só.${desligar ? ` Desligue a cobertura no comando com ${desligar}.` : ''}`);
    }
    if (!executados || (proc.status !== 0) !== (falhas > 0)) throw new Error(`${formato}: contagem de casos ou código de saída incompatível com o recibo de ${arquivo}.`);
    if (formato !== 'pytest') process.stdout.write(json);
    else {
      if (proc.status === 0) process.stdout.write(proc.stdout);
      console.log(JSON.stringify({ casos: recibo.casos }));
    }
    process.exitCode = falhas ? 1 : 0; // Mocha usa a quantidade de falhas como status
  }
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 86; // falha de medição, nunca prova de morte do mutante
} finally {
  if (temporario) {
    try { rmSync(temporario, { recursive: true, force: true }); }
    catch (erro) { console.error(erro.message); process.exitCode = 86; }
  }
}
