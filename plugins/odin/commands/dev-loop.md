---
description: Rodar o dev-loop somente com spec/plano aprovado, perfil de custo e opt-in
argument-hint: <spec ou plano aprovado>
---

# /dev-loop

Use a skill `dev-loop`.

Pedido inicial: $ARGUMENTS

Com SPEC indicada, trabalho anterior ou revisão, siga “Entrada pelo meio” em
`${CLAUDE_PLUGIN_ROOT}/skills/entregar/references/steps-detalhados.md`.
Se o pedido for só de revisão, encerre em leitura antes de iniciar o Loop.

Antes de executar, confirme que existe spec/plano aprovado, apresente o perfil de custo/rigor
sugerido (Econômico / Balanceado / Máximo) **e o tiering de modelo/effort por step** (defaults
`dev_loop_*` de `~/.claude/odin/defaults.md` + embutidos do harness), deixe o usuário ajustar
modelo/effort por step para a rodada (dentro da whitelist do harness — promoção só dentro do
papel, haiku só nos steps mecânicos), e só então peça o opt-in explícito de custo multi-agente
que faltar. Reutilize o opt-in registrado para a mesma ação e escopo, com custo igual ou menor.
Sem contrato aprovado, mantenha o Loop bloqueado e encaminhe a `entregar` para completar só o que faltar.
