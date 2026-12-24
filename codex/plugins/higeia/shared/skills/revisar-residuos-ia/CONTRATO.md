---
name: revisar-residuos-ia
description: "Review local Git worktrees and workflow leftovers. Use when o usuário pedir para arquivar worktrees abandonadas, conferir push antes de remover, revisar worktrees antigas, localizar temporários, limpar rascunhos antigos do Higeia ou entender o que sobrou de sessões de IA."
---

# Revisar resíduos de IA

## Entrada e execução

Requer Node.js 22+ e Git. Use a raiz informada pelo usuário ou o diretório atual. O script entrega JSON na saída padrão. Execute no workspace do usuário, passando o caminho real da raiz escolhida.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/diagnostico.mjs" residuos --resumo --root "<diretório>"
```

O resumo tem até 30 mil caracteres. Traz as worktrees e os nomes das branches de cada repositório, separados por integração, e `omitidos` diz quantos itens ficaram de fora. Para os dados completos de uma branch, worktree ou execução, troque `--resumo` por `--filtro "<nome ou caminho>"`.

## Investigação e saída

A raiz pode ser um repositório ou uma coleção de projetos. O coletor procura repositórios até três níveis e lê as worktrees registradas em cada um. Para investigar diretórios do Codex fora da coleção de projetos, repita com a raiz de worktrees configurada no aplicativo. A opção `--base REF` seleciona uma referência de comparação conhecida. Reporte a base local e o commit examinado. Separe integração por ancestralidade, commits exclusivos, ausência de upstream e squash ou rebase inconclusivo. Quando o estado de um PR for relevante e houver acesso de leitura já autorizado, confira repositório, base e ponta exata pelo provedor. Se faltar acesso, mantenha essa limitação no relatório.

Dê prioridade a modificações locais, arquivos novos ou ignorados, submódulos, operações em curso, worktrees travadas e HEAD destacado. Uma referência com último commit há 14 dias entra para triagem. Identifique o dono, a atividade da sessão, o plano de recuperação e a natureza de arquivos exclusivos antes de sugerir qualquer descarte. Se o aplicativo tiver mecanismos próprios de preservação e restauração, indique onde conferir o chat. Para execuções e temporários, identifique pasta, executor e evidência de conclusão. Sem essa evidência, marque o estado desconhecido.

Entregue quantidades, exemplos com nome de projeto e branch, evidência local, dúvidas que alteram a recomendação e o próximo passo de leitura. Use “preservar”, “revisar” ou “integração confirmada na base local”.

Abra o relatório com o potencial condicional em bytes e em unidade legível, a capacidade do volume e a proporção `100 × potencialBytes / capacidadeBytes`. Use casas decimais suficientes para distinguir ganhos pequenos de zero. Mostre os itens que mais contribuem e as verificações pendentes. Informe à parte o volume a preservar, hard links excluídos, a métrica usada e quaisquer limites da varredura. Se houver vários volumes, apresente o percentual de cada um. Para totalizar ambientes e resíduos em várias raízes, use o mesmo coletor em modo `espaco --resumo --root "<raiz>" --root "<outra raiz>"`; ele desconta sobreposições. O ganho efetivo só pode ser medido após uma limpeza.

Para uma dúvida concreta de projeto, repita o diagnóstico na raiz desse projeto com `--memoria "termo"` e, se pertinente, `--branch "nome"`. O coletor usa `munin contexto` em leitura e filtra registros do projeto ou branch. Cite ID e data de uma nota relevante e confronte com evidência atual. Se faltar Munin, escopo ou resultado, siga com os dados locais. Evidência insuficiente mantém o item em revisão.

O diagnóstico termina aqui. Mantenha a saída na conversa.

## Rascunhos antigos do Higeia

O Stop limpa os rascunhos da própria sessão. Sobram os de sessões que acabaram sem Stop e os que versões até a 0.17.0 deixaram sem registro. No macOS e no Linux, com Python 3.8+, esta prévia só lê:

```sh
TMPDIR="$(getconf DARWIN_USER_TEMP_DIR)" python3 -I -S -B "${CLAUDE_PLUGIN_ROOT}/scripts/temporarios.py" sobras
```

No Linux, tire o `TMPDIR` do começo. A lista cobre as sessões do Claude e do Codex e só traz rascunhos parados há sete dias. `ficaram` conta o que esta rodada não apaga: os retidos, os recentes e os outros itens, como links e arquivos com outro nome. Mostre a quantidade, o tamanho e os `maiores`. São no máximo 40 linhas, e o plano apaga todos os `arquivos`: se houver mais, diga isso ao usuário. Os nomes são aleatórios: diga a data e a extensão e ofereça mostrar o começo dos que ele não reconhecer. Pergunte também se algum ainda serve, porque a lista pode ter um rascunho retido numa versão até a 0.17.0, que perdia a marca, ou de uma sessão aberta com tarefa agendada.

Só com a autorização do usuário para essa lista, repita o comando com o valor de `plano` no fim. Se algo mudou desde a prévia, ele recusa. Gere outra e pergunte de novo.

## Conferir uma execução de workflow

Para saber se um workflow terminou, onde ficou a entrega ou como retomar, leia antes [conferir-execucao.md](references/conferir-execucao.md), com os comandos por cliente e a leitura do estado. Valem sempre:

- Consulte apenas o pacote de confiança que executou o workflow.
- Conserve as definições do projeto, o registro, o checkpoint, os intermediários e os itens sem origem comprovada.
- Um resultado verde ainda precisa de aprovação humana antes da publicação.
- Fazer o workflow inteiro de novo exige conferir os efeitos, o escopo e os custos.

## Arquivamento solicitado

Para preparar um arquivamento, trabalhe fora da worktree alvo. Identifique repositório, caminho físico, branch de destino do merge e remoto do projeto. Confira o dono e o estado da sessão no executor. Um chat encerrado ou a confirmação explícita de quem usa a worktree pode estabelecer inatividade. Idade e ausência de resposta do Munin, sozinhas, deixam a sessão em revisão. Worktrees administradas por aplicativos devem seguir o fluxo do aplicativo.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/arquivar-worktree.mjs" prever --repo "<projeto>" --worktree "<worktree>" --remoto "<remoto>" --base "<branch-base>"
```

A prévia consulta a ponta atual da base no servidor. Se o commit da base faltar localmente, informe a necessidade de fetch e repita a prévia após a atualização. Para squash ou rebase de um PR conhecido do mesmo repositório no GitHub, acrescente `--pr <número>` com o CLI gh autenticado. A prova exige a ponta exata enviada ao PR e o commit integrado alcançável na base atual. Sem prova de merge, trate o trabalho como exclusivo. Sem ela e com menos de 14 dias desde o sinal Git mais recente (commit, HEAD, índice ou reflog), preserve.

Quando a ação envia commits, a prévia traz em `destinoEnvio` o endereço que vai recebê-los, sem credencial. Ele pode ser diferente do endereço de leitura do remoto: mostre-o antes de pedir a autorização.

Para aplicar, use os mesmos argumentos com `aplicar --plano <id> --inativa`. Faça isso somente com inatividade confirmada e autorização para a ação e o destino apresentados. Uma política já autorizada que cubra o alvo e o destino dispensa repetir a pergunta. Um pedido de diagnóstico ou prévia termina na leitura. Com arquivos modificados ou novos, informe a pendência e siga “Arquivar parte do trabalho” quando o usuário pedir. Um repositório dentro de pasta versionada, que o `git status` não mostra, também impede a retirada: diga qual é e deixe o usuário escolher para onde levar o `.git` dele. Outra worktree do projeto registrada dentro desta impede também o arquivamento de parte do trabalho: mostre o caminho e só a mova ou retire com a autorização do usuário.

Em uma branch exclusiva, o executor faz um push normal quando necessário e lê novamente a referência no destino de envio. Só remove o checkout quando o commit confere. Se houver erro após o push, reporte o estado e gere outra prévia para retomar. Informe o caminho retirado, base, branch e commit de recuperação. A branch local permite restaurar com `git worktree add <nova-pasta> <branch>`.

O push e a remoção têm prazo de 10 minutos, porque um hook do projeto pode rodar testes. Quando isso for provável, rode `aplicar` em segundo plano, para a ferramenta não cortar o comando no meio. Se algo falhar, `motivo` traz as últimas linhas do hook, do git e do servidor e diz se o tempo esgotou. Credenciais, chaves privadas e o que parece token saem mascarados com `…`. A máscara erra dos dois lados: um nome cheio de siglas pode sumir, e um token curto, só de letras ou impresso de outro jeito pode aparecer. Leia antes de levar o texto para fora da conversa. Tempo esgotado não prova que o push falhou: gere outra prévia, que consulta o servidor. Uma remoção interrompida pode deixar a pasta incompleta, mas os commits continuam na branch local.

### Worktree integrada com arquivos ignorados

Quando a branch já está na base e só restam arquivos ignorados, a prévia devolve `preservar` e lista cada item em `ignorados`, com `bytes`, `arquivos` e `recriavel`. Mostre a lista com os tamanhos e pergunte o destino:

- `--descartar-ignorado "<nome ou caminho>"`, uma vez por escolha, apaga o item inteiro, com tudo o que houver dentro, junto com o checkout. Só aceita o que vier com `recriavel` verdadeiro, como node_modules, .venv, caches e .DS_Store. `recriavel` olha só o nome: pergunte se há arquivo próprio ali. Um nome sem barra vale para todos os itens com esse nome.
- `--guardar-ignorados "<pasta nova>"` move todo o resto, como `.env` e `dist`, para `dados/` nessa pasta. Ela precisa ter um pai existente, ficar fora dos checkouts e do `.git` e estar no mesmo volume.

Repita a prévia com as escolhas. Elas entram no identificador, e `aplicar` exige os mesmos argumentos. Um item com `impedimento` tem um repositório ou outro volume dentro e precisa ser resolvido antes. Sem merge comprovado, os ignorados continuam impedindo a retirada. Se a remoção falhar, os guardados voltam para a worktree quando ela ainda está inteira e sem alteração. Se não, ficam na pasta indicada em `recuperacao`.

### Commits fora de branch e tag

`commitsSoltos` lista os commits que só o reflog alcança, feitos com HEAD destacado ou trocados por amend, rebase ou reset. Mostre a lista antes de pedir a autorização. Cada item diz se o commit segue no reflog da branch, que o git limpa depois de um tempo (30 dias, por padrão), ou se a retirada cria uma referência local para ele em `refs/higeia/recuperacao/`. As referências criadas voltam em `refsCommitsSoltos`.

### Arquivar parte do trabalho

Para enviar só alguns arquivos a uma branch de arquivo, remover depois a worktree arquivada ou recuperar o que foi guardado, leia antes [arquivar-selecao.md](references/arquivar-selecao.md). Valem sempre:

- Revise com o usuário o conteúdo selecionado e o histórico antes de autorizar o envio. Credenciais, chaves e bancos ficam só na recuperação local.
- Prepare a remoção apenas quando o usuário pedir, com `prever-remocao` e uma autorização específica para essa prévia.
- Preserve versões divergentes. Descartar a pasta de recuperação, uma cópia ou uma referência local exige autorização explícita.
