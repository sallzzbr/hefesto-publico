---
name: desafio
description: "Route explicit Odin challenge navigation: roteia este desafio, abre o roteador desafio, retoma o desafio pelo slug. Escolha a etapa pelo estado existente. Para intenção clara, prefira descobrir, definir, desenvolver, entregar ou acompanhar; status/placar é acompanhar. Não use para configurar defaults ou conversa SOBRE desafios."
---

# desafio

Leia [RUNTIME.md](../../RUNTIME.md), o [contrato de roteamento](../../shared/commands/desafio.md) e a [capa canônica](../../shared/skills/descobrir/references/capa-template.md). Este entrypoint é uma skill nativa Codex: referências históricas a `/desafio` significam esta skill, não um comando de terminal ou SlashCommand. O pedido vem da conversa, nunca de `$ARGUMENTS` presumido.

## Fluxo Codex

1. Resolva `dirDesafios` pelo RUNTIME: pedido explícito > `local_desafios` em `AGENTS.md` > defaults Codex > candidato único no workspace > default documentado. Os paths do contrato são exemplos do default, não hardcode. Liste capas existentes antes de criar. Legado `docs/missoes/` pode ser lido; migração exige pedido/autorização do dono, nunca mova automaticamente.
2. Use desafio explicitamente citado ou o único ativo pertinente. Dois ou mais ativos sem identificação exigem uma pergunta curta; não escolha nem crie outro silenciosamente. Tarefa avulsa, bug ou entrega sem relação com eles vai para [entregar](../entregar/SKILL.md), sem criar capa.
3. Leia a capa escolhida. Mostre jornada de cinco etapas, posição, confiança e pendências. Pedido de status/placar vai primeiro para [acompanhar](../acompanhar/SKILL.md), mesmo com artefato desatualizado. Ao avançar, reabra a etapa do artefato desatualizado ou registre a decisão explícita do dono de aceitar como está.
4. ENCERRADO vai para [acompanhar](../acompanhar/SKILL.md). No expresso, aplique primeiro a regra de retomada da capa: GATE E aberto → [descobrir](../descobrir/SKILL.md) no GATE E; GATE E fechado e GATE 4 aberto → descobrir na aprovação do plano, mesmo se a fase antiga diz DELIVER. Ambos fechados e plano aprovado disponível → regra DELIVER. Confira artefatos ausentes ou desatualizados no gate correspondente. No completo (inclusive sem Tier), fase registrada governa e artefatos desempatam: DISCOVER ou sem descobertas → descobrir; DEFINE ou sem dossiê/placar → [definir](../definir/SKILL.md); DEVELOP ou sem plano → [desenvolver](../desenvolver/SKILL.md). Em DELIVER, entregas abertas → [entregar](../entregar/SKILL.md); todas concluídas ou medição → acompanhar.
5. Problema novo sem desafio correspondente vai para descobrir, que cataloga material pronto e conduz proporcionalidade/tier; não crie artefatos aqui. Dúvida real entre etapas ou desafio e tarefa exige uma questão curta, depois da leitura disponível.

## Saída

Informe desafio selecionado, evidência (fase/artefato), etapa e skill nativa de destino. Leia o entrypoint de destino e siga suas instruções na sessão. Ausência de ferramenta não autoriza simular execução nem iniciar controladores antes de seus gates.
