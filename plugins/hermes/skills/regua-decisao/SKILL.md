---
name: regua-decisao
description: "Decide whether to pause, keep, scale or step back an ad set or ad with one deterministic decision tree (pausar / manter / escalar / reverter-degrau). Use when o usuário pergunta 'pauso ou mantenho', 'posso escalar', 'reverto o degrau', 'esse conjunto já tem veredito', régua de decisão, piso de gasto, janela mínima, ou quando fadiga-criativa, otimizar-verba, analise-diaria ou sintese-semanal precisam de veredito. Somente leitura."
allowed-tools: Read, Grep, Glob, Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/regua-decisao/scripts/regua-decisao.mjs" *)
---

# Régua de Decisão

> Paths do workspace (`financeiro/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.

Fonte **única** da árvore de decisão de tráfego do hermes. `fadiga-criativa`, `otimizar-verba`,
`analise-diaria` e `sintese-semanal` pedem o veredito aqui em vez de copiar a regra: regra
copiada desatualiza. A decisão é calculada por script, nunca de cabeça:

    node "${CLAUDE_PLUGIN_ROOT}/skills/regua-decisao/scripts/regua-decisao.mjs" --entrada <entrada.json>

Quando só a leitura foi autorizada, `--entrada -` lê o JSON pelo stdin, sem criar arquivo.

## Depois de uma compactação

Resumo automático na conversa? **Releia esta skill** (invoque `hermes:regua-decisao` de novo ou leia este
arquivo) e o arquivo da fase em **Leitura por fase**, antes de agir. O Claude Code só devolve o começo de
cada skill; as references não voltam.

## Entrada (uma entidade por chamada: conjunto, anúncio ou campanha)

| Campo | Obrigatório | O que é |
|---|---|---|
| `moeda` | sim | código de 3 letras da moeda do perfil do negócio (ex.: `BRL`, `EUR`), sem padrão |
| `janela_dias` | sim | dias da janela padrão (abaixo) em que a entidade veiculou, todos depois da última edição significativa |
| `gasto`, `conversoes` | sim | totais da janela, o gasto na `moeda` |
| `receita` ou `roas` | não | `roas` explícito vence a receita; sem os dois, ROAS desconhecido |
| `numeros` | não | origem dos totais: `plataforma` (padrão) ou `ledger`; muda o rótulo do lucro |
| `dias_desde_ultima_edicao` | sim | dias da última edição significativa até o fim da janela; a criação conta como edição |
| `dias_desde_ultimo_degrau` | sim | dias do último aumento de verba ainda não revertido até o fim da janela; `null` só quando a fonte confirma que não houve aumento |
| `eventos_otimizacao` | não | eventos de otimização na janela |
| `reguas` | sim | `fonte`, `cac_breakeven`, `cac_alvo`, `roas_breakeven` e, se houver, `roas_alvo` |
| `config` | sim | os parâmetros de heurística (abaixo) |

**De onde vêm os dias.** Levante as duas datas antes de montar a entrada: última edição significativa e
último aumento de verba, no log de atividade da conta (ou no registry do workspace, quando ele registra
as mudanças). Procure cada uma onde ela acontece: a verba mora no conjunto ou na campanha, nunca no anúncio.
Vale a mudança mais recente entre a entidade e o que está acima dela; numa campanha, conte também os
conjuntos dela. Conte até o último dia da janela, não até a data da execução: aumento em 24/11 com janela
até 30/11 são 6 dias. Sem uma delas, a data é `unknown`: suspenda o veredito da entidade e diga o que
falta. Um aumento esquecido muda a decisão: a régua manda escalar de novo, ou pausar quem só precisava
voltar um degrau. Conjunto criado há 3 dias entra com `dias_desde_ultima_edicao` 3 e fica em aprendizado.
Depois de reverter um degrau, mande `dias_desde_ultimo_degrau` `null` (ou o aumento anterior, se ainda
houver um em avaliação); a reversão conta como edição significativa, para a janela seguinte não julgar a
verba revertida.

**Janela padrão.** Todos os dias depois da última edição significativa ou do último aumento de verba, o
que for mais recente, até o teto de 28 dias (ou a janela mínima configurada, se for maior), terminando no
último dia fechado ou, na análise de uma data passada, nessa data. Com aumento mais recente que a janela
mínima, use a janela mínima mais recente. A mesma série pode dar pausar em 7 dias, manter em 14 e escalar em 21: por
isso a regra mora só aqui, e quem pede o veredito aponta para ela. O relatório cita a janela usada (datas e
`janela_dias`). Outra janela, só a pedido do usuário e com essa escolha escrita ao lado do veredito.

**Réguas por lookup.** CAC e ROAS vêm do relatório `unit-economics` mais recente do workspace
(`financeiro/relatorios/unit-economics-*.md`), com o arquivo citado em `reguas.fonte`. Sem relatório, rode
`hermes:unit-economics` antes. O script sai com exit 1 e cita o campo quando falta a fonte, o campo é
desconhecido, o valor está fora do tipo ou as réguas são incoerentes: corrija a entrada, sem contornar.

**Heurísticas sem padrão.** Sete parâmetros são obrigatórios em `config`: `piso_diagnostico`,
`piso_opiniao_fadiga`, `piso_veredito_pausa`, `conversoes_minimas_escala`, `intervalo_minimo_degrau_dias`,
`lucro_por_real_referencia_min` e `lucro_por_real_referencia_max`. Resolva cada um (seção
`## Réguas de decisão` do CLAUDE.md do workspace, depois `~/.claude/hermes/defaults.md`); sem valor, pergunte
ao usuário. Janela mínima (7 dias, não aceita menos), avaliação de degrau e aprendizado têm default no script.

## Saída

- `decisao`: `pausar`, `manter`, `escalar` ou `reverter-degrau`. Entra inteira no relatório de quem chamou,
  com `gatilho`, `motivo` e `rotulo`, a régua ao lado do número, em português e na moeda do perfil.
  `regras_aplicadas` diz a origem de cada regra.
- **Evidência fraca** não muda a decisão de pausar: com poucas vendas, o motivo avisa "evidência fraca:
  N vendas". Leve o aviso inteiro ao relatório, ao lado do veredito.
- `lucro`: o lucro do período e o lucro por real investido, ao lado do veredito e antes de qualquer
  recomendação. Informa e não muda a árvore. Para o lucro real, rode de novo com os pedidos do ledger e
  `numeros: ledger`, se o ledger disser quais pedidos vieram desta entidade; sem isso, ele só existe para a
  conta inteira.
- `janela_dias`: a janela avaliada, para o relatório citar. `metricas`, `reguas` e `config` repetem o que
  foi usado.
- `pisos_atingidos` (`diagnostico`, `opiniao_fadiga`, `veredito_pausa`) e `piso_veredito_pausa_efetivo`:
  quem chama usa esses valores em vez de recomparar o gasto com número próprio.

## NUNCA fazer

- Nunca decidir de cabeça nem refazer a árvore em prosa: a decisão é a do script.
- Nunca mandar `null` no lugar de data desconhecida, nem contar dado ausente como zero.
- Nunca trocar a janela padrão por conta própria, nem para chegar a outro veredito.
- Nunca preencher heurística, moeda ou régua de memória: o número vem com a fonte ao lado.
- Nunca apresentar heurística de mercado como regra de plataforma: o rótulo do gatilho vai ao relatório.
- Nunca chamar lucro de plataforma de lucro real, nem corrigi-lo pelo fator do `pnl-mensal`.
- Nunca pausar, escalar ou reverter na plataforma: a skill só recomenda, e a decisão é do humano.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.

## Leitura por fase

| Quando | Leia |
|---|---|
| Montar `config`, entender um campo recusado ou ler o lucro | `references/parametros-e-lucro.md` |
| Explicar um veredito ou gatilho, degrau em avaliação, conta pequena | `references/arvore.md` |
| Origem de cada regra (oficial, heurística ou metodologia) | `${CLAUDE_PLUGIN_ROOT}/references/regras-origem.md` |
