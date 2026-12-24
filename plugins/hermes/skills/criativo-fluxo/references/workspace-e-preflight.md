# Workspace e pré-requisitos

> Leia antes de tudo: resolve os diretórios e roda o preflight.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Workspace (contrato de layout)

Esta skill opera sobre um workspace de marketing no layout hermes. Os diretórios-base se
resolvem pela **regra única** do plugin (`references/defaults.md`): (1) campos `local_*` na
seção `## Paths do workspace` do `CLAUDE.md` do workspace; (2) campos `local_*` dos defaults
do usuário (`~/.claude/hermes/defaults.md`); (3) convenção descoberta no cwd (os nomes
abaixo). Os paths citados nesta skill são ilustrativos do default, não hardcode. A
estrutura relativa a cada base é fixa:

- `branding/` — `principios-criativos.md`, `arquetipos-criativos.md`, `tom-de-voz-aplicado.md`
- `contexto/identidade-visual.md` — cores/fontes/formatos da marca
- `marketing/criativos/{briefs,base,renders}/` — briefs, imagens-base e renders finais
- `marketing/referencias/banco-visual/_indice.csv` — referências visuais (vencedoras primeiro)
- `marketing/registry/criativos/` — artefatos e reports (`__ideia.md`, `__rotas.md`, `__rota<n>__validacao_iter<N>.md`, `_validacoes.csv`)
- `marketing/producao/pacotes-aprovacao/` — pacotes de decisão humana
- `scripts/` — `gerar_imagem.py` (somente para imagem IA), `compor_*.py`, `validar_criativo.py` (Pillow), com `.venv`

Se a base de branding ou o diretório de criativos **resolvidos** não existirem no cwd,
**PARE** e informe que o cwd não é um workspace de criativos — não invente layout. Chaves de
API de imagem (`.env` do workspace) e dados são do workspace; o plugin não carrega
credenciais.

## Pré-requisitos (validar ANTES de invocar o harness)

Execute primeiro o preflight somente leitura do plugin, passando as mesmas bases já
resolvidas pela regra acima. Sem gerador, escolha `--capability texto` antes das rotas e confirme a rota de texto. Se precisar das duas capacidades, omita `--capability`. Quando
o arquétipo já estiver definido, restrinja a checagem a `texto` ou `imagem-ia`:

```
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/verificar_workspace.py" \
  --workspace . \
  --marketing "<local_marketing resolvido>" \
  --branding "<local_branding resolvido>" \
  --contexto "<local_contexto resolvido>" \
  --scripts "<local_scripts resolvido>" \
  --manifesto "<local_manifesto resolvido>" \
  --perfil "<local_perfil resolvido>" \
  --venv "<venv resolvido>" \
  --python "<python do venv resolvido>"
```

Na checagem específica, acrescente `--capability texto` ou `--capability imagem-ia`.
O manifesto de scripts (`manifesto-scripts.json`, path por `local_manifesto`) é obrigatório: ausente, JSON inválido ou sem a lista `scripts` entra em `missing` como `scripts.manifesto`, antes de qualquer rough pago. O perfil do negócio (`perfil-do-negocio.md`, path por `local_perfil` na mesma regra única; formato em `${CLAUDE_PLUGIN_ROOT}/references/perfil-do-negocio.md`) é
validado junto: campo ausente ou inválido entra em `missing` como `perfil.<campo>`. O JSON devolve
o perfil lido em `perfil`; dele sai a lista `segmentos` que a skill injeta no harness como `args.segmentos`.
`--venv` e `--python` precisam descrever o mesmo ambiente: o primeiro localiza o pacote PIL;
o segundo localiza o executável que o harness receberá.

Qualquer exit diferente de `0` ou saída que não seja JSON válido bloqueia o fluxo. Quando houver
JSON com `missing`, apresente todos os itens e pare antes de qualquer chamada paga. Exit `0`
confirma apenas presença e layout do contrato; não valida credenciais, qualidade visual nem
funcionamento interno dos scripts. O verificador não executa scripts do workspace, não instala
dependências e não cria diretórios. Para conferir ou montar um fixture seguro, use o contrato
sintético em `references/workspace-minimo.md`. Ele documenta interfaces; não é um gerador de
imagem fornecido pelo plugin.

1. **Brief existe** — de `hermes:sugerir-criativos` ou escrito à mão, com produto, público,
   objetivo e UMA mensagem. Brief vago o diretor devolve bloqueado (por design). O brief é
   **insumo** do Portão 1 (`references/aprovacao-da-ideia.md`), nunca substituto dele.
2. **Venv do workspace** — Python do venv resolvido com Pillow instalado (os steps mecânicos rodam
   `compor_*.py` e `validar_criativo.py`; sem venv o run "falha" mentindo — defeito de setup,
   não de conteúdo). Sem venv: informe o bootstrap (`python3 -m venv .venv && .venv/bin/pip
   install pillow`) e pare.
3. **Banco visual populado** — ao menos a vencedora principal em
   `marketing/referencias/banco-visual/`. Vazio não bloqueia, mas degrada a ancoragem
   (o diretor sinaliza `baselinePath: null` e o critério D vira sinalização).
4. **Compositor e validador testados num PNG de exemplo** — em workspace novo, ou quando um dos dois scripts
   mudou, componha um exemplo fora de `renders/` e valide com `--texto-esperado` e `--log-render`, sem custo.
   Só siga para imagem IA se o validador imprimir `checks` com `texto_fiel` em `pass`: sem isso a peça não
   fecha, e a falha só apareceria depois das imagens pagas. O contrato está em `references/workspace-minimo.md`.
5. **Arquétipo com imagem IA** exige chave no `.env` do workspace (`OPENAI_API_KEY` ou
   `GEMINI_API_KEY`). Arquétipo `texto` roda com **zero API de imagem**.

Para um projeto novo, consulte [Comece aqui](${CLAUDE_PLUGIN_ROOT}/README.md) e confirme a criação do workspace. Sem motor de imagem, proponha `arquetipo: texto`, `semGeracao: true` e apenas `compor_texto` com `textos.titulo` e `validar`. Use o título em `textoEsperado` e o caminho do PNG seguido de `.json` em `logRender`. O compositor do kit só muda título e formato: defeito visual apontado na crítica termina em `escalado` até o script ganhar uma opção para corrigi-lo. Preserve o portão de ideia e a aprovação da rota. Se foto for essencial, registre o bloqueio. Sem Pillow, indique o preparo manual do venv no guia de início e entregue o brief, sem simular render.
