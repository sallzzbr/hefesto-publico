---
name: orcamento
description: "Record, correct and check the household budget in BRL. Use when o usuário quiser lançar despesa ou receita ('gastei 50 no mercado', 'recebi o salário'), corrigir ou estornar um lançamento ('a luz veio 213'), ver o status ou o saldo do mês ('quanto gastei este mês?'), abrir o mês, fechar o mês com o resumo final, ou cuidar de recorrências, assinaturas e parcelas. Para comparar meses ou categorias, use analisar-gastos."
---

# Orçamento Doméstico

O orçamento do mês vive em CSVs no Google Drive: o livro do mês (despesas e receitas) e o cadastro de
recorrências. Esta skill é só instrução: quem lê e grava no Drive é o conector já configurado na sessão.

## Depois de uma compactação

Resumo automático na conversa? **Releia esta skill** (invoque `orcamento` de novo ou leia este arquivo) e o
arquivo da fase em **Leitura por fase**, antes de agir. O Claude Code só devolve o começo de cada skill; as
references não voltam.

## Regras invioláveis (leia primeiro)

1. **Conta de dinheiro é do script.** Não some o CSV de cabeça e não converta valor para número na mão: rode
   o script do fluxo e narre o JSON dele. Número errado se conserta no script, nunca na narrativa.
2. **Confirme antes de QUALQUER escrita.** Nunca crie, mude ou apague uma linha sem antes mostrar exatamente
   o que será gravado e receber o "ok" do usuário.
3. **Dados ficam no Google Drive, nunca no repositório.** A pasta sai da regra única de
   `references/defaults.md`, e esta skill usa a subpasta `orcamento/` dela. Os paths dos exemplos são
   ilustrativos do default, não hardcode.
4. **Exiba em BRL e grave o valor cru**: `R$ 1.234,56` na tela, `1234,56` no CSV.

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

## Arquivos

- Livro do mês, `AAAA-MM.csv`, pelo mês da data do lançamento: `data;tipo;categoria;descricao;valor;metodo`.
  `tipo` é `despesa` ou `receita`; `valor` é sempre positivo, porque o sentido vem do `tipo`.
- Cadastro, `recorrencias.csv`, com contas fixas, assinaturas, parcelas e receitas que se repetem:
  `nome;tipo;categoria;descricao;valor;dia;metodo;parcelas_restantes`.

Cabeçalho diferente desses, ou mês que só existe na pasta antiga: leia `references/arquivos-e-formatos.md`
antes de gravar.

## Fluxo 1 — Lançar (despesa ou receita)

1. Entenda tipo, data (padrão: hoje), categoria, descrição, valor e método; pergunte só o que faltar. Na dúvida
   do tipo, use `despesa` e deixe-o visível na confirmação.
2. **Reaproveite a categoria** já usada para o mesmo tipo: se "Alimentação" está no livro, sugira-a para
   "mercado". `Investimentos` é só do aporte e do resgate.
3. **Veja se é dinheiro novo**, porque o mesmo gasto lançado duas vezes dobra no mês:
   - **Fatura do cartão** não é gasto novo quando as compras dela já foram lançadas: lance só a que faltar, e
     juros, multa e anuidade à parte.
   - **Estorno ou devolução** reduz ou apaga a compra original (Fluxo 6) e nunca entra como receita.
   - **Aporte ou resgate**: pergunte de qual ativo é e ofereça registrar também o movimento, pela skill
     `investimentos`.
4. Monte a cópia com o `gravacao.py` (`--contrato livro`). O que vier em `conferir` pode ser este mesmo
   dinheiro: pergunte. Mostre a linha final, com o `tipo`, e **confirme**:
   > Vou gravar em `2026-06.csv`: `2026-06-28;despesa;Alimentação;Compra no mercado;352,90;crédito`. Confirma?
5. Só depois do "ok", grave pelo passo a passo acima. Mês sem livro: avise que ele será criado.

## Fluxo 2 — Abrir o mês (recorrências em lote)

Siga integralmente `references/abertura-mes-segura.md`, também para retomar uma abertura que parou no meio. O
`abertura.py planejar` devolve, sem gravar nada, as linhas do mês, as parcelas antes e depois, os totais e as
contas que podem já estar no livro, como o aluguel lançado no dia 4.

- Pergunte sobre cada uma dessas contas antes do ok. A linha no livro, sozinha, nunca autoriza baixar uma
  parcela.
- Conta variável que já chegou entra pelo valor real: `--valor "Conta de luz=213,40"`.
- Um ok só para o efeito completo. O registro da abertura vai para o Drive antes do livro e do cadastro.

## Fluxo 3 — Gerenciar recorrências

Pedidos como "cadastra o aluguel de 2.800 todo dia 5", "a Netflix subiu pra 55,90" ou "acabou o financiamento do
sofá". Adicionar, editar e remover passam pelo `gravacao.py` (`--contrato recorrencias`), com a linha final ou o
antes e o depois na tela, e o ok. Cadastro que ainda não existe: avise que ele será criado.

Para listar, rode `recorrencias.py --recorrencias <recorrencias.csv>` e narre o que ele devolve
(`references/status-e-fechamento.md`).

## Fluxo 4 — Status do mês

Só leitura. Leia antes `references/status-e-fechamento.md`, que explica cada campo.

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/resumo_mes.py" \
  --livro <AAAA-MM.csv> [--recorrencias <recorrencias.csv>]
```

- Aporte e resgate são transferências, não gasto nem renda: saem em linha própria, **Investido no mês** e
  **Resgatado no mês**.
- Com cadastro, dê os dois saldos projetados, com e sem a receita que falta. Conta do cadastro lançada com
  outro valor está paga: mostre a diferença.
- `classificacao_pendente` deixa os totais provisórios: diga isso e pergunte.

## Fluxo 5 — Fechar o mês

Só leitura: é o mesmo script do Fluxo 4, narrado como encerramento. Ofereça salvar o fechamento num arquivo
separado (`2026-06-resumo.md`), com o ok.

## Fluxo 6 — Corrigir ou apagar um lançamento

Ache a linha no livro do mês dela; se mais de uma servir, mostre e pergunte qual. No `gravacao.py`, `trocar` muda
campos, `remover` apaga a linha e `estornar` tira o valor devolvido. Mostre o **antes e o depois**, espere o ok e
grave. Conta que veio com outro valor se corrige na linha que já existe. Os outros casos estão em
`references/lancar-e-corrigir.md`.

## NUNCA fazer

- Nunca renomear, unificar ou consolidar categoria sozinho: sugira e espere o ok.
- Nunca apagar, mover ou sobrescrever dados ao fechar o mês.
- Nunca excluir linha idêntica, mudar cabeçalho ou migrar arquivo sem confirmação.
- Nunca reclassificar receita antiga de `Investimentos` pela descrição: pergunte se foi resgate ou provento.
- Nunca dar conselho de investimento: a skill registra e resume.
- Nunca citar ID de pasta, link com ID ou nome de ferramenta do conector.

## Leitura por fase

Não aja numa fase só com este resumo: leia antes o arquivo dela.

| Quando | Leia |
|---|---|
| Achar ou configurar a pasta de dados | `references/defaults.md` |
| Primeira gravação da sessão, ou gravação que saiu do esperado | `references/gravacao-segura.md` |
| Categoria nova, fatura, estorno, aporte, resgate ou correção | `references/lancar-e-corrigir.md` |
| Abrir o mês ou retomar uma abertura | `references/abertura-mes-segura.md` |
| Listar recorrências, status, fechamento ou provento antigo | `references/status-e-fechamento.md` |
| Criar arquivo, cabeçalho antigo, pasta antiga ou explicar as contas | `references/arquivos-e-formatos.md` |
