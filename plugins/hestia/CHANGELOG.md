# Changelog — hestia

## 2.2.2 (2026-12-24)

- A busca no Drive é lida até a última página, antes de gravar e de analisar. No teste no Drive de verdade, o segundo arquivo de mesmo nome só apareceu na segunda página; quem parasse na primeira veria um arquivo só e poderia dar um total errado, sem aviso (issue 293).
- Arquivo recém-mandado para a lixeira que ainda aparece na busca é ignorado, e não contado como repetido.

## 2.2.1 (2026-12-24)

- Os 19 comandos que as skills mandam rodar trazem o caminho do script entre aspas. Com espaço no caminho do plugin, nenhum deles rodava.

## 2.2.0 (2026-12-23)

Evita lançar o mesmo dinheiro duas vezes e confere cada gravação no Drive (issue 293).

Gravação no Drive:

- As três skills que gravam seguem um só passo a passo: baixar o arquivo, montar a cópia por script, criar o arquivo novo como CSV, reler, comparar e só então mandar o antigo para a lixeira. Antes a skill mandava acrescentar a linha no fim do arquivo, o que o conector não faz, e cada sessão improvisava.
- `gravacao.py`, novo, monta a cópia e compara. O que não muda passa igual, e o que pode já estar lançado volta como pergunta, também quando o gasto ditado e a nota dele chegam no mesmo pedido.
- Dois arquivos com o mesmo nome, lixeira recusada, duas sessões ao mesmo tempo e resposta incerta têm regra escrita.

Orçamento:

- Corrigir ou apagar um lançamento virou um fluxo, com o antes e o depois na tela e o seu ok.
- Estorno reduz ou apaga a compra original e não entra como receita. Pagar a fatura do cartão não vira gasto novo quando as compras dela já foram lançadas.
- Na abertura do mês, a conta que parece já lançada, como o aluguel pago no dia 4, vira pergunta, mesmo anotada com o nome de outra conta. Antes ela entrava de novo, sem aviso. A conta variável que já chegou entra pelo valor real.
- O plano da abertura sai do `abertura.py`, novo: linhas, parcelas antes e depois, possíveis repetidas e totais. Ele também diz onde uma abertura parou e o que falta.
- Com duas contas de mesmo nome, cada uma fica com o lançamento de valor mais próximo.
- O registro da abertura é um arquivo pequeno por mês. O anterior guardava tudo num arquivo só e crescia a cada mês; ele é conferido uma vez e sai do caminho.

Mercado:

- A nota repetida é apontada antes de gravar. Nota com o mesmo total de um gasto já ditado, no mesmo dia ou num dia vizinho, vira pergunta antes de entrar no orçamento.

Investimentos:

- A skill pergunta se o saldo do print já trazia o aporte ou o resgate do dia e guarda a resposta em `snapshots.csv`, na coluna opcional `inclui_movimentos_do_dia`. Com ela, o rendimento do ativo é calculado; antes ele ficava de fora para sempre. Arquivo sem a coluna continua valendo.
- Segundo print do mesmo ativo no mesmo dia gera oferta de troca. O nome do print é casado com o da carteira, para o mesmo ativo não contar duas vezes.
- Aporte lançado pelo orçamento ou pela abertura do mês gera oferta de registrar o movimento. Ativo cujo saldo mudou sem movimento sai apontado no rendimento, para conferência.
- Na evolução do patrimônio, provento pago depois da venda não gera mais dúvida, e resgate de um ativo já zerado passa a ser apontado.

Skills:

- As regras voltam inteiras depois que o Claude Code resume uma conversa longa. Em `orcamento` e `mercado`, a regra de não somar dinheiro de cabeça ficava num trecho que o resumo descartava. O detalhe de cada fase agora fica em arquivos próprios, lidos na hora.

## 2.1.0 (2026-12-23)

Corrige contas que saíam erradas sem aviso (issue 292).

Mercado:

- O preço comparado é o que você pagou, já com o desconto do item. A etiqueta aparece ao lado quando é diferente. Antes, a marca que saiu mais barata pelo desconto aparecia como a mais cara.
- Produto comprado por unidade é comparado por quilo ou litro quando o catálogo diz quanto vem na embalagem, na coluna opcional `conteudo` (`5 kg`, `900 ml`; fardo com 12 de 1 l, `12 l`). Antes, um arroz de 5 kg comprado por unidade derrubava a análise inteira. Catálogo sem a coluna continua lido: o produto fica fora das comparações de preço e de quantidade, com o motivo, e o resto é analisado.
- A análise de vários meses recebe um arquivo por mês. Repetir a opção usava só o último mês, sem aviso.
- Desconto geral do cupom gera pergunta, mesmo quando a soma bate, até aparecer no valor pago dos itens ou você mandar manter a diferença.
- Total negativo de item não conta como preço de compra: fica fora da comparação, com o motivo.

Orçamento:

- O mês que ainda não fechou sai marcado como em curso, fica fora da média e da tendência e não aponta queda de categoria. No dia 3, com salário e aluguel lançados, a poupança parecia ter subido.
- `Investimento`, no singular, também conta como aporte e resgate, em vez de gasto e renda.
- Valor malformado é recusado. `18 90`, `1.5,00` e `1.23,45` entravam como 1.890,00, 15,00 e 123,45.
- O status mostra dois saldos projetados: sem e com a receita do cadastro que ainda vai cair. No começo do mês, com o salário por lançar, aparecia só um valor negativo. Receita que parece já ter caído com outra descrição fica fora da soma até você confirmar.
- Conta lançada com o nome do cadastro conta como paga, mesmo com outro valor, e o status mostra a diferença. A mesma conta lançada duas vezes no mês é apontada.

Investimentos:

- Valor negativo em movimento, snapshot, carteira ou meta para com erro: o sinal vem da operação. Operação desconhecida gera aviso também nas metas.
- Sem base de cálculo, os totais saem vazios com o motivo, e não 0,00. Print que ficou logo fora do período é avisado, com a data que o inclui, e pedir um ativo que não existe para com a lista dos que existem.
- Nome de ativo com maiúscula ou acento diferente não vira outro ativo.
- Trocar um ativo por outro não apaga o total da evolução. Cada data cobra só os ativos que os prints, os movimentos ou a carteira mostram que existiam nela, e cita os que ficaram fora na dúvida, como o que já tinha saldo antes do primeiro aporte anotado.
- Print mais antigo que a carteira entra só no histórico; a carteira não volta no tempo. Ativo novo no print já vem com o primeiro snapshot dele.
- Data de atualização fora do formato em qualquer linha da carteira para a leitura do print, e valor ilegível em operação desconhecida para o cálculo. Antes os dois passavam.
- Com mais de uma meta, a skill avisa que ritmo e previsão pedem os movimentos de cada uma separados. O valor já juntado em cada meta é perguntado a cada análise, porque nenhum arquivo o guarda.

## 2.0.0 (2026-12-23)

**Dois comandos mudaram de função.** `/hestia:mercado` e `/hestia:investimentos` agora abrem as skills de registro. A análise que eles abriam está em `/hestia:analisar-mercado` e `/hestia:analisar-investimentos`. Os dois tinham o nome de uma skill, e o Claude Code entregava o comando no lugar dela: ao chamar `mercado` para registrar uma nota, o modelo recebia as instruções de análise.

- `mercado` e `investimentos` levam quem pede análise para a skill de análise, em vez de pedir uma nota ou um lançamento. Digitadas sem mais nada, perguntam se é para registrar ou ver a análise.
- `analisar-mercado` analisa só o produto ou tipo citado no pedido, e `analisar-investimentos` diz o que entrega quando o pedido não traz foco. As duas regras estavam só nos comandos que saíram.
- Os outros 12 comandos continuam valendo para digitar. Eles saíram da lista que o modelo recebe, onde repetiam as skills, e agora só você os aciona. Se um `CLAUDE.md` ou um agente manda o Claude usar um deles, troque pelo nome da skill, como `hestia:orcamento`.
- As descrições das seis skills encolheram de 464 para 312 caracteres em média. Ficaram as frases de quem usa e o nome da skill vizinha; saiu o lugar onde os dados ficam.

## 1.2.0 (2026-12-22)

Confere cada linha do cupom antes de casar com o catálogo (`extracao.py`). A leitura fica numa etapa temporária com origem, trecho e situação de cada campo: lido, ausente, ilegível ou divergente.

Aponta preço ou nome que está no trecho de outra linha, mesmo com a soma certa. Trata desconto por item, linha repetida e fotos sobrepostas. Campo incerto fica vazio ou vira pergunta, e as perguntas saem agrupadas. Valor com dígito ilegível ou cortado não conta como lido, e o sinal de menos impresso distingue cancelamento de compra. As linhas do CSV de itens saem do script, com as mesmas colunas. Preços já trocados na transcrição continuam dependendo da conferência humana.

## 1.1.0 (2026-12-12)

Interpreta pesos decimais, protege cálculos de parcelas e oferece sugestões opcionais de orçamento e lista de compras.

Agrupa grafias de despesas, sinaliza linhas idênticas e exige reconciliação por arquivo no Drive. Resolve apelidos do catálogo e recusa duplicatas. Soma quantidades por semana ISO, compara marcas e meses, indica ausências e calcula alocação, prazos, evolução por classe e proventos por mês.

## 1.0.0 (2026-12-12)

Listas de taxas passam a usar ponto e vírgula entre cenários. A vírgula é decimal. Valida datas, campos e valores antes das somas. Reconcilia recorrências uma a uma, aceita cadastros sem linhas e calcula a parcela final e o ritmo dos últimos três meses. Reconhece o cabeçalho Tipo, calcula a chegada sem arredondar a média intermediária e informa o atraso em dias e meses.

## 0.13.3

Fixtures com procedência incerta substituídas por cenário sintético explícito; procedência documentada nos testes.

> Histórico anterior à 0.12.2 vive nos commits do repositório privado; o espelho público nasce
> com histórico fresco a cada release, e este arquivo é o que sobrevive à travessia.

## 0.13.2

- Sinaliza possíveis proventos históricos classificados como Investimentos no resumo e na análise entre meses, com totais provisórios e classificação pendente. Mantém dados e cálculos originais até decisão e correção autorizada; nunca migra lançamentos automaticamente.

## 0.13.1

- Alinha a descrição de recorrências na abertura e distingue estimativa do relatório de reconciliação pelo journal.

## 0.13.0 (2026-11-02)

Decisões do dono sobre os achados HES-05 e HES-04 da revisão de 2026-11-01. Muda cálculo e
formato, por isso minor.

- Aporte e resgate são transferências com o próprio patrimônio, não gasto nem renda. A despesa na
  categoria `Investimentos` (espelho de aporte) sai das despesas, da quebra por categoria e das
  maiores despesas e aparece em linha própria, `investido_no_mes` (com a lista `aportes`). A
  receita nessa categoria (espelho de resgate) sai das receitas e aparece em `resgatado_no_mes`
  (com a lista `resgates`). O `saldo` virou `saldo_em_caixa` = receitas mais resgates menos
  despesas menos aportes; a taxa de poupança passa a ser `poupanca_do_mes` / receitas, com
  `poupanca_do_mes` = receitas menos despesas: o aporte conta como poupança e o resgate não conta
  como renda. Receita 8500, aluguel 3000 e aporte 2000 dão 64,71%, e não mais 41,18%; resgate e
  aporte de 10000 no mesmo mês (rebalanceamento) continuam dando 64,71% e caixa de 5500, em vez
  de contar o mesmo dinheiro duas vezes (83,78%); resgate de 2000 sem aporte dá 64,71% e caixa
  de 7500. Mês cuja única entrada é resgate não tem taxa, com motivo. O `gastos.py` aplica a
  mesma regra na visão do mês, tira o aporte da evolução, das variações fora do padrão, das
  categorias novas e das maiores mudanças, e traz as séries `aportes_por_mes` e
  `resgates_por_mes`. A comparação com o mês anterior volta a trazer a poupança
  (`poupanca_anterior`, `poupanca_delta`, `taxa_de_poupanca_anterior_pct`, nula com motivo sem
  receita) ao lado do caixa e de `investido_*` e `resgatado_*`: o "saldo R$ X acima de maio" da
  skill é a poupança, e a queda do caixa explicada pelo aporte maior não é piora. Receita que não
  é resgate (provento, dividendo) vai em outra categoria.
- Cada nota de mercado tem identidade própria: coluna `nota` no fim do `AAAA-MM-itens.csv`, no
  formato `AAAA-MM-DD-N`. A descrição do lançamento passa a ser `Mercado <nome> (nota <id>)` e o
  `nota.py` ganha `--nota`; identificador fora do formato, com data diferente da linha ou repetido
  em outra compra para com erro. Arquivo sem a coluna continua lido pela identidade antiga
  (data, mercado), sem identificador inventado e com a descrição antiga, e o lançamento dele só é
  proposto com `--nota-unica-confirmada`, depois de o usuário confirmar que a seleção é uma nota
  só. A skill oferece migrar o cabeçalho, com confirmação. No arquivo migrado, a compra antiga
  (com `nota` vazia) que divide mercado e dia com uma compra identificada se seleciona com
  `--sem-nota`, combinável com `--data`/`--mercado` e ainda sujeito à confirmação de nota única,
  e sai com a descrição antiga; `--nota` vazio e `--nota` com `--sem-nota` param com erro, e o
  motivo do lançamento recusado indica o filtro que isola cada nota.

## 0.12.5 — 2026-09-09

- Rendimento usa a janela efetiva de snapshots por ativo, informa fluxos externos e recusa ordem intradiária incerta. Ritmo de metas não replica fluxo global entre potes: cadastro com várias metas exige recorte declarado para uma meta, preservando progresso sem projeção quando ausente.

## 0.12.4 — 2026-09-06 (correções dos testes Codex)

- Análise de mercado exclui linhas sem quantidade/preço unitário das comparações e informa os campos ausentes, preservando o gasto. Quantidades e desvios usam a unidade-base do catálogo, explicitada no resultado. Quantidades pequenas preservam precisão suficiente para não aparecerem como zero.

## 0.12.3 — 2026-09-05 (preparação para teste Claude)

- Abertura de mês confirma o efeito completo e registra estados antes/depois em journal para detectar e reconciliar gravações parciais. Os CSVs existentes mantêm o formato; o conector continua sem transação entre arquivos.
- `name` explícito em todas as skills, alinhado ao diretório.

## 0.12.2 — 2026-09-02 (milhar com ponto sem centavos)

Correção da auditoria adversarial de 2026-09-01, reproduzida pelos dois revisores.

- `scripts/brl.py`: `"R$ 1.500"` era lido como `1.500` — um real e cinquenta. O ponto só
  virava milhar quando havia vírgula. Agora `-?[1-9]\d{0,2}(\.\d{3})+` sem vírgula é milhar;
  `0.500` (quantidade) e `1234.56` seguem decimais. O caminho real era a CLI do
  `juros_compostos.py` (`--inicial`, `--aporte`, `--alvo`), que recebe texto do usuário ou do
  modelo; o CSV do orçamento exige vírgula e não era afetado.
- `brl()` passa a recusar explicitamente o formato EN `1,234.56` (o docstring já prometia; a
  ordem dos replaces lia como 1234,56).
- Docstring de `tributar_por_tranche` dizia `meses * 30`; o código usa 365/12 desde a revisão
  anterior.
- Teste novo `tests/test_brl.py` (23 casos) — o parser de dinheiro não tinha teste direto.
