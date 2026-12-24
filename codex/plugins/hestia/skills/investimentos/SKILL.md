---
name: investimentos
description: Use quando o usuário quiser registrar movimentos, atualizar posições por extrato ou imagem da corretora, gerenciar ativos ou criar e editar metas de investimento.
---

# Investimentos

Na primeira utilização, leia `../../RUNTIME.md` e `../../shared/skills/orcamento/references/defaults.md`.
Antes de executar este fluxo, leia `../../shared/skills/investimentos/CONTRATO.md`, que traz as regras e as
proibições, e, antes de cada fase, a reference que ele indica em **Leitura por fase**
(`../../shared/skills/investimentos/references/`). Após uma compactação, releia esta skill, o contrato e a
reference da fase atual antes de agir. Este entrypoint e o runtime prevalecem para paths, ferramentas e
autorização.

## Fluxo nativo

1. Resolva a subpasta `investimentos/` e valide os cabeçalhos de carteira, movimentos, snapshots
   e metas antes de propor alteração.
2. Extraia apenas fatos visíveis nos documentos do usuário. Para posições, materialize os dados com o
   nome da carteira ("CDB BANCO X 102% DO CDI" é o "CDB Banco X 102% CDI"; na dúvida, pergunte, e mostre
   os pares na confirmação) e execute `python3 -B ../../shared/scripts/posicoes.py` conforme o contrato,
   com `--snapshots` e `--movimentos`; não calcule variação de cabeça. Faça as `perguntas` antes do ok:
   o saldo já traz o aporte ou o resgate do dia (`--inclui` ou `--nao-inclui`, que vira
   `inclui_movimentos_do_dia` no snapshot), a troca do saldo já gravado nesta data e o ativo novo de
   nome parecido com o de um ausente. Com `print_mais_antigo_que_a_carteira`, avise com destaque e
   confira a data: a linha da carteira não muda, só o snapshot é proposto. Ativo novo aceito leva para
   os snapshots o `snapshot_se_cadastrar` dele, junto com a linha completa na carteira.
3. Monte o lote completo com antes/depois, com `python3 -B ../../shared/scripts/gravacao.py montar`: a
   saída do `posicoes.py` entra como veio, e `conferir` aponta movimento igual já registrado e, com
   `--snapshots`, print do ativo no dia do movimento: pergunte se o saldo já o trazia e grave a resposta
   na linha do snapshot. Carteira guarda o estado atual; movimentos e snapshots preservam o histórico, e
   linha errada se corrige com `trocar` ou `remover`; metas são declarações do usuário. O valor do
   movimento é sempre positivo, e o sentido vem de `operacao`: resgate impresso com sinal de menos é
   gravado sem ele. O espelho de aporte no livro do orçamento é despesa na categoria `Investimentos`: o
   resumo o mostra como investido no mês, fora das despesas e da análise de gastos, e o conta como
   poupança. O espelho de resgate é receita nessa categoria: o resumo o mostra como resgatado no mês,
   fora das receitas e da taxa, e o soma no saldo em caixa. Provento não usa esse espelho.
4. Mostre o lote e grave somente depois do ok (seção abaixo).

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

Confira cada posição da carteira e cada linha de snapshots, movimentos e livro separadamente. Uma atualização confirmada da carteira pode ter o snapshot pendente.

## Confirmação antes de gravar

O pedido de lançar, registrar ou atualizar não autoriza a escrita. Antes de cada gravação no
Drive, mostre a linha ou o lote final exato (arquivo de destino, linhas em CSV cru e, na edição,
o antes/depois) e espere o ok do usuário, como no contrato. A única exceção é o usuário dizer
explicitamente, nesta sessão, que pode gravar sem mostrar. Esta regra prevalece sobre o
reaproveitamento de autorização do runtime.

Sem escrita do conector, entregue o lote pronto e bloqueie a mutação. Não invente operação de
Drive. Nunca recomende ativo, corretora, compra ou venda.

## Conferência de proventos históricos

Receitas antigas em `Investimentos` cuja descrição mencione dividendos, proventos, JCP, juros sobre capital, cupom ou rendimento exigem conferir a classificação com o dono. A descrição é indício, não prova: não converter automaticamente nem inferir classificação pela ausência de palavras. Os scripts de resumo e análise histórica retornam `conferencia.estado: classificacao_pendente`, lançamentos identificados e `totais_provisorios: true` nesses casos. Os cálculos preservam as categorias originais; não apresentar totais, taxa de poupança ou comparação entre meses como conferidos enquanto houver pendência, inclusive no mês anterior.

Mostrar o lançamento e perguntar uma classificação por vez, encerrando o turno: resgate do patrimônio ou provento recebido? Reaproveitar resposta já dada para o mesmo lançamento. Resgate permanece transferência; provento recebido entra como receita em outra categoria escolhida pelo dono. Apresentar a correção exata e obter autorização antes de escrever, preservando histórico e evitando duplicação; não alterar planilha nem CSV automaticamente. Recalcular após correção autorizada. Se o dono confirmar resgate, registrar essa decisão na conversa/relatório sem falsificar o dado de origem; o detector pode continuar emitindo o indício, que deve ser confrontado com a confirmação registrada. Ausência de alerta não comprova revisão de todo o histórico.
