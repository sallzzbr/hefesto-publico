# Odin

> Paths de workspace citados neste README resolvem pela regra única do plugin (regra 7 de
> `skills/descobrir/references/capa-template.md`); os literais abaixo são ilustrativos do
> default, não hardcode.

**O plugin É o double diamond.** Cada fase é uma skill; o desafio (design challenge) vive documentado e acompanhado no próprio repo (`docs/desafios/`).
Não existe um "modo desafio" escondido dentro de uma skill genérica: `descobrir`, `definir`, `desenvolver`, `entregar`, `dev-loop` e `acompanhar` SÃO as fases, uma a uma — você invoca a skill (ou o slash command) certo pra onde o desafio está.

> Até a v1.x o vocabulário era 'missão' (`/missao`, `docs/missoes/`). O `/desafio` detecta `docs/missoes/` legado e oferece migrar.

```
        DIAMANTE 1 — O PROBLEMA CERTO           DIAMANTE 2 — A SOLUÇÃO CERTA
      ◇ /descobrir ──────► /definir ◇          ◇ /desenvolver ─────► /entregar ◇
        divergir            convergir             divergir             convergir
                                                                          │
              cadência ──► /acompanhar            harness de execução ──► /dev-loop
```

## A jornada de 5 etapas

Pro dono do desafio, o diamond é apresentado como uma jornada de 5 etapas — uma camada de leitura, não um fluxo novo (mapa canônico em `skills/descobrir/references/capa-template.md`):

| Etapa | Nome | Por baixo |
|---|---|---|
| 1 | Descobrir | `descobrir` (DISCOVER) |
| 2 | Definir | `definir` (DEFINE) |
| 3 | Explorar e especificar | `desenvolver` (DEVELOP) + `/spec` (SPEC da entrega) |
| 4 | Entregar | `entregar` + `dev-loop` (DELIVER) |
| 5 | Acompanhar e aprender | `acompanhar` (cadência) |

O `/desafio` apresenta essa jornada com posição, confiança da etapa e pendências abertas, e roteia. A jornada não é linear por obrigação: dá pra entrar com materiais prontos, pular gate (com decisão registrada) e voltar de etapa — quando uma decisão anterior muda, a cascata de invalidação marca os artefatos posteriores como `⚠️ desatualizado` na capa.

**Proporcionalidade (tier):** nem todo desafio precisa do processo completo. Ao abrir um desafio novo, a `descobrir` classifica em 1 pergunta (risco, reversibilidade, urgência, pessoas afetadas, evidência disponível) e oferece o tier — `expresso` (capa enxuta, dossiê mínimo, gates 1-3 colapsados num GATE E, sem `alavancas.md`) ou `completo`. A IA recomenda com o porquê; o dono escolhe; a escolha fica na capa e o expresso pode ser promovido a completo depois. O expresso **não** corta os invariantes: régua fixada, critério de sucesso e de abandono por entrega, evidência antes de `validado`, cascata de invalidação.

## O problema que o plugin ataca

Desafio não é tarefa. O anti-padrão mais comum: alguém recebe um objetivo de resultado, por exemplo "melhorar retenção", e pula direto pra uma entrega, por exemplo "faz uma tela nova", sem dado que sustente a causa, sem hipótese sobre por que aquilo moveria o número, sem placar pra saber se moveu depois.
O Odin coloca guard-rails comportamentais nesse fluxo: gates explícitos entre as fases, placar com régua fixada antes de qualquer código, hipóteses escritas antes de escolher alavancas.

Princípio transversal: **a IA nunca pede pro humano "levantar os dados" (ela levanta), e nunca decide sozinha o que é o problema (o humano decide)**. As skills desafiam, mas não sequestram: pular um gate é permitido, desde que a decisão fique registrada na tabela de Decisões da capa.

E a conversa é progressiva, não um questionário: todas as skills seguem o contrato de conversa (`skills/descobrir/references/contrato-de-conversa.md`) — 1 pergunta relevante por vez com o porquê em meia linha, encadeada no que já foi respondido, nunca re-perguntando o que os artefatos registram; "não sei" vira pendência com plano de obtenção, e cada resposta ecoa o que foi atualizado no desafio.

## As 6 skills

| Skill | Fase | Quando dispara | Artefato |
|---|---|---|---|
| `descobrir` | Diamante 1 · DISCOVER | Desafio novo, problema aberto sem dossiê, sintoma sem causa conhecida | `descobertas.md` |
| `definir` | Diamante 1 · DEFINE | Descobertas em mãos: fecha problema + placar + hipóteses; também solução técnica pronta sem placar ("implementar BFF") | `dossie.md` |
| `desenvolver` | Diamante 2 · DEVELOP | Dossiê fechado (GATE 2): ranqueia alavancas e fecha o plano da rodada | `alavancas.md` + `plano.md` |
| `entregar` | Diamante 2 · DELIVER | Pedido de código, entrega do plano (software ou não: dashboard, prompt, documento, processo, experimento…), SPEC sem implementar, ou retomada de entrega interrompida | `entregas/<slug>.md` + PR/artefato |
| `dev-loop` | Diamante 2 · DELIVER (execução) | Spec/plano já aprovado: roda o harness multi-agente até ficar verde | código + testes verdes |
| `acompanhar` | Cadência (transversal) | Desafio em andamento: o placar andou? Em que fase estamos? Post-mortem | capa + diário do placar atualizados |

## Onde o desafio vive

```
docs/desafios/<slug>/
├── desafio.md         # capa: fase, gates, decisões — fonte de verdade
├── descobertas.md     # mapa do problema (DISCOVER)
├── dossie.md          # problema + placar + hipóteses (DEFINE)
├── alavancas.md       # ranking aprendizado × reversibilidade (DEVELOP)
├── plano.md           # plano da rodada: entregas em checklist (DEVELOP)
└── entregas/
    └── <entrega-slug>.md   # SPEC + log de execução (DELIVER) — o "Implementation Pack" da entrega
```

A capa é o contrato: as quatro skills de fase (`descobrir`, `definir`, `desenvolver`, `entregar`) leem `desafio.md` ao entrar — validam o gate e imprimem o bloco 📍 de posição — e escrevem nela ao sair (fase, gates, decisões, `Atualizada em`); o `acompanhar` segue o mesmo contrato a cada checkpoint. O `dev-loop` é o único que não toca os artefatos do desafio: devolve o relatório pro fluxo chamador (`entregar`) registrar no log da entrega.
Não existe um dashboard à parte — o acompanhamento é o próprio repositório.

## Comandos

| Comando | Faz | Bloqueio |
|---|---|---|
| `/desafio` | Roteia para a fase certa do double diamond, lendo a capa do desafio | — |
| `/descobrir` | Entra direto no DISCOVER: levanta evidência antes de opinião | Diagnóstico de entrada (detector de tarefa disfarçada) |
| `/definir` | Entra direto no DEFINE: fecha problema, placar e hipóteses | GATE 1 (mapa com evidência, não opinião) |
| `/desenvolver` | Entra direto no DEVELOP: ranqueia alavancas e fecha o plano da rodada | GATE 2 (problema + placar + hipóteses) |
| `/entregar` | Entra direto no DELIVER: entrega → SPEC → branch → implementação → PR | Portão de desafio (Step 0.5) antes de planejar qualquer entrega |
| `/acompanhar` | Entra direto na cadência: re-mede o placar e força perseverar/pivotar/encerrar | Sem capa/dossiê, roteia pra `/desafio` em vez de inventar checkpoint |
| `/spec` | Formaliza ou valida a SPEC de uma entrega | Não implementa sem OK explícito numa chamada posterior |
| `/dev-loop` | Roda o harness operário × arquiteto até a spec ficar verde | Bloqueia sem spec/plano aprovado + perfil de custo/rigor + opt-in multi-agente |
| `/defaults` | Consulta ou atualiza `~/.claude/odin/defaults.md` | Nunca salva credenciais/PII |

## Agents (papéis fixos do harness)

| Agent | Modelo (piso) | Papel |
|---|---|---|
| `operario` | sonnet | Executa o plano e não decide arquitetura. |
| `arquiteto` | fable (fallback Opus) | Avalia estratégias, responde consultas e projeta a SPEC, sem digitar código. |
| `revisor` | opus | Faz revisão adversarial e tenta refutar a proposta. |
| `mecanico` | Haiku ou Sonnet | Roda as validações mecânicas whitelisted e reporta o resultado. |

## Continuar trabalho existente

- “Só entenda o código e revise meu diff.” O Odin aponta evidências e dúvidas sem escrever.
- “Revise e corrija a regressão no filtro.” `entregar` aproveita o trabalho conferido e segue
  no primeiro gate pendente, dentro do escopo autorizado.
- “Continue o Loop com a SPEC aprovada em `proposta/filtro.md`.” `dev-loop` usa o arquivo
  indicado, mesmo fora da pasta de planos. Com implementação parcial, preserva a branch
  autorizada e mede o vermelho numa cópia da base anterior ao trabalho.

Veja a [entrada pelo meio](skills/entregar/references/steps-detalhados.md#entrada-pelo-meio).

### Como dar autonomia ao Loop

> Revise o filtro na branch atual e corrija a regressão da SPEC aprovada em
> `proposta/filtro.md`. Use o perfil Balanceado com até 80 chamadas de agente
> neste run. Preserve as alterações locais. Não faça commit nem abra PR.

O Odin usa `iris:delegar-agente` no plano para ajustar os papéis à dificuldade, ao risco
e aos modelos disponíveis no host. A autorização reúne perfil, escolhas e teto de chamadas.
Com `orcamentoChamadas: 80`, a preparação, as novas tentativas e a mutação entram
no total. É um limite de despachos, sem garantia de quantidade de iterações ou tokens.
Veja o consumo em `numeros.orcamento` e as decisões em `quality.autonomia`.

Depois da terceira tentativa, o Loop acompanha o progresso dos testes, comandos e
cenários. Se a correção empacar, o arquiteto precisa propor outra estratégia verificável.
A partir da quinta, avalia cada extensão. Se a primeira alternativa falhar, um revisor
independente avalia a segunda antes de outra tentativa.
A unidade responsável corrige falhas localizadas e remove código privado que a própria
entrega comprovadamente deixou sem uso. Validação e revisão continuam globais.
Veja [quando o Loop pode continuar](skills/dev-loop/references/principios-e-continuidade.md#quando-o-loop-pode-continuar).

Para chamadas antigas, omitir o orçamento mantém três iterações gerais, com até duas
extensões se `rodadasExtras` já tiver sido autorizado. Os dois modos não se somam.

## O harness (dev-loop)

Desde a v2.0.0 o dev-loop é um **harness real, não um protocolo em prosa**: os invariantes vivem em código no script de Workflow `skills/dev-loop/harness/loop.mjs` e nos agentes de papel fixo em `agents/` — `operario` (Sonnet, executa e não decide arquitetura), `arquiteto` (**Fable por default, com fallback mecânico pra Opus** — responde consultas e projeta SPEC, sem digitar código), `revisor` (Opus, adversarial, tenta refutar) e, desde a v2.3, `mecanico` (validação em **Haiku no Econômico** e **Sonnet no Balanceado e no Máximo** por padrão. Checklist de SPEC no mecânico só sob opt-in).

Na v2.3 o modelo/effort de cada step virou **configurável por defaults** (`~/.claude/odin/defaults.md`, campos `dev_loop_*` — a skill lê e monta o arg `tiering`; o script de Workflow não tem filesystem). A regra continua sendo enforcement em código, na tabela `MODELOS_STEP` do script: **promoção só dentro do papel** (consulta: opus→fable), **rebaixamento pra Haiku só nos steps mecânicos whitelisted** — TDD, implementação e revisão nunca rebaixam, e pedido fora da whitelist é ignorado com registro no relatório. Fallbacks são simétricos e mecânicos: chamada Fable que não retorna cai pro piso Opus e desliga o override pelo resto do run; chamada Haiku que não retorna cai pro operário Sonnet e desliga o Haiku (sem distinguir tier indisponível de schema inválido — o relatório diz isso). O rollback do Haiku é 1 linha nos defaults (`dev_loop_haiku: desligado`). O plugin é público e nunca quebra o spawn de quem não tem Fable. Desde a v2.3.1 (endurecimento pós-revisão adversarial externa): o effort dos steps de julgamento tem piso `high` recusado em código (travar só o modelo deixava `auditoria=low` passar com aparência nominal), lente de revisão e confirmador de finding que não retornam **abortam o run** reinvocável em vez de falhar abertos, e toda chamada de agente tem rede contra exceção — o run sempre morre com relatório estruturado, nunca em silêncio.

O que o script garante mecanicamente: portão TDD que só abre com reprodução vermelha por asserção, ao lado de controles de preservação verdes, medida teste a teste por execução independente (o tipo de cada critério vem da coluna `Tipo` da SPEC; desde a 2.5, exceção só com autorização registrada do dono em `autorizacoesTdd`, citada literalmente e, desde a 2.6, no perfil Máximo; retomada sem reverter a worktree, com o vermelho medido numa cópia da base por `baseRef` (o SHA completo da origem aprovada pelo [protocolo da base do Loop](skills/entregar/references/steps-detalhados.md#base-da-entrega-no-loop); outra forma é erro de Args) + `vermelhoNaBase`, ou por `rebaselineTdd` quando a base não pode ser medida; falha de ambiente na validação separada da funcional); até 2 consultas por unidade e iteração, com uma rodada de reforço restrita às unidades responsáveis se a primeira medição de mutação ocorrer no limite atual, sem extensões posteriores; **relato de escada obrigatório** (o operário diz em que degrau parou para cada coisa que criou, ou declara `semCriacao` quando só modificou o que existia, e a auditoria confronta o diff com o relato) e **auditoria ponytail do diff em toda iteração**, com dependência nova sem justificativa escrita **em fonte verificável** virando bloqueante automático: uma vez sinalizada pela auditoria, **nenhum modelo desfaz** — não passa por confirmação, não há rota de apelação e o arquiteto não pode autorizá-la (o auditor verifica arquivo:linha ou URL com âncora e contexto em SPEC, plano, ADR, PR ou código; o que fazer com isso é `if` no script). Auditoria que não retorna **aborta o run** em vez de degradar para "nada encontrado" — portão que falha aberto não é portão; lentes de revisão sequenciais conforme o perfil; finding plausível confirmado antes de virar retrabalho; escalada estruturada pro humano quando o teto estoura ou uma consulta revela furo na SPEC. O harness nunca commita — o diff fica na working tree e commit/push/PR seguem a `entregar`, com OK explícito.

Antes de disparar, a skill apresenta o perfil de custo/rigor (Econômico, Balanceado ou Máximo — muda paralelismo e nº de lentes): a IA recomenda o menor gasto seguro, mas quem escolhe é o usuário, com opt-in explícito de custo multi-agente. Sem opt-in (ou sem a tool Workflow), o protocolo roda em fallback sequencial — mesmas regras, sem paralelismo e sem a exceção ao portão TDD, que só o harness aplica, no perfil Máximo.

### Migrar chamadas diretas do Workflow para Odin 4.0

Em runs novos, acrescente `origemBase` aos args do Workflow. Recupere o SHA
`shaBaseAprovado` da mesma entrega no Step 5 ou em `[branch-spec]` e copie-o para
`origemBase.step5` ou `origemBase.branchSpec`, respectivamente. Se houver dois registros
ou uma `baseRef` já registrada, inclua todos para conferir concordância. Para uma SPEC
avulsa, use `origemBase.avulsa` com o SHA que o dono aprovou no relatório.

Uma `baseRef` antiga, sozinha, pode identificar o alvo do PR ou um checkpoint já
integrado. Recupere a autorização original antes de criar um run novo. Se a
origem estiver ausente, conflitante ou fora do histórico atual, peça uma decisão
ao dono e registre a reconciliação. O `HEAD` inicial só vale quando foi aprovado
como origem da entrega nova. O preflight checa a branch ativa e o histórico Git
antes do julgamento da SPEC.

[Contrato de execução do Workflow](skills/dev-loop/references/invocar-harness.md)

## Aprendizados locais de revisão

No Claude ou no Codex, peça ao Odin para habilitar aprendizados neste workspace e diga
se o chat é individual e o destino está fora de cópias compartilhadas ou sincronizadas.
Ao fechar uma revisão, peça uma proposta e confira o cartão e o destino no próprio chat.
Só o aceite do cartão exibido grava o Markdown local. O Odin consulta os aprendizados
pertinentes durante planejamento e review. O conteúdo apresentado segue a política de
histórico do host. [Protocolo de uso, proteção e primeiro uso no Git](skills/entregar/references/aprendizados.md)

## Contrato de qualidade (3.0.0)

Toda SPEC de software declara o [contrato canônico](skills/dev-loop/references/quality-contract.md):
sete regras base e especialidades pertinentes, fontes das convenções, checks com alvos/comandos
e decisão de decomposição. O preflight `spec-ids.mjs --quality` reprova ausência ou ambiguidade
antes do TDD. SPEC antiga exige completar esse contrato e abrir run novo; execução iniciada com
pacote anterior não deve ser retomada sob o novo fingerprint.

Em todos os perfis, a validação executa cada comando de qualidade sem cache e obtém inventário
seguro de paths, linhas, bytes e status. A auditoria cobre cada regra com evidência inspecionada;
issue semântico recebe confirmação independente de existência e severidade. O relatório `quality`
preserva contrato, execuções, inventário, revisão, confirmações e limitações. Ausência de evidência
não fecha verde. Acima de 400 linhas, registre a decisão de coesão em `decomposition` se o arquivo
for novo, cruzar o limite ou crescer mais de 40 linhas sobre a base. O legado que já passava
de 400 e fica dentro da margem entra em `quality.debitoDeTamanho`. A SPEC e os arquivos
`.md` e `.markdown` ficam fora dessa regra. Arquivos `.mdx` continuam na medição.
Um consumidor pode justificar interface por fronteira e testabilidade. P10 exige fonte verificável
e contexto do porquê; booleano com nome de manifesto não prova justificativa.

O [corpus sintético](evals/quality/README.md) separa defeitos e controles. Testes de contrato medem
completude e controle do fluxo; avaliação com agentes tem evidências próprias. O sinal de continuidade do agente principal confronta a instrução lembrada com o Log antes de agir. O piloto de aprendizados locais acima exige confirmação individual no chat e grava Markdown local no workspace consumidor. Integrações externas ficam fora do piloto. A decisão sobre um roteador adicional continua pendente.

## Instalação

```
/plugin marketplace add sallzzbr/hefesto-publico
/plugin install odin@hefesto
```

Desde a 2.6.0 o odin depende do plugin `iris` do mesmo marketplace (`dependencies` no `plugin.json`): instalar o odin instala também a iris, e desativar a iris desativa o odin.

Para desenvolvimento local, a partir de um clone deste repositório:

```
/plugin marketplace add ./hefesto
```

## Estrutura

```
plugins/odin/
├── .claude-plugin/
│   └── plugin.json
├── agents/
│   ├── arquiteto.md
│   ├── mecanico.md
│   ├── operario.md
│   └── revisor.md
├── commands/
│   ├── acompanhar.md
│   ├── defaults.md
│   ├── definir.md
│   ├── desafio.md
│   ├── descobrir.md
│   ├── desenvolver.md
│   ├── dev-loop.md
│   ├── entregar.md
│   └── spec.md
├── docs/
│   ├── inventario-skills.md
│   └── roteamento-matrix.md
├── evals/
│   ├── README.md
│   └── roteamento/          # 1 caso de `claude plugin eval` por frase da matriz
└── skills/
    ├── acompanhar/
    │   ├── SKILL.md
    │   └── references/
    │       └── metodologias-acompanhamento.md
    ├── definir/
    │   ├── SKILL.md
    │   └── references/
    │       ├── desafios-tecnicos.md
    │       ├── dossie-template.md
    │       ├── metodologias-definicao.md
    │       └── modelo-desafios.md
    ├── descobrir/
    │   ├── SKILL.md
    │   └── references/
    │       ├── capa-template.md
    │       ├── metodologias-investigacao.md
    │       └── metodologias-pesquisa.md
    ├── desenvolver/
    │   ├── SKILL.md
    │   └── references/
    │       ├── metodologias-develop.md
    │       └── priorizacao-ai-era.md
    ├── dev-loop/
    │   ├── SKILL.md
    │   ├── harness/
    │   │   └── loop.mjs
    │   └── references/
    │       ├── escada-ponytail.md
    │       ├── protocolo-revisao-adversarial.md
    │       └── spec-template.md
    └── entregar/
        ├── SKILL.md
        └── references/
            ├── convencoes-formatacao.md
            ├── defaults.md
            ├── patterns-por-projeto.md
            ├── steps-detalhados.md
            └── tipos-de-entrega.md
```

## Créditos

As **regras ponytail (P1–P18)** que governam o Diamante 2 (planejamento na `entregar`, portão de implementação no `dev-loop`) foram importadas e adaptadas do [ponytail](https://github.com/DietrichGebert/ponytail) — *"The best code is the code you never wrote."* A partir da v2.2 são **regras do odin** e evoluem em `skills/dev-loop/references/escada-ponytail.md`: escada de 7 degraus, "lazy, not negligent" inegociável, dependência nova só com justificativa escrita, fronteiras e arquivos orientados a coesão/testabilidade, diff proporcional à responsabilidade, fora de escopo vira pendência. No harness elas não são conselho: o operário relata em que degrau parou, uma auditoria examina o diff a cada iteração e dependência sem justificativa é bloqueante automático.

O Balanceado escolhe a segunda lente pelo risco registrado. O Loop admite tipos de agentes disponíveis que preservem o contrato do papel. `entregar` e `desenvolver` usam arquivos locais por padrão e aceitam issues como fonte opcional, com preflight e consentimento para escritas.
