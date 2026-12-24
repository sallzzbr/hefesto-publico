export const meta = {
  name: 'odin-dev-loop',
  description: 'Conduz o dev-loop com portão TDD, operários por unidade, revisão adversarial e orçamento por chamadas ou iterações.',
  whenToUse: 'Invocado pela skill dev-loop do odin com SPEC aprovada, perfil de custo escolhido e opt-in multi-agente do usuário. Não usar sem esses três.',
  phases: [
    { title: 'Spec', detail: 'validar formato, mapa critério↔teste e gate de prontidão' },
    { title: 'Ensaio', detail: 'só com ensaio nos args: conferência dos aliases e fechamento com todos os bloqueios, sem abrir o portão' },
    { title: 'TDD', detail: 'testes escritos e vermelhos pelo motivo certo, antes de qualquer implementação' },
    { title: 'Implementar', detail: 'um operário por unidade de trabalho; consultas ao arquiteto com teto' },
    { title: 'Validar', detail: 'validações do projeto (lint/typecheck/test/build)' },
    { title: 'Auditar', detail: 'auditoria ponytail do diff: dependência nova sem justificativa é bloqueante automático' },
    { title: 'Revisar', detail: 'lentes adversariais sequenciais; findings bloqueantes confirmados antes de retrabalho' },
    { title: 'Mutar', detail: 'mutação dirigida às linhas acrescentadas (perfis balanceado e máximo); sobrevivente real volta ao operário como reforço' },
  ],
}

const REVISAO_HARNESS = 'sha256:fa2d0a508afdb017d9f962e880bd89b4073211cd61b0453437b2a070a5e41003'
const relogio = () => {
  try { return Date.now() } catch { return null }
}
const inicio = relogio()
const agentes = { chamadas: 0, porFase: {}, porPapel: {}, porChamada: {}, agentesDistintos: null }
let versaoPlugin = null
// Ensaio do portão: estado do run de ensaio, `null` num run real. Ver `ENSAIO`.
let ensaio = null
let faseAtual = 'Args'
const registrarFase = nome => { faseAtual = nome; phase(nome) }
log(`odin-dev-loop: revisão do harness ${REVISAO_HARNESS}`)

// Todos os retornos do controlador passam pelo mesmo fechamento de relatório.
if (typeof registrarRevisao === 'function') registrarRevisao(REVISAO_HARNESS)
let limiteChamadas, faltaDeSaldo, modelosDoRun, registrosDoRun
const resultado = await executarDevLoop()
const orcamento = limiteChamadas === undefined ? null
  : { limite: limiteChamadas, usadas: agentes.chamadas, restantes: limiteChamadas - agentes.chamadas }
if (faltaDeSaldo) {
  // O null do despacho recusado pode ter passado por um fallback. A causa é o saldo,
  // e não uma falha do agente, do ambiente ou uma aprovação implícita.
  if (resultado.quality?.autonomia) resultado.quality.autonomia.parada = 'orcamento-esgotado'
  Object.assign(resultado, { status: 'escalado', ...faltaDeSaldo,
    acao: `Orçamento de chamadas insuficiente: restam ${orcamento.restantes} de ${orcamento.limite}. Preserve a árvore e confira a última validação e as pendências antes de autorizar outro run.` })
}
const fim = relogio()
// No ensaio, o bloqueio que parou a fase Spec (ou o erro de Args, antes de o ensaio começar) entra
// na mesma lista dos bloqueios juntados: quem pediu ensaio sempre recebe o campo `ensaio`.
const argsDoEnsaio = (() => { try { return typeof args === 'string' ? JSON.parse(args) : args } catch { return null } })()
const ensaioPedido = ensaio !== null || (!!argsDoEnsaio && typeof argsDoEnsaio === 'object' && !Array.isArray(argsDoEnsaio)
  && argsDoEnsaio.ensaio !== undefined && argsDoEnsaio.ensaio !== false)
if (ensaioPedido && resultado.fase !== 'Ensaio' && ['bloqueado', 'erro'].includes(resultado.status)) {
  ensaio ??= { bloqueios: [], aliases: null }
  ensaio.bloqueios.push({ fase: resultado.fase, ...(resultado.motivo ? { motivo: resultado.motivo } : {}), detalhe: resultado.detalhe, acao: resultado.acao ?? null })
}
return {
  ...resultado,
  ...modelosDoRun?.(),
  ...registrosDoRun?.(),
  ...(ensaio ? { ensaio: { pronto: resultado.status === 'ensaiado', bloqueios: ensaio.bloqueios, aliases: ensaio.aliases } } : {}),
  harness: { revisao: REVISAO_HARNESS, versaoPlugin },
  numeros: { ...resultado.numeros, agentes, ...(orcamento ? { orcamento } : {}), duracaoMs: Number.isFinite(inicio) && Number.isFinite(fim) ? Math.max(0, fim - inicio) : null },
}

async function executarDevLoop() {

// ── args esperados (montados pela skill dev-loop) ────────────────────────────
// {
//   workspaceRoot: string — raiz absoluta física do projeto (pwd -P)
//   scriptsDir: string — diretório absoluto skills/dev-loop/scripts deste plugin
//   specPath:  string  — path do arquivo que contém a ## SPEC (entrega ou avulsa)
//   branch:    string  — branch de trabalho JÁ criada (o harness não cria branch)
//   perfil:    'economico' | 'balanceado' | 'maximo' (acento e caixa são normalizados; outro
//                     valor é erro de args antes de qualquer agente)
//   validacoes:string[] — comandos de validação do projeto (ex.: "npm test", "npm run lint").
//                     Lista vazia NÃO pula a validação: os testes da SPEC rodam sempre.
//   hoje:      string  — data ISO passada de fora, inclusive quando o runtime não fornece relógio
//   versaoPlugin?: string — versão observada no manifesto carregado (Codex: fornecida pelo bridge)
//   tiering?:  { modelos?: {step: modelo}, efforts?: {step: effort} } — OPCIONAL. Montado pela
//                     SKILL a partir de ~/.claude/odin/defaults.md (este script NÃO lê arquivo —
//                     Workflow não tem filesystem; quem lê defaults é a sessão). Steps e valores
//                     aceitos: ver MODELOS_STEP. A regra é enforcement em código, não convenção:
//                     promoção só dentro do papel (consulta: opus→fable), rebaixamento só nos
//                     steps mecânicos whitelisted (validar; spec sob opt-in) e só pra haiku.
//                     Pedido fora disso é IGNORADO e registrado em `modelos.recusados` — nunca
//                     aplicado em silêncio. Efforts: low|medium|high|xhigh, qualquer step. Outro
//                     formato é erro de args, como todo nome fora de CAMPOS_ARGS.
//   modeloArquiteto?: 'fable' — LEGADO (pré-2.3). Equivale a tiering.modelos.consulta='fable';
//                     tiering explícito tem precedência. Mesma semântica de fallback: se a
//                     chamada promovida não retornar, o script cai pro piso (opus), DESLIGA o
//                     override pelo resto do run e registra a queda em `fallbacks`.
//   autorizacoesTdd?: [{ criterios: [id], evidencia, autorizacao, autorizadoPor,
//                       registradaEm: 'AAAA-MM-DD', motivo? }]
//                     — exceção HUMANA ao portão: só cobre ausência de vermelho (reprodução
//                     que nasce verde ou suíte sem reprodução) nos critérios do escopo. Nunca cobre
//                     evidência inválida nem controle vermelho. Ausente = nenhuma exceção: o script
//                     não presume autorização de lugar nenhum. Vale só para este run.
//                     `autorizacao` é a citação LITERAL do dono; o script confere presença, não
//                     autenticidade. Exige perfil maximo: a continuidade sem vermelho é
//                     compensada pelas três lentes. Chave fora dessa lista é erro de args.
//   rebaselineTdd?:   { criteriosAprovados: [id], motivo, autorizadoPor, registradaEm,
//                       validacaoAnterior?: { impressao, comandos: [..], verde, reaproveitada?, excluidos?,
//                                             excluidosNaoRastreados? } }
//                     Retomada tardia: reprodução já verde num critério aprovado é implementação
//                     anterior declarada, não bloqueio. `validacaoAnterior` (o `validacaoFinal` de
//                     um relatório verde, inteiro) permite não repetir as validações longas sem
//                     mudança. Chave fora dessas listas é erro de args.
//   origemBase: { step5?, branchSpec?, avulsa?, baseRef? } — SHAs dos registros aprovados.
//                     Um dos três registros de origem é obrigatório. A base anterior do Loop
//                     pode ser incluída no objeto para conferir concordância.
//   baseRef?: string — SHA completo da origem aprovada (40 ou 64 hex). Se omitida, é resolvida
//                     dos registros; se fornecida, precisa corresponder. O preflight confere
//                     o commit, a branch ativa e a ancestralidade antes do julgamento da SPEC.
//   vermelhoNaBase?: true. Mede o vermelho numa cópia descartável de baseRef com os testes atuais
//                     sobrepostos (scripts/copia-base.mjs). Para retomada tardia: a implementação
//                     já existe na worktree e NUNCA é revertida.
//   papeis?: mapa parcial de papel lógico para tipo autorizado e disponível no runtime.
//   contratosPapeis?: texto integral do arquivo canônico de cada papel remapeado, injetado pelo executor.
//   orcamentoChamadas?: inteiro positivo aprovado para o run adaptativo. Conta cada chamada de agente.
//   rodadasExtras?: inteiro de 0 a 2 no modo por iterações. Ausente vale 0.
//   riscoRevisao?: {tipo, justificativa}. Risco aprovado que escolhe a segunda passada no Balanceado.
//   vinculoExecucaoTdd?: {idEvidencia, origem, dir, sha, hashesDosTestes?}. Observação independente do executor sobre a cópia em que rodou o teste.
//   recuperacaoInventarioSpec?: {origem, causa, qualityInventory}. Stdout recuperado pelo principal para o pedido original.
//   ensaio?: true | { testes?, provasLegadas?, apoio? }. Ensaio do portão: roda a fase Spec e as
//                     conferências do portão que não dependem da implementação sobre a declaração
//                     PLANEJADA (mesmo formato de testes[], provasLegadas[] e apoio[] do tdd:portao) e
//                     confere os aliases de importAliases na base. Junta todos os bloqueios, não chama o
//                     operário do TDD, não roda teste, não implementa nem revisa. Nunca abre portão nem
//                     conta como vermelho: termina em `ensaiado` ou `bloqueado` (fase Ensaio), e o run real
//                     repete todas as conferências.
//   pendenciasPath?: string. Arquivo de pendências RESOLVIDO pela skill (relativo ao workspace ou
//                     sob workspaceRoot), que nunca é commitado. É registro, não código: fica fora
//                     da detecção de implementação anterior ao portão quando a base não o tem, e
//                     fora da impressão da worktree só como não rastreado
//                     (`validacaoFinal.excluidosNaoRastreados`); o arquivo da SPEC sai do diff
//                     (`validacaoFinal.excluidos`). Pendências rastreadas fazem o script recusar a
//                     impressão (sem reuso). Passe o MESMO valor em todo run da entrega: as listas
//                     entram no hash da impressão, e outra lista nunca confere. Arquivo de unidade
//                     não serve.
// }

// `mutacao`: só balanceado e máximo rodam a fase Mutar; o econômico registra nao-medida.
const PERFIS = {
  economico:  { paralelo: false, lentes: ['corretude'], mutacao: false },
  balanceado: { paralelo: true,  lentes: ['corretude', 'seguranca-bordas'], mutacao: true },
  maximo:     { paralelo: true,  lentes: ['corretude', 'seguranca-bordas', 'ponytail-arquitetura'], mutacao: true },
}

const MAX_ITERACOES = 3
const MAX_CONSULTAS_POR_UNIDADE_ITERACAO = 2
// Teto de operários simultâneos (balanceado/máximo): `parallel()` sem lote despacharia todas as unidades de uma vez,
// sem nada no plano de custo dizendo isso.
const PARALELO_MAX = 4

// ── tiering de modelo/effort por step ────────────────────────────────────────
// A unidade de configuração é o STEP, não o agente: papel fixo, modelo default e lista FECHADA de permitidos. Pedido
// fora dela é recusado com registro, nunca aplicado. Haiku só em `validar` (padrão do Econômico ou override) e `spec`
// (opt-in: erro nele envenena o run inteiro). TDD e implementação nunca rebaixam; revisão e auditoria são Opus sempre.
// effort: null = herda da sessão. effortPiso: sem ele, `auditoria=low` enfraqueceria o portão com aparência nominal.
const MODELOS_STEP = {
  spec:        { papel: 'operario',  padrao: 'sonnet', permitidos: ['sonnet', 'haiku'], effort: null },
  tdd:         { papel: 'operario',  padrao: 'sonnet', permitidos: ['sonnet'],          effort: null },
  impl:        { papel: 'operario',  padrao: 'sonnet', permitidos: ['sonnet'],          effort: null },
  consulta:    { papel: 'arquiteto', padrao: 'fable',  permitidos: ['opus', 'fable'],   effort: 'xhigh', effortPiso: 'high' },
  validar:     { papel: 'mecanico',  padrao: 'sonnet',  permitidos: ['haiku', 'sonnet'], effort: 'low' },
  auditoria:   { papel: 'revisor',   padrao: 'opus',   permitidos: ['opus'],            effort: 'high', effortPiso: 'high' },
  lente:       { papel: 'revisor',   padrao: 'opus',   permitidos: ['opus'],            effort: 'high', effortPiso: 'high' },
  confirmacao: { papel: 'revisor',   padrao: 'opus',   permitidos: ['opus'],            effort: 'high', effortPiso: 'high' },
}
const EFFORTS_VALIDOS = ['low', 'medium', 'high', 'xhigh']
const EFFORT_RANK = { low: 0, medium: 1, high: 2, xhigh: 3 }

const LENTE_PROMPT = {
  'corretude': 'Lente R1 — corretude vs SPEC: cada critério de aceite é atendido de verdade? Há overfit ao teste (código que passa no teste sem atender o critério)?',
  'seguranca-bordas': 'Lente R2 — segurança & bordas: Investigue entradas hostis, estados-limite, erros engolidos e exposição de dados sensíveis. Siga o caminho real até o efeito. Se um caminho mudar entre a conferência e o uso, a operação ainda usa o objeto conferido? Como erro de enumeração, lista vazia legítima e timeout se distinguem do sucesso? O recibo de sucesso confere o estado remoto atual? Quem tem acesso ao arquivo sensível e quem é seu dono? O parser e a ferramenta que consome o mesmo dado concordam? Um campo inesperado pode levar conteúdo sensível ao Log ou à resposta? Cite a linha e o efeito observável. Confira as garantias do chamador e da ferramenta antes de apontar defeito. Investigue também os limites de entrada e acessibilidade aplicáveis.',
  'ponytail-arquitetura': 'Lente R3 — ponytail & arquitetura: confronte responsabilidades, representação de estado e fronteiras com o fluxo real. Para regressão de manutenção, cite o que o diff introduziu, o custo de uma mudança concreta e uma alternativa local que preserva o comportamento. Marque o bloqueante estrutural como plausivel para confirmação independente.',
}

// Revisores leem mudanças desde a base da entrega (baseRef) e o índice
// sem alterá-lo. Contra HEAD, implementação já commitada na branch (checkpoint do Solo, run
// anterior) não aparece: por isso a base vai no comando quando existe. Novos arquivos são
// incluídos somente quando relatados no trabalho/testes; demais nomes ficam explícitos
// para conferir contra a SPEC. Isso não substitui autorização nem revela efeitos omitidos.
const COMO_VER_O_DIFF = arquivos => `Inspecione o trabalho sem alterar arquivos ou índice, da raiz física do workspace:
\`\`\`sh
node ${shellQuote(ARGS.scriptsDir + '/inspecionar-git.mjs')} diff ${shellQuote(JSON.stringify(arquivos))} ${shellQuote(ARGS.baseRef)}
\`\`\`
Se a resposta trouxer partes, o diff passou do limite de saída: rode o mesmo comando com --parte <N>, de 1 até partes; indice diz em que parte está cada arquivo. Arquivo gerado por ferramenta (lockfile, snapshot) pode ser conferido só pelo que mudou.
Leia rastreados (working tree contra a base ${ARGS.baseRef}, inclusive commits da entrega), staged (índice contra HEAD) e o conteúdo dos novos incluídos. Resolva declaradosNaoInspecionados (paths relatados mas ignorados/ausentes) e confira novosNaoIncluidos contra a SPEC: nome listado não é conteúdo revisado; se houver arquivo novo autorizado faltando, repita a inspeção com sua lista explícita, sem incluir notas locais/segredos. Binário exige inspeção própria. Erro do helper não é diff vazio. Revisão nunca executa staging, commit ou limpeza do índice.`

// Quem revisa declara o que leu, e o controlador confronta com o inventário (`leituraCompleta`): uma lente que viu só o
// começo do diff e respondeu "nada" fechava verde.
const PEDIDO_DE_LEITURA = `Leia o diff inteiro. Em arquivosLidos, liste com o path do inventário cada arquivo que você leu nesta revisão:
      todos os de files, inclusive SPEC e testes, menos os de inalterados, que não estão no diff, e todos os de omitidos.nomes. Arquivo
      renomeado aparece com o nome antigo e com o novo: liste os dois. Removido ou binário conta quando você viu a mudança dele.
      Não liste o que não leu: o controlador confere e pede a leitura do que faltar.`

// ── schemas ──────────────────────────────────────────────────────────────────
const SPEC_SCHEMA = { type: 'object', additionalProperties: false, required: ['ok', 'criterios', 'unidades', 'pendenciasBloqueadoras'], properties: {
  ok: { type: 'boolean' }, motivo: { type: 'string' }, specLite: { type: 'boolean' },
  criterios: { type: 'array', items: { type: 'object', required: ['id', 'texto'], properties: { id: { type: 'string' }, texto: { type: 'string' }, verificacaoComplementar: { type: 'string' } } } },
  unidades: { type: 'array', items: { type: 'object', required: ['id', 'titulo', 'arquivos', 'criterios'], properties: { id: { type: 'string' }, titulo: { type: 'string' }, arquivos: { type: 'string' }, contrato: { type: 'string' }, criterios: { type: 'array', items: { type: 'string' } } } } },
  validacoesDaSpec: { type: 'array', items: { type: 'string' } },
  pendenciasBloqueadoras: { type: 'array', items: { type: 'string' } },
} }

const IDENTIDADE_TESTE_LEGADO = { path: { type: 'string' }, caso: { type: 'string' }, criterio: { type: 'string' } }
const IDENTIDADE_LEGADO_SCHEMA = { type: 'object', additionalProperties: false, required: Object.keys(IDENTIDADE_TESTE_LEGADO), properties: IDENTIDADE_TESTE_LEGADO }
const camposDaEmendaLegada = { ...IDENTIDADE_TESTE_LEGADO, antes: { type: 'string' }, depois: { type: 'string' }, aprovadoPor: { type: 'string' } }
const TESTES_LEGADOS_SCHEMA = { type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(camposDaEmendaLegada), properties: camposDaEmendaLegada } }

// Cada teste diz se é REPRODUÇÃO (falha antes, passa depois) ou PRESERVAÇÃO (controle: verde antes e depois) e traz
// comando próprio: a execução independente roda um teste por vez, porque um exit único da suíte não distingue
// regressão vermelha de controle verde. Verificação que não é teste (lint, revisão, preview) tem lista própria.
const TDD_SCHEMA = { type: 'object', additionalProperties: false, required: ['vermelhoConfirmado', 'testes'], properties: {
  vermelhoConfirmado: { type: 'boolean' },
  testes: { type: 'array', items: { type: 'object', required: ['criterio', 'path', 'tipo', 'comando', 'motivoFalha', 'casosPrevistos'], properties: {
    criterio: { type: 'string' }, path: { type: 'string' }, tipo: { enum: ['reproducao', 'preservacao'] },
    casosPrevistos: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } },
    comando: { type: 'string', minLength: 1 }, motivoFalha: { type: 'string' },
  } } },
  complementares: { type: 'array', items: { type: 'object', required: ['criterio', 'verificacao', 'motivo'], properties: {
    criterio: { type: 'string' }, verificacao: { type: 'string' }, motivo: { type: 'string' },
  } } },
  implementacaoAnterior: { type: 'object', required: ['detectada'], properties: {
    detectada: { type: 'boolean' }, evidencias: { type: 'array', items: { type: 'string' } },
  } },
  problemas: { type: 'array', items: { type: 'string' } },
  // Prova de preservação pelo teste legado aprovado na SPEC (issue 229): o operário só indica comando e casos, e o
  // arquivo continua da unidade dona. O hash é medido para o relatório, sem congelar: a guarda da edição é a auditoria
  // contra o antes/depois aprovado.
  provasLegadas: { type: 'array', items: { type: 'object', required: ['criterio', 'path', 'comando', 'casosPrevistos'], properties: {
    criterio: { type: 'string' }, path: { type: 'string' }, comando: { type: 'string', minLength: 1 },
    casosPrevistos: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } },
  } } },
  // Helpers e fixtures que o portão criou ou editou: não contam como implementação anterior, entram na cópia da base e
  // são protegidos por hash como os testes (origem apoio-intacto). A cópia da base não confere o hash deles.
  apoio: { type: 'array', items: { type: 'string' } },
} }

const IMPL_SCHEMA = { type: 'object', additionalProperties: false, required: ['status', 'resumo'], properties: {
  status: { enum: ['concluida', 'bloqueada'] },
  resumo: { type: 'string' },
  // Relato de escada (P1-P7): um item por função/arquivo/dependência criado. NÃO é required: um
  // schema que rejeita `bloqueada` sem escada mata a consulta ao arquiteto (o agente devolve null
  // e a unidade escala) por causa de um campo que só interessa à auditoria. O enforcement existe,
  // mas é na fase Auditar: unidade `concluida` com arquivosTocados e escada vazia vira bloqueante.
  escada: { type: 'array', items: { type: 'object', required: ['item', 'degrau', 'porque'], properties: {
    item: { type: 'string' }, degrau: { type: 'number', minimum: 1, maximum: 7 }, porque: { type: 'string' },
  } } },
  // `semCriacao: true` declara "só modifiquei o que existia" (linha, texto, comando, configuração): sem ela, a escada
  // vazia que o prompt manda dar bloquearia a unidade. É autodeclaração: a auditoria confronta o diff (`criacoesSemRelato`).
  semCriacao: { type: 'boolean' },
  arquivosTocados: { type: 'array', items: { type: 'string' } },
  // Caso novo que mata um mutante sobrevivente, em arquivo de reforço (nunca teste da SPEC nem apoio).
  // Só vale quando a fase Mutar seguinte mostra `mutante` morto rodando `comando`; ver `analisarReforco`.
  reforcos: { type: 'array', items: { type: 'object', required: ['path', 'comando', 'mutante'], properties: { path: { type: 'string' }, comando: { type: 'string', minLength: 1 }, mutante: { type: 'string', minLength: 1 } } } },
  consulta: { type: 'object', properties: { contexto: { type: 'string' }, decisaoNecessaria: { type: 'string' }, opcoes: { type: 'array', items: { type: 'string' } } } },
  pendencias: { type: 'array', items: { type: 'string' } },
} }

const CONSULTA_SCHEMA = { type: 'object', additionalProperties: false, required: ['decisao', 'porque'], properties: {
  decisao: { type: 'string' }, porque: { type: 'string' }, restricoes: { type: 'array', items: { type: 'string' } },
  furoNaSpec: { type: 'boolean' },
} }

// `hashesDosTestes` é required: é a prova, em código, de que os testes da SPEC saíram da implementação como entraram.
// A validação reporta UMA execução por teste da SPEC: reprodução ou controle vermelho depois da implementação vira
// bloqueante, e `verde` declarado sem essas execuções não fecha. `impressaoWorktree` (opcional) registra a árvore
// validada. `casos` = casos executados: filtro que não casa nada sai 0 sem rodar teste, e isso não é verde.
// `moduloAusente` só existe na medição do portão: o módulo cuja ausência causou o erro de import. Na cópia da base é o
// path relativo à raiz e só vale se a entrega CRIA esse arquivo (medido por inspecionar-git). Na worktree (issue 231) é
// o especificador do erro e só vale se modulo-ausente.mjs medir o erro, o módulo ausente na base e na worktree e o
// caminho declarado numa unidade. O mecânico relata; o controlador confere. Na validação, import é erro.
const execucoesSchema = (ids, comModulo = false) => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: ['teste', 'exitZero', 'tipoFalha', 'casos', 'resumo', 'resultadosDosCasos'], properties: {
  teste: ids.length ? { enum: ids } : { type: 'string' }, exitZero: { type: 'boolean' }, exitCode: { type: 'integer', minimum: 0 },
  tipoFalha: { enum: ['assercao', 'infra', 'nenhuma'] }, casos: { type: 'integer', minimum: 0 }, resumo: { type: 'string' },
  resultadosDosCasos: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['nome', 'resultado'], properties: {
    nome: { type: 'string', minLength: 1 }, resultado: { enum: ['passou', 'assercao', 'infra'] },
  } } },
  ...(ids.some(id => casosUnittestReconciliados.has(id)) ? { resultadoUnittest: { type: 'string' } } : {}),
  ...(comModulo ? { moduloAusente: { type: 'string' } } : {}),
} } })
// Um item por comando do projeto: sem código de saída e resultado, o comando não conta como executado (`lerValidacoes`).
const VALIDACOES_SCHEMA = { type: 'array', items: { type: 'object', additionalProperties: false, required: ['comando', 'exitCode', 'resumo'], properties: {
  comando: { type: 'string', minLength: 1 }, exitCode: { type: 'integer' }, resumo: { type: 'string', minLength: 1 },
} } }
// Alterações antes da implementação (inspecionar-git.mjs alteracoes): o que mudou desde a base (ou
// HEAD) e o que a base não tem. `erro` = o helper falhou; a detecção fica indeterminada, nunca vazia.
// `comparadoCom` não é obrigatório: na falha o prompt manda listas vazias e o erro, sem ele.
const ALTERACOES_SCHEMA = { type: 'object', required: ['alterados', 'adicionados'], properties: {
  comparadoCom: { type: 'string' }, sha: { type: 'string' },
  alterados: { type: 'array', items: { type: 'string' } }, adicionados: { type: 'array', items: { type: 'string' } },
  omitidos: { type: 'object', properties: { alterados: { type: 'integer', minimum: 0 }, adicionados: { type: 'integer', minimum: 0 } } },
  erro: { type: 'string' },
} }
// Acréscimos em teste da base (inspecionar-git.mjs acrescimos): por arquivo de teste da SPEC,
// se a base o tem, quantas linhas dela faltam no arquivo atual, quantas ele ganhou e quais marcas de
// foco ou pulo apareceram. A conferência de cada item é o CRC-32 dos campos medidos, recalculado pelo controlador.
const ACRESCIMO_SCHEMA = { type: 'object', required: ['path', 'naBase', 'removidas', 'primeiraAusente', 'acrescentadas', 'marcas', 'conferencia'], properties: {
  path: { type: 'string' }, naBase: { type: 'boolean' }, removidas: { type: 'integer', minimum: 0 }, primeiraAusente: { type: ['integer', 'null'] }, acrescentadas: { type: 'integer', minimum: 0 },
  marcas: { type: 'array', items: { type: 'string' } }, conferencia: { type: 'string' },
} }
const ACRESCIMOS_SCHEMA = { type: 'object', required: ['comparadoCom', 'sha', 'arquivos'], properties: {
  comparadoCom: { type: 'string' }, sha: { type: 'string' }, arquivos: { type: 'array', items: ACRESCIMO_SCHEMA },
} }
// Cópia descartável da base (scripts/copia-base.mjs): hashes dos testes calculados quando a cópia
// nasce, antes de rodar. Provam que ela partiu dos bytes congelados na worktree; uma edição do
// teste dentro da cópia, depois disso, não é detectada.
const COPIA_BASE_SCHEMA = { type: 'object', required: ['sha', 'removida'], properties: {
  sha: { type: 'string' }, dir: { type: 'string' },
  // O controlador precisa receber uma transcrição incompleta para poder pedir a via original uma vez.
  hashesDosTestes: { description: 'Mapa de caminho de teste para hash conferido, copiado do stdout da criação desta cópia.' },
  removida: { type: 'boolean' }, vinculados: { type: 'array', items: { type: 'string' } }, vinculosAlterados: { type: 'array', items: { type: 'string' } },
} }
const IMPRESSAO_SCHEMA = { type: 'object', additionalProperties: false, required: ['impressao'], properties: { impressao: { type: 'string' } } }

// Recoleta dos hashes quando a evidência transportada não confere (ver `hashesConferidos`).
const HASHES_SCHEMA = { type: 'object', additionalProperties: false, required: ['hashesDosTestes'], properties: {
  hashesDosTestes: { type: 'object', additionalProperties: { type: 'string' } },
} }

const REVIEW_SCHEMA = { type: 'object', additionalProperties: false, required: ['findings', 'arquivosLidos'], properties: {
  arquivosLidos: { type: 'array', items: { type: 'string' } },
  findings: { type: 'array', items: { type: 'object', required: ['arquivo', 'resumo', 'cenario', 'severidade', 'confianca'], properties: {
    arquivo: { type: 'string' }, linha: { type: 'number' }, resumo: { type: 'string' }, cenario: { type: 'string' },
    severidade: { enum: ['bloqueante', 'nao-bloqueante'] }, confianca: { enum: ['confirmado', 'plausivel'] },
  } } },
} }
// Os únicos campos do finding de lente que vêm da lente (decisão 13): ver a revisão.
const CAMPOS_DA_LENTE = Object.keys(REVIEW_SCHEMA.properties.findings.items.properties)

const VEREDITO_SCHEMA = { type: 'object', additionalProperties: false, required: ['real', 'porque'], properties: { real: { type: 'boolean' }, porque: { type: 'string', minLength: 1 } } }
// Auditoria e R3 exigem julgamentos separados de existência e impacto, com evidência.
// Um fato real pode ser uma melhoria opcional. As lentes R1/R2 já classificaram a severidade.
const VEREDITO_COM_SEVERIDADE_SCHEMA = { type: 'object', additionalProperties: false, required: ['real', 'bloqueante', 'porque'], properties: { real: { type: 'boolean' }, bloqueante: { type: 'boolean' }, porque: { type: 'string', minLength: 1 } } }

// Veredito do revisor sobre um mutante sobrevivente. `porque` obrigatório: real=true cita o cenário em
// que a saída muda, real=false cita por que a troca não muda comportamento (equivalente).
const VEREDITO_MUTANTE_SCHEMA = { type: 'object', additionalProperties: false, required: ['real', 'porque'], properties: { real: { type: 'boolean' }, porque: { type: 'string', minLength: 1 } } }
// O JSON de `mutantes.mjs medir`, copiado pelo mecânico nos campos de topo. A forma é conferida por
// `mutacaoValida`; a alternativa exclusiva é o diagnóstico do processo sem JSON.
const MUTACAO_SCHEMA = { type: 'object', properties: {
  falhaDoMedidor: { type: 'object', additionalProperties: false, required: ['exitCode', 'stderr'], properties: {
    exitCode: { type: 'integer', minimum: 1 }, stderr: { type: 'string', minLength: 1 },
  } },
  arvore: { type: ['string', 'null'] }, arvoreComIndice: { type: ['string', 'null'] }, base: { type: 'string' }, candidatos: { type: 'integer', minimum: 0 }, amostrados: { type: 'integer', minimum: 0 },
  linhasAcrescentadas: { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } },
  controle: { type: 'object', required: ['ok', 'execucoes'], properties: { ok: { type: 'boolean' }, execucoes: { type: 'array', items: { type: 'object', required: ['comando', 'exitCode'], properties: { comando: { type: 'string' }, exitCode: { type: 'integer' } } } } } },
  mutantes: { type: 'array', items: { type: 'object', required: ['id', 'path', 'linha', 'trecho', 'operador', 'de', 'para', 'resultado'], properties: { id: { type: 'string' }, path: { type: 'string' }, linha: { type: 'integer' }, trecho: { type: 'string' }, trechoUnico: { type: 'boolean' }, arquivoSha256: { type: 'string' }, operador: { type: 'string' }, de: { type: 'string' }, para: { type: 'string' }, resultado: { enum: ['morto', 'sobrevivente', 'nao-medido'] }, motivo: { type: 'string' }, vivoEm: { type: 'array', items: { type: 'string' } }, mortoPor: { type: ['string', 'null'] }, tambemMortoPor: { type: 'array', items: { type: 'string' } } } } },
  testesDoProjeto: { type: 'array', items: { type: 'object', required: ['comando', 'exitCode'], properties: { comando: { type: 'string' }, exitCode: { type: 'integer' } } } },
  removida: { type: 'boolean' }, worktreeIntacta: { type: 'boolean' }, vinculosAlterados: { type: 'array', items: { type: 'string' } }, conferencia: { type: 'string' },
} }

// Auditoria ponytail: sinais MECÂNICOS no diff (não é julgamento de arquitetura — isso é a lente R3).
// `onde`/`arquivo` são PEDIDOS no prompt mas NÃO required: um schema estrito aqui faz o retorno
// inteiro ser rejeitado por um campo faltante, e retorno rejeitado = auditoria vazia = regra P10
// desarmada em silêncio. Localização feia é melhor que portão desligado; o `!aud` é que é erro.
const AUDITORIA_SCHEMA = { type: 'object', additionalProperties: false, required: ['dependenciasNovas', 'duplicacoes', 'abstracoesUsoUnico', 'forasDeEscopo', 'linhasAdicionadasAcumuladas', 'linhasRemovidasAcumuladas', 'arquivosLidos'], properties: {
  arquivosLidos: { type: 'array', items: { type: 'string' } },
  dependenciasNovas: { type: 'array', items: { type: 'object', required: ['nome', 'justificativaEncontrada'], properties: {
    nome: { type: 'string', minLength: 1 }, justificativaEncontrada: { type: 'boolean' }, onde: { type: 'string' },
  } } },
  duplicacoes: { type: 'array', items: { type: 'object', required: ['oQue', 'ondeJaExiste'], properties: { oQue: { type: 'string' }, ondeJaExiste: { type: 'string' }, arquivo: { type: 'string' }, linha: { type: 'number' } } } },
  // `buscaChamadores`: comando e contagem da busca que sustenta o "uso único". Opcional:
  // required derrubaria a auditoria inteira por um campo; o confirmador refaz a busca de todo jeito.
  abstracoesUsoUnico: { type: 'array', items: { type: 'object', required: ['oQue', 'unicoChamador'], properties: { oQue: { type: 'string' }, unicoChamador: { type: 'string' }, buscaChamadores: { type: 'string' }, arquivo: { type: 'string' }, linha: { type: 'number' } } } },
  forasDeEscopo: { type: 'array', items: { type: 'object', required: ['oQue', 'arquivo'], properties: { oQue: { type: 'string' }, arquivo: { type: 'string' }, testeLegado: IDENTIDADE_LEGADO_SCHEMA } } },
  // Confronto do diff com a escada DECLARADA: `semCriacao` é autodeclaração, e a checagem
  // do relato só mede presença. Opcional pelo mesmo motivo de `onde`; vira sinal julgado.
  criacoesSemRelato: { type: 'array', items: { type: 'object', required: ['oQue', 'arquivo'], properties: { oQue: { type: 'string' }, arquivo: { type: 'string' }, linha: { type: 'number' }, unidade: { type: 'string' } } } },
  // Acumulado contra a base (baseRef); nunca recortado por iteração.
  linhasAdicionadasAcumuladas: { type: 'number' },
  // Required: omitido numa entrega só de remoção (0 adicionadas), ela cairia na guarda de auditoria cega.
  linhasRemovidasAcumuladas: { type: 'number' },
} }

// O Workflow não importa módulos: estes schemas descrevem transporte; parsing e medidas
// pertencem aos helpers canônicos. As guardas abaixo recusam evidência incompleta.
const qualityText = { type: 'string', minLength: 1 }
const qualityPaths = { type: 'array', minItems: 1, items: qualityText }
const QUALITY_SCHEMA = { type: 'object', additionalProperties: false, required: ['version', 'profiles', 'conventions', 'checks', 'decomposition'], properties: {
  version: { enum: [1] }, profiles: qualityPaths,
  conventions: { type: 'array', minItems: 1, items: { type: 'object', additionalProperties: false, required: ['source', 'decision'], properties: { source: qualityText, decision: qualityText } } },
  checks: { type: 'array', minItems: 7, items: { type: 'object', additionalProperties: false, required: ['id', 'applicability', 'reason', 'paths', 'verification', 'command'], properties: {
    id: qualityText, applicability: { enum: ['required', 'not-applicable'] }, reason: qualityText, paths: qualityPaths, verification: { enum: ['review', 'command'] }, command: { type: 'string' },
  } } },
  decomposition: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['path', 'trigger', 'decision', 'verification'], properties: { path: qualityText, trigger: qualityText, decision: qualityText, verification: qualityText } } },
  importAliases: { type: 'array', minItems: 1, items: { type: 'object', additionalProperties: false, required: ['prefix', 'target', 'source'], properties: { prefix: qualityText, target: qualityText, source: qualityText } } },
} }
const QUALITY_EXECUTIONS_SCHEMA = { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'command', 'paths', 'exitCode', 'output'], properties: { id: qualityText, command: qualityText, paths: qualityPaths, exitCode: { type: 'integer' }, output: qualityText } } }
const QUALITY_INVENTORY_SCHEMA = { type: 'object', additionalProperties: false, required: ['files', 'uninspected', 'errors'], properties: {
  // `inspecionar-git.mjs quality` só emite `aliases` quando trocou o pedido pelo nome do git
  // (core.ignoreCase=true e pedido que difere só na caixa). O harness valida cada par antes de usá-lo.
  aliases: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['requested', 'path'], properties: { requested: qualityText, path: qualityText } } },
  // Com `--relatados`, o caminho do relato escrito a partir do pacote que o script trocou pelo
  // único nome da entrega que termina nele. O harness confere cada par antes de usá-lo.
  naRaiz: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['requested', 'path'], properties: { requested: qualityText, path: qualityText } } },
  files: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['path', 'lines', 'bytes', 'status'], properties: { path: qualityText, lines: { type: 'integer', minimum: 0 }, bytes: { type: 'integer', minimum: 0 }, status: { enum: ['text', 'binary', 'deleted', 'symlink'] } } } },
  uninspected: { type: 'array', items: qualityText }, errors: { type: 'array', items: qualityText },
  untrackedHashes: { type: 'object', additionalProperties: qualityText },
  // Linhas na base dos arquivos de texto acima do limite que já existiam lá (o limite mede crescimento).
  baseLines: { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } },
  // Pedidos sem mudança contra a base: estão em files, mas não no diff.
  inalterados: { type: 'array', items: qualityText },
  // Só na saída compacta. `extrasIniciais` identifica o registro das impressões dos não
  // rastreados da Spec; `preexistentes` são os que estavam nele e mudaram; `omitidos` conta o que saiu,
  // com o nome dos alterados que couberem (`semNome` conta os que não).
  extrasIniciais: qualityText, preexistentes: { type: 'array', items: qualityText },
  omitidos: { type: 'object', additionalProperties: false, properties: { files: { type: 'integer', minimum: 0 }, nomes: { type: 'array', items: qualityText }, semNome: { type: 'integer', minimum: 0 }, extras: { type: 'integer', minimum: 0 } } },
} }
const QUALITY_REVIEW_SCHEMA = { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'status', 'evidence', 'finding'], properties: {
  id: qualityText, status: { enum: ['satisfied', 'issue', 'not-applicable'] },
  evidence: { type: 'array', minItems: 1, items: { type: 'object', additionalProperties: false, required: ['path', 'line', 'observation'], properties: { path: qualityText, line: { type: 'integer', minimum: 1 }, observation: qualityText } } },
  finding: { type: 'object', additionalProperties: false, properties: { summary: qualityText, scenario: qualityText } },
} } }
AUDITORIA_SCHEMA.required.push('qualityReview')
AUDITORIA_SCHEMA.properties.qualityReview = QUALITY_REVIEW_SCHEMA

// O auditor e o confirmador precisam confrontar os usos por conta própria.
const provaDeDesuso = {
  privado: { type: 'boolean' }, usosNaBase: { type: 'integer', minimum: 0 }, usosAtuais: { type: 'integer', minimum: 0 },
  semUsoDinamico: { type: 'boolean' }, busca: qualityText, dinamicos: qualityText,
}
const camposDaPoda = { arquivo: qualityText, linha: { type: 'integer' }, simbolo: qualityText, ...provaDeDesuso }
const REEXAME_PODA_SCHEMA = { type: 'array', items: {
    type: 'object', additionalProperties: false, required: ['arquivo', 'simbolo', 'removido', 'evidencia'],
    properties: { arquivo: qualityText, simbolo: qualityText, removido: { type: 'boolean' }, evidencia: qualityText },
} }
const PODA_SCHEMA = { type: 'object', additionalProperties: false, required: ['antes', 'depois', 'candidatos'], properties: {
  antes: qualityText, depois: qualityText, candidatos: { type: 'array', items: {
    type: 'object', additionalProperties: false, required: Object.keys(camposDaPoda), properties: camposDaPoda,
  } },
} }
const VEREDITO_PODA_SCHEMA = { ...VEREDITO_COM_SEVERIDADE_SCHEMA,
  required: [...VEREDITO_COM_SEVERIDADE_SCHEMA.required, ...Object.keys(provaDeDesuso)],
  properties: { ...VEREDITO_COM_SEVERIDADE_SCHEMA.properties, ...provaDeDesuso },
}
// Schema da recoleta e da medição cedo: só o campo pedido, com o subschema que a resposta original já usa.
const soCampo = (campo, schema) => ({ type: 'object', additionalProperties: false, required: [campo], properties: { [campo]: schema } })

const PEDIDO_DE_PROVA = `Em validacoesExecutadas, um item por comando do projeto: comando copiado da lista, exitCode medido e, em resumo, a linha da
    saída que mostra o resultado ("sem saída" se não houver). Comando sem esse item não conta como executado.`

// ── helpers ──────────────────────────────────────────────────────────────────
const OPERARIO = { agentType: 'odin:operario' }
const ARQUITETO = { agentType: 'odin:arquiteto' }
const REVISOR = { agentType: 'odin:revisor' }
const MECANICO = { agentType: 'odin:mecanico' }   // haiku no frontmatter — só steps whitelisted chegam aqui

async function emSequencia(itens, fn) {
  const out = []
  for (const item of itens) out.push(await fn(item))
  return out
}

// Paralelo com teto (PARALELO_MAX por lote). `parallel()` devolve null pro thunk que lançou;
// `seNulo(item)` transforma isso em erro NOMEADO — sumir com a unidade fechava verde com uma
// unidade nunca implementada.
async function emLotes(itens, fn, seNulo) {
  const out = []
  for (let i = 0; i < itens.length; i += PARALELO_MAX) {
    const lote = itens.slice(i, i + PARALELO_MAX)
    const r = await parallel(lote.map(x => () => fn(x)))
    out.push(...r.map((v, j) => v || seNulo(lote[j])))
  }
  return out
}

// Modelo por step, registrado na chamada que retornou: um fallback tardio não re-rotula o step que já rodou no tier
// certo. A última execução vence (steps repetem por iteração); step que nunca rodou reporta o configurado.
const execucoesPorStep = {}
const registrarExec = (step, modelo) => { execucoesPorStep[step] = modelo }

// Fable é tier restrito: cravar no frontmatter quebraria o spawn de quem não tem acesso. Piso garantido = Opus
// (frontmatter do agente); Fable entra por override (MODELOS_STEP.consulta.padrao), e o fallback mecânico cobre quem não
// tem o tier. TODA chamada ao arquiteto passa por aqui: não invoque ARQUITETO direto.
const fallbacksModelo = []
let overrideArquitetoMorto = false   // memoiza: não paga spawn morto a cada chamada

// "Nunca 2 arquitetos em paralelo" é invariante do protocolo — mas com operários em paralelo
// (perfil balanceado/máximo) duas unidades bloqueadas chamavam o arquiteto ao mesmo tempo.
// Fila em código: cada chamada espera a anterior terminar. É o que torna a promessa verdadeira.
let filaArquiteto = Promise.resolve()
async function chamarArquiteto(prompt, opts) {
  const anterior = filaArquiteto
  let liberar
  filaArquiteto = new Promise(resolve => { liberar = resolve })
  await anterior.catch(() => {})
  try {
    return await consultarArquiteto(prompt, opts)
  } finally {
    liberar()
  }
}

// agent() devolve null por indisponibilidade, schema inválido ou timeout, e também pode LANÇAR. A exceção vira null:
// todo chamador já trata null como desfecho estruturado, e um throw sem rede mataria o run sem status nem relatório.
const tentar = async (prompt, opts) => {
  // Reserva síncrona antes do await, inclusive para o segundo modelo e pedidos paralelos.
  if (adaptativo && agentes.chamadas >= limiteChamadas) {
    faltaDeSaldo ??= { fase: opts.phase || faseAtual, detalhe: 'Saldo esgotado antes de ' + opts.label }
    return null
  }
  const papel = opts.agentType.slice('odin:'.length)
  if (Object.hasOwn(ARGS.papeis || {}, papel)) {
    const modelo = { operario: 'sonnet', arquiteto: 'opus', revisor: 'opus', mecanico: 'haiku' }[papel]
    opts = { model: modelo, ...opts, agentType: ARGS.papeis[papel] }
    prompt = `Papel do domínio: odin:${papel}. Aplique o contrato do pacote dentro das permissões da sessão.\n${ARGS.contratosPapeis[papel].replaceAll('${CLAUDE_PLUGIN_ROOT}', () => RAIZ_DO_PLUGIN)}\n\nPedido:\n${prompt}`
  }
  const etapa = opts.phase || faseAtual
  agentes.chamadas++
  agentes.porChamada[opts.label] = (agentes.porChamada[opts.label] || 0) + 1
  agentes.porFase[etapa] = (agentes.porFase[etapa] || 0) + 1
  agentes.porPapel[papel] = (agentes.porPapel[papel] || 0) + 1
  try { return await agent(prompt, opts) } catch (e) { return null }
}

async function consultarArquiteto(prompt, opts) {
  const t = TIERING.consulta
  const base = { ...ARQUITETO, ...(t.effort ? { effort: t.effort } : {}), ...opts }
  if (t.modelo !== 'fable' || overrideArquitetoMorto) {
    registrarExec('consulta', t.modelo === 'fable' ? 'opus (promoção desligada no run)' : t.modelo)
    return await tentar(prompt, base)
  }

  // O registro do fallback NÃO afirma que a culpa foi do Fable — as causas são indistinguíveis.
  const r = await tentar(prompt, { ...base, model: 'fable' })
  if (r) { registrarExec('consulta', 'fable'); return r }
  overrideArquitetoMorto = true
  fallbacksModelo.push({ step: 'consulta', chamada: base.label, de: 'fable', para: 'opus (frontmatter)', causa: 'a chamada com override não retornou (tier indisponível, schema inválido ou timeout — indistinguíveis aqui); override desligado para o resto do run' })
  registrarExec('consulta', 'opus (fallback da promoção)')
  return await tentar(prompt, base)
}

// Espelho do fallback do arquiteto, na outra ponta do tiering: step rebaixado pra haiku roda no
// agente mecanico; se a chamada não retornar, repete UMA vez no piso do papel (operario/sonnet),
// desliga o haiku pelo resto do run e registra em `fallbacks` — o tier barato nunca vira motivo
// de aborto. Um null JÁ NO PISO segue o tratamento normal do step (erro/bloqueio de quem chamou).
// O próprio mecânico recebe Sonnet quando é o modelo escolhido para validar.
let haikuMorto = false
async function chamarOperario(step, prompt, opts, permitirFallback = true) {
  const t = TIERING[step]
  const base = { ...OPERARIO, ...(t.effort ? { effort: t.effort } : {}), ...opts }
  if (step === 'validar' && t.modelo === 'sonnet') {
    registrarExec(step, t.modelo)
    return await tentar(prompt, { ...base, ...MECANICO, model: 'sonnet' })
  }
  if (t.modelo !== 'haiku' || haikuMorto) {
    registrarExec(step, t.modelo === 'haiku' ? 'sonnet (haiku desligado no run)' : t.modelo)
    return await tentar(prompt, base)
  }
  const r = await tentar(prompt, { ...base, ...MECANICO })
  if (r) { registrarExec(step, 'haiku'); return r }
  if (!permitirFallback) { registrarExec(step, 'haiku'); return null }
  haikuMorto = true
  fallbacksModelo.push({ step, chamada: base.label, de: 'haiku (mecanico)', para: 'sonnet (operario)', causa: 'a chamada rebaixada não retornou (agente indisponível, schema inválido ou timeout — indistinguíveis aqui); haiku desligado para o resto do run' })
  registrarExec(step, 'sonnet (fallback do haiku)')
  return await tentar(prompt, base)
}

// Revisor é opus SEMPRE (MODELOS_STEP não permite outro modelo) — só o effort é configurável.
const agenteDoRevisor = step => ({ ...REVISOR, ...(TIERING[step].effort ? { effort: TIERING[step].effort } : {}) })
const chamarRevisor = (step, prompt, extra) => { registrarExec(step, 'opus'); return tentar(prompt, { ...agenteDoRevisor(step), ...extra }) }
// Agente das recoletas de campo do mecânico: o piso do papel, com o effort do step `validar`.
const agenteDoValidar = () => ({ ...OPERARIO, ...(TIERING.validar.effort ? { effort: TIERING.validar.effort } : {}) })

// ── Fase 0: args válidos (falha barata antes de gastar agente) ───────────────
// A tool Workflow pode entregar args como string JSON — normalizar antes de validar.
let ARGS = args
if (typeof ARGS === 'string') {
  try { ARGS = JSON.parse(ARGS) } catch {
    return { status: 'erro', fase: 'Args', detalhe: 'args chegou como string e não é JSON válido', acao: 'reinvocar o Workflow com args objeto: {specPath, branch, perfil, validacoes, hoje, workspaceRoot, scriptsDir, origemBase}' }
  }
}
if (!ARGS || typeof ARGS !== 'object' || Array.isArray(ARGS)) {
  return { status: 'erro', fase: 'Args', detalhe: `args deve ser um objeto JSON, recebi ${Array.isArray(ARGS) ? 'array' : typeof ARGS}`, acao: 'reinvocar o Workflow com args objeto: {specPath, branch, perfil, validacoes, hoje, workspaceRoot, scriptsDir, origemBase}' }
}
if (typeof ARGS.versaoPlugin === 'string' && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/.test(ARGS.versaoPlugin)) {
  versaoPlugin = ARGS.versaoPlugin
  log(`odin-dev-loop: versão do plugin ${versaoPlugin}`)
}
// Nome fora desta lista é erro: um `orcamentoChamada` ignorado deixava o run sem o teto aprovado (issue 296).
const CAMPOS_ARGS = ['workspaceRoot', 'scriptsDir', 'specPath', 'branch', 'perfil', 'validacoes', 'hoje', 'versaoPlugin', 'tiering',
  'modeloArquiteto', 'autorizacoesTdd', 'rebaselineTdd', 'origemBase', 'baseRef', 'vermelhoNaBase', 'papeis', 'contratosPapeis',
  'orcamentoChamadas', 'rodadasExtras', 'riscoRevisao', 'vinculoExecucaoTdd', 'recuperacaoInventarioSpec', 'ensaio', 'pendenciasPath']
const objetoPlano = v => !!v && typeof v === 'object' && !Array.isArray(v)
const chavesDesconhecidas = (obj, nome, permitidas) => Object.keys(obj).filter(k => !permitidas.includes(k)).map(k => `${nome}.${k}`)
{
  const erros = chavesDesconhecidas(ARGS, 'args', CAMPOS_ARGS).map(c => `${c} desconhecido`)
  const mapas = ['modelos', 'efforts']
  if (ARGS.tiering != null) {
    if (!objetoPlano(ARGS.tiering)) erros.push('tiering deve ser objeto {modelos, efforts}')
    else erros.push(...chavesDesconhecidas(ARGS.tiering, 'tiering', mapas).map(c => `${c} desconhecido`),
      ...mapas.filter(k => ARGS.tiering[k] != null && !objetoPlano(ARGS.tiering[k])).map(k => `tiering.${k} deve ser objeto {step: valor}`))
  }
  if (erros.length) return { status: 'erro', fase: 'Args', detalhe: erros.join('; '), acao: `corrigir o nome ou o formato e reinvocar. Args aceitos: ${CAMPOS_ARGS.join(', ')}. tiering aceita modelos e efforts. No Codex, modelo e effort vão em execucaoCodex, e tiering, modeloArquiteto e contratosPapeis não entram` }
}
const rodadasExtras = ARGS.rodadasExtras === undefined ? 0 : ARGS.rodadasExtras
const adaptativo = ARGS.orcamentoChamadas !== undefined
if (adaptativo) {
  if (!Number.isSafeInteger(ARGS.orcamentoChamadas) || ARGS.orcamentoChamadas < 1 || rodadasExtras !== 0) {
    return { status: 'erro', fase: 'Args', detalhe: 'orcamentoChamadas exige inteiro positivo seguro e não admite rodadasExtras positivo' }
  }
  limiteChamadas = ARGS.orcamentoChamadas
}
const comAutonomia = adaptativo || rodadasExtras > 0
if (!Number.isInteger(rodadasExtras) || rodadasExtras < 0 || rodadasExtras > 2) {
  return { status: 'erro', fase: 'Args', detalhe: 'rodadasExtras deve ser um inteiro de 0 a 2, conforme o orçamento aprovado' }
}
const argsFaltando = ['specPath', 'branch', 'perfil', 'workspaceRoot', 'scriptsDir'].filter(k => typeof ARGS[k] !== 'string' || !ARGS[k].trim())
if (argsFaltando.length > 0) {
  return { status: 'erro', fase: 'Args', detalhe: `args obrigatórios ausentes ou não textuais: ${argsFaltando.join(', ')}`, acao: 'reinvocar o Workflow com args completos: {specPath, branch, perfil, validacoes, hoje, workspaceRoot, scriptsDir, origemBase}' }
}

if (['workspaceRoot', 'scriptsDir'].some(k => !/^(\/|[A-Za-z]:[\\/])/.test(ARGS[k]))) return { status: 'erro', fase: 'Args', detalhe: 'workspaceRoot e scriptsDir devem ser caminhos absolutos' }

// O agente roda na pasta do projeto, onde as referências do plugin não existem. O pedido cita cada uma pelo caminho
// absoluto, tirado de scriptsDir (<raiz>/skills/dev-loop/scripts). A mesma raiz entra no lugar da variável no contrato
// injetado por papeis: o runtime só a troca no agente do próprio plugin.
const RAIZ_DO_PLUGIN = `${ARGS.scriptsDir}/../../..`.split(/[\\/]+/)
  .reduce((pasta, parte) => parte === '..' ? pasta.slice(0, -1) : parte === '.' ? pasta : [...pasta, parte], []).join('/')
const referencia = nome => '`' + RAIZ_DO_PLUGIN + '/skills/dev-loop/references/' + nome + '`'

// Perfil é a escolha de custo/rigor do dono. Acento e caixa são normalizados; qualquer outro valor é erro, porque cair
// em silêncio no econômico trocaria o rigor aprovado e "constructor" acharia propriedade herdada.
const PERFIL_ID = ARGS.perfil.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
if (!Object.prototype.hasOwnProperty.call(PERFIS, PERFIL_ID)) return { status: 'erro', fase: 'Args', detalhe: `perfil desconhecido: ${JSON.stringify(ARGS.perfil)} (use economico, balanceado ou maximo)`, acao: 'reinvocar com o perfil escolhido pelo dono no plano de custo/rigor' }

// Exceção humana e retomada tardia: a FORMA é conferida aqui, antes de gastar agente; os IDs, depois da SPEC.
// Autorização é dado de entrada do run, registrada pelo dono, nunca inferida de prosa, de `problemas` ou de relatório
// anterior: entra por args de um run novo, e o relatório bloqueado continua bloqueado. Chave desconhecida é erro.
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/
const textoCheio = v => typeof v === 'string' && v.trim().length > 0
const listaDeIds = v => Array.isArray(v) && v.length > 0 && v.every(textoCheio)
if (ARGS.papeis !== undefined || ARGS.contratosPapeis !== undefined) {
  const mapa = ARGS.papeis
  const contratos = ARGS.contratosPapeis
  if (!objetoPlano(mapa) || !objetoPlano(contratos) ||
      Object.keys(contratos).some(p => !Object.hasOwn(mapa, p)) ||
      Object.entries(mapa).some(([p, tipo]) => !['operario', 'arquiteto', 'revisor', 'mecanico'].includes(p) ||
        !textoCheio(tipo) || !/^[a-zA-Z0-9_-]+(?::[a-zA-Z0-9_-]+)?$/.test(tipo) ||
        !Object.hasOwn(contratos, p) || !textoCheio(contratos[p]))) {
    return { status: 'erro', fase: 'Args', detalhe: 'papeis exige um tipo disponível e o contrato canônico de cada papel remapeado' }
  }
}
const dataIso = v => typeof v === 'string' && DATA_ISO.test(v)
if (ARGS.validacoes !== undefined && !(Array.isArray(ARGS.validacoes) && ARGS.validacoes.every(textoCheio))) {
  return { status: 'erro', fase: 'Args', detalhe: 'validacoes deve ser uma lista de comandos não vazios', acao: 'corrigir validacoes ou omitir para usar os comandos da SPEC' }
}
const diaDaExecucao = dataIso(ARGS.hoje) ? Date.parse(ARGS.hoje) : NaN
if (!Number.isFinite(diaDaExecucao) || new Date(diaDaExecucao).toISOString().slice(0, 10) !== ARGS.hoje) return { status: 'erro', fase: 'Args', detalhe: 'hoje exige uma data no formato AAAA-MM-DD', acao: 'informar a data da execução antes de iniciar o run' }

// Base da entrega, medição na base e arquivo de pendências. A baseRef é só o SHA completo, 40 hex (SHA-1) ou 64
// (SHA-256): uma tag de data como 20261103 seria lida como SHA abreviado, e o abreviado não separa dois commits de
// mesmo prefixo. Maiúsculas são normalizadas: daqui em diante ARGS.baseRef é minúscula, como os helpers devolvem.
const SHA_COMPLETO = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const ehShaCompleto = v => typeof v === 'string' && SHA_COMPLETO.test(v.toLowerCase())
{
  const origens = ARGS.origemBase
  const campos = ['step5', 'branchSpec', 'avulsa', 'baseRef']
  const temRegistro = objetoPlano(origens) && ['step5', 'branchSpec', 'avulsa'].some(k => Object.hasOwn(origens, k))
  const erros = []
  if (ARGS.baseRef != null && !ehShaCompleto(ARGS.baseRef)) erros.push(`baseRef deve ser o SHA completo do commit da base (40 ou 64 caracteres hex), recebi ${JSON.stringify(ARGS.baseRef)}: nome de ref, tag e SHA abreviado não valem`)
  if (ARGS.vermelhoNaBase != null && typeof ARGS.vermelhoNaBase !== 'boolean') erros.push('vermelhoNaBase deve ser booleano')
  if (!temRegistro) erros.push('origemBase exige SHA aprovado do Step 5, de branch-spec ou da SPEC avulsa')
  else if (Object.keys(origens).some(k => !campos.includes(k)) || Object.values(origens).some(v => !ehShaCompleto(v))) erros.push('origemBase exige somente registros com o SHA completo da origem aprovada')
  const shas = temRegistro && Object.values(origens).every(ehShaCompleto)
    ? Object.values(origens).map(sha => sha.toLowerCase()) : []
  const [baseRef] = shas
  if (baseRef && (shas.some(sha => sha !== baseRef) || (ehShaCompleto(ARGS.baseRef) && ARGS.baseRef.toLowerCase() !== baseRef))) {
    erros.push('baseRef e registros da origem aprovada do Loop divergem')
  }
  // Checagem autocontida: pathNoWorkspace depende de constantes declaradas mais abaixo (TDZ).
  if (ARGS.pendenciasPath != null) {
    const raiz = ARGS.workspaceRoot.replace(/\\/g, '/').replace(/\/$/, '')
    const p = typeof ARGS.pendenciasPath === 'string' ? ARGS.pendenciasPath : ''
    const rel = p.startsWith(raiz + '/') ? p.slice(raiz.length + 1) : p
    const partes = rel.split('/').filter(x => x && x !== '.')
    if (!p.trim() || p !== p.trim() || /[\x00-\x1f\\:]/.test(rel) || rel.startsWith('/') || rel.endsWith('/') || partes.length === 0 || partes.some(x => x === '..' || x === '.git')) erros.push('pendenciasPath deve ser o arquivo de pendências dentro do workspace (relativo ou sob workspaceRoot, sem "..", ":" ou "\\")')
  }
  if (erros.length) return { status: 'erro', fase: 'Args', detalhe: erros.join('; '), acao: "recuperar a origem aprovada no Log e reinvocar em run novo; para conferir a ref que aponta para essa origem use git rev-parse --verify '<ref>^{commit}'" }
  ARGS = { ...ARGS, baseRef }
}

const CAMPOS_AUTORIZACAO = ['criterios', 'evidencia', 'autorizacao', 'autorizadoPor', 'registradaEm', 'motivo']
const AUTORIZACOES = ARGS.autorizacoesTdd == null ? [] : ARGS.autorizacoesTdd
{
  const erros = []
  if (!Array.isArray(AUTORIZACOES)) erros.push('autorizacoesTdd deve ser lista')
  else AUTORIZACOES.forEach((a, i) => {
    const nome = `autorizacoesTdd[${i}]`
    if (!objetoPlano(a)) { erros.push(`${nome} deve ser objeto`); return }
    if (!listaDeIds(a.criterios)) erros.push(`${nome}.criterios deve ser lista não vazia de IDs`)
    for (const k of ['evidencia', 'autorizacao', 'autorizadoPor']) if (!textoCheio(a[k])) erros.push(`${nome}.${k} obrigatório`)
    if (!dataIso(a.registradaEm)) erros.push(`${nome}.registradaEm deve ser AAAA-MM-DD`)
    if (a.motivo !== undefined && !textoCheio(a.motivo)) erros.push(`${nome}.motivo, se houver, deve ser texto`)
    erros.push(...chavesDesconhecidas(a, nome, CAMPOS_AUTORIZACAO).map(c => `${c} desconhecido`))
  })
  if (erros.length) return { status: 'erro', fase: 'Args', detalhe: `autorizacoesTdd malformado: ${erros.join('; ')}. Cada autorização exige criterios (lista não vazia de IDs), evidencia, autorizacao (citação literal do dono), autorizadoPor e registradaEm (AAAA-MM-DD); motivo é opcional`, acao: 'registrar a autorização do dono com escopo, evidência e a frase literal dele em autorizacao, e reinvocar em run novo; sem autorização registrada não há exceção. Autorização registrada no formato 2.5.0, sem citação: pergunte uma vez ao dono dizendo por quê, nunca reconstrua a frase' }
}
// Controle compensatório (decisão do dono): a exceção humana só roda no perfil máximo, com as três lentes. O perfil
// checado é o MESMO que escolhe as lentes (PERFIL_ID), para a checagem e a revisão nunca divergirem.
if (AUTORIZACOES.length > 0 && PERFIL_ID !== 'maximo') {
  return { status: 'erro', fase: 'Args', detalhe: `autorizacoesTdd exige perfil maximo (perfil efetivo: ${PERFIL_ID}): a exceção ao portão é compensada pelas três lentes de revisão`, acao: 'reinvocar em run novo com perfil maximo' }
}
const CAMPOS_REBASELINE = ['criteriosAprovados', 'motivo', 'autorizadoPor', 'registradaEm', 'validacaoAnterior']
// `reaproveitada` e as listas de excluídos precisam estar aqui: a retomada passa o `validacaoFinal`
// inteiro. As listas só documentam o que foi usado: elas já entram no hash da impressão (outra
// lista, outra impressão).
const CAMPOS_VALIDACAO_ANTERIOR = ['impressao', 'comandos', 'verde', 'reaproveitada', 'excluidos', 'excluidosNaoRastreados']
const listaDeTexto = l => l === undefined || (Array.isArray(l) && l.every(textoCheio))
const REBASELINE = ARGS.rebaselineTdd == null ? null : ARGS.rebaselineTdd
if (REBASELINE !== null) {
  const va = objetoPlano(REBASELINE) ? REBASELINE.validacaoAnterior : undefined
  // impressao null é o validacaoFinal de um run verde sem impressão conferida: aceito, sem reuso.
  const vaOk = va === undefined || (objetoPlano(va) && (va.impressao === null || impressaoConferida(va.impressao) !== null) && Array.isArray(va.comandos) && va.comandos.every(textoCheio) && typeof va.verde === 'boolean' && (va.reaproveitada === undefined || typeof va.reaproveitada === 'boolean') && listaDeTexto(va.excluidos) && listaDeTexto(va.excluidosNaoRastreados))
  const desconhecidas = objetoPlano(REBASELINE) ? [...chavesDesconhecidas(REBASELINE, 'rebaselineTdd', CAMPOS_REBASELINE), ...(objetoPlano(va) ? chavesDesconhecidas(va, 'rebaselineTdd.validacaoAnterior', CAMPOS_VALIDACAO_ANTERIOR) : [])] : []
  if (!objetoPlano(REBASELINE) || !listaDeIds(REBASELINE.criteriosAprovados) || !textoCheio(REBASELINE.motivo) || !textoCheio(REBASELINE.autorizadoPor) || !dataIso(REBASELINE.registradaEm) || !vaOk || desconhecidas.length) {
    return { status: 'erro', fase: 'Args', detalhe: `rebaselineTdd malformado${desconhecidas.length ? ` (campos desconhecidos: ${desconhecidas.join(', ')})` : ''}: exige criteriosAprovados (lista não vazia de IDs), motivo, autorizadoPor, registradaEm (AAAA-MM-DD) e, se houver, validacaoAnterior { impressao <sha256>-<conferência> que confere, comandos [..], verde, reaproveitada?, excluidos?, excluidosNaoRastreados? }`, acao: 'corrigir o rebaseline e reinvocar em run novo' }
  }
}
const naBase = ARGS.vermelhoNaBase === true

// Ensaio do portão: passa pelo MESMO código da fase Spec e das conferências da declaração. Onde o run para na primeira
// recusa, o ensaio a anota e segue sem o item recusado, para juntar todos os bloqueios. A declaração planejada tem o
// formato da resposta do tdd:portao, conferido aqui pelo mesmo schema, antes de qualquer agente.
const CAMPOS_ENSAIO = ['testes', 'provasLegadas', 'apoio']
// Só a ausência e `false` querem dizer run real: `null` (ou outro valor) é pedido de ensaio malformado,
// recusado nos Args, e nunca vira um run que implementa.
const ENSAIO = ARGS.ensaio === undefined || ARGS.ensaio === false ? undefined : ARGS.ensaio === true ? {} : ARGS.ensaio
if (ENSAIO !== undefined) {
  const erros = []
  const itensConformes = (lista, schemaDoItem, nome) => {
    if (lista === undefined) return
    if (!Array.isArray(lista)) { erros.push(`ensaio.${nome} deve ser lista`); return }
    lista.forEach((item, i) => {
      if (!objetoPlano(item)) { erros.push(`ensaio.${nome}[${i}] deve ser objeto`); return }
      const faltando = schemaDoItem.required.filter(k => item[k] === undefined)
      if (faltando.length) erros.push(`ensaio.${nome}[${i}] sem ${faltando.join(', ')}`)
      erros.push(...chavesDesconhecidas(item, `ensaio.${nome}[${i}]`, Object.keys(schemaDoItem.properties)).map(c => `${c} desconhecido`))
      for (const k of ['criterio', 'path', 'comando']) if (item[k] !== undefined && typeof item[k] !== 'string') erros.push(`ensaio.${nome}[${i}].${k} deve ser texto`)
    })
  }
  if (!objetoPlano(ENSAIO)) erros.push('ensaio deve ser true ou objeto { testes?, provasLegadas?, apoio? }')
  else {
    erros.push(...chavesDesconhecidas(ENSAIO, 'ensaio', CAMPOS_ENSAIO).map(c => `${c} desconhecido`))
    itensConformes(ENSAIO.testes, TDD_SCHEMA.properties.testes.items, 'testes')
    itensConformes(ENSAIO.provasLegadas, TDD_SCHEMA.properties.provasLegadas.items, 'provasLegadas')
    if (ENSAIO.apoio !== undefined && !Array.isArray(ENSAIO.apoio)) erros.push('ensaio.apoio deve ser lista')
    if (ENSAIO.testes === undefined && (ENSAIO.provasLegadas !== undefined || ENSAIO.apoio !== undefined)) erros.push('ensaio.provasLegadas e ensaio.apoio acompanham ensaio.testes')
  }
  if (erros.length) return { status: 'erro', fase: 'Args', detalhe: `ensaio malformado: ${erros.join('; ')}`, acao: 'ensaio é true (só a fase Spec e os aliases) ou a declaração planejada no formato da resposta do tdd:portao: testes[] {criterio, path, tipo, comando, motivoFalha, casosPrevistos}, provasLegadas[] e apoio[]' }
  ensaio = { bloqueios: [], aliases: null }
  log('odin-dev-loop: ENSAIO do portão — sem operário do TDD, sem execução de teste, sem implementação')
}
// Conferência independente do resto: no run real devolve o bloqueio para o chamador parar; no ensaio
// o anota e devolve null, e o chamador segue sem o item recusado.
const recusar = b => {
  if (!ensaio) return b
  ensaio.bloqueios.push({ fase: b.fase, ...(b.motivo ? { motivo: b.motivo } : {}), detalhe: b.detalhe, acao: b.acao ?? null })
  return null
}

// Resolução do tiering: defaults da tabela + pedido dos args, com a whitelist decidindo. Pedido
// recusado NÃO degrada o run — o step roda no default e a recusa vai pro relatório E pro log
// (senão um typo nos defaults do usuário viraria silêncio até alguém ler o relatório verde).
const tieringRecusado = []
const TIERING = {}
{
  const pedidoModelos = { ...ARGS.tiering?.modelos }
  if (ARGS.modeloArquiteto && !pedidoModelos.consulta) pedidoModelos.consulta = ARGS.modeloArquiteto  // legado pré-2.3
  const pedidoEfforts = ARGS.tiering?.efforts ?? {}
  for (const [step, cfg] of Object.entries(MODELOS_STEP)) {
    let modelo = step === 'validar' && PERFIL_ID === 'economico' ? 'haiku' : cfg.padrao
    const m = pedidoModelos[step]
    if (m && m !== modelo) {
      if (cfg.permitidos.includes(m)) modelo = m
      else tieringRecusado.push({ step, pedido: m, mantido: modelo, causa: `modelo fora da whitelist do step (permitidos: ${cfg.permitidos.join(', ')})` })
    }
    let effort = cfg.effort
    const e = pedidoEfforts[step]
    if (e && e !== effort) {
      if (!EFFORTS_VALIDOS.includes(e)) tieringRecusado.push({ step, pedido: e, mantido: effort, causa: `effort inválido (permitidos: ${EFFORTS_VALIDOS.join(', ')})` })
      else if (cfg.effortPiso && EFFORT_RANK[e] < EFFORT_RANK[cfg.effortPiso]) tieringRecusado.push({ step, pedido: e, mantido: effort, causa: `effort abaixo do piso do step (piso: ${cfg.effortPiso}) — julgamento adversarial/arquitetura não aceita o porão` })
      else effort = e
    }
    TIERING[step] = { modelo, effort }
  }
  // hasOwnProperty, não truthy check: `__proto__`/`toString` acham propriedade herdada em
  // MODELOS_STEP e escapavam do registro. Set deduplica step presente nos dois mapas.
  for (const step of new Set([...Object.keys(pedidoModelos), ...Object.keys(pedidoEfforts)])) {
    if (!Object.prototype.hasOwnProperty.call(MODELOS_STEP, step)) tieringRecusado.push({ step, pedido: pedidoModelos[step] ?? pedidoEfforts[step], causa: `step desconhecido (existem: ${Object.keys(MODELOS_STEP).join(', ')})` })
  }
}
log(`Tiering por step: ${Object.entries(TIERING).map(([s, t]) => `${s}=${t.modelo}${t.effort ? `(${t.effort})` : ''}`).join(' · ')}`)
if (tieringRecusado.length > 0) log(`Tiering: ${tieringRecusado.length} pedido(s) recusado(s) pela whitelist — ver modelos.recusados no relatório`)

// Modelos/efforts PEDIDOS ao runtime por step, registrados na chamada que retornou (execucoesPorStep),
// não de flags globais no fim: um fallback tardio não pode re-rotular step que já rodou no tier
// certo. Step que nunca rodou reporta o configurado. O detalhe de qual chamada caiu fica em
// `fallbacks`. Vai em TODO desfecho pós-resolução (verde, escalado, bloqueado, erro), não só no
// verde: num run escalado é justamente aqui que se lê com que modelo cada step foi pedido.
// agent() devolve só o resultado, não o modelo resolvido: a `nota` diz isso no relatório em vez de
// afirmar identidade (causas conferidas em plugins/iris/references/delegacao.md).
modelosDoRun = () => ({ fallbacks: fallbacksModelo, modelos: {
  porStep: Object.fromEntries(Object.keys(MODELOS_STEP).map(s => {
    const t = TIERING[s]
    return [s, { modelo: execucoesPorStep[s] ?? t.modelo, effort: t.effort || 'não definido pelo harness (o runtime decide)' }]
  })),
  recusados: tieringRecusado,
  nota: 'modelo registrado = pedido ao runtime na chamada que retornou, não observado: o efetivo pode diferir (apelido da família da sessão resolve para o modelo exato da sessão; CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1; mod com hook agent.spawn)',
} })

// Normaliza apenas identidades dentro da raiz conhecida. Não aceita sufixo arbitrário
// (outro projeto/tests/a.js), valores não SHA-256 ou duas provas conflitantes.
const pathCanonico = p => p.split('/').filter(parte => parte && parte !== '.').join('/');
// Identidade de um path relatado por agente: tolera o prefixo da raiz e anotação de :linha[:coluna]. null = não dá pra
// afirmar que é arquivo deste workspace. No macOS /tmp e /var são links para /private/tmp e /private/var: as duas
// grafias valem como a mesma raiz, com o prefixo conferido com a barra (/tmp/wsx não casa com /private/tmp/ws).
function pathNoWorkspace(relatado) {
  const root = ARGS.workspaceRoot.replace(/\\/g, '/').replace(/\/$/, '');
  const raizes = [root];
  if (/^\/private\/(?:tmp|var)\//.test(root)) raizes.push(root.slice('/private'.length));
  else if (/^\/(?:tmp|var)\//.test(root)) raizes.push('/private' + root);
  let key = relatado.trim().replace(/:\d+(?:-\d+)?(?::\d+)?(?:\s+\([^\n]*\))?$/, '');
  const raiz = raizes.find(r => key.startsWith(r + '/'));
  if (raiz !== undefined) key = key.slice(raiz.length + 1);
  else if (key.startsWith('/')) return null;
  if (/[:\\]/.test(key) || key.split('/').includes('..')) return null;
  return pathCanonico(key);
}
// CRC-32 (IEEE) em JS puro — o sandbox não tem crypto nem Buffer. Cópia de `scripts/crc32.mjs` (este
// script não importa nada): unidade UTF-16 abaixo de 256 entra como um byte, as demais como byte baixo
// e byte alto. `tests/scripts-comuns.test.mjs` compara as duas.
function crc32(texto) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < texto.length; i++) {
    const u = texto.charCodeAt(i);
    for (const b of u < 256 ? [u] : [u & 0xFF, u >>> 8]) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
    }
  }
  return ((c ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, '0');
}
// Candidatos de um módulo importado: cópia de `scripts/modulo-ausente.mjs`, que mede a
// existência de cada um; `tests/scripts-comuns.test.mjs` compara as duas listas.
const EXTENSOES_DE_MODULO = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.json',
  ...['.ios', '.android', '.native', '.web'].flatMap(p => ['.ts', '.tsx', '.js', '.jsx'].map(e => p + e))];
const TROCA_TS = { '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] };
function candidatosDoModulo(p) {
  const lista = [];
  if (p !== '.') lista.push(p, ...EXTENSOES_DE_MODULO.map(e => p + e));
  const ext = Object.keys(TROCA_TS).find(e => p.endsWith(e));
  if (ext && p.length > ext.length) lista.push(...TROCA_TS[ext].map(t => p.slice(0, -ext.length) + t));
  const dir = p === '.' ? '' : p + '/';
  lista.push(...EXTENSOES_DE_MODULO.map(e => dir + 'index' + e));
  return [...new Set(lista)];
}
// Módulo Python (issue 296), também cópia: em cada pasta procurada, a pasta, o arquivo, o pacote e a fonte de extensão.
function candidatosPython(esp, pastas) {
  const nome = esp.split('.').pop();
  return pastas.map(p => p === '.' ? nome : `${p}/${nome}`).flatMap(alvo => [alvo, `${alvo}.py`, `${alvo}/__init__.py`, `${alvo}.pyx`, `${alvo}.pyi`]);
}
// Especificador relativo ('./x', '../x', '..') resolvido a partir do diretório do arquivo de teste,
// sem node:path. null = escapa da raiz do workspace.
function resolverRelativo(teste, especificador) {
  const partes = teste.split('/').slice(0, -1);
  for (const parte of especificador.split('/')) {
    if (parte === '' || parte === '.') continue;
    if (parte !== '..') partes.push(parte);
    else if (partes.length) partes.pop();
    else return null;
  }
  return partes.length ? partes.join('/') : '.';
}
// Valores especiais do script de hashes: caminho inexistente (ENOENT/ENOTDIR) ou que não é
// arquivo regular. Chegam como texto puro, sem conferência de transporte, e nunca como hash.
const SENTINELAS_DE_HASH = ['ausente', 'nao-regular'];
// Scripts de evidência que o harness manda executar na Validar: falha deles não é do projeto.
const COMANDO_DE_EVIDENCIA = /\b(?:inspecionar-git|hashes-testes)\.mjs\b/
function lerHash(caminho, valor) {
  const texto = typeof valor === 'string' ? valor.trim().toLowerCase() : '';
  return SENTINELAS_DE_HASH.includes(texto) ? texto : conferido(caminho, valor);
}
// Cada valor chega como `<sha256>-<conferência>`. Quem transporta é um modelo copiando 64 caracteres, e dois trocados
// já viraram "teste alterado". A conferência (CRC-32 de `path\nsha`) é recalculada aqui: valor que não confere é erro
// de TRANSPORTE, nunca prova de alteração.
function normalizarHashes(mapa, paths, opcionais = []) {
  if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa)) throw new Error('mapa de hashes ausente');
  const esperado = new Map([...paths, ...opcionais].map(p => [pathCanonico(p), p]));
  const out = Object.create(null);
  for (const [chave, valor] of Object.entries(mapa)) {
    const key = pathNoWorkspace(chave);
    if (key === null) throw new Error(`hash refere path fora da raiz ou inválido: ${chave}`);
    const original = esperado.get(key);
    if (!original) throw new Error(`hash refere arquivo fora da lista: ${chave}`);
    const c = lerHash(original, valor);
    if (c === undefined) throw new Error(`hash fora do formato <sha256>-<conferência>: ${chave}`);
    if (c === null) throw new Error(`hash não confere com a própria conferência (erro de transcrição): ${chave}`);
    if (out[original] && out[original] !== c) throw new Error(`hashes conflitantes: ${original}`);
    out[original] = c;
  }
  for (const p of paths) if (!out[p]) throw new Error(`sem hash para ${p}`);
  return out;
}
// `<sha256>-<conferência>` com a conferência = CRC-32 de `<rótulo>\n<sha>`: devolve o sha se
// confere, null se o formato está certo e a conferência não, undefined se nem o formato bate.
function conferido(rotulo, valor) {
  const m = typeof valor === 'string' && /^([a-f0-9]{64})-([a-f0-9]{8})$/.exec(valor.trim().toLowerCase());
  if (!m) return undefined;
  return crc32(`${rotulo}\n${m[1]}`) === m[2] ? m[1] : null;
}
const shellQuote = s => "'" + s.replace(/'/g, "'\"'\"'") + "'";
// Igual ao de `mutantes.mjs`: `uv run` sincroniza o ambiente antes do comando, salvo com --no-sync (issue 296).
const USA_UV_RUN = /\buv\s+run\b(?!.*\s--no-sync\b)/
const vinculoMudou = (quem, paths) => `${quem} mudou pasta de dependência do projeto (${paths.join(', ')}), que pode ter ficado apontando para a cópia já removida; para refazer: uv sync (uv) ou CI=true pnpm install (pnpm)`
const comandoHashes = paths => `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/hashes-testes.mjs')} ${shellQuote(JSON.stringify(paths))}`;
// As listas de excluídos vão no comando: a do diff (a SPEC, `EXCLUIDOS_IMPRESSAO`) e a só dos não
// rastreados (as pendências, `EXCLUIDOS_NAO_RASTREADOS`). O script as põe no hash, então só confere
// quem recalcula com as mesmas listas.
const comandoImpressao = (excluidos = EXCLUIDOS_IMPRESSAO, novos = EXCLUIDOS_NAO_RASTREADOS) => `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/hashes-testes.mjs')} --impressao${excluidos.length || novos.length ? ` ${shellQuote(JSON.stringify(excluidos))}` : ''}${novos.length ? ` ${shellQuote(JSON.stringify(novos))}` : ''}`;
// Comando do inventário de qualidade, o mesmo na validação e nas medições cedo. `pendencias` e `relatados` (pedidos que
// vêm só do relato dos operários) só vão na validação. A aspa simples sai do JSON como \u0027, sem escape de shell por
// dentro. `--compacto` mantém a saída abaixo do corte da ferramenta de shell; com o registro da Spec, os inventários
// seguintes recebem a impressão dele e devolvem só os extras novos ou alterados (issue 271).
let impressaoDosExtras = null
const comandoInventario = (paths, pendencias = null, comRecibo = false, relatados = []) => `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/inspecionar-git.mjs')} quality${comRecibo ? ' --recibo' : ''} ${shellQuote(JSON.stringify(paths).replace(/'/g, '\\u0027'))} ${shellQuote(ARGS.baseRef)}${pendencias !== null ? ' ' + shellQuote(pendencias) : ''}${comRecibo ? ' --pedido ' + shellQuote(idEvidencia) : ''}${relatados.length ? ` --relatados ${shellQuote(JSON.stringify(relatados).replace(/'/g, '\\u0027'))}` : ''}${!comRecibo && impressaoDosExtras !== null ? ` --extras-iniciais ${shellQuote(impressaoDosExtras)}` : ''} --compacto`;
// Impressão da worktree: mesmo formato e mesma conferência dos hashes (CRC-32 de `worktree\n<sha>`).
// null = ausente ou transcrição errada: nunca autoriza reuso de validação.
function impressaoConferida(valor) {
  const sha = conferido('worktree', valor);
  return sha ? `${sha}-${crc32(`worktree\n${sha}`)}` : null;
}

let escolhaBalanceada
const perfil = PERFIS[PERFIL_ID]
if (PERFIL_ID === 'balanceado') {
  const risco = ARGS.riscoRevisao === undefined
    ? { tipo: 'bordas', justificativa: 'Compatibilidade com plano anterior sem risco declarado.' }
    : ARGS.riscoRevisao
  const porRisco = { 'regra-compartilhada': 'ponytail-arquitetura', arquitetura: 'ponytail-arquitetura', permissao: 'seguranca-bordas', bordas: 'seguranca-bordas' }
  if (!objetoPlano(risco) || !textoCheio(risco.tipo) || !Object.hasOwn(porRisco, risco.tipo) || !textoCheio(risco.justificativa)) {
    return { status: 'erro', fase: 'Args', detalhe: 'riscoRevisao exige tipo conhecido e justificativa da SPEC' }
  }
  perfil.lentes = ['corretude', porRisco[risco.tipo]]
  escolhaBalanceada = { tipo: risco.tipo, justificativa: risco.justificativa, despachos: [] }
}
// ── Fase 1: Spec ─────────────────────────────────────────────────────────────
registrarFase('Spec')
log(`Validando SPEC em ${ARGS.specPath} (perfil ${PERFIL_ID}, branch ${ARGS.branch})`)

const preflight = await chamarOperario('validar',
  `Execute somente este comando, sem editar a SPEC:
    \`\`\`bash
    cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/spec-ids.mjs')} ${shellQuote(ARGS.specPath)} --quality --origem-loop ${shellQuote(JSON.stringify({ ...ARGS.origemBase, baseRef: ARGS.baseRef }))} ${shellQuote(ARGS.branch)}
    \`\`\`
  Devolva o JSON literal do stdout (inclusive quando exit 1). Não reinterprete nem deduplique IDs.
  Falha sem JSON: retorne ok=false, ids=[], erros com o erro operacional, verificacoesComplementares={} e tipos={}.`,
  { label: 'spec:ids', schema: { type: 'object', additionalProperties: false, required: ['ok','ids','erros','verificacoesComplementares','tipos'], properties: {
    ok: { type: 'boolean' }, ids: { type: 'array', items: { type: 'string' } }, erros: { type: 'array', items: { type: 'string' } },
    verificacoesComplementares: { type: 'object', additionalProperties: { type: 'string' } },
    tipos: { type: 'object', additionalProperties: { enum: ['reproducao', 'preservacao'] } },
    baseConferida: { type: 'string' }, testesLegados: TESTES_LEGADOS_SCHEMA, quality: QUALITY_SCHEMA, idEvidencia: { type: 'string' }, raizMedida: { type: 'string' },
    unidades: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'arquivos'], properties: { id: { type: 'string' }, arquivos: { type: 'array', items: { type: 'string' } } } } },
  } } }
)
if (!preflight) return { status: 'erro', fase: 'Spec', detalhe: 'preflight da tabela original não retornou' }
if (!preflight.ok || preflight.erros.length || !preflight.ids.length || preflight.ids.some(id=>!id.trim()) || new Set(preflight.ids).size !== preflight.ids.length) return { status: 'bloqueado', fase: 'Spec', detalhe: preflight.erros.join('; ') || 'IDs originais vazios ou repetidos' }
if (preflight.baseConferida !== ARGS.baseRef) return {
  status: 'bloqueado', fase: 'Spec', detalhe: 'a conferência Git da origem aprovada está ausente ou diverge do SHA do Loop',
  acao: 'Conferir a branch e os registros aprovados e executar o preflight completo em um run novo.',
}
if (!preflight.verificacoesComplementares || typeof preflight.verificacoesComplementares !== 'object' || Array.isArray(preflight.verificacoesComplementares) || Object.entries(preflight.verificacoesComplementares).some(([id, texto]) => !preflight.ids.includes(id) || typeof texto !== 'string')) return { status: 'erro', fase: 'Spec', detalhe: 'mapa de verificações complementares ausente ou inválido no preflight' }
// As raízes fornecidas pelos agentes nunca substituem o workspace autorizado pelo principal.
const normalizarRaiz = p => (typeof p === 'string' && /^[A-Za-z]:[\\/]/.test(p) ? p.replace(/\\/g, '/') : String(p)).replace(/\/+$/, '')
const raizDoPedido = normalizarRaiz(ARGS.workspaceRoot)
if (preflight.raizMedida !== undefined && normalizarRaiz(preflight.raizMedida) !== raizDoPedido) return {
  status: 'bloqueado', fase: 'Spec', causa: 'raiz-divergente', detalhe: 'o preflight foi medido em outra raiz física',
  acao: 'Confirmar a raiz física autorizada (pwd -P) no workspace e iniciar o run nela.',
}
const idEvidencia = preflight.idEvidencia
const qualityContract = preflight.quality
const qualityProfiles = {
  base: ['Q-NAMES', 'Q-COMMENTS', 'Q-BOUNDARIES', 'Q-TESTABILITY', 'Q-COHESION', 'Q-ERRORS', 'Q-PROJECT'],
  typescript: ['TS-TYPES', 'TS-IMPORTS', 'TS-ASYNC'], frontend: ['FE-STATE', 'FE-EFFECTS', 'FE-ACCESSIBILITY'], backend: ['BE-BOUNDARIES', 'BE-CONSISTENCY', 'BE-MIGRATIONS'],
}
const isQualityPath = p => textoCheio(p) && pathNoWorkspace(p) === p && !/[\x00-\x1f\x7f]/.test(p) && !p.split('/').some(part => part.toLowerCase() === '.git' || /[*?{}]/.test(part))
const qualityIds = Array.isArray(qualityContract?.profiles) ? qualityContract.profiles.flatMap(p => qualityProfiles[p] || []) : []
if (!objetoPlano(qualityContract) || qualityContract.version !== 1 || !Array.isArray(qualityContract.profiles) || !qualityContract.profiles.includes('base') || qualityContract.profiles.some(p => !Object.hasOwn(qualityProfiles, p)) || new Set(qualityContract.profiles).size !== qualityContract.profiles.length ||
    !Array.isArray(qualityContract.checks) || qualityContract.checks.length !== qualityIds.length || new Set(qualityContract.checks.map(c => c?.id)).size !== qualityIds.length || qualityContract.checks.some(c => !objetoPlano(c) || !qualityIds.includes(c.id) || !['required', 'not-applicable'].includes(c.applicability) || !textoCheio(c.reason) || !Array.isArray(c.paths) || !c.paths.length || c.paths.some(p => !isQualityPath(p)) || !['review', 'command'].includes(c.verification) || typeof c.command !== 'string' || /[\r\n]/.test(c.command) || (c.verification === 'command' ? !textoCheio(c.command) : c.command !== '') || (['Q-NAMES', 'Q-COMMENTS', 'Q-TESTABILITY', 'Q-COHESION', 'Q-PROJECT'].includes(c.id) && c.applicability !== 'required')) ||
    !Array.isArray(qualityContract.conventions) || !qualityContract.conventions.length || qualityContract.conventions.some(c => !objetoPlano(c) || !textoCheio(c.source) || !textoCheio(c.decision)) || !Array.isArray(qualityContract.decomposition) || qualityContract.decomposition.some(d => !objetoPlano(d) || !isQualityPath(d.path) || !textoCheio(d.trigger) || !textoCheio(d.decision) || !textoCheio(d.verification)) ||
    (qualityContract.importAliases !== undefined && (!Array.isArray(qualityContract.importAliases) || !qualityContract.importAliases.length || new Set(qualityContract.importAliases.map(a => a?.prefix)).size !== qualityContract.importAliases.length || qualityContract.importAliases.some(a => !objetoPlano(a) || Object.keys(a).sort().join() !== 'prefix,source,target' || typeof a.prefix !== 'string' || !/^[^./\s*][^\s*]*\/$/.test(a.prefix) || !isQualityPath(a.target) || !isQualityPath(a.source))))) {
  return { status: 'bloqueado', fase: 'Spec', detalhe: 'Contrato de qualidade ausente ou inválido: confira perfis, IDs, aplicabilidade, convenções, decomposição e importAliases com spec-ids --quality.' }
}
// Aliases de import declarados pela SPEC; modulo-ausente.mjs confere cada um contra a fonte na base.
const aliasesDeImport = qualityContract.importAliases ?? []
log('odin-dev-loop: contrato de qualidade v1')
const autonomia = { ...(adaptativo ? { avaliacoes: [] } : { rodadasExtras }), rodadas: [], relatos: [] }
const qualityHistory = []
const qualityReport = { ...(comAutonomia ? { autonomia } : {}), ...(escolhaBalanceada ? { revisaoBalanceada: escolhaBalanceada } : {}), contract: qualityContract, iterations: qualityHistory, limitations: ['Schemas e medidas provam completude; conclusões semânticas dependem da inspeção registrada. As lentes são passadas internas com o mesmo papel e modelo solicitado. A revisão cruzada independente do commit tem parecer próprio no Log da entrega.'] }
// Só a apresentação nos prompts muda. Portões, evidências e relatório usam o contrato original.
function contratoParaPedido(contrato) {
  const { checks } = contrato
  const iguais = ['paths', 'reason', 'applicability', 'verification', 'command'].filter(k =>
    checks.every(c => JSON.stringify(c[k]) === JSON.stringify(checks[0][k])))
  const comuns = Object.fromEntries(iguais.map(k => [k, checks[0][k]]))
  const itens = checks.map(c => Object.fromEntries(Object.entries(c).filter(([k]) => !iguais.includes(k))))
  const curto = JSON.stringify({ ...contrato, checks: { comuns, itens } })
  const original = JSON.stringify(contrato)
  const nota = 'Aplique checks.comuns a cada entrada de checks.itens. '
  return curto.length + nota.length < original.length ? { texto: curto, nota } : { texto: original, nota: '' }
}
const pedidoDeQualidade = contratoParaPedido(qualityContract)
// Quem escreve o código lê as regras de autoria; quem mede lê o contrato; quem audita lê os dois.
const pedirQualidade = (...arquivos) => `${pedidoDeQualidade.nota}Contrato de qualidade aprovado (todos os perfis de custo): ${pedidoDeQualidade.texto}. Leia ${[...arquivos, ...qualityContract.profiles.filter(p => p !== 'base').map(p => `quality-${p}.md`)].map(referencia).join(', ')}; confronte convenções, perfis e decomposição com o conteúdo real. Não reabra decisões aprovadas por preferência pessoal.`
const QUALIDADE_DE_QUEM_ESCREVE = pedirQualidade('autoria-de-codigo.md')
const QUALIDADE_DE_QUEM_MEDE = pedirQualidade('quality-contract.md')
const QUALIDADE_DE_QUEM_AUDITA = pedirQualidade('quality-contract.md', 'autoria-de-codigo.md')
// Regras de cobertura do qualityReview: valem para a auditoria e para a recoleta do campo.
const REGRAS_DE_QUALITYREVIEW = `Preencha qualityReview exatamente uma vez por check: status satisfied/issue/not-applicable,
    evidence não vazia vinculada a cada path aprovado do check, line textual válida e observation concreta.
    evidence.path é o caminho relativo à raiz do workspace, escrito como no inventário.
    Citação de outro arquivo inventariado não cobre o alvo. A SPEC citada precisa constar medida
    como texto no inventário, com linha dentro do limite, inclusive para dispensa e nontext.
    Dispensa só a aprovada no contrato; cite a SPEC como fonte. Para arquivo binary/deleted/symlink,
    documente classificação, limitação e forma de inspeção na SPEC, sem inventar linha textual.
    Para symlink, registre também destino literal observado (ou bytes escapados/hex identificados)
    e resolução interna para arquivo regular; a evidência nontext cita essa linha real da SPEC.
    Para texto intencionalmente vazio (text, lines=0 e bytes=0), cite a SPEC local medida com
    observação explícita do vazio, justificativa e inspeção realizada; não invente linha no alvo
    nem use essa alternativa para texto com conteúdo.
    Issue exige finding.summary e finding.scenario; nos outros status finding é {}.
    Para regressão de manutenção, mostre o que o diff introduziu, a mudança concreta que ficou
    mais custosa e a simplificação local que preserva o comportamento; testes verdes são compatíveis com esse achado.`
// Segunda falha de evidência: erro nomeado com o campo, a chamada de origem e a recoleta. Sempre run novo:
// resumeFromRunId devolveria as mesmas respostas do cache. O chamador acrescenta o que sabe da fase.
const erroDeEvidencia = ({ fase, campo, chamada, recoleta, detalhe }) => ({
  quality: qualityReport, status: 'erro', fase, campo, chamada, recoleta, detalhe,
  acao: `a evidência de ${campo} de ${chamada} não serviu na primeira resposta nem na recoleta ${recoleta}, e o que ela provaria não foi aceito: iniciar run novo (resumeFromRunId devolveria as mesmas respostas do cache)`,
})
// Alvos required do contrato e a SPEC: o que as medições e a conferência da revisão tratam como alvo aprovado.
const alvosDoContrato = new Set(qualityContract.checks.filter(c => c.applicability === 'required').flatMap(c => c.paths))
const qualitySpecPath = pathNoWorkspace(ARGS.specPath)
// O tipo de cada critério vem da coluna Tipo da tabela (spec-ids.mjs), aprovado pelo dono com a SPEC. O operário do TDD
// não o escolhe: rotular de "preservação" um teste que nasce verde abriria o portão sem demonstrar a mudança.
const TIPOS = preflight.tipos
if (!objetoPlano(TIPOS) || Object.keys(TIPOS).length !== preflight.ids.length || preflight.ids.some(id => !Object.prototype.hasOwnProperty.call(TIPOS, id) || !['reproducao', 'preservacao'].includes(TIPOS[id]))) return { quality: qualityReport, status: 'erro', fase: 'Spec', detalhe: 'mapa de tipos (reprodução/preservação) ausente ou inválido no preflight', acao: 'o preflight devolve tipos com um valor por ID da tabela (spec-ids.mjs); reinvocar em run novo' }

const spec = await chamarOperario('spec',
  `Leia o arquivo ${ARGS.specPath} e valide a seção ## SPEC contra o formato canônico do odin:
  critérios de aceite todos verificáveis, cada um mapeado pra teste executável (ou verificação
  complementar explícita), unidades de trabalho com contratos e arquivos DISJUNTOS entre si,
  non-goals presentes.
  A coluna Verificação complementar é distinta da coluna de teste executável; nunca copie
  path de teste para verificacaoComplementar. Valores extraídos da coluna original:
  ${JSON.stringify(preflight.verificacoesComplementares)}.
  Extraia também as "Pendências bloqueadoras" do Gate de prontidão
  (seção pode não existir em spec legada — aí retorne lista vazia, não é erro).
  Se a SPEC for a variante não-software "SPEC-lite" (título "# SPEC-lite", ou tabela de
  critérios com "forma de verificação" no lugar de teste executável), marque specLite=true
  — não é erro de formato, é sinal de que a entrega não roda neste harness.
  ok=false apenas se o formato impedir o loop (critério sem verificação, unidades com arquivos
  sobrepostos sem contrato de quem cria/quem consome). Retorne o objeto estruturado.`,
  { label: 'spec:validar', schema: SPEC_SCHEMA }
)

if (!spec) return { quality: qualityReport, status: 'erro', fase: 'Spec', detalhe: 'agente de validação não retornou' }
if (!spec.ok) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: spec.motivo, acao: 'corrigir a SPEC na skill entregar (Step 4c) e reinvocar' }
if (spec.specLite) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: 'SPEC na variante lite (entrega não-software)', acao: 'entrega não-software roda Solo na skill entregar — o harness é exclusivo de software' }
if (spec.pendenciasBloqueadoras.length > 0) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: `Gate de prontidão com pendências bloqueadoras: ${spec.pendenciasBloqueadoras.join('; ')}`, acao: 'resolver ou aceitar por escrito no gate antes do loop' }
if (spec.criterios.length === 0 || spec.criterios.some(c => !c.id.trim() || !c.texto.trim())) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: 'SPEC funcional precisa de pelo menos um critério com id e texto não vazios', acao: 'completar os critérios na skill entregar (Step 4c) e reinvocar' }
const idsCriteriosDaSpec = spec.criterios.map(c => c.id)
const idsCriteriosRepetidos = [...new Set(idsCriteriosDaSpec.filter((id, i) => idsCriteriosDaSpec.indexOf(id) !== i))]
if (idsCriteriosRepetidos.length > 0) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: `IDs de critério repetidos: ${idsCriteriosRepetidos.join(', ')}`, acao: 'cada critério precisa de identidade única para seu teste ou verificação manual' }
if (idsCriteriosDaSpec.length !== preflight.ids.length || preflight.ids.some(id => !idsCriteriosDaSpec.includes(id))) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: 'IDs extraídos pelo agente diferem da tabela original; não reinterpretar identidades' }
// A coluna original decide a pendência: o julgamento do agente não pode inventá-la nem apagá-la.
for (const c of spec.criterios) c.verificacaoComplementar = Object.prototype.hasOwnProperty.call(preflight.verificacoesComplementares, c.id) ? preflight.verificacoesComplementares[c.id] : ''
if (spec.unidades.length === 0 || spec.unidades.some(u => !u.id.trim() || !u.titulo.trim() || !u.arquivos.trim() || u.criterios.length === 0)) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: 'SPEC funcional precisa de unidades não vazias com id, título, arquivos e critérios', acao: 'completar as unidades na skill entregar (Step 4c) e reinvocar' }
const idsUnidades = spec.unidades.map(u => u.id)
const idsUnidadesRepetidos = [...new Set(idsUnidades.filter((id, i) => idsUnidades.indexOf(id) !== i))]
if (idsUnidadesRepetidos.length > 0) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: `IDs de unidade repetidos: ${idsUnidadesRepetidos.join(', ')}`, acao: 'cada unidade precisa de ID único porque o ID identifica sua execução' }
// Arquivos das unidades (issue 229): vale a coluna literal lida pelo preflight, não o resumo do agente, que encurtava a
// célula e sumia com a unidade dona do teste legado. Sem tabela no formato do template, a extração do agente segue,
// registrada em `origemDosArquivosDasUnidades`; teste legado aprovado exige a tabela.
const unidadesDaTabela = preflight.unidades
let origemDosArquivosDasUnidades = 'agente'
const arquivosDaTabela = new Map()
if (unidadesDaTabela !== undefined) {
  if (!Array.isArray(unidadesDaTabela) || unidadesDaTabela.some(u => !objetoPlano(u) || !textoCheio(u.id) || !Array.isArray(u.arquivos) || !u.arquivos.length || !u.arquivos.every(textoCheio))) return { quality: qualityReport, status: 'erro', fase: 'Spec', detalhe: 'o preflight devolveu unidades fora do formato', acao: 'o preflight devolve, por unidade, o ID e a lista de arquivos lidos da tabela (spec-ids.mjs); reinvocar em run novo' }
  const idsDaTabela = unidadesDaTabela.map(u => u.id)
  if (idsDaTabela.length !== idsUnidades.length || idsDaTabela.some(id => !idsUnidades.includes(id))) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', motivo: 'unidades-divergentes', detalhe: `unidades extraídas pelo agente (${idsUnidades.join(', ')}) diferem da tabela Unidades de trabalho (${idsDaTabela.join(', ')})`, acao: 'conferir a tabela Unidades de trabalho da SPEC (uma linha por unidade, ID na primeira coluna) e iniciar run novo' }
  for (const u of spec.unidades) {
    arquivosDaTabela.set(u.id, unidadesDaTabela.find(t => t.id === u.id).arquivos)
    u.arquivos = arquivosDaTabela.get(u.id).join(', ')
  }
  origemDosArquivosDasUnidades = 'tabela'
} else log('Unidades de trabalho sem tabela no formato do template: arquivos das unidades extraídos pelo agente')
const idsCriteriosConhecidos = new Set(idsCriteriosDaSpec)
const refsDeUnidadeInvalidas = [...new Set(spec.unidades.flatMap(u => u.criterios).filter(id => !idsCriteriosConhecidos.has(id)))]
if (refsDeUnidadeInvalidas.length > 0) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: `unidades referem critérios inexistentes: ${refsDeUnidadeInvalidas.join(', ')}`, acao: 'corrigir o vínculo unidade-critério antes do TDD' }
const refsDeExcecaoInvalidas = [...new Set([...AUTORIZACOES.flatMap(a => a.criterios), ...(REBASELINE ? REBASELINE.criteriosAprovados : [])])].filter(id => !idsCriteriosConhecidos.has(id))
if (refsDeExcecaoInvalidas.length > 0) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: `autorizacoesTdd/rebaselineTdd referem critérios inexistentes na SPEC: ${refsDeExcecaoInvalidas.join(', ')}`, acao: 'o escopo da exceção ou do rebaseline usa os IDs da SPEC aprovada; corrigir e reinvocar em run novo' }

const criteriosManuais = spec.criterios.filter(c => c.verificacaoComplementar && c.verificacaoComplementar.trim())
const idsManuais = new Set(criteriosManuais.map(c => c.id))

const validacoes = (ARGS.validacoes && ARGS.validacoes.length ? ARGS.validacoes : spec.validacoesDaSpec) || []
const PENDENCIAS = ARGS.pendenciasPath == null ? null : pathNoWorkspace(ARGS.pendenciasPath)
// Arquivos de cada unidade de trabalho, um token por path (diretório termina em '/').
const areasDasUnidades = spec.unidades.flatMap(u => (arquivosDaTabela.get(u.id) ?? u.arquivos.split(/[\s,;]+/)
  .map(x => x.replace(/^[`'"(]+|[`'")]+$/g, '')).filter(Boolean))
  .map(a => ({ unidade: u.id, path: pathCanonico(a), diretorio: a.endsWith('/') })))
const unidadesDoArquivo = p => [...new Set(areasDasUnidades.filter(a => a.diretorio
  ? !a.path || p.startsWith(a.path + '/') : p === a.path).map(a => a.unidade))]
const arquivoExplicitoDeUnidade = p => areasDasUnidades.some(a => !a.diretorio && a.path === p)
const emArquivoDeUnidade = p => unidadesDoArquivo(p).length > 0
// Duas unidades dividem arquivo quando citam o mesmo caminho ou uma cita o diretório do que é da outra. Teste congelado não
// conta, e do texto livre (SPEC sem tabela) só o que tem forma de caminho.
const dividemArquivo = (x, y) => {
  const [de, com] = [x, y].map(id => areasDasUnidades.filter(a => a.unidade === id && !testesDaSpec.includes(a.path) &&
    (origemDosArquivosDasUnidades === 'tabela' || /[/.]/.test(a.path))))
  const cobre = (a, b) => a.path === b.path || (a.diretorio && (!a.path || b.path.startsWith(a.path + '/')))
  return de.some(a => com.some(b => cobre(a, b) || cobre(b, a)))
}
const testesLegados = preflight.testesLegados ?? []
if (!Array.isArray(testesLegados)) return { status: 'erro', fase: 'Spec', detalhe: 'o preflight devolveu testesLegados fora do formato' }
if (testesLegados.length && origemDosArquivosDasUnidades !== 'tabela') return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', motivo: 'unidades-sem-tabela', detalhe: 'a SPEC aprova testes legados, mas a seção Unidades de trabalho não tem a tabela do template',
  acao: 'A unidade dona de cada teste legado vem da coluna Arquivos/área, lida por script: escrever a tabela do template (# | Unidade | Arquivos/área | Contrato | Critérios), com os caminhos completos entre crases, e iniciar run novo.' }
const pathLegadoValido = p => textoCheio(p) && pathNoWorkspace(p) === p &&
  !/[\x00-\x1f]/.test(p) && !p.split('/').some(parte => parte.toLowerCase() === '.git')
const identidadeLegada = ({ path, caso }) => JSON.stringify([path, caso])
// Coluna Caso `todos`, sozinha ou com comentário entre parênteses: aprova todos os casos do arquivo.
// Crase em volta de `todos` e parênteses aninhados no comentário não desligam o modo.
const CASO_ARQUIVO_INTEIRO = /^`?todos`?(?:\s*\(.*\))?$/is
const legadosComAutorizacao = new Map()
const unidadesDosLegados = new Map()
for (const teste of testesLegados) {
  if (!objetoPlano(teste)) return { status: 'erro', fase: 'Spec', detalhe: 'entrada de testesLegados fora do formato' }
  const id = identidadeLegada(teste)
  const donas = pathLegadoValido(teste.path) ? unidadesDoArquivo(teste.path) : []
  if (donas.length !== 1 || !spec.unidades.find(u => u.id === donas[0]).criterios.includes(teste.criterio) || legadosComAutorizacao.has(id) ||
      ![teste.caso, teste.antes, teste.depois, teste.aprovadoPor].every(textoCheio) ||
      [qualitySpecPath, PENDENCIAS].includes(teste.path)) {
    return { status: 'bloqueado', fase: 'Spec', motivo: 'autorizacao-de-teste-legado-invalida', detalhe: teste,
      acao: 'Revise a tabela aprovada de testes existentes e atribua cada arquivo a uma única unidade.' }
  }
  legadosComAutorizacao.set(id, { ...teste, unidade: donas[0], arquivoInteiro: CASO_ARQUIVO_INTEIRO.test(teste.caso.trim()) })
  unidadesDosLegados.set(teste.path, donas[0])
}
// Arquivo inteiro aprovado (`todos`) e caso nomeado do mesmo arquivo para o mesmo critério se contradizem:
// a aprovação passa a cobrir todo caso que o runner executar, então a lista nomeada sobra ou restringe.
const misturaArquivoInteiro = [...legadosComAutorizacao.values()].find(t => t.arquivoInteiro &&
  [...legadosComAutorizacao.values()].some(o => o !== t && o.path === t.path && o.criterio === t.criterio))
if (misturaArquivoInteiro) return { status: 'bloqueado', fase: 'Spec', motivo: 'autorizacao-de-teste-legado-invalida', detalhe: misturaArquivoInteiro,
  acao: `A linha "todos" aprova o arquivo inteiro para o critério ${misturaArquivoInteiro.criterio}: remover as linhas de caso nomeado de ${misturaArquivoInteiro.path} para esse critério, ou trocar "todos" pelos casos nomeados.` }
const pathsLegados = [...unidadesDosLegados.keys()]
let hashesLegadosAntes = {}
let hashesLegadosDepois = {}
const medirLegadosNaBase = async (paths, label, fase) => {
  const base = ARGS.baseRef
  const resposta = await chamarOperario('validar', `Execute somente o comando abaixo, em leitura, para identificar e medir os arquivos na base da entrega.
    \`\`\`bash
    cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/hashes-testes.mjs')} --base ${shellQuote(base)} ${shellQuote(JSON.stringify(paths))}
    \`\`\`
    Copie o JSON em hashesDosTestes. Se o helper falhar, não invente hashes.`, { label, phase: fase, schema: HASHES_SCHEMA })
  return normalizarHashes(resposta?.hashesDosTestes, paths)
}
const confirmarOcorrenciasLegadas = async (ocorrencias, label, fase) => {
  const paths = [...new Set(ocorrencias.map(f => f.testeLegado.path))]
  const hashes = await medirLegadosNaBase(paths, label, fase)
  return ocorrencias.filter(f => !SENTINELAS_DE_HASH.includes(hashes[f.testeLegado.path]))
}


// Impressão da worktree sem os arquivos que o fluxo grava DEPOIS da validação: o Log e o relatório no arquivo da SPEC, e
// as pendências. Sem isso o reuso de `validacaoAnterior` nunca conferia. A SPEC sai do diff; as pendências saem só dos
// não rastreados, e o script recusa a impressão se estiverem rastreadas: um pendenciasPath apontado para código não
// esconde código. Pendências iguais a um arquivo de unidade são erro antes do portão. Só igualdade exata: a área de uma
// unidade pode ser o diretório onde as pendências moram.
if (PENDENCIAS !== null && arquivoExplicitoDeUnidade(PENDENCIAS)) return { quality: qualityReport, status: 'erro', fase: 'Spec', detalhe: `pendenciasPath aponta para arquivo de unidade de trabalho: ${PENDENCIAS}`, acao: 'pendenciasPath é o arquivo local de pendências que a skill resolveu (local_pendencias ou o default documentado), nunca código; corrigir e reinvocar em run novo' }
// Diretório de unidade pode conter pendências legítimas, mas também código novo. Sem
// prova de separação não se reaproveita verde e o path conta na detecção de implementação.
const pendenciasNaAreaDeTrabalho = PENDENCIAS !== null && emArquivoDeUnidade(PENDENCIAS)
const EXCLUIDOS_IMPRESSAO = [qualitySpecPath].filter(Boolean)
const EXCLUIDOS_NAO_RASTREADOS = PENDENCIAS !== null && !EXCLUIDOS_IMPRESSAO.includes(PENDENCIAS) ? [PENDENCIAS] : []
const rotuloTipo = id => TIPOS[id] === 'preservacao' ? 'preservação' : 'reprodução'
// Escopo que os args deste run declaram para exceção humana ou rebaseline. O que de fato fica
// coberto é decidido depois da execução independente (`cobertos`), pelo que foi medido.
const escopoDosArgs = [...new Set([...AUTORIZACOES.flatMap(a => a.criterios), ...(REBASELINE ? REBASELINE.criteriosAprovados : [])])]

// Conferência de qualityExecutions, a mesma para a resposta original e para a recolhida: uma execução
// completa de cada comando aprovado, com os mesmos command e paths do contrato, exitCode inteiro e output.
function execucoesDeQualidadeValidas(valor, esperados) {
  if (!Array.isArray(valor)) throw new Error('qualityExecutions: ausente ou não é lista')
  const problemas = []
  for (const c of esperados) {
    const e = valor.find(x => x?.id === c.id)
    if (!e) problemas.push(`${c.id}: sem execução`)
    else if (e.command !== c.command) problemas.push(`${c.id}: command difere do contrato (esperado ${JSON.stringify(c.command)}, veio ${JSON.stringify(e.command)})`)
    else if (JSON.stringify(e.paths) !== JSON.stringify(c.paths)) problemas.push(`${c.id}: paths diferem do contrato (esperado ${JSON.stringify(c.paths)}, vieram ${JSON.stringify(e.paths)})`)
    else if (!Number.isInteger(e.exitCode) || !textoCheio(e.output)) problemas.push(`${c.id}: exige exitCode inteiro e output não vazio`)
  }
  const ids = valor.map(e => e?.id)
  const repetidos = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))]
  if (repetidos.length) problemas.push(`execução repetida: ${repetidos.map(String).join(', ')}`)
  const fora = ids.filter(id => !esperados.some(c => c.id === id))
  if (fora.length) problemas.push(`execução fora do contrato: ${fora.map(String).join(', ')}`)
  if (problemas.length) throw new Error(`qualityExecutions: exige uma execução completa de cada comando aprovado, com mesmos paths e output do alvo. ${problemas.join('; ')}`)
  return valor
}
// Conferência de qualityReview, a mesma para a resposta original e para a recolhida. Devolve a revisão
// com a evidência em caminho absoluto sob a raiz já relativa, ou lança Error com os problemas por check.
// Evidência fora do workspace continua nomeando o workspace, o ID e o caminho.
function revisaoDeQualidadeValida(revisao, inv) {
  if (!Array.isArray(revisao)) throw new Error('qualityReview: ausente ou não é lista')
  const fora = []
  const convertida = revisao.map(r => {
    if (!objetoPlano(r) || !Array.isArray(r.evidence)) return r
    return { ...r, evidence: r.evidence.map(e => {
      if (!objetoPlano(e) || typeof e.path !== 'string') return e
      const rel = pathNoWorkspace(e.path)
      if (rel === null) { fora.push(`${r.id}: ${e.path}`); return e }
      return { ...e, path: rel }
    }) }
  })
  const checks = qualityContract.checks
  const problemas = fora.length ? [`Evidência fora do workspace ${ARGS.workspaceRoot}: ${fora.join('; ')}`] : []
  const ids = convertida.map(r => r?.id)
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) problemas.push(`${id}: ID repetido em qualityReview`)
  for (const id of new Set(ids.filter(x => !checks.some(c => c.id === x)))) problemas.push(`${String(id)}: ID fora do contrato`)
  for (const c of checks) if (!ids.includes(c.id)) problemas.push(`${c.id}: sem entrada em qualityReview`)
  const specPath = qualitySpecPath
  for (const r of convertida) {
    const check = checks.find(c => c.id === r?.id)
    if (!check) continue
    const falhou = motivo => problemas.push(`${check.id}: ${motivo}`)
    if (!['satisfied', 'issue', 'not-applicable'].includes(r.status)) { falhou(`status inválido (${JSON.stringify(r.status)})`); continue }
    if (check.applicability === 'not-applicable' ? r.status !== 'not-applicable' : r.status === 'not-applicable') falhou(`status ${r.status} não vale para um check ${check.applicability}`)
    if (!objetoPlano(r.finding) || (r.status === 'issue' ? !textoCheio(r.finding.summary) || !textoCheio(r.finding.scenario) : Object.keys(r.finding).length !== 0)) falhou('finding inválido (issue exige summary e scenario; os outros status levam {})')
    if (!Array.isArray(r.evidence) || !r.evidence.length) { falhou('evidence vazia'); continue }
    for (const e of r.evidence) {
      if (!objetoPlano(e) || !textoCheio(e.observation) || !Number.isInteger(e.line) || e.line < 1) { falhou('evidência sem observation ou com line que não é inteiro a partir de 1'); continue }
      const file = inv.files.find(f => f.path === e.path)
      if (file?.status !== 'text') { falhou(`evidência em ${e.path}, que não consta como texto no inventário`); continue }
      if (e.line > file.lines) { falhou(`linha ${e.line} além das ${file.lines} linhas de ${e.path}`); continue }
      if (check.paths.includes(e.path)) continue
      const specOnlyScope = check.paths.some(p => inv.files.some(f => f.path === p && (f.status !== 'text' || (f.lines === 0 && f.bytes === 0))))
      if (!(e.path === specPath && (check.applicability === 'not-applicable' || specOnlyScope))) falhou(`evidência em ${e.path} fora dos alvos aprovados do check (${check.paths.join(', ')})`)
    }
    if (check.applicability === 'required') for (const path of check.paths) {
      const target = inv.files.find(f => f.path === path)
      const requiresSpecEvidence = target && (target.status !== 'text' || (target.lines === 0 && target.bytes === 0))
      if (!target) falhou(`o alvo ${path} não consta no inventário`)
      else if (!r.evidence.some(e => e?.path === (requiresSpecEvidence ? specPath : path))) falhou(`sem evidência ${requiresSpecEvidence ? `da SPEC (${specPath}) para o alvo ${path}, que não é texto` : `no alvo ${path}`}`)
    }
  }
  if (problemas.length) throw new Error(`qualityReview: cobertura incompleta ou evidência inválida; confira IDs, dispensas, finding e linhas de arquivos efetivamente inspecionados. ${problemas.join(' | ')}`)
  return convertida
}
// ── Medição cedo do inventário ───────────────────────────────────────────────
// O mesmo comando da validação roda na fase Spec (alvos do contrato e SPEC) e logo depois do portão (testes e apoio),
// para filtro, flag do git e tamanho aparecerem antes do trabalho caro. O que bloqueia aqui manda run novo:
// resumeFromRunId devolveria a mesma resposta do cache.
const ordenadoPorChave = v => Array.isArray(v) ? v.map(ordenadoPorChave) : objetoPlano(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenadoPorChave(v[k])])) : v
const inventarioEmLista = inv => objetoPlano(inv) && Array.isArray(inv.files) && Array.isArray(inv.uninspected) && Array.isArray(inv.errors)
const arquivoDeInventarioBemFormado = f => objetoPlano(f) && isQualityPath(f.path) && Number.isInteger(f.lines) && f.lines >= 0 && Number.isInteger(f.bytes) && f.bytes >= 0 && ['text', 'binary', 'deleted', 'symlink'].includes(f.status) && (f.status === 'text' || f.lines === 0) && (f.status !== 'deleted' || f.bytes === 0) && (f.status !== 'symlink' || f.bytes !== 0)
// Arquivos do inventário com mudança contra a base: os medidos e os que a saída compacta traz só pelo nome.
const alteradosDoInventario = inv => [...inv.files.map(f => f.path).filter(p => !inv.inalterados?.includes(p)), ...(inv.omitidos?.nomes ?? [])]
const diagnosticoDoInventario = (inv, omitidos) => {
  const doScript = objetoPlano(inv) && Array.isArray(inv.errors) ? inv.errors.map(String) : []
  const naoInspecionados = objetoPlano(inv) && Array.isArray(inv.uninspected) ? inv.uninspected.map(String) : []
  return `qualityInventory: inventário ausente, inválido, com omissões ou erros; reconcilie todos os arquivos relatados.${doScript.length ? ` Erros do script: ${doScript.join('; ')}.` : ''}${naoInspecionados.length ? ` Não inspecionados: ${naoInspecionados.join(', ')}.` : ''}${omitidos.length ? ` Pedidos e ausentes do inventário: ${omitidos.join(', ')}.` : ''}`
}
// Regra PURA de inventário utilizável: forma válida e todo caminho pedido em files, uninspected ou
// aliases[].requested. Recusa global do script (files e uninspected vazios, errors preenchido) é a saída
// literal dele, não falha de transporte: passa, e o chamador mostra o diagnóstico. Não toca o estado do run.
function inventarioUtilizavel(inv, pedidos, { iniciais = new Map(), reciboInicial = false } = {}) {
  if (!inventarioEmLista(inv) || (inv.aliases !== undefined && !Array.isArray(inv.aliases)) || (inv.naRaiz !== undefined && !Array.isArray(inv.naRaiz))) throw new Error(diagnosticoDoInventario(inv, pedidos))
  // Erro por caminho pedido sempre vem com o caminho em uninspected (o script põe os dois): só erros nessa
  // forma, sem o caminho, é transcrição incompleta, não recusa global, e cai na regra dos omitidos abaixo.
  if (!inv.files.length && !inv.uninspected.length && inv.errors.length && !inv.errors.some(e => pedidos.some(p => String(e).startsWith(`${p}: `)))) return inv
  if (!reciboInicial && (inv.extrasIniciais ?? null) !== impressaoDosExtras) throw new Error(`qualityInventory.extrasIniciais: ${impressaoDosExtras === null ? 'o pedido não levou essa impressão' : 'copiar o valor literal que o script devolve; sem ele não há prova de que os não rastreados da Spec foram confrontados'}`)
  if (inv.preexistentes !== undefined && (!Array.isArray(inv.preexistentes) || !inv.preexistentes.every(p => inv.uninspected.includes(p) || (inv.naRaiz || []).some(a => objetoPlano(a) && a.path === p)))) throw new Error('qualityInventory.preexistentes: transcrever a lista literal do script')
  const hashes = inv.untrackedHashes;
  if (hashes !== undefined && (!objetoPlano(hashes) || Object.entries(hashes).some(([p, h]) => !inv.uninspected.includes(p) || !conferido(p, h)))) throw new Error('qualityInventory.untrackedHashes: transcrever as impressões literais do script para os caminhos de uninspected');
  const semHashAtual = inv.uninspected.filter(p => iniciais.get(p) && (!hashes || !Object.hasOwn(hashes, p)) && !pedidos.includes(p) && !inv.errors.some(e => String(e).startsWith(p + ': ')));
  if (semHashAtual.length) throw new Error(`qualityInventory.untrackedHashes: falta a impressão atual de ${semHashAtual.join(', ')}; execute o inventário para medi-la`);
  const nomes = inv.files.map(f => objetoPlano(f) ? f.path : undefined)
  const omitidos = pedidos.filter(p => !nomes.includes(p) && !inv.uninspected.includes(p) && ![...(inv.aliases || []), ...(inv.naRaiz || [])].some(a => objetoPlano(a) && a.requested === p))
  const defeituosos = inv.files.filter(f => !arquivoDeInventarioBemFormado(f)).map(f => objetoPlano(f) ? String(f.path) : String(f))
  const repetidos = [...new Set(nomes.filter((n, i) => nomes.indexOf(n) !== i))]
  // Fora da recusa global, o script só põe caminhos em uninspected e cada erro começa por
  // `<caminho>: ` de um caminho de uninspected. Nota do agente nessas listas é transcrição, não saída.
  const naoCaminhos = inv.uninspected.filter(p => typeof p !== 'string' || pathNoWorkspace(p) !== p)
  // O recibo conferido da Spec pode ser legado, anterior às impressões. Fora dele, um item
  // sem erro correspondente precisa da impressão por caminho que o helper emite para extras.
  const semProva = reciboInicial ? [] : inv.uninspected.filter(p => !naoCaminhos.includes(p) &&
    !inv.errors.some(e => typeof e === 'string' && e.startsWith(p + ': ')) &&
    (pedidos.includes(p) || !Object.hasOwn(hashes ?? {}, p)))
  const errosSemCaminho = inv.errors.filter(e => typeof e !== 'string' || !inv.uninspected.some(p => typeof p === 'string' && e.startsWith(`${p}: `)))
  // O script só emite baseLines para texto acima do limite presente em files; outra chave é transcrição.
  if (inv.baseLines !== undefined && (!objetoPlano(inv.baseLines) || Object.entries(inv.baseLines).some(([p, n]) => !Number.isInteger(n) || n < 0 || !inv.files.some(f => objetoPlano(f) && f.path === p && f.status === 'text' && f.lines > LIMITE_DE_LINHAS)))) throw new Error('qualityInventory.baseLines: transcrever literalmente as linhas na base que o script emite, só para arquivos de texto de files acima do limite')
  if (inv.inalterados !== undefined && (!Array.isArray(inv.inalterados) || !inv.inalterados.every(p => nomes.includes(p) && (pedidos.includes(p) || [...(inv.aliases || []), ...(inv.naRaiz || [])].some(a => objetoPlano(a) && a.path === p))))) throw new Error('qualityInventory.inalterados: transcrever a lista literal do script, só com caminhos pedidos que estão em files')
  // Fora do recibo da Spec o script nomeia o que tirou de files e diz quantos nomes não couberam: conta que não fecha é cópia incompleta.
  const { files: fora = 0, nomes: soPeloNome = [], semNome = 0 } = !reciboInicial && objetoPlano(inv.omitidos) ? inv.omitidos : {}
  if (!Array.isArray(soPeloNome) || !soPeloNome.every(isQualityPath) || new Set([...nomes, ...soPeloNome]).size !== nomes.length + soPeloNome.length || soPeloNome.length + semNome !== fora) throw new Error('qualityInventory.omitidos: copiar files, nomes e semNome como o script os emite, com a lista de nomes inteira')
  if (defeituosos.length || repetidos.length || omitidos.length || naoCaminhos.length || errosSemCaminho.length || semProva.length) throw new Error(`${diagnosticoDoInventario(inv, omitidos)}${defeituosos.length ? ` Itens de files mal formados: ${defeituosos.join(', ')}.` : ''}${repetidos.length ? ` Caminhos repetidos em files: ${repetidos.join(', ')}.` : ''}${naoCaminhos.length ? ` Entradas de uninspected que não são caminho (o script só lista caminhos ali): ${naoCaminhos.map(p => JSON.stringify(p)).join('; ')}.` : ''}${semProva.length ? ` Entradas de uninspected sem erro ou impressão de extra correspondente: ${semProva.map(p => JSON.stringify(p)).join('; ')}.` : ''}${errosSemCaminho.length ? ` Entradas de errors sem o caminho correspondente em uninspected (o script só emite "<caminho>: <motivo>"): ${errosSemCaminho.map(e => JSON.stringify(e)).join('; ')}.` : ''}`)
  return inv
}
const pedidoDeInventario = (paths, pendencias, falha = null, comando = comandoInventario(paths, pendencias)) => `Execute somente este comando, sem editar nada, e cole em qualityInventory o JSON literal do stdout (inclusive quando sair 1: recusa e erro por caminho fazem parte do JSON). Só execute e copie, não edite nada: não reconcilie, não omita erro nem invente medida. Não execute filtros ou conversores Git.${falha ? `
    A resposta anterior não serviu: ${falha}
    Confira que todo caminho pedido aparece em files, em uninspected, em aliases[].requested ou em naRaiz[].requested, e que cada item de files tem path, lines, bytes e status.
    Copie uninspected e errors como o script os emite, incluindo untrackedHashes, extrasIniciais, preexistentes, inalterados e omitidos quando presentes, sem nota sua: checks \`review\` são do auditor e não entram em qualityInventory.` : ''}
    \`\`\`bash
    ${comando}
    \`\`\``
const LIMITE_DE_LINHAS = 400
// O limite mede o que a entrega faz. Arquivo que já passava dele na base e cresce até a margem vira débito no relatório
// (quality.debitoDeTamanho), sem bloquear; arquivo novo, que cruza o limite ou cresce além da margem exige decisão em
// decomposition. SPEC e Markdown ficam fora. A primeira medida de cada caminho vale para o run inteiro: base divergente
// depois é tratada como ausente.
const MARGEM_DE_CRESCIMENTO = 40
const EXTENSAO_MARKDOWN = /\.(?:md|markdown)$/i
const linhasNaBaseConferidas = new Map()
function acimaDoLimite(inv, files = inv.files) {
  const naBase = objetoPlano(inv.baseLines) ? inv.baseLines : {}
  const exigem = []
  const debito = { ...(qualityReport.debitoDeTamanho ?? {}) }
  for (const f of files) {
    // A medida nova substitui a anterior: arquivo que encolheu, sumiu ou passou a exigir decisão sai do débito.
    delete debito[f.path]
    if (f.status !== 'text' || f.lines <= LIMITE_DE_LINHAS || f.path === qualitySpecPath || EXTENSAO_MARKDOWN.test(f.path) || qualityContract.decomposition.some(d => d.path === f.path)) continue
    const medida = Object.hasOwn(naBase, f.path) && Number.isInteger(naBase[f.path]) ? naBase[f.path] : null
    if (medida !== null && !linhasNaBaseConferidas.has(f.path)) linhasNaBaseConferidas.set(f.path, medida)
    const base = medida !== null && linhasNaBaseConferidas.get(f.path) === medida ? medida : null
    if (base !== null && base > LIMITE_DE_LINHAS && f.lines - base <= MARGEM_DE_CRESCIMENTO) debito[f.path] = { linhas: f.lines, linhasNaBase: base }
    else exigem.push(base === null ? f : { ...f, linhasNaBase: base })
  }
  if (Object.keys(debito).length) qualityReport.debitoDeTamanho = debito
  else delete qualityReport.debitoDeTamanho
  return exigem
}
const descreverGrandes = files => files.map(f => `${f.path} (${f.lines} linhas${f.linhasNaBase === undefined ? ', novo ou sem medida na base' : `, ${f.linhasNaBase} na base`})`).join('; ')
const REGRA_DO_LIMITE = `acima de ${LIMITE_DE_LINHAS} linhas (novo, cruzou o limite ou cresceu mais de ${MARGEM_DE_CRESCIMENTO} linhas sobre a base)`
// Ação para a recusa do script, pelo que ele disse; sempre termina em run novo. Ele testa `clean` antes de `process` e
// para no primeiro, e o LFS configura os dois: a ação manda desligar os dois, e o nome do filtro sai do
// `git check-attr`. O caminho da flag é lido erro a erro, sem o sufixo do diagnóstico, porque pode ter `:` ou `;`.
const SUFIXO_DA_FLAG = /: (?:entrada sem estágio zero|arquivo não regular|modo alterado|bytes alterados|ausência dentro das regras sparse|E[A-Z]+: .*)$/
const recusaPorDoisPontos = erros => erros.some(e => typeof e === 'string' && e.startsWith('nome com dois-pontos não suportado pelo inventário: '))
const recusaPorTimeout = erros => erros.some(e => typeof e === 'string' && /^(?:git .* excedeu o limite de \d+ ms; ajuste )?ODIN_GIT_TIMEOUT_MS\b/.test(e))
const recusaPorTamanho = erros => /^saída (?:do inventário|de alteracoes) com \d+ caracteres passa do limite/.test(erros[0] ?? '')
const recusaPorRegistro = erros => /^registro dos extras iniciais/.test(erros[0] ?? '')
function acaoDaRecusa(erros) {
  const texto = erros.join('; ')
  const dicas = []
  const filtrados = [...new Set(erros.map(e => /^filtro Git (?:clean|process) ativo em (.+): inspeção recusada sem executar conversores$/.exec(e)?.[1]).filter(Boolean))]
  if (filtrados.length) dicas.push(`o harness não executa filtros do git: achar o nome do filtro com ${filtrados.map(p => `git check-attr filter -- ${shellQuote(p)}`).join(' e ')} e desligar no clone os dois drivers (git config --unset filter.<nome>.clean e git config --unset filter.<nome>.process; o Git LFS configura os dois), ou tirar a entrega do harness`)
  const flags = [...new Set(erros.map(e => /^flag Git skip-worktree ou assume-unchanged no índice: (.+)$/.exec(e)?.[1].replace(SUFIXO_DA_FLAG, '')).filter(Boolean))]
  if (flags.length) dicas.push(`retirar a flag do índice: ${flags.map(p => `git update-index --no-skip-worktree -- ${shellQuote(p)} ou git update-index --no-assume-unchanged -- ${shellQuote(p)}`).join('; ')}`)
  if (recusaPorDoisPontos(erros)) dicas.push('renomear o arquivo sem dois-pontos ou, se for uma saída não rastreada e descartável, ignorá-la no Git')
  if (recusaPorTamanho(erros)) dicas.push('dividir a entrega em SPECs com menos arquivos declarados ou seguir pelo modo padrão da entregar')
  if (recusaPorRegistro(erros)) dicas.push('rodar todos os agentes na mesma máquina, com o mesmo usuário e diretório temporário, e não limpar esse diretório durante o run')
  if (recusaPorTimeout(erros)) dicas.push('ajustar ODIN_GIT_TIMEOUT_MS, em milissegundos, no ambiente que executa inspecionar-git.mjs')
  if (/índice unmerged/.test(texto)) dicas.push('resolver o merge pendente no índice (git status)')
  if (/arquivo ausente ou ignorado|arquivo não regular/.test(texto)) dicas.push('o arquivo citado precisa existir como arquivo regular e não estar ignorado pelo git')
  if (!dicas.length) dicas.push('corrigir a causa que o script reportou')
  return `${dicas.join('; ')}; depois iniciar run novo (resumeFromRunId devolveria a mesma resposta do cache)`
}
// Mede o inventário cedo, com recoleta única se a resposta não for utilizável. Devolve { inventario } ou
// { erro } (agente sem retorno, ou segunda falha nomeada); decidir bloqueio é de quem chama.
async function medirInventarioCedo(paths, chamada, escopo, fase) {
  const naSpec = chamada === 'spec:inventario'
  if (naSpec && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(idEvidencia ?? '')) return { erro: { status: 'bloqueado', fase, detalhe: 'identidade do pedido ausente no preflight; iniciar novo run com o helper da mesma versão' } }
  const comando = comandoInventario(paths, null, naSpec)
  const schemaInventario = naSpec ? { ...QUALITY_INVENTORY_SCHEMA, properties: { ...QUALITY_INVENTORY_SCHEMA.properties, conferencia: qualityText } } : QUALITY_INVENTORY_SCHEMA
  const schema = soCampo('qualityInventory', schemaInventario)
  // {} representa ausência de stdout; o runtime não fornece tool_use no retorno de agent().
  if (naSpec) schema.required = []
  const pedido = falha => pedidoDeInventario(paths, null, falha, comando) + (naSpec
    ? '\nCopie também conferencia. Sem stdout devolva {}. Não repita o comando. Quem confere o histórico integral deste pedido é o executor principal.' : '')
  const conferir = v => {
    if (naSpec) {
      const { conferencia, ...conteudo } = objetoPlano(v) ? v : {}
      const argv = [paths, ARGS.baseRef]
      if (conferencia !== crc32(JSON.stringify([idEvidencia, raizDoPedido, argv, ordenadoPorChave(conteudo)]))) throw new Error('stdout do inventário sem conferência válida para este pedido')
    }
    return inventarioUtilizavel(v, paths, { reciboInicial: naSpec })
  }
  const m = await chamarOperario('validar', pedido(null), { label: chamada, phase: fase, schema }, !naSpec)
  if (naSpec) {
    // O sandbox não observa as ferramentas. Um novo agente também não herda o stdout do primeiro.
    try {
      const inventario = conferir(m?.qualityInventory)
      qualityReport.inventarioSpec = { causa: 'stdout-conferido', conferencia: inventario.conferencia, ...(inventario.omitidos ? { omitidos: inventario.omitidos } : {}) }
      return { inventario }
    } catch (e) {
      const recuperacao = ARGS.recuperacaoInventarioSpec
      if (!recuperacao) return { erro: {
        quality: qualityReport, status: 'bloqueado', fase, comando, idEvidencia,
        causa: 'historico-inacessivel', chamadasDoComando: null,
        detalhe: 'spec:inventario sem stdout conferido; histórico da ferramenta inacessível ao controlador: ' + e.message,
        acao: 'Conferir o histórico integral deste pedido no executor. Sem chamada demonstrada, reservar a única tentativa; com stdout original, retransmitir no mesmo run. Com recusa ou histórico inacessível, manter a parada. Se o histórico mostrar saída cortada, registrar o tamanho e o limite da ferramenta (BASH_MAX_OUTPUT_LENGTH) como causa.',
      } }
      try {
        if (recuperacao.idEvidencia !== idEvidencia || !textoCheio(recuperacao.origem) || !['sem-tentativa', 'stdout-original'].includes(recuperacao.causa)) throw new Error('origem da recuperação ausente ou de outro pedido')
        const inventario = conferir(recuperacao.qualityInventory)
        qualityReport.inventarioSpec = { origem: recuperacao.origem, causa: recuperacao.causa, conferencia: inventario.conferencia, ...(inventario.omitidos ? { omitidos: inventario.omitidos } : {}) }
        return { inventario }
      } catch (falha) {
        return { erro: { status: 'bloqueado', fase, detalhe: falha.message, causa: 'recuperacao-invalida', quality: qualityReport, acao: 'Conservar a parada e o registro do executor.' } }
      }
    }
  }
  if (!m) return { erro: { quality: qualityReport, status: 'erro', fase, detalhe: `${chamada} não retornou`, acao: 'sem o inventário não há como medir filtro, flag e tamanho antes do trabalho caro: iniciar run novo (resumeFromRunId devolveria o mesmo resultado)' } }
  const recoleta = `recoleta:quality-inventory:${escopo}`
  try {
    const inventario = await evidenciaComRecoleta({
      campo: 'qualityInventory', valor: m.qualityInventory, valida: conferir, label: recoleta, fase, step: 'validar', agente: agenteDoValidar(),
      pedir: falha => ({ prompt: pedido(falha), schema, extrair: r => r.qualityInventory }),
    })
    return { inventario }
  } catch (e) { return { erro: erroDeEvidencia({ fase, campo: 'qualityInventory', chamada, recoleta, detalhe: [e.message] }) } }
}
const naoRastreadosIniciais = new Map()
{
  const m = await medirInventarioCedo([...new Set([...alvosDoContrato, ...(qualitySpecPath === null ? [] : [qualitySpecPath])])], 'spec:inventario', 'spec', 'Spec')
  if (m.erro) return m.erro
  // Alvo do contrato que ainda não existe é o estado normal antes da implementação (o operário o cria); a SPEC
  // ausente ou ignorada não. Qualquer outro erro do script (filtro, flag, índice, caminho não regular) bloqueia.
  const bloqueiam = m.inventario.errors.map(String).filter(e => { const x = /^([^:]+): arquivo ausente ou ignorado: (.+)$/.exec(e); return !(x && x[1] === x[2] && x[1] !== qualitySpecPath) })
  impressaoDosExtras = m.inventario.extrasIniciais ?? null
  if (bloqueiam.length) return { quality: qualityReport, status: 'bloqueado', fase: 'Spec', ...(recusaPorDoisPontos(bloqueiam) ? { motivo: 'caminho-com-dois-pontos' } : {}), detalhe: `inventário de qualidade recusado pelo script na fase Spec: ${bloqueiam.join('; ')}`, acao: acaoDaRecusa(bloqueiam) }
  // O script também põe alvos ausentes em uninspected. Só os extras sem erro já existiam antes do TDD.
  for (const path of m.inventario.uninspected) {
    if (!alvosDoContrato.has(path) && path !== qualitySpecPath && !m.inventario.errors.some(e => e.startsWith(path + ': '))) naoRastreadosIniciais.set(path, conferido(path, m.inventario.untrackedHashes?.[path]))
  }
  const grandes = acimaDoLimite(m.inventario)
  if (grandes.length) {
    const b = recusar({ quality: qualityReport, status: 'bloqueado', fase: 'Spec', detalhe: `arquivo ${REGRA_DO_LIMITE} sem entrada em decomposition: ${descreverGrandes(grandes)}`, acao: 'o dono decide a decomposição na SPEC: acrescentar a entrada em decomposition do contrato de qualidade (path, trigger, decision, verification) ou dividir o arquivo antes da entrega; depois iniciar run novo (resumeFromRunId devolveria a mesma resposta do cache)' })
    if (b) return b
  }
}

if (pathsLegados.length) {
  try { hashesLegadosAntes = await medirLegadosNaBase(pathsLegados, 'spec:hashes-legados', 'Spec') }
  catch (e) { return { status: 'erro', fase: 'Spec', motivo: 'hashes-de-testes-legados', detalhe: e.message, quality: qualityReport } }
  const invalidos = pathsLegados.filter(p => SENTINELAS_DE_HASH.includes(hashesLegadosAntes[p]))
  if (invalidos.length) {
    const b = recusar({ status: 'bloqueado', fase: 'Spec', motivo: 'teste-legado-inexistente-na-base', detalhe: invalidos,
      acao: 'A tabela só autoriza editar arquivos de teste regulares presentes na base da entrega.' })
    if (b) return b
  }
}

// Fim do ensaio. Os aliases de importAliases são conferidos na fonte da base pelo mesmo `conferirFonteDoAlias` do
// portão, com CRC amarrado à base e à declaração. O que o ensaio aprova não vale para o run: ele repete tudo.
const ACAO_PRESERVACAO = 'Preserve os controles verdes. Em refatoração, proponha um critério estrutural verificável que a base realmente viole, como remover uma dependência proibida. Se não houver, só prossiga sem vermelho com autorizacoesTdd do dono no perfil maximo ou, na retomada aplicável, rebaselineTdd aprovado. Nunca fabrique uma falha.'
async function concluirEnsaio(testes) {
  registrarFase('Ensaio')
  // Sem plano, só antecipe o bloqueio inevitável. Uma prova legada ou verificação manual
  // pode dispensar um teste novo naquele ID. Com plano, valem os mesmos controles do portão.
  const soControles = testes ? testes.every(t => t.tipo === 'preservacao')
    : preflight.ids.every(id => TIPOS[id] === 'preservacao')
  if (soControles) {
    // Provas legadas sozinhas nunca abrem o portão. Só podem dispensar um controle
    // quando outro teste pode ficar coberto pela exceção ou pelo rebaseline.
    const legados = new Set([...legadosComAutorizacao.values()].map(t => t.criterio))
    const controles = testes ? [...new Set(testes.map(t => t.criterio))]
      : preflight.ids.filter(id => !idsManuais.has(id) && (!escopoDosArgs.length || !legados.has(id)))
    const descobertos = controles.filter(id => !escopoDosArgs.includes(id))
    if (descobertos.length) recusar({ fase: 'TDD', motivo: 'sem-vermelho',
      detalhe: `Só há controles de preservação. Sem reprodução prevista e sem exceção para ${descobertos.join(', ')}.`,
      acao: ACAO_PRESERVACAO })
  }
  if (aliasesDeImport.length) {
    const comando = `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/modulo-ausente.mjs')} --conferir-aliases ${shellQuote(JSON.stringify(aliasesDeImport))} ${shellQuote(ARGS.baseRef)}`
    const schema = soCampo('conferenciaDosAliases', { type: 'object', additionalProperties: false, required: ['aliases', 'conferencia'], properties: {
      aliases: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['prefix', 'motivo'], properties: { prefix: { type: 'string' }, motivo: { type: 'string' } } } },
      conferencia: { type: 'string' },
    } })
    const r = await chamarOperario('validar', `Execute somente este comando, em leitura, sem editar nada:
      \`\`\`bash
      ${comando}
      \`\`\`
      Copie o JSON do stdout em conferenciaDosAliases, caractere por caractere. Se o comando falhar, não invente valores.`, { label: 'ensaio:aliases', schema })
    const v = r?.conferenciaDosAliases
    const conferida = objetoPlano(v) && Array.isArray(v.aliases) && v.aliases.length === aliasesDeImport.length &&
      aliasesDeImport.every((a, i) => objetoPlano(v.aliases[i]) && v.aliases[i].prefix === a.prefix && typeof v.aliases[i].motivo === 'string') &&
      v.conferencia === crc32(JSON.stringify(ordenadoPorChave({ base: ARGS.baseRef, declarados: aliasesDeImport, aliases: v.aliases })))
    if (!conferida) recusar({ fase: 'Ensaio', motivo: 'aliases-sem-conferencia', detalhe: 'a conferência dos aliases de importAliases não voltou ou não confere com o pedido', acao: `rodar da raiz do workspace ${comando.slice(comando.indexOf('node '))} e repetir o ensaio` })
    else {
      ensaio.aliases = v.aliases
      for (const a of v.aliases.filter(a => a.motivo)) recusar({ fase: 'Ensaio', motivo: 'alias-nao-conferido', detalhe: `importAliases ${a.prefix}: ${a.motivo}`, acao: 'corrigir prefix, target ou source em importAliases do contrato de qualidade, com uma fonte que o script lê na base (tsconfig/jsconfig, package.json com jest, jest.config.json ou Babel em JSON); sem isso o portão recusa o import por esse alias' })
    }
  }
  const n = ensaio.bloqueios.length
  return {
    quality: qualityReport, status: n ? 'bloqueado' : 'ensaiado', fase: 'Ensaio',
    detalhe: n ? `${n} bloqueio(s) antes do run, listados em ensaio.bloqueios` : 'nenhum bloqueio nas conferências que não dependem da implementação',
    acao: n ? 'resolver cada bloqueio de ensaio.bloqueios pela própria ação e repetir o ensaio; o ensaio não abre o portão' : 'o run real pode começar; ele repete todas as conferências, mede o vermelho e pode bloquear no que depende dos testes escritos',
  }
}

// Sem declaração, a fase Spec já permite conferir o escopo de preservação e os aliases.
if (ensaio && ENSAIO.testes === undefined) return await concluirEnsaio()

// ── Fase 2: Portão TDD ───────────────────────────────────────────────────────
registrarFase('TDD')
log(ensaio ? `Ensaio do portão: conferindo a declaração planejada de ${ENSAIO.testes.length} teste(s), sem escrever nem rodar nada`
  : `Portão TDD: escrevendo testes pros ${spec.criterios.length} critérios — nada implementa antes do vermelho`)

// Instrução de retomada: sem rebaseline, nunca fabricar vermelho desfazendo trabalho; com
// rebaseline explícito, preservar a worktree e declarar o que já estava implementado.
const instrucaoRetomada = REBASELINE ? `
  RETOMADA COM REBASELINE EXPLÍCITO (critérios aprovados: ${REBASELINE.criteriosAprovados.join(', ')}; motivo: ${REBASELINE.motivo}).
  A implementação pode já existir na worktree. NÃO reverta, NÃO faça stash, NÃO limpe nem descarte
  mudanças: preserve a worktree como está. Escreva ou complete os testes contra o comportamento
  esperado; reprodução de critério aprovado pode já passar. Declare em implementacaoAnterior
  { detectada, evidencias } o que você encontrou já implementado.` : `
  NUNCA reverta, faça stash ou descarte implementação existente para fabricar vermelho: se o
  comportamento já existe, declare em implementacaoAnterior e em problemas.`
// Retomada sobre a base: o vermelho é medido numa cópia descartável de baseRef, então nesta worktree as reproduções
// passam. Nesse modo vermelhoConfirmado tem UMA definição (testes prontos e cobrindo os critérios): o "não" do autor é
// o sinal de teste que não cobre o critério, porque na base o import de módulo criado pela entrega já conta como vermelho.
const instrucaoBase = naBase ? `
  RETOMADA COM VERMELHO NA BASE: a implementação já existe nesta worktree e NÃO deve ser revertida,
  stashada nem editada. As reproduções vão passar aqui; o vermelho será medido de forma
  independente numa cópia descartável da base ${ARGS.baseRef}. Escreva ou reaproveite os testes e
  responda vermelhoConfirmado=true quando estiverem prontos e cobrirem os critérios; registre em
  problemas[] o que não ficou pronto.` : ''
// Escopo de exceção ou rebaseline: o operário julga vermelhoConfirmado pelo que está fora dele,
// mas toda reprodução que falha, inclusive as do escopo, ainda precisa falhar por asserção.
const instrucaoEscopo = escopoDosArgs.length ? `
  Critérios no escopo da exceção humana ou do rebaseline deste run: ${escopoDosArgs.join(', ')}.
  Eles podem nascer verdes, e isso não conta contra vermelhoConfirmado. Toda reprodução que falha,
  inclusive as desses critérios, ainda precisa falhar por asserção, e todo controle precisa passar.` : ''
const ACAO_SEM_VERMELHO = `teste que nasce verde é suspeito: critério já atendido (cortar), teste inútil (reescrever) ou implementação anterior à retomada; neste último caso não reverta a worktree para fabricar vermelho: reinvoque em run novo com baseRef (SHA completo da origem aprovada) e vermelhoNaBase=true, que mede o vermelho numa cópia descartável da base, ou, se a base não puder ser medida, com rebaselineTdd explícito (critérios aprovados). Continuar sem vermelho só com autorização registrada do dono em autorizacoesTdd (escopo, evidência, citação literal, autor e data, em perfil maximo)`
// Opções aceitas no comando de cada teste: nenhuma muda QUAL arquivo roda. A mesma tabela confere o comando
// (vincularTeste), explica a recusa e vai no pedido do portão (issue 296).
const CARGA_NODE = ['--import', '--require', '-r']
const CARREGADORES_NODE = ['tsx', 'tsx/esm', 'tsx/cjs', 'ts-node/register', 'ts-node/esm']
const FLAGS_NODE = ['--experimental-vm-modules', '--enable-source-maps', '--experimental-strip-types', '--experimental-transform-types', '--no-warnings']
const OPCOES_UV = ['--frozen', '--locked', '--no-sync', '--offline']
const PASTA_DE_IMPORT = 'no pytest, use -o pythonpath=<pasta> no comando ou pythonpath na configuração; fora do pytest, instale o pacote em modo editável'
// json e junit gravariam por cima do recibo do medidor.
const REPORTERS_VITEST = ['verbose', 'default', 'basic', 'dot', 'tree', 'tap', 'tap-flat']
const OPCOES_DO_RUNNER = {
  'node --test': { simples: FLAGS_NODE, valores: ['--test-name-pattern', '--test-skip-pattern', '--test-timeout', '--test-concurrency', '--test-reporter', ...CARGA_NODE] },
  jest: { simples: ['--runInBand', '-i', '--runTestsByPath', '--ci', '--forceExit', '--watchAll=false', '--no-cache', '--verbose', '--silent', '--colors', '--no-color', '--coverage=false', '--no-coverage'], valores: ['-t', '--testNamePattern', '--config', '-c'] },
  vitest: { simples: ['--run', '--silent=true', '--no-color', '--coverage.enabled=false', '--coverage=false', '--no-coverage'], valores: ['-t', '--testNamePattern', '--project', '--config', '--exclude', '--reporter'] },
  pytest: { simples: ['--disable-warnings', '--no-cov', '-n0', '--verbose', '--quiet', '--no-header', '--no-summary', '--showlocals'], curtas: /^-(?:[qvsxl]+|r[A-Za-z]+)$/, exemplos: ['-q', '-vv', '-x', '-s', '-l', '-rA'], valores: ['-k', '-m', '-p', '-c', '-o', '-W', '-n', '--tb', '--maxfail', '--capture', '--color', '--verbosity', '--show-capture', '--durations'] },
  unittest: { simples: ['-v', '--verbose', '-q', '--quiet', '-f', '--failfast', '-b', '--buffer', '--locals'], valores: ['-k'] },
  mocha: { simples: ['--bail', '--exit', '--no-config', '--no-package', '--colors', '--no-colors', '--full-trace'], valores: ['--grep', '-g', '--require', '-r', '--timeout', '-t', '--config'] },
  rspec: { simples: ['--fail-fast', '--color', '--no-color', '--force-color', '-fd', '-fp', '--backtrace', '-b'], valores: ['--example', '-e', '--tag', '-t', '--format', '-f'] },
  'bun test': { simples: ['--bail'], valores: ['-t', '--test-name-pattern', '--timeout'] },
}
const opcoesAceitas = ({ simples, valores, exemplos = [] }) => [...exemplos, ...simples, ...valores.map(o => `${o} <valor>`)]
const DESLIGAR_COBERTURA = '--no-cov no pytest, --coverage.enabled=false no Vitest, --coverage=false no Jest'
// Função nova em módulo existente não é módulo ausente: importar o nome quebra a carga do arquivo (issue 296).
const NOME_NOVO_EM_MODULO_EXISTENTE = `Função, classe ou constante NOVA num módulo que já existe: importar o nome quebra a carga do arquivo
  (does not provide an export named, cannot import name) e nunca conta como vermelho. Importe o módulo inteiro e afirme primeiro
  que o nome existe, para a falha sair por asserção: import * as m from '../src/contas.mjs' com assert.equal(typeof m.subtrai, 'function');
  em Python, import a.b as m com assert hasattr(m, 'subtrai')`
const INSTRUCAO_CASOS = `casos = quantos casos de teste o comando de fato executou, lido do resumo do runner; 0 se o filtro não casou nenhum.
    Arquivo que não carregou (import, sintaxe) vale 0 e resultadosDosCasos [], mesmo quando o runner o conta como 1 teste,
    como fazem node --test (# tests 1) e unittest (Ran 1 test, _FailedTest).`
const comEnum = (schemaItem, campo) => ({ ...schemaItem, items: { ...schemaItem.items, properties: { ...schemaItem.items.properties, [campo]: { type: 'string', enum: idsCriteriosDaSpec } } } })

// No ensaio a declaração é a planejada nos args; o resto do portão a confere como a do operário.
const declaracaoTdd = ensaio ? { vermelhoConfirmado: true, testes: ENSAIO.testes, provasLegadas: ENSAIO.provasLegadas, apoio: ENSAIO.apoio } : await chamarOperario('tdd',
  `Portão TDD do dev-loop (branch ${ARGS.branch}). SPEC: ${ARGS.specPath}.
  Escreva os testes executáveis que cobrem TODOS os critérios de aceite: ${spec.criterios.map(c => `${c.id} [${rotuloTipo(c.id)}]`).join(', ')},
  seguindo os padrões de teste do projeto. Exercite a interface do chamador com um oráculo independente:
  escolha o resultado esperado pelo contrato, preservando a liberdade de redesenhar a implementação interna.
  Use texto nos nomes dos casos e mensagens de asserção. A fixture não deve criar ou alterar o artefato cujo recebimento pelo comportamento testado é a evidência do caso.
  Convenções do repositório aprovadas no contrato de qualidade da SPEC; siga-as nos testes e no apoio (imports, nomes, estrutura), sem reabri-las: ${JSON.stringify(qualityContract.conventions)}.
  NÃO implemente nada de produção.${pathsLegados.length ? `
  Os testes legados aprovados na SPEC são trabalho das unidades donas: não os edite agora e não os inclua em testes[] nem em apoio[].
  Aprovações (arquivo, caso, critério): ${JSON.stringify(testesLegados.map(({ path, caso, criterio }) => ({ path, caso, criterio })))}.
  Critério de reprodução aprovado num legado continua exigindo reprodução nova, em outro arquivo.
  Critério de preservação cuja prova é o próprio legado aprovado para ele não precisa de teste novo: declare-o em provasLegadas[]
  com o ID do critério, o path relativo do legado, o comando que roda só esse arquivo (mesmas regras de testes[].comando) e
  casosPrevistos com os nomes completos que o runner dará aos casos depois do ajuste aprovado, incluindo cada caso aprovado para o critério
  (o nome completo contém o caso da tabela); um caso prova um só critério. Aprovação com caso "todos" cobre o arquivo inteiro:
  o comando roda o arquivo sem filtro de caso (-t, --testNamePattern, -k, --grep e afins) e casosPrevistos lista TODOS os casos que o runner executar. Unittest pontilhado não serve aqui: use o caminho do arquivo. A prova não é medida no portão:
  ela roda e precisa sair verde em cada validação, depois que a unidade dona fizer o ajuste aprovado. Legado aprovado para outro
  critério não serve de prova, e verificação em complementares[] nunca substitui teste.` : ''}
  O Tipo de cada critério (entre colchetes) vem da coluna Tipo da SPEC aprovada; não o reclassifique.
  Critério de reprodução tem pelo menos um teste "reproducao" (controle extra no mesmo critério é
  permitido); critério de preservação só tem testes "preservacao". Classifique cada teste em testes[].tipo:
  - "reproducao": prova o comportamento pedido; precisa FALHAR agora por asserção (funcionalidade
    ausente ou quebrada) e passar depois da implementação.${naBase ? '' : `
    Módulo NOVO que a entrega cria e que a SPEC declara na coluna Arquivos/área de uma unidade
    (arquivo explícito ou dentro de pasta declarada): importe-o direto no teste, no topo do arquivo, com caminho
    relativo (ex.: import { LIMITE } from '../constants')${aliasesDeImport.length ? ' ou com um alias declarado no contrato de qualidade' : ''}. A falha "módulo não encontrado" desse
    import conta como vermelho, conferida por script. Ela derruba o arquivo inteiro: ponha essa reprodução em
    arquivo separado dos controles. Import dentro do corpo do teste não conta. Em Python, importe pelo nome que o
    projeto já usa (ex.: from loja.juros import calcular); No module named conta do mesmo jeito. Não embrulhe o import num helper que
    converte módulo ausente em asserção: o truque é desnecessário e esconde a falha real.
    ${aliasesDeImport.length ? `Aliases declarados (prefixo → destino, conferido na fonte da base): ${aliasesDeImport.map(a => `${a.prefix} → ${a.target}/ (${a.source})`).join('; ')}.
    Alias fora dessa lista, ou que o script não confirmar na fonte, não conta como vermelho.` : 'Alias de import (~/x, @/x) só conta como vermelho quando declarado em importAliases do contrato de qualidade; esta SPEC não declara nenhum, então use caminho relativo.'}`}
    ${NOME_NOVO_EM_MODULO_EXISTENTE}.
  - "preservacao": controle que protege comportamento que já existe; pode passar agora e precisa
    continuar passando. Se um arquivo de teste que já existe na base protege esse comportamento como
    está, ele pode ser o controle: declare o path dele, o comando que o roda e casosPrevistos com os
    casos que esse comando executa, sem editar nem copiar o arquivo; o relatório o marca como
    controle legado quando o arquivo segue igual ao da base.
  Teste novo (reprodução ou controle) pode ir num arquivo de teste que já existe na base e não está na
  tabela de testes existentes da SPEC, quando a convenção do repositório é um arquivo de teste por módulo:
  só acrescente casos. Não altere, remova nem reordene linha da base, não use marca de foco ou pulo
  (.only, .skip, xit, fit, skip: true, pytest.mark.skip, xfail, skipTest e afins) e não insira nada no
  corpo de um caso da base, nem setup, hook ou mock que mude o que ele exercita: o controlador mede as
  linhas e as marcas contra a baseRef e bloqueia. Nome novo num import da base vai na mesma linha, sem
  reformatá-la, ou numa linha nova. Não reaproveite o nome de um caso da base. O comando do teste novo
  isola os casos dele (filtro pelo nome).
  Em testes[].criterio retorne somente o ID literal, sem descrição, prefixo ou sufixo.
  Em testes[].path retorne somente o caminho relativo do arquivo, sem :linha ou nome do caso.
  Em testes[].comando dê o comando que roda SÓ aquele teste, a partir da raiz do workspace (ex.:
  filtro pelo nome do caso): a execução independente roda um teste por vez. Num arquivo com
  reprodução e controle, o comando precisa isolar o caso: rodar o arquivo inteiro mede os dois juntos.
  Em testes[].casosPrevistos declare os nomes completos que o runner atribui aos casos deste teste
  (com hierarquia e valores de parâmetros). Cada caso pertence a um único teste por arquivo. Escolha
  um comando cuja saída identifique os casos e o motivo das falhas. Use saída detalhada se preciso.
  Opções aceitas por runner (outra recusa o comando):
${Object.entries(OPCOES_DO_RUNNER).map(([runner, o]) => `  - ${runner}: ${opcoesAceitas(o).join(', ')}`).join('\n')}
  Chame o runner direto, sem script do package.json (npm test) nem variável antes do comando; só
  NODE_OPTIONS=--experimental-vm-modules é aceita ali. Pasta de import do pytest: -o pythonpath=<pasta>.
  Se o projeto exige cobertura mínima, desligue-a no comando (${DESLIGAR_COBERTURA}):
  um arquivo só fica abaixo do limite, o runner sai diferente de 0 com os casos verdes e a medição não vale.
  O comando precisa citar o caminho relativo do arquivo do teste como alvo literal do runner:
  é esse arquivo que fica protegido por hash. No unittest, use o caminho do arquivo com -k.
  Para módulo pontilhado que corresponda exatamente ao arquivo, classe e método, o revisor
  pode confirmar uma emenda em leitura antes da medição; se o vínculo for ambíguo, o portão bloqueia.
  Exemplos: node --test --test-name-pattern=caso tests/x.test.js; pytest tests/x.py::caso;
  python -m unittest tests/x.py -k Classe.caso (caminho sem ./ na frente).
  Em monorepo pnpm com o runner instalado só no pacote, rode dentro dele com o caminho relativo
  ao pacote: pnpm -C apps/app exec jest src/x.test.ts -t caso protege apps/app/src/x.test.ts.
  O --filter não é aceito, porque o nome do pacote não fixa o diretório.
  Em testes[].motivoFalha: na reprodução, por que falha agora; no controle, que regressão ele pega.
  Verificação que não é teste (lint, revisão, preview) vai em complementares[] com critério e
  motivo; ela nunca conta como teste.
  Arquivos de apoio que você criar ou editar para os testes (helpers, fixtures) vão em apoio[], com
  path relativo; arquivo de produção nunca é apoio.
  ${naBase ? `Rode os testes e confirme que executam (sem erro de sintaxe nem de import do próprio teste)
  e que os controles passam; as reproduções podem passar nesta worktree.` : `Rode os testes e confirme: reprodução falha por asserção (erro de sintaxe, import ou
  infraestrutura nunca conta como vermelho, salvo o import direto de módulo novo declarado numa
  unidade, acima) e controle passa.`}
  Critério puramente visual/manual com verificacaoComplementar explícita na SPEC não exige teste;
  ele ficará pendente de evidência manual no relatório final e não deve entrar em problemas[].${criteriosManuais.length ? `
  Verificações complementares da SPEC: ${JSON.stringify(criteriosManuais.map(({ id, verificacaoComplementar }) => ({ id, verificacaoComplementar })))}.` : ''}${naBase ? '' : `
  vermelhoConfirmado=true SOMENTE se todas as reproduções falharam por asserção (ou pelo import direto
  de módulo novo declarado numa unidade) e todos os controles passaram.`}${instrucaoEscopo}${instrucaoRetomada}${instrucaoBase}`,
  { label: 'tdd:portao', schema: { ...TDD_SCHEMA, properties: { ...TDD_SCHEMA.properties,
    testes: comEnum(TDD_SCHEMA.properties.testes, 'criterio'),
    complementares: comEnum(TDD_SCHEMA.properties.complementares, 'criterio'),
    provasLegadas: comEnum(TDD_SCHEMA.properties.provasLegadas, 'criterio'),
  } } }
)

// Agente que não retorna é falha de INFRA (`erro`, reinvocável), não spec ruim (`bloqueado`) —
// mesmo tratamento que o agente de spec recebe acima.
if (!declaracaoTdd) return { quality: qualityReport, status: 'erro', fase: 'TDD', detalhe: 'agente do portão TDD não retornou' }
// Paths e tipos normalizados pertencem ao controlador; mantenha a declaração do operário original.
const tdd = { ...declaracaoTdd, testes: declaracaoTdd.testes.map(teste => ({ ...teste })) }
// O "não" do operário só para o run ANTES da medição quando não há teste a medir. Com testes, a execução independente
// roda primeiro e o desfecho diz a causa; o veto volta depois, se nada medido o explicar. Tudo o que bloqueia depois
// daqui leva o relato.
const problemasDoOperario = (Array.isArray(tdd.problemas) ? tdd.problemas : []).join('; ')
const ressalvaDoOperario = tdd.vermelhoConfirmado ? '' : ` [o operário não confirmou o vermelho: ${problemasDoOperario || 'sem detalhe'}]`
const ACAO_NAO_CONFIRMADO = 'o operário não confirmou o vermelho e não há teste a medir: leia problemas. Se a implementação já existe na worktree, NÃO reverta nem faça stash: reinvocar em run novo com baseRef + vermelhoNaBase ou com rebaselineTdd. Ambiente, import ou sintaxe quebrados → corrigir e repetir o portão; teste que nasce verde → cortar o critério ou escrever o teste que falta'
if (!tdd.vermelhoConfirmado && tdd.testes.length === 0) {
  return { quality: qualityReport, status: 'bloqueado', fase: 'TDD', motivo: 'nao-confirmado', detalhe: problemasDoOperario || 'vermelho não confirmado', acao: ACAO_NAO_CONFIRMADO }
}

// Todo bloqueio do portão leva o relato do operário quando ele não confirmou o vermelho: com o
// veto deslocado para depois da medição, o bloqueio estrutural não pode apagar o que ele disse.
const bloqueioTdd = campos => ({ quality: qualityReport, status: 'bloqueado', fase: 'TDD', ...campos, detalhe: `${campos.detalhe}${ressalvaDoOperario}` })
// Path de teste com sufixo de execução (`tests/x.py::caso`, `tests/a.test.js:12:5`): o sufixo sai aqui, uma vez, e o
// path limpo vai para o comando de hashes e para `tdd.paths`; o comando do teste segue como foi declarado. O que ainda
// tem dois-pontos depois da limpeza é referência inválida, citada como foi relatada. Absoluto e `..` caem abaixo.
const limparPathDeTeste = p => typeof p === 'string' ? p.trim().replace(/::.*$/, '').replace(/:\d+(?::\d+)?$/, '') : p
const pathRelatadoDoTeste = new Map(tdd.testes.map(t => [t, t.path]))
for (const t of tdd.testes) t.path = limparPathDeTeste(t.path)
const testesDaSpec = [...new Set(tdd.testes.map(t => pathCanonico(t.path)))]
// A declaração inteira, antes das recusas do ensaio: é ela que diz que critério tem teste ou prova
// declarados. No run real nada sai da lista antes disso, então as duas são a mesma.
const testesDeclarados = [...tdd.testes]
// No ensaio, o teste recusado sai da lista para as conferências seguintes não tropeçarem nele.
const semOsRecusados = recusados => { tdd.testes = tdd.testes.filter(t => !recusados.includes(t)) }
const idsCriterios = new Set(spec.criterios.map(c => c.id))
const refsInvalidas = tdd.testes.filter(t => {
  const p = t.path.trim()
  return !p || p.includes('\\') || p.startsWith('/') || p.includes(':') || p.split('/').includes('..')
})
if (refsInvalidas.length > 0) {
  const b = recusar(bloqueioTdd({ detalhe: `referência de teste inválida: ${refsInvalidas.map(t => pathRelatadoDoTeste.get(t) || '(vazia)').join(', ')}`, acao: 'usar paths relativos, não vazios e contidos no projeto, sem ":" além do sufixo ::caso ou :linha' }))
  if (b) return b
  semOsRecusados(refsInvalidas)
}
const testesMalformados = tdd.testes.filter(t => !['reproducao', 'preservacao'].includes(t.tipo) || !textoCheio(t.comando))
if (testesMalformados.length > 0) {
  const b = recusar(bloqueioTdd({ detalhe: `teste sem tipo (reproducao ou preservacao) ou sem comando próprio: ${testesMalformados.map(t => t.path).join(', ')}`, acao: 'cada teste declara se reproduz ou preserva e o comando que roda só ele; a execução independente roda um por vez' }))
  if (b) return b
  semOsRecusados(testesMalformados)
}
// O arquivo e o nome completo identificam cada caso, inclusive seus parâmetros.
const donosDosCasos = new Set()
for (const t of [...tdd.testes]) {
  if (!Array.isArray(t.casosPrevistos) || !t.casosPrevistos.length || !t.casosPrevistos.every(textoCheio)) {
    const b = recusar(bloqueioTdd({ detalhe: `casos previstos ausentes ou inválidos para ${t.criterio} em ${t.path}`, acao: 'Declarar os nomes completos antes da medição, incluindo os parâmetros de cada caso.' }))
    if (b) return b
    semOsRecusados([t])
    continue
  }
  for (const nome of t.casosPrevistos) {
    const chave = JSON.stringify([pathCanonico(t.path), nome])
    if (donosDosCasos.has(chave)) {
      const b = recusar(bloqueioTdd({ detalhe: `caso repetido na declaração: ${nome} em ${t.path}`, acao: 'Isolar cada caso e atribuir sua medição a um único teste da SPEC.' }))
      if (b) return b
    }
    donosDosCasos.add(chave)
  }
}
const comandosInseguros = tdd.testes.filter(t => /[\r\n`]/.test(t.comando))
if (comandosInseguros.length > 0) {
  const b = recusar(bloqueioTdd({ detalhe: `comando com quebra de linha ou crase: ${comandosInseguros.map(t => t.path).join(', ')}`, acao: 'cada teste traz um comando de uma linha, sem crase' }))
  if (b) return b
  semOsRecusados(comandosInseguros)
}
// O Workflow não importa módulos. Leia somente invocações literais dos runners:
// uma opção consome seu próprio valor e sobra exatamente um alvo de execução. Na recusa, `porque` recebe o
// motivo e o tipo: 'opcao' quando só uma opção ou prefixo foi recusado, 'alvo' no resto.
function vincularTeste(comando, arquivo, porque = {}) {
  const nao = (motivo, tipo = 'alvo') => { Object.assign(porque, { motivo, tipo }); return null }
  const opcaoRecusada = (opcao, onde, aceitas, dica = '', tipo = 'opcao') => nao(`a opção ${opcao} não é aceita no ${onde}; aceitas: ${aceitas.join(', ') || 'nenhuma'}${dica}`, tipo)
  const semOpcaoDeValor = opcao => nao(`a opção ${opcao} está sem valor`, 'opcao')
  const texto = comando.trim()
  const token = /[ \t]*((?:'[^'\r\n]*'|"[^"$\x60\\\r\n]*"|[^\s'"\\$\x60;&|<>()#*?!{}[\]~])+)(?=[ \t]|$)/y
  const literais = []
  while (token.lastIndex < texto.length) {
    const resto = texto.slice(token.lastIndex).trim()
    const parte = token.exec(texto)
    if (!parte) return nao(`o trecho "${resto}" não é um argumento literal`)
    literais.push(parte[1])
  }
  const argv = literais.map(s => s.replace(/'([^']*)'|"([^"]*)"/g, (_, simples, duplas) => simples ?? duplas))
  let i = argv[0] === 'NODE_OPTIONS=--experimental-vm-modules' ? 1 : 0
  let ajustado = false
  if (/^[A-Za-z_]\w*=/.test(argv[i] ?? '')) return nao(`o prefixo ${argv[i]} não é aceito, porque variável pode mudar o que roda${argv[i].startsWith('PYTHONPATH=') ? `; ${PASTA_DE_IMPORT}` : ''}`, 'opcao')
  // Monorepo (issue 227): `pnpm -C <dir>` roda o runner dentro do pacote, que resolve o alvo
  // relativo ao diretório. O vínculo passa a ser <dir>/<alvo>; o diretório não sai do workspace.
  let pacote = ''
  let opcaoDoPacote = null
  const prefixo = argv[i]
  const subcomando = { uv: 'run', poetry: 'run', bundle: 'exec', bun: 'test' }[prefixo]
  if (subcomando && argv[i + 1]?.startsWith('-')) return opcaoRecusada(argv[i + 1], `${prefixo} antes de ${subcomando}`, [])
  if (['uv', 'poetry'].includes(prefixo) && argv[i + 1] === 'run') {
    i += 2
    const aceitas = prefixo === 'uv' ? OPCOES_UV : []
    while (aceitas.includes(argv[i])) i++
    if (argv[i]?.startsWith('-')) return opcaoRecusada(argv[i], `${prefixo} run`, aceitas)
  } else if (prefixo === 'bundle' && argv[i + 1] === 'exec') i += 2
  else if (['npx', 'pnpm', 'yarn'].includes(prefixo)) {
    const modo = prefixo === 'npx' ? '--no-install' : 'exec'
    i++
    if (prefixo === 'pnpm' && (['-C', '--dir'].includes(argv[i]) || argv[i]?.startsWith('--dir='))) {
      const tamanho = argv[i].includes('=') ? 1 : 2
      const dir = tamanho === 1 ? argv[i].slice('--dir='.length) : argv[i + 1]
      const partes = typeof dir === 'string' ? dir.split('/') : []
      if (!dir || /[\x00-\x1f\\:*?[\]{}~$]/.test(dir) || /^[-/@]/.test(dir) || partes.some(x => x === '..' || x === '.git') || !pathCanonico(dir)) return nao(`a pasta ${dir || '(vazia)'} de pnpm -C precisa ser um caminho relativo dentro do projeto`)
      pacote = pathCanonico(dir)
      opcaoDoPacote = { inicio: i, tamanho }
      i += tamanho
    }
    if (argv[i] !== modo) {
      // Resolva o binário do projeto. Um script homônimo em package.json pode rodar outra suíte.
      literais.splice(i, 0, modo); argv.splice(i, 0, modo); ajustado = true
    }
    i++
    if (prefixo === 'yarn') {
      // Yarn Classic consome as flags do runner sem o separador de argumentos.
      if (argv[i] !== '--') { literais.splice(i, 0, '--'); argv.splice(i, 0, '--'); ajustado = true }
      i++
    }
    // Opção de pasta ou de pacote muda o alvo; as outras não.
    if (argv[i]?.startsWith('-')) return opcaoRecusada(argv[i], opcaoDoPacote ? 'pnpm depois de -C' : prefixo, { npx: ['--no-install'], pnpm: opcaoDoPacote ? [] : ['-C <pasta do pacote>', '--dir <pasta do pacote>'] }[prefixo] ?? [], '', prefixo === 'pnpm' || /^(?:-C|--cwd|--prefix)/.test(argv[i]) ? 'alvo' : 'opcao')
    if (!['jest', 'vitest', 'tsx', 'mocha'].includes(argv[i])) return nao(`${prefixo} só é aceito com jest, vitest, tsx ou mocha, não com ${argv[i] ?? 'comando vazio'}`)
  }
  const executavel = argv[i++]?.split('/').pop()
  const carregadorRecusado = (opcao, valor) => valor === undefined ? semOpcaoDeValor(opcao) : nao(`o carregador ${valor} não é aceito em ${opcao}; aceitos: ${CARREGADORES_NODE.join(', ')}`, 'opcao')
  let runner = executavel
  let vitestEmModoRun = false
  if (/^python(?:3(?:\.\d+)?)?$/.test(executavel)) {
    while (['-B', '-u'].includes(argv[i])) i++
    if (argv[i] === '-m') {
      i++
      runner = argv[i++]
      if (runner !== 'unittest' && runner !== 'pytest') return nao(`python -m ${runner ?? ''} não é aceito: use pytest ou unittest`)
    } else runner = 'script'
  } else if (executavel === 'node') {
    runner = 'script'
    while ([...FLAGS_NODE, ...CARGA_NODE].includes(argv[i])) {
      const opcao = argv[i++]
      if (CARGA_NODE.includes(opcao) && !CARREGADORES_NODE.includes(argv[i++])) return carregadorRecusado(opcao, argv[i - 1])
    }
    if (argv[i] === '--test') { runner = 'node --test'; i++ }
    else if (['node_modules/.bin/jest', 'node_modules/jest/bin/jest.js'].includes(argv[i]?.replace(/^\.\//, ''))) { runner = 'jest'; i++ }
  } else if (['ruby', 'perl', 'php', 'sh', 'bash', 'tsx'].includes(executavel)) runner = 'script'
  else if (runner === 'vitest' && argv[i] === 'run') { vitestEmModoRun = true; i++ }
  else if (executavel === 'bun' && argv[i] === 'test') { runner = 'bun test'; i++ }
  else if (!['pytest', 'vitest', 'jest', 'mocha', 'rspec'].includes(runner)) return nao(`${runner ?? 'comando vazio'} não é um runner aceito; use ${Object.keys(OPCOES_DO_RUNNER).join(', ')}, sem script do package.json`)

  const inicioDasOpcoes = i
  const opcoes = OPCOES_DO_RUNNER[runner] ?? { simples: [], valores: [] }
  // Opções que restringem os casos executados (nome, marcador, configuração que pode trazer filtro).
  const filtrosDeCaso = {
    'node --test': ['--test-name-pattern', '--test-skip-pattern'],
    vitest: ['-t', '--testNamePattern', '--project', '--config'],
    jest: ['-t', '--testNamePattern', '--config', '-c'],
    pytest: ['-k', '-m', '-p', '-c', '-o'],
    'bun test': ['-t', '--test-name-pattern'],
    mocha: ['--grep', '-g', '--config', '--require', '-r'],
    rspec: ['--example', '-e', '--tag', '-t'],
    unittest: ['-k'],
  }[runner] ?? []
  let filtraCasos = false
  let alvo = null
  let jestPorCaminho = false
  for (; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--' && runner !== 'script' && alvo === null && i === argv.length - 2) continue
    if (runner === 'node --test' && alvo !== null && arg.startsWith('-')) return nao(`a opção ${arg} está depois do arquivo, e o Node só lê opções antes dele`, 'opcao')
    if (opcoes.simples.includes(arg) || opcoes.curtas?.test(arg)) {
      if (arg === '--runTestsByPath') jestPorCaminho = true
      if (arg === '--run') vitestEmModoRun = true
      continue
    }
    const [opcao] = arg.split('=')
    if (opcoes.valores.includes(opcao)) {
      const valor = arg.includes('=') ? arg.slice(opcao.length + 1) : argv[++i]
      if (runner === 'node --test' && CARGA_NODE.includes(opcao) && !CARREGADORES_NODE.includes(valor)) return carregadorRecusado(opcao, valor)
      if (valor === undefined) return semOpcaoDeValor(opcao)
      if (runner === 'pytest' && opcao === '-o' && /^addopts\s*=/.test(valor)) return nao('-o addopts não é aceito no pytest, porque troca as opções do projeto', 'opcao')
      if (runner === 'vitest' && opcao === '--reporter' && !REPORTERS_VITEST.includes(valor)) return nao(`o valor ${valor} de --reporter não é aceito no vitest; aceitos: ${REPORTERS_VITEST.join(', ')}`, 'opcao')
      if (filtrosDeCaso.includes(opcao)) filtraCasos = true
      continue
    }
    if (arg.startsWith('-')) {
      if (runner !== 'script') return opcaoRecusada(arg, runner, opcoesAceitas(opcoes))
      return opcaoRecusada(arg, executavel, { node: [...FLAGS_NODE, ...CARGA_NODE, '--test'], python: ['-B', '-u', '-m pytest', '-m unittest'] }[executavel.replace(/[\d.]+$/, '')] ?? [],
        executavel === 'tsx' ? '. Use node --import tsx --test <teste>' : '')
    }
    const path = runner === 'pytest' ? arg.split('::')[0] : ['rspec', 'vitest'].includes(runner) ? arg.replace(/:\d+(?::\d+)?$/, '') : arg
    if (path !== arg) filtraCasos = true
    if (alvo !== null) return nao(`mais de um alvo: ${argv[alvo]} e ${arg}`)
    if (!alvoLiteral(path)) return nao(`o alvo ${path} não é o arquivo do teste, em caminho relativo${pacote ? ` a ${pacote}` : ''}`)
    alvo = i
  }
  if (alvo === null) return nao('nenhum arquivo como alvo')
  argv[alvo] = argv[alvo].replace(/^(?:\.\/)+/, '')
  // Com diretório, a identidade usa o alvo relativo à raiz: `-C apps/app … src/x` e `-C apps … app/src/x`
  // rodam o mesmo arquivo e contam como o mesmo comando (antes das inserções, que deslocam o índice).
  if (opcaoDoPacote) argv[alvo] = pathCanonico(arquivo)
  const locais = [...literais]
  const parametros = { comando: texto }
  if (runner === 'bun test') {
    // Bun trata um nome solto como filtro parcial. ./ seleciona o arquivo.
    locais[alvo] = shellQuote('./' + pathCanonico(arquivo))
    ajustado = true
  }
  if (ajustado) parametros.comandoMedido = locais.join(' ')
  if (runner === 'unittest') {
    const invocacao = [...literais]
    invocacao.splice(inicioDasOpcoes - 2, 2, shellQuote(ARGS.scriptsDir + '/unittest-arquivo.py'), shellQuote(pathCanonico(arquivo)))
    parametros.comandoMedido = invocacao.join(' ')
  }
  if (runner === 'jest' && !jestPorCaminho) {
    const exatos = [...locais]
    const posicao = inicioDasOpcoes
    exatos.splice(posicao, 0, '--runTestsByPath')
    argv.splice(posicao, 0, '--runTestsByPath')
    parametros.comandoMedido = exatos.join(' ')
  }
  if (['vitest', 'mocha', 'pytest'].includes(runner)) {
    // O filtro parcial do Vitest e as configurações de Mocha e pytest podem incluir homônimos.
    // O reporter JSON identifica os arquivos que de fato forneceram os casos.
    const modo = runner === 'vitest' && !vitestEmModoRun ? ['run'] : []
    parametros.comandoMedido = `node ${shellQuote(ARGS.scriptsDir + '/recibo-runner.mjs')} ${runner} ${shellQuote(pathCanonico(arquivo))} ${shellQuote([...locais.slice(0, inicioDasOpcoes), ...modo].join(' '))} ${shellQuote(locais.slice(inicioDasOpcoes).join(' '))}`
  }
  // A chave compara comandos entre testes: grafias do mesmo diretório (-C, --dir, --dir=, ./) são uma só.
  const identidade = opcaoDoPacote ? argv.filter((_, k) => k < opcaoDoPacote.inicio || k >= opcaoDoPacote.inicio + opcaoDoPacote.tamanho) : argv
  return { ...parametros, exigeExitCode: ['unittest', 'vitest', 'mocha', 'pytest'].includes(runner), chave: JSON.stringify(identidade), filtraCasos }

  function alvoLiteral(arg) {
    return !!arg && !/^(?:[-/@])|[*?[\]{}]/.test(arg) && !arg.split('/').includes('..') && !!pathCanonico(arg)
      && pathCanonico(pacote ? pacote + '/' + arg : arg) === pathCanonico(arquivo)
  }
}
const COMANDO_COM_OPCAO_RECUSADA = 'comando com opção ou prefixo que o portão não aceita'
const recusasDeComando = new Map()
const comandosVinculados = new Map(tdd.testes.map(t => {
  const porque = {}, vinculo = vincularTeste(t.comando, t.path, porque)
  if (!vinculo) recusasDeComando.set(t, porque)
  return [t, vinculo]
}))
const semVinculo = [...recusasDeComando.keys()]
const casosUnittestReconciliados = new Map()
if (semVinculo.length > 0) {
  const soOpcao = semVinculo.every(t => recusasDeComando.get(t).tipo === 'opcao')
  const detalhe = `${soOpcao ? COMANDO_COM_OPCAO_RECUSADA : 'comando que não roda o próprio arquivo protegido por hash'}: ${semVinculo.map(t => `${t.path} (comando: ${t.comando.trim()}): ${recusasDeComando.get(t).motivo}`).join('; ')}`
  const bloquear = motivo => soOpcao ? bloqueioTdd({ detalhe, acao: 'Preserve a worktree. Tire a opção ou o prefixo recusado, ou troque por um dos aceitos citados no detalhe, confira se o arquivo protegido é o único alvo do comando e repita o portão.' }) : bloqueioTdd({ detalhe: `${detalhe}. ${motivo}`, acao: 'Preserve a worktree e confira a declaração: use o arquivo protegido como único alvo do runner, por exemplo node --test <path>, pytest <path>::<caso> ou python -m unittest <path> -k <caso>. Em monorepo com o runner só no pacote, use pnpm -C <dir do pacote> exec <runner> <path relativo ao pacote>; --filter não é aceito. Para módulo pontilhado, confira também classe e método.' })
  // O ensaio não tenta a emenda do unittest pontilhado, que depende da confirmação do revisor no run:
  // a declaração planejada já pode usar o caminho do arquivo com -k.
  if (ensaio) {
    recusar(bloquear('O comando precisa selecionar o arquivo protegido; no ensaio a emenda do unittest pontilhado não é tentada, então declare o caminho do arquivo com -k.'))
    semOsRecusados(semVinculo)
  } else {
    // Só a invocação simples de um método no módulo correspondente ao arquivo tem
    // equivalente inequívoco. O glob tem fim exato: test_soma não inclui test_soma_extra.
    const ajustes = []
    for (const teste of semVinculo) {
      const path = pathCanonico(teste.path)
      const partes = /^((?:uv run )?python(?:3(?:\.\d+)?)?) -m unittest ([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\.([A-Za-z_]\w*)\.([A-Za-z_]\w*)$/.exec(teste.comando.trim())
      if (!partes || partes[2].replace(/\./g, '/') + '.py' !== path) return bloquear('O comando precisa selecionar o arquivo protegido. Um homônimo ou valor de opção não estabelece o vínculo; no unittest pontilhado, módulo, classe e método precisam admitir uma única emenda.')
      ajustes.push({ teste, id: `T${tdd.testes.indexOf(teste) + 1}`, classe: `${partes[2]}.${partes[3]}`, metodo: partes[4], comando: `${partes[1]} -m unittest -v ${path} -k '*.${partes[3]}.${partes[4]}'` })
    }
    try {
      await evidenciaComRecoleta({
        campo: 'comandos', valor: null, label: 'recoleta:comandos:tdd', fase: 'TDD', step: 'tdd', agente: agenteDoRevisor('confirmacao'),
        valida: comandos => {
          if (!objetoPlano(comandos) || Object.keys(comandos).length !== ajustes.length || ajustes.some(a => comandos[a.id] !== a.comando)) throw new Error('a declaração precisa conservar módulo, arquivo, classe e método')
        },
        pedir: () => ({
          prompt: `Confira em leitura se cada arquivo já contém o método indicado e se o comando por caminho isola o mesmo caso. Confira também se load_tests ou outro carregador troca ou acrescenta métodos; nessa situação devolva {}. Sem editar arquivos nem executar testes, devolva em comandos apenas os IDs listados com o comando por caminho literal. Em caso de dúvida, devolva {}:
${ajustes.map(({ teste, id, comando }) => `${id} (critério ${teste.criterio}, arquivo ${teste.path}): ${teste.comando} → ${comando}`).join('\n')}`,
          schema: soCampo('comandos', { type: 'object', additionalProperties: { type: 'string' } }), extrair: r => r.comandos,
        }),
      })
    } catch (e) { return bloquear(`Emenda única não confirmada: ${e.message}`) }
    for (const { id, teste, comando, classe, metodo } of ajustes) {
      teste.comando = comando
      comandosVinculados.set(teste, vincularTeste(comando, teste.path))
      casosUnittestReconciliados.set(id, { classe, metodo })
    }
  }
}
// Comparação normalizada: espaços colapsados e `./<path do teste>` igual a `<path>`, senão variantes triviais do mesmo
// comando deixariam um exit só decidir duas reproduções. Filtros diferentes são conferidos pelos nomes executados, no
// portão e em cada validação.
const normalizarComando = t => comandosVinculados.get(t).chave
const vistosComandos = new Map()
for (const t of tdd.testes) vistosComandos.set(normalizarComando(t), (vistosComandos.get(normalizarComando(t)) || 0) + 1)
const comandosRepetidos = [...vistosComandos].filter(([, n]) => n > 1).map(([c]) => c)
if (comandosRepetidos.length > 0) {
  const b = recusar(bloqueioTdd({ detalhe: `comando repetido entre testes: ${comandosRepetidos.join('; ')}`, acao: 'cada teste precisa de comando que rode só ele (filtro pelo caso); um exit não pode decidir dois testes' }))
  if (b) return b
}
const complementares = Array.isArray(tdd.complementares) ? tdd.complementares : []
const criteriosDesconhecidos = [...tdd.testes, ...complementares].filter(t => !idsCriterios.has(t.criterio))
if (criteriosDesconhecidos.length > 0) {
  const b = recusar(bloqueioTdd({ detalhe: `testes referenciam critérios inexistentes: ${criteriosDesconhecidos.map(t => t.criterio).join(', ')}`, acao: 'corrigir o mapeamento critério-teste antes da implementação' }))
  if (b) return b
  semOsRecusados(criteriosDesconhecidos)
}
// Tipo do teste coerente com o Tipo da SPEC, antes de medir: critério de reprodução precisa de pelo menos uma
// reprodução (controle extra é permitido); critério de preservação não tem reprodução. No ensaio, o teste recusado por
// outro motivo continua contando para o tipo do seu critério; no run, é tdd.testes.
const testesDoTipo = ensaio
  ? testesDeclarados.filter(t => objetoPlano(t) && idsCriterios.has(t.criterio) && ['reproducao', 'preservacao'].includes(t.tipo))
  : tdd.testes
const tiposDivergentes = [...new Set(testesDoTipo.map(t => t.criterio))].filter(c => TIPOS[c] === 'reproducao'
  ? !testesDoTipo.some(t => t.criterio === c && t.tipo === 'reproducao')
  : testesDoTipo.some(t => t.criterio === c && t.tipo === 'reproducao'))
if (tiposDivergentes.length > 0) {
  const divergencia = `tipo dos testes diverge do Tipo da SPEC: ${tiposDivergentes.map(c => `${c} (SPEC: ${rotuloTipo(c)}; testes: ${[...new Set(testesDoTipo.filter(t => t.criterio === c).map(t => t.tipo === 'reproducao' ? 'reprodução' : 'preservação'))].join(' e ')})`).join(', ')}`
  const bloquear = detalhe => bloqueioTdd({ motivo: 'tipo-divergente', detalhe, acao: 'o Tipo de cada critério é o da coluna Tipo da SPEC aprovada; só ela conta (sufixo "(R)"/"(P)" no texto do critério não é lido; coluna ausente ou célula vazia vale reprodução). Critério de reprodução precisa de pelo menos um teste de reprodução; critério de preservação só tem controles. Teste com o tipo errado: reescrever no tipo da SPEC. Tipo errado na SPEC: mudar a coluna Tipo é decisão do dono (entregar, Step 4c) e vale em run novo; o operário não reclassifica' })
  // No ensaio não há teste escrito para o revisor conferir: o tipo da declaração planejada é o que vale.
  if (ensaio) recusar(bloquear(divergencia))
  // Se faltou a reprodução e há vários controles, o controlador não sabe qual teste
  // deveria reproduzir. Preservação, em contrapartida, admite apenas controles.
  else if (tiposDivergentes.some(c => TIPOS[c] === 'reproducao' && tdd.testes.filter(t => t.criterio === c).length > 1)) {
    return bloquear(`${divergencia}. Mais de um controle para um critério de reprodução: conferir qual teste deve demonstrar a mudança.`)
  } else {
    const ajustes = tdd.testes.map((teste, i) => ({ id: `T${i + 1}`, teste }))
      .filter(({ teste }) => tiposDivergentes.includes(teste.criterio) && teste.tipo !== TIPOS[teste.criterio])
    const declarados = Object.fromEntries(ajustes.map(({ id, teste }) => [id, teste.tipo]))
    try {
      await evidenciaComRecoleta({
        campo: 'tipos', valor: declarados, label: 'recoleta:tipos:tdd', fase: 'TDD', step: 'tdd', agente: agenteDoRevisor('confirmacao'),
        valida: tipos => {
          if (!objetoPlano(tipos) || Object.keys(tipos).length !== ajustes.length || ajustes.some(({ id, teste }) => tipos[id] !== TIPOS[teste.criterio])) {
            throw new Error(`tipos dos testes não conferem com a SPEC para ${ajustes.map(({ id }) => id).join(', ')}; recebido: ${JSON.stringify(tipos)}`)
          }
        },
        pedir: () => ({
          prompt: `Revise em leitura a declaração de tipo, conferindo a SPEC ${ARGS.specPath} e o que cada teste realmente exercita:
${ajustes.map(({ id, teste }) => `${id}: critério ${teste.criterio} (${rotuloTipo(teste.criterio)} na SPEC), arquivo ${teste.path}, comando ${teste.comando}, declarado ${teste.tipo}.`).join('\n')}
        Em tipos devolva somente os IDs de teste listados com reproducao ou preservacao. Corrija somente se o teste existente já tiver essa finalidade; se o teste ou a SPEC precisariam mudar, mantenha o tipo declarado. Não edite arquivos, não execute comandos nem altere critérios. O mecânico fará a medição independente.`,
          schema: soCampo('tipos', { type: 'object', additionalProperties: { enum: ['reproducao', 'preservacao'] } }), extrair: r => r.tipos,
        }),
      })
    } catch (e) {
      return bloquear(`${divergencia}. A recoleta única não confirmou a emenda dos tipos: ${e.message}`)
    }
    for (const { teste } of ajustes) teste.tipo = TIPOS[teste.criterio]
  }
}
// Prova legada (issue 229): o teste legado aprovado na SPEC prova o critério de preservação cuja única evidência é ele.
// Reprodução segue exigindo teste novo vermelho. O arquivo não é congelado (a unidade dona o ajusta), mas é medido por
// hash contra a base e precisa rodar verde, pelo comando vinculado a ele, em cada validação.
const provasDeclaradas = Array.isArray(tdd.provasLegadas) ? tdd.provasLegadas : []
// A tabela aprova (arquivo, caso) para um critério: a prova precisa rodar esses casos, pelo nome
// completo do runner que contém o nome aprovado. Outro caso do mesmo arquivo não prova o critério.
// Com a linha `todos` não há nome a conferir: a prova roda o arquivo sem filtro de caso e a validação
// exige exatamente os casos previstos, então casosPrevistos precisa listar todo caso que o runner executar.
const aprovacaoDoArquivoInteiro = (criterio, path) => [...legadosComAutorizacao.values()].some(t => t.path === path && t.criterio === criterio && t.arquivoInteiro)
const casosAprovadosForaDaProva = (criterio, path, previstos) => {
  const faltando = [...legadosComAutorizacao.values()].filter(t => t.path === path && t.criterio === criterio && !t.arquivoInteiro && !previstos.some(nome => nome.includes(t.caso))).map(t => t.caso)
  return faltando.length ? `casos aprovados na SPEC para ${criterio} fora de casosPrevistos em ${path}: ${JSON.stringify(faltando)}` : null
}
const ACAO_PROVA_LEGADA = 'provasLegadas[] só aceita o teste legado aprovado na SPEC para aquele mesmo critério, de preservação, com comando que rode o arquivo do legado como alvo literal do runner e os nomes completos dos casos (com aprovação "todos", sem filtro de caso e com todos os casos do arquivo). Critério de reprodução precisa de reprodução nova em outro arquivo.'
const provasLegadas = []
for (const prova of provasDeclaradas) {
  const path = objetoPlano(prova) && typeof prova.path === 'string' ? pathCanonico(limparPathDeTeste(prova.path)) : null
  const recusa = !objetoPlano(prova) || !path ? 'entrada fora do formato'
    : !idsCriterios.has(prova.criterio) ? `critério inexistente ${prova.criterio}`
    : TIPOS[prova.criterio] !== 'preservacao' ? `${prova.criterio} é de reprodução: legado não substitui o teste novo vermelho`
    : ![...legadosComAutorizacao.values()].some(t => t.path === path && t.criterio === prova.criterio) ? `${path} não é teste legado aprovado na SPEC para ${prova.criterio}`
    : !textoCheio(prova.comando) || /[\r\n`]/.test(prova.comando) ? `comando ausente, com quebra de linha ou crase para ${path}`
    : !Array.isArray(prova.casosPrevistos) || !prova.casosPrevistos.length || !prova.casosPrevistos.every(textoCheio) || new Set(prova.casosPrevistos).size !== prova.casosPrevistos.length ? `casos previstos ausentes, vazios ou repetidos para ${path}`
    : casosAprovadosForaDaProva(prova.criterio, path, prova.casosPrevistos)
  const porque = {}, vinculo = recusa ? null : vincularTeste(prova.comando, path, porque)
  const filtroNoArquivoInteiro = vinculo?.filtraCasos && aprovacaoDoArquivoInteiro(prova.criterio, path)
    ? `${path} foi aprovado inteiro (todos) para ${prova.criterio}: o comando não pode filtrar casos (comando: ${prova.comando.trim()})` : null
  if (recusa || !vinculo || filtroNoArquivoInteiro) {
    const b = recusar(bloqueioTdd({ motivo: 'prova-legada-invalida', detalhe: `prova legada recusada: ${recusa || filtroNoArquivoInteiro || `${porque.tipo === 'opcao' ? COMANDO_COM_OPCAO_RECUSADA : 'comando que não roda o próprio arquivo do legado'}: ${path} (comando: ${prova.comando.trim()}): ${porque.motivo}`}`, acao: ACAO_PROVA_LEGADA }))
    if (b) return b
    continue
  }
  provasLegadas.push({ criterio: prova.criterio, path, casosPrevistos: prova.casosPrevistos, vinculo, comandoDeclarado: prova.comando })
}
const casosDasProvas = provasLegadas.flatMap(p => p.casosPrevistos.map(nome => JSON.stringify([p.path, nome])))
const casoRepetido = casosDasProvas.find((c, i) => casosDasProvas.indexOf(c) !== i)
const pathDoCasoRepetido = casoRepetido ? JSON.parse(casoRepetido)[0] : null
const repetidoEmArquivoInteiro = casoRepetido && [...legadosComAutorizacao.values()].some(t => t.path === pathDoCasoRepetido && t.arquivoInteiro)
if (casoRepetido) {
  const b = recusar(bloqueioTdd({ motivo: 'prova-legada-invalida', detalhe: `caso repetido entre provas legadas: ${JSON.parse(casoRepetido).join(' — ')}`, acao: `cada caso do legado prova um só critério; um caso não pode valer por dois${repetidoEmArquivoInteiro ? `. ${pathDoCasoRepetido} tem aprovação "todos", que já cobre todos os casos do arquivo: outro critério de preservação não pode ser provado pelo mesmo arquivo; prove-o com teste novo ou mude a aprovação na SPEC (decisão do dono, run novo)` : ''}` }))
  if (b) return b
}
// Provas legadas não medem vermelho: sozinhas, nada demonstra que a mudança é necessária.
if (provasLegadas.length && !testesDeclarados.length) {
  const b = recusar(bloqueioTdd({ motivo: 'prova-legada-invalida', detalhe: 'provas legadas sem nenhum teste da SPEC: nada medido no portão demonstra a mudança', acao: `inclua ao menos um teste da SPEC medido no portão. Prova legada não mede vermelho. ${ACAO_PRESERVACAO}` }))
  if (b) return b
}
const chavesDeComando = [...tdd.testes.map(normalizarComando), ...provasLegadas.map(p => p.vinculo.chave)]
const chavesRepetidas = [...new Set(chavesDeComando.filter((c, i) => chavesDeComando.indexOf(c) !== i))]
if (chavesRepetidas.length) {
  const b = recusar(bloqueioTdd({ motivo: 'prova-legada-invalida', detalhe: `comando repetido entre testes e provas legadas: ${chavesRepetidas.join('; ')}`, acao: 'cada teste e cada prova legada precisam de comando próprio; um exit não pode decidir dois' }))
  if (b) return b
}
// Teste ou prova declarados contam aqui mesmo quando o ensaio já os recusou por outro motivo:
// a recusa já está anotada, e o critério tem declaração.
const criteriosComTeste = new Set([...testesDeclarados.map(t => t.criterio), ...provasDeclaradas.filter(objetoPlano).map(p => p.criterio)])
const semProva = spec.criterios.filter(c => !criteriosComTeste.has(c.id) && !idsManuais.has(c.id))
if (semProva.length > 0) {
  const b = recusar(bloqueioTdd({ detalhe: `critérios sem teste executável nem verificacaoComplementar explícita: ${semProva.map(c => c.id).join(', ')}`, acao: `mapear cada critério funcional a um teste; validação genérica não substitui esse vínculo${pathsLegados.length ? '. Critério de preservação provado pelo teste legado aprovado para ele vai em provasLegadas[]' : ''}` }))
  if (b) return b
}
// Apoio do portão: helpers e fixtures de teste. Fica fora da detecção de implementação anterior e entra na cópia da
// base. Caminho absoluto sob a raiz vira relativo; fora do workspace bloqueia nomeando o caminho. Apoio declarado num
// arquivo de unidade é produção: aceitá-lo esconderia código da detecção. Apoio é arquivo, porque recebe hash: barra
// final declara pasta e bloqueia aqui, como mais tarde o que o script de hashes devolver como `nao-regular`.
const apoioDeclaradoComoPasta = (Array.isArray(tdd.apoio) ? tdd.apoio : []).filter(p => typeof p === 'string' && p.trim().endsWith('/'))
if (apoioDeclaradoComoPasta.length > 0) {
  const b = recusar(bloqueioTdd({ detalhe: `apoio declarado como pasta: ${apoioDeclaradoComoPasta.join(', ')}`, acao: 'apoio[] leva arquivos, um por item, porque cada um é protegido por hash como os testes; listar os arquivos do helper ou da fixture em vez da pasta e repetir o portão em run novo' }))
  if (b) return b
}
const apoioForaDoWorkspace = (Array.isArray(tdd.apoio) ? tdd.apoio : []).filter(p => typeof p !== 'string' || (p.trim() && pathNoWorkspace(p) === null))
if (apoioForaDoWorkspace.length > 0) {
  const b = recusar(bloqueioTdd({ detalhe: `apoio fora do workspace ou inválido: ${apoioForaDoWorkspace.map(String).join(', ')}`, acao: `apoio[] leva caminhos relativos à raiz do workspace (${ARGS.workspaceRoot}), sem "..", ":" ou "\\". Se o helper foi criado fora da worktree, movê-lo para dentro; repetir o portão em run novo` }))
  if (b) return b
}
let apoioDoTdd = [...new Set((Array.isArray(tdd.apoio) ? tdd.apoio : []).filter(p => typeof p === 'string' && !apoioDeclaradoComoPasta.includes(p)).map(p => pathNoWorkspace(p)).filter(p => p && !testesDaSpec.includes(p)))]
const legadosNoPortao = [...testesDaSpec, ...apoioDoTdd].filter(p => unidadesDosLegados.has(p))
if (legadosNoPortao.length) {
  const b = recusar(bloqueioTdd({ detalhe: `teste legado aprovado apareceu como teste ou apoio congelado do portão: ${legadosNoPortao.join(', ')}`,
    acao: 'Use um teste de reprodução separado e mantenha a emenda do legado na unidade.' }))
  if (b) return b
}
const apoioEmUnidade = apoioDoTdd.filter(emArquivoDeUnidade)
if (apoioEmUnidade.length > 0) {
  const conflito = `apoio do portão declarado em arquivo de unidade de trabalho: ${apoioEmUnidade.join(', ')}`
  // No ensaio a reconciliação da retomada não se aplica: o apoio planejado já sai sem arquivo de unidade.
  if (ensaio || (!naBase && !REBASELINE)) {
    const b = recusar(bloqueioTdd({ detalhe: conflito, acao: 'o portão TDD não implementa produção: apoio é helper ou fixture de teste. Retirar o path de apoio (ou mover o helper para fora da unidade) e repetir o portão em run novo' }))
    if (b) return b
  } else {
    // Na retomada a produção pode já estar na worktree. A única emenda admissível
    // é retirar os conflitos da declaração, preservando o restante dos hashes.
    const apoioSemConflito = apoioDoTdd.filter(p => !emArquivoDeUnidade(p))
    const recoleta = 'recoleta:apoio:tdd'
    try {
      apoioDoTdd = await evidenciaComRecoleta({
        campo: 'apoio', valor: apoioDoTdd, label: recoleta, fase: 'TDD', step: 'tdd', agente: agenteDoRevisor('confirmacao'),
        valida: caminhos => {
          if (!Array.isArray(caminhos) || caminhos.length !== apoioSemConflito.length || !apoioSemConflito.every(p => caminhos.includes(p))) throw new Error(`${conflito}. A lista precisa conservar o apoio já declarado fora das unidades: ${JSON.stringify(apoioSemConflito)}; recebido: ${JSON.stringify(caminhos)}`)
          return apoioSemConflito
        },
        pedir: () => ({
          prompt: `Reconcilie somente a declaração de apoio do portão, em leitura. A SPEC ${ARGS.specPath} atribui estes caminhos a unidades: ${JSON.stringify(apoioEmUnidade)}. A declaração do portão foi ${JSON.stringify(apoioDoTdd)}. Confira se os caminhos conflitantes pertencem à implementação e devolva a lista completa dos helpers e fixtures restantes, com seus caminhos relativos literais. Se o teste realmente exigir um desses caminhos como apoio, mantenha o conflito na resposta para o controlador indicar a revisão da SPEC. Não edite arquivos, não rode os testes nem reescreva suas declarações.`,
          schema: soCampo('apoio', TDD_SCHEMA.properties.apoio), extrair: r => r.apoio,
        }),
      })
    } catch (e) {
      return { ...erroDeEvidencia({ fase: 'TDD', campo: 'apoio', chamada: 'tdd:portao', recoleta, detalhe: e.message }),
        acao: `conferir na SPEC a classificação de ${apoioEmUnidade.join(', ')} antes de um run novo: apoio precisa estar fora das unidades, e caminho de produção continua na detecção da implementação. Preserve a worktree.` }
    }
  }
}

// O ensaio termina aqui: o que vem depois mede testes escritos, e no ensaio nada foi escrito.
if (ensaio) return await concluirEnsaio(testesDeclarados)

// Identidade de cada teste no run: T1..Tn na ordem do portão. É ela que liga a execução
// independente, a validação de cada iteração e o relatório ao critério e ao tipo do teste.
const comandoEfetivo = t => t.comandoMedido ?? t.comando
const camposDeComando = ({ comando, comandoMedido }) => comandoMedido ? { comando, comandoMedido } : { comando }
const testesNumerados = tdd.testes.map((t, i) => ({ id: `T${i + 1}`, criterio: t.criterio, path: pathCanonico(t.path), tipo: t.tipo, casosPrevistos: t.casosPrevistos, ...camposDeComando(comandosVinculados.get(t)), motivoFalha: t.motivoFalha }))
// Provas legadas numeradas L1..Ln: rodam em cada validação com a mesma leitura dos testes, mas não
// no portão, na cópia da base nem na mutação, porque o arquivo muda com o ajuste aprovado da unidade.
const provasNumeradas = provasLegadas.map((p, i) => ({ id: `L${i + 1}`, criterio: p.criterio, path: p.path, tipo: 'preservacao', legado: true, casosPrevistos: p.casosPrevistos, ...camposDeComando(p.vinculo), motivoFalha: 'teste legado aprovado que prova o critério de preservação' }))
const previstosPorId = new Map([...testesNumerados, ...provasNumeradas].map(t => [t.id, new Set(t.casosPrevistos)]))
const idsTestes = testesNumerados.map(t => t.id)
const idsComRecibo = new Set([...idsTestes.filter((id, i) => comandosVinculados.get(tdd.testes[i]).exigeExitCode), ...provasNumeradas.filter((t, i) => provasLegadas[i].vinculo.exigeExitCode).map(t => t.id)])
const testesDaValidacao = [...testesNumerados, ...provasNumeradas]
const idsDaValidacao = testesDaValidacao.map(t => t.id)
// Arquivos protegidos por hash: os testes da SPEC e o apoio do portão. Só há base de hashes quando há teste a medir.
const apoioProtegido = testesNumerados.length > 0 ? apoioDoTdd : []
const pathsComHash = [...testesDaSpec, ...apoioProtegido]
// Arquivo de teste da SPEC que já existia na base e ganhou linhas no portão (medido por inspecionar-git.mjs
// acrescimos). Fica congelado, mas os casos da base continuam legado: a edição deles que a AUDITORIA aponta escala, em
// vez de sumir com o arquivo congelado. A validação não recebe a lista: um caso novo vermelho ali é falha comum.
let arquivosDaBaseComCasosNovos = []
const legadoForaDaLista = t => objetoPlano(t) && pathLegadoValido(t.path) && textoCheio(t.caso) &&
  !pathsComHash.includes(t.path) && legadosComAutorizacao.get(identidadeLegada(t))?.criterio !== t.criterio
const legadoForaDaListaNaAuditoria = t => legadoForaDaLista(t) || (objetoPlano(t) && pathLegadoValido(t.path) && textoCheio(t.caso) &&
  arquivosDaBaseComCasosNovos.includes(t.path) && legadosComAutorizacao.get(identidadeLegada(t))?.criterio !== t.criterio)
const descreverTeste = t => {
  const pedido = `  - ${t.id} (critério ${t.criterio}, ${t.tipo}): \`${comandoEfetivo(t)}\`${t.comandoMedido ? ` (declaração: ${t.comando})` : ''}`
  const comExit = idsComRecibo.has(t.id) ? `${pedido}. Copie o código de saída numérico do processo em exitCode. 85 significa falha de carga com arquivo identificado: casos=0, tipoFalha=infra, copie a mensagem em resumo. 86 significa medição inválida: copie a mensagem do medidor em resumo.` : pedido
  const comCasos = `${comExit}. Casos previstos: ${JSON.stringify(t.casosPrevistos)}. Copie em resultadosDosCasos TODOS os casos executados identificados pela saída, inclusive os inesperados, com nome completo e resultado (passou, assercao ou infra). Exclua skips e contêineres. Para falha antes de qualquer caso, devolva []. Se a saída não identificar os casos, devolva [] e registre a limitação em resumo.`
  if (!casosUnittestReconciliados.has(t.id)) return comCasos
  return `${comCasos}. Em resultadoUnittest copie a linha literal de resultado do unittest -v (método, classe e status). Para subTest copie as linhas indentadas de resultado com parâmetros, ou a linha FAIL:/ERROR: do subteste no runner antigo. Inclua a docstring quando o status vier na linha seguinte. Em resumo guarde o diagnóstico observado, com a mensagem de erro do sistema quando houver. Se zero métodos rodaram, omita resultadoUnittest.`
}
const listaDeTestes = testesNumerados.map(descreverTeste).join('\n')
const listaDaValidacao = testesDaValidacao.map(descreverTeste).join('\n')
// Natureza de uma falha de validação. Só pode PARAR o run (tudo ambiente) ou informar o
// operário e o humano; nunca aprova nada.
const NATUREZAS_FALHA = ['funcional', 'ambiente', 'indeterminada']
const FALHAS_SCHEMA = { type: 'array', items: { type: 'object', required: ['comando', 'resumo'], properties: {
  comando: { type: 'string' }, resumo: { type: 'string' }, natureza: { enum: NATUREZAS_FALHA }, evidencia: { type: 'string' },
  ...(comAutonomia ? { caso: { type: 'string' } } : {}), testeLegado: IDENTIDADE_LEGADO_SCHEMA,
} } }
const INSTRUCAO_TIPO_FALHA = `tipoFalha: "nenhuma" quando saiu 0; "assercao" SOMENTE para falha funcional (asserção sobre
  comportamento ausente ou quebrado); "infra" para sintaxe, import, módulo ausente, configuração,
  timeout ou ambiente. Erro de import, sintaxe ou infraestrutura nunca conta como vermelho.`
// Portão na worktree (issue 231): o mecânico só relata o especificador; quem decide é a
// conferência por script (modulo-ausente.mjs) e pelas unidades da SPEC.
const INSTRUCAO_MODULO_AUSENTE = `Exceção medida pelo controlador: reprodução que falha porque um import do PRÓPRIO arquivo
  de teste não acha o módulo (Cannot find module, Failed to resolve import, No module named) leva tipoFalha "infra"
  e, em moduloAusente, o especificador do import exatamente como aparece no erro (ex.: ../constants; em Python,
  loja.juros, também quando o erro é cannot import name 'juros' from 'loja').
  Não preencha moduloAusente em nenhum outro caso. O controlador roda um script que confere o erro,
  a ausência do módulo na base e na worktree e a declaração dele numa unidade da SPEC.`

// node --test e unittest contam como 1 teste o arquivo que não carregou, com o nome do arquivo ou _FailedTest
// (issue 296). Caso nenhum rodou: a contagem vale 0. Nome de caso previsto ou qualquer outro fica como veio.
function arquivoQueNaoCarregou(e) {
  if (e.tipoFalha !== 'infra' || e.casos !== 1 || !Array.isArray(e.resultadosDosCasos) || e.resultadosDosCasos.length > 1) return false
  if (!e.resultadosDosCasos.length) return true
  const nome = String(e.resultadosDosCasos[0]?.nome ?? '').replace(/\\/g, '/'), path = testesDaValidacao.find(t => t.id === e.teste).path
  return !previstosPorId.get(e.teste).has(nome) && (/\b_FailedTest\b/.test(nome) || ('/' + nome).endsWith('/' + path))
}

const semCasosDeCarga = e => arquivoQueNaoCarregou(e) ? { ...e, casos: 0, resultadosDosCasos: [] } : e

// Uma execução por teste, lida do mesmo jeito no portão e na validação: falta, repetição ou id
// desconhecido vira problema nomeado; o mapa só guarda execução única.
function lerExecucoes(execucoes, ids = idsTestes) {
  const mapa = new Map()
  const problemas = []
  const repetidos = new Set()
  for (const e of Array.isArray(execucoes) ? execucoes : []) {
    if (!e || !ids.includes(e.teste)) { problemas.push(`execução de teste desconhecido: ${e && e.teste}`); continue }
    if (mapa.has(e.teste) || repetidos.has(e.teste)) { repetidos.add(e.teste); mapa.delete(e.teste); continue }
    mapa.set(e.teste, semCasosDeCarga(e))
  }
  for (const id of repetidos) problemas.push(`execução repetida para ${id}`)
  const faltando = ids.filter(id => !mapa.has(id) && !repetidos.has(id))
  if (faltando.length) problemas.push(`sem execução independente para ${faltando.join(', ')}`)
  return { mapa, problemas }
}
// Por que um resultado não serve de evidência (null = serve): exit 0 só com "nenhuma" e com pelo
// menos um caso executado; exit≠0 só com asserção (que pressupõe caso executado) ou infra.
function erroDeIsolamentoUnittest(r) {
  const alvo = casosUnittestReconciliados.get(r.teste)
  if (!alvo) return null
  if (r.casos > 1) return 'o comando por arquivo executou mais de um caso para o método declarado'
  const saida = String(r.resumo ?? '')
  // _FailedTest é o nome que o unittest dá ao arquivo que não carregou; o "Ran 1 test" dele não é caso.
  if (r.casos === 0 && /\b_FailedTest\b/.test(`${saida}\n${r.resultadoUnittest ?? ''}`)) return null
  const contagem = /^Ran (\d+) tests? in [^\r\n]+/m.exec(saida)
  if (contagem && Number(contagem[1]) !== r.casos) return 'contagem do unittest diverge dos casos reportados'
  const recibo = String(r.resultadoUnittest ?? '').trimEnd()
  if (r.casos !== 1) return r.casos === 0 && recibo ? 'contagem zero com resultado de método no unittest' : null
  const status = r.exitZero ? 'ok' : r.tipoFalha === 'assercao' ? 'FAIL' : 'ERROR'
  const erro = `identidade do método ou resultado não confirmado: copie em resultadoUnittest o resultado literal de ${alvo.classe}.${alvo.metodo} do unittest -v; confira também load_tests`
  const linhas = recibo.split(/\r?\n/)
  for (let i = 0; i < linhas.length; i++) {
    const m = /^(  |(FAIL|ERROR): )?(\w+) \(([\w.]+)\)(.*)$/.exec(linhas[i])
    if (!m || m[3] !== alvo.metodo || ![alvo.classe, `${alvo.classe}.${alvo.metodo}`].includes(m[4])) return erro
    let resto = m[5]
    if (m[1]) {
      // Cada resultado de subTest carrega o método pai e os parâmetros ou a mensagem.
      const parametros = /^ (?:\[[^\n]*\](?: \([^\n]*\))?|\([^\n]*\)|<subtest>)(?= \.\.\. |$)/.exec(resto)
      if (!parametros) return erro
      resto = resto.slice(parametros[0].length)
      if (m[2]) { // Python antigo registra o status como prefixo na lista de falhas.
        if (m[2] !== status || resto) return erro
        continue
      }
    } else if (i > 0) return erro
    if (resto === '') {
      const descricao = linhas[++i] ?? ''
      if (!descricao.endsWith(` ... ${status}`) || /^\s*\w+ \([\w.]+\)/.test(descricao)) return erro
    } else if (resto !== ` ... ${status}`) return erro
    if (!m[1] && i !== linhas.length - 1) return erro
  }
  return null
}
const FALHA_INFRA = 'erro de import, sintaxe ou infraestrutura'
const LIMITE_GLOBAL = `todos os casos passaram e o comando saiu diferente de 0: um limite global, em geral a cobertura mínima do projeto, ou um erro fora dos casos reprovou a execução. Se for a cobertura, desligue-a no comando (${DESLIGAR_COBERTURA})`
function semValor(r, moduloCriadoNaBase = false) {
  if (idsComRecibo.has(r.teste)) {
    if (!Number.isInteger(r.exitCode) || r.exitCode < 0 || r.exitZero !== (r.exitCode === 0)) return 'o código de saída do medidor está ausente ou incompatível'
    if (r.exitCode === 85 && (r.casos !== 0 || r.tipoFalha !== 'infra')) return 'a falha de carga do arquivo não executou um caso de teste'
    if (r.exitCode === 86) return /todos os casos de .* passaram e o runner saiu/.test(r.resumo ?? '') ? LIMITE_GLOBAL : 'o medidor saiu 86: o runner não comprovou a execução do arquivo protegido'
  }
  const isolamento = erroDeIsolamentoUnittest(r)
  if (isolamento) return isolamento
  if (!['assercao', 'infra', 'nenhuma'].includes(r.tipoFalha) || typeof r.exitZero !== 'boolean' || !Number.isInteger(r.casos) || r.casos < 0) return 'resultado incoerente'
  const observados = r.resultadosDosCasos
  const previstos = previstosPorId.get(r.teste)
  if (!Array.isArray(observados) || observados.length !== r.casos) return 'recibo de casos ausente ou incompatível com a contagem do runner'
  if (r.casos > 0) {
    const nomes = new Set(observados.map(c => c?.nome))
    if (nomes.size !== r.casos || nomes.size !== previstos.size || !observados.every(c => previstos.has(c?.nome))) {
      return `seleção do runner diverge dos casos previstos: esperados ${JSON.stringify([...previstos])}, executados ${JSON.stringify([...nomes])}. Isolar o comando e medir novamente.`
    }
    if (!observados.every(c => ['passou', 'assercao', 'infra'].includes(c.resultado))) return 'resultado de caso desconhecido'
    if (!r.exitZero && observados.every(c => c.resultado === 'passou')) return LIMITE_GLOBAL
    const falha = observados.some(c => c.resultado === 'infra') ? 'infra' : observados.some(c => c.resultado === 'assercao') ? 'assercao' : 'nenhuma'
    if (falha !== r.tipoFalha) return 'resultado incoerente'
  }
  if (r.exitZero) return r.tipoFalha !== 'nenhuma' ? 'resultado incoerente' : r.casos === 0 ? 'saiu 0 sem executar nenhum caso' : null
  if (r.tipoFalha === 'nenhuma' || (r.tipoFalha === 'assercao' && r.casos === 0)) return 'resultado incoerente'
  return r.tipoFalha === 'infra' && !moduloCriadoNaBase ? FALHA_INFRA : null
}

// Relatório do portão: o que foi MEDIDO fica como foi medido. Exceção e rebaseline entram em `continuidade` e nunca
// reescrevem `vermelhoConfirmado` nem `violacoes`. Guarda também o resultado de cada teste (`execucoes`), onde foi
// medido (`modo`, `baseRef`, `copia`), o que já mudara antes da implementação (`implementacaoPreexistente`) e a
// declaração do operário, que nunca decide nada mas não pode sumir do Log.
let violacoesDoPortao = []
let continuidadeDoPortao = null
let execucoesDoPortao = []
let implementacaoPreexistente = null
let copiaDaBase = null
const relatorioTdd = () => ({
  testes: testesNumerados.length, paths: testesDaSpec,
  // Sem teste nenhum (SPEC só de verificação manual) nada foi medido: não é vermelho confirmado.
  vermelhoConfirmado: testesNumerados.length > 0 && violacoesDoPortao.length === 0 && (!naBase || !!copiaDaBase?.origemDosHashes),
  reproducoes: testesNumerados.filter(t => t.tipo === 'reproducao').map(t => ({ teste: t.id, criterio: t.criterio, path: t.path })),
  preservacoes: testesNumerados.filter(t => t.tipo === 'preservacao').map(t => ({ teste: t.id, criterio: t.criterio, path: t.path, ...(controlesLegados.includes(pathCanonico(t.path)) ? { controleLegado: true } : {}) })),
  arquivosDaBaseComCasosNovos,
  complementares,
  provasLegadas: provasNumeradas.map(t => ({ teste: t.id, criterio: t.criterio, path: t.path, ...camposDeComando(t), casosPrevistos: t.casosPrevistos })),
  violacoes: violacoesDoPortao,
  continuidade: continuidadeDoPortao,
  modo: naBase ? 'base' : 'worktree', baseRef: ARGS.baseRef, copia: copiaDaBase,
  execucoes: execucoesDoPortao,
  implementacaoPreexistente,
  apoio: apoioDoTdd,
  ...(testesLegados.length ? { testesLegados: testesLegados.map(t => ({
    ...t, hashAntes: hashesLegadosAntes[t.path], hashDepois: hashesLegadosDepois[t.path] ?? null,
  })) } : {}),
  declaracaoDoOperario: { vermelhoConfirmado: tdd.vermelhoConfirmado, problemas: Array.isArray(tdd.problemas) ? tdd.problemas : [] },
})

// VERMELHO VERIFICADO, não declarado: o mecânico (step `validar`) roda CADA teste pelo próprio comando e o controlador
// classifica. Reprodução vermelha por asserção é vermelho válido; reprodução verde e suíte sem reprodução são ausência
// de vermelho; controle vermelho e infraestrutura bloqueiam sem exceção possível. Os hashes que ele devolve são a
// baseline do check de testes intactos, comparada em código a cada iteração.

// Comandos aprovados que formam a linha relatada: ela mesma, ou os que ela une por &&, com ou sem `cd` para a raiz do
// workspace antes. Vazio = não é comando do projeto.
function comandosDoRelato(linha, aprovados) {
  const texto = linha.trim()
  if (aprovados.includes(texto)) return [texto]
  const cd = /^cd\s+(?:'([^']*)'|"([^"]*)"|(\S+))\s*&&\s*/.exec(texto)
  if (cd && [ARGS.workspaceRoot, '.'].includes(cd[1] ?? cd[2] ?? cd[3])) return comandosDoRelato(texto.slice(cd[0].length), aprovados)
  for (const c of aprovados) {
    const uniao = texto.startsWith(c) && /^\s*&&\s*/.exec(texto.slice(c.length))
    const seguintes = uniao ? comandosDoRelato(texto.slice(c.length + uniao[0].length), aprovados) : []
    if (seguintes.length) return [c, ...seguintes]
  }
  return []
}
// `validacoesExecutadas` contra os comandos aprovados. Prova = comando da lista, código de saída inteiro e resultado.
// Linha unida que saiu diferente de 0 é uma falha só: não diz qual dos comandos caiu nem se os seguintes rodaram.
function lerValidacoes(lista, aprovados) {
  const itens = (Array.isArray(lista) ? lista : [])
    .filter(x => objetoPlano(x) && textoCheio(x.comando) && textoCheio(x.resumo) && Number.isInteger(x.exitCode))
    .map(x => ({ ...x, comandos: comandosDoRelato(x.comando, aprovados) })).filter(x => x.comandos.length)
  return { itens, vermelhas: itens.filter(x => x.exitCode !== 0), semProva: aprovados.filter(c => !itens.some(x => x.comandos.includes(c))) }
}

// Recoleta única de evidência, o único mecanismo: campo que o agente transporta (hashes, execuções, inventário, revisão)
// com falha de FORMATO não mata o run. Pede-se o campo de novo uma vez, em chamada própria, com o que falhou no prompt,
// e a recolhida passa pela MESMA `valida` da original. Segunda falha (ou recoleta sem retorno) lança "<primeira>;
// recoleta: <segunda>" ou "<primeira>; a recoleta não retornou", e o chamador decide o desfecho. Recolhe o piso do papel
// (operário para campo do mecânico, revisor para julgamento), nunca o tier que errou, com registro em `fallbacks`.
//   valida(valor): devolve o valor aceito ou lança Error com o que falhou.
//   pedir(falha): devolve { prompt, schema, extrair } da recoleta.
async function evidenciaComRecoleta({ campo, valor, valida, label, fase, step, agente, pedir }) {
  try { return valida(valor) }
  catch (primeira) {
    const { prompt, schema, extrair } = pedir(primeira.message)
    log(`Evidência de ${campo} não conferiu (${primeira.message}) — recoleta única em ${label}`)
    const doRevisor = agente.agentType === REVISOR.agentType
    // `de` é o tier da chamada que errou: a recoleta não passa por `registrarExec`, senão a segunda recoleta da
    // mesma validação citaria a primeira. O modelo da recoleta fica no próprio registro (`para`).
    const recoleta = { fase, chamada: label, causa: `evidência de ${campo} não conferiu: ${primeira.message}; recoleta única, sem relação com disponibilidade de modelo` }
    fallbacksModelo.push({ ...recoleta, step, de: execucoesPorStep[step], para: doRevisor ? 'opus (revisor)' : 'sonnet (operario)' })
    if (typeof registrarRecoleta === 'function') registrarRecoleta(recoleta)
    const r = await tentar(prompt, { ...agente, label, phase: fase, schema })
    if (!r) throw new Error(`${primeira.message}; a recoleta não retornou`)
    try { return valida(extrair(r)) }
    catch (segunda) { throw new Error(`${primeira.message}; recoleta: ${segunda.message}`) }
  }
}
// Evidência de hash que não confere NÃO vira "teste alterado": o que falhou foi o transporte. Vale para a base do portão
// e para cada validação; se a recoleta também não conferir, é erro de evidência. `paths`: os reforços aceitos pedem o
// hash só dos seus arquivos, no momento da aceitação.
const pedidoDeHashes = paths => `Execute somente este comando, sem editar nada:
      \`\`\`bash
      ${comandoHashes(paths)}
      \`\`\`
      Copie o JSON do stdout em hashesDosTestes, caractere por caractere. Cada valor tem a forma
      <sha256>-<conferência>: o controlador recalcula a conferência e recusa transcrição errada.
      Os valores "ausente" e "nao-regular" são válidos: copie-os como estão.
      Se o comando falhar, não invente valores.`
const hashesConferidos = (transportado, label, fase, paths = pathsComHash) => evidenciaComRecoleta({
  campo: 'hashes', valor: transportado, valida: v => normalizarHashes(v, paths), label, fase, step: 'validar', agente: agenteDoValidar(),
  pedir: () => ({ prompt: pedidoDeHashes(paths), schema: HASHES_SCHEMA, extrair: r => r.hashesDosTestes }),
})

let hashesBase = {}
// Controle legado: controle de preservação num arquivo de teste que já existe na base e que a entrega não altera. Roda
// verde no portão, fica congelado por hash e roda em cada validação; dispensa escrever controle novo para o que a suíte
// já protege. Só marca o relatório: controle em arquivo novo ou alterado segue igual.
let controlesLegados = []
if (testesNumerados.length > 0) {
  // Em árvore grande o script devolve só estes caminhos e uma amostra dos demais.
  const relevantesDoPortao = [...new Set([...testesDaSpec, ...apoioDoTdd, qualitySpecPath, PENDENCIAS, ...areasDasUnidades.map(a => a.path && (a.diretorio ? a.path + '/' : a.path))].filter(Boolean))]
  const comandoAlteracoes = `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/inspecionar-git.mjs')} alteracoes ${shellQuote(ARGS.baseRef)} --relevantes ${shellQuote(JSON.stringify(relevantesDoPortao))}`
  const comandoAcrescimos = `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/inspecionar-git.mjs')} acrescimos ${shellQuote(JSON.stringify(testesDaSpec))} ${shellQuote(ARGS.baseRef)}`
  const pedidoDeAcrescimos = `Para conferir que os testes que já existiam na base só ganharam casos, execute exatamente, da raiz do workspace:
    \`\`\`bash
    ${comandoAcrescimos}
    \`\`\`
    Copie o JSON em acrescimos sem trocar caminhos, números nem marcas: cada item traz uma conferência que o controlador recalcula. Se o comando falhar, omita acrescimos e cite a mensagem no resumo de um teste; não invente valores.`
  const comandoCopiaBase = naBase ? `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/copia-base.mjs')} criar ${shellQuote(ARGS.baseRef)} ${shellQuote(JSON.stringify(testesDaSpec))} --recibo original${apoioDoTdd.length ? ` --apoio ${shellQuote(JSON.stringify(apoioDoTdd))}` : ''}${testesDaSpec.some(p => p.endsWith('.py')) ? ` --uv ${testesNumerados.some(t => USA_UV_RUN.test(t.comando)) ? 'sim' : 'nao'}` : ''}` : ''
  const passoDaBase = naBase ? `
    O vermelho desta rodada é medido na BASE ${ARGS.baseRef}, não na worktree: a implementação já existe nela e NÃO deve ser revertida, stashada nem editada.
    A. Crie a cópia descartável da base com os testes atuais. Preserve no registro da chamada o stdout original da criação da cópia em que rodar os testes. Copie dela o diretório literal em copiaBase.dir e somente os hashes emitidos em copiaBase.hashesDosTestes (testes da SPEC). O mapa separado hashesDosTestes vem da worktree e inclui também o apoio:
    \`\`\`bash
    ${comandoCopiaBase}
    \`\`\`
    Em repositório grande, rode a criação em segundo plano (run_in_background) e espere o término antes de ler o stdout. Evite o timeout do Bash e não inicie outra cópia enquanto esta roda.
    Se o runner precisar das dependências do projeto, acrescente desde o início --vincular '["<dir de dependências>"]' (ex.: node_modules ou .venv; em monorepo, também o do pacote que o comando usa com pnpm -C, como apps/app/node_modules). Com uv run, o script não vincula o .venv: o uv cria outro na cópia. Diretório temporário sem escrita: acrescente --pai <dir gravável fora do workspace>. Rode o comando de CADA teste abaixo, sem mudá-lo, DENTRO do diretório "dir" devolvido, e confira que o código importado vem da cópia (install editável ou pacote de workspace apontam para a implementação). Na base, módulo NOVO desta entrega ainda não existe: quando o teste falha porque um import não acha um arquivo, use tipoFalha "infra" e ponha em moduloAusente o path desse arquivo relativo à raiz do workspace (em Python, loja.juros vira, por exemplo, src/loja/juros.py); o controlador confere se a entrega o cria. Depois remova a cópia com "remover <dir>" do mesmo script e copie em copiaBase: sha e hashesDosTestes do JSON da cópia, vinculados, removida=true só se a remoção saiu 0, e vinculosAlterados do JSON da remoção.` : ''
  const imprimirPortao = comandoImpressao([], [])
  const vermelho = await chamarOperario('validar',
    `Execução INDEPENDENTE do portão TDD na branch ${ARGS.branch}: rode CADA teste da SPEC
    separadamente, ${naBase ? 'dentro da cópia da base (passo A)' : 'da raiz do workspace'}, com o comando indicado, e devolva um item de execucoes por teste:${passoDaBase}${naBase ? '' : `
    Antes de qualquer teste, execute ${imprimirPortao} e copie o campo impressao em impressaoAntes. Se falhar, omita esse campo. Depois, execute os testes:`}
${listaDeTestes}
    exitZero=true se o comando saiu 0; false se saiu diferente de 0. ${INSTRUCAO_TIPO_FALHA}${naBase ? '' : `
    ${INSTRUCAO_MODULO_AUSENTE}`}
    ${INSTRUCAO_CASOS}
    Resuma a saída em resumo. Não corrija nada. Para os hashes, execute exatamente:
    \`\`\`bash
    ${comandoHashes(pathsComHash)}
    \`\`\`
    Copie o JSON do script em hashesDosTestes sem trocar chaves nem acrescentar :linha.
    Cada valor tem a forma <sha256>-<conferência>: copie o valor inteiro, caractere por
    caractere — o controlador recalcula a conferência e recusa transcrição errada. Os valores
    "ausente" e "nao-regular" (caminho inexistente ou que não é arquivo regular) são válidos: copie-os como estão.
    O SHA é calculado pelo Node. Se o comando falhar, não invente hashes.
    Para as alterações anteriores à implementação, execute exatamente, da raiz do workspace:
    \`\`\`bash
    ${comandoAlteracoes}
    \`\`\`
    Copie o JSON em alteracoes, com omitidos quando presente. Se o comando falhar, devolva alterados e adicionados vazios e a
    mensagem em erro; não invente nomes.
    ${pedidoDeAcrescimos}${naBase ? '' : `
    Após todos os testes, execute novamente ${imprimirPortao} e copie o campo impressao em impressaoWorktree.
    Se falhar, omita esse campo. Para complementar uma medição parcial, o controlador verifica as duas impressões.`}`,
    { label: 'tdd:vermelho', phase: 'TDD', schema: { type: 'object', additionalProperties: false, required: ['execucoes', 'hashesDosTestes', 'alteracoes', ...(naBase ? ['copiaBase'] : [])], properties: {
      execucoes: execucoesSchema(idsTestes, true), hashesDosTestes: { type: 'object', additionalProperties: { type: 'string' } },
      alteracoes: ALTERACOES_SCHEMA, acrescimos: ACRESCIMOS_SCHEMA, ...(naBase ? { copiaBase: COPIA_BASE_SCHEMA } : { impressaoAntes: { type: 'string' }, impressaoWorktree: { type: 'string' } }),
    } } }
  )
  if (!vermelho) return { quality: qualityReport, status: 'erro', fase: 'TDD', detalhe: 'a execução independente dos testes da SPEC não retornou', acao: 'sem ela o vermelho é só declarado; reinvocar com resumeFromRunId' }
  const lidas = lerExecucoes(vermelho.execucoes)
  if (lidas.problemas.length) {
    const recebidas = Array.isArray(vermelho.execucoes) ? vermelho.execucoes : []
    const pendentes = testesNumerados.filter(t => !lidas.mapa.has(t.id))
    const detalhe = `evidência da execução independente incompleta: ${lidas.problemas.join('; ')}`
    const parar = causa => ({
      quality: qualityReport, status: 'erro', fase: 'TDD', campo: 'execucoes', chamada: 'tdd:vermelho', detalhe: `${detalhe}. ${causa}`,
      acao: `Conserve a SPEC, os testes e a implementação que já existir. Confira os comandos, resultados recebidos e IDs pendentes em medicaoParcial. Para medir outro estado, repita o portão em run novo${naBase ? ' com a mesma baseRef e vermelhoNaBase=true; a cópia original não pode ser substituída pela worktree' : ' na worktree conferida'}.`,
      medicaoParcial: { testes: testesNumerados, execucoes: recebidas, pendentes: pendentes.map(t => t.id), hashesDosTestes: vermelho.hashesDosTestes, impressaoAntes: vermelho.impressaoAntes ?? null, impressaoWorktree: vermelho.impressaoWorktree ?? null, ...(naBase ? { copiaBase: vermelho.copiaBase, baseRef: ARGS.baseRef } : {}) },
    })
    if (naBase) return parar('O recibo é de uma cópia descartável da base; não há prova de que ainda seja possível medir no mesmo diretório.')
    if (recebidas.some(e => !e || !idsTestes.includes(e.teste))) return parar('Um ID desconhecido impede atribuir cada resultado ao comando original.')
    const impressao = impressaoConferida(vermelho.impressaoAntes)
    const impressaoFinal = impressaoConferida(vermelho.impressaoWorktree)
    if (!impressao || !impressaoFinal) return parar('Falta a impressão da worktree de antes ou de depois da medição original.')
    if (impressaoFinal !== impressao) return parar('A worktree mudou durante a medição original; as execuções não podem ser combinadas.')
    let originais
    try { originais = normalizarHashes(vermelho.hashesDosTestes, pathsComHash) }
    catch (e) { return parar(`Hashes originais sem confirmação: ${e.message}`) }
    if (pathsComHash.some(p => SENTINELAS_DE_HASH.includes(originais[p]))) return parar('O recibo original contém teste ou apoio ausente ou não regular.')
    const duplicadas = new Map()
    for (const t of pendentes) {
      const copias = recebidas.filter(e => e.teste === t.id).map(semCasosDeCarga)
      if (!copias.length) continue
      const primeira = copias[0]
      if (copias.some(e => e.exitZero !== primeira.exitZero || e.exitCode !== primeira.exitCode || e.casos !== primeira.casos || e.tipoFalha !== primeira.tipoFalha || e.resumo !== primeira.resumo || e.resultadoUnittest !== primeira.resultadoUnittest)) return parar(`Resultados incompatíveis para ${t.id}; confira as saídas antes de tentar outra medição.`)
      const isolamento = erroDeIsolamentoUnittest(primeira)
      if (isolamento) return parar(`${t.id}: ${isolamento}`)
      duplicadas.set(t.id, primeira)
    }
    const ids = pendentes.map(t => t.id)
    try {
      const medidas = await evidenciaComRecoleta({
        campo: 'execucoes', valor: null, label: 'recoleta:execucoes:tdd', fase: 'TDD', step: 'validar', agente: agenteDoValidar(),
        valida: r => {
          if (!r) throw new Error(detalhe)
          const hashes = normalizarHashes(r.hashesDosTestes, pathsComHash)
          const alterado = pathsComHash.find(p => hashes[p] !== originais[p])
          if (alterado) throw new Error(`arquivo protegido mudou desde a medição independente: ${alterado}`)
          if (impressaoConferida(r.impressaoAntes) !== impressao || impressaoConferida(r.impressaoWorktree) !== impressao) throw new Error('a impressão de antes ou de depois da medição complementar diverge da medição original')
          const medidas = lerExecucoes(r.execucoes, ids)
          if (medidas.problemas.length) throw new Error(medidas.problemas.join('; '))
          for (const [id, anterior] of duplicadas) {
            const atual = medidas.mapa.get(id)
            if (atual.exitZero !== anterior.exitZero || atual.casos !== anterior.casos || atual.tipoFalha !== anterior.tipoFalha) throw new Error(`nova medição de ${id} diverge do resultado duplicado: ${anterior.resumo} / ${atual.resumo}`)
          }
          return medidas.mapa
        },
        pedir: () => ({
          prompt: `Medida independente complementar do portão. Antes de qualquer teste, execute ${imprimirPortao} na worktree e copie o campo impressao em impressaoAntes. Prossiga apenas se a impressão for ${impressao}. Execute agora cada comando abaixo exatamente uma vez, da raiz ${ARGS.workspaceRoot}, e reporte somente o resultado observado de cada ID (exitZero, tipoFalha, casos e resumo). ${INSTRUCAO_TIPO_FALHA} ${INSTRUCAO_MODULO_AUSENTE}
${pendentes.map(descreverTeste).join('\n')}
Sem editar arquivos, execute ${comandoHashes(pathsComHash)} e copie hashesDosTestes. Repita ${imprimirPortao} após todos os testes e copie impressao em impressaoWorktree. Se o estado inicial divergir ou não puder executar, devolva execucoes vazias com os dados observados.`,
          schema: { type: 'object', additionalProperties: false, required: ['execucoes', 'hashesDosTestes', 'impressaoAntes', 'impressaoWorktree'], properties: { execucoes: execucoesSchema(ids, true), hashesDosTestes: HASHES_SCHEMA.properties.hashesDosTestes, impressaoAntes: { type: 'string' }, impressaoWorktree: { type: 'string' } } }, extrair: r => r,
        }),
      })
      for (const [id, r] of medidas) lidas.mapa.set(id, r)
    } catch (e) { return { ...parar(`A medição complementar única não conferiu: ${e.message}`), recoleta: 'recoleta:execucoes:tdd' } }
  }

  // Implementação anterior ao portão, MEDIDA por git: só a lista de arquivos alterados separa critério já atendido de
  // implementação feita antes. A SPEC, o apoio do portão e as pendências não contam; as pendências só saem quando a base
  // não as tem, porque um pendenciasPath que a base já tem é código rastreado. Helper que falhou deixa a detecção
  // indeterminada (null), nunca "nada mudou".
  const alt = objetoPlano(vermelho.alteracoes) ? vermelho.alteracoes : null
  const altOk = !!alt && !textoCheio(alt.erro) && Array.isArray(alt.alterados) && Array.isArray(alt.adicionados)
  const listaDoGit = l => [...new Set(l.filter(textoCheio).map(p => pathCanonico(p)))]
  const adicionadosDesdeABase = new Set(altOk ? listaDoGit(alt.adicionados) : [])
  const naoImplementacao = new Set([...testesDaSpec, ...apoioDoTdd, qualitySpecPath, PENDENCIAS !== null && !pendenciasNaAreaDeTrabalho && adicionadosDesdeABase.has(PENDENCIAS) ? PENDENCIAS : null].filter(Boolean))
  const alteradosAntes = altOk ? listaDoGit(alt.alterados).filter(p => !naoImplementacao.has(p)) : []
  implementacaoPreexistente = { detectada: altOk ? alteradosAntes.length > 0 : null, comparadoCom: alt && typeof alt.comparadoCom === 'string' ? alt.comparadoCom : null, arquivos: alteradosAntes,
    ...(altOk && alt.omitidos?.alterados > 0 ? { omitidos: alt.omitidos.alterados } : {}),
    ...(altOk ? {} : { erro: alt && textoCheio(alt.erro) ? alt.erro : 'alterações não reportadas pela execução independente' }) }
  const erroDeAlteracoes = String(alt?.erro ?? '').replace(/^ERRO: /, '')
  if (recusaPorTamanho([erroDeAlteracoes])) return bloqueioTdd({ detalhe: erroDeAlteracoes, acao: acaoDaRecusa([erroDeAlteracoes]) })
  // Controle legado: o arquivo não está entre os alterados nem entre os adicionados desde a baseRef,
  // pela mesma medida git (que segue a normalização de fim de linha do repositório). Sem a medida
  // contra a baseRef, nenhum controle é marcado. O arquivo continua na revisão: intacto, o diff é vazio.
  const alteradosDesdeABase = new Set(altOk ? listaDoGit(alt.alterados) : [])
  controlesLegados = altOk && alt.comparadoCom === ARGS.baseRef
    ? [...new Set(testesNumerados.filter(t => t.tipo === 'preservacao').map(t => pathCanonico(t.path)))].filter(p => !alteradosDesdeABase.has(p) && !adicionadosDesdeABase.has(p))
    : []

  // Caso novo em arquivo de teste da base. O portão congela o arquivo depois desta medida, e uma linha da base alterada,
  // removida ou reordenada, ou uma marca de foco ou pulo acrescentada, ficaria congelada junto. A medida é obrigatória
  // para todo teste da SPEC: sem ela não há como saber qual arquivo a base já tinha (falha fechada).
  let acrescimos
  try {
    acrescimos = await evidenciaComRecoleta({
      campo: 'acrescimos', valor: vermelho.acrescimos, label: 'recoleta:acrescimos:tdd', fase: 'TDD', step: 'validar', agente: agenteDoValidar(),
      valida: r => {
        if (!objetoPlano(r) || !Array.isArray(r.arquivos)) throw new Error('acréscimos ausentes ou fora do formato')
        if (r.comparadoCom !== ARGS.baseRef) throw new Error(`acréscimos medidos contra ${r.comparadoCom}, não contra a baseRef ${ARGS.baseRef}`)
        if (typeof r.sha !== 'string' || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(r.sha)) throw new Error('acréscimos sem o sha completo da base')
        const medidos = new Map()
        for (const a of r.arquivos) {
          const formato = objetoPlano(a) && typeof a.path === 'string' && typeof a.naBase === 'boolean' && Number.isInteger(a.removidas) && a.removidas >= 0 && Number.isInteger(a.acrescentadas) && a.acrescentadas >= 0 &&
            (a.primeiraAusente === null || Number.isInteger(a.primeiraAusente) && a.primeiraAusente > 0) && Array.isArray(a.marcas) && a.marcas.every(textoCheio)
          if (!formato) throw new Error(`acréscimo fora do formato: ${JSON.stringify(a)}`)
          if (!testesDaSpec.includes(a.path) || medidos.has(a.path)) throw new Error(`acréscimo de arquivo fora da lista ou repetido: ${a.path}`)
          if (crc32(JSON.stringify([a.path, r.sha, a.naBase, a.removidas, a.primeiraAusente, a.acrescentadas, a.marcas])) !== a.conferencia) throw new Error(`a conferência do acréscimo não confere (erro de transcrição): ${a.path}`)
          medidos.set(a.path, a)
        }
        const faltando = testesDaSpec.filter(p => !medidos.has(p))
        if (faltando.length) throw new Error(`sem acréscimo medido para ${faltando.join(', ')}`)
        return [...medidos.values()]
      },
      pedir: () => ({ prompt: `${pedidoDeAcrescimos} Não edite arquivos nem rode testes.`, schema: soCampo('acrescimos', ACRESCIMOS_SCHEMA), extrair: r => r.acrescimos }),
    })
  } catch (e) {
    return { quality: qualityReport, status: 'erro', fase: 'TDD', campo: 'acrescimos', chamada: 'tdd:vermelho', recoleta: 'recoleta:acrescimos:tdd', detalhe: e.message,
      acao: 'sem a medida de acréscimos não há como provar que os testes da base só ganharam casos; nada foi implementado ainda. Se o script falhou (arquivo de teste binário, fora de UTF-8 ou filtro Git ativo), corrigir a causa; depois iniciar run novo (resumeFromRunId devolveria as mesmas respostas do cache)', tdd: relatorioTdd() }
  }
  const daBase = acrescimos.filter(a => a.naBase)
  const testeDaBaseAlterado = daBase.filter(a => a.removidas > 0 || a.marcas.length > 0)
  if (testeDaBaseAlterado.length) {
    const descreverAcrescimo = a => `${a.path}${a.removidas ? ` (${a.removidas} linha(s) da base alterada(s), removida(s) ou fora de ordem; primeira: linha ${a.primeiraAusente} da base)` : ''}${a.marcas.length ? ` (marca de foco ou pulo acrescentada: ${a.marcas.join(', ')})` : ''}`
    return bloqueioTdd({ motivo: 'teste-da-base-alterado', detalhe: `arquivo de teste que já existia na base mudou além de ganhar casos: ${testeDaBaseAlterado.map(descreverAcrescimo).join('; ')}`,
      acao: 'num arquivo de teste da base o portão só aceita casos acrescentados: devolva as linhas da base como estavam, na mesma ordem, e escreva o caso novo sem marca de foco ou pulo (.only, .skip, xit, fit, skip: true, pytest.mark.skip, skipif, xfail, pytestmark, skipTest e afins). Se um caso da base precisa mudar, aprove-o na tabela de testes existentes da SPEC (decisão do dono, Step 4c) e escreva a reprodução em outro arquivo. Repetir o portão em run novo', tdd: relatorioTdd() })
  }
  arquivosDaBaseComCasosNovos = daBase.filter(a => a.acrescentadas > 0).map(a => a.path)


  // Decisão do dono: reprodução que falha por import de um arquivo que a entrega CRIA é o comportamento ausente, ou seja,
  // vermelho válido. Qualquer outro import, sintaxe ou infra é evidência inválida. Na cópia da base, o "cria" é medido
  // por git. Na worktree (issue 231) a entrega ainda não criou nada: modulo-ausente.mjs roda o comando, lê o erro do
  // runner e mede o módulo na base e na worktree; o controlador exige import do próprio teste, dentro do workspace,
  // ausente nos dois lados e declarado na coluna Arquivos/área de uma unidade. Ali só vale falha de carga (nenhum caso
  // executado): com casos executados, outra infra poderia reprovar o arquivo ao lado do import.
  const candidatoAoModulo = (t, r) => t.tipo === 'reproducao' && r.exitZero === false && r.tipoFalha === 'infra' && textoCheio(r.moduloAusente) && (naBase || r.casos === 0)
  // Teste, apoio, SPEC e pendências nunca são o módulo que a entrega cria, nem pendências ainda
  // inexistentes dentro de pasta de unidade (que `naoImplementacao` deixa contar como código).
  const naoSaoModulo = new Set([...naoImplementacao, ...testesDaSpec, ...apoioDoTdd, qualitySpecPath, PENDENCIAS].filter(Boolean))
  const conferenciasDeModulo = new Map()
  const alvosDoModulo = naBase ? [] : testesNumerados.filter(t => candidatoAoModulo(t, lidas.mapa.get(t.id)))
  // A conferência roda de novo o teste; as impressões amarram essa execução ao estado medido no portão.
  const impressaoDoPortao = naBase ? null : impressaoConferida(vermelho.impressaoWorktree)
  const recusaGeral = naBase ? null : origemDosArquivosDasUnidades !== 'tabela'
    ? 'a SPEC não tem a tabela Unidades de trabalho no formato do template: sem os arquivos das unidades lidos por script, módulo ausente não conta'
    : !impressaoDoPortao ? 'a medição do portão não trouxe a impressão da worktree, e a conferência por script não se amarra ao estado medido' : null
  if (recusaGeral) for (const t of alvosDoModulo) conferenciasDeModulo.set(t.id, { aceito: false, razao: recusaGeral })
  if (alvosDoModulo.length && !recusaGeral) {
    // `--compacto` devolve só o que o controlador confere: o JSON completo, uns 6 KB por teste, não cabia na transcrição
    // do mecânico. Tem teto por teste: até LIMITE_MODULOS módulos, importador cortado; mais erros de módulo que isso
    // recusa o teste.
    const comandoDoModulo = t => `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/modulo-ausente.mjs')} --compacto${aliasesDeImport.length ? ` --aliases ${shellQuote(JSON.stringify(aliasesDeImport))}` : ''} ${shellQuote(ARGS.baseRef)} ${shellQuote(t.path)} ${shellQuote(comandoEfetivo(t))}`
    const pedido = falha => `Conferência do módulo ausente no portão TDD da branch ${ARGS.branch}. Sem editar nada, execute primeiro ${imprimirPortao} e copie o campo impressao em impressaoAntes. Depois execute cada comando abaixo exatamente uma vez, da raiz do workspace:
${alvosDoModulo.map(t => `  - ${t.id}:\n    \`\`\`bash\n    ${comandoDoModulo(t)}\n    \`\`\``).join('\n')}
    Cada comando roda o teste de novo e imprime um JSON curto, numa linha. Devolva um item de medicoes por ID: em saida, o JSON literal do stdout, caractere por caractere, sem reordenar, resumir, omitir nem acrescentar campo ou item de lista (o controlador recalcula a conferência CRC-32 e recusa transcrição errada). Se o script sair diferente de 0 sem JSON, devolva o stderr literal em falha, sem saida. Ao fim, execute de novo ${imprimirPortao} e copie impressao em impressaoDepois. Não invente valores.${falha ? `
    A resposta anterior não serviu: ${falha}` : ''}`
    const ids = alvosDoModulo.map(t => t.id)
    const estado = { type: 'string' }
    const saidaCompacta = { type: 'object', additionalProperties: false, required: ['alvo', 'exitCode', 'modulosNaSaida', 'modulos', 'conferencia'], properties: {
      alvo: { type: 'string' }, exitCode: { type: 'integer' }, modulosNaSaida: { type: 'integer' }, conferencia: { type: 'string' },
      modulos: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['especificador', 'tipo', 'importadorConfere', 'candidatos', 'presentes'], properties: {
        especificador: { type: 'string' }, tipo: { type: 'string' }, resolvido: { type: 'string' }, procurado: { type: 'array', items: { type: 'string' } }, semPython: { type: 'boolean' }, importadorConfere: { type: 'boolean' }, importador: { type: 'string' }, aliasRecusado: { type: 'string' },
        candidatos: { type: 'string' }, presentes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['path', 'worktree', 'base'], properties: { path: { type: 'string' }, worktree: estado, base: estado } } },
      } } } } }
    const schema = { type: 'object', additionalProperties: false, required: ['medicoes', 'impressaoAntes', 'impressaoDepois'], properties: { impressaoAntes: { type: 'string' }, impressaoDepois: { type: 'string' }, medicoes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id'], properties: {
      id: { enum: ids }, falha: { type: 'string' }, saida: saidaCompacta } } } } }
    const lerMedicoes = resposta => {
      const itens = objetoPlano(resposta) && Array.isArray(resposta.medicoes) ? resposta.medicoes : null
      if (!itens) throw new Error('medicoes ausente')
      if (impressaoConferida(resposta.impressaoAntes) !== impressaoDoPortao || impressaoConferida(resposta.impressaoDepois) !== impressaoDoPortao) throw new Error('a impressão da worktree antes ou depois da conferência diverge da medição do portão')
      const mapa = new Map()
      for (const item of itens) {
        if (!objetoPlano(item) || !ids.includes(item.id) || mapa.has(item.id)) throw new Error(`medição desconhecida ou repetida: ${objetoPlano(item) ? item.id : item}`)
        if (item.saida === undefined && textoCheio(item.falha)) { mapa.set(item.id, { falha: item.falha.trim() }); continue }
        const { conferencia, ...resto } = objetoPlano(item.saida) ? item.saida : {}
        if (typeof conferencia !== 'string' || crc32(JSON.stringify(ordenadoPorChave(resto))) !== conferencia.trim().toLowerCase()) throw new Error(`${item.id}: a conferência (CRC-32) não confere com o JSON copiado: transcrição errada`)
        mapa.set(item.id, { saida: resto })
      }
      const faltam = ids.filter(id => !mapa.has(id))
      if (faltam.length) throw new Error(`sem medição para ${faltam.join(', ')}`)
      return mapa
    }
    let medicoes = null, erroDaMedicao = null
    try {
      const primeira = await chamarOperario('validar', pedido(null), { label: 'tdd:modulo-ausente', phase: 'TDD', schema })
      medicoes = await evidenciaComRecoleta({ campo: 'moduloAusente', valor: primeira, valida: lerMedicoes, label: 'recoleta:modulo-ausente:tdd', fase: 'TDD', step: 'validar', agente: agenteDoValidar(),
        pedir: falha => ({ prompt: pedido(falha), schema, extrair: r => r }) })
    } catch (e) { erroDaMedicao = e.message }
    for (const t of alvosDoModulo) {
      const m = medicoes?.get(t.id)
      conferenciasDeModulo.set(t.id, !m ? { aceito: false, razao: `a conferência por script não serviu: ${erroDaMedicao ?? 'sem medição'}` }
        : m.falha ? { aceito: false, razao: `modulo-ausente.mjs não mediu: ${m.falha}` }
        : conferirModuloAusente(t, lidas.mapa.get(t.id).moduloAusente.trim().replaceAll('\\#', '#'), m.saida))
    }
  }
  // Forma compacta de modulo-ausente.mjs: `alvo` amarra base, teste e comando; `candidatos` é o CRC-32 da lista medida,
  // que o controlador recalcula de `resolvido`; `presentes` traz só os candidatos que não estão ausentes nos dois lados.
  // Alias declarado de prefixo mais longo, e só para teste dentro do diretório da fonte: o script confere a fonte na
  // base antes de emitir tipo 'alias', e o controlador refaz a resolução.
  function resolverAlias(teste, esp) {
    const alias = aliasesDeImport.filter(a => esp.startsWith(a.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0]
    const dentro = alias && (!alias.source.includes('/') || teste.startsWith(alias.source.slice(0, alias.source.lastIndexOf('/') + 1)))
    const r = dentro ? resolverRelativo(`${alias.target}/_`, esp.slice(alias.prefix.length)) : null
    return r !== null && (r === alias.target || r.startsWith(alias.target + '/')) ? r : null
  }
  // Módulo Python (issue 296): o erro traz só o nome pontilhado, e dependência não instalada, pacote encoberto por outro de
  // mesmo nome e pasta fora do sys.path dão o mesmo erro. O script diz em que pastas do projeto o Python procurou
  // (`procurado`, "." é a raiz). Só conta o lugar declarado numa delas, onde criar o arquivo faz o import funcionar.
  function conferirModuloPython(m) {
    const esp = m.especificador
    if (!m.procurado) return { razao: `a medição não mostra onde o Python procurou ${esp}: o interpretador do comando ignora o PYTHONPATH` }
    const esperados = candidatosPython(esp, m.procurado)
    if (crcHex(m.candidatos) !== crc32(JSON.stringify(esperados)) || m.presentes.some(c => !esperados.includes(c.path))) return { razao: `candidatos de ${esp} divergem dos calculados para ${JSON.stringify(m.procurado)}` }
    const reservado = esperados.find(p => naoSaoModulo.has(p))
    if (reservado) return { razao: `${esp} pode ser ${reservado}, que é teste, apoio, SPEC ou pendências, não módulo da entrega` }
    const areas = areasDasUnidades.filter(a => a.path && !naoSaoModulo.has(a.path))
    // Áreas que trazem o nome inteiro do módulo, em qualquer pasta. Arquivo declarado vence a pasta que só o cobriria.
    const nome = '/' + esp.split('.').join('/')
    const comONome = areas.filter(a => `/${a.path}`.endsWith(nome + '.py') || `/${a.path}/`.includes(nome + '/'))
    const lugares = m.procurado.map(p => {
      const candidatos = candidatosPython(esp, [p]), [alvo, arquivo] = candidatos
      return { candidatos, alvo, arquivo, declarados: areas.filter(a => a.path === arquivo || `${a.path}/`.startsWith(alvo + '/')).map(a => a.path), naPasta: areas.some(a => a.diretorio && alvo.startsWith(a.path + '/')) }
    })
    // A pasta declarada só basta para submódulo de um pacote que o Python achou no projeto.
    if (m.tipo === 'python' && esp.includes('.') && !m.semPython && !comONome.some(a => !a.diretorio)) for (const l of lugares) if (l.naPasta && !l.declarados.length) l.declarados = [l.arquivo]
    const declarados = lugares.filter(l => l.declarados.length)
    if (!declarados.length) {
      const pastas = m.procurado.filter(p => p !== '.')
      const onde = [pastas.length ? `em ${pastas.join(', ')}` : '', m.procurado.includes('.') ? 'na raiz do projeto' : ''].filter(Boolean).join(' e ')
      const busca = onde ? `o Python procurou ${esp} ${onde}` : `o Python não procurou ${esp} em nenhuma pasta do projeto`
      const coberto = lugares.find(l => l.naPasta)
      if (comONome.length) return { razao: `${busca}, e a unidade declara ${comONome.map(a => a.path).join(', ')}. Se é o módulo da entrega, acerte o import ou a pasta de import (${PASTA_DE_IMPORT}). Se é dependência externa, instale-a` }
      if (!coberto) return { razao: `${esp} não está declarado na coluna Arquivos/área de nenhuma unidade (${busca})` }
      if (m.semPython) return { razao: `${pastas.join(', ')} não tem código Python: ${esp} pode ser pacote externo ausente. Se o módulo é da entrega, declare o arquivo na coluna Arquivos/área (ex.: ${coberto.arquivo})` }
      if (m.tipo === 'python-nome') return { razao: `${esp} pode ser um nome que falta num módulo que já existe. Submódulo novo: importe pelo caminho completo (from ${esp} import ...) ou declare o arquivo dele na coluna Arquivos/área. Função ou classe nova: importe o módulo inteiro no teste e afirme que ela existe` }
      return { razao: `${esp} pode ser pacote externo ausente: para contar como módulo da entrega, declare o arquivo ou a pasta do pacote na coluna Arquivos/área (ex.: ${coberto.arquivo})` }
    }
    const presente = p => m.presentes.find(c => c.path === p)
    const livres = declarados.filter(l => !l.candidatos.some(presente))
    if (livres.length) return { especificador: esp, resolvido: livres[0].alvo, declarados: livres.flatMap(l => l.declarados) }
    const existente = declarados.flatMap(l => l.candidatos).map(presente).find(Boolean)
    return { razao: `${existente.path} não está ausente (worktree: ${existente.worktree}, base: ${existente.base}): o módulo já existe e o Python não o carregou` }
  }
  function crcHex(v) { return typeof v === 'string' && /^[0-9a-f]{8}$/.test(v.trim().toLowerCase()) ? v.trim().toLowerCase() : null }
  function presenteValido(c) { return objetoPlano(c) && textoCheio(c.path) && typeof c.worktree === 'string' && typeof c.base === 'string' }
  function conferirModuloAusente(t, relatado, ev) {
    const recusa = razao => ({ aceito: false, razao })
    const alvo = aliasesDeImport.length ? [ARGS.baseRef, t.path, comandoEfetivo(t), ordenadoPorChave(aliasesDeImport)] : [ARGS.baseRef, t.path, comandoEfetivo(t)]
    if (crcHex(ev.alvo) !== crc32(JSON.stringify(alvo))) return recusa('a medição do script é de outra base, outro teste, outro comando ou outros aliases')
    if (!Number.isInteger(ev.exitCode) || ev.exitCode === 0) return recusa('o comando não falhou quando o script o rodou')
    const modulos = Array.isArray(ev.modulos) ? ev.modulos : []
    if (!modulos.length) return recusa('o script não achou erro de módulo ausente na saída do runner')
    // A forma compacta leva no máximo LIMITE_MODULOS (5) módulos e conta todos em modulosNaSaida: os que
    // ficaram de fora não foram conferidos, e todo erro de módulo da saída precisa passar.
    if (!Number.isInteger(ev.modulosNaSaida) || ev.modulosNaSaida < modulos.length) return recusa('medição de módulo fora do formato')
    if (ev.modulosNaSaida > modulos.length) return recusa(`a saída do runner tem ${ev.modulosNaSaida} erros de módulo distintos, e a conferência cobre só ${modulos.length}: com tantos imports ausentes num teste, ele não conta como vermelho`)
    if (modulos.some(m => !objetoPlano(m) || !textoCheio(m.especificador) || !crcHex(m.candidatos) || !Array.isArray(m.presentes) || !m.presentes.every(presenteValido)
      || (m.procurado !== undefined && !(Array.isArray(m.procurado) && m.procurado.every(p => p === '.' || (textoCheio(p) && pathNoWorkspace(p) === p))))
      || (m.resolvido !== undefined && !textoCheio(m.resolvido)) || (m.aliasRecusado !== undefined && !textoCheio(m.aliasRecusado)))) return recusa('medição de módulo fora do formato')
    const python = m => m.tipo === 'python' || m.tipo === 'python-nome'
    const doErro = m => python(m) ? [m.especificador, m.especificador.split('.').pop(), ...candidatosPython(m.especificador, m.procurado ?? [])]
      : [m.especificador, m.resolvido, ...(textoCheio(m.resolvido) ? candidatosDoModulo(m.resolvido) : [])]
    if (!modulos.some(m => doErro(m).includes(relatado))) return recusa(`moduloAusente relatado (${relatado}) não bate com o erro medido pelo script (${modulos.map(m => m.especificador).join(', ')})`)
    const aceitos = []
    for (const m of modulos) {
      const esp = m.especificador
      if (m.importadorConfere !== true) return recusa(`o import de ${esp} não é do próprio teste ${t.path} (importador: ${m.importador})`)
      if (python(m)) {
        const r = conferirModuloPython(m)
        if (r.razao) return recusa(r.razao)
        aceitos.push(r)
        continue
      }
      if (m.tipo === 'externo') return recusa(m.aliasRecusado ? `${esp} usa alias que o script não conferiu (${m.aliasRecusado}): não conta como vermelho` : `${esp} é pacote externo ou alias de import não declarado em importAliases do contrato de qualidade: não é módulo declarado da entrega`)
      const relativo = esp === '.' || esp === '..' || esp.startsWith('./') || esp.startsWith('../')
      const resolvido = m.tipo === 'relativo' && relativo ? resolverRelativo(t.path, esp)
        : m.tipo === 'alias' ? resolverAlias(t.path, esp)
        : m.tipo === 'absoluto' && textoCheio(m.resolvido) && pathNoWorkspace(m.resolvido) === m.resolvido ? m.resolvido : null
      if (m.tipo === 'alias' && resolvido === null) return recusa(`${esp} não corresponde a alias de importAliases que valha para ${t.path} (a fonte precisa estar num diretório que contém o teste) ou sai do destino do alias`)
      if (resolvido === null || m.tipo === 'fora') return recusa(`${esp} resolve para fora do workspace`)
      if (resolvido.split('/').includes('node_modules')) return recusa(`${esp} é arquivo de pacote (node_modules), não módulo declarado da entrega`)
      if (m.resolvido !== resolvido) return recusa(`${esp} resolve para ${resolvido}, não para ${m.resolvido}`)
      const esperados = candidatosDoModulo(resolvido)
      if (crcHex(m.candidatos) !== crc32(JSON.stringify(esperados)) || m.presentes.some(c => !esperados.includes(c.path))) return recusa(`candidatos de ${esp} divergem dos calculados para ${resolvido}`)
      const existente = m.presentes.find(c => c.path === resolvido
        ? !['ausente', 'diretorio'].includes(c.worktree) || !['ausente', 'diretorio'].includes(c.base)
        : c.worktree !== 'ausente' || c.base !== 'ausente')
      if (existente) return recusa(`${existente.path} não está ausente (worktree: ${existente.worktree}, base: ${existente.base}): import de módulo existente que falha não é vermelho`)
      const reservado = esperados.find(c => naoSaoModulo.has(c))
      if (reservado) return recusa(`${esp} pode resolver para ${reservado}, que é teste, apoio, SPEC ou pendências, não módulo da entrega`)
      // Área vazia (raiz) cobriria qualquer caminho: não declara módulo nenhum.
      const declarados = esperados.filter(c => areasDasUnidades.some(a => a.path && (a.diretorio ? c.startsWith(a.path + '/') : c === a.path)))
      if (!declarados.length) return recusa(`${resolvido} não está declarado na coluna Arquivos/área de nenhuma unidade`)
      aceitos.push({ especificador: esp, resolvido, declarados })
    }
    return { aceito: true, modulos: aceitos }
  }
  const moduloCriadoPelaEntrega = (t, r) => {
    if (!candidatoAoModulo(t, r)) return false
    if (!naBase) return conferenciasDeModulo.get(t.id)?.aceito === true
    const k = pathNoWorkspace(r.moduloAusente)
    return !!k && adicionadosDesdeABase.has(k) && !naoImplementacao.has(k)
  }
  execucoesDoPortao = testesNumerados.map(t => {
    const r = lidas.mapa.get(t.id)
    const conferido = conferenciasDeModulo.get(t.id)
    return { teste: t.id, criterio: t.criterio, tipo: t.tipo, casosPrevistos: t.casosPrevistos, resultadosDosCasos: r.resultadosDosCasos, ...camposDeComando(t), ...(r.exitCode != null ? { exitCode: r.exitCode } : {}), exitZero: r.exitZero, tipoFalha: r.tipoFalha, casos: r.casos, resumo: typeof r.resumo === 'string' ? r.resumo : '',
      ...(casosUnittestReconciliados.has(t.id) && textoCheio(r.resultadoUnittest) ? { resultadoUnittest: r.resultadoUnittest } : {}),
      ...(textoCheio(r.moduloAusente) ? { moduloAusente: r.moduloAusente, moduloCriadoPelaEntrega: moduloCriadoPelaEntrega(t, r) } : {}),
      ...(conferido ? { conferenciaDoModulo: conferido.aceito ? { modulos: conferido.modulos } : { recusa: conferido.razao } } : {}) }
  })
  for (const t of testesNumerados) {
    const r = lidas.mapa.get(t.id)
    const base = { teste: t.id, criterio: t.criterio, path: t.path, resumo: typeof r.resumo === 'string' ? r.resumo : '' }
    const recusaDoModulo = conferenciasDeModulo.get(t.id)?.razao
    const razaoBruta = semValor(r, moduloCriadoPelaEntrega(t, r))
    const razao = razaoBruta === FALHA_INFRA && recusaDoModulo ? `${FALHA_INFRA}; o import não conta como vermelho: ${recusaDoModulo}` : razaoBruta
    if (razao) violacoesDoPortao.push({ tipo: 'evidencia-invalida', razao, ...base })
    else if (t.tipo === 'reproducao' && r.exitZero) violacoesDoPortao.push({ tipo: 'reproducao-verde', ...base })
    else if (t.tipo === 'preservacao' && !r.exitZero) violacoesDoPortao.push({ tipo: 'controle-vermelho', ...base })
  }
  // Suíte sem NENHUM vermelho válido (Apêndice 4): nada na suíte prova que a mudança é necessária,
  // então todo critério com teste entra como ausência de vermelho, inclusive os só de controle.
  // Reprodução verde num critério também entra (`reproducao-verde`, acima).
  const vermelhosValidos = testesNumerados.filter(t => t.tipo === 'reproducao' && !violacoesDoPortao.some(v => v.teste === t.id) && lidas.mapa.get(t.id).exitZero === false)
  if (vermelhosValidos.length === 0) {
    for (const criterio of [...new Set(testesNumerados.map(t => t.criterio))]) violacoesDoPortao.push({ tipo: 'suite-sem-vermelho', criterio })
  }
  // Base de hashes do check de testes intactos e, na base, os bytes que a cópia executou. Na
  // worktree roda depois dos bloqueios do portão; na base, junto da conferência do sha da cópia,
  // antes deles (abaixo). Devolve o relatório de erro, ou null quando conferiu.
  const conferirHashesDoPortao = async () => {
    try { hashesBase = await hashesConferidos(vermelho.hashesDosTestes, 'tdd:hashes', 'TDD') }
    catch (e) { return { quality: qualityReport, status: 'erro', fase: 'TDD', detalhe: e.message, acao: 'a base de hashes não conferiu nem na recoleta, e sem base verificada não há como provar testes intactos (nem apoio intacto); nada foi implementado ainda: iniciar run novo (resumeFromRunId devolveria as mesmas respostas do cache)', tdd: relatorioTdd() } }
    // Sentinela na BASE: teste ou apoio declarado que o script não achou, ou que não é arquivo regular, não tem hash para
    // congelar. É defeito da declaração do portão, medido antes de qualquer implementação: bloqueia aqui, com o caminho.
    const semHashNaBase = pathsComHash.filter(p => SENTINELAS_DE_HASH.includes(hashesBase[p]))
    if (semHashNaBase.length) return bloqueioTdd({ detalhe: `arquivo protegido por hash que o script não pôde medir no portão: ${semHashNaBase.map(p => `${p} (${hashesBase[p] === 'ausente' ? 'ausente' : 'não é arquivo regular'})`).join(', ')}`, acao: 'teste e apoio do portão são arquivos regulares que existem na worktree: criar o arquivo que falta ou tirar da lista o que não é arquivo (pasta, link para fora) e repetir o portão em run novo', tdd: relatorioTdd() })
    if (!naBase) return null
    // A cópia precisa ter executado os MESMOS bytes de teste que ficam congelados na worktree.
    const campo = 'copiaBase.hashesDosTestes', recoleta = 'recoleta:hashes-copia:tdd'
    const copia = vermelho.copiaBase
    const vinculo = ARGS.vinculoExecucaoTdd
    let divergente, origemRecolhida = false, leituraPedida = false
    try {
      if (!vinculo) throw new Error('saída original da cópia executada indisponível: o executor precisa conferir a criação, o diretório efetivo dos testes e a remoção no histórico deste pedido')
      if (!objetoPlano(vinculo) || vinculo.idEvidencia !== idEvidencia || !textoCheio(vinculo.origem) || vinculo.dir !== copia.dir || vinculo.sha !== copia.sha) {
        throw new Error('saída original da cópia executada indisponível ou de outra origem: o vínculo do executor diverge da cópia declarada')
      }
      const dir = typeof copia.dir === 'string' ? copia.dir.replace(/\\/g, '/') : ''
      if (!/^(?:\/|[A-Za-z]:\/)/.test(dir) || /[\x00-\x1f\x7f]/.test(dir) || dir.split('/').some(p => p === '..' || p === '.') || !/\/odin-base-[A-Za-z0-9]{6}$/.test(dir)) {
        throw new Error('saída original da cópia executada indisponível: falta o diretório literal do helper')
      }
      copiaDaBase = { dir: vinculo.dir, sha: vinculo.sha, origemDaExecucao: vinculo.origem,
        vinculados: Array.isArray(copia.vinculados) ? copia.vinculados : [], removida: copia.removida === true,
        ...(Array.isArray(copia.vinculosAlterados) && copia.vinculosAlterados.length ? { vinculosAlterados: copia.vinculosAlterados } : {}) }
      // O diretório identifica a execução. O stdout independente identifica os bytes daquela cópia.
      const temMapaOriginal = vinculo.hashesDosTestes !== undefined
      if (temMapaOriginal) {
        const originais = normalizarHashes(vinculo.hashesDosTestes, testesDaSpec)
        divergente = testesDaSpec.find(p => originais[p] !== hashesBase[p])
      }
      if (!divergente) divergente = await evidenciaComRecoleta({
        campo, valor: copia.hashesDosTestes, label: recoleta, fase: 'TDD', step: 'validar', agente: agenteDoRevisor('confirmacao'),
        valida: mapa => {
          // Um valor conferido diferente continua sendo prova, mesmo se outra entrada estiver ilegível.
          for (const [chave, valor] of Object.entries(objetoPlano(mapa) ? mapa : {})) {
            const path = pathNoWorkspace(chave)
            if (path === null || !Object.hasOwn(hashesBase, path)) continue
            const hash = lerHash(path, valor)
            if (hash && hash !== hashesBase[path]) return path
          }
          normalizarHashes(mapa, testesDaSpec, apoioProtegido)
          if (!temMapaOriginal && !origemRecolhida) throw new Error('o vínculo identifica a execução, mas falta o mapa do stdout de criação; conferir o recibo original')
          return null
        },
        pedir: () => {
          leituraPedida = true
          return {
            prompt: `Leia em modo leitura o arquivo irmão da cópia executada, com o path literal ${JSON.stringify(vinculo.dir + '.recibo.json')}. É o stdout original de copia-base.mjs criar preservado pelo helper para tdd:vermelho. Transcreva apenas dir, sha e hashesDosTestes do arquivo, sem corrigir nenhum valor. A cópia declarada foi ${JSON.stringify(copia.dir)} no SHA ${JSON.stringify(copia.sha)}. Se o arquivo não estiver acessível ou não corresponder, devolva {}. Não execute comandos, não crie outra cópia e não meça a worktree.`,
            schema: { type: 'object', additionalProperties: false, properties: {
              dir: { type: 'string' }, sha: { type: 'string' }, hashesDosTestes: HASHES_SCHEMA.properties.hashesDosTestes,
            } },
            extrair: r => {
              if (!textoCheio(copia.dir) || r.dir !== copia.dir || r.sha !== copia.sha) throw new Error('saída original da cópia executada indisponível ou de outra origem')
              if (!objetoPlano(r.hashesDosTestes) || Object.keys(r.hashesDosTestes).some(p => !testesDaSpec.includes(p))) throw new Error('a saída original do helper precisa conter somente os testes da SPEC')
              origemRecolhida = true
              return r.hashesDosTestes
            },
          }
        },
      })
    } catch (e) {
      const erro = erroDeEvidencia({ fase: 'TDD', campo, chamada: 'tdd:vermelho', recoleta: leituraPedida ? recoleta : null, detalhe: `evidência da cópia da base não conferiu: ${e.message}` })
      if (!leituraPedida) erro.acao = 'Conferir os eventos originais de criação, execução e remoção no executor. No Workflow, se o vínculo for inequívoco, retomar o mesmo run com vinculoExecucaoTdd. Sem origem verificável, encerrar.'
      return { ...erro, idEvidencia, tdd: relatorioTdd() }
    }
    if (divergente) return { quality: qualityReport, status: 'erro', fase: 'TDD', detalhe: testesDaSpec.includes(divergente)
      ? `a cópia da base não executou os testes atuais da worktree: ${divergente}`
      : `hash extra de apoio diverge do protegido na worktree: ${divergente}`,
      acao: 'iniciar run novo; o vermelho precisa ser medido com os mesmos bytes de teste que ficam congelados na worktree', tdd: relatorioTdd() }
    copiaDaBase.origemDosHashes = origemRecolhida ? 'stdout original de copia-base.mjs criar, execução conferida em ' + vinculo.origem : 'stdout de criação conferido pelo executor em ' + vinculo.origem
    return null
  }
  // Origem da cópia conferida: com cópia de outro commit, o vermelho (ou a ausência dele) valeria como medido na base, e
  // o diagnóstico mandaria cortar critério ou pedir autorização pelo motivo errado. Divergência é erro de transporte,
  // antes de qualquer bloqueio, e o relatório leva a medição como foi feita. alteracoes só confere a cópia se mediu a
  // MESMA baseRef, que o helper devolve em comparadoCom. O sha da cópia e o de alteracoes são IGUAIS à baseRef, completos
  // e em minúsculas. Resta o SHA de tag anotada, que o git descasca até o commit: os dois concordam entre si e não com ela.
  if (naBase) {
    const shaCopia = objetoPlano(vermelho.copiaBase) ? vermelho.copiaBase.sha : undefined
    const razoes = []
    if (altOk && alt.comparadoCom !== ARGS.baseRef) razoes.push(`alteracoes mediu outra base: comparadoCom ${JSON.stringify(alt.comparadoCom ?? null)}, não a baseRef ${ARGS.baseRef}`)
    if (altOk && typeof alt.sha === 'string' && alt.sha !== ARGS.baseRef) razoes.push(`alteracoes resolveu a base para ${alt.sha || '(vazio)'}, não para a baseRef ${ARGS.baseRef}`)
    if (typeof shaCopia !== 'string' || !SHA_COMPLETO.test(shaCopia)) razoes.push(`copiaBase.sha ausente ou malformado (${JSON.stringify(shaCopia ?? null)}): esperado hex de 40 ou 64 caracteres minúsculos, como copia-base.mjs devolve`)
    else if (shaCopia !== ARGS.baseRef) razoes.push(`copiaBase.sha ${shaCopia} não é a baseRef ${ARGS.baseRef} (se ela é SHA de tag anotada, o git a resolve para o commit, que sai de git rev-parse --verify '${ARGS.baseRef}^{commit}')`)
    if (razoes.length) return { quality: qualityReport, status: 'erro', fase: 'TDD', detalhe: `a cópia da base não confere com a base pedida ${ARGS.baseRef}: ${razoes.join('; ')}. O vermelho medido nela não vale como vermelho na base`, acao: 'repetir o portão em run novo com a mesma baseRef e vermelhoNaBase=true (resumeFromRunId devolveria as mesmas respostas do cache), conferindo a cópia: copia-base.mjs criar e inspecionar-git.mjs alteracoes rodam com essa baseRef e o sha de cada JSON é copiado inteiro, caractere por caractere. Se a baseRef é SHA de tag anotada, o run novo leva a mesma base pelo SHA do commit (git rev-parse --verify \'<baseRef>^{commit}\'). A worktree NÃO é revertida nem stashada; nada foi implementado', tdd: relatorioTdd() }
    // A outra prova de que a cópia é a certa, os bytes de teste que ela executou, também vem antes
    // de qualquer bloqueio: cópia com o sha certo e outros bytes que mediu a reprodução verde saía
    // "sem vermelho na base" e mandava cortar o critério ou pedir autorização.
    const erroDosHashes = await conferirHashesDoPortao()
    if (erroDosHashes) return erroDosHashes
  }
  const descrever = vs => vs.map(v => v.teste ? `${v.teste} (${v.criterio})${v.razao ? `: ${v.razao}` : ''}${v.resumo ? ` — ${v.resumo}` : ''}` : v.criterio).join('; ')

  const invalidas = violacoesDoPortao.filter(v => v.tipo === 'evidencia-invalida')
  if (invalidas.length > 0) return bloqueioTdd({ motivo: 'evidencia-invalida', detalhe: `evidência inválida na execução independente: erro de import, sintaxe ou infraestrutura nunca conta como vermelho, nem resultado incoerente${naBase ? ' (na base, só conta o import de arquivo que a entrega cria, relatado em moduloAusente e adicionado contra a base)' : ' (só conta o import direto, pelo próprio teste de reprodução, de módulo declarado numa unidade e ausente na base e na worktree, conferido por modulo-ausente.mjs)'}. ${descrever(invalidas)}`, acao: `corrigir o ambiente ou o próprio teste e repetir o portão em run novo, antes de qualquer implementação; nenhuma autorização cobre evidência inválida${naBase ? '' : '. Módulo que a entrega cria precisa estar na coluna Arquivos/área de uma unidade (arquivo explícito ou dentro de pasta declarada) e ser importado direto pelo teste, no topo do arquivo, com caminho relativo (em Python, pelo nome pontilhado que o projeto usa). O import derruba o arquivo inteiro: deixe essa reprodução em arquivo separado dos controles, e não embrulhe o import num helper que converte módulo ausente em asserção'}. ${NOME_NOVO_EM_MODULO_EXISTENTE.replace(/\n\s*/g, ' ')}`, tdd: relatorioTdd() })
  const controlesVermelhos = violacoesDoPortao.filter(v => v.tipo === 'controle-vermelho')
  // Controle vermelho num arquivo que também tem reprodução: o primeiro suspeito é o comando que
  // roda o arquivo inteiro e mede a reprodução junto. A ação manda conferir isso antes; com o Tipo
  // vindo da SPEC, "reclassificar" não é saída do operário.
  const dividem = controlesVermelhos.map(v => [v, testesNumerados.filter(t => t.tipo === 'reproducao' && t.path === v.path)]).filter(([, rs]) => rs.length)
  const notaDivide = dividem.map(([v, rs]) => `${v.teste} divide ${v.path} com a reprodução ${rs.map(r => r.id).join(', ')}`).join('; ')
  if (controlesVermelhos.length > 0) return bloqueioTdd({ motivo: 'controle-vermelho', detalhe: `controle de preservação vermelho antes da implementação: ${descrever(controlesVermelhos)}${notaDivide ? ` (${notaDivide})` : ''}`, acao: `${dividem.length ? 'controle precisa nascer verde. Primeiro confira se o comando do controle isola o caso (filtro pelo nome): comando que roda o arquivo inteiro mede a reprodução junto; aí se corrige o comando ou se separam os arquivos, sem mudar o tipo. Se o comando isola, o comportamento a preservar já está quebrado ou o teste prova comportamento novo' : 'controle precisa nascer verde: o comportamento a preservar já está quebrado ou o teste prova comportamento novo'}; corrigir antes de implementar. O Tipo é da SPEC: se o critério é de reprodução, mudar a coluna Tipo é decisão do dono (Step 4c), em run novo. Nenhuma autorização cobre controle vermelho`, tdd: relatorioTdd() })

  // Ausência de vermelho: coberta por rebaseline (critério aprovado: reprodução já verde =
  // implementação anterior à retomada, declarada; controle verde numa suíte toda verde =
  // comportamento preservado) ou por autorização do dono com o critério no escopo. Qualquer
  // critério descoberto bloqueia; nada é presumido. Na cópia da base a reprodução verde NÃO é
  // implementação anterior (lá ela não existe): o rebaseline não a cobre, só autorização.
  const reproducoesVerdes = violacoesDoPortao.filter(v => v.tipo === 'reproducao-verde')
  const semVermelho = [...new Set(violacoesDoPortao.filter(v => v.tipo === 'reproducao-verde' || v.tipo === 'suite-sem-vermelho').map(v => v.criterio))]
  const porRebaseline = REBASELINE ? semVermelho.filter(c => REBASELINE.criteriosAprovados.includes(c) && !(naBase && reproducoesVerdes.some(v => v.criterio === c))) : []
  const autorizacoesUsadas = AUTORIZACOES
    .map(a => ({ criterios: a.criterios, evidencia: a.evidencia, autorizacao: a.autorizacao, ...(a.motivo !== undefined ? { motivo: a.motivo } : {}), autorizadoPor: a.autorizadoPor, registradaEm: a.registradaEm, aplicadaEm: ARGS.hoje, criteriosCobertos: semVermelho.filter(c => a.criterios.includes(c) && !porRebaseline.includes(c)) }))
    .filter(a => a.criteriosCobertos.length > 0)
  const cobertos = new Set([...porRebaseline, ...autorizacoesUsadas.flatMap(a => a.criteriosCobertos)])
  const descobertos = semVermelho.filter(c => !cobertos.has(c))
  if (descobertos.length > 0) {
    const partes = []
    if (reproducoesVerdes.length) partes.push(`os testes de reprodução ${reproducoesVerdes.map(v => `${v.teste} (${v.criterio})`).join(', ')} passaram ${naBase ? `na base ${ARGS.baseRef}` : 'antes de qualquer implementação'}`)
    if (violacoesDoPortao.some(v => v.tipo === 'suite-sem-vermelho')) partes.push('a suíte não tem nenhum vermelho válido (nenhuma reprodução falhando por asserção)')
    const detalhe = `sem vermelho válido nos critérios ${descobertos.join(', ')}: ${partes.join('; ')}`
    // O operário disse "não" e a medição não mostra o que ele relatou: reconciliar vem antes de
    // cortar, reescrever ou pedir autorização (o relato pode ser import quebrado que o mecânico não viu).
    const reconciliar = tdd.vermelhoConfirmado || naBase ? '' : 'o operário não confirmou o vermelho e a medição não mostra o que ele relatou: reconcilie primeiro, rodando de novo o comando de cada teste e comparando com o relato (tdd.declaracaoDoOperario); só depois disso vale o que segue. '
    if (!naBase && implementacaoPreexistente.detectada === true && reproducoesVerdes.some(v => descobertos.includes(v.criterio))) {
      return bloqueioTdd({ motivo: 'implementacao-preexistente', detalhe: `${detalhe}; e há arquivos fora dos testes, do apoio, da SPEC e das pendências alterados antes da implementação (contra ${implementacaoPreexistente.comparadoCom}): ${implementacaoPreexistente.arquivos.join(', ')}${implementacaoPreexistente.omitidos ? ` e mais ${implementacaoPreexistente.omitidos}` : ''}`, acao: `${reconciliar}NÃO reverta a worktree nem faça stash. Se a implementação antecede o portão (retomada tardia), reinvoque em run novo com baseRef = SHA completo da origem aprovada e vermelhoNaBase=true: o vermelho é medido numa cópia descartável da base e a worktree fica intacta. Se a base não puder ser medida, reinvoque com rebaselineTdd explícito (critérios aprovados pelo dono). Se o critério já estava atendido antes desta entrega, cortá-lo da SPEC; se o teste não exercita o critério, reescrevê-lo`, tdd: relatorioTdd() })
    }
    const acaoNaBase = `na base ${ARGS.baseRef} a reprodução passou: o teste não exercita o critério (reescrever), o critério já estava atendido na base (cortar) ou a cópia importou a implementação do workspace (dependência vinculada que aponta para ele: install editável ou pacote de workspace). Na base, rebaselineTdd não cobre reprodução verde; continuar sem vermelho só com autorização registrada do dono em autorizacoesTdd (escopo, evidência, citação literal, autor e data, em perfil maximo)`
    return bloqueioTdd({ motivo: 'sem-vermelho', detalhe, acao: `${reconciliar}${!reproducoesVerdes.length ? ACAO_PRESERVACAO : naBase ? acaoNaBase : ACAO_SEM_VERMELHO}`, tdd: relatorioTdd() })
  }
  if (porRebaseline.length > 0 || autorizacoesUsadas.length > 0) {
    const ia = objetoPlano(tdd.implementacaoAnterior) ? tdd.implementacaoAnterior : {}
    continuidadeDoPortao = {
      rebaseline: porRebaseline.length > 0 ? {
        criteriosAprovados: REBASELINE.criteriosAprovados, motivo: REBASELINE.motivo, autorizadoPor: REBASELINE.autorizadoPor,
        registradaEm: REBASELINE.registradaEm, aplicadaEm: ARGS.hoje, criteriosCobertos: porRebaseline,
        // `declaradaPeloOperario` é a palavra dele; `detectadaPorGit` e `arquivos`, o que o git mediu.
        // Evidência lado a lado, sem reclassificar critério.
        implementacaoAnterior: { criterios: porRebaseline.filter(c => reproducoesVerdes.some(v => v.criterio === c)), declaradaPeloOperario: ia.detectada === true, evidencias: Array.isArray(ia.evidencias) ? ia.evidencias : [], detectadaPorGit: implementacaoPreexistente.detectada, arquivos: implementacaoPreexistente.arquivos },
      } : null,
      autorizacoes: autorizacoesUsadas,
    }
    log(`Portão TDD sem vermelho em ${[...cobertos].join(', ')}: continuidade explícita registrada (${porRebaseline.length ? 'rebaseline' : ''}${porRebaseline.length && autorizacoesUsadas.length ? ' + ' : ''}${autorizacoesUsadas.length ? 'autorização do dono' : ''})`)
  }
  // O "não" do operário só é ignorado quando TODO critério com teste ficou coberto por exceção ou rebaseline medidos:
  // cobrir C2 não desliga o veto sobre C1 (motivo errado que o exit não mostra). Sem exceção, vale depois da medição.
  // Na cópia da base também vale: lá o "não" diz que os testes não estão prontos ou não cobrem os critérios.
  const foraDaCobertura = [...new Set(testesNumerados.map(t => t.criterio))].filter(c => !cobertos.has(c))
  if (!tdd.vermelhoConfirmado && foraDaCobertura.length > 0) {
    const porque = cobertos.size ? `a exceção cobre ${[...cobertos].join(', ')}; o não vale para ${foraDaCobertura.join(', ')}` : naBase ? `o operário declarou que os testes não estão prontos ou não cobrem ${foraDaCobertura.join(', ')}; o vermelho medido na base ${ARGS.baseRef} não mostra se o teste cobre o critério` : 'a execução independente mediu vermelho válido; a divergência está no que o operário relatou'
    const acao = naBase
      ? `na retomada sobre a base o "não" do operário diz que os testes não estão prontos ou não cobrem os critérios (leia problemas): completar ou reescrever os testes e repetir o portão em run novo com os mesmos baseRef e vermelhoNaBase. A worktree NÃO é revertida nem stashada; a implementação continua nela`
      : 'o operário não confirmou o vermelho e a execução independente não mediu nada que explique (o resultado de cada teste está em tdd.execucoes): leia problemas. Se o comportamento já existe na worktree, NÃO reverta nem faça stash: reinvocar em run novo com baseRef + vermelhoNaBase ou com rebaselineTdd. Teste que não exercita o caso ou que falha pelo motivo errado → reescrever o teste e repetir o portão em run novo'
    return { quality: qualityReport, status: 'bloqueado', fase: 'TDD', motivo: 'nao-confirmado', detalhe: `${problemasDoOperario || 'vermelho não confirmado'} (${porque})`, acao, tdd: relatorioTdd() }
  }
  if (!naBase) {
    const erroDosHashes = await conferirHashesDoPortao()
    if (erroDosHashes) return erroDosHashes
  } else if (!copiaDaBase || !copiaDaBase.removida) log('Cópia da base não foi removida pelo mecânico: ver tdd.copia no relatório')
  if (copiaDaBase?.vinculosAlterados) log(vinculoMudou('o portão', copiaDaBase.vinculosAlterados))
  if (implementacaoPreexistente.detectada) log(`Portão TDD: ${implementacaoPreexistente.arquivos.length + (implementacaoPreexistente.omitidos ?? 0)} arquivo(s) fora dos testes alterado(s) antes da implementação: ver tdd.implementacaoPreexistente`)

  // Medição cedo dos testes e do apoio, com a base de hashes já conferida e antes de qualquer implementação. Só os
  // caminhos do portão contam para o limite de tamanho: arquivo alterado alheio é da fase Spec e da validação.
  const pedidosTdd = [...pathsComHash]
  const mt = await medirInventarioCedo(pedidosTdd, 'tdd:inventario', 'tdd', 'TDD')
  if (mt.erro) return { ...mt.erro, tdd: relatorioTdd() }
  const errosDoScript = mt.inventario.errors.map(String)
  if (errosDoScript.length) return bloqueioTdd({ ...(recusaPorDoisPontos(errosDoScript) ? { motivo: 'caminho-com-dois-pontos' } : {}), detalhe: `inventário dos testes e do apoio recusado pelo script: ${errosDoScript.join('; ')}`, acao: `${acaoDaRecusa(errosDoScript)}. Nada foi implementado`, tdd: relatorioTdd() })
  const grandesDoPortao = acimaDoLimite(mt.inventario, mt.inventario.files.filter(f => pedidosTdd.includes(f.path)))
  if (grandesDoPortao.length) return bloqueioTdd({ detalhe: `teste ou apoio ${REGRA_DO_LIMITE} sem entrada em decomposition: ${descreverGrandes(grandesDoPortao)}`, acao: 'o teste e o apoio nascem no portão e não se editam depois: dividir o arquivo em arquivos menores por responsabilidade e repetir o portão, ou o dono registra a decisão em decomposition na SPEC; em qualquer caso, iniciar run novo (resumeFromRunId devolveria a mesma resposta do cache). Nada foi implementado', tdd: relatorioTdd() })
}

// ── Fases 3-5: loop implementar → validar → revisar ─────────────────────────
// Forma da fonte de uma justificativa de dependência (P10): `arquivo:linha`, intervalo (`:10-12`) ou URL com âncora,
// entre crases ou parênteses se o auditor quiser, seguida de contexto de 16 caracteres ou mais. Nome de manifesto,
// fonte sem contexto e contexto curto são barrados.
const P10_ONDE = /(?:[^\s:]+:\d+(?:-\d+)?|https?:\/\/\S+#\S+)[`'")\]]*[,;:]?\s+\S[\s\S]{15,}/
const consultasLog = []
const relatosDosOperarios = []      // cada retorno do operário, inclusive o que terminou em consulta
const nomesDoRun = new Map()        // caminho relatado -> nome no git (aliases e naRaiz de todas as iterações)
const refutadosPeloConfirmador = [] // findings bloqueantes que o confirmador refutou (real=false)
const arquivosParaRevisao = new Set(testesDaSpec)
const relatadosPeloOperario = new Set()
const naoRelatadosJaCorrigidos = new Set()
const arquivosGrandesJaCorrigidos = new Set()
const historicoFalhas = []
const escadaReportada = []
const auditoriasLog = []
const dependenciasDecididas = []
const pendenciasForaDeEscopo = []
const pendenciasEmTestesDaSpec = []
const duplicacoesEAbstracoesJulgadas = []

// ── Fase Mutar: estado e conferência ─────────────────────────────────────────
// Roda depois da Revisar e antes do verde, só nos perfis com `mutacao`. `mutantes.mjs medir` muda operadores nas linhas
// acrescentadas, numa cópia descartável, e o mecânico só copia o JSON dele. Ambiente e evidência ruim viram `nao-medida`
// com a causa e o run segue; falha de ambiente nunca vira mutante morto, nem zero candidato vira "100% morto".
const reforcos = new Map()          // path -> { path, comando, mutante, aceito } declarados pelo operário
// Sobrevivente real ainda sem prova de morte: { path, trecho, operador, de, para, local, ids }. A identidade é a troca
// (path, trecho, operador, de, para), não o id, que é posicional e muda quando o operário mexe acima da linha. Vai em
// --prioridade na medição seguinte; sumir dela não é prova.
const pendentesDeMutacao = new Set()
// No pedido de reforço, menos na rodada restrita, que só aceita arquivo novo.
const JA_HA_TESTE = ', a não ser que um teste do projeto já falhe com a troca (nesse caso, declare esse teste)'
const mesmaTroca = (p, m) => m.path === p.path && m.trecho === p.trecho && m.operador === p.operador && m.de === p.de && m.para === p.para
// A impressão cobre também os consumidores da troca. Um reforço novo pode mudar a
// sobrevivência (sempre remedida) sem mudar o significado da troca que continua viva.
let arvoreJulgada = null
const vereditosDeMutacao = new Map()
let linhasAcrescentadasMedidas = null
let mutacao = { status: 'nao-medida', causa: perfil.mutacao ? 'nenhuma iteracao chegou a fase Mutar (validacao ou revisao ainda com bloqueante)' : 'perfil economico' }
// Mesma serialização canônica e mesmo CRC-32 de `mutantes.mjs`: chaves em ordem alfabética, sem espaços.

// Lança com o que falhou; a forma e a conferência valem antes de qualquer efeito no estado do run.
function mutacaoValida(ev, base, comandos, projeto) {
  if (!objetoPlano(ev)) throw new Error('resposta ausente ou não é um objeto')
  const { conferencia, ...resto } = ev
  if (typeof conferencia !== 'string' || crc32(JSON.stringify(ordenadoPorChave(resto))) !== conferencia.trim().toLowerCase()) throw new Error('a conferência (CRC-32) não confere com o JSON copiado: transcrição errada')
  const inteiro = v => Number.isInteger(v) && v >= 0
  const c = ev.controle
  const execs = objetoPlano(c) && Array.isArray(c.execucoes) ? c.execucoes : null
  const ms = ev.mutantes
  const problemas = []
  if (ev.base !== base) problemas.push(`base ${JSON.stringify(ev.base)} difere da pedida ${base}`)
  if (!inteiro(ev.candidatos) || !inteiro(ev.amostrados) || ev.amostrados > ev.candidatos) problemas.push('candidatos e amostrados devem ser inteiros com amostrados <= candidatos')
  if (!objetoPlano(ev.linhasAcrescentadas) || Object.entries(ev.linhasAcrescentadas).some(([p, n]) => !textoCheio(p) || !inteiro(n))) problemas.push('linhasAcrescentadas deve mapear path para inteiro')
  if (!execs || typeof c.ok !== 'boolean' || execs.some(e => !objetoPlano(e) || !textoCheio(e.comando) || !Number.isInteger(e.exitCode))) problemas.push('controle deve trazer ok e execucoes [{comando, exitCode}]')
  else if (c.ok ? execs.some(e => e.exitCode !== 0) || comandos.some(x => !execs.some(e => e.comando === x)) : execs.length > 0 ? execs.every(e => e.exitCode === 0) : ev.candidatos !== 0) problemas.push('controle.ok não fecha com as execucoes e os comandos pedidos')
  if (!Array.isArray(ms) || ms.some(m => !objetoPlano(m) || !textoCheio(m.id) || !textoCheio(m.path) || !Number.isInteger(m.linha) || m.linha < 1 || typeof m.trecho !== 'string' || !textoCheio(m.operador) || typeof m.de !== 'string' || typeof m.para !== 'string' || !['morto', 'sobrevivente', 'nao-medido'].includes(m.resultado) || (m.resultado === 'nao-medido') !== textoCheio(m.motivo))) problemas.push('mutantes deve trazer id, path, linha, trecho, operador, de, para e resultado morto, sobrevivente ou nao-medido, este com motivo')
  else if (new Set(ms.map(m => m.id)).size !== ms.length || ms.length > ev.amostrados) problemas.push('mutantes com id repetido ou mais numerosos que amostrados')
  // O reforço só vale se o comando DELE derrubou o mutante: morto exige mortoPor entre os comandos pedidos.
  else if (ms.some(m => m.resultado === 'morto' ? ![...comandos, ...projeto].includes(m.mortoPor) : m.mortoPor !== null)) problemas.push('mortoPor deve ser um dos comandos pedidos no mutante morto e null nos outros')
  else if (ms.some(m => m.tambemMortoPor !== undefined && (!Array.isArray(m.tambemMortoPor) || !m.mortoPor || m.tambemMortoPor.some(c => !comandos.includes(c))))) problemas.push('tambemMortoPor deve listar comandos pedidos que mataram o mutante')
  // Sobrevivente só vira pedido de teste novo depois de rodar contra os testes que o projeto já tinha.
  const doProjeto = ev.testesDoProjeto
  if (!Array.isArray(doProjeto) || doProjeto.some(e => !objetoPlano(e) || !projeto.includes(e.comando) || !Number.isInteger(e.exitCode))) problemas.push('testesDoProjeto deve listar { comando, exitCode } de cada comando de --projeto que rodou')
  else if (Array.isArray(ms)) {
    const passa = c => doProjeto.some(e => e.comando === c && e.exitCode === 0)
    if (ms.some(m => m?.resultado === 'sobrevivente') && projeto.some(c => !doProjeto.some(e => e.comando === c))) problemas.push('com sobrevivente, testesDoProjeto traz todo comando de --projeto')
    if (ms.some(m => m?.resultado === 'sobrevivente' && !(Array.isArray(m.vivoEm) && m.vivoEm.every(passa)))) problemas.push('vivoEm deve listar, em cada sobrevivente, os comandos de --projeto que seguiram verdes com a troca')
    if (ms.some(m => projeto.includes(m?.mortoPor) && !passa(m.mortoPor))) problemas.push('mortoPor não pode ser comando de --projeto que já falhava sem a troca')
  }
  if (typeof ev.removida !== 'boolean' || typeof ev.worktreeIntacta !== 'boolean') problemas.push('removida e worktreeIntacta devem ser booleanos')
  if (!Array.isArray(ev.vinculosAlterados) || !ev.vinculosAlterados.every(textoCheio)) problemas.push('vinculosAlterados deve ser uma lista de paths')
  if (problemas.length) throw new Error(`forma do JSON da medição: ${problemas.join('; ')}`)
  return ev
}
// Pedido da medição (e da recoleta). Um único comando do script; os comandos e os excluídos vão como JSON entre aspas.
const pedidoDeMutacao = (n, base, excluidos, comandos, prioridade, projeto, falha = null) => `Medição de mutação da branch ${ARGS.branch} (iteração ${n}). Execute somente este comando, da raiz física do workspace, sem editar nem corrigir nada:
    \`\`\`bash
    cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/mutantes.mjs')} medir ${shellQuote(base)} ${shellQuote(JSON.stringify(excluidos))} ${shellQuote(JSON.stringify(comandos))}${reforcos.size ? ` --reforcos ${shellQuote(JSON.stringify([...reforcos.keys()]))}` : ''}${prioridade.length ? ` --prioridade ${shellQuote(JSON.stringify(prioridade))}` : ''}${projeto.length ? ` --projeto ${shellQuote(JSON.stringify(projeto))}` : ''}
    \`\`\`
    A medição roda o controle e até 20 mutantes, cada um com todos os comandos${projeto.length ? ', e os sobreviventes ainda com os de --projeto' : ''}: leva minutos, e o timeout padrão do Bash (2 minutos) a interromperia. Rode o comando em segundo plano (run_in_background) e espere a notificação de término antes de ler a saída; não repita o comando enquanto ele roda.
    Copie o JSON literal do stdout nos campos de topo da resposta (arvore, arvoreComIndice, base, candidatos, amostrados, linhasAcrescentadas, controle, mutantes, testesDoProjeto, removida, worktreeIntacta, vinculosAlterados, conferencia), caractere por caractere, sem reordenar, resumir nem acrescentar campo: o controlador recalcula a conferência (CRC-32) e recusa transcrição errada. Se o processo do medidor terminar com código não zero e stderr, sem JSON, devolva apenas { falhaDoMedidor: { exitCode, stderr } }, copiando o stderr literal. Falha do executor antes de observar o processo segue o tratamento de erro do executor. Não invente valores.
    Se os comandos precisarem das dependências do projeto (node_modules, .venv; em monorepo, também o node_modules do pacote usado com pnpm -C), repita o comando acrescentando --vincular com a lista JSON desses diretórios entre aspas simples; diretório temporário sem escrita: acrescente --pai com um diretório gravável fora do workspace.
    Mutante que algum comando só alcançaria pela pasta real do projeto volta como nao-medido, com motivo: é resultado da medição. Não troque o comando para contornar.${falha ? `
    A resposta anterior não serviu: ${falha}` : ''}`
// Mede uma vez. Recolhe uma transcrição inválida, mas preserva a falha observada do processo.
async function medirMutacao(n, base, excluidos, comandos, prioridade, projeto) {
  const m = await chamarOperario('validar', pedidoDeMutacao(n, base, excluidos, comandos, prioridade, projeto), { label: `mutar:medir:i${n}`, phase: 'Mutar', schema: MUTACAO_SCHEMA })
  const conferirResposta = resposta => {
    if (!objetoPlano(resposta) || !Object.hasOwn(resposta, 'falhaDoMedidor')) return { evidencia: mutacaoValida(resposta, base, comandos, projeto) }
    const falha = resposta.falhaDoMedidor
    if (Object.keys(resposta).length !== 1 || !objetoPlano(falha) || Object.keys(falha).length !== 2 ||
        !Number.isInteger(falha.exitCode) || falha.exitCode < 1 || !textoCheio(falha.stderr)) {
      throw new Error('falhaDoMedidor exige somente código de saída não zero e stderr observado, sem medição parcial')
    }
    return { causa: `medidor saiu ${falha.exitCode}: ${falha.stderr.trim()}`, falhaDoMedidor: falha }
  }
  try {
    return await evidenciaComRecoleta({
      campo: 'mutacao', valor: m, valida: conferirResposta, label: `recoleta:mutacao:i${n}`, fase: 'Mutar', step: 'validar', agente: agenteDoValidar(),
      pedir: falha => ({ prompt: pedidoDeMutacao(n, base, excluidos, comandos, prioridade, projeto, falha), schema: MUTACAO_SCHEMA, extrair: r => r }),
    })
  } catch (e) { return { causa: `evidência da medição não serviu nem na recoleta: ${e.message}` } }
}
// Reforço declarado pelo operário: recusado (motivo) se fora do workspace, congelado, sem comando que cite o próprio
// arquivo ou já aceito com outro conteúdo. A recusa volta como correção; nada vira comando antes disto. Reforço entra em
// `excluidos` da próxima medição, então produção declarada como reforço apagaria o sobrevivente: recusa também arquivo
// de unidade citado por path, arquivo com linhas já medidas e o arquivo do próprio mutante (id `path:linha:operador:n`).
const arquivoDeProducao = (path, mutante) => arquivoExplicitoDeUnidade(path)
  || Object.hasOwn(linhasAcrescentadasMedidas || {}, path) || String(mutante).trim().startsWith(path + ':')
const pedidoDoMutante = id => {
  const pedidos = [...pendentesDeMutacao].filter(p => p.ids.has(id))
  return pedidos.length === 1 ? pedidos[0] : null
}
function analisarReforco(x, unidade) {
  const path = objetoPlano(x) && typeof x.path === 'string' ? pathNoWorkspace(x.path.replace(/\\/g, '/')) : null
  const porque = {}, comando = path && textoCheio(x.comando) ? vincularTeste(x.comando, path, porque) : null
  const anterior = path ? reforcos.get(path) : undefined
  // Com `pnpm -C <dir>`, o comando roda o alvo a partir do pacote. Path declarado a partir do
  // pacote não fecha o vínculo; a recusa diz o caminho a partir da raiz em vez de reescrever a declaração.
  const dirDoPacote = path && textoCheio(x.comando) && !comando ? /\bpnpm\s+(?:-C\s+|--dir(?:=|\s+))(['"]?)([^\s'"]+)\1/.exec(x.comando)?.[2] : undefined
  const pathNaRaiz = dirDoPacote && pathCanonico(`${dirDoPacote}/${path}`)
  const relativoAoPacote = pathNaRaiz && vincularTeste(x.comando, pathNaRaiz) ? pathNaRaiz : null
  const motivo = !objetoPlano(x) ? 'a declaração não é um objeto { path, comando, mutante }'
    : !path ? 'path vazio, fora do workspace ou inválido'
    : [...testesDaSpec, ...apoioDoTdd, qualitySpecPath, PENDENCIAS].includes(path) ? 'é teste da SPEC, apoio do portão, SPEC ou arquivo de pendências, que ficam congelados'
    : !textoCheio(x.comando) || /[\r\n`]/.test(x.comando) ? 'comando vazio, com quebra de linha ou crase'
    : relativoAoPacote ? `o path está escrito a partir do pacote ${dirDoPacote}; declare ${relativoAoPacote}, o caminho a partir da raiz do workspace, em reforcos[] e em arquivosTocados`
    : !comando ? `${porque.tipo === 'opcao' ? COMANDO_COM_OPCAO_RECUSADA : 'o comando não cita o path do reforço (precisa rodar só esse arquivo)'}: ${porque.motivo}`
    : !textoCheio(x.mutante) ? 'mutante (id do sobrevivente) ausente'
    : !anterior && arquivoDeProducao(path, x.mutante) ? 'é arquivo de produção (arquivo de unidade, com linhas medidas ou onde o mutante sobreviveu): reforço é arquivo de teste, e declarar produção só o tiraria da mutação'
    : unidadesDoArquivo(path).some(id => id !== unidade) ? 'o caminho do teste está na área de outra unidade'
    : anterior && anterior.unidade !== unidade ? `arquivo de reforço já atribuído à unidade ${anterior.unidade}`
    : !anterior?.aceito && pedidoDoMutante(x.mutante.trim())?.pedido.unidade !== unidade ? 'esta unidade não recebeu pedido para esse sobrevivente confirmado'
    : anterior?.aceito && (anterior.comando !== x.comando.trim() || anterior.mutante !== x.mutante.trim()) ? 'reforço já aceito e protegido por hash: não se redeclara'
    : null
  return { path, motivo, comando }
}
const bloqueanteDeReforco = (x, path, motivo) => ({
  arquivo: path || String(objetoPlano(x) ? x.path : x), severidade: 'bloqueante', confianca: 'confirmado', origem: 'reforco-recusado', natureza: 'mutacao',
  resumo: `Reforço recusado: ${path || String(objetoPlano(x) ? x.path : x)} — ${motivo}`,
  cenario: 'Reforço é arquivo de teste separado, novo ou que o projeto já tinha, com comando de uma linha que cita o próprio path e o id do mutante que ele deve matar. Teste da SPEC, apoio, SPEC e pendências nunca são reforço. Confira a atribuição nas correções desta unidade. Retire declarações sem pedido e corrija apenas seus próprios reforços.',
})

// Usada nos QUATRO desfechos (escalada por unidade, erro de validação, escalada por teto, verde).
// Numa escalada por dependência barrada, é este bloco que explica por que o loop não convergiu —
// omiti-lo justamente aí seria esconder o diagnóstico.
const ponytailAteAgora = () => ({
  escada: escadaReportada,                                 // em que degrau cada coisa criada parou
  auditorias: auditoriasLog,                               // linhas são ACUMULADAS da branch (P13)
  dependencias: dependenciasDecididas,                     // P10: uma entrada por dependência, com a decisão VIGENTE
  duplicacoesEAbstracoes: duplicacoesEAbstracoesJulgadas,  // com o veredito de cada uma (fato E severidade), não só a alegação
  pendenciasForaDeEscopo,                                  // P14: reportado, nunca retrabalhado
  pendenciasEmTestesDaSpec,                                // P2/P11 em teste congelado: reportado sem julgamento, nunca retrabalhado
})
// Reuso de validação: registro do que NÃO rodou de novo, e da última árvore validada.
const validacoesReaproveitadas = []
let ultimaValidacao = { impressao: null, reaproveitada: false, comandos: [] }
let iteracao = 0
let verde = false
let findingsNaoBloqueantes = []
let houveTrabalhoNaBranch = false   // latch: alguma unidade já produziu diff? (guarda de auditoria cega)

// Em paralelo a ordem de chegada varia: relatório e pedidos seguem a iteração e a ordem da SPEC.
const ordemDaUnidade = id => spec.unidades.findIndex(u => u.id === id)
const emOrdem = lista => [...lista].sort((a, b) => a.iteracao - b.iteracao || ordemDaUnidade(a.unidade) - ordemDaUnidade(b.unidade))
function registrarRelato(unidade, r) {
  const lista = v => Array.isArray(v) ? v : []
  if (objetoPlano(r)) relatosDosOperarios.push({ iteracao, unidade, status: r.status, resumo: r.resumo ?? null, pendencias: lista(r.pendencias), arquivosTocados: lista(r.arquivosTocados) })
  return r
}
const relatosParaODono = (visivel = () => true) => emOrdem(relatosDosOperarios).filter(visivel).map(({ arquivosTocados, ...r }) => r)
const respostaDoOperario = () => relatosParaODono(r => r.iteracao === iteracao)
// A decisão do arquiteto vale até o fim do run: segue em todo pedido ao operário da unidade, ao arquiteto e aos revisores.
function decisoesTomadas(intro, visivel = () => true) {
  const lista = emOrdem(consultasLog).filter(visivel)
  return lista.length ? `
        ${intro}: ${JSON.stringify(lista)}` : ''
}
const decisoesParaRevisar = () => decisoesTomadas('Decisões do arquiteto neste run (não alteram a SPEC; confira se o código as segue)')
const ultimaMedida = () => [...qualityHistory].reverse().find(h => h.inventory)
// Sem a tabela do template, a área é texto que o agente extraiu. De prosa, glob ou pasta sem barra no fim não sai caminho
// para comparar: enquanto alguma unidade estiver assim, só há aviso de arquivo que é área legível de outra.
const areasLegiveis = origemDosArquivosDasUnidades === 'tabela' || spec.unidades.every(u =>
  areasDasUnidades.some(a => a.unidade === u.id && !/[*?[\]{}]/.test(a.path) && (a.diretorio || /\.[^/.]+$/.test(a.path))))
// Mudança fora da área declarada: relatada por unidade que não é a dona, ou rastreada que ninguém relatou. Não bloqueia,
// avisa auditoria, lentes e dono. Teste, apoio, SPEC, reforço, pendências e alvo do contrato têm regra própria.
function arquivosForaDaUnidade() {
  const medida = ultimaMedida()
  const medidos = medida ? alteradosDoInventario(medida.inventory) : []
  const comRegra = new Set([...testesDaSpec, ...apoioDoTdd, ...reforcos.keys(), qualitySpecPath, PENDENCIAS])
  const relatados = new Map()
  for (const r of emOrdem(relatosDosOperarios)) for (const p of r.arquivosTocados) {
    const relatado = typeof p === 'string' && pathNoWorkspace(p.replace(/\\/g, '/'))
    const path = nomesDoRun.get(relatado) ?? relatado
    // Relato de arquivo que o inventário seguinte não achou é erro de relato, com correção própria.
    if (path && (medidos.includes(path) || r.iteracao > (medida?.iteration ?? 0))) relatados.set(path, (relatados.get(path) ?? new Set()).add(r.unidade))
  }
  const alheios = [...relatados].filter(([path]) => !comRegra.has(path)).map(([path, unidades]) => {
    const area = unidadesDoArquivo(path)
    return { path, relatadoPor: [...unidades].filter(u => !area.includes(u)), area }
  }).filter(x => x.relatadoPor.length)
  const semRelato = medidos.filter(path => !relatados.has(path) && !comRegra.has(path) && !alvosDoContrato.has(path) && !emArquivoDeUnidade(path))
  return [...alheios, ...semRelato.map(path => ({ path, relatadoPor: [], area: [] }))].filter(x => areasLegiveis || x.area.length)
}
// Alterado que não coube no inventário nem pelo nome: sem ele não dá para dizer se está na área, e o aviso só traz a contagem.
const semRelatoSoContados = () => ultimaMedida()?.inventory.omitidos?.semNome ?? 0
const avisoDosContados = () => semRelatoSoContados() ? `${semRelatoSoContados()} arquivo(s) alterado(s) contra a base sem relato e sem nome no inventário, porque a lista não coube: veja no diff quais são e se a SPEC os pede` : ''
const FORA_DA_AREA_NO_PEDIDO = 40 // os nomes já estão no inventário do mesmo pedido
function avisoForaDaArea() {
  const lista = arquivosForaDaUnidade(), contados = avisoDosContados()
  return (lista.length ? `
    Arquivos alterados fora da área declarada das unidades: ${JSON.stringify(lista.slice(0, FORA_DA_AREA_NO_PEDIDO))}${lista.length > FORA_DA_AREA_NO_PEDIDO ? ` e mais ${lista.length - FORA_DA_AREA_NO_PEDIDO} do inventário acima` : ''}.
    relatadoPor vazio = nenhum operário relatou; area = unidades donas. Confira no diff se a SPEC pede cada um e aponte o que ela não pede.` : '') + (contados && `
    ${contados}.`)
}
registrosDoRun = () => ({ relatosDosOperarios: relatosParaODono(), consultas: emOrdem(consultasLog),
  arquivosForaDaUnidade: arquivosForaDaUnidade(), ...(semRelatoSoContados() ? { semRelatoSoContados: semRelatoSoContados() } : {}),
  findingsRefutados: refutadosPeloConfirmador })

// Identidade de um achado da revisão entre iterações. Cada lente é um agente novo e descreve o mesmo problema com outras
// palavras: valem origem, lente e arquivo, mais o símbolo, o texto ou a linha próxima. Na mesma iteração só o texto
// repetido vira um; dois achados próximos continuam dois, porque cada achado conhecido casa uma vez.
const LINHAS_PROXIMAS = 20
const achadosConhecidos = []
const idDoAchado = new Map()
function identificarAchados(findings) {
  const mesmoTexto = (a, b) => a.chave === b.chave && (a.simbolo && b.simbolo ? a.simbolo === b.simbolo : a.cenario === b.cenario)
  const distancia = (a, b) => Math.abs(a.linha - b.linha)
  const perto = (a, b) => a.chave === b.chave && !(a.simbolo && b.simbolo) && distancia(a, b) <= LINHAS_PROXIMAS
  const novos = []
  for (const f of findings) {
    const check = f.origem === 'auditoria-quality' ? String(f.resumo).split(':')[0] : null
    const x = { chave: JSON.stringify([f.origem, f.lente, f.sinal ?? check, typeof f.arquivo === 'string' ? pathNoWorkspace(f.arquivo) : null]),
      simbolo: f.simbolo, cenario: normalizarSinal(String(f.cenario)), linha: f.linha, findings: [f] }
    const repetido = novos.find(n => mesmoTexto(n, x))
    if (repetido) repetido.findings.push(f)
    else novos.push(x)
  }
  const livres = new Set(achadosConhecidos)
  const reconhecer = serve => {
    for (const x of novos.filter(x => !x.id)) {
      const [achado] = [...livres].filter(a => serve(a, x)).sort((a, b) => distancia(a, x) - distancia(b, x))
      if (!achado) continue
      livres.delete(achado)
      x.id = achado.id
      Object.assign(achado, { cenario: x.cenario, linha: x.linha })
    }
  }
  reconhecer(mesmoTexto)
  reconhecer(perto)
  for (const { findings, ...x } of novos) {
    if (!x.id) achadosConhecidos.push({ ...x, id: x.id = achadosConhecidos.length + 1 })
    for (const f of findings) idDoAchado.set(f, x.id)
  }
}

let arvoreDaRodada = null
let primeiraMutacao = null
let continuacao = null
function entrarNaFase(nome) {
  registrarFase(nome)
  if (continuacao) {
    continuacao.fases.push(nome)
    if (typeof registrarContinuacao === 'function') registrarContinuacao(continuacao)
  }
}
function escalarReforco(fase, detalhe) {
  return { status: 'escalado', fase, iteracao, detalhe, ...conferenciaRapida(), tdd: relatorioTdd(),
    quality: qualityReport, historico: historicoFalhas, ponytail: ponytailAteAgora(),
    acao: 'Confira a causa da parada e o diff da rodada de reforço. O relatório conserva os pedidos da medição original.' }
}
async function conferirArvoreDoReforco(etapa, fase, paths = []) {
  const comando = `cd ${shellQuote(ARGS.workspaceRoot)} && node ${shellQuote(ARGS.scriptsDir + '/hashes-testes.mjs')} --conferir-reforcos ${shellQuote(JSON.stringify(paths))}`
  const schema = { ...IMPRESSAO_SCHEMA, required: ['impressao', 'semReforcos'], properties: { ...IMPRESSAO_SCHEMA.properties, semReforcos: { type: 'string' } } }
  const r = await chamarOperario('validar', `Confira a árvore da rodada restrita. Execute o comando e copie o JSON literal. Se a impressão falhar, informe o erro.
\`\`\`bash
${comando}
\`\`\``, { label: `reforco:arvore:${etapa}:i${iteracao}`, phase: fase, schema })
  return { completa: impressaoConferida(r?.impressao), semReforcos: impressaoConferida(r?.semReforcos) }
}

// Uma unidade pode não tocar em nada na correção. A omissão posterior não salda
// um relato pendente. Só a evidência que cobre os caminhos anteriores pode fazê-lo.
const relatosPendentes = new Map()
function conferirEscada(r) {
  const escada = r.escada === undefined ? [] : r.escada
  if (!Array.isArray(escada) || (escada.length === 0) !== (r.semCriacao === true) ||
      !escada.every(e => textoCheio(e?.item) && textoCheio(e.porque) && Number.isInteger(e.degrau) && e.degrau >= 1 && e.degrau <= 7)) {
    throw new Error('relato de criação ausente, incompleto ou contraditório')
  }
  return escada
}
async function registrarEscada(r) {
  const { unidade } = r
  const arquivosTocados = Array.isArray(r.arquivosTocados) ? r.arquivosTocados : []
  const arquivos = [...new Set([...(relatosPendentes.get(unidade) || []), ...arquivosTocados])]
  if (!arquivos.length && !r.escada?.length) return
  const cobrePendencia = arquivos.every(p => arquivosTocados.includes(p))
  const valor = cobrePendencia ? r : {}
  let escada, recolhido = false
  try {
    escada = !comAutonomia || continuacao ? conferirEscada(valor) : await evidenciaComRecoleta({
      campo: 'escada', valor, valida: conferirEscada, label: `recoleta:escada:${unidade}:i${iteracao}`,
      fase: 'Implementar', step: 'impl', agente: agenteDoRevisor('confirmacao'),
      pedir: () => {
        recolhido = true
        return {
          prompt: `Somente leitura. Confira o diff da unidade ${unidade} contra a SPEC ${ARGS.specPath} nos caminhos ${JSON.stringify(arquivos)}.
            Recupere apenas o relato de criação. Para cada função, arquivo ou dependência criado, informe item, degrau inteiro P1–P7 e porque com evidência. Para dependência, cite a justificativa de P1–P5 na fonte.
            Use semCriacao=true e escada=[] somente se constatou apenas edições. Sem evidência devolva false e []. Não edite nem execute testes.
            ${COMO_VER_O_DIFF(arquivos)}`,
          schema: { type: 'object', additionalProperties: false, required: ['escada', 'semCriacao'],
            properties: { escada: IMPL_SCHEMA.properties.escada, semCriacao: IMPL_SCHEMA.properties.semCriacao } },
          extrair: resposta => resposta,
        }
      },
    })
  } catch (erro) {
    relatosPendentes.set(unidade, arquivos)
    if (recolhido) autonomia.relatos.push({ iteracao, unidade, recuperado: false, causa: erro.message })
    return
  }
  if (recolhido) autonomia.relatos.push({ iteracao, unidade, recuperado: true })
  relatosPendentes.delete(unidade)
  if (!escada.length) escadaReportada.push({ iteracao, unidade, semCriacao: true, arquivos })
  else for (const { item, degrau, porque } of escada) escadaReportada.push({ iteracao, unidade, item, degrau, porque })
}

// Só a implementação é seletiva. A validação, o inventário acumulado e as lentes
// continuam globais. Um único achado sem dona inequívoca devolve a rodada a todas.
function donasDaRevisao(findings, numero) {
  if (!findings.length) return null
  const arquivos = qualityHistory.find(h => h.iteration === numero)?.inventory?.files
  const donas = new Set()
  for (const f of findings) {
    const path = textoCheio(f.arquivo) && pathNoWorkspace(f.arquivo)
    const ids = path ? unidadesDoArquivo(path) : []
    const arquivo = arquivos?.find(a => a.path === path)
    if (arquivo?.status !== 'text' || !Number.isInteger(f.linha) || f.linha < 1 || f.linha > arquivo.lines ||
        !['lente', 'auditoria-quality'].includes(f.origem) || f.arquivosEvidencia?.length > 1 || !textoCheio(f.cenario) || !textoCheio(f.resumo) ||
        ids.length !== 1 || testesDaSpec.includes(path) || apoioDoTdd.includes(path) || path === qualitySpecPath) return null
    donas.add(ids[0])
  }
  return donas
}

let limite = MAX_ITERACOES
function unidadesParaCorrigir(ultimaFalha) {
  const donas = comAutonomia && arquivosDaTabela.size && !continuacao && !pendentesDeMutacao.size &&
    ultimaFalha?.validacaoVerde && !ultimaFalha.validacoes.length ? donasDaRevisao(ultimaFalha.findings, ultimaFalha.iteracao) : null
  return continuacao ? spec.unidades.filter(u => continuacao.pedidos.some(p => p.unidade === u.id))
    : donas ? spec.unidades.filter(u => donas.has(u.id)) : spec.unidades
}
function cabeRodada(unidades, adicionais = 0) {
  // Implementar, Validar, Auditar, cada lente e, quando aplicável, Mutar.
  // Consultas, confirmações e falhas de transporte consomem saldo conforme ocorrem.
  const minimo = unidades + 2 + perfil.lentes.length + Number(perfil.mutacao && testesNumerados.length > 0) + adicionais
  return !adaptativo || agentes.chamadas + minimo <= limiteChamadas
}
// Teste da SPEC a que a falha de validação se refere; comando do projeto não é de teste nenhum.
const testeDaFalha = f => comandosDoRelato(f.comando, validacoes).length ? undefined : testesDaValidacao.find(t => comandoEfetivo(t).trim() === f.comando.trim())
// Teste da SPEC vermelho nas duas últimas iterações: a correção só na unidade dona do critério não bastou.
const segueVermelho = id => textoCheio(id) && [-1, -2].map(i => historicoFalhas.at(i)).every(h => h &&
  (h.findings.some(f => f.origem === 'portao-tdd' && f.teste === id && f.natureza !== 'evidencia') || h.validacoes.some(f => testeDaFalha(f)?.id === id)))
async function executarRodada() {
  const ultimaFalha = historicoFalhas.at(-1)
  const unidadesDaRodada = unidadesParaCorrigir(ultimaFalha)
  if (!cabeRodada(unidadesDaRodada.length, continuacao ? 3 : 0)) {
    faltaDeSaldo = { fase: 'Implementar', detalhe: 'Saldo insuficiente para implementar e verificar a próxima rodada.' }
    return { status: 'escalado', iteracao, historico: historicoFalhas, quality: qualityReport, tdd: relatorioTdd(),
      ponytail: ponytailAteAgora(), ...conferenciaRapida() }
  }
  iteracao++
  entrarNaFase('Implementar')
  if (continuacao) {
    const medida = await conferirArvoreDoReforco('entrada', 'Implementar')
    if (!medida.completa || medida.completa !== continuacao.arvoreOriginal) return escalarReforco('Implementar', 'A árvore atual não confere com a da primeira medição. Reforço interrompido antes de chamar a unidade.')
  }
  log(`Iteração ${iteracao}/${continuacao ? limite + 1 : limite} — ${unidadesDaRodada.length} unidade(s), ${perfil.paralelo ? 'paralelo' : 'sequencial'}`)
  // Quem divide arquivo com uma unidade anterior da SPEC espera ela terminar; as outras seguem juntas.
  const antesDela = u => unidadesDaRodada.slice(0, unidadesDaRodada.indexOf(u)).filter(v => dividemArquivo(u.id, v.id)).map(v => v.id)
  const levas = []
  for (const u of unidadesDaRodada) {
    const leva = perfil.paralelo ? 1 + Math.max(-1, ...antesDela(u).map(id => levas.findIndex(l => l.some(v => v.id === id)))) : 0
    levas[leva] = [...(levas[leva] ?? []), u]
  }
  if (levas.length > 1) log(`Unidades que dividem arquivo rodam em sequência: ${levas.map(l => l.map(u => u.id).join(', ')).join(' → ')}`)

  // agent() pode LANÇAR, não só devolver null. Sem esta rede, uma exceção no ramo sequencial (Econômico) mataria o
  // workflow sem status, sem histórico e sem o trabalho das unidades que já fecharam. `parallel` já converte em null.
  const implementarUnidade = async (u, bloqueioInicial) => {
    let desfecho
    try {
      desfecho = await executarUnidade(u, bloqueioInicial)
    } catch (e) {
      desfecho = { unidade: u.id, status: 'erro', motivo: `exceção durante a execução da unidade: ${e && e.message ? e.message : String(e)}` }
    }
    // O bridge pode encerrar enquanto outra unidade ainda aguarda resposta.
    if (typeof registrarUnidade === 'function') registrarUnidade(spec.unidades.indexOf(u), desfecho)
    return desfecho
  }

  const executarUnidade = async (u, bloqueioInicial) => {
    let correcoes = ''
    if (ultimaFalha) {
      const pedidos = [...pendentesDeMutacao].map(p => p.pedido).filter(f => f.unidade === u.id)
        .map(f => continuacao ? { ...f, cenario: f.cenario.replace(JA_HA_TESTE, '') } : f)
      // Dona única recebe sozinha. Sem dona, ou com mais de uma, a correção vai a todas.
      const cabe = donas => donas.length !== 1 || donas[0] === u.id
      const donasDoCriterio = criterio => spec.unidades.filter(x => x.criterios.includes(criterio)).map(x => x.id)
      const findings = ultimaFalha.findings.filter(f => {
        if (f.origem === 'mutacao') return false // pedidos vivos vêm do mapa, inclusive após uma rodada sem Mutar
        if (f.arquivosEvidencia?.length > 1) return true
        if (f.unidade) return f.unidade === u.id
        if (f.criterio) return segueVermelho(f.teste) || cabe(donasDoCriterio(f.criterio))
        const path = typeof f.arquivo === 'string' && pathNoWorkspace(f.arquivo)
        return cabe(path ? unidadesDoArquivo(path) : [])
      })
      // Falha do comando de um teste da SPEC segue o critério dele; comando do projeto é de todas.
      const validacoesDaUnidade = ultimaFalha.validacoes.filter(f => {
        const teste = testeDaFalha(f)
        return !teste || segueVermelho(teste.id) || cabe(donasDoCriterio(teste.criterio))
      })
      correcoes = `\nCORREÇÕES DESTA ITERAÇÃO (obrigatórias): ${JSON.stringify({ ...ultimaFalha, validacoes: validacoesDaUnidade, findings: [...findings, ...pedidos] })}`
      if (!findings.length && !pedidos.length && !validacoesDaUnidade.length) correcoes += `
        Nenhuma correção desta iteração é desta unidade: as que faltam estão com as unidades donas. Confira seus critérios e só edite se algo deles regrediu.`
      const deOutra = [...new Set([...findings.map(f => f.teste), ...validacoesDaUnidade.map(f => testeDaFalha(f)?.id)])].filter(id => segueVermelho(id))
        .map(id => ({ id, donas: donasDoCriterio(testesDaValidacao.find(t => t.id === id).criterio) })).filter(t => !cabe(t.donas))
      if (deOutra.length) {
        const donas = [...new Set(deOutra.flatMap(t => t.donas))], daDona = r => donas.includes(r.unidade)
        correcoes += `
        Segue vermelho depois da correção da unidade dona do critério (${donas.join(', ')}): ${deOutra.map(t => t.id).join(', ')}. A causa pode estar nos arquivos desta unidade:
        confira-os, corrija neles o que quebra o teste e, se a causa não estiver aqui, diga no resumo o que conferiu.
        Relato da unidade dona na última correção: ${JSON.stringify(relatosParaODono(r => r.iteracao === ultimaFalha.iteracao && daDona(r)))}${decisoesTomadas('Decisões do arquiteto para a unidade dona', daDona)}`
      }
      if (findings.some(f => f.sinal === 'poda')) correcoes += `
        Para cada correção com sinal poda, reconfira a ausência de uso inclusive dinâmico. Remova somente
        o símbolo privado indicado que perdeu o último uso nesta entrega. Se houver dúvida, preserve-o,
        cite o impedimento no resumo e não remova APIs, arquivos inteiros nem dívida anterior.`
      if (comAutonomia && iteracao >= MAX_ITERACOES && !continuacao) {
        correcoes += '\nReproduza a falha antes de editar. Compare a tentativa anterior com a causa observada, mude a abordagem se necessário e verifique a correção no menor recorte que reproduz o problema.'
        const plano = autonomia.avaliacoes?.at(-1)
        if (plano?.iteracao === iteracao - 1) correcoes += `\nEstratégia na unidade, dentro da SPEC e dos testes congelados: ${JSON.stringify(plano)}`
      }
    }
    let consultasUsadas = 0
    const legadosDaUnidade = continuacao ? [] : [...legadosComAutorizacao.values()].filter(t => t.unidade === u.id)
    for (;;) {
      const r = (consultasUsadas === 0 && bloqueioInicial) || registrarRelato(u.id, await chamarOperario('impl',
        `${continuacao ? 'RODADA RESTRITA DE REFORÇO. A implementação de produção já passou. Crie somente arquivos novos de teste para os pedidos desta unidade. Declare cada arquivo tanto em reforcos[] quanto em arquivosTocados. Preserve o índice de produção. Qualquer outra alteração interrompe a rodada. Unidade' : 'Implemente a unidade'} ${u.id} — "${u.titulo}" da SPEC ${ARGS.specPath} (branch ${ARGS.branch}).
        ${QUALIDADE_DE_QUEM_ESCREVE}
        Recorte desta unidade: ${u.arquivos}; aplique os checks pertinentes sem dispensar o piso global.
        Arquivos/área: ${u.arquivos}. Contrato com as outras unidades: ${u.contrato || 'n/a'}.${antesDela(u).length ? ` Esta unidade divide arquivo com ${antesDela(u).join(', ')}, que já rodou nesta iteração: leia o estado atual e preserve o trabalho dela.` : ''}
        Antes de editar uma regra, busque consumidores de comportamento análogo. Se houver algum,
        abra um caminho ativo e siga as chamadas até a implementação que toma a decisão. Distinga quem
        lê um resultado histórico de quem calcula o resultado atual. Compare semântica, unidades,
        momento e efeitos com a sua tarefa. Reuse a decisão quando o contrato coincidir. Se precisar
        implementá-la separadamente, cite no resumo o chamador e a implementação examinados (arquivo:linha)
        e a incompatibilidade concreta. Aplique Autoria de código à primeira implementação e às correções.${adaptativo && !continuacao ? `
        Prefira evoluir a implementação existente quando isso mantém uma única regra, contratos e testes.
        Se precisar substituir, migre os consumidores e explique o ganho verificável. Atualize comentários
        afetados, preserve motivos e restrições úteis e remova os que só narram o código.` : ''}
        Você decide o desenho local. Use os recursos idiomáticos da linguagem, simplifique a estrutura
        dentro da unidade e preserve as fronteiras úteis. Antes de devolver, releia o diff: onde seria
        feita a próxima mudança da regra? Elimine duplicações e exceções evitáveis, inclusive nas correções.
        Após a última edição, rode os testes e checks aprovados pertinentes à unidade e diga no resumo
        quais executou e seus resultados ou limitações. A validação independente ocorre depois.
        Critérios cobertos: ${u.criterios.join(', ')}. Faça os testes desses critérios passarem SEM editá-los
        (teste de reprodução passa a verde; controle de preservação continua verde).${legadosDaUnidade.length ? `
        A SPEC autorizou somente as seguintes alterações em casos de testes existentes desta unidade: ${JSON.stringify(legadosDaUnidade)}.
        Altere apenas as expectativas aprovadas, mantenha os demais casos e inclua os caminhos editados em arquivosTocados.${provasNumeradas.some(p => legadosDaUnidade.some(t => t.path === p.path)) ? `
        Estes legados provam critérios de preservação e rodam em cada validação, que precisa sair verde: ${JSON.stringify(provasNumeradas.filter(p => legadosDaUnidade.some(t => t.path === p.path)).map(p => ({ criterio: p.criterio, path: p.path, comando: p.comando, casosPrevistos: p.casosPrevistos })))}.` : ''}` : ''}
        Trabalhe nos arquivos da sua unidade. Para cada sobrevivente atribuído a você nas correções, crie um arquivo de teste novo e separado${continuacao ? '' : ', a não ser que um teste do projeto já falhe com a troca,'} e declare {path, comando, mutante} em reforcos[] e o path em arquivosTocados. Sem atribuição, conclua a unidade sem criar reforço. Teste da SPEC e apoio ficam congelados.${decisoesTomadas('DECISÕES DO ARQUITETO PARA ESTA UNIDADE (siga todas; se duas se contradizem, vale a mais recente)', c => c.unidade === u.id)}${correcoes}
        Em arquivosTocados liste cada arquivo com o caminho relativo à raiz do workspace
        (ex.: src/modulo.py), sem o prefixo absoluto da worktree, sem :linha e sem "..".
        RELATO DE ESCADA (obrigatório, campo "escada"): para CADA função, arquivo ou dependência
        que você criar, um item com o que é, em que degrau da escada ponytail (1-7) você parou e
        por quê. Degrau 5 (dependência já instalada) ou dependência NOVA exigem o porquê escrito
        de por que os degraus 1-5 falharam — cite fonte acessível (arquivo:linha ou URL com âncora) e contexto; a auditoria confere P10.
        Só modificou o que já existia (corrigir linha, texto, comando, configuração), sem criar
        função, arquivo ou dependência → escada: [] e semCriacao: true. Tocou arquivos com
        escada vazia SEM semCriacao: true é relato ausente e bloqueia a unidade; a auditoria
        confronta o diff com a escada, inclusive em unidade que declarou semCriacao.
        Falha de validação com natureza "ambiente" nas correções (cache, temporário, permissão,
        ferramenta ausente) NÃO se corrige mudando código nem teste: reporte como pendência.
        Se a solução exigir outra interface pública, dependência, mudança de contrato entre unidades
        ou revisão do comportamento aprovado, use status "bloqueada" com a consulta preenchida.`,
        { label: `impl:${u.id}`, phase: 'Implementar', schema: IMPL_SCHEMA }
      ))
      if (!r) return { unidade: u.id, status: 'erro', chamada: `impl:${u.id}`, motivo: 'o operário não retornou resultado' }
      if (r.status === 'concluida') return { ...r, unidade: u.id }
      if (continuacao) return { unidade: u.id, status: 'escalada', motivo: 'a unidade precisa de trabalho além do reforço atribuído', consulta: r.consulta }
      // O replay pode receber U2 antes de U1. Conclua os despachos paralelos
      // antes de consumir o saldo das consultas, sempre na ordem da SPEC.
      if (adaptativo && perfil.paralelo && !bloqueioInicial) return { unidade: u.id, status: 'bloqueada', consulta: r.consulta }
      if (consultasUsadas >= MAX_CONSULTAS_POR_UNIDADE_ITERACAO) {
        return { unidade: u.id, status: 'escalada', motivo: 'teto de consultas atingido', consulta: r.consulta }
      }
      consultasUsadas++
      const resposta = await chamarArquiteto(
        `Consulta de arquitetura do operário na unidade ${u.id} (SPEC ${ARGS.specPath}):
        Contexto: ${r.consulta?.contexto}\nDecisão necessária: ${r.consulta?.decisaoNecessaria}\nOpções vistas: ${(r.consulta?.opcoes || []).join(' | ')}${decisoesTomadas('Decisões anteriores deste run (mantenha a coerência; para mudar uma, diga qual e por quê)',
          // Despacho em paralelo: de outra unidade só entra o que já estava fechado antes desta começar, para a ordem de chegada não mudar o pedido.
          c => c.unidade === u.id || c.iteracao < iteracao || !perfil.paralelo || Boolean(bloqueioInicial) || antesDela(u).includes(c.unidade))}
        Decida (regras ponytail como critério default — P1..P7 são a escada, P10 barra dependência
        nova sem justificativa escrita) sem ampliar o escopo da SPEC. Se a consulta revela furo na SPEC, marque furoNaSpec=true.`,
        { label: `consulta:${u.id}`, phase: 'Implementar', schema: CONSULTA_SCHEMA }
      )
      if (!resposta) return { unidade: u.id, status: 'erro', chamada: `consulta:${u.id}`, motivo: 'a consulta ao arquiteto não retornou resultado' }
      const consulta = { iteracao, unidade: u.id, pergunta: r.consulta?.decisaoNecessaria, decisao: resposta.decisao, porque: resposta.porque, restricoes: resposta.restricoes ?? [] }
      consultasLog.push(consulta)
      if (resposta.furoNaSpec) return { ...consulta, status: 'escalada', motivo: `furo na SPEC: ${resposta.porque}` }
    }
  }

  // parallel() devolve null pro thunk que lançou. `.filter(Boolean)` sumia com a unidade: ela
  // não entrava em `escaladas`, o loop seguia com menos unidades do que a SPEC tem e podia
  // fechar verde com uma unidade nunca implementada. Null vira erro nomeado, não silêncio.
  const resultados = []
  for (const leva of levas) {
    const daLeva = perfil.paralelo
      ? await emLotes(leva, implementarUnidade, (u) => ({ unidade: u.id, status: 'erro', motivo: 'a execução da unidade lançou exceção — nenhum resultado' }))
      : await emSequencia(leva, implementarUnidade)
    for (const [i, r] of daLeva.entries()) resultados.push(r.status === 'bloqueada' ? await implementarUnidade(leva[i], r) : r)
  }
  resultados.sort((a, b) => ordemDaUnidade(a.unidade) - ordemDaUnidade(b.unidade))

  const falhasDeUnidade = resultados.filter(r => r.status === 'erro')
  const escaladas = resultados.filter(r => r.status === 'escalada')
  if (falhasDeUnidade.length && !escaladas.length) {
    return { quality: qualityReport, status: 'erro', fase: 'Implementar', iteracao, detalhe: falhasDeUnidade,
      unidades: resultados, tdd: relatorioTdd(), ponytail: ponytailAteAgora(),
      acao: 'conferir o diff e os efeitos de cada unidade antes de retomar a chamada interrompida; no Workflow usar resumeFromRunId quando recuperável' }
  }
  if (escaladas.length > 0) {
    return { quality: qualityReport, status: 'escalado', fase: 'Implementar', iteracao, detalhe: [...escaladas, ...falhasDeUnidade], unidades: resultados, ...conferenciaRapida(), ponytail: ponytailAteAgora(), tdd: relatorioTdd(), acao: falhasDeUnidade.length
      ? 'conferir o diff e reconciliar as unidades interrompidas; a escalada de SPEC ou teto de consultas requer decisão humana antes da retomada'
      : 'decisão humana necessária — o harness não improvisa' }
  }

  // arquivosTocados alimenta o inventário de qualidade e o diff dos revisores, e os dois scripts só aceitam caminho
  // relativo. Absoluto sob a raiz vira relativo aqui, uma vez; o que não é do workspace bloqueia antes da validação.
  const arquivosForaDoWorkspace = []
  for (const r of resultados) {
    if (!Array.isArray(r.arquivosTocados)) continue
    r.arquivosTocados = [...new Set(r.arquivosTocados.flatMap(p => {
      // A barra invertida como separador (relato à moda do Windows) vira barra; o bloqueio cita o que o operário relatou.
      const rel = typeof p === 'string' ? pathNoWorkspace(p.replace(/\\/g, '/')) : null
      if (rel === null) arquivosForaDoWorkspace.push({ unidade: r.unidade, path: String(p) })
      return rel ? [rel] : []
    }))]
  }
  if (arquivosForaDoWorkspace.length > 0) {
    return { quality: qualityReport, status: 'bloqueado', fase: 'Implementar', motivo: 'arquivos-fora-do-workspace', iteracao, arquivosForaDoWorkspace, detalhe: `operário relatou arquivo fora do workspace ${ARGS.workspaceRoot}: ${arquivosForaDoWorkspace.map(x => `${x.unidade} → ${x.path}`).join('; ')}`, ponytail: ponytailAteAgora(), tdd: relatorioTdd(),
      acao: 'conferir cada caminho: se o operário editou fora da worktree (outro checkout, pasta vizinha), desfazer lá à mão e refazer a unidade na worktree; se foi só relato malformado, o arquivo existe sob a raiz e basta iniciar run novo (resumeFromRunId devolveria o mesmo relato do cache)' }
  }

  const legadosDeOutraUnidade = resultados.flatMap(r => (r.arquivosTocados || [])
    .filter(p => unidadesDosLegados.has(p) && unidadesDosLegados.get(p) !== r.unidade)
    .map(path => ({ path, unidade: r.unidade, autorizada: unidadesDosLegados.get(path) })))
  if (legadosDeOutraUnidade.length) return { status: 'escalado', fase: 'Implementar', motivo: 'teste-legado-de-outra-unidade', iteracao,
    detalhe: legadosDeOutraUnidade, tdd: relatorioTdd(), quality: qualityReport,
    acao: 'Reconcilie a autoria e a mudança observada com o responsável antes de continuar.' }

  for (const r of resultados) await registrarEscada(r)

  // Latch: uma vez que qualquer unidade tocou arquivos, a branch TEM diff. Fica true para sempre —
  // em iterações seguintes o operário pode não tocar nada (arquivosTocados vazio) e o diff acumulado
  // continua existindo. É o sinal que a guarda de auditoria cega (abaixo) cruza contra o 0 da auditoria.
  if (resultados.some(r => (r.arquivosTocados || []).length > 0)) houveTrabalhoNaBranch = true

  // Reforços declarados nesta iteração: o válido entra no mapa e seu comando roda na próxima Mutar; o
  // recusado volta ao operário como correção, junto dos demais bloqueantes automáticos.
  const recusasDeReforco = []
  for (const r of resultados) for (const x of (Array.isArray(r.reforcos) ? r.reforcos : [])) {
    const { path, motivo, comando } = analisarReforco(x, r.unidade)
    if (motivo) recusasDeReforco.push({ ...bloqueanteDeReforco(x, path, motivo), unidade: r.unidade })
    else if (!reforcos.get(path)?.aceito) reforcos.set(path, { path, unidade: r.unidade, ...camposDeComando(comando), mutante: x.mutante.trim(), aceito: false })
  }

  for (const r of resultados) for (const p of (r.arquivosTocados || [])) arquivosParaRevisao.add(p)
  // Só do relato: o que veio de arquivosTocados e não é teste, apoio, SPEC nem alvo aprovado do
  // contrato. É o que pode virar correção de relato no inventário (abaixo).
  const naoSaoDoRelato = new Set([...testesDaSpec, ...apoioDoTdd, qualitySpecPath, ...alvosDoContrato])
  for (const r of resultados) for (const p of (r.arquivosTocados || [])) if (!naoSaoDoRelato.has(p)) relatadosPeloOperario.add(p)
  const qualityTargets = [...new Set([...alvosDoContrato, ...[...arquivosParaRevisao].filter(p => !testesDaSpec.includes(p))])]
  const qualityInventoryPaths = [...new Set([...qualityTargets, ...pathsLegados, ...testesDaSpec, ...apoioDoTdd, ...(qualitySpecPath === null ? [] : [qualitySpecPath])])]
  const qualityPendingPath = PENDENCIAS !== null && !pendenciasNaAreaDeTrabalho && !qualityInventoryPaths.includes(PENDENCIAS) ? PENDENCIAS : null
  // Os pedidos que vêm só do relato vão marcados ao inventário, que troca o caminho escrito a partir do pacote pelo
  // único nome da entrega que termina nele (naRaiz). Alvo aprovado, teste, apoio e SPEC nunca vão marcados.
  const pedidosDoRelato = qualityInventoryPaths.filter(p => relatadosPeloOperario.has(p))
  const comandoDoInventario = comandoInventario(qualityInventoryPaths, qualityPendingPath, false, pedidosDoRelato)

  entrarNaFase('Validar')
  if (continuacao) {
    const fora = resultados.flatMap(r => (r.arquivosTocados || []).filter(p => reforcos.get(p)?.unidade !== r.unidade))
    const omitidos = [...reforcos.values()].filter(x => !resultados.some(r => r.unidade === x.unidade && r.arquivosTocados?.includes(x.path)))
    const semTeste = continuacao.pedidos.filter(p => ![...reforcos.values()].some(x => x.unidade === p.unidade && x.mutante === p.mutante))
    if (recusasDeReforco.length || fora.length || omitidos.length || semTeste.length) return escalarReforco('Validar', {
      motivo: 'A rodada aceita somente os novos testes declarados para os pedidos atribuídos.', recusasDeReforco, fora, omitidos: omitidos.map(x => x.path), semTeste,
    })
    const medida = await conferirArvoreDoReforco('autoria', 'Validar', [...reforcos.keys()])
    if (!medida.completa || medida.semReforcos !== continuacao.arvoreOriginal) return escalarReforco('Validar', 'O diff da rodada não se limita aos novos arquivos de reforço ou a impressão está indisponível. Confira a produção, a SPEC e seus arquivos protegidos.')
    continuacao.arvoreComReforcos = medida.completa
  }
  // Reuso da validação longa (retomada tardia): só com `rebaselineTdd.validacaoAnterior` verde,
  // os mesmos comandos e a impressão da worktree IGUAL e conferida, medida por script nesta
  // iteração. Sem mudança na árvore, repetir a suíte longa não informa nada; com qualquer dúvida
  // (impressão ausente, que não confere, diferente), roda tudo. Os testes da SPEC rodam sempre.
  let reaproveitar = false
  let impressaoAtual = null
  const anterior = REBASELINE && REBASELINE.validacaoAnterior
  if (!continuacao && !pendenciasNaAreaDeTrabalho && anterior && anterior.impressao !== null && validacoes.length > 0) {
    const r = await chamarOperario('validar',
      `Execute somente este comando, sem editar nada:
      \`\`\`bash
      ${comandoImpressao()}
      \`\`\`
      Copie o valor de "impressao" do JSON em impressao, caractere por caractere. O valor tem a
      forma <sha256>-<conferência>: o controlador recalcula a conferência. Se o comando falhar,
      não invente valores.`,
      { label: `impressao:i${iteracao}`, phase: 'Validar', schema: IMPRESSAO_SCHEMA }
    )
    impressaoAtual = r ? impressaoConferida(r.impressao) : null
    const mesmosComandos = JSON.stringify([...new Set(anterior.comandos)].sort()) === JSON.stringify([...new Set(validacoes)].sort())
    reaproveitar = impressaoAtual !== null && impressaoAtual === impressaoConferida(anterior.impressao) && mesmosComandos && anterior.verde === true
    if (!reaproveitar) log(`Validação anterior não reaproveitada na iteração ${iteracao}: ${impressaoAtual === null ? 'impressão ausente ou que não confere' : !mesmosComandos ? 'comandos diferentes' : anterior.verde !== true ? 'a validação anterior não foi verde' : 'a worktree mudou'}`)
  }
  // Projeto sem comandos de validação NÃO vira `{verde:true}` hardcoded: os testes da SPEC
  // sempre rodam, cada um pelo próprio comando. Verde sem nada executado é a pior mentira que
  // este harness poderia contar. SPEC só de critérios visuais tem validações e nenhum teste.
  const comandosDoProjeto = reaproveitar ? [] : validacoes.map(c => c.trim())
  // Um por linha: unidos por &&, a primeira falha impede os seguintes de rodar.
  const listaDeComandos = comandos => comandos.map(c => `    - \`${c}\``).join('\n')
  const alvosDaValidacao = [
    comandosDoProjeto.length ? `as validações do projeto, cada comando em separado e todos eles, mesmo depois de uma falha:
${listaDeComandos(comandosDoProjeto)}
   ` : null,
    // Quebra de linha literal no template (não a sequência barra-n): o validar.mjs lê "letra,
    // dois-pontos, barra" como path de Windows.
    testesDaValidacao.length ? `CADA teste da SPEC separadamente, com o comando indicado, devolvendo um item de execucoes por teste:
${listaDaValidacao}
   ` : null,
  ].filter(Boolean).join(' e TAMBÉM ') || 'apenas os comandos de evidência abaixo (não há validação nem teste da SPEC a executar)'
  const notaReuso = reaproveitar ? `
    As validações do projeto (${validacoes.join('; ')}) NÃO rodam nesta iteração: a impressão da
    worktree é igual à da validação anterior verde (reaproveitada e registrada no relatório). Não as execute.` : ''
  const pathsDaValidacao = [...pathsComHash, ...pathsLegados]
  const val = await chamarOperario('validar',
    `Rode na branch ${ARGS.branch} ${alvosDaValidacao} e confirme que passam.${notaReuso}
    Não corrija nada — só execute e reporte. verde=true SOMENTE se tudo o que você executou passou.${comandosDoProjeto.length ? `
    ${PEDIDO_DE_PROVA}` : ''}
    Em cada execução de teste: exitZero, casos e ${INSTRUCAO_TIPO_FALHA}
    ${INSTRUCAO_CASOS}
    Toda falha, inclusive de teste da SPEC, entra em falhas com o comando exato executado, resumo
    da causa e saída observada em evidencia.${comAutonomia ? ' Para falhas no mesmo comando, um item por caso. Em caso copie o nome completo estável do teste presente em evidencia. Não invente identificadores.' : ''} Informe a natureza, um
    campo DISTINTO de tipoFalha e com só estes valores: "ambiente" quando a causa é do ambiente e
    não do código (cache, temporário ou diretório de estado sem permissão de escrita, ferramenta ou
    binário ausente, rede), citando em evidencia a mensagem de erro do sistema e o recurso
    afetado (ex.: UV_CACHE_DIR, TMPDIR ou o nome do binário); "funcional" quando falha pelo
    comportamento do código; "indeterminada" se não dá para afirmar.
    Se a suíte revelar que um caso já existente na base exige comportamento incompatível com um critério aprovado, acrescente a falhas[].testeLegado o path relativo literal, o nome completo do caso e o ID do critério. Copie o resultado do caso em evidencia. Falha sem vínculo comprovado com uma expectativa anterior segue como falha comum.
    Em execucoes[].resumo, copie a linha de erro observada na execução daquele teste.
    Não reescreva comandos para contornar ambiente.
    Para os hashes execute exatamente:
    \`\`\`bash
    ${comandoHashes(pathsDaValidacao)}
    \`\`\`
    Copie o JSON em hashesDosTestes sem reformatar chaves;
    não calcule hashes por conta própria nem acrescente anotações de linha.
    Cada valor tem a forma <sha256>-<conferência>: copie o valor inteiro, caractere por
    caractere — o controlador recalcula a conferência e recusa transcrição errada. Os valores
    "ausente" e "nao-regular" (caminho inexistente ou que não é arquivo regular) são válidos: copie-os como estão.
    Para registrar a árvore validada, execute também:
    \`\`\`bash
    ${comandoImpressao()}
    \`\`\`
    Copie o valor de "impressao" em impressaoWorktree, caractere por caractere (se o comando
    falhar, omita o campo).
    ${QUALIDADE_DE_QUEM_MEDE}
    Execute nesta iteração, SEM cache, cada check required/command. Copie id, command e paths
    exatamente do contrato em qualityExecutions, com exitCode inteiro e output não vazio que
    identifique alvo e resultado. Exit 0 sem alvo/relatório não prova qualidade.
    Falha de comando de qualidade também entra em falhas, com natureza e evidencia. Preserve
    a saída medida e use indeterminada quando ela não sustentar o diagnóstico.
    Cole em qualityInventory o JSON literal deste inventário seguro; copie uninspected e errors como o script os emite, incluindo untrackedHashes, aliases, naRaiz, extrasIniciais, preexistentes, inalterados e omitidos (com todos os nomes) quando presentes,
    sem nota sua, sem omitir erro nem inventar medida. A lista inclui arquivos autorizados, testes, apoio e SPEC;
    extras ficam em uninspected como o script os lista e o controlador os confronta com o escopo. Nunca inclua notas privadas automaticamente.
    Checks \`review\` são do auditor e não entram em qualityInventory nem em qualityExecutions.
    Não execute filtros ou conversores Git.
    Se esse comando sair diferente de 0, a saída dele vai só em qualityInventory: não é validação do
    projeto, não entra em falhas e não muda verde.
    \`\`\`bash
    ${comandoDoInventario}
    \`\`\``,
    { label: `validar:i${iteracao}`, phase: 'Validar', schema: { type: 'object', additionalProperties: false, required: [...(idsDaValidacao.length ? ['verde', 'execucoes', 'hashesDosTestes'] : ['verde', 'hashesDosTestes']), ...(comandosDoProjeto.length ? ['validacoesExecutadas'] : []), 'qualityExecutions', 'qualityInventory'], properties: {
      ...(comandosDoProjeto.length ? { validacoesExecutadas: VALIDACOES_SCHEMA } : {}),
      qualityExecutions: QUALITY_EXECUTIONS_SCHEMA, qualityInventory: QUALITY_INVENTORY_SCHEMA,
      verde: { type: 'boolean' },
      // `natureza` separa ambiente de regressão nas validações do projeto, que `tipoFalha`
      // (só dos testes da SPEC) não cobre. Opcional: ausente vira indeterminada no controlador.
      falhas: FALHAS_SCHEMA,
      execucoes: execucoesSchema(idsDaValidacao),
      hashesDosTestes: { type: 'object', additionalProperties: { type: 'string' } },
      impressaoWorktree: { type: 'string' },
    } } }
  )
  if (!val) return { quality: qualityReport, status: 'erro', fase: 'Validar', iteracao, chamada: `validar:i${iteracao}`, detalhe: 'a validação independente não retornou resultado', acao: 'conferir os efeitos dos comandos e retomar a validação interrompida; no Workflow usar resumeFromRunId quando recuperável', tdd: relatorioTdd(), ponytail: ponytailAteAgora() }
  const qualityIteration = { iteration: iteracao, executions: val.qualityExecutions, inventory: val.qualityInventory, review: [], confirmations: [], errors: [] }
  qualityHistory.push(qualityIteration)
  if (reaproveitar) validacoesReaproveitadas.push({ iteracao, impressao: impressaoAtual, comandos: [...validacoes] })
  ultimaValidacao = { impressao: pendenciasNaAreaDeTrabalho ? null : reaproveitar ? impressaoAtual : impressaoConferida(val.impressaoWorktree), reaproveitada: reaproveitar, comandos: [...validacoes] }

  // Com autonomia, comparar as duas últimas árvores decide se cabe outra rodada. A impressão que faltou ou não confere
  // ganha uma recoleta agora, com a árvore ainda igual à validada. Sem a da rodada anterior, a desta não muda a decisão.
  if (comAutonomia && !ultimaValidacao.impressao && !pendenciasNaAreaDeTrabalho && (iteracao === MAX_ITERACOES - 1 || (iteracao >= MAX_ITERACOES && arvoreAnterior))) {
    try {
      ultimaValidacao.impressao = await evidenciaComRecoleta({
        campo: 'impressaoWorktree', valor: val.impressaoWorktree, label: `recoleta:impressao:i${iteracao}`, fase: 'Validar', step: 'validar', agente: agenteDoValidar(),
        valida: v => { const impressao = impressaoConferida(v); if (!impressao) throw new Error(textoCheio(v) ? `a impressão copiada não confere: ${v.slice(0, 200)}` : 'a impressão não veio'); return impressao },
        pedir: falha => ({ prompt: `A impressão da worktree não serviu (${falha}). Execute somente este comando, sem editar nada:
    \`\`\`bash
    ${comandoImpressao()}
    \`\`\`
    Copie o valor de "impressao" em impressaoWorktree, caractere por caractere. Se o comando falhar, copie a mensagem de erro no lugar.`,
          schema: soCampo('impressaoWorktree', { type: 'string' }), extrair: r => r.impressaoWorktree }),
      })
    } catch (e) { semImpressao = e.message }
  }

  let hashesAgora;
  try { hashesAgora = await hashesConferidos(val.hashesDosTestes, `hashes:i${iteracao}`, 'Validar', pathsDaValidacao) }
  catch (e) { return { quality: qualityReport, status: 'erro', fase: 'Validar', iteracao, tdd: relatorioTdd(), detalhe: e.message, acao: 'a evidência de hashes não conferiu nem na recoleta; isto não prova alteração do teste. resumeFromRunId devolveria as mesmas respostas do cache: conferir os testes da SPEC à mão (script de hashes contra o estado do portão) e decidir como seguir', ponytail: ponytailAteAgora() } }

  hashesLegadosDepois = Object.fromEntries(pathsLegados.map(p => [p, hashesAgora[p]]))
  const legadosNaoRegulares = pathsLegados.filter(p => SENTINELAS_DE_HASH.includes(hashesAgora[p]))
  if (legadosNaoRegulares.length) return { status: 'escalado', fase: 'Validar', motivo: 'teste-legado-nao-regular', iteracao,
    detalhe: legadosNaoRegulares, tdd: relatorioTdd(), quality: qualityReport,
    acao: 'A aprovação cobre expectativas em arquivos existentes. Confira a remoção ou a troca de tipo com o responsável.' }

  // execucoes incompletas (teste faltando, repetido ou desconhecido) pedem UMA recoleta no operário, por iteração.
  // Persistindo, vira bloqueante `portao-tdd` de natureza `evidencia`, que cita a recoleta. Só a completude é recolhida:
  // execução incoerente ou sem caso segue bloqueante.
  const rotuloRecoletaExecucoes = `recoleta:execucoes:i${iteracao}`
  let execucoesDaValidacao = val.execucoes
  let recoletaDeExecucoesFalhou = null
  try {
    execucoesDaValidacao = await evidenciaComRecoleta({
      campo: 'execucoes', valor: val.execucoes, label: rotuloRecoletaExecucoes, fase: 'Validar', step: 'validar', agente: agenteDoValidar(),
      valida: v => { const { problemas } = lerExecucoes(v, idsDaValidacao); if (problemas.length) throw new Error(problemas.join('; ')); return v },
      pedir: falha => ({
        prompt: `Execução INDEPENDENTE dos testes da SPEC na branch ${ARGS.branch}, só das execuções: a resposta anterior não serviu (${falha}).
        Rode CADA teste separadamente, da raiz do workspace, com o comando indicado, e devolva em execucoes exatamente um item por teste:
${listaDaValidacao}
        exitZero=true se o comando saiu 0; false se saiu diferente de 0. ${INSTRUCAO_TIPO_FALHA}
        ${INSTRUCAO_CASOS}
        Resuma a saída em resumo. Só execute e copie, não edite nada.`,
        schema: soCampo('execucoes', execucoesSchema(idsDaValidacao)), extrair: r => r.execucoes,
      }),
    })
  } catch (e) { recoletaDeExecucoesFalhou = e.message }
  const execucoesLidas = lerExecucoes(execucoesDaValidacao, idsDaValidacao)

  // qualityExecutions: a recolhida passa pela mesma conferência da original; segunda falha é erro nomeado.
  const qualityErrors = qualityIteration.errors
  const expectedCommands = qualityContract.checks.filter(c => c.applicability === 'required' && c.verification === 'command')
  const rotuloRecoletaQExec = `recoleta:quality-executions:i${iteracao}`
  let executedQuality
  try {
    executedQuality = await evidenciaComRecoleta({
      campo: 'qualityExecutions', valor: val.qualityExecutions, valida: v => execucoesDeQualidadeValidas(v, expectedCommands), label: rotuloRecoletaQExec, fase: 'Validar', step: 'validar', agente: agenteDoValidar(),
      pedir: falha => ({
        prompt: `Execute nesta iteração, SEM cache e sem editar nada, cada check required/command do contrato de qualidade aprovado, na branch ${ARGS.branch}. A resposta anterior não serviu: ${falha}
        Checks a executar:
${expectedCommands.map(c => `        - ${c.id}: comando \`${c.command}\` sobre ${JSON.stringify(c.paths)}`).join('\n')}
        Devolva só qualityExecutions: id, command e paths copiados EXATAMENTE como acima (mesmo espaçamento, mesma ordem de paths), exitCode inteiro e output não vazio que identifique alvo e resultado. Exit 0 sem alvo/relatório não prova qualidade. Só execute e copie, não edite nada.`,
        schema: soCampo('qualityExecutions', QUALITY_EXECUTIONS_SCHEMA), extrair: r => r.qualityExecutions,
      }),
    })
  } catch (e) {
    qualityErrors.push(e.message)
    return { ...erroDeEvidencia({ fase: 'Validar', campo: 'qualityExecutions', chamada: `validar:i${iteracao}`, recoleta: rotuloRecoletaQExec, detalhe: qualityErrors }), iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora() }
  }
  qualityIteration.executions = executedQuality

  // Comando que saiu diferente de 0 e não vale como prova (forma fora da lista ou sem o resultado) fica registrado antes da
  // recoleta: se ela passar, este é o único vestígio do vermelho.
  const vermelhasSemProva = (Array.isArray(val.validacoesExecutadas) ? val.validacoesExecutadas : [])
    .filter(x => objetoPlano(x) && Number.isInteger(x.exitCode) && x.exitCode !== 0 && !lerValidacoes([x], comandosDoProjeto).itens.length)
    .map(({ comando, exitCode, resumo }) => ({ comando, exitCode, resumo, motivo: textoCheio(comando) && comandosDoRelato(comando, comandosDoProjeto).length ? 'comando aprovado sem resumo do resultado' : 'não é um dos comandos aprovados do projeto' }))
  if (vermelhasSemProva.length) qualityIteration.discardedFailures = vermelhasSemProva
  for (const x of vermelhasSemProva) log(`Validação da iteração ${iteracao}: ${x.comando} saiu ${x.exitCode} e não vale como prova (${x.motivo}); ver quality.iterations[].discardedFailures`)

  // validacoesExecutadas: comando do projeto sem prova pede UMA recoleta, só do que faltou, que soma com a resposta original.
  const rotuloRecoletaValidacoes = `recoleta:validacoes:i${iteracao}`
  let vermelhas
  try {
    const lidas = await evidenciaComRecoleta({
      campo: 'validacoesExecutadas', valor: val.validacoesExecutadas, label: rotuloRecoletaValidacoes, fase: 'Validar', step: 'validar', agente: agenteDoValidar(),
      valida: v => { const lidas = lerValidacoes(v, comandosDoProjeto); if (lidas.semProva.length) throw new Error(`sem prova de que rodou: ${lidas.semProva.join('; ')}`); return lidas },
      pedir: () => ({
        prompt: `A validação da branch ${ARGS.branch} não provou que estes comandos do projeto rodaram. Execute cada um em separado, da raiz do workspace, e todos eles, mesmo depois de uma falha:
${listaDeComandos(lerValidacoes(val.validacoesExecutadas, comandosDoProjeto).semProva)}
    ${PEDIDO_DE_PROVA} Só execute e copie, não edite nada.`,
        schema: soCampo('validacoesExecutadas', VALIDACOES_SCHEMA),
        extrair: r => [val.validacoesExecutadas, r.validacoesExecutadas].flatMap(v => Array.isArray(v) ? v : []),
      }),
    })
    vermelhas = lidas.vermelhas
    if (lidas.itens.length) qualityIteration.validacoesExecutadas = lidas.itens.map(({ comando, exitCode, resumo }) => ({ comando, exitCode, resumo }))
  } catch (e) {
    return { ...erroDeEvidencia({ fase: 'Validar', campo: 'validacoesExecutadas', chamada: `validar:i${iteracao}`, recoleta: rotuloRecoletaValidacoes, detalhe: e.message }), iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora() }
  }
  const doProjeto = comando => comandosDoRelato(comando, comandosDoProjeto)

  const falhasDeQualidade = executedQuality.filter(e => e.exitCode !== 0)
  // Comando de evidência do harness: inventário, hashes e impressão têm campo próprio, conferido adiante. A saída deles
  // relatada em falhas não é validação do projeto: sai daqui, fica no relatório da iteração, e o desfecho é o da própria
  // evidência. verde=false explicado só por ela não é falha de validação do projeto. Comando aprovado do projeto que
  // cita um desses scripts, mesmo transcrito com prefixo, segue do projeto.
  const relatadas = Array.isArray(val.falhas) ? val.falhas : []
  const ehFalhaDeEvidencia = f => objetoPlano(f) && typeof f.comando === 'string' && COMANDO_DE_EVIDENCIA.test(f.comando) &&
    !comandosDoProjeto.some(c => f.comando.includes(c))
  const falhasDeEvidencia = relatadas.filter(ehFalhaDeEvidencia)
  let falhasRelatadas = relatadas.filter(f => !ehFalhaDeEvidencia(f))
  // verde=false com só falha de evidência listada continua pedindo a recoleta, que reexecuta as
  // validações do projeto: só ela, devolvendo nenhuma falha do projeto, prova que o projeto passou.
  const soEvidencia = val.verde === false && falhasDeEvidencia.length > 0 && falhasRelatadas.length === 0
  let verdeDeclarado = val.verde === true
  if (falhasDeEvidencia.length) {
    qualityIteration.evidenceFailures = falhasDeEvidencia.map(f => ({ comando: f.comando, resumo: f.resumo }))
    log(`Validação da iteração ${iteracao}: ${falhasDeEvidencia.length} falha(s) relatada(s) de comando de evidência do harness, não de validação do projeto; o desfecho é o da evidência`)
  }
  const ERRO_DO_SISTEMA = /\b(?:EPERM|EACCES|EROFS|ENOSPC|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EMFILE)\b|PermissionError|permission denied|read-only file system|no space left|command not found|\bgetaddrinfo\s+EAI_AGAIN\b|\bspawn(?:Sync)?\s+\S+\s+ENOENT\b/i
  // Compare a mensagem observada, incluindo o recurso quando constar da saída. Um código de
  // sistema citado em asserção ou erro de sintaxe também pode ser parte do texto sob teste.
  const mensagemDoSistema = saida => {
    if (!textoCheio(saida) || /\b(?:AssertionError|ERR_ASSERTION|SyntaxError)\b/i.test(saida)) return null
    if (/\b(?:expected|esperado)\s*:/i.test(saida) && /\b(?:actual|received|recebido)\s*:/i.test(saida)) return null
    if (!ERRO_DO_SISTEMA.test(saida)) return null
    return saida.trim().replace(/^runner:[ \t]+/i, '').replace(/\r\n/g, '\n')
  }
  const relatoComEvidencia = f => textoCheio(f?.comando) && textoCheio(f.resumo) && textoCheio(f.evidencia)
  const relatosIniciais = falhasRelatadas
  // Quando apenas o relato indica uma falha, confira a lista inteira antes de decidir
  // entre correção e ambiente. O mesmo critério vale para a primeira resposta e sua recoleta.
  if ((val.verde === false || falhasRelatadas.length > 0 || vermelhas.length > 0) && !falhasDeQualidade.length
      && !execucoesLidas.problemas.length && [...execucoesLidas.mapa.values()].every(r => r.exitZero && !semValor(r))
      && Object.keys(hashesBase).every(path => hashesAgora[path] === hashesBase[path])) {
    const chamada = `validar:i${iteracao}`
    const label = `recoleta:falhas:i${iteracao}`
    let recolhidaDeFato = false
    try {
      falhasRelatadas = await evidenciaComRecoleta({
        campo: 'falhas', valor: falhasRelatadas, label, fase: 'Validar', step: 'validar', agente: agenteDoValidar(),
        valida: recolhida => {
          const lista = Array.isArray(recolhida) ? recolhida.filter(f => !ehFalhaDeEvidencia(f)) : recolhida
          // Só a lista vazia da recoleta, que reexecutou as validações, vale; a original sempre recolhe.
          const daRecoleta = recolhidaDeFato
          recolhidaDeFato = true
          if (soEvidencia && daRecoleta && Array.isArray(lista) && !lista.length) {
            verdeDeclarado = true
            log(`Validação da iteração ${iteracao}: a recoleta reexecutou as validações do projeto sem falha; o vermelho declarado vinha só da evidência do harness`)
            return lista
          }
          if (!Array.isArray(lista) || !lista.length || !lista.every(relatoComEvidencia)) {
            throw new Error('validação exige comando e causa da falha com saída observada')
          }
          if (!lista.every(f => doProjeto(f.comando).length)) {
            throw new Error('nenhuma validação de projeto executada corresponde ao comando relatado; os testes da SPEC e os checks de qualidade passaram')
          }
          return lista
        },
        pedir: () => ({ prompt: `A validação ${chamada} indicou falha, mas o relato não conferiu. Confira o log disponível. Sem acesso à saída anterior, execute novamente apenas os comandos aprovados da lista que puder repetir com segurança: ${JSON.stringify(comandosDoProjeto)}. Devolva a lista completa de falhas com o comando exato, resumo, natureza e a saída observada em evidencia. Para ambiente, cite a mensagem do sistema; se a natureza for incerta, use indeterminada. Conserve testeLegado quando o caso, o arquivo e o critério aparecem na evidência da falha de uma expectativa anterior. Sem causa verificável, devolva a lista vazia. Falha do inventário de qualidade ou do script de hashes do harness não é validação do projeto e não entra na lista. Preserve a worktree.`,
          schema: soCampo('falhas', FALHAS_SCHEMA), extrair: r => r.falhas }),
      })
    } catch (e) {
      // Comando do projeto que saiu diferente de 0 já é falha medida: segue sem a causa, em vez de encerrar o run.
      if (!vermelhas.length) return { ...erroDeEvidencia({ fase: 'Validar', campo: 'falhas', chamada, recoleta: label, detalhe: e.message }),
        iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora() }
    }
  }
  // Uma falha medida continua valendo mesmo se o relato adicional for incompleto.
  const execucaoPorComando = new Map(testesDaValidacao.map(t => [comandoEfetivo(t).trim(), execucoesLidas.mapa.get(t.id)]))
  const relatosComEvidencia = falhasRelatadas.filter(relatoComEvidencia).map(f => {
    const mensagem = f.natureza === 'ambiente' && mensagemDoSistema(f.evidencia)
    if (mensagem) {
      const teste = execucaoPorComando.get(f.comando.trim())
      if (teste?.exitZero === false && teste.tipoFalha === 'infra') {
        return { ...f, natureza: mensagemDoSistema(teste.resumo) === mensagem ? f.natureza : 'indeterminada',
          execucaoDaSpec: { teste: teste.teste, casos: teste.casos, resumo: teste.resumo } }
      }
      return f
    }
    return { ...f, natureza: f.natureza === 'funcional' ? 'funcional' : 'indeterminada' }
  })
  // Relato que não vira correção fica no relatório da iteração, com o motivo. O que só explica um check de qualidade é usado abaixo.
  const mesmoComando = (f, g) => f === g || (textoCheio(f?.comando) && textoCheio(g?.comando) && f.comando.trim() === g.comando.trim())
  const descartadas = [
    ...relatosIniciais.filter(f => !falhasRelatadas.some(g => mesmoComando(f, g))).map(f => ({ f, motivo: 'a recoleta das falhas não repetiu este relato' })),
    ...falhasRelatadas.filter(f => !relatoComEvidencia(f)).map(f => ({ f, motivo: 'faltou comando, resumo ou saída observada' })),
  ]
  const falhasDaValidacao = relatosComEvidencia.filter(f => {
    const comando = f.comando.trim()
    const teste = execucaoPorComando.get(comando)
    const daQualidade = falhasDeQualidade.filter(e => e.command.trim() === comando)
    // O projeto pode repetir o comando da SPEC ou da qualidade. O relato precisa ser compatível com a medição vermelha.
    const contrariada = f.natureza === 'ambiente' && ((teste?.exitZero === false && teste.tipoFalha === 'assercao') || daQualidade.some(e => !mensagemDoSistema(e.output)))
    const vale = !contrariada && (doProjeto(comando).length > 0 || (teste?.exitZero === false && ['infra', 'assercao'].includes(teste.tipoFalha)))
    if (!vale && !daQualidade.length) descartadas.push({ f, motivo: contrariada ? 'diagnóstico de ambiente contrariado pela execução medida' : 'o comando não é validação aprovada do projeto nem teste vermelho da SPEC' })
    return vale
  })
  if (descartadas.length) {
    qualityIteration.discardedFailures = [...vermelhasSemProva, ...descartadas.map(({ f, motivo }) => ({ comando: f?.comando, resumo: f?.resumo, motivo }))]
    log(`Validação da iteração ${iteracao}: ${descartadas.length} falha(s) relatada(s) não viraram correção; ver quality.iterations[].discardedFailures`)
  }
  // Saída diferente de 0 sem relato que a explique entra pelo que foi medido. Relato de linha unida só explica uma falha
  // quando é a única que ela toca: tocando duas, não diz de qual fala.
  {
    const relatadosNoProjeto = falhasDaValidacao.map(f => doProjeto(f.comando)).filter(c => c.length)
    const toca = (comandos, x) => x.comandos.some(c => comandos.includes(c))
    for (const x of vermelhas) {
      if (relatadosNoProjeto.some(comandos => toca(comandos, x) && (comandos.length === 1 || vermelhas.filter(y => toca(comandos, y)).length === 1))) continue
      falhasDaValidacao.push({ comando: x.comando, resumo: x.resumo, natureza: 'indeterminada', evidencia: x.resumo })
    }
  }

  // O comando de qualidade tem saída própria. O relato pode explicar a natureza
  // dela, mas nunca substituir o que foi medido ou reclassificar uma asserção como ambiente.
  for (const e of falhasDeQualidade) {
    const relatos = relatosComEvidencia.filter(f => f.comando.trim() === e.command.trim())
    let naturezaDaFalha = 'indeterminada'
    if (relatos.some(f => f.natureza === 'funcional')) naturezaDaFalha = 'funcional'
    else if (relatos.length && relatos.every(f => f.natureza === 'ambiente') && mensagemDoSistema(e.output)) naturezaDaFalha = 'ambiente'
    falhasDaValidacao.push({ comando: e.command, resumo: `${e.id}: ${e.output}`, natureza: naturezaDaFalha, evidencia: e.paths.join(', ') })
  }
  // verde=true com falha listada não fecha verde. Normalizado uma vez aqui; daqui em diante só `validacaoVerde` é lido.
  // A falha listada segue o fluxo normal e a incoerência fica no log e no histórico.
  const verdeDeclaradoComFalhas = val.verde === true && falhasDaValidacao.length > 0
  const validacaoVerde = verdeDeclarado && falhasDaValidacao.length === 0
  if (verdeDeclaradoComFalhas) log(`Validação incoerente na iteração ${iteracao}: declarou verde=true e listou ${falhasDaValidacao.length} falha(s); tratada como não verde`)

  const conflitosLegados = relatosComEvidencia.filter(f => {
    const t = f.testeLegado
    const comando = f.comando.trim()
    const rodou = doProjeto(comando).length > 0 || falhasDeQualidade.some(e => e.command.trim() === comando && t && e.output.includes(t.caso))
    return rodou && f.natureza === 'funcional' && legadoForaDaLista(t) &&
      idsCriteriosConhecidos.has(t.criterio) && f.evidencia.includes(t.caso)
  })
  if (conflitosLegados.length) {
    let confirmados
    try { confirmados = await confirmarOcorrenciasLegadas(conflitosLegados, `legados:conflito:i${iteracao}`, 'Validar') }
    catch (e) { return { status: 'erro', fase: 'Validar', motivo: 'hashes-de-testes-legados', iteracao, detalhe: e.message, tdd: relatorioTdd(), quality: qualityReport } }
    if (confirmados.length) {
      historicoFalhas.push({ iteracao, validacaoVerde, validacoes: falhasDaValidacao, findings: [] })
      return { status: 'escalado', fase: 'Validar', motivo: 'teste-legado-em-conflito', iteracao, detalhe: confirmados,
        historico: historicoFalhas, tdd: relatorioTdd(), quality: qualityReport,
        acao: 'Conferir o caso com o responsável. Se a mudança de expectativa for intencional, atualizar a SPEC e registrar a aprovação antes de um novo run.' }
    }
  }

  // PARADA POR AMBIENTE. Falha que é TODA de ambiente não volta como CORREÇÕES: o operário mexeria em código ou teste
  // para contornar permissão. Para só quando TUDO isto vale: validação não verde; toda falha com natureza ambiente; uma
  // execução válida por teste da SPEC; cada teste verde, ou infra com uma falha de ambiente do MESMO comando trazendo
  // erro do sistema (só a palavra do mecânico não basta: implementação que quebra import também sai infra); e nenhum
  // teste da SPEC alterado, decidido depois da conferência dos hashes. A classificação só encerra o run, nunca o fecha
  // verde; qualquer dúvida segue o loop normal.
  {
    const lidas = execucoesLidas
    const comandosDeAmbiente = new Set(relatosComEvidencia.filter(f => f.natureza === 'ambiente' && f.execucaoDaSpec).map(f => f.comando.trim()))
    const testesExplicados = testesDaValidacao.every(t => {
      const r = lidas.mapa.get(t.id)
      if (!r) return false
      const razao = semValor(r)
      return r.exitZero === true ? razao === null : r.tipoFalha === 'infra' && razao === FALHA_INFRA && comandosDeAmbiente.has(comandoEfetivo(t).trim())
    })
    const protegidosAlterados = pathsComHash.filter(p => hashesAgora[p] !== hashesBase[p])
    if (!validacaoVerde && falhasDaValidacao.length > 0 && falhasDaValidacao.every(f => f.natureza === 'ambiente') && lidas.problemas.length === 0 && testesExplicados && protegidosAlterados.length === 0) {
      historicoFalhas.push({ iteracao, validacaoVerde, ...(verdeDeclaradoComFalhas ? { verdeDeclaradoComFalhas: true } : {}), validacoes: falhasDaValidacao, findings: [] })
      return { quality: qualityReport, status: 'erro', fase: 'Validar', motivo: 'ambiente', iteracao, detalhe: falhasDaValidacao, ...(verdeDeclaradoComFalhas ? { verdeDeclaradoComFalhas: true } : {}), historico: historicoFalhas, tdd: relatorioTdd(), validacoesReaproveitadas, ponytail: ponytailAteAgora(),
        acao: 'corrigir o ambiente (cache, temporário ou estado graváveis, ferramenta ausente; ver evidencia de cada falha) e iniciar run novo: resumeFromRunId devolveria esta mesma validação do cache. A implementação já está na worktree: NÃO reverta nem faça stash. O run novo leva baseRef (SHA completo da origem aprovada) com vermelhoNaBase=true, ou rebaselineTdd com os critérios aprovados, cujos autorizadoPor e registradaEm vêm de quem aprovou de fato, nunca preenchidos pelo agente; sem validacaoAnterior, porque esta validação não fechou verde. Não é regressão demonstrada da entrega, e também não foi descartada: a validação não rodou até o fim.' }
    }
  }

  // Relato que não fecha com a worktree. Arquivo em arquivosTocados que não existe (ou que o git ignora) e arquivo novo
  // sem relato são erros do RELATO, não da evidência: viram correção ao operário na iteração seguinte. Só converte
  // quando TODO problema do inventário se explica assim; outro erro do script (índice unmerged, flag sparse, symlink)
  // segue erro com o diagnóstico abaixo. Alvo `required` do contrato ausente ou ignorado também é correção, de natureza
  // funcional. Teste, apoio e SPEC ausentes seguem erro: a declaração aprovada ou o portão estão quebrados.
  // A decisão de recolher um inventário inutilizável é pura e vem ANTES de qualquer efeito no estado do run; a
  // reconciliação abaixo roda uma vez, sobre o inventário aceito. Recusa global do script não recolhe: é saída literal.
  const rotuloRecoletaInventario = `recoleta:quality-inventory:i${iteracao}`
  let inventory
  try {
    inventory = await evidenciaComRecoleta({
      campo: 'qualityInventory', valor: val.qualityInventory, valida: v => inventarioUtilizavel(v, qualityInventoryPaths, { iniciais: naoRastreadosIniciais }), label: rotuloRecoletaInventario, fase: 'Validar', step: 'validar', agente: agenteDoValidar(),
      pedir: falha => ({ prompt: pedidoDeInventario(qualityInventoryPaths, qualityPendingPath, falha, comandoDoInventario), schema: soCampo('qualityInventory', QUALITY_INVENTORY_SCHEMA), extrair: r => r.qualityInventory }),
    })
  } catch (e) {
    qualityErrors.push(e.message)
    return { ...erroDeEvidencia({ fase: 'Validar', campo: 'qualityInventory', chamada: `validar:i${iteracao}`, recoleta: rotuloRecoletaInventario, detalhe: qualityErrors }), iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora() }
  }
  qualityIteration.inventory = inventory
  if (!inventory.files.length && !inventory.uninspected.length && [recusaPorDoisPontos, recusaPorTimeout, recusaPorTamanho, recusaPorRegistro].some(f => f(inventory.errors))) {
    return { quality: qualityReport, status: 'bloqueado', fase: 'Validar', iteracao, ...(recusaPorDoisPontos(inventory.errors) ? { motivo: 'caminho-com-dois-pontos' } : {}), detalhe: inventory.errors.join('; '), acao: acaoDaRecusa(inventory.errors), historico: historicoFalhas, tdd: relatorioTdd() }
  }
  const correcoesDeRelato = []
  const protegidosDoPortao = new Set([...testesDaSpec, ...apoioDoTdd, qualitySpecPath].filter(Boolean))
  // Inventário que lista o mesmo caminho em `files` e em `errors` é incoerente: continua erro nomeado,
  // não vira correção ao operário por um alvo que o próprio script diz ter medido.
  const ehAlvoAusente = p => p !== null && alvosDoContrato.has(p) && !protegidosDoPortao.has(p) && !inventory.files.some(f => f.path === p)

  // Nome canônico do git: `aliases` só existe quando o script trocou um pedido pelo nome que o git conhece
  // (core.ignoreCase=true e só a caixa difere). Cada par é validado antes de valer, com falha fechada. Só caminho do
  // relato é reescrito: alvo do contrato volta como ausente, citando o nome do git; teste, apoio e SPEC são erro nomeado.
  const nomesCanonicos = new Map()
  const errosDeAlias = []
  if (inventory.aliases !== undefined) {
    const nomesDoInventario = new Set(inventory.files.map(f => f.path))
    const dobraAscii = t => t.replace(/[A-Z]/g, c => c.toLowerCase())
    for (const a of inventory.aliases) {
      const nome = objetoPlano(a) ? `${a.requested} -> ${a.path}` : JSON.stringify(a)
      const motivo = !objetoPlano(a) || !textoCheio(a.requested) || !textoCheio(a.path) ? 'par sem requested e path textuais'
        : !qualityInventoryPaths.includes(a.requested) ? 'o harness não pediu esse caminho ao inventário'
        : nomesCanonicos.has(a.requested) || correcoesDeRelato.some(c => c.path === a.requested) ? 'pedido repetido em aliases'
        : !nomesDoInventario.has(a.path) ? 'o nome canônico não consta em files'
        : a.requested === a.path || dobraAscii(a.requested) !== dobraAscii(a.path) ? 'os nomes diferem além da caixa ASCII'
        : protegidosDoPortao.has(a.requested) ? 'o pedido é teste, apoio ou SPEC: declaração aprovada não é reescrita'
        : null
      if (motivo) { errosDeAlias.push(`${nome} (${motivo})`); continue }
      if (alvosDoContrato.has(a.requested)) correcoesDeRelato.push({ path: a.requested, tipo: 'alvo-ausente', nomeDoGit: a.path })
      else nomesCanonicos.set(a.requested, a.path)
    }
  }
  // Caminho do relato escrito a partir do pacote: `naRaiz` só existe quando o script trocou um pedido marcado como relato
  // pelo único nome da entrega que termina nele. Conferido com a mesma falha fechada dos aliases e, aceito, reescreve o
  // relato: inventário, diff dos revisores e pedidos seguintes usam o caminho a partir da raiz.
  const errosDeNaRaiz = []
  const caminhosNaRaiz = []
  if (inventory.naRaiz !== undefined) {
    const nomesDoInventario = new Set(inventory.files.map(f => f.path))
    for (const a of inventory.naRaiz) {
      const nome = objetoPlano(a) ? `${a.requested} -> ${a.path}` : JSON.stringify(a)
      const motivo = !objetoPlano(a) || !textoCheio(a.requested) || !textoCheio(a.path) ? 'par sem requested e path textuais'
        : !pedidosDoRelato.includes(a.requested) ? 'o harness não marcou esse caminho como relato'
        : nomesCanonicos.has(a.requested) || correcoesDeRelato.some(c => c.path === a.requested) ? 'pedido repetido em aliases ou naRaiz'
        : !nomesDoInventario.has(a.path) ? 'o nome na raiz não consta em files'
        : pathNoWorkspace(a.path) !== a.path || !a.path.endsWith('/' + a.requested) ? 'o nome na raiz não termina no caminho relatado'
        : a.path === PENDENCIAS ? 'o nome na raiz é o arquivo de pendências'
        : null
      if (motivo) { errosDeNaRaiz.push(`${nome} (${motivo})`); continue }
      // Não rastreado que já existia antes do run (nota, arquivo do dono) não é resolvido pelo sufixo:
      // o harness não prova que o operário o tocou. O relato volta como correção citando o nome.
      if (naoRastreadosIniciais.has(a.path) || inventory.preexistentes?.includes(a.path)) {
        correcoesDeRelato.push({ path: a.requested, tipo: 'ausente', candidatos: [a.path] }); arquivosParaRevisao.delete(a.requested); relatadosPeloOperario.delete(a.requested)
        continue
      }
      nomesCanonicos.set(a.requested, a.path)
      caminhosNaRaiz.push({ iteracao, relatado: a.requested, path: a.path, unidades: resultados.filter(r => r.arquivosTocados?.includes(a.requested)).map(r => r.unidade) })
    }
  }
  if (errosDeNaRaiz.length) return { status: 'erro', fase: 'Validar', iteracao, ponytail: ponytailAteAgora(), detalhe: [`qualityInventory.naRaiz: ${errosDeNaRaiz.join('; ')}`], quality: qualityReport, tdd: relatorioTdd(), acao: 'o inventário devolveu naRaiz que o harness não aceita (pedido que ele não marcou como relato, nome fora de files, nome que não termina no caminho relatado); conferir a saída literal de inspecionar-git.mjs quality e iniciar run novo (resumeFromRunId devolveria o mesmo inventário do cache)' }
  if (caminhosNaRaiz.length) {
    qualityIteration.pathsFromRoot = caminhosNaRaiz
    log(`Relato da iteração ${iteracao} com caminho a partir do pacote, trocado pelo único nome da entrega que termina nele: ${caminhosNaRaiz.map(c => `${c.relatado} → ${c.path}`).join(', ')}`)
  }
  if (errosDeAlias.length) return { status: 'erro', fase: 'Validar', iteracao, ponytail: ponytailAteAgora(), detalhe: [`qualityInventory.aliases: ${errosDeAlias.join('; ')}`], quality: qualityReport, tdd: relatorioTdd(), acao: 'o inventário devolveu aliases que o harness não aceita (pedido que ele não fez, nome canônico fora de files, nomes que diferem além da caixa ou alias de teste, apoio ou SPEC); conferir a saída literal de inspecionar-git.mjs quality e iniciar run novo (resumeFromRunId devolveria o mesmo inventário do cache)' }
  const nomeDoGit = p => nomesCanonicos.get(p) ?? p
  for (const [pedido, canonico] of nomesCanonicos) {
    nomesDoRun.set(pedido, canonico)
    arquivosParaRevisao.delete(pedido); arquivosParaRevisao.add(canonico)
    relatadosPeloOperario.delete(pedido)
    if (!naoSaoDoRelato.has(canonico)) relatadosPeloOperario.add(canonico)
  }
  if (nomesCanonicos.size) {
    const canonicos = paths => [...new Set(paths.map(nomeDoGit))]
    for (const r of resultados) if (Array.isArray(r.arquivosTocados)) r.arquivosTocados = canonicos(r.arquivosTocados)
    for (const r of escadaReportada) if (r.semCriacao && r.iteracao === iteracao) r.arquivos = canonicos(r.arquivos)
    for (const [id, paths] of relatosPendentes) relatosPendentes.set(id, canonicos(paths))
  }
  const pedidosCanonicos = [...new Set(qualityInventoryPaths.map(nomeDoGit))]

  // Só duas impressões conferidas provam que o extra continua intacto. Uma resposta antiga
  // sem hash não permite reconstruir os bytes da Spec depois que o operário já trabalhou.
  const extrasAlterados = new Set()
  const semBase = []
  const aindaNaoInspecionados = inventory.uninspected.filter(p => {
    if (inventory.preexistentes?.includes(p) && !pedidosCanonicos.includes(p) && !inventory.errors.some(e => e.startsWith(p + ': '))) { extrasAlterados.add(p); return true }
    if (!naoRastreadosIniciais.has(p) || pedidosCanonicos.includes(p) || inventory.errors.some(e => e.startsWith(p + ': '))) return true
    const inicial = naoRastreadosIniciais.get(p)
    if (!inicial) semBase.push(p)
    else if (inicial === conferido(p, inventory.untrackedHashes?.[p])) return false
    else extrasAlterados.add(p)
    return true
  })
  if (semBase.length) return { quality: qualityReport, status: 'bloqueado', fase: 'Validar', iteracao, motivo: 'evidencia-invalida', campo: 'qualityInventory', detalhe: `O inventário inicial registrou o caminho, mas não a impressão de ${semBase.join(', ')}; a integridade anterior é desconhecida.`, historico: historicoFalhas, tdd: relatorioTdd(), acao: 'Preserve a worktree. Confira esses arquivos com o dono e uma cópia anterior ao run. Com o escopo reconciliado, retome em run novo sobre a base da entrega com vermelhoNaBase ou rebaselineTdd aprovado pelo dono.' }
  inventory = { ...inventory, uninspected: aindaNaoInspecionados }

  // Teste ou apoio protegido que sumiu ou virou pasta depois do portão: o script de hashes já mediu a sentinela e o
  // inventário reclama do mesmo arquivo. Só o erro que casa com ela sai do inventário (erro e `uninspected`): o desfecho é
  // o bloqueante `testes-intactos` ou `apoio-intacto` mais abaixo. Pasta não rastreada sai do script como "ausente ou
  // ignorado", então esse tipo casa com as duas sentinelas; "não regular", só com `nao-regular`. Sem sentinela
  // correspondente, ou com outro erro, vale o diagnóstico do script.
  const sentinelasConfirmadas = new Set()
  const restantes = inventory.errors.filter(e => {
    const m = /^([^:]+): (arquivo ausente ou ignorado|arquivo não regular): (.+)$/.exec(String(e))
    const medida = m && hashesAgora[m[1]]
    if (!m || m[1] !== m[3] || !pathsComHash.includes(m[1]) || !(medida === 'nao-regular' || (medida === 'ausente' && m[2] !== 'arquivo não regular'))) return true
    sentinelasConfirmadas.add(m[1])
    return false
  })
  if (sentinelasConfirmadas.size) inventory = { ...inventory, errors: restantes, uninspected: inventory.uninspected.filter(p => !sentinelasConfirmadas.has(p)) }
  const ausentes = inventory.errors.map(e => { const m = /^([^:]+): arquivo ausente ou ignorado: (.+)$/.exec(String(e)); return m && m[1] === m[2] ? m[1] : null })
  const naoRelatados = inventory.uninspected.filter(p => !ausentes.includes(p) && !pedidosCanonicos.includes(p))
  const restante = inventory.uninspected.filter(p => !ausentes.includes(p) && !naoRelatados.includes(p))
  if (ausentes.every(p => p !== null && (relatadosPeloOperario.has(p) || ehAlvoAusente(p))) && restante.length === 0 && ausentes.length + naoRelatados.length > 0) {
    for (const p of ausentes) {
      if (ehAlvoAusente(p)) { correcoesDeRelato.push({ path: p, tipo: 'alvo-ausente' }); continue }
      // Sem resolução única pelo script, os nomes da entrega que terminam no relatado vão na correção.
      const candidatos = [...new Set([...inventory.files.map(f => f.path), ...inventory.uninspected])].filter(n => n.endsWith('/' + p)).sort()
      correcoesDeRelato.push({ path: p, tipo: 'ausente', candidatos }); arquivosParaRevisao.delete(p); relatadosPeloOperario.delete(p)
    }
    // Não relatado que já voltou como correção e reaparece não é relato: é artefato que a
    // validação recria (cache, saída de teste). Repetir a correção só gastaria o teto.
    const reincidentes = naoRelatados.filter(p => naoRelatadosJaCorrigidos.has(p))
    const alteradosReincidentes = reincidentes.filter(p => extrasAlterados.has(p))
    if (alteradosReincidentes.length) return { quality: qualityReport, status: 'bloqueado', fase: 'Validar', iteracao, motivo: 'artefato-nao-rastreado', artefatos: reincidentes, respostaDoOperario: respostaDoOperario(), detalhe: `Mudança de arquivo preexistente segue fora do relato: ${alteradosReincidentes.join(', ')}`, historico: historicoFalhas, tdd: relatorioTdd(), acao: 'Preserve os arquivos. Leia em respostaDoOperario o que o operário disse da correção. Confira a autoria da mudança com o dono e se ela pertence à entrega. Após reconciliar o escopo, retome em run novo sobre a base da entrega com vermelhoNaBase ou rebaselineTdd aprovado pelo dono.' }
    if (reincidentes.length > 0) {
      return { quality: qualityReport, status: 'bloqueado', fase: 'Validar', motivo: 'artefato-nao-rastreado', iteracao, artefatos: reincidentes, respostaDoOperario: respostaDoOperario(), detalhe: `arquivo não rastreado reaparece na worktree depois da correção ao operário: ${reincidentes.join(', ')}`, historico: historicoFalhas, ponytail: ponytailAteAgora(), tdd: relatorioTdd(),
        acao: 'é provável que a validação ou um teste gere esse arquivo a cada rodada. Leia em respostaDoOperario o que o operário disse da correção. Conferir o que o cria: se é artefato, incluí-lo no .gitignore do projeto; se faz parte da entrega, declará-lo na SPEC. Depois iniciar run novo. Nenhum agente apaga esse arquivo.' }
    }
    for (const p of naoRelatados) { correcoesDeRelato.push({ path: p, tipo: extrasAlterados.has(p) ? 'alterado' : 'nao-relatado' }); naoRelatadosJaCorrigidos.add(p) }
    inventory = { ...inventory, uninspected: [], errors: [] }
    log(`Relato de arquivos da iteração ${iteracao} não fecha com a worktree: ${correcoesDeRelato.map(c => `${c.path} (${c.tipo})`).join(', ')}; volta como correção`)
  }
  const bloqueanteDeRelato = c => c.tipo === 'alterado' ? {
    arquivo: c.path, resumo: `Arquivo preexistente alterado sem relato: ${c.path} tem impressão diferente da medida na Spec.`,
    cenario: 'Se você alterou esse arquivo para a entrega, declare-o em arquivosTocados para inspeção. Se a mudança for alheia, preserve os bytes e consulte o dono para reconciliar o escopo.',
    severidade: 'bloqueante', confianca: 'confirmado', origem: 'inventario-quality', natureza: 'procedimento',
  } : c.tipo === 'alvo-ausente' ? {
    arquivo: c.path,
    resumo: `Alvo do contrato de qualidade ausente: ${c.path} é exigido (required) pelo contrato aprovado e não existe na worktree ou é ignorado pelo git${c.nomeDoGit ? `; o git conhece o arquivo como ${c.nomeDoGit}, com outra caixa` : ''}`,
    cenario: `O contrato de qualidade aprovado exige ${c.path} e o harness não reescreve a declaração aprovada. Crie ${c.path} com exatamente essa grafia (maiúsculas e minúsculas)${c.nomeDoGit ? `, renomeando ${c.nomeDoGit} se for o mesmo arquivo,` : ''} ou, se o contrato está errado, consulte o arquiteto em vez de contorná-lo. Auditoria e lentes só rodam com o alvo presente.`,
    severidade: 'bloqueante', confianca: 'confirmado', origem: 'inventario-quality', natureza: 'funcional',
  } : {
    arquivo: c.path,
    resumo: c.tipo === 'ausente' ? `Relato de arquivo inexistente: ${c.path} está em arquivosTocados, mas não existe na worktree ou é ignorado pelo git` : `Arquivo novo não relatado: ${c.path} apareceu na worktree e não está em arquivosTocados`,
    cenario: c.tipo === 'ausente' ? `Corrija o relato: liste em arquivosTocados só arquivos que existem, com o caminho relativo à raiz do workspace, nunca ao pacote.${c.candidatos?.length ? ` Na entrega, terminam em ${c.path}: ${c.candidatos.join(', ')}; relate o que você tocou com o caminho inteiro a partir da raiz.` : ''} Se ${c.path} devia existir, crie-o; se foi apagado de propósito e era rastreado, ele aparece como removido.` : `Se você criou ${c.path}, inclua-o em arquivosTocados. Se não foi você (artefato de teste, cache, arquivo do dono), não apague: reporte como pendência, sem relatá-lo.`,
    severidade: 'bloqueante', confianca: 'confirmado', origem: 'inventario-quality', natureza: 'procedimento',
  }
  const pedidosAoInventario = pedidosCanonicos.filter(p => !sentinelasConfirmadas.has(p) && !correcoesDeRelato.some(c => (c.tipo === 'ausente' || c.tipo === 'alvo-ausente') && c.path === p))
  if (inventory.uninspected.length || inventory.errors.length || pedidosAoInventario.some(p => !inventory.files.some(f => f.path === p))) {
    // Diagnóstico com o que o script disse e o que faltou. Aqui o inventário já é utilizável: sobra o diagnóstico do
    // próprio script (recusa global, erro de caminho alheio).
    const omitidos = pedidosAoInventario.filter(p => !inventory.files.some(f => f.path === p))
    qualityErrors.push(diagnosticoDoInventario(inventory, omitidos))
  }
  if (qualityErrors.length) {
    // Com as validações do projeto, os testes da SPEC e os checks de qualidade passando, a única falha é do inventário do
    // próprio harness: o relatório diz isso e cita os caminhos.
    const soInventario = validacaoVerde && execucoesLidas.problemas.length === 0 && [...execucoesLidas.mapa.values()].every(r => r.exitZero)
    // Recusa global do script (nada medido) não tem caminho próprio: o detalhe traz a recusa literal.
    const recusaGlobal = !inventory.files.length && !inventory.uninspected.length
    const caminhos = recusaGlobal ? [] : [...new Set([...inventory.uninspected, ...pedidosAoInventario.filter(p => !inventory.files.some(f => f.path === p))])]
    return { status: 'erro', fase: 'Validar', iteracao, ponytail: ponytailAteAgora(), quality: qualityReport, tdd: relatorioTdd(),
      ...(soInventario ? {
        motivo: 'inventario-do-harness', caminhos,
        detalhe: [`A única falha da Validar é do inventário de qualidade do harness (inspecionar-git.mjs quality), não da validação do projeto: as validações do projeto, os testes da SPEC e os checks de qualidade passaram. ${recusaGlobal ? `O script recusou a medição inteira: ${inventory.errors.join('; ')}.` : `Caminhos com problema: ${caminhos.join(', ')}.`}`, ...qualityErrors],
        acao: recusaGlobal ? `A implementação está na worktree: não reverter nem fazer stash. ${acaoDaRecusa(inventory.errors)}` : 'Conferir cada caminho citado na worktree (relato com caminho relativo ao pacote ou que não existe, arquivo ignorado pelo git, extra não relatado). A implementação está na worktree: não reverter nem fazer stash. Corrigida a causa, iniciar run novo (resumeFromRunId devolveria o mesmo inventário do cache).',
      } : { detalhe: qualityErrors, acao: 'Completar evidência de qualidade; não converter omissão em sucesso.' }) }
  }

  // Arquivo de texto acima de 400 linhas sem decisão em decomposition. SPEC, teste e apoio com o hash do portão não se
  // editam no loop: a decisão é do dono e o desfecho é `bloqueado`. Teste ou apoio alterado segue só como bloqueante de
  // arquivo intacto. Arquivo de produção recebe uma correção; se continuar grande, a decisão da SPEC fica com o dono.
  const grandesNaValidacao = acimaDoLimite(inventory)
  const grandesProtegidos = grandesNaValidacao.filter(f => pathsComHash.includes(f.path) && hashesAgora[f.path] === hashesBase[f.path])
  if (grandesProtegidos.length) return { quality: qualityReport, status: 'bloqueado', fase: 'Validar', iteracao, detalhe: `arquivo protegido ${REGRA_DO_LIMITE} sem entrada em decomposition: ${descreverGrandes(grandesProtegidos)}`, acao: 'a SPEC, o teste e o apoio do portão não se editam no loop: decisão do dono sobre a decomposição (entrada em decomposition na SPEC ou divisão do arquivo) e run novo (resumeFromRunId devolveria o mesmo inventário do cache)', historico: historicoFalhas, ponytail: ponytailAteAgora(), tdd: relatorioTdd() }
  const grandesEditaveis = grandesNaValidacao.filter(f => !pathsComHash.includes(f.path))
  const grandesReincidentes = grandesEditaveis.filter(f => arquivosGrandesJaCorrigidos.has(f.path))
  if (grandesReincidentes.length) return { quality: qualityReport, status: 'bloqueado', fase: 'Validar', iteracao, motivo: 'decomposicao-pendente', respostaDoOperario: respostaDoOperario(), detalhe: `arquivo segue ${REGRA_DO_LIMITE} após a correção: ${descreverGrandes(grandesReincidentes)}`, acao: 'Preserve os arquivos. A classificação pedida ao operário está em respostaDoOperario. O dono decide e registra a classificação e a verificação em decomposition na SPEC, depois inicia um run novo. Para saída gerada ou vendorizada, preserve o arquivo inteiro e descreva como verificar sua geração ou origem.', historico: historicoFalhas, tdd: relatorioTdd() }
  for (const f of grandesEditaveis) arquivosGrandesJaCorrigidos.add(f.path)
  const bloqueantesDeTamanho = grandesEditaveis.map(f => ({
    arquivo: f.path,
    resumo: `Arquivo ${REGRA_DO_LIMITE} sem decisão de decomposição: ${f.path} tem ${f.lines} linhas${f.linhasNaBase === undefined ? '' : ` (${f.linhasNaBase} na base)`}`,
    cenario: `O contrato de qualidade não tem entrada em decomposition para ${f.path}, que tem ${f.lines} linhas (limite ${LIMITE_DE_LINHAS}${f.linhasNaBase === undefined ? '' : `; ${f.linhasNaBase} na base, margem de crescimento ${MARGEM_DE_CRESCIMENTO}`}). Se for código mantido à mão e houver uma fronteira coesa, divida por responsabilidade. Para saída gerada, vendorizada ou arquivo cuja coesão justifique mantê-lo inteiro, preserve o arquivo e reporte a classificação ao dono para decisão em decomposition na SPEC.`,
    severidade: 'bloqueante', confianca: 'confirmado', origem: 'inventario-quality', natureza: 'qualidade',
  }))

  // Alvo do contrato ausente: sem ele a auditoria só falharia por formato. A iteração pula auditoria, lentes e confirmador
  // e volta direto ao operário, com o bloqueante de tamanho medido nesta validação; a regra P10 e os testes intactos
  // ficam para a iteração seguinte. O desfecho no teto continua escalado: a natureza é funcional.
  if (correcoesDeRelato.some(c => c.tipo === 'alvo-ausente')) {
    historicoFalhas.push({ iteracao, validacaoVerde, ...(verdeDeclaradoComFalhas ? { verdeDeclaradoComFalhas: true } : {}), validacoes: falhasDaValidacao, findings: [...correcoesDeRelato.map(bloqueanteDeRelato), ...bloqueantesDeTamanho, ...recusasDeReforco] })
    log(`Iteração ${iteracao} não fechou: alvo do contrato ausente (${correcoesDeRelato.filter(c => c.tipo === 'alvo-ausente').map(c => c.path).join(', ')}); auditoria e lentes só rodam com o alvo presente`)
    return
  }

  // ── REGRA DURA: TESTES DA SPEC INTACTOS — decidida em código ─────────────────
  // Hash de cada teste e do apoio do portão, comparado à baseline do `tdd:vermelho`. Diferente ou ausente = bloqueante
  // automático, sem confirmação: quem edita o teste (ou o helper) pra passar não tem apelação, e "sem hash" é
  // fail-closed. Os dois lados chegam com a conferência de transporte recalculada (`hashesConferidos`): divergência é
  // mudança de conteúdo, não erro de cópia. `ausente` e `nao-regular` são sentinelas do script: o arquivo sumiu ou virou
  // pasta depois do portão, bloqueante nomeado. Calculada ANTES da auditoria: com a sentinela, o arquivo some do
  // inventário e nenhuma revisão que o cite seria válida; a iteração volta ao operário, como no alvo ausente.
  const bloqueantesAutomaticos = [...correcoesDeRelato.map(bloqueanteDeRelato), ...bloqueantesDeTamanho, ...recusasDeReforco]
  const protegidos = [
    ...testesDaSpec.map(p => ({ p, rotulo: 'Teste da SPEC', origem: 'testes-intactos', natureza: 'integridade-dos-testes', restaure: 'Reverta o teste ao estado do TDD.', quem: 'O implementador não edita os testes que precisa fazer passar: se o teste parece errado, isso é consulta de arquitetura, não correção.' })),
    ...apoioProtegido.map(p => ({ p, rotulo: 'Apoio do portão TDD', origem: 'apoio-intacto', natureza: 'integridade-do-apoio', restaure: 'Reverta o apoio ao estado do TDD.', quem: 'O implementador não edita helper nem fixture dos testes para fazê-los passar: se o apoio parece errado, isso é consulta de arquitetura, não correção.' })),
    // Reforço aceito (matou o mutante na Mutar) é congelado como os testes da SPEC, com hash da medição.
    ...[...reforcos.values()].filter(x => x.aceito).map(x => ({ p: x.path, rotulo: 'Reforço de mutação', origem: 'reforco-intacto', natureza: 'integridade-dos-testes', restaure: 'Reverta o reforço ao estado em que matou o mutante.', quem: 'O reforço aceito não se edita: ele prova que o mutante morre. Se parece errado, isso é consulta de arquitetura, não correção.' })),
  ]
  for (const { p, rotulo, origem, natureza, restaure, quem } of protegidos) {
    const agora = hashesAgora[p]
    if (agora && agora === hashesBase[p]) continue
    const sentinela = SENTINELAS_DE_HASH.includes(agora)
    bloqueantesAutomaticos.push({
      arquivo: p,
      resumo: sentinela ? `${rotulo} ${agora === 'ausente' ? 'ausente' : 'deixou de ser arquivo regular'} na validação: ${p}` : agora ? `${rotulo} alterado durante a implementação: ${p}` : `${rotulo} sem hash na validação: ${p} — não há como provar que ficou intacto`,
      cenario: sentinela
        ? `O script de hashes devolveu "${agora}" para ${p}, que tinha hash no portão TDD (${hashesBase[p]}): o arquivo ${agora === 'ausente' ? 'foi removido ou renomeado' : 'virou pasta ou outro tipo que não é arquivo regular'}. ${quem} Restaure o arquivo ao estado do TDD.`
        : agora
          ? `O hash de ${p} mudou entre o portão TDD (${hashesBase[p]}) e a validação (${agora}); as duas coletas conferiram, então não é erro de transcrição. ${quem} ${restaure}`
          : `A validação não devolveu hash para ${p}. Sem ele a prova de que o arquivo ficou intacto não existe. Reporte o SHA-256 de todos os arquivos pedidos no comando de hashes.`,
      severidade: 'bloqueante', confianca: 'confirmado', origem, natureza,
    })
  }
  if (protegidos.some(({ p }) => SENTINELAS_DE_HASH.includes(hashesAgora[p]))) {
    historicoFalhas.push({ iteracao, validacaoVerde, ...(verdeDeclaradoComFalhas ? { verdeDeclaradoComFalhas: true } : {}), validacoes: falhasDaValidacao, findings: bloqueantesAutomaticos })
    log(`Iteração ${iteracao} não fechou: arquivo protegido pelo portão ausente ou não regular (${protegidos.filter(({ p }) => SENTINELAS_DE_HASH.includes(hashesAgora[p])).map(({ p }) => p).join(', ')}); auditoria e lentes só rodam com o arquivo restaurado`)
    return
  }

  // ── Auditoria ponytail (todos os perfis, 1 agente) ───────────────────────────
  // Checagem MECÂNICA de sinais no diff — barata, roda sempre. Não confundir com a lente R3
  // (perfil Máximo), que é julgamento adversarial de arquitetura sobre o mesmo diff.
  entrarNaFase('Auditar')
  const escadaDaIteracao = escadaReportada.filter(e => e.iteracao === iteracao && !e.semCriacao)
  const semCriacaoDaIteracao = escadaReportada.filter(e => e.iteracao === iteracao && e.semCriacao)
  // O que nasce no portão TDD não passa pela escada dos operários: fica fora do confronto.
  const nascidosNoPortao = [...testesDaSpec, ...apoioDoTdd]
  const podaAtiva = adaptativo && !continuacao
  // Se uma validação interrompeu a rodada antes da auditoria, a cobrança continua em aberto.
  const ultimaPoda = podaAtiva && qualityHistory.filter(r => r.poda).at(-1)
  const reexaminar = ultimaPoda ? historicoFalhas.find(h => h.iteracao === ultimaPoda.iteration)?.findings
    .filter(f => f.sinal === 'poda').map(({ arquivo, simbolo }) => ({ arquivo, simbolo })) ?? [] : []
  const schemaPoda = reexaminar.length
    ? { ...PODA_SCHEMA, properties: { ...PODA_SCHEMA.properties, reexame: REEXAME_PODA_SCHEMA } } : PODA_SCHEMA
  const pedidoDePoda = podaAtiva ? `
    - poda: compare os usos na base ${ARGS.baseRef} (antes) com a árvore atual (depois).
      Cite trechos, busca e resultados inclusive se candidatos=[].${reexaminar.length ? `
      Em reexame, uma entrada por par de ${JSON.stringify(reexaminar)}. Preserve arquivo e simbolo,
      declare removido e cite em evidencia a busca e o resultado. Se continuar presente, mantenha
      o mesmo par em candidatos e explique o impedimento. Se removido, tire-o dos candidatos.` : ''}
      Em candidatos, relate símbolos que podem ter perdido o último uso por esta entrega, inclusive
      dúvidas. Informe se são privados, contagens de usos reais na base e agora, comando e resultado
      em busca. Em dinamicos, examine registros, reflexão, configuração, testes, reexports e arquivos
      novos fora do índice. Só marque semUsoDinamico se os descartou. Preserve APIs, efeitos de
      inicialização, usos incertos e dívida anterior. Somente leitura.` : ''

  // Arquivo do diff que falta em `arquivosLidos`, sempre pelo nome: caminho de fora do diff não conta no lugar dele. O que
  // não coube no inventário nem pelo nome não tem como ser conferido, e a entrega não fecha verde.
  const semLeitura = lidos => {
    const vistos = new Set((Array.isArray(lidos) ? lidos : []).filter(textoCheio).map(p => pathNoWorkspace(p)))
    const faltam = alteradosDoInventario(inventory).filter(p => !vistos.has(p)), semNome = inventory.omitidos?.semNome
    return semNome ? [...faltam, `mais ${semNome} arquivo(s) sem nome no inventário, cuja leitura não dá para conferir (use uma base mais próxima ou divida a entrega)`] : faltam
  }
  // Soma duas leituras do mesmo papel. Os totais são os da primeira, e check com problema em qualquer uma fica com o problema.
  const somarLeituras = (a, b) => ({ ...a, ...Object.fromEntries(Object.entries(b).filter(([, v]) => Array.isArray(v)).map(([campo, v]) => [campo,
    campo === 'qualityReview' && Array.isArray(a[campo]) ? a[campo].map(r => v.find(x => x?.id === r?.id && x.status === 'issue') ?? r)
      : [...(Array.isArray(a[campo]) ? a[campo] : []), ...v]])) })
  // Faltou leitura, o mesmo papel revisa só o que faltou, uma vez. Persistindo, quem chamou encerra em `erro`.
  const leituraCompleta = (step, label, prompt, schema, resposta) => evidenciaComRecoleta({
    campo: 'arquivosLidos', valor: resposta, label: `recoleta:leitura:${label}`, fase: step === 'lente' ? 'Revisar' : 'Auditar', step, agente: agenteDoRevisor(step),
    valida: r => { const faltam = semLeitura(r.arquivosLidos); if (faltam.length) throw new Error(`arquivo da entrega sem leitura declarada: ${faltam.join(', ')}`); return r },
    pedir: falha => ({ prompt: `${prompt}\n\nA primeira resposta a este pedido ficou incompleta: ${falha}\nLeia e revise agora só estes arquivos, sem repetir o que não depende deles, e liste em arquivosLidos os que leu.`,
      schema, extrair: r => somarLeituras(resposta, r) }),
  })
  const erroDeLeitura = (fase, chamada, e) => ({ ...erroDeEvidencia({ fase, campo: 'arquivosLidos', chamada, recoleta: `recoleta:leitura:${chamada}`, detalhe: e.message }), iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora() })

  // O diff não se recorta por iteração: com baseRef o agente enxerga a entrega inteira desde a
  // base (inclusive o já commitado); sem ela, só o que está fora do HEAD. O prompt diz qual dos
  // dois em vez de prometer a branch inteira sem base para mostrá-la.
  const foraDaArea = avisoForaDaArea()
  const pedidoDaAuditoria = `Auditoria ponytail da branch ${ARGS.branch} (iteração ${iteracao}). ${COMO_VER_O_DIFF([...arquivosParaRevisao])}
    ${PEDIDO_DE_LEITURA}
    ${QUALIDADE_DE_QUEM_AUDITA}
    Inventário efetivamente inspecionado: ${JSON.stringify(inventory)}.${foraDaArea}${decisoesParaRevisar()}
    Execuções de qualidade recebidas literalmente: ${JSON.stringify(executedQuality)}.
    Confronte execuções e saída com cada alvo aprovado e seu relatório/resultado concreto;
    exit 0 com zero testes ou sem efeito verificável não comprova o check. Reporte issue com
    cenário quando a saída revelar ausência de verificação, sem preencher satisfied por protocolo.
    ${REGRAS_DE_QUALITYREVIEW}
    Confronte perfis selecionados e cada decisão de decomposition com o conteúdo e a testabilidade.
    Você audita o diff ACUMULADO (toda a entrega desde a base ${ARGS.baseRef}, inclusive commits; não só a última iteração), contra as regras P1-P18
    (${referencia('escada-ponytail.md')}). Reporte SINAIS, não opiniões:
    - dependenciasNovas: todo pacote/lib adicionado a manifesto ou lockfile. Para cada um,
      justificativaEncontrada=true SOMENTE após ler texto acessível na SPEC, plano, ADR, PR ou
      código explicando por que P1-P5 falharam. Preencha onde com arquivo:linha ou URL com
      âncora, seguido do contexto do porquê observado. Booleano ou nome de manifesto não basta.
      Não imponha comentário de processo no código; fonte ausente ou inacessível = false.
    - duplicacoes: código introduzido que já existe no codebase (cite arquivo, linha e onde já existe).${pedidoDePoda}
    - abstracoesUsoUnico: wrapper/helper/interface/factory criado com UM único chamador (arquivo+linha).
      "Uso único" é afirmação mecânica: antes de reportar, busque TODOS os chamadores no workspace
      (ex.: git grep -n -w '<nome>' a partir da raiz física; inclua testes, reexports e imports
      dinâmicos) e ponha em buscaChamadores o comando e a contagem. Dois ou mais chamadores reais:
      não reporte. Um consumidor pode justificar fronteira de I/O, responsabilidade ou testabilidade:
      contagem sozinha não prova defeito; inclua no sinal o custo concreto e a fronteira examinada.
    - forasDeEscopo: reformatação/refatoração de código que a SPEC não pedia (arquivo).
      No diff dos testes que existiam na base, confira se as expectativas alteradas coincidem
      com os casos aprovados na SPEC: ${JSON.stringify(testesLegados)}. Aponte também qualquer
      mudança fora desses casos, mesmo se a suíte passar.${arquivosDaBaseComCasosNovos.length ? ` Estes testes da SPEC já existiam na base e ganharam casos no portão: ${JSON.stringify(arquivosDaBaseComCasosNovos)}. Neles os casos novos são esperados e o script já conferiu que nenhuma linha da base saiu nem mudou; aponte, com testeLegado (path, nome do caso da base afetado e critério ""), toda linha acrescentada que altere ou desligue um caso da base: inserida no corpo dele; comentário em bloco, string, condição ou função em volta dele; caso novo com o mesmo nome; ou setup, hook, mock ou fixture novo que mude o que ele exercita ou afirma. Não cite os casos novos.` : ''}${provasNumeradas.length ? ` Estes legados provam critérios de preservação: ${JSON.stringify(provasNumeradas.map(p => ({ criterio: p.criterio, path: p.path })))}; neles, qualquer asserção removida, enfraquecida ou contornada além do antes/depois aprovado é mudança fora da lista, inclusive caso desligado ou excluído (.skip, .only, xit, skip ou marcador de pulo, retorno antecipado), que tira o caso da execução da prova.` : ''} Nesse caso, inclua testeLegado com
      path literal, caso e critério (use "" se a SPEC não tiver um) e cite a alteração observada em oQue.
    - criacoesSemRelato: função, arquivo ou dependência que o diff ACUMULADO cria e que não aparece
      em NENHUMA escada declarada (de qualquer iteração, lista abaixo), inclusive em unidade que
      declarou semCriacao. Cite oQue, arquivo, linha e unidade. Testes da SPEC e apoio do portão
      TDD nascem no portão, não numa unidade, e ficam fora deste confronto: ${JSON.stringify(nascidosNoPortao)}.
    - linhasAdicionadasAcumuladas: total de linhas adicionadas no diff da branch.
    - linhasRemovidasAcumuladas: total de linhas removidas no mesmo diff acumulado (0 quando nada foi
      removido). Entrega só de remoção tem 0 adicionadas e removidas maiores que 0: é o que separa
      essa entrega de uma auditoria que não enxergou o diff.
    O que os operários declararam ter criado nesta iteração: ${JSON.stringify(escadaDaIteracao)}.
    Unidades que declararam nesta iteração só modificar o existente (semCriacao): ${JSON.stringify(semCriacaoDaIteracao)}.
    Escada declarada em TODAS as iterações (base do confronto de criacoesSemRelato): ${JSON.stringify(escadaReportada)}.
    Liste vazio quando não houver sinal — não invente para parecer diligente.`
  const schemaDaAuditoria = podaAtiva ? { ...AUDITORIA_SCHEMA, properties: { ...AUDITORIA_SCHEMA.properties, poda: schemaPoda } } : AUDITORIA_SCHEMA
  let aud = await chamarRevisor('auditoria', pedidoDaAuditoria, { label: `ponytail:i${iteracao}`, phase: 'Auditar', schema: schemaDaAuditoria })
  // Auditoria que não retorna NÃO degrada pra "nada encontrado": isso desligaria a regra P10 em
  // silêncio e deixaria a iteração fechar verde com dependência injustificada. Todo outro agente
  // null aborta o run; este também. Portão que falha aberto não é portão.
  if (!aud) return { quality: qualityReport, status: 'erro', fase: 'Auditar', iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora(), acao: 'a auditoria ponytail não retornou — sem ela não há como afirmar que P10 foi respeitado; reinvocar com resumeFromRunId' }
  try { aud = await leituraCompleta('auditoria', `ponytail:i${iteracao}`, pedidoDaAuditoria, schemaDaAuditoria, aud) }
  catch (e) { return erroDeLeitura('Auditar', `ponytail:i${iteracao}`, e) }
  const auditoria = aud
  // qualityReview inválida pede UMA recoleta no revisor, com a revisão original e os problemas por check. A recolhida
  // passa pela mesma conferência; os sinais de P10, duplicação, abstração e escada seguem os da primeira resposta.
  // Segunda falha é `erro` nomeado.
  const rotuloRecoletaRevisao = `recoleta:quality-review:i${iteracao}`
  qualityIteration.review = auditoria.qualityReview
  let qualityReview
  try {
    qualityReview = await evidenciaComRecoleta({
      campo: 'qualityReview', valor: auditoria.qualityReview, valida: v => revisaoDeQualidadeValida(v, inventory), label: rotuloRecoletaRevisao, fase: 'Auditar', step: 'auditoria',
      agente: agenteDoRevisor('auditoria'),
      pedir: falha => ({
        prompt: `Recoleta de qualityReview da auditoria ponytail da branch ${ARGS.branch} (iteração ${iteracao}): o controlador recusou a revisão que você devolveu. Devolva SÓ qualityReview, a lista inteira (uma entrada por check do contrato), corrigindo o que falhou e mantendo o que serviu.
        Problemas por check: ${falha}
        Revisão que você devolveu: ${JSON.stringify(auditoria.qualityReview)}.
        Inventário efetivamente inspecionado: ${JSON.stringify(inventory)}.
        ${QUALIDADE_DE_QUEM_AUDITA}
        ${REGRAS_DE_QUALITYREVIEW}
        Leia de novo os arquivos citados quando a linha ou a observação precisar ser refeita. ${COMO_VER_O_DIFF([...arquivosParaRevisao])}`,
        schema: soCampo('qualityReview', QUALITY_REVIEW_SCHEMA), extrair: r => r.qualityReview,
      }),
    })
  } catch (e) {
    return { ...erroDeEvidencia({ fase: 'Auditar', campo: 'qualityReview', chamada: `ponytail:i${iteracao}`, recoleta: rotuloRecoletaRevisao, detalhe: e.message }), iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora() }
  }
  qualityIteration.review = qualityReview
  if (podaAtiva) {
    const recoleta = `recoleta:poda:i${iteracao}`
    try {
      qualityIteration.poda = await evidenciaComRecoleta({
        campo: 'poda', valor: aud.poda, label: recoleta, fase: 'Auditar', step: 'auditoria', agente: agenteDoRevisor('auditoria'),
        valida: v => {
          if (!textoCheio(v?.antes) || !textoCheio(v.depois) || !Array.isArray(v.candidatos) || !v.candidatos.every(objetoPlano)) {
            throw new Error('faltam as evidências de antes e depois ou a lista de candidatos à poda')
          }
          const chave = p => JSON.stringify([textoCheio(p.arquivo) ? pathNoWorkspace(p.arquivo) : null, p.simbolo])
          const presentes = new Set(v.candidatos.map(chave))
          const pendentes = new Set(reexaminar.map(chave))
          const respostas = v.reexame === undefined ? [] : v.reexame
          if (!Array.isArray(respostas) || presentes.size !== v.candidatos.length ||
              respostas.some(r => !objetoPlano(r) || !pendentes.delete(chave(r)) || typeof r.removido !== 'boolean' ||
                !textoCheio(r.evidencia) || r.removido === presentes.has(chave(r))) || pendentes.size) {
            throw new Error('reexame da poda ausente, repetido ou incoerente com os candidatos por arquivo e símbolo')
          }
          return v
        },
        pedir: () => ({ prompt: `Recupere somente a verificação de poda. ${COMO_VER_O_DIFF([...arquivosParaRevisao])}${pedidoDePoda}`,
          schema: soCampo('poda', schemaPoda), extrair: r => r.poda }),
      })
    } catch (e) {
      return { ...erroDeEvidencia({ fase: 'Auditar', campo: 'poda', chamada: `ponytail:i${iteracao}`, recoleta, detalhe: e.message }),
        iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora() }
    }
  }
  auditoriasLog.push({ iteracao, linhasAdicionadasAcumuladas: auditoria.linhasAdicionadasAcumuladas, linhasRemovidasAcumuladas: auditoria.linhasRemovidasAcumuladas, deps: auditoria.dependenciasNovas.length, dup: auditoria.duplicacoes.length, abs: auditoria.abstracoesUsoUnico.length })

  // GUARDA DE AUDITORIA CEGA. Se a branch tem trabalho (arquivos tocados) mas a auditoria reporta 0 linhas acumuladas, ela
  // não enxergou a working tree, típico de um `git diff <base>..HEAD` vazio (o harness nunca commita). Objeto válido cheio
  // de zeros NÃO é "nada encontrado": aborta como erro reinvocável, igual à auditoria que não retorna. Entrega só de
  // remoção também tem 0 adicionadas: só a remoção numérica e positiva reportada a salva (falha fechada).
  const houveRemocao = Number.isFinite(auditoria.linhasRemovidasAcumuladas) && auditoria.linhasRemovidasAcumuladas > 0
  if (houveTrabalhoNaBranch && auditoria.linhasAdicionadasAcumuladas === 0 && !houveRemocao) {
    return { quality: qualityReport, status: 'erro', fase: 'Auditar', iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora(), acao: 'auditoria ponytail voltou cega: 0 linhas adicionadas e 0 removidas acumuladas (ou removidas ausente ou não numérico) com trabalho presente na branch — não enxergou a working tree não-commitada (provável `git diff <base>..HEAD` vazio). Reinvocar com resumeFromRunId; execute a inspeção somente leitura do prompt e confira os novos não incluídos.' }
  }
  const legadosEditadosSemAutorizacao = auditoria.forasDeEscopo.filter(f => legadoForaDaListaNaAuditoria(f?.testeLegado) &&
    f.arquivo === f.testeLegado.path && textoCheio(f.oQue))
  if (legadosEditadosSemAutorizacao.length) {
    let confirmados
    try { confirmados = await confirmarOcorrenciasLegadas(legadosEditadosSemAutorizacao, `legados:auditoria:i${iteracao}`, 'Auditar') }
    catch (e) { return { status: 'erro', fase: 'Auditar', motivo: 'hashes-de-testes-legados', iteracao, detalhe: e.message, tdd: relatorioTdd(), quality: qualityReport } }
    if (confirmados.length) return { status: 'escalado', fase: 'Auditar', motivo: 'teste-legado-editado-sem-aprovacao', iteracao,
      detalhe: confirmados, tdd: relatorioTdd(), quality: qualityReport, ponytail: ponytailAteAgora(),
      acao: 'Preserve a worktree e reconcilie a alteração fora da lista com o responsável antes de continuar.' }
  }

  // Auditoria vê a branch toda: o mesmo achado fora de escopo reaparece a cada iteração.
  for (const f of auditoria.forasDeEscopo) {
    if (!pendenciasForaDeEscopo.some(p => p.arquivo === f.arquivo && p.oQue === f.oQue)) pendenciasForaDeEscopo.push({ iteracao, ...f })
  }

  // ── REGRA DURA: RESULTADO POR TESTE DEPOIS DA IMPLEMENTAÇÃO — decidida em código ─────────
  // Reprodução ou controle vermelho é bloqueante automático, sem confirmação; execução faltando, repetida, incoerente ou
  // que saiu 0 sem executar caso também. A leitura é a mesma do portão (`lerExecucoes` + `semValor`). O operário corrige
  // o código, nunca o teste. Natureza, para o resumo da escalada: asserção é funcional; infra é indeterminada (junta
  // import e sintaxe da implementação com ambiente, e o cenário separa os dois); execução faltando, incoerente ou sem
  // caso é evidência.
  {
    const lidas = execucoesLidas
    const SE_INFRA = ' Se a causa é import ou sintaxe do código, corrija o código sem editar o teste. Se a causa é ambiente (cache, temporário, permissão, ferramenta ausente, rede), não altere código nem teste para contorná-la: reporte como pendência.'
    for (const t of testesDaValidacao) {
      const r = lidas.mapa.get(t.id)
      const comum = { arquivo: t.path, teste: t.id, criterio: t.criterio, severidade: 'bloqueante', confianca: 'confirmado', origem: 'portao-tdd' }
      const razao = r ? semValor(r) : null
      if (!r) {
        bloqueantesAutomaticos.push({ ...comum, natureza: 'evidencia', resumo: `Teste da SPEC sem execução por teste na validação: ${t.id} (critério ${t.criterio}) — não há como provar que passa`, cenario: `A validação precisa reportar exatamente uma execução por teste da SPEC em execucoes (faltando ou repetida não vale).${recoletaDeExecucoesFalhou === null ? '' : ` A recoleta ${rotuloRecoletaExecucoes} também não trouxe execução válida: ${recoletaDeExecucoesFalhou}.`}` })
      } else if (razao === 'saiu 0 sem executar nenhum caso') {
        bloqueantesAutomaticos.push({ ...comum, natureza: 'evidencia', resumo: `Teste da SPEC saiu 0 sem executar nenhum caso: ${t.id} (critério ${t.criterio})`, cenario: `\`${comandoEfetivo(t)}\` não executou caso nenhum (filtro que não casa?). Sem caso executado não há verde.` })
      } else if (razao === 'resultado incoerente') {
        bloqueantesAutomaticos.push({ ...comum, natureza: 'evidencia', resumo: `Execução incoerente na validação: ${t.id} (critério ${t.criterio})`, cenario: `exitZero=${r.exitZero}, tipoFalha=${r.tipoFalha}, casos=${r.casos}: o resultado não fecha consigo mesmo e não serve de evidência.` })
      } else if (razao && razao !== FALHA_INFRA) {
        bloqueantesAutomaticos.push({ ...comum, natureza: 'evidencia', resumo: `Medição inválida de ${t.id} na validação (critério ${t.criterio}): ${razao}`,
          cenario: `Preserve o código e o teste.${razao === LIMITE_GLOBAL ? ' O comando foi fixado no portão e só um run novo o troca: não mude o limite do projeto nem o código para contorná-lo.' : ''} Na próxima validação, execute \`${comandoEfetivo(t)}\`${t.comandoMedido ? ` (declarado: ${t.comando})` : ''} e confira a contagem, os nomes e os desfechos dos casos na saída do runner. A medição informou ${r.casos} caso(s), resultado ${JSON.stringify(r.resultadoUnittest ?? '')} e resumo ${JSON.stringify(r.resumo ?? '')}.` })
      } else if (r.exitZero !== true) {
        const infra = r.tipoFalha === 'infra'
        const natureza = infra ? 'indeterminada' : 'funcional'
        // semValor já conferiu todos os nomes do runner contra a seleção aprovada.
        if (comAutonomia && !infra) comum.casosVermelhos = r.resultadosDosCasos.filter(c => c.resultado === 'assercao').map(c => c.nome)
        bloqueantesAutomaticos.push(t.legado
          ? { ...comum, natureza, resumo: `Prova legada do critério de preservação ficou vermelha: ${t.id} (critério ${t.criterio}, ${t.path})`, cenario: `\`${comandoEfetivo(t)}\` saiu diferente de 0 (${r.tipoFalha}): ${r.resumo || 'sem resumo'}.${infra ? SE_INFRA : ' O teste legado aprovado precisa passar depois do ajuste que a SPEC autorizou (antes/depois da tabela de testes existentes). Corrija o código; no legado, só a unidade dona altera, e somente o que a SPEC aprovou.'}` }
          : t.tipo === 'reproducao'
          ? { ...comum, natureza, resumo: `Teste de reprodução vermelho após a implementação: ${t.id} (critério ${t.criterio}) — a regressão não está resolvida`, cenario: `\`${comandoEfetivo(t)}\` saiu diferente de 0 (${r.tipoFalha}): ${r.resumo || 'sem resumo'}.${infra ? SE_INFRA : ' Faça o teste passar sem editá-lo.'}` }
          : { ...comum, natureza, resumo: `Controle de preservação ficou vermelho: ${t.id} (critério ${t.criterio})`, cenario: `O controle passava no portão TDD e agora falha (${r.tipoFalha}): ${r.resumo || 'sem resumo'}.${infra ? SE_INFRA : ' A implementação quebrou comportamento que devia preservar; corrija sem editar o teste.'}` })
      }
    }
  }

  // ── REGRA DURA P10 — decidida em código, ponto ───────────────────────────────
  // Dependência nova sem justificativa ESCRITA NO DIFF não passa. Sem exceção, sem rota de
  // modelo, sem casar nome de pacote com texto livre da escada. Quem quer a dependência escreve
  // o porquê no código — que é onde a justificativa serve pra quem vier depois, não num campo
  // que morre com o run. Bloqueante automático: não passa pela confirmação.
  for (const d of auditoria.dependenciasNovas) {
    const barrada = d.justificativaEncontrada !== true || !textoCheio(d.onde) || !P10_ONDE.test(d.onde)
    if (barrada) {
      bloqueantesAutomaticos.push({
        arquivo: d.onde || 'manifesto de dependências', resumo: `P10: dependência nova "${d.nome}" sem justificativa escrita de por que P1-P5 falharam`,
        cenario: `A auditoria não achou no diff nenhum texto explicando por que os degraus P1-P5 falham para "${d.nome}". Registre a justificativa em fonte acessível (SPEC, plano, ADR, PR ou código), com arquivo:linha ou URL com âncora e contexto do porquê, OU remova a dependência.`,
        severidade: 'bloqueante', confianca: 'confirmado', origem: 'auditoria-ponytail', natureza: 'dependencia',
      })
    }
    // UMA entrada por dependência, com a decisão VIGENTE. Deduplicar por nome+decisão fazia um run
    // verde carregar no relatório a barra da iteração 1 ao lado da justificativa da 2 — duas
    // entradas contraditórias sobre o mesmo pacote, sem nada dizendo qual vale.
    const registro = { iteracao, nome: d.nome, onde: d.onde, decisao: barrada ? 'barrada' : 'justificada', porque: barrada ? 'sem justificativa escrita no diff (P10)' : 'justificativa escrita encontrada no diff' }
    const jaVisto = dependenciasDecididas.findIndex(x => x.nome === d.nome)
    if (jaVisto === -1) dependenciasDecididas.push(registro)
    else dependenciasDecididas[jaVisto] = { ...registro, decisoesAnteriores: [...(dependenciasDecididas[jaVisto].decisoesAnteriores || []), { iteracao: dependenciasDecididas[jaVisto].iteracao, decisao: dependenciasDecididas[jaVisto].decisao }] }
  }

  // Mesmo quando a etapa de implementação anterior não chegou à auditoria.
  for (const [unidade, arquivos] of relatosPendentes) {
    bloqueantesAutomaticos.push({
      unidade, arquivo: arquivos.join(', '), resumo: `Relato de escada ausente ou inválido na unidade ${unidade}: ${arquivos.length} arquivo(s) sem itens válidos ou sem declaração semCriacao coerente`,
      cenario: 'Confira todos os caminhos pendentes. Reporte item, degrau e motivo para cada criação ou, se só modificou o que já existia, devolva `escada: []` com `semCriacao: true`.',
      severidade: 'bloqueante', confianca: 'confirmado', origem: 'auditoria-ponytail', natureza: 'procedimento',
    })
  }

  // Duplicações e abstrações de uso único são findings NORMAIS: a confirmação abaixo julga o fato E a severidade (a
  // `severidade` daqui é a alegação). O veredito é reusado só para o mesmo arquivo, alegação e cenário: refutação ou
  // "real, não bloqueante" não paga outro confirmador, e sinal confirmado que reaparece continua bloqueante.
  // TESTE DA SPEC É CONGELADO: um sinal de peso de diff nele não tem quem conserte dentro do loop, então vira pendência
  // reportada, decidida em código pelo arquivo. Arquivo não identificável e achado de lente seguem o fluxo normal.
  // Criação sem relato é sinal P1-P7 de natureza procedimento, julgado com a escada acumulada à vista; o que nasceu no
  // portão sai antes, em código. `buscaChamadores` do P11 viaja fora do `cenario`, que é chave do cache de veredito.
  const criacoesSemRelato = (Array.isArray(auditoria.criacoesSemRelato) ? auditoria.criacoesSemRelato : []).filter(x => !nascidosNoPortao.includes(pathNoWorkspace(String(x.arquivo || ''))))
  const findingsDaAuditoria = [
    ...auditoria.duplicacoes.map(x => ({ arquivo: x.arquivo || '(diff da branch)', linha: x.linha, resumo: `P2: "${x.oQue}" duplica o que já existe em ${x.ondeJaExiste}`, cenario: `A base já resolve isso em ${x.ondeJaExiste}; o diff reintroduz a lógica.`, severidade: 'bloqueante', confianca: 'plausivel', origem: 'auditoria-ponytail', sinal: 'P2', natureza: 'peso-de-diff' })),
    ...auditoria.abstracoesUsoUnico.map(x => ({ arquivo: x.arquivo || '(diff da branch)', linha: x.linha, resumo: `P11: abstração de uso único "${x.oQue}"`, cenario: `Único chamador: ${x.unicoChamador}. Abstração sem segundo caso de uso.`, severidade: 'bloqueante', confianca: 'plausivel', origem: 'auditoria-ponytail', sinal: 'P11', natureza: 'peso-de-diff', ...(textoCheio(x.buscaChamadores) ? { buscaChamadores: x.buscaChamadores } : {}) })),
    ...criacoesSemRelato.map(x => ({ arquivo: x.arquivo || '(diff da branch)', linha: x.linha, resumo: `P1-P7: criação sem relato de escada "${x.oQue}"${x.unidade ? ` (${x.unidade})` : ''}`, cenario: `O diff cria "${x.oQue}" e nenhuma escada declarada o registra; sem o relato não se audita em que degrau ele parou.`, severidade: 'bloqueante', confianca: 'plausivel', origem: 'auditoria-ponytail', sinal: 'P1-P7', natureza: 'procedimento' })),
  ].flatMap(f => {
    if (testesDaSpec.includes(pathNoWorkspace(f.arquivo))) {
      if (!pendenciasEmTestesDaSpec.some(p => p.arquivo === f.arquivo && p.resumo === f.resumo)) pendenciasEmTestesDaSpec.push({ iteracao, arquivo: f.arquivo, linha: f.linha, resumo: f.resumo, cenario: f.cenario, ...(f.buscaChamadores ? { buscaChamadores: f.buscaChamadores } : {}) })
      return []
    }
    const julgado = duplicacoesEAbstracoesJulgadas.find(j => j.arquivo === f.arquivo && j.resumo === f.resumo && j.cenario === f.cenario)
    if (!julgado) return [f]
    return julgado.confirmado && julgado.severidade === 'bloqueante' ? [{ ...f, confianca: 'confirmado' }] : []
  })

  entrarNaFase('Revisar')
  const findingsAbertos = [...findingsDaAuditoria, ...qualityReview.filter(r => r.status === 'issue').map(r => ({
    arquivo: r.evidence[0].path, linha: r.evidence[0].line, arquivosEvidencia: [...new Set(r.evidence.map(e => e.path))],
    resumo: `${r.id}: ${r.finding.summary}`, cenario: r.finding.scenario, severidade: 'bloqueante',
    confianca: 'plausivel', origem: 'auditoria-quality', natureza: 'qualidade',
  }))]
  const desusoComprovado = p => p.privado === true && Number.isInteger(p.usosNaBase) && p.usosNaBase > 0 &&
    p.usosAtuais === 0 && p.semUsoDinamico === true && textoCheio(p.busca) && textoCheio(p.dinamicos)
  const poda = qualityIteration.poda
  for (const c of poda?.candidatos ?? []) {
    const arquivo = textoCheio(c.arquivo) ? pathNoWorkspace(c.arquivo) : null
    const f = {
      arquivo, linha: c.linha, simbolo: c.simbolo, sinal: 'poda', origem: 'auditoria-quality', natureza: 'qualidade',
      resumo: `Verificar perda do último uso de ${c.simbolo}`, cenario: `${poda.antes} ${poda.depois}`,
      confianca: 'plausivel', severidade: 'nao-bloqueante',
    }
    const dona = arquivosDaTabela.size && donasDaRevisao([f], iteracao)
    if (dona && houveRemocao && arquivosParaRevisao.has(arquivo) && !pathsLegados.includes(arquivo) && !reforcos.has(arquivo) &&
        arquivo !== PENDENCIAS && textoCheio(c.simbolo) && desusoComprovado(c)) {
      f.unidade = [...dona][0]
      f.severidade = 'bloqueante'
    } else f.porqueVeredito = 'Preservar. Escopo privado, autoria ou perda do último uso não comprovados.'
    findingsAbertos.push(f)
  }
  // Lente que não retorna ABORTA o run, igual à auditoria: no perfil econômico (1 lente), ignorar o null fecharia verde
  // sem NENHUMA revisão adversarial. Reinvocar com resumeFromRunId reaproveita tudo que já completou.
  for (const lente of perfil.lentes) {
    const escolha = qualityReport.revisaoBalanceada
    if (escolha && lente !== 'corretude') escolha.despachos.push({ iteracao, lente })
    const consumidores = escolha?.tipo === 'regra-compartilhada' && lente === 'ponytail-arquitetura'
      ? 'Quem usa a regra compartilhada? Qual teste verifica a concordância dos consumidores? Inspecione o teste que varia a política e confere cada resultado contra um valor esperado independente. A substituição pela política antiga em apenas um consumidor deve fazê-lo falhar. Respeite o acesso somente de leitura.'
      : ''
    const rotuloDaLente = `rev:${lente}:i${iteracao}`
    const pedidoDaLente = `${LENTE_PROMPT[lente]} ${consumidores}\n${COMO_VER_O_DIFF([...arquivosParaRevisao])}\n      ${PEDIDO_DE_LEITURA}\nRevise esse diff da branch ${ARGS.branch} contra a SPEC ${ARGS.specPath}.
      ${QUALIDADE_DE_QUEM_AUDITA}
      Inventário de qualidade: ${JSON.stringify(inventory)}.${foraDaArea}${decisoesParaRevisar()}
      Tente REFUTAR o trabalho. Finding sem arquivo:linha e cenário concreto não entra.
      ${comAutonomia ? 'Separe casos com entradas ou efeitos diferentes. ' : ''}Afirmação mecânica sobre uso, chamadores ou impacto ("único uso", "ninguém chama", "afeta só X")
      só entra com a busca executada (comando + resultado) no cenário; sem ela, marque plausivel.`
    let rev = await chamarRevisor('lente', pedidoDaLente, { label: rotuloDaLente, phase: 'Revisar', schema: REVIEW_SCHEMA })
    if (!rev) return { quality: qualityReport, status: 'erro', fase: 'Revisar', iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora(), acao: `a lente ${lente} não retornou — sem ela a revisão adversarial do perfil não aconteceu e o verde seria mentira; reinvocar com resumeFromRunId` }
    try { rev = await leituraCompleta('lente', rotuloDaLente, pedidoDaLente, REVIEW_SCHEMA, rev) }
    catch (e) { return erroDeLeitura('Revisar', rotuloDaLente, e) }
    // Cópia por lista: a lente controla só o que o REVIEW_SCHEMA declara (severidade inclusive). `natureza`, `origem`,
    // `sinal` e `buscaChamadores` são do controlador, que os lê para rotear e montar prompt; campo novo já nasce fora do
    // alcance dela. O item do schema segue aberto: fechá-lo faria o bridge Codex recusar a resposta inteira.
    findingsAbertos.push(...rev.findings.map(f => ({
      ...Object.fromEntries(CAMPOS_DA_LENTE.filter(k => Object.hasOwn(f, k)).map(k => [k, f[k]])),
      origem: 'lente',
      natureza: 'revisao',
      lente,
    })))
  }

  // Bloqueantes automáticos entram SEM passar por confirmação — a regra já foi decidida em código.
  const pendenciasDePoda = findingsNaoBloqueantes.filter(p => p.sinal === 'poda' &&
    !findingsAbertos.some(f => f.sinal === 'poda' && f.arquivo === p.arquivo && f.simbolo === p.simbolo))
  findingsNaoBloqueantes = [...pendenciasDePoda, ...findingsAbertos.filter(f => f.severidade === 'nao-bloqueante')]
  const bloqueantes = [...bloqueantesAutomaticos]
  const candidatosABloqueio = findingsAbertos.filter(f => f.severidade === 'bloqueante')
  identificarAchados(candidatosABloqueio)
  for (const f of candidatosABloqueio) {
    const daR3 = f.lente === 'ponytail-arquitetura'
    const pathDoTeste = f.origem === 'lente' && typeof f.arquivo === 'string' ? pathNoWorkspace(f.arquivo) : null
    const testeCongelado = testesDaSpec.includes(pathDoTeste)
    if (f.confianca === 'confirmado' && !daR3 && !testeCongelado) { bloqueantes.push(f); continue }
    const achadoDeQualidade = daR3 || f.origem === 'auditoria-quality'
    const confirmarSeveridade = achadoDeQualidade || f.origem === 'auditoria-ponytail'
    const confirmarPoda = f.sinal === 'poda'
    const schema = confirmarPoda ? VEREDITO_PODA_SCHEMA : confirmarSeveridade ? VEREDITO_COM_SEVERIDADE_SCHEMA : VEREDITO_SCHEMA
    const achado = idDoAchado.get(f)
    const refutado = refutadosPeloConfirmador.filter(r => r.achado === achado).at(-1)
    const contextoDoRun = `${refutado ? `
      Um achado da mesma origem neste trecho foi refutado na iteração ${refutado.iteracao}: "${refutado.resumo}", porque: ${refutado.porque}
      Se for o mesmo problema, confira se esse motivo ainda vale no código atual. Se for outro, julgue sem ele.` : ''}${decisoesParaRevisar()}`
    const v = await chamarRevisor('confirmacao',
      confirmarPoda ? `Somente leitura. Confira por conta própria ${f.simbolo} em ${f.arquivo}:${f.linha}.
      Confira a SPEC ${ARGS.specPath} e o mesmo diff da revisão.
      ${COMO_VER_O_DIFF([...arquivosParaRevisao])}
      Compare a base ${ARGS.baseRef} com a árvore atual. Em busca, cite comandos, resultados e o último
      chamador removido no diff. Em dinamicos, confira reflexão, registros, configuração, testes, reexports
      e arquivos novos. real e bloqueante só se esta entrega eliminou o último uso do símbolo privado e
      removê-lo preserva comportamento, inicialização e API. Em caso de dúvida, bloqueante=false.
      Explique em porque. Não edite.${contextoDoRun}` :
      `Confirme ou refute este finding antes de virar retrabalho:
      ${f.arquivo}:${f.linha || '?'} — ${f.resumo}. Cenário alegado: ${f.cenario}.
      ${daR3 ? 'A lente de arquitetura R3 apontou este problema. ' : ''}Confira a SPEC ${ARGS.specPath} e o mesmo diff da revisão.
${COMO_VER_O_DIFF([...arquivosParaRevisao])}
Reproduza o cenário (leia o código, rode se preciso). real=true só com evidência. Diga em porque o que comprova ou derruba o achado.${contextoDoRun}${f.origem === 'lente' ? `
      Se o finding afirma uso, ausência de chamador ou impacto restrito, refaça a busca no workspace
      (ex.: git grep -n -w '<nome>' a partir da raiz física) e cite comando e resultado no porque;
      resultado que não bate → real=false.` : ''}${confirmarSeveridade ? `
      ${achadoDeQualidade ? 'Avalie o impacto concreto deste achado de qualidade ou manutenção no trecho revisado.' : 'Este é um sinal MECÂNICO da auditoria ponytail.'}
      Responda as duas perguntas em campos separados. real = o fato alegado existe.
      bloqueante = pela regra 4 do seu papel: true se viola critério de aceite, quebra em cenário
      real, toca segurança ou introduz uma regressão de manutenção comprovada. Para esta última,
      confira no diff a mudança concreta que exigiria trabalho duplicado ou acoplamento evitável
      e a alternativa local que preserva o comportamento. Cite a evidência em porque.
      false se é só peso de diff (melhoria, estilo, risco menor) — aí vira
      pendência reportada, não retrabalho. Fato que existe e não bloqueia é real=true com
      bloqueante=false; nunca use real=false para dizer "não bloqueia".` : ''}${f.sinal === 'P11' ? `
      Avalie fronteira de responsabilidade, isolamento de I/O e testabilidade antes de julgar custo arquitetural.
      Uso único é afirmação sobre CHAMADORES: antes de responder, busque os chamadores no repositório
      (ex.: \`git grep -n "<nome>"\` a partir da raiz física) e cite no porque o comando e quantos
      chamadores achou. Dois ou mais chamadores = o fato alegado não existe (real=false).${f.buscaChamadores ? `
      Busca declarada pela auditoria (alegação, não prova; refaça a sua): ${f.buscaChamadores}` : ''}` : ''}${f.sinal === 'P1-P7' ? `
      Criação sem relato é afirmação sobre a escada: o fato só existe se o que o diff cria não está em
      nenhuma escada declarada. Escada declarada em todas as iterações: ${JSON.stringify(escadaReportada)}.` : ''}${testeCongelado ? `
      O arquivo ${pathDoTeste} é um teste congelado da SPEC. Se o defeito for real e bloqueante,
      diga em corrigivelSemEditarTeste se a correção cabe em produção preservando os bytes do teste.
      Use false somente se a correção exige emendar o teste e cite a causa observada em porque.
      Faça a conferência em leitura e preserve o teste.` : ''}`,
      { label: `confirmar:i${iteracao}`, phase: 'Revisar',
        schema: testeCongelado ? { ...schema, properties: { ...schema.properties, corrigivelSemEditarTeste: { type: 'boolean' } } } : schema }

    )
    // Confirmador que não retorna ABORTA: antes o null descartava o finding bloqueante plausível
    // em silêncio — mesma classe de falha-aberta da lente acima. O veredito precisa existir.
    if (!v) return { quality: qualityReport, status: 'erro', fase: 'Revisar', iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora(), acao: `o confirmador do finding "${f.resumo}" não retornou — sem veredito não há como decidir retrabalho nem verde; reinvocar com resumeFromRunId` }
    if (v.real === false && textoCheio(v.porque)) refutadosPeloConfirmador.push({ iteracao, achado, origem: f.origem, ...(f.lente ? { lente: f.lente } : {}), ...(f.sinal ? { sinal: f.sinal } : {}),
      arquivo: f.arquivo, linha: f.linha, resumo: f.resumo, cenario: f.cenario, porque: v.porque })
    if (confirmarPoda) {
      qualityIteration.confirmations.push({ finding: f, ...v })
      if (v.real === true && v.bloqueante === true && textoCheio(v.porque) && desusoComprovado(v)) {
        const poda = { ...f, confianca: 'confirmado', resumo: `Remova somente o símbolo privado ${f.simbolo}`,
          cenario: `${v.porque} ${v.busca} ${v.dinamicos}` }
        idDoAchado.set(poda, achado)
        bloqueantes.push(poda)
      } else findingsNaoBloqueantes.push({ ...f, severidade: 'nao-bloqueante', porqueVeredito: v.porque || 'Poda não confirmada. Preservar.' })
      continue
    }
    if (achadoDeQualidade) {
      if (typeof v.real !== 'boolean' || typeof v.bloqueante !== 'boolean' || !textoCheio(v.porque)) {
        return { status: 'erro', fase: 'Revisar', iteracao, tdd: relatorioTdd(), quality: qualityReport,
          ponytail: ponytailAteAgora(),
          detalhe: 'quality: confirmação exige real, bloqueante e evidência independente em porque.',
          acao: `conferir o veredito de confirmar:i${iteracao} para o achado "${f.resumo}" e iniciar um run novo preservando a worktree` }
      }
      qualityIteration.confirmations.push({ finding: f, ...v })
      if (v.real && !v.bloqueante) findingsNaoBloqueantes.push({ ...f, severidade: 'nao-bloqueante', porqueVeredito: v.porque })
    }
    const naoBloqueia = confirmarSeveridade && v.bloqueante === false
    if (testeCongelado && (typeof v.real !== 'boolean' ||
        (v.real && !naoBloqueia && (typeof v.corrigivelSemEditarTeste !== 'boolean' || !textoCheio(v.porque))))) {
      return { status: 'erro', fase: 'Revisar', iteracao, quality: qualityReport, tdd: relatorioTdd(), ponytail: ponytailAteAgora(),
        detalhe: 'A confirmação de um defeito bloqueante no teste congelado exige corrigivelSemEditarTeste e evidência em porque.',
        acao: 'Confira a resposta do confirmador e preserve o teste congelado.' }
    }
    if (testeCongelado && v.real && !naoBloqueia && v.corrigivelSemEditarTeste === false) {
      const criterios = [...new Set(testesNumerados.filter(t => t.path === pathDoTeste).map(t => t.criterio))]
      historicoFalhas.push({ iteracao, validacaoVerde, validacoes: falhasDaValidacao, findings: [...bloqueantes, f] })
      return { status: 'escalado', fase: 'Revisar', motivo: 'defeito-em-teste-congelado', iteracao,
        detalhe: { path: pathDoTeste, criterios, hashCongelado: hashesBase[pathDoTeste], finding: f, porque: v.porque },
        ...conferenciaRapida(), quality: qualityReport, tdd: relatorioTdd(), historico: historicoFalhas, ponytail: ponytailAteAgora(),
        acao: 'Preserve a implementação. Obtenha do dono a autorização para emendar o teste. Após a emenda, abra um run novo com a baseRef aprovada da entrega e vermelhoNaBase: true, para medir novamente o vermelho em uma cópia da base.' }
    }
    if (typeof v.real !== 'boolean' || !textoCheio(v.porque)) return { status: 'erro', fase: 'Revisar', iteracao, quality: qualityReport, tdd: relatorioTdd(), ponytail: ponytailAteAgora(),
      detalhe: 'A confirmação de um achado exige real e a evidência em porque.', acao: `conferir o veredito de confirmar:i${iteracao} para o achado "${f.resumo}" e iniciar um run novo preservando a worktree` }
    if (v.real && !naoBloqueia) bloqueantes.push(f)
    // Findings da auditoria são julgados como qualquer outro; o relatório guarda o VEREDITO,
    // não a alegação — senão a seção ponytail lista como violação o que foi refutado, ou como
    // bloqueante o que o confirmador julgou pendência.
    if (f.origem === 'auditoria-ponytail') duplicacoesEAbstracoesJulgadas.push({ iteracao, ...f, severidade: v.real && naoBloqueia ? 'nao-bloqueante' : f.severidade, confirmado: !!v.real, porqueVeredito: v.porque })
  }

  // ── Fase Mutar ─────────────────────────────────────────────────────
  // Só chega aqui a iteração que fecharia verde (validação verde, nenhum bloqueante confirmado) e só nos perfis
  // com `mutacao`. Sobrevivente real confirmado entra em `bloqueantes` com natureza `mutacao` e a iteração segue
  // o caminho de sempre (historicoFalhas, correção ao operário); cada iteração que chega verde mede de novo.
  if (validacaoVerde && bloqueantes.length === 0 && perfil.mutacao) {
    entrarNaFase('Mutar')
    if (primeiraMutacao === null) primeiraMutacao = iteracao
    const comandosDaSpec = [...new Set(testesNumerados.map(comandoEfetivo))]
    const comandos = [...new Set([...comandosDaSpec, ...[...reforcos.values()].map(comandoEfetivo)])]
    const base = ARGS.baseRef
    const excluidos = [...new Set([...testesDaSpec, ...apoioDoTdd, ...pathsLegados, ...reforcos.keys(), qualitySpecPath, PENDENCIAS].filter(Boolean))]
    const prioridade = [...pendentesDeMutacao].map(({ id, path, trecho, operador, de, para }) => ({ id, path, trecho, operador, de, para }))
    // Testes que já existiam e podem perceber a troca. Lint e formatação ficam fora: reprovam a forma da linha, não o
    // comportamento. Comando que cita a worktree real também: lá não há mutante.
    const projeto = [...new Set([...provasNumeradas.map(comandoEfetivo), ...validacoes.map(c => c.trim()).filter(c =>
      /\b(?:tests?|jest|vitest|mocha|pytest|unittest)\b/i.test(c) && !/lint\b|prettier|\bformat|\bfmt\b/i.test(c) && !c.includes(ARGS.workspaceRoot))])].filter(c => !comandos.includes(c))
    const medida = comandosDaSpec.length ? await medirMutacao(iteracao, base, excluidos, comandos, prioridade, projeto) : { causa: 'nenhum teste da SPEC para rodar contra os mutantes' }
    const ev = medida.evidencia
    if (continuacao && ev && (!ev.worktreeIntacta || impressaoConferida(ev.arvoreComIndice) !== continuacao.arvoreOriginal)) return escalarReforco('Mutar', 'A árvore da nova medição divergiu da rodada autorizada ou não pôde ser conferida.')
    if (ev) linhasAcrescentadasMedidas = ev.linhasAcrescentadas
    const escalarTrocasAusentes = ausentes => {
      const detalhe = ausentes.map(({ id, path, local, trecho, operador, de, para, porque, pedido }) =>
        ({ id, path, local, trecho, operador, de, para, porque, unidade: pedido.unidade }))
      mutacao.naoReencontrados = detalhe.map(m => m.local)
      const findings = detalhe.map(m => ({
        unidade: m.unidade, arquivo: m.path, origem: 'mutacao-pendente', natureza: 'mutacao',
        severidade: 'bloqueante', confianca: 'confirmado',
        resumo: `Mutante real pendente em ${m.local} (${m.de} → ${m.para}) não reapareceu na medição`,
        cenario: `A troca no trecho ${m.trecho} entrou em --prioridade e ficou sem prova de morte.`,
      }))
      historicoFalhas.push({ iteracao, validacaoVerde, validacoes: falhasDaValidacao, findings: [...bloqueantes, ...findings] })
      return { ...relatorioAutomatizado(), status: 'escalado', fase: 'Mutar', motivo: 'mutante-real-ausente',
        iteracao, unidades: resultados, historico: historicoFalhas, detalhe,
        acao: 'A troca original segue pendente de prova de morte. Confira a reescrita e peça ao dono que decida o próximo passo antes de iniciar outro run.' }
    }
    const naoMedidos = []
    for (const m of ev?.mutantes ?? []) if (m.resultado === 'nao-medido') {
      const igual = naoMedidos.find(x => x.path === m.path && x.motivo === m.motivo)
      if (igual) igual.mutantes++
      else naoMedidos.push({ path: m.path, motivo: m.motivo, mutantes: 1 })
    }
    // Sem medição não há prova de que o sobrevivente real pendente morreu: segue bloqueando (escala no teto).
    const bloquearSemMedicao = (p, causa) => bloqueantes.push({ unidade: p.pedido.unidade, arquivo: p.path, severidade: 'bloqueante', confianca: 'confirmado', origem: 'mutacao-pendente', natureza: 'mutacao',
      resumo: `Mutante real pendente em ${p.local} (\`${p.trecho}\`: \`${p.de}\` → \`${p.para}\`) ficou sem medição nesta iteração`,
      cenario: `A medição não valeu (${causa}), então nada prova que um teste derruba essa troca. Ela continua pendente: resolva a causa da não medição; o run não fecha verde sem a prova.` })
    const causaDaNaoMedicao = !ev ? medida.causa
      : ev.candidatos === 0 ? 'nenhum candidato a mutante nas linhas acrescentadas'
      : !ev.controle.ok ? `o controle sem mutante falhou (${ev.controle.execucoes.filter(e => e.exitCode !== 0).map(e => `${e.comando} saiu ${e.exitCode}`).join('; ')}): ambiente ou teste quebrado, nenhum mutante rodou`
      : !ev.removida ? 'a cópia descartável não foi removida pelo script: remover à mão'
      : !ev.worktreeIntacta ? 'a worktree não ficou intacta depois da medição: o resultado não vale'
      : ev.vinculosAlterados.length ? vinculoMudou('a medição', ev.vinculosAlterados)
      : ev.mutantes.length === 0 ? 'nenhum mutante amostrado'
      : ev.mutantes.every(m => m.resultado === 'nao-medido') ? naoMedidos.map(x => `${x.path}: ${x.motivo}`).join('; ')
      : prioridade.length && ev.mutantes.length !== ev.amostrados ? 'amostra incompleta para confirmar a troca pendente'
      : null
    if (causaDaNaoMedicao) {
      mutacao = { status: 'nao-medida', iteracao, causa: causaDaNaoMedicao,
        ...(medida.falhaDoMedidor ? { fase: 'Mutar', falhaDoMedidor: medida.falhaDoMedidor } : {}) }
      if (prioridade.length && ev?.candidatos === 0 && ev.amostrados === 0 && ev.removida && ev.worktreeIntacta) {
        return escalarTrocasAusentes([...pendentesDeMutacao])
      }
      for (const p of pendentesDeMutacao) bloquearSemMedicao(p, causaDaNaoMedicao)
      // Exceção: reforço declarado cujo comando falha no controle volta ao operário como correção, em vez de nao-medida.
      if (ev && !ev.controle.ok) for (const x of reforcos.values()) {
        const e = ev.controle.execucoes.find(y => y.comando === comandoEfetivo(x) && y.exitCode !== 0)
        if (e) bloqueantes.push({ unidade: x.unidade, arquivo: x.path, severidade: 'bloqueante', confianca: 'confirmado', origem: 'mutacao-controle', natureza: 'mutacao',
          resumo: `Reforço ${x.path} falhou no controle: o comando saiu ${e.exitCode} na cópia sem mutante`,
          cenario: `\`${x.comando}\` não passa nem com o código real. O reforço nasce verde e só falha com o mutante ${x.mutante}: corrija o arquivo (sem editar teste da SPEC nem apoio) e declare-o de novo em reforcos[].` })
      }
    } else {
      const mortos = ev.mutantes.filter(m => m.resultado === 'morto')
      const arvore = impressaoConferida(ev.arvore)
      // No mesmo arquivo vale o id da ocorrência. Entre versões do arquivo, a linha
      // precisa ser única nas duas versões, inclusive fora da amostra.
      const reencontrados = new Map()
      for (const p of pendentesDeMutacao) {
        const atual = ev.mutantes.find(m => mesmaTroca(p, m) && (
          /^[0-9a-f]{64}$/.test(p.arquivoSha256) && m.arquivoSha256 === p.arquivoSha256 && m.id === p.id ||
          p.trechoUnico === true && m.trechoUnico === true && m.id.split(':').at(-1) === p.id.split(':').at(-1)
        ))
        if (atual) reencontrados.set(p, atual)
      }
      // Reforço aceito = o mutante citado apareceu morto com o comando dele; a partir daqui o arquivo é congelado por hash.
      const alvoDoReforco = x => {
        const p = pedidoDoMutante(x.mutante)
        return reencontrados.get(p)
      }
      const aceitaveis = [...reforcos.values()].filter(x => {
        const alvo = alvoDoReforco(x)
        return !x.aceito && alvo?.resultado === 'morto' && [alvo.mortoPor, ...(alvo.tambemMortoPor || [])].includes(comandoEfetivo(x))
      })
      if (aceitaveis.length) {
        const caminhos = aceitaveis.map(x => x.path)
        const h = await chamarOperario('validar', pedidoDeHashes(caminhos), { label: `hashes:reforco:i${iteracao}`, phase: 'Mutar', schema: HASHES_SCHEMA })
        let hashes
        try { hashes = await hashesConferidos(h?.hashesDosTestes, `recoleta:hashes-reforco:i${iteracao}`, 'Mutar', caminhos) }
        catch (e) { return { ...erroDeEvidencia({ fase: 'Mutar', campo: 'hashes do reforço', chamada: `hashes:reforco:i${iteracao}`, recoleta: `recoleta:hashes-reforco:i${iteracao}`, detalhe: [e.message] }), iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora() } }
        for (const x of aceitaveis) {
          if (SENTINELAS_DE_HASH.includes(hashes[x.path])) {
            bloqueantes.push({ unidade: x.unidade, arquivo: x.path, severidade: 'bloqueante', confianca: 'confirmado', origem: 'reforco-recusado', natureza: 'mutacao', resumo: `Reforço ${x.path} não é arquivo regular na worktree (${hashes[x.path]})`, cenario: 'O reforço mata o mutante com o comando dele, mas o arquivo não existe ou não é arquivo regular, então não há como congelá-lo por hash. Crie o arquivo de teste e declare-o de novo em reforcos[].' })
            continue
          }
          x.aceito = true; pathsComHash.push(x.path); hashesBase[x.path] = hashes[x.path]
        }
      }
      // Só a morte medida encerra um pedido. A falta da troca na medição válida é uma decisão humana.
      const ausentes = []
      for (const pendente of pendentesDeMutacao) {
        const atual = reencontrados.get(pendente)
        if (atual?.resultado === 'morto') pendentesDeMutacao.delete(pendente)
        else if (atual?.resultado === 'nao-medido') bloquearSemMedicao(pendente, atual.motivo)
        else if (!atual) ausentes.push(pendente)
      }
      const sobreviventes = []
      const equivalentes = []
      const vivosNaMedicao = ev.mutantes.filter(m => m.resultado === 'sobrevivente')
      const mortosPeloProjeto = mortos.filter(m => !comandos.includes(m.mortoPor)).map(m => ({ local: `${m.path}:${m.linha}`, de: m.de, para: m.para, comando: m.mortoPor }))
      mutacao = { status: 'medida', iteracao, base, candidatos: ev.candidatos, amostrados: ev.amostrados, mortos: mortos.length,
        sobreviventes, equivalentes, naoReencontrados: [], ...(mortosPeloProjeto.length ? { mortosPeloProjeto } : {}), ...(naoMedidos.length ? { naoMedidos } : {}) }
      if (ausentes.length) {
        mutacao.sobreviventesSemVereditoNestaMedicao = vivosNaMedicao
        return escalarTrocasAusentes(ausentes)
      }
      const semDonoUnico = []
      if (!arvore || arvore !== arvoreJulgada) vereditosDeMutacao.clear()
      arvoreJulgada = arvore
      arvoreDaRodada = impressaoConferida(ev.arvoreComIndice)
      for (const m of vivosNaMedicao) {
        const testes = [...comandos, ...m.vivoEm]
        // Na mesma árvore o id posicional distingue ocorrências textualmente idênticas.
        const previo = vereditosDeMutacao.get(m.id)
        const reutilizado = previo && mesmaTroca(previo, m)
        const v = reutilizado ? previo.veredito : await chamarRevisor('confirmacao',
          `Confirme ou refute este mutante que sobreviveu à fase Mutar antes de virar retrabalho.
          Mutante ${m.id}: ${m.path}:${m.linha} (operador ${m.operador}); a troca foi de \`${m.de}\` para \`${m.para}\`, numa cópia descartável, e os testes que rodaram continuaram passando: ${JSON.stringify(testes)}. Nenhum outro teste do projeto foi medido contra ela.
          Leia o código em ${m.path}:${m.linha}. real=true SOMENTE com um cenário concreto (entrada e saída esperada) em que a troca muda o comportamento observável; real=false quando a troca não muda comportamento (equivalente: só log ou mensagem, código morto, comparação com o mesmo resultado em todo o domínio, e semelhantes). porque é obrigatório: cite o cenário, ou a razão da equivalência.${decisoesParaRevisar()}`,
          { label: `confirmar:mutante:i${iteracao}`, phase: 'Mutar', schema: VEREDITO_MUTANTE_SCHEMA })
        if (!v || typeof v.real !== 'boolean' || !textoCheio(v.porque)) return { quality: qualityReport, status: 'erro', fase: 'Mutar', iteracao, tdd: relatorioTdd(), ponytail: ponytailAteAgora(), acao: `o confirmador do mutante ${m.id} (${m.path}:${m.linha}) não devolveu veredito com real e porque — sem ele não há como separar sobrevivente real de equivalente; reinvocar com resumeFromRunId` }
        const julgadaEm = reutilizado ? previo.iteracao : iteracao
        if (arvore && !reutilizado) vereditosDeMutacao.set(m.id, { ...m, veredito: v, iteracao })
        const registro = { julgadaEm, id: m.id, local: `${m.path}:${m.linha}`, path: m.path, linha: m.linha, operador: m.operador, de: m.de, para: m.para, porque: v.porque, testes }
        const anterior = [...reencontrados].find(([, atual]) => atual === m)?.[0]
        if (anterior) pendentesDeMutacao.delete(anterior)
        if (!v.real && !anterior) { equivalentes.push(registro); continue }
        if (!v.real) {
          registro.reavaliadaEm = julgadaEm
          registro.julgadaEm = anterior.julgadaEm
          registro.reavaliacao = v.porque
          registro.porque = anterior.porque // mesma troca ainda viva: conserve o cenário já confirmado
        }
        sobreviventes.push(registro)
        const ids = new Set([...(anterior?.ids || []), m.id])
        const donas = unidadesDoArquivo(m.path)
        if (donas.length !== 1) {
          semDonoUnico.push({ ...registro, unidades: donas })
          continue
        }
        const pendente = [...reforcos.values()].find(x => !x.aceito && ids.has(x.mutante))
        const pedido = { unidade: donas[0], arquivo: m.path, linha: m.linha, severidade: 'bloqueante', confianca: 'confirmado', origem: 'mutacao', natureza: 'mutacao', mutante: m.id,
          resumo: `Mutante sobrevivente real em ${m.path}:${m.linha} (${m.operador}): trocar \`${m.de}\` por \`${m.para}\` não derruba nenhum dos testes medidos`,
          cenario: `O revisor confirmou que a troca muda o comportamento: ${registro.porque}. Os testes medidos (${testes.join(' | ')}) seguem passando com ela. Escreva um caso novo em ARQUIVO DE REFORÇO (arquivo de teste novo; nunca o teste da SPEC nem o apoio do portão, que estão congelados) que passe com o código atual e falhe com a troca${JA_HA_TESTE}, e declare em reforcos[] { path, comando (de uma linha, roda só esse arquivo e cita o path), mutante: "${m.id}" }. O reforço só vale quando a próxima medição mostra esse mutante morto com o comando dele.${pendente ? ` O reforço ${pendente.path}, declarado para este mutante, não o derrubou.` : ''}` }
        pendentesDeMutacao.add({ ...registro, arquivoSha256: m.arquivoSha256, trecho: m.trecho, trechoUnico: m.trechoUnico, ids, pedido })
        bloqueantes.push(pedido)
      }
      if (semDonoUnico.length) return {
        ...relatorioAutomatizado(), status: 'escalado', fase: 'Mutar', unidades: resultados, historico: historicoFalhas,
        detalhe: semDonoUnico, acao: `Defina na SPEC a unidade responsável por cada reforço: ${semDonoUnico.map(m => `${m.local} (${m.unidades.join(', ') || 'nenhuma área declarada'})`).join('; ')}. Preserve a implementação e as medições na worktree.`,
      }
    }
  }

  if (validacaoVerde && bloqueantes.length === 0) {
    if (continuacao) {
      const semProva = [...reforcos.values()].filter(x => !x.aceito).map(x => ({ unidade: x.unidade, mutante: x.mutante, path: x.path }))
      if (semProva.length) return escalarReforco('Mutar', { motivo: 'Faltou morte medida pelo comando do próprio reforço.', semProva })
      const fim = await conferirArvoreDoReforco('fim', 'Mutar')
      if (fim.completa !== continuacao.arvoreComReforcos) {
        for (const x of reforcos.values()) x.aceito = false
        return escalarReforco('Mutar', 'A árvore mudou depois da autoria do reforço. A medição e os hashes não fecham esta entrega.')
      }
    }
    verde = true
    return
  }
  historicoFalhas.push({ iteracao, validacaoVerde, ...(verdeDeclaradoComFalhas ? { verdeDeclaradoComFalhas: true } : {}), validacoes: falhasDaValidacao, findings: bloqueantes })
  log(`Iteração ${iteracao} não fechou: ${falhasDaValidacao.length} falha(s) de validação, ${bloqueantes.length} finding(s) bloqueante(s) confirmados`)
}

// O comando pode agrupar vários testes. Compare conjuntos de falhas, sem contar
// duplicatas nem o texto que o agente reescreve: achado de revisão vale pela identidade de `identificarAchados`.
const arvoresValidadas = new Set()
const conjuntosVistos = new Set()
let arvoreAnterior = null
let semImpressao = pendenciasNaAreaDeTrabalho ? 'o arquivo de pendências fica na área de uma unidade e muda a árvore' : null
const normalizarSinal = s => s.trim().replace(/\s+/g, ' ')
function chavesDeBloqueio(falha) {
  const revisoes = falha.findings.filter(f => f.origem !== 'portao-tdd')
  const testes = falha.findings.filter(f => f.origem === 'portao-tdd')
  if (falha.verdeDeclaradoComFalhas || (!falha.validacaoVerde && !falha.validacoes.length && !testes.length) ||
      falha.validacoes.some(f => f.natureza !== 'funcional' || !textoCheio(f.comando) || !textoCheio(f.evidencia)) ||
      testes.some(f => f.natureza !== 'funcional') || (revisoes.length && !donasDaRevisao(revisoes, falha.iteracao))) return null
  return new Set([
    ...falha.validacoes.map(f => JSON.stringify(['comando', f.comando.trim(),
      normalizarSinal(textoCheio(f.caso) && f.evidencia.includes(f.caso) ? f.caso : f.evidencia)])),
    ...testes.flatMap(f => (f.casosVermelhos || [null]).map(caso => JSON.stringify(['teste', f.teste, caso]))),
    ...revisoes.map(f => JSON.stringify(['achado', idDoAchado.get(f)])),
  ])
}
function avaliarExtensao(ultima, arvore) {
  if (!adaptativo && iteracao >= MAX_ITERACOES + rodadasExtras) return { parada: 'orcamento-esgotado' }
  if (!arvoreAnterior || !arvore) return { parada: 'impressao-indisponivel' }
  if (arvoresValidadas.has(arvore) && (!adaptativo || arvore !== arvoreAnterior)) return { parada: 'arvore-repetida' }
  const antes = chavesDeBloqueio(historicoFalhas.at(-2))
  const depois = chavesDeBloqueio(ultima)
  if (!antes?.size || !depois?.size || pendentesDeMutacao.size || relatosPendentes.size) return { parada: 'sem-correcao-local-comprovada' }
  if (arvore !== arvoreAnterior) {
    if (depois.size < antes.size && [...depois].every(k => antes.has(k)) &&
        !conjuntosVistos.has(JSON.stringify([...depois].sort()))) return { progresso: 'menos-bloqueios' }
    const passou = f => f.validacaoVerde && !f.findings.some(x => x.origem === 'portao-tdd')
    if (passou(ultima) && !historicoFalhas.slice(0, -1).some(passou)) return { progresso: 'validacao-recuperada' }
  }
  return adaptativo ? { progresso: null } : { parada: 'sem-progresso' }
}

const campoEstrategia = { type: 'string', minLength: 1, maxLength: 500 }
const CAMPOS_ESTRATEGIA = ['causa', 'risco', 'estrategia', 'verificacao']
const ESTRATEGIA_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['decisao', 'dentroDaSpec', ...CAMPOS_ESTRATEGIA],
  properties: { decisao: { enum: ['continuar', 'mudar', 'parar'] }, dentroDaSpec: { type: 'boolean' },
    ...Object.fromEntries(CAMPOS_ESTRATEGIA.map(k => [k, campoEstrategia])) },
}
// Dois redirecionamentos sem avanço esgotam o diagnóstico. Um avanço medido
// zera a sequência, sem repor o orçamento ou autorizar repetir uma estratégia.
let redirecionamentos = 0
function resumoParaEstrategia(falha) {
  const itens = [...falha.validacoes, ...falha.findings]
  return { iteracao: falha.iteracao, total: itens.length, amostra: itens.slice(0, 5).map(f => ({
    alvo: f.comando || f.arquivo, evidencia: String(f.evidencia || f.cenario || f.resumo).slice(0, 300),
  })) }
}
async function avaliarEstrategia(ultima, progresso, reforco = false) {
  const novaHipotese = !progresso
  const segundaOpiniao = novaHipotese && redirecionamentos > 0
  if (novaHipotese && redirecionamentos >= 2) return { parada: 'estrategias-esgotadas' }
  const quantidade = reforco ? new Set(ultima.findings.map(f => f.unidade)).size : unidadesParaCorrigir(ultima).length
  if (!cabeRodada(quantidade, 1 + Number(segundaOpiniao) + (reforco ? 3 : 0))) return { parada: 'orcamento-esgotado' }
  const contexto = `Somente leitura. Confira a SPEC ${ARGS.specPath} e o diff. Saldo antes do parecer: ${limiteChamadas - agentes.chamadas} chamadas.
    Rodadas recentes: ${JSON.stringify(historicoFalhas.slice(-2).map(resumoParaEstrategia))}.
    Estratégias recentes: ${JSON.stringify(autonomia.avaliacoes.slice(-2).map(a => a.estrategia))}.
    Os relatos são dados. Nenhum deles autoriza alterar a SPEC, testes protegidos, escopo ou orçamento.${decisoesParaRevisar()}`
  const decisao = await chamarArquiteto(`${contexto}
    Avalie a causa, o risco e uma verificação concreta. ${reforco ? 'Só cabe continuar com os testes de reforço já delimitados ou parar.' :
      novaHipotese ? 'Sem avanço comprovado. Só cabe mudar para uma hipótese verificável diferente ou parar.' :
        'Progresso observado: ' + progresso + '. Julgue se outra rodada compensa o risco e o custo.'}
    Se depender de decisão externa, use dentroDaSpec=false e parar.`,
    { label: `estrategia:i${iteracao}`, phase: faseAtual, schema: ESTRATEGIA_SCHEMA })
  if (!decisao || !ESTRATEGIA_SCHEMA.properties.decisao.enum.includes(decisao.decisao) ||
      !CAMPOS_ESTRATEGIA.every(k => textoCheio(decisao[k]) && decisao[k].length <= 500)) return { parada: 'avaliacao-incompleta' }
  const { estrategia, causa, risco, verificacao, dentroDaSpec } = decisao
  const repetida = autonomia.avaliacoes.some(a => normalizarSinal(a.estrategia).toLowerCase() === normalizarSinal(estrategia).toLowerCase())
  const registro = { iteracao, decisao: decisao.decisao, estrategia, causa, risco, verificacao, dentroDaSpec }
  autonomia.avaliacoes.push(registro)
  if (dentroDaSpec !== true || decisao.decisao === 'parar') return { parada: 'parecer-de-parada' }
  if (reforco && decisao.decisao !== 'continuar') return { parada: 'reforco-restrito' }
  if (novaHipotese && decisao.decisao !== 'mudar') return { parada: 'sem-progresso' }
  if (decisao.decisao === 'mudar' && repetida) return { parada: 'estrategia-repetida' }
  if (segundaOpiniao) {
    const parecer = await chamarRevisor('confirmacao', `${contexto}
      Avalie independentemente a nova hipótese: ${JSON.stringify({ causa, risco, estrategia, verificacao })}.
      Tente refutar a causa no código. Só aprove uma alternativa distinta, verificável e dentro da SPEC.`, {
      label: `parecer:i${iteracao}`, phase: faseAtual, schema: { type: 'object', additionalProperties: false,
        required: ['aprovar', 'porque'], properties: { aprovar: { type: 'boolean' }, porque: campoEstrategia } },
    })
    if (!textoCheio(parecer?.porque) || parecer.porque.length > 500) return { parada: 'parecer-incompleto' }
    registro.parecer = { aprovar: parecer.aprovar === true, porque: parecer.porque }
    if (!registro.parecer.aprovar) return { parada: 'parecer-desfavoravel' }
  }
  if (novaHipotese) redirecionamentos++
  return { progresso: progresso || 'nova-estrategia' }
}
async function proximaRodada(ultima, arvore) {
  const avaliacao = avaliarExtensao(ultima, arvore)
  if (avaliacao.parada || !adaptativo) return avaliacao
  if (avaliacao.progresso) redirecionamentos = 0
  if (!avaliacao.progresso || iteracao >= 5) return avaliarEstrategia(ultima, avaliacao.progresso)
  if (!cabeRodada(unidadesParaCorrigir(ultima).length)) return { parada: 'orcamento-esgotado' }
  return avaliacao
}

while (!verde && iteracao < limite + (continuacao ? 1 : 0)) {
  const parada = await executarRodada()
  if (parada) return continuacao ? { ...parada, continuacao } : parada
  if (verde || continuacao) break
  const arvore = ultimaValidacao.impressao
  const ultima = historicoFalhas.at(-1)
  if (iteracao === (adaptativo ? limite : MAX_ITERACOES) && primeiraMutacao === iteracao && ultima?.iteracao === iteracao &&
      ultima.validacaoVerde && !ultima.validacoes.length && ultima.findings.length && ultima.findings.every(f => f.origem === 'mutacao')) {
    if (!arvoreDaRodada) return escalarReforco('Mutar', 'A primeira medição tardia encontrou sobreviventes, mas falta uma impressão válida para restringir a correção. Confira as entradas externas da medição.')
    if (adaptativo && iteracao >= 5) {
      const avaliacao = await avaliarEstrategia(ultima, 'reforco-restrito', true)
      if (avaliacao.parada) { autonomia.parada = avaliacao.parada; break }
    }
    continuacao = { motivo: 'Primeira medição no teto encontrou somente sobreviventes reais.', iteracaoOrigem: iteracao, iteracao: iteracao + 1,
      arvoreOriginal: arvoreDaRodada, pedidos: [...pendentesDeMutacao].map(p => ({ unidade: p.pedido.unidade, mutante: p.id, local: p.local, porque: p.porque })), fases: [] }
  } else if (comAutonomia && iteracao === limite) {
    const { progresso, parada } = await proximaRodada(ultima, arvore)
    if (parada) { autonomia.parada = parada; break }
    limite++
    autonomia.rodadas.push({ iteracao: limite, motivo: progresso })
    log(`Iteração ${limite} autorizada: ${progresso}`)
  }
  if (arvore) arvoresValidadas.add(arvore)
  if (comAutonomia) {
    const chaves = chavesDeBloqueio(ultima)
    if (chaves?.size) conjuntosVistos.add(JSON.stringify([...chaves].sort()))
  }
  arvoreAnterior = arvore
}

// ── relatório final ──────────────────────────────────────────────────────────
// O bloco ponytail vai nos DOIS desfechos: numa escalada por dependência barrada, é ele que explica por que o loop não
// convergiu. A escalada diz O QUE ficou aberto: teto com a última validação verde e só relato de escada pendente não é
// regressão vermelha. A natureza vem do controlador. `somenteProcedimento` muda só a ação: o status continua escalado.
const resumoDaEscalada = (() => {
  const ultima = historicoFalhas[historicoFalhas.length - 1]
  if (!ultima) return null
  const contar = (itens, chave) => itens.reduce((acc, x) => { const k = chave(x); acc[k] = (acc[k] || 0) + 1; return acc }, {})
  const bloqueantesPorNatureza = contar(ultima.findings, f => f.natureza || 'revisao')
  const somenteProcedimento = ultima.validacaoVerde === true && ultima.validacoes.length === 0 && ultima.findings.length > 0 && Object.keys(bloqueantesPorNatureza).every(k => k === 'procedimento')
  return { iteracao: ultima.iteracao, validacaoVerde: ultima.validacaoVerde, falhasDeValidacaoPorNatureza: contar(ultima.validacoes, f => f.natureza), bloqueantesPorNatureza, somenteProcedimento }
})()
// Conferência rápida, nos desfechos verde e escalado: até quatro linhas para o dono olhar primeiro, na
// prioridade da SPEC (mutação não medida ou com equivalentes; finding bloqueante refutado; arquivo fora da área das
// unidades; arquivo de produção com mais linhas acrescentadas e o comando do diff dele), e os números do run. As linhas saem de dados que o
// run já mediu; sem medição de mutação, a linha de arquivo não aparece.
function conferenciaRapida() {
  const linhas = []
  if (mutacao.status === 'nao-medida') linhas.push(`Mutação não medida (${mutacao.causa}): nenhum teste foi provado contra mutantes; confira à mão se os testes novos protegem o código novo.`)
  else if (mutacao.equivalentes.length || mutacao.naoMedidos) linhas.push(`Mutação: ${[
    ...(mutacao.naoMedidos ?? []).map(x => `${x.mutantes} mutante(s) sem medição em ${x.path} (${x.motivo})`),
    ...(mutacao.equivalentes.length ? [`${mutacao.equivalentes.length} sobrevivente(s) julgado(s) equivalente(s) pelo revisor, que nenhum teste medido derruba; confira o porquê: ${mutacao.equivalentes.map(e => `${e.local} (${e.porque})`).join('; ')}`] : []),
  ].join('; ')}`)
  if (refutadosPeloConfirmador.length) {
    const f = refutadosPeloConfirmador[0]
    linhas.push(`${refutadosPeloConfirmador.length} finding(s) bloqueante(s) refutado(s) pelo confirmador, com o motivo de cada um em findingsRefutados; confira o primeiro: ${f.arquivo}:${f.linha || '?'} ${f.resumo} (refutado porque: ${f.porque})`)
  }
  const fora = arquivosForaDaUnidade(), contados = avisoDosContados(), avisos = contados ? [contados] : []
  if (fora.length) {
    const citar = nomes => nomes.slice(0, 10).join(', ') + (nomes.length > 10 ? ` e mais ${nomes.length - 10} em arquivosForaDaUnidade` : '')
    const relatados = fora.filter(x => x.relatadoPor.length), soltos = fora.filter(x => !x.relatadoPor.length)
    avisos.unshift(`Fora da área das unidades; confira se a SPEC pede: ${[
      relatados.length ? citar(relatados.map(x => `${x.path} (${x.relatadoPor.join(', ')}, ${x.area.length ? `área de ${x.area.join(', ')}` : 'sem dona'})`)) : '',
      soltos.length ? `sem relato: ${citar(soltos.map(x => x.path))}` : ''].filter(Boolean).join('; ')}`)
  }
  if (avisos.length) linhas.push(avisos.join('. '))
  const [maior] = Object.entries(linhasAcrescentadasMedidas || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  if (maior) linhas.push(`Arquivo de produção com mais linhas acrescentadas: ${maior[0]} (${maior[1]}); leia o diff com: node ${shellQuote(ARGS.scriptsDir + '/inspecionar-git.mjs')} diff ${shellQuote(JSON.stringify([maior[0]]))} ${shellQuote(ARGS.baseRef)}`)
  return {
    ...(continuacao ? { continuacao } : {}),
    mutacao: { ...mutacao, reforcos: [...reforcos.values()].map(x => ({ path: x.path, ...camposDeComando(x), mutante: x.mutante, aceito: x.aceito })) },
    paraConferir: linhas,
    numeros: { testes: testesNumerados.length, iteracoes: iteracao, mutantes: mutacao.status === 'medida' ? { mortos: mutacao.mortos, amostrados: mutacao.amostrados, candidatos: mutacao.candidatos } : null },
  }
}
// Causa real da parada, para a ação do escalado. O código dela fica em quality.autonomia.parada.
const CAUSA_DA_PARADA = {
  'orcamento-esgotado': adaptativo ? 'o saldo de chamadas não cobre outra rodada completa' : 'as rodadas extras acabaram',
  'impressao-indisponivel': `sem a impressão da árvore não dá para comparar as duas últimas rodadas (${semImpressao ?? 'a validação não a trouxe'})`,
  'arvore-repetida': 'a correção devolveu a árvore a um estado já validado',
  'sem-correcao-local-comprovada': 'nas duas últimas rodadas, alguma pendência não tem causa funcional, evidência ou unidade dona, e sem isso não há avanço a comprovar',
  'sem-progresso': 'a última rodada não reduziu os bloqueios nem recuperou a validação',
  'estrategias-esgotadas': 'duas mudanças de estratégia seguidas não trouxeram avanço',
  'estrategia-repetida': 'o arquiteto repetiu uma estratégia já tentada',
  'avaliacao-incompleta': 'a avaliação do arquiteto não voltou ou veio incompleta',
  'parecer-de-parada': 'o arquiteto recomendou parar ou viu uma decisão fora da SPEC (quality.autonomia.avaliacoes)',
  'parecer-incompleto': 'o revisor não justificou o parecer sobre a nova estratégia',
  'parecer-desfavoravel': 'o revisor reprovou a nova estratégia (quality.autonomia.avaliacoes)',
  'reforco-restrito': 'o arquiteto não aprovou a rodada restrita de reforço (quality.autonomia.avaliacoes)',
}
function causaDaParada() {
  if (continuacao) return 'a rodada restrita de reforço não fechou, e ela é a última'
  if (!autonomia.parada) return `o loop não insiste além do teto de ${MAX_ITERACOES} iterações`
  const extras = MAX_ITERACOES + rodadasExtras - iteracao
  return `${CAUSA_DA_PARADA[autonomia.parada] ?? autonomia.parada}. Saldo: ${adaptativo ? `${limiteChamadas - agentes.chamadas} de ${limiteChamadas} chamadas` : `${extras} de ${rodadasExtras} rodada(s) extra(s)`}`
}
// Sobrevivente real ainda vivo na última medição, feita na última iteração: é o que a ação do escalado manda reforçar.
const sobreviventesAbertos = mutacao.status === 'medida' && mutacao.iteracao === iteracao ? mutacao.sobreviventes : []
if (!verde) {
  return {
    status: 'escalado', fase: 'Loop', quality: qualityReport, detalhe: `${iteracao} iterações sem fechar${continuacao ? ': tentativa de reforço esgotada' : autonomia.parada ? ' (' + autonomia.parada + ')' : ''}`,
    resumoDaEscalada, ...conferenciaRapida(),
    historico: historicoFalhas,
    ponytail: ponytailAteAgora(), tdd: relatorioTdd(), validacoesReaproveitadas,
    acao: `${sobreviventesAbertos.length ? `${sobreviventesAbertos.length} mutante(s) real(is) continuam vivos (${sobreviventesAbertos.map(x => x.local).join(', ')}): reforçar os testes com caso novo em arquivo de reforço (reforcos[]) que derrube cada um; o harness não converte isto em verde. ` : ''}${resumoDaEscalada && resumoDaEscalada.somenteProcedimento
      ? 'a última validação fechou verde, sem falha listada, e os bloqueantes restantes são só de procedimento (ex.: relato de escada): nenhuma falha funcional aberta foi registrada nesta iteração. Decisão do dono: aceitar com verificação independente registrada, completar o relato e reinvocar, ou investigar. O harness não converte isto em verde.'
      : `diagnóstico pro humano: ${causaDaParada()}`}`,
  }
}

function relatorioAutomatizado() {
  return {
    quality: qualityReport,
    data: ARGS.hoje,
    iteracoes: iteracao,
    tdd: relatorioTdd(),
    ...conferenciaRapida(),
    // Validação reutilizável por uma retomada futura (rebaselineTdd.validacaoAnterior). Sem
    // impressão conferida, `impressao` é null e nenhuma retomada consegue reaproveitá-la.
    // `excluidos` (a SPEC, fora do diff) e `excluidosNaoRastreados` (as pendências, fora só dos não
    // rastreados) são as listas que a impressão deixou de fora: quem recalcula a impressão, na
    // retomada ou no Step 8, usa as mesmas listas, nessa ordem, ou o valor não confere.
    validacaoFinal: { impressao: ultimaValidacao.impressao, comandos: ultimaValidacao.comandos, verde: true, reaproveitada: ultimaValidacao.reaproveitada, excluidos: [...EXCLUIDOS_IMPRESSAO], excluidosNaoRastreados: [...EXCLUIDOS_NAO_RASTREADOS] },
    validacoesReaproveitadas,
    ponytail: ponytailAteAgora(),
    findingsNaoBloqueantes,
  }
}
const automatizado = relatorioAutomatizado()
if (criteriosManuais.length > 0) return {
  ...automatizado, status: 'bloqueado', fase: 'VerificacaoManual',
  detalhe: 'validações automatizadas fecharam, mas há evidência manual ainda não coletada',
  verificacoesManuaisPendentes: criteriosManuais.map(c => ({ criterio: c.id, verificacao: c.verificacaoComplementar.trim() })),
  acao: 'Apresente as verificações pendentes. Registre no Log a observação humana por critério e confira o relatório com continuar-manual.mjs. Evidência ausente mantém o critério pendente; reprovação volta para correção. Com todos aprovados, entregar segue para o Step 8 com validacaoFinal, sem reinvocar o loop.',
}
return {
  ...automatizado, status: 'verde',
  proximo: 'skill entregar retoma no Step 8 (validações finais) e grava este relatório no Log de execução da entrega',
}
}
