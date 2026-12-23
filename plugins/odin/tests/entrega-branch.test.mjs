import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { skillCompleta } from './support/skill-completa.mjs';

const ler = caminho => readFileSync(new URL('../skills/entregar/' + caminho, import.meta.url), 'utf8');
const skill = skillCompleta(fileURLToPath(new URL('../skills', import.meta.url)), 'entregar');
const protocolo = ler('references/steps-detalhados.md').split('## Branch local no planejamento /spec')[1];
const criar = protocolo.match(/```bash\n([\s\S]*?)\n\s*```/)[1];
const envio = skill.split('### Step 10')[1].split('### Step 11')[0];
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
  assert.match(skill.split('### Step 6')[1].split('### Step 7')[0], /steps-detalhados.md#branch-local-no-planejamento-spec/);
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
