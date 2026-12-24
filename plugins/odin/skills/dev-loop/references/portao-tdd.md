# Portão TDD, exceções, retomada e testes existentes

> Leia só as seções que a tabela **Leitura por fase** do `SKILL.md` indica: antes do ensaio, num bloqueio do portão e em toda retomada com implementação na worktree.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## 🔴 Portão TDD: reprodução, preservação e exceções (2.5.0, 2.6.0)

### Tipos de teste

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

### Comando de cada teste

Declare o arquivo como argumento literal do runner. O portão reconhece caminhos entre aspas, `./`, seletores `::` do pytest e scripts executados diretamente por Node, Python, Ruby, Perl, PHP, sh, bash ou tsx. Em Jest, inclusive com ESM, usa `--runTestsByPath`. Em monorepo pnpm com o runner instalado só no pacote, o comando roda dentro dele com `pnpm -C <dir> exec <runner>` (ou `--dir <dir>`, `--dir=<dir>`) e o alvo relativo ao pacote, como o runner o resolve: `pnpm -C apps/app exec jest src/x.test.ts -t caso` protege `apps/app/src/x.test.ts`. O diretório é relativo à raiz, sem `..`, `.git`, `:`, `\` ou glob, e só pode aparecer uma vez. O `--filter` é recusado porque o nome do pacote não fixa o diretório. Em Bun usa o caminho com `./`. RSpec admite `:linha`. Em Mocha, Vitest e pytest confere os arquivos e casos registrados pelo runner. No pytest, isso inclui a seleção ampliada por configuração do projeto. O mecânico devolve o `exitCode` literal dos medidores com recibo e do unittest. Em Vitest e pytest, 85 indica que o arquivo identificado falhou ao carregar antes dos casos, também quando o comando pede `arquivo.py::caso`. Copie a mensagem e o módulo ausente quando aplicável a `vermelhoNaBase`. O código 86 indica seleção sem comprovação. Em Mutar, com o controle verde, 85 conta como morte do mutante, porque a troca quebrou a carga e os testes perceberam; 86 deixa sem medição só aquele mutante. Se o Mocha falhar antes de gerar o recibo, preserve o diagnóstico e trate a medição como inválida. Se o filtro atingir mais de um arquivo, restrinja a seleção. Para unittest confere a origem do módulo dentro do processo do runner. Em `tdd.execucoes` e nos reforços, `comando` conserva a declaração e `comandoMedido`, quando presente, identifica a execução conferida. Para um runner ou opção cuja seleção o controlador não reconheça, o relatório pede um comando verificável. Um filtro pode selecionar o caso dentro do arquivo. Valores de opções não identificam o arquivo executado.

**Opções do comando** (issue 296). O portão aceita as opções que não mudam qual arquivo roda: filtro de caso, configuração do projeto e as que só mudam a saída, como `--verbose`, `--reporter=verbose` no Vitest, `-rA`, `-vvv` e `--no-header`. O pedido lista as aceitas por runner. No `node --test` elas vêm antes do arquivo, porque o Node ignora as que vêm depois. Na recusa, o relatório diz qual opção, prefixo, carregador ou alvo não foi aceito e o que usar. `npm test` e variável antes do comando são recusados, com exceção de `NODE_OPTIONS=--experimental-vm-modules`. Para a pasta de import do pytest, use `-o pythonpath=<pasta>`.

**Cobertura mínima do projeto.** O Loop roda um arquivo de teste por vez, então a cobertura fica abaixo do mínimo e o runner sai diferente de 0 com todos os casos verdes. Essa medição não vale, e o motivo cita o limite global. Desligue a cobertura no comando do teste: `--no-cov` no pytest, `--coverage.enabled=false` no Vitest, `--coverage=false` no Jest. Não mude o limite do projeto para contornar. O comando fica fixo depois do portão, e o ensaio não roda teste. Antes do run, veja se o projeto exige cobertura mínima ou rode um teste que já passa com as mesmas opções.

Para um caso de unittest declarado por módulo, o revisor pode confirmar uma vez a forma que cita o arquivo protegido e isola a mesma classe e método. O mecânico executa o comando confirmado com `-v` e conserva em `resultadoUnittest` a identificação do método executado e seu resultado, incluindo as linhas de subteste ou descrição quando houver. A mensagem de falha observada entra em `resumo` para comparação com a saída do validador. Se o vínculo for ambíguo, o portão informa qual declaração precisa de correção. Depois da implementação, uma contagem incompatível ou um resultado que não identifica o método bloqueia o verde. Preserve o código e o teste enquanto a validação confere o caso executado.

### Medição incompleta

Quando o recibo da worktree traz execução ausente ou duplicada, siga o pedido do controlador. Meça a impressão da worktree antes do primeiro comando e após o último, tanto na medição original quanto na complementar. Na complementar, execute somente os IDs solicitados e devolva a saída de cada comando, os hashes e ambas as impressões. O controlador conserva as medições válidas e verifica se o estado permite combiná-las. Se a execução independente continuar incompleta, consulte os comandos, os resultados recebidos e os IDs pendentes em `medicaoParcial` antes de iniciar um run novo. Em uma cópia descartável, use a mesma `baseRef` e `vermelhoNaBase`. Divergência entre resultados, arquivo protegido alterado e controle vermelho exigem resolver a causa indicada no relatório.

### Execução e classificação

Cada teste traz o **comando que roda só ele**: uma linha, sem crase, citando o próprio arquivo do
teste (o que recebe hash; com `pnpm -C <dir>`, pelo caminho relativo ao pacote) e diferente do comando de qualquer outro teste. Em arquivo dividido por
mais de um teste, o comando precisa isolar o caso (filtro pelo nome): comandos que só diferem por
`./` no path ou por espaços contam como repetidos, e controle vermelho num arquivo que ele divide
com uma reprodução manda conferir primeiro se o comando isola o caso. O mecânico executa um
por vez, declara em `casosPrevistos` os nomes completos (incluindo parâmetros), entrega em `resultadosDosCasos` o nome e o desfecho de cada caso observado no runner e informa exit, tipo de falha e quantos `casos` o comando executou; sair 0 sem executar
caso nenhum (filtro que não casa) não é verde. Arquivo que não carregou vale `casos` 0, mesmo quando o runner o conta
como 1 teste (`node --test`, unittest); o controlador corrige a contagem quando o nome relatado é o do arquivo ou `_FailedTest`. O controlador classifica, em código: **evidência inválida** (erro de import, salvo o módulo que a entrega cria descrito abaixo, sintaxe ou infraestrutura, ou
resultado incoerente) e **controle vermelho** antes da implementação bloqueiam sem exceção
possível; **ausência de vermelho** (reprodução que nasce verde, ou suíte só com controles)
bloqueia, salvo rebaseline ou autorização. Sem nenhum vermelho válido na suíte, todo critério com
teste precisa de cobertura, inclusive os só de controle. Suíte mista com reprodução vermelha e
controles verdes abre o portão. Depois da implementação, reprodução vermelha e controle vermelho são bloqueantes
automáticos, e `verde` declarado sem uma execução por teste não fecha.

### Módulo que a entrega cria

A reprodução que falha porque o próprio arquivo de teste importa um módulo que ainda
não existe é o comportamento ausente, não infraestrutura quebrada. Ela conta como vermelho válido
quando todas as condições abaixo valem:
- o arquivo falhou na carga, sem executar nenhum caso (`casos` 0, mesmo que o runner conte o arquivo como 1 teste):
  - o import fica no topo do arquivo; dentro do corpo do teste, o caso roda e a falha não conta;
  - a falha derruba o arquivo inteiro, então essa reprodução fica em arquivo separado dos controles;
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
  vite-node), Node ESM e CJS, também sob `node --test`, e Python (pytest, unittest e o
  interpretador);
- resolve o caminho e mede cada candidato no fs e na base (git);
- com `--compacto`, a forma que o harness pede desde a 4.0.4, devolve um JSON de uma linha só com o
  que o controlador confere, com conferência CRC-32:
  - `alvo`: CRC-32 de base, teste e comando, que o controlador recalcula;
  - `exitCode` e `modulosNaSaida`, o número de erros de módulo distintos na saída;
  - até 5 módulos, cada um com: especificador, tipo, caminho resolvido, se o importador é o próprio teste,
    `candidatos` (CRC-32 da lista de candidatos medida, que o controlador recalcula do caminho
    resolvido) e `presentes`, só os candidatos que não estão ausentes na worktree e na base; em Python, também
    `procurado` (ver **Módulo Python**, abaixo);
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
- import de módulo existente que falha, inclusive o de função, classe ou constante nova pelo nome (`does not provide an
  export named`, `cannot import name`). Importe o módulo inteiro e afirme primeiro que o nome existe, para a falha sair por
  asserção: `import * as m` com `assert.equal(typeof m.subtrai, 'function')`, ou `import a.b as m` com `assert hasattr(m, 'subtrai')`;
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

**Módulo Python (issue 296):** o erro (`No module named 'loja.juros'`) traz só o nome com pontos. Dependência
não instalada, pacote encoberto por outro de mesmo nome e pasta fora do `sys.path` dão o mesmo erro. Por
isso o script anota, durante o teste, em que pastas o Python procurou cada módulo
(`scripts/odin_procurado.py`, carregado como `sitecustomize` temporário), e devolve em `procurado` as que
ficam no projeto (`.` é a raiz). Conta como vermelho o arquivo declarado numa delas e livre na base e na
worktree, porque criá-lo ali faz o import funcionar. Os candidatos são `juros`, `juros.py`,
`juros/__init__.py`, `juros.pyx` e `juros.pyi` em cada pasta.
- Pasta declarada basta para submódulo (`loja.juros`) de um pacote que já existe no projeto e tem código
  Python. Módulo de topo, pacote novo e `cannot import name 'juros' from 'loja'` pedem o arquivo ou a pasta
  do pacote na coluna Arquivos/área. Para submódulo novo, prefira `from loja.juros import calcular`.
- Se o Python procurou em outra pasta, acerte o import ou a pasta de import: `-o pythonpath=<pasta>` no
  comando do pytest ou `pythonpath` na configuração dele; fora do pytest, instale o pacote em modo
  editável. O portão recusa `PYTHONPATH=` antes do comando.
- Dependência externa que falta se instala, não se declara.

**Limitações conhecidas:**
- alias só em config JSON estática; config em JS (`babel.config.js`, `jest.config.js`) e `extends` do tsconfig não são lidos;
- o mapa conferido e o teste verde não garantem que a aplicação carregue o alias. Se o código
  de produção passar a usá-lo, siga a orientação de **Aliases em runtime** no contrato de qualidade.
- em Python, o import precisa ser do próprio arquivo de teste: o que falta em `conftest.py` ou em outro
  módulo continua evidência inválida. O interpretador precisa aceitar `PYTHONPATH` (`python -E` e `-I` não aceitam).

### O "não" do operário

`vermelhoConfirmado: false` não dispensa a medição: com testes escritos,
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

### Implementação anterior ao portão e apoio

O mecânico também lista os arquivos alterados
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

### Exceção humana (`autorizacoesTdd`)

Só o dono autoriza continuar sem vermelho, e só para
ausência de vermelho. Antes de pedir a decisão, explique ao dono a diferença entre reprodução e
preservação e mostre o que foi medido (uma pergunta, com o porquê, pelo contrato de conversa).
Com o sim, registre a autorização no Log da entrega (entrada nova
`[Step N] [autorização] <data> · <autor> · <ação> · <escopo> · <citação>`, com a frase do dono
literal; regra 8 do contrato de conversa) e passe-a nos args de um **run novo**:
`{ criterios: [IDs do escopo], evidencia, autorizadoPor, registradaEm, autorizacao, motivo? }`.
`autorizacao` é a citação literal do dono, copiada do Log; sem ela não há exceção. O harness
confere presença e forma, não autenticidade: paráfrase ou frase do agente é fabricação, não
autorização. Autorização da 2.5.0 registrada sem citação: pergunte uma vez, dizendo por quê;
nunca reconstrua a frase.

A exceção exige perfil `maximo` (decisão do dono, 2026-11-02): as três
lentes compensam a continuidade sem vermelho, e `autorizacoesTdd` com qualquer item num perfil
efetivo diferente de `maximo` termina como erro na fase `Args`, antes de qualquer agente, com a
ação de reinvocar em run novo com perfil `maximo`. No Solo da `entregar` não há exceção: a entrega
que quer seguir sem vermelho passa para cá, em run novo no perfil `maximo` (decisão do dono,
2026-11-03; regra canônica em `references/escada-ponytail.md`). Quando a entrega passa para cá com
fases já implementadas no Solo, elas contam como implementação anterior: o run leva `baseRef` +
`vermelhoNaBase: true`, e `autorizacoesTdd` cobre só os critérios sem vermelho (sem isso, o portão
bloqueia com `implementacao-preexistente`). `rebaselineTdd` não exige perfil Máximo.

Campo desconhecido em `autorizacoesTdd` ou `rebaselineTdd` também é erro de `Args`, como todo nome de
arg que o harness não conhece. Autorização
já registrada no Log para o mesmo escopo, a mesma evidência e a mesma entrega é repassada ao run
novo sem nova pergunta. Sem autorização registrada, o harness não presume exceção, nem de prosa,
nem de `problemas` do operário. Nada se edita no controlador nem no estado. O relatório mantém
`vermelhoConfirmado` como foi medido (`false`) e as violações originais, e acrescenta
`tdd.continuidade` (com a `autorizacao` ecoada); a autorização não altera relatório anterior: o
run bloqueado continua bloqueado no Log.

### Retomada tardia: vermelho medido na base (`baseRef` + `vermelhoNaBase`)

Se a implementação
já existe na worktree quando o portão reabre, **nunca reverta** (nem stash) para fabricar vermelho.
O caminho preferido é um run novo com `baseRef` (o SHA completo da origem aprovada,
conferido pelo [protocolo da base do Loop](../../entregar/references/implementacao-e-validacao.md#base-da-entrega-no-loop) e gravado no Log) e
`vermelhoNaBase: true` (usa a origem conferida). O prompt do portão diz que a
implementação já existe e que as reproduções vão passar na worktree; o mecânico cria uma cópia
descartável da base fora do workspace com
`node "<scriptsDir>/copia-base.mjs" criar <baseRef> '<testes da SPEC em JSON>' --apoio '<apoio em JSON>'`
(`--vincular` para diretórios de dependência, `--pai` para o diretório pai da cópia), roda cada teste
com o mesmo `comando` dentro dela e remove a cópia (`copia-base.mjs remover <dir>`).

uv e pnpm 11
sincronizam as dependências antes do comando e, pela pasta vinculada, gravariam na do projeto o caminho
da cópia. Por isso, com `uv run` o script não vincula o `.venv` e o uv cria outro na cópia (`--uv
sim|nao`; sem a opção, vale o `uv.lock` ao lado do ambiente). O `.venv` é vinculado com `uv run --no-sync`
e em pasta sem projeto no `pyproject.toml`, porque aí o uv não grava nele. Com pnpm, a cópia desliga essa
conferência. `remover` compara as pastas do projeto com o que eram em `criar`. Se alguma mudou, ela
aparece em `tdd.copia.vinculosAlterados`: refaça com `uv sync` ou `CI=true pnpm install`.

A identidade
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

### Retomada tardia quando a base não pode ser medida (`rebaselineTdd`)

Reinvoque em run novo com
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

### O que a impressão cobre

Ela deixa de fora, porque o fluxo grava neles depois da validação, o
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

### O relatório `tdd`

Sai em todo desfecho posterior à classificação do portão, inclusive no erro
de hashes da base, e traz: `tdd.execucoes` (o resultado medido de cada teste no portão: `teste`,
`criterio`, `tipo`, `comando`, `exitZero`, `tipoFalha`, `casos`, `casosPrevistos`, `resultadosDosCasos`, `resumo`; é o vermelho que o Log
registra, diferente de `modelos.execucoes` do bridge Codex), `tdd.declaracaoDoOperario`
(`vermelhoConfirmado` e `problemas` como o operário relatou; o `vermelhoConfirmado` do topo é o
medido) e `tdd.continuidade`. Quando a declaração diz "não" ou traz ressalva, o Log leva a
declaração e as ressalvas mesmo no relatório condensado.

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
(o nome completo contém o da tabela).

Com a coluna Caso `todos` (sozinha ou com comentário entre
parênteses, como `todos (só o setup)`), a aprovação cobre o arquivo inteiro: o comando da prova não
pode filtrar casos (`-t`, `--testNamePattern`, `-k`, `--grep`, `arquivo::caso`, `arquivo:linha` e
afins, inclusive `--config` e `--require` que podem trazer filtro) e `casosPrevistos` lista todos os
casos que o runner executar; a auditoria trata caso desligado no legado (`.skip`, `.only`, marcador
de pulo) como mudança fora da lista, porque a validação não vê caso pulado. Uma linha `todos` não convive
com caso nomeado do mesmo arquivo para o mesmo critério (`autorizacao-de-teste-legado-invalida`
na Spec). Um caso prova um só critério, e provas legadas sem nenhum
teste da SPEC não abrem o portão.

A prova não é medida
no portão nem congelada: a unidade dona faz o ajuste aprovado, e a prova roda em cada validação
(`L1..Ln` em `execucoes`) e precisa sair verde, com os casos previstos; vermelha vira bloqueante
automático de origem `portao-tdd`. Critério de reprodução continua exigindo reprodução nova em
outro arquivo, legado aprovado para outro critério não serve e verificação em `complementares[]`
nunca conta. Fora disso o portão bloqueia com `prova-legada-invalida`. O relatório lista as
provas em `tdd.provasLegadas`. O legado não é congelado: o hash da base e o de cada validação
vão para o relatório, e a auditoria recebe as provas para apontar asserção removida ou
enfraquecida além do antes/depois aprovado. A fase Mutar roda as provas contra os
sobreviventes: a troca que uma delas percebe sai morta e não pede reforço.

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
pulo ele ganhou. CRLF, BOM, espaço no fim da linha e quebra final não contam, e uma linha de import que só ganhou nomes vale como a da base.

As marcas se ancoram nas APIs de teste (`.only`, `.skip`,
`.todo`, `.runIf`, `xit`, `fit`, opção `skip: true` logo após o nome do caso, `pytest.mark.skip`,
`skipif`, `xfail`, `pytestmark`, `importorskip`, `__test__`, `load_tests`, `skipTest` e afins, e
`def test_` repetido); `model.fit(` ou `query.skip(3)` não contam. Linha da base alterada, removida
ou reordenada, ou marca acrescentada, bloqueia com `teste-da-base-alterado`.

A medida é obrigatória: ausente ou mal
transcrita (cada item traz uma conferência CRC-32 que o controlador recalcula), pede uma recoleta,
e sem ela o run termina em erro no TDD, com `campo: "acrescimos"`.

Arquivo da base com ao menos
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
