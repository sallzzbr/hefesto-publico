# hermes

> Paths de workspace citados neste README resolvem pela regra única do plugin
> (`skills/criativo-fluxo/references/defaults.md`); os literais abaixo são ilustrativos do
> default, não hardcode.

Marketing de performance e criativos para e-commerce: o **fluxo de estúdio** de produção de
criativos (multi-agente, com aprovação visual humana e crítica adversarial) + as
metodologias analíticas (unit economics, fadiga
criativa, verba, auditoria de conta e de site).

O diagnóstico da
geração criativa (validador que nunca reprovava, geração de amostra única, invariantes de
prosa furados) virou um harness no padrão odin/mimyr, e os 23 commands do workspace foram
classificados — a metodologia generalizável mora aqui; a operação acoplada a dados fica no
workspace.

## Comece aqui

Na raiz de um **novo** projeto, substitua `<pacote>` pelo diretório do Hermes (no Codex, a pasta `shared` do pacote). Use Python 3.10 ou superior. Execute apenas os passos que deseja autorizar.

```sh
python3 "<pacote>/scripts/iniciar_workspace.py" --dry-run
python3 "<pacote>/scripts/iniciar_workspace.py"
python3 -m venv .venv
.venv/bin/python -m pip install -r "<pacote>/scripts/requirements.txt"
```

No Windows use o Python de `.venv/Scripts/`. O início preserva arquivos existentes e cria o layout convencional. Para um projeto com caminhos personalizados, use os templates apenas como referência e passe os diretórios resolvidos ao verificador. Preencha o perfil, revise `defaults.md` e transfira somente regras aprovadas para a configuração do workspace. Forneça princípios criativos, tom de voz e identidade visual conforme o [workspace mínimo](skills/criativo-fluxo/references/workspace-minimo.md).

```sh
.venv/bin/python "<pacote>/scripts/verificar_workspace.py" --capability texto
.venv/bin/python scripts/compor_texto.py exemplo.png --titulo "Uma ideia"
.venv/bin/python scripts/validar_criativo.py exemplo.png --texto-esperado "Uma ideia" --log-render exemplo.png.json
```

O pré-voo só inspeciona arquivos e sinais locais. Informe `--catalogo` com o catálogo resolvido, `--conector-disponivel` após verificar o conector na sessão e `--variavel-imagem` com o **nome** da variável do provedor. Os avisos não comprovam autorização. Sem conector use CSV ou colagem com fonte e período. Dados ausentes ficam `unknown`.

O compositor cria a pasta de destino e só regrava uma peça existente com `--sobrescrever`, imagem e log juntos. O manifesto do kit já declara essa opção, que o fluxo criativo usa para corrigir e refazer. Projeto criado com um kit antigo não tem nenhum dos dois: guarde o que você mudou em `scripts/compor_texto.py`, apague só esse arquivo, rode o início de novo e copie para a entrada dele no manifesto o `sobrescrever` e o `logRender` do modelo (`templates/manifesto-scripts.json`). O compositor só muda título e formato, então defeito visual apontado na crítica termina em `escalado` até o script ganhar uma opção para corrigi-lo. O exemplo mede dimensões, área central segura, contraste em fundo uniforme e fidelidade por log e recomposição do título. Confira glifos e legibilidade visualmente. Para foto ou comparação com baseline exige revisão por outra via. Saídas 0, 1 e 2 indicam sucesso técnico, reprovação e erro de operação. Nenhuma etapa compra mídia ou instala automaticamente.

## Configuração do workspace

O plugin não carrega dado de nenhum negócio. O workspace do consumidor declara:

- **Perfil do negócio** (`perfil-do-negocio.md`, path por `local_perfil`): moeda, segmentos permitidos, eixos de
  análise e demais campos; formato e validação em `references/perfil-do-negocio.md`, conferido pelo
  preflight `scripts/verificar_workspace.py`.
- **Manifesto de scripts** (`manifesto-scripts.json`, path por `local_manifesto`): obrigatório para o
  `criativo-fluxo`; o preflight reprova sem ele.
- **Heurísticas da régua** (pisos, janelas, intervalos): seção `## Réguas de decisão` do CLAUDE.md ou
  defaults; a origem de cada regra está em `references/regras-origem.md`.
- **Conectores** por categoria (plataforma de anúncios, ledger, analytics): `CONNECTORS.md` e os
  adaptadores em `references/adaptadores/`. As skills não nomeiam tool de fornecedor.

## Skills

### Fluxo criativo (estúdio)

| Skill | O que faz |
|---|---|
| `criativo-fluxo` | Orquestra o fluxo completo em 2 estágios via **harness** `criativo.mjs`, abrindo pelo **Portão 1 de ideia** (texto puro, bloqueante — nenhuma imagem antes do OK humano na ficha) → rotas visuais com roughs (humano escolhe VENDO) → candidatos em paralelo → seleção → composição → pre-flight → crítica adversarial fail-closed → pacote com rationale |
| `pesquisar-antes-de-criar` | Dossiê do segmento antes de qualquer ideia: público, concorrentes e comunidades, pesquisados em paralelo pelo agente `pesquisador`, cada achado com fonte, data e força; a conversa principal coleta antes os números da conta e a biblioteca de anúncios; vale 60 dias e trava `sugerir-criativos`, `direcao-de-arte` e o Portão 1 |
| `direcao-de-arte` | Rotas e decisões estéticas ancoradas em referência, com os princípios de design de estúdio (hierarquia, contraste, 1 mensagem, squint test) |
| `sugerir-criativos` | Portfólio de 5 conceitos (escalar vencedor · dor · resultado · prova social · não testado) com hipótese, arte, copy e critério de teste |
| `validar-criativo` | Crítica adversarial avulsa: pre-flight determinístico + critérios A-Q — acabamento (texto PT-BR correto, legibilidade em thumbnail, mensagem completa, voz da copy) e ideia (6 testes pós-render + headline) — qualquer bloqueante = fail |
| `evoluir-vencedor` | 3 variações controladas de um vencedor sustentado — 1 variável por variação |
| `analisar-criativos` | Disseca anúncios rodando por hook × framework × formato × tom vs performance; lista ângulos não testados |

### Analíticas

| Skill | O que faz |
|---|---|
| `unit-economics` | Margens, CAC breakeven/alvo, ROAS alvo + cenários de verba — a **fonte canônica das réguas** (as demais skills fazem lookup daqui, nunca usam número de memória) |
| `pnl-mensal` | DRE simplificada do mês + CAC/ROAS reais confrontados com a régua |
| `analisar-produto` | Algum eixo do perfil do negócio decide a venda? Teste estatístico com controle de confusão, junção de nomes, blocos Produzir/Investir/Rever, lacunas de portfólio e candidatas a re-estética (script Node, sem PII) |
| `regua-decisao` | Fonte única da árvore pausar / manter / escalar / reverter degrau, calculada por script (Node, sem dependências): pisos de gasto com papel, janela mínima de 7 dias, réguas por lookup e lucro do período com lucro por real investido |
| `fadiga-criativa` | Fadiga (audience-side → ITERATE) × fraqueza (concept-side → KILL), com as 3 condições operacionais e plano por anúncio |
| `otimizar-verba` | Efficiency Score por campanha, plano de realocação com a matemática à mostra, pacing do mês |
| `auditoria-de-estrutura` | Scorecard de 9 dimensões da ESTRUTURA da conta (não performance) |
| `auditoria-cro` | Auditoria CRO por modo (`proprio` ou `concorrente`), celular a 390 px primeiro, checklist operacional de loja (margem por pedido, descontos, frete, prazo, site próprio) e estado do achado entre rodadas, com evidência, P1/P2/P3 e CONFIGURÁVEL × TRAVADO |

### Rituais (promovidas do workspace na Fase 8)

| Skill | O que faz |
|---|---|
| `analise-diaria` | Ritual diário de leitura: portfólio ativo nos 3 níveis, série dia-a-dia, réguas por lookup, veredito fechado MANTER/OBSERVAR/RÉGUA ATINGIDA e alertas de fadiga/pacing |
| `saude-do-funil` | Fase de funil do briefing: topo/meio/fundo com benchmark citado ao lado de cada número e o gargalo nomeado |
| `sintese-semanal` | Fecha o briefing: exatamente 3 ações ranqueadas por impacto, cada uma com número-prova e próximo passo concreto |
| `diagnostico-site-funil` | "O problema é o SITE ou o ANÚNCIO?" — comportamento (GA4) × custo (Meta) × registry × ledger, veredito por destino + alavancas de AOV |

## Agents (papéis fixos do harness)

| Agent | Modelo (piso) | Papel |
|---|---|---|
| `diretor-de-arte` | opus (promovido a **fable** por default) | Briefing interrogado, prancheta, rotas |
| `produtor-de-criativo` | sonnet | Portão de rota, geração de candidatos, correção pela tabela |
| `validador-de-criativo` | opus | Seleção, crítica adversarial (critérios A-Q: acabamento + semântica), confirmação de findings |
| `mecanico-de-criativo` | haiku | Roughs, composição, pre-flight, pacote (steps whitelisted em código) |
| `pesquisador` | sonnet | Uma frente de pesquisa por despacho (público, concorrentes, comunidades), com fonte em cada achado; só lê o workspace e a web pública, sem conector nem terminal |

Roughs e produção não têm retry nem fallback automático após falha: o fluxo preserva
resultados parciais e exige reconciliação antes de outra tentativa.

Tiering por step com whitelist em código, fallbacks com desliga-pelo-run e relatório de
modelos efetivos — padrão das Fases 5 (odin 2.3.x) e 6 (mimyr 1.1.0). Defaults do usuário em
`~/.claude/hermes/defaults.md` (contrato em `skills/criativo-fluxo/references/defaults.md`).

## Contrato de workspace

As skills operam sobre um workspace de marketing (a estrutura de pastas abaixo é
a convenção de referência), relativo ao cwd: `branding/` (princípios, arquétipos, tom de voz),
`contexto/identidade-visual.md`, `marketing/criativos/{briefs,base,renders}/`,
`marketing/referencias/banco-visual/`, `marketing/registry/` (`criativos/` e, para as análises,
`anuncios/`, `conjuntos/` e `campanhas/`, no formato de `templates/registry.md`),
`marketing/producao/pacotes-aprovacao/`, `scripts/` (Pillow: `gerar_imagem.py`,
`compor_*.py`, `validar_criativo.py`) com `.venv`.

**O plugin inclui scripts de referência sem dados de negócio, credenciais ou IDs de conta** — chaves de API de
imagem, MCP de ads, registry e `.venv` são do workspace. Commands operacionais acoplados
(subida de campanha, importação financeira, registro de anúncio, rituais diários) ficam no
workspace.

## Dependências

- **bragir: NENHUMA — deliberado.** O megaplano previa `hermes → bragir (copy)`, mas o
  workspace de marketing proíbe a voz pessoal do fundador na copy da marca: a voz é da marca
  (`branding/tom-de-voz-aplicado.md`), validada pelo critério `voz_da_marca` do validador —
  não pelas skills de voz pessoal do bragir.
- Tool **Workflow** (Claude Code) para o harness; sem ela, a skill `criativo-fluxo` degrada
  pro fallback sequencial documentado.

## Testes

`plugins/hermes/tests/` — contratos do harness (whitelist de steps, invariantes em código,
pisos de modelo/effort, critérios do validador) e das skills (frontmatter, portabilidade,
réguas por lookup, versões sincronizadas). Rodar: `python3 -m pytest plugins/hermes/tests/`.

## Custo por pedido e avaliação de verba

[Unit economics](skills/unit-economics/) inclui a conferência local da conta com Python 3.10 ou superior, sem dependências externas. A [análise diária](skills/analise-diaria/) separa pedidos pagos externos de compras atribuídas. A [régua](skills/regua-decisao/) recebe o prazo adicional e o piso de reversão sem venda de cada projeto. Nenhum desses cálculos executa mudanças de verba.

### Retomada da análise diária

O [ritual diário](skills/analise-diaria/references/ritual.md) usa Python 3.10+ com dados de fuso IANA. Mantém relatórios datados por execução, propostas no Histórico e um registro auxiliar em `.hermes-diaria/` na base de marketing. Preserve esse diretório com o projeto. Uma nova tentativa pode completar gravações interrompidas. Revisões preservam as anteriores. A coordenação entre processos é local à base compartilhada. Snapshot fica separado.
