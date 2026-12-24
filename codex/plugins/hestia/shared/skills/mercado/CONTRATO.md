---
name: mercado
description: "Record supermarket receipts and the product catalog. Use when o usuário mandar nota ou cupom de mercado (foto, PDF, print ou ditado), quiser lançar a compra no orçamento por categoria, ou listar, renomear e fundir produtos. Para anotar só o valor total da compra, use orcamento; para preços e quantidades, analisar-mercado."
argument-hint: "[nota em foto, PDF ou ditado, ou mudança no catálogo]"
---

# Mercado — Registro de Notas e Catálogo

Notas de supermercado viram dados: itens com quantidade e preço em CSVs mensais, e um catálogo que dá nome
estável aos produtos ("ARROZ AGULH CAMIL T1 5KG" na nota é sempre "Arroz Camil 5kg" nos dados). Esta skill é só
instrução: quem lê e grava no Drive é o conector.

Aqui só se registra. Pedido de análise (preços, quantidades, visão do mês) é da `analisar-mercado`: siga com ela,
com o período ou produto pedido, em vez de pedir uma nota. Sem pedido nenhum, pergunte se é para registrar uma
nota, mexer no catálogo ou ver a análise.

## Depois de uma compactação

Resumo automático na conversa? **Releia esta skill** (invoque `mercado` de novo ou leia este arquivo) e o arquivo
da fase em **Leitura por fase**, antes de agir. O Claude Code só devolve o começo de cada skill; as references não
voltam.

## Regras invioláveis (leia primeiro)

1. **Conta de dinheiro é do script.** Não some itens nem grupos de cabeça: o `extracao.py` confere a nota e o
   `nota.py` agrupa por categoria. O que sai dele é gravado no livro, e um erro ali contamina toda análise futura.
2. **Extração nunca inventa.** Campo ilegível na foto ou no PDF: pergunte; não estime.
3. **Confirme antes de QUALQUER escrita**, mostrando exatamente o que será gravado.
4. **Dados ficam no Google Drive**, na subpasta `mercado/` da pasta resolvida pela regra única de
   `${CLAUDE_PLUGIN_ROOT}/skills/orcamento/references/defaults.md` (caminho, nunca ID; os paths dos exemplos são
   ilustrativos do default, não hardcode). Conector indisponível: pare e peça para conectar; nunca invente dados.
5. **Exiba em BRL e grave o valor cru**: `R$ 18,90` na tela, `18,90` no CSV.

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

Confira itens, catálogo e livro separadamente, inclusive quando uma confirmação cobre dois arquivos.

## Arquivos

- Itens do mês, `AAAA-MM-itens.csv`, pelo mês da data da nota:
  `data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota`. `produto` é o nome do catálogo.
  `nota` é `AAAA-MM-DD-N`: `N` conta as notas daquele dia, e todas as linhas da mesma nota levam o mesmo.
- Catálogo, `produtos.csv`: `produto;tipo;marca;categoria;unidade_base;apelidos;conteudo`. `categoria` é a do
  orçamento, e `conteudo` é quanto vem em 1 unidade vendida (`5 kg`).

Arquivo sem a coluna `nota` ou `conteudo`: leia `references/itens-e-catalogo.md` antes de gravar.

## Fluxo 1 — Registrar nota

Leia antes `references/registrar-nota.md`, que traz o JSON da extração e as dúvidas.

1. **Extração conferida, antes do catálogo.** Transcreva o trecho de cada linha, monte o JSON e rode o
   `extracao.py`. Ele lê a transcrição, não a imagem: não vê preço trocado na sua leitura. Sem acesso ao anexo,
   diga isso e peça a transcrição.
2. Pergunte as `duvidas` de uma vez, com os itens prontos à mostra. Quantidade incerta com total claro não pede
   pergunta: o item segue sem quantidade.
3. **Case cada item com o catálogo**: nome do produto, depois `apelidos`, depois semelhança. Ambíguo: pare. Novo:
   proponha a entrada. Rode de novo com `--nota <AAAA-MM-DD-N>`; os itens vão ao CSV por `linhas_csv`.
4. **Nota repetida?** Monte as cópias com o `gravacao.py`. Se `conferir` apontar o mesmo mercado, dia e total,
   pergunte antes de seguir.
5. Mostre a **tabela final completa**, com o nome cru ao lado do canônico, e peça que o usuário **compare nome e
   valor de cada linha com o cupom**. Itens e catálogo vão com **uma única confirmação**.

**Corrigir ou apagar** item, nota ou produto já gravado: `trocar` ou `remover`, com o antes e o depois e o ok. Se
a compra já foi lançada, corrija também o livro (Fluxo 6 da `orcamento`).

## Fluxo 2 — Lançar no livro do orçamento (agrupado por categoria)

Leia antes `references/lancar-no-orcamento.md`.

```bash
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/nota.py" \
  --itens <AAAA-MM-itens.csv> --catalogo <produtos.csv> --livros <AAAA-MM.csv> \
  --nota <AAAA-MM-DD-N> [--total-da-nota <total impresso na nota>] [--metodo <forma de pagamento>]
```

1. Narre divergência, `nao_coberto` (o lançamento cobre menos do que a nota) e o motivo de lançamento nulo.
2. **Não duplicar**: `possiveis_ja_lancadas` traz esta nota ou o mesmo total já ditado. Pergunte **antes** de
   oferecer; se for a mesma compra, a gravação tira a linha ditada e põe as da nota.
3. Ofereça uma linha de despesa por categoria, com uma confirmação para o lote:
   > Lançar no orçamento? `12/07: Alimentação R$ 312,40 · Limpeza R$ 48,90 · Higiene R$ 27,30`. Confirma?

## Fluxo 3 — Gerenciar catálogo

Listar, renomear, ajustar, remover ou fundir passam pelo `gravacao.py` (`--contrato produtos`), com o antes e o
depois e o ok. O nome antigo fica em `apelidos`. Leia antes `references/itens-e-catalogo.md`.

## NUNCA fazer

- Nunca redigitar valor: os itens saem do `extracao.py` e o lançamento, do `nota.py`.
- Nunca apresentar a compra como verificada só porque o script não apontou dúvida.
- Nunca inventar identificador para linha antiga, nem migrar arquivo sem confirmação.
- Nunca juntar duas compras do mesmo mercado e dia numa nota só.
- Nunca reescrever itens de meses anteriores ao renomear ou fundir sem oferta separada e aceita.
- Nunca levar ao Drive anexo, transcrição, JSON ou dado do comprador, como CPF e cartão.
- Nunca dar conselho financeiro: a skill registra e organiza.

## Leitura por fase

Não aja numa fase só com este resumo: leia antes o arquivo dela.

| Quando | Leia |
|---|---|
| Registrar nota: extração, dúvidas, catálogo, tabela final | `references/registrar-nota.md` |
| Lançar a compra no livro do orçamento | `references/lancar-no-orcamento.md` |
| Formato dos arquivos, coluna que falta, mexer no catálogo | `references/itens-e-catalogo.md` |
| Primeira gravação da sessão, ou gravação que saiu do esperado | `../orcamento/references/gravacao-segura.md` |
