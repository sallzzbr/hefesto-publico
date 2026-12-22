---
name: dev-loop
description: >-
  Use quando já existe SPEC/plano aprovado e o usuário pede "roda o dev-loop", "implementa em
  loop", "continue o loop desta SPEC", "implementação multi-agente", "spec driven", "loop até passar", perfil
  Econômico/Balanceado/Máximo de execução ou /dev-loop. Também é usado pela skill `entregar`
  (gate de implementação, modo Loop). SOMENTE software/código: entrega não-software (dashboard,
  documento, processo, experimento, prompt) roda no modo Solo da `entregar`, nunca aqui. Não use
  para trabalho novo sem spec/plano, mudança trivial, ou pedido de multi-agente ainda sem SPEC;
  nesses casos roteie para `entregar`.
---

# Dev-Loop — harness spec-driven, multi-agente

> Paths do workspace resolvem pela regra única em
> `../descobrir/references/capa-template.md`; os literais nesta skill são ilustrativos do
> default, não hardcode.

O agente principal aplica o [sinal de continuidade](../entregar/SKILL.md#sinal-de-continuidade-do-agente-principal) na retomada, após compactação e nas mudanças de fase de entregas longas. Na SPEC avulsa, plante o registro no relatório ao iniciar.

## ⚡ Confirmação de ativação (OBRIGATÓRIO)

Primeira linha, antes de qualquer outra coisa:

```
🔁 Skill `dev-loop` ATIVADA — verificando a SPEC e a autorização de custo.
```

## O que este arquivo é (e o que ele não é mais)

Os invariantes do loop — portão TDD bloqueante, orçamento de chamadas ou limite de iterações, reforço tardio, até 2 consultas por
unidade e iteração, revisão adversarial com confirmação de findings, escalada pro humano — **vivem em
código** no harness `harness/loop.mjs` e nos agentes de papel fixo do plugin (`agents/`:
`operario` = Sonnet, `revisor` = Opus, `arquiteto` = Fable por default com fallback mecânico
pra Opus (o frontmatter fixa Opus como PISO; a promoção é override de runtime), `mecanico` =
Haiku, exclusivo dos steps mecânicos whitelisted em código no harness). Desde a v2.3 o
modelo/effort de cada step é configurável via defaults (`~/.claude/odin/defaults.md`, campos
`dev_loop_*`) dentro da whitelist da tabela `MODELOS_STEP` do script — promoção só dentro do
papel, rebaixamento só nos steps mecânicos. Este arquivo define **quando** rodar,
**como montar** a invocação e os princípios que o script aplica. Não re-implemente o loop em
prosa: invoque o harness.

**References (carregar sob demanda):** `references/quality-contract.md` (piso obrigatório do
planejamento à execução e auditoria; carregar perfis adjacentes selecionados na SPEC) · `references/spec-template.md` (formato canônico da SPEC
+ gate de prontidão) · `references/escada-ponytail.md` (FONTE ÚNICA das regras ponytail P1–P18
+ resumo do portão TDD; compartilhada com a `entregar`) · `references/protocolo-revisao-adversarial.md`
(as 3 lentes que o harness usa; leitura pra entender/ajustar) · `harness/loop.mjs` (o script —
leia o cabeçalho pra montar os args) · `../descobrir/references/contrato-de-conversa.md`
(SEMPRE que precisar de informação do humano — perfil, opt-in, escaladas: 1 pergunta por vez,
com o porquê).

## Portas de entrada (quem autora ≠ quem executa)

Com SPEC indicada ou trabalho em curso, siga a [entrada pelo meio](../entregar/references/steps-detalhados.md#entrada-pelo-meio)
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

## Princípios (o que o harness garante)

1. **A spec é o contrato** — pronto = critério verificado com evidência, não opinião.
2. **O melhor código é o que você nunca escreveu** — regras ponytail P1–P18, com enforcement em
   código no harness (`references/escada-ponytail.md`).
3. **Custo consciente, escolha humana** — a IA recomenda o menor gasto seguro; o usuário escolhe.
4. **Revisão adversarial, nunca do autor** — revisores instruídos a REFUTAR; finding plausível é
   confirmado antes de virar retrabalho; 1 revisor por vez, passadas cegas.
5. **O loop tem fim** — o controlador limita os despachos ao orçamento aprovado e decide
   [quando o Loop pode continuar](#quando-o-loop-pode-continuar).
6. **Nada antes do vermelho** — testes de **reprodução** falhando pelo motivo certo abrem o
   loop, ao lado de **controles de preservação** que já passam (portão classificado, 2.5.0; o
   tipo vem da coluna `Tipo` da SPEC, nunca do agente, desde a 2.6.0); o
   implementador não edita o teste que precisa passar. Os dois são verificados em código: o
   mecânico roda CADA teste da SPEC pelo próprio comando, de forma independente, e executa o
   script Node de hashes; a validação de cada iteração repete as duas coisas, e teste alterado,
   reprodução ainda vermelha ou controle que ficou vermelho é bloqueante automático, sem
   confirmação. Cada hash viaja com uma conferência que o controlador recalcula (desde a
   2.4.12): cópia errada do agente é erro de transporte, recolhido uma vez, e nunca conta como
   teste alterado.
7. **O operário decide o desenho interno da unidade.** Mudança de contrato, interface pública
   ou dependência exige consulta ao arquiteto (**Fable quando disponível, senão Opus**), com teto de 2 por unidade
   por iteração; consulta que revela furo na spec escala pro humano. Nunca 2 arquitetos em
   paralelo — o script tem **fila em código**: com operários paralelos, duas unidades bloqueadas
   ao mesmo tempo esperam a vez em vez de decidir arquitetura concorrentemente.

> "Arquiteto" aqui é papel de modelo dentro do loop; decisão de comportamento/spec sobe sempre
> pro **arquiteto humano**.

### Quando o Loop pode continuar

Com `orcamentoChamadas`, o controlador decide uma extensão por vez após a terceira
iteração. Não há limite fixo de iterações. Preserve a SPEC, os testes protegidos e a base
aprovada. Reaproveite a execução compatível. Nunca reinicie para renovar o saldo.

- **Progresso.** Compare testes por ID, falhas por comando, caso e evidência, e achados
  por cenários. Confira as impressões das duas últimas árvores. Na árvore nova, demonstre
  redução dos bloqueios sem introduzir outros, ou a primeira validação verde com pendência
  de revisão localizada. Reformular o relato não conta. Um ciclo A–B–A encerra.
- **Estratégia.** Após duas tentativas sem progresso, só `mudar` com uma alternativa
  inédita e verificável do arquiteto pode liberar nova tentativa. A partir da quinta
  iteração, ele avalia cada extensão em `estrategia:i<N>`. Repetir uma estratégia falha
  encerra o run. Para mudar de novo sem progresso, um revisor independente precisa aprovar
  a segunda alternativa em `parecer:i<N>` (`aprovar` booleano e `porque` fundamentado,
  de 1 a 500 caracteres). Duas estratégias novas consecutivas sem sucesso encerram o run.
  Uma mudança fora da SPEC exige decisão humana. Pare com o diagnóstico quando faltar saldo
  ou prova.
- **Poda.** Na [poda incremental](references/quality-contract.md#evolução-do-código-e-poda-incremental), a auditoria procura código morto causado pela entrega. Em `poda` registre
  `antes`, `depois` e `candidatos`. Só bloqueie após confirmação independente de que um
  símbolo privado de arquivo tocado, com unidade única na tabela, perdeu o último uso
  nesta entrega. Busque usos na base e na árvore atual, inclusive os dinâmicos.
  API pública, uso incerto ou dívida anterior ficam em `findingsNaoBloqueantes`. Só a
  unidade responsável remove o código na correção seguinte. Confira `quality.iterations[].poda`
  e `confirmations`. Mantenha validação, auditoria e revisão globais.

Com orçamento adaptativo ou `rodadasExtras` positivo, o controlador pode pedir antes de
Validar uma recoleta de escada por unidade e iteração. Confira o diff em leitura. Após
validação verde, se cada achado restante for de revisão e tiver uma única unidade na
tabela da SPEC, só as responsáveis corrigem. As verificações cobrem a entrega inteira.

Sem `orcamentoChamadas`, o limite anterior é de três iterações gerais. `rodadasExtras`
permite até duas extensões já autorizadas, com árvore inédita e menos bloqueios ou
primeira validação verde com pendência localizada. O reforço restrito de mutação não
se acumula com essas extensões. Sem progresso nesse modo, siga a ação do relatório.

## Contrato de qualidade em todos os perfis

Carregue `references/quality-contract.md` antes de formalizar a SPEC e antes de implementar.
Convenções com fonte, perfis por área e decisões de decomposição orientam o trabalho desde o
planejamento. Preflight usa `spec-ids.mjs <spec> --quality`; contrato ausente ou inválido
bloqueia antes do TDD. A seção `## Base existente` (4.0.8), quando a SPEC a traz, é a saída de
`scripts/reconhecer-base.mjs` colada sem edição: o preflight recalcula o carimbo e reprova a seção
editada, sem a linha de medição ou duplicada. Com `--origem-loop`, o SHA medido precisa coincidir
com a origem aprovada. Havendo divergência, gere a seção novamente nesse commit, confira o
impacto no plano e aprove as alterações antes de executar. SPEC sem a seção segue válida. Operários, correções e lentes recebem o contrato aprovado e recorte da
unidade, sem reabrir decisões por gosto. O portão TDD recebe as convenções do contrato. Arquivo
tocado acima de 400 linhas que é novo, cruza o limite ou cresce mais de 40 linhas sobre a base
exige `decomposition`; legado grande dentro da margem vira `quality.debitoDeTamanho`, e SPEC e
Markdown ficam fora da medição. Recorte por responsabilidade, sem divisão cega nem refatoração geral.

A validação independente retorna `qualityExecutions` dos comandos aprovados e
`qualityInventory` literal do helper `inspecionar-git.mjs quality <paths-json> [base [pendenciasPath]] [--relatados <json>]`, reconciliado com os
arquivos tocados/novos, testes protegidos, apoio TDD e SPEC já autorizados. Extras exigem
reconciliação de escopo, sem incluir notas privadas automaticamente. Quando todo problema do
inventário vem do relato do operário (arquivo em `arquivosTocados` que não existe ou é ignorado,
ou arquivo novo não relatado), o harness devolve correção ao operário (natureza `procedimento`)
em vez de `erro`, dentro do teto de iterações. Alvo `required` do contrato de qualidade ausente ou ignorado no inventário também volta como correção ao operário (origem `inventario-quality`, natureza `funcional`), sem chamar auditoria nem lentes nessa iteração; erro alheio ao relato e ao contrato continua `erro` na fase Validar. Com `core.ignoreCase=true`, relato que difere do nome do git só na caixa volta no campo `aliases` do inventário (`requested` e `path`) e o harness passa a usar o nome canônico no inventário, no relato e no diff da auditoria; `aliases` malformado é `erro` e alias de alvo do contrato não é reescrito. Em monorepo, o operário às vezes relata o caminho a partir do pacote (`src/x.ts` por `apps/app/src/x.ts`): os pedidos que vêm só do relato vão em `--relatados`, e o helper troca o pedido que o git não conhece pelo único nome do git que termina em `/<pedido>`, se esse nome está na entrega (alterado contra a base ou novo) e o pedido não existe no disco, nem ignorado. O par volta em `naRaiz` e o harness passa a usar o caminho a partir da raiz no relato, no inventário e no diff da auditoria; `naRaiz` malformado é `erro`, e o nome que já existia não rastreado antes do run não é aceito. Sem candidato único na entrega, o relato volta como correção listando os nomes da entrega que terminam no caminho relatado. Alvo do contrato, teste, apoio e SPEC nunca vão em `--relatados`. Falha do próprio inventário ou do script de hashes relatada em `falhas` não é falha de validação do projeto: o desfecho é o da evidência, e `verde=false` explicado só por ela pede uma recoleta das falhas antes de valer como verde. O argumento final é
um único arquivo de pendências resolvido; sem base explícita, passe `HEAD`. O harness só o
injeta fora de alvos, arquivos tocados/declarados, testes, apoio, SPEC e área de unidade.
O helper dispensa somente arquivo regular não rastreado ou ausente. Pendência exata regular
em HEAD ou índice segue o inventário normal, inclusive mudanças e remoções; recusa entrada
somente na base, diretório, symlink ou fuga. Flags `skip-worktree` ou `assume-unchanged` em alvos ou pendências recusam a inspeção.
Arquivos alheios marcados só passam com bytes literais, tipo e modo iguais ao índice;
ausência fora das regras sparse sem mudança base–índice é permitida, conforme `references/quality-contract.md`. Não filtre o
JSON manualmente nem dispense outros novos. Não há cache dessas
execuções nesta versão. A auditoria recebe as execuções literais, inclusive saída, e retorna
`qualityReview`, vinculando cada ID aos seus alvos aprovados; outro arquivo inventariado não
substitui o alvo. Citação excepcional da SPEC exige fonte medida como texto e linha existente.
Confira perfis, decomposição, alvo e relatório pelo conteúdo. Falta/duplicata/omissão é erro
de evidência; relato completo com exit não zero segue correção/revalidação se funcional,
ou parada operacional se ambiental. Issue semântico segue confirmação e pode ser refutado.
Não confunda schema completo com qualidade provada.
Preserve contrato, inventário, execuções, cobertura e limitações no relatório final.

Evidência com falha de formato não mata o run na primeira falha (3.0.4). A recoleta é única por campo e por chamada de origem, em chamada própria com o prefixo `recoleta:` e o que falhou no prompt, registrada em `fallbacks`.
O revisor recolhe `qualityReview` (`recoleta:quality-review:i<N>`), porque é evidência de julgamento; o operário recolhe `qualityExecutions`, `qualityInventory` e `execucoes` (`recoleta:quality-executions:i<N>`, `recoleta:quality-inventory:<tdd ou i<N>>`, `recoleta:execucoes:i<N>`), nunca o mecânico, com "só execute e copie, não edite nada".
Na segunda falha desses campos o desfecho é `erro` com `campo`, `chamada` e `recoleta` (o label), as duas mensagens em `detalhe` e `acao` que manda iniciar run novo, porque `resumeFromRunId` devolveria a mesma resposta do cache. A exceção é `execucoes`: na segunda falha a iteração leva o bloqueante de hoje (origem `portao-tdd`, natureza `evidencia`), cujo cenário cita a recoleta, e a iteração seguinte recolhe de novo.
Com orçamento adaptativo ou rodadas extras, o revisor também recebe `recoleta:escada:<unidade>:i<N>` quando falta relato consistente. Outra resposta insuficiente mantém a pendência. Confira `quality.autonomia.relatos`.
Recoleta válida não dispensa a prova: execução com `exitCode` diferente de 0, alvo `required` ausente, reprodução vermelha e dependência nova sem justificativa seguem como antes. Erro que o próprio script do inventário reporta (recusa global, ou erro de caminho que não é do relato nem do contrato) não dispara recoleta e continua `erro` na fase Validar com o diagnóstico do script. Nota do agente no inventário dispara a recoleta (3.1.1): entrada de `uninspected` que não é caminho, ou erro que não começa por `<caminho>: ` de um caminho de `uninspected` fora da recusa global; o pedido manda copiar as duas listas como o script as emite e deixa os checks `review` fora do inventário.

Na Spec, uma transcrição inicial inválida mantém o portão fechado e a recuperação do stdout cabe ao executor principal. Essa fase usa o UUID do pedido no comando de inventário. O inventário também é medido cedo: `spec:inventario` roda depois de `spec:validar` e antes de `tdd:portao`, com os alvos `required` e a SPEC; `tdd:inventario` roda depois de `tdd:vermelho` e antes de qualquer implementação, com testes e apoio, e não roda quando a SPEC não tem teste executável.
Filtro ativo sobre arquivo rastreado (driver `clean` ou `process`, como os dois que o Git LFS configura; a ação manda achar o nome com `git check-attr filter` e desligar os dois), flag `skip-worktree` ou `assume-unchanged`, índice unmerged e SPEC ausente ou ignorada bloqueiam antes da implementação, na fase Spec ou TDD, com o diagnóstico do script e ação que manda corrigir o clone e iniciar run novo.
Alvo ou arquivo alterado contra a base com mais de 400 linhas que seja novo, cruze o limite ou cresça mais de 40 linhas sobre a base (`baseLines` do inventário), sem entrada em `decomposition`, também bloqueia nessas fases (na Spec vale para todo arquivo do inventário; depois do portão, para testes e apoio), com o arquivo, a contagem e as linhas na base no `detalhe`. A SPEC e os arquivos Markdown não entram nessa medição. Um alvo que ainda será criado pode estar ausente. Um rascunho não rastreado pode ficar na worktree se o inventário conseguir medi-lo. Se a leitura for recusada ou o arquivo mudar durante a medição, a saída identifica o caminho e o erro. Preserve o arquivo, combine com o dono o acesso de leitura ou um momento estável para a medição e siga a ação do terminal.
O controlador compara as impressões de `untrackedHashes` dos extras presentes na Spec que reaparecem na validação. Duas impressões iguais dispensam apenas o extra fora do pedido e sem erro. Se os bytes mudaram, o operário recebe o caminho para reconciliar autoria e escopo. Arquivo novo omitido continua exigindo declaração. Uma impressão atual ausente tem recoleta única. Se faltar a impressão inicial de um recibo antigo, preserve a worktree e confira o arquivo com o dono. Em árvore grande a saída vem compacta (`omitidos`, `extrasIniciais`, `preexistentes`), com as impressões dos extras num registro no diretório temporário: conserve-o até o fim do run e copie esses campos como vierem.
Na validação, arquivo de produção acima de 400 linhas que exija decisão pela mesma regra e não a tenha em `decomposition` volta como correção ao operário (origem `inventario-quality`, natureza `qualidade`), sem `erro`; teste ou apoio com hash do portão nessa situação bloqueia na fase Validar, porque ninguém no loop pode editá-los.
Teste ou apoio protegido que sumiu depois do portão (hash `ausente`) volta como `testes-intactos` ou `apoio-intacto` antes da auditoria, mandando restaurar o arquivo, mesmo quando o contrato o cita num check `required`.

Ausências sparse elegíveis usam um único lote NUL de membership; fallback prepara regras
e configuração uma vez por inventário, sem cache persistente. Symlink interno válido para
arquivo regular é objeto `symlink`, com zero linhas e bytes positivos de `readlink`, sem
ler conteúdo do alvo. No diff, novo link declarado usa `{path,type:"symlink",targetBase64}`.
Registre classificação, destino literal observado (ou bytes escapados/hex identificados),
resolução interna, limitação e inspeção na SPEC local inventariada. Evidência nontext cita
essa linha real da SPEC; nunca uma linha inventada no link. Links externos, dangling,
diretórios, tipos especiais e pendência-link continuam recusados.


## 🪜 Regras ponytail (P1–P18) e portão TDD

Fonte única em `references/escada-ponytail.md`: a escada **P1–P7** ("The best code is the code
you never wrote"), o inegociável **P8** (lazy, not negligent), o peso do diff (**P10–P14**) e o
resumo do portão TDD. **Cite pelo número** — a `entregar` usa a mesma reference; não duplique as
regras aqui nem lá.

Parte disso é mecânica, não conselho: o harness faz o operário **relatar em que degrau parou**
para cada coisa que criou, roda uma **auditoria ponytail** do diff em toda iteração (todos os
perfis) e trata **dependência nova sem justificativa durável verificável (P10)** como
bloqueante (natureza `dependencia`). A auditoria cita fonte em SPEC/plano/ADR/PR acessível
ou comentário útil, com arquivo:linha ou URL com âncora e contexto do porquê P1–P5 falharam.
Booleano ou nome de manifesto não bastam; não é obrigatório comentar o processo no código.
Duplicação e abstração sem responsabilidade útil seguem confirmação antes de retrabalho.
A contagem de chamadores sustenta uma alegação factual, não um juízo de arquitetura:
interfaces de uso único podem proteger fronteira e testabilidade. Busque chamadores reais
(testes, reexports e imports dinâmicos incluídos) e registre comando/contagem em `buscaChamadores`.
A
mesma regra vale para as lentes: afirmação sobre uso, chamadores ou impacto restrito ("nenhum
chamador", "afeta só Y") só entra como `confirmado` com a busca executada citada no cenário;
sem ela, é `plausivel`, e o confirmador de finding de lente reconta antes de virar retrabalho
(contagem que não bate refuta). O `porque` da confirmação de R1/R2 não vai ao relatório: a
busca força a conferência, não vira evidência gravada. Como a severidade desses sinais nasce de uma constante do script e nenhum
revisor a classificou, o confirmador responde duas perguntas em campos separados (desde a
2.4.12): `real` (o fato existe?) e `bloqueante` (viola critério de aceite, quebra em cenário
real ou toca segurança?). Real e bloqueante vira retrabalho; real e não bloqueante vira
pendência, registrada com o veredito em `ponytail.duplicacoesEAbstracoes` (`confirmado: true`,
`severidade: "nao-bloqueante"`). Para R1/R2 a severidade é da lente. Para cada bloqueante de R3, inclusive se a lente
declarou `confirmado`, outro revisor verifica o fato e o impacto no diff antes de decidir
retrabalho. O veredito fica em `quality.iterations[].confirmations`.
Origem e roteamento do finding de lente são do controlador (2.6.0): ele copia só os campos do
schema da revisão (`arquivo`, `linha`, `resumo`, `cenario`, `severidade`, `confianca`) e fixa
`origem: "lente"`, `natureza: "revisao"` e a lente despachada. Campos extras enviados pela
lente são descartados. A chamada emitida pelo controlador determina o tipo de veredito.
Para o mesmo arquivo, alegação e cenário, o veredito é reaproveitado: refutação ou "real, não
bloqueante" não pagam novo confirmador, mas um sinal confirmado como bloqueante continua
bloqueante enquanto a auditoria atual o apontar. Se o cenário mudar, exige novo veredito; se o
sinal desaparecer da auditoria atual, deixa de bloquear. O cache não verifica mudança de
código por si só.

**Teste da SPEC é congelado dentro do loop.** Um sinal da auditoria de duplicação ou
abstração em teste da SPEC é registrado em `ponytail.pendenciasEmTestesDaSpec`. Um achado
bloqueante de lente em um teste da SPEC exige confirmação independente, inclusive quando a
lente o marcou como confirmado. Para um defeito real e bloqueante, o confirmador explica a
evidência em `porque` e informa se a correção cabe sem editar o teste
(`corrigivelSemEditarTeste`). Quando a correção cabe em produção, o operário recebe o
bloqueante na rodada seguinte. Se for preciso emendar o teste, o controlador escala na
própria iteração e registra o caso, os critérios, o hash congelado e o veredito. Preserve
a implementação e, com a emenda autorizada pelo dono, inicie um run novo com a mesma
`baseRef` aprovada e `vermelhoNaBase: true`. O portão mede novamente o vermelho em uma
cópia da base.

O **relato de escada** também é cobrado em código: unidade que fecha tocando arquivos com
`escada` ainda vazia **e sem `semCriacao: true`** após eventual recoleta vira bloqueante na auditoria (natureza
`procedimento`). `semCriacao` é a declaração de quem só modificou o que existia (linha, texto,
comando, configuração) sem criar função, arquivo ou dependência: até a 2.5.0 o prompt mandava
`escada: []` nesse caso e o código bloqueava a mesma resposta, e a unidade ficava presa até o
teto. A declaração não é passe livre: a auditoria confronta o diff acumulado com **todas** as
escadas declaradas no run (de qualquer iteração, inclusive das unidades com `semCriacao`) e lista
em `criacoesSemRelato` a função, o arquivo ou a dependência criada que não aparece em nenhuma; cada
item vira sinal `P1-P7` plausível, de natureza `procedimento`, julgado pelo confirmador (que recebe
a escada acumulada). Os testes da SPEC nascem no portão e ficam fora desse confronto. E **auditoria, lente de revisão ou confirmador de
finding que não retornam abortam o run** (`status: "erro"`, reinvocável com `resumeFromRunId`)
em vez de virar "nada encontrado" — senão bastaria uma lente falhar no perfil econômico para o
run fechar verde sem nenhuma revisão adversarial, ou um confirmador falhar para um bloqueante
plausível sumir em silêncio. Portão que falha aberto não é portão (endurecido na 2.3.1, após
revisão adversarial externa).

Duas ressalvas que o código impõe e a prosa não deve esconder:
- A auditoria enxerga o **diff acumulado**, não o da iteração: contra a `baseRef` aprovada, incluindo os commits da entrega. Não há recorte por
  iteração. Por isso ela deduplica achados entre iterações, e `linhasAdicionadasAcumuladas` é
  acumulado: não leia como "cresceu tanto nesta rodada". A auditoria também reporta `linhasRemovidasAcumuladas`: entrega que só remove código (0 adicionadas e mais de 0 removidas) não é auditoria cega, e o relatório registra as linhas removidas.
- **P14 tem uma porta lateral:** a rota mecânica nunca transforma fora-de-escopo em retrabalho,
  mas no perfil Máximo a lente R3 revisa o mesmo diff e *pode* reportar o mesmo trecho como
  bloqueante por P1. Se isso acontecer, é julgamento adversarial legítimo — não um bug.

## 🔴 Portão TDD: reprodução, preservação e exceções (2.5.0, 2.6.0)

O portão antigo exigia que **todo** teste novo falhasse, e travou um caso real com 4 regressões
vermelhas e 6 controles verdes. O contrato agora separa três coisas, cada uma ligada a um
critério e a um motivo:

- **Teste de reprodução**: prova o comportamento pedido; falha antes por asserção, passa depois.
- **Controle de preservação**: protege comportamento que já existe; pode nascer verde e precisa
  continuar verde.
- As **verificações complementares** (lint, preview, revisão) têm lista própria e nunca contam
  como teste.

**O tipo do critério vem da coluna `Tipo` da SPEC** (`references/spec-template.md`), que o
`scripts/spec-ids.mjs` extrai junto com os IDs; coluna ausente ou célula vazia é reprodução, e o
sufixo `(R)`/`(P)` no texto do critério não é lido. O operário classifica cada teste, mas não
reclassifica o critério: critério de reprodução cujos testes não têm nenhuma reprodução, ou
critério de preservação com teste de reprodução, exige conferir a declaração. Se a coluna permite
identificar exatamente os testes cujo rótulo diverge, um revisor confere os testes existentes em leitura
uma vez. Só o tipo desses testes pode ser corrigido. Divergência ambígua, persistente ou sem retorno
bloqueia com `tipo-divergente` antes da medição. Após uma correção, o mecânico ainda executa cada
comando original e confere os hashes. Mudar o `Tipo` é decisão do dono na SPEC (Step 4c da `entregar`), num run novo. Controle
extra dentro de um critério de reprodução é aceito.

Declare o arquivo como argumento literal do runner. O portão reconhece caminhos entre aspas, `./`, seletores `::` do pytest e scripts executados diretamente por Node, Python, Ruby, Perl, PHP, sh, bash ou tsx. Em Jest, inclusive com ESM, usa `--runTestsByPath`. Em monorepo pnpm com o runner instalado só no pacote, o comando roda dentro dele com `pnpm -C <dir> exec <runner>` (ou `--dir <dir>`, `--dir=<dir>`) e o alvo relativo ao pacote, como o runner o resolve: `pnpm -C apps/app exec jest src/x.test.ts -t caso` protege `apps/app/src/x.test.ts`. O diretório é relativo à raiz, sem `..`, `.git`, `:`, `\` ou glob, e só pode aparecer uma vez. O `--filter` é recusado porque o nome do pacote não fixa o diretório. Em Bun usa o caminho com `./`. RSpec admite `:linha`. Em Mocha, Vitest e pytest confere os arquivos e casos registrados pelo runner. No pytest, isso inclui a seleção ampliada por configuração do projeto. O mecânico devolve o `exitCode` literal dos medidores com recibo e do unittest. Em Vitest e pytest, 85 indica que o arquivo identificado falhou ao carregar antes dos casos. Copie a mensagem e o módulo ausente quando aplicável a `vermelhoNaBase`. Em Mutar isso invalida a medição. O código 86 indica seleção sem comprovação. Se o Mocha falhar antes de gerar o recibo, preserve o diagnóstico e trate a medição como inválida. Se o filtro atingir mais de um arquivo, restrinja a seleção. Para unittest confere a origem do módulo dentro do processo do runner. Em `tdd.execucoes` e nos reforços, `comando` conserva a declaração e `comandoMedido`, quando presente, identifica a execução conferida. Para um runner ou opção cuja seleção o controlador não reconheça, o relatório pede um comando verificável. Um filtro pode selecionar o caso dentro do arquivo. Valores de opções não identificam o arquivo executado.

Para um caso de unittest declarado por módulo, o revisor pode confirmar uma vez a forma que cita o arquivo protegido e isola a mesma classe e método. O mecânico executa o comando confirmado com `-v` e conserva em `resultadoUnittest` a identificação do método executado e seu resultado, incluindo as linhas de subteste ou descrição quando houver. A mensagem de falha observada entra em `resumo` para comparação com a saída do validador. Se o vínculo for ambíguo, o portão informa qual declaração precisa de correção. Depois da implementação, uma contagem incompatível ou um resultado que não identifica o método bloqueia o verde. Preserve o código e o teste enquanto a validação confere o caso executado.

Quando o recibo da worktree traz execução ausente ou duplicada, siga o pedido do controlador. Meça a impressão da worktree antes do primeiro comando e após o último, tanto na medição original quanto na complementar. Na complementar, execute somente os IDs solicitados e devolva a saída de cada comando, os hashes e ambas as impressões. O controlador conserva as medições válidas e verifica se o estado permite combiná-las. Se a execução independente continuar incompleta, consulte os comandos, os resultados recebidos e os IDs pendentes em `medicaoParcial` antes de iniciar um run novo. Em uma cópia descartável, use a mesma `baseRef` e `vermelhoNaBase`. Divergência entre resultados, arquivo protegido alterado e controle vermelho exigem resolver a causa indicada no relatório.

Cada teste traz o **comando que roda só ele**: uma linha, sem crase, citando o próprio arquivo do
teste (o que recebe hash; com `pnpm -C <dir>`, pelo caminho relativo ao pacote) e diferente do comando de qualquer outro teste. Em arquivo dividido por
mais de um teste, o comando precisa isolar o caso (filtro pelo nome): comandos que só diferem por
`./` no path ou por espaços contam como repetidos, e controle vermelho num arquivo que ele divide
com uma reprodução manda conferir primeiro se o comando isola o caso. O mecânico executa um
por vez, declara em `casosPrevistos` os nomes completos (incluindo parâmetros), entrega em `resultadosDosCasos` o nome e o desfecho de cada caso observado no runner e informa exit, tipo de falha e quantos `casos` o comando executou; sair 0 sem executar
caso nenhum (filtro que não casa) não é verde. O controlador classifica, em código: **evidência inválida** (erro de import, salvo o módulo que a entrega cria descrito abaixo, sintaxe ou infraestrutura, ou
resultado incoerente) e **controle vermelho** antes da implementação bloqueiam sem exceção
possível; **ausência de vermelho** (reprodução que nasce verde, ou suíte só com controles)
bloqueia, salvo rebaseline ou autorização. Sem nenhum vermelho válido na suíte, todo critério com
teste precisa de cobertura, inclusive os só de controle. Suíte mista com reprodução vermelha e
controles verdes abre o portão. Depois da implementação, reprodução vermelha e controle vermelho são bloqueantes
automáticos, e `verde` declarado sem uma execução por teste não fecha.

**Módulo que a entrega cria** (4.0.3, issue 231; estende a decisão do dono de 2026-11-02 ao portão
na worktree). A reprodução que falha porque o próprio arquivo de teste importa um módulo que ainda
não existe é o comportamento ausente, não infraestrutura quebrada. Ela conta como vermelho válido
quando todas as condições abaixo valem:
- o arquivo falhou na carga, sem executar nenhum caso (`casos` 0);
- a SPEC tem a tabela Unidades de trabalho no formato do template, porque os arquivos das unidades
  precisam vir do script, não do resumo do agente;
- o import é do próprio arquivo de teste e resolve para um caminho dentro do workspace, fora de
  `node_modules`:
  - é relativo (`'../constants'`, `'./..'`), resolvido a partir do arquivo de teste;
  - ou é o caminho absoluto que o Node ESM relata no erro;
- um dos caminhos candidatos está na coluna Arquivos/área de uma unidade, como arquivo explícito ou
  dentro de pasta declarada:
  - candidatos: o caminho, com `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.mts`, `.cts`,
    `.json` e as variantes `.ios`, `.android`, `.native`, `.web`, e `index.*` do diretório;
  - candidato que é teste, apoio, SPEC ou pendências recusa o import;
- nenhum candidato existe na base nem na worktree:
  - o próprio caminho pode ser diretório;
  - pai que é link para fora do workspace não conta como ausente.

O mecânico relata em `moduloAusente` o especificador como aparece no erro. O controlador não usa
esse relato como prova. Ele pede `scripts/modulo-ausente.mjs --compacto <baseRef> <teste> '<comando>'`, que:
- roda o comando de novo;
- lê o erro de módulo ausente na saída do runner: Jest, ts-jest (TS2307), Vite/Vitest (inclusive
  vite-node) e Node ESM e CJS, também sob `node --test`;
- resolve o caminho e mede cada candidato no fs e na base (git);
- com `--compacto`, a forma que o harness pede desde a 4.0.4, devolve um JSON de uma linha só com o
  que o controlador confere, com conferência CRC-32:
  - `alvo`: CRC-32 de base, teste e comando, que o controlador recalcula;
  - `exitCode` e `modulosNaSaida`, o número de erros de módulo distintos na saída;
  - até 5 módulos, cada um com: especificador, tipo, caminho resolvido, se o importador é o próprio teste,
    `candidatos` (CRC-32 da lista de candidatos medida, que o controlador recalcula do caminho
    resolvido) e `presentes`, só os candidatos que não estão ausentes na worktree e na base;
  - o importador só aparece quando não é o próprio teste, cortado em 120 caracteres.

A forma completa, com os uns 45 candidatos de cada módulo, tinha uns 6 KB por teste. Com 28
reproduções, a transcrição do mecânico não passou no parse da saída estruturada. A compacta fica em
cerca de 250 bytes por teste no caso comum e tem teto: não cresce com o comando nem com o volume da
saída do runner. Teste com mais de 5 erros de módulo distintos é recusado, porque os que não cabem
não são conferidos. Medição faltando para um teste, CRC errado ou candidato fora da lista calculada
continuam recusados.

Risco conhecido das outras transcrições do portão: `execucoes` e `resultadosDosCasos` crescem com o
número de testes e de casos, não com a saída do runner. O `resumo` é texto do mecânico, sem limite.
Elas não têm forma compacta nem CRC. Uma suíte com centenas de casos nomeados pode chegar ao tamanho
que derrubou a transcrição do módulo ausente. Se isso acontecer, a defesa é a medição complementar
única dos testes que faltaram (`recoleta:execucoes:tdd`); sem ela, o portão bloqueia em vez de aceitar
evidência parcial.

A impressão da worktree antes e depois dessa execução precisa ser a da medição do portão. O
controlador recalcula a resolução e os candidatos e confere as unidades. Se a saída tiver vários
erros de módulo, todos precisam passar.

Continuam evidência inválida, com o motivo no relatório (`tdd.execucoes[].conferenciaDoModulo`):
- import de módulo existente que falha;
- pacote externo, inclusive arquivo dentro de `node_modules`;
- alias de import não declarado em `importAliases` do contrato de qualidade, ou declarado e não conferido pelo script na fonte da base (`aliasRecusado` traz o motivo);
- módulo fora das unidades;
- caminho que escapa do workspace;
- import feito por outro arquivo;
- `moduloAusente` que não bate com o erro medido;
- mais de 5 erros de módulo distintos na mesma saída;
- falha com casos executados;
- erro de sintaxe;
- qualquer outra infra;
- controle de preservação que falha por import.

Na validação, depois da implementação, o mesmo teste precisa sair verde por execução real: import
ausente ali continua erro. Por isso o teste importa o módulo direto. O helper que converte "módulo
ausente" em asserção ficou desnecessário, esconde a falha real e não deve ser usado.

**Exemplo:** a unidade declara `apps/app/src/features/x/` e o teste
`apps/app/src/features/x/__tests__/y.test.ts` faz `import { LIMITE } from '../constants'`. O Jest
(`pnpm -C apps/app exec jest src/features/x/__tests__/y.test.ts`) falha na carga com
`Cannot find module '../constants' from 'src/features/x/__tests__/y.test.ts'`. O caminho resolve
para `apps/app/src/features/x/constants`, e `constants.ts` cai na pasta declarada sem existir na
base nem na worktree: vermelho válido.

**Alias de import (4.0.5):** a SPEC declara em `importAliases` do contrato de qualidade
(`{"prefix": "~/", "target": "apps/app/src", "source": "apps/app/tsconfig.json"}`). O harness
passa a lista em `--aliases`, e o script confere na base, sem executar código, que a fonte leva o
prefixo ao destino (tsconfig/jsconfig `paths`, Jest `moduleNameMapper` em JSON ou module-resolver
em Babel JSON; detalhes em `references/quality-contract.md`). Conferido, `~/features/x/constants`
resolve como o relativo e passa pelas mesmas regras. Com `moduleNameMapper`, o Jest relata
`Could not locate module X mapped as: <caminho>`, e o caminho mapeado precisa ser o que a
declaração dá. Em tsconfig e jsconfig, o portão confere o destino efetivo de cada import.
Uma chave exata ou um curinga mais específico pode mudar o destino indicado pelo prefixo.
Destino absoluto, ambíguo ou divergente invalida a evidência. Config em JS (`jest.config.js`) não é lida: declare a fonte JSON com o mesmo mapa,
em geral o `tsconfig.json` do pacote. O alvo compacto amarra também a lista declarada.

**Limitações conhecidas:**
- alias só em config JSON estática; config em JS (`babel.config.js`, `jest.config.js`) e `extends` do tsconfig não são lidos;
- o mapa conferido e o teste verde não garantem que a aplicação carregue o alias. Se o código
  de produção passar a usá-lo, siga a orientação de **Aliases em runtime** no contrato de qualidade.
- módulo Python (`ModuleNotFoundError`) não é resolvido.

**O "não" do operário** (`vermelhoConfirmado: false`) não dispensa a medição: com testes escritos,
a execução independente roda antes, e os bloqueios medidos (`evidencia-invalida`,
`controle-vermelho`, `sem-vermelho`, `tipo-divergente`, `implementacao-preexistente`) têm
precedência e levam as ressalvas do operário no detalhe. Se a medição não acha violação que
explique o "não", o portão sai `nao-confirmado` com `tdd` (o vermelho foi medido e a divergência
está no relato, que o detalhe separa). Sem teste nenhum para medir, também sai `nao-confirmado`,
sem medição e sem `tdd`. Com `autorizacoesTdd` ou
`rebaselineTdd`, o prompt do portão lista os critérios cobertos e o "não" julga só os de fora:
critério com teste fora do escopo coberto continua bloqueando. Com `vermelhoNaBase`, as reproduções
já passam na worktree e o prompt do portão define `vermelhoConfirmado` uma vez só: `true` quando os
testes estão prontos e cobrem os critérios. O "não" nesse modo diz que não estão e também bloqueia
com `nao-confirmado` depois da medição, porque o vermelho na cópia da base (inclusive o import de
módulo que a entrega cria) não mostra se o teste cobre o critério. Operário que diz "não há vermelho"
enquanto a medição deu vermelho, ou o contrário, se reconcilia rodando o comando de novo antes de
cortar, reescrever ou pedir autorização.

**Implementação anterior ao portão.** O mecânico também lista os arquivos alterados
(`inspecionar-git.mjs alteracoes <baseRef>`). O que mudou fora dos testes da SPEC, do `apoio`
declarado, do arquivo da SPEC e do `pendenciasPath` (este só quando a base não o tem) vai para `tdd.implementacaoPreexistente`
(`detectada`, `comparadoCom`, `arquivos`). Reprodução verde com implementação detectada bloqueia
com `implementacao-preexistente`: **não reverta**, siga pela retomada abaixo. Sem detecção, o
motivo é `sem-vermelho` (critério já atendido ou teste inútil). A detecção inclui a implementação já commitada na branch. O `apoio` (array `apoio` no retorno do portão) são os
helpers e fixtures que o portão criou ou editou fora da lista de testes da SPEC: não contam como
implementação, mas o apoio do portão é protegido por hash como os testes (o hash entra na base medida e é conferido a cada validação). Apoio alterado depois do portão vira bloqueante automático (origem `apoio-intacto`, natureza `integridade-do-apoio`), sem chamar o confirmador. Apoio declarado com barra final (pasta) ou com hash `ausente` ou `nao-regular` bloqueia o portão, nomeando o caminho. Apoio declarado num arquivo de unidade de trabalho bloqueia
antes da medição. Em retomada com `vermelhoNaBase` ou `rebaselineTdd`, o controlador oferece uma
recoleta em leitura de `apoio`, preservando todos os helpers e fixtures fora das unidades. O revisor
confere a atribuição na SPEC. Se a declaração continuar incompatível, o erro identifica os caminhos.

**Exceção humana (`autorizacoesTdd`).** Só o dono autoriza continuar sem vermelho, e só para
ausência de vermelho. Antes de pedir a decisão, explique ao dono a diferença entre reprodução e
preservação e mostre o que foi medido (uma pergunta, com o porquê, pelo contrato de conversa).
Com o sim, registre a autorização no Log da entrega (entrada nova
`[Step N] [autorização] <data> · <autor> · <ação> · <escopo> · <citação>`, com a frase do dono
literal; regra 8 do contrato de conversa) e passe-a nos args de um **run novo**:
`{ criterios: [IDs do escopo], evidencia, autorizadoPor, registradaEm, autorizacao, motivo? }`.
`autorizacao` é a citação literal do dono, copiada do Log; sem ela não há exceção. O harness
confere presença e forma, não autenticidade: paráfrase ou frase do agente é fabricação, não
autorização. Autorização da 2.5.0 registrada sem citação: pergunte uma vez, dizendo por quê;
nunca reconstrua a frase. A exceção exige perfil `maximo` (decisão do dono, 2026-11-02): as três
lentes compensam a continuidade sem vermelho, e `autorizacoesTdd` com qualquer item num perfil
efetivo diferente de `maximo` termina como erro na fase `Args`, antes de qualquer agente, com a
ação de reinvocar em run novo com perfil `maximo`. No Solo da `entregar` não há exceção: a entrega
que quer seguir sem vermelho passa para cá, em run novo no perfil `maximo` (decisão do dono,
2026-11-03; regra canônica em `references/escada-ponytail.md`). Quando a entrega passa para cá com
fases já implementadas no Solo, elas contam como implementação anterior: o run leva `baseRef` +
`vermelhoNaBase: true`, e `autorizacoesTdd` cobre só os critérios sem vermelho (sem isso, o portão
bloqueia com `implementacao-preexistente`). `rebaselineTdd` não exige perfil Máximo.
Campo desconhecido em `autorizacoesTdd` ou `rebaselineTdd` também é erro de `Args`. Autorização
já registrada no Log para o mesmo escopo, a mesma evidência e a mesma entrega é repassada ao run
novo sem nova pergunta. Sem autorização registrada, o harness não presume exceção, nem de prosa,
nem de `problemas` do operário. Nada se edita no controlador nem no estado. O relatório mantém
`vermelhoConfirmado` como foi medido (`false`) e as violações originais, e acrescenta
`tdd.continuidade` (com a `autorizacao` ecoada); a autorização não altera relatório anterior: o
run bloqueado continua bloqueado no Log.

**Retomada tardia: vermelho medido na base (`baseRef` + `vermelhoNaBase`).** Se a implementação
já existe na worktree quando o portão reabre, **nunca reverta** (nem stash) para fabricar vermelho.
O caminho preferido é um run novo com `baseRef` (o SHA completo da origem aprovada,
conferido pelo [protocolo da base do Loop](../entregar/references/steps-detalhados.md#base-da-entrega-no-loop) e gravado no Log) e
`vermelhoNaBase: true` (usa a origem conferida). O prompt do portão diz que a
implementação já existe e que as reproduções vão passar na worktree; o mecânico cria uma cópia
descartável da base fora do workspace com
`node "<scriptsDir>/copia-base.mjs" criar <baseRef> '<testes da SPEC em JSON>' --apoio '<apoio em JSON>'`
(`--vincular` para diretórios de dependência, `--pai` para o diretório pai da cópia), roda cada teste
com o mesmo `comando` dentro dela e remove a cópia (`copia-base.mjs remover <dir>`). A identidade
da cópia é conferida antes de qualquer bloqueio do portão, e o que não confere é erro na fase TDD
(run novo, worktree intacta): o vermelho, ou a falta dele, medido em outra cópia não vale como
medido na base. Os hashes de todos os testes na cópia precisam ser iguais aos da worktree. Copie
`copiaBase.dir` e `copiaBase.hashesDosTestes` da saída de `copia-base.mjs criar`, que contém os testes da SPEC.
O argumento `--recibo original` grava o mesmo stdout em `<dir>.recibo.json` antes dos testes. O arquivo fica ao lado da cópia e sobrevive à remoção. Conserve-o até encerrar o run; depois pode ser descartado com os temporários da entrega. Se o mapa vier ilegível ou incompleto, o revisor
pode transcrever uma vez os três campos `dir`, `sha` e `hashesDosTestes` daquela saída em leitura.
Sem o registro da cópia que executou o vermelho, a retomada termina por falta de prova. SHA ou hash
conferido divergente encerra o portão imediatamente.
O campo externo `hashesDosTestes` vem de `hashes-testes.mjs` e inclui o apoio protegido. Se a
transcrição da cópia repetir um hash desse apoio, ele precisa coincidir com a medição da worktree. `alteracoes`
precisa ter medido a mesma base (`comparadoCom` igual à `baseRef`). O sha da cópia
(`copiaBase.sha`) e o sha que `alteracoes` resolveu, quando ele existe, precisam ser iguais à
`baseRef`, sem diferença de caixa: os helpers devolvem minúsculas, e os comandos levam a `baseRef`
já normalizada. Como a `baseRef` é sempre o SHA completo, a cópia confere mesmo quando
`alteracoes` vem sem sha ou com erro. SHA de tag anotada o git resolve para o commit, e a cópia
não confere: passe o SHA do commit, de `git rev-parse --verify '<ref>^{commit}'`.
Reprodução vermelha por asserção na base é vermelho válido, sem continuidade.
Na cópia, teste que falha por import de um módulo **criado pela entrega** (aparece como adicionado
em `inspecionar-git.mjs alteracoes` contra a base) conta como vermelho válido: é o comportamento
ausente; qualquer outro erro de import, sintaxe ou infraestrutura continua evidência inválida. No
portão na worktree, a mesma regra é medida por `modulo-ausente.mjs` (seção do portão acima).
Teste que passa também na base não reproduz nada (teste inútil): bloqueia, e no modo base
`rebaselineTdd` não o cobre (a premissa de implementação anterior é falsa na base); só
`autorizacoesTdd`. O relatório registra `tdd.modo`, `tdd.baseRef` e `tdd.copia` (`sha`,
`vinculados`, `removida`).

**Retomada tardia quando a base não pode ser medida (`rebaselineTdd`).** Reinvoque em run novo com
`rebaselineTdd: { criteriosAprovados: [IDs da SPEC aprovada], motivo, autorizadoPor,
registradaEm, validacaoAnterior? }`, com `autorizadoPor` e `registradaEm` de quem aprovou de fato (copiados do Log):
reprodução já verde num critério aprovado vira implementação anterior
**declarada** no relatório (`tdd.continuidade.rebaseline.implementacaoAnterior`, com a evidência
do git quando houver), controle verde
de critério aprovado numa suíte toda verde fica coberto (`criteriosCobertos`), a worktree é
preservada e os hashes da base são coletados de novo; critério fora dos aprovados continua
bloqueando. Para não repetir a suíte longa sem mudança, passe também `validacaoAnterior` (o
`validacaoFinal` do relatório verde anterior, inteiro): a cada iteração o mecânico mede a árvore com
`hashes-testes.mjs --impressao '<excluídos do diff>' '<excluídos só dos não rastreados>'`; impressão igual e conferida, mesmos comandos e validação
anterior verde = as validações longas não rodam de novo (registro em `validacoesReaproveitadas`);
os testes da SPEC rodam sempre. Qualquer dúvida na impressão executa tudo.

**O que a impressão cobre.** Ela deixa de fora, porque o fluxo grava neles depois da validação, o
arquivo da SPEC (`specPath`, que recebe o Log e o relatório), excluído do diff e dos não
rastreados, e o `pendenciasPath`, excluído só da lista de não rastreados. O arquivo de pendências
nunca é commitado: pendências rastreadas (HEAD ou índice), symlink ou diretório fazem o script
recusar a impressão, e aí não há reuso. Antes, um `pendenciasPath` que apontava para código
rastreado (unidade com área de diretório, módulo fora das unidades) escondia o código e a
validação longa era reaproveitada sobre ele. Excluído que é diretório também é recusado, e
`pendenciasPath` igual a um arquivo de unidade é erro na fase Spec. As listas entram no próprio
hash e voltam em `validacaoFinal.excluidos` (a do diff) e `validacaoFinal.excluidosNaoRastreados`
(a dos não rastreados). Passe o mesmo `pendenciasPath` em todos os runs da entrega: lista
diferente nunca confere. Limite dessa exclusão: se algum
comando de validação lê esses arquivos (lint de markdown, checagem de links, grep no repo), não
reaproveite. As variáveis `GIT_*_PATHSPECS` do ambiente (como `GIT_LITERAL_PATHSPECS=1`) não
desligam a exclusão: o script as retira antes de chamar o git. Arquivo novo
não rastreado entra com o tipo (arquivo, symlink) e o bit de execução, então trocar o modo de um
script novo muda a impressão. Limite que a
impressão não cobre: arquivos ignorados pelo Git e o ambiente (venv, node_modules, `.env`,
versão de ferramenta). Se algo disso mudou desde a validação anterior, não passe
`validacaoAnterior`. Submódulo, repositório aninhado ou bit `assume-unchanged`/`skip-worktree`
fazem o script recusar a impressão, e aí não há reuso. `validacaoFinal` emitido por uma revisão
anterior do harness em geral não confere com a impressão nova (lista de excluídos, tipo e modo
dos arquivos novos): roda tudo uma vez, que é a falha segura.

**O relatório `tdd`** sai em todo desfecho posterior à classificação do portão, inclusive no erro
de hashes da base, e traz: `tdd.execucoes` (o resultado medido de cada teste no portão: `teste`,
`criterio`, `tipo`, `comando`, `exitZero`, `tipoFalha`, `casos`, `casosPrevistos`, `resultadosDosCasos`, `resumo`; é o vermelho que o Log
registra, diferente de `modelos.execucoes` do bridge Codex), `tdd.declaracaoDoOperario`
(`vermelhoConfirmado` e `problemas` como o operário relatou; o `vermelhoConfirmado` do topo é o
medido) e `tdd.continuidade`. Quando a declaração diz "não" ou traz ressalva, o Log leva a
declaração e as ressalvas mesmo no relatório condensado.

## Ambiente × funcional na validação

Cada falha da validação do projeto identifica o comando executado, a saída observada em
`evidencia` e a `natureza` (`funcional`, `ambiente`, `indeterminada`). As execuções por teste têm
seu próprio `tipoFalha`. Para classificar uma falha como `ambiente`, cite a mensagem do sistema
e o recurso afetado, como o cache sem permissão, o executável ausente ou a rede indisponível.
Quando o mesmo comando da SPEC falha por infraestrutura, registre em `execucoes[].resumo` a linha de erro observada. Atribuir a falha ao ambiente exige que essa linha confirme a evidência do validador. Uma divergência segue para o operário com as duas observações.
O controlador para o run com `status: "erro"`, fase
`Validar`, `motivo: "ambiente"` quando todas as falhas da iteração são de ambiente, nenhum teste da
SPEC falhou por asserção e nenhum teste da SPEC mudou (os hashes são conferidos antes): em vez de
mandar operários mexerem em código ou teste para contornar permissão. A parada leva `historico` e
`tdd`. Falhas mistas seguem o loop, e o operário recebe nas correções a natureza de cada falha:
falha de ambiente não se corrige mudando código nem teste (vira pendência), e teste da SPEC que
falhou por infraestrutura do ambiente também não. A classificação é de modelo: só pode parar o
loop, nunca aprová-lo. Validação que declara `verde: true` e lista falha não é verde (2.6.0): o
controlador a trata como não verde (a falha segue o fluxo acima, inclusive a parada por ambiente),
loga a incoerência e marca `verdeDeclaradoComFalhas: true` no histórico da iteração; na parada
por ambiente, que sai antes de a iteração entrar no histórico, a marca fica no topo do relatório
de erro, ao lado de `motivo: "ambiente"`.

Comandos de validação são executados literalmente, num shell que não herda `export` da sessão:
para cache ou temporário graváveis, ponha a variável no próprio comando de `validacoes`
(ex.: `UV_CACHE_DIR=.cache/uv uv run pytest`), com o diretório fora da árvore ou ignorado pelo Git
(o uv grava um `.gitignore` no próprio cache; um `.cache/pip` não ignorado muda a impressão e
desliga o reuso). Mudar o comando muda `comandos`, e um `validacaoFinal` anterior deixa de ser
reaproveitado (falha segura).

Quando só o relato indica falha, cada item precisa trazer o comando de validação do projeto
executado naquela iteração, resumo e saída observada. O controlador confere a primeira resposta.
Se faltar evidência ou algum comando estiver fora da lista, o operário tem uma recoleta de
`falhas`. Uma segunda resposta inválida encerra em `erro` na mesma iteração. Se a saída documenta
uma falha e sua atribuição a ambiente é incerta, ela segue para correção como `indeterminada`.
Por exemplo, `spawn node ENOENT` identifica o executável ausente. Um `ENOENT` ao abrir um arquivo
do projeto segue para investigação. Quando já existe uma medição vermelha, ela prevalece e
relatos sem evidência ou com comando alheio ficam fora das correções.

Quando uma unidade ou consulta não retorna, o relatório
indica a chamada interrompida. Confira o diff, os artefatos e os demais ramos antes da retomada.

## Inspeção do trabalho sem escrita

Auditoria e lentes recebem o comando concreto `inspecionar-git.mjs diff <paths> <baseRef>` em
`${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/`. Execute da raiz física do workspace com
Node já disponível. A saída separa mudanças rastreadas contra a `baseRef` aprovada (campo `comparadoCom`), conteúdo staged e novos
arquivos relatados pelo operário/testes. Argumento a mais ou base inválida saem com erro. `novosNaoIncluidos` lista nomes cujo conteúdo ainda
não foi lido: confronte com a SPEC e inclua somente arquivos autorizados em nova chamada.
Resolva também `declaradosNaoInspecionados`: paths relatados ausentes/ignorados não foram lidos.
Binários exigem inspeção própria. Falha do comando bloqueia a revisão; não equivale a diff
vazio. O helper não faz staging nem escreve arquivos. Os commits da entrega entram na revisão pela `baseRef` aprovada.

O helper não prova a autorização dos paths, não detecta efeitos omitidos fora do Git e não
isola o shell. O revisor nunca corrige, encena ou limpa o índice; o passo de commit pertence
à `entregar`, que verifica todo o stage antes de prosseguir.

## Testes existentes previstos na SPEC

O preflight lê a tabela **Testes existentes que esta entrega altera** da SPEC aprovada.
O controlador executa `hashes-testes.mjs --base` para medir cada arquivo no commit-base e indica os casos à unidade
responsável. Mantenha a reprodução e seu apoio em arquivos separados do legado a editar.
A validação mede novamente os arquivos legados. O relatório registra os hashes em
`tdd.testesLegados`, junto à expectativa aprovada.

A unidade dona de cada legado sai da coluna **Arquivos/área** da tabela **Unidades de
trabalho**, lida por script no preflight (`spec-ids.mjs` devolve `unidades`), nunca do resumo do
agente que valida a SPEC. Escreva os caminhos completos entre crases; texto fora das crases é
comentário e não pode parecer caminho (com barra ou `nome.ext`). Sem nenhuma crase, cada palavra
separada por espaço, vírgula ou ponto e vírgula vira caminho, como antes. Colchetes são literais
(`app/[id].tsx`); `*`, `?` e `{}` são glob. Bloqueiam o preflight, com a unidade e o motivo: célula
vazia, crase sem par, caminho com `..`, absoluto ou glob, ID de unidade que não começa com letra
ou dígito, ID repetido, linha com outro número de colunas, separador inválido, duas colunas de
arquivos ou duas tabelas de unidades na seção (outra tabela sem `#`/ID e arquivos, como uma de
ordem, é ignorada). IDs de unidade do agente diferentes da tabela bloqueiam com `unidades-divergentes`.
SPEC legada sem a tabela no formato do template segue com a extração do agente, exceto quando
aprova testes legados (`unidades-sem-tabela`).

**Legado como prova de preservação.** Quando a única evidência de um critério de **preservação**
é o legado aprovado para ele na tabela, o portão não exige teste novo: o operário declara em
`provasLegadas[]` o critério, o path do legado, o comando que roda só esse arquivo (mesmo vínculo
de `testes[].comando`, inclusive `pnpm -C`; unittest pontilhado não é reconciliado aqui, use o
caminho do arquivo) e os nomes completos dos casos, que incluem cada caso aprovado para o critério
(o nome completo contém o da tabela). Com a coluna Caso `todos` (sozinha ou com comentário entre
parênteses, como `todos (só o setup)`), a aprovação cobre o arquivo inteiro: o comando da prova não
pode filtrar casos (`-t`, `--testNamePattern`, `-k`, `--grep`, `arquivo::caso`, `arquivo:linha` e
afins, inclusive `--config` e `--require` que podem trazer filtro) e `casosPrevistos` lista todos os
casos que o runner executar; a auditoria trata caso desligado no legado (`.skip`, `.only`, marcador
de pulo) como mudança fora da lista, porque a validação não vê caso pulado. Uma linha `todos` não convive
com caso nomeado do mesmo arquivo para o mesmo critério (`autorizacao-de-teste-legado-invalida`
na Spec). Um caso prova um só critério, e provas legadas sem nenhum
teste da SPEC não abrem o portão. A prova não é medida
no portão nem congelada: a unidade dona faz o ajuste aprovado, e a prova roda em cada validação
(`L1..Ln` em `execucoes`) e precisa sair verde, com os casos previstos; vermelha vira bloqueante
automático de origem `portao-tdd`. Critério de reprodução continua exigindo reprodução nova em
outro arquivo, legado aprovado para outro critério não serve e verificação em `complementares[]`
nunca conta. Fora disso o portão bloqueia com `prova-legada-invalida`. O relatório lista as
provas em `tdd.provasLegadas`. O legado não é congelado: o hash da base e o de cada validação
vão para o relatório, e a auditoria recebe as provas para apontar asserção removida ou
enfraquecida além do antes/depois aprovado. A fase Mutar mede só os testes da SPEC e os reforços:
mutante coberto apenas por uma prova legada sobrevive e pede reforço.

**Teste existente como controle (4.0.7).** Comportamento que a suíte já protege não pede controle
novo. O operário declara em `testes[]` um arquivo de teste que existe na base como controle de
`preservacao` do critério, com o comando que o roda e os casos que esse comando executa, sem
editar nem copiar o arquivo. Ele roda verde no portão, fica congelado por hash e roda em cada
validação como qualquer teste da SPEC. Quando a medida git que o portão já coleta
(`inspecionar-git.mjs alteracoes` contra a `baseRef`) não o lista entre os alterados nem entre os
adicionados, ele aparece com `controleLegado: true` em `tdd.preservacoes`; sem essa medida contra a
`baseRef`, nenhum controle é marcado. O arquivo continua na revisão: intacto, o diff dele é vazio.
Controle acrescentado a um teste existente ou num arquivo novo segue como antes, sem marca.

**Caso novo em teste existente (4.0.9).** Quando a convenção do repositório é um arquivo de teste
por módulo, a reprodução ou o controle novo pode ir num arquivo de teste que já existe na base e
não está na tabela de testes existentes da SPEC. O operário só acrescenta casos, e o comando do
teste novo isola os casos dele. Na execução independente do portão,
`inspecionar-git.mjs acrescimos` mede contra a `baseRef` cada teste da SPEC: se a base o tem, quantas linhas dela
faltam no arquivo atual, na mesma ordem, quantas foram acrescentadas e quais marcas de foco ou
pulo ele ganhou. CRLF, BOM, espaço no fim da linha e quebra final não contam, e uma linha de import
que só ganhou nomes vale como a da base. As marcas se ancoram nas APIs de teste (`.only`, `.skip`,
`.todo`, `.runIf`, `xit`, `fit`, opção `skip: true` logo após o nome do caso, `pytest.mark.skip`,
`skipif`, `xfail`, `pytestmark`, `importorskip`, `__test__`, `load_tests`, `skipTest` e afins, e
`def test_` repetido); `model.fit(` ou `query.skip(3)` não contam. Linha da base alterada, removida
ou reordenada, ou marca acrescentada, bloqueia com `teste-da-base-alterado`. A medida é obrigatória: ausente ou mal
transcrita (cada item traz uma conferência CRC-32 que o controlador recalcula), pede uma recoleta,
e sem ela o run termina em erro no TDD, com `campo: "acrescimos"`. Arquivo da base com ao menos
uma linha acrescentada aparece em `tdd.arquivosDaBaseComCasosNovos`; a auditoria o recebe para
apontar linha acrescentada que altere ou desligue um caso da base (no corpo dele; comentário em
bloco, string, condição ou função em volta; caso novo com o mesmo nome; setup, hook, mock ou fixture
novo), e esse apontamento escala com `teste-legado-editado-sem-aprovacao`, como edição de legado
fora da lista. Só a auditoria usa essa lista: a validação segue tratando o arquivo como teste da
SPEC. O script não prova que uma inclusão deixa os casos da base intactos: esse juízo fica com a
auditoria. Arquivo de apoio da base (`conftest.py`, setup do runner) não é medido, e um import que
o formatador quebrou em várias linhas conta como linha removida. Teste da tabela de testes existentes continua fora do portão, e a reprodução de critério
aprovado nele continua em outro arquivo.

Quando a validação observar um teste anterior incompatível com um critério aprovado,
informe o nome do caso, o path e o critério em `falhas[].testeLegado`. A saída do runner
vai em `evidencia`. O controlador confirma o arquivo na base. Um caso identificado fora
da lista escala na própria iteração com a evidência para decisão do dono. A auditoria
também escala quando identifica no diff edição de um caso legado fora da lista.

## 🧬 Fase Mutar: os testes protegem o código que a entrega escreveu (3.1.0)

Passar não prova que o teste perceberia o código mudando. O vermelho na base é uma mutação única; a fase Mutar acrescenta mutação dirigida às linhas que a entrega acrescentou.

- A fase Mutar roda nos perfis balanceado e máximo, quando a iteração fecharia verde (validação verde e nenhum bloqueante confirmado), depois da Revisar e antes do verde; no perfil econômico ela não roda, nenhuma chamada acontece e o relatório traz `mutacao.status: 'nao-medida'` com a causa "perfil economico".
- O harness pede ao mecânico (step `validar`, label `mutar:medir:i<N>`) um único comando de `scripts/mutantes.mjs medir` com a base da entrega, os excluídos (testes da SPEC, testes legados aprovados, apoio, reforços, SPEC, pendências) e os comandos dos testes da SPEC e dos reforços aceitos; como a medição leva minutos, o pedido manda rodá-lo em segundo plano e esperar o término, em vez do timeout padrão do Bash.
- O script gera mutantes só nas linhas acrescentadas dos arquivos `.js/.mjs/.cjs/.ts/.tsx/.jsx/.py` (comparação, lógicos, booleanos e retorno; nunca em comentário nem em texto entre aspas), sempre os mesmos para a mesma entrada, no máximo 20 por run: o rodízio por arquivo decide a cota de cada um e, dentro do arquivo, sai um mutante por linha, espalhado do começo ao fim (o teto que sobrar volta às outras trocas das mesmas linhas); aplica cada um numa cópia descartável da worktree, nunca nela; antes, roda um controle sem mutante.
- Cada comando recebe um prefixo de cache Python novo e descartável. Isso isola o bytecode
  do controle, dos demais mutantes e dos caches do workspace. Um comando que ignora
  `PYTHONPYCACHEPREFIX` ou carrega bytecode diretamente precisa usar isolamento próprio.
- Se o medidor sair com erro e produzir apenas stderr, copie `{ falhaDoMedidor: { exitCode, stderr } }`
  como resposta. O relatório registra a causa e a fase em `mutacao`, preserva a validação e
  mantém pendente qualquer sobrevivente real já conhecido.
- O JSON traz `arvore`, `candidatos`, `amostrados`, `linhasAcrescentadas`, `controle`, `mutantes[]`, `removida`, `worktreeIntacta` e `conferencia` (CRC-32 que o controlador recalcula); evidência que não confere tem uma recoleta única, como as outras (3.0.4).
- Nada de ambiente vira mutante morto: controle vermelho, erro do script, cópia não removida, worktree não intacta, zero candidato ou evidência que não confere nem na recoleta deixam a mutação `nao-medida` com a causa no relatório, e o run segue o desfecho que teria sem a fase.
- O revisor julga a primeira sobrevivência de cada troca em `confirmar:mutante:i<N>`. O controlador mede novamente em cada rodada e conserva o parecer e a iteração de origem (`julgadaEm`) quando a ocorrência, a troca e a impressão da árvore conferem. O veredito considera os bytes visíveis na cópia medida. A conferência de autoria da rodada restrita também cobre o índice. Um teste de reforço indexado precisa ter no índice os mesmos bytes e modo do arquivo executado. Desconta os arquivos novos declarados como testes de reforço e exige que sejam regulares. Dependências fornecidas por `--vincular` e links que saem da cópia impedem o reuso. Uma impressão ausente ou diferente exige novo julgamento. Um parecer real mantém o pedido aberto até a morte medida da mesma ocorrência. Entre árvores diferentes, um deslocamento só identifica a troca quando a linha é única no arquivo inteiro nas duas medições e a ocorrência do operador confere. Quando há reforços, cada comando roda em cópias limpas e individuais no controle e contra cada mutante. O custo de cópia cresce com o número de comandos e de mutantes. A primeira morte fica em `mortoPor` e os outros comandos que derrubaram a mesma troca ficam em `tambemMortoPor`. O parecer precisa justificar o cenário ou a equivalência. Falha do confirmador encerra a fase com erro.
- Sobrevivente real vira bloqueante de natureza `mutacao` na correção ao operário, com path:linha, a troca feita e o pedido de caso novo em arquivo de reforço, nunca no teste da SPEC nem no apoio.
- Sobrevivente real fica pendente até prova de morte, identificado pela troca (path, `trecho` da linha, operador, de, para) e não pelo id, que muda com a linha: a medição seguinte o recebe em `--prioridade` antes do resto da amostra. Se a troca não reaparecer na primeira medição válida seguinte, o controlador escala em Mutar com a identidade e o cenário da troca original. Uma enumeração bem-sucedida que encontre zero candidatos também permite detectar a ausência. Uma falha do medidor, do controle ou de integridade mantém a pendência e segue a rotina de correção até o teto. Apenas a morte medida da mesma ocorrência encerra a pendência.
- Sobrevivente equivalente (não muda comportamento) não bloqueia: aparece em `mutacao.equivalentes` com o porquê do revisor.
- A unidade cuja área contém o arquivo do mutante recebe o caminho, a troca e o cenário confirmado. Se nenhuma ou várias unidades cobrem o arquivo, o relatório escala em Mutar com as unidades concluídas para o dono decidir a responsabilidade na SPEC. O operário designado declara o arquivo novo em `reforcos[]` (`path`, `comando`, `mutante`); o harness recusa path de teste da SPEC, apoio, SPEC, pendências ou fora do workspace, e o reforço só é aceito quando a fase Mutar seguinte mostra a mesma troca morta pelo comando dele (`mortoPor` ou `tambemMortoPor`), e a partir daí o arquivo é protegido por hash como os testes da SPEC (origem `reforco-intacto`).
- Reforço declarado cujo comando falha no controle volta ao operário como correção, não como `nao-medida`.
- Sobrevivente real que continua vivo ao fim da última iteração termina o run como `escalado`, com `mutacao.sobreviventes` (path:linha, troca, testes que rodaram) e a ação que diz o que reforçar; nunca `verde` nem `erro`.
- Quando a primeira medição de Mutar ocorre no limite atual (terceira iteração ou posterior) e só restam sobreviventes reais, cabe uma única rodada restrita de reforço. Ela consome o orçamento do run e encerra as extensões gerais. Da quinta em diante, exige concordância do arquiteto, sem nova estratégia. Ele confere a árvore medida, encaminha cada pedido à unidade responsável e limita o diff aos testes novos declarados. Depois executa Validar, Auditar, Revisar e Mutar com as regras normais do perfil. Cada pedido precisa de controle verde e morte da troca pelo comando do próprio reforço. Uma mudança fora desses arquivos, um bloqueante ou uma prova insuficiente encerra a tentativa. O relatório registra o motivo, as unidades, as trocas e as fases executadas em `continuacao`. Ao estimar o custo, inclua as chamadas das unidades responsáveis, as três conferências da árvore e uma passagem pelas fases de verificação.
- Cada iteração que chega verde nos perfis balanceado e máximo soma 1 chamada (`mutar:medir`), e cada sobrevivente que exige julgamento soma 1 de confirmação.
- Esta fase não substitui Stryker, mutmut ou PIT quando o projeto tem um: a ferramenta do projeto segue nas `validacoes`.

## 📋 Conferência rápida no relatório (3.1.0)

Os desfechos `verde`, `VerificacaoManual` e `escalado` trazem `paraConferir`, com no máximo três linhas para o dono olhar primeiro, e `numeros`.

- `paraConferir` segue esta prioridade: mutação não medida ou com equivalentes; finding bloqueante que o confirmador refutou; o arquivo de produção com mais linhas acrescentadas, com o comando de `inspecionar-git.mjs diff` dele (a linha some no perfil econômico ou sem medição de mutação).
- No modo adaptativo, confira `numeros.orcamento` (`limite`, `usadas`, `restantes`). Mostre o motivo de continuação ou parada com `quality.autonomia` (`rodadas`, `avaliacoes`, `relatos` e `parada` quando presentes).
- Todo relatório terminal tem `harness` e `numeros.agentes`, com chamadas por fase, papel e label, incluindo fallback, consulta, confirmação e recoleta. A medida é de despachos lógicos, inclusive retornos nulos. `agentesDistintos` fica nulo quando faltam IDs de execução. Na retomada do Workflow, confira no journal quais pedidos foram reaproveitados para apurar custo efetivo.
- `numeros.duracaoMs` usa o relógio do runtime quando disponível. Se vier nulo, registre no Log a duração observada entre a invocação e a saída da ferramenta, com fonte e indicação de retomada quando houver. Sem relógio ou timestamps observáveis, registre duração desconhecida. Compare a medida e `numeros.agentes.chamadas` à previsão aprovada.
- Quando houver medição final, `numeros` também traz testes, mutantes mortos, amostrados e candidatos, e iterações.
- Leia essas linhas antes do relatório inteiro: o que o harness não conseguiu provar vem primeiro.

## 📋 A SPEC

Formato canônico, regras e gate de prontidão: `references/spec-template.md`. Pré-condições que
o harness checa e devolve como bloqueio se faltarem: critérios todos verificáveis e mapeados
pra teste executável; unidades com **arquivos disjuntos e contratos explícitos** (é isso que
permite operários em paralelo sem worktree); pendências bloqueadoras do gate de prontidão
zeradas ou aceitas por escrito.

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

Run com `autorizacoesTdd` só roda no perfil **Máximo** (seção do portão): apresente esse custo no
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
recoletas, confirmações e mutação. Não garante seis rodadas. Planejamento anterior e ensaio
separado têm custo próprio. Inclua-os explicitamente na autorização se previstos.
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
em chamadas previstas. Sem opt-in, siga o fallback sequencial abaixo.

## Recuperar o inventário inicial

O decisor é o principal que opera o runtime. O sandbox de Workflow recebe somente o objeto de `agent()` ou ausência de resposta. O checksum vincula os dados transportados ao comando e à raiz física; não autentica autores. A prova de execução é o evento da ferramenta e seu stdout. Nunca complete a conferência, nem invente um evento a partir de uma frase do mecânico.

Se o controlador parar em `spec:inventario`, use o **Transcript dir devolvido pela invocação deste Workflow**. No `journal.jsonl`, ligue o único `started` desse label ao `result` pela chave e pelo agentId. Leia o `agent-<agentId>.jsonl` completo dessa chamada, do pedido à resposta final, e confira o comando, o cwd, o tool_use e o tool_result correspondente. Sequência truncada, outro run, comando ambíguo, resultado interrompido ou falta de acesso deixam a causa indeterminada. O contador de usos da fase inclui outras ferramentas.

- Com histórico completo e **nenhuma chamada** ao comando, registre no Log o run, o pedido, zero chamadas e a reserva da única tentativa adicional **antes** de executar o comando literal do terminal em leitura. Se a reserva já existe, só recupere o stdout daquela tentativa. Sem resultado preservado, encerre.
  Execute a tentativa com `node <scriptsDir>/recuperar-inventario.mjs <paths-json> [base] --pedido <UUID-do-pedido>` da mesma raiz física. O UUID do preflight fixa a reserva no temporário do mesmo usuário e da mesma máquina. Mantenha esse temporário nas retomadas. O helper reserva o pedido antes da medição e devolve o stdout preservado em chamadas posteriores.
- Com uma **recusa observada**, registre o erro literal da ferramenta, a contagem e portão fechado. Corrigir a permissão exige uma decisão fora dessa tentativa.
- Com **stdout original** já medido, transcreva esse resultado diretamente. Uma transcrição ilegível pode ser corrigida lendo o mesmo stdout. A contagem de chamadas não muda.
- Com **histórico inacessível**, registre contagem desconhecida e portão fechado.
- Com **saída cortada** pela ferramenta, registre o tamanho e o limite. Não complete o JSON por fora: inicie run novo com o plugin atualizado, que mede com `--compacto`.

Apenas para o mesmo run, com a mesma worktree, base, SPEC e argumentos conferidos e sem alteração interveniente, use `resumeFromRunId` da invocação original e acrescente aos args `recuperacaoInventarioSpec: {idEvidencia, origem, causa, qualityInventory}`. A origem identifica run, pedido e evento de medição. A causa é `sem-tentativa` ou `stdout-original`. Consulte o Log antes de retomar. O controlador confere de novo o stdout para os mesmos caminhos, base e workspace antes de considerar a fase TDD. Se a retomada oficial ou a identidade do estado não puder ser confirmada, conserve a parada. Registre separadamente os despachos de agente e as chamadas do comando.

Em todo vermelho medido na cópia da base, inclusive com hashes íntegros, o principal usa o Transcript dir do Workflow interrompido. No journal e no transcript integral de tdd:vermelho, confira o stdout de criação, **o cwd real e o resultado de cada comando de teste** e a remoção do mesmo diretório. Havendo duas cópias, identifique em qual todos os testes foram efetivamente executados. Uma resposta do mecânico, a existência de um recibo e um comando de criação isolado não demonstram execução. Com os eventos inequívocos, retome com resumeFromRunId e acrescente `vinculoExecucaoTdd: {idEvidencia, origem, dir, sha, hashesDosTestes}` aos mesmos argumentos. Copie o UUID do terminal. Extraia diretório, SHA e mapa de hashes do stdout de criação identificado no histórico original do executor. Nunca preencha esse mapa com a resposta do mecânico ou com uma leitura atual da worktree. Em origem registre run, agente e eventos de criação, teste e remoção. A troca do localizador, o histórico incompleto ou um estado de worktree diferente mantêm o TDD fechado. Se o stdout observado, a transcrição e os hashes congelados concordarem, o controlador prossegue diretamente. Quando a transcrição falha ou um vínculo legado traz apenas diretório e SHA, o novo revisor recebe o localizador conferido e lê exclusivamente o stdout preservado. Conserve o recibo até encerrar a entrega.

## Ensaio do portão antes do run (4.0.6)

Numa base existente, cada peculiaridade do repositório (runner só no pacote, alias de import,
arquivo grande, suíte legada) custava um run inteiro: o portão para no primeiro problema e manda
repetir em run novo. O ensaio é um run do harness com `ensaio` nos args. Ele passa pela mesma fase
Spec e pelas mesmas conferências da declaração do portão TDD, mas, onde o run para na primeira
recusa, o ensaio a anota e segue sem o item recusado. Todos os bloqueios saem num relatório só.

- `ensaio: true` roda a fase Spec (preflight, validação da SPEC, inventário de linhas e hashes dos
  legados aprovados) e confere cada alias de `importAliases` na fonte da base, com
  `modulo-ausente.mjs --conferir-aliases '<importAliases>' <baseRef>`.
- `ensaio: { testes, provasLegadas?, apoio? }` acrescenta a declaração planejada, no formato da
  resposta do `tdd:portao`: para cada critério, o caminho do teste da tabela de critérios, o tipo da
  SPEC, o comando que vai rodá-lo (o runner já validado na base no Step 4a da `entregar`), os nomes
  previstos dos casos e o motivo. O controlador confere caminho, vínculo do comando com o arquivo,
  casos e comandos repetidos, tipo, critério sem teste, provas legadas e apoio.
- Nas duas formas, o ensaio antecipa `sem-vermelho` quando só há controles de preservação
  sem cobertura para todos os testes necessários. Sem declaração, considera os testes
  obrigatórios fora das verificações manuais. Provas legadas sozinhas não bastam. Para refatorar,
  combine caracterização verde com uma restrição estrutural real que a base viole, se houver.
  Exceções seguem a regra do portão e o ensaio nunca concede autorização.
- Desfecho: `ensaiado`, sem bloqueio, ou `bloqueado` na fase `Ensaio`, com `ensaio.bloqueios[]`
  (fase, motivo, detalhe e ação de cada um). Bloqueio que para a fase Spec, como SPEC fora do
  formato, também entra na lista, e aí nada depois dele roda (nem a declaração nem os aliases); erro
  de Args também volta com o campo `ensaio`. Só a ausência de `ensaio` ou `false` é run real:
  `null` ou outro valor é erro de Args, nunca um run que implementa.
- Item recusado sai da lista e o ensaio segue sem ele. Conferência que o compararia com outro item
  (comando repetido, chave de caso repetida) só aparece no ensaio seguinte, depois da correção; o
  tipo do critério continua contando o teste recusado.
- Onde o run tentaria uma emenda confirmada pelo revisor, o ensaio só anota o bloqueio: comando
  `unittest` pontilhado, tipo divergente com um teste só e apoio em arquivo de unidade com
  `vermelhoNaBase` ou `rebaselineTdd`. A ação aponta a forma que o run aceita sem emenda.
- Alias de `importAliases` é conferido na fonte, sem o escopo: o portão ainda recusa o import por
  alias de teste fora do diretório da fonte. Alias declarado e não lido vira `alias-nao-conferido`
  mesmo que nenhum teste o use; tire do contrato o alias que a entrega não usa.
- O ensaio não chama o operário do TDD, não escreve nem roda teste, não implementa nem revisa. Ele
  não abre o portão nem conta como vermelho: o run real repete todas as conferências e mede o
  vermelho. O que depende dos testes escritos (falha por asserção, módulo ausente medido, tamanho
  dos testes novos) só aparece no run.
- Custo: preflight, validação da SPEC e inventário, mais os hashes dos legados e a conferência dos
  aliases quando houver. Ele roda sob o mesmo opt-in do Loop.
- Use os mesmos args do run que vem a seguir (workspace, SPEC, branch, perfil e origem), registre o
  desfecho e a lista de bloqueios no Log, corrija a SPEC ou a declaração e repita até `ensaiado`.

## ▶️ Invocar o harness (caminho principal)

Com SPEC aprovada, branch de trabalho, perfil e opt-in, resolva a raiz física do pacote
que forneceu a skill e rode `preflight-loop.mjs instalacao claude <raiz-carregada> [raiz-marketplace-local]`
pelo script em `${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/`. Passe o checkout/cache local do
marketplace registrado quando ele puder ser comprovado pelas ferramentas do Claude.
Registre `versaoPlugin`, `revisao` e qualquer aviso no Log, antes do Workflow. Se a versão
local do marketplace for desconhecida, registre que a comparação ficou indisponível.
Se houver versão local mais nova, apresente o aviso e siga a seção Atualizar do README do marketplace
quando a atualização for autorizada. Confira de novo a versão em outra sessão. Revisão nula
identifica instalação anterior a este contrato. Atualize antes de invocar o harness.

Invoque a tool **Workflow** com o `scriptPath` absoluto devolvido pelo preflight. Evite o
lookup por nome em teste local, pois ele pode escolher uma cópia global. Compare a linha
`odin-dev-loop: revisão do harness <revisao>` do transcript e `harness.revisao` do relatório
com o preflight. A marca `odin-dev-loop: contrato de qualidade v1` identifica o contrato
validado. Em retomada, exija o mesmo identificador completo do harness e a mesma versão
registrados no run original. Marca antiga, ausente ou divergente exige run novo.

O sandbox Workflow não tem filesystem nem APIs Node. Os operários executam os scripts
standalone `scripts/spec-ids.mjs <spec> --quality` (tabela e contrato originais, antes do julgamento) e
`scripts/hashes-testes.mjs` (SHA-256 real via Node nos dois pontos). O controlador valida o
JSON transportado; erro de coleta é erro de evidência, não prova de que o teste foi alterado.
Quem leva esse JSON ao controlador é um modelo copiando 64 caracteres por arquivo, então o
script emite cada valor como `<sha256>-<conferência>` (CRC-32 de `path\nsha`) e o controlador
recalcula a conferência em JS puro. Valor que não confere — na base do portão ou numa
validação — dispara **uma** recoleta, em chamada própria no operário (`tdd:hashes`,
`hashes:i<N>`), registrada em `fallbacks`. Se a recoleta também não conferir, o run encerra
como `erro` de evidência. Só a divergência entre duas coletas conferidas é teste alterado.
O preflight também extrai a coluna `Verificação complementar`: coluna vazia não cria pendência
manual, e exigência explícita não pode ser omitida pelo agente. Os scripts não instalam
dependências nem escrevem no projeto.

Invoque:

```
Workflow({
  scriptPath: "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/harness/loop.mjs",
  args: {
    workspaceRoot: "<raiz absoluta física do projeto, obtida com pwd -P>", // obtido pela sessão, não pelo sandbox
    scriptsDir: "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts", // resolvido para absoluto
    specPath: "docs/desafios/<slug>/entregas/<entrega-slug>.md",  // ou docs/plans/...
    branch: "feat/<entrega-slug>",          // já criada — o harness NÃO cria branch
    perfil: "economico" | "balanceado" | "maximo",
    orcamentoChamadas: 80,                  // exemplo, use o teto aprovado para este run
    rodadasExtras: 0,                       // opcional, 1 ou 2 somente sem orcamentoChamadas
    validacoes: ["<comandos do projeto: lint, typecheck, test, build>"],
    hoje: "<data ISO de hoje>",
    versaoPlugin: "<versão observada no preflight de instalação>",
    origemBase: { step5: "<SHA completo aprovado no Log>" }, // obrigatório: step5, branchSpec ou avulsa
    baseRef: "<mesmo SHA completo da origem aprovada>", // conferida se fornecida, resolvida dos registros se omitida
    pendenciasPath: "<arquivo de pendências resolvido>", // OPCIONAL: não rastreado, fica fora da impressão
    vermelhoNaBase: true,                    // OPCIONAL: retomada, vermelho medido numa cópia da base
    tiering: {                              // OPCIONAL — só quando os defaults/rodada divergem
      modelos: { "consulta": "opus", "validar": "sonnet" },   // dos embutidos do script
      efforts: { "lente": "xhigh" }
    },
    autorizacoesTdd: [ /* OPCIONAL: autorização registrada do dono, com `autorizacao` literal; perfil maximo */ ],
    riscoRevisao: { tipo: "regra-compartilhada", justificativa: "<risco da SPEC aprovada>" }, // Balanceado
    papeis: { revisor: "leitor-local" }, // OPCIONAL: somente tipo disponível com restrições conferidas
    contratosPapeis: { revisor: "<conteúdo integral de agents/revisor.md>" }, // somente com papel remapeado
    vinculoExecucaoTdd: { /* Na retomada do TDD em cópia: observação do executor obtida do transcript original */ },
    recuperacaoInventarioSpec: { /* OPCIONAL: somente na retomada do inventário com stdout original conferido */ },
    ensaio: true,                            // OPCIONAL: ensaio do portão (ou { testes, provasLegadas?, apoio? }); nunca abre o portão
    rebaselineTdd: { /* OPCIONAL: retomada com a implementação na worktree e a base sem medição */ }
  }
})
```

**`perfil`** aceita `economico`, `balanceado` ou `maximo` sem diferença de caixa ou acento
(`"Máximo"` vale `maximo`, o rótulo da tabela de perfis); perfil desconhecido é erro na fase `Args`,
antes de qualquer agente, em vez de cair no econômico em silêncio. Os args são validados na fase
`Args`, e também param ali, antes de qualquer agente: `pendenciasPath` fora do workspace e
`origemBase` sem registro aprovado ou com registros divergentes. Copie os SHAs do Step 5
(`step5`) ou de `[branch-spec]` (`branchSpec`) e a `baseRef` do Log, quando existir,
conforme o [protocolo da base do Loop](../entregar/references/steps-detalhados.md#base-da-entrega-no-loop).
Ao entrar diretamente com SPEC avulsa, confirme o commit de origem com o dono e registre-o no
relatório antes de invocar o Workflow. Transcreva o SHA aprovado em `origemBase.avulsa`.
Em uma entrega nova o SHA aprovado pode ser o `HEAD` inicial da branch de trabalho.
Em retomada, use a origem anterior à primeira mudança da entrega.

O controlador resolve a `baseRef` dos registros aprovados e exige que qualquer `baseRef`
fornecida concorde. Cada SHA completo tem 40 ou 64 caracteres hex. Maiúsculas valem como minúsculas.
Para conferir uma ref que identifica a origem, use `git rev-parse --verify '<ref>^{commit}'`.
O primeiro pedido executa `spec-ids.mjs --quality --origem-loop` na worktree autorizada.
A validação Git confirma a branch ativa e a ancestralidade e devolve `baseConferida`.
Erro, dado ausente ou SHA divergente bloqueiam o run antes do julgamento da SPEC.

**Regra do `tiering`:** montado a partir dos defaults `dev_loop_*` (seção do plano de custo,
acima) + ajustes da rodada. **Omitir é seguro e é o caso comum**: os defaults embutidos do
script escolhem o modelo de `validar` pelo perfil (Haiku no Econômico, Sonnet no Balanceado
e no Máximo, com effort `low`), Fable na consulta (fallback a Opus) e Opus com effort `high`
na revisão. Steps: `spec`, `tdd`, `impl`, `consulta`, `validar`, `auditoria`, `lente`,
`confirmacao`. A whitelist é **em código** (`MODELOS_STEP`): promoção só dentro do papel
(consulta: opus→fable), rebaixamento pra haiku só em `validar`/`spec`; pedido fora disso é
ignorado e registrado em `modelos.recusados` — nunca rebaixa TDD/implementação/revisão, e isso
é garantido por código, não por convenção. O **effort também tem piso** nos steps de julgamento
(`consulta`, `auditoria`, `lente`, `confirmacao`: piso `high`) — pedido abaixo do piso é
recusado com registro; a whitelist protege o rigor, não só o modelo. Fallbacks são do script: chamada fable que não
retorna cai pro piso opus e desliga o override pelo resto do run; chamada haiku que não retorna
cai pro operário Sonnet e desliga o haiku — tudo registrado em `fallbacks`. **Não trate você o
fallback**, não pergunte ao usuário, não faça probe de modelo. Ressalva honesta pra ler o
relatório: o script não distingue "tier/agente indisponível" de "schema inválido/timeout" —
`fallbacks[].causa` diz isso. O modelo que `modelos.porStep` registra é o **pedido** ao runtime
na chamada que retornou, não o observado (`modelos.nota`): o efetivo pode diferir (apelido da
família da sessão resolve para o modelo exato da sessão; `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`; mod
com hook `agent.spawn`). Não grave no Log "a revisão rodou em opus" como fato observado. O revisor é Opus sempre (effort configurável, `high` por
default) — julgamento adversarial não justifica o teto nem aceita o porão. O arg
`modeloArquiteto: "fable"` segue aceito como legado (vira `tiering.modelos.consulta`).

O script roda em background e devolve um resultado estruturado. Trate os 4 desfechos:

- **`status: "verde"`** → todos os critérios com teste verde, validações ok, revisão sem
  bloqueante confirmado. Grave o relatório condensado no destino certo (abaixo) e devolva o
  controle: invocado pela `entregar` → ela retoma no Step 8; standalone → apresente o
  relatório e siga as regras da `entregar` pra qualquer commit/push (OK explícito). O bloco
  `ponytail` do relatório (escada relatada, dependências barradas/autorizadas, duplicações
  unificadas, tamanho do diff) entra no log **inteiro** — é o rastro de como as regras agiram.
  Três coisas dele viram entrada em `docs/pendencias.md`, nunca retrabalho:
  `ponytail.pendenciasForaDeEscopo`, `ponytail.pendenciasEmTestesDaSpec` (sinais não julgados
  em testes congelados) e os itens de `ponytail.duplicacoesEAbstracoes` com `confirmado: true`
  e `severidade: "nao-bloqueante"` (reais, julgados como pendência). O bloco `ponytail` sai
  também nos desfechos `escalado` e `erro` do loop, então essas listas não dependem do verde.
  `paraConferir` e `numeros` (fase Mutar, 3.1.0) abrem o relatório: leia as três linhas antes do resto, e o campo `mutacao` diz se os testes protegem as linhas novas ou por que a medição não aconteceu.
- **`status: "bloqueado"`** → a causa vem em `detalhe`/`acao`: na fase Spec/TDD, spec vazia ou
  com furo de formato, IDs de critério/unidade repetidos, unidade ligada a critério inexistente,
  pendência bloqueadora aberta, critério funcional sem teste, referência de teste inválida,
  mapa de tipos da SPEC ausente ou inválido, teste sem tipo ou sem comando, ou um `motivo` do
  portão: `evidencia-invalida` (corrigir ambiente ou teste; nenhuma autorização cobre),
  `controle-vermelho` (controle precisa nascer verde; em arquivo dividido com uma reprodução,
  conferir antes se o comando isola o caso), `teste-da-base-alterado` (teste que já existia na
  base mudou além de ganhar casos: devolver as linhas da base e tirar a marca de foco ou pulo, ou
  aprovar a mudança na tabela de testes existentes e escrever a reprodução em outro arquivo),
  `sem-vermelho` (cortar, reescrever, rebaseline ou
  autorização do dono; nunca reverter; ler `tdd.violacoes` para separar reprodução verde de suíte
  sem vermelho), `tipo-divergente` (o teste contradiz a coluna `Tipo`; mudar o tipo é decisão do
  dono na SPEC), `implementacao-preexistente` (a implementação já existe; não reverter, run novo
  com `baseRef` + `vermelhoNaBase: true`, ou `rebaselineTdd` quando a base não puder ser medida),
  e `nao-confirmado` (o operário disse "não" e a medição não explica, ou não havia teste para
  medir: ler as ressalvas e `tdd.execucoes`, reconciliar e repetir o portão em run novo). Na
  fase Ensaio, `aliases-sem-conferencia` (a conferência dos aliases não voltou ou não confere:
  rodar o comando da ação e repetir o ensaio) e `alias-nao-conferido` (corrigir o alias em
  `importAliases`). Antes de pedir ao dono qualquer decisão sobre o portão, explique a diferença
  entre reprodução e preservação. Na fase Implementar, `arquivos-fora-do-workspace`: um
  operário relatou em `arquivosTocados` caminho fora da raiz (`arquivosForaDoWorkspace` lista
  unidade e caminho). Caminho absoluto sob a raiz o harness converte sozinho; fora dela, confira
  se houve edição em outro checkout, desfaça lá e inicie run novo. Na fase Validar,
  `artefato-nao-rastreado`: um arquivo não rastreado voltou depois da correção ao operário
  (`artefatos`). Se o arquivo já existia com outra impressão, preserve o conteúdo e confirme autoria e escopo com o dono. Para um arquivo novo, confira se a validação o gera e se cabe ignorá-lo ou declará-lo na SPEC. Siga a ação do relatório para retomar. Com `evidencia-invalida` em Validar e campo `qualityInventory`, confira o extra com o dono e uma cópia anterior ao run. Com `inventario-do-harness` em Validar, as validações do projeto, os testes da SPEC e os checks de qualidade passaram e a única falha é do inventário de qualidade do harness: confira cada caminho de `caminhos` na worktree, sem reverter a implementação, e inicie run novo. Ou SPEC-lite
  (variante não-software do `spec-template.md` — a entrega roda Solo na `entregar`, o harness
  é exclusivo de software). Na fase Spec, `autorizacao-de-teste-legado-invalida` exige corrigir a tabela e atribuir o arquivo a uma unidade. `unidades-divergentes` (IDs do agente diferentes da tabela Unidades de trabalho) e `unidades-sem-tabela` (teste legado aprovado sem a tabela do template) pedem a tabela corrigida e run novo. No TDD, `prova-legada-invalida` recusa prova legada de critério de reprodução, de legado não aprovado para o critério, sem casos ou com comando que não roda o arquivo. `teste-legado-inexistente-na-base` sinaliza um caminho ausente ou não regular no commit-base. Siga a ação do relatório para corrigir a causa.
  Com `caminho-com-dois-pontos`, preserve o arquivo e renomeie-o ou ignore-o no Git
  se for uma saída descartável não rastreada. Com `decomposicao-pendente`, preserve
  o arquivo e peça ao dono a decisão em `decomposition` na SPEC antes de um novo run.
- **`bloqueado` na fase `VerificacaoManual`** encerra o trabalho automatizado. Mostre `paraConferir`, `numeros`, `mutacao`, `findingsNaoBloqueantes` e a lista de IDs com a verificação pedida. Conserve o relatório integral, incluindo `validacaoFinal`. A `entregar` coleta a evidência humana no Log e confere o destino com `continuar-manual.mjs` conforme o Step 7. Uma árvore corrigida requer revalidação e observações atuais. Quando todos forem aprovados, siga direto ao Step 8. Evidência ausente mantém a pausa. Reprovação documentada volta à implementação do critério. Standalone segue o mesmo procedimento no Relatório dev-loop da SPEC.
- **`status: "escalado"`** → orçamento ou limite de iterações ou consultas esgotado, ou furo de spec descoberto
  no meio. `mutante-real-ausente` registra a troca confirmada que sumiu da medição.
  `defeito-em-teste-congelado` pede emenda humana e um novo run com vermelho na base.
  Com `teste-legado-em-conflito`, o caso fora da lista falhou na validação.
  `teste-legado-editado-sem-aprovacao` indica que a auditoria encontrou uma edição fora da lista.
  `teste-legado-de-outra-unidade` indica autoria em desacordo com a autorização.
  `teste-legado-nao-regular` indica que o arquivo autorizado não pôde ser medido na validação.
  Apresente `historico`, `detalhe`, `consultas` e, quando houver, `resumoDaEscalada`.
  Aguarde a decisão do dono.
  `resumoDaEscalada` diz se a última validação estava verde
  (`validacaoVerde`), conta as falhas de validação por natureza (`falhasDeValidacaoPorNatureza`) e
  os bloqueantes da última iteração por natureza (`bloqueantesPorNatureza`): `procedimento`
  (relato de escada), `integridade-dos-testes` (teste da SPEC alterado), `dependencia` (P10),
  `integridade-do-apoio` (helper ou fixture do portão alterado depois dele),
  `funcional` (teste da SPEC vermelho por asserção depois da implementação), `evidencia`
  (execução faltando ou incoerente), `qualidade` (check semântico do contrato confirmado), `mutacao` (sobrevivente real da fase Mutar), `indeterminada`, `peso-de-diff` (sinal da auditoria) e
  `revisao` (lente). Confira `quality.autonomia` quando presente e mostre por que o Loop parou.
  Confronte o bloqueio funcional com o critério aprovado antes de propor mudança de SPEC. `somenteProcedimento: true` não é verde e não é falha funcional: a última
  validação fechou verde, sem falha registrada, e os bloqueantes restantes são só de procedimento,
  que se resolvem sem retrabalho de implementação; diga isso ao dono. O harness não converte isso
  em verde: aceitar é decisão do dono, registrada.
  Sobrevivente real da fase Mutar que sobra na última iteração também escala, com `mutacao.sobreviventes` e a ação do que reforçar (arquivo de reforço, nunca o teste da SPEC); `paraConferir` e `numeros` saem aqui também.
- **`status: "erro"`** → falha de infraestrutura de um agente; reinvocar com
  Com `hashes-de-testes-legados`, confira a leitura do commit-base e a saída do helper.
  `resumeFromRunId` aproveita tudo que já completou. Exceções, em que o resume devolveria as
  mesmas respostas do cache e cabe **run novo** (siga o `acao` do relatório):
  medição independente ainda incompleta após a tentativa delimitada, de origem ambígua ou sem comprovação do estado original; erro de **evidência de hashes** (a coleta e a recoleta não conferiram); erro de evidência de campo (`campo`, `chamada` e `recoleta` no relatório: a coleta e a recoleta falharam); cópia da
  base com hashes divergentes, com sha que não confere com a `baseRef` ou com `alteracoes` de
  outra base; e
  `motivo: "ambiente"` na fase Validar (todas as falhas da iteração eram de ambiente: corrija o
  ambiente; não é regressão demonstrada, e também não foi descartada). Na fase TDD nada foi implementado. Depois que a implementação existe na worktree,
  o run novo leva `baseRef` + `vermelhoNaBase: true` ou, quando a base não puder ser medida,
  `rebaselineTdd` com os critérios aprovados e a autorização do dono (nunca preenchida pelo
  agente), sem `validacaoAnterior` (a validação não fechou verde). Erro de hashes na fase
  Validar passa a conferência dos testes da SPEC contra o estado do portão ao humano. Perfil
  desconhecido, args malformados e `autorizacoesTdd` fora do perfil `maximo` são erro na fase
  `Args`, antes de qualquer agente: corrija os args.

**Destino do relatório (sempre persiste):** entrega de um desafio → seção `## Log de execução`
de `docs/desafios/<slug>/entregas/<entrega-slug>.md` (via `entregar`, ou você mesmo no
standalone). Entrega avulsa → apêndice `## Relatório dev-loop` no próprio
`docs/plans/YYYY-MM-DD-<slug>-spec.md`. Relatório sem casa é rastro perdido. (Os dois
diretórios resolvem pela regra única da regra 7 do contrato da capa — `local_desafios`/
`local_specs`; os paths aqui são ilustrativos do default.)

O merge do trabalho fica na working tree da branch — **o harness nunca commita**; commit/push/PR
seguem os steps da `entregar` com OK explícito.

## 🔁 Fallback sem multi-agente (sem opt-in ou sem a tool Workflow)

O protocolo não muda; só o paralelismo. Execute você mesmo, sequencial, na branch de trabalho:

0. Validar o contrato com `spec-ids.mjs <spec> --quality` e aplicar `references/quality-contract.md`
   no planejamento, implementação e revisão. Registrar evidência por check, inventário e
   decomposição; declarar autorrevisão sem atribuir independência a este fallback.
1. 🔴 Portão TDD: escrever os testes de TODOS os critérios, classificados pela coluna `Tipo` da
   SPEC em reprodução e preservação, cada um com comando próprio; rodar um a um e confirmar
   reprodução vermelha por asserção e controles verdes (teste de reprodução que nasce verde é
   suspeito: critério já atendido → cortar; teste inútil → reescrever). Implementação já
   presente: medir o vermelho numa cópia da base (`scripts/copia-base.mjs criar <baseRef>`),
   nunca reverter a worktree; base que não pode ser medida → rebaseline declarado no Log.
   Erro de import, sintaxe ou infraestrutura não é vermelho. A exceção é o import direto, pelo
   teste de reprodução, de módulo novo declarado numa unidade e ausente na base e na worktree, que
   pode ser conferido com `scripts/modulo-ausente.mjs <baseRef> <teste> '<comando>'`.
   Sem vermelho, nada de implementação:
   a exceção humana (`autorizacoesTdd`) é arg do harness e não vale neste fallback, nem com as
   lentes do perfil uma por vez; sem o harness no perfil `maximo`, a entrega fica bloqueada no
   portão (regra canônica em `references/escada-ponytail.md`).
2. Implementar unidade a unidade seguindo a seção Autoria de código de `references/quality-contract.md`
   e as regras ponytail (P1–P18). Decidir o desenho local e preservar os testes. Levar ao humano
   mudanças de contrato, dependência ou comportamento aprovado, com opções e trade-offs.
3. Validações do projeto + testes da spec + comandos e inventário de qualidade, sem cache destes últimos.
4. Autorrevisão: aplicar as lentes do perfil, uma por vez, tentando refutar
   (`references/protocolo-revisao-adversarial.md`); finding sem arquivo:linha + cenário é
   descartado; plausível é confirmado antes de retrabalho; afirmação mecânica (uso único, nenhum
   chamador) é recontada com a busca.
5. Não fechou → próxima iteração (máx 3); estourou → escalar com diagnóstico.

Registre **revisão independente pendente** depois da autorrevisão. Vincule ao Log a
revisão humana no PR ou o parecer de outro contexto autorizado conforme `references/quality-contract.md`.

## NUNCA fazer

- ❌ Rodar o harness sem spec aprovada, sem branch de trabalho, ou sem opt-in de custo
- ❌ Rodar pra entrega não-software (isso é modo Solo da `entregar`, trilha por tipo)
- ❌ Re-implementar o loop em prosa quando a tool Workflow existe — o script É o protocolo
- ❌ Começar implementação com o portão TDD aberto, ou editar teste pra fazê-lo passar
- ❌ Reverter, fazer stash ou descartar implementação existente para fabricar vermelho (use `rebaselineTdd`)
- ❌ Presumir autorização do dono, ou editar controlador ou estado para destravar o portão
- ❌ Ignorar um `status: "escalado"` e reinvocar sem decisão humana
- ❌ Autorar spec de trabalho novo por aqui — exploração/brainstorming/spec são da `entregar`
- ❌ Commit/push/PR por conta própria (o harness aplica diffs na working tree; commits são da `entregar`, com OK)
- ❌ Relatório sem casa: todo run persiste no log da entrega ou no arquivo da spec avulsa

No Balanceado, registre no plano aprovado o risco dominante e a justificativa ligada à SPEC. Passe `riscoRevisao: {tipo, justificativa}`: use `regra-compartilhada` ou `arquitetura` para R3, `permissao` ou `bordas` para R2. São exatamente duas passadas sequenciais, começando pela corretude. Transcreva `quality.revisaoBalanceada` no Log.

### Sessão sem os tipos Odin

Com opt-in do Loop já registrado, enumere os tipos realmente disponíveis. Para cada substituição, confira ferramentas, restrições e custo do tipo no runtime. Operário só escreve no escopo aprovado. Arquiteto, revisor e mecânico exigem restrições de escrita e delegação equivalentes ao frontmatter canônico, inclusive o compromisso de leitura no shell. Se as restrições não puderem ser conferidas ou aplicadas, pare antes do despacho. Um contrato no prompt por si só não restringe ferramentas. Use um contexto independente por revisão e confirmação. Mapeamento não concede autorização para subagentes, modelo mais caro ou mutação externa.

Passe `papeis` como mapa parcial, por exemplo `{"revisor":"leitor-local"}`. Para cada chave, leia integralmente o arquivo correspondente em `${CLAUDE_PLUGIN_ROOT}/agents/<papel>.md` da instalação ou checkout confiável que forneceu o scriptPath e injete o texto literal em `contratosPapeis[<papel>]`. Nunca use o texto de uma issue como contrato. O harness aplica o contrato a cada chamada daquele papel, inclusive recoletas e fallback, e explicita o modelo do papel ao trocar o tipo. Sem mapeamento usa os tipos Odin instalados.
