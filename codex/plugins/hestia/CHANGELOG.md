# Changelog

## 1.4.2 (2026-12-24)

- A busca no Drive é lida até a última página, antes de gravar e de analisar. No teste no Drive de verdade, o segundo arquivo de mesmo nome só apareceu na segunda página; quem parasse na primeira veria um arquivo só e poderia dar um total errado, sem aviso (issue 293).
- Arquivo recém-mandado para a lixeira que ainda aparece na busca é ignorado, e não contado como repetido.

## 1.4.1 (2026-12-24)

- O `RUNTIME.md` manda abrir sem a conversa herdada (`fork_turns: "none"`), com brief completo, o papel que exige contexto separado ou tem modelo ou esforço pedido. Preferência que a sessão não puder atender é avisada, sem troca em silêncio. Nenhuma skill deste pacote abre esses papéis hoje (issue 303).
- Subagente que cai por rede, limite de uso ou interrupção pode receber o mesmo pedido de novo quando só lê ou quando dá para provar que nada foi gravado. Na dúvida, ou se algo foi gravado, continua tratado como erro.
- O pacote não traz mais `MODELOS.md` nem o protocolo dos controladores, que só Odin, Hermes e Mimyr usam. O `RUNTIME.md`, lido por toda skill, cai de 9,5 KB para 6 KB.
- Os 19 comandos dos contratos trazem o caminho do script entre aspas. Com espaço no caminho do pacote, nenhum deles rodava.

## 1.4.0 (2026-12-23)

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

- `orcamento`, `mercado`, `investimentos` e `analisar-investimentos` mandam ler, antes de cada fase, o arquivo com o detalhe dela, e reler depois de uma compactação.

## 1.3.0 (2026-12-23)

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

## 1.2.2 (2026-12-23)

- Os contratos de `mercado` e `investimentos` levam quem pede análise para a skill de análise, em vez de pedir uma nota ou um lançamento. Chamadas sem pedido, perguntam se é para registrar ou ver a análise. No Codex os nomes digitados não mudam.
- A análise de mercado restringe a um produto ou tipo citado no pedido. A de investimentos diz o que entregar quando o pedido não traz foco.
- Os contratos deixaram de mandar usar atalhos que só existem no Claude Code.

## 1.2.1 (2026-12-22)

- `MODELOS.md` troca exemplos de modelo, alguns já em retirada no Codex, por critério de escolha por papel e link para a página oficial. Também sai a contagem fixa de plugins. Quem pede um modelo passa a ser orientado a informar o `effort`, porque escolher só o modelo usa o effort padrão dele. A herança da sessão continua sendo o padrão (issue 276).

## 1.2.0 (2026-12-22)

Confere cada linha do cupom antes de casar com o catálogo (`extracao.py`). A leitura fica numa etapa temporária com origem, trecho e situação de cada campo: lido, ausente, ilegível ou divergente.

Aponta preço ou nome que está no trecho de outra linha, mesmo com a soma certa. Trata desconto por item, linha repetida e fotos sobrepostas. Campo incerto fica vazio ou vira pergunta, e as perguntas saem agrupadas. Valor com dígito ilegível ou cortado não conta como lido, e o sinal de menos impresso distingue cancelamento de compra. As linhas do CSV de itens saem do script, com as mesmas colunas. Preços já trocados na transcrição continuam dependendo da conferência humana.

## 1.1.0 (2026-12-12)

Interpreta pesos decimais, protege cálculos de parcelas e oferece sugestões opcionais de orçamento e lista de compras.

Agrupa grafias de despesas, sinaliza linhas idênticas e exige reconciliação por arquivo no Drive. Resolve apelidos do catálogo e recusa duplicatas. Soma quantidades por semana ISO, compara marcas e meses, indica ausências e calcula alocação, prazos, evolução por classe e proventos por mês.

## 1.0.0 (2026-12-12)

Listas de taxas passam a usar ponto e vírgula entre cenários. A vírgula é decimal. Valida datas, campos e valores antes das somas. Reconcilia recorrências uma a uma, aceita cadastros sem linhas e calcula a parcela final e o ritmo dos últimos três meses. Reconhece o cabeçalho Tipo, calcula a chegada sem arredondar a média intermediária e informa o atraso em dias e meses.

## 0.2.3

Fixtures com procedência incerta substituídas por cenário sintético explícito; procedência documentada nos testes.

## 0.2.2

- Sinaliza possíveis proventos históricos classificados como Investimentos no resumo e na análise entre meses, com totais provisórios e classificação pendente. Mantém dados e cálculos originais até decisão e correção autorizada; nunca migra lançamentos automaticamente.

## 0.2.1

- Runtime respeita CODEX_HOME explícito para defaults, sem ler configuração real por fallback.
- Alinha a descrição de recorrências na abertura e distingue estimativa do relatório de reconciliação pelo journal.

## 0.2.0 (2026-11-02)

- Gravar exige mostrar e confirmar, como no Claude (achado CX-01). As seis skills nativas deixam
  de tratar o pedido de lançar ou registrar como autorização: mostram a linha ou o lote final e
  esperam o ok, salvo dispensa explícita do usuário na sessão. A regra fica nas skills e prevalece
  sobre o reaproveitamento de autorização do runtime compartilhado.
- Recursos compartilhados sincronizados com hestia 0.13.0: aporte e resgate como transferências
  no resumo e na análise de gastos (investido e resgatado no mês em linhas próprias, saldo em
  caixa que soma o resgate e desconta o aporte, taxa de poupança com o aporte como poupança e o
  resgate fora das receitas, comparação com o mês anterior pela poupança) e identificador próprio
  por nota de mercado (`--nota` no `nota.py`), com a compatibilidade dos arquivos sem a coluna e
  `--sem-nota` para as linhas antigas de arquivo migrado.
- As skills nativas `orcamento`, `analisar-gastos`, `investimentos` e `mercado` narram o resgate
  em `resgatado_no_mes`, comparam meses pela poupança (`poupanca_delta`) sem ler a queda do
  caixa por aporte como piora, e selecionam a compra antiga de arquivo migrado com `--sem-nota`.
- Decisão 19A do dono (2026-11-03): o `RUNTIME.md` ganha a seção "Perguntas ao usuário". Não se pergunta o que dá para verificar por leitura ou comando, o trabalho que não depende da resposta vem antes, a pergunta necessária é curta e completa, fecha a mensagem e encerra o turno, e nada continua executando depois dela; regra de pergunta da skill ou do contrato de domínio se soma. Teste que trava a instrução escrita (não o comportamento): `codex/tests/runtime-pergunta.test.mjs`, que lê o RUNTIME de cada pacote do marketplace Codex.
- Revisão da decisão 19A (2026-11-03): a regra restringe o fim do turno à pergunta direta; pela ferramenta de interação da sessão a resposta volta no mesmo turno, e nada continua executando antes de ela chegar. Sem a ressalva, a seção contradizia a linha do mesmo `RUNTIME.md` que oferece perguntar pela ferramenta de interação ou por pergunta direta, e proibia seguir depois da resposta. Caso novo por pacote em `codex/tests/runtime-pergunta.test.mjs`.

## 0.1.5 — 2026-11-01

- Skills nativas rodam os scripts com `python3 -B`: sem isso o Python gravava `__pycache__` dentro do pacote instalado, contra o RUNTIME (achado HES-07).
- `analisar-mercado` passa um único CSV em `--itens`, como o `mercado.py` aceita; janela de vários meses concatena os meses num temporário (achado HES-02/CX-03).

## 0.1.4 — 2026-09-09

- Rendimento usa a janela efetiva de snapshots por ativo, informa fluxos externos e recusa ordem intradiária incerta. Ritmo de metas não replica fluxo global entre potes: cadastro com várias metas exige recorte declarado para uma meta, preservando progresso sem projeção quando ausente.

## 0.1.3

Distribuição pública inicial no marketplace v3.18.0. Metadados apontam para o repositório público; pacote autocontido e política nativa de modelos preservados.

## 0.1.2 — 2026-09-08

- Política Codex explícita: herança de modelo/effort, preferência OpenAI por papel e identidade efetiva separada; instruções históricas de modelo não governam esta distribuição.

## 0.1.1 — 2026-09-06

- Recursos compartilhados sincronizados com hestia 0.12.4. Análise de mercado exclui linhas sem quantidade/preço unitário das comparações e informa os campos ausentes, preservando o gasto. Quantidades e desvios usam a unidade-base do catálogo, explicitada no resultado. Quantidades pequenas preservam precisão suficiente para não aparecerem como zero.

## 0.1.0 — 2026-09-06

Primeira adaptação Codex. Verificação técnica nesta etapa; avaliação comportamental e publicação seguem o plano do repositório.
