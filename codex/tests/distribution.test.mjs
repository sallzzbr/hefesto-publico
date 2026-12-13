import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, win32, posix } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import test from 'node:test';

import { caminhoInventario } from '../scripts/sync-resources.mjs';

import { checkDistribution, catalogoPublico } from '../scripts/check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
const pacotes = readdirSync(join(REPO, 'plugins')).filter(p =>
  existsSync(join(REPO, 'plugins', p, '.claude-plugin/plugin.json')));
const totalNativo = pacotes.reduce((total, p) => {
  const pasta = join(REPO, 'codex/plugins', p, 'skills');
  return total + readdirSync(pasta).filter(s => existsSync(join(pasta, s, 'SKILL.md'))).length;
}, 0);

test('os dois READMEs anunciam as contagens públicas derivadas das fontes', async () => {
  const catalogo = catalogoPublico(REPO);
  const n = Object.keys(catalogo).length;
  const total = host => Object.values(catalogo).reduce((t, c) => t+c[host], 0);
  const raiz = await readFile(join(REPO, 'README.md'), 'utf8');
  const nativo = await readFile(join(REPO, 'codex/README.md'), 'utf8');
  assert.ok(raiz.includes(`: ${n} plugins, ${total('claude')} skills Claude e ${total('codex')} skills Codex`));
  assert.ok(nativo.includes(`: ${n} plugins, ${total('codex')} skills`));
  const estrutura = raiz.split('## Estrutura\n')[1].split('\n## ')[0];
  const listados = [...estrutura.matchAll(/^    │   [├└]── ([\w-]+)\//gm)].map(([, nome]) => nome);
  assert.deepEqual(listados.sort(), Object.keys(catalogo).sort());
  const tabela = [...nativo.matchAll(/^\| (\S+) \| (\d+) \|/gm)].map(([, nome, valor]) => [nome.toLowerCase(), Number(valor)]);
  assert.equal(tabela.length, n);
  assert.deepEqual(Object.fromEntries(tabela), Object.fromEntries(Object.entries(catalogo).map(([p,c]) => [p,c.codex])));
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'hefesto-codex-distribution-'));
  await Promise.all([
    cp(join(REPO, 'codex'), join(root, 'codex'), { recursive: true }),
    cp(join(REPO, 'plugins'), join(root, 'plugins'), { recursive: true }),
    cp(join(REPO, 'LICENSE'), join(root, 'LICENSE')),
    cp(join(REPO, '.agents'), join(root, '.agents'), { recursive: true }),
  ]);
  const moduleUrl = `${pathToFileURL(join(root, 'codex/scripts/sync-resources.mjs')).href}?fixture=${Date.now()}-${Math.random()}`;
  const { sincronizar } = await import(moduleUrl);
  return {
    root,
    codexRoot: join(root, 'codex'),
    synchronize: () => sincronizar({ escrever: false }),
  };
}

async function expectFailure(setup, pattern) {
  const fx = await fixture();
  try {
    await setup(fx);
    await assert.rejects(
      checkDistribution({ repoRoot: fx.root, codexRoot: fx.codexRoot, synchronize: fx.synchronize }),
      pattern,
    );
  } finally {
    await rm(fx.root, { recursive: true, force: true });
  }
}

test('accepts the complete isolated distribution', async () => {
  const fx = await fixture();
  try {
    const result = await checkDistribution({
      repoRoot: fx.root,
      codexRoot: fx.codexRoot,
      synchronize: fx.synchronize,
    });
    assert.equal(result.plugins, pacotes.length);
    assert.equal(result.skills, totalNativo);
  } finally {
    await rm(fx.root, { recursive: true, force: true });
  }
});

test('rejects an altered synchronized resource', async () => {
  await expectFailure(async ({ codexRoot }) => {
    const target = join(codexRoot, 'plugins/bragir/shared/skills/analisar-voz/CONTRATO.md');
    await writeFile(target, `${await readFile(target, 'utf8')}\nadulterado\n`);
  }, /recurso divergente: plugins\/bragir\/shared\/skills\/analisar-voz\/CONTRATO\.md/);
});

test('rejects a missing synchronized resource', async () => {
  await expectFailure(async ({ codexRoot }) => {
    await unlink(join(codexRoot, 'plugins/hestia/shared/scripts/brl.py'));
  }, /recurso ausente: plugins\/hestia\/shared\/scripts\/brl\.py/);
});

test('rejects a plugin-root reference whose file is not packaged in shared/', async () => {
  await expectFailure(async ({ codexRoot }) => {
    await unlink(join(codexRoot, 'plugins/hermes/shared/references/regras-origem.md'));
  }, /CLAUDE_PLUGIN_ROOT\}\/references\/regras-origem\.md não existe em shared/);
});

test('rejects a removed native skill', async () => {
  await expectFailure(async ({ codexRoot }) => {
    await rm(join(codexRoot, 'plugins/mimyr/skills/analise-de-aula'), { recursive: true });
  }, /mimyr.*skills.*analise-de-aula|skill.*analise-de-aula/is);
});

test('rejects a native Markdown link that escapes its package', async () => {
  await expectFailure(async ({ codexRoot }) => {
    const skill = join(codexRoot, 'plugins/bragir/skills/analisar-voz/SKILL.md');
    await writeFile(skill, `${await readFile(skill, 'utf8')}\n[escape](../../../../LICENSE)\n`);
  }, /link.*escapa.*pacote|fora do pacote/is);
});

test('rejects malformed YAML in a native skill through the Forja validator', async () => {
  await expectFailure(async ({ codexRoot }) => {
    const skill = join(codexRoot, 'plugins/bragir/skills/analisar-voz/SKILL.md');
    const text = await readFile(skill, 'utf8');
    await writeFile(skill, text.replace(/^description:.*$/m, 'description: [invalid yaml'));
  }, /validador.*bragir|YAML inv[aá]lido/is);
});

test('rejects a marketplace whose native name is not hefesto', async () => {
  await expectFailure(async ({ codexRoot }) => {
    const path = join(codexRoot, '.agents/plugins/marketplace.json');
    const marketplace = JSON.parse(await readFile(path, 'utf8'));
    marketplace.name = 'outro';
    await writeFile(path, `${JSON.stringify(marketplace, null, 2)}\n`);
  }, /marketplace\.name deve ser hefesto/i);
});

test('rejects an absolute marketplace source path even when it points inside codex', async () => {
  await expectFailure(async ({ codexRoot }) => {
    const path = join(codexRoot, '.agents/plugins/marketplace.json');
    const marketplace = JSON.parse(await readFile(path, 'utf8'));
    marketplace.plugins[0].source.path = join(codexRoot, 'plugins', marketplace.plugins[0].name);
    await writeFile(path, `${JSON.stringify(marketplace, null, 2)}\n`);
  }, /path deve ser relativo/i);
});

// Manifesto da raiz: é o que o Codex lê ao instalar por git. Derivado do manifesto de codex/, nunca editado à mão.
const RAIZ = '.agents/plugins/marketplace.json';

test('rejects a missing root marketplace', async () => {
  await expectFailure(async ({ root }) => {
    await unlink(join(root, RAIZ));
  }, /marketplace da raiz ausente/i);
});

test('rejects a root marketplace edited apart from the codex marketplace', async () => {
  await expectFailure(async ({ root }) => {
    const path = join(root, RAIZ);
    const marketplace = JSON.parse(await readFile(path, 'utf8'));
    marketplace.plugins[0].source.path = './plugins/' + marketplace.plugins[0].name;
    await writeFile(path, `${JSON.stringify(marketplace, null, 2)}\n`);
  }, /marketplace da raiz diverge/i);
});

test('rejects a codex marketplace change not carried to the root marketplace', async () => {
  await expectFailure(async ({ codexRoot }) => {
    const path = join(codexRoot, '.agents/plugins/marketplace.json');
    const marketplace = JSON.parse(await readFile(path, 'utf8'));
    marketplace.plugins[0].category = 'Outra';
    await writeFile(path, `${JSON.stringify(marketplace, null, 2)}\n`);
  }, /marketplace da raiz diverge/i);
});

test('sync rewrites the root marketplace pointing at codex/plugins', async () => {
  const fx = await fixture();
  try {
    await unlink(join(fx.root, RAIZ));
    const { sincronizar } = await import(`${pathToFileURL(join(fx.codexRoot, 'scripts/sync-resources.mjs')).href}?write=${Date.now()}`);
    sincronizar({ escrever: true });
    const raiz = JSON.parse(await readFile(join(fx.root, RAIZ), 'utf8'));
    const fonte = JSON.parse(await readFile(join(fx.codexRoot, '.agents/plugins/marketplace.json'), 'utf8'));
    assert.deepEqual(raiz.plugins.map(p => p.source.path), fonte.plugins.map(p => `./codex/plugins/${p.name}`));
    await checkDistribution({ repoRoot: fx.root, codexRoot: fx.codexRoot, synchronize: fx.synchronize });
  } finally {
    await rm(fx.root, { recursive: true, force: true });
  }
});

test('resource inventory keys agree on Windows and POSIX paths', () => {
  const expected = 'plugins/odin/shared/CONTRATO.md';
  const inventory = new Set([expected]);
  assert.equal(caminhoInventario('C:/repo/codex', 'C:/repo/codex/' + expected, win32), expected);
  assert.ok(inventory.has(caminhoInventario('C:/repo/codex', 'C:/repo/codex/' + expected, win32)));
  assert.equal(caminhoInventario('/repo/codex', '/repo/codex/' + expected, posix), expected);
});

test('rejects a native skill without an explicit domain contract reference', async () => {
  await expectFailure(async ({ codexRoot }) => {
    const path = join(codexRoot, 'plugins/hefesto/skills/validar-plugin/SKILL.md');
    await writeFile(path, (await readFile(path, 'utf8')).replace('../../shared/skills/validar-plugin/CONTRATO.md', '#contrato'));
  }, /contrato de domínio em shared/);
});

test('accepts nested string metadata through both native validators', async () => {
  const fx = await fixture();
  try {
    const skill = join(fx.codexRoot, 'plugins/bragir/skills/analisar-voz/SKILL.md');
    await writeFile(skill, (await readFile(skill, 'utf8')).replace('\n---\n', '\nmetadata:\n  short-description: "Voz: estilo pessoal"\n  author: \'D\'\'Ávila\'\n  version: "1.0"\n---\n'));
    const result = await checkDistribution({ repoRoot: fx.root, codexRoot: fx.codexRoot, synchronize: fx.synchronize });
    assert.equal(result.skills, totalNativo);
  } finally { await rm(fx.root, { recursive: true, force: true }); }
});

test('rejects malformed nested metadata without ignoring unknown lines', async () => {
  for (const metadata of [
    'metadata:',
    'metadata:\n  author: "a"\n  author: "b"',
    'metadata:\n  author: [invalid',
    'metadata:\n author: "a"\n  version: "b"',
    'metadata:\n\tauthor: "a"',
    'metadata:\n  author:\n    name: "a"',
    'metadata: "scalar"',
    'metadata:\n  author: true',
    'metadata:\n  author: foo:',
    'metadata:\n  author: 0x10',
    'metadata:\n  author: 0o17',
    'metadata:\n  author: bad\u0001value',
    "metadata:\n  author: 'bad\u0001value'",
    'metadata:\n  author: "unclosed',
    'metadata:\n  author: "a"\nmetadata:\n  version: "1"',
    'description: "duplicate"',
  ]) {
    await expectFailure(async ({ codexRoot }) => {
      const skill = join(codexRoot, 'plugins/bragir/skills/analisar-voz/SKILL.md');
      await writeFile(skill, (await readFile(skill, 'utf8')).replace('\n---\n', `\n${metadata}\n---\n`));
    }, /frontmatter|YAML/i);
  }
});

// ── E3 (hermes 2.0.0) ───────────────────────────────────────────────────────
// Vale na árvore de desenvolvimento e no stage: mede o conjunto de skills do hermes, nunca a existência de outro pacote.
test('C6: Hermes mantém as mesmas skills na fonte, nas entradas e nos contratos', () => {
  const pasta = join(REPO, 'plugins/hermes/skills');
  const esperadas = readdirSync(pasta).filter(n => existsSync(join(pasta, n, 'SKILL.md'))).sort();
  const hermes = join(REPO, 'codex/plugins/hermes');
  assert.deepEqual(readdirSync(join(hermes, 'skills')).sort(), esperadas, 'skills nativas');
  assert.deepEqual(readdirSync(join(hermes, 'shared/skills')).sort(), esperadas, 'contratos em shared');
});

test('runner Codex preserva diagnóstico de falha além de 64 KiB no pipe', async t => {
  const { mkdir } = await import('node:fs/promises');
  const { spawnSync } = await import('node:child_process');
  const root = await mkdtemp(join(tmpdir(), 'codex-pipe-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  for (const dir of ['tests','plugins','scripts']) await mkdir(join(root, dir));
  const script = join(root, 'scripts/testes.mjs');
  await cp(join(REPO, 'codex/scripts/testes.mjs'), script);
  for (let n=0;n<16;n++) await writeFile(join(root, 'tests', n+'.test.mjs'), n ? '' :
    "import test from 'node:test'; for(let i=0;i<200;i++) test(i+'x'.repeat(1100),()=>{}); test('fim',()=>{throw new Error('DIAGNOSTICO_FINAL_731')});");
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  const r = spawnSync(process.execPath, [script], {encoding:'utf8', env});
  assert.equal(r.status, 1);
  assert.ok(r.stdout.length > 150000, JSON.stringify([r.stderr.slice(-210),r.stdout.length,r.stdout.slice(-320)]));
  assert.match(r.stdout.slice(150000), /DIAGNOSTICO_FINAL_731/);
  assert.match(r.stdout, /^# fail 1$/m);
});

test('recursos de domínio novos e ausentes do inventário impedem validar e sincronizar', async t => {
  const fx = await fixture();
  t.after(() => rm(fx.root, { recursive: true, force: true }));
  const source = 'plugins/hermes/skills/analisar-produto/references/nova.md';
  await writeFile(join(fx.root, source), '# Novo contrato');
  const { sincronizar } = await import(pathToFileURL(join(fx.codexRoot, 'scripts/sync-resources.mjs')).href);
  for (const escrever of [false, true]) {
    assert.throws(() => sincronizar({escrever}), /fonte sem inventário.*nova\.md/);
  }
  await unlink(join(fx.root, source));
  for (const residuo of ['.env', 'Thumbs.db', 'local.pyc', 'rascunho.md~', 'erro.log']) {
    await writeFile(join(fx.root, 'plugins/hermes', residuo), '');
  }
  assert.doesNotThrow(() => sincronizar());
  const path = join(fx.codexRoot, 'resources.json');
  const inventario = JSON.parse(await readFile(path, 'utf8'));
  const copia = inventario.arquivos.find(e => e.target === 'plugins/bragir/LICENSE');
  copia.source = 'plugins/iris/skills/escrever-prompt/SKILL.md';
  for (const arquivos of [inventario.arquivos, [...inventario.arquivos].reverse()]) {
    await writeFile(path, JSON.stringify({ ...inventario, arquivos }));
    for (const escrever of [false, true]) {
      assert.throws(() => sincronizar({escrever}), /fonte duplicada/);
    }
  }
  assert.equal(await readFile(join(fx.codexRoot, copia.target), 'utf8'), await readFile(join(fx.root, 'LICENSE'), 'utf8'));
});
