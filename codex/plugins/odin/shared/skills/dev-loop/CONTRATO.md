---
name: dev-loop
description: >-
  Use quando já existe SPEC/plano aprovado e o usuário pede "roda o dev-loop", "implementa em
  loop", "continue o loop desta SPEC", "implementação multi-agente", "spec driven", "loop até passar", perfil
  Econômico/Balanceado/Máximo de execução ou /dev-loop. Também é usado pela skill `entregar`
  (gate de implementação, modo Loop). SOMENTE software/código: entrega não-software (dashboard,
  documento, processo, experimento, prompt) roda no modo Solo da `entregar`, nunca aqui. Não use
  para trabalho novo sem spec/plano, mudança trivial, ou pedido de multi-agente ainda sem SPEC;
  nesses casos roteie para `entregar`.
---

# Dev-Loop — harness spec-driven, multi-agente

> Paths do workspace resolvem pela regra única em
> `../descobrir/references/capa-template.md`; os literais nesta skill são ilustrativos do
> default, não hardcode. Raiz do plugin: `${CLAUDE_PLUGIN_ROOT}`

## ⚡ Confirmação de ativação (OBRIGATÓRIO)

Primeira linha, antes de qualquer outra coisa:

```
🔁 Skill `dev-loop` ATIVADA — verificando a SPEC e a autorização de custo.
```

## Depois de uma compactação

Resumo automático na conversa? **Releia esta skill** (invoque `dev-loop` de novo ou leia este arquivo)
e os arquivos da fase atual em **Leitura por fase**, antes de agir. O Claude Code só devolve o
começo de cada skill e pode descartar as mais antigas; as references não voltam. Reler não refaz
trabalho nem renova autorização: confira no Log o opt-in, o teto aprovado e o run em curso.
Aplique antes o [sinal de continuidade](../entregar/references/continuidade-e-retomada.md#sinal-de-continuidade-do-agente-principal),
que vale também nas mudanças de fase de entregas longas. Na SPEC avulsa, plante o registro no relatório ao iniciar.

## Portões humanos (nenhum perfil remove)

1. **SPEC aprovada** pelo dono, no formato de `references/spec-template.md`. Trabalho novo sem
   SPEC ou plano volta à `entregar`.
2. **Opt-in de custo** explícito, em chamadas previstas, com complexidade, perfil, tiering e
   `orcamentoChamadas`. A IA recomenda o menor gasto seguro; o dono escolhe. Sem opt-in, siga o
   fallback sequencial. Autorização válida se reutiliza sem ampliar custo nem escopo.
3. **Branch de trabalho** fora da principal, reutilizada ou criada com OK. O harness não cria branch.
4. **Portão TDD**: nada de implementação antes de reproduções vermelhas pelo motivo certo e
   controles de preservação verdes. No Loop, continuar sem vermelho exige `autorizacoesTdd` com a frase
   literal do dono e perfil Máximo do harness. Nunca presuma essa autorização. Código que já existe não
   se reverte: o vermelho é medido na cópia da base ou, sem medição possível, vai por `rebaselineTdd`.
5. **Desfecho `escalado`, furo na SPEC ou mudança dela** (inclusive o `Tipo` de um critério): decisão do dono.
6. **Commit, push e PR**: só pelos steps da `entregar`, com OK explícito. O harness nunca commita.

## Invocar o harness (resumo; a regra completa é `references/invocar-harness.md`)

Leia a reference inteira antes de cada invocação ou retomada. Ela traz o literal dos args.

1. Rode `node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/preflight-loop.mjs" instalacao claude <raiz-carregada> [raiz-marketplace-local]`
   e registre no Log `versaoPlugin`, `revisao` e avisos.
2. SPEC nova ou alterada: rode antes o ensaio do portão até `ensaiado`.
3. Chame a tool **Workflow** com `scriptPath` absoluto devolvido pelo preflight
   (`${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/harness/loop.mjs`), nunca por nome.
   Args de todo run: `workspaceRoot`, `scriptsDir`, `specPath`, `branch`, `perfil`,
   `validacoes`, `hoje`, `versaoPlugin`, `origemBase` e, quando aprovado, o teto `orcamentoChamadas`.
   `baseRef` é o SHA completo da origem aprovada. No Balanceado passe `riscoRevisao`.
4. Confira a revisão do harness no transcript com a do preflight. Retomada exige a mesma
   versão e o mesmo identificador; divergência pede run novo.
5. Fallback de modelo é do script: não trate, não pergunte, não faça probe.

**Desfechos** (trate por `references/desfechos.md`): `verde` → relatório no Log e volta ao Step 8 da
`entregar`. `bloqueado` → siga `detalhe` e `acao`; em `VerificacaoManual`, colha a observação
humana. `escalado` → apresente e aguarde o dono. `erro` → `resumeFromRunId`, salvo
as exceções que pedem run novo. Nunca reinicie para renovar o saldo.

## NUNCA fazer

- ❌ Rodar o harness sem spec aprovada, sem branch de trabalho, ou sem opt-in de custo
- ❌ Rodar pra entrega não-software (isso é modo Solo da `entregar`, trilha por tipo)
- ❌ Re-implementar o loop em prosa quando a tool Workflow existe — o script É o protocolo
- ❌ Começar implementação com o portão TDD aberto, ou editar teste pra fazê-lo passar
- ❌ Reverter, fazer stash ou descartar implementação existente para fabricar vermelho (use `rebaselineTdd`)
- ❌ Presumir autorização do dono, ou editar controlador ou estado para destravar o portão
- ❌ Ignorar um `status: "escalado"` e reinvocar sem decisão humana
- ❌ Autorar spec de trabalho novo por aqui — exploração/brainstorming/spec são da `entregar`
- ❌ Commit/push/PR por conta própria (o harness aplica diffs na working tree; commits são da `entregar`, com OK)
- ❌ Relatório sem casa: todo run persiste no log da entrega ou no arquivo da spec avulsa

## Portas de entrada

| Situação | O que fazer |
|---|---|
| Invocado pela `entregar` (modo Loop) | Spec aprovada + perfil + opt-in já dados; branch conferida no Step 6 → invocar o harness |
| Direto, com spec aprovada | Validar formato + gate de prontidão → Plano de custo/rigor → opt-in → **garantir branch de trabalho** (reutilizar a branch autorizada ou criar `feat/<slug>` com OK, sempre fora da principal) → invocar o harness |
| Direto, com plano aprovado sem spec formal | Formalizar no template (**regra do planner**, em `references/entrada-e-plano-de-custo.md`) + aprovar com o humano → seguir a linha de cima |
| "Multi-agente"/"loop" sem spec/plano | NÃO executar; rotear pra `entregar` |

No fallback sequencial há só autorrevisão: registre **revisão independente pendente** até a
revisão humana no PR ou o parecer de outro contexto autorizado (`references/quality-contract.md`).

## Leitura por fase

Não aja numa fase só com este resumo: leia antes o arquivo dela.

| Quando | Leia |
|---|---|
| Antes do opt-in; plano sem SPEC formal | `references/entrada-e-plano-de-custo.md`, `references/spec-template.md` |
| Papéis, limites e continuação do Loop | `references/principios-e-continuidade.md` |
| Planejar, implementar, auditar; erro de inventário | `references/qualidade-e-ponytail.md`, `references/quality-contract.md`, `references/escada-ponytail.md` |
| SPEC nova ou alterada, antes do run | `references/ensaio-do-portao.md` |
| Portão TDD, bloqueio dele, retomada com código pronto, testes legados | `references/portao-tdd.md` |
| Montar `validacoes`; falha de validação ou mutação; antes de apresentar o relatório | `references/validacao-e-mutacao.md` |
| Toda invocação ou retomada; sessão sem os tipos Odin | `references/invocar-harness.md` |
| Chegou o resultado; onde gravar o relatório | `references/desfechos.md` |
| Parou em `spec:inventario` ou falta o vínculo do vermelho | `references/recuperar-inventario.md` |
| Sem opt-in ou sem a tool Workflow | `references/fallback-sequencial.md` |
| Entender ou ajustar as lentes | `references/protocolo-revisao-adversarial.md` |
| Perguntar algo ao dono | `../descobrir/references/contrato-de-conversa.md` |
