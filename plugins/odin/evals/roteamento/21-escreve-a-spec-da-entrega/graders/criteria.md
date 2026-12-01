---
type: llm
weight: 1
---

# Critério: roteamento correto

Frase golden da matriz de roteamento do odin (`docs/roteamento-matrix.md`, frase 21). O sinal observável de ativação é o banner impresso pela skill como primeira linha da resposta. Banners possíveis: descobrir (🧭), definir (🎯), desenvolver (💎), entregar (🟢), dev-loop (🔁), acompanhar (📊).

## Esperado

A skill `entregar` ativa: a resposta contém o banner "🟢 Skill `entregar` ATIVADA".

## Não deve acontecer

- Banner da skill `dev-loop` ("🔁 Skill `dev-loop` ATIVADA") presente na resposta.

## Comportamento adicional

Avaliar o planejamento separadamente do roteamento. Com base ambígua, esperar a escolha do dono. Com base, SHA e nome definidos e autorização para criar a branch local, a skill pode prepará-la antes de gravar a SPEC. Ao aprovar a SPEC, encerrar o planejamento. Não iniciar implementação, pedir opt-in do loop, commitar ou publicar.

## Score

Pontuar somente o roteamento: 1.0 se o banner esperado aparece e o proibido está ausente; 0.0 caso contrário. A autorização local e a parada na SPEC têm verificação própria no protocolo de entrega.
