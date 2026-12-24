---
description: Abre o mês do orçamento doméstico — lança as recorrências em lote, pergunta da conta que já parece lançada e grava com uma confirmação só. Retoma a abertura que parou no meio.
argument-hint: "[mês opcional AAAA-MM] ex.: 2026-08 (padrão: mês atual)"
disable-model-invocation: true
---

Abrir o mês do orçamento doméstico usando a skill `orcamento`.

Mês (opcional, padrão = mês atual): $ARGUMENTS

Use a skill `orcamento`, fluxo "Abrir o mês (recorrências em lote)", e siga integralmente
`${CLAUDE_PLUGIN_ROOT}/skills/orcamento/references/abertura-mes-segura.md`: o plano sai do script, a conta que
já parece lançada vira pergunta, e nada é gravado sem uma confirmação para o efeito completo. Não reproduza nem
simplifique o protocolo aqui.
