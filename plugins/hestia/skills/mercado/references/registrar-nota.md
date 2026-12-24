# Registrar nota: extração, dúvidas, catálogo e tabela final

Detalhe do Fluxo 1 da skill `mercado`. Nada vai para o Drive antes do ok na tabela final.

## Extração conferida

A nota chega como **foto do cupom**, **PDF ou print do app do mercado**, ou **ditado** em linguagem natural
("comprei no atacadão: 2kg de arroz Camil 18,90, 6 leites Itambé…"). Extraia antes de casar com o catálogo.

O total certo não prova que cada preço está no produto certo: duas linhas trocadas mantêm a soma. Por isso cada
linha leva a origem e o trecho de onde saiu, e o script confere um contra o outro.

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/extracao.py" --extracao - [--nota <AAAA-MM-DD-N> | --sem-nota]
```

O JSON entra por stdin e nada é gravado. Se a sessão exigir arquivo, use um temporário fora do workspace e do
Drive e apague ao terminar. Anexo, transcrição e JSON nunca vão para o Drive.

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
- `trecho`: transcreva **primeiro**, direto da origem, só a linha do item (e a linha de desconto dela), com `?`
  no que não dá para ler e com o sinal de menos, se impresso. Preencha os campos a partir do trecho, nunca o
  contrário: trecho montado a partir dos campos anula a conferência. No ditado, escreva os números em algarismos.
  Não transcreva CPF, cartão nem outros dados do comprador.
- `item`: número impresso da linha, se houver. É o que une a mesma linha em duas fotos.
- Situação de cada campo: texto simples quer dizer lido. Fora isso, use `{"situacao": ...}`: `ausente` (a origem
  não traz), `ilegivel` (traz, mas não dá para ler) ou `divergente` com `leituras` (`["6", "8"]`). Esses três não
  aceitam valor. `confirmado` com `valor` só vale para o que **o usuário respondeu** nesta conversa.
- `desconto`: desconto impresso para o item, separado do `valor_total` impresso. `desconto_da_nota`: desconto
  geral. `total_da_nota`: o valor efetivamente cobrado.

## O que o script devolve, e as dúvidas

- Sem acesso à imagem ou ao PDF nesta sessão → diga isso e peça a transcrição das linhas de item, do mercado, da
  data e do total. Nunca afirme que leu a imagem.
- `itens_prontos` segue para o catálogo; `itens_pendentes` espera a resposta. `duvidas` já vem agrupada por
  pergunta: pergunte todas numa mensagem só, com origem e trecho de cada linha, e mostre junto os itens que já
  estão prontos. A conta que aparece no detalhe é referência para o usuário, não resposta. Nunca estime.
- Item sem quantidade confiável e com total claro → não pergunte: ele segue com `quantidade` e `valor_unitario`
  vazios e só o `valor_total`; avise que ele fica fora das comparações de preço unitário.
- `avisos` não bloqueiam; narre os que mudam a leitura da compra.
- Depois da resposta, atualize o JSON e rode de novo: valor respondido entra como `confirmado` (para desconto, o
  valor pago no item); linhas distintas ganham `"distinta": true`; linha lida duas vezes sai da lista; item
  cancelado sai junto com a linha do cancelamento; diferença de total que o usuário mandou manter vira
  `"total_divergente_aceito": true`.
- Desconto geral não é rateado sozinho, e a soma bater não encerra o assunto: o total lido pode ser o de antes do
  desconto, e o livro ficaria com mais do que foi pago. A dúvida só fecha com a resposta: distribuído, o valor
  pago de cada item e o `total_da_nota` entram como `confirmado`; mantido fora dos itens,
  `"total_divergente_aceito": true`. Confirmar só o `total_da_nota` basta quando ele é igual à soma dos itens, que
  já vieram com o desconto. Com itens cheios e total menor, a pergunta volta até uma das duas saídas.
- Item com desconto conserva o unitário impresso e leva o total pago, que é o valor usado na análise de preço. O
  `nota.py` vai relatar essa diferença em `divergencias_de_extracao`: se ela for igual a `desconto_aplicado`,
  explique e não pergunte de novo.

**O que o script não vê.** Ele lê a transcrição, não a imagem. Se o trecho já nasceu com o preço da linha vizinha,
tudo fecha e nada acusa. O mesmo vale para nome ou unidade mal lidos e, sem o total impresso, para linha que
faltou. Diga isso ao pedir a conferência da tabela final.

## Casar com o catálogo

Para cada item, nesta ordem, em `produtos.csv`:

1. produto canônico e depois `apelidos` (nomes inteiros, ignorando maiúsculas). Se houver canônico duplicado ou
   apelido ambíguo, interrompa e proponha corrigir o catálogo;
2. semelhança de nome, tipo e marca;
3. sem match → proponha entrada nova (produto canônico, tipo, marca, categoria, unidade_base sugeridos, todos
   editáveis pelo usuário).

- Comprado por `un` com base `kg` ou `l` e sem `conteudo` no catálogo → proponha preenchê-lo pelo nome do produto
  ("5KG" → `5 kg`) e mostre na tabela final. Nome sem o peso → pergunte.
- Nome cru novo de produto já conhecido → proponha acrescentar ao `apelidos`.
- Acrescente o canônico escolhido em `produto` na linha do JSON e rode o `extracao.py` de novo com
  `--nota <AAAA-MM-DD-N>` (`--sem-nota` no formato antigo). `N` é o maior já gravado naquela data, mais 1. Os itens
  vão para o CSV pela saída dele (`linhas_csv`), com `--contrato itens`; não redigite valores.

## Nota repetida e tabela final

1. Monte as cópias de `AAAA-MM-itens.csv` e de `produtos.csv` com o `gravacao.py`. Se `conferir` apontar o mesmo
   mercado, dia e total, pergunte antes de seguir ("parece a mesma nota de 12/07: registrar mesmo assim?").
   Identificador que já existe para com erro. Arquivo sem a coluna `nota`: leia
   `references/itens-e-catalogo.md`.
2. Mostre a **tabela final completa**: itens com o nome cru e a origem ao lado do nome canônico, quantidades,
   valores, soma conferida, o identificador `nota` da compra e o que muda no catálogo. Peça que o usuário
   **compare nome e valor de cada linha com o cupom** e grave os dois arquivos com **uma única confirmação**.
   Arquivo ausente: avise que ele será criado.
3. Depois de gravar, siga para o Fluxo 2 (oferta de lançamento no livro).

**Item que faltou** numa nota já gravada entra com `"completar_nota": true`. Se a compra já foi lançada no
orçamento, rode o `nota.py` de novo e corrija também o livro.
