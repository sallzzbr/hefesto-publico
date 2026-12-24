---
name: orcamento
description: Use quando o usuário quiser lançar, corrigir ou estornar despesa ou receita, abrir o mês, gerenciar recorrências, ver status ou fechar o orçamento doméstico em BRL.
---

# Orçamento Doméstico

Na primeira utilização, leia `../../RUNTIME.md` e `../../shared/skills/orcamento/references/defaults.md`.
Antes de executar este fluxo, leia `../../shared/skills/orcamento/CONTRATO.md`, que traz as regras e as
proibições, e, antes de cada fase, a reference que ele indica em **Leitura por fase**
(`../../shared/skills/orcamento/references/`). Para abrir o mês, siga integralmente
`../../shared/skills/orcamento/references/abertura-mes-segura.md`. Após uma compactação, releia esta skill, o
contrato e a reference da fase atual antes de agir. Este entrypoint e o runtime prevalecem para paths,
ferramentas e autorização.

## Fluxo nativo

1. Resolva a subpasta `orcamento/`, aplique fallback legado somente para leitura e valide os
   cabeçalhos. Dados ficam no Drive; nunca use IDs ou invente operações do conector.
2. Para lançar ou gerenciar recorrências, monte a cópia com
   `python3 -B ../../shared/scripts/gravacao.py montar` e resolva o que vier em `conferir`: pode ser
   dinheiro que já está no livro. Fatura do cartão não é gasto novo quando as compras dela já foram
   lançadas uma a uma: lance só a que faltar, e juros, multa e anuidade à parte. Estorno reduz ou apaga
   a compra original, no mês dela, e nunca entra como receita. Aporte ou resgate: pergunte de qual ativo é e
   ofereça registrar também o movimento, pela skill `investimentos`. Para corrigir, use `trocar`, `remover` ou
   `estornar`, mostre o antes e o depois e espere o ok (seção abaixo).
3. Para abrir o mês, `python3 -B ../../shared/scripts/abertura.py planejar` devolve as linhas, as parcelas
   antes e depois, os totais e, em `possiveis_ja_lancadas`, as contas que podem já estar no livro. Pergunte
   sobre cada uma e rode de novo, com todas as respostas no mesmo comando, até não sobrar pergunta. A linha no
   livro, sozinha, nunca autoriza baixar parcela.
   Conta variável que já chegou: `--valor "Conta de luz=213,40"`. Com uma autorização para o efeito total,
   grave o registro da abertura, depois o livro e por fim o cadastro. `abertura.py conferir` diz o próximo
   passo antes de cada gravação e depois de falha ou retorno incerto: não repita escrita às cegas nem prometa
   atomicidade.
4. Para listar recorrências e resumir o mês, execute `../../shared/scripts/recorrencias.py` e
   `../../shared/scripts/resumo_mes.py`. Narre o JSON; não some CSV de cabeça. Aporte (despesa
   na categoria `Investimentos`) e resgate (receita nessa categoria) são transferências, não
   gasto nem renda: narre `investido_no_mes` e `resgatado_no_mes` em linhas próprias,
   `saldo_em_caixa` (que soma o resgate e desconta o aporte) e a taxa de poupança (que conta o
   aporte como poupança e deixa o resgate fora das receitas) como o JSON devolve. Com
   recorrências, dê juntos os dois saldos projetados: `sem_receitas_a_cair` desconta as contas que
   faltam, e `com_receitas_a_cair` soma a receita cadastrada ainda não lançada. Receita em
   `em_duvida` parece já ter caído com outra descrição: pergunte. Conta com o nome do cadastro conta
   como paga no mês, mesmo com outro valor: mostre a diferença de `lancadas_com_outro_valor`.
   `lancadas_mais_de_uma_vez` pede conferência; nome só parecido (`possiveis`) não dá baixa.
5. Status e fechamento são leitura. Fechar nunca apaga, move ou sobrescreve o livro.

## Escrita segura no Drive

O conector não edita arquivo nem acrescenta linha: ele cria arquivo e manda arquivo para a lixeira. Toda
gravação cria a versão nova do arquivo inteiro. Antes da primeira da sessão, leia
`../../shared/skills/orcamento/references/gravacao-segura.md`. Sempre nesta ordem:

1. Ache o arquivo pelo nome exato, fora da lixeira, em todas as páginas da busca. Dois com o mesmo nome: pare
   e pergunte qual vale, também para ler.
2. Baixe o arquivo, monte a cópia com o `gravacao.py`, mostre o que ele devolveu e espere o ok.
3. Releia imediatamente antes de gravar. Se mudou, interrompa e mostre o novo lote para confirmação.
4. Crie o arquivo novo como CSV, sem converter em planilha do Google.
5. Releia depois de gravar e compare com o script. Só se estiver igual, mande o antigo para a lixeira.

Em timeout ou resultado incerto, nunca repita a gravação: releia cada destino e separe o que foi
confirmado do que continua pendente. Só proponha repetir a parte comprovadamente ausente, com nova
confirmação. Se a lixeira recusar, não insista: diga qual é o arquivo novo e peça que o usuário apague o
antigo.

A abertura do mês tem ainda o registro do item 3 do fluxo. Mostre os avisos de grafias fundidas e os índices de `linhas_identicas` do resumo. Os totais incluem todas as ocorrências. Não exclua linhas sem confirmação.

## Confirmação antes de gravar

O pedido de lançar, registrar ou atualizar não autoriza a escrita. Antes de cada gravação no
Drive, mostre a linha ou o lote final exato (arquivo de destino, linhas em CSV cru e, na edição,
o antes/depois) e espere o ok do usuário, como no contrato. A única exceção é o usuário dizer
explicitamente, nesta sessão, que pode gravar sem mostrar. Esta regra prevalece sobre o
reaproveitamento de autorização do runtime.

Sem escrita disponível, entregue plano e preview completos e bloqueie somente a mutação. Não dê
conselho de investimento e nunca grave dados no cache.

## Conferência de proventos históricos

Receitas antigas em `Investimentos` cuja descrição mencione dividendos, proventos, JCP, juros sobre capital, cupom ou rendimento exigem conferir a classificação com o dono. A descrição é indício, não prova: não converter automaticamente nem inferir classificação pela ausência de palavras. Os scripts de resumo e análise histórica retornam `conferencia.estado: classificacao_pendente`, lançamentos identificados e `totais_provisorios: true` nesses casos. Os cálculos preservam as categorias originais; não apresentar totais, taxa de poupança ou comparação entre meses como conferidos enquanto houver pendência, inclusive no mês anterior.

Mostrar o lançamento e perguntar uma classificação por vez, encerrando o turno: resgate do patrimônio ou provento recebido? Reaproveitar resposta já dada para o mesmo lançamento. Resgate permanece transferência; provento recebido entra como receita em outra categoria escolhida pelo dono. Apresentar a correção exata e obter autorização antes de escrever, preservando histórico e evitando duplicação; não alterar planilha nem CSV automaticamente. Recalcular após correção autorizada. Se o dono confirmar resgate, registrar essa decisão na conversa/relatório sem falsificar o dado de origem; o detector pode continuar emitindo o indício, que deve ser confrontado com a confirmação registrada. Ausência de alerta não comprova revisão de todo o histórico.

No status do mês atual, se faltar o livro, ofereça abrir o mês com confirmação. Se o acompanhamento de investimentos estiver ativo, confira a data das últimas posições disponíveis e lembre de atualizá-las quando faltarem ou forem de mês anterior. Falha de leitura exige informar a incerteza. Não crie agendamento nem grave dados nesse fluxo. Mostre `comprometido_restante.parcelas_zeradas` como alerta. As parcelas vencidas com saldo zero ainda entram na projeção enquanto cadastradas. Peça confirmação para corrigir o cadastro e recalcule.
