# Mimyr

> Paths de workspace citados neste README resolvem pela regra única do plugin
> (`skills/gerar-curso/references/defaults.md`); os literais abaixo são ilustrativos do
> default, não hardcode.

> Plugin de cursos e didática. O nome vem de Mímir, o guardião do poço da sabedoria na mitologia nórdica — aqui moram as skills que transformam material acadêmico em mini-cursos HTML publicáveis.

Até a v3.1 do marketplace, estas skills viviam como skills locais do repo `mimyr` (o workspace de cursos, privado). Foram promovidas a plugin para servir qualquer workspace de curso no mesmo formato.

## Skills

| Skill | O que faz |
|---|---|
| `gerar-curso` | Orquestra a criação de um mini-curso completo em `./courses/<curso>/`: inventário de fontes, personas, diagnósticos, estrutura aprovada e, desde a v1.1, o harness multi-agente (capítulos em paralelo + checks + revisão adversarial), fechando com SEO e relatório. |
| `gerar-modulo` | Gera um módulo (índice + capítulos) a partir de transcrições, docx e diagnósticos. |
| `escrever-capitulo` | Escreve ou reescreve uma página de capítulo na voz do autor, com exercícios e checagem rápida. |
| `revisar-capitulo` | Revisa um capítulo antes da publicação: voz, personas, estrutura, links, acessibilidade, SEO. |
| `analise-de-aula` | Cruza docx + transcrição de uma unidade e produz diagnóstico pedagógico em `./diagnostics/`. |

## Harness do gerar-curso (v1.3)

O miolo da geração roda num script de Workflow (`skills/gerar-curso/harness/curso.mjs`) no
padrão do dev-loop do odin — invariantes em código, não em prosa:

- **Portão de estrutura** (análogo do portão TDD): `./courses/<curso>/estrutura.md` aprovada
  pelo humano, com objetivo, critérios verificáveis e contrato de pré-requisitos POR CAPÍTULO
  antes de qualquer prosa. Capítulo sem critério bloqueia o run. Um arquivo existente
  exige autorização explícita para reescrever ou retomada conferida pela sessão.
- **Retomada** com `retomarCapitulos` após decisão humana. Confirme os pares de id e arquivo
  do lote anterior. Os capítulos retomados entram direto nos checks e na revisão. Uma
  correção neles exige `reescrever: true` autorizado na estrutura.
- **Um escritor por capítulo, em paralelo** (arquivos disjuntos por construção); escritor que
  toca arquivo fora do seu capítulo é bloqueante automático.
- **Checks mecânicos** por iteração (acentos, travessão se a voz proíbe, SVG, links — scripts do
  plugin em dry-run). Só os capítulos do run reprovam; problema em página antiga vira aviso.
- **Revisão adversarial** fail-closed com lentes por perfil (didática; +voz no
  Balanceado; +precisão técnica no Máximo). Finding plausível é confirmado antes de reescrita.
- **Relato por capítulo em todo desfecho** depois da estrutura validada, também quando o run para no
  meio: o que foi escrito, o que já passou pelos checks e pela revisão, e os achados em aberto.
- **Tiering de modelo/effort por step** com whitelist em código (tabela `MODELOS_STEP`):
  escritor sonnet com promoção a opus via defaults (`gerar_curso_escritor`), checks em haiku
  com rollback (`gerar_curso_haiku: desligado`), revisão opus·high sempre. Pedido fora da
  whitelist é recusado com registro; fallbacks desligam o tier pelo resto do run e ficam no
  relatório. Defaults do usuário: `~/.claude/mimyr/defaults.md`
  (contrato em `skills/gerar-curso/references/defaults.md`).
- **O harness nunca commita**; sidebar/índice/SEO rodam fora dele, pós-verde, e o relatório
  persiste em `./courses/<curso>/relatorio-geracao.md`.

### Agents (`agents/`)

| Agent | Modelo (piso) | Papel |
|---|---|---|
| `escritor-de-capitulo` | sonnet | Escreve UM capítulo por despacho a partir do contrato da estrutura. |
| `revisor-de-curso` | opus | Lentes adversariais (didática/voz/técnica) + confirmação de findings. |
| `mecanico-de-curso` | haiku | Roda os scripts de check e reporta; nos steps whitelisted do harness. |

## Instalação

    /plugin marketplace add sallzzbr/hefesto-publico
    /plugin install mimyr@hefesto

## Dependência: bragir

As skills de voz e personas vivem no plugin **bragir** (mesmo marketplace) e são consumidas via slug:

- `bragir:analisar-voz` — gera `./perfil-de-voz.md` no workspace.
- `bragir:escrever-como-autor` — escreve a prosa final na voz do autor.
- `bragir:gerenciar-personas` — cria e edita personas em `./personas/`.

Instale junto: `/plugin install bragir@hefesto`.

## Contrato de workspace

As skills operam sobre um **workspace de curso** (o repo mimyr é o canônico) com esta estrutura mínima, relativa ao cwd:

- `./templates/` — `course-index.html`, `module-index.html`, `subpage.html`, `personas-curso.md`, `styles.css` (o design system é do workspace, não do plugin)
- `./courses/<curso>/` — output publicável, com `fonts/` (os `.woff2` do curso, de nome `<família>-<peso>`, como `inter-400.woff2`, que o check de SVG usa para medir)
- `./personas/` e `./perfil-de-voz.md` — voz e audiência (geridos pelo bragir)
- `./transcriptions/` e `./diagnostics/` — fontes e análises

Se o workspace não tiver `./templates/`, as skills param com mensagem clara em vez de inventar um template.

## Scripts Python (`scripts/`)

Ferramentas determinísticas usadas pelas skills, referenciadas via `${CLAUDE_PLUGIN_ROOT}/scripts/`:

| Script | O que faz |
|---|---|
| `extrair_audio.py` | Extrai áudio de vídeo (ffmpeg, 16kHz mono WAV para Whisper). |
| `transcrever.py` | Transcreve áudio com Whisper local (GPU) para Markdown com timestamps. Cria a pasta e o arquivo de destino antes de carregar o modelo. Destino com conteúdo nunca é sobrescrito. |
| `extract_docx.py` | Extrai texto de `.docx` (stdlib, sem deps). Notas de rodapé e de fim ganham marca no texto e saem listadas no final. |
| `corrigir_acentos.py` | Restaura acentos no texto visível. Código, tecla, endereço, e-mail e caminho ficam como estão. Palavra que existe com e sem acento (por/pôr, valida/válida) só gera aviso e nunca é trocada. `--ignorar palavra,...` dispensa as que você já conferiu. Use `--dry-run --check` para localizar ocorrências sem gravar. Com `--arquivo` por capítulo, o JSON separa falhas do lote e avisos. |
| `remover_travessao.py` | Remove travessões da prosa visível, quando a voz do autor proíbe. Depois de pontuação, sai sem virar vírgula. O que não tem troca segura, como célula só com o travessão, fica como está e é listado para decisão sua. `--dry-run --check` e `--arquivo` funcionam como no corretor de acentos. |
| `melhorar_a11y.py` | Melhorias a11y em batch: aria-labels de navegação, scopes de tabela, table-wrap. Com `--dry-run`, mostra o diff sem gravar; sem a flag, aplica a correção autorizada. |
| `atualizar_seo.py` | Valida o manifesto e prepara as páginas selecionadas antes de gravar metadados e JSON-LD. Cada página precisa de `<head>`. Canonical e metadados de Twitter que já existem acompanham o manifesto. JSON-LD feito à mão fica, e a saída avisa quando ele repete o tipo do gerado ou quando um canonical foi trocado. Para editar à mão um bloco gerado, tire dele o atributo `data-gerado-por`. |
| `checar_svg_overflow.py` | Detecta texto de SVG estourando o viewBox, medindo com as métricas reais das fontes do curso (`inter-400.woff2`, `fraunces-600.woff2`...). Em curso sem Inter, usa a família que o texto declara ou a única que houver. Texto que ele não sabe medir, como o de `textPath` ou o que tira o tamanho de uma regra de `<style>`, sai como "não medido" e também reprova. Com `--arquivo` por capítulo, responde em JSON e só eles reprovam. |
| `injetar_sidebar.py` | Regenera a sidebar (`nav.chapter-toc`) de todos os capítulos de um curso. |
| `atualizar_indice_curso.py` | Aceita horas e minutos. Um módulo sem tempo mantém a contagem do curso e suspende a duração total. Link ausente ou sem destino interrompe a atualização. |

### Bootstrap do ambiente Python (primeiro uso)

O plugin **não instala dependências** — quem instala é você, uma vez por workspace, com Python 3.9 ou mais novo:

    python3 -m venv .venv
    .venv/bin/pip install -r "<plugin>/scripts/requirements.txt"

Transcrição de áudio é pesada (Whisper + torch, idealmente GPU) e fica fora do requirements core:

    .venv/bin/pip install -r "<plugin>/scripts/requirements-transcricao.txt"

`extrair_audio.py` exige `ffmpeg` no PATH (instalação por SO). Sem o venv, as skills degradam com mensagem clara indicando este bootstrap — nunca falham silenciosamente.

## Testes

Contratos das skills e testes dos scripts vivem em `tests/` (pytest). Para rodar, a partir da raiz do repo hefesto:

    python3 -m pytest plugins/mimyr/tests -q

Requer `pytest` + as deps de `scripts/requirements.txt` no ambiente.

## Consumidores conhecidos

- **mimyr** (workspace de cursos, repo homônimo) — cursos publicados em https://curso.example.invalid/. O que é acoplado ao site (build, deploy, GA4, sitemap) continua no repo, fora do plugin.
