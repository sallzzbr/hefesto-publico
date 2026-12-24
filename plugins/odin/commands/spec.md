---
description: Formalizar ou validar SPEC sem iniciar implementação
argument-hint: <entrega, plano ou descrição>
---

# /odin:spec

Leia primeiro as instruções do projeto. Se o `CLAUDE.md` local ainda não estiver no contexto,
leia-o sozinho com Read, se existir. Aguarde o resultado antes de montar comandos.
Não agrupe essa leitura com defaults pessoais, autenticação ou consultas remotas.
Se o escopo for só o projeto, nem procure arquivos pessoais. Use o adaptador do projeto.

Leia `${CLAUDE_PLUGIN_ROOT}/skills/entregar/SKILL.md` na raiz deste plugin. Se o pedido se limitar
a consultar aprendizados, aplique o protocolo em
`${CLAUDE_PLUGIN_ROOT}/skills/entregar/references/aprendizados.md` e conclua a consulta no chat.

Para uma SPEC solicitada, siga o fluxo de `entregar` até a aprovação da SPEC (Step 4), com a preparação local descrita em `${CLAUDE_PLUGIN_ROOT}/skills/entregar/references/planejamento-da-spec.md`, seção "Branch local no planejamento /spec". Antes de gravar a SPEC, detectar `branchBase`. Escolher a base não autoriza criar ou trocar de branch. Com a base definida, propor `branchTrabalho` pelo nome da entrega e obter OK para criar e entrar na branch local. Carregar o template canônico `${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/references/spec-template.md`.

Pedido inicial: $ARGUMENTS

Objetivo: produzir ou validar uma SPEC aprovada — critérios de aceite verificáveis, mapa
critério↔teste, non-goals, restrições, unidades paralelizáveis. NÃO iniciar implementação, NÃO
pedir opt-in multi-agente, fazer push ou abrir PR. Criação de branch local autorizada não inicia implementação; sem commit automático. Pode registrar um perfil de execução sugerido para
uso futuro; a decisão de executar fica para uma chamada posterior.
