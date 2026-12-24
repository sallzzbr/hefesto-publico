# SPEC — formato canônico (fonte única)

> Paths do workspace resolvem pela regra única em
> `../../descobrir/references/capa-template.md`; os literais neste template são ilustrativos
> do default, não hardcode.

> **Autoria:** a spec de trabalho novo é produzida e aprovada na skill `entregar` (etapa de planejamento),
> usando ESTE formato. O `dev-loop` consome a spec aprovada — e só a autora (etapa 2) no modo
> standalone, formalizando um plano que o humano já aprovou.
>
> Salvar na seção SPEC de `<dirDesafios>/<slug>/entregas/<entrega-slug>.md` (entrega de um desafio) ou em `<dirSpecs>/YYYY-MM-DD-<slug>-spec.md` (avulsa), na branch de trabalho. Os dois diretórios chegam resolvidos pela regra 7 da capa; os defaults são `docs/desafios/` e `docs/plans/`.

## Template

````markdown
# SPEC: <título> [<entrega-slug>]

## Objetivo
<1-3 frases. Se veio de um desafio: qual hipótese testa e qual métrica do placar observa.>

## Base existente
<Saída de `reconhecer-base.mjs <shaDaBase> <arquivos das unidades>...`, colada sem editar. Termina na
linha "Medido por reconhecer-base.mjs na base <sha>; conferência <crc>.", que o preflight confere.>

## Critérios de aceite (TODOS verificáveis, TODOS com teste)
| # | Critério | Tipo | Teste que o cobre (path) | Verificação complementar |
|---|---|---|---|---|
| A1 | **Dado** <contexto inicial>, **quando** <ação ou evento>, **então** <comportamento observável que hoje falta ou está errado> | reprodução | `src/.../X.test.ts` (a escrever no portão TDD) | snapshot / curl / preview, se aplicável |
| A2 | **Dado** <contexto inicial>, **quando** <ação ou evento>, **então** <comportamento correto hoje que a mudança não pode quebrar> | preservação | `src/.../X.test.ts` | |

## Testes existentes que esta entrega altera

| Arquivo | Caso | Critério | Antes | Depois | Aprovado por |
|---|---|---|---|---|---|
| `tests/regra.test.js` | aceita entrada zero | A1 | rejeita zero | aceita zero | <pessoa que aprovou> |

## Non-goals (o que esta entrega NÃO faz)
<corta escopo explicitamente — é aqui que a regra ponytail P1 (não escreva o que não precisa existir) age>

## Restrições
<arquitetura, padrões do projeto, dependências proibidas/permitidas, performance>

## Unidades de trabalho (paralelizáveis)
| # | Unidade | Arquivos/área | Contrato/interface com as outras | Critérios que cobre |
|---|---|---|---|---|
| U1 | | `src/modulo/x.ts`, `tests/regra.test.js` | | A1, A3 |

## Contrato de qualidade
```json
{
  "version": 1,
  "profiles": ["base"],
  "conventions": [{"source": "AGENTS.md", "decision": "Preservar arquitetura documentada, identificadores novos em inglês e documentação útil em português."}],
  "checks": [
    {"id":"Q-NAMES","applicability":"required","reason":"Nomes novos expressam intenção.","paths":["src/receipt.js"],"verification":"review","command":""},
    {"id":"Q-COMMENTS","applicability":"required","reason":"Documentar somente contrato não evidente.","paths":["src/receipt.js"],"verification":"review","command":""},
    {"id":"Q-BOUNDARIES","applicability":"required","reason":"Validar entrada externa antes do domínio.","paths":["src/receipt.js"],"verification":"review","command":""},
    {"id":"Q-TESTABILITY","applicability":"required","reason":"Verificar sucesso e rejeição com oráculo independente.","paths":["tests/receipt.test.js"],"verification":"command","command":"node --test tests/receipt.test.js"},
    {"id":"Q-COHESION","applicability":"required","reason":"Manter cálculo separado de persistência.","paths":["src/receipt.js"],"verification":"review","command":""},
    {"id":"Q-ERRORS","applicability":"required","reason":"Falha de entrada não pode parecer sucesso.","paths":["src/receipt.js"],"verification":"review","command":""},
    {"id":"Q-PROJECT","applicability":"required","reason":"Preservar contratos e configuração existente.","paths":["src/receipt.js"],"verification":"review","command":""}
  ],
  "decomposition": []
}
```
<Exemplo sintético: substituir fontes, alvos, motivos e comando pelos reais. Acrescentar perfis
por área e seus IDs; nenhuma instalação implícita. Para arquivo textual tocado >400 linhas que
seja novo, cruze o limite ou cresça >40 linhas sobre a base, incluir {path, trigger, decision,
verification} em decomposition (SPEC e Markdown ficam fora). Se o repositório usa alias de
import (`~/`, `@/`) nos testes, declarar em "importAliases": [{"prefix": "~/", "target":
"apps/app/src", "source": "apps/app/tsconfig.json"}]. Fonte: quality-contract.md.>

## Validações do projeto
<lint/typecheck/test/ci:local detectados — o "verde" mecânico do loop>

## Riscos
<o que pode dar errado nesta entrega e como mitigar/observar — técnico, de produto ou de dado>

## Dependências
<PRs, releases, packages, acessos, dados, pessoas ou decisões externas de que a entrega depende>

## Definição de pronto
<o que precisa ser verdade pra declarar a entrega concluída, além dos critérios de aceite:
validações verdes, evidência registrada, doc/instrução de uso quando aplicável, rollout/rollback quando aplicável>

## Decisões
### Tomadas
| Data | Decisão | Por quê |
|---|---|---|
### Abertas
| Decisão pendente | Quem decide | Bloqueia o quê |
|---|---|---|

## Gate de prontidão (readout — preencher ANTES do OK final da spec)
- **Suficiente:** <o que já está claro o bastante pra executar com segurança>
- **Incompleto:** <o que ainda falta ou está vago>
- **Risco de avançar agora:** <1-2 frases honestas>
- **Pendências bloqueadoras:** <impedem começar — zeradas ou não há aprovação>
- **Pendências aceitas conscientemente:** <o dono decidiu avançar mesmo assim — registrar o porquê>
````

## Regras do formato (inegociáveis)

- **Contrato de qualidade obrigatório em software**, com seção/bloco únicos e formato de
  `quality-contract.md`. Validar com `spec-ids.mjs <spec> --quality` antes do TDD. Perfis por
  área, convenções e decisões de decomposição são parte da aprovação, não checklist posterior.
  Nenhuma regra base omitida; dispensa só contextual e justificada; alvos relativos concretos.

- **Retomada de SPEC antiga.** Preserve a versão aprovada. Antes de chamar agentes, rode
  `spec-ids.mjs <spec> --quality` e mostre só o ajuste necessário. Se a tabela de unidades
  mistura caminhos com e sem crases, confira cada arquivo no Git e na decisão original.
  Liste cada caminho entre crases na mesma unidade. Escopo incerto pede confirmação.
  Revalide a SPEC revisada e obtenha aprovação do que mudou antes de um run novo.

- **Base existente medida, não escrita.** Em SPEC de software nova, a seção vem do
  `reconhecer-base.mjs`, rodado com a base da entrega e os arquivos da tabela de unidades, e é
  colada sem edição: o `spec-ids.mjs` recalcula o CRC do texto e reprova a seção editada, sem a
  linha de medição ou duplicada. São fatos (pacote, runner, comando derivado, aliases conferidos,
  linhas, testes que importam os alvos), não decisão: tipo, testes existentes alterados e
  decomposição continuam nas seções próprias, aprovados pelo dono. O SHA medido deve coincidir com
  a origem aprovada do Loop. A sugestão de `importAliases` omite prefixos com destinos em
  conflito. Confira a tabela por pacote antes de usar a sugestão. Comando derivado é sugestão: o Step 4a o valida rodando na base um
  teste existente. Import por nome de pacote e módulo Python não são seguidos. SPEC antiga sem a
  seção segue válida.

- **Declare testes existentes em toda SPEC de software nova.** Busque na suíte pelos
  arquivos, símbolos e comportamentos da entrega. Rode os casos candidatos na base. Quando for possível antecipar o comportamento novo numa
  cópia descartável, execute os candidatos nela também. Identifique quais expectativas
  serão invalidadas. Registre caminho relativo
  exato, nome do caso segundo o runner, critério, expectativa anterior e nova e quem aprovou.
  Atribua o arquivo a uma única unidade que cobre o critério. Quando a lista estiver vazia,
  substitua a tabela pela linha `Nenhum, conferido com <comando>`. SPECs antigas sem a seção
  seguem válidas. Escreva a nova reprodução em arquivo separado dos testes legados a editar.
  Um arquivo de teste da base que fica fora desta tabela pode receber casos novos no portão,
  quando a convenção é um arquivo por módulo: só acréscimos, conferidos por script contra a base.

- **Legado como prova de critério de preservação.** Quando o critério é de `preservação` e a
  evidência dele é o próprio teste legado (por exemplo, "a suíte legada continua verde com só o
  setup ajustado"), aprove o legado na tabela de testes existentes com esse critério na coluna
  Critério e atribua o arquivo à unidade que cobre o critério. Não escreva teste duplicado: no
  portão TDD o operário declara o legado em `provasLegadas[]`, com o comando que roda só esse
  arquivo e os casos, entre eles o caso aprovado (por isso a coluna Caso traz o nome segundo o
  runner), e ele precisa sair verde em cada validação depois do ajuste aprovado. Para aprovar o
  arquivo inteiro, escreva `todos` na coluna Caso, sozinho ou com comentário entre parênteses
  (`todos (só o setup)`): a prova roda o arquivo sem filtro de caso e lista todos os casos que o
  runner executar, inclusive os que entrarem depois; não misture `todos` com caso nomeado do mesmo
  arquivo para o mesmo critério, e não prove outro critério de preservação pelo mesmo arquivo.
  `todos` é palavra reservada na coluna Caso. A entrega
  continua precisando de pelo menos uma reprodução nova. Critério de
  `reprodução` continua exigindo reprodução nova, vermelha no portão, em outro arquivo; legado
  aprovado para outro critério não prova este; verificação complementar declarada no portão não
  conta.

- **Critério é um exemplo Dado/Quando/Então** (A9): cada linha da tabela escreve o contexto (**Dado**), a ação ou evento (**quando**) e o resultado observável (**então**). Se o dono descreve o critério em prosa, reescreva neste formato e confirme com ele. É convenção de leitura: SPEC antiga em prosa continua aceita pelo `spec-ids.mjs` e pelo harness, que só leem o `#` e a coluna `Tipo`.
- **Critério não-verificável não entra.** "Ficar bonito" vira "passa no review visual
  (preview/screenshot) sem finding bloqueante"; "ser rápido" vira número medível.
- **Tipo do critério (coluna `Tipo`):** `reprodução` (default quando a coluna ou a célula
  falta) é o comportamento que hoje está ausente ou errado: o teste falha por asserção antes da
  implementação e passa depois. `preservação` é o controle de um comportamento correto hoje que a
  mudança não pode quebrar: o teste começa verde e continua verde. Se um arquivo de teste que já
  existe protege esse comportamento e a entrega não mexe nele, a coluna de teste aponta para ele:
  é o controle, sem teste novo. A SPEC aprovada decide o tipo,
  com o dono; quem escreve o teste não o reclassifica (divergência bloqueia o portão com
  `tipo-divergente`). Só a coluna conta: o sufixo `(R)`/`(P)` no texto do critério não é lido.
  Suíte só de controles não demonstra que a mudança é necessária e não abre o portão sem
  autorização registrada do dono num Loop em perfil `maximo` (no Solo, a entrega passa para o
  Loop; regra canônica em `escada-ponytail.md`) ou rebaseline aprovado na retomada.
- **Todo critério mapeia pra pelo menos um teste executável.** Critério que não dá pra testar
  automaticamente (ex.: visual) precisa declarar explicitamente a verificação complementar
  (preview/screenshot/review) — e é exceção justificada, não regra.
- **Unidades têm contratos explícitos entre si** (tipos, interfaces, props) — é isso que permite
  implementação paralela sem conflito.
- **Coluna `Arquivos/área` com caminhos completos entre crases**, relativos à raiz do workspace,
  um por arquivo; diretório termina em `/`. O preflight (`spec-ids.mjs`) lê essa célula literal e
  é ela que decide a unidade dona de cada arquivo (inclusive dos testes legados aprovados). Texto
  fora das crases é comentário e não pode parecer caminho (barra ou `nome.ext`); colchetes de rota
  dinâmica são literais. Célula vazia, crase sem par, `..`, caminho absoluto, glob (`*`, `?`, `{}`),
  ID de unidade repetido, mais de uma coluna de arquivos ou de uma tabela de unidades bloqueiam.
  SPEC antiga sem a tabela neste formato segue aceita, exceto quando aprova testes legados.
- **Uma unidade = implementável e testável de forma independente.** Se duas unidades tocam o
  mesmo arquivo, ou viram uma, ou a coluna Contrato define quem cria e quem consome. Sem contrato, o
  preflight bloqueia; com ele, o loop roda as duas em sequência, na ordem da tabela.
- **A tabela `critério ↔ teste` é viva:** o portão TDD a atualiza com os paths reais dos testes
  escritos; critério sem teste = portão aberto = implementação não começa.
- **Path da tabela é relativo à raiz do workspace**, inclusive em monorepo: é o arquivo protegido
  por hash. Com o runner instalado só num pacote pnpm, o comando do portão roda dentro dele e cita
  o alvo relativo ao pacote: `pnpm -C apps/app exec jest src/x.test.ts -t caso` para
  `apps/app/src/x.test.ts`. O `--filter` não é aceito.

## Variante não-software (SPEC-lite)

Entrega não-software (dashboard, documento/processo, prompt/skill/agente, script/consulta sem
teste executável, experimento — trilha de `../../entregar/references/tipos-de-entrega.md`) usa
os MESMOS blocos deste template, com as adaptações abaixo:

- **A tabela de critérios troca teste por verificação** — sem coluna de teste executável:

  | # | Critério | Forma de verificação | Evidência esperada |
  |---|---|---|---|
  | A1 | <comportamento/resultado observável> | <como será conferido: revisão do dono, números batem com a régua, execução contra casos, instrumentação conferida> | <o que entra no log: print, output, review por escrito, número re-medido> |

  É o **portão de verificação** da trilha não-software: critério sem forma de verificação →
  volta pro Step 4c; a evidência registrada no log é o que autoriza o estado `validado`.
- **Contrato de qualidade:** use as regras pertinentes como régua explícita de revisão do
  artefato; o JSON executável e os perfis de software não entram no harness para SPEC-lite.
- **Unidades de trabalho é opcional** — só quando fizer sentido fatiar o artefato.

Marcar o título como `# SPEC-lite: <título> [<slug>]` — é esse marcador que sinaliza a
variante. SPEC-lite **nunca** entra no harness do `dev-loop` (exclusivo de software): o
harness a devolve como `bloqueado`, mandando a entrega rodar no modo Solo da `entregar`.
