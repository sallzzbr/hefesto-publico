// Calcula dispensas apenas para testes já medidos na mesma árvore ou documentação interna.
// Emitir false preserva o caminho normal, inclusive o filtro próprio da mutation.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const POLITICA = 'scripts/espelho-publico.json';
const WORKFLOW = '.github/workflows/ci.yml';
const completo = () => ({ suites: false, mutation: false, prova: '' });
const hash = s => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s) && !/^0+$/.test(s);
const verde = r => r?.status === 'completed' && r.conclusion === 'success';

function documentosInternos(arquivos, internos) {
  return arquivos.length > 0 && arquivos.every(f =>
    f.startsWith('docs/') && f.endsWith('.md') && !f.includes('\\') && !/[\x00-\x1f]/.test(f)
    && f.split('/').every(p => p && p !== '.' && p !== '..')
    && internos.some(i => i.endsWith('/') ? f.startsWith(i) : f === i));
}

function conferirPR(api, repo, ramo, prova) {
  // A consulta é ao workflow por caminho, evento e segundo pai do merge.
  // Não filtre por sucesso. A execução mais recente pode ter reprovado ou estar pendente.
  const raiz = 'repos/' + repo + '/actions/';
  const { workflow_runs } = api(raiz + 'workflows/ci.yml/runs?event=pull_request&head_sha=' + ramo + '&per_page=1');
  const run = workflow_runs[0];
  if (!verde(run) || run.event !== 'pull_request' || run.head_sha !== ramo || run.path !== WORKFLOW ||
      run.name !== 'CI' || run.repository?.full_name !== repo || run.head_repository?.full_name !== repo ||
      !Number.isSafeInteger(run.id) || run.id < 1 || !Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1) {
    return completo();
  }
  const { jobs } = api(raiz + 'runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100');
  function medido(nome, ...passos) {
    const encontrados = jobs.filter(j => j.name === nome);
    const j = encontrados[0];
    return encontrados.length === 1 && verde(j) && j.run_id === run.id &&
      j.run_attempt === run.run_attempt && j.head_sha === ramo &&
      Array.isArray(j.steps) && passos.every(p => j.steps.some(s => s.name === p && verde(s)));
  }
  if (!medido('Validador de marketplace e plugins', 'Validar marketplace') ||
      !medido('Distribuição Codex' + prova, 'Executar Codex') ||
      !medido('Suítes node' + prova, 'Executar Node') ||
      !medido('Suítes pytest' + prova, 'Executar pytest', 'Cobertura Hestia')) return completo();
  // Um job verde com o comando da mutation dispensado não é uma execução do Stryker.
  const mutation = medido('Mutation testing' + prova, 'Executar mutation');
  return { suites: true, mutation, prova: '' };
}

export function decidirCI({ evento, payload, repo, sha, git, api }) {
  try {
    if (!['pull_request', 'push'].includes(evento) || !hash(sha) ||
        !repo || payload.repository?.full_name !== repo || payload.repository.fork !== false) return completo();
    const pr = evento === 'pull_request';
    const { base, head } = payload.pull_request ?? {};
    const anterior = pr ? base?.sha : payload.before;
    if (!hash(anterior)) return completo();
    if (pr) {
      if (base.ref !== 'master' || base.repo?.full_name !== repo || head?.repo?.full_name !== repo ||
          head.repo.fork !== false || !hash(head.sha)) return completo();
    } else if (payload.ref !== 'refs/heads/master' || payload.after !== sha || payload.forced !== false) return completo();

    // Leia o commit efetivamente testado. Um merge de PR usa a base como primeiro pai.
    const [commit, arvore, pai, ramo, ...outros] = git('show', '-s', '--format=%H %T %P', 'HEAD').trim().split(' ');
    if (commit !== sha || !hash(arvore) || pai !== anterior || outros.length || (pr && ramo !== head.sha)) return completo();
    const arquivos = git('diff', '--name-only', '--no-renames', '-z', anterior, sha, '--').split('\0').filter(Boolean);
    if (!arquivos.length) return completo();
    if (payload.repository.private === true) {
      const { internos } = JSON.parse(git('show', sha + ':' + POLITICA));
      if (documentosInternos(arquivos, internos)) return { suites: true, mutation: true, prova: '' };
    }

    // Squash, rebase ou troca do mecanismo de comprovação mantêm a execução completa.
    if (!hash(ramo) || git('diff', '--name-only', anterior, ramo, '--', WORKFLOW, 'scripts/decidir-ci.mjs') ||
        git('diff', '--name-only', anterior, sha, '--', WORKFLOW, 'scripts/decidir-ci.mjs')) return completo();
    const prova = '@' + arvore + '-' + anterior;
    return pr ? { ...completo(), prova } : conferirPR(api, repo, ramo, prova);
  } catch {
    return completo();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const executar = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 15000, maxBuffer: 8 << 20 });
  let decisao = completo();
  try {
    decisao = decidirCI({
      evento: env.GITHUB_EVENT_NAME, payload: JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')),
      repo: env.GITHUB_REPOSITORY, sha: env.GITHUB_SHA,
      git: (...args) => executar('git', args),
      api: caminho => JSON.parse(executar('gh', ['api', caminho])),
    });
  } catch {
    console.log('Evento indisponível. Executar a esteira completa.');
  }
  const { suites, mutation, prova } = decisao;
  console.log('Dispensar suítes:', suites, 'Dispensar mutation:', mutation, 'Prova emitida:', prova || 'nenhuma');
  appendFileSync(env.GITHUB_OUTPUT, 'suites=' + suites + '\nmutation=' + mutation + '\nprova=' + prova + '\n');
}
