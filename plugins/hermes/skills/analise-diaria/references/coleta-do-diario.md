# Coleta do diário

> Paths do workspace resolvem pela regra única de `criativo-fluxo/references/defaults.md`; as menções aqui são ilustrativas do default.

Detalhe dos passos 2 a 5 do ritual. D é o dia de referência.

## Portfólio ativo (três níveis)

Diferencie o estado observado agora do estado comprovado no dia analisado. Não projete edições posteriores sobre o passado. Consulte o estado efetivo via adaptador de anúncios em **cascata: campanha → conjunto → ad**.
**ACTIVE em campanha não garante entrega** — só conta como "rodando" o ad ACTIVE nos 3
níveis. Saída: lista de ads entregando com ids, verba diária do conjunto e slug local
(cruzar com os `_indice.csv` do registry do workspace).

**Após qualquer ativação em lote** (script, planilha, regra automática): conferir
NOMINALMENTE o que voltou a ACTIVE, item a item — lote ressuscita anúncio pausado de
propósito, e um pausado-por-decisão rodando de novo é regressão silenciosa de decisão
humana. Cruze a lista com o registry e alerte o que não deveria estar rodando.

## Métricas de D e MTD por ad

Para cada anúncio ativo, colete o dia de referência D e o MTD inclusivo de 1º do mês de D até D. Mostre o mês corrente e o dia aberto separadamente, se pedidos. Confira paginação, datas, cobertura e totais independentes antes de marcar o dia completo. **Funil completo só quando houver
sinal estranho** (gasto alto sem compra, ATC alto sem fechar): puxar o detalhamento das ações
etapa a etapa. Se o MCP não cobrir alguma etapa e o workspace tiver credencial de leitura
própria documentada, use-a conforme as regras do workspace — nunca por fora delas.

**Janela da régua.** Antes de pedir os números, levante por anúncio a data da última edição significativa e a
do último aumento de verba, no log de atividade da conta ou no registry, contando as mudanças do conjunto e da
campanha dele, onde a verba mora. Depois colete gasto, compras, receita e dias em que veiculou na janela padrão
da `hermes:regua-decisao`, inteira e terminada em D, com a mesma fonte e atribuição de D.
A série gravada não basta: no começo do uso ou depois de uma falha faltam dias, e o MTD corta a janela na
virada do mês.

**Boost fora da régua:** tráfego que NÃO otimiza por conversão (boost/impulsionamento e
afins) fica FORA de CPA/ROAS/CTR médios e de qualquer veredito — identifique pelo campo
`optimization_goal` (e pelo objetivo da campanha), NUNCA pelo nome da entidade. O gasto
total real sobrevive no relatório numa linha própria, rotulada. Razão: gasto sem compra no
denominador contamina a régua e derruba decisão boa.

**CPA de plataforma ≠ CPA de ledger.** O CPA/ROAS lidos na plataforma de ads incluem pedidos
internos e podem incluir evento duplicado; rotule sempre como "CPA de plataforma" e cite o
fator ledger ÷ plataforma do `pnl-mensal` mais recente com seu período, se disponível. A definição e
o limite de uso dele vivem lá: não multiplique o CPA por ele nem o apresente como lucro.

## Quem entra na conferência da conta

Inclua também anúncios que gastaram no período e já não estão ativos. Preserve o gasto total da conta. Separe
venda de outros objetivos e de gasto sem ficha no registry, mesmo quando o objetivo declarado for venda. Só a
parcela de venda com ficha entra no acompanhamento da meta de venda.

Quem fica sem veredito individual aparece com o motivo em `suspensos`. Não use a data de consulta no lugar
da data da edição ou do aumento de verba. Para os demais, confira os dias efetivos de veiculação antes de
chamar a régua. Se o detalhamento não fechar com a conta, sinalize a divergência e suspenda a comparação. Sem
ledger, mostre apenas o que a plataforma mede. Se a fonte financeira vigente divergir da análise anterior,
destaque as versões e reconfira as réguas antes de recomendar. Não recalcule faixas aprovadas por conta própria.

## Série dia a dia

Use `serie` e o legado reconciliado para **estender a série** com um fato por conta, ID do anúncio e dia D
(gasto, compras, CPA, ROAS, CTR, freq). Primeira execução começa a série (sinalizar).
Julgamento: vendas podem vir **em rajadas** — um dia seco isolado NÃO é sinal de morte. A
janela mínima e as demais travas do veredito vêm da `hermes:regua-decisao`.

## Alertas

- **Fadiga:** CTR caindo contra a janela anterior de mesmo tamanho, com frequência subindo, no mesmo ad → alertar
  (versão rápida da regra de `hermes:fadiga-criativa` — para o quadro completo, rode a skill).
  **Cuidado com métrica acumulada:** frequência MTD (e qualquer métrica acumulada do
  período) cresce por definição — nunca é proxy de métrica diária nem evidência de fadiga.
  Fadiga só se lê em janelas iguais e adjacentes: CTR caindo COM frequência subindo na MESMA
  janela.
- **Pacing:** gasto de venda MTD vs alvo mensal **vigente do workspace** para o mês de D, com dias decorridos até D (estratégia/doutrina — nunca
  um número decorado). Gap ou estouro > 15% vira alerta.
- **Próximos checkpoints:** listar com data, puxando gatilhos do backlog e dos registries.

## O que o relatório leva

A data do arquivo é a da execução. Em `marketing/inteligencia/analises-diarias/AAAA-MM-DD.md` entram
portfólio (verba, D, MTD, CTR, frequência e veredito), fontes, cobertura, séries por ad, réguas com critério e
acumulado, alertas e recomendações. Preserve o estilo local e os arquivos existentes. Ao repetir, complete
apenas pendências.
