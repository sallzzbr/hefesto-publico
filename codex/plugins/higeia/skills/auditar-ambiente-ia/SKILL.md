---
name: auditar-ambiente-ia
description: "Audit AI skill origins, scopes and overlaps. Use when o usuário pedir para auditar o Claude ou Codex, entender de onde vêm suas skills, conferir plugins e versões, investigar skills duplicadas ou saber por que o hook Stop não limpou um rascunho."
---

# Auditar ambiente de IA

Leia [o runtime](../../RUNTIME.md) e [o contrato de diagnóstico](../../shared/skills/auditar-ambiente-ia/CONTRATO.md). No workspace em análise, rode com Node.js 22+ o [coletor empacotado](../../shared/scripts/diagnostico.mjs) com `ambiente --hooks-codex --root "<diretório>"`. Resolva o arquivo relativamente a esta skill. Aplique os critérios de escopo, memória opcional, evidência e saída do contrato.

Para comparar projetos, repita `--root` e use um `--pedido` por trecho de exemplo, incluindo um caso esperado e um caso parecido que deveria ficar fora. Leia `projetos` no resultado e siga o contrato para confirmar escopo, uso e reversão no cliente.
