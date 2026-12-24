# Conceito completo e gravação

> Leia com as headlines já escolhidas pelo humano, antes de escrever o primeiro conceito.
> Os paths do workspace resolvem pela regra única de `${CLAUDE_PLUGIN_ROOT}/skills/criativo-fluxo/references/defaults.md`;
> os literais são ilustrativos do default, não hardcode. Troque `${CLAUDE_PLUGIN_ROOT}` pela raiz do plugin.

## Cada conceito (bloco completo)

- **Hipótese**: "Apostamos que [público] vai responder a [ângulo] porque [razão ancorada em
  dado/comportamento — cite a fonte]".
- **Observação humana**: em 1 frase, a verdade específica observável que sustenta a headline.
  Sem ela o conceito não é escrito — headline sem observação é template com palavra dentro.
- **Arte**: arquétipo (slug canônico da marca), **estilo** (slug do cardápio de estilos do
  workspace, quando existir, ex.: post-it, conversa de celular, foto de produto, nativo de
  celular; sem cardápio, descreva o estilo em 2-3 palavras), formato, composição executável (plano
  principal, ambiente, texto sobreposto exato ≤ ~5 palavras + posição, cor dominante),
  orientação.
- **Copy**: headline (≤125 chars) **aprovada nos 4 testes** — declare no brief o resultado do
  teste de troca do termo definidor —, body (situação → desenvolvimento conforme framework →
  CTA com oferta vigente), CTA button (valores da plataforma: `SHOP_NOW`, `LEARN_MORE`...),
  URL destino. Copy **original** — inspirar em padrão de concorrente, nunca copiar texto.
- **Teste**: variável isolada vs anúncio referência (**exatamente UMA**), sinal de sucesso e
  critério de pausa **ancorados no CAC alvo do unit-economics mais recente** — nunca números
  de memória; sem relatório disponível, declare faixa e marque "ajustar com o humano".

## Gravação

6 arquivos em `marketing/criativos/briefs/`: `AAAA-MM-DD-<tema>-c1.md` … `-c5.md` (um por
conceito, frontmatter: tema, angulo, estilo, publico_alvo, objetivo, observacao_humana, criado_em,
status: a-produzir, baseado_em_analise) + `-backlog.md` (tabela-resumo com prioridade 🔴 evidência / 🟡 clássico
/ 🟢 exploração e links; registra também as headlines candidatas que o humano não escolheu,
com o motivo, e o estado da voz de cliente).

Rodou sem análise de criativos recente (>30d ou inexistente) → banner no topo do backlog:
"⚠️ Conceitos baseados só em contexto da marca, não validados em padrões da conta".
