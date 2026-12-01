// Decisões locais verificáveis. O chamador lê os arquivos resolvidos e aplica o OK de escrita.
import { readFileSync } from 'node:fs';

function planejar({ tarefa, slug, candidatas, repoBase, branchAlvo, branchPadrao, integral }) {
  if (!tarefa || !/^[\w.-]+\/[\w.-]+$/.test(tarefa.repo) || !Number.isSafeInteger(tarefa.numero) || tarefa.numero < 1 ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !Array.isArray(candidatas)) throw new Error('tarefa, slug ou candidatas inválidos');
  const chave = `github:${tarefa.repo}#${tarefa.numero}`;
  const retomadas = candidatas.filter(({ texto }) => {
    const cabecalho = texto.split(/^##\s/m)[0].split(/\r?\n/);
    return cabecalho.some(l => l.startsWith('**Tarefa:** ' + chave + ' · ' + tarefa.url + ' · ')) && !cabecalho.includes('**Estado:** entregue');
  }).map(c => c.path);
  const mesmoRepo = repoBase === tarefa.repo;
  const fecha = mesmoRepo && integral === true && branchAlvo && branchAlvo === branchPadrao;
  const linhaPR = repoBase && branchAlvo && branchPadrao
    ? (fecha ? 'Closes ' : 'Refs ') + (mesmoRepo ? '' : tarefa.repo) + '#' + tarefa.numero : null;
  return { retomadas, branch: 'feat/' + tarefa.numero + '-' + slug, linhaPR };
}

function anotar({ linha, tipo, numero }) {
  if (!['plano', 'pendencia'].includes(tipo) || typeof linha !== 'string' || !linha.trim() || /[\r\n]/.test(linha) ||
      !Number.isSafeInteger(numero) || numero < 1) throw new Error('linha ou número inválido');
  const sufixo = (tipo === 'plano' ? ' · tarefa: #' : ' → #') + numero;
  if (linha.endsWith(sufixo)) return linha;
  if (/(?: · tarefa: #| → #)\d+$/.test(linha)) throw new Error('linha já vinculada a outra issue');
  return linha + sufixo;
}

try {
  const entrada = JSON.parse(readFileSync(0, 'utf8'));
  const op = process.argv[2];
  if (op !== 'planejar' && op !== 'anotar') throw new Error('use planejar ou anotar');
  console.log(JSON.stringify(op === 'planejar' ? planejar(entrada) : anotar(entrada)));
} catch (erro) { console.error(erro.message); process.exitCode = 1; }
