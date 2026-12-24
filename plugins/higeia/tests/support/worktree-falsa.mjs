// Repositório, remoto e worktree descartáveis, com git de verdade, para os testes do arquivador.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync,
  writeFileSync } from 'node:fs';
import { delimiter, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/arquivar-worktree.mjs', import.meta.url));
export const semShell = { skip: process.platform === 'win32' };

export function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'higeia-archive-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'repo'), remote = join(root, 'remote.git'), wt = join(root, 'trabalho');
  const old = '2020-01-01T00:00:00Z';
  const env = { ...process.env, GIT_AUTHOR_DATE: old, GIT_COMMITTER_DATE: old,
    HOME: root, GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: join(root, 'config') };
  // As pastas de aplicativo de quem roda a suíte não podem decidir o resultado.
  for (const nome of ['CODEX_HOME', 'CLAUDE_CONFIG_DIR']) delete env[nome];
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture',
    '-C', cwd, ...args], { env, encoding: 'utf8', stdio: 'pipe' }).trim();
  mkdirSync(repo);
  git(repo, 'init', '-b', 'main'); git(repo, 'init', '--bare', remote);
  writeFileSync(join(repo, '.gitignore'), 'reservado\n');
  git(repo, 'add', '.gitignore'); git(repo, 'commit', '-m', 'base');
  git(repo, 'remote', 'add', 'origin', remote); git(repo, 'push', 'origin', 'main');
  git(repo, 'worktree', 'add', '-b', 'topico', wt);
  function chamada(mode, args = [], alvo = wt, { cwd = repo, origem = repo } = {}) {
    const p = spawnSync(process.execPath, [script, mode, '--repo', origem, '--worktree', alvo,
      '--remoto', 'origin', '--base', 'main', ...args], { cwd, env, encoding: 'utf8' });
    const out = JSON.parse(p.stdout);
    assert.equal(p.status, out.resultado === 'preservar' ? 1 : 0);
    return out;
  }
  function exclusivo() {
    writeFileSync(join(wt, 'entrega'), 'conteudo recuperavel');
    git(wt, 'add', 'entrega'); git(wt, 'commit', '-m', 'entrega');
  }
  function envelhecer() {
    for (const key of ['HEAD', 'index', 'logs/HEAD', 'logs/refs/heads/topico']) {
      const file = git(wt, 'rev-parse', '--path-format=absolute', '--git-path', key);
      if (existsSync(file)) utimesSync(file, new Date(old), new Date(old));
    }
  }
  const prever = (...args) => chamada('prever', args);
  const aplicar = (p, ...args) => chamada('aplicar', ['--plano', p.id, '--inativa', ...args]);
  const preverRemocao = destino => chamada('prever-remocao', ['--destino-local', destino]);
  const remover = (p, destino) => chamada('remover', ['--plano', p.id, '--inativa', '--destino-local', destino]);

  const registrada = (alvo = wt) => git(repo, 'worktree', 'list', '--porcelain').split('\n').includes('worktree ' + alvo);
  // Conteúdo de cada arquivo da pasta, para provar que uma recusa não tocou em nada.
  const conteudo = (dir = wt) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(item => item.isFile())
    .map(item => join(item.parentPath, item.name)).sort().map(path => [relative(dir, path), readFileSync(path, 'latin1')]);

  // Um git à frente do verdadeiro muda o cenário na chamada escolhida, sem corrida e sem espera.
  // `quando` é um padrão de `case` do shell sobre os argumentos e `vez` conta só as chamadas que casam com ele.
  const gitReal = process.platform === 'win32' ? null : execFileSync('/bin/sh', ['-c', 'command -v git'], { env, encoding: 'utf8' }).trim();
  function interceptar(quando, { antes = ':', depois = ':', noLugar, vez = 1 }) {
    const bin = join(root, 'bin-interposto'), chamadas = join(root, 'chamadas-interpostas');
    rmSync(chamadas, { force: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'git'), `#!/bin/sh
case "$*" in ${quando})
  echo >> '${chamadas}'
  if [ $(wc -l < '${chamadas}') -eq ${vez} ]; then
    ${antes}
    ${noLugar ?? `'${gitReal}' "$@"`}
    estado=$?
    ${depois}
    exit $estado
  fi ;;
esac
exec '${gitReal}' "$@"
`, { mode: 0o700 });
    if (!env.PATH.startsWith(bin + delimiter)) env.PATH = bin + delimiter + env.PATH;
  }
  // Troca funções do Node dentro do processo do arquivador, para mudar um arquivo no meio de uma leitura.
  function interceptarNode(codigo) {
    const modulo = join(root, 'interposto.mjs');
    writeFileSync(modulo, `import fs from 'node:fs';\nimport childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';\n${codigo}\nsyncBuiltinESMExports();\n`);
    env.NODE_OPTIONS = '--import=' + pathToFileURL(modulo).href;
  }
  const semIntercepcao = () => { delete env.NODE_OPTIONS; env.PATH = env.PATH.replace(join(root, 'bin-interposto') + delimiter, ''); };

  return { repo, remote, wt, git, gitReal, exclusivo, envelhecer, chamada, prever, aplicar, preverRemocao, remover, env, root,
    registrada, conteudo, interceptar, interceptarNode, semIntercepcao };
}

// A recusa diz o motivo e deixa o checkout registrado, com os mesmos arquivos e o mesmo conteúdo.
export function recusa(f, executar, motivo, alvo = f.wt) {
  const antes = f.conteudo(alvo);
  const out = executar();
  assert.equal(out.resultado, 'preservar');
  assert.match(out.motivo, motivo);
  assert.deepEqual(f.conteudo(alvo), antes);
  assert.ok(f.registrada(alvo));
  return out;
}

// Leva o que está na worktree para a base, no repositório e no servidor.
export function integrar(f) {
  f.git(f.repo, 'merge', '--ff-only', 'topico');
  f.git(f.repo, 'push', 'origin', 'main');
}

// Grava um arquivo novo e devolve os argumentos que o selecionam.
export function selecao(f, conteudo = 'seleção\n', nome = 'entrega.txt') {
  writeFileSync(join(f.wt, nome), conteudo);
  return ['--selecionar', nome, '--branch-arquivo', 'arquivo/teste', '--destino-local', join(f.root, 'recuperacao')];
}
