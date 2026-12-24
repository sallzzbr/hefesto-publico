# AGENTS.md — Guia de manutenção para IAs

> Este arquivo existe pra IAs que forem mexer no repo `hefesto` (humanos também podem ler, mas o público alvo é outro agente de IA). Ele resume o contrato do repo, as convenções e as armadilhas comuns. **Leia antes de editar qualquer coisa.**

## Propósito do repo

`hefesto` é um marketplace que publica plugins para Claude Code e Codex. O catálogo público reúne `hefesto` (forja e validação), `bragir` (escrita, comunicação e carreira), `mimyr` (cursos), `hestia` (economia doméstica), `hermes` (marketing e criativos), `odin` (desafios pelo double diamond), `iris` (prompts e delegação), `higeia` (diagnóstico local) e `titbits` (game design e produção).

As contagens dos READMEs se referem ao catálogo público. A árvore de desenvolvimento pode conter pacotes internos fora do espelho. Consulte o README de cada plugin para conhecer suas skills.



## Layout canônico

### Distribuição Codex

`codex/` é uma raiz de marketplace separada: manifesto em `codex/.agents/plugins/marketplace.json` e pacotes em `codex/plugins/<nome>/`, cada um com `.codex-plugin/plugin.json`. As regras de layout e variáveis Claude abaixo valem para `plugins/`, não para as entradas Codex.

- **Skill nativa** lê o `RUNTIME.md` do pacote e usa links relativos reais. Mantém paridade com a skill fonte; `odin:desafio` e `odin:defaults` adaptam comandos Claude, com contratos em `shared/commands/`.
- **Cópias geradas não se editam**: `shared/`, `runtime/` e os textos comuns na raiz do pacote vêm do inventário `codex/resources.json`, e o `SKILL.md` fonte vira `CONTRATO.md`. Materialize com `npm --prefix codex run sync` e verifique com `npm --prefix codex test`. Fonte e cópia divergentes reprovam.
- **O `.agents/plugins/marketplace.json` da raiz do repo também é gerado pelo `sync`**, a partir do de `codex/`, e a divergência reprova o check. É ele que permite instalar e atualizar por git, porque o Codex só procura manifesto na raiz do repositório (`--sparse` limita o checkout, não muda a raiz).
- **Defaults Codex** vivem em `<CODEX_HOME>/hefesto/<plugin>/defaults.md` quando a variável estiver definida e não vazia; só sem raiz explícita valem os de `~/.codex/hefesto/<plugin>/defaults.md`. A configuração do workspace fica em `AGENTS.md`.
- Os pacotes são autocontidos e instaláveis sem build. Não trate smoke técnico como avaliação comportamental concluída.

### Distribuição Claude

```
.claude-plugin/marketplace.json      # manifesto do marketplace, só na raiz do repo
plugins/<plugin>/
├── .claude-plugin/plugin.json       # manifesto do plugin
├── README.md, CHANGELOG.md          # a forja (hefesto) usa o README da raiz
├── skills/<skill>/SKILL.md          # com references/ e scripts/ próprios, quando houver
├── commands/, agents/, hooks/       # opcionais
├── references/, scripts/            # comuns às skills; dependência pip vai em requirements.txt
├── evals/                           # casos avaliados com modelo
└── tests/                           # contratos das skills e testes dos scripts
```

Pastas de domínio (`tabelas/` no hestia, `templates/` no hermes e no titbits, `docs/` no odin) ficam na raiz do plugin.

Regras duras:

1. **`.claude-plugin/plugin.json` do plugin fica em `plugins/<plugin>/.claude-plugin/`**, nunca na raiz do plugin e nunca na raiz do marketplace.
2. **`.claude-plugin/marketplace.json` fica só na raiz do repo**, nunca dentro do plugin.
3. **Skills vivem em `plugins/<plugin>/skills/<nome>/SKILL.md`**. O nome do diretório é o nome da skill.
4. **`source` em `marketplace.json` tem que ser path relativo string** (`"./plugins/hefesto"`), apontando para pasta local deste repo; o `validar.mjs` reprova objeto de fonte remota. `"source": "."` **não é válido**.

## Convenções de nomenclatura

- **Plugin e marketplace** compartilham o nome `hefesto`. Se for renomear, renomeie nos dois manifestos + no diretório `plugins/<nome>/` + em todas as URLs do README + no campo `source` do marketplace.json.
- **Skill directory**: kebab-case, em português quando faz sentido (`escrever-como-autor`, `gerenciar-personas`). Evite inglês-só se o público-alvo é PT-BR.
- **Persona file**: slugify determinístico — lowercase, acentos removidos via `NFD` + strip de diacríticos, espaços e pontuação viram hífen, hífens repetidos colapsam. Ex.: `Maria José` → `maria-jose`.

## Paths e portabilidade

- **NUNCA** use paths absolutos de SO (`E:\...`, `C:\...`, `/Users/...`) em SKILL.md, perfil de voz, persona ou qualquer arquivo versionado. Quebra em qualquer máquina que não seja a do autor.
- Para referenciar arquivos **dentro do plugin** a partir de uma skill, use `${CLAUDE_PLUGIN_ROOT}`. Exemplo: `${CLAUDE_PLUGIN_ROOT}/README.md`. Essa variável é resolvida pelo runtime do Claude Code em conteúdo de skill.
- Para referenciar arquivos **do projeto do usuário**, use paths relativos ao cwd: `./personas/`, `./perfil-de-voz.md`. Nunca assuma estrutura além do cwd.
- **Path de domínio é resolvido, nunca hardcoded** (regra da Fase 8): quando uma skill opera sobre estrutura de workspace consumidor (pasta do Drive no hestia, `marketing/` no hermes, `./courses/` no mimyr, `docs/desafios|plans|pendencias` no odin, agenda/métricas/voz no bragir), o path se resolve por uma **regra única**, nesta ordem: (1) campo `local_*` na seção `## Paths do workspace` do `CLAUDE.md` do repo atual; (2) campo `local_*` dos defaults do usuário (`~/.claude/<plugin>/defaults.md`); (3) convenções descobertas no cwd; (4) default documentado. Na descoberta, exatamente um candidato existente é usado; mais de um candidato concorrente exige perguntar ao usuário; nenhum candidato cai no default documentado. Recurso obrigatório ausente no path resolvido faz a skill parar, salvo scaffold explícito. Paths citados em exemplos/templates são **ilustrativos do default, não hardcode** — toda skill que assume estrutura declara essa cláusula ou delega explicitamente à referência canônica (o `validar.mjs` cobra isso por arquivo: erro aqui, aviso em marketplace de outra pessoa). Harness nunca lê config de path: a skill resolve e injeta via args (padrão `dirs` do hermes, igual ao `tiering`).

## Contrato de personas (CRÍTICO)

Personas são do **projeto do usuário**, nunca do plugin. Isso é decisão de design, não sugestão:

- Cada projeto (mimyr, cursos, clientes do autor, e qualquer amigo que instalar) tem personas diferentes.
- O plugin não pode carregar personas internas porque engessaria o uso.
- `escrever-como-autor` descobre personas em `./personas/*.md` (preferido) ou `./personas.md` (fallback). Se não achar e o usuário pediu audiência, ofereça invocar `gerenciar-personas`.
- `gerenciar-personas` **sempre** escreve em `./personas/` do cwd, **nunca** em `${CLAUDE_PLUGIN_ROOT}`.

Se for propor mudança nisso, pense duas vezes.

## SKILL.md — como escrever

**Frontmatter mínimo**:

```yaml
---
name: nome-da-skill
description: "<verbo> <o que>. Use when <gatilho 1>, <gatilho 2>, <gatilho 3>."
---
```

`name` é obrigatório na convenção do Hefesto: kebab-case, até 64 caracteres e igual ao diretório. O validador exige presença, formato e correspondência também nos plugins externos que ele valida; arquivos legados precisam acrescentar o campo.

Regras de `description`:

- Comece com verbo em inglês (`Write`, `Analyze`, `Create`, `Generate`) — o matcher favorece isso.
- Inclua **gatilhos concretos**: termos que o usuário provavelmente usará quando precisar da skill ("na minha voz", "analisa esses docx", "cria uma persona").
- Máx 1024 chars, mas apunte pra 200–400 úteis; plugin com média acima de 400 recebe aviso do `validar`. A lista de skills do Claude Code tem espaço fixo e, quando estoura, a skill menos usada fica sem descrição. Descrições vagas não disparam auto-invocação.
- Misture PT e EN quando a base de usuários é bilíngue — os dois disparam.

**Campos opcionais úteis**: `allowed-tools`, `argument-hint`, `paths` (glob pra auto-load condicional), `disable-model-invocation`.

**Corpo da skill**:

- Estrutura clara: `## Input`, `## Before X`, `## Output`, `## Important`.
- Liste pré-requisitos e dependências externas (ex.: `analisar-voz` precisa da skill oficial `docx` pra ler `.docx`).
- Seja específico em instruções de I/O. "Escreva `./foo.md`" é melhor que "salve em algum lugar".
- Quando uma skill delega pra outra, diga o nome exato e quando invocar.

## Versionamento

- `marketplace.json.metadata.version` versiona o **marketplace** (bump minor ao adicionar plugin ou skill nova); cada `plugins[].version` no marketplace.json alinha com o `plugin.json` do plugin correspondente.
- Semver: bump `minor` quando adicionar skill nova; `patch` pra ajustes em skill existente; `major` pra quebra de contrato (ex.: mudar onde personas ficam).

## Commits

Estilo usado no repo:

```
<tipo>: <resumo curto>

<corpo explicando o "por quê", não só o "o quê">
```

Tipos comuns: `feat`, `fix`, `docs`, `restructure`, `chore`, `refactor`. Mensagens em português estão OK — o repo é bilíngue.

## Coisas que IAs frequentemente quebram aqui

1. **Recriar `personas.md` dentro do plugin** — não faça. Personas são do projeto.
2. **Adicionar `"source": "."`** no marketplace.json — não é spec-válido. Use path relativo string.
3. **Colocar `plugin.json` na raiz do repo** — o runtime não reconhece. Fica em `plugins/<plugin>/.claude-plugin/`.
4. **Hardcodar caminhos de Windows ou Mac** — use `${CLAUDE_PLUGIN_ROOT}` ou paths relativos ao cwd.
5. **Perfis de voz são do usuário, fora do pacote.** `escrever-como-autor` exige um perfil preenchido; sem ele oferece `analisar-voz`. Nunca distribua perfil pessoal nem fallback de outra pessoa.
6. **Adicionar backwards-compat shims** quando renomear (ex.: manter `minhas-skills` como alias). Não faça. Se renomeou, renomeou em tudo.
7. **Comentar código/seções "por enquanto"**. Delete ou implemente — não deixe texto morto.
8. **Adicionar emojis** a qualquer SKILL.md ou perfil de voz sem pedido explícito. O perfil de voz do autor proíbe emojis; skills devem respeitar o tom. Exceção registrada: o plugin `odin` herda emojis **funcionais** (📍 🆘 🔴 etc.) do seu design de origem — não adicione novos, mas não os remova.
9. **Adicionar build step ou install automático**. Scripts standalone são permitidos por plugin quando a skill precisa de determinismo (precedentes: `plugins/odin/skills/dev-loop/harness/loop.mjs`, `plugins/hefesto/skills/validar-plugin/scripts/validar.mjs`). Dependências pip são permitidas **desde que** o script tenha `requirements.txt` no plugin e a skill documente o bootstrap de venv no primeiro uso, degradando com mensagem clara sem o venv (precedente: `plugins/mimyr/scripts/`). O plugin nunca instala nada sozinho e nunca tem build step.
10. **Criar comando com o nome de uma skill do mesmo plugin.** O comando esconde a skill: a `description` dela não chega ao modelo e `/plugin:nome` abre o comando. Skill já pode ser digitada pelo nome. Crie comando só para abrir um fluxo dentro de uma skill ou algo que nenhuma skill faz, sempre com outro nome; atalho de uma skill leva `disable-model-invocation: true`, e nenhum texto manda o agente chamá-lo. Fica visível o comando que muda o resultado, e não só o caminho: `/odin:desafio` escolhe entre skills e `/odin:spec` para antes de implementar. Ao citar comando, escreva o prefixo (`/odin:desafio`): sem ele o Claude Code só resolve nome de skill. O `validar` reprova o homônimo.

## Verificação local

Use `npm run validar`, `npm test` e `npm --prefix codex test`. Os testes pedem Python 3.10 ou superior. O processo de publicação fica no repositório de desenvolvimento.
