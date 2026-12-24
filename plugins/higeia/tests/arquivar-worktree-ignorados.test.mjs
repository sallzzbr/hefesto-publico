// Worktree já integrada: arquivos ignorados e commits soltos aparecem na prévia e nada some sem escolha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { residuos } from '../scripts/residuos.mjs';
import { fixture, integrar, recusa, semShell } from './support/worktree-falsa.mjs';

function comIgnorados(t) {
  const f = fixture(t);
  writeFileSync(join(f.wt, '.gitignore'), 'reservado\nnode_modules/\n.env\n.DS_Store\ndist/\n');
  f.git(f.wt, 'add', '.gitignore'); f.git(f.wt, 'commit', '-m', 'ignora'); integrar(f);
  const gravar = (caminho, texto) => { mkdirSync(join(f.wt, caminho, '..'), { recursive: true }); writeFileSync(join(f.wt, caminho), texto); };
  gravar('node_modules/pacote/index.js', 'x'.repeat(9000)); gravar('node_modules/pacote/package.json', '{}');
  gravar('app/node_modules/outro/index.js', 'y');
  gravar('.env', 'CHAVE=ficticia'); gravar('.DS_Store', 'finder'); gravar('app/dist/pacote.js', 'compilado');
  return { f, gravar, pasta: join(f.root, 'guardados') };
}
const recriaveis = ['--descartar-ignorado', 'node_modules', '--descartar-ignorado', '.DS_Store'];

test('a prévia de worktree integrada lista cada ignorado com tamanho e diz as saídas', t => {
  const { f } = comIgnorados(t);
  const out = recusa(f, () => f.prever(), /0 modificadas, 0 novas e 5 ignoradas.*já está integrada.*--descartar-ignorado.*--guardar-ignorados/);
  assert.deepEqual(out.ignorados.map(({ caminho, arquivos, recriavel }) => [caminho, arquivos, recriavel]), [
    ['.DS_Store', 1, true], ['.env', 1, false], ['app/dist', 1, false], ['app/node_modules', 1, true], ['node_modules', 2, true]]);
  assert.ok(out.ignorados.every(item => item.bytes > 0));
  assert.ok(out.ignorados.at(-1).bytes >= 9000);
});

test('os recriáveis escolhidos saem e o resto vai para a pasta, no plano aprovado', t => {
  const { f, pasta } = comIgnorados(t);
  const args = [...recriaveis, '--guardar-ignorados', pasta];
  const p = f.prever(...args);
  assert.equal(p.acao, 'remover-integrada', p.motivo);
  assert.deepEqual(p.ignorados.descartar.map(item => item.caminho), ['.DS_Store', 'app/node_modules', 'node_modules']);
  assert.deepEqual(p.ignorados.guardar.map(item => item.caminho), ['.env', 'app/dist']);
  assert.equal(p.ignorados.destinoLocal, pasta);
  assert.equal(existsSync(pasta), false, 'a prévia não escreve');
  const inode = statSync(join(f.wt, '.env')).ino;

  recusa(f, () => f.aplicar(p), /ignoradas/);
  recusa(f, () => f.aplicar(p, '--guardar-ignorados', pasta), /plano atual/);
  recusa(f, () => f.aplicar(p, ...recriaveis, '--guardar-ignorados', join(f.root, 'outra')), /plano atual/);
  assert.equal(existsSync(pasta), false);

  // A ordem das opções não faz parte da escolha.
  const out = f.aplicar(p, '--guardar-ignorados', pasta, ...recriaveis.slice(2), ...recriaveis.slice(0, 2));
  assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.equal(existsSync(f.wt), false);
  assert.equal(f.registrada(), false);
  assert.equal(out.recuperacao.ignorados, join(pasta, 'dados'));
  assert.deepEqual(f.conteudo(join(pasta, 'dados')), [['.env', 'CHAVE=ficticia'], ['app/dist/pacote.js', 'compilado']]);
  assert.equal(statSync(join(pasta, 'dados', '.env')).ino, inode, 'move o arquivo, sem copiar');
  assert.equal(statSync(pasta).mode & 0o777, 0o700);
  const manifesto = JSON.parse(readFileSync(join(pasta, 'higeia-recuperacao.json'), 'utf8'));
  assert.deepEqual([manifesto.origem, manifesto.branchLocal, manifesto.head, manifesto.ignorados],
    [f.wt, 'topico', p.head, ['.env', 'app/dist']]);
  assert.ok(residuos(f.root).artefatos.some(item => item.caminho === pasta && item.origem === 'recuperação Higeia'));
});

test('só com recriáveis a retirada não cria pasta', t => {
  const f = fixture(t);
  writeFileSync(join(f.wt, '.gitignore'), 'node_modules/\n');
  f.git(f.wt, 'commit', '-am', 'ignora'); integrar(f);
  mkdirSync(join(f.wt, 'node_modules')); writeFileSync(join(f.wt, 'node_modules', 'a.js'), 'x');
  const args = ['--descartar-ignorado', 'node_modules/'];
  const p = f.prever(...args); assert.equal(p.acao, 'remover-integrada', p.motivo);
  assert.equal('destinoLocal' in p.ignorados, false);
  const out = f.aplicar(p, ...args);
  assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.deepEqual(out.recuperacao, { branchLocal: 'topico', commit: p.head });
});

test('pasta recriável que se ignora sozinha aparece inteira, menos quando guarda arquivo rastreado', t => {
  const f = fixture(t), gravar = (caminho, texto) => { mkdirSync(join(f.wt, caminho, '..'), { recursive: true }); writeFileSync(join(f.wt, caminho), texto); };
  // uv, ruff, mypy e pytest gravam um .gitignore com * na própria pasta, e o projeto pode não ter regra para ela.
  for (const pasta of ['.venv', 'app/.ruff_cache', '.next']) gravar(pasta + '/.gitignore', '*\n');
  gravar('.venv/pyvenv.cfg', 'home = /usr'); gravar('.venv/lib/a.py', 'a'); gravar('app/.ruff_cache/0.5/x', 'x');
  gravar('.next/manter.txt', 'rastreado'); gravar('.next/gerado.js', 'x');
  f.git(f.wt, 'add', '-f', '.next/manter.txt'); f.git(f.wt, 'commit', '-m', 'mantém'); integrar(f);
  const { ignorados } = recusa(f, () => f.prever(), /ignoradas/);
  assert.deepEqual(ignorados.map(({ caminho, arquivos, recriavel }) => [caminho, arquivos, recriavel]),
    [['.next/.gitignore', 1, false], ['.next/gerado.js', 1, false], ['.venv', 3, true], ['app/.ruff_cache', 2, true]]);
  const args = ['--descartar-ignorado', '.venv', '--descartar-ignorado', '.ruff_cache', '--guardar-ignorados', join(f.root, 'guardados')];
  const p = f.prever(...args); assert.equal(p.acao, 'remover-integrada', p.motivo);
  const out = f.aplicar(p, ...args); assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.deepEqual(f.conteudo(out.recuperacao.ignorados).map(([caminho]) => caminho), ['.next/.gitignore', '.next/gerado.js']);
});

test('arquivo próprio dentro de pasta com nome recriável aparece pelo nome e não sai com ela', t => {
  const f = fixture(t), gravar = (caminho, texto) => { mkdirSync(join(f.wt, caminho, '..'), { recursive: true }); writeFileSync(join(f.wt, caminho), texto); };
  writeFileSync(join(f.wt, '.gitignore'), '.env\n*.log\n*.pyc\n'); f.git(f.wt, 'commit', '-am', 'ignora'); integrar(f);
  // No .next quem ignora é a regra do projeto, arquivo por arquivo. O .venv se ignora inteiro, com um .env dentro.
  gravar('.next/.env', 'CHAVE=a'); gravar('.next/notas.log', 'nota'); gravar('app/venv/.env', 'CHAVE=b');
  gravar('.venv/.gitignore', '*\n'); gravar('.venv/.env', 'CHAVE=c'); gravar('.venv/pyvenv.cfg', 'home = /usr');
  gravar('app/__pycache__/a.pyc', 'a'); gravar('app/__pycache__/b.pyc', 'b');
  const { ignorados } = recusa(f, () => f.prever(), /ignoradas/);
  assert.deepEqual(ignorados.map(({ caminho, recriavel }) => [caminho, recriavel]), [['.next/.env', false], ['.next/notas.log', false],
    ['.venv/.env', false], ['.venv/.gitignore', false], ['.venv/pyvenv.cfg', false], ['app/__pycache__', true], ['app/venv/.env', false]]);
  for (const pasta of ['.next', '.venv', 'venv', 'app/venv']) recusa(f, () => f.prever('--descartar-ignorado', pasta), /fora da lista de ignorados/);
  const args = ['--descartar-ignorado', '__pycache__', '--guardar-ignorados', join(f.root, 'guardados')], p = f.prever(...args);
  const out = f.aplicar(p, ...args); assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.deepEqual(f.conteudo(out.recuperacao.ignorados).filter(([caminho]) => caminho.endsWith('.env')),
    [['.next/.env', 'CHAVE=a'], ['.venv/.env', 'CHAVE=c'], ['app/venv/.env', 'CHAVE=b']]);
});

test('ignorado que muda depois da prévia invalida o plano', t => {
  const { f, gravar, pasta } = comIgnorados(t);
  const args = [...recriaveis, '--guardar-ignorados', pasta];
  const p = f.prever(...args); assert.ok(p.id, p.motivo);
  gravar('node_modules/pacote/index.js', 'z'.repeat(9000));
  recusa(f, () => f.aplicar(p, ...args), /plano atual/);
  const q = f.prever(...args); assert.ok(q.id, q.motivo);
  gravar('reservado', 'novo ignorado');
  recusa(f, () => f.aplicar(q, ...args), /plano atual/);
  assert.equal(existsSync(pasta), false);
});

test('escolha fora da lista, não recriável, sem destino ou com destino ruim é recusada', t => {
  const { f, pasta } = comIgnorados(t);
  recusa(f, () => f.prever('--descartar-ignorado', '.gitignore'), /fora da lista de ignorados/);
  recusa(f, () => f.prever('--descartar-ignorado', 'pacote'), /fora da lista de ignorados/);
  for (const nome of ['.env', 'app/dist', 'dist']) recusa(f, () => f.prever('--descartar-ignorado', nome), /Só itens recriáveis/);
  const falta = recusa(f, () => f.prever(...recriaveis), /--guardar-ignorados/);
  assert.equal(falta.ignorados.length, 5);
  mkdirSync(pasta);
  if (process.platform !== 'win32') symlinkSync(f.root, join(f.root, 'atalho'));
  for (const destino of [pasta, join(f.wt, 'dentro'), join(f.repo, 'dentro'), join(f.root, 'sem-pai', 'x'), join(f.root, 'atalho', 'x'), join(f.root, 'atalho', 'remote.git', 'x')]) {
    recusa(f, () => f.prever(...recriaveis, '--guardar-ignorados', destino), /Destino local exige pasta nova/);
  }
  // A remoção apaga a pasta da worktree dentro do .git do projeto, noutra worktree o .env ficaria pronto para um git add,
  // e o --repo pode ser outra worktree ou vir com outra caixa.
  const outra = join(f.root, 'outra'), noGit = raiz => join(raiz, '.git', 'worktrees', 'trabalho', 'guardados');
  f.git(f.repo, 'worktree', 'add', '-b', 'outra', outra);
  const recusado = (destino, origem) => recusa(f, () => f.chamada('prever', [...recriaveis, '--guardar-ignorados', destino], f.wt, { cwd: outra, origem }), /Destino local exige pasta nova/);
  recusado(noGit(f.repo), outra); recusado(noGit(join(f.root, 'REPO')), f.repo); recusado(join(outra, 'guardados'), f.repo);
  if (existsSync(join(f.root, 'REPO'))) {
    recusado(noGit(f.repo), join(f.root, 'REPO'));
    recusa(f, () => f.chamada('prever', recriaveis, f.wt, { cwd: outra, origem: join(f.root, 'TRABALHO') }), /Caminho redirecionado ou em uso/);
  }
  // Com o .git fora do projeto, só o caminho que o git informa mostra que a pasta vai sumir.
  const separado = join(f.root, 'separado');
  f.git(f.repo, 'init', '--separate-git-dir', separado);
  recusado(join(separado, 'worktrees', 'trabalho', 'guardados'), f.repo);
  recusa(f, () => f.prever('--guardar-ignorados', join(f.root, 'x'), '--selecionar', 'a', '--branch-arquivo', 'b', '--destino-local', join(f.root, 'y')),
    /Use uma opção por vez/);
});

test('pasta que é o mesmo lugar por outro nome é recusada como a original', semShell, t => {
  const { f, pasta } = comIgnorados(t), outra = join(f.root, 'outra'), volume = join(f.root, 'volume');
  f.git(f.repo, 'worktree', 'add', '-b', 'outra', outra); mkdirSync(join(f.root, 'fora'));
  // No Mac, /System/Volumes/Data é outro nome para o disco inteiro, e o realpath não desfaz. O link com o realpath
  // calado imita isso em qualquer sistema.
  symlinkSync(f.root, volume);
  f.interceptarNode(`const real = fs.realpathSync, nativo = real.native, calado = path => String(path).startsWith(${JSON.stringify(volume)});
fs.realpathSync = path => calado(path) ? String(path) : real(path);
fs.realpathSync.native = path => calado(path) ? String(path) : nativo(path);`);
  const doMac = '/System/Volumes/Data' + f.root;
  for (const raiz of [volume, ...(existsSync(doMac) ? [doMac] : [])]) {
    const guardar = (...partes) => f.prever(...recriaveis, '--guardar-ignorados', join(raiz, ...partes));
    for (const partes of [['repo', '.git', 'worktrees', 'trabalho'], ['repo', '.git'], ['repo'], ['trabalho'], ['outra']]) {
      recusa(f, () => guardar(...partes, 'guardados'), /Destino local exige pasta nova/);
    }
    assert.equal(guardar('fora', 'guardados').acao, 'remover-integrada', 'fora dos checkouts, o outro nome vale');
    // O projeto informado também pode ser a própria worktree.
    recusa(f, () => f.chamada('prever', recriaveis, f.wt, { origem: join(raiz, 'trabalho') }), /Caminho redirecionado ou em uso/);
  }
  // Na remoção de uma worktree arquivada, a pasta já existe e pode ser ela mesma um checkout.
  for (const destino of [outra, join(volume, 'outra')]) recusa(f, () => f.preverRemocao(destino), /Destino local sem recuperação verificável/);
  assert.equal(existsSync(pasta), false);
});

test('repositório dentro de pasta ignorada impede descartar e guardar', t => {
  const { f, pasta } = comIgnorados(t);
  const dentro = join(f.wt, 'node_modules', 'pacote');
  // Um repositório bare não tem .git, e num disco que ignora a caixa o git também abre o .GIT de outra worktree, que é um arquivo.
  for (const criar of [() => f.git(f.root, 'init', dentro), () => f.git(f.root, 'init', '--bare', join(dentro, 'espelho')),
    () => { mkdirSync(dentro); writeFileSync(join(dentro, '.GIT'), 'gitdir: ' + join(f.root, 'outro.git', 'worktrees', 'pacote') + '\n'); }]) {
    criar();
    const out = recusa(f, () => f.prever(...recriaveis, '--guardar-ignorados', pasta), /impedimento: node_modules \(repositório ou worktree dentro\)/);
    assert.equal(out.ignorados.find(item => item.caminho === 'node_modules').impedimento, 'repositório ou worktree dentro');
    rmSync(dentro, { recursive: true });
  }
  assert.equal(f.prever(...recriaveis, '--guardar-ignorados', pasta).acao, 'remover-integrada');
});

test('repositório dentro de pasta versionada impede a retirada, porque o git status não o mostra', t => {
  const f = fixture(t), interno = pasta => join(f.wt, pasta, '.git'), fora = join(f.root, 'interno.git');
  for (const caminho of ['lib/a.txt', 'app/src/fundo/b.txt']) {
    mkdirSync(join(f.wt, caminho, '..'), { recursive: true }); writeFileSync(join(f.wt, caminho), 'versionado');
  }
  f.git(f.wt, 'add', '.'); f.git(f.wt, 'commit', '-m', 'pastas'); integrar(f);
  const p = f.prever(); assert.equal(p.acao, 'remover-integrada', p.motivo);
  f.git(join(f.wt, 'lib'), 'init', '-b', 'propria'); f.git(join(f.wt, 'lib'), 'commit', '--allow-empty', '-m', 'só existe aqui');
  assert.equal(f.git(f.wt, 'status', '--porcelain', '--ignored'), '');
  // Criado depois da prévia, também impede.
  for (const executar of [() => f.prever(), () => f.aplicar(p)]) recusa(f, executar, /repositório ou worktree dentro da pasta versionada lib\. .*outra prévia/i);
  // A pasta pode não ter arquivo versionado direto, só nas de baixo. Um arquivo .git aponta para o repositório de outro lugar.
  renameSync(interno('lib'), interno('app/src')); recusa(f, () => f.prever(), /pasta versionada app\/src\./);
  renameSync(interno('app/src'), fora); writeFileSync(interno('app'), 'gitdir: ' + fora + '\n'); recusa(f, () => f.prever(), /pasta versionada app\./);
  rmSync(interno('app'));
  const out = f.aplicar(f.prever()); assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.equal(f.git(fora, 'log', '-1', '--format=%s', 'propria'), 'só existe aqui');
});

test('pasta versionada que não dá para ler recusa a retirada pelo nome dela', t => {
  const f = fixture(t); mkdirSync(join(f.wt, 'lib')); writeFileSync(join(f.wt, 'lib', 'a.txt'), 'versionado');
  f.git(f.wt, 'add', '.'); f.git(f.wt, 'commit', '-m', 'pasta'); integrar(f);
  // No Linux, um nome fora do UTF-8 chega ao Node com outra letra, e a pasta não é achada.
  f.interceptarNode(`const real = fs.readdirSync;
fs.readdirSync = (path, ...resto) => {
  if (String(path).endsWith('lib')) throw Object.assign(new Error('ENOENT: no such file or directory, scandir'), { code: 'ENOENT' });
  return real(path, ...resto);
};`);
  recusa(f, () => f.prever(), /^Pasta versionada ilegível .*UTF-8 \(ENOENT\): lib\. Worktree preservada\.$/);
});

test('outro disco montado dentro de pasta ignorada impede descartar e guardar', t => {
  const { f, gravar, pasta } = comIgnorados(t);
  gravar('node_modules/montado/arquivo', 'de outro disco');
  f.interceptarNode(`const original = fs.lstatSync;
fs.lstatSync = (path, opcoes) => {
  const st = original(path, opcoes);
  if (opcoes?.bigint && String(path).startsWith(${JSON.stringify(join(f.wt, 'node_modules', 'montado'))})) Object.defineProperty(st, 'dev', { value: st.dev + 1n });
  return st;
};`);
  recusa(f, () => f.prever(...recriaveis, '--guardar-ignorados', pasta), /impedimento: node_modules \(outro volume montado dentro\)/);
});

test('sem merge comprovado, os ignorados continuam impedindo a retirada', t => {
  const { f, pasta } = comIgnorados(t);
  f.exclusivo(); f.envelhecer();
  recusa(f, () => f.prever(), /^Pendências locais: 0 modificadas, 0 novas e 5 ignoradas\.$/);
  recusa(f, () => f.prever(...recriaveis, '--guardar-ignorados', pasta), /^Pendências locais/);
});

test('remoção que falha devolve os ignorados ao checkout inteiro', semShell, t => {
  const { f, pasta } = comIgnorados(t);
  const args = [...recriaveis, '--guardar-ignorados', pasta];
  const p = f.prever(...args);
  f.interceptar('*"worktree remove"*', { noLugar: 'false' });
  const out = recusa(f, () => f.aplicar(p, ...args), /não concluiu a remoção/);
  assert.equal(existsSync(pasta), false);
  assert.equal('ignorados' in out.recuperacao, false);
  f.semIntercepcao();
  assert.equal(f.aplicar(p, ...args).resultado, 'worktree removida', 'o checkout devolvido é o mesmo do plano');
});

test('ignorado recriado durante a remoção que falha não volta à versão antiga', semShell, t => {
  const { f, pasta } = comIgnorados(t);
  const args = [...recriaveis, '--guardar-ignorados', pasta];
  const p = f.prever(...args);
  f.interceptar('*"worktree remove"*', { noLugar: `sh -c "printf '%s' CHAVE=nova > '${join(f.wt, '.env')}'; exit 128"` });
  const out = f.aplicar(p, ...args);
  assert.match(out.motivo, /não concluiu a remoção/);
  assert.equal(readFileSync(join(f.wt, '.env'), 'utf8'), 'CHAVE=nova');
  assert.equal(readFileSync(join(out.recuperacao.ignorados, '.env'), 'utf8'), 'CHAVE=ficticia');
});

test('remoção interrompida no meio deixa os ignorados na pasta e aponta o caminho', semShell, t => {
  const { f, pasta } = comIgnorados(t);
  const args = [...recriaveis, '--guardar-ignorados', pasta];
  const p = f.prever(...args);
  f.interceptar('*"worktree remove"*', { noLugar: `sh -c "rm '${join(f.wt, '.gitignore')}'; exit 255"` });
  const out = f.aplicar(p, ...args);
  assert.match(out.motivo, /pasta pode estar incompleta.*commits estão salvos na branch local/);
  assert.deepEqual(out.recuperacao, { branchLocal: 'topico', commit: p.head, ignorados: join(pasta, 'dados') });
  assert.equal(readFileSync(join(pasta, 'dados', '.env'), 'utf8'), 'CHAVE=ficticia');
});

test('worktree dentro do projeto que perde o .git na remoção interrompida não esconde os guardados', semShell, t => {
  const f = fixture(t), wt = join(f.repo, '.worktrees', 'tarefa'), pasta = join(f.root, 'guardados');
  writeFileSync(join(f.wt, '.gitignore'), '.env\n.worktrees/\n'); f.git(f.wt, 'commit', '-am', 'ignora'); integrar(f);
  f.git(f.repo, 'worktree', 'add', '-b', 'tarefa', wt); writeFileSync(join(wt, '.env'), 'CHAVE=ficticia');
  const args = ['--guardar-ignorados', pasta], p = f.chamada('prever', args, wt); assert.equal(p.acao, 'remover-integrada', p.motivo);
  // Sem o .git, o git responde pelo repositório de fora, que está limpo. É o que sobra quando uma subpasta não deixa apagar.
  f.interceptar('*"worktree remove"*', { noLugar: `sh -c "rm '${join(wt, '.git')}'; exit 255"` });
  const out = f.chamada('aplicar', ['--plano', p.id, '--inativa', ...args], wt);
  assert.match(out.motivo, /pasta pode estar incompleta/);
  assert.equal(out.recuperacao.ignorados, join(pasta, 'dados'));
  assert.deepEqual(f.conteudo(out.recuperacao.ignorados), [['.env', 'CHAVE=ficticia']]);
});

test('arquivo que aparece enquanto os ignorados são guardados cancela a retirada', semShell, t => {
  const { f, pasta } = comIgnorados(t);
  const args = [...recriaveis, '--guardar-ignorados', pasta];
  const p = f.prever(...args);
  // Só a conferência depois de mover chama o status com a pasta de recuperação já criada.
  f.interceptar(`*" status --porcelain=v1 "*) [ -d '${pasta}' ] && printf x > '${join(f.wt, 'reservado')}'; exec '${f.gitReal}' "$@" ;; *"nunca"*`, {});
  const out = f.aplicar(p, ...args);
  assert.match(out.motivo, /mudou ao guardar os ignorados/);
  assert.ok(f.registrada());
  assert.equal(readFileSync(join(f.wt, '.env'), 'utf8'), 'CHAVE=ficticia');
  assert.equal(existsSync(pasta), false);
});

test('commit fora de branch e tag aparece na prévia e continua alcançável depois da retirada', t => {
  const f = fixture(t);
  // Com as datas antigas da fixture, o gc expiraria o reflog com ou sem a retirada.
  f.env.GIT_COMMITTER_DATE = new Date().toISOString();
  const vazio = assunto => { f.git(f.wt, 'commit', '--allow-empty', '-m', assunto); return f.git(f.wt, 'rev-parse', 'HEAD'); };
  assert.deepEqual(f.prever().commitsSoltos, []);
  f.git(f.wt, 'checkout', '--detach');
  const primeiro = vazio('solto um'), segundo = vazio('solto dois');
  f.git(f.wt, 'checkout', 'topico');
  const trocado = vazio('trocado por reset'); f.git(f.wt, 'reset', '--hard', 'HEAD~1');
  const p = f.prever(); assert.equal(p.acao, 'remover-integrada', p.motivo);
  assert.deepEqual(Object.fromEntries(p.commitsSoltos.map(item => [item.oid, [item.assunto, item.recuperacao]])), {
    [primeiro]: ['solto um', 'a retirada cria uma referência local'],
    [segundo]: ['solto dois', 'a retirada cria uma referência local'],
    [trocado]: ['trocado por reset', 'segue no reflog da branch'],
  });
  assert.equal(f.git(f.repo, 'for-each-ref', 'refs/higeia'), '', 'a prévia não cria referência');
  const out = f.aplicar(p);
  assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.deepEqual(out.recuperacao.refsCommitsSoltos.map(item => item.commit), [segundo]);
  assert.equal(f.git(f.repo, 'rev-parse', out.recuperacao.refsCommitsSoltos[0].ref), segundo);
  // A limpeza que o apagaria de vez, com o reflog da worktree já fora.
  f.git(f.repo, 'gc', '--prune=now', '--quiet');
  for (const oid of [primeiro, segundo, trocado]) assert.equal(f.git(f.repo, 'cat-file', '-t', oid), 'commit');
  assert.match(f.git(f.repo, 'reflog', 'show', '--format=%H', 'topico'), new RegExp(trocado));
});

test('commit solto criado depois da prévia invalida o plano', t => {
  const f = fixture(t); f.envelhecer();
  const p = f.prever();
  f.git(f.wt, 'checkout', '--detach'); f.git(f.wt, 'commit', '--allow-empty', '-m', 'solto'); f.git(f.wt, 'checkout', 'topico');
  // Com as datas iguais às da prévia, resta só o commit para acusar a mudança.
  f.envelhecer();
  recusa(f, () => f.aplicar(p), /plano atual/);
});

test('a retirada depois do arquivamento também guarda o commit solto', t => {
  const f = fixture(t);
  f.git(f.wt, 'checkout', '--detach'); f.git(f.wt, 'commit', '--allow-empty', '-m', 'solto');
  const solto = f.git(f.wt, 'rev-parse', 'HEAD'); f.git(f.wt, 'checkout', 'topico');
  writeFileSync(join(f.wt, 'entrega.txt'), 'seleção');
  const destino = join(f.root, 'recuperacao');
  const args = ['--selecionar', 'entrega.txt', '--branch-arquivo', 'arquivo/teste', '--destino-local', destino];
  assert.equal(f.aplicar(f.prever(...args), ...args).resultado, 'seleção arquivada');
  const p = f.preverRemocao(destino);
  assert.deepEqual(p.commitsSoltos.map(item => item.oid), [solto]);
  const out = f.remover(p, destino);
  assert.equal(out.resultado, 'worktree removida', out.motivo);
  f.git(f.repo, 'gc', '--prune=now', '--quiet');
  assert.equal(f.git(f.repo, 'rev-parse', out.recuperacao.refsCommitsSoltos[0].ref), solto);
});
