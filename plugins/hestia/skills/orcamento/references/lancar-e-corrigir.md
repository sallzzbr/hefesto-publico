# Lançar e corrigir: os casos

Detalhe dos Fluxos 1 e 6 da skill `orcamento`. Nada aqui dispensa a linha final na tela e o ok.

## Entender o pedido

- **Tipo**: "gastei", "paguei" → despesa; "recebi", "caiu", "lança receita" → receita. Na dúvida, assuma
  `despesa` e deixe o tipo visível na confirmação.
- **Valor**: aceite "R$ 352,90", "352,90" ou "352.90". O `gravacao.py` grava na forma crua, `352,90`.
- Pergunte só o que faltar. Data sem menção é a de hoje.

## Categoria

Antes de escrever, leia as categorias que já existem no livro do mês (e, se útil, de 1 ou 2 meses anteriores),
separando as de despesa das de receita. Compare a nova com as existentes do mesmo tipo, ignorando maiúsculas,
acentos e plural.

- Parecida com uma já existente: NÃO grave ainda, e sugira reaproveitar o rótulo, para não fragmentar. Ex.: o
  usuário diz "mercado" e já existe "Alimentação" → "Você já usa **Alimentação** para esse tipo de gasto. Quer
  lançar como *Alimentação* em vez de *mercado*?"
- Genuinamente nova: confirme o rótulo e siga com ele.
- `Investimentos` é a categoria do aporte e do resgate: despesa lançada nela sai das despesas, e receita
  lançada nela sai das receitas no resumo. Gasto que não é aporte (taxa de corretagem, curso sobre
  investimentos) e receita que não é resgate (provento, dividendo, juros recebidos, que são renda do mês) vão
  em outra categoria. Na dúvida, pergunte.

## É dinheiro novo?

O mesmo gasto lançado duas vezes dobra no mês.

- **Fatura do cartão**: pagar a fatura não é gasto novo quando as compras dela já foram lançadas uma a uma.
  Procure as compras no crédito deste mês e do anterior. Estão lá: não lance a fatura; lance só a compra que
  faltar. Juros, multa e anuidade são despesa própria. A fatura inteira só vira despesa de quem não lança as
  compras.
- **Estorno ou devolução**: reduz ou apaga a compra original, com o ok, e nunca entra como receita, que
  aumentaria a renda do mês. A compra não está no livro: não há o que lançar.
- **Conta ou compra parecida já no mês**: pergunte se é correção antes de lançar outra.
- **Aporte ou resgate** (categoria `Investimentos`): pergunte de qual ativo é e ofereça registrar também o
  movimento, pela skill `investimentos`. Só no livro, a análise conta o dinheiro como rendimento do ativo.

## Gravar

O livro é o do mês da data do lançamento, e não o de hoje. Se ele não existir, veja antes se o mês está na pasta
antiga (`references/arquivos-e-formatos.md`). Não estando, avise que o arquivo será criado, com o cabeçalho
`data;tipo;categoria;descricao;valor;metodo`. Depois de gravar, confirme e mostre o valor em BRL (`R$ 352,90`).

## Corrigir ou apagar

- **Conta que veio com outro valor** ("a luz deu 213,40"): troque o valor da linha que já existe. Se mudou de
  vez, ofereça atualizar também o cadastro (Fluxo 3).
- **Estorno**: sai da compra original, no livro do mês **dela**, mesmo que o dinheiro volte depois. Total apaga
  a linha; parcial reduz o valor. Compra em várias linhas (nota por categoria, parcelas): pergunte de qual sai
  cada parte.
- **Data de outro mês**: grave primeiro no livro do mês certo e só depois tire do errado. Se parar no meio, a
  linha está nos dois: diga isso e termine a remoção.
- **Linha que veio de nota, aporte ou resgate**: corrija também os itens (`mercado`) ou o movimento
  (`investimentos`), e mostre as duas mudanças.
