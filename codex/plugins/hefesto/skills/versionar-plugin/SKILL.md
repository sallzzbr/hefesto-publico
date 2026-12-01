---
name: versionar-plugin
description: "Use when o usuário pedir para alterar a versão semver de um plugin Codex após uma correção, nova capacidade ou quebra de contrato."
---

# Versionar Plugin

Na primeira utilização, leia `../../RUNTIME.md` e o [contrato de domínio](../../shared/skills/versionar-plugin/CONTRATO.md).

## Entrada

Identifique o plugin, o pacote de distribuição e a versão atual em `.codex-plugin/plugin.json` e a mudança desde a última versão. Classifique `patch` para correção compatível, `minor` para capacidade compatível e `major` para quebra de contrato.

## Fluxo

1. Proponha o grau com justificativa quando ele não tiver sido informado.
2. No marketplace Hefesto, siga Bump e validação do contrato de domínio, incluindo as séries
   Claude e Codex afetadas, changelogs, sync e checks. Para outro marketplace, altere o
   manifesto e changelog do pacote no escopo e siga as regras de versão do seu catálogo.
3. Reporte versão anterior, nova e validações. Se pedirem distribuição pós-merge no Hefesto,
   use o Cartão pós-merge do contrato de domínio e confira o smoke na nova sessão Codex.

## Limites

- Preserve os schemas e as séries de versão próprias de cada distribuição.
- Não instale, publique, commite ou faça push sem autorização correspondente.
- Versionamento não demonstra compatibilidade; valide o comportamento afetado separadamente.
