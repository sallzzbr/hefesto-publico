---
name: planejar-agenda
description: "Plan the editorial calendar cycle — preenche ou replaneja o calendário editorial na cadência do projeto (padrão seg/qua/sex por 4 semanas), a partir das ideias e rascunhos do workspace. Use when o usuário pedir 'planejar a agenda', 'montar o ciclo', 'replanejar o calendário', 'preencher o calendário editorial', 'plan my posting schedule'. Opera sobre um workspace editorial (calendário, rascunhos, ideias); se a estrutura não existir no cwd, PARA e avisa."
---

# Planejar Agenda

Planeja ou atualiza o ciclo do calendário editorial de um workspace de conteúdo (ex.: posts
de LinkedIn), casando slots com rascunhos prontos e ideias do funil.

## Contrato de workspace (resolução única)

Os paths se resolvem nesta ordem: (1) campos `local_agenda`, `local_rascunhos`, `local_ideias`
na seção `## Paths do workspace` do `CLAUDE.md` do repo atual; (2) campos correspondentes nos
defaults do usuário (`~/.claude/bragir/defaults.md`); (3) convenção descoberta no cwd; (4)
default documentado: `./agenda/calendario.md`, `./rascunhos/`, `./ideias/` (com `inbox.md` e
`projetos/`). Exatamente um candidato existente é usado; mais de um candidato concorrente exige
perguntar; nenhum candidato cai no default documentado. Os paths citados abaixo são
ilustrativos do default, não hardcode.

**Se o calendário resolvido não existir no cwd, PARE** e informe que o diretório atual não é um
workspace editorial — nunca crie a estrutura por conta própria (o scaffold é decisão do dono do
workspace).

Antes de mexer, leia as regras locais do workspace se existirem (`agenda/README.md`,
`AGENTS.md`/`CLAUDE.md`).

## Cadência, duração e início

Resolva cada item separadamente e use a primeira fonte que o definir:

1. **Pedido do usuário.** Vale para este ciclo e não altera as regras do projeto.
2. **Regras do projeto**, incluindo a cadência escrita no próprio calendário.
3. **Convenção inequívoca do calendário:** todas as linhas do ciclo atual, ou do último ciclo
   quando o atual estiver vazio, seguem os mesmos dias da semana e a mesma duração. Datas sem
   padrão não são convenção.
4. **Padrão da skill:** seg/qua/sex por 4 semanas, 12 vagas.

O ciclo tem tantas linhas quantas forem as datas da cadência dentro da duração, contada a partir
do início. Ter/qui por 4 semanas são 8 vagas. Se vier a quantidade de publicações em vez da
duração, gere essa quantidade de datas.

O início sai do pedido ou das regras do projeto. No replanejamento, é o do ciclo em curso. Em
ciclo novo após um encerrado, é a próxima data da cadência depois da última linha, se ela ainda
não passou. O início não precisa ser segunda-feira: a primeira vaga é a primeira data da cadência
a partir dele. **Pergunte o início só quando nada disso o definir.**

Pergunte também quando houver conflito real: duas regras do projeto que se contradizem, ou
duração e quantidade pedidas que não fecham entre si. Mostre apenas a decisão que falta, com uma
recomendação. Pedido diferente da regra do projeto não é conflito.

## Regras do ciclo

- **Status do slot:** `vago | agendado | publicado` (≠ status do post no frontmatter do rascunho).
  `agendado` é anotação no calendário. Esta skill não cria agendamento em rede social, calendário
  externo ou outro serviço.
- `ref (post_id)` cruza com um `post_id` real (`YYYY-MM-DD-slug`) dos rascunhos/posts do
  workspace. **Nunca invente `post_id`.**
- Cada data e cada `post_id` aparecem uma única vez no calendário, contando os ciclos anteriores.
- **Linha comprometida:** slot `publicado` ou `agendado`, com `ref` preenchida ou com aprovação do
  dono registrada. Mantenha data, tema, `ref`, status e identificador como estão, salvo pedido
  explícito para alterar aquela linha. Se a `ref` não existir no workspace, avise sem apagá-la.
- **Numeração:** o número da linha (`#`) é o identificador dela. Linha preservada fica com o número
  que tem, mesmo que a tabela, em ordem de data, mostre números fora de sequência. Linha
  acrescentada recebe o próximo número livre do ciclo. Não renumere nem reaproveite o número de uma
  linha removida.
- **Vaga disponível:** slot `vago`, sem compromisso e com data de hoje em diante. O
  replanejamento só mexe nessas vagas. Linha vaga com data passada fica como histórico.
- Se a nova cadência deixar de fora uma data comprometida futura, não mova o post. Apresente o
  conflito e pergunte se a data fica como exceção (recomendado) ou se o post muda para uma data
  indicada pelo dono. Linhas passadas ficam onde estão e não são conflito.

## Passos

1. Leia o calendário, os rascunhos (post_id/tema/status) e as ideias (inbox e projetos).
2. Resolva cadência, duração e início. Calcule as datas e confira o dia da semana de cada uma e o
   total de linhas. No replanejamento, separe antes as linhas comprometidas das vagas disponíveis.
3. Para cada vaga disponível proponha **tema**; havendo rascunho pronto e ainda não usado, preencha
   `ref (post_id)` e marque o slot como `agendado`. Sem conteúdo → `vago` (tema pode ser sugerido
   das ideias). Mantenha o tema já proposto se nada pedir a troca.
4. Evite repetir o mesmo assunto em dias seguidos; equilibre formatos quando souber.
5. Mostre a tabela proposta como ela será gravada: todas as linhas do ciclo e todas as colunas do
   arquivo, incluindo `ref (post_id)`, com datas e status no formato do arquivo e sem anotações nas
   células. Observações e exceções vão fora da tabela. Informe também de onde vieram cadência, duração e início, e **o que mudou** em relação
   ao arquivo: linhas acrescentadas, preenchidas, alteradas e removidas, com número e data, e quantas ficaram
   preservadas. Só chame de preservada a linha idêntica à do arquivo em todas as colunas. **Peça confirmação** antes de escrever. Proposta recusada ou sem resposta não grava
   nada. Se nada mudou, diga isso e encerre sem gravar nem pedir confirmação.
6. Ao confirmar, atualize só o calendário, preservando cabeçalho, linhas comprometidas e a seção de
   ciclos anteriores. Ao abrir um ciclo novo, copie o encerrado para essa seção uma única vez, com
   todas as linhas. Releia o arquivo e confira datas, total de linhas, `post_id` sem repetição e linhas
   comprometidas idênticas às de antes, número incluído. Relate o que o arquivo mostra.
7. Aprovar a agenda não autoriza alterar rascunhos. Para cada rascunho agendado, sugira mudar o
   `status` dele para `agendado` no frontmatter, mostrando arquivo e campo, e só escreva com uma
   confirmação própria.

Tudo em **pt-BR**.
