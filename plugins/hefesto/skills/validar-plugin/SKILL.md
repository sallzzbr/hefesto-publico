---
name: validar-plugin
description: "Validate a Claude Code plugin/marketplace repo: manifests, versions in sync, skill frontmatter, portable paths. Use when the user asks to validar um plugin, checar o marketplace, conferir versões/frontmatter antes de commitar, ou como verificação final de criar-plugin/criar-skill/versionar-plugin."
argument-hint: "[nome do plugin (opcional — default: todos)]"
---

# Validar Plugin

Valida um repo-marketplace e seus plugins. As checagens objetivas são feitas por script determinístico — não reimplemente na mão o que o script já cobre; seu papel é rodá-lo, interpretar a saída e corrigir.

Na revisão de comportamento de uma skill, use `${CLAUDE_PLUGIN_ROOT}/skills/criar-skill/references/avaliar-comportamento.md`. Se o pedido se limitar ao roteiro, entregue-o e pare. A validação de estrutura é offline e não comprova a execução da skill.

## Como rodar

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/validar-plugin/scripts/validar.mjs" [raiz-do-marketplace] [--plugin <nome>]
```

- Sem argumentos: encontra a raiz do marketplace subindo a partir do cwd e valida todos os plugins.
- `--plugin <nome>`: valida só um plugin. Use quando o pedido citar um; o nome solto é lido como pasta e valida todos.
- Exit 0 = sem erros (avisos podem existir); exit 1 = há erros.

## O que o script checa

- `marketplace.json` é um objeto JSON com `name` e `owner.name`; `metadata.version` é semver; cada entrada tem `name`, `source` (string relativa `./...`, sem `..`), `version`; avisa entrada sem description/category/tags. O `name` do marketplace e o dos plugins usam só letras sem acento, números, `.`, `_` e `-`: com espaço ou acento o Claude Code não instala.
- `hooks/hooks.json` e `.mcp.json`, quando existirem no plugin, são objetos JSON válidos. Um `hooks.json` quebrado impede a carga do plugin inteiro.
- Cada plugin listado existe em disco, tem `plugins/<nome>/.claude-plugin/plugin.json` válido (objeto, não `null`), `name` igual ao diretório e à entrada, `version` semver alinhada com o marketplace, `description` presente (erro); avisa se faltar author, license, keywords ou homepage/repository. `dependencies`, quando existir, é lista de `"nome"`, `"nome@marketplace"` ou objeto `{ name, marketplace?, version? }`; nome deste marketplace que não está no `marketplace.json` é erro, e nome de outro marketplace é erro sem `allowCrossMarketplaceDependenciesOn` (aviso com ele, porque a existência não é verificável localmente).
- `README.md` e `AGENTS.md`, quando existirem na raiz, listam os plugins do `marketplace.json` na frase de inventário. O formato aceito está em `${CLAUDE_PLUGIN_ROOT}/skills/criar-plugin/references/layout-canonico.md`. É convenção do Hefesto: erro no marketplace `hefesto`, aviso nos outros.
- `README.md` de cada plugin, quando existir, inventaria o que está em disco nas seções reconhecidas de `Skills`, `Commands/Comandos` e `Agents` (incluindo subseções); nomes fantasmas, itens faltando e seções vazias viram erro.
- O bloco `## Estrutura` do `README.md` de um plugin, quando existir, é tratado como contrato de caminhos: a raiz documentada precisa bater com o diretório real e cada item listado precisa existir em disco com o tipo esperado.
- Todo diretório em `skills/` tem `SKILL.md` com frontmatter fechado por linha `---` exata e `description` não-vazia de até 1024 chars. O parser rejeita valor que é só comentário YAML (`description: # TODO`) e scalar multilinha (`>`, `|`) sem conteúdo — a coleta de linhas indentadas para na primeira chave seguinte.
- As `description` das skills de um plugin ficam em até 400 chars por skill, em média (aviso acima disso): a lista do Claude Code tem espaço fixo para todos os plugins e, ao estourar, ele apaga descrições. Skill com `disable-model-invocation: true` não entra na conta, porque não ocupa a lista.
- Todo `commands/*.md` e `agents/*.md` tem frontmatter com `description`.
- Aspas sem par ou com escape inválido no frontmatter de skill, comando ou agente são erro, também nas subpastas de `commands/` e `agents/` (menos `tests/`). Quando a aspa quebra o YAML, o Claude Code descarta todos os campos: a skill fica sem descrição e o agente perde `model` e `disallowedTools`, ou seja, um revisor só de leitura passa a poder editar. Texto depois da aspa que fecha o valor, na mesma linha ou na de baixo, cai nessa regra. A forja reprova também formas que o Claude Code carrega, porque quase sempre são aspa esquecida: aspa solta em campo de ferramenta (ela vira parte do nome), aspa dupla solta no meio de um texto sem aspas (`TV de 55"` ou `"/" or "\"`), valor que começa com um trecho entre aspas (`"mensagem" [--amend]`) e linha de continuação que começa com `- "`. Se a aspa é do texto, ponha o valor todo entre aspas simples, com cada apóstrofo dobrado (`''`). O script confere as aspas, não o resto do YAML.
- Comando com o nome de uma skill do mesmo plugin é erro: no Claude Code ele toma o lugar dela, e o modelo nunca recebe o `SKILL.md`. Leve para o `SKILL.md` o que só existe no comando e apague-o; `/<plugin>:<skill>` já chama a skill. Se ele abre outro fluxo, troque o nome.
- Nenhum arquivo de texto relevante do plugin fora de `tests/` (`.md`, `.mjs`, `.js`, `.json`, `.py`, `.sh`, `.txt`, `.yml`, `.yaml`) contém path absoluto de Windows (erro) ou de home Unix (aviso). O próprio `skills/validar-plugin/scripts/validar.mjs` é ignorado nesse scan para não se autossinalizar; symlinks também são ignorados com aviso (proteção contra ciclos).
- **Path de domínio sem cláusula completa de resolução é erro no marketplace `hefesto` e aviso nos outros**: detectar estrutura relativa de workspace consumidor dentro ou fora de backticks, em qualquer arquivo de texto da skill (`.md`, `.mjs`, `.js`, `.json`, `.py`, `.sh`, `.txt`, `.yml`, `.yaml`) — o mesmo escopo do scan de portabilidade, porque path hardcoded em prompt de `.py` quebra igual ao de um `.md`. O próprio arquivo que contém o path deve declarar `CLAUDE.md` do workspace → defaults do usuário com `local_*` → convenção descoberta no cwd → default documentado, ou delegar explicitamente à referência canônica `references/.../defaults.md`; nos dois casos, marcar paths literais como ilustrativos. Uma palavra isolada como “resolução”, outro `.md` da skill ou um prefixo interno apenas parcialmente coincidente não libera o arquivo. Prefixos internos reais do plugin e paths já injetados por `DIR.*` não contam.
- Plugins em disco que não estão no `marketplace.json` (aviso).
- `--plugin` sem nome é erro de uso (exit 1), nunca validação silenciosa de tudo.

## Depois de rodar

1. Reporte ao usuário: erros primeiro, depois avisos, com path e correção proposta.
2. Corrija os erros (ou peça decisão quando a correção tiver mais de um caminho — ex.: versão dessincronizada pode subir ou descer).
3. Rode de novo até exit 0.
4. Se o programa `claude` existir na máquina, rode também `claude plugin validate "<raiz>/plugins/<nome>"` para cada plugin validado: ele lê o YAML inteiro e o conteúdo dos hooks. Aponte para a pasta do plugin; na raiz do marketplace ele não abre as skills. Ele complementa o script e não cobra o contrato da forja. Sem o programa, diga que essa conferência ficou de fora.
5. O que o script não vê — julgamento humano/IA: description com gatilhos fracos, skill duplicando outra, instruções vagas de I/O. Aponte esses achados separadamente como sugestões.

## Important

- O script não tem dependências — só Node. Se `node` não existir na máquina, informe e caia para a checagem manual (JSON via `python3 -m json.tool` + inspeção dos frontmatters).
- Avisos de home Unix podem ser falso-positivo em documentação de exemplo; confirme antes de "corrigir".
