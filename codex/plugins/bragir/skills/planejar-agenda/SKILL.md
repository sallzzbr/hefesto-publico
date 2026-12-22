---
name: planejar-agenda
description: Use quando o usuário pedir planejamento ou atualização de calendário editorial com rascunhos e ideias do workspace, na cadência do projeto, inclusive replanejamento de um ciclo em curso.
---

# Planejar Agenda

Na primeira utilização, leia `../../RUNTIME.md` e
`../../shared/skills/planejar-agenda/CONTRATO.md`. O contrato define cadência, linhas comprometidas e estados;
este entrypoint e o runtime prevalecem para paths, ferramentas e autorização.

## Fluxo nativo

1. Resolva agenda, rascunhos e ideias. Se o calendário não existir, informe que falta o
   workspace editorial e não crie scaffold.
2. Leia as regras locais. Resolva cadência, duração e início, cada um pela primeira fonte que o
   definir: pedido, regras do projeto, convenção inequívoca do calendário e, na falta delas,
   seg/qua/sex por quatro semanas (12 vagas). O início também pode vir do ciclo em curso ou da
   sequência do ciclo encerrado, e não precisa ser segunda-feira. Pergunte só o que nenhuma fonte
   definir ou a decisão de um conflito real.
3. Monte uma linha por data da cadência dentro da duração. No replanejamento, mexa só em vagas
   disponíveis e mantenha publicados, agendados e linhas com `ref` ou aprovação registrada, salvo
   pedido explícito para alterar aquela linha. Só associe `post_id` encontrado e ainda não usado;
   conteúdo ausente mantém o slot `vago`. O número (`#`) identifica a linha: as preservadas ficam
   com o seu, mesmo fora de sequência, e as acrescentadas recebem o próximo número livre, sem
   reaproveitar o de linha removida. Se a nova cadência excluir uma data comprometida futura,
   apresente o conflito sem mover o post.
4. Mostre a tabela completa que vai gravar, a origem da cadência e o que mudou em relação ao
   arquivo, e peça ok antes de escrever no calendário. A tabela traz todas as linhas do ciclo e todas
   as colunas do arquivo, incluindo `ref (post_id)`, no formato do arquivo e sem anotações nas
   células. Liste as linhas acrescentadas, alteradas e removidas com número e data, e só chame de
   preservada a linha idêntica em todas as colunas. Se nada mudou, informe e encerre sem gravar
   nem pedir ok. Ao gravar, preserve cabeçalho, linhas comprometidas e ciclos anteriores.
5. O pedido de planejar ou atualizar a agenda não autoriza gravar sem mostrar. Só grave direto
   se o usuário disser explicitamente, nesta sessão, que pode gravar sem mostrar. Esta regra da
   skill prevalece sobre o reaproveitamento de autorização do runtime. Poder gravar sem mostrar não
   resolve conflito pendente: pergunte a decisão antes de gravar.
6. Mudar o `status` de rascunhos agendados no frontmatter é mutação separada: mostre os arquivos e
   o campo alterado e peça ok da mesma forma. O ok da agenda não vale para os rascunhos.

Sem ok nem dispensa explícita, entregue a tabela pronta e não grave. Não crie agendamento em rede
social, calendário externo ou outro serviço. Nunca grave no pacote ou cache.
