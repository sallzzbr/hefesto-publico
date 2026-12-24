# Pós-verde, multi-curso e relato final

> Leia quando o run fechar verde e ao criar mais um curso no mesmo site.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Pós-verde (fora do harness — arquivos compartilhados, 1×)

1. Sidebar e índice: `"<python-do-venv-resolvido>" "${CLAUDE_PLUGIN_ROOT}/scripts/injetar_sidebar.py" "./courses/<curso>"`
   e `"<python-do-venv-resolvido>" "${CLAUDE_PLUGIN_ROOT}/scripts/atualizar_indice_curso.py" "./courses/<curso>"`.
2. **SEO** — update `./courses/<curso>/seo.json` and page meta descriptions
   (`${CLAUDE_PLUGIN_ROOT}/scripts/atualizar_seo.py`, com `--default-image` quando aplicável).
   Confira os avisos: canonical trocado e JSON-LD feito à mão que repete o tipo do gerado.
3. Em curso parcial, mantenha `corrigir_acentos.py` em `--dry-run`. O modo de escrita percorre o curso inteiro. Se o run usou `palavrasConferidas`, repita as mesmas em `--ignorar=<palavra>,<palavra>`, senão o script troca o que alguém já conferiu. Registre os avisos de páginas externas no relatório e preserve essas páginas. Palavra que existe com e sem acento (por/pôr) também sai como aviso: confira na frase antes de corrigir. Em curso completo, aplique apenas correções mecânicas autorizadas, incluindo `melhorar_a11y.py`. Use `remover_travessao.py` somente quando o perfil selecionado proibir travessões ou o usuário pedir explicitamente.
4. Validation — run tests and local link checks; rode também
   `${CLAUDE_PLUGIN_ROOT}/scripts/checar_svg_overflow.py ./courses/<curso>` se houver diagramas SVG.
5. **Persista o relatório** em `./courses/<curso>/relatorio-geracao.md`: por capítulo
   (critérios, findings confirmados × refutados com veredito, iterações), modelos
   e efforts por step como vieram no relatório do harness, fallbacks, recusas de tiering, e a lista do que o humano revisa antes de
   publicar (findings não-bloqueantes + build/deploy do workspace). Relatório sem casa é
   rastro perdido.
6. Commit/push e build/deploy do site são do workspace e do humano — **o harness nunca
   commita**.

## Multi-curso (prefixos de caminho e scripts)

Cada curso é publicado sob seu próprio prefixo (`/<curso>/`). Ao criar um curso
novo, não assuma o caminho do curso piloto do workspace:

- copie `analytics.js` e `cookie-consent.js` para `./courses/<curso>/` (são
  servidos a partir de `/<curso>/`);
- ao injetar GA4, passe `--scripts-prefix /<curso>` para `tools/injetar_ga4.py`
  (script do workspace, acoplado ao site — o default dele aponta para o curso piloto);
- mantenha `og:image` própria em `./courses/<curso>/og-image.png` e use
  `--default-image` ao rodar `${CLAUDE_PLUGIN_ROOT}/scripts/atualizar_seo.py`.

## Output

Produce a concise course build report:

- Course path
- Persona manifesto path
- Module list
- Diagnostics created/reused
- Pages created/reused (com iterações e findings por capítulo, vindos do relatório do harness)
- Review gaps
- Next concrete action

`<python-do-venv-resolvido>` é o do venv do workspace: `references/preparacao.md`.
