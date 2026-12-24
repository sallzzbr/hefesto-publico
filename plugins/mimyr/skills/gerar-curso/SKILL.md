---
name: gerar-curso
description: "Generate or scaffold a new Mimyr mini-course. Use when starting a new course in a course workspace from raw academic material, transcripts, diagnostics, personas, and templates — criar um curso, gerar um mini-curso, refazer a jornada de um curso, gerar capítulos em paralelo com revisão adversarial."
---

# Gerar Curso

Scaffold and orchestrate a complete mini-course under `./courses/<curso>/` of the current course
workspace. O miolo da geração (capítulos em paralelo, checks mecânicos e revisão adversarial) roda no
**harness** `harness/curso.mjs`: invariantes em código, não em prosa, no padrão do dev-loop do odin.

Raiz do plugin: `${CLAUDE_PLUGIN_ROOT}`

## Depois de uma compactação

Resumo automático na conversa? **Releia esta skill** (invoque `mimyr:gerar-curso` de novo ou leia este
arquivo) e os arquivos da fase atual em **Leitura por fase**, antes de agir. O Claude Code só devolve o
começo de cada skill; as references não voltam. Reler não aprova portão nem refaz capítulo: confira
`Status: aprovada` na estrutura, o opt-in de custo, o run em curso e os capítulos já escritos.

## Workspace

Os paths se resolvem pela **regra única** do plugin (`references/defaults.md`): (1) campos `local_*` na
seção `## Paths do workspace` do `CLAUDE.md` do workspace; (2) campos `local_*` dos defaults do usuário
(`~/.claude/mimyr/defaults.md`); (3) convenção descoberta no cwd — `./templates/`, `./courses/`,
`./personas/`, `./transcriptions/`, `./diagnostics/`. Os paths citados nesta skill são ilustrativos do
default, não hardcode.

Se o diretório de templates **resolvido** não existir, **PARE** e informe que o cwd não é um workspace
de curso. Não invente templates.

## Portões humanos e opt-in

1. **Preparação** — voz, personas, Bragir e venv validados antes de qualquer prosa. Faltou um: **PARE com
   mensagem clara**. Sem perfil de voz não se gera capítulo. Depois mapeie as fontes e crie os shells que
   faltam (índice do curso, `personas.md`, `seo.json`, `styles.css`, `fonts/`).
2. **Portão de estrutura** — `./courses/<curso>/estrutura.md` com objetivo, critérios verificáveis e
   arquivo próprio por capítulo, antes da prosa. `Status: aprovada` só depois do OK do humano. Com ela
   aprovada, crie ou atualize o `index.html` de cada módulo.
3. **Opt-in de custo** — recomende o perfil, estime o piso de agentes e pergunte: *"posso orquestrar
   com multi-agentes? (~N agentes)"*. Sem opt-in, fallback sequencial, com os mesmos portões.
4. **Publicação** — commit, push, build e deploy são do workspace e do humano.

## Invocar o harness (resumo; o literal dos args está em `references/invocar-harness.md`)

Antes de cada run, feche o que o harness não consegue decidir:

- **Travessão:** leia o perfil de voz resolvido. `proibirTravessao: true` se ele proíbe travessão ou o
  usuário pediu; senão `false`. O mecânico não recebe o perfil. Sem o campo, o check não roda.
- **Índices:** confira se o `index.html` de cada módulo lista as páginas, inclusive as novas, na ordem da
  estrutura aprovada. Dele saem o número da página, os links anterior/próximo e a sidebar.
- **Fontes:** confira se `fonts/` do curso tem os `.woff2` com o nome que o check de SVG lê:
  `inter-400.woff2` e, se algum diagrama usa serifa, `fraunces-600.woff2`. Sem elas, ou com outro nome
  (`Inter-Regular.woff2`), um capítulo com diagrama para o run depois de tudo escrito. Se faltarem, peça
  as fontes ou combine não usar diagrama com texto.

Tool **Workflow**, `scriptPath` = `${CLAUDE_PLUGIN_ROOT}/skills/gerar-curso/harness/curso.mjs`.
Fallback de modelo é do script: não trate, não pergunte ao usuário, não faça probe de modelo.

**Desfechos** (trate por `references/desfechos-e-retomada.md`). Validada a estrutura, todos trazem
`capitulos`, com `escrito`, `revisado` e `achados` em aberto de cada um. Mostre isso ao humano.

- `verde` → pós-verde, por `references/pos-verde.md`: sidebar, índice, SEO, validação e relatório.
  Mostre também `avisos` e `checks.avisos`.
- `bloqueado` → corrija a estrutura **com** o humano e reinvoque.
- `escalado` → apresente o diagnóstico e espere a decisão do humano.
- `erro` → preserve os capítulos escritos e siga a `acao` do controlador, conferindo os efeitos no
  disco antes de repetir. Com `requerRunNovo: true`, só um run novo resolve.

**Retomar capítulos** sem reescrever: `references/desfechos-e-retomada.md`. Só entra em
`retomarCapitulos` o capítulo que você conferiu no disco contra a estrutura aprovada.

## NUNCA fazer

- Nunca invocar o harness sem estrutura aprovada, sem venv validado ou sem opt-in de custo
- Nunca escrever capítulo com o portão de estrutura aberto (capítulo sem critérios)
- Nunca re-implementar o loop em prosa quando a tool Workflow existe — o script É o protocolo
- Nunca tocar templates/build/deploy do workspace de dentro do fluxo de geração
- Nunca ignorar um `status: "escalado"` e reinvocar sem decisão humana
- Nunca fazer commit ou push por conta própria (o harness aplica prosa na working tree; commits são do humano)
- Nunca deixar relatório sem casa: todo run persiste em `./courses/<curso>/relatorio-geracao.md`

## Leitura por fase

Não aja numa fase só com este resumo: leia antes o arquivo dela.

| Quando | Leia |
|---|---|
| Primeiro passo: pré-requisitos, venv, fontes, diagnósticos e shells | `references/preparacao.md`, `references/defaults.md` |
| Escrever e aprovar a estrutura | `references/portao-de-estrutura.md` |
| Antes do opt-in | `references/plano-de-custo.md` |
| Montar os args e invocar | `references/invocar-harness.md` |
| O run terminou, em qualquer desfecho, ou há capítulos a retomar | `references/desfechos-e-retomada.md` |
| Run verde, curso novo no mesmo site, relatório final | `references/pos-verde.md` |
| Sem opt-in ou sem a tool Workflow | `references/fallback-sequencial.md` |
