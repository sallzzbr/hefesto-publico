# Preparação do curso

> Leia antes de tudo: o que precisa existir antes de escrever a estrutura e os capítulos.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Pré-requisitos (validar ANTES de gerar qualquer conteúdo)

Confirme cada item e **PARE com mensagem clara** se faltar — isso evita falhas
silenciosas vários passos adiante (capítulos sem voz, personas inexistentes):

1. **Perfil de voz** — resolva `perfilDeVozPath` pela cadeia de `bragir:escrever-como-autor`. `./perfil-de-voz.md` é só uma convenção. Confirme a escolha quando houver concorrência. Use o mesmo arquivo preenchido para escrita e revisão. Se não, ofereça
   rodar `bragir:analisar-voz` (gera o arquivo a partir de 3-5 docx do autor).
   Sem perfil de voz, a prosa sai genérica; **não prossiga** gerando capítulos.
2. **Personas** — existe `./courses/<curso>/personas.md` (manifesto do curso) e
   os arquivos referenciados em `./personas/`. Se faltar, crie a partir de
   `./templates/personas-curso.md` e use `bragir:gerenciar-personas` para os
   perfis em `./personas/`.
3. **Bragir instalado** — as skills `bragir:*` estão disponíveis. Se não,
   oriente: `/plugin install bragir@hefesto`.
4. **Venv do workspace** — obrigatório antes de invocar o harness (o step de
   checks roda os scripts Python; sem venv o run "falha" por defeito de setup,
   não do conteúdo). Bootstrap abaixo.

## Ambiente Python (scripts do plugin)

Os scripts em `${CLAUDE_PLUGIN_ROOT}/scripts/` rodam no venv do workspace. Primeiro uso:

    python3 -m venv .venv
    .venv/bin/pip install -r "${CLAUDE_PLUGIN_ROOT}/scripts/requirements.txt"

Transcrição de áudio (Whisper + torch, pesado, ideal com GPU) tem requirements próprio
(`requirements-transcricao.txt`) e exige `ffmpeg` no PATH. Sem venv, informe o bootstrap
e pare o passo que depende do script — nunca falhe silenciosamente.

Nos comandos, resolva `<python-do-venv-resolvido>` no venv do workspace
(`.venv/bin/python` em POSIX ou `.venv/Scripts/python.exe` no Windows). Verifique o
interpretador e as dependências de `requirements.txt` antes de executar; se faltarem,
pare com mensagem de ambiente e indique o bootstrap acima, sem instalar sozinho.

## Skills externas (bragir)

Esta skill consome o plugin bragir (mesmo marketplace):

- **`bragir:analisar-voz`** — run only if the project lacks a resolved voice profile or the user explicitly wants to refresh it.
- **`bragir:gerenciar-personas`** — create missing project-level persona files in `./personas/`.
- **`bragir:escrever-como-autor`** — used by the `escritor-de-capitulo` agent (and by `mimyr:gerar-modulo`/`mimyr:escrever-capitulo`) for final prose.

## Skills deste plugin usadas

- **`mimyr:analise-de-aula`** — produce diagnostics in `./diagnostics/`.
- **`mimyr:gerar-modulo`** — avulso: create a single module outside the harness flow.
- **`mimyr:escrever-capitulo`** — avulso: write/rewrite one chapter by hand; é também o padrão de conteúdo que o agent `escritor-de-capitulo` segue.
- **`mimyr:revisar-capitulo`** — avulso: review one chapter; é o checklist-base das lentes do agent `revisor-de-curso`.

## Input

The user should provide:
1. Course title and slug (`<curso>`)
2. Source map: docx/video/transcript files by unit
3. Target audience and personas
4. Desired module count or journey shape
5. Publishing constraints: SEO, GA4, hosting, deadline

## Fontes e diagnósticos

1. Map docx, transcripts, and diagnostics by unit. Para fontes ainda em vídeo/docx:
   `${CLAUDE_PLUGIN_ROOT}/scripts/extrair_audio.py`, `transcrever.py` e `extract_docx.py` (venv).
2. Run `mimyr:analise-de-aula` for each source unit if diagnostics do not exist.

## Course setup (shells — ANTES do harness)

Create or verify:

- `./courses/<curso>/index.html` (usando `./templates/course-index.html`)
- `./courses/<curso>/personas.md`
- `./courses/<curso>/seo.json`
- `./courses/<curso>/styles.css` (copy/adapt from an existing course only when appropriate)
- `./courses/<curso>/fonts/` com os `.woff2` que o `styles.css` usa, de nome `<família>-<peso>`, que é o
  que o check de SVG lê (`inter-400.woff2`, `fraunces-600.woff2`...). Copie do workspace. Curso com mais de
  uma família e sem Inter: o texto do diagrama declara o próprio `font-family`
- `./courses/<curso>/estrutura.md` — a estrutura do curso (`references/portao-de-estrutura.md`)
- `./courses/<curso>/modulo-N/index.html` for each planned module, só **depois** da estrutura aprovada:
  lista todas as páginas na ordem dela, inclusive as novas

Os shells são criados pela skill, 1×, fora do harness: são arquivos compartilhados — os escritores
de capítulo nunca os tocam (é a disjunção por capítulo que permite o paralelo).

Do not copy any existing course curriculum blindly. Reuse structure and templates, not topic content.
