---
destino: gemini
aplicaA: "Gemini 3.8 Flash na API e restrições da família Gemini 4"
cobertura: [api/gemini-3.8-flash]
consultadoEm: 2026-12-18
revisarAte: 2027-01-18
fontes: [G1, G2, G3]
---

# Destino Gemini

## Gemini 3.8 Flash na API [G3]

Explicite tarefa, contexto e formato. Para uma extração, mostre um exemplo com campo
ausente e indique como representá-lo. Se o produto aceitar saída estruturada, separe o
schema da instrução e confira os valores contra a entrada. Um formato válido pode
conter um dado inventado. Esta última conferência é uma precaução da Iris.

A documentação desaconselha personalizar `temperature`, `top_p` e `top_k` no Gemini
3.8 Flash e na família Gemini 4. Remova esses ajustes ao migrar. Valores podem ser
ignorados mesmo com sucesso HTTP e a Interactions API rejeita `top_k` [G3].
Confira a versão específica antes de extrapolar para outro modelo ou para o aplicativo.

## Histórico de 2026-11-01

O cookbook fornece exemplos genéricos [G1] e uma lista de modelos da época [G2].
Consulte a documentação atual para outra combinação de modelo e produto.
