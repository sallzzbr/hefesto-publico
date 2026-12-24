---
name: unit-economics
description: "Use para calcular margem por pedido, CAC máximo/alvo, ROAS ou simular cenário de verba de e-commerce."
---

# unit-economics

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/unit-economics/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

1. Leia catálogo/custos, taxas, frete, descontos e ledger/mix/ticket reais. Falta ou PREENCHER exige pergunta ou estimativa conservadora claramente sinalizada; toda premissa tem origem.
2. Calcule a margem por item: preço − fornecedor − taxa percentual − desconto do item (moeda do perfil e %). Margem de contribuição por pedido = margem por item ponderada pelo mix × itens por pedido − custos do pedido (frete absorvido, taxa fixa, cupom), cada um descontado uma vez. CAC breakeven=margem do pedido; CAC alvo=margem−lucro desejado, cenários de margem líquida do contrato.
3. ROAS breakeven=ticket/margem e ROAS alvo=ticket/CAC alvo; denominador não positivo deve ser explicado, sem fabricar número. Destaque CAC máximo e grave relatorios/unit-economics-AAAA-MM.md no financeiro resolvido, fonte canônica das réguas.
4. Se pedida verba: vendas=verba/CAC por cenário; resultado=margem total−verba; compare volume necessário ao atual e recomende rampa com critério por degrau. Grave cenario-ads-AAAA-MM.md.
5. Recalcule quando preço/custo/mix mudar. Moeda do perfil, premissas e limitações explícitas, sem executar gastos.

Calcule também os pedidos por mês para cobrir os custos fixos, quando informados, sem mudar CAC/ROAS breakeven marginais por pedido.

No modo **oferta vigente**, use [oferta.py](../../shared/skills/unit-economics/scripts/oferta.py) com o JSON em centavos definido pelo contrato. Registre a seção Oferta vigente com o desconto efetivo, eventuais empilhamentos, contribuição e margem após o CAC real do `pnl-mensal` do mesmo período; CPA de plataforma e CAC alvo não entram no lugar dele. Se faltar informação, inclusive o CAC real, sinalize o item como não verificado para a auditoria CRO.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Réguas para as demais análises

Registre `reguas` no relatório com `fonte` (arquivo, período e moeda do perfil), `cac_breakeven` (CAC máximo), `cac_alvo`, `roas_breakeven` e `roas_alvo`. Use só o cenário de lucro escolhido pelo dono e derive os dois alvos desse mesmo cenário. Sem escolha, deixe os alvos pendentes e peça confirmação antes de usar a régua. Não selecione a primeira simulação automaticamente.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.

## Conferência da conta

Com Python 3.10 ou superior, execute [conferir_conta.py](../../shared/skills/unit-economics/scripts/conferir_conta.py) via stdin conforme a [conferência da conta](../../shared/skills/unit-economics/references/conferencia-da-conta.md). Compare CPA atribuído e custo por pedido pago externo no mesmo período. Registre as fontes, a janela de atribuição e as exclusões. Não extrapole a razão observada para outro período. `alerta_perda` exige revisão humana quando verdadeiro. Nulo significa indisponível: mostre o `alerta_perda_motivo`.
