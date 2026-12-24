---
name: auditar-ambiente-ia
description: "Audit AI skill origins, scopes and overlaps. Use when o usuário pedir para auditar o Claude ou Codex, entender de onde vêm suas skills, comandos e agentes, conferir plugins e versões, investigar skills duplicadas ou escondidas por um comando ou saber por que o hook Stop não limpou um rascunho."
---

# Auditar ambiente de IA

## Entrada e execução

Requer Node.js 22+. Use a raiz informada pelo usuário ou o diretório atual. Execute no workspace do usuário, passando o caminho real da raiz escolhida.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/diagnostico.mjs" ambiente --resumo --hooks-codex --root "<diretório>"
```

`--resumo` entrega um JSON de até 30 mil caracteres, com contagens, sobreposições, `limites` e pedidos. `omitidos` diz quantos itens cada lista deixou de mostrar. Para ver itens completos, com `configuracao` e descrição, troque `--resumo` por `--filtro "<nome, caminho ou trecho da descrição>"`, que pode se repetir. O JSON inteiro costuma passar do limite do cliente. Se precisar dele, rode sem as duas opções, grave a saída em um arquivo temporário fora do projeto e leia só os campos necessários.

## Rascunho que o Stop não limpou

O Higeia só cria e limpa rascunhos no macOS e no Linux. Rode o comando que o hook mostrou no início da sessão, com `listar` no lugar de `novo [extensão]`, e siga só a parte do cliente em que o rascunho sobrou:

- `descartável` sai no próximo Stop normal;
- `retido` foi marcado com `reter` ou citado na resposta, e sai depois de `liberar CAMINHO`;
- `sem registro` nenhum Stop limpa. Para esses e para sobras de outras sessões, use “Rascunhos antigos do Higeia” na skill `revisar-residuos-ia`, que só traz o que está parado há sete dias e pede autorização para apagar.

### No Claude

A sessão que tem pasta temporária do próprio Claude (`scratchpad_dir` no evento do hook) não recebe o comando do Higeia. Fora de `higeia-sessoes-*`, a sobra é do Claude. Nas outras, confira em `/hooks` se `SessionStart` e `Stop` do Higeia aparecem e de onde vêm. Se faltarem, veja se o plugin está habilitado e abra outra sessão. Com os dois presentes, as causas são:

- arquivo gravado com Write ou Edit por uma versão até a 0.17.0, que perdia o registro. Atualize o plugin;
- Python 3 ausente: se `python3 --version` falhar, o hook não cria nem limpa nada;
- resposta interrompida: o Stop não roda, e a próxima resposta completa da mesma sessão limpa;
- tarefa em segundo plano ou agendada: o Stop espera ela acabar.

### No Codex

Com `--hooks-codex`, a auditoria pede a lista de hooks ao Codex CLI instalado para a pasta examinada. Leia `hooksCodex` e relate a origem, a habilitação e a confiança de `Stop` e `SessionStart`. Se um estiver desabilitado, indique a habilitação em `/hooks`. Para `untrusted` ou `modified`, peça que o usuário revise a origem ou a alteração ali e decida se confia. Para `managed`, identifique a política administrada. Um evento ausente de uma consulta completa aparece como “não listado”. Nesse caso confira o plugin e o projeto consultados. Se os dois eventos faltarem, confira também a flag global `hooks` com `codex features list` no projeto. Com o `Stop` ativo, confira Python 3 e resposta interrompida, como no Claude.

Se `motivo` começar com “Permissão negada”, o sandbox impediu o Codex de usar a própria pasta de configuração. Não é defeito do Codex. Peça para rodar o mesmo comando fora do sandbox ou confira em `/hooks`.

A consulta observa a configuração do CLI para aquela pasta. Para saber se o hook executou no cliente em uso, use um teste na mesma sessão ou o registro do evento. Em caso de aviso, erro, cliente ausente ou versão incompatível, informe o limite e continue o inventário. Para só ler arquivos, omita `--hooks-codex`: a opção abre um processo local do Codex, que pode manter seus próprios logs e caches.

## Investigação e saída

### Comandos, agentes e nomes repetidos

O inventário separa `skills`, `comandos` e `agentes` de plugin, usuário e projeto, seguindo o manifesto de cada plugin. No Claude, `sobreposicoes` diz quem encobre quem, e `vence` traz o caminho do item que abre:

- dentro de um plugin, o comando encobre a skill de mesmo nome;
- em `~/.claude` e no `.claude` do projeto, a skill encobre o comando, mesmo o pessoal, e entre dois do mesmo tipo o pessoal encobre o do projeto;
- entre agentes, o do projeto encobre o pessoal.

No Claude, skill e comando usam o nome da pasta ou do arquivo. O `name` vale no Codex, em agentes e num SKILL.md solto na raiz do plugin. O modelo só recebe a descrição de um item com `encobertoPor` se quem o encobre for manual ou não tiver descrição. Confirme com `claude plugin details <plugin>`, que lista comandos e skills juntos, com o custo de contexto.

`limites` reúne falhas de leitura e o que o cliente trata de outro jeito: descrição em formato que o coletor não lê, SKILL.md fora do alcance, caminho do manifesto que não existe, prompts e agentes do Codex. Diga ao usuário quando um limite atingir a pergunta dele.

### Comparar projetos e gatilhos

Passe um `--root` por projeto e repita `--pedido` para os trechos distintivos dos exemplos. Use as raízes solicitadas, inclusive subpastas quando o escopo relevante estiver nelas. Exemplo:

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/diagnostico.mjs" ambiente --resumo \
  --root "<projeto A>" --root "<projeto B>" \
  --pedido "revisão de roteiro" --pedido "exportar legendas"
```

Compare `projetos` por runtime. Em cada raiz, mostre o caminho real, o escopo, a versão quando conhecida e, com `--filtro`, o arquivo e a chave em `configuracao`. O resumo só traz contagens: para achar skills que só existem em um projeto ou mudam de estado declarado, compare `projetos[].skills` no JSON inteiro. `sobreposicoes` também compara skills homônimas por arquivo e conteúdo. `pedidos` procura a frase contínua na descrição, ignorando acentos, caixa e pontuação. Em cada runtime, use os pares de possíveis sobreposições e seus caminhos. O nome qualificado separa a skill de plugin de outra com o mesmo nome. Versões em cache do mesmo plugin são instalações alternativas. A busca mantém as correspondências com restrições, e os pares só incluem candidatas cuja descrição ainda serve de gatilho pela configuração lida. Leia a descrição dos casos sem correspondência: palavras diferentes podem expressar a mesma intenção.

Para cada sobreposição relevante, escreva um pedido completo que deveria acionar a skill e um pedido parecido que deveria ficar fora. Por exemplo, “Faça a revisão de roteiro do capítulo” e “Exporte as legendas dele”. Informe o trecho usado na busca e a expectativa por skill. Confira também condições e exclusões nas descrições. Registre a correspondência literal como hipótese. Com uma sessão nova por exemplo, use a evidência do cliente para registrar qual skill foi realmente acionada. Separe anúncio na sessão, ativação declarada, versão em cache e invocação observada.

### Evidência de uso e configuração

Por projeto e runtime, informe fonte, início e fim do período observado e as skills que o relatório cobre. No Claude, use `/skill-doctor` na sessão do projeto, se disponível, e reproduza o período que a fonte informar. No Codex, use apenas evidência de invocação vinculada àquela raiz e àquela skill. Onde faltar evidência de invocação ou uma janela verificável, informe “uso desconhecido” ou “período não informado” conforme a lacuna. Arquivos em cache, data de modificação e catálogo da sessão informam disponibilidade ou procedência.

Indique onde corrigir a descrição na fonte mantida pelo usuário. Para skills de plugin, ache a fonte pelo marketplace e confira se a versão instalada veio dela. Compare dependências e capacidades antes de incorporar comportamento à skill própria e respeite a licença da fonte. Trate valores de `configuracao` como declarações dos arquivos lidos. O coletor mantém a ativação como desconhecida. No Codex, só considera os arquivos de projeto quando encontra confiança explícita nas tabelas simples do perfil lido. No Claude, considera o arquivo compartilhado da pasta examinada e dá precedência ao arquivo local da raiz Git quando aplicável. Políticas administradas, configuração de sessão, outros formatos e versões do cliente precisam de confirmação no próprio cliente. Se `limites` indicar que a lista `skills.config` da camada mais alta não pôde ser lida, confira essa camada no cliente antes de indicar mudanças. Para plugins Claude com escopo de projeto, diferencie o diretório de instalação do arquivo compartilhado da pasta de lançamento. Confirme o catálogo da sessão antes de concluir se um par pode coexistir.

Quando couber sugerir uma desativação, indique a abrangência e como voltar ao valor anterior. Para uma skill local do Codex, use a entrada `[[skills.config]]` com `path` exato e `enabled = false`. Para uma skill local do Claude, use `skillOverrides` com `"off"` em um cliente que suporte a configuração. Para skills de plugin, indique o controle do plugin no escopo apropriado e avise que ele desativa o pacote inteiro. Antes de sugerir a mudança, consulte as outras skills da instalação e a lista `componentes` do plugin, e confirme no cliente a lista efetiva. Para reverter, restaure o valor anterior no mesmo escopo ou remova a entrada criada para a prova. Reabra a sessão e confira o catálogo.

[Configuração de skills no Codex](https://learn.chatgpt.com/docs/build-skills#enable-or-disable-local-codex-skills) · [Confiança de projetos no Codex](https://learn.chatgpt.com/docs/config-file/config-reference) · [Escopos de configuração no Claude](https://code.claude.com/docs/en/settings#where-claude-code-keeps-the-local-file-in-a-git-repository) · [Configuração e relatório de skills no Claude](https://code.claude.com/docs/en/skills#find-unused-skills)

Para esclarecer por que uma skill esperada falta no Codex, consulte a origem com `codex plugin marketplace list --json` e o inventário com `codex plugin list --marketplace "<nome>" --available --json` se o escopo autorizado permitir. Compare os grupos instalados e disponíveis, versão e habilitação com o catálogo da sessão. Uma origem que aponta para outro checkout pode oferecer uma versão diferente. No Claude, use `claude plugin list --json` e a lista da sessão para a mesma pergunta. Mostre só os campos pertinentes.

Entregue um mapa curto das pastas, as sobreposições mais relevantes, os caminhos de origem e o ponto de configuração a revisar. Diga quais perfis, projetos e fontes de uso observou.

Abra o relatório com o potencial condicional em bytes e em unidade legível, a capacidade do volume e a proporção `100 × potencialBytes / capacidadeBytes`. Use casas decimais suficientes para distinguir ganhos pequenos de zero. Mostre os itens que mais contribuem e as verificações pendentes. Informe à parte o volume a preservar, hard links excluídos, a métrica usada e quaisquer limites da varredura. Se houver vários volumes, apresente o percentual de cada um. Para totalizar ambientes e resíduos em várias raízes, use o mesmo coletor em modo `espaco --resumo --root "<raiz>" --root "<outra raiz>"`; ele desconta sobreposições. O ganho efetivo só pode ser medido após uma limpeza.

Para consultar o contexto de cada projeto analisado, use `--memoria "termo"` e, se pertinente, `--branch "nome"`. O coletor usa `munin contexto` em leitura e filtra registros do projeto ou branch. Cite ID e data de uma nota relevante e confronte com evidência atual. Se faltar Munin, escopo ou resultado, siga com os dados locais. Evidência insuficiente mantém o item em revisão.

A skill opera em leitura. Entregue o relatório na conversa e preserve diretórios, configuração, refs, acervo e remotos.
