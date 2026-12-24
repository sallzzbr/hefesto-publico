---
name: auditoria-cro
description: "Use para auditar conversão de site de e-commerce próprio ou concorrente, desktop e mobile, com evidência visual."
---

# auditoria-cro

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/auditoria-cro/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

1. Confirme alvo e modo (proprio ou concorrente). No modo proprio, leia as capacidades do painel e as decisões vigentes do workspace e a auditoria anterior do mesmo alvo. Colete screenshots no celular primeiro, na largura do contrato, depois desktop, de home, categoria, PDP e carrinho com ferramentas disponíveis; abra imagens. Leia copy literal e meça performance mobile via ferramenta real (PSI/lighthouse quando disponível). Sem captura/medição, declare lacuna.
2. Aplique o checklist operacional de loja do contrato, incluindo margem por pedido com a oferta em vigor (seção Oferta vigente do unit-economics, já descontado o CAC real do período, o do `pnl-mensal`; CPA de plataforma não entra no lugar dele, e sem ele o item fica não verificado. Use a faixa heurística do contrato só no modo proprio), progressivo, Pix e cupom sem empilhar, ordem das opções de frete pela data (mais barato na Black, mais rápido no Natal), prazo de entrega por região testado no carrinho e, em site próprio, favicon, página Sobre e ícones de confiança; e todos os itens fixos: above the fold em 3s, oferta, âncora de frete, prova social real, fricção contada, voz/benefício, mobile, PSI mobile e cliques até o produto nos limites do contrato e PDP completa.
3. Cada status exige screenshot ou trecho citado. No modo proprio, faça lookup de economia/funil para impacto. Priorize P1/P2/P3 por impacto×esforço, sem atribuir perda medida onde só há hipótese.
4. Separe CONFIGURÁVEL de TRAVADO na plataforma; achado já decidido ou travado vira nota de uma linha, não tarefa. Marque cada achado como novo, aberto há N rodadas ou resolvido. Concorrente vira hipótese para testar, sem copiar arte/copy.
5. Grave inteligencia/site-auditorias/<data>-<alvo>.md com evidência/correção/esforço e limitações. Respeite política local de screenshots fora do git; não altere o site.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
