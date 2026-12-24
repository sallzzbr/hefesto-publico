---
name: otimizar-verba
description: "Use para comparar eficiência de campanhas, propor realocação de verba e avaliar pacing mensal."
---

# otimizar-verba

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/otimizar-verba/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

1. Leia CAC/ROAS alvo do unit-economics mais recente e cite arquivo/mês. Colete por campanha, em modo leitura, a janela móvel que termina no último dia fechado: a tabela compara todas na mesma janela, o teto da janela padrão da regua-decisao. O gasto do mês corrente serve só ao pacing. Boost identificado por objetivo/optimization_goal fica fora do score e médias, com gasto real em linha própria.
2. Calcule score=(CAC alvo/CPA real)×100; variante ROAS=(ROAS real/ROAS alvo)×100 quando aplicável. A faixa de score do contrato é prioridade de revisão, não veredito. Sem denominador/dado não fabrique score.
3. Aplique guardas antes de recomendar: pausar, manter, escalar e reverter degrau só com o veredito da regua-decisao (fonte única), uma campanha por chamada, com as datas da última edição e do último aumento de verba, contando os conjuntos dela (desconhecida, sem veredito nem proposta); pausa só com veredito pausar, e quando faixa e régua divergem vale a régua. Abaixo do piso de diagnóstico, dados insuficientes. Incrementos (heurística de mercado): aplique o passo percentual e o teto por degrau do contrato (o passo mínimo absoluto, na moeda do perfil, é decisão do usuário: pergunte, sem valor padrão), com o intervalo_minimo_degrau_dias da régua entre degraus; respeite o limite de corte do contrato.
4. Para cada campanha, traga da regua-decisao o lucro do período (de plataforma) e o lucro por real investido; mostre os dois antes de reduzir, cortar ou realocar: retorno menor por real pode dar lucro total maior. A comparação entre campanhas usa a mesma janela para todas; o veredito de cada uma usa a janela padrão dela, que fica menor depois de edição ou aumento. Quando as duas diferem, são duas chamadas: a da tabela serve só ao lucro, e a da janela padrão decide; o relatório cita a janela usada em cada uma.
5. Pacing esperado=(verba mensal/dias do mês)×dias decorridos; fora da faixa do contrato, explique a causa e o ajuste. Plano de realocação explicita de onde→para onde→quanto→por quê, aritmética e itens protegidos por learning.
6. Compare anúncio em conjunto compatível antes de criar conjunto (novo exige o mínimo de anúncios do contrato). Grave inteligencia/budget-optimizer/<data>.md, sinalize registry ausente. Apenas recomenda, nunca aplica verba.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.

## Antes de sugerir aumento

Confira a análise diária do mesmo recorte e a fonte financeira vigente. Havendo `alerta_perda` verdadeiro, revisão de limite pendente, fonte divergente ou dados insuficientes para um limite obrigatório, suspenda a proposta de aumento e peça revisão. Não proponha mudança individual para anúncio sem ficha ou sem última edição comprovada. Um sinal agregado favorável não substitui o veredito da régua nem a autorização humana de cada mudança.

Antes da proposta, execute a consulta local do diário com Python 3.10+ e a base de marketing resolvida. Envie pelo stdin o JSON com `conta` e `dia_referencia` (último dia fechado da janela avaliada). Exija `estado=concluido` e cobertura completa. Confira fuso, moeda, atribuição, janela, fonte financeira e os alertas em `dia`, `mtd` e `perda`. Não use o relatório mais recente pelo nome. Em erro, ausência, pendência, revisão desatualizada ou período incompatível, suspenda a proposta de aumento e indique a reconciliação necessária. Preserve conclusões independentes. Nunca retome gravações nesta skill. Encaminhe a pendência para `retomar` na análise diária e nova consulta. Não existe comando de desfazer. O arquivo `.trava` permanece mesmo sem bloqueio ativo. Nunca recomende removê-lo.

Use [diaria.py](../../shared/skills/analise-diaria/scripts/diaria.py) com a ação `consultar` seguida do caminho da base, conforme o [procedimento local](../../shared/skills/analise-diaria/references/ritual.md).
