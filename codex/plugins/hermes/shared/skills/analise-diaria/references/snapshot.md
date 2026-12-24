# Modo snapshot

> Paths do workspace resolvem pela regra única de `criativo-fluxo/references/defaults.md`; as menções aqui são ilustrativas do default.

O modo snapshot resume a conta e as campanhas no período pedido. Aceita `last_7d` (default), `last_14d`,
`last_30d`, `maximum`, `lifetime` ou range explícito `since/until`. Não usa o controlador do diário, não
atualiza registry e não transforma sugestão em ação.

1. Resolva o período pelos argumentos; sem período, use `last_7d`.
2. Consulte insights em `level=account` com `spend`, `purchase_roas`, `results`,
   `actions (compras)`, `ctr`, `cpc`, `cpm`, `impressions`, `reach`, `frequency` e
   `cost_per_result`.
3. Consulte `level=campaign`, ordenado por gasto decrescente, com os mesmos campos mais
   `name`, `status`, `objective` e `daily_budget`; e `level=adset` com gasto, compras, receita,
   cliques, impressões e `optimization_goal`.
4. Mostre gasto e compras totais. Calcule CPA, ROAS e CTR do consolidado só com o tráfego de venda,
   e não pelos campos prontos da conta, que misturam venda e impulsionamento. Separe os dois pelo
   `optimization_goal` do conjunto e pelo objetivo da campanha, nunca pelo nome: gasto sem compra no
   denominador derruba decisão boa. O gasto de impulsionamento aparece numa linha própria. Para cada campanha,
   mostre gasto, compras, CPA, ROAS, CTR e frequência (a de impulsionamento, sem CPA nem ROAS);
   cruze ids com os registries resolvidos e ponha hipótese, critério e régua vigente ao lado do
   observado. Campanha sem entrada local vira alerta explícito — não invente o pareamento.
5. Mostre as cinco campanhas de maior gasto. O gasto mínimo de inclusão é o
   piso de diagnóstico (`piso_diagnostico` da `hermes:regua-decisao`, sobrescrevível pelo workspace).
   Abaixo do mínimo, liste separadamente como **dados insuficientes**, sem emitir veredito.
6. Salve em `marketing/inteligencia/snapshots/AAAA-MM-DD-<contexto>.md`, com: período e
   fontes; consolidado da conta; top 5; dados insuficientes; uma observação principal
   sustentada por número; ações apenas sugeridas; e apêndice dos pareamentos de registry.
   O path é ilustrativo e usa a base `local_marketing` já resolvida pela regra única.

Erro de permissão, campo inválido ou período não suportado **interrompe o snapshot e informa
qual chamada falhou**. Nunca troque silenciosamente o período pedido por `last_7d`; só tente
outro período após consentimento explícito do usuário.
