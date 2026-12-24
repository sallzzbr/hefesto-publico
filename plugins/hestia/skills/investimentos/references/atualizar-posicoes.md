# Atualizar posições: narrar a resposta do `posicoes.py`

Detalhe do Fluxo 2 da skill `investimentos`. A resposta vira uma tela de confirmação de **escrita**: o que for
aprovado aqui vai para `carteira.csv` e para `snapshots.csv`, a série que a `analisar-investimentos` usa para
separar aporte de rendimento.

- **`perguntas`** → só o usuário sabe: faça todas antes do ok e siga o `como_responder` de cada uma.
- **`nao_conferido`** → faltou passar `--snapshots` ou `--movimentos`, e o script não teve como perguntar. Se o
  arquivo existe, rode de novo com ele.
- **`atualizadas`** → antes/depois com a variação em BRL e %, o percentual sempre sobre o saldo **anterior**. Saldo
  anterior R$ 0,00 devolve `variacao_pct: null` com motivo: 0% afirmaria "não mudou" sobre uma posição que saiu do
  zero.
- **`novos_no_print`** → proponha cadastrar (`falta_cadastrar` nomeia os campos que o print não tem: classe,
  instituição, indexador, vencimento). Ele **não** entra na `carteira_proposta`, porque montar a linha com `classe`
  chutada gravaria dado inventado. Com o cadastro aceito, o ativo vai num segundo JSON na mesma chamada do
  `gravacao.py`: a linha completa em `acrescentar` da carteira e o `snapshot_se_cadastrar` em `acrescentar` dos
  snapshots. Sem esse snapshot, a data do print fica sem total na evolução. Quando `mudancas` não traz o arquivo que
  você vai gravar (print só com ativo novo, ou mais antigo que a carteira), passe só o segundo JSON: com os dois, o
  script para. Se `avisos` disser que o print é anterior à carteira, confirme antes que o ativo ainda existe.
- **`ausentes_do_print`** → pergunte o que houve (resgatou? venceu? só não aparece nesse print?). **NUNCA remova
  sozinho**: o script mantém a linha na `carteira_proposta` com o saldo E a data antigos, e **sem snapshot**.
  Avançar a data afirmaria que a posição foi conferida neste print, e um snapshot com saldo velho na data de hoje
  faria a análise de rendimento dizer "estável" onde a verdade é "não sei".
- **`print_mais_antigo_que_a_carteira`** → o print é anterior à última atualização da linha. Diga isso com destaque,
  antes de pedir o ok, e confira a data do print. A linha da carteira não muda; só o snapshot daquela data é
  gravado.
- **`grafias_unidas`** → nomes que só diferem em caixa, acento ou espaço foram tratados como o mesmo ativo. Mostre;
  vale o nome da carteira.
- **`quantidade_mudou: true`** → diga isso ao narrar. Com a quantidade mudando, a variação de saldo mistura aporte
  com rendimento, e separar os dois é da `analisar-investimentos`.
- **`patrimonio_depois`** inclui as posições ausentes pelo saldo antigo, ou seja, mistura conferido com não
  conferido. Para o número limpo do que de fato mexeu, use `variacao_das_posicoes_confirmadas`.
