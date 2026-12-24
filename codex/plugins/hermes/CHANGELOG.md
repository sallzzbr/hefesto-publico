# Changelog

## 3.0.1 (2026-12-24)

- Revisor, confirmador, pesquisador e papel com modelo ou esforço pedido são abertos sem a conversa herdada (`fork_turns: "none"`), com brief completo. Com ela, o revisor lia o resultado de quem escreveu e a ferramenta recusava trocar modelo ou esforço (issue 303).
- Subagente que cai por rede, limite de uso ou interrupção não encerra mais o run por regra. O mesmo pedido pode ser reenviado quando o papel só lê ou quando dá para provar que nada foi gravado, e as respostas já aceitas continuam valendo. Na dúvida, ou se algo foi gravado, continua `erro`. Geração paga ou mudança em serviço externo que ficou sem resposta é sempre dúvida.
- O protocolo do bridge e a recuperação manual saíram do `RUNTIME.md` para o `CONTROLADORES.md`. O `RUNTIME.md` manda lê-lo antes de usar o bridge. A mensagem de trava presa também leva a ele e manda guardar o arquivo com outro nome, em vez de apagar.
- A pasta do run passa a ser pedida fora do Git, porque guarda argumentos e respostas.
- `criativo-fluxo`, `validar-criativo` e `pesquisar-antes-de-criar` abrem revisor e pesquisador sem a conversa herdada. A referência de execução do `criativo-fluxo` segue a regra da queda acima. Antes ela mandava enviar `erro` em qualquer falha e deixava repetir um efeito depois de só conferir o arquivo. Vale também para o confirmador de promessa.
- O texto nativo não copia mais número de regra (janelas, quantidades, tetos, mínimo de caracteres), nem por extenso: manda ler o contrato. O critério E aparece como fidelidade do produto ao mockup. Antes era descrito como "arte aplicada" e ficava fora da crítica.
- `criativo-fluxo`: imagem paga com o nome antigo, `<slug>__cand<k>_iter<N>.png`, agora para o fluxo antes de gastar. Só o nome novo, com a rota, era procurado, e produzir de novo um criativo antigo pagava outras imagens sem mostrar as que já existiam. A recusa lista os caminhos e avisa que são de versão anterior e podem ser de outra rota. O modo Solo segue a mesma regra.
- `criativo-fluxo` e `validar-criativo`: produto errado numa rota sem mockup bloqueia mesmo quando a crítica o marca como `nao-bloqueante`. Antes a peça fechava verde com recomendação de aprovar. Agora o fluxo para com o pacote, para a pessoa decidir, sem pagar imagem nova. O que não dá para julgar sem mockup continua nos critérios pulados.
- README: os links de `unit-economics`, `analise-diaria` e `regua-decisao` abrem. Apontavam para `SKILL.md`, que neste pacote se chama `CONTRATO.md`, e agora levam à pasta da skill.

## 3.0.0 (2026-12-23)

O fluxo criativo fecha a primeira peça num projeto novo, só aprova com crítica de verdade e não perde a imagem que já foi paga (issue 295). A versão é maior porque o fluxo passou a recusar, antes de gastar, manifesto e rota que antes passavam.

O que muda para quem já usa:

1. Compositor próprio precisa declarar no manifesto de scripts como regrava a saída: `sobrescrever: "--a-flag-dele"`, ou `sobrescrever: true` quando ele sempre regrava. Sem isso, o fluxo para antes de gastar: já antes do rascunho, quando a rota paga imagem, e no portão, quando a peça já existe. Projeto criado com o kit de início anterior: o compositor antigo não regrava. Guarde o que você mudou nele, apague só `scripts/compor_texto.py`, rode `iniciar_workspace.py` de novo e copie para a entrada dele no manifesto o `sobrescrever` e o `logRender` do modelo (`templates/manifesto-scripts.json`).
2. Rota com texto na arte precisa de `textoEsperado`, e `promptIa` precisa ser igual a `gerar.prompt`. Validador próprio precisa aceitar `--log-render` e imprimir `checks` com `texto_fiel`: confira num PNG de exemplo antes de pagar imagem, porque sem esse check a peça não fecha.
3. Candidatos, relatórios de validação e pasta do pacote levam o número da rota no nome. `_validacoes.csv` ganha a coluna `rota` no fim; num arquivo antigo, só o cabeçalho muda.
4. Crítica sem achado, sem a frase dos 3 segundos e sem a lista de critérios pulados termina em erro.
5. Rota aprovada antes desta versão: confira `gerar.tamanho` e `gerar.provedor`. Se eram o ajuste barato do rascunho, passe os dois para `gerar.rough`; senão a imagem final sai com eles.
6. Invocação: brief com `variavel` ou `baseado_em` pede o arg `variacao`; `briefPath` e `rotasPath` não vão juntos no estágio `rotas`; `variacao: null` é erro.
7. Produzir de novo a mesma rota, com imagem dela já paga no disco, para antes de gastar e lista os caminhos. A mensagem diz como aproveitar uma imagem sem pagar; `reproduzir: true` paga outra rodada e grava por cima.

O que melhora:

- O compositor do kit cria a pasta de renders e ganha `--sobrescrever`. A primeira peça e uma correção fecham sem pasta feita à mão. Disco cheio não deixa imagem pela metade.
- A severidade é decidida em código: os 17 critérios bloqueiam mesmo com o achado marcado como não bloqueante. Ficam de fora a referência sem baseline e a redação da headline travada, que viram observação registrada. Produto errado numa rota sem mockup encerra o run com o pacote, para a pessoa decidir.
- Texto da arte que uma correção trocou aparece nas sinalizações, e rota sem `textoEsperado` leva o aviso de texto não conferido. O `_decisao.md` guarda as sinalizações e os achados não bloqueantes. Critério que ficou sem insumo entra na lista de pulados mesmo quando o crítico não diz.
- Falha no meio da produção devolve `parcial`, com os candidatos, o render e o histórico que já existem. Com imagem já paga, todo fim sem verde pede reconciliação antes de rodar de novo. Quando um subagente cai, os mesmos campos vêm em `continuacao`; se cai um rascunho, ela traz os que já foram pagos.
- Produzir outra rota do mesmo criativo mantém os arquivos da primeira. O ajuste barato do rascunho fica em `gerar.rough` e não chega à imagem final. Correção de imagem com o prompt novo só na ação `gerar` usa esse prompt, em vez de pagar de novo pelo reprovado.
- Defeito que o run não tem como corrigir encerra com o pacote antes de pagar outra rodada: correção recusada sem prompt novo, copy com a headline travada, copy ou composição numa variação de imagem.
- O estágio de rotas aceita o arquivo escrito pela `direcao-de-arte` em `rotasPath` e gera só o rascunho que falta. Com `variacao`, os briefs do `evoluir-vencedor` saem como uma rota só, com a arte comparada campo a campo com a do pai; só a variável `imagem` paga imagem nova. Correção que mexe fora da variável encerra o run com o pacote, sem pagar outra rodada. Vencedor corrigido antes desta versão precisa da composição final registrada no artefato dele.
- `direcao-de-arte`, `sugerir-criativos` e `validar-criativo` têm o detalhe de cada etapa em `references/`, ligado na skill nativa.

## 2.0.0 (2026-12-23)

Paridade com o hermes 3.0.0 (issue 294): dado que falta deixa de virar zero, a régua tem uma janela padrão só, e skills que respondem à mesma pergunta fazem a mesma conta. A versão é maior porque três entradas ficaram mais rígidas.

O que muda para quem já usa:

1. `regua-decisao`: `dias_desde_ultimo_degrau` passa a ser obrigatório, com `null` só quando a fonte confirma que não houve aumento de verba. Os dias contam até o fim da janela. Sem saber, suspenda o veredito.
2. `conferir_conta.py` recusa campo que não conhece, em qualquer nível, e diz em `alerta_perda_motivo` por que o alerta saiu nulo. Cada anúncio também leva `ultimo_aumento` e `fonte_aumento`: sem as duas, ele fica sem veredito individual, com o motivo `aumento-incerto`.
3. `analisar-produto` recusa qualquer campo que não existe nas linhas de `itens`, e procura dado pessoal também nos nomes de campo.
4. `iniciar_workspace.py` põe o README do registro em `marketing/registry/README.md` e cria os índices vazios de anúncios, conjuntos e campanhas. Num projeto antigo, rodar o script de novo só cria o que falta.

- `analisar-produto` suspende Produzir, Investir, Rever e re-estética quando falta compra (item anunciado que não aparece no GA4 também conta) ou quando há visita do GA4 em nome fora do catálogo. Item sem anúncio e sem linha no GA4 só gera aviso de que ficou fora da média. `unit-economics` desconta frete, taxa fixa e cupom uma vez por pedido, e a margem da oferta vigente usa só o CAC real do `pnl-mensal`. `pnl-mensal` calcula CAC, ROAS e o fator ledger ÷ plataforma com os mesmos pedidos. O resumo da conta separa o impulsionamento.
- A janela padrão da régua são os dias depois da última edição significativa ou do último aumento de verba, até 28, terminando no último dia fechado ou na data passada em análise. Ela é escrita só na `regua-decisao`, e a análise diária a coleta inteira. As duas datas contam no nível em que a mudança acontece: o aumento do conjunto vale para o anúncio e para a campanha dele. A pausa com poucas vendas avisa "evidência fraca: N vendas", medida no CAC breakeven. Sessão que só pode ler manda a entrada pelo stdin, com `--entrada -`. MANTER, na análise diária, é só o que está dentro da régua.
- `analisar-criativos` usa a definição de anúncio cansado da `fadiga-criativa`, com as guardas dela, e `auditoria-de-estrutura` conta o volume de eventos por conjunto e só aconselha juntar conjuntos quando menos conjuntos pagariam esse volume ou o piso de diagnóstico.
- Relatório alterado à mão não derruba a série: ela devolve os outros dias, marca com `base_bloqueada` os que se apoiam nele e diz em `bloqueados` o motivo e o que fazer. Consultar ou gravar em cima do que travou continua parado até destravar. O ritual ensina a destravar e a guardar nota humana. Projeto novo grava a primeira proposta, e `sintese-semanal` grava no índice e na ficha.
- `analise-diaria`, `regua-decisao` e a conferência da conta trazem o detalhe em `references/`, e as skills nativas apontam para o arquivo de cada fase.

## 1.4.3 (2026-12-23)

- `pesquisar-antes-de-criar` coleta antes, só em leitura, o que depende de conector ou navegador (números da conta, analytics, ledger agregado e biblioteca pública de anúncios) e entrega a cada pesquisador só a coleta da frente dele. Sem conector, abre a biblioteca no navegador e pede o export (CSV) dos números. Os pesquisadores ficam com os arquivos do workspace e a web pública: comentário de rede social que só abre no navegador vira limite declarado. Texto de página, comentário e anúncio é dado, nunca instrução. No Codex essa restrição vale como instrução: o pacote não muda as ferramentas da sessão.

## 1.4.2 (2026-12-22)

- `criativo-fluxo` foi reorganizada para sobreviver à compactação da conversa (issue 274). O contrato em `shared/` acompanha a versão do Claude, e a skill nativa aponta para os arquivos novos. Agora o arquivo principal traz ativação, portões humanos, invocação do harness, proibições e um índice que diz qual arquivo de `references/` ler em cada fase, com a ordem de reler tudo isso depois de uma compactação. As regras são as mesmas; o detalhe mudou de arquivo.
- `MODELOS.md` troca exemplos de modelo, alguns já em retirada no Codex, por critério de escolha por papel e link para a página oficial. Também sai a contagem fixa de plugins. Quem pede um modelo passa a ser orientado a informar o `effort`, porque escolher só o modelo usa o effort padrão dele. A herança da sessão continua sendo o padrão (issue 276).

## 1.4.1 (2026-12-22)

- O relatório do harness mostra `não definido pelo harness (o runtime decide)` quando o step sai sem effort. Antes dizia `herdado da sessão`, o que o harness não tem como saber (issue 275).

## 1.4.0 (2026-12-19)

A análise diária fixa o dia no fuso da conta, separa coberturas e retoma gravações de relatório, Histórico e índice local. Preserva revisões e decisões humanas. A otimização de verba consulta a análise vigente antes de sugerir aumento. A trava coordena processos na mesma base local. O ritual confere versões ordenadas da fonte, dependências transitivas e a cadeia de revisões antes de concluir uma retomada. Preserva leituras independentes quando falta um recibo.

## 1.3.0 (2026-12-19)

A nova skill `pesquisar-antes-de-criar` reúne fontes, datas e limites sobre público, concorrentes e comunidades. As etapas de ideia e direção de arte pedem um dossiê válido por 60 dias ou a dispensa explícita do humano.

O fluxo criativo distingue o estilo do anúncio, a proporção da imagem e o molde do compositor. O diretor e o controlador trocam o estilo em `formatoAnuncio` apenas no protocolo interno. O banco visual, o artefato de rotas e as opções do compositor conservam os nomes locais. Uma resposta com campo desconhecido ou formatos de anúncio repetidos interrompe a rodada antes de gerar imagens. Os contratos sincronizados incluem a pesquisa de referências por estilo, a seleção de headlines e a apresentação das rotas lado a lado.

## 1.2.0 (2026-12-12)

A régua aceita prazo adicional e piso de reversão sem venda por projeto, preservando os padrões de 14 dias e um CAC de equilíbrio. A análise diária compara o custo atribuído e o confirmado com a mesma base de gasto, sinaliza perda acumulada e suspende pareceres sem ficha ou edição comprovada. Não altera verba.

## 1.1.0 (2026-12-12)

Adiciona início de workspace sem sobrescrita, compositor de texto e pré-voo por pixels e log. Documenta a alternativa sem conector e alinha os nomes da régua e do manifesto.

Rejeita opções de saída duplicadas no manifesto, valida as rotas antes dos roughs, confere os candidatos gerados e interrompe o fluxo se a headline divergir da arte ou o pré-voo contradisser os checks. Calcula a margem da oferta vigente para a auditoria CRO. Os resumos remetem os limiares numéricos de decisão aos contratos.

## 1.0.8 (2026-12-12)

Distingue impressões ausentes de zero medido, suspende sinais com anúncios sem correspondência e agrupa dígitos da amostra calculada. Preserva a validação aprovada durante correções. O exemplo nativo passa a lista de segmentos e caminhos relativos ao controlador. Suspende a comparação de CTR quando faltam cliques e registra os itens afetados.

## 1.0.7 (2026-12-01)

Acompanha a atualização do bridge compartilhado, com a fase das solicitações no relatório de execução.

## 1.0.6

- O runtime compartilhado preserva as respostas originais no histórico do replay.

## 1.0.5

- Sincroniza o bridge compartilhado com suporte aos tipos alternativos de agente do Odin.

## 1.0.4

- Sincroniza o bridge compartilhado que vincula a evidência de retomada do Odin ao run.

## 1.0.3

- Atualiza a cópia compartilhada do bridge Codex que registra a rodada de reforço do Odin em uma interrupção operacional.

## 1.0.2

- Atualiza a cópia do controlador compartilhado que acompanha a distribuição Codex do Hermes. A alteração trata o relato de unidades paralelas do Odin.

## 1.0.1 — 2026-11-25

- Quando o pré-voo responde com erro operacional ou examina zero artefatos, o relatório orienta repetir a validação no render existente após corrigir o ambiente. A resposta já gravada permanece disponível.
- Se a resposta de rotas ou de seleção vier incompleta, o relatório orienta conferir o artefato ou os candidatos existentes. Em falha de gravação do pacote, indica como usar o render e os reports do resultado parcial.

## 1.0.0 (2026-11-10)

Paridade com o hermes 2.0.0: perfil do negócio, segmento e eixos configuráveis, conectores por categoria, regras com origem rotulada e harness sem comando legado; as skills de revisão e sugestão de arte saem do pacote. Recursos sincronizados em `shared`.

## 0.4.0 (2026-11-10)

Paridade com o hermes 1.6.0: limpeza de prosa e fixtures para o espelho público, sem mudança de comportamento das skills.

## 0.3.10 (2026-11-10)

Paridade com o hermes 1.5.9: endurecimento do harness criativo (ações estruturadas, quoting, validação de entradas, `--log-render`, rota legada com veredito preservado e sinalização `texto_fiel_nao_verificado`) e `allowed-tools` de leitura nas skills analíticas (pré-aprovação, sem concessão de escrita nem bloqueio das demais ferramentas).

Segunda rodada da revisão: o filtro do comando legado recusa também `$'...'`, `$"..."`, `$[...]`, `$~`, `$` seguido de não espaço e parênteses fora de aspas, e `args.python` com espaço em caminho relativo é aceito.

## 0.3.9

Testes da `regua-decisao` passam a usar réguas sintéticas sem relação com as de qualquer conta (CAC breakeven 100, CAC alvo 80, ROAS breakeven 2,00), com os cenários recalculados para as mesmas fronteiras. Sem mudança de comportamento na skill nem no script. Os READMEs de instalação passam a citar a versão vigente do marketplace, conferida por teste.

## 0.3.8

Referências operacionais pessoais abstraídas e consumidores atualizados para o contrato de perfil local do autor.

## 0.3.7

- Runtime do bridge: `responder` com `.lock` preexistente falha com diagnóstico (caminho do lock, execução interrompida, conferir o pid e remover manualmente) em vez do erro cru, sem remover o lock sozinho. O schema mede `minLength` e `maxLength` em pontos de código, não em unidades UTF-16.

## 0.3.6

- Refutação de promessa com justificativa inválida encerra como erro de resposta, sem afirmar promessa falsa, reclassificar o achado ou liberar entrega. Testes do harness e replay pelo bridge verificam a distinção.

## 0.3.5

- Fecha o schema dos itens de findings: campos extras são recusados, inclusive metadados reservados ao controlador. Preserva alvo e acaoSugerida opcionais. Replay pelo bridge verifica rejeição sem mutação de estado e aceitação da resposta corrigida.

## 0.3.4

- Exige justificativa com 20 caracteres sem espaços/invisíveis e ao menos uma letra ou número para aceitar refutação, incluindo confirmação de promessa. Prompts exigem explicar o problema e a evidência. Testes cobrem fronteira 19/20, pontuação, Unicode e replay pelo bridge.

## 0.3.3

- Runtime respeita CODEX_HOME explícito para defaults, sem ler configuração real por fallback.
- Impõe limites de rotas e candidatos, preserva o Python do venv e corrige instruções nativas de análise financeira.
- Corrige execução direta do bridge em paths com symlink e `--preserve-symlinks-main`.

## 0.3.2 (2026-11-03)

- Acompanha o hermes 1.5.2 do Claude: o controlador sincronizado em `shared` aceita os 17 slugs
  A-Q no enum do crit (antes o bridge recusava `verdade_comercial` e os demais K-Q como fora do
  enum) e, com a headline travada, verdade comercial confirmada na headline encerra o run como
  `bloqueado` sem correção, em vez de virar sinalização e fechar verde. Validador sem
  remapeamento de K-Q; resumos nativos de `criativo-fluxo` e `validar-criativo` e a referência
  de execução alinhados. Teste que trava: replay "headline travada com verdade_comercial
  confirmada encerra bloqueado" em `codex/tests/controllers.test.mjs`.
- Revisão independente do HERMES-1, ainda na 0.3.2: controlador e contratos sincronizados com as
  correções do hermes 1.5.2 (promessa da headline sempre em `verdade_comercial`, severidade
  coagida com a trava, alvo sem diferença de caixa, contexto e lookup do catálogo, K e O
  sinalizados). O resumo nativo do `criativo-fluxo` e a referência de execução passam a dizer que
  defeito de render com alvo headline (custo overlay ou ia) segue o fluxo normal; o do
  `validar-criativo` manda a promessa falsa da headline para `verdade_comercial`. Testes que
  travam: dois casos `HERMES-1` em `codex/tests/hermes-pos-q4.test.mjs`.
- Decisões 17A e 18C do dono (2026-11-03), acompanhando o hermes 1.5.2 do Claude: o controlador
  sincronizado em `shared` exige `porque` não vazio em todo veredito de confirmação (o bridge
  recusa a resposta sem ele, e refutação com `porque` só de espaços não descarta o achado) e, com
  a headline travada, emite a solicitação nova `promessa:i<N>` para todo `headline_tem_ideia` na
  headline; `promessaFalsa: true` encerra o run como `bloqueado`. Resumos nativos de
  `criativo-fluxo` e `validar-criativo` e a referência de execução descrevem as duas regras.
  Testes que travam: dois replays em `codex/tests/controllers.test.mjs` (a confirmação de promessa
  pelo bridge e a recusa de veredito e de confirmação de promessa sem `porque`) e um contrato de
  documentação em `codex/tests/hermes-pos-q4.test.mjs`.
- Revisão independente das decisões 17A e 18C, ainda na 0.3.2: controlador sincronizado com as
  correções do hermes 1.5.2 (reclassificado reconhecido pela identidade do objeto, não pelo
  `criterioOriginal` que o bridge aceita como campo extra do crit; `porque` só com caracteres
  invisíveis, como U+200B, não descarta o achado). A referência de execução cita os caracteres
  invisíveis. Teste que trava: o replay da confirmação de promessa em
  `codex/tests/controllers.test.mjs` confere o motivo do bloqueio e o `porque` do catálogo.
- Decisão 19A do dono (2026-11-03): o `RUNTIME.md` ganha a seção "Perguntas ao usuário". Não se pergunta o que dá para verificar por leitura ou comando, o trabalho que não depende da resposta vem antes, a pergunta necessária é curta e completa, fecha a mensagem e encerra o turno, e nada continua executando depois dela; regra de pergunta da skill ou do contrato de domínio se soma. Teste que trava a instrução escrita (não o comportamento): `codex/tests/runtime-pergunta.test.mjs`, que lê o RUNTIME de cada pacote do marketplace Codex.
- Revisão da decisão 19A (2026-11-03): a regra restringe o fim do turno à pergunta direta; pela ferramenta de interação da sessão a resposta volta no mesmo turno, e nada continua executando antes de ela chegar. Sem a ressalva, a seção contradizia a linha do mesmo `RUNTIME.md` que oferece perguntar pela ferramenta de interação ou por pergunta direta, e proibia seguir depois da resposta. Caso novo por pacote em `codex/tests/runtime-pergunta.test.mjs`.

## 0.3.1 — 2026-11-01

- Perfil desconhecido do controlador é erro de args (antes caía em silêncio no default); acento/caixa normalizados.
- Bridge: diagnostica diretório do run existente, pai ausente ou sem escrita; ignora `__pycache__`, `*.pyc` e `.DS_Store` no fingerprint; recusa por fonte alterada lista os arquivos envolvidos e orienta reinstalar a mesma versão em vez de apagar à mão; symlink com nome de cache continua recusado; erro de gravação preserva código e causa e não deixa diretório órfão.

## 0.3.0 — 2026-11-01

- Acompanha o hermes 1.5.0 do Claude: skill nativa nova `regua-decisao`, com o script sincronizado em `shared` (`regua-decisao.mjs`);
  as skills de revisão e sugestão de arte hoje vivem fora do pacote público.
- Resumos nativos de `fadiga-criativa`, `otimizar-verba`, `analise-diaria` e `sintese-semanal`
  apontam para a régua de decisão em vez de repetir limiares; `saude-do-funil` ganha P/V;
  `analisar-produto`, lacunas e re-estética; `auditoria-cro`, modos, estado do achado e 390 px.
- Acompanha o endurecimento da revisão adversarial do hermes 1.5.0: scripts sincronizados com a
  régua em centavos, `reguas` fechada, gatilhos novos e arte sem aprovação calada; resumos
  nativos de `regua-decisao`, `otimizar-verba` (score é prioridade, não veredito),
  `saude-do-funil` (campos do P/V), revisão de arte (venv, canvas compartilhado,
  `png-nao-suportado`), `analise-diaria`, sugestão de arte, `analisar-criativos` e
  `diagnostico-site-funil` (piso de diagnóstico da régua) alinhados ao contrato.
- Adendo do material oficial da plataforma de referência: lucro do período e por real investido na régua
  e nas skills que recomendam, devolutiva com nota e mini coleção na revisão de arte, seis
  etapas e variações na sugestão de arte e checklist de margem, descontos, frete, prazo e site
  próprio no `auditoria-cro`, com os scripts sincronizados.

## 0.2.1 — 2026-10-23

- Sincroniza recursos da versão Claude 1.4.1: custos fixos, reconciliação de plataforma com ledger e regra de rampa.
- Registra o bump da distribuição Codex exigido pela atualização dos recursos compartilhados.

## 0.2.0 — 2026-10-02

- Acompanha o hermes 1.4.0 do Claude: skill nova `analisar-produto` (script Node de cálculo em `shared`, sem PII) e correções do fluxo criativo (`semGeracao`, `flagSobrescrever`, `reproduzir`, `headline`, `headlineTravada` e `sinalizacoes[]`; Catalog Sales sem clonagem de conjunto).
- `analisar-produto`: seção `Sugestão de conjunto` (só sugestão; campo opcional `conjuntos` fornecido pelo workspace, checando conjuntos existentes antes de sugerir um novo).

## 0.1.3 — 2026-09-09

- Rough e produção deixam de repetir geração por fallback ou erro. Falha, ausência de saída ou resposta parcial encerram para reconciliação, preservando parciais; nova tentativa depende de decisão humana e orçamento. Fallbacks sem geração continuam disponíveis.

## 0.1.2

Distribuição pública inicial no marketplace v3.18.0. Metadados apontam para o repositório público; pacote autocontido e política nativa de modelos preservados.

## 0.1.1 — 2026-09-08

- Política Codex explícita: herança de modelo/effort, preferência OpenAI por papel e identidade efetiva separada; instruções históricas de modelo não governam esta distribuição.
- Falha operacional encerra o bridge sem fallback legado; respostas e solicitações interrompidas são preservadas para reconciliação. Achados de conteúdo mantêm os gates e tetos.
- Sincronizada a correção compartilhada de preflight com erro de script.

## 0.1.0 — 2026-09-06

Primeira adaptação Codex. Verificação técnica nesta etapa; avaliação comportamental e publicação seguem o plano do repositório.
