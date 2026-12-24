---
name: criativo-fluxo
description: "Run the studio creative flow end-to-end for a performance ad. Use when the user wants to produce an ad creative from a brief — rodar o fluxo criativo, produzir um criativo com validação, gerar rotas visuais de um brief, tirar um render aprovável de um conceito."
---

# Criativo Fluxo (estúdio)

Orquestra o fluxo de estúdio de um criativo de anúncio em **dois portões humanos e dois
estágios**: portão de **ideia** (texto puro, antes de qualquer imagem) → `rotas` (brief
interrogado → prancheta → 2-3 rotas visuais → 1 rough barato por rota) → portão **visual**
(humano escolhe a rota vendo roughs) → `produzir` (rota aprovada → candidatos em paralelo →
seleção → composição → pre-flight → crítica adversarial → pacote). Desde a v1.0 do hermes o
miolo roda no **harness** `harness/criativo.mjs` — invariantes em código, não em prosa, no
padrão do dev-loop do odin e do gerar-curso do mimyr.

**Por que dois portões, com propósitos distintos:** o Portão 1 aprova a **ideia** (existe uma
verdade específica a dizer, e uma ordem de leitura pra dizê-la?) — ideia fraca morre em texto,
custo zero. O Portão 2 aprova a **execução visual**: o humano escolhe a rota **vendo roughs**,
não lendo direção abstrata. Não funda os dois: rough não é aprovação de ideia, e ficha de
ideia não é aprovação visual.

**Por que dois estágios:** conceito errado morre na rota, não na 6ª iteração de execução. É o
double diamond do estúdio: diverge em rotas → humano converge → diverge em candidatos →
crítica converge.

Raiz do plugin: `${CLAUDE_PLUGIN_ROOT}`

## Depois de uma compactação

Resumo automático na conversa? **Releia esta skill** (invoque `hermes:criativo-fluxo` de novo ou leia este
arquivo) e os arquivos da fase atual em **Leitura por fase**, antes de agir. O Claude Code só devolve o
começo de cada skill; as references não voltam. Reler não aprova portão nem repete geração paga: confira
`aprovada_em` na ficha, `rota_aprovada` no artefato de rotas, o opt-in de custo e os arquivos já gerados.

## Portões humanos e opt-in

1. **Workspace e preflight** — base de branding ou diretório de criativos ausente: **PARE**. Preflight com
   exit diferente de `0` ou itens em `missing` bloqueia antes de qualquer chamada paga.
2. **Portão 1 — ideia (texto puro)** — zero chamada de API de imagem antes do OK humano na ficha de 8
   campos. A observação humana cita o dossiê (`hermes:pesquisar-antes-de-criar`); sem dossiê, só com
   "sem pesquisa" dito pelo humano. Aprovada, grave `aprovada_em` e leve os 8 campos ao brief.
3. **Opt-in de custo** — antes de invocar: *"posso orquestrar com multi-agentes? (~N agentes, ~M
   chamadas de imagem)"*. Sem opt-in, fallback sequencial, com os mesmos portões.
4. **Portão 2 — visual** — o humano escolhe a rota **vendo os roughs** lado a lado. Só então grave
   `rota_aprovada` e `aprovada_em`.
5. **Pacote** — a decisão final e o commit são do humano. `status: aprovado` só depois do OK.

## Invocar o harness (resumo; o literal dos args está na reference do estágio)

Tool **Workflow**, `scriptPath` = `${CLAUDE_PLUGIN_ROOT}/skills/criativo-fluxo/harness/criativo.mjs`.
Args dos dois estágios: `estagio`, `python`, `hoje`, `segmentos`, `perfil` e `dirs` com as cinco chaves
resolvidas (`marketing`, `branding`, `contexto`, `scripts`, `manifesto`).

- `estagio: "rotas"` com `briefPath`: exige ficha aprovada. Leia `references/estagio-rotas.md`. Rotas já escritas
  por `hermes:direcao-de-arte`: `rotasPath` no lugar de `briefPath`. Brief com `variavel` no frontmatter (variação
  controlada de um vencedor): acrescente `variacao`.
- `estagio: "produzir"` com `rotasPath`: exige `rota_aprovada`. Leia `references/estagio-produzir.md`.
- Fallback de modelo é do script: não trate, não faça probe. Comando de geração tem **uma tentativa**;
  falha ou retorno incerto se reconcilia com o humano antes de outra.

**Desfechos** (trate por `references/estagio-produzir.md`): `aguardando-rota` → Portão 2.
`verde` → pós-verde. `bloqueado` → resolva com o humano e reinvoque. `escalado` → apresente e
espere decisão. `erro` → preserve tudo e reconcilie; não reenvie geração.

## NUNCA fazer

- ❌ Gerar QUALQUER imagem (rough, candidato, mockup) antes do OK humano na ficha da ideia
- ❌ Começar pelo template/layout e encaixar a frase dentro dele — a ideia vem antes da composição
- ❌ Fundir os portões: rough não aprova ideia, ficha não aprova execução visual
- ❌ Invocar o harness sem brief, sem venv validado, sem ficha aprovada ou sem opt-in de custo
- ❌ Gravar `aprovada_em` na ficha ou `rota_aprovada` sem escolha explícita do humano (a rota, vendo os roughs)
- ❌ Produzir com o portão aberto ou "só desta vez" fora do fluxo
- ❌ Re-implementar o loop em prosa quando a tool Workflow existe — o script É o protocolo
- ❌ Pular validação "porque parece OK" (é exatamente o que furou na prosa)
- ❌ Marcar `status: aprovado` no registry sem OK humano no pacote
- ❌ Subir qualquer coisa pro Meta de dentro do fluxo (subida é do workspace, com playbook próprio)
- ❌ Commit/push por conta própria

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.

## Leitura por fase

Não aja numa fase só com este resumo: leia antes o arquivo dela.

| Quando | Leia |
|---|---|
| Primeiro passo: diretórios, preflight, projeto novo | `references/workspace-e-preflight.md`, `references/defaults.md` |
| Portão 1 | `references/aprovacao-da-ideia.md`, `references/portao-de-ideia.md` |
| Antes do opt-in | `references/plano-de-custo.md` |
| Montar ou corrigir rotas, `acoes` e manifesto | `references/contrato-de-acoes.md` |
| Estágio A e Portão 2 | `references/estagio-rotas.md` |
| Estágio B, reexecução, headline travada e todo desfecho | `references/estagio-produzir.md` |
| Pacote pronto, ou sem opt-in ou Workflow | `references/pos-verde-e-fallback.md` |
