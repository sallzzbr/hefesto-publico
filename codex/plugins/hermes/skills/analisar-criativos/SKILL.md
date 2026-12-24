---
name: analisar-criativos
description: "Use para dissecar anúncios por hook, framework, formato e tom e comparar padrões vencedores e lacunas de teste."
---

# analisar-criativos

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/analisar-criativos/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

1. Aplique o período padrão do contrato; obtenha copy/estrutura e insights em leitura, join por ad_id. Gasto abaixo do piso de diagnóstico da regua-decisao (`piso_diagnostico` das réguas do workspace ou dos defaults, na moeda do perfil; sem valor resolvido, pergunte ao usuário, não há padrão) vai a dados insuficientes; boost por optimization_goal/objetivo sai dos tiers/médias e preserva gasto separado.
2. Aplique taxonomias fechadas do contrato: hook, AIDA/PAS/BAB/Direto/Desconhecido, formato e tom. Copy ausente fica indisponível; imagem não vista não recebe descrição inventada. Formato inferido por metadata/nome recebe Inferência limitada.
3. Calcule CTR, CPA (s/compra quando zero), ROAS/frequência; tiers de maiores ROAS e perdedores por CPA conforme contrato, com fallback CTR declarado. Compare padrões dominantes e diferencie fraqueza desde o primeiro dia de exaustão pela definição da fadiga-criativa: as três condições, nas duas janelas iguais dela, e não no período desta análise. Com uma ou duas, diga "observar". As guardas dela vêm antes: abaixo do piso de opinião de fadiga (`piso_opiniao_fadiga`) ou em aprendizado, não chame de exaustão: diga "dados insuficientes" ou "em aprendizado".
4. Cruze hook×framework×arquétipo e liste combinações concretamente sem teste suficiente. Erro de creative degrada para nome+insights com aviso no topo.
5. Grave inteligencia/analises-criativas/<data>.md e append narrativo por segmento, no tamanho do contrato, na narrativa de vencedoras com fonte/data. Não altere índices do registry nem entidades externas.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
