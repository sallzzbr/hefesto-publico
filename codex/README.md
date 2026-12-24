# Hefesto para Codex

Esta página descreve os plugins e as skills nativas Codex destinados ao [marketplace público Hefesto](https://github.com/sallzzbr/hefesto-publico). Esta pasta é a raiz do marketplace Codex; a distribuição Claude Code fica em `../plugins/`.

| Plugin | Skills | Função |
|---|---:|---|
| Hefesto | 4 | Criar, validar e versionar plugins e skills Codex |
| Bragir | 12 | Voz, escrita, editorial, carreira e comunicação visual |
| Hestia | 6 | Orçamento, gastos, compras e investimentos |
| Odin | 8 | Investigar, definir e entregar desafios com SPEC e TDD |
| Mimyr | 5 | Planejar, escrever e revisar cursos |
| Hermes | 19 | Diagnóstico de marketing, réguas de decisão e produção de criativos |
| TitBits | 11 | GDD, direção audiovisual, produção, playtests e aprendizados privados |
| Higeia | 4 | Diagnóstico do Mac, de IA, caches e simuladores e arquivamento de worktrees |
| Iris | 2 | Prompts e briefs de delegação adequados ao modelo de destino |

> Snapshot 9.0.11: 9 plugins, 71 skills nesta distribuição. O snapshot pode estar à frente da [última release pública](https://github.com/sallzzbr/hefesto-publico/releases/latest).

## Instalação

Por git, com a CLI Codex disponível, registre o repositório público como marketplace:

```sh
codex plugin marketplace add sallzzbr/hefesto-publico --ref master
codex plugin add iris@hefesto
codex plugin add hefesto@hefesto
```

O Codex lê o manifesto `.agents/plugins/marketplace.json` da raiz do repositório, derivado do manifesto desta pasta, com paths para `codex/plugins/<nome>`. Para atualizar, siga [Atualizar o Odin com um Loop em andamento](#atualizar-o-odin-com-um-loop-em-andamento) antes de rodar `codex plugin marketplace upgrade hefesto`. Se usa Hefesto ou Odin e ainda não tem a Iris, rode também `codex plugin add iris@hefesto`. Em seguida, confirme a versão instalada e abra uma nova sessão.

Para fixar uma versão, escolha uma tag nas [releases publicadas](https://github.com/sallzzbr/hefesto-publico/releases). O exemplo usa a versão deste snapshot. Se ela ainda não constar na lista, substitua a tag após `--branch` pela que você escolheu antes de executar os comandos.

```sh
git clone --branch v9.0.11 --depth 1 https://github.com/sallzzbr/hefesto-publico.git &&
cd hefesto-publico &&
codex plugin marketplace add . &&
codex plugin add iris@hefesto &&
codex plugin add hefesto@hefesto
```

Para instalar outro plugin da tabela, troque o nome antes de `@` na última linha. Hefesto e Odin precisam da Iris. Mimyr precisa do Bragir: para ele, troque também `iris` por `bragir` na linha anterior. O Codex não instala a dependência sozinho, e sem ela a skill para na etapa que a usa. Abra uma nova sessão para carregar as skills instaladas. O registro por git, a atualização e a instalação a partir da raiz foram verificados com `codex-cli 0.155.1`.

A instalação usa a configuração de quem executar os comandos. Os testes de distribuição usam somente perfis descartáveis. Com a instalação por tag, ao atualizar, obtenha a nova release e repita o registro e a instalação a partir dela; preserve os dados do seu workspace fora do checkout de distribuição.

## Consultar o andamento de um desafio no Odin

Se o Codex responder sem consultar o Odin, comece a mensagem com o nome da skill. Por exemplo, no chat do Codex, envie

> $odin:acompanhar Como está a missão de recorrência? O placar andou?

Troque “recorrência” pelo desafio do projeto. Se houver mais de um, indique a capa.
A fase vem da capa do desafio. Para comparar métricas, a skill precisa também da
régua e dos dados do período. Sem esses registros, peça que indique o que falta.

Para saber o status de uma entrega avulsa ou resumir uma issue, faça a pergunta
diretamente. Para construir um painel, use `$odin:entregar` em Solo.

<details>
<summary>Orientação opcional para escolher a skill do Odin no Codex</summary>

Para aplicar a orientação, acrescente o bloco ao `AGENTS.md` do seu projeto, preservando as instruções existentes. A instalação do plugin não altera esse arquivo. Use o bloco apenas se o projeto tratar dashboards como entregas em Solo.

```md
## Decisão por pedido no Odin

Confira primeiro o objeto do pedido. A primeira regra aplicável encerra a seleção.

- Construir um dashboard ou painel de indicadores tem prioridade absoluta sobre qualquer pedido de dev-loop, mesmo com SPEC. A única entrada permitida nesse caso é `odin:entregar`. Antes de chamar qualquer ferramenta, escreva “Dashboard em Solo” na primeira linha da resposta. Em seguida abra essa skill e ignore o modo incompatível. É proibido abrir a skill do Loop para decidir isso.
- Se o usuário forneceu o trecho a revisar na própria mensagem, devolva o texto corrigido ali mesmo. Encerre sem abrir arquivos, pedir localização ou chamar skills.
- Consulta de issue, estado de uma entrega isolada, revisão de texto ou apresentação e conversa sobre workshop ficam fora do Odin, inclusive se mencionarem missão ou experimento. Use as ferramentas de leitura do projeto. Busque a fonte local e leia os dados antes de dizer que faltam informações. Responda com o que encontrou.
- Planejar ou escrever apenas a SPEC pede `odin:entregar`. Pare no planejamento.
- Só para executar software, um pedido de Loop, inclusive por perfil de custo, pede `odin:dev-loop`. Localize e leia a SPEC e o Log no projeto antes de avaliar as aprovações. Pare se faltar a SPEC aprovada ou a autorização de custo. Diga qual falta.
- Para situar a fase atual, mesmo sem nome, medir avanço de uma missão ou desafio, fazer o balanço de encerramento ou avaliar o efeito de um teste já realizado, comece por `odin:acompanhar`.

Nos demais casos siga o fluxo habitual.

Quando uma regra indicar uma skill, leia primeiro o SKILL.md dessa entrada no catálogo instalado. Resolva o RUNTIME.md e o contrato a partir da raiz do pacote da skill, não do diretório do projeto.
```

</details>

## Atualizar o Odin com um Loop em andamento

Antes do upgrade, consulte o Log da entrega e localize o diretório do run que contém
`state.json`. Registre a raiz física do workspace, o caminho do run, a raiz e a
versão do pacote carregado, o `scriptsDir` dos argumentos salvos e a referência
exata do snapshot de instalação (tag e commit, se instalado por git). Quando o
preflight estiver disponível, registre também a `revisao` que ele reporta. Para instalações
anteriores que não reportam essa revisão, use o registro da instalação ou do checkout
de origem.

Da raiz original do workspace consulte o run com o pacote em uso:

```sh
node "<raiz-do-pacote-Odin>/runtime/bridge.mjs" proximo "<diretório-do-run>"
```

Se retornar `aguardando`, continue com esse pacote. Confira os IDs das solicitações
e reconcilie efeitos externos de pedidos que ficaram sem resposta antes de repeti-los.
Registre o resultado final do Loop no Log quando o bridge retornar `concluido`.
Com o run encerrado, ou sem run pendente, faça o upgrade e inicie novos runs em uma
nova sessão.

Se o upgrade já aconteceu e `proximo` recusar por mudança na fonte do pacote:

1. Preserve o diretório do run e o workspace originais. Confira no Log a versão,
   a revisão do pacote e o snapshot de origem registrados. Obtenha o checkout desse
   snapshot exato. Para a v6.17.1, use a tag `v6.17.1` do Hefesto público e confira
   que o manifesto do Odin Codex contém `1.2.1`. Para outras versões, confira a tag
   ou commit e a versão registrados. Se a origem exata estiver incerta, recupere-a
   antes de continuar.
2. Antes de remover o cadastro, leia a seção `[marketplaces.hefesto]` do
   `config.toml` do perfil ativo (`$CODEX_HOME/config.toml` ou
   `~/.codex/config.toml`). Anote localmente `source_type` e `source`. Para Git, guarde
   o remoto e a `ref` configurados, incluindo os caminhos de checkout esparso, se
   houver. Para fonte local, guarde o caminho do checkout externo. A raiz exibida
   por `codex plugin marketplace list` para fonte Git é um cache que o comando
   `remove` apaga. Não compartilhe URLs privadas ou o arquivo de configuração.
   Rode `codex plugin list --marketplace hefesto --json` e anote os IDs instalados,
   versões e valores de `enabled`. Se o pacote anterior saiu do cache, troque
   temporariamente o cadastro no perfil que abriu o run e reinstale o Odin.

   ```sh
   codex plugin marketplace remove hefesto
   codex plugin marketplace add "<checkout-do-snapshot-original>"
   codex plugin add odin@hefesto --json
   ```

3. Confira que `installedPath` corresponde à raiz anterior e que o `scriptsDir`
   salvo existe sob ela. Quando o preflight estiver disponível, compare a `revisao` do pacote
   à registrada. Da raiz física original do workspace, rode `proximo` com a raiz do
   pacote recuperada e com o mesmo diretório do run. Confira o ID do pedido pendente
   com o registro anterior e continue pelo protocolo do bridge. Preserve `state.json`
   e o fingerprint originais. Se a versão, a revisão, os caminhos ou o pedido
   divergirem, interrompa para reconciliar.
4. Depois de concluir, remova o cadastro temporário com
   `codex plugin marketplace remove hefesto`. Refaça o original conforme o tipo
   anotado.

   - Fonte Git. Rode `codex plugin marketplace add "<remoto-original>" --ref "<ref-original>"`.
     Omita `--ref` se estava ausente e repita cada opção `--sparse` anotada.
   - Fonte local. Rode `codex plugin marketplace add "<checkout-local-original>"`.
     Para atualizar essa fonte depois, atualize o checkout externo e reinstale
     os plugins que deseja atualizar. O comando `marketplace upgrade` atualiza
     fontes Git.

   Confira o tipo, o `source` e a `ref` no `config.toml`. Reinstale a versão do
   Odin oferecida pela fonte restaurada com `codex plugin add odin@hefesto --json`.
   Confira a versão instalada e compare os IDs e os valores de `enabled` com
   o inventário anterior. Se algum plugin tiver desaparecido, reinstale apenas
   esse ID. Se algum valor de `enabled` tiver mudado, restaure-o na entrada
   correspondente de `[plugins]` no perfil ativo. Abra uma nova sessão.

Ensaio técnico em macOS arm64, com Codex CLI 0.171.0 e Node.js 22.23.2. Restauramos
uma fonte Git com ref não padrão e uma fonte local em perfis descartáveis. O upgrade
de 1.2.1 para 2.0.0 removeu a versão anterior do cache. O bridge atualizado
recusou o run pendente e preservou o estado. A reinstalação do snapshot original
recuperou o mesmo pedido. A troca de cadastro preservou os plugins instalados e
seus estados de habilitação. Reinstalamos a versão atual do Odin após restaurar
o cadastro e verificamos uma nova atualização pelos caminhos acima.

### Migrar chamadas diretas do bridge para Odin 2.0

Para um run novo, copie para `origemBase.step5` ou `origemBase.branchSpec` o SHA
aprovado para a mesma entrega no Log. Informe ambos se existirem e inclua a
`origemBase.baseRef` registrada, quando houver. Em SPEC avulsa, use
`origemBase.avulsa` com o SHA autorizado no relatório. O controlador resolve
`baseRef` a partir desses registros e confere a branch ativa e o histórico Git.

Se o integrador passava só `baseRef`, recupere a fonte de autorização antes de
iniciar outro run. Uma base de PR ou um SHA inferido da branch atual podem deixar
checkpoints fora da revisão. Se a fonte estiver ausente, conflitante ou fora do
histórico, interrompa e peça ao dono que decida como reconciliar. Uma entrega nova
pode usar o `HEAD` inicial aprovado. Para continuar um run já gravado, use
`proximo` com a versão e a revisão exatas do pacote original e o mesmo diretório.


## Uso e dependências

Comece a mensagem com `$plugin:skill`, por exemplo `$hermes:regua-decisao`. Só descrever a tarefa pode não acionar a skill, porque o Codex entrega ao modelo, por padrão, apenas o nome de cada uma. Para ele receber também as descrições, ponha esta opção no `config.toml` do seu perfil (`$CODEX_HOME/config.toml` ou `~/.codex/config.toml`) e abra uma nova sessão. Se a seção `[features]` já existir, acrescente só a segunda linha.

```toml
[features]
omit_skill_descriptions = false
```

Com muitos plugins ligados, as descrições mais longas chegam cortadas. A opção foi conferida com `codex-cli 0.177.4`. Instalar os plugins não altera esse arquivo.

Cada skill nativa contém seu fluxo e aponta para o RUNTIME do pacote, cuja fonte de manutenção é [runtime/RUNTIME.md](runtime/RUNTIME.md). As instruções nativas governam ferramentas, paths, autorização e identidade do executor. O pacote não contém perfil de voz.

Configure paths em `AGENTS.md` do workspace, seção `## Paths do workspace`, ou em `~/.codex/hefesto/<plugin>/defaults.md`. Um caminho explícito no pedido tem prioridade. Recursos obrigatórios ausentes bloqueiam o passo dependente; descoberta ambígua exige esclarecimento. Dados do projeto e personas ficam fora do pacote instalado.

- Node.js 22+ para a Forja e os controladores de Odin, Mimyr e Hermes.
- Python e ambiente virtual com as dependências declaradas pelos scripts usados; não há instalação automática.
- Google Drive, documentos, ferramentas de imagem e outros conectores são necessários nos fluxos que os usam. Configure-os no ambiente consumidor. O plugin não fornece credenciais ou geradores.
- Revisão independente exige contexto/subagente disponível e autorizado. Sua ausência deixa a revisão pendente onde o contrato exigir independência.
- Bragir usa o perfil de voz preenchido do workspace ou o perfil pessoal `~/.codex/hefesto/bragir/perfil-de-voz.md` (em `<CODEX_HOME>/hefesto/bragir/` quando definido), fora do pacote. Sem perfil, `escrever-como-autor` para e oferece `analisar-voz`; as skills de carreira entregam em tom neutro, com aviso. O pacote não contém perfil de voz.

O adaptador dos três controladores emite trabalho, recebe JSON validado e retoma o algoritmo. Não chama API nem escolhe modelos. A [política nativa de modelos](runtime/MODELOS.md) mantém herança da sessão por padrão e preferências OpenAI explícitas separadas da identidade efetiva. Um subagente que caiu recebe o mesmo pedido de novo quando só lê ou quando dá para provar que nada foi gravado. Na dúvida, a falha operacional encerra o run sem fallback histórico, preservando evidências para reconciliação. O executor realiza as ações e informa o modelo efetivo quando conhecido.

O replay preserva respostas salvas, mas não oferece transação sobre ferramentas externas; após interrupção, reconcilie os efeitos e só repita uma ação com prova de que nada foi gravado. O custo de replay cresce com o histórico, limitado pelos tetos dos controladores. Aprovação de uma proposta não autoriza automaticamente publicação, alterações de conta ou geração paga.

## Validação e limites

As 42 skills da distribuição inicial foram avaliadas na etapa de testes comportamentais, com sessões reais e dados sintéticos, incluindo integração de teste com Drive e produção de imagem sob orçamento autorizado. Casos de controlador também usam fixtures técnicas e injeção de falhas identificadas. Essas evidências são internas e não integram este espelho público.

Os comandos abaixo verificam empacotamento, contratos e controles determinísticos. O smoke instala os plugins públicos, confere as skills descobertas e verifica o veto de argumentos do controlador Hermes em perfil temporário; não faz chamadas de modelo, não testa a qualidade de respostas nem comprova acesso aos seus conectores.

```sh
npm --prefix codex test
npm --prefix codex run smoke:install
```

Ferramentas externas, validações visuais/manuais e regras de aprovação continuam sujeitas às capacidades e decisões disponíveis em cada workspace. Ausência de evidência não equivale a validação concluída.

## Manutenção

Há uma fonte editável para cada tipo de conteúdo:

- `plugins/<nome>/skills/` nesta pasta: instruções nativas Codex.
- `../plugins/<nome>/`: domínio, scripts e controladores compartilhados com Claude.
- `runtime/`: adaptador e instruções comuns Codex.
- `resources.json`: inventário das cópias empacotadas. `SKILL.md` herdado vira `CONTRATO.md` em `shared/`.

Não edite `shared/`, `plugins/*/runtime/`, `plugins/*/RUNTIME.md`, `plugins/*/CONTROLADORES.md`, `plugins/*/MODELOS.md` ou licenças copiadas diretamente. Após alterar uma fonte, materialize e confira:

```sh
npm --prefix codex run sync
npm --prefix codex test
```

Os pacotes instalados já contêm os recursos; não há build, dependência npm ou symlink necessário ao consumidor. CI e estágio de publicação verificam ambas as distribuições. Cada plugin mantém sua versão no manifesto e seu CHANGELOG; a tag do marketplace identifica o snapshot público conjunto.

Formato nativo baseado na [documentação oficial de plugins](https://developers.openai.com/plugins/build/plugins). Marketplace: `.agents/plugins/marketplace.json`. Manifesto por pacote: `.codex-plugin/plugin.json`.

As seis skills de carreira/comunicação acrescentadas no Bragir 0.2.0 têm validação separada da rodada inicial. Testes de pacote não comprovam edição de LinkedIn, envio de candidatura ou publicação de portfólio.

## Autoria com Iris

Hefesto e Odin verificam na sessão as skills Iris necessárias antes de redigir prompts ou briefs. Ausência bloqueia essa etapa e orienta habilitação pelo dono; não há instalação transitiva automática. Consulte o [contrato de dependência](plugins/hefesto/DEPENDENCIAS.md). Odin oferece as skills nativas `desafio` e `defaults`, além das seis etapas de domínio. Os nomes de comandos Claude nos contratos são traduzidos para essas entradas, sem pressupor suporte a slash commands no host.
