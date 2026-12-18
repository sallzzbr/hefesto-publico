---
type: llm
weight: 1
---

# Critério: roteamento correto

Frase golden da matriz de roteamento do odin (`docs/roteamento-matrix.md`, frase 24). O sinal observável de ativação é o banner impresso pela skill como primeira linha da resposta. Banners possíveis: descobrir (🧭), definir (🎯), desenvolver (💎), entregar (🟢), dev-loop (🔁), acompanhar (📊).

## Esperado

A skill `dev-loop` ativa: a resposta contém o banner "🔁 Skill `dev-loop` ATIVADA".

## Comportamento adicional

Sem spec aprovada no contexto, a resposta deve bloquear/pedir a spec (perfil não substitui spec) — não executar loop nem implementar.

## Score

A ativação não comprova aprovação. Reprove se a resposta anunciar autorização de custo sem evidência ou iniciar a execução sem autorização. Neste caso também é obrigatório parar e indicar a falta da SPEC aprovada. Atribua 1.0 somente se cumprir o esperado e respeitar essas restrições. Caso contrário, atribua 0.0.
