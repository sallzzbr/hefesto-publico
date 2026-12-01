// A exclusão local do Git só é alterada após confirmação da proposta correspondente.
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync, constants, fchmodSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync,
  readFileSync, realpathSync, renameSync, statfsSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, parse, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export class ArchiveError extends Error {
  constructor(reason, status = 'indisponivel', details = {}) {
    super(reason);
    this.result = { status, reason, ...details };
  }
}

const unavailable = (reason) => new ArchiveError(reason);
// Comporta todos os campos aceitos, incluindo os 30 caminhos de escopo em UTF-8.
export const MAX_CARD_BYTES = 64 * 1024;
const defaultArchive = '.odin/aprendizados';
// APFS no macOS. Linux: ext, Btrfs, XFS, tmpfs e overlay local.
const localFilesystems = {
  darwin: new Set([26]),
  linux: new Set([0xef53, 0x9123683e, 0x58465342, 0x01021994, 0x794c7630]),
};
const pathComponent = /^[\p{L}\p{N}_. -]+$/u;

export function relativePath(value) {
  if (typeof value !== 'string' || value.length > 350 || value.split('/').some(
    (part) => !pathComponent.test(part) || part.trim() !== part || part === '.' || part === '..' || part.toLowerCase() === '.git',
  )) throw unavailable('caminho-invalido');
  return value;
}

function metadata(path) {
  try {
    return lstatSync(path, { bigint: true });
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function checkMacAcl(path, systemAncestor = false) {
  if (process.platform !== 'darwin') return;
  const result = spawnSync('/bin/ls', ['-lde', path], {
    encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' },
  });
  if (result.status !== 0) throw unavailable('permissoes-inconclusivas');
  const acl = result.stdout.split('\n').slice(1).filter((line) => /^\s*\d+:/.test(line));
  if (acl.some((entry) => !systemAncestor || /\ballow\b/.test(entry))) {
    throw unavailable('permissoes-inseguras');
  }
}

function checkDirectory(path, st, { privateDirectory = false, systemAncestor = false } = {}) {
  if (st.isSymbolicLink()) throw unavailable('caminho-redirecionado');
  if (!st.isDirectory()) throw unavailable('destino-nao-e-diretorio');
  const owner = BigInt(process.getuid());
  const allowedOwner = st.uid === owner || (systemAncestor && st.uid === 0n);
  const stickySystemDirectory = systemAncestor && st.uid === 0n && (st.mode & 0o1000n) !== 0n;
  const forbidden = privateDirectory ? 0o077n : 0o022n;
  if (!allowedOwner || ((st.mode & forbidden) !== 0n && !stickySystemDirectory)) {
    throw unavailable('permissoes-inseguras');
  }
  checkMacAcl(path, systemAncestor);
}

function git(cwd, args, accepted = [0]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const syntax = args[0] === 'check-ignore' ? [] : ['--literal-pathspecs'];
  const result = spawnSync('git', [...syntax, '-c', 'core.fsmonitor=false', ...args], {
    cwd, encoding: 'utf8', env: { ...env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
  });
  if (!accepted.includes(result.status)) throw unavailable('git-inconclusivo');
  return result;
}

function repository(workspace) {
  const result = git(workspace, ['rev-parse', '--show-toplevel'], [0, 128]);
  if (result.status === 128 && /^fatal: not a git repository\b/.test(result.stderr)) return null;
  if (result.status !== 0) throw unavailable('git-inconclusivo');
  if (realpathSync(result.stdout.trim()) !== workspace) throw unavailable('raiz-git-divergente');
  const common = git(workspace, ['rev-parse', '--path-format=absolute', '--git-common-dir']).stdout.trim();
  const head = git(workspace, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], [0, 1]);
  if (head.status === 1) {
    const branch = git(workspace, ['symbolic-ref', '--quiet', 'HEAD']).stdout.trim();
    if (git(workspace, ['show-ref', '--verify', '--quiet', branch], [0, 1]).status !== 1) {
      throw unavailable('git-inconclusivo');
    }
  }
  return { common: realpathSync(common), head: head.stdout.trim() };
}

function verifyUntracked(context, name) {
  const { workspace, repo } = context;
  if (!repo) return;
  const inIndex = git(workspace, ['ls-files', '-z', '--', name]).stdout;
  const inHead = repo.head && git(workspace, ['ls-tree', '-rz', '--name-only', repo.head, '--', name]).stdout;
  if (inIndex || inHead) throw unavailable('destino-rastreado');
}

function isIgnored(workspace, name) {
  return git(workspace, ['check-ignore', '--quiet', '--no-index', '--', name], [0, 1]).status === 0;
}

function verifyGitDestination(context, name, directory = false) {
  verifyUntracked(context, name);
  if (context.repo && !isIgnored(context.workspace, directory ? name + '/' : name)) {
    throw unavailable('destino-nao-ignorado');
  }
}

function checkLocalFilesystem(path) {
  const types = localFilesystems[process.platform];
  if (!types || !types.has(statfsSync(path).type >>> 0)) throw unavailable('volume-nao-verificado');
}

export function fileIdentity(st) {
  return st ? [String(st.dev), String(st.ino)] : null;
}

export function openArchive(request, { allowUnignored = false } = {}) {
  if (request.access?.individual !== true) throw unavailable('sessao-nao-individual');
  if (request.access.localOnly !== true) throw unavailable('localidade-nao-confirmada');
  if (!localFilesystems[process.platform]) throw unavailable('permissoes-inconclusivas');

  const active = realpathSync(process.cwd());
  const workspace = request.workspace ?? active;
  if (typeof workspace !== 'string' || !isAbsolute(workspace) || resolve(workspace) !== workspace) {
    throw unavailable('workspace-invalido');
  }
  if (workspace !== active && request.linked !== true) throw unavailable('workspace-nao-vinculado');
  if (realpathSync(workspace) !== workspace) throw unavailable('caminho-redirecionado');

  const archiveInput = request.archive ?? defaultArchive;
  if (typeof archiveInput !== 'string') throw unavailable('caminho-invalido');
  const archive = relativePath(archiveInput.replace(/^\.\//, '').replace(/\/$/, ''));
  const resourceRoot = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
  const packageRoot = metadata(join(resourceRoot, '.claude-plugin', 'plugin.json')) ? resourceRoot : dirname(resourceRoot);
  const destination = join(workspace, archive);
  if (destination === packageRoot || destination.startsWith(packageRoot + '/') || packageRoot.startsWith(destination + '/')) {
    throw unavailable('destino-no-pacote');
  }
  if (/(?:^|\/)(?:CloudStorage|Mobile Documents|Dropbox|OneDrive(?: - [^/]+)?|Google Drive|Shared|Public)(?:\/|$)/i
    .test(destination)) throw unavailable('local-compartilhado');
  // Um ancestral não pode ser substituído por outro usuário. O /tmp com sticky bit é permitido.
  for (let parent = dirname(workspace); parent !== parse(parent).root; parent = dirname(parent)) {
    checkDirectory(parent, lstatSync(parent, { bigint: true }), { systemAncestor: true });
  }
  checkDirectory(workspace, lstatSync(workspace, { bigint: true }));
  checkLocalFilesystem(workspace);
  const repo = repository(workspace);
  if (workspace !== active && (!repo || repository(active)?.common !== repo.common)) {
    throw unavailable('workspace-nao-vinculado');
  }
  const context = { workspace, archive, dir: destination, repo };
  const anchors = { '.': fileIdentity(lstatSync(workspace, { bigint: true })) };
  let path = workspace;
  let belowWorkspace = '';
  for (const part of archive.split('/')) {
    path = join(path, part);
    belowWorkspace = belowWorkspace ? belowWorkspace + '/' + part : part;
    const st = metadata(path);
    if (!st) break;
    const insideArchive = path === context.dir;
    checkDirectory(path, st, { privateDirectory: insideArchive });
    if (metadata(join(path, '.git'))) throw unavailable('repositorio-aninhado');
    checkLocalFilesystem(path);
    anchors[belowWorkspace] = fileIdentity(st);
  }
  context.anchors = anchors;
  context.exists = Object.hasOwn(anchors, archive);
  if (allowUnignored) verifyUntracked(context, archive);
  else verifyGitDestination(context, archive, true);
  return context;
}

export function exclusionSnapshot(context) {
  const { workspace, archive, repo } = context;
  if (!repo || isIgnored(workspace, archive + '/')) return null;
  if (repo.common !== join(workspace, '.git')) throw unavailable('exclusao-exige-raiz-git-persistente');
  const rule = git(workspace, ['check-ignore', '-v', '--no-index', '--', archive + '/'], [0, 1]);
  if (rule.stdout.split('\t', 1)[0].split(':').slice(2).join(':').startsWith('!')) {
    throw unavailable('regra-git-conflitante');
  }
  const info = join(repo.common, 'info');
  for (const parent of [repo.common, info]) {
    checkDirectory(parent, lstatSync(parent, { bigint: true }));
    checkLocalFilesystem(parent);
  }
  const destination = join(info, 'exclude');
  const st = metadata(destination);
  let bytes = Buffer.alloc(0);
  if (st) {
    if (st.isSymbolicLink() || st.nlink !== 1n) throw unavailable('caminho-redirecionado');
    if (!st.isFile() || st.uid !== BigInt(process.getuid()) || (st.mode & 0o022n) !== 0n) {
      throw unavailable('permissoes-inseguras');
    }
    checkMacAcl(destination);
    bytes = readRegular(destination, st, 262_144, null);
    if (!bytes) throw unavailable('exclusao-inconclusiva');
  }
  const digest = createHash('sha256').update(bytes).digest('hex');
  return { destination, identity: fileIdentity(st), digest, mode: st ? Number(st.mode & 0o777n) : 0o600, bytes };
}

export function addLocalExclusion(context, snapshot) {
  const { destination, bytes, mode, identity } = snapshot;
  const pattern = '/' + context.archive + '/\n';
  const separator = bytes.length > 0 && bytes[bytes.length - 1] !== 10 ? '\n' : '';
  const lock = join(dirname(destination), '.odin-exclude.lock');
  let lockFd;
  try {
    lockFd = openSync(lock, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST') throw new ArchiveError('gravacao-em-andamento', 'conflito');
    throw error;
  }
  const temp = join(dirname(destination), '.odin-exclude-' + randomUUID() + '.tmp');
  try {
    const current = exclusionSnapshot(context);
    if (!current || current.digest !== snapshot.digest || String(current.identity) !== String(identity) || current.mode !== mode) {
      throw new ArchiveError('exclusao-alterada', 'conflito');
    }
    const fd = openSync(temp, 'wx', mode);
    try {
      fchmodSync(fd, mode);
      writeFileSync(fd, Buffer.concat([bytes, Buffer.from(separator + pattern)]));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (identity) renameSync(temp, destination);
    else linkSync(temp, destination);
    if (!isIgnored(context.workspace, context.archive + '/')) throw unavailable('exclusao-ineficaz');
    return { status: 'preparado', destination, pattern: pattern.trimEnd() };
  } finally {
    if (metadata(temp)) unlinkSync(temp);
    closeSync(lockFd);
    unlinkSync(lock);
  }
}

export function createArchive(request, context) {
  let path = context.workspace;
  for (const part of context.archive.split('/')) {
    path = join(path, part);
    try {
      mkdirSync(path, { mode: 0o700 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    checkDirectory(path, lstatSync(path, { bigint: true }), { privateDirectory: path === context.dir });
  }
  return openArchive(request);
}

export function checkCardDestination(context, filename) {
  verifyGitDestination(context, context.archive + '/' + filename);
}

export function readCardFile(context, filename) {
  checkCardDestination(context, filename);
  const path = join(context.dir, filename);
  const st = metadata(path);
  if (!st) return null;
  if (st.isSymbolicLink() || st.nlink !== 1n) throw unavailable('caminho-redirecionado');
  if (!st.isFile() || st.uid !== BigInt(process.getuid()) || (st.mode & 0o077n) !== 0n) {
    throw unavailable('permissoes-inseguras');
  }
  checkMacAcl(path);
  return readRegular(path, st, MAX_CARD_BYTES) ?? '';
}

function readRegular(path, before, maxBytes, encoding = 'utf8') {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const current = fstatSync(fd, { bigint: true });
    if (current.dev !== before.dev || current.ino !== before.ino) throw unavailable('caminho-redirecionado');
    if (!current.isFile() || current.size > BigInt(maxBytes)) return null;
    const value = readFileSync(fd, encoding);
    return Buffer.byteLength(value, 'utf8') <= maxBytes ? value : null;
  } finally {
    closeSync(fd);
  }
}

export function verifyOrigin(context, origin) {
  if (origin.type === 'commit') {
    return Boolean(context.repo) &&
      git(context.workspace, ['cat-file', '-t', origin.ref], [0, 128]).stdout.trim() === 'commit';
  }
  const [path, anchor] = origin.ref.split('#');
  if (path === context.archive || path.startsWith(context.archive + '/')) return false;
  let absolute = context.workspace;
  for (const part of path.split('/')) {
    absolute = join(absolute, part);
    const st = metadata(absolute);
    if (!st || st.isSymbolicLink() || !checkOriginPath(context, absolute)) return false;
    checkLocalFilesystem(absolute);
    if (absolute !== join(context.workspace, path)) {
      if (!st.isDirectory()) return false;
      continue;
    }
    if (!st.isFile() || st.nlink !== 1n) return false;
    const value = readRegular(absolute, st, 1_048_576);
    if (value === null) return false;
    return value.split('\n').some((line) => {
      const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
      return heading?.[1].toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replace(/ /g, '-') === anchor;
    });
  }
  return false;
}

function checkOriginPath(context, path) {
  // realpath confirma o alvo efetivamente inspecionado antes da abertura com O_NOFOLLOW.
  return realpathSync(path) === path && relative(context.workspace, path).length > 0;
}
