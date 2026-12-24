// Manifestos e frontmatter — a metade do validar.mjs que o mutation testing mostrou sem teste.
//
// Baseline 2026-07-28: 818 de 1154 mutantes sobreviviam. Os 23 testes existentes cobriam só
// paths de domínio, cláusula de resolução e inventários; `frontmatter()`, semver, `source`,
// `--plugin`, marketplace ausente e plugin fora do manifesto nunca tinham visto um teste. Cada
// caso aqui é uma mutação que antes passava verde.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const executarCli = globalThis.executarCliMutacao ?? spawnSync;

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const VALIDATOR = resolve(TEST_DIR, '..', 'skills', 'validar-plugin', 'scripts', 'validar.mjs');

const DESCRICAO_OK = 'description: "Write demo behavior for tests. Use when you need a fixture that routes correctly and validates."';
const SKILL_OK = ['---', 'name: observe', DESCRICAO_OK, '---', '', '# Demo', '', 'Corpo sem paths de domínio.', ''].join('\n');

function marketplace(extra = {}) {
  return JSON.stringify({
    name: 'demo-marketplace',
    owner: { name: 'Demo' },
    metadata: { version: '0.1.0' },
    plugins: [{ name: 'demo', source: './plugins/demo', description: 'Demo plugin.', version: '0.1.0', category: 'test', tags: ['test'], ...extra }],
  }, null, 2);
}

function pluginJson(version = '0.1.0') {
  return JSON.stringify({
    name: 'demo', version, description: 'Demo plugin.',
    author: { name: 'Demo', url: 'https://example.com' }, license: 'MIT', keywords: ['demo'],
    homepage: 'https://example.com', repository: 'https://example.com/repo',
  }, null, 2);
}

function fixture(files, args = [], preparar) {
  const rootDir = mkdtempSync(resolve(tmpdir(), 'hefesto-manifestos-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const abs = resolve(rootDir, rel);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, content, 'utf8');
    }
    preparar?.(rootDir);
    const r = executarCli(process.execPath, [VALIDATOR, rootDir, ...args], { encoding: 'utf8' });
    return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
}

const BASE = {
  '.claude-plugin/marketplace.json': marketplace(),
  'plugins/demo/.claude-plugin/plugin.json': pluginJson(),
  'plugins/demo/skills/observe/SKILL.md': SKILL_OK,
};

test('fixture base passa limpa: 0 erros, 0 avisos', () => {
  const r = fixture(BASE);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /0 erro\(s\), 0 aviso\(s\)/);
});

test('sem marketplace.json em nenhum ancestral: erro fatal, exit 1', () => {
  const r = fixture({ 'README.md': '# nada' });
  assert.equal(r.status, 1);
  assert.match(r.out, /nenhum \.claude-plugin\/marketplace\.json encontrado/);
});

test('--plugin sem nome é erro de uso, não plugin chamado "--algo"', () => {
  const r = fixture(BASE, ['--plugin']);
  assert.equal(r.status, 1);
  assert.match(r.out, /--plugin requer um nome/);
});

test('--plugin com nome que não está no marketplace reprova', () => {
  const r = fixture(BASE, ['--plugin', 'fantasma']);
  assert.equal(r.status, 1);
  assert.match(r.out, /plugin "fantasma" não está no marketplace\.json/);
});

test('metadata.version fora de X.Y.Z é erro', () => {
  const r = fixture({ ...BASE, '.claude-plugin/marketplace.json': marketplace().replace('"version": "0.1.0"\n  },', '"version": "1.0"\n  },') });
  assert.equal(r.status, 1);
  assert.match(r.out, /metadata\.version "1\.0" não é semver/);
});

test('source "." não é spec-válido: exige string relativa "./..."', () => {
  const r = fixture({ ...BASE, '.claude-plugin/marketplace.json': marketplace({ source: '.' }) });
  assert.equal(r.status, 1);
  assert.match(r.out, /source deve ser string relativa/);
});

test('source com ".." não pode escapar da raiz do marketplace', () => {
  const r = fixture({ ...BASE, '.claude-plugin/marketplace.json': marketplace({ source: './plugins/../plugins/demo' }) });
  assert.equal(r.status, 1);
  assert.match(r.out, /não pode escapar da raiz/);
});

test('version do plugin.json dessincronizada da entrada do marketplace é erro', () => {
  const r = fixture({ ...BASE, 'plugins/demo/.claude-plugin/plugin.json': pluginJson('0.2.0') });
  assert.equal(r.status, 1);
  assert.match(r.out, /version 0\.2\.0 dessincronizada do marketplace\.json \(0\.1\.0\)/);
});

test('entrada do marketplace sem version, e version não semver no plugin.json, são erros distintos', () => {
  const semVersao = JSON.parse(marketplace());
  delete semVersao.plugins[0].version;
  const r1 = fixture({ ...BASE, '.claude-plugin/marketplace.json': JSON.stringify(semVersao) });
  assert.equal(r1.status, 1);
  assert.match(r1.out, /entrada sem version/);
  const r2 = fixture({ ...BASE, 'plugins/demo/.claude-plugin/plugin.json': pluginJson('v1') });
  assert.equal(r2.status, 1);
  assert.match(r2.out, /version "v1" não é semver/);
});

test('plugin.json com name diferente da entrada, e plugin.json inválido, são erros', () => {
  const r1 = fixture({ ...BASE, 'plugins/demo/.claude-plugin/plugin.json': pluginJson().replace('"name": "demo"', '"name": "outro"') });
  assert.equal(r1.status, 1);
  assert.match(r1.out, /name "outro" difere da entrada do marketplace "demo"/);
  const r2 = fixture({ ...BASE, 'plugins/demo/.claude-plugin/plugin.json': '{ nope' });
  assert.equal(r2.status, 1);
  assert.match(r2.out, /JSON inválido/);
});

test('SKILL.md sem frontmatter, sem fecho, e sem description são três erros nomeados', () => {
  const casos = [
    ['# Sem frontmatter\n', /sem frontmatter/],
    ['---\ndescription: "x"\n\n# nunca fecha\n', /frontmatter não fechado/],
    ['---\nname: observe\n---\n', /frontmatter sem campo description/],
  ];
  for (const [conteudo, esperado] of casos) {
    const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': conteudo });
    assert.equal(r.status, 1, conteudo);
    assert.match(r.out, esperado);
  }
});

test('fecho do frontmatter precisa ser uma linha só com ---, não "---qualquer-coisa"', () => {
  const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': '---\ndescription: "x"\n---texto\n' });
  assert.equal(r.status, 1);
  assert.match(r.out, /frontmatter não fechado/);
});

test('description que é só comentário YAML conta como vazia', () => {
  const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': '---\ndescription: # TODO\n---\n' });
  assert.equal(r.status, 1);
  assert.match(r.out, /description vazia/);
});

test('description sem espaço depois dos dois-pontos não é o campo description (YAML exige o espaço)', () => {
  const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': '---\nname: observe\ndescription:Write demo behavior for tests. Use when you need a fixture.\n---\n' });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /frontmatter sem campo description/);
});

test('name sem espaço depois dos dois-pontos não conta como name', () => {
  const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': `---\nname:observe\n${DESCRICAO_OK}\n---\n` });
  assert.notEqual(r.status, 0);
  assert.match(r.out, /name/);
});

test('description com um espaço, com tab e em bloco (description: seguido de >) seguem aceitas', () => {
  for (const linha of [DESCRICAO_OK, DESCRICAO_OK.replace('description: ', 'description:\t')]) {
    const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': `---\nname: observe\n${linha}\n---\n` });
    assert.equal(r.status, 0, r.out);
  }
  const bloco = '---\nname: observe\ndescription: >-\n  Write demo behavior for tests. Use when you need a fixture that routes correctly and validates.\n---\n';
  assert.equal(fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': bloco }).status, 0);
});

test('description em scalar multilinha (>) junta só as linhas indentadas contíguas', () => {
  const skill = [
    '---',
    'name: observe',
    'description: >-',
    '  Use quando o usuário pedir a fixture de teste, rodar a validação de manifesto,',
    '  ou conferir o frontmatter multilinha — três gatilhos concretos.',
    'allowed-tools: Read',
    '---',
    '',
  ].join('\n');
  const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': skill });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /0 erro\(s\), 0 aviso\(s\)/);
});

test('scalar multilinha sem conteúdo indentado é description vazia', () => {
  const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': '---\ndescription: >\nallowed-tools: Read\n---\n' });
  assert.equal(r.status, 1);
  assert.match(r.out, /description vazia/);
});

test('description acima de 1024 chars é erro; abaixo de 60 é aviso (não erro)', () => {
  const longa = `---\ndescription: "${'Use when '.repeat(120)}"\n---\n`;
  const r1 = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': longa });
  assert.equal(r1.status, 1);
  assert.match(r1.out, /description com \d+ chars \(máx 1024\)/);
  const curta = '---\nname: observe\ndescription: "Write demo."\n---\n';
  const r2 = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': curta });
  assert.equal(r2.status, 0, r2.out);
  assert.match(r2.out, /AVISO .*description curta \(11 chars\)/);
});

test('diretório de skill sem SKILL.md é erro; arquivo solto em skills/ é aviso', () => {
  const r1 = fixture({ ...BASE, 'plugins/demo/skills/vazia/notas.md': '# sem SKILL.md' });
  assert.equal(r1.status, 1);
  assert.match(r1.out, /diretório de skill sem SKILL\.md/);
  const r2 = fixture({ ...BASE, 'plugins/demo/skills/solto.md': '# solto' });
  assert.equal(r2.status, 0, r2.out);
  assert.match(r2.out, /arquivo solto em skills\//);
});

test('command e agent sem frontmatter válido são erros', () => {
  const r = fixture({ ...BASE, 'plugins/demo/commands/demo.md': '# /demo sem frontmatter\n', 'plugins/demo/agents/revisor.md': '---\nname: revisor\n---\n' });
  assert.equal(r.status, 1);
  assert.match(r.out, /commands\/demo\.md: sem frontmatter/);
  assert.match(r.out, /agents\/revisor\.md: frontmatter sem campo description/);
});

// Aspa sem par quebra o YAML: o Claude Code carrega a skill sem name nem description, e o agente
// sem model nem disallowedTools (um revisor só de leitura ganha Write e Edit). Os vereditos abaixo
// foram conferidos com `claude plugin validate` 2.1.284. Ele só discorda em quatro, que a forja reprova
// por regra própria: "sem abertura", que é YAML válido, e os três em que a aspa vira parte do nome da
// ferramenta (as duas "em lista entre colchetes" e "no nome de uma ferramenta"), que ele carrega.
const FRASE = 'Write demo behavior for tests. Use when you need a fixture that routes correctly and validates';
const comCampos = (...linhas) => ['---', 'name: observe', ...linhas, '---', '', '# Demo', ''].join('\n');
const SEM_PAR = /aspas sem par ou com escape inválido em "(.+)" —/;

test('aspa desequilibrada é erro na skill, no comando e no agente, com o nome do campo', () => {
  for (const [onde, conteudo] of [
    ['skills/observe/SKILL.md', comCampos(`description: "${FRASE}`)],
    ['commands/atalho.md', `---\ndescription: "${FRASE}\n---\n\nUse a skill.\n`],
    ['agents/revisor.md', `---\nname: revisor\ndescription: "${FRASE}\nmodel: opus\ndisallowedTools: Write, Edit\n---\n\nRevise.\n`],
  ]) {
    const r = fixture({ ...BASE, [`plugins/demo/${onde}`]: conteudo });
    assert.equal(r.status, 1, `${onde}: ${r.out}`);
    assert.match(r.out, new RegExp(`ERRO +plugins/demo/${onde}: aspas sem par ou com escape inválido em "description"`));
    assert.match(r.out, /1 erro\(s\), 0 aviso\(s\)/);
  }
});

// O Claude Code também carrega agente e comando de subpasta. Ali pode haver nota sem frontmatter, então só as aspas contam.
test('aspa desequilibrada em agente ou comando de subpasta é erro; nota sem frontmatter na subpasta não é', () => {
  const nota = { 'plugins/demo/agents/revisao/README.md': '# Agentes de revisão\n', 'plugins/demo/commands/git/NOTAS.md': '# Notas\n' };
  assert.match(fixture({ ...BASE, ...nota }).out, /0 erro\(s\), 0 aviso\(s\)/);
  for (const onde of ['agents/revisao/revisor.md', 'commands/git/local/abrir.md']) {
    const r = fixture({ ...BASE, ...nota, [`plugins/demo/${onde}`]: `---\ndescription: "${FRASE}\nmodel: opus\n---\n\nRevise.\n` });
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, new RegExp(`ERRO +plugins/demo/${onde}: aspas sem par ou com escape inválido em "description"`));
    assert.match(r.out, /1 erro\(s\), 0 aviso\(s\)/);
  }
});

for (const [caso, campo, ...linhas] of [
  ['sem abertura', 'description', `description: ${FRASE}"`],
  ['a mais no começo', 'description', `description: ""${FRASE}"`],
  ['dupla dentro de dupla sem escape', 'description', `description: "Write "demo" behavior for tests"`],
  ['dupla dentro de dupla com dois-pontos', 'description', `description: "Use when: "demo" or "tests" is asked"`],
  ['simples sem fecho', 'description', `description: '${FRASE}`],
  ['apóstrofo solto entre aspas simples', 'description', `description: 'Don't break ${FRASE}'`],
  ['texto depois do fecho', 'description', `description: "${FRASE}" extra`],
  ['texto na linha depois do fecho', 'description', `description: "${FRASE}"`, '  e segue aqui'],
  ['cada linha com o seu par', 'description', `description: '${FRASE}'`, "  'e segue aqui'"],
  ['escape que o YAML não conhece', 'description', `description: "${FRASE} \\d+"`],
  ['escape \\x sem os dois dígitos', 'description', `description: "${FRASE} pasta\\xampp"`],
  ['escape \\u sem os quatro dígitos', 'description', `description: "${FRASE} corrida\\uber"`],
  ['escape \\U sem os oito dígitos', 'description', `description: "${FRASE} \\U0001F60"`],
  ['simples sem fecho na linha de baixo', 'description', 'description:', `  '${FRASE}`, 'allowed-tools: Read'],
  ['dupla dentro de dupla na linha de baixo', 'description', 'description:', '    "Write "demo" behavior for tests"'],
  ['texto depois do fecho na linha de baixo', 'description', 'description: ', `  '${FRASE}' extra`],
  ['simples antes do nome do campo', "'allowed-tools", DESCRICAO_OK, "'allowed-tools: Read"],
  ['campo e valor no mesmo par', '"allowed-tools', DESCRICAO_OK, '"allowed-tools: Read"'],
  ['continuação sem recuo', 'description', `description: "${FRASE}`, 'e segue aqui"'],
  ['fecho emprestado do campo seguinte', 'description', `description: "${FRASE}`, 'argument-hint: "[arquivo]"'],
  ['no campo depois de um bloco de texto', 'argument-hint', 'description: >-', `  ${FRASE}`, 'argument-hint: "[arquivo]'],
  ['em item de lista', 'allowed-tools', DESCRICAO_OK, 'allowed-tools:', '  - "Read', '  - Bash'],
  ['simples em item de lista sem recuo', 'allowed-tools', DESCRICAO_OK, 'allowed-tools:', "- 'Read", '- Bash'],
  ['em lista entre colchetes', 'disallowed-tools', DESCRICAO_OK, 'disallowed-tools: ["Write, "Edit"]'],
  ['simples em lista entre colchetes', 'disallowed-tools', DESCRICAO_OK, "disallowed-tools: ['Write', 'Edit', 'NotebookEdit]"],
  ['simples em lista de várias linhas', 'tags', DESCRICAO_OK, 'tags: [', "  'um,", "  'dois'", ']'],
  ['simples em mapa de um item de lista', 'hooks', DESCRICAO_OK, 'hooks:', '  Stop:', "    - env: {nome: 'x}", '      hooks: []'],
  ['simples no nome de uma ferramenta', 'disallowed-tools', DESCRICAO_OK, "disallowed-tools: Write', Edit"],
  ['simples em mapa de várias linhas num item de lista', 'hooks', DESCRICAO_OK, 'hooks:', '  Stop:', '    - {', "        matcher: 'Bash,", '        hooks: []', '      }'],
  ['simples colada no marcador de bloco', 'description', "description: >-'", `  ${FRASE}`],
  ['em campo aninhado', 'hooks', DESCRICAO_OK, 'hooks:', '  Stop:', "    - matcher: 'Bash", '      hooks: []'],
  ['no campo irmão de um bloco em item de lista', 'hooks', DESCRICAO_OK, 'hooks:', '  Stop:', '    - command: |', '        echo oi', "      type: 'command"],
]) {
  test(`aspa desequilibrada ${caso} é erro em ${campo}`, () => {
    const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': comCampos(...linhas) });
    assert.equal(r.status, 1, r.out);
    assert.equal(r.out.match(SEM_PAR)?.[1], campo, r.out);
    assert.match(r.out, /1 erro\(s\), 0 aviso\(s\)/);
  });
}

test('aspa sem par no name é erro no campo name, não nome divergente', () => {
  const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': SKILL_OK.replace('name: observe', 'name: "observe') });
  assert.equal(r.status, 1, r.out);
  assert.equal(r.out.match(SEM_PAR)?.[1], 'name', r.out);
});

for (const [caso, ...linhas] of [
  ['pares no meio do texto', `description: ${FRASE} "demo" or 'tests'`],
  ['apóstrofos em texto sem aspas', `description: Don't stop. ${FRASE} the users'`],
  ['simples com apóstrofo dobrado e aspa do texto', `description: 'Don''t stop. ${FRASE} on a 55" TV'`],
  ['duplas com escapes do YAML', `description: "${FRASE} \\"demo\\" \\\\ \\x41 \\u00e9 \\U0001F600 \\n fim"`],
  ['escapes em texto sem aspas', `description: ${FRASE} \\"demo`],
  ['comentário depois do valor', `description: "${FRASE}" # nota "solta`],
  ['comentários com aspa solta', '# diz "assim', DESCRICAO_OK, 'allowed-tools: Read # só "leitura'],
  ['valor em várias linhas', `description: "${FRASE}:`, '  - gatilho: um', '', '  e outro"', 'allowed-tools: Read'],
  ['valor simples em várias linhas', `description: '${FRASE}:`, '  - gatilho: um', "  e outro'"],
  ['valor na linha de baixo', 'description:', `  "${FRASE}"`],
  ['texto sem aspas que continua numa linha com aspas', `description: ${FRASE}`, '  "demo" or "other', '  thing" is asked'],
  ['bloco de texto com aspa solta', 'description: |-', `  ${FRASE} "demo`, '', "  tests: 'x", '  - "y', 'allowed-tools: "Read"'],
  ['bloco de texto em campo entre aspas', DESCRICAO_OK, 'hooks:', '  Stop:', '    - "command": |', '        echo "x', '      type: command'],
  ['marcador de bloco dentro de texto citado', `description: "${FRASE}: > #geral"`, "argument-hint: 'canal: | #um'"],
  ['marcador de bloco no fim da linha de um texto citado', `description: "${FRASE}: >`, '  #geral"'],
  ['bloco com recuo explícito e comentário', DESCRICAO_OK, 'argument-hint: >2- # nota "solta', '    ["demo]', 'allowed-tools: "Read"'],
  ['listas com aspas', DESCRICAO_OK, 'allowed-tools:', '  - "Read"', "  - 'Bash'", 'tags: ["a", "b"]'],
  ['campos aninhados', DESCRICAO_OK, 'hooks:', '  Stop:', '    - matcher: "Bash"', '      hooks:', '        - type: command', '          command: |', '            echo "x', '          timeout: 5'],
  ['mapa em JSON', DESCRICAO_OK, 'metadata: {"a": {"b": "c"}}'],
  ['mapa em várias linhas', DESCRICAO_OK, 'metadata: {', '  versao: "1.0",', '  "autor": "x"', '}'],
  ['chave entre aspas', DESCRICAO_OK, '"version": "1.0"', "'autor': 'x'"],
  ['chave entre aspas na linha de baixo', DESCRICAO_OK, 'metadata:', '  "version": "1.0"', "  'autor': 'x'"],
  ['chave entre aspas em item de lista', DESCRICAO_OK, 'hooks:', '  Stop:', '    - "matcher": "Bash"', "    - 'matcher': 'Read'"],
  ['mapa em várias linhas num item de lista', DESCRICAO_OK, 'hooks:', '  Stop:', '    - {', '        matcher: "Bash",', "        if: 'x',", '        hooks: []', '      }'],
  ['lista de mapas na linha de baixo', DESCRICAO_OK, 'arguments:', '  [', '    { name: "arquivo",', '      description: "x",', '      required: true },', '  ]'],
  ['lista dentro de lista', DESCRICAO_OK, 'tags:', '  - - "a"', '    - "b"', "  - 'c'"],
  ['dupla dentro de simples no fim de um comando', DESCRICAO_OK, 'hooks:', '  Stop:', `    - command: tr -d '"'`],
  ['dupla dentro de simples no meio de um comando', DESCRICAO_OK, 'hooks:', '  Stop:', `    - command: jq -r .tool_input.command | grep -q '"' && exit 2`],
  ['dupla dentro de simples colada na opção de um comando', DESCRICAO_OK, 'hooks:', '  Stop:', `    - command: grep -o '"a":"[^"]*"' | cut -d'"' -f4`],
  ['dupla dentro de simples em lista', DESCRICAO_OK, `allowed-tools: ['Bash(grep ":*)', 'Read']`],
  ['simples em lista e mapa, com apóstrofo dobrado, barra no fim e item em duas linhas', DESCRICAO_OK, "tags: ['don''t', 'docs\\', 'a", "  b']", "metadata: {'autor': 'x'}"],
  ['apóstrofo no comando de uma ferramenta', DESCRICAO_OK, "allowed-tools: Bash(echo it's), Bash(grep 'x' y), Read"],
  ['apóstrofo dentro e fora de um par', `description: ${FRASE} "it's broken" or the team's review`],
  ['apóstrofos soltos em volta de um par', `description: ${FRASE} '90s "it's broken" or the users' review`],
  ['atalho que só a pessoa aciona', DESCRICAO_OK, 'disable-model-invocation: true'],
]) {
  test(`aspas equilibradas seguem aceitas: ${caso}`, () => {
    for (const fim of ['\n', '\r\n']) {
      const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': comCampos(...linhas).replaceAll('\n', fim) });
      assert.equal(r.status, 0, r.out);
      assert.match(r.out, /0 erro\(s\), 0 aviso\(s\)/);
    }
  });
}

// No Claude Code o comando vence a skill de mesmo nome: a lista mostra a frase do comando e a
// ferramenta Skill devolve o texto dele, então o SKILL.md nunca chega ao modelo.
test('comando com o nome de uma skill do mesmo plugin é erro; nome diferente ou skill de outro plugin passam', () => {
  const comando = '---\ndescription: Atalho de teste.\n---\n\nUse a skill.\n';
  const r1 = fixture({ ...BASE, 'plugins/demo/commands/observe.md': comando });
  assert.equal(r1.status, 1, r1.out);
  assert.match(r1.out, /ERRO +plugins\/demo\/commands\/observe\.md: esconde a skill "observe"/);
  // O texto do comando some junto com ele: quem segue a mensagem precisa saber o que guardar antes.
  assert.match(r1.out, /leve para o SKILL\.md o que só existe no comando e apague-o; se ele abre outro fluxo, troque o nome/);
  assert.match(r1.out, /1 erro\(s\), 0 aviso\(s\)/);
  const r2 = fixture({ ...BASE, 'plugins/demo/commands/observar.md': comando });
  assert.match(r2.out, /0 erro\(s\), 0 aviso\(s\)/);
  const outro = { ...comDependencias(['base']), 'plugins/base/commands/observe.md': comando };
  assert.match(fixture(outro).out, /0 erro\(s\), 0 aviso\(s\)/);
});

// A lista de skills do Claude Code tem espaço fixo, dividido por todos os plugins ligados; quando
// estoura, ele apaga descrições inteiras. O teto por arquivo (1024) não enxerga a soma.
test('média das descriptions das skills: 400 passa, acima disso é aviso com a média', () => {
  const skill = (nome, tamanho, extra = '') => ({
    [`plugins/demo/skills/${nome}/SKILL.md`]: `---\nname: ${nome}\ndescription: "${'x'.repeat(tamanho)}"\n${extra}---\n`,
  });
  // Skill que só a pessoa aciona não ocupa a lista: nem baixa a média das visíveis, nem gera aviso.
  const manual = (nome, tamanho, espaco = ' ') => skill(nome, tamanho, `disable-model-invocation:${espaco}true\n`);
  const casos = [
    [skill('observe', 400), null],
    [skill('observe', 401), 401],
    [{ ...skill('observe', 500), ...skill('medir', 300) }, null],
    [{ ...skill('observe', 500), ...skill('medir', 301) }, 401],
    [{ ...skill('observe', 401), ...manual('medir', 100) }, 401],
    [{ ...skill('observe', 400), ...manual('medir', 900, '  ') }, null],
    // Só `true` esconde: com `false` a skill ocupa a lista e entra na conta.
    [{ ...skill('observe', 400), ...skill('medir', 402, 'disable-model-invocation: false\n') }, 401],
    // Citar o campo dentro de outro não esconde a skill.
    [{ ...skill('observe', 400), ...skill('medir', 402, 'argument-hint: "disable-model-invocation: true"\n') }, 401],
  ];
  for (const [skills, media] of casos) {
    const r = fixture({ ...BASE, ...skills });
    assert.equal(r.status, 0, r.out);
    if (media === null) assert.match(r.out, /0 erro\(s\), 0 aviso\(s\)/);
    else assert.match(r.out, new RegExp(`AVISO plugins/demo/skills: descriptions com média de ${media} chars`));
  }
  // Skill sem description válida já é erro e não entra na conta para baixar a média.
  const r = fixture({ ...BASE, ...skill('observe', 401), 'plugins/demo/skills/medir/SKILL.md': '# sem frontmatter\n' });
  assert.equal(r.status, 1);
  assert.match(r.out, /descriptions com média de 401 chars/);
});

test('plugin em disco fora do marketplace.json é aviso — e some com --plugin', () => {
  const files = { ...BASE, 'plugins/orfao/.claude-plugin/plugin.json': pluginJson().replace('"name": "demo"', '"name": "orfao"') };
  const r1 = fixture(files);
  assert.equal(r1.status, 0, r1.out);
  assert.match(r1.out, /plugins\/orfao: existe em disco mas não está no marketplace\.json/);
  const r2 = fixture(files, ['--plugin', 'demo']);
  assert.doesNotMatch(r2.out, /orfao/);
});

test('path absoluto de Windows é erro; home Unix é aviso', () => {
  const r1 = fixture({ ...BASE, 'plugins/demo/skills/observe/notas.md': 'veja C:\\Users\\demo\\y.md' });
  assert.equal(r1.status, 1);
  assert.match(r1.out, /path absoluto de Windows/);
  const r2 = fixture({ ...BASE, 'plugins/demo/skills/observe/notas.md': 'veja /Users/alguem/y.md' });
  assert.equal(r2.status, 0, r2.out);
  assert.match(r2.out, /AVISO .*home Unix/);
});

test('entrada sem description/category/tags e plugin.json sem author/license/keywords são avisos, não erros', () => {
  const mp = JSON.parse(marketplace());
  delete mp.plugins[0].description; delete mp.plugins[0].category; delete mp.plugins[0].tags;
  const pj = JSON.parse(pluginJson());
  delete pj.author; delete pj.license; delete pj.keywords; delete pj.homepage; delete pj.repository;
  const r = fixture({ ...BASE, '.claude-plugin/marketplace.json': JSON.stringify(mp), 'plugins/demo/.claude-plugin/plugin.json': JSON.stringify(pj) });
  assert.equal(r.status, 0, r.out);
  for (const aviso of ['entrada sem description', 'entrada sem category', 'entrada sem tags', 'sem author', 'sem license', 'sem keywords', 'sem homepage nem repository']) {
    assert.match(r.out, new RegExp(aviso), aviso);
  }
});

test('name explícito da skill precisa ser kebab-case e igual ao diretório', () => {
  for (const nome of ['Outro Nome', 'outro', '""', 'observe # comentário']) {
    const skill = SKILL_OK.replace('name: observe', `name: ${nome}`);
    const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': skill });
    // Comentário YAML depois do nome é válido e não faz parte do identificador.
    assert.equal(r.status, nome.includes('#') ? 0 : 1, `${nome}: ${r.out}`);
  }
});

test('name explícito admite aspas', () => {
  for (const nome of ['observe', '"observe"', "'observe'"]) {
    const r = fixture({ ...BASE, 'plugins/demo/skills/observe/SKILL.md': SKILL_OK.replace('name: observe', `name: ${nome}`) });
    assert.equal(r.status, 0, r.out);
  }
  assert.equal(fixture(BASE).status, 0);
});

test('skill sem name é erro obrigatório mesmo com description válida', () => {
 const r=fixture({...BASE,'plugins/demo/skills/observe/SKILL.md':SKILL_OK.replace('name: observe\n','')});
 assert.equal(r.status,1,r.out);
 assert.match(r.out,/sem campo name/);
});

// dependencies no plugin.json (doc oficial: "name", "name@marketplace" ou objeto; nome sem
// marketplace resolve no próprio marketplace). O Claude Code instala a dependência junto e
// desativa o plugin quando ela falta, então nome que não existe no marketplace é plugin que
// não carrega para quem instala.
function comDependencias(deps, extraMp = {}) {
  const mp = JSON.parse(marketplace());
  mp.plugins.push({ name: 'base', source: './plugins/base', description: 'Base.', version: '0.1.0', category: 'test', tags: ['test'] });
  Object.assign(mp, extraMp);
  const pj = JSON.parse(pluginJson());
  pj.dependencies = deps;
  return {
    ...BASE,
    '.claude-plugin/marketplace.json': JSON.stringify(mp),
    'plugins/demo/.claude-plugin/plugin.json': JSON.stringify(pj),
    'plugins/base/.claude-plugin/plugin.json': pluginJson().replace('"name": "demo"', '"name": "base"'),
  };
}

test('dependencies com plugin existente no marketplace é aceita nas três formas', () => {
  const formas = [
    ['base'],
    ['base@demo-marketplace'],
    [{ name: 'base' }],
    [{ name: 'base', marketplace: 'demo-marketplace', version: '^0.1.0' }],
  ];
  for (const deps of formas) {
    const r = fixture(comDependencias(deps));
    assert.equal(r.status, 0, `${JSON.stringify(deps)}: ${r.out}`);
    assert.match(r.out, /0 erro\(s\), 0 aviso\(s\)/, JSON.stringify(deps));
  }
});

test('dependencies com plugin inexistente no marketplace é erro, em qualquer forma e com --plugin', () => {
  const formas = [['fantasma'], ['fantasma@demo-marketplace'], [{ name: 'fantasma' }], ['base', 'fantasma']];
  for (const deps of formas) {
    const r = fixture(comDependencias(deps));
    assert.equal(r.status, 1, `${JSON.stringify(deps)}: ${r.out}`);
    assert.match(r.out, /plugin\.json: dependência "fantasma" não existe no marketplace "demo-marketplace"/, JSON.stringify(deps));
  }
  // O filtro --plugin restringe o que é validado, não o universo de nomes do marketplace.
  const r = fixture(comDependencias(['base']), ['--plugin', 'demo']);
  assert.equal(r.status, 0, r.out);
});

test('dependencies fora do formato da doc é erro', () => {
  const casos = [
    ['base', /dependencies deve ser lista/],
    [[42], /entrada 1 de dependencies inválida/],
    [[{ marketplace: 'demo-marketplace' }], /entrada 1 de dependencies inválida/],
    [['base', { name: 'base', version: 2 }], /entrada 2 de dependencies inválida/],
    [['@demo-marketplace'], /entrada 1 de dependencies inválida/],
  ];
  for (const [deps, esperado] of casos) {
    const r = fixture(comDependencias(deps));
    assert.equal(r.status, 1, `${JSON.stringify(deps)}: ${r.out}`);
    assert.match(r.out, esperado, JSON.stringify(deps));
  }
});

test('dependência de outro marketplace: erro sem allowCrossMarketplaceDependenciesOn, aviso com ele', () => {
  for (const deps of [['alheio@outro'], [{ name: 'alheio', marketplace: 'outro' }]]) {
    const r1 = fixture(comDependencias(deps));
    assert.equal(r1.status, 1, r1.out);
    assert.match(r1.out, /dependência "alheio@outro" vem de outro marketplace sem "outro" em allowCrossMarketplaceDependenciesOn/);
    const r2 = fixture(comDependencias(deps, { allowCrossMarketplaceDependenciesOn: ['outro'] }));
    assert.equal(r2.status, 0, r2.out);
    assert.match(r2.out, /AVISO .*dependência "alheio@outro" é de outro marketplace: existência não verificada/);
  }
});

test('argumentos GNU filtram o plugin e argumentos ignorados são recusados', () => {
  assert.equal(fixture(BASE, ['--plugin=ausente']).status, 1);
  assert.equal(fixture(BASE, ['--plugin=demo']).status, 0);
  for (const args of [['--plugin='], ['--desconhecido'], ['outra-raiz']]) {
    assert.equal(fixture(BASE, args).status, 1, JSON.stringify(args));
  }
});

test('portabilidade cobre barras Windows e root Unix sem confundir URLs', () => {
  const windows = fixture({ ...BASE, 'plugins/demo/references/path.md': 'Leia C:/Users/demo/arquivo.md' });
  assert.equal(windows.status, 1, windows.out);
  const unix = fixture({ ...BASE, 'plugins/demo/references/path.md': 'arquivo:/root/.claude/demo' });
  assert.match(unix.out, /path absoluto de home Unix/);
  const url = fixture({ ...BASE, 'plugins/demo/references/path.md': 'https://example.com/recurso' });
  assert.equal(url.status, 0, url.out);
});

test('validador instalado não acusa a cópia do seu fonte dentro do plugin alvo', () => {
  const r = fixture({ ...BASE, 'plugins/demo/scripts/validar.mjs': readFileSync(VALIDATOR, 'utf8') });
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /path absoluto/);
});

test('dependências objeto exigem faixa válida e satisfeita pela versão local', () => {
  const validas=['0.1.0','^0.1.0','~0.1.0','>=0.1.0 <0.2.0','0.1.x','0.1','*','0.0.1 - 0.1.0','^1.0.0 || 0.1.0'];
  for(const version of validas) {
    const r=fixture(comDependencias([{name:'base',version}]));
    assert.equal(r.status,0,version+': '+r.out);
  }
  for(const version of ['', 'banana', '0.1.0 || banana', '^1.0.0', '~0.2.0', '>0.1.0', '<0.1.0', '0.0.x', '^0.0.1']) {
    const r=fixture(comDependencias([{name:'base',version}]));
    assert.equal(r.status,1,version+': '+r.out);
    assert.match(r.out,/faixa/);
  }
});

const MP = '.claude-plugin/marketplace.json';
const PJ = 'plugins/demo/.claude-plugin/plugin.json';
const README = 'plugins/demo/README.md';
const tabela = '## Skills\n\n| Skill | Uso |\n|---|---|\n| `observe` | exemplo |\n';
const estrutura = corpo => tabela + '\n## Estrutura\n\n```\n' + corpo + '\n```\n';

for (const [nome, alterar, diagnostico] of [
  ['name do catálogo', m => delete m.name, 'marketplace sem name'],
  ['name do catálogo sem espaço', m => m.name = 'demo marketplace', 'name "demo marketplace" não serve para instalar'],
  ['owner do catálogo', m => delete m.owner, 'marketplace sem owner.name'],
  ['owner.name do catálogo', m => m.owner = {}, 'marketplace sem owner.name'],
  ['owner.name preenchido', m => m.owner.name = '  ', 'marketplace sem owner.name'],
  ['owner.name em texto', m => m.owner.name = 7, 'marketplace sem owner.name'],
  ['metadata.version do catálogo', m => delete m.metadata, 'sem metadata.version'],
  ['catálogo vazio', m => m.plugins = [], 'lista plugins[] vazia ou ausente'],
  ['name da entrada', m => delete m.plugins[0].name, 'entrada sem name'],
  ['version da entrada', m => m.plugins[0].version = '2.x', 'version "2.x" não é semver'],
  ['source inexistente', m => m.plugins[0].source = './plugins/sumiu', 'source aponta para diretório inexistente'],
  ['version do plugin', (_, p) => delete p.version, 'plugin.json: sem version'],
  ['description do plugin', (_, p) => delete p.description, 'plugin.json: sem description'],
]) {
  test('contrato dos manifestos exige ' + nome, () => {
    const m = JSON.parse(marketplace()), p = JSON.parse(pluginJson());
    alterar(m, p);
    const r = fixture({ ...BASE, [MP]: JSON.stringify(m), [PJ]: JSON.stringify(p) });
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(diagnostico), r.out);
    // Se o validador quebrar no meio, o Node imprime a linha do código e o diagnóstico aparece do mesmo jeito.
    assert.match(r.out, /\d+ erro\(s\), \d+ aviso\(s\)/);
  });
}

// O Claude Code monta o id plugin@marketplace: letra sem acento, número, ".", "_" e "-".
test('nome de plugin com espaço, acento ou começo inválido é erro mesmo com pasta e plugin.json iguais', () => {
  for (const nome of ['meu demo', 'ação', '-demo', 'demo@x']) {
    const r = fixture({
      [MP]: marketplace({ name: nome, source: `./plugins/${nome}` }),
      [`plugins/${nome}/.claude-plugin/plugin.json`]: pluginJson().replace('"name": "demo"', `"name": "${nome}"`),
      [`plugins/${nome}/skills/observe/SKILL.md`]: SKILL_OK,
    });
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(`name "${nome}" não serve para instalar`), r.out);
    assert.match(r.out, /1 erro\(s\), 0 aviso\(s\)/);
  }
  for (const nome of ['Demo_2', 'demo.v2', '3d-demo']) {
    const r = fixture({
      [MP]: marketplace({ name: nome, source: `./plugins/${nome}` }),
      [`plugins/${nome}/.claude-plugin/plugin.json`]: pluginJson().replace('"name": "demo"', `"name": "${nome}"`),
      [`plugins/${nome}/skills/observe/SKILL.md`]: SKILL_OK,
    });
    assert.equal(r.status, 0, r.out);
  }
});

// hooks.json quebrado derruba o plugin inteiro na carga; .mcp.json quebrado sobe sem nenhum servidor.
for (const [arquivo, valido] of [
  ['hooks/hooks.json', { hooks: { Stop: [] } }],
  ['.mcp.json', { mcpServers: { demo: { command: 'true' } } }],
  ['.claude-plugin/plugin.json', JSON.parse(pluginJson())],
]) {
  test(`${arquivo} precisa ser um objeto JSON válido`, () => {
    const caminho = `plugins/demo/${arquivo}`;
    for (const [conteudo, esperado] of [
      ['{ "a": ', 'JSON inválido'],
      ['null', 'o conteúdo precisa ser um objeto JSON'],
      ['[]', 'o conteúdo precisa ser um objeto JSON'],
      ['"demo"', 'o conteúdo precisa ser um objeto JSON'],
    ]) {
      const r = fixture({ ...BASE, [caminho]: conteudo });
      assert.equal(r.status, 1, `${conteudo}: ${r.out}`);
      assert.ok(r.out.includes(`ERRO  ${caminho}: ${esperado}`), r.out);
      assert.match(r.out, /1 erro\(s\), 0 aviso\(s\)/);
    }
    assert.match(fixture({ ...BASE, [caminho]: JSON.stringify(valido) }).out, /0 erro\(s\), 0 aviso\(s\)/);
  });
}

test('marketplace.json que não é objeto reprova dizendo por quê', () => {
  for (const conteudo of ['null', '[]', '3']) {
    const r = fixture({ ...BASE, [MP]: conteudo });
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /ERRO +\.claude-plugin\/marketplace\.json: o conteúdo precisa ser um objeto JSON/);
    assert.match(r.out, /1 erro\(s\), 0 aviso\(s\)/);
  }
});

test('manifesto ausente mesmo com diretório do plugin existente', () => {
  const files = { ...BASE };
  delete files[PJ];
  const r = fixture(files);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /plugin\.json.*arquivo não existe/);
});
test('diretório diferente do nome da entrada dá aviso', () => {
  const r = fixture({ [MP]: marketplace({source:'./plugins/outro'}), 'plugins/outro/.claude-plugin/plugin.json': pluginJson() });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /nome da entrada "demo" difere do diretório "outro"/);
});
test('symlink no plugin é ignorado com aviso', () => {
  const r = fixture(BASE, [], dir => symlinkSync(resolve(dir, 'plugins/demo'), resolve(dir, 'plugins/demo/atalho'), 'junction'));
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /atalho.*symlink ignorado/);
});

// A frase de inventário é convenção do Hefesto: só nele a falta reprova.
const HEFESTO = { [MP]: marketplace().replace('demo-marketplace', 'hefesto') };
for (const [arquivo, conteudo, esperado] of [
  ['README.md', '# Catálogo', 'sem linha de inventário'],
  ['README.md', 'Publica plugins.', 'sem nomes reconhecíveis'],
  ['README.md', 'Publica plugins **demo** (a) **demo** (b)', 'repete nomes'],
  [README, '# Demo', 'sem seção de inventário de skills'],
  [README, '## Skills\n\nVazio.', 'sem inventário reconhecível'],
  [README, tabela + '| `observe` | duplicado |', 'repete nomes'],
  [README, tabela + '\n## Estrutura\nProsa.', 'sem bloco de código'],
  [README, estrutura(''), 'sem raiz de plugin reconhecível'],
  [README, estrutura('├── skills/'), 'sem raiz de plugin reconhecível'],
  [README, estrutura('plugins/outro/'), 'difere do diretório real'],
  [README, estrutura('plugins/demo/\n???'), 'linha de estrutura não reconhecida'],
  [README, estrutura('plugins/demo/\n└── /'), 'item vazio'],
  [README, estrutura('plugins/demo/\n└── README.md/'), 'esperava diretório'],
  [README, estrutura('plugins/demo/\n└── skills'), 'esperava arquivo'],
]) {
  test(arquivo + ' rejeita ' + JSON.stringify(conteudo.split('\n').filter(Boolean).filter(l => l !== '```').at(-1)) + ' (' + esperado + ')', () => {
    const r = fixture({ ...BASE, ...HEFESTO, [arquivo]: conteudo });
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(esperado), r.out);
  });
}

for (const [forma, conteudo, esperado] of [
  ['em lista', '# Acme\n\nPlugins publicados:\n\n- **demo** (exemplo)\n', 'sem linha de inventário de plugins'],
  ['em tabela', '# Acme\n\n| Plugin | Uso |\n|---|---|\n| `demo` | exemplo |\n', 'sem linha de inventário de plugins'],
  ['em inglês', '# Acme\n\nThis marketplace publishes one plugin: **demo** (sample).\n', 'sem linha de inventário de plugins'],
  ['sem nomes', '# Acme\n\nEste repo publica plugins.\n', 'sem nomes reconhecíveis'],
  ['com nome repetido', '# Acme\n\nPublica plugins **demo** (a), `demo` (a), **demo** (b), `demo` (b)\n', 'repete nomes'],
  ['desatualizado', '# Acme\n\nPublica os plugins **antigo** (a), `antigo` (a)\n', 'difere do marketplace.json'],
]) {
  test(`README e AGENTS.md ${forma} reprovam só no Hefesto; no marketplace de outra pessoa avisam`, () => {
    for (const arquivo of ['README.md', 'AGENTS.md']) {
      const fora = fixture({ ...BASE, [arquivo]: conteudo });
      assert.equal(fora.status, 0, fora.out);
      assert.match(fora.out, new RegExp(`^AVISO ${arquivo.replace('.', '\\.')}: .*${esperado}`, 'm'));
      assert.match(fora.out, /0 erro\(s\), 1 aviso\(s\)/);
      const casa = fixture({ ...BASE, ...HEFESTO, [arquivo]: conteudo });
      assert.equal(casa.status, 1, casa.out);
      assert.match(casa.out, new RegExp(`^ERRO  ${arquivo.replace('.', '\\.')}: .*${esperado}`, 'm'));
      assert.match(casa.out, /1 erro\(s\), 0 aviso\(s\)/);
    }
  });
}

// Quem cria um marketplace próprio não conhece o formato: a mensagem precisa bastar para corrigir.
for (const arquivo of ['README.md', 'AGENTS.md']) {
  test(`${arquivo} sem inventário reconhecível mostra na mensagem uma linha que o validador aceita`, () => {
    const files = comDependencias(['base']);
    for (const conteudo of ['# Catálogo\n\n- demo\n- base\n', 'Publica plugins.\n', 'Publica plugins; veja o **AGENTS.md** (raiz) e o `marketplace.json` (raiz).\n']) {
      const r = fixture({ ...files, [arquivo]: conteudo });
      const exemplo = r.out.match(/escreva numa linha só, com todos os plugins: (.*)$/m)?.[1];
      assert.ok(exemplo, r.out);
      const corrigido = exemplo.replace('nome', 'demo').replace('outro', 'base');
      assert.notEqual(corrigido, exemplo);
      // Quem corrige acrescenta a linha ao texto que já tinha, antes ou depois.
      for (const texto of [`${corrigido}\n\n${conteudo}`, `${conteudo}\n${corrigido}\n`, `O **README.md** (raiz) e o \`marketplace.json\` (raiz): ${corrigido}\n`]) {
        const aceito = fixture({ ...files, [arquivo]: texto });
        assert.match(aceito.out, /0 erro\(s\), 0 aviso\(s\)/, texto + aceito.out);
      }
    }
  });

  test(`${arquivo} reconhece no inventário todo nome de plugin que o validador aceita`, () => {
    const mp = JSON.parse(marketplace());
    const entradas = ['meu_plugin', 'App.v2'].map((name) => ({ ...mp.plugins[0], name, source: `./plugins/${name}` }));
    const files = { [MP]: JSON.stringify({ ...mp, plugins: entradas }) };
    for (const { name } of entradas) {
      files[`plugins/${name}/.claude-plugin/plugin.json`] = pluginJson().replace('"demo"', JSON.stringify(name));
      files[`plugins/${name}/skills/observe/SKILL.md`] = SKILL_OK;
    }
    const marca = arquivo === 'README.md' ? '**' : '`';
    const frase = (nomes) => `Publica os plugins ${nomes.map((nome) => marca + nome + marca + ' (exemplo)').join(', ')}.\n`;
    assert.match(fixture({ ...files, [arquivo]: frase(['meu_plugin', 'App.v2']) }).out, /0 erro\(s\), 0 aviso\(s\)/);
    assert.match(fixture({ ...files, [arquivo]: frase(['meu_plugin']) }).out, /faltando: App\.v2\)/);
  });
}

test('nomes de plugins devem ser únicos mesmo ao validar outra entrada', () => {
  const mp = JSON.parse(marketplace());
  const duplicado = { ...mp.plugins[0], name: 'repetido' };
  mp.plugins.push(duplicado, duplicado);
  const r = fixture({ ...BASE, '.claude-plugin/marketplace.json': JSON.stringify(mp) }, ['--plugin', 'demo']);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /nome de plugin duplicado.*repetido/);
});

test('marketplace malformado devolve diagnóstico em vez de exceção', () => {
  for (const plugins of [{}, [null]]) {
    const r = fixture({ ...BASE, '.claude-plugin/marketplace.json': JSON.stringify({ ...JSON.parse(marketplace()), plugins }) });
    assert.equal(r.status, 1);
    assert.match(r.out, /lista plugins|entrada sem name/);
    assert.doesNotMatch(r.out, /TypeError/);
  }
});
