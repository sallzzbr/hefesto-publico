# Recorrências, status e fechamento: rodar, ler e narrar

As contas destes fluxos saem de script. O conector busca os CSVs, você os materializa em arquivos temporários
locais, roda e **narra o JSON**. Não refaça a conta por fora para conferir: se um número estiver errado, o
conserto é no script e no teste dele. À mão, um `;` dentro de aspas desloca as colunas e o ponto flutuante erra
centavos, e o número errado sai com cara de certo.

## Listar recorrências

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/recorrencias.py" --recorrencias <recorrencias.csv>
```

Apresente em BRL, com fixas e parceladas agrupadas, o total mensal comprometido (despesas) e o total recorrente
de receitas. Fixa é a linha com `parcelas_restantes` vazio; número quer dizer parcelamento. Três coisas para
narrar em vez de contornar:

- **`parcelas_zeradas`** lista parcelamento com 0 restante ainda no cadastro. Ele **continua** no total, porque
  o total diz o que o arquivo diz hoje. Ofereça remover a linha (é escrita, então confirme).
- **`avisos`** traz o que não muda número nenhum: `dia` fora de 1 a 31, nome vazio, nome repetido. Os dois
  últimos importam além da estética: o `resumo_mes.py` e o `gastos.py` casam recorrência com lançamento **por
  tipo e descrição igual ao nome**, uma vez por lançamento, e nome repetido ou vazio cega os dois. Aponte para
  o usuário corrigir.
- **`diferenca_receitas_menos_despesas`** é o que o CADASTRO diz, não previsão do mês: o mês real tem gasto
  variável que não está ali. Para a foto do mês, é o status.

## O script do status e do fechamento

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/resumo_mes.py" \
  --livro <AAAA-MM.csv> [--recorrencias <recorrencias.csv>]
```

Os dois fluxos pedem os mesmos números do mesmo arquivo; muda só o enquadramento. O script lê o cabeçalho antigo,
sem `tipo`, como despesa e **declara** que fez isso; omite a taxa de poupança, com o motivo, quando o mês não tem
receita; e **para** se encontrar um `tipo` que não é `despesa` nem `receita`.

Mostre os avisos de grafias fundidas e os índices de `linhas_identicas`. Os totais incluem todas as ocorrências:
não exclua linha sem confirmação.

## Status do mês

1. Leia o CSV do mês atual, ou do mês que o usuário indicar. Se ele não estiver na pasta resolvida, veja a pasta
   antiga (`references/arquivos-e-formatos.md`). Não existindo em lugar nenhum, diga que ainda não há
   lançamentos e ofereça lançar o primeiro ou abrir o mês, com confirmação.
2. Apresente em BRL o que o JSON devolveu: receitas do mês, despesas do mês, **investido no mês**
   (`investido_no_mes` e a lista `aportes`, em linha própria, quando houver), **resgatado no mês**
   (`resgatado_no_mes` e a lista `resgates`, em linha própria, quando houver), **saldo em caixa**
   (`saldo_em_caixa`), e a quebra de **despesas** por categoria, da maior para a menor, com valor e % do total.
   Aporte não entra nessa quebra (não é gasto), e o resgate não entra nas receitas (não é renda).
3. Se `recorrencias.csv` existir, mostre também o **comprometido restante** (contas do cadastro que faltam) e os
   **dois saldos projetados**, sempre juntos; iguais, um só:
   - `sem_receitas_a_cair`: o caixa menos as contas que faltam;
   - `com_receitas_a_cair`: soma a isso a receita cadastrada que ainda não foi lançada, como o salário. Diga qual
     falta e o dia dela.

   Receita em `em_duvida` parece já ter caído com outra descrição ("Salário do mês") e fica fora da soma: pergunte
   se é a mesma. Conta com o nome do cadastro conta como paga no mês, mesmo com outro valor: mostre a diferença de
   `lancadas_com_outro_valor` ("luz: R$ 213,40, R$ 33,40 acima do previsto"). `lancadas_mais_de_uma_vez` pode ser
   a estimativa e o valor real somados: pergunte. Nome só parecido sai em `possiveis` e não dá baixa.

   Mostre `comprometido_restante.parcelas_zeradas` como alerta. Essas parcelas, com saldo zero, ainda entram na
   projeção enquanto estiverem no cadastro. Peça confirmação para corrigir o cadastro e recalcule.

   Esse relatório não autoriza escrita nem baixa de parcela: abertura é o Fluxo 2. Sem cadastro, omita a seção.
4. **Categorias redundantes** acumuladas (ex.: "Mercado" e "Alimentação" coexistindo): sugira consolidar, mas NÃO
   consolide sozinho. Descreva o que mudaria e pergunte se o usuário quer fazer isso, e em qual rótulo.
5. Se o acompanhamento de investimentos estiver ativo, confira a data das últimas posições disponíveis e lembre
   de atualizá-las quando faltarem ou forem de mês anterior. Falha de leitura exige informar a incerteza. Não crie
   agendamento nem grave dados neste fluxo.
6. Para análise histórica (evolução, médias, variações fora do padrão), indique a skill `analisar-gastos`: o
   status é a foto do mês, não a comparação entre meses.

## Fechar o mês

**Operação só de leitura: nunca apague, mova, renomeie ou sobrescreva o CSV.** É a mesma foto do status, narrada
como encerramento, com as maiores despesas individuais (top 5 por `valor`) e a **poupança do mês** e a **taxa de
poupança** ((receitas − despesas) ÷ receitas, com o aporte contado como poupança e o resgate fora das receitas).

Se quiser, ofereça salvar esse fechamento num arquivo SEPARADO (ex.: `2026-06-resumo.md`, na mesma pasta), só com
confirmação explícita e sem tocar no CSV de lançamentos. Lembre que isto não é conselho de investimento: é um
retrato do mês.

## Conferência de proventos históricos

Receitas antigas em `Investimentos` cuja descrição mencione dividendos, proventos, JCP, juros sobre capital, cupom ou rendimento exigem conferir a classificação com o dono. A descrição é indício, não prova: não converter automaticamente nem inferir classificação pela ausência de palavras. Os scripts de resumo e análise histórica retornam `conferencia.estado: classificacao_pendente`, lançamentos identificados e `totais_provisorios: true` nesses casos. Os cálculos preservam as categorias originais; não apresentar totais, taxa de poupança ou comparação entre meses como conferidos enquanto houver pendência, inclusive no mês anterior.

Mostrar o lançamento e perguntar uma classificação por vez, encerrando o turno: resgate do patrimônio ou provento recebido? Reaproveitar resposta já dada para o mesmo lançamento. Resgate permanece transferência; provento recebido entra como receita em outra categoria escolhida pelo dono. Apresentar a correção exata e obter autorização antes de escrever, preservando histórico e evitando duplicação; não alterar planilha nem CSV automaticamente. Recalcular após correção autorizada. Se o dono confirmar resgate, registrar essa decisão na conversa/relatório sem falsificar o dado de origem; o detector pode continuar emitindo o indício, que deve ser confrontado com a confirmação registrada. Ausência de alerta não comprova revisão de todo o histórico.
