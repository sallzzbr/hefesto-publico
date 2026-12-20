---
name: analise-diaria
description: "Use para ritual diário ou snapshot somente leitura de conta Meta Ads, desempenho de anúncios e réguas de decisão."
---

# analise-diaria

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/analise-diaria/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

No diário, siga o formato comum de `ritual.md` desde a primeira coleta. Confira a sequência da extração e informe `versao_fonte` em cada gravação. Uma correção posterior pode restaurar valores antigos. Atribuição, identificação financeira, métricas e parâmetros têm formato fixo. Em qualquer conflito preserve os arquivos e confira por `consultar`. Se a leitura for a única autorização, responda sem criar arquivos, inclusive temporários.

1. Confirme workspace, conta, moeda e fuso IANA pelo conector de leitura ou export identificado. Faça lookup de unit-economics vigente, backlog, doutrina e registry; sem economia, encaminhe unit-economics. Snapshot aceita o período pedido (default last_7d) e segue só a seção de snapshot do contrato, sem gravação diária. Para o ritual leia o [procedimento local](../../shared/skills/analise-diaria/references/ritual.md). Execute [diaria.py](../../shared/skills/analise-diaria/scripts/diaria.py) com Python 3.10+, ação e base de marketing resolvida. Use `recorte` no início, `consultar` e, em pendência, `retomar` com a chave original.
2. Diário: percorra campanha→conjunto→ad com effective_status. Só ACTIVE nos três níveis significa entregando. Verifique nominalmente anúncios reativados por lote contra decisões anteriores. Colete D (data explícita ou último dia completo da conta) e MTD do mês de D até D por ad. Sinalize atraso, lacunas, mudanças de estado e cobertura parcial. Confira paginação e totais independentes. Use `serie` sem somar recortes sobrepostos. Detalhe funil quando sinal exigir.
3. Use a [conferência da conta](../../shared/skills/unit-economics/CONTRATO.md) e execute [conferir_conta.py](../../shared/skills/unit-economics/scripts/conferir_conta.py) com os totais do período. Inclua o gasto de todos os anúncios, inclusive inativos que gastaram. Sem ficha, objetivo de venda confirmado ou edição com fonte, informe o motivo e suspenda o parecer individual. Mostre custo atribuído e confirmado em separado. Alerta de perda exige revisão e suspende propostas de aumento. Confira se a fonte financeira vigente mudou. Separe boost pelo optimization_goal/objetivo, nunca nome: gasto real em linha própria, fora de médias e vereditos de conversão. Estenda séries diárias; um dia seco não mata anúncio.
4. Mostre régua/fonte ao lado de cada número e use apenas MANTER / OBSERVAR / RÉGUA ATINGIDA — DECIDIR, a partir do veredito da regua-decisao por ad elegível (pausar, escalar ou reverter-degrau = RÉGUA ATINGIDA, com o lucro do período ao lado, de plataforma e com o fator ledger ÷ plataforma; manter = MANTER ou OBSERVAR conforme o gatilho). Critério de gasto acumulado do teste no backlog é checkpoint: batido, o ad passa pela régua e o relatório cita o critério ao lado do veredito dela, mesmo manter. Fadiga usa janelas iguais adjacentes; frequência MTD não é diária. Aplique ao pacing o limite de desvio contra a meta vigente definido no contrato.
5. Use somente `gravar` para análise datada e propostas no Histórico, com índice sincronizado. Preserve decisões humanas. Compare correções com a revisão vigente, cite origem e diferenças, informe `anterior` e confira por `consultar`. Não crie agenda, envie dados ou improvise escrita manual. Snapshot: conta+campanhas, top 5 por gasto, abaixo do piso de diagnóstico da regua-decisao (`piso_diagnostico` das réguas do workspace ou dos defaults, sem padrão), dados insuficientes; salve em snapshots e não atualize registry. Erro de campo/permissão/período interrompe sem trocar janela silenciosamente.
6. Nenhuma criação, edição, ativação, pausa ou verba na plataforma.

Rotule o CPA lido como "CPA de plataforma", cite o fator ledger ÷ plataforma e não o apresente como lucro.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
