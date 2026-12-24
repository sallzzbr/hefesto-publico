# Abertura segura do mês

A abertura mexe em dois arquivos, o livro e o cadastro, e o conector não grava os dois de uma vez. O
`abertura.py` monta o plano e diz em que ponto uma abertura interrompida parou. Um registro pequeno, no
Drive, guarda o que o usuário confirmou. Isso não é transação: outra pessoa ainda pode editar entre a
última leitura e a gravação.

## O registro (journal)

Cada abertura tem o seu arquivo, na pasta do orçamento, com o plano como o script devolveu:
`abertura-AAAA-MM-em-andamento.json`, que passa a se chamar `abertura-AAAA-MM.json` quando termina. A
segunda abertura do mesmo mês é `abertura-AAAA-MM-2`. O nome já diz o estado: não baixe registro concluído
de outro mês.

## Preparar, sem escrever

1. Liste os arquivos `abertura-*` da pasta, em todas as páginas da busca. Um `-em-andamento`, de qualquer
   mês, vem primeiro: retome-o por "Gravar, e retomar o que parou".
2. Baixe `recorrencias.csv` e o livro do mês. Sem cadastro, ofereça criá-lo pelo Fluxo 3.
3. Rode o plano. Mês que ainda não tem livro: `--novo` no lugar de `--livro`.

   ```bash
   python3 "${CLAUDE_PLUGIN_ROOT}/scripts/abertura.py" planejar --mes <AAAA-MM> \
     --livro <AAAA-MM.csv> --recorrencias <recorrencias.csv> > <plano.json>
   ```

   Há registro concluído deste mês: avise que o mês já foi aberto e acrescente `--registros <registro.json>`.
   O que ele lançou fica de fora.
4. **Resolva o que o plano pergunta.** `possiveis_ja_lancadas` traz a conta e o lançamento que pode ser ela,
   como o aluguel pago e lançado no dia 4. Mostre os dois, pergunte se é a mesma e rode de novo com as
   respostas:
   - é a mesma: `--pular "Aluguel"`;
   - é a mesma, e é parcela: pergunte também se ela já saiu do cadastro. Se não saiu, `--so-parcela "Sofá 6x"`.
     A linha no livro, sozinha, nunca autoriza baixar a parcela;
   - é outra: `--lancar "Aluguel"`.

   Uma resposta pode abrir outra pergunta: a linha que não é da `Internet` pode ser da `Internet da loja`.
   Repita, com todas as respostas no mesmo comando, até o plano não perguntar mais nada.

   Conta variável que já chegou entra pelo valor real, sem mudar o cadastro: `--valor "Conta de luz=213,40"`.
   Conta que o usuário quer deixar fora também vai em `--pular`. `conferir` e `parcelas_zeradas` não travam o
   plano, mas pedem pergunta. Aporte recorrente: pergunte de qual ativo é e ofereça registrar também o
   movimento, pela skill `investimentos`, quando a abertura terminar.
5. Mostre tudo e peça **uma confirmação para o efeito completo**: as linhas que entram no livro, as parcelas
   antes e depois, a que sai do cadastro, o que ficou de fora (`ja_lancadas`, `puladas`), os totais da abertura,
   o saldo projetado do mês e o registro. Sem o ok, nada é gravado, nem o registro.

A descrição da linha no livro é o `nome` da recorrência, e não a coluna `descricao` do cadastro. É por ela
que o status e a análise reconhecem a conta paga; essa estimativa não substitui o registro da abertura.

## Gravar, e retomar o que parou

O caminho é o mesmo nos dois casos. Cada arquivo segue o passo a passo de
`${CLAUDE_PLUGIN_ROOT}/skills/orcamento/references/gravacao-segura.md`.

1. **Registro primeiro.** Crie o `-em-andamento.json` com o plano confirmado, baixe e compare. Sem ele no
   Drive, nada vai para o livro.
2. Baixe outra vez o livro e o cadastro e rode:

   ```bash
   python3 "${CLAUDE_PLUGIN_ROOT}/scripts/abertura.py" conferir --registro <registro.json> \
     --livro <AAAA-MM.csv> --recorrencias <recorrencias.csv>
   ```

3. Faça o que `o_que_fazer` disser: um arquivo por vez, com o lote inteiro, por `gravacao.py montar` com
   `--mudancas <registro.json>`. O que voltar em `conferir` já foi respondido no plano.
4. Repita os passos 2 e 3 até dar `completa`. Então renomeie o registro, sem o `-em-andamento`, e diga o total
   lançado e o saldo projetado. Se o conector não renomear, crie o arquivo com o nome final e mande o outro
   para a lixeira.

Em timeout, queda ou resposta incerta, nunca repita a gravação: volte ao passo 2. O ok dado ao plano vale para
terminar o que falta dele. Linha ou parcela diferente da confirmada pede novo antes e depois e outro ok.

`conflito` é o que não está nem como antes nem como depois do plano: linha repetida, parcela com outro saldo ou
já baixada sem a linha no livro. Pare, mostre `itens` e deixe o usuário decidir. O conserto é uma gravação
normal, com ok próprio. Se ele desistir da abertura e nada tiver sido gravado, o registro vai para a lixeira.

## Registro do formato anterior

Até a 2.1.0 do plugin (1.3.0 no Codex), todas as aberturas iam para `aberturas-do-mes.jsonl`, com os dois
arquivos inteiros a cada estado. Não escreva nele. Se ele estiver na pasta, confira uma vez, sem trazer o
arquivo inteiro para a conversa, se alguma `operacao_id` termina sem `concluida` nem `cancelada`. Havendo,
compare o `livro_depois` e o `recorrencias_depois` dela com o que está no Drive e resolva com o usuário antes de
abrir o mês. Depois renomeie para `aberturas-do-mes-antigo.jsonl` e não o abra mais.
