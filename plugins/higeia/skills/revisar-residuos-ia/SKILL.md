---
name: revisar-residuos-ia
description: "Review local Git worktrees and workflow leftovers. Use when o usuário pedir para arquivar worktrees abandonadas, conferir push antes de remover, revisar worktrees antigas, localizar temporários ou entender o que sobrou de sessões de IA."
---

# Revisar resíduos de IA

## Entrada e execução

Requer Node.js 22+ e Git. Use a raiz informada pelo usuário ou o diretório atual. O script entrega JSON na saída padrão. Execute no workspace do usuário, passando o caminho real da raiz escolhida.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/diagnostico.mjs" residuos --root "<diretório>"
```

## Investigação e saída

A raiz pode ser um repositório ou uma coleção de projetos. O coletor procura repositórios até três níveis e lê as worktrees registradas em cada um. Para investigar diretórios do Codex fora da coleção de projetos, repita com a raiz de worktrees configurada no aplicativo. A opção `--base REF` seleciona uma referência de comparação conhecida. Reporte a base local e o commit examinado. Separe integração por ancestralidade, commits exclusivos, ausência de upstream e squash ou rebase inconclusivo. Quando o estado de um PR for relevante e houver acesso de leitura já autorizado, confira repositório, base e ponta exata pelo provedor. Se faltar acesso, mantenha essa limitação no relatório.

Dê prioridade a modificações locais, arquivos novos ou ignorados, submódulos, operações em curso, worktrees travadas e HEAD destacado. Uma referência com último commit há 14 dias entra para triagem. Identifique o dono, a atividade da sessão, o plano de recuperação e a natureza de arquivos exclusivos antes de sugerir qualquer descarte. Se o aplicativo tiver mecanismos próprios de preservação e restauração, indique onde conferir o chat. Para execuções e temporários, identifique pasta, executor e evidência de conclusão. Sem essa evidência, marque o estado desconhecido.

Entregue quantidades, exemplos com nome de projeto e branch, evidência local, dúvidas que alteram a recomendação e o próximo passo de leitura. Use “preservar”, “revisar” ou “integração confirmada na base local”.

Abra o relatório com o potencial condicional em bytes e em unidade legível, a capacidade do volume e a proporção `100 × potencialBytes / capacidadeBytes`. Use casas decimais suficientes para distinguir ganhos pequenos de zero. Mostre os itens que mais contribuem e as verificações pendentes. Informe à parte o volume a preservar, hard links excluídos, a métrica usada e quaisquer limites da varredura. Se houver vários volumes, apresente o percentual de cada um. Para totalizar ambientes e resíduos em várias raízes, use o mesmo coletor em modo `espaco --root "<raiz>" --root "<outra raiz>"`; ele desconta sobreposições. O ganho efetivo só pode ser medido após uma limpeza.

Para uma dúvida concreta de projeto, repita o diagnóstico na raiz desse projeto com `--memoria "termo"` e, se pertinente, `--branch "nome"`. O coletor usa `munin contexto` em leitura e filtra registros do projeto ou branch. Cite ID e data de uma nota relevante e confronte com evidência atual. Se faltar Munin, escopo ou resultado, siga com os dados locais. Evidência insuficiente mantém o item em revisão.

O diagnóstico termina aqui. Mantenha a saída na conversa.

## Conferir uma execução de workflow

O inventário reconhece registros nas pastas de artefatos do projeto. Para examinar uma execução em outro local, acrescente `--execucao "<caminho>"` ao comando de resíduos. Um caminho relativo parte da raiz examinada. No Claude, indique o arquivo `wf_*.json` da execução. Os registros locais também podem estar em `projects/<projeto>/<sessão>/workflows/` no perfil do Claude. O registro informa o estado e o desfecho mesmo quando a origem está em conferência.

Para verificar os arquivos, o coletor usa a pasta declarada no registro ou o evento da transcrição com os mesmos IDs de sessão, execução e tarefa. Se a origem estiver fora do escopo, rode a consulta com `--root` em uma pasta que a inclua. Origem desconhecida, divergente ou com link no caminho exige confirmar a pasta física na sessão original. Um caminho relatado só identifica um arquivo local quando há `caminhoVerificado`. Se a pasta registrada foi removida, recupere-a antes de reinvocar e confira os efeitos anteriores na mesma sessão.

No Codex, indique o diretório do run ou seu `state.json`. Para uma execução identificada do Hefesto, repita a consulta com `--execucao "<diretório do run>" --pacote-codex "<instalação do plugin de origem>"`. Localize a instalação de Odin, Mimyr ou Hermes pelas informações do cliente. Use somente o pacote de confiança que executou o workflow. O coletor chama o comando de leitura `proximo` do controlador instalado. Esse comando reproduz as respostas salvas em memória e mostra as próximas solicitações. Se a versão divergir, mantenha o estado desconhecido.

Informe o executor, o ID, o registro consultado e o estado observado. Em execução concluída, mostre o desfecho do controlador, inclusive bloqueio ou erro. Atribua os caminhos de `entregas`, `paraRevisao` e `intermediarios` ao relato do executor. No Hermes, um render escalado e seu pacote aguardam decisão humana. Mesmo um resultado verde precisa de aprovação humana antes da publicação. No Codex, `arquivosTocados` identifica trabalho já registrado nas respostas. O coletor confere se o arquivo existe na raiz informada. Caminhos externos, links e caminhos ambíguos exigem conferência à parte. A presença de um arquivo ainda deixa o conteúdo e a aprovação para revisão. Conserve as definições do projeto, o checkpoint, os intermediários e os itens sem origem comprovada.

Apresente `proximaAcao` quando o diagnóstico orientar uma nova validação. Se o pré-voo do Hermes ou os checks do Mimyr já devolveram uma resposta, a mesma chamada pode repetir o resultado salvo depois da correção do ambiente. Preserve o render ou os capítulos e valide os arquivos existentes. Fazer o workflow inteiro de novo exige conferir os efeitos, o escopo e os custos. Quando houver `retomar`, apresente a orientação com suas condições e o ID indicado. No Claude, confira atividade, pausa e falha da chamada no painel da sessão original. [Como o Claude decide quais agentes executar de novo](https://code.claude.com/docs/en/workflows#which-agents-run-again)

No Claude, um erro que o controlador tolerou pode ser o ponto de início do replay. A partir dele, até as chamadas já concluídas podem repetir trabalho e custos. Para um run encerrado em erro, indique `resumeFromRunId` apenas quando o controlador pedir, relatar falta de resposta e o histórico completo mostrar que só a chamada final falhou na fase correspondente. Identifique essa chamada pelo índice e pelo nome. Histórico incompleto ou inconclusivo pede conferência em `/workflows`.

No Codex, `aguardando` indica pedidos pendentes. A atividade da sessão fica desconhecida. Confira quem está atendendo ao pedido antes de sugerir qualquer continuação. Uma trava sem escritor confirmado ou um `state.tmp` exige conferir a recuperação no runtime do executor.

## Arquivamento solicitado

Para preparar um arquivamento, trabalhe fora da worktree alvo. Identifique repositório, caminho físico, branch de destino do merge e remoto do projeto. Confira o dono e o estado da sessão no executor. Um chat encerrado ou a confirmação explícita de quem usa a worktree pode estabelecer inatividade. Idade e ausência de resposta do Munin, sozinhas, deixam a sessão em revisão. Worktrees administradas por aplicativos devem seguir o fluxo do aplicativo.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/arquivar-worktree.mjs" prever --repo "<projeto>" --worktree "<worktree>" --remoto "<remoto>" --base "<branch-base>"
```

A prévia consulta a ponta atual da base no servidor. Se o commit da base faltar localmente, informe a necessidade de fetch e repita a prévia após a atualização. Para squash ou rebase de um PR conhecido do mesmo repositório no GitHub, acrescente `--pr <número>` com o CLI gh autenticado. A prova exige a ponta exata enviada ao PR e o commit integrado alcançável na base atual. Sem prova de merge, trate o trabalho como exclusivo. Com menos de 14 dias desde o sinal Git mais recente (commit, HEAD, índice ou reflog), preserve.

Para aplicar, use os mesmos argumentos com `aplicar --plano <id> --inativa`. Faça isso somente com inatividade confirmada e autorização para a ação e o destino apresentados. Uma política já autorizada que cubra o alvo e o destino dispensa repetir a pergunta. Um pedido de diagnóstico ou prévia termina na leitura. Em caso de arquivos modificados, novos ou ignorados, informe a pendência e siga a opção de seleção abaixo quando o usuário pedir para arquivar parte do trabalho.

Em uma branch exclusiva, o executor faz um push normal quando necessário e lê novamente a referência no destino de envio. Só remove o checkout quando o commit confere. Se houver erro após o push, reporte o estado e gere outra prévia para retomar. Informe o caminho retirado, base, branch e commit de recuperação. A branch local permite restaurar com `git worktree add <nova-pasta> <branch>`.


### Arquivar alterações selecionadas

Acrescente `--selecionar "<arquivo relativo>"` uma vez por arquivo, `--branch-arquivo "<nova branch>"` e `--destino-local "<pasta nova>"` à prévia. A pasta deve ter um pai existente, ficar fora dos checkouts e estar no mesmo volume. Mostre a seleção, as exclusões, `foraDaSelecao` e `commitsNaoConfirmadosNoDestino`. Essa lista de commits é conservadora e usa as pontas da base, da branch de trabalho e da branch de arquivo que puderam ser confirmadas no destino de push e lidas localmente. O commit de arquivo descende do HEAD da worktree. Revise o conteúdo selecionado e o histórico antes de autorizar o envio.

A versão vem do disco e usa as conversões internas do Git, incluindo fim de linha. Preserve localmente caminhos com filtro externo, inclusive Git LFS. A seleção aceita arquivos regulares com até 16 MiB e exclusões de arquivos rastreados. Arquivos ignorados e ainda fora do histórico, bancos, chaves e credenciais ficam na recuperação local. A trava por nome reconhece formatos conhecidos. Revise possíveis segredos dentro de arquivos comuns.

Para arquivar, repita os mesmos argumentos com `aplicar --plano <id> --inativa`. O executor monta o commit de arquivo em um índice temporário, confere a seleção e verifica a ponta no destino de envio. Depois cria uma cópia local verificada do checkout e do índice. A worktree continua no caminho original e a sessão pode ser retomada. Informe a branch remota, o commit e a pasta local. Uma branch de arquivo existente pode ser reutilizada quando aponta para o mesmo commit. Se uma falha deixou uma pasta parcial, preserve-a para conferência e use outro destino para tentar novamente.

### Remover uma worktree já arquivada

Prepare esta etapa apenas quando o usuário pedir a remoção. Use `prever-remocao --repo <projeto> --worktree <origem> --destino-local <pasta-de-recuperacao>` no mesmo executor. A prévia verifica o pai do commit remoto, recalcula o conteúdo selecionado a partir do checkout e confere a cópia local. Ela aceita a atualização do cache do índice por `git status` e recusa mudanças nos caminhos, modos, blobs ou estágios preparados. Mostre a origem que será removida, a branch que será liberada, a pasta de recuperação que ficará no volume e o novo identificador. Se o checkout mudou, prepare outro arquivamento. Se a cópia ou o remoto divergir, resolva a divergência antes de oferecer a remoção.

Com a autorização específica para essa prévia e a sessão inativa, use `remover` com os mesmos argumentos, `--plano <id-de-remocao> --inativa`. O executor revalida a prévia, encerra o registro Git e guarda os arquivos originais no local da cópia conferida para manter seus metadados de sistema de arquivos. Até concluir, a operação pode ocupar espaço para as duas versões. Se houver falha, confira `higeia-recuperacao.json`, os caminhos relatados e `git worktree list --porcelain`. Use o estado real do registro e das pastas para retomar.

| Estado observado | Ação |
| --- | --- |
| Registro presente e checkout no caminho original | Confira o checkout e a cópia em `dados/`. Gere outra prévia de remoção. |
| Registro presente, caminho original ausente e checkout completo em `checkout-retirado/` | Com a origem livre e o `.git` original dentro do checkout retirado, devolva a pasta inteira ao caminho original. Adie `git worktree prune` e `git gc` até devolver a pasta, pois podem apagar o registro administrativo. Confira o vínculo com o Git e gere outra prévia. |
| Registro ausente e `checkout-retirado/` ainda presente | A retirada do registro já terminou. Compare os originais com `dados/` ou, se essa pasta não existir, com `copia-anterior/`. Se `dados/` estiver livre, recoloque ali a versão conferida. Se houver duas versões equivalentes, preserve os originais e descarte a duplicata só com autorização explícita. Em qualquer caso, mantenha o `.git` antigo fora dos dados restaurados. |
| Registro ausente, originais já em `dados/` e `copia-anterior/` presente | Confira os arquivos e o índice recuperáveis. Descarte a cópia redundante só com autorização explícita e depois de verificar que ela não contém diferenças. |

Preserve versões divergentes. Trate `ponteiro-git` como registro da ligação antiga e mantenha-o fora do checkout restaurado.

### Recuperar o trabalho

Para recuperar a parte enviada, busque a branch de arquivo no destino da prévia. Para recuperar o checkout inteiro, use o `head` do manifesto e crie uma worktree vazia em outro caminho, por exemplo `git worktree add --detach --no-checkout <nova-pasta> <head>`. Copie o conteúdo de `dados/`, inclusive arquivos ocultos, preservando links e permissões e deixando o `.git` do novo checkout intacto. Copie o arquivo `indice` do manifesto para o caminho retornado, dentro do novo checkout, por `git rev-parse --path-format=absolute --git-path index`. Quando houver `indiceCompartilhado`, copie-o para a mesma pasta mantendo o nome original. A `refIndice` local mantém os objetos preparados acessíveis. Confira `git status`, `git diff --cached` e os arquivos locais antes de descartar a cópia. O descarte da pasta e da referência local exige decisão explícita.
