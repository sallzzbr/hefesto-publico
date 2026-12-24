---
description: Registra uma nota de supermercado (foto do cupom, PDF/print do app ou ditado) — extrai itens, casa com o catálogo e oferece lançar no orçamento agrupado por categoria.
argument-hint: "[anexe a foto/PDF da nota ou dite] ex.: \"atacadão hoje: 2kg arroz Camil 18,90, 6 leites Itambé 4,89…\""
disable-model-invocation: true
---

Registrar uma nota de mercado usando a skill `mercado`.

Nota (anexo ou ditado; pode vir vazio — aí peça): $ARGUMENTS

1. Use a skill `mercado`, fluxo "Registrar nota".
2. Extraia mercado, data e itens em etapa temporária, com origem, trecho e situação de cada
   campo, e confira com o `extracao.py` ("Extração conferida" da skill). Pergunte de uma vez só as
   dúvidas que mudam o lançamento; o resto segue pronto.
3. Case cada item com o catálogo (`produtos.csv`) por apelido e semelhança; item novo vira
   proposta de entrada; nome cru novo vira apelido.
4. Veja se é nota repetida (mesmo mercado, dia e total) e pergunte antes de seguir. Mostre a tabela
   final (itens com o identificador `nota` da compra + mudanças de catálogo), peça a comparação de
   nome e valor com o cupom e grave tudo com UMA confirmação em `AAAA-MM-itens.csv` + `produtos.csv`,
   na pasta de mercado resolvida pela skill. Arquivo do mês sem a coluna `nota`: siga a
   compatibilidade da skill (migrar só com confirmação; mesmo mercado e dia sem identificador, pare e
   pergunte).
5. Siga para o fluxo "Lançar no livro". Procure antes, no livro, a compra já ditada: mesma nota, ou o
   mesmo total em dia próximo. Se achar, pergunte. Só então ofereça o lançamento no orçamento agrupado
   por categoria (uma linha por categoria, uma confirmação).
