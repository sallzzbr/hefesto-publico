---
name: analise-diaria
description: "Analyze the daily state or create a read-only snapshot of a Meta Ads portfolio — ritual diário nos 3 níveis ou resumo consolidado por período/campanha, sempre com réguas por lookup. Use when o usuário pedir 'análise de hoje', 'análise diária', 'como estão os ads hoje', 'daily ads check', 'snapshot Meta', 'resumo da conta'. Somente leitura; a decisão é sempre do humano."
allowed-tools: Read, Grep, Glob, Bash(python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/analise-diaria/scripts/diaria.py" recorte *), Bash(python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/analise-diaria/scripts/diaria.py" consultar *), Bash(python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/analise-diaria/scripts/diaria.py" serie *), Bash(python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/conferir_conta.py" *)
---

# Análise Diária

> Paths do workspace (`marketing/`, `financeiro/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.

> Conectores: esta skill fala em categorias (ver `${CLAUDE_PLUGIN_ROOT}/CONNECTORS.md`); o que é específico do canal vive em `meta-ads.md` e `ledger.md`, em `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/`. Sem conector da categoria, peça o export (CSV) em vez de inventar o número.

Encoda o ritual "análise de hoje" de uma conta Meta Ads: ler o portfólio ativo, estender a série dia a dia,
conferir as réguas e levantar alertas. É o complemento diário do briefing semanal: mais raso, mais rápido,
**sem agir na plataforma**. Toda decisão (pausar, escalar, manter) é do humano. Responda em português.

## Depois de uma compactação

Resumo automático na conversa? **Releia esta skill** (invoque `hermes:analise-diaria` de novo ou leia este
arquivo) e o arquivo da fase em **Leitura por fase**, antes de agir. O Claude Code só devolve o começo de
cada skill; as references não voltam. Confira por `consultar` o que já foi gravado. Com `concluido`, não
refaça a coleta, a não ser que estivesse corrigindo o dia: aí volte à fonte e grave com `anterior`. Com
`pendente`, use `retomar`. Com `ausente`, refaça o `recorte` com o mesmo D e a coleta na fonte. Com
`desatualizado`, siga o ritual. Nenhum número por anúncio sai do resumo da conversa.

## Modos

- **Modo diário** (default): último dia completo no fuso da conta ou data explícita (D), com o MTD do mês
  de D. É o que "hoje", "diária" e "ads rodando" pedem.
- **Modo snapshot**: resumo da conta e das campanhas num período, sem o controlador e sem mexer no registry.
  É o que "snapshot", "resumo da conta" ou um período (`last_7d`, `last_30d`, `lifetime`) pedem. Siga só
  `references/snapshot.md`.

## O que vem do workspace

Id da conta (CLAUDE.md ou registry), **réguas vigentes** (`financeiro/relatorios/unit-economics-*.md` mais
recente: leia os números dele e cite o arquivo; sem relatório, rode `hermes:unit-economics` antes),
critérios por teste (`marketing/estrategia/backlog-testes.md`), doutrina de estrutura (ex.:
`marketing/meta-ads/`), campos válidos do conector (no adaptador) e análises anteriores
(`marketing/inteligencia/analises-diarias/`). Sem workspace de marketing no cwd, **PARE**.

## Ritual diário

Leia `references/ritual.md` e `references/coleta-do-diario.md` antes da primeira coleta. O controlador pede
Python 3.10+:

    python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/analise-diaria/scripts/diaria.py" <ação> "<base de marketing>" < entrada.json

1. **Recorte.** Confirme ID, moeda e fuso IANA na fonte e no workspace: divergência ou ausência bloqueia a
   agregação. Use `recorte` uma vez, depois `consultar`. Gravação pendente se retoma com `retomar` e a
   chave original, mesmo após meia-noite. Informe atraso e lacunas.
2. **Coleta.** Rodando é só o ad ACTIVE em campanha, conjunto e ad. Levante por ad, contando o conjunto e a
   campanha dele, a data da última edição significativa e a do último aumento de verba; depois colete o dia D,
   o MTD até D e a janela padrão da `hermes:regua-decisao`, inteira e terminada em D, com a mesma fonte e
   atribuição, porque a série gravada pode não ter todos os dias dela. Confira paginação, datas e totais independentes antes de marcar o dia completo, e estenda
   a série com `serie`. Impulsionamento, identificado pelo `optimization_goal` e nunca pelo nome, fica fora
   de CPA, ROAS, CTR e veredito, com o gasto numa linha própria. Rotule "CPA de plataforma", que não é lucro.
3. **Conferência da conta.** Antes de julgar qualquer anúncio, siga
   `../unit-economics/references/conferencia-da-conta.md` com o gasto da conta inteira:
   `python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/conferir_conta.py" < entrada.json`
   **Sem veredito individual** fica o ad sem ficha, sem objetivo de venda confirmado ou sem data e fonte da
   última edição significativa e do último aumento de verba. Liste o motivo e o que falta.
   **Alerta de perda** vai no topo do relatório. Verdadeiro, interrompa propostas de aumento e peça revisão
   humana. Nulo, a checagem está indisponível: mostre o `alerta_perda_motivo`.
4. **Veredito por ad.** Cruze cada ad elegível com o critério do teste (backlog), a doutrina e a economia
   (CPA contra CAC máximo e CAC alvo, ROAS contra breakeven), sempre com **a régua ao lado do número**. A
   decisão sai da `hermes:regua-decisao`, na janela padrão dela; cite a janela usada. `manter` vira MANTER só
   com o gatilho `dentro-da-regua`; com qualquer outro (aprendizado, janela, piso, sinal divergente, espera
   entre degraus) vira OBSERVAR, com o motivo ao lado. O critério de gasto acumulado do teste é checkpoint:
   batido, o ad passa pela régua nessa rodada e o relatório cita o critério ao lado do veredito dela, que
   vale mesmo quando é `manter`. São só três valores:

- **MANTER**: dentro das réguas, sem gatilho batido.
- **OBSERVAR**: aprendizado, sinal divergente, dado insuficiente ou espera da régua.
- **RÉGUA ATINGIDA — DECIDIR**: `pausar`, `escalar` ou `reverter-degrau`, com motivo, rótulo e o lucro do
  período (de plataforma, absoluto e por real investido). A skill recomenda e **nunca executa**.

5. **Alertas.** Fadiga, só em janelas iguais e adjacentes; pacing contra a meta vigente do mês de D; e
   próximos checkpoints com data.
6. **Gravar.** Use só `gravar` do controlador, com a `versao_fonte` da extração. Cada recomendação relevante
   entra na trilha do registry como **proposta**, separada de aprovação e de execução. Para corrigir,
   compare com a revisão vigente, documente a diferença e informe `anterior`. Confira por `consultar`. Em
   conflito, preserve os arquivos. Se a gravação estiver bloqueada, entregue o diagnóstico e diga o que ficou
   sem gravar.

## NUNCA fazer

- Nunca criar, editar, ativar ou pausar nada na plataforma de anúncios, nem mudar verba.
- Nunca usar régua de memória: o número vem do relatório citado.
- Nunca marcar um ad como rodando sem conferir os três níveis.
- Nunca dar veredito fora dos três valores, nem RÉGUA ATINGIDA sem o veredito da régua.
- Nunca contar dia ou compra ausente como zero, nem trocar em silêncio o período pedido.
- Nunca gravar por fora do controlador, nem apagar ou sobrescrever ação humana.
- Nunca criar arquivo, nem temporário, quando só a leitura foi autorizada. Não envie nada nem crie agenda.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.

## Leitura por fase

Não aja numa fase só com este resumo: leia antes o arquivo dela.

| Quando | Leia |
|---|---|
| Diário: controlador, gravação, correção, retomada e bloqueio | `references/ritual.md` |
| Diário: portfólio, métricas, série e alertas | `references/coleta-do-diario.md` |
| Diário: conferência da conta | `../unit-economics/references/conferencia-da-conta.md` |
| Snapshot | `references/snapshot.md` |
