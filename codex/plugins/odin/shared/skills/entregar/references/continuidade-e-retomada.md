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

## Regras do Log de execução

Valem para qualquer entrada, desde o Step 0.5:

- **Toda entrada referencia o step** que a gerou, no início: `[Step N]` (ou `[retomada]`) — é
  isso que torna o log retomável e idempotente ([retomada](#-retomada-e-idempotência-obrigatório-ao-re-entrar)).
- Pergunta registrada antes de ser feita e autorização do dono seguem o mesmo formato, com a
  marca depois do step: `[Step N] [pendente] <pergunta>` (recebe a resposta quando respondida,
  não é apagada) e `[Step N] [autorização] <data> · <autor> · <ação> · <escopo> · <citação>`
  (regras 7 e 8 de `../descobrir/references/contrato-de-conversa.md`).
- **Evidência é resumo + link/path** (PR, path do teste) — nunca dump de log nem diff colado inteiro.
- **NUNCA** credenciais, tokens, API keys ou PII.
- Screenshots continuam no PR — não anexar arquivos no log.
- FUP não introduz informação nova: o conteúdo é o que o usuário já viu/aprovou no chat.

## Entrada pelo meio

1. **Leia o pedido antes de abrir uma entrega.** Para só entender ou revisar, siga a inspeção
   do item 1 de [trabalho iniciado fora do Odin](#trabalho-iniciado-fora-do-odin) e pare sem escrita,
   inclusive no Log. Mostre o fluxo, os achados com arquivo e linha, como reproduzir e o que
   ficou sem verificar. Em “revise e corrija”, use a revisão para delimitar a correção já
   autorizada e siga ao primeiro gate pendente sem esperar outro “continue”. Se o dono
   reservou a decisão, pare na revisão. Ela não substitui revisão independente.
2. **Priorize a SPEC indicada**, mesmo fora de `<dirSpecs>` ou sem o sufixo habitual. Se
   o arquivo indicado não existir ou conflitar com a entrega registrada, esclareça antes de
   escrever. Use o arquivo autorizado no workspace como `specPath`, sem mover, duplicar ou
   refazer o plano. Preserve a fonte externa ou colada. Se precisar de arquivo local, use o Step 2
   com o conteúdo aproveitado. Para software, confira `spec-ids.mjs <spec> --quality`.
   A existência da SPEC não prova aprovação. Se faltar contrato, proponha só o complemento
   e siga o Step 4 para aprová-lo antes de executar.
3. **Confira a posição.** Com registro, use a retomada abaixo e confronte
   Log, relatório e árvore atual. Sem registro, aplique a adoção abaixo. No acesso direto
   ao Loop com SPEC avulsa aprovada, registre a origem em `origemBase.avulsa`. Preserve
   a branch autorizada e os limites de custo e escopo. Diga em uma linha o que aproveitou
   e de onde segue. Código pronto ou testes verdes hoje não comprovam TDD. Faltou a prova
   do vermelho com implementação presente? Meça na base isolada (`vermelhoNaBase` no Loop).
   Retome um run só pelo mecanismo do host, sem inventar uma fase de entrada.

## Trabalho iniciado fora do Odin

Sem registro da entrega, um pedido para continuar código, plano ou projeto existente começa
por leitura. Um repositório com histórico, por si só, pode receber uma entrega nova.

1. Localize o pedido original, as instruções, o plano ou a issue, os artefatos e testes pertinentes.
   Em Git, examine branch e worktree, histórico curto, `git status --short`, `git diff --stat`
   e `git diff --cached --stat`. Leia os trechos relevantes e confira arquivos novos do escopo.
   Não inclua segredos nem atribua todas as mudanças da árvore à entrega. Fora de Git, preserve
   os artefatos e indique o que ainda falta para software entrar no Loop. Não inicialize um repo.
2. Resuma o que já funciona com evidência, o que foi começado, o que falta e o que pertence
   a outro trabalho. Reaproveite decisões rastreáveis. Plano sem aprovação, testes antigos e
   código presente não autorizam implementar. Registre as fontes no Log ao criar a entrega.
   Passe pelos gates de entrada e complete apenas decisões, contrato e provas que faltarem.
3. Para adotar uma implementação, identifique o commit **anterior ao trabalho da entrega**.
   Use a origem documentada ou proponha o ancestral comum com a base de destino após conferir
   o intervalo. Se só houver alterações locais sobre uma ponta intacta, essa ponta é candidata.
   Confirme o SHA completo e o recorte com o dono se ainda não aprovados. Nunca escolha o HEAD
   que já inclui o trabalho por conveniência. Confira `git merge-base --is-ancestor "$shaBaseAprovado" HEAD`.
4. Com associação e escopo autorizados, aceite a branch de trabalho **já ativa**, fora da
   principal, com alterações da própria entrega. Aplique o item 5 (branch existente) de
   [Branch local no planejamento /spec](planejamento-da-spec.md#branch-local-no-planejamento-spec) antes
   da primeira escrita e registre `[branch-spec]` com a origem conferida. Sem troca, stash,
   reset ou recriação. Se houver alterações alheias, conflito, histórico incerto ou trabalho
   na principal, preserve tudo e resolva a separação antes de escrever. Outra worktree parte
   do commit escolhido e não leva automaticamente as edições locais.
5. Com código já feito, compare a mesma seleção de testes na base isolada e no trabalho atual.
   No Loop use `baseRef` com o SHA completo da origem aprovada e `vermelhoNaBase: true`. Se a base não puder ser medida, siga as
   regras de `rebaselineTdd`. Registre falhas anteriores e diferenças de ambiente. Sem prova
   comparável, mantenha a falha em aberto. Preserve os testes e as aprovações de cada etapa.

## 🔄 Retomada e idempotência (OBRIGATÓRIO ao re-entrar)

Re-invocar `/entregar` após falha, interrupção ou compactação de contexto **nunca refaz o que
já foi feito**. Vale pros dois tiers (expresso e completo):

1. **Localizar a entrega:** com arquivo indicado, siga [Entrada pelo meio](#entrada-pelo-meio).
   Sem indicação, varrer `<dirDesafios>/*/entregas/*.md` e
   `<dirSpecs>/*-spec.md` pela entrega do pedido. Considere aberta uma entrega ainda não
   concluída ou cujo fechamento esteja por confirmar no destino escolhido; 1 match → é essa;
   2+ → perguntar qual; nenhum → verificar [trabalho iniciado fora do Odin](#trabalho-iniciado-fora-do-odin). Buscar no default literal quando o
   workspace resolveu outro diretório é o que faz a retomada virar entrega duplicada.
2. **Reconstituir a posição lendo, nunca assumindo:** abrir o arquivo da entrega; o campo
   `**Estado:**` + a última entrada `[Step N]` do Log dizem onde parou (divergindo entre si,
   **o Log ganha** — é cronológico; o `Estado` pode não ter sido atualizado). Ler a capa do
   desafio (tier, fase) e imprimir o bloco 📍. Antes de retomar implementação no expresso,
   confirme os dois gates e a aprovação do plano; gate aberto volta para `descobrir`.
   Cruzar com o estado real do repo:
   `git branch --show-current`, `git log --oneline <branch> -20`, `git status --short`,
   e, quando o destino inclui PR, consulte o remoto de entrega e a branch que constam no Log
   com `git ls-remote --exit-code --heads <remotoDaEntrega> refs/heads/<branchTrabalho>`.
   Exit 0 com SHA esperado confirma a presença do commit na ponta remota, inclusive num push
   por SHA sem upstream local. Exit 2 indica ref ausente. Outro erro deixa o estado desconhecido;
   SHA diferente exige reconciliação. Consulte também o PR no repositório alvo pelo head
   da entrega, mesmo quando o Log ainda não traz a URL. Antes de reutilizar revisão, aplique
   a conferência de alvo e intervalo do Step 9b. Em Log antigo sem destino de push, confira o
   head de um PR existente ou o upstream configurado da branch de trabalho. Se nenhum deles
   identificar o destino, confirme remoto e branch com o dono antes de enviar.
3. **Não reabrir o que foi aprovado:** descrição (Step 2) e SPEC (Step 4c) aprovadas não se
   recriam nem se reescrevem em retomada — reabrir só com pedido explícito do dono (e aí é
   revisão registrada, não retomada). Steps 0.5 e 1 não se repetem quando registrados: classificação e
   tipo vêm do Log; `branchBase` e `branchTrabalho` vêm do Step 5 ou de `[branch-spec]`. Campos ausentes seguem
   [Branch local no planejamento /spec](planejamento-da-spec.md#branch-local-no-planejamento-spec), sem presumir registro existente.
4. **Working tree sujo é esperado numa retomada.** Na branch associada, preserve o trabalho
   parcial conferido e siga. Separe alterações alheias ou de autoria incerta antes de escrever.
   Nunca troque de branch com mudanças pendentes.
5. **Log idempotente:** sem permissão para gravar o Log, mantenha os registros no chat, inclusive `[retomada]`
   e `[pendente]`. Com permissão, toda entrada referencia o step (`[Step N]`). Para os Steps 9–11, use o recibo
   descrito em [Fechamento versionado](commit-e-pr.md#fechamento-versionado-steps-911). Nos demais passos, grave
   `[retomada]` com "retomando do Step N: <como a posição foi confirmada>" e siga do step aberto.
   Não duplique: se a última entrada já registra o evento, não grave de novo; retomada sem nenhum
   progresso desde a `[retomada]` anterior não gera entrada nova.
   Antes de seguir, `[pendente]` sem resposta no Log (ou linha da capa com a Decisão vazia): reapresente a mesma pergunta, sem recomeçar o step; nunca presuma a resposta.
   `[autorização]` registrada vale para a mesma ação, escopo e custo igual ou menor, sem perguntar de novo,
   salvo mutação externa (item 6; regras 7 e 8 de `../descobrir/references/contrato-de-conversa.md`).
6. **Mutação externa (Steps 6, 9, 10 e publicação não-software) nunca se repete às cegas.** São os únicos
   steps onde repetir cria estrago: confira o estado real antes, mesmo se a sessão parou sem gravar o recibo.
   - branch já existe → primeiro verificar associação e autorização em `[branch-spec]` conforme
     [Branch local no planejamento /spec](planejamento-da-spec.md#branch-local-no-planejamento-spec);
     mesma entrega confirmada reutiliza sem recriar. Fora desse caso, perguntar: reusar como está / recriar do zero / abortar, sem falhar nem duplicar com sufixo silencioso. Antes de
     oferecer "recriar", **listar o que se perde** (`git log <branch> --not <branchBase>
     --oneline`) e exigir OK explícito pra deletar; commit não pushed some do alcance normal.
   - commit, push, PR ou publicação → confira git log, PR no adaptador permitido ou artefato no ar, e retome o
     fechamento versionado pelo destino e último efeito confirmado. Divergência sem evidência exige decisão do dono.
7. **Divergência entre Log e estado real** — os dois sentidos têm tratamentos diferentes:
   - **Log registra, repo não mostra:** antes de concluir que se perdeu, procurar
     (`git log --all --oneline | head -30`, `git reflog -20`, `git stash list`,
     `git branch --contains`) — pode ser branch errada em checkout, reset/rebase, ou hook que
     falhou depois do Log. Achado → reportar onde está e seguir. Não achado → reportar como
     trabalho perdido e perguntar (refazer / abandonar / investigar mais); nunca refazer
     silenciosamente.
   - **Repo mostra, Log não registra** (sessão morreu antes de gravar): reconciliar é
     permitido. Nos Steps 9–11, siga o fechamento versionado; nos demais, acrescente a
     entrada `[Step N]` faltante marcada
     `(reconciliada na retomada)` com a evidência real (hash do commit, URL do PR), e seguir.
     Isso não é "reabrir o aprovado": é registrar o que já aconteceu.
   - Dono também não sabe explicar a divergência → não force: registre o item na tabela
     `Pendências e riscos abertos` da capa, marque a entrega `bloqueado` e pare.
8. **Steps sem mutação externa** (validações, leituras, self-review): re-executar é barato e
   seguro — na dúvida sobre a integridade do resultado anterior, rode de novo.
