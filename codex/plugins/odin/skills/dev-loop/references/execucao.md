# Execução do controlador no Codex

Esta referência substitui integralmente a invocação e os modelos da plataforma histórica. Leia o RUNTIME da raiz do pacote. `PLUGIN_ROOT` abaixo significa a raiz física do pacote instalado, resolvida a partir da skill; não é uma variável de ambiente suposta. `RUN_DIR` é um diretório novo de execução dentro do workspace autorizado, fora do cache do plugin. Os comandos usam caminhos absolutos concretos, com quoting de shell; os marcadores são substituídos antes de executar.

## Plano de custo e instalação

Para um run novo, use `iris:delegar-agente` uma vez no agente principal conforme
[DEPENDENCIAS.md](../../../DEPENDENCIAS.md). Confira a preferência do usuário, os modelos,
o esforço, o isolamento de contexto e a concorrência disponíveis no host. A CLI no PATH
pode ser outra instalação. Siga [MODELOS.md](../../../MODELOS.md).

Monte o mapa por papel para esta SPEC conforme dificuldade e risco. Reserve a coleta
prescrita ao mecânico e a implementação ao operário. Para decisões difíceis, proponha
reforçar o arquiteto ou o revisor dentro da disponibilidade verificada. Mostre o motivo,
modelo e esforço propostos por papel, inclusive os herdados. No único opt-in, apresente
perfil, mapa opcional e teto de chamadas. Permita autorizar o Loop com a herança da sessão.
Só aplique escolhas explícitas em `execucaoCodex.papeis`. Sem pedido explícito de modelo,
omita esse campo. Preserve o mapa aprovado entre rodadas e no replay. Não use `tiering`
nem mude a configuração global. Se uma preferência autorizada estiver indisponível,
siga o protocolo de erro, sem substituição silenciosa.

### Propor o roteamento

Se o host permitir escolher modelos, prefira oferecer o mapa junto do orçamento
adaptativo. Consulte o catálogo real da sessão (por exemplo, `list_agent_models`).
A Iris seleciona e ordena candidatos por papel, priorizando coleta barata, implementação
competente e julgamento independente. Não deduza aptidão pelo nome ou pela versão.
Use um arquivo fora do repositório ou ignorado, sem credenciais. Exemplo fictício de
`catalogo.json`, a substituir pelas opções e esforços permitidos pelo host e pela tarefa.

```json
[
  {"modelo":"gpt-coleta","efforts":["low","medium"],"papeis":["mecanico"]},
  {"modelo":"gpt-codigo","efforts":["medium","high"],"papeis":["operario"]},
  {"modelo":"gpt-juizo","efforts":["high","xhigh"],"papeis":["arquiteto","revisor"]}
]
```

```sh
node "<PLUGIN_ROOT>/runtime/odin.mjs" plano "<catalogo.json>"
```

O comando propõe o primeiro candidato apto por papel e o menor esforço compatível
da lista fornecida. O piso é `low` para mecânico, `medium` para operário e `high`
para julgamento. Para risco maior, restrinja os esforços ofertados para aquele papel.
O catálogo é uma entrada do plano. O comando não descobre disponibilidade nem chama modelos.
Mostre o mapa resultante na autorização. Use-o somente com escolha explícita do usuário
para esses modelos e esforços. Se o usuário escolher herança, omita o mapa.
Papéis ausentes também herdam. O perfil de rigor controla as revisões e os testes.

### Perfil e teto

Sugira Econômico para ajuste isolado de baixo risco, Balanceado para integração moderada
e Máximo para arquitetura, dados sensíveis ou regressão ampla. `autorizacoesTdd` exige
Máximo e autorização específica. Confirme que o host permite revisão independente antes
de propor Loop. Quando faltar essa capacidade, confira **Modelo, custo e disponibilidade**.

No Balanceado, registre no plano aprovado o risco dominante e a justificativa ligada à SPEC. Passe `riscoRevisao: {tipo, justificativa}`. Use `regra-compartilhada` ou `arquitetura` para R3 (ponytail e arquitetura), `permissao` ou `bordas` para R2 (segurança e bordas). São exatamente dois despachos sequenciais, começando pela corretude. Transcreva `quality.revisaoBalanceada` no Log.

Execute o mesmo estimador usado no Claude, com os dados da SPEC aprovada:

```sh
node "<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/preflight-loop.mjs" custo '{"perfil":"balanceado","unidades":3,"iteracoes":6,"testesExecutaveis":true,"orcamentoChamadas":80}'
node "<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/preflight-loop.mjs" instalacao codex "<PLUGIN_ROOT>" "<MARKETPLACE_LOCAL>"
```

Recomende o orçamento adaptativo e registre o plano aprovado no Log. Aqui `piso` projeta
49 chamadas em seis rodadas completas, incluindo uma avaliação do arquiteto. Com a medição
de mutação, `chamadasAoFecharNaIteracao` projeta 50. Só `orcamentoChamadas` limita o run,
inclusive preparação, fallback, consulta, parecer, recoleta, confirmação e mutação. Uma
correção seletiva pode custar menos. O saldo pode acabar antes da previsão. Explicite
custos anteriores ao run e de eventual ensaio separado no plano. Meça o tempo pelo
menor limite entre quatro operários por lote e a concorrência que a ferramenta autoriza e
suporta, sem presumir quatro se o limite é desconhecido. O Econômico é sequencial.
Quando houver execução anterior comparável no Log, apresente o observado junto da previsão.

Use a raiz reportada por `codex plugin marketplace list` para o Hefesto quando identificável.
Sem essa raiz, omita o último argumento e registre que a comparação local ficou indisponível.
Registre a versão carregada e a revisão no Log antes de iniciar. Se houver versão local mais
nova, mostre o aviso. Antes de atualizar, consulte o Log e confira com `proximo` se
há run pendente. Registre raiz do pacote, workspace, diretório do run, `scriptsDir` e
snapshot (tag ou commit) quando conhecido. Com `aguardando`, conclua com a versão
original antes do upgrade. Se o pacote já mudou, siga o
[procedimento de recuperação](https://github.com/sallzzbr/hefesto-publico/blob/v7.0.0/codex/README.md#atualizar-o-odin-com-um-loop-em-andamento).
Revisão nula identifica instalação anterior a este contrato. O bridge lê o manifesto
do pacote efetivamente carregado e devolve `harness.versaoPlugin` e `harness.revisao`.
Compare as duas com o preflight e com o run de origem em retomadas.

## Base da entrega no Loop

Com SPEC indicada ou trabalho em curso, confira a [entrada pelo meio](../../../shared/skills/entregar/references/steps-detalhados.md#entrada-pelo-meio).
Antes de `iniciar` um run novo de uma entrega, siga o [protocolo da base do Loop](../../../shared/skills/entregar/references/steps-detalhados.md#base-da-entrega-no-loop).
Na raiz física da worktree da entrega, com a branch de trabalho ativa, execute:

```sh
node "<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/inspecionar-git.mjs" base-loop '<registros do Log em JSON>'
```

Em caso de recusa, resolva a origem antes de chamar o bridge. Com sucesso, grave a
saída como `baseRef` (o SHA completo da origem aprovada) no Log. Passe o objeto de registros como `origemBase` nos args. O preflight do controlador repete a conferência Git antes de liberar o Loop.
Use `proximo` para continuar um run já persistido com o pacote compatível.

## Contrato de replay

1. Valide os gates do domínio e autorização do escopo/custo; reaproveite a autorização registrada no Log quando escopo e custo não aumentaram, sem perguntar de novo (commit, push, PR e publicação continuam exigindo OK na sessão corrente). Escreva `args.json` com os campos da seção abaixo: objeto puro, sem wrapper, `scriptPath`, `tiering`, `modeloArquiteto` ou credenciais. O bridge escolhe o controlador pelo manifesto do pacote. Ele não chama modelo, API ou conector; os efeitos reais são executados por você e pelos subagentes autorizados.
2. Execute da raiz física do workspace. Neste pacote prefira a interface compacta
   `runtime/odin.mjs` sobre o bridge do RUNTIME. Ela usa o mesmo estado e os mesmos
   controles. Com mapa aprovado, salve a saída exata de `plano` em arquivo ignorado ou
   externo e acrescente esse caminho após `args.json`. O adaptador aplica esse mapa a
   `execucaoCodex` antes de iniciar. Nunca combine o arquivo com `execucaoCodex` nos args.

   ```sh
   node "<PLUGIN_ROOT>/runtime/odin.mjs" iniciar "<RUN_DIR>" "<args.json>" "<mapa-aprovado.json>"
   ```

   O diretório pai do run precisa existir e ser gravável; `RUN_DIR` deve ser novo e, dentro do workspace, ignorado pelo Git (ex.: `.git/info/exclude`): o `state.json` muda depois da última validação, e um diretório de run não ignorado muda a impressão e desliga o reuso. Não escreva os args dentro de `RUN_DIR` antes de iniciar: grave `args.json` fora do workspace (diretório temporário) ou num caminho ignorado pelo Git, e `resposta.json` dentro de `RUN_DIR`. Arquivo não rastreado e não ignorado no workspace conta como alteração anterior à implementação e muda a impressão. O controlador é o arquivo byte-idêntico listado abaixo, dentro de shared; nunca o importe para substituir o protocolo com um loop de prosa.
   Em herança ou com preferências já explícitas nos args, omita o último argumento.

3. Em `status: "aguardando"`, cada item de `solicitacoes` resume `id`, `papel`, `label`,
   `fase`, `parametros` e eventual `tipoAgente`. Despache uma única vez por ID. Um ID
   ainda pendente pode já estar em execução. Confira o vínculo com o executor antes
   de retomar, inclusive após falhas. Nunca identifique o pedido só pelo rótulo.
   Aplique os `parametros` aprovados no despacho real (`model` e `reasoning_effort`
   quando presentes). Com `{}`, omita ambos. Sem suporte à preferência aprovada,
   registre erro conforme [MODELOS.md](../../../MODELOS.md). O executor obtém em
   leitura o pedido pendente com `prompt`, `schema`, `modeloSolicitado` e `effort`.

   ```sh
   node "<PLUGIN_ROOT>/runtime/odin.mjs" pedido "<RUN_DIR>" "<request-id>"
   ```

   Siga [Controlador e contratos de papel](#controlador-e-contratos-de-papel).
   Confira ID, papel e parâmetros contra o despacho antes de agir. Um resumo nunca
   basta para executar. Em caso de ID antigo ou terminal, reconcilie o
   estado. No final, confira o relatório integral. A interface compacta mantém inclusive
   as evidências de falha e os pedidos interrompidos.
4. Use ferramentas Codex disponíveis. Mecânica sem preferência explícita pode ser realizada pela sessão, preservando independência da execução dos testes e coleta de evidências. Autoria, seleção/revisão e confirmação exigem contextos independentes quando o protocolo pede: o autor nunca valida seu próprio trabalho. Use um subagente apropriado por solicitação de papel; não reutilize um autor como revisor. Revisores são somente leitura, inclusive shell; não mutam arquivos nem delegam novos trabalhos. Antes de executar testes ou comandos, o revisor lê sua definição e os scripts invocados para conferir os efeitos. Gravar log, cache ou artefato é mutação, mesmo em arquivo ignorado pelo Git. Se o comando muta ou seus efeitos não puderem ser determinados, use evidências existentes e registre a lacuna de verificação; não execute nem delegue por conta própria. Não trate uma lacuna como teste executado ou ausência confirmada de problema. Lentes rodam na ordem emitida; chamadas independentes podem executar em paralelo dentro do teto do domínio e da ferramenta, desde que autorizado.
5. Registre outputs/arquivos realmente observados. Capture comandos, exit codes e referências de evidência; não invente hashes, checks, leitura de imagem, status ou achados para preencher schema. Escreva `resposta.json` com envelope:

   ```json
   {"resultado": {"campos": "exatamente conforme o schema da solicitação"}}
   ```

   O exemplo ilustra o envelope, não um resultado válido para todos os papéis. Inclua `modeloEfetivo` somente se a ferramenta disponibilizou a identidade real do executor (string). Não deduza modelo da sua preferência, do nome do papel ou dos tiers legados. Ausência significa desconhecido/não informado. Falha real usa `{"erro":"causa concreta"}` em vez de resultado falso; não envie resultado e erro juntos.
   Em `tdd:vermelho` com medição na base, use `--recibo original`. O helper guarda em `<dir>.recibo.json` o stdout da criação da cópia em que os testes serão executados. Guarde o arquivo mesmo depois de remover a cópia. Antes de responder ao pedido, confira os eventos do runner e entregue o vínculo no envelope conforme `execucaoDaCopia` abaixo, inclusive com hashes íntegros. Se o controlador pedir `recoleta:hashes-copia:tdd`, forneça esse registro ao revisor em leitura. Ele confere o diretório e o SHA antes de transcrever os hashes. Se o registro faltar ou vier de outra cópia, a resposta é `{}`.

   Em `spec:inventario`, o decisor é o executor do pedido pendente. O bridge conhece o id e o envelope persistido; não observa as ferramentas do executor. Antes de responder, confira no histórico do **mesmo id** o comando exato, cwd, exit e stdout. O stream de apresentação de `codex exec --json` pode omitir um comando negado pelo sandbox. Zero itens `command_execution` nesse stream, resumo do subagente, `state.json` ou ausência de mensagem nunca prova zero chamadas. Use os eventos integrais de chamada e de retorno do turno vinculado a esse pedido, com começo e término observados, ou o histórico direto e completo da própria execução. Um aviso de sandbox sem vínculo com o pedido também não atribui a causa. Se houver só o stream parcial, encerre com histórico inacessível. Se o mecânico alegou indisponibilidade e o histórico completo mostra zero chamadas, registre no diretório do run a reserva para esse id **antes** de executar uma única vez o comando em leitura. Na retomada, uma reserva existente só permite consultar a saída já obtida. Use `node <scriptsDir>/recuperar-inventario.mjs <paths-json> [base] --pedido <UUID-do-pedido>` com o UUID literal do comando. A reserva fica no temporário externo do mesmo usuário e máquina, em um único arquivo por UUID. A reserva exclusiva do helper impede a segunda medição mesmo após interrupção. Execute da raiz física do projeto. Recusa observada retorna envelope `erro` com id, contagem e diagnóstico literal. Histórico inacessível retorna `erro` com id, causa e contagem desconhecida. Com stdout medido, envie o JSON literal inclusive `conferencia`; uma eventual recoleta apenas retranscreve o mesmo stdout. Registre a causa, a contagem de execuções do comando e o próximo pedido ou terminal do bridge. O bridge não importa histórico de outro executor nem precisa de `resumeFromRunId`.

6. Persista a resposta com:

   ```sh
   node "<PLUGIN_ROOT>/runtime/odin.mjs" responder "<RUN_DIR>" "<request-id>" "<resposta.json>"
   ```

   Use o retorno direto. Só para retomar após interrupção ou perda da resposta, execute

   ```sh
   node "<PLUGIN_ROOT>/runtime/odin.mjs" proximo "<RUN_DIR>"
   ```

   Inspecione cada retorno e repita até `status: "concluido"`. O bridge valida schema e id pendente antes de aceitar; resposta rejeitada não vale como execução concluída. Não responda id antigo ou pertencente a outro run. Se `responder` já trouxe saída atual, use-a sem repetir trabalho. `proximo` recupera estado persistido após interrupção; não requer reiniciar o run. Se uma decisão humana for necessária no meio do run, faça antes o trabalho que não depende dela, pare e pergunte (a pergunta encerra o turno); o estado persiste e `proximo` retoma depois da resposta. Antes de repetir um efeito cuja resposta não foi persistida, confira o arquivo/estado real para não sobrescrever nem gastar duas vezes.
7. `concluido` é término do controlador, não aprovação: leia `resultado.status` e trate cada desfecho abaixo. Preserve relatório e execuções reais. Não atribua aliases/fallbacks históricos a modelos Codex. Não invente API de retomada: `resumeFromRunId` pertence à invocação legada; aqui a retomada é `proximo`. Um terminal erro/escalado não se resolve apagando state.json: corrija a causa, obtenha a decisão humana exigida e confira efeitos existentes antes de um run novo. Versão nova do pacote exige run novo, sem editar estado nem o controlador; arquivo estranho ao pacote se resolve como em Args e pré-condições.

## Modelo, custo e disponibilidade

Leia [MODELOS.md](../../../MODELOS.md): modelo e effort herdam a sessão por padrão. Preferências explícitas usam `execucaoCodex.papeis` em args; não são identidade efetiva. Ignore modelos/efforts/fallbacks no frontmatter e no corpo dos papéis históricos. O bridge encerra qualquer envelope `erro` e registra `falhasOperacionais` e `solicitacoesInterrompidas` para reconciliação. Durante a implementação, `unidades` contém os desfechos já concluídos na iteração, inclusive de lotes anteriores. Se alguma unidade já exigia decisão do dono, o terminal é `escalado`: apresente o motivo da unidade, as unidades concluídas e as chamadas interrompidas antes de iniciar um run novo. Se a rodada de reforço for interrompida, o relatório conserva a fase, os pedidos atribuídos e as fases iniciadas em `continuacao`. Uma interrupção puramente operacional mantém `status: erro`. `resultado` negativo válido segue os gates e tetos do domínio. Os perfis `economico`, `balanceado`, `maximo` preservam rigor, lentes e lotes; não são modelos ou preços.

Sem subagentes disponíveis/autorizados, não simule revisão independente preenchendo o bridge sozinho. Se o dono optar pelo Solo já previsto no contrato deste domínio, execute a sequência Solo da seção abaixo e registre literalmente `modo: Solo; revisão independente não realizada`. Não atribua o resultado aos gates executáveis do harness, nem chame autorrevisão de independente. Revisão independente pendente e verificação humana pendente permanecem explícitas no relatório. Autorizações já dadas são reutilizadas; escolha pendente não se presume pelo silêncio.

## Controlador e contratos de papel

Use o [controlador](../../../shared/skills/dev-loop/harness/loop.mjs) pelo bridge.
Antes do despacho, confira o papel abaixo e as permissões do runtime.

- Prepare um brief autossuficiente por solicitação. Use `fork_turns: "none"` se disponível
  ou o mecanismo equivalente verificado no host. Revisão e confirmação exigem contexto
  independente do autor. Sem isolamento, registre a pendência e a limitação do executor.
- Para o executor com acesso ao pacote, passe o comando `pedido` com caminhos concretos
  e ID completo. Ele lê o pedido integral uma vez em seu próprio contexto. Evite copiar
  a saída no chat principal. Sem esse acesso, o principal lê o pedido e repassa
  `prompt` e `schema` integrais. Complete só o que faltar para executar sem a
  conversa anterior, incluindo objetivo, critério, raiz e paths reais, escopo de escrita,
  comandos, evidências disponíveis e condição de parada. Preserve as restrições do papel.
  Não antecipe o veredito ao revisor.
- Se o contrato do papel já vier no pedido remapeado, não o duplique. Caso contrário,
  indique o arquivo canônico do pacote ou forneça o texto integral se o agente não puder
  lê-lo. Aponte apenas as seções pertinentes da SPEC e as referências da fase, com acesso
  às fontes completas. Reutilize evidências válidas da mesma árvore só onde o protocolo
  permitir. Mantenha as medições independentes e os comandos sem cache exigidos.

| Papel emitido | Contrato a ler |
|---|---|
| odin:operario | [operario](../../../shared/agents/operario.md) |
| odin:arquiteto | [arquiteto](../../../shared/agents/arquiteto.md) |
| odin:revisor | [revisor](../../../shared/agents/revisor.md) |
| odin:mecanico | [mecanico](../../../shared/agents/mecanico.md) |

O planejador trabalha como arquiteto Codex; fonte com identidade/modelo fixo só fornece responsabilidades de domínio. Leia [SPEC](../../../shared/skills/dev-loop/references/spec-template.md), [ponytail](../../../shared/skills/dev-loop/references/escada-ponytail.md) e [revisão adversarial](../../../shared/skills/dev-loop/references/protocolo-revisao-adversarial.md).

## Inspeção Git somente leitura

Auditoria e lentes executam o comando emitido com
`<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/inspecionar-git.mjs diff`, da raiz física do
workspace. Ele separa working tree rastreada contra a origem aprovada, índice e novos arquivos relatados.
Resolva `declaradosNaoInspecionados` (relatados ausentes/ignorados) e confira `novosNaoIncluidos` contra a SPEC antes de declarar leitura completa; selecione paths
novos autorizados explicitamente, sem ler notas locais/segredos por conveniência. Binários
exigem inspeção própria. Falha não é diff vazio. Nunca prepare ou limpe stage durante revisão.
O comando emitido é `inspecionar-git.mjs diff <paths> <baseRef>`. A leitura rastreada cobre a base aprovada e os commits da entrega. O campo `comparadoCom` identifica a base medida. Argumento a mais ou base inválida saem com erro.

## Args e pré-condições

```json
{
  "workspaceRoot": "<raiz física absoluta obtida com pwd -P>",
  "scriptsDir": "<PLUGIN_ROOT>/shared/skills/dev-loop/scripts",
  "specPath": "<arquivo aprovado de entrega ou SPEC avulsa>",
  "branch": "<branch de trabalho já criada e confirmada>",
  "origemBase": { "step5": "<SHA completo aprovado no Log>" },
  "perfil": "economico",
  "orcamentoChamadas": 80,
  "validacoes": ["<comando real do projeto>"],
  "hoje": "<data ISO real>"
}
```

`perfil` aceita `economico`, `balanceado` ou `maximo` sem diferença de caixa ou acento; perfil desconhecido é erro na fase Args, antes de qualquer agente.

- `orcamentoChamadas` é opcional e exige inteiro seguro positivo aprovado. Substitua 80 pelo teto real. É incompatível com `rodadasExtras` positivo (modo anterior, inteiro de 0 a 2). Sem ambos, valem três iterações gerais. Não altere args no replay.
- `origemBase` é obrigatória. Passe os SHAs do Step 5 (`step5`) ou de `[branch-spec]` (`branchSpec`) e a `baseRef` registrada, quando houver. Em SPEC avulsa, confirme o commit de origem com o dono, registre no relatório e passe `avulsa`. Em entrega nova pode ser o commit inicial da branch de trabalho.
- No primeiro pedido `spec:ids`, execute integralmente o comando emitido com `--quality --origem-loop`. Ele confere a branch ativa e se a origem é ancestral. O bridge só libera o julgamento da SPEC após receber o mesmo SHA em `baseConferida`.

Campos opcionais de custo, retomada e portão TDD para um run novo

- `rodadasExtras` admite de 0 a 2 no modo anterior. Omita no modo adaptativo.

Se chegar `recoleta:comandos:tdd`, confira em leitura o arquivo, a classe e o método declarados. Devolva somente os comandos dos IDs solicitados. Ao executar o comando emendado com `-v`, copie em `resultadoUnittest` as linhas literais em que o runner identifica o método e registra seu resultado, incluindo a descrição se o status aparecer em outra linha. Para um subteste use a linha que traz o método, o parâmetro e o resultado. Em `resumo`, registre a mensagem de falha observada. Use os dois campos também nas validações seguintes. Depois da implementação, uma contagem incompatível ou um resultado que não identifica o método bloqueia o verde. Preserve o código e o teste enquanto a validação confere o caso executado. Na medição independente da worktree, execute `hashes-testes.mjs --impressao` antes de rodar os testes e ao terminar. Preencha `impressaoAntes` e `impressaoWorktree` com esses resultados. Em `recoleta:execucoes:tdd`, repita as duas medições em torno dos comandos dos IDs pedidos e envie também os hashes dos arquivos protegidos. Depois de uma interrupção, `proximo` devolve o pedido pendente com o mesmo ID.

Na retomada, quando `tdd:portao` classifica um caminho da unidade como apoio, o bridge pode pedir ao revisor uma recoleta de `apoio` em leitura. Preserve os testes e a worktree. Em `tdd:vermelho`, transporte a saída do helper da cópia em `copiaBase.hashesDosTestes` (testes da SPEC) e a medição da worktree em `hashesDosTestes` (testes e apoio). Todo teste precisa conferir nos dois mapas.

Em `tdd:modulo-ausente`, o mecânico executa uma vez, da raiz física do workspace, cada comando `<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/modulo-ausente.mjs --compacto [--aliases '<importAliases>'] <baseRef> <teste> '<comando>'` pedido e transcreve o JSON literal do stdout, uma linha curta com `conferencia`, em `medicoes[].saida`; sem JSON, o stderr literal vai em `falha`. A impressão da worktree antes e depois das execuções vai em `impressaoAntes` e `impressaoDepois`. O script roda o teste de novo e mede o módulo ausente na worktree e na base; o controlador decide se o import conta como vermelho. Com `importAliases` no contrato de qualidade (4.0.5), o comando leva `--aliases`: o script confere cada alias na fonte da base, sem executar código, e só então resolve o import por alias como o relativo; alias não declarado ou não conferido sai externo, com o motivo em `aliasRecusado`.

O runner pode resolver um alias que falha na aplicação. Se o código de produção passar a usá-lo, confira o ponto de entrada conforme **Aliases em runtime** no [contrato de qualidade](../../../shared/skills/dev-loop/references/quality-contract.md).

Registre em `copiaBase.dir` o diretório em que o vermelho foi executado e preserve o stdout original da criação no registro dessa chamada. Se chegar `recoleta:hashes-copia:tdd`, transcreva somente `dir`, `sha` e `hashesDosTestes` daquele stdout. Devolva `{}` se o registro estiver inacessível. Medir outra cópia ou a worktree perde a ligação com a execução original. O controlador confere a origem e encerra a retomada se faltar prova.

- `baseRef`: SHA completo (40 ou 64 caracteres hex) da origem aprovada. O controlador resolve o valor de `origemBase` e exige concordância de qualquer `baseRef` fornecida explicitamente. Para conferir uma ref que identifica essa origem, use `git rev-parse --verify '<ref>^{commit}'`. Maiúsculas valem como minúsculas.
- `vermelhoNaBase: true` (usa a `baseRef` conferida): retomada com a implementação já na worktree, inclusive fases já implementadas no Solo quando a entrega passa para o Loop. O vermelho é medido numa cópia descartável da base, criada por `<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/copia-base.mjs` fora do workspace (`criar <baseRef> '<testes JSON>' --apoio '<JSON>'`, depois `remover <dir>`); não reverta, stashe nem edite a worktree.
- `pendenciasPath`: o arquivo de pendências resolvido, relativo ao workspace, o mesmo em todo run da entrega, nunca commitado. Fica fora da impressão só como não rastreado (o `specPath` sai do diff); pendências rastreadas (HEAD ou índice), symlink ou diretório fazem o script recusar a impressão, sem reuso, e arquivo de unidade de trabalho é erro na fase Spec.
- `autorizacoesTdd`: `[{ "criterios": ["<IDs do escopo>"], "evidencia": "<o que o dono viu>", "autorizadoPor": "<quem>", "registradaEm": "AAAA-MM-DD", "autorizacao": "<frase do dono, literal, copiada do Log>", "motivo": "<opcional>" }]`. Só com autorização registrada do dono, depois de explicar a ele a diferença entre teste de reprodução e controle de preservação, e só no perfil `maximo`: com qualquer item num perfil efetivo diferente, o run termina como erro na fase Args, antes de qualquer agente. `autorizacao` é obrigatória; o harness confere presença, não autenticidade, e autorização antiga sem citação se pergunta uma vez, nunca se reconstrói. Cobre apenas ausência de vermelho; evidência inválida e controle vermelho continuam bloqueando.
- `riscoRevisao`: tipo do risco e justificativa do plano aprovado no Balanceado. Determine a segunda passada conforme o protocolo.
- `versaoPlugin`: dado interno, sempre lido do manifesto pelo bridge. Omita do arquivo de args.
- `papeis`: mapa parcial dos tipos disponíveis e autorizados, por papel lógico.
- `contratosPapeis`: interno ao controlador. O bridge injeta o conteúdo do pacote e recusa esse campo fornecido no args.json.
- `vinculoExecucaoTdd`: o bridge deriva o vínculo da observação do executor persistida com o pedido original. Quando o mecânico devolver tdd:vermelho em cópia, confira diretamente no histórico integral a criação, cwd e saída de cada teste e a remoção. Se a mesma cópia fez todas as execuções, acrescente ao envelope **fora de resultado** `execucaoDaCopia: {dir, sha, origem, hashesDosTestes}` com os valores observados e os localizadores dos eventos. Extraia o mapa do stdout de criação no histórico original do executor, jamais da resposta do mecânico ou de uma medição atual. Resposta do mecânico, recibo de criação isolado ou histórico inacessível não bastam. Sem observação deixe o campo ausente e encerre por falta de prova, mesmo com hashes íntegros. O bridge associa a observação ao id do pedido e ao run; o controlador compara os hashes com os testes congelados e só pede ao novo revisor que leia o recibo quando a transcrição falha ou o vínculo legado identifica a cópia sem trazer seu mapa original.
- `recuperacaoInventarioSpec`: campo do controlador compartilhado para a retomada de Workflow. No bridge, resolva o mesmo id pendente antes de responder, conforme o passo 5.
- Base existente (4.0.8): a seção `## Base existente` da SPEC é a saída de [reconhecer-base.mjs](../../../shared/skills/dev-loop/scripts/reconhecer-base.mjs) colada sem edição; o `spec-ids.mjs` recalcula o carimbo e reprova a seção editada, sem a linha de medição ou duplicada. SPEC sem a seção segue válida.
- Caso novo em teste existente (4.0.9): reprodução ou controle novo pode ir num arquivo de teste da base fora da tabela de testes existentes, só com casos acrescentados. Na medição independente do portão, `inspecionar-git.mjs acrescimos '<testes da SPEC>' <baseRef>` mede as linhas da base que faltam no arquivo atual, as acrescentadas e as marcas de foco ou pulo acrescentadas (CRLF, BOM, espaço no fim e quebra final não contam; import de uma linha que só ganhou nomes vale como o da base); transcreva o JSON literal em `acrescimos` (cada item traz uma conferência CRC-32). Mudança além de acréscimo bloqueia com `teste-da-base-alterado`; medida ausente ou mal transcrita pede uma recoleta e, sem ela, termina em erro no TDD. `tdd.arquivosDaBaseComCasosNovos` lista os arquivos da base com linha acrescentada; edição de caso da base neles, apontada pela auditoria, escala com `teste-legado-editado-sem-aprovacao` (a lista vale só na auditoria). Apoio da base (`conftest.py`, setup do runner) não é medido.
- Controle legado (4.0.7): o operário pode declarar como controle de preservação um arquivo de teste que já existe na base, sem editá-lo; ele roda e fica congelado como qualquer teste da SPEC, e `tdd.preservacoes[].controleLegado` o marca quando `alteracoes` (contra a `baseRef`) não o lista entre alterados nem adicionados.
- `ensaio` (4.0.6): `true` ou `{ "testes": [...], "provasLegadas": [...], "apoio": [...] }`, no formato da resposta do `tdd:portao`. Ensaio do portão: roda a fase Spec e as conferências da declaração planejada sem pedir `tdd:portao`, juntando todos os bloqueios em `ensaio.bloqueios`; com `importAliases`, o pedido `ensaio:aliases` executa `<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/modulo-ausente.mjs --conferir-aliases '<importAliases>' <baseRef>` e transcreve o JSON literal em `conferenciaDosAliases`. Termina em `ensaiado` ou `bloqueado` na fase `Ensaio`; não abre o portão nem conta como vermelho, e o run real repete todas as conferências. Só a ausência ou `false` é run real: `null` é erro de Args. Item recusado sai da lista, e a conferência que o compararia com outro aparece no ensaio seguinte. Onde o run tentaria emenda com o revisor (unittest pontilhado, tipo divergente com um teste só, apoio em unidade com `vermelhoNaBase` ou `rebaselineTdd`), o ensaio só anota o bloqueio. O ensaio confere o prefixo na fonte. Alias não lido bloqueia mesmo sem teste que o use. O portão também confere o diretório do teste e a regra efetiva de cada import em tsconfig ou jsconfig. Destino absoluto, ambíguo ou divergente invalida a evidência. Use antes do primeiro run de uma SPEC nova ou alterada, com os mesmos args.
- `rebaselineTdd`: `{ "criteriosAprovados": ["<IDs da SPEC aprovada>"], "motivo": "...", "autorizadoPor": "...", "registradaEm": "AAAA-MM-DD", "validacaoAnterior": <validacaoFinal do relatório verde anterior, inteiro, opcional> }`, com `autorizadoPor` e `registradaEm` de quem aprovou de fato. Use na retomada com a implementação já na worktree quando a base não pode ser medida: não reverta nem faça stash para fabricar vermelho. Não exige perfil `maximo`.

Campo desconhecido em `autorizacoesTdd` ou `rebaselineTdd` é erro de Args.

Antes de `iniciar`, confirme que o diretório pai do run existe e é gravável dentro do workspace. Se o bridge recusar por fonte do pacote alterada, leia a lista de arquivos novos, removidos e alterados da mensagem: arquivo estranho ao pacote (criado por ferramenta, como `__pycache__` ou `.pytest_cache`) se resolve reinstalando a mesma versão do pacote e chamando `proximo`, sem apagar à mão no pacote instalado e sem editar o fingerprint; versão nova exige concluir com a fonte original ou abrir run novo (com a implementação presente, ele leva os args de retomada acima). Run criado por versão anterior do bridge não traz a lista e não se resolve removendo arquivos. Diretório existente sem `state.json` não é run: use um diretório novo.

Exceção e rebaseline nunca se aplicam editando `state.json`, o controlador ou um relatório anterior: o run bloqueado fica como está e a continuidade nasce em run novo, com os args acima. O relatório mantém `vermelhoConfirmado` como foi medido e registra `tdd.continuidade`.

Nunca rode na branch principal nem invente branch/comandos. `workspaceRoot` e `scriptsDir` são absolutos expandidos e correspondem ao projeto e ao pacote desta execução. specPath pode ser absoluto; se relativo, resolve contra workspaceRoot. O controlador não cria branch. Lista de validações vazia não dispensa testes da SPEC.

Ao executar testes ou reforços, use o comando indicado pelo controlador. No unittest ele confere a origem do módulo no processo que roda o teste. Em Vitest, Mocha e pytest ele confere os arquivos e casos registrados pelo runner. Em todos esses medidores, copie o `exitCode` literal na execução. Em Vitest e pytest, 85 identifica falha ao carregar a suíte do arquivo protegido, com zero casos. Copie o diagnóstico em `resumo` e, na base, o `moduloAusente` observado. O controlador invalida a medição com código 86, inclusive quando o Mocha aborta antes de gerar o recibo. No Jest, a seleção por caminho exato evita filtros que atingem outros arquivos.

No portão, execute [spec-ids.mjs](../../../shared/skills/dev-loop/scripts/spec-ids.mjs) com `--quality --origem-loop <registros-json> <branch>` conforme o pedido, para IDs, tipos originais e contrato canônico de qualidade e [hashes-testes.mjs](../../../shared/skills/dev-loop/scripts/hashes-testes.mjs) para SHA-256 real conforme prompt/CLI dos helpers. SPEC precisa mapear critérios a testes executáveis; duplicatas, referência inexistente, unidade sem contrato/disjunção, prontidão aberta e SPEC-lite bloqueiam. A coluna `Tipo` da SPEC decide se o critério é de reprodução ou de preservação (ausente = reprodução; sufixo `(R)`/`(P)` no texto não é lido): critério de reprodução sem teste de reprodução, ou de preservação com teste de reprodução, admite uma conferência em leitura se a emenda for inequívoca. Divergência persistente ou ambígua bloqueia com `tipo-divergente`. Cada teste declara tipo e comando próprio: uma linha, sem crase, citando o arquivo do teste e diferente do comando dos outros testes; em arquivo dividido, o comando isola o caso (variantes só de `./` ou espaço contam como repetidas). O operário declara em `apoio` os helpers e fixtures do portão fora da lista de testes: entram na cópia da base e não contam como implementação; apoio em arquivo de unidade exige a conferência descrita acima nas retomadas e bloqueia no portão comum. A execução independente roda um por vez e informa exit, tipo de falha (asserção, infraestrutura, nenhuma) e `casos` executados; sair 0 sem executar caso não é verde. Reprodução precisa falhar por asserção; controle precisa passar; erro de import, sintaxe ou infraestrutura é evidência inválida, nunca vermelho. Reprodução que nasce verde e suíte sem nenhum vermelho válido não abrem implementação sem `rebaselineTdd` ou `autorizacoesTdd`; sem vermelho na suíte, todo critério com teste precisa de cobertura (o rebaseline cobre critérios aprovados: reprodução verde vira implementação anterior declarada e controle verde fica coberto). O "não" do operário não dispensa a medição: com testes, a execução independente roda antes e os bloqueios medidos têm precedência, com as ressalvas dele no detalhe; sem violação que o explique, sai `nao-confirmado` com `tdd`; sem teste para medir, também `nao-confirmado`, sem medição. Com exceção ou rebaseline, o "não" julga só os critérios fora do escopo coberto. Com `vermelhoNaBase`, o prompt define `vermelhoConfirmado` uma vez só (testes prontos e cobrindo os critérios, porque as reproduções passam na worktree), e o "não" bloqueia com `nao-confirmado` depois da medição: o vermelho na cópia da base, inclusive o import de módulo criado pela entrega, não mostra se o teste cobre o critério. A execução também lista os arquivos alterados (`inspecionar-git.mjs alteracoes <baseRef>`): reprodução verde com implementação anterior detectada (fora dos testes, do `apoio`, da SPEC e do `pendenciasPath` que a base não tem) sai `implementacao-preexistente`, sem reverter. Com `vermelhoNaBase`, os testes rodam com o mesmo comando dentro da cópia da base, e a identidade da cópia é conferida antes de qualquer bloqueio (o que não confere é erro na fase TDD, porque o vermelho medido em outra cópia não vale como vermelho na base): hashes dos testes na cópia iguais aos da worktree; `alteracoes` medido contra a mesma base (`comparadoCom` igual à `baseRef`); `copiaBase.sha` e o sha de `alteracoes`, quando ele existe, iguais à `baseRef`, sem diferença de caixa (os helpers devolvem minúsculas). Com a `baseRef` sempre completa, a cópia confere mesmo quando `alteracoes` vem sem sha ou com erro. SHA de tag anotada o git resolve para o commit, e a cópia não confere: passe o SHA do commit (`git rev-parse --verify '<ref>^{commit}'`); reprodução vermelha por asserção na base é vermelho válido; teste que falha na cópia por import de um módulo que a entrega cria (adicionado em `alteracoes` contra a base) conta como vermelho válido, e qualquer outro erro de import, sintaxe ou infraestrutura continua evidência inválida; teste que passa também na base é inútil, e `rebaselineTdd` não o cobre ali. O relatório `tdd` sai em todo desfecho depois da classificação do portão e traz `tdd.execucoes` (resultado medido de cada teste no portão, diferente de `modelos.execucoes` do bridge), `declaracaoDoOperario` (o que o operário relatou) e `tdd.continuidade`. O controlador pode pedir uma medição dos IDs ausentes ou duplicados na worktree. Prossiga conforme o resultado da conferência. Depois da implementação, reprodução ou controle vermelho é bloqueante automático. Cada falha da validação do projeto vem com `natureza` (`funcional`, `ambiente`, `indeterminada`) e `evidencia` com a saída observada do comando. Para atribuir a falha ao ambiente, registre nesse campo a mensagem do sistema e o recurso afetado. A classificação do teste da SPEC fica em `tipoFalha`. Registre a linha de erro observada em `execucoes[].resumo`. Uma divergência com a explicação de ambiente do mesmo comando volta para correção com as duas evidências. Validação que declara `verde: true` e lista falha não é verde: segue como falha (inclusive para a parada por ambiente), com a incoerência no log e `verdeDeclaradoComFalhas: true` no histórico da iteração; na parada por ambiente, que sai antes de a iteração entrar no histórico, a marca fica no topo do relatório de erro, ao lado de `motivo: "ambiente"`. Quando todas as falhas da iteração são de ambiente, nenhum teste da SPEC falhou por asserção e nenhum mudou, o run termina como erro com `motivo: "ambiente"` na fase Validar, com `historico` e `tdd`. Falha de ambiente não se corrige mudando código nem teste; cache ou temporário gravável entra como variável no próprio comando de `validacoes` (ex.: `UV_CACHE_DIR=.cache/uv uv run pytest`), com o diretório fora da árvore ou ignorado. Com `validacaoAnterior`, cada iteração mede a árvore com `hashes-testes.mjs --impressao '<excluídos do diff>' '<excluídos só dos não rastreados>'`: impressão igual e conferida, mesmos comandos e validação anterior verde dispensam a suíte longa (registro em `validacoesReaproveitadas`); os testes da SPEC rodam sempre. O relatório verde (e o de verificação manual) traz `validacaoFinal` para uma retomada futura; com `impressao` null ele é aceito, mas não há reuso. A impressão deixa de fora o `specPath` (do diff) e o `pendenciasPath` (só dos não rastreados), e inclui o tipo e o bit de execução dos arquivos novos. As listas entram no hash e voltam em `validacaoFinal.excluidos` e `validacaoFinal.excluidosNaoRastreados`; comando de validação que lê esses arquivos, como lint de markdown, não se reaproveita. A impressão não cobre arquivos ignorados nem o ambiente (venv, node_modules, `.env`): se mudaram, não passe `validacaoAnterior`. Submódulo, repositório aninhado ou bit `assume-unchanged`/`skip-worktree` fazem o script recusar a impressão. Implementador não altera os testes protegidos; hash muda gera bloqueante automático, erro de coleta não prova adulteração. O helper emite cada valor como `<sha256>-<conferência>`: transporte o valor inteiro, sem reformatar. O controlador recalcula a conferência; quando ela não confere, ele emite uma solicitação de recoleta (`tdd:hashes` ou `hashes:i<N>`). Responda executando o helper de novo, nunca corrigindo o valor à mão. Duas falhas seguidas encerram como erro de evidência, que não é teste alterado.

O Econômico usa corretude (R1). O Balanceado usa R1 e uma segunda lente conforme o risco aprovado. O Máximo usa as três. Auditoria ponytail em todas as iterações, inclusive nas extensões. Dependência nova sem justificativa escrita em fonte verificável (arquivo:linha ou URL com âncora e contexto do porquê) bloqueia; escada ainda vazia em unidade com arquivos tocados após eventual recoleta também, salvo quando a unidade declara `semCriacao: true` (só modificou o existente). A auditoria confronta o diff acumulado com todas as escadas declaradas e lista em `criacoesSemRelato` a criação sem relato (sinal plausível, natureza procedimento, julgado pelo confirmador); "uso único" só se reporta com a busca de chamadores declarada em `buscaChamadores`, e afirmação mecânica de lente (nenhum chamador, afeta só Y) só é confirmada com a busca executada e recontada. Sinal de duplicação/abstração da auditoria em arquivo da lista de testes protegidos vira pendência sem confirmação, porque ninguém no loop pode editá-lo; achado de lente nesses testes continua bloqueando. Na confirmação de sinal da auditoria ou de bloqueante R3, o schema pede `real` e `bloqueante` separados: fato que existe e não bloqueia é `real=true` com `bloqueante=false`. Origem e roteamento do finding de lente são do controlador: ele copia só os campos do schema da revisão (`arquivo`, `linha`, `resumo`, `cenario`, `severidade`, `confianca`) e fixa `origem: "lente"` e `natureza: "revisao"`; `origem`, `sinal` ou `buscaChamadores` vindos da lente são descartados, e o roteiro usa a lente efetivamente solicitada. Cada bloqueante de R3 passa por confirmação independente de impacto, inclusive quando a própria lente o marcou confirmado. R1/R2 preservam a severidade da lente. Não recrie esses julgamentos fora das solicitações.

Com orçamento adaptativo ou `rodadasExtras` positivo, preserve o papel solicitado para conferir em
leitura o relato de escada ausente ou inválido antes de Validar, no máximo uma recoleta
por unidade e iteração. Na correção de achados localizados, despache só as unidades
solicitadas pelo bridge conforme a tabela da SPEC. Validação e revisão continuam globais. A partir da terceira rodada, o controlador aplica a
[regra de progresso](../../../shared/skills/dev-loop/references/principios-e-continuidade.md#quando-o-loop-pode-continuar)
uma rodada por vez. No adaptativo, respeite `estrategia:i<N>` do arquiteto e
`parecer:i<N>` do revisor em contexto independente. Para poda de código morto, só a unidade
responsável corrige após confirmação independente. Confira `quality.iterations[].poda`,
`quality.autonomia` e `numeros.orcamento` (`limite`, `usadas` e `restantes`) quando presentes.
Nunca reinicie para renovar orçamento ou contornar estado terminal.

## Desfecho e Solo

- `verde`: grave relatório completo no Log de execução da entrega ou apêndice Relatório dev-loop da SPEC avulsa. Inclua bloco ponytail inteiro, critérios, testes, hashes, revisões/confirmados/refutados e execuções reais; pendenciasForaDeEscopo, pendenciasEmTestesDaSpec e os itens de duplicacoesEAbstracoes confirmados como não bloqueantes vão ao arquivo de pendências resolvido. Diff e auditoria cobrem as mudanças acumuladas desde a `baseRef` conferida. Grave `validacaoFinal` inteiro (com `excluidos` e `excluidosNaoRastreados`): a entregar recalcula a impressão com as mesmas listas no passo de validação e só reaproveita com o mesmo valor e os mesmos comandos. Retorne a entregar Step 8.
- `bloqueado`: apresente a causa e siga a ação específica da fase. No TDD, leia `motivo`: `evidencia-invalida`, `controle-vermelho`, `teste-da-base-alterado` (teste da base mudou além de ganhar casos), `sem-vermelho`, `tipo-divergente`, `implementacao-preexistente` (não reverta; run novo com `baseRef` + `vermelhoNaBase`) e `nao-confirmado` (o "não" do operário que a medição não explica, ou sem teste para medir); decisão do dono vem precedida da explicação entre reprodução e preservação. Na fase Ensaio, `aliases-sem-conferencia` (conferência dos aliases ausente ou divergente: rodar o comando da ação e repetir) e `alias-nao-conferido` (corrigir o alias em `importAliases`). Na fase Implementar, `arquivos-fora-do-workspace`: operário relatou em `arquivosTocados` caminho fora da raiz (lista em `arquivosForaDoWorkspace`); absoluto sob a raiz é convertido pelo harness, fora dela confira edição em outro checkout, desfaça lá e inicie run novo. Na fase Validar, `artefato-nao-rastreado`: arquivo não rastreado que voltou depois da correção (lista em `artefatos`). Para um arquivo novo, confira o gerador e se deve ser ignorado ou declarado na SPEC. Para um caminho preexistente alterado, preserve o conteúdo e confirme autoria e escopo com o dono. Com `evidencia-invalida` em Validar e campo `qualityInventory`, confira o extra com o dono e uma cópia anterior ao run. Com `inventario-do-harness` em Validar, as validações do projeto, os testes da SPEC e os checks de qualidade passaram e a única falha é do inventário de qualidade do harness: confira cada caminho de `caminhos` na worktree, sem reverter a implementação, e inicie run novo. Siga a ação do relatório para retomar. Em VerificacaoManual conserve o relatório e entregue os IDs e verificações ao operador. Siga o procedimento de evidência humana da skill entregar antes do Step 8.
- A validação vermelha sem causa pode emitir uma recoleta de `falhas`. Identifique o comando e o erro observado. Uma segunda lista vazia termina em erro. Em uma falha operacional, confira o diff e os pedidos interrompidos de cada unidade. Um run terminal requer novo diretório após a reconciliação. Em Spec, `autorizacao-de-teste-legado-invalida` pede correção da tabela e atribuição. `unidades-divergentes` (IDs de unidade do agente diferentes da tabela Unidades de trabalho) e `unidades-sem-tabela` (teste legado aprovado sem a tabela do template) pedem a tabela corrigida e um `RUN_DIR` novo. No TDD, `prova-legada-invalida` recusa prova legada de critério de reprodução, de legado não aprovado para o critério, sem casos ou com comando que não roda o arquivo. `teste-legado-inexistente-na-base` indica que o caminho não aponta para um arquivo regular no commit-base.
  Com `caminho-com-dois-pontos`, preserve o arquivo e renomeie-o ou ignore-o no Git
  se for uma saída descartável não rastreada. Com `decomposicao-pendente`, preserve
  o arquivo e peça ao dono a decisão em `decomposition` na SPEC antes de um novo run.
- `escalado`: quando há `falhasOperacionais`, mostre os desfechos em `unidades` e as chamadas interrompidas. Uma unidade com furo na SPEC traz a pergunta e a decisão registrada pelo arquiteto; ao atingir o teto de consultas, traz a consulta que ficou aberta. Nos demais casos, mostre o histórico e as consultas disponíveis e, na escalada por teto de iterações (fase Loop, a única que o traz), `resumoDaEscalada` (validação verde, falhas e bloqueantes por natureza, incluindo `integridade-do-apoio` para apoio do portão alterado); com `somenteProcedimento` não há verde nem falha funcional: a validação fechou verde e falta relato, o que se resolve sem retrabalho de implementação. Teto ou furo de SPEC requer decisão do dono. Para testes legados, `teste-legado-em-conflito` indica falha de caso fora da lista, `teste-legado-editado-sem-aprovacao` indica edição observada na auditoria, `teste-legado-de-outra-unidade` indica autoria divergente e `teste-legado-nao-regular` pede conferência do arquivo que deixou de ser regular. `mutante-real-ausente` preserva a troca confirmada que sumiu da medição. `defeito-em-teste-congelado` pede emenda aprovada pelo dono e novo run com a base da entrega.
- `erro`: preserve evidência da falha, sem converter revisor/confirmador ausente em zero findings. Com `motivo: "ambiente"`, medição independente ainda incompleta ou ambígua, cópia da base divergente (hashes ou sha que não confere com a `baseRef`) ou erro de hashes, `proximo` devolve o mesmo terminal: corrija a causa e inicie um `RUN_DIR` novo; depois que a implementação existe, ele leva `baseRef` + `vermelhoNaBase`, ou `rebaselineTdd` quando a base não pode ser medida. Com `hashes-de-testes-legados`, confira a leitura do commit-base e a saída do helper.

## Defeito em teste congelado

Um achado bloqueante de lente em teste da SPEC recebe confirmação independente. Para um
defeito real e bloqueante, devolva `corrigivelSemEditarTeste` e a evidência em `porque`.
Quando a correção exige uma emenda, o run escala na própria revisão com o caso, os critérios
e o hash congelado. Preserve a implementação e o relatório original. Depois da emenda
autorizada pelo dono, abra outro `RUN_DIR` com a mesma `baseRef` aprovada e
`vermelhoNaBase: true`. Execute o portão sobre a cópia da base.

## Testes existentes previstos na SPEC

`spec:ids` lê a lista de casos aprovados da seção **Testes existentes que esta entrega altera**.
Quando houver casos, `spec:hashes-legados` mede os arquivos no commit-base com `hashes-testes.mjs --base`.
Transporte a saída literal. Preserve o teste novo de reprodução e seu apoio. A unidade que recebeu
a autorização edita apenas os casos da tabela, e `tdd.testesLegados` registra os hashes da base e
da validação. Em conflito com uma expectativa fora da lista, informe caminho, caso e critério em
`falhas[].testeLegado`, com a saída observada em `evidencia`. `legados:conflito:i<N>` confere a
existência do arquivo na base e o Odin escala na mesma iteração quando confirma o legado.
A auditoria verifica no diff se as edições dos testes existentes correspondem aos casos aprovados.

`spec:ids` também devolve `unidades`, com os arquivos de cada unidade lidos por script da coluna
**Arquivos/área**: transporte a lista literal. Ela substitui a extração do agente `spec:validar`, e
a unidade dona de cada legado sai dela. Caminhos completos vão entre crases; texto fora das crases
não pode parecer caminho, e colchetes de rota dinâmica são literais. Célula ou tabela inválida
bloqueia o preflight com a unidade e o motivo. SPEC sem a tabela no formato do template segue com
a extração do agente, exceto quando aprova testes legados.

Critério de **preservação** cuja única evidência é o legado aprovado para ele entra em
`provasLegadas[]` do `tdd:portao` (critério, path, comando que roda só o arquivo e casos
previstos, incluindo o caso aprovado; um caso prova um só critério). Com a coluna Caso `todos`
(sozinha ou com comentário entre parênteses), a aprovação cobre o arquivo inteiro: o comando não
filtra casos e `casosPrevistos` lista todos os casos que o runner executar; `todos` não convive com
caso nomeado do mesmo arquivo e critério. A prova não é medida no
portão; roda como `L1..Ln` em cada `validar:i<N>` e precisa sair verde. Provas sem nenhum teste da
SPEC não abrem o portão, a auditoria confere a edição do legado contra o antes/depois aprovado e a
fase Mutar não usa as provas. Reprodução continua exigindo teste novo, legado de outro critério não serve e
`complementares[]` nunca conta. O relatório lista as provas em `tdd.provasLegadas`.

## Fase Mutar e conferência rápida (controlador 3.1.0)

A fase Mutar roda nos perfis balanceado e máximo quando a iteração fecharia verde, depois da Revisar e antes do verde; no perfil econômico ela não roda, nenhuma solicitação `mutar:medir` é emitida e o relatório traz `mutacao.status: 'nao-medida'` com a causa "perfil economico".
A solicitação `mutar:medir:i<N>` (step `validar`, mecânica) pede um único comando de [mutantes.mjs](../../../shared/skills/dev-loop/scripts/mutantes.mjs) `medir`, com a base da entrega, os excluídos (testes da SPEC, legados aprovados, apoio, reforços, SPEC, pendências) e os comandos dos testes da SPEC e dos reforços aceitos; execute-o da raiz física do workspace, em segundo plano e esperando o término (a medição leva minutos), e copie o JSON sem editar, inclusive `conferencia`, o CRC-32 que o controlador recalcula.
O script trabalha em uma cópia descartável e gera mutantes nas linhas acrescentadas de `.js/.mjs/.cjs/.ts/.tsx/.jsx/.py` (no máximo 20 por run). Cada comando Python recebe um prefixo de cache descartável para evitar bytecode de outro comando. Um processo que ignora `PYTHONPYCACHEPREFIX` precisa isolar o próprio cache.
Se o processo terminar com código diferente de zero e stderr, sem JSON, envie `{ "resultado": { "falhaDoMedidor": { "exitCode": 1, "stderr": "<diagnóstico literal>" } } }` com o código efetivo. A falha fica em `mutacao` com fase e causa. Se o executor ou o agente falhar antes de observar o desfecho do processo, use o envelope `erro` do bridge.
Controle sem mutante vermelho, erro do script, cópia não removida, worktree não intacta, zero candidato ou evidência que não confere nem na recoleta única deixam a mutação `nao-medida` com a causa no relatório, e o run segue o desfecho que teria sem a fase; ambiente nunca vira mutante morto.
O revisor julga a primeira sobrevivência de cada troca em `confirmar:mutante:i<N>`. O controlador mede novamente em cada rodada e conserva o parecer e a iteração de origem (`julgadaEm`) quando a ocorrência, a troca e a impressão da árvore conferem. A impressão cobre os arquivos de trabalho visíveis ao Git. Desconta os arquivos novos declarados como testes de reforço e exige que sejam regulares. Dependências fornecidas por `--vincular` e links que saem da cópia impedem o reuso. Uma impressão ausente ou diferente exige novo julgamento. Um parecer real mantém o pedido aberto até a morte medida da mesma ocorrência. Entre árvores diferentes, um deslocamento só identifica a troca quando a linha é única no arquivo inteiro nas duas medições e a ocorrência do operador confere. O parecer precisa justificar o cenário ou a equivalência. Falha do confirmador encerra a fase com erro.
Sobrevivente real vira bloqueante de natureza `mutacao` na correção exclusiva da unidade que contém o arquivo do mutante. Sem dona única, o controlador escala com a medição e as unidades concluídas. A unidade atribuída escreve caso novo em arquivo de reforço e o declara em `reforcos[]` (`path`, `comando`, `mutante`); o controlador recusa path de teste da SPEC, apoio, SPEC, pendências ou fora do workspace, e o reforço só é aceito quando a fase Mutar seguinte mostra a mesma troca morta pelo comando dele (`mortoPor`), passando a ser protegido por hash (origem `reforco-intacto`). O sobrevivente real fica pendente até essa prova, identificado pela troca (path, `trecho`, operador, de, para): a medição seguinte o recebe em `--prioridade`; se a troca não reaparecer na primeira medição válida seguinte, o controlador escala em Mutar e preserva a troca original no relatório. A enumeração válida com zero candidatos também permite detectar a ausência. Falha do medidor, do controle ou de integridade mantém a pendência até o teto. A amostra dá a cada arquivo uma cota em rodízio e, dentro dele, um mutante por linha, espalhado do começo ao fim.
Sobrevivente equivalente não bloqueia e aparece em `mutacao.equivalentes` com o porquê do revisor; sobrevivente real que continua vivo ao fim da última iteração termina o run como `escalado`, com `mutacao.sobreviventes` e a ação do que reforçar, nunca `verde` nem `erro`.
Os desfechos `verde`, `VerificacaoManual` e `escalado` trazem `paraConferir`, com no máximo três linhas (mutação não medida ou com equivalentes; finding bloqueante refutado pelo confirmador; arquivo de produção com mais linhas acrescentadas e o comando de `inspecionar-git.mjs diff` dele), e `numeros`, com testes, mutantes mortos, amostrados e candidatos, e iterações; grave os dois no Log de execução antes do resto do relatório.
Quando a primeira medição de Mutar ocorre no limite atual (terceira iteração ou posterior) e só restam sobreviventes reais, cabe um único reforço restrito dentro do orçamento, sem extensões posteriores. Da quinta em diante, exige concordância do arquiteto, sem nova estratégia. Ele confere a árvore medida, encaminha cada pedido à unidade responsável e limita o diff aos testes novos declarados. Depois executa Validar, Auditar, Revisar e Mutar com as regras normais do perfil. Cada pedido precisa de controle verde e morte da troca pelo comando do próprio reforço. Uma mudança fora desses arquivos, um bloqueante ou uma prova insuficiente encerra a tentativa. O relatório registra o motivo, as unidades, as trocas e as fases executadas em `continuacao`. Ao estimar o custo, inclua as chamadas das unidades responsáveis, as três conferências da árvore e uma passagem pelas fases de verificação. O bridge pode retomar essa mesma rodada em outro processo pelo diretório do run.
Todo terminal informa `numeros.agentes` por fase, papel e label e `numeros.duracaoMs`, do início
persistido ao primeiro fechamento do run. O replay de uma resposta existente preserva
a duração final e não soma novo despacho. Em falha operacional, o total usa pedidos com
resposta (inclusive erro) e `interrompidosSemResposta` discrimina pedidos sobrando no replay,
cujo despacho deve ser conferido no executor. IDs de pedidos são distintos de IDs de
agentes. Informe `agenteId` no envelope da resposta somente quando o executor expuser o ID real. A contagem de agentes distintos aparece quando toda chamada respondida tem identidade observada. Grave os dados no Log e compare-os à estimativa.

Solo permitido pelo contrato: branch aprovada → testes classificados pela coluna `Tipo` em reprodução (vermelhos por asserção) e preservação (verdes), cada um com comando próprio (implementação já presente: vermelho medido na cópia da base com `copia-base.mjs`, sem reverter) → registrar hashes → unidades sequenciais sem alterar testes → validações e hashes → autorrevisão pelas lentes do perfil e confirmação por releitura → até 3 iterações → diagnóstico ao humano. Sem nenhuma reprodução vermelha, o Solo não segue com exceção, nem com autorrevisão pelas lentes do perfil `maximo` (decisão do dono, 2026-11-03): a entrega passa para o Loop (bridge com subagentes) no perfil `maximo`, em run novo com `autorizacoesTdd` e o opt-in de custo registrado no Log; sem esse opt-in, ou sem subagentes, fica bloqueada no portão. Vale por fase, critério a critério, mesmo ao lado de outras reproduções vermelhas. Quando a entrega passa para o Loop com fases já implementadas no Solo, elas contam como implementação anterior: o run leva `baseRef` + `vermelhoNaBase: true`, e `autorizacoesTdd` cobre só os critérios sem vermelho. A limitação de independência precisa ser visível. Não marque esse modo como resultado verde emitido pelo bridge. Commit/push/PR são externos ao loop e exigem autorização própria.

## Evidência de qualidade (1.0.0)

O bridge mantém a resposta original de cada agente em `state.json`. A verificação complementar
extraída da SPEC segue nos pedidos e no resultado do controlador. Em `resultado.recoletas`, o
bridge registra fase, chamada e causa de cada recoleta solicitada. O executor efetivo continua em
`modelos.execucoes`.

Para concluir a revisão independente depois do Solo, vincule ao Log a revisão humana
no PR ou o parecer de um revisor em contexto independente autorizado sobre o diff
entregue. Registre **revisão independente pendente** enquanto essa evidência faltar.

Nos pedidos, quando `checks` vier como objeto, aplique todos os campos de `comuns` a cada entrada em `itens`. Confira os comandos, caminhos e dispensas na SPEC. Preserve o formato canônico no relatório e nas respostas do bridge.

O preflight inclui `quality`; perfis selecionados e sete IDs base são obrigatórios. Leia
[quality-contract.md](../../../shared/skills/dev-loop/references/quality-contract.md) e as especialidades.
O schema de validar exige `qualityExecutions` (cada check required/command, mesmos command e paths,
exitCode inteiro e output do alvo) e `qualityInventory` literal de `inspecionar-git.mjs quality`.
Esses comandos rodam em cada iteração, mesmo quando a validação longa do projeto é reaproveitada.
A lista autorizada do inventário reúne alvos, arquivos relatados, testes protegidos, apoio TDD e
SPEC. Novos extras precisam de reconciliação explícita; notas privadas não entram automaticamente.
Problema do inventário que vem só do relato do operário (arquivo relatado inexistente ou ignorado, arquivo novo não relatado) volta como correção, natureza `procedimento`, dentro do teto; não vira `erro`. Alvo `required` do contrato de qualidade ausente ou ignorado no inventário também volta como correção (origem `inventario-quality`, natureza `funcional`), sem auditoria nem lentes nessa iteração; erro alheio ao relato e ao contrato segue `erro` na fase Validar. Com `core.ignoreCase=true`, relato que difere do nome do git só na caixa volta no campo `aliases` do inventário (`requested` e `path`), e o harness usa o nome canônico no inventário, no relato e no diff da auditoria. Em monorepo, relato escrito a partir do pacote (`src/x.ts` por `apps/app/src/x.ts`) vai em `--relatados` (só os pedidos que vêm do relato, nunca alvo do contrato, teste, apoio ou SPEC); o helper troca o pedido que o git não conhece pelo único nome do git que termina em `/<pedido>` e está na entrega, se o pedido não existe no disco (nem ignorado), devolve o par em `naRaiz`, e o harness passa a usar o caminho a partir da raiz, salvo quando o nome já existia não rastreado antes do run. Sem candidato único, o relato volta como correção listando os nomes da entrega que terminam no caminho relatado. Falha do inventário ou do script de hashes relatada em `falhas` não é falha de validação do projeto: o desfecho é o da evidência, e `verde=false` explicado só por ela pede uma recoleta das falhas antes de valer como verde.
O apoio declarado pelo portão TDD é protegido por hash como os testes: apoio alterado depois do portão vira bloqueante automático (origem `apoio-intacto`, natureza `integridade-do-apoio`), e apoio com barra final, `ausente` ou `nao-regular` bloqueia o portão nomeando o caminho. A auditoria reporta `linhasRemovidasAcumuladas`: entrega que só remove código não é auditoria cega.
Copie `uninspected` e `errors` como o script os emite, sem nota sua: checks `review` são do auditor e não entram em `qualityInventory` nem em `qualityExecutions`. Entrada de `uninspected` que não é caminho, ou erro que não começa por `<caminho>: ` de um caminho de `uninspected` (fora da recusa global), dispara a recoleta (3.1.1). Não invente linhas de binário/excluído. Copie também `baseLines` quando presente. Arquivo textual
acima de 400 linhas que é novo, cruza o limite ou cresce mais de 40 linhas sobre a base exige
decisão em `decomposition`, confirmada por leitura semântica do auditor; legado dentro da margem
vira `quality.debitoDeTamanho`, e SPEC e Markdown ficam fora da medição.

Evidência com falha de formato não mata o run na primeira falha (3.0.4). A recoleta é única por campo e por chamada de origem: o controlador emite um pedido próprio com o prefixo `recoleta:` e o que falhou no prompt, registrado em `resultado.recoletas`. Se o bridge recusar o schema, corrija a transcrição no mesmo ID sem repetir a implementação.
O revisor recolhe `qualityReview` (`recoleta:quality-review:i<N>`); o operário recolhe `qualityExecutions`, `qualityInventory` e `execucoes` (`recoleta:quality-executions:i<N>`, `recoleta:quality-inventory:<tdd ou i<N>>`, `recoleta:execucoes:i<N>`), nunca o mecânico, só executando e copiando, sem editar nada.
Na segunda falha desses campos o desfecho é `erro` com `campo`, `chamada` e `recoleta` (o label), as duas mensagens em `detalhe` e `acao` que manda iniciar run novo, porque a mesma resposta voltaria do cache. A exceção é `execucoes`: na segunda falha a iteração leva o bloqueante de hoje (origem `portao-tdd`, natureza `evidencia`), cujo cenário cita a recoleta, e a iteração seguinte recolhe de novo.
Com orçamento adaptativo ou rodadas extras, o revisor também recebe `recoleta:escada:<unidade>:i<N>` quando falta relato consistente. Outra resposta insuficiente mantém a pendência. Confira `quality.autonomia.relatos`.
Recoleta válida não dispensa a prova: execução com `exitCode` diferente de 0, alvo `required` ausente, reprodução vermelha e dependência nova sem justificativa seguem como antes, e erro que o próprio script do inventário reporta não dispara recoleta.
Na Spec, uma transcrição inicial inválida mantém o portão fechado e a recuperação do stdout cabe ao executor principal. Essa fase usa o UUID do pedido no comando de inventário. O inventário também é medido cedo: `spec:inventario` depois de `spec:validar` e antes de `tdd:portao`, e `tdd:inventario` depois de `tdd:vermelho` e antes de qualquer implementação (não roda sem teste executável).
Filtro ativo sobre arquivo rastreado (driver `clean` ou `process`, como os dois que o Git LFS configura; a ação manda achar o nome com `git check-attr filter` e desligar os dois), flag `skip-worktree` ou `assume-unchanged`, índice unmerged e SPEC ausente ou ignorada bloqueiam antes da implementação, na fase Spec ou TDD, com o diagnóstico do script. Um alvo que ainda será criado pode estar ausente. Um rascunho não rastreado pode ficar na worktree se o inventário conseguir medi-lo. Se a leitura for recusada ou o arquivo mudar durante a medição, a saída identifica o caminho e o erro. Preserve o arquivo, combine com o dono o acesso de leitura ou um momento estável para a medição e siga a ação do terminal.
Alvo, arquivo alterado e, depois do portão, teste ou apoio que exijam decisão pela regra das 400 linhas (novo, cruza o limite ou cresce mais de 40 sobre `baseLines`) e não tenham entrada em `decomposition` também bloqueiam nessas fases, com o arquivo, a contagem e as linhas na base; a decomposição pede decisão do dono na SPEC.
Copie também o mapa `untrackedHashes` que o helper emitir. Quando o extra de `spec:inventario` reaparece na validação com a mesma impressão, o controlador dispensa a cobrança. Impressão diferente exige reconciliar a mudança e sua autoria. Se faltar a impressão atual, execute a recoleta pedida. A ausência de impressão no recibo inicial antigo exige conferir o arquivo com o dono e preservar a worktree. Em árvore grande a saída vem compacta (`omitidos`, `extrasIniciais`, `preexistentes`), com as impressões dos extras num registro no diretório temporário: conserve-o até o fim do run e copie esses campos como vierem.
Na validação, arquivo de produção acima de 400 linhas nessa situação volta como correção ao operário (origem `inventario-quality`, natureza `qualidade`), sem `erro`; teste ou apoio com hash do portão nessa situação bloqueia na fase Validar.
Teste ou apoio protegido removido depois do portão volta como bloqueante de arquivo intacto, mandando restaurar, mesmo quando o contrato o cita num check `required`.

A auditoria obrigatória em todos os perfis preenche `qualityReview` exatamente uma vez por check,
com evidence vinculada a cada alvo aprovado e finding para issue. Outro arquivo inventariado não
cobre o alvo. Dispensa precisa estar aprovada; SPEC pode documentar sua fonte e a inspeção limitada
de arquivos binary/deleted somente quando medida como texto, com linha dentro do limite.
O auditor recebe as execuções literais, inclusive output, e confronta alvo e relatório; exit 0
sem efeito verificável não prova o check. Execução completa que falhou funcionalmente segue
correção/revalidação; erro de ambiente mantém parada operacional e dado inválido é erro estrutural. Issues passam por confirmação real e
bloqueante separadas; somente bloqueante confirmado gera retrabalho. Incompletude estrutural é erro.
O relatório `quality` guarda contrato, iterações com execuções/inventário/revisão/confirmações e
limitações. Formato completo não substitui execução ou leitura real. Use run novo após completar
SPEC antiga; não tente retomar estado de pacote anterior. P11 considera fronteira e testabilidade,
não só contagem de chamadores. O corpus sintético documenta controles de qualidade. O principal confere a continuidade antes da ação. O piloto de aprendizados locais já permite consulta no planejamento e revisão. Cada gravação exige confirmação individual no próprio chat e usa Markdown local no workspace consumidor. Integrações externas ficam fora do piloto. A decisão sobre um roteador adicional continua pendente.

Para usar tipos disponíveis, informe `papeis` em args, por exemplo `{"revisor":"explorer"}`. O bridge conserva `papel` e preferências por papel, lê o contrato integral do pacote e emite `tipoAgente` na solicitação. Use esse tipo somente quando disponível, com custo autorizado, contexto independente e permissões conferidas no runtime (escrita limitada ao operário, sem delegação pelos revisores). Falta de autorização ou de restrição equivalente encerra o pedido com erro. O texto do papel não concede ferramentas nem o opt-in multiagente. MODELOS.md prevalece sobre qualquer modelo no contrato histórico.
