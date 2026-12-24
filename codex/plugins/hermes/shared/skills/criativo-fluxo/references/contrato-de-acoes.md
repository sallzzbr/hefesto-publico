# Contrato de ações e manifesto de scripts

> Leia ao montar ou corrigir rotas, `acoes` ou o manifesto e ao tratar bloqueio de entrada.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Contrato estruturado de ações e manifesto de scripts

O harness **não executa comando de shell escrito por agente**: toda rota traz `acoes` (obrigatório,
e o `segmento` da peça, um dos `segmentos` do perfil do negócio, que nomeia `renders/<segmento>/<slug>.png`). O agente só
preenche campos; o harness monta o argv, cita todo valor (aspas simples, um argumento cada) e
entrega ao mecânico o comando pronto num bloco `sh`. Rota sem `acoes` (comando em texto livre) encerra
o run em `erro` nomeando `acoes`, antes de qualquer rough ou composição.

```
gerar:   {op:"gerar",   prompt, saida, referencias:[path], tamanho, provedor?,
          rough?:{tamanho?, provedor?}}
compor:  {op:"compor",  compositor:"<nome do manifesto>", base?:"{{BASE}}", saida,
          textos:{chave:valor}, formato, opcoes:{chave:escalar}, sobrescrever:bool}
validar: {op:"validar", render?, formato?, arquetipo?, textoEsperado?, logRender?, baseline?}
```

No máximo uma ação de cada `op` por rota. `gerar` vira `<python> <scripts>/gerar_imagem.py <prompt>
<saida> [--edit <ref>]... [--tamanho T] [--provedor P]`; é dela que sai o rough (estágio A) e os
candidatos (estágio B). `compor` exige `base: "{{BASE}}"` em arquétipo com imagem IA; o harness
troca pelo candidato selecionado. `validar` é opcional e sobrepõe formato, arquétipo, texto,
baseline e log da rota. Rota de arquétipo `texto` ou `semGeracao: true` pode trazer `acoes` só com
`compor` (e `validar`): não há rough a gerar nem gasto, o portão devolve `roughExiste=true` e o
render composto é o primeiro preview. Rota com imagem IA exige a ação `gerar` no estágio A; no
estágio B, `acoes` sem `gerar` gera os candidatos com o `promptIa` da rota, montado em código.

`promptIa`, na rota, é o mesmo texto de `gerar.prompt`: o rough sai de um e as imagens finais do outro. Se os
dois divergem, a rota é `bloqueado` nos dois estágios, antes de gastar (espaço e quebra de linha não contam).
`tamanho` e `provedor` da ação são os da versão final. Para baratear só o rascunho, use `gerar.rough`, que
aceita apenas `tamanho` e `provedor`; o que faltar nele vem da ação. O `n` da rota é um inteiro a partir de 1 e
entra no nome dos candidatos, dos relatórios e do pacote.

**Manifesto** `manifesto-scripts.json` — path em `dirs.manifesto` (default
`<dirs.scripts>/manifesto-scripts.json`, resolvido pela regra única de paths). O harness não lê
arquivo: o operário do portão lê e devolve o conteúdo em `manifesto`.

```json
{ "scripts": [ {
  "nome": "compor_texto", "executavel": "compor_texto.py",
  "campos": {
    "saida":   { "flag": "--saida" },
    "base":    { "flag": "--base" },
    "formato": { "flag": "--formato" },
    "textos":  { "titulo": { "flag": "--titulo" } },
    "opcoes":  { "fonte":  { "flag": "--fonte" } }
  },
  "sobrescrever": "--sobrescrever",
  "logRender": "logs/render.jsonl"
} ] }
```

`sobrescrever` no manifesto é a flag com que o script regrava a saída, ou `true` se ele sempre regrava. O harness
a acrescenta quando o render já existe: na reprodução e em toda correção. Compositor sem essa declaração é
`bloqueado` antes de gastar: já antes do rascunho, se a rota paga imagem, e no portão, se o render já existe.

Antes dos roughs, o diretor devolve o manifesto completo em `manifesto`. O controlador valida todas as ações, o render canônico e a base de cada rota. Cada rough usa uma saída distinta em PNG, fora da pasta de renders finais. O mecânico confirma em `artefatos` apenas o arquivo solicitado para aquela rota. Se o caminho divergir, reconcilie o resultado antes de apresentar os roughs. O executável de cada compositor é relativo a `dirs.scripts`, sem repetir a pasta. O preflight confere caminhos de domínio dentro do workspace, scripts e Python não vazios e a declaração de `campos.saida`.

Na produção, devolva exatamente um path por candidato comandado. Ausências, repetições, arquivos inesperados ou falhas exigem reconciliação antes de nova tentativa. O controlador exige que o pré-voo confirme em `artefatos` apenas o render composto e confere os `checks` mesmo com `falhas` vazio. Para aprovar, precisa haver pelo menos um check executado (`pass` ou `warn`), inclusive quando não há texto esperado. Um `fail` omitido entra na correção de overlay. Se o resumo indicar sucesso apesar da reprovação, ou se o status for desconhecido, o run termina em erro.

Cada campo mapeia para `{flag}` ou `{posicao: n}` (posicionais vêm antes das flags). Flags devem ser únicas inclusive em relação à de sobrescrita. As posições começam em zero, sem lacunas ou repetições. Compositor
fora do manifesto, opção/texto/campo não declarado, ou ação `compor` sem manifesto: o run
retorna **`bloqueado`** nomeando o item, antes de gastar geração. A saída do render é o campo
`saida` da ação, nunca "o último argumento que não seja flag".

**Validação de entrada** (erro antes de qualquer agente): `hoje` é `AAAA-MM-DD` de calendário
real; `briefPath`, `rotasPath`, `dirs.*` e saídas das ações são relativos ao cwd (sem `..`, sem
caminho absoluto, sem espaço nas bordas, sem `-` inicial; os paths que entram crus na prosa dos
prompts, como `rotasPath`, `briefPath`, `dirs.*`, o artefato de rotas e a baseline, também sem `$`);
`slug` e o `segmento` da rota (com ou sem `args.segmentos`; com o arg, a rota com segmento fora da lista é recusada, e `args.segmento` no singular é recusado sem alias) só `^[a-z0-9][a-z0-9_-]{0,80}$`; a saída da ação `compor` é exatamente `<marketing>/criativos/renders/<segmento>/<slug da rota>.png`, sem subpasta, com outro slug nem outra extensão (fora disso o portão bloqueia antes de gerar), e o `renderJaExiste` do portão olha esse arquivo. `python` é UM executável (o venv do workspace): comando
composto como `uv run python` ou `python -m x` é recusado com mensagem clara (crie um wrapper
executável); caminho com espaço no meio é aceito quando começa como caminho (`/dir com espaço/py`,
`./meu venv/bin/python`). O portão também devolve `symlinksForaDoCwd` (paths do workspace que
resolvem para fora do cwd): não vazio encerra em erro.

Valor que começa com `-` não vira opção do script: em flag longa o argv leva `--flag=valor`; em
posição ou flag curta a ação é recusada (`erro`); path que começa com `-` é recusado. Valor com
quebra de linha segue entre aspas (um argumento só) e cada comando de geração chega ao mecânico
em bloco `sh` próprio. O diretor de arte recebe este contrato e o caminho do manifesto no estágio
A, e devolve `acoes` quando o workspace declara o manifesto.

**`--log-render`:** com texto esperado, o validador recebe `--log-render` (do `logRender` da ação
`validar`, ou do manifesto do compositor). O `logRender` aceita os marcadores `{slug}`, `{segmento}` e `{hoje}` (data ISO), expandidos em código: um log datado ou nomeado por peça (`logs/{segmento}/{hoje}-{slug}.jsonl`) cabe no manifesto sem caminho fixo. Arte com texto
(`compor.textos`) exige `textoEsperado` na rota ou na ação `validar`: sem ele ninguém confere o que saiu
escrito, e a rota é `bloqueado` nos dois estágios, antes de gastar. Texto passado em `compor.opcoes` não é reconhecido
como texto: sem `textoEsperado`, a peça segue com a sinalização "texto da arte não conferido". Rota com texto esperado **sem** `logRender`
declarado é `bloqueado` no portão, antes de gerar. O pre-flight devolve `checks` (o mecânico é
instruído a devolvê-lo sempre; o schema ainda o aceita ausente). Pre-flight sem `checks`, ou com
`checks` sem o check `texto_fiel` em `pass`/`warn` (ausente, `skip` ou outro status), **não fecha
verde**: vira veredito `unknown` e escala com pacote. Posições do manifesto (`posicao`) são únicas
e sem buraco (0..n-1); a ação que omite um posicional do meio é recusada.

A ação `validar` fica congelada na aprovação da rota, inclusive o texto esperado, o formato, o arquétipo, a baseline e o log. Se uma correção alterar esses critérios, escale para revisão humana.
