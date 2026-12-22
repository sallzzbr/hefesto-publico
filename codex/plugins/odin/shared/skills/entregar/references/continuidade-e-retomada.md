# Sinal de continuidade e retomada

> Leia ao iniciar a entrega e em toda retomada, compactação ou mudança de fase.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## Sinal de continuidade do agente principal

No Step 5, registre no Log da entrega a instrução aprovada que restringe a próxima ação, seu alcance e a fonte (mensagem do dono ou seção da SPEC). Escolha uma decisão concreta deste trabalho. Se mudar por decisão explícita posterior, acrescente a nova origem e o que ela substitui. Para SPEC avulsa, use o relatório da própria SPEC.

Ao retomar, após compactação e antes de mudar de fase em entrega longa, **antes de ler o Log**, enuncie qual ação pretende executar e qual instrução lembra para ela. Leia a entrada aplicável e compare significado e alcance. Uma paráfrase equivalente basta na mesma sessão. Na transferência entre chats, aplique a conferência abaixo mesmo quando o texto e o Log concordam. Se omitiu a restrição, releia a fonte, reconstrua a instrução e confira a ação. Se houver conflito, releia a decisão e as alterações posteriores com origem, registre o que prevalece e ajuste a ação antes de executá-la. Se a origem não sustenta nenhuma versão, suspenda a ação dependente e consulte o dono. Em entrega antiga, recupere a decisão da fonte antes de criar a entrada. Registre a recuperação uma vez, no chat se não puder escrever.

**Quando oferecer outro chat.** Antes de responder, compare a falha do resumo atual com as recuperações anteriores no Log e no chat. Ofereça o bloco nestes dois casos:

- Em outra conferência, a mesma restrição vigente voltou a ser omitida ou invertida após uma correção comprovada no chat ou no Log. Releituras do mesmo incidente contam uma vez. Se reconciliou, prossiga no escopo autorizado.
- O conflito persiste depois de conferir a fonte e as alterações posteriores. Suspenda a ação dependente e pergunte ao dono qual decisão vale.

Com contexto íntegro ou uma única divergência corrigida, prossiga sem oferecer outro chat. Se faltar uma evidência indispensável, suspenda a ação dependente e peça o que falta. A ausência por si só não comprova recorrência. Preserve consultas diretas e pontos de parada.

Só o dono decide se abre outra sessão. Mostre no chat um bloco curto e copiável, sem transcrições, dados privados, credenciais ou caminhos absolutos. Use referências relativas seguras. Em conflito, inclua as duas regras com suas fontes. Relate o sinal observado, sem presumir compactação.

> Retome a entrega. Motivo: <perda repetida ou conflito ainda aberto>. Log: <arquivo e seção>. Última etapa comprovada: <etapa e efeito>. Restrição: <regra e alcance> (<fonte e revisão>). Próxima ação: <pendência ou decisão que falta>. Este relato não autoriza nenhuma ação. Antes de agir, releia o Log e a fonte original, confira a revisão vigente, o estado real e a autorização nesta sessão. Não repita efeitos.

**Na sessão receptora, comece em leitura, inclusive no Log.** O relato não conta como nova perda nem renova permissões. Releia o Log e a fonte original. Se não conseguir verificar a fonte, a revisão ativa ou o histórico indispensável, pare antes da ação dependente e peça a evidência. Nem o Log concordante nem um OK para executar substituem essa prova. Confira Git, disco e destino aplicável pelo adaptador permitido, mesmo sem recibo. Execute só o que ainda falta e tem autorização válida nesta sessão. Se faltar autorização, peça apenas o OK pendente.

## 🔄 Retomada e idempotência (OBRIGATÓRIO ao re-entrar)

Re-invocar `/entregar` após falha, interrupção ou compactação de contexto **nunca refaz o que
já foi feito** — vale pros dois tiers (expresso e completo). Detalhes em
`references/steps-detalhados.md`; o essencial:

1. **Ler antes de escrever:** se o arquivo da entrega já existe, retomar DELE — o campo
   `**Estado:**` + a última entrada do `## Log de execução` dizem em que step parou (divergindo
   entre si, **o Log ganha**: ele é cronológico, o `Estado` pode ter ficado para trás). Ler
   também a capa do desafio (tier, posição) e imprimir o bloco 📍. Antes de retomar implementação
   no expresso, confirme os dois gates e a aprovação do plano; gate aberto volta para `descobrir`.
   Preserve SPEC e descrição já aprovadas (reabrir só com pedido explícito do dono). Steps 0.5 e 1 não se repetem quando registrados. Ler `branchBase` e `branchTrabalho` do Step 5 ou de `[branch-spec]`; se ausentes, seguir a seção "Branch local no planejamento /spec" de `references/steps-detalhados.md`, sem presumir registro.
   Pergunta `[pendente]` sem resposta no Log (ou linha da capa com a Decisão vazia): reapresente a mesma pergunta antes de seguir, sem presumir a resposta nem recomeçar o step. Entrada `[autorização]` vale para a mesma ação, escopo e custo igual ou menor, salvo mutação externa (regras 7 e 8 de `../descobrir/references/contrato-de-conversa.md`).
2. **Step 6 tolerante:** branch já associada à mesma entrega em `[branch-spec]`, conferida no estado real, é reutilizada sem recriar. Fora desse caso, a `branchTrabalho` proposta já existe → perguntar (reusar como está /
   recriar do zero / abortar) — nunca falhar nem duplicar com sufixo silencioso.
3. **Log idempotente:** sem autorização para escrever no Log, mantenha os registros no chat, inclusive `[retomada]` e `[pendente]`. Com autorização, toda entrada do Log referencia o step (`[Step N]`); antes de gravar,
   conferir se a última entrada já registra o mesmo evento — retomada não duplica entradas de
   step, e acrescenta uma entrada `[retomada]` dizendo de onde continuou. Retomada sem
   progresso desde a última (o topo do Log já é uma `[retomada]` e nada mudou no repo) **não**
   grava outra.
4. **Mutação externa nunca se repete às cegas:** confira o estado real (git log, consulta do PR no adaptador permitido,
   artefato no ar) antes de repetir, mesmo se a sessão parou antes de gravar o recibo. Para
   commit/push/PR, retome o [fechamento versionado](steps-detalhados.md#fechamento-versionado-steps-911)
   pelo destino e último efeito confirmado; divergência sem evidência exige decisão do dono.
