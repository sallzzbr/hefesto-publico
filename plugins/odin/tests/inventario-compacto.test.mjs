// Issue 271: o inventário chega ao harness pela saída de uma ferramenta, que o runtime corta (30.000
// caracteres com exit 0, cerca de 10.000 com exit diferente de 0). Estes casos rodam o script real num
// repositório git real, com mais de 200 arquivos alterados, e o harness real com a saída dele.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { DEFAULTS, ID_EVIDENCIA, TESTE, argsComOrigemFixture, reciboSimulado, completarAcrescimos, preflightDaFixture } from './support/fixtures-harness.mjs';
import { agenteDoReplay, chaveDaResposta, completarHashesDeApoio } from './support/quality-fixtures.mjs';

const SCRIPTS = fileURLToPath(new URL('../skills/dev-loop/scripts', import.meta.url));
const SCRIPT = join(SCRIPTS, 'inspecionar-git.mjs');
const SPEC = 'docs/spec.md';
const LIMITE_COM_ERRO = 10000, LIMITE = 30000;
const pasta = 'pacotes/aplicativo-principal/src/funcionalidades/cadastro-de-clientes';
const rastreado = i => `${pasta}/rastreado-${String(i).padStart(3, '0')}.js`;
const extra = i => `${pasta}/extra-nao-rastreado-${String(i).padStart(3, '0')}.js`;

function repositorio(t, { rastreados = 110, extras = 110 } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'odin-compacto-')));
  const root = join(dir, 'repo'), tmp = join(dir, 'tmp');
  mkdirSync(root); mkdirSync(tmp);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0' };
  const git = (...a) => { const r = spawnSync('git', a, { cwd: root, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const criar = (path, texto) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), texto); };
  git('init', '-q');
  criar('src/a.js', 'a\n'); criar(SPEC, '# SPEC\n'); criar('src/grande.js', 'x\n'.repeat(390));
  for (let i = 0; i < rastreados; i++) criar(rastreado(i), 'antes\n');
  git('add', '.');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD').trim();
  for (let i = 0; i < rastreados; i++) criar(rastreado(i), 'depois\n');
  for (let i = 0; i < extras; i++) criar(extra(i), `extra ${i}\n`);
  const script = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { cwd: root, env, encoding: 'utf8' });
  const cli = (...a) => script('quality', ...a);
  const spec = (paths, ...a) => cli('--recibo', JSON.stringify(paths), base, '--pedido', ID_EVIDENCIA, ...a);
  return { root, tmp, env, base, git, criar, script, cli, spec };
}
const ARGS = { workspaceRoot: '/workspace', scriptsDir: SCRIPTS, specPath: SPEC, branch: 'feat/x', perfil: 'economico', validacoes: ['npm test'], hoje: '2026-12-21' };
const FONTE = readFileSync(join(SCRIPTS, '../harness/loop.mjs'), 'utf8').split('\n');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
async function rodar({ args, overrides }) {
  const chamadas = [], inesperadas = [], tabela = { ...DEFAULTS, ...overrides };
  const agent = agenteDoReplay(async (prompt, opts) => {
    chamadas.push({ label: opts.label, prompt });
    let resposta = tabela[chaveDaResposta(opts.label, tabela, overrides)](opts, chamadas, prompt);
    if (opts.label === 'spec:ids') resposta = preflightDaFixture(resposta, prompt);
    completarHashesDeApoio(prompt, resposta, new Set());
    completarAcrescimos(opts.label, prompt, resposta);
    return resposta;
  }, inesperadas);
  const parallel = thunks => Promise.all(thunks.map(f => f()));
  const corpo = FONTE.slice(FONTE.indexOf('}') + 1).join('\n');
  const resultado = await new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', corpo)(argsComOrigemFixture(args), agent, parallel, () => {}, () => {});
  assert.deepEqual(inesperadas, []);
  return { resultado, chamadas };
}
const ler = r => JSON.parse(r.stdout);

test('Spec com mais de 200 arquivos alterados cabe na saída e guarda as impressões fora da worktree', t => {
  const r = repositorio(t);
  r.criar('src/grande.js', 'x\n'.repeat(450));
  const inteiro = r.spec(['src/a.js', SPEC]);
  assert.ok(inteiro.stdout.length > LIMITE, `a fixture precisa passar do limite: ${inteiro.stdout.length}`);
  const s = r.spec(['src/a.js', SPEC], '--compacto');
  assert.equal(s.status, 0, s.stderr);
  assert.ok(s.stdout.length < 2000, `saída compacta com ${s.stdout.length} caracteres`);
  const inv = ler(s);
  assert.deepEqual(inv.files.map(f => f.path), [SPEC, 'src/a.js', 'src/grande.js'], 'pedidos e arquivo acima do limite de linhas ficam');
  assert.deepEqual(inv.baseLines, { 'src/grande.js': 390 });
  assert.deepEqual(inv.omitidos, { files: 110, extras: 110 });
  assert.deepEqual(inv.uninspected, []);
  assert.match(inv.extrasIniciais, /^[a-f0-9]{64}-[a-f0-9]{8}$/);
  assert.equal(readdirSync(r.tmp).length, 1);
  assert.deepEqual(ler(r.spec(['src/a.js', SPEC], '--compacto')), inv, 'repetir a medição reaproveita o registro');
});

test('saída com erro acima de 10.000 caracteres sai com código 0 e todos os erros', t => {
  const r = repositorio(t, { rastreados: 0, extras: 0 });
  const faltam = Array.from({ length: 60 }, (_, i) => `${pasta}/alvo-que-ainda-nao-existe-${i}.js`);
  const sem = r.spec(faltam);
  assert.equal(sem.status, 1);
  assert.ok(sem.stdout.length > LIMITE_COM_ERRO);
  const s = r.spec(faltam, '--compacto');
  assert.equal(s.status, 0);
  assert.equal(s.stderr, '');
  assert.ok(s.stdout.length < LIMITE);
  assert.equal(ler(s).errors.length, 60);
});

test('inventário pequeno sai igual com e sem --compacto, inclusive o código de saída', t => {
  const r = repositorio(t, { rastreados: 2, extras: 2 });
  for (const paths of [['src/a.js', SPEC], ['src/a.js', 'src/falta.js']]) {
    const a = r.spec(paths), b = r.spec(paths, '--compacto');
    assert.deepEqual([b.status, b.stdout, b.stderr], [a.status, a.stdout, a.stderr]);
  }
  assert.equal(readdirSync(r.tmp).length, 0);
});

test('o que não cabe nem compacto vira recusa que nomeia tamanho e limite', t => {
  const r = repositorio(t, { rastreados: 0, extras: 0 });
  const paths = Array.from({ length: 400 }, (_, i) => `${pasta}/${i}.js`);
  const s = r.spec(paths, '--compacto');
  assert.ok(s.stdout.length < LIMITE_COM_ERRO);
  const inv = ler(s);
  assert.deepEqual([inv.files, inv.uninspected], [[], []]);
  assert.match(inv.errors[0], /^saída do inventário com \d+ caracteres passa do limite de 28000/);
});

test('297: na validação, o inventário compacto traz o nome dos alterados que ninguém pediu, enquanto couber', t => {
  const nomes = n => Array.from({ length: n }, (_, i) => rastreado(i));
  const medir = (r, pedidos) => { const s = r.cli(JSON.stringify(pedidos), r.base, '--compacto'); assert.equal(s.status, 0, s.stderr); return { ...ler(s), tamanho: s.stdout.length }; };
  const cabe = repositorio(t, { rastreados: 110, extras: 0 });
  assert.deepEqual(medir(cabe, ['src/a.js', SPEC]).omitidos, { files: 110, nomes: nomes(110) });
  // Os nomes ocupam só a folga: nunca tiram um pedido nem fazem a saída passar do limite.
  const sobra = repositorio(t, { rastreados: 400, extras: 0 });
  for (const pedidos of [['src/a.js', SPEC], nomes(180)]) {
    const { files, omitidos, tamanho, errors } = medir(sobra, pedidos);
    assert.deepEqual([errors, files.map(f => f.path)], [[], [...pedidos].sort()]);
    const fora = nomes(400).filter(p => !pedidos.includes(p));
    assert.equal(omitidos.files, fora.length);
    assert.ok(omitidos.nomes.length > 0 && omitidos.nomes.length < fora.length, `${omitidos.nomes.length} de ${fora.length}`);
    assert.deepEqual(omitidos.nomes, fora.slice(0, omitidos.nomes.length));
    assert.equal(omitidos.semNome, fora.length - omitidos.nomes.length);
    assert.ok(tamanho <= 28001 && tamanho > 27800, `saída com ${tamanho} caracteres`);
  }
});

test('medição seguinte lista só o extra novo e o que mudou desde a Spec', t => {
  const r = repositorio(t);
  const { extrasIniciais } = ler(r.spec(['src/a.js', SPEC], '--compacto'));
  const medir = (...a) => r.cli(JSON.stringify(['src/a.js']), r.base, '--extras-iniciais', extrasIniciais, ...a, '--compacto');
  const igual = ler(medir());
  assert.deepEqual([igual.uninspected, igual.preexistentes, igual.extrasIniciais, igual.omitidos.extras], [[], undefined, extrasIniciais, 110]);
  r.criar(extra(3), 'mudou\n'); r.criar('src/novo.js', 'novo\n');
  const depois = ler(medir());
  assert.deepEqual(depois.uninspected, [extra(3), 'src/novo.js'].sort());
  assert.deepEqual(depois.preexistentes, [extra(3)]);
  assert.deepEqual(Object.keys(depois.untrackedHashes).sort(), depois.uninspected);
  // O registro é conferido pelo conteúdo: adulterado ou ausente, a medição é recusada por inteiro.
  const registro = join(r.tmp, readdirSync(r.tmp)[0]);
  writeFileSync(registro, '{}');
  assert.match(ler(medir()).errors[0], /registro dos extras iniciais/);
  rmSync(registro);
  assert.match(ler(medir()).errors[0], /registro dos extras iniciais/);
});

test('sem onde gravar o registro, a Spec devolve os extras por extenso', t => {
  const r = repositorio(t, { rastreados: 110, extras: 40 });
  r.env.TMPDIR = r.env.TMP = r.env.TEMP = join(r.tmp, 'nao-existe');
  const inv = ler(r.spec(['src/a.js', SPEC], '--compacto'));
  assert.equal(inv.uninspected.length, 40);
  assert.equal(inv.extrasIniciais, undefined);
  assert.equal(inv.omitidos.files, 110);
});

test('temporário que chega à worktree por um link não recebe o registro', t => {
  const r = repositorio(t, { rastreados: 110, extras: 40 });
  mkdirSync(join(r.root, 'tmp'));
  const link = join(r.tmp, 'link');
  symlinkSync(join(r.root, 'tmp'), link);
  r.env.TMPDIR = r.env.TMP = r.env.TEMP = link;
  const inv = ler(r.spec(['src/a.js', SPEC], '--compacto'));
  assert.equal(inv.extrasIniciais, undefined);
  assert.equal(inv.uninspected.length, 40);
  assert.deepEqual(readdirSync(join(r.root, 'tmp')), []);
});

test('área com novos demais corta só os adicionados dela e mantém a detecção', t => {
  const r = repositorio(t, { rastreados: 0, extras: 440 });
  r.criar(TESTE, '// caso\n');
  const s = r.script('alteracoes', r.base, '--relevantes', JSON.stringify([TESTE, 'pacotes/']));
  assert.equal(s.status, 0, s.stderr);
  assert.ok(s.stdout.length <= 28001, `${s.stdout.length}`);
  const alt = ler(s);
  assert.equal(alt.alterados.length, 41);
  assert.ok(alt.adicionados.includes(TESTE) && alt.adicionados.length > 200);
  assert.equal(alt.adicionados.length + alt.omitidos.adicionados, 441);
});

test('alteracoes com mais de 200 arquivos devolve os relevantes, uma amostra e a contagem do resto', t => {
  const r = repositorio(t);
  r.criar(TESTE, '// caso\n'); r.criar('src/novo/m.js', 'x\n');
  const inteira = ler(r.script('alteracoes', r.base));
  assert.ok(JSON.stringify(inteira).length > 20000);
  const s = r.script('alteracoes', r.base, '--relevantes', JSON.stringify([TESTE, SPEC, 'src/']));
  assert.equal(s.status, 0, s.stderr);
  assert.ok(s.stdout.length < LIMITE_COM_ERRO, `${s.stdout.length}`);
  const alt = ler(s);
  assert.deepEqual([alt.sha, alt.comparadoCom], [r.base, r.base]);
  assert.deepEqual(alt.adicionados, ['src/novo/m.js', TESTE]);
  assert.ok(alt.alterados.includes(TESTE) && alt.alterados.includes('src/novo/m.js'));
  assert.equal(alt.alterados.length, 41, 'amostra de 40 mais o teste, que não conta na amostra');
  assert.deepEqual(alt.omitidos, { alterados: inteira.alterados.length - 41, adicionados: inteira.adicionados.length - 2 });
  const demais = r.script('alteracoes', r.base, '--relevantes', JSON.stringify(['pacotes/']));
  assert.equal(demais.status, 0, 'área com 110 arquivos novos ainda cabe');
  assert.ok(demais.stdout.length < LIMITE);
});

// O agente falso executa o comando literal do pedido, como o mecânico faria, e copia o stdout.
const alteracoesDoPedido = (r, prompt, tamanhos) => {
  const p = spawnSync('sh', ['-c', prompt.split('\n').find(l => l.includes("inspecionar-git.mjs' alteracoes")).trim()], { env: r.env, encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
  tamanhos.push(LIMITE_COM_ERRO - p.stdout.length);
  return ler(p);
};
const doPedido = (r, prompt, tamanhos) => {
  const comando = prompt.split('\n').find(l => l.includes("inspecionar-git.mjs' quality")).trim();
  const p = spawnSync('sh', ['-c', comando], { env: r.env, encoding: 'utf8' });
  tamanhos.push((p.status ? LIMITE_COM_ERRO : LIMITE) - p.stdout.length - p.stderr.length);
  return ler(p);
};
for (const caso of ['intactos', 'mudou', 'digest-omitido']) {
  test(`Loop real sobre árvore com mais de 200 alterações: ${caso}`, async t => {
    const r = repositorio(t);
    const tamanhos = [], medir = p => doPedido(r, p, tamanhos);
    let voltas = 0;
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, workspaceRoot: r.root, scriptsDir: SCRIPTS, baseRef: r.base, origemBase: { step5: r.base }, specPath: SPEC }, overrides: {
      'spec:inventario': (_o, _c, p) => ({ qualityInventory: medir(p) }),
      'tdd:portao': () => { r.criar(TESTE, '// caso\n'); return DEFAULTS['tdd:portao'](); },
      'tdd:vermelho': (o, c, p) => ({ ...DEFAULTS['tdd:vermelho'](o, c, p), alteracoes: alteracoesDoPedido(r, p, tamanhos) }),
      'tdd:inventario': (_o, _c, p) => ({ qualityInventory: medir(p) }),
      'impl:': () => {
        voltas++;
        if (caso === 'mudou' && voltas === 1) r.criar(extra(5), 'editado sem relato\n');
        return { ...DEFAULTS['impl:'](), arquivosTocados: ['src/a.js', ...(caso === 'mudou' && voltas === 2 ? [extra(5)] : [])] };
      },
      'validar:': (o, _c, p) => {
        const qualityInventory = medir(p);
        if (caso === 'digest-omitido') delete qualityInventory.extrasIniciais;
        return { ...DEFAULTS['validar:'](o), qualityInventory };
      },
      'recoleta:quality-inventory:': (_o, _c, p) => ({ qualityInventory: medir(p) }),
    } });
    assert.equal(resultado.status, 'verde', JSON.stringify({ d: resultado.detalhe, m: resultado.motivo, f: resultado.fase }));
    assert.ok(tamanhos.length >= 3 && tamanhos.every(folga => folga > 0), `toda medição cabe na saída: ${tamanhos}`);
    assert.equal(resultado.iteracoes, caso === 'mudou' ? 2 : 1);
    assert.equal(chamadas.filter(c => c.label.startsWith('recoleta:quality-inventory')).length, caso === 'digest-omitido' ? 1 : 0);
    assert.deepEqual(resultado.quality.inventarioSpec.omitidos, { files: 110, extras: 110 });
    const previa = resultado.tdd.implementacaoPreexistente;
    assert.equal(previa.detectada, true);
    assert.equal(previa.arquivos.length + previa.omitidos, 220, 'a contagem cobre todos os alterados fora dos testes');
    if (caso === 'mudou') {
      const pedido = chamadas.filter(c => c.label.startsWith('impl:'))[1].prompt;
      assert.ok(pedido.includes(`Arquivo preexistente alterado sem relato: ${extra(5)}`));
      assert.ok(!pedido.includes(extra(6)), 'extra intacto não é cobrado');
    }
  });
}

test('297: a leitura é cobrada pelo nome de cada alterado, inclusive o antigo do que foi renomeado num commit anterior', async t => {
  const r = repositorio(t, { rastreados: 110, extras: 0 });
  const antigos = [0, 1, 2].map(rastreado), novos = antigos.map(p => p.replace('rastreado', 'renomeado'));
  antigos.forEach((p, i) => renameSync(join(r.root, p), join(r.root, novos[i])));
  r.git('add', '-A');
  r.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'renomeia');
  const medir = p => doPedido(r, p, []), deFora = ['README.md', 'package.json', 'src/outro.js'];
  for (const [nome, citou, segunda, status] of [
    ['leu tudo e citou o nome atual', [], faltam => faltam, 'verde'],
    ['não leu os três e citou arquivos de fora do diff', deFora, () => deFora, 'erro'],
  ]) {
    const { resultado, chamadas } = await rodar({ args: { ...ARGS, workspaceRoot: r.root, baseRef: r.base, origemBase: { step5: r.base } }, overrides: {
      'spec:inventario': (_o, _c, p) => ({ qualityInventory: medir(p) }),
      'tdd:portao': () => { r.criar(TESTE, '// caso\n'); return DEFAULTS['tdd:portao'](); },
      'tdd:vermelho': (o, c, p) => ({ ...DEFAULTS['tdd:vermelho'](o, c, p), alteracoes: alteracoesDoPedido(r, p, []) }),
      'tdd:inventario': (_o, _c, p) => ({ qualityInventory: medir(p) }),
      'validar:': (o, _c, p) => ({ ...DEFAULTS['validar:'](o), qualityInventory: medir(p) }),
      'rev:': (o, c, p) => ({ findings: [], arquivosLidos: [...DEFAULTS['rev:'](o, c, p).arquivosLidos.filter(x => !antigos.includes(x)), ...citou] }),
      'recoleta:leitura:': (_o, _c, p) => ({ findings: [], arquivosLidos: segunda(/sem leitura declarada: ([^\n]*)/.exec(p)[1].split(', ')) }),
    } });
    const pedido = chamadas.find(c => c.label === 'recoleta:leitura:rev:corretude:i1')?.prompt ?? '';
    assert.ok(pedido.includes(`sem leitura declarada: ${antigos.join(', ')}\n`), nome + ': ' + (/sem leitura[^\n]*/.exec(pedido)?.[0] ?? 'sem recoleta'));
    assert.equal(resultado.status, status, nome + ': ' + JSON.stringify(resultado.detalhe));
    if (status === 'erro') assert.ok(antigos.every(p => resultado.detalhe.includes(p)), resultado.detalhe);
    rmSync(join(r.root, TESTE));
  }
});

test('Loop bloqueia com a causa quando o registro some antes da Validar ou alteracoes não cabe', async t => {
  const r = repositorio(t), tamanhos = [], medir = p => doPedido(r, p, tamanhos);
  const args = { ...ARGS, workspaceRoot: r.root, baseRef: r.base, origemBase: { step5: r.base } };
  const overrides = {
    'spec:inventario': (_o, _c, p) => ({ qualityInventory: medir(p) }),
    'tdd:portao': () => { r.criar(TESTE, '// caso\n'); return DEFAULTS['tdd:portao'](); },
    'tdd:vermelho': (o, c, p) => ({ ...DEFAULTS['tdd:vermelho'](o, c, p), alteracoes: alteracoesDoPedido(r, p, tamanhos) }),
    'tdd:inventario': (_o, _c, p) => ({ qualityInventory: medir(p) }),
    'validar:': (o, _c, p) => {
      for (const f of readdirSync(r.tmp)) rmSync(join(r.tmp, f));
      return { ...DEFAULTS['validar:'](o), verde: false, falhas: [{ comando: 'npm test', resumo: 'soma errada', natureza: 'funcional', evidencia: 'AssertionError' }], qualityInventory: medir(p) };
    },
  };
  const { resultado } = await rodar({ args, overrides });
  assert.deepEqual([resultado.status, resultado.fase], ['bloqueado', 'Validar']);
  assert.match(resultado.detalhe, /registro dos extras iniciais/);
  assert.match(resultado.acao, /diretório temporário/);
  const erro = 'ERRO: saída de alteracoes com 30310 caracteres passa do limite de 28000 que o agente consegue ler, mesmo resumida';
  const cheio = await rodar({ args, overrides: { ...overrides, 'tdd:vermelho': (o, c, p) => ({ ...DEFAULTS['tdd:vermelho'](o, c, p), alteracoes: { alterados: [], adicionados: [], erro } }) } });
  assert.deepEqual([cheio.resultado.status, cheio.resultado.fase], ['bloqueado', 'TDD']);
  assert.match(cheio.resultado.detalhe, /passa do limite de 28000/);
});

test('Loop bloqueia na Spec nomeando o limite: recusa do script e transcrição vazia', async t => {
  const r = repositorio(t, { rastreados: 0, extras: 0 });
  const recusa = ler(r.spec(Array.from({ length: 400 }, (_, i) => `${pasta}/${i}.js`), '--compacto'));
  const { bloqueio, cedo } = await rodar({ args: ARGS, overrides: {
    'spec:inventario': (_o, _c, p) => ({ qualityInventory: reciboSimulado(p, recusa) }),
  } }).then(x => ({ bloqueio: x.resultado, cedo: x.chamadas }));
  assert.equal(bloqueio.status, 'bloqueado');
  assert.match(bloqueio.detalhe, /passa do limite de 28000/);
  assert.match(bloqueio.acao, /dividir a entrega/);
  assert.ok(!cedo.some(c => c.label === 'tdd:portao'));
  const { resultado, chamadas } = await rodar({ args: ARGS, overrides: {
    'spec:inventario': () => ({ qualityInventory: {} }),
  } });
  assert.equal(resultado.causa, 'historico-inacessivel');
  assert.match(resultado.acao, /saída cortada/);
  assert.ok(!chamadas.some(c => c.label === 'tdd:portao'));
});
