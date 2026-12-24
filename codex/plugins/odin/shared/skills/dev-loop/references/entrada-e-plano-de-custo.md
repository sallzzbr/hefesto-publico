# Portas de entrada, SPEC e plano de custo

> Leia antes de pedir o opt-in e ao receber plano sem SPEC formal.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## Portas de entrada (quem autora ≠ quem executa)

Com SPEC indicada ou trabalho em curso, siga a [entrada pelo meio](../../entregar/references/continuidade-e-retomada.md#entrada-pelo-meio)
antes do opt-in. Só revisão termina em leitura. Para continuar a implementação, preserve o diff,
use a SPEC indicada e confirme a origem anterior ao trabalho. Contrato incompleto volta a
`entregar` só pelo que falta. A SPEC de trabalho novo é aprovada em `entregar`.

| Situação | O que fazer |
|---|---|
| Invocado pela `entregar` (modo Loop) | Spec aprovada + perfil + opt-in já dados; branch conferida no Step 6 → invocar o harness |
| Direto, com spec aprovada | Validar formato + gate de prontidão → Plano de custo/rigor → opt-in → **garantir branch de trabalho** (reutilizar a branch autorizada ou criar `feat/<slug>` com OK, sempre fora da principal) → invocar o harness |
| Direto, com plano aprovado sem spec formal | Formalizar no template (**regra do planner**, abaixo) + aprovar com o humano → seguir a linha de cima |
| "Multi-agente"/"loop" sem spec/plano | NÃO executar; rotear pra `entregar` |

**Regra do planner (quem autora a SPEC):** o planner titular é **Fable** — Opus é revisor e
piso de fallback, não planner. Sessão rodando Fable → você mesmo autora a SPEC. Qualquer outra
sessão (**Opus incluso**) → despache o agente `odin:arquiteto` promovido via `model: "fable"`
pra desenhar/decompor a SPEC e **você consolida** o retorno no template (monte o brief do `odin:arquiteto` com `iris:delegar-agente`, que ajusta o texto ao modelo de destino); se a chamada promovida
não retornar, o frontmatter garante Opus como piso (mesmo fallback mecânico do harness). O
default `dev_loop_arquiteto` governa os dois papéis do arquiteto — planner (aqui) e advisor
(step `consulta` no loop): se estiver `opus`, a sessão Opus autora direto. Racional: erro de
spec multiplica em TODAS as unidades — é o ponto de maior alavancagem do modelo caro, mais que
qualquer consulta pontual dentro do loop.

## 📋 A SPEC

Formato canônico, regras e gate de prontidão: `references/spec-template.md`. Pré-condições que
o harness checa e devolve como bloqueio se faltarem: critérios todos verificáveis e mapeados
pra teste executável; unidades com **arquivos disjuntos e contratos explícitos** (é isso que
permite operários em paralelo sem worktree; arquivo repetido sem contrato bloqueia, e com contrato
as unidades rodam em sequência); pendências bloqueadoras do gate de prontidão zeradas ou aceitas por
escrito.

## 💸 Plano de custo/rigor (OBRIGATÓRIO antes de invocar)

Classifique a complexidade e sugira um perfil — a IA recomenda o menor gasto seguro, o usuário
decide. Se houver `perfil_custo_padrao` nos defaults (`~/.claude/odin/defaults.md`), parta dele
e aponte divergência quando a complexidade pedir outro.

No plano de um run novo, use `iris:delegar-agente` uma vez no agente principal para
avaliar a dificuldade e o risco de cada papel, a preferência do usuário e os modelos e
esforços disponíveis na versão do host. Confira suporte a Workflow e retomada. Reserve
coleta prescrita ao mecânico e implementação ao operário. Para escaladas difíceis proponha
promover o arquiteto e o revisor dentro do papel, do custo autorizado e de `MODELOS_STEP`.
No Claude, `tiering.modelos.consulta` admite Opus ou Fable. Para revisão, preserve Opus
e proponha apenas esforço permitido em `tiering.efforts`. Explique no plano o que muda e
por quê. Fixe a escolha no opt-in, sem trocar modelos por iteração. Não convoque a Iris
de novo no replay. Registre o modelo pedido e só atribua execução efetiva com evidência
do host. Sem recurso exigido, use só a alternativa autorizada. Mantenha a versão do pacote durante o run.

**Tiering de modelo/effort por step (v2.3):** leia também os campos `dev_loop_*` dos defaults
(`dev_loop_haiku`, `dev_loop_arquiteto`, `dev_loop_modelo_por_step`, `dev_loop_effort_por_step`
— contrato em `../entregar/references/defaults.md`) e monte o arg `tiering` do harness a partir
deles: `dev_loop_haiku: desligado` → inclua `validar=sonnet` (e `spec=sonnet`) no mapa de
modelos, ignorando o mapa por step para os mecânicos; `dev_loop_arquiteto: opus` →
`consulta=opus`. Sem preferências ou ajuste aprovado, omita `tiering`. O
script aplica Haiku no Econômico e Sonnet no Balanceado e no Máximo no step `validar`.
A validação usa effort `low`. A consulta usa Fable com fallback a Opus e a revisão usa
Opus com effort `high`. Apresente o tiering efetivo junto do perfil no plano
de custo; ajuste pedido na conversa vale só para a rodada (via `tiering`), sem regravar
defaults.

| Perfil | Quando sugerir | O que muda no harness |
|---|---|---|
| **Econômico** | 1 unidade, bug/ajuste isolado, baixo risco | operários sequenciais · 1 lente de revisão (corretude) · validar em Haiku |
| **Balanceado** | 2-3 unidades, integração moderada | operários em paralelo · 2 lentes (corretude + lente do risco dominante) · validar em Sonnet |
| **Máximo** | arquitetura, segurança/dados/a11y, regressão ampla | operários em paralelo · 3 lentes (+ ponytail/arquitetura) · validar em Sonnet |

Run com `autorizacoesTdd` só roda no perfil **Máximo** (exceção humana em `references/portao-tdd.md`): apresente esse custo no
plano; se o perfil já aprovado era menor, o custo aumentou e a pergunta volta ao dono (regra 8 do
contrato de conversa). O mesmo vale para a entrega que chega do Solo por falta de vermelho: perfil
e opt-in multi-agente são pedidos e registrados no Log como em qualquer Loop; sem opt-in, ou sem
harness multi-agente (sem a tool Workflow), ela fica bloqueada no portão, e sem harness o opt-in
nem se pede.

Invariantes que NENHUM perfil remove (o controlador decide essas regras. Os testes em `tests/harness-dev-loop.test.mjs`, `tests/harness-quality.test.mjs` e `tests/harness-mutar.test.mjs` exercitam as decisões com respostas controladas): portão
TDD com reprodução vermelha **confirmada por execução independente, teste a teste** (step
`tdd:vermelho`, no mecânico),
implementador não edita teste (**hash dos testes da SPEC comparado a cada iteração**), limites de
despachos ou iterações e de consultas, **lotes de até 4 operários** nos perfis paralelos, revisor nunca é o
autor, auditoria ponytail em toda iteração, e **Haiku somente nos steps mecânicos whitelisted
em código**. `validar` pode usar Haiku pelo perfil Econômico ou por override. `spec`
só usa Haiku sob opt-in nos defaults, porque o checklist envolve julgamento. TDD, implementação, consulta de
arquitetura, auditoria e revisão **nunca** rebaixam: a whitelist `MODELOS_STEP` do script
recusa (com registro em `modelos.recusados`) qualquer pedido de modelo fora do permitido do
step — promoção só dentro do papel (consulta: opus→fable), rebaixamento só nos mecânicos.
Step em haiku que não retornar cai UMA vez pro operário (Sonnet) e desliga o haiku pelo resto
do run — o tier barato nunca aborta um run.

Apresente complexidade, perfil, configuração e previsão em **chamadas**. No único
opt-in de custo de um run novo, recomende `orcamentoChamadas` conforme a SPEC.
O exemplo abaixo estima seis rodadas com um teto de 80 chamadas.

```sh
node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/preflight-loop.mjs" custo '{"perfil":"balanceado","unidades":3,"iteracoes":6,"testesExecutaveis":true,"orcamentoChamadas":80}'
```

Use as unidades e testes reais. Aqui `piso` projeta 49 chamadas para seis rodadas completas
(6 de preparação, 7 por rodada e uma avaliação do arquiteto). `chamadasAoFecharNaIteracao`
projeta 50 com a medição de mutação. Correções seletivas podem custar menos. O teto de 80
inclui **todos** os despachos do run, desde a preparação até consultas, fallback, pareceres,
recoletas, confirmações e mutação. Não garante seis rodadas. O planejamento anterior
e o ensaio do portão têm custo próprio, fora dessa conta. Inclua os dois na autorização.
Se houver run comparável, mostre chamadas e duração reais do Log junto da projeção.

Registre o teto aprovado no Log e nos args como inteiro seguro positivo. Não combine
`orcamentoChamadas` com `rodadasExtras` positivo (modo anterior, inteiro de 0 a 2).
Sem ambos, valem três iterações gerais. Reutilize a autorização válida sem ampliar
custo nem escopo. Se ela cobrir só o modo anterior, mantenha seus limites.
No estimador anterior, `tetoAteTresIteracoesComConsultas` e `tetoComRodadasExtras` são
cenários que excluem fallback, confirmações e reforço restrito.

Para estimar o tempo, use o menor entre o tamanho do lote (até quatro operários) e o limite
de concorrência do runtime, mais o tempo dos passos sequenciais. Passe `limiteRuntime` ao
helper quando o valor estiver confirmado. Sem esse dado, exponha a incerteza e o cenário
sequencial. No Econômico, as unidades são sempre sequenciais. Peça o opt-in explicitamente,
em chamadas previstas. Sem opt-in, siga o fallback sequencial (`references/fallback-sequencial.md`).
