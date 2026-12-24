#!/usr/bin/env node
// Inspeção do workspace sem staging. diff inclui trabalho rastreado e novos explicitados;
// staged confere TODOS os paths do índice antes do commit, sem retirar trabalho alheio.
// diff com base compara a worktree com a base da entrega: implementação já commitada na branch
// (checkpoint do Solo, run anterior) aparece para a auditoria e as lentes, que contra HEAD não a
// viam. alteracoes lista os nomes alterados (contra HEAD ou contra a base) para o portão TDD
// medir implementação anterior ao portão e saber quais arquivos a entrega CRIA. Nenhum modo
// escreve no workspace, no índice ou nas refs. Argumento a mais é recusado: ignorá-lo deixava
// uma base passada na posição errada sem efeito e sem aviso. acrescimos (4.0.9) mede, para cada
// arquivo de teste da SPEC que já existia na base, se a entrega só acrescentou linhas a ele.
// Não prova autorização humana nem isola um shell malicioso. A sessão confere o escopo.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readlinkSync, readSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';
import { dentro } from './copia-descartavel.mjs';
import { crc32 } from './crc32.mjs';
import { validateQualityPath } from './quality-contract.mjs';
const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
const VAR_TIMEOUT_GIT = 'ODIN_GIT_TIMEOUT_MS';
function timeoutGit() {
  const valor = env[VAR_TIMEOUT_GIT] ?? '15000';
  if (!/^\d+$/.test(valor) || Number(valor) < 1 || Number(valor) > 2147483647) {
    throw new Error(`${VAR_TIMEOUT_GIT} deve ser um inteiro entre 1 e 2147483647 (milissegundos)`);
  }
  return Number(valor);
}
function conferirTimeout(error, args, timeout) {
  if (error?.code === 'ETIMEDOUT') {
    const comando = args[0] === 'sparse-checkout' ? args.slice(0, 2).join(' ') : args[0];
    throw new Error(`git ${comando} excedeu o limite de ${timeout} ms; ajuste ${VAR_TIMEOUT_GIT} no ambiente do executor`, { cause: error });
  }
}
function gitComOpcoes(args, extras = {}) {
  const timeout = timeoutGit();
  try {
    return execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
      env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout, stdio: ['ignore', 'pipe', 'pipe'], ...extras,
    });
  } catch (error) {
    conferirTimeout(error, args, timeout);
    throw error;
  }
}
const git = (...args) => gitComOpcoes(args);
function gitSparse(subcomando, args, input) {
  const timeout = timeoutGit();
  const comando = ['sparse-checkout', subcomando, ...args];
  const resultado = spawnSync('git', comando, { env: { ...env, LC_ALL: 'C' }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout, input });
  conferirTimeout(resultado.error, comando, timeout);
  return resultado;
}
const list = text => text.split('\0').filter(Boolean);
const USO = 'uso: inspecionar-git.mjs diff <array JSON de paths relativos> [base] [--parte <N>] | quality <array JSON de paths relativos> [base [pendenciasPath]] [--relatados <array JSON dos pedidos que vêm do relato>] [--extras-iniciais <impressão>] [--compacto] | quality --recibo <array JSON de paths relativos> [base] --pedido <UUID> [--compacto] | staged <array JSON de paths relativos> | alteracoes [base] [--relevantes <array JSON de caminhos; pasta termina em />] | acrescimos <array JSON de paths relativos> <base> | base-loop <registros JSON da origem> [branch]';
// Base opcional = commit anterior à implementação. Sem ela, compara com HEAD. A ref é validada
// antes de chegar ao git: opção ('-x'), intervalo ('a..b') e texto com espaço não são commit.
function resolverBase(ref) {
  if (ref === undefined) return { ref: 'HEAD', sha: git('rev-parse', '--verify', 'HEAD^{commit}').trim() };
  if (!/^[A-Za-z0-9._/~^@{}-]+$/.test(ref) || ref.startsWith('-') || ref.includes('..')) throw new Error(`base inválida: ${ref}`);
  const sha = git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`).trim();
  if (!/^[0-9a-f]{40,64}$/.test(sha)) throw new Error(`base não resolve para commit: ${ref}`);
  return { ref, sha };
}
// Os campos vêm de registros de autorização da mesma entrega, conferidos pela sessão.
function baseDoLoop(texto, branch) {
  const registros = JSON.parse(texto);
  const campos = ['step5', 'branchSpec', 'avulsa', 'baseRef'];
  if (!registros || typeof registros !== 'object' || Array.isArray(registros) ||
      Object.keys(registros).some(campo => !campos.includes(campo))) throw new Error(USO);
  const shas = campos.filter(campo => Object.hasOwn(registros, campo)).map(campo => {
    const sha = registros[campo];
    if (typeof sha !== 'string' || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(sha)) {
      throw new Error(`${campo} exige o SHA completo do commit`);
    }
    return sha.toLowerCase();
  });
  if (!['step5', 'branchSpec', 'avulsa'].some(k => Object.hasOwn(registros, k))) {
    throw new Error('origem aprovada ausente no Log da entrega');
  }
  const [sha] = shas;
  if (shas.some(registrado => registrado !== sha)) throw new Error('registros de base do Loop divergem no Log da entrega');

  if (branch !== undefined && (!branch || git('branch', '--show-current').trim() !== branch)) {
    throw new Error('a branch ativa difere da branch de trabalho do Loop');
  }
  let commit;
  try { commit = resolverBase(sha).sha; }
  catch (e) {
    if (e.status !== 1) throw e;
    throw new Error('commit indisponível para a origem aprovada do Loop', { cause: e });
  }
  if (commit !== sha) throw new Error('a origem aprovada exige o SHA completo do commit');
  try { git('merge-base', '--is-ancestor', sha, 'HEAD'); }
  catch (e) {
    if (e.status !== 1) throw e;
    throw new Error('a origem aprovada não é ancestral do HEAD da entrega', { cause: e });
  }
  return sha;
}
// diff da worktree pode invocar clean/process, mesmo com --no-textconv. Falhar antes
// de qualquer diff quando um filtro ativo cobre um arquivo rastreado; check-attr apenas lê
// atributos. Inclui paths da base que já saíram do índice.
function recusarFiltros(base) {
  const paths = [...new Set([...list(git('ls-files', '--cached', '-z')), ...list(git('ls-tree', '-r', '--name-only', '-z', base))])];
  if (!paths.length) return;
  const atributos = gitComOpcoes(['check-attr', '-z', '--stdin', 'filter'], { input: paths.join('\0') + '\0', stdio: ['pipe', 'pipe', 'pipe'] }).split('\0');
  const drivers = new Map();
  for (let i = 0; i + 2 < atributos.length; i += 3) {
    const filtro = atributos[i + 2];
    // As strings set/unset/unspecified também podem ser NOMES explícitos de driver.
    // Não presumir ausência só pelo valor: consultar a configuração uma vez por nome.
    if (!drivers.has(filtro)) {
      let ativo = null;
      for (const campo of ['clean', 'process']) {
        let comando;
        try { comando = git('config', '--get', `filter.${filtro}.${campo}`).trim(); }
        catch (e) { if (e.status === 1) continue; throw e; }
        if (comando) { ativo = campo; break; }
      }
      drivers.set(filtro, ativo);
    }
    if (drivers.get(filtro)) throw new Error(`filtro Git ${drivers.get(filtro)} ativo em ${atributos[i]}: inspeção recusada sem executar conversores`);
  }
}
function escopo(texto) {
  const input = JSON.parse(texto);
  if (!Array.isArray(input)) throw new Error(USO);
  return new Set(input.map(p => {
    if (typeof p !== 'string' || !p.trim() || p !== p.trim() || isAbsolute(p) || /[:\\\x00-\x1f]/.test(p) || p.split('/').some(x => x === '..' || x === '.git')) throw new Error('path inválido no escopo');
    const canonical = posix.normalize(p);
    if (canonical === '.' || canonical.endsWith('/')) throw new Error('escopo exige arquivos, não diretórios');
    return canonical;
  }));
}
// Git compara o próprio symlink terminal; só os ancestrais podem redirecionar
// a travessia do diff. Nomes vindos do Git não são alvos de qualidade declarados.
function validateGitAncestors(path, root) {
  const parts = path.split('/');
  let current = root;
  for (const part of parts.slice(0, -1)) {
    current = resolve(current, part);
    let stat;
    try { stat = lstatSync(current); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    const physical = realpathSync(current);
    const location = relative(root, physical);
    if (location === '..' || location.startsWith('../') || location.startsWith('..\\') || isAbsolute(location) ||
        location.split(/[\\/]/).some(component => component.toLowerCase() === '.git')) {
      throw new Error(`ancestral fora do workspace ou metadados Git: ${path}`);
    }
    if (!stat.isDirectory() && !stat.isSymbolicLink()) throw new Error(`ancestral não é diretório: ${path}`);
  }
}
function sparseExcludedPaths(paths, ignoreCase) {
  if (!paths.length) return new Set();
  const checked = gitSparse('check-rules', ['-z'], paths.join('\0') + '\0');
  if (checked.error || checked.signal) throw checked.error ?? new Error(`sparse check-rules interrompido: ${checked.signal}`);
  if (checked.status === 0) {
    const included = checked.stdout === '' ? [] : checked.stdout.slice(0, -1).split('\0');
    const candidates = new Set(paths);
    if (checked.stderr || (checked.stdout !== '' && !checked.stdout.endsWith('\0')) ||
        included.some(path => !path || !candidates.has(path)) || new Set(included).size !== included.length) {
      throw new Error(`sparse check-rules sem prova válida: ${checked.stderr || checked.stdout}`);
    }
    for (const path of included) candidates.delete(path);
    return candidates;
  }
  const unavailable = checked.status === 129 && checked.stdout === '' &&
    /^error: unknown subcommand: `check-rules'\nusage: git sparse-checkout [^\n]+\n\n?$/.test(checked.stderr);
  if (!unavailable) throw new Error(`sparse check-rules falhou: ${checked.stderr || checked.status}`);
  let cone = false;
  try { cone = git('config', '--bool', '--get', 'core.sparseCheckoutCone').trim() === 'true'; }
  catch (error) { if (error.status !== 1) throw error; }
  if (!cone) throw new Error('sparse não-cone exige Git com check-rules; subcomando indisponível');
  const listed = gitSparse('list', []);
  if (listed.error || listed.signal || listed.status !== 0 || listed.stderr) {
    throw listed.error ?? new Error(`sparse list sem prova válida: ${listed.stderr || listed.signal || listed.status}`);
  }
  if (listed.stdout && !listed.stdout.endsWith('\n')) throw new Error('sparse list sem terminador');
  const directories = listed.stdout === '' ? [] : listed.stdout.slice(0, -1).split('\n');
  for (const directory of directories) {
    if (directory.startsWith('"') || /[\\\x00-\x1f]/.test(directory) ||
        directory.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error('sparse cone com nome C-quoted ou representação não suportada');
    }
  }
  // ponytail: só reconstruímos a serialização cone canônica; padrões gerais exigem check-rules.
  const parents = new Set();
  for (const directory of directories) {
    const parts = directory.split('/');
    for (let length = 1; length < parts.length; length++) parents.add(parts.slice(0, length).join('/'));
  }
  const byteOrder = (left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right));
  const escapePattern = value => value.replace(/[\\*?\[]/g, '\\$&');
  const canonical = ['/*', '!/*/'];
  for (const parent of [...parents].sort(byteOrder)) canonical.push(`/${escapePattern(parent)}/`, `!/${escapePattern(parent)}/*/`);
  for (const directory of [...directories].sort(byteOrder)) canonical.push(`/${escapePattern(directory)}/`);
  const rules = readFileSync(git('rev-parse', '--git-path', 'info/sparse-checkout').trim());
  if (!directories.length && rules.equals(Buffer.from('/*\n'))) return new Set();
  if (!rules.equals(Buffer.from(canonical.join('\n') + '\n'))) throw new Error('sparse cone com regras não canônicas');
  const fold = value => ignoreCase ? value.replace(/[A-Z]/g, letter => letter.toLowerCase()) : value;
  const selections = directories.map(directory => fold(directory).split('/'));
  return new Set(paths.filter(path => {
    const components = fold(path).split('/');
    if (components.length === 1) return false;
    for (const selected of selections) {
      const shared = Math.min(components.length - 1, selected.length);
      if (components.slice(0, shared).every((part, index) => part === selected[index])) return false;
    }
    return true;
  }));
}
// odin 3.0.3: com core.ignoreCase=true o git trata `src/Novo.js` e `src/novo.js` como o mesmo arquivo,
// mas o inventário comparava nomes byte a byte e reportava o pedido como ausente. Troca o pedido pelo
// nome que o git conhece só quando há exatamente um nome igual sob dobra ASCII (dois ou nenhum seguem
// ausentes) e devolve o par em `aliases`. Roda antes de toda guarda que consulta os pedidos.
function canonicalizeRequestedPaths(paths, gitNames, ignoreCase) {
  if (!ignoreCase) return { paths, aliases: [] };
  const fold = value => value.replace(/[A-Z]/g, letter => letter.toLowerCase());
  const byFold = new Map();
  for (const name of gitNames) byFold.set(fold(name), [...(byFold.get(fold(name)) ?? []), name]);
  const aliases = [];
  const resolved = new Set();
  for (const requested of paths) {
    const same = byFold.get(fold(requested)) ?? [];
    if (!gitNames.has(requested) && same.length === 1) {
      aliases.push({ requested, path: same[0] });
      resolved.add(same[0]);
    } else resolved.add(requested);
  }
  return { paths: resolved, aliases };
}
// odin 4.0.10: em monorepo o operário relata às vezes o caminho a partir do pacote (src/x.ts) em vez
// da raiz (apps/app/src/x.ts), e o pedido saía ausente. Só para os pedidos que o harness marca como
// relato (nunca alvo aprovado, teste, apoio ou SPEC): pedido que o git não conhece troca pelo único
// nome conhecido do git (base, índice, não rastreado não ignorado) que termina em /<pedido>, desde que
// esse nome esteja na entrega (alterado contra a base ou novo). Nenhum ou mais de um candidato, ou o
// candidato fora da entrega: o pedido segue e sai ausente. Pedido que existe no disco (arquivo
// ignorado, por exemplo) nunca é trocado: o diagnóstico "ausente ou ignorado" dele continua. O par
// vai em `naRaiz`. Os candidatos vêm de nomes do git: os rastreados já passaram pela guarda de
// ancestrais, e os não rastreados o git só lista atravessando diretórios reais.
function existeNoDisco(root, path) {
  try { lstatSync(resolve(root, path)); return true; }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }
}
function resolverRelatados(paths, relatados, gitNames, naEntrega, pendingPath, root) {
  const naRaiz = [];
  const resolved = new Set();
  for (const requested of paths) {
    if (!relatados.has(requested) || gitNames.has(requested) || existeNoDisco(root, requested)) { resolved.add(requested); continue; }
    const candidatos = [...gitNames].filter(name => name.endsWith('/' + requested));
    if (candidatos.length === 1 && naEntrega.has(candidatos[0]) && candidatos[0] !== pendingPath) {
      naRaiz.push({ requested, path: candidatos[0] });
      resolved.add(candidatos[0]);
    } else resolved.add(requested);
  }
  return { paths: resolved, naRaiz };
}
// Impressão do extra sem abrir o destino de links nem devolver os bytes ao executor.
function hashNaoRastreado(path, root, buffer) {
  const abs = resolve(root, path);
  if (realpathSync(dirname(abs)) !== dirname(abs)) throw new Error('ancestral simbólico no caminho não rastreado');
  const st = lstatSync(abs);
  const hash = createHash('sha256');
  if (st.isSymbolicLink()) {
    hash.update('link\0').update(readlinkSync(abs, { encoding: 'buffer' }));
  } else {
    if (!st.isFile()) throw new Error('não rastreado sem conteúdo regular para medir');
    const fd = openSync(abs, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
    try {
      const atual = fstatSync(fd);
      if (!atual.isFile() || atual.dev !== st.dev || atual.ino !== st.ino) throw new Error('não rastreado trocado ao abrir');
      hash.update(atual.mode & 0o111 ? 'exec\0' : 'arquivo\0');
      let restante = atual.size;
      while (restante > 0) {
        const n = readSync(fd, buffer, 0, Math.min(restante, buffer.length), null);
        if (!n) throw new Error('não rastreado encolheu durante a medição');
        hash.update(buffer.subarray(0, n));
        restante -= n;
      }
      const fim = fstatSync(fd);
      if (fim.size !== atual.size || fim.ctimeMs !== atual.ctimeMs) throw new Error('não rastreado mudou durante a medição');
    } finally { closeSync(fd); }
  }
  const sha = hash.digest('hex');
  return `${sha}-${crc32(`${path}\n${sha}`)}`;
}

function qualityInventory(requestedPaths, root, base, pendingPath, relatados = new Set()) {
  const indexed = new Set(list(git('ls-files', '--cached', '-z')));
  const tracked = new Set([...indexed, ...list(git('ls-tree', '-r', '--name-only', '-z', base.sha))]);
  const gitNames = new Set([...tracked, ...list(git('ls-files', '--others', '--exclude-standard', '-z'))]);
  // Lido uma vez: vale para a canonicalização dos pedidos e para o fallback sparse cone.
  let ignoreCase = false;
  try { ignoreCase = git('config', '--bool', '--get', 'core.ignoreCase').trim() === 'true'; }
  catch (error) { if (error.status !== 1) throw error; }
  let { paths, aliases } = canonicalizeRequestedPaths(requestedPaths, gitNames, ignoreCase);
  let excludedPending;
  // Até o diff de nomes pode ler arquivos para detectar alterações. Verificar os
  // ancestrais primeiro impede que um diretório trocado por symlink escape da raiz.
  for (const path of new Set([...tracked, ...paths])) validateGitAncestors(path, root);
  if (pendingPath !== undefined) {
    validateQualityPath(pendingPath, { root });
    const head = new Set(list(git('ls-tree', '-r', '--name-only', '-z', 'HEAD')));
    let pendingList = false;
    try { pendingList = Array.isArray(JSON.parse(pendingPath)); }
    catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    const currentPending = indexed.has(pendingPath) || head.has(pendingPath);
    const pendingDirectory = [...tracked, ...head].some(path => path.startsWith(pendingPath + '/'));
    if (pendingList || paths.has(pendingPath) || pendingDirectory || (tracked.has(pendingPath) && !currentPending)) {
      throw new Error(`pendenciasPath inválido: lista, alvo, diretório ou arquivo rastreado somente na base: ${pendingPath}`);
    }
    let stat;
    try { stat = lstatSync(resolve(root, pendingPath)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (stat && !stat.isFile()) throw new Error(`pendenciasPath não é arquivo regular: ${pendingPath}`);
    if (!currentPending) excludedPending = pendingPath;
  }
  recusarFiltros(base.sha);
  const indexEntries = new Map();
  for (const entry of list(git('ls-files', '--stage', '-z'))) {
    const separator = entry.indexOf('\t');
    const [mode, object, stage] = entry.slice(0, separator).split(' ');
    const path = entry.slice(separator + 1);
    if (stage !== '0') throw new Error(`índice unmerged: ${path}`);
    indexEntries.set(path, { mode, object });
  }
  const indexChanges = new Set(list(git('diff', '--cached', '--no-ext-diff', '--no-textconv', '--name-only', '--no-renames', '-z', base.sha, '--')));
  let sparseCheckout = false;
  try { sparseCheckout = git('config', '--bool', '--get', 'core.sparseCheckout').trim() === 'true'; }
  catch (error) { if (error.status !== 1) throw error; }
  const sparseCandidates = [];
  const sinalizados = new Set();
  // Bits ocultam o diff: conferir bytes literais preserva o índice e não executa filtros.
  for (const entry of list(git('ls-files', '-v', '-z'))) {
    if (entry[0] !== 'S' && !/^[a-z]$/.test(entry[0])) continue;
    const path = entry.slice(2);
    const diagnostic = `flag Git skip-worktree ou assume-unchanged no índice: ${path}`;
    sinalizados.add(path);
    if (paths.has(path) || path === pendingPath) throw new Error(diagnostic);
    const indexedEntry = indexEntries.get(path);
    if (!indexedEntry) throw new Error(`${diagnostic}: entrada sem estágio zero`);
    let stat;
    try { stat = lstatSync(resolve(root, path)); }
    catch (error) {
      // Ausência sparse representa o blob do índice, nunca uma deleção da worktree.
      if (error.code === 'ENOENT' && entry[0].toUpperCase() === 'S' && sparseCheckout && !indexChanges.has(path)) {
        sparseCandidates.push(path);
        continue;
      }
      throw new Error(`${diagnostic}: ${error.message}`);
    }
    if (!stat.isFile() || !['100644', '100755'].includes(indexedEntry.mode)) throw new Error(`${diagnostic}: arquivo não regular`);
    const executable = (stat.mode & 0o111) !== 0;
    if (executable !== (indexedEntry.mode === '100755')) throw new Error(`${diagnostic}: modo alterado`);
    const bytes = readFileSync(resolve(root, path));
    const indexedBytes = gitComOpcoes(['cat-file', 'blob', indexedEntry.object], { encoding: 'buffer' });
    if (!bytes.equals(indexedBytes)) throw new Error(`${diagnostic}: bytes alterados`);
  }
  const sparseExcluded = sparseExcludedPaths([...new Set(sparseCandidates)], ignoreCase);
  for (const path of sparseCandidates) {
    if (!sparseExcluded.has(path)) throw new Error(`flag Git skip-worktree ou assume-unchanged no índice: ${path}: ausência dentro das regras sparse`);
  }
  const changed = list(git('diff', '--no-ext-diff', '--no-textconv', '--name-only', '--no-renames', '-z', base.sha, '--'));
  const untracked = new Set(list(git('ls-files', '--others', '--exclude-standard', '-z')));
  // Git em POSIX aceita dois-pontos, mas o Odin reserva a sintaxe para referências
  // arquivo:linha e mantém os caminhos portáveis. Reporte como recusa do script, não como item.
  const comDoisPontos = [...changed, ...untracked].find(path => path.includes(':'));
  if (comDoisPontos) throw new Error(`nome com dois-pontos não suportado pelo inventário: ${JSON.stringify(comDoisPontos)}`);
  // Depois do diff, que define a entrega; o nome resolvido passa pelas mesmas guardas dos pedidos.
  let naRaiz = [];
  if (relatados.size) {
    ({ paths, naRaiz } = resolverRelatados(paths, relatados, gitNames, new Set([...changed, ...untracked]), pendingPath, root));
    for (const { path } of naRaiz) {
      if (sinalizados.has(path)) throw new Error(`flag Git skip-worktree ou assume-unchanged no índice: ${path}`);
    }
  }
  const result = { files: [], uninspected: [...untracked].filter(path => !paths.has(path) && path !== excludedPending).sort(), errors: [] };
  if (result.uninspected.length) {
    result.untrackedHashes = Object.create(null);
    const buffer = Buffer.alloc(64 * 1024);
    for (const path of result.uninspected) {
      try { result.untrackedHashes[path] = hashNaoRastreado(path, root, buffer); }
      catch (error) { result.errors.push(`${path}: ${error.message}`); }
    }
  }
  const candidates = new Set([...changed.filter(path => !untracked.has(path) || paths.has(path)), ...paths]);
  for (const path of [...candidates].sort()) {
    try {
      validateQualityPath(path, { root });
      if (!tracked.has(path) && !untracked.has(path)) throw new Error(`arquivo ausente ou ignorado: ${path}`);
      const file = resolve(root, path);
      let stat;
      try { stat = lstatSync(file); }
      catch (error) {
        if (error.code !== 'ENOENT' || !tracked.has(path)) throw error;
        result.files.push({ path, lines: 0, bytes: 0, status: 'deleted' });
        continue;
      }
      if (stat.isSymbolicLink()) {
        validateQualityPath(path, { root, requireFile: true });
        // O objeto revisado é o link; nunca ler o conteúdo do destino validado.
        const bytes = readlinkSync(file, { encoding: 'buffer' });
        result.files.push({ path, status: 'symlink', lines: 0, bytes: bytes.length });
        continue;
      }
      if (!stat.isFile()) throw new Error(`arquivo não regular: ${path}`);
      const bytes = readFileSync(file);
      const lines = linhasDeTexto(bytes);
      result.files.push({ path, lines: lines ?? 0, bytes: bytes.length, status: lines === null ? 'binary' : 'text' });
    } catch (error) {
      result.errors.push(`${path}: ${error.message}`);
      if (!result.uninspected.includes(path)) result.uninspected.push(path);
    }
  }
  result.uninspected.sort();
  if (aliases.length) result.aliases = aliases;
  if (naRaiz.length) result.naRaiz = naRaiz;
  // Issue 297: pedido que o modo `diff` não mostra (worktree igual à base e nada no índice para o próximo commit). O
  // harness não cobra a leitura dele nem o trata como mudança da unidade. O recibo da Spec não usa a marca.
  const mudaram = new Set([...changed, ...untracked]);
  let inalterados = comRecibo ? [] : result.files.map(f => f.path).filter(path => !mudaram.has(path));
  if (inalterados.length) {
    const staged = new Set(list(git('diff', '--cached', '--no-ext-diff', '--no-textconv', '--name-only', '--no-renames', '-z', '--')));
    inalterados = inalterados.filter(path => !staged.has(path));
  }
  if (inalterados.length) result.inalterados = inalterados;
  // 4.0.5: o limite de linhas do harness mede crescimento. Para texto acima do limiar que já existia
  // como arquivo regular na base, o inventário traz também as linhas da base, pela mesma contagem.
  const grandes = result.files.filter(f => f.status === 'text' && f.lines > LIMIAR_LINHAS_NA_BASE);
  if (grandes.length) {
    const blobs = new Map();
    const listagem = gitComOpcoes(['ls-tree', '--full-tree', '-z', base.sha, '--', ...grandes.map(f => f.path)], { env: { ...env, GIT_LITERAL_PATHSPECS: '1' } });
    for (const entry of list(listagem)) {
      const separator = entry.indexOf('\t');
      const [mode, type, object] = entry.slice(0, separator).split(' ');
      if (type === 'blob' && (mode === '100644' || mode === '100755')) blobs.set(entry.slice(separator + 1), object);
    }
    for (const f of grandes) {
      if (!blobs.has(f.path)) continue;
      const lines = linhasDeTexto(gitComOpcoes(['cat-file', 'blob', blobs.get(f.path)], { encoding: 'buffer' }));
      if (lines !== null) (result.baseLines ??= Object.create(null))[f.path] = lines;
    }
  }
  return result;
}
// Mesmo limiar do LIMITE_DE_LINHAS do loop.mjs: abaixo dele o harness não consulta a base.
// 4.0.9 (P7 de "odin em código existente"): caso novo num arquivo de teste que já existe na base.
// O portão congela o arquivo depois de medir o vermelho; sem esta medida, uma linha da base
// alterada ou removida antes disso ficava congelada junto. Cada linha da base precisa continuar no
// arquivo atual, na mesma ordem (subsequência, conferida por varredura gulosa, que acha a
// subsequência sempre que ela existe), e nenhuma marca de foco ou pulo pode aparecer mais vezes do
// que na base: `.only` acrescentado desliga os casos da base sem remover linha. CRLF, espaço no fim
// da linha, BOM e a falta de quebra no fim do arquivo não contam como alteração, e uma linha de
// import que só ganhou nomes vale como a da base. As marcas se ancoram nas APIs de teste
// (`model.fit(` e `query.skip(3)` não contam). Não prova que uma linha inserida dentro de um caso
// existente, um comentário em bloco em volta dele ou um setup novo deixem o caso intacto: isso fica
// com a auditoria.
const RECEPTOR_DE_TESTE = String.raw`\b(?:it|test|describe|context|suite|specify|bench|concurrent|t|this|self|pytest|mark|unittest)\s*\.\s*`;
const MARCAS_DE_FOCO_OU_PULO = [
  ['.only', new RegExp(`${RECEPTOR_DE_TESTE}only\\b`, 'g')],
  ['.skip', new RegExp(`${RECEPTOR_DE_TESTE}skip(?:If)?\\b`, 'g')],
  ['.runIf', new RegExp(`${RECEPTOR_DE_TESTE}runIf\\b`, 'g')],
  ['.todo', new RegExp(`${RECEPTOR_DE_TESTE}todo\\b`, 'g')],
  ['fit/xit', /(?<![.\w$])(?:fit|fdescribe|ftest|xit|xdescribe|xtest|xcontext|xspecify)\s*\(/g],
  // Opções logo depois do nome do caso: test('x', { skip: true }, fn), como no node:test e no vitest.
  ['only/skip/todo: true', /\b(?:it|test|describe|suite)\s*\(\s*(['"`])[^\n]*?\1\s*,\s*\{[^}\n]*\b(?:only|skip|todo)\s*:\s*(?:true\b|['"`])/g],
  ['.skipif', /\bmark\s*\.\s*skipif\b/g],
  ['xfail', /\b(?:mark|pytest)\s*\.\s*xfail\b/g],
  ['pytestmark', /\bpytestmark\b/g],
  ['importorskip', /\bimportorskip\b/g],
  ['__test__', /\b__test__\s*=/g],
  ['load_tests', /\bdef\s+load_tests\b/g],
  ['skipTest/SkipTest/skipIf/expectedFailure', /\b(?:skipTest|SkipTest|skipIf|skipUnless|expectedFailure)\b/g],
];
// `def test_x` repetido no mesmo arquivo: o segundo esconde o primeiro (Python não reclama).
const repetidosDeTestePython = texto => {
  const nomes = [...texto.matchAll(/^[ \t]*(?:async[ \t]+)?def[ \t]+(test\w*)/gm)].map(m => m[1]);
  return nomes.length - new Set(nomes).size;
};
const linhasNormalizadas = texto => {
  const linhas = texto.split('\n').map(l => l.replace(/[ \t\r]+$/, ''));
  if (linhas.at(-1) === '') linhas.pop();
  return linhas;
};
// Linha de import numa linha só: módulo, parte fora das chaves (default, `type`) e nomes.
function importDeUmaLinha(linha) {
  const js = /^(\s*import\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?)\{([^{}]*)\}(\s*from\s*['"][^'"]+['"]\s*;?)$/.exec(linha);
  if (js) return { chave: `${js[1].replace(/\s+/g, ' ')}|${js[3].trim()}`, nomes: js[2].split(',').map(n => n.trim()).filter(Boolean) };
  const py = /^(\s*from\s+\S+\s+import\s+)\(?([^()]*?)\)?\s*$/.exec(linha);
  if (py) return { chave: py[1].replace(/\s+/g, ' '), nomes: py[2].split(',').map(n => n.trim()).filter(Boolean) };
  return null;
}
function cobre(linhaBase, linhaAtual) {
  if (linhaBase === linhaAtual) return true;
  const base = importDeUmaLinha(linhaBase), atual = base && importDeUmaLinha(linhaAtual);
  return !!atual && base.chave === atual.chave && base.nomes.every(n => atual.nomes.includes(n));
}
function textoDoArquivo(bytes, path) {
  if (bytes.includes(0)) throw new Error(`arquivo de teste binário: ${path}`);
  // O TextDecoder já descarta o BOM inicial: base e arquivo atual se comparam sem ele.
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (error) { if (error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA') throw new Error(`arquivo de teste fora de UTF-8: ${path}`); throw error; }
}
function lerDaWorktree(root, path) {
  const file = resolve(root, path);
  let stat;
  try { stat = lstatSync(file); }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null; throw error; }
  const rel = relative(root, realpathSync(file));
  if (!stat.isFile() || rel === '..' || rel.startsWith('../') || isAbsolute(rel)) throw new Error(`arquivo de teste não regular ou fora do workspace: ${path}`);
  return readFileSync(file);
}
function medirAcrescimos(textoBase, textoAtual) {
  const base = linhasNormalizadas(textoBase), atual = linhasNormalizadas(textoAtual);
  let j = 0, removidas = 0, primeiraAusente = null;
  for (const [i, linha] of base.entries()) {
    let k = j;
    while (k < atual.length && !cobre(linha, atual[k])) k++;
    if (k < atual.length) j = k + 1;
    else { removidas++; primeiraAusente ??= i + 1; }
  }
  const acrescentadas = atual.length - (base.length - removidas);
  const contar = (texto, re) => (texto.match(re) ?? []).length;
  const marcas = MARCAS_DE_FOCO_OU_PULO.filter(([, re]) => contar(textoAtual, re) > contar(textoBase, re)).map(([nome]) => nome);
  if (repetidosDeTestePython(textoAtual) > repetidosDeTestePython(textoBase)) marcas.push('def test_ repetido');
  return { removidas, primeiraAusente, acrescentadas, marcas };
}
function acrescimos(paths, base, root) {
  const arquivos = [...paths].sort().map(path => {
    const linha = gitComOpcoes(['ls-tree', '-z', '--full-tree', base.sha, '--', path], { env: { ...env, GIT_LITERAL_PATHSPECS: '1' } }).split('\0').find(l => l.endsWith('\t' + path));
    let medida = { naBase: false, removidas: 0, primeiraAusente: null, acrescentadas: 0, marcas: [] };
    if (linha) {
      const [modo, tipo, oid] = linha.split('\t')[0].split(' ');
      if (tipo !== 'blob' || !['100644', '100755'].includes(modo)) throw new Error(`na base, o teste não é arquivo regular: ${path}`);
      const textoBase = textoDoArquivo(gitComOpcoes(['cat-file', 'blob', oid], { encoding: 'buffer' }), path);
      const bytes = lerDaWorktree(root, path);
      medida = { naBase: true, ...medirAcrescimos(textoBase, bytes === null ? '' : textoDoArquivo(bytes, path)) };
    }
    const { naBase, removidas, primeiraAusente, acrescentadas, marcas } = medida;
    return { path, naBase, removidas, primeiraAusente, acrescentadas, marcas, conferencia: crc32(JSON.stringify([path, base.sha, naBase, removidas, primeiraAusente, acrescentadas, marcas])) };
  });
  return { comparadoCom: base.ref, sha: base.sha, arquivos };
}
const LIMIAR_LINHAS_NA_BASE = 400;
// null = binário (NUL ou UTF-8 inválido); senão, linhas como o inventário sempre contou.
function linhasDeTexto(bytes) {
  if (bytes.includes(0)) return null;
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (error) { if (error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA') return null; throw error; }
  return !text.length ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}
const [mode, ...resto] = process.argv.slice(2);
const comRecibo = mode === 'quality' && resto[0] === '--recibo';
if (comRecibo) resto.shift();
const relevantesArg = mode === 'alteracoes' && resto.at(-2) === '--relevantes' ? resto.splice(-2)[1] : null;
const compacto = mode === 'quality' && resto.at(-1) === '--compacto';
if (compacto) resto.pop();
const extrasIniciais = mode === 'quality' && !comRecibo && resto.at(-2) === '--extras-iniciais' ? resto.splice(-2)[1] : null;
const relatadosArg = mode === 'quality' && !comRecibo && resto.at(-2) === '--relatados' ? resto.splice(-2)[1] : null;
const parteArg = mode === 'diff' && resto.at(-2) === '--parte' ? resto.splice(-2)[1] : null;
const pedido = comRecibo && resto.at(-2) === '--pedido' ? resto.splice(-2)[1] : null;
let pathsDoRecibo = resto[0];
// 4.0.16 (issue 271): quem chama lê esta saída pela ferramenta de shell do agente, que a corta em
// silêncio. No Claude Code o corte vem em 30.000 caracteres quando o comando sai 0 e perto de 10.000
// quando sai com erro. Com --compacto, o inventário que cabe com folga sai como sempre; acima disso,
// caem os itens que o harness não usa, as impressões dos extras ficam num registro fora da worktree e
// o código de saída é 0, porque os erros já estão no JSON. O que nem assim cabe vira recusa nomeada.
const LIMITE_SEM_COMPACTAR = 9000;
const LIMITE_DA_SAIDA = 28000;
const ordenar = v => Array.isArray(v) ? v.map(ordenar) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])])) : v;
const arquivoDoRegistro = sha => join(realpathSync(tmpdir()), `odin-extras-${sha}.json`);
// O nome e a conferência vêm do conteúdo: registro trocado ou adulterado não passa na leitura.
function guardarExtras(extras) {
  const texto = JSON.stringify(ordenar(extras));
  // Temporário dentro da worktree faria do próprio registro um arquivo não rastreado.
  // Os dois lados são físicos: o temporário pode chegar à worktree por um link.
  try { if (dentro(realpathSync(process.cwd()), realpathSync(tmpdir()))) return null; } catch { return null; }
  const sha = createHash('sha256').update(texto).digest('hex');
  try { writeFileSync(arquivoDoRegistro(sha), texto, { flag: 'wx', mode: 0o600 }); }
  catch (error) {
    if (error.code !== 'EEXIST') return null;
    try { lerExtras(sha); } catch { return null; }
  }
  return `${sha}-${crc32(`extras-iniciais\n${sha}`)}`;
}
function lerExtras(sha) {
  let texto;
  try {
    const fd = openSync(arquivoDoRegistro(sha), constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
    try { if (fstatSync(fd).isFile()) texto = readFileSync(fd, 'utf8'); } finally { closeSync(fd); }
  } catch (error) { throw new Error(`registro dos extras iniciais indisponível (${error.code ?? error.message})`); }
  if (texto === undefined || createHash('sha256').update(texto).digest('hex') !== sha) throw new Error('registro dos extras iniciais não confere com a impressão da Spec');
  return new Map(Object.entries(JSON.parse(texto)));
}
// Extra que já existia na Spec: intacto sai da lista, alterado fica marcado em `preexistentes`.
function confrontarExtras(inventario) {
  const [, sha, conferencia] = /^([a-f0-9]{64})-([a-f0-9]{8})$/.exec(extrasIniciais) ?? [];
  if (!sha || crc32(`extras-iniciais\n${sha}`) !== conferencia) throw new Error('--extras-iniciais fora do formato <sha256>-<conferência>');
  const iniciais = lerExtras(sha);
  const hashes = inventario.untrackedHashes ?? {};
  const intactos = new Set(inventario.uninspected.filter(p => Object.hasOwn(hashes, p) && iniciais.get(p) === hashes[p]));
  const preexistentes = [...inventario.uninspected, ...(inventario.naRaiz ?? []).map(a => a.path)].filter(p => iniciais.has(p) && !intactos.has(p));
  retirarExtras(inventario, intactos);
  inventario.extrasIniciais = extrasIniciais;
  if (preexistentes.length) inventario.preexistentes = preexistentes;
}
function retirarExtras(inventario, paths) {
  if (!paths.size) return;
  inventario.uninspected = inventario.uninspected.filter(p => !paths.has(p));
  for (const p of paths) delete inventario.untrackedHashes[p];
  if (!Object.keys(inventario.untrackedHashes).length) delete inventario.untrackedHashes;
  inventario.omitidos = { ...inventario.omitidos, extras: paths.size };
}
function compactar(inventario, pedidos) {
  const nomeados = new Set([...pedidos, ...[...(inventario.aliases ?? []), ...(inventario.naRaiz ?? [])].map(a => a.path)]);
  const nomes = new Set(inventario.files.map(f => f.path));
  const semArquivo = pedidos.filter(p => !nomes.has(p));
  // Além dos pedidos, o harness lê os textos acima do limite de linhas e os candidatos a um relato sem arquivo.
  const files = inventario.files.filter(f => nomeados.has(f.path) || (f.status === 'text' && f.lines > LIMIAR_LINHAS_NA_BASE) || semArquivo.some(p => f.path.endsWith('/' + p)));
  const fora = inventario.files.filter(f => !files.includes(f)).map(f => f.path);
  if (fora.length) inventario.omitidos = { ...inventario.omitidos, files: fora.length };
  inventario.files = files;
  // Issue 297: sem o nome, o harness não confere quem leu o arquivo nem a área dele. Os nomes ocupam só a folga da
  // saída e nunca causam recusa; `semNome` conta os que não couberam. O recibo da Spec fica só com a contagem.
  if (fora.length && !comRecibo) {
    const nomes = inventario.omitidos.nomes = [];
    let livre = LIMITE_DA_SAIDA - JSON.stringify({ ...inventario, omitidos: { ...inventario.omitidos, semNome: fora.length } }).length;
    for (const p of fora) {
      livre -= JSON.stringify(p).length + 1;
      if (livre < 0) break;
      nomes.push(p);
    }
    if (nomes.length < fora.length) inventario.omitidos.semNome = fora.length - nomes.length;
  }
  if (comRecibo && inventario.untrackedHashes) {
    const extras = { ...inventario.untrackedHashes };
    const impressao = Object.keys(extras).length ? guardarExtras(extras) : null;
    // Sem onde gravar, os extras seguem por extenso: o harness ainda consegue compará-los.
    if (impressao) {
      retirarExtras(inventario, new Set(Object.keys(extras)));
      inventario.extrasIniciais = impressao;
    }
  }
}
// `alteracoes` sofre o mesmo corte. Com --relevantes, a lista longa vira os caminhos que o portão TDD
// consulta (testes, apoio, SPEC, pendências e áreas das unidades) e uma amostra dos demais alterados,
// que basta para detectar implementação anterior. `omitidos` conta o que saiu de cada lista.
const AMOSTRA_DE_ALTERADOS = 40;
function resumirAlteracoes(medida) {
  const inteira = JSON.stringify(medida);
  if (relevantesArg === null || inteira.length <= LIMITE_SEM_COMPACTAR) return inteira;
  const relevantes = JSON.parse(relevantesArg);
  if (!Array.isArray(relevantes) || !relevantes.every(p => typeof p === 'string' && p)) throw new Error('--relevantes exige array JSON de caminhos');
  const exatos = new Set(relevantes), pastas = relevantes.filter(p => p.endsWith('/'));
  const naArea = p => pastas.some(d => p.startsWith(d));
  const demais = medida.alterados.filter(p => !exatos.has(p));
  const amostra = new Set([...demais.filter(naArea), ...demais.filter(p => !naArea(p))].slice(0, AMOSTRA_DE_ALTERADOS));
  const alterados = medida.alterados.filter(p => exatos.has(p) || amostra.has(p));
  const montar = adicionados => JSON.stringify({ ...medida, alterados, adicionados, omitidos: { alterados: medida.alterados.length - alterados.length, adicionados: medida.adicionados.length - adicionados.length } });
  // Os caminhos exatos ficam sempre; os novos das áreas entram enquanto couberem.
  const escolhidos = new Set(medida.adicionados.filter(p => exatos.has(p)));
  let livre = LIMITE_DA_SAIDA - montar([...escolhidos]).length;
  for (const p of medida.adicionados) {
    if (escolhidos.has(p) || !naArea(p)) continue;
    livre -= JSON.stringify(p).length + 1;
    if (livre < 0) break;
    escolhidos.add(p);
  }
  const texto = montar(medida.adicionados.filter(p => escolhidos.has(p)));
  if (texto.length > LIMITE_DA_SAIDA) throw new Error(`saída de alteracoes com ${texto.length} caracteres passa do limite de ${LIMITE_DA_SAIDA} que o agente consegue ler, mesmo resumida`);
  return texto;
}
// Issue 297 (odin-11): `diff` sofre o mesmo corte, e o revisor recebia só o começo. Acima do limite sai um índice com
// o tamanho de cada arquivo, e `--parte N` traz o material em partes que cabem numa resposta. Cor e formato de
// submódulo vêm fixos para a configuração da pessoa não esconder onde começa cada arquivo.
const textoDoDiff = (...args) => git('diff', '--no-color', '--submodule=short', '--no-ext-diff', '--no-textconv', ...args);
function trechosPorArquivo(texto, args) {
  const trechos = texto.split(/(?<=\n)(?=diff --(?:git|cc|combined) )/).filter(Boolean);
  const campos = list(textoDoDiff('--name-status', '-z', ...args)), nomes = [];
  while (campos.length) {
    const status = campos.shift();
    if (/^[RC]/.test(status)) campos.shift();
    const path = campos.shift();
    // Arquivo que vira link (ou o contrário) sai do Git em dois trechos: a remoção e a criação.
    nomes.push(...(status === 'T' ? [path, path] : [path]));
  }
  return trechos.map((texto, i) => ({ path: trechos.length === nomes.length ? nomes[i] : texto.split('\n', 1)[0], texto }));
}
// Corta no fim da linha. A linha que sozinha passa do limite é cortada no meio.
function fatiar(texto, limite) {
  const tamanho = t => JSON.stringify(t).length - 2, fatias = [];
  let atual = '', livre = limite;
  const fechar = () => { if (atual) fatias.push(atual); atual = ''; livre = limite; };
  for (let linha of texto.split(/(?<=\n)/)) {
    if (tamanho(linha) > livre) fechar();
    while (tamanho(linha) > limite) {
      let corte = Math.min(linha.length, limite);
      for (let t; (t = tamanho(linha.slice(0, corte))) > limite;) corte = Math.min(corte - 1, Math.floor(corte * limite / t));
      if (/[\uD800-\uDBFF]/.test(linha[corte - 1])) corte--;
      fatias.push(linha.slice(0, corte)); linha = linha.slice(corte);
    }
    atual += linha; livre -= tamanho(linha);
  }
  fechar();
  return fatias;
}
function diffEmPartes({ comparadoCom, rastreados, staged, novos, ...listas }, tamanhoTotal) {
  const montar = (itens, parte = 1e6, partes = 1e6) => JSON.stringify({ comparadoCom, parte, partes,
    arquivos: [...new Set(itens.map(i => i.nome ?? i.path))],
    ...Object.fromEntries(['rastreados', 'staged'].map(campo => [campo, itens.filter(i => i.campo === campo).map(i => i.texto).join('')])),
    novos: itens.filter(i => i.novo).map(i => i.novo) });
  const cabe = itens => montar(itens).length <= LIMITE_DA_SAIDA;
  const porArquivo = new Map();
  for (const item of [
    ...rastreados.map(t => ({ ...t, campo: 'rastreados' })), ...staged.map(t => ({ ...t, campo: 'staged' })), ...novos.map(novo => ({ path: novo.path, novo })),
  ]) porArquivo.set(item.path, [...(porArquivo.get(item.path) ?? []), item]);
  // O que não cabe numa parte vai para o fim, em partes só dele: um lockfile não fica na frente do código.
  const emTrechos = itens => itens.flatMap(item => {
    if (cabe([item])) return [[item]];
    const comTexto = (texto, nome) => ({ ...item, nome, ...(item.novo ? { novo: { ...item.novo, conteudo: texto } } : { texto }) });
    const nome = (i, n) => `${item.path} (trecho ${i} de ${n})`;
    const livre = LIMITE_DA_SAIDA - montar([comTexto('', nome(1e6, 1e6))]).length;
    const fatias = fatiar(item.novo?.conteudo ?? item.texto, Math.max(livre, 1000));
    return fatias.map((texto, i) => [comTexto(texto, nome(i + 1, fatias.length))]);
  });
  const arquivos = [...porArquivo].map(([path, itens]) => ({ path, itens, tamanho: itens.reduce((n, i) => n + JSON.stringify(i.texto ?? i.novo).length, 0) }));
  const grandes = arquivos.filter(a => !cabe(a.itens)).sort((a, b) => a.tamanho - b.tamanho);
  const partes = [[]], indice = [];
  const registrar = ({ path, tamanho }, de) => indice.push({ path, tamanho, parte: de === partes.length ? `${de}` : `${de}-${partes.length}` });
  for (const a of arquivos.filter(a => !grandes.includes(a))) {
    if (partes.at(-1).length && !cabe([...partes.at(-1), ...a.itens])) partes.push([]);
    partes.at(-1).push(...a.itens);
    registrar(a, partes.length);
  }
  if (grandes.length && !partes[0].length) partes.pop();
  for (const a of grandes) {
    const de = partes.length + 1;
    partes.push(...emTrechos(a.itens));
    registrar(a, de);
  }
  const total = partes.length;
  if (parteArg !== null) {
    if (!/^[1-9]\d*$/.test(parteArg) || Number(parteArg) > total) throw new Error(`--parte exige um número de 1 a ${total}: ${JSON.stringify(parteArg)}`);
    return montar(partes[parteArg - 1], Number(parteArg), total);
  }
  const resultado = { comparadoCom, tamanhoTotal, limite: LIMITE_DA_SAIDA, partes: total,
    leitura: `O diff não cabe numa resposta. Rode este mesmo comando com --parte 1${total > 1 ? `, depois --parte 2, até --parte ${total}` : ''}. O índice diz em que parte está cada arquivo.` };
  const omitidos = {}, cheias = { indice, ...listas };
  const todas = valor => Object.fromEntries(Object.keys(cheias).map(k => [k, valor]));
  let livre = LIMITE_DA_SAIDA - JSON.stringify({ ...resultado, ...todas([]), omitidos: todas(1e6) }).length;
  for (const [campo, lista] of Object.entries(cheias)) {
    resultado[campo] = lista.filter(item => (livre -= JSON.stringify(item).length + 1) >= 0);
    if (resultado[campo].length < lista.length) omitidos[campo] = lista.length - resultado[campo].length;
  }
  return JSON.stringify(Object.keys(omitidos).length ? { ...resultado, omitidos } : resultado);
}
// Devolve se o chamador ainda deve sair com erro: saída compactada sai 0.
function emitirInventario(inventario, pedidos = null) {
  if (extrasIniciais !== null && pedidos) confrontarExtras(inventario);
  const ruido = inventario.errors.join('; ').length;
  let compactado = false;
  if (compacto && JSON.stringify(inventario).length + ruido > LIMITE_SEM_COMPACTAR) {
    compactado = true;
    compactar(inventario, pedidos ?? []);
    const tamanho = JSON.stringify(inventario).length;
    if (tamanho > LIMITE_DA_SAIDA) inventario = { files: [], uninspected: [], errors: [`saída do inventário com ${tamanho} caracteres passa do limite de ${LIMITE_DA_SAIDA} que o agente consegue ler, mesmo compactada (${pedidos?.length ?? 0} caminhos pedidos)`] };
  }
  if (comRecibo) {
    const fisica = realpathSync(process.cwd());
    const raizDoPedido = (process.platform === 'win32' ? fisica.replace(/\\/g, '/') : fisica).replace(/\/+$/, '');
    inventario.conferencia = crc32(JSON.stringify([pedido, raizDoPedido, [pathsDoRecibo, ...resto.slice(1)], ordenar(inventario)]));
  }
  console.log(JSON.stringify(inventario));
  return inventario.errors.length > 0 && !compactado;
}
try {
  const aridade = { diff: [1, 2], quality: [1, 3], staged: [1, 1], alteracoes: [0, 1], acrescimos: [2, 2], 'base-loop': [1, 2] }[mode];
  if (!aridade || resto.length < aridade[0] || resto.length > aridade[1]) throw new Error(USO);
  if (comRecibo) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(pedido ?? '')) throw new Error('--recibo exige --pedido <UUID> do run');
    pathsDoRecibo = JSON.parse(resto[0]);
  }
  const root = realpathSync(git('rev-parse', '--show-toplevel').trim());
  if (root !== realpathSync(process.cwd())) throw new Error('execute da raiz física do workspace');
  if (mode === 'base-loop') console.log(baseDoLoop(...resto));
  else inspecionar(root);
} catch (e) {
  if (mode === 'quality') emitirInventario({ files: [], uninspected: [], errors: [e.message] });
  console.error(`ERRO: ${e.message}`);
  process.exitCode = 1;
}

function inspecionar(root) {
  let paths, relatados;
  if (mode === 'quality') {
    const input = JSON.parse(resto[0]);
    if (!Array.isArray(input)) throw new Error(USO);
    paths = new Set(input.map(path => validateQualityPath(path, { root })));
    relatados = new Set();
    if (relatadosArg !== null) {
      const lista = JSON.parse(relatadosArg ?? '');
      if (!Array.isArray(lista) || lista.some(path => typeof path !== 'string' || !paths.has(path))) throw new Error('--relatados exige array JSON de caminhos que também estão nos pedidos');
      relatados = new Set(lista);
    }
  } else paths = mode === 'alteracoes' ? null : escopo(resto[0]);
  if (mode === 'quality') {
    const inventory = qualityInventory(paths, root, resolverBase(resto[1]), resto[2], relatados);
    if (emitirInventario(inventory, [...paths])) {
      console.error(`ERRO: ${inventory.errors.join('; ')}`);
      process.exitCode = 1;
    }
  } else if (mode === 'acrescimos') {
    const base = resolverBase(resto[1]);
    recusarFiltros(base.sha);
    console.log(JSON.stringify(acrescimos(paths, base, root)));
  } else if (mode === 'alteracoes') {
    // alterados = worktree contra a base (rastreados, inclusive o já commitado) e não rastreados
    // não ignorados. adicionados = os que a base não tem: diff `A` e não rastreado que não
    // aparece no diff (não rastreado presente na base sai como `D`, porque o índice não o tem).
    const base = resolverBase(resto[0]);
    recusarFiltros(base.sha);
    const doDiff = list(git('diff', '--name-only', '--no-renames', '-z', base.sha, '--'));
    const novosNoDiff = list(git('diff', '--name-only', '--no-renames', '--diff-filter=A', '-z', base.sha, '--'));
    const naoRastreados = list(git('ls-files', '--others', '--exclude-standard', '-z'));
    const noDiff = new Set(doDiff);
    const alterados = [...new Set([...doDiff, ...naoRastreados])].sort();
    const adicionados = [...new Set([...novosNoDiff, ...naoRastreados.filter(p => !noDiff.has(p))])].sort();
    console.log(resumirAlteracoes({ comparadoCom: base.ref, sha: base.sha, alterados, adicionados }));
  } else if (mode === 'staged') {
    // Sem detecção de rename: tanto a remoção da origem quanto a adição exigem escopo.
    const staged = list(git('diff', '--cached', '--name-only', '--no-renames', '-z', '--'));
    const foraDoEscopo = staged.filter(p => !paths.has(p));
    const ok = staged.length > 0 && foraDoEscopo.length === 0;
    console.log(JSON.stringify({ ok, paths: staged, foraDoEscopo }));
    if (!ok) process.exitCode = 1;
  } else {
    // Com base: rastreados = worktree contra a base, inclusive trabalho já commitado na branch.
    // staged continua contra HEAD: é o que o próximo commit levaria.
    const base = resolverBase(resto[1]);
    recusarFiltros(base.sha);
    const untracked = list(git('ls-files', '--others', '--exclude-standard', '-z'));
    const rastreados = new Set([...list(git('ls-files', '--cached', '-z')), ...list(git('diff', '--name-only', '--no-renames', '-z', base.sha, '--'))]);
    const declaradosNaoInspecionados = [...paths].filter(p => !rastreados.has(p) && !untracked.includes(p));
    const novos = untracked.filter(p => paths.has(p)).map(p => {
      const file = resolve(root, p), real = realpathSync(file), rel = relative(root, real);
      if (lstatSync(file).isSymbolicLink()) {
        validateQualityPath(p, { root, requireFile: true });
        return { path: p, type: 'symlink', targetBase64: readlinkSync(file, { encoding: 'buffer' }).toString('base64') };
      }
      if (!lstatSync(file).isFile() || rel === '..' || rel.startsWith('../') || rel.startsWith('..\\') || isAbsolute(rel)) throw new Error(`arquivo novo não regular ou fora do workspace: ${p}`);
      const bytes = readFileSync(file);
      return { path: p, binario: bytes.includes(0), conteudo: bytes.includes(0) ? null : bytes.toString('utf8') };
    });
    const contraBase = [base.sha, '--'], doIndice = ['--cached', '--'];
    const medida = { comparadoCom: base.ref, rastreados: textoDoDiff(...contraBase), staged: textoDoDiff(...doIndice),
      novos, declaradosNaoInspecionados, novosNaoIncluidos: untracked.filter(p => !paths.has(p)) };
    const inteira = JSON.stringify(medida);
    console.log(parteArg === null && inteira.length <= LIMITE_DA_SAIDA ? inteira : diffEmPartes({ ...medida,
      rastreados: trechosPorArquivo(medida.rastreados, contraBase), staged: trechosPorArquivo(medida.staged, doIndice) }, inteira.length));
  }
}
