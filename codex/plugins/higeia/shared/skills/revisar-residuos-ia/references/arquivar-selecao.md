# Arquivar uma seleção, remover depois e recuperar

Use o executor, os argumentos e as autorizações da seção “Arquivamento solicitado” da skill.

## Arquivar alterações selecionadas

Acrescente `--selecionar "<arquivo relativo>"` uma vez por arquivo, `--branch-arquivo "<nova branch>"` e `--destino-local "<pasta nova>"` à prévia. A pasta deve ter um pai existente, ficar fora dos checkouts e do `.git` e estar no mesmo volume. Mostre o endereço que vai receber a branch (`destinoEnvio`), a seleção, as exclusões, `foraDaSelecao` e `commitsNaoConfirmadosNoDestino`. Essa lista de commits é conservadora e usa as pontas da base, da branch de trabalho e da branch de arquivo que puderam ser confirmadas no destino de push e lidas localmente. O commit de arquivo descende do HEAD da worktree. Revise o conteúdo selecionado e o histórico antes de autorizar o envio.

A versão vem do disco e usa as conversões internas do Git, incluindo fim de linha. Preserve localmente caminhos com filtro externo, inclusive Git LFS. A seleção aceita arquivos regulares com até 16 MiB e exclusões de arquivos rastreados. Arquivos ignorados e ainda fora do histórico, bancos, chaves e credenciais ficam na recuperação local. O executor recusa nomes comuns de credencial, chave e banco e qualquer arquivo com cabeçalho de chave privada. Ele não reconhece todo segredo: revise o conteúdo dos arquivos comuns.

Para arquivar, repita os mesmos argumentos com `aplicar --plano <id> --inativa`. O executor monta o commit de arquivo em um índice temporário, confere a seleção e verifica a ponta no destino de envio. Depois cria uma cópia local verificada do checkout e do índice. A worktree continua no caminho original e a sessão pode ser retomada. Informe a branch remota, o commit e a pasta local. Uma branch de arquivo existente pode ser reutilizada quando aponta para o mesmo commit. Se uma falha deixou uma pasta parcial, preserve-a para conferência e use outro destino para tentar novamente.

## Remover uma worktree já arquivada

Prepare esta etapa apenas quando o usuário pedir a remoção. Use `prever-remocao --repo <projeto> --worktree <origem> --destino-local <pasta-de-recuperacao>` no mesmo executor. A prévia verifica o pai do commit remoto, recalcula o conteúdo selecionado a partir do checkout e confere a cópia local. Ela aceita a atualização do cache do índice por `git status` e recusa mudanças nos caminhos, modos, blobs ou estágios preparados. Mostre a origem que será removida, a branch que será liberada, a pasta de recuperação que ficará no volume, os `commitsSoltos` e o novo identificador. Se o checkout mudou, prepare outro arquivamento. Se a cópia ou o remoto divergir, resolva a divergência antes de oferecer a remoção.

Com a autorização específica para essa prévia e a sessão inativa, use `remover` com os mesmos argumentos, `--plano <id-de-remocao> --inativa`. O executor revalida a prévia, encerra o registro Git e guarda os arquivos originais no local da cópia conferida para manter seus metadados de sistema de arquivos. Até concluir, a operação pode ocupar espaço para as duas versões. Se houver falha, confira `higeia-recuperacao.json`, os caminhos relatados e `git worktree list --porcelain`. Use o estado real do registro e das pastas para retomar.

| Estado observado | Ação |
| --- | --- |
| Registro presente e checkout no caminho original | Confira o checkout e a cópia em `dados/`. Gere outra prévia de remoção. |
| Registro presente, caminho original ausente e checkout completo em `checkout-retirado/` | Com a origem livre e o `.git` original dentro do checkout retirado, devolva a pasta inteira ao caminho original. Adie `git worktree prune` e `git gc` até devolver a pasta, pois podem apagar o registro administrativo. Confira o vínculo com o Git e gere outra prévia. |
| Registro ausente e `checkout-retirado/` ainda presente | A retirada do registro já terminou. Compare os originais com `dados/` ou, se essa pasta não existir, com `copia-anterior/`. Se `dados/` estiver livre, recoloque ali a versão conferida. Se houver duas versões equivalentes, preserve os originais e descarte a duplicata só com autorização explícita. Em qualquer caso, mantenha o `.git` antigo fora dos dados restaurados. |
| Registro ausente, originais já em `dados/` e `copia-anterior/` presente | Confira os arquivos e o índice recuperáveis. Descarte a cópia redundante só com autorização explícita e depois de verificar que ela não contém diferenças. |

Preserve versões divergentes. Trate `ponteiro-git` como registro da ligação antiga e mantenha-o fora do checkout restaurado.

## Recuperar o trabalho

Para recuperar a parte enviada, busque a branch de arquivo no destino da prévia. Para recuperar o checkout inteiro, use o `head` do manifesto e crie uma worktree vazia em outro caminho, por exemplo `git worktree add --detach --no-checkout <nova-pasta> <head>`. Copie o conteúdo de `dados/`, inclusive arquivos ocultos, preservando links e permissões e deixando o `.git` do novo checkout intacto. Copie o arquivo `indice` do manifesto para o caminho retornado, dentro do novo checkout, por `git rev-parse --path-format=absolute --git-path index`. Quando houver `indiceCompartilhado`, copie-o para a mesma pasta mantendo o nome original. A `refIndice` local mantém os objetos preparados acessíveis. Confira `git status`, `git diff --cached` e os arquivos locais antes de descartar a cópia. O descarte da pasta e da referência local exige decisão explícita.
