// Um caso por recusa do arquivamento por seleção, da leitura dos arquivos à cópia local. Nenhuma toca no checkout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { fixture, integrar, recusa, selecao, semShell } from './support/worktree-falsa.mjs';

const semEnvio = f => assert.equal(f.git(f.remote, 'branch', '--list', 'arquivo/teste'), '');

test('seleção recusa arquivo acima de 16 MiB', t => {
  const f = fixture(t); const args = selecao(f);
  truncateSync(join(f.wt, 'entrega.txt'), 16 * 1024 * 1024 + 1);
  recusa(f, () => f.prever(...args), /excede 16 MiB/);
  truncateSync(join(f.wt, 'entrega.txt'), 16 * 1024 * 1024);
  assert.equal(f.prever(...args).acao, 'arquivar-selecao');
});

test('seleção recusa arquivo que muda ou troca de lugar durante a leitura', semShell, t => {
  const f = fixture(t);
  mkdirSync(join(f.wt, 'pasta'));
  const args = selecao(f, 'conteúdo\n', 'pasta/entrega.txt');
  const arquivo = join(f.wt, 'pasta', 'entrega.txt');
  const aposLeitura = acao => f.interceptarNode(`const ler = fs.readFileSync; let feito = false;
fs.readFileSync = (alvo, ...resto) => {
  const dados = ler(alvo, ...resto);
  if (typeof alvo === 'number' && !feito) { feito = true; ${acao} }
  return dados;
};`);
  aposLeitura(`fs.appendFileSync(${JSON.stringify(arquivo)}, 'mais');`);
  assert.match(f.prever(...args).motivo, /mudou durante a leitura/);
  assert.equal(readFileSync(arquivo, 'utf8'), 'conteúdo\nmais');
  // Trocar a pasta deixa o arquivo aberto como estava: só a conferência do caminho percebe.
  aposLeitura(`fs.renameSync(${JSON.stringify(join(f.wt, 'pasta'))}, ${JSON.stringify(join(f.root, 'pasta-antiga'))});
    fs.mkdirSync(${JSON.stringify(join(f.wt, 'pasta'))}); fs.writeFileSync(${JSON.stringify(arquivo)}, 'outro');`);
  assert.match(f.prever(...args).motivo, /mudou durante a leitura/);
  f.semIntercepcao();
  assert.equal(f.prever(...args).acao, 'arquivar-selecao');
  semEnvio(f);
});

test('seleção recusa arquivo sem mudança, em conflito, ignorado à força ou apagado antes do primeiro commit', t => {
  const f = fixture(t);
  f.exclusivo(); integrar(f);
  const com = nome => ['--selecionar', nome, '--branch-arquivo', 'arquivo/teste', '--destino-local', join(f.root, 'recuperacao')];
  recusa(f, () => f.prever(...com('entrega')), /alterações locais em arquivos individuais/);

  writeFileSync(join(f.wt, 'reservado'), 'dado local');
  f.git(f.wt, 'add', '-f', 'reservado');
  recusa(f, () => f.prever(...com('reservado')), /caminho ignorado/);
  f.git(f.wt, 'rm', '--cached', '-q', 'reservado');

  writeFileSync(join(f.wt, 'sumiu.txt'), 'preparado');
  f.git(f.wt, 'add', 'sumiu.txt'); rmSync(join(f.wt, 'sumiu.txt'));
  recusa(f, () => f.prever(...com('sumiu.txt')), /arquivo regular ou uma exclusão rastreada/);
  f.git(f.wt, 'rm', '--cached', '-q', 'sumiu.txt');

  const oid = f.git(f.wt, 'rev-parse', 'HEAD:entrega');
  execFileSync('git', ['-C', f.wt, 'update-index', '--index-info'], { env: f.env,
    input: `0 ${'0'.repeat(40)}\tentrega\n` + [1, 2, 3].map(estagio => `100644 ${oid} ${estagio}\tentrega\n`).join('') });
  writeFileSync(join(f.wt, 'entrega'), 'lado de um conflito');
  assert.match(f.git(f.wt, 'status', '--porcelain'), /^UU entrega$/m);
  recusa(f, () => f.prever(...com('entrega')), /alterações locais em arquivos individuais/);
});

test('branch de arquivo igual à base ou à branch de trabalho é recusada', t => {
  const f = fixture(t); const args = selecao(f);
  for (const branch of ['topico', 'main']) {
    recusa(f, () => f.prever(...args.with(3, branch)), /diferente da base e da branch de trabalho/);
  }
});

test('seleção ou regra de conversão alterada na preparação interrompe antes do push', semShell, t => {
  const f = fixture(t); const args = selecao(f, 'linha\r\n');
  // Com o blob do plano já no repositório, só a conferência do OID percebe que a regra mudou.
  f.git(f.wt, 'add', 'entrega.txt');
  const p = f.prever(...args); assert.ok(p.id, p.motivo);
  const arquivo = join(f.wt, 'entrega.txt');
  f.interceptar('*" read-tree "*', { depois: `printf '%s' outra > '${arquivo}'` });
  assert.match(f.aplicar(p, ...args).motivo, /seleção mudou durante a preparação/);
  assert.equal(readFileSync(arquivo, 'utf8'), 'outra');
  semEnvio(f);
  writeFileSync(arquivo, 'linha\r\n');
  const atributos = join(f.repo, '.git', 'info', 'attributes');
  mkdirSync(join(f.repo, '.git', 'info'), { recursive: true });
  f.interceptar('*" read-tree "*', { depois: `echo 'entrega.txt text' > '${atributos}'` });
  recusa(f, () => f.aplicar(p, ...args), /Falhou a preparação do commit de arquivo/);
  semEnvio(f);
});

test('destino de push que muda entre a prévia e o envio não recebe nada', semShell, t => {
  const f = fixture(t); const args = selecao(f);
  const p = f.prever(...args); assert.ok(p.id, p.motivo);
  const desvio = join(f.root, 'desvio.git'); f.git(f.repo, 'init', '--bare', desvio);
  f.interceptar('*"ls-remote --get-url -- higeia-"*', { antes: `'${f.gitReal}' -C '${f.repo}' config 'url.${desvio}.insteadOf' '${f.remote}'` });
  recusa(f, () => f.aplicar(p, ...args), /Destinos de push e consulta divergentes/);
  f.git(f.repo, 'config', '--unset', `url.${desvio}.insteadOf`);
  semEnvio(f);
  assert.equal(f.git(desvio, 'branch', '--list'), '');
});

test('branch de arquivo criada por outra pessoa durante o envio fica como está', semShell, t => {
  const f = fixture(t); const args = selecao(f);
  const p = f.prever(...args); assert.ok(p.id, p.motivo);
  // Ela aponta para um ancestral da entrega, e um push comum avançaria por cima.
  f.interceptar('*"ls-remote --get-url -- higeia-"*', { depois: `'${f.gitReal}' -C '${f.repo}' push -q origin main:refs/heads/arquivo/teste` });
  recusa(f, () => f.aplicar(p, ...args), /Push recusado/);
  assert.equal(f.git(f.remote, 'rev-parse', 'arquivo/teste'), f.git(f.repo, 'rev-parse', 'main'));
});

test('servidor que troca a ponta da branch de arquivo mantém a worktree', semShell, t => {
  const f = fixture(t); const args = selecao(f);
  writeFileSync(join(f.remote, 'hooks', 'post-receive'),
    '#!/bin/sh\ngit update-ref refs/heads/arquivo/teste refs/heads/main\n', { mode: 0o700 });
  recusa(f, () => f.aplicar(f.prever(...args), ...args), /ponta remota diverge/);
});

test('mudança fora da seleção, no push ou logo depois dele, impede a cópia local', semShell, t => {
  const f = fixture(t); const args = selecao(f);
  const outro = join(f.wt, 'outro.txt');
  f.env.HIGEIA_FIXTURE_ARQUIVO = outro;
  const hook = join(f.remote, 'hooks', 'post-receive');
  writeFileSync(hook, '#!/bin/sh\nprintf %s novo > "$HIGEIA_FIXTURE_ARQUIVO"\n', { mode: 0o700 });
  const p = f.prever(...args); assert.ok(p.id, p.motivo);
  const noPush = f.aplicar(p, ...args);
  assert.match(noPush.motivo, /plano mudou após o envio/);
  assert.equal(readFileSync(outro, 'utf8'), 'novo');
  assert.ok(f.registrada());
  rmSync(hook); rmSync(outro);
  // Aqui o commit já está no servidor. A lista de commits fecha cada plano, e o terceiro é o de depois do envio.
  const q = f.prever(...args); assert.ok(q.id, q.motivo);
  f.interceptar('*"log --format=%H%x09%s"*', { vez: 3, depois: `printf '%s' tarde > '${outro}'` });
  const depois = f.aplicar(q, ...args);
  assert.match(depois.motivo, /mudou após a verificação remota/);
  assert.equal(readFileSync(outro, 'utf8'), 'tarde');
  assert.ok(f.registrada());
});
