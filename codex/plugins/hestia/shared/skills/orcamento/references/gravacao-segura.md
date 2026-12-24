# Gravação segura no Drive

Vale para toda escrita de `orcamento`, `mercado` e `investimentos`. O conector do Drive cria arquivo e
manda arquivo para a lixeira; ele não muda o conteúdo de um arquivo nem acrescenta linha. Por isso cada
gravação cria a versão nova do arquivo inteiro e só depois descarta a antiga.

Não há transação nem trava. As releituras mostram que algo mudou; elas não impedem outra pessoa ou
outra sessão de gravar ao mesmo tempo.

## Passo a passo

1. **Ache o arquivo** pelo nome exato, na pasta resolvida, fora da lixeira, e leia todas as páginas da
   busca: o segundo arquivo de mesmo nome pode estar na seguinte. Nenhum: ele será criado (`--novo` no passo
   3). Mais de um: pare e siga "Dois arquivos com o mesmo nome". Se o conector informar que não pode mandar
   este arquivo para a lixeira, leia "Lixeira recusada" antes de pedir o ok.
2. **Baixe o conteúdo do arquivo**, e não uma prévia em texto, para um temporário fora do workspace e do
   Drive. Confira o tamanho com o que o conector informa.
3. **Monte a cópia com o script.** Ele mantém como estão as linhas que não mudam, põe cada valor na
   coluna e na forma certas e confere o resultado:

   ```bash
   python3 "${CLAUDE_PLUGIN_ROOT}/scripts/gravacao.py" montar --contrato livro \
     --atual <baixado.csv> --mudancas <mudancas.json> --saida <novo.csv>
   ```

   Se ele parar com erro, nada foi criado. Resolva o que ele apontou; não monte o CSV à mão.
4. **Mostre e espere o ok**: o arquivo de destino, as `acrescentadas`, o antes e o depois das
   `trocadas`, as `removidas`, o `migrado` e os `avisos`. Resolva `conferir` (abaixo) antes do ok.
5. **Releia imediatamente antes de gravar.** Procure de novo pelo nome, em todas as páginas: só pode haver o
   arquivo que você baixou. Baixe outra vez e compare:

   ```bash
   python3 "${CLAUDE_PLUGIN_ROOT}/scripts/gravacao.py" comparar --esperado <baixado.csv> --relido <agora.csv>
   ```

   `iguais: false`, ou outro arquivo com esse nome: alguém gravou. Interrompa, refaça a cópia a partir
   do que está lá e mostre o novo lote para confirmação.
6. **Crie o arquivo novo** na mesma pasta e com o mesmo nome, como CSV (`text/csv`), pedindo que não seja
   convertido em planilha do Google. Envie o arquivo de `--saida` como ele está: não redigite o conteúdo
   se o conector aceitar um arquivo. Sem resposta clara, siga "Timeout ou resposta incerta".
7. **Releia depois de gravar.** Baixe o arquivo criado e compare com o de `--saida`. `iguais: false`:
   siga "O arquivo criado saiu diferente".
8. **Procure outra vez pelo nome.** Leia todas as páginas: tem de haver dois: o antigo e o que você criou.
   Se o novo ainda não aparece, espere um pouco e procure de novo: a busca pode atrasar. Um terceiro, ou o
   antigo já fora dali: siga "Duas sessões ao mesmo tempo".
9. **Só então mande o antigo para a lixeira** e confirme que sobrou só o novo.
10. Diga o que foi gravado, com os valores em BRL, e apague os temporários.

**Primeira gravação de um arquivo:** `--novo` no lugar de `--atual`, avisando que ele será criado. No
passo 8 só pode haver o novo.

**Dois arquivos num pedido só** (itens e catálogo, carteira e snapshots): monte as duas cópias e peça um
ok só. Depois faça os passos 5 a 9 de um arquivo, e só então os do outro. Se parar no meio, diga o que
ficou gravado e o que continua pendente.

Se o conector desta sessão gravar por cima do mesmo arquivo, os passos 1 a 7 continuam valendo e não há
antigo para descartar.

## O pedido de mudanças

```json
{
  "acrescentar": [
    {"data": "2026-06-28", "tipo": "despesa", "categoria": "Vestuário",
     "descricao": "Tênis", "valor": "299,90", "metodo": "crédito"}
  ],
  "trocar": [{"de": {"descricao": "Conta de luz"}, "para": {"valor": "213,40"}}],
  "remover": [{"de": {"data": "2026-06-20", "descricao": "Feira"}}],
  "estornar": [{"de": {"descricao": "Compra no mercado"}, "valor": "52,90"}]
}
```

- Use só as chaves de que precisa. Os campos têm o nome das colunas. O valor pode vir como `352,90`,
  `352.90` ou `R$ 352,90`.
- `de` traz campos que bastem para achar uma linha só. Se mais de uma servir, o script lista e para:
  acrescente campos, ou `"todas": true` quando a mudança vale para todas.
- `estornar` é do livro: tira o valor devolvido da compra e apaga a linha quando não sobra nada.
- `--mudancas` também aceita, como veio, a saída do `extracao.py` (itens), do `nota.py` (livro), do
  `posicoes.py` (carteira e snapshots) e do `abertura.py` (livro e recorrências), e mais de um arquivo na
  mesma chamada. Os arquivos são comparados entre si. Duas compras iguais de verdade vão no mesmo JSON.
- `--contrato` é o arquivo: `livro`, `recorrencias`, `itens`, `produtos`, `carteira`, `movimentos`,
  `snapshots` ou `metas`.
- Item esquecido numa nota já gravada: `"completar_nota": true` no pedido.
- Arquivo de formato anterior (livro sem `tipo`, itens sem `nota`, catálogo sem `conteudo`, snapshots sem
  `inclui_movimentos_do_dia`) é gravado no formato em que está. Para acrescentar a coluna, mostre o antes e o
  depois do cabeçalho e, com o ok, rode com `--migrar`.

## `conferir`: o que perguntar antes do ok

O script aponta e não decide. O que o usuário já respondeu não se pergunta de novo.

- `mesmo valor em dia proximo` e `mesma descricao no mes`: se pode ser o mesmo gasto, pergunte antes do
  ok. É o mesmo: corrija a linha que já existe com `trocar`, em vez de acrescentar outra; se as duas vieram
  neste pedido, tire uma e monte de novo. Gasto que se repete de verdade, como duas passagens no mesmo dia:
  diga que notou e siga.
- `fatura do cartao` e `estorno`: valem as regras do Fluxo 1 da skill `orcamento`.
- `mesmo mercado, dia e total` e `movimento igual ja registrado`: parece a mesma nota ou o mesmo
  movimento. Só grave com um sim explícito.
- `aporte` e `resgate`, no livro: falta saber de qual ativo e se o movimento já está em `movimentos.csv`. Se não
  está, ofereça registrar pela skill `investimentos`.
- `ja ha print deste ativo neste dia`: vale o Fluxo 1 da skill `investimentos`.

## Quando algo sai do esperado

Nunca mande para a lixeira um arquivo que esta operação não criou, a não ser o antigo, no passo 9, ou o
que o usuário mandar descartar.

### Dois arquivos com o mesmo nome

O Drive permite, e costuma ser gravação interrompida antes do passo 9. Não leia nem grave em nenhum dos
dois até saber qual vale: escolher um ao acaso dá total errado sem erro nenhum. Baixe os dois, compare com
o script e mostre, de cada um, a data de modificação, o número de linhas e o que só existe nele.

- `iguais: true`: os dois servem. Proponha ficar com o mais novo.
- Um tem tudo o que o outro tem e mais alguma coisa: proponha ficar com o completo.
- Cada um tem linha que falta no outro: escolha com o usuário a base, e as linhas que faltam entram como
  uma gravação normal. Nunca junte os dois por conta própria.

O descartado vai para a lixeira com o ok do usuário.

### O arquivo criado saiu diferente

O antigo fica onde está. Mande para a lixeira só o que esta operação criou, diga o que saiu diferente e
proponha criar de novo, com nova confirmação. Se o conector só criar planilha do Google, pare: os scripts
leem CSV com `;`, e a conversão muda a forma dos valores. O mesmo vale para um arquivo antigo que já virou
planilha: não o converta de volta por conta própria; peça ao usuário o CSV original.

### Lixeira recusada

O conector costuma só mexer em arquivo que ele mesmo criou: um CSV feito à mão ou por outro aplicativo
pode ser recusado. Se der para saber antes, avise ao pedir o ok que o usuário vai precisar apagar o
antigo no Drive. Recusou: não insista, e não tente renomear, mover nem copiar. Os dois ficam na pasta;
diga qual é o novo, pela data e hora, e peça que o usuário apague o antigo. Até lá, para ler ou gravar,
vale "Dois arquivos com o mesmo nome".

### Duas sessões ao mesmo tempo

Um terceiro arquivo, ou o antigo descartado por outra pessoa, quer dizer que alguém gravou entre a sua
leitura e a sua criação. Mande para a lixeira só o arquivo que você criou. Baixe o que a outra sessão
gravou, refaça a cópia a partir dele e mostre o novo lote para confirmação.

### Timeout ou resposta incerta

Nunca repita a criação. Procure pelo nome e baixe o que houver:

- o arquivo novo existe e é igual ao de `--saida`: siga do passo 8;
- só o antigo existe, igual ao baixado, ou nenhum, se era a primeira gravação: espere um minuto e procure
  de novo, porque a criação pode terminar depois do erro. Continua assim: a gravação não aconteceu. Proponha
  criar de novo, com nova confirmação;
- a leitura falhou, ou há outra coisa ali: pare e peça conferência. Diga o que foi confirmado e o que
  continua pendente.
