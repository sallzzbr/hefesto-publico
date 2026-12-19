// modulo-ausente.mjs (odin 4.0.3, issue 231): o script que deixa o controlador do portão TDD conferir,
// sem confiar no mecânico, que uma reprodução falhou por import de módulo ainda inexistente. Roda o
// comando de verdade num repositório git descartável e mede worktree (fs) e base (git).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { candidatosDoModulo, conferirAlias, conferirFonteDoAlias, errosDeModulo, resolverErro } from '../skills/dev-loop/scripts/modulo-ausente.mjs';
import { crc32 } from '../skills/dev-loop/scripts/crc32.mjs';

const SCRIPT = resolve(import.meta.dirname, '../skills/dev-loop/scripts/modulo-ausente.mjs');
const ordenar = v => Array.isArray(v) ? v.map(ordenar) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])])) : v;

function repo(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'odin-modulo-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  git('config', 'user.email', 'odin@example.invalid');
  git('config', 'user.name', 'odin');
  mkdirSync(join(dir, 'src/feature/__tests__'), { recursive: true });
  writeFileSync(join(dir, 'src/existe.ts'), 'export const X = 1;\n');
  writeFileSync(join(dir, 'src/feature/__tests__/.gitkeep'), '');
  git('add', '.');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  return { dir, base };
}
const rodar = (dir, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: 'utf8' });

test('errosDeModulo reconhece Jest, Vite, Node ESM, Node CJS e pacote, sem repetir', () => {
  const saida = [
    "Cannot find module '../../constants' from 'src/features/x/__tests__/y.test.ts'",
    "Cannot find module '../../constants' from 'src/features/x/__tests__/y.test.ts'",
    'Failed to resolve import "./.." from "src/a/__tests__/b.test.ts". Does the file exist?',
    "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/w/src/novo.mjs' imported from /w/tests/y.test.mjs",
    "Error: Cannot find module '../src/novo'\nRequire stack:\n- /w/tests/z.test.cjs\n- /w/node_modules/x.js",
    "Cannot find package 'lodash' imported from /w/tests/y.test.mjs",
  ].join('\n');
  assert.deepEqual(errosDeModulo(saida), [
    { formato: 'jest', especificador: '../../constants', importador: 'src/features/x/__tests__/y.test.ts' },
    { formato: 'vite', especificador: './..', importador: 'src/a/__tests__/b.test.ts' },
    { formato: 'node-esm', especificador: '/w/src/novo.mjs', importador: '/w/tests/y.test.mjs' },
    { formato: 'node-cjs', especificador: '../src/novo', importador: '/w/tests/z.test.cjs' },
    { formato: 'pacote', especificador: 'lodash', importador: '/w/tests/y.test.mjs' },
  ]);
  assert.deepEqual(errosDeModulo('SyntaxError: Unexpected token'), []);
});

test('resolverErro resolve relativo ao teste, confere o importador e classifica externo e fora', () => {
  const teste = 'apps/app/src/features/x/triggerPolicy/__tests__/y.test.ts';
  const raizes = ['/w'];
  const jest = e => resolverErro({ formato: 'jest', especificador: e, importador: 'src/features/x/triggerPolicy/__tests__/y.test.ts' }, teste, raizes);
  assert.deepEqual([jest('../../constants').tipo, jest('../../constants').resolvido, jest('../../constants').importadorConfere], ['relativo', 'apps/app/src/features/x/constants', true]);
  assert.equal(jest('./..').resolvido, 'apps/app/src/features/x/triggerPolicy');
  assert.equal(jest('./').resolvido, 'apps/app/src/features/x/triggerPolicy/__tests__');
  assert.equal(jest('lodash').tipo, 'externo');
  assert.equal(jest('~/constants').tipo, 'externo');
  assert.equal(jest('../../../../../../../../fora').tipo, 'fora');
  const outro = resolverErro({ formato: 'jest', especificador: '../x', importador: 'src/outro.ts' }, teste, raizes);
  assert.equal(outro.importadorConfere, false);
  const esm = resolverErro({ formato: 'node-esm', especificador: '/w/src/novo.mjs', importador: 'file:///w/apps/app/src/features/x/triggerPolicy/__tests__/y.test.ts' }, teste, raizes);
  assert.deepEqual([esm.tipo, esm.resolvido, esm.importadorConfere], ['absoluto', 'src/novo.mjs', true]);
  assert.equal(resolverErro({ formato: 'node-esm', especificador: '/outro/x.mjs', importador: '/w/' + teste }, teste, raizes).tipo, 'fora');
});

test('candidatosDoModulo cobre extensões, index do diretório e .js de TS', () => {
  const c = candidatosDoModulo('src/constants');
  assert.ok(['src/constants', 'src/constants.ts', 'src/constants.tsx', 'src/constants.json', 'src/constants/index.ts', 'src/constants/index.js'].every(p => c.includes(p)));
  assert.ok(candidatosDoModulo('src/x.js').includes('src/x.ts'));
  assert.deepEqual(candidatosDoModulo('.').slice(0, 2), ['index.ts', 'index.tsx']);
});

test('medir roda o comando e mede módulo ausente, existente na base e só na worktree, com conferência', (t) => {
  const { dir, base } = repo(t);
  const teste = 'src/feature/__tests__/y.test.ts';
  writeFileSync(join(dir, 'src/so-worktree.ts'), 'export {}\n');
  const erro = (esp) => `node -e "console.error(\\"Cannot find module '${esp}' from '${teste}'\\"); process.exit(1)"`;
  for (const [esp, esperado] of [
    ['../novo', { 'src/feature/novo': ['ausente', 'ausente'], 'src/feature/novo.ts': ['ausente', 'ausente'] }],
    ['../../existe', { 'src/existe.ts': ['arquivo', 'arquivo'] }],
    ['../../so-worktree', { 'src/so-worktree.ts': ['arquivo', 'ausente'] }],
    ['./..', { 'src/feature': ['diretorio', 'diretorio'], 'src/feature/index.ts': ['ausente', 'ausente'] }],
  ]) {
    const p = rodar(dir, base, teste, erro(esp));
    assert.equal(p.status, 0, p.stderr);
    const ev = JSON.parse(p.stdout);
    const { conferencia, ...resto } = ev;
    assert.equal(conferencia, crc32(JSON.stringify(ordenar(resto))), esp);
    assert.equal(ev.exitCode, 1);
    assert.equal(ev.comando, erro(esp));
    assert.equal(ev.modulos.length, 1, esp);
    const tipos = Object.fromEntries(ev.modulos[0].candidatos.map(c => [c.path, [c.worktree, c.base]]));
    for (const [path, par] of Object.entries(esperado)) assert.deepEqual(tipos[path], par, `${esp} ${path}`);
  }
});

test('medir com Node ESM real: o import relativo ausente do próprio teste sai como absoluto dentro do workspace', (t) => {
  const { dir, base } = repo(t);
  mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'tests/y.test.mjs'), "import '../src/novo.mjs';\n");
  const p = rodar(dir, base, 'tests/y.test.mjs', 'node tests/y.test.mjs');
  assert.equal(p.status, 0, p.stderr);
  const ev = JSON.parse(p.stdout);
  assert.notEqual(ev.exitCode, 0);
  assert.equal(ev.modulos[0].tipo, 'absoluto');
  assert.equal(ev.modulos[0].resolvido, 'src/novo.mjs');
  assert.equal(ev.modulos[0].importadorConfere, true);
  assert.ok(ev.modulos[0].candidatos.every(c => c.worktree === 'ausente' && c.base === 'ausente'));
});

test('medir sem erro de módulo devolve lista vazia; base inválida sai 2 sem JSON', (t) => {
  const { dir, base } = repo(t);
  const p = rodar(dir, base, 'src/feature/__tests__/y.test.ts', 'node -e "throw new SyntaxError(\'x\')"');
  assert.equal(p.status, 0, p.stderr);
  assert.deepEqual(JSON.parse(p.stdout).modulos, []);
  const ruim = rodar(dir, 'main', 'src/feature/__tests__/y.test.ts', 'true');
  assert.equal(ruim.status, 2);
  assert.equal(ruim.stdout, '');
  assert.match(ruim.stderr, /baseRef/);
  assert.equal(rodar(dir, base, '../fora.test.ts', 'true').status, 2);
});

test('errosDeModulo: CJS sob node --test (prefixo # do TAP), ts-jest TS2307, vite-node e importador ESM entre aspas', () => {
  const saida = [
    "# Error: Cannot find module '../src/constants'",
    '# Require stack:',
    '# - /w/tests/z.test.cjs',
    "src/x/__tests__/y.test.ts:1:23 - error TS2307: Cannot find module '../constants' or its corresponding type declarations.",
    'Error: Failed to load url ../novo (resolved id: ../novo) in /w/src/a.test.ts. Does the file exist?',
    "Error: Cannot find module '/w/src/b.mjs' imported from '/w/tests/b.test.mjs'",
  ].join('\n');
  assert.deepEqual(errosDeModulo(saida).map(e => [e.formato, e.especificador, e.importador]), [
    ['node-cjs', '../src/constants', '/w/tests/z.test.cjs'],
    ['typescript', '../constants', 'src/x/__tests__/y.test.ts'],
    ['vite-node', '../novo', '/w/src/a.test.ts'],
    ['node-esm', '/w/src/b.mjs', '/w/tests/b.test.mjs'],
  ]);
});

test('resolverErro: arquivo em node_modules é pacote, mesmo relatado por caminho absoluto ou relativo', () => {
  const teste = 'apps/app/tests/x.test.mjs';
  const abs = resolverErro({ formato: 'node-esm', especificador: '/w/apps/app/node_modules/pkg/sub/x.js', importador: '/w/' + teste }, teste, ['/w']);
  assert.deepEqual([abs.tipo, abs.resolvido], ['externo', null]);
  const rel = resolverErro({ formato: 'jest', especificador: '../node_modules/pkg/x', importador: 'tests/x.test.mjs' }, teste, ['/w']);
  assert.deepEqual([rel.tipo, rel.resolvido], ['externo', null]);
});

test('candidatosDoModulo inclui as variantes de plataforma', () => {
  const c = candidatosDoModulo('src/constants');
  assert.ok(['src/constants.web.ts', 'src/constants.ios.tsx', 'src/constants/index.native.js'].every(p => c.includes(p)));
});

test('medir: candidato sob pai que é link para fora do workspace sai como fora, não ausente', (t) => {
  const { dir, base } = repo(t);
  const externo = realpathSync(mkdtempSync(join(tmpdir(), 'odin-fora-')));
  t.after(() => rmSync(externo, { recursive: true, force: true }));
  symlinkSync(externo, join(dir, 'src/shared'));
  const teste = 'src/feature/__tests__/y.test.ts';
  const p = rodar(dir, base, teste, `node -e "console.error(\\"Cannot find module '../../shared/novo' from '${teste}'\\"); process.exit(1)"`);
  assert.equal(p.status, 0, p.stderr);
  const c = JSON.parse(p.stdout).modulos[0].candidatos.find(x => x.path === 'src/shared/novo.ts');
  assert.equal(c.worktree, 'fora');
});

// 4.0.4: o harness pede `--compacto`, que o mecânico transcreve. A forma completa tinha uns 6 KB por
// teste e, com 28 testes, a saída estruturada do mecânico não passou no parse.
test('--compacto devolve só o que o controlador confere, com CRC de alvo, candidatos e conferência', (t) => {
  const { dir, base } = repo(t);
  const teste = 'src/feature/__tests__/y.test.ts';
  writeFileSync(join(dir, 'src/so-worktree.ts'), 'export {}\n');
  const erro = (esp, extra = '') => `node -e "console.error(\\"Cannot find module '${esp}' from '${teste}'\\"); process.exit(1)"${extra}`;
  for (const [esp, presentes] of [
    ['../novo', []],
    ['../../existe', [{ path: 'src/existe.ts', worktree: 'arquivo', base: 'arquivo' }]],
    ['../../so-worktree', [{ path: 'src/so-worktree.ts', worktree: 'arquivo', base: 'ausente' }]],
    ['./..', [{ path: 'src/feature', worktree: 'diretorio', base: 'diretorio' }]],
  ]) {
    const completo = JSON.parse(rodar(dir, base, teste, erro(esp)).stdout);
    const p = rodar(dir, '--compacto', base, teste, erro(esp));
    assert.equal(p.status, 0, p.stderr);
    assert.equal(p.stdout.trim().split('\n').length, 1, 'uma linha');
    const ev = JSON.parse(p.stdout);
    const { conferencia, ...resto } = ev;
    assert.equal(conferencia, crc32(JSON.stringify(ordenar(resto))), esp);
    assert.deepEqual(Object.keys(ev).sort(), ['alvo', 'conferencia', 'exitCode', 'modulos', 'modulosNaSaida']);
    assert.equal(ev.alvo, crc32(JSON.stringify([base, teste, erro(esp)])));
    assert.equal(ev.exitCode, 1);
    const [m] = ev.modulos;
    assert.deepEqual([m.especificador, m.tipo, m.resolvido, m.importadorConfere, m.importador], [esp, 'relativo', completo.modulos[0].resolvido, true, undefined]);
    assert.equal(m.candidatos, crc32(JSON.stringify(candidatosDoModulo(m.resolvido))), esp);
    assert.deepEqual(m.presentes, presentes, esp);
    // Ruído do runner e comando longo não entram: com o mesmo erro de módulo, o tamanho fica fixo.
    const ruidoso = `${erro(esp).replace('process.exit(1)', `console.error('${'x'.repeat(4000)}\\n'.repeat(20)); process.exit(1)`)} # ${'y'.repeat(2000)}`;
    const longo = JSON.parse(rodar(dir, '--compacto', base, teste, ruidoso).stdout);
    assert.equal(longo.exitCode, 1, esp);
    assert.equal(JSON.stringify(longo).length, p.stdout.trim().length, esp);
    assert.ok(p.stdout.length < 250 + 90 * presentes.length, `${esp}: ${p.stdout.length} bytes`);
  }
  const outro = JSON.parse(rodar(dir, '--compacto', base, teste, `node -e "console.error(\\"Cannot find module '../x' from 'src/outro.ts'\\"); process.exit(1)"`).stdout);
  assert.deepEqual([outro.modulos[0].importadorConfere, outro.modulos[0].importador], [false, 'src/outro.ts']);
  const externo = JSON.parse(rodar(dir, '--compacto', base, teste, erro('lodash')).stdout);
  assert.equal(externo.modulos[0].resolvido, undefined);
  assert.equal(externo.modulos[0].candidatos, crc32('[]'));
  assert.equal(rodar(dir, '--compacto', 'main', teste, 'true').status, 2);
});

// Revisão adversarial da 4.0.4: muitos erros de módulo, importador longo ou o mesmo import relatado por
// dois formatos não podem inflar a linha compacta.
test('--compacto tem teto: até 5 módulos com modulosNaSaida, importador cortado e import repetido uma vez', (t) => {
  const { dir, base } = repo(t);
  const teste = 'src/feature/__tests__/y.test.ts';
  mkdirSync(join(dir, 'bin'));
  const emitir = (linhas) => {
    writeFileSync(join(dir, 'bin/runner.mjs'), `process.stderr.write(${JSON.stringify(linhas.join('\n'))}); process.exit(1);\n`);
    const p = rodar(dir, '--compacto', base, teste, 'node bin/runner.mjs');
    assert.equal(p.status, 0, p.stderr);
    return { ev: JSON.parse(p.stdout), bytes: p.stdout.trim().length };
  };
  const quarenta = emitir(Array.from({ length: 40 }, (_, i) => `Cannot find module '../m${i}' from '${teste}'`));
  assert.equal(quarenta.ev.exitCode, 1);
  assert.equal(quarenta.ev.modulosNaSaida, 40);
  assert.deepEqual(quarenta.ev.modulos.map(m => m.especificador), ['../m0', '../m1', '../m2', '../m3', '../m4']);
  const { conferencia, ...resto } = quarenta.ev;
  assert.equal(conferencia, crc32(JSON.stringify(ordenar(resto))));
  const cinco = emitir(Array.from({ length: 5 }, (_, i) => `Cannot find module '../m${i}' from '${teste}'`));
  assert.equal(quarenta.bytes - cinco.bytes, 1, 'de 5 para 40 erros só muda o dígito a mais em modulosNaSaida');
  const longo = emitir([1, 2, 3].map(i => `Cannot find module '../x${i}' from 'src/${'o'.repeat(2000)}${i}.ts'`));
  assert.ok(longo.ev.modulos.every(m => m.importadorConfere === false && m.importador.length === 120));
  assert.ok(longo.bytes < 1000, `${longo.bytes} bytes`);
  const absoluto = join(dir, teste);
  const duplicado = emitir([`Cannot find module '../novo' from '${teste}'`, `Error: Cannot find module '../novo'\nRequire stack:\n- ${absoluto}`]);
  assert.equal(duplicado.ev.modulosNaSaida, 1, JSON.stringify(duplicado.ev));
  assert.equal(duplicado.ev.modulos.length, 1);
});

// 4.0.5: alias de import declarado em importAliases e conferido contra o mapa estático da fonte na base.
test('conferirAlias lê tsconfig com comentário e vírgula final, Jest e Babel em JSON, e recusa o resto com motivo', () => {
  const teste = 'apps/app/src/x/__tests__/y.test.ts';
  const alias = (source, extra = {}) => ({ prefix: '~/', target: 'apps/app/src', source, ...extra });
  const fontes = texto => () => texto;
  const tsconfig = '{\n  // comentário com "aspas" e "~/*": ["./outro/*"]\n  "compilerOptions": { /* bloco */ "baseUrl": ".", "paths": { "~/*": ["./src/*"], }, },\n}\n';
  assert.equal(conferirAlias(alias('apps/app/tsconfig.json'), teste, fontes(tsconfig)), null);
  assert.equal(conferirAlias(alias('apps/app/jsconfig.json'), teste, fontes('{"compilerOptions":{"paths":{"~/*":["src/*"]}}}')), null);
  assert.equal(conferirAlias(alias('tsconfig.json'), teste, fontes('{"compilerOptions":{"baseUrl":"apps/app","paths":{"~/*":["src/*"]}}}')), null);
  assert.match(conferirAlias(alias('apps/app/tsconfig.json'), teste, fontes('{"compilerOptions":{"paths":{"~/*":["./lib/*"]}}}')), /leva a apps\/app\/lib, não a apps\/app\/src/);
  assert.match(conferirAlias(alias('apps/app/tsconfig.json'), teste, fontes('{"compilerOptions":{"paths":{"~/*":["./src/*","./gen/*"]}}}')), /um destino só/);
  assert.match(conferirAlias(alias('apps/app/tsconfig.json'), teste, fontes('{"extends":"./base.json"}')), /extends não é seguido/);
  assert.match(conferirAlias(alias('apps/web/tsconfig.json', { target: 'apps/web/src' }), teste, fontes(tsconfig)), /fora de apps\/web/);
  assert.equal(conferirAlias(alias('apps/app/package.json'), teste, fontes('{"jest":{"moduleNameMapper":{"^~/(.*)$":"<rootDir>/src/$1"}}}')), null);
  assert.equal(conferirAlias(alias('apps/app/jest.config.json'), teste, fontes('{"moduleNameMapper":{"^~\\/(.*)$":"<rootDir>/src/$1"}}')), null);
  assert.match(conferirAlias(alias('apps/app/jest.config.json'), teste, fontes('{"rootDir":"..","moduleNameMapper":{"^~/(.*)$":"<rootDir>/src/$1"}}')), /rootDir/);
  assert.equal(conferirAlias(alias('apps/app/.babelrc'), teste, fontes('{"plugins":[["module-resolver",{"alias":{"~":"./src"}}]]}')), null);
  assert.match(conferirAlias(alias('apps/app/.babelrc'), teste, fontes('{"plugins":[["module-resolver",{"alias":{"@":"./src"}}]]}')), /não tem alias "~"/);
  assert.match(conferirAlias(alias('apps/app/babel.config.js'), teste, fontes('module.exports = {}')), /sem executar código/);
  assert.match(conferirAlias(alias('apps/app/tsconfig.json'), teste, fontes('{ não é json')), /não foi lido na base como JSON/);
});

test('resolverErro resolve o alias conferido como o relativo, recusa o não conferido com motivo e não deixa sair do destino', () => {
  const teste = 'apps/app/src/x/__tests__/y.test.ts';
  const raizes = ['/w'];
  const ok = { prefix: '~/', target: 'apps/app/src', source: 'apps/app/tsconfig.json', motivo: null };
  const erro = esp => ({ formato: 'jest', especificador: esp, importador: teste });
  assert.deepEqual([resolverErro(erro('~/x/novo'), teste, raizes, [ok]).tipo, resolverErro(erro('~/x/novo'), teste, raizes, [ok]).resolvido], ['alias', 'apps/app/src/x/novo']);
  const recusado = resolverErro(erro('~/x/novo'), teste, raizes, [{ ...ok, motivo: 'motivo medido' }]);
  assert.deepEqual([recusado.tipo, recusado.resolvido, recusado.aliasRecusado], ['externo', null, '~/: motivo medido']);
  assert.equal(resolverErro(erro('~/../../fora'), teste, raizes, [ok]).tipo, 'fora');
  assert.equal(resolverErro(erro('@/x'), teste, raizes, [ok]).tipo, 'externo');
  assert.equal(resolverErro(erro('@/x'), teste, raizes, [ok]).aliasRecusado, undefined);
  assert.equal(resolverErro({ formato: 'pacote', especificador: '~/x', importador: teste }, teste, raizes, [ok]).tipo, 'externo');
  assert.equal(resolverErro(erro('~/x'), teste, raizes).tipo, 'externo', 'sem declaração, o alias segue externo');
});

test('--compacto --aliases confere a fonte NA BASE, amarra a declaração no alvo e recusa argumento fora do formato', (t) => {
  const { dir, base: semConfig } = repo(t);
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  writeFileSync(join(dir, 'tsconfig.json'), '{ "compilerOptions": { "paths": { "~/*": ["./src/*"] } } }\n');
  git('add', '.'); git('commit', '-qm', 'tsconfig');
  const base = git('rev-parse', 'HEAD');
  const teste = 'src/feature/__tests__/y.test.ts';
  const aliases = [{ prefix: '~/', target: 'src', source: 'tsconfig.json' }];
  const erro = `node -e "console.error(\\"Cannot find module '~/feature/novo' from '${teste}'\\"); process.exit(1)"`;
  const p = rodar(dir, '--compacto', '--aliases', JSON.stringify(aliases), base, teste, erro);
  assert.equal(p.status, 0, p.stderr);
  const ev = JSON.parse(p.stdout);
  assert.equal(ev.alvo, crc32(JSON.stringify([base, teste, erro, ordenar(aliases)])));
  assert.deepEqual([ev.modulos[0].tipo, ev.modulos[0].resolvido, ev.modulos[0].presentes], ['alias', 'src/feature/novo', []]);
  assert.equal(ev.modulos[0].candidatos, crc32(JSON.stringify(candidatosDoModulo('src/feature/novo'))));
  // A fonte que só existe na worktree não vale: na base anterior o tsconfig não existia.
  const antes = JSON.parse(rodar(dir, '--compacto', '--aliases', JSON.stringify(aliases), semConfig, teste, erro).stdout);
  assert.equal(antes.modulos[0].tipo, 'externo');
  assert.match(antes.modulos[0].aliasRecusado, /^~\/: tsconfig\.json ausente na base/);
  writeFileSync(join(dir, 'tsconfig.json'), '{ "compilerOptions": { "paths": { "~/*": ["./lib/*"] } } }\n');
  assert.equal(JSON.parse(rodar(dir, '--compacto', '--aliases', JSON.stringify(aliases), base, teste, erro).stdout).modulos[0].tipo, 'alias', 'a worktree alterada não muda o que a base diz');
  for (const ruim of ['[]', '[{"prefix":"~","target":"src","source":"tsconfig.json"}]', '[{"prefix":"~/","target":"../src","source":"tsconfig.json"}]', '[{"prefix":"~/","target":"src","source":"tsconfig.json","x":1}]']) {
    assert.equal(rodar(dir, '--compacto', '--aliases', ruim, base, teste, erro).status, 2, ruim);
  }
  assert.equal(rodar(dir, '--compacto', base, teste, erro, 'sobra').status, 2, 'argumento a mais é recusado');
});

// Revisão adversarial da 4.0.5: com moduleNameMapper o Jest não diz "Cannot find module"; config
// JSONC malformada não pode travar o script.
const SAIDA_MAPPER = (mapeado, quadro = 'src/x/__tests__/y.test.ts') => [
  ' FAIL  src/x/__tests__/y.test.ts',
  '  ● Test suite failed to run',
  '',
  '    Configuration error:',
  '',
  '    Could not locate module ~/x/novo mapped as:',
  `    ${mapeado}.`,
  '',
  '    Please check your configuration for these entries:',
  '    {',
  '      "moduleNameMapper": {',
  '        "/^~\\/(.*)$/": "/w/apps/app/src/$1"',
  '      },',
  '      "resolver": undefined',
  '    }',
  '',
  "    > 1 | import { NOVO } from '~/x/novo';",
  '        | ^',
  '      at createNoMappedModuleFoundError (../../node_modules/.pnpm/jest-resolve@29.7.0/node_modules/jest-resolve/build/resolver.js:759:17)',
  ...(quadro ? [`      at Object.<anonymous> (${quadro}:1:1)`] : []),
  '',
  '  ● outra suíte',
  '      at Object.<anonymous> (src/outro.test.ts:9:9)',
].join('\n');
test('errosDeModulo e resolverErro: mensagem do moduleNameMapper do Jest confere o caminho mapeado com a declaração', () => {
  const teste = 'apps/app/src/x/__tests__/y.test.ts';
  const raizes = ['/w'];
  const ok = { prefix: '~/', target: 'apps/app/src', source: 'apps/app/tsconfig.json', motivo: null };
  const [erro] = errosDeModulo(SAIDA_MAPPER('/w/apps/app/src/x/novo'));
  assert.deepEqual(erro, { formato: 'jest-mapper', especificador: '~/x/novo', importador: 'src/x/__tests__/y.test.ts', mapeadoComo: '/w/apps/app/src/x/novo' });
  const r = resolverErro(erro, teste, raizes, [ok]);
  assert.deepEqual([r.tipo, r.resolvido, r.importadorConfere], ['alias', 'apps/app/src/x/novo', true]);
  const divergente = resolverErro(errosDeModulo(SAIDA_MAPPER('/w/apps/app/lib/x/novo'))[0], teste, raizes, [ok]);
  assert.deepEqual([divergente.tipo, divergente.resolvido], ['externo', null]);
  assert.match(divergente.aliasRecusado, /o Jest mapeou ~\/x\/novo para \/w\/apps\/app\/lib\/x\/novo, não para apps\/app\/src\/x\/novo/);
  const semDeclaracao = resolverErro(erro, teste, raizes, []);
  assert.deepEqual([semDeclaracao.tipo], ['externo']);
  assert.match(semDeclaracao.aliasRecusado, /mapeado pelo Jest .* sem alias declarado/);
  const relativoMapeado = resolverErro({ ...erro, especificador: '../novo' }, teste, raizes, [ok]);
  assert.deepEqual([relativoMapeado.tipo, relativoMapeado.resolvido], ['externo', null], 'relativo redirecionado pelo mapper não é medido como relativo');
  assert.equal(errosDeModulo(SAIDA_MAPPER('/w/apps/app/src/x/novo', null))[0].importador, '', 'sem quadro fora de node_modules, nem o quadro da suíte seguinte serve');
});
test('conferirAlias: comentário de bloco sem fim devolve motivo em vez de travar', () => {
  const inicio = Date.now();
  const motivo = conferirAlias({ prefix: '~/', target: 'src', source: 'tsconfig.json' }, 'src/a.test.ts', () => '{"compilerOptions":{"paths":{"~/*":["./src/*"]}}} /* sem fim');
  assert.equal(motivo, null, 'o comentário aberto vai até o fim e o JSON antes dele vale');
  assert.match(conferirAlias({ prefix: '~/', target: 'src', source: 'tsconfig.json' }, 'src/a.test.ts', () => '/* só comentário'), /não foi lido na base como JSON/);
  assert.ok(Date.now() - inicio < 2000);
});
test('--compacto --aliases com a mensagem real do moduleNameMapper do Jest e tsconfig na base', (t) => {
  const { dir } = repo(t);
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  writeFileSync(join(dir, 'tsconfig.json'), '{\n  // paths do app\n  "compilerOptions": { "paths": { "~/*": ["./src/*"], }, },\n}\n');
  git('add', '.'); git('commit', '-qm', 'tsconfig');
  const base = git('rev-parse', 'HEAD');
  const teste = 'src/feature/__tests__/y.test.ts';
  writeFileSync(join(dir, 'saida.txt'), SAIDA_MAPPER(`${dir}/src/x/novo`, teste).replace('src/x/__tests__/y.test.ts', teste));
  const comando = 'cat saida.txt >&2; exit 1';
  const aliases = [{ prefix: '~/', target: 'src', source: 'tsconfig.json' }];
  const ev = JSON.parse(rodar(dir, '--compacto', '--aliases', JSON.stringify(aliases), base, teste, comando).stdout);
  assert.deepEqual([ev.modulos[0].tipo, ev.modulos[0].resolvido, ev.modulos[0].importadorConfere], ['alias', 'src/x/novo', true]);
  assert.equal(rodar(dir, '--compacto', '--aliases', '[{"prefix":"~/","target":".","source":"tsconfig.json"}]', base, teste, comando).status, 2, 'target "." é recusado como no contrato');
});

// 4.0.6: ensaio do portão. --conferir-aliases confere cada alias declarado na fonte da base, sem rodar
// teste, com a mesma conferência de fonte que vale no portão.
test('--conferir-aliases confere cada alias na fonte da base, na ordem da declaração, com conferência amarrada ao pedido', (t) => {
  const { dir, base: semConfig } = repo(t);
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  mkdirSync(join(dir, 'apps/app'), { recursive: true });
  writeFileSync(join(dir, 'apps/app/tsconfig.json'), '{ "compilerOptions": { "paths": { "~/*": ["./src/*"], "@/*": ["./lib/*"] } } }\n');
  git('add', '.'); git('commit', '-qm', 'tsconfig');
  const base = git('rev-parse', 'HEAD');
  const aliases = [{ prefix: '~/', target: 'apps/app/src', source: 'apps/app/tsconfig.json' }, { prefix: '@/', target: 'apps/app/src', source: 'apps/app/tsconfig.json' }];
  const p = rodar(dir, '--conferir-aliases', JSON.stringify(aliases), base);
  assert.equal(p.status, 0, p.stderr);
  const ev = JSON.parse(p.stdout);
  assert.deepEqual(ev.aliases, [{ prefix: '~/', motivo: '' }, { prefix: '@/', motivo: 'compilerOptions.paths["@/*"] leva a apps/app/lib, não a apps/app/src' }]);
  assert.equal(ev.conferencia, crc32(JSON.stringify(ordenar({ base, declarados: aliases, aliases: ev.aliases }))));
  // O ensaio não conhece o teste: o escopo do diretório da fonte fica para o portão.
  assert.equal(conferirFonteDoAlias(aliases[0], () => '{ "compilerOptions": { "paths": { "~/*": ["./src/*"] } } }'), null);
  assert.match(conferirAlias(aliases[0], 'src/x.test.ts', () => ''), /fora de apps\/app/);
  const antes = JSON.parse(rodar(dir, '--conferir-aliases', JSON.stringify(aliases), semConfig).stdout);
  assert.match(antes.aliases[0].motivo, /^apps\/app\/tsconfig\.json ausente na base/);
  for (const ruim of [['--conferir-aliases', '[]', base], ['--conferir-aliases', JSON.stringify(aliases)], ['--conferir-aliases', JSON.stringify(aliases), base, 'sobra'], ['--compacto', '--conferir-aliases', JSON.stringify(aliases), base]]) {
    const r = rodar(dir, ...ruim);
    assert.equal(r.status, 2, ruim.join(' '));
    assert.equal(r.stdout, '', ruim.join(' '));
  }
});

test('235: a fonte recusa destinos absolutos antes de combiná-los com o diretório do pacote', () => {
  const alias = { prefix: '~/', target: 'app/src', source: 'app/tsconfig.json' };
  for (const destino of ['/src/*', 'D:/src/*', '\\\\servidor\\src\\*']) {
    const ler = () => JSON.stringify({ compilerOptions: { paths: { '~/*': [destino] } } });
    assert.match(conferirFonteDoAlias(alias, ler), /absoluto|relativo/, destino);
  }
  assert.match(conferirFonteDoAlias({ ...alias, source: 'app/jsconfig.json' },
    () => JSON.stringify({ compilerOptions: { baseUrl: 'D:/', paths: { '~/*': ['src/*'] } } })), /baseUrl absoluto/);
});

test('235: o import concreto segue a chave exata ou o curinga de maior prefixo, inclusive com sufixo', t => {
  const { dir } = repo(t);
  const paths = {
    '*': ['geral/*'], '~/*': ['./src/*'], '~/item': ['lib/item'], '~/feature/*': ['lib/*'],
    '~/feature/ok/*': ['./src/feature/ok/*'], '~/unico': ['src/unico'], '~/tema/*.css': ['estilos/*'],
    '~/duplo/*': ['src/duplo/*', 'extra/*'], '~/igual/*': ['src/igual/*'], '~/igual/especial': ['fora/especial'],
  };
  writeFileSync(join(dir, 'jsconfig.json'), JSON.stringify({ compilerOptions: { paths } }));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  git('add', 'jsconfig.json'); git('commit', '-qm', 'mapa');
  const base = git('rev-parse', 'HEAD');
  writeFileSync(join(dir, 'jsconfig.json'), JSON.stringify({ compilerOptions: { paths: { '~/*': ['./src/*'] } } }));
  const aliases = JSON.stringify([{ prefix: '~/', target: 'src', source: 'jsconfig.json' }]);
  const teste = 'src/exemplo.test.ts';
  const saida = ['item', 'feature/a', 'feature/ok/x', 'unico', 'tema/a.css', 'tema/a.ts', 'duplo/x', 'igual/especial', 'livre']
    .map(nome => "Cannot find module '~/" + nome + "' from '" + teste + "'").join('\n');
  writeFileSync(join(dir, 'runner.cjs'), 'console.error(' + JSON.stringify(saida) + ');process.exitCode=1');
  const p = rodar(dir, '--aliases', aliases, base, teste, 'node runner.cjs');
  assert.equal(p.status, 0, p.stderr);
  const { modulos } = JSON.parse(p.stdout);
  assert.deepEqual(modulos.map(m => m.resolvido), [null, null, 'src/feature/ok/x', 'src/unico', null, 'src/tema/a.ts', null, null, 'src/livre']);
  for (const i of [0, 1, 4, 6, 7]) {
    assert.equal(modulos[i].tipo, 'externo');
    assert.match(modulos[i].aliasRecusado, /paths/);
  }
});

test('235: CLI de aliases por diretório simbólico produz JSON no ensaio e na medição', t => {
  const { dir, base } = repo(t);
  const link = join(dir, 'atalho');
  symlinkSync(resolve(SCRIPT, '..'), link, process.platform === 'win32' ? 'junction' : 'dir');
  const aliases = JSON.stringify([{ prefix: '~/', target: 'src', source: 'tsconfig.json' }]);
  const executar = (...args) => execFileSync(process.execPath, [join(link, 'modulo-ausente.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  for (const args of [['--conferir-aliases', aliases, base], ['--compacto', '--aliases', aliases, base, 'src/existe.ts', 'node -v']]) {
    const saida = executar(...args);
    assert.ok(saida.trim(), 'a CLI terminou sem JSON');
    assert.deepEqual(JSON.parse(saida), JSON.parse(rodar(dir, ...args).stdout));
  }
});

test('235: um destino com curinga sem captura não comprova o módulo e Babel recusa a raiz absoluta', () => {
  const alias = { prefix: '~/', target: 'src', source: 'tsconfig.json' };
  const paths = { '~/*': ['src/*'], '~/literal': ['src/literal*'] };
  assert.match(conferirFonteDoAlias(alias, () => JSON.stringify({ compilerOptions: { paths } }), '~/literal'), /paths/);
  const babel = { plugins: [['module-resolver', { alias: { '~': '/src' } }]] };
  assert.match(conferirFonteDoAlias({ ...alias, source: '.babelrc' }, () => JSON.stringify(babel)), /relativo/);
});
