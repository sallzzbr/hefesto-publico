---
name: mercado
description: "Record supermarket receipts and the product catalog. Use when o usuário mandar nota ou cupom de mercado (foto, PDF, print ou ditado), quiser lançar a compra no orçamento por categoria, ou listar, renomear e fundir produtos. Para anotar só o valor total da compra, use orcamento; para preços e quantidades, analisar-mercado."
argument-hint: "[nota em foto, PDF ou ditado, ou mudança no catálogo]"
---

# Mercado — Registro de Notas e Catálogo

Esta skill ensina como transformar notas de supermercado em dados estruturados: itens com
quantidade e preço em CSVs mensais, e um catálogo vivo que dá identidade estável aos produtos
("ARROZ AGULH CAMIL T1 5KG" na nota é sempre "Arroz Camil 5kg" nos dados). Esta skill é só
INSTRUÇÃO: quem acessa o Drive é o conector do Google Drive.

Aqui só se registra. Pedido de análise (preços, quantidades, visão do mês) é da `analisar-mercado`:
siga com ela, com o período ou produto pedido, em vez de pedir uma nota. Sem pedido nenhum, pergunte
se é para registrar uma nota, mexer no catálogo ou ver a análise.

## Regras invioláveis

1. **Dados ficam no Google Drive**, na pasta resolvida (ver "Onde ficam os dados"; caminho,
   nunca ID). Conector indisponível → PARE e peça para conectar; nunca invente dados.
2. **Confirme antes de QUALQUER escrita**, mostrando exatamente o que será gravado.
3. **Exibir em BRL, gravar no formato cru** (`R$ 18,90` na tela; `18,90` no CSV — vírgula
   decimal, sem milhar, sem `R$`).
4. **Extração nunca inventa.** Campo ilegível na foto/PDF → pergunte; não estime.
5. Sem conselho financeiro; esta skill registra e organiza.

## Escrita segura no Drive

Para cada arquivo, releia imediatamente antes de gravar e compare com a versão usada na proposta.
Se mudou, interrompa e mostre o novo lote para confirmação. Use a revisão esperada se o conector permitir.
Releia depois de gravar e confira conteúdo, identificadores e número de ocorrências.
Em timeout ou resultado incerto, nunca repita a escrita automaticamente. Releia cada destino e
separe o que foi confirmado do que continua pendente. Se a leitura falhar ou houver ambiguidade,
pare e peça conferência. Só proponha repetir a parte comprovadamente ausente, com nova confirmação.

Confira itens, catálogo e livro separadamente, inclusive quando uma confirmação cobre dois arquivos.

## Onde ficam os dados

Subpasta `mercado/` da pasta-base do hestia, resolvida pela regra única de
`${CLAUDE_PLUGIN_ROOT}/skills/orcamento/references/defaults.md` (workspace → defaults do
usuário → default `Financas/hestia/`); os paths citados nos exemplos são ilustrativos do
default, não hardcode. CSVs com separador `;` e escape RFC 4180 adaptado (padrão do
plugin — ver skill `orcamento`).

### Itens do mês — `AAAA-MM-itens.csv`

```
data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota
```

- `data`: AAAA-MM-DD (data da nota).
- `mercado`: nome do estabelecimento como o usuário o chama ("Pão de Açúcar").
- `produto`: **sempre o nome canônico do catálogo** — nunca o texto cru da nota.
- `quantidade`: número decimal sem separador de milhar. Grave com vírgula (`2`, `0,650`). Ao ler uma quantidade, `1.250` e `1,250` representam o mesmo peso.
- `unidade`: `kg` | `g` | `l` | `ml` | `un`.
- `valor_unitario` e `valor_total`: formato cru. Guardar os dois valida a extração
  (quantidade × unitário ≈ total, tolerância de centavos).
- `nota`: identificador da nota, `AAAA-MM-DD-N`. A data é a da nota; `N` é sequencial entre as
  notas daquela data já gravadas no arquivo do mês (o maior `N` existente + 1; nenhuma, `1`).
  Todas as linhas da mesma nota levam o mesmo identificador, e cada nota tem o seu, mesmo no
  mesmo mercado e dia com minutos de diferença. É a identidade da nota: o lançamento no livro
  (Fluxo 2) usa esse identificador na descrição e o `nota.py` filtra por ele.

Exemplo (duas compras no mesmo mercado e dia):

```
data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota
2026-07-12;Pão de Açúcar;Arroz Camil 5kg;1;un;18,90;18,90;2026-07-12-1
2026-07-12;Pão de Açúcar;Leite Itambé Integral 1l;6;un;4,89;29,34;2026-07-12-1
2026-07-12;Pão de Açúcar;Filé de frango;0,850;kg;24,90;21,17;2026-07-12-1
2026-07-12;Pão de Açúcar;Sabonete Dove;4;un;3,58;14,32;2026-07-12-2
```

#### Arquivo sem a coluna `nota` (formato anterior à 0.13.0)

Arquivos já gravados com o cabeçalho antigo (`...;valor_unitario;valor_total`, sem `nota`)
continuam válidos e não são reinterpretados: neles a nota é identificada por (data, mercado),
como antes.

- **Leitura**: o `nota.py` lê o arquivo, agrupa e confere como sempre, e declara a identidade
  antiga em `compatibilidade`. Como ali duas compras no mesmo mercado e dia são
  indistinguíveis, ele **não propõe o lançamento** até a nota única ser confirmada (Fluxo 2).
- **Gravar nota nova nesse arquivo**: ofereça migrar o cabeçalho, acrescentando `;nota` no fim
  do cabeçalho e um campo vazio no fim de cada linha existente. Linha antiga fica com `nota`
  vazia e continua valendo pela identidade antiga; **nunca invente identificador para ela**.
  Migração só com confirmação explícita, mostrando o antes/depois do cabeçalho, nunca
  automaticamente.
- **Arquivo migrado**: a compra antiga ainda não lançada pode dividir mercado e dia com a compra
  nova identificada. Nesse caso `--data`/`--mercado` pegam as duas e `--nota` só pega a nova; a
  antiga se seleciona com `--sem-nota` (linhas com `nota` vazia) junto de `--data` e `--mercado`,
  e o lançamento dela continua exigindo a confirmação de nota única (Fluxo 2).
- **Se o usuário recusar a migração**: a nota nova é gravada no formato antigo, sem
  identificador. Se o arquivo já tiver itens do mesmo mercado na mesma data, **pare e
  pergunte**: gravar fundiria as duas compras numa nota só, e a saída é migrar ou não registrar
  agora.

### Catálogo vivo — `produtos.csv`

```
produto;tipo;marca;categoria;unidade_base;apelidos
```

- `produto`: nome canônico legível ("Arroz Camil 5kg").
- `tipo`: agrupador de comparação entre marcas ("arroz", "café", "cerveja").
- `marca`: marca ("Camil"); vazio quando não se aplica (hortifruti).
- `categoria`: categoria do ORÇAMENTO (Alimentação, Limpeza, Higiene, Bebidas, Pet…) — usada no
  lançamento agrupado no livro (Fluxo 2).
- `unidade_base`: unidade de comparação do preço unitário (`kg`, `l`, `un`).
- `apelidos`: nomes crus vistos nas notas, separados por `|` — cresce a cada nota casada, para
  os próximos casamentos serem automáticos.

Exemplo:

```
produto;tipo;marca;categoria;unidade_base;apelidos
Arroz Camil 5kg;arroz;Camil;Alimentação;kg;ARROZ AGULH CAMIL T1 5KG|ARROZ CAMIL 5KG
Detergente Ypê 500ml;detergente;Ypê;Limpeza;un;DET YPE CLEAR 500ML
```

## Fluxo 1 — Registrar nota

1. Receba a nota: **foto do cupom**, **PDF/print do app do mercado**, ou **ditado** em linguagem
   natural ("comprei no atacadão: 2kg de arroz Camil 18,90, 6 leites Itambé…").
2. **Extraia antes de casar com o catálogo**, seguindo "Extração conferida" abaixo: monte o JSON
   temporário, rode o `extracao.py` e trate as dúvidas.
   - Sem acesso à imagem ou ao PDF nesta sessão → diga isso e peça a transcrição das linhas de
     item, do mercado, da data e do total. Nunca afirme que leu a imagem.
   - Dúvida em `duvidas` → pergunte todas numa mensagem só, com origem e trecho de cada linha, e
     mostre junto os itens que já estão prontos. Nunca estime.
   - Item sem quantidade confiável e com total claro → não pergunte: ele segue com `quantidade` e
     `valor_unitario` vazios e só o `valor_total`; avise que ele fica fora das comparações de
     preço unitário.
3. **Case cada item com o catálogo** (`produtos.csv`):
   - primeiro por produto canônico e depois por `apelidos` (nomes inteiros, ignorando maiúsculas). Se houver canônico duplicado ou apelido ambíguo, interrompa e proponha corrigir o catálogo;
   - depois por semelhança de nome/tipo/marca;
   - sem match → proponha entrada nova (produto canônico, tipo, marca, categoria, unidade_base
     sugeridos, todos editáveis pelo usuário).
   - Nome cru novo de produto já conhecido → proponha acrescentar ao `apelidos`.
   - Acrescente o canônico escolhido em `produto` na linha do JSON e rode o `extracao.py` de novo
     com `--nota <AAAA-MM-DD-N>` (`--sem-nota` no formato antigo). Grave as linhas de `linhas_csv`
     como saíram, com o escape do CSV; não redigite valores.
4. Mostre a **tabela final completa** (itens com o nome cru e a origem ao lado do nome canônico,
   quantidades, valores, soma conferida, o identificador `nota` da compra + o que muda no
   catálogo), peça que o usuário **compare nome e valor de cada linha com o cupom** e grave TUDO com **uma
   única confirmação**: linhas novas em `AAAA-MM-itens.csv` + entradas/apelidos novos em
   `produtos.csv`. Arquivo ausente → crie com o cabeçalho atual (com `nota`), avisando. Arquivo
   sem a coluna `nota` → siga "Arquivo sem a coluna `nota`" acima antes de gravar. Releia o
   arquivo imediatamente antes de gravar e confira que o identificador ainda não existe nele.
5. **Nota repetida?** Antes de gravar, se já houver itens do mesmo mercado na mesma data com o
   mesmo total, aponte e peça uma confirmação extra ("parece a mesma nota de 12/07 — registrar
   mesmo assim?").
6. Depois de gravar, siga para o Fluxo 2 (oferta de lançamento no livro).

### Extração conferida

O total certo não prova que cada preço está no produto certo: duas linhas trocadas mantêm a soma.
Por isso cada linha leva a origem e o trecho de onde saiu, e o script confere um contra o outro.

```bash
python3 ${CLAUDE_PLUGIN_ROOT}/scripts/extracao.py --extracao - [--nota <AAAA-MM-DD-N> | --sem-nota]
```

O JSON entra por stdin e nada é gravado. Se a sessão exigir arquivo, use um temporário fora do
workspace e do Drive e apague ao terminar. Anexo, transcrição e JSON nunca vão para o Drive.

```json
{
  "tipo": "foto",
  "mercado": "Pão de Açúcar", "data": "2026-07-12",
  "total_da_nota": "48,24", "desconto_da_nota": {"situacao": "ausente"},
  "linhas": [
    {"fonte": "foto 1", "posicao": "linha 3", "item": "001",
     "trecho": "001 ARROZ AGULH CAMIL T1 5KG 1 UN X 18,90 18,90",
     "nome": "ARROZ AGULH CAMIL T1 5KG", "quantidade": "1", "unidade": "un",
     "valor_unitario": "18,90", "valor_total": "18,90"},
    {"fonte": "foto 1", "posicao": "linha 4", "item": "002",
     "trecho": "002 LEITE INT ITAMBE 1L ? UN X 4,89 29,34",
     "nome": "LEITE INT ITAMBE 1L", "quantidade": {"situacao": "ilegivel"}, "unidade": "un",
     "valor_unitario": "4,89", "valor_total": "29,34"}
  ]
}
```

- `tipo`: `foto`, `print`, `pdf`, `ditado` ou `transcricao` (texto digitado pelo usuário).
- `trecho`: transcreva **primeiro**, direto da origem, só a linha do item (e a linha de desconto
  dela), com `?` no que não dá para ler e com o sinal de menos, se impresso. Preencha os campos a partir do trecho, nunca o contrário:
  trecho montado a partir dos campos anula a conferência. No ditado, escreva os números em
  algarismos. Não transcreva CPF, cartão nem outros dados do comprador.
- `item`: número impresso da linha, se houver. É o que une a mesma linha em duas fotos.
- Situação de cada campo: texto simples quer dizer lido. Fora isso, use `{"situacao": ...}`:
  `ausente` (a origem não traz), `ilegivel` (traz, mas não dá para ler) ou `divergente` com
  `leituras` (`["6", "8"]`). Esses três não aceitam valor. `confirmado` com `valor` só vale para o
  que **o usuário respondeu** nesta conversa.
- `desconto`: desconto impresso para o item, separado do `valor_total` impresso.
  `desconto_da_nota`: desconto geral. `total_da_nota`: o valor efetivamente cobrado.

O que o script devolve:

- `itens_prontos` segue para o catálogo; `itens_pendentes` espera a resposta. `duvidas` já vem
  agrupada por pergunta. A conta que aparece no detalhe é referência para o usuário, não resposta.
- `avisos` não bloqueiam; narre os que mudam a leitura da compra.
- Depois da resposta, atualize o JSON e rode de novo: valor respondido entra como `confirmado`
  (para desconto, o valor pago no item); linhas distintas ganham `"distinta": true`; linha lida
  duas vezes sai da lista; item cancelado sai junto com a linha do cancelamento; diferença de total que o usuário mandou manter vira
  `"total_divergente_aceito": true`.
- Desconto geral não é rateado sozinho. Pergunte se o usuário quer distribuí-lo e como, ou manter
  os itens cheios.
- Item com desconto conserva o unitário impresso e leva o total pago. O `nota.py` vai relatar essa
  diferença em `divergencias_de_extracao`: se ela for igual a `desconto_aplicado`, explique e não
  pergunte de novo.

**O que o script não vê.** Ele lê a transcrição, não a imagem. Se o trecho já nasceu com o preço
da linha vizinha, tudo fecha e nada acusa. O mesmo vale para nome ou unidade mal lidos e, sem o
total impresso, para linha que faltou. Diga isso ao pedir a conferência da tabela final e nunca
apresente a compra como verificada só porque o script não apontou dúvida.

## Fluxo 2 — Lançar no livro do orçamento (agrupado por categoria)

Nota de mercado quase nunca é só Alimentação.

### O agrupamento sai de SCRIPT

**Não some os grupos de cabeça.** Esta é a única conta do hestia cujo resultado é **gravado**: as
linhas vão para o livro do orçamento e de lá viram base das médias, desvios e tendências da skill
`analisar-gastos`. Erro aqui não produz uma frase errada — produz um histórico errado, e ele
contamina toda análise futura.

```bash
python3 ${CLAUDE_PLUGIN_ROOT}/scripts/nota.py \
  --itens <AAAA-MM-itens.csv> --catalogo <produtos.csv> \
  --nota <AAAA-MM-DD-N> [--total-da-nota <total impresso na nota>]
```

Em arquivo sem a coluna `nota`, selecione com `--data <AAAA-MM-DD> --mercado "<nome>"` no lugar
de `--nota`. Em arquivo migrado, as linhas antigas (com `nota` vazia) se selecionam com
`--sem-nota --data <AAAA-MM-DD> --mercado "<nome>"`: sem o `--sem-nota`, a seleção pega também a
compra identificada do mesmo dia e mercado. `--nota` vazio e `--nota` junto de `--sem-nota` param
com erro.

Ele agrupa por `categoria`, devolve as linhas prontas em `lancamento_proposto.linhas`, confere
`quantidade × valor_unitario ≈ valor_total` por item (tolerância de **1 centavo** — é o que custa
o mercado truncar onde a conta exata arredondaria) e, com `--total-da-nota`, confere a soma dos
itens contra o total impresso.

O que você **narra em vez de contornar**:

- **Divergência é relatada, não recusada.** `divergencias_de_extracao` e
  `conferencia_do_total_da_nota` fazem o script sair 0 de propósito: vale aqui a regra do Fluxo 1
  ("mostre e pergunte antes de seguir"), e a decisão de gravar assim mesmo é do usuário.
- **`nao_coberto` maior que zero** significa item fora do catálogo — o lançamento cobre **menos**
  do que a nota. Diga o valor. Lançar menos do que se gastou é o modo de falha deste fluxo, e ele
  acontece por omissão na narrativa, não por erro de conta.
- **`metodo` vem nulo** de propósito: o script lê o CSV, não vê a nota. Use o método da nota se
  visível; senão pergunte.
- **`lancamento_proposto` nulo** tem dois motivos, ditos em `lancamento_motivo`:
  - a seleção pegou mais de uma nota: a descrição identifica a nota, então filtre com `--nota`
    (nota identificada) ou com `--sem-nota` junto de `--data` e `--mercado` (linhas sem `nota`),
    como o próprio motivo indica;
  - o arquivo não tem a coluna `nota` (identidade antiga): **pare e pergunte** ao usuário se os
    itens selecionados (quantidade e total estão no motivo; o total impresso ajuda) são UMA
    nota. Só com o sim rode de novo com `--nota-unica-confirmada`. Nesse caso a descrição sai no
    formato anterior, o mesmo dos lançamentos já gravados, para a checagem de duplicidade
    continuar funcionando.
- **Identificador inválido para com erro**: fora de `AAAA-MM-DD-N`, com data diferente da
  `data` da linha, ou repetido em compras de outro mercado ou dia. Corrigir o arquivo é decisão
  do usuário; não contorne.
- **Recusa por `valor_total` com mais de 2 casas**: não é valor pagável nem gravável, e
  arredondar por conta própria faria a soma das linhas gravadas divergir da nota.

### Passos

1. Rode o `nota.py` acima; os grupos e as linhas vêm dele.
2. Ofereça lançar no livro do orçamento (`Financas/hestia/orcamento/AAAA-MM.csv`, contrato da
   skill `orcamento`) **uma linha de despesa por categoria**:
   > Lançar no orçamento? `12/07: Alimentação R$ 312,40 · Limpeza R$ 48,90 · Higiene R$ 27,30`
   > (descrição: "Mercado Pão de Açúcar (nota 2026-07-12-1)"). Confirma?
3. Uma confirmação para o lote inteiro. Método de pagamento: use o da nota se visível; senão
   pergunte.
4. **Não duplicar**: se o livro do mês já tiver lançamento com a mesma descrição, aponte e não
   proponha de novo. Como a descrição carrega o identificador, a segunda compra do dia no mesmo
   mercado tem descrição própria e não é confundida com a primeira.
5. O usuário pode recusar (os itens ficam registrados mesmo assim) ou ajustar a categoria de um
   item antes de confirmar (ajuste vale para o catálogo também, com o antes/depois mostrado).

## Fluxo 3 — Gerenciar catálogo

Ao renomear ou fundir, preserve o nome anterior em `apelidos` para manter o histórico em `mercado.py` e `nota.py`. Mantenha a unidade base compatível com as compras antigas.

1. Listar (agrupado por categoria ou tipo), renomear o canônico, ajustar tipo/marca/categoria/
   unidade_base, acrescentar/limpar apelidos, remover entrada, ou **fundir duplicatas** (dois
   canônicos que são o mesmo produto: um vira apelido do outro, apelidos migram juntos).
2. Toda escrita mostra o antes/depois e **confirma antes**.
3. Fusão ou renomeação NUNCA reescreve os `AAAA-MM-itens.csv` antigos automaticamente — o
   histórico fica como está, a menos que o usuário aceite a oferta explícita e separada de
   atualizar também os meses anteriores.

## Formatação BRL ↔ cru (referência)

| Exibir (usuário) | Gravar (CSV) |
| --- | --- |
| `R$ 1.234,56` | `1234,56` |
| `R$ 18,90` | `18,90` |
| `R$ 0,90` | `0,90` |
