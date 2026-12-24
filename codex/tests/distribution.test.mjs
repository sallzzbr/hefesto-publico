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

// Por padrão o Codex entrega ao modelo só o nome das skills (`omit_skill_descriptions`), e descrever a
// tarefa pode não acionar nenhuma. A página ensina o nome e a opção (issue 303).
test('README do Codex ensina a chamar a skill pelo nome e a mostrar as descrições', async () => {
  const nativo = await readFile(join(REPO, 'codex/README.md'), 'utf8');
  const uso = nativo.split('\n## Uso e dependências\n')[1].split('\n## ')[0];
  assert.match(uso, /^\nComece a mensagem com `\$plugin:skill`, por exemplo /);
  assert.ok(uso.includes('Para ele receber também as descrições, ponha esta opção no `config.toml` do seu perfil'));
  assert.equal(/```toml\n([\s\S]*?)```/.exec(uso)?.[1], '[features]\nomit_skill_descriptions = false\n');
  const citadas = [...nativo.matchAll(/\$([a-z][a-z-]*):([a-z][a-z-]*)/g)].filter(([chamada]) => chamada !== '$plugin:skill');
  assert.ok(citadas.length > 0);
  for (const [chamada, plugin, skill] of citadas)
    assert.ok(existsSync(join(REPO, 'codex/plugins', plugin, 'skills', skill, 'SKILL.md')), `o README ensina uma skill que não existe: ${chamada}`);
});

// Quem cria a skill contava com a descrição para acioná-la também no Codex, que a esconde (issue 303).
test('criar-skill avisa nas duas distribuições que o Codex esconde as descrições', async () => {
  const esconde = 'por padrão ele esconde as descrições, e o modelo recebe só o nome da skill';
  for (const [base, contrato] of [['plugins/hefesto/skills', 'SKILL.md'], ['codex/plugins/hefesto/shared/skills', 'CONTRATO.md']]) {
    const pasta = join(REPO, base, 'criar-skill');
    assert.ok((await readFile(join(pasta, contrato), 'utf8')).split('\n## Important\n')[1].includes(esconde), join(base, contrato));
    const regra = (await readFile(join(pasta, 'references/convencoes-skill.md'), 'utf8')).split('\n').find(l => l.includes(esconde)) ?? '';
    assert.match(regra, /^- No Codex/, base);
    for (const saida of ['Dê um nome que diga o que a skill faz', 'ensine no README a chamada `$<plugin>:<skill>`',
      'põe `omit_skill_descriptions = false` em `[features]` do `config.toml`', 'Escreva a description mesmo assim'])
      assert.ok(regra.includes(saida), `${base}: ${saida}`);
  }
});

// O Codex lê no máximo 32 KiB de AGENTS.md (`project_doc_max_bytes`) e só avisa a pessoa: o modelo não
// recebe sinal do corte e segue sem o fim do guia, onde ficam a dúvida e os dados privados (issue 302).
const LIMITE_AGENTS = 32_768;

test('AGENTS.md entra inteiro na sessão do Codex, com o fim do guia e os detalhes ligados por link', async () => {
  const bytes = await readFile(join(REPO, 'AGENTS.md'));
  assert.ok(bytes.length < LIMITE_AGENTS,
    `AGENTS.md tem ${bytes.length} bytes e o Codex corta em ${LIMITE_AGENTS}. Leve detalhe de uso raro para um arquivo com link e a frase "Leia antes de mexer nisto".`);
  const guia = bytes.toString('utf8');
  // O publicador corta o guia em "Adicionar uma skill nova" e fecha com esta seção: a versão pública acaba aqui.
  if (guia.includes('\n## Verificação local')) return;
  for (const secao of ['Adicionar uma skill nova', 'Quando em dúvida', 'TitBits e dados privados'])
    assert.ok(guia.includes(`\n## ${secao}\n`), `AGENTS.md perdeu a seção "${secao}"`);
  for (const [, arquivo] of guia.matchAll(/\]\(([^)\s#]+\.md)/g))
    assert.ok(existsSync(join(REPO, arquivo)), `link quebrado no AGENTS.md: ${arquivo}`);
  // A pasta sai dos próprios links: este teste é público, e a guarda do espelho recusa caminho interno escrito aqui.
  const ligados = guia.split(/\n{2,}/).flatMap(p => [...p.matchAll(/\]\((docs\/[^)\s#]+\.md)/g)].map(m => [m[1], p]));
  assert.ok(ligados.length > 0, 'o que saiu do guia precisa continuar ligado a ele');
  const detalhes = [...new Set(ligados.map(([a]) => dirname(a)))].flatMap(d =>
    readdirSync(join(REPO, d)).filter(f => f.endsWith('.md')).map(f => `${d}/${f}`));
  for (const arquivo of detalhes) {
    const citam = ligados.filter(([a]) => a === arquivo).map(([, p]) => p);
    assert.ok(citam.length > 0, `AGENTS.md não leva a ${arquivo}`);
    for (const paragrafo of citam) assert.match(paragrafo, /leia antes de mexer nisto/i, arquivo);
  }
  // Título sem texto passaria pelas conferências acima.
  for (const arquivo of ['AGENTS.md', ...detalhes]) {
    const secoes = (await readFile(join(REPO, arquivo), 'utf8')).split(/^## /m).slice(1);
    assert.ok(secoes.length > 0, `${arquivo} não tem seção`);
    for (const s of secoes) assert.ok(s.slice(s.indexOf('\n')).trim().length > 40, `${arquivo}: seção vazia "${s.split('\n')[0]}"`);
  }
  assert.ok(guia.split('\n## TitBits e dados privados\n')[1].includes('Nenhum conteúdo real dela entra no público, mesmo anonimizado.'));
});

// Pacote sem controlador levava 4,5 KB sobre um bridge que não tem, mais a política de modelos por papel
// (issue 303). Quem decide é a presença do bridge: pacote novo entra na cobrança sozinho.
test('protocolo do controlador e modelos por papel só vão para os pacotes que têm o bridge', async () => {
  const comBridge = pacotes.filter(p => existsSync(join(REPO, 'codex/plugins', p, 'runtime/bridge.mjs')));
  assert.ok(comBridge.length > 0 && comBridge.length < pacotes.length);
  for (const p of pacotes) {
    const raiz = join(REPO, 'codex/plugins', p);
    for (const doc of ['CONTROLADORES.md', 'MODELOS.md'])
      assert.equal(existsSync(join(raiz, doc)), comBridge.includes(p), `${p}: ${doc}`);
    assert.doesNotMatch(await readFile(join(raiz, 'RUNTIME.md'), 'utf8'), /state\.json|execucaoCodex|^## Controladores/m,
      `${p}: o RUNTIME voltou a trazer o protocolo do controlador`);
  }
  // Sem este aviso, a skill leria o RUNTIME e não saberia do protocolo nem da política de modelos. Ele cita
  // toda interface que as skills mandam executar: o Odin usa a própria, e não o bridge.
  const aviso = (await readFile(join(REPO, 'codex/runtime/RUNTIME.md'), 'utf8')).split(/\n{2,}/).find(p => p.includes('`CONTROLADORES.md`')) ?? '';
  assert.match(aviso, /^Se o pacote tiver `MODELOS\.md` ao lado deste arquivo, leia-o antes de despachar agentes\. Se tiver `CONTROLADORES\.md`, leia-o antes de usar `runtime\//);
  const interfaces = new Set();
  for (const p of comBridge) {
    const skills = join(REPO, 'codex/plugins', p, 'skills');
    for (const f of readdirSync(skills, { recursive: true }).filter(f => f.endsWith('.md')))
      for (const [uso] of (await readFile(join(skills, f), 'utf8')).matchAll(/runtime\/[a-z-]+\.mjs/g)) interfaces.add(uso);
  }
  assert.ok(interfaces.size > 0);
  for (const uso of interfaces) assert.ok(aviso.includes('`' + uso + '`'), `o RUNTIME não manda ler o protocolo antes de usar ${uso}`);
  // O protocolo precisa chegar inteiro: os comandos, a recuperação da trava e os links entre as seções.
  const protocolo = await readFile(join(REPO, 'codex/runtime/CONTROLADORES.md'), 'utf8');
  for (const comando of ['iniciar', 'responder', 'proximo'])
    assert.match(protocolo, new RegExp(`^\\d\\. .*\`node "<PLUGIN_DIR>/runtime/bridge\\.mjs" ${comando} "`, 'm'));
  const secoes = new Map(protocolo.split(/^## /m).slice(1).map(s => [s.split('\n')[0].toLowerCase().replaceAll(' ', '-'), s]));
  assert.match(secoes.get('recuperação-manual-após-interrupção') ?? '', /renomeie `\.lock`[^.]*`state\.tmp`/);
  const ancoras = [...protocolo.matchAll(/\]\(#([^)]+)\)/g)].map(([, a]) => a);
  assert.ok(ancoras.length > 0);
  for (const a of ancoras) assert.ok(secoes.has(a), `CONTROLADORES.md aponta para uma seção que não existe: #${a}`);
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

test('rejects a broken link in the controller protocol of a package', async () => {
  await expectFailure(async ({ codexRoot }) => {
    await unlink(join(codexRoot, 'plugins/hermes/MODELOS.md'));
  }, /hermes\/CONTROLADORES\.md: link relativo ausente: MODELOS\.md/);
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

// O scaffold copiava MODELOS.md, que só serve a pacote com bridge: o plugin recém-criado nascia reprovado (issue 303).
test('plugin novo da forja passa no check e não leva a política dos controladores', async t => {
  const fx = await fixture();
  t.after(() => rm(fx.root, { recursive: true, force: true }));
  await cp(join(REPO, '.claude-plugin'), join(fx.root, '.claude-plugin'), { recursive: true });
  const { scaffold } = await import(pathToFileURL(join(fx.root, 'plugins/hefesto/skills/criar-plugin/scripts/scaffold-marketplace.mjs')).href);
  const novo = { repo: fx.root, plugin: 'exemplo', description: 'Write a greeting. Use when pedirem uma saudação.' };
  scaffold({ ...novo, kind: 'plugin', name: 'exemplo' });
  scaffold({ ...novo, kind: 'skill', name: 'saudar' });
  const { sincronizar } = await import(`${pathToFileURL(join(fx.codexRoot, 'scripts/sync-resources.mjs')).href}?novo=${Date.now()}`);
  sincronizar({ escrever: true });
  const result = await checkDistribution({ repoRoot: fx.root, codexRoot: fx.codexRoot, synchronize: fx.synchronize });
  assert.equal(result.plugins, pacotes.length + 1);
  assert.deepEqual(readdirSync(join(fx.codexRoot, 'plugins/exemplo')).sort(), ['.codex-plugin', 'CHANGELOG.md', 'LICENSE', 'RUNTIME.md', 'shared', 'skills']);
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
  const piso = Number((await readFile(script, 'utf8')).match(/PISO_ARQUIVOS = (\d+)/)[1]);
  for (let n=0;n<piso;n++) await writeFile(join(root, 'tests', n+'.test.mjs'), n ? '' :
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
