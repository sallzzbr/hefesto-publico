---
name: pnl-mensal
description: "Use para fechar DRE simplificada, resultado operacional, CAC e ROAS reais de um mês de e-commerce."
---

# pnl-mensal

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/pnl-mensal/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

1. Fixe mês e consulte ledger, custos de fornecedor, taxas, frete e gasto real de ads; fonte inacessível pede valor com origem declarada. Mês incompleto é parcial até dia D.
2. Monte sem omissões: receita bruta de pedidos pagos − descontos = receita líquida − COGS − taxas − frete absorvido = margem de contribuição − ads reais = resultado operacional − custos fixos = resultado após custos fixos. Se custos fixos estiverem vazios ou a confirmar, declare "antes de custos fixos" na primeira linha e não declare mês positivo sem essa ressalva; custos fixos não entram no CAC ou ROAS breakeven.
3. Derive pedidos, ticket (receita líquida ÷ pedidos), margem por linha, CAC real = ads de venda ÷ pedidos atribuíveis e ROAS real = receita líquida desses mesmos pedidos ÷ ads de venda. Número geral leva outro nome: custo de anúncio por pedido total e receita total por real de anúncio, e não os compare com o CAC máximo nem com o ROAS breakeven. Boost identificado pelo objetivo entra integralmente na cascata, fica fora de CAC real e ROAS real e ganha linha própria. Não divida por zero.
4. Confronte com CAC máximo do unit-economics recente, cite arquivo/mês, fontes e estimativas. Compare mês anterior quando disponível.
5. Reconcilie plataforma e ledger: mostre contagens, diferença e causas possíveis; nenhuma causa é confirmada sem conciliar por dia. O fator ledger ÷ plataforma sai daqui, pela definição do contrato, com os mesmos pedidos atribuíveis do CAC real; sem a origem do pedido no ledger, não há CAC real nem fator. As outras skills só o citam, e ele não corrige lucro nem CPA de outro período. Grave relatorios/pnl-AAAA-MM.md sob financeiro resolvido, na moeda do perfil, sem mutação financeira ou na plataforma.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
