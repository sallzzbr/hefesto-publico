---
name: versionar-plugin
description: "Bump plugin and marketplace versions in sync across Claude and Codex packages, and prepare a post-merge distribution checklist. Use when the user asks to versionar um plugin, subir versão, fazer bump minor/patch/major, ou depois de adicionar/alterar/remover skills."
argument-hint: "[plugin] [patch|minor|major (opcional)]"
---

# Versionar Plugin

Sincroniza o bump semver e prepara a entrega até a sessão do consumidor. Os pacotes Claude e Codex têm séries de versão próprias.

## Input

1. **Plugin** a versionar.
2. **Natureza da mudança**, para derivar o bump:
   - `patch` — ajuste em skill/command/agent existente, correção de texto, fix de script.
   - `minor` — skill, command, agent ou script novo.
   - `major` — quebra de contrato: renomear/remover skill que outros consomem, mudar onde dados do usuário ficam, mudar formato de artefato gerado.

Se o pedido não trouxer o grau, derive do `git diff` do plugin e proponha com justificativa antes de editar.

Os paths de distribuição abaixo são ilustrativos do layout do Hefesto e relativos à raiz
confirmada do marketplace. Para descobrir uma raiz de domínio no workspace, use `local_*`
em `CLAUDE.md` do workspace, defaults do usuário, convenção descoberta no cwd e default
documentado, nessa ordem.

## Bump e validação

1. No Claude, alinhe `plugins/<nome>/.claude-plugin/plugin.json` e a entrada do plugin em
   `.claude-plugin/marketplace.json`. Suba `metadata.version` do marketplace uma vez pelo maior
   grau do conjunto de mudanças (minor ao adicionar capacidade, patch para ajustes).
2. Para o pacote correspondente em `codex/plugins/<nome>`, aplique o grau do seu diff à série
   própria em `.codex-plugin/plugin.json`, incluindo recursos gerados de fonte Claude que
   mudaram. Cada pacote novo ou alterado nas duas distribuições exige `CHANGELOG.md`.
   Crie o arquivo quando faltar e inclua a seção `## X.Y.Z` da versão atual. A versão deve
   superar a do ancestral comum com a base, comparando os três componentes numéricos.
   Atualize a fonte `codex/.agents/plugins/marketplace.json` se a entrada do catálogo precisar
   mudar. Ela referencia o path do pacote, cuja versão fica no manifesto.
3. Rode `npm --prefix codex run sync` para materializar recursos e o manifesto raiz. Rode
   `npm run validar`, `npm test`, `npm --prefix codex test` e o gate de bump contra a base
   quando este existir. Num bump major, documente a migração no README do plugin.
4. Entregue versões anteriores e novas por distribuição, mudanças e evidência dos checks.

## Cartão pós-merge

Quando pedirem para distribuir, apresente um cartão só com o estado, a evidência e as
autorizações pendentes de todos os itens abaixo. O dono pode aprovar a cadeia ou selecionar
etapas. Registre o alcance da autorização existente e siga até onde ela cobre; etapa suspensa
fica pendente. Trabalhe sobre a versão e o SHA informados no cartão.

| Etapa | Evidência exigida antes de seguir |
|---|---|
| CI da master | SHA exato do merge na master remota e CI concluído com sucesso para esse SHA |
| Ensaio do espelho | `scripts/publicar-espelho.sh --dry-run` no SHA, com diff e notas revisados |
| Publicação | Aprovação de publicação, guardas do publicador e confirmação do snapshot, tags e release da versão |
| Consumidor Claude | Marketplace atualizado, dependências instaladas e atualização dos plugins escolhidos |
| Consumidor Codex | Fonte do marketplace conferida, upgrade ou atualização do checkout local e versão do pacote de destino |
| Nova sessão e smoke | Em cada consumidor autorizado, abrir outra sessão, resolver a skill a partir do pacote atualizado e conferir a versão instalada. Para Odin conferir também a revisão do harness com o preflight e executar um smoke do ponto de entrada. |

O ensaio de manutenção pode usar remotos e perfis descartáveis. Marque o CI simulado como
fixture. Registre separadamente o resultado do smoke e o que ainda exige agentes ou uma sessão
real. Preserve a sequência de CI, dry-run e publicação definida no repositório.
