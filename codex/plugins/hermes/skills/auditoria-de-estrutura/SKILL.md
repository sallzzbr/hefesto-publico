---
name: auditoria-de-estrutura
description: "Use para avaliar estrutura de conta de anúncios, campanhas, públicos, posicionamentos e diversidade criativa."
---

# auditoria-de-estrutura

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/auditoria-de-estrutura/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

1. Leia doutrina do workspace e colete árvore campanha→conjunto→ad via leitura disponível. Ignore ARCHIVED, trate PAUSED como inativo e destaque verba esquecida.
2. Aplique todas as dimensões fixas do contrato com ✅/⚠️/🛑 e id/nome/número: objetivo, campanhas e conjuntos versus verba, bid strategy, sobreposição, posicionamentos, otimização, atribuição, faixa contratual de anúncios por conjunto e diversidade. O volume de eventos do aprendizado vale por conjunto. 🛑 só quando a verba média por conjunto não paga nem o piso de diagnóstico na janela mínima e com menos conjuntos pagaria esse piso: recomende juntar conjuntos até cada um passar dele. ⚠️ nos demais casos em que não paga o volume do aprendizado: conta pequena, com a explicação da regua-decisao, se a verba somada não o paga nem num conjunto só; se com menos conjuntos pagaria o volume, recomende avaliar a junção. Ao recomendar junção, mostre o custo de reiniciar o aprendizado.
3. Exija o mínimo de anúncios por conjunto novo definido no contrato. Antes de recomendar conjunto, compare anúncio em conjunto existente compatível e custo de reiniciar learning. CPA alto isolado é performance, não achado estrutural.
4. Entregue os problemas de maior impacto, na quantidade do contrato, com correção e custo, mais scorecard completo em inteligencia/auditorias-estrutura/<data>.md sob marketing resolvido. Somente leitura na plataforma.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
