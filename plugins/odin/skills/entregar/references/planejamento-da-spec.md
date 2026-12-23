# Fluxo principal: Steps 1 a 6

> Leia antes de criar ou alterar o arquivo da entrega, planejar a SPEC ou preparar a branch.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## Fluxo principal

> **Regra geral: pergunte antes de executar cada step/fase**, exceto os passos mecânicos listados em "Exceções" do Step 7 e o que já está autorizado no Log para a mesma ação e escopo (regras 7 e 8 de `../descobrir/references/contrato-de-conversa.md`). Anuncie o que vai fazer (1 frase, exemplos em `references/steps-detalhados.md`), faça, mostre o resultado e espere OK.

### Step 1 — Entender o pedido

Identificar a forma de entrada (tabela de `references/entrada-da-entrega.md`) e classificar o **tipo de entrega**: software | prompt/skill/agente | script/consulta/automação | dashboard | documento/processo | experimento. Software → fluxo completo abaixo, sem mudança. Não-software → mesma espinha (SPEC, OK por step, evidência, log), com os steps adaptados por `references/tipos-de-entrega.md` — e Step 7 sempre Solo (o `dev-loop` é exclusivo de software). Ambíguo → `AskUserQuestion`.

### Step 2 — Arquivo da entrega

Em `/odin:spec` ou planejamento sem implementação, executar antes da escrita o protocolo "Branch local no planejamento /spec" de `references/steps-detalhados.md`: base detectada, nome legível aprovado, branch local criada/reutilizada e associação registrada.

Reutilize o arquivo indicado na entrada pelo meio. Para localizar ou criar os demais,
siga a convenção da entrega.

Entrega de um desafio → criar/abrir `entregas/<entrega-slug>.md` no diretório do desafio (resolução do diretório no contrato da capa); avulsa → `<dirSpecs>/YYYY-MM-DD-<slug>-spec.md`, com `dirSpecs` já resolvido na entrada — grave no diretório resolvido, nunca no default literal. Se a entrega pertence a um desafio, ANTES de criar/abrir o arquivo: ler a capa (`desafio.md` do desafio) e imprimir o bloco 📍 (formato no contrato: `../descobrir/references/capa-template.md`). Estrutura e template: `references/steps-detalhados.md`. Para iniciar ou prosseguir numa entrega de desafio expresso, confira GATE E e GATE 4 pela regra de retomada da capa; com gate aberto ou aprovação do plano incerta, encaminhe `descobrir` no gate aplicável antes de criar a entrega ou implementar. Entrega vinda do `plano.md` já traz hipótese/métrica — não recriar; completar as seções técnicas. Com issue aceita, inclua vínculo e retrato datado de `references/fonte-de-tarefas.md` na prévia. Propor título + descrição estruturada e **só gravar após OK**.

### Step 3 — Branch base

Com trabalho iniciado, preserve a origem reconciliada pelo protocolo de retomada ou de adoção. Em entrega nova, use a branch principal detectada e informe em uma linha, junto do anúncio do Step 4, sem parada própria; o dono corrige se for outra. Resolver `remotoBase` pelo repositório alvo configurado ou pelo único remoto local (`git remote`); se o destino continuar ambíguo, perguntar. Candidatos: a `Branch base` registrada em `references/patterns-por-projeto.md` (tem prioridade; se divergir de `git symbolic-ref refs/remotes/<remotoBase>/HEAD`, a desse remoto é um segundo candidato) ou, sem registro, a desse remoto; e a branch atual, quando não é a principal e tem commits fora dela (`git log <principal>..HEAD` não vazio: entrega empilhada). `AskUserQuestion` (**"Em qual branch devo me basear?"**) só se a detecção falhar ou houver mais de um candidato. Em caso de ambiguidade, encerre a pergunta na escolha da base. Uma resposta como “main” resolve apenas a origem. Guarde-a como `branchBase` e registre no contrato de sessão do Step 5.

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
- **Contrato de qualidade de software (antes de 4c):** carregar `../dev-loop/references/quality-contract.md`;
  resolver convenções por instruções/configuração e registrar fonte/decisão. Selecionar base +
  perfis da área (typescript/frontend/backend) com seus checks. Planejar interfaces mínimas,
  testes independentes e recorte por responsabilidade; arquivo tocado >400 linhas novo, que cruza o limite ou cresce
  >40 sobre a base exige decisão em `decomposition` (SPEC e Markdown ficam fora), sem divisão cega ou refatoração geral. Não instalar bibliotecas.
- **4c — SPEC de software:** no formato canônico `../dev-loop/references/spec-template.md`: objetivo, critérios de aceite TODOS verificáveis e mapeados pra testes executáveis (é esse mapa que alimenta o portão TDD do Step 7), cada critério escrito como exemplo Dado/Quando/Então (quando o dono descreve em prosa, reescreva neste formato e confirme com ele; SPEC antiga em prosa segue aceita), com a coluna `Tipo` (reprodução ou preservação) decidida com o dono, non-goals, restrições, unidades paralelizáveis com contratos e seção única `Contrato de qualidade` no schema canônico; inclua a seção `## Base existente` gerada de novo com os arquivos da tabela de unidades e colada sem editar (o carimbo final é conferido); validar software com `spec-ids.mjs <spec> --quality` antes do TDD; gravar na seção `## SPEC` do arquivo da entrega. Preencha **Testes existentes que esta entrega altera** com os casos que a mudança contradiz, as expectativas antes/depois e a aprovação do dono. Registre o comando de busca quando a lista estiver vazia.
- **4c — SPEC-lite:** para não-software, indique Solo mesmo em planejamento sem execução e use a [variante SPEC-lite](../../dev-loop/references/spec-template.md#variante-não-software-spec-lite), com forma de verificação e evidência observável por critério; fatie só quando útil.
- **Quem autora (Step 4c nas duas variantes):** spec é trabalho de arquiteto, e o planner titular é **Fable** (Opus é revisor e piso de fallback). Sessão rodando Fable → você mesmo autora. Qualquer outra sessão (**Opus incluso**) → despache o agente `odin:arquiteto` promovido via `model: "fable"` pra desenhar/decompor a SPEC (o frontmatter garante Opus como piso se a promoção não vingar) e **você consolida** o retorno no template; monte o brief do `odin:arquiteto` com `iris:delegar-agente`, que ajusta o texto ao modelo de destino. Envie o [brief do Step 4c por tipo](tipos-de-entrega.md#brief-do-arquiteto-no-step-4c) completo, incluindo o tipo do Step 1 e o link da variante; aplique o mesmo contrato se você for o autor. O default `dev_loop_arquiteto` governa planner e advisor: se estiver `opus`, a sessão Opus autora direto. Racional: erro de spec multiplica em TODAS as unidades da implementação — é o ponto de maior alavancagem do modelo caro.

Iterar até a **spec ser aprovada**. Se o pedido for apenas `/odin:spec` ou "não implementa", parar aqui: entregar a SPEC e, no máximo, registrar um perfil de execução sugerido — sem opt-in de execução, sem Step 7, sem commit automático, push ou PR. A branch local já foi preparada pelo protocolo de `/odin:spec`; registrar aprovação da SPEC e preservar a associação no Log. Para não-software, siga em Solo com o portão de verificação. Para software que o usuário quer implementar agora, apresentar junto o **Plano de custo/rigor** do `dev-loop` (a sugestão inicial honra o `perfil_custo_padrao` e o tiering `dev_loop_*` dos defaults quando existirem) e perguntar o **modo do Step 7** (Solo × Loop) e, se Loop, confirmar o perfil escolhido + opt-in multi-agente. A IA recomenda; o usuário decide.

### Step 5 — Plano aprovado → log

Registrar no `## Log de execução` do arquivo da entrega, como entrada `[Step 5]`: data, resumo do plano aprovado, hipótese que testa (ou o registro de execução sem desafio, por decisão do dono), modo escolhido (Solo/Loop + perfil) e o **contrato de sessão** — `branchBase`, o SHA da origem aprovada (`shaBaseAprovado`, inclusive quando anterior à ponta atual), `branchTrabalho`, comandos de validação detectados, scope de commitlint e idioma. Inclua a restrição aprovada que governa o próximo ato, seu alcance e a referência à fonte conforme o sinal de continuidade. É esse registro que sobrevive à compactação e permite a retomada não re-perguntar nem chutar.

### Step 6 — Criar a branch

Na entrega direta, executar o mesmo protocolo de [preparação da branch](steps-detalhados.md#branch-local-no-planejamento-spec) usado por `/odin:spec`. Usar `branchTrabalho` e `shaBaseAprovado` do contrato. Conferir o nome e o SHA inicial antes de registrar sucesso ou iniciar o Step 7. Se `[branch-spec]` já associa a branch à entrega, seguir o caminho de retomada do protocolo, preservando os commits posteriores. Falha de preparação interrompe a entrega neste passo.
