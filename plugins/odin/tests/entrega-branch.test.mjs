import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { skillCompleta } from './support/skill-completa.mjs';

const ler = caminho => readFileSync(new URL('../skills/entregar/' + caminho, import.meta.url), 'utf8');
const skill = skillCompleta(fileURLToPath(new URL('../skills', import.meta.url)), 'entregar');
const protocolo = ler('references/planejamento-da-spec.md').split('\n## Branch local no planejamento /spec\n')[1].split('\n## ')[0];
const criar = protocolo.match(/```bash\n([\s\S]*?)\n\s*```/)[1];
const envio = skill.split('### Step 10')[1].split('### Step 11')[0];
const consultaDaBase = skill.split('### Step 3')[1].split('### Step 4')[0].match(/`([^`]*\bls-remote --exit-code [^`]+)`/)?.[1];
const comandosEnvio = [...envio.matchAll(/`(git push [^`]+|gh pr create [^`]+|headDaEntrega=[^`]+)`/g)].map(m => m[1]);

function repositorio(t) {
  const dir = mkdtempSync(join(tmpdir(), 'odin-branch-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const trabalho = join(dir, 'entrega');
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(dir, 'config-vazia') };
  const rodar = (cwd, args, vars = {}) => spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=' + join(dir, 'sem-hooks'), ...args], { cwd, env: { ...env, ...vars }, encoding: 'utf8' });
  const git = (cwd, ...args) => {
    const r = rodar(cwd, args);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git(dir, 'init', '-q', '-b', 'principal', 'base');
  const base = join(dir, 'base');
  git(base, 'commit', '--allow-empty', '-qm', 'base');
  git(base, 'worktree', 'add', '-qb', 'outra', trabalho);
  git(trabalho, 'commit', '--allow-empty', '-qm', 'outra entrega');
  const sha = git(base, 'rev-parse', 'HEAD');
  // O Git fornece o mesmo shell que usa nos aliases também no Windows.
  const shell = (cmd, vars) => rodar(trabalho, ['-c', 'alias.prova=!' + cmd, 'prova'], vars);
  return { dir, base, trabalho, git, shell, sha, env };
}

test('SPEC e entrega direta criam do SHA aprovado com a base ocupada e preservam a retomada', t => {
  const { base, trabalho, git, shell, sha } = repositorio(t);
  assert.match(skill.split('### Step 6')[1].split('### Step 7')[0], /\]\(#branch-local-no-planejamento-spec\)/);
  const origem = protocolo.split('2. Na retomada ou adoção')[1].split('3. Para branch nova')[0].replace(/\s+/g, ' ');
  assert.match(origem, /(?:múltiplos|vários) candidatos.*pergunt[ae]/i);
  assert.match(origem, /escolher a base não autoriza criar ou trocar de branch/i);
  assert.match(protocolo, /obter OK.*antes de gravar a SPEC/);
  assert.match(skill, /apenas `\/odin:spec`.*parar aqui/);
  const outra = git(trabalho, 'rev-parse', 'HEAD');
  assert.notEqual(outra, sha);
  for (const branchTrabalho of ['feat/teste', 'equipe/correcao-42']) {
    const vars = { branchBase: 'principal', branchTrabalho, shaBaseAprovado: sha };
    git(trabalho, 'switch', 'outra');
    for (const aprovado of ['', outra]) {
      const r = shell(criar, { ...vars, shaBaseAprovado: aprovado });
      assert.notEqual(r.status, 0);
      assert.equal(git(trabalho, 'branch', '--show-current'), 'outra');
      assert.equal(git(trabalho, 'rev-parse', 'HEAD'), outra);
      assert.equal(git(trabalho, 'branch', '--list', branchTrabalho), '');
    }
    const r = shell(criar, vars);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git(trabalho, 'rev-parse', 'HEAD'), sha);
    assert.equal(git(trabalho, 'branch', '--show-current'), branchTrabalho);
    assert.equal(git(base, 'branch', '--show-current'), 'principal');
    // A SPEC aprovada permanece na árvore. A retomada confere a origem mesmo após um checkpoint.
    writeFileSync(join(trabalho, 'spec.md'), 'SPEC aprovada\n');
    git(trabalho, 'add', '--', 'spec.md');
    git(trabalho, 'commit', '-qm', 'SPEC aprovada');
    const retomar = protocolo.match(/`(git merge-base --is-ancestor [^`]+)`/)[1];
    assert.equal(shell(retomar, vars).status, 0);
    assert.notEqual(git(trabalho, 'rev-parse', 'HEAD'), sha);
    assert.equal(git(trabalho, 'ls-files'), 'spec.md');
  }
});

// Issue 298, odin-31: a SPEC era planejada e medida sobre uma base local atrasada e ninguém avisava. Os comandos
// são os que o Step 3 documenta; o aviso é o que o dono lê na mensagem que pede o OK da branch (item 3).
test('base local diferente da remota é avisada no pedido de OK da branch, sem baixar nem mover nada', t => {
  const { dir, base, trabalho, git, shell, sha } = repositorio(t);
  const step3 = skill.split('### Step 3')[1].split('### Step 4')[0];
  const comparar = consultaDaBase;
  assert.ok(comparar, 'o Step 3 não documenta a comparação da base local com a remota');
  git(dir, 'init', '-q', '--bare', 'origem.git');
  git(base, 'remote', 'add', 'origem', join(dir, 'origem.git'));
  git(base, 'push', '-q', 'origem', 'principal');
  const vars = { remotoBase: 'origem', branchBase: 'principal' };
  const pontaRemota = r => r.stdout.trim().split('\t')[0];

  const igual = shell(comparar, vars);
  assert.equal(igual.status, 0, igual.stderr);
  assert.equal(pontaRemota(igual), sha);

  // Um colega avança a base no remoto. A consulta vê o SHA novo e o repositório local continua como estava.
  git(dir, 'clone', '-q', '-b', 'principal', 'origem.git', 'colega');
  git(join(dir, 'colega'), 'commit', '--allow-empty', '-qm', 'trabalho do colega');
  git(join(dir, 'colega'), 'push', '-q', 'origin', 'principal');
  const novo = git(join(dir, 'colega'), 'rev-parse', 'HEAD');
  const antes = [git(trabalho, 'for-each-ref'), git(trabalho, 'rev-parse', 'HEAD'), git(trabalho, 'status', '--short')];
  const atrasada = shell(comparar, vars);
  assert.equal(atrasada.status, 0, atrasada.stderr);
  assert.equal(pontaRemota(atrasada), novo);
  assert.notEqual(novo, sha);
  assert.deepEqual([git(trabalho, 'for-each-ref'), git(trabalho, 'rev-parse', 'HEAD'), git(trabalho, 'status', '--short')], antes);
  assert.notEqual(shell('git cat-file -e "$novo"', { novo }).status, 0, 'a consulta baixou o commit remoto');

  // Base que só existe no remoto responde exit 0 com um SHA, mas não há ponta local com que comparar.
  git(join(dir, 'colega'), 'push', '-q', 'origin', 'principal:so-remota');
  const soRemota = shell(comparar, { ...vars, branchBase: 'so-remota' });
  assert.equal(soRemota.status, 0, soRemota.stderr);
  assert.equal(pontaRemota(soRemota), novo);
  assert.notEqual(shell('git rev-parse --verify -q "refs/heads/so-remota^{commit}"', {}).status, 0);

  // Base que só existe localmente (exit 2) e remoto fora do ar (outro erro) não se confundem com base igual.
  assert.equal(shell(comparar, { ...vars, branchBase: 'outra' }).status, 2);
  git(base, 'remote', 'set-url', 'origem', join(dir, 'fora-do-ar.git'));
  const semRede = shell(comparar, vars);
  assert.ok(![0, 2].includes(semRede.status), `exit ${semRede.status}`);
  assert.equal(semRede.stdout, '');

  // O aviso vale pelo que cada resultado manda fazer: com trechos soltos, passava até a ordem de não avisar.
  const plano = texto => texto.replace(/\s+/g, ' ').trim();
  const [abertura, lista] = (step3.split('**Base local e remota (entrega nova com remoto):** ')[1] ?? '\n\n').split('\n\n');
  assert.match(plano(abertura), /^compare a ponta local .*Diga o resultado no anúncio .* e de novo na mensagem que pede o OK da branch:$/);
  const itens = lista.split(/\n(?=- )/).map(plano);
  const resultados = [
    [/^- Exit 0 com o SHA local/, /: siga sem aviso\.$/],
    [/^- Exit 0 com outro SHA/, /: avise .*difere da remota.*SHA/],
    [/^- Exit 0 sem a branch local/, /: avise .*só existe no remoto.*SHA.*pergunte.*não continua\.$/],
    [/^- Exit 2/, /: avise .*não existe no remoto/],
    [/^- Outro erro .*consulta sem resposta ou cortada/, /: avise .*não foi conferida.*Nunca trate como igual/],
  ];
  assert.equal(itens.length, resultados.length, 'resultado a mais ou a menos na comparação');
  for (const [quando, manda] of resultados) assert.equal(itens.filter(i => quando.test(i) && manda.test(i)).length, 1, String(manda));

  const item3 = plano(protocolo.split('3. Para branch nova')[1].split('4. Branch inexistente')[0]);
  const codex = readFileSync(new URL('../../../codex/plugins/odin/skills/entregar/SKILL.md', import.meta.url), 'utf8');
  const nativa = plano(codex.split('## SPEC com branch local')[1].split('\n## ')[0]);
  for (const [texto, abre] of [[item3, /^A mesma mensagem (?:traz|diz) /], [nativa, /^(?:A mensagem que pede o OK diz|Na mensagem que pede o OK, diga) se /]]) {
    const aviso = texto.split(/(?<=\.) /).find(f => abre.test(f)) ?? '';
    for (const termo of ['difere da remota', 'dois SHAs', 'não existe no remoto', 'não foi conferida']) assert.ok(aviso.includes(termo), `"${termo}" fora da mensagem que pede o OK`);
  }
  assert.match(item3, /obter OK [^.]*\. A mesma mensagem .*Refaça a consulta se ela não for desta sessão\./);
  assert.match(nativa, /compare a ponta local com a do remoto pelo Step 3/);

  for (const texto of [plano(step3), nativa]) assert.match(texto, /Nada é baixado nem atualizado|não baixa nem atualiza/);
  const move = /git (?:-C \S+ )?(?:pull|fetch|merge|rebase|reset|remote update)\b(?!-)/;
  const ordens = plano([step3, protocolo, nativa].join(' ')).split(/(?<=[.;:])\s/).filter(f => move.test(f) && !/\b(?:não|nem|nunca|sem)\b/i.test(f));
  assert.deepEqual(ordens, [], 'comando que baixa ou move a base');
});

// A consulta é a primeira coisa que toda entrega nova faz na rede. Servidor que aceita e não responde prendia a sessão até o
// limite da ferramenta, e um 401 parava pedindo usuário no terminal.
test('consulta da base que ninguém responde acaba sozinha, e a que exige acesso não pede usuário', async t => {
  const { trabalho, git, env } = repositorio(t);
  const segundos = Number(consultaDaBase.match(/http\.lowSpeedLimit=1 .*http\.lowSpeedTime=(\d+)/)?.[1]);
  assert.ok(segundos >= 5 && segundos <= 30, 'a consulta não tem limite de espera: ' + consultaDaBase);
  // O limite do texto vira 1 segundo para a suíte não esperar por ele.
  const comando = consultaDaBase.replace('http.lowSpeedTime=' + segundos, 'http.lowSpeedTime=1');
  const consultar = async responder => {
    const servidor = createServer(responder).listen(0, '127.0.0.1');
    t.after(() => { servidor.closeAllConnections(); servidor.close(); });
    await once(servidor, 'listening');
    const url = 'http://127.0.0.1:' + servidor.address().port + '/base.git';
    git(trabalho, 'config', 'remote.origem.url', url);
    const vars = { remotoBase: 'origem', branchBase: 'principal', LC_ALL: 'C', GIT_ASKPASS: '', SSH_ASKPASS: '', no_proxy: '127.0.0.1' };
    return new Promise(fim => execFile('git', ['-c', 'alias.prova=!' + comando, 'prova'], { cwd: trabalho, env: { ...env, ...vars }, timeout: 20000 },
      (erro, stdout, stderr) => fim({ status: erro?.code ?? 0, cortado: Boolean(erro?.killed), stdout, stderr })));
  };
  const muda = await consultar(() => {});
  assert.equal(muda.cortado, false, 'a consulta ficou presa esperando o servidor');
  assert.ok(![0, 2].includes(muda.status), 'exit ' + muda.status);
  const fechada = await consultar((_, resposta) => resposta.writeHead(401, { 'WWW-Authenticate': 'Basic realm="prova"' }).end());
  assert.ok(![0, 2].includes(fechada.status), 'exit ' + fechada.status);
  assert.match(fechada.stderr, /terminal prompts disabled/);
});

test('push comum e revisado usam a branch registrada e o PR recebe o head local ou qualificado', t => {
  const { dir, trabalho, git, shell } = repositorio(t);
  const branchTrabalho = 'equipe/ajuste-42';
  git(trabalho, 'switch', '-c', branchTrabalho);
  git(dir, 'init', '--bare', 'destino.git');
  git(trabalho, 'remote', 'add', 'destino', join(dir, 'destino.git'));
  const vars = { branchTrabalho, remotoDaEntrega: 'destino', donoDoFork: 'equipe-fork' };
  const pushes = comandosEnvio.filter(s => s.startsWith('git push'));
  assert.equal(pushes.length, 2);
  for (const [i, push] of pushes.entries()) {
    git(trabalho, 'commit', '--allow-empty', '-qm', 'entrega ' + i);
    const shaCabeca = git(trabalho, 'rev-parse', 'HEAD');
    const r = shell(push, { ...vars, shaCabeca });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git(trabalho, 'ls-remote', '--heads', 'destino'), shaCabeca + '\trefs/heads/' + branchTrabalho);
  }
  const heads = comandosEnvio.filter(s => s.startsWith('headDaEntrega='));
  assert.equal(heads.length, 2);
  const pr = comandosEnvio.find(s => s.startsWith('gh pr create')).replaceAll(/<[\w-]+>/g, 'fixture');
  // Capturar exatamente os argumentos de gh, sem abrir um PR.
  for (const [i, associar] of heads.entries()) {
    const r = shell('gh() { printf "%s\\n" "$@"; }; ' + associar + ' && ' + pr, vars);
    assert.equal(r.status, 0, r.stderr);
    const argv = r.stdout.trim().split(/\r?\n/);
    assert.equal(argv[argv.indexOf('--head') + 1], i ? 'equipe-fork:' + branchTrabalho : branchTrabalho);
  }
});


const scriptsClaude = resolve(import.meta.dirname, '../skills/dev-loop/scripts');
const scriptsCodex = resolve(import.meta.dirname, '../../../codex/plugins/odin/shared/skills/dev-loop/scripts');

function checkpoint(t) {
  const { dir, base, trabalho, git, sha, env } = repositorio(t);
  git(trabalho, 'switch', '-qc', 'entrega', sha);
  const etapa = (path, texto) => {
    writeFileSync(join(trabalho, path), texto);
    git(trabalho, 'add', '--', path);
    git(trabalho, 'commit', '-qm', path);
    return git(trabalho, 'rev-parse', 'HEAD');
  };
  const integrado = etapa('etapa1.txt', 'primeiro checkpoint\n');
  git(base, 'merge', '--ff-only', integrado);
  const cabeca = etapa('etapa2.txt', 'segundo checkpoint\n');
  delete env.NODE_TEST_CONTEXT;
  const node = (scripts, script, ...args) => spawnSync(process.execPath, [join(scripts, script), ...args],
    { cwd: trabalho, env, encoding: 'utf8', timeout: 30000 });
  return { dir, base, trabalho, git, sha, integrado, cabeca, node, env };
}

test('checkpoint integrado continua no escopo do Loop e fora do diff para o alvo atual do PR', t => {
  const { dir, base, trabalho, git, sha, integrado, cabeca, node, env } = checkpoint(t);
  const alvo = git(base, 'rev-parse', 'refs/heads/principal');
  const baseDoPr = git(trabalho, 'merge-base', '--all', alvo, cabeca);
  assert.equal(baseDoPr, integrado);
  assert.equal(git(trabalho, 'diff', '--name-only', baseDoPr, cabeca), 'etapa2.txt');
  writeFileSync(join(trabalho, 'repro.test.cjs'), "require('node:test')('implementou as duas etapas', () => {\n" +
    "  const { existsSync } = require('node:fs');\n" +
    "  require('node:assert/strict').ok(existsSync('etapa1.txt') && existsSync('etapa2.txt'));\n" +
    "});\n");
  for (const scripts of [scriptsClaude, scriptsCodex]) {
    const origem = node(scripts, 'inspecionar-git.mjs', 'base-loop', JSON.stringify({ step5: sha, branchSpec: sha }));
    assert.equal(origem.status, 0, origem.stderr);
    const baseRef = origem.stdout.trim();
    assert.equal(baseRef, sha);
    const diff = node(scripts, 'inspecionar-git.mjs', 'diff', '[]', baseRef);
    assert.equal(diff.status, 0, diff.stderr);
    const { rastreados } = JSON.parse(diff.stdout);
    assert.deepEqual([...rastreados.matchAll(/^diff --git a\/(.*?) b\//gm)].map(m => m[1]), ['etapa1.txt', 'etapa2.txt']);
    const r = node(scripts, 'copia-base.mjs', 'criar', baseRef, '["repro.test.cjs"]', '--pai', dir);
    assert.equal(r.status, 0, r.stderr);
    const copia = JSON.parse(r.stdout);
    assert.equal(copia.sha, sha);
    assert.equal(existsSync(join(copia.dir, 'etapa1.txt')), false);
    assert.equal(existsSync(join(copia.dir, 'etapa2.txt')), false);
    const vermelho = spawnSync(process.execPath, ['--test', 'repro.test.cjs'], { cwd: copia.dir, env, encoding: 'utf8' });
    assert.equal(vermelho.status, 1, vermelho.stdout);
    assert.match(vermelho.stdout, /ERR_ASSERTION/);
    assert.equal(spawnSync(process.execPath, ['--test', 'repro.test.cjs'], { cwd: trabalho, env }).status, 0);
    const removida = node(scripts, 'copia-base.mjs', 'remover', copia.dir);
    assert.equal(removida.status, 0, removida.stderr);
  }
});

test('base do Loop aceita uma entrega nova e uma origem recuperada de um único registro', t => {
  const { trabalho, git, sha, integrado, node } = checkpoint(t);
  git(trabalho, 'switch', '-qc', 'entrega-nova', integrado);
  for (const [registros, esperado] of [
    [{ step5: integrado }, integrado],
    [{ branchSpec: sha }, sha],
    [{ step5: sha.toUpperCase(), baseRef: sha }, sha],
  ]) {
    const r = node(scriptsClaude, 'inspecionar-git.mjs', 'base-loop', JSON.stringify(registros));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), esperado);
  }
});

test('base do Loop recusa origens ausentes, em conflito ou excluídas do histórico', t => {
  const { trabalho, git, sha, integrado, node } = checkpoint(t);
  const recusa = (registros, diagnostico) => {
    const r = node(scriptsClaude, 'inspecionar-git.mjs', 'base-loop', JSON.stringify(registros));
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, diagnostico);
  };
  recusa({}, /origem aprovada ausente/);
  recusa({ baseRef: integrado }, /origem aprovada ausente/);
  recusa({ step5: sha, branchSpec: integrado }, /divergem/);
  recusa({ step5: sha, baseRef: integrado }, /divergem/);
  recusa({ step5: sha.slice(0, 7) }, /SHA completo/);
  recusa({ step5: '1'.repeat(sha.length) }, /commit indisponível/);
  git(trabalho, 'switch', '-q', 'outra');
  git(trabalho, 'switch', '-qC', 'entrega');
  recusa({ step5: integrado, branchSpec: integrado }, /não é ancestral/);
});
