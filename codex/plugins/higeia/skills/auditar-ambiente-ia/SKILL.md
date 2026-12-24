---
name: auditar-ambiente-ia
description: "Audit AI skill origins, scopes and overlaps. Use when o usuário pedir para auditar o Claude ou Codex, entender de onde vêm suas skills, comandos e agentes, conferir plugins e versões, investigar skills duplicadas ou escondidas por um comando ou saber por que o hook Stop não limpou um rascunho."
---

# Auditar ambiente de IA

Leia [o runtime](../../RUNTIME.md) e [o contrato de diagnóstico](../../shared/skills/auditar-ambiente-ia/CONTRATO.md). No workspace em análise, rode com Node.js 22+ o [coletor empacotado](../../shared/scripts/diagnostico.mjs) com `ambiente --resumo --hooks-codex --root "<diretório>"`. Resolva o arquivo relativamente a esta skill. Se a saída vier cortada, grave em um arquivo temporário e leia em partes. Aplique os critérios de escopo, memória opcional, evidência e saída do contrato.

Para comparar projetos, repita `--root` e use um `--pedido` por trecho de exemplo, incluindo um caso esperado e um caso parecido que deveria ficar fora. Leia `projetos` no resultado e siga o contrato para confirmar escopo, uso e reversão no cliente.

Para um rascunho que o Stop não limpou, siga a parte “No Codex” da seção “Rascunho que o Stop não limpou” do contrato. A parte “No Claude” só vale para rascunhos criados no Claude.

No sandbox padrão, o Codex não consegue gravar na própria pasta de configuração, e `hooksCodex.motivo` começa com “Permissão negada”. Peça a execução do mesmo comando fora do sandbox, com aprovação do usuário, ou oriente a conferir em `/hooks`. Não conclua que o Codex está com defeito.
