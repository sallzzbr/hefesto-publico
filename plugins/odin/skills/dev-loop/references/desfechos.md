# Desfechos do harness e destino do relatório

> Leia ao receber o resultado do run, antes de responder ao dono ou reinvocar.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.
> `baseRef` é sempre o SHA completo da origem aprovada.

O script roda em background e devolve um resultado estruturado. Iniciada a implementação, todo desfecho traz:

- `relatosDosOperarios`: resumo e `pendencias` de cada retorno. Pendência ainda aberta vai para `docs/pendencias.md`;
- `consultas`: pergunta, decisão do arquiteto, porquê e restrições;
- `arquivosForaDaUnidade`: arquivo alterado fora da área da unidade. `relatadoPor` vazio = nenhum operário relatou. `semRelatoSoContados`
  conta os que não couberam no inventário nem pelo nome;
- `findingsRefutados`: todo bloqueante que o confirmador derrubou, com o motivo.

Mostre ao dono as pendências abertas, os arquivos fora da área e os refutados. Trate os 4 desfechos:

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
  `paraConferir` e `numeros` (fase Mutar, 3.1.0) abrem o relatório: leia essas linhas antes do resto, e o campo `mutacao` diz se os testes protegem as linhas novas ou por que a medição não aconteceu.
- **`status: "bloqueado"`** → a causa vem em `detalhe`/`acao`. Na fase Spec/TDD, spec vazia ou
  com furo de formato, IDs de critério/unidade repetidos, unidade ligada a critério inexistente,
  pendência bloqueadora aberta, critério funcional sem teste, referência de teste inválida,
  mapa de tipos da SPEC ausente ou inválido, teste sem tipo ou sem comando, ou SPEC-lite
  (variante não-software do `spec-template.md` — a entrega roda Solo na `entregar`, o harness
  é exclusivo de software). Também bloqueia um `motivo` do portão:
  - `evidencia-invalida` (corrigir ambiente ou teste; nenhuma autorização cobre);
  - `controle-vermelho` (controle precisa nascer verde; em arquivo dividido com uma reprodução,
    conferir antes se o comando isola o caso);
  - `teste-da-base-alterado` (teste que já existia na base mudou além de ganhar casos: devolver as
    linhas da base e tirar a marca de foco ou pulo, ou aprovar a mudança na tabela de testes
    existentes e escrever a reprodução em outro arquivo);
  - `sem-vermelho` (cortar, reescrever, rebaseline ou autorização do dono; nunca reverter; ler
    `tdd.violacoes` para separar reprodução verde de suíte sem vermelho);
  - `tipo-divergente` (o teste contradiz a coluna `Tipo`; mudar o tipo é decisão do dono na SPEC);
  - `implementacao-preexistente` (a implementação já existe; não reverter, run novo com `baseRef` +
    `vermelhoNaBase: true`, ou `rebaselineTdd` quando a base não puder ser medida);
  - `nao-confirmado` (o operário disse "não" e a medição não explica, ou não havia teste para
    medir: ler as ressalvas e `tdd.execucoes`, reconciliar e repetir o portão em run novo).

  Antes de pedir ao dono qualquer decisão sobre o portão, explique a diferença entre reprodução e preservação.

  Outros bloqueios:
  - Na fase Spec, `autorizacao-de-teste-legado-invalida` exige corrigir a tabela e atribuir o arquivo a uma unidade. `unidades-divergentes` (IDs do agente diferentes da tabela Unidades de trabalho) e `unidades-sem-tabela` (teste legado aprovado sem a tabela do template) pedem a tabela corrigida e run novo.
  - Na fase Ensaio, `aliases-sem-conferencia` (a conferência dos aliases não voltou ou não confere:
    rodar o comando da ação e repetir o ensaio) e `alias-nao-conferido` (corrigir o alias em `importAliases`).
  - No TDD, `prova-legada-invalida` recusa prova legada de critério de reprodução, de legado não aprovado para o critério, sem casos ou com comando que não roda o arquivo. `teste-legado-inexistente-na-base` sinaliza um caminho ausente ou não regular no commit-base. Siga a ação do relatório para corrigir a causa.
  - Na fase Implementar, `arquivos-fora-do-workspace`: um operário relatou em `arquivosTocados` caminho fora
    da raiz (`arquivosForaDoWorkspace` lista unidade e caminho). Caminho absoluto sob a raiz o harness converte
    sozinho; fora dela, confira se houve edição em outro checkout, desfaça lá e inicie run novo.
  - Na fase Validar, `artefato-nao-rastreado`: um arquivo não rastreado voltou depois da correção ao operário
    (`artefatos`; o que ele respondeu está em `respostaDoOperario`). Se o arquivo já existia com outra impressão, preserve o conteúdo e confirme autoria e escopo com o dono. Para um arquivo novo, confira se a validação o gera e se cabe ignorá-lo ou declará-lo na SPEC. Siga a ação do relatório para retomar.
  - Com `evidencia-invalida` em Validar e campo `qualityInventory`, confira o extra com o dono e uma cópia anterior ao run.
  - Com `inventario-do-harness` em Validar, as validações do projeto, os testes da SPEC e os checks de qualidade passaram e a única falha é do inventário de qualidade do harness: confira cada caminho de `caminhos` na worktree, sem reverter a implementação, e inicie run novo.
  - Com `caminho-com-dois-pontos`, preserve o arquivo e renomeie-o ou ignore-o no Git se for uma saída descartável não rastreada.
  - Com `decomposicao-pendente`, preserve o arquivo, mostre a classificação que o operário deu em `respostaDoOperario` e peça ao dono a decisão em `decomposition` na SPEC antes de um novo run.
- **`bloqueado` na fase `VerificacaoManual`** encerra o trabalho automatizado. Mostre `paraConferir`, `numeros`, `mutacao`, `findingsNaoBloqueantes` e a lista de IDs com a verificação pedida. Conserve o relatório integral, incluindo `validacaoFinal`. A `entregar` coleta a evidência humana no Log e confere o destino com `continuar-manual.mjs` conforme o Step 7. Uma árvore corrigida requer revalidação e observações atuais. Quando todos forem aprovados, siga direto ao Step 8. Evidência ausente mantém a pausa. Reprovação documentada volta à implementação do critério. Standalone segue o mesmo procedimento no Relatório dev-loop da SPEC.
- **`status: "escalado"`** → orçamento ou limite de iterações ou consultas esgotado, ou furo de spec descoberto
  no meio. Apresente `historico`, `detalhe`, `consultas` e, quando houver, `resumoDaEscalada`.
  Aguarde a decisão do dono.
  - `mutante-real-ausente` registra a troca confirmada que sumiu da medição.
  - `defeito-em-teste-congelado` pede emenda humana e um novo run com vermelho na base.
  - Com `teste-legado-em-conflito`, o caso fora da lista falhou na validação.
  - `teste-legado-editado-sem-aprovacao` indica que a auditoria encontrou uma edição fora da lista.
  - `teste-legado-de-outra-unidade` indica autoria em desacordo com a autorização.
  - `teste-legado-nao-regular` indica que o arquivo autorizado não pôde ser medido na validação.

  `resumoDaEscalada` diz se a última validação estava verde
  (`validacaoVerde`), conta as falhas de validação por natureza (`falhasDeValidacaoPorNatureza`) e
  os bloqueantes da última iteração por natureza (`bloqueantesPorNatureza`): `procedimento`
  (relato de escada), `integridade-dos-testes` (teste da SPEC alterado), `dependencia` (P10),
  `integridade-do-apoio` (helper ou fixture do portão alterado depois dele),
  `funcional` (teste da SPEC vermelho por asserção depois da implementação), `evidencia`
  (execução faltando ou incoerente), `qualidade` (check semântico do contrato confirmado), `mutacao` (sobrevivente real da fase Mutar), `indeterminada`, `peso-de-diff` (sinal da auditoria) e
  `revisao` (lente). Mostre por que o Loop parou: `acao` traz a causa e o saldo que sobrou, e `quality.autonomia`, quando presente, o histórico.
  Confronte o bloqueio funcional com o critério aprovado antes de propor mudança de SPEC.

  `somenteProcedimento: true` não é verde e não é falha funcional: a última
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
  ou nome de arg desconhecido, `tiering` fora do formato, args malformados e `autorizacoesTdd` fora
  do perfil `maximo` são erro na fase `Args`, antes de qualquer agente: corrija o campo citado.

**Destino do relatório (sempre persiste):** entrega de um desafio → seção `## Log de execução`
de `docs/desafios/<slug>/entregas/<entrega-slug>.md` (via `entregar`, ou você mesmo no
standalone). Entrega avulsa → apêndice `## Relatório dev-loop` no próprio
`docs/plans/YYYY-MM-DD-<slug>-spec.md`. Relatório sem casa é rastro perdido. (Os dois
diretórios resolvem pela regra única da regra 7 do contrato da capa — `local_desafios`/
`local_specs`; os paths aqui são ilustrativos do default.)

O merge do trabalho fica na working tree da branch — **o harness nunca commita**; commit/push/PR
seguem os steps da `entregar` com OK explícito.
