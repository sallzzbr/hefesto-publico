---
name: pesquisar-antes-de-criar
description: "Build a sourced research dossier (audience, competitors, communities) for a segment before any ad idea is written. Use when the user wants research before creating — pesquisar antes de criar, dossiê do público, pesquisa de concorrentes, netnografia, o que a comunidade do nicho fala, entender o público antes da arte."
allowed-tools: Read, Grep, Glob, Write, Agent
---

# Pesquisar antes de criar

> Paths do workspace (`marketing/`, `branding/`, `contexto/`, `financeiro/`, `scripts/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.

Monta o **dossiê de um segmento** (um público, uma categoria, um nicho) antes de qualquer ideia de
anúncio, para que as ideias nasçam de evidência e não do que o modelo já sabe. Três frentes,
pesquisadas em paralelo pelo agente `pesquisador`, somente leitura: **público**, **concorrentes**
e **comunidades**. O dossiê é a entrada obrigatória de `sugerir-criativos`, `direcao-de-arte` e
do Portão 1 do `criativo-fluxo`.

## Passo 0: o segmento existe no negócio?

Antes de gastar pesquisa, confira no workspace se o segmento tem **produto à venda** (a pasta de
produtos de `marketing/criativos/base/` ou o catálogo em `contexto/`) e se já teve **anúncio**
(registry de criativos). Sem produto, pare e diga ao humano: não há o que anunciar. Com produto e
sem anúncio, siga, mas avise que a frente de público não terá número da própria conta e vai
depender de fontes externas (força menor).

## Passo 1: reaproveitar antes de pesquisar

Procure em `marketing/inteligencia/dossies/` um dossiê do mesmo segmento com `valido_ate` igual
ou posterior a hoje (validade: 60 dias a partir de `data`). Achou → use-o, diga a data e os
limites dele ao humano e pare aqui. Achou vencido → use-o como ponto de partida e pesquise de
novo só o que mudou. Não achou → passo 2.

## Passo 2: despachar as três frentes

Confirme com o humano o segmento, o objetivo do anúncio e o período dos dados (padrão: últimos
6 meses). Despache três `pesquisador` em paralelo, um por frente, cada brief com: segmento,
objetivo, período, país, os arquivos do workspace a ler (personas, concorrentes conhecidos, voz
de cliente, banco visual) e a frente. O pesquisador devolve achados com fonte, data e força
(forte, médio, fraco, palpite), a lista do que leu e os limites da coleta.

O que cada brief precisa dizer, além disso:
- **Público:** o recorte é por **anúncio ou produto** do segmento, nunca pelo nome do conjunto
  ou da campanha. Conjunto com vários segmentos mistura públicos: um conjunto chamado pelo
  segmento pode trazer compras de outros, e um conjunto genérico pode trazer as do segmento.
- **Concorrentes:** buscar anúncios **ativos e inativos** (o que rodou muito tempo e parou também
  ensina), e apontar concorrente que use o **mesmo nome de produto** que o negócio.
- **Comunidades:** priorizar a **fala direta** das pessoas (comentários e posts públicos,
  fóruns) antes de portais que noticiam o que elas postaram.

Regras do despacho:
- **Nenhuma escrita em plataforma**, nem pedido de permissão em nome do humano.
- Frente que voltar sem limites declarados, sem a lista do que leu ou com achado sem fonte volta
  para o pesquisador uma vez; na segunda, o achado entra como **palpite**.
- Arquivo do workspace que o brief pediu e não aparece na lista do que foi lido: volta uma vez
  para o pesquisador ler ou dizer por que não leu.
- Fonte sem data: se a página não tem data na origem, basta o pesquisador escrever
  **"sem data na fonte"** e a data da coleta. Não volta por isso.
- Recomendação ou leitura própria do pesquisador entra no dossiê como **palpite** (com esse
  rótulo) ou sai. Ela nunca vira achado.
- Comunidades com a maioria dos achados vindos de portais, e não da fala direta, entram com força
  no máximo **fraco** e com essa frase nos limites.
- Sem a tool de agentes, pesquise você mesmo as três frentes, em sequência, com as mesmas regras.

## Passo 3: gravar o dossiê

Grave `marketing/inteligencia/dossies/<segmento>-<AAAA-MM-DD>.md` com:

```
---
segmento: <slug>
data: <AAAA-MM-DD>
valido_ate: <data + 60 dias>
frentes: [publico, concorrentes, comunidades]
---
# Dossiê: <segmento> (<data>)
## Público          (tabela: achado | força | fonte)
## Concorrentes     (idem, com os que rodam há mais de 60 dias, os que pararam, nomes de produto iguais aos nossos e as brechas)
## Comunidades      (idem)
## Limites da coleta
## O que isso muda nas ideias   (no máximo 5 linhas, cada uma apontando o achado que a sustenta)
```

Os retornos completos de cada frente podem ir em arquivos próprios em `marketing/inteligencia/`
(`publico/`, `concorrentes/`, `netnografia/`), citados no frontmatter em `detalhe:`.

## Passo 4: apresentar

Diga ao humano, em linguagem simples: o que surpreendeu (onde a persona ou a ideia anterior não
bate com os achados), o que ficou fraco e por quê, e o que muda nas ideias. Termine apontando o
próximo passo: `sugerir-criativos` com este dossiê.

## Regras

- Afirmação sem fonte é **palpite**, sempre com esse rótulo; palpite não sustenta decisão.
- Conhecimento do treinamento do modelo não é fonte.
- Sem dado pessoal: nenhum nome, @, perfil ou comentário identificável; dado de cliente só
  agregado.
- Somente leitura em toda plataforma externa. Liberar permissão, ligar sinal de analytics ou
  entrar em grupo fechado é decisão do humano: registre como limite e sugira, não faça.
- Pesquisa dispensada só quando o humano disser "sem pesquisa"; registre isso no brief.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
