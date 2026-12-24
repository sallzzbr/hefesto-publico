---
name: sintese-semanal
description: "Synthesize a weekly ads briefing into 3 ranked actions — cruza as saídas de funil, fadiga criativa e eficiência de verba e produz exatamente 3 ações ranqueadas por impacto, cada uma com número-prova e próximo passo concreto. Use when o usuário pedir 'síntese do briefing', 'fecha o briefing semanal', 'o que fazer essa semana com os ads', ou como Fase final de um briefing. Recomendação, nunca execução."
allowed-tools: Read, Grep, Glob
---

# Síntese Semanal

> Paths do workspace (`marketing/`, `branding/`, `contexto/`, `financeiro/`, `scripts/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.

> Conectores: esta skill fala em categorias (ver `${CLAUDE_PLUGIN_ROOT}/CONNECTORS.md`); o que é específico do canal vive em `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/meta-ads.md`, `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/ledger.md`, `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/ga4.md`. Sem conector da categoria, peça o export (CSV) em vez de inventar o número.

Fecha um briefing semanal: cruza as fases anteriores e entrega **exatamente 3 ações
ranqueadas por impacto**, prontas para o humano decidir na segunda-feira.

## Input

As saídas das fases do briefing (no workspace: `hermes:saude-do-funil`,
`hermes:fadiga-criativa` em `marketing/inteligencia/fadiga-criativa/`,
`hermes:otimizar-verba` em `marketing/inteligencia/budget-optimizer/`). Se alguma fase não
rodou no período, diga qual e o que a síntese perde sem ela — não invente números.

## Estrutura da síntese (obrigatória)

```
🔴 #1 — MAIOR IMPACTO (impacto: alto, esforço: variável)
Ação: [verbo + objeto + critério]
Por quê: [referência ao número de uma das fases]
Como: [3-5 passos práticos para o humano executar]
Próximo passo concreto: [1 comando ou 1 ação manual]

🟡 #2 — IMPACTO MÉDIO
[mesma estrutura]

🟢 #3 — QUICK WIN
[mesma estrutura — algo que dá pra fazer em < 30min]
```

## Regras da síntese

- Cada ação **cita** ao menos 1 número específico (CAC, ROAS, freq, score…), com fonte.
- Cada ação **aponta** o próximo passo executável (`hermes:sugerir-criativos`,
  `hermes:evoluir-vencedor`, command do workspace, ou ação manual no Gerenciador).
- Nada de vago: "melhorar o criativo" → ❌. "Pausar `<slug>` (CPA R$X / alvo R$Y do
  unit-economics citado) e rodar `hermes:evoluir-vencedor <slug-vencedor>` com 3 variações"
  → ✅.
- **Não recomendar KILL, escala ou reversão sem o veredito da `hermes:regua-decisao`**
  (`pausar`, `escalar`, `reverter-degrau`, com motivo, rótulo e o lucro do período, de plataforma, absoluto
  e por real investido): ela é a fonte única da árvore
  de decisão. Referencie o veredito, não copie a regra (regra copiada desatualiza). O veredito vale
  na janela padrão da régua, não na semana do briefing: cite a janela usada.

## Fechar o loop (junto com o humano)

1. **Registry:** para cada anúncio com dados suficientes, propor `resultado_resumo` e
   `classificacao`. Com o sim do humano, grave o mesmo valor nos dois lugares: na linha do anúncio
   no `_indice.csv` e no cabeçalho (frontmatter) da ficha `.md`. Com o valor só num deles, a análise
   diária desse anúncio para. Espelhe também em Resultado/Histórico da ficha. Se a recomendação
   não virou linha no registry, ela não aconteceu para o painel de operação.
2. **Memória narrativa:** vencedor confirmado → entrada no arquivo de vencedoras do
   workspace (`marketing/referencias/`); aprendizado de teste → `backlog-testes.md`.
   **Cláusula de inferência (bloqueante)** — antes de registrar uma medição como regra ou
   aprendizado, responda: (1) **quantos casos** foram olhados, e com que **variância**? (2) a
   amostra cobre as **variantes relevantes** (cor/modelo/contexto)? (3) qual
   **contra-exemplo** barato refutaria — foi checado? Medição sem essas três respostas entra
   como OBSERVAÇÃO, não como regra.
3. **Relatório consolidado:** gravar o briefing em
   `marketing/inteligencia/briefings-semanais/AAAA-MM-DD.md` (fases + síntese + apêndices de
   lookup e updates aplicados), no formato dos anteriores do workspace.

## Regras

- Somente leitura no Meta; tudo é recomendação — o humano decide o quê e quando.
- Português BR.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
