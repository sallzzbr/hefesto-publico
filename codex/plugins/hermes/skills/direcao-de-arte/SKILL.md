---
name: direcao-de-arte
description: "Use entre brief e produção para decidir hierarquia, arquétipo, paleta e rotas ancoradas em referências reais."
---

# direcao-de-arte

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/direcao-de-arte/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

Consulte o dossiê do segmento antes de definir as rotas. Se faltar ou estiver vencido (`valido_ate` anterior a hoje), pare e use [pesquisar-antes-de-criar](../pesquisar-antes-de-criar/SKILL.md). Só prossiga sem dossiê se o humano disser "sem pesquisa". Registre a dispensa no brief. Com o dossiê, cite o achado que fundamenta cada ideia e justifique divergências de evidência forte.

1. Leia brief com produto/público/objetivo/UMA mensagem e ideia aprovada: observação humana, headline nos testes de copy e hierarquia. Ausência bloqueia também o caminho avulso. Ordem: ideia→hierarquia→composição. Brief com `variavel` no frontmatter é variação de um vencedor, não rota nova: vai direto para [criativo-fluxo](../criativo-fluxo/SKILL.md), com `variacao`.
2. Leia branding/identidade e as referências (PNG e texto), na quantidade do contrato, por estilo de anúncio primeiro, incluindo uma referência de fora da conta e usando a vencedora para comparação. Sinalize fallback textual, baseline ausente e conflito de trilho. Medição só vira regra com amostra/variância, variantes e contraexemplo, senão OBSERVAÇÃO.
3. Defina as rotas, na quantidade que o perfil de custo do criativo-fluxo permite ([artefato de rotas](../../shared/skills/direcao-de-arte/references/artefato-de-rotas.md)), com estilos distintos, ao menos um inédito na conta. Consulte o cardápio da marca e respeite a disponibilidade de material real. Cada uma declara ideia, o que entender primeiro/complemento/produto/ação, um recurso de contraste e justificativa de cada elemento. Teto: headline, complemento necessário, produto, oferta OU CTA, assinatura; limite de famílias tipográficas do contrato. Dominante carrega significado e produto não desaparece sob oferta. Para produzir, cada rota traz também `segmento` (um dos permitidos pelo perfil do negócio), `textoEsperado` (o texto aprovado da arte) e `acoes` (gerar, compor e validar, em campos e nunca como comando pronto).
4. Leia [composição e produção](../../shared/skills/direcao-de-arte/references/composicao-e-producao.md) antes de escrever a composição. Preserve banda central 1:1, margens da banda e recomposição de formatos; use produto oficial, sombra de contato, escala/luz coerentes e geometria da arte medida no produto. Fotografia IA sem texto: texto é overlay. Cores/efeitos exigem referência/justificativa.
5. Leia o [artefato de rotas](../../shared/skills/direcao-de-arte/references/artefato-de-rotas.md), com exemplo completo e o que decide se a rota passa. Grave registry/criativos/<slug>__rotas.md nesse formato, com o campo `estilo` por rota, prancheta e rota_aprovada:null. Rota sem `segmento` ou sem `acoes` é recusada pelo fluxo criativo.
6. Esta skill não gera imagens. Aprovação visual exige roughs reais e decisão humana, jamais escolha automática: com a ficha da ideia aprovada e o opt-in de custo, [criativo-fluxo](../criativo-fluxo/SKILL.md) roda o estágio `rotas` com `rotasPath` apontando para o artefato, gera os roughs que faltam e para no Portão 2. Rota só de overlay ganha prévia composta, de custo zero.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
