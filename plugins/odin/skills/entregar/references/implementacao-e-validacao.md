# Fluxo principal: Steps 7 e 8

> Leia antes de escrever teste ou código, ao receber o relatório do Loop e antes de validar.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

### Step 7 — Implementação (dois modos)

> **🔴 Portão TDD (vale pros DOIS modos — regra canônica em `../dev-loop/references/escada-ponytail.md`):** implementação NÃO começa sem critérios de aceite materializados em **testes de reprodução vermelhos** (falhando por asserção, pelo motivo certo), ao lado de **controles de preservação** que já passam. O tipo de cada critério vem da coluna `Tipo` da SPEC aprovada, nunca de quem escreve o teste. O implementador preserva testes e apoios congelados no portão. Só altera expectativas de testes existentes nos casos aprovados na seção da SPEC. Critério sem teste → volta pro Step 4c. Exceção justificada: critério puramente visual → verificação complementar explícita (preview/screenshot/review visual). Implementação que já existe numa retomada não se reverte: o vermelho é medido numa cópia da base. Continuar sem nenhuma reprodução vermelha exige autorização do dono registrada no Log, citada literalmente, e só roda no modo Loop, perfil Máximo; no Solo, a entrega passa para o Loop (ver Modo SOLO), nunca segue no Solo com a exceção.

**Modo LOOP** (recomendado p/ ≥2 unidades ou mudança não-trivial): invocar a skill **`dev-loop`** — começa no portão TDD (etapas 1–2 já aconteceram aqui) e devolve o controle no Step 8. Requer perfil de custo/rigor + opt-in do Step 4. Antes de invocar, execute da raiz física da worktree da entrega:

```sh
node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/inspecionar-git.mjs" base-loop '<registros do Log em JSON>'
```

Siga a [resolução da base do Loop](steps-detalhados.md#base-da-entrega-no-loop). Grave a saída como `baseRef` (o SHA completo da origem aprovada) e passe-a junto de `origemBase`, o objeto enviado ao comando. O próprio Loop confere os registros e o Git antes de julgar a SPEC. Isso inclui na cópia e na revisão os checkpoints do Solo já integrados à branch base. Passe `pendenciasPath` = o `<arquivoPendencias>` resolvido, o mesmo valor em todo run da entrega: a impressão da validação o deixa de fora, junto com o arquivo da entrega. Antes do primeiro run de uma SPEC nova ou alterada, rode o ensaio do portão (`../dev-loop/references/ensaio-do-portao.md`) com esses mesmos args (inclusive `baseRef`, `origemBase` e `pendenciasPath`) e a declaração planejada dos testes, montada da tabela de critérios e do runner validado no Step 4a. Corrija todos os bloqueios listados e repita até `ensaiado`; registre o desfecho no Log. `vermelhoNaBase: true` só quando a implementação já existe (retomada, ou fases já implementadas no Solo quando a entrega passa para o Loop). Ao receber o controle de volta, gravar o relatório condensado do loop no Log de execução (template em `references/steps-detalhados.md`), com a linha do `validacaoFinal` que o Step 8 usa.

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

Com o diff observado e a revisão encerrada, aplique o [protocolo local de aprendizados](aprendizados.md)
se o dono tiver habilitado o piloto. A consulta fica no agente principal. Pode haver uma
proposta após um finding confirmado, com aceite separado da entrega.
