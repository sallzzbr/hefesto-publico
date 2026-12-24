// As expectativas desta suíte foram medidas em 2026-12-23 no Claude Code 2.1.284 (catálogo enviado ao
// modelo e arquivo aberto por nome digitado) e no Codex CLI 0.177.4 (`skills/list`), com perfis falsos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ambiente, compararPedidos } from '../scripts/ambiente.mjs';
import { candidatosAmbiente } from '../scripts/espaco.mjs';

const aberto = 'a confirmar no cliente', bloqueado = 'bloqueado na configuração lida', encoberto = 'encoberto por item de mesmo nome';

function cenario(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'higeia-componentes-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const repo = join(home, 'repo'), claude = join(home, 'claude'), codex = join(home, 'codex');
  mkdirSync(join(repo, '.git'), { recursive: true });
  const put = (path, texto) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, texto); return path; };
  const md = (path, campos, corpo = 'Corpo.') =>
    put(path, `---\n${Object.entries(campos).map(([c, v]) => `${c}: ${v}`).join('\n')}\n---\n${corpo}\n`);
  const skill = (pasta, nome, description = `Use para ${nome}.`, extra = {}) =>
    md(join(pasta, nome, 'SKILL.md'), { name: nome, description, ...extra });
  const mercados = {}, instalados = {};
  // Instala como o cliente: cópia no cache, registro e entrada no catálogo do marketplace.
  function plugin(nome, { manifesto = {}, entrada = {}, mercado = 'cat', tipo = 'github' } = {}) {
    const base = join(claude, 'plugins/cache', mercado, nome, '1.0.0');
    if (manifesto) put(join(base, '.claude-plugin/plugin.json'), JSON.stringify({ name: nome, version: '1.0.0', ...manifesto }));
    else mkdirSync(base, { recursive: true });
    instalados[`${nome}@${mercado}`] = [{ scope: 'user', version: '1.0.0', installPath: base }];
    put(join(claude, 'plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: instalados }));
    if (entrada) {
      const local = join(claude, 'plugins/marketplaces', mercado);
      const m = mercados[mercado] ??= { fonte: { source: { source: tipo }, installLocation: local }, plugins: [] };
      m.plugins.push({ name: nome, source: './plugins/' + nome, ...entrada });
      put(join(local, '.claude-plugin/marketplace.json'), JSON.stringify({ name: mercado, plugins: m.plugins }));
      put(join(claude, 'plugins/known_marketplaces.json'),
        JSON.stringify(Object.fromEntries(Object.entries(mercados).map(([k, v]) => [k, v.fonte]))));
    }
    return base;
  }
  function pluginCodex(nome, manifesto, { pasta = '.codex-plugin' } = {}) {
    const base = join(codex, 'plugins/cache/cat', nome, '1.0.0');
    put(join(base, pasta, 'plugin.json'), JSON.stringify({ name: nome, version: '1.0.0', ...manifesto }));
    return base;
  }
  const ler = (raiz = repo) => ambiente(raiz, { CLAUDE_CONFIG_DIR: claude, CODEX_HOME: codex }, home);
  return { home, repo, claude, codex, put, md, skill, plugin, pluginCodex, ler };
}
const nomes = itens => itens.map(i => i.nome).sort();
const limite = (dados, caminho, erro) => dados.limites.some(l => l.caminho === caminho && erro.test(l.erro));

const frase = 'revisar contrato de aluguel';
const formatos = [
  ['linhas de continuação', 'description: Use when o pedido\n  revisar contrato de aluguel', 'Use when o pedido revisar contrato de aluguel'],
  ['aspas duplas em mais de uma linha', 'description: "Use when o pedido\n  revisar contrato de aluguel"', 'Use when o pedido revisar contrato de aluguel'],
  ['aspas simples em mais de uma linha', "description: 'Copo d''água e\n  revisar contrato de aluguel'", "Copo d'água e revisar contrato de aluguel"],
  ['bloco dobrado com linha em branco', 'description: >-\n  Primeira linha.\n\n  revisar contrato de aluguel', 'Primeira linha. revisar contrato de aluguel'],
  ['bloco literal com linha em branco', 'description: |\n  Primeira linha.\n\n  revisar contrato de aluguel', 'Primeira linha. revisar contrato de aluguel'],
  ['bloco com recuo indicado e comentário', 'description: |2- # nota\n  Primeira linha.\n  revisar contrato de aluguel', 'Primeira linha. revisar contrato de aluguel'],
  ['texto na linha de baixo', 'description:\n  revisar contrato\n  de aluguel', frase],
  ['comentário no fim', 'description: revisar contrato de aluguel # interno', frase],
  ['comentário depois das aspas', 'description: "revisar contrato de aluguel" # interno', frase],
  ['comentário depois das aspas simples', "description: 'revisar contrato de aluguel' # interno", frase],
  ['chave entre aspas e espaço antes dos dois-pontos', '"description" : revisar contrato de aluguel', frase],
  ['escapes de aspas duplas', 'description: "Use \\"revisar contrato de aluguel\\" at\\u00e9 o fim"', 'Use "revisar contrato de aluguel" até o fim'],
  ['dois-pontos na mesma linha', 'description: Use when: revisar contrato de aluguel', 'Use when: revisar contrato de aluguel'],
  ['colchete que não é lista', 'description: [Beta] revisar contrato de aluguel', '[Beta] revisar contrato de aluguel'],
  ['campo aninhado com o mesmo nome', 'metadata:\n  description: outra coisa\ndescription: revisar contrato de aluguel', frase],
  ['campo aninhado em chave com ponto', 'description: revisar contrato de aluguel\nmeta.dados:\n  description: outra coisa', frase],
];
test('a descrição é lida inteira em cada formato que os clientes aceitam', async t => {
  for (const [nome, campo, esperado] of formatos) {
    await t.test(nome, t => {
      const f = cenario(t);
      for (const pasta of [join(f.claude, 'skills'), join(f.codex, 'skills')]) f.put(join(pasta, 'alvo/SKILL.md'), `---\nname: alvo\n${campo}\n---\nCorpo.\n`);
      const dados = f.ler();
      assert.deepEqual(dados.skills.map(s => [s.runtime, s.descricao]).sort(), [['Claude', esperado], ['Codex', esperado]]);
      assert.deepEqual(dados.limites, []);
      assert.equal(compararPedidos(dados.skills, [frase])[0].correspondencias.length, 2);
    });
  }
  await t.test('quebra de linha do Windows e marca BOM', t => {
    const f = cenario(t);
    f.put(join(f.claude, 'skills/alvo/SKILL.md'), '\uFEFF---\r\nname: alvo\r\ndescription: Use when\r\n  revisar contrato de aluguel\r\n---\r\nCorpo.\r\n');
    const dados = f.ler();
    assert.equal(dados.skills[0].descricao, 'Use when revisar contrato de aluguel'); assert.deepEqual(dados.limites, []);
  });
});

test('cabeçalho recuado e cerca com espaço no fim são lidos', t => {
  const f = cenario(t);
  for (const pasta of [join(f.claude, 'skills'), join(f.codex, 'skills')]) {
    f.put(join(pasta, 'cerca/SKILL.md'), '--- \nname: cerca\ndescription: Com espaço.\n--- \nCorpo.\n');
    f.put(join(pasta, 'recuo/SKILL.md'), '---\n  name: recuo\n  description: Com recuo.\n---\nCorpo.\n');
  }
  const dados = f.ler();
  assert.deepEqual(dados.skills.map(s => s.descricao).sort(), ['Com espaço.', 'Com espaço.', 'Com recuo.', 'Com recuo.']); assert.deepEqual(dados.limites, []);
});

test('no Claude, o campo repetido vale pela última linha', t => {
  const f = cenario(t);
  f.put(join(f.claude, 'skills/texto/SKILL.md'), '---\ndescription: primeira\ndescription: segunda\n---\nCorpo.\n');
  f.put(join(f.claude, 'skills/lista/SKILL.md'), '---\ndescription: [a, b]\ndescription: lida depois\n---\nCorpo.\n');
  const dados = f.ler();
  assert.deepEqual(dados.skills.map(s => s.descricao).sort(), ['lida depois', 'segunda']); assert.deepEqual(dados.limites, []);
});

test('when_to_use entra na descrição do Claude; o Codex não usa o campo', t => {
  const f = cenario(t);
  for (const pasta of [join(f.claude, 'skills'), join(f.codex, 'skills')]) {
    f.put(join(pasta, 'alvo/SKILL.md'), '---\nname: alvo\ndescription: Confere textos\nwhen_to_use: |\n  Quando pedir\n\n  revisar contrato de aluguel\n---\nCorpo.\n');
  }
  const achados = compararPedidos(f.ler().skills, [frase])[0].correspondencias;
  assert.deepEqual(achados.map(s => s.runtime), ['Claude']);
  assert.equal(f.ler().skills.find(s => s.runtime === 'Claude').descricao, 'Confere textos - Quando pedir revisar contrato de aluguel');
});

const recusados = [
  ['lista na linha', 'description: [um, dois]'], ['lista em bloco', 'description:\n- um\n- dois'],
  ['mapa', 'description:\n  chave: valor'], ['mapa na linha', 'description: {chave: valor}'],
  ['texto depois das aspas', 'description: "um" e dois'], ['aspas sem fechamento', 'description: "um e dois'],
  ['dois-pontos na continuação', 'description: Use when o pedido\n  tipo: contrato'], ['traço no começo', 'description: - contrato'],
  ['marca do YAML', 'description: !marca contrato'], ['when_to_use em lista', 'when_to_use: [um, dois]'],
];
test('descrição em formato não lido fica nula e aparece nos limites', async t => {
  for (const [nome, campo] of recusados) {
    await t.test(nome, t => {
      const f = cenario(t);
      const path = f.put(join(f.claude, 'skills/alvo/SKILL.md'), `---\nname: alvo\n${campo}\n---\nCorpo.\n`);
      const dados = f.ler();
      assert.equal(dados.skills[0].descricao, null);
      assert.ok(limite(dados, path, /formato/), JSON.stringify(dados.limites));
    });
  }
});

test('sem descrição, o Claude usa a primeira linha do corpo e o Codex recusa a skill', t => {
  const f = cenario(t);
  for (const pasta of [join(f.claude, 'skills'), join(f.codex, 'skills')]) {
    f.put(join(pasta, 'solta/SKILL.md'), '# Revisar contrato de aluguel\n\nOutro parágrafo.\n');
    f.put(join(pasta, 'muda/SKILL.md'), '---\nname: muda\n---\n\nPrimeira linha útil.\n');
  }
  const dados = f.ler();
  const de = (runtime, nome) => dados.skills.find(s => s.runtime === runtime && s.nome === nome);
  assert.equal(de('Claude', 'solta').descricao, 'Revisar contrato de aluguel');
  assert.equal(de('Claude', 'muda').descricao, 'Primeira linha útil.');
  assert.equal(de('Codex', 'solta').descricao, null); assert.equal(de('Codex', 'muda').descricao, null);
  assert.ok(limite(dados, join(f.claude, 'skills/solta/SKILL.md'), /primeira linha do corpo/));
  assert.ok(limite(dados, join(f.codex, 'skills/muda/SKILL.md'), /Codex não carrega/));
  assert.equal(dados.limites.length, 4);
});

test('em plugin, item sem descrição nem when_to_use só abre digitado e não esconde a skill do modelo', t => {
  const f = cenario(t);
  const base = f.plugin('kit');
  const muda = f.put(join(base, 'skills/muda/SKILL.md'), '---\nname: muda\n---\nCorpo da muda.\n');
  f.put(join(base, 'skills/quando/SKILL.md'), '---\nname: quando\nwhen_to_use: ao revisar contrato de aluguel\n---\nCorpo do quando.\n');
  f.skill(join(base, 'skills'), 'definir', 'Fecha o problema.');
  const comando = f.put(join(base, 'commands/definir.md'), 'Abre a definição.\n');
  const dados = f.ler(), de = nome => dados.skills.find(s => s.nome === nome);
  assert.deepEqual([de('muda').descricao, de('muda').gatilhoPorDescricao], [null, 'sem descrição; só abre quando digitado']);
  assert.ok(limite(dados, muda, /só abre a skill quando digitada/));
  assert.deepEqual([de('quando').descricao, de('quando').gatilhoPorDescricao], ['Corpo do quando. - ao revisar contrato de aluguel', aberto]);
  assert.deepEqual([de('definir').gatilhoPorDescricao, de('definir').encobertoPor], [aberto, comando]);
  assert.equal(dados.comandos[0].gatilhoPorDescricao, 'sem descrição; só abre quando digitado');
});

test('dentro de plugin, o comando encobre a skill de mesmo nome e ela deixa de contar como gatilho', t => {
  const f = cenario(t);
  const base = f.plugin('kit');
  const skill = f.skill(join(base, 'skills'), 'definir', 'Fecha o problema do desafio.');
  const comando = f.md(join(base, 'commands/definir.md'), { description: 'Abre a definição.' });
  f.skill(join(base, 'skills'), 'livre', 'Fecha o problema do caixa.');
  const dados = f.ler();
  assert.deepEqual(nomes(dados.comandos), ['definir']); assert.deepEqual(nomes(dados.skills), ['definir', 'livre']);
  const par = dados.sobreposicoes.find(s => /encobre/.test(s.tipo));
  assert.deepEqual(par, { chave: 'Claude/kit@cat:definir', tipo: 'comando encobre skill', caminhos: [comando, skill], vence: comando });
  const escondida = dados.skills.find(s => s.nome === 'definir');
  assert.equal(escondida.gatilhoPorDescricao, encoberto); assert.equal(escondida.encobertoPor, comando);
  const [skills, atalho] = compararPedidos([...dados.skills, ...dados.comandos], ['fecha o problema', 'abre a definição']);
  assert.deepEqual(skills.correspondencias.map(s => [s.nome, s.gatilhoPorDescricao]).sort(), [['definir', encoberto], ['livre', aberto]]);
  assert.deepEqual(skills.sobreposicoes, []);
  assert.deepEqual(atalho.correspondencias.map(s => [s.tipo, s.gatilhoPorDescricao]), [['comando', aberto]]);
});

test('fora de plugin a skill encobre o comando, e o item pessoal encobre o do projeto', t => {
  const f = cenario(t);
  const sub = join(f.repo, 'sub'), perto = join(sub, '.claude'), longe = join(f.repo, '.claude');
  const ata = f.skill(join(longe, 'skills'), 'ata');
  f.md(join(perto, 'commands/ata.md'), { description: 'Comando da subpasta.' });
  const pessoal = f.skill(join(f.claude, 'skills'), 'pauta');
  f.skill(join(perto, 'skills'), 'pauta');
  const comandoPessoal = f.md(join(f.claude, 'commands/nota.md'), { description: 'Pessoal.' });
  f.md(join(longe, 'commands/nota.md'), { description: 'Do projeto.' });
  const proxima = f.skill(join(perto, 'skills'), 'corte');
  f.skill(join(longe, 'skills'), 'corte', 'Corte da raiz.');
  const doCodex = [join(f.codex, 'skills'), join(f.repo, '.agents/skills')].map(pasta => f.skill(pasta, 'pauta'));
  const dados = f.ler(sub);
  const vence = Object.fromEntries(dados.sobreposicoes.filter(s => s.vence).map(s => [s.chave, [s.tipo, s.vence]]));
  assert.deepEqual(vence, {
    'Claude/ata': ['skill encobre comando', ata], 'Claude/pauta': ['skill encobre skill', pessoal],
    'Claude/nota': ['comando encobre comando', comandoPessoal], 'Claude/corte': ['skill encobre skill', proxima],
  });
  const ativos = [...dados.skills, ...dados.comandos].filter(i => i.gatilhoPorDescricao === aberto).map(i => i.caminho).sort();
  assert.deepEqual(ativos, [ata, pessoal, comandoPessoal, proxima, ...doCodex].sort());
});

test('item só manual vence quando digitado, e o modelo ainda recebe a descrição do outro', t => {
  const f = cenario(t);
  const base = f.plugin('kit');
  f.skill(join(base, 'skills'), 'definir', 'Fecha o problema.');
  const manual = f.md(join(base, 'commands/definir.md'), { description: 'Atalho.', 'disable-model-invocation': '"yes"' });
  const dados = f.ler();
  const skill = dados.skills[0];
  assert.equal(dados.comandos[0].gatilhoPorDescricao, bloqueado);
  assert.equal(skill.gatilhoPorDescricao, aberto); assert.equal(skill.encobertoPor, manual);
  assert.equal(dados.sobreposicoes.find(s => s.vence).vence, manual);
});

test('no Claude, o nome que vale para encobrir e para skillOverrides é o da pasta', t => {
  const f = cenario(t);
  const base = f.plugin('kit');
  f.md(join(base, 'skills/pasta-a/SKILL.md'), { name: 'definir', description: 'Outra coisa.' });
  f.md(join(base, 'commands/definir.md'), { description: 'Atalho.' });
  f.md(join(f.claude, 'skills/pasta-b/SKILL.md'), { name: 'exibida', description: 'Por nome.' });
  f.md(join(f.claude, 'commands/desligado.md'), { description: 'Comando desligado.' });
  f.put(join(f.claude, 'settings.json'), JSON.stringify({ skillOverrides: { exibida: 'off', desligado: 'off' } }));
  let dados = f.ler();
  assert.ok(!dados.sobreposicoes.some(s => s.vence));
  const porPasta = () => dados.skills.find(s => s.nome === 'pasta-b');
  assert.equal(porPasta().gatilhoPorDescricao, aberto); assert.equal(porPasta().nomeDeclarado, 'exibida');
  assert.equal(dados.comandos.find(c => c.nome === 'desligado').gatilhoPorDescricao, bloqueado);
  f.put(join(f.claude, 'settings.json'), JSON.stringify({ skillOverrides: { 'pasta-b': 'off' } }));
  dados = f.ler();
  assert.equal(porPasta().gatilhoPorDescricao, bloqueado);
});

test('agente não disputa pedido com skill, e só arquivo .md vira comando', t => {
  const f = cenario(t);
  f.skill(join(f.claude, 'skills'), 'contrato', 'Use para revisar contrato de aluguel.');
  f.md(join(f.claude, 'agents/jurista.md'), { name: 'jurista', description: 'Sabe revisar contrato de aluguel.' });
  f.put(join(f.claude, 'commands/nota.txt'), 'revisar contrato de aluguel'); f.put(join(f.claude, 'commands/ATA.MD'), 'revisar contrato de aluguel');
  const dados = f.ler(), [pedido] = compararPedidos([...dados.skills, ...dados.comandos, ...dados.agentes], [frase]);
  assert.deepEqual(pedido.correspondencias.map(c => c.tipo).sort(), ['agente', 'skill']); assert.deepEqual(pedido.sobreposicoes, []);
  assert.deepEqual(dados.comandos, []);
});

test('plugin instalado para outro projeto fica na lista de plugins, sem entrar nos itens deste', t => {
  const f = cenario(t);
  const base = f.plugin('vizinho');
  f.skill(join(base, 'skills'), 'alheia'); f.md(join(base, 'commands/alheio.md'), { description: 'x' });
  f.put(join(f.claude, 'plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: {
    'vizinho@cat': [{ scope: 'project', version: '1.0.0', installPath: base, projectPath: join(f.home, 'outro') }] } }));
  const dados = f.ler();
  assert.deepEqual(dados.plugins.map(p => p.estado), ['outro projeto']);
  assert.deepEqual([dados.skills, dados.comandos], [[], []]);
});

test('comandos e agentes de plugin, usuário e projeto entram no inventário', t => {
  const f = cenario(t);
  const base = f.plugin('kit'), projeto = join(f.repo, '.claude');
  f.md(join(base, 'commands/frente/abrir.md'), { description: 'Abre.', when_to_use: 'ao começar o dia' });
  f.put(join(projeto, 'commands/ata.md'), '# Registrar a ata\n\nPassos.\n');
  f.md(join(f.claude, 'commands/pessoal.md'), { description: 'Pessoal.' });
  f.md(join(base, 'agents/time/revisor.md'), { name: 'revisor', description: 'Revisa.' });
  const guia = f.put(join(base, 'agents/LEIAME.md'), '# Como usar os agentes\n');
  const vence = f.md(join(projeto, 'agents/time/ata.md'), { name: 'ata', description: 'Agente do projeto,\n  em duas linhas.' });
  f.md(join(f.claude, 'agents/ata.md'), { name: 'ata', description: 'Agente pessoal.' });
  f.put(join(projeto, 'agents/README.md'), '# Como usar\n');
  const semNome = f.md(join(projeto, 'agents/anonimo.md'), { description: 'Sem nome.' });
  const mudo = f.md(join(projeto, 'agents/mudo.md'), { name: 'mudo', description: '' });
  f.md(join(projeto, 'commands/pasta/SKILL.md'), { name: 'outro', description: 'Skill dentro de commands.' });
  const dados = f.ler();
  assert.deepEqual(dados.comandos.map(c => [c.origem, c.plugin, c.nome, c.descricao]).sort(), [
    ['plugin registrado', 'kit@cat', 'frente:abrir', 'Abre. - ao começar o dia'],
    ['projeto', null, 'ata', 'Registrar a ata'], ['projeto', null, 'pasta', 'Skill dentro de commands.'], ['usuário', null, 'pessoal', 'Pessoal.'],
  ]);
  assert.deepEqual(dados.agentes.map(a => [a.origem, a.nome, a.descricao]).sort(), [
    ['plugin registrado', 'LEIAME', null], ['plugin registrado', 'time:revisor', 'Revisa.'], ['projeto', 'ata', 'Agente do projeto, em duas linhas.'], ['usuário', 'ata', 'Agente pessoal.'],
  ]);
  const par = dados.sobreposicoes.find(s => s.vence);
  assert.equal(par.tipo, 'agente encobre agente'); assert.equal(par.vence, vence);
  assert.ok(limite(dados, semNome, /agente sem name/)); assert.ok(limite(dados, mudo, /agente sem name/));
  assert.ok(limite(dados, guia, /texto genérico/)); assert.equal(dados.limites.length, 3);
});

test('o campo skills do plugin.json soma à pasta padrão e aceita a pasta da própria skill', t => {
  const f = cenario(t);
  const base = f.plugin('soma', { manifesto: { skills: ['./extras', './um/roteiro', './skills/base'] } });
  f.skill(join(base, 'skills'), 'base'); f.skill(join(base, 'extras'), 'pauta'); f.skill(join(base, 'um'), 'roteiro'); f.skill(join(base, 'um'), 'vizinha');
  const dados = f.ler();
  assert.deepEqual(nomes(dados.skills), ['base', 'pauta', 'roteiro']);
  assert.deepEqual(dados.sobreposicoes, []); assert.deepEqual(dados.limites, []);
});

test('o SKILL.md da raiz só vale sem pasta skills e sem caminho declarado', t => {
  const f = cenario(t);
  f.md(join(f.plugin('sozinha'), 'SKILL.md'), { name: 'da-raiz', description: 'Raiz.' });
  const comPasta = f.plugin('pasta'); f.md(join(comPasta, 'SKILL.md'), { name: 'ignorada', description: 'Raiz.' }); f.skill(join(comPasta, 'skills'), 'normal');
  const declara = f.plugin('declara', { manifesto: { skills: './extras' } });
  f.md(join(declara, 'SKILL.md'), { name: 'ignorada', description: 'Raiz.' }); f.skill(join(declara, 'extras'), 'extra');
  const ponto = f.plugin('ponto', { manifesto: { skills: './' } });
  f.md(join(ponto, 'SKILL.md'), { name: 'declarada', description: 'Raiz.' }); f.skill(join(ponto, 'skills'), 'junto');
  assert.deepEqual(f.ler().skills.map(s => s.plugin.split('@')[0] + ':' + s.nome).sort(),
    ['declara:extra', 'pasta:normal', 'ponto:declarada', 'ponto:junto', 'sozinha:da-raiz']);
});

test('a lista skills da entrada do marketplace não desliga o SKILL.md da raiz', t => {
  const f = cenario(t);
  const base = f.plugin('kit', { entrada: { skills: ['./extras'] } });
  f.md(join(base, 'SKILL.md'), { name: 'da-raiz', description: 'Raiz.' }); f.skill(join(base, 'extras'), 'extra');
  assert.deepEqual(nomes(f.ler().skills), ['da-raiz', 'extra']);
});

test('um SKILL.md solto em skills: no plugin do Claude é a única skill; no projeto não vale; o Codex lê tudo', t => {
  const f = cenario(t);
  const solto = pasta => { f.md(join(pasta, 'SKILL.md'), { name: 'solta', description: 'Solta.' }); f.skill(pasta, 'normal'); f.skill(join(pasta, 'normal'), 'dentro'); };
  const base = f.plugin('kit');
  solto(join(base, 'skills'));
  let dados = f.ler();
  assert.deepEqual(nomes(dados.skills), ['solta']); assert.deepEqual(dados.limites, []);
  rmSync(join(f.claude, 'plugins'), { recursive: true });
  solto(join(f.repo, '.claude/skills'));
  dados = f.ler();
  assert.deepEqual(nomes(dados.skills), ['normal']); assert.ok(limite(dados, join(f.repo, '.claude/skills/SKILL.md'), /um nível/));
  rmSync(join(f.repo, '.claude'), { recursive: true });
  solto(join(f.codex, 'skills')); solto(join(f.pluginCodex('kit', {}), 'skills'));
  dados = f.ler();
  assert.deepEqual(nomes(dados.skills), ['dentro', 'dentro', 'normal', 'normal', 'solta', 'solta']); assert.deepEqual(dados.limites, []);
});

test('o Codex desce seis pastas, e o que está abaixo disso não vira falha de leitura', t => {
  const f = cenario(t);
  f.skill(join(f.codex, 'skills/1/2/3/4/5'), 'sexta'); f.skill(join(f.codex, 'skills/1/2/3/4/5/sexta'), 'setima');
  const dados = f.ler();
  assert.deepEqual(nomes(dados.skills), ['sexta']); assert.deepEqual(dados.limites, []);
});

test('com ./ declarado e sem SKILL.md na raiz, as pastas da raiz contam como skills', t => {
  const f = cenario(t);
  const declara = f.plugin('declara', { manifesto: { skills: ['./', './mais'] } });
  f.skill(declara, 'solta'); f.skill(join(declara, 'skills'), 'padrao'); f.skill(join(declara, 'mais'), 'outra');
  const cala = f.plugin('cala'); f.skill(cala, 'solta'); f.skill(join(cala, 'exemplos'), 'fundo');
  const dados = f.ler();
  assert.deepEqual(dados.skills.map(s => s.plugin.split('@')[0] + ':' + s.nome).sort(), ['declara:outra', 'declara:padrao', 'declara:solta']);
  assert.deepEqual(dados.limites, []);
});

test('a entrada do marketplace na raiz restringe as skills e não inventa cópias a recuperar', t => {
  const f = cenario(t);
  for (const [nome, lista] of [['docs', ['a', 'b']], ['exemplos', ['c', 'd']]]) {
    const base = f.plugin(nome, { manifesto: null, entrada: { source: './', strict: false, skills: lista.map(s => './skills/' + s) } });
    for (const s of ['a', 'b', 'c', 'd']) f.skill(join(base, 'skills'), s);
    f.md(join(base, 'commands/comum.md'), { description: 'Comando da raiz.' });
  }
  const dados = f.ler();
  assert.deepEqual(dados.skills.map(s => s.plugin.split('@')[0] + ':' + s.nome).sort(), ['docs:a', 'docs:b', 'exemplos:c', 'exemplos:d']);
  assert.deepEqual(dados.sobreposicoes, []); assert.deepEqual(candidatosAmbiente(dados), []);
  assert.equal(dados.comandos.length, 2);
});

test('fora da raiz, a entrada do marketplace soma skills, comandos e agentes', t => {
  const f = cenario(t);
  const base = f.plugin('kit', { entrada: { skills: ['./extras'], commands: './outros', agents: ['./mais/az.md'] } });
  f.skill(join(base, 'skills'), 'normal'); f.skill(join(base, 'extras'), 'daentrada');
  f.md(join(base, 'commands/padrao.md'), { description: 'p' }); f.md(join(base, 'outros/novo.md'), { description: 'n' });
  f.md(join(base, 'agents/ay.md'), { name: 'ay', description: 'y' }); f.md(join(base, 'mais/az.md'), { name: 'az', description: 'z' });
  const dados = f.ler();
  assert.deepEqual([nomes(dados.skills), nomes(dados.comandos), nomes(dados.agentes)], [['daentrada', 'normal'], ['novo', 'padrao'], ['ay', 'az']]);
});

test('commands e agents do plugin.json substituem a pasta padrão', t => {
  const f = cenario(t);
  const base = f.plugin('kit', { manifesto: { commands: ['./meus/extra.md'], agents: ['./meus/ag.md'] } });
  f.md(join(base, 'commands/padrao.md'), { description: 'p' }); f.md(join(base, 'meus/extra.md'), { description: 'e' });
  f.md(join(base, 'agents/padrao.md'), { name: 'padrao', description: 'p' }); f.md(join(base, 'meus/ag.md'), { name: 'ag', description: 'a' });
  const dados = f.ler();
  assert.deepEqual([nomes(dados.comandos), nomes(dados.agentes)], [['extra'], ['ag']]);
});

test('o que o manifesto declara e o coletor não lê aparece nos limites', t => {
  const f = cenario(t);
  const mapa = f.plugin('mapa', { manifesto: { commands: { sobre: { source: './doc.md' } } } });
  const sumiu = f.plugin('sumiu', { manifesto: { skills: ['./nada', './../fora'] } });
  f.skill(join(sumiu, 'skills'), 'ok'); f.skill(join(dirname(sumiu), 'fora'), 'vizinho');
  f.plugin('orfao', { entrada: null, mercado: 'removido' });
  const local = f.plugin('emteste', { mercado: 'dev', tipo: 'directory' });
  f.skill(join(local, 'skills'), 'viva');
  const funda = f.skill(join(sumiu, 'skills/colecao'), 'dentro');
  const dados = f.ler();
  const manifesto = base => join(base, '.claude-plugin/plugin.json');
  assert.ok(limite(dados, manifesto(mapa), /commands.*mapa/)); assert.ok(limite(dados, manifesto(sumiu), /\.\/nada.*não existe/));
  assert.ok(limite(dados, manifesto(sumiu), /\.\.\/fora.*fora do plugin/));
  assert.ok(limite(dados, join(f.claude, 'plugins/known_marketplaces.json'), /removido/));
  assert.ok(limite(dados, join(f.claude, 'plugins/marketplaces/dev'), /pasta local/));
  assert.ok(limite(dados, funda, /um nível/));
  assert.deepEqual(nomes(dados.skills), ['ok', 'viva']); assert.equal(dados.limites.length, 6);
});

test('manifesto que o Claude recusa tira o plugin inteiro do inventário e aparece nos limites', async t => {
  const recusados = { 'agents com pasta': { agents: './agents' }, 'agents com pasta na lista': { agents: ['./agents/ag.md', './agents'] }, 'agents em mapa': { agents: { ag: './agents/ag.md' } },
    'commands sem ./': { commands: 'commands' }, 'skills sem ./': { skills: ['./skills', 'extras'] }, 'skills fora da pasta': { skills: '../extras' }, 'skills nula': { skills: null }, 'sem nome': { name: undefined } };
  for (const [nome, manifesto] of Object.entries(recusados)) {
    await t.test(nome, t => {
      const f = cenario(t), base = f.plugin('kit', { manifesto });
      f.skill(join(base, 'skills'), 'normal'); f.skill(join(base, 'extras'), 'extra');
      f.md(join(base, 'commands/abrir.md'), { description: 'c' }); f.md(join(base, 'agents/ag.md'), { name: 'ag', description: 'a' });
      const dados = f.ler();
      assert.deepEqual([dados.skills, dados.comandos, dados.agentes], [[], [], []]);
      assert.ok(limite(dados, join(base, '.claude-plugin/plugin.json'), /recusa o plugin inteiro/)); assert.equal(dados.limites.length, 1);
    });
  }
});

test('na entrada do marketplace, o caminho fora do formato é ignorado e o plugin continua', t => {
  const f = cenario(t), base = f.plugin('kit', { entrada: { skills: 'extras', agents: './meus' } });
  f.skill(join(base, 'skills'), 'normal'); f.skill(join(base, 'extras'), 'extra'); f.md(join(base, 'meus/ag.md'), { name: 'ag', description: 'a' });
  const dados = f.ler(), catalogo = join(f.claude, 'plugins/marketplaces/cat/.claude-plugin/marketplace.json');
  assert.deepEqual([nomes(dados.skills), dados.agentes], [['normal'], []]);
  assert.ok(limite(dados, catalogo, /skills: extras ignorado pelo Claude/)); assert.ok(limite(dados, catalogo, /agents: \.\/meus ignorado pelo Claude/));
});

test('pasta de skills com plugin.json é um plugin, e o SKILL.md da raiz dela segue como skill comum', t => {
  const f = cenario(t), pessoais = join(f.claude, 'skills');
  const pasta = (nome, manifesto = {}, onde = pessoais) => {
    f.put(join(onde, nome, '.claude-plugin/plugin.json'), typeof manifesto === 'string' ? manifesto : JSON.stringify({ name: nome, version: '1.0.0', ...manifesto }));
    return join(onde, nome);
  };
  const meu = pasta('minha-pasta', { name: 'meu' });
  f.skill(join(meu, 'skills'), 'roteiro'); f.md(join(meu, 'commands/roteiro.md'), { description: 'Comando.' }); f.md(join(meu, 'agents/revisor.md'), { name: 'revisor', description: 'Agente.' });
  const raiz = pasta('com-raiz'); f.md(join(raiz, 'SKILL.md'), { name: 'outro', description: 'Raiz.' }); f.skill(join(raiz, 'skills'), 'interna');
  f.md(join(pasta('so-raiz'), 'SKILL.md'), { name: 'outro', description: 'Raiz.' });
  f.skill(join(pasta('desligado'), 'skills'), 'parada'); f.put(join(f.claude, 'settings.json'), JSON.stringify({ enabledPlugins: { 'desligado@skills-dir': false } }));
  const quebrado = pasta('quebrado', '{ "name": '); f.md(join(quebrado, 'SKILL.md'), { name: 'outro', description: 'Raiz.' }); f.skill(join(quebrado, 'skills'), 'sumida');
  const dados = f.ler(), itens = lista => lista.map(i => [i.plugin, i.nome]).sort();
  assert.deepEqual(itens(dados.skills), [[null, 'com-raiz'], [null, 'quebrado'], [null, 'so-raiz'], ['com-raiz@skills-dir', 'interna'], ['desligado@skills-dir', 'parada'], ['meu@skills-dir', 'roteiro']].sort());
  assert.deepEqual([itens(dados.comandos), itens(dados.agentes)], [[['meu@skills-dir', 'roteiro']], [['meu@skills-dir', 'revisor']]]);
  assert.deepEqual(dados.plugins.map(p => [p.id, p.estado]).sort(), [['com-raiz@skills-dir', 'habilitado por padrão'], ['desligado@skills-dir', 'desabilitado na configuração lida'],
    ['meu@skills-dir', 'habilitado por padrão'], ['so-raiz@skills-dir', 'habilitado por padrão']]);
  assert.equal(dados.skills.find(s => s.nome === 'parada').gatilhoPorDescricao, bloqueado);
  assert.equal(dados.sobreposicoes.find(s => s.vence).vence, join(meu, 'commands/roteiro.md'));
  assert.ok(dados.limites.every(l => l.caminho === join(quebrado, '.claude-plugin/plugin.json')), JSON.stringify(dados.limites));
  assert.ok(limite(dados, join(quebrado, '.claude-plugin/plugin.json'), /recusa o plugin inteiro/));
});

test('plugin em pasta de skills do projeto só vale na pasta da sessão e perde para o pessoal de mesmo nome', t => {
  const f = cenario(t), projeto = join(f.repo, '.claude/skills'), manifesto = (onde, name) => f.put(join(onde, '.claude-plugin/plugin.json'), JSON.stringify({ name }));
  const [doProjeto, repetido, pessoal] = [manifesto(join(projeto, 'pd'), 'pd'), manifesto(join(projeto, 'pr'), 'pr'), manifesto(join(f.claude, 'skills/pr'), 'pr')];
  f.skill(join(projeto, 'pd/skills'), 'daqui'); f.skill(join(projeto, 'pr/skills'), 'repetida'); f.skill(join(f.claude, 'skills/pr/skills'), 'pessoal');
  let dados = f.ler();
  assert.deepEqual(nomes(dados.skills), ['daqui', 'pessoal']);
  assert.ok(limite(dados, doProjeto, /confiável/)); assert.ok(limite(dados, repetido, /mesmo nome/)); assert.ok(!limite(dados, pessoal, /./));
  mkdirSync(join(f.repo, 'app'));
  dados = f.ler(join(f.repo, 'app'));
  assert.deepEqual(nomes(dados.skills), ['pessoal']); assert.ok(limite(dados, doProjeto, /sessão aberta em/));
});

test('a cópia no cache é a candidata a sair, não o plugin guardado na pasta de skills', t => {
  const f = cenario(t), base = f.plugin('kit'), meu = join(f.claude, 'skills/kit');
  f.put(join(meu, '.claude-plugin/plugin.json'), JSON.stringify({ name: 'kit' }));
  const copia = f.skill(join(base, 'skills'), 'ata'); f.skill(join(meu, 'skills'), 'ata');
  assert.deepEqual(candidatosAmbiente(f.ler()).map(c => c.caminho), [copia]);
});

test('no Codex, o campo skills substitui a pasta padrão e o manifesto Claude serve de reserva', t => {
  const f = cenario(t);
  const casos = [
    ['padrao', {}, ['base']], ['outra', { skills: './extras/' }, ['extra']], ['duas', { skills: ['./skills/', './extras/'] }, ['base', 'extra']],
    ['direta', { skills: './extras/extra' }, ['extra']], ['reserva', { skills: './extras' }, ['extra'], { pasta: '.claude-plugin' }],
    ['invalida', { skills: 'extras' }, ['base']], ['fora', { skills: '../outra' }, ['base']], ['ponto', { skills: './' }, ['base']],
    ['mista', { skills: ['./extras/', '../outra'] }, ['extra']], ['vazia', { skills: './nada' }, []],
  ];
  for (const [nome, manifesto, , opcoes] of casos) {
    const base = f.pluginCodex(nome, manifesto, opcoes);
    f.skill(join(base, 'skills'), 'base'); f.skill(join(base, 'extras'), 'extra'); f.md(join(base, 'SKILL.md'), { name: 'raiz', description: 'r' });
  }
  f.skill(join(f.pluginCodex('funda', {}), 'skills/colecao'), 'dentro');
  const dados = f.ler();
  const de = nome => nomes(dados.skills.filter(s => s.plugin === nome + '@cat'));
  for (const [nome, , esperado] of casos) assert.deepEqual(de(nome), esperado, nome);
  assert.deepEqual(de('funda'), ['dentro']);
  const ignorados = dados.limites.filter(l => /ignorado pelo Codex/.test(l.erro)).map(l => l.caminho.split('/').at(-4)).sort();
  assert.deepEqual(ignorados, ['fora', 'invalida', 'mista', 'ponto']);
});

test('prompts e agentes do Codex ficam fora do inventário com aviso', t => {
  const f = cenario(t);
  f.md(join(f.codex, 'prompts/antigo.md'), { description: 'x' }); f.put(join(f.repo, '.codex/agents/revisor.toml'), 'name = "revisor"\n');
  const dados = f.ler();
  assert.ok(limite(dados, join(f.codex, 'prompts'), /fora do inventário/)); assert.ok(limite(dados, join(f.repo, '.codex/agents'), /fora do inventário/));
});

test('links simbólicos de skill e de comando seguem no inventário', { skip: process.platform === 'win32' }, t => {
  const f = cenario(t);
  f.skill(join(f.home, 'fora'), 'ligada'); f.md(join(f.home, 'fora/atalho.md'), { description: 'Por link.' });
  mkdirSync(join(f.claude, 'skills'), { recursive: true }); mkdirSync(join(f.claude, 'commands'), { recursive: true });
  symlinkSync(join(f.home, 'fora/ligada'), join(f.claude, 'skills/ligada')); symlinkSync(join(f.home, 'fora/atalho.md'), join(f.claude, 'commands/atalho.md'));
  symlinkSync(join(f.home, 'sumiu.md'), join(f.claude, 'commands/quebrado.md'));
  const dados = f.ler();
  assert.deepEqual([nomes(dados.skills), nomes(dados.comandos)], [['ligada'], ['atalho']]);
  assert.ok(limite(dados, join(f.claude, 'commands/quebrado.md'), /ENOENT/));
  symlinkSync(join(f.claude, 'skills'), join(f.home, 'atalho')); mkdirSync(join(f.repo, '.claude'));
  symlinkSync(join(f.home, 'atalho'), join(f.repo, '.claude/skills'));
  const duplo = f.ler();
  assert.deepEqual(nomes(duplo.skills), ['ligada', 'ligada']); assert.ok(duplo.skills.every(s => s.gatilhoPorDescricao === aberto && !s.encobertoPor));
  assert.deepEqual(duplo.sobreposicoes.map(s => s.tipo), ['mesmo arquivo por mais de um caminho']);
});
