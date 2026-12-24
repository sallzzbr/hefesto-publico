// Um caso por recusa que protege a worktree sem seleção. Cada um cobra o motivo e a pasta intacta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { fixture, integrar, recusa, selecao, semShell } from './support/worktree-falsa.mjs';


test('worktree onde a sessão está aberta é recusada na prévia e na aplicação', t => {
  const f = fixture(t);
  const dentro = join(f.wt, 'sub'); mkdirSync(dentro);
  const p = f.prever(); assert.equal(p.acao, 'remover-integrada', p.motivo);
  for (const cwd of [f.wt, dentro]) {
    recusa(f, () => f.chamada('prever', [], f.wt, { cwd }), /em uso por esta execução/);
    recusa(f, () => f.chamada('aplicar', ['--plano', p.id, '--inativa'], f.wt, { cwd }), /em uso por esta execução/);
  }
  recusa(f, () => f.chamada('prever', [], f.wt, { origem: f.wt }), /em uso por esta execução/);
});

test('worktree registrada em um caminho que virou link é recusada', semShell, t => {
  const f = fixture(t);
  const pai = join(f.root, 'pai'), alvo = join(pai, 'wt');
  f.git(f.repo, 'worktree', 'add', '-b', 'movida', alvo);
  assert.equal(f.chamada('prever', [], alvo).acao, 'remover-integrada');
  renameSync(pai, join(f.root, 'outro-lugar'));
  symlinkSync(join(f.root, 'outro-lugar'), pai);
  recusa(f, () => f.chamada('prever', [], alvo), /Caminho redirecionado/, alvo);
});

test('worktree criada pelo aplicativo é recusada por pasta, por configuração e por marcador', t => {
  const f = fixture(t);
  const criar = (branch, ...partes) => {
    const alvo = join(f.root, ...partes);
    f.git(f.repo, 'worktree', 'add', '-b', branch, alvo);
    return alvo;
  };
  for (const [branch, pasta] of [['claude', '.claude'], ['codex', '.codex']]) {
    const alvo = criar(branch, 'projeto', pasta, 'worktrees', 'sessao');
    recusa(f, () => f.chamada('prever', [], alvo), /gerenciada pelo aplicativo/, alvo);
  }
  for (const [branch, variavel] of [['perfil-codex', 'CODEX_HOME'], ['perfil-claude', 'CLAUDE_CONFIG_DIR']]) {
    const alvo = criar(branch, branch, 'worktrees', '1a2b', 'projeto');
    assert.equal(f.chamada('prever', [], alvo).acao, 'remover-integrada');
    f.env[variavel] = join(f.root, branch);
    recusa(f, () => f.chamada('prever', [], alvo), /gerenciada pelo aplicativo/, alvo);
    delete f.env[variavel];
  }
  const marcada = criar('marcada', 'marcada', 'projeto');
  assert.equal(f.chamada('prever', [], marcada).acao, 'remover-integrada');
  writeFileSync(join(f.root, 'marcada', '.codex-worktree-name'), 'sessão');
  recusa(f, () => f.chamada('prever', [], marcada), /gerenciada pelo aplicativo/, marcada);
  writeFileSync(join(f.wt, '.codex-worktree-name'), 'sessão');
  recusa(f, () => f.prever(), /gerenciada pelo aplicativo/);
});

test('checkout cujo .git aponta para o registro de outra worktree é recusado', t => {
  const f = fixture(t);
  const outra = join(f.root, 'outra');
  f.git(f.repo, 'worktree', 'add', '-b', 'outra', outra);
  writeFileSync(join(f.wt, '.git'), readFileSync(join(outra, '.git')));
  recusa(f, () => f.prever(), /registro Git divergentes/);
});

test('outra worktree do projeto dentro da pasta impede a retirada e a seleção', semShell, t => {
  const f = fixture(t), interna = join(f.wt, 'reservado', 'interna'), motivo = /^Outra worktree do projeto dentro desta: .*reservado\/interna\. .*git worktree move.*confira os commits dela antes.*Apague também a pasta vazia que sobrar/;
  const p = f.prever(); assert.equal(p.acao, 'remover-integrada', p.motivo);
  const args = selecao(f), q = f.prever(...args); assert.equal(q.acao, 'arquivar-selecao', q.motivo);
  const recusadas = () => {
    for (const executar of [() => f.prever(...args), () => f.aplicar(q, ...args)]) recusa(f, executar, motivo);
    rmSync(join(f.wt, 'entrega.txt'));
    for (const executar of [() => f.prever(), () => f.aplicar(p)]) recusa(f, executar, motivo);
    selecao(f);
  };
  f.git(f.repo, 'worktree', 'add', '--detach', interna); recusadas();
  // O registro pode trazer outro nome do mesmo lugar, como /System/Volumes/Data no Mac.
  symlinkSync(f.root, join(f.root, 'volume'));
  writeFileSync(join(f.repo, '.git', 'worktrees', 'interna', 'gitdir'), join(f.root, 'volume', 'trabalho', 'reservado', 'interna', '.git') + '\n'); recusadas();
  // Seguir a mensagem resolve.
  writeFileSync(join(f.repo, '.git', 'worktrees', 'interna', 'gitdir'), join(interna, '.git') + '\n');
  f.git(f.repo, 'worktree', 'remove', interna); rmSync(dirname(interna), { recursive: true });
  assert.equal(f.prever(...args).acao, 'arquivar-selecao');
  rmSync(join(f.wt, 'entrega.txt')); assert.deepEqual(f.prever(), p);
});

test('worktree que não está dentro da pasta não impede nada, e o registro dela continua', t => {
  const f = fixture(t), interna = join(f.wt, 'reservado', 'interna'), fora = join(f.root, 'fora');
  // Uma irmã com o mesmo começo de nome, uma de fora já apagada e uma que foi levada de dentro para fora com mv.
  for (const pasta of [f.wt + '2', fora, interna]) f.git(f.repo, 'worktree', 'add', '--detach', pasta);
  f.git(interna, 'commit', '--allow-empty', '-m', 'só na interna'); const commit = f.git(interna, 'rev-parse', 'HEAD');
  rmSync(fora, { recursive: true }); renameSync(interna, join(f.root, 'levada')); rmSync(dirname(interna), { recursive: true });
  const args = selecao(f), q = f.prever(...args); assert.equal(q.acao, 'arquivar-selecao', q.motivo);
  rmSync(join(f.wt, 'entrega.txt'));
  const out = f.aplicar(f.prever()); assert.equal(out.resultado, 'worktree removida', out.motivo);
  for (const pasta of [f.wt + '2', fora, interna]) assert.ok(f.registrada(pasta), pasta);
  assert.equal(f.git(join(f.root, 'levada'), 'rev-parse', 'HEAD'), commit);
});

test('worktree com configuração de submódulos é recusada', t => {
  const f = fixture(t);
  writeFileSync(join(f.wt, '.gitmodules'), '[submodule "lib"]\n\tpath = lib\n\turl = ../lib\n');
  f.git(f.wt, 'add', '.gitmodules'); f.git(f.wt, 'commit', '-m', 'submódulo'); integrar(f);
  recusa(f, () => f.prever(), /configuração de submódulos/);
});

test('mudança escondida do índice e submódulo sem configuração são recusados', t => {
  const f = fixture(t);
  f.exclusivo(); integrar(f);
  assert.equal(f.prever().acao, 'remover-integrada');
  for (const [esconder, mostrar] of [['--skip-worktree', '--no-skip-worktree'], ['--assume-unchanged', '--no-assume-unchanged']]) {
    f.git(f.wt, 'update-index', esconder, 'entrega');
    writeFileSync(join(f.wt, 'entrega'), 'mudança que o git status não mostra');
    assert.equal(f.git(f.wt, 'status', '--porcelain'), '');
    recusa(f, () => f.prever(), /entradas ocultas/);
    f.git(f.wt, 'update-index', mostrar, 'entrega');
    f.git(f.wt, 'checkout', '--', 'entrega');
  }
  mkdirSync(join(f.wt, 'lib'));
  f.git(f.wt, 'update-index', '--add', '--cacheinfo', '160000,' + f.git(f.wt, 'rev-parse', 'HEAD') + ',lib');
  f.git(f.wt, 'commit', '-m', 'vínculo de submódulo'); integrar(f);
  recusa(f, () => f.prever(), /entradas ocultas ou submódulo/);
});

test('a branch que é a própria base é recusada', t => {
  const f = fixture(t);
  const principal = join(f.root, 'principal');
  f.git(f.repo, 'checkout', '--detach');
  f.git(f.repo, 'worktree', 'add', principal, 'main');
  recusa(f, () => f.chamada('prever', [], principal), /própria base/, principal);
});

test('ancestralidade alterada por grafts locais é recusada', t => {
  const f = fixture(t);
  // Sem isto o aviso do git já barraria antes, por outro motivo.
  f.git(f.repo, 'config', 'advice.graftFileDeprecated', 'false');
  assert.equal(f.prever().acao, 'remover-integrada');
  mkdirSync(join(f.repo, '.git', 'info'), { recursive: true });
  writeFileSync(join(f.repo, '.git', 'info', 'grafts'), '');
  recusa(f, () => f.prever(), /grafts locais/);
});

test('substituição local de commit não faz o trabalho parecer integrado', t => {
  const f = fixture(t); f.exclusivo(); f.envelhecer();
  f.git(f.repo, 'commit', '--allow-empty', '-m', 'avanço'); f.git(f.repo, 'push', 'origin', 'main');
  // Para o git local, a base passa a descender da branch. No servidor, o commit dela não existe.
  f.git(f.repo, 'replace', '--graft', 'main', 'topico');
  assert.equal(f.git(f.repo, 'merge-base', 'main', 'topico'), f.git(f.repo, 'rev-parse', 'topico'));
  const p = f.prever(); assert.equal(p.acao, 'enviar-conferir-remover', p.motivo);
});

test('ambiente com redirecionamento Git é recusado antes de ler o repositório', t => {
  const f = fixture(t);
  for (const nome of ['DIR', 'WORK_TREE', 'INDEX_FILE', 'COMMON_DIR', 'OBJECT_DIRECTORY', 'ALTERNATE_OBJECT_DIRECTORIES',
    'NAMESPACE', 'REPLACE_REF_BASE', 'SHALLOW_FILE', 'GRAFT_FILE'].map(fim => 'GIT_' + fim)) {
    recusa(f, () => {
      f.env[nome] = join(f.repo, '.git');
      try { return f.prever(); } finally { delete f.env[nome]; }
    }, /redirecionamento Git/);
  }
});

test('base movida no servidor durante o push invalida o plano e mantém o checkout', semShell, t => {
  const f = fixture(t); f.exclusivo(); f.envelhecer();
  writeFileSync(join(f.remote, 'hooks', 'post-receive'),
    '#!/bin/sh\ngit update-ref refs/heads/main refs/heads/topico\n', { mode: 0o700 });
  recusa(f, () => f.aplicar(f.prever()), /O plano mudou/);
});

test('arquivo criado entre a última conferência e a remoção mantém o checkout', semShell, t => {
  const f = fixture(t);
  const p = f.prever(); assert.equal(p.acao, 'remover-integrada', p.motivo);
  // A leitura dos commits soltos fecha cada plano, com duas chamadas. A quarta encerra a segunda conferência.
  f.interceptar('*"log --stdin"*', { vez: 4, depois: `printf '%s' novo > '${join(f.wt, 'reservado')}'` });
  const out = f.aplicar(p);
  assert.equal(out.resultado, 'preservar');
  assert.match(out.motivo, /Checkout alterado durante a verificação/);
  assert.ok(f.registrada());
  assert.equal(readFileSync(join(f.wt, 'reservado'), 'utf8'), 'novo');
  f.semIntercepcao(); rmSync(join(f.wt, 'reservado'));
  assert.equal(f.aplicar(p).resultado, 'worktree removida', 'sem a mudança, o mesmo plano vale');
});

test('arquivo novo criado no instante da remoção não é apagado', semShell, t => {
  const f = fixture(t), novo = join(f.wt, 'trabalho.txt');
  const p = f.prever(); assert.equal(p.acao, 'remover-integrada', p.motivo);
  // Depois da última conferência, só o próprio git percebe o arquivo, e só porque a remoção não é forçada.
  f.interceptar('*"worktree remove"*', { antes: `printf '%s' novo > '${novo}'` });
  const out = f.aplicar(p); assert.equal(out.resultado, 'preservar');
  assert.match(out.motivo, /não concluiu a remoção/);
  assert.equal(readFileSync(novo, 'utf8'), 'novo');
  assert.ok(f.registrada());
});

test('o git que falha na remoção deixa a pasta inteira e o motivo na resposta', semShell, t => {
  const f = fixture(t);
  const p = f.prever();
  f.interceptar('*"worktree remove"*', { noLugar: 'sh -c \'echo "fatal: disco cheio" >&2; exit 128\'' });
  const out = recusa(f, () => f.aplicar(p), /não concluiu a remoção.*commits estão salvos na branch local.*fatal: disco cheio/);
  assert.deepEqual(out.recuperacao, { branchLocal: 'topico', commit: p.head });
});
