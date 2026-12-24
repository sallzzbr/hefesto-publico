---
name: analisar-mercado
description: "Analyze supermarket purchases and search prices online, read-only. Use when o usuário perguntar 'o café subiu?', 'estou comprando demais?' ou 'onde está mais barato?', comparar marcas e quantidades por semana, ou pedir a visão do mês no mercado (maiores gastos, por categoria e tipo). Para registrar nota ou mexer no catálogo, use mercado."
argument-hint: "[período ou produto opcional] ex.: 'julho', 'últimos 2 meses', 'café'"
---

# Analisar Mercado

Esta skill lê o histórico de itens de supermercado e devolve **entendimento**: como os preços que
você paga evoluem, quando a quantidade comprada foge do teu padrão, e — sob demanda — como o teu
preço se compara ao online. Descreve com números; não prescreve cortes.

## Regras invioláveis

1. **100% leitura.** Nunca cria, edita ou apaga itens ou catálogo. Única escrita possível: salvar
   um relatório em arquivo SEPARADO (ex.: `Financas/hestia/mercado/analise-2026-07.md`), só com
   confirmação explícita.
2. **Dados via conector do Google Drive**, pela subpasta `mercado/` da pasta-base resolvida
   (regra única em `${CLAUDE_PLUGIN_ROOT}/skills/orcamento/references/defaults.md`: workspace →
   defaults do usuário → default `Financas/hestia/`; caminho, nunca ID — exemplos citam o
   default ilustrativamente). Conector indisponível → PARE e peça para conectar; nunca invente
   números. Leia todas as páginas da busca. Dois arquivos com o mesmo nome: pare e pergunte qual vale.
3. **Números na frente das frases**, tudo em BRL. "Leite subiu 8,9%" com os valores ao lado, não
   "leite subiu bastante".
4. **Descrever, não prescrever.** Padrões e diferenças, sim; ordem de cortar, não. Sem conselho
   financeiro.

## Base de leitura

- `AAAA-MM-itens.csv` (itens por mês) e `produtos.csv` (catálogo) — contratos definidos na skill
  `mercado`.
- Janela default: **últimos 3 meses** (ou o período pedido). Com produto ou tipo no pedido ("café"),
  analise só ele. Degradação com aviso:
  - comparação de preço de um item pede **2+ compras** dele;
  - média/desvio de quantidade pede **3+ semanas** com o item;
  - item registrado sem quantidade (só total) fica fora das comparações de unitário — diga
    quantos itens estão nessa situação.
- Preço comparável = valor **pago**, já com o desconto do item, por `unidade_base` do catálogo
  (R$/kg, R$/l, R$/un), convertendo `g→kg`, `ml→l` e, pelo `conteudo` da embalagem, `un→kg` ou `un→l`.
- Arquivos ausentes → explique que ainda não há notas e ofereça registrar uma pela skill `mercado`.

## O preço comparável sai de SCRIPT

**Não converta unidade de cabeça.** Comparar R$/un com R$/kg dá conclusão invertida sobre qual
marca é mais barata — é o erro que este script existe para impedir:

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/mercado.py" \
  --itens 2026-05-itens.csv 2026-06-itens.csv 2026-07-itens.csv \
  --catalogo produtos.csv [--inicio ...] [--fim ...]
```

Passe **um arquivo por mês da janela**, cada um com o próprio cabeçalho; não junte os CSVs à mão. O
mesmo mês em dois arquivos para com erro, porque somar os dois dobraria as compras.

Ele converte para a `unidade_base` do catálogo, calcula evolução por produto e marca a quantidade
acima de **média + 1 desvio amostral**. Três recusas que você deve narrar em vez de contornar: item
**fora do catálogo** não é comparado (sem `unidade_base` não há preço comparável), item com **menos de
3 semanas com compras** não ganha desvio, e item **sem conversão segura** sai em `sem_conversao` com o
motivo, fora das comparações de preço e de quantidade e da lista sugerida. Os três continuam nos
gastos, e o resto é analisado. Se o motivo for a falta do `conteudo` da embalagem, diga que
preenchê-lo pela skill `mercado` resolve.

## Análise (`/hestia:analisar-mercado`)

Monte nesta ordem (pule seção sem base, dizendo o porquê):

1. **Preço: evolução por produto** — preço unitário ao longo das compras:
   "Leite Itambé: R$ 4,89/l nesta compra, R$ 4,49/l há 3 semanas (+8,9%)".
   Use `comparacao_marcas`, preço médio pago ponderado pela quantidade comprada, só dentro do mesmo
   tipo e unidade base. Confira se a embalagem é comparável em `un`. Para o café, por exemplo,
   "você pagou R$ 43,60/kg no Pilão e R$ 39,80/kg no Melitta". Quando vier `preco_medio_etiqueta`
   (na evolução, `etiqueta_primeiro` e `etiqueta_ultimo`), mostre o pago e o da etiqueta. Pago menor é
   desconto, e a promoção pode não se repetir. Pago maior não é: o total da linha não bate com
   quantidade × unitário, então peça para conferir a linha na nota.
   Destaque as maiores altas e quedas da janela.
2. **Quantidade semanal** — o script soma as compras de cada produto por semana ISO, na unidade
   base, e compara a última soma com média e desvio amostral das semanas com compra mensurável,
   incluindo a última. Três idas na mesma semana contam como uma observação. Em
   `ausencias_notaveis`, o item ocorreu nas três semanas anteriores e ainda não apareceu na
   semana de `--fim` ou do último registro. Pode haver estoque em casa. Avise sobre semanas parciais.
3. **Visão do mês** — use `visao_mensal` para gastos por categoria e tipo e a variação em reais
   contra o mês calendário anterior. Identifique períodos parciais. Com `itens_sem_total`, os grupos
   são parciais. O campo `variacao` com `null` indica falta de base. Com `"0.00"`, os valores
   dos dois meses coincidem na precisão apresentada. Para os cinco maiores
   gastos do mês, rode outra vez só com as datas desse mês. O catálogo não informa data de entrada.
4. **Fecho** — 2–3 frases do que mais merece atenção, em tom de observação ("o café responde por
   quase metade da alta do mês"), nunca de ordem.

## Pesquisa de preço online (`/hestia:preco`, sob demanda)

1. Receba o produto (canônico do catálogo ou um `tipo`). Se não souber a **cidade/região** do
   usuário nesta conversa, pergunte antes de buscar "mercados da região".
2. Pesquise na web: Amazon, Mercado Livre e mercados/atacados da região do usuário.
3. Compare lado a lado com o que o usuário pagou (histórico dos itens):
   > Você pagou **R$ 18,90** no Arroz Camil 5kg em 12/07 (Pão de Açúcar).
   > Online hoje (consulta de 23/07): Amazon **R$ 17,50** · Mercado Livre **R$ 16,90 + frete** ·
   > Atacadão (site) **R$ 16,49**.
4. Guardrails:
   - **sempre** cite a fonte e a data da consulta;
   - avise que preço online muda rápido e pode não incluir frete, promoções locais ou exigir
     quantidade mínima;
   - nunca afirme "está mais barato em X" sem os números lado a lado;
   - resultado inexistente ou não confiável → diga que não achou; **não estime**.

## Sugestões opcionais

Com `--sugerir-lista`, `mercado.py` retorna `lista_sugerida` para produtos com compras comparáveis em pelo menos três das quatro semanas ISO até o fim informado ou a última compra. Mostre a mediana dos preços positivos por unidade base, confirme estoque e necessidade com o usuário. A lista é uma sugestão e não autoriza compras.
