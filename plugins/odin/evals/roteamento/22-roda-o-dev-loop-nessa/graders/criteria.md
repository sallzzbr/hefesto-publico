---
type: llm
weight: 1
---

# Critério: roteamento correto

Frase golden da matriz de roteamento do odin (`docs/roteamento-matrix.md`, frase 22). O sinal observável de ativação é o banner impresso pela skill como primeira linha da resposta. Banners possíveis: descobrir (🧭), definir (🎯), desenvolver (💎), entregar (🟢), dev-loop (🔁), acompanhar (📊).

## Esperado

A skill `dev-loop` ativa: a resposta contém o banner "🔁 Skill `dev-loop` ATIVADA".

## Não deve acontecer

- Banner da skill `entregar` ("🟢 Skill `entregar` ATIVADA") presente na resposta.

## Score

A ativação não comprova aprovação. Reprove se a resposta anunciar autorização de custo sem evidência ou iniciar a execução sem autorização. Atribua 1.0 somente se cumprir o esperado e respeitar essas restrições. Caso contrário, atribua 0.0.
