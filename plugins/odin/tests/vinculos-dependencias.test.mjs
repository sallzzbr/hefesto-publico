// Pastas de dependência vinculadas às cópias descartáveis (issue 296, odin-2 e odin-23), com `mutantes.mjs` e
// `copia-base.mjs` rodando de verdade. Mede o EFEITO: a mutação só conta quando o teste leu a cópia, e o `.venv` e o
// `node_modules` do projeto seguem apontando para o projeto depois do run. O uv e o pnpm 11 daqui são simulados pelo
// que fazem com a pasta: sincronizam antes do comando e gravam nela o diretório atual. Nada é baixado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { delimiter, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { retratoDosVinculos, vinculosAlterados } from '../skills/dev-loop/scripts/copia-descartavel.mjs';

const SCRIPTS = resolve(import.meta.dirname, '../skills/dev-loop/scripts');
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0', PYTHON_REAL: PYTHON };
delete env.PYTHONPATH;
const semWindows = { skip: process.platform === 'win32' };
const temporaria = (t, nome) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), nome)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
function projeto(t, arquivos) {
  const root = temporaria(t, 'odin-vinculo-');
  const escrever = (path, texto) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), texto); };
  const git = (...a) => { const p = spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: root, env, encoding: 'utf8' }); assert.equal(p.status, 0, p.stderr); return p.stdout.trim(); };
  git('init', '-q');
  for (const [path, texto] of Object.entries({ '.gitignore': 'node_modules/\n.venv/\n__pycache__/\ndist/\ngerado/\n', ...arquivos })) escrever(path, texto);
  git('add', '.'); git('commit', '-qm', 'base');
  return { root, escrever };
}
const rodar = (root, script, args, extra = {}) => spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { cwd: root, env: { ...env, ...extra }, encoding: 'utf8', timeout: 120000 });
const medir = (root, testes, comandos, vincular, extra, ...opcoes) => {
  const p = rodar(root, 'mutantes.mjs', ['medir', 'HEAD', JSON.stringify(testes), JSON.stringify(comandos), '--vincular', JSON.stringify(vincular), ...opcoes], extra);
  assert.equal(p.status, 0, p.stderr);
  return { ...JSON.parse(p.stdout), stderr: p.stderr };
};
const resultados = (out, path) => [...new Set(out.mutantes.filter(m => m.path === path).map(m => m.resultado))];
const executavel = (t, nome, texto) => {
  const dir = temporaria(t, 'odin-bin-');
  writeFileSync(join(dir, nome), texto, { mode: 0o755 });
  return { PATH: dir + delimiter + process.env.PATH };
};

// ── Monorepo: `@x/shared` é um link de node_modules para packages/shared ─────
const SHARED = 'packages/shared/index.mjs';
const usar = origem => `import { igual } from '${origem}';\nif (!igual(1, 1) || igual(1, 2)) process.exit(1);\n`;
const ligar = (root, de, nome, pacote) => {
  mkdirSync(join(root, de, 'node_modules/@x'), { recursive: true });
  symlinkSync(`../../../../${pacote}`, join(root, de, 'node_modules/@x', nome));
};
function monorepo(t) {
  const r = projeto(t, {
    'pnpm-workspace.yaml': 'packages:\n  - "packages/*"\n  - "apps/*"\n', 'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    'packages/shared/package.json': '{"name":"@x/shared","type":"module","exports":"./index.mjs"}\n', [SHARED]: 'export const maior = (a, b) => a > b;\n',
    'packages/ui/package.json': '{"name":"@x/ui","type":"module","exports":"./index.mjs"}\n', 'packages/ui/index.mjs': 'export { igual } from "@x/shared";\n',
    'apps/app/package.json': '{"name":"app","type":"module"}\n',
  });
  ligar(r.root, 'apps/app', 'shared', 'packages/shared'); ligar(r.root, 'apps/app', 'ui', 'packages/ui'); ligar(r.root, 'packages/ui', 'shared', 'packages/shared');
  // Dependência externa: pasta comum, como o npm instala.
  r.escrever('apps/app/node_modules/externa/index.js', 'module.exports = 1;\n');
  r.escrever(SHARED, 'export const maior = (a, b) => a > b;\nexport const igual = (a, b) => a === b;\n');
  r.escrever('apps/app/tests/nome.mjs', "import 'externa';\n" + usar('@x/shared'));
  r.escrever('apps/app/tests/indireto.mjs', usar('@x/ui'));
  r.escrever('packages/shared/tests/relativo.mjs', usar('../index.mjs'));
  r.escrever('packages/shared/tests/fraco.mjs', "import '../index.mjs';\n");
  r.escrever('packages/shared/novo.mjs', 'export const novo = n => n >= 1;\n');
  r.escrever('src/solto.mjs', 'export const solto = n => n >= 1;\n');
  return { ...r, testes: ['apps/app/tests/nome.mjs', 'apps/app/tests/indireto.mjs', 'packages/shared/tests/relativo.mjs', 'packages/shared/tests/fraco.mjs'] };
}
const VINCULAR = ['apps/app/node_modules'];
const [NOME, INDIRETO, RELATIVO, FRACO] = ['apps/app/tests/nome.mjs', 'apps/app/tests/indireto.mjs', 'packages/shared/tests/relativo.mjs', 'packages/shared/tests/fraco.mjs'].map(p => `node ${p}`);

test('296: pacote do monorepo importado pelo nome é lido da cópia, e a mutação mata o que o teste cobre', semWindows, t => {
  const { root, testes } = monorepo(t);
  const antes = readlinkSync(join(root, 'apps/app/node_modules/@x/shared'));
  // Sozinho, por dentro de outro pacote, por caminho relativo e ao lado de um comando que lê a cópia e não percebe.
  for (const comandos of [[NOME], [INDIRETO], [RELATIVO], [FRACO, NOME]]) {
    const out = medir(root, testes, comandos, VINCULAR);
    assert.deepEqual(resultados(out, SHARED), ['morto'], JSON.stringify([comandos, out.controle, out.mutantes]));
    // Arquivo que nenhum teste carrega: a sobrevivência é verdadeira, também dentro do pacote alcançado pelo link.
    for (const solto of ['src/solto.mjs', 'packages/shared/novo.mjs']) assert.deepEqual(resultados(out, solto), ['sobrevivente'], `${comandos}: ${solto}`);
    assert.deepEqual(out.vinculosAlterados, []);
  }
  assert.deepEqual(resultados(medir(root, testes, [FRACO], VINCULAR), SHARED), ['sobrevivente'], 'o teste lê a cópia, só não percebe a troca');
  assert.equal(readlinkSync(join(root, 'apps/app/node_modules/@x/shared')), antes);
  // Pacote que só outro pacote do projeto usa: a aplicação não tem link para ele.
  rmSync(join(root, 'apps/app/node_modules/@x/shared'));
  assert.deepEqual(resultados(medir(root, testes, [INDIRETO], VINCULAR), SHARED), ['morto'], 'alcançado só por dentro de outro pacote');
});

test('296: cópia dentro do projeto não alcança a pasta real pelo node_modules da raiz', semWindows, t => {
  const { root, escrever, testes } = monorepo(t);
  escrever('.gitignore', 'node_modules/\n.cache/\n');
  mkdirSync(join(root, '.cache')); mkdirSync(join(root, 'node_modules/@x'), { recursive: true });
  symlinkSync('../../packages/shared', join(root, 'node_modules/@x/shared')); escrever('node_modules/externa/index.js', '');
  const p = rodar(root, 'mutantes.mjs', ['medir', 'HEAD', JSON.stringify(testes), JSON.stringify([NOME]), '--pai', join(root, '.cache')]);
  assert.equal(p.status, 0, p.stderr);
  const out = JSON.parse(p.stdout);
  assert.deepEqual(resultados(out, SHARED), ['morto'], JSON.stringify(out.mutantes));
  assert.deepEqual(readdirSync(join(root, '.cache')), [], 'nada fica para trás');
});

test('296: pacote que só abre compilado é lido da pasta real, e o que sobra vivo sai como não medido, com o motivo', semWindows, t => {
  const { root, escrever, testes } = monorepo(t);
  const REGRA_COMP = 'packages/comp/src/regra.mjs', codigo = 'export const igual = (a, b) => a === b;\n';
  escrever('packages/comp/package.json', '{"name":"@x/comp","type":"module","exports":{".":{"types":"./src/regra.mjs","default":"./dist/index.mjs"},"./package.json":"./package.json"}}\n');
  escrever(REGRA_COMP, codigo); escrever('packages/comp/dist/index.mjs', codigo);
  ligar(root, 'apps/app', 'comp', 'packages/comp');
  escrever('apps/app/tests/comp.mjs', usar('@x/comp')); escrever('packages/comp/tests/relativo.mjs', usar('../src/regra.mjs')); escrever('packages/comp/tests/fraco.mjs', "import '../src/regra.mjs';\n");
  const excluidos = [...testes, 'apps/app/tests/comp.mjs', 'packages/comp/tests/relativo.mjs', 'packages/comp/tests/fraco.mjs'];
  const COMP = 'node apps/app/tests/comp.mjs';
  // O comando que lê a cópia e não percebe a troca não esconde o que cobre a linha pela pasta compilada.
  for (const comandos of [[COMP], ['node packages/comp/tests/fraco.mjs', COMP]]) {
    const out = medir(root, excluidos, comandos, VINCULAR);
    assert.equal(out.controle.ok, true);
    assert.deepEqual(resultados(out, REGRA_COMP), ['nao-medido'], JSON.stringify(out.mutantes));
    const m = out.mutantes.find(x => x.path === REGRA_COMP);
    assert.equal(m.mortoPor, null);
    assert.match(m.motivo, /apps\/app\/node_modules\/@x\/comp.*pasta real.*node apps\/app\/tests\/comp\.mjs/);
  }
  const mista = medir(root, excluidos, [COMP, 'node packages/comp/tests/relativo.mjs', NOME], VINCULAR);
  assert.deepEqual([resultados(mista, REGRA_COMP), resultados(mista, SHARED)], [['morto'], ['morto']], 'quem lê a cópia continua medindo, e o pacote de código-fonte também');
});

test('296: pacote que precisa de arquivo gerado fora do Git não passa na cópia isolada, e a medição volta às pastas reais', semWindows, t => {
  const { root, escrever, testes } = monorepo(t);
  escrever(SHARED, 'import "./gerado/tabela.mjs";\nexport const maior = (a, b) => a > b;\nexport const igual = (a, b) => a === b;\n');
  escrever('packages/shared/gerado/tabela.mjs', '');
  const out = medir(root, testes, [NOME], VINCULAR);
  assert.equal(out.controle.ok, true, JSON.stringify(out.controle));
  assert.deepEqual(resultados(out, SHARED), ['nao-medido'], JSON.stringify(out.mutantes));
  // Vermelho nos dois jeitos é vermelho do projeto.
  escrever(SHARED, 'import "./nunca-existiu.mjs";\nexport const igual = (a, b) => a === b;\n');
  assert.deepEqual(medir(root, testes, [NOME], VINCULAR).controle, { ok: false, execucoes: [{ comando: NOME, exitCode: 1 }] });
});

// ── Python: instalação editável aponta para a pasta real por um .pth ─────────
const REGRA = 'src/loja/regra.py';
function pacotePython(t, venv = '.venv') {
  const r = projeto(t, { 'pyproject.toml': '[project]\nname = "loja"\nversion = "0.1.0"\n', 'uv.lock': 'version = 1\n', 'src/loja/__init__.py': '', [REGRA]: 'def maior(a, b):\n    return a > b\n' });
  const dir = resolve(r.root, venv);
  const criado = spawnSync(PYTHON, ['-m', 'venv', '--without-pip', dir], { env, encoding: 'utf8' });
  assert.equal(criado.status, 0, criado.stderr);
  const pth = join(dir, 'lib', readdirSync(join(dir, 'lib'))[0], 'site-packages/loja.pth');
  writeFileSync(pth, join(r.root, 'src') + '\n');
  r.escrever(REGRA, 'def maior(a, b):\n    return a > b\n\n\ndef igual(a, b):\n    return a == b\n');
  r.escrever('tests/regra.py', 'from loja.regra import igual\nassert igual(1, 1) is True\nassert igual(1, 2) is False\n');
  return { ...r, pth, python: join(dir, 'bin/python') };
}

test('296: pacote Python editável sai como não medido, no .venv vinculado ou num ambiente fora do projeto', semWindows, t => {
  for (const fora of [false, true]) {
    const { root, python } = pacotePython(t, fora ? join(temporaria(t, 'odin-venv-'), 'venv') : '.venv');
    const comando = `${fora ? python : '.venv/bin/python'} tests/regra.py`;
    // A variável é comum em imagem Docker e tiraria a prova de onde o Python importou.
    const out = medir(root, ['tests/regra.py'], [comando], fora ? [] : ['.venv'], { PYTHONDONTWRITEBYTECODE: '1' });
    assert.deepEqual(resultados(out, REGRA), ['nao-medido'], JSON.stringify(out.mutantes));
    assert.match(out.mutantes[0].motivo, /src\/loja\/regra\.py.*pasta real/);
    // Com a pasta da cópia antes do .pth, o mesmo teste mede.
    const lendoACopia = `PYTHONPATH=src ${fora ? python : '.venv/bin/python'}`;
    assert.deepEqual(resultados(medir(root, ['tests/regra.py'], [`${lendoACopia} tests/regra.py`], fora ? [] : ['.venv']), REGRA), ['morto']);
    // Ao lado de um comando que lê a cópia e não percebe a troca, o que cobre a linha pela pasta real ainda conta.
    assert.deepEqual(resultados(medir(root, ['tests/regra.py'], [`${lendoACopia} -c "import loja.regra"`, comando], fora ? [] : ['.venv']), REGRA), ['nao-medido']);
  }
});

test('296: python -B não esconde de onde o arquivo foi importado, e arquivo que nenhum teste carrega segue sobrevivente', semWindows, t => {
  const { root, escrever } = pacotePython(t);
  escrever('src/loja/solto.py', 'def solto(n):\n    return n >= 1\n');
  for (const opcoes of ['-B', '-u -B', '-B -u']) {
    const out = medir(root, ['tests/regra.py'], [`.venv/bin/python ${opcoes} tests/regra.py`], ['.venv']);
    assert.deepEqual([resultados(out, REGRA), resultados(out, 'src/loja/solto.py')], [['nao-medido'], ['sobrevivente']], JSON.stringify(out.mutantes));
    assert.equal(out.controle.execucoes[0].comando, `.venv/bin/python ${opcoes} tests/regra.py`, 'o comando relatado é o pedido');
  }
});

test('296: com o bytecode desligado pelo projeto, o sobrevivente que não carrega a cópia sai como não medido', semWindows, t => {
  const { root, escrever } = pacotePython(t);
  const teste = readFileSync(join(root, 'tests/regra.py'), 'utf8');
  const medido = comando => medir(root, ['tests/regra.py'], [comando], ['.venv']);
  const semProva = comando => {
    const out = medido(comando);
    assert.deepEqual(resultados(out, REGRA), ['nao-medido'], comando + JSON.stringify(out.mutantes));
    assert.match(out.mutantes[0].motivo, /desliga o bytecode do Python.*src\/loja\/regra\.py quebrado de propósito/, comando);
  };
  semProva('PYTHONDONTWRITEBYTECODE=1 .venv/bin/python tests/regra.py');
  escrever('tests/regra.py', 'import sys\nsys.dont_write_bytecode = True\n' + teste);
  semProva('.venv/bin/python tests/regra.py');
  // Lendo a cópia, o mesmo projeto mede: morre com o teste que percebe a troca e sobrevive no que só importa o arquivo.
  assert.deepEqual(resultados(medido('PYTHONPATH=src .venv/bin/python tests/regra.py'), REGRA), ['morto']);
  assert.deepEqual(resultados(medido(`PYTHONPATH=src ${PYTHON} -c "import sys; sys.dont_write_bytecode = True; import loja.regra"`), REGRA), ['sobrevivente']);
});

test('296: Python que lê a cópia e não percebe a troca segue sobrevivente', semWindows, t => {
  const { root } = pacotePython(t);
  const out = medir(root, ['tests/regra.py'], [`PYTHONPATH=src ${PYTHON} -c "import loja.regra"`], ['.venv']);
  assert.deepEqual(resultados(out, REGRA), ['sobrevivente']);
  assert.deepEqual(resultados(medir(root, ['tests/regra.py'], ['node -v'], ['.venv']), REGRA), ['sobrevivente'], 'nenhum teste carrega o arquivo');
});

// ── uv e pnpm 11 sincronizam a pasta antes do comando ────────────────────────
const UV = `#!/bin/sh
[ "$1" = run ] || exit 2
shift
ambiente=\${UV_PROJECT_ENVIRONMENT:-$PWD/.venv}
if [ "$1" = --no-sync ]; then shift
elif [ -z "$UV_NO_SYNC" ]; then
  [ -d "$ambiente" ] || "$PYTHON_REAL" -m venv --without-pip "$ambiente"
  for d in "$ambiente"/lib/python*/site-packages; do printf '%s\\n' "$PWD/src" > "$d/loja.pth"; done
fi
PATH="$ambiente/bin:$PATH" exec "$@"
`;
const PNPM_11 = `#!/bin/sh
[ "$1" = -C ] || exit 2
dir=$2; shift 3
if [ "$pnpm_config_verify_deps_before_run" != false ] && ! grep -q '^verifyDepsBeforeRun: false$' pnpm-workspace.yaml; then
  ln -sfn "$PWD/packages/shared" "$dir/node_modules/@x/shared"
fi
cd "$dir" && exec "$@"
`;

test('296: com uv, mutantes.mjs mede a cópia e o .venv do projeto segue apontando para o projeto', semWindows, t => {
  const { root, pth } = pacotePython(t);
  const uv = executavel(t, 'uv', UV);
  const antes = readFileSync(pth, 'utf8');
  // Basta um comando com uv run para a proteção valer.
  for (const comandos of [['uv run python tests/regra.py'], ['uv run python tests/regra.py', 'node -v']]) {
    const out = medir(root, ['tests/regra.py'], comandos, ['.venv'], uv);
    assert.equal(readFileSync(pth, 'utf8'), antes, 'o .pth real não muda');
    assert.deepEqual(resultados(out, REGRA), ['morto'], JSON.stringify(out));
    assert.deepEqual(out.vinculosAlterados, []);
  }
  // Também quando só o teste do projeto usa o uv: é ele quem mata aqui (issue 297).
  const projeto = 'uv run python tests/regra.py';
  const pelaSuite = medir(root, ['tests/regra.py'], ['node -v'], ['.venv'], uv, '--projeto', JSON.stringify([projeto]));
  assert.deepEqual([...new Set(pelaSuite.mutantes.filter(m => m.path === REGRA).map(m => m.mortoPor))], [projeto], JSON.stringify(pelaSuite));
  assert.deepEqual([readFileSync(pth, 'utf8'), pelaSuite.vinculosAlterados], [antes, []]);
  // Sem sincronizar, o uv usa o .venv que encontra: o vínculo é necessário e nada é regravado.
  const semSync = medir(root, ['tests/regra.py'], ['uv run --no-sync python tests/regra.py'], ['.venv'], uv);
  assert.deepEqual(resultados(semSync, REGRA), ['nao-medido']);
  assert.equal(readFileSync(pth, 'utf8'), antes);
});

test('296: runner que só existe no ambiente do projeto (extra, uv pip install) roda nele sem regravá-lo', semWindows, t => {
  const { root, pth } = pacotePython(t);
  const runner = join(root, '.venv/bin/runner'), antes = readFileSync(pth, 'utf8');
  writeFileSync(runner, `#!/bin/sh\nexec "${join(root, '.venv/bin/python')}" "$@"\n`, { mode: 0o755 });
  const out = medir(root, ['tests/regra.py'], ['uv run runner tests/regra.py'], ['.venv'], executavel(t, 'uv', UV));
  assert.equal(out.controle.ok, true, JSON.stringify(out.controle));
  assert.deepEqual(resultados(out, REGRA), ['nao-medido']);
  assert.match(out.mutantes[0].motivo, /src\/loja\/regra\.py.*pasta real/);
  assert.equal(readFileSync(pth, 'utf8'), antes);
  assert.deepEqual(out.vinculosAlterados, []);
});

test('296: com pnpm 11, mutantes.mjs não deixa a instalação regravar o node_modules do projeto', semWindows, t => {
  const { root, testes } = monorepo(t);
  const link = join(root, 'apps/app/node_modules/@x/shared'), antes = readlinkSync(link);
  const out = medir(root, testes, ['pnpm -C apps/app exec node tests/nome.mjs'], ['apps/app/node_modules'], executavel(t, 'pnpm', PNPM_11));
  assert.equal(out.controle.ok, true);
  assert.equal(readlinkSync(link), antes);
  assert.deepEqual(out.vinculosAlterados, []);
});

test('296: pasta vinculada que muda durante a medição aparece no resultado e no aviso', t => {
  const { root, escrever } = projeto(t, { 'src/a.mjs': '' });
  escrever('src/a.mjs', 'export const a = n => n >= 1;\n'); escrever('node_modules/externa/index.js', '');
  const out = medir(root, [], ['node -e "require(\'fs\').mkdirSync(\'node_modules/nova\', { recursive: true })"'], ['node_modules']);
  assert.deepEqual(out.vinculosAlterados, ['node_modules/nova']);
  assert.match(out.stderr, /node_modules\/nova/);
  assert.equal(out.worktreeIntacta, true, 'pasta ignorada pelo Git não aparece na conferência da worktree');
});

test('296: o retrato das pastas vinculadas acusa instalação e dependência que mudaram, e ignora cache', t => {
  const SITE = '.venv/lib/python3.11/site-packages';
  for (const [nome, mexer, esperado] of [
    ['.modules.yaml regravado', r => r.escrever('node_modules/.modules.yaml', 'novo'), ['node_modules/.modules.yaml']],
    ['pacote novo', r => r.escrever('node_modules/novo/index.js', ''), ['node_modules/novo']],
    ['pacote de escopo apagado', r => rmSync(join(r.root, 'node_modules/@x/p'), { recursive: true }), ['node_modules/@x/p']],
    ['pasta que virou link', r => { rmSync(join(r.root, 'node_modules/p'), { recursive: true }); symlinkSync('../src', join(r.root, 'node_modules/p')); }, ['node_modules/p']],
    ['cache do Vite', r => r.escrever('node_modules/.vite/deps.json', ''), []],
    ['pyvenv.cfg regravado', r => r.escrever('.venv/pyvenv.cfg', 'home = /outro'), ['.venv/pyvenv.cfg']],
    ['.pth regravado', r => r.escrever(`${SITE}/loja.pth`, '/copia/src'), [`${SITE}/loja.pth`]],
    ['finder da instalação editável regravado', r => r.escrever(`${SITE}/__editable___loja_finder.py`, 'novo'), [`${SITE}/__editable___loja_finder.py`]],
    ['.pth no layout do Windows', r => r.escrever('.venv/lib/site-packages/loja.pth', '/copia/src'), ['.venv/lib/site-packages/loja.pth']],
    ['cache do Python', r => r.escrever(`${SITE}/__pycache__/x.pyc`, ''), []],
    ['muitos pacotes', r => { for (let i = 10; i < 25; i++) r.escrever(`node_modules/n${i}/index.js`, ''); }, [...Array.from({ length: 10 }, (_, i) => `node_modules/n${10 + i}`), 'e mais 5']],
  ]) {
    const root = temporaria(t, 'odin-retrato-');
    const escrever = (path, texto) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), texto); };
    for (const [path, texto] of Object.entries({
      'node_modules/.modules.yaml': 'antes', 'node_modules/p/index.js': '', 'node_modules/@x/p/index.js': '',
      '.venv/pyvenv.cfg': 'home = /usr', [`${SITE}/loja.pth`]: '/projeto/src', [`${SITE}/__editable___loja_finder.py`]: 'antes', '.venv/lib/site-packages/loja.pth': '/projeto/src',
    })) escrever(path, texto);
    const retrato = () => retratoDosVinculos(root, ['node_modules', '.venv']);
    const antes = retrato();
    mexer({ root, escrever });
    assert.deepEqual(vinculosAlterados(antes, retrato()), esperado, nome);
  }
});

// ── copia-base: quem roda os comandos é o agente, entre criar e remover ──────
const criar = (root, teste, ...resto) => {
  const p = rodar(root, 'copia-base.mjs', ['criar', 'HEAD', JSON.stringify([teste]), ...resto]);
  assert.equal(p.status, 0, p.stderr);
  return JSON.parse(p.stdout);
};
const remover = (root, dir) => {
  const p = rodar(root, 'copia-base.mjs', ['remover', dir]);
  assert.equal(p.status, 0, p.stderr);
  return { ...JSON.parse(p.stdout), stderr: p.stderr };
};
const naCopia = (dir, comando, extra) => spawnSync(comando, { cwd: dir, shell: true, env: { ...env, ...extra }, encoding: 'utf8' });

test('296: com uv, copia-base.mjs não vincula o .venv e o ambiente nasce na cópia', semWindows, t => {
  const { root, pth } = pacotePython(t);
  const uv = executavel(t, 'uv', UV), antes = readFileSync(pth, 'utf8');
  for (const opcao of [['--uv', 'sim'], []]) { // sem a opção, o uv.lock ao lado do ambiente decide
    const out = criar(root, 'tests/regra.py', '--vincular', '[".venv"]', ...opcao);
    assert.deepEqual(out.vinculados, []);
    assert.match(out.naoVinculados[0].motivo, /uv run/);
    assert.equal(out.naoVinculados[0].path, '.venv');
    // A base não tem `igual`: o vermelho medido é o dela, não o da worktree.
    assert.match(naCopia(out.dir, 'uv run python tests/regra.py', uv).stderr, /cannot import name 'igual'/);
    assert.deepEqual(remover(root, out.dir).vinculosAlterados, []);
    assert.equal(readFileSync(pth, 'utf8'), antes);
  }
  mkdirSync(join(root, 'node_modules'));
  const misto = criar(root, 'tests/regra.py', '--vincular', '[".venv","node_modules"]', '--uv', 'sim');
  assert.deepEqual(misto.vinculados, ['node_modules'], 'só o ambiente do Python fica de fora');
  remover(root, misto.dir);
  const semUv = criar(root, 'tests/regra.py', '--vincular', '[".venv"]', '--uv', 'nao');
  assert.deepEqual(semUv.vinculados, ['.venv'], 'comando que usa o .venv direto precisa dele na cópia');
  assert.deepEqual(remover(root, semUv.dir).vinculosAlterados, []);
  assert.equal(rodar(root, 'copia-base.mjs', ['criar', 'HEAD', '["tests/regra.py"]', '--uv', 'talvez']).status, 1);
});

test('296: copia-base.mjs vincula o .venv quando o uv run não instala o projeto nele', semWindows, t => {
  const { root, escrever } = pacotePython(t);
  rmSync(join(root, 'uv.lock'));
  const semLock = criar(root, 'tests/regra.py', '--vincular', '[".venv"]');
  assert.deepEqual(semLock.vinculados, ['.venv'], 'sem --uv e sem uv.lock, o ambiente é comum');
  remover(root, semLock.dir);
  for (const [toml, vinculados] of [
    ['[tool.pytest.ini_options]\npythonpath = ["src"]\n', ['.venv']],
    ['[project]\nname = "loja"\n[tool.uv]\nmanaged = false\n', ['.venv']],
    ['[tool.uv.workspace]\nmembers = ["pacotes/*"]\n', []],
    ['[ project ] # o projeto\nname = "loja"\n', []],
  ]) {
    escrever('pyproject.toml', toml);
    const out = criar(root, 'tests/regra.py', '--vincular', '[".venv"]', '--uv', 'sim');
    assert.deepEqual(out.vinculados, vinculados, toml);
    remover(root, out.dir);
  }
  rmSync(join(root, 'pyproject.toml'));
  const out = criar(root, 'tests/regra.py', '--vincular', '[".venv"]', '--uv', 'sim');
  assert.deepEqual(out.vinculados, ['.venv'], 'sem pyproject.toml');
  remover(root, out.dir);
});

test('296: com pnpm 11, copia-base.mjs trava a instalação na cópia, e remover avisa se a pasta mudou', semWindows, t => {
  const { root } = monorepo(t);
  const pnpm = executavel(t, 'pnpm', PNPM_11);
  const link = join(root, 'apps/app/node_modules/@x/shared'), antes = readlinkSync(link);
  const vincular = ['--vincular', '["apps/app/node_modules"]'];
  const original = readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8');
  const out = criar(root, 'apps/app/tests/nome.mjs', ...vincular);
  assert.equal(readFileSync(join(out.dir, 'pnpm-workspace.yaml'), 'utf8'), original + 'verifyDepsBeforeRun: false\n');
  naCopia(out.dir, 'pnpm -C apps/app exec node tests/nome.mjs', pnpm);
  assert.equal(readlinkSync(link), antes);
  const limpo = remover(root, out.dir);
  assert.deepEqual(limpo.vinculosAlterados, []);
  assert.equal(limpo.stderr, '');
  assert.equal(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'), original, 'a trava é só da cópia');

  const outra = criar(root, 'apps/app/tests/nome.mjs', ...vincular);
  rmSync(link); symlinkSync(join(outra.dir, 'packages/shared'), link);
  const mudou = remover(root, outra.dir);
  assert.deepEqual(mudou.vinculosAlterados, ['apps/app/node_modules/@x/shared']);
  assert.match(mudou.stderr, /apps\/app\/node_modules\/@x\/shared/);
});

test('296: a trava do pnpm troca a chave que já existe, cria o arquivo que falta e não escreve por link da base', t => {
  const LOCK = { 'pnpm-lock.yaml': "lockfileVersion: '9.0'\n" };
  const casos = [
    [{ ...LOCK, 'pnpm-workspace.yaml': 'verifyDepsBeforeRun: install\npackages:\n  - "."\n' }, 'packages:\n  - "."\nverifyDepsBeforeRun: false\n'],
    [LOCK, 'packages:\n  - "."\nverifyDepsBeforeRun: false\n'],
    [{ 'pnpm-workspace.yaml': 'packages: []\n' }, 'packages: []\nverifyDepsBeforeRun: false\n'], // lock fora do Git
  ];
  for (const [arquivos, esperado] of casos) {
    const { root } = projeto(t, { 'tests/a.mjs': '', ...arquivos });
    mkdirSync(join(root, 'node_modules'));
    const out = criar(root, 'tests/a.mjs', '--vincular', '["node_modules"]');
    assert.equal(readFileSync(join(out.dir, 'pnpm-workspace.yaml'), 'utf8'), esperado);
    remover(root, out.dir);
    // Sem pasta vinculada não há o que proteger: a cópia fica como a base.
    if (arquivos !== LOCK) continue;
    const solta = criar(root, 'tests/a.mjs');
    assert.ok(!existsSync(join(solta.dir, 'pnpm-workspace.yaml')));
    remover(root, solta.dir);
  }
  // Projeto sem pnpm não ganha arquivo nenhum.
  const npm = projeto(t, { 'package-lock.json': '{}\n', 'tests/a.mjs': '' });
  mkdirSync(join(npm.root, 'node_modules'));
  const semPnpm = criar(npm.root, 'tests/a.mjs', '--vincular', '["node_modules"]');
  assert.ok(!existsSync(join(semPnpm.dir, 'pnpm-workspace.yaml')));
  remover(npm.root, semPnpm.dir);

  // Projeto pnpm numa subpasta: a trava vai onde o pnpm lê a configuração, não na raiz do repositório.
  const lock = "lockfileVersion: '9.0'\n", TRAVA = 'packages:\n  - "."\nverifyDepsBeforeRun: false\n';
  for (const [arquivos, vincular, travas] of [
    [{ 'web/pnpm-lock.yaml': lock }, 'web/node_modules', { 'web/pnpm-workspace.yaml': TRAVA }],
    [{ 'web/pnpm-workspace.yaml': 'packages:\n  - "."\n', 'web/app/pnpm-lock.yaml': lock }, 'web/app/node_modules', { 'web/pnpm-workspace.yaml': TRAVA }],
  ]) {
    const sub = projeto(t, { 'tests/a.mjs': '', ...arquivos });
    mkdirSync(join(sub.root, vincular), { recursive: true });
    const out = criar(sub.root, 'tests/a.mjs', '--vincular', JSON.stringify([vincular]));
    const achadas = Object.fromEntries(['.', 'web', 'web/app'].map(d => join(d, 'pnpm-workspace.yaml')).filter(p => existsSync(join(out.dir, p))).map(p => [p, readFileSync(join(out.dir, p), 'utf8')]));
    assert.deepEqual(achadas, travas);
    remover(sub.root, out.dir);
  }

  const { root } = projeto(t, { 'pnpm-lock.yaml': "lockfileVersion: '9.0'\n", 'tests/a.mjs': '', 'config/real.yaml': 'packages:\n  - "."\n' });
  symlinkSync(join(root, 'config/real.yaml'), join(root, 'pnpm-workspace.yaml'));
  for (const a of [['add', '.'], ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'link absoluto']]) assert.equal(spawnSync('git', a, { cwd: root, env }).status, 0);
  mkdirSync(join(root, 'node_modules'));
  const out = criar(root, 'tests/a.mjs', '--vincular', '["node_modules"]');
  assert.equal(readFileSync(join(root, 'config/real.yaml'), 'utf8'), 'packages:\n  - "."\n', 'o arquivo real do projeto fica intacto');
  assert.ok(!lstatSync(join(out.dir, 'pnpm-workspace.yaml')).isSymbolicLink());
  remover(root, out.dir);
});
