---
name: investimentos
description: "Record investment movements, positions and goals. Use when o usuário registrar aporte, resgate ou provento, mandar print da corretora, cadastrar ou encerrar ativo, ou criar e mudar meta ('juntar 30 mil até 2027'). Para rendimento, evolução ou simulação, use analisar-investimentos."
argument-hint: "[movimento, print da corretora, ativo ou meta]"
---

# Investimentos — Carteira, Movimentos e Metas

A vida de investidor em CSVs no Google Drive: a carteira (estado atual), os movimentos (aportes, resgates,
proventos), a série histórica de saldos (snapshots) e as metas declaradas pelo usuário. Esta skill é só instrução:
quem lê e grava no Drive é o conector.

Aqui só se registra. Pedido de análise (carteira, proventos, rendimento, evolução, ritmo das metas) ou de
simulação é da `analisar-investimentos`: siga com ela, em vez de pedir um lançamento. Sem pedido nenhum,
pergunte se é para registrar (movimento, posição, ativo ou meta) ou ver a análise.

## Guardrail de investimentos (leia primeiro)

Nas skills de investimento do hestia, a IA **educa** (CDI, IR, liquidez, marcação a mercado),
**registra**, **calcula** e **simula**. Opinião só existe **sob pedido explícito** do usuário
("o que você faria?") e **somente sobre alocação entre classes** (% renda fixa × variável), sempre
acompanhada do disclaimer: **não é assessoria; a decisão é sua**. É PROIBIDO, mesmo se pedido:

- recomendar ativo, papel, fundo ou corretora específicos;
- dizer "compre" ou "venda";
- prever mercado, taxa ou preço futuro como fato.

## Regras invioláveis

1. **Dados no Google Drive**, na pasta resolvida (ver "Onde ficam os dados"; caminho, nunca ID).
   Conector indisponível → PARE e peça para conectar; nunca invente dados.
2. **Confirme antes de QUALQUER escrita**, mostrando exatamente o que será gravado.
3. **Exibir em BRL, gravar no formato cru** (`R$ 8.500,00` na tela; `8500,00` no CSV).
4. **Extração de print nunca inventa.** Campo ilegível → pergunte.

## Escrita segura no Drive

O conector não edita arquivo nem acrescenta linha: ele cria arquivo e manda arquivo para a lixeira. Toda
gravação cria a versão nova do arquivo inteiro. Antes da primeira da sessão, leia
`${CLAUDE_PLUGIN_ROOT}/skills/orcamento/references/gravacao-segura.md`. Sempre nesta ordem:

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

## Onde ficam os dados

Subpasta `investimentos/` da pasta-base do hestia, resolvida pela regra única de
`../orcamento/references/defaults.md` (workspace → defaults do usuário → default `Financas/hestia/`); os paths
dos exemplos são ilustrativos do default, não hardcode. CSVs com separador `;` e vírgula decimal.

### Carteira (estado atual) — `carteira.csv`

```
ativo;classe;instituicao;indexador;vencimento;quantidade;saldo;atualizado_em
```

- `ativo`: nome legível único ("CDB Banco X 102% CDI", "IVVB11", "Fundo Y Prev").
- `classe`: `renda-fixa` | `bolsa` | `fundo`.
- `indexador`: renda fixa ("102% CDI", "IPCA+6,1", "pré 11,5"); vazio nas demais.
- `vencimento`: AAAA-MM-DD quando houver prazo; vazio nas demais.
- `quantidade`: cotas/ações (bolsa); vazio nas demais.
- `saldo`: valor atual da posição (cru). `atualizado_em`: data da última atualização.

Uma linha por ativo; atualizar é trocar a linha dele (confirmado).

### Movimentos — `movimentos.csv`

```
data;ativo;operacao;valor;quantidade;observacao
```

`operacao`: `aporte` | `resgate` | `provento` (dividendos, JCP, cupons, rendimento de FII).
`valor` é **sempre positivo**, e o sentido vem de `operacao`: extrato que mostra resgate como
`-2.000,00` vira `2000,00` com `resgate`. O mesmo vale para saldo e metas: os scripts param com erro
se acharem valor negativo. `quantidade` preenchida em compra/venda de bolsa. Cada linha é um fato: fato
novo entra em linha nova, e linha errada se corrige com o antes e o depois na tela.

### Snapshots — `snapshots.csv`

```
data;ativo;saldo;inclui_movimentos_do_dia
```

Toda atualização de posição grava um snapshot junto: é a série que separa aporte de rendimento na análise. Um
por ativo e dia.

O print não traz horário. `inclui_movimentos_do_dia` diz se o saldo já trazia o aporte ou o resgate
daquele dia: `sim` ou `nao`. Vazio quer dizer que ninguém respondeu, e a análise não calcula o rendimento
a partir daquele dia. Sem aporte nem resgate no dia, fica vazio mesmo. Arquivo antigo, sem a coluna, continua
valendo; a primeira resposta gravada nele pede `--migrar`, com o ok.

### Metas — `metas.csv`

```
meta;valor_alvo;data_alvo;aporte_mensal_planejado;criada_em;observacao
```

Meta é do usuário, sobre patrimônio/valor nomeado ("Reserva de emergência", "Entrada do apê") —
**nunca vinculada a ativo específico** (guardrail). Ex.:
`Reserva de emergência;30000,00;2027-06-30;800,00;2026-07-23;6 meses de despesas`.

## Fluxo 1 — Registrar movimento (aporte, resgate, provento)

1. Entenda por ditado ("aportei 2.000 no CDB do Banco X", "caiu 87,50 de dividendo do IVVB11")
   ou por print da corretora. Campos: data (padrão hoje), ativo (case com a carteira, sem ligar para
   caixa e acento, e grave o nome de lá; desconhecido → proponha cadastrar antes), operação, valor,
   quantidade (bolsa).
2. Monte com o `gravacao.py` (`--contrato movimentos --snapshots <snapshots.csv>`) e resolva o que vier em
   `conferir`. Movimento igual: pergunte se é outro. Print do ativo no mesmo dia: pergunte se o saldo dele
   já trazia este movimento e grave a resposta junto, em `inclui_movimentos_do_dia`, com `trocar` na linha do
   snapshot. Se dois movimentos do dia têm respostas diferentes, deixe vazio e avise que o rendimento a partir
   daquele dia fica sem cálculo. Mostre as linhas finais e **confirme** antes de gravar em `movimentos.csv` (se
   não existir, avise que será criado).
3. **Aporte → oferta de lançamento no orçamento** (opcional): ofereça lançar no livro do mês (contrato da skill
   `orcamento`) como despesa na categoria `Investimentos`, descrição "Aporte — <ativo>". Explique que é
   transferência para o próprio patrimônio, não gasto: o resumo do mês o mostra em linha própria (**Investido no
   mês**) e o conta como poupança. Cheque duplicação pela descrição no mês. O usuário pode recusar sem afetar o
   registro do movimento.
4. **Resgate**: ofereça o espelho, receita na categoria `Investimentos`, com a mesma lógica. É a transferência de
   volta, não renda: sai em **Resgatado no mês**, fora das receitas e da taxa de poupança. Provento não usa esse
   espelho: se o usuário quiser lançá-lo no livro, é receita em outra categoria, nunca em `Investimentos`.
   Receita antiga nessa categoria com cara de provento (dividendo, JCP, cupom): a descrição é indício, não prova.
   Pergunte ao dono, mostre a correção exata e espere o ok.
5. **Corrigir ou apagar** um movimento já gravado: `trocar` ou `remover`, com o antes e o depois na tela
   e o ok. Se ele tem espelho no livro, corrija os dois (Fluxo 6 da `orcamento`).

## Fluxo 2 — Atualizar posições (print da corretora)

1. Receba print/PDF do app da corretora (ou ditado dos saldos). Extraia ativo → saldo atual
   (e quantidade, para bolsa). Ilegível → pergunte.

   **Case cada nome com o da carteira antes de rodar o script.** O app escreve "CDB BANCO X 102% DO CDI", e a
   carteira tem "CDB Banco X 102% CDI": é o mesmo ativo, então o CSV leva o nome da carteira, e o par (print →
   carteira) aparece na confirmação. Na dúvida, pergunte. Com dois nomes, o mesmo dinheiro conta duas vezes.
2. **As variações saem de SCRIPT.** Sem `carteira.csv` não há o que comparar: cadastre os ativos do print pelo
   Fluxo 3, cada um com o primeiro snapshot. Com ela, materialize o que você leu num CSV
   `ativo;saldo[;quantidade]` e rode. Só `--snapshots` e `--movimentos` podem faltar, se o arquivo não existe:

   ```bash
   python3 "${CLAUDE_PLUGIN_ROOT}/scripts/posicoes.py" \
     --carteira <carteira.csv> --print <lidas.csv> --data <AAAA-MM-DD do print> \
     --snapshots <snapshots.csv> --movimentos <movimentos.csv>
   ```

   **Não calcule a variação de cabeça**: um percentual errado aqui é uma gravação ruim aprovada com número bonito.
   Leia `references/atualizar-posicoes.md` para narrar cada campo da resposta, e faça as `perguntas` antes do ok: o
   saldo já traz o aporte ou o resgate do dia? (rode de novo com `--inclui "CDB X"` ou `--nao-inclui "CDB X"`) Já há
   saldo gravado nesta data? (ofereça a troca) O ativo novo é um ausente com outro nome? Posição em
   `ausentes_do_print`: pergunte o que houve, e **NUNCA remova sozinho**.
3. Com **uma confirmação**, grave `carteira.csv` e `snapshots.csv`. A saída do `posicoes.py` entra como
   veio no `gravacao.py`, com `--contrato carteira` e depois com `--contrato snapshots`; não redigite data
   nem saldo. Ativo novo aceito leva junto o `snapshot_se_cadastrar` dele. Arquivo ausente: avise que será
   criado.

## Fluxo 3 — Gerenciar carteira (ativos)

1. Adicionar ativo (cadastro completo), editar campos (instituição, indexador, vencimento),
   encerrar ativo (resgatou tudo / venceu).
2. **Encerrar mantém o histórico**: remove a linha de `carteira.csv` (confirmado), mas
   `movimentos.csv` e `snapshots.csv` ficam intactos — a análise ainda enxerga o passado.
3. Toda escrita passa pelo `gravacao.py` (`--contrato carteira`), mostra antes/depois e confirma.

## Fluxo 4 — Gerenciar metas

1. Criar: nome, valor alvo, data alvo, observação. Ao criar, **ofereça planejar o aporte**: a
   simulação da skill `analisar-investimentos` calcula o aporte mensal necessário em 3 cenários;
   o valor que o usuário escolher entra como `aporte_mensal_planejado`.
2. Editar (alvo, prazo, aporte planejado) e concluir/abandonar meta (remover linha, confirmado —
   ofereça registrar a conclusão na `observacao` de um relatório antes, se o usuário quiser).
3. Toda escrita passa pelo `gravacao.py` (`--contrato metas`), mostra a linha final (ou antes/depois) e
   confirma.
4. Pedido de acompanhamento (progresso, ritmo, projeção de chegada) é da skill
   `analisar-investimentos`: siga com ela (`/hestia:analisar-investimentos`).

## Leitura por fase

Depois de um resumo automático da conversa, estes arquivos não voltam: leia de novo o da fase antes de agir.

| Quando | Leia |
|---|---|
| Atualizar posições: campos da resposta do `posicoes.py` | `references/atualizar-posicoes.md` |
| Primeira gravação da sessão, ou gravação que saiu do esperado | `../orcamento/references/gravacao-segura.md` |
| Provento antigo lançado como resgate | `../orcamento/references/status-e-fechamento.md` |
