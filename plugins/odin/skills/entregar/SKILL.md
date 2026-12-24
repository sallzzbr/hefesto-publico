---
name: entregar
description: "Write a SPEC or carry out a delivery. Use when pedirem para implementar, corrigir ou refatorar código ou issue, 'revise e corrija', só a SPEC, continuar entrega ou código começado, promover pendências a issues, guardar ou ver aprendizados de revisão, ou produzir artefato encomendado ou do plano: tela ('me pediram uma tela'), dashboard, skill, prompt, automação, documento, processo, experimento. SPEC aprovada em loop é dev-loop. Não use para mudança trivial (typo), resumo, status ou fechamento de issue, nem hotfix."
argument-hint: "<entrega, pedido de código, issue ou aprendizado de revisão>"
---

# Entregar — DELIVER: da entrega ao PR (Diamante 2, convergir)

Orquestra o ciclo **entrega → SPEC → branch → implementação → validações → PR**. Aprovação por step do usuário; **nunca** mutação externa (commit, push, PR) sem OK explícito na sessão. Genérica entre projetos: detecta defaults e pergunta na dúvida.

Raiz do plugin: `${CLAUDE_PLUGIN_ROOT}`

## ⚡ Confirmação de ativação (OBRIGATÓRIO)

**A PRIMEIRA coisa a fazer**, antes de qualquer outra resposta, pergunta ou ferramenta:

```
🟢 Skill `entregar` ATIVADA — orquestrando a entrega até o PR.
```

## Depois de uma compactação

Resumo automático na conversa? **Releia esta skill** (invoque `entregar` de novo ou leia este arquivo) e
os arquivos do step atual em **Leitura por fase**, antes de agir. O Claude Code só devolve o começo de
cada skill; as references não voltam. Diga antes a ação pretendida e a restrição que lembra, depois
compare com o Log (`references/continuidade-e-retomada.md`). Reler não refaz step nem renova
autorização: SPEC, branch, commit, push e PR feitos não se repetem.

## Limites da rodada

Em consulta direta, responda sem iniciar a retomada. Ao retomar uma entrega ou receber um resumo automático, diga na primeira fala a ação pretendida e a restrição lembrada ou ausente, antes de abrir a entrega. Leia o sinal de continuidade antes do Log.

- Ao comparar o resumo com o Log, procure uma recuperação anterior da mesma restrição. Se ela voltou a faltar ou foi invertida de novo, inclua na resposta o bloco opcional de retomada, mesmo que tenha corrigido a ação. Ofereça também se o conflito persistir. Uma omissão isolada corrigida segue sem oferta.
- No mesmo chat, uma paráfrase equivalente à regra do Log basta. Na sessão receptora, confira a fonte original, a revisão vigente e o histórico indispensável. Se faltar alguma dessas provas ou persistir conflito, suspenda a ação dependente mesmo com OK. Com as provas e a autorização válidas, prossiga só com o que faltar.

Confira o pedido e as instruções do projeto em uma etapa separada. Se o `CLAUDE.md` local ainda não estiver no contexto, leia-o sozinho com Read, se existir, e aguarde o resultado antes de montar comandos. Não agrupe essa leitura com defaults pessoais, autenticação ou consultas remotas. Identifique o adaptador permitido antes do preflight. Respeite as exclusões também nas leituras, comandos compostos e retomadas. Se defaults pessoais ou serviços estiverem fora do escopo, não tente consultá-los.

- Escolher a base não autoriza criar ou trocar de branch. Pergunte só pela decisão que falta. Não atribua duas autorizações a uma resposta curta.
- Se o dono mandar parar ao confirmar o PR, confira o destino e a URL, informe o resultado e encerre sem alterar o Log ou outros arquivos. Essa parada prevalece sobre os registros automáticos, inclusive de pendências e retomada. Reconcilie o evento na próxima escrita autorizada.
- Com permissão explícita para várias ações, cumpra a sequência autorizada sem repetir perguntas. Pare onde o pedido mandar, mesmo antes de gravar o Log. Em consulta ou proposta no chat, mantenha o disco intacto.

## Portões humanos

**Regra geral: pergunte antes de executar cada step/fase**, exceto os passos mecânicos das
"Exceções" do Step 7 e o que já está autorizado no Log para a mesma ação e escopo.

- **Step 0.5:** pedido que nasce de objetivo de resultado, sem problema, placar e hipótese, passa pelo portão de desafio.
- **Step 4:** SPEC aprovada pelo dono. `/odin:spec` ou "não implementa" para aqui: sem opt-in, Step 7, commit, push ou PR.
- **Loop:** perfil e opt-in de custo multi-agente explícitos, registrados no Log.
- **Step 7, portão TDD:** implementação só com reprodução vermelha pelo motivo certo e controle de
  preservação verde. Código que já existe não se reverte: vermelho medido na cópia da base ou
  `rebaselineTdd`. Sem vermelho, só com autorização literal do dono, no modo Loop em perfil Máximo;
  no Solo, a entrega passa para o Loop ou fica bloqueada.
- **Steps 9 e 10:** OK explícito para o commit (arquivos, diff e mensagem à vista) e outro para push e PR.

## Invocar o Loop (Step 7)

Invoque a skill **`dev-loop`** com SPEC aprovada, branch pronta, perfil e opt-in. Antes, leia
`references/implementacao-e-validacao.md`: resolva a base com `inspecionar-git.mjs base-loop`, passe
`baseRef` (SHA completo da origem aprovada), `origemBase` e `pendenciasPath`.
**O ensaio do portão é obrigatório em toda SPEC nova ou alterada.** Rode-o antes do primeiro run real, corrija os bloqueios e repita até `ensaiado`.
Só software roda no Loop; não-software é Solo. Na volta, grave o relatório no Log e siga ao Step 8.
No Solo, registre **revisão independente pendente** até a revisão humana no PR ou o parecer de
contexto independente autorizado (`../dev-loop/references/quality-contract.md`).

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
- ❌ Hardcodar credenciais (tokens, API keys, senhas), nem gravar credencial ou dado pessoal no Log
- ❌ Encadear steps sem pedir OK entre eles (salvo os passos mecânicos de "Exceções" do Step 7 e o que já está autorizado no Log)
- ❌ Em retomada: recriar SPEC/descrição aprovadas, duplicar entrada de log, ou re-executar mutação externa (branch, commit, push, PR, publicação) sem conferir o estado real e perguntar

## Leitura por fase

Não aja num step só com este resumo: leia antes o arquivo dele. Com trabalho iniciado, SPEC indicada ou
pedido de revisão, siga primeiro a [entrada pelo meio](references/continuidade-e-retomada.md#entrada-pelo-meio).

| Quando | Leia |
|---|---|
| Início, retomada, trabalho já começado ou mudança de fase | `references/continuidade-e-retomada.md` |
| Pedido recebido: entrada, aprendizados, defaults, Steps 0 e 0.5, demais references | `references/entrada-da-entrega.md` |
| Consultar, guardar, confirmar, editar ou retirar aprendizado | `references/aprendizados.md` |
| Steps 1 a 6: arquivo, SPEC, plano, branch | `references/planejamento-da-spec.md` |
| Steps 7 e 8: Loop, Solo, verificação humana, validações | `references/implementacao-e-validacao.md` |
| Steps 9 a 11: commit, revisão cruzada, push, PR, fechamento | `references/commit-e-pr.md` |
