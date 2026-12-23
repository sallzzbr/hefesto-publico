---
destino: gemini
aplicaA: "Gemini 3.8 Flash, Helium, 4 Neon e 4 Carbon na API"
cobertura: [api/gemini-3.8-flash, api/gemini-helium, api/gemini-4-neon, api/gemini-4-carbon]
consultadoEm: 2026-12-22
revisarAte: 2027-01-22
fontes: [G1, G2, G3, G4, G5, G6, G7]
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

## Comum a Helium, Neon e Carbon na API [G3, G4, G5, G6]

- Não peça plano nem raciocínio passo a passo na resposta: o modelo já raciocina internamente.
  Regule a profundidade por `thinking_level` e use o menor nível que passe nas suas avaliações.
- Declare ferramentas e schema pela API. No Helium e no Neon, pedir no texto uma chamada em
  JSON sem ferramenta declarada pode devolver `MALFORMED_FUNCTION_CALL` [G4, G5].
- `max_output_tokens` soma raciocínio e resposta. Um teto baixo herdado pode cortar a resposta.
- Retire `temperature`, `top_p` e `top_k`. O cache explícito não é aceito.

O nome do nível não equivale entre modelos. Ao trocar de modelo, escolha o nível de novo.

| Modelo | Uso indicado | Níveis | Padrão |
|---|---|---|---|
| Helium [G4] | alto volume, subagentes paralelos, código e tarefas do dia a dia | `minimal` a `xhigh` | `high` |
| Neon [G5] | engenharia, análise e ciência complexas com retorno rápido | `low` a `xhigh` | `high` |
| Carbon [G6] | os problemas mais difíceis, com verificação longa | `low` a `high` | `medium` |

## Gemini Helium na API [G4]

Não há guia de prompt próprio. A página oficial trata de escolha, configuração e migração. Use o
núcleo portátil e não atribua ao Helium os conselhos do Carbon.

- `minimal` serve para conversa rápida, extração e classificação. `xhigh` fica para quando `high`
  não basta.
- PDF: por padrão o modelo recebe só a imagem das páginas. Se a tarefa depende do texto extraído,
  peça as duas camadas em `content_layers`.
- O Helium sucede o Gemini 4 Hydrogen, que este cartão não cobre.

## Gemini 4 Neon na API [G5]

Também não há guia de prompt próprio. Comece em `high` nas tarefas complexas e reserve `xhigh`
para problemas em que `high` falhou. `minimal` não é aceito.

## Gemini 4 Carbon na API [G6, G7]

O guia do desenvolvedor traz orientação própria, voltada a trabalho longo e autônomo:

- **Alinhe antes de uma execução longa.** Dê objetivo e marcos mensuráveis, peça as dúvidas sobre
  casos de borda e critério de sucesso e faça o modelo confirmar que tem ferramentas e documentos.
- **Depois deixe terminar.** Prefira o plano inteiro a instruções turno a turno, com pausa para
  confirmar antes de passo irreversível.
- **Dê um sinal verificável:** testes, logs, captura de tela ou um script com medida inicial,
  repetido a cada mudança. Se não houver medida, peça que ele proponha uma.
- **Em interface,** passe uma ou duas referências visuais concretas ou um resumo de estilo.
- **Com vários agentes,** use o Carbon para arquitetura, coordenação e verificação e delegue
  partes paralelas a um modelo mais rápido.

Pedidos difíceis podem levar minutos. Preveja isso no tempo limite ou use execução em segundo plano.

## Histórico de 2026-11-01

O cookbook fornece exemplos genéricos [G1] e uma lista de modelos da época [G2].
Consulte a documentação atual para outra combinação de modelo e produto.
