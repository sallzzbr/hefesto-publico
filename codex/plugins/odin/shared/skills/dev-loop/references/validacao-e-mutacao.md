# Validação, inspeção do diff, fase Mutar e conferência do relatório

> Leia ao montar `validacoes`, ao tratar falha de validação ou mutante e antes de apresentar o relatório.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.
> `baseRef` é sempre o SHA completo da origem aprovada.

## Ambiente × funcional na validação

Cada falha da validação do projeto identifica o comando executado, a saída observada em
`evidencia` e a `natureza` (`funcional`, `ambiente`, `indeterminada`). As execuções por teste têm
seu próprio `tipoFalha`. Para classificar uma falha como `ambiente`, cite a mensagem do sistema
e o recurso afetado, como o cache sem permissão, o executável ausente ou a rede indisponível.
Quando o mesmo comando da SPEC falha por infraestrutura, registre em `execucoes[].resumo` a linha de erro observada. Atribuir a falha ao ambiente exige que essa linha confirme a evidência do validador. Uma divergência segue para o operário com as duas observações.
O controlador para o run com `status: "erro"`, fase
`Validar`, `motivo: "ambiente"` quando todas as falhas da iteração são de ambiente, nenhum teste da
SPEC falhou por asserção e nenhum teste da SPEC mudou (os hashes são conferidos antes): em vez de
mandar operários mexerem em código ou teste para contornar permissão. A parada leva `historico` e
`tdd`. Falhas mistas seguem o loop, e o operário recebe nas correções a natureza de cada falha:
falha de ambiente não se corrige mudando código nem teste (vira pendência), e teste da SPEC que
falhou por infraestrutura do ambiente também não. A classificação é de modelo: só pode parar o
loop, nunca aprová-lo. Validação que declara `verde: true` e lista falha não é verde (2.6.0): o
controlador a trata como não verde (a falha segue o fluxo acima, inclusive a parada por ambiente),
loga a incoerência e marca `verdeDeclaradoComFalhas: true` no histórico da iteração; na parada
por ambiente, que sai antes de a iteração entrar no histórico, a marca fica no topo do relatório
de erro, ao lado de `motivo: "ambiente"`.

Comandos de validação são executados literalmente, num shell que não herda `export` da sessão:
para cache ou temporário graváveis, ponha a variável no próprio comando de `validacoes`
(ex.: `UV_CACHE_DIR=.cache/uv uv run pytest`), com o diretório fora da árvore ou ignorado pelo Git
(o uv grava um `.gitignore` no próprio cache; um `.cache/pip` não ignorado muda a impressão e
desliga o reuso). Mudar o comando muda `comandos`, e um `validacaoFinal` anterior deixa de ser
reaproveitado (falha segura).

Os comandos do projeto vão ao executor um por linha, para rodar todos mesmo depois de uma falha. Cada um
volta em `validacoesExecutadas` com comando, código de saída e resumo; a linha unida por `&&` também vale.
Comando sem essa prova tem uma recoleta (`recoleta:validacoes:i<N>`) e, sem ela, o run termina em `erro`. A
prova fica em `quality.iterations[].validacoesExecutadas`, e `validacaoFinal.comandos` só lista comando
provado. Saída diferente de zero é falha medida: sem causa relatada, segue para correção como `indeterminada`.

Quando só o relato indica falha, cada item precisa trazer o comando de validação do projeto
executado naquela iteração, resumo e saída observada. O controlador confere a primeira resposta.
Se faltar evidência ou algum comando estiver fora da lista, o operário tem uma recoleta de
`falhas`. Uma segunda resposta inválida encerra em `erro` na mesma iteração. Se a saída documenta
uma falha e sua atribuição a ambiente é incerta, ela segue para correção como `indeterminada`.
Por exemplo, `spawn node ENOENT` identifica o executável ausente. Um `ENOENT` ao abrir um arquivo
do projeto segue para investigação. Quando já existe uma medição vermelha, ela prevalece e
relatos sem evidência ou com comando alheio ficam fora das correções. Todo relato descartado consta, com o
motivo, em `quality.iterations[].discardedFailures`, junto do comando que falhou e não valeu como prova.

Quando uma unidade ou consulta não retorna, o relatório
indica a chamada interrompida. Confira o diff, os artefatos e os demais ramos antes da retomada.

## Inspeção do trabalho sem escrita

Auditoria e lentes recebem o comando concreto `inspecionar-git.mjs diff <paths> <baseRef>` em
`${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/`. Execute da raiz física do workspace com
Node já disponível. A saída separa mudanças rastreadas contra a `baseRef` aprovada (campo `comparadoCom`), conteúdo staged e novos
arquivos relatados pelo operário/testes. Argumento a mais ou base inválida saem com erro. `novosNaoIncluidos` lista nomes cujo conteúdo ainda
não foi lido: confronte com a SPEC e inclua somente arquivos autorizados em nova chamada.
Resolva também `declaradosNaoInspecionados`: paths relatados ausentes/ignorados não foram lidos.
Binários exigem inspeção própria. Falha do comando bloqueia a revisão; não equivale a diff
vazio. O helper não faz staging nem escreve arquivos. Os commits da entrega entram na revisão pela `baseRef` aprovada.

Diff acima do limite de saída volta como índice, com o tamanho e a parte de cada arquivo: rode o mesmo comando com
`--parte <N>`, de 1 até `partes`. Auditoria e lentes declaram em `arquivosLidos`, pelo nome, os arquivos do diff
que leram: os de `files`, menos os de `inalterados`, e os de `omitidos.nomes`. Se faltar algum, o mesmo papel revisa
só esses (`recoleta:leitura:<chamada>`); persistindo, o run termina em `erro`. O mesmo vale quando há
`omitidos.semNome`: use uma base mais próxima ou divida a entrega. Quem confirma um achado recebe o caminho da SPEC e o mesmo comando do diff.

O helper não prova a autorização dos paths, não detecta efeitos omitidos fora do Git e não
isola o shell. O revisor nunca corrige, encena ou limpa o índice; o passo de commit pertence
à `entregar`, que verifica todo o stage antes de prosseguir.

## 🧬 Fase Mutar: os testes protegem o código que a entrega escreveu (3.1.0)

Passar não prova que o teste perceberia o código mudando. O vermelho na base é uma mutação única; a fase Mutar acrescenta mutação dirigida às linhas que a entrega acrescentou.

- A fase Mutar roda nos perfis balanceado e máximo, quando a iteração fecharia verde (validação verde e nenhum bloqueante confirmado), depois da Revisar e antes do verde; no perfil econômico ela não roda, nenhuma chamada acontece e o relatório traz `mutacao.status: 'nao-medida'` com a causa "perfil economico".
- O harness pede ao mecânico (step `validar`, label `mutar:medir:i<N>`) um único comando de `scripts/mutantes.mjs medir` com a base da entrega, os excluídos (testes da SPEC, testes legados aprovados, apoio, reforços, SPEC, pendências) os comandos dos testes da SPEC e dos reforços aceitos e, em `--projeto`, as provas legadas e os comandos de teste de `validacoes`; como a medição leva minutos, o pedido manda rodá-lo em segundo plano e esperar o término, em vez do timeout padrão do Bash.
- O script gera mutantes só nas linhas acrescentadas dos arquivos `.js/.mjs/.cjs/.ts/.tsx/.jsx/.py` (comparação, lógicos, booleanos e retorno; nunca em comentário, texto entre aspas, regex ou template; de arquivo movido, só as linhas novas contra a origem), sempre os mesmos para a mesma entrada, no máximo 20 por run: o rodízio por arquivo decide a cota de cada um e, dentro do arquivo, sai um mutante por linha, espalhado do começo ao fim (o teto que sobrar volta às outras trocas das mesmas linhas); aplica cada um numa cópia descartável da worktree, nunca nela; antes, roda um controle sem mutante.
- Cada comando recebe um prefixo de cache Python novo e descartável. Isso isola o bytecode
  do controle, dos demais mutantes e dos caches do workspace. Um comando que ignora
  `PYTHONPYCACHEPREFIX` ou carrega bytecode diretamente precisa usar isolamento próprio.
- Se o medidor sair com erro e produzir apenas stderr, copie `{ falhaDoMedidor: { exitCode, stderr } }`
  como resposta. O relatório registra a causa e a fase em `mutacao`, preserva a validação e
  mantém pendente qualquer sobrevivente real já conhecido.
- O JSON traz `arvore`, `candidatos`, `amostrados`, `linhasAcrescentadas`, `controle`, `mutantes[]`, `testesDoProjeto`, `removida`, `worktreeIntacta`, `vinculosAlterados` e `conferencia` (CRC-32 que o controlador recalcula); evidência que não confere tem uma recoleta única, como as outras (3.0.4).
- Com o controle verde, mutante que quebra a carga do arquivo (saída 85 do medidor) conta como morto. Saída 86, sem prova do arquivo executado, deixa `nao-medido` só aquele mutante, com o comando em `motivo`; os outros seguem.
- Antes de virar pedido de teste novo, o sobrevivente roda contra os comandos de `--projeto`, até 5 vezes o `--timeout` no total. A troca que um deles percebe sai morta e aparece em `mutacao.mortosPeloProjeto`. Comando que já falha sem a troca, termina em 86 ou estoura o tempo não prova nada e fica fora da lista de testes medidos. Lint, formatação e comando com o caminho da worktree não entram.
- Nada de ambiente vira mutante morto: controle vermelho, erro do script, cópia não removida, worktree não intacta, zero candidato ou evidência que não confere nem na recoleta deixam a mutação `nao-medida` com a causa no relatório, e o run segue o desfecho que teria sem a fase.
- O mutante só vale se o teste leu a cópia. Nela, o pacote do monorepo importado pelo nome leva à pasta dele na própria cópia, e o `uv run` tem um ambiente à parte. Se o controle não passa assim (pacote que precisa de arquivo fora do Git, runner que o uv não instala sozinho), a medição volta às pastas reais, onde a troca não existe. Sobrevivente que algum comando pode cobrir por ali, como no pacote que só abre compilado e na instalação Python editável, sai `nao-medido`, com `motivo`: não conta como morto, não vai ao confirmador e aparece em `mutacao.naoMedidos`. Se nenhum foi medido, a mutação fica `nao-medida`. Sobrevivente real pendente que volta sem medição continua bloqueando.
- Para medir de verdade, faça o teste ler a cópia: em Python, `pythonpath = ["src"]` no pytest ou `uv run`; em monorepo, um teste do próprio pacote com import relativo.
- uv e pnpm 11 sincronizam as dependências antes do comando e, pela pasta vinculada, gravariam na do projeto o caminho da cópia. Por isso o `uv run` recebe outro ambiente ou a ordem de não sincronizar, e a conferência do pnpm fica desligada. Se mesmo assim uma pasta mudar, `vinculosAlterados` traz os paths, a mutação fica `nao-medida` e a causa diz como refazer (`uv sync` ou `CI=true pnpm install`).
- O revisor julga a primeira sobrevivência de cada troca em `confirmar:mutante:i<N>`. O controlador mede novamente em cada rodada e conserva o parecer e a iteração de origem (`julgadaEm`) quando a ocorrência, a troca e a impressão da árvore conferem. O veredito considera os bytes visíveis na cópia medida. A conferência de autoria da rodada restrita também cobre o índice. Um teste de reforço indexado precisa ter no índice os mesmos bytes e modo do arquivo executado. Desconta os arquivos novos declarados como testes de reforço e exige que sejam regulares. Dependências fornecidas por `--vincular` e links que saem da cópia impedem o reuso. Uma impressão ausente ou diferente exige novo julgamento. Um parecer real mantém o pedido aberto até a morte medida da mesma ocorrência. Entre árvores diferentes, um deslocamento só identifica a troca quando a linha é única no arquivo inteiro nas duas medições e a ocorrência do operador confere. Cada comando roda numa cópia limpa e individual, no controle e contra cada mutante, para a sobra de um teste que falhou não derrubar o mutante seguinte. O custo de cópia cresce com o número de comandos e de mutantes. A primeira morte fica em `mortoPor` e os outros comandos que derrubaram a mesma troca ficam em `tambemMortoPor`. O parecer precisa justificar o cenário ou a equivalência. Falha do confirmador encerra a fase com erro.
- Sobrevivente real vira bloqueante de natureza `mutacao` na correção ao operário, com path:linha, a troca feita, os testes medidos e o pedido de um teste do projeto que já falhe com ela ou de caso novo em arquivo de reforço, nunca no teste da SPEC nem no apoio.
- Sobrevivente real fica pendente até prova de morte, identificado pela troca (path, `trecho` da linha, operador, de, para) e não pelo id, que muda com a linha: a medição seguinte o recebe em `--prioridade` antes do resto da amostra. Se a troca não reaparecer na primeira medição válida seguinte, o controlador escala em Mutar com a identidade e o cenário da troca original. Uma enumeração bem-sucedida que encontre zero candidatos também permite detectar a ausência. Uma falha do medidor, do controle ou de integridade mantém a pendência e segue a rotina de correção até o teto. Apenas a morte medida da mesma ocorrência encerra a pendência.
- Sobrevivente equivalente (não muda comportamento) não bloqueia: aparece em `mutacao.equivalentes` com o porquê do revisor.
- A unidade cuja área contém o arquivo do mutante recebe o caminho, a troca e o cenário confirmado. Se nenhuma ou várias unidades cobrem o arquivo, o relatório escala em Mutar com as unidades concluídas para o dono decidir a responsabilidade na SPEC. O operário designado declara o arquivo novo em `reforcos[]` (`path`, `comando`, `mutante`); o harness recusa path de teste da SPEC, apoio, SPEC, pendências ou fora do workspace, e o reforço só é aceito quando a fase Mutar seguinte mostra a mesma troca morta pelo comando dele (`mortoPor` ou `tambemMortoPor`), e a partir daí o arquivo é protegido por hash como os testes da SPEC (origem `reforco-intacto`).
- Reforço declarado cujo comando falha no controle volta ao operário como correção, não como `nao-medida`.
- Sobrevivente real que continua vivo ao fim da última iteração termina o run como `escalado`, com `mutacao.sobreviventes` (path:linha, troca, testes que rodaram) e a ação que diz o que reforçar; nunca `verde` nem `erro`.
- Quando a primeira medição de Mutar ocorre no limite atual (terceira iteração ou posterior) e só restam sobreviventes reais, cabe uma única rodada restrita de reforço. Ela consome o orçamento do run e encerra as extensões gerais. Da quinta em diante, exige concordância do arquiteto, sem nova estratégia. Ele confere a árvore medida, encaminha cada pedido à unidade responsável e limita o diff aos testes novos declarados. Depois executa Validar, Auditar, Revisar e Mutar com as regras normais do perfil. Cada pedido precisa de controle verde e morte da troca pelo comando do próprio reforço. Uma mudança fora desses arquivos, um bloqueante ou uma prova insuficiente encerra a tentativa. O relatório registra o motivo, as unidades, as trocas e as fases executadas em `continuacao`. Ao estimar o custo, inclua as chamadas das unidades responsáveis, as três conferências da árvore e uma passagem pelas fases de verificação.
- Cada iteração que chega verde nos perfis balanceado e máximo soma 1 chamada (`mutar:medir`), e cada sobrevivente que exige julgamento soma 1 de confirmação.
- Esta fase não substitui Stryker, mutmut ou PIT quando o projeto tem um: a ferramenta do projeto segue nas `validacoes`.

## 📋 Conferência rápida no relatório (3.1.0)

Os desfechos `verde`, `VerificacaoManual` e `escalado` trazem `paraConferir`, com no máximo quatro linhas para o dono olhar primeiro, e `numeros`.

- `paraConferir` segue esta prioridade: mutação não medida, com mutante sem medição ou com equivalentes; finding bloqueante que o confirmador refutou; arquivo alterado fora da área das unidades ou sem nome no inventário; o arquivo de produção com mais linhas acrescentadas, com o comando de `inspecionar-git.mjs diff` dele (a linha some no perfil econômico ou sem medição de mutação).
- No modo adaptativo, confira `numeros.orcamento` (`limite`, `usadas`, `restantes`). Mostre o motivo de continuação ou parada com `quality.autonomia` (`rodadas`, `avaliacoes`, `relatos` e `parada` quando presentes).
- Todo relatório terminal tem `harness` e `numeros.agentes`, com chamadas por fase, papel e label, incluindo fallback, consulta, confirmação e recoleta. A medida é de despachos lógicos, inclusive retornos nulos. `agentesDistintos` fica nulo quando faltam IDs de execução. Na retomada do Workflow, confira no journal quais pedidos foram reaproveitados para apurar custo efetivo.
- `numeros.duracaoMs` usa o relógio do runtime quando disponível. Se vier nulo, registre no Log a duração observada entre a invocação e a saída da ferramenta, com fonte e indicação de retomada quando houver. Sem relógio ou timestamps observáveis, registre duração desconhecida. Compare a medida e `numeros.agentes.chamadas` à previsão aprovada.
- Quando houver medição final, `numeros` também traz testes, mutantes mortos, amostrados e candidatos, e iterações.
- Leia essas linhas antes do relatório inteiro: o que o harness não conseguiu provar vem primeiro.
