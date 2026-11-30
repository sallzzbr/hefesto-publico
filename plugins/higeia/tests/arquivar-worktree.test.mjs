import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { residuos } from '../scripts/residuos.mjs';

const script = fileURLToPath(new URL('../scripts/arquivar-worktree.mjs', import.meta.url));
function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'higeia-archive-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'repo'), remote = join(root, 'remote.git'), wt = join(root, 'trabalho');
  const old = '2020-01-01T00:00:00Z';
  const env = { ...process.env, GIT_AUTHOR_DATE: old, GIT_COMMITTER_DATE: old,
    HOME: root, GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: join(root, 'config') };
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture',
    '-C', cwd, ...args], { env, encoding: 'utf8', stdio: 'pipe' }).trim();
  mkdirSync(repo);
  git(repo, 'init', '-b', 'main'); git(repo, 'init', '--bare', remote);
  writeFileSync(join(repo, '.gitignore'), 'privado\n');
  git(repo, 'add', '.gitignore'); git(repo, 'commit', '-m', 'base');
  git(repo, 'remote', 'add', 'origin', remote); git(repo, 'push', 'origin', 'main');
  git(repo, 'worktree', 'add', '-b', 'topico', wt);
  function chamada(mode, args = [], alvo = wt) {
    const p = spawnSync(process.execPath, [script, mode, '--repo', repo, '--worktree', alvo,
      '--remoto', 'origin', '--base', 'main', ...args], { cwd: repo, env, encoding: 'utf8' });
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
  return { repo, remote, wt, git, exclusivo, envelhecer, chamada, prever, aplicar, preverRemocao, remover, env, root };
}

test('merge confirmado na base remota permite retirar só o checkout', t => {
  const f = fixture(t);
  f.exclusivo(); f.git(f.repo, 'merge', '--no-ff', 'topico', '-m', 'merge');
  f.git(f.repo, 'push', 'origin', 'main');
  const p = f.prever(); assert.equal(p.acao, 'remover-integrada');
  assert.ok(existsSync(f.wt));
  assert.equal(f.chamada('aplicar', ['--plano', p.id]).resultado, 'preservar');
  assert.equal(f.aplicar(p).resultado, 'worktree removida');
  assert.equal(existsSync(f.wt), false);
  assert.equal(f.git(f.repo, 'rev-parse', 'topico'), p.head);
  assert.equal(f.git(f.repo, 'ls-remote', 'origin', 'refs/heads/topico'), '');
});

test('uma aprovação de arquivamento vale somente no repositório que emitiu o plano', t => {
  const a = fixture(t), b = fixture(t);
  b.git(b.repo, 'remote', 'set-url', 'origin', a.remote);
  const planoA = a.prever(), planoB = b.prever();
  assert.equal(planoA.acao, 'remover-integrada');
  assert.equal(planoB.acao, planoA.acao);
  assert.equal(planoA.head, planoB.head);
  assert.equal(planoA.branch, planoB.branch);
  assert.equal(planoA.remoto, planoB.remoto);
  assert.notEqual(planoA.id, planoB.id);
  const refsAntes = b.git(b.repo, 'ls-remote', '--refs', 'origin');
  const recusa = b.aplicar(planoA);
  assert.equal(recusa.resultado, 'preservar');
  assert.match(recusa.motivo, /plano atual/);
  assert.equal(a.aplicar(planoA).resultado, 'worktree removida');
  assert.equal(existsSync(a.wt), false);
  assert.equal(b.git(b.wt, 'rev-parse', 'HEAD'), planoB.head);
  assert.equal(readFileSync(join(b.wt, '.gitignore'), 'utf8'), 'privado\n');
  assert.equal(b.git(b.repo, 'ls-remote', '--refs', 'origin'), refsAntes);
});

test('atividade recente no checkout de commit antigo impede arquivamento sem merge', t => {
  const f = fixture(t); f.exclusivo();
  f.git(f.repo, 'merge', '--ff-only', 'topico'); // base local à frente do servidor
  assert.match(f.prever().motivo, /14 dias/);
  assert.ok(existsSync(f.wt));
});

test('branch abandonada é recuperável a partir do remoto depois da remoção', t => {
  const f = fixture(t); f.exclusivo(); f.envelhecer();
  const p = f.prever(); assert.equal(p.acao, 'enviar-conferir-remover');
  assert.equal(f.git(f.remote, 'branch', '--list', 'topico'), '');
  const out = f.aplicar(p); assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.equal(out.remotoOid, p.head);
  assert.equal(f.git(f.remote, 'show', 'topico:entrega'), 'conteudo recuperavel');
  assert.equal(existsSync(f.wt), false);
});

test('uma cópia remota exata permite arquivar sem repetir o push', t => {
  const f = fixture(t); f.exclusivo(); f.git(f.wt, 'push', 'origin', 'topico'); f.envelhecer();
  const p = f.prever(); assert.equal(p.acao, 'remover-com-copia');
  assert.equal(f.aplicar(p).resultado, 'worktree removida');
});

test('push recusado preserva os arquivos e a branch', { skip: process.platform === 'win32' }, t => {
  const f = fixture(t); f.exclusivo(); f.envelhecer();
  writeFileSync(join(f.remote, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  const out = f.aplicar(f.prever()); assert.match(out.motivo, /Push recusado/);
  assert.equal(readFileSync(join(f.wt, 'entrega'), 'utf8'), 'conteudo recuperavel');
});

test('push com sucesso e ref removida pelo servidor mantém checkout', { skip: process.platform === 'win32' }, t => {
  const f = fixture(t); f.exclusivo(); f.envelhecer();
  writeFileSync(join(f.remote, 'hooks', 'post-receive'), '#!/bin/sh\ngit update-ref -d refs/heads/topico\n', { mode: 0o700 });
  assert.match(f.aplicar(f.prever()).motivo, /diverge/);
  assert.ok(existsSync(f.wt));
  f.env.HIGEIA_FIXTURE_CHECKOUT = f.wt;
  writeFileSync(join(f.remote, 'hooks', 'post-receive'), '#!/bin/sh\nprintf "%s" novo > "$HIGEIA_FIXTURE_CHECKOUT/privado"\n');
  assert.match(f.aplicar(f.prever()).motivo, /ignoradas/);
  assert.equal(readFileSync(join(f.wt, 'privado'), 'utf8'), 'novo');
});

test('ponta de leitura pode diferir do destino de push e não comprova backup', t => {
  const f = fixture(t); f.exclusivo(); f.git(f.wt, 'push', 'origin', 'topico');
  const backup = join(f.root, 'outro.git'); f.git(f.repo, 'init', '--bare', backup);
  f.git(f.repo, 'remote', 'set-url', '--push', 'origin', backup); f.envelhecer();
  const p = f.prever(); assert.equal(p.acao, 'enviar-conferir-remover');
  assert.equal(f.aplicar(p).resultado, 'worktree removida');
  assert.equal(f.git(backup, 'rev-parse', 'topico'), p.head);
});

test('arquivos ignorados, novos, alterados e ocultos do índice impedem remoção', t => {
  const f = fixture(t); const p = f.prever();
  for (const nome of ['privado', 'novo']) {
    writeFileSync(join(f.wt, nome), 'local');
    assert.equal(f.aplicar(p).resultado, 'preservar');
    assert.equal(readFileSync(join(f.wt, nome), 'utf8'), 'local');
    rmSync(join(f.wt, nome));
  }
  writeFileSync(join(f.wt, '.gitignore'), 'mudou');
  assert.equal(f.aplicar(p).resultado, 'preservar');
  f.git(f.wt, 'update-index', '--assume-unchanged', '.gitignore');
  assert.equal(f.aplicar(p).resultado, 'preservar');
});

test('worktree principal, travada ou com operação pendente é protegida', t => {
  const f = fixture(t);
  assert.equal(f.chamada('prever', [], f.repo).resultado, 'preservar');
  f.git(f.repo, 'worktree', 'lock', f.wt); assert.equal(f.prever().resultado, 'preservar');
  f.git(f.repo, 'worktree', 'unlock', f.wt);
  writeFileSync(f.git(f.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'MERGE_HEAD'), 'pendente');
  assert.equal(f.prever().resultado, 'preservar');
});

test('mudança do plano ou de upstream interrompe antes de enviar', t => {
  const f = fixture(t); f.exclusivo(); f.envelhecer(); const p = f.prever();
  f.git(f.repo, 'remote', 'add', 'alternativo', f.remote);
  f.git(f.repo, 'config', 'branch.topico.remote', 'alternativo');
  f.git(f.repo, 'config', 'branch.topico.merge', 'refs/heads/topico');
  assert.match(f.aplicar(p).motivo, /Upstream/);
  f.git(f.repo, 'config', '--remove-section', 'branch.topico');
  f.git(f.repo, 'push', 'origin', 'topico');
  assert.match(f.aplicar(p).motivo, /plano atual/);
  assert.ok(existsSync(f.wt));
});

test('squash exige PR da mesma ponta e merge ainda presente na base', t => {
  const f = fixture(t); f.exclusivo();
  f.git(f.repo, 'merge', '--squash', 'topico'); f.git(f.repo, 'commit', '-m', 'squash');
  f.git(f.repo, 'push', 'origin', 'main');
  const baseOid = f.git(f.repo, 'rev-parse', 'main'), head = f.git(f.wt, 'rev-parse', 'HEAD');
  // Git fala com o repositório local pelo substituto de SSH e gh lê a resposta de teste.
  const bin = join(f.root, 'bin'); mkdirSync(bin);
  const ssh = join(bin, 'ssh'), gh = join(bin, 'gh'), resposta = join(f.root, 'pr.json');
  writeFileSync(ssh, '#!/bin/sh\nexec git-upload-pack "$HIGEIA_FIXTURE_BARE"\n', { mode: 0o700 });
  writeFileSync(gh, '#!/bin/sh\ncat "$HIGEIA_FIXTURE_PR"\n', { mode: 0o700 });
  Object.assign(f.env, { GIT_SSH_COMMAND: '"' + ssh + '"', GIT_SSH_VARIANT: 'ssh',
    HIGEIA_FIXTURE_BARE: f.remote, HIGEIA_FIXTURE_PR: resposta, PATH: bin + ':' + f.env.PATH });
  f.git(f.repo, 'remote', 'set-url', 'origin', 'ssh://git@github.com/fixture/projeto.git');
  const pr = { number: 12, merged: true, merged_at: '2020-01-01', merge_commit_sha: baseOid,
    head: { repo: { full_name: 'fixture/projeto' }, sha: head, ref: 'topico' },
    base: { repo: { full_name: 'fixture/projeto' }, ref: 'main' } };
  writeFileSync(resposta, JSON.stringify({ ...pr, head: { ...pr.head, sha: baseOid } }));
  assert.match(f.prever('--pr', '12').motivo, /sem merge comprovado/);
  writeFileSync(resposta, JSON.stringify({ ...pr, merge_commit_sha: head }));
  assert.match(f.prever('--pr', '12').motivo, /base remota atual/);
  writeFileSync(resposta, JSON.stringify(pr));
  const p = f.prever('--pr', '12'); assert.equal(p.acao, 'remover-integrada', p.motivo);
  assert.equal(f.aplicar(p, '--pr', '12').resultado, 'worktree removida');
  assert.equal(f.git(f.remote, 'branch', '--list', 'topico'), '');
});

test('base ausente localmente e histórico remoto divergente preservam o trabalho', t => {
  const f = fixture(t); f.exclusivo(); f.envelhecer();
  const main = f.git(f.repo, 'rev-parse', 'main');
  const outro = f.git(f.remote, 'commit-tree', main + '^{tree}', '-p', main, '-m', 'trabalho remoto');
  f.git(f.remote, 'update-ref', 'refs/heads/main', outro);
  assert.match(f.prever().motivo, /git fetch/);
  f.git(f.remote, 'update-ref', 'refs/heads/main', main);
  f.git(f.remote, 'update-ref', 'refs/heads/topico', outro);
  assert.match(f.aplicar(f.prever()).motivo, /Push recusado/);
  assert.equal(f.git(f.remote, 'rev-parse', 'topico'), outro);
  assert.ok(existsSync(f.wt));
});

test('arquiva somente a seleção e preserva índice e dados locais no destino de recuperação', t => {
  const f = fixture(t);
  const destino = join(f.root, 'recuperacao');
  writeFileSync(join(f.wt, 'texto.txt'), 'versão preparada\n');
  writeFileSync(join(f.wt, 'local.txt'), 'somente local');
  f.git(f.wt, 'add', 'texto.txt', 'local.txt');
  writeFileSync(join(f.wt, 'texto.txt'), 'versão selecionada\n');
  writeFileSync(join(f.wt, 'privado'), 'dado ignorado');
  writeFileSync(join(f.wt, '.env'), 'credencial fictícia');
  writeFileSync(join(f.wt, 'dados.sqlite'), 'banco fictício');
  const args = ['--selecionar', 'texto.txt', '--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  const p = f.prever(...args);
  assert.equal(p.acao, 'arquivar-selecao', p.motivo);
  assert.deepEqual(p.selecao.map(item => item.caminho), ['texto.txt']);
  assert.equal(existsSync(destino), false);
  assert.equal(f.git(f.remote, 'branch', '--list', 'arquivo/teste'), '');
  const out = f.aplicar(p, ...args);
  assert.equal(out.resultado, 'seleção arquivada', out.motivo);
  assert.equal(f.git(f.remote, 'rev-parse', 'arquivo/teste'), out.recuperacao.commit);
  assert.ok(existsSync(f.wt));
  assert.match(f.git(f.repo, 'worktree', 'list', '--porcelain'), /branch refs\/heads\/topico/);
  assert.equal(readFileSync(join(out.recuperacao.dados, 'privado'), 'utf8'), 'dado ignorado');
  const remocao = f.preverRemocao(destino);
  assert.equal(remocao.acao, 'remover-worktree-arquivada', remocao.motivo);
  assert.notEqual(remocao.id, p.id);
  assert.ok(existsSync(f.wt));
  assert.equal(f.remover(p, destino).resultado, 'preservar');
  assert.equal(f.chamada('remover', ['--plano', remocao.id, '--destino-local', destino]).resultado, 'preservar');
  assert.ok(existsSync(f.wt));
  const removida = f.remover(remocao, destino);
  assert.equal(removida.resultado, 'worktree removida', removida.motivo);
  assert.equal(existsSync(f.wt), false);
  assert.equal(f.git(f.remote, 'diff-tree', '--no-commit-id', '--name-only', '-r', out.recuperacao.commit), 'texto.txt');
  const clone = join(f.root, 'clone');
  f.git(f.root, 'clone', '-b', 'arquivo/teste', f.remote, clone);
  assert.equal(readFileSync(join(clone, 'texto.txt'), 'utf8'), 'versão selecionada\n');
  assert.equal(existsSync(join(clone, 'local.txt')), false);
  const recuperada = out.recuperacao.dados;
  assert.equal(existsSync(join(recuperada, '.git')), false);
  assert.doesNotMatch(f.git(f.repo, 'worktree', 'list', '--porcelain'), /branch refs\/heads\/topico/);
  f.git(f.repo, 'switch', 'topico');
  f.git(f.repo, 'switch', 'main');
  const restaurada = join(f.root, 'restaurada');
  f.git(f.repo, 'worktree', 'add', '--no-checkout', restaurada, 'topico');
  cpSync(recuperada, restaurada, { recursive: true });
  cpSync(out.recuperacao.indice, f.git(restaurada, 'rev-parse', '--path-format=absolute', '--git-path', 'index'));
  assert.equal(f.git(restaurada, 'show', ':texto.txt'), 'versão preparada');
  assert.equal(f.git(f.repo, 'show', out.recuperacao.refIndice + ':texto.txt'), 'versão preparada');
  const inventario = residuos(f.root);
  assert.ok(inventario.artefatos.some(item => item.caminho === destino && item.origem === 'recuperação Higeia'));
  assert.deepEqual(p.foraDaSelecao.map(item => item.caminho).sort(), ['.env', 'dados.sqlite', 'local.txt', 'privado']);
  for (const [nome, conteudo] of Object.entries({
    'local.txt': 'somente local', privado: 'dado ignorado', '.env': 'credencial fictícia',
    'dados.sqlite': 'banco fictício',
  })) {
    assert.equal(readFileSync(join(recuperada, nome), 'utf8'), conteudo);
    assert.equal(existsSync(join(clone, nome)), false);
  }
});

test('seleção recusa ignorados, credenciais, bancos, diretórios e destinos existentes', t => {
  const f = fixture(t);
  const destino = join(f.root, 'recuperacao');
  const args = ['--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  mkdirSync(join(f.wt, 'pasta'));
  for (const nome of ['privado', '.env', 'dados.sqlite', 'pasta/item', 'entrega.txt']) {
    writeFileSync(join(f.wt, nome), 'local');
  }
  for (const nome of ['privado', '.env', 'dados.sqlite', 'pasta', '../outro']) {
    assert.match(f.prever(...args, '--selecionar', nome).motivo, /Seleção/);
  }
  mkdirSync(destino);
  assert.match(f.prever(...args, '--selecionar', 'entrega.txt').motivo, /Destino local/);
  assert.equal(f.git(f.remote, 'branch', '--list', 'arquivo/teste'), '');
});

test('mudança nos bytes selecionados invalida o plano antes de publicar', t => {
  const f = fixture(t);
  const arquivo = join(f.wt, 'entrega.txt');
  writeFileSync(arquivo, 'antes');
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste',
    '--destino-local', join(f.root, 'recuperacao')];
  const p = f.prever(...args);
  assert.ok(p.id, p.motivo);
  writeFileSync(arquivo, 'depoi');
  assert.match(f.aplicar(p, ...args).motivo, /plano atual/);
  assert.equal(f.git(f.remote, 'branch', '--list', 'arquivo/teste'), '');
  assert.equal(readFileSync(arquivo, 'utf8'), 'depoi');
});

test('push recusado e seleção alterada durante o push preservam a worktree', { skip: process.platform === 'win32' }, t => {
  const f = fixture(t);
  const destino = join(f.root, 'recuperacao');
  const arquivo = join(f.wt, 'entrega.txt');
  writeFileSync(arquivo, 'antes');
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  const p = f.prever(...args);
  assert.ok(p.id, p.motivo);
  const hook = join(f.remote, 'hooks', 'pre-receive');
  writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  assert.match(f.aplicar(p, ...args).motivo, /Push recusado/);
  assert.equal(readFileSync(arquivo, 'utf8'), 'antes');
  assert.equal(existsSync(destino), false);
  rmSync(hook);
  f.env.HIGEIA_FIXTURE_ARQUIVO = arquivo;
  writeFileSync(join(f.remote, 'hooks', 'post-receive'),
    '#!/bin/sh\nprintf %s mudou > "$HIGEIA_FIXTURE_ARQUIVO"\n', { mode: 0o700 });
  assert.match(f.aplicar(p, ...args).motivo, /mudou/);
  assert.equal(readFileSync(arquivo, 'utf8'), 'mudou');
  assert.equal(existsSync(destino), false);
  assert.equal(f.git(f.remote, 'show', 'arquivo/teste:entrega.txt'), 'antes');
});

test('recusa reutilizar uma branch de arquivo com outro commit', t => {
  const f = fixture(t);
  writeFileSync(join(f.wt, 'entrega.txt'), 'nova');
  f.git(f.repo, 'push', 'origin', 'main:refs/heads/arquivo/teste');
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste',
    '--destino-local', join(f.root, 'recuperacao')];
  const p = f.prever(...args);
  assert.ok(p.id, p.motivo);
  assert.match(f.aplicar(p, ...args).motivo, /outro commit/);
  assert.equal(f.git(f.remote, 'rev-parse', 'arquivo/teste'), f.git(f.repo, 'rev-parse', 'main'));
  assert.ok(existsSync(f.wt));
});

test('recupera exclusões selecionadas, caminhos com espaços e arquivos executáveis', { skip: process.platform === 'win32' }, t => {
  const f = fixture(t);
  f.exclusivo();
  f.git(f.repo, 'merge', '--ff-only', 'topico');
  f.git(f.repo, 'push', 'origin', 'main');
  rmSync(join(f.wt, 'entrega'));
  mkdirSync(join(f.wt, 'scripts'));
  writeFileSync(join(f.wt, 'scripts', 'a b'), 'echo teste\n', { mode: 0o755 });
  const args = ['--selecionar', 'scripts/a b', '--selecionar', 'entrega', '--branch-arquivo', 'arquivo/teste',
    '--destino-local', join(f.root, 'recuperacao')];
  const p = f.prever(...args);
  const out = f.aplicar(p, ...args);
  assert.equal(out.resultado, 'seleção arquivada', out.motivo);
  assert.equal(f.git(f.remote, 'ls-tree', 'arquivo/teste', 'entrega'), '');
  assert.match(f.git(f.remote, 'ls-tree', 'arquivo/teste', 'scripts/a b'), /^100755 blob /);
  assert.equal(f.git(f.remote, 'show', 'arquivo/teste:scripts/a b'), 'echo teste');
});

test('retoma com a cópia remota exata se o destino local ficou indisponível', { skip: process.platform === 'win32' }, t => {
  const f = fixture(t);
  const destino = join(f.root, 'recuperacao');
  writeFileSync(join(f.wt, 'entrega.txt'), 'conteúdo');
  f.env.HIGEIA_FIXTURE_DESTINO = destino;
  const hook = join(f.remote, 'hooks', 'post-receive');
  writeFileSync(hook, '#!/bin/sh\nmkdir "$HIGEIA_FIXTURE_DESTINO"\n', { mode: 0o700 });
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  const falha = f.aplicar(f.prever(...args), ...args);
  assert.match(falha.motivo, /Destino local/);
  assert.ok(existsSync(f.wt));
  const salvo = f.git(f.remote, 'rev-parse', 'arquivo/teste');
  assert.equal(falha.recuperacao.commit, salvo);
  rmSync(destino, { recursive: true });
  // Uma retomada válida não deve fazer outro push.
  writeFileSync(join(f.remote, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  const p = f.prever(...args);
  assert.equal(p.remotoOid, salvo);
  const out = f.aplicar(p, ...args);
  assert.equal(out.resultado, 'seleção arquivada', out.motivo);
  assert.equal(out.recuperacao.commit, salvo);
});

test('seleção com eol=crlf usa o mesmo blob que git add e aceita o rastreado ignorado', t => {
  const f = fixture(t);
  writeFileSync(join(f.wt, '.gitattributes'), '*.txt text eol=crlf\n');
  writeFileSync(join(f.wt, '.gitignore'), '*.txt\n');
  writeFileSync(join(f.wt, 'texto.txt'), 'linha inicial\r\n');
  f.git(f.wt, 'add', '.gitattributes', '.gitignore');
  f.git(f.wt, 'add', '-f', 'texto.txt');
  f.git(f.wt, 'commit', '-m', 'configura texto');
  f.git(f.repo, 'merge', '--ff-only', 'topico');
  f.git(f.repo, 'push', 'origin', 'main');
  writeFileSync(join(f.wt, 'texto.txt'), 'linha inicial\r\nlinha nova\r\n');
  f.git(f.wt, 'add', 'texto.txt');
  const esperado = f.git(f.wt, 'rev-parse', ':texto.txt');
  const args = ['--selecionar', 'texto.txt', '--branch-arquivo', 'arquivo/teste',
    '--destino-local', join(f.root, 'recuperacao')];
  const p = f.prever(...args);
  assert.equal(p.selecao?.[0].oid, esperado, p.motivo);
  assert.equal(f.aplicar(p, ...args).resultado, 'seleção arquivada');
  assert.equal(f.git(f.remote, 'rev-parse', 'arquivo/teste:texto.txt'), esperado);
});

test('recusa filtro externo na seleção sem invocá-lo', t => {
  const f = fixture(t);
  const marcador = join(f.root, 'filtro-executado');
  f.git(f.repo, 'config', 'filter.lfs.clean', 'touch "' + marcador + '"');
  writeFileSync(join(f.wt, '.gitattributes'), '*.bin filter=lfs\n');
  writeFileSync(join(f.wt, 'arquivo.bin'), 'local');
  const p = f.prever('--selecionar', 'arquivo.bin', '--branch-arquivo', 'arquivo/teste',
    '--destino-local', join(f.root, 'recuperacao'));
  assert.match(p.motivo, /filtro externo/);
  assert.equal(existsSync(marcador), false);
});

test('mantém modo rastreado com core.fileMode=false e mostra commits exclusivos', { skip: process.platform === 'win32' }, t => {
  const f = fixture(t);
  f.exclusivo();
  const head = f.git(f.wt, 'rev-parse', 'HEAD');
  f.git(f.repo, 'config', 'core.fileMode', 'false');
  chmodSync(join(f.wt, 'entrega'), 0o755);
  writeFileSync(join(f.wt, 'entrega'), 'nova versão');
  f.envelhecer();
  const args = ['--selecionar', 'entrega', '--branch-arquivo', 'arquivo/teste',
    '--destino-local', join(f.root, 'recuperacao')];
  const p = f.prever(...args);
  assert.equal(p.selecao?.[0].modo, '100644', p.motivo);
  assert.deepEqual(p.commitsNaoConfirmadosNoDestino, [{ oid: head, assunto: 'entrega' }]);
  assert.equal(f.aplicar(p, ...args).resultado, 'seleção arquivada');
  assert.match(f.git(f.remote, 'ls-tree', 'arquivo/teste', 'entrega'), /^100644 blob /);
});

test('guarda e permite restaurar o índice dividido', t => {
  const f = fixture(t);
  const destino = join(f.root, 'recuperacao');
  writeFileSync(join(f.wt, 'arquivo.txt'), 'preparado');
  f.git(f.wt, 'add', 'arquivo.txt');
  f.git(f.wt, 'update-index', '--split-index');
  writeFileSync(join(f.wt, 'arquivo.txt'), 'checkout');
  const args = ['--selecionar', 'arquivo.txt', '--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  const out = f.aplicar(f.prever(...args), ...args);
  assert.equal(out.resultado, 'seleção arquivada', out.motivo);
  assert.ok(existsSync(out.recuperacao.indiceCompartilhado));
  const removida = f.remover(f.preverRemocao(destino), destino);
  assert.equal(removida.resultado, 'worktree removida', removida.motivo);
  const restaurada = join(f.root, 'restaurada');
  f.git(f.repo, 'worktree', 'add', '--no-checkout', restaurada, 'topico');
  const gitDir = f.git(restaurada, 'rev-parse', '--absolute-git-dir');
  cpSync(out.recuperacao.dados, restaurada, { recursive: true });
  cpSync(out.recuperacao.indice, join(gitDir, 'index'));
  cpSync(out.recuperacao.indiceCompartilhado, join(gitDir, basename(out.recuperacao.indiceCompartilhado)));
  assert.equal(f.git(restaurada, 'show', ':arquivo.txt'), 'preparado');
  assert.equal(readFileSync(join(restaurada, 'arquivo.txt'), 'utf8'), 'checkout');
});

test('push e consulta usam o mesmo destino quando há regras pushInsteadOf encadeadas', t => {
  const f = fixture(t);
  const backup = join(f.root, 'backup.git');
  const outro = join(f.root, 'outro.git');
  f.git(f.repo, 'init', '--bare', backup);
  f.git(f.repo, 'init', '--bare', outro);
  f.git(f.repo, 'config', 'url.' + backup + '.pushInsteadOf', f.remote);
  f.git(f.repo, 'config', 'url.' + outro + '.pushInsteadOf', backup);
  assert.equal(f.git(f.repo, 'remote', 'get-url', '--push', 'origin'), backup);
  writeFileSync(join(f.wt, 'entrega.txt'), 'cópia');
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste',
    '--destino-local', join(f.root, 'recuperacao')];
  const p = f.prever(...args);
  assert.equal(p.destinoEnvio, backup, p.motivo);
  const out = f.aplicar(p, ...args);
  assert.equal(out.resultado, 'seleção arquivada', out.motivo);
  assert.equal(f.git(backup, 'rev-parse', 'arquivo/teste'), out.recuperacao.commit);
  assert.equal(f.git(outro, 'branch', '--list'), '');
});

test('remoção recusa mudanças no checkout ou na cópia após a prévia', t => {
  const f = fixture(t);
  const destino = join(f.root, 'recuperacao');
  const original = join(f.wt, 'privado');
  writeFileSync(join(f.wt, 'entrega.txt'), 'seleção');
  writeFileSync(original, 'antes');
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  assert.equal(f.preverRemocao(destino).resultado, 'preservar');
  const arquivo = f.aplicar(f.prever(...args), ...args);
  assert.equal(arquivo.resultado, 'seleção arquivada', arquivo.motivo);
  const remocao = f.preverRemocao(destino);
  assert.ok(remocao.id, remocao.motivo);
  const copia = join(arquivo.recuperacao.dados, 'privado');
  writeFileSync(original, 'outro');
  assert.match(f.remover(remocao, destino).motivo, /checkout mudou/);
  assert.equal(readFileSync(copia, 'utf8'), 'antes');
  writeFileSync(original, 'antes');
  writeFileSync(copia, 'outro');
  assert.match(f.remover(remocao, destino).motivo, /cópia local mudou/);
  assert.equal(readFileSync(original, 'utf8'), 'antes');
  writeFileSync(copia, 'antes');
  f.git(f.wt, 'add', 'entrega.txt');
  assert.match(f.remover(remocao, destino).motivo, /checkout mudou/);
  f.git(f.wt, 'reset', '--', 'entrega.txt');
  f.git(f.remote, 'update-ref', '-d', 'refs/heads/arquivo/teste');
  assert.match(f.remover(remocao, destino).motivo, /commit remoto/);
  assert.ok(existsSync(f.wt));
});

test('git status atualiza o cache do índice sem invalidar a remoção', t => {
  const f = fixture(t);
  const destino = join(f.root, 'recuperacao');
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  const indice = f.git(f.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'index');
  utimesSync(join(f.wt, '.gitignore'), new Date('2022-01-01'), new Date('2022-01-01'));
  writeFileSync(join(f.wt, 'entrega.txt'), 'seleção');
  const arquivo = f.aplicar(f.prever(...args), ...args);
  assert.equal(arquivo.resultado, 'seleção arquivada', arquivo.motivo);
  const p = f.preverRemocao(destino);
  assert.ok(p.id, p.motivo);
  const antes = readFileSync(indice);
  f.env.GIT_OPTIONAL_LOCKS = '1';
  f.git(f.wt, 'status');
  assert.notDeepEqual(readFileSync(indice), antes, 'a fixture precisa provocar a atualização do cache');
  assert.equal(f.preverRemocao(destino).id, p.id);
  const out = f.remover(p, destino);
  assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.ok(existsSync(arquivo.recuperacao.indice));
});

test('remoção confere pai e árvore remotos mesmo quando a seleção no manifesto é alterada', t => {
  const f = fixture(t);
  const destino = join(f.root, 'recuperacao');
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  writeFileSync(join(f.wt, 'entrega.txt'), 'seleção');
  const arquivo = f.aplicar(f.prever(...args), ...args);
  assert.equal(arquivo.resultado, 'seleção arquivada', arquivo.motivo);
  const manifesto = join(destino, 'higeia-recuperacao.json');
  const recibo = JSON.parse(readFileSync(manifesto, 'utf8'));
  const outro = f.git(f.repo, 'commit-tree', recibo.head + '^{tree}', '-p', recibo.head, '-m', 'outra árvore');
  f.git(f.repo, 'push', 'origin', outro + ':refs/heads/outra');
  writeFileSync(manifesto, JSON.stringify({ ...recibo, commit: outro, branchRemota: 'refs/heads/outra' }));
  assert.match(f.preverRemocao(destino).motivo, /diverge dos caminhos selecionados/);
  const semPai = f.git(f.repo, 'commit-tree', recibo.commit + '^{tree}', '-m', 'mesma árvore sem o pai');
  f.git(f.repo, 'push', 'origin', semPai + ':refs/heads/sem-pai');
  writeFileSync(manifesto, JSON.stringify({ ...recibo, commit: semPai, branchRemota: 'refs/heads/sem-pai' }));
  assert.match(f.preverRemocao(destino).motivo, /único pai/);

  const checkoutAlternativo = join(f.root, 'alternativo');
  f.git(f.repo, 'worktree', 'add', '--detach', checkoutAlternativo, recibo.head);
  writeFileSync(join(checkoutAlternativo, 'entrega.txt'), 'outro conteúdo');
  f.git(checkoutAlternativo, 'add', 'entrega.txt');
  f.git(checkoutAlternativo, 'commit', '-m', 'exportação de outro conteúdo');
  const divergente = f.git(checkoutAlternativo, 'rev-parse', 'HEAD');
  const oid = f.git(checkoutAlternativo, 'rev-parse', 'HEAD:entrega.txt');
  f.git(f.repo, 'push', 'origin', divergente + ':refs/heads/divergente');
  writeFileSync(manifesto, JSON.stringify({ ...recibo, commit: divergente,
    branchRemota: 'refs/heads/divergente', selecao: [{ ...recibo.selecao[0], oid }] }));
  assert.match(f.preverRemocao(destino).motivo, /seleção arquivada diverge do checkout/);
  assert.ok(existsSync(f.wt));
  assert.equal(readFileSync(join(arquivo.recuperacao.dados, 'entrega.txt'), 'utf8'), 'seleção');
});
