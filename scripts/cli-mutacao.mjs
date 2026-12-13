// Pré-carga exclusiva dos comandos do Stryker. A suíte normal usa processos reais.
// Cada arquivo de teste roda em seu próprio processo Node, com um mutante por vez.
// Reuse a compilação, nunca o contexto (argv, saídas, contadores e moeda são locais).
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { format } from 'node:util';
import { Script } from 'node:vm';

const scripts = new Map();
function compilar(arquivo) {
  // Os dois alvos são CLIs síncronas. Só adapte imports nomeados de fs/path.
  // Formatos novos devem falhar na compilação até terem suporte explícito.
  const fonte = fs.readFileSync(arquivo, 'utf8')
    .replace(/^#![^\n]*/, '')
    .replace(/^import\s+(\{[\w,\s]+\})\s+from\s+['"]node:(fs|path)['"];?/gm,
      'const $1 = modulos.$2;');
  return new Script('"use strict";\n' + fonte, { filename: arquivo });
}

globalThis.executarCliMutacao = (node, [arquivo, ...args], opcoes) => {
  if (opcoes.encoding !== 'utf8' || !['node', process.execPath].includes(node)) {
    throw new Error('Invocação de CLI não suportada no teste de mutação');
  }
  if (!scripts.has(arquivo)) scripts.set(arquivo, compilar(arquivo));
  const fim = Symbol('exit');
  const resultado = { stdout: '', stderr: '' };
  const saida = canal => trecho => { resultado[canal] += trecho; return true; };
  const proc = {
    argv: [process.execPath, arquivo, ...args], cwd: process.cwd,
    env: { ...process.env }, // inclui o ID ativo que o Stryker injeta
    stdout: { write: saida('stdout') }, stderr: { write: saida('stderr') },
    exitCode: 0,
    exit(codigo = proc.exitCode) { proc.exitCode = codigo; throw fim; },
  };
  try {
    scripts.get(arquivo).runInNewContext({
      modulos: { fs, path }, process: proc,
      console: {
        log: (...xs) => proc.stdout.write(format(...xs) + '\n'),
        error: (...xs) => proc.stderr.write(format(...xs) + '\n'),
      },
    });
  } catch (err) {
    // Uma exceção não tratada também sai com código 1 na CLI. Deixe o próprio
    // Node produzir o diagnóstico, inclusive a linha-fonte que os testes leem.
    if (err !== fim) return spawnSync(node, [arquivo, ...args], opcoes);
  }
  return { ...resultado, status: proc.exitCode };
};
