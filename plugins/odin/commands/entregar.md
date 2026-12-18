---
description: Executar uma entrega com SPEC, implementação TDD e PR, ou propor, confirmar, editar ou consultar aprendizados locais do Odin em revisão e SPEC
argument-hint: <entrega, pedido de código, issue ou aprendizado de revisão>
---

# /entregar

Leia primeiro as instruções do projeto. Se o `CLAUDE.md` local ainda não estiver no contexto,
leia-o sozinho com Read, se existir. Aguarde o resultado antes de montar comandos.
Não agrupe essa leitura com defaults pessoais, autenticação ou consultas remotas.
Se o escopo for só o projeto, nem procure arquivos pessoais. Use o adaptador do projeto.

Leia `${CLAUDE_PLUGIN_ROOT}/skills/entregar/SKILL.md` na raiz deste plugin e siga seu fluxo.

Pedido inicial: $ARGUMENTS

Para propor, confirmar, editar, retirar ou consultar um aprendizado em ação pontual, leia
`${CLAUDE_PLUGIN_ROOT}/skills/entregar/references/aprendizados.md` e execute o protocolo no
mesmo chat. Use o helper da mesma raiz para consultar ou gravar. Encerre a ação ao mostrar
a proposta ou o resultado.

Com revisão, SPEC indicada ou trabalho em curso, siga “Entrada pelo meio” em
`${CLAUDE_PLUGIN_ROOT}/skills/entregar/references/steps-detalhados.md`. Só análise termina em leitura.
Com execução autorizada, avance a partir do primeiro gate pendente. Confira o portão de desafio
(Step 0.5), a SPEC aprovada, a branch e o portão TDD antes da implementação de software.
Respeite o serviço permitido pelo projeto e o ponto de parada do pedido, inclusive antes de gravar o Log. Reutilize os OKs válidos para a ação e a sessão.
