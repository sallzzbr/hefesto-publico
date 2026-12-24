---
name: analisar-gastos
description: "Analyze household spending over time, read-only. Use when o usuário perguntar 'onde estou gastando mais?' ou 'como estão meus gastos?', comparar meses ou categorias, procurar gasto fora do padrão ou conferir se as recorrências bateram. Para lançar, ver o status ou fechar o mês, use orcamento."
---

# Analisar Gastos

Esta skill lê o histórico do orçamento doméstico e devolve **entendimento**: evolução, médias,
variações fora do padrão e divergências entre o planejado e o real. Ela existe para a fase
"entender antes de controlar" — descreve padrões com números; não impõe limites nem prescreve
cortes.

## Regras invioláveis

1. **100% leitura.** Esta skill nunca cria, edita ou apaga lançamentos, cadastros ou arquivos.
   A única escrita possível é salvar um relatório em arquivo SEPARADO (ex.:
   `Financas/hestia/orcamento/analise-2026-06.md`), e só com confirmação explícita do usuário.
2. **Dados via conector do Google Drive**, pela subpasta `orcamento/` da pasta-base resolvida
   (regra única em `${CLAUDE_PLUGIN_ROOT}/skills/orcamento/references/defaults.md`: workspace →
   defaults do usuário → default `Financas/hestia/`; caminho, nunca ID — exemplos citam o
   default ilustrativamente). Conector indisponível → PARE e peça para conectar; nunca invente
   números. Leia todas as páginas da busca. Dois arquivos com o mesmo nome: pare e pergunte qual vale.
3. **Números na frente das frases.** "Alimentação está 32% acima da tua média de 6 meses", não
   "Alimentação subiu bastante". Tudo em BRL (`R$ 1.234,56`).
4. **Descrever, não prescrever.** A skill aponta padrões e diferenças; a decisão de cortar,
   remanejar ou manter é do usuário. Não é aconselhamento financeiro nem de investimento.

## Base de leitura

- Livros mensais `AAAA-MM.csv` (formato `data;tipo;categoria;descricao;valor;metodo`; arquivos
  no cabeçalho antigo, sem `tipo`, são lidos como só-despesas). Aplique o mesmo fallback de
  leitura do caminho legado da skill `orcamento` (`local_dados_legado`, default
  `Financas/economia-domestica/budget/`), avisando quando usar.
- `recorrencias.csv` (cadastro), quando existir.
- Janela default: o mês analisado **mais os 6 meses anteriores** (ou o período que o usuário
  pedir). A média histórica é a **dos meses anteriores** — o mês analisado não entra na base
  contra a qual ele é medido, por isso "média de 6 meses" quer dizer os 6 que vieram antes.
  Use o que existir:
  - 1 mês de dados → só a visão do mês; diga que comparação precisa de pelo menos 2.
  - 2 meses → variações mês a mês, sem média histórica.
  - 3+ meses → média e desvio entram.
  Nunca fabrique média de base curta sem dizer o tamanho da base ("média de 2 meses").

## As contas saem de SCRIPT

**Não some, não tire média e não calcule desvio de cabeça.** Todas as cinco seções abaixo vêm
prontas daqui — a tua parte é narrar, não recalcular:

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/gastos.py" \
  --livros <AAAA-MM.csv> [<AAAA-MM.csv> ...] [--mes AAAA-MM] [--hoje AAAA-MM-DD] \
  [--recorrencias recorrencias.csv]
```

Passe **um caminho por mês da janela**; o mês de cada lançamento sai do campo `data`, não do nome
do arquivo. Sem `--mes`, analisa o mais recente que já começou. Sem `--hoje`, vale a data do
sistema. O JSON traz `criterios` e `simplificacoes`: leia antes de escrever a frase, porque é lá
que está o que o número quer dizer.

Recusas e omissões que você **narra em vez de contornar**:

- **Mês em curso não é mês fechado.** Com `mes_em_curso` na visão do mês, abra a análise dizendo
  que o mês ainda não fechou e que os números são tudo o que já está no livro, inclusive conta com
  data que ainda não chegou: no dia 3, com salário e aluguel lançados, a poupança parece ter subido.
  Nesse caso o script não aponta queda de categoria, e o mês fica fora da tendência; não aponte por
  conta própria. Gasto que já passou da média continua valendo. Recorrência que não apareceu pode só
  não ter vencido. Ofereça a análise do último mês fechado, com `--mes`.
- **`--mes` sem lançamento** para com erro. Não analise um mês vazio "aproximando" pelo anterior.
- **Seção sem base** vem `null` com o motivo em `secoes_puladas` — repasse o motivo ao usuário
  (é a degradação da seção anterior), nunca preencha a seção por conta própria.
- **Categoria nova no mês** sai em `categorias_novas_no_mes`, fora das variações: sem gasto na
  base não existe "X% acima da média", e afirmar um percentual ali seria inventar.
- **Aporte não é gasto.** Despesa na categoria `Investimentos` (espelho de aporte da skill
  `investimentos`) fica fora das despesas e de toda a análise por categoria: não aparece na
  evolução, nas variações fora do padrão, nas categorias novas nem nas maiores mudanças. Ela
  aparece em `investido_no_mes` (visão do mês) e na série `aportes_por_mes`. Aporte dez vezes
  maior que a média é o usuário poupando, não gasto fora do padrão.
- **Resgate não é renda.** Receita na categoria `Investimentos` (espelho de resgate) é a
  transferência de volta: fica fora das receitas e da taxa de poupança e aparece em
  `resgatado_no_mes` e na série `resgates_por_mes`. Resgatar de um ativo e aplicar em outro no
  mesmo mês não infla a poupança.
- **Não existe rótulo de "limítrofe"** no JSON, de propósito. O script devolve
  `folga_sobre_o_limite` (a menor distância até um limiar atingido) e `criterios_atingidos`:
  folga pequena, ou um só critério batendo, é o caso que a seção 3 abaixo manda tratar como
  observação e não como alarme.

## Saídas

Monte a análise nesta ordem (pule seção sem base, avisando o porquê):

1. **Visão do mês**: receitas (sem resgates), despesas (sem aportes), investido no mês,
   resgatado no mês, poupança do mês (receitas − despesas), saldo em caixa (receitas + resgates
   − despesas − aportes) e taxa de poupança (poupança ÷ receitas, com o aporte contado como
   poupança; sem receitas no mês, diga isso e omita a taxa), comparados ao mês anterior. O saldo
   do exemplo "saldo R$ 1.240,00, R$ 380,00 acima de maio" é a **poupança do mês**:
   `poupanca_do_mes` e `poupanca_delta` (com `taxa_de_poupanca_anterior_pct` quando maio tiver
   receita; sem ela, diga o motivo que o JSON traz). O saldo em caixa entra como linha à parte e
   nunca no lugar da poupança: queda do caixa explicada por `investido_delta` (aporte maior que o
   do mês anterior) não é piora, é o usuário investindo mais; alta do caixa explicada por
   `resgatado_delta` também não é melhora. A variação do caixa é sempre `poupanca_delta` −
   `investido_delta` + `resgatado_delta`.
2. **Evolução por categoria** — série dos últimos N meses por categoria de despesa, marcando a
   tendência (subindo / estável / caindo) pelo movimento dos últimos 3 meses fechados. A régua é
   monotonicidade estrita: sobe-sobe é "subindo", desce-desce é "caindo", e qualquer
   zigue-zague é "estável" — inclusive o que termina alto. Mês sem lançamento na categoria vale
   R$ 0,00 na série e na média, para que o tamanho da base seja o mesmo em toda categoria.
3. **Variações fora do padrão** — destaque categoria cujo gasto no mês está **acima da média
   histórica + 1 desvio padrão** OU **mais de 30% acima da média**, no formato "Alimentação está
   32% acima da tua média de 6 meses (R$ 2.640,00 vs R$ 2.000,00)". Os limiares são heurística de
   apresentação — mencione casos limítrofes como observação, não alarme; use a
   `folga_sobre_o_limite` e os `criterios_atingidos` do JSON para saber o quão apertada foi a
   chamada. Categoria com `base_esparsa` (que só aparece em alguns meses da base) é observação,
   nunca alarme. Em mês fechado, aponte também o desvio para baixo quando for notável (pode ser
   conta que não chegou, não economia).
4. **Maiores mudanças mês a mês** — as 3 categorias que mais cresceram e as que mais caíram em
   valor absoluto vs mês anterior.
5. **Recorrências × realidade** — com `recorrencias.csv` presente: recorrência cujo valor lançado
   divergiu do cadastro (assinatura que subiu de preço), e recorrência prevista que não apareceu
   no mês. O casamento é **por tipo e descrição igual ao nome**, usando cada lançamento uma vez. Mostre coincidências parciais como possíveis, sem descontá-las. Compare também preços diferentes — de propósito, e diferente
   da checagem de "já lancei isso?" da skill `orcamento`: com o valor no casamento, a assinatura
   que subiu de preço cairia em "não apareceu" e o aumento ficaria invisível. Receita recorrente
   entra também: salário que não caiu é notícia. Sem cadastro, pule a seção avisando que não há
   recorrências cadastradas.

Feche com um resumo de 2–3 frases do que mais merece atenção — em tom de observação, não de
ordem.

## Sugestões opcionais

Com `--sugerir-orcamento`, `gastos.py` calcula `orcamento_sugerido` pela mediana dos totais mensais de despesa por categoria nos livros anteriores ao mês analisado. Exija ao menos quatro meses anteriores. Categoria ausente em livro informado conta zero. Meses sem livro, aportes e resgates ficam fora. Exiba as medianas positivas com o período e ofereça ajuste. É sugestão, nunca limite automático.

## Conferência de proventos históricos

Receitas antigas em `Investimentos` cuja descrição mencione dividendos, proventos, JCP, juros sobre capital, cupom ou rendimento exigem conferir a classificação com o dono. A descrição é indício, não prova: não converter automaticamente nem inferir classificação pela ausência de palavras. Os scripts de resumo e análise histórica retornam `conferencia.estado: classificacao_pendente`, lançamentos identificados e `totais_provisorios: true` nesses casos. Os cálculos preservam as categorias originais; não apresentar totais, taxa de poupança ou comparação entre meses como conferidos enquanto houver pendência, inclusive no mês anterior.

Mostrar o lançamento e perguntar uma classificação por vez, encerrando o turno: resgate do patrimônio ou provento recebido? Reaproveitar resposta já dada para o mesmo lançamento. Resgate permanece transferência; provento recebido entra como receita em outra categoria escolhida pelo dono. Apresentar a correção exata e obter autorização antes de escrever, preservando histórico e evitando duplicação; não alterar planilha nem CSV automaticamente. Recalcular após correção autorizada. Se o dono confirmar resgate, registrar essa decisão na conversa/relatório sem falsificar o dado de origem; o detector pode continuar emitindo o indício, que deve ser confrontado com a confirmação registrada. Ausência de alerta não comprova revisão de todo o histórico.

Em `avisos`, mostre as grafias fundidas nas despesas. Caixa e acento não separam categorias. A grafia mais frequente representa o grupo e a primeira observada desempata.
