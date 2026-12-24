# Entrada, pré-requisitos e portão de desafio

> Leia ao receber o pedido, antes do Step 1.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## Quando NÃO usar

- Mudança trivial (typo, 1 linha) — fluxo direto sem skill
- Investigação/análise pura (sem implementação) — fluxo direto (ou skill `descobrir` se for desafio)
- Desafio sem problema/placar estruturado — Step 0.5 desafia
- Hotfix urgente em produção — workflow diferente (fora de scope)

## Aprendizados locais de revisão

Se o dono pedir para consultar ou guardar aprendizados de uma revisão ou do planejamento,
ou confirmar uma proposta pendente, siga [o protocolo local](aprendizados.md)
na conversa do agente principal. Leia `${CLAUDE_PLUGIN_ROOT}/skills/entregar/references/aprendizados.md`
da raiz fornecida pelo runtime para esta skill. Use a mesma raiz para chamar o helper.
Se o pedido for só essa ação pontual, conclua pela conversa ao receber o resultado do helper
ou mostrar a prévia. Abra os passos de entrega somente quando houver uma entrega
solicitada ou em curso. Preserve o step aberto e volte a ele só se houver trabalho autorizado.

## Formas de entrada

Com trabalho iniciado, SPEC indicada ou pedido de revisão, siga primeiro a
[entrada pelo meio](continuidade-e-retomada.md#entrada-pelo-meio).
Se o pedido for só de análise, responda em leitura e encerre antes de abrir uma entrega.

| Forma | Exemplo | Rota |
|---|---|---|
| Entrega do plano de um desafio | "faz a entrega frete-no-carrinho" | Step 2, com hipótese/métrica herdadas do `plano.md` |
| Linguagem natural | "implementa o botão de compartilhar no perfil" | Step 0.5 → Step 2 |
| Issue por número ou URL | pedido de implementar uma issue referenciada | Step 0 detectar e ler → conferir vínculo e retomada → Step 0.5 → Step 2 |
| Issue/descrição colada | issue/descrição pronta, colada na conversa | Step 0.5 → Step 2 (idem) |
| **Retomada** | "continua/retoma/termina a entrega X", ou qualquer pedido cujo arquivo de entrega já exista com `Estado` não-terminal | Protocolo de retomada (`references/continuidade-e-retomada.md`) — **reaproveita 0.5 e 1 registrados**, confere dados de branch no Log e volta ao step aberto |

**Resolução de paths:** resolver `dirDesafios`, `dirSpecs`, `arquivoPendencias` e `arquivoPerfilBase` nesta ordem:
`CLAUDE.md` do workspace (`## Paths do workspace`) → defaults do usuário (`local_desafios`,
`local_specs`, `local_pendencias`, `local_perfil_base`) → convenção descoberta no cwd → default documentado pela
regra 7 de `../descobrir/references/capa-template.md`. Exatamente um candidato existente é
usado; mais de um candidato concorrente exige perguntar; nenhum candidato cai no default
documentado. As menções literais nesta skill são ilustrativas do default, não hardcode.

**Sem arquivo indicado**, antes de classificar a forma de entrada, procure entrega em andamento em
`<dirDesafios>/*/entregas/*.md` e `<dirSpecs>/*-spec.md` pela entrega que case
com o pedido e ainda esteja aberta. Um `entregue` com fechamento por confirmar também
entra na retomada: confira o commit local ou a ponta remota conforme o
[protocolo de fechamento](commit-e-pr.md#fechamento-versionado-steps-911).
Achou 1 → retomada. Achou 2+ → perguntar qual (1 pergunta com a lista). Com issue, case pelo vínculo canônico conforme `references/fonte-de-tarefas.md`, inclusive se o título mudou. Nenhum → confira se há [trabalho iniciado fora do Odin](continuidade-e-retomada.md#trabalho-iniciado-fora-do-odin) antes de tratar como entrega nova.

Resumo, status, reunião, workshop ou conversa SOBRE o desafio não acionam entrega.
Pergunte só se a intenção for ambígua.

## 💾 Defaults do usuário (persistidos)

Contrato completo: `references/defaults.md`. Consulte `~/.claude/odin/defaults.md` somente se o escopo permitir acesso pessoal e ainda faltar configuração aplicável. Em escopo local, pule até a sondagem de existência desse arquivo.

1. Dentro do escopo permitido, arquivo existente → usar os valores sem re-perguntar; arquivo ou campo ausente → seguir para a convenção do cwd e o default documentado, sem perguntar só por isso (protocolo de `references/defaults.md`). Gravar defaults só quando o usuário pedir (ou via `/odin:defaults`).
2. Override mencionado na conversa vale só para a rodada; regravar default só quando o usuário disser que virou padrão.
3. `/odin:defaults` consulta ou atualiza esses valores sem iniciar fluxo de entrega.

## Pré-requisitos (Step 0)

Validar **antes de mutar**. Falhas locais de Git ou da worktree exigem resolver o pré-requisito do passo que usa Git.

1. Resolva a fonte de tarefas e o destino do PR separadamente pelo pedido, instruções do projeto e remoto. Para uma operação no GitHub, se permitido, execute `detectar` pelo adaptador de `references/fonte-de-tarefas.md`. Para outro serviço, use apenas o adaptador autorizado do projeto, sem `gh` ou sondagem do GitHub. Em ambos, confira identidade, acesso, repositório e fork no destino aplicável. Se faltar evidência, pare a ação dependente e informe a lacuna. Ofereça `abrir_pr_padrao=commit-local` só para a rodada e aguarde a escolha. Com fonte e destino locais, dispense `gh`.
2. Dentro de git repo: `git rev-parse --is-inside-work-tree`
3. **Working tree limpo:** `git status --short` vazio (ignorar `<arquivoPendencias>`, resolvido acima — no default, `docs/pendencias.md`). Com alterações, primeiro separe retomada, trabalho iniciado fora do Odin e mudanças alheias. Não troque de branch com pendências. Antes de criar outra, obtenha a decisão que faltar.

## 🧭 Step 0.5 — Portão de desafio (anti-tarefa, OBRIGATÓRIO)

Antes de planejar QUALQUER entrega, classifique o pedido:

**A) Tarefa legítima** — bug claro, ajuste bem definido, ou entrega do `plano.md` JÁ ligada a hipótese (a entrega referencia a hipótese que testa). → Step 1 direto.

**B) Desafio disfarçado de tarefa** — nasce de um objetivo de resultado ("melhorar retenção") ou objetivo técnico habilitador ("acelerar releases") mas chega como entrega pronta ("faz a tela de X", "implementa BFF"), SEM problema/placar/hipótese registrados. **Condição necessária: a entrega/solução foi definida ANTES do problema** — sem ela, não é B. Agravantes (reforçam, não disparam sozinhos): nenhum número, nenhuma hipótese, ninguém olhou dado, justificativa é "me pediram".

**C) Problema vago sem entrega definida** ("quero melhorar o engajamento") — não é tarefa nem tarefa disfarçada: ainda não existe entrega pra especificar. Ofereça rotear pra `/odin:desafio` (abertura decisão-first da `descobrir`), **sem** o script de solução pronta de B.

Se **B**, NÃO comece a implementar. Diga algo como:

> "Isso parece parte de um desafio, não uma tarefa avulsa. Antes de eu codar: qual placar essa entrega move, e qual hipótese ela testa? Se ainda não temos isso, o `/odin:desafio` estrutura o problema — e aí essa entrega entra no plano testando uma hipótese de verdade."

Usuário topa estruturar → **roteie para `/odin:desafio`** (skills `descobrir`/`definir`) e retome no Step 1 com a entrega ligada a uma hipótese. Usuário decide seguir direto → registrar no `## Log de execução` da entrega: "entrega executada sem desafio estruturado, por decisão do dono" — e seguir. **Você desafia uma vez, com respeito; não sequestra o fluxo.**

## Detecção de defaults do projeto

Antes do Step 1 (leituras em paralelo; conferir antes `references/patterns-por-projeto.md`):

| Item | Como detectar | Fallback |
|---|---|---|
| Nome do repo | `package.json` (`name`, `workspaces`) ou manifesto equivalente | Perguntar |
| Branch principal | `git symbolic-ref refs/remotes/<remotoBase>/HEAD` (remoto do projeto) | Perguntar |
| Comandos de validação | scripts de `lint`/`typecheck`/`test`/`build` do manifesto do projeto | Perguntar |
| Commitlint scopes | `.commitlintrc*` / `commitlint.config.*` (`scope-enum`) | Perguntar |
| Idioma commit/PR | defaults do usuário; README/CLAUDE.md | Perguntar |
| Template de PR | `.github/PULL_REQUEST_TEMPLATE.md` (e variantes) | Gerar inline |

**Princípio:** em dúvida ou faltando dado → **perguntar** via `AskUserQuestion`. Nunca chutar em algo que cria estado externo.

## Quando perguntar ao usuário

Sempre que houver ambiguidade, preferir perguntar a chutar: entrega de desafio × avulsa; branch base e comandos de validação quando a detecção falhar ou for ambígua; branch alvo da PR; scope do commitlint e idioma; spec vazia; desvio que impede um critério da SPEC; e antes de commit, push e PR. O que é mecânico se verifica e se informa (regra 8 do contrato de conversa).

## Integração com outras skills

Esta skill **invoca** (sem duplicar lógica):

- `descobrir`/`definir` (este plugin) — portão de desafio (Step 0.5) via `/odin:desafio`; no sentido inverso, o plano da rodada do `desenvolver` gera as entregas que entram aqui pelo Step 2
- `dev-loop` (este plugin) — Step 7 modo Loop; fonte única de Plano de custo/rigor e roteamento de modelos (a escada ponytail + portão TDD vivem na reference compartilhada `escada-ponytail.md`, e o formato de spec em `spec-template.md`, ambas nas references dela)
- `superpowers:brainstorming` — Step 4b, se disponível

## References de domínio (carregar sob demanda)

| Arquivo | Quando carregar |
|---|---|
| `references/tipos-de-entrega.md` | No Step 1, quando a entrega não é (só) código de software — taxonomia, adaptação dos steps por tipo e estados da entrega |
| `../descobrir/references/metodologias-investigacao.md` | Step 4a exploração — arqueologia git, mapa de dependências, tracing; compartilhada com `descobrir` |
| `references/patterns-por-projeto.md` | Ao começar a trabalhar num repo — se ele estiver lá, use os valores sem re-detectar |
| `references/convencoes-formatacao.md` | Antes de escrever/editar código pela primeira vez na sessão |
| `references/defaults.md` | Ao ler, criar ou atualizar defaults do usuário |
| `../dev-loop/references/quality-contract.md` | Step 4: **Planejamento e contrato da SPEC**; com alvo acima de 400 linhas, **Decomposição antes e durante a implementação**; se a entrega refatora código existente, **Refatoração de legado**. No Solo, inteiro antes do Step 7 |
| `../dev-loop/references/autoria-de-codigo.md` | Step 4, para escolher os checks: **Regras base** e **Perfis por área**, com as especialidades selecionadas. No Solo, inteiro antes do primeiro diff do Step 7 |
| `../dev-loop/references/escada-ponytail.md` | Step 4: **P1–P7**, **P8–P9**, **P10–P14** e **P15–P18** (fonte única, compartilhada com a `dev-loop`). No Solo, inteiro, com o resumo do portão TDD |
| `../descobrir/references/capa-template.md` | Quando a entrega pertence a um desafio |
| `../descobrir/references/contrato-de-conversa.md` | SEMPRE que precisar de informação do dono — 1 pergunta por vez, "não sei" vira pendência, mostrar o que mudou |

As regras ponytail (P1–P18) e o portão TDD têm fonte única em `../dev-loop/references/escada-ponytail.md` (leia ali as seções da tabela acima, não a `dev-loop/SKILL.md` inteira). O Plano de custo/rigor e o roteamento de modelos continuam definidos na skill **`dev-loop`** (`../dev-loop/SKILL.md`), carregada só no modo Loop.
