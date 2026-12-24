# Fluxo principal: Steps 9 a 11

> Leia antes de preparar stage, commit, revisão cruzada, push, PR ou fechamento.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

### Step 9 — Commit (PEDIR OK — NUNCA sem autorização)

Resolva o destino antes de preparar o diff, conforme `abrir_pr_padrao`. O pedido explícito da
rodada prevalece. Com `perguntar`, pergunte quando o dono ainda não escolheu. Registre o destino
e prepare os campos já comprovados no arquivo da entrega, na checklist e na capa conforme o
[fechamento versionado](#fechamento-versionado-steps-911).
Esses paths e o diff de seus registros entram na autorização do commit junto com o artefato. Esta preparação vale para o commit de entrega.

Antes de preparar o commit, inspecione TODO o índice com
`git diff --cached --no-ext-diff --no-textconv` e a lista de paths. Preserve qualquer conteúdo
preexistente: se for alheio ao escopo ou a origem de um trecho estiver incerta, pare e resolva
com o humano. Não remova do stage, sobrescreva ou inclua silenciosamente alterações de outra
tarefa. Mesmo um path autorizado pode conter trechos anteriores não autorizados.

Mostre a lista exata de arquivos, o diff proposto e a mensagem
(`<type>(<scope>): <subject>` + body opcional) via `AskUserQuestion`. Após OK explícito,
substitua os marcadores abaixo por paths literais e JSON com quoting correto. Use lista de
arquivos, não diretórios/globs; rename exige origem e destino. Exclua o path resolvido de
pendências, segredos e arquivos alheios. Então:

```bash
git --literal-pathspecs add -- <paths-específicos>   # NUNCA git add -A nem git add .
node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/inspecionar-git.mjs" staged '<array JSON dos paths autorizados>' &&
  git commit -m "<mensagem + Co-Authored-By: Claude <noreply@anthropic.com>>"
```

O helper lê todos os paths staged, sem alterar o índice: stage vazio ou arquivo fora da
lista retorna exit 1 e impede o commit encadeado. Preserve o diagnóstico e resolva a causa;
não contorne o veto. A conferência de paths complementa a leitura do diff, não aprova seu
conteúdo. Confira novamente se algum processo alterar o índice entre a revisão e o commit.

Após o commit, capture o SHA completo e confira os registros no próprio commit. Para PR,
use esse SHA na conferência do Step 10 e no recibo versionado do Step 11. Em commit-local,
o commit contém o fechamento e o próprio Git identifica seu SHA.

Exclua o `<arquivoPendencias>` resolvido. Hook falhou → NOVO commit (não `--amend`).

### Step 9b — Revisão cruzada antes do PR

Recupere do Step 9 o destino resolvido com `abrir_pr_padrao`. Em retomada legada sem destino,
aplique a mesma regra: o pedido explícito da rodada prevalece e `perguntar` significa perguntar
se ainda faltar escolha. Com `commit-local`, confirme que o próprio commit contém o
fechamento e siga ao Step 11 sem despachar revisor nem fazer push. Com `pr`, confirme a
branch e o repositório alvo; push e abertura seguem a autorização do Step 10.

Quando o destino inclui PR, resolva `revisao_cruzada_pre_pr` pelos defaults e pelo pedido da rodada.

- **Desligada** (default). Registre `[Step 9b] desligada | SHA da entrega | revisão independente pendente` e siga ao Step 10. Preserve qualquer parecer independente já registrado com seu próprio escopo.
- **Ligada**. Confirme o repositório e a branch **alvo do PR** antes de pedir ou reutilizar parecer. Resolva o intervalo conforme a regra abaixo. Despache um revisor em contexto limpo, com a SPEC, as convenções, o alvo e os dois SHAs do diff. Use outro modelo quando solicitado e disponível, ou uma sessão nova autorizada. No Claude, o conector Codex é uma opção quando disponível. Peça a leitura do diff desse intervalo, com acesso somente de leitura, e um parecer com alvo, base, cabeça, achados com localização e cenário, bloqueantes e limitações. O revisor não recebe a conversa do autor nem conclusões das lentes.
- **Indisponível**. Se o mecanismo autorizado não estiver acessível, a chamada falhar ou o parecer vier sem veredito ou com outro alvo ou intervalo, registre `[Step 9b] indisponível | alvo e SHAs conhecidos | tentativa e causa | revisão independente pendente`. Informe a pendência antes do push. Se o dono exigiu a revisão, aguarde parecer válido ou decisão explícita de prosseguir com a pendência. Quando a escolha veio só do default, declare a pendência também no PR autorizado.
- **Executada**. Registre `[Step 9b] executada | repo e branch alvo | SHA do alvo consultado | base do diff | cabeça | revisor e contexto | parecer ou link | bloqueantes e limitações`. Bloqueante volta à correção e validação. Reuse um parecer completo somente para o mesmo alvo, intervalo, escopo e revisor solicitado. As lentes do dev-loop não preenchem esta entrada.

**Como conferir o intervalo do PR.** Na worktree da entrega, leia o SHA completo de `git rev-parse --verify 'HEAD^{commit}'`. Consulte a branch no remoto que corresponde ao **repositório base** do PR, inclusive em forks. Use `git fetch --no-tags <remotoBase> refs/heads/<branchAlvo>` e, após sucesso, capture o SHA completo de `git rev-parse --verify 'FETCH_HEAD^{commit}'`. Execute `git merge-base --all <SHA-do-alvo> <SHA-da-cabeça>` e exija uma única base. O revisor lê `git diff <base-do-diff> <SHA-da-cabeça>`. O `baseRef` histórico do dev-loop continua no Log para o trabalho do loop. Falha de consulta, base ausente ou ambígua deixa o intervalo da revisão pendente.

Se o parecer cruzado trouxer um achado confirmado, o agente principal pode oferecer o
[protocolo local](aprendizados.md) na conversa do dono. Preserve o contexto
limpo do revisor independente e a autorização separada do Step 10.

### Step 10 — Push + abrir PR (PEDIR OK)

Com destino `commit-local` resolvido no Step 9b, encerre localmente conforme o Log. Para PR, confira autorização e alvo. Leia `branchTrabalho` do Estado/Log da SPEC e confira `git branch --show-current`. Divergência interrompe o envio. Resolva `remotoDaEntrega` e o repositório base pelo destino aprovado. Antes do push confira o destino que consta no Log versionado (remoto, `branchTrabalho`,
repo e branch alvo) e capture o SHA a enviar. Com parecer válido do Step 9b, repita a conferência do intervalo antes do push e da abertura. Mudança de repositório alvo, branch alvo, base efetiva ou cabeça reabre o Step 9b. Se apenas a ponta do alvo avançou e o intervalo efetivo continua igual, registre a nova ponta. O parecer cobre o diff examinado. A integração com os novos commits do alvo depende das verificações sobre a base atual. Envie o commit examinado (`git push "$remotoDaEntrega" "$shaCabeca:refs/heads/$branchTrabalho"`) e confira no remoto da entrega o SHA da branch enviada. Nos demais casos autorizados use `git push -u "$remotoDaEntrega" "refs/heads/$branchTrabalho:refs/heads/$branchTrabalho"`. Em todos os casos, confira o SHA efetivamente recebido pela branch remota e inclua a evidência no recibo do Step 11. Falha de consulta ou divergência exige reconciliação.

Com issue vinculada, mostre no OK a linha de fechamento ou referência calculada por `references/fonte-de-tarefas.md`. Preencha o **template de PR do repositório** (senão gere no idioma detectado). No GitHub com `gh` autorizado, defina `headDaEntrega="$branchTrabalho"` para o mesmo repositório. Em fork, resolva o proprietário do repositório de envio e use `headDaEntrega="$donoDoFork:$branchTrabalho"`. Abra com `gh pr create --repo <repoBase> --base <branchAlvo> --head "$headDaEntrega" --title "<type>(<scope>): <subject> [<entrega-slug>]" --body-file <arquivo>`, usando o head qualificado quando houver fork. Em outro serviço, consulte e abra pelo adaptador escolhido, sem repetir uma abertura existente. Para qualquer provedor, confira os campos equivalentes. Compare `headRefName` contra `branchTrabalho` e `headRefOid` contra o SHA enviado antes de registrar sucesso e a URL. Com revisão executada, confira o repositório, `baseRefName`, `baseRefOid` e `headRefOid` que o PR realmente recebeu. Recalcule a base efetiva com esses SHAs. Se o alvo ou o intervalo divergir, registre o parecer anterior no escopo original e reabra a revisão antes de comunicar o PR como revisado.

Se o pedido terminar na confirmação do PR, reporte URL e SHA no chat e pare aqui, antes de qualquer escrita de recibo, inclusive no Log local.

### Step 11 — Fechar a entrega

Confira o [fechamento versionado](#fechamento-versionado-steps-911)
no destino escolhido. Com PR verificado e fechamento autorizado, grave Estado, checklist, capa e o recibo do PR em
um commit documental autorizado na própria branch da entrega e confirme seu envio. Em
`commit-local`, esses registros já fazem parte do commit do Step 9. Para artefato fora do
Git, use o registro compartilhado definido no planejamento.
Somente após a conferência faça o [reporte final](#reporte-final-step-11), com a URL, quando houver. Sugira
`/acompanhar` quando houver dados da hipótese. Com fonte GitHub, ofereça promover as
pendências do Step 7 ou comentar/fechar conforme `references/fonte-de-tarefas.md`, com a
autorização própria. **Regressão de estado** exige entrada no Log com o motivo.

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

## Reporte final (Step 11)

Reportar com URLs clicáveis:

- ✅ **Destino confirmado:** commit local, PR com URL ou recibo do artefato compartilhado
- ✅ **Entrega:** `<dirDesafios>/<slug>/entregas/<entrega-slug>.md` (log atualizado, checklist do `plano.md` marcada)
- 🧭 **Desafio (se aplicável):** qual hipótese essa entrega testa e qual métrica observar a partir de agora — sugerir agendar o `/acompanhar`
- 📋 **Pendências registradas** no `<arquivoPendencias>` resolvido (se houver)
- 📸 Relembrar de adicionar screenshots ao PR se for feature de UI
- 📋 Resumo do que mudou (1-3 bullets)
