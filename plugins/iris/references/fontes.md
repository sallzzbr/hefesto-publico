---
destino: fontes
aplicaA: "Fontes primárias dos cartões, datas de consulta e procedimento de atualização"
consultadoEm: 2026-12-22
revisarAte: 2027-01-22
fontes: [A1, A2, A3, A4, A5, A6, A7, A8, A9, A10, A11, A12, A13, O1, O2, O3, O4, O5, O6, O7, O8, O9, O10, O11, O12, O13, O14, O15, O16, G1, G2, G3, G4, G5, G6, G7]
---

# Fontes e atualização

Toda orientação dos cartões cita um ID desta tabela. A consulta original foi em 2026-11-01. As novas linhas indicam a própria data. "Acesso"
diz como o texto foi lido: `direto` (página oficial lida), `espelho oficial` (cópia mantida
pelo próprio provedor num repositório oficial), `trecho de busca` (só o resumo do buscador —
usado apenas como pista, nunca como base de orientação).

| ID | Fonte | Escopo | Acesso | Volatilidade |
|---|---|---|---|---|
| A1 | [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) | Modelos Claude atuais; técnicas gerais e agentes | direto | média |
| A2 | [Prompting Claude Opus 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5) | Opus 5.5 | direto | alta |
| A3 | [Prompting Claude Fable 5.1](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-1) | Fable 5.1 / Mythos 5.1 | direto | alta |
| A4 | [Prompting Claude Sonnet 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5) | Sonnet 5.5 | direto | alta |
| A5 | [Prompting Claude Haiku 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5) | Claude Haiku 5.5, API, 2026-12-22 | direto | alta |
| A6 | [Claude Code: subagents](https://code.claude.com/docs/en/sub-agents) | Claude Code (produto) | direto | média |
| A7 | [Claude Code: skills](https://code.claude.com/docs/en/skills) | Claude Code (produto) | direto | média |
| A8 | [Claude Code: best practices](https://code.claude.com/docs/en/best-practices) (dateModified 2026-10-30) | Claude Code (produto): instruções determinísticas × não determinísticas, conselhos superados | direto | média |
| A9 | [Prompting Claude Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5) | Opus 5 (e ponto de partida declarado do Opus 5.5) | direto | alta |
| A10 | [Claude Code: memória e `CLAUDE.md`](https://code.claude.com/docs/en/memory) | Claude Code (produto): carga e consistência de instruções | direto | média |
| A11 | [Prompting Claude Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) | Claude Fable 5.2, API, 2026-12-22 | direto | alta |
| A12 | [Prompting Claude Opus 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6) | Claude Opus 5.6, API, 2026-12-22. A página exclui o Claude Code | direto | alta |
| A13 | [Prompting Claude Sonnet 5.6](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6) | Claude Sonnet 5.6, API, 2026-12-22 | direto | alta |
| O1 | [GPT-6 prompting best practices — cópia em openai/codex](https://github.com/openai/codex/blob/4b4a5cf25aa5b064c866218b405c848745fd280f/codex-rs/skills/src/assets/samples/openai-docs/references/prompting-guide.md) (página viva: `developers.openai.com/api/docs/guides/latest-model/gpt-6-astra.md#prompting-best-practices`) | Família GPT-6 | espelho oficial | alta |
| O2 | [Upgrading to the GPT-6 model family — cópia em openai/codex](https://github.com/openai/codex/blob/4b4a5cf25aa5b064c866218b405c848745fd280f/codex-rs/skills/src/assets/samples/openai-docs/references/upgrading-to-gpt-6-astra.md) | Migração GPT-6 (API e prompts) | espelho oficial | alta |
| O3 | [Skill Creator do Codex](https://github.com/openai/codex/blob/4b4a5cf25aa5b064c866218b405c848745fd280f/codex-rs/skills/src/assets/samples/skill-creator/SKILL.md) | Codex (produto): escrita de skills | espelho oficial | média |
| O4 | [Codex self-knowledge](https://github.com/openai/codex/blob/4b4a5cf25aa5b064c866218b405c848745fd280f/codex-rs/skills/src/assets/samples/openai-docs/references/codex-self-knowledge.md) | Codex (produto): superfícies de customização | espelho oficial | média |
| O6 | [GPT-5.6 prompting — julgamento de migração, cópia em openai/codex](https://github.com/openai/codex/blob/a5082373f18119dc5d3eb993267c97f37880935d/codex-rs/skills/src/assets/samples/openai-docs/references/prompting-guide.md) (versão histórica de 2026-07-29; página viva: `developers.openai.com/api/docs/guides/model-guidance?model=gpt-5.6#prompting-best-practices`) | GPT-5.6; o próprio arquivo diz ser julgamento de migração, não a seção viva literal | espelho oficial | média |
| O7 | [GPT-5.5 prompting guide — openai/skills](https://github.com/openai/skills/blob/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/openai-docs/references/prompting-guide.md) | GPT-5.5 | espelho oficial | média |
| O8 | Código do Codex em [openai/codex@4b4a5cf](https://github.com/openai/codex/tree/4b4a5cf25aa5b064c866218b405c848745fd280f/codex-rs): `core/src/tools/handlers/multi_agents_spec.rs` (herança de modelo no spawn), `core/src/agent/child_config.rs` (`model` por chamada e `default_subagent_model`), `core/src/tools/handlers/multi_agents_v2/spawn.rs` e `multi_agents/spawn.rs` (herança da conversa: `fork_turns`, `fork_context`), `features/src/lib.rs` (`multi_agent_v2` desligado por padrão) e `ext/skills/src/catalog_prompt.rs` (leitura de skill pelo agente principal) | Codex (produto): subagentes e skills; lido, não executado | espelho oficial | alta |
| O5 | [Model migration and prompting](https://github.com/openai/codex/blob/4b4a5cf25aa5b064c866218b405c848745fd280f/codex-rs/skills/src/assets/samples/openai-docs/references/model-migration.md) | Escolha de guia por modelo-alvo | espelho oficial | média |
| O9 | [Using GPT-6.3](https://developers.openai.com/api/docs/guides/latest-model) | GPT-6.3 Astra, API, 2026-12-22. URL móvel, conferir o título | direto | alta |
| O10 | [Using GPT-6](https://developers.openai.com/api/docs/guides/latest-model/gpt-6-astra) | Família GPT-6 na API, com parâmetros do GPT-6.1 Terra e do GPT-6 Luna, 2026-12-22. Comportamentos descritos são do Astra | direto | alta |
| O11 | [Using GPT-6.2](https://developers.openai.com/api/docs/guides/latest-model/gpt-6.2-astra) | GPT-6.2 Astra e Sol, API, 2026-12-22 | direto | alta |
| O12 | [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) | GPT-6.2 Sol, API: uso indicado e limites, 2026-12-22 | direto | alta |
| O13 | [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) | GPT-6 Luna, API: uso indicado e limites, 2026-12-22 | direto | alta |
| O14 | [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents) | Codex (produto): escolha de modelo e esforço em subagentes, 2026-12-22 | direto | alta |
| O15 | [Models](https://learn.chatgpt.com/docs/models) | Codex e ChatGPT (produto): modelos disponíveis, esforço e retiradas, 2026-12-22 | direto | alta |
| O16 | [GPT-6.1 Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra) | GPT-6.1 Terra, API: uso indicado e limites, 2026-12-22 | direto | alta |
| G1 | [Prompting techniques — google-gemini/cookbook](https://github.com/google-gemini/cookbook/blob/b06b824cf2ea29f9543ffa14adcee68b5f934a9b/examples/prompting/README.md) | Técnicas genéricas para a API Gemini | espelho oficial | média |
| G2 | [README do google-gemini/cookbook](https://github.com/google-gemini/cookbook/blob/b06b824cf2ea29f9543ffa14adcee68b5f934a9b/README.md) | Modelos em destaque na data | espelho oficial | alta |
| G3 | [Prompting strategies](https://aistudio.google.com/docs/prompting-strategies) | Gemini API, 3.8 Flash, raciocínio e amostragem em Gemini 4, 2026-12-22 | direto | alta |
| G4 | [What's new in Gemini Helium](https://aistudio.google.com/docs/whats-new-gemini-helium) | Gemini Helium, API: escolha, níveis e migração, 2026-12-22 | direto | alta |
| G5 | [What's new in Gemini Neon](https://aistudio.google.com/docs/whats-new-gemini-4-neon) | Gemini 4 Neon, API: escolha, níveis e migração, 2026-12-22 | direto | alta |
| G6 | [What's new in Gemini Carbon](https://aistudio.google.com/docs/whats-new-gemini-4-carbon) | Gemini 4 Carbon, API: escolha, níveis e migração, 2026-12-22 | direto | alta |
| G7 | [Gemini Carbon: Developer Guide](https://aistudio.google.com/learn/gemini-4-carbon-developer-guide) | Gemini 4 Carbon: orientação de prompt e trabalho longo, 2026-12-22 | direto | alta |

Limitação da consulta de 2026-11-01: `developers.openai.com`, `platform.openai.com`,
`cookbook.openai.com` e `ai.google.dev` estavam bloqueados na rede do ambiente; as fontes O*
vieram do repositório oficial `openai/codex` no commit `4b4a5cf` (2026-11-01) e as G* do
`google-gemini/cookbook` no commit `b06b824` (2026-10-27). A página oficial de prompting do
Gemini não foi lida; G3 foi lida diretamente na revisão de dezembro.

## Revisão de manutenção

O verificador requer Node.js 22 ou posterior. Na raiz do repositório, execute `node plugins/iris/scripts/verificar-referencias.mjs`.
No pacote Codex use `node shared/scripts/verificar-referencias.mjs` a partir da raiz do plugin.
A execução é local, sem rede, e usa a data UTC. Para reproduzir, acrescente uma data e,
opcionalmente, o caminho de um arquivo JSON com uma lista de strings, uma por lançamento.
Uma lista vazia `[]` verifica apenas os cartões e as fontes. Exemplo de argumentos
`2026-12-18 lancamentos.json` e conteúdo do arquivo:

```json
["openai/api/gpt-6.3-astra", "claude/api/claude-fable-5-2", "gemini/api/gemini-3.8-flash"]
```

Os identificadores usam `provedor/produto/id` em minúsculas. O provedor é o nome do cartão.
O ID pode conter letras, dígitos, pontos, hífens e sublinhados.
Use o ID público do produto. Vencidos, próximos sete dias (incluindo o dia do prazo) e pares
sem cobertura são avisos de manutenção. No relatório, `semGuia` traz os pares da sua lista que já
foram consultados e não têm guia. Eles não são pendência. Erro de leitura, formato ou integridade sai com código 1.
Sem lista o verificador não descobre lançamentos.

Uma revisão semanal opcional, externa ao plugin, pode comparar as notas de
[OpenAI](https://developers.openai.com/api/docs/changelog),
[Anthropic](https://platform.claude.com/docs/en/release-notes/overview) e
[Google](https://ai.google.dev/gemini-api/docs/changelog) com a cobertura. Confirme o guia do
modelo antes de propor um ajuste. Agrupe por provedor, produto e ID, mantenha uma única
pendência por mudança e reporte fonte indisponível separadamente. A instalação não agenda tarefas.

Cite uma fonte com `[A1]`, várias com `[A1, A2]` ou uma faixa contínua com `[A1–A5]`.
Cada ID, inclusive dentro da faixa, deve constar no cabeçalho do cartão e na tabela.

1. Verifique cada orientação no produto e versão indicados. Registre o ID da fonte, acesso e
   data. Em URL móvel, anote qual versão foi lida. Separe o histórico que não foi revisto.
2. Atualize `cobertura` no cartão com os pares produto/ID verificados. Par consultado que não
   tem guia vai em `semGuia`, no mesmo formato e com a evidência no corpo do cartão: as skills
   usam a versão portátil sem repetir a consulta. Registre a data da consulta e um novo prazo,
   que valem para as duas listas. Ao renovar a data, confira de novo os pares de `semGuia` ou
   retire-os. Se não sobrar nenhum, apague a linha. Uma regra específica fica no cartão do destino.
3. Em PR revisado, confira o relatório offline, os testes da Iris, a sincronização Codex e os
   cenários comportamentais nos dois clientes. Atualize versões e changelogs.
