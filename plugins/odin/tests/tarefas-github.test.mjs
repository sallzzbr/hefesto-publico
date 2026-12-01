import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const scripts = fileURLToPath(new URL('../skills/entregar/scripts/', import.meta.url));
const remoto = 'https://forge.example/equipe/projeto';
const alvo = { repo: 'equipe/projeto', urlRepo: remoto, visibilidade: 'PRIVATE' };
const fake = `
const fs = require('node:fs');
const entrada = JSON.parse(fs.readFileSync('estado.json'));
const args = process.argv.slice(2);
const payload = args.includes('--input') ? JSON.parse(fs.readFileSync(0)) : null;
fs.appendFileSync('chamadas.jsonl', JSON.stringify({ args, payload }) + '\\n');
if (entrada.pausarBusca && args.some(a => a.includes('issues?state='))) {
  fs.writeFileSync('buscando', '1');
  const ate = Date.now() + 5000;
  while (!fs.existsSync('liberar') && Date.now() < ate) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
}
function erro(mensagem) { console.error(mensagem); process.exit(1); }
function saida(valor) { console.log(JSON.stringify(valor)); process.exit(0); }
if (args[0] === 'auth' && args[1] === 'status' && args[3] === 'forge.example') {
  if (entrada.auth === false) erro('no account');
  saida(true);
}
if (args[0] === 'repo' && args[1] === 'view') {
  if (entrada.repoErro) erro(entrada.repoErro);
  const nome = args[2].split('/').slice(1).join('/');
  const fork = entrada.fork && nome === 'equipe/projeto';
  saida({nameWithOwner:nome, url:'https://forge.example/' + nome, visibility:'PRIVATE', isFork:!!fork,
    parent:fork ? {name:'projeto',owner:{login:'origem'}} : null, hasIssuesEnabled:entrada.issues !== false, defaultBranchRef:{name:'main'}});
}
if (args[0] !== 'api' || args[2] !== 'forge.example' || args[3] !== '--method') erro('chamada inesperada');
const metodo = args[4], path = args[5];
if (metodo === 'GET' && entrada.falhaLeitura) erro(entrada.falhaLeitura);
if (metodo !== 'GET' && entrada.falhaEscrita) erro(entrada.falhaEscrita);
const lista = entrada.lista || [];
if (metodo === 'GET' && path.includes('?')) {
  if (!args.includes('--paginate') || !args.includes('--slurp')) erro('falta paginação');
  saida(path.includes('/labels?') ? [[],[{name:'area'}]] : [[],lista]);
}
const base = 'https://forge.example/' + path.split('/').slice(1,3).join('/');
if (metodo === 'GET') {
  const i = lista.find(i => path.endsWith('/' + i.number));
  if (!i) erro('HTTP 404');
  saida(i);
}
if (metodo === 'POST' && path.endsWith('/comments')) saida({html_url:base+'/issues/42#comentario'});
if (metodo === 'POST' && path.endsWith('/issues')) {
  const number = lista.length + 1, html_url = base + '/issues/' + number;
  const i = {number,html_url,title:payload.title,body:payload.body,labels:payload.labels.map(name => ({name})),state:'open'};
  entrada.lista = [...lista,i]; fs.writeFileSync('estado.json',JSON.stringify(entrada)); saida(i);
}
if (metodo === 'PATCH') {
  const i = lista.find(i => path.endsWith('/' + i.number));
  i.state = payload.state; fs.writeFileSync('estado.json',JSON.stringify(entrada)); saida(i);
}
erro('chamada inesperada');
`;

function ambiente(t) {
  const dir = mkdtempSync(join(tmpdir(), 'odin-fonte-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  const git = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
  symlinkSync(git, join(bin, 'git'));
  const gh = join(bin, 'gh');
  writeFileSync(gh, '#!' + process.execPath + '\n' + fake);
  chmodSync(gh, 0o755);
  const configurar = dados => writeFileSync(join(dir, 'estado.json'), JSON.stringify(dados));
  const rodarGit = (...args) => execFileSync(git, args, { cwd: dir, encoding: 'utf8' }).trim();
  rodarGit('init', '-q');
  rodarGit('remote', 'add', 'origin', remoto + '.git');
  configurar({});
  writeFileSync(join(dir, 'chamadas.jsonl'), '');
  const chamadas = () => readFileSync(join(dir, 'chamadas.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse);
  const escritas = () => chamadas().filter(c => c.args.includes('--method') && c.args[4] !== 'GET');
  function executar(script, operacao, dados = {}, autorizacao) {
    const args = [join(scripts, script), operacao];
    if (autorizacao !== undefined) args.push('--autorizacao', autorizacao);
    return spawnSync(process.execPath, args, { cwd: dir, env: { ...process.env, PATH: bin }, input: JSON.stringify(dados), encoding: 'utf8' });
  }
  function fonte(op, dados, ok) {
    const s = executar('tarefas-github.mjs', op, dados, ok);
    const out = JSON.parse(s.stdout);
    assert.equal(s.status, out.ok ? 0 : 1, s.stderr);
    return out;
  }
  const local = (op, dados) => {
    const s = executar('vinculo-tarefa.mjs', op, dados);
    assert.equal(s.status, 0, s.stderr);
    return JSON.parse(s.stdout);
  };
  return { dir, bin, gh, rodarGit, configurar, chamadas, escritas, fonte, local };
}

const issue = { number: 42, html_url: remoto + '/issues/42', title: 'Rever prazo', body: 'Descrição', labels: [{ name: 'area' }], state: 'open' };
const item = id => {
  const marcador = '<!-- odin:plano/rodada/' + id + ' -->';
  return { ...alvo, marcador, titulo: 'Entrega ' + id, corpo: 'Aspas " e $(exemplo)\n' + marcador, rotulos: ['area'] };
};

test('preflight identifica remoto e autenticação antes de qualquer escrita e distingue falhas', t => {
  const a = ambiente(t);
  assert.equal(a.fonte('detectar').resultado.nameWithOwner, alvo.repo);
  assert.deepEqual(a.chamadas().map(c => c.args[0]), ['auth','repo']);
  for (const [estado, motivo] of [[{auth:false},'sem-autenticacao'],[{repoErro:'not a repository'},'remoto-nao-elegivel'],[{repoErro:'error connecting'},'rede']]) {
    a.configurar(estado);
    assert.equal(a.fonte('detectar').motivo, motivo);
  }
  a.configurar({});
  a.rodarGit('remote','add','outro',remoto);
  assert.equal(a.fonte('detectar').motivo, 'remoto-ambiguo');
  assert.equal(a.fonte('detectar',{remoto:'origin'}).ok, true);
  a.rodarGit('remote','remove','outro');
  rmSync(a.gh);
  assert.equal(a.fonte('detectar').motivo, 'sem-gh');
  a.rodarGit('remote','set-url','origin','local.git');
  assert.equal(a.fonte('detectar').motivo, 'remoto-nao-elegivel');
  a.rodarGit('remote','remove','origin');
  assert.equal(a.fonte('detectar').motivo, 'sem-remoto');
  rmSync(join(a.dir,'.git'), {recursive:true});
  assert.equal(a.fonte('detectar').motivo, 'sem-git');
  assert.equal(a.escritas().length, 0);
});

test('issue por número e URL produz retrato e permite retomar a SPEC correta e preparar a branch e o PR', t => {
  const a = ambiente(t);
  a.configurar({ lista: [issue] });
  const leitura = a.fonte('ler', { issue:'#42' }).resultado;
  assert.deepEqual(leitura, a.fonte('ler', { issue:issue.html_url }).resultado);
  assert.deepEqual(leitura.rotulos, ['area']);
  assert.equal(leitura.corpo, issue.body);
  assert.match(leitura.vinculo, /^\*\*Tarefa:\*\* github:equipe\/projeto#42 · https:\/\/forge.example\/equipe\/projeto\/issues\/42 · lida em \d{4}-\d{2}-\d{2}$/);
  const base = { tarefa: { ...leitura, repo:alvo.repo }, slug:'rever-prazo', repoBase:alvo.repo, integral:true, branchAlvo:'main', branchPadrao:'main', candidatas:[] };
  const arquivo = 'entrega.md';
  assert.deepEqual(a.local('planejar',base).retomadas, []);
  writeFileSync(join(a.dir,arquivo), '# Entrega\n' + leitura.vinculo + '\n**Estado:** em execução\n## SPEC\n');
  base.candidatas.push({path:arquivo,texto:readFileSync(join(a.dir,arquivo),'utf8')},{path:'concluida.md',texto:leitura.vinculo+'\n**Estado:** entregue'});
  const spec = '## SPEC\n## Critérios de aceite\n| # | Critério | Tipo | Teste |\n|---|---|---|---|\n| C1 | Prazo | reprodução | teste.js |\n';
  const medir = texto => {
    writeFileSync(join(a.dir, 'criterios.md'), texto);
    const helper = join(scripts, '../../dev-loop/scripts/spec-ids.mjs');
    return JSON.parse(execFileSync(process.execPath, [helper, join(a.dir, 'criterios.md')], { encoding: 'utf8' }));
  };
  const original = medir(spec);
  assert.deepEqual(original.ids, ['C1']);
  assert.deepEqual(medir(leitura.vinculo + '\n' + spec), original);
  const plano = a.local('planejar',base);
  assert.deepEqual(plano.retomadas,[arquivo]);
  assert.equal(a.rodarGit('check-ref-format','--branch',plano.branch),'feat/42-rever-prazo');
  assert.equal(plano.linhaPR,'Closes #42');
  assert.equal(a.local('planejar',{...base,integral:false}).linhaPR,'Refs #42');
  assert.equal(a.local('planejar',{...base,branchAlvo:'dev'}).linhaPR,'Refs #42');
  assert.equal(a.local('planejar',{...base,repoBase:'origem/projeto'}).linhaPR,'Refs equipe/projeto#42');
  assert.equal(a.local('planejar',{...base,branchAlvo:null}).linhaPR,null);
  assert.deepEqual(a.escritas(),[]);
});

test('plano de três itens é registrado, anotado e retomado sem duplicação', t => {
  const a = ambiente(t);
  for (let rodada = 0; rodada < 2; rodada++) {
    for (let n = 1; n <= 3; n++) {
      const dados = item(n);
      const busca = a.fonte('buscar', dados).resultado;
      assert.equal(busca?.numero ?? null, rodada ? n : null);
      const resultado = a.fonte('criar', dados, 'Aprovo os três itens apresentados').resultado;
      assert.equal(resultado.numero, n);
      assert.equal(resultado.existente, Boolean(rodada));
      const linha = '- [ ] entrega-' + n;
      const marcada = linha + ' · tarefa: #' + n;
      assert.equal(a.local('anotar',{linha:rodada ? marcada : linha,tipo:'plano',numero:n}),marcada);
    }
  }
  const escritas = a.escritas();
  assert.equal(escritas.length,3);
  assert.deepEqual(escritas[0].payload, {title:item(1).titulo,body:item(1).corpo,labels:['area']});
  assert.equal(a.local('anotar',{linha:'- Resolver prazo',tipo:'pendencia',numero:3}),'- Resolver prazo → #3');
});

test('leituras distinguem issue ausente, fechada, número de PR, rede e limite', t => {
  const a = ambiente(t);
  assert.equal(a.fonte('ler',{issue:42}).motivo,'inexistente');
  a.configurar({lista:[{...issue,state:'closed'}]});
  assert.equal(a.fonte('ler',{issue:42}).resultado.estado,'closed');
  a.configurar({lista:[{...issue,pull_request:{}}]});
  assert.equal(a.fonte('ler',{issue:42}).resultado.tipo,'pr');
  assert.equal(a.fonte('fechar',{...alvo,issue:42},'Sim').motivo,'numero-de-pr');
  assert.equal(a.fonte('ler',{issue:'https://forge.example/outro/repo/issues/42'}).motivo,'referencia-invalida');
  for (const [falha,motivo] of [['HTTP 429','limite-de-taxa'],['network timeout','rede']]) {
    a.configurar({falhaLeitura:falha});
    assert.equal(a.fonte('ler',{issue:42}).motivo,motivo);
  }
  assert.deepEqual(a.escritas(),[]);
});

test('escritas dependem do OK, destino e visibilidade e nunca repetem falha incerta', t => {
  const a = ambiente(t);
  for (const op of ['criar','comentar','fechar']) for (const ok of [undefined,' ']) assert.equal(a.fonte(op,item(1),ok).motivo,'sem-autorizacao');
  assert.deepEqual(a.chamadas(),[]);
  assert.equal(a.fonte('criar',{...item(1),visibilidade:'PUBLIC'},'Aprovo').motivo,'destino-divergente');
  assert.equal(a.fonte('criar',{...item(1),rotulos:['novo']},'Aprovo').motivo,'rotulo-inexistente');
  a.configurar({issues:false});
  assert.equal(a.fonte('criar',item(1),'Aprovo').motivo,'issues-desabilitadas');
  assert.equal(a.escritas().length,0);
  for (const [i,[falha,motivo]] of [['HTTP 429','limite-de-taxa'],['HTTP 403','sem-permissao'],['connection reset','rede']].entries()) {
    a.configurar({falhaEscrita:falha});
    assert.equal(a.fonte('criar',item(1),'Aprovo').motivo,motivo);
    assert.equal(a.escritas().length,i+1);
  }
});

test('fork identifica pai e exige escolha explícita para escritas, comentário e fechamento', t => {
  const a = ambiente(t);
  a.configurar({fork:true,lista:[issue]});
  const pai = 'origem/projeto';
  assert.equal(a.fonte('detectar').resultado.pai,pai);
  assert.equal(a.fonte('ler',{issue:42}).motivo,'escolher-destino');
  const alvoPai = {...item(1),repo:pai,urlRepo:'https://forge.example/'+pai};
  assert.equal(a.fonte('criar',alvoPai,'Aprovo').motivo,'sem-autorizacao-pai');
  assert.equal(a.fonte('criar',alvoPai,'Aprovo criar em origem/projeto-antigo').motivo,'sem-autorizacao-pai');
  assert.equal(a.fonte('criar',alvoPai,'Aprovo criar em origem/projeto').ok,true);
  const entrada = {...alvo,issue:42,corpo:'Comentário aprovado'};
  assert.match(a.fonte('comentar',entrada,'Aprovo o comentário').resultado.url,/#comentario$/);
  assert.equal(a.fonte('fechar',entrada,'Aprovo fechar').resultado.estado,'closed');
  assert.equal(a.fonte('fechar',entrada,'Aprovo fechar').resultado.estado,'closed');
  assert.deepEqual(a.escritas().map(c=>c.args[4]),['POST','POST','PATCH']);
});

test('dois criadores do mesmo clone não publicam o mesmo marcador em paralelo', async t => {
  const a = ambiente(t);
  a.configurar({ pausarBusca: true });
  const processo = spawn(process.execPath, [join(scripts, 'tarefas-github.mjs'), 'criar', '--autorizacao', 'Aprovo'], {
    cwd: a.dir, env: { ...process.env, PATH: a.bin }, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let saida = '';
  processo.stdout.on('data', d => { saida += d; });
  const termino = new Promise((ok, erro) => { processo.once('error', erro); processo.once('close', ok); });
  processo.stdin.end(JSON.stringify(item(1)));
  try {
    const limite = Date.now() + 5000;
    while (!existsSync(join(a.dir, 'buscando')) && Date.now() < limite) await new Promise(ok => setTimeout(ok, 10));
    assert.ok(existsSync(join(a.dir, 'buscando')), 'o primeiro processo entrou na busca com a reserva');
    assert.equal(a.fonte('criar',item(1),'Aprovo').motivo, 'operacao-em-curso');
  } finally {
    writeFileSync(join(a.dir, 'liberar'), '1');
    assert.equal(await termino, 0);
  }
  assert.equal(JSON.parse(saida).resultado.numero, 1);
  assert.equal(a.escritas().length, 1);
});
