# Portão de estrutura

> Leia antes de escrever, mudar ou aprovar a `estrutura.md` do curso.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Portão de ESTRUTURA (o análogo do portão TDD)

Curso não tem teste executável; o "vermelho" que trava a escrita é a **definição fechada antes
da prosa**. Autore `./courses/<curso>/estrutura.md` com o humano e **aprove antes de invocar o
harness** — capítulo sem critério = portão aberto = nada escreve (o harness bloqueia em código).

Por capítulo, registre ANTES de qualquer prosa:

- `id` e `titulo`; `arquivo` (relativo ao curso, ex.: `modulo-1/o-que-e.html` — **disjunto**
  dos demais, é o que permite escritores em paralelo). O controlador rejeita IDs repetidos,
  objetivos/critérios vazios ou em branco, paths absolutos/traversal na estrutura e destinos
  lexicais repetidos, mesmo quando o extrator informa `ok: true`;
- **objetivo de aprendizagem** — UM learning job;
- **critérios verificáveis** — checklist que uma revisão consegue julgar;
- **pré-requisitos** — o que assume que os capítulos anteriores ensinaram (o contrato entre
  capítulos, análogo do contrato entre unidades do dev-loop);
- **não cobre** (non-goals do capítulo), **tom**, **personas**, **fontes** (diagnóstico/
  transcrição/docx);
- `reescrever: true` quando o arquivo já existe e o humano autorizou sobrescrevê-lo.
  Para reaproveitar capítulos de um run anterior, siga `references/desfechos-e-retomada.md`.

Feche com a marca literal `Status: aprovada` só depois do OK do humano — o harness valida a
marca e bloqueia sem ela.

Aprovada a estrutura, crie ou atualize o `index.html` de cada módulo, com as páginas na ordem dela.
Índice feito antes, ou com a ordem antiga, dá número de página e link anterior/próximo errados.

**Regra do planner:** a estrutura é autorada pelo titular **Fable** — sessão Fable autora
direto; sessão não-Fable despacha um agente promovido via `model: "fable"` pra decompor e
consolida o retorno. Erro de estrutura multiplica em TODOS os capítulos.
