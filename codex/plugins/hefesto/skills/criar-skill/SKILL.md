---
name: criar-skill
description: "Write or review a plugin skill (SKILL.md). Use when o usuário pedir para criar uma skill, adicionar uma capacidade a um plugin, revisar a description, ajustar gatilhos ou testar quando uma skill deve entrar, agir ou pedir autorização."
---

# Criar Skill

Na primeira utilização, leia `../../RUNTIME.md` e o [contrato de domínio](../../shared/skills/criar-skill/CONTRATO.md) e `../../shared/skills/criar-skill/references/convencoes-skill.md`. Aplique o formato nativo: frontmatter com `name` e `description`, corpo focado e recursos locais descobertos por links relativos.

Leia também [as dependências](../../DEPENDENCIAS.md) e confira a disponibilidade real de `iris:escrever-prompt` antes de gerar corpo e descrição. Dependência ausente deve ser informada e resolvida conforme esse contrato; não instale nem substitua silenciosamente.

Reaproveite as autorizações da sessão. Se o pedido for só um rascunho ou uma sugestão, entregue no chat e pare antes de escrever em disco ou rodar testes. Na revisão, preserve o que funciona e altere só o trecho autorizado. O scaffold e o bump de skill nova só se aplicam à criação em disco.

Ao avaliar gatilhos, autonomia ou permissões, use o [roteiro de avaliação](../../shared/skills/criar-skill/references/avaliar-comportamento.md). Se entregar um roteiro, inclua os quatro controles e duas formas de testar o mesmo pedido em sessões separadas, primeiro sem nomear a skill e depois chamando-a pelo nome. Sem sessão real, indique avaliação comportamental pendente.

## Entrada

Obtenha raiz do plugin, nome em kebab-case, gatilhos concretos para a descrição, entradas, saídas e dependências reais. Verifique se já existe skill sobreposta antes de criar outra.

## Fluxo

Execute da raiz do workspace (nunca de dentro do pacote instalado: path relativo criaria ou leria arquivos no cache do plugin), com o caminho real do script resolvido a partir desta skill (`PLUGIN_DIR` no RUNTIME):

```sh
node "<PLUGIN_DIR>/skills/criar-skill/scripts/scaffold-skill.mjs" --plugin <raiz-do-plugin> --name <nome> --description <descricao>
```

Substitua o corpo mínimo pelo fluxo específico da capacidade. Mova apenas material condicional ou extenso para `references/`; scripts devem ser standalone quando possível. Rode `validar-plugin` ao terminar.

## Convenção de atalhos

Não crie comando com o nome de uma skill do mesmo plugin: no Claude Code ele toma o lugar dela, e o modelo recebe o texto do comando em vez do `SKILL.md`. Digitar `/<plugin>:<skill>` já chama a skill.

Atalho com outro nome serve para abrir um fluxo dentro de uma skill (ex.: `/hestia:status` abre o status em `orcamento`). Ele delega para a skill e leva `disable-model-invocation: true`, para servir a quem digita sem disputar a lista do modelo.

Siga a convenção do plugin de destino, respeitando primeiro a instrução explícita do usuário. Confira o README, as instruções do plugin e os comandos de operações comparáveis: uma pasta vazia de comandos não prova que o plugin adota atalhos. Se a convenção é invocar skills pelo contexto, mantenha apenas a skill. Pergunte somente quando o padrão não estiver claro, inclusive quando as evidências forem conflitantes; a pergunta encerra o turno e a resposta deve ser reaproveitada.

Em pacote somente Codex, não crie `commands/`: a skill nativa já é o ponto de entrada. Em marketplace dual, aplique a convenção de comandos à distribuição Claude e mantenha a entrada nativa Codex, sem duplicá-la para simular um atalho.

## Limites

- `name` deve coincidir com o diretório e `description` deve explicar quando usar a skill.
- O script recusa colisões e não sobrescreve `SKILL.md` existente.
- Não declare skills globais, conectores, modelos ou credenciais como disponíveis sem evidência do ambiente.

## Marketplace com duas distribuições

Quando o destino canônico está em `codex/plugins/` de um repo com `codex/resources.json`, o script detecta esse contrato e gera também a fonte Claude em `plugins/`. Colisões em qualquer distribuição ou inventário interrompem antes de escrever. Para destino Claude, use o helper de marketplace descrito no contrato de domínio. Um pacote nativo standalone continua nativo e não ganha árvore Claude.

No modo dual, complete fonte e entrada nativa, declare recursos adicionais no inventário e execute `npm --prefix codex run sync`. Siga a seção “Scaffold determinístico e distribuição Codex” do contrato: README, bumps e CHANGELOG dos dois pacotes, totais públicos nos READMEs conferidos pelos testes, revisão do inventário público e validação das duas distribuições. Não edite `shared/` diretamente e não anuncie o scaffold completo antes desses passos.

Inventário de plugins/skills no README e no AGENTS.md é documentação de manutenção, distinto do inventário de arquivos do espelho público. Ausência de espelho público não dispensa atualizar essas contagens e linhas documentais quando o validador do alvo as exige. Preserve instruções existentes e acrescente somente o registro do novo pacote/capacidade; não interprete “sem inventário público” como proibição de atualizar README/AGENTS.
