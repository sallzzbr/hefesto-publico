// A retirada apaga o checkout original. Cada recusa dela, da conferência da cópia ao fim do registro, tem um caso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { fixture, recusa, selecao, semShell } from './support/worktree-falsa.mjs';

function arquivada(t) {
  const f = fixture(t);
  writeFileSync(join(f.wt, 'reservado'), 'dado ignorado');
  const args = selecao(f);
  const out = f.aplicar(f.prever(...args), ...args);
  assert.equal(out.resultado, 'seleção arquivada', out.motivo);
  const destino = join(f.root, 'recuperacao');
  return { f, destino, dados: join(destino, 'dados'), indice: join(destino, 'indice'), manifesto: join(destino, 'higeia-recuperacao.json') };
}
const ultimaLeitura = '*"rev-parse --verify refs/higeia/"*';

test('a prévia de remoção recusa manifesto, cópia e referência alterados', semShell, async t => {
  const { f, destino, dados, indice, manifesto } = arquivada(t);
  const original = readFileSync(manifesto, 'utf8'), recibo = JSON.parse(original);
  const comManifesto = (mudanca, motivo) => {
    writeFileSync(manifesto, JSON.stringify({ ...recibo, ...mudanca }));
    recusa(f, () => f.preverRemocao(destino), motivo);
    writeFileSync(manifesto, original);
  };
  await t.test('manifesto de versão anterior', () => comManifesto({ versao: 2 }, /manifesto anterior/));
  await t.test('manifesto com referência fora da área do Higeia', () =>
    comManifesto({ refIndice: 'refs/heads/main' }, /Manifesto de recuperação inválido/));
  await t.test('manifesto sem seleção', () => comManifesto({ selecao: [] }, /Manifesto de recuperação inválido/));
  await t.test('manifesto com índice compartilhado de outro nome', () =>
    comManifesto({ indiceCompartilhado: '/tmp/qualquer' }, /Índice compartilhado inválido/));
  await t.test('modo ou conteúdo registrado diferente do commit remoto', () => {
    for (const troca of [{ modo: '100755' }, { oid: f.git(f.repo, 'rev-parse', 'HEAD:.gitignore') }]) {
      comManifesto({ selecao: [{ ...recibo.selecao[0], ...troca }] }, /conteúdo recuperável diverge da seleção/);
    }
  });
  await t.test('pasta de dados trocada por link', () => {
    renameSync(dados, join(f.root, 'dados-movidos')); symlinkSync(join(f.root, 'dados-movidos'), dados);
    recusa(f, () => f.preverRemocao(destino), /recuperação redirecionada/);
    unlinkSync(dados); renameSync(join(f.root, 'dados-movidos'), dados);
  });
  await t.test('cópia do índice alterada', () => {
    copyFileSync(indice, join(f.root, 'indice-bom')); writeFileSync(indice, 'outro');
    recusa(f, () => f.preverRemocao(destino), /cópia local do índice mudou/);
    copyFileSync(join(f.root, 'indice-bom'), indice);
  });
  await t.test('cópia do índice compartilhado alterada', t => {
    const f = fixture(t), args = selecao(f);
    f.git(f.wt, 'update-index', '--split-index');
    const { indiceCompartilhado } = f.aplicar(f.prever(...args), ...args).recuperacao;
    assert.ok(f.preverRemocao(join(f.root, 'recuperacao')).id);
    rmSync(indiceCompartilhado); writeFileSync(indiceCompartilhado, 'outro');
    recusa(f, () => f.preverRemocao(join(f.root, 'recuperacao')), /cópia local do índice mudou/);
  });
  await t.test('endereço de envio trocado, mesmo com a branch de arquivo nele', () => {
    const outro = join(f.root, 'outro.git');
    f.git(f.repo, 'clone', '-q', '--bare', f.remote, outro); f.git(f.repo, 'remote', 'set-url', '--push', 'origin', outro);
    assert.equal(f.git(outro, 'rev-parse', 'arquivo/teste'), recibo.commit);
    recusa(f, () => f.preverRemocao(destino), /O destino ou o commit remoto do arquivo mudou/);
    f.git(f.repo, 'config', '--unset', 'remote.origin.pushurl');
  });
  await t.test('referência local do índice movida', () => {
    f.git(f.repo, 'update-ref', recibo.refIndice, 'HEAD');
    recusa(f, () => f.preverRemocao(destino), /referência local do índice mudou/);
    f.git(f.repo, 'update-ref', recibo.refIndice, recibo.commitIndice);
  });
  await t.test('arquivo que deixa de ser regular ou muda durante a conferência', () => {
    const local = join(f.wt, 'reservado');
    f.interceptarNode(`const abrir = fs.openSync; let feito = false;
fs.openSync = (path, ...resto) => {
  if (path === ${JSON.stringify(local)} && !feito) { feito = true; fs.rmSync(path); fs.mkdirSync(path); }
  return abrir(path, ...resto);
};`);
    assert.match(f.preverRemocao(destino).motivo, /exige um arquivo regular/);
    rmSync(local, { recursive: true }); writeFileSync(local, 'dado ignorado');
    f.interceptarNode(`const abrir = fs.openSync, ler = fs.readSync, alvo = ${JSON.stringify(join(f.wt, '.gitignore'))}; let fd, feito = false;
fs.openSync = (path, ...resto) => { const aberto = abrir(path, ...resto); if (path === alvo && !feito) fd = aberto; return aberto; };
fs.readSync = (...args) => {
  const n = ler(...args);
  if (args[0] === fd && !feito) { feito = true; fs.appendFileSync(alvo, 'mais'); }
  return n;
};`);
    assert.match(f.preverRemocao(destino).motivo, /mudou durante a verificação da recuperação/);
    f.semIntercepcao(); writeFileSync(join(f.wt, '.gitignore'), 'reservado\n');
  });
  await t.test('sem as alterações, a mesma cópia volta a valer', () => assert.ok(f.preverRemocao(destino).id));
});

test('a retirada recusa e devolve o checkout quando algo muda no meio', semShell, async t => {
  const { f, destino, dados } = arquivada(t);
  const p = f.preverRemocao(destino); assert.ok(p.id, p.motivo);
  await t.test('sobra de uma retirada anterior', () => {
    for (const nome of ['checkout-retirado', 'copia-anterior', 'ponteiro-git']) {
      mkdirSync(join(destino, nome));
      recusa(f, () => f.remover(p, destino), /retirada incompleta/);
      rmSync(join(destino, nome), { recursive: true });
    }
  });
  await t.test('arquivo alterado depois da última conferência', () => {
    f.interceptar(ultimaLeitura, { depois: `printf '%s' tarde > '${join(f.wt, 'reservado')}'` });
    const out = f.remover(p, destino);
    assert.match(out.motivo, /checkout mudou durante a retirada/);
    assert.equal(readFileSync(join(f.wt, 'reservado'), 'utf8'), 'tarde');
    assert.ok(f.registrada());
    writeFileSync(join(f.wt, 'reservado'), 'dado ignorado');
  });
  await t.test('índice alterado depois da última conferência', () => {
    f.interceptar(ultimaLeitura, { depois: `'${f.gitReal}' -C '${f.wt}' update-index --chmod=+x .gitignore` });
    recusa(f, () => f.remover(p, destino), /índice do checkout mudou/);
    f.semIntercepcao(); f.git(f.wt, 'update-index', '--chmod=-x', '.gitignore');
  });
  await t.test('git que não encerra o registro', () => {
    f.interceptar('*"worktree remove"*', { noLugar: 'sh -c \'echo "fatal: registro travado" >&2; exit 128\'' });
    recusa(f, () => f.remover(p, destino), /não encerrou o registro.*fatal: registro travado/);
  });
  await t.test('caminho original que volta a existir', () => {
    f.interceptar('*"--work-tree="*"ls-files"*', { depois: `mkdir '${f.wt}'` });
    const out = f.remover(p, destino);
    assert.match(out.motivo, /caminho original voltou a existir/);
    assert.equal(out.recuperacao.checkoutRetirado, join(destino, 'checkout-retirado'));
    assert.deepEqual(f.conteudo(join(destino, 'checkout-retirado')).filter(([nome]) => nome !== '.git'), f.conteudo(dados));
    rmSync(f.wt, { recursive: true }); renameSync(join(destino, 'checkout-retirado'), f.wt);
  });
  await t.test('sem interferência, o mesmo plano conclui a retirada', () => {
    f.semIntercepcao();
    const out = f.remover(p, destino);
    assert.equal(out.resultado, 'worktree removida', out.motivo);
    assert.equal(existsSync(f.wt), false);
    assert.equal(readFileSync(join(dados, 'reservado'), 'utf8'), 'dado ignorado');
  });
});

test('dados alterados depois do fim do registro ficam nas duas versões', semShell, t => {
  const { f, destino, dados } = arquivada(t);
  const p = f.preverRemocao(destino);
  f.interceptar('*"worktree remove"*', { depois: `printf '%s' tarde > '${join(destino, 'checkout-retirado', 'reservado')}'` });
  const out = f.remover(p, destino);
  assert.match(out.motivo, /duas versões foram mantidas/);
  assert.equal(readFileSync(join(dados, 'reservado'), 'utf8'), 'tarde');
  assert.equal(readFileSync(join(destino, 'copia-anterior', 'reservado'), 'utf8'), 'dado ignorado');
});

test('registro que sobrevive ao comando do git é denunciado, com os dados já guardados', semShell, t => {
  const { f, destino, dados } = arquivada(t);
  const p = f.preverRemocao(destino);
  f.interceptar('*"worktree remove"*', { noLugar: 'true' });
  const out = f.remover(p, destino);
  assert.match(out.motivo, /registro Git da worktree ainda existe/);
  assert.equal(readFileSync(join(dados, 'reservado'), 'utf8'), 'dado ignorado');
  assert.equal(readFileSync(join(dados, 'entrega.txt'), 'utf8'), 'seleção\n');
});

test('a cópia local recusa entrada especial e mudança enquanto copia', semShell, async t => {
  // O segundo write-tree é o da cópia do índice, feito depois de os arquivos já estarem na recuperação.
  const naCopia = '*" write-tree"*';
  await t.test('fila (fifo) no checkout', t => {
    const f = fixture(t), args = selecao(f);
    execFileSync('mkfifo', [join(f.wt, 'fila')]);
    recusa(f, () => f.aplicar(f.prever(...args), ...args), /entrada especial/);
  });
  await t.test('arquivo alterado durante a cópia', t => {
    const f = fixture(t), args = selecao(f);
    writeFileSync(join(f.wt, 'reservado'), 'antes');
    f.interceptar(naCopia, { vez: 2, depois: `printf '%s' tarde > '${join(f.wt, 'reservado')}'` });
    const out = f.aplicar(f.prever(...args), ...args);
    assert.match(out.motivo, /checkout mudou ao guardar a cópia local/);
    assert.equal(readFileSync(join(f.wt, 'reservado'), 'utf8'), 'tarde');
    assert.ok(f.registrada());
  });
  await t.test('conteúdo preparado diferente na cópia do índice', t => {
    const f = fixture(t), args = selecao(f);
    f.interceptar(naCopia, { vez: 2, depois: `GIT_INDEX_FILE='${join(f.root, 'recuperacao', 'indice')}' '${f.gitReal}' -C '${f.wt}' update-index --force-remove .gitignore` });
    recusa(f, () => f.aplicar(f.prever(...args), ...args), /cópia do índice diverge do checkout/);
  });
  await t.test('índice compartilhado alterado durante a cópia', t => {
    const f = fixture(t), args = selecao(f);
    f.git(f.wt, 'update-index', '--split-index');
    const compartilhado = f.git(f.wt, 'rev-parse', '--path-format=absolute', '--shared-index-path');
    // Muda só a data de um arquivo registrado, que o git aceita ler sem acusar índice quebrado. O valor novo depende do atual.
    const outro = (readFileSync(compartilhado)[19] ^ 1).toString(8).padStart(3, '0');
    f.interceptar(naCopia, { vez: 2, depois: `chmod u+w '${compartilhado}'; printf '\\${outro}' | dd of='${compartilhado}' bs=1 seek=19 conv=notrunc 2>/dev/null` });
    recusa(f, () => f.aplicar(f.prever(...args), ...args), /índice compartilhado mudou/);
  });
});
