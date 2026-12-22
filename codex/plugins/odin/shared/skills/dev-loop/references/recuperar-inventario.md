# Recuperar o inventário e o vínculo do vermelho

> Leia quando o run parar em `spec:inventario` ou quando faltar o vínculo da execução na cópia da base.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## Recuperar o inventário inicial

O decisor é o principal que opera o runtime. O sandbox de Workflow recebe somente o objeto de `agent()` ou ausência de resposta. O checksum vincula os dados transportados ao comando e à raiz física; não autentica autores. A prova de execução é o evento da ferramenta e seu stdout. Nunca complete a conferência, nem invente um evento a partir de uma frase do mecânico.

Se o controlador parar em `spec:inventario`, use o **Transcript dir devolvido pela invocação deste Workflow**. No `journal.jsonl`, ligue o único `started` desse label ao `result` pela chave e pelo agentId. Leia o `agent-<agentId>.jsonl` completo dessa chamada, do pedido à resposta final, e confira o comando, o cwd, o tool_use e o tool_result correspondente. Sequência truncada, outro run, comando ambíguo, resultado interrompido ou falta de acesso deixam a causa indeterminada. O contador de usos da fase inclui outras ferramentas.

- Com histórico completo e **nenhuma chamada** ao comando, registre no Log o run, o pedido, zero chamadas e a reserva da única tentativa adicional **antes** de executar o comando literal do terminal em leitura. Se a reserva já existe, só recupere o stdout daquela tentativa. Sem resultado preservado, encerre.
  Execute a tentativa com `node <scriptsDir>/recuperar-inventario.mjs <paths-json> [base] --pedido <UUID-do-pedido>` da mesma raiz física. O UUID do preflight fixa a reserva no temporário do mesmo usuário e da mesma máquina. Mantenha esse temporário nas retomadas. O helper reserva o pedido antes da medição e devolve o stdout preservado em chamadas posteriores.
- Com uma **recusa observada**, registre o erro literal da ferramenta, a contagem e portão fechado. Corrigir a permissão exige uma decisão fora dessa tentativa.
- Com **stdout original** já medido, transcreva esse resultado diretamente. Uma transcrição ilegível pode ser corrigida lendo o mesmo stdout. A contagem de chamadas não muda.
- Com **histórico inacessível**, registre contagem desconhecida e portão fechado.
- Com **saída cortada** pela ferramenta, registre o tamanho e o limite. Não complete o JSON por fora: inicie run novo com o plugin atualizado, que mede com `--compacto`.

Apenas para o mesmo run, com a mesma worktree, base, SPEC e argumentos conferidos e sem alteração interveniente, use `resumeFromRunId` da invocação original e acrescente aos args `recuperacaoInventarioSpec: {idEvidencia, origem, causa, qualityInventory}`. A origem identifica run, pedido e evento de medição. A causa é `sem-tentativa` ou `stdout-original`. Consulte o Log antes de retomar. O controlador confere de novo o stdout para os mesmos caminhos, base e workspace antes de considerar a fase TDD. Se a retomada oficial ou a identidade do estado não puder ser confirmada, conserve a parada. Registre separadamente os despachos de agente e as chamadas do comando.

Em todo vermelho medido na cópia da base, inclusive com hashes íntegros, o principal usa o Transcript dir do Workflow interrompido. No journal e no transcript integral de tdd:vermelho, confira o stdout de criação, **o cwd real e o resultado de cada comando de teste** e a remoção do mesmo diretório. Havendo duas cópias, identifique em qual todos os testes foram efetivamente executados. Uma resposta do mecânico, a existência de um recibo e um comando de criação isolado não demonstram execução. Com os eventos inequívocos, retome com resumeFromRunId e acrescente `vinculoExecucaoTdd: {idEvidencia, origem, dir, sha, hashesDosTestes}` aos mesmos argumentos. Copie o UUID do terminal. Extraia diretório, SHA e mapa de hashes do stdout de criação identificado no histórico original do executor. Nunca preencha esse mapa com a resposta do mecânico ou com uma leitura atual da worktree. Em origem registre run, agente e eventos de criação, teste e remoção. A troca do localizador, o histórico incompleto ou um estado de worktree diferente mantêm o TDD fechado. Se o stdout observado, a transcrição e os hashes congelados concordarem, o controlador prossegue diretamente. Quando a transcrição falha ou um vínculo legado traz apenas diretório e SHA, o novo revisor recebe o localizador conferido e lê exclusivamente o stdout preservado. Conserve o recibo até encerrar a entrega.
