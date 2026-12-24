# Fluxo principal: Steps 1 a 6

> Leia antes de criar ou alterar o arquivo da entrega, planejar a SPEC ou preparar a branch.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## Fluxo principal

> **Regra geral: pergunte antes de executar cada step/fase**, exceto os passos mecânicos listados em "Exceções" do Step 7 e o que já está autorizado no Log para a mesma ação e escopo (regras 7 e 8 de `../descobrir/references/contrato-de-conversa.md`). Anuncie o que vai fazer (1 frase, [exemplos](#sinalização-ao-usuário-exemplos)), faça, mostre o resultado e espere OK.

### Step 1 — Entender o pedido

Identificar a forma de entrada (tabela de `references/entrada-da-entrega.md`) e classificar o **tipo de entrega**: software | prompt/skill/agente | script/consulta/automação | dashboard | documento/processo | experimento. Software → fluxo completo abaixo, sem mudança. Não-software → mesma espinha (SPEC, OK por step, evidência, log), com os steps adaptados por `references/tipos-de-entrega.md` — e Step 7 sempre Solo (o `dev-loop` é exclusivo de software). Ambíguo → `AskUserQuestion`.

### Step 2 — Arquivo da entrega

Em `/odin:spec` ou planejamento sem implementação, executar antes da escrita o protocolo [Branch local no planejamento /spec](#branch-local-no-planejamento-spec): base detectada, nome legível aprovado, branch local criada/reutilizada e associação registrada.

Reutilize o arquivo indicado na entrada pelo meio. Para localizar ou criar os demais,
siga a convenção da entrega.

Entrega de um desafio → criar/abrir `entregas/<entrega-slug>.md` no diretório do desafio (resolução do diretório no contrato da capa); avulsa → `<dirSpecs>/YYYY-MM-DD-<slug>-spec.md`, com `dirSpecs` já resolvido na entrada — grave no diretório resolvido, nunca no default literal. Se a entrega pertence a um desafio, ANTES de criar/abrir o arquivo: ler a capa (`desafio.md` do desafio) e imprimir o bloco 📍 (formato no contrato: `../descobrir/references/capa-template.md`). Para iniciar ou prosseguir numa entrega de desafio expresso, confira GATE E e GATE 4 pela regra de retomada da capa; com gate aberto ou aprovação do plano incerta, encaminhe `descobrir` no gate aplicável antes de criar a entrega ou implementar. Entrega vinda do `plano.md` já traz hipótese/métrica — não recriar; completar as seções técnicas. Com issue aceita, inclua vínculo e retrato datado de `references/fonte-de-tarefas.md` na prévia. Propor título + descrição estruturada e **só gravar após OK**.

Estrutura do arquivo:

- `# Entrega: <título>`
- Linha de vínculo — só em entrega de um desafio: `**Desafio:** <slug> · **Hipótese:** H<n> · **Métrica:** <do placar>`
- Em entrega de issue, grave `**Tarefa:**` no cabeçalho e o retrato datado em seção própria conforme `references/fonte-de-tarefas.md`.
- `**Tipo:** <software | prompt/skill/agente | script/consulta/automação | dashboard | documento/processo | experimento>` (taxonomia em `references/tipos-de-entrega.md`)
- `**Estado:** <planejado | em execução | implementado | validado | parcialmente validado | bloqueado | pronto para merge | pronto para produção | entregue>` — atualizar a cada mudança; `validado` exige evidência no log
- `## SPEC` — formato canônico em `../dev-loop/references/spec-template.md` (com gate de prontidão preenchido antes do OK; o arquivo completo — vínculo + SPEC + log — é o **Implementation Pack** da entrega)
- `## Log de execução` — cronológico: plano aprovado, FUPs do loop, desvios, reporte final; toda entrada segue as [regras do Log](continuidade-e-retomada.md#regras-do-log-de-execução)

Descrição da entrega: usar as seções aplicáveis, omitir as que não fizerem sentido:

- **OBJETIVO** (1-2 frases)
- **CONTEXTO / OBJETIVO ESTRATÉGICO** (se a entrega pertence a um desafio: qual problema, qual hipótese testa, qual métrica do placar observa)
- **BENEFÍCIOS PARA O PRODUTO**
- **O QUE SERÁ ENTREGUE**
- **REGRAS E LÓGICAS**
- **POSICIONAMENTO / LAYOUT** (se UI)
- **ACESSIBILIDADE** (se UI)
- **DECISÕES TÉCNICAS**
- **CENÁRIOS DE TESTES (QA)**
- **CRITÉRIOS DE ACEITE**

Para bug/correção, focar em: **PROBLEMA**, **CAUSA RAIZ (se conhecida)**, **COMPORTAMENTO ESPERADO**, **CRITÉRIOS DE ACEITE**.

### Step 3 — Branch base

Com trabalho iniciado, preserve a origem reconciliada pelo protocolo de retomada ou de adoção. Em entrega nova, use a branch principal detectada e informe em uma linha, junto do anúncio do Step 4, sem parada própria; o dono corrige se for outra. Resolver `remotoBase` pelo repositório alvo configurado ou pelo único remoto local (`git remote`); se o destino continuar ambíguo, perguntar. Candidatos: a `Branch base` registrada em `references/patterns-por-projeto.md` (tem prioridade; se divergir de `git symbolic-ref refs/remotes/<remotoBase>/HEAD`, a desse remoto é um segundo candidato) ou, sem registro, a desse remoto; e a branch atual, quando não é a principal e tem commits fora dela (`git log <principal>..HEAD` não vazio: entrega empilhada). `AskUserQuestion` (**"Em qual branch devo me basear?"**) só se a detecção falhar ou houver mais de um candidato. Em caso de ambiguidade, encerre a pergunta na escolha da base. Uma resposta como “main” resolve apenas a origem. Guarde-a como `branchBase` e registre no contrato de sessão do Step 5.

**Base local e remota (entrega nova com remoto):** compare a ponta local de `branchBase` com a do remoto, só por
leitura: `GIT_TERMINAL_PROMPT=0 git -c http.lowSpeedLimit=1 -c http.lowSpeedTime=15 ls-remote --exit-code --heads "$remotoBase" "refs/heads/$branchBase"`.
Por HTTP, a consulta desiste depois de 15 segundos sem resposta e não pede usuário. Diga o resultado no
anúncio deste step, porque o planejamento mede a base local, e de novo na mensagem que pede o OK da branch:

- Exit 0 com o SHA local: siga sem aviso.
- Exit 0 com outro SHA: avise que a base local difere da remota e mostre os dois SHAs.
- Exit 0 sem a branch local: avise que a base só existe no remoto, mostre o SHA e pergunte se o dono cria a
  branch local ou escolhe outra base. Sem a ponta local, a preparação da branch não continua.
- Exit 2: avise que a base não existe no remoto.
- Outro erro (sem rede, sem acesso), consulta sem resposta ou cortada, inclusive por SSH, ou fora do escopo da
  rodada: avise que a base remota não foi conferida. Nunca trate como igual.

Nada é baixado nem atualizado por causa do aviso: a branch parte da base local aprovada. Atualizar a base é
decisão do dono; se ele atualizar, resolva o SHA de novo antes de seguir.

### Step 4 — Planejamento → SPEC (OBRIGATÓRIO)

Na entrada pelo meio, confira a SPEC existente e reaproveite a exploração e as decisões
comprovadas. Aplique 4a–4c só ao que ainda exige planejamento.

A arquitetura segue as **regras ponytail P1–P18** (fonte única: `../dev-loop/references/escada-ponytail.md`): antes de propor qualquer código novo, descer a escada P1–P7 e parar no primeiro degrau que resolve. **P8** é inegociável (segurança, validação de fronteiras e a11y nunca entram no corte) e **P10** exige justificativa escrita para cada dependência nova que a spec propuser.

- **4a — Pré-scan + exploração:** começar econômico por padrão: varredura sequencial ou 1 agente `Explore` para estimar complexidade, riscos e áreas tocadas. Métodos concretos de investigação em `../descobrir/references/metodologias-investigacao.md`. Se antes da SPEC a entrega já mostrar risco médio/alto e houver ganho claro em paralelizar, apresentar um **perfil inicial provisório** (Econômico / Balanceado / Máximo) e deixar o usuário ajustar agentes/modelo/effort. Exploração usa Sonnet no mínimo — JAMAIS haiku. Balanceado/Máximo paralelizam agentes `Explore` por ângulo: arquitetura/padrões, candidatos a reuso, pontos de integração/regressão, `CLAUDE.md`/rules/READMEs/`<dirSpecs>/`.
  Na suíte existente, busque pelos paths, símbolos e comportamento das unidades. Rode na base
  os casos candidatos e confronte suas expectativas com o comportamento pretendido.
  **Reconhecimento da base (software):** use o SHA completo da origem aprovada. Se ainda
  estiver planejando, resolva o commit candidato do Step 3, mostre-o na aprovação e confira
  no Step 5. Se mudar, meça de novo e revise o impacto antes de executar. Da raiz física, rode
  `node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/reconhecer-base.mjs" --perfil <arquivoPerfilBase> <shaDaBase> <arquivos-alvo>...`
  (sem `--perfil` quando o arquivo não existe). Ele mede a base pelo git, sem executar código do
  projeto: gerenciador, pacote dono de cada alvo, runner e forma do comando que o portão aceita,
  aliases conferidos, onde os testes moram, linhas de cada alvo e testes que já o importam. Com o
  perfil salvo, diz se cada pacote ainda confere e traz os comandos validados. Valide o comando de
  cada pacote rodando na base um teste existente, salvo quando o perfil o traz validado e o pacote
  confere; os testes listados entram na busca acima. No Log, registre só a linha de medição:
  a seção inteira fora da SPEC duplica `## Base existente` e o preflight bloqueia.
- **Aprendizados (opcional):** após explorar e antes de fechar critérios, consulte apenas os
  pertinentes ao planejamento, se o dono tiver habilitado o piloto neste workspace. Siga o
  [protocolo local](aprendizados.md) no agente principal, fora do brief para o planner.
- **4b — Brainstorming:** `superpowers:brainstorming` se disponível (SEMPRE que estiver); senão conduzir manualmente com o mesmo rigor (intenção → alternativas → trade-offs → convergência). Verificar dependências (PRs, releases, packages).
- **Contrato de qualidade de software (antes de 4c):** ler **Planejamento e contrato da SPEC** em `../dev-loop/references/quality-contract.md` e **Regras base** e **Perfis por área** em `../dev-loop/references/autoria-de-codigo.md`.
  Ler também, no `quality-contract.md`, **Refatoração de legado** se a entrega refatora código existente e
  **Decomposição antes e durante a implementação** se um alvo passa de 400 linhas. Resolver convenções por
  instruções/configuração e registrar fonte/decisão. Selecionar base + perfis da área
  (typescript/frontend/backend) com seus checks. Planejar interfaces mínimas,
  testes independentes e recorte por responsabilidade; arquivo tocado >400 linhas novo, que cruza o limite ou cresce
  >40 sobre a base exige decisão em `decomposition` (SPEC e Markdown ficam fora), sem divisão cega ou refatoração geral. Não instalar bibliotecas.
- **4c — SPEC de software:** no formato canônico `../dev-loop/references/spec-template.md`: objetivo, critérios de aceite TODOS verificáveis e mapeados pra testes executáveis (é esse mapa que alimenta o portão TDD do Step 7), cada critério escrito como exemplo Dado/Quando/Então (quando o dono descreve em prosa, reescreva neste formato e confirme com ele; SPEC antiga em prosa segue aceita), com a coluna `Tipo` (reprodução ou preservação) decidida com o dono, non-goals, restrições, unidades paralelizáveis com contratos e seção única `Contrato de qualidade` no schema canônico; inclua a seção `## Base existente` gerada de novo com os arquivos da tabela de unidades e colada sem editar (o carimbo final é conferido); validar software com `spec-ids.mjs <spec> --quality` antes do TDD; gravar na seção `## SPEC` do arquivo da entrega. Preencha **Testes existentes que esta entrega altera** com os casos que a mudança contradiz, as expectativas antes/depois e a aprovação do dono. Registre o comando de busca quando a lista estiver vazia.
- **4c — SPEC-lite:** para não-software, indique Solo mesmo em planejamento sem execução e use a [variante SPEC-lite](../../dev-loop/references/spec-template.md#variante-não-software-spec-lite), com forma de verificação e evidência observável por critério; fatie só quando útil.
- **Quem autora (Step 4c nas duas variantes):** spec é trabalho de arquiteto, e o planner titular é **Fable** (Opus é revisor e piso de fallback). Sessão rodando Fable → você mesmo autora. Qualquer outra sessão (**Opus incluso**) → despache o agente `odin:arquiteto` promovido via `model: "fable"` pra desenhar/decompor a SPEC (o frontmatter garante Opus como piso se a promoção não vingar) e **você consolida** o retorno no template; monte o brief do `odin:arquiteto` com `iris:delegar-agente`, que ajusta o texto ao modelo de destino. Envie o [brief do Step 4c por tipo](tipos-de-entrega.md#brief-do-arquiteto-no-step-4c) completo, incluindo o tipo do Step 1 e o link da variante; aplique o mesmo contrato se você for o autor. O default `dev_loop_arquiteto` governa planner e advisor: se estiver `opus`, a sessão Opus autora direto. Racional: erro de spec multiplica em TODAS as unidades da implementação — é o ponto de maior alavancagem do modelo caro.

Iterar até a **spec ser aprovada**. Se o pedido for apenas `/odin:spec` ou "não implementa", parar aqui: entregar a SPEC e, no máximo, registrar um perfil de execução sugerido — sem opt-in de execução, sem Step 7, sem commit automático, push ou PR. A branch local já foi preparada pelo protocolo de `/odin:spec`; registrar aprovação da SPEC e preservar a associação no Log. Para não-software, siga em Solo com o portão de verificação. Para software que o usuário quer implementar agora, apresentar junto o **Plano de custo/rigor** do `dev-loop` (a sugestão inicial honra o `perfil_custo_padrao` e o tiering `dev_loop_*` dos defaults quando existirem) e perguntar o **modo do Step 7** (Solo × Loop) e, se Loop, confirmar o perfil escolhido + opt-in multi-agente. A IA recomenda; o usuário decide.

### Step 5 — Plano aprovado → log

Registrar no `## Log de execução` do arquivo da entrega, como entrada `[Step 5]`: data, resumo do plano aprovado, hipótese que testa (ou o registro de execução sem desafio, por decisão do dono), modo escolhido (Solo/Loop + perfil) e o **contrato de sessão** — `branchBase`, o SHA da origem aprovada (`shaBaseAprovado`, inclusive quando anterior à ponta atual), `branchTrabalho`, comandos de validação detectados, scope de commitlint e idioma. Inclua a restrição aprovada que governa o próximo ato, seu alcance e a referência à fonte conforme o sinal de continuidade. É esse registro que sobrevive à compactação e permite a retomada não re-perguntar nem chutar.

### Step 6 — Criar a branch

Na entrega direta, executar o mesmo protocolo de [preparação da branch](#branch-local-no-planejamento-spec) usado por `/odin:spec`. Usar `branchTrabalho` e `shaBaseAprovado` do contrato. Conferir o nome e o SHA inicial antes de registrar sucesso ou iniciar o Step 7. Se `[branch-spec]` já associa a branch à entrega, seguir o caminho de retomada do protocolo, preservando os commits posteriores. Falha de preparação interrompe a entrega neste passo.

## Branch local no planejamento /spec

O Step 6 da entrega direta usa esta mesma preparação. Para artefatos versionados no repo, em `/odin:spec` ou pedido de gerar SPEC sem implementar, antecipar a preparação da branch para antes de gravar o arquivo da entrega/SPEC do Step 2. Isso não autoriza implementação, opt-in de execução, commit, push ou PR. Preservar a exceção de `references/tipos-de-entrega.md` para artefatos fora de Git: registrar destino/versionamento, sem inventar branch ou inicializar repositório.

1. Ler Estado e Log existentes antes de escrever. Inspecionar `git status --short` e a branch atual. Entrega nova exige árvore limpa no início. Na adoção autorizada de trabalho iniciado fora do Odin, siga a regra de retomada na branch ativa. No Step 6 direto, identificar também as alterações de planejamento desta entrega já autorizadas nos Steps 2–5. Alteração alheia ou de origem incerta exige decisão antes de qualquer troca; não trocar de branch com alterações pendentes. Na retomada, alterações da própria entrega podem permanecer na branch correta; se seria necessário trocar de branch, parar e pedir decisão. Prosseguir sem stash, reset ou pull automáticos.
2. Na retomada ou adoção, confira e preserve a origem aprovada, mesmo se a base avançou. Para entrega nova, resolver `branchBase` pelo Step 3, somente por leitura. Obter o SHA completo da branch local com `git rev-parse --verify "refs/heads/${branchBase}^{commit}"` e guardá-lo em `shaBaseAprovado`. Falha encerra a preparação. Um candidato inequívoco é anunciado. Com vários candidatos ou detecção falha, pergunte pela origem e aguarde. Escolher a base não autoriza criar ou trocar de branch. Não combine a escolha da origem com um OK implícito para a ação seguinte. Não escolher silenciosamente outra base nem criar repositório quando Git não estiver disponível.
3. Para branch nova, propor `branchTrabalho` legível pela `convencao_branch` (default `feat/<entrega-slug>`; com issue, propor `feat/<N>-<entrega-slug>` pelo vínculo). Validar com `git check-ref-format --branch`. Apresentar nome, base e SHA e obter OK para criar/entrar na branch antes de gravar a SPEC. A mesma mensagem traz o que a comparação do Step 3 tiver a avisar: a base local difere da remota, com os dois SHAs; a base não existe no remoto; ou a base remota não foi conferida. Refaça a consulta se ela não for desta sessão. Uma pergunta por vez; reutilizar autorização da sessão para a mesma ação e entrega.
4. Branch inexistente: executar o bloco abaixo com os valores já aprovados, na worktree da entrega. A base pode estar aberta em outra worktree. Se a referência local avançou desde a aprovação, parar e resolver a revisão com o dono. Qualquer falha interrompe a escrita da SPEC e o Step 7; conservar a árvore e registrar o diagnóstico.

   ```bash
   git check-ref-format --branch "$branchTrabalho" &&
   shaLocal=$(git rev-parse --verify "refs/heads/${branchBase}^{commit}") &&
   test "$shaLocal" = "$shaBaseAprovado" &&
   git switch -c "$branchTrabalho" "$shaBaseAprovado" &&
   test "$(git branch --show-current)" = "$branchTrabalho" &&
   test "$(git rev-parse --verify HEAD)" = "$shaBaseAprovado"
   ```
5. Branch existente: conferir o Log, o path da SPEC e o estado real. Na primeira adoção, a confirmação explícita do escopo, da branch ativa e da origem pelo dono fornece o vínculo ainda ausente do Log. Associação inequívoca à mesma entrega permite reutilizar sem recriar, renomear ou repetir autorização já registrada. Conferir o nome da branch ativa e, com origem registrada, executar `git merge-base --is-ancestor "$shaBaseAprovado" HEAD` depois de entrar nela. Falha interrompe a retomada; os commits posteriores à criação podem existir. Se pertencer a outra entrega ou a associação estiver ausente/ambígua, perguntar antes de reutilizar ou escolher outro nome; nunca sobrescrever, deletar ou acrescentar sufixo automaticamente. Se estiver ocupada em outra worktree, informar onde está e pedir decisão, sem forçar a troca.
6. Já na branch correta, gravar SPEC e uma entrada `[branch-spec]` no Log com `branchBase`, `shaBaseAprovado`, `branchTrabalho`, path da SPEC e autorização usada. Registrar aprovação da SPEC no Step 4, mesmo sem Step 5. Manter Estado de planejamento até aprovação. Sem commit automático: arquivos não commitados pertencem à árvore de trabalho, não ficam isolados na branch por si só; informar esse estado ao dono.
7. Ao pedir implementação depois, reaproveitar SPEC aprovada e `[branch-spec]`; completar modo/perfil e contrato do Step 5 sem mudar a associação. Step 6 apenas verifica a branch já preparada. SPEC legada sem branchBase ou branchTrabalho exige resolver os campos ausentes e obter autorização antes de criar/trocar branch; registrar a associação somente após conferir a branch correta, sem refazer planejamento aprovado. Não confundir branchBase (nome da base) com baseRef (SHA completo exigido pelo dev-loop).

## Sinalização ao usuário (exemplos)

Antes de cada step principal, anunciar em 1 frase — curto, específico, escaneável:

- "🧭 Step 0.5 — portão de desafio: isso é tarefa ou desafio disfarçado?"
- "📋 Step 2 — abrindo o arquivo da entrega `entregas/<entrega-slug>.md`..."
- "🔗 Step 3: branch base `<branchBase>` (detectada; corrija se for outra)"
- "🧠 Step 4 — exploração + brainstorming + spec (escada ponytail)..."
- "💸 Step 4 — plano de custo/rigor: sugiro `<perfil>` para gastar menos tokens com segurança..."
- "🌿 Step 6 — criando branch `feat/<entrega-slug>`..."
- "🔁 Step 7 — modo Loop: disparando o `dev-loop` (N unidades, M agentes)..."
- "✅ Step 8: validações + testes (rodando, passo mecânico; verificação com dados reais, sistema externo ou custo pede OK)"
- "🚀 Step 10 — push + PR (preciso do seu OK)"
