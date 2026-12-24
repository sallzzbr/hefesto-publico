# Registro

Uma pasta por tipo de item: `criativos/`, `anuncios/`, `conjuntos/` e `campanhas/`. As análises gravam propostas aqui. Nada neste registro muda a plataforma.

## Criativos

Para cada peça, registre slug, segmento, hipótese, textos e origem, versão do render, caminho do relatório e decisão do aprovador. Separe proposta, aprovação e resultados medidos. Ausência de medida é `unknown`.

## Anúncios, conjuntos e campanhas

Cada item tem uma linha no `_indice.csv` da pasta e uma ficha `<slug>.md` ao lado. A análise diária confere os dois antes de gravar uma proposta e para quando não batem.

| Pasta | Colunas do índice |
|---|---|
| `anuncios/` | `slug`, `meta_ad_id`, `atualizado_em`, `status`, `tipo_destino`, `proxima_acao`, `resultado_resumo`, `classificacao` |
| `conjuntos/` | `slug`, `meta_adset_id`, `atualizado_em`, `status`, `proxima_acao` |
| `campanhas/` | `slug`, `meta_campaign_id`, `atualizado_em`, `status`, `proxima_acao` |

As três primeiras são obrigatórias. As outras podem sair ou ficar vazias, e você pode acrescentar colunas suas, com um nome que não tenha dois-pontos e não comece com `#` nem hífen. `tipo_destino` é `produto`, `colecao` ou `home`. A síntese semanal preenche `resultado_resumo` e `classificacao`, com o seu sim.

Exemplo de `anuncios/_indice.csv`:

```csv
slug,meta_ad_id,atualizado_em,status,tipo_destino,proxima_acao,resultado_resumo,classificacao
exemplo-a,1001,2026-11-30,ACTIVE,produto,,,
```

E de `anuncios/exemplo-a.md`:

```markdown
---
slug: exemplo-a
meta_ad_id: "1001"
atualizado_em: 2026-11-30
status: ACTIVE
tipo_destino: produto
proxima_acao:
resultado_resumo:
classificacao:
---
# Exemplo A

Hipótese, público, página de destino e critério de sucesso e de pausa.

## Histórico
```

- Toda coluna do índice tem o mesmo valor no cabeçalho da ficha. Coluna vazia pode faltar no cabeçalho.
- O `slug` é o nome do arquivo. Use letras, números, hífen, ponto ou sublinhado, sem começar com sublinhado nem com README. Não repita slug nem ID.
- Copie o ID da plataforma como texto. Planilha arredonda número longo.
- No cabeçalho, um `campo: valor` por linha, sem repetir campo. No CSV, as colunas são separadas por vírgula, e texto com vírgula vai entre aspas. O Excel em português costuma salvar com ponto e vírgula: confira depois de editar nele.
- As propostas entram em `## Histórico`, no máximo um por ficha. Suas anotações vão ali também, uma por linha.
