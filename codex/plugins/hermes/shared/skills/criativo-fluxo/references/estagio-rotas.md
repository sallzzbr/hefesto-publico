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

### Rotas já escritas por `hermes:direcao-de-arte`

Com o artefato `<slug>__rotas.md` pronto, invoque o mesmo estágio com `rotasPath` no lugar de `briefPath` e os
outros args iguais. Ficha aprovada e opt-in continuam obrigatórios. O diretor só lê e confere: não propõe, não
completa e não regrava. As recusas são as mesmas, antes de gastar. O harness gera um rough para cada rota com
`gerar` que ainda não tem o PNG no disco e para no Portão 2. Rough que já existia não é pago de novo e volta com
`roughAnterior: true`: diga isso ao humano e confira que ele é do prompt atual. `rota_aprovada` vai nesse mesmo
arquivo. O formato está em `${CLAUDE_PLUGIN_ROOT}/skills/direcao-de-arte/references/artefato-de-rotas.md`.

### Variação controlada de um vencedor

Brief de `hermes:evoluir-vencedor` traz `baseado_em` (o slug do pai) e `variavel` no frontmatter. Sem o arg abaixo
o diretor devolve esse brief, porque o caminho normal pede rotas bem diferentes entre si. Acrescente aos args do
estágio `rotas`:

```
variacao: {
  rotasPathPai: "marketing/registry/criativos/<slug do pai>__rotas.md",   // com rota_aprovada gravada
  variavel: "paleta",       // a mesma do brief: copy, oferta, imagem, paleta ou formato
  imagemBase: "<candidato que o pai usou, marcado no grid.md do pacote dele>"
}
```

- `rotasPathPai` precisa trazer a peça que foi ao ar: `acoes`, `textoEsperado`, `rota_aprovada` e o render no
  caminho canônico. Pai feito fora deste fluxo: registre isso antes, com o humano.
- Pai corrigido num run antigo: o pacote dele, em `<data>-<slug>/`, não guarda a composição final, e o run para antes
  de gastar. Grave na rota aprovada do artefato a ação `compor` que foi ao ar (o log do render e o que o pacote diz
  que mudou mostram qual é) e `composicao_final: true` no frontmatter.
- `imagemBase` só é preciso quando o pai tem imagem gerada e a variável não é `imagem`. A variação usa essa mesma
  foto e não paga nada: gerar a mesma cena de novo já seria uma segunda mudança. Só `imagem` paga rough e candidatos.
- Sai **uma** rota. O harness compara a arte com a do pai campo a campo e recusa, antes de gastar, a que muda outra coisa,
  a que não muda nada e a que gravaria por cima do pai. A baseline é sempre o render do pai.
- No Portão 2, mostre o render do pai ao lado da variação e a lista `variacao.mudancas` (campo, antes e depois). O
  harness não sabe qual opção é cor nem qual texto é a oferta, e não compara a copy do anúncio (headline, body,
  descrição): ponha a do pai ao lado e confirme com o humano que só a variável mudou.
- Em `produzir` os args não mudam, porque a variável vem do artefato. A crítica compara com o pai, a headline fica
  travada quando não é ela em teste, e correção que mexe em outro campo escala para o humano. Com `imagem` em teste,
  foto que contradiz a frase continua bloqueando e é refeita; defeito da copy ou da composição escala sem pagar.
- O validador do kit de início não aprova sozinho peça com baseline. Nele a variação termina em `escalado`, com o
  pacote pronto para a decisão do humano.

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
