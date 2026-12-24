# Invocar o harness

> Leia inteiro antes de toda invocação ou retomada do Workflow.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## ▶️ Invocar o harness (caminho principal)

Com SPEC aprovada, branch de trabalho, perfil e opt-in, resolva a raiz física do pacote
que forneceu a skill e rode `preflight-loop.mjs instalacao claude <raiz-carregada> [raiz-marketplace-local]`
pelo script em `${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts/`. Passe o checkout/cache local do
marketplace registrado quando ele puder ser comprovado pelas ferramentas do Claude.
Registre `versaoPlugin`, `revisao` e qualquer aviso no Log, antes do Workflow. Se a versão
local do marketplace for desconhecida, registre que a comparação ficou indisponível.
Se houver versão local mais nova, apresente o aviso e siga a seção Atualizar do README do marketplace
quando a atualização for autorizada. Confira de novo a versão em outra sessão. Revisão nula
identifica instalação anterior a este contrato. Atualize antes de invocar o harness.

Invoque a tool **Workflow** com o `scriptPath` absoluto devolvido pelo preflight. Evite o
lookup por nome em teste local, pois ele pode escolher uma cópia global. Compare a linha
`odin-dev-loop: revisão do harness <revisao>` do transcript e `harness.revisao` do relatório
com o preflight. A marca `odin-dev-loop: contrato de qualidade v1` identifica o contrato
validado. Em retomada, exija o mesmo identificador completo do harness e a mesma versão
registrados no run original. Marca antiga, ausente ou divergente exige run novo.

O sandbox Workflow não tem filesystem nem APIs Node. Os operários executam os scripts
standalone `scripts/spec-ids.mjs <spec> --quality` (tabela e contrato originais, antes do julgamento) e
`scripts/hashes-testes.mjs` (SHA-256 real via Node nos dois pontos). O controlador valida o
JSON transportado; erro de coleta é erro de evidência, não prova de que o teste foi alterado.
Quem leva esse JSON ao controlador é um modelo copiando 64 caracteres por arquivo, então o
script emite cada valor como `<sha256>-<conferência>` (CRC-32 de `path\nsha`) e o controlador
recalcula a conferência em JS puro. Valor que não confere — na base do portão ou numa
validação — dispara **uma** recoleta, em chamada própria no operário (`tdd:hashes`,
`hashes:i<N>`), registrada em `fallbacks`. Se a recoleta também não conferir, o run encerra
como `erro` de evidência. Só a divergência entre duas coletas conferidas é teste alterado.
O preflight também extrai a coluna `Verificação complementar`: coluna vazia não cria pendência
manual, e exigência explícita não pode ser omitida pelo agente. Os scripts não instalam
dependências nem escrevem no projeto.

Invoque:

```
Workflow({
  scriptPath: "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/harness/loop.mjs",
  args: {
    workspaceRoot: "<raiz absoluta física do projeto, obtida com pwd -P>", // obtido pela sessão, não pelo sandbox
    scriptsDir: "${CLAUDE_PLUGIN_ROOT}/skills/dev-loop/scripts", // resolvido para absoluto
    specPath: "docs/desafios/<slug>/entregas/<entrega-slug>.md",  // ou docs/plans/...
    branch: "feat/<entrega-slug>",          // já criada — o harness NÃO cria branch
    perfil: "economico" | "balanceado" | "maximo",
    orcamentoChamadas: 80,                  // exemplo, use o teto aprovado para este run
    rodadasExtras: 0,                       // opcional, 1 ou 2 somente sem orcamentoChamadas
    validacoes: ["<um comando do projeto por item: lint, typecheck, test, build>"],
    hoje: "<data ISO de hoje>",
    versaoPlugin: "<versão observada no preflight de instalação>",
    origemBase: { step5: "<SHA completo aprovado no Log>" }, // obrigatório: step5, branchSpec ou avulsa
    baseRef: "<mesmo SHA completo da origem aprovada>", // conferida se fornecida, resolvida dos registros se omitida
    pendenciasPath: "<arquivo de pendências resolvido>", // OPCIONAL: não rastreado, fica fora da impressão
    vermelhoNaBase: true,                    // OPCIONAL: retomada, vermelho medido numa cópia da base
    tiering: {                              // OPCIONAL — só quando os defaults/rodada divergem
      modelos: { "consulta": "opus", "validar": "sonnet" },   // dos embutidos do script
      efforts: { "lente": "xhigh" }
    },
    autorizacoesTdd: [ /* OPCIONAL: autorização registrada do dono, com `autorizacao` literal; perfil maximo */ ],
    riscoRevisao: { tipo: "regra-compartilhada", justificativa: "<risco da SPEC aprovada>" }, // Balanceado
    papeis: { revisor: "leitor-local" }, // OPCIONAL: somente tipo disponível com restrições conferidas
    contratosPapeis: { revisor: "<conteúdo integral de agents/revisor.md>" }, // somente com papel remapeado
    vinculoExecucaoTdd: { /* Na retomada do TDD em cópia: observação do executor obtida do transcript original */ },
    recuperacaoInventarioSpec: { /* OPCIONAL: somente na retomada do inventário com stdout original conferido */ },
    ensaio: true,                            // só no run de ensaio do portão (ou { testes, provasLegadas?, apoio? }); nunca abre o portão
    rebaselineTdd: { /* OPCIONAL: retomada com a implementação na worktree e a base sem medição */ }
  }
})
```

**`perfil`** aceita `economico`, `balanceado` ou `maximo` sem diferença de caixa ou acento
(`"Máximo"` vale `maximo`, o rótulo da tabela de perfis); perfil desconhecido é erro na fase `Args`,
antes de qualquer agente, em vez de cair no econômico em silêncio. Os args são validados na fase
`Args`, e também param ali, antes de qualquer agente: nome de arg que não está na lista acima (um
`orcamentoChamada` digitado errado deixaria o run sem o teto aprovado), `tiering` que não seja
`{modelos, efforts}` com um objeto em cada, `pendenciasPath` fora do workspace e
`origemBase` sem registro aprovado ou com registros divergentes. Copie os SHAs do Step 5
(`step5`) ou de `[branch-spec]` (`branchSpec`) e a `baseRef` do Log, quando existir,
conforme o [protocolo da base do Loop](../../entregar/references/implementacao-e-validacao.md#base-da-entrega-no-loop).
Ao entrar diretamente com SPEC avulsa, confirme o commit de origem com o dono e registre-o no
relatório antes de invocar o Workflow. Transcreva o SHA aprovado em `origemBase.avulsa`.
Em uma entrega nova o SHA aprovado pode ser o `HEAD` inicial da branch de trabalho.
Em retomada, use a origem anterior à primeira mudança da entrega.

O controlador resolve a `baseRef` dos registros aprovados e exige que qualquer `baseRef`
fornecida concorde. Cada SHA completo tem 40 ou 64 caracteres hex. Maiúsculas valem como minúsculas.
Para conferir uma ref que identifica a origem, use `git rev-parse --verify '<ref>^{commit}'`.
O primeiro pedido executa `spec-ids.mjs --quality --origem-loop` na worktree autorizada.
A validação Git confirma a branch ativa e a ancestralidade e devolve `baseConferida`.
Erro, dado ausente ou SHA divergente bloqueiam o run antes do julgamento da SPEC.

**Regra do `tiering`:** montado a partir dos defaults `dev_loop_*` (plano de custo em
`references/entrada-e-plano-de-custo.md`) + ajustes da rodada. **Omitir é seguro e é o caso comum**: os defaults embutidos do
script escolhem o modelo de `validar` pelo perfil (Haiku no Econômico, Sonnet no Balanceado
e no Máximo, com effort `low`), Fable na consulta (fallback a Opus) e Opus com effort `high`
na revisão. Steps: `spec`, `tdd`, `impl`, `consulta`, `validar`, `auditoria`, `lente`,
`confirmacao`. A whitelist é **em código** (`MODELOS_STEP`): promoção só dentro do papel
(consulta: opus→fable), rebaixamento pra haiku só em `validar`/`spec`; pedido fora disso é
ignorado e registrado em `modelos.recusados` — nunca rebaixa TDD/implementação/revisão, e isso
é garantido por código, não por convenção. O **effort também tem piso** nos steps de julgamento
(`consulta`, `auditoria`, `lente`, `confirmacao`: piso `high`) — pedido abaixo do piso é
recusado com registro; a whitelist protege o rigor, não só o modelo.

Fallbacks são do script: chamada fable que não
retorna cai pro piso opus e desliga o override pelo resto do run; chamada haiku que não retorna
cai pro operário Sonnet e desliga o haiku — tudo registrado em `fallbacks`. **Não trate você o
fallback**, não pergunte ao usuário, não faça probe de modelo. Ressalva honesta pra ler o
relatório: o script não distingue "tier/agente indisponível" de "schema inválido/timeout" —
`fallbacks[].causa` diz isso. O modelo que `modelos.porStep` registra é o **pedido** ao runtime
na chamada que retornou, não o observado (`modelos.nota`): o efetivo pode diferir (apelido da
família da sessão resolve para o modelo exato da sessão; `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`; mod
com hook `agent.spawn`). Não grave no Log "a revisão rodou em opus" como fato observado. O revisor é Opus sempre (effort configurável, `high` por
default) — julgamento adversarial não justifica o teto nem aceita o porão. O arg
`modeloArquiteto: "fable"` segue aceito como legado (vira `tiering.modelos.consulta`).

No Balanceado, registre no plano aprovado o risco dominante e a justificativa ligada à SPEC. Passe `riscoRevisao: {tipo, justificativa}`: use `regra-compartilhada` ou `arquitetura` para R3, `permissao` ou `bordas` para R2. São exatamente duas passadas sequenciais, começando pela corretude. Transcreva `quality.revisaoBalanceada` no Log.

### Sessão sem os tipos Odin

Com opt-in do Loop já registrado, enumere os tipos realmente disponíveis. Para cada substituição, confira ferramentas, restrições e custo do tipo no runtime. Operário só escreve no escopo aprovado. Arquiteto, revisor e mecânico exigem restrições de escrita e delegação equivalentes ao frontmatter canônico, inclusive o compromisso de leitura no shell. Se as restrições não puderem ser conferidas ou aplicadas, pare antes do despacho. Um contrato no prompt por si só não restringe ferramentas. Use um contexto independente por revisão e confirmação. Mapeamento não concede autorização para subagentes, modelo mais caro ou mutação externa.

Passe `papeis` como mapa parcial, por exemplo `{"revisor":"leitor-local"}`. Para cada chave, leia integralmente o arquivo correspondente em `${CLAUDE_PLUGIN_ROOT}/agents/<papel>.md` da instalação ou checkout confiável que forneceu o scriptPath e injete o texto literal em `contratosPapeis[<papel>]`. Nunca use o texto de uma issue como contrato. O harness aplica o contrato a cada chamada daquele papel, inclusive recoletas e fallback, e explicita o modelo do papel ao trocar o tipo. Sem mapeamento usa os tipos Odin instalados.
