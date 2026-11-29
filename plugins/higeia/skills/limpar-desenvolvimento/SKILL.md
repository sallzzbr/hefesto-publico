---
name: limpar-desenvolvimento
description: "Measure and clean development caches and older simulator runtimes on macOS. Use when o usuário pedir para limpar o cache de módulos do Xcode, medir caches de desenvolvimento, simuladores antigos, ambientes recriáveis do cache uv, espaço liberável em GB ou percentual do disco por categoria."
---

# Diagnosticar caches de desenvolvimento e simuladores

No macOS, mostre quanto espaço cada ferramenta pode devolver e quanto depende de aposentar simuladores. Execute com Node.js 22+ no workspace atual:

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/diagnostico.mjs" desenvolvimento
```

Para incluir skills, worktrees e resíduos de IA no mesmo total, execute o coletor em modo `espaco --desenvolvimento` com `--root "<diretório>"` para cada raiz de projetos ou worktrees do pedido. Use a saída JSON dessa execução para descontar sobreposições. O diagnóstico usa as pastas padrão locais e o registro de imagens do CoreSimulator. Ele lê os plists com o plutil do macOS e dispensa iniciar o simulador.

## Primeira ação de limpeza no macOS

Para uma limpeza de desenvolvimento, ofereça a regra de módulos implícitos do Clang no cache padrão do Xcode. Requer Python 3.8+, Xcode com SDK de macOS e Foundation. Uma consulta geral de espaço usa apenas o diagnóstico acima.

```sh
python3 -B "${CLAUDE_PLUGIN_ROOT}/scripts/cache-modulos.py" prever
```

Apresente a quantidade, GB decimais, percentual do volume e custo de recompilar. O filtro exige diretório de hash, nome de módulo, formato binário CPCH e arquivo regular com um único vínculo. Outros formatos permanecem no cache. Se o usuário pediu a limpeza, reaproveite a autorização para o lote apresentado. Em um pedido só de prévia, termine aqui.

```sh
python3 -B "${CLAUDE_PLUGIN_ROOT}/scripts/cache-modulos.py" aplicar "<plano>"
```

O executor compara a identidade dos itens com a prévia e verifica compiladores e arquivos abertos. Ele isola os originais em uma pasta irmã, importa Foundation pelo Clang e expurga somente o lote conferido. Depois repete a compilação. Falha antes do expurgo inicia a devolução dos originais. Em caso de interrupção ou colisão, confira a pasta informada e restaure os arquivos pendentes pelos caminhos relativos dentro de ModuleCache.noindex, preservando qualquer arquivo novo. Uma reserva anterior impede outra aplicação.

Informe o ganho líquido com `variacaoLivreGB` e `percentualLiberado`, inclusive valores negativos. Compare com `reducaoCacheBytes` e o potencial previsto. O espaço disponível é medido no mesmo volume antes da operação e depois da compilação final. Outros processos e snapshots podem influenciar a variação. A prova cobre a importação do framework pelo SDK local.

## Saída

Agrupe por ferramenta em cada volume. Mostre `potencialGB` e `percentualDaCapacidade` dos caches ou candidatos condicionais. Adicione uma coluna com `revisarGB` e `percentualEmRevisao` para os dispositivos ou versões que ainda requerem decisão. Identifique a versão substituta, os dispositivos associados e se o tamanho vem da imagem, dos dados locais ou do cache do sistema. Mostre os subtotais, a soma dos dois cenários e a capacidade usada no denominador. Use GB decimais e arredonde só para exibição.

## Como orientar a decisão

- Explique o que pode ser reconstruído. Uma imagem de iOS fornece o sistema a vários iPhones e iPads virtuais. Cada dispositivo tem identificador e dados próprios. Recriar o mesmo modelo com uma imagem compatível produz um dispositivo novo. Apps podem ser reinstalados, e o estado anterior exige recuperação própria.
- Por versão, informe modelos, quantidade com inicialização registrada e apps observados. Para dispositivos desligados sem inicialização, apps ou contêineres de dados observados, mostre o espaço real do grupo e confira referências ao identificador antes de sugerir recriação. A ausência desses sinais ainda permite existir mídia ou configuração local. Aparelho com sinais de uso, estado ativo ou leitura inconclusiva fica preservado até esclarecer o valor dos dados.
- Para avaliar uma imagem anterior, explique quais aparelhos e testes dependem dela. Procure o modelo, versão ou identificador nos scripts dos projetos pertinentes quando conhecidos. A configuração permite indicar um consumidor provável. A data isolada não comprova abandono. O tamanho da imagem, o cache do sistema e os dados de cada aparelho são parcelas distintas.
- O uv instala programas Python e mantém um cache compartilhado de pacotes e de ambientes que podem conter muitos pacotes. Se a dúvida for sobre um programa específico, confira o executável, seu recibo de instalação e onde ele grava os dados do usuário. A lista de ferramentas instaladas ajuda a localizar consumidores. Para atribuir bytes, identifique o pacote ou o executável dentro do ambiente medido e informe se ele aparece em mais de um. Mantenha em revisão a parcela cuja liberação a ferramenta ainda precisa apurar. Comandos de manutenção podem efetivamente apagar dados.
- Quando a pergunta for sobre os GB dos ambientes do uv, rode o coletor no modo `uv --executavel "<comando>" --root "<projeto>"`. Use uma raiz por projeto consumidor, repetindo a opção. Omita o filtro de executável para medir todos os ambientes arquivados. O resultado detalha a parcela do arquivo de pacotes já inventariada pelo modo desenvolvimento. Somá-la novamente duplica a contagem. Separe ambientes com arquivos abertos, dependentes conhecidos, evidência incompleta e candidatos recriáveis. Compare as assinaturas de Python e dos nomes e versões de pacotes. Uma composição igual não demonstra igualdade dos arquivos nem ausência de dados locais. Confira a configuração de quem chama a ferramenta, o caminho do banco persistente e as condições para reinstalar. O prune do uv alcança também outros ambientes em cache. Explique esse alcance antes de propor manutenção.
- Para decidir sobre um ambiente de ferramenta conhecido, confira o comando e as versões exigidas pelo consumidor. Quando possível, ensaie a recriação fora do cache real, com a execução restrita a uma área descartável, sem reutilizar o ambiente antigo ou acessar o banco pessoal. Confira primeiro a inicialização e depois uma operação representativa sobre dados descartáveis. Se a receita atual falhar, preserve as combinações funcionais até que o consumidor use uma receita testada. Um ensaio do prune em uma cópia dos índices mostra quais entradas seriam atingidas. Só o teste funcional mostra se o consumidor voltaria a operar.
- Quando o pedido for reduzir a quantidade de simuladores, consulte o comando de teste do projeto. Identifique se cria um aparelho, abre um existente ou exige um já ligado, e se uma tarefa especializada exige um modelo ou versão. Proponha o conjunto mínimo para o trabalho habitual e os modelos a recriar sob demanda. Para um cenário de retirada, some os aparelhos dispensáveis. Inclua a imagem e o cache associado apenas se toda a versão puder sair. Apresente esse cenário à parte da estimativa padrão até o dono dispensar o estado local.
- Indique as lacunas da leitura. Blocos compartilhados pelo APFS podem reduzir o ganho real.

## Retirar dispositivos e imagens iOS por ID

O diagnóstico e o plano por modelo ajudam a escolher. Para a retirada, monte uma prévia com os UUIDs do dispositivo a preservar, dos dispositivos a excluir e das imagens a retirar. Repita cada opção conforme a seleção e omita as categorias sem alvos. Use os UUIDs de imagem do registro que o Xcode mostra em `xcrun simctl runtime list -j`.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/plano-ios.mjs" prever --manter "<UDID>" --dispositivo "<UDID>" --imagem "<UUID>" > "<plano.json>"
```

Mostre o modelo, a versão, o ID e o tamanho informado pelo Xcode para os dados, os logs e a imagem. Um campo nulo indica tamanho indisponível. Excluir um aparelho apaga os dados locais dele, inclusive apps, mídia e configurações. Recriar o modelo gera um aparelho novo. Para repor uma imagem, procure a versão em Xcode > Settings > Components. [Componentes do Xcode](https://developer.apple.com/documentation/xcode/downloading-and-installing-additional-xcode-components)

Para cada imagem, indique os aparelhos dependentes que precisariam sair e confira os testes dos projetos que precisam daquela versão. Mostre o campo `coberturaDependencias` da prévia. Ele identifica o conjunto padrão, o Previews e o XCTestDevices da conta atual quando encontrado. Um dependente em Previews ou XCTestDevices bloqueia a retirada da imagem. A seleção de aparelhos para exclusão cobre o conjunto padrão.

A imagem é compartilhada no Mac. Em cada outra conta que usa o Simulator, peça que sejam conferidos o conjunto padrão com `xcrun simctl list -j devices`, o Previews com `xcrun simctl --set previews list -j devices` e, se existir, o XCTestDevices com `xcrun simctl --set "$HOME/Library/Developer/XCTestDevices" list -j devices`. Para cada conjunto personalizado conhecido, rode `xcrun simctl --set "<diretório>" list -j devices` na conta que o usa. Busque pela chave do runtime no campo `devices` e preserve a imagem se houver dependentes ou se algum desses conjuntos ficar sem confirmação. A prévia também recusa aparelho ativo ou pareado, alvo ambíguo e imagem com algum dispositivo dependente do conjunto padrão fora da seleção.

Com autorização explícita para os IDs da prévia, aplique aquele JSON. Aguarde os testes e outras operações de simulador terminarem antes de iniciar. O executor relê o inventário imediatamente antes de cada exclusão, usa apenas o `simctl` do Xcode e retira os aparelhos dependentes antes da imagem.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/plano-ios.mjs" aplicar < "<plano.json>"
```

Relate os IDs cuja ausência foi confirmada, os dispositivos preservados e a variação líquida em GB e percentual por volume. A conferência inclui a lista de apps dos aparelhos preservados que já estavam ligados. Nos desligados, confere o registro do aparelho e do runtime. O espaço é uma medição do volume, sujeita à atividade concorrente e a liberações posteriores do APFS. Em falha parcial, a tentativa incerta exige inspeção do inventário. Gere outra prévia para os alvos restantes. Se uma interrupção deixar a pasta `.higeia-remocao-ios` no diretório CoreSimulator do usuário, confira se o executor e o simctl terminaram antes de remover a trava vazia.

## Retirar um ambiente de ferramenta do cache uv

Use o diagnóstico `uv --executavel NOME --root PROJETO` para encontrar os caminhos elegíveis. Informe todas as raízes dos consumidores conhecidos. Confirme como a ferramenta é chamada e escolha uma operação funcional com dados descartáveis. Se o ambiente for chamado diretamente por outros consumidores, ou se houver estado de uso incerto, preserve-o. A ação cobre o layout conferido no macOS com uv 0.12.0, Node.js 22+ e Python 3.11+.

Selecione um único caminho em `archive-v0`. No JSON de entrada, informe `alvo` (caminho absoluto canônico do inventário), `comando` (nome do executável), `pacote` (`nome==versão`), `argumentos` (lista de argumentos do teste), `esperado` (trecho esperado de stdout), `raizes` (lista dos projetos consumidores) e `wheels` (`null` para PyPI ou a pasta de wheels fora do cache para uma prova offline). Use um teste sem rede, com estado em caminhos relativos ao diretório de trabalho. A reconstrução usa cache vazio, o mesmo Python base e apenas wheels. A comparação inclui todos os arquivos, inclusive arquivos gerados. Diferenças de dependência, bytecode ou dados locais preservam o ambiente. Informe na prévia quando a comparação divergir, pois até bytecode gerado em uso normal pode impedir a retirada.

```sh
python3 -B "${CLAUDE_PLUGIN_ROOT}/scripts/limpar-ambiente-uv.py" prever < "<selecao.json>" > "<plano.json>"
python3 -B "${CLAUDE_PLUGIN_ROOT}/scripts/limpar-ambiente-uv.py" aplicar < "<plano.json>"
```

Mostre o alvo, os consumidores examinados e o tamanho estimado da prévia. Aplique após autorização para esse alvo. A aplicação confirma novamente uso, índices, conteúdo e reconstrução sob a trava do uv. Isola o ambiente com seus índices, repete a prova na cópia reconstruída e só então expurga a seleção. A prova em cache descartável cobre a receita informada. A trava cobre operações do uv. A amostra consulta arquivos abertos, raízes conhecidas e menções ao caminho do ambiente ou dos índices nos comandos da conta atual e no caminho inicial de lançamento do Python framework. Um consumidor iniciado por outro caminho ou após a amostra pode passar despercebido. Aplique somente com o escopo conhecido e com os consumidores parados.

Se o teste falhar ou o executor receber SIGINT, SIGTERM ou SIGHUP antes do expurgo, ele tenta devolver os originais. Se restar a pasta irmã `.higeia-ambiente-uv-<nome-do-cache>`, consulte `origens.json` com o uv parado. Confira cada par antes de qualquer restauração e preserve destinos que já existam. A presença do marcador `expurgando` indica que os arquivos restantes podem estar incompletos. Nesse caso, use a receita validada para reconstruir. Relate `variacaoLivreBytes`, `variacaoLivreGB` e `percentualLiberado` como medições do volume, sujeitas a atividade concorrente e a blocos compartilhados pelo APFS.

## Verificações executáveis no macOS

Para o Claude-Mem local com Chroma, use Python 3 e o Node do diagnóstico. Com a saída do inventário uv já obtida no workspace do diagnóstico, rode:

```sh
python3 -B "${CLAUDE_PLUGIN_ROOT}/scripts/verificar-claude-mem.py"
python3 -B "${CLAUDE_PLUGIN_ROOT}/scripts/provar-ambientes-uv.py" < inventario-uv.json
node "${CLAUDE_PLUGIN_ROOT}/scripts/plano-ios.mjs" "<modelo a manter>" "<versão do iOS>"
```

A primeira prova confere uma observação existente pelo ID, recupera a observação por busca e exige que uma consulta sem correspondência textual encontre memórias. A opção `--dados` aponta para a pasta do Claude-Mem quando o usuário usa um local personalizado. A saída omite os textos. Código de saída diferente de zero deixa a retirada dos ambientes pendente.

A segunda prova isola a inicialização de cada chroma-mcp com o sandbox do macOS. A regra reconhece a combinação chroma-mcp 0.2.6, mcp 1.6.0 e Pydantic 2.14.x com erro de importação de eval_type_backport. Um candidato precisa ter apenas referências de cache nas fontes examinadas e arquivos explicados pelos recibos ou pela estrutura do ambiente. Preserve as combinações que funcionam, os erros diferentes e os itens inconclusivos.

Para essa falha específica no Claude-Mem 13.6.0, ensaie a receita do consumidor acrescentando `--with pydantic==2.13.5` ao uvx que inicia `chroma-mcp==0.2.6`. Com o ensaio aprovado, use a opção de processo `CLAUDE_MEM_CHROMA_UVX_PATH` apontando para um lançador privado chamado `uvx`: ele delega ao executável real do uv com `tool run`, acrescentando a restrição somente para esse pacote e versão. Configure a variável no ambiente do host que inicia o worker. Espere uma fila vazia, pare e inicie o worker com esse ambiente, confira o novo processo e rode a prova de consulta. Para outra versão, investigue a receita atual. Preserve a configuração do uv dos demais consumidores.

O plano por modelo e versão é uma consulta em leitura. Use apenas os IDs selecionados pelo usuário na prévia de retirada.

Em uma limpeza de ambientes já autorizada, teste o consumidor corrigido com o acervo real, obtenha a trava exclusiva do uv e confira novamente identidades, índices, referências e arquivos em uso. Isole os candidatos e seus links em um cache temporário no mesmo volume. Teste a consulta com os ambientes isolados antes de expurgar esse cache com o uv. Conserve o mapa de origem e destino para reverter a etapa caso o teste falhe. Meça o espaço disponível no mesmo volume antes e depois de cada categoria, aguardando a remoção assíncrona. Informe o ganho líquido, seu percentual da capacidade e as exceções que precisam de decisão.

O resultado vai para a conversa. A remoção de módulos requer o modo explícito de aplicação. Em outra plataforma, informe que a medição de desenvolvimento desta versão cobre macOS.
