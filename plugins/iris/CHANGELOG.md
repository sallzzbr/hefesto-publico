# Changelog — iris

## 0.2.5 (2026-12-24)

- O cartão Claude registra os pares já consultados que não têm guia de prompt: Opus 5.6, Sonnet 5.6 e Haiku 5.5 no Claude Code. Para eles, as duas skills entregam a versão portátil sem nova consulta e sem abrir o corpo do cartão (issue 302).
- O cartão é lido primeiro só pelo cabeçalho. Do corpo, entra só o que a decisão de cobertura manda usar: com destino só pela família, como "Codex", são as seções gerais ou do produto.
- As skills dizem o nome dos cartões e mandam decidir a cobertura antes de abrir o corpo ou consultar a documentação.
- `verificar-referencias.mjs` aceita o registro `semGuia`, reprova o par que estiver nas duas listas e não o conta mais como pendência.
- `verificar-referencias.mjs` roda também quando chamado por um link simbólico. Antes saía sem conferir nada (issue 304).

## 0.2.4 (2026-12-23)

- `/iris:prompt` e `/iris:delegar` continuam valendo para digitar. Eles saíram da lista que o modelo recebe, onde repetiam as duas skills, e agora só você os aciona. Se um `CLAUDE.md` ou um agente manda o Claude usar um deles, troque por `iris:escrever-prompt` ou `iris:delegar-agente`.
- O README cita os dois com o prefixo do plugin. Sem ele o Claude Code não reconhece o comando.

## 0.2.3 (2026-12-22)

- Os cartões cobrem Gemini Helium, Gemini 4 Neon, Gemini 4 Carbon e GPT-6.1 Terra na API, a partir das páginas oficiais lidas em 2026-12-22 (issue 288).
- Só o Carbon tem guia de prompt próprio. Os cartões dizem isso para Helium, Neon e Terra, em vez de estender a eles conselhos de outro modelo.

## 0.2.2 (2026-12-22)

- O cartão Claude cobre o Haiku 5.5 na API, a partir do guia oficial lido em 2026-12-22: busca com data, parada antes do fim, checagem de código, chatbot, JSON com ferramentas e escolha de effort. A linha antiga da tabela por modelo saiu, porque a seção nova a substitui.

## 0.2.1 (2026-12-22)

- Os cartões cobrem Claude Opus 5.6 e Sonnet 5.6 na API, GPT-6.2 Sol e GPT-6 Luna na API e a escolha de Sol e Luna em subagentes do Codex, a partir dos guias oficiais lidos em 2026-12-22 (issue 276).
- Os cartões dizem onde não há guia específico: comportamento próprio do GPT-6 Luna e textos de prompt para Opus 5.6 e Sonnet 5.6 no Claude Code.

## 0.2.0

- As duas skills conferem versão e produto antes de aplicar conselhos. Quando falta cobertura, consultam documentação oficial se a sessão permitir e mantêm uma saída portátil sem rede.
- Atualiza referências para GPT-6.3 Astra, Claude Fable 5.2 e Gemini. Inclui conferência local de prazos, fontes e lançamentos informados, sem agendamento automático.

## 0.1.3

- Esclarece a dependência da Iris no Claude Code e a verificação por etapa no Codex.

## 0.1.2

Referências operacionais pessoais abstraídas e consumidores atualizados para o contrato de perfil local do autor.

## 0.1.1

- Registra observação do Codex CLI 0.155.1: contexto herdado com a flag v2 desligada e ligada; isolamento depende do schema exposto, preservando O8 como evidência histórica de código.

- Preserva a fronteira de aprovação para ações destrutivas e efeitos externos ao enxugar perguntas redundantes; teste de contrato após avaliação em sessão Codex real.

## 0.1.0 (2026-11-01)

Primeira versão. Duas skills (`escrever-prompt`, `delegar-agente`), princípios comuns e cartões
por destino (Claude, OpenAI/Codex, Gemini, desconhecido) com fontes oficiais datadas. Consulta
de 2026-11-01; sites da OpenAI e do Google estavam bloqueados no ambiente e as fontes OpenAI
vieram do repositório oficial `openai/codex` (commit `4b4a5cf`).

O README descreve a integração com a forja como dependência declarada: a forja 4.1.0 exige a
`iris` no Claude Code, então instalar a forja instala a `iris`, e desativar a `iris` desativa a
forja. A distribuição Codex da forja não declara essa dependência.

Antes de publicar, duas lentes revisaram fontes e uso; os achados foram conferidos nas fontes:

- O checklist mandava cortar "verifique antes de terminar" como se todo modelo atual já
  verificasse. Isso vale para Opus 5/5.5 e GPT-6; Haiku 5.5 e Sonnet 5.5 em effort baixo pedem o
  contrário. A linha do Sonnet 5.5 separa `low`/`medium` (para cedo) de `xhigh`/`max` (revisa
  demais), que pedem correções opostas.
- "Tire do brief o que o `CLAUDE.md` já diz" valia sem exceção; Explore, Plan e agentes com
  `omitClaudeMd` não carregam `CLAUDE.md`. `CLAUDE_CODE_SUBAGENT_MODEL` é padrão, não imposição
  (só com `_FORCE=1`), e um mod com hook `agent.spawn` troca o modelo da chamada.
- No Codex, o `spawn_agent` com `multi_agent_v2` copia a conversa por padrão (`fork_turns`):
  revisor independente precisa de `fork_turns: "none"`.
- O princípio "instrução conflitante" ganhou fonte Anthropic (A10, memória do Claude Code); o de
  "mudança por evidência" cita os blocos condicionais de A4/A5.
- Destino informado só pela família ou para mais de um destino tem regra própria; `delegar-agente`
  pergunta o destino em agente autônomo como `escrever-prompt` (eval 07) e não reabre a decisão
  de delegar já tomada pelo fluxo chamador. README alinhado às integrações que existem.
