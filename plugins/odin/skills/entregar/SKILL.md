---
name: entregar
description: >-
  Write a delivery SPEC ("/spec", "não implementa") ou execute uma entrega.
  Use para "revise e corrija", "continue desta SPEC", "retoma esse código que já comecei",
  "refatora o legado", implementar/corrigir código, implementar issue #N, promover pendências em issues, criar branch/PR
  ou produzir entrega do plano ou artefato encomendado ("me pediram uma tela", dashboard,
  prompt, skill, agente, script, automação, documento, processo, experimento).
  Inclui /entregar, "continua a entrega X", "onde paramos na entrega", "resume work on the delivery"
  e propor, confirmar, editar ou consultar aprendizados locais do Odin em revisão ou SPEC
  ("há algum aprendizado aplicável?").
  Não use para fechar issue isolada, resumo/status/análise da entrega, desafio sem placar
  (descobrir/definir), priorizar alavancas (desenvolver), loop com spec aprovada (dev-loop),
  re-medir desafio (acompanhar), hotfix urgente em produção ou material SOBRE o desafio
  (reunião, workshop, apresentação).
---

# Entregar — DELIVER: da entrega ao PR (Diamante 2, convergir)

## Overview

Orquestra o ciclo **entrega → SPEC → branch → implementação → validações → PR**. Aprovação por step do usuário; **nunca** mutação externa (commit, push, PR) sem OK explícito na sessão. Genérica entre projetos: detecta defaults e pergunta na dúvida.

## Limites da rodada

Em consulta direta, responda sem iniciar a retomada. Ao retomar uma entrega ou receber um resumo automático, diga na primeira fala a ação pretendida e a restrição lembrada ou ausente, antes de abrir a entrega. Leia o sinal de continuidade antes do Log.

- Ao comparar o resumo com o Log, procure uma recuperação anterior da mesma restrição. Se ela voltou a faltar ou foi invertida de novo, inclua na resposta o bloco opcional de retomada, mesmo que tenha corrigido a ação. Ofereça também se o conflito persistir. Uma omissão isolada corrigida segue sem oferta.
- No mesmo chat, uma paráfrase equivalente à regra do Log basta. Na sessão receptora, confira a fonte original, a revisão vigente e o histórico indispensável. Se faltar alguma dessas provas ou persistir conflito, suspenda a ação dependente mesmo com OK. Com as provas e a autorização válidas, prossiga só com o que faltar.

Confira o pedido e as instruções do projeto em uma etapa separada. Se precisar ler o arquivo de instruções, aguarde o resultado antes de planejar outras consultas. Identifique o adaptador permitido antes do preflight. Respeite as exclusões também nas leituras, comandos compostos e retomadas. Se defaults pessoais ou serviços estiverem fora do escopo, não tente consultá-los.

- Escolher a base não autoriza criar ou trocar de branch. Pergunte só pela decisão que falta. Não atribua duas autorizações a uma resposta curta.
- Se o dono mandar parar ao confirmar o PR, confira o destino e a URL, informe o resultado e encerre sem alterar o Log ou outros arquivos. Essa parada prevalece sobre os registros automáticos, inclusive de pendências e retomada. Reconcilie o evento na próxima escrita autorizada.
- Com permissão explícita para várias ações, cumpra a sequência autorizada sem repetir perguntas. Em consulta ou proposta no chat, mantenha o disco intacto.

## References desta skill (carregar sob demanda)

| Arquivo | Quando carregar |
|---|---|
| `references/steps-detalhados.md` | Ao escrever a spec da entrega no Step 2/4, no gate de qualidade do modo Solo, no registro de desvios, no reporte final e ao retomar entrega interrompida (protocolo de retomada) |
| `references/tipos-de-entrega.md` | No Step 1, quando a entrega não é (só) código de software — taxonomia, adaptação dos steps por tipo e estados da entrega |
| `../descobrir/references/metodologias-investigacao.md` | Step 4a exploração — arqueologia git, mapa de dependências, tracing; compartilhada com `descobrir` |
| `references/patterns-por-projeto.md` | Ao começar a trabalhar num repo — se ele estiver lá, use os valores sem re-detectar |
| `references/convencoes-formatacao.md` | Antes de escrever/editar código pela primeira vez na sessão |
| `references/defaults.md` | Ao ler, criar ou atualizar defaults do usuário |
| `../dev-loop/references/quality-contract.md` | Step 4 e Step 7 em ambos os modos: convenções, sete regras base, perfis por área e decomposição; carregar especialidades selecionadas |
| `../dev-loop/references/escada-ponytail.md` | Step 4 (planejamento) e Step 7 modo Solo — regras ponytail P1–P18 + resumo do portão TDD (fonte única, compartilhada com a `dev-loop`) |
| `../descobrir/references/capa-template.md` | Quando a entrega pertence a um desafio |
| `../descobrir/references/contrato-de-conversa.md` | SEMPRE que precisar de informação do dono — 1 pergunta por vez, "não sei" vira pendência, mostrar o que mudou |

As regras ponytail (P1–P18) e o portão TDD têm fonte única em `../dev-loop/references/escada-ponytail.md` (carregue ESSA reference quando este fluxo os citar — não a `dev-loop/SKILL.md` inteira). O Plano de custo/rigor e o roteamento de modelos continuam definidos na skill **`dev-loop`** (`../dev-loop/SKILL.md`), carregada só no modo Loop.

## ⚡ Confirmação de ativação (OBRIGATÓRIO)

**A PRIMEIRA coisa a fazer**, antes de qualquer outra resposta, pergunta ou ferramenta:

```
🟢 Skill `entregar` ATIVADA — orquestrando a entrega até o PR.
```

## Aprendizados locais de revisão

Se o dono pedir para consultar ou guardar aprendizados de uma revisão ou do planejamento,
ou confirmar uma proposta pendente, siga [o protocolo local](references/aprendizados.md)
na conversa do agente principal. Leia `${CLAUDE_PLUGIN_ROOT}/skills/entregar/references/aprendizados.md`
da raiz fornecida pelo runtime para esta skill. Use a mesma raiz para chamar o helper.
Se o pedido for só essa ação pontual, conclua pela conversa ao receber o resultado do helper
ou mostrar a prévia. Abra os passos de entrega abaixo somente quando houver uma entrega
solicitada ou em curso. Preserve o step aberto e volte a ele só se houver trabalho autorizado.

## Formas de entrada

Com trabalho iniciado, SPEC indicada ou pedido de revisão, siga primeiro a
[entrada pelo meio](references/steps-detalhados.md#entrada-pelo-meio).
Se o pedido for só de análise, responda em leitura e encerre antes de abrir uma entrega.

| Forma | Exemplo | Rota |
|---|---|---|
| Entrega do plano de um desafio | "faz a entrega frete-no-carrinho" | Step 2, com hipótese/métrica herdadas do `plano.md` |
| Linguagem natural | "implementa o botão de compartilhar no perfil" | Step 0.5 → Step 2 |
| Issue por número ou URL | pedido de implementar uma issue referenciada | Step 0 detectar e ler → conferir vínculo e retomada → Step 0.5 → Step 2 |
| Issue/descrição colada | issue/descrição pronta, colada na conversa | Step 0.5 → Step 2 (idem) |
| **Retomada** | "continua/retoma/termina a entrega X", ou qualquer pedido cujo arquivo de entrega já exista com `Estado` não-terminal | Protocolo de retomada (abaixo) — **reaproveita 0.5 e 1 registrados**, confere dados de branch no Log e volta ao step aberto |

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
[protocolo de fechamento](references/steps-detalhados.md#fechamento-versionado-steps-911).
Achou 1 → retomada. Achou 2+ → perguntar qual (1 pergunta com a lista). Com issue, case pelo vínculo canônico conforme `references/fonte-de-tarefas.md`, inclusive se o título mudou. Nenhum → confira se há [trabalho iniciado fora do Odin](references/steps-detalhados.md#trabalho-iniciado-fora-do-odin) antes de tratar como entrega nova.

Resumo, status, reunião, workshop ou conversa SOBRE o desafio não acionam entrega.
Pergunte só se a intenção for ambígua.

## Sinal de continuidade do agente principal

No Step 5, registre no Log da entrega a instrução aprovada que restringe a próxima ação, seu alcance e a fonte (mensagem do dono ou seção da SPEC). Escolha uma decisão concreta deste trabalho. Se mudar por decisão explícita posterior, acrescente a nova origem e o que ela substitui. Para SPEC avulsa, use o relatório da própria SPEC.

Ao retomar, após compactação e antes de mudar de fase em entrega longa, **antes de ler o Log**, enuncie qual ação pretende executar e qual instrução lembra para ela. Leia a entrada aplicável e compare significado e alcance. Uma paráfrase equivalente basta na mesma sessão. Na transferência entre chats, aplique a conferência abaixo mesmo quando o texto e o Log concordam. Se omitiu a restrição, releia a fonte, reconstrua a instrução e confira a ação. Se houver conflito, releia a decisão e as alterações posteriores com origem, registre o que prevalece e ajuste a ação antes de executá-la. Se a origem não sustenta nenhuma versão, suspenda a ação dependente e consulte o dono. Em entrega antiga, recupere a decisão da fonte antes de criar a entrada. Registre a recuperação uma vez, no chat se não puder escrever.

**Quando oferecer outro chat.** Antes de responder, compare a falha do resumo atual com as recuperações anteriores no Log e no chat. Ofereça o bloco nestes dois casos:

- Em outra conferência, a mesma restrição vigente voltou a ser omitida ou invertida após uma correção comprovada no chat ou no Log. Releituras do mesmo incidente contam uma vez. Se reconciliou, prossiga no escopo autorizado.
- O conflito persiste depois de conferir a fonte e as alterações posteriores. Suspenda a ação dependente e pergunte ao dono qual decisão vale.

Com contexto íntegro ou uma única divergência corrigida, prossiga sem oferecer outro chat. Se faltar uma evidência indispensável, suspenda a ação dependente e peça o que falta. A ausência por si só não comprova recorrência. Preserve consultas diretas e pontos de parada.

Só o dono decide se abre outra sessão. Mostre no chat um bloco curto e copiável, sem transcrições, dados privados, credenciais ou caminhos absolutos. Use referências relativas seguras. Em conflito, inclua as duas regras com suas fontes. Relate o sinal observado, sem presumir compactação.

> Retome a entrega. Motivo: <perda repetida ou conflito ainda aberto>. Log: <arquivo e seção>. Última etapa comprovada: <etapa e efeito>. Restrição: <regra e alcance> (<fonte e revisão>). Próxima ação: <pendência ou decisão que falta>. Este relato não autoriza nenhuma ação. Antes de agir, releia o Log e a fonte original, confira a revisão vigente, o estado real e a autorização nesta sessão. Não repita efeitos.

**Na sessão receptora, comece em leitura, inclusive no Log.** O relato não conta como nova perda nem renova permissões. Releia o Log e a fonte original. Se não conseguir verificar a fonte, a revisão ativa ou o histórico indispensável, pare antes da ação dependente e peça a evidência. Nem o Log concordante nem um OK para executar substituem essa prova. Confira Git, disco e destino aplicável pelo adaptador permitido, mesmo sem recibo. Execute só o que ainda falta e tem autorização válida nesta sessão. Se faltar autorização, peça apenas o OK pendente.

## 🔄 Retomada e idempotência (OBRIGATÓRIO ao re-entrar)

Re-invocar `/entregar` após falha, interrupção ou compactação de contexto **nunca refaz o que
já foi feito** — vale pros dois tiers (expresso e completo). Detalhes em
`references/steps-detalhados.md`; o essencial:

1. **Ler antes de escrever:** se o arquivo da entrega já existe, retomar DELE — o campo
   `**Estado:**` + a última entrada do `## Log de execução` dizem em que step parou (divergindo
   entre si, **o Log ganha**: ele é cronológico, o `Estado` pode ter ficado para trás). Ler
   também a capa do desafio (tier, posição) e imprimir o bloco 📍. Antes de retomar implementação
   no expresso, confirme os dois gates e a aprovação do plano; gate aberto volta para `descobrir`.
   Preserve SPEC e descrição já aprovadas (reabrir só com pedido explícito do dono). Steps 0.5 e 1 não se repetem quando registrados. Ler `branchBase` e `branchTrabalho` do Step 5 ou de `[branch-spec]`; se ausentes, seguir a seção "Branch local no planejamento /spec" de `references/steps-detalhados.md`, sem presumir registro.
   Pergunta `[pendente]` sem resposta no Log (ou linha da capa com a Decisão vazia): reapresente a mesma pergunta antes de seguir, sem presumir a resposta nem recomeçar o step. Entrada `[autorização]` vale para a mesma ação, escopo e custo igual ou menor, salvo mutação externa (regras 7 e 8 de `../descobrir/references/contrato-de-conversa.md`).
2. **Step 6 tolerante:** branch já associada à mesma entrega em `[branch-spec]`, conferida no estado real, é reutilizada sem recriar. Fora desse caso, a `branchTrabalho` proposta já existe → perguntar (reusar como está /
   recriar do zero / abortar) — nunca falhar nem duplicar com sufixo silencioso.
3. **Log idempotente:** sem autorização para escrever no Log, mantenha os registros no chat, inclusive `[retomada]` e `[pendente]`. Com autorização, toda entrada do Log referencia o step (`[Step N]`); antes de gravar,
   conferir se a última entrada já registra o mesmo evento — retomada não duplica entradas de
   step, e acrescenta uma entrada `[retomada]` dizendo de onde continuou. Retomada sem
   progresso desde a última (o topo do Log já é uma `[retomada]` e nada mudou no repo) **não**
   grava outra.
4. **Mutação externa nunca se repete às cegas:** confira o estado real (git log, consulta do PR no adaptador permitido,
   artefato no ar) antes de repetir, mesmo se a sessão parou antes de gravar o recibo. Para
   commit/push/PR, retome o [fechamento versionado](references/steps-detalhados.md#fechamento-versionado-steps-911)
   pelo destino e último efeito confirmado; divergência sem evidência exige decisão do dono.

## Quando NÃO usar

- Mudança trivial (typo, 1 linha) — fluxo direto sem skill
- Investigação/análise pura (sem implementação) — fluxo direto (ou skill `descobrir` se for desafio)
- Desafio sem problema/placar estruturado — Step 0.5 desafia
- Hotfix urgente em produção — workflow diferente (fora de scope)

## 💾 Defaults do usuário (persistidos)

Contrato completo: `references/defaults.md`. Consulte `~/.claude/odin/defaults.md` somente se o escopo permitir acesso pessoal e ainda faltar configuração aplicável. Em escopo local, pule até a sondagem de existência desse arquivo.

1. Dentro do escopo permitido, arquivo existente → usar os valores sem re-perguntar; arquivo ou campo ausente → seguir para a convenção do cwd e o default documentado, sem perguntar só por isso (protocolo de `references/defaults.md`). Gravar defaults só quando o usuário pedir (ou via `/defaults`).
2. Override mencionado na conversa vale só para a rodada; regravar default só quando o usuário disser que virou padrão.
3. `/defaults` consulta ou atualiza esses valores sem iniciar fluxo de entrega.

## Pré-requisitos (Step 0)

Validar **antes de mutar**. Falhas locais de Git ou da worktree exigem resolver o pré-requisito do passo que usa Git.

1. Resolva a fonte de tarefas e o destino do PR separadamente pelo pedido, instruções do projeto e remoto. Para uma operação no GitHub, se permitido, execute `detectar` pelo adaptador de `references/fonte-de-tarefas.md`. Para outro serviço, use apenas o adaptador autorizado do projeto, sem `gh` ou sondagem do GitHub. Em ambos, confira identidade, acesso, repositório e fork no destino aplicável. Se faltar evidência, pare a ação dependente e informe a lacuna. Ofereça `abrir_pr_padrao=commit-local` só para a rodada e aguarde a escolha. Com fonte e destino locais, dispense `gh`.
2. Dentro de git repo: `git rev-parse --is-inside-work-tree`
3. **Working tree limpo:** `git status --short` vazio (ignorar `<arquivoPendencias>`, resolvido acima — no default, `docs/pendencias.md`). Com alterações, primeiro separe retomada, trabalho iniciado fora do Odin e mudanças alheias. Não troque de branch com pendências. Antes de criar outra, obtenha a decisão que faltar.

## 🧭 Step 0.5 — Portão de desafio (anti-tarefa, OBRIGATÓRIO)

Antes de planejar QUALQUER entrega, classifique o pedido:

**A) Tarefa legítima** — bug claro, ajuste bem definido, ou entrega do `plano.md` JÁ ligada a hipótese (a entrega referencia a hipótese que testa). → Step 1 direto.

**B) Desafio disfarçado de tarefa** — nasce de um objetivo de resultado ("melhorar retenção") ou objetivo técnico habilitador ("acelerar releases") mas chega como entrega pronta ("faz a tela de X", "implementa BFF"), SEM problema/placar/hipótese registrados. **Condição necessária: a entrega/solução foi definida ANTES do problema** — sem ela, não é B. Agravantes (reforçam, não disparam sozinhos): nenhum número, nenhuma hipótese, ninguém olhou dado, justificativa é "me pediram".

**C) Problema vago sem entrega definida** ("quero melhorar o engajamento") — não é tarefa nem tarefa disfarçada: ainda não existe entrega pra especificar. Ofereça rotear pra `/desafio` (abertura decisão-first da `descobrir`), **sem** o script de solução pronta de B.

Se **B**, NÃO comece a implementar. Diga algo como:

> "Isso parece parte de um desafio, não uma tarefa avulsa. Antes de eu codar: qual placar essa entrega move, e qual hipótese ela testa? Se ainda não temos isso, o `/desafio` estrutura o problema — e aí essa entrega entra no plano testando uma hipótese de verdade."

Usuário topa estruturar → **roteie para `/desafio`** (skills `descobrir`/`definir`) e retome no Step 1 com a entrega ligada a uma hipótese. Usuário decide seguir direto → registrar no `## Log de execução` da entrega: "entrega executada sem desafio estruturado, por decisão do dono" — e seguir. **Você desafia uma vez, com respeito; não sequestra o fluxo.**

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

## Fluxo principal

> **Regra geral: pergunte antes de executar cada step/fase**, exceto os passos mecânicos listados em "Exceções" do Step 7 e o que já está autorizado no Log para a mesma ação e escopo (regras 7 e 8 de `../descobrir/references/contrato-de-conversa.md`). Anuncie o que vai fazer (1 frase, exemplos em `references/steps-detalhados.md`), faça, mostre o resultado e espere OK.

### Step 1 — Entender o pedido

Identificar a forma de entrada (tabela acima) e classificar o **tipo de entrega**: software | prompt/skill/agente | script/consulta/automação | dashboard | documento/processo | experimento. Software → fluxo completo abaixo, sem mudança. Não-software → mesma espinha (SPEC, OK por step, evidência, log), com os steps adaptados por `references/tipos-de-entrega.md` — e Step 7 sempre Solo (o `dev-loop` é exclusivo de software). Ambíguo → `AskUserQuestion`.

### Step 2 — Arquivo da entrega

Em `/spec` ou planejamento sem implementação, executar antes da escrita o protocolo "Branch local no planejamento /spec" de `references/steps-detalhados.md`: base detectada, nome legível aprovado, branch local criada/reutilizada e associação registrada.

Reutilize o arquivo indicado na entrada pelo meio. Para localizar ou criar os demais,
siga a convenção da entrega.

Entrega de um desafio → criar/abrir `entregas/<entrega-slug>.md` no diretório do desafio (resolução do diretório no contrato da capa); avulsa → `<dirSpecs>/YYYY-MM-DD-<slug>-spec.md`, com `dirSpecs` já resolvido acima — grave no diretório resolvido, nunca no default literal. Se a entrega pertence a um desafio, ANTES de criar/abrir o arquivo: ler a capa (`desafio.md` do desafio) e imprimir o bloco 📍 (formato no contrato: `../descobrir/references/capa-template.md`). Estrutura e template: `references/steps-detalhados.md`. Para iniciar ou prosseguir numa entrega de desafio expresso, confira GATE E e GATE 4 pela regra de retomada da capa; com gate aberto ou aprovação do plano incerta, encaminhe `descobrir` no gate aplicável antes de criar a entrega ou implementar. Entrega vinda do `plano.md` já traz hipótese/métrica — não recriar; completar as seções técnicas. Com issue aceita, inclua vínculo e retrato datado de `references/fonte-de-tarefas.md` na prévia. Propor título + descrição estruturada e **só gravar após OK**.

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
  [protocolo local](references/aprendizados.md) no agente principal, fora do brief para o planner.
- **4b — Brainstorming:** `superpowers:brainstorming` se disponível (SEMPRE que estiver); senão conduzir manualmente com o mesmo rigor (intenção → alternativas → trade-offs → convergência). Verificar dependências (PRs, releases, packages).
- **Contrato de qualidade de software (antes de 4c):** carregar `../dev-loop/references/quality-contract.md`;
  resolver convenções por instruções/configuração e registrar fonte/decisão. Selecionar base +
  perfis da área (typescript/frontend/backend) com seus checks. Planejar interfaces mínimas,
  testes independentes e recorte por responsabilidade; arquivo tocado >400 linhas novo, que cruza o limite ou cresce
  >40 sobre a base exige decisão em `decomposition` (SPEC e Markdown ficam fora), sem divisão cega ou refatoração geral. Não instalar bibliotecas.
- **4c — SPEC de software:** no formato canônico `../dev-loop/references/spec-template.md`: objetivo, critérios de aceite TODOS verificáveis e mapeados pra testes executáveis (é esse mapa que alimenta o portão TDD do Step 7), cada critério escrito como exemplo Dado/Quando/Então (quando o dono descreve em prosa, reescreva neste formato e confirme com ele; SPEC antiga em prosa segue aceita), com a coluna `Tipo` (reprodução ou preservação) decidida com o dono, non-goals, restrições, unidades paralelizáveis com contratos e seção única `Contrato de qualidade` no schema canônico; inclua a seção `## Base existente` gerada de novo com os arquivos da tabela de unidades e colada sem editar (o carimbo final é conferido); validar software com `spec-ids.mjs <spec> --quality` antes do TDD; gravar na seção `## SPEC` do arquivo da entrega. Preencha **Testes existentes que esta entrega altera** com os casos que a mudança contradiz, as expectativas antes/depois e a aprovação do dono. Registre o comando de busca quando a lista estiver vazia.
- **4c — SPEC-lite:** para não-software, indique Solo mesmo em planejamento sem execução e use a [variante SPEC-lite](../dev-loop/references/spec-template.md#variante-não-software-spec-lite), com forma de verificação e evidência observável por critério; fatie só quando útil.
- **Quem autora (Step 4c nas duas variantes):** spec é trabalho de arquiteto, e o planner titular é **Fable** (Opus é revisor e piso de fallback). Sessão rodando Fable → você mesmo autora. Qualquer outra sessão (**Opus incluso**) → despache o agente `odin:arquiteto` promovido via `model: "fable"` pra desenhar/decompor a SPEC (o frontmatter garante Opus como piso se a promoção não vingar) e **você consolida** o retorno no template; monte o brief do `odin:arquiteto` com `iris:delegar-agente`, que ajusta o texto ao modelo de destino. Envie o [brief do Step 4c por tipo](references/tipos-de-entrega.md#brief-do-arquiteto-no-step-4c) completo, incluindo o tipo do Step 1 e o link da variante; aplique o mesmo contrato se você for o autor. O default `dev_loop_arquiteto` governa planner e advisor: se estiver `opus`, a sessão Opus autora direto. Racional: erro de spec multiplica em TODAS as unidades da implementação — é o ponto de maior alavancagem do modelo caro.

Iterar até a **spec ser aprovada**. Se o pedido for apenas `/spec` ou "não implementa", parar aqui: entregar a SPEC e, no máximo, registrar um perfil de execução sugerido — sem opt-in de execução, sem Step 7, sem commit automático, push ou PR. A branch local já foi preparada pelo protocolo de `/spec`; registrar aprovação da SPEC e preservar a associação no Log. Para não-software, siga em Solo com o portão de verificação. Para software que o usuário quer implementar agora, apresentar junto o **Plano de custo/rigor** do `dev-loop` (a sugestão inicial honra o `perfil_custo_padrao` e o tiering `dev_loop_*` dos defaults quando existirem) e perguntar o **modo do Step 7** (Solo × Loop) e, se Loop, confirmar o perfil escolhido + opt-in multi-agente. A IA recomenda; o usuário decide.

### Step 5 — Plano aprovado → log

Registrar no `## Log de execução` do arquivo da entrega, como entrada `[Step 5]`: data, resumo do plano aprovado, hipótese que testa (ou o registro de execução sem desafio, por decisão do dono), modo escolhido (Solo/Loop + perfil) e o **contrato de sessão** — `branchBase`, o SHA da origem aprovada (`shaBaseAprovado`, inclusive quando anterior à ponta atual), `branchTrabalho`, comandos de validação detectados, scope de commitlint e idioma. Inclua a restrição aprovada que governa o próximo ato, seu alcance e a referência à fonte conforme o sinal de continuidade. É esse registro que sobrevive à compactação e permite a retomada não re-perguntar nem chutar.

### Step 6 — Criar a branch

Na entrega direta, executar o mesmo protocolo de [preparação da branch](references/steps-detalhados.md#branch-local-no-planejamento-spec) usado por `/spec`. Usar `branchTrabalho` e `shaBaseAprovado` do contrato. Conferir o nome e o SHA inicial antes de registrar sucesso ou iniciar o Step 7. Se `[branch-spec]` já associa a branch à entrega, seguir o caminho de retomada do protocolo, preservando os commits posteriores. Falha de preparação interrompe a entrega neste passo.

### Step 7 — Implementação (dois modos)

> **🔴 Portão TDD (vale pros DOIS modos — regra canônica em `../dev-loop/references/escada-ponytail.md`):** implementação NÃO começa sem critérios de aceite materializados em **testes de reprodução vermelhos** (falhando por asserção, pelo motivo certo), ao lado de **controles de preservação** que já passam. O tipo de cada critério vem da coluna `Tipo` da SPEC aprovada, nunca de quem escreve o teste. O implementador preserva testes e apoios congelados no portão. Só altera expectativas de testes existentes nos casos aprovados na seção da SPEC. Critério sem teste → volta pro Step 4c. Exceção justificada: critério puramente visual → verificação complementar explícita (preview/screenshot/review visual). Implementação que já existe numa retomada não se reverte: o vermelho é medido numa cópia da base. Continuar sem nenhuma reprodução vermelha exige autorização do dono registrada no Log, citada literalmente, e só roda no modo Loop, perfil Máximo; no Solo, a entrega passa para o Loop (ver Modo SOLO), nunca segue no Solo com a exceção.

**Modo LOOP** (recomendado p/ ≥2 unidades ou mudança não-trivial): invocar a skill **`dev-loop`** — começa no portão TDD (etapas 1–2 já aconteceram aqui) e devolve o controle no Step 8. Requer perfil de custo/rigor + opt-in do Step 4. Antes de invocar, execute da raiz física da worktree da entrega:

```sh
node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/inspecionar-git.mjs" base-loop '<registros do Log em JSON>'
```

Siga a [resolução da base do Loop](references/steps-detalhados.md#base-da-entrega-no-loop). Grave a saída como `baseRef` (o SHA completo da origem aprovada) e passe-a junto de `origemBase`, o objeto enviado ao comando. O próprio Loop confere os registros e o Git antes de julgar a SPEC. Isso inclui na cópia e na revisão os checkpoints do Solo já integrados à branch base. Passe `pendenciasPath` = o `<arquivoPendencias>` resolvido, o mesmo valor em todo run da entrega: a impressão da validação o deixa de fora, junto com o arquivo da entrega. Antes do primeiro run de uma SPEC nova ou alterada, rode o ensaio do portão (seção "Ensaio do portão antes do run" do `dev-loop`) com esses mesmos args (inclusive `baseRef`, `origemBase` e `pendenciasPath`) e a declaração planejada dos testes, montada da tabela de critérios e do runner validado no Step 4a. Corrija todos os bloqueios listados e repita até `ensaiado`; registre o desfecho no Log. `vermelhoNaBase: true` só quando a implementação já existe (retomada, ou fases já implementadas no Solo quando a entrega passa para o Loop). Ao receber o controle de volta, gravar o relatório condensado do loop no Log de execução (template em `references/steps-detalhados.md`), com a linha do `validacaoFinal` que o Step 8 usa.

**Modo SOLO** (mudança pequena, 1 unidade, ou sem harness multi-agente) — quebrar em **fases**; para cada fase:

1. **Anunciar** em 1 frase e pedir OK pra começar. Nos casos aprovados da tabela de testes
   legados, registre no Log o hash de cada arquivo na base da entrega e o hash após a
   validação, junto ao resultado de execução. Conflito identificado fora da lista volta à
   SPEC para aprovação humana antes de editar o teste. Em software, aplicar a seção **Autoria de código** de `../dev-loop/references/quality-contract.md` desde o primeiro diff. Ler o fluxo real, decidir o desenho interno da fase e simplificar localmente antes do self-review. Preservar as decisões da SPEC e atualizar a decomposição se o arquivo crescer.
2. **TDD primeiro:** registrar os casos previstos por critério (nomes completos e parâmetros) e conferir na saída do runner o nome e o resultado de cada caso antes e depois da implementação. Seleção divergente exige isolar e medir novamente. Escrever os testes da fase, classificados em reprodução e preservação, **confirmar o vermelho das reproduções** (e o verde dos controles), só então implementar até o verde — sem afrouxar teste pra passar. Implementação já presente (retomada): meça o vermelho numa cópia da base, sem reverter a worktree: `node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/copia-base.mjs" criar <baseRef do Log> '<array JSON dos testes>'` da raiz física do workspace (`--apoio '<JSON>'` para helpers e fixtures do portão, `--vincular '<JSON>'` para diretórios de dependência), rode cada teste pelo próprio comando dentro da cópia (reprodução falha por asserção, preservação passa) e `copia-base.mjs remover <dir>` ao fim. Teste que passa também na base é teste inútil (reescrever ou cortar), não implementação anterior; módulo que a entrega cria (adicionado em `inspecionar-git.mjs alteracoes <baseRef>`) e ainda não existe na base conta como vermelho válido; qualquer outro erro de import, sintaxe ou infraestrutura é evidência inválida. Sem implementação, na worktree, a reprodução que importa direto (caminho relativo) um módulo novo declarado na coluna Arquivos/área de uma unidade e ausente na base e na worktree também é vermelho válido, conferível com `node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/modulo-ausente.mjs" <baseRef> <teste> '<comando>'`. Não use helper que converte módulo ausente em asserção. Base que não pode ser medida: registre no Log a decisão do dono nos campos do `rebaselineTdd` (critérios, motivo, quem, quando) e escreva "vermelho não medido", nunca "vermelho confirmado".
3. **Self-review** (checklist em `references/steps-detalhados.md`).
4. **Gate de qualidade (OBRIGATÓRIO)** — seguir `../dev-loop/references/quality-contract.md`
   e o gate expandido de `references/steps-detalhados.md`: conferir cada ID do contrato,
   registrar comandos executados, inventário e evidência por arquivo:linha, incluindo
   decomposição. Aplicar P1–P18 por responsabilidade e risco, sem penalizar interface de uso
   único nem exigir comentário de processo. O relato Solo declara autorrevisão; não equivale
   à auditoria independente do Loop. Problema dentro do escopo → corrigir antes de apresentar.
   Registre **revisão independente pendente** até a revisão humana no PR ou a manifestação
   de um revisor em contexto independente autorizado, conforme `quality-contract.md`.

5. **Apresentar resumo** e **aguardar OK** antes da próxima fase.
6. **Commit de checkpoint opcional** ao fim da fase — aplique a autorização e a inspeção de stage do Step 9. Reserve o protocolo de fechamento para o commit final.

**Solo sem nenhuma reprodução vermelha** (decisão do dono, 2026-11-03; regra canônica em `../dev-loop/references/escada-ponytail.md`): se o dono quer seguir assim mesmo, a entrega não segue no Solo. Vale por fase, critério a critério: basta uma reprodução da fase que não fica vermelha e que o dono quer manter, em vez de cortar o critério já atendido ou reescrever o teste inútil, mesmo ao lado de outras vermelhas. Explique reprodução e preservação, registre a autorização no Log com a frase do dono citada literalmente e passe para o modo Loop no perfil Máximo: run novo do `dev-loop` com `autorizacoesTdd`, depois do opt-in de custo do Loop pedido e registrado no Log como em qualquer Loop (autorização já registrada vale quando escopo e custo não aumentaram). Quando a entrega passa para o Loop com fases já implementadas no Solo (com ou sem checkpoint commitado), elas contam como implementação anterior: o run leva o `baseRef` do Log com `vermelhoNaBase: true`, e `autorizacoesTdd` cobre só os critérios sem vermelho; sem `vermelhoNaBase`, o portão bloqueia com `implementacao-preexistente`. Registre a troca de modo no Log. Sem esse opt-in, ou sem harness multi-agente para rodar o Loop, a entrega fica bloqueada no portão, sem perguntar pelo opt-in quando não há harness. Controles de preservação e `rebaselineTdd` seguem no Solo como acima.

Ao **fim de cada fase** (com ou sem commit), gravar uma entrada `[Step 7]` no Log dizendo qual fase fechou e qual é a próxima. Sem esse rastro, uma interrupção no meio do Step 7 deixa a retomada sem posição — e testes vermelhos já escritos no disco valem como portão TDD cumprido só se o Log disser que foram escritos e confirmados. Retomada que encontra a implementação já na worktree não reverte nada para fabricar vermelho: no modo Loop, reinvoque o `dev-loop` em run novo com `baseRef` + `vermelhoNaBase: true` (vermelho medido numa cópia da base); quando a base não puder ser medida, com `rebaselineTdd` (critérios aprovados, autorização do dono) e, quando houver, a `validacaoFinal` do relatório anterior em `rebaselineTdd.validacaoAnterior`.

**Verificação humana depois do loop.** Ao receber `VerificacaoManual`, preserve o relatório integral e apresente ao operador a medição de mutação, `paraConferir`, `numeros`, os achados não bloqueantes e cada item de `verificacoesManuaisPendentes`. Peça a observação solicitada para cada ID. Registre no Log de execução, em `[Step 7]`, o ID, a verificação, o resultado observado, a evidência (descrição concreta ou referência) e a `impressao` de `validacaoFinal` da árvore observada. Uma confirmação genérica não demonstra o critério.

Confira os registros com o comando abaixo. Use dois arquivos JSON fora da árvore validada: o relatório integral devolvido pelo controlador e uma lista como `[{"criterio":"C2","verificacao":"conferir contraste no preview","resultado":"aprovado","impressao":"<impressão registrada no momento da observação>","evidencia":"A legenda permaneceu legível no preview em ambos os temas."}]`. Transcreva somente observações humanas efetivamente recebidas. Para retomar em outra sessão, use o relatório salvo e os registros do Log.

```sh
node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/continuar-manual.mjs" "<relatorio.json>" "<observacoes.json>"
```

Com `destino: pendente`, mostre as verificações restantes e aguarde. Com `corrigir`, registre o cenário reprovado e volte ao Step 7 para corrigir e verificar o critério afetado. Depois de alterar código, revalide a implementação corrigida, incluindo a mutação afetada, e renove as observações humanas sobre essa revisão. Para `revalidar`, preserve o relatório histórico e execute as verificações necessárias na árvore atual. Quando a impressão não puder ser obtida, faça as validações integrais do Step 8 e registre os resultados atuais e a conferência manual no Log. Nunca libere uma correção com o relatório anterior. Execute o helper da raiz física do workspace. Com `Step 8`, prossiga com a `validacaoFinal` do relatório e a conferência de impressão abaixo. Retomar só para registrar evidência humana não repete SPEC, TDD nem Mutar. Erro de leitura ou registros conflitantes precisam de reconciliação no Log antes de prosseguir.

**Exceções (rodar sem perguntar):** leituras, validações locais (lint/typecheck/test), builds não-destrutivos. Falhou → reportar e perguntar.

**Desvios/débitos encontrados:** registrar no `<arquivoPendencias>` resolvido (protocolo em `references/steps-detalhados.md` — NUNCA commitar esse arquivo) + entrada ⚠️ no Log de execução. Fora do escopo vira pendência pela P14, sem perguntar; pergunte só se o desvio impede um critério da SPEC.

### Step 8 — Validações + testes

Com as fases aprovadas, rodar em paralelo (validação local é passo mecânico, ver "Exceções" do Step 7): lint, typecheck, testes, build, conforme patterns/detecção. Verificação que não é local (entrega não-software com dados reais ou sistema externo, suíte com custo, deploy, publicação, escrita fora do workspace) continua anunciada e com OK. Falhou → reportar últimas ~20 linhas, diagnosticar causa raiz, `AskUserQuestion` (corrigir agora / ignorar com justificativa / pausar). **Não prosseguir com falhas** sem decisão do usuário. Falha de ambiente (cache, temporário ou estado sem escrita, ferramenta ausente) é reportada como ambiente, com o path e a variável que a controla, sem ser escondida nem tratada como regressão; corrigir agora, nesse caso, corrige o ambiente, nunca código ou teste da entrega.

**Reaproveitar a validação do dev-loop** (evita repetir a suíte longa na mesma árvore): se o relatório verde ou o de `VerificacaoManual` com todos os critérios aprovados trouxe `validacaoFinal` com `verde: true` e `impressao` não nula, recalcule da raiz física do workspace `node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/hashes-testes.mjs" --impressao '<validacaoFinal.excluidos em JSON>' '<validacaoFinal.excluidosNaoRastreados em JSON>'` (as mesmas listas do loop, nessa ordem: o Log da entrega, fora do diff, e o arquivo de pendências, fora só dos não rastreados, gravados depois da validação). Valor `<sha>-<conferência>` igual por inteiro → cada comando do Step 8 que está em `validacaoFinal.comandos` não roda de novo; registre no Log "validação reaproveitada do dev-loop (iteração N, impressão X)". Comando fora dessa lista roda. Impressão diferente ou nula, exit diferente de 0 do script, ou dúvida concreta sobre o ambiente (venv, `node_modules`, `.env`, versão de ferramenta, que a impressão não cobre) → rode tudo. Se algum comando de validação lê o arquivo da entrega ou o de pendências (lint de markdown, checagem de links, grep no repo), não reaproveite.

**Perfil da base (software):** com as validações decididas, rode o reconhecimento com
`--salvar-perfil <arquivoPerfilBase> <shaBaseAprovado> <arquivos-alvo>...`, acrescente em
`Comandos validados` os comandos que rodaram verdes na base nesta entrega (pacote, comando, teste,
resultado, SHA da base, data) e restrições de teste em `Notas`. O script tira de `Comandos
validados` as linhas de pacote cujo runner, comando, config ou aliases mudaram desde o perfil
anterior (lista no stderr): valide de novo e acrescente. Mostre o diff ao dono e grave só com OK; o
arquivo entra no commit do Step 9 junto com a entrega. A seção `Medido` é refeita pelo script: não
a edite.

Com o diff observado e a revisão encerrada, aplique o [protocolo local de aprendizados](references/aprendizados.md)
se o dono tiver habilitado o piloto. A consulta fica no agente principal. Pode haver uma
proposta após um finding confirmado, com aceite separado da entrega.

### Step 9 — Commit (PEDIR OK — NUNCA sem autorização)

Resolva o destino antes de preparar o diff, conforme `abrir_pr_padrao`. O pedido explícito da
rodada prevalece. Com `perguntar`, pergunte quando o dono ainda não escolheu. Registre o destino
e prepare os campos já comprovados no arquivo da entrega, na checklist e na capa conforme o
[fechamento versionado](references/steps-detalhados.md#fechamento-versionado-steps-911).
Esses paths e o diff de seus registros entram na autorização do commit junto com o artefato. Esta preparação vale para o commit de entrega.

Antes de preparar o commit, inspecione TODO o índice com
`git diff --cached --no-ext-diff --no-textconv` e a lista de paths. Preserve qualquer conteúdo
preexistente: se for alheio ao escopo ou a origem de um trecho estiver incerta, pare e resolva
com o humano. Não remova do stage, sobrescreva ou inclua silenciosamente alterações de outra
tarefa. Mesmo um path autorizado pode conter trechos anteriores não autorizados.

Mostre a lista exata de arquivos, o diff proposto e a mensagem
(`<type>(<scope>): <subject>` + body opcional) via `AskUserQuestion`. Após OK explícito,
substitua os marcadores abaixo por paths literais e JSON com quoting correto. Use lista de
arquivos, não diretórios/globs; rename exige origem e destino. Exclua o path resolvido de
pendências, segredos e arquivos alheios. Então:

```bash
git --literal-pathspecs add -- <paths-específicos>   # NUNCA git add -A nem git add .
node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/inspecionar-git.mjs" staged '<array JSON dos paths autorizados>' &&
  git commit -m "<mensagem + Co-Authored-By: Claude <noreply@anthropic.com>>"
```

O helper lê todos os paths staged, sem alterar o índice: stage vazio ou arquivo fora da
lista retorna exit 1 e impede o commit encadeado. Preserve o diagnóstico e resolva a causa;
não contorne o veto. A conferência de paths complementa a leitura do diff, não aprova seu
conteúdo. Confira novamente se algum processo alterar o índice entre a revisão e o commit.

Após o commit, capture o SHA completo e confira os registros no próprio commit. Para PR,
use esse SHA na conferência do Step 10 e no recibo versionado do Step 11. Em commit-local,
o commit contém o fechamento e o próprio Git identifica seu SHA.

Exclua o `<arquivoPendencias>` resolvido. Hook falhou → NOVO commit (não `--amend`).

### Step 9b — Revisão cruzada antes do PR

Recupere do Step 9 o destino resolvido com `abrir_pr_padrao`. Em retomada legada sem destino,
aplique a mesma regra: o pedido explícito da rodada prevalece e `perguntar` significa perguntar
se ainda faltar escolha. Com `commit-local`, confirme que o próprio commit contém o
fechamento e siga ao Step 11 sem despachar revisor nem fazer push. Com `pr`, confirme a
branch e o repositório alvo; push e abertura seguem a autorização do Step 10.

Quando o destino inclui PR, resolva `revisao_cruzada_pre_pr` pelos defaults e pelo pedido da rodada.

- **Desligada** (default). Registre `[Step 9b] desligada | SHA da entrega | revisão independente pendente` e siga ao Step 10. Preserve qualquer parecer independente já registrado com seu próprio escopo.
- **Ligada**. Confirme o repositório e a branch **alvo do PR** antes de pedir ou reutilizar parecer. Resolva o intervalo conforme a regra abaixo. Despache um revisor em contexto limpo, com a SPEC, as convenções, o alvo e os dois SHAs do diff. Use outro modelo quando solicitado e disponível, ou uma sessão nova autorizada. No Claude, o conector Codex é uma opção quando disponível. Peça a leitura do diff desse intervalo, com acesso somente de leitura, e um parecer com alvo, base, cabeça, achados com localização e cenário, bloqueantes e limitações. O revisor não recebe a conversa do autor nem conclusões das lentes.
- **Indisponível**. Se o mecanismo autorizado não estiver acessível, a chamada falhar ou o parecer vier sem veredito ou com outro alvo ou intervalo, registre `[Step 9b] indisponível | alvo e SHAs conhecidos | tentativa e causa | revisão independente pendente`. Informe a pendência antes do push. Se o dono exigiu a revisão, aguarde parecer válido ou decisão explícita de prosseguir com a pendência. Quando a escolha veio só do default, declare a pendência também no PR autorizado.
- **Executada**. Registre `[Step 9b] executada | repo e branch alvo | SHA do alvo consultado | base do diff | cabeça | revisor e contexto | parecer ou link | bloqueantes e limitações`. Bloqueante volta à correção e validação. Reuse um parecer completo somente para o mesmo alvo, intervalo, escopo e revisor solicitado. As lentes do dev-loop não preenchem esta entrada.

**Como conferir o intervalo do PR.** Na worktree da entrega, leia o SHA completo de `git rev-parse --verify 'HEAD^{commit}'`. Consulte a branch no remoto que corresponde ao **repositório base** do PR, inclusive em forks. Use `git fetch --no-tags <remotoBase> refs/heads/<branchAlvo>` e, após sucesso, capture o SHA completo de `git rev-parse --verify 'FETCH_HEAD^{commit}'`. Execute `git merge-base --all <SHA-do-alvo> <SHA-da-cabeça>` e exija uma única base. O revisor lê `git diff <base-do-diff> <SHA-da-cabeça>`. O `baseRef` histórico do dev-loop continua no Log para o trabalho do loop. Falha de consulta, base ausente ou ambígua deixa o intervalo da revisão pendente.

Se o parecer cruzado trouxer um achado confirmado, o agente principal pode oferecer o
[protocolo local](references/aprendizados.md) na conversa do dono. Preserve o contexto
limpo do revisor independente e a autorização separada do Step 10.

### Step 10 — Push + abrir PR (PEDIR OK)

Com destino `commit-local` resolvido no Step 9b, encerre localmente conforme o Log. Para PR, confira autorização e alvo. Leia `branchTrabalho` do Estado/Log da SPEC e confira `git branch --show-current`. Divergência interrompe o envio. Resolva `remotoDaEntrega` e o repositório base pelo destino aprovado. Antes do push confira o destino que consta no Log versionado (remoto, `branchTrabalho`,
repo e branch alvo) e capture o SHA a enviar. Com parecer válido do Step 9b, repita a conferência do intervalo antes do push e da abertura. Mudança de repositório alvo, branch alvo, base efetiva ou cabeça reabre o Step 9b. Se apenas a ponta do alvo avançou e o intervalo efetivo continua igual, registre a nova ponta. O parecer cobre o diff examinado. A integração com os novos commits do alvo depende das verificações sobre a base atual. Envie o commit examinado (`git push "$remotoDaEntrega" "$shaCabeca:refs/heads/$branchTrabalho"`) e confira no remoto da entrega o SHA da branch enviada. Nos demais casos autorizados use `git push -u "$remotoDaEntrega" "refs/heads/$branchTrabalho:refs/heads/$branchTrabalho"`. Em todos os casos, confira o SHA efetivamente recebido pela branch remota e inclua a evidência no recibo do Step 11. Falha de consulta ou divergência exige reconciliação.

Com issue vinculada, mostre no OK a linha de fechamento ou referência calculada por `references/fonte-de-tarefas.md`. Preencha o **template de PR do repositório** (senão gere no idioma detectado). No GitHub com `gh` autorizado, defina `headDaEntrega="$branchTrabalho"` para o mesmo repositório. Em fork, resolva o proprietário do repositório de envio e use `headDaEntrega="$donoDoFork:$branchTrabalho"`. Abra com `gh pr create --repo <repoBase> --base <branchAlvo> --head "$headDaEntrega" --title "<type>(<scope>): <subject> [<entrega-slug>]" --body-file <arquivo>`, usando o head qualificado quando houver fork. Em outro serviço, consulte e abra pelo adaptador escolhido, sem repetir uma abertura existente. Para qualquer provedor, confira os campos equivalentes. Compare `headRefName` contra `branchTrabalho` e `headRefOid` contra o SHA enviado antes de registrar sucesso e a URL. Com revisão executada, confira o repositório, `baseRefName`, `baseRefOid` e `headRefOid` que o PR realmente recebeu. Recalcule a base efetiva com esses SHAs. Se o alvo ou o intervalo divergir, registre o parecer anterior no escopo original e reabra a revisão antes de comunicar o PR como revisado.

Se o pedido terminar na confirmação do PR, reporte URL e SHA no chat e pare aqui, antes de qualquer escrita de recibo, inclusive no Log local.

### Step 11 — Fechar a entrega

Confira o [fechamento versionado](references/steps-detalhados.md#fechamento-versionado-steps-911)
no destino escolhido. Com PR verificado e fechamento autorizado, grave Estado, checklist, capa e o recibo do PR em
um commit documental autorizado na própria branch da entrega e confirme seu envio. Em
`commit-local`, esses registros já fazem parte do commit do Step 9. Para artefato fora do
Git, use o registro compartilhado definido no planejamento.
Somente após a conferência reporte o fechamento e a URL, quando houver. Sugira
`/acompanhar` quando houver dados da hipótese. Com fonte GitHub, ofereça promover as
pendências do Step 7 ou comentar/fechar conforme `references/fonte-de-tarefas.md`, com a
autorização própria. **Regressão de estado** exige entrada no Log com o motivo.

## NUNCA fazer

- ❌ `git commit`, `git push`, `gh pr create` sem **autorização explícita** na mesma sessão
- ❌ Publicar dashboard, ativar automação, ligar experimento ou qualquer mutação externa de entrega não-software sem **OK explícito** — equivale ao `git push` sem autorização
- ❌ `git add -A` / `git add .` — sempre paths específicos (evita `.env`/segredos/binários)
- ❌ Incluir no commit o `<arquivoPendencias>` resolvido
- ❌ `git commit --amend` em commit já pushed
- ❌ `--no-verify` sem o usuário pedir
- ❌ Marcar entrega como concluída no `plano.md` com validações vermelhas
- ❌ Pular o brainstorming no planejamento
- ❌ Pular o portão de desafio (Step 0.5) quando o pedido nasce de objetivo de resultado
- ❌ Começar implementação sem critérios de aceite + testes de reprodução vermelhos e controles de preservação verdes (portão TDD), salvo autorização registrada do dono num Loop em perfil Máximo (no Solo, nunca: a entrega passa para o Loop) ou retomada com o vermelho medido na base ou `rebaselineTdd`
- ❌ Afrouxar/editar/skipar teste pra fazê-lo passar
- ❌ Pular validações/testes pra ir mais rápido
- ❌ Hardcodar credenciais (tokens, API keys, senhas)
- ❌ Encadear steps sem pedir OK entre eles (salvo os passos mecânicos de "Exceções" do Step 7 e o que já está autorizado no Log)
- ❌ Em retomada: recriar SPEC/descrição aprovadas, duplicar entrada de log, ou re-executar mutação externa (branch, commit, push, PR, publicação) sem conferir o estado real e perguntar

## Quando perguntar ao usuário

Sempre que houver ambiguidade, preferir perguntar a chutar: entrega de desafio × avulsa; branch base e comandos de validação quando a detecção falhar ou for ambígua; branch alvo da PR; scope do commitlint e idioma; spec vazia; desvio que impede um critério da SPEC; e antes de commit, push e PR. O que é mecânico se verifica e se informa (regra 8 do contrato de conversa).

## Integração com outras skills

Esta skill **invoca** (sem duplicar lógica):

- `descobrir`/`definir` (este plugin) — portão de desafio (Step 0.5) via `/desafio`; no sentido inverso, o plano da rodada do `desenvolver` gera as entregas que entram aqui pelo Step 2
- `dev-loop` (este plugin) — Step 7 modo Loop; fonte única de Plano de custo/rigor e roteamento de modelos (a escada ponytail + portão TDD vivem na reference compartilhada `escada-ponytail.md`, e o formato de spec em `spec-template.md`, ambas nas references dela)
- `superpowers:brainstorming` — Step 4b, se disponível
