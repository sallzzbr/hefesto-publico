// O principal já conferiu a ausência de chamada na transcrição deste pedido.
// A reserva exclusiva sobrevive à interrupção e a dois executores retomando o mesmo run.
import { spawnSync } from 'node:child_process';
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dentro } from './copia-descartavel.mjs';

try {
  const argumentos = process.argv.slice(2);
  const pedido = argumentos.at(-2) === '--pedido' ? argumentos.splice(-2)[1] : null;
  const [paths, base, ...extras] = argumentos;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(pedido ?? '') || !paths || extras.length || !Array.isArray(JSON.parse(paths))) throw new Error('uso: recuperar-inventario.mjs <paths JSON> [base] --pedido <UUID>');
  const dir = realpathSync(tmpdir());
  const workspace = realpathSync(process.cwd());
  if (dentro(workspace, dir) || !lstatSync(dir).isDirectory()) throw new Error('o diretório privado do run deve estar fora da worktree');
  const argv = ['quality', '--recibo', paths, ...(base === undefined ? [] : [base]), '--pedido', pedido, '--compacto'];
  const chave = JSON.stringify([workspace, argv]);
  const arquivo = join(dir, 'odin-inventario-' + pedido.toLowerCase() + '.json');
  let fd;
  try { fd = openSync(arquivo, 'wx', 0o600); }
  catch (e) { if (e.code !== 'EEXIST') throw e; }
  if (fd !== undefined) {
    try {
      const helper = fileURLToPath(new URL('./inspecionar-git.mjs', import.meta.url));
      const r = spawnSync(process.execPath, [helper, ...argv], { cwd: workspace, encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
      if (r.error || r.signal) throw r.error ?? new Error('medição interrompida: ' + r.signal);
      writeFileSync(fd, JSON.stringify({ chave, status: r.status, stdout: r.stdout, stderr: r.stderr }));
    } finally { closeSync(fd); }
  }
  const leitura = openSync(arquivo, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  let registro;
  try {
    const st = fstatSync(leitura), entrada = lstatSync(arquivo);
    if (!st.isFile() || !entrada.isFile() || st.dev !== entrada.dev || st.ino !== entrada.ino || (process.getuid && st.uid !== process.getuid())) throw new Error('reserva não regular ou de outro usuário');
    registro = JSON.parse(readFileSync(leitura, 'utf8'));
  } finally { closeSync(leitura); }
  if (registro.chave !== chave || ![0, 1].includes(registro.status)) throw new Error('reserva de outro pedido ou medição incompleta');
  process.stdout.write(registro.stdout);
  process.stderr.write(registro.stderr);
  process.exitCode = registro.status;
} catch (e) {
  console.error('Recuperação do inventário encerrada: ' + e.message + '. Uma reserva existente consome a tentativa mesmo sem stdout.');
  process.exitCode = 2;
}
