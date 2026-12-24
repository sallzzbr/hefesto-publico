---
description: Mostra o status do mês em BRL com receitas, despesas, investido e resgatado no mês, saldo em caixa, quebra por categoria e o comprometido restante das recorrências.
argument-hint: "[mês opcional AAAA-MM] ex.: 2026-06 (padrão: mês atual)"
disable-model-invocation: true
---

Mostrar o status do mês do orçamento doméstico usando a skill `orcamento`.

Mês (opcional, padrão = mês atual): $ARGUMENTS

1. Use a skill `orcamento`, fluxo "Status do mês", incluindo os lembretes de abertura e atualização de posições quando aplicáveis.
2. Leia o `AAAA-MM.csv` do mês indicado, na pasta de orçamento resolvida pela skill, pelo
   conector do Google Drive, com fallback de leitura do caminho legado.
   Se não existir em nenhum dos dois, diga que não há lançamentos e ofereça lançar ou abrir o mês.
3. Apresente em BRL: receitas, despesas, **investido no mês** (aporte em `Investimentos`, em
   linha própria e fora das despesas), **resgatado no mês** (resgate em `Investimentos`, em linha
   própria e fora das receitas), **saldo em caixa** (soma o resgate e desconta o aporte) e a
   quebra de despesas por categoria (maior → menor, com % do total).
4. Se houver `recorrencias.csv`, mostre o **comprometido restante** (contas ainda não lançadas) e os
   dois saldos projetados: sem e com a receita cadastrada que ainda não caiu, como o salário. Conta
   lançada com outro valor conta como paga: mostre a diferença.
5. Se houver categorias redundantes, sugira consolidação — sem alterar nada sozinho. Para análise
   histórica, ofereça a skill `analisar-gastos`.
