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

// Nas seis do fluxo cada termo tem um lado: o mesmo pedido no "Use when" em vez do "Não use" abre a skill errada.
// Uma palavra-chave por termo, com todos os termos: o que ficou fora da lista já sumiu sem ninguém notar.
test('descriptions preservam colisões críticas da matriz na superfície de ativação', () => {
  for (const [name, [fora, dentro]] of Object.entries({
    descobrir: [['descobertas em mãos', 'alavanca', 'artefato', 'código', 'em andamento', 'workshop', 'SOBRE'],
      ['missão nova', 'métrica que caiu', 'quero investigar por que', 'why did churn get worse', 'sem entrega definida', 'melhorar o engajamento']],
    definir: [['do zero', 'alavanca', 'implementar', 're-medir'],
      ['descobertas em mãos', 'fecha o problema', 'fixa o placar', 'hipóteses', 'sem placar', 'BFF', 'arquitetura', 'design system', 'plataforma', 'observabilidade']],
    desenvolver: [['descobrir', 'definir', 'executar', 'loop', 'resultado'],
      ['alavancas', 'aprendizado', 'reversibilidade', 'será que vale', 'plano da rodada', 'como issues', 'demanda', 'fake door', 'concierge', 'protótipo']],
    entregar: [['resumir', 'fechar', 'status', 'hotfix', 'typo', 'loop de software com SPEC aprovada', 'SOBRE'],
      ['implementar', 'corrigir', 'refatorar', 'revise e corrija', 'só a SPEC', 'entrega do plano', 'retomar entrega ou código', 'promover pendências', 'aprendizados de revisão',
        'me pediram uma tela', 'dashboard', 'skill', 'prompt', 'automação', 'documento', 'processo', 'experimento']],
    'dev-loop': [['sem SPEC', 'perfil padrão', 'dashboard', 'documento', 'experimento', 'prompt', 'skill', 'agente'],
      ['roda o dev-loop', 'implementa em loop', 'continue o loop desta SPEC', 'until the approved spec passes', 'econômico', 'balanceado', 'máximo']],
    acompanhar: [['desafio novo', 'sintoma isolado', 'construir', 'dashboard', 'automação', 'status', 'apresentação', 'workshop', 'SOBRE'],
      ['como está a missão', 'o placar andou', 'em que fase estamos', 'did the metric move', 'post-mortem', 'resultados do experimento', 'perseverar', 'pivotar', 'encerrar']],
  })) {
    const [resumo, naoUse, useWhen] = description(name).split(/\. (?=Não use |Use when )/);
    for (const termo of fora) assert.ok(naoUse.includes(termo) && !useWhen.includes(termo), `${name}: "${termo}" fora do "Não use"`);
    for (const termo of dentro) assert.ok(useWhen.includes(termo) && !naoUse.includes(termo), `${name}: "${termo}" fora do "Use when"`);
    if (name === 'dev-loop') assert.match(resumo, /on software/);
  }
  for (const [name, terms] of Object.entries({
    defaults: ['perfil de custo padrão', 'explicitamente pedidas'],
    desafio: ['explicit', 'intenção clara', 'status/placar é acompanhar'],
  })) for (const term of terms) assert.ok(description(name).includes(term), `${name}: ${term}`);
});

// Issue 303, codex-1. Com os plugins públicos juntos, o Codex 0.177.4 corta a descrição perto de 440 caracteres, e a
// `entregar` perdia todo o trecho que diz quando não usar.
test('as seis skills do fluxo cabem no corte do Codex e dizem quando não usar antes dos gatilhos', () => {
  for (const name of ['entregar', 'dev-loop', 'desenvolver', 'acompanhar', 'descobrir', 'definir']) {
    const texto = description(name);
    assert.ok([...texto].length <= 440, `${name}: ${[...texto].length} caracteres`);
    assert.match(texto, /^[A-Z][^.]{0,80}\. Não use [^.]+\. Use when /, name);
  }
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
  // A evidência cita a description da skill que a linha nomeia, do lado certo. Termo que sai de lá deixa a linha sem apoio.
  for (const row of rows) {
    const [, numero, , deveAtivar, , , celula] = row.split('|');
    const [destino, trechos] = celula.trim().split(' — ');
    assert.ok(trechos, `frase${numero}sem evidência: escreva "\`skill\` — trecho da description"`);
    const abre = destino.match(/[a-z-]+/)[0];
    assert.ok(deveAtivar.includes(abre), `frase${numero}a evidência aponta "${abre}" e a linha manda ativar${deveAtivar}`);
    for (const trecho of trechos.split('; ')) {
      // O portão 0.5 não está na description nem no corpo nativo: a linha diz em que arquivo do pacote ele fica.
      const [, arquivo] = trecho.match(/^Step 0\.5 em (shared\S+)$/) ?? [];
      if (arquivo) { assert.match(read(`../plugins/odin/${arquivo}`), /\*\*Step 0\.5:\*\*[^\n]*portão de desafio/, trecho); continue; }
      const [, quemExclui, excluido] = trecho.match(/^(\S+) exclui (.+)$/) ?? [];
      assert.ok(quemExclui || abre !== 'nenhum', `frase${numero}com destino "nenhum", diga qual skill exclui`);
      const texto = description(quemExclui ?? abre);
      const [, naoUse, useWhen] = texto.split(/\. (?=Não use |Use when )/);
      const lado = ((excluido ? naoUse : useWhen) ?? texto).toLowerCase();
      for (const [palavra] of (excluido ?? trecho).toLowerCase().matchAll(/\p{L}{4,}/gu)) {
        assert.ok(lado.includes(palavra.slice(0, 6)), `frase${numero}"${trecho}": "${palavra}" não está nesse lado da description`);
      }
    }
  }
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
    read('../plugins/odin/shared/skills/entregar/references/planejamento-da-spec.md')]) {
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
