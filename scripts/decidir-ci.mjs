// Calcula dispensas: suítes já medidas na mesma árvore, documentação interna que o guia não liga (no push, só
// sobre commit verde) e, em PR, a repetição das suítes na árvore pública.
// Emitir false preserva o caminho normal, inclusive o filtro próprio da mutation (`decidir-ci.mjs mutacao`).
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const POLITICA = 'scripts/espelho-publico.json';
const WORKFLOW = '.github/workflows/ci.yml';
// Em PR, as suítes só se repetem na árvore pública quando muda o que a monta ou o que as roda. Outra mudança ainda
// pode reprovar só lá; a publicação roda tudo. O publicador, o inventário e a suíte dele são os scripts internos.
const REPETICAO = ['scripts/espelho.mjs', 'scripts/testes-node.mjs', 'scripts/manutencao.mjs', 'codex/scripts/testes.mjs',
  'package.json', 'codex/package.json'];
// O que a mutation mede e com que ferramenta. O package.json entra à parte, só pelos campos que ela usa.
const MUTACAO = ['stryker.conf.json', 'plugins/hefesto/skills/validar-plugin/scripts/validar.mjs',
  'plugins/hefesto/tests/validar-plugin-dominio.test.mjs', 'plugins/hefesto/tests/validar-plugin-manifestos.test.mjs',
  'plugins/hefesto/tests/validar-plugin-paths.test.mjs',
  'stryker.regua.conf.json', 'plugins/hermes/skills/regua-decisao/scripts/regua-decisao.mjs', 'plugins/hermes/tests/regua-decisao.test.mjs',
  'package-lock.json', 'scripts/verificar-mutantes.mjs', 'scripts/manutencao.mjs', 'scripts/cli-mutacao.mjs'];
const completo = () => ({ suites: false, mutation: false, repeticao: false, prova: '' });
const hash = s => typeof s === 'string' && /^[0-9a-f]{40}$/.test(s) && !/^0+$/.test(s);
const verde = r => r?.status === 'completed' && r.conclusion === 'success';

function documentosInternos(arquivos, internos) {
  return arquivos.length > 0 && arquivos.every(f =>
    f.startsWith('docs/') && f.endsWith('.md') && !f.includes('\\') && !/[\x00-\x1f]/.test(f)
    && f.split('/').every(p => p && p !== '.' && p !== '..')
    && internos.some(i => i.endsWith('/') ? f.startsWith(i) : f === i));
}

// O AGENTS.md leva regras para documentos com link, e as suítes conferem a pasta inteira deles: ali nada se dispensa.
// A pasta sai dos links porque este script é público e não pode citar caminho interno.
function ligadosAoGuia(arquivos, guia) {
  const pastas = [...guia.matchAll(/\]\((docs\/(?:[^)\s#]+\/)?)[^)\s#/]+\.md/g)].map(([, pasta]) => pasta);
  return arquivos.some(f => pastas.some(p => f.startsWith(p)));
}

// A consulta é ao workflow por caminho, evento e commit.
// Não filtre por sucesso. A execução mais recente pode ter reprovado ou estar pendente.
function runVerde(api, repo, evento, commit) {
  const { workflow_runs } = api('repos/' + repo + '/actions/workflows/ci.yml/runs?event=' + evento + '&head_sha=' + commit + '&per_page=1');
  const run = workflow_runs[0];
  return verde(run) && run.event === evento && run.head_sha === commit && run.path === WORKFLOW &&
    run.name === 'CI' && run.repository?.full_name === repo && run.head_repository?.full_name === repo ? run : null;
}

// De onde a mutation parte no push: o último commit da master com CI verde. Comparar com o commit anterior deixava
// qualquer mudança fora do alvo passar por cima de uma mutation vermelha ou ainda rodando.
export function ultimoVerde({ repo, api }) {
  try {
    const { workflow_runs } = api('repos/' + repo + '/actions/workflows/ci.yml/runs?event=push&branch=master&status=success&per_page=1');
    const { head_sha } = workflow_runs[0];
    return runVerde(api, repo, 'push', head_sha) ? head_sha : '';
  } catch {
    return '';
  }
}

function conferirPR(api, repo, ramo, prova) {
  const run = runVerde(api, repo, 'pull_request', ramo);
  if (!Number.isSafeInteger(run?.id) || run.id < 1 || !Number.isSafeInteger(run.run_attempt) || run.run_attempt < 1) {
    return completo();
  }
  const { jobs } = api('repos/' + repo + '/actions/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100');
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
  return { ...completo(), suites: true, mutation };
}

export function decidirCI({ evento, payload, repo, sha, git, api }) {
  try {
    if (!['pull_request', 'push'].includes(evento) || !hash(sha) ||
        !repo || payload.repository?.full_name !== repo || payload.repository.fork !== false) return completo();
    const pr = evento === 'pull_request';
    const { base, head } = payload.pull_request ?? {};
    if (pr) {
      if (base.ref !== 'master' || base.repo?.full_name !== repo || head?.repo?.full_name !== repo ||
          head.repo.fork !== false || !hash(head.sha)) return completo();
    } else if (payload.ref !== 'refs/heads/master' || payload.after !== sha || payload.forced !== false) return completo();

    // Leia o commit efetivamente testado. Um merge de PR usa a base como primeiro pai, e ela vale mais que
    // o base.sha do evento: o GitHub o congela na abertura do PR, e a master pode ter andado desde então.
    const [commit, arvore, anterior, ramo, ...outros] = git('show', '-s', '--format=%H %T %P', 'HEAD').trim().split(' ');
    if (commit !== sha || !hash(arvore) || !hash(anterior) || outros.length ||
        (pr ? ramo !== head.sha : payload.before !== anterior)) return completo();
    const arquivos = git('diff', '--name-only', '--no-renames', '-z', anterior, sha, '--').split('\0').filter(Boolean);
    if (!arquivos.length) return completo();
    let repeticao = false;
    if (payload.repository.private === true) {
      const { internos } = JSON.parse(git('show', sha + ':' + POLITICA));
      // No push, documento não herda o verde de uma master vermelha: só dispensa se o commit anterior passou.
      if (documentosInternos(arquivos, internos) && !ligadosAoGuia(arquivos, git('show', sha + ':AGENTS.md')) &&
          (pr || runVerde(api, repo, 'push', anterior))) {
        return { ...completo(), suites: true, mutation: true };
      }
      repeticao = !arquivos.some(f => REPETICAO.includes(f) || (f.startsWith('scripts/') && internos.includes(f)));
    }

    // Squash, rebase ou troca do mecanismo de comprovação mantêm a execução completa.
    if (!hash(ramo) || git('diff', '--name-only', anterior, ramo, '--', WORKFLOW, 'scripts/decidir-ci.mjs') ||
        git('diff', '--name-only', anterior, sha, '--', WORKFLOW, 'scripts/decidir-ci.mjs')) return completo();
    const prova = '@' + arvore + '-' + anterior;
    return pr ? { ...completo(), repeticao, prova } : conferirPR(api, repo, ramo, prova);
  } catch {
    return completo();
  }
}

// Filtro do job de mutation. Sem base confiável, ou com qualquer erro, roda.
export function mudouMutacao({ evento, verde, git }) {
  try {
    const [pai, ramo] = git('show', '-s', '--format=%P', 'HEAD').trim().split(' ');
    const base = evento === 'pull_request' ? ramo && pai : verde;
    if (!hash(base)) return true;
    const arquivos = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--').split('\0');
    if (arquivos.some(f => MUTACAO.includes(f))) return true;
    if (!arquivos.includes('package.json')) return false;
    const usado = commit => {
      const { scripts, devDependencies } = JSON.parse(git('show', commit + ':package.json'));
      return JSON.stringify([scripts.premutation, scripts.mutation, scripts.postmutation, devDependencies]);
    };
    return usado(base) !== usado('HEAD');
  } catch {
    return true;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const env = process.env;
  const executar = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 15000, maxBuffer: 8 << 20 });
  const git = (...args) => executar('git', args);
  let payload = {};
  try {
    payload = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  } catch {
    console.log('Evento indisponível. Executar a esteira completa.');
  }
  if (process.argv[2] === 'mutacao') {
    const rodar = mudouMutacao({ evento: env.GITHUB_EVENT_NAME, verde: env.ULTIMO_VERDE, git });
    console.log(rodar ? 'Rodar a mutation: alvo, teste ou ferramenta mudou, ou não há base comparável.'
      : 'Mutation dispensada: nada do que ela mede ou usa mudou.');
    appendFileSync(env.GITHUB_OUTPUT, 'rodar=' + rodar + '\n');
  } else {
    const evento = env.GITHUB_EVENT_NAME, repo = env.GITHUB_REPOSITORY;
    const api = caminho => JSON.parse(executar('gh', ['api', caminho]));
    const { suites, mutation, repeticao, prova } = decidirCI({ evento, payload, repo, sha: env.GITHUB_SHA, git, api });
    const verde = evento === 'push' && !mutation ? ultimoVerde({ repo, api }) : '';
    console.log('Dispensar suítes:', suites, 'Dispensar mutation:', mutation, 'Dispensar repetição na árvore pública:', repeticao,
      'Prova emitida:', prova || 'nenhuma', 'Último commit verde:', verde || 'não consultado ou ausente');
    appendFileSync(env.GITHUB_OUTPUT, 'suites=' + suites + '\nmutation=' + mutation + '\nrepeticao=' + repeticao + '\nprova=' + prova +
      '\nverde=' + verde + '\n');
  }
}
