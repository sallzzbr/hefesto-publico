# Changelog — odin

## 4.0.21 (2026-12-24)

- Os pedidos do Loop citam cada referência do plugin pelo caminho absoluto. Antes o agente recebia só o nome do arquivo, não o encontrava na pasta do projeto e seguia sem a regra (issue 298).
- `autoria-de-codigo.md` reúne as regras de quem escreve o código. O operário deixa de abrir o contrato de qualidade inteiro, de 28 KB.
- No Loop, o agente principal lê só as seções que a tabela "Leitura por fase" indica. A leitura de uma entrega avulsa cai de 286 mil para 221 mil bytes, com um teste que cobra o teto. No Solo os arquivos continuam lidos inteiros.
- O ensaio do portão é obrigatório em toda SPEC nova ou alterada, com a mesma frase em todos os textos (issue 303).
- `entregar` avisa, no pedido de OK da branch, quando a base local difere da remota ou quando não deu para conferir. Por HTTP, a consulta desiste depois de 15 segundos sem resposta e não pede usuário. Nada é baixado.
- `descobrir` traz as regras e os pedidos de autorização no começo do arquivo, onde sobrevivem à compactação (issue 302).
- Os protocolos de `steps-detalhados.md` foram para o arquivo da fase que os usa, e nenhum parágrafo de instrução passa de 2.000 caracteres.
- O contrato do revisor explica o diff em partes, a lista `arquivosLidos` e o `porque` obrigatório em toda confirmação. A `entregar` aceita como vermelho, em Python, o import de módulo novo pelo nome com pontos.

## 4.0.20 (2026-12-24)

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

## 4.0.19 (2026-12-23)

- Saíram os seis comandos com nome de skill: `acompanhar`, `definir`, `descobrir`, `desenvolver`, `dev-loop` e `entregar`. O Claude Code entregava o comando no lugar da skill, e as regras dela não chegavam, nem depois de uma compactação (só `entregar` mandava ler o arquivo da skill). O que se digita não muda: `/odin:descobrir` agora abre a própria skill.
- A descrição das seis skills passa a chegar ao modelo no Claude Code, que antes via só a frase curta do comando. O Odin tende a entrar sozinho em mais pedidos, como corrigir um bug ou criar uma tela; erro de digitação e ajuste de uma linha ficam de fora. As descrições encolheram de 744 para 400 caracteres em média. Em modelo com janela de 200 mil tokens a lista de skills enche mais cedo, e parte delas pode aparecer só com o nome.
- Regras que só estavam nos comandos foram para as skills. `acompanhar` sem desafio estruturado indica `/odin:desafio` e espera a confirmação; só com o nome do desafio, faz a revisão completa. `dev-loop` segue a entrada pelo meio quando já há SPEC, trabalho em curso ou pedido de revisão. `entregar` lê o `CLAUDE.md` do projeto sozinho, antes das outras consultas, e para onde o pedido mandar.
- Os textos citam `/odin:desafio`, `/odin:spec` e `/odin:defaults` com o prefixo. Sem ele o Claude Code não reconhece o comando.

## 4.0.18 (2026-12-22)

- `dev-loop` e `entregar` foram reorganizadas para sobreviver à compactação da conversa (issue 274). O Claude Code devolve só os primeiros 5.000 tokens de cada skill, e regras críticas ficavam depois disso. Agora o arquivo principal traz ativação, portões humanos, invocação do harness, proibições e um índice que diz qual arquivo de `references/` ler em cada fase, com a ordem de reler tudo isso depois de uma compactação. As regras são as mesmas; o detalhe mudou de arquivo.
- Um teste reprova se uma instrução crítica dessas skills sair do começo do arquivo.

## 4.0.17 (2026-12-22)

- O relatório do harness mostra `não definido pelo harness (o runtime decide)` quando o step sai sem effort. Antes dizia `herdado da sessão`, o que o harness não tem como saber (issue 275).

## 4.0.16 (2026-12-21)

- O inventário de qualidade cabe na saída do agente em árvore com centenas de arquivos alterados (issue 271). Acima do limite, o helper omite o que o harness não usa e guarda as impressões dos não rastreados fora da worktree; as medições seguintes listam só os novos e os alterados. A lista de alterações do portão TDD também é resumida. Se nem assim couber, o bloqueio diz o tamanho e o limite.
- Os quatro agentes do dev-loop deixam de herdar os conectores MCP e a lista de skills da sessão, que só ocupavam contexto. Se uma entrega depende de um MCP do projeto, use `papeis` com um agente próprio.

## 4.0.15 (2026-12-19)

- O portão TDD confere a regra de `paths` que vale para cada import em tsconfig e jsconfig. Recusa destinos absolutos, ambíguos ou divergentes e preserva os aliases válidos.
- O reconhecimento da base respeita a precedência dos aliases e exclui também `.markdown` do limite de linhas. Os dois scripts funcionam quando o caminho do pacote passa por um link simbólico.

## 4.0.14 (2026-12-18)

- O agente oferece um texto para outro chat se voltar a perder a mesma restrição ou se o conflito persistir. A retomada confere fonte, efeitos e permissões. Uma omissão corrigida segue na conversa.

## 4.0.13 (2026-12-18)

- A escolha da base fica separada da autorização da branch. O expresso mantém a proposta no chat até o aceite ou pedido de rascunho em disco.
- A entrega usa o serviço permitido e respeita a interrupção após confirmar o PR, inclusive antes de gravar o Log. A retomada consulta o destino antes de completar o registro.

## 4.0.12 (2026-12-18)

- Sem uma capa, o comando `/odin:acompanhar` oferece a abertura do desafio e aguarda confirmação. A avaliação de dashboard exige entrada por entregar e indicação de Solo.
- A mensagem de ativação do dev-loop informa que vai conferir a SPEC e a autorização de custo. Antes ela anunciava aprovação mesmo quando faltava a SPEC.

## 4.0.11 (2026-12-12)

- O Loop aproveita uma SPEC indicada e distingue revisão em leitura de revisão com correção autorizada. Recupera relatos incompletos em leitura e direciona correções às unidades responsáveis. Validação, auditoria e lentes seguem globais.
- Com `orcamentoChamadas` aprovado, o Loop mede progresso por caso e cenário. O arquiteto avalia a estagnação e cada extensão da quinta rodada em diante. Um segundo redirecionamento sem avanço exige parecer independente. Sem esse orçamento, continua disponível o limite anterior com até duas rodadas extras.
- O plano usa a Iris uma vez para orientar a escolha de modelos por papel. A auditoria adaptativa compara os usos antes e depois da mudança, confirma o código privado que perdeu os consumidores na entrega e exige reexame após a correção.
- A pendência de relato sobrevive à omissão dos arquivos na rodada seguinte. Cada criação exige item, motivo e degrau inteiro de 1 a 7.

- A entrega reconhece trabalho iniciado fora do Odin e orienta a refatoração com testes de caracterização e metas verificáveis. O preflight do Loop compara a medição com a origem aprovada.
- O ensaio identifica controles de preservação sem reprodução ou exceção suficiente. O reconhecimento separa aliases conflitantes por pacote antes de sugerir o mapa global.
- Os pedidos agrupam campos idênticos dos checks quando o texto encolhe. O relatório mantém o contrato integral. O plano confere capacidades do host e as referências descrevem o piloto de aprendizados locais.

## 4.0.10 (2026-12-05)

Caminho do relato escrito a partir do pacote (issue 245). Num monorepo, um operário relatou em
`arquivosTocados` o caminho relativo ao pacote (`src/x.ts`) em vez do caminho a partir da raiz
(`apps/app/src/x.ts`). O caminho chegava cru ao inventário de qualidade, que saía 1; o mecânico
relatava essa saída em `falhas`, a conferência das falhas a tomava por validação do projeto
desconhecida e o run terminava em `erro` na Validar dizendo que nenhuma validação do projeto
correspondia ao comando, com testes e checks verdes.

- `inspecionar-git.mjs quality ... --relatados '<json>'`: só para os pedidos que vêm do relato
  (nunca alvo do contrato, teste, apoio ou SPEC), pedido que o git não conhece troca pelo único
  nome do git (base, índice ou não rastreado não ignorado) que termina em `/<pedido>`, desde que
  esse nome esteja na entrega (alterado contra a base ou novo) e não seja o arquivo de
  pendências. Pedido que existe no disco, mesmo ignorado pelo git, nunca é trocado. O nome resolvido passa pelas guardas de ancestral e de flag do índice. O par sai
  em `naRaiz`. Nenhum candidato, dois ou mais, ou o único fora da entrega: o pedido segue ausente.
- O harness marca os pedidos do relato, confere cada par de `naRaiz` (pedido marcado, nome em
  `files`, nome que termina no relatado, nome que não é o arquivo de pendências) e passa a usar o caminho a partir da raiz no relato, no
  inventário seguinte e no diff dos revisores; o par fica em
  `quality.iterations[].pathsFromRoot`. `naRaiz` malformado é `erro` nomeando o par. Nome que já existia
  não rastreado antes do run não reescreve o relato: volta como correção citando-o. Sem
  resolução, a correção ao operário lista os nomes da entrega que terminam no caminho relatado.
- Falha relatada em `falhas` cujo comando é do inventário ou do script de hashes, e não uma
  validação aprovada do projeto, não é falha do projeto: sai da conferência das falhas, fica em
  `quality.iterations[].evidenceFailures`. `verde=false` explicado só por ela pede uma recoleta
  das falhas, e só a lista vazia da recoleta vale como verde. O desfecho é o da própria evidência.
- Quando o inventário é a única falha e termina em erro, o relatório traz
  `motivo: "inventario-do-harness"`, os `caminhos` e o detalhe dizendo que validações do projeto,
  testes da SPEC e checks de qualidade passaram. Na recusa global do script, `caminhos` fica
  vazio e o detalhe traz a recusa literal com a ação dela.
- Reforço declarado a partir do pacote de um `pnpm -C <dir>` é recusado dizendo o caminho a partir
  da raiz.

## 4.0.9 (2026-12-04)

Caso novo em arquivo de teste que já existe na base. O portão já aceitava a reprodução num arquivo
de teste da base fora da tabela de testes existentes, mas nada conferia que os casos antigos dele
ficavam intactos: o arquivo era congelado já alterado, e a edição de um caso antigo apontada pela
auditoria virava só pendência, porque o filtro pulava os arquivos congelados.

- `inspecionar-git.mjs acrescimos` mede contra a `baseRef`, para cada teste da SPEC que a base
  tem, as linhas da base que faltam no arquivo atual, na mesma ordem, as acrescentadas e as marcas
  de foco ou pulo acrescentadas. CRLF, BOM, espaço no fim da linha e quebra final não contam, e
  import de uma linha que só ganhou nomes vale como o da base. As marcas se ancoram nas APIs de
  teste (`.only`, `.skip`, `.todo`, `.runIf`, `xit`, `fit`, opção `skip: true` após o nome do
  caso, `pytest.mark.skip`, `skipif`, `xfail`, `pytestmark`, `importorskip`, `__test__`,
  `load_tests`, `skipTest` e afins, e `def test_` repetido), sem contar `model.fit(` ou
  `query.skip(3)`. Cada item traz uma conferência CRC-32.
- O portão pede a medida na execução independente. Linha da base alterada, removida ou
  reordenada, ou marca acrescentada, bloqueia com `teste-da-base-alterado` antes da
  implementação. Medida ausente ou mal transcrita pede uma recoleta; sem ela, erro no TDD.
- `tdd.arquivosDaBaseComCasosNovos` lista os arquivos da base com linha acrescentada. A auditoria
  os recebe para apontar linha acrescentada que altere ou desligue um caso da base, e o apontamento
  escala com `teste-legado-editado-sem-aprovacao`. A lista vale só na auditoria; a validação segue
  tratando o arquivo como teste da SPEC.
- O prompt do portão orienta o operário: num arquivo da base, só acrescentar casos, com o
  comando isolando os novos.

Limite declarado: o script não prova que uma linha inserida no corpo de um caso antigo, ou um setup
novo, deixe esse caso intacto; esse juízo fica com a auditoria. Apoio da base (`conftest.py`,
setup do runner) não é medido, e import quebrado pelo formatador em várias linhas conta como linha
removida. A tabela de testes existentes continua fora do portão.

## 4.0.8 (2026-12-04)

Reconhecimento da base e perfil salvo no workspace. Em código existente, fatos que um script mede
com certeza eram redescobertos a cada run, ou só apareciam quando o portão bloqueava. O novo
`dev-loop/scripts/reconhecer-base.mjs` mede a base pelo git, sem executar código do projeto, e
imprime a seção `## Base existente` da SPEC:

- gerenciador de pacotes e workspaces;
- por pacote dono de um arquivo-alvo: runner, comando na forma que o portão aceita
  (`pnpm -C <pacote> exec <runner>` quando o runner é só do pacote), config do runner, aliases de
  import conferidos na fonte (já no formato de `importAliases`) e onde os testes moram;
- por arquivo-alvo: presença e linhas na base, com a regra do limite de 400 linhas;
- testes da base que importam cada alvo por caminho relativo ou alias conferido.

A seção termina numa linha de medição com o CRC-32 do texto, e o `spec-ids.mjs` reprova a seção
editada à mão, sem a linha ou duplicada. SPEC sem a seção segue válida. A `entregar` roda o
reconhecimento no Step 4a e inclui a seção na SPEC do Step 4c.

O perfil da base fica no repositório do usuário, em `local_perfil_base` (default
`docs/odin/perfil-base.md`, resolvido pela regra 7 da capa). `--salvar-perfil` imprime o arquivo
com a parte medida e preserva `Comandos validados` e `Notas`, que o dono edita; a `entregar` o
grava com OK depois das validações e ele entra no commit. Na entrega seguinte, `--perfil` compara
cada pacote com a medição nova e traz os comandos validados, com a ressalva de reconferir quando
runner, comando, config ou aliases do pacote mudaram. Ao salvar de novo, o script tira os comandos
validados desses pacotes, para a entrega seguinte não ler "confere" ao lado de um comando antigo.

O carimbo tolera o que um formatador de Markdown faz (alinhamento de tabela, forma Unicode) e a
seção termina também em quebra temática ou heading setext. Alvo com `./` ou colchetes de rota
dinâmica é aceito, como na coluna de unidades.

## 4.0.7 (2026-12-04)

Teste existente como controle de preservação. Em código existente, o portão pedia controle novo
para comportamento que a suíte do repositório já protege. Agora o operário pode declarar em
`testes[]`, como controle de `preservacao` do critério, um arquivo de teste que já existe na base,
com o comando que o roda e os casos que ele executa, sem editar nem copiar o arquivo.

O arquivo roda verde no portão, fica congelado por hash e roda em cada validação como qualquer
teste da SPEC. O relatório o marca com `controleLegado: true` em `tdd.preservacoes` quando a medida
git que o portão já coleta (`inspecionar-git.mjs alteracoes` contra a `baseRef`) não o lista entre
os alterados nem entre os adicionados; não há chamada nova. Controle acrescentado a um teste
existente ou em arquivo novo segue como antes, sem marca nem bloqueio, e o arquivo continua na
revisão (intacto, o diff é vazio). A regra canônica do portão e o template da SPEC registram que o
teste existente intacto serve de controle.

## 4.0.6 (2026-12-03)

Ensaio do portão. Em código existente, o run costumava parar num bloqueio por vez: corrigido um,
o run seguinte achava o próximo, e cada volta custava a fase de TDD inteira. O dev-loop passa a
aceitar `ensaio` nos args, que roda só o que não depende da implementação e devolve todos os
bloqueios de uma vez, cada um com a sua ação.

`ensaio: true` cobre a Spec: preflight da SPEC, inventário de linhas (arquivo acima do limite sem
decisão, teste legado ausente na base) e, quando a SPEC declara `importAliases`, a conferência de
cada alias na base. `ensaio: { testes, provasLegadas?, apoio? }` recebe a declaração que o TDD
faria e passa também pelas guardas do portão sobre ela: forma de cada teste e comando, critério
desconhecido, comando repetido ou inseguro, vínculo do teste com o critério, prova legada, apoio
fora do workspace ou dentro de uma unidade. O ensaio não chama operário nem revisão, não roda
teste, não prova vermelho e nunca abre o portão; o run real repete todas as verificações.

O ensaio usa o mesmo código do run: a guarda que no run devolve o bloqueio, no ensaio o anota,
tira o item recusado e segue. Onde o run tentaria uma emenda ou uma recoleta com o operário (o
unittest pontilhado, tipos divergentes, apoio em unidade com rebaseline), o ensaio só anota o
bloqueio. O relatório ganha `ensaio: { pronto, bloqueios, aliases }`, com status `ensaiado` quando
nada bloqueia. A suíte compara ensaio e run para cada defeito isolado: mesma ação, mesmo motivo.
Só a ausência de `ensaio` ou `false` é run real; `null` é erro de Args, e erro de Args também volta
com o campo `ensaio`. Limites declarados: item recusado sai da lista, então a conferência que o
compararia com outro (comando ou caso repetido) aparece no ensaio seguinte; o tipo do critério
continua contando o teste recusado. O alias é conferido na fonte sem o escopo do diretório, que o
portão ainda cobra.

`modulo-ausente.mjs --conferir-aliases '<json>' <baseRef>` confere os aliases declarados sem
exigir teste vermelho, com a mesma leitura de fonte do `--aliases`; a saída leva um CRC que o
harness recalcula, e transcrição divergente vira bloqueio `aliases-sem-conferencia`.

## 4.0.5 (2026-12-03)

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

## 4.0.4 (2026-12-03)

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

## 4.0.3 (2026-12-03)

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

## 4.0.2 (2026-12-03)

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

## 4.0.1 (2026-12-02)

O portão TDD do dev-loop vincula testes de pacotes de monorepo pnpm com o runner instalado só
no pacote: `pnpm -C <dir> exec <runner>` (ou `--dir`) roda dentro do pacote com o alvo relativo
a ele, e o portão confere `<dir>/<alvo>` contra o arquivo protegido. Diretório fora do workspace,
alvo duplo ou de outro pacote seguem recusados, assim como `--filter`.

## 4.0.0 (2026-12-01)

O Loop usa a origem aprovada da entrega para a cópia de reprodução e a revisão
acumulada, mesmo quando o alvo do PR já incorporou um checkpoint do Solo. Runs
novos exigem registros da origem. O preflight verifica a branch ativa e o histórico.
Integrações que passavam só `baseRef` devem preencher `origemBase` com os SHAs
aprovados conforme a [migração do Workflow](https://github.com/sallzzbr/hefesto-publico/blob/v7.0.0/plugins/odin/README.md#migrar-chamadas-diretas-do-workflow-para-odin-40).

## 3.5.1 (2026-12-01)

Completa o formato dos graders dos 46 cenários de roteamento para o runner Claude.

## 3.5.0 (2026-12-01)

Odin propõe, confirma e consulta aprendizados de revisão no chat individual. Os cartões
confirmados ficam em Markdown local do workspace consumidor. O planejamento e o review
recuperam orientações pertinentes ao escopo e à mudança.

## 3.4.3 (2026-12-01)

Estima e mede despachos do dev-loop, identifica o harness pelo conteúdo, confere a instalação e aceita separadores curtos na tabela de critérios.

> Histórico anterior à 2.4.6 vive nos commits do repositório privado; o espelho público nasce
> com histórico fresco a cada release, e este arquivo é o que sobrevive à travessia.

## 3.4.2

- A retomada do modo expresso verifica os dois gates, consulta a posição pela capa e reabre o gate correspondente ao pivô.
- O brief do arquiteto distingue a SPEC de software da SPEC-lite conforme o tipo de entrega.
- O estado da entrega, a checklist, a capa e o recibo de PR persistem no destino escolhido. Os passos de entrega usam o arquivo de pendências resolvido.

## 3.4.1

- O mecânico usa Sonnet por padrão nos perfis Balanceado e Máximo. O Econômico usa Haiku.
- A cópia descartável da base lê blobs em lote e limpa a criação interrompida por sinal.
- O inventário distingue uma nota de um arquivo não rastreado e bloqueia caminhos com dois-pontos com orientação para corrigi-los.
- Arquivo que permanece acima de 400 linhas pede uma decisão na SPEC após a primeira tentativa de correção.
- O timeout da inspeção identifica o comando Git e pode ser ajustado no ambiente do executor.

## 3.4.0

- O recibo pytest registra o arquivo em que o caso foi coletado, inclusive para testes herdados.
- A mutação isola o cache Python de cada execução e preserva a validação quando o processo de medição falha.
- A SPEC permite autorizar alterações de expectativas em testes existentes. A validação registra os hashes e encaminha conflitos fora da lista ao responsável.
- O Loop escala na primeira medição válida em que a troca pendente some. A revisão também escala na própria iteração se o confirmador demonstrar que a correção exige emendar um teste congelado.

## 3.3.0

- O Balanceado escolhe a segunda lente pelo risco. O Loop aceita tipos alternativos com contrato do papel. Entregas e planos admitem issues por opt-in, com preflight, vínculo e autorização por escrita ou lote.

## 3.2.2

- O portão TDD e a validação conferem os nomes completos e o resultado dos casos de cada critério, inclusive parâmetros. Seleções divergentes exigem uma nova medição isolada.
- A entrega cria a branch a partir do SHA local aprovado. O push e a abertura do PR usam a branch registrada na SPEC, inclusive em forks.

## 3.2.1

- Informe em `workspaceRoot` a raiz física do projeto (`pwd -P` em shell POSIX). Um caminho diferente da raiz medida fecha a Spec. Se o stdout de `spec:inventario` não conferir, a fase encerra. O principal consulta o histórico do pedido. Com o stdout original recuperado ou com uma única leitura após comprovar ausência de tentativa, pode retomar o mesmo run.
- No Workflow Claude, a primeira passagem do TDD com `vermelhoNaBase` para após a medição na cópia. Confira os eventos originais e retome o mesmo run com `resumeFromRunId` e `vinculoExecucaoTdd`.

- Toda conferência do inventário identifica o run. No TDD em cópia da base, o executor identifica a cópia usada nos testes mesmo com hashes íntegros. O controlador confere os hashes contra o stdout de criação observado pelo executor ou contra o recibo original. O relatório registra a origem da execução e a dos hashes. Sem vínculo verificável o portão encerra antes da implementação.

- O principal confere a instrução da próxima fase com a decisão registrada. O inventário inicial exige o stdout conferido e o revisor do TDD pode ler o recibo emitido pela cópia mesmo depois da remoção.

## 3.2.0

- A lente R2 pede que o revisor siga o caminho até o efeito, confira o estado observado, interprete falhas de enumeração e confronte permissões, parsers e dados de saída com o consumidor real.
- Entregas com PR podem solicitar revisão cruzada em contexto limpo pelo default `revisao_cruzada_pre_pr`. O Log registra a base, o commit e o parecer ou a causa de indisponibilidade. As lentes do loop têm registro próprio.

## 3.1.7

- Se a primeira medição de mutação ocorrer na terceira rodada, o controlador encaminha os sobreviventes reais às unidades responsáveis em uma tentativa restrita à criação dos testes. O run volta às fases normais de verificação e registra os pedidos e as fases. Uma mudança da árvore ou uma falha de reforço encerra a tentativa com diagnóstico.
- A fase Mutar mede novamente os sobreviventes e preserva o parecer da mesma troca enquanto a impressão da árvore confere. O relatório registra em qual iteração o revisor julgou a troca. Alterações de produção exigem novo julgamento. O pedido de reforço de um sobrevivente real permanece até a morte medida.

## 3.1.6

- O portão TDD e a medição de reforço conferem qual arquivo o runner seleciona. A unidade dona do arquivo do mutante recebe o pedido de reforço. Área ambígua exige decisão com a implementação e a medição preservadas.
- Comandos passam por conferência do alvo do runner. Um script genérico do gerenciador de pacotes ou uma opção desconhecida exige declarar a invocação direta do runner e o arquivo. Unittest, Vitest, Mocha e pytest informam o código de saída do medidor. O pytest confere os arquivos medidos mesmo quando a configuração do projeto acrescenta testes. Uma falha de ambiente é associada ao comando efetivamente executado.
- A verificação manual conserva a mutação, os achados e o recibo de validação. A entrega registra a evidência por critério e revisão da árvore e pode seguir para o Step 8 na mesma árvore.

## 3.1.5

- Quando a execução da SPEC e o validador atribuem causas diferentes à falha do mesmo comando, o operário recebe as duas saídas. Uma recusa de permissão confirmada nas duas medições orienta a correção do ambiente.
- O inventário compara o conteúdo dos arquivos não rastreados com a medição feita antes do TDD. Um rascunho intacto é preservado. Um arquivo criado ou modificado durante a entrega volta para declaração e inspeção.
- No portão TDD, uma referência inequívoca por módulo do unittest admite uma correção de comando. Uma medição parcial da worktree admite uma tentativa de executar apenas os casos afetados, com conferência dos arquivos protegidos.

## 3.1.4

- Achados bloqueantes da lente de arquitetura passam por outro revisor, que verifica a existência e o impacto antes de pedir correção.
- Uma falha relatada pelo validador precisa indicar o comando executado e a saída observada. Quando os testes e as demais medições passam, o controlador pede a evidência ausente uma vez.

## 3.1.3

- O operário recebe a régua de autoria na primeira implementação e em cada correção. O Solo e a revisão independente avaliam comportamento e custo concreto de manutenção.
- Na retomada, o TDD confere separadamente os testes da cópia da base e o apoio da worktree. Uma falha de transcrição pode ser corrigida a partir da saída original. Se um arquivo da unidade foi declarado como apoio, o controlador reconcilia a lista e continua protegendo os testes.
- Quando o tipo declarado de um teste diverge da SPEC e a correção é inequívoca, o portão permite corrigir a declaração uma vez e exige a execução independente.
- Argumentos inválidos encerram antes do primeiro agente. Validação vermelha sem diagnóstico pede a causa uma vez. Interrupções operacionais identificam a chamada ou unidade e orientam a reconciliação do trabalho já realizado.

## 3.1.2

- Dev-loop: limpeza sem mudança de comportamento do harness. Os scripts passam a importar dois módulos comuns em `skills/dev-loop/scripts/`: `crc32.mjs` (a conferência CRC-32, antes copiada em `hashes-testes.mjs` e `mutantes.mjs`) e `copia-descartavel.mjs` (git sem fsmonitor, `dentro`, `relativoSeguro`, pares de opção, escolha do diretório pai e o gitfile que bloqueia o git na cópia, antes duplicados entre `copia-base.mjs` e `mutantes.mjs`). A cópia do CRC em `harness/loop.mjs` fica, porque o script de Workflow não importa módulos, e um teste compara as duas. No harness, o caminho da SPEC e os alvos do contrato deixam de ser recalculados, a composição do agente revisor vem de uma função só e saem as guardas de forma do inventário que `inventarioUtilizavel` já tornava inalcançáveis. `inspecionar-git.mjs quality` lê `core.ignoreCase` uma vez. Duas diferenças visíveis, aprovadas pelo dono: os erros do `--pai` de `mutantes.mjs` usam o texto de `copia-base.mjs` (com a origem e a dica de ambiente), e `copia-base.mjs` aceita saída do git até 256 MB, como `mutantes.mjs` (antes falhava acima de 16 MB). Sem arg, motivo, natureza ou dependência novos.

## 3.1.1

- Dev-loop: nota do agente no inventário deixa de virar `erro` genérico. Entrada de `qualityInventory.uninspected` que não é caminho, ou mensagem de `errors` que não começa por `<caminho>: ` de um caminho de `uninspected` (fora da recusa global), passa a disparar a recoleta única da 3.0.4, na validação e nas medições `spec:inventario` e `tdd:inventario`, com a entrada recusada no prompt; na segunda falha o desfecho é `erro` com `campo`, `chamada`, `recoleta` e `acao` de run novo. O pedido da validação deixa de mandar reconciliar `uninspected`: manda copiar as duas listas como o script as emite e diz que checks `review` são do auditor e não entram em `qualityInventory` nem em `qualityExecutions`. Sem arg, motivo, natureza ou dependência novos.

## 3.1.0

- Dev-loop: fase Mutar. Nos perfis balanceado e máximo, quando a iteração fecharia verde, o harness pede ao mecânico um único comando de `mutantes.mjs medir` (script novo, só `node:`): gera até 20 mutantes determinísticos só nas linhas acrescentadas contra a base (cota por arquivo em rodízio e, dentro dele, um por linha espalhado do começo ao fim), aplica cada um numa cópia descartável da worktree, roda os comandos dos testes da SPEC e dos reforços aceitos e restaura. Sobrevivente confirmado como real vira bloqueante de natureza `mutacao` com path:linha, a troca e o pedido de caso novo em arquivo de reforço (`reforcos[]` no retorno do operário; nunca o teste da SPEC nem o apoio); o reforço só é aceito quando o mesmo mutante morre na medição seguinte pelo comando do próprio reforço (`mortoPor`) e depois é protegido por hash; até lá o sobrevivente real fica pendente, identificado pela troca e não pelo id, vai em `--prioridade` na medição seguinte e, se não reaparecer ou a medição não valer, continua bloqueando até o teto. O script limpa a cópia e o comando em andamento quando é interrompido por sinal, ignora link simbólico e binário nas linhas acrescentadas e nunca cria vínculo através de link da cópia. Equivalente fica em `mutacao.equivalentes` com o porquê; sobrevivente real no fim do teto termina `escalado`. Ambiente, controle que falha, zero candidato e evidência ruim viram `mutacao.status: "nao-medida"` com a causa, nunca "100% morto". Perfil econômico não mede.
- Dev-loop: o relatório de `verde` e `escalado` traz `paraConferir` (até três linhas, em prioridade fixa, com o comando de `inspecionar-git.mjs diff` do arquivo de produção que mais cresceu) e `numeros` (testes, mutantes mortos, amostrados e candidatos, iterações). Critérios da SPEC passam a ser escritos como Dado/Quando/Então no template e nas instruções de `entregar` e do arquiteto; SPEC antiga continua aceita.

## 3.0.4

- Dev-loop: evidência de agente com falha de formato deixa de matar o run. O harness pede o campo de novo uma vez, em chamada própria `recoleta:<campo>:<iteração>` com o que falhou no prompt, para `qualityReview` (revisor), `qualityExecutions`, `qualityInventory` e `execucoes` (operário), e só então decide. Segunda falha de `qualityReview`, `qualityExecutions` ou `qualityInventory` vira `erro` nomeando `campo`, `chamada`, `recoleta`, `detalhe` e `acao`; segunda falha de `execucoes` continua bloqueante `portao-tdd` de natureza `evidencia`. A recoleta passa pela mesma validação da resposta original e nunca dispensa a prova. O que antes só aparecia na validação passa a ser medido cedo: `spec:inventario` na fase Spec e `tdd:inventario` logo depois do portão TDD bloqueiam por filtro ou flag do git e por arquivo de texto acima de 400 linhas sem decisão em `decomposition`, antes do trabalho caro; na validação, arquivo de produção acima de 400 linhas volta como correção (origem `inventario-quality`, natureza `qualidade`). Teste ou apoio da SPEC removido e citado num check `required` volta como `testes-intactos` ou `apoio-intacto` em vez de `erro`. Sem arg novo, motivo novo, natureza nova ou dependência nova.
- Dev-loop, correções da revisão da 3.0.4: a ação da recusa por filtro manda achar o nome com `git check-attr filter` e desligar os dois drivers (`clean` e `process`, como no Git LFS); o caminho da flag `skip-worktree` ou `assume-unchanged` na ação fica inteiro mesmo com `:` ou `;`; na fase Spec, inventário só com erros por caminho pedido é recolhido em vez de aceito como recusa global; `fallbacks[].de` registra o tier da chamada que errou também na segunda recoleta da mesma validação; o bloqueante de tamanho acompanha a correção de alvo ausente; as docs deixam de prometer bloqueio por `smudge`, dizem que a segunda falha de `execucoes` é o bloqueante de evidência e devolvem as regras de decomposição ao título delas.

## 3.0.3

- Dev-loop: evidência de agente com deslize de formato ou de declaração volta como correção ou bloqueio nomeado em vez de `erro` terminal. O apoio do portão TDD passa a ser protegido por hash como os testes: apoio alterado depois do portão vira bloqueante automático (origem `apoio-intacto`, natureza `integridade-do-apoio`), e apoio com barra final, `ausente` ou `nao-regular` bloqueia o portão nomeando o caminho. `hashes-testes.mjs` devolve as sentinelas `ausente` e `nao-regular` pela linha de comando. Alvo `required` do contrato de qualidade ausente ou ignorado volta como correção (origem `inventario-quality`, natureza `funcional`). Com `core.ignoreCase=true`, `inspecionar-git.mjs quality` devolve `aliases` e o harness usa o nome canônico do git. `arquivosTocados` com barra invertida, sufixo de linha e coluna ou alias de raiz do macOS é normalizado; path de teste com sufixo `::caso` ou `:linha:coluna` é limpo; a regra P10 aceita `onde` com intervalo de linhas, crases, parênteses, vírgula ou dois-pontos; o veredito do sinal da auditoria exige `porque`; a auditoria reporta `linhasRemovidasAcumuladas` e entrega que só remove código não é auditoria cega. Sem arg novo, motivo novo ou dependência nova.

## 3.0.2

- Dev-loop: todo caminho relatado por agente vira relativo à raiz do workspace antes de ser usado. `arquivosTocados` absoluto sob a raiz deixava o inventário de qualidade vazio (`inspecionar-git.mjs quality` recusa caminho absoluto) e o run terminava em `erro` na fase Validar, antes de a falha funcional voltar ao operário. Fora da raiz, `arquivosTocados` bloqueia na fase Implementar com `motivo: "arquivos-fora-do-workspace"`, `apoio` fora da raiz bloqueia o portão TDD (antes sumia em silêncio) e a evidência de `qualityReview` é normalizada ou recusada nomeando o caminho. O erro do inventário passa a citar os erros do script e os caminhos omitidos. O pedido ao operário e a definição do agente exigem caminho relativo. Relato de arquivos que não fecha com a worktree (arquivo relatado inexistente ou ignorado, arquivo novo não relatado) volta como correção ao operário, natureza `procedimento`, em vez de `erro` terminal; arquivo não rastreado que reaparece depois da correção bloqueia com `motivo: "artefato-nao-rastreado"` e nenhum agente o apaga.

## 3.0.1

- Portão TDD do dev-loop: o pedido ao operário declara a exigência que a conferência já cobrava (o comando de cada teste cita o caminho relativo do arquivo protegido por hash) e traz exemplos por ecossistema, incluindo unittest por arquivo com -k. O bloqueio por comando sem vínculo passa a ensinar a troca do módulo pontilhado pelo caminho. A conferência não mudou: módulo pontilhado segue recusado, por decisão do dono.

## 3.0.0

- Contrato mínimo de qualidade obrigatório na SPEC: sete regras base e especialidades TypeScript, frontend e backend, com convenções, aplicabilidade e decomposição explícitas.
- Preflight canônico, comandos executados sem cache, inventário seguro e revisão independente por regra. Evidência incompleta falha fechado; issues semânticos passam por confirmação antes de retrabalho.
- Alerta de 400 linhas exige decisão de coesão, sem divisão automática. Ponytail preserva fronteiras/testabilidade e aceita justificativas verificáveis em SPEC/plano/ADR/PR, sem comentário de processo obrigatório.
- Corpus público inteiramente sintético com defeitos e controles. Sua validação de formato não equivale a avaliação comportamental com agentes.
- Mudança incompatível: SPECs antigas precisam preencher o contrato e iniciar run novo. Não reaproveitar um run iniciado com pacote anterior; versão preparada localmente, sem release ou instalação.

## 2.6.3

- SPEC prepara branch local com nome e base aprovados antes da escrita, registra associação e reaproveita na implementação. Protege alterações pendentes e colisões; não autoriza commit, implementação, push ou PR. Retomada trata SPEC legada sem branch registrada.

## 2.6.2

- Entrada direta em definir preserva escolha de tier e aprovação do slug/título, uma pergunta por vez. Registra descoberta pulada sem marcar conclusão, trata evidências ausentes e mantém o protocolo próprio do expresso. Contratos nas duas distribuições e referência compartilhada alinhados.

## 2.6.1

- Isola materialização da base sem filtros Git, bloqueia descoberta de repositório, assina bytes reais e protege o reuso da validação.

- Esclarece que teste/comando com escrita de log, cache ou artefato viola somente leitura do revisor, mesmo em arquivo ignorado.

## 2.6.0 (2026-11-02)

Porte, por cima da 2.5.0, do que a implementação paralela da 2.5 pegava e esta não. Onde as duas
faziam a mesma coisa, ficou a 2.5.0. Revisão de contratos do harness: `2026-11-02-r8`.

- **Tipo do critério vem da SPEC.** Coluna `Tipo` (`reprodução` | `preservação`), lida pelo
  `spec-ids.mjs`; teste que contradiz o Tipo bloqueia com `tipo-divergente` antes de medir.
- **O "não" do operário não dispensa a medição.** Com testes, a execução independente roda antes
  e o motivo é o medido, com `tdd`; `nao-confirmado` só quando nada medido explica o "não". Com
  exceção ou rebaseline, o "não" vale para os critérios fora do escopo coberto.
- **Exceção humana exige perfil `maximo`** (decisão do dono, 2026-11-02): `autorizacoesTdd` com
  qualquer item em outro perfil efetivo é erro na fase Args, antes de qualquer agente. Cada
  autorização exige `autorizacao`, a frase literal do dono. Chave desconhecida em
  `autorizacoesTdd` ou `rebaselineTdd` é erro de Args. `rebaselineTdd` não exige perfil máximo.
- **No Solo, a exceção passa para o Loop no perfil máximo** (decisão do dono, 2026-11-03): sem
  nenhuma reprodução vermelha, a entrega nunca segue no Solo; vai para o `dev-loop` no perfil
  `maximo`, em run novo com `autorizacoesTdd` e opt-in de custo registrado no Log, ou fica
  bloqueada no portão (também sem harness multi-agente, e o fallback sequencial não aplica a
  exceção). Vale por fase, critério a critério; fases já implementadas no Solo entram no run como
  implementação anterior, com `baseRef` + `vermelhoNaBase` e a autorização só nos critérios sem
  vermelho. Regra canônica em `escada-ponytail.md`; `entregar`, `dev-loop` e `spec-template.md`
  remetem a ela.
- **Perfil normalizado**: `Máximo` vale `maximo`; perfil desconhecido é erro de Args.
- **Retomada sem reverter.** Args `baseRef` (SHA do merge-base) e `vermelhoNaBase`: o vermelho é
  medido numa cópia descartável da base (`scripts/copia-base.mjs`); teste que falha na cópia por
  import de módulo que a entrega cria conta como vermelho válido. Nesse modo o prompt define
  `vermelhoConfirmado` só como "testes prontos e cobrindo os critérios", e o "não" do operário
  bloqueia com `nao-confirmado` depois da medição. `inspecionar-git.mjs
  alteracoes [base]` detecta implementação anterior ao portão (`implementacao-preexistente`), e
  `diff <paths> [base]` mostra a auditoria e as lentes contra a base, inclusive commits.
- **Reuso de validação no fluxo documentado.** Arg `pendenciasPath`; `hashes-testes.mjs
  --impressao '<excluídos do diff>' '<excluídos só dos não rastreados>'` deixa de fora a SPEC (do
  diff) e as pendências (só dos não rastreados); as listas entram no hash e voltam em
  `validacaoFinal.excluidos` e `validacaoFinal.excluidosNaoRastreados`. Pendências rastreadas,
  symlink ou diretório fazem o script recusar a impressão, e um `pendenciasPath` que a base já
  tem conta como implementação anterior. A impressão cobre o repositório inteiro com cwd em
  subdiretório e inclui o tipo e o bit de execução dos arquivos novos.
- **Ambiente separado de funcional.** Falha de validação traz `natureza` e `evidencia`; só
  ambiente encerra como erro `motivo: "ambiente"` na fase Validar, sem mexer em código.
- **Escada e revisão.** `semCriacao` para unidade que só modifica; `criacoesSemRelato` na
  auditoria; `resumoDaEscalada` por natureza; `buscaChamadores` e recontagem de afirmação
  mecânica pelas lentes e pelo confirmador.
- **Relatório.** `tdd.execucoes`, `tdd.declaracaoDoOperario`, `tdd.implementacaoPreexistente`,
  `tdd.modo`/`baseRef`/`copia` e `modelos.nota` (modelo pedido, não observado); `tdd` também no
  erro de hashes da base.
- **Conversa e entregar.** Pergunta encerra a vez e fica `[pendente]` no Log; autorização
  registrada se reaproveita (nunca para commit, push, PR ou publicação); Step 3 usa a branch
  detectada; Step 8 é mecânico e reaproveita a validação do loop pela impressão.
- **Depende da `iris`.** O `plugin.json` declara `"dependencies": ["iris"]`: o planner monta o
  brief do arquiteto com `iris:delegar-agente`. Instalar `odin@hefesto` instala também
  `iris@hefesto`, e desativar a `iris` desativa o odin na próxima carga de plugins.

Casos que a 2.5.0 do master não pegava:

- Controle verde num critério que a SPEC aprova como mudança abria o portão e fechava verde:
  `pt1: controle verde num critério que a SPEC diz ser de reprodução bloqueia como tipo divergente, antes de medir`.
- `tests/a.test.js` e `./tests/a.test.js` contavam como comandos distintos, e um exit decidia dois
  testes: `pt3: variante trivial do mesmo comando (./ ou espaços) conta como comando repetido, antes de medir`.
- O "não" do operário com testes escritos saía sem medir, sem relatório e com quatro hipóteses:
  `pt4: operário diz não e a medição acha reprodução verde: o motivo é o medido, com relatório`.
- Exceção sobre C2 desligava o "não" do operário sobre C1:
  `re5: exceção ou rebaseline que cobre C2 não desliga o "não" do operário sobre C1`.
- Autorização num run econômico ou balanceado fechava verde com uma ou duas lentes:
  `re1: autorização em perfil econômico ou balanceado é erro de args antes de qualquer agente`.
- Autorização sem a fala do dono e chave com typo passavam caladas (typo em `validacaoAnterior`
  repetia a suíte): `C1f: autorização malformada é erro de args antes de qualquer agente` e
  `ar3: chave desconhecida no rebaseline ou na validação anterior é erro de args, nomeando o campo`.
- `perfil: "Máximo"` rodava o econômico e `"constructor"` lançava TypeError na revisão:
  `ar1: perfil com acento ou caixa é normalizado e roda as três lentes do máximo`.
- Reprodução verde com `src/a.js` já alterado saía como critério atendido, e a ação levava a
  reverter: `re7: reprodução verde com arquivo de produção alterado antes do portão é implementação preexistente, sem reverter`.
- Retomada com rebaseline e teste que não exercita o critério passava sem vermelho em lugar
  nenhum: `re9: retomada com vermelho na base mede numa cópia, fecha verde sem continuidade e sem pedir reversão`
  e `re9: reprodução verde na base não é coberta por rebaseline: lá a implementação não existe`.
- `baseRef: "--upload-pack=x"`, `"a..b"` ou `42` eram aceitos e ignorados:
  `re12: baseRef malformada é erro de args antes de qualquer agente`.
- Checkpoint do Solo commitado e depois Loop: a revisão não via o commit:
  `re13: Git real: com baseRef, a receita da revisão mostra a implementação já commitada que contra HEAD some`
  e `diff com base mostra implementação já commitada que o diff contra HEAD esconde`.
- Gravar o Log na SPEC ou criar as pendências mudava a impressão e o reuso nunca conferia:
  `vr5: Git real: gravar o Log na SPEC e as pendências entre os runs não impede o reuso; mudar código ou trocar a lista impede`.
- Com cwd em `apps/web`, um `libs/nova.js` novo deixava a impressão igual:
  `cwd num subdiretório (monorepo): mudança fora dele muda a impressão, e o excluído é relativo ao cwd`.
- `chmod +x` num arquivo novo, ou symlink novo com os bytes de um arquivo, não mudava a impressão:
  `bit de execução de arquivo novo muda a impressão, e voltar o modo restaura` e
  `symlink novo: troca de alvo muda, link quebrado tem impressão, e link não colide com arquivo de mesmos bytes`.
- `uv run pytest` com EPERM no cache gastava as três iterações devolvendo "Permission denied" como
  correção: `vr2: falha só de ambiente com os testes da SPEC verdes encerra na iteração 1, sem devolver correção nem revisar`.
- Unidade que só corrigia um README escalava no teto por "relato de escada ausente":
  `er1: unidade que só modifica o existente declara semCriacao e fecha verde, com o rastro na escada`.
- O escalado não dizia que só faltava relato com a validação verde:
  `er3: escalada com validação verde e só relato de escada pendente diz isso no resumo, sem virar verde`.
- "Uso único" afirmado sem contar chamadores:
  `er6: a auditoria busca os chamadores antes de afirmar uso único, e o confirmador recebe a busca como alegação`.
- O erro de hashes da base perdia o portão medido:
  `pt6: base de hashes que não confere nem na recoleta sai com o relatório do que foi medido`.
- O relatório apresentava o modelo pedido como efetivo:
  `ar5: a nota de modelo pedido acompanha também o desfecho de erro`.
- Pergunta feita no meio da mensagem e o agente seguia executando (o teste trava a instrução nas
  docs, não o comportamento do agente):
  `contrato de conversa: a pergunta encerra a vez e fica registrada como [pendente] antes de ser feita`.
- O Step 8 repetia a suíte longa que o loop acabara de rodar na mesma árvore (o teste trava a
  instrução; a impressão que permite o reuso tem os casos `vr5` contra Git real):
  `Step 8 reaproveita a validação verde do loop pela impressão com a mesma exclusão`.
- HOME efêmero fazia a entregar perguntar e gravar os defaults a cada sessão (o teste trava a
  instrução nas docs):
  `nenhuma doc do odin manda perguntar só porque o arquivo de defaults falta`.
- Um fsmonitor que perde evento escondia arquivo rastreado alterado da impressão, e a suíte longa
  seria reaproveitada sobre código mudado (já valia no master; o script agora fixa
  `core.fsmonitor=false`, como os outros dois):
  `fsmonitor que perde evento não esconde arquivo rastreado alterado da impressão`.
- Doc que cita arg, motivo ou modo de script que o código não tem (ou omite um que ele aceita):
  os casos `consistência: ...` de `tests/consistencia-args-docs.test.mjs`.
- Finding de lente com `origem: "auditoria-ponytail"` forjado ganhava a pergunta de severidade, e
  "real, não bloqueante" virava pendência em vez de retrabalho; com `sinal: "P11"` forjado, o
  prompt do confirmador recebia as instruções de uso único. O controlador copia só os campos do
  schema da revisão e fixa `origem: "lente"` (decisão 13 do dono, 2026-11-03):
  `d13: finding de lente com origem da auditoria forjado continua bloqueante e o confirmador não recebe a pergunta da auditoria`
  (e a variante `origem e sinal P11 com busca`) e
  `d13: controle: na mesma iteração o sinal plausível da auditoria ganha a pergunta de severidade e o forjado da lente não`.
- Validação com `verde: true` e falha listada fechava o run verde. Agora é não verde, segue o
  fluxo de falha (inclusive a parada por ambiente) e grava `verdeDeclaradoComFalhas` no
  histórico da iteração; na parada por ambiente, que sai antes de a iteração entrar no
  histórico, a marca fica no topo do relatório de erro (decisão 13):
  `d13: validação com verde=true e falha funcional listada não fecha verde: escala no teto com validacaoVerde false`
  e `d13: verde=true com todas as falhas de ambiente cai na saída por ambiente, como verde=false`.

Correção do porte (decisão 13, furo 1; o master não tinha `buscaChamadores` nem o prompt do
sinal `P1-P7`): `buscaChamadores` e `sinal: "P1-P7"` trazidos pela lente montavam o prompt do
confirmador. Com a cópia por lista, eles ficam fora do finding de lente:
`d13: finding de lente com origem e sinal P11 com busca forjado continua bloqueante e o confirmador não recebe a pergunta da auditoria`
e `d13: finding de lente com sinal P1-P7 sem origem forjado continua bloqueante e o confirmador não recebe a pergunta da auditoria`.

Correção do porte (decisão 13, furo 3; o master não tinha modo base): no `vermelhoNaBase`,
`copiaBase.sha` era exigido pelo schema e não era comparado com nada, e uma cópia de outro commit
valia como vermelho na base. A identidade da cópia agora é conferida antes de qualquer bloqueio,
e o que não confere é erro na fase TDD: `alteracoes` precisa ter medido a mesma base
(`comparadoCom` igual à `baseRef`); o sha da cópia é comparado com o sha de `alteracoes`, quando
ele existe, e, com `baseRef` só hex (lida como SHA), precisa começar por ela; e os hashes dos
testes que a cópia executou são conferidos nesse mesmo ponto, não mais depois dos bloqueios, onde
uma cópia com outros bytes e a reprodução verde saía `sem-vermelho` pelo motivo errado. Sem o sha
de `alteracoes` a única conferência é o prefixo, que não distingue commits com o mesmo prefixo; e
com `baseRef` nome de ref não há conferência (erro). A `baseRef` recomendada é o SHA completo do
merge-base. Nome de ref só com hex (tag de data) e SHA de tag anotada o git resolve para outro
commit: o run para, e o detalhe diz que a `baseRef` foi lida como SHA e dá o comando do SHA do
commit (`git rev-parse --verify '<ref>^{commit}'`):
`d13: na base, copiaBase.sha diferente do sha que alteracoes mediu para a mesma base é erro TDD, antes de qualquer diagnóstico`,
`d13: na base, baseRef SHA hex que não é prefixo do SHA da cópia é erro TDD, mesmo com alteracoes concordando`,
`d13: na base, alteracoes que mediu outra ref (comparadoCom diferente da baseRef) é erro TDD, mesmo com os shas concordando`,
`d13: na base, baseRef só com hex que o git resolve como ref ou tag anotada para com o diagnóstico de leitura como SHA`,
`d13: na base, cópia com o sha certo que executou outros bytes de teste é erro TDD antes de qualquer bloqueio`
e `d13: na base, sem como conferir o SHA da cópia (alteracoes sem sha ou com erro e baseRef que não é hex) ou SHA malformado é erro TDD`.

Decisão 24 do dono (2026-11-03): "Exigir SHA completo na baseRef. Fora disso, erro de argumentos
antes de qualquer agente." Substitui a leitura por prefixo e a de ref só com hex do parágrafo
acima: a `baseRef` era qualquer ref, e uma tag de data como `20261103` virava SHA abreviado e
parava o run por engano; SHA abreviado sem o sha de `alteracoes` não distinguia commits com o
mesmo prefixo. Agora a `baseRef`, quando presente, é o SHA completo (40 ou 64 hex) e qualquer
outra forma é erro na fase Args, antes de qualquer agente, com o valor recebido no detalhe e, na
ação, `git merge-base <branchBase> HEAD`, `git rev-parse --verify '<ref>^{commit}'` e o run novo.
Maiúsculas são normalizadas para minúsculas, que vão aos comandos e ao relatório. Na base,
`copiaBase.sha` e o sha de `alteracoes`, quando vem, são iguais à `baseRef`, sem diferença de
caixa, e `comparadoCom` continua tendo que ser ela; SHA de tag anotada, que o git descasca até o
commit, para com o comando do SHA do commit. As docs das duas distribuições mandam gravar e passar
o SHA completo do merge-base. Os casos d13 de prefixo, de ref só com hex e de "sem como conferir"
viraram
`d24: baseRef que não é SHA completo é erro de Args antes de qualquer agente, com o valor recebido e como obter o SHA`,
`d24: baseRef SHA completo de 40 ou 64 caracteres passa, e maiúsculas valem em minúsculas nos comandos e no relatório`,
`d24: na base, copiaBase.sha diferente da baseRef completa é erro TDD, mesmo com alteracoes concordando com a cópia`,
`d24: na base, alteracoes com sha diferente da baseRef completa é erro TDD, mesmo com a cópia igual a ela`,
`d24: na base, baseRef que é SHA de tag anotada (o git resolve para o commit) é erro TDD com o comando do SHA do commit`,
`d24: na base, sem o sha de alteracoes, a cópia de outro commit com o mesmo prefixo é erro TDD, e SHA da cópia malformado também`,
`d24: controle: na base, cópia e alteracoes iguais à baseRef completa fecham verde como hoje`
e, nas docs, `d24: baseRef é o SHA completo do merge-base nas duas distribuições, e outra forma é erro de Args`.
Revisão da decisão 24: o README também cita `baseRef` e agora diz que é o SHA completo de
`git merge-base <branchBase> HEAD` e que outra forma é erro de Args. A lista fechada de docs do
caso acima deixava o README de fora; a varredura
`d24: toda doc do odin que cita baseRef diz que é o SHA completo, e o README diz como obtê-lo`
lê toda doc `.md` das duas distribuições do odin que cita `baseRef` (o CHANGELOG fica de fora).

Compatibilidade:

- Run da revisão `2026-11-01-r7` não retoma com `resumeFromRunId`: os schemas do preflight
  (`tipos`), do portão (`apoio`), da execução independente (`alteracoes`), da validação
  (`natureza`), do operário (`semCriacao`) e da auditoria (`criacoesSemRelato`,
  `buscaChamadores`) mudaram. Abra run novo.
- SPEC sem coluna `Tipo` passa a ser toda de reprodução. Controle de preservação em critério
  próprio (o caso das 4 regressões e 6 controles) bloqueia com `tipo-divergente` até a SPEC
  aprovada ganhar a coluna `Tipo` com `preservação` nesses critérios (entregar, Step 4c).
- Autorização da 2.5.0 sem `autorizacao` não vale: pergunte uma vez ao dono e registre a frase
  literal no Log; não a reconstrua.
- A impressão muda de valor (tipo dos arquivos novos, repositório inteiro, lista de excluídos):
  um `validacaoFinal` da 2.5.0 não confere e a suíte roda uma vez, que é a falha segura.
- O "não" do operário com testes escritos bloqueia depois da execução independente, e não antes
  dela, como decidia a 2.5.0: quem lia `nao-confirmado` como "nada foi medido" lê agora
  `tdd.execucoes`.

## 2.5.0 — 2026-11-01 (portão TDD com reprodução e preservação, exceção humana e retomada tardia)

Dois casos reais. Num, 4 regressões vermelhas e 6 controles verdes travaram no portão, que exigia
que todo teste novo falhasse. No outro, a retomada reabriu o portão com a implementação já na
worktree; os testes verdes bloquearam e o fluxo pediu reversão.

- **Portão classificado.** Cada teste da SPEC declara `tipo` (`reproducao` ou `preservacao`),
  comando próprio e motivo; verificações complementares têm lista própria e não contam como
  teste. A execução independente roda um teste por vez (`execucoes[]` com exit e tipo de falha)
  e o controlador decide: reprodução vermelha por asserção abre o portão ao lado de controles
  verdes; erro de import, sintaxe ou infraestrutura, ou resultado incoerente, é evidência
  inválida (`bloqueado`, não mais `erro`); controle vermelho antes da implementação bloqueia;
  reprodução que nasce verde e suíte só com controles bloqueiam. Execução faltando ou repetida é
  erro de evidência.
- **Depois da implementação**, reprodução ainda vermelha e controle que ficou vermelho são
  bloqueantes automáticos nomeados; `verde` declarado sem uma execução por teste não fecha.
- **Exceção humana** (`autorizacoesTdd`): escopo (critérios), evidência, autor e data, por args
  de um run novo. Cobre só ausência de vermelho; nunca evidência inválida nem controle vermelho.
  O relatório mantém `vermelhoConfirmado` medido e as violações originais e registra
  `tdd.continuidade`. Sem autorização registrada, nada é presumido; autorização malformada é erro
  de args antes de qualquer agente.
- **Retomada tardia** (`rebaselineTdd`): reprodução já verde em critério aprovado vira
  implementação anterior declarada, com worktree preservada e base de hashes recoletada. Com
  `validacaoAnterior` (o novo `validacaoFinal` do relatório verde), a impressão da worktree
  medida por `hashes-testes.mjs --impressao` decide se as validações longas rodam de novo; os
  testes da SPEC rodam sempre.
- **Confirmação de uso único (P11)** manda buscar os chamadores no repositório e citar a busca
  antes de responder: uma revisão tinha afirmado uso único com dois chamadores.
- **Endurecido pela revisão adversarial** (três lentes, seis bloqueantes confirmados): o comando
  de cada teste precisa citar o arquivo que recebe hash, ser único e caber numa linha sem crase;
  cada execução informa `casos`, e sair 0 sem executar caso não é verde; sem nenhum vermelho
  válido na suíte, todo critério com teste precisa de cobertura (o rebaseline cobre critérios
  aprovados, inclusive controle verde); autorização ou rebaseline que não cobre nada não desliga
  o veto do operário (`nao-confirmado`); a validação usa a mesma leitura e coerência do portão; a
  impressão recusa submódulo, repositório aninhado e bits `assume-unchanged`/`skip-worktree`;
  `validacaoFinal` com impressão nula é aceito sem reuso e sai também no desfecho manual.
- Revisão de contratos `2026-11-01-r7`. Casos novos em `tests/harness-dev-loop.test.mjs`,
  `tests/impressao-worktree.test.mjs` e `tests/portao-tdd-docs.test.mjs`.

> **Compatibilidade:** o schema do portão, da execução independente e da validação mudou. Use run
> novo; não retome com `resumeFromRunId` um run da revisão `2026-10-04-r6`.

## 2.4.12 — 2026-10-04 (achado que ninguém pode consertar e hash copiado errado)

Duas rodadas reais do dev-loop (perfil máximo, harness 2.4.9) terminaram escaladas sem defeito
de comportamento em aberto. Dois defeitos eram do harness.

- **Teste da SPEC é congelado, então sinal da auditoria nele vira pendência.** Sinal P2/P11 da
  auditoria ponytail localizado num arquivo da lista de testes da SPEC vai para
  `ponytail.pendenciasEmTestesDaSpec`, sem confirmador e sem bloquear. Antes virava bloqueante
  que nenhum operário podia corrigir (o hash do teste é comparado a cada iteração), e desde a
  2.4.10 persistia até o teto. A decisão é do script, pelo arquivo; path sem identidade segura
  segue o fluxo normal. Achado de lente em teste da SPEC continua bloqueando.
- **O confirmador julga fato e severidade do sinal da auditoria em campos separados.** O
  veredito só tinha `real`; a severidade desses sinais é uma constante do script, que nenhum
  revisor classificou. Nas duas rodadas, os 27 sinais confirmados traziam "não bloqueante" no
  texto e bloquearam mesmo assim. Agora `real` e `bloqueante` são obrigatórios nesse veredito:
  real e bloqueante vira retrabalho, real e não bloqueante vira pendência com o veredito
  registrado. Campo ausente bloqueia. Finding de lente mantém a severidade da lente; o schema
  da confirmação dele não oferece o campo.
- **Hash de teste com conferência de transporte.** `hashes-testes.mjs` emite
  `<sha256>-<conferência>` (CRC-32 de `path\nsha`) e o controlador recalcula a conferência em JS
  puro, sem filesystem. Uma troca de dois caracteres na cópia feita pelo agente tinha virado
  "teste alterado" num arquivo que nunca mudou; a mesma troca na base do portão TDD faria toda
  validação correta divergir até o teto.
- **Recoleta única da evidência que não confere**, na base (`tdd:hashes`) e em cada validação
  (`hashes:i<N>`), no operário e registrada em `fallbacks`. Duas falhas seguidas encerram como
  `erro` de evidência. Divergência entre duas coletas conferidas continua bloqueante
  automático, sem confirmação e sem recoleta.
- Revisão de contratos `2026-10-04-r6`. A string não mudou entre a 2.4.9 e a 2.4.11, apesar de
  o harness ter mudado: o log de um run dessas versões não as distingue.
- 16 casos novos em `tests/harness-dev-loop.test.mjs` e `tests/hashes-testes.test.mjs`. O
  script real e o controlador rodam juntos num path com acento e símbolo fora do Latin-1, para
  travar as duas cópias do CRC uma contra a outra.

> **Compatibilidade:** o formato dos valores de `hashesDosTestes` e o schema do veredito de
> sinal da auditoria mudaram. Use run novo; não retome com `resumeFromRunId` um run de revisão
> anterior. Nenhum arg da skill mudou.

## 2.4.11 — 2026-09-11

- Auditor e lentes inspecionam Git sem staging; arquivos novos selecionados e stage são apresentados separadamente. A entrega confere todos os paths staged contra o escopo aprovado antes de commit, preservando conteúdo alheio.

## 2.4.10 — 2026-09-09

- Bloqueantes confirmados de duplicação/abstração continuam bloqueando enquanto reaparecem na auditoria. Mudança do cenário exige nova confirmação; refutação e desaparecimento continuam liberando.

## 2.4.9 — 2026-09-05 (correções do teste Claude)

- Hashes dos testes calculados com Node/crypto pelo helper `hashes-testes.mjs`. O Workflow recebe o JSON pelo operário e normaliza identidades, sem confundir caminho absoluto/relativo e anotações de linha com mudança de conteúdo. Hash ausente/inválido ou conflitante encerra como erro de evidência.
- Preflight `spec-ids.mjs` verifica a tabela original antes do agente de julgamento. IDs vazios/duplicados bloqueiam; extração posterior precisa preservar os mesmos IDs. O schema do TDD restringe referências aos IDs conhecidos.
- O preflight preserva a coluna de verificação complementar: evita converter path de teste em pendência manual ou omitir exigência humana explícita.
- Invocação local usa `scriptPath` absoluto e passa `workspaceRoot` físico e `scriptsDir`. Revisão `2026-09-05-r5` identificada no log; não retomar runs de revisão anterior.
- Regressões executam helpers reais e comandos transportados, incluindo caminhos com espaços/aspas e symlink externo. Mantido o bloqueio de alteração real de teste.

## 2.4.8 — 2026-09-05 (preparação para teste Claude)

- Portão TDD verifica cobertura de critérios, referências de testes e motivo do RED independente. Critérios manuais pendentes não fecham o run como verde.
- `name` explícito em todas as skills, alinhado ao diretório.

## 2.4.7 — 2026-09-02 (evals com runner de formato)

Pendência da auditoria de 2026-09-01: os 43 casos de `evals/roteamento/` não eram lidos por
nada (`claude plugin eval` segue em early access).

- `tests/evals-formato.test.mjs`: cada frase da matriz tem exatamente um caso, cada
  `criteria.md` cita a frase certa e tem `## Esperado`/`## Score`, e os banners esperados
  existem literalmente nos SKILL.md. Não julga roteamento — trava a estrutura.
- `evals/README.md`: o prompt é "derivado" da frase golden, não "verbatim" (4 casos
  concretizam o placeholder X). Matriz: nota de auditoria de 2026-09-02 (descriptions
  inalteradas desde a v2.2.0, verificado por diff).

## 2.4.6 — 2026-09-02 (o portão TDD vira verificação, não declaração)

Correções da auditoria adversarial de 2026-09-01 (Claude + duas passadas do Codex). A skill
dizia que "portão TDD vermelho" e "implementador não edita teste" eram invariantes no script;
no script só havia a palavra do operário e uma frase no prompt.

- **Vermelho verificado**: depois do portão TDD, o mecânico (haiku) roda SÓ os testes da SPEC
  e reporta o exit (`tdd:vermelho`). Exit 0 = `bloqueado` na fase TDD, antes de qualquer
  implementação. Devolve também o SHA-256 de cada teste.
- **Testes intactos em código**: a validação de cada iteração devolve os hashes de novo
  (`hashesDosTestes`, required no schema); hash diferente ou ausente é bloqueante automático,
  sem confirmação, com origem `testes-intactos`.
- **Teto de concorrência**: `PARALELO_MAX = 4` operários simultâneos nos perfis paralelos
  (antes, `parallel()` despachava todas as unidades de uma vez).
- **Relatório de modelo efetivo por execução** (`registrarExec`), portado do hermes 1.0.1:
  fallback tardio não re-rotula step que já rodou no tier certo; step que não rodou reporta o
  configurado.
- **Teste comportamental do harness** (`tests/harness-dev-loop.test.mjs`): o `loop.mjs` roda
  de verdade com `agent`/`parallel`/`phase`/`log` falsos; 10 casos cobrem args inválidos,
  spec bloqueada, TDD sem vermelho, vermelho não confirmado, teste alterado, auditoria nula,
  P10 barrada até o teto, caminho verde, fallback fable→opus e o teto de concorrência.
- Plano de custo da skill `dev-loop`: piso passa a `3 + iterações × (unidades + lentes + 2)`.

> **Compatibilidade:** o schema da validação ganhou o campo required `hashesDosTestes`. Quem
> reinvoca com `resumeFromRunId` um run anterior à 2.4.6 tem a validação re-executada com o
> prompt novo; nenhum arg da skill mudou.
