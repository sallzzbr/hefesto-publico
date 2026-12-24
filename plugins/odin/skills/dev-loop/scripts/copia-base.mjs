#!/usr/bin/env node
// Cópia descartável da base para medir o vermelho do portão TDD quando a implementação já
// existe na worktree (retomada tardia, rebaseline aprovada). A worktree, o índice e as refs do
// projeto não são tocados: blobs crus via `cat-file` (sem filtros Git) vão
// para um diretório fora do workspace (ou num diretório que o Git dele ignora), e os testes
// atuais da SPEC e o apoio do portão são sobrepostos.
//
//   criar <ref> <array JSON de testes> [--pai <dir>] [--vincular <array JSON de dirs>] [--uv sim|nao] [--apoio <array JSON>] [--recibo original]
//   remover <dir>
//
// `--vincular` cria symlinks na cópia para diretórios de dependência do workspace (ex.:
// node_modules, .venv); o script não instala nada. Cuidado registrado no relatório da cópia:
// dependência que aponta para o código do workspace (install editável, pacote de workspace)
// faz a cópia importar a implementação; isso aparece como teste verde na base e bloqueia
// (direção segura), nunca como vermelho falso.
//
// uv e pnpm 11 sincronizam a pasta antes do comando e, pelo link, regravariam a do projeto com o
// caminho da cópia (issue 296). Com uv, o ambiente Python não é vinculado (`naoVinculados`): o
// `uv run` cria outro na cópia. `--uv` diz se os comandos usam `uv run`; sem ele, vale o uv.lock ao
// lado do ambiente. Com pnpm, a conferência é desligada no pnpm-workspace.yaml da cópia. `remover`
// compara as pastas com o retrato tirado em `criar` e devolve `vinculosAlterados`.
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';
import { dentro, ehVenv, git, gitEnv, lstatExiste, parseOptionPairs, relativoSeguro as relativoSeguroComum, resolveCopyParent, retratoDosVinculos, uvInstalaProjeto, vinculosAlterados, writeGitBlocker } from './copia-descartavel.mjs';
import { hashesDeTestes } from './hashes-testes.mjs';

const MARCA = '.odin-copia-base';
// A marca da cópia também não vale como componente de path vindo de fora.
const relativoSeguro = p => relativoSeguroComum(p) && !p.split('/').includes(MARCA);

// O protocolo envia cabeçalhos de texto, seguidos por exatamente N bytes crus e uma quebra
// de linha. Conferir OID, tipo e tamanho impede usar um blob ausente ou atribuí-lo ao path errado.
async function materializarBlobs(entradas, gravar, processo) {
  const fim = new Promise(resolve => {
    processo.once('error', resolve);
    processo.once('close', code => resolve(code === 0 ? null : new Error(`git cat-file --batch saiu com código ${code}`)));
  });
  let erroDeEnvio;
  processo.stdin.on('error', error => { erroDeEnvio = error; });
  processo.stdin.end(entradas.map(({ oid }) => oid + '\n').join(''));
  const chunks = processo.stdout[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0);
  const timeout = setTimeout(() => processo.kill('SIGKILL'), 120000);
  const lerChunk = async () => {
    const { done, value } = await chunks.next();
    if (done) throw new Error('resposta incompleta de git cat-file --batch');
    timeout.refresh();
    buffer = value;
  };
  const lerBytes = async tamanho => {
    if (tamanho <= buffer.length) {
      const bytes = buffer.subarray(0, tamanho);
      buffer = buffer.subarray(tamanho);
      return bytes;
    }
    const bytes = Buffer.allocUnsafe(tamanho);
    for (let lidos = 0; lidos < tamanho;) {
      if (!buffer.length) await lerChunk();
      const n = buffer.copy(bytes, lidos, 0, tamanho - lidos);
      buffer = buffer.subarray(n);
      lidos += n;
    }
    return bytes;
  };
  try {
    for (const entrada of entradas) {
      let cabecalho = '';
      if (!buffer.length) await lerChunk();
      let quebra = buffer.indexOf(10);
      while (quebra === -1) {
        cabecalho += buffer.toString('ascii');
        if (cabecalho.length > 100) throw new Error('cabeçalho inválido de git cat-file --batch');
        await lerChunk();
        quebra = buffer.indexOf(10);
      }
      cabecalho += buffer.toString('ascii', 0, quebra);
      buffer = buffer.subarray(quebra + 1);
      const m = /^([0-9a-f]{40,64}) blob ([0-9]+)$/.exec(cabecalho);
      const tamanho = m && Number(m[2]);
      if (!m || m[1] !== entrada.oid || tamanho > 64 * 1024 * 1024) throw new Error(`blob ausente, inválido ou acima de 64 MiB: ${entrada.p}`);
      const bytes = await lerBytes(tamanho);
      if ((await lerBytes(1))[0] !== 10) throw new Error(`blob sem terminador: ${entrada.p}`);
      gravar(entrada, bytes);
    }
    if (buffer.length || !(await chunks.next()).done) throw new Error('saída inesperada de git cat-file --batch');
    const erro = await fim;
    if (erro || erroDeEnvio) throw erro ?? erroDeEnvio;
  } finally {
    clearTimeout(timeout);
    // Saída por ler segura o `close` do processo: sem descartá-la, um erro no meio terminava o script com 13, sem
    // mensagem e com a cópia pela metade para trás.
    processo.stdout.destroy();
    if (processo.exitCode === null && processo.signalCode === null) processo.kill('SIGKILL');
    await fim;
  }
}

async function criar(ref, testesJson, resto) {
  const root = realpathSync(git(['rev-parse', '--show-toplevel']).trim());
  if (root !== realpathSync(process.cwd())) throw new Error('execute da raiz física do workspace');
  if (typeof ref !== 'string' || !/^[A-Za-z0-9._/~^@{}-]+$/.test(ref) || ref.startsWith('-') || ref.includes('..')) throw new Error(`ref inválida: ${ref}`);
  const sha = git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).trim();
  if (!/^[0-9a-f]{40,64}$/.test(sha)) throw new Error(`ref não resolve para commit: ${ref}`);
  const testes = JSON.parse(testesJson);
  if (!Array.isArray(testes) || !testes.length || !testes.every(relativoSeguro)) throw new Error('testes: array JSON não vazio de paths relativos');
  const o = parseOptionPairs(resto, ['--pai', '--vincular', '--uv', '--apoio', '--recibo']);
  if (o.recibo !== undefined && o.recibo !== 'original') throw new Error('--recibo exige original');
  if (o.uv !== undefined && !['sim', 'nao'].includes(o.uv)) throw new Error('--uv: sim ou nao');
  const vincular = o.vincular === undefined ? [] : JSON.parse(o.vincular);
  if (!Array.isArray(vincular) || !vincular.every(relativoSeguro)) throw new Error('--vincular: array JSON de paths relativos');
  // Apoio do portão TDD (helpers, fixtures): sobreposto como os testes, sem hash de proteção.
  const apoio = o.apoio === undefined ? [] : JSON.parse(o.apoio);
  if (!Array.isArray(apoio) || !apoio.every(relativoSeguro)) throw new Error('--apoio: array JSON de paths relativos');

  // Origens validadas ANTES de criar a cópia: falha depois do mkdtemp deixava a base inteira
  // para trás sem devolver o path para `remover`.
  const copiados = testes.map(p => posix.normalize(p));
  const apoioCopiado = apoio.map(p => posix.normalize(p)).filter(p => !copiados.includes(p));
  const origens = [...copiados, ...apoioCopiado].map(p => {
    const origem = realpathSync(resolve(root, p));
    if (!dentro(root, origem) || !lstatSync(origem).isFile()) throw new Error(`teste ou apoio fora do workspace ou não regular: ${p}`);
    return [p, origem];
  });

  const pai = resolveCopyParent(root, o.pai);
  // Ler blobs não executa smudge/process nem conversores do checkout. Validar todos os
  // caminhos antes de criar a cópia. Submódulos são preservados como ausência, como antes.
  const entradas = git(['ls-tree', '-r', '-z', sha]).split('\0').filter(Boolean).flatMap(l => {
    const m = /^(\d+) (blob|commit) ([0-9a-f]+)\t([\s\S]+)$/.exec(l);
    if (!m || !relativoSeguro(m[4]) || posix.normalize(m[4]) !== m[4]) throw new Error('path ou entrada inválida na base');
    const [, modo, tipo, oid, p] = m;
    if (tipo === 'commit' && modo === '160000') return [];
    if (tipo !== 'blob' || !['100644', '100755', '120000'].includes(modo)) throw new Error(`modo não materializável: ${modo}`);
    return [{ modo, oid, p }];
  });
  let dir;
  let processo;
  const limpar = () => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  };
  const sinais = Object.entries({ SIGHUP: 129, SIGINT: 130, SIGTERM: 143 }).map(([sinal, status]) => {
    const interromper = () => {
      processo?.kill('SIGKILL');
      limpar();
      process.exit(status);
    };
    process.once(sinal, interromper);
    return [sinal, interromper];
  });
  try {
    dir = mkdtempSync(join(pai, 'odin-base-'));
    dir = realpathSync(dir);
    writeFileSync(join(dir, MARCA), JSON.stringify({ ref, sha, workspace: root }) + '\n');
    processo = spawn('git', ['cat-file', '--batch'], { env: gitEnv, stdio: ['pipe', 'pipe', 'inherit'] });
    await materializarBlobs(entradas, ({ modo, p }, bytes) => {
      let atual = dir;
      for (const parte of dirname(p).split('/').filter(x => x !== '.')) {
        atual = join(atual, parte);
        if (lstatExiste(atual)) {
          if (!lstatSync(atual).isDirectory() || lstatSync(atual).isSymbolicLink()) throw new Error(`symlink ou arquivo no caminho da base: ${p}`);
        } else mkdirSync(atual);
      }
      const destino = join(dir, p);
      if (lstatExiste(destino)) throw new Error(`colisão de caminhos na base: ${p}`);
      if (modo === '120000') symlinkSync(bytes.toString('utf8'), destino);
      else { writeFileSync(destino, bytes, { flag: 'wx' }); chmodSync(destino, modo === '100755' ? 0o755 : 0o644); }
    }, processo);
    // A base pode ter symlink (inclusive absoluto, para dentro do workspace) no caminho de um
    // teste: escrever através dele alterava arquivo rastreado do projeto. Cada componente até o
    // destino precisa ser diretório real da cópia, e um destino symlink é removido, não seguido.
    const destinoSeguro = p => {
      let atual = dir;
      for (const parte of dirname(p).split('/').filter(x => x && x !== '.')) {
        atual = join(atual, parte);
        if (existsSync(atual) || lstatExiste(atual)) {
          if (lstatSync(atual).isSymbolicLink() || !lstatSync(atual).isDirectory()) throw new Error(`a base tem symlink ou arquivo no caminho de ${p} (${relative(dir, atual)}); a cópia não escreve através dele`);
        } else mkdirSync(atual);
      }
      const destino = join(dir, p);
      if (lstatExiste(destino)) { if (lstatSync(destino).isDirectory() && !lstatSync(destino).isSymbolicLink()) throw new Error(`destino é diretório na base: ${p}`); unlinkSync(destino); }
      return destino;
    };
    for (const [p, origem] of origens) copyFileSync(origem, destinoSeguro(p));
    const vinculados = [], naoVinculados = [];
    const pastas = vincular.map(x => posix.normalize(x));
    writeFileSync(join(dir, MARCA), JSON.stringify({ ref, sha, workspace: root, vincular: pastas, retrato: retratoDosVinculos(root, pastas) }) + '\n');
    for (const p of pastas) {
      const origem = resolve(root, p);
      if (!existsSync(origem) || !lstatSync(origem).isDirectory() || lstatExiste(join(dir, p))) continue;
      if (ehVenv(origem) && uvInstalaProjeto(dirname(origem)) && (o.uv === undefined ? existsSync(join(dirname(origem), 'uv.lock')) : o.uv === 'sim')) {
        naoVinculados.push({ path: p, motivo: 'uv run cria o ambiente na cópia e, pelo link, regravaria o do projeto. Para usar o do projeto (runner que o uv não instala sozinho, por exemplo), rode uv run --no-sync ou o python do .venv, com --uv nao' });
        continue;
      }
      // Windows sem Modo de Desenvolvedor recusa symlink comum de diretório; junction não.
      symlinkSync(origem, destinoSeguro(p), process.platform === 'win32' ? 'junction' : undefined);
      vinculados.push(p);
    }
    const configPnpm = 'pnpm-workspace.yaml';
    // O pnpm lê a configuração mais próxima, subindo da pasta do pacote; sem nenhuma, a do lado do lock.
    const subida = p => (p === '.' ? ['.'] : [p, ...subida(dirname(p))]);
    const raizPnpm = p => [configPnpm, 'pnpm-lock.yaml'].map(nome => subida(dirname(p)).find(d => existsSync(join(root, d, nome)))).find(Boolean);
    for (const raiz of new Set(vinculados.map(raizPnpm).filter(Boolean))) {
      const config = join(raiz, configPnpm);
      const texto = existsSync(join(dir, config)) ? readFileSync(join(dir, config), 'utf8') : 'packages:\n  - "."\n';
      writeFileSync(destinoSeguro(config), texto.replace(/^verifyDepsBeforeRun:.*\n?/gm, '').trimEnd() + '\nverifyDepsBeforeRun: false\n');
    }
    // O --pai pode ser um diretório ignorado dentro do workspace: sem o bloqueador, git na cópia subiria até ele.
    writeGitBlocker(dir);
    const out = {
      dir, ref, sha, testes: copiados, apoio: apoioCopiado, vinculados, naoVinculados,
      hashesDosTestes: hashesDeTestes(copiados, dir),
      limites: 'sem repositório Git (git falha dentro da cópia), submódulos e arquivos LFS não materializados; dependências só via --vincular; nada instalado',
    };
    if (o.recibo === 'original') {
      // Arquivo irmão da cópia: remover a árvore não apaga a primeira medição.
      writeFileSync(dir + '.recibo.json', JSON.stringify(out) + '\n', { flag: 'wx', mode: 0o600 });
    }
    return out;
  } catch (e) {
    limpar();
    throw e;
  } finally {
    for (const [sinal, interromper] of sinais) process.removeListener(sinal, interromper);
  }
}

function remover(alvo) {
  if (typeof alvo !== 'string' || !isAbsolute(alvo)) throw new Error('remover exige o caminho absoluto devolvido por criar');
  const dir = realpathSync(alvo);
  const marca = JSON.parse(readFileSync(join(dir, MARCA), 'utf8'));
  if (!marca || typeof marca.sha !== 'string') throw new Error('diretório sem marca de cópia da base; nada removido');
  const alterados = marca.retrato ? vinculosAlterados(marca.retrato, retratoDosVinculos(marca.workspace, marca.vincular)) : [];
  rmSync(dir, { recursive: true, force: false });
  return { removido: dir, sha: marca.sha, vinculosAlterados: alterados };
}

try {
  const [modo, a, b, ...resto] = process.argv.slice(2);
  let out;
  if (modo === 'criar' && a && b) out = await criar(a, b, resto);
  else if (modo === 'remover' && a && b === undefined) out = remover(a);
  else throw new Error('uso: copia-base.mjs criar <ref> <array JSON de testes> [--pai <dir>] [--vincular <array JSON>] [--uv sim|nao] [--apoio <array JSON>] [--recibo original] | remover <dir>');
  console.log(JSON.stringify(out));
} catch (e) {
  console.error(`ERRO: ${e.message}`);
  process.exitCode = 1;
}
