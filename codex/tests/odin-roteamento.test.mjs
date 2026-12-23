import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const skill = (name) => read(`../plugins/odin/skills/${name}/SKILL.md`);
const description = (name) => JSON.parse(skill(name).match(/^description: (.*)$/m)[1]);

// Guardas documentais: não simulam o matcher do host nem provam execução por um modelo.
test('Odin expõe oito entrypoints nativos com descrições delimitadas e recursos locais', () => {
  for (const name of ['acompanhar', 'definir', 'descobrir', 'desenvolver', 'dev-loop', 'entregar', 'desafio', 'defaults']) {
    assert.match(skill(name), new RegExp(`^name: ${name}$`, 'm'));
    assert.ok(description(name).length <= 1024, name);
    assert.match(skill(name), /\[RUNTIME.md\]\(\.\.\/\.\.\/RUNTIME.md\)/);
    assert.doesNotMatch(skill(name), /\$\{CLAUDE_PLUGIN_ROOT\}/);
  }
});

test('descriptions preservam colisões críticas da matriz na superfície de ativação', () => {
  for (const [name, terms] of Object.entries({
    descobrir: ['missão', 'why did churn get worse', 'sem entrega definida', 'SOBRE'],
    definir: ['BFF', 'arquitetura', 'design system', 'hipóteses'],
    desenvolver: ['fake door', 'concierge', 'reversibilidade', 'plano da rodada'],
    entregar: ['me pediram uma tela', 'portão 0.5', 'SPEC sem implementar', 'hotfix urgente', 'resumo/status', 'SOBRE', 'configurar experimento'],
    'dev-loop': ['somente para software', 'sem SPEC', 'Dashboard', 'skill', 'perfil padrão é defaults'],
    acompanhar: ['em que fase estamos', 'post-mortem', 'resultados do experimento', 'construir dashboard', 'SOBRE'],
    defaults: ['perfil de custo padrão', 'explicitamente pedidas'],
    desafio: ['explicit', 'intenção clara', 'status/placar é acompanhar'],
  })) for (const term of terms) assert.ok(description(name).includes(term), `${name}: ${term}`);
});

test('roteador resolve ambiguidade, fases, expresso e status sem depender de slash runtime', () => {
  const text = skill('desafio');
  for (const term of ['shared/commands/desafio.md', 'Dois ou mais ativos', 'sem criar capa', 'mesmo com artefato desatualizado', 'DISCOVER', 'DEFINE', 'DEVELOP', 'DELIVER', 'ENCERRADO', 'GATE E aberto', 'GATE E', 'não crie artefatos aqui']) {
    assert.ok(text.includes(term), term);
  }
  for (const name of ['acompanhar', 'definir', 'descobrir', 'desenvolver', 'entregar']) {
    assert.ok(text.includes(`../${name}/SKILL.md`), name);
  }
  assert.match(skill('acompanhar'), /Sem desafio estruturado, não invente checkpoint: indique `desafio`[^.]*pare até ele confirmar/);
});

test('defaults nativos preservam ausência sem escrita, pedido explícito e herança de modelos', () => {
  const text = skill('defaults');
  for (const term of ['~/.codex/hefesto/odin/defaults.md', 'CODEX_HOME', 'não procure outra raiz', 'Consulta nunca grava', 'pedido explícito', 'já confirma campo e valor', 'Preserve campos/comentários preexistentes', 'rejeite campos desconhecidos', 'Herde modelo e esforço da sessão', 'inoperantes no Codex', 'sem iniciar entrega ou dev-loop']) {
    assert.ok(text.includes(term), term);
  }
  const compartilhados = read('../plugins/odin/shared/skills/entregar/references/defaults.md').split('## Campos permitidos')[1].split('### Tiering')[0];
  for (const [,campo] of compartilhados.matchAll(/^- `([^`]+)`/gm)) assert.ok(text.includes('`' + campo + '`'), campo);
  assert.match(text, /`fonte_tarefas` \(local ou github, default local\)/);
  assert.doesNotMatch(text, /~\/\.claude\//);
});

test('matriz registra auditoria manual Codex para todas as 47 frases sem alegar matcher real', () => {
  const matrix = read('../../plugins/odin/docs/roteamento-matrix.md');
  const rows = matrix.split('\n').filter((line) => /^\| \d+ \|/.test(line));
  assert.equal(rows.length, 47);
  for (const row of rows) assert.equal(row.split('|').length, 8, row);
  assert.match(matrix, /auditoria manual das descriptions nativas/);
  assert.match(matrix, /não prova seleção automática pelo host/);
  assert.match(rows[31], /`defaults`/);
  assert.match(rows[20], /`entregar`.*SPEC/);
});

// As respostas e os efeitos em Git são verificados em sessões reais, fora do CI.
const contrato = nome => read(`../plugins/odin/shared/skills/${nome}/CONTRATO.md`);
const normalizar = texto => texto.replace(/\s+/g, ' ');

test('planejamento distingue escolher a base de autorizar a branch de trabalho', () => {
  for (const texto of [skill('entregar'), contrato('entregar'),
    read('../plugins/odin/shared/skills/entregar/references/steps-detalhados.md')]) {
    assert.match(normalizar(texto), /escolher a base não autoriza criar (?:ou|nem) trocar de branch/i);
  }
});

test('expresso preserva a proposta no chat enquanto faltar autorização para gravar o plano', () => {
  for (const texto of [skill('descobrir'), contrato('descobrir'),
    read('../plugins/odin/shared/skills/descobrir/references/capa-template.md')]) {
    assert.match(normalizar(texto), /GATE E não autoriza [^.]*plano\.md/i);
    assert.match(normalizar(texto), /proposta no chat/i);
    assert.doesNotMatch(normalizar(texto), /escreva ou recupere .?plano\.md/i);
  }
});

test('a confirmação do PR respeita o adaptador permitido e a parada antes do Log', () => {
  for (const texto of [skill('entregar'), contrato('entregar')]) {
    assert.match(normalizar(texto), /adaptador [^.]*antes [^.]*preflight/i);
    assert.match(normalizar(texto), /parar .*?PR.{0,140}sem .*?Log/i);
    assert.doesNotMatch(texto, /Quando o destino inclui PR ou a rodada usa a fonte GitHub|Antes do trabalho dependente de PR ou issues/);
  }
});
