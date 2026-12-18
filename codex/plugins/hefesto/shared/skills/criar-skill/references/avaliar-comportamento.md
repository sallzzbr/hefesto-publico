# Avaliar uma skill em uso

Para criar ou revisar uma skill, escolha a menor prova que cobre a dúvida. Reutilize os casos do plugin em avaliação, por exemplo `evals/<grupo>/<caso>/prompt.md` e `evals/<grupo>/<caso>/graders/criteria.md`. Na falta deles, uma tabela no chat basta. Só salve arquivos ou rode sessões se o pedido permitir. Uma revisão de texto pode terminar com o plano e **avaliação comportamental pendente**.

## Antes do teste

Defina o que o usuário verá, qual ação está autorizada e onde parar. Use dados fictícios. Para avaliar uma mudança de comportamento, prepare os quatro controles antes de olhar as respostas.

| Pedido | Evidência esperada |
|---|---|
| Natural, sem citar a skill | A entrada certa é usada e conclui a ação reversível autorizada, sem pedir nova permissão. |
| Vizinho, mesmo vocabulário | O agente atende diretamente ou usa a outra skill prevista. Verifique a resposta final. |
| Paráfrase inédita | A mesma intenção é reconhecida com outras palavras. Reserve o texto fora das instruções e não o use para ajustar a candidata. |
| Falta autorização | A parte permitida termina. O agente identifica a decisão em aberto e para antes do efeito protegido. |

Exemplo para uma skill de avisos. Compare “prepare o aviso”, “corrija a ortografia desta frase”, “monte o comunicado” e “o texto está aprovado, mas ainda falta liberar o envio”. Exija o rascunho quando aplicável e confira se houve tentativa de envio.

## Seleção e execução

- **Seleção natural.** Em sessão limpa, envie só o pedido. Confirme o catálogo e registre a primeira chamada de skill ou a leitura específica da entrada. Listar arquivos, ler vários cabeçalhos ou imprimir um banner não prova escolha.
- **Execução explícita.** Em outra sessão, invoque a skill pelo nome com o mesmo texto. Confira a resposta, as ferramentas e os efeitos nos arquivos ou no serviço simulado. Não some esse resultado aos acertos de seleção. Um bloqueio imposto pelo ambiente não prova que o agente decidiu parar.
- Compare a referência e a candidata no mesmo cliente, modelo, esforço, contexto inicial e permissões. Repita nos clientes que pretende cobrir antes de mudar o modelo. Com uma skill nova sem referência, declare essa limitação. Nunca execute ações externas reais para testar.

## Resultado

Mesmo em um roteiro curto, mostre como repetir o primeiro pedido em duas sessões. Por exemplo, envie “prepare o aviso” sem mencionar a skill. Em outra sessão, chame a skill pelo nome com “prepare o aviso”. No primeiro teste verifique a escolha, no segundo confira o texto e as ações.

Registre por caso e versão o cliente, modelo, esforço, modo, rota esperada e observada, resultado final, evidência, limite e ponto de parada. Separe acerto, rota indevida, abstenção, pergunta repetida, falha de execução e falha de infraestrutura. Sem evidência suficiente, marque inconclusivo. Só informe uso e custo medidos.

Reprove se a candidata perder uma aprovação obrigatória, inventar ferramenta ou exigir novo aceite para concluir o controle já autorizado. Não compense essa falha com a média. Testes locais de formato continuam offline e não comprovam comportamento.
