# Estágio A e Portão 2

> Leia antes de invocar o estágio `rotas` e antes de apresentar os roughs.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## ▶️ Estágio A — rotas

Com brief + venv validados, **ficha da ideia aprovada** (Portão 1) e opt-in de custo, invoque
a tool **Workflow**. Sem `aprovada_em` na ficha, não invoque. A skill **sempre injeta**
em `dirs` as cinco chaves resolvidas, inclusive quando coincidem com os defaults; só callers
antigos podem omitir esse arg:

```
Workflow({
  scriptPath: "${CLAUDE_PLUGIN_ROOT}/skills/criativo-fluxo/harness/criativo.mjs",
  args: {
    estagio: "rotas",
    briefPath: "marketing/criativos/briefs/<AAAA-MM-DD>-<tema>-cN.md",
    python: ".venv/bin/python",
    hoje: "<data ISO de hoje>",
    segmentos: <perfil.segmentos do preflight, o array>,   // lista permitida; cada rota escolhe um (renders/<segmento>/<slug>.png)
    perfil: "balanceado",             // ou o criativo_perfil dos defaults do usuário
    tiering: { ... },            // só quando os defaults do usuário divergem do embutido
    dirs: {
      marketing: "<local_marketing resolvido>",
      branding: "<local_branding resolvido>",
      contexto: "<local_contexto resolvido>",
      scripts: "<local_scripts resolvido>",
      manifesto: "<local_manifesto resolvido>"
    }
  }
})
```

### 🚦 Portão 2 — visual (rota)

> **Nomes no runtime:** o harness só conhece este segundo portão — é a fase `Portão` dos logs e
> do campo `fase` dos desfechos. "Portão" sem número num relatório de run **sempre** é o de
> rota; o de ideia não aparece lá porque acontece antes de invocar o harness.

Desfecho `aguardando-rota` → **apresente os roughs ao humano**: Read em cada PNG de rough,
monte **uma imagem só com as rotas lado a lado** (mesma altura, na ordem das rotas) e mostre
com nome, estilo do anúncio, arquétipo, referência e porquê de cada rota (e `conflitoTrilho` se
veio). Leia o estilo em `formatoAnuncio` na resposta interna. Preserve `estilo` no artefato e
as opções do compositor conforme o manifesto. Rota sem geração (`semRough: true`, arquétipo `texto` ou `semGeracao`) não chega sem
imagem: rode a ação `compor` dela com a saída trocada por um PNG de rascunho fora da pasta de
renders (custo zero, nenhum render final gravado) e use essa prévia no lado a lado. Cada rota vem amarrada à hierarquia de leitura aprovada no Portão 1 — rota que trai a ficha
não vai pro humano, volta pro diretor. O humano escolhe VENDO. Grave então no frontmatter de
`<slug>__rotas.md`:
`rota_aprovada: <n>` e `aprovada_em: <data>`. **Nunca** grave sem escolha explícita do
humano — o portão do estágio B existe exatamente pra isso.
