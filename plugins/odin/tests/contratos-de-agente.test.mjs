// Contrato dos agents de papel fixo do odin.
//
// Por que este arquivo existe: a revisão adversarial de 2026-07-28 apontou que o
// `disallowedTools` entrou nos três agents que não escrevem e NADA falharia se sumisse — o
// `validar.mjs` não lê frontmatter de agent, e nenhuma suíte olhava para `plugins/odin/agents/`.
// P17 exige que lógica não-trivial deixe UM check executável pra trás, e um "read-only por
// configuração" sem teste é exatamente o pedido educado que a configuração veio substituir.
// Alguém "limpando o frontmatter" num PR de docs devolveria `Write` ao revisor em silêncio.
//
// O padrão (ler frontmatter e travar o contrato de papel) é reuso de
// `plugins/hermes/tests/test_harness_contracts.py` — P2, não invenção nova.
//
// ⚠️ O QUE ESTE TESTE **NÃO** GARANTE: que o runtime honre `disallowedTools`. Ele verifica a
// DECLARAÇÃO no frontmatter, não o enforcement. O campo é suportado em agents de plugin (a
// referência de plugins lista `tools` e `disallowedTools` entre os campos suportados e nomeia
// só `hooks`, `mcpServers` e `permissionMode` como não suportados), mas verde aqui significa
// "a restrição continua declarada", não "o revisor não consegue escrever" — o furo do `Bash`
// segue aberto por desenho. Não leia mais do que está escrito.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const AGENTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'agents');

// Papel fixo → piso de modelo. Promoções (consulta: opus→fable) e rebaixamentos (validar:
// sonnet→haiku) são override de runtime do harness, dirigidos pela whitelist MODELOS_STEP;
// o frontmatter guarda o PISO, nunca o teto.
const PISO_DE_MODELO = {
  operario: 'sonnet',
  revisor: 'opus',
  arquiteto: 'opus',
  mecanico: 'haiku',
};

// Quem julga não toca no artefato que julga. Os agents abaixo declaram isso na própria prosa
// ("você não corrige nada" / "você não grava arquivo de entrega"); aqui vira configuração
// verificável. `operario` é a ÚNICA exceção — é ele quem implementa.
//
// A lista é por EXCEÇÃO, não por enumeração: o teste varre o diretório e cobra de todo agent
// que não esteja na allowlist. Enumerar os três por nome (versão anterior) deixava passar
// agent NOVO de julgamento — nasceria sem restrição e a suíte ficaria verde. É o mesmo modo
// de falha que o `ignorePatterns` do stryker.conf.json proíbe no comentário ao lado.
const PODE_ESCREVER = new Set(['operario']);

// Spawnar subagent é escrever por procuração: sem a tool de subagent na denylist, o revisor
// despacha um `odin:operario` (que tem Write/Edit) e edita o código que está julgando.
//
// `Task` E `Agent`, os dois: a tool chamava-se `Task` e foi renomeada para `Agent`, com
// `Task(...)` seguindo válido como alias em definições de agent (docs de subagents: "In
// version 2.1.63, the Task tool was renamed to Agent"). O que sustenta a exigência não é o
// número da versão — é os dois nomes coexistirem, e nome desconhecido numa denylist ser no-op
// silencioso (não gera erro). Declarar ambos custa nada. Exigir só um dos dois foi
// bloqueante achado pela lente R1: o teste aprovava a config furada (sem `Task`, o furo
// reabria) e reprovava a config correta mínima.
const TOOLS_DE_ESCRITA = ['Write', 'Edit', 'NotebookEdit', 'Task', 'Agent'];

// Aceita as QUATRO formas válidas de escrever o campo, e recusa YAML inválido. As duas coisas
// importam pelo mesmo motivo: um parser que erra em qualquer direção inverte o gate. Aceitar
// inválido aprova config que o runtime pode recusar (a restrição não se aplica e o teste diz
// que sim); recusar válido reprova config correta.
//   disallowedTools: Write, Edit            → escalar inline
//   disallowedTools: "Write, Edit"          → escalar entre aspas
//   disallowedTools: [Write, Edit]          → sequência inline (flow)
//   disallowedTools:\n  - Write\n  - Edit   → lista em bloco
//
// TAB é rejeitado de propósito: YAML proíbe tabulação como indentação, e `^\s+-` (versão
// anterior) a aceitava — frontmatter inválido passava como restrição válida. Achado do Codex,
// verificado: com tab, este teste saía 0.
function frontmatter(nome) {
  const texto = readFileSync(resolve(AGENTS_DIR, `${nome}.md`), 'utf8');
  const bloco = /^---\r?\n(.*?)\r?\n---\r?\n/s.exec(texto);
  assert.ok(bloco, `${nome}.md precisa começar com frontmatter YAML`);
  const campos = {};
  let chaveAberta = null;
  for (const linha of bloco[1].split('\n')) {
    if (linha.trim() === '') continue;
    assert.ok(
      !/^[ ]*\t/.test(linha),
      `${nome}.md: frontmatter usa TAB para indentar — YAML não aceita, e o runtime pode ` +
      `recusar o bloco inteiro. Use espaços. Linha: ${JSON.stringify(linha)}`,
    );
    const item = /^ +-\s+(.*)$/.exec(linha);
    if (item && chaveAberta) {
      campos[chaveAberta] = campos[chaveAberta]
        ? `${campos[chaveAberta]}, ${desaspar(item[1])}`
        : desaspar(item[1]);
      continue;
    }
    const i = linha.indexOf(':');
    if (i <= 0) continue;
    const chave = linha.slice(0, i).trim();
    const valor = desflow(desaspar(linha.slice(i + 1).trim()));
    // Valor vazio = provável lista em bloco nas linhas seguintes; segura a chave em aberto.
    if (valor === '') { chaveAberta = chave; campos[chave] = ''; continue; }
    chaveAberta = null;
    campos[chave] = valor;
  }
  return campos;
}

// `[Write, Edit]` → `Write, Edit`. Normaliza a sequência inline para a mesma forma das outras
// três, para o resto do teste comparar contra uma representação só.
function desflow(v) {
  const m = /^\[(.*)\]$/.exec(v);
  return m ? m[1].split(',').map((t) => desaspar(t.trim())).join(', ') : v;
}

function desaspar(v) {
  const m = /^(["'])(.*)\1$/.exec(v);
  return m ? m[2] : v;
}

function todosOsAgents() {
  const nomes = readdirSync(AGENTS_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => f.slice(0, -3));
  // Diretório vazio passaria todo `for` abaixo em silêncio — a mesma falha de glob vazio que
  // o runner de testes cobre no `scripts/testes-node.mjs`. Piso explícito.
  assert.ok(nomes.length >= 4, `esperado ao menos 4 agents em ${AGENTS_DIR}, achei ${nomes.length}`);
  return nomes;
}

// VARRE o diretório, não a tabela: iterar sobre `PISO_DE_MODELO` (versão anterior) deixava
// agent NOVO sem nenhuma checagem de `name`/`model` — nascia sem piso declarado e a suíte
// ficava verde. Mesmo modo de falha por enumeração que a allowlist `PODE_ESCREVER` evita
// abaixo, e que o `ignorePatterns` do stryker.conf.json proíbe. Achado do Codex.
test('todo agent do odin declara nome e piso de modelo no frontmatter', () => {
  for (const nome of todosOsAgents()) {
    const campos = frontmatter(nome);
    assert.equal(campos.name, nome, `${nome}.md: campo name divergente`);
    assert.ok(
      campos.model,
      `${nome}.md: agent sem campo model. O piso de modelo é contrato de papel — sem ele o ` +
      `agente herda o modelo da sessão e o custo/qualidade do step vira acidente.`,
    );
    const esperado = PISO_DE_MODELO[nome];
    if (esperado) {
      assert.equal(campos.model, esperado, `${nome}.md: piso de modelo deve ser ${esperado}`);
    }
  }
});

test('agents que julgam são read-only por configuração, não por promessa', () => {
  for (const nome of todosOsAgents().filter((n) => !PODE_ESCREVER.has(n))) {
    const declarado = frontmatter(nome).disallowedTools;
    assert.ok(
      declarado,
      `${nome}.md perdeu o campo disallowedTools — sem ele o agente herda Write/Edit e o ` +
      `read-only volta a ser só a frase na prosa`,
    );
    // Grafia exata importa: o campo é case-sensitive e um typo não gera erro, só deixa de
    // restringir. Comparar contra a lista literal é o que pega "disallowedtools" ou "Wrtie".
    const tools = declarado.split(',').map((t) => t.trim());
    for (const tool of TOOLS_DE_ESCRITA) {
      assert.ok(
        tools.includes(tool),
        `${nome}.md: disallowedTools precisa negar ${tool} (declarado: "${declarado}")`,
      );
    }
  }
});

test('o operario mantém escrita — a assimetria é o ponto, não um esquecimento', () => {
  const negadas = (frontmatter('operario').disallowedTools ?? '').split(',').map((t) => t.trim());
  assert.deepEqual(
    negadas.filter((t) => TOOLS_DE_ESCRITA.includes(t) || t === 'Bash'),
    [],
    'operario.md não pode negar tools de escrita: é o único agente que implementa. ' +
    'Se este teste falhar porque alguém "uniformizou" os agents, o dev-loop parou de escrever código.',
  );
});

// Cada agente herdava os conectores e a lista de skills da sessão: mais de 100 mil tokens antes da
// primeira ação, para ferramentas que o dev-loop não usa. A negação fica em `disallowedTools`, e não
// numa lista `tools`, porque a lista fechada pode tirar o StructuredOutput que o harness exige.
test('nenhum agente do dev-loop herda conectores MCP nem a lista de skills', () => {
  for (const nome of todosOsAgents()) {
    const campos = frontmatter(nome);
    const negadas = (campos.disallowedTools ?? '').split(',').map((t) => t.trim());
    for (const tool of ['Skill', 'mcp__*']) assert.ok(negadas.includes(tool), `${nome}.md: disallowedTools precisa negar ${tool}`);
    assert.equal(campos.tools, undefined, `${nome}.md: lista tools fechada não foi provada com o StructuredOutput do Workflow`);
  }
});

// Corpo dos papéis (porte 2.6.0). Os prompts do harness carregam o contrato de cada chamada,
// mas o system prompt do agente é este arquivo: se ele contradiz o prompt, o agente fica com
// duas ordens. Marcador de prosa, de propósito; o efeito está em `harness-dev-loop.test.mjs`.
const corpo = (nome) => readFileSync(resolve(AGENTS_DIR, `${nome}.md`), 'utf8');
// Quebra de linha da prosa não é contrato: as frases são conferidas com espaços colapsados.
const plano = (nome) => corpo(nome).replace(/\s+/g, ' ');

// Issue 298, odin-30. O agente roda na pasta do projeto do usuário, onde `skills/dev-loop/references/x.md` não
// existe: a leitura falhava e ele seguia sem a regra. No corpo de um agente de plugin o Claude Code troca
// `${CLAUDE_PLUGIN_ROOT}` pelo caminho real (conferido no carregador da 2.1.284), e no Codex o RUNTIME.md
// manda lê-la como a raiz `shared/`.
const LEITURAS = {
  arquiteto: ['tipos-de-entrega.md', 'spec-template.md', 'quality-contract.md', 'escada-ponytail.md'],
  mecanico: ['quality-contract.md'],
  operario: ['escada-ponytail.md', 'autoria-de-codigo.md'],
  revisor: ['escada-ponytail.md', 'quality-contract.md', 'autoria-de-codigo.md'],
};

test('arquivo do plugin citado num contrato de agente vem pela raiz do plugin e existe', () => {
  const plugin = resolve(AGENTS_DIR, '..');
  // Nome solto (`quality-contract.md`) falha do mesmo jeito que o caminho relativo.
  const references = new Set(readdirSync(resolve(plugin, 'skills'), { recursive: true }).filter((r) => /references[\\/][^\\/]+\.md$/.test(r)).map((r) => basename(r)));
  for (const nome of todosOsAgents()) {
    const citados = (corpo(nome).match(/(?:\$\{CLAUDE_PLUGIN_ROOT\}\/)?[\w./-]+/g) ?? []).map((c) => c.replace(/\.+$/, ''))
      .filter((c) => /(?:^|\/)(?:skills|references)\//.test(c) || references.has(basename(c)));
    for (const caminho of citados) {
      const rel = /^\$\{CLAUDE_PLUGIN_ROOT\}\/(.+)$/.exec(caminho)?.[1];
      assert.ok(rel, `${nome}.md cita ${caminho}, que não existe na pasta onde o agente roda`);
      assert.ok(existsSync(resolve(plugin, rel)), `${nome}.md cita ${rel}, que não existe no plugin`);
    }
    // "Leia o contrato de qualidade", sem o caminho, falha igual: o agente não sabe que arquivo abrir.
    for (const alvo of LEITURAS[nome] ?? []) assert.ok(citados.some((c) => basename(c) === alvo), `${nome}.md não manda mais ler ${alvo}`);
    // Quem abre o contrato direto do pacote, como no Codex, recebe a variável sem troca.
    if (citados.length) assert.match(plano(nome), /`\$\{CLAUDE_PLUGIN_ROOT\}` é a raiz do plugin[^.]*`agents\/`/, `${nome}.md não diz o que é a variável`);
  }
});

test('operario: declara semCriacao quando só modifica e não contorna ambiente mexendo em código ou teste', () => {
  const s = plano('operario');
  assert.match(s, /`escada: \[\]` \*\*e\*\* `semCriacao: true`/);
  assert.match(s, /`escada` vazia e sem `semCriacao: true`/);
  assert.match(s, /nunca force um controle a falhar/);
  assert.match(s, /`ambiente`[^\n]*não se corrige mudando código ou teste/);
  assert.match(s, /`apoio`/);
});

test('297: operario aceita como reforço o teste do projeto que já falha com a troca, e só arquivo novo na rodada restrita', () => {
  const s = plano('operario');
  assert.match(s, /crie um teste novo e separado para a troca indicada, a não ser que um teste do projeto já falhe com a troca/);
  assert.match(s, /Na rodada restrita de reforço, só arquivo novo de teste/);
});

test('mecanico: classifica a natureza da falha e não reescreve comando para contornar ambiente', () => {
  const s = plano('mecanico');
  assert.match(s, /não reescrever comando nem variável para contornar falha de ambiente/);
  assert.match(s, /`natureza`/);
  assert.match(s, /cópia descartável/);
  // Sem renumerar: a nota de topo cita a regra 5 (a do "Nunca").
  assert.match(s, /A regra 5 já proibia/);
  assert.match(corpo('mecanico'), /^5\. \*\*Nunca\*\*/m);
});

test('revisor: afirmação mecânica só vale com a busca executada, incluindo arquivos novos', () => {
  const s = plano('revisor');
  assert.match(s, /\*\*Afirmação mecânica\*\*/);
  assert.match(s, /git grep -n -w --untracked <nome> -- \./);
  assert.match(s, /contagem que não bate\s+refuta/);
});

// O harness recusa a resposta sem estes campos. A lista sai do schema dele: campo novo exigido e não explicado reprova.
test('revisor: o contrato cita o que o Loop exige de quem lê o diff e de quem confirma um achado', () => {
  const loop = readFileSync(resolve(AGENTS_DIR, '../skills/dev-loop/harness/loop.mjs'), 'utf8'), s = plano('revisor').replace(/> /g, '');
  const exigidos = (schema) => {
    const lista = loop.match(new RegExp(`const ${schema} = [^\\n]*?required: \\[([^\\]]+)\\]`));
    assert.ok(lista, `${schema} mudou de forma no loop.mjs`);
    return lista[1].match(/\w+/g);
  };
  for (const campo of [...exigidos('REVIEW_SCHEMA').filter((c) => c !== 'findings'), ...exigidos('VEREDITO_COM_SEVERIDADE_SCHEMA')]) {
    assert.ok(s.includes(`\`${campo}\``), `revisor.md não cita ${campo}`);
  }
  assert.match(s, /`--parte <N>`, de 1 até `partes`/);
  // O Loop confere a leitura arquivo por arquivo. Campo que ele passe a citar no pedido entra também no contrato.
  const pedido = loop.match(/const PEDIDO_DE_LEITURA = `([^`]+)`/)[1], regra = s.match(/liste em `arquivosLidos`, pelo nome.*?volta para leitura\./)?.[0] ?? '';
  const campos = [...new Set(pedido.match(/\bfiles\b|\binalterados\b|\bomitidos\.\w+/g))];
  assert.deepEqual(campos.filter((c) => !regra.includes(`\`${c}\``)), [], 'campo da leitura que o contrato do revisor não cita');
  assert.match(pedido, /renomeado aparece com o nome antigo e com o novo/);
  assert.match(regra, /Renomeado conta com os dois nomes/);
  assert.match(s, /R1\/R2, confirme apenas o fato, em `real` e `porque`\. O `porque` é obrigatório em toda confirmação/);
});

// Guarda de declaração: não prova que shell/runtime impedem escrita nem que um modelo obedece.
// A aceitação comportamental precisa de sessão real e inspeção dos efeitos dos comandos.
test('revisor: contrato Claude e execução Codex exigem conferir efeitos e reportar lacuna sem mutar', () => {
  const nativa = readFileSync(resolve(AGENTS_DIR, '../../../codex/plugins/odin/skills/dev-loop/references/execucao.md'), 'utf8').replace(/\s+/g, ' ');
  for (const s of [plano('revisor').replace(/> /g, ''), nativa]) {
    assert.match(s, /Antes de executar testes ou comandos/);
    assert.match(s, /definição e os scripts invocados para conferir os efeitos/);
    assert.match(s, /Gravar log, cache ou artefato é mutação, mesmo em arquivo ignorado pelo Git/);
    assert.match(s, /Se o comando muta ou seus efeitos não puderem ser determinados, use evidências existentes e registre a lacuna de verificação/);
    assert.match(s, /não execute nem delegue por conta própria/);
    assert.match(s, /Não trate uma lacuna como teste executado ou ausência confirmada de problema/);
  }
});
