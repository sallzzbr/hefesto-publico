// Adaptador local. A skill decide o destino e obtém consentimento na sessão.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

class Falha extends Error {
  constructor(motivo) { super(motivo); this.motivo = motivo; }
}
const falhar = motivo => { throw new Falha(motivo); };
const exigir = (ok, motivo = 'entrada-invalida') => { if (!ok) falhar(motivo); };
const texto = v => typeof v === 'string' && v.trim().length > 0;
const ambiente = { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' };
delete ambiente.GH_REPO;

function executar(bin, args, padrao, input) {
  const r = spawnSync(bin, args, { encoding: 'utf8', input, env: ambiente, timeout: 30000, maxBuffer: 16 * 1024 * 1024 });
  if (r.error?.code === 'ENOENT') falhar(bin === 'git' ? 'sem-git' : 'sem-gh');
  if (r.status === 0) return r.stdout.trim();
  const erro = r.stderr || '';
  if (/rate limit|limite de taxa|HTTP 429/i.test(erro)) falhar('limite-de-taxa');
  if (r.error?.code === 'ETIMEDOUT' || /timeout|error connecting|connection|no such host|network|could not resolve host/i.test(erro)) falhar('rede');
  if (/issues are disabled|issues have been disabled/i.test(erro)) falhar('issues-desabilitadas');
  if (/HTTP 401/i.test(erro)) falhar('sem-autenticacao');
  if (/HTTP 403|resource not accessible|permission denied/i.test(erro)) falhar('sem-permissao');
  if (/HTTP 404/i.test(erro)) falhar(padrao === 'leitura-falhou' ? 'inexistente' : padrao);
  falhar(padrao);
}

const campos = 'nameWithOwner,url,visibility,isFork,parent,defaultBranchRef,hasIssuesEnabled';
function consultarRepo(repo) {
  const dados = JSON.parse(executar('gh', ['repo', 'view', repo, '--json', campos], 'remoto-nao-elegivel'));
  exigir(texto(dados.nameWithOwner) && texto(dados.url) && texto(dados.visibility) && typeof dados.hasIssuesEnabled === 'boolean', 'resposta-invalida');
  return dados;
}
function detectar(entrada) {
  exigir(executar('git', ['rev-parse', '--is-inside-work-tree'], 'sem-git') === 'true', 'sem-git');
  const remotos = executar('git', ['remote'], 'sem-remoto').split('\n').filter(Boolean);
  exigir(remotos.length, 'sem-remoto');
  const nome = entrada.remoto ?? (remotos.length === 1 ? remotos[0] : null);
  exigir(remotos.includes(nome) && !nome.startsWith('-'), 'remoto-ambiguo');
  const endereco = executar('git', ['remote', 'get-url', nome], 'sem-remoto');
  // Transporte Git identifica o candidato. Quem confirma a identidade é o gh.
  const ssh = /^git@([\w.-]+):([^:]+)$/.exec(endereco);
  let url;
  try { url = new URL(ssh ? 'ssh://git@' + ssh[1] + '/' + ssh[2] : endereco); }
  catch { falhar('remoto-nao-elegivel'); }
  const repo = url.pathname.replace(/^\//, '').replace(/\.git\/?$/, '').replace(/\/$/, '');
  exigir(['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol) && /^[\w.-]+\/[\w.-]+$/.test(repo), 'remoto-nao-elegivel');
  executar('gh', ['auth', 'status', '--hostname', url.hostname], 'sem-autenticacao');
  const local = consultarRepo(url.hostname + '/' + repo);
  const pai = local.parent?.owner?.login && local.parent?.name ? local.parent.owner.login + '/' + local.parent.name : null;
  let destino = local;
  if (entrada.repo && entrada.repo !== local.nameWithOwner) {
    exigir(local.isFork && entrada.repo === pai, 'destino-divergente');
    destino = consultarRepo(url.hostname + '/' + entrada.repo);
  }
  exigir(new URL(destino.url).hostname === url.hostname && (!entrada.repo || destino.nameWithOwner === entrada.repo), 'destino-divergente');
  return { ...destino, remoto: nome, host: url.hostname, origem: local.nameWithOwner, pai };
}

// Duas worktrees do mesmo clone não podem passar simultaneamente da busca para o POST.
function comReserva(chave, agir) {
  const gitDir = executar('git', ['rev-parse', '--git-common-dir'], 'sem-git');
  const id = createHash('sha256').update(chave).digest('hex');
  const reserva = join(gitDir, 'odin-issue-' + id + '.lock');
  try { mkdirSync(reserva, { mode: 0o700 }); }
  catch (erro) { falhar(erro.code === 'EEXIST' ? 'operacao-em-curso' : 'reserva-indisponivel'); }
  try { return agir(); }
  finally { rmdirSync(reserva); }
}

function main() {
  const [operacao, ...opcoes] = process.argv.slice(2);
  const escrita = ['criar', 'comentar', 'fechar'].includes(operacao);
  exigir(['detectar', 'ler', 'rotulos', 'buscar', 'criar', 'comentar', 'fechar'].includes(operacao));
  if (escrita) exigir(opcoes.length === 2 && opcoes[0] === '--autorizacao' && texto(opcoes[1]), 'sem-autorizacao');
  else exigir(!opcoes.length);
  const entrada = JSON.parse(readFileSync(0, 'utf8').trim() || '{}');
  exigir(entrada && typeof entrada === 'object' && !Array.isArray(entrada));
  const repo = detectar(entrada);
  if (operacao === 'detectar') return repo;
  exigir(repo.hasIssuesEnabled, 'issues-desabilitadas');
  if (repo.isFork || repo.origem !== repo.nameWithOwner) exigir(entrada.repo === repo.nameWithOwner, 'escolher-destino');
  if (escrita) {
    exigir(entrada.repo === repo.nameWithOwner && entrada.visibilidade === repo.visibility && entrada.urlRepo === repo.url, 'destino-divergente');
    if (repo.origem !== repo.nameWithOwner) exigir(opcoes[1].split(/[^\w./-]+/).some(p => p.replace(/\.$/, '') === repo.nameWithOwner), 'sem-autorizacao-pai');
  }

  const prefixo = 'repos/' + repo.nameWithOwner;
  const api = (path, { metodo = 'GET', dados, paginas = false } = {}) => {
    const args = ['api', '--hostname', repo.host, '--method', metodo, prefixo + '/' + path];
    if (paginas) args.push('--paginate', '--slurp');
    if (dados) args.push('--input', '-');
    const resposta = JSON.parse(executar('gh', args, metodo === 'GET' ? 'leitura-falhou' : 'escrita-incerta', dados && JSON.stringify(dados)));
    return paginas ? resposta.flat() : resposta;
  };
  const rotulos = () => api('labels?per_page=100', { paginas: true }).map(r => r.name);
  if (operacao === 'rotulos') return rotulos();

  function buscarOuCriar() {
    // Inclui fechadas e percorre todas as páginas, sem depender do índice de busca.
    const iguais = api('issues?state=all&per_page=100', { paginas: true })
      .filter(i => !i.pull_request && typeof i.body === 'string' && i.body.split(/\r?\n/).includes(entrada.marcador));
    exigir(iguais.length <= 1, 'marcador-ambiguo');
    const existente = iguais[0];
    if (existente) return { numero: existente.number, url: existente.html_url, existente: true };
    if (operacao === 'buscar') return null;
    exigir(texto(entrada.titulo) && texto(entrada.corpo) && entrada.corpo.split(/\r?\n/).includes(entrada.marcador));
    exigir(Array.isArray(entrada.rotulos) && entrada.rotulos.every(texto));
    const disponiveis = rotulos();
    exigir(entrada.rotulos.every(r => disponiveis.includes(r)), 'rotulo-inexistente');
    const i = api('issues', { metodo: 'POST', dados: { title: entrada.titulo, body: entrada.corpo, labels: entrada.rotulos } });
    exigir(Number.isSafeInteger(i.number) && texto(i.html_url), 'escrita-incerta');
    return { numero: i.number, url: i.html_url, existente: false };
  }

  if (operacao === 'buscar' || operacao === 'criar') {
    exigir(typeof entrada.marcador === 'string' && /^<!-- odin:[a-z0-9/._-]+ -->$/.test(entrada.marcador));
    return operacao === 'criar' ? comReserva(repo.url + '\n' + entrada.marcador, buscarOuCriar) : buscarOuCriar();
  }

  const ref = String(entrada.issue ?? '');
  const base = repo.url + '/';
  const referencia = ref.startsWith(base) ? /^(?:issues|pull)\/([1-9]\d*)\/?$/.exec(ref.slice(base.length))?.[1] : ref.replace(/^#/, '');
  exigir(typeof referencia === 'string' && /^[1-9]\d*$/.test(referencia) && Number.isSafeInteger(Number(referencia)), 'referencia-invalida');
  const path = 'issues/' + referencia;
  const i = api(path);
  exigir(i.number === Number(referencia) && texto(i.html_url) && Array.isArray(i.labels) && ['open','closed'].includes(i.state), 'resposta-invalida');
  if (operacao === 'ler') {
    const data = new Date().toISOString().slice(0, 10);
    return { numero: i.number, url: i.html_url, titulo: i.title, corpo: i.body ?? '', rotulos: i.labels.map(r => r.name), estado: i.state,
      tipo: i.pull_request ? 'pr' : 'issue', data, vinculo: '**Tarefa:** github:' + repo.nameWithOwner + '#' + i.number + ' · ' + i.html_url + ' · lida em ' + data };
  }
  exigir(!i.pull_request, 'numero-de-pr');
  if (operacao === 'comentar') {
    exigir(texto(entrada.corpo));
    const c = api(path + '/comments', { metodo: 'POST', dados: { body: entrada.corpo } });
    exigir(texto(c.html_url), 'escrita-incerta');
    return { url: c.html_url };
  }
  if (i.state === 'closed') return { estado: i.state, url: i.html_url };
  const final = api(path, { metodo: 'PATCH', dados: { state: 'closed' } });
  exigir(final.state === 'closed', 'escrita-incerta');
  return { estado: final.state, url: final.html_url };
}

try { console.log(JSON.stringify({ ok: true, resultado: main() })); }
catch (erro) {
  console.log(JSON.stringify({ ok: false, motivo: erro.motivo || 'resposta-invalida' }));
  process.exitCode = 1;
}
