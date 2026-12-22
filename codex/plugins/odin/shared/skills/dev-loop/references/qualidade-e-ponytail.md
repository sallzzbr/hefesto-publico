# Contrato de qualidade, inventário e regras ponytail

> Leia antes do portão TDD e ao tratar erro de inventário, recoleta, auditoria ou finding.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.
> `baseRef` é sempre o SHA completo da origem aprovada.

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
