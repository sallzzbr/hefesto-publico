# Validação, revisão e mutação no bridge

As regras são as do domínio. Leia antes [validação e mutação](../../../shared/skills/dev-loop/references/validacao-e-mutacao.md) e, em [qualidade e ponytail](../../../shared/skills/dev-loop/references/qualidade-e-ponytail.md), **Contrato de qualidade**, **Inventário e relato do operário**, **Recoleta de evidência**, **Quando o inventário bloqueia ou devolve correção** e **Regras ponytail**. As regras do inventário ficam só no [contrato de qualidade](../../../shared/skills/dev-loop/references/quality-contract.md#execução-e-auditoria). Aqui fica só como responder a cada pedido pelo bridge. `baseRef` é sempre o SHA completo da origem aprovada.

## Inspeção Git somente leitura

Auditoria e lentes executam o comando emitido com
`<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/inspecionar-git.mjs diff`, da raiz física do
workspace. Ele separa working tree rastreada contra a origem aprovada, índice e novos arquivos relatados.
Resolva `declaradosNaoInspecionados` (relatados ausentes/ignorados) e confira `novosNaoIncluidos` contra a SPEC antes de declarar leitura completa; selecione paths
novos autorizados explicitamente, sem ler notas locais/segredos por conveniência. Binários
exigem inspeção própria. Falha não é diff vazio. Nunca prepare ou limpe stage durante revisão.
Se vier um índice no lugar do diff, leia por partes, como manda **Inspeção do trabalho**, no domínio. O pedido `recoleta:leitura:<chamada>` cobre só os arquivos que faltaram em `arquivosLidos`.
O comando emitido é `inspecionar-git.mjs diff <paths> <baseRef>`. A leitura rastreada cobre a base aprovada e os commits da entrega. O campo `comparadoCom` identifica a base medida. Argumento a mais ou base inválida saem com erro.

## Respostas da validação

O bridge mantém a resposta original de cada agente em `state.json`. A verificação complementar
extraída da SPEC segue nos pedidos e no resultado do controlador. Em `resultado.recoletas`, o
bridge registra fase, chamada e causa de cada recoleta solicitada. O executor efetivo continua em
`modelos.execucoes`.

Nos pedidos, quando `checks` vier como objeto, aplique todos os campos de `comuns` a cada entrada em `itens`. Confira os comandos, caminhos e dispensas na SPEC. Preserve o formato canônico no relatório e nas respostas do bridge.

- Execute cada comando do projeto em separado, todos mesmo depois de uma falha, e devolva em `validacoesExecutadas` comando, código de saída e resumo de cada um. Comando sem essa prova emite `recoleta:validacoes:i<N>` e, sem ela, o run termina em `erro`. Relato que não vira correção e comando que falhou sem valer como prova constam em `quality.iterations[].discardedFailures`.
- `qualityExecutions` traz cada check required/command com o mesmo comando e os mesmos caminhos, exitCode inteiro e output do alvo. Esses comandos rodam em cada iteração, mesmo quando a validação longa do projeto é reaproveitada.
- `qualityInventory` é o JSON literal de `inspecionar-git.mjs quality`. Copie `uninspected` e `errors` como o script os emite, sem nota sua: checks `review` são do auditor e não entram em `qualityInventory` nem em `qualityExecutions`. Copie também `baseLines`, `untrackedHashes`, `aliases`, `naRaiz` e `inalterados` quando presentes e, em árvore grande, `omitidos` (com todos os `nomes`), `extrasIniciais` e `preexistentes`.
- Cada falha da validação do projeto vem com `natureza` e `evidencia`; a classificação do teste da SPEC fica em `tipoFalha`. Uma divergência com a explicação de ambiente do mesmo comando volta para correção com as duas evidências. Validação vermelha sem causa pode emitir uma recoleta de `falhas`: identifique o comando e o erro observado. Uma segunda lista vazia termina em erro.
- A recoleta é única por campo e por chamada de origem: o controlador emite um pedido próprio com o prefixo `recoleta:` e o que falhou no prompt, registrado em `resultado.recoletas`. Quem recolhe cada campo e o que acontece na segunda falha estão em **Recoleta de evidência**, no domínio.
- O relatório verde (e o de verificação manual) traz `validacaoFinal`. Com `impressao` null ele é aceito, mas não há reuso.

## Auditoria e lentes

- O número de lentes segue o perfil aprovado, e a auditoria ponytail roda em todas as iterações, inclusive nas extensões. Despache só as lentes solicitadas, na ordem emitida.
- `origem`, `sinal` ou `buscaChamadores` vindos da lente são descartados, e o roteiro usa a lente efetivamente solicitada. Na confirmação de sinal da auditoria ou de bloqueante R3, o schema pede `real` e `bloqueante` separados. Toda confirmação exige `porque`. Não recrie esses julgamentos fora das solicitações.
- `qualityReview` cobre cada check exatamente uma vez, com evidence vinculada a cada alvo aprovado e finding para issue. O auditor recebe as execuções literais, inclusive output, e confronta alvo e relatório; exit 0 sem efeito verificável não prova o check. Formato completo não substitui execução ou leitura real.
- No modo adaptativo, respeite `estrategia:i<N>` do arquiteto e `parecer:i<N>` do revisor em contexto independente. Na correção de achados localizados, despache só as unidades solicitadas pelo bridge; validação e revisão continuam globais. Os limites estão em [quando o Loop pode continuar](../../../shared/skills/dev-loop/references/principios-e-continuidade.md#quando-o-loop-pode-continuar). Confira `quality.iterations[].poda`, `quality.autonomia` e `numeros.orcamento` quando presentes. Nunca reinicie para renovar orçamento ou contornar estado terminal.
- Achado bloqueante em teste da SPEC recebe confirmação independente. Para um defeito real e bloqueante, devolva `corrigivelSemEditarTeste` e a evidência em `porque`. Se a correção exigir emenda, o run escala: depois da autorização do dono, abra outro `RUN_DIR` com a mesma `baseRef` aprovada e `vermelhoNaBase: true`.

## Fase Mutar e conferência rápida (controlador 3.1.0)

A fase roda nos perfis balanceado e máximo quando a iteração fecharia verde; no perfil econômico ela não roda, e o relatório traz `mutacao.status: 'nao-medida'` com a causa.

- `mutar:medir:i<N>` (step `validar`, mecânica) pede um único comando de `mutantes.mjs medir`, com a base da entrega, os excluídos, os comandos dos testes da SPEC e dos reforços aceitos e, em `--projeto`, as provas legadas e os comandos de teste de `validacoes`. Execute-o da raiz física do workspace, em segundo plano e esperando o término (a medição leva minutos), e copie o JSON sem editar, inclusive `conferencia`.
- Se o processo terminar com código diferente de zero e stderr, sem JSON, envie `{ "resultado": { "falhaDoMedidor": { "exitCode": 1, "stderr": "<diagnóstico literal>" } } }` com o código efetivo. A falha fica em `mutacao` com fase e causa. Se o executor ou o agente cair antes de observar o desfecho do processo, confirme que a medição terminou, porque ela roda em segundo plano, e siga [Subagente que caiu](../../../CONTROLADORES.md#subagente-que-caiu): ela troca o código numa cópia descartável e não grava no workspace.
- Em `confirmar:mutante:i<N>`, o parecer do revisor precisa justificar o cenário ou a equivalência; sem justificativa, a fase termina em erro. Se o confirmador não respondeu, siga antes [Subagente que caiu](../../../CONTROLADORES.md#subagente-que-caiu): falta de parecer não vale como mutante equivalente.
- A unidade atribuída procura um teste do projeto que já falhe com a troca ou escreve caso novo em arquivo de reforço, e o declara em `reforcos[]` (`path`, `comando`, `mutante`). O bridge pode retomar essa mesma rodada em outro processo pelo diretório do run.

## Números do run

Os desfechos `verde`, `VerificacaoManual` e `escalado` trazem `paraConferir`, com no máximo quatro linhas, e `numeros`; grave os dois no Log de execução antes do resto do relatório. Todo terminal informa `numeros.agentes` por fase, papel e label e `numeros.duracaoMs`, do início persistido ao primeiro fechamento do run. O replay de uma resposta existente preserva a duração final e não soma novo despacho.

Em falha operacional, o total usa pedidos com resposta (inclusive erro) e `interrompidosSemResposta` discrimina pedidos sobrando no replay, cujo despacho deve ser conferido no executor. IDs de pedidos são distintos de IDs de agentes. Informe `agenteId` no envelope da resposta somente quando o executor expuser o ID real. A contagem de agentes distintos aparece quando toda chamada respondida tem identidade observada. Grave os dados no Log e compare-os à estimativa.
