---
name: analise-diaria
description: "Analyze the daily state or create a read-only snapshot of a Meta Ads portfolio — ritual diário nos 3 níveis ou resumo consolidado por período/campanha, sempre com réguas por lookup. Use when o usuário pedir 'análise de hoje', 'análise diária', 'como estão os ads hoje', 'daily ads check', 'snapshot Meta', 'resumo da conta'. Somente leitura; a decisão é sempre do humano."
allowed-tools: Read, Grep, Glob
---

# Análise Diária

> Paths do workspace (`marketing/`, `branding/`, `contexto/`, `financeiro/`, `scripts/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.

> Conectores: esta skill fala em categorias (ver `${CLAUDE_PLUGIN_ROOT}/CONNECTORS.md`); o que é específico do canal vive em `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/meta-ads.md`, `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/ledger.md`. Sem conector da categoria, peça o export (CSV) em vez de inventar o número.

Encoda o ritual "análise de hoje" de uma conta Meta Ads: ler o portfólio ativo, montar a
série dia-a-dia do vencedor e dos testes, conferir as réguas de decisão e levantar alertas.
É o complemento diário do briefing semanal — mais raso, mais rápido, **sem mexer em nada**.

**Somente leitura + sugestões.** Nunca crie, atualize ou ative uma entidade da plataforma de anúncios. Toda decisão (pausar, escalar,
manter) é do humano.

## Modos e argumentos

- **Modo diário** (default): ritual operacional de ontem + MTD descrito nos passos 1–6.
- **Modo snapshot**: resumo rápido da conta e das campanhas no período pedido, descrito na
  seção própria abaixo. Aceita `last_7d` (default), `last_14d`, `last_30d`, `maximum`,
  `lifetime` ou range explícito `since/until`.

Se o pedido não distinguir os modos, "hoje", "diária" e "ads rodando" selecionam o modo
diário; "snapshot", "resumo da conta" ou um dos períodos acima selecionam o modo snapshot.

## Contrato de workspace (cola local — a skill NÃO carrega nada disso)

Do workspace vêm: o **id da conta** (CLAUDE.md/registry do workspace), as **réguas vigentes**
(`financeiro/relatorios/unit-economics-*.md` mais recente — ler os números DELE e citar o
arquivo usado; sem relatório, rodar `hermes:unit-economics` antes: régua decorada não entra
no veredito), os **critérios por teste** (`marketing/estrategia/backlog-testes.md`), as
**réguas de estrutura** (doutrina do workspace, ex.: `marketing/meta-ads/`), os **campos
válidos do conector** (consulte o adaptador para gasto, ROAS, custo por resultado,
compras, CTR, frequência, impressões e unidade da verba diária) e as **análises anteriores**
(`marketing/inteligencia/analises-diarias/`). Sem workspace de marketing no cwd, **PARE**.

## Passos

### 1. Identificar o portfólio ativo (3 níveis)

Consulte o estado efetivo via adaptador de anúncios em **cascata: campanha → conjunto → ad**.
**ACTIVE em campanha não garante entrega** — só conta como "rodando" o ad ACTIVE nos 3
níveis. Saída: lista de ads entregando com ids, verba diária do conjunto e slug local
(cruzar com os `_indice.csv` do registry do workspace).

**Após qualquer ativação em lote** (script, planilha, regra automática): conferir
NOMINALMENTE o que voltou a ACTIVE, item a item — lote ressuscita anúncio pausado de
propósito, e um pausado-por-decisão rodando de novo é regressão silenciosa de decisão
humana. Cruze a lista com o registry e alerte o que não deveria estar rodando.

### 2. Puxar métricas de ONTEM e MTD por ad

Para cada anúncio ativo, colete dois períodos, ontem e MTD (dia 1 do mês até ontem). **Funil completo só quando houver
sinal estranho** (gasto alto sem compra, ATC alto sem fechar): puxar o detalhamento das ações
etapa a etapa. Se o MCP não cobrir alguma etapa e o workspace tiver credencial de leitura
própria documentada, use-a conforme as regras do workspace — nunca por fora delas.

**Boost fora da régua:** tráfego que NÃO otimiza por conversão (boost/impulsionamento e
afins) fica FORA de CPA/ROAS/CTR médios e de qualquer veredito — identifique pelo campo
`optimization_goal` (e pelo objetivo da campanha), NUNCA pelo nome da entidade. O gasto
total real sobrevive no relatório numa linha própria, rotulada. Razão: gasto sem compra no
denominador contamina a régua e derruba decisão boa.

**CPA de plataforma ≠ CPA de ledger.** O CPA/ROAS lidos na plataforma de ads incluem pedidos
internos e podem incluir evento duplicado; rotule sempre como "CPA de plataforma" e cite o
fator ledger ÷ plataforma do `pnl-mensal` mais recente com seu período, se disponível.
Com o mesmo gasto e denominadores positivos, CPA do ledger ÷ CPA da plataforma equivale a compras atribuídas ÷ pedidos pagos externos. Não multiplique o CPA por um fator histórico nem o apresente como lucro.

**Conferência da conta.** Antes de julgar cada anúncio, use a seção `Conferência da conta` de `hermes:unit-economics` e execute `${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/conferir_conta.py` com o JSON agregado via stdin. Inclua também anúncios que gastaram no período e já não estão ativos. Preserve o gasto total da conta. Separe venda de outros objetivos e de gasto sem ficha no registry, mesmo quando o objetivo declarado for venda. Só a parcela de venda com ficha entra no acompanhamento da meta de venda.

Sem ficha, sem objetivo de venda confirmado ou sem data e fonte confiáveis da última edição significativa, liste o motivo em `suspensos` e **não emita veredito individual**. Não use a data de consulta como edição. Para os demais, confira os dias efetivos de veiculação antes de chamar a régua. Se o detalhamento não fechar com a conta, sinalize a divergência e suspenda a comparação. Sem ledger, mostre apenas o que a plataforma mede.

Mostre o alerta de perda no topo. Quando o limite aprovado for atingido, interrompa propostas de aumento e peça revisão humana. Sem resultado ou limite disponível, marque a checagem como indisponível. Se a fonte financeira vigente divergir da análise anterior, destaque as versões e reconfira as réguas antes de recomendar. Não recalcule faixas aprovadas por conta própria.

### 3. Montar a série dia-a-dia

Ler as análises anteriores e **estender a série** de cada ad acompanhado com o dia de ontem
(gasto, compras, CPA, ROAS, CTR, freq). Primeira execução começa a série (sinalizar).
Julgamento: vendas podem vir **em rajadas** — um dia seco isolado NÃO é sinal de morte. A
janela mínima e as demais travas do veredito vêm da `hermes:regua-decisao`.

### 4. Conferir réguas e dar veredito por ad

Cruzar cada ad elegível com os critérios do teste (backlog), as réguas gerais (doutrina) e a economia
(CPA vs CAC máximo, ROAS vs breakeven, CPA vs alvo — os três do unit-economics citado).
Sempre mostrar **a régua ao lado do número**. A decisão por ad sai da `hermes:regua-decisao`
(script, com a janela de avaliação do ad): `manter` vira MANTER, ou OBSERVAR quando o gatilho é
`sinais-divergentes`, `piso-pausa`, `piso-reversao`, `piso-diagnostico`, `janela-minima`,
`janela-mista`, `escala-sem-sinal`, `intervalo-degrau` ou `degrau-recente`; `pausar`, `escalar` e
`reverter-degrau` viram RÉGUA ATINGIDA — DECIDIR, citando decisão, motivo, rótulo e o lucro do
período (de plataforma, com o fator ledger ÷ plataforma: absoluto e por real investido). Veredito
fechado, só 3 valores:

- **MANTER** — dentro das réguas, sem gatilho batido.
- **OBSERVAR** — sinal divergente, dado insuficiente ou espera da régua, sem régua batida.
- **RÉGUA ATINGIDA — DECIDIR** — veredito `pausar`, `escalar` ou `reverter-degrau` da
  regua-decisao. A skill apresenta números e recomendação; **nunca executa**.

Sem veredito da régua, não há RÉGUA ATINGIDA: a skill não decide por conta própria. O critério
de gasto acumulado do teste (backlog) é o checkpoint de decisão: batido, o ad passa pela régua
nessa rodada e o relatório cita o critério ao lado do veredito dela, que vale mesmo quando é
`manter`.

### 5. Alertas

- **Fadiga:** CTR caindo vs média da série + frequência subindo no mesmo ad → alertar
  (versão rápida da regra de `hermes:fadiga-criativa` — para o quadro completo, rode a skill).
  **Cuidado com métrica acumulada:** frequência MTD (e qualquer métrica acumulada do
  período) cresce por definição — nunca é proxy de métrica diária nem evidência de fadiga.
  Fadiga só se lê em janelas iguais e adjacentes: CTR caindo COM frequência subindo na MESMA
  janela.
- **Pacing:** gasto MTD vs alvo mensal **vigente do workspace** (estratégia/doutrina — nunca
  um número decorado). Gap ou estouro > 15% vira alerta.
- **Próximos checkpoints:** listar com data, puxando gatilhos do backlog e dos registries.

### 6. Gravar análise + fechar o loop

Salvar em `marketing/inteligencia/analises-diarias/AAAA-MM-DD.md` (append-only, arquivo novo
por data), com: tabela do portfólio (verba, ontem, MTD, CTR, freq, veredito), séries por ad,
tabela de réguas (critério + fonte + acumulado + status), alertas e recomendações. Seguir o
formato das análises anteriores do workspace quando existirem.

**Recomendação relevante → linha no registry** (trilha no `.md` correspondente,
`proxima_acao`/Histórico): se a decisão não virou linha no registry, ela não aconteceu para
o painel de operação.

## Modo snapshot

1. Resolva o período pelos argumentos; sem período, use `last_7d`.
2. Consulte insights em `level=account` com `spend`, `purchase_roas`, `results`,
   `actions (compras)`, `ctr`, `cpc`, `cpm`, `impressions`, `reach`, `frequency` e
   `cost_per_result`.
3. Consulte `level=campaign`, ordenado por gasto decrescente, com os mesmos campos mais
   `name`, `status`, `objective` e `daily_budget`.
4. Calcule gasto e compras totais, CPA e ROAS blended. Para cada campanha, mostre gasto,
   compras, CPA, ROAS, CTR e frequência; cruze ids com os registries resolvidos e ponha
   hipótese, critério e régua vigente ao lado do observado. Campanha sem entrada local vira
   alerta explícito — não invente o pareamento.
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

## Regras

- Somente leitura no Meta, sempre.
- Sempre conferir os 3 níveis antes de marcar um ad como rodando.
- Sempre a régua ao lado do número; réguas SEMPRE por lookup, nunca de memória.
- Veredito é dos 3 valores fechados — sem "talvez pausar".
- Snapshot não atualiza registry nem transforma sugestão em ação.
- Português BR.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
