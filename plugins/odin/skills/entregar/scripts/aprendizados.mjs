// A skill autentica o aceite pelo turno do dono. O recibo vincula a ação aos dados exibidos.
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync, constants, fstatSync, fsyncSync, openSync, readFileSync, readdirSync, renameSync,
  unlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  addLocalExclusion, ArchiveError, checkCardDestination, createArchive, exclusionSnapshot, MAX_CARD_BYTES, openArchive,
  readCardFile, relativePath, verifyOrigin,
} from './aprendizados-acesso.mjs';

// A substituição inclui o cartão anterior, o proposto e os metadados do recibo.
const MAX_REQUEST_BYTES = 3 * MAX_CARD_BYTES;
const slug = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const hashPattern = /^[a-f0-9]{64}$/;
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

const hash = (value) => createHash('sha256').update(JSON.stringify(canonical(value)) ?? 'undefined').digest('hex');
const invalid = (reason) => new ArchiveError(reason);
const conflict = (reason, details) => new ArchiveError(reason, 'conflito', details);
const actions = new Set(['criar', 'substituir', 'retirar']);

function key(value, reason) {
  if (typeof value !== 'string' || !slug.test(value)) throw invalid(reason);
  return value;
}

function shortText(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 800 ||
      /[\p{C}]|<[!?/\p{L}]|(?:https?:\/\/|file:\/\/)|(?:^|[\s"'(])(?:\/|[a-z]:[\\/])|\b[^\s@]+@[^\s@]+\.[a-z]{2,}\b/iu.test(value)) {
    throw invalid('texto-nao-sanitizado');
  }
  return value.trim();
}

function scopePaths(values) {
  if (!Array.isArray(values) || values.length < 1 || values.length > 30) throw invalid('escopo-invalido');
  return [...new Set(values.map((item) => {
    if (typeof item !== 'string') throw invalid('escopo-invalido');
    return relativePath(item.replace(/\/$/, ''));
  }))].sort();
}

function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid('data-invalida');
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw invalid('data-invalida');
  }
  return value;
}

function cardData(input) {
  const id = key(input?.id, 'identidade-invalida');
  const { type, ref } = input.origin ?? {};
  if (!['review', 'log', 'commit'].includes(type) || typeof ref !== 'string') throw invalid('origem-invalida');
  if (type === 'commit') {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(ref)) throw invalid('origem-invalida');
  } else {
    const parts = ref.split('#');
    if (parts.length !== 2 || !relativePath(parts[0]).endsWith('.md') || !slug.test(parts[1])) {
      throw invalid('origem-invalida');
    }
  }
  return {
    id,
    rule: shortText(input.rule),
    scope: { paths: scopePaths(input.scope?.paths), change: key(input.scope?.change, 'escopo-invalido') },
    origin: { type, date: date(input.origin.date), ref },
    example: shortText(input.example),
  };
}

function stamp(card, revision, state, confirmation, context) {
  return hash([card, revision, state, confirmation, context.anchors['.'], context.archive]);
}

function markdown({ card, revision, state, confirmation, integrity }) {
  return [
    '# Aprendizado ' + card.id, '', '## Regra', card.rule, '',
    '## Escopo', 'Paths: ' + card.scope.paths.join(' | '), 'Mudança: ' + card.scope.change, '',
    '## Origem', [card.origin.type, card.origin.date, card.origin.ref].join(' | '), '',
    '## Exemplo', card.example, '', '## Confirmação',
    'Responsável local (UID): ' + confirmation.owner, 'Data: ' + confirmation.date,
    'Ação: ' + confirmation.action, 'Revisão: ' + revision, 'Estado: ' + state,
    'Vínculo: ' + integrity, '',
  ].join('\n');
}

function parseCard(raw, id, context) {
  const lines = raw.split('\n');
  const [type, originDate, ref] = lines[10]?.split(' | ') ?? [];
  const card = cardData({
    id, rule: lines[3], scope: { paths: lines[6]?.slice(7).split(' | '), change: lines[7]?.slice('Mudança: '.length) },
    origin: { type, date: originDate, ref }, example: lines[13],
  });
  const confirmation = { owner: lines[16]?.slice(25), date: lines[17]?.slice(6), action: lines[18]?.slice(6) };
  const revision = Number(lines[19]?.slice('Revisão: '.length));
  const state = lines[20]?.slice(8);
  const integrity = lines[21]?.slice(9);
  if (!Number.isSafeInteger(revision) || revision < 1 || !['ativo', 'inativo'].includes(state) ||
      confirmation.owner !== String(process.getuid()) || !hashPattern.test(confirmation.action ?? '') ||
      !confirmation.date || !Number.isFinite(Date.parse(confirmation.date))) throw invalid('cartao-invalido');
  const record = { card, revision, state, confirmation, integrity };
  if (integrity !== stamp(card, revision, state, confirmation, context) || markdown(record) !== raw) {
    throw invalid('cartao-invalido');
  }
  return record;
}

function readRecord(context, id) {
  const raw = readCardFile(context, id + '.md');
  if (raw === null) return null;
  try {
    return parseCard(raw, id, context);
  } catch (error) {
    if (!(error instanceof ArchiveError)) throw error;
    return { invalid: true };
  }
}

function archiveIds(context) {
  if (!context.exists) return [];
  return readdirSync(context.dir).filter((name) => name.endsWith('.md') && slug.test(name.slice(0, -3)))
    .sort().map((name) => name.slice(0, -3));
}

function originAvailable(context, origin) {
  try {
    return verifyOrigin(context, origin);
  } catch {
    return false;
  }
}

function intersects(left, right) {
  return left === right || left.startsWith(right + '/') || right.startsWith(left + '/');
}

function scopeIntersects(card, paths) {
  return paths.some((path) => card.scope.paths.some((scope) => intersects(path, scope)));
}

function mapChanges(context, input) {
  const paths = scopePaths(input?.paths);
  const changes = new Set();
  const issues = [];
  for (const id of archiveIds(context)) {
    const record = readRecord(context, id);
    if (!record || record.invalid) issues.push({ id, reason: 'cartao-invalido' });
    else if (record.state === 'ativo' && scopeIntersects(record.card, paths)) changes.add(record.card.scope.change);
  }
  return { status: context.exists ? 'consultado' : 'ausente', changes: [...changes].sort(), issues };
}

function queryArchive(context, input) {
  const paths = scopePaths(input?.paths);
  if (!Array.isArray(input?.changes) || input.changes.length > 30) throw invalid('escopo-invalido');
  const changes = new Set(input.changes.map((change) => key(change, 'escopo-invalido')));
  const conflicts = input.conflicts ?? [];
  if (!Array.isArray(conflicts) || conflicts.length > 30) throw invalid('escopo-invalido');
  conflicts.forEach((id) => key(id, 'identidade-invalida'));
  const cards = [];
  const issues = [];
  for (const id of archiveIds(context)) {
    const record = readRecord(context, id);
    if (!record || record.invalid) {
      issues.push({ id, reason: 'cartao-invalido' });
      continue;
    }
    const { card, state } = record;
    if (state !== 'ativo' || !changes.has(card.scope.change) ||
        !scopeIntersects(card, paths)) continue;
    if (conflicts.includes(id)) issues.push({ id, reason: 'conflito-com-entrega' });
    else if (!originAvailable(context, card.origin)) issues.push({ id, reason: 'origem-indisponivel' });
    else cards.push(card);
  }
  return { status: context.exists ? 'consultado' : 'ausente', cards, issues };
}

function equivalent(card, other) {
  const normalized = (text) => text.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return normalized(card.rule) === normalized(other.rule) && hash(card.scope) === hash(other.scope);
}

function findEquivalent(context, card) {
  for (const id of archiveIds(context)) {
    if (id === card.id) continue;
    const record = readRecord(context, id);
    if (record?.state === 'ativo' && equivalent(card, record.card)) return id;
  }
  return null;
}

function resultForExisting(record) {
  return { status: 'existente', id: record.card.id, revision: record.revision };
}

function prepare(context, input) {
  const action = input.action ?? 'criar';
  if (!actions.has(action)) throw invalid('acao-invalida');
  const card = cardData(input.card);
  const filename = card.id + '.md';
  checkCardDestination(context, filename);
  const destination = join(context.dir, filename);
  const current = readRecord(context, card.id);
  if (current?.invalid) throw conflict('cartao-invalido', { id: card.id });
  if (action === 'criar' && current?.state === 'ativo' && hash(current.card) === hash(card)) return resultForExisting(current);
  if (action === 'criar' && current) throw conflict('identidade-em-uso', { current: current.card });
  if (action !== 'criar' && !current) throw conflict('cartao-ausente', { id: card.id });
  if (action === 'retirar' && hash(current.card) !== hash(card)) throw conflict('conteudo-divergente', { current: current.card });
  if (action === 'retirar' && current.state === 'inativo') return resultForExisting(current);
  if (action !== 'retirar' && !originAvailable(context, card.origin)) throw invalid('origem-indisponivel');
  const other = action === 'retirar' ? null : findEquivalent(context, card);
  if (other) throw conflict('cartao-equivalente', { id: other });

  const proposal = {
    action, card, destination, workspace: context.workspace, archive: context.archive, anchors: context.anchors,
    previous: current ? { card: current.card, revision: current.revision, state: current.state, integrity: current.integrity } : null,
  };
  return { status: 'proposto', ...proposal, receipt: hash(proposal) };
}

function verifyAnchors(proposal, context) {
  if (proposal.workspace !== context.workspace || proposal.archive !== context.archive ||
      Object.entries(proposal.anchors).some(([path, identity]) => hash(identity) !== hash(context.anchors[path]))) {
    throw conflict('destino-alterado');
  }
}

function confirmedProposal(input) {
  if (input.approval?.source !== 'owner-chat' || input.approval?.decision !== 'confirmed') {
    throw invalid('confirmacao-ausente');
  }
  const { status, receipt, ...proposal } = input.proposal ?? {};
  if (status !== 'proposto' || !hashPattern.test(receipt ?? '') || hash(proposal) !== receipt) {
    throw invalid('proposta-alterada');
  }
  return { ...proposal, receipt };
}

function prepareExclusion(context, snapshot) {
  if (!snapshot) return { status: 'existente' };
  const proposal = {
    action: 'excluir-do-git', workspace: context.workspace, archive: context.archive,
    destination: snapshot.destination, anchors: context.anchors, pattern: '/' + context.archive + '/',
    previous: { digest: snapshot.digest, identity: snapshot.identity, mode: snapshot.mode },
  };
  return { status: 'proposto', ...proposal, receipt: hash(proposal) };
}

function savedVersion(context, proposal) {
  verifyAnchors(proposal, context);
  if (proposal.destination !== join(context.dir, proposal.card.id + '.md')) throw invalid('proposta-alterada');
  const current = readRecord(context, proposal.card.id);
  if (current?.invalid) throw conflict('cartao-invalido', { id: proposal.card.id });
  if (current?.confirmation.action === proposal.receipt) return current;
  const state = proposal.action === 'retirar' ? 'inativo' : 'ativo';
  if (current?.state === state && hash(current.card) === hash(proposal.card)) return current;
  if ((current?.integrity ?? null) !== (proposal.previous?.integrity ?? null)) {
    throw conflict('revisao-alterada', { current: current?.card ?? null });
  }
  if (state === 'ativo' && !originAvailable(context, proposal.card.origin)) throw invalid('origem-indisponivel');
  const other = state === 'ativo' ? findEquivalent(context, proposal.card) : null;
  if (other) throw conflict('cartao-equivalente', { id: other });
  return null;
}

function writeRecord(context, proposal) {
  const { card, destination, previous, receipt } = proposal;
  const revision = (previous?.revision ?? 0) + 1;
  const state = proposal.action === 'retirar' ? 'inativo' : 'ativo';
  const confirmation = { owner: String(process.getuid()), date: new Date().toISOString(), action: receipt };
  const record = { card, revision, state, confirmation, integrity: stamp(card, revision, state, confirmation, context) };
  const temp = join(context.dir, '.odin-write-' + randomUUID() + '.tmp');
  const fd = openSync(temp, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, markdown(record));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    // Publicação em um único rename sob a trava, sem janela com um segundo link para o cartão.
    renameSync(temp, destination);
  } finally {
    try {
      unlinkSync(temp);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return { status: 'gravado', id: card.id, revision, destination };
}

function lockState(lock) {
  let fd;
  try {
    fd = openSync(lock, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const st = fstatSync(fd);
    if (!st.isFile() || st.uid !== process.getuid() || st.nlink !== 1 || (st.mode & 0o077) !== 0 ||
        st.size > 1_024) return 'inconclusiva';
    const { pid } = JSON.parse(readFileSync(fd, 'utf8'));
    if (!Number.isInteger(pid) || pid < 1) return 'inconclusiva';
    process.kill(pid, 0);
    return 'ativa';
  } catch (error) {
    if (error.code === 'ENOENT') return 'ausente';
    if (error.code === 'ESRCH') return 'abandonada';
    return 'inconclusiva';
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function save(request, context, proposal) {
  const existing = savedVersion(context, proposal);
  if (existing) return resultForExisting(existing);
  context = context.exists ? context : createArchive(request, context);
  verifyAnchors(proposal, context);
  const lock = join(context.dir, '.odin-write.lock');
  let fd;
  try {
    fd = openSync(lock, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST') throw conflict('gravacao-em-andamento', { lock: lockState(lock) });
    throw error;
  }
  try {
    writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    const afterLock = openArchive(request);
    const winner = savedVersion(afterLock, proposal);
    if (winner) return resultForExisting(winner);
    return writeRecord(afterLock, proposal);
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}

function run(command, input) {
  if (!input || Array.isArray(input) || typeof input !== 'object') throw invalid('entrada-invalida');
  if (command === 'gravar' || command === 'preparar-exclusao') {
    const proposal = confirmedProposal(input);
    const request = { ...input, workspace: proposal.workspace, archive: proposal.archive };
    if (input.workspace !== undefined && input.workspace !== proposal.workspace) throw conflict('destino-alterado');
    if (input.archive !== undefined && input.archive !== proposal.archive) throw conflict('destino-alterado');
    if (command === 'preparar-exclusao') {
      if (proposal.action !== 'excluir-do-git' || !proposal.anchors) throw invalid('proposta-alterada');
      const context = openArchive(request, { allowUnignored: true });
      verifyAnchors(proposal, context);
      const snapshot = exclusionSnapshot(context);
      const current = prepareExclusion(context, snapshot);
      if (current.status === 'existente') return current;
      if (current.receipt !== proposal.receipt) throw conflict('exclusao-alterada');
      return addLocalExclusion(context, snapshot);
    }
    if (!actions.has(proposal.action) || !proposal.anchors || hash(cardData(proposal.card)) !== hash(proposal.card)) {
      throw invalid('proposta-alterada');
    }
    return save(request, openArchive(request), proposal);
  }
  if (command === 'propor-exclusao') {
    const context = openArchive(input, { allowUnignored: true });
    return prepareExclusion(context, exclusionSnapshot(context));
  }
  const context = openArchive(input);
  if (command === 'inspecionar-trava') return { status: 'consultado', lock: lockState(join(context.dir, '.odin-write.lock')) };
  if (command === 'propor') return prepare(context, input);
  if (command === 'mapear') return mapChanges(context, input.query);
  if (command === 'consultar') return queryArchive(context, input.query);
  throw invalid('operacao-invalida');
}

try {
  const raw = readFileSync(0, 'utf8');
  if (Buffer.byteLength(raw, 'utf8') > MAX_REQUEST_BYTES) throw invalid('entrada-invalida');
  const result = run(process.argv[2], JSON.parse(raw));
  process.stdout.write(JSON.stringify(result) + '\n');
} catch (error) {
  const result = error instanceof ArchiveError ? error.result : {
    status: 'indisponivel',
    reason: error instanceof SyntaxError ? 'entrada-invalida' : 'falha-local',
    ...(typeof error.code === 'string' ? { code: error.code } : {}),
  };
  process.stdout.write(JSON.stringify(result) + '\n');
  process.exitCode = 1;
}
