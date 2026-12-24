# Convenções de SKILL.md

Referência da forja para escrever skills que disparam e funcionam. Destilada do contrato do repo hefesto; vale para qualquer plugin.

## Frontmatter

Mínimo:

```yaml
---
name: nome-da-skill
description: "<verbo EN> <o que>. Use when <gatilho 1>, <gatilho 2>, <gatilho 3>."
---
```

`name` é obrigatório na convenção do Hefesto: kebab-case, até 64 caracteres e igual ao diretório. O validador exige presença, formato e correspondência também nos plugins externos que ele valida; arquivos legados precisam acrescentar o campo.

Regras de `description` — separadas entre o que o `validar.mjs` **cobra** e o que é **recomendação**:

- **Cobrado:** presente, não vazia, 60–1024 chars (abaixo de 60 é aviso, acima de 1024 é erro). Plugin com média acima de 400 chars por skill recebe aviso.
- **Cobrado nos plugins com teste de contrato:** contém um gatilho de uso explícito — `Use when …` (EN) ou `Use quando/para …` (PT). Os dois dialetos disparam. No Hefesto a description abre com verbo em inglês (`Write`, `Analyze`, `Scaffold`) e traz os gatilhos nas palavras que o usuário fala.
- Recomendação: gatilhos concretos — os termos que o usuário provavelmente usará quando precisar da skill ("na minha voz", "analisa esses docx", "cria uma persona"). Descrição vaga = skill que nunca dispara.
- Recomendação: mire 200–400 chars úteis. A lista de skills do Claude Code tem espaço fixo, dividido por todos os plugins ligados. Quando estoura, ele apaga descrições inteiras e a skill fica só com o nome. Corte onde os dados ficam, o nome digitado e o que o modelo descobre ao abrir a skill; mantenha as frases do usuário e a skill vizinha que mais confunde.
- No Codex, descrever a tarefa pode não acionar a skill: por padrão ele esconde as descrições, e o modelo recebe só o nome da skill. Dê um nome que diga o que a skill faz e ensine no README a chamada `$<plugin>:<skill>`. Quem quiser as descrições põe `omit_skill_descriptions = false` em `[features]` do `config.toml`. Escreva a description mesmo assim: o Claude Code e o Codex com essa opção a usam.
- Misture PT e EN quando a base de usuários é bilíngue.

Use aspas em valores textuais com colchetes ou dois-pontos, inclusive `argument-hint: "[nome] [opções]"`. Valide também com `claude plugin validate <diretório-do-plugin>` quando o CLI estiver disponível: o validador standalone não substitui o parser YAML do runtime.

Campos opcionais úteis: `allowed-tools`, `argument-hint`, `paths` (glob para auto-load condicional), `disable-model-invocation` (para skill ou atalho que só a pessoa aciona).

## Corpo

- Estrutura clara com progressão. O molde default é `## Input` (o que perguntar/receber) → `## Before X` (pré-condições e checagens) → `## Output` (o que produzir, onde, com template quando couber) → `## Important` (armadilhas e limites) — é o que hefesto, mimyr e bragir usam. Os plugins de domínio (hestia, odin) usam seções próprias (regras inegociáveis, base de leitura, fluxo por operação, banner de ativação); o que não muda é a progressão pré-condições → operação → saída → limites. Skill nova segue o dialeto do plugin onde nasce.
- Liste pré-requisitos e dependências externas: skill oficial (`docx`), skill de outro plugin (`bragir:escrever-como-autor`), ferramenta de sistema.
- Seja específico em I/O: "escreva `./perfil-de-voz.md`" em vez de "salve o perfil".
- Quando delegar para outra skill, diga o nome exato e o momento de invocar.
- Templates de arquivo gerado entram no corpo (ou em `references/` se longos).

## Nomenclatura e paths

- Diretório da skill: kebab-case, PT quando o público-alvo é PT-BR. O nome do diretório é o nome da skill.
- Recursos internos do plugin: `${CLAUDE_PLUGIN_ROOT}/...` (resolvido pelo runtime).
- Arquivos do projeto do usuário: paths relativos ao cwd (`./personas/`). Nunca assuma estrutura além do cwd.
- Nunca paths absolutos de SO em arquivo versionado.

## O que separa skill de command e de agent

- **Skill** = capacidade com instruções (dispara por contexto ou comando; carrega conhecimento).
- **Command** = entrada que a pessoa digita, com nome diferente do das skills. Como atalho, abre um fluxo dentro de uma skill e fica fora da lista do modelo (seção abaixo). Quando muda o resultado, e não só o caminho, fica visível: `/odin:desafio` escolhe entre skills e `/odin:spec` para antes de implementar.
- **Agent** = papel com system prompt próprio para trabalho delegado (revisor, validador); só quando há delegação real.
- **Harness/script** = quando existe loop com fases fixas, agentes por fase e critério de parada (ex.: dev-loop do odin). Script sem deps e sem build.

## Convenção de atalhos

Não crie comando com o nome de uma skill do mesmo plugin: no Claude Code ele toma o lugar dela, e o modelo recebe o texto do comando em vez do `SKILL.md`. Digitar `/<plugin>:<skill>` já chama a skill.

Atalho com outro nome serve para abrir um fluxo dentro de uma skill (ex.: `/hestia:status` abre o status em `orcamento`). Ele delega para a skill e leva `disable-model-invocation: true`, para servir a quem digita sem disputar a lista do modelo.

Siga a convenção do plugin de destino, respeitando primeiro a instrução explícita do usuário. Confira o README, as instruções do plugin e os comandos de operações comparáveis: uma pasta vazia de comandos não prova que o plugin adota atalhos. Se a convenção é invocar skills pelo contexto, mantenha apenas a skill. Pergunte somente quando o padrão não estiver claro, inclusive quando as evidências forem conflitantes; a pergunta encerra o turno e a resposta deve ser reaproveitada.

Em pacote somente Codex, não crie `commands/`: a skill nativa já é o ponto de entrada. Em marketplace dual, aplique a convenção de comandos à distribuição Claude e mantenha a entrada nativa Codex, sem duplicá-la para simular um atalho.

## Anti-padrões

- Backwards-compat shims ao renomear (alias do nome antigo). Renomeou, renomeou em tudo.
- Seções comentadas "por enquanto" — delete ou implemente.
- Emojis decorativos. Exceções nomeadas: o banner de ativação do odin (📍 🆘 🔴 etc., herdado do design de origem) e marcadores **funcionais de estado** (✅ ⚠️ 🛑) em tabelas de veredito do hermes e do mimyr — são enum, não enfeite. Não adicione novos.
- Dados do usuário dentro do plugin (personas, perfis de projeto) — pertencem ao projeto.
