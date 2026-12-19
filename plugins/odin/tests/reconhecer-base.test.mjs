// reconhecer-base.mjs (odin 4.0.8, P4 e P6 de odin-codigo-existente): mede a base pelo git, sem executar
// código do projeto, e imprime a seção Base existente da SPEC e o perfil da base do workspace. Os casos
// montam repositórios git descartáveis e conferem a saída, o carimbo e a leitura pelo spec-ids.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { errosDaBaseExistente, lerPerfil, perfilCompleto, secaoDaSpec } from '../skills/dev-loop/scripts/reconhecer-base.mjs';
import { contract, specification } from './support/quality-fixtures.mjs';
import { validateQualityContract } from '../skills/dev-loop/scripts/quality-contract.mjs';

const SCRIPTS = resolve(import.meta.dirname, '../skills/dev-loop/scripts');
const SCRIPT = join(SCRIPTS, 'reconhecer-base.mjs');

function repo(t, arquivos) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'odin-base-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  git('config', 'user.email', 'odin@example.invalid');
  git('config', 'user.name', 'odin');
  const commit = mais => {
    for (const [p, c] of Object.entries(mais)) {
      mkdirSync(join(dir, dirname(p)), { recursive: true });
      writeFileSync(join(dir, p), typeof c === 'string' ? c : JSON.stringify(c, null, 2) + '\n');
    }
    git('add', '-A');
    git('commit', '-qm', 'base');
    return git('rev-parse', 'HEAD');
  };
  return { dir, base: commit(arquivos), commit };
}
// Rodar no repositório do caso: o script lê a base pelo git do diretório atual.
function emRepo(dir, fn) {
  const antes = process.cwd();
  process.chdir(dir);
  try { return fn(); } finally { process.chdir(antes); }
}
const rodar = (dir, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: 'utf8' });
const linhas = n => Array.from({ length: n }, (_, i) => `export const v${i} = ${i};`).join('\n') + '\n';

const MONOREPO = {
  'package.json': { name: 'raiz', private: true, packageManager: 'pnpm@9.1.0' },
  'pnpm-lock.yaml': 'lockfileVersion: 9.0\n',
  'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - packages/*\n",
  'apps/app/package.json': { name: 'app', devDependencies: { jest: '^29.0.0' }, jest: { preset: 'jest-expo', setupFilesAfterEnv: ['./jest.setup.ts'], moduleNameMapper: { '^~/(.*)$': '<rootDir>/src/$1' } } },
  'apps/app/tsconfig.json': '{\n  // comentário\n  "compilerOptions": { "baseUrl": ".", "paths": { "~/*": ["./src/*"], "*": ["x/*"] } },\n}\n',
  'apps/app/src/modal/Modal.tsx': linhas(450),
  'apps/app/src/modal/__tests__/Modal.test.tsx': "import { Modal } from '~/modal/Modal';\ntest('abre', () => {});\n",
  'apps/app/src/lado.test.ts': "import { v1 } from './modal/Modal';\nimport x from 'outro/Modal';\n",
  'apps/app/src/semrelacao.test.ts': "import { y } from '../../lib/Modal';\n",
  'apps/app/src/util.ts': linhas(10),
  'packages/ui/package.json': { name: 'ui', devDependencies: { vitest: '^1.0.0' } },
  'packages/ui/vitest.config.ts': 'export default {};\n',
};

test('monorepo pnpm: pacote dono, comando -C, alias conferido, limite de linhas e testes que importam o alvo', t => {
  const { dir, base } = repo(t, MONOREPO);
  const secao = emRepo(dir, () => secaoDaSpec(base, ['apps/app/src/modal/Modal.tsx', 'apps/app/src/modal/novo.ts', 'apps/app/src/util.ts', 'apps/app/src/modal/', 'docs/notas.md']));
  assert.match(secao, /^## Base existente\n/);
  assert.match(secao, /- Gerenciador: pnpm \(`packageManager` pnpm@9\.1\.0; `pnpm-lock\.yaml`\)/);
  assert.match(secao, /- Workspaces: `apps\/\*`, `packages\/\*` \(`pnpm-workspace\.yaml`\)/);
  assert.match(secao, /\| `apps\/app` \| jest \(`apps\/app\/package\.json`\) \| `pnpm -C apps\/app exec jest <teste relativo a apps\/app>` \| `apps\/app\/package\.json \(jest\)`: preset jest-expo; setupFilesAfterEnv \.\/jest\.setup\.ts \|/);
  // O mesmo alias em duas fontes (tsconfig e moduleNameMapper) sai uma vez; o curinga "*" não é prefixo.
  assert.match(secao, /\| `~\/` → `apps\/app\/src` \(`apps\/app\/tsconfig\.json`\) \|/);
  assert.doesNotMatch(secao, /`\*`/);
  assert.match(secao, /2 ao lado do código, 1 em `__tests__\/`; 1 importa por `~\/`, 1 por `\.\.\/`/);
  assert.match(secao, /importAliases para o contrato de qualidade: `\[\{"prefix":"~\/","target":"apps\/app\/src","source":"apps\/app\/tsconfig\.json"\}\]`/);
  assert.match(secao, /\| `apps\/app\/src\/modal\/Modal\.tsx` \| sim \| 450 \| `apps\/app` \| já acima: crescer mais de 40 exige decisão \|/);
  assert.match(secao, /\| `apps\/app\/src\/modal\/novo\.ts` \| não \| — \| `apps\/app` \| novo: passar de 400 exige decisão \|/);
  assert.match(secao, /\| `apps\/app\/src\/util\.ts` \| sim \| 10 \| `apps\/app` \| abaixo \|/);
  assert.match(secao, /\| `apps\/app\/src\/modal\/` \| diretório, 2 arquivos \| — \| `apps\/app` \| — \|/);
  assert.match(secao, /\| `docs\/notas\.md` \| não \| — \| `\.` \| fora da medição \(Markdown\) \|/);
  // Por alias e por caminho relativo; o import por nome de pacote e o Modal de outro diretório não contam.
  assert.match(secao, /- `apps\/app\/src\/modal\/Modal\.tsx`: `apps\/app\/src\/lado\.test\.ts`, `apps\/app\/src\/modal\/__tests__\/Modal\.test\.tsx`\n/);
  assert.match(secao, /- `apps\/app\/src\/modal\/novo\.ts`: arquivo novo/);
  assert.match(secao, /- `apps\/app\/src\/util\.ts`: nenhum por caminho relativo ou alias conferido/);
  assert.doesNotMatch(secao, /packages\/ui/, 'pacote sem alvo fica fora');
  assert.match(secao, new RegExp(`\\n\\nMedido por reconhecer-base\\.mjs na base ${base}; conferência [0-9a-f]{8}\\.$`));
  assert.deepEqual(errosDaBaseExistente(`# SPEC\n\n${secao}\n\n## Critérios de aceite\n`), []);
});

test('vitest fora da raiz, runner só no pacote fora do pnpm, node --test e pytest', t => {
  const pnpm = repo(t, MONOREPO);
  const ui = emRepo(pnpm.dir, () => secaoDaSpec(pnpm.base, ['packages/ui/src/botao.ts']));
  assert.match(ui, /`pnpm -C packages\/ui exec vitest run <teste relativo a packages\/ui>` \| `packages\/ui\/vitest\.config\.ts` \(código, não lido\) \|/);
  const npm = repo(t, {
    'package.json': { name: 'raiz', workspaces: ['pkgs/*'] }, 'package-lock.json': '{}',
    'pkgs/a/package.json': { devDependencies: { jest: '1' } }, 'pkgs/a/x.js': 'module.exports = 1;\n',
  });
  const a = emRepo(npm.dir, () => secaoDaSpec(npm.base, ['pkgs/a/x.js']));
  assert.match(a, /- Gerenciador: npm \(`package-lock\.json`\)/);
  assert.match(a, /- Workspaces: `pkgs\/\*` \(`package\.json`\)/);
  assert.match(a, /\| jest \(`pkgs\/a\/package\.json`\) \| sem forma aceita pelo portão: runner só no pacote fora do pnpm \|/);
  const node = repo(t, {
    'package.json': { name: 'x', type: 'module', scripts: { test: 'node --test tests/' } }, 'package-lock.json': '{}',
    'src/soma.mjs': 'export const soma = (a, b) => a + b;\n', 'tests/soma.test.mjs': "import { soma } from '../src/soma.mjs';\n",
  });
  const n = emRepo(node.dir, () => secaoDaSpec(node.base, ['src/soma.mjs']));
  assert.match(n, /\| `\.` \| node --test \(`package\.json \(scripts\.test\)`\) \| `node --test <teste>` \| — \| — \| 1 em `test\/` ou `tests\/`; 1 por `\.\.\/` \|/);
  assert.match(n, /- `src\/soma\.mjs`: `tests\/soma\.test\.mjs`/);
  const raizJest = repo(t, { 'package.json': { devDependencies: { jest: '1' } }, 'yarn.lock': '', 'lib/a.js': '' });
  assert.match(emRepo(raizJest.dir, () => secaoDaSpec(raizJest.base, ['lib/a.js'])), /`yarn exec -- jest <teste>`/);
  const py = repo(t, { 'pyproject.toml': '[tool.pytest.ini_options]\n', 'uv.lock': '', 'app/m.py': 'x = 1\n', 'tests/test_m.py': 'import app.m\n' });
  const p = emRepo(py.dir, () => secaoDaSpec(py.base, ['app/m.py']));
  assert.match(p, /\| `\.` \| pytest \(`pyproject\.toml`\) \| `uv run pytest <teste>` \|/);
  assert.match(p, /- `app\/m\.py`: não medido \(import Python não é resolvido\)/);
  const solto = repo(t, { 'a.txt': 'x\n' });
  assert.match(emRepo(solto.dir, () => secaoDaSpec(solto.base, ['a.txt'])), /Nenhum arquivo-alvo dentro de um pacote/);
});

test('carimbo: texto editado, linha removida ou seção duplicada reprovam; SPEC sem a seção segue válida', t => {
  const { dir, base } = repo(t, MONOREPO);
  const secao = emRepo(dir, () => secaoDaSpec(base, ['apps/app/src/util.ts']));
  const spec = s => `# SPEC: x\n\n## Objetivo\nY.\n\n${s}\n\n## Critérios de aceite\n| # | Critério | Teste |\n|---|---|---|\n| A1 | x | \`t.test.js\` |\n`;
  assert.deepEqual(errosDaBaseExistente(spec(secao)), []);
  assert.deepEqual(errosDaBaseExistente(spec(secao.replace(/\n/g, '\r\n') + '  ')), [], 'CRLF e espaço final não mudam a medição');
  assert.match(errosDaBaseExistente(spec(secao.replace('| 10 |', '| 9 |'))).join(), /Base existente: o texto diverge da medição/);
  assert.match(errosDaBaseExistente(spec(secao.split('\n').slice(0, -1).join('\n'))).join(), /sem a linha de medição/);
  assert.match(errosDaBaseExistente(spec(secao + '\n\n' + secao)).join(), /seção duplicada/);
  assert.deepEqual(errosDaBaseExistente(spec('')), []);
  // Um heading de nível 3 com o mesmo título é subseção de outra seção, não a Base existente.
  assert.deepEqual(errosDaBaseExistente(spec('### Base existente\ntexto livre')), []);
  // Pelo spec-ids.mjs, como o preflight do harness lê a SPEC.
  const arquivo = join(dir, 'spec.md');
  const ids = conteudo => { writeFileSync(arquivo, conteudo); return JSON.parse(spawnSync(process.execPath, [join(SCRIPTS, 'spec-ids.mjs'), arquivo], { encoding: 'utf8' }).stdout); };
  assert.deepEqual(ids(spec(secao)).erros, []);
  assert.deepEqual(ids(spec(secao.replace('| 10 |', '| 9 |'))).erros.filter(e => e.startsWith('Base existente')).length, 1);
});

test('perfil salvo: confere, diverge no runner com ressalva no comando validado, e perfil editado é ignorado', t => {
  const r = repo(t, MONOREPO);
  const perfil = emRepo(r.dir, () => perfilCompleto(r.base, ['apps/app/src/util.ts'], null)).texto;
  assert.match(perfil, /^# Perfil da base \(odin\)\n/);
  assert.match(perfil, /\n## Medido\n\n### Repositório\n\n- Gerenciador: pnpm/);
  assert.match(perfil, /\n## Comandos validados\n\n\| Pacote \| Comando \| Teste existente \| Resultado \| Base \| Data \|\n\| --- \| --- \| --- \| --- \| --- \| --- \|\n\n## Notas\n$/);
  const comValidado = perfil.replace('| Data |\n| --- | --- | --- | --- | --- | --- |\n', '| Data |\n| --- | --- | --- | --- | --- | --- |\n| `apps/app` | `pnpm -C apps/app exec jest src/lado.test.ts` | `apps/app/src/lado.test.ts` | verde | abc1234 | 2026-12-04 |\n')
    .replace('## Notas', '## Notas\n\nO jest-expo exige mock de expo-router.');
  const igual = emRepo(r.dir, () => secaoDaSpec(r.base, ['apps/app/src/util.ts'], { perfil: lerPerfil(comValidado), arquivoPerfil: 'docs/odin/perfil-base.md' }));
  assert.match(igual, /### Perfil salvo\n\nPerfil `docs\/odin\/perfil-base\.md`, medido na base [0-9a-f]{12}\.\n\n- `apps\/app`: confere\.\n- Comando validado em `apps\/app`: `pnpm -C apps\/app exec jest src\/lado\.test\.ts` com `apps\/app\/src\/lado\.test\.ts`, verde na base abc1234 em 2026-12-04\.\n/);
  assert.doesNotMatch(igual, /Reconfira/);
  assert.deepEqual(errosDaBaseExistente(igual), []);
  // Teste novo só muda a contagem: informa, sem invalidar o comando.
  const maisTeste = r.commit({ 'apps/app/src/outro.test.ts': "import '~/util';\n" });
  const contagem = emRepo(r.dir, () => secaoDaSpec(maisTeste, ['apps/app/src/util.ts'], { perfil: lerPerfil(comValidado), arquivoPerfil: 'p.md' }));
  assert.match(contagem, /- `apps\/app`: diverge em Testes\./);
  assert.doesNotMatch(contagem, /Reconfira/);
  // O runner muda: o comando validado precisa de nova conferência.
  const vitest = r.commit({ 'apps/app/package.json': { name: 'app', devDependencies: { vitest: '1' } } });
  const mudou = emRepo(r.dir, () => secaoDaSpec(vitest, ['apps/app/src/util.ts', 'packages/ui/a.ts'], { perfil: lerPerfil(comValidado), arquivoPerfil: 'p.md' }));
  assert.match(mudou, /- `apps\/app`: diverge em Runner, Comando derivado, Config do runner, Testes\./);
  assert.match(mudou, /- `packages\/ui`: fora do perfil\./);
  assert.match(mudou, /verde na base abc1234 em 2026-12-04\. Reconfira: o pacote mudou desde o perfil\./);
  const editado = lerPerfil(comValidado.replace('pnpm (', 'npm ('));
  assert.match(editado.motivo, /^seção Medido: o texto diverge da medição/);
  assert.match(emRepo(r.dir, () => secaoDaSpec(r.base, ['apps/app/src/util.ts'], { perfil: editado, arquivoPerfil: 'p.md' })), /Perfil `p\.md` ignorado: seção Medido: o texto diverge/);
  // Salvar de novo sem mudança: o comando validado fica, e as seções do dono também.
  const extra = comValidado + '\n## Decisões do dono\n\nUsar jest-expo.\n\n---\n\nfim\n';
  const mantido = emRepo(r.dir, () => perfilCompleto(maisTeste, ['apps/app/src/util.ts'], lerPerfil(extra)));
  assert.deepEqual(mantido.removidos, []);
  assert.match(mantido.texto, /\| `apps\/app` \| `pnpm -C apps\/app exec jest src\/lado\.test\.ts` \|/);
  assert.match(mantido.texto, /## Decisões do dono\n\nUsar jest-expo\.\n\n---\n\nfim\n/);
  // Salvar depois que o runner mudou: o comando validado do pacote sai, e a entrega seguinte não lê
  // "confere" ao lado do comando antigo. Pacote novo e o que o dono edita ficam.
  const novo = emRepo(r.dir, () => perfilCompleto(vitest, ['packages/ui/a.ts'], lerPerfil(comValidado)));
  assert.deepEqual(novo.removidos, ['apps/app']);
  assert.match(novo.texto, /\| `apps\/app` \| vitest/);
  assert.match(novo.texto, /\| `packages\/ui` \| vitest/);
  assert.doesNotMatch(novo.texto, /exec jest src\/lado/);
  assert.match(novo.texto, /O jest-expo exige mock de expo-router\./);
  assert.equal(lerPerfil(novo.texto).motivo, undefined);
  const depois = emRepo(r.dir, () => secaoDaSpec(vitest, ['apps/app/src/util.ts'], { perfil: lerPerfil(novo.texto), arquivoPerfil: 'p.md' }));
  assert.match(depois, /- `apps\/app`: confere\./);
  assert.doesNotMatch(depois, /Comando validado/);
  // Perfil anterior sem a parte medida íntegra: nada se compara, os comandos validados saem.
  assert.deepEqual(emRepo(r.dir, () => perfilCompleto(r.base, ['apps/app/src/util.ts'], editado)).removidos, ['apps/app']);
});

test('CLI: seção, perfil ausente, salvar perfil e erros de uso saem 2', t => {
  const { dir, base } = repo(t, MONOREPO);
  const ok = rodar(dir, base, 'apps/app/src/util.ts');
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^## Base existente\n[\s\S]*conferência [0-9a-f]{8}\.\n$/);
  const ausente = rodar(dir, '--perfil', 'docs/odin/perfil-base.md', base, 'apps/app/src/util.ts');
  assert.equal(ausente.status, 0, ausente.stderr);
  assert.match(ausente.stdout, /Perfil `docs\/odin\/perfil-base\.md` ignorado: arquivo ausente\./);
  const salvo = rodar(dir, '--salvar-perfil', 'docs/odin/perfil-base.md', base, 'apps/app/src/util.ts');
  assert.equal(salvo.status, 0, salvo.stderr);
  assert.equal(salvo.stderr, '');
  mkdirSync(join(dir, 'docs/odin'), { recursive: true });
  writeFileSync(join(dir, 'docs/odin/perfil-base.md'), salvo.stdout);
  assert.match(rodar(dir, '--perfil', 'docs/odin/perfil-base.md', base, 'apps/app/src/util.ts').stdout, /- `apps\/app`: confere\./);
  for (const args of [[], [base], ['--perfil'], ['--salvar-perfil', 'p.md', base], [base, '../fora.ts'], [base, '..'], [base, '/abs.ts'], [base, 'src/*.ts'], [base, 'a/../b.ts'], [base, 'a\\b.ts'], ['nao-existe', 'a.ts'], ['--output=x', 'a.ts']]) {
    const r = rodar(dir, ...args);
    assert.equal(r.status, 2, `${JSON.stringify(args)}: ${r.stdout}`);
    assert.equal(r.stdout, '');
    assert.ok(r.stderr.trim());
  }
});

test('revisão: barril index, sufixo de plataforma, mock, apóstrofo na linha e testes em test/', t => {
  const { dir, base } = repo(t, {
    'package.json': { name: 'x', devDependencies: { mocha: '1' } }, 'package-lock.json': '{}',
    'src/utils/index.ts': 'export const u = 1;\n',
    'src/comp/Botao.web.tsx': 'export const B = 1;\n',
    'src/a.test.ts': "import { u } from './utils';\nimport { B } from './comp/Botao';\n",
    'src/utils/b.test.ts': "test(\"doesn't break\", () => require('.'));\n",
    'src/utils/c.test.ts': "import x from './index.js';\n",
    'src/d.test.ts': "jest.mock('./utils/index');\n",
    'src/e.test.ts': "const t = 'utils'; import y from 'utils';\n",
    'test/f.js': "const { u } = require('../src/utils');\n",
    'test/support/g.js': "module.exports = 'nada';\n",
  });
  const secao = emRepo(dir, () => secaoDaSpec(base, ['src/utils/index.ts', 'src/comp/Botao.web.tsx']));
  assert.match(secao, /- `src\/utils\/index\.ts`: `src\/a\.test\.ts`, `src\/d\.test\.ts`, `src\/utils\/b\.test\.ts`, `src\/utils\/c\.test\.ts`, `test\/f\.js`\n/);
  assert.match(secao, /- `src\/comp\/Botao\.web\.tsx`: `src\/a\.test\.ts`\n/);
  assert.match(secao, /\| mocha \(`package\.json`\) \| `npx --no-install mocha <teste>` \| — \| — \| 5 ao lado do código, 2 em `test\/` ou `tests\/`; 1 por `\.\.\/` \|/);
  // Saída do git colorida pela configuração do usuário não esconde nada.
  execFileSync('git', ['config', 'color.ui', 'always'], { cwd: dir });
  assert.equal(emRepo(dir, () => secaoDaSpec(base, ['src/utils/index.ts', 'src/comp/Botao.web.tsx'])), secao);
});

test('revisão: alvo com ./ e colchetes, tsconfig com vírgula e comentário, workspace compacto e comandos', t => {
  const { dir, base } = repo(t, {
    'package.json': { name: 'r', packageManager: 'pnpm@9.0.0', devDependencies: { jest: '1' } }, 'pnpm-lock.yaml': '', 'package-lock.json': '{}',
    'pnpm-workspace.yaml': 'packages: # pacotes\n- apps/*\n\n# fim\n',
    'apps/web/package.json': { name: 'web', jest: { preset: 'jest-expo' } },
    'apps/web/tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] }, // aliases\n } }\n',
    'apps/web/app/[id]/page.tsx': 'export default 1;\n',
    'apps/mob/package.json': { name: 'mob', devDependencies: { jest: '1' } },
    'apps/mob/x.ts': '',
  });
  const secao = emRepo(dir, () => secaoDaSpec(base, ['./apps/web/app/[id]/page.tsx', 'apps/mob/x.ts']));
  assert.match(secao, /\| `apps\/web\/app\/\[id\]\/page\.tsx` \| sim \| 1 \| `apps\/web` \|/);
  assert.match(secao, /- Workspaces: `apps\/\*` \(`pnpm-workspace\.yaml`\)/);
  assert.match(secao, /- Gerenciador: ambíguo/);
  assert.match(secao, /`@\/` → `apps\/web\/src` \(`apps\/web\/tsconfig\.json`\)/);
  // Runner da raiz com config no pacote: o comando avisa; runner do pacote com gerenciador ambíguo, o motivo certo.
  assert.match(secao, /`npx --no-install jest <teste>` \(runner da raiz: confira no Step 4a se a config do pacote vale\) \| `apps\/web\/package\.json \(jest\)`: preset jest-expo \|/);
  assert.match(secao, /\| `apps\/mob` \| jest \(`apps\/mob\/package\.json`\) \| gerenciador ambíguo: confira no Step 4a qual vale \|/);
  const node = repo(t, { 'package.json': { scripts: { test: 'node --import tsx --test-reporter=spec --test tests/' } }, 'a.ts': '' });
  assert.match(emRepo(node.dir, () => secaoDaSpec(node.base, ['a.ts'])), /`node --import tsx --test <teste>`/);
  const reporter = repo(t, { 'package.json': { scripts: { test: 'node --test-reporter=spec x.js' } }, 'a.ts': '' });
  assert.match(emRepo(reporter.dir, () => secaoDaSpec(reporter.base, ['a.ts'])), /\| `\.` \| nenhum declarado \|/);
});

test('revisão: fim da seção em --- e setext, cercas desencontradas e tabela realinhada', t => {
  const { dir, base } = repo(t, MONOREPO);
  const secao = emRepo(dir, () => secaoDaSpec(base, ['apps/app/src/util.ts']));
  const criterios = '## Critérios de aceite\n| # | Critério | Teste |\n|---|---|---|\n| A1 | x | `t.test.js` |\n';
  assert.deepEqual(errosDaBaseExistente(`# SPEC\n\n${secao}\n\n---\n\n${criterios}`), []);
  assert.deepEqual(errosDaBaseExistente(`# SPEC\n\n${secao}\n\nCritérios\n---------\n\ntexto\n`), []);
  // Cerca que "fecha" com outro caractere ou tamanho menor não fecha: a seção editada depois dela
  // continua conferida.
  const editada = secao.replace('| 10 |', '| 9 |');
  for (const cerca of ['```sh\n~~~\n```', '````md\n```js\n````']) {
    assert.match(errosDaBaseExistente(`# SPEC\n\n${cerca}\n\n${editada}\n`).join(), /diverge da medição/, cerca);
  }
  // Um formatador que realinha as tabelas e normaliza Unicode não invalida a medição.
  const realinhada = secao.split('\n').map(l => l.startsWith('|') ? l.replace(/ \| /g, '   |   ').replace(/\| --- /g, '|:-----') : l).join('\n').normalize('NFD');
  assert.notEqual(realinhada, secao);
  assert.deepEqual(errosDaBaseExistente(realinhada), []);
});

test('origem aprovada e medição da SPEC precisam apontar para o mesmo commit, mesmo com HEAD adiante', t => {
  const { dir, base, commit } = repo(t, { 'src/a.js': linhas(2) });
  const atual = commit({ 'src/a.js': linhas(401) });
  const branch = execFileSync('git', ['branch', '--show-current'], { cwd: dir, encoding: 'utf8' }).trim();
  const conferir = (medida, aprovada) => {
    const secao = medida ? emRepo(dir, () => secaoDaSpec(medida, ['src/a.js'])) : '';
    writeFileSync(join(dir, 'spec.md'), specification(contract()) + '\n' + secao);
    const args = aprovada ? ['--origem-loop', JSON.stringify({ step5: aprovada }), branch] : [];
    const r = spawnSync(process.execPath, [join(SCRIPTS, 'spec-ids.mjs'), 'spec.md', '--quality', ...args], { cwd: dir, encoding: 'utf8' });
    return JSON.parse(r.stdout);
  };
  assert.deepEqual(conferir(base, base).erros, []);
  assert.deepEqual(conferir(null, atual).erros, []);
  assert.deepEqual(conferir(base).erros, []);
  for (const [medida, aprovada] of [[base, atual], [atual, base]]) {
    const r = conferir(medida, aprovada);
    assert.equal(r.ok, false);
    assert.ok(r.erros.some(e => e.includes(medida) && e.includes(aprovada) && e.includes('reconhecer-base.mjs')));
  }
});

test('monorepo com prefixo repetido conserva os fatos por pacote e só sugere aliases válidos no contrato global', t => {
  const { dir, base } = repo(t, {
    ...MONOREPO,
    'apps/b/package.json': {},
    'apps/b/tsconfig.json': { compilerOptions: { paths: { '~/*': ['./src/*'], '@b/*': ['./src/*'] } } },
    'apps/b/src/util.ts': linhas(5),
    'apps/b/src/util.test.ts': "import '~/util';\n",
  });
  const medir = alvos => emRepo(dir, () => secaoDaSpec(base, alvos));
  const secao = medir(['apps/app/src/util.ts', 'apps/b/src/util.ts']);
  const sugeridos = s => JSON.parse(s.match(/importAliases para o contrato de qualidade: `([^`]+)`/)[1]);
  const importAliases = sugeridos(secao);
  emRepo(dir, () => validateQualityContract({ ...contract(), importAliases }));
  assert.deepEqual(importAliases.map(a => a.prefix), ['@b/']);
  assert.match(secao, /conflito.*~\//i);
  assert.match(secao, /`~\/` → `apps\/app\/src`/);
  assert.match(secao, /`~\/` → `apps\/b\/src`/);
  assert.match(secao, /- `apps\/b\/src\/util\.ts`: `apps\/b\/src\/util\.test\.ts`/);
  assert.equal(sugeridos(medir(['apps/app/src/util.ts']))[0].prefix, '~/');
  assert.deepEqual(errosDaBaseExistente(secao), []);
});

test('235: reconhecimento exclui .md e .markdown novos e existentes, mas mede .mdx', t => {
  const { dir, base } = repo(t, { 'guia.MARKDOWN': linhas(480), 'pagina.mdx': linhas(480) });
  const secao = emRepo(dir, () => secaoDaSpec(base, ['guia.MARKDOWN', 'novo.markdown', 'manual.Md', 'pagina.mdx']));
  for (const path of ['guia.MARKDOWN', 'novo.markdown', 'manual.Md']) {
    assert.match(secao.split('\n').find(l => l.startsWith('| `' + path + '`')), /fora da medição/);
  }
  assert.match(secao, /pagina\.mdx` .*480.*mais de 40/);
});

test('235: reconhecimento pelo diretório simbólico imprime a mesma seção da SPEC', t => {
  const { dir, base } = repo(t, { 'guia.md': 'texto' });
  const link = join(dir, 'atalho');
  symlinkSync(SCRIPTS, link, process.platform === 'win32' ? 'junction' : 'dir');
  const secao = execFileSync(process.execPath, [join(link, 'reconhecer-base.mjs'), base, 'guia.md'], { cwd: dir, encoding: 'utf8' });
  assert.match(secao, /Base existente/);
  assert.equal(secao, rodar(dir, base, 'guia.md').stdout);
});

test('235: reconhecimento não atribui import redirecionado ao alvo genérico nem sugere destino absoluto', t => {
  const { dir, base } = repo(t, {
    'package.json': { name: 'app' }, 'tsconfig.json': { compilerOptions: { paths: { '~/*': ['./src/*'], '~/x': ['./outro/x'], '~/sub/*': ['lib/*'], '@/*': ['/src/*'] } } },
    'src/x.ts': linhas(1), 'src/sub/y.ts': linhas(1), 'lib/y.ts': linhas(1),
    'teste.test.ts': "import {x} from '~/x';\nimport {y} from '~/sub/y';\n",
  });
  const secao = emRepo(dir, () => secaoDaSpec(base, ['src/x.ts', 'src/sub/y.ts', 'lib/y.ts']));
  assert.doesNotMatch(secao, /"prefix":"@\/"/);
  assert.match(secao, /- `src\/x.ts`: nenhum/);
  assert.match(secao, /- `src\/sub\/y.ts`: nenhum/);
  assert.match(secao, /- `lib\/y.ts`: `teste.test.ts`/);
});
