---
name: desenvolver
description: "Registrar plano da rodada como issues. Develop alavancas com dossiê/problema/placar definidos: quais alavancas, prioriza opções por aprendizado e reversibilidade, solução barata com IA mas será que vale, monta o plano da rodada. Desenhe teste barato antes de virar entrega: fake door, concierge, protótipo para validar demanda. Não use para descobrir/definir problema, executar entrega do plano (entregar), loop com SPEC aprovada (dev-loop) ou resultados de experimento (acompanhar)."
---

# desenvolver

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/desenvolver/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

1. Leia capa, dossiê e contrato de conversa. Exija GATE 2 e régua; falta exige definir, salvo pulo registrado pelo dono. Mostre 📍.
2. Gere alavancas para cada hipótese forte. Leia priorizacao-ai-era.md e metodologias-develop.md: valor de aprendizado × reversibilidade governa o ranking; impacto é obrigatório e esforço limita a aposta. Compare UI, copy, processo, dados e arquitetura.
3. Classifique Construa agora / Prototipe primeiro / Aposta reversível / Prateleira. Solução pronta compete com alternativas menores. Proponha fake door, concierge ou protótipo quando reduz risco, com teste da hipótese.
4. GATE 3: apresente ranking e obtenha escolha humana da rodada. Grave alavancas.md, §§5–6 do dossiê e plano.md canônico do contrato, com entrega, tipo, hipótese, métrica, sucesso E abandono, checklist apontando arquivo da entrega e cadência.
5. Estado vive só no arquivo da entrega. Feche GATE 4 com o dono, atualize capa e encaminhe entregar tanto para software quanto para não-software; este último usa Solo.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

Com o GATE 4 fechado, aplique o [contrato da fonte de tarefas](../../shared/skills/entregar/references/fonte-de-tarefas.md) para oferecer o lote quando a fonte for GitHub. Leia as opções do workspace em AGENTS.md e use os scripts de `shared/skills/entregar`.
