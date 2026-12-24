---
name: mercado
description: Use quando o usuário quiser registrar nota de supermercado, catalogar produtos, lançar a compra agrupada no orçamento ou gerenciar o catálogo.
---

# Mercado

Na primeira utilização, leia `../../RUNTIME.md` e `../../shared/skills/orcamento/references/defaults.md`.
Antes de executar este fluxo, leia `../../shared/skills/mercado/CONTRATO.md`, que traz as regras e as
proibições, e, antes de cada fase, a reference que ele indica em **Leitura por fase**
(`../../shared/skills/mercado/references/`). Após uma compactação, releia esta skill, o contrato e a reference
da fase atual antes de agir. Este entrypoint e o runtime prevalecem para paths, ferramentas e autorização.

## Fluxo nativo

1. Resolva `mercado/` e leia o catálogo. Antes de casar produtos, siga "Extração conferida" de
   `registrar-nota.md`: transcreva o trecho de cada linha com a origem, marque campo ausente, ilegível ou
   divergente e passe o JSON por stdin para
   `python3 -B ../../shared/scripts/extracao.py --extracao -`. Nada disso é gravado.
   Pergunte as `duvidas` de uma vez e mostre junto os itens prontos; nunca preencha campo incerto
   pela conta. Quantidade incerta com total claro não pede pergunta. Desconto geral distribuído: o
   valor pago de cada item e o `total_da_nota` entram como `confirmado`. Sem visão ou sem acesso ao
   anexo, diga isso e peça a transcrição indispensável.
   Resolva pelo nome canônico, depois por apelido exato sem distinguir caixa. Preserve nomes anteriores em apelidos e pare diante de ambiguidade.
2. Acrescente `produto` às linhas do JSON e rode de novo com `--nota <AAAA-MM-DD-N>` (ou
   `--sem-nota` no formato antigo); use `linhas_csv` sem redigitar valores. Gere o preview completo
   de itens, com nome cru e origem, e mudanças no catálogo. Peça a comparação de nome e valor com
   o cupom: o script confere a transcrição, não a imagem, e não vê troca feita na própria leitura.
   Produto comprado por `un` com base `kg` ou `l` precisa de `conteudo` no catálogo (regra em
   `itens-e-catalogo.md`): proponha pelo nome do produto e pergunte se o nome não disser.
   Inclua o identificador da nota na
   coluna `nota` (`AAAA-MM-DD-N`, regra do contrato). Arquivo do mês sem a coluna segue a
   compatibilidade de `itens-e-catalogo.md`: migrar só com confirmação, sem inventar identificador para linha
   antiga. Monte as duas cópias com `python3 -B ../../shared/scripts/gravacao.py montar` e, se
   `conferir` apontar nota repetida (mesmo mercado, dia e total), pergunte antes de seguir.
3. Materialize temporários e execute
   `python3 -B ../../shared/scripts/nota.py --itens <arquivo> --catalogo <arquivo> --nota <AAAA-MM-DD-N> --livros <AAAA-MM.csv>`
   (arquivo sem a coluna: `--data <data> --mercado <nome>`; linhas antigas de arquivo migrado,
   com `nota` vazia: `--sem-nota --data <data> --mercado <nome>`, porque sem o `--sem-nota` a
   seleção pega também a compra identificada do mesmo dia e mercado). Narre divergências, total
   não coberto e seleção ambígua; não some grupos de cabeça. Lançamento nulo em linhas sem `nota`
   exige perguntar se a seleção é uma nota só antes de `--nota-unica-confirmada`.
   `possiveis_ja_lancadas` traz a mesma nota, ou o mesmo total em dia próximo, já no livro: pergunte se é
   esta compra antes de oferecer o lançamento. Se for, a mesma gravação tira a linha ditada e põe as da
   nota.
4. Grave itens e catálogo depois do ok sobre a tabela final, e o livro depois do ok sobre o lote
   agrupado por categoria (seção abaixo). As saídas do `extracao.py` e do `nota.py` entram como vieram
   no `gravacao.py`. Para corrigir item ou nota, use `trocar` ou `remover` e, se a compra já foi
   lançada, corrija também o livro.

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

Confira itens, catálogo e livro separadamente, inclusive quando uma confirmação cobre dois arquivos.

## Confirmação antes de gravar

O pedido de lançar, registrar ou atualizar não autoriza a escrita. Antes de cada gravação no
Drive, mostre a linha ou o lote final exato (arquivo de destino, linhas em CSV cru e, na edição,
o antes/depois) e espere o ok do usuário, como no contrato. A única exceção é o usuário dizer
explicitamente, nesta sessão, que pode gravar sem mostrar. Esta regra prevalece sobre o
reaproveitamento de autorização do runtime.

Sem escrita, devolva os CSVs/lotes propostos. Não invente operações de Drive nem grave no cache.
