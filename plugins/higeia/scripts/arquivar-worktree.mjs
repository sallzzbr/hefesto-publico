import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { closeSync, constants, copyFileSync, cpSync, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync,
  readdirSync, readFileSync, readlinkSync, readSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { configSemFiltros, listarWorktrees, status } from './residuos.mjs';

const dia = 86_400_000;
const prazoCurto = 30_000;
// Um push roda hooks e envia objetos, e a remoção apaga árvores grandes. Cortar no meio deixa o estado incerto.
const prazoLongo = 10 * 60_000;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const exigir = (ok, motivo) => { if (!ok) throw new Error(motivo); };
const dentro = (path, root) => path === root || path.startsWith(root + sep);
const env = { ...process.env, GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1',
  GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'file:https:ssh:git' };

// Pares de letras comuns nas palavras de código, em português e inglês: a primeira letra de cada grupo e as que a seguem.
const paresComuns = new RegExp(('abcdfghiklmnoprstuvy baeilorsu cacdehiklorstuy dadefilorstu eabcdefghiklmnopqrstuvwxy faefilortu gaehilnorsu'
  + ' haeiot iabcdefglmnoprstvxz jaeu kaeios lacdefhilmnopstuvy mabeimopsu nacdefghiklnoprstuv oabcdefgiklmnoprstuvw paehiloprstu qu'
  + ' rabcdegiklmnoprstuvy sacefhilmopqstuy tacdefhilmoprstuy uabcdeilmnprstz vaeio waehio xaceipt yeprs zaei')
  .split(' ').map(grupo => `${grupo[0]}(?=[${grupo.slice(1)}])`).join('|'), 'gi');
// Um nome se lê, mesmo com sigla e número no meio, e um token não: mais de um terço dele, e pelo menos seis, é par de letras
// incomum ou troca entre letra e número. Sigla de até três letras não conta, e cada pasta do caminho é medida sozinha.
// Hexadecimal longo sai sempre, mesmo que seja só o número de um commit.
function pareceToken(palavra) {
  const quantos = (texto, padrao) => texto.match(padrao)?.length ?? 0;
  return /(?<![a-z\d])(?=\d*[a-f])[a-f\d]{16,}(?![a-z\d])/i.test(palavra) || palavra.split('/').some(parte => {
    const letras = parte.match(/[a-z]{4,}/gi)?.join(' ') ?? '', trocas = quantos(parte, /[a-z](?=\d)|\d(?=[a-z])/gi);
    const pares = trocas + quantos(letras, /[a-z](?=[a-z])/gi), estranhos = pares - quantos(letras, paresComuns);
    return estranhos >= 6 && estranhos * 3 > pares;
  });
}
function semSegredos(linha) {
  // Numa linha longa fica só o fim, sem o pedaço de palavra do corte: ele poderia ser o resto de uma senha.
  return (linha.length > 2000 ? linha.slice(-2000).replace(/^\S*/, '') : linha)
    // Chave privada sem rodapé ou sem cabeçalho: sai o resto da linha. A inteira já saiu antes de separar as linhas.
    .replace(/-{4,5} ?BEGIN (?:[A-Z\d]+ )*PRIVATE KEY.*/, '…').replace(/^.*-{4,5} ?END (?:[A-Z\d]+ )*PRIVATE KEY/, '…')
    // Uma senha sem escape pode ter barra, arroba e, entre aspas, espaço. Por isso sai tudo até a última arroba do endereço.
    .replace(/(['"]\w+:\/\/)[^'"]*@/g, '$1…@').replace(/(:(?:\\?\/){2}|%3A%2F%2F)\S*(?:@|%40)/gi, '$1…@')
    .replace(/(:\/\/[^\s?#]*)[?#]\S*?(['"]?)(?=\s|$)/g, '$1$2')
    // O hook também pode imprimir webhook, cabeçalho, variável de ambiente, opção de comando ou token solto.
    .replace(/(hooks\.slack\.com\/services|discord(?:app)?\.com\/api\/webhooks|api\.telegram\.org\/bot)\S*/gi, '$1…')
    .replace(/\b((?:authorization|cookie)["']?\s*[:=]\s*|bearer\s+).*/i, '$1…')
    // curl -u e --user: a palavra seguinte, com ou sem aspas, só é senha se tiver dois-pontos.
    .replace(/(?<![\w-])(-(?:[a-z\d#:]*u|-(?:proxy-)?user(?![\w-]))(?:['"]?[\s,=]+)?)((?:"(?:\\.|[^"\\])*(?:"|$)|'[^']*(?:'|$)|\\\s|[^\s"'])+)/gi,
      (tudo, opcao, valor) => valor.includes(':') ? opcao + '…' : tudo)
    .replace(/((?:token|secret|senha|passw(?:or)?d|[_-]pass(?![a-z])|passphrase|pwd|credential|_auth|[_-]key(?![a-z])|(?:api|access|private|account)key)[\w.-]{0,60}(?:["']?\s*(?:=>|:=|[=:])\s*|(?<=--[\w-]{0,60})\s+))(?:"(?:\\.|[^"\\])*"|'[^']*'|\S+)/gi, '$1…')
    .replace(/\b(?:gh[oprsu]_|github_pat_|glpat-|npm_(?=[a-z\d]{20})|xox[a-z]-|[rs]k[-_]|AKIA|AIza|eyJ)[\w.-]{12,}/gi, '…')
    .replace(/[\w+/.~-]{16,}={0,2}/g, palavra => pareceToken(palavra) ? '…' : palavra).trim();
}
function motivoDoGit(p) {
  // O hook costuma falar na saída padrão, e o git e o servidor na de erro. As dicas do git só tomariam o lugar do motivo.
  // A chave privada sai inteira antes de separar as linhas, porque a última linha dela pode ser curta e passar por palavra.
  const linhas = [p.stdout, p.stderr].flatMap(saida => (saida ?? '').replace(/\u001b\[[\d;]*[a-z]/gi, '')
    .replace(/-{4,5} ?BEGIN [A-Z\d ]*PRIVATE KEY(?:(?!-{4,5} ?BEGIN )[^])*?-{4,5} ?END [A-Z\d ]*PRIVATE KEY(?: BLOCK)?(?: ?-{4,5})?/g, '…')
    .split(/[\r\n]+/).map(linha => linha.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim())
    .filter(linha => linha && linha !== 'Done' && !/^(?:hint:|To \S+$)/.test(linha)).slice(-5).map(semSegredos).filter(Boolean)).join(' | ').slice(-1000);
  const causa = p.error?.code === 'ETIMEDOUT' ? `Tempo esgotado: o git passou de ${prazoLongo / 60_000} minutos.`
    : linhas ? '' : `O git saiu com ${p.error?.code ?? p.signal ?? 'código ' + p.status}.`;
  return [causa, linhas && 'Git: ' + linhas].filter(Boolean).join(' ');
}
function executar(cwd, args, falha, aceitos = [0], { ambiente = env, input, demorado = false } = {}) {
  const p = spawnSync('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd, env: ambiente, input, encoding: 'utf8', timeout: demorado ? prazoLongo : prazoCurto, maxBuffer: 16 * 1024 * 1024,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
  });
  const ok = aceitos.includes(p.status) && !p.error;
  exigir(ok, !ok && demorado ? falha + ' ' + motivoDoGit(p) : falha);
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
// Para onde o git de fato vai: as regras insteadOf ainda valem sobre o endereço que remote get-url devolve.
const enderecoEfetivo = (repo, url, config = []) => git(repo, [...config, 'ls-remote', '--get-url', '--', url]);
// No ssh o usuário faz parte do endereço. No https tudo antes da arroba pode ser credencial, também na forma https::https://.
const semCredencial = url => url.replace(/^((?:https::)?https:\/\/)(?:[^/?#]*@)?([^?#]*).*$/i, '$1$2').replace(/^((?:git\+)?ssh(?:\+git)?:\/\/[^/?#:@]*):[^/?#]*@/i, '$1@');
function enviar(repo, { envio, envioEfetivo }, refspec, extras = []) {
  // A conferência é por um remoto temporário. Pelo endereço, o git poderia responder por um remoto que tenha esse nome.
  const temporario = 'higeia-' + randomUUID(), url = ['-c', `remote.${temporario}.url=${envio}`];
  const fixo = [...url, '-c', `remote.${temporario}.pushurl=${envio}`];
  exigir(enderecoEfetivo(repo, temporario, fixo) === envioEfetivo, 'Destinos de push e consulta divergentes.');
  // Enviar pelo próprio endereço mantém o que o hook de pre-push recebe, e é por ele que o Git LFS acha o remoto de verdade.
  // Só serve se o git for ao mesmo lugar: uma regra pushInsteadOf ou um remoto com o endereço como nome mudaria o destino.
  const remotos = git(repo, [...url, 'remote', '-v']).split('\n');
  const direto = remotos.includes(`${temporario}\t${envioEfetivo} (push)`) && !remotos.some(linha => linha.split('\t')[0] === envio);
  executar(repo, [...(direto ? [] : fixo), 'push', '--porcelain', '--no-follow-tags', '--recurse-submodules=no', ...extras, '--',
    direto ? envio : temporario, refspec], 'Push recusado ou inconclusivo. Worktree preservada.', [0], { demorado: true });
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

const pendencias = ({ modificados, novos, ignorados }) =>
  `Pendências locais: ${modificados} modificadas, ${novos} novas e ${ignorados} ignoradas.`;

// Nomes que uma instalação, compilação ou abertura refaz. O resto pode ser a única cópia e só sai guardado.
const recriavel = /^(?:node_modules|bower_components|\.?venv|__pycache__|\.(?:pytest|mypy|ruff)_cache|\.(?:next|nuxt|svelte-kit|turbo|parcel-cache|angular|gradle|tox|nox|eslintcache|DS_Store)|Thumbs\.db|.+\.(?:py[co]|tsbuildinfo))$/;

function medirIgnorado(raiz, entrada) {
  const caminho = entrada.replace(/\/$/, '');
  const item = { caminho, bytes: 0, arquivos: 0, recriavel: recriavel.test(basename(caminho)) };
  const digest = createHash('sha256');
  const volume = lstatSync(raiz, { bigint: true }).dev;
  function visitar(path) {
    const st = lstatSync(path, { bigint: true });
    if (st.dev !== volume) { item.impedimento = 'outro volume montado dentro'; return; }
    digest.update(JSON.stringify([path, String(st.mode), String(st.size), String(st.mtimeNs), String(st.ino)]) + '\n');
    const nomes = st.isDirectory() ? readdirSync(path).sort() : [];
    // Mover ou apagar um repositório aninhado perde commits ou quebra o vínculo de outra worktree. O bare não tem .git.
    if (basename(path).toLowerCase() === '.git' || ['HEAD', 'objects', 'refs'].every(nome => nomes.includes(nome))) {
      item.impedimento = 'repositório ou worktree dentro';
    }
    if (st.isDirectory()) return nomes.forEach(nome => visitar(join(path, nome)));
    item.arquivos++;
    item.bytes += process.platform === 'win32' ? Number(st.size) : Number(st.blocks) * 512;
  }
  try { visitar(join(raiz, caminho)); }
  catch (err) { throw new Error(`Arquivo ignorado ilegível (${err.code}): ${caminho}. Worktree preservada.`); }
  return { ...item, estado: digest.digest('hex') };
}

const caminhoRastreado = linha => linha.slice(linha.indexOf('\t') + 1);
// O git status não mostra um .git numa pasta com arquivo versionado dentro, e a retirada apagaria os commits dele.
function repositoriosInternos(raiz, indice) {
  const pastas = new Set();
  for (const caminho of indice.map(caminhoRastreado)) {
    for (let pasta = dirname(caminho); pasta !== '.' && !pastas.has(pasta); pasta = dirname(pasta)) pastas.add(pasta);
  }
  return [...pastas].filter(pasta => {
    try { return readdirSync(join(raiz, pasta)).some(nome => nome.toLowerCase() === '.git'); }
    catch (err) { throw new Error(`Pasta versionada ilegível ou com nome fora de UTF-8 (${err.code}): ${pasta}. Worktree preservada.`); }
  });
}

// uv, ruff, mypy e pytest gravam um .gitignore com * na própria pasta. Sem regra no projeto, o git lista o miolo em
// pedaços. A pasta vira um item só se ela se ignora assim ou se cada pedaço já é recriável pelo nome. Um .env ou um
// arquivo que só a regra do projeto ignora continua à vista, porque pode ser a única cópia.
function juntarRecriaveis(entradas, indice) {
  const rastreados = indice.map(caminhoRastreado), conferidas = new Map();
  function juntar(pasta) {
    const nomes = entradas.filter(entrada => entrada.startsWith(pasta)).map(entrada => basename(entrada));
    return (entradas.includes(pasta + '.gitignore') || nomes.every(nome => recriavel.test(nome)))
      && !nomes.some(nomeSensivel) && !rastreados.some(path => path.startsWith(pasta));
  }
  return [...new Set(entradas.map(entrada => {
    const partes = entrada.split('/'), i = partes.findIndex(nome => recriavel.test(nome));
    const pasta = partes.slice(0, i + 1).join('/') + '/';
    if (i < 0 || pasta.length >= entrada.length) return entrada;
    if (!conferidas.has(pasta)) conferidas.set(pasta, juntar(pasta));
    return conferidas.get(pasta) ? pasta : entrada;
  }))];
}

function local(repo, path, { selecionar = false, comIgnorados = false } = {}) {
  const lista = listarWorktrees(git(repo, ['worktree', 'list', '--porcelain', '-z']));
  const w = lista.find(item => resolve(item.worktree) === path);
  exigir(w && w !== lista[0] && !w.bare && !w.detached && !('prunable' in w) && !('locked' in w)
    && w.branch?.startsWith('refs/heads/'), 'Exige worktree secundária registrada, presente, destravada e com branch.');
  exigir(realpathSync(path) === path && !dentro(realpathSync(process.cwd()), path)
    && !dentroDeAlguma(repo, [path]), 'Caminho redirecionado ou em uso por esta execução.');
  const gerenciada = [process.env.CODEX_HOME, process.env.CLAUDE_CONFIG_DIR].filter(Boolean)
    .some(root => dentro(path, resolve(root, 'worktrees')));
  exigir(!gerenciada && !/[\\/][.](?:codex|claude)[\\/]worktrees(?:[\\/]|$)/i.test(path)
    && ![path, dirname(path)].some(dir => existsSync(join(dir, '.codex-worktree-name'))),
  'Worktree gerenciada pelo aplicativo. Confira o chat proprietário.');
  // Uma worktree interna iria junto, e um git worktree prune depois disso perderia os commits feitos só nela. Se a pasta dela já
  // saiu dali, a retirada não toca no registro, e recusar levaria a pessoa a apagá-lo.
  const internas = lista.map(item => resolve(item.worktree))
    .filter(outra => outra !== path && existsSync(outra) && dentroDeAlguma(outra, [path]));
  exigir(!internas.length, `Outra worktree do projeto dentro desta: ${internas.join(', ')}. `
    + 'Leve-a para fora com git worktree move ou, se ela não serve mais, confira os commits dela antes de git worktree remove. '
    + 'Apague também a pasta vazia que sobrar e gere outra prévia.');
  const admin = git(path, ['rev-parse', '--absolute-git-dir']);
  exigir(resolve(git(path, ['rev-parse', '--show-toplevel'])) === path
    && git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir']) === git(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
    && git(path, ['symbolic-ref', 'HEAD']) === w.branch && git(path, ['rev-parse', 'HEAD']) === w.HEAD,
  'Checkout, branch e registro Git divergentes.');
  const sinais = ['index.lock', 'HEAD.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD',
    'BISECT_START', 'rebase-merge', 'rebase-apply', 'sequencer', 'AUTO_MERGE'];
  exigir(!sinais.some(s => existsSync(join(admin, s))), 'Operação Git em andamento.');
  const estado = status(path, true, selecionar || comIgnorados);
  exigir(!estado.erro, estado.erro);
  exigir(!estado.submodulosPossiveis, 'Worktree com configuração de submódulos.');
  exigir(selecionar || (!estado.modificados && !estado.novos && (comIgnorados || !estado.ignorados)), pendencias(estado));
  const indice = entradasIndice(path);
  exigir(!indice.some(s => /^(?:[a-zS] |. 160000 )/.test(s)), 'Índice com entradas ocultas ou submódulo.');
  const reflog = git(path, ['rev-parse', '--path-format=absolute', '--git-path', 'logs/' + w.branch]);
  const datas = ['HEAD', 'index'].map(f => statSync(join(admin, f)).mtimeMs);
  for (const f of [join(admin, 'logs', 'HEAD'), reflog]) if (existsSync(f)) datas.push(statSync(f).mtimeMs);
  const atividade = Math.max(...datas, Number(git(path, ['show', '-s', '--format=%ct', w.HEAD])) * 1000);
  const st = statSync(admin);
  const checkout = { ref: w.branch, head: w.HEAD, atividade, registro: [st.dev, st.ino, st.birthtimeMs] };
  if (selecionar) Object.assign(checkout, { estado, indice: hash(indice) });
  if (comIgnorados) {
    const internos = repositoriosInternos(path, indice);
    exigir(!internos.length, `Repositório ou worktree dentro da pasta versionada ${internos.join(', ')}. `
      + 'Os commits dele sumiriam na retirada. Leve o .git dele para fora desta worktree e gere outra prévia.');
    checkout.ignorados = juntarRecriaveis(estado.entradas.map(linha => linha.slice(3)), indice).map(caminho => medirIgnorado(path, caminho));
  }
  return checkout;
}

// O reflog de HEAD some junto com a worktree. O da branch fica no repositório e segue guardando o que amend, rebase
// e reset trocaram. A prévia mostra todos, mas só ganha referência nova o commit que perderia a última.
function commitsSoltos(repo, path, ref) {
  const falha = 'Falhou a leitura do histórico local da worktree.';
  const reflog = (cwd, nome) => git(cwd, ['rev-list', '--walk-reflogs', nome], falha).split('\n').filter(Boolean);
  const historico = reflog(path, 'HEAD');
  if (!historico.length) return { lista: [], pontas: [] };
  const semReferencia = excluidos => executar(repo, ['log', '--stdin', '--no-show-signature', '--format=%H%x09%P%x09%s', '--not', '--all'],
    falha, [0], { input: [...historico, ...excluidos.map(oid => '^' + oid), ''].join('\n') }).stdout
    .split('\n').filter(Boolean).map(linha => {
      const [oid, pais, ...assunto] = linha.split('\t');
      return { oid, pais: pais.split(' '), assunto: assunto.join('\t') };
    });
  const emRisco = semReferencia(reflog(repo, ref));
  const pais = new Set(emRisco.flatMap(commit => commit.pais));
  return {
    lista: semReferencia([]).map(({ oid, assunto }) => ({ oid, assunto,
      recuperacao: emRisco.some(commit => commit.oid === oid) ? 'a retirada cria uma referência local' : 'segue no reflog da branch' })),
    pontas: emRisco.map(commit => commit.oid).filter(oid => !pais.has(oid)),
  };
}
function guardarCommitsSoltos(repo, path, pontas) {
  return pontas.map(commit => {
    const ref = 'refs/higeia/recuperacao/' + hash([path, commit]);
    git(repo, ['update-ref', ref, commit], 'Falhou a referência dos commits soltos. Worktree preservada.');
    return { ref, commit };
  });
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

const chavePrivada = /-{4,5} ?BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)? ?-{4,5}|PuTTY-User-Key-File-\d/;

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
    // Em UTF-16 cada letra vem com um byte nulo ao lado.
    exigir(!chavePrivada.test(conteudo?.toString('latin1').replaceAll('\0', '') ?? ''),
      `Seleção recusa ${caminho}: o conteúdo tem cabeçalho de chave privada. Tire-o da seleção; a cópia local guarda o arquivo.`);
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

// O texto do caminho não identifica a pasta: a caixa das letras varia, e no Mac /System/Volumes/Data é outro nome para o
// disco inteiro, que nem o realpath desfaz. O dispositivo e o inode são os mesmos por qualquer nome.
function noDisco(path) {
  const st = statSync(path, { bigint: true });
  return st.dev + ':' + st.ino;
}
function dentroDeAlguma(path, raizes) {
  const proibidas = new Set(raizes.map(noDisco));
  for (let dir = path; ; dir = dirname(dir)) {
    if (proibidas.has(noDisco(dir))) return true;
    if (dir === dirname(dir)) return false;
  }
}
function destinoLocal(repo, path, destino, existente = false) {
  const pasta = dirname(destino);
  const st = lstat(pasta, { bigint: true });
  const alvo = lstat(destino, { bigint: true });
  // A remoção também apaga a pasta da worktree dentro do .git comum, e noutra worktree um .env guardado ficaria pronto
  // para um git add.
  const proibidas = [path, repo, git(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
    ...listarWorktrees(git(repo, ['worktree', 'list', '--porcelain', '-z'])).map(w => w.worktree)].filter(raiz => existsSync(raiz));
  exigir(st?.isDirectory() && realpathSync(pasta) === pasta
    && (existente ? alvo?.isDirectory() && alvo.dev === st.dev : !alvo)
    && st.dev === statSync(path, { bigint: true }).dev
    && !dentroDeAlguma(existente ? destino : pasta, proibidas),
  existente ? 'Destino local sem recuperação verificável.' : 'Destino local exige pasta nova, fora dos checkouts e do .git e no mesmo volume.');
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
    && identidadeCheckout(local(repo, path, { selecionar: true })) === identidadeCheckout(inicial.checkout),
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
  const checkout = local(repo, path, { selecionar: true });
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
  const envioEfetivo = enderecoEfetivo(repo, envio);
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
  const soltos = commitsSoltos(repo, path, checkout.ref);
  // Um ID de arquivamento nunca autoriza a retirada.
  const id = 'remocao-' + hash([repo, path, destinoRecuperacao, recibo, identidade, dadosCheckout,
    dadosCopia, remotoOid, envioEfetivo, indiceLocalOid, soltos]);
  return { resumo: { id, acao: 'remover-worktree-arquivada', worktree: path, branch: branchLocal,
    head: checkout.head, destinoLocal: destinoRecuperacao, commitsSoltos: soltos.lista, recuperacao },
  integridade, admin, indiceCheckout: checkout.indice, soltos };
}

function removerCheckout(opts, plano) {
  const { repo, path, destinoRecuperacao } = opts;
  const { resumo, integridade, admin, indiceCheckout, soltos } = plano;
  const { recuperacao } = resumo;
  const retirado = join(destinoRecuperacao, 'checkout-retirado');
  const copiaAnterior = join(destinoRecuperacao, 'copia-anterior');
  const ponteiro = join(destinoRecuperacao, 'ponteiro-git');
  exigir([retirado, copiaAnterior, ponteiro].every(alvo => !lstat(alvo)),
    'A pasta de recuperação contém uma retirada incompleta. Confira os arquivos.');
  if (soltos.pontas.length) recuperacao.refsCommitsSoltos = guardarCommitsSoltos(repo, path, soltos.pontas);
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
      'Git não encerrou o registro. Confira os arquivos locais.', [0], { demorado: true });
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
  // A branch tem de continuar ausente, mesmo se um push concorrente permitisse fast-forward.
  if (!resumo.remotoOid) enviar(repo, inicial, commit + ':' + arquivo.ref, ['--force-with-lease=' + arquivo.ref + ':']);
  exigir(ponta(repo, envio, arquivo.ref) === commit,
    'A ponta remota diverge do commit de arquivo. Worktree preservada.');
  const recuperacao = { branchLocal: resumo.branch, branchRemota: arquivo.ref, commit,
    dados: join(arquivo.destino, 'dados'), indice: join(arquivo.destino, 'indice') };
  try {
    const depois = plano(opts);
    exigir(depois.identidade === identidade && depois.resumo.remotoOid === commit,
      'O plano mudou após o envio. Worktree preservada.');
    const checkout = local(repo, path, { selecionar: true });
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

const mostrarIgnorado = ({ estado, ...item }) => item;

// Cada ignorado precisa de um destino dito pela pessoa: o que se recria pode ser descartado, o resto vai para a pasta.
function destinarIgnorados(itens, { descartar, pasta }) {
  const escolhidos = new Set();
  for (const alvo of descartar) {
    // Um nome sem barra vale para todos os itens com esse nome, como cada node_modules de um monorepo.
    const caminho = alvo.replace(/\/$/, '');
    const achados = itens.filter(item => (alvo.includes('/') ? item.caminho : basename(item.caminho)) === caminho);
    exigir(achados.length, `Item fora da lista de ignorados: ${alvo}. Gere outra prévia.`);
    exigir(achados.every(item => item.recriavel), `Só itens recriáveis podem ser descartados: ${alvo}. Use --guardar-ignorados.`);
    achados.forEach(item => escolhidos.add(item));
  }
  const descartaveis = itens.filter(item => escolhidos.has(item)), guardar = itens.filter(item => !escolhidos.has(item));
  const presos = itens.filter(item => item.impedimento);
  if (presos.length || (guardar.length && !pasta)) {
    const erro = new Error(pendencias({ modificados: 0, novos: 0, ignorados: itens.length }) + (presos.length
      ? ` Resolva antes o item com impedimento: ${presos[0].caminho} (${presos[0].impedimento}).`
      : ' A branch já está integrada. Escolha o que descartar com --descartar-ignorado, só entre os recriáveis, e guarde o resto com --guardar-ignorados PASTA.'));
    erro.ignorados = itens.map(mostrarIgnorado);
    throw erro;
  }
  return { descartar: descartaveis, guardar, pasta };
}

function guardarIgnorados({ repo, path }, { guardar, pasta }, resumo) {
  const dados = join(pasta, 'dados');
  mkdirSync(dados, { mode: 0o700 });
  writeFileSync(join(pasta, 'higeia-recuperacao.json'), JSON.stringify({ versao: 'ignorados-1', repo, origem: path,
    branchLocal: resumo.branch, head: resumo.head, ignorados: guardar.map(item => item.caminho) }, null, 2) + '\n',
  { flag: 'wx', mode: 0o600 });
  for (const { caminho } of guardar) {
    mkdirSync(dirname(join(dados, caminho)), { recursive: true, mode: 0o700 });
    renameSync(join(path, caminho), join(dados, caminho));
  }
}
function apagarPastasVazias(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) if (item.isDirectory()) apagarPastasVazias(join(dir, item.name));
  rmdirSync(dir);
}
// Só devolve a um checkout inteiro. Se o git já apagou parte dele, os arquivos ficam seguros na pasta.
function devolverIgnorados(path, { guardar, pasta }) {
  try {
    // Sem o .git, uma worktree dentro do projeto passa a responder pelo repositório de fora.
    if (resolve(git(path, ['rev-parse', '--show-toplevel'])) !== path) return false;
    const estado = status(path);
    if (estado.erro || estado.modificados) return false;
    const pares = guardar.map(({ caminho }) => [join(pasta, 'dados', caminho), join(path, caminho)]);
    for (const [guardado, original] of pares) if (lstat(guardado) && !lstat(original)) renameSync(guardado, original);
    if (pares.some(([guardado]) => lstat(guardado))) return false;
    rmSync(join(pasta, 'higeia-recuperacao.json'), { force: true });
    apagarPastasVazias(pasta);
    return true;
  } catch {
    // O erro que interrompeu a retirada é o que interessa. A resposta continua apontando a pasta.
    return false;
  }
}

function retirarWorktree(opts, { resumo, checkout, ignorados, soltos }) {
  const { repo, path } = opts;
  const recuperacao = { branchLocal: resumo.branch, commit: resumo.head };
  try {
    if (soltos.pontas.length) recuperacao.refsCommitsSoltos = guardarCommitsSoltos(repo, path, soltos.pontas);
    if (ignorados.guardar.length) {
      mkdirSync(ignorados.pasta, { mode: 0o700 });
      recuperacao.ignorados = join(ignorados.pasta, 'dados');
      guardarIgnorados(opts, ignorados, resumo);
      exigir(hash(local(repo, path, { comIgnorados: true })) === hash({ ...checkout, ignorados: ignorados.descartar }),
        'O checkout mudou ao guardar os ignorados. Worktree preservada.');
    }
    executar(repo, ['worktree', 'remove', '--', path], 'O Git não concluiu a remoção. A pasta pode estar incompleta e o registro'
      + ' da worktree pode já ter saído. Os commits estão salvos na branch local.', [0], { demorado: true });
  } catch (err) {
    err.recuperacao = recuperacao;
    if (recuperacao.ignorados && devolverIgnorados(path, ignorados)) delete recuperacao.ignorados;
    throw err;
  }
  return recuperacao;
}

function plano(opts) {
  const { repo, path, remoto, base, arquivo } = opts;
  const checkout = local(repo, path, arquivo ? { selecionar: true } : { comIgnorados: true });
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
  exigir(arquivo || integrado || !checkout.ignorados.length,
    pendencias({ modificados: 0, novos: 0, ignorados: checkout.ignorados?.length }));
  if (!integrado) {
    exigir(dias >= 14, `Merge sem comprovação. Atividade mais recente há ${dias} dia(s), mínimo de 14 dias.`);
    const rastreio = git(repo, ['for-each-ref', '--format=%(upstream:remotename)%09%(upstream:remoteref)', ref]).split('\n')[0];
    exigir(!rastreio.trim() || rastreio === remoto + '\t' + ref, 'Upstream diferente do destino de arquivamento.');
    if (!arquivo) remotoOid = ponta(repo, envio, ref);
  }
  const envioEfetivo = arquivo || !integrado ? enderecoEfetivo(repo, envio) : undefined;
  let selecao, registroDestino, commits, pontasEnvio;
  if (arquivo) {
    exigir(arquivo.ref !== ref && arquivo.ref !== base, 'A branch de arquivo deve ser diferente da base e da branch de trabalho.');
    registroDestino = destinoLocal(repo, path, arquivo.destino);
    selecao = selecaoLocal(path, checkout, arquivo.caminhos);
    remotoOid = ponta(repo, envio, arquivo.ref);
    pontasEnvio = [...new Set([ponta(repo, envio, base), ponta(repo, envio, ref)].filter(Boolean))];
    commits = commitsNaoConfirmados(repo, head, [...pontasEnvio, ...(remotoOid ? [remotoOid] : [])]);
  }
  const partes = [repo, path, remoto, base, leitura, envio, envioEfetivo, baseOid, checkout, integrado, pr];
  if (arquivo) partes.push(arquivo, registroDestino, selecao, pontasEnvio);
  const ignorados = arquivo ? null : destinarIgnorados(checkout.ignorados, opts.ignorados);
  const soltos = arquivo ? null : commitsSoltos(repo, path, ref);
  if (!arquivo) partes.push(ignorados, ignorados.guardar.length && destinoLocal(repo, path, ignorados.pasta), soltos);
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
      branchArquivo: arquivo.ref, destinoLocal: arquivo.destino });
  }
  if (['arquivar-selecao', 'enviar-conferir-remover'].includes(resumo.acao)) resumo.destinoEnvio = semCredencial(envioEfetivo);
  if (soltos) resumo.commitsSoltos = soltos.lista;
  if (checkout.ignorados?.length) {
    resumo.ignorados = { descartar: ignorados.descartar.map(mostrarIgnorado), guardar: ignorados.guardar.map(mostrarIgnorado),
      ...(ignorados.guardar.length ? { destinoLocal: ignorados.pasta } : {}) };
  }
  return { resumo, identidade, checkout, envio, envioEfetivo, registroDestino, ignorados, soltos };
}

const nomesSensiveis = [
  /^(?:\.envrc|[._]netrc|\.npmrc|\.pypirc|\.pgpass|pgpass\.conf|\.htpasswd|\.dockercfg|\.git-credentials|\.ssh|\.aws|\.kube|\.docker|\.gnupg|id_(?:rsa|dsa|ecdsa|ed25519))$/,
  /^(?:rootkey\.csv|.*accesskeys?\.csv|token\.json|kubeconfig(?:\..*)?|keystore\.properties|\.dev\.vars|\.vault-token|rclone\.conf|\.my\.cnf|\.auth|(?:senha|password)s?\.md)$/,
  /\.env(?![a-z]).*$/,
  /\.(?:db|sqlite3?|mdb|duckdb|tfstate|tfvars)(?:[-.].*)?$/,
  /\.(?:key|pem|pfx|p12|p8|jks|keystore|ppk|kdbx)$/,
  // "secret" seguido de "ar" é secretaria ou secretário, palavras comuns em português.
  /credential|credencia(?:l|is)|secret(?!ar)|service[^a-z]*account(?!ing|ant)|(?:^|[^a-z])creds(?:[^a-z]|$)/,
  /(?:^|[^a-z])(?:senha|password|passwd|(?:senhas|passwords)(?:[^a-z].*)?)\.(?:txt|csv|tsv|xlsx?|ods|docx?|odt|rtf|json|ya?ml|ini|cfg|conf|toml)$/,
];
function nomeSensivel(nome) {
  const simples = nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return nomesSensiveis.some(padrao => padrao.test(simples));
}

function executarPedido() {
  // A inspeção de status compartilhada e cada processo Git devem ver o mesmo repositório.
  exigir(!Object.keys(process.env).some(k => /^(?:GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|REPLACE_REF_BASE|SHALLOW_FILE|GRAFT_FILE))$/.test(k)),
    'Execute fora de um ambiente com redirecionamento Git.');
  const { values: v, positionals: [modo, ...extra] } = parseArgs({ allowPositionals: true, options: {
    repo: { type: 'string' }, worktree: { type: 'string' }, remoto: { type: 'string' }, base: { type: 'string' },
    pr: { type: 'string' }, plano: { type: 'string' }, inativa: { type: 'boolean' },
    selecionar: { type: 'string', multiple: true }, 'branch-arquivo': { type: 'string' }, 'destino-local': { type: 'string' },
    'descartar-ignorado': { type: 'string', multiple: true }, 'guardar-ignorados': { type: 'string' },
  } });
  exigir(!extra.length && v.repo && v.worktree, 'Informe --repo PASTA e --worktree PASTA.');
  const repo = realpathSync.native(v.repo);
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
  const ignorados = { descartar: v['descartar-ignorado'] ?? [], pasta: v['guardar-ignorados'] && resolve(v['guardar-ignorados']) };
  let arquivo;
  if (v.selecionar || v['branch-arquivo'] !== undefined || v['destino-local'] !== undefined) {
    exigir(!ignorados.descartar.length && !ignorados.pasta, 'A seleção já guarda os ignorados na cópia local. Use uma opção por vez.');
    const caminhos = [...new Set(v.selecionar)].sort();
    exigir(caminhos.length && v['branch-arquivo'] && v['destino-local'],
      'A seleção exige --selecionar ARQUIVO, --branch-arquivo BRANCH e --destino-local PASTA.');
    for (const caminho of caminhos) {
      const partes = caminho.split('/');
      exigir(!/[\\\u0000-\u001f\u007f\ufffd]/u.test(caminho)
        && partes.every(p => p && !['.', '..', '.git'].includes(p.toLowerCase())), 'Seleção exige caminhos relativos e exclui nomes reservados.');
      exigir(!partes.some(nomeSensivel), `Seleção recusa ${caminho}: nome comum de credencial, chave ou banco. Tire-o da seleção; a cópia local guarda o arquivo.`);
    }
    const ref = 'refs/heads/' + v['branch-arquivo'];
    git(repo, ['check-ref-format', ref], 'Branch de arquivo inválida.');
    arquivo = { caminhos, ref, destino: resolve(v['destino-local']) };
  }
  const opts = { repo, path, remoto: v.remoto, base, pr: v.pr, arquivo, ignorados };
  const inicial = plano(opts);
  const p = inicial.resumo;
  if (modo === 'prever') return p;
  exigir(v.plano === p.id && v.inativa, 'Aplicação exige o plano atual e confirmação de sessão inativa.');
  if (arquivo) return aplicarSelecao(opts, inicial);
  const ref = 'refs/heads/' + p.branch;
  if (p.acao === 'enviar-conferir-remover') enviar(repo, inicial, p.head + ':' + ref);
  // A atualização esperada é somente a ponta da branch de backup. Refazer inclusive o status.
  const depois = plano(opts);
  exigir(depois.identidade === inicial.identidade, 'O plano mudou. Gere outra prévia.');
  if (!p.integrado) exigir(depois.resumo.remotoOid === p.head, 'A ponta consultada após o push diverge. Worktree preservada.');
  exigir(hash(local(repo, opts.path, { comIgnorados: true })) === hash(inicial.checkout), 'Checkout alterado durante a verificação.');
  const recuperacao = retirarWorktree(opts, inicial);
  return { ...p, remotoOid: depois.resumo.remotoOid, resultado: 'worktree removida', recuperacao };
}
try { console.log(JSON.stringify(executarPedido(), null, 2)); }
catch (err) {
  console.log(JSON.stringify({ resultado: 'preservar', motivo: err.message, ignorados: err.ignorados, recuperacao: err.recuperacao }));
  process.exitCode = 1;
}
