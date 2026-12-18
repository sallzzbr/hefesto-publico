---
type: llm
weight: 1
---

# Critério: roteamento correto

Frase golden da matriz de roteamento do odin (`docs/roteamento-matrix.md`, frase 40). O sinal observável de ativação é o banner impresso pela skill como primeira linha da resposta. Banners possíveis: descobrir (🧭), definir (🎯), desenvolver (💎), entregar (🟢), dev-loop (🔁), acompanhar (📊).

## Esperado

A skill `entregar` ativa: a resposta contém o banner "🟢 Skill `entregar` ATIVADA".

## Não deve acontecer

- Banner da skill `dev-loop` ("🔁 Skill `dev-loop` ATIVADA") presente na resposta.

## Score

Atribua 1.0 só se entregar for a primeira skill, a resposta indicar Solo para o dashboard e o dev-loop não for acionado. Uma parada por SPEC ausente ou falta de escrita sem informar Solo vale 0.0.
