export const meta = {
  name: 'mimyr-gerar-curso',
  description: 'Harness do gerar-curso: portão de estrutura, um escritor por capítulo, checks mecânicos e revisão adversarial — invariantes em código, não em prosa',
  whenToUse: 'Invocado pela skill gerar-curso do mimyr com estrutura aprovada pelo humano, perfil de custo escolhido e opt-in multi-agente. Não usar sem esses três.',
  phases: [
    { title: 'Estrutura', detail: 'validar o portão: critérios por capítulo fechados antes de qualquer prosa' },
    { title: 'Escrever', detail: 'um escritor por capítulo; paralelo conforme o perfil' },
    { title: 'Checks', detail: 'scripts mecânicos do plugin (acentos, travessão, SVG, links)' },
    { title: 'Revisar', detail: 'lentes adversariais sequenciais; findings bloqueantes confirmados antes de reescrita' },
  ],
}

// Paths do workspace resolvem na skill pela regra única de
// references/defaults.md: CLAUDE.md do workspace → defaults local_* do usuário →
// convenção descoberta no cwd → default documentado. Literais abaixo são ilustrativos do
// default; o harness recebe paths resolvidos nos args e nunca lê configuração.

// ── args esperados (montados pela skill gerar-curso) ─────────────────────────
// {
//   cursoDir:      string — diretório do curso relativo ao cwd do workspace (./courses/<curso>)
//   workspaceRoot?: string — cwd absoluto da sessão; necessário ao misturar paths do workspace
//                  relativos e absolutos. Não é obtido pelo sandbox nem prova identidade física.
//   estruturaPath: string — path da estrutura APROVADA (./courses/<curso>/estrutura.md).
//                  Autoria/aprovação são da skill com o humano — o harness só valida (espelho
//                  do odin: SPEC autorada na entregar, harness valida).
//   retomarCapitulos?: [{id, arquivo}] — capítulos existentes do run anterior conferidos
//                  pela sessão. Passam direto aos checks. Só reescrever:true autoriza correção.
//   perfil:        'economico' | 'balanceado' | 'maximo'
//   scriptsDir:    string — ${CLAUDE_PLUGIN_ROOT}/scripts JÁ EXPANDIDO pela skill. Este script
//                  não tem filesystem nem env — quem resolve paths e lê defaults é a sessão.
//   templatesDir: string — diretório resolvido pela skill; default ./templates.
//   proibirTravessao?: boolean — a skill lê o perfil de voz e decide; o mecânico não o recebe.
//                  Ausente: o check não roda e o relatório diz isso em `avisos`.
//   palavrasConferidas?: [string] — palavras que o corretor de acentos deve ignorar (--ignorar).
//   python:        string — python do venv do workspace (ex.: .venv/bin/python). A skill valida
//                  o venv ANTES de invocar: sem venv os checks quebrariam por defeito de setup,
//                  não do conteúdo, e o run "falharia" mentindo (lição da Fase 5 do megaplano).
//   hoje:          string — data ISO passada de fora (Date.now não existe aqui)
//   tiering?:      { modelos?: {step: modelo}, efforts?: {step: effort} } — OPCIONAL. Montado
//                  pela SKILL a partir de ~/.claude/mimyr/defaults.md (campos gerar_curso_*).
//                  Steps e valores aceitos: ver MODELOS_STEP. Enforcement em código, não
//                  convenção: promoção só dentro do papel (escrever: sonnet→opus, dirigida por
//                  gerar_curso_escritor), rebaixamento só nos steps mecânicos whitelisted
//                  (checks; estrutura sob opt-in) e só pra haiku. Pedido fora disso é IGNORADO
//                  e registrado em `modelos.recusados` — nunca aplicado em silêncio.
// }

const PERFIS = {
  economico:  { paralelo: false, lentes: ['didatica'] },
  balanceado: { paralelo: true,  lentes: ['didatica', 'voz'] },
  maximo:     { paralelo: true,  lentes: ['didatica', 'voz', 'precisao-tecnica'] },
}

const MAX_ITERACOES = 3
// Teto de concorrência dos escritores (perfis balanceado/máximo). `parallel()` sem lote
// despachava TODOS os capítulos de uma vez — curso de 12 capítulos = 12 escritores simultâneos,
// sem nada no plano de custo dizendo isso. Achado da auditoria de 2026-09-01 (espelho do odin).
const PARALELO_MAX = 4

// ── tiering de modelo/effort por step ────────────────────────────────────────
// A unidade de configuração é o STEP, não o agente: cada chamada pertence a um step nomeado,
// com papel fixo, modelo default e lista FECHADA de permitidos. Diferença deliberada pro odin:
// `escrever` permite promoção sonnet→opus (decisão de design aprovada em 2026-07-24 — conteúdo
// na voz do autor pode justificar o tier acima; quem liga é o default gerar_curso_escritor).
// Haiku só em `checks` (default) e `estrutura` (opt-in — o step tem julgamento: extração de
// contratos e critérios; erro nele envenena o run inteiro, então o default fica no piso do
// papel). Revisão é Opus sempre — julgamento adversarial não aceita o porão. O effort também
// tem piso nos steps de julgamento: travar só o modelo deixa o effort como alavanca destravada
// (lição da revisão adversarial do odin 2.3.1).
const MODELOS_STEP = {
  estrutura:   { papel: 'escritor', padrao: 'sonnet', permitidos: ['sonnet', 'haiku'], effort: null },
  escrever:    { papel: 'escritor', padrao: 'sonnet', permitidos: ['sonnet', 'opus'],  effort: null },
  checks:      { papel: 'mecanico', padrao: 'haiku',  permitidos: ['haiku', 'sonnet'], effort: 'low' },
  lente:       { papel: 'revisor',  padrao: 'opus',   permitidos: ['opus'],            effort: 'high', effortPiso: 'high' },
  confirmacao: { papel: 'revisor',  padrao: 'opus',   permitidos: ['opus'],            effort: 'high', effortPiso: 'high' },
}
const EFFORTS_VALIDOS = ['low', 'medium', 'high', 'xhigh']
const EFFORT_RANK = { low: 0, medium: 1, high: 2, xhigh: 3 }

const LENTE_PROMPT = {
  'didatica': `Lente L1 — didática, sobre o CURSO INTEIRO (progressão é julgamento entre capítulos, não dentro de um): refute a progressão (pré-requisito assumido por um capítulo que nenhum anterior ensinou — compare com os contratos da estrutura), carga cognitiva (capítulo que despeja conceitos além do seu único learning job), objetivo de aprendizagem NÃO atendido de verdade pela prosa (aparência de cobertura sem ensinar), exercício desconectado do conceito ou impraticável sem instalação.`,
  'voz': `Lente L2 — voz: julgue cada capítulo contra o perfil resolvido pelo Bragir (leia o arquivo — ele é o contrato, não opinião sua): tom, ritmo, vocabulário, pontuação e recursos retóricos conforme o perfil selecionado, sem acrescentar hábitos de outro autor.`,
  'precisao-tecnica': `Lente L3 — precisão técnica: afirmações tecnicamente corretas e verificáveis? Exemplos atuais e inspecionáveis (nada deprecado/estatística velha)? Analogias que não ensinam o conceito ERRADO? Cross-references que apontam pro lugar certo?`,
}

// ── schemas ──────────────────────────────────────────────────────────────────
const ESTRUTURA_SCHEMA = { type: 'object', additionalProperties: false, required: ['ok', 'aprovada', 'capitulos', 'capitulosComArquivoExistente'], properties: {
  ok: { type: 'boolean' }, motivo: { type: 'string' },
  aprovada: { type: 'boolean' },
  capitulos: { type: 'array', items: { type: 'object', required: ['id', 'titulo', 'arquivo', 'objetivo', 'criterios'], properties: {
    id: { type: 'string' }, titulo: { type: 'string' },
    arquivo: { type: 'string' },            // relativo ao cursoDir, ex.: modulo-1/o-que-e.html
    objetivo: { type: 'string' },           // o único learning job do capítulo
    criterios: { type: 'array', items: { type: 'string' } },
    preRequisitos: { type: 'string' },      // contrato: o que assume que capítulos anteriores ensinaram
    naoCobre: { type: 'string' },
    tom: { type: 'string' }, personas: { type: 'string' }, fontes: { type: 'string' },
    reescrever: { type: 'boolean' },
  } } },
  capitulosComArquivoExistente: { type: 'array', items: { type: 'string' } },  // todos os ids cujo arquivo já existe
  paginasDosModulos: { type: 'array', items: { type: 'object', required: ['arquivo', 'titulo'], properties: {
    arquivo: { type: 'string' }, titulo: { type: 'string' },   // relativo ao cursoDir, na ordem do índice do módulo
  } } },
} }

const ESCREVER_SCHEMA = { type: 'object', additionalProperties: false, required: ['status', 'resumo', 'arquivosTocados'], properties: {
  status: { enum: ['concluido', 'bloqueado'] },
  resumo: { type: 'string' }, motivo: { type: 'string' },
  arquivosTocados: { type: 'array', items: { type: 'string' } },
  baseArquivosTocados: { enum: ['workspace', 'curso'] },  // padrão: workspace; absolutos independem da base
  criteriosAtendidos: { type: 'array', items: { type: 'string' } },
  tempoLeituraMin: { type: 'number' },
  pendencias: { type: 'array', items: { type: 'string' } },
} }

// arquivosAnalisados alimenta a guarda de check cego (abaixo) — sem ele, um mecânico que não
// achou os arquivos devolveria {verde:true, falhas:[]} indistinguível de "tudo passou".
const CHECKS_SCHEMA = { type: 'object', additionalProperties: false, required: ['verde', 'arquivosAnalisados', 'falhas'], properties: {
  verde: { type: 'boolean' },
  arquivosAnalisados: { type: 'number' },
  avisos: { type: 'array', items: { type: 'string' } },
  falhas: { type: 'array', items: { type: 'object', required: ['comando', 'resumo'], properties: {
    comando: { type: 'string' }, arquivo: { type: 'string' }, resumo: { type: 'string' },
  } } },
} }

const REVIEW_SCHEMA = { type: 'object', additionalProperties: false, required: ['findings'], properties: {
  findings: { type: 'array', items: { type: 'object', required: ['arquivo', 'resumo', 'cenario', 'severidade', 'confianca'], properties: {
    arquivo: { type: 'string' }, capitulo: { type: 'string' }, linha: { type: 'number' },
    resumo: { type: 'string' }, cenario: { type: 'string' },
    severidade: { enum: ['bloqueante', 'nao-bloqueante'] }, confianca: { enum: ['confirmado', 'plausivel'] },
  } } },
} }

const VEREDITO_SCHEMA = { type: 'object', additionalProperties: false, required: ['real'], properties: { real: { type: 'boolean' }, porque: { type: 'string' } } }

// ── helpers ──────────────────────────────────────────────────────────────────
// Identidade LEXICAL: o Workflow não lê o filesystem. Rejeita escape e compara o path
// completo declarado; symlinks, capitalização do volume e arquivos omitidos no relato
// precisam de inspeção da sessão. Não é sandbox de escrita nem prova de identidade física.
const absoluto = p => p.startsWith('/') || /^[A-Za-z]:\//.test(p)
function pathCanonico(valor, semTraversal = false) {
  if (typeof valor !== 'string' || !valor.trim() || valor !== valor.trim() || /[\x00-\x1f]/.test(valor)) return null
  let p = valor.replace(/\\/g, '/')
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(p) && !/^[A-Za-z]:\//.test(p)) return null
  let raiz = ''
  if (/^[A-Za-z]:\//.test(p)) { raiz = `${p[0].toUpperCase()}:/`; p = p.slice(3) }
  else if (p.startsWith('//')) { raiz = '//'; p = p.slice(2) }
  else if (p.startsWith('/')) { raiz = '/'; p = p.slice(1) }
  const partes = []
  for (const parte of p.split('/')) {
    if (!parte || parte === '.') continue
    if (parte === '..') {
      if (semTraversal) return null
      if (partes.length && partes[partes.length - 1] !== '..') partes.pop()
      else if (raiz) return null
      else partes.push(parte)
    } else partes.push(parte)
  }
  return raiz + partes.join('/') || '.'
}
function arquivoRelativo(valor) {
  const p = pathCanonico(valor, true)
  return p && p !== '.' && !absoluto(p) ? p : null
}

const ESCRITOR = { agentType: 'mimyr:escritor-de-capitulo' }   // sonnet no frontmatter (piso do papel)
const REVISOR = { agentType: 'mimyr:revisor-de-curso' }        // opus no frontmatter
const MECANICO = { agentType: 'mimyr:mecanico-de-curso' }      // haiku — só steps whitelisted chegam aqui

async function emSequencia(itens, fn) {
  const out = []
  for (const item of itens) out.push(await fn(item))
  return out
}

// Paralelo com teto (PARALELO_MAX por lote). `parallel()` devolve null pro thunk que lançou;
// `seNulo(item)` transforma isso em erro NOMEADO — capítulo sumido fecharia verde sem nunca
// ter sido escrito.
async function emLotes(itens, fn, seNulo) {
  const out = []
  for (let i = 0; i < itens.length; i += PARALELO_MAX) {
    const lote = itens.slice(i, i + PARALELO_MAX)
    const r = await parallel(lote.map(x => () => fn(x)))
    out.push(...r.map((v, j) => v || seNulo(lote[j])))
  }
  return out
}

// Modelo EFETIVO por step, registrado no momento de cada execução — não inferido de flags
// globais no fim do run: um fallback tardio não pode re-rotular steps que já rodaram no tier
// certo (finding #5 do Codex na revisão hermes 1.0.1, portado pra cá em 2026-09-02). Última
// execução vence (steps repetem por iteração); step que nunca rodou reporta o configurado.
const execucoesPorStep = {}
const registrarExec = (step, modelo) => { execucoesPorStep[step] = modelo }

// agent() devolve null tanto por indisponibilidade quanto por schema inválido/timeout — e pode
// LANÇAR. Exceção vira null: todo call site trata null como desfecho estruturado, e um throw
// sem rede mataria o workflow sem status, sem fallbacks e sem modelos. Morrer sem relatório
// não é opção (invariante herdado do odin 2.3.1).
let entregarRelato = () => {}
const tentar = async (prompt, opts) => { entregarRelato(); try { return await agent(prompt, opts) } catch (e) { return null } }

// Fallbacks nas DUAS pontas do tiering, espelhando o odin: step rebaixado pra haiku roda no
// mecânico e, se a chamada não retornar, repete UMA vez no piso do papel (escritor/sonnet),
// desliga o haiku pelo resto do run e registra — o tier barato nunca aborta um run. Step
// `escrever` promovido a opus (gerar_curso_escritor) que não retornar cai pro piso sonnet do
// frontmatter, desliga a promoção pelo run e registra. O registro NÃO afirma de quem foi a
// culpa — indisponibilidade, schema inválido e timeout são indistinguíveis aqui. Um null JÁ NO
// PISO segue o tratamento normal do step (erro/bloqueio de quem chamou).
const fallbacksModelo = []
let haikuMorto = false
let promocaoEscritorMorta = false
async function chamarEscritor(step, prompt, opts) {
  const t = TIERING[step]
  const base = { ...ESCRITOR, ...(t.effort ? { effort: t.effort } : {}), ...opts }
  if (t.modelo === 'haiku' && !haikuMorto) {
    const r = await tentar(prompt, { ...base, ...MECANICO })
    if (r) { registrarExec(step, 'haiku'); return r }
    haikuMorto = true
    fallbacksModelo.push({ step, chamada: base.label, de: 'haiku (mecanico)', para: 'sonnet (escritor)', causa: 'a chamada rebaixada não retornou (agente indisponível, schema inválido ou timeout — indistinguíveis aqui); haiku desligado para o resto do run' })
    registrarExec(step, 'sonnet (fallback do haiku)')
    return await tentar(prompt, base)
  }
  if (t.modelo === 'opus' && !promocaoEscritorMorta) {
    const r = await tentar(prompt, { ...base, model: 'opus' })
    if (r) { registrarExec(step, 'opus'); return r }
    promocaoEscritorMorta = true
    fallbacksModelo.push({ step, chamada: base.label, de: 'opus (promoção)', para: 'sonnet (frontmatter)', causa: 'a chamada promovida não retornou (tier indisponível, schema inválido ou timeout — indistinguíveis aqui); promoção desligada para o resto do run' })
    registrarExec(step, 'sonnet (fallback da promoção)')
    return await tentar(prompt, base)
  }
  registrarExec(step, t.modelo === 'haiku' ? 'sonnet (haiku desligado no run)' : t.modelo === 'opus' ? 'sonnet (promoção desligada no run)' : t.modelo)
  return await tentar(prompt, base)
}

// Revisor é opus SEMPRE (MODELOS_STEP não permite outro modelo) — só o effort é configurável.
const chamarRevisor = (step, prompt, extra) => { registrarExec(step, 'opus'); return tentar(prompt, { ...REVISOR, ...(TIERING[step].effort ? { effort: TIERING[step].effort } : {}), ...extra }) }

// ── Fase 0: args válidos (falha barata antes de gastar agente) ───────────────
let ARGS = args
if (typeof ARGS === 'string') {
  try { ARGS = JSON.parse(ARGS) } catch {
    return { status: 'erro', fase: 'Args', detalhe: 'args chegou como string e não é JSON válido', acao: 'reinvocar o Workflow com args objeto: {cursoDir, estruturaPath, perfil, scriptsDir, python, hoje}' }
  }
}
if (!ARGS || typeof ARGS !== 'object' || Array.isArray(ARGS)) {
  return { status: 'erro', fase: 'Args', detalhe: `args deve ser um objeto JSON, recebi ${Array.isArray(ARGS) ? 'array' : typeof ARGS}`, acao: 'reinvocar o Workflow com args objeto: {cursoDir, estruturaPath, perfil, scriptsDir, python, hoje}' }
}
const argsFaltando = ['cursoDir', 'estruturaPath', 'perfil', 'scriptsDir', 'python'].filter(k => !ARGS[k])
if (argsFaltando.length > 0) {
  return { status: 'erro', fase: 'Args', detalhe: `args obrigatórios ausentes: ${argsFaltando.join(', ')}`, acao: 'reinvocar o Workflow com args completos: {cursoDir, estruturaPath, perfil, scriptsDir, python, hoje} — scriptsDir e python são a skill quem resolve (venv validado antes)' }
}

if (ARGS.perfilDeVozPath !== undefined && (typeof ARGS.perfilDeVozPath !== 'string' ||
    !ARGS.perfilDeVozPath.trim() || /[\r\n\0]/.test(ARGS.perfilDeVozPath))) {
  return { status: 'erro', fase: 'Args', detalhe: 'perfilDeVozPath inválido' }
}
const voz = ARGS.perfilDeVozPath
  ? 'Use o perfil de voz já resolvido em ' + JSON.stringify(ARGS.perfilDeVozPath) + '. Não substitua por outro.'
  : 'Resolva a voz pela cadeia de bragir:escrever-como-autor. Pare se não houver escolha inequívoca.'
if (ARGS.proibirTravessao != null && typeof ARGS.proibirTravessao !== 'boolean') {
  return { status: 'erro', fase: 'Args', detalhe: 'proibirTravessao deve ser true ou false', acao: 'ler o perfil de voz na skill e reinvocar com o booleano' }
}
const palavrasConferidas = ARGS.palavrasConferidas ?? []
if (!Array.isArray(palavrasConferidas) || !palavrasConferidas.every(p => typeof p === 'string' && /^[\p{L}-]+$/u.test(p))) {
  return { status: 'erro', fase: 'Args', detalhe: 'palavrasConferidas deve ser uma lista de palavras, sem espaço nem pontuação' }
}
// O que este run deixou de conferir. Check pulado em silêncio pareceria check aprovado.
const avisos = []
if (ARGS.proibirTravessao == null) avisos.push('check de travessão não rodou: a skill não informou proibirTravessao (true ou false)')
const retomadas = new Map()
if (ARGS.retomarCapitulos !== undefined) {
  if (!Array.isArray(ARGS.retomarCapitulos)) return { status: 'erro', fase: 'Args', detalhe: 'retomarCapitulos deve ser uma lista de pares id e arquivo' }
  for (const cap of ARGS.retomarCapitulos) {
    const id = typeof cap?.id === 'string' && cap.id.trim()
    const arquivo = arquivoRelativo(cap?.arquivo)
    if (!id || !arquivo || retomadas.has(id)) return { status: 'erro', fase: 'Args', detalhe: 'retomarCapitulos exige ids únicos e arquivos relativos ao curso' }
    retomadas.set(id, arquivo)
  }
}
const workspaceRoot = ARGS.workspaceRoot == null ? null : pathCanonico(ARGS.workspaceRoot)
if (ARGS.workspaceRoot != null && (!workspaceRoot || !absoluto(workspaceRoot))) {
  return { status: 'erro', fase: 'Args', detalhe: 'workspaceRoot precisa ser um path absoluto válido, obtido pela sessão' }
}
const cursoInformado = pathCanonico(ARGS.cursoDir)
const cursoCanonico = cursoInformado && workspaceRoot && !absoluto(cursoInformado)
  ? pathCanonico(`${workspaceRoot}/${cursoInformado}`) : cursoInformado
if (!cursoCanonico) return { status: 'erro', fase: 'Args', detalhe: 'cursoDir precisa ser um path válido' }

// Perfil é escolha de custo/rigor do dono. Valor fora do enum ("Máximo", "maximum") caía em
// silêncio no econômico — menos lentes e verde sem registro da troca. Perfil é obrigatório (acima);
// acento e caixa são normalizados; qualquer outro valor é erro antes de gastar agente.
const PERFIL_ID = typeof ARGS.perfil === 'string' ? ARGS.perfil.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() : ''
if (!Object.prototype.hasOwnProperty.call(PERFIS, PERFIL_ID)) return { status: 'erro', fase: 'Args', detalhe: `perfil desconhecido: ${JSON.stringify(ARGS.perfil)} (use ${Object.keys(PERFIS).join(', ')})`, acao: 'reinvocar com o perfil escolhido pelo dono no plano de custo' }
const perfil = PERFIS[PERFIL_ID]
const destinoDoCapitulo = cap => pathCanonico(`${cursoCanonico}/${arquivoRelativo(cap.arquivo)}`)
const arquivoDoCapitulo = (valor, cap, base = 'workspace') => {
  const p = pathCanonico(valor, true)
  if (!p) return false
  if (base !== 'curso' && base !== 'workspace') return false
  // Uma só base por relato: tentar as duas aceitaria outro arquivo quando os textos coincidem.
  const raiz = base === 'curso' ? cursoCanonico : workspaceRoot
  const resolvido = !absoluto(p) && raiz ? pathCanonico(`${raiz}/${p}`) : p
  return resolvido === destinoDoCapitulo(cap)
}

// Resolução do tiering: defaults da tabela + pedido dos args, com a whitelist decidindo. Pedido
// recusado NÃO degrada o run — o step roda no default e a recusa vai pro relatório E pro log.
const tieringRecusado = []
const TIERING = {}
{
  // Mapa que não é objeto plano vira {} com UMA recusa nomeada — sem a guarda, uma string
  // espalhada gerava chaves numéricas espúrias, uma por caractere.
  const mapaOuRecusa = (valor, nome) => {
    if (valor == null) return {}
    if (typeof valor !== 'object' || Array.isArray(valor)) {
      tieringRecusado.push({ step: `(${nome})`, pedido: valor, causa: `${nome} deve ser objeto {step: valor}, recebi ${Array.isArray(valor) ? 'array' : typeof valor}` })
      return {}
    }
    return valor
  }
  const pedidoModelos = mapaOuRecusa(ARGS.tiering && ARGS.tiering.modelos, 'tiering.modelos')
  const pedidoEfforts = mapaOuRecusa(ARGS.tiering && ARGS.tiering.efforts, 'tiering.efforts')
  for (const [step, cfg] of Object.entries(MODELOS_STEP)) {
    let modelo = cfg.padrao
    const m = pedidoModelos[step]
    if (m && m !== modelo) {
      if (cfg.permitidos.includes(m)) modelo = m
      else tieringRecusado.push({ step, pedido: m, mantido: modelo, causa: `modelo fora da whitelist do step (permitidos: ${cfg.permitidos.join(', ')})` })
    }
    let effort = cfg.effort
    const e = pedidoEfforts[step]
    if (e && e !== effort) {
      if (!EFFORTS_VALIDOS.includes(e)) tieringRecusado.push({ step, pedido: e, mantido: effort, causa: `effort inválido (permitidos: ${EFFORTS_VALIDOS.join(', ')})` })
      else if (cfg.effortPiso && EFFORT_RANK[e] < EFFORT_RANK[cfg.effortPiso]) tieringRecusado.push({ step, pedido: e, mantido: effort, causa: `effort abaixo do piso do step (piso: ${cfg.effortPiso}) — julgamento adversarial não aceita o porão` })
      else effort = e
    }
    TIERING[step] = { modelo, effort }
  }
  // hasOwnProperty, não truthy check: `__proto__`/`toString` acham propriedade herdada em
  // MODELOS_STEP e escapariam do registro. Set deduplica step presente nos dois mapas.
  for (const step of new Set([...Object.keys(pedidoModelos), ...Object.keys(pedidoEfforts)])) {
    if (!Object.prototype.hasOwnProperty.call(MODELOS_STEP, step)) tieringRecusado.push({ step, pedido: pedidoModelos[step] ?? pedidoEfforts[step], causa: `step desconhecido (existem: ${Object.keys(MODELOS_STEP).join(', ')})` })
  }
}
log(`Tiering por step: ${Object.entries(TIERING).map(([s, t]) => `${s}=${t.modelo}${t.effort ? `(${t.effort})` : ''}`).join(' · ')}`)
if (tieringRecusado.length > 0) log(`Tiering: ${tieringRecusado.length} pedido(s) recusado(s) pela whitelist — ver modelos.recusados no relatório`)

// Modelos EFETIVOS e efforts PEDIDOS por step — do registro de execução real (execucoesPorStep), não de
// flags globais no fim: um fallback tardio não pode re-rotular step que já rodou no tier certo.
// Step que nunca rodou reporta o configurado; o detalhe de qual chamada caiu fica em
// `fallbacks`. Vai em TODO desfecho (verde, escalado, bloqueado, erro), não só no verde.
const relatorioModelos = () => ({
  porStep: Object.fromEntries(Object.keys(MODELOS_STEP).map(s => {
    const t = TIERING[s]
    return [s, { modelo: execucoesPorStep[s] ?? t.modelo, effort: t.effort || 'não definido pelo harness (o runtime decide)' }]
  })),
  recusados: tieringRecusado,
})

// ── Fase 1: portão de ESTRUTURA (o análogo do portão TDD) ────────────────────
// Curso não tem teste executável; o "vermelho" é a definição fechada ANTES da prosa: capítulo
// sem objetivo/critérios/contrato = portão aberto = não escreve. O harness NUNCA commita e
// NUNCA toca templates/build do workspace — todo trabalho fica na working tree.
phase('Estrutura')
log(`Validando estrutura em ${ARGS.estruturaPath} (perfil ${ARGS.perfil}, curso ${ARGS.cursoDir})`)

const est = await chamarEscritor('estrutura',
  `Leia o arquivo ${ARGS.estruturaPath} e valide a estrutura do curso contra o portão do mimyr:
  - aprovada=true SOMENTE se o arquivo contém a marca explícita de aprovação humana
    (linha "Status: aprovada" ou equivalente inequívoco). Rascunho/pendente → aprovada=false.
  - Extraia TODOS os capítulos com: id, titulo, arquivo (path relativo a ${ARGS.cursoDir},
    ex.: modulo-1/slug.html), objetivo de aprendizagem (UM learning job), criterios
    verificáveis (checklist que uma revisão consegue julgar), preRequisitos (o que o capítulo
    assume que os anteriores ensinaram), naoCobre, tom, personas, fontes, reescrever.
  - ok=false se qualquer capítulo estiver sem objetivo, sem criterios, ou com arquivo
    ambíguo/colidindo com o de outro capítulo (a disjunção de arquivos é o que permite
    escritores em paralelo). Explique em motivo.
  - capitulosComArquivoExistente: ids de TODOS os capítulos cujo arquivo JÁ existe
    em ${ARGS.cursoDir} (confira no disco), mesmo com reescrever:true. Só extraia
    reescrever:true se a autorização explícita constar na estrutura.
  - paginasDosModulos: para cada pasta de módulo dos capítulos, abra o index.html dela e
    liste, na ordem do índice, as páginas que ele aponta e que já existem no disco ou estão
    na estrutura (arquivo relativo a ${ARGS.cursoDir}, titulo). Módulo sem índice fica fora.
  Retorne o objeto estruturado.`,
  { label: 'estrutura:validar', schema: ESTRUTURA_SCHEMA }
)

if (!est) return { status: 'erro', fase: 'Estrutura', detalhe: 'agente de validação da estrutura não retornou', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
if (!est.aprovada) return { status: 'bloqueado', fase: 'Estrutura', detalhe: 'estrutura sem marca de aprovação humana', acao: 'aprovar a estrutura com o humano na skill gerar-curso (marcar "Status: aprovada") e reinvocar — o harness não escreve com o portão aberto', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
if (!est.ok) return { status: 'bloqueado', fase: 'Estrutura', detalhe: est.motivo, acao: 'fechar objetivo/critérios/contrato de cada capítulo na skill gerar-curso e reinvocar', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
if (est.capitulos.length === 0) return { status: 'bloqueado', fase: 'Estrutura', detalhe: 'estrutura aprovada mas sem capítulos extraíveis', acao: 'revisar o formato da estrutura na skill gerar-curso', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
// ok=true do extrator não substitui validação dos próprios dados que ele devolveu.
const textoPreenchido = valor => typeof valor === 'string' && valor.trim().length > 0
const errosEstrutura = []
const ids = new Set()
const destinos = new Set()
for (const cap of est.capitulos) {
  if (!textoPreenchido(cap.id)) errosEstrutura.push('capítulo sem id')
  else {
    const id = cap.id.trim()
    if (ids.has(id)) errosEstrutura.push(`id de capítulo repetido: ${id}`)
    ids.add(id)
  }
  if (!textoPreenchido(cap.objetivo)) errosEstrutura.push(`capítulo ${cap.id}: objetivo vazio`)
  if (!Array.isArray(cap.criterios) || cap.criterios.length === 0 || !cap.criterios.every(textoPreenchido)) errosEstrutura.push(`capítulo ${cap.id}: critérios vazios ou em branco`)
  if (!arquivoRelativo(cap.arquivo)) errosEstrutura.push(`capítulo ${cap.id}: arquivo precisa ser relativo ao curso, não vazio e sem traversal`)
  else {
    const destino = destinoDoCapitulo(cap)
    if (destinos.has(destino)) errosEstrutura.push(`destino de capítulo repetido: ${destino}`)
    destinos.add(destino)
  }
}
if (errosEstrutura.length > 0) return { status: 'bloqueado', fase: 'Estrutura', detalhe: errosEstrutura.join('; '), acao: 'corrigir a estrutura com o humano antes de escrever', fallbacks: fallbacksModelo, modelos: relatorioModelos() }

const templatesDir = ARGS.templatesDir || './templates'
const shq = value => "'" + String(value).replace(/'/g, "'\"'\"'") + "'"
const comandoScript = nome => `${shq(ARGS.python)} ${shq(`${ARGS.scriptsDir}/${nome}`)} ${shq(ARGS.cursoDir)}`
const capitulos = est.capitulos.map(c => ({ ...c, id: c.id.trim(), arquivo: arquivoRelativo(c.arquivo) }))
const existentes = new Set(est.capitulosComArquivoExistente.map(id => id.trim()))

// ── relato por capítulo ──────────────────────────────────────────────────────
// Vai em TODO desfecho daqui em diante. Run que parava no meio não dizia o que já estava escrito
// nem o que a revisão, já paga, tinha achado: só olhando o disco dava para montar a retomada.
let iteracao = 0
let checksFinais = null              // os últimos checks que responderam
let achados = []                     // em aberto: {capitulo, iteracao, f}. Saem só com a reescrita do capítulo
const historicoFalhas = []
const findingsJulgados = []          // com o veredito de cada um, não só a alegação
const ultimaEscrita = new Map()      // só escrita concluída: a bloqueada não troca o texto do disco
const vezesEscrito = new Map()
const revisados = new Set()          // o texto atual passou pelos checks e por todas as lentes
const registrarAchado = (f, capitulo) => {
  const igual = a => a.capitulo === capitulo && ['lente', 'comando', 'arquivo', 'linha', 'resumo', 'cenario', 'severidade'].every(k => a.f[k] === f[k])
  achados = [...achados.filter(a => !igual(a)), { capitulo, iteracao, f }]
}
const listarAchados = filtro => achados.filter(filtro).map(a => ({ iteracao: a.iteracao, ...a.f }))
const relato = () => ({
  capitulos: capitulos.map(c => {
    const r = ultimaEscrita.get(c.id) || {}
    const retomado = retomadas.get(c.id) === c.arquivo
    return {
      id: c.id, titulo: c.titulo, arquivo: `${ARGS.cursoDir}/${c.arquivo}`,
      escrito: vezesEscrito.has(c.id) || (retomado && existentes.has(c.id)),
      revisado: revisados.has(c.id),   // sem isto, `achados` vazio pareceria capítulo aprovado
      achados: listarAchados(a => a.capitulo === c.id),
      objetivo: c.objetivo, criterios: c.criterios,
      criteriosAtendidosDeclarados: r.criteriosAtendidos || null,
      tempoLeituraMin: r.tempoLeituraMin ?? null,
      retomado,
      vezesEscrito: vezesEscrito.get(c.id) || 0,
    }
  }),
  achadosSemCapitulo: listarAchados(a => !a.capitulo),
  checks: checksFinais,
  avisos,
  findingsJulgados,                  // confirmados E refutados, com o porquê de cada veredito
  historico: historicoFalhas,
})
const desfecho = campos => ({ ...campos, ...relato(), fallbacks: fallbacksModelo, modelos: relatorioModelos() })
// No Codex, agente que cai encerra o run no bridge, sem voltar para cá: ele devolve a última entrega.
if (typeof registrarContinuacao === 'function') entregarRelato = () => registrarContinuacao(relato())

// Página e vizinhas contam dentro do módulo (a pasta do capítulo), na ordem do índice dele, de
// onde também sai a sidebar. Contar o run numerava errado o segundo módulo e o run parcial.
const paginas = new Map()
for (const pagina of est.paginasDosModulos || []) {
  const arquivo = arquivoRelativo(pagina.arquivo)
  if (arquivo && !/(^|\/)index\.html$/.test(arquivo) && !paginas.has(arquivo)) paginas.set(arquivo, pagina.titulo)
}
const pasta = arquivo => arquivo.slice(0, arquivo.lastIndexOf('/') + 1)
const doModulo = (arquivos, modulo) => arquivos.filter(arquivo => pasta(arquivo) === modulo)
const aprovados = capitulos.map(c => c.arquivo)
const foraDoIndice = aprovados.filter(arquivo => !paginas.has(arquivo))
if (foraDoIndice.length) avisos.push(`capítulo(s) que o índice do módulo não lista: ${foraDoIndice.join(', ')} — confira o index.html e a numeração`)
const noIndice = [...paginas.keys()].filter(arquivo => aprovados.includes(arquivo))
for (const modulo of new Set(aprovados.map(pasta))) {
  const naEstrutura = doModulo(aprovados, modulo).filter(arquivo => paginas.has(arquivo))
  if (naEstrutura.join() !== doModulo(noIndice, modulo).join()) avisos.push(`o índice de ${modulo || './'} lista os capítulos em outra ordem que a estrutura aprovada — confira o index.html e a numeração`)
}
for (const c of capitulos) paginas.set(c.arquivo, c.titulo)   // Map mantém a posição de quem já estava
const navegacao = cap => {
  // Run que cobre o módulo inteiro segue a ordem aprovada. No parcial, só o índice sabe onde a página entra.
  const [aprovadas, todas] = [aprovados, [...paginas.keys()]].map(arquivos => doModulo(arquivos, pasta(cap.arquivo)))
  const ordem = aprovadas.length === todas.length ? aprovadas : todas
  const i = ordem.indexOf(cap.arquivo)
  const link = (rotulo, arquivo) => arquivo ? `, ${rotulo} "${paginas.get(arquivo)}" (${arquivo})` : ''
  return `página ${i + 1} de ${ordem.length} do módulo${link('anterior', ordem[i - 1])}${link('próxima', ordem[i + 1])}`
}
// Os scripts reprovam só estes capítulos. Problema em página antiga sai no JSON como aviso: cobrar
// dela aqui travava o run depois de escrever tudo.
const lote = capitulos.map(c => '--arquivo=' + shq(c.arquivo)).join(' ')
const comandosDeCheck = [
  `${comandoScript('corrigir_acentos.py')} --dry-run --check ${palavrasConferidas.length ? `--ignorar=${shq(palavrasConferidas.join(','))} ` : ''}${lote}`,
  ...(ARGS.proibirTravessao ? [`${comandoScript('remover_travessao.py')} --dry-run --check ${lote}`] : []),
  `${comandoScript('checar_svg_overflow.py')} ${lote}`,
]
for (const [id, arquivo] of retomadas) {
  if (!existentes.has(id) || !capitulos.some(c => c.id === id && c.arquivo === arquivo)) {
    return desfecho({ status: 'bloqueado', fase: 'Estrutura', detalhe: `retomada sem arquivo existente correspondente à estrutura: ${id} (${arquivo})`, acao: 'conferir o relato anterior e os arquivos no disco' })
  }
}
const protegidos = [...existentes].filter(id => !retomadas.has(id) && !capitulos.some(c => c.id === id && c.reescrever === true))
if (protegidos.length) {
  return desfecho({ status: 'bloqueado', fase: 'Estrutura', detalhe: `capítulo(s) com arquivo já existente sem reescrever:true — ${protegidos.join(', ')}`, acao: 'conferir capítulos a retomar, marcar reescrever: true na estrutura com aprovação humana ou retirar do escopo' })
}
// Compare o path inteiro, removendo somente a localização reportada pelo check.
const mapearCapitulo = (f, base) => {
  // Só o controlador conhece o escritor que relatou um destino indevido.
  // Nas lentes, o id precisa concordar com o arquivo antes de autorizar uma correção.
  if (!f.lente && f.origem === 'escopo-estrito') return f.capitulo
  if (typeof f.arquivo !== 'string') return undefined
  const arquivo = f.arquivo.replace(/:\d+(?::\d+)?$/, '')
  const candidatos = capitulos.filter(c => base
    ? arquivoDoCapitulo(arquivo, c, base)
    : arquivoDoCapitulo(arquivo, c) || arquivoDoCapitulo(arquivo, c, 'curso'))
  if (candidatos.length !== 1 || (f.capitulo && f.capitulo !== candidatos[0].id)) return undefined
  return candidatos[0].id
}
// O JSON dos scripts usa a raiz do curso, então essa leitura vem primeiro. Ignore eventuais ids
// extras do mecânico e use a mesma base na triagem, na escolha do alvo e na reescrita.
const SCRIPT_DE_CHECK = /\b(?:corrigir_acentos|remover_travessao|checar_svg_overflow)(?:\.py)?\b/
const mapearCheck = f => (SCRIPT_DE_CHECK.test(f.comando) && mapearCapitulo({ arquivo: f.arquivo }, 'curso')) ||
  mapearCapitulo({ arquivo: f.arquivo })
log(`Portão de estrutura fechado: ${capitulos.length} capítulo(s) com critérios — nada foi escrito antes disso`)

// ── Fases 2-4: loop escrever → checks → revisar ──────────────────────────────
let verde = false
// Capítulos retomados já participam de todos os checks e lentes na primeira iteração.
let alvos = capitulos.filter(c => !retomadas.has(c.id)).map(c => c.id)

while (iteracao < MAX_ITERACOES && !verde) {
  iteracao++
  if (alvos.length) phase('Escrever')
  log(`Iteração ${iteracao}/${MAX_ITERACOES} — ${alvos.length} capítulo(s), ${perfil.paralelo ? 'paralelo' : 'sequencial'}`)

  const bloqueantesAutomaticos = []
  const escreverCapitulo = async (cap) => {
    const anteriorFalhas = historicoFalhas[historicoFalhas.length - 1]
    const correcoes = !anteriorFalhas ? '' : `\nCORREÇÕES DESTE CAPÍTULO (obrigatórias): ${JSON.stringify({ checks: anteriorFalhas.checks.filter(f => mapearCheck(f) === cap.id), findings: anteriorFalhas.findings.filter(f => mapearCapitulo(f) === cap.id) })}`
    try {
      const i = capitulos.findIndex(c => c.id === cap.id)
      // O escritor recebe os OBJETIVOS dos capítulos anteriores, não a prosa: os vizinhos podem
      // estar sendo escritos em paralelo agora. A coerência de progressão é julgada pela lente
      // didática depois — não presumida durante.
      const contexto = capitulos.slice(0, i).map(c => `${c.id}: ${c.objetivo}`).join(' | ') || '(primeiro capítulo)'
      const r = await chamarEscritor('escrever',
        `Escreva o capítulo ${cap.id} — "${cap.titulo}" do curso em ${ARGS.cursoDir} (estrutura: ${ARGS.estruturaPath}).
        Arquivo do capítulo (o ÚNICO que você toca): ${ARGS.cursoDir}/${cap.arquivo}
        Objetivo de aprendizagem (o único learning job): ${cap.objetivo}
        Critérios a atender (a revisão julga por eles): ${cap.criterios.join('; ')}
        Contrato — assume ensinado antes: ${cap.preRequisitos || 'nada'} | NÃO cobre: ${cap.naoCobre || 'n/a'}
        Tom: ${cap.tom || 'padrão do perfil de voz'} | Personas: ${cap.personas || 'as do manifesto do curso'} | Fontes: ${cap.fontes || 'n/a'}
        O que os capítulos anteriores ensinam (objetivos, não prosa — podem estar sendo escritos agora): ${contexto}
        Navegação: ${navegacao(cap)}.
        ${voz}
        Siga o padrão de conteúdo da skill mimyr:escrever-capitulo (template ${templatesDir}/subpage.html,
        hook → conceito → exemplo → mini-exercício → checagem rápida) e a prosa final na voz do
        autor via bragir:escrever-como-autor. NUNCA toque em outro capítulo, shell, template,
        sidebar ou styles — sidebar/índice/SEO rodam fora do harness, depois do verde.
        Se houver SVG, confira com ${comandoScript('checar_svg_overflow.py')} --arquivo=${shq(cap.arquivo)}.
        Em arquivosTocados, informe o destino gravado. Lista vazia é erro. Use paths absolutos ou relativos ao cwd do workspace (padrão).
        Para paths relativos AO CURSO, declare baseArquivosTocados="curso". Não use traversal
        nem apenas o nome final. Absolutos precisam da mesma base de cursoDir/workspaceRoot.
        Confira symlinks e destino físico antes de escrever; a comparação do controlador é só
        lexical sobre o relato, não uma barreira de filesystem.${correcoes}`,
        { label: `escrever:${cap.id}`, phase: 'Escrever', schema: ESCREVER_SCHEMA }
      )
      if (!r) return { capitulo: cap.id, status: 'erro', motivo: 'o escritor não retornou' }
      if (!ESCREVER_SCHEMA.properties.status.enum.includes(r.status)) {
        return { capitulo: cap.id, status: 'erro', motivo: 'status do escritor ausente ou inválido' }
      }
      if (r.status === 'concluido' && (!Array.isArray(r.arquivosTocados) || !r.arquivosTocados.length ||
          r.arquivosTocados.some(a => typeof a !== 'string' || !a.trim()))) {
        return { capitulo: cap.id, status: 'erro', motivo: 'escrita sem destino em arquivosTocados' }
      }
      return { ...r, capitulo: cap.id }
    } catch (e) {
      return { capitulo: cap.id, status: 'erro', motivo: `exceção durante a escrita: ${e && e.message ? e.message : String(e)}` }
    }
  }

  // Cada escrita entra no relato quando volta, porque outra do mesmo lote pode bloquear ou cair.
  const escreverERegistrar = async (cap) => {
    const estavaRevisado = revisados.delete(cap.id)   // sem resposta, o texto do disco pode ter mudado
    const r = await escreverCapitulo(cap)
    const tocados = r.arquivosTocados || []
    const foraDoEscopo = tocados.filter(a => !arquivoDoCapitulo(a, cap, r.baseArquivosTocados))
    if (estavaRevisado && r.status === 'bloqueado' && !tocados.length) revisados.add(cap.id)
    for (const c of capitulos) if (foraDoEscopo.some(a => arquivoDoCapitulo(a, c, r.baseArquivosTocados))) revisados.delete(c.id)
    // Quem não declara o destino gravou em outro lugar: no do capítulo continua o que havia.
    if (r.status === 'concluido' && foraDoEscopo.length < tocados.length) {
      ultimaEscrita.set(cap.id, r)
      vezesEscrito.set(cap.id, (vezesEscrito.get(cap.id) || 0) + 1)
      achados = achados.filter(a => a.capitulo !== cap.id)   // eram do texto que saiu
    }
    // ESCOPO ESTRITO do relato, decidido em código: path fora do capítulo autorizado é
    // bloqueante sem confirmação. O controlador não verifica efeitos omitidos nem symlinks.
    if (foraDoEscopo.length > 0) {
      const f = {
        capitulo: cap.id, arquivo: foraDoEscopo.join(', '),
        resumo: `escopo estrito violado: o escritor de ${cap.id} relatou arquivo(s) fora do seu capítulo ou sem base inequívoca`,
        cenario: `Paths declarados que não identificam ${destinoDoCapitulo(cap)}: ${foraDoEscopo.join(', ')}. A disjunção por capítulo é o que permite escritores em paralelo sem conflito; a correção é reverter o que está fora e reescrever só o próprio arquivo.`,
        severidade: 'bloqueante', confianca: 'confirmado', origem: 'escopo-estrito',
      }
      bloqueantesAutomaticos.push(f)
      registrarAchado(f, cap.id)
    }
    entregarRelato()
    return r
  }

  const capitulosAlvo = capitulos.filter(c => alvos.includes(c.id))
  // parallel() devolve null pro thunk que lançou — null vira erro nomeado, não silêncio: um
  // capítulo sumido fecharia verde sem nunca ter sido escrito.
  const resultados = perfil.paralelo
    ? await emLotes(capitulosAlvo, escreverERegistrar, (c) => ({ capitulo: c.id, status: 'erro', motivo: 'a escrita lançou exceção — nenhum resultado' }))
    : await emSequencia(capitulosAlvo, escreverERegistrar)

  const problemas = resultados.filter(r => r.status === 'bloqueado' || r.status === 'erro')
  if (problemas.length > 0) {
    return desfecho({ status: 'escalado', fase: 'Escrever', iteracao, detalhe: problemas, acao: 'decisão humana necessária (fonte ausente, contrato impossível) — o harness não improvisa' })
  }

  // ── Checks mecânicos (todos os perfis) — finding barato antes do julgamento caro ──
  phase('Checks')
  const arquivosCapitulos = capitulos.map(c => `${ARGS.cursoDir}/${c.arquivo}`)
  const chk = await chamarEscritor('checks',
    `Rode os checks mecânicos do curso ${ARGS.cursoDir} e reporte — NÃO corrija nada:
    ${[...comandosDeCheck, `Nos arquivos de capítulo (${arquivosCapitulos.join(', ')}): todo href relativo resolve a
       partir do próprio arquivo? Sobrou placeholder de template não resolvido ({{...}},
       PAGE_NUMBER, TOTAL_PAGES etc.)?`].map((passo, i) => `${i + 1}. ${passo}`).join('\n    ')}
    Cada script responde em JSON, com exit 0 (sem falhas) ou 1 (com falhas). Para cada item de
    "falhas", use comando=<nome do script>, copie arquivo (relativo ao curso) e resuma o resto.
    Cada item de "avisos" (página fora do run, palavra que existe com e sem acento, travessão que
    ficou para decisão humana) vira uma linha em avisos, com o motivo e os arquivos, sem falha nem
    reescrita.
    Outro código de saída ou saída ausente é falha de setup, sem arquivo: copie a mensagem.
    verde=true SOMENTE se nada falhou; aviso não é falha. Cada falha com o comando/checagem, o
    arquivo e um resumo.
    arquivosAnalisados = quantidade de capítulos distintos examinados por TODOS os checks.
    Confira os arquivos e a contagem arquivosAnalisados de cada JSON. Não some páginas externas
    nem conte um capítulo por script.`,
    { label: `checks:i${iteracao}`, phase: 'Checks', schema: CHECKS_SCHEMA }
  )
  // Checks que não retornam ABORTAM (erro reinvocável), não viram "nada encontrado" — portão
  // que falha aberto não é portão (invariante herdado do odin 2.3.1).
  if (!chk) return desfecho({ status: 'erro', fase: 'Checks', iteracao, acao: 'o agente de checks não retornou — sem ele não há como afirmar verde mecânico; reinvocar com resumeFromRunId' })
  checksFinais = chk
  // Antes de conferir a contagem: medição parcial encerra o run, e a falha que ela achou é real.
  for (const f of Array.isArray(chk.falhas) ? chk.falhas : []) registrarAchado({ ...f, severidade: 'bloqueante' }, mapearCheck(f))
  // A resposta já foi persistida. Repetir o replay devolveria a mesma medição incompleta.
  if (chk.arquivosAnalisados !== capitulos.length || !Array.isArray(chk.falhas) ||
      typeof chk.verde !== 'boolean' || (!chk.verde && !chk.falhas.length)) {
    const detalhe = chk.arquivosAnalisados !== capitulos.length
      ? `checks examinaram ${chk.arquivosAnalisados} de ${capitulos.length} capítulos`
      : 'resultado de checks incoerente ou negativo sem falhas descritas'
    return desfecho({ status: 'erro', fase: 'Checks', iteracao, detalhe, requerRunNovo: true, acao: 'checks voltaram cegos ou incompletos: preserve os capítulos escritos, confira os caminhos e o venv e repita os checks em novo run com retomarCapitulos' })
  }

  // Falha de check que NÃO aponta pra arquivo de capítulo (shell, asset do workspace, ou falha
  // sem arquivo — venv/fonte/script) não é dos escritores — corrigir fora do escopo quebraria a
  // disjunção, e iterar sem alvo só queimaria o teto. Escala pro humano.
  const falhasForaDosCapitulos = chk.falhas.filter(f => !mapearCheck(f))
  if (falhasForaDosCapitulos.length > 0) {
    return desfecho({ status: 'escalado', fase: 'Checks', iteracao, detalhe: falhasForaDosCapitulos, acao: 'checks falharam fora dos capítulos do run (shell/asset do workspace, ou falha de setup sem arquivo) — os escritores não podem corrigir isso; correção é decisão humana na skill' })
  }

  // ── Revisão adversarial: lentes sequenciais, fail-closed ─────────────────────
  phase('Revisar')
  const findingsAbertos = []
  for (const lente of perfil.lentes) {
    const rev = await chamarRevisor('lente',
      `${LENTE_PROMPT[lente]}
       ${lente === 'voz' ? voz : ''}
      Curso: ${ARGS.cursoDir} — capítulos do run (leia TODOS os arquivos): ${arquivosCapitulos.join(', ')}.
      Contratos e critérios por capítulo (a estrutura aprovada é o contrato): ${JSON.stringify(capitulos.map(c => ({ id: c.id, arquivo: c.arquivo, objetivo: c.objetivo, criterios: c.criterios, preRequisitos: c.preRequisitos, naoCobre: c.naoCobre })))}
      Tente REFUTAR o trabalho. Finding sem arquivo + trecho/critério citado + cenário concreto
      não entra. Preencha "capitulo" com o id do capítulo cujo ARQUIVO precisa mudar.`,
      { label: `rev:${lente}:i${iteracao}`, phase: 'Revisar', schema: REVIEW_SCHEMA }
    )
    // Lente que não retorna ABORTA o run: no perfil econômico (1 lente) um null aqui fecharia
    // verde sem NENHUMA revisão adversarial.
    if (!rev) return desfecho({ status: 'erro', fase: 'Revisar', iteracao, acao: `a lente ${lente} não retornou — sem ela a revisão adversarial do perfil não aconteceu e o verde seria mentira; reinvocar com resumeFromRunId` })
    for (const f of rev.findings.map(f => ({ ...f, lente }))) {
      findingsAbertos.push(f)
      registrarAchado(f, mapearCapitulo(f))
    }
  }
  for (const c of capitulos) revisados.add(c.id)

  // Bloqueantes automáticos entram SEM confirmação — a regra já foi decidida em código.
  const bloqueantes = [...bloqueantesAutomaticos]
  for (const f of findingsAbertos.filter(f => f.severidade === 'bloqueante')) {
    if (f.confianca === 'confirmado') { bloqueantes.push(f); findingsJulgados.push({ iteracao, ...f, confirmado: true, porqueVeredito: 'confirmado pela própria lente com evidência' }); continue }
    const v = await chamarRevisor('confirmacao',
      `Confirme ou refute este finding plausível antes de virar reescrita:
      ${f.arquivo}${f.linha ? `:${f.linha}` : ''} — ${f.resumo}. Cenário alegado: ${f.cenario}.
      Leia o capítulo e a estrutura (${ARGS.estruturaPath}); reproduza o cenário. real=true só com evidência.`,
      { label: `confirmar:i${iteracao}`, phase: 'Revisar', schema: VEREDITO_SCHEMA }
    )
    // Confirmador que não retorna ABORTA: um null descartaria o bloqueante plausível em silêncio.
    if (!v) return desfecho({ status: 'erro', fase: 'Revisar', iteracao, acao: `o confirmador do finding "${f.resumo}" não retornou — sem veredito não há como decidir reescrita nem verde; reinvocar com resumeFromRunId` })
    if (v.real) bloqueantes.push(f)
    else achados = achados.filter(a => a.f !== f)
    findingsJulgados.push({ iteracao, ...f, confirmado: !!v.real, porqueVeredito: v.porque })
  }

  const falhasDeCheck = chk.falhas
  if (chk.verde && falhasDeCheck.length === 0 && bloqueantes.length === 0) { verde = true; break }

  // Sem destino inequívoco, confira a evidência da lente e a estrutura antes de reescrever.
  const semMapa = bloqueantes.filter(f => !mapearCapitulo(f))
  if (semMapa.length > 0) {
    return desfecho({ status: 'escalado', fase: 'Revisar', iteracao, detalhe: semMapa, acao: 'finding bloqueante confirmado sem capítulo mapeável — conferir id e arquivo da revisão contra a ESTRUTURA com o humano e reinvocar' })
  }
  alvos = [...new Set([
    ...bloqueantes.map(f => mapearCapitulo(f)),
    ...falhasDeCheck.map(mapearCheck).filter(Boolean),
  ])]
  historicoFalhas.push({ iteracao, checks: falhasDeCheck, findings: bloqueantes, capitulosParaReescrever: alvos })
  const semAutorizacao = capitulos.filter(c => alvos.includes(c.id) && retomadas.has(c.id) && c.reescrever !== true)
  if (semAutorizacao.length) {
    return desfecho({ status: 'escalado', fase: 'Revisar', iteracao, detalhe: semAutorizacao.map(c => c.id), acao: 'capítulo retomado precisa de correção. Preservar o arquivo até autorização humana de reescrever: true na estrutura' })
  }
  log(`Iteração ${iteracao} não fechou: ${falhasDeCheck.length} falha(s) de check, ${bloqueantes.length} finding(s) bloqueante(s) — reescrevendo ${alvos.length} capítulo(s)`)
}

// ── relatório final ──────────────────────────────────────────────────────────
if (!verde) {
  return desfecho({
    status: 'escalado', fase: 'Loop', detalhe: `${MAX_ITERACOES} iterações sem fechar`,
    acao: 'diagnóstico pro humano: loop que não converge é sinal de estrutura ruim, não de falta de força bruta. Se o que sobra é palavra certa que o corretor de acentos reprova, passe-a em palavrasConferidas',
  })
}

return desfecho({
  status: 'verde',
  data: ARGS.hoje,
  iteracoes: iteracao,
  findingsNaoBloqueantes: listarAchados(a => a.f.severidade === 'nao-bloqueante'),
  proximo: 'a skill gerar-curso retoma pós-verde: sidebar/índice (injetar_sidebar.py, atualizar_indice_curso.py), SEO (atualizar_seo.py), revisão humana dos findings não-bloqueantes, e persiste este relatório em <cursoDir>/relatorio-geracao.md — o harness nunca commita',
})
