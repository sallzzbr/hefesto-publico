import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { card, fixture, query } from '../../plugins/odin/tests/support/aprendizados-fixture.mjs';

const installed = new URL('../plugins/odin/', import.meta.url);
const url = (path) => new URL(path, installed);
const read = (path) => readFileSync(url(path), 'utf8');

test('A9 — pacote Codex leva o mesmo protocolo local de Claude e aciona a referência no agente principal', () => {
  const skill = read('skills/entregar/SKILL.md');
  assert.match(skill, /aprendizados\.md/);
  for (const pagina of [readFileSync(new URL('../../plugins/odin/README.md', import.meta.url), 'utf8'),
    read('shared/evals/quality/README.md'), read('skills/dev-loop/references/execucao.md')]) {
    const texto = pagina.replace(/\s+/g, ' ');
    assert.doesNotMatch(texto, /(?:memória|aprendizados)[^.]*roadmap/i);
    assert.match(texto, /aprendizados locais/i);
    assert.match(texto, /(?:aceite|confirmação).*?chat/i);
    assert.match(texto, /Markdown local.*?workspace/i);
    assert.match(texto, /planejamento e (?:revisão|review)/i);
    assert.match(texto, /roteador adicional/i);
  }
  const contract = read('shared/skills/entregar/references/aprendizados.md');
  assert.match(contract, /agente principal conduz o piloto no mesmo chat/);
  assert.equal(contract, readFileSync(
    new URL('../../plugins/odin/skills/entregar/references/aprendizados.md', import.meta.url), 'utf8'));
  assert.match(contract, /argumentos do bridge/);
  assert.match(contract, /propor-exclusao/);
  const command = readFileSync(new URL('../../plugins/odin/commands/entregar.md', import.meta.url), 'utf8');
  assert.match(command, /\$\{CLAUDE_PLUGIN_ROOT\}\/skills\/entregar\/SKILL\.md/);
  assert.match(command, /\$\{CLAUDE_PLUGIN_ROOT\}\/skills\/entregar\/references\/aprendizados\.md[\s\S]*Step 0\.5/);
});

test('A9 — helper do pacote Codex grava e recupera com os arquivos instalados', (t) => {
  const cwd = url('shared/skills/entregar/scripts/aprendizados.mjs');
  const f = fixture(t, { helper: fileURLToPath(cwd) });
  const proposal = f.preview();
  assert.equal(f.save(proposal).status, 'gravado');
  assert.deepEqual(f.run('consultar', { query }).cards, [card]);
});
