---
description: Executar uma entrega com SPEC, implementação TDD e PR, ou propor, confirmar, editar ou consultar aprendizados locais do Odin em revisão e SPEC
argument-hint: <entrega, pedido de código, issue ou aprendizado de revisão>
---

# /entregar

Leia `${CLAUDE_PLUGIN_ROOT}/skills/entregar/SKILL.md` na raiz deste plugin e siga seu fluxo.

Pedido inicial: $ARGUMENTS

Para propor, confirmar, editar, retirar ou consultar um aprendizado em ação pontual, leia
`${CLAUDE_PLUGIN_ROOT}/skills/entregar/references/aprendizados.md` e execute o protocolo no
mesmo chat. Use o helper da mesma raiz para consultar ou gravar. Encerre a ação ao mostrar
a proposta ou o resultado.

Para uma entrega solicitada ou em curso, rode o portão de desafio (Step 0.5) antes de planejar.
Siga entrega → SPEC aprovada → branch →
implementação (Solo ou dev-loop, com portão TDD) → validações → commit/PR, sempre com OK explícito
por step. Registre o rastro no Log de execução do arquivo da entrega.
