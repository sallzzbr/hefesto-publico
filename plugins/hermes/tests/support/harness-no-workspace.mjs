// Roda o harness de verdade no cwd, que é um workspace criado pelo kit de início: o agente falso lê o
// manifesto do workspace e EXECUTA os comandos de composição e de pré-voo que o harness montou.
// O resto (crítica, correção) vem do cenário, em JSON no stdin. Nenhum provedor é chamado.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { DEFAULTS } from './fixtures-harness.mjs';

const HARNESS = new URL('../../skills/criativo-fluxo/harness/criativo.mjs', import.meta.url);
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const { args, rota, criticas = [], correcoes = [] } = JSON.parse(readFileSync(0, 'utf8'));
const chamadas = [];
const executar = (prompt) => {
  const comando = prompt.match(/```sh\n([\s\S]*?)\n```/)[1];
  const { status, stdout, stderr } = spawnSync('/bin/sh', ['-c', comando], { encoding: 'utf8' });
  let saida = {};
  try { saida = JSON.parse(stdout); } catch { saida = { erro: stderr || stdout }; }
  chamadas.at(-1).comando = comando;
  chamadas.at(-1).exit = status;
  return { ok: status === 0, comando, saida };
};
const respostas = {
  ...DEFAULTS,
  'portao:validar': () => ({
    ok: true, aprovada: true, roughExiste: true, reproduzir: false,
    renderJaExiste: existsSync(rota.acoes.find(a => a.op === 'compor').saida),
    manifesto: JSON.parse(readFileSync('scripts/manifesto-scripts.json', 'utf8')), rota,
  }),
  'composicao:': (_, prompt) => {
    const { ok, comando, saida } = executar(prompt);
    return { ok, artefatos: saida.artefatos || [], falhas: ok ? [] : [{ comando, resumo: saida.erro }] };
  },
  'preflight:': (_, prompt) => {
    const { ok, saida } = executar(prompt);
    return { ok, artefatos: saida.artefatos || [], falhas: saida.falhas || [], checks: saida.checks };
  },
  'crit:': (opts) => ({ ...DEFAULTS['crit:'](opts), findings: criticas.shift() || [] }),
  'correcao:': () => ({ resumo: 'corrigir', promptIa: null, copyCorrigida: null, acoes: correcoes.shift() }),
};
const agent = async (prompt, opts) => {
  chamadas.push({ label: opts.label });
  const chave = Object.keys(respostas).find(k => opts.label === k || (k.endsWith(':') && opts.label.startsWith(k)));
  return respostas[chave](opts, prompt, prompt);
};
const parallel = (thunks) => Promise.all(thunks.map(t => Promise.resolve().then(t).catch(() => null)));
const linhas = readFileSync(HARNESS, 'utf8').split('\n');
const corpo = linhas.slice(linhas.indexOf('}') + 1).join('\n');
const resultado = await new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', corpo)(args, agent, parallel, () => {}, () => {});
console.log(JSON.stringify({ resultado, chamadas }));
