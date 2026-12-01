import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultHelper = fileURLToPath(new URL('../../skills/entregar/scripts/aprendizados.mjs', import.meta.url));
export const card = {
  id: 'r01',
  rule: 'Use o mesmo limiar na prévia e na efetivação do reembolso.',
  scope: { paths: ['src/reembolsos'], change: 'limiar-de-elegibilidade' },
  origin: { type: 'review', date: '2026-12-01', ref: 'revisao.md#r01' },
  example: 'Para 100 unidades, recuse 99 e aceite 100 e 101 nas duas operações.',
};
export const query = { paths: ['src/reembolsos/previa.mjs'], changes: ['limiar-de-elegibilidade'] };
export const approval = { source: 'owner-chat', decision: 'confirmed' };

export function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

export function fixture(t, { useGit = true, helper = defaultHelper } = {}) {
  const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'odin-109-')));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const archive = join(workspace, '.odin/aprendizados');
  writeFileSync(join(workspace, 'revisao.md'), '# Revisão local\n\n## r01\n\nDivergência sintética.\n');
  if (useGit) {
    git(workspace, 'init', '-q');
    writeFileSync(join(workspace, '.git/info/exclude'), '/.odin/aprendizados/\n');
  }

  function run(command, input = {}, cwd = workspace) {
    if (!existsSync(helper)) return { status: 'implementacao-ausente' };
    const result = spawnSync(process.execPath, [helper, command], {
      cwd, input: JSON.stringify({ access: { individual: true, localOnly: true }, ...input }), encoding: 'utf8',
    });
    assert.equal(result.signal, null, result.stderr);
    assert.equal(result.stderr, '', result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(result.status, output.status === 'indisponivel' || output.status === 'conflito' ? 1 : 0);
    return output;
  }

  function preview(candidate = card, input = {}) {
    const result = run('propor', { card: candidate, ...input });
    assert.equal(result.status, 'proposto', JSON.stringify(result));
    return result;
  }

  function save(proposal, input = {}, cwd = workspace) {
    return run('gravar', { proposal, approval, ...input }, cwd);
  }

  function prepare() {
    mkdirSync(join(workspace, '.odin'), { mode: 0o700 });
    mkdirSync(archive, { mode: 0o700 });
  }

  return { workspace, archive, run, preview, save, prepare };
}
