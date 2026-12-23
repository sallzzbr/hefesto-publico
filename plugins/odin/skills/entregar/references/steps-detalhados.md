# Steps detalhados — aprofundamento do entregar

> Paths do workspace resolvem pela regra única em
> `../../descobrir/references/capa-template.md`; os literais nesta referência são ilustrativos
> do default, não hardcode.

> Carregue a seção certa quando o SKILL.md mandar. O núcleo está no SKILL.md e o fluxo por step, nas references que ele indica;
> aqui ficam templates e critérios expandidos.

## Template de descrição da entrega (Step 2)

Usar as seções aplicáveis — omitir as que não fizerem sentido:

- **OBJETIVO** (1-2 frases)
- **CONTEXTO / OBJETIVO ESTRATÉGICO** (se a entrega pertence a um desafio: qual problema, qual hipótese testa, qual métrica do placar observa)
- **BENEFÍCIOS PARA O PRODUTO**
- **O QUE SERÁ ENTREGUE**
- **REGRAS E LÓGICAS**
- **POSICIONAMENTO / LAYOUT** (se UI)
- **ACESSIBILIDADE** (se UI)
- **DECISÕES TÉCNICAS**
- **CENÁRIOS DE TESTES (QA)**
- **CRITÉRIOS DE ACEITE**

Para bug/correção, focar em: **PROBLEMA**, **CAUSA RAIZ (se conhecida)**, **COMPORTAMENTO ESPERADO**, **CRITÉRIOS DE ACEITE**.

## Step 2 — arquivo da entrega

Para criar uma entrega nova, use `<dirDesafios>/<slug>/entregas/<entrega-slug>.md` (entrega de um desafio; `docs/desafios/` é o default — resolução no contrato da `capa-template.md`) ou `<dirSpecs>/YYYY-MM-DD-<slug>-spec.md` (entrega avulsa, sem desafio; default `docs/plans/`).

Estrutura do arquivo:

- `# Entrega: <título>`
- Linha de vínculo — só em entrega de um desafio: `**Desafio:** <slug> · **Hipótese:** H<n> · **Métrica:** <do placar>`
- Em entrega de issue, grave `**Tarefa:**` no cabeçalho e o retrato datado em seção própria conforme `fonte-de-tarefas.md`.
- `**Tipo:** <software | prompt/skill/agente | script/consulta/automação | dashboard | documento/processo | experimento>` (taxonomia em `tipos-de-entrega.md`, nesta pasta)
- `**Estado:** <planejado | em execução | implementado | validado | parcialmente validado | bloqueado | pronto para merge | pronto para produção | entregue>` — atualizar a cada mudança; `validado` exige evidência no log
- `## SPEC` — formato canônico em `../../dev-loop/references/spec-template.md` (com gate de prontidão preenchido antes do OK; o arquivo completo — vínculo + SPEC + log — é o **Implementation Pack** da entrega)
- `## Log de execução` — cronológico: plano aprovado, FUPs do loop, desvios, reporte final

Entrega vinda do `plano.md` já traz hipótese/métrica — não recriar; completar apenas as seções técnicas que faltarem.

## Gate de qualidade do modo Solo (Step 7) — critérios expandidos

Carregue `../../dev-loop/references/quality-contract.md` no planejamento e mantenha o contrato
aprovado à vista durante a implementação. Em software, o gate usa os mesmos IDs, perfis,
`qualityExecutions`, `qualityInventory` e `qualityReview` do Loop, com declaração de
**autorrevisão, não independente**. Em SPEC-lite registre evidência pela régua do artefato.
No Solo execute `inspecionar-git.mjs quality <paths-json> [base [pendenciasPath]]` e preserve
seu JSON literal. O argumento final opcional é somente o arquivo de pendências resolvido;
use `HEAD` quando não houver base explícita. Só o passe fora dos alvos, arquivos
tocados/declarados, testes, apoio, SPEC e área de implementação. O helper dispensa apenas
arquivo regular não rastreado ou ausente. Pendência exata regular em HEAD ou índice segue
o inventário normal, inclusive mudanças e remoções; recusa entrada somente na base,
diretórios, symlinks e fuga. Flags `skip-worktree` ou `assume-unchanged` em alvos ou pendências recusam
a inspeção. Arquivos alheios marcados só passam com bytes literais, tipo e modo iguais ao
índice; ausência fora das regras sparse sem mudança base–índice é permitida. Diferenças ocultas, erro de
leitura ou índice unmerged recusam com diagnóstico, sem alterar bits Git. Sem o argumento, todas as omissões continuam visíveis.
Não filtre a saída manualmente; aplique a elegibilidade do contrato canônico.

Ausências sparse elegíveis usam um único lote NUL de membership; fallback prepara regras
e configuração uma vez por inventário, sem cache persistente. Symlink interno válido para
arquivo regular é objeto `symlink`, com zero linhas e bytes positivos de `readlink`, sem
ler conteúdo do alvo. No diff, novo link declarado usa `{path,type:"symlink",targetBase64}`.
Registre classificação, destino literal observado (ou bytes escapados/hex identificados),
resolução interna, limitação e inspeção na SPEC local inventariada. Evidência nontext cita
essa linha real da SPEC; nunca uma linha inventada no link. Links externos, dangling,
diretórios, tipos especiais e pendência-link continuam recusados.

1. Confronte cada check com seus alvos aprovados e registre arquivo:linha e observação
   concreta; outro arquivo inventariado não cobre o alvo. Exceção de citar a SPEC exige
   fonte local autorizada, medição textual e linha existente. Para alvo textual
   intencionalmente vazio (`lines: 0`, `bytes: 0`), cite essa SPEC e declare na observação
   o vazio, sua justificativa e forma de inspeção, como para binary/deleted. Não invente
   linha no alvo nem aplique essa exceção a texto com conteúdo.
   Comandos aprovados devem rodar com alvos iguais e
   saída real, sem cache de qualidade; confronte saída e efeito, não só exit 0. Reconcilie
   arquivos tocados/novos, testes protegidos, apoio TDD e SPEC autorizados no inventário;
   extras exigem decisão de escopo, sem incluir notas privadas automaticamente.
2. Confira fontes das convenções e perfis contra a stack real. Dispensa precisa estar aprovada
   e justificada. Não instalar bibliotecas para produzir verde.
3. Reveja P1/P2: código necessário e reuso efetivamente pesquisado. P13 exige foco e clareza,
   não redução de linhas. Interfaces de uso único podem proteger fronteira e testabilidade.
4. Confira coesão e `decomposition`: arquivo tocado >400 linhas novo, que cruza o limite ou
   cresce >40 sobre a base exige decisão de extrair,
   manter com justificativa ou registrar débito fora do escopo. Evite arquivo gigante e
   divisão cega; não refatore o projeto inteiro para atender a um alerta.
5. Confira P17: testes proporcionais ao risco, oráculo independente, negativos e controles
   válidos. Para ramificações, prefira o fluxo mais legível sem criar abstração gratuita.
6. P10: dependência nova exige porquê P1–P5 falharam em SPEC/plano/ADR/PR acessível ou
   comentário útil; cite localização verificável e contexto. Nome de manifesto não basta.
   P18 não exige comentário de processo; JSDoc PT só quando útil ao contrato/manutenção.
7. P14: fora do escopo vira pendência, não diff. Problema no escopo impede declarar o gate
   satisfeito até correção e nova verificação. Exit não zero com relato completo é resultado
   funcional a corrigir/revalidar, quando essa for a causa, não evidência estrutural ausente.
   Falha de ambiente preserva parada operacional; não se corrige no código/teste.

## Self-review do modo Solo — checklist expandido

- ✅ Está de acordo com o **plano** aprovado?
- ✅ Respeita contratos e convenções explícitas do projeto? Confira onde será feita a próxima mudança da regra e corrija no escopo a duplicação ou o acoplamento que o seu diff introduziu.
- ✅ Está **padronizado** (nomenclatura, estilo, idioma)?
- ✅ **Espaçamento/legibilidade:** conforme formatter e convenções resolvidas; sem comprimir passos distintos (`convencoes-formatacao.md`, nesta mesma pasta)
- ✅ Reaproveita o que foi identificado na exploração do Step 4?

## Registro de desvios

> O arquivo de desvios resolve pela regra única (`local_pendencias`, regra 7 do contrato da capa); use sempre o `<arquivoPendencias>` resolvido.

Se durante a implementação aparecer algo **fora do padrão** ou um **problema** (débito técnico, bug pré-existente, inconsistência): anexar ao checklist no `<arquivoPendencias>` resolvido com problema, arquivo e sugestão. Esse arquivo **não é commitado** junto da feature — **nunca incluir no `git add`**. Para garantir que nunca seja versionado por engano sem mexer no `.gitignore` do repo, pode adicioná-lo ao `.git/info/exclude` **deste repo** (com OK do usuário; não usar o gitignore global — afetaria outros repos). Desvio fora do escopo fica para o futuro pela P14, sem perguntar; pergunte "agora ou depois" só quando o desvio impede um critério da SPEC.

**Divisão com a capa:** o arquivo de pendências resolvido é só pra **débito técnico local do repo** (código, teste frouxo, inconsistência achada de passagem). Pendência ou risco **do desafio** — algo que bloqueia gate, decisão em aberto, dependência externa, item do gate de prontidão — vai pra tabela `Pendências e riscos abertos` da capa (`desafio.md`), que é commitada e visível em qualquer máquina. Na dúvida: se perder o item trava o desafio, é na capa.

## FUPs de implementação — log da entrega

Sem opt-in — é local e barato: o rastro da implementação vai direto para a seção `## Log de execução` do arquivo da entrega. Regras (valem pra qualquer entrada):

- **Toda entrada referencia o step** que a gerou, no início: `[Step N]` (ou `[retomada]`) — é
  isso que torna o log retomável e idempotente (protocolo abaixo).
- Pergunta registrada antes de ser feita e autorização do dono seguem o mesmo formato, com a
  marca depois do step: `[Step N] [pendente] <pergunta>` (recebe a resposta quando respondida,
  não é apagada) e `[Step N] [autorização] <data> · <autor> · <ação> · <escopo> · <citação>`
  (regras 7 e 8 de `../../descobrir/references/contrato-de-conversa.md`).
- **Evidência é resumo + link/path** (PR, path do teste) — nunca dump de log nem diff colado inteiro.
- **NUNCA** credenciais, tokens, API keys ou PII.
- Screenshots continuam no PR — não anexar arquivos no log.
- FUP não introduz informação nova: o conteúdo é o que o usuário já viu/aprovou no chat.

**Template — FUP do dev-loop** (Step 7 modo Loop, ao receber o controle de volta):

```markdown
📓 **FUP — dev-loop concluído**
- Critérios automatizados verificados: IDs e evidências. Em `VerificacaoManual`, liste cada ID pendente e sua verificação.
- Conferência do operador: `paraConferir`, `numeros`, `mutacao` e `findingsNaoBloqueantes` do relatório.
- Em todo desfecho, registre revisão do harness, versão carregada, chamadas por fase e papel, duração observada e diferença para a estimativa aprovada. Se faltar medida, identifique o campo indisponível.
- [Step 7] Verificação humana: <ID> · <verificação> · <pendente, aprovado ou reprovado> · <observação humana ou referência> · <próximo passo>.
- 🔴→🟢 TDD: <N> testes escritos no portão; <vermelho confirmado por execução independente | vermelho medido na base <baseRef> | sem vermelho, continuidade por <rebaseline | autorização de <autor> em <data>> (tdd.continuidade)> → verde final
- Vermelho medido (tdd.execucoes): <teste · critério · tipo · exit/tipoFalha · resumo, 1 linha por teste>
- Declaração do operário (tdd.declaracaoDoOperario, só quando disse não ou deixou ressalva): <problemas>
- 🔁 Iterações: <N> rodadas (<findings confirmados vs descartados>)
- 🆘 Consultas: <N> — <decisão de arquitetura em 1 linha cada, se houver>
- 📊 Diff: <arquivos tocados, +/− linhas>; baseRef: <SHA completo da origem aprovada>
- validacaoFinal: <impressao> · comandos <lista> · excluidos <lista> · excluidosNaoRastreados <lista> (o Step 8 e a próxima retomada recalculam com as duas)
```

"Vermelho confirmado" só entra quando `tdd.vermelhoConfirmado` é true. Run com `tdd.continuidade`
(rebaseline ou `autorizacoesTdd`) registra a continuidade e quem a autorizou, nunca vermelho
confirmado.

**Template — FUP de desvio/pendência** (Step 7, junto do registro no `<arquivoPendencias>` resolvido):

```markdown
⚠️ **FUP — desvio/pendência**
- Problema: <1-2 frases> (<arquivo>)
- Decisão: <corrigido agora | registrado para depois no arquivo de pendências resolvido>
```

Cada entrada é acrescentada ao `## Log de execução` na hora — vira uma entrada no log, não um comentário à parte.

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
3. **Confira a posição.** Com registro, use o protocolo de retomada abaixo e confronte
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
   principal, com alterações da própria entrega. Aplique os passos de branch existente antes
   da primeira escrita e registre `[branch-spec]` com a origem conferida. Sem troca, stash,
   reset ou recriação. Se houver alterações alheias, conflito, histórico incerto ou trabalho
   na principal, preserve tudo e resolva a separação antes de escrever. Outra worktree parte
   do commit escolhido e não leva automaticamente as edições locais.
5. Com código já feito, compare a mesma seleção de testes na base isolada e no trabalho atual.
   No Loop use `baseRef` com o SHA completo da origem aprovada e `vermelhoNaBase: true`. Se a base não puder ser medida, siga as
   regras de `rebaselineTdd`. Registre falhas anteriores e diferenças de ambiente. Sem prova
   comparável, mantenha a falha em aberto. Preserve os testes e as aprovações de cada etapa.

## Protocolo de retomada (re-entrada após falha, interrupção ou compactação)

Válido pros dois tiers (expresso e completo). Ao re-entrar no fluxo de uma entrega:

1. **Localizar a entrega:** com arquivo indicado, siga [Entrada pelo meio](#entrada-pelo-meio).
   Sem indicação, varrer `<dirDesafios>/*/entregas/*.md` e
   `<dirSpecs>/*-spec.md` pela entrega do pedido. Considere aberta uma entrega ainda não
   concluída ou cujo fechamento esteja por confirmar no destino escolhido; 1 match → é essa;
   2+ → perguntar qual; nenhum → verificar [trabalho iniciado fora do Odin](#trabalho-iniciado-fora-do-odin). Buscar no default literal quando o
   workspace resolveu outro diretório é o que faz a retomada virar entrega duplicada.
2. **Reconstituir a posição lendo, nunca assumindo:** abrir o arquivo da entrega; o campo
   `**Estado:**` + a última entrada `[Step N]` do Log dizem onde parou (divergindo entre si,
   **o Log ganha** — é cronológico; o `Estado` pode não ter sido atualizado). Ler a capa do
   desafio (tier, fase) e imprimir o bloco 📍. Cruzar com o estado real do repo:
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
   revisão registrada, não retomada). Steps 0.5 e 1 não se repetem quando registrados: classificação,
   tipo vêm do Log; `branchBase` e `branchTrabalho` vêm do Step 5 ou de `[branch-spec]`. Campos ausentes seguem "Branch local no planejamento /spec", sem presumir registro existente.
4. **Working tree sujo é esperado numa retomada.** Na branch associada, preserve o trabalho
   parcial conferido e siga. Separe alterações alheias ou de autoria incerta antes de escrever.
   Nunca troque de branch com mudanças pendentes.
5. **Registrar a retomada:** sem permissão para gravar o Log, mantenha o registro no chat. Com permissão, para os Steps 9–11, use o recibo idempotente descrito em
   [Fechamento versionado](#fechamento-versionado-steps-911). Nos demais passos, uma entrada `[retomada]` no Log — "retomando do Step N: <como a
   posição foi confirmada>" — e seguir do step aberto. Antes de seguir, `[pendente]` sem resposta (ou linha da capa com a Decisão vazia): reapresente a pergunta, nunca presuma a resposta. `[autorização]` registrada vale para a mesma ação, escopo e custo igual ou menor, sem perguntar de novo, salvo mutação externa (item 6). Não duplicar: se a última entrada já
   registra o evento que seria gravado, não gravar de novo; e retomada sem nenhum progresso
   desde a `[retomada]` anterior não gera entrada nova.
6. **Steps com mutação externa (6, 9, 10 e publicação não-software):** são os únicos onde
   repetir cria estrago —
   - branch já existe → primeiro verificar associação e autorização em `[branch-spec]` conforme a seção "Branch local no planejamento /spec"; mesma entrega confirmada reutiliza sem recriar. Fora desse caso, perguntar: reusar como está / recriar do zero / abortar. Antes de
     oferecer "recriar", **listar o que se perde** (`git log <branch> --not <branchBase>
     --oneline`) e exigir OK explícito pra deletar; commit não pushed some do alcance normal.
   - commit/push/PR/publicação já registrados no Log → conferir o estado real antes de
     qualquer repetição; **nunca** re-executar às cegas.
7. **Divergência entre Log e estado real** — os dois sentidos têm tratamentos diferentes:
   - **Log registra, repo não mostra:** antes de concluir que se perdeu, procurar
     (`git log --all --oneline | head -30`, `git reflog -20`, `git stash list`,
     `git branch --contains`) — pode ser branch errada em checkout, reset/rebase, ou hook que
     falhou depois do Log. Achado → reportar onde está e seguir. Não achado → reportar como
     trabalho perdido e perguntar (refazer / abandonar / investigar mais); nunca refazer
     silenciosamente.
   - **Repo mostra, Log não registra** (sessão morreu antes de gravar): reconciliar é
     permitido. Para fechamento, siga o protocolo abaixo; nos demais passos, acrescente a
     entrada `[Step N]` faltante marcada
     `(reconciliada na retomada)` com a evidência real (hash do commit, URL do PR), e seguir.
     Isso não é "reabrir o aprovado": é registrar o que já aconteceu.
   - Dono também não sabe explicar a divergência → não force: registre o item na tabela
     `Pendências e riscos abertos` da capa, marque a entrega `bloqueado` e pare.
8. **Steps sem mutação externa** (validações, leituras, self-review): re-executar é barato e
   seguro — na dúvida sobre a integridade do resultado anterior, rode de novo.

## Fechamento versionado (Steps 9–11)

O **arquivo da entrega**, no destino escolhido, é a fonte de Estado e do Log. Quando houver
desafio, o plano projeta a conclusão na checklist e a capa mostra o mesmo estado na linha
da entrega. Atualize esses documentos juntos, nos paths já resolvidos. Preserve itens
alheios e siga o checklist da capa só para fatos e decisões desta entrega. Uma entrega
avulsa usa apenas seu arquivo. Artefato e registro fora do Git seguem o destino compartilhado
acordado no Step 3 e o recibo da publicação ou aceite aplicável.

| Quando | O que gravar no destino escolhido |
|---|---|
| Entrega validada destinada a PR | Evidência do Step 8, Estado `validado` e registro `[Step 9 · destino]` com remoto e proprietário do head, `branchTrabalho`, repo base e branch alvo. O commit de entrega já contém esses dados, checklist aberta e capa atualizada quando aplicável. O próprio commit é a prova do SHA que contém o registro. |
| Entrega validada em `commit-local` | O diff autorizado do Step 9 já contém a evidência do Step 8, o destino, Estado `entregue`, checklist marcada, capa atualizada e `[Step 11 · fechamento] commit-local`. Confirme a gravação em HEAD antes de reportar. Alteração só no diretório de trabalho é fechamento local pendente. |
| PR aberto e conferido | A branch autorizada recebe um commit documental com Estado `entregue`, checklist marcada, capa atualizada e `[Step 11 · fechamento]` com URL, repo/head/base e SHA do commit de entrega conferido. `entregue` aqui significa entregue para revisão pelo PR, antes de merge ou publicação. |

**Após a criação do PR:** confira a URL e o evento por leitura no serviço autorizado. Se a interrupção foi pedida nesse ponto, encerre no chat, sem gravar nem mesmo uma entrada local de Step 10. Na retomada, a ausência da URL no Log exige consultar o destino antes de agir. Se o fechamento estiver no escopo, use o Step 9 para mostrar o
diff documental e obter autorização de commit e o Step 10 para autorizar o envio do novo SHA
ao mesmo head do PR. Antes do push, reaplique o Step 9b se a revisão estiver ligada; o
parecer anterior continua registrado no intervalo original. Faça push normal para o
mesmo PR e confira a ponta do remoto e `headRefOid` após o envio.

**Retomada:**
1. Leia o destino registrado e verifique o commit local, a branch remota e o PR pelo
   repo/head/base, inclusive se o Log ainda não tiver URL. Compare o head com o commit de
   entrega; um descendente só comprova fechamento se contiver os registros esperados e
   o PR corresponder. Consulte o commit que contém a evidência, além dos arquivos locais.
2. Push confirmado e PR ausente → confira o Step 9b se aplicável e abra somente o PR,
   com autorização corrente.
   PR existente no head esperado → recupere a URL e prepare só o fechamento documental. Sem permissão de escrita, mantenha a proposta no chat.
   Commit de fechamento já existe localmente → confira o diff e só envie com autorização,
   se ainda faltar no remoto. Commit de fechamento já confirmado no destino → apenas reporte.
   Para fechamento local, só faça o commit se ele ainda faltar e estiver autorizado.
3. Use uma entrada de destino e uma de fechamento por entrega. Procure o marcador e a
   evidência no Log inteiro, no diff local e nos commits aplicáveis antes de gravar. Reuse
   o recibo já confirmado e complete apenas o que falta. Em retomada, preencha o recibo
   faltante com as evidências recuperadas. Quando o commit de fechamento já estiver no
   destino, a conferência é só leitura.
4. Com remoto ou PR divergente ou consulta inconclusiva, registre a pendência. Se o PR foi
   fechado ou mergeado antes de persistir o fechamento, consulte o PR no destino e confira
   se a branch alvo recebeu os registros. Se faltarem, peça decisão para a reconciliação
   documental. Preserve a branch alvo e outros PRs. Aguarde autorização
   corrente para qualquer mutação faltante; a consulta pode ser feita na retomada.

## Reporte final (Step 11) — template completo

Reportar com URLs clicáveis:

- ✅ **Destino confirmado:** commit local, PR com URL ou recibo do artefato compartilhado
- ✅ **Entrega:** `<dirDesafios>/<slug>/entregas/<entrega-slug>.md` (log atualizado, checklist do `plano.md` marcada)
- 🧭 **Desafio (se aplicável):** qual hipótese essa entrega testa e qual métrica observar a partir de agora — sugerir agendar o `/acompanhar`
- 📋 **Pendências registradas** no `<arquivoPendencias>` resolvido (se houver)
- 📸 Relembrar de adicionar screenshots ao PR se for feature de UI
- 📋 Resumo do que mudou (1-3 bullets)

## Sinalização ao usuário (exemplos)

Antes de cada step principal, anunciar em 1 frase — curto, específico, escaneável:

- "🧭 Step 0.5 — portão de desafio: isso é tarefa ou desafio disfarçado?"
- "📋 Step 2 — abrindo o arquivo da entrega `entregas/<entrega-slug>.md`..."
- "🔗 Step 3: branch base `<branchBase>` (detectada; corrija se for outra)"
- "🧠 Step 4 — exploração + brainstorming + spec (escada ponytail)..."
- "💸 Step 4 — plano de custo/rigor: sugiro `<perfil>` para gastar menos tokens com segurança..."
- "🌿 Step 6 — criando branch `feat/<entrega-slug>`..."
- "🔁 Step 7 — modo Loop: disparando o `dev-loop` (N unidades, M agentes)..."
- "✅ Step 8: validações + testes (rodando, passo mecânico; verificação com dados reais, sistema externo ou custo pede OK)"
- "🚀 Step 10 — push + PR (preciso do seu OK)"

## Branch local no planejamento /spec

O Step 6 da entrega direta usa esta mesma preparação. Para artefatos versionados no repo, em `/odin:spec` ou pedido de gerar SPEC sem implementar, antecipar a preparação da branch para antes de gravar o arquivo da entrega/SPEC do Step 2. Isso não autoriza implementação, opt-in de execução, commit, push ou PR. Preservar a exceção de `tipos-de-entrega.md` para artefatos fora de Git: registrar destino/versionamento, sem inventar branch ou inicializar repositório.

1. Ler Estado e Log existentes antes de escrever. Inspecionar `git status --short` e a branch atual. Entrega nova exige árvore limpa no início. Na adoção autorizada de trabalho iniciado fora do Odin, siga a regra de retomada na branch ativa. No Step 6 direto, identificar também as alterações de planejamento desta entrega já autorizadas nos Steps 2–5. Alteração alheia ou de origem incerta exige decisão antes de qualquer troca; não trocar de branch com alterações pendentes. Na retomada, alterações da própria entrega podem permanecer na branch correta; se seria necessário trocar de branch, parar e pedir decisão. Prosseguir sem stash, reset ou pull automáticos.
2. Na retomada ou adoção, confira e preserve a origem aprovada, mesmo se a base avançou. Para entrega nova, resolver `branchBase` pelo Step 3, somente por leitura. Obter o SHA completo da branch local com `git rev-parse --verify "refs/heads/${branchBase}^{commit}"` e guardá-lo em `shaBaseAprovado`. Falha encerra a preparação. Um candidato inequívoco é anunciado. Com vários candidatos ou detecção falha, pergunte pela origem e aguarde. Escolher a base não autoriza criar ou trocar de branch. Não combine a escolha da origem com um OK implícito para a ação seguinte. Não escolher silenciosamente outra base nem criar repositório quando Git não estiver disponível.
3. Para branch nova, propor `branchTrabalho` legível pela `convencao_branch` (default `feat/<entrega-slug>`; com issue, propor `feat/<N>-<entrega-slug>` pelo vínculo). Validar com `git check-ref-format --branch`. Apresentar nome, base e SHA e obter OK para criar/entrar na branch antes de gravar a SPEC. Uma pergunta por vez; reutilizar autorização da sessão para a mesma ação e entrega.
4. Branch inexistente: executar o bloco abaixo com os valores já aprovados, na worktree da entrega. A base pode estar aberta em outra worktree. Se a referência local avançou desde a aprovação, parar e resolver a revisão com o dono. Qualquer falha interrompe a escrita da SPEC e o Step 7; conservar a árvore e registrar o diagnóstico.

   ```bash
   git check-ref-format --branch "$branchTrabalho" &&
   shaLocal=$(git rev-parse --verify "refs/heads/${branchBase}^{commit}") &&
   test "$shaLocal" = "$shaBaseAprovado" &&
   git switch -c "$branchTrabalho" "$shaBaseAprovado" &&
   test "$(git branch --show-current)" = "$branchTrabalho" &&
   test "$(git rev-parse --verify HEAD)" = "$shaBaseAprovado"
   ```
5. Branch existente: conferir o Log, o path da SPEC e o estado real. Na primeira adoção, a confirmação explícita do escopo, da branch ativa e da origem pelo dono fornece o vínculo ainda ausente do Log. Associação inequívoca à mesma entrega permite reutilizar sem recriar, renomear ou repetir autorização já registrada. Conferir o nome da branch ativa e, com origem registrada, executar `git merge-base --is-ancestor "$shaBaseAprovado" HEAD` depois de entrar nela. Falha interrompe a retomada; os commits posteriores à criação podem existir. Se pertencer a outra entrega ou a associação estiver ausente/ambígua, perguntar antes de reutilizar ou escolher outro nome; nunca sobrescrever, deletar ou acrescentar sufixo automaticamente. Se estiver ocupada em outra worktree, informar onde está e pedir decisão, sem forçar a troca.
6. Já na branch correta, gravar SPEC e uma entrada `[branch-spec]` no Log com `branchBase`, `shaBaseAprovado`, `branchTrabalho`, path da SPEC e autorização usada. Registrar aprovação da SPEC no Step 4, mesmo sem Step 5. Manter Estado de planejamento até aprovação. Sem commit automático: arquivos não commitados pertencem à árvore de trabalho, não ficam isolados na branch por si só; informar esse estado ao dono.
7. Ao pedir implementação depois, reaproveitar SPEC aprovada e `[branch-spec]`; completar modo/perfil e contrato do Step 5 sem mudar a associação. Step 6 apenas verifica a branch já preparada. SPEC legada sem branchBase ou branchTrabalho exige resolver os campos ausentes e obter autorização antes de criar/trocar branch; registrar a associação somente após conferir a branch correta, sem refazer planejamento aprovado. Não confundir branchBase (nome da base) com baseRef (SHA completo exigido pelo dev-loop).

## Base da entrega no Loop

Antes de iniciar um run novo, inclusive o primeiro depois do Solo, confira a worktree,
a branch de trabalho ativa e a associação com a mesma SPEC. Leia no Log o
`shaBaseAprovado` do Step 5 e de `[branch-spec]`, e o `baseRef` do Loop se já houver.
Passe ao comando `inspecionar-git.mjs base-loop` um objeto JSON com os valores existentes:
`step5` e `branchSpec` para cada registro de origem, e `baseRef` para a base já registrada.
Omita a chave de um registro ausente. Passe esse mesmo objeto como `origemBase` nos args do Loop.

O comando exige pelo menos um registro da origem, resolve o SHA completo (40 ou 64 hex)
do commit, exige concordância entre os registros fornecidos e verifica se o commit é
ancestral de `HEAD`. Com saída válida, registre o SHA completo como `baseRef` no Log e
use-o na cópia de reprodução e no diff acumulado das auditorias e lentes. O preflight do Loop exige os registros, confirma a branch ativa e repete a conferência Git antes de liberar as demais fases. Isso vale
também para uma entrega nova, em que a branch parte diretamente do commit aprovado.

Num Log legado, um dos dois registros de origem basta se for inequívoco. Se a origem
faltar, se os registros divergirem ou se o histórico tiver sido reescrito, interrompa
antes da cópia, auditoria ou chamada do Loop. Recupere o SHA da fonte de autorização
original e associe a referência ao Log quando ela resolver a lacuna. Se faltar fonte
inequívoca, o commit estiver indisponível ou já não for ancestral, peça ao dono que
decida como reconciliar a origem e a branch. Registre a decisão e a evidência que
justifica qualquer correção em nova entrada. Preserve os relatórios e estados
anteriores e só prossiga depois de repetir a conferência com os registros reconciliados.
O merge-base com a branch atual, o reflog isolado e um `baseRef` histórico sem fonte
de aprovação não provam qual origem foi autorizada.

A revisão pré-PR continua calculando seu próprio intervalo com o alvo remoto
atual e a cabeça da entrega, conforme o Step 9b.
