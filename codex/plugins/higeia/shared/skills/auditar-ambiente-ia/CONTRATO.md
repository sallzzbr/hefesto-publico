---
name: auditar-ambiente-ia
description: "Audit AI skill origins, scopes and overlaps. Use when o usuário pedir para auditar o Claude ou Codex, entender de onde vêm suas skills, conferir plugins e versões, investigar skills duplicadas ou saber por que o hook Stop não limpou um rascunho."
---

# Auditar ambiente de IA

## Entrada e execução

Requer Node.js 22+. Use a raiz informada pelo usuário ou o diretório atual. O script entrega JSON na saída padrão. Execute no workspace do usuário, passando o caminho real da raiz escolhida.

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/diagnostico.mjs" ambiente --hooks-codex --root "<diretório>"
```

## Hooks do Higeia no Codex

Com `--hooks-codex`, a auditoria pede a lista de hooks ao Codex CLI instalado para a pasta examinada. Leia `hooksCodex` e relate cada `SessionStart` e `Stop` com sua origem, habilitação e confiança. Para um rascunho que sobrou, comece pelo `Stop`. Se estiver desabilitado, indique a habilitação em `/hooks`. Para `untrusted` ou `modified`, peça que o usuário revise a origem ou alteração em `/hooks` e decida se confia. Para `managed`, identifique a política administrada. Um evento ausente de uma consulta completa aparece como “não listado”. Nesse caso confira o plugin e o projeto consultados. Se ambos estiverem ausentes, confira também a flag global `hooks` com `codex features list` no mesmo projeto.

A consulta observa a configuração do CLI para aquela pasta. Para verificar a execução no cliente em uso, use o resultado de um teste na mesma sessão ou o registro do evento. Em caso de aviso, erro, cliente ausente ou versão incompatível, informe o limite e continue o inventário. Para um inventário restrito à leitura direta dos arquivos, omita `--hooks-codex`. A opção abre um processo local do Codex que pode manter seus próprios logs e caches.

## Investigação e saída

### Comparar projetos e gatilhos

Passe um `--root` por projeto e repita `--pedido` para os trechos distintivos dos exemplos. Use as duas raízes solicitadas, inclusive subpastas quando o escopo relevante estiver nelas. Exemplo:

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/diagnostico.mjs" ambiente \
  --root "<projeto A>" --root "<projeto B>" \
  --pedido "revisão de roteiro" --pedido "exportar legendas"
```

Compare `projetos` por runtime. Em cada raiz, mostre o caminho real, o escopo, a versão quando conhecida e o arquivo e a chave em `configuracao`. Destaque skills que só existem em um projeto ou mudam de estado declarado. `sobreposicoes` no inventário compara homônimas por arquivo e conteúdo. `pedidos` procura a frase contínua na descrição, ignorando acentos, caixa e pontuação. Em cada runtime, use os pares de possíveis sobreposições e seus caminhos. O nome qualificado distingue uma skill de plugin de outra com o mesmo nome. Versões em cache do mesmo plugin aparecem como instalações alternativas. A busca preserva as correspondências com restrições e os pares incluem apenas candidatas cuja descrição ainda poderia ser usada como gatilho pela configuração lida. Leia os casos sem correspondência e confirme pelo texto da descrição se o recorte foi adequado. Descrições diferentes podem expressar a mesma intenção.

Para cada sobreposição relevante, escreva um pedido completo que deveria acionar a skill e um pedido parecido que deveria ficar fora. Por exemplo, “Faça uma revisão de roteiro deste capítulo” e “Exporte as legendas deste capítulo”. Informe o trecho usado na busca e a expectativa por skill. Confira também condições e exclusões nas descrições. Registre a correspondência literal como hipótese. Com uma sessão nova por exemplo, use a evidência do cliente para registrar qual skill foi realmente acionada. Separe anúncio na sessão, ativação declarada, versão em cache e invocação observada.

### Evidência de uso e configuração

Por projeto e runtime, informe fonte, início e fim do período observado e as skills que o relatório cobre. No Claude, use `/skill-doctor` na sessão do projeto, se disponível, e reproduza o período que a fonte informar. No Codex, use apenas evidência de invocação vinculada àquela raiz e àquela skill. Onde faltar evidência de invocação ou uma janela verificável, informe “uso desconhecido” ou “período não informado” conforme a lacuna. Arquivos em cache, data de modificação e catálogo da sessão informam disponibilidade ou procedência.

Indique onde corrigir a descrição na fonte mantida pelo usuário. Para skills de plugin, localize a fonte pelo marketplace antes de indicar edição e confira se a versão instalada veio dela. Compare dependências e capacidades antes de incorporar comportamento à skill própria e respeite a licença da fonte. Trate valores de `configuracao` como declarações dos arquivos lidos. O coletor mantém a ativação como desconhecida. No Codex, só considera os arquivos de projeto quando encontra confiança explícita nas tabelas simples do perfil lido. No Claude, considera o arquivo compartilhado da pasta examinada e dá precedência ao arquivo local da raiz Git quando aplicável. Políticas administradas, configuração de sessão, outros formatos e versões do cliente precisam de confirmação no próprio cliente. Se `limites` indicar que a lista `skills.config` da camada mais alta não pôde ser lida, confira essa camada no cliente antes de indicar mudanças. Para plugins Claude com escopo de projeto, diferencie o diretório de instalação do arquivo compartilhado da pasta de lançamento. Use `limites` para indicar lacunas de leitura e confirme o catálogo da sessão antes de concluir se um par pode coexistir.

Quando couber sugerir uma desativação, indique a abrangência e como voltar ao valor anterior. Para uma skill local do Codex, use a entrada `[[skills.config]]` com `path` exato e `enabled = false`. Para uma skill local do Claude, use `skillOverrides` com `"off"` em um cliente que suporte a configuração. Para skills de plugin, indique o controle do plugin no escopo apropriado e indique que a desativação afeta o pacote inteiro. Consulte as outras skills da instalação e a lista `componentes` do plugin, que cobre as convenções e o manifesto reconhecidos. Confirme no cliente a lista efetiva de componentes antes de sugerir a mudança. Para reverter, restaure o valor anterior no mesmo escopo ou remova a entrada criada para a prova. Reabra a sessão e confira o catálogo.

[Configuração de skills no Codex](https://learn.chatgpt.com/docs/build-skills#enable-or-disable-local-codex-skills) · [Confiança de projetos no Codex](https://learn.chatgpt.com/docs/config-file/config-reference) · [Escopos de configuração no Claude](https://code.claude.com/docs/en/settings#where-claude-code-keeps-the-local-file-in-a-git-repository) · [Configuração e relatório de skills no Claude](https://code.claude.com/docs/en/skills#find-unused-skills)

Para esclarecer por que uma skill esperada falta no Codex, consulte a origem com `codex plugin marketplace list --json` e o inventário com `codex plugin list --marketplace "<nome>" --available --json` quando as consultas estiverem disponíveis dentro do escopo autorizado. Compare os grupos instalados e disponíveis, versão e habilitação com o catálogo da sessão. Uma origem que aponta para outro checkout pode oferecer uma versão diferente. No Claude, use `claude plugin list --json` e a lista da sessão para a mesma pergunta. Mostre somente os campos pertinentes do diagnóstico.

Entregue um mapa curto das pastas, as sobreposições mais relevantes, os caminhos de origem e o ponto de configuração que o usuário poderia revisar. Declare quais perfis, projetos e fontes de uso foram observados.

Abra o relatório com o potencial condicional em bytes e em unidade legível, a capacidade do volume e a proporção `100 × potencialBytes / capacidadeBytes`. Use casas decimais suficientes para distinguir ganhos pequenos de zero. Mostre os itens que mais contribuem e as verificações pendentes. Informe à parte o volume a preservar, hard links excluídos, a métrica usada e quaisquer limites da varredura. Se houver vários volumes, apresente o percentual de cada um. Para totalizar ambientes e resíduos em várias raízes, use o mesmo coletor em modo `espaco --root "<raiz>" --root "<outra raiz>"`; ele desconta sobreposições. O ganho efetivo só pode ser medido após uma limpeza.

Para consultar o contexto de cada projeto analisado, use `--memoria "termo"` e, se pertinente, `--branch "nome"`. O coletor usa `munin contexto` em leitura e filtra registros do projeto ou branch. Cite ID e data de uma nota relevante e confronte com evidência atual. Se faltar Munin, escopo ou resultado, siga com os dados locais. Evidência insuficiente mantém o item em revisão.

A skill opera em leitura. Mantenha a saída na conversa. Preserve diretórios, configuração, refs, acervo e remotos.
