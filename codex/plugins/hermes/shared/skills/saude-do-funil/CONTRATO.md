---
name: saude-do-funil
description: "Assess the paid funnel health (topo/meio/fundo) of a Meta Ads account — coleta funil por nível, calcula conversões de etapa, monta a tabela SAÚDE DO FUNIL com benchmarks por lookup e aponta o gargalo. Use when o usuário pedir 'saúde do funil', 'como está o funil', 'funnel health', ou como Fase 1 de um briefing semanal. Somente leitura."
allowed-tools: Read, Grep, Glob
---

# Saúde do Funil

> Paths do workspace (`marketing/`, `branding/`, `contexto/`, `financeiro/`, `scripts/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.

> Conectores: esta skill fala em categorias (ver `${CLAUDE_PLUGIN_ROOT}/CONNECTORS.md`); o que é específico do canal vive em `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/meta-ads.md`, `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/ga4.md`. Sem conector da categoria, peça o export (CSV) em vez de inventar o número.

Diagnóstico do funil pago em três etapas (topo/meio/fundo), com benchmark ao lado de cada
número e o gargalo nomeado. É a fase de funil de um briefing semanal — funciona também
avulsa. **Somente leitura.**

## Antes de rodar (lookup obrigatório — cola do workspace)

1. **Economia unitária:** `financeiro/relatorios/unit-economics-*.md` mais recente (CAC
   alvo, CAC máximo, ROAS alvo, breakeven) e CITAR o arquivo usado. Sem relatório, **pare a
   parte de economia** e aponte `hermes:unit-economics` — régua decorada não emite
   diagnóstico.
2. **Benchmarks de funil vigentes:** os do workspace (doutrina/estratégia), quando
   documentados; sem doutrina local, use referências de mercado declarando que são genéricas
   (CPM, CTR ≥ 1.5%, freq ≤ 3.0, CPC, ATC rate ≥ 3%) — nunca as apresente como régua da conta.
3. **Registry:** `marketing/registry/{campanhas,conjuntos,anuncios}/_indice.csv` — hipóteses,
   CAC alvo por anúncio, critérios de sucesso/pausa.

**Período:** o pedido pelo usuário; default `last_7d`.

## Passos

1. **Coletar funil:** consulte o adaptador de anúncios para o período, primeiro na conta
   e depois nas campanhas por gasto. Colete gasto, impressões, alcance, frequência,
   CTR, CPC, CPM, resultados, compras, carrinhos, checkouts, ROAS, custo por resultado
   e as duas visualizações usadas em P/V. **Boost fora da régua:**
   tráfego que NÃO otimiza por conversão (boost/impulsionamento e afins) fica FORA de
   CPA/ROAS/CTR médios e de qualquer diagnóstico — identifique pelo `optimization_goal` (e
   pelo objetivo da campanha), NUNCA pelo nome; o gasto total real entra no relatório numa
   linha própria, rotulada. Gasto sem compra no denominador contamina a régua e derruba
   decisão boa.
2. **Conversões de etapa:** topo (impressões, alcance, freq, CPM, CTR) · meio (clicks, CPC,
   P/V, ATC rate, CPATC) · fundo (ATC → checkout, checkout → compra, CPA real, ROAS).
   **P/V** = visualizações de conteúdo (`view_content`) ÷ visualizações da página de destino
   (`landing_page_view`). Com P/V perto de 1, o cliente viu só o produto do anúncio e não
   navegou pela loja; acima de 1, olhou outros produtos. É heurística, não régua de plataforma: leia ao lado
   do ATC rate e rotule assim na tabela. Sem um dos dois campos, a linha sai como "sem dado".
3. **Tabela SAÚDE DO FUNIL:** uma linha por métrica com `valor real | benchmark (fonte) |
   diagnóstico ✅/⚠️/🛑`. Benchmark de CPA/ROAS vem SEMPRE do unit-economics citado.
4. **Cruzar com registry:** para cada id retornado, buscar o slug local e carregar hipótese +
   critérios; mostrar **ao lado** dos números. Campanha sem entrada local → sinalizar
   pendência de registro (não chutar).
5. **Gargalo:** apontar a etapa que mais comprime conversão, com o número que o prova.

## Saída

Bloco de relatório pronto para compor o briefing semanal do workspace (ou resposta avulsa):
tabela + cruzamento + gargalo. Quem grava o arquivo consolidado é o fluxo chamador.

## Regras
**CPA de plataforma ≠ CPA de ledger.** O CPA/ROAS lidos na plataforma de ads incluem pedidos
internos e podem incluir evento duplicado; rotule sempre como "CPA de plataforma" e cite o
fator ledger ÷ plataforma do `pnl-mensal` mais recente com seu período, se disponível.
Com o mesmo gasto e denominadores positivos, CPA do ledger ÷ CPA da plataforma equivale a compras atribuídas ÷ pedidos pagos externos. Não multiplique o CPA por um fator histórico nem o apresente como lucro.

- Somente leitura no Meta. Entidade abaixo do piso de diagnóstico (`piso_diagnostico` da
  `hermes:regua-decisao`; parâmetro das réguas do workspace ou dos defaults, na moeda do perfil) sai como "dados
  insuficientes".
- Benchmark sempre com fonte citada; número sem contexto é número solto.
- Português BR.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
