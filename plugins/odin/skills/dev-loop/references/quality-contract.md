# Contrato mínimo de qualidade

Fonte única para planejar, implementar, corrigir e revisar software no Odin, inclusive Solo.
O piso vale em todos os perfis de custo. Rigor adicional muda as lentes, não desliga regras.
Leia as instruções aplicáveis (AGENTS.md e CLAUDE.md), configuração e contratos do projeto antes
de escolher a solução. Registre fonte e decisão; legado sozinho não prova boa arquitetura.
Conflito relevante exige decisão explícita, respeitando autorizações já dadas.

## Autoria de código

Este piso vale para qualquer linguagem, no primeiro diff e em cada correção. Use os
recursos idiomáticos da linguagem, as regras explícitas do projeto e os contratos dos chamadores.

1. **Antes de editar**, busque consumidores que já ofereçam comportamento análogo.
   Se encontrar um, abra um caminho ativo a partir da entrada usada pelo chamador e
   siga as chamadas até a implementação que toma a decisão. Um leitor pode só apresentar
   um resultado histórico. Identifique quem calcula o resultado atual e onde ele produz
   efeito. Compare o significado das entradas e saídas, unidades de medida, momento da
   decisão, falhas e efeitos relevantes. Reuse a implementação responsável quando esses
   contratos coincidirem. Se a nova mudança precisar de uma implementação separada de
   uma regra existente, cite no resumo o chamador e a implementação que leu, com
   arquivo:linha, e a diferença concreta que impede o reuso.
2. **Ao implementar**, decida o desenho interno dos arquivos da unidade. Procure a
   solução em que a regra muda em um lugar só. Represente estados válidos diretamente,
   preserve contratos de tipos e erros, isole efeitos quando necessário e proteja atualizações
   que precisam ocorrer juntas. Escolha uma abstração quando ela explica a responsabilidade
   ou protege uma fronteira. Remova camadas que apenas repassam dados quando isso simplifica
   a mudança. Preserve a ordem de efeitos e introduza concorrência só com independência comprovada.
3. **Antes de devolver**, releia seu diff como a pessoa que fará a próxima mudança.
   Localize onde ela alteraria a regra e que caminhos precisaria sincronizar. Havendo
   uma alternativa local claramente mais simples, aplique-a e rode os testes pertinentes.
   Exemplo: ao acrescentar uma condição de cancelamento, use a mesma decisão na tela e na
   execução se ambas operam sobre a mesma regra. Preserve verificações com responsabilidades
   próprias, como a autorização que o servidor precisa fazer independentemente da tela.

Essa autonomia cobre decisões privadas da unidade que preservam comportamento aprovado,
API, dependências, arquivos autorizados e contratos entre unidades. Se a solução exigir
alterar uma dessas decisões da SPEC, use a consulta existente. Registre dívida fora do escopo
como pendência. O agente pode escrever uma mudança idiomática junto de código legado.

Na auditoria, uma regressão de manutenção pode ser demonstrada com os testes verdes.
Identifique o que o diff introduziu, cite as linhas, descreva uma mudança concreta que
ficou mais difícil e a simplificação local que preservaria o comportamento. No Loop,
registre o achado semântico no check pertinente de `qualityReview` para confirmação
independente; no Solo, declare a autorrevisão. Preferência de estilo sem regra do
projeto ou custo demonstrado não justifica retrabalho.

### Evolução do código e poda incremental

Prefira evoluir a implementação existente quando os contratos coincidem e a regra
pode continuar num único lugar. Se substituir um trecho reduzir acoplamento ou corrigir
um contrato inadequado, mostre o ganho, preserve o comportamento aprovado com testes e
migre os consumidores no escopo. Atualize comentários afetados, preserve justificativas,
unidades e restrições úteis e descarte explicações obsoletas ou que só repetem o código.

No Loop adaptativo, a auditoria registra em `poda` a comparação da base com o diff
acumulado. Por exemplo, se uma regra compartilhada substituiu o último chamador de
uma função privada, procure também usos em testes, arquivos novos, configuração,
registros, reflexão e reexports. Cite comandos, resultados e o chamador perdido.
Uma busca textual vazia sozinha é insuficiente.

Apenas o operário da unidade responsável remove o símbolo, após confirmação independente
e nova conferência local. O arquivo precisa estar na entrega e ter dona inequívoca na
tabela da SPEC. A validação e a revisão da entrega inteira se repetem. APIs, efeitos de
inicialização, uso duvidoso, dívida anterior e arquivos fora do escopo ficam preservados
como pendências. A revisão final permanece somente leitura.

Após uma correção, registre em `poda.reexame` cada par de `arquivo` e `simbolo` pedido
uma única vez. Informe `removido` como booleano e a busca com resultado em `evidencia`.
Se o símbolo continuar no arquivo, mantenha o par em `candidatos` para nova análise.
Um homônimo em outro arquivo não resolve a pendência. O controlador pede uma recoleta
se faltar prova ou houver contradição e recusa o verde se ela persistir.

**Revisão independente no Solo.** Depois da autorrevisão, deixe o diff, a SPEC e as
verificações disponíveis para revisão humana no PR ou para um revisor em outro contexto
já autorizado pelo usuário. A escolha de Solo por si só não autoriza despachar agentes
nem abrir um PR. Registre **revisão independente pendente** até obter evidência de quem
examinou a versão entregue, de qual comportamento conferiu e de qual julgamento fez
sobre manutenção. Vincule o parecer ao diff revisado. Se o código mudar, confira a
mudança com o revisor antes de marcar a nova versão como revisada.

## Regras base

| ID | Planejar e implementar | Conferir com evidência |
|---|---|---|
| Q-NAMES | Identificadores novos em inglês, com nomes de domínio e intenção; preserve contratos existentes. | Nome permite entender responsabilidade sem abrir a implementação; não renomeie legado fora do escopo. |
| Q-COMMENTS | Comentários e JSDoc em português quando explicam contrato, unidade, efeito, restrição ou motivo não evidente. | Remova comentário que apenas traduz a linha; não exija quota de JSDoc nem comentários de processo. |
| Q-BOUNDARIES | Valide dado externo na fronteira de confiança; exponha interface mínima que o consumidor precisa. | Entrada inválida tem tratamento explícito; núcleo recebe dados validados sem duplicar validação por hábito. |
| Q-TESTABILITY | Separe decisão de I/O quando houver ganho verificável; injete fronteiras necessárias, inclusive interface de uso único. | Oráculo independente da implementação, casos negativos e controle válido; teste falha quando o comportamento quebra, sem reproduzir o algoritmo. |
| Q-COHESION | Uma responsabilidade coerente por módulo; decomponha por motivo de mudança, não por contagem de linhas. | Fronteiras, dependências e nomes explicam o recorte; aplique a decisão de decomposição abaixo. |
| Q-ERRORS | Erros preservam causa e contexto útil sem expor segredos; defina propagação, recuperação e limpeza. | Falha não vira sucesso, lista vazia ou fallback silencioso; caminhos de erro são exercitados. |
| Q-PROJECT | Reuse convenções e ferramentas existentes; documente divergências necessárias no contrato. | Compatibilidade, arquitetura, segurança e escopo preservados; não instalar bibliotecas para satisfazer o checklist. |

Exemplo sintético: uma interface `ReceiptStore` usada por um único serviço pode separar a
persistência do cálculo e permitir testes de falha. Um wrapper que só repassa argumentos sem
proteger contrato ou fronteira não ganha valor só porque tem vários chamadores.

## Perfis por área

Sempre inclua `base`. Se a área tocada usa TypeScript, UI ou servidor, acrescente respectivamente
`typescript`, `frontend`, `backend` e leia `quality-typescript.md`, `quality-frontend.md`,
`quality-backend.md`. Perfis podem se combinar. O catálogo de IDs/perfis em
`../scripts/quality-rules.json` é canônico para o parser; estes documentos explicam como agir.
O auditor confronta seleção com arquivos reais: declarar só base não dispensa a stack existente.

## Planejamento e contrato da SPEC

Antes do TDD, preencha uma única seção `## Contrato de qualidade`, com um único bloco JSON:
`{version: 1, profiles, conventions, checks, decomposition}`. Formato completo em
`spec-template.md`. Nada de campos extras ou strings vazias nos campos obrigatórios.

- `profiles`: nomes conhecidos, únicos, incluindo `base`.
- `conventions`: objetos `{source, decision}`. Fonte é instrução/configuração existente ou
  registro da busca sem resultado com o default adotado. Não invente convenção do projeto.
- `checks`: exatamente um `{id, applicability, reason, paths, verification, command}` para cada
  ID dos perfis. `applicability`: `required` ou `not-applicable`; motivo concreto nos dois.
  Q-NAMES, Q-COMMENTS, Q-TESTABILITY, Q-COHESION e Q-PROJECT não são dispensáveis.
  As demais só admitem dispensa justificada no contrato aprovado.
- `paths`: arquivos relativos concretos, não vazios; novos são válidos no planejamento.
  Diretório existente não é alvo de arquivo: rejeite no preflight, antes do TDD.
  Colchetes em nomes concretos, como `app/users/[id]/page.tsx`, são literais, inclusive em
  arquivos rastreados não selecionados. Não expandir glob nem acrescentar opções de padrões.
  Sem absoluto, traversal, `.git`, controle ou normalização ambígua; não seguir symlink que
  escape do workspace. Especifique os alvos realmente inspecionáveis.
- `verification`: `review` ou `command`. Use `command: ""` para review; para command, uma linha
  exata autorizada no plano. O parser não executa comandos nem autoriza efeitos externos.
- `decomposition`: objetos `{path, trigger, decision, verification}` com decisão local e forma
  de conferir o resultado. Pode começar vazio quando nenhum arquivo exigir decisão.
- `importAliases` (opcional, 4.0.5): objetos `{prefix, target, source}` que declaram um alias de
  import do repositório, por exemplo `{"prefix": "~/", "target": "apps/app/src", "source":
  "apps/app/tsconfig.json"}`. O prefixo termina em `/` e não começa por `.` nem `/`; `target` e
  `source` são caminhos relativos à raiz. No portão TDD, `modulo-ausente.mjs` lê a fonte na base,
  sem executar código, e confere que o mapa estático leva o prefixo ao destino:
  `compilerOptions.paths["~/*"]` de tsconfig/jsconfig com um destino só (`extends` não é seguido),
  `moduleNameMapper` do Jest em `package.json` ou `jest.config.json` (`^~/(.*)$` →
  `<rootDir>/src/$1`, sem `rootDir` próprio) ou o `alias` do module-resolver em Babel JSON
  (`.babelrc`, `.babelrc.json`, `babel.config.json`). O alias vale só para teste dentro do
  diretório da fonte. Config em JS não é lida: com `jest.config.js` ou `babel.config.js`, declare a
  fonte JSON que registra o mesmo mapa (em geral o `tsconfig.json` do pacote). Quando o
  `moduleNameMapper` do Jest casa e o destino não existe, o Jest diz `Could not locate module X
  mapped as: <caminho>`; o script lê o importador no primeiro quadro da pilha fora de
  `node_modules` e exige que o caminho mapeado seja o que a declaração conferida dá. O
  module-resolver do Babel costuma reescrever o alias para caminho relativo antes do runner, e aí
  o erro já chega relativo. Alias não declarado ou não conferido não conta como vermelho.

  Em tsconfig e jsconfig, use caminhos relativos para `baseUrl` e para os destinos de `paths`.
  O ensaio confere a declaração do prefixo. Ao medir o erro, o portão também confere qual regra
  da base se aplica ao import. A chave exata tem precedência. Entre curingas compatíveis, vence
  o maior prefixo antes de `*`. Em empate vale o primeiro no arquivo. Uma regra mais específica
  só comprova o vermelho se indicar um único destino verificável e igual ao declarado para
  aquele import. Se `~/*` leva a `src/*` e `~/constants` leva a `outros/constants`, o erro de
  `~/constants` não comprova a ausência de `src/constants`. Os demais imports continuam elegíveis.

  **Aliases em runtime.** A conferência estática mostra para onde o mapa da base aponta.
  O runner pode registrar um resolvedor que a aplicação não carrega. Por exemplo, um teste
  que carrega `tsconfig-paths/register` pode importar `~/frete` enquanto o Node iniciado
  diretamente falha com `MODULE_NOT_FOUND`. Se o código de produção passar a usar o alias,
  confira o ponto de entrada pelo comando de execução ou build autorizado do projeto,
  sem acrescentar o preparo exclusivo dos testes. Registre o resultado ou, se essa
  execução estiver fora do escopo, a limitação da validação.

Extraia com `spec-ids.mjs <spec> --quality`; ausência/ambiguidade/invalidez bloqueia antes do
TDD. A CLI histórica sem a flag não valida este piso e não substitui o preflight novo.
O operário recebe o contrato aprovado e recorta sua unidade; não reabre escolha por gosto.

## Refatoração de legado

Escolha uma responsabilidade por vez e siga um consumidor real até a regra ou o efeito.
Antes de editar, registre na SPEC a restrição do projeto com fonte, o problema observado,
o resultado verificável e o comportamento que permanece. Proteja entradas, erros e efeitos
com casos de caracterização que já passam na base. Preserve interfaces e dados. Mudança de
contrato exige aprovação, migração e reversão compatíveis com o projeto.

Exemplo de critério estrutural quando o projeto proíbe acesso direto ao armazenamento no
domínio. Um teste executável detecta a dependência na base e passa após isolar o acesso.
Cubra também a mesma operação e o mesmo erro público antes e depois. Confira caminhos
indiretos e registre evidência em `Q-BOUNDARIES` e `Q-TESTABILITY`. Use as ferramentas da
base. Evite testes de nome de arquivo ou de uma implementação específica.

Compare o mesmo recorte na origem aprovada e no resultado. Registre a dependência removida
ou outra melhora observável e a evidência de preservação. Só alegue ganho de desempenho
com medição comparável. Se só houver controles verdes, sinalize isso no planejamento e
aplique a regra de ausência de vermelho. Não invente requisito, falha ou autorização.
Dívida anterior fora do escopo segue para pendências com fonte e impacto.

## Decomposição antes e durante a implementação

400 linhas é alerta padrão para arquivo textual novo/ampliado, não reprovação por tamanho.
O limite mede o que a entrega faz (4.0.5). Exige decisão em `decomposition` o arquivo acima de
400 linhas que é novo, que cruzou o limite nesta entrega ou que cresceu mais de 40 linhas sobre
a base: extrair responsabilidade neste escopo; manter coesão com motivo concreto; ou registrar
débito fora do escopo. Legado que já passava de 400 linhas na base e cresce até 40 linhas não
bloqueia: o relatório o registra em `quality.debitoDeTamanho` (`{linhas, linhasNaBase}` por
caminho). A SPEC e os arquivos Markdown (`.md`, `.markdown`) ficam fora da medição.
Responsabilidade nova num arquivo grande continua assunto da revisão, mesmo dentro da margem.
Outro limiar do projeto precisa de fonte; nesta versão a medição usa 400, com margem de 40, e a
auditoria explica a convenção ao avaliar a decisão.

Planeje o recorte antes de acumular responsabilidades num arquivo gigante. Se ele crescer
além do previsto, atualize a decisão e verifique interfaces e testes sem ampliar a tarefa.

O harness mede isso cedo (3.0.4): `spec:inventario` na fase Spec e `tdd:inventario` depois do portão TDD usam o mesmo comando de inventário da validação. O inventário traz `baseLines`, as linhas na base de cada arquivo de texto acima de 400 linhas que já existia lá; a primeira medida de cada caminho vale para o run inteiro, e medida divergente depois é tratada como ausente. Alvo ou arquivo alterado, e depois do portão teste ou apoio, que exijam decisão pela regra acima e não tenham entrada em `decomposition` bloqueiam antes da implementação; filtro ativo e flag `skip-worktree` ou `assume-unchanged` também. Na validação, arquivo de produção acima de 400 linhas nessa situação volta como correção ao operário (origem `inventario-quality`, natureza `qualidade`).

Não dividir cegamente, não espalhar fragmentos para baixar número, não refatorar o legado
inteiro. Generated/vendored/binary exigem classificação e motivo, nunca divisão automática.

Exemplo sintético: um módulo de 430 linhas mistura parsing e envio. Extrair o parser puro
com seu contrato pode permitir teste independente; manter um catálogo gerado de 430 linhas
pode ser correto. A contagem inicia a análise, não escolhe a arquitetura. Na validação, um arquivo de produção sem decisão recebe uma correção. Se o mesmo caminho continuar acima do limite, o loop bloqueia e pede a decisão do dono na SPEC antes de um novo run. Preserve saídas geradas e vendorizadas e registre como verificar a geração ou a origem.

## Recoleta de evidência com falha de formato

Evidência de `qualityReview`, `qualityExecutions`, `qualityInventory` ou `execucoes` fora do formato é pedida de novo uma vez, por campo, em chamada `recoleta:` com o que falhou no prompt. O revisor recolhe `qualityReview`; o operário recolhe os campos do mecânico. A recoleta passa pela mesma validação da original e não dispensa a prova: a segunda falha é `erro` com `campo`, `chamada` e `recoleta` (a de `execucoes` é o bloqueante de origem `portao-tdd` e natureza `evidencia`, e a iteração seguinte recolhe de novo), e o erro que o próprio script do inventário reporta não dispara recoleta.


## Execução e auditoria

A validação independente usa `inspecionar-git.mjs quality <paths-json> [base [pendenciasPath]]` e devolve a saída
literal em `qualityInventory`: `{files: [{path, lines, bytes, status}], uninspected, errors}`, com `untrackedHashes` quando há extras não rastreados. Esse mapa associa cada caminho medido à impressão do tipo e dos bytes do arquivo, ou do texto do link simbólico. O helper transmite SHA-256 com conferência por caminho. A comparação vale para o extra que reaparece nos dois inventários. A ausência do caminho pode decorrer de remoção ou das regras do Git.
O controlador pede o inventário com `--compacto` (issue 271). O que cabe com folga sai como sempre. Acima disso, o helper omite os arquivos alterados que não foram pedidos nem passam de 400 linhas, conta-os em `omitidos` e sai com código 0 mesmo com `errors`. Na Spec, as impressões dos extras vão para `odin-extras-<sha256>.json` no diretório temporário, e `extrasIniciais` identifica esse registro. As medições seguintes recebem a impressão em `--extras-iniciais` e listam só os extras novos ou alterados; os alterados vêm também em `preexistentes`. Conserve o diretório temporário até o fim do run: registro ausente ou adulterado recusa a medição. Se nem a saída compacta couber em 28.000 caracteres, o run bloqueia com o tamanho e o limite no `detalhe`. No portão TDD, `alteracoes --relevantes` segue a mesma ideia: devolve testes, apoio, SPEC, pendências, áreas das unidades e até 40 dos demais alterados, com o resto contado em `omitidos`. Os arquivos novos das áreas entram enquanto couberem no limite.
`uninspected` e `errors` são copiados como o script os emite, sem nota do agente: checks `review` são do auditor e não entram em `qualityInventory` nem em `qualityExecutions`. Entrada de `uninspected` que não é caminho, ou erro que não começa por `<caminho>: ` de um caminho de `uninspected` (fora da recusa global), é transcrição e dispara a recoleta.
Fora do recibo inicial conferido, cada caminho em `uninspected` precisa da sua impressão de extra ou de um erro do script para o mesmo caminho. Uma nota sem dois-pontos também é falha de transcrição. Nome com dois-pontos que aparece no diff ou entre os não rastreados bloqueia na fase em que o Git o lista: renomeie o arquivo ou, quando for uma saída descartável não rastreada, ignore-o no Git e inicie um novo run.
Status `text`, `binary`, `deleted` ou `symlink`; excluídos têm linhas/bytes zero.
Symlink interno para arquivo regular tem `lines: 0` e `bytes` positivos dos bytes reais
de `readlink`, sem ler conteúdo do alvo. Diretório, dangling, loop, tipo especial, fuga
e metadados Git continuam recusados; pendência-link nunca recebe dispensa. Reconcilie todos os
arquivos relatados e novos autorizados; erro ou arquivo não inspecionado impede verde. Cada comando Git do helper tem 15.000 ms por padrão. Se o diagnóstico nomear um comando que excedeu o limite em um repositório grande ou armazenamento lento, ajuste `ODIN_GIT_TIMEOUT_MS` para um inteiro positivo no ambiente do executor e inicie um novo run.
O comando inclui alvos, arquivos relatados, testes protegidos, apoio TDD e a SPEC autorizada
quando ela está dentro do workspace. A cobertura do inventário deve incluir todos os caminhos
solicitados, sem omitir testes ou apoio. Alvo `required` ausente ou ignorado nesse inventário volta como correção ao operário, não como `erro`. SPEC externa continua disponível ao preflight, mas
não entra no inventário do workspace nem pode servir de evidência inventariada ou de dispensa.
Quando uma decisão precisar citar a SPEC como evidência, use uma SPEC autorizada dentro do
workspace, medida no inventário; não substitua essa fonte por uma citação externa.
Novos extras exigem reconciliação explícita de escopo; não incluir notas privadas automaticamente.
`pendenciasPath` é um único arquivo local resolvido pela skill, nunca uma lista de exclusões.
Para passá-lo sem base explícita, use `HEAD`. Omita o argumento se houver colisão com alvos,
arquivos tocados/declarados, testes, apoio, SPEC ou área de implementação; esses caminhos
continuam sujeitos à inspeção e reconciliação. A dispensa vale somente para arquivo regular
não rastreado ou caminho ainda ausente. Pendência exata regular em HEAD ou índice segue
o inventário normal, sem exclusão, inclusive mudanças e remoções; entrada somente na base
continua recusada, assim como diretório, symlink e fuga da raiz. Flags `skip-worktree` ou
`assume-unchanged` em alvos explícitos ou no `pendenciasPath` recusam a inspeção com diagnóstico.
Arquivos alheios marcados presentes são comparados literalmente ao blob do índice, incluindo
tipo e modo executável; diferenças, falhas de leitura e índice unmerged recusam a inspeção.
Ausência com `skip-worktree` em sparse checkout (inclusive sparse-index) só é admitida
quando `git sparse-checkout check-rules -z` confirma que está fora das regras e o caminho
não mudou entre base e índice; se mudou, há recusa diagnosticada, nunca
registro falso de deleção. Candidatos elegíveis únicos entram em um único lote NUL;
sem candidatos, não há chamada. A resposta vazia ou terminada em NUL contém apenas
incluídos únicos da entrada, em qualquer ordem; só o complemento pode ser dispensado.
Erro, sinal, stderr, duplicata, registro desconhecido ou terminador ausente recusam o lote.
Sem `check-rules`, somente diagnóstico explícito de subcomando
indisponível habilita fallback cone: `sparse-checkout list` sem warnings e reconstrução
byte a byte das regras canônicas comprovam membership de raiz, ancestrais e descendentes.
Configuração, lista e regras do fallback são preparadas uma vez por inventário, sem cache
entre invocações; o número de subprocessos de membership não cresce com os candidatos.
O fallback distingue root-only de full cone e aplica `core.ignoreCase` somente ao ASCII.
Não-cone exige `check-rules`; nomes C-quoted, regras não canônicas, config inválida,
warnings e erros operacionais são recusados com diagnóstico, sem parser aproximado.
A inspeção não altera índice, bits ou bytes nem executa conversores. Sem argumento, mantém todas as omissões.
Copie o JSON literal; não remova entradas manualmente. A contenção física dos ancestrais
ocorre antes do diff, sem impor a sintaxe de alvos aos nomes rastreados alheios nem seguir
seus symlinks terminais. Candidatos alterados/declarados mantêm validação estrita.
Não executar filtros/conversores nem seguir symlink externo. Inventário mede leitura e
volume, não certifica qualidade semântica.

`qualityExecutions` contém exatamente um `{id, command, paths, exitCode, output}` por check
required/command: comando e alvos iguais aos aprovados, exitCode inteiro, saída não vazia.
Execute de verdade nesta validação, sem reaproveitar cache nesta versão. Exit 0 sem conferir
alvo e relatório não demonstra regra satisfeita. Encaminhe `qualityExecutions` literal,
inclusive `output`, à auditoria: ela confronta resultado concreto, alvo e relatório. Saída
não vazia também pode revelar zero testes executados; não confunda presença com efeito.
Relato completo com exit não zero é resultado válido de verificação: falha funcional volta
à correção/revalidação do loop, sem fechar verde. Falha ambiental preserva parada operacional;
não mude código/testes nem dispense check para contorná-la. Reserve erro estrutural para
relato ausente, inválido ou incoerente; não crie parser universal de relatórios.

A auditoria existente retorna `qualityReview`, exatamente um
`{id, status, evidence: [{path, line, observation}], finding}` por check. Status:
`satisfied`, `issue`, `not-applicable`. Evidência não vazia vinculada aos alvos aprovados do
check, com arquivo efetivamente inspecionado, linha textual existente e observação concreta.
Citar outro arquivo só porque consta no inventário não comprova inspeção dos alvos.
`issue` exige `finding: {summary, scenario}`; os demais usam `finding: {}`. Dispensa só se
aprovada e justificada. A exceção de citar a SPEC exige fonte local autorizada, medida como
`text` no inventário e linha dentro da contagem real. Para binary/deleted/symlink, registre classificação, limitação
e forma de inspeção na SPEC medida e cite essa fonte; nunca invente linha textual no arquivo.
Para symlink, registre também destino literal observado (ou bytes escapados/hex
identificados), resolução interna para arquivo regular e inspeção realizada; cite a linha
real da SPEC, nunca uma linha inventada no link. O modo `diff` representa novo link
declarado como `{path,type:"symlink",targetBase64}` com bytes exatos de `readlink`;
rastreados permanecem no diff Git e novos não declarados continuam omissões.
Arquivo textual intencionalmente vazio, medido como `status: text`, `lines: 0` e `bytes: 0`,
também usa essa SPEC local medida: a observação da evidência declara explicitamente que o
alvo está vazio, por que isso é intencional e como foi inspecionado. Não invente linha no
alvo nem acrescente conteúdo para satisfazer a guarda. Texto com conteúdo não recebe essa
exceção; sua evidência continua vinculada às linhas reais dos alvos aprovados.

Confronte perfis, inventário e decisões de decomposição, lendo conteúdo. A falta de uma decisão exigida pela regra de decomposição acima impede verde. Ausência/duplicata/evidência inválida é erro estrutural com diagnóstico;
issue semântico segue confirmação e pode ser refutado. Bloqueante confirmado volta ao
operário. Não transforme contagem de chamadores em aprovação ou refutação de fronteira.

P10 aceita justificativa durável em SPEC, plano, ADR, PR acessível ou comentário útil:
localização verificável (arquivo:linha ou URL com âncora) e contexto observado do porquê
P1–P5 falharam. Booleano ou nome de manifesto sozinho não é evidência. Não force comentário
no código para registrar processo. Ao fechar, preserve contrato, inventário, execuções,
cobertura por ID e limitações no relatório; Solo declara que sua revisão não é independente.
