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

Siga a [resolução da base do Loop](#base-da-entrega-no-loop). Grave a saída como `baseRef` (o SHA completo da origem aprovada) e passe-a junto de `origemBase`, o objeto enviado ao comando. O próprio Loop confere os registros e o Git antes de julgar a SPEC. Isso inclui na cópia e na revisão os checkpoints do Solo já integrados à branch base. Passe `pendenciasPath` = o `<arquivoPendencias>` resolvido, o mesmo valor em todo run da entrega: a impressão da validação o deixa de fora, junto com o arquivo da entrega. **O ensaio do portão é obrigatório em toda SPEC nova ou alterada.** Rode-o antes do primeiro run real, corrija os bloqueios e repita até `ensaiado`. Use esses mesmos args (inclusive `baseRef`, `origemBase` e `pendenciasPath`) e a declaração planejada dos testes, montada da tabela de critérios e do runner validado no Step 4a, conforme `../dev-loop/references/ensaio-do-portao.md`. Registre o desfecho no Log. `vermelhoNaBase: true` só quando a implementação já existe (retomada, ou fases já implementadas no Solo quando a entrega passa para o Loop). Ao receber o controle de volta, gravar o relatório condensado do loop no Log de execução ([template](#fups-de-implementação-no-log)), com a linha do `validacaoFinal` que o Step 8 usa.

**Modo SOLO** (mudança pequena, 1 unidade, ou sem harness multi-agente) — quebrar em **fases**; para cada fase:

1. **Anunciar** em 1 frase e pedir OK pra começar. Nos casos aprovados da tabela de testes
   legados, registre no Log o hash de cada arquivo na base da entrega e o hash após a
   validação, junto ao resultado de execução. Conflito identificado fora da lista volta à
   SPEC para aprovação humana antes de editar o teste. Em software, aplicar `../dev-loop/references/autoria-de-codigo.md` desde o primeiro diff. Ler o fluxo real, decidir o desenho interno da fase e simplificar localmente antes do self-review. Preservar as decisões da SPEC e atualizar a decomposição se o arquivo crescer.
2. **TDD primeiro:** registrar os casos previstos por critério (nomes completos e parâmetros) e conferir na saída do runner o nome e o resultado de cada caso antes e depois da implementação. Seleção divergente exige isolar e medir novamente. Escrever os testes da fase, classificados em reprodução e preservação, **confirmar o vermelho das reproduções** (e o verde dos controles), só então implementar até o verde — sem afrouxar teste pra passar. Implementação já presente (retomada): meça o vermelho numa cópia da base, sem reverter a worktree: `node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/copia-base.mjs" criar <baseRef do Log> '<array JSON dos testes>'` da raiz física do workspace (`--apoio '<JSON>'` para helpers e fixtures do portão, `--vincular '<JSON>'` para diretórios de dependência), rode cada teste pelo próprio comando dentro da cópia (reprodução falha por asserção, preservação passa) e `copia-base.mjs remover <dir>` ao fim. Teste que passa também na base é teste inútil (reescrever ou cortar), não implementação anterior; módulo que a entrega cria (adicionado em `inspecionar-git.mjs alteracoes <baseRef>`) e ainda não existe na base conta como vermelho válido; qualquer outro erro de import, sintaxe ou infraestrutura é evidência inválida. Sem implementação, na worktree, a reprodução que importa direto (caminho relativo; em Python, pelo nome com pontos) um módulo novo declarado na coluna Arquivos/área de uma unidade e ausente na base e na worktree também é vermelho válido, conferível com `node "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/modulo-ausente.mjs" <baseRef> <teste> '<comando>'`. Não use helper que converte módulo ausente em asserção. Base que não pode ser medida: registre no Log a decisão do dono nos campos do `rebaselineTdd` (critérios, motivo, quem, quando) e escreva "vermelho não medido", nunca "vermelho confirmado".
3. **Self-review** ([checklist](#self-review-do-modo-solo)).
4. **Gate de qualidade (OBRIGATÓRIO)** — seguir `../dev-loop/references/quality-contract.md`
   e o [gate expandido](#gate-de-qualidade-do-modo-solo): conferir cada ID do contrato,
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

**Desvios/débitos encontrados:** registrar no `<arquivoPendencias>` resolvido ([protocolo](#registro-de-desvios) — NUNCA commitar esse arquivo) + entrada ⚠️ no Log de execução. Fora do escopo vira pendência pela P14, sem perguntar; pergunte só se o desvio impede um critério da SPEC.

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

## Base da entrega no Loop

Antes de iniciar um run novo, inclusive o primeiro depois do Solo, confira a worktree,
a branch de trabalho ativa e a associação com a mesma SPEC. Leia no Log o
`shaBaseAprovado` do Step 5 e de `[branch-spec]`, e o `baseRef` do Loop se já houver.
Passe ao comando `inspecionar-git.mjs base-loop` um objeto JSON com os valores existentes:
`step5` e `branchSpec` para cada registro de origem, e `baseRef` para a base já registrada.
Omita a chave de um registro ausente. Passe esse mesmo objeto como `origemBase` nos args do Loop.

O comando exige pelo menos um registro da origem, resolve o SHA completo (40 ou 64 hex)
do commit, exige concordância entre os registros fornecidos e verifica se o commit é
ancestral de `HEAD`. Com saída válida, registre o SHA completo como `baseRef` no Log e
use-o na cópia de reprodução e no diff acumulado das auditorias e lentes. O preflight do Loop exige os registros, confirma a branch ativa e repete a conferência Git antes de liberar as demais fases. Isso vale
também para uma entrega nova, em que a branch parte diretamente do commit aprovado.

Num Log legado, um dos dois registros de origem basta se for inequívoco. Se a origem
faltar, se os registros divergirem ou se o histórico tiver sido reescrito, interrompa
antes da cópia, auditoria ou chamada do Loop. Recupere o SHA da fonte de autorização
original e associe a referência ao Log quando ela resolver a lacuna. Se faltar fonte
inequívoca, o commit estiver indisponível ou já não for ancestral, peça ao dono que
decida como reconciliar a origem e a branch. Registre a decisão e a evidência que
justifica qualquer correção em nova entrada. Preserve os relatórios e estados
anteriores e só prossiga depois de repetir a conferência com os registros reconciliados.
O merge-base com a branch atual, o reflog isolado e um `baseRef` histórico sem fonte
de aprovação não provam qual origem foi autorizada.

A revisão pré-PR continua calculando seu próprio intervalo com o alvo remoto
atual e a cabeça da entrega, conforme o Step 9b.

## Self-review do modo Solo

- ✅ Está de acordo com o **plano** aprovado?
- ✅ Respeita contratos e convenções explícitas do projeto? Confira onde será feita a próxima mudança da regra e corrija no escopo a duplicação ou o acoplamento que o seu diff introduziu.
- ✅ Está **padronizado** (nomenclatura, estilo, idioma)?
- ✅ **Espaçamento/legibilidade:** conforme formatter e convenções resolvidas; sem comprimir passos distintos (`references/convencoes-formatacao.md`)
- ✅ Reaproveita o que foi identificado na exploração do Step 4?

## Gate de qualidade do modo Solo

No Solo, carregue `../dev-loop/references/quality-contract.md` inteiro no planejamento e mantenha o contrato
aprovado à vista durante a implementação. Em software, o gate usa os mesmos IDs, perfis,
`qualityExecutions`, `qualityInventory` e `qualityReview` do Loop, com declaração de
**autorrevisão, não independente**. Em SPEC-lite registre evidência pela régua do artefato.

Execute `inspecionar-git.mjs quality <paths-json> [base [pendenciasPath]]` e preserve o JSON literal, sem
filtrar a saída à mão. O último argumento é só o arquivo de pendências resolvido; use `HEAD` quando não
houver base explícita. Quando ele pode ser passado, o que o script recusa e como registrar symlink, arquivo
binário ou excluído estão em [Execução e auditoria](../../dev-loop/references/quality-contract.md#execução-e-auditoria).

1. Confronte cada check com seus alvos aprovados e registre arquivo:linha e observação
   concreta; outro arquivo inventariado não cobre o alvo. Exceção de citar a SPEC exige
   fonte local autorizada, medição textual e linha existente. Para alvo textual
   intencionalmente vazio (`lines: 0`, `bytes: 0`), cite essa SPEC e declare na observação
   o vazio, sua justificativa e forma de inspeção, como para binary/deleted. Não invente
   linha no alvo nem aplique essa exceção a texto com conteúdo.
   Comandos aprovados devem rodar com alvos iguais e
   saída real, sem cache de qualidade; confronte saída e efeito, não só exit 0. Reconcilie
   arquivos tocados/novos, testes protegidos, apoio TDD e SPEC autorizados no inventário;
   extras exigem decisão de escopo, sem incluir notas privadas automaticamente.
2. Confira fontes das convenções e perfis contra a stack real. Dispensa precisa estar aprovada
   e justificada. Não instalar bibliotecas para produzir verde.
3. Reveja P1/P2: código necessário e reuso efetivamente pesquisado. P13 exige foco e clareza,
   não redução de linhas. Interfaces de uso único podem proteger fronteira e testabilidade.
4. Confira coesão e `decomposition`: arquivo tocado >400 linhas novo, que cruza o limite ou
   cresce >40 sobre a base exige decisão de extrair,
   manter com justificativa ou registrar débito fora do escopo. Evite arquivo gigante e
   divisão cega; não refatore o projeto inteiro para atender a um alerta.
5. Confira P17: testes proporcionais ao risco, oráculo independente, negativos e controles
   válidos. Para ramificações, prefira o fluxo mais legível sem criar abstração gratuita.
6. P10: dependência nova exige porquê P1–P5 falharam em SPEC/plano/ADR/PR acessível ou
   comentário útil; cite localização verificável e contexto. Nome de manifesto não basta.
   P18 não exige comentário de processo; JSDoc PT só quando útil ao contrato/manutenção.
7. P14: fora do escopo vira pendência, não diff. Problema no escopo impede declarar o gate
   satisfeito até correção e nova verificação. Exit não zero com relato completo é resultado
   funcional a corrigir/revalidar, quando essa for a causa, não evidência estrutural ausente.
   Falha de ambiente preserva parada operacional; não se corrige no código/teste.

## Registro de desvios

> O arquivo de desvios resolve pela regra única (`local_pendencias`, regra 7 do contrato da capa); use sempre o `<arquivoPendencias>` resolvido.

Se durante a implementação aparecer algo **fora do padrão** ou um **problema** (débito técnico, bug pré-existente, inconsistência): anexar ao checklist no `<arquivoPendencias>` resolvido com problema, arquivo e sugestão. Esse arquivo **não é commitado** junto da feature — **nunca incluir no `git add`**. Para garantir que nunca seja versionado por engano sem mexer no `.gitignore` do repo, pode adicioná-lo ao `.git/info/exclude` **deste repo** (com OK do usuário; não usar o gitignore global — afetaria outros repos).

**Divisão com a capa:** o arquivo de pendências resolvido é só pra **débito técnico local do repo** (código, teste frouxo, inconsistência achada de passagem). Pendência ou risco **do desafio** — algo que bloqueia gate, decisão em aberto, dependência externa, item do gate de prontidão — vai pra tabela `Pendências e riscos abertos` da capa (`desafio.md`), que é commitada e visível em qualquer máquina. Na dúvida: se perder o item trava o desafio, é na capa.

## FUPs de implementação no Log

Sem opt-in — é local e barato: o rastro da implementação vai direto para a seção `## Log de execução` do arquivo da entrega, pelas
[regras do Log](continuidade-e-retomada.md#regras-do-log-de-execução).

**Template — FUP do dev-loop** (Step 7 modo Loop, ao receber o controle de volta):

```markdown
📓 **FUP — dev-loop concluído**
- Critérios automatizados verificados: IDs e evidências. Em `VerificacaoManual`, liste cada ID pendente e sua verificação.
- Conferência do operador: `paraConferir`, `numeros`, `mutacao` e `findingsNaoBloqueantes` do relatório.
- Em todo desfecho, registre revisão do harness, versão carregada, chamadas por fase e papel, duração observada e diferença para a estimativa aprovada. Se faltar medida, identifique o campo indisponível.
- [Step 7] Verificação humana: <ID> · <verificação> · <pendente, aprovado ou reprovado> · <observação humana ou referência> · <próximo passo>.
- 🔴→🟢 TDD: <N> testes escritos no portão; <vermelho confirmado por execução independente | vermelho medido na base <baseRef> | sem vermelho, continuidade por <rebaseline | autorização de <autor> em <data>> (tdd.continuidade)> → verde final
- Vermelho medido (tdd.execucoes): <teste · critério · tipo · exit/tipoFalha · resumo, 1 linha por teste>
- Declaração do operário (tdd.declaracaoDoOperario, só quando disse não ou deixou ressalva): <problemas>
- 🔁 Iterações: <N> rodadas (<findings confirmados vs descartados>)
- 🆘 Consultas: <N> — <decisão de arquitetura em 1 linha cada, se houver>
- 📊 Diff: <arquivos tocados, +/− linhas>; baseRef: <SHA completo da origem aprovada>
- validacaoFinal: <impressao> · comandos <lista> · excluidos <lista> · excluidosNaoRastreados <lista> (o Step 8 e a próxima retomada recalculam com as duas)
```

"Vermelho confirmado" só entra quando `tdd.vermelhoConfirmado` é true. Run com `tdd.continuidade`
(rebaseline ou `autorizacoesTdd`) registra a continuidade e quem a autorizou, nunca vermelho
confirmado.

**Template — FUP de desvio/pendência** (Step 7, junto do registro no `<arquivoPendencias>` resolvido):

```markdown
⚠️ **FUP — desvio/pendência**
- Problema: <1-2 frases> (<arquivo>)
- Decisão: <corrigido agora | registrado para depois no arquivo de pendências resolvido>
```

Cada entrada é acrescentada ao `## Log de execução` na hora — vira uma entrada no log, não um comentário à parte.
