# Controladores de Odin, Mimyr e Hermes no Codex

Leia este arquivo depois do [RUNTIME.md](RUNTIME.md) e antes de iniciar, responder ou retomar um run.

Pré-requisito: Node.js 22 ou posterior. O adaptador `runtime/bridge.mjs` reutiliza os controladores de domínio e emite solicitações JSON para o Codex executar. Não chama modelo/API. O estado contém argumentos e respostas e fica num diretório novo escolhido no workspace, fora do Git (ignorado, por exemplo, em `.git/info/exclude`); trate-o como dado do projeto.

No Odin, use `runtime/odin.mjs` no lugar de `runtime/bridge.mjs`. `iniciar`, `proximo` e `responder` são os mesmos; a lista de solicitações vem resumida, e `pedido "<run-dir>" "<id>"` traz o pedido inteiro, com `prompt` e `schema`.

1. Resolva inputs, permissões e pré-requisitos na skill nativa. Escreva `args.json` com os argumentos do controlador indicado pela skill e, somente se solicitado, `execucaoCodex` conforme [MODELOS.md](MODELOS.md). O pacote seleciona seu próprio controlador.
2. Inicie com `node "<PLUGIN_DIR>/runtime/bridge.mjs" iniciar "<run-dir-novo>" "<args.json>"`. O diretório pai deve existir; o diretório do run deve ser novo.
3. Se `status` for `aguardando`, leia `solicitacoes`. Cada uma contém `id`, `label`, `papel`, `prompt`, `schema`, `modeloSolicitado`, `effort` e `fase`. Leia o papel e execute o prompt com ferramentas reais. Prompts podem mencionar paths legados: aplique a tradução do RUNTIME antes de executar comandos. Preserve caminhos de workspace e argumentos específicos do usuário.
4. Grave a resposta em JSON: `{"resultado": <objeto conforme schema>, "modeloEfetivo": "<nome conhecido>"}`. Omita modelo desconhecido. Em falha operacional, use `{"erro": "causa observada"}`. Isso encerra o run sem fallback; preserve e reconcilie respostas e solicitações interrompidas conforme MODELOS.md. Antes de enviar `erro` por um subagente que não respondeu, leia [Subagente que caiu](#subagente-que-caiu). Não invente resultados, hashes, execução de testes ou aprovações. Os helpers de hashes/IDs devem ser realmente executados; anexe sua saída literal.
5. Entregue: `node "<PLUGIN_DIR>/runtime/bridge.mjs" responder "<run-dir>" "<id>" "<resposta.json>"`. O adaptador valida o envelope e schema antes de salvar; rejeita ID que não esteja pendente e pacote alterado durante o run.
6. Para retomar, use `node "<PLUGIN_DIR>/runtime/bridge.mjs" proximo "<run-dir>"`. Respostas salvas são reproduzidas; não execute de novo trabalho já respondido. Se houve efeito externo mas a resposta não foi salva, reconcilie o estado real; a ação só se repete nas condições de [Subagente que caiu](#subagente-que-caiu). O adaptador não oferece transação sobre ferramentas externas.
7. `status: concluido` significa que o controlador terminou. Confira `resultado.status` e os bloqueios: encerramento não significa aprovação. Registre o relatório e pendências. Não promova bloqueado/escalado/revisão pendente a validado.

Solicitações independentes podem ser executadas em paralelo quando autorizado; envie as respostas ao estado uma por vez. A trava impede duas gravações simultâneas. Se ocorrer interrupção durante a gravação, preserve e examine `state.json`, `state.tmp` e `.lock` antes de retomar; não apague evidências nem force replay de efeitos externos.

## Subagente que caiu

Queda de rede, limite de uso ou interrupção não é resposta. Confirme que o subagente terminou e confira o que ficou gravado. O mesmo pedido pode ser reenviado quando o papel só lê ou quando dá para provar que nada foi gravado. Nesse caso não envie `erro`: sem resposta, o pedido continua pendente, e você despacha de novo o mesmo `id`, com o mesmo `prompt` e `schema`. Se a causa continuar, pare e avise; `proximo` retoma o run depois.

Na dúvida, ou se algo foi gravado, envie `erro`. Geração paga ou mudança em serviço externo que ficou sem resposta é sempre dúvida.

## Recuperação manual após interrupção

Não há remoção automática de trava órfã. Um processo encerrado à força pode deixar `.lock` ou `state.tmp`; `EEXIST` indica que é preciso reconciliar antes de gravar de novo.

1. Leia `.lock`: contém PID, host e início da operação. Confirme no host indicado que esse processo terminou e que não há outro comando bridge usando o run. PID existente, host diferente ou arquivo incompleto exigem investigação; não remova a trava por idade. Se o arquivo estiver vazio, use a evidência do processo que foi interrompido, sem presumir encerramento.
2. Preserve cópias de `state.json`, `.lock`, eventual `state.tmp` e da resposta JSON que seria entregue em uma pasta de diagnóstico do workspace. Leia `state.json` e execute `proximo` (somente leitura). Se o ID já não estiver pendente, a resposta pode ter sido salva antes da interrupção; siga apenas o trabalho ainda emitido.
3. Depois de confirmar a ausência de processo escritor, renomeie `.lock` e eventual `state.tmp` para nomes únicos de diagnóstico, fora dos nomes reservados. Não promova `state.tmp` sobre `state.json`: a versão persistida é a autoridade de replay. Renomear preserva a evidência e libera a próxima gravação atômica.
4. Se o ID continuar pendente e houver resposta JSON completa, reenvie a mesma resposta usando `responder`. Não execute o trabalho externo outra vez. Se a resposta se perdeu, reconcilie os artefatos/efeitos já existentes para reconstruir a evidência. Se não der, siga [Subagente que caiu](#subagente-que-caiu).

O schema verifica estrutura, não veracidade. A evidência depende da execução observável pelo Codex. Testes técnicos com respostas sintéticas não substituem avaliação comportamental com modelos, conectores e dados sintéticos.
