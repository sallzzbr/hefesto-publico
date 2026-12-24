---
name: revisar-capitulo
description: "Review a Mimyr course chapter before publication. Use when checking generated HTML pages for voice, personas, structure, links, accessibility, SEO, exercises, and consistency — revisar um capítulo, revisar uma página antes de publicar."
---

# Revisar Capítulo

> Os paths de workspace citados abaixo (`./courses/`, `./personas/`, `./templates/`, `./diagnostics/`, `./transcriptions/`) resolvem pela regra única do plugin (`../gerar-curso/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado) e são ilustrativos do default, não hardcode.


Review an existing chapter page and return actionable fixes before publication.
Revisar produz achados e propostas; não altera o capítulo original. Só aplique correções
quando o usuário já tiver autorizado a escrita. Pedido de revisão, inclusive antes de publicar,
não autoriza remover `--dry-run` dos checks abaixo.

## Required reads

Read:
1. The chapter HTML file
2. `perfil-de-voz.md`
3. `./courses/<curso>/personas.md`
4. Referenced files in `./personas/`
5. Neighboring chapter pages for navigation and tone continuity
6. `./courses/<curso>/styles.css` when checking class usage

## Review checklist

Check:

- **Voz** — tom, ritmo e recursos retóricos prescritos pelo perfil local selecionado.
- **Personas** — primary personas get the promised tone, depth, and reassurance; secondary personas are not ignored when the course manifesto asks for them.
- **Structure** — hook, concept, examples, optional cross-ref, required `mini-exercicio`.
- **Exercise** — specific, doable without installing anything, safe, connected to the concept.
- **Links** — every `href` resolves relative to the file location.
- **Acessibilidade** — check acessibilidade with semantic headings, alt/aria where needed, skip link preserved, tables/figures readable.
- **SEO** — title and meta description are specific and not duplicated.
- **Navigation** — page number, progress, previous/next links, breadcrumb.
- **HTML hygiene** — no unresolved placeholders, no broken class names, no duplicated IDs.

## Checagens determinísticas (scripts do plugin)

Para achados mecânicos em batch, os scripts em `${CLAUDE_PLUGIN_ROOT}/scripts/` complementam a revisão
(requerem o venv do workspace — bootstrap no README do plugin):

- `corrigir_acentos.py <dir> --dry-run` — palavras sem acento no texto visível. As que existem das
  duas formas (por/pôr, valida/válida) saem como aviso: decida pela frase, não troque em lote;
- `remover_travessao.py <dir> --dry-run` — somente se o perfil selecionado proibir travessões ou o usuário pedir explicitamente.
  O que não tem troca segura, como célula só com o travessão, aparece no fim para decisão humana;
- `melhorar_a11y.py <arquivo> --dry-run` — diff proposto de aria-labels de navegação, scopes de tabela e table-wrap, sem gravar;
- `checar_svg_overflow.py <dir-do-curso>` — texto de SVG que estoura o viewBox, colide com outro ou ficou sem medida.

Os dry-runs de correção retornam exit 0 mesmo quando encontram mudanças: leia o diagnóstico,
não interprete o código como ausência de achados. Aplicar `melhorar_a11y.py <arquivo>` sem
`--dry-run` grava o HTML e pertence ao caminho de correção autorizada, não ao check de revisão.

## Output format

Report findings in this order:

1. **Bloqueadores** — must fix before publication.
2. **Melhorias recomendadas** — quality improvements.
3. **Ajustes editoriais** — voice, clarity, examples.
4. **Checks OK** — what passed.

For each issue, include:
- file path
- line or nearby marker when possible
- proposed correction

If no issues are found, say that clearly and mention any residual risk.
