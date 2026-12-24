# Artefato de rotas

> Leia antes de gravar `<slug>__rotas.md` e antes de pedir os roughs das rotas.
> Os paths do workspace resolvem pela regra única de `${CLAUDE_PLUGIN_ROOT}/skills/criativo-fluxo/references/defaults.md`;
> os literais são ilustrativos do default, não hardcode. Troque `${CLAUDE_PLUGIN_ROOT}` pela raiz do plugin.

É este arquivo que `hermes:criativo-fluxo` lê para gerar os roughs e, com a rota aprovada, produzir a peça. Rota sem
`segmento` ou sem `acoes` não passa no portão.

## Exemplo completo

Uma rota de texto, que não gasta imagem, e uma com foto gerada. Cada rota é um objeto JSON dentro do frontmatter.
A rota 2 precisa de um compositor que declare `base` no manifesto. O do kit de início só faz texto: com ele, escreva só
rotas de texto, porque uma rota recusada para o arquivo inteiro.

```yaml
---
slug: 2026-01-15-cadeira-c1
brief_path: marketing/criativos/briefs/2026-01-15-cadeira-c1.md
criado_em: 2026-01-15
rota_aprovada: null
prancheta: { "baselinePath": null, "paleta": ["#1F2A44", "#F4F1EA"], "clonar": "fundo liso e frase curta da referência 12", "evitar": "bloco opaco atrás do texto", "aprendizados": [] }
rotas:
  - { "n": 1, "nome": "frase na parede", "estilo": "placa", "arquetipo": "texto", "segmento": "escritorio",
      "composicao": "IDEIA: a dor chega sempre no mesmo horário. LEITURA: 1º frase / 2º nada, a frase basta / produto: a cadeira, no texto do anúncio / ação: botão do anúncio. CONTRASTE: nenhum necessário. JUSTIFICATIVAS: frase, porque é a mensagem.",
      "textoEsperado": "Às 16h as costas avisam", "promptIa": null,
      "acoes": [
        { "op": "compor", "compositor": "compor_texto", "saida": "marketing/criativos/renders/escritorio/2026-01-15-cadeira-c1.png",
          "textos": { "titulo": "Às 16h as costas avisam" }, "formato": "feed" }
      ],
      "referencia": "banco-visual/12", "porque": "testa a frase sozinha, sem custo de imagem" }
  - { "n": 2, "nome": "fim de tarde", "estilo": "foto-nativa", "arquetipo": "foto", "segmento": "escritorio",
      "composicao": "IDEIA: a dor chega sempre no mesmo horário. LEITURA: 1º pessoa se ajeitando / 2º frase / produto: a cadeira em cena / ação: botão do anúncio. CONTRASTE: área negativa da parede. JUSTIFICATIVAS: pessoa, porque mostra a dor; frase, porque a nomeia; cadeira, porque é o produto.",
      "textoEsperado": "Às 16h as costas avisam",
      "promptIa": "Fotografia realista de uma pessoa se ajeitando na cadeira do escritório, luz de fim de tarde, parede lisa à esquerda, sem texto na imagem",
      "acoes": [
        { "op": "gerar", "prompt": "Fotografia realista de uma pessoa se ajeitando na cadeira do escritório, luz de fim de tarde, parede lisa à esquerda, sem texto na imagem",
          "saida": "marketing/criativos/base/2026-01-15-cadeira-c1__rota2_rough.png", "tamanho": "1024x1280", "rough": { "tamanho": "512x640" } },
        { "op": "compor", "compositor": "compor_texto", "base": "{{BASE}}", "saida": "marketing/criativos/renders/escritorio/2026-01-15-cadeira-c1.png",
          "textos": { "titulo": "Às 16h as costas avisam" }, "formato": "feed" }
      ],
      "referencia": "banco-visual/31", "porque": "estilo que a conta nunca rodou" }
---
```

Depois do frontmatter vem a seção `## Rotas`, legível, com o estilo, a ideia única, a ordem de leitura, o recurso de contraste e a
justificativa de cada elemento, por rota.

## O que decide se a rota passa

- `segmento`: um dos `segmentos` do perfil do negócio. Ele nomeia a pasta do render.
- `acoes`: só campos, nunca comando pronto. Quem monta o comando é o harness. O formato de cada ação e o do manifesto de scripts
  estão em `${CLAUDE_PLUGIN_ROOT}/skills/criativo-fluxo/references/contrato-de-acoes.md`. Use só o compositor, os textos e as
  opções que o manifesto do workspace declara.
- `compor.saida`: sempre `<marketing>/criativos/renders/<segmento>/<slug>.png`.
- `textoEsperado`: o texto aprovado da arte. Se a arte leva texto e este campo falta, a rota é recusada.
- `promptIa` e `gerar.prompt`: o mesmo texto. O rough sai de um e as imagens finais do outro.
- `gerar.saida`: um PNG de rascunho por rota, fora da pasta de renders. O ajuste barato vai só em `gerar.rough`. `tamanho` e
  `provedor` da ação são os da versão final.
- Rota sem foto gerada usa `arquetipo: "texto"` ou `"semGeracao": true`, e fica sem `gerar` e sem `{{BASE}}`.
- `estilo` é diferente em cada rota. O número de rotas cabe no perfil: até 2 no `economico`, até 3 nos outros.

## De onde sai o rough

Sem o PNG do rough no disco, `produzir` bloqueia a rota com foto gerada: a escolha da rota é visual. Esta skill não gera imagem.

- **Rota com `gerar`:** depois da ficha da ideia aprovada e do opt-in de custo, `hermes:criativo-fluxo` roda o estágio `rotas` com
  `rotasPath` apontando para este arquivo, no lugar de `briefPath`. O harness confere as rotas, gera um rough por rota e para no
  Portão 2. Rough que já está no disco não é pago de novo e volta com `roughAnterior: true`. Se o prompt mudou depois dele, dê
  outro nome a `gerar.saida`.
- **Rota sem `gerar`:** não há rough a pagar. A prévia é a ação `compor` com a saída trocada por um PNG de rascunho fora da pasta de
  renders.
