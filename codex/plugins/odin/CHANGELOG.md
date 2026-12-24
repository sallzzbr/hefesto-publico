# Changelog

## 2.0.22 (2026-12-24)

- Revisor, confirmador, pesquisador e papel com modelo ou esforço pedido são abertos sem a conversa herdada (`fork_turns: "none"`), com brief completo. Com ela, o revisor lia o resultado de quem escreveu e a ferramenta recusava trocar modelo ou esforço (issue 303).
- Subagente que cai por rede, limite de uso ou interrupção não encerra mais o run por regra. O mesmo pedido pode ser reenviado quando o papel só lê ou quando dá para provar que nada foi gravado, e as respostas já aceitas continuam valendo. Na dúvida, ou se algo foi gravado, continua `erro`. Geração paga ou mudança em serviço externo que ficou sem resposta é sempre dúvida.
- O protocolo do bridge e a recuperação manual saíram do `RUNTIME.md` para o `CONTROLADORES.md`. O `RUNTIME.md` manda lê-lo antes de usar `runtime/odin.mjs`. A mensagem de trava presa também leva a ele e manda guardar o arquivo com outro nome, em vez de apagar.
- `dev-loop`: a referência de execução aponta para o `CONTROLADORES.md` e segue a regra da queda acima. Antes mandava despachar cada ID uma única vez, sem exceção, e deixava repetir um efeito depois de só conferir o arquivo. Revisor, confirmador ou medidor que não respondeu também passa por ela antes de encerrar a fase.

## 2.0.21 (2026-12-24)

- As descrições de `entregar`, `dev-loop`, `desenvolver`, `acompanhar`, `descobrir` e `definir` têm até 440 caracteres, com o "não use" antes dos gatilhos. O Codex corta descrição longa, e era essa parte que se perdia (issue 303).
- `execucao.md` foi dividido em seis arquivos lidos por fase. O que repetia o contrato do domínio virou link para ele. Do portão TDD, o agente lê duas seções de saída e as outras só pelo motivo do bloqueio.
- O ensaio do portão é obrigatório em toda SPEC nova ou alterada. Antes, o texto do Codex o tratava como opcional.
- Os pedidos do Loop citam cada referência do plugin pelo caminho absoluto. Antes o agente recebia só o nome do arquivo, não o encontrava na pasta do projeto e seguia sem a regra (issue 298).
- `autoria-de-codigo.md` reúne as regras de quem escreve o código. O operário deixa de abrir o contrato de qualidade inteiro, de 28 KB.
- No Loop, o agente principal lê só as seções indicadas dos contratos compartilhados. No Solo, os arquivos continuam lidos inteiros.
- `entregar` avisa, no pedido de OK da branch, quando a base local difere da remota ou quando não deu para conferir. Por HTTP, a consulta desiste depois de 15 segundos sem resposta e não pede usuário. Nada é baixado.
- `descobrir` traz as regras e os pedidos de autorização no começo do arquivo, onde sobrevivem à compactação (issue 302).
- Os protocolos de `steps-detalhados.md` foram para o arquivo da fase que os usa, e nenhum parágrafo de instrução passa de 2.000 caracteres.
- O contrato do revisor explica o diff em partes, a lista `arquivosLidos` e o `porque` obrigatório em toda confirmação. A `entregar` aceita como vermelho, em Python, o import de módulo novo pelo nome com pontos.

## 2.0.20 (2026-12-24)

- O portão TDD aceita como vermelho o teste que importa um módulo Python novo, declarado numa unidade e ainda inexistente. O script anota em que pastas do projeto o Python procurou o módulo, e só conta o arquivo declarado numa delas (issue 296).
- Arquivo de teste que não carrega por faltar o módulo novo é aceito também quando o `node --test` ou o unittest o conta como um teste, e em pasta com espaço no nome. O pedido e o bloqueio ensinam a testar função nova em módulo que já existe.
- A mutação mede a cópia em monorepo com pacote importado pelo nome. Quando o teste lê a pasta real, como em pacote Python editável, o mutante sai como não medido, com o motivo. Antes saía como sobrevivente, e o Loop pedia teste para linha já coberta.
- Medir com uv ou pnpm 11 deixa o `.venv` e o `node_modules` do projeto como estavam. Se algo mudar essas pastas, o script avisa.
- Mutante que impede o arquivo de carregar não descarta mais as outras medições. Arquivo movido conta só as linhas novas, e crase ou aspa em regex e em template não escondem código.
- O portão aceita opção que só muda a saída, como `--verbose` ou `-rA`, e a que desliga a cobertura. Na recusa, diz qual opção, prefixo ou alvo não aceitou e o que usar. Quando os casos passam e a cobertura mínima do projeto deixa a saída diferente de zero, o motivo aparece.
- Nome de arg desconhecido ou `tiering` fora do formato para o run antes do primeiro agente, com o nome do campo. Antes era ignorado: `orcamentoChamada`, sem o "s", rodava sem o teto aprovado.
- O verde exige prova de cada comando do projeto: a validação traz código de saída e resumo de cada um, e `validacaoFinal.comandos` só lista comando com prova. O que faltou ganha uma recoleta; sem prova de novo, o run termina em erro (issue 297).
- Diff acima do limite de saída vira um índice com o tamanho de cada arquivo, e o conteúdo vem em partes (`inspecionar-git.mjs diff … --parte N`). Cada lente e a auditoria listam pelo nome os arquivos alterados que leram; se faltar um, o run não fecha verde. Se nem os nomes couberem na saída, a mensagem manda usar uma base mais próxima ou dividir a entrega.
- Em todo desfecho, o relatório traz o que cada operário relatou, as decisões do arquiteto com o motivo, os arquivos alterados fora da área das unidades, os achados refutados com o motivo e as falhas que não viraram correção nem valeram como prova. As decisões do arquiteto seguem nos pedidos seguintes, também na outra iteração.
- O mesmo achado escrito com outras palavras conta como o mesmo entre iterações. Impressão da worktree que faltou ou veio errada ganha uma recoleta. A ação final diz a causa da parada e o saldo que sobrou. Teste vermelho vai só para a unidade dona do critério; se seguir vermelho, vai a todas, com o relato dela.
- Antes de pedir teste novo, a mutação roda contra cada sobrevivente os testes que o projeto já tinha. Duas unidades que dividem arquivo rodam em sequência; a SPEC que repete o arquivo em duas unidades sem contrato é bloqueada.
- As instruções nativas de `dev-loop` descrevem as medições e os campos novos do relatório.

## 2.0.19 (2026-12-23)

- `acompanhar` sem desafio estruturado indica a skill `desafio` e espera a confirmação, em vez de encaminhar direto a `descobrir`.
- `dev-loop` diz que pedido só de revisão termina em leitura, sem iniciar o Loop.
- Os contratos em `shared/` acompanham a versão do Claude, que perdeu os comandos com nome de skill e cita os outros com o prefixo do plugin.

## 2.0.18 (2026-12-22)

- `dev-loop` e `entregar` foram reorganizadas para sobreviver à compactação da conversa (issue 274). O contrato em `shared/` acompanha a versão do Claude, e a skill nativa aponta para os arquivos novos. Agora o arquivo principal traz ativação, portões humanos, invocação do harness, proibições e um índice que diz qual arquivo de `references/` ler em cada fase, com a ordem de reler tudo isso depois de uma compactação. As regras são as mesmas; o detalhe mudou de arquivo.
- `MODELOS.md` troca exemplos de modelo, alguns já em retirada no Codex, por critério de escolha por papel e link para a página oficial. Também sai a contagem fixa de plugins. Quem pede um modelo passa a ser orientado a informar o `effort`, porque escolher só o modelo usa o effort padrão dele. A herança da sessão continua sendo o padrão (issue 276).

## 2.0.17 (2026-12-22)

- O relatório do harness mostra `não definido pelo harness (o runtime decide)` quando o step sai sem effort. Antes dizia `herdado da sessão`, o que o harness não tem como saber (issue 275).

## 2.0.16 (2026-12-21)

- O inventário de qualidade cabe na saída do agente em árvore com centenas de arquivos alterados (issue 271). Acima do limite, o helper omite o que o harness não usa e guarda as impressões dos não rastreados fora da worktree; as medições seguintes listam só os novos e os alterados. A lista de alterações do portão TDD também é resumida. Se nem assim couber, o bloqueio diz o tamanho e o limite.

## 2.0.15 (2026-12-19)

- O portão TDD confere a regra de `paths` que vale para cada import em tsconfig e jsconfig. Recusa destinos absolutos, ambíguos ou divergentes e preserva os aliases válidos.
- O reconhecimento da base respeita a precedência dos aliases e exclui também `.markdown` do limite de linhas. Os dois scripts funcionam quando o caminho do pacote passa por um link simbólico.

## 2.0.14 (2026-12-18)

- O agente oferece um texto para outro chat se voltar a perder a mesma restrição ou se o conflito persistir. A retomada confere fonte, efeitos e permissões. Uma omissão corrigida segue na conversa.

## 2.0.13 (2026-12-18)

- A escolha da base fica separada da autorização da branch. O expresso mantém a proposta no chat até o aceite ou pedido de rascunho em disco.
- A entrega usa o serviço permitido e respeita a interrupção após confirmar o PR, inclusive antes de gravar o Log. A retomada consulta o destino antes de completar o registro.

## 2.0.12 (2026-12-18)

- A mensagem de ativação do dev-loop informa que vai conferir a SPEC e a autorização de custo. Antes ela anunciava aprovação mesmo quando faltava a SPEC.

## 2.0.11 (2026-12-12)

- O plano propõe modelos e esforços por papel a partir das opções do host. O usuário pode escolher o mapa junto com o orçamento adaptativo ou manter a herança da sessão.
- A interface `runtime/odin.mjs` resume a fila para o agente principal. Cada executor lê seu pedido integral por ID, com o mesmo schema, as mesmas evidências e o mesmo controle de retomada.
- O Loop parte da SPEC ou de uma revisão do trabalho existente. Com `orcamentoChamadas` aprovado, mede progresso por caso e cenário e consulta o arquiteto na estagnação e da quinta rodada em diante. O plano usa a Iris uma vez. A auditoria confirma e reexamina código privado que perdeu os usos na entrega.
- A retomada preserva o custo das consultas mesmo com respostas paralelas fora de ordem. O relatório explica extensões e paradas. O modo anterior com até duas rodadas extras continua disponível.

- Sincroniza o Odin 4.0.11. Adoção de trabalho iniciado, refatoração guiada por evidências, origem conferida, ensaio de preservação, aliases de monorepo e pedidos de qualidade compactos.
- A leitura segue as etapas do Loop. O plano confere capacidades do host e seleciona a segunda revisão do Balanceado pelo risco. A referência descreve o piloto de aprendizados locais.

## 2.0.10 (2026-12-05)

Caminho do relato escrito a partir do pacote (odin 4.0.10). Os pedidos do inventário que vêm só do
relato vão em `inspecionar-git.mjs quality ... --relatados`; o script troca o pedido que o git não
conhece pelo único nome do git que termina em `/<pedido>` e está na entrega, devolve o par em
`naRaiz`, e o harness o confere e passa a usar o caminho a partir da raiz. Pedido que existe no
disco, mesmo ignorado, nunca é trocado, e nome não rastreado anterior ao run volta como correção. Sem resolução única, a
correção ao operário lista os nomes da entrega que terminam no caminho. Falha do inventário ou do
script de hashes relatada em `falhas` não é falha de validação do projeto (`verde=false` explicado só por ela pede
uma recoleta das falhas); com o projeto verde, o
erro que sobra só do inventário sai com `motivo: "inventario-do-harness"` e os caminhos.

## 2.0.9 (2026-12-04)

Caso novo em arquivo de teste que já existe na base (odin 4.0.9). `inspecionar-git.mjs acrescimos`
mede contra a `baseRef` as linhas da base que faltam em cada teste da SPEC, as acrescentadas e as
marcas de foco ou pulo acrescentadas, ancoradas nas APIs de teste, com conferência CRC-32 por item.
Formatação (CRLF, BOM, espaço no fim) e import de uma linha que só ganhou nomes não contam como
alteração. Mudança além de acréscimo bloqueia o portão com
`teste-da-base-alterado`; `tdd.arquivosDaBaseComCasosNovos` lista os arquivos da base que ganharam
casos, e edição de caso da base neles, apontada pela auditoria, escala; a lista vale só na
auditoria. Apoio da base não é medido.

## 2.0.8 (2026-12-04)

Reconhecimento da base (odin 4.0.8). O script `reconhecer-base.mjs` mede a base pelo git, sem
executar código do projeto, e imprime a seção `## Base existente` da SPEC: gerenciador, pacote dono
de cada alvo, runner e comando na forma que o portão aceita, aliases conferidos, convenção dos
testes, linhas dos alvos e testes que já os importam. O `spec-ids.mjs` reprova a seção editada. O
perfil da base fica no workspace (`local_perfil_base`, default `docs/odin/perfil-base.md`) e é
comparado com a base nova na entrega seguinte.

## 2.0.7 (2026-12-04)

Teste existente como controle de preservação (odin 4.0.7). O operário pode declarar como controle
um arquivo de teste que já existe na base e que a entrega não altera. Ele vale como controle,
congelado por hash e rodado em cada validação, e o relatório o marca com
`tdd.preservacoes[].controleLegado` quando a medida `alteracoes` contra a `baseRef`, já coletada no
portão, não o lista entre alterados nem adicionados. Controle em arquivo novo ou alterado segue
como antes.

## 2.0.6 (2026-12-03)

Ensaio do portão (odin 4.0.6). O dev-loop aceita `ensaio` nos args: `true` roda só a Spec
(preflight, inventário de linhas e conferência dos `importAliases` na base); `{ testes,
provasLegadas?, apoio? }` passa também a declaração pelas guardas do portão TDD. Todos os
bloqueios voltam de uma vez, cada um com a sua ação, sem operário, sem revisão e sem abrir o
portão; o run real repete todas as verificações. O ensaio usa o mesmo código do run, e a suíte
compara os dois para cada defeito isolado. `modulo-ausente.mjs --conferir-aliases` confere os
aliases sem exigir vermelho, com CRC conferido pelo harness. A entrega recomenda o ensaio antes
do primeiro run de uma SPEC nova ou alterada.

## 2.0.5 (2026-12-03)

Duas mudanças para entregas em código existente, onde o Odin bloqueava por motivo que não era da
entrega.

O limite de 400 linhas passa a medir o que a entrega faz. Antes, todo arquivo tocado acima de 400
linhas exigia entrada manual em `decomposition`, inclusive legado que a entrega só ajustava e a
própria SPEC. Agora o inventário de qualidade (`inspecionar-git.mjs quality`) traz `baseLines`, as
linhas na base de cada arquivo de texto acima do limite que já existia lá, e o harness exige
decisão só para arquivo novo, que cruzou o limite ou que cresceu mais de 40 linhas sobre a base.
Legado grande dentro da margem vira `quality.debitoDeTamanho` no relatório, sem bloquear. A SPEC e
os arquivos Markdown saem da medição. A primeira medida de cada caminho (a da Spec chega conferida
por CRC) vale para o run inteiro; medida divergente depois é tratada como ausente, e o arquivo
volta a exigir decisão. `baseLines` fora do formato ou para arquivo que não está acima do limite em
`files` é transcrição e não serve como inventário.

Alias de import passa a valer no portão TDD quando declarado e conferido. O contrato de qualidade
aceita `importAliases` (`{prefix, target, source}`, por exemplo `~/` → `apps/app/src`, conferido em
`apps/app/tsconfig.json`). O harness passa a lista a `modulo-ausente.mjs --aliases`, que lê a fonte
na base, sem executar código, e confere o mapa estático: `compilerOptions.paths` de
tsconfig/jsconfig com um destino só, `moduleNameMapper` do Jest em `package.json` ou
`jest.config.json` e `alias` do module-resolver em Babel JSON. O alias vale só para teste dentro do
diretório da fonte. O script também reconhece a mensagem do Jest quando o `moduleNameMapper` casa
e o destino falta (`Could not locate module X mapped as: <caminho>`), com o importador lido no
primeiro quadro da pilha fora de `node_modules`, e exige que o caminho mapeado seja o da
declaração; com `jest.config.js`, declara-se a fonte JSON equivalente (em geral o tsconfig).
Conferido, o import por alias resolve como o relativo e passa pelas mesmas
regras (ausente nos dois lados, declarado numa unidade); o `alvo` compacto amarra também a lista
declarada. Alias não declarado, não conferido ou de config em JS continua recusado, agora com o
motivo (`aliasRecusado`). O prompt do portão recebe as convenções do contrato e os aliases
declarados; sem declaração, manda usar caminho relativo.

## 2.0.4 (2026-12-03)

A conferência de módulo ausente do portão TDD deixa de depender da sorte na transcrição. Na 4.0.3 o
mecânico copiava na saída estruturada o JSON completo de `scripts/modulo-ausente.mjs`, uns 6 KB por
teste (base, teste, comando e os uns 45 candidatos de cada módulo). Numa entrega real com 28
reproduções, a saída falhou duas vezes no parse e o portão bloqueou com `evidencia-invalida`, embora
os 28 scripts tivessem medido certo. O harness agora pede `modulo-ausente.mjs --compacto`, que
imprime numa linha só o que o controlador confere: `alvo` (CRC-32 de base, teste e comando),
`exitCode`, `modulosNaSaida` e, para até 5 módulos, especificador, tipo, caminho resolvido, se o
importador é o próprio teste, `candidatos` (CRC-32 da lista medida, que o controlador recalcula) e
`presentes` (só os candidatos que não estão ausentes nos dois lados), com a conferência CRC-32 de
tudo. São cerca de 250 bytes por teste no caso comum, com teto que não depende do comando nem do
volume da saída do runner. Nada que a 4.0.3 recusava passa a ser aceito: outra base, teste ou
comando, CRC errado, candidato fora da lista calculada, módulo existente, medição faltando para um
teste e impressão da worktree divergente continuam recusados. Teste com mais de 5 erros de módulo
distintos na mesma saída passa a ser recusado, porque os excedentes não seriam conferidos. O SKILL.md
registra o risco das outras transcrições do portão (`execucoes` e `resultadosDosCasos`), que crescem
com o número de casos.

## 2.0.3 (2026-12-03)

Reprodução que falha porque o próprio teste importa um módulo que a entrega vai criar passa a
valer como vermelho no portão TDD normal (issue 231), estendendo a decisão de 2026-11-02, que só
valia com `vermelhoNaBase`. O mecânico relata o especificador em `moduloAusente`; o controlador não
confia nele e pede `scripts/modulo-ausente.mjs`, que roda o comando, lê o erro do runner (Jest,
ts-jest TS2307, Vite/Vitest e vite-node, Node ESM e CJS, também sob `node --test`), resolve o
caminho a partir do arquivo de teste (extensões JS/TS, variantes de plataforma e `index.*`) e mede
cada candidato na worktree e na base, com conferência CRC-32 e a impressão da worktree igual à do
portão. Vale só para reprodução que falhou na carga (nenhum caso executado), em SPEC com a tabela
Unidades de trabalho do template, com import do próprio teste dentro do workspace e fora de
`node_modules`, ausente na base e na worktree e declarado na coluna Arquivos/área de uma unidade
(arquivo explícito ou pasta). Pacote externo, alias de import, módulo existente, fora das unidades,
fora do workspace, que aponta para teste, apoio, SPEC ou pendências, relato que não bate com o erro,
falha com casos executados, controle de preservação e qualquer outra infra continuam evidência
inválida, com o motivo em `tdd.execucoes[].conferenciaDoModulo`. Na validação o import ausente segue
erro. O prompt do TDD manda importar direto e não usar helper que converte módulo ausente em asserção.

## 2.0.2 (2026-12-03)

O dev-loop deixa de bloquear rodadas cuja SPEC estava certa (issue 229). O teste legado aprovado
na SPEC para um critério de **preservação** passa a provar esse critério: o operário do portão TDD
o declara em `provasLegadas[]` com o comando que roda só o arquivo e os casos, entre eles o caso
aprovado, e a prova roda e precisa sair verde em cada validação, depois do ajuste aprovado da
unidade dona. Critério de reprodução segue exigindo teste novo vermelho, legado de outro critério
ou caso não serve, um caso prova um só critério, provas sozinhas não abrem o portão e verificação
complementar do operário não conta (`prova-legada-invalida`). A coluna Caso `todos` (sozinha ou com
comentário entre parênteses) aprova o arquivo inteiro: a prova não filtra casos, lista todos os casos
que o runner executar e não convive com caso nomeado do mesmo arquivo e critério. Os arquivos de cada unidade saem da coluna
Arquivos/área por script no preflight (`spec-ids.mjs` devolve `unidades`), não do resumo do agente
que valida a SPEC; célula inválida ou ambígua bloqueia com a unidade e o motivo, IDs divergentes
bloqueiam com `unidades-divergentes` e teste legado aprovado sem a tabela do template, com
`unidades-sem-tabela`. Isso vale também para SPEC sem legados que já usa a tabela do template:
célula malformada que antes passava pelo agente agora bloqueia. ID numérico, rota dinâmica com
colchetes e tabela extra na seção seguem aceitos. SPEC sem a tabela no formato do template segue
com a extração do agente.

## 2.0.1 (2026-12-02)

O portão TDD do dev-loop vincula testes de pacotes de monorepo pnpm com o runner instalado só
no pacote: `pnpm -C <dir> exec <runner>` (ou `--dir`) roda dentro do pacote com o alvo relativo
a ele, e o portão confere `<dir>/<alvo>` contra o arquivo protegido. Diretório fora do workspace,
alvo duplo ou de outro pacote seguem recusados, assim como `--filter`.

## 2.0.0 (2026-12-01)

O Loop usa a origem aprovada para incluir na revisão acumulada os checkpoints do
Solo já integrados à branch base. Runs novos exigem registros da origem e
conferência Git antes de julgar a SPEC. Quem chamava `bridge iniciar` só com
`baseRef` precisa registrar a origem aprovada em `origemBase` para runs novos.
[Guia de migração](https://github.com/sallzzbr/hefesto-publico/blob/v7.0.0/codex/README.md#migrar-chamadas-diretas-do-bridge-para-odin-20).

**Upgrade a partir da v6.17.1 (Odin Codex 1.2.1).** Antes de atualizar, consulte o
run com `bridge.mjs proximo` no pacote original. Se retornar `aguardando`, conclua o
Loop antes do upgrade. Se já atualizou, preserve o estado e use o snapshot original,
com a versão, a revisão e os caminhos registrados. O
[guia de recuperação](https://github.com/sallzzbr/hefesto-publico/blob/v7.0.0/codex/README.md#atualizar-o-odin-com-um-loop-em-andamento)
mostra como reinstalar o pacote compatível, recuperar a mesma solicitação e
restaurar o cadastro Git ou local e a configuração dos plugins instalados.

## 1.5.0 (2026-12-01)

Odin propõe, confirma e consulta aprendizados de revisão no chat individual. Os cartões
confirmados ficam em Markdown local do workspace consumidor. O planejamento e o review
recuperam orientações pertinentes ao escopo e à mudança.

## 1.4.3 (2026-12-01)

Alinha o opt-in ao controlador nos três perfis, registra versão e despachos do run e corrige o parser de critérios compartilhado.

## 1.4.2

- A retomada do modo expresso verifica os dois gates, consulta a posição pela capa e reabre o gate correspondente ao pivô.
- O brief do arquiteto distingue a SPEC de software da SPEC-lite conforme o tipo de entrega.
- O estado da entrega, a checklist, a capa e o recibo de PR persistem no destino escolhido. Os passos de entrega usam o arquivo de pendências resolvido.

## 1.4.1

- O controlador incorpora a seleção de modelo do Claude. A execução no Codex usa as preferências do executor para o mesmo papel de mecânico.
- A cópia descartável da base lê blobs em lote e limpa a criação interrompida por sinal.
- O inventário distingue uma nota de um arquivo não rastreado e bloqueia caminhos com dois-pontos com orientação para corrigi-los.
- Arquivo que permanece acima de 400 linhas pede uma decisão na SPEC após a primeira tentativa de correção.
- O timeout da inspeção identifica o comando Git e pode ser ajustado no ambiente do executor.

## 1.4.0

- O bridge preserva a resposta original do agente e registra a fase, a chamada e a causa das recoletas.
- O medidor isola bytecode Python. Uma falha observada do processo fica registrada como mutação não medida.
- O portão atribui testes herdados ao arquivo coletado. O Loop aceita alterações aprovadas em casos de testes legados e registra os hashes.
- O Loop escala na primeira medição válida em que a troca pendente some. A revisão também escala na própria iteração se o confirmador demonstrar que a correção exige emendar um teste congelado.

## 1.3.0

- O replay preserva as lentes por risco e os contratos dos papéis remapeados. Entregas e planos podem usar issues como fonte opcional, com preflight e confirmação de escrita.

## 1.2.2

- O bridge confere os casos previstos e observados no portão TDD e na validação. A entrega usa a revisão de base aprovada e confere a branch recebida pelo PR.

## 1.2.1

- Informe em `workspaceRoot` a raiz física do projeto (`pwd -P` em shell POSIX). Um caminho diferente da raiz medida fecha a Spec. O bridge encerra a Spec se receber um inventário sem stdout válido. Antes de responder ao pedido pendente `spec:inventario`, o executor confere o histórico do próprio pedido. Recupera o stdout original, ou reserva uma única leitura se comprovar ausência de tentativa.
- No executor Codex, envie `execucaoDaCopia` fora de `resultado` na resposta ao pedido `tdd:vermelho` em cópia. O bridge usa essa observação para vincular o recibo à execução.

- Toda conferência do inventário identifica o run. No TDD em cópia da base, o executor identifica a cópia usada nos testes mesmo com hashes íntegros. O controlador confere os hashes contra o stdout de criação observado pelo executor ou contra o recibo original. O relatório registra a origem da execução e a dos hashes. Sem vínculo verificável o portão encerra antes da implementação.

- O principal confere a instrução da próxima fase com a decisão registrada. O inventário inicial exige o stdout conferido e o revisor do TDD pode ler o recibo emitido pela cópia mesmo depois da remoção.

## 1.2.0

- A lente R2 pede que o revisor siga o caminho até o efeito, confira o estado observado, interprete falhas de enumeração e confronte permissões, parsers e dados de saída com o consumidor real.
- Entregas com PR podem solicitar revisão cruzada em contexto limpo pelo default `revisao_cruzada_pre_pr`. O Log registra a base, o commit e o parecer ou a causa de indisponibilidade. As lentes do loop têm registro próprio.

## 1.1.7

- Se a primeira medição de mutação ocorrer na terceira rodada, o controlador encaminha os sobreviventes reais às unidades responsáveis em uma tentativa restrita à criação dos testes. O run volta às fases normais de verificação e registra os pedidos e as fases. Uma mudança da árvore ou uma falha de reforço encerra a tentativa com diagnóstico.
- A fase Mutar mede novamente os sobreviventes e preserva o parecer da mesma troca enquanto a impressão da árvore confere. O relatório registra em qual iteração o revisor julgou a troca. Alterações de produção exigem novo julgamento. O pedido de reforço de um sobrevivente real permanece até a morte medida.

## 1.1.6

- O portão TDD e a medição de reforço conferem qual arquivo o runner seleciona. A unidade dona do arquivo do mutante recebe o pedido de reforço. Área ambígua exige decisão com a implementação e a medição preservadas.
- Comandos passam por conferência do alvo do runner. Um script genérico do gerenciador de pacotes ou uma opção desconhecida exige declarar a invocação direta do runner e o arquivo. Unittest, Vitest, Mocha e pytest informam o código de saída do medidor. O pytest confere os arquivos medidos mesmo quando a configuração do projeto acrescenta testes. Uma falha de ambiente é associada ao comando efetivamente executado.
- A verificação manual conserva a mutação, os achados e o recibo de validação. A entrega registra a evidência por critério e revisão da árvore e pode seguir para o Step 8 na mesma árvore.

## 1.1.5

- Quando a execução da SPEC e o validador atribuem causas diferentes à falha do mesmo comando, o operário recebe as duas saídas. Uma recusa de permissão confirmada nas duas medições orienta a correção do ambiente.
- O inventário compara o conteúdo dos arquivos não rastreados com a medição feita antes do TDD. Um rascunho intacto é preservado. Um arquivo criado ou modificado durante a entrega volta para declaração e inspeção.
- No portão TDD, uma referência inequívoca por módulo do unittest admite uma correção de comando. Uma medição parcial da worktree admite uma tentativa de executar apenas os casos afetados, com conferência dos arquivos protegidos.

## 1.1.4

- Achados bloqueantes da lente de arquitetura passam por confirmação independente. O controlador confere a evidência das falhas relatadas pelo validador desde a primeira resposta.
- Quando uma unidade é interrompida, o relatório conserva as unidades já concluídas e as decisões de SPEC pendentes na mesma rodada.

## 1.1.3

- O operário recebe a régua de autoria na primeira implementação e em cada correção. O Solo e a revisão independente avaliam comportamento e custo concreto de manutenção.
- Na retomada, o TDD confere separadamente os testes da cópia da base e o apoio da worktree. Uma falha de transcrição pode ser corrigida a partir da saída original. Se um arquivo da unidade foi declarado como apoio, o controlador reconcilia a lista e continua protegendo os testes.
- Quando o tipo declarado de um teste diverge da SPEC e a correção é inequívoca, o portão permite corrigir a declaração uma vez e exige a execução independente.
- Argumentos inválidos encerram antes do primeiro agente. Validação vermelha sem diagnóstico pede a causa uma vez. Interrupções operacionais identificam a chamada ou unidade e orientam a reconciliação do trabalho já realizado.

## 1.1.2

- Dev-loop: limpeza sem mudança de comportamento do harness. Os scripts passam a importar dois módulos comuns em `skills/dev-loop/scripts/`: `crc32.mjs` (a conferência CRC-32, antes copiada em `hashes-testes.mjs` e `mutantes.mjs`) e `copia-descartavel.mjs` (git sem fsmonitor, `dentro`, `relativoSeguro`, pares de opção, escolha do diretório pai e o gitfile que bloqueia o git na cópia, antes duplicados entre `copia-base.mjs` e `mutantes.mjs`). A cópia do CRC em `harness/loop.mjs` fica, porque o script de Workflow não importa módulos, e um teste compara as duas. No harness, o caminho da SPEC e os alvos do contrato deixam de ser recalculados, a composição do agente revisor vem de uma função só e saem as guardas de forma do inventário que `inventarioUtilizavel` já tornava inalcançáveis. `inspecionar-git.mjs quality` lê `core.ignoreCase` uma vez. Duas diferenças visíveis, aprovadas pelo dono: os erros do `--pai` de `mutantes.mjs` usam o texto de `copia-base.mjs` (com a origem e a dica de ambiente), e `copia-base.mjs` aceita saída do git até 256 MB, como `mutantes.mjs` (antes falhava acima de 16 MB). Sem arg, motivo, natureza ou dependência novos.

## 1.1.1

- Dev-loop: nota do agente no inventário deixa de virar `erro` genérico. Entrada de `qualityInventory.uninspected` que não é caminho, ou mensagem de `errors` que não começa por `<caminho>: ` de um caminho de `uninspected` (fora da recusa global), passa a disparar a recoleta única da 3.0.4, na validação e nas medições `spec:inventario` e `tdd:inventario`, com a entrada recusada no prompt; na segunda falha o desfecho é `erro` com `campo`, `chamada`, `recoleta` e `acao` de run novo. O pedido da validação deixa de mandar reconciliar `uninspected`: manda copiar as duas listas como o script as emite e diz que checks `review` são do auditor e não entram em `qualityInventory` nem em `qualityExecutions`. Sem arg, motivo, natureza ou dependência novos.

## 1.1.0

- Dev-loop: fase Mutar. Nos perfis balanceado e máximo, quando a iteração fecharia verde, o harness pede ao mecânico um único comando de `mutantes.mjs medir` (script novo, só `node:`): gera até 20 mutantes determinísticos só nas linhas acrescentadas contra a base (cota por arquivo em rodízio e, dentro dele, um por linha espalhado do começo ao fim), aplica cada um numa cópia descartável da worktree, roda os comandos dos testes da SPEC e dos reforços aceitos e restaura. Sobrevivente confirmado como real vira bloqueante de natureza `mutacao` com path:linha, a troca e o pedido de caso novo em arquivo de reforço (`reforcos[]` no retorno do operário; nunca o teste da SPEC nem o apoio); o reforço só é aceito quando o mesmo mutante morre na medição seguinte pelo comando do próprio reforço (`mortoPor`) e depois é protegido por hash; até lá o sobrevivente real fica pendente, identificado pela troca e não pelo id, vai em `--prioridade` na medição seguinte e, se não reaparecer ou a medição não valer, continua bloqueando até o teto. O script limpa a cópia e o comando em andamento quando é interrompido por sinal, ignora link simbólico e binário nas linhas acrescentadas e nunca cria vínculo através de link da cópia. Equivalente fica em `mutacao.equivalentes` com o porquê; sobrevivente real no fim do teto termina `escalado`. Ambiente, controle que falha, zero candidato e evidência ruim viram `mutacao.status: "nao-medida"` com a causa, nunca "100% morto". Perfil econômico não mede.
- Dev-loop: o relatório de `verde` e `escalado` traz `paraConferir` (até três linhas, em prioridade fixa, com o comando de `inspecionar-git.mjs diff` do arquivo de produção que mais cresceu) e `numeros` (testes, mutantes mortos, amostrados e candidatos, iterações). Critérios da SPEC passam a ser escritos como Dado/Quando/Então no template e nas instruções de `entregar` e do arquiteto; SPEC antiga continua aceita.

## 1.0.4

- Dev-loop: evidência de agente com falha de formato deixa de matar o run. O harness pede o campo de novo uma vez, em chamada própria `recoleta:<campo>:<iteração>` com o que falhou no prompt, para `qualityReview` (revisor), `qualityExecutions`, `qualityInventory` e `execucoes` (operário), e só então decide. Segunda falha de `qualityReview`, `qualityExecutions` ou `qualityInventory` vira `erro` nomeando `campo`, `chamada`, `recoleta`, `detalhe` e `acao`; segunda falha de `execucoes` continua bloqueante `portao-tdd` de natureza `evidencia`. A recoleta passa pela mesma validação da resposta original e nunca dispensa a prova. O que antes só aparecia na validação passa a ser medido cedo: `spec:inventario` na fase Spec e `tdd:inventario` logo depois do portão TDD bloqueiam por filtro ou flag do git e por arquivo de texto acima de 400 linhas sem decisão em `decomposition`, antes do trabalho caro; na validação, arquivo de produção acima de 400 linhas volta como correção (origem `inventario-quality`, natureza `qualidade`). Teste ou apoio da SPEC removido e citado num check `required` volta como `testes-intactos` ou `apoio-intacto` em vez de `erro`. Sem arg novo, motivo novo, natureza nova ou dependência nova.
- Dev-loop, correções da revisão da 3.0.4: a ação da recusa por filtro manda achar o nome com `git check-attr filter` e desligar os dois drivers (`clean` e `process`, como no Git LFS); o caminho da flag `skip-worktree` ou `assume-unchanged` na ação fica inteiro mesmo com `:` ou `;`; na fase Spec, inventário só com erros por caminho pedido é recolhido em vez de aceito como recusa global; `fallbacks[].de` registra o tier da chamada que errou também na segunda recoleta da mesma validação; o bloqueante de tamanho acompanha a correção de alvo ausente; as docs deixam de prometer bloqueio por `smudge`, dizem que a segunda falha de `execucoes` é o bloqueante de evidência e devolvem as regras de decomposição ao título delas.

## 1.0.3

- Dev-loop: evidência de agente com deslize de formato ou de declaração volta como correção ou bloqueio nomeado em vez de `erro` terminal. O apoio do portão TDD passa a ser protegido por hash como os testes: apoio alterado depois do portão vira bloqueante automático (origem `apoio-intacto`, natureza `integridade-do-apoio`), e apoio com barra final, `ausente` ou `nao-regular` bloqueia o portão nomeando o caminho. `hashes-testes.mjs` devolve as sentinelas `ausente` e `nao-regular` pela linha de comando. Alvo `required` do contrato de qualidade ausente ou ignorado volta como correção (origem `inventario-quality`, natureza `funcional`). Com `core.ignoreCase=true`, `inspecionar-git.mjs quality` devolve `aliases` e o harness usa o nome canônico do git. `arquivosTocados` com barra invertida, sufixo de linha e coluna ou alias de raiz do macOS é normalizado; path de teste com sufixo `::caso` ou `:linha:coluna` é limpo; a regra P10 aceita `onde` com intervalo de linhas, crases, parênteses, vírgula ou dois-pontos; o veredito do sinal da auditoria exige `porque`; a auditoria reporta `linhasRemovidasAcumuladas` e entrega que só remove código não é auditoria cega. Sem arg novo, motivo novo ou dependência nova.

## 1.0.2

- Dev-loop: todo caminho relatado por agente vira relativo à raiz do workspace antes de ser usado. `arquivosTocados` absoluto sob a raiz deixava o inventário de qualidade vazio (`inspecionar-git.mjs quality` recusa caminho absoluto) e o run terminava em `erro` na fase Validar, antes de a falha funcional voltar ao operário. Fora da raiz, `arquivosTocados` bloqueia na fase Implementar com `motivo: "arquivos-fora-do-workspace"`, `apoio` fora da raiz bloqueia o portão TDD (antes sumia em silêncio) e a evidência de `qualityReview` é normalizada ou recusada nomeando o caminho. O erro do inventário passa a citar os erros do script e os caminhos omitidos. O pedido ao operário e a definição do agente exigem caminho relativo. Relato de arquivos que não fecha com a worktree (arquivo relatado inexistente ou ignorado, arquivo novo não relatado) volta como correção ao operário, natureza `procedimento`, em vez de `erro` terminal; arquivo não rastreado que reaparece depois da correção bloqueia com `motivo: "artefato-nao-rastreado"` e nenhum agente o apaga.

## 1.0.1

- Portão TDD do dev-loop: o pedido ao operário declara a exigência que a conferência já cobrava (o comando de cada teste cita o caminho relativo do arquivo protegido por hash) e traz exemplos por ecossistema, incluindo unittest por arquivo com -k. O bloqueio por comando sem vínculo passa a ensinar a troca do módulo pontilhado pelo caminho. A conferência não mudou: módulo pontilhado segue recusado, por decisão do dono.

## 1.0.0

- Contrato mínimo de qualidade obrigatório na SPEC: sete regras base e especialidades TypeScript, frontend e backend, com convenções, aplicabilidade e decomposição explícitas.
- Preflight canônico, comandos executados sem cache, inventário seguro e revisão independente por regra. Evidência incompleta falha fechado; issues semânticos passam por confirmação antes de retrabalho.
- Alerta de 400 linhas exige decisão de coesão, sem divisão automática. Ponytail preserva fronteiras/testabilidade e aceita justificativas verificáveis em SPEC/plano/ADR/PR, sem comentário de processo obrigatório.
- Corpus público inteiramente sintético com defeitos e controles. Sua validação de formato não equivale a avaliação comportamental com agentes.
- Mudança incompatível: SPECs antigas precisam preencher o contrato e iniciar run novo. Não reaproveitar um run iniciado com pacote anterior; versão preparada localmente, sem release ou instalação.

## 0.4.3

- Runtime do bridge: `responder` com `.lock` preexistente falha com diagnóstico (caminho do lock, execução interrompida, conferir o pid e remover manualmente) em vez do erro cru, sem remover o lock sozinho. O schema mede `minLength` e `maxLength` em pontos de código, não em unidades UTF-16.

## 0.4.2

- SPEC prepara branch local com nome e base aprovados antes da escrita, registra associação e reaproveita na implementação. Protege alterações pendentes e colisões; não autoriza commit, implementação, push ou PR. Retomada trata SPEC legada sem branch registrada.

## 0.4.1

- Entrada direta em definir preserva escolha de tier e aprovação do slug/título, uma pergunta por vez. Registra descoberta pulada sem marcar conclusão, trata evidências ausentes e mantém o protocolo próprio do expresso. Contratos nas duas distribuições e referência compartilhada alinhados.

## 0.4.0

- Skills nativas desafio e defaults, descriptions alinhadas às 43 frases e exigência de Iris para briefs. Defaults respeitam CODEX_HOME em todo o pacote.

## 0.3.1

- Isola materialização da base sem filtros Git, bloqueia descoberta de repositório, assina bytes reais e protege o reuso da validação.
- Corrige execução direta do bridge em paths com symlink e `--preserve-symlinks-main`.

- Esclarece que teste/comando com escrita de log, cache ou artefato viola somente leitura do revisor, mesmo em arquivo ignorado.

## 0.3.0 (2026-11-02)

- Sincroniza o controlador do odin 2.6.0 (revisão de contratos `2026-11-02-r8`): coluna `Tipo`
  da SPEC com `tipo-divergente`; "não" do operário medido antes de bloquear; `autorizacoesTdd`
  só no perfil `maximo`, com a citação literal em `autorizacao` e erro de Args para chave
  desconhecida; perfil normalizado (`Máximo` vale `maximo`).
- Decisão do dono de 2026-11-03: no Solo, a exceção ao portão passa para o Loop no perfil
  `maximo` (run novo com `autorizacoesTdd` e opt-in de custo registrado no Log), nunca segue no
  Solo, nem com autorrevisão pelas lentes do perfil; sem subagentes fica bloqueada no portão. Vale
  por fase, critério a critério; fases já implementadas no Solo entram no run com `baseRef` +
  `vermelhoNaBase` e a autorização só nos critérios sem vermelho. `entregar`, `dev-loop` e
  `execucao.md` dizem isso.
- Retomada sem reverter: args `baseRef` e `vermelhoNaBase` medem o vermelho numa cópia da base
  (`shared/skills/dev-loop/scripts/copia-base.mjs`), e nesse modo o "não" do operário (testes
  não prontos ou sem cobrir o critério) bloqueia com `nao-confirmado`; `inspecionar-git.mjs alteracoes [base]`
  detecta `implementacao-preexistente` e `diff <paths> [base]` mostra os commits da entrega à
  auditoria e às lentes.
- Arg `pendenciasPath`: `hashes-testes.mjs --impressao '<excluídos do diff>' '<excluídos só dos
  não rastreados>'` deixa de fora a SPEC (`validacaoFinal.excluidos`) e as pendências, só como
  não rastreadas (`validacaoFinal.excluidosNaoRastreados`); pendências rastreadas fazem o script
  recusar a impressão. Cobre o repositório inteiro e o tipo e o bit de execução dos arquivos novos.
- Validação com `natureza`; só ambiente encerra como erro `motivo: "ambiente"`. `semCriacao`,
  `criacoesSemRelato`, `buscaChamadores` e `resumoDaEscalada` passam pelo bridge.
- Relatório com `tdd.execucoes`, `tdd.declaracaoDoOperario` e `tdd.implementacaoPreexistente`.
- Decisão 13 do dono (2026-11-03), sincronizada do controlador: finding de lente leva só os campos
  do schema da revisão, com `origem: "lente"` fixada pelo controlador; validação com `verde: true`
  e falha listada não é verde (`verdeDeclaradoComFalhas` no histórico da iteração; na parada por
  ambiente, no topo do relatório de erro); no `vermelhoNaBase`, a identidade da cópia é conferida
  antes de qualquer bloqueio, e o que não confere é erro TDD: `alteracoes` medido contra a mesma
  `baseRef` (`comparadoCom`), `copiaBase.sha` igual ao sha de `alteracoes` quando ele existe e,
  com `baseRef` só hex, começando por ela, e hashes dos testes da cópia iguais aos da worktree.
  Sem o sha de `alteracoes`, só o prefixo confere, e ele não distingue commits com o mesmo
  prefixo: use o SHA completo do merge-base. Nome de ref só com hex e SHA de tag anotada resolvem
  para outro commit: passe o SHA do commit. Os casos e testes estão no CHANGELOG do odin 2.6.0; o
  replay do modo base passou a usar um sha de cópia coerente com a `baseRef`.
- Decisão 24 do dono (2026-11-03), sincronizada do controlador: `baseRef` só como SHA completo
  (40 ou 64 hex); nome de ref, tag e SHA abreviado são erro na fase Args, antes de qualquer
  pedido de trabalho, com o valor recebido e o comando do SHA. Maiúsculas viram minúsculas. Na
  base, `copiaBase.sha` e o sha de `alteracoes` são iguais à `baseRef`, e a leitura por prefixo da
  linha acima deixa de existir. `execucao.md`, `entregar` e `dev-loop` nativas mandam gravar e
  passar o SHA completo do merge-base. O replay do modo base passou a usar a `baseRef` completa:
  `replay Codex: baseRef que não é SHA completo encerra em Args sem pedir trabalho`.
- Skills nativas: a pergunta encerra o turno e fica `[pendente]` no Log; autorização registrada
  no Log se reaproveita (commit, push, PR e publicação pedem OK na sessão corrente).
- Bridge: diagnostica diretório do run existente (run ou não), pai ausente ou sem escrita; erro de
  gravação preserva código e causa e não deixa diretório órfão; ignora `__pycache__`, `*.pyc` e
  `.DS_Store` no fingerprint, mantendo a recusa de symlink com esses nomes; recusa por fonte
  alterada lista os arquivos novos, removidos e alterados e orienta reinstalar a mesma versão em
  vez de apagar à mão. O pacote odin já levava esse bridge desde o merge da 0.2.0 sem bump; esta
  linha registra a mudança.
- Dependência da `iris`: o manifesto Codex não tem campo de dependência. A skill nativa usa
  `delegar-agente` do pacote iris quando ele está disponível no ambiente.

Casos que a 0.2.0 não pegava (o controlador é a cópia byte-idêntica do Claude; os casos de
controlador estão no CHANGELOG do odin 2.6.0, com o teste de cada um):

- Autorização num run econômico ou balanceado fechava verde com uma ou duas lentes:
  `replay Codex: autorização fora do perfil máximo encerra em Args sem pedir trabalho`.
- Retomada com a implementação na worktree só seguia por rebaseline, sem vermelho medido:
  `replay Codex: retomada com vermelho na base mede na cópia e fecha verde sem continuidade`.
- Unidade que só modificava o existente escalava no teto: escada vazia com arquivos tocados era
  bloqueante, e o schema do operário não tinha como declarar `semCriacao`:
  `replay Codex: semCriacao, criacoesSemRelato e buscaChamadores passam pelo bridge, e a impressão exclui a SPEC`.
- `uv run pytest` com EPERM no cache gastava as três iterações:
  `replay Codex: falha só de ambiente encerra como erro de ambiente, e natureza fora do enum é recusada`.
- Preflight sem `tipos` e execução sem `alteracoes` eram aceitos:
  `replay Codex: o bridge impõe o schema novo do preflight (tipos) e da execução independente (alterações)`.

Guarda nova, não caso da 0.2.0: `consistência: o desfecho bloqueado cita exatamente os motivos que o
portão emite, nas duas distribuições` reprova doc que cite motivo que o controlador não emite. Foi
ela que achou, na integração do próprio porte, a citação de `divergencia-operario` que as docs
portadas traziam.

Compatibilidade: run criado pela 0.2.0 (revisão `2026-11-01-r7`) não retoma com `proximo` depois
de atualizar o pacote; abra `RUN_DIR` novo. SPEC sem coluna `Tipo` é toda de reprodução: controle
em critério próprio bloqueia com `tipo-divergente` até a SPEC aprovada ganhar a coluna com
`preservação`. Um `validacaoFinal` da 0.2.0 não confere com a impressão nova e a suíte roda uma vez.
- Decisão 19A do dono (2026-11-03): o `RUNTIME.md` ganha a seção "Perguntas ao usuário". Não se pergunta o que dá para verificar por leitura ou comando, o trabalho que não depende da resposta vem antes, a pergunta necessária é curta e completa, fecha a mensagem e encerra o turno, e nada continua executando depois dela; regra de pergunta da skill ou do contrato de domínio se soma. As skills nativas e o contrato de conversa do Odin, que já traziam a regra, não mudam. Teste que trava a instrução escrita (não o comportamento): `codex/tests/runtime-pergunta.test.mjs`, que lê o RUNTIME de cada pacote do marketplace Codex.
- Revisão da decisão 19A (2026-11-03): a regra restringe o fim do turno à pergunta direta; pela ferramenta de interação da sessão a resposta volta no mesmo turno, e nada continua executando antes de ela chegar. Sem a ressalva, a seção contradizia a linha do mesmo `RUNTIME.md` que oferece perguntar pela ferramenta de interação ou por pergunta direta, e proibia seguir depois da resposta. Caso novo por pacote em `codex/tests/runtime-pergunta.test.mjs`.

## 0.2.0 — 2026-11-01

- Sincroniza o controlador do odin 2.5.0: portão TDD com testes de reprodução e controles de preservação, comando próprio por teste e execução independente um a um. Suíte mista com reprodução vermelha e controles verdes abre o portão; evidência inválida (import, sintaxe, infraestrutura) e controle vermelho bloqueiam sem exceção; reprodução ou controle vermelho depois da implementação é bloqueante automático.
- Exceção humana (`autorizacoesTdd`) e retomada tardia (`rebaselineTdd`) entram por args de um run novo, sem editar `state.json` nem o controlador; o relatório mantém `vermelhoConfirmado` medido e registra `tdd.continuidade`.
- Reuso de validação longa por impressão da worktree (`hashes-testes.mjs --impressao`) e `validacaoFinal` no relatório verde.
- Confirmação de abstração de uso único busca os chamadores antes de responder.
- Endurecido pela revisão adversarial: comando de teste ligado ao arquivo protegido, único e numa linha; `casos` executados obrigatórios; escopo de ausência de vermelho do contrato; veto do operário só cai com exceção usada; impressão recusa submódulo, repositório aninhado e bits de índice.
- Revisão de contratos `2026-11-01-r7`: run de revisão anterior não é retomado.

## 0.1.5 — 2026-10-04

- Sinal de duplicação/abstração da auditoria em arquivo da lista de testes protegidos vira pendência (`ponytail.pendenciasEmTestesDaSpec`), sem confirmador e sem bloquear: ninguém no loop pode editar esse arquivo. Achado de lente nesses testes continua bloqueando.
- A confirmação de sinal da auditoria responde `real` e `bloqueante` em campos separados e obrigatórios. Real e não bloqueante vira pendência com o veredito registrado; campo ausente bloqueia. Finding de lente mantém a severidade da lente.
- O helper de hashes emite `<sha256>-<conferência>` e o controlador recalcula a conferência. Evidência que não confere é recolhida uma vez em solicitação própria (`tdd:hashes`, `hashes:i<N>`); duas falhas seguidas encerram como erro de evidência. Só a divergência entre duas coletas conferidas é teste alterado.
- Revisão de contratos do controlador: `2026-10-04-r6`. Run de revisão anterior não é retomado.

## 0.1.4 — 2026-09-11

- Auditor e lentes inspecionam Git sem staging; arquivos novos selecionados e stage são apresentados separadamente. A entrega confere todos os paths staged contra o escopo aprovado antes de commit, preservando conteúdo alheio.

## 0.1.3 — 2026-09-09

- Bloqueantes confirmados de duplicação/abstração continuam bloqueando enquanto reaparecem na auditoria. Mudança do cenário exige nova confirmação; refutação e desaparecimento continuam liberando.

## 0.1.2

Distribuição pública inicial no marketplace v3.18.0. Metadados apontam para o repositório público e descrevem o adaptador Codex e a herança de modelo/esforço; pacote autocontido e política nativa de modelos preservados.

## 0.1.1 — 2026-09-08

- Política Codex explícita: herança de modelo/effort, preferência OpenAI por papel e identidade efetiva separada; instruções históricas de modelo não governam esta distribuição.
- Falha operacional encerra o bridge sem fallback legado; respostas e solicitações interrompidas são preservadas para reconciliação. Achados de conteúdo mantêm os gates e tetos.

## 0.1.0 — 2026-09-06

Primeira adaptação Codex. Verificação técnica nesta etapa; avaliação comportamental e publicação seguem o plano do repositório.
