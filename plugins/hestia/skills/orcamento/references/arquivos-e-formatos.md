# Arquivos do orçamento: formato, contas e versões antigas

Contrato dos dois arquivos da subpasta `orcamento/`. O `gravacao.py` escreve por ele, e os scripts de leitura
param quando o arquivo não o segue.

## Livro do mês

`AAAA-MM.csv`, um por mês (ex.: `2026-06.csv`). O "mês atual" vem da data de hoje, a menos que o usuário
indique outro. Ao lançar com data explícita, o arquivo é o do mês daquela data. Cabeçalho exato, nesta ordem,
sempre na primeira linha:

```
data;tipo;categoria;descricao;valor;metodo
```

- `data`: AAAA-MM-DD (ex.: 2026-06-28).
- `tipo`: `despesa` ou `receita`.
- `categoria`: texto livre, com a regra de reaproveitar o rótulo do Fluxo 1.
- `descricao`: texto livre.
- `valor`: número com vírgula decimal, sem separador de milhar e sem `R$` (ex.: `1234,56`). Sempre positivo: o
  sinal vem do `tipo`.
- `metodo`: forma de pagamento ou recebimento (pix, crédito, débito, dinheiro, transferência…).

O resumo do mês é calculado na leitura; nunca é persistido no livro. Exemplo:

```
data;tipo;categoria;descricao;valor;metodo
2026-06-01;receita;Salário;Salário do mês;8500,00;transferência
2026-06-03;despesa;Alimentação;Compra no mercado;352,90;crédito
2026-06-05;despesa;Transporte;Gasolina;200,00;débito
2026-06-10;despesa;Moradia;Conta de luz;187,45;pix
```

## Cadastro de recorrências

`recorrencias.csv`, um único arquivo com as contas fixas, assinaturas, parcelamentos e receitas recorrentes
(salário é uma receita fixa). Cabeçalho exato:

```
nome;tipo;categoria;descricao;valor;dia;metodo;parcelas_restantes
```

- `nome`: identificador legível e único ("Netflix", "Aluguel", "Salário", "Sofá 6x").
- `tipo`: `despesa` ou `receita`.
- `dia`: dia do mês previsto (1 a 31). Em mês mais curto que o `dia`, considere o último dia do mês.
- `parcelas_restantes`: **vazio** = conta fixa (repete indefinidamente); **número** = parcelamento, decrementado
  a cada abertura de mês em que a parcela é lançada. Ao chegar a 0, a linha é removida do cadastro (com
  confirmação, como toda escrita).

## Aporte e resgate nas contas do mês

São transferências, não gasto nem renda. A linha de `despesa` na categoria `Investimentos` (o espelho de aporte
que a skill `investimentos` oferece lançar) continua no livro e visível, mas fica fora das despesas: o resumo a
mostra em linha própria, **Investido no mês**. A linha de `receita` na mesma categoria (o espelho de resgate) é
a transferência de volta: fica fora das receitas e aparece em linha própria, **Resgatado no mês**. Por isso:

- **receitas** e **despesas** são as do mês sem resgates e sem aportes;
- **saldo em caixa** = receitas + resgates − despesas − aportes (o resgate entrou na conta e o aporte saiu
  dela);
- **poupança do mês** = receitas − despesas, e **taxa de poupança** = poupança ÷ receitas: o aporte conta como
  poupança e o resgate não conta como renda.

Exemplos: receita 8.500, aluguel 3.000 e aporte 2.000 dão saldo em caixa de R$ 3.500,00 e taxa de poupança de
64,71% (com o aporte lido como gasto, a taxa cairia para 41,18% justamente no mês em que o usuário poupou).
Receita 8.500, aluguel 3.000 e resgate 2.000 dão a mesma taxa de 64,71% e saldo em caixa de R$ 7.500,00. Com
resgate de 10.000 e aporte de 10.000 no mesmo mês (rebalanceamento), a taxa continua 64,71% e o caixa
R$ 5.500,00: com o resgate em receitas, o mesmo dinheiro contaria duas vezes como poupança (83,78%).

## Antes de confiar num arquivo existente

Confira a primeira linha: tem de ser um dos dois cabeçalhos acima, ou o antigo da seção seguinte. Se for
diferente disso, ou o arquivo parecer inconsistente, NÃO grave: mostre o problema e pergunte como proceder.
Linha ruim que já estava lá se corrige com `trocar`, com o ok.

- As datas são reais, AAAA-MM-DD, de um único mês por resumo; os valores não têm sinal negativo e vão até duas
  casas decimais. O cabeçalho aceita maiúsculas e minúsculas.
- Só o livro antigo, sem a coluna `tipo`, presume despesa. Se faltar `tipo` e houver colunas estranhas ao
  formato antigo, confira o cabeçalho antes de calcular.
- Um cadastro com cabeçalho válido e sem linhas representa zero recorrências.
- Um `;` dentro de aspas não é separador. O `gravacao.py` põe entre aspas o texto que tem `;`, `"` ou quebra de
  linha (RFC 4180 com separador `;`): a descrição `Mercado; feira` vira `"Mercado; feira"`.

## Livro com o cabeçalho antigo (0.2.0)

Até a 0.2.0 o livro não tinha a coluna `tipo` (`data;categoria;descricao;valor;metodo`). Ao abrir um deles:

- leia todas as linhas como `tipo=despesa`;
- ofereça atualizar o arquivo para o cabeçalho novo, com `despesa` em cada linha antiga: é o
  `gravacao.py montar --migrar`, **só com confirmação explícita, nunca automaticamente**.

## Pasta antiga (era `economia-domestica`)

Até a versão `budget` 0.1.0, os dados viviam no caminho do campo `local_dados_legado`, da regra única de
`references/defaults.md`. Vazio desliga este fallback.

- Ao **ler** (status, fechar mês, checar categorias): se o CSV do mês não existir na pasta resolvida mas existir
  na antiga, leia de lá e avise o usuário que encontrou dados no local antigo.
- Ao encontrar dados na pasta antiga, **ofereça migrar**: copiar os CSVs para a pasta resolvida, com confirmação
  explícita, **sem apagar** os originais. Nunca migre sem perguntar.
- Ao **escrever**: sempre na pasta resolvida. Se o mês corrente só tiver CSV na antiga, ofereça primeiro migrar
  aquele arquivo, para não dividir o mês em dois lugares. Se o usuário recusar, avise que o lançamento criará um
  arquivo novo na pasta resolvida e que o resumo do mês passará a considerar os dois até a migração.
