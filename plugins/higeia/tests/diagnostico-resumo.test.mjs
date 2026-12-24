import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computador } from '../scripts/computador.mjs';
import { medirEspaco } from '../scripts/espaco.mjs';
import { filtrar, resumir } from '../scripts/resumo.mjs';

const LIMITE_DO_CLIENTE = 30_000;
const cli = fileURLToPath(new URL('../scripts/diagnostico.mjs', import.meta.url));

function cenario(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'higeia-resumo-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const claude = join(home, 'claude'), codex = join(home, 'codex');
  const put = (path, texto) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, texto); return path; };
  const env = { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: codex, CLAUDE_CONFIG_DIR: claude };
  const rodar = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: home, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const recusar = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: home, env, encoding: 'utf8' });
  return { home, claude, codex, put, rodar, recusar };
}
// Tamanho parecido com o medido na issue: 10 plugins nos dois clientes, descrições longas e homônimas.
function povoar(f) {
  const longa = 'Confere o contrato de aluguel e aponta cláusulas. '.repeat(14);
  const item = (nome, extra = '') => `---\nname: ${nome}\ndescription: ${longa}${extra}\n---\nCorpo de ${nome}.\n`;
  const instalados = {}, catalogo = [];
  for (let p = 0; p < 10; p++) {
    const nome = 'pacote-' + p, claude = join(f.claude, 'plugins/cache/cat', nome, '1.0.0'), codex = join(f.codex, 'plugins/cache/cat', nome, '1.0.0');
    instalados[nome + '@cat'] = [{ scope: 'user', version: '1.0.0', installPath: claude }];
    catalogo.push({ name: nome, source: './plugins/' + nome });
    f.put(join(codex, '.codex-plugin/plugin.json'), JSON.stringify({ name: nome }));
    for (let s = 0; s < 8; s++) for (const base of [claude, codex]) f.put(join(base, `skills/tarefa-${s}/SKILL.md`), item('tarefa-' + s, base));
    for (const s of [0, 1]) f.put(join(claude, `commands/tarefa-${s}.md`), item('tarefa-' + s));
    f.put(join(claude, 'agents/revisor.md'), item('revisor'));
  }
  f.put(join(f.claude, 'plugins/installed_plugins.json'), JSON.stringify({ plugins: instalados }));
  f.put(join(f.claude, 'plugins/known_marketplaces.json'), JSON.stringify({ cat: { source: { source: 'github' }, installLocation: join(f.claude, 'mercado') } }));
  f.put(join(f.claude, 'mercado/.claude-plugin/marketplace.json'), JSON.stringify({ plugins: catalogo }));
  for (let i = 0; i < 80; i++) f.put(join(f.claude, `skills/muda-${i}/SKILL.md`), `# Skill sem cabeçalho ${i}\n`);
  for (const projeto of ['um', 'dois']) mkdirSync(join(f.home, projeto, '.git'), { recursive: true });
}
const somar = lista => lista.reduce((n, x) => n + (x.omitidos ?? 1), 0);

test('o resumo do ambiente cabe na saída do cliente e começa pelas conclusões', t => {
  const f = cenario(t); povoar(f);
  const pedidos = ['--pedido', 'contrato de aluguel', '--pedido', 'exportar legendas'];
  const completo = JSON.parse(f.rodar('ambiente', '--root', join(f.home, 'um'), ...pedidos));
  const texto = f.rodar('ambiente', '--resumo', '--root', join(f.home, 'um'), ...pedidos);
  assert.ok(JSON.stringify(completo, null, 2).length > 200_000); assert.ok(texto.length <= LIMITE_DO_CLIENTE, String(texto.length));
  const resumo = JSON.parse(texto), chaves = Object.keys(resumo);
  assert.deepEqual(chaves.slice(0, 6), ['raiz', 'raizProjeto', 'contagens', 'sobreposicoesPorTipo', 'sobreposicoes', 'limites']);
  assert.ok(!('skills' in resumo) && !('comandos' in resumo) && !('agentes' in resumo));
  assert.deepEqual(resumo.contagens.Claude['plugin registrado'], { skills: 80, comandos: 20, agentes: 10 });
  assert.deepEqual(resumo.contagens.Claude['usuário'], { skills: 80, comandos: 0, agentes: 0 });
  assert.deepEqual(resumo.contagens.Codex['cache de plugin'], { skills: 80, comandos: 0, agentes: 0 });
  assert.equal(resumo.sobreposicoesPorTipo['comando encobre skill'], 20);
  assert.match(resumo.sobreposicoes[0].tipo, /encobre/);
  assert.equal(somar(resumo.sobreposicoes), completo.sobreposicoes.length);
  assert.equal(somar(resumo.limites), completo.limites.length); assert.equal(completo.limites.length, 80);
  assert.deepEqual(resumo.pedidos.map(p => [p.pedido, p.total]), [['contrato de aluguel', 190], ['exportar legendas', 0]]);
  assert.equal(somar(resumo.pedidos[0].correspondencias), resumo.pedidos[0].total);
  assert.ok(resumo.pedidos[0].correspondencias[0].nome.includes(':') && resumo.pedidos[0].correspondencias[0].caminho);
  assert.equal(resumo.espaco.potencialBytes, completo.espaco.potencialBytes);
});

test('o resumo de dois projetos também cabe e mantém um bloco por raiz', t => {
  const f = cenario(t); povoar(f);
  const texto = f.rodar('ambiente', '--resumo', '--root', join(f.home, 'um'), '--root', join(f.home, 'dois'), '--pedido', 'contrato de aluguel');
  assert.ok(texto.length <= LIMITE_DO_CLIENTE, String(texto.length));
  const resumo = JSON.parse(texto);
  assert.deepEqual(resumo.projetos.map(p => p.raiz), [join(f.home, 'um'), join(f.home, 'dois')]);
  assert.ok(resumo.projetos.every(p => p.sobreposicoesPorTipo['comando encobre skill'] === 20 && p.pedidos[0].total > 0));
});

test('com muitos projetos, as listas de dentro encurtam antes de um projeto sair do resumo', t => {
  const f = cenario(t); povoar(f);
  const raizes = Array.from({ length: 6 }, (_, i) => join(f.home, 'projeto-' + i));
  for (const raiz of raizes) mkdirSync(join(raiz, '.git'), { recursive: true });
  const texto = f.rodar('ambiente', '--resumo', ...raizes.flatMap(raiz => ['--root', raiz]));
  assert.ok(texto.length <= LIMITE_DO_CLIENTE, String(texto.length));
  const { projetos } = JSON.parse(texto);
  assert.deepEqual(projetos.map(p => p.raiz), raizes); assert.ok(projetos.every(p => somar(p.sobreposicoes) > 20));
});

test('só falha de leitura torna a medição parcial; aviso sobre a descrição não', t => {
  const f = cenario(t); povoar(f);
  const ler = () => JSON.parse(f.rodar('ambiente', '--root', join(f.home, 'um')));
  const antes = ler(); assert.equal(antes.limites.length, 80); assert.equal(antes.espaco.parcial, false);
  symlinkSync(join(f.home, 'ausente'), join(f.claude, 'skills/quebrada'));
  const depois = ler(); assert.equal(depois.limites.length, 81); assert.equal(depois.espaco.parcial, true);
  assert.deepEqual(depois.espaco.limitesInventario, [{ caminho: join(f.claude, 'skills/quebrada'), erro: 'ENOENT' }]);
});

test('filtrar pelo nome da pasta de um projeto traz os itens dela, não o projeto inteiro', t => {
  const f = cenario(t); povoar(f);
  f.put(join(f.home, 'dois/.claude/skills/propria/SKILL.md'), '---\nname: propria\ndescription: Do projeto.\n---\n');
  const { itens } = JSON.parse(f.rodar('ambiente', '--root', join(f.home, 'um'), '--root', join(f.home, 'dois'), '--filtro', 'dois'));
  assert.ok(itens.some(i => i.nome === 'propria')); assert.ok(itens.every(i => !i.skills));
  // A skill pessoal e o aviso dela estão nos dois projetos e saem uma vez.
  assert.equal(JSON.parse(f.rodar('ambiente', '--root', join(f.home, 'um'), '--root', join(f.home, 'dois'), '--filtro', 'muda 79')).total, 2);
});

test('o filtro devolve os itens completos e avisa quantos ficaram de fora', t => {
  const f = cenario(t); povoar(f);
  f.put(join(f.claude, 'skills/revisao/SKILL.md'), '---\nname: revisao\ndescription: Faz a Revisão jurídica.\n---\n');
  const um = ['ambiente', '--root', join(f.home, 'um')];
  const completo = JSON.parse(f.rodar(...um));
  const achado = JSON.parse(f.rodar(...um, '--filtro', 'REVISAO juridica'));
  assert.equal(achado.total, 1); assert.deepEqual(achado.itens, [completo.skills.find(s => s.nome === 'revisao')]);
  const varios = f.rodar(...um, '--filtro', 'pacote-3@cat', '--filtro', 'nada disso');
  assert.ok(varios.length <= LIMITE_DO_CLIENTE); assert.equal(somar(JSON.parse(varios).itens), JSON.parse(varios).total);
  assert.ok(JSON.parse(varios).total >= 20);
  assert.deepEqual(JSON.parse(f.rodar(...um, '--filtro', 'inexistente')).itens, []);
  for (const args of [['--resumo', '--filtro', 'x'], ['--filtro', '  ']]) {
    const recusa = f.recusar(...um, ...args);
    assert.equal(recusa.status, 1); assert.match(recusa.stderr, /Uso:/);
  }
});

test('a saída completa traz as conclusões antes dos itens e o texto de reversão uma vez', t => {
  const f = cenario(t); povoar(f);
  const texto = f.rodar('ambiente', '--root', join(f.home, 'um'), '--pedido', 'contrato de aluguel');
  const chaves = Object.keys(JSON.parse(texto));
  for (const conclusao of ['sobreposicoes', 'limites', 'pedidos']) assert.ok(chaves.indexOf(conclusao) < chaves.indexOf('skills'), conclusao);
  assert.equal(texto.split('Restaure o valor anterior').length - 1, 2);
});

test('o resumo de resíduos conta as branches de cada repositório e cabe na saída', t => {
  const f = cenario(t);
  const git = (dir, args, input) => execFileSync('git', ['-c', 'user.email=fixture', '-c', 'user.name=Fixture', '-c', 'commit.gpgsign=false', '-C', dir, ...args], { input, encoding: 'utf8' });
  for (let r = 0; r < 5; r++) {
    const repo = join(f.home, 'raiz', 'repositorio-' + r);
    mkdirSync(repo, { recursive: true }); git(repo, ['init', '-q', '-b', 'main']);
    git(repo, ['commit', '-q', '--allow-empty', '-m', 'base']); const base = git(repo, ['rev-parse', 'HEAD']).trim();
    git(repo, ['commit', '-q', '--allow-empty', '-m', 'trabalho']); const pendente = git(repo, ['rev-parse', 'HEAD']).trim();
    git(repo, ['update-ref', '--stdin'], Array.from({ length: 34 }, (_, i) =>
      `create refs/heads/claude/frente-com-nome-comprido-${i} ${i < 20 ? base : pendente}\n`).join(''));
    git(repo, ['update-ref', 'refs/heads/main', base]);
  }
  const args = ['residuos', '--root', join(f.home, 'raiz'), '--base', 'refs/heads/main'];
  assert.ok(f.rodar(...args).length > LIMITE_DO_CLIENTE);
  const texto = f.rodar(...args, '--resumo');
  assert.ok(texto.length <= LIMITE_DO_CLIENTE, String(texto.length));
  const resumo = JSON.parse(texto);
  assert.equal(resumo.repositorios.length, 5);
  for (const repo of resumo.repositorios) {
    assert.deepEqual([repo.branches.total, somar(repo.branches.integradas), somar(repo.branches.pendentes)], [35, 21, 14]);
    assert.equal(repo.worktrees[0].principal, true);
  }
});

test('o resumo do computador mostra os maiores itens e cabe na saída', t => {
  const f = cenario(t);
  for (let i = 0; i < 500; i++) f.put(join(f.home, `Downloads/arquivo com nome comprido número ${i}.zip`), 'x'.repeat(i === 321 ? 90_000 : 10));
  // Pelas funções: o comando só roda no macOS, e um teste pulado no Linux do CI não conta no piso.
  const { raiz, candidatos } = computador({ home: f.home });
  const texto = resumir({ raizes: [raiz], espaco: medirEspaco([raiz], candidatos) }), resumo = JSON.parse(texto);
  assert.ok(texto.length <= LIMITE_DO_CLIENTE, String(texto.length));
  assert.match(resumo.espaco.itens[0].caminho, /número 321\.zip$/);
  assert.equal(somar(resumo.espaco.itens), 500);
});

test('mesmo com listas e textos fora do comum o resumo e o filtro respeitam o teto', () => {
  const muitos = (n, criar) => Array.from({ length: n }, (_, i) => criar(i));
  const enorme = 'á"\\\n'.repeat(1_100);
  const dados = { raiz: enorme.repeat(5), sobreposicoes: [], limites: muitos(600, i => ({ caminho: enorme + i, erro: enorme })), skills: [], comandos: [], agentes: [], plugins: [],
    pedidos: muitos(200, i => ({ pedido: enorme + i, correspondencias: muitos(10, () => ({ tipo: 'skill', runtime: 'Claude', nome: enorme, caminho: enorme })), sobreposicoes: [] })),
    espaco: { itens: muitos(600, i => ({ caminho: enorme, bytes: i })), porVolume: muitos(300, i => ({ id: enorme + i })) } };
  for (const texto of [resumir(dados), filtrar(dados, ['a'])]) { assert.ok(texto.length <= LIMITE_DO_CLIENTE, String(texto.length)); JSON.parse(texto); }
  assert.equal(somar(JSON.parse(resumir(dados)).limites), 600);
  const leve = { ...dados, limites: [], pedidos: [], espaco: undefined }, cem = resumir({ raizes: [], projetos: muitos(100, () => leve) });
  assert.ok(cem.length <= LIMITE_DO_CLIENTE, String(cem.length)); assert.equal(somar(JSON.parse(cem).projetos), 100);
});
