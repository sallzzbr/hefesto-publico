# Portão no bridge: SPEC, ensaio e TDD

As regras do portão são as do domínio. Leia antes **Tipos de teste** e **Comando de cada teste**, em [portão TDD](../../../shared/skills/dev-loop/references/portao-tdd.md). Num bloqueio, com código pronto ou com teste existente na SPEC, leia dali só a seção do motivo, que a tabela **Leitura por fase** do [contrato](../../../shared/skills/dev-loop/CONTRATO.md#leitura-por-fase) indica. No ensaio, leia também [ensaio do portão](../../../shared/skills/dev-loop/references/ensaio-do-portao.md). Aqui fica só como responder a cada pedido pelo bridge. Os scripts citados ficam em `<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/` e rodam da raiz física do workspace. `baseRef` é sempre o SHA completo da origem aprovada.

## SPEC, unidades e testes existentes

- No primeiro pedido `spec:ids`, execute integralmente o comando emitido com `--quality --origem-loop`. Ele confere a branch ativa e se a origem é ancestral. O bridge só libera o julgamento da SPEC após receber o mesmo SHA em `baseConferida`.
- A resposta de `spec:ids` traz os IDs, os tipos da coluna `Tipo`, o contrato de qualidade, as `unidades` (arquivos lidos por script da coluna **Arquivos/área**) e os casos aprovados em **Testes existentes que esta entrega altera**. Transporte as listas literais.
- Quando houver casos, `spec:hashes-legados` mede os arquivos no commit-base com `hashes-testes.mjs --base`. Transporte a saída literal.
- Em conflito com uma expectativa fora da lista, informe caminho, caso e critério em `falhas[].testeLegado`, com a saída observada em `evidencia`. `legados:conflito:i<N>` confere a existência do arquivo na base, e o run escala na mesma iteração quando confirma o legado.
- Provas em `provasLegadas[]` não são medidas no portão: rodam como `L1..Ln` em cada `validar:i<N>`. O formato e os limites estão em **Testes existentes previstos na SPEC**, no portão TDD.

## Inventário da SPEC

Em `spec:inventario`, o decisor é o executor do pedido pendente. O bridge conhece o id e o envelope persistido; não observa as ferramentas do executor.

1. Antes de responder, confira no histórico do **mesmo id** o comando exato, cwd, exit e stdout. Use os eventos integrais de chamada e de retorno do turno vinculado a esse pedido, com começo e término observados, ou o histórico direto e completo da própria execução.
2. O stream de apresentação de `codex exec --json` pode omitir um comando negado pelo sandbox. Zero itens `command_execution` nesse stream, resumo do subagente, `state.json` ou ausência de mensagem nunca prova zero chamadas. Um aviso de sandbox sem vínculo com o pedido também não atribui a causa. Se houver só o stream parcial, encerre com histórico inacessível.
3. Se o mecânico alegou indisponibilidade e o histórico completo mostra zero chamadas, registre no diretório do run a reserva para esse id **antes** de executar uma única vez o comando em leitura. Na retomada, uma reserva existente só permite consultar a saída já obtida.
4. Use `node <scriptsDir>/recuperar-inventario.mjs <paths-json> [base] --pedido <UUID-do-pedido>` com o UUID literal do comando, da raiz física do projeto. A reserva fica no temporário externo do mesmo usuário e máquina, em um único arquivo por UUID. A reserva exclusiva do helper impede a segunda medição mesmo após interrupção.
5. Recusa observada retorna envelope `erro` com id, contagem e diagnóstico literal. Histórico inacessível retorna `erro` com id, causa e contagem desconhecida. Com stdout medido, envie o JSON literal inclusive `conferencia`; uma eventual recoleta apenas retranscreve o mesmo stdout.
6. Registre a causa, a contagem de execuções do comando e o próximo pedido ou terminal do bridge. O bridge não importa histórico de outro executor nem precisa de `resumeFromRunId`.

## Ensaio

Com `importAliases`, o pedido `ensaio:aliases` executa `modulo-ausente.mjs --conferir-aliases '<importAliases>' <baseRef>`: transcreva o JSON literal em `conferenciaDosAliases`. O run termina em `ensaiado` ou `bloqueado` na fase `Ensaio`, com todos os impedimentos em `ensaio.bloqueios`.

## Medição do portão

- Execute o comando indicado pelo controlador, um teste por vez. Copie o `exitCode` literal, o diagnóstico em `resumo` e, na base, o `moduloAusente` observado. O sentido de 85 e 86, a cobertura mínima e as opções de cada runner estão em **Comando de cada teste**, no portão TDD.
- Na medição independente da worktree, execute `hashes-testes.mjs --impressao` antes de rodar os testes e ao terminar. Preencha `impressaoAntes` e `impressaoWorktree` com esses resultados. Em `recoleta:execucoes:tdd`, repita as duas medições em torno dos comandos dos IDs pedidos e envie também os hashes dos arquivos protegidos.
- Em `recoleta:comandos:tdd`, confira em leitura o arquivo, a classe e o método declarados. Devolva somente os comandos dos IDs solicitados. Ao executar o comando emendado com `-v`, copie em `resultadoUnittest` as linhas literais em que o runner identifica o método e registra seu resultado, incluindo a descrição se o status aparecer em outra linha. Para um subteste use a linha que traz o método, o parâmetro e o resultado. Em `resumo`, registre a mensagem de falha observada. Use os dois campos também nas validações seguintes.
- Em `tdd:modulo-ausente`, o mecânico executa uma vez cada comando `modulo-ausente.mjs --compacto [--aliases '<importAliases>'] <baseRef> <teste> '<comando>'` pedido e transcreve o JSON literal do stdout, uma linha curta com `conferencia`, em `medicoes[].saida`; sem JSON, o stderr literal vai em `falha`. A impressão da worktree antes e depois das execuções vai em `impressaoAntes` e `impressaoDepois`. O controlador decide se o import conta como vermelho.
- `inspecionar-git.mjs acrescimos '<testes da SPEC>' <baseRef>` mede o que cada teste da base perdeu e ganhou: transcreva o JSON literal em `acrescimos` (cada item traz uma conferência CRC-32).
- Cada hash vem como `<sha256>-<conferência>`: transporte o valor inteiro, sem reformatar. Em `tdd:hashes` ou `hashes:i<N>`, responda executando o helper de novo, nunca corrigindo o valor à mão.
- Depois de uma interrupção, `proximo` devolve o pedido pendente com o mesmo ID.

## Vermelho medido na cópia da base

- Em `tdd:vermelho` com medição na base, use `--recibo original`. O helper guarda em `<dir>.recibo.json` o stdout da criação da cópia em que os testes serão executados. Guarde o arquivo mesmo depois de remover a cópia.
- Registre em `copiaBase.dir` o diretório em que o vermelho foi executado. Transporte a saída do helper da cópia em `copiaBase.hashesDosTestes` (testes da SPEC) e a medição da worktree em `hashesDosTestes` (testes e apoio). Todo teste precisa conferir nos dois mapas.
- Antes de responder ao pedido, confira diretamente no histórico integral a criação, cwd e saída de cada teste e a remoção. Se a mesma cópia fez todas as execuções, acrescente ao envelope **fora de resultado** `execucaoDaCopia: {dir, sha, origem, hashesDosTestes}` com os valores observados e os localizadores dos eventos, inclusive com hashes íntegros. Extraia o mapa do stdout de criação no histórico original do executor, jamais da resposta do mecânico ou de uma medição atual.
- Resposta do mecânico, recibo de criação isolado ou histórico inacessível não bastam. Sem observação deixe o campo ausente e encerre por falta de prova. O bridge associa a observação ao id do pedido e ao run, e o controlador compara os hashes com os testes congelados.
- Se o controlador pedir `recoleta:hashes-copia:tdd`, forneça esse registro ao revisor em leitura. Ele confere o diretório e o SHA antes de transcrever somente `dir`, `sha` e `hashesDosTestes` daquele stdout. Se o registro faltar ou vier de outra cópia, a resposta é `{}`. Medir outra cópia ou a worktree perde a ligação com a execução original.
- Na retomada, quando `tdd:portao` classifica um caminho da unidade como apoio, o bridge pode pedir ao revisor uma recoleta de `apoio` em leitura. Preserve os testes e a worktree.
