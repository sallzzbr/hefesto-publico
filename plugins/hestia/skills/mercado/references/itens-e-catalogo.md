# Itens do mês e catálogo: formato, versões antigas e manutenção

Contrato dos dois arquivos da subpasta `mercado/`. CSV com separador `;` e texto entre aspas quando ele tem `;`,
`"` ou quebra de linha: quem cuida disso é o `gravacao.py`.

## Itens do mês

`AAAA-MM-itens.csv`:

```
data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota
```

- `data`: AAAA-MM-DD (data da nota).
- `mercado`: nome do estabelecimento como o usuário o chama ("Pão de Açúcar").
- `produto`: **sempre o nome canônico do catálogo**, nunca o texto cru da nota.
- `quantidade`: número decimal sem separador de milhar. Grave com vírgula (`2`, `0,650`). Ao ler uma quantidade,
  `1.250` e `1,250` representam o mesmo peso.
- `unidade`: `kg` | `g` | `l` | `ml` | `un`.
- `valor_unitario` e `valor_total`: formato cru. Guardar os dois valida a extração (quantidade × unitário ≈ total,
  tolerância de centavos).
- `nota`: identificador da nota, `AAAA-MM-DD-N`. A data é a da nota; `N` é sequencial entre as notas daquela data
  já gravadas no arquivo do mês (o maior `N` existente + 1; nenhuma, `1`). Todas as linhas da mesma nota levam o
  mesmo identificador, e cada nota tem o seu, mesmo no mesmo mercado e dia com minutos de diferença. É a
  identidade da nota: o lançamento no livro usa esse identificador na descrição e o `nota.py` filtra por ele.

Exemplo (duas compras no mesmo mercado e dia):

```
data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota
2026-07-12;Pão de Açúcar;Arroz Camil 5kg;1;un;18,90;18,90;2026-07-12-1
2026-07-12;Pão de Açúcar;Leite Itambé Integral 1l;6;un;4,89;29,34;2026-07-12-1
2026-07-12;Pão de Açúcar;Filé de frango;0,850;kg;24,90;21,17;2026-07-12-1
2026-07-12;Pão de Açúcar;Sabonete Dove;4;un;3,58;14,32;2026-07-12-2
```

### Arquivo sem a coluna `nota` (formato anterior à 0.13.0)

Arquivos já gravados com o cabeçalho antigo (sem `nota`) continuam válidos e não são reinterpretados: neles a nota
é identificada por (data, mercado), como antes.

- **Leitura**: o `nota.py` lê o arquivo, agrupa e confere como sempre, e declara a identidade antiga em
  `compatibilidade`. Como ali duas compras no mesmo mercado e dia são indistinguíveis, ele **não propõe o
  lançamento** até a nota única ser confirmada (`references/lancar-no-orcamento.md`).
- **Gravar nota nova nesse arquivo**: ofereça migrar o cabeçalho com `gravacao.py montar --migrar`, que acrescenta
  a coluna. Linha antiga fica com `nota` vazia e continua valendo pela identidade antiga; **nunca invente
  identificador para ela**. Migração só com confirmação explícita, mostrando o antes/depois do cabeçalho, nunca
  automaticamente.
- **Arquivo migrado**: a compra antiga ainda não lançada pode dividir mercado e dia com a compra nova
  identificada. Nesse caso `--data`/`--mercado` pegam as duas e `--nota` só pega a nova; a antiga se seleciona com
  `--sem-nota` (linhas com `nota` vazia) junto de `--data` e `--mercado`, e o lançamento dela continua exigindo a
  confirmação de nota única.
- **Se o usuário recusar a migração**: a nota nova é gravada no formato antigo, sem identificador. Se o arquivo já
  tiver itens do mesmo mercado na mesma data, **pare e pergunte**: gravar fundiria as duas compras numa nota só, e
  a saída é migrar ou não registrar agora.

## Catálogo vivo

`produtos.csv`:

```
produto;tipo;marca;categoria;unidade_base;apelidos;conteudo
```

- `produto`: nome canônico legível ("Arroz Camil 5kg").
- `tipo`: agrupador de comparação entre marcas ("arroz", "café", "cerveja").
- `marca`: marca ("Camil"); vazio quando não se aplica (hortifruti).
- `categoria`: categoria do ORÇAMENTO (Alimentação, Limpeza, Higiene, Bebidas, Pet…), usada no lançamento agrupado
  no livro.
- `unidade_base`: unidade de comparação do preço unitário (`kg`, `l`, `un`).
- `apelidos`: nomes crus vistos nas notas, separados por `|`. Cresce a cada nota casada, para os próximos
  casamentos serem automáticos.
- `conteudo`: quanto vem em 1 unidade vendida, com a medida (`5 kg`, `500 g`, `900 ml`; fardo com 12 de 1 l,
  `12 l`). Preencha quando o produto é comprado por `un` e a `unidade_base` é `kg` ou `l`: sem isso não dá para
  saber o preço por quilo ou litro. Vazio nos demais.

Exemplo:

```
produto;tipo;marca;categoria;unidade_base;apelidos;conteudo
Arroz Camil 5kg;arroz;Camil;Alimentação;kg;ARROZ AGULH CAMIL T1 5KG|ARROZ CAMIL 5KG;5 kg
Detergente Ypê 500ml;detergente;Ypê;Limpeza;un;DET YPE CLEAR 500ML;
```

Catálogo antigo, sem a coluna `conteudo`, continua valendo, mas o produto comprado por `un` com base `kg` ou `l`
fica fora da comparação de preço. Ofereça acrescentar a coluna com `--migrar`, com antes/depois e confirmação.

## Mexer no catálogo (Fluxo 3)

1. Listar (agrupado por categoria ou tipo), renomear o canônico, ajustar tipo, marca, categoria, unidade_base ou
   conteudo, acrescentar ou limpar apelidos, remover entrada, ou **fundir duplicatas** (dois canônicos que são o
   mesmo produto: um vira apelido do outro, apelidos migram juntos).
2. Toda escrita passa pelo `gravacao.py` com `--contrato produtos`, mostra o antes/depois e **confirma antes**. Ao
   mudar `apelidos`, mande a lista inteira, com os que já estavam.
3. Ao renomear ou fundir, preserve o nome anterior em `apelidos` para manter o histórico em `mercado.py` e
   `nota.py`. Mantenha a unidade base compatível com as compras antigas.
4. O `conteudo` vale para todas as compras do produto, inclusive as antigas. Embalagem de outro tamanho é outro
   produto, com nome próprio: não troque o `conteudo` de um produto que já tem compras, a não ser para corrigir um
   erro, e não funda produtos com `conteudo` diferente.
5. Fusão ou renomeação NUNCA reescreve os `AAAA-MM-itens.csv` antigos automaticamente: o histórico fica como está,
   a menos que o usuário aceite a oferta explícita e separada de atualizar também os meses anteriores.
