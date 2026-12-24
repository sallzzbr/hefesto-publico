# Execução do controlador no Codex

Esta referência substitui integralmente a invocação e os modelos da plataforma histórica. Leia o RUNTIME da raiz do pacote. `PLUGIN_ROOT` abaixo significa a raiz física do pacote instalado, resolvida a partir da skill; não é uma variável de ambiente suposta. `RUN_DIR` é um diretório novo de execução dentro do workspace autorizado, fora do cache do plugin. Os comandos usam caminhos absolutos concretos, com quoting de shell; os marcadores são substituídos antes de executar.

## Leitura por fase

Não responda a um pedido só com este arquivo: leia antes o da fase dele. As regras do Loop estão no domínio, e cada arquivo diz qual referência ler. Aqui fica o que muda por causa do bridge.

| Quando | Leia |
|---|---|
| Antes do opt-in; host sem subagentes, sem o modelo pedido ou com `papeis` | [plano e modelos](plano-e-modelos.md) |
| Antes de `iniciar`, inclusive ensaio e retomada | este arquivo inteiro e [args](args.md) |
| Pedidos `spec:*`, `ensaio:*`, `tdd:*` e as recoletas deles | [portão no bridge](portao-no-bridge.md) |
| De `validar:*` em diante: auditoria, lentes, `mutar:*` e recoletas | [validação e revisão no bridge](validacao-e-revisao-no-bridge.md) |
| `concluido`, Solo ou relatório | [desfecho e Solo](desfecho-e-solo.md) |

## Base do run

Com SPEC indicada ou trabalho em curso, confira a [entrada pelo meio](../../../shared/skills/entregar/references/continuidade-e-retomada.md#entrada-pelo-meio).
Antes de `iniciar` um run novo de uma entrega, siga o [protocolo da base do Loop](../../../shared/skills/entregar/references/implementacao-e-validacao.md#base-da-entrega-no-loop).
Na raiz física da worktree da entrega, com a branch de trabalho ativa, execute:

```sh
node "<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/inspecionar-git.mjs" base-loop '<registros do Log em JSON>'
```

Em caso de recusa, resolva a origem antes de chamar o bridge. Com sucesso, grave a
saída como `baseRef` (o SHA completo da origem aprovada) no Log. Passe o objeto de registros como `origemBase` nos args. O preflight do controlador repete a conferência Git antes de liberar o Loop.
Use `proximo` para continuar um run já persistido com o pacote compatível.

## Contrato de replay

1. Valide os gates do domínio e autorização do escopo/custo; reaproveite a autorização registrada no Log quando escopo e custo não aumentaram, sem perguntar de novo (commit, push, PR e publicação continuam exigindo OK na sessão corrente). Escreva `args.json` com os campos de [args](args.md): objeto puro, sem wrapper, `scriptPath`, `tiering`, `modeloArquiteto` ou credenciais. O bridge escolhe o controlador pelo manifesto do pacote. Ele não chama modelo, API ou conector; os efeitos reais são executados por você e pelos subagentes autorizados.
2. Execute da raiz física do workspace. Neste pacote prefira a interface compacta
   `runtime/odin.mjs` sobre o bridge do [CONTROLADORES.md](../../../CONTROLADORES.md). Ela usa o mesmo estado e os mesmos
   controles. Com mapa aprovado, salve a saída exata de `plano` em arquivo ignorado ou
   externo e acrescente esse caminho após `args.json`. O adaptador aplica esse mapa a
   `execucaoCodex` antes de iniciar. Nunca combine o arquivo com `execucaoCodex` nos args.

   ```sh
   node "<PLUGIN_ROOT>/runtime/odin.mjs" iniciar "<RUN_DIR>" "<args.json>" "<mapa-aprovado.json>"
   ```

   O diretório pai do run precisa existir e ser gravável; `RUN_DIR` deve ser novo e, dentro do workspace, ignorado pelo Git (ex.: `.git/info/exclude`): o `state.json` muda depois da última validação, e um diretório de run não ignorado muda a impressão e desliga o reuso. Não escreva os args dentro de `RUN_DIR` antes de iniciar: grave `args.json` fora do workspace (diretório temporário) ou num caminho ignorado pelo Git, e `resposta.json` dentro de `RUN_DIR`. Arquivo não rastreado e não ignorado no workspace conta como alteração anterior à implementação e muda a impressão. O controlador é o arquivo byte-idêntico listado abaixo, dentro de shared; nunca o importe para substituir o protocolo com um loop de prosa.
   Em herança ou com preferências já explícitas nos args, omita o último argumento.
3. Em `status: "aguardando"`, cada item de `solicitacoes` resume `id`, `papel`, `label`,
   `fase`, `parametros` e eventual `tipoAgente`. Despache uma única vez por ID, salvo no
   reenvio de [Subagente que caiu](../../../CONTROLADORES.md#subagente-que-caiu). Um ID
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

   O exemplo ilustra o envelope, não um resultado válido para todos os papéis. Inclua `modeloEfetivo` somente se a ferramenta disponibilizou a identidade real do executor (string). Não deduza modelo da sua preferência, do nome do papel ou dos tiers legados. Ausência significa desconhecido/não informado. Falha real usa `{"erro":"causa concreta"}` em vez de resultado falso; não envie resultado e erro juntos. Se o subagente não respondeu, siga antes [Subagente que caiu](../../../CONTROLADORES.md#subagente-que-caiu). Se o bridge recusar o schema, corrija a transcrição no mesmo ID, sem repetir a implementação.

   Dois pedidos exigem prova do histórico do executor antes da resposta: [`spec:inventario`](portao-no-bridge.md#inventário-da-spec) e [`tdd:vermelho` medido na base](portao-no-bridge.md#vermelho-medido-na-cópia-da-base).
6. Persista a resposta com:

   ```sh
   node "<PLUGIN_ROOT>/runtime/odin.mjs" responder "<RUN_DIR>" "<request-id>" "<resposta.json>"
   ```

   Use o retorno direto. Só para retomar após interrupção ou perda da resposta, execute

   ```sh
   node "<PLUGIN_ROOT>/runtime/odin.mjs" proximo "<RUN_DIR>"
   ```

   Inspecione cada retorno e repita até `status: "concluido"`. O bridge valida schema e id pendente antes de aceitar; resposta rejeitada não vale como execução concluída. Não responda id antigo ou pertencente a outro run. Se `responder` já trouxe saída atual, use-a sem repetir trabalho. `proximo` recupera estado persistido após interrupção; não requer reiniciar o run. Se uma decisão humana for necessária no meio do run, faça antes o trabalho que não depende dela, pare e pergunte (a pergunta encerra o turno); o estado persiste e `proximo` retoma depois da resposta. Efeito cuja resposta não foi persistida só se repete nas condições de [Subagente que caiu](../../../CONTROLADORES.md#subagente-que-caiu).
7. `concluido` é término do controlador, não aprovação: leia `resultado.status` e trate cada desfecho por [desfecho e Solo](desfecho-e-solo.md). Preserve relatório e execuções reais. Não atribua aliases/fallbacks históricos a modelos Codex. Não invente API de retomada: `resumeFromRunId` pertence à invocação legada; aqui a retomada é `proximo`. Um terminal erro/escalado não se resolve apagando state.json: corrija a causa, obtenha a decisão humana exigida e confira efeitos existentes antes de um run novo. Versão nova do pacote exige run novo, sem editar estado nem o controlador; arquivo estranho ao pacote se resolve como em [args](args.md#antes-de-iniciar).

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
