---
name: limpar-desenvolvimento
description: "Measure and clean development caches and older simulator runtimes on macOS. Use when o usuário pedir para limpar o cache de módulos do Xcode, medir caches de desenvolvimento, simuladores antigos, ambientes recriáveis do cache uv, espaço liberável em GB ou percentual do disco por categoria."
---

# Diagnosticar caches de desenvolvimento e simuladores

No macOS, mostre quanto espaço cada ferramenta pode devolver e quanto depende de aposentar simuladores. Execute com Node.js 22+ no workspace atual:

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/diagnostico.mjs" desenvolvimento --resumo
```

O resumo cabe na saída do cliente, e `omitidos` diz quantos itens cada lista deixou de mostrar. Para os dados completos de um item, troque `--resumo` por `--filtro "<nome, categoria ou caminho>"`.

Para incluir skills, worktrees e resíduos de IA no mesmo total, execute o coletor em modo `espaco --desenvolvimento --resumo` com `--root "<diretório>"` para cada raiz de projetos ou worktrees do pedido. Use a saída JSON dessa execução para descontar sobreposições. O diagnóstico usa as pastas padrão locais e o registro de imagens do CoreSimulator. Ele lê os plists com o plutil do macOS e dispensa iniciar o simulador.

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
- Quando a pergunta for sobre os GB dos ambientes do uv, rode o coletor no modo `uv --executavel "<comando>" --root "<projeto>"`. Use uma raiz por projeto consumidor, repetindo a opção. Omita o filtro de executável para medir todos os ambientes arquivados. O resultado detalha a parcela do arquivo de pacotes já inventariada pelo modo desenvolvimento. Somá-la novamente duplica a contagem. Separe ambientes com arquivos abertos, dependentes conhecidos, evidência incompleta e candidatos recriáveis. Compare as assinaturas de Python e dos nomes e versões de pacotes. Uma composição igual não demonstra igualdade dos arquivos nem ausência de dados locais. Confira a configuração de quem chama a ferramenta, o caminho do banco persistente e as condições para reinstalar. O Higeia só diagnostica esses ambientes. Não apague pastas nem links do cache do uv à mão. A manutenção é pelos comandos do próprio uv, só com autorização explícita e com os programas que usam esses ambientes fechados. O `uv cache prune` alcança também outros ambientes: explique isso antes de pedir.
- Para decidir sobre um ambiente de ferramenta conhecido, confira o comando e as versões exigidas pelo consumidor. Quando possível, ensaie a recriação fora do cache real, com a execução restrita a uma área descartável, sem reutilizar o ambiente antigo ou acessar o banco pessoal. Confira primeiro a inicialização e depois uma operação representativa sobre dados descartáveis. Se a receita atual falhar, preserve as combinações funcionais até que o consumidor use uma receita testada. Um ensaio do prune em uma cópia dos índices mostra quais entradas seriam atingidas. Só o teste funcional mostra se o consumidor voltaria a operar.
- Quando o pedido for reduzir a quantidade de simuladores, consulte o comando de teste do projeto. Identifique se cria um aparelho, abre um existente ou exige um já ligado, e se uma tarefa especializada exige um modelo ou versão. Proponha o conjunto mínimo para o trabalho habitual e os modelos a recriar sob demanda. Para um cenário de retirada, some os aparelhos dispensáveis. Inclua a imagem e o cache associado apenas se toda a versão puder sair. Apresente esse cenário à parte da estimativa padrão até o dono dispensar o estado local.
- Indique as lacunas da leitura. Blocos compartilhados pelo APFS podem reduzir o ganho real.

## Retirar dispositivos e imagens iOS por ID

O diagnóstico e o plano por modelo ajudam a escolher. Para a retirada, monte uma prévia com os UUIDs do dispositivo a preservar, dos dispositivos a excluir e das imagens a retirar. Repita cada opção conforme a seleção e omita as categorias sem alvos.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/plano-ios.mjs" prever --manter "<UDID>" --dispositivo "<UDID>" --imagem "<UUID>" > "<plano.json>"
```

Antes de pedir a autorização, leia [retirar-simuladores.md](references/retirar-simuladores.md), com a leitura da prévia, a conferência das outras contas do Mac e do resultado. Valem sempre:

- Mostre o modelo, a versão, o ID, os tamanhos e a `coberturaDependencias` da prévia antes de pedir a autorização.
- Excluir um aparelho apaga os dados locais dele, inclusive apps, mídia e configurações. Recriar o modelo gera um aparelho novo.
- Para cada imagem, indique os aparelhos dependentes que precisariam sair e confira os testes dos projetos que precisam daquela versão. Um dependente em Previews ou XCTestDevices bloqueia a retirada da imagem.
- A imagem é compartilhada no Mac. Preserve-a se houver dependentes em outra conta ou em conjunto personalizado, ou se algum desses conjuntos ficar sem confirmação.
- Aplique só com autorização explícita para os IDs da prévia, depois que os testes e outras operações de simulador terminarem.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/plano-ios.mjs" aplicar < "<plano.json>"
```

Relate os IDs cuja ausência foi confirmada, os dispositivos preservados e a variação líquida em GB e percentual por volume. Em falha parcial, gere outra prévia para os alvos restantes. Se uma interrupção deixar a pasta `.higeia-remocao-ios` no diretório CoreSimulator do usuário, confira se o executor e o simctl terminaram antes de remover a trava vazia.

## Verificações executáveis no macOS

Para o Claude-Mem local com Chroma, leia [claude-mem-chroma.md](references/claude-mem-chroma.md), com o que cada prova confere e o ensaio para a falha conhecida. Use Python 3 e o Node do diagnóstico, com a saída do inventário uv já obtida:

```sh
python3 -B "${CLAUDE_PLUGIN_ROOT}/scripts/verificar-claude-mem.py"
python3 -B "${CLAUDE_PLUGIN_ROOT}/scripts/provar-ambientes-uv.py" < inventario-uv.json
node "${CLAUDE_PLUGIN_ROOT}/scripts/plano-ios.mjs" "<modelo a manter>" "<versão do iOS>"
```

- Código de saída diferente de zero na primeira prova: a consulta do Claude-Mem não foi comprovada, e todos os ambientes dele ficam em revisão.
- Preserve as combinações que funcionam, os erros diferentes, os itens inconclusivos e a configuração do uv dos demais consumidores.
- O plano por modelo e versão é uma consulta em leitura. Na prévia de retirada, use apenas os IDs selecionados pelo usuário.

O resultado vai para a conversa. A remoção de módulos requer o modo explícito de aplicação. Em outra plataforma, informe que a medição de desenvolvimento desta versão cobre macOS.
