import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { closeSync, constants, copyFileSync, cpSync, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync,
  readdirSync, readFileSync, readlinkSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { configSemFiltros, listarWorktrees, status } from './residuos.mjs';

const dia = 86_400_000;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const exigir = (ok, motivo) => { if (!ok) throw new Error(motivo); };
const dentro = (path, root) => path === root || path.startsWith(root + sep);
const env = { ...process.env, GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1',
  GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'file:https:ssh:git' };

function executar(cwd, args, falha, aceitos = [0], { ambiente = env, input } = {}) {
  const p = spawnSync('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd, env: ambiente, input, encoding: 'utf8', timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
  exigir(aceitos.includes(p.status) && !p.error, falha);
  return p;
}
function git(cwd, args, falha = 'Falhou a leitura dos metadados Git.') {
  return executar(cwd, args, falha).stdout.trimEnd();
}
function destino(repo, remoto, push) {
  const url = git(repo, ['remote', 'get-url', ...(push ? ['--push'] : []), '--all', remoto]);
  exigir(url && !/[\r\n]/.test(url) && !url.startsWith('-'), 'Destino remoto ausente ou ambíguo.');
  return url;
}
function ponta(repo, url, ref) {
  const linha = git(repo, ['ls-remote', '--refs', '--', url, ref], 'Falhou a consulta ao remoto.');
  if (!linha) return null;
  const [oid, nome] = linha.split('\t');
  exigir(nome === ref && /^(?:[\da-f]{40}|[\da-f]{64})$/.test(oid), 'Resposta remota ambígua.');
  return oid;
}
function entradasIndice(cwd, args = [], ambiente = env) {
  return executar(cwd, [...args, 'ls-files', '-v', '--stage', '-z'],
    'Falhou a leitura do índice Git.', [0], { ambiente }).stdout.split('\0');
}

function identidadeCheckout({ atividade, ...estado }) {
  return hash(estado);
}

function local(repo, path, selecionar = false) {
  const lista = listarWorktrees(git(repo, ['worktree', 'list', '--porcelain', '-z']));
  const w = lista.find(item => resolve(item.worktree) === path);
  exigir(w && w !== lista[0] && !w.bare && !w.detached && !('prunable' in w) && !('locked' in w)
    && w.branch?.startsWith('refs/heads/'), 'Exige worktree secundária registrada, presente, destravada e com branch.');
  exigir(realpathSync(path) === path && !dentro(realpathSync(process.cwd()), path)
    && !dentro(repo, path), 'Caminho redirecionado ou em uso por esta execução.');
  const gerenciada = [process.env.CODEX_HOME, process.env.CLAUDE_CONFIG_DIR].filter(Boolean)
    .some(root => dentro(path, resolve(root, 'worktrees')));
  exigir(!gerenciada && !/[\\/][.](?:codex|claude)[\\/]worktrees(?:[\\/]|$)/i.test(path)
    && ![path, dirname(path)].some(dir => existsSync(join(dir, '.codex-worktree-name'))),
  'Worktree gerenciada pelo aplicativo. Confira o chat proprietário.');
  const admin = git(path, ['rev-parse', '--absolute-git-dir']);
  exigir(resolve(git(path, ['rev-parse', '--show-toplevel'])) === path
    && git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir']) === git(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
    && git(path, ['symbolic-ref', 'HEAD']) === w.branch && git(path, ['rev-parse', 'HEAD']) === w.HEAD,
  'Checkout, branch e registro Git divergentes.');
  const sinais = ['index.lock', 'HEAD.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD',
    'BISECT_START', 'rebase-merge', 'rebase-apply', 'sequencer', 'AUTO_MERGE'];
  exigir(!sinais.some(s => existsSync(join(admin, s))), 'Operação Git em andamento.');
  const estado = status(path, true, selecionar);
  exigir(!estado.erro, estado.erro);
  exigir(!estado.submodulosPossiveis, 'Worktree com configuração de submódulos.');
  exigir(selecionar || (!estado.modificados && !estado.novos && !estado.ignorados),
    `Pendências locais: ${estado.modificados} modificadas, ${estado.novos} novas e ${estado.ignorados} ignoradas.`);
  const indice = entradasIndice(path);
  exigir(!indice.some(s => /^(?:[a-zS] |. 160000 )/.test(s)), 'Índice com entradas ocultas ou submódulo.');
  const reflog = git(path, ['rev-parse', '--path-format=absolute', '--git-path', 'logs/' + w.branch]);
  const datas = ['HEAD', 'index'].map(f => statSync(join(admin, f)).mtimeMs);
  for (const f of [join(admin, 'logs', 'HEAD'), reflog]) if (existsSync(f)) datas.push(statSync(f).mtimeMs);
  const atividade = Math.max(...datas, Number(git(path, ['show', '-s', '--format=%ct', w.HEAD])) * 1000);
  const st = statSync(admin);
  const checkout = { ref: w.branch, head: w.HEAD, atividade, registro: [st.dev, st.ino, st.birthtimeMs] };
  if (selecionar) Object.assign(checkout, { estado, indice: hash(indice) });
  return checkout;
}
function mergeDoPr(repo, url, numero, ref, head, base, baseOid) {
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/i.exec(url);
  exigir(match, 'A verificação de PR exige origem identificável no github.com.');
  const slug = match[1];
  const res = spawnSync('gh', ['api', '--hostname', 'github.com', 'repos/' + slug + '/pulls/' + numero], {
    cwd: repo, encoding: 'utf8', timeout: 15000, maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
  exigir(res.status === 0, 'Falhou a leitura do PR informado.');
  const pr = JSON.parse(res.stdout);
  exigir(pr.number === Number(numero) && pr.merged === true && pr.merged_at
    && [pr.head?.repo?.full_name, pr.base?.repo?.full_name].every(nome => nome?.toLowerCase() === slug.toLowerCase())
    && ref === 'refs/heads/' + pr.head.ref && head === pr.head.sha && base === 'refs/heads/' + pr.base.ref
    && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(pr.merge_commit_sha), 'PR sem merge comprovado para esta ponta e base.');
  git(repo, ['merge-base', '--is-ancestor', pr.merge_commit_sha, baseOid], 'O merge do PR não foi confirmado na base remota atual.');
  return { numero, merge: pr.merge_commit_sha };
}
function lstat(path, options) {
  try { return lstatSync(path, options); }
  catch (err) { if (err.code !== 'ENOENT') throw err; return null; }
}

function dadosSelecionados(root, caminho) {
  const path = join(root, caminho);
  const st = lstat(path, { bigint: true });
  if (!st) return { modo: '0', sha256: null, bytes: 0, conteudo: null };
  exigir(st.isFile() && st.nlink === 1n && realpathSync(path) === path,
    'Seleção exige arquivo regular, sem links no caminho.');
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const antes = fstatSync(fd, { bigint: true });
    exigir(antes.isFile() && antes.ino === st.ino && antes.dev === st.dev
      && antes.nlink === 1n && antes.size <= 16n * 1024n * 1024n, 'Seleção mudou ou excede 16 MiB por arquivo.');
    const conteudo = readFileSync(fd);
    const depois = fstatSync(fd, { bigint: true });
    for (const campo of ['size', 'mtimeNs', 'ctimeNs', 'mode', 'nlink']) {
      exigir(depois[campo] === antes[campo], 'Seleção mudou durante a leitura.');
    }
    const noCaminho = lstat(path, { bigint: true });
    exigir(realpathSync(path) === path && noCaminho?.ino === st.ino && noCaminho.dev === st.dev,
      'Seleção mudou durante a leitura.');
    const sha256 = createHash('sha256').update(conteudo).digest('hex');
    return { modo: antes.mode & 0o100n ? '100755' : '100644', sha256, bytes: conteudo.length, conteudo };
  } finally {
    closeSync(fd);
  }
}

function entradaGit(root, arvore, caminho) {
  return git(root, ['--literal-pathspecs', 'ls-tree', '-z', arvore, '--', caminho])
    .match(/^(100644|100755) blob ([a-f0-9]+)\t/);
}

function argsBlob(path, caminho) {
  const config = configSemFiltros(path);
  exigir(config, 'Configuração de filtros ilegível.');
  const atributo = git(path, ['check-attr', '-z', 'filter', '--', caminho]).split('\0');
  exigir(atributo[0] === caminho && atributo[1] === 'filter' && ['unset', 'unspecified'].includes(atributo[2]),
    'Seleção com filtro externo. Preserve o arquivo localmente.');
  return [...config, 'hash-object', '--path=' + caminho, '--stdin'];
}

function selecaoLocal(path, checkout, caminhos) {
  const respeitarModo = executar(path, ['config', '--type=bool', '--get', 'core.fileMode'],
    'Configuração de modo de arquivo ilegível.', [0, 1]).stdout.trim() !== 'false';
  const entradas = new Map(checkout.estado.entradas.map(entrada => [entrada.slice(3), entrada.slice(0, 2)]));
  return caminhos.map(caminho => {
    const xy = entradas.get(caminho);
    exigir(xy && !['!!', 'DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'].includes(xy),
      'Seleção exige alterações locais em arquivos individuais e não ignorados.');
    const anterior = entradaGit(path, checkout.head, caminho);
    if (!anterior) {
      const ignorado = executar(path, ['check-ignore', '--no-index', '-q', '--', './' + caminho],
        'Falhou a conferência dos caminhos ignorados.', [0, 1]);
      exigir(ignorado.status === 1, 'Seleção contém caminho ignorado.');
    }
    const { conteudo, ...dados } = dadosSelecionados(path, caminho);
    exigir(conteudo !== null || anterior, 'Seleção exige um arquivo regular ou uma exclusão rastreada no HEAD.');
    if (conteudo !== null) {
      if (!respeitarModo) dados.modo = anterior?.[1] ?? '100644';
      const oid = executar(path, argsBlob(path, caminho), 'Falhou a conversão do arquivo pelo Git.', [0],
        { input: conteudo }).stdout.trim();
      exigir(anterior?.[1] !== dados.modo || anterior[2] !== oid,
        'Seleção sem mudança em relação ao HEAD. A versão selecionada vem do checkout.');
      return { caminho, ...dados, oid };
    }
    return { caminho, ...dados, oid: '0'.repeat(checkout.head.length) };
  });
}

function destinoLocal(repo, path, destino, existente = false) {
  const pasta = dirname(destino);
  const st = lstat(pasta, { bigint: true });
  const alvo = lstat(destino, { bigint: true });
  exigir(st?.isDirectory() && realpathSync(pasta) === pasta && !dentro(destino, path)
    && !dentro(destino, repo) && (existente ? alvo?.isDirectory() && alvo.dev === st.dev : !alvo)
    && st.dev === statSync(path, { bigint: true }).dev,
  existente ? 'Destino local sem recuperação verificável.' : 'Destino local exige pasta nova, fora dos checkouts e no mesmo volume.');
  return [String(st.dev), String(st.ino)];
}

function ambienteCommit(path, head, indice) {
  const data = '@' + git(path, ['show', '-s', '--format=%ct', head]) + ' +0000';
  return { ...env, GIT_INDEX_FILE: indice,
    GIT_AUTHOR_NAME: 'Higeia', GIT_AUTHOR_EMAIL: 'higeia@localhost', GIT_AUTHOR_DATE: data,
    GIT_COMMITTER_NAME: 'Higeia', GIT_COMMITTER_EMAIL: 'higeia@localhost', GIT_COMMITTER_DATE: data };
}

function conferirArvore(path, head, alvo, selecao) {
  const alterados = git(path, ['diff-tree', '--no-commit-id', '--name-only', '--no-renames', '-r', '-z', head, alvo])
    .split('\0').filter(Boolean).sort();
  exigir(JSON.stringify(alterados) === JSON.stringify(selecao.map(item => item.caminho)),
    'O commit de arquivo diverge dos caminhos selecionados.');
  for (const item of selecao) {
    const entrada = entradaGit(path, alvo, item.caminho);
    exigir(item.modo === '0' ? !entrada : entrada?.[1] === item.modo && entrada[2] === item.oid,
      'O conteúdo recuperável diverge da seleção.');
  }
}

function criarCommitSelecionado(path, head, selecao) {
  const temporario = mkdtempSync(join(tmpdir(), 'higeia-indice-'));
  try {
    const ambiente = ambienteCommit(path, head, join(temporario, 'index'));
    const falha = 'Falhou a preparação do commit de arquivo. Worktree preservada.';
    const configIndice = ['-c', 'core.splitIndex=false', '-c', 'core.sparseCheckout=false', '-c', 'index.sparse=false'];
    const gitArquivo = (args, input) => executar(path, [...configIndice, ...args], falha, [0],
      { ambiente, input }).stdout.trimEnd();
    gitArquivo(['read-tree', head]);
    for (const item of selecao) {
      const atual = dadosSelecionados(path, item.caminho);
      exigir(atual.sha256 === item.sha256, 'A seleção mudou durante a preparação.');
      if (atual.conteudo !== null) {
        exigir(gitArquivo([...argsBlob(path, item.caminho), '-w'], atual.conteudo) === item.oid, falha);
      }
    }
    const linhas = selecao.map(item => `${item.modo} ${item.oid}\t${item.caminho}\0`).join('');
    gitArquivo(['update-index', '-z', '--index-info'], linhas);
    const tree = gitArquivo(['write-tree']);
    conferirArvore(path, head, tree, selecao);
    return gitArquivo(['-c', 'i18n.commitEncoding=UTF-8', 'commit-tree', '--no-gpg-sign',
      tree, '-p', head, '-m', 'Arquiva seleção da worktree']);
  } finally {
    rmSync(temporario, { recursive: true, force: true });
  }
}

function hashArquivo(path, buffer = Buffer.allocUnsafe(128 * 1024)) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const antes = fstatSync(fd, { bigint: true });
    exigir(antes.isFile(), 'A recuperação exige um arquivo regular.');
    const digest = createHash('sha256');
    let bytes;
    while ((bytes = readSync(fd, buffer, 0, buffer.length, null)) > 0) digest.update(buffer.subarray(0, bytes));
    const depois = fstatSync(fd, { bigint: true });
    const atual = lstat(path, { bigint: true });
    exigir(antes.size === depois.size && antes.mtimeNs === depois.mtimeNs && antes.ctimeNs === depois.ctimeNs
      && atual?.ino === antes.ino && atual.dev === antes.dev, 'Arquivo mudou durante a verificação da recuperação.');
    return digest.digest('hex');
  } finally {
    closeSync(fd);
  }
}

function impressaoDados(raiz, ignorarGit = false) {
  const digest = createHash('sha256');
  const buffer = Buffer.allocUnsafe(128 * 1024);
  function visitar(dir, relativo) {
    exigir(lstat(dir)?.isDirectory() && realpathSync(dir) === dir, 'Pasta de recuperação redirecionada ou indisponível.');
    for (const nome of readdirSync(dir).sort()) {
      if (ignorarGit && !relativo && nome === '.git') continue;
      const path = join(dir, nome);
      const caminho = relativo ? relativo + '/' + nome : nome;
      const st = lstatSync(path);
      const modo = st.mode & 0o7777;
      if (st.isSymbolicLink()) digest.update(JSON.stringify([caminho, 'link', readlinkSync(path)]) + '\n');
      else if (st.isDirectory()) {
        digest.update(JSON.stringify([caminho, 'pasta', modo]) + '\n');
        visitar(path, caminho);
      } else {
        exigir(st.isFile(), 'A recuperação não pôde copiar uma entrada especial. Worktree preservada.');
        digest.update(JSON.stringify([caminho, 'arquivo', modo, hashArquivo(path, buffer)]) + '\n');
      }
    }
  }
  visitar(raiz, '');
  return digest.digest('hex');
}

function indicesCheckout(path) {
  return {
    indice: git(path, ['rev-parse', '--path-format=absolute', '--git-path', 'index']),
    compartilhado: git(path, ['rev-parse', '--path-format=absolute', '--shared-index-path']),
  };
}

function conferirCopiaIndice(recuperacao, integridade) {
  const conferir = (path, esperado) => lstat(path)?.isFile() && hashArquivo(path) === esperado;
  exigir(conferir(recuperacao.indice, integridade.indice)
    && (!integridade.compartilhado || conferir(recuperacao.indiceCompartilhado, integridade.compartilhado)),
  'A cópia local do índice mudou desde o arquivamento.');
}

function guardarCheckout(opts, recuperacao, inicial) {
  const { repo, path, arquivo } = opts;
  const { head } = inicial.checkout;
  mkdirSync(arquivo.destino, { mode: 0o700 });
  const indices = indicesCheckout(path);
  const copia = recuperacao.indice;
  const dados = impressaoDados(path, true);
  cpSync(path, recuperacao.dados, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true,
    mode: constants.COPYFILE_FICLONE, filter: entrada => entrada !== join(path, '.git') });
  copyFileSync(indices.indice, copia, constants.COPYFILE_EXCL);
  if (indices.compartilhado) {
    recuperacao.indiceCompartilhado = join(arquivo.destino, basename(indices.compartilhado));
    copyFileSync(indices.compartilhado, recuperacao.indiceCompartilhado, constants.COPYFILE_EXCL);
  }
  const integridade = { dados, indice: hashArquivo(copia),
    compartilhado: recuperacao.indiceCompartilhado ? hashArquivo(recuperacao.indiceCompartilhado) : null };
  let commitIndice;
  // A referência mantém os blobs preparados alcançáveis depois de o Git remover o índice original.
  const temporario = mkdtempSync(join(tmpdir(), 'higeia-indice-'));
  try {
    const indice = join(temporario, 'index');
    copyFileSync(copia, indice);
    const ambiente = ambienteCommit(path, head, indice);
    const falha = 'Falhou a preservação do índice. Worktree mantida.';
    const gitIndice = args => executar(path, args, falha, [0], { ambiente }).stdout.trimEnd();
    const tree = gitIndice(['write-tree']);
    commitIndice = gitIndice(['-c', 'i18n.commitEncoding=UTF-8', 'commit-tree', '--no-gpg-sign',
      tree, '-p', head, '-m', 'Preserva o índice local da worktree']);
    recuperacao.refIndice = 'refs/higeia/recuperacao/' + hash([commitIndice, arquivo.destino]);
    git(repo, ['update-ref', recuperacao.refIndice, commitIndice], falha);
  } finally {
    rmSync(temporario, { recursive: true, force: true });
  }
  exigir(impressaoDados(path, true) === dados && impressaoDados(recuperacao.dados) === dados
    && identidadeCheckout(local(repo, path, true)) === identidadeCheckout(inicial.checkout),
  'O checkout mudou ao guardar a cópia local. Worktree mantida.');
  exigir(hash(entradasIndice(path, [], { ...env, GIT_INDEX_FILE: copia })) === inicial.checkout.indice,
    'O conteúdo preparado na cópia do índice diverge do checkout.');
  if (indices.compartilhado) {
    exigir(hashArquivo(indices.compartilhado) === integridade.compartilhado,
      'O índice compartilhado mudou ao guardar a cópia local.');
  }
  conferirCopiaIndice(recuperacao, integridade);
  const manifesto = join(arquivo.destino, 'higeia-recuperacao.json');
  writeFileSync(manifesto, JSON.stringify({
    versao: 3, repo, origem: path, head, remoto: opts.remoto,
    destinoEnvio: hash(inicial.envioEfetivo), checkout: identidadeCheckout(inicial.checkout),
    selecao: inicial.resumo.selecao.map(({ caminho, modo, oid }) => ({ caminho, modo, oid })),
    integridade, commitIndice, ...recuperacao,
  }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}

function preverRemocao(opts) {
  const { repo, path, destinoRecuperacao } = opts;
  const checkout = local(repo, path, true);
  destinoLocal(repo, path, destinoRecuperacao, true);
  const manifesto = join(destinoRecuperacao, 'higeia-recuperacao.json');
  exigir(lstat(manifesto)?.isFile(), 'Arquive a seleção e confira a cópia local antes de prever a remoção.');
  const recibo = JSON.parse(readFileSync(manifesto, 'utf8'));
  exigir(recibo.versao === 3, 'A cópia usa um manifesto anterior. Preserve-a e prepare novo arquivamento.');
  exigir(recibo.repo === repo && recibo.origem === path && recibo.head === checkout.head
    && recibo.branchLocal === checkout.ref.slice('refs/heads/'.length),
  'A cópia local pertence a outro checkout ou commit.');
  const { branchLocal, branchRemota, commit, refIndice, integridade, selecao } = recibo;
  exigir(/^[\w][\w.-]*$/.test(recibo.remoto) && branchRemota?.startsWith('refs/heads/')
    && /^refs\/higeia\/recuperacao\/[a-f0-9]{64}$/.test(refIndice)
    && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit) && Array.isArray(selecao) && selecao.length > 0,
  'Manifesto de recuperação inválido.');
  git(repo, ['check-ref-format', branchRemota], 'Branch de arquivo inválida.');
  const dados = join(destinoRecuperacao, 'dados');
  const indice = join(destinoRecuperacao, 'indice');
  const admin = git(path, ['rev-parse', '--absolute-git-dir']);
  const recuperacao = { branchLocal, branchRemota, commit, dados, indice, refIndice };
  if (recibo.indiceCompartilhado) {
    const nome = basename(recibo.indiceCompartilhado);
    exigir(/^sharedindex\.[a-f0-9]{40,64}$/.test(nome), 'Índice compartilhado inválido no manifesto.');
    recuperacao.indiceCompartilhado = join(destinoRecuperacao, nome);
  }
  const envio = destino(repo, recibo.remoto, true);
  const envioEfetivo = git(repo, ['ls-remote', '--get-url', '--', envio]);
  const remotoOid = ponta(repo, envio, branchRemota);
  exigir(hash(envioEfetivo) === recibo.destinoEnvio && remotoOid === commit,
    'O destino ou o commit remoto do arquivo mudou.');
  exigir(git(repo, ['show', '-s', '--format=%P', commit]) === checkout.head,
    'O commit remoto de arquivo deve ter o HEAD arquivado como único pai.');
  conferirArvore(repo, checkout.head, commit, selecao);
  const dadosCheckout = impressaoDados(path, true);
  const identidade = identidadeCheckout(checkout);
  exigir(identidade === recibo.checkout && dadosCheckout === integridade?.dados,
    'O checkout mudou desde o arquivamento. Prepare uma nova cópia.');
  const selecaoAtual = selecaoLocal(path, checkout, selecao.map(item => item.caminho));
  exigir(selecaoAtual.every(({ modo, oid }, i) => modo === selecao[i].modo && oid === selecao[i].oid),
    'O conteúdo da seleção arquivada diverge do checkout.');
  const dadosCopia = impressaoDados(dados);
  exigir(dadosCopia === integridade.dados, 'A cópia local mudou desde o arquivamento.');
  conferirCopiaIndice(recuperacao, integridade);
  const indiceLocalOid = git(repo, ['rev-parse', '--verify', refIndice], 'A referência local do índice está ausente.');
  exigir(indiceLocalOid === recibo.commitIndice, 'A referência local do índice mudou.');
  // Um ID de arquivamento nunca autoriza a retirada.
  const id = 'remocao-' + hash([repo, path, destinoRecuperacao, recibo, identidade, dadosCheckout,
    dadosCopia, remotoOid, envioEfetivo, indiceLocalOid]);
  return { resumo: { id, acao: 'remover-worktree-arquivada', worktree: path, branch: branchLocal,
    head: checkout.head, destinoLocal: destinoRecuperacao, recuperacao },
  integridade, admin, indiceCheckout: checkout.indice };
}

function removerCheckout(opts, plano) {
  const { repo, path, destinoRecuperacao } = opts;
  const { resumo, integridade, admin, indiceCheckout } = plano;
  const { recuperacao } = resumo;
  const retirado = join(destinoRecuperacao, 'checkout-retirado');
  const copiaAnterior = join(destinoRecuperacao, 'copia-anterior');
  const ponteiro = join(destinoRecuperacao, 'ponteiro-git');
  exigir([retirado, copiaAnterior, ponteiro].every(alvo => !lstat(alvo)),
    'A pasta de recuperação contém uma retirada incompleta. Confira os arquivos.');
  renameSync(path, retirado);
  let registroRemovido = false;
  try {
    exigir(!lstat(path) && impressaoDados(retirado, true) === integridade.dados,
      'O checkout mudou durante a retirada. Confira os arquivos locais.');
    // O cache de stat pode ter mudado, mas os modos, OIDs e estágios precisam ser os mesmos.
    exigir(hash(entradasIndice(retirado, ['--git-dir=' + admin, '--work-tree=' + retirado])) === indiceCheckout,
      'O índice do checkout mudou durante a retirada.');
    conferirCopiaIndice(recuperacao, integridade);
    exigir(!lstat(path), 'O caminho original voltou a existir. Confira os arquivos locais.');
    executar(repo, ['worktree', 'remove', '--', path],
      'Git não encerrou o registro. Confira os arquivos locais.');
    registroRemovido = true;
    renameSync(join(retirado, '.git'), ponteiro);
    // Conserva os arquivos originais, inclusive metadados que a cópia possa não representar.
    renameSync(recuperacao.dados, copiaAnterior);
    renameSync(retirado, recuperacao.dados);
    exigir(impressaoDados(recuperacao.dados) === integridade.dados
      && impressaoDados(copiaAnterior) === integridade.dados,
    'Os dados mudaram durante a retirada. As duas versões foram mantidas na recuperação.');
    rmSync(copiaAnterior, { recursive: true });
    exigir(!listarWorktrees(git(repo, ['worktree', 'list', '--porcelain', '-z']))
      .some(item => resolve(item.worktree) === path), 'O registro Git da worktree ainda existe.');
  } catch (err) {
    err.recuperacao = { ...recuperacao, checkoutRetirado: retirado, copiaAnterior, ponteiroGit: ponteiro };
    if (!registroRemovido && !lstat(path) && lstat(retirado)) {
      try {
        const registrado = listarWorktrees(git(repo, ['worktree', 'list', '--porcelain', '-z']));
        if (registrado.some(item => resolve(item.worktree) === path)) renameSync(retirado, path);
      } catch {
        // O retorno inclui o caminho reservado para recuperar o checkout mesmo se o Git estiver inacessível.
      }
    }
    throw err;
  }
  return { ...resumo, resultado: 'worktree removida' };
}

function commitsNaoConfirmados(repo, head, pontas) {
  const conhecidas = pontas.filter(oid => executar(repo, ['cat-file', '-e', oid + '^{commit}'],
    'Falhou a conferência do histórico.', [0, 1, 128]).status === 0);
  const log = git(repo, ['log', '--format=%H%x09%s', head, '--not', ...conhecidas, '--']);
  return log ? log.split('\n').map(linha => ({
    oid: linha.slice(0, head.length), assunto: linha.slice(head.length + 1),
  })) : [];
}

function aplicarSelecao(opts, inicial) {
  const { repo, path, arquivo } = opts;
  const { resumo, identidade, envio } = inicial;
  const commit = criarCommitSelecionado(path, resumo.head, resumo.selecao);
  exigir(plano(opts).resumo.id === resumo.id, 'O plano mudou durante a preparação. Gere outra prévia.');
  exigir(!resumo.remotoOid || resumo.remotoOid === commit,
    'A branch de arquivo já aponta para outro commit. Escolha outra branch.');
  if (!resumo.remotoOid) {
    // Um pushurl explícito evita reaplicar pushInsteadOf ao endereço que remote get-url já resolveu.
    const remotoTemporario = 'higeia-' + randomUUID();
    const config = ['-c', 'remote.' + remotoTemporario + '.url=' + envio,
      '-c', 'remote.' + remotoTemporario + '.pushurl=' + envio];
    const destinoPush = git(repo, [...config, 'ls-remote', '--get-url', '--', remotoTemporario]);
    exigir(destinoPush === inicial.envioEfetivo, 'Destinos de push e consulta divergentes.');
    // A branch tem de continuar ausente, mesmo se um push concorrente permitisse fast-forward.
    executar(repo, [...config, 'push', '--porcelain', '--no-follow-tags', '--recurse-submodules=no',
      '--force-with-lease=' + arquivo.ref + ':', '--', remotoTemporario, commit + ':' + arquivo.ref],
    'Push recusado ou inconclusivo. Worktree preservada.');
  }
  exigir(ponta(repo, envio, arquivo.ref) === commit,
    'A ponta remota diverge do commit de arquivo. Worktree preservada.');
  const recuperacao = { branchLocal: resumo.branch, branchRemota: arquivo.ref, commit,
    dados: join(arquivo.destino, 'dados'), indice: join(arquivo.destino, 'indice') };
  try {
    const depois = plano(opts);
    exigir(depois.identidade === identidade && depois.resumo.remotoOid === commit,
      'O plano mudou após o envio. Worktree preservada.');
    const checkout = local(repo, path, true);
    exigir(hash(checkout) === hash(inicial.checkout)
      && hash(selecaoLocal(path, checkout, arquivo.caminhos)) === hash(resumo.selecao)
      && hash(destinoLocal(repo, path, arquivo.destino)) === hash(inicial.registroDestino),
    'O checkout ou o destino mudou após a verificação remota. Worktree preservada.');
    guardarCheckout(opts, recuperacao, inicial);
  } catch (err) {
    err.recuperacao = recuperacao;
    throw err;
  }
  return { ...resumo, remotoOid: commit, resultado: 'seleção arquivada', recuperacao };
}

function plano(opts) {
  const { repo, path, remoto, base, arquivo } = opts;
  const checkout = local(repo, path, Boolean(arquivo));
  const { head, ref, atividade } = checkout;
  exigir(ref !== base, 'A branch alvo é a própria base.');
  const leitura = destino(repo, remoto, false);
  const envio = destino(repo, remoto, true);
  exigir(!existsSync(git(repo, ['rev-parse', '--path-format=absolute', '--git-path', 'info/grafts'])),
    'Ancestralidade alterada por grafts locais.');
  const baseOid = ponta(repo, leitura, base);
  exigir(baseOid, 'A base não existe no remoto escolhido.');
  const ancestral = executar(repo, ['merge-base', '--is-ancestor', head, baseOid],
    'Base remota indisponível localmente. Atualize a base com git fetch e gere outra prévia.', [0, 1]).status === 0;
  const pr = !ancestral && opts.pr ? mergeDoPr(repo, leitura, opts.pr, ref, head, base, baseOid) : null;
  const integrado = ancestral || Boolean(pr);
  const dias = Math.floor((Date.now() - atividade) / dia);
  const branch = ref.slice('refs/heads/'.length);
  let remotoOid = null;
  if (!integrado) {
    exigir(dias >= 14, `Merge sem comprovação. Atividade mais recente há ${dias} dia(s), mínimo de 14 dias.`);
    const rastreio = git(repo, ['for-each-ref', '--format=%(upstream:remotename)%09%(upstream:remoteref)', ref]).split('\n')[0];
    exigir(!rastreio.trim() || rastreio === remoto + '\t' + ref, 'Upstream diferente do destino de arquivamento.');
    if (!arquivo) remotoOid = ponta(repo, envio, ref);
  }
  let selecao, registroDestino, commits, pontasEnvio, envioEfetivo;
  if (arquivo) {
    exigir(arquivo.ref !== ref && arquivo.ref !== base, 'A branch de arquivo deve ser diferente da base e da branch de trabalho.');
    envioEfetivo = git(repo, ['ls-remote', '--get-url', '--', envio]);
    registroDestino = destinoLocal(repo, path, arquivo.destino);
    selecao = selecaoLocal(path, checkout, arquivo.caminhos);
    remotoOid = ponta(repo, envio, arquivo.ref);
    pontasEnvio = [...new Set([ponta(repo, envio, base), ponta(repo, envio, ref)].filter(Boolean))];
    commits = commitsNaoConfirmados(repo, head, [...pontasEnvio, ...(remotoOid ? [remotoOid] : [])]);
  }
  const partes = [repo, path, remoto, base, leitura, envio, baseOid, checkout, integrado, pr];
  if (arquivo) partes.push(arquivo, registroDestino, selecao, pontasEnvio, envioEfetivo);
  const identidade = hash(partes);
  const id = arquivo ? hash([identidade, remotoOid, commits]) : hash([identidade, remotoOid]);
  const resumo = { id, repo, worktree: path, remoto, base, baseOid, branch, head, dias, integrado, pr, remotoOid,
    acao: integrado ? 'remover-integrada' : remotoOid === head ? 'remover-com-copia' : 'enviar-conferir-remover' };
  if (arquivo) {
    const { entradas, ...pendenciasLocais } = checkout.estado;
    const foraDaSelecao = entradas.map(item => ({ status: item.slice(0, 2), caminho: item.slice(3) }))
      .filter(item => !arquivo.caminhos.includes(item.caminho));
    Object.assign(resumo, { acao: 'arquivar-selecao', selecao, pendenciasLocais, foraDaSelecao,
      commitsNaoConfirmadosNoDestino: commits,
      branchArquivo: arquivo.ref, destinoLocal: arquivo.destino,
      destinoEnvio: envioEfetivo.replace(/^(https:\/\/)[^/@]*@/i, '$1').replace(/^(https:\/\/[^?#]*).*$/i, '$1') });
  }
  return { resumo, identidade, checkout, envio, envioEfetivo, registroDestino };
}
function executarPedido() {
  // A inspeção de status compartilhada e cada processo Git devem ver o mesmo repositório.
  exigir(!Object.keys(process.env).some(k => /^(?:GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|REPLACE_REF_BASE|SHALLOW_FILE|GRAFT_FILE))$/.test(k)),
    'Execute fora de um ambiente com redirecionamento Git.');
  const { values: v, positionals: [modo, ...extra] } = parseArgs({ allowPositionals: true, options: {
    repo: { type: 'string' }, worktree: { type: 'string' }, remoto: { type: 'string' }, base: { type: 'string' },
    pr: { type: 'string' }, plano: { type: 'string' }, inativa: { type: 'boolean' },
    selecionar: { type: 'string', multiple: true }, 'branch-arquivo': { type: 'string' }, 'destino-local': { type: 'string' },
  } });
  exigir(!extra.length && v.repo && v.worktree, 'Informe --repo PASTA e --worktree PASTA.');
  const repo = realpathSync(v.repo);
  const path = resolve(v.worktree);
  if (['prever-remocao', 'remover'].includes(modo)) {
    exigir(v['destino-local'], 'Informe --destino-local com a cópia de recuperação.');
    const opts = { repo, path, destinoRecuperacao: resolve(v['destino-local']) };
    const remocao = preverRemocao(opts);
    if (modo === 'prever-remocao') return remocao.resumo;
    exigir(v.plano === remocao.resumo.id && v.inativa,
      'A remoção exige o plano atual de remoção e confirmação de sessão inativa.');
    return removerCheckout(opts, remocao);
  }
  exigir(['prever', 'aplicar'].includes(modo) && v.base && v.remoto,
    'Use prever|aplicar --repo PASTA --worktree PASTA --remoto NOME --base BRANCH.');
  exigir(/^[\w][\w.-]*$/.test(v.remoto) && !v.base.startsWith('-'), 'Nome de remoto ou base inválido.');
  const base = 'refs/heads/' + v.base;
  git(repo, ['check-ref-format', base], 'Base inválida.');
  exigir(!v.pr || /^[1-9][0-9]*$/.test(v.pr), 'Número de PR inválido.');
  let arquivo;
  if (v.selecionar || v['branch-arquivo'] !== undefined || v['destino-local'] !== undefined) {
    const caminhos = [...new Set(v.selecionar)].sort();
    exigir(caminhos.length && v['branch-arquivo'] && v['destino-local'],
      'A seleção exige --selecionar ARQUIVO, --branch-arquivo BRANCH e --destino-local PASTA.');
    const dadosLocais = /^(?:\.env(?:rc|\..*)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.ssh|\.aws|\.kube|\.docker|credentials(?:\..*)?|secrets?(?:\..*)?|id_(?:rsa|dsa|ecdsa|ed25519))$|\.(?:db|sqlite3?|mdb|duckdb|tfstate|tfvars)(?:[-.].*)?$|\.(?:key|pem|pfx|p12|kdbx)$/i;
    for (const caminho of caminhos) {
      exigir(!/[\\\u0000-\u001f\u007f\ufffd]/u.test(caminho) &&
        caminho.split('/').every(p => p && !['.', '..', '.git'].includes(p.toLowerCase()) && !dadosLocais.test(p)),
      'Seleção exige caminhos relativos e exclui nomes reservados, credenciais e bancos conhecidos.');
    }
    const ref = 'refs/heads/' + v['branch-arquivo'];
    git(repo, ['check-ref-format', ref], 'Branch de arquivo inválida.');
    arquivo = { caminhos, ref, destino: resolve(v['destino-local']) };
  }
  const opts = { repo, path, remoto: v.remoto, base, pr: v.pr, arquivo };
  const inicial = plano(opts);
  const p = inicial.resumo;
  if (modo === 'prever') return p;
  exigir(v.plano === p.id && v.inativa, 'Aplicação exige o plano atual e confirmação de sessão inativa.');
  if (arquivo) return aplicarSelecao(opts, inicial);
  const ref = 'refs/heads/' + p.branch;
  if (p.acao === 'enviar-conferir-remover') {
    executar(repo, ['push', '--porcelain', '--no-follow-tags', '--recurse-submodules=no', '--', inicial.envio, p.head + ':' + ref],
      'Push recusado ou inconclusivo. Worktree preservada.');
  }
  // A atualização esperada é somente a ponta da branch de backup. Refazer inclusive o status.
  const depois = plano(opts);
  exigir(depois.identidade === inicial.identidade, 'O plano mudou. Gere outra prévia.');
  if (!p.integrado) exigir(depois.resumo.remotoOid === p.head, 'A ponta consultada após o push diverge. Worktree preservada.');
  exigir(hash(local(repo, opts.path)) === hash(inicial.checkout), 'Checkout alterado durante a verificação.');
  executar(repo, ['worktree', 'remove', '--', opts.path], 'Git recusou remover a worktree.');
  return { ...p, remotoOid: depois.resumo.remotoOid, resultado: 'worktree removida', recuperacao: { branchLocal: p.branch, commit: p.head } };
}
try { console.log(JSON.stringify(executarPedido(), null, 2)); }
catch (err) {
  console.log(JSON.stringify({ resultado: 'preservar', motivo: err.message, recuperacao: err.recuperacao }));
  process.exitCode = 1;
}
