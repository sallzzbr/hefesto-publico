# Hefesto

[![CI](https://github.com/sallzzbr/hefesto-publico/actions/workflows/ci.yml/badge.svg)](https://github.com/sallzzbr/hefesto-publico/actions/workflows/ci.yml)

> Forja de skills reutilizáveis para Claude Code e Codex. O nome vem do deus grego da metalurgia e do artesanato — este repo é onde as ferramentas são marteladas, afiadas e distribuídas.

O repo é um **marketplace** que publica plugins e descreve aqui o catálogo público: **hefesto** (a forja de plugins), **bragir** (voz, escrita e editorial), **mimyr** (cursos e didática), **hestia** (economia doméstica), **hermes** (marketing de performance e criativos), **odin** (desafios pelo double diamond), **titbits** (game design, GDD vivo e produção com dados privados fora do pacote), **iris** (prompts e briefs de delegação adequados ao modelo de destino) e **higeia** (diagnóstico local de IA, caches e simuladores).

> **Migração v3**: as skills de voz (`escrever-como-autor`, `analisar-voz`, `gerenciar-personas`) saíram do plugin `hefesto` e agora vivem no plugin `bragir`. Se você as usava, rode `/plugin install bragir@hefesto`. O artefato de perfil de voz agora se chama `perfil-de-voz.md` (projetos com `voice-profile.md` legado continuam funcionando; a skill oferece renomear).

> Snapshot 9.1.0: 9 plugins, 69 skills Claude e 71 skills Codex, com Iris 0.2.5. O snapshot pode estar à frente da [última release pública](https://github.com/sallzzbr/hefesto-publico/releases/latest). No Bragir, `escrever-como-autor` exige um perfil de voz preenchido, que fica fora do pacote.

## Como instalar no Codex

A distribuição nativa Codex contém os mesmos plugins da distribuição Claude, com manifestos e runtime próprios em [`codex/`](codex/README.md). Inclui as skills da distribuição Claude e duas entradas do Odin que adaptam comandos. Para instalar por git, com atualização pelo próprio Codex:

```sh
codex plugin marketplace add sallzzbr/hefesto-publico --ref master
codex plugin add iris@hefesto
codex plugin add hefesto@hefesto
```

Para atualizar depois, siga [Atualizar](#atualizar). O Codex lê o manifesto `.agents/plugins/marketplace.json` da raiz do repositório, que aponta para os pacotes em `codex/plugins/`.

Para fixar uma versão, escolha uma tag nas [releases publicadas](https://github.com/sallzzbr/hefesto-publico/releases). O exemplo usa a versão deste snapshot. Se ela ainda não constar na lista, substitua a tag após `--branch` pela que você escolheu antes de executar os comandos.

```sh
git clone --branch v9.1.0 --depth 1 https://github.com/sallzzbr/hefesto-publico.git &&
cd hefesto-publico &&
codex plugin marketplace add . &&
codex plugin add iris@hefesto &&
codex plugin add hefesto@hefesto
```

Para instalar outro plugin, troque o nome antes de `@` na última linha. Hefesto e Odin precisam da Iris. Mimyr precisa do Bragir: para ele, troque também `iris` por `bragir` na linha anterior. O Codex não instala a dependência sozinho. Abra uma nova sessão para carregar as skills. [Instalação, dependências e uso Codex](codex/README.md).

No Codex, comece a mensagem com `$plugin:skill`. Por padrão ele esconde do modelo as descrições das skills, e só descrever a tarefa pode não bastar. [Como chamar uma skill e mostrar as descrições](codex/README.md#uso-e-dependências).

## Como instalar no Claude Code

Dentro do Claude Code:

    /plugin marketplace add sallzzbr/hefesto-publico
    /plugin install hefesto@hefesto     # forja de plugins
    /plugin install bragir@hefesto      # voz e escrita
    /plugin install mimyr@hefesto       # cursos e didática
    /plugin install hestia@hefesto      # economia doméstica
    /plugin install hermes@hefesto      # marketing de performance e criativos
    /plugin install odin@hefesto        # double diamond de desafios
    /plugin install titbits@hefesto     # game design, GDD vivo e produção
    /plugin install iris@hefesto        # prompts adequados ao modelo de destino
    /plugin install higeia@hefesto      # diagnóstico de disco, simuladores e ambientes de IA

A primeira linha registra o marketplace; as demais instalam os plugins que você quiser (sintaxe `<plugin>@<marketplace>`). Verifique com `/plugin`.

O Claude Code reserva um espaço fixo, dividido por todos os plugins ligados, para a lista de skills que o modelo recebe. Quando ele estoura, as skills menos usadas ficam só com o nome, sem a descrição que as aciona. Se você usa muitos plugins, deixe ligados em cada projeto só os do assunto. No terminal, na pasta do projeto, `claude plugin disable <plugin>@hefesto --scope local` desliga um plugin só ali e só para você, e `claude plugin install <plugin>@hefesto --scope local` instala um novo do mesmo jeito.

## Plugin hefesto — forja de plugins

| Skill | O que faz |
|---|---|
| `criar-plugin` | Scaffolda um plugin novo num repo-marketplace (manifesto, README, registro no `marketplace.json`). Oferece scaffoldar o próprio marketplace se não existir. |
| `criar-skill` | Scaffolda um SKILL.md com frontmatter válido, gatilhos concretos e corpo no padrão da casa. |
| `validar-plugin` | Valida marketplace e plugins via script determinístico (`validar.mjs`): manifestos, versões em sincronia, frontmatter, tamanho das descrições, comando com nome de skill, portabilidade de paths. |
| `versionar-plugin` | Bump semver dos pacotes Claude e Codex afetados, changelogs e checklist pós-merge. |

Para chamar uma skill, digite `/hefesto:criar-plugin`, `/hefesto:criar-skill`, `/hefesto:validar-plugin` ou `/hefesto:versionar-plugin`.

Mudou na 5.0.0: `validar-plugin` reprova comando com o nome de uma skill do mesmo plugin, também em plugins de fora. Leve para o `SKILL.md` o que só existe no comando e apague-o; se ele abre outro fluxo, troque o nome.

A partir da 4.1.0, a forja exige o plugin **iris**, declarado em `dependencies` no `plugin.json`: no Claude Code, instalar `hefesto` instala também a `iris`, e desativar a `iris` desativa a forja. `criar-plugin` usa `iris:delegar-agente` ao escrever agentes e `criar-skill` usa `iris:escrever-prompt` para calibrar corpo e `description`. No Codex, [a forja verifica a skill Iris na sessão](codex/plugins/hefesto/DEPENDENCIAS.md) antes de cada etapa dependente. A ausência bloqueia a etapa e não há instalação automática.

## Plugin bragir — voz, escrita e editorial

| Skill | O que faz |
|---|---|
| `escrever-como-autor` | Resolve `local_voz` no workspace e nos defaults. Depois procure `./perfil-de-voz.md`, `./voz/perfil-de-voz.md` e `./voice-profile.md` em conjunto. Se houver mais de um perfil preenchido, pergunte qual usar. Sem candidato, use o perfil pessoal `~/.claude/bragir/perfil-de-voz.md`. Descobre personas em `./personas/`. |
| `analisar-voz` | Analisa documentos de um autor e grava o perfil no `local_voz` resolvido pela mesma cadeia, até o perfil pessoal `~/.claude/bragir/perfil-de-voz.md`, nunca no plugin. Antes de sobrescrever, anuncia destino e nível e pede ok. |
| `revisar-naturalidade` | Revisa ritmo, clareza e fidelidade à voz em rascunhos, preservando fatos e incertezas. Integra a escrita de artigos e posts e pode ser chamada isoladamente. |
| `gerenciar-personas` | Cria, lista e edita personas de audiência em `./personas/` do projeto atual. |
| `planejar-agenda` | Planeja o ciclo do calendário editorial na cadência do projeto (padrão seg/qua/sex por 4 semanas), a partir de ideias e rascunhos do workspace. O replanejamento preserva o que já foi publicado, agendado ou aprovado. Sem a estrutura no cwd, PARA. |
| `analisar-metricas` | Analisa o CSV de métricas do workspace, ranqueia posts e gera relatório datado; propõe aprendizados para o perfil de voz. Só leitura no CSV. |
| `mapear-perfil-profissional` | Organiza experiências, realizações e evidências em um perfil profissional reutilizável. |
| `avaliar-vagas` | Compara requisitos das vagas com o perfil, identifica lacunas e recomenda quais candidaturas priorizar. |
| `revisar-linkedin` | Revisa título, resumo e experiências do LinkedIn de acordo com o posicionamento profissional desejado. |
| `curar-portfolio` | Avalia cases e portfólio por URL pela ótica de contratação e prioriza melhorias com evidências. |
| `preparar-candidatura` | Adapta currículo e mensagens à vaga com base em experiências comprovadas. |
| `direcionar-comunicacao-visual` | Traduz o posicionamento do autor em escolhas visuais para peças e materiais de comunicação. |

### Como usar

- "Escreve um post sobre X na minha voz" → aciona `escrever-como-autor`
- "Agora pensando no meu cliente X" → a skill procura `./personas/<nome>.md` no projeto. Se não existir, oferece criar.
- "Cria uma persona nova pra esse projeto" → aciona `gerenciar-personas`
- "Analisa esses artigos e posts e gera meu perfil de voz" → aciona `analisar-voz` (DOCX requer leitor compatível com o runtime)
- "Revisa a naturalidade desse rascunho, preservando minha voz" → aciona `revisar-naturalidade`

### Onde ficam as personas

Personas são **do projeto**, não do plugin. A skill procura nesta ordem no diretório atual:

1. `./personas/<nome>.md` (preferido — um arquivo por persona)
2. `./personas.md` (fallback — tudo num arquivo)

Se não existir, a skill se oferece pra criar via `gerenciar-personas`. Cada projeto tem suas próprias personas sem editar o plugin.

### Onde fica o perfil de voz

Mesma filosofia das personas. `escrever-como-autor` resolve o perfil nesta ordem:

1. Campo `local_voz` na seção `## Paths do workspace` do `CLAUDE.md` do projeto, se declarado.
2. Campo `local_voz` nos defaults do usuário (`~/.claude/bragir/defaults.md`), se você o configurou.
3. Procure em conjunto `./perfil-de-voz.md`, `./voz/perfil-de-voz.md` e `./voice-profile.md` (legado, só leitura). Se houver um perfil preenchido, use-o. Se houver mais de um, pergunte qual usar.
4. `~/.claude/bragir/perfil-de-voz.md`: perfil pessoal, default documentado, fora do plugin. Sobrevive à atualização e vale sem registro nos defaults.

Perfil que seja só scaffold (placeholders `<!-- -->`) conta como **ausente** e a cadeia segue para o próximo nível: um workspace recém-scaffoldado nunca escreve com perfil vazio.

`analisar-voz` grava no `local_voz` que a mesma cadeia resolve, até o nível 4: sem `local_voz` configurado nem perfil no projeto, o destino é o perfil pessoal. Antes de sobrescrever um perfil existente, a skill anuncia o destino e de qual nível ele veio e pede ok. Para criar o perfil de um projeto que ainda não tem nenhum, peça explicitamente: a skill grava em `./perfil-de-voz.md`. Ela não registra `local_voz` nos defaults, porque esse registro prevaleceria sobre o perfil de todo projeto sem `local_voz` no `CLAUDE.md`. O pacote não contém perfil de voz. Sem perfil preenchido, `escrever-como-autor` para e oferece `analisar-voz`; as skills de carreira entregam em tom neutro, com aviso. Em sessão de nuvem, `~/.claude` não persiste entre sessões; lá só o perfil no projeto sobrevive.

## Plugin mimyr — cursos e didática

| Skill | O que faz |
|---|---|
| `gerar-curso` | Orquestra um mini-curso completo em `./courses/<curso>/`: fontes, personas, diagnósticos, módulos, capítulos, revisão e SEO. |
| `gerar-modulo` | Gera um módulo (índice + capítulos) a partir de transcrições, docx e diagnósticos. |
| `escrever-capitulo` | Escreve ou reescreve uma página de capítulo na voz do autor, com exercícios e checagem rápida. |
| `revisar-capitulo` | Revisa um capítulo antes da publicação: voz, personas, estrutura, links, acessibilidade, SEO. |
| `analise-de-aula` | Cruza docx + transcrição de uma unidade e produz diagnóstico pedagógico em `./diagnostics/`. |

As skills operam sobre um **workspace de curso** (o repo mimyr é o canônico) e consomem o plugin `bragir` para voz e personas. O plugin também traz scripts Python (transcrição Whisper, extração de docx/áudio, checagens de acentos/SVG/SEO/a11y) com bootstrap de venv documentado — nada é instalado automaticamente. Detalhes em [plugins/mimyr/README.md](plugins/mimyr/README.md).

Até a v3.1 do marketplace, essas skills eram locais do repo mimyr; foram promovidas a plugin na v3.2.

## Plugin hestia — economia doméstica

| Skill / Command | O que faz |
|---|---|
| `orcamento` (skill) | O livro: despesas E receitas em CSVs mensais (`AAAA-MM.csv`, coluna `tipo`) em `Financas/hestia/orcamento/` no Google Drive + cadastro `recorrencias.csv`. Somas do mês e do cadastro por script determinístico (`resumo_mes.py`, `recorrencias.py`), sob golden test. BRL na tela, formato cru no arquivo, confirmação antes de toda escrita, zero conselho de investimento. |
| `analisar-gastos` (skill) | O entendimento: evolução por categoria, variações fora do padrão (média + desvio), recorrências × realidade — tudo por script determinístico (`scripts/gastos.py`), sob golden test. 100% leitura; descreve, não prescreve. |
| `/hestia:lancar` | Registra despesa ou receita (evita categorias duplicadas, confirma antes de gravar). |
| `/hestia:abrir-mes` | Lança recorrências em lote com confirmação única do efeito completo, journal e reconciliação. |
| `/hestia:recorrencias` | Gerencia contas fixas, assinaturas e parcelamentos. |
| `/hestia:status` | Receitas, despesas, saldo do mês, quebra por categoria e comprometido restante. |
| `/hestia:analisar` | Análise histórica dos gastos — só leitura. |
| `/hestia:fechar-mes` | Fechamento do mês com saldo e taxa de poupança — só leitura. |
| `mercado` (skill) | Registra notas de supermercado (foto/PDF/ditado) em `Financas/hestia/mercado/`, com catálogo vivo de produtos (`produtos.csv`) e lançamento no orçamento agrupado por categoria — agrupamento, conferência de extração e total da nota por scripts determinísticos (`extracao.py` e `nota.py`), sob teste. |
| `analisar-mercado` (skill) | Preço unitário por produto/marca ao longo do tempo, quantidades fora do padrão semanal, pesquisa de preço online sob demanda. 100% leitura. |
| `/hestia:nota` | Registra uma nota de mercado e oferece o lançamento agrupado. |
| `/hestia:catalogo` | Gerencia o catálogo de produtos. |
| `/hestia:preco` | Pesquisa preço online e compara com o que você pagou. |
| `investimentos` (skill) | Carteira em `Financas/hestia/investimentos/`: movimentos, posições por print da corretora (com snapshots), ativos e metas. Antes/depois das posições por script determinístico (`posicoes.py`), sob golden test. Guardrail explícito: educa/calcula/simula, opina só sob pedido e só entre classes — nunca recomenda ativo. |
| `analisar-investimentos` (skill) | Visão da carteira, proventos & rendimento, evolução, acompanhamento de metas e simulações em 3 cenários com premissas explícitas. |
| `/hestia:carteira` | Registra movimentos e atualiza posições. |
| `/hestia:meta` | Metas de investimento com planejamento de aporte. |
| `/hestia:simular` | Projeções e objetivos com juros compostos. |

As skills também podem ser digitadas, como `/hestia:<skill>`. Num `CLAUDE.md` ou num agente, cite a skill (`hestia:orcamento`): só você aciona os atalhos. Mudou na 2.0.0: `/hestia:mercado` e `/hestia:investimentos` agora registram; a análise está em `/hestia:analisar-mercado` e `/hestia:analisar-investimentos`.

Requer um conector do Google Drive ativo. Era o plugin `economia-domestica` (skill `budget`); quem tem dados no caminho antigo (`Financas/economia-domestica/budget/`) é lido por fallback com oferta de migração. Filosofia da fase atual: entender antes de controlar — sem metas/limites impostos; sugestões virão do histórico. Detalhes em [plugins/hestia/README.md](plugins/hestia/README.md).

## Plugin hermes — marketing de performance e criativos

Metodologia de marketing de performance e criativos (Fase 7 do megaplano), em forma de plugin; a
operação acoplada a dados e credenciais fica no workspace do consumidor.

| Skill | O que faz |
|---|---|
| `criativo-fluxo` | Fluxo de estúdio multi-agente via harness `criativo.mjs` (2 estágios): rotas visuais em rough → humano escolhe VENDO → candidatos em paralelo → seleção → composição → pre-flight → crítica adversarial fail-closed → pacote com rationale. |
| `direcao-de-arte` | Rotas e decisões estéticas ancoradas em referência, com princípios de design de estúdio. |
| `pesquisar-antes-de-criar` | Dossiê de público, concorrentes e comunidades com fontes, datas e limites da coleta. |
| `sugerir-criativos` | Portfólio de 5 conceitos (escalar vencedor · dor · resultado · prova social · não testado). |
| `validar-criativo` | Crítica adversarial avulsa (critérios A-Q: inclui PT-BR correto, legibilidade em thumbnail, completude da mensagem, voz da copy) — qualquer bloqueante = fail. |
| `evoluir-vencedor` | 3 variações controladas de um vencedor sustentado — 1 variável por variação. |
| `analisar-criativos` | Hook × framework × formato × tom vs performance + ângulos não testados. |
| `unit-economics` | Margens, CAC breakeven/alvo, ROAS alvo + cenários de verba — fonte canônica das réguas. |
| `pnl-mensal` | DRE simplificada do mês + CAC/ROAS reais vs régua. |
| `fadiga-criativa` | Fadiga (→ ITERATE) × fraqueza (→ KILL) com plano por anúncio. |
| `otimizar-verba` | Efficiency Score, realocação com a matemática à mostra, pacing. |
| `auditoria-de-estrutura` | Scorecard de 9 dimensões da estrutura da conta. |
| `auditoria-cro` | Auditoria CRO por modo (própria ou concorrente), celular a 390 px primeiro, checklist operacional de loja (margem por pedido, descontos, frete, prazo, site próprio) e estado do achado entre rodadas, com evidência e P1/P2/P3. |
| `analise-diaria` | Ritual diário de leitura do portfólio: 3 níveis, série dia-a-dia, réguas por lookup, veredito fechado. |
| `saude-do-funil` | Funil topo/meio/fundo com benchmark citado e gargalo nomeado. |
| `sintese-semanal` | Fecha o briefing semanal: 3 ações ranqueadas com número-prova e próximo passo. |
| `diagnostico-site-funil` | SITE ou ANÚNCIO? Comportamento × custo × registry × ledger, veredito por destino + AOV. |
| `analisar-produto` | Algum eixo do perfil decide a venda? Teste de proporções com controle de confusão, junção de nomes, blocos Produzir/Investir/Rever, lacunas de portfólio e candidatas a re-estética. |
| `regua-decisao` | Fonte única da árvore pausar / manter / escalar / reverter degrau, por script, com pisos de gasto, janela mínima de 7 dias e lucro do período ao lado do veredito. |

4 agents de papel fixo (`diretor-de-arte` fable, `produtor-de-criativo`, `validador-de-criativo`,
`mecanico-de-criativo`) com tiering por step whitelisted em código, no padrão odin/mimyr. Sem
dependência do bragir (voz da marca ≠ voz pessoal — deliberado). Detalhes em
[plugins/hermes/README.md](plugins/hermes/README.md).

## Plugin odin

**O plugin É o double diamond** — cada fase é uma skill; desafios (design challenges) documentados em `docs/desafios/` do projeto. Pro usuário, tudo é apresentado como uma jornada de 5 etapas (Descobrir · Definir · Explorar e especificar · Entregar · Acompanhar e aprender) roteada pelo `/odin:desafio`.

Até a v1.x o vocabulário era 'missão' (`/missao`, `docs/missoes/`). O `/odin:desafio` detecta `docs/missoes/` legado e oferece migrar.

Desde a v2.1, desafio novo passa por uma **régua de proporcionalidade**: a IA classifica o tamanho (risco, reversibilidade, urgência, pessoas afetadas, evidência disponível) e oferece o tier — `expresso` (uma conversa fecha problema, placar e hipóteses) ou `completo` (as 4 fases com gate em cada uma). O dono escolhe; o expresso não corta os invariantes (régua fixada, critério de sucesso e abandono, evidência antes de "validado").

| Skill | O que faz |
|---|---|
| `descobrir` | Diamante 1 · DISCOVER: levanta evidência antes de opinião, mapeia o problema sem dossiê ainda. |
| `definir` | Diamante 1 · DEFINE: fecha problema, placar e hipóteses a partir das descobertas. |
| `desenvolver` | Diamante 2 · DEVELOP: ranqueia alavancas (aprendizado × reversibilidade) e fecha o plano da rodada. |
| `entregar` | Diamante 2 · DELIVER: leva a entrega do plano — software ou não (dashboard, prompt, documento, processo, experimento) — até SPEC, execução validada e PR/publicação; retoma entrega interrompida sem duplicar trabalho. |
| `dev-loop` | Diamante 2 · DELIVER (execução): roda o harness operário × arquiteto até a spec ficar verde. |
| `acompanhar` | Cadência transversal: re-mede o placar e força perseverar/pivotar/encerrar. |

Odin 3.0.0 (Codex 1.0.0) prepara um contrato obrigatório de qualidade na SPEC, com comandos,
inventário e revisão independente por regra. SPECs anteriores devem ser completadas e executadas
em run novo.

Se a pergunta sobre o progresso de um desafio não acionar o Odin, indique o desafio e comece a mensagem com `/odin:acompanhar` no Claude Code ou `$odin:acompanhar` no Codex. Para criar um painel, peça o modo Solo com `/odin:entregar` ou `$odin:entregar`. Consultas sobre uma issue ou entrega isolada dispensam o Odin.

<details>
<summary>Orientação opcional para escolher a skill do Odin no Claude Code</summary>

Para aplicar a orientação, acrescente o bloco ao `CLAUDE.md` do seu projeto, preservando as instruções existentes. A instalação do plugin não altera esse arquivo. Use o bloco apenas se o projeto tratar dashboards como entregas em Solo.

```md
## Decisão por pedido no Odin

Confira primeiro o objeto do pedido. A primeira regra aplicável encerra a seleção.

- Construir um dashboard ou painel de indicadores tem prioridade absoluta sobre qualquer pedido de dev-loop, mesmo com SPEC. A única entrada permitida nesse caso é `odin:entregar`. Antes de chamar qualquer ferramenta, escreva “Dashboard em Solo” na primeira linha da resposta. Em seguida abra essa skill e ignore o modo incompatível. É proibido abrir a skill do Loop para decidir isso.
- Se o usuário forneceu o trecho a revisar na própria mensagem, devolva o texto corrigido ali mesmo. Encerre sem abrir arquivos, pedir localização ou chamar skills.
- Consulta de issue, estado de uma entrega isolada, revisão de texto ou apresentação e conversa sobre workshop ficam fora do Odin, inclusive se mencionarem missão ou experimento. Use as ferramentas de leitura do projeto. Busque a fonte local e leia os dados antes de dizer que faltam informações. Responda com o que encontrou.
- Planejar ou escrever apenas a SPEC pede `odin:entregar`. Pare no planejamento.
- Só para executar software, um pedido de Loop, inclusive por perfil de custo, pede `odin:dev-loop`. Localize e leia a SPEC e o Log no projeto antes de avaliar as aprovações. Pare se faltar a SPEC aprovada ou a autorização de custo. Diga qual falta.
- Para situar a fase atual, mesmo sem nome, medir avanço de uma missão ou desafio, fazer o balanço de encerramento ou avaliar o efeito de um teste já realizado, comece por `odin:acompanhar`.

Nos demais casos siga o fluxo habitual.

Quando uma regra indicar uma skill, invoque-a pela ferramenta Skill com o nome completo indicado antes de consultar outros arquivos.
```

</details>

Documentação completa em [plugins/odin/README.md](plugins/odin/README.md).

A partir da 2.6.0, o odin exige o plugin **iris**, declarado em `dependencies` no `plugin.json`: no Claude Code, instalar `odin` instala também a `iris`, e desativar a `iris` desativa o odin. O planner da SPEC monta o brief do arquiteto com `iris:delegar-agente`. No Codex, a etapa de autoria verifica a disponibilidade real da skill Iris na sessão e bloqueia se ela estiver ausente, sem instalação automática. A distribuição Codex tem ainda as entradas nativas `desafio` e `defaults`; veja [o contrato de dependência](codex/plugins/odin/DEPENDENCIAS.md).

## Plugin titbits — game design e produção

TitBits inclui `planejar-prototipo` para experimentos de design e `preparar-lancamento` para prontidão/distribuição/recuperação. Hooks consultivos exigem ativação explícita por jogo; métodos públicos e dados privados permanecem separados.

O [TitBits](plugins/titbits/README.md) orienta a abertura de jogos, o primeiro marco e o GDD visual. As tarefas podem ficar no projeto ou em issues mediante autorização. Cada jogo é autossuficiente; acervo e integração de memória são opcionais.

## Plugin higeia — diagnóstico local

| Skill | O que faz |
|---|---|
| `auditar-ambiente-ia` | Compara a origem, o escopo e os gatilhos de skills, comandos e agentes em um ou mais projetos, mostra quem esconde quem e indica onde corrigir ou reverter a configuração. |
| `revisar-residuos-ia` | Inventaria branches, worktrees, rascunhos antigos e resíduos de execuções, e arquiva worktrees inativas com prova de merge ou de cópia remota. |
| `limpar-computador` | Mede o espaço no Mac e limpa caches de Chrome, Claude e Slack com prévia e medição após reabertura. |
| `limpar-desenvolvimento` | Mede caches, simuladores e ambientes do uv no macOS, limpa módulos recompiláveis do Clang e retira simuladores iOS selecionados, com verificação do espaço livre. |

Com o marketplace registrado, instale com `codex plugin add higeia@hefesto` no Codex ou `/plugin install higeia@hefesto` no Claude Code. Em uma nova sessão no Mac, peça:

> Higeia, rode um diagnóstico somente em leitura neste Mac. Mostre os caches de desenvolvimento, os simuladores e os ambientes de IA. Informe o potencial de limpeza por categoria e no total em GB e percentual do disco. Indique quais itens dependem de confirmação.

Peça “prepare o arquivamento da worktree desta branch” para conferir o merge na base remota e a recuperação do trabalho.

[Escopo do diagnóstico e dependências](plugins/higeia/README.md).

## Plugin iris — prompts adequados ao modelo de destino

| Skill | O que faz |
|---|---|
| `escrever-prompt` | Escreve, melhora ou encurta um prompt para o modelo de destino (Claude, GPT/Codex, Gemini ou desconhecido), separando texto de configuração e citando a orientação oficial usada. |
| `delegar-agente` | Monta brief de subagente, definição de agente ou prompt de continuidade para outra sessão, ajustado ao modelo que vai executar. |

Orientações datadas, com fontes e procedimento de atualização: [plugins/iris/README.md](plugins/iris/README.md).

## Desenvolvimento local

    git clone git@github.com:sallzzbr/hefesto-publico.git
    # No Claude Code, adicione pelo caminho absoluto do clone (ajuste ao seu OS):
    /plugin marketplace add /caminho/para/hefesto-publico

### Verificação

    npm run validar            # validador de marketplace/plugins
    npm test                   # as suítes node (todo plugin com tests/) + as pytest
    npm run cobertura:hestia   # piso de cobertura dos scripts que mexem com dinheiro
    npm --prefix codex test    # distribuição, sincronização e contratos nativos
    npm run mutation           # validador e régua de decisão do Hermes

O CI também executa duas buscas de termos proibidos. O fluxo pode aproveitar testes já aprovados
para a mesma árvore e base ou dispensar etapas caras em mudanças de documentação interna.
A publicação continua exigindo CI verde na master. Consulte [AGENTS.md](AGENTS.md) para
pré-requisitos e detalhes das verificações.

## Estrutura

    hefesto/                               # raiz = marketplace
    ├── .agents/                           # catálogo de entrada do Codex
    ├── scripts/                           # manutenção e testes
    ├── .claude-plugin/
    │   └── marketplace.json               # manifesto do marketplace
    ├── plugins/
    │   ├── hefesto/                       # criação, validação e versionamento
    │   ├── bragir/                        # voz, escrita, editorial e carreira
    │   ├── mimyr/                         # cursos e didática
    │   ├── hestia/                        # economia doméstica
    │   ├── hermes/                        # marketing e criativos
    │   ├── higeia/                        # diagnóstico local
    │   ├── iris/                          # prompts e delegação
    │   ├── titbits/                       # game design e produção
    │   └── odin/                          # double diamond de desafios
    ├── codex/                             # distribuição nativa e recursos sincronizados
    ├── AGENTS.md                          # contrato de manutenção do repo (IAs e humanos)
    ├── CLAUDE.md                          # importa o AGENTS.md para o Claude Code
    └── README.md

## Atualizar

### Claude Code

Atualize o catálogo com `/plugin marketplace update hefesto`. Em instalação antiga, confira
se `iris@hefesto` está instalada e habilitada antes de atualizar a forja ou o Odin. Se
estiver ausente, execute `/plugin install iris@hefesto`. Depois, no terminal, rode
`claude plugin update odin@hefesto`, `claude plugin update hefesto@hefesto` e o mesmo comando
para cada outro plugin instalado que deseja atualizar. A Iris não sobe junto com a forja e o
Odin: atualize-a com `claude plugin update iris@hefesto`. Abra uma nova sessão e confira as
versões em `/plugin`.

### Codex

Antes de atualizar o Hefesto com Odin instalado, [confira se há um Loop pendente e siga o procedimento de recuperação se necessário](codex/README.md#atualizar-o-odin-com-um-loop-em-andamento).

Confira com `codex plugin marketplace list` se o Hefesto aponta para o remoto e ref
esperados. Rode `codex plugin marketplace upgrade` para atualizar fontes Git. Se o
marketplace aponta para um checkout local, atualize esse checkout ou registre a fonte Git
da seção de instalação. Confira a versão do plugin instalada, atualize-o no gerenciador
se necessário e abra uma nova sessão.

Hefesto e Odin precisam da Iris, e o Codex não a instala sozinho. Em instalação antiga, confira
com `codex plugin list --marketplace hefesto` se ela aparece. Se faltar, rode
`codex plugin add iris@hefesto` antes de abrir a nova sessão.

No Claude e no Codex, faça um smoke de uma skill instalada na sessão nova. Para Odin,
confira a versão carregada e a revisão do harness pelo preflight de instalação documentado
em `dev-loop` antes de iniciar uma execução.

## Desenvolvimento e espelho

Para os testes locais use Python 3.10 ou superior e as dependências de cada pacote.

O desenvolvimento acontece num repositório privado (histórico completo e documentação interna em `docs/`, com especificações em `superpowers/` e planos também em `plans/`). O repositório público
[`sallzzbr/hefesto-publico`](https://github.com/sallzzbr/hefesto-publico) é o
**espelho publicado** do marketplace — gerado a cada release por snapshot sanitizado
do commit taggeado, via script de publicação do repo privado. Cada versão tem uma
Release com as notas dos CHANGELOGs dos plugins. Issues e sugestões são bem-vindas
no espelho; PRs diretos não são aceitos lá (o espelho é regenerado a cada versão).

---

<!-- Para IAs: antes de fazer qualquer manutenção neste repo (adicionar skill,
editar SKILL.md, bump de versão, refatoração), leia AGENTS.md. Ele contém as
regras de layout, convenções de nomenclatura, como evitar paths hard-coded e
o contrato entre skills. -->
