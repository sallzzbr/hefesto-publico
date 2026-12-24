# Plano de custo e invariantes do harness

> Leia antes de pedir o opt-in.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Plano de custo/rigor (OBRIGATÓRIO antes de invocar)

Leia os defaults do usuário (`~/.claude/mimyr/defaults.md`, campos `gerar_curso_*` — contrato
em `references/defaults.md`) e monte o arg `tiering` a partir deles:
`gerar_curso_haiku: desligado` → `checks=sonnet` (e `estrutura=sonnet`);
`gerar_curso_escritor: opus` → `escrever=opus`. Arquivo/campos ausentes → **não pergunte nada
e não monte `tiering`**: os defaults embutidos do script já são o comportamento certo
(escrever=sonnet, checks=haiku·low, revisão opus·high).

| Perfil | Quando sugerir | O que muda no harness |
|---|---|---|
| **Econômico** | curso pequeno (≤3 capítulos), reescrita pontual | escritores sequenciais · 1 lente (didática) |
| **Balanceado** | caso comum | escritores em paralelo · 2 lentes (didática + voz) |
| **Máximo** | curso técnico denso, material novo, muitos módulos | escritores em paralelo · 3 lentes (+ precisão técnica) |

Invariantes que NENHUM perfil remove (estão no script): portão de estrutura fechado, escritor
tem cada path relatado comparado com o destino completo do seu capítulo (bloqueante automático
em código), teto de 3 iterações,
revisor nunca é o autor, checks mecânicos em toda iteração, lente/confirmação/checks que não
retornam ABORTAM o run (fail-closed, reinvocável), e **Haiku somente nos steps mecânicos
whitelisted em código** — `checks` por default e `estrutura` (validação de formato) só sob
opt-in nos defaults. Escrita e revisão nunca rebaixam; a promoção do escritor (sonnet→opus) só
entra via `gerar_curso_escritor`/`tiering`, e a whitelist `MODELOS_STEP` recusa (com registro
em `modelos.recusados`) qualquer pedido fora do permitido do step. O effort tem piso `high`
nos steps de julgamento (`lente`, `confirmacao`).

**Piso de agentes** para fechar na primeira iteração sem confirmação de finding é
`1 + capítulos a escrever + 1 + lentes`. Conte estrutura, escritores, checks e lentes.
Um curso de três capítulos no Balanceado usa sete chamadas se todos precisarem de escrita
e quatro se todos forem retomados. Cada rodada adicional soma só os escritores chamados,
os checks e as lentes. Cada confirmação de finding plausível soma uma chamada. Estime o piso e faça a pergunta de
**opt-in explícito**: *"posso orquestrar com multi-agentes? (~N agentes)"*. Sem opt-in →
fallback sequencial (`references/fallback-sequencial.md`).
