---
name: analisar-mercado
description: Use quando o usuário quiser analisar preços e quantidades de supermercado, comparar produtos ou pesquisar preços online sob demanda.
---

# Analisar Mercado

Na primeira utilização, leia `../../RUNTIME.md`,
`../../shared/skills/analisar-mercado/CONTRATO.md` e `../../shared/skills/orcamento/references/defaults.md`. Este
entrypoint e o runtime prevalecem para paths, ferramentas e autorização.

## Fluxo nativo

1. Resolva a subpasta `mercado/` e leia `AAAA-MM-itens.csv` e `produtos.csv`. Sem conector de
   leitura, devolva o bloqueio útil; não fabrique dados.
2. Materialize temporários e execute
   `python3 -B ../../shared/scripts/mercado.py --itens <arquivos...> --catalogo <arquivo>` com os
   filtros do pedido. Passe um `AAAA-MM-itens.csv` por mês da janela, cada um com o próprio
   cabeçalho; o mesmo mês em dois arquivos para com erro. Narre o JSON sem recalcular preços ou desvios.
3. Respeite as bases mínimas, conversões de unidade e seções omitidas do contrato. Mostre valores
   e percentuais antes da interpretação. O preço é o pago, já com o desconto do item; quando a
   etiqueta difere, mostre as duas (`preco_medio_etiqueta`, `etiqueta_*`). Pago menor é desconto, que pode
   não se repetir. Pago maior não é: peça para conferir a linha na nota. Item em `sem_conversao`
   fica fora das comparações de preço e de quantidade e da lista sugerida, e segue nos gastos: diga o
   motivo e, se faltar `conteudo`, ofereça a `mercado`.
   Use as somas por semana ISO, `comparacao_marcas` por unidade base, `visao_mensal` e
   `ausencias_notaveis`. Explique períodos incompletos e possível estoque em casa.
4. Pesquisa online ocorre só quando pedida e quando houver ferramenta disponível. Informe data,
   fonte, unidade, frete e limitações; não invente preço nem nome de ferramenta.

## Confirmação antes de gravar

Esta skill é leitura. O pedido de análise não autoriza a escrita de relatório: antes de salvar
um relatório em arquivo separado, mostre o caminho e o conteúdo e espere o ok do usuário. A
única exceção é o usuário dizer explicitamente, nesta sessão, que pode gravar sem mostrar. Esta
regra prevalece sobre o reaproveitamento de autorização do runtime.

Dados nunca vão para o pacote/cache.

Com `--sugerir-lista`, `mercado.py` retorna `lista_sugerida` para produtos com compras comparáveis em pelo menos três das quatro semanas ISO até o fim informado ou a última compra. Mostre a mediana dos preços positivos por unidade base, confirme estoque e necessidade com o usuário. A lista é uma sugestão e não autoriza compras.
