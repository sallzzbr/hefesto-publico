# Lançar a nota no livro do orçamento

Detalhe do Fluxo 2 da skill `mercado`. Nota de mercado quase nunca é só Alimentação: vai uma linha de despesa por
categoria.

## Rodar o `nota.py`

**Não some os grupos de cabeça.** Esta é a única conta do hestia cujo resultado é **gravado**: as linhas vão para
o livro do orçamento e de lá viram base das médias, desvios e tendências da skill `analisar-gastos`. Erro aqui não
produz uma frase errada, produz um histórico errado.

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/nota.py" \
  --itens <AAAA-MM-itens.csv> --catalogo <produtos.csv> --livros <AAAA-MM.csv> \
  --nota <AAAA-MM-DD-N> [--total-da-nota <total impresso na nota>] [--metodo <forma de pagamento>]
```

- `--livros` é o livro do orçamento no mês da nota. Nota do primeiro ou do último dia do mês: passe também o do
  mês vizinho.
- Em arquivo sem a coluna `nota`, selecione com `--data <AAAA-MM-DD> --mercado "<nome>"` no lugar de `--nota`.
- Em arquivo migrado, as linhas antigas (com `nota` vazia) se selecionam com
  `--sem-nota --data <AAAA-MM-DD> --mercado "<nome>"`: sem o `--sem-nota`, a seleção pega também a compra
  identificada do mesmo dia e mercado. `--nota` vazio e `--nota` junto de `--sem-nota` param com erro.

Ele agrupa por `categoria`, devolve as linhas prontas em `lancamento_proposto.linhas`, confere
`quantidade × valor_unitario ≈ valor_total` por item (tolerância de **1 centavo**: é o que custa o mercado truncar
onde a conta exata arredondaria) e, com `--total-da-nota`, confere a soma dos itens contra o total impresso.

## O que você narra em vez de contornar

- **Divergência é relatada, não recusada.** `divergencias_de_extracao` e `conferencia_do_total_da_nota` fazem o
  script sair 0 de propósito: mostre e pergunte antes de seguir. A decisão de gravar assim mesmo é do usuário.
- **`nao_coberto` maior que zero** significa item fora do catálogo: o lançamento cobre **menos** do que a nota.
  Diga o valor. Lançar menos do que se gastou é o modo de falha deste fluxo, e ele acontece por omissão na
  narrativa, não por erro de conta.
- **`metodo` vem nulo** sem `--metodo`: o script lê o CSV, não vê a nota. Use o método da nota se visível; senão
  pergunte, e rode de novo com ele.
- **`lancamento_proposto` nulo** tem dois motivos, ditos em `lancamento_motivo`:
  - a seleção pegou mais de uma nota: a descrição identifica a nota, então filtre com `--nota` (nota
    identificada) ou com `--sem-nota` junto de `--data` e `--mercado` (linhas sem `nota`), como o próprio motivo
    indica;
  - o arquivo não tem a coluna `nota` (identidade antiga): **pare e pergunte** ao usuário se os itens
    selecionados (quantidade e total estão no motivo; o total impresso ajuda) são UMA nota. Só com o sim rode de
    novo com `--nota-unica-confirmada`. Nesse caso a descrição sai no formato anterior, o mesmo dos lançamentos
    já gravados, para a checagem de duplicidade continuar funcionando.
- **Identificador inválido para com erro**: fora de `AAAA-MM-DD-N`, com data diferente da `data` da linha, ou
  repetido em compras de outro mercado ou dia. Corrigir o arquivo é decisão do usuário; não contorne.
- **Recusa por `valor_total` com mais de 2 casas**: não é valor pagável nem gravável, e arredondar por conta
  própria faria a soma das linhas gravadas divergir da nota.

## Passos

1. Rode o `nota.py` acima; os grupos e as linhas vêm dele.
2. **Não duplicar**: `possiveis_ja_lancadas` traz o que pode ser esta compra. É comum ditar o total no caixa e
   mandar a nota depois. Pergunte **antes** de oferecer o lançamento:
   - mesma descrição: a nota já foi lançada. Não proponha de novo; se o valor mudou, é correção;
   - mesmo total, do dia anterior ao seguinte: "Você já lançou R$ 69,41 em 12/07 (mercado). É esta compra?" Se
     for, a mesma gravação tira a linha ditada (`remover`) e põe as da nota.
3. Ofereça lançar no livro do mês (contrato da skill `orcamento`) **uma linha de despesa por categoria**:
   > Lançar no orçamento? `12/07: Alimentação R$ 312,40 · Limpeza R$ 48,90 · Higiene R$ 27,30`
   > (descrição: "Mercado Pão de Açúcar (nota 2026-07-12-1)"). Confirma?
4. Uma confirmação para o lote inteiro. A saída do `nota.py` entra como veio no `gravacao.py`, com
   `--contrato livro`.
5. O usuário pode recusar (os itens ficam registrados mesmo assim) ou ajustar a categoria de um item antes de
   confirmar (ajuste vale para o catálogo também, com o antes/depois mostrado).
