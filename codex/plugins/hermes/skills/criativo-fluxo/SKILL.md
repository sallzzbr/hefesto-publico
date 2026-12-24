---
name: criativo-fluxo
description: "Use para produzir criativo de anúncio de ponta a ponta, com aprovação de ideia, escolha visual de rota e validação."
---

# criativo-fluxo

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio](../../shared/skills/criativo-fluxo/CONTRATO.md), que traz os portões e as proibições, e, antes de cada fase, a reference que ele indica em **Leitura por fase** (`shared/skills/criativo-fluxo/references/`), com os gates e formatos aplicáveis; abra as demais referências de domínio sob demanda. Após uma compactação, releia esta skill, o contrato e as references da fase atual antes de agir. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

Consulte o dossiê do segmento antes do Portão 1. Se faltar ou estiver vencido (`valido_ate` anterior a hoje), pare e use [pesquisar-antes-de-criar](../pesquisar-antes-de-criar/SKILL.md). Só prossiga sem dossiê se o humano disser "sem pesquisa". Registre a dispensa no brief. Com o dossiê, cite o achado que fundamenta cada ideia e justifique divergências de evidência forte.

1. Resolva bases de marketing/branding/contexto/scripts e venv. Rode shared/scripts/verificar_workspace.py em leitura com todos os paths reais; JSON inválido, missing ou exit≠0 bloqueia antes de gasto. Leia contrato do workspace mínimo: scripts/credenciais/geração vêm do workspace, não do plugin.
2. Portão 1 é texto puro antes de QUALQUER imagem: objetivo, estágio, observação humana, headline nos testes de copy, produto, hierarquia, esboço textual e justificativa de elementos. Leia portao-de-ideia.md. Só OK humano permite aprovada_em na ficha __ideia.md; consolide todos os campos da ficha no brief que o controlador lerá.
3. Recomende perfil econômico/balanceado/máximo e, pelo [plano de custo](../../shared/skills/criativo-fluxo/references/plano-de-custo.md), diga as rotas e os candidatos de cada um, estime agentes e chamadas de imagem, confirme orçamento/opt-in existentes. Texto nunca usa API de imagem. Rough/produção: uma tentativa por comando, sem repetição automática após falha ou resposta incerta; preserve parciais e reconcilie antes de nova decisão humana e orçamento. Leia [execução nativa](references/execucao.md) e inicie estágio rotas por bridge com dirs completos. Rotas já escritas pela direcao-de-arte entram por `rotasPath` no lugar de `briefPath`; brief com `variavel` no frontmatter é variação controlada e leva o arg `variacao`.
4. Resultado aguardando-rota exige apresentar lado a lado os roughs e as prévias de overlay, com o estilo do anúncio e a ligação com a ideia. Portão 2: humano escolhe VENDO; só então grave rota_aprovada e aprovada_em e inicie novo run produzir. Ficha não aprova visual; rough não aprova ideia.
5. Seleção é do validador, nunca produtor; overlay IA mantém {{BASE}} para substituição pelo controlador. Preflight e crítica A–Q a cada iteração, cada critério pelo slug próprio, confirmação de achados (refutação sem porque não descarta: o achado segue bloqueante), teto de iterações/rodadas do plano de custo. Headline travada: só verdade comercial na headline bloqueia, e a severidade declarada não a rebaixa; confirmada, o run termina bloqueado sem correção (destravar ou trocar a headline e reinvocar). headline_tem_ideia na headline, em qualquer severidade e confiança, passa antes pela confirmação de promessa (solicitação promessa:i<N>, com contexto e catálogo resolvidos): promessa de produto, variação, serviço ou condição que o negócio não oferece termina bloqueado, com o detalhe dizendo headline_tem_ideia reclassificado como verdade comercial; promessaFalsa false com porque segue o tratamento abaixo; com justificativa inválida, erro de resposta sem afirmar promessa falsa nem liberar entrega. Redação da headline (custo copy, ou voz_da_marca, mensagem_completa, headline_tem_ideia, tres_segundos, coerencia_imagem_copy) vira sinalização visível; defeito de render com alvo headline (custo overlay ou ia) segue o fluxo normal. Overlay recompõe sem geração; correção inócua escala. Falha operacional/revisor ausente não vira verde.
6. Apresente pacote, render, a frase dos 3 segundos, os critérios pulados, grid, rationale/copy, findings e sinalizações. Registry aprovado somente após OK humano final. Aprendizado só vira regra com casos/variância, variantes e contraexemplo, senão OBSERVAÇÃO. Reports são persistidos inclusive em escalados com histórico. Subida é playbook do workspace e autorização própria; nunca publicar Meta/commitar automaticamente.

## Dependências e saída

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações da sessão; dúvida necessária é uma pergunta curta após consultar as fontes existentes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

## Justificativa dos vereditos

O campo `porque` exige o tamanho mínimo do [contrato da crítica](../../shared/skills/validar-criativo/references/contrato-da-critica.md), desconsiderando espaços e caracteres invisíveis, e pelo menos uma letra ou número (Unicode). Explique o problema apontado e por que a evidência sustenta a confirmação ou a refutação. A checagem de tamanho não garante a qualidade do argumento. Refutação inválida não descarta nem rebaixa o achado; a regra vale também para `promessaFalsa: false`. O schema recusa texto bruto menor que esse mínimo; o controlador confere a contagem sem espaços/invisíveis e a presença de letra ou número antes de aceitar uma refutação.

## Formato dos achados

Cada item de `findings` aceita somente `criterio`, `resumo`, `evidencia`, `cenario`, `severidade`, `confianca` e `custoCorrecao` (obrigatórios), mais `acaoSugerida` e `alvo` (opcionais). O schema recusa qualquer campo extra. Metadados como `criterioOriginal`, `reclassificacao` e `porquePromessa` pertencem ao controlador e não podem ser enviados pelo crítico. No bridge Codex, resposta recusada não altera o estado; corrija a resposta da solicitação pendente, sem repetir efeitos já executados.

Toda crítica traz também `comunica3s` (a frase do teste de 3 segundos) e `criteriosPulados` (`{criterio, motivo}` do que não se aplica à peça). Sem os dois, crítica sem achado termina em erro, nunca em verde. A severidade é decidida em código: todos os critérios bloqueiam, menos `fidelidade_referencia` sem baseline e a redação da headline travada. Sem mockup, `fidelidade_mockup` só acusa produto que não é o do brief ou do catálogo, e também bloqueia. Detalhes em [execução nativa](references/execucao.md).

## Resposta inválida no confirmador de promessa

`promessaFalsa: false` com justificativa inválida encerra como `erro`, natureza `resposta_invalida`, identificando a solicitação `promessa:i<N>`. Não reclassifique o achado como verdade comercial, não gere correção ou pacote e não libere a entrega. Corrija a justificativa antes de retomar. O mínimo continua o mesmo, sem espaços/invisíveis e com pelo menos uma letra ou número, com explicação da evidência. Uma promessa falsa confirmada continua bloqueando.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.

Para um projeto novo, consulte [Comece aqui](../../shared/README.md) e confirme a criação do workspace. Sem motor de imagem, proponha `arquetipo: texto`, `semGeracao: true` e apenas `compor_texto` com `textos.titulo` e `validar`. Use o título em `textoEsperado` e o caminho do PNG seguido de `.json` em `logRender`. Preserve o portão de ideia e a aprovação da rota. Se foto for essencial, registre o bloqueio. Sem Pillow, indique o preparo manual do venv no guia de início e entregue o brief, sem simular render.
