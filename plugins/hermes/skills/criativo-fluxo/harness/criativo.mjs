export const meta = {
  name: 'hermes-criativo-fluxo',
  description: 'Harness do fluxo criativo: rotas em rough com aprovação visual humana, produção de candidatos com seleção, crítica adversarial fail-closed e pacote com rationale — invariantes em código, não em prosa',
  whenToUse: 'Invocado pela skill criativo-fluxo do hermes em dois estágios: rotas (brief aprovável → roughs pro humano escolher) e produzir (rota aprovada → render validado). Não usar sem brief, sem venv validado e sem opt-in de custo.',
  phases: [
    { title: 'Rotas', detail: 'briefing interrogado, prancheta e 2-3 rotas visuais ancoradas em referência' },
    { title: 'Roughs', detail: 'um rascunho barato por rota — o humano escolhe VENDO, não lendo' },
    { title: 'Portão', detail: 'estágio produzir só roda com rota_aprovada no artefato' },
    { title: 'Produzir', detail: 'candidatos em paralelo, seleção contra baseline, composição e pre-flight' },
    { title: 'Crit', detail: 'crítica adversarial fail-closed; finding plausível confirmado antes de virar retrabalho' },
    { title: 'Pacote', detail: 'reports de validação gravados SEMPRE + pacote de aprovação com rationale' },
  ],
}

// ── args esperados (montados pela skill criativo-fluxo) ──────────────────────
// Estágio A (rotas):    { estagio: 'rotas', briefPath, python, hoje, segmentos?, perfil?, tiering?, dirs?, variacao? }
//                       ou com rotasPath no lugar de briefPath: rotas já escritas por hermes:direcao-de-arte, sem rough
// Estágio B (produzir): { estagio: 'produzir', rotasPath, python, hoje, segmentos?, perfil?, tiering?, dirs? }
//
// segmentos: lista (array de slugs, sem repetição) dos segmentos permitidos pelo perfil do negócio, que a skill
// lê do perfil (campo `segmentos`) e injeta (o harness não lê config). O segmento é POR ROTA e nomeia
// renders/<segmento>/<slug>.png; quando a lista vem, a rota com segmento fora dela é recusada.
//
// dirs: { marketing?, branding?, contexto?, scripts? } — a skill SEMPRE injeta os paths-base
// RESOLVIDOS pela regra única (CLAUDE.md do workspace → defaults local_* → convenção
// descoberta no cwd → default documentado). Ausente ou parcial existe só para
// retrocompatibilidade com callers anteriores e cai nos defaults documentados
// (marketing/, branding/, contexto/, scripts/). O harness nunca lê config.
//
// O cwd da sessão DEVE ser a raiz de um workspace no layout hermes (contrato na skill):
// <marketing>/criativos/{briefs,base,renders}, <marketing>/registry/criativos/,
// <marketing>/referencias/banco-visual/, <marketing>/producao/pacotes-aprovacao/, <branding>/.
// Este script não tem filesystem nem env — quem valida venv/layout e lê defaults é a skill;
// os agents fazem todo trabalho de arquivo. `hoje` vem de fora (o script não tem relógio).
//
// variacao: { rotasPathPai, variavel, imagemBase? } — variação controlada de um vencedor (hermes:evoluir-vencedor).
// Sai uma rota só, comparada em código com a rota aprovada do pai. variavel é uma chave de VARIAVEIS; imagemBase é
// o candidato que o pai usou, obrigatório quando ele tem imagem gerada e a variável não é a imagem.
//
// Opcionais do estágio produzir (1.4.0): reproduzir (true libera render já existente),
// headline (string que substitui a copy do run), headlineTravada (true: headline não se reescreve).
// Campos de rota (artefato de rotas): segmento (subpasta de renders), acoes (obrigatório),
// semGeracao (true = sem imagem IA, mesmo fora do arquétipo texto), headlineTravada.
//
// tiering: { modelos?: {step: modelo}, efforts?: {step: effort} } — OPCIONAL, montado pela
// skill a partir de ~/.claude/hermes/defaults.md (campos criativo_*). Enforcement em código:
// promoção só dentro do papel (rotas: opus→fable, dirigida por criativo_diretor; producao/
// correcao: sonnet→opus), rebaixamento só nos steps mecânicos whitelisted e só pra haiku.
// Pedido fora disso é IGNORADO e registrado em `modelos.recusados` — nunca aplicado em silêncio.

const PERFIS = {
  economico:  { rotas: 2, candidatos: 2 },
  balanceado: { rotas: 3, candidatos: 3 },
  maximo:     { rotas: 3, candidatos: 4 },
}

// Variável de uma variação controlada: os campos que podem ficar diferentes do pai e o que ela quer dizer. O código não
// sabe qual opção é cor nem qual texto é a oferta; quem propõe, quem critica e a pessoa precisam saber. Imagem nova só
// quando a imagem é a variável: gerar de novo a mesma cena já daria outra foto. Público não entra: usa o mesmo render.
const VARIAVEIS = {
  copy: { campos: ['textoEsperado', 'compor.textos'], muda: 'a frase da arte; oferta e condição ficam iguais' },
  oferta: { campos: ['textoEsperado', 'compor.textos'], muda: 'a oferta ou o claim; o resto do texto fica igual' },
  imagem: { campos: ['gerar', 'compor.base'], muda: 'a cena ou a imagem-base' },
  paleta: { campos: ['compor.opcoes'], muda: 'as cores; fonte, molde e as outras opções ficam iguais' },
  formato: { campos: ['compor.formato', 'validar.formato'], muda: 'a proporção da peça' },
}
const testaTexto = variavel => VARIAVEIS[variavel].campos.includes('compor.textos')

const MAX_ITERACOES = 3
// Política de custo em código (era prosa e furou): rodadas de GERAÇÃO de imagem por run =
// 1 inicial + até 2 re-gerações. NOTA HONESTA (revisão 1.0.1): com MAX_ITERACOES=3 e no
// máximo 1 rodada por iteração, este teto coincide com o de iterações — a guarda protege
// configurações futuras que subam o teto de iterações, não muda o run default. Falha de
// overlay/copy NUNCA gasta geração nova — recompõe sobre a base escolhida (custo zero de API).
const MAX_RODADAS_IA = 3

// ── tiering de modelo/effort por step ────────────────────────────────────────
// A unidade de configuração é o STEP: papel fixo, modelo default e lista FECHADA de
// permitidos. `rotas` promove opus→fable por default (decisão estética é o análogo do
// planner; criativo_diretor governa — espelho do arquiteto do odin). Julgamento do validador
// é Opus sempre, com piso de effort high (lição do odin 2.3.1: travar só o modelo deixa o
// effort como alavanca destravada). Haiku só nos steps mecânicos whitelisted.
const MODELOS_STEP = {
  rotas:       { papel: 'diretor',   padrao: 'fable',  permitidos: ['fable', 'opus'],  effort: 'high', effortPiso: 'high' },
  roughs:      { papel: 'mecanico',  padrao: 'haiku',  permitidos: ['haiku', 'sonnet'], effort: 'low' },
  portao:      { papel: 'produtor',  padrao: 'sonnet', permitidos: ['sonnet', 'haiku'], effort: null },
  producao:    { papel: 'produtor',  padrao: 'sonnet', permitidos: ['sonnet', 'opus'],  effort: null },
  selecao:     { papel: 'validador', padrao: 'opus',   permitidos: ['opus'],            effort: 'high', effortPiso: 'high' },
  composicao:  { papel: 'mecanico',  padrao: 'haiku',  permitidos: ['haiku', 'sonnet'], effort: 'low' },
  preflight:   { papel: 'mecanico',  padrao: 'haiku',  permitidos: ['haiku', 'sonnet'], effort: 'low' },
  crit:        { papel: 'validador', padrao: 'opus',   permitidos: ['opus'],            effort: 'high', effortPiso: 'high' },
  confirmacao: { papel: 'validador', padrao: 'opus',   permitidos: ['opus'],            effort: 'high', effortPiso: 'high' },
  correcao:    { papel: 'produtor',  padrao: 'sonnet', permitidos: ['sonnet', 'opus'],  effort: null },
  pacote:      { papel: 'mecanico',  padrao: 'haiku',  permitidos: ['haiku', 'sonnet'], effort: 'low' },
}
const EFFORTS_VALIDOS = ['low', 'medium', 'high', 'xhigh']
const EFFORT_RANK = { low: 0, medium: 1, high: 2, xhigh: 3 }

// ── schemas ──────────────────────────────────────────────────────────────────
// required mínimo (só `ok`): a RECUSA do briefing interrogado (ok=false + motivo) precisa ser
// resposta conforme — schema que exige slug/artefato até na recusa torna o `bloqueado`
// inalcançável e transforma brief vago em falso erro de infra (finding #1 da revisão 1.0.1).
// Quando ok=true, o código guarda os campos essenciais logo após a chamada.
// Ações estruturadas (E1, hermes 1.5.9): o agente só preenche campos; o harness monta o argv.
// gerar {prompt, saida, referencias, tamanho, provedor?, rough?} · compor {compositor, base?, saida, textos,
// formato, opcoes, sobrescrever} · validar {render?, formato?, arquetipo?, textoEsperado?, logRender?, baseline?}.
// Manifesto de scripts: lido pelo operário (o harness não tem filesystem) e devolvido como dado.
const ACAO_SCHEMA = { type: 'object', required: ['op'], properties: {
  op: { enum: ['gerar', 'compor', 'validar'] },
  prompt: { type: 'string' }, saida: { type: 'string' }, referencias: { type: 'array', items: { type: 'string' } },
  tamanho: { type: 'string' }, provedor: { type: 'string' },   // da versão final; o rough troca só o que estiver em rough
  rough: { type: 'object', additionalProperties: false, properties: { tamanho: { type: 'string' }, provedor: { type: 'string' } } },
  compositor: { type: 'string' }, base: { type: 'string' }, formato: { type: 'string' },
  textos: { type: 'object' }, opcoes: { type: 'object' }, sobrescrever: { type: 'boolean' },
  render: { type: 'string' }, arquetipo: { type: 'string' }, textoEsperado: { type: 'string' },
  logRender: { type: 'string' }, baseline: { type: 'string' },
} }
const ACOES_SCHEMA = { type: 'array', items: ACAO_SCHEMA }
const MANIFESTO_SCHEMA = { type: 'object', properties: { scripts: { type: 'array', items: { type: 'object' } } } }

const ROTAS_SCHEMA = { type: 'object', additionalProperties: false, required: ['ok'], properties: {
  ok: { type: 'boolean' }, motivo: { type: 'string' },
  slug: { type: 'string' }, manifesto: MANIFESTO_SCHEMA,
  artefatoPath: { type: 'string' },       // <marketing>/registry/criativos/<slug>__rotas.md, escrito pelo diretor
  conflitoTrilho: { type: 'string' },     // brief pede arquétipo X mas a vencedora do trilho é Y — decisão humana
  prancheta: { type: 'object', properties: {
    baselinePath: { type: ['string', 'null'] }, paleta: { type: 'array', items: { type: 'string' } },
    clonar: { type: 'string' }, evitar: { type: 'string' },
    aprendizados: { type: 'array', items: { type: 'string' } },
  } },
  rotas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'nome', 'arquetipo', 'segmento', 'acoes'], properties: {
    n: { type: 'integer', minimum: 1 }, nome: { type: 'string' }, arquetipo: { type: 'string' },
    formatoAnuncio: { type: 'string', minLength: 1 },  // linguagem da peça na comunicação com o diretor
    segmento: { type: 'string' },          // segmento do perfil do negócio; nomeia a subpasta de renders
    composicao: { type: 'string' }, textoEsperado: { type: 'string' }, promptIa: { type: ['string', 'null'] },
    acoes: ACOES_SCHEMA,                    // contrato estruturado: o rough sai da ação gerar, o render da ação compor
    referencia: { type: 'string' }, porque: { type: 'string' },
    semGeracao: { type: 'boolean' },        // true = sem geração de imagem IA (ex.: produtotexto sobre mockup)
  } } },
} }

// Rotas prontas: além do que o artefato traz, quais roughs já estão no disco. Obrigatório, porque a omissão pagaria
// de novo e gravaria por cima.
const LEITURA_SCHEMA = { ...ROTAS_SCHEMA, required: ['ok', 'roughsNoDisco'], properties: { ...ROTAS_SCHEMA.properties,
  roughsNoDisco: { type: 'array', items: { type: 'string' } },
} }

// Contrato genérico dos steps mecânicos: comandos executados + artefatos que EXISTEM no disco.
const EXEC_SCHEMA = { type: 'object', additionalProperties: false, required: ['ok', 'artefatos', 'falhas'], properties: {
  ok: { type: 'boolean' },
  artefatos: { type: 'array', items: { type: 'string' } },
  falhas: { type: 'array', items: { type: 'object', required: ['comando', 'resumo'], properties: {
    comando: { type: 'string' }, criterio: { type: 'string' }, resumo: { type: 'string' },
  } } },
} }
// Pre-flight devolve também os checks do validador: pass com texto_fiel em skip não é verde (A7).
// `checks` fica opcional no schema (os controladores de replay respondem sem ele), mas a guarda de
// texto_fiel abaixo é fail-closed: com texto esperado, resposta sem `checks` também escala (A7).
const PREFLIGHT_SCHEMA = { ...EXEC_SCHEMA, properties: { ...EXEC_SCHEMA.properties,
  checks: { type: 'array', items: { type: 'object', required: ['nome', 'status'], properties: { nome: { type: 'string' }, status: { type: 'string' } } } },
} }

// Booleans de guarda são required: omissão schema-legal de renderJaExiste anularia a proteção
// contra sobrescrever render publicado, e roughExiste é o enforcement da aprovação VISUAL
// (findings #2/#6 da revisão 1.0.1). candidatosNoDisco também: sem a lista, repetir a chamada pagaria de novo e
// gravaria por cima. `rota` segue opcional no schema (a recusa não a tem);
// quando aprovada=true, o código exige os campos essenciais dela logo após a chamada.
const PORTAO_SCHEMA = { type: 'object', additionalProperties: false, required: ['ok', 'aprovada', 'renderJaExiste', 'reproduzir', 'roughExiste', 'candidatosNoDisco'], properties: {
  ok: { type: 'boolean' }, aprovada: { type: 'boolean' }, motivo: { type: 'string' },
  renderJaExiste: { type: 'boolean' }, reproduzir: { type: 'boolean' },
  roughExiste: { type: 'boolean' },     // o arquivo de rough da rota APROVADA existe no disco? (false quando não aprovada)
  candidatosNoDisco: { type: 'array', items: { type: 'string' } },  // imagens finais da rota aprovada que já foram pagas
  manifesto: MANIFESTO_SCHEMA,          // conteúdo do manifesto de scripts, tal qual o operário o leu
  symlinksForaDoCwd: { type: 'array', items: { type: 'string' } },  // paths do workspace que são symlink resolvendo fora do cwd
  rota: { type: 'object', required: ['n', 'arquetipo', 'slug', 'variavel'], properties: {
    n: { type: 'integer', minimum: 1 }, nome: { type: 'string' }, arquetipo: { type: 'string' },
    slug: { type: 'string' }, segmento: { type: 'string' }, formato: { type: 'string' },
    promptIa: { type: ['string', 'null'] },
    textoEsperado: { type: 'string' }, copy: { type: ['string', 'null'] },
    baselinePath: { type: ['string', 'null'] }, mockupPath: { type: ['string', 'null'] },
    briefPath: { type: 'string' }, briefResumo: { type: 'string' },
    semGeracao: { type: 'boolean' }, headlineTravada: { type: 'boolean' }, variavel: { type: ['string', 'null'] },
    acoes: ACOES_SCHEMA,
  } },
} }

const PRODUCAO_SCHEMA = { type: 'object', additionalProperties: false, required: ['ok', 'candidatos', 'falhas'], properties: {
  ok: { type: 'boolean' }, motivo: { type: 'string' },
  candidatos: { type: 'array', items: { type: 'string' } },   // paths que EXISTEM no disco
  falhas: { type: 'array', items: { type: 'object', required: ['comando', 'resumo'], properties: {
    comando: { type: 'string' }, resumo: { type: 'string' },
  } } },
} }

const SELECAO_SCHEMA = { type: 'object', additionalProperties: false, required: ['escolhido', 'ranking'], properties: {
  escolhido: { type: 'string' },
  ranking: { type: 'array', items: { type: 'object', required: ['candidato', 'nota', 'porque'], properties: {
    candidato: { type: 'string' }, nota: { type: 'number' }, porque: { type: 'string' },
  } } },
} }

const CRIT_SCHEMA = { type: 'object', additionalProperties: false, required: ['findings', 'comunica3s', 'criteriosPulados'], properties: {
  findings: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['criterio', 'resumo', 'evidencia', 'cenario', 'severidade', 'confianca', 'custoCorrecao'], properties: {
    // enum, não string livre: os critérios (A-Q mais a fidelidade ao mockup) são contrato executável, e "criterio: vibe"
    // não entra em bloqueantes sem ninguém perceber (finding #11 da revisão 1.0.1). K-Q têm
    // slug próprio desde a 1.5.2 (HERMES-1): remapeados para A-J, verdade_comercial virava
    // voz_da_marca e a trava de headline a rebaixava a sinalização.
    criterio: { enum: ['arquetipo_correto', 'rosto_nao_coberto', 'principios_duros', 'fidelidade_referencia', 'fidelidade_mockup', 'naturalidade_ia', 'texto_correto', 'legibilidade_thumbnail', 'mensagem_completa', 'voz_da_marca',
      'tres_segundos', 'miniatura', 'desfoque', 'exclusao', 'coerencia_imagem_copy', 'verdade_comercial', 'headline_tem_ideia'] },
    resumo: { type: 'string' }, evidencia: { type: 'string' }, cenario: { type: 'string' },
    severidade: { enum: ['bloqueante', 'nao-bloqueante'] },
    confianca: { enum: ['confirmado', 'plausivel'] },
    custoCorrecao: { enum: ['overlay', 'ia', 'copy'] },
    acaoSugerida: { type: 'string' },
    alvo: { type: 'string' },   // 'headline' quando o defeito é da headline; omitido nos demais
  } } },
  // Lista vazia também é o que devolve quem não abriu a imagem. A frase do teste K e os critérios pulados mostram
  // o que foi olhado: sem os dois a crítica não aprova, e os dois vão para o pacote.
  comunica3s: { type: 'string', minLength: 20 },
} }
// Só se pula o critério que não se aplica à peça: com o insumo fornecido, ele é julgado.
const critSchema = pulaveis => ({ ...CRIT_SCHEMA, properties: { ...CRIT_SCHEMA.properties,
  criteriosPulados: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['criterio', 'motivo'], properties: {
    criterio: { enum: pulaveis }, motivo: { type: 'string', minLength: 10 },
  } } },
} })

// Decisão 17A do dono (2026-11-03): justificativa em toda refutação. Com porque opcional,
// {real:false} sem justificativa descartava o finding. porque é obrigatório e não vazio em todo
// veredito; o controlador ainda recusa porque só com espaços ou caracteres invisíveis (segunda
// camada, falha fechada).
const VEREDITO_SCHEMA = { type: 'object', additionalProperties: false, required: ['real', 'porque'], properties: { real: { type: 'boolean' }, porque: { type: 'string', minLength: 20 } } }

// Decisão 18C do dono (2026-11-03): com a headline travada, headline_tem_ideia na headline passa
// por esta confirmação antes de virar sinalização. promessaFalsa=true é verdade comercial.
const PROMESSA_SCHEMA = { type: 'object', additionalProperties: false, required: ['promessaFalsa', 'porque'], properties: { promessaFalsa: { type: 'boolean' }, porque: { type: 'string', minLength: 20 } } }

const CORRECAO_SCHEMA = { type: 'object', additionalProperties: false, required: ['resumo'], properties: {
  resumo: { type: 'string' },
  promptIa: { type: ['string', 'null'] },         // null = sem re-geração
  copyCorrigida: { type: ['string', 'null'] },    // null = copy segue como está
  acoes: ACOES_SCHEMA,                            // substitui o array inteiro (validado de novo); null/omitido mantém
} }

const PACOTE_SCHEMA = { type: 'object', additionalProperties: false, required: ['ok', 'pacotePath', 'gravados', 'falhas'], properties: {
  ok: { type: 'boolean' }, pacotePath: { type: 'string' },
  gravados: { type: 'array', items: { type: 'string' } },
  falhas: { type: 'array', items: { type: 'object', required: ['comando', 'resumo'], properties: {
    comando: { type: 'string' }, resumo: { type: 'string' },
  } } },
} }

// ── helpers ──────────────────────────────────────────────────────────────────
const DIRETOR = { agentType: 'hermes:diretor-de-arte' }        // opus no frontmatter (piso do papel)
const PRODUTOR = { agentType: 'hermes:produtor-de-criativo' }  // sonnet no frontmatter
const VALIDADOR = { agentType: 'hermes:validador-de-criativo' }// opus no frontmatter
const MECANICO = { agentType: 'hermes:mecanico-de-criativo' }  // haiku — só steps whitelisted chegam aqui

// agent() devolve null por indisponibilidade/schema inválido/timeout — e pode LANÇAR.
// Exceção vira null: todo call site trata null como desfecho estruturado. Morrer sem
// relatório não é opção (invariante herdado do odin 2.3.1 / mimyr 1.1.0).
let registrarTrabalho = () => {}
const tentar = async (prompt, opts) => { registrarTrabalho(); try { return await agent(prompt, opts) } catch (e) { return null } }

// Fallbacks nas DUAS pontas do tiering, espelhando odin/mimyr: chamada promovida (fable no
// diretor, opus no produtor) que não retorna cai pro piso do frontmatter e desliga a promoção
// pelo resto do run; chamada rebaixada pra haiku que não retorna repete UMA vez no produtor
// (Sonnet, piso do papel executor) e desliga o haiku. O registro não afirma culpa —
// indisponibilidade, schema inválido e timeout são indistinguíveis aqui. Um null JÁ NO PISO
// segue o tratamento normal do step (fail-closed de quem chamou). Roughs e produção
// são exceções: podem ter gasto API antes de perder o retorno; nunca recebem fallback.
const fallbacksModelo = []
let haikuMorto = false
let promocaoDiretorMorta = false
let promocaoProdutorMorta = false

// Escape pra interpolar texto livre em comando de shell (texto de arte vem do brief):
// aspas simples com quote-out. `q` deixa passar só o que é seguro sem aspas (letras, dígitos e
// _@%+=:,./-); todo o resto vira UM argumento entre aspas simples. TODO valor interpolado em
// comando montado pelo harness passa por `q` (python, scripts, saída, base, baseline, formato,
// arquétipo, texto) — o teste executa o comando montado num /bin/sh real.
const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`
const SEGURO = /^[A-Za-z0-9_@%+=:,./-]+$/
const q = (s) => (SEGURO.test(String(s)) ? String(s) : shq(s))
// Valor que começa com '-' seria lido pelo script como OPÇÃO, mesmo entre aspas: a flag longa leva
// o valor no mesmo token (--flag=valor); posicional e flag curta são recusados na validação.
const iniciaOpcao = (v) => String(v).startsWith('-')
const flagValor = (flag, v) => (iniciaOpcao(v) && flag.startsWith('--') ? [`${flag}=${q(v)}`] : [flag, q(v)])

// ── validação de entrada (lexical: o sandbox não tem filesystem) ─────────────
// Existência e symlink são verificados pelo operário e informados (symlinksForaDoCwd).
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,80}$/
const FLAG_RE = /^--?[A-Za-z0-9][\w-]*$/
// Campo do manifesto: posição (posicional) ou flag válida. Posição vence; a flag que a validação não
// aceitou nunca vai para o argv.
const campoPos = (c) => !!c && typeof c === 'object' && Number.isInteger(c.posicao) && c.posicao >= 0
const campoFlag = (c) => !!c && typeof c === 'object' && !campoPos(c) && typeof c.flag === 'string' && FLAG_RE.test(c.flag)
// Sem '-' inicial (o script leria o path como opção), sem espaço inicial/final (o path escrito com
// espaço de borda escapava da checagem de caminho absoluto) e sem quebra de linha (um comando por
// linha no bloco sh).
const pathSeguro = (p) => typeof p === 'string' && p.length > 0 && p === p.trim() && !/[\0\r\n]/.test(p) && !p.startsWith('-') && !/^([\\/~]|[A-Za-z]:)/.test(p) && !p.split(/[\\/]/).includes('..')
// Path que vai CRU para a prosa de um prompt (rotasPath, briefPath, dirs.*, artefatoPath, baseline): além
// de pathSeguro, sem '$', que um agente poderia expandir (`$HOME/...`) ao seguir a instrução.
const pathCru = (p) => pathSeguro(p) && !p.includes('$')
const dataReal = (s) => {
  const m = typeof s === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null
  if (!m) return false
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const bissexto = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0
  return mes >= 1 && mes <= 12 && d >= 1 && d <= [31, bissexto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes - 1]
}
const falha = (tipo, detalhe, acao) => ({ falha: { tipo, detalhe, acao } })
const blocoSh = (cmd) => '```sh\n' + cmd + '\n```'

// Valida o array de ações e o manifesto (quando há compor). Devolve {falha} ou {plano}.
// 'erro' = entrada inválida (path/forma); 'bloqueado' = fora do manifesto declarado pelo workspace.
function validarAcoes(acoes, manifesto) {
  if (!Array.isArray(acoes) || acoes.length === 0) return falha('erro', 'acoes deve ser um array não vazio de ações estruturadas')
  if (JSON.stringify(acoes).includes('```')) return falha('erro', 'acoes contém cerca de código (```), que não cabe em valor de argumento')
  const por = {}
  for (const a of acoes) {
    if (!a || typeof a !== 'object' || !['gerar', 'compor', 'validar'].includes(a.op)) return falha('erro', `ação inválida: op deve ser gerar, compor ou validar (recebi ${JSON.stringify(a && a.op)})`)
    if (por[a.op]) return falha('erro', `mais de uma ação ${a.op}: o contrato aceita no máximo uma por rota`)
    por[a.op] = a
  }
  const { gerar, compor, validar } = por
  const caminho = (v, campo) => pathSeguro(v) ? null : falha('erro', `${campo} inválido: ${JSON.stringify(v)} — o path deve ser relativo ao cwd, sem .. nem caminho absoluto`)
  const texto = (v, campo) => (typeof v === 'string' && v.length > 0) ? null : falha('erro', `${campo} deve ser texto não vazio`)
  const opcionalTexto = (v, campo) => (v === undefined || v === null || typeof v === 'string') ? null : falha('erro', `${campo} deve ser texto`)
  let f
  if (gerar) {
    f = texto(gerar.prompt, 'gerar.prompt') || caminho(gerar.saida, 'gerar.saida') || opcionalTexto(gerar.tamanho, 'gerar.tamanho') || opcionalTexto(gerar.provedor, 'gerar.provedor')
    if (f) return f
    if (gerar.referencias !== undefined && !Array.isArray(gerar.referencias)) return falha('erro', 'gerar.referencias deve ser um array de paths')
    for (const r of gerar.referencias || []) { f = caminho(r, 'gerar.referencias'); if (f) return f }
    const { rough } = gerar
    if (rough !== undefined && rough !== null && (typeof rough !== 'object' || !Object.entries(rough).every(([k, v]) => ['tamanho', 'provedor'].includes(k) && typeof v === 'string'))) {
      return falha('erro', 'gerar.rough só aceita tamanho e provedor, em texto: prompt, saída e referências do rough são os da própria ação')
    }
  }
  let spec = null
  if (compor) {
    if (!manifesto || typeof manifesto !== 'object' || !Array.isArray(manifesto.scripts)) return falha('bloqueado', 'ação compor exige o manifesto de scripts (manifesto-scripts.json) devolvido pelo portão; ausente ou sem a lista scripts', 'o workspace declara os compositores em manifesto-scripts.json (path em dirs.manifesto, default <dirs.scripts>/manifesto-scripts.json); o operário do portão lê e devolve em `manifesto`')
    const candidatos = manifesto.scripts.filter(x => x && x.nome === compor.compositor)
    if (candidatos.length > 1) return falha('bloqueado', 'manifesto: nome de compositor repetido')
    spec = candidatos[0]
    if (!spec) return falha('bloqueado', `compositor fora do manifesto: ${JSON.stringify(compor.compositor)}`, `declarar o compositor em manifesto-scripts.json (compositores declarados: ${manifesto.scripts.map(x => x && x.nome).filter(Boolean).join(', ') || 'nenhum'})`)
    if (!pathSeguro(spec.executavel)) return falha('bloqueado', `manifesto: executável inválido no compositor ${compor.compositor}`)
    const campos = spec.campos && typeof spec.campos === 'object' ? spec.campos : {}
    const tem = (o, k) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k)
    const valorSemOpcao = (v, c, nome) => (iniciaOpcao(v) && !(campoFlag(c) && c.flag.startsWith('--'))) ? falha('erro', `${nome} começa com '-' e o script o leria como opção: só flag longa (--nome) aceita esse valor`) : null
    const campo = (c) => campoPos(c) || campoFlag(c)
    // Posições declaradas do compositor: únicas e sem buraco (0..n-1). Duplicada ou com buraco
    // reordenaria ou deslocaria os argumentos do script em silêncio.
    const descritores = [campos.saida, campos.base, campos.formato, ...Object.values(campos.textos || {}), ...Object.values(campos.opcoes || {})]
    const flags = new Set()
    for (const c of descritores) {
      if (!c || typeof c !== 'object') continue
      if ('flag' in c && 'posicao' in c) return falha('bloqueado', 'manifesto: declare uma posição ou uma flag por campo')
      if (!campoFlag(c)) continue
      if (flags.has(c.flag) || c.flag === spec.sobrescrever) return falha('bloqueado', `manifesto: flag ${c.flag} repetida`)
      flags.add(c.flag)
    }
    const declarados = descritores.filter(campoPos).map(c => c.posicao)
    const repetida = declarados.find((n, i) => declarados.indexOf(n) !== i)
    if (repetida !== undefined) return falha('bloqueado', `manifesto: posição ${repetida} repetida em campos do compositor ${compor.compositor}`, 'cada campo posicional do manifesto usa uma posição própria (0, 1, 2...)')
    const buraco = declarados.length ? [...Array(declarados.length).keys()].find(n => !declarados.includes(n)) : undefined
    if (buraco !== undefined) return falha('bloqueado', `manifesto: posição ${buraco} ausente nos campos posicionais do compositor ${compor.compositor} (as posições devem ser 0..${declarados.length - 1} sem buraco)`, 'renumerar os campos posicionais do manifesto sem lacuna')
    f = caminho(compor.saida, 'compor.saida')
    if (f) return f
    if (!campo(campos.saida)) return falha('bloqueado', `manifesto: o compositor ${compor.compositor} não declara onde fica a saída (campos.saida)`)
    if (compor.base !== undefined) {
      if (compor.base !== '{{BASE}}') { f = caminho(compor.base, 'compor.base'); if (f) return f }
      if (!campo(campos.base)) return falha('bloqueado', `campo base não declarado no manifesto do compositor ${compor.compositor}`)
    }
    if (compor.formato !== undefined) {
      f = texto(compor.formato, 'compor.formato'); if (f) return f
      if (!campo(campos.formato)) return falha('bloqueado', `campo formato não declarado no manifesto do compositor ${compor.compositor}`)
      f = valorSemOpcao(compor.formato, campos.formato, 'compor.formato'); if (f) return f
    }
    for (const [grupo, escalar] of [['textos', v => typeof v === 'string' || typeof v === 'number'], ['opcoes', v => ['string', 'number', 'boolean'].includes(typeof v)]]) {
      const valores = compor[grupo] === undefined ? {} : compor[grupo]
      if (!valores || typeof valores !== 'object' || Array.isArray(valores)) return falha('erro', `compor.${grupo} deve ser um objeto chave → valor`)
      for (const [k, v] of Object.entries(valores)) {
        if (!tem(campos[grupo], k) || !campo(campos[grupo][k])) return falha('bloqueado', `${grupo === 'textos' ? 'texto' : 'opção'} não declarado no manifesto do compositor ${compor.compositor}: ${k}`, `declarar ${k} em campos.${grupo} do manifesto ou remover da ação`)
        if (!escalar(v)) return falha('erro', `compor.${grupo}.${k} deve ser um valor escalar`)
        f = valorSemOpcao(v, campos[grupo][k], `compor.${grupo}.${k}`); if (f) return f
      }
    }
    const usadas = [campos.saida, ...(compor.base !== undefined ? [campos.base] : []), ...(compor.formato !== undefined ? [campos.formato] : []), ...Object.keys(compor.textos || {}).map(k => campos.textos[k]), ...Object.keys(compor.opcoes || {}).map(k => campos.opcoes[k])].filter(campoPos).map(c => c.posicao).sort((a, b) => a - b)
    const falta = usadas.findIndex((n, i) => n !== i)
    if (falta >= 0) return falha('erro', `a ação omite o campo posicional ${falta}, mas usa uma posição maior: o script receberia os argumentos deslocados`, `informar o campo posicional ${falta} do compositor ${compor.compositor} (só os últimos posicionais são opcionais)`)
    if (compor.sobrescrever !== undefined && typeof compor.sobrescrever !== 'boolean') return falha('erro', 'compor.sobrescrever deve ser boolean')
    // sobrescrever: a flag com que o script regrava a saída, ou true quando ele sempre regrava.
    if (spec.sobrescrever !== undefined && spec.sobrescrever !== true && !(typeof spec.sobrescrever === 'string' && FLAG_RE.test(spec.sobrescrever))) return falha('bloqueado', `manifesto: flag sobrescrever inválida no compositor ${compor.compositor}`)
    if (compor.sobrescrever === true && spec.sobrescrever === undefined) return falha('bloqueado', `o compositor ${compor.compositor} não declara a flag sobrescrever no manifesto`)
    if (spec.logRender !== undefined && !pathSeguro(spec.logRender)) return falha('bloqueado', `manifesto: logRender inválido no compositor ${compor.compositor}`)
  }
  if (validar) {
    for (const k of ['render', 'logRender', 'baseline']) { if (validar[k] !== undefined && validar[k] !== null) { f = caminho(validar[k], `validar.${k}`); if (f) return f } }
    for (const k of ['formato', 'arquetipo', 'textoEsperado']) { f = opcionalTexto(validar[k], `validar.${k}`); if (f) return f }
    if (compor && validar.render !== undefined && validar.render !== null && validar.render !== compor.saida) return falha('erro', 'validar.render difere da saída da ação compor: o pre-flight valida o render composto')
  }
  return { plano: { gerar, compor, validar, spec } }
}

// Monta o argv como string de shell: executável do manifesto + campos → flag/posição, tudo por `q`.
// Posicionais primeiro (ordenados pela posição declarada), depois as flags.
function comandoGerar(g, saida) {
  // Prompt posicional: o '-' inicial ganha um espaço à frente (não vira opção). Quebra de linha fica
  // entre aspas (um argumento só, A3); o bloco de produção apresenta CADA comando num bloco sh próprio.
  const prompt = String(g.prompt)
  const a = [q(ARGS.python), q(`${DIR.scripts}/gerar_imagem.py`), q(iniciaOpcao(prompt) ? ` ${prompt}` : prompt), q(saida)]
  for (const r of g.referencias || []) a.push('--edit', q(r))
  if (g.tamanho) a.push(...flagValor('--tamanho', g.tamanho))
  if (g.provedor) a.push(...flagValor('--provedor', g.provedor))
  return a.join(' ')
}
function comandoCompor({ compor: c, spec }, base, sobrescrever) {
  const campos = spec.campos
  const itens = []
  if (c.base !== undefined) { const b = c.base === '{{BASE}}' ? base : c.base; if (b != null) itens.push([campos.base, b]) }
  itens.push([campos.saida, c.saida])
  if (c.formato !== undefined) itens.push([campos.formato, c.formato])
  for (const [k, v] of Object.entries(c.textos || {})) itens.push([campos.textos[k], v])
  for (const [k, v] of Object.entries(c.opcoes || {})) itens.push([campos.opcoes[k], v])
  const pos = itens.filter(([sp]) => campoPos(sp)).sort((a, b) => a[0].posicao - b[0].posicao).map(([, v]) => q(v))
  const flags = []
  for (const [sp, v] of itens) { if (!campoFlag(sp)) continue; if (v === true) flags.push(q(sp.flag)); else if (v !== false) flags.push(...flagValor(sp.flag, v)) }
  return [q(ARGS.python), q(`${DIR.scripts}/${spec.executavel}`), ...pos, ...flags, ...(sobrescrever && typeof spec.sobrescrever === 'string' ? [q(spec.sobrescrever)] : [])].join(' ')
}

// Modelo EFETIVO por step, registrado no momento de cada execução — não inferido de flags
// globais no fim (um fallback tardio não pode re-rotular steps que já rodaram no tier certo;
// finding #5 do Codex na revisão 1.0.1). Última execução vence (steps repetem por iteração).
const execucoesPorStep = {}
const registrarExec = (step, modelo) => { execucoesPorStep[step] = modelo }

async function chamarDiretor(step, prompt, opts) {
  const t = TIERING[step]
  const base = { ...DIRETOR, ...(t.effort ? { effort: t.effort } : {}), ...opts }
  if (t.modelo === 'fable' && !promocaoDiretorMorta) {
    const r = await tentar(prompt, { ...base, model: 'fable' })
    if (r) { registrarExec(step, 'fable'); return r }
    promocaoDiretorMorta = true
    fallbacksModelo.push({ step, chamada: base.label, de: 'fable (promoção)', para: 'opus (frontmatter)', causa: 'a chamada promovida não retornou (tier indisponível, schema inválido ou timeout — indistinguíveis aqui); promoção desligada para o resto do run' })
  }
  registrarExec(step, t.modelo === 'fable' ? 'opus (fallback da promoção)' : t.modelo)
  return await tentar(prompt, base)
}

async function chamarProdutor(step, prompt, opts) {
  const t = TIERING[step]
  const base = { ...PRODUTOR, ...(t.effort ? { effort: t.effort } : {}), ...opts }
  if (step === 'producao') {
    // Retorno perdido não distingue indisponibilidade de geração já efetuada.
    registrarExec(step, t.modelo)
    return await tentar(prompt, { ...base, ...(t.modelo === 'opus' ? { model: 'opus' } : {}) })
  }
  if (t.modelo === 'haiku' && !haikuMorto) {
    const r = await tentar(prompt, { ...base, ...MECANICO })
    if (r) { registrarExec(step, 'haiku'); return r }
    haikuMorto = true
    fallbacksModelo.push({ step, chamada: base.label, de: 'haiku (mecanico)', para: 'sonnet (produtor)', causa: 'a chamada rebaixada não retornou; haiku desligado para o resto do run' })
    registrarExec(step, 'sonnet (fallback do haiku)')
    return await tentar(prompt, base)
  }
  if (t.modelo === 'opus' && !promocaoProdutorMorta) {
    const r = await tentar(prompt, { ...base, model: 'opus' })
    if (r) { registrarExec(step, 'opus'); return r }
    promocaoProdutorMorta = true
    fallbacksModelo.push({ step, chamada: base.label, de: 'opus (promoção)', para: 'sonnet (frontmatter)', causa: 'a chamada promovida não retornou; promoção desligada para o resto do run' })
    registrarExec(step, 'sonnet (fallback da promoção)')
    return await tentar(prompt, base)
  }
  registrarExec(step, t.modelo === 'haiku' ? 'sonnet (haiku desligado no run)' : t.modelo === 'opus' ? 'sonnet (promoção desligada no run)' : t.modelo)
  return await tentar(prompt, base)
}

async function chamarMecanico(step, prompt, opts) {
  const t = TIERING[step]
  const base = { ...PRODUTOR, ...(t.effort ? { effort: t.effort } : {}), ...opts }
  if (step === 'roughs') {
    registrarExec(step, t.modelo)
    return await tentar(prompt, { ...base, ...(t.modelo === 'haiku' ? MECANICO : {}) })
  }
  if (t.modelo === 'haiku' && !haikuMorto) {
    const r = await tentar(prompt, { ...base, ...MECANICO })
    if (r) { registrarExec(step, 'haiku'); return r }
    haikuMorto = true
    fallbacksModelo.push({ step, chamada: base.label, de: 'haiku (mecanico)', para: 'sonnet (produtor)', causa: 'a chamada rebaixada não retornou; haiku desligado para o resto do run' })
    registrarExec(step, 'sonnet (fallback do haiku)')
    return await tentar(prompt, base)
  }
  // haiku morto ou rebaixamento desligado: roda no produtor (sonnet), piso do papel executor
  registrarExec(step, t.modelo === 'haiku' ? 'sonnet (haiku desligado no run)' : t.modelo)
  return await tentar(prompt, base)
}

// Validador é opus SEMPRE (MODELOS_STEP não permite outro modelo) — só o effort é configurável.
const chamarValidador = (step, prompt, extra) => { registrarExec(step, 'opus'); return tentar(prompt, { ...VALIDADOR, ...(TIERING[step].effort ? { effort: TIERING[step].effort } : {}), ...extra }) }

// Uma tentativa por comando de geração. O controlador não conhece o estado da API;
// o executor preserva as evidências e o humano reconcilia antes de autorizar outra.
const POLITICA_GERACAO = `Execute cada comando no máximo UMA vez. Não repita em falha,
      timeout, resposta vazia ou perda de conexão, mesmo que nenhum arquivo tenha aparecido.
      Pare de iniciar gerações ao detectar falha; aguarde somente as já iniciadas. Preserve
      arquivos, logs e recibos disponíveis, sem credenciais. Reporte comandos, saídas parciais
      e falhas observadas; resultado incerto exige reconciliar antes de qualquer nova tentativa.`
function falhaGeracao(fase, detalhe, parcial) {
  return {
    status: 'erro', fase, detalhe, parcial, requerReconciliacao: true,
    fallbacks: fallbacksModelo, modelos: relatorioModelos(),
    acao: 'preservar arquivos, logs, recibos e respostas parciais; reconciliar os efeitos reais com o humano antes de retomar. Não reinvocar geração nem trocar de executor para repetir. Outra tentativa exige decisão humana e orçamento revisto; o harness não oferece transação sobre a API',
  }
}

// ── Fase 0: args válidos (falha barata antes de gastar agente) ───────────────
let ARGS = args
if (typeof ARGS === 'string') {
  try { ARGS = JSON.parse(ARGS) } catch {
    return { status: 'erro', fase: 'Args', detalhe: 'args chegou como string e não é JSON válido', acao: 'reinvocar o Workflow com args objeto: {estagio, briefPath|rotasPath, python, hoje}' }
  }
}
if (!ARGS || typeof ARGS !== 'object' || Array.isArray(ARGS)) {
  return { status: 'erro', fase: 'Args', detalhe: `args deve ser um objeto JSON, recebi ${Array.isArray(ARGS) ? 'array' : typeof ARGS}`, acao: 'reinvocar o Workflow com args objeto: {estagio, briefPath|rotasPath, python, hoje}' }
}
if (!['rotas', 'produzir'].includes(ARGS.estagio)) {
  return { status: 'erro', fase: 'Args', detalhe: `estagio deve ser 'rotas' ou 'produzir', recebi: ${ARGS.estagio}`, acao: "reinvocar com estagio: 'rotas' (brief → roughs) ou 'produzir' (rota aprovada → render)" }
}
const rotasProntas = ARGS.estagio === 'rotas' && ARGS.rotasPath != null
const chaveEntrada = ARGS.estagio === 'rotas' && !rotasProntas ? 'briefPath' : 'rotasPath'
const argsFaltando = [chaveEntrada, 'python', 'hoje'].filter(k => !ARGS[k])
if (argsFaltando.length > 0) {
  return { status: 'erro', fase: 'Args', detalhe: `args obrigatórios ausentes: ${argsFaltando.join(', ')}`, acao: `reinvocar o Workflow com args completos: {estagio: '${ARGS.estagio}', ${chaveEntrada}, python, hoje} — python é o venv do workspace, validado pela skill ANTES de invocar` }
}
// Entrada validada ANTES de qualquer agente: data real de calendário, paths relativos ao cwd
// (sem .. nem caminho absoluto). Symlink e existência são do operário (portão informa).
if (!dataReal(ARGS.hoje)) return { status: 'erro', fase: 'Args', detalhe: `hoje deve ser uma data real AAAA-MM-DD, recebi: ${JSON.stringify(ARGS.hoje)}`, acao: 'reinvocar com hoje no formato AAAA-MM-DD de calendário real' }
if (!pathCru(ARGS[chaveEntrada])) return { status: 'erro', fase: 'Args', detalhe: `${chaveEntrada} inválido: ${JSON.stringify(ARGS[chaveEntrada])} — deve ser relativo ao cwd, sem .. nem caminho absoluto`, acao: `reinvocar com ${chaveEntrada} dentro do cwd do workspace` }
for (const k of ['marketing', 'branding', 'contexto', 'scripts', 'manifesto']) {
  const v = ARGS.dirs && typeof ARGS.dirs === 'object' && !Array.isArray(ARGS.dirs) ? ARGS.dirs[k] : undefined
  if (v && !pathCru(v)) return { status: 'erro', fase: 'Args', detalhe: `dirs.${k} inválido: ${JSON.stringify(v)} — deve ser relativo ao cwd, sem .. nem caminho absoluto`, acao: 'a skill resolve os paths-base dentro do cwd do workspace; reinvocar com dirs corrigido' }
}
// Segmentos permitidos: cada um vira nome de pasta de render, então a mesma forma segura do slug; lista sem repetição.
if (ARGS.segmentos !== undefined && !(Array.isArray(ARGS.segmentos) && ARGS.segmentos.length > 0 && ARGS.segmentos.every(s => typeof s === 'string' && SLUG_RE.test(s)) && new Set(ARGS.segmentos).size === ARGS.segmentos.length)) return { status: 'erro', fase: 'Args', detalhe: `segmentos inválido: ${JSON.stringify(ARGS.segmentos)} — lista não vazia de slugs sem repetição (^[a-z0-9][a-z0-9_-]{0,80}$)`, acao: 'reinvocar com args.segmentos igual ao campo segmentos do perfil do negócio (minúsculas, sem espaço nem barra)' }
if (rotasProntas && ARGS.briefPath) return { status: 'erro', fase: 'Args', detalhe: 'o estágio rotas recebeu briefPath e rotasPath', acao: 'escolher um: briefPath para o diretor propor as rotas, ou rotasPath para gerar os roughs das que já estão no artefato' }
const variacaoValida = v => !!v && typeof v === 'object' && Object.keys(v).every(k => ['rotasPathPai', 'variavel', 'imagemBase'].includes(k)) &&
  pathCru(v.rotasPathPai) && typeof v.variavel === 'string' && Object.hasOwn(VARIAVEIS, v.variavel) && (v.imagemBase === undefined || pathCru(v.imagemBase))
if (ARGS.variacao !== undefined && (chaveEntrada !== 'briefPath' || !variacaoValida(ARGS.variacao))) return { status: 'erro', fase: 'Args', detalhe: `variacao inválida: ${JSON.stringify(ARGS.variacao)}`, acao: `no estágio rotas, com briefPath: {rotasPathPai, variavel, imagemBase?}, paths relativos ao cwd e uma variável só entre ${Object.keys(VARIAVEIS).join(', ')}. Público usa o mesmo render e não passa pelo fluxo. No estágio produzir, a variável vem do artefato` }
if (ARGS.segmento !== undefined) return { status: 'erro', fase: 'Args', detalhe: 'args.segmento deixou de existir: o segmento é por rota e o perfil declara a lista', acao: 'reinvocar com args.segmentos: a lista do campo segmentos do perfil' }
// python: UM executável (o venv do workspace). Comando composto ("uv run python", "python -m x") não é
// suportado: virar um token único só falharia depois, no mecânico, com "command not found". Caminho com
// espaço é aceito (o quoting o trata como um argumento): vale quando o primeiro trecho já tem barra
// ("/dir com espaço/venv/bin/python") ou quando a string tem barra e o primeiro trecho não é lançador
// conhecido, atribuição nem seguido de opção ("meu venv/bin/python"). Sem barra, o espaço indica comando
// com argumentos e é recusado; wrapper desconhecido que pareça diretório vira caminho e falha no
// mecânico com "command not found" (limite aceito: crie um wrapper executável).
const SEP = /[\\/]/
const LANCADOR = /^(uv|poetry|pipenv|conda|pipx|pyenv|env|sudo|nice|nohup|time|exec|bash|sh|zsh|py|python[\d.]*|npx|node|docker|arch|xcrun)$/i
const pythonComposto = (p) => {
  if (!/\s/.test(p)) return false
  const primeiro = p.split(/\s/)[0]
  if (SEP.test(primeiro)) return false
  return !SEP.test(p) || LANCADOR.test(primeiro) || primeiro.includes('=') || /\s-/.test(p)
}
if (typeof ARGS.python !== 'string' || ARGS.python !== ARGS.python.trim() || /[\0\r\n]/.test(ARGS.python) || ARGS.python.startsWith('-') || pythonComposto(ARGS.python)) {
  return { status: 'erro', fase: 'Args', detalhe: `python inválido: ${JSON.stringify(ARGS.python)} — deve ser UM executável (caminho do venv do workspace), sem espaço nas bordas, sem quebra de linha, sem '-' inicial e sem comando composto como "uv run python"`, acao: 'reinvocar com args.python apontando para o executável do venv (ex.: .venv/bin/python); comando composto não é suportado — crie um wrapper executável se precisar de "uv run"' }
}
// Perfil é escolha de custo/rigor do dono. Valor fora do enum ("Máximo", "maximum") caía em
// silêncio no default — menos lentes e verde sem registro da troca. Ausente usa o default
// documentado; acento e caixa são normalizados; qualquer outro valor é erro antes de gastar agente.
const PERFIL_ID = ARGS.perfil === undefined ? 'balanceado' : typeof ARGS.perfil === 'string' ? ARGS.perfil.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() : ''
if (!Object.prototype.hasOwnProperty.call(PERFIS, PERFIL_ID)) return { status: 'erro', fase: 'Args', detalhe: `perfil desconhecido: ${JSON.stringify(ARGS.perfil)} (use ${Object.keys(PERFIS).join(', ')})`, acao: 'reinvocar com o perfil escolhido pelo dono no plano de custo' }
const perfil = PERFIS[PERFIL_ID]

// Paths-base do workspace: resolvidos pela SKILL (regra única) e injetados via args.dirs.
// Ausência parcial é apenas retrocompatibilidade e cai no default documentado; o harness
// nunca lê config de path.
const dirsArg = ARGS.dirs && typeof ARGS.dirs === 'object' && !Array.isArray(ARGS.dirs) ? ARGS.dirs : {}
const DIR = {
  marketing: dirsArg.marketing || 'marketing',
  branding: dirsArg.branding || 'branding',
  contexto: dirsArg.contexto || 'contexto',
  scripts: dirsArg.scripts || 'scripts',
}
DIR.manifesto = dirsArg.manifesto || `${DIR.scripts}/manifesto-scripts.json`

// Resolução do tiering: defaults da tabela + pedido dos args, com a whitelist decidindo.
// Pedido recusado NÃO degrada o run — o step roda no default e a recusa vai pro relatório.
const tieringRecusado = []
const TIERING = {}
{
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
  for (const step of new Set([...Object.keys(pedidoModelos), ...Object.keys(pedidoEfforts)])) {
    if (!Object.prototype.hasOwnProperty.call(MODELOS_STEP, step)) tieringRecusado.push({ step, pedido: pedidoModelos[step] ?? pedidoEfforts[step], causa: `step desconhecido (existem: ${Object.keys(MODELOS_STEP).join(', ')})` })
  }
}
log(`Tiering por step: ${Object.entries(TIERING).map(([s, t]) => `${s}=${t.modelo}${t.effort ? `(${t.effort})` : ''}`).join(' · ')}`)
if (tieringRecusado.length > 0) log(`Tiering: ${tieringRecusado.length} pedido(s) recusado(s) pela whitelist — ver modelos.recusados no relatório`)

// Modelos EFETIVOS e efforts PEDIDOS por step — do registro de execução real (execucoesPorStep), não de
// flags globais: um fallback tardio não re-rotula step que já rodou no tier certo. Step nunca
// despachado neste run aparece com o configurado + a marca "(não despachado)". Em TODO desfecho.
const relatorioModelos = () => ({
  porStep: Object.fromEntries(Object.keys(MODELOS_STEP).map(s => {
    const t = TIERING[s]
    const efetivo = execucoesPorStep[s] || `${t.modelo} (não despachado no run)`
    return [s, { modelo: efetivo, effort: t.effort || 'não definido pelo harness (o runtime decide)' }]
  })),
  recusados: tieringRecusado,
})

// ═════════════════════════════════════════════════════════════════════════════
// ESTÁGIO A — ROTAS: briefing interrogado → prancheta → rotas → roughs → humano
// ═════════════════════════════════════════════════════════════════════════════
// Só a pasta admite barra final. Em arquivo, "arte.png/" é um diretório.
const semPonto = (x) => x.replace(/^(\.\/)+/, '')
const pastaRenders = semPonto(`${DIR.marketing.replace(/\/+$/, '')}/criativos/renders`)
const renderDaRota = (segmento, slug) => `${pastaRenders}/${segmento}/${slug}.png`
// Compare possíveis colisões também em volumes sem distinção de caixa. Para
// confirmar um arquivo gerado, exija a grafia comandada até em sistemas sensíveis.
const chaveDestino = p => p.split(/[\\/]+/).filter(x => x && x !== '.').join('/').normalize('NFC').toLowerCase()
const confirmaSaida = (artefatos, saida) => Array.isArray(artefatos) && artefatos.length === 1 &&
  pathSeguro(artefatos[0]) && semPonto(artefatos[0]) === semPonto(saida)
// Texto esperado sem log de render declarado: o validador pularia o texto fiel (A7).
const semLogRender = (plano, rota) => !!((plano.validar && plano.validar.textoEsperado) || rota.textoEsperado) && !((plano.validar && plano.validar.logRender) || plano.spec.logRender)
// Arte com texto e sem textoEsperado: o pré-voo não teria com o que comparar e a peça sairia sem ninguém conferir.
// O rough sai de gerar.prompt e as imagens finais de promptIa: se os dois divergem, a pessoa aprova uma cena e
// paga outra. Espaço e quebra de linha não contam.
const compacto = t => String(t).replace(/\s+/g, ' ').trim()
const mesmoTexto = (a, b) => compacto(a) === compacto(b)
const promptDivergente = (plano, rota) => !!plano.gerar && !!rota.promptIa && !mesmoTexto(plano.gerar.prompt, rota.promptIa)
// O número da rota entra no nome dos arquivos do run.
const numeroDeRota = n => Number.isInteger(n) && n >= 1
const semTextoEsperado = (plano, rota) => Object.values(plano.compor.textos || {}).some(v => String(v).trim()) && !(plano.validar?.textoEsperado || rota.textoEsperado)
// "Sem prompt" não é "sem geração": quem diz é o arquétipo ou o semGeracao explícito.
const semImagemGerada = rota => rota.arquetipo === 'texto' || rota.semGeracao === true
const formatoValidado = (plano, rota) => plano.validar?.formato || rota.formato || plano.compor.formato || 'feed'
// Script que não regrava só recusaria na composição, depois das imagens pagas.
const naoRegrava = plano => plano.spec.sobrescrever === undefined ? `o compositor ${plano.compor.compositor} não declara sobrescrever no manifesto e recusaria gravar por cima` : null
const DECLARAR_SOBRESCREVER = `declarar em ${DIR.manifesto}, na entrada do compositor, o campo sobrescrever: a flag com que o script regrava a saída (ou true, se ele sempre regrava)`
// Validador que não confere o texto só apareceria no pré-voo, com as imagens já pagas.
const TESTAR_VALIDADOR = 'O validador do workspace precisa aceitar --log-render e imprimir checks com texto_fiel: conferir num PNG de exemplo antes de pagar imagem'
// O que decide como a peça sai, campo a campo, com o valor que vale de fato. Nome, destino, log, rascunho e régua
// ficam de fora: mudam em toda variação sem mudar a arte.
const retrato = (plano, rota) => {
  const { gerar, compor, validar } = plano
  const porChave = grupo => Object.fromEntries(Object.entries(compor[grupo] || {}).map(([k, v]) => [`compor.${grupo}.${k}`, v]))
  const campos = {
    arquetipo: rota.arquetipo, segmento: rota.segmento, textoEsperado: validar?.textoEsperado || rota.textoEsperado,
    'gerar.prompt': semImagemGerada(rota) ? gerar?.prompt : compacto(gerar?.prompt || rota.promptIa || ''),
    'gerar.referencias': gerar?.referencias?.length ? gerar.referencias : null, 'gerar.tamanho': gerar?.tamanho, 'gerar.provedor': gerar?.provedor,
    'compor.compositor': compor.compositor, 'compor.base': compor.base && semPonto(compor.base), 'compor.formato': compor.formato,
    ...porChave('textos'), ...porChave('opcoes'),
    'validar.formato': formatoValidado(plano, rota), 'validar.arquetipo': validar?.arquetipo || rota.arquetipo,
  }
  // Opção em false não vai para o comando: é o mesmo que não declarar.
  return Object.fromEntries(Object.entries(campos).filter(([, v]) => v != null && v !== false))
}
const mudancasEntre = (de, para) => [...new Set([...Object.keys(de), ...Object.keys(para)])]
  .filter(campo => JSON.stringify(de[campo]) !== JSON.stringify(para[campo]))
  .map(campo => ({ campo, de: de[campo] ?? null, para: para[campo] ?? null }))
const foraDaVariavel = (mudancas, variavel) => mudancas.filter(({ campo }) => !VARIAVEIS[variavel].campos.some(p => campo === p || campo.startsWith(`${p}.`)))
const descreverMudancas = mudancas => mudancas.map(({ campo, de, para }) => `${campo} (de ${JSON.stringify(de)} para ${JSON.stringify(para)})`).join(', ')

// A mesma leitura serve ao portão da rota aprovada e ao pai de uma variação.
const lerRotaAprovada = (rotasPath, intro, opts) => chamarProdutor('portao',
  `${intro} Leia ${rotasPath} (artefato de rotas):
  - aprovada=true SOMENTE se o frontmatter tem rota_aprovada: <n> apontando pra uma rota que
    existe no artefato. null/ausente/inválido → aprovada=false com motivo. Você NÃO improvisa.
  - Extraia da rota aprovada: n, nome, arquetipo, slug (do artefato), segmento (o da rota aprovada, subpasta de renders), formato,
    promptIa (null se arquétipo texto), textoEsperado (o texto da arte previsto
    nas acoes/brief), copy (headline/body/descricao do brief, como texto corrido; null se o
    brief não traz copy), baselinePath (da prancheta), mockupPath (se o brief/registry aponta
    mockup de produto; senão null), briefPath e briefResumo (3-5 linhas: mensagem, público,
    oferta/prazo prometidos — o crit julga completude por isso).
    Extraia também: acoes (array de ações estruturadas gerar/compor/validar, cópia fiel dos
    campos do artefato), variavel (sempre: a do frontmatter de uma variação controlada, ou null quando ele não a traz) e, quando
    o artefato os traz, semGeracao (boolean) e headlineTravada (boolean) da rota — nunca invente; ausente = omita o campo.
  - renderJaExiste: o arquivo da SAÍDA da ação compor da rota aprovada (o render que o run vai sobrescrever, sob ${DIR.marketing}/criativos/renders/<segmento>/<slug>.png) já existe no disco?
  - reproduzir: o frontmatter tem reproduzir: true?
  - candidatosNoDisco: os arquivos ${DIR.marketing}/criativos/base/<slug>__rota<n>__cand* da rota aprovada e os
    ${DIR.marketing}/criativos/base/<slug>__cand* (nome de versão anterior, sem a rota) que já existem no
    disco (confira com ls), cada path relativo ao cwd. Nenhum = lista vazia, inclusive na recusa.
  - roughExiste: o arquivo de rough da rota APROVADA (a saída da ação gerar dela)
    existe no disco? Confira de verdade (ls). Quando aprovada=false, devolva roughExiste=false.
    Rota com acoes SEM ação gerar (arquétipo texto ou semGeracao) não tem rough: não há arquivo a
    conferir, devolva roughExiste=true.
  - manifesto: se o arquivo ${DIR.manifesto} existe, devolva o conteúdo dele, JSON tal qual está
    (você só lê e repassa; não interprete nem complete). Ausente = omita o campo.
  - symlinksForaDoCwd: liste os paths sob ${DIR.marketing}, ${DIR.branding}, ${DIR.contexto} e ${DIR.scripts}
    que são symlink e resolvem para fora do cwd (confira de verdade, ex.: find -type l + realpath).
    Nenhum = array vazio.
  ok=false (com motivo) se o artefato não existe ou está incompleto. Os quatro booleans
  (aprovada, renderJaExiste, reproduzir, roughExiste) são SEMPRE respondidos, inclusive na
  recusa (com false). Retorne o objeto.`,
  { ...opts, schema: PORTAO_SCHEMA }
)

if (ARGS.estagio === 'rotas') {
  phase('Rotas')
  const pararRotas = (status, detalhe, acao) => ({ status, fase: 'Rotas', detalhe, acao, fallbacks: fallbacksModelo, modelos: relatorioModelos() })
  const { variacao } = ARGS

  // Variação controlada: o pai é lido antes do diretor. Sem a rota e o render dele não há com o que comparar.
  let pai = null
  if (variacao) {
    log(`Lendo o vencedor em ${variacao.rotasPathPai} — variação de ${variacao.variavel}`)
    const lido = await lerRotaAprovada(variacao.rotasPathPai, `Leia o vencedor de uma variação controlada. Nada dele será regravado neste run. Se o run dele corrigiu a composição, a ação compor
  que vale é a da peça final, em ${DIR.marketing}/producao/pacotes-aprovacao/<data>-<slug>-rota<n>/_decisao.md (o mais recente): devolva essa em acoes.
  O pacote antigo fica em <data>-<slug>/, sem o número da rota, e não traz essa ação. Se só existe ele, com iteracoes maior que 1, e o frontmatter do artefato
  não tem composicao_final: true, devolva ok=false com o motivo: falta registrar no artefato do pai a composição que foi ao ar.`, { label: 'variacao:pai', phase: 'Rotas' })
    if (!lido) return pararRotas('erro', 'o leitor do artefato do pai não retornou', 'reinvocar com resumeFromRunId')
    if (!lido.ok || !lido.aprovada || !lido.rota) return pararRotas('bloqueado', lido.motivo || 'o artefato do pai não tem rota aprovada', 'apontar em variacao.rotasPathPai o artefato de rotas do vencedor, com rota_aprovada gravada e, se a peça foi corrigida, com a ação compor que foi ao ar e composicao_final: true; nenhuma imagem foi gerada')
    const { rota } = lido
    const { plano, falha: recusa } = validarAcoes(rota.acoes, lido.manifesto)
    if (!plano?.compor) return pararRotas('bloqueado', `acoes da rota do pai: ${recusa?.detalhe || 'sem ação compor'}`, 'registrar no artefato do pai as acoes da peça que foi ao ar (contrato de ações); sem elas ninguém sabe o que ficou igual')
    if (semTextoEsperado(plano, rota)) return pararRotas('bloqueado', 'a arte do pai leva texto e a rota dele não traz textoEsperado', 'declarar em textoEsperado, no artefato do pai, o texto que foi ao ar e reinvocar; nenhuma imagem foi gerada')
    const baseline = renderDaRota(rota.segmento, rota.slug)
    if (!lido.renderJaExiste || !pathCru(baseline) || semPonto(plano.compor.saida) !== baseline) return pararRotas('bloqueado', `o render do pai não está em ${baseline}`, 'recuperar o render do vencedor nesse caminho: ele é a baseline da variação')
    // Gerar a mesma cena outra vez daria outra foto. Fora da variável imagem, a variação usa a imagem que o pai usou.
    const reusaImagem = variacao.variavel !== 'imagem' && plano.compor.base === '{{BASE}}'
    if (reusaImagem && !variacao.imagemBase) return pararRotas('bloqueado', `o pai tem imagem gerada e a variável é ${variacao.variavel}: falta variacao.imagemBase`, 'passar em variacao.imagemBase o candidato escolhido do pai (marcado no grid.md do pacote dele) ou declarar imagem como variável; nenhuma imagem foi gerada')
    // Render, régua e log do pai são dele: copiados, o pré-voo da variação conferiria a peça errada.
    const logPai = plano.validar?.logRender
    const validar = plano.validar && { ...plano.validar, render: undefined, baseline: undefined, logRender: logPai?.replaceAll(rota.slug, '{slug}') }
    const acoes = [...(reusaImagem || !plano.gerar ? [] : [plano.gerar]), reusaImagem ? { ...plano.compor, base: variacao.imagemBase } : plano.compor, ...(validar ? [validar] : [])]
    const modelo = { arquetipo: rota.arquetipo, segmento: rota.segmento, textoEsperado: rota.textoEsperado, promptIa: reusaImagem ? null : rota.promptIa,
      ...(reusaImagem || rota.semGeracao ? { semGeracao: true } : {}), acoes }
    pai = { slug: rota.slug, baseline, modelo, reusaImagem, rough: plano.gerar?.saida, log: logPai?.includes(rota.slug) ? semPonto(logPai) : null,
      retrato: retrato({ gerar: reusaImagem ? undefined : plano.gerar, compor: acoes.find(a => a.op === 'compor'), validar: plano.validar }, modelo) }
  }

  const BRIEFING = `BRIEFING INTERROGADO: o brief tem produto, público, objetivo, UMA mensagem central E a
       ideia do Portão 1 consolidada nele — observação humana (verdade específica observável;
       cumplicidade genérica do tipo "quem tem X entende" NÃO é observação), headline aprovada
       nos 4 testes de copy (troca do termo definidor, fala humana, "e daí?", verdade
       comercial) e hierarquia de leitura (1º / 2º / produto / ação)? Falta qualquer um →
       ok=false com motivo listando o que falta (na recusa devolva SÓ ok e motivo — sem slug,
       sem artefato, sem rotas). Você não completa com suposição, e brief sem ideia NÃO vira
       rota: rough custa API e peça sem ideia não se conserta em composição.`
  // Sem isso o brief de um teste de uma variável viraria duas ou três ideias diferentes.
  const SO_COM_VARIACAO = 'com variavel ou baseado_em no frontmatter (baseado_em_analise não conta) é variação controlada: ok=false, com motivo pedindo para reinvocar com args.variacao.'
  const pedidoNormal = () => `Você é o diretor de arte do run. Brief: ${ARGS.briefPath} (leia-o primeiro).
    1. ${BRIEFING}
       Brief ${SO_COM_VARIACAO}
    2. PRANCHETA: leia ${DIR.branding}/principios-criativos.md, ${DIR.branding}/arquetipos-criativos.md,
       ${DIR.contexto}/identidade-visual.md, o índice ${DIR.marketing}/referencias/banco-visual/_indice.csv
       (e os .md/.png das referências que casam com o brief;
       priorize a linguagem do anúncio pela coluna indicada no contrato do diretor de arte e inclua
       ao menos uma referência de fora da conta. A vencedora do arquétipo e segmento serve de comparação).
       Consulte o cardápio em ${DIR.branding} conforme o contrato do diretor e os aprendizados de
       produção do branding, quando disponíveis. Compile:
       baselinePath (PNG da vencedora ou null), paleta, o que clonar, o que evitar, aprendizados.
    3. ROTAS: proponha ${perfil.rotas} rotas visuais GENUINAMENTE distintas (composição/ângulo/
       mood — não variações da mesma ideia), cada uma com: n (1..${perfil.rotas}), nome curto,
       formatoAnuncio (slug do cardápio quando existir, diferente em cada rota. Pelo menos uma rota usa
       um formato que a conta nunca rodou. Se depender de material real, como comentário ou mensagem
       de cliente, só proponha a rota se o material existir no workspace),
       arquetipo (slug canônico do branding), segmento (${ARGS.segmentos ? `UM de ${JSON.stringify(ARGS.segmentos)}, o que melhor descreve a peça; os segmentos permitidos vêm do perfil do negócio` : 'um dos segmentos permitidos pelo perfil do negócio'}, que nomeia a
       subpasta de renders), composicao executável, textoEsperado (o texto que a arte mostra, como o validador do
       workspace o compara; obrigatório quando a ação compor leva textos), promptIa (fotografia
       realista, SEM texto na imagem; null se arquétipo texto), acoes (contrato estruturado, abaixo) —
       o render sai OBRIGATORIAMENTE em ${DIR.marketing}/criativos/renders/<segmento>/<slug>.png, a convenção
       canônica do registry, e, nos arquétipos com imagem IA, a ação compor leva o path da imagem-base
       escrito como o placeholder literal {{BASE}} (o harness substitui em CÓDIGO pelo candidato
       selecionado; nunca escreva um path real de base) —, referencia que ancora e porque. Se o brief pedir arquétipo diferente do trilho vencedor, preencha conflitoTrilho.
       Rota de arquétipo sem imagem IA que NÃO seja 'texto' (ex.: produtotexto sobre mockup do
       produto) leva semGeracao: true e promptIa null; sem o campo, o harness exige {{BASE}}.
       Rota com semGeracao: true não tem ação gerar: o render sai determinístico do mockup (ação compor, custo zero).
       CONTRATO ESTRUTURADO: leia ${DIR.manifesto} (compositores, campos e logRender que o workspace
       declara), devolva seu conteúdo no campo manifesto da resposta e, em cada rota, \`acoes\` (obrigatório) — o harness monta o comando em código.
       acoes = no máximo uma de cada: gerar {prompt (o mesmo texto de promptIa), saida (PNG distinto por rough, fora da
       pasta de renders), referencias?, tamanho? e provedor? (da VERSÃO FINAL: é com eles que saem as imagens pagas depois
       da aprovação), rough?: {tamanho?, provedor?} (os mais baratos que comunicam a rota, só para o rascunho)} · compor {compositor (NOME do manifesto), base: "{{BASE}}" nos arquétipos com imagem IA,
       saida (render canônico), textos, formato, opcoes, sobrescrever} · validar {formato?, arquetipo?,
       textoEsperado?, logRender?, baseline?}. Só compositor, textos e opções declarados no manifesto;
       paths relativos ao cwd, sem '..' e sem '-' inicial; nenhum valor com quebra de linha (o prompt
       da ação gerar é a exceção). Rota com textoEsperado precisa de logRender (no compositor ou na
       ação validar). Rota sem acoes encerra o run em erro, antes de qualquer rough.
    4. Defina o slug na convenção do registry (${DIR.marketing}/registry/README.md) e ESCREVA o artefato
       ${DIR.marketing}/registry/criativos/<slug>__rotas.md com frontmatter YAML: slug, brief_path,
       criado_em: ${ARGS.hoje}, rota_aprovada: null, prancheta e as rotas completas nas chaves
       locais indicadas pelo diretor, mais uma seção legível '## Rotas' com o porquê de cada uma.
       A aprovação é humana, fora deste run.
    Use formatoAnuncio apenas na resposta estruturada de cada rota. Preserve no artefato a chave
    local do cardápio. Mantenha formato e opcoes da ação compor exatamente como definidos no manifesto.`
  // Rotas de hermes:direcao-de-arte: a pessoa já as leu. O run só confere, gera os roughs que faltam e para no portão.
  const pedidoProntas = () => `Você é o diretor de arte do run. As rotas já estão escritas em ${ARGS.rotasPath} (leia-o primeiro):
    você confere e transcreve. Não proponha, não complete, não corrija e não regrave nada.
    1. ${BRIEFING}
       O brief é o de brief_path. Brief ou artefato ${SO_COM_VARIACAO}
    2. Rota sem segmento ou sem acoes, ou artefato sem rotas → ok=false com motivo dizendo qual e o que falta.
    3. Devolva slug, artefatoPath, prancheta e as rotas, cada campo com o valor do artefato: n, nome, arquetipo, segmento,
       composicao, textoEsperado, promptIa, semGeracao, acoes, referencia e porque. A chave local do cardápio, que diz o
       formato do anúncio, vai em formatoAnuncio. Campo que a rota não traz fica de fora.
    4. Devolva em manifesto o conteúdo de ${DIR.manifesto}, sem interpretar.
    5. roughsNoDisco: das saídas das ações gerar, as que já existem no disco (confira com ls), cada path escrito como na ação. Nenhuma = lista vazia,
       inclusive na recusa.`
  const pedidoVariacao = () => `Você é o diretor de arte do run. VARIAÇÃO CONTROLADA do vencedor ${pai.slug}: muda só ${variacao.variavel} (${VARIAVEIS[variacao.variavel].muda}),
    para o teste dizer o que fez diferença. Brief: ${ARGS.briefPath} (leia-o primeiro). Render do pai, que é a baseline: ${pai.baseline} (leia a imagem).
    1. ${BRIEFING}
       O brief diz também a hipótese e, em baseado_em e variavel, o mesmo pai e a mesma variável deste run; se não diz, ok=false.
       ${testaTexto(variacao.variavel) ? 'A frase nova passa nos 4 testes de copy, como em qualquer peça.' : 'A headline do pai entra idêntica: não é ela que está em teste. Se ela reprova em algum dos 4 testes, o brief precisa dizer que o humano a manteve; sem isso, ok=false. Promessa falsa é sempre ok=false.'}
    2. ROTA: devolva UMA rota, com n: 1, partindo da rota do pai:
       ${JSON.stringify(pai.modelo)}
       Mude somente ${VARIAVEIS[variacao.variavel].campos.join(' e ')}. O resto fica igual, valor por valor: o harness compara com o pai e recusa a
       rota que muda outra coisa ou que não muda nada. Se o manifesto não declara campo para essa mudança, ok=false com motivo.
       ${pai.reusaImagem ? `A imagem-base é a que o pai usou. Confira que ${variacao.imagemBase} existe no disco; se não existe, ok=false.` : 'Se a rota gera imagem, promptIa e gerar.prompt trazem o mesmo texto, e gerar.saida é um PNG novo, fora da pasta de renders.'}
       compor.saida: ${DIR.marketing}/criativos/renders/<segmento>/<slug>.png, com o slug novo. Preencha nome, formatoAnuncio (o do pai),
       composicao, referencia (o pai) e porque (a hipótese).
    3. Devolva em manifesto o conteúdo de ${DIR.manifesto} e em prancheta.baselinePath o render do pai.
    4. Slug novo na convenção do registry (${DIR.marketing}/registry/README.md), nunca o do pai. ESCREVA o artefato
       ${DIR.marketing}/registry/criativos/<slug>__rotas.md com frontmatter YAML: slug, brief_path, criado_em: ${ARGS.hoje},
       baseado_em: ${pai.slug}, variavel: ${variacao.variavel}, rota_aprovada: null, prancheta e a rota completa nas chaves locais, mais
       uma seção legível '## Rota' com o que mudou e a hipótese. Não toque no artefato do pai. A aprovação é humana, fora deste run.`

  log(rotasProntas ? `Rotas prontas em ${ARGS.rotasPath}` : `Diretor de arte sobre ${ARGS.briefPath} — ${pai ? '1 rota' : `até ${perfil.rotas} rotas`}`)
  const resposta = await chamarDiretor('rotas', rotasProntas ? pedidoProntas() : pai ? pedidoVariacao() : pedidoNormal(),
    { label: rotasProntas ? 'rotas:ler' : 'rotas:dirigir', phase: 'Rotas', schema: rotasProntas ? LEITURA_SCHEMA : ROTAS_SCHEMA }
  )
  // A aprovação é gravada no arquivo que veio nos args, e só quem leu rotas prontas pode dizer que o rough já existe.
  const dir = rotasProntas && resposta ? { ...resposta, artefatoPath: ARGS.rotasPath } : resposta

  if (!dir) return { status: 'erro', fase: 'Rotas', detalhe: 'o diretor de arte não retornou', fallbacks: fallbacksModelo, modelos: relatorioModelos(), acao: 'reinvocar com resumeFromRunId' }
  if (!dir.ok) return { status: 'bloqueado', fase: 'Rotas', detalhe: dir.motivo || 'brief não passou no briefing interrogado', acao: rotasProntas ? 'corrigir o brief ou o artefato com hermes:direcao-de-arte e reinvocar; nenhuma imagem foi gerada' : 'completar o brief com o humano (produto, público, objetivo, mensagem única + a ideia do Portão 1: observação humana, headline aprovada nos 4 testes de copy, hierarquia de leitura) e reinvocar — o diretor não completa brief com suposição; nenhuma API de imagem foi gasta', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
  if (!dir.rotas || dir.rotas.length === 0) return { status: 'bloqueado', fase: 'Rotas', detalhe: 'diretor não propôs nenhuma rota', acao: 'revisar o brief com o humano e reinvocar', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
  // ok=true incompleto (sem slug/artefato) é não-conformidade do agente, não problema de brief.
  if (!dir.slug || !dir.artefatoPath) return { status: 'erro', fase: 'Rotas', detalhe: 'diretor aprovou o brief mas não devolveu slug/artefatoPath — resposta não-conforme', fallbacks: fallbacksModelo, modelos: relatorioModelos(), acao: 'conferir o documento de rotas gravado e identificar o slug e o caminho antes de gerar os roughs' }
  if (!SLUG_RE.test(dir.slug)) return { status: 'erro', fase: 'Rotas', detalhe: `slug inválido: ${JSON.stringify(dir.slug)} — só ^[a-z0-9][a-z0-9_-]{0,80}$`, fallbacks: fallbacksModelo, modelos: relatorioModelos(), acao: 'reinvocar; o slug entra em paths e comandos e não aceita espaço, maiúscula nem metacaractere' }
  if (!pathCru(dir.artefatoPath)) return { status: 'erro', fase: 'Rotas', detalhe: `artefatoPath inválido: ${JSON.stringify(dir.artefatoPath)} — deve ser relativo ao cwd, sem .. nem caminho absoluto`, fallbacks: fallbacksModelo, modelos: relatorioModelos(), acao: 'reinvocar; o artefato de rotas fica dentro do workspace' }

  if (rotasProntas && !Array.isArray(dir.roughsNoDisco)) return pararRotas('erro', 'o leitor das rotas prontas não disse quais roughs já estão no disco', 'reinvocar: sem essa lista o run poderia pagar de novo e gravar por cima. Nenhuma imagem foi gerada')
  const roughsNoDisco = (rotasProntas ? dir.roughsNoDisco : []).map(p => chaveDestino(String(p)))
  if (pai) {
    // Gravar no lugar do vencedor apagaria a régua do teste e a peça que está no ar.
    if (dir.slug === pai.slug || chaveDestino(dir.artefatoPath) === chaveDestino(variacao.rotasPathPai)) return pararRotas('bloqueado', `a variação usa o slug do pai (${pai.slug}) ou o artefato dele`, 'dar um slug novo à variação (a próxima versão) e conferir se o artefato do pai continua como estava; nenhuma imagem foi gerada')
    if (dir.rotas.length !== 1) return pararRotas('bloqueado', `a variação controlada é uma rota só, e vieram ${dir.rotas.length}`, 'reinvocar; outra variável é outro run')
    if (semPonto(dir.prancheta?.baselinePath || '') !== pai.baseline) return pararRotas('bloqueado', `a baseline da variação precisa ser o render do pai (${pai.baseline})`, 'gravar o render do pai em prancheta.baselinePath do artefato e reinvocar; nenhuma imagem foi gerada')
  }
  let mudancas = null
  if (dir.rotas.length > perfil.rotas || new Set(dir.rotas.map(r => r.n)).size !== dir.rotas.length) {
    return { status: 'bloqueado', fase: 'Rotas', detalhe: `rotas excedem o teto ${perfil.rotas} do perfil ou repetem identificador`, acao: 'corrigir o plano antes de qualquer rough pago', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
  }
  // Comando do rough por rota, ANTES de qualquer gasto: montado em código a partir da ação gerar.
  // Rota sem acoes encerra em erro: o agente nunca entrega comando em texto livre.
  const comandosRough = []
  const destinosRough = new Set()
  const formatosAnuncio = new Set()
  for (const r of dir.rotas) {
    const bloqueio = (detalhe, acao, tipo = 'bloqueado') => ({ status: tipo, fase: 'Rotas', detalhe: `rota ${r.n}: ${detalhe}`, acao, fallbacks: fallbacksModelo, modelos: relatorioModelos() })
    if (!numeroDeRota(r.n)) return bloqueio('número da rota inválido', 'numerar as rotas com inteiros a partir de 1: o número entra no nome dos candidatos e dos relatórios; nenhum rough foi gerado', 'erro')
    if (!Array.isArray(r.acoes) || r.acoes.length === 0) return bloqueio('a rota não traz acoes (contrato estruturado obrigatório)', 'o diretor devolve acoes (gerar/compor/validar) em toda rota; nenhum rough foi gerado e nenhuma API de imagem foi gasta', 'erro')
    // Confira o protocolo mesmo quando o runtime entrega o objeto sem validar o schema.
    const extra = Object.keys(r).find(k => !Object.hasOwn(ROTAS_SCHEMA.properties.rotas.items.properties, k))
    if (extra !== undefined) return bloqueio(`campo extra na resposta do diretor: ${JSON.stringify(extra)}`, 'conferir a versão do diretor e o schema da rota antes de gerar', 'erro')
    if (Object.hasOwn(r, 'formatoAnuncio')) {
      const formato = typeof r.formatoAnuncio === 'string' && r.formatoAnuncio.trim().toLowerCase()
      if (!formato || formatosAnuncio.has(formato)) return bloqueio('formatoAnuncio inválido ou repetido', 'distinguir as linguagens das rotas antes de gerar', 'erro')
      formatosAnuncio.add(formato)
    }
    if (ARGS.segmentos && !ARGS.segmentos.includes(r.segmento)) return bloqueio(`segmento ${JSON.stringify(r.segmento)} fora dos segmentos do perfil ${JSON.stringify(ARGS.segmentos)}`, 'o diretor usa, em cada rota, um dos segmentos do perfil; nenhum rough foi gerado', 'erro')
    if (typeof r.segmento !== 'string' || !SLUG_RE.test(r.segmento)) return bloqueio('segmento inválido', 'corrigir o segmento e reinvocar', 'erro')
    const v = validarAcoes(r.acoes, dir.manifesto)
    if (v.falha) return bloqueio(v.falha.detalhe, v.falha.acao || 'corrigir as ações da rota e reinvocar; nenhum rough foi gerado', v.falha.tipo)
    const { gerar, compor, validar } = v.plano
    if (!compor) return bloqueio('sem ação compor', 'declarar como a rota será composta antes de gerar')
    const saida = renderDaRota(r.segmento, dir.slug)
    if (semPonto(compor.saida) !== saida) return bloqueio('saída de compor fora do render da rota', `corrigir compor.saida para ${saida}`)
    if (r.textoEsperado && validar?.textoEsperado && r.textoEsperado !== validar.textoEsperado) return bloqueio('textoEsperado divergente', 'confirmar o texto aprovado')
    if (promptDivergente(v.plano, r)) return bloqueio('promptIa e gerar.prompt trazem textos diferentes', 'deixar o mesmo prompt nos dois campos: o rough sai de um e as imagens finais do outro; nenhum rough foi gerado')
    if (semTextoEsperado(v.plano, r)) return bloqueio('a arte leva texto e a rota não traz textoEsperado', `declarar em textoEsperado o texto aprovado da arte, para o pré-voo conferir. ${TESTAR_VALIDADOR}; nenhum rough foi gerado`)
    if (semLogRender(v.plano, r)) return bloqueio('texto esperado sem logRender', `declarar o logRender no compositor ou na ação validar. ${TESTAR_VALIDADOR}; nenhum rough foi gerado`)
    if (pai) {
      mudancas = mudancasEntre(pai.retrato, retrato(v.plano, r))
      const fora = foraDaVariavel(mudancas, variacao.variavel)
      if (fora.length) return bloqueio(`muda ${descreverMudancas(fora)}, fora da variável ${variacao.variavel}`, 'deixar esses campos iguais aos do pai e reinvocar; com duas mudanças o teste não diz qual funcionou. Nenhuma imagem foi gerada')
      if (!mudancas.length) return bloqueio(`igual à do pai: ${variacao.variavel} não mudou`, 'mudar a variável declarada e reinvocar; nenhuma imagem foi gerada')
      if (validar?.baseline && semPonto(validar.baseline) !== pai.baseline) return bloqueio(`a ação validar aponta outra baseline, não o render do pai (${pai.baseline})`, 'retirar validar.baseline da rota e reinvocar; nenhuma imagem foi gerada')
      if (pai.log && validar?.logRender && semPonto(validar.logRender) === pai.log) return bloqueio('a ação validar confere o texto no log do pai', 'apontar validar.logRender para o log da variação (o marcador {slug} serve) e reinvocar; nenhuma imagem foi gerada')
      if ([pai.rough, variacao.imagemBase].some(p => gerar && p && chaveDestino(p) === chaveDestino(gerar.saida))) return bloqueio('gravaria por cima do rough do pai ou da imagem-base dele', 'dar à saída da ação gerar um nome novo; nenhuma imagem foi gerada')
    }
    if (semImagemGerada(r)) {
      if (gerar || compor.base === '{{BASE}}') return bloqueio('rota sem geração pede imagem IA', 'retirar a ação gerar e a base de imagem IA')
      comandosRough.push(null)
      continue
    }
    if (!gerar) return bloqueio('acoes sem ação gerar em rota com imagem IA', 'incluir uma ação gerar na rota ou marcar semGeracao: true')
    if (compor.base !== '{{BASE}}') return bloqueio('compor.base precisa de {{BASE}}', 'declarar o placeholder para receber o candidato selecionado')
    if (naoRegrava(v.plano)) return bloqueio(`a rota paga imagem, uma correção regravaria o render e ${naoRegrava(v.plano)}`, `${DECLARAR_SOBRESCREVER} e reinvocar; nenhum rough foi gerado`)
    const destino = chaveDestino(gerar.saida)
    if (!/\.png$/i.test(gerar.saida) || destino.startsWith(chaveDestino(pastaRenders) + '/')) {
      return bloqueio('saída de rough inválida ou reservada a render final', 'escolher um arquivo PNG de rascunho fora da pasta de renders')
    }
    if (destinosRough.has(destino)) return bloqueio('saída de rough repetida', 'escolher um arquivo de rough distinto para cada rota')
    destinosRough.add(destino)
    if (roughsNoDisco.includes(destino)) { comandosRough.push({ saida: gerar.saida, noDisco: true }); continue }
    // O rascunho sai barato sem baratear a versão final: só o que está em gerar.rough muda.
    const ajustes = { tamanho: gerar.rough?.tamanho || gerar.tamanho, provedor: gerar.rough?.provedor || gerar.provedor }
    comandosRough.push({ comando: comandoGerar({ ...gerar, ...ajustes }, gerar.saida), saida: gerar.saida })
  }
  // Só o nome ou o caminho absoluto não casam com a rota, e o rough que a pessoa já tem seria pago de novo por cima.
  const semRota = roughsNoDisco.filter(p => !destinosRough.has(p))
  if (semRota.length) return pararRotas('erro', `o leitor listou rough que não é a saída de nenhuma rota: ${semRota.join(', ')}`, 'reinvocar: sem casar a lista com as rotas, o run pagaria de novo um rough que já existe. Nenhuma imagem foi gerada')
  phase('Roughs')
  log(`Gerando ${comandosRough.filter(c => c?.comando).length} rough(s) em paralelo — no máximo 1 por rota`)
  const respostas = []
  const parcialDosRoughs = () => ({ rotasPath: dir.artefatoPath, geracoes: dir.rotas
    .map((r, i) => ({ chamada: `rough:rota${r.n}`, ...comandosRough[i], resultado: respostas[i] || null })).filter(g => g.comando) })
  // No Codex a queda de um subagente encerra o run na ponte, antes da conferência abaixo: o registro leva o que já saiu.
  if (typeof registrarContinuacao === 'function') registrarTrabalho = () => registrarContinuacao({ requerReconciliacao: true, parcial: parcialDosRoughs() })
  const roughs = await parallel(dir.rotas.map((r, i) => () => !comandosRough[i]?.comando ? { ok: true, artefatos: comandosRough[i] ? [comandosRough[i].saida] : [], falhas: [], semRough: !comandosRough[i] } :
    chamarMecanico('roughs',
      `Execute EXATAMENTE este comando no diretório de trabalho ATUAL da sessão (venv: ${ARGS.python})
      e confirme que o arquivo de saída existe no disco depois:
${blocoSh(comandosRough[i].comando)}
      REGRA DE CWD: rode a partir do cwd atual da sessão, SEM cd para nenhum outro diretório —
      os paths relativos do comando resolvem a partir dele; se não resolverem, reporte falha em
      vez de procurar o workspace em outro lugar.
      ok=true SOMENTE se o arquivo de saída existe. Nesse caso, artefatos = ${JSON.stringify([comandosRough[i].saida])}.
      ${POLITICA_GERACAO}
      Não ajuste flag nenhuma.`,
      { label: `rough:rota${r.n}`, phase: 'Roughs', schema: EXEC_SCHEMA }
    ).then(resposta => { respostas[i] = resposta; registrarTrabalho(); return resposta })
  ))
  // O lote já iniciado pode terminar; nenhuma rota segue enquanto existir efeito incerto.
  if (parcialDosRoughs().geracoes.some(({ resultado: r, saida }) => !r?.ok || !confirmaSaida(r.artefatos, saida) || r.falhas?.length)) {
    return falhaGeracao('Roughs', 'rough sem confirmação da saída comandada ou com falha declarada', parcialDosRoughs())
  }
  const rotasComRough = dir.rotas.map((r, i) => {
    const res = roughs[i]
    const okRough = !!(res && res.ok && res.artefatos && res.artefatos.length > 0)
    const semRough = !!(res && res.semRough)
    return { n: r.n, nome: r.nome, arquetipo: r.arquetipo, ...(r.formatoAnuncio ? { formatoAnuncio: r.formatoAnuncio } : {}), referencia: r.referencia, porque: r.porque, rough: okRough ? res.artefatos[0] : null, ...(semRough ? { semRough: true } : {}), ...(comandosRough[i]?.noDisco ? { roughAnterior: true } : {}), falha: okRough || semRough ? null : (res && res.falhas && res.falhas.length ? res.falhas[0].resumo : 'o mecânico do rough não retornou') }
  })

  return {
    status: 'aguardando-rota',
    slug: dir.slug,
    rotasPath: dir.artefatoPath,
    conflitoTrilho: dir.conflitoTrilho || null,
    prancheta: dir.prancheta || null,
    rotas: rotasComRough,
    ...(pai ? { variacao: { pai: pai.slug, variavel: variacao.variavel, baseline: pai.baseline, mudancas } } : {}),
    fallbacks: fallbacksModelo, modelos: relatorioModelos(),
    proximo: `a skill mostra os roughs ao humano (Read nos PNGs), ele escolhe VENDO; a skill grava rota_aprovada: <n> (e aprovada_em: data) no frontmatter de ${dir.artefatoPath} e reinvoca o harness com {estagio: 'produzir', rotasPath}. Falhas de geração exigem reconciliação antes de prosseguir.`,
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// ESTÁGIO B — PRODUZIR: portão de rota → candidatos → seleção → composição →
// pre-flight → crit adversarial → correção → pacote (reports SEMPRE)
// ═════════════════════════════════════════════════════════════════════════════
phase('Portão')
log(`Validando portão de rota em ${ARGS.rotasPath}`)

const portao = await lerRotaAprovada(ARGS.rotasPath, 'Valide o portão de rota do fluxo criativo.', { label: 'portao:validar', phase: 'Portão' })

if (!portao) return { status: 'erro', fase: 'Portão', detalhe: 'o validador do portão não retornou', fallbacks: fallbacksModelo, modelos: relatorioModelos(), acao: 'reinvocar com resumeFromRunId' }
if (!portao.ok) return { status: 'bloqueado', fase: 'Portão', detalhe: portao.motivo || 'artefato de rotas ausente ou incompleto', acao: 'rodar o estágio rotas primeiro (ou corrigir o artefato) e reinvocar', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
if (!portao.aprovada) return { status: 'bloqueado', fase: 'Portão', detalhe: 'rota_aprovada ausente no artefato — o humano ainda não escolheu a rota', acao: 'apresentar os roughs ao humano, gravar rota_aprovada: <n> no frontmatter e reinvocar — o harness não produz com o portão aberto (nenhuma API de imagem foi gasta)', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
// Imagens finais que outra chamada desta rota já pagou. Rota sem imagem gerada não paga nada de novo.
const pagas = portao.rota && !semImagemGerada(portao.rota) && Array.isArray(portao.candidatosNoDisco) ? portao.candidatosNoDisco : []
// Até a 3.x o nome não trazia a rota: a imagem foi paga, mas pode não ser desta, e a rodada nova grava com outro nome.
const antigas = pagas.filter(p => String(p).split('/').pop().startsWith(`${portao.rota.slug}__cand`))
const daRota = pagas.filter(p => !antigas.includes(p))
const SEM_ROTA = antigas.length ? `. De versão anterior do plugin, sem a rota no nome: ${antigas.join(', ')}. Pode ser de outra rota` : ''
const APROVEITAR = 'Para aproveitar uma delas sem pagar de novo: no artefato de rotas, pôr o caminho dela em compor.base, com semGeracao: true, promptIa null e sem a ação gerar'
const reproduz = portao.reproduzir || ARGS.reproduzir === true
if (portao.renderJaExiste && !reproduz) {
  return { status: 'bloqueado', fase: 'Portão', detalhe: `o render final do slug já existe e nem o artefato nem args.reproduzir liberam reproduzir${pagas.length ? `. Reproduzir também paga de novo${daRota.length ? ` e grava por cima das imagens que esta rota já tem: ${daRota.join(', ')}` : ', com imagem já paga no disco'}${SEM_ROTA}` : ''}`, acao: `confirmar com o humano: marcar reproduzir: true no artefato de rotas ou reinvocar com args.reproduzir: true (sobrescreve) ou versionar o slug (v<N+1>) — o harness não sobrescreve render publicado em silêncio${pagas.length ? `. ${APROVEITAR}` : ''}`, fallbacks: fallbacksModelo, modelos: relatorioModelos() }
}
// Aprovado sem rota extraível é resposta não-conforme — desreferenciar sem guarda mataria o
// run com TypeError SEM relatório, o invariante que este arquivo declara (finding #2, 1.0.1).
const rotaTemAcoes = !!portao.rota && Array.isArray(portao.rota.acoes) && portao.rota.acoes.length > 0
if (!portao.rota || !portao.rota.arquetipo || !portao.rota.slug || !portao.rota.segmento || !rotaTemAcoes) {
  return { status: 'erro', fase: 'Portão', detalhe: 'portão aprovou mas não devolveu a rota completa (arquetipo, slug, segmento e acoes são obrigatórios)', fallbacks: fallbacksModelo, modelos: relatorioModelos(), acao: 'conferir a rota aprovada no artefato de rotas e validar os campos obrigatórios antes de produzir' }
}
// Enforcement da aprovação VISUAL (a headline da fase, antes só em prosa — finding #6, 1.0.1):
// rota aprovada cujo rough não existe no disco = escolha às cegas; o harness recusa.
if (portao.roughExiste === false) {
  return { status: 'bloqueado', fase: 'Portão', detalhe: 'a rota aprovada não tem rough no disco — a escolha de rota é VISUAL, não textual', acao: 'conferir arquivos, logs e recibos; se já houve tentativa, reconciliar seu efeito antes de autorizar outra geração com o humano. Só aprovar VENDO o rough; sem ele, trocar de rota ou corrigir o setup. Arquivo ausente não prova ausência de efeito na API', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
}

const rota = portao.rota
const falhaPortao = (tipo, detalhe, acao) => ({ status: tipo, fase: 'Portão', detalhe, acao, fallbacks: fallbacksModelo, modelos: relatorioModelos() })
// O segmento da rota nomeia uma pasta: sempre slug, com ou sem args.segmentos (sem o arg, "../../fora" ou
// "Com Espaço" fechava verde porque só se comparava com o arg).
if (typeof rota.segmento !== 'string' || !SLUG_RE.test(rota.segmento)) return falhaPortao('erro', `segmento da rota inválido: ${JSON.stringify(rota.segmento)} — só ^[a-z0-9][a-z0-9_-]{0,80}$`, 'corrigir o segmento no artefato de rotas (ele nomeia a pasta de renders) e reinvocar; nenhuma geração foi feita')
if (ARGS.segmentos && !ARGS.segmentos.includes(rota.segmento)) return falhaPortao('erro', `segmento da rota ${JSON.stringify(rota.segmento)} fora dos segmentos do perfil ${JSON.stringify(ARGS.segmentos)}`, 'corrigir o segmento no artefato de rotas para um dos segmentos do perfil e reinvocar; nenhuma geração foi feita')
// Entrada da rota validada antes de qualquer geração paga ou composição.
if (typeof rota.slug !== 'string' || !SLUG_RE.test(rota.slug)) return falhaPortao('erro', `slug da rota inválido: ${JSON.stringify(rota.slug)} — só ^[a-z0-9][a-z0-9_-]{0,80}$`, 'corrigir o slug no artefato de rotas (minúsculas, dígitos, _ e -) e reinvocar; nenhuma geração foi feita')
if (!numeroDeRota(rota.n)) return falhaPortao('erro', `número da rota inválido: ${JSON.stringify(rota.n)} — inteiro a partir de 1`, 'corrigir n no artefato de rotas (ele nomeia os candidatos e os relatórios) e reinvocar; nenhuma geração foi feita')
if (Array.isArray(portao.symlinksForaDoCwd) && portao.symlinksForaDoCwd.length > 0) return falhaPortao('erro', `symlink que resolve fora do cwd: ${portao.symlinksForaDoCwd.join(', ')}`, 'remover ou refazer o symlink dentro do workspace e reinvocar; o harness não escreve nem lê fora do cwd')
// Variação controlada: a régua é o pai, e só a variável declarada pode mudar até o fim do run.
const { variavel } = rota
if (variavel && !Object.hasOwn(VARIAVEIS, variavel)) return falhaPortao('erro', `variavel desconhecida no artefato: ${JSON.stringify(variavel)}`, `usar uma entre ${Object.keys(VARIAVEIS).join(', ')} e reinvocar; nenhuma geração foi feita`)
if (variavel && !rota.baselinePath) return falhaPortao('bloqueado', 'variação controlada sem baseline: a crítica não teria com o que comparar', 'gravar o render do pai em prancheta.baselinePath do artefato de rotas e reinvocar; nenhuma geração foi feita')
const v = validarAcoes(rota.acoes, portao.manifesto)
if (v.falha) return falhaPortao(v.falha.tipo, `acoes da rota: ${v.falha.detalhe}`, v.falha.acao || 'corrigir as acoes da rota (ou o manifesto) e reinvocar; nenhuma geração foi feita')
if (!v.plano.compor) return falhaPortao('bloqueado', 'acoes da rota sem ação compor: não há composição a executar', 'incluir a ação compor na rota e reinvocar')
if (rota.baselinePath && !pathCru(rota.baselinePath)) return falhaPortao('erro', `baselinePath inválido: ${JSON.stringify(rota.baselinePath)} — deve ser relativo ao cwd, sem .. nem caminho absoluto`, 'corrigir a baseline da prancheta no artefato de rotas e reinvocar')
// A saída da ação compor é o arquivo que será sobrescrito e validado: precisa ficar sob
// <marketing>/criativos/renders/<segmento>/<slug>.png (a convenção do registry), nunca em branding/ ou em outro diretório.
const destinoRender = renderDaRota(rota.segmento, rota.slug)
// Forma exata: <pasta do segmento>/<slug da rota>.png, sem subpasta, sem outro slug e só com a extensão documentada.
if (semPonto(v.plano.compor.saida) !== destinoRender) return falhaPortao('bloqueado', `a saída da ação compor (${JSON.stringify(v.plano.compor.saida)}) não é ${destinoRender}: o render é gravado só na pasta do segmento, com o slug da rota e extensão png, sem subpasta`, `corrigir compor.saida no artefato de rotas para ${destinoRender} e reinvocar; nenhuma geração foi feita`)
const planoAcoes = v.plano
if ((portao.renderJaExiste || !semImagemGerada(rota)) && naoRegrava(planoAcoes)) return falhaPortao('bloqueado', `${portao.renderJaExiste ? `o render ${destinoRender} já existe` : 'a rota paga imagem, uma correção regravaria o render'} e ${naoRegrava(planoAcoes)}`, `${DECLARAR_SOBRESCREVER}${semImagemGerada(rota) ? ' ou versionar o slug,' : ''} e reinvocar; nenhuma geração foi feita`)
if (rota.textoEsperado && planoAcoes.validar?.textoEsperado && rota.textoEsperado !== planoAcoes.validar.textoEsperado) {
  return falhaPortao('bloqueado', 'textoEsperado difere entre rota e ação validar', 'confirmar um único texto aprovado antes de produzir')
}
// A ordem das chaves no JSON do produtor não muda o contrato.
const assinaturaValidacao = plano => {
  const val = plano.validar || {}
  return JSON.stringify([plano.validar != null, ...Object.keys(val).sort().map(k => [k, val[k]]),
    formatoValidado(plano, rota), val.logRender || plano.spec.logRender])
}
const validacaoAprovada = assinaturaValidacao(planoAcoes)
// O que a correção usaria de fato: gerar e validar são sempre os da rota aprovada.
const mudancasCorrigidas = plano => mudancasEntre(retrato(planoAcoes, rota), retrato({ ...planoAcoes, compor: plano.compor }, rota))
if (promptDivergente(planoAcoes, rota)) return falhaPortao('bloqueado', 'promptIa e gerar.prompt da rota trazem textos diferentes: o rough aprovado saiu de um e as imagens finais sairiam do outro', 'deixar nos dois campos do artefato de rotas o prompt do rough que a pessoa aprovou e reinvocar; nenhuma geração foi feita')
if (semTextoEsperado(planoAcoes, rota)) return falhaPortao('bloqueado', 'a arte leva texto (compor.textos) e a rota não traz textoEsperado: ninguém conferiria o que saiu escrito', `declarar textoEsperado no artefato de rotas com o texto aprovado e reinvocar. ${TESTAR_VALIDADOR}; nenhuma geração foi feita`)
if (semLogRender(planoAcoes, rota)) return falhaPortao('bloqueado', 'a rota tem texto esperado mas nenhum logRender (na ação validar nem no compositor do manifesto): o validador deixaria o check texto_fiel em skip', `declarar logRender no compositor do manifesto ou na ação validar e reinvocar. ${TESTAR_VALIDADOR}; nenhuma geração foi feita`)
// Rota com semGeracao se comporta como arquétipo texto no que toca custo: zero API de imagem.
const ehTexto = semImagemGerada(rota)
if (variavel && variavel !== 'imagem' && !ehTexto) return falhaPortao('bloqueado', `variação de ${variavel} pagaria uma imagem nova, e a foto também mudaria`, 'usar em compor.base a imagem que o pai usou, com semGeracao: true, ou declarar imagem como variável; nenhuma geração foi feita')
const travaPedida = rota.headlineTravada === true || ARGS.headlineTravada === true
const headlineTravada = travaPedida || !!variavel && !testaTexto(variavel)
// Outra chamada da mesma rota grava com os mesmos nomes: sem esta parada, pagaria de novo por cima do que já foi pago.
if (!ehTexto && !reproduz) {
  if (!Array.isArray(portao.candidatosNoDisco)) return falhaPortao('erro', 'o leitor do portão não disse quais imagens desta rota já estão no disco', 'reinvocar: sem essa lista o run poderia pagar de novo e gravar por cima; nenhuma geração foi feita')
  if (pagas.length) return falhaPortao('bloqueado', `${daRota.length ? `a rota ${rota.n} já tem imagem paga no disco: ${daRota.join(', ')}` : 'já há imagem paga no disco'}${SEM_ROTA}`, `mostrar as imagens ao humano. ${APROVEITAR}. Se o run que as gerou parou no meio, resumeFromRunId retoma de onde ele estava. Com o ok do humano, args.reproduzir: true paga outra rodada${daRota.length ? ' e grava por cima' : ''}. Nenhuma geração foi feita`)
}
// Placeholder {{BASE}} é contrato do comando de overlay em arquétipo com imagem IA: a troca
// da imagem-base pelo candidato selecionado é feita em CÓDIGO (o mecânico é proibido de
// editar comando — finding #5, 1.0.1). Artefato antigo sem placeholder = corrigir o artefato.
if (!ehTexto && planoAcoes.compor.base !== '{{BASE}}') {
  return { status: 'bloqueado', fase: 'Portão', detalhe: 'a ação compor da rota aprovada não tem o placeholder {{BASE}} para a imagem-base', acao: 'editar o artefato de rotas trocando o path de base da ação compor pelo literal {{BASE}} e reinvocar — sem isso a composição ignoraria o candidato selecionado', fallbacks: fallbacksModelo, modelos: relatorioModelos() }
}
log(`Portão fechado: rota ${rota.n} (${rota.nome || rota.arquetipo}) aprovada — slug ${rota.slug}${ehTexto ? ' · arquétipo texto (zero API de imagem)' : ''}`)

// ── loop produzir → validar (teto e política de custo em CÓDIGO) ─────────────
const historico = []            // por iteração: falhas de preflight + findings julgados
const findingsJulgados = []
let iteracao = 0
let verde = false
let rodadasIa = 0               // rodadas de GERAÇÃO de imagem (1 inicial + re-gerações)
let baseEscolhida = null        // imagem-base vigente (candidato selecionado)
let selecaoInfo = null
let candidatosTodos = []
let emCurso = {}                // pré-voo e crítica da iteração que ainda não entrou no histórico
// Rota no nome: produzir outra rota do mesmo slug não grava por cima do que a anterior pagou e julgou.
const arquivosDaRota = `${rota.slug}__rota${rota.n}`
let acoesAtuais = planoAcoes
let promptIaAtual = rota.promptIa || (planoAcoes.gerar ? planoAcoes.gerar.prompt : rota.promptIa)
// args.headline troca SÓ o valor do rótulo Headline: copy estruturada mantém Subheadline, body,
// descrição e CTA; copy sem nenhum rótulo reconhecido é só a headline e é substituída inteira.
// Rótulo ancorado (início, após | / quebra de linha ou ". ") — nunca dentro de "Subheadline".
const headlineNova = typeof ARGS.headline === 'string' ? ARGS.headline.trim() : ''
if (headlineNova && variavel && !testaTexto(variavel)) return falhaPortao('bloqueado', `variação de ${variavel} não troca a headline: com duas mudanças o teste não diz qual funcionou`, 'reinvocar sem args.headline; para testar outra frase, abrir uma variação de copy. Nenhuma geração foi feita')
// A headline solicitada precisa constar na arte aprovada e no contrato do pré-voo.
// Nunca adivinhe qual texto de um compositor personalizado deve ser sobrescrito.
const headlineCoerente = plano => {
  const textos = plano.compor.textos || {}
  const campos = ['titulo', 'headline'].filter(k => Object.hasOwn(textos, k))
  return campos.length === 1 && textos[campos[0]] === headlineNova &&
    (plano.validar?.textoEsperado || rota.textoEsperado) === headlineNova
}
if (headlineNova && !headlineCoerente(planoAcoes)) {
  return falhaPortao('bloqueado', 'args.headline diverge da composição ou do pré-voo',
    'editar e aprovar o artefato de rotas antes de produzir: usar a nova headline em compor.textos.titulo ou compor.textos.headline (um só) e em textoEsperado')
}
const ROTULO_COPY = /(^[ \t]*|[ \t]*[|/][ \t]*|\.[ \t]+|\n[ \t]*)(Subheadline|Headline|Body|Corpo|Descri[cç][aã]o|CTA)[ \t]*:[ \t]*/gi
function trocarHeadline(copy, nova) {
  const rotulos = [...copy.matchAll(ROTULO_COPY)]
  if (!rotulos.length) return nova
  if (rotulos.filter(m => m[2].toLowerCase() === 'headline').length > 1) return null
  const i = rotulos.findIndex(m => m[2].toLowerCase() === 'headline')
  if (i < 0) return `Headline: ${nova} | ${copy}`
  const ini = rotulos[i].index + rotulos[i][0].length
  let fim = rotulos[i + 1] ? rotulos[i + 1].index : copy.length
  const corte = copy.slice(ini, fim).search(/[|\n]/)
  if (corte >= 0) fim = ini + corte
  const resto = copy[fim] === '|' ? copy.slice(ini, fim).match(/\s*$/)[0] : ''
  return copy.slice(0, ini) + nova + resto + copy.slice(fim)
}
// A frase do rótulo Headline; copy sem rótulo nenhum é a própria frase.
function headlineDe(copy) {
  const rotulos = [...copy.matchAll(ROTULO_COPY)]
  const i = rotulos.findIndex(m => m[2].toLowerCase() === 'headline')
  if (i < 0) return rotulos.length ? '' : copy.trim()
  return copy.slice(rotulos[i].index + rotulos[i][0].length, rotulos[i + 1]?.index ?? copy.length).split(/[|\n]/)[0].trim()
}
let copyAtual = (headlineNova ? (rota.copy ? trocarHeadline(rota.copy, headlineNova) : headlineNova) : rota.copy) || null
if (headlineNova && !copyAtual) return falhaPortao('bloqueado', 'a copy contém mais de uma Headline', 'aprovar uma única headline no artefato de rotas antes de produzir')
const sinalizacoes = []         // findings de headline com a trava ligada: sinalizados, nunca bloqueantes
// Texto em compor.opcoes não dá para distinguir de cor ou fonte: sem textoEsperado, quem aprova precisa saber.
const textoConferido = !!(planoAcoes.validar?.textoEsperado || rota.textoEsperado)
if (!textoConferido) sinalizacoes.push({ tipo: 'textoDaArte', motivo: 'texto da arte não conferido: a rota não traz textoEsperado. Se a peça tem texto, ler antes de aprovar' })
// Rebaixados com a trava, qualquer custo. tres_segundos e coerencia_imagem_copy entram porque o
// validador os remapeava para mensagem_completa antes da 1.5.2, e a regra 2 da decisão 14 manda
// o que a trava já rebaixava continuar sinalização. miniatura, desfoque e exclusao iam para
// legibilidade_thumbnail: com a trava, só custo copy os rebaixa; overlay ou ia seguem o fluxo normal.
const REDACAO_HEADLINE = ['voz_da_marca', 'mensagem_completa', 'headline_tem_ideia', 'tres_segundos', 'coerencia_imagem_copy']
// alvo é string livre no schema: 'Headline' ou 'headline ' ainda é a headline, para a trava e
// para o bloqueio da verdade comercial (comparar por igualdade exata deixava a promessa escapar).
const ehAlvoHeadline = f => typeof f.alvo === 'string' && f.alvo.trim().toLowerCase() === 'headline'
// Justificativa de um veredito: texto que sobra depois de tirar espaços e caracteres invisíveis
// (decisão 17A). trim não tira formatação Unicode: U+200B ou U+2060 sozinhos passavam no
// minLength do schema e no trim e descartavam o finding com um porque em branco no report.
const INVISIVEL = /[\p{White_Space}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu
// Decisão do dono, 2026-11-04: conte pontos de código, sem espaços/invisíveis.
const temTexto = (t, minimo) => {
  const texto = typeof t === 'string' ? t.replace(INVISIVEL, '') : ''
  return [...texto].length >= minimo && /[\p{L}\p{N}]/u.test(texto)
}
const justificativa = v => temTexto(v.porque, 20)
// Com a trava, a redação da headline é sinalizada e não bloqueia. Verdade comercial nunca entra aqui, nem o defeito da
// foto quando a foto é o que está em teste e ninguém pediu a trava.
const redacaoTravada = f => headlineTravada && ehAlvoHeadline(f) && f.criterio !== 'verdade_comercial' && (f.custoCorrecao === 'copy' || REDACAO_HEADLINE.includes(f.criterio)) &&
  !(variavel === 'imagem' && !travaPedida && f.custoCorrecao === 'ia')
let copyFoiCorrigida = false
let precisaGerarIa = !ehTexto   // 1ª iteração de arquétipo IA gera; overlay-only NUNCA re-gera
let renderAtual = null
let preflightFinal = null

// Pacote/reports como função: o caminho principal (verde/teto) E os escalados de meio de
// loop que já têm iteração no histórico passam por aqui — "reports SEMPRE" vale pra todo
// desfecho com trabalho julgado (finding #9 da revisão 1.0.1). No caminho principal, pacote
// que falha é erro reinvocável; nos escalados é best-effort com aviso (a falha de gravação
// não pode mascarar o diagnóstico do escalado — os dados seguem em `historico` no relatório).
async function montarPacote(desfecho) {
  phase('Pacote')
  const critica = historico.filter(h => 'comunica3s' in h).at(-1)
  return await chamarMecanico('pacote',
    `Monte o pacote de aprovação e grave os reports do run (regra de ouro: validação sem report
    gravado = validação que não aconteceu). Trabalhe a partir do cwd ATUAL da sessão, sem cd —
    todos os paths abaixo são relativos a ele. Data: ${ARGS.hoje}. Slug: ${rota.slug}.
    1. Para CADA iteração do histórico abaixo, grave
       ${DIR.marketing}/registry/criativos/${arquivosDaRota}__validacao_iter<N>.md com frontmatter
       (slug, rota: ${rota.n}, iteracao, veredito: fail|pass — pass só na iteração final ${desfecho === 'verde' ? iteracao : 'NENHUMA (não fechou verde)'},
       criterios_falhos, criado_em: ${ARGS.hoje}) e corpo com o JSON da iteração, formatado.
    2. Append em ${DIR.marketing}/registry/criativos/_validacoes.csv — uma linha por iteração, com a
       rota ${rota.n} na última coluna. Header: slug,iteracao,veredito,criterios_falhos,criado_em,rota (crie se o arquivo
       não existir; se ele existe com o header antigo, sem rota, acrescente só ,rota ao header e não mexa nas linhas).
    3. Crie ${DIR.marketing}/producao/pacotes-aprovacao/${ARGS.hoje}-${rota.slug}-rota${rota.n}/ com:
       _decisao.md (frontmatter: slug, rota aprovada ${rota.n},${variavel ? ` variavel: ${variavel},` : ''} iteracoes ${iteracao},
       veredito_final ${desfecho === 'verde' ? 'pass' : desfecho}, criado_em ${ARGS.hoje};
       corpo: recomendação ${desfecho === 'verde' ? 'APROVAR' : 'DECISÃO HUMANA — o run não fechou'},
       o que a peça comunica em 3 segundos e os critérios pulados com o motivo (copie os dois de baixo),
       as sinalizações e os achados não bloqueantes da última rodada (copie os dois de baixo, ou escreva que não houve),
       o rationale da seleção, o que mudou entre iterações, a ação compor da peça final e a copy final ${copyFoiCorrigida ? '(CORRIGIDA no run — marque isso)' : ''});
       cópia do render final (se existir); grid.md listando os roughs das rotas e TODOS os
       candidatos gerados com o escolhido marcado (paths abaixo — não copie os PNGs, liste os paths).
    Histórico das iterações (JSON): ${JSON.stringify(historico)}
    Seleção: ${JSON.stringify(selecaoInfo)}
    Candidatos gerados: ${JSON.stringify(candidatosTodos)}
    Comunica em 3 segundos: ${JSON.stringify(critica?.comunica3s ?? '(a crítica não disse)')}
    Critérios pulados: ${JSON.stringify(critica?.criteriosPulados ?? '(a crítica não disse)')}
    Ação compor da peça final (JSON): ${JSON.stringify(acoesAtuais.compor)}
    Copy final: ${copyAtual || '(sem copy no run)'}
    Sinalizações (não bloqueiam: headline travada, copyCorrigida descartada, texto da arte não conferido ou trocado na correção): ${JSON.stringify(sinalizacoes)}
    Não bloqueantes da última rodada: ${JSON.stringify(critica?.naoBloqueantes ?? [])}
    Render final: ${renderAtual || '(nenhum render composto)'}
    Artefato de rotas: ${ARGS.rotasPath}
    ok=true SÓ se tudo gravado; liste em gravados os paths escritos. NÃO altere o registry
    canônico do criativo nem o artefato de rotas.`,
    { label: 'pacote:montar', phase: 'Pacote', schema: PACOTE_SCHEMA }
  )
}
// Todo fim sem verde diz o que já foi pago, composto e julgado. Sem isso, quem recebia o erro procurava os candidatos
// na pasta ou gerava de novo.
const parcialDoRun = () => ({
  iteracao, rodadasIa, rotasPath: ARGS.rotasPath, candidatos: candidatosTodos, selecao: selecaoInfo, render: renderAtual,
  historico, findingsJulgados, sinalizacoes, emCurso,
})
const trabalhoFeito = () => ({ ...(rodadasIa > 0 ? { requerReconciliacao: true } : {}), parcial: parcialDoRun() })
// No Codex a queda de um subagente encerra o run na ponte, sem voltar aqui: ela devolve em `continuacao` o último registro.
if (typeof registrarContinuacao === 'function') registrarTrabalho = () => registrarContinuacao(trabalhoFeito())
const erroNoLoop = (fase, detalhe, acao, extra = {}) => ({
  status: 'erro', fase, iteracao, detalhe, acao, ...extra, ...trabalhoFeito(), fallbacks: fallbacksModelo, modelos: relatorioModelos(),
})
async function encerrarComPacote(status, fase, detalhe, acao, extra = {}) {
  const pac = historico.length > 0 ? await montarPacote(status) : null
  return {
    status, fase, iteracao, detalhe, acao, ...extra, ...trabalhoFeito(),
    historico, findingsJulgados, sinalizacoes,
    pacote: pac && pac.ok ? pac.pacotePath : null,
    ...(historico.length > 0 && !(pac && pac.ok) ? { avisoPacote: 'pacote não gravado — os reports das iterações seguem no campo historico deste relatório' } : {}),
    fallbacks: fallbacksModelo, modelos: relatorioModelos(),
  }
}
const escaladoComPacote = (fase, detalhe, acao) => encerrarComPacote('escalado', fase, detalhe, acao)

while (iteracao < MAX_ITERACOES && !verde) {
  iteracao++
  phase('Produzir')

  // ── produção de candidatos (só arquétipo com imagem IA, só quando a falha pede) ──
  if (precisaGerarIa) {
    // Belt do invariante "zero API em texto" (finding #4 da revisão 1.0.1): a coerção de
    // custo acontece na correção; este guarda pega qualquer estado inválido que escape.
    if (ehTexto || !promptIaAtual) {
      return await escaladoComPacote('Produzir', { motivo: `geração de imagem pedida ${ehTexto ? 'em arquétipo texto (não existe imagem-base gerada)' : 'sem prompt de IA na rota'}` }, 'estado inválido de geração — revisar o artefato de rotas e a decisão de correção com o humano')
    }
    if (rodadasIa >= MAX_RODADAS_IA) {
      historico.push({ iteracao, evento: 'teto de rodadas de geração de imagem atingido' })
      break // vira escalado com pacote — insistir em re-gerar é exatamente o anti-padrão da prosa
    }
    if (rodadasIa > 0 && naoRegrava(acoesAtuais)) {
      return await escaladoComPacote('Produzir', { motivo: `a correção pede imagem nova, mas ${naoRegrava(acoesAtuais)} do render desta peça` }, `${DECLARAR_SOBRESCREVER} e reinvocar; a imagem nova não foi gerada`)
    }
    const n = rodadasIa === 0 ? perfil.candidatos : Math.max(2, perfil.candidatos - 1)
    // Os comandos saem de campos estruturados, montados em código (um por candidato); sem ação gerar,
    // o comando sai do promptIa (nunca texto livre ao produtor).
    const gerarAcao = acoesAtuais.gerar || {}
    const esperados = Array.from({ length: n }, (_, k) => `${DIR.marketing}/criativos/base/${arquivosDaRota}__cand${k + 1}_iter${iteracao}.png`)
    const comandosCand = esperados.map(saida => comandoGerar({ ...gerarAcao, prompt: promptIaAtual }, saida))
    if (comandosCand.some(c => c.includes('```'))) return await escaladoComPacote('Produzir', { motivo: 'prompt de geração contém cerca de código (```)' }, 'tirar a cerca do prompt de IA e reinvocar')
    rodadasIa++   // só depois da última recusa: daqui em diante há imagem paga a reconciliar
    log(`Iteração ${iteracao}/${MAX_ITERACOES} — gerando ${n} candidato(s) de imagem-base (rodada de IA ${rodadasIa}/${MAX_RODADAS_IA})`)
    const prod = await chamarProdutor('producao',
      `Gere ${n} candidatos de imagem-base pra rota aprovada do slug ${rota.slug}.
      Execute EXATAMENTE os ${n} comandos abaixo, um por bloco sh, sem alterar argumento nenhum. Cada
      bloco é UM comando e pode ocupar várias linhas (texto entre aspas com quebra de linha): rode o bloco
      inteiro de uma vez, nunca linha por linha, e nunca trate uma linha de dentro das aspas como comando:
${comandosCand.map(blocoSh).join('\n')}
      Saídas: ${DIR.marketing}/criativos/base/${arquivosDaRota}__cand<k>_iter${iteracao}.png (k = 1..${n}).
      REGRA DE CWD: execute tudo a partir do cwd ATUAL da sessão, sem cd — paths relativos
      resolvem a partir dele; se não resolverem, reporte falha em vez de procurar o workspace.
      Execute as ${n} gerações, confirme que cada arquivo existe, e liste em candidatos SÓ os
      que existem. ${POLITICA_GERACAO}
      Texto NUNCA na imagem gerada.`,
      { label: `producao:i${iteracao}`, phase: 'Produzir', schema: PRODUCAO_SCHEMA }
    )
    if (!prod || !prod.ok || !Array.isArray(prod.candidatos) || !prod.candidatos.length || prod.falhas?.length) {
      historico.push({ iteracao, evento: 'produção incompleta', esperados, candidatos: prod?.candidatos, falhas: prod?.falhas })
      return falhaGeracao('Produzir', 'produção sem confirmação de sucesso ou com falha declarada', {
        ...parcialDoRun(), geracao: { chamada: `producao:i${iteracao}`, esperados, resultado: prod || null },
      })
    }
    candidatosTodos.push(...prod.candidatos.map(c => ({ iteracao, path: c })))
    if (prod.candidatos.length > n) {
      historico.push({ iteracao, evento: 'teto de candidatos excedido', autorizado: n, recebido: prod.candidatos.length, candidatos: prod.candidatos })
      return await encerrarComPacote('escalado', 'Produzir', `produção retornou ${prod.candidatos.length} candidatos para teto ${n}`, 'reconciliar custo e artefatos com o dono antes de continuar; não repetir geração')
    }
    const candidatoInseguro = prod.candidatos.find(c => !pathSeguro(c) || c.includes('```'))
    if (candidatoInseguro !== undefined) {
      historico.push({ iteracao, evento: 'candidato com path inválido', candidatos: prod.candidatos })
      return await encerrarComPacote('escalado', 'Produzir', `candidato com path inválido (sem cerca de código, relativo ao cwd, sem ..): ${JSON.stringify(candidatoInseguro)}`, 'o produtor devolveu path fora do contrato; conferir os arquivos gerados e reinvocar sem repetir geração')
    }
    if (prod.candidatos.length !== n || !esperados.every(path => prod.candidatos.includes(path))) {
      historico.push({ iteracao, evento: 'candidatos divergentes dos comandos', esperados, candidatos: prod.candidatos })
      return falhaGeracao('Produzir', 'candidatos ausentes, repetidos ou fora das saídas comandadas', {
        ...parcialDoRun(), geracao: { chamada: `producao:i${iteracao}`, esperados, resultado: prod },
      })
    }

    // ── seleção: o validador ranqueia contra a baseline — nada segue sem escolha ──
    const sel = await chamarValidador('selecao',
      `Tarefa T1 (seleção). Ranqueie os candidatos de imagem-base contra a baseline e a rota.
      Candidatos (leia TODOS os PNGs): ${prod.candidatos.join(', ')}
      Baseline da vencedora: ${rota.baselinePath || 'não fornecida — julgue pela rota e princípios'}
      Rota aprovada (composição/mood/paleta): ${ARGS.rotasPath} (rota ${rota.n})
      Julgue: aderência à composição da rota, naturalidade da cena (artefatos IA), força em
      thumbnail, proximidade do padrão da vencedora. escolhido = o melhor path.`,
      { label: `selecao:i${iteracao}`, phase: 'Produzir', schema: SELECAO_SCHEMA }
    )
    if (!sel) return erroNoLoop('Produzir', 'o validador da seleção não retornou', 'sem seleção não há como compor sem viés do produtor; reinvocar com resumeFromRunId')
    if (!prod.candidatos.includes(sel.escolhido)) {
      return erroNoLoop('Produzir', `seleção apontou path fora dos candidatos: ${sel.escolhido}`, 'preservar os candidatos já gerados e pedir ao validador uma seleção entre esses arquivos')
    }
    baseEscolhida = sel.escolhido
    selecaoInfo = sel
    log(`Selecionado: ${baseEscolhida}`)
    precisaGerarIa = false
  } else {
    log(`Iteração ${iteracao}/${MAX_ITERACOES} — ${ehTexto ? 'arquétipo texto: composição direta' : 'correção de overlay sobre a base existente (custo zero de API)'}`)
  }

  // ── composição: overlay programático sobre a base vigente ──────────────────
  // A troca da imagem-base pelo candidato selecionado é feita AQUI, em código, via o
  // placeholder {{BASE}} validado no portão — nunca pedida em prosa ao mecânico, cujo
  // contrato proíbe editar comando (finding #5 da revisão 1.0.1).
  // O argv sai do manifesto e dos campos da ação compor (a flag de sobrescrever também é do manifesto):
  // a iteração 1 roda como está, exceto no reuso (portao.renderJaExiste, reproduzir); da 2 em diante
  // o render já existe e o script só o regrava com a flag.
  const saidaDeclarada = acoesAtuais.compor.saida
  const comandoComposicao = comandoCompor(acoesAtuais, baseEscolhida, acoesAtuais.compor.sobrescrever === true || iteracao >= 2 || portao.renderJaExiste)
  if (comandoComposicao.includes('```')) return await escaladoComPacote('Produzir', { motivo: 'comando de composição contém cerca de código (```)' }, 'tirar a cerca do valor que a carrega e reinvocar')
  const comp = await chamarMecanico('composicao',
    `Execute a composição do render (venv: ${ARGS.python}), a partir do cwd ATUAL da sessão —
    NUNCA mude de diretório; paths relativos resolvem a partir dele (se não resolverem, reporte
    falha em vez de procurar o workspace em outro lugar):
${blocoSh(comandoComposicao)}
    A saída do render é ${q(saidaDeclarada)}, declarada na ação compor — essa é a fonte
    única; não mude o destino nem o compare com outra convenção. Os scripts compor_*.py
    auto-logam o comando — NÃO use --sem-log.
    ok=true SOMENTE se o arquivo de saída do comando existe depois de rodar. artefatos = [esse path].`,
    { label: `composicao:i${iteracao}`, phase: 'Produzir', schema: EXEC_SCHEMA }
  )
  if (!comp) return erroNoLoop('Produzir', 'o mecânico da composição não retornou', 'reinvocar com resumeFromRunId')
  if (!comp.ok || comp.artefatos.length === 0) {
    return await escaladoComPacote('Produzir', comp.falhas, 'a composição falhou (fonte/flag/path?) — as acoes da rota precisam de correção humana')
  }
  if (!comp.artefatos.some(a => pathSeguro(a) && semPonto(a) === semPonto(saidaDeclarada))) return await escaladoComPacote('Produzir', { motivo: `a composição não confirmou a saída declarada na ação compor: ${saidaDeclarada}`, artefatos: comp.artefatos }, 'conferir o compositor e a saída do manifesto; o render validado é sempre o declarado na ação')
  renderAtual = saidaDeclarada

  // ── pre-flight determinístico (fail-closed, guarda de check cego) ──────────
  const val = acoesAtuais.validar || {}
  const textoPf = val.textoEsperado || rota.textoEsperado || null
  const baselinePf = val.baseline || rota.baselinePath || null
  // --log-render só com texto esperado: sem o log do render o check de texto fiel fica em skip (A7).
  // O logRender aceita {slug}, {segmento} e {hoje}, expandidos em código (valores já validados como slug e data):
  // o log do compositor que é datado ou nomeado por peça não cabe em um path fixo do manifesto.
  const expandirLog = (p) => p == null ? p : p.replace(/\{(slug|segmento|hoje)\}/g, (_, k) => k === 'slug' ? rota.slug : k === 'segmento' ? rota.segmento : ARGS.hoje)
  const logRenderPf = textoPf ? expandirLog(val.logRender || acoesAtuais.spec.logRender || null) : null
  const comandoPf = [q(ARGS.python), q(`${DIR.scripts}/validar_criativo.py`), q(renderAtual),
    ...flagValor('--formato', formatoValidado(acoesAtuais, rota)), ...flagValor('--arquetipo', val.arquetipo || rota.arquetipo),
    ...(textoPf ? (iniciaOpcao(textoPf) ? [`--texto-esperado=${q(textoPf)}`] : ['--texto-esperado', q(textoPf)]) : []), ...(baselinePf ? ['--baseline', q(baselinePf)] : []),
    ...(logRenderPf ? ['--log-render', q(logRenderPf)] : [])].join(' ')
  if (comandoPf.includes('```')) return await escaladoComPacote('Produzir', { motivo: 'comando do pre-flight contém cerca de código (```)' }, 'conferir o path do render e os textos da rota e reinvocar')
  const pf = await chamarMecanico('preflight',
    `Rode o pre-flight determinístico do render (venv: ${ARGS.python}), a partir do cwd ATUAL da
    sessão — NUNCA mude de diretório:
${blocoSh(comandoPf)}
    Capture o JSON de stdout. ok = (exit code 0). Devolva SEMPRE em checks (obrigatório, mesmo vazio) cada check do JSON como {nome, status} (status pass, fail, warn ou skip). Cada check com fail vira uma entrada em
    falhas com criterio = nome do check e resumo = o que o JSON reportou. Se o script QUEBRAR
    (crash/traceback/flag inválida, sem JSON), ok=false e uma entrada em falhas com
    criterio "script" e o erro literal no resumo. Warns NÃO derrubam (não entram em falhas;
    cite no resumo do primeiro artefato se houver).
    artefatos = [${renderAtual}] se o arquivo existe. NÃO corrija nada.`,
    { label: `preflight:i${iteracao}`, phase: 'Produzir', schema: PREFLIGHT_SCHEMA }
  )
  if (!pf) return erroNoLoop('Produzir', 'o mecânico do pre-flight não retornou', 'portão que falha aberto não é portão; reinvocar com resumeFromRunId')
  // A resposta do mecânico foi salva, inclusive quando o script falhou. Corrigir o venv
  // no mesmo caminho mantém o prompt e o replay pode devolver essa mesma resposta.
  const erroPreflight = detalhe => erroNoLoop('Produzir', detalhe,
    'preservar o render e as falhas, conferir o caminho, o script, as flags e o venv e repetir o pré-voo sobre o render existente. Para refazer o workflow inteiro, conferir efeitos e orçamento antes de iniciar um run novo',
    { preflight: pf, requerRunNovo: true })
  // O mecânico nomeia crash/flag inválida como 'script': é erro operacional, não overlay.
  if ((pf.falhas || []).some(f => f.criterio === 'script')) {
    return erroPreflight('pre-flight falhou operacionalmente — crítica e correção não executadas')
  }
  if (pf.artefatos.length === 0) {
    return erroPreflight('pre-flight cego: render composto mas 0 artefatos analisados')
  }
  const norm1 = x => String(x).trim().toLowerCase().replace(/[\s-]+/g, '_')
  const checksPf = Array.isArray(pf.checks) ? pf.checks : []
  const falhasPreflight = [...(pf.falhas || [])]
  for (const check of checksPf) {
    const status = norm1(check?.status)
    if (typeof check?.nome !== 'string' || !check.nome.trim() || !['pass', 'warn', 'skip', 'fail'].includes(status) || (status === 'fail' && pf.ok)) {
      return erroPreflight('resposta de pré-voo inválida ou contraditória com os checks')
    }
    if (status === 'fail' && !falhasPreflight.some(f => norm1(f.criterio) === norm1(check.nome))) {
      falhasPreflight.push({ comando: comandoPf, criterio: check.nome, resumo: `check ${check.nome} reprovado pelo validador` })
    }
  }
  // Sem falha nomeada no resumo nem nos checks, um erro de execução não é uma falha visual.
  if (!pf.ok && !falhasPreflight.length) {
    return erroPreflight('pre-flight reprovou (exit ≠ 0) sem reportar falha nomeada — provável crash do validar_criativo.py (venv/flags/formato)')
  }
  if (!confirmaSaida(pf.artefatos, renderAtual)) {
    return erroPreflight('o pré-voo não confirmou exclusivamente o render composto')
  }
  if (!textoPf && !falhasPreflight.length && !checksPf.some(c => ['pass', 'warn'].includes(norm1(c.status)))) {
    return erroPreflight('pré-voo sem nenhum check executado')
  }
  preflightFinal = { ...pf, falhas: falhasPreflight }
  if (falhasPreflight.length === 0 && textoPf) {
    const textos = checksPf.filter(c => norm1(c.nome) === 'texto_fiel')
    const tf = textos.find(c => !['pass', 'warn'].includes(norm1(c.status)))
    const naoComprovado = !textos.length || tf !== undefined
    if (naoComprovado) {
      historico.push({ iteracao, render: renderAtual, preflight: [], veredito: 'unknown', checks: checksPf })
      return await encerrarComPacote('escalado', 'Produzir', `pre-flight sem texto_fiel comprovado (${tf ? `status ${JSON.stringify(tf.status)}` : 'check ausente'}): o texto da arte não foi verificado, veredito unknown (não fecha verde)`,
        `conferir o texto do render que já existe com o humano, ou corrigir o validador (--log-render e checks com texto_fiel) ou o logRender e repetir só o pré-voo sobre esse render com hermes:validar-criativo. Por último, args.reproduzir: true refaz a peça${ehTexto ? '' : ', paga outra rodada de imagens e grava por cima das atuais'}`, { veredito: 'unknown', checks: checksPf })
    }
  }
  emCurso.preflight = preflightFinal

  // ── crit adversarial (fail-closed) ─────────────────────────────────────────
  phase('Crit')
  const pulaveis = ['rosto_nao_coberto', !rota.baselinePath && 'fidelidade_referencia', !rota.mockupPath && 'fidelidade_mockup',
    ehTexto && 'naturalidade_ia', !copyAtual && 'voz_da_marca'].filter(Boolean)
  // Esses dois se pulam por não caberem na peça. Os outros, por falta do que comparar.
  const semInsumo = pulaveis.filter(c => !['rosto_nao_coberto', 'naturalidade_ia'].includes(c))
  const crit = await chamarValidador('crit',
    `Tarefa T2 (crítica). Julgue o render final contra TODOS os critérios do seu contrato
    (A-Q), nas duas lentes, acabamento e ideia, tentando REFUTAR a aprovação. Leia como
    imagem: o render, a baseline e o mockup (quando houver).
    render: ${renderAtual}
    brief: ${rota.briefPath} — resumo do prometido: ${rota.briefResumo}
    rota aprovada: ${ARGS.rotasPath} (rota ${rota.n}; arquétipo esperado: ${rota.arquetipo})
    baseline da vencedora: ${rota.baselinePath || 'não fornecida: D não bloqueia, e sem o que apontar vai em criteriosPulados'}${variavel ? `
    VARIAÇÃO CONTROLADA da vencedora acima: só ${variavel} muda (${VARIAVEIS[variavel].muda}), e essa diferença é o teste, não defeito. Qualquer outra
    diferença visível entre as duas peças é fidelidade_referencia.` : ''}
    mockup do produto: ${rota.mockupPath || 'não fornecido: sem o que apontar, E vai em criteriosPulados'}
    copy do anúncio a julgar (G, J, O, P e Q): ${copyAtual || 'não fornecida: J vai em criteriosPulados'}
    documento de voz: ${DIR.branding}/tom-de-voz-aplicado.md (leia antes de julgar J)
    princípios duros: ${DIR.branding}/principios-criativos.md (leia antes de julgar C)
    catálogo e contexto do negócio: ${DIR.contexto}/ (P se julga por lookup do catálogo/contexto
    nessa pasta, nunca de memória; cite em evidencia o arquivo consultado)
    Cada finding contém somente os campos do schema; não acrescente metadados ou campos de roteamento.
    alvo: 'headline' SOMENTE quando o defeito está na headline/copy principal; omita nos demais.
    criterio: use EXATAMENTE um dos slugs do contrato, o PRÓPRIO slug do teste que falhou.
    Acabamento: arquetipo_correto, rosto_nao_coberto, principios_duros, fidelidade_referencia,
    fidelidade_mockup (bloqueante mesmo sem baseline: o produto do render difere do mockup fornecido), naturalidade_ia, texto_correto, legibilidade_thumbnail,
    mensagem_completa, voz_da_marca. Ideia: tres_segundos, miniatura, desfoque, exclusao,
    coerencia_imagem_copy, verdade_comercial, headline_tem_ideia. Nunca troque o slug de um
    teste de ideia pelo de um critério de acabamento. Headline que promete o que o negócio não
    oferece, inclusive no 4º teste de copy de Q, é verdade_comercial, nunca headline_tem_ideia:
    Q cobre troca do termo definidor, fala humana e "e daí?".${ehTexto ? `
    Arquétipo texto: NÃO existe imagem-base gerada — custoCorrecao 'ia' é inválido aqui;
    problema visual se resolve por overlay (recompor) ou copy.` : ''}
    Findings SÓ com evidência concreta (região/trecho + cenário de dano). Na dúvida,
    confianca=plausivel — a confirmação é de outra chamada, não sua. Sem problema real em um
    critério = sem finding dele (não fabrique). custoCorrecao pela tabela: overlay (recompor
    resolve), ia (re-gerar imagem-base), copy (só texto do anúncio).
    severidade: os 17 critérios bloqueiam, e o código trata como bloqueante o finding declarado
    nao-bloqueante. A exceção é fidelidade_referencia sem baseline.${rota.mockupPath ? '' : ` Sem mockup, fidelidade_mockup só acusa
    produto que não é o do brief ou do catálogo, e também bloqueia.`} O que não reprova o critério não é finding.
    comunica3s: SEMPRE, com ou sem finding, a frase do teste K: o que a peça comunica em 3 segundos e qual é
    a ideia. Se só sai uma frase genérica, escreva-a assim mesmo e reporte tres_segundos.
    criteriosPulados: [{criterio, motivo}] do que não se aplica a esta peça. Aqui só dá para pular
    ${pulaveis.join(', ')}; lista vazia quando julgou todos.`,
    { label: `crit:i${iteracao}`, phase: 'Crit', schema: critSchema(pulaveis) }
  )
  if (!crit) return erroNoLoop('Crit', 'o crit não retornou', 'sem crítica adversarial o verde seria mentira; reinvocar com resumeFromRunId')
  emCurso.critica = crit

  // ── confirmação de promessa na headline travada (decisão 18C, fail-closed) ──
  // Decisão 18C do dono (2026-11-03): com a trava, todo headline_tem_ideia com alvo headline, em
  // qualquer severidade e confiança, passa por esta confirmação antes de virar sinalização. O crit
  // pode chamar de "headline sem ideia" uma headline que promete o que o negócio não oferece, e a
  // trava rebaixaria a promessa falsa a sinalização. promessaFalsa=true é verdade comercial
  // confirmada na headline travada (o fim antecipado como bloqueado logo abaixo); promessaFalsa=false
  // só rebaixa com justificativa válida; refutação inválida encerra como erro de resposta, sem
  // afirmar promessa falsa nem liberar entrega. false com porque válido
  // segue o tratamento de hoje: sinalização se bloqueante, não-bloqueante se declarado assim. Sem
  // trava, nada muda.
  const reclassificacao = new Map()   // finding do crit → { motivo, porque } da reclassificação
  const promessaDescartada = new Map()  // finding do crit → porque da promessa descartada
  if (headlineTravada) {
    for (const f of crit.findings.filter(f => f.criterio === 'headline_tem_ideia' && ehAlvoHeadline(f))) {
      const p = await chamarValidador('confirmacao',
        `Tarefa T3 (confirmação de promessa). A headline está travada e o crit apontou
        headline_tem_ideia nela: ${f.resumo}. Evidência apontada: ${f.evidencia}. Cenário: ${f.cenario}.
        Copy do anúncio: ${copyAtual || 'não fornecida'}. Render: ${renderAtual}.
        Pergunta única: a crítica aponta promessa de produto, variação, serviço ou condição que o
        negócio não oferece? Responda por lookup do catálogo/contexto do negócio em ${DIR.contexto}/,
        nunca de memória; cite em porque o arquivo consultado e o que ele diz.
        promessaFalsa=true quando a headline promete o que o catálogo/contexto não oferece;
        promessaFalsa=false quando a crítica é só de ideia (troca do termo definidor, fala humana,
        "e daí?"). porque é obrigatório nos dois casos: mínimo de 20 caracteres sem espaços ou caracteres invisíveis, com pelo menos uma letra ou número. Explique o problema apontado e por que a evidência sustenta a confirmação ou a refutação; tamanho sozinho não basta. Não procure problemas novos.`,
        { label: `promessa:i${iteracao}`, phase: 'Crit', schema: PROMESSA_SCHEMA }
      )
      if (!p) return erroNoLoop('Crit', `o confirmador de promessa do finding "${f.resumo}" não retornou`, 'um null rebaixaria a sinalização uma possível promessa falsa na headline travada; reinvocar com resumeFromRunId')
      if (p.promessaFalsa === false) {
        if (!justificativa(p)) return erroNoLoop('Crit', `o confirmador de promessa do finding "${f.resumo}" retornou refutação com justificativa inválida; não há confirmação de promessa falsa`,
          'corrigir a justificativa do confirmador (mínimo de 20 caracteres sem espaços/invisíveis e letra ou número, explicando a evidência) antes de retomar; não liberar entrega',
          { natureza: 'resposta_invalida', solicitacao: `promessa:i${iteracao}` })
        promessaDescartada.set(f, p.porque); continue
      }
      reclassificacao.set(f, { motivo: 'a confirmação de promessa apontou promessa que o negócio não oferece', porque: p.porque })
    }
  }

  // ── confirmação de findings plausíveis (fail-closed) ───────────────────────
  // A severidade é decidida aqui, não pelo crítico: os 17 critérios bloqueiam. Promessa falsa ou erro de
  // português declarados nao-bloqueante iam para naoBloqueantes e o run fechava verde recomendando aprovar.
  // Ficam de fora só a referência sem baseline, que nunca bloqueia, e a redação da headline travada (decisão 14
  // do dono, 2026-11-03), que vai às sinalizações. A coerção fica registrada no histórico. O
  // headline_tem_ideia reclassificado pela 18C vira verdade_comercial bloqueante, com registro.
  const severidadeCoagida = []
  const reclassificados = []
  // O schema recusa campos extras; a defesa de roteamento também independe dessa validação.
  // Quem marca o reclassificado é a identidade do objeto criado aqui, nunca um campo do finding:
  // campo forjado pulava a T3, furava a sinalização da trava e encerrava bloqueado sem confirmação.
  const reclassificadosNaIteracao = new Set()
  const findingsCrit = crit.findings.map(f => {
    if (reclassificacao.has(f)) {
      const r = reclassificacao.get(f)
      reclassificados.push({ resumo: f.resumo, de: 'headline_tem_ideia', para: 'verdade_comercial', severidadeDeclarada: f.severidade, confiancaDeclarada: f.confianca, motivo: r.motivo })
      const novo = { ...f, criterio: 'verdade_comercial', criterioOriginal: 'headline_tem_ideia', severidade: 'bloqueante', severidadeDeclarada: f.severidade, reclassificacao: r.motivo, porquePromessa: r.porque }
      reclassificadosNaIteracao.add(novo)
      return novo
    }
    if (promessaDescartada.has(f)) f = { ...f, porquePromessa: promessaDescartada.get(f) }
    if (redacaoTravada(f)) return f
    // Sem baseline não há com o que comparar: vira observação, em vez de pagar imagem nova até o teto.
    const severidade = f.criterio === 'fidelidade_referencia' && !rota.baselinePath ? 'nao-bloqueante' : 'bloqueante'
    if (f.severidade === severidade) return f
    severidadeCoagida.push({ criterio: f.criterio, resumo: f.resumo, severidadeDeclarada: f.severidade })
    return { ...f, severidade, severidadeDeclarada: f.severidade }
  })
  const bloqueantes = []
  for (const f of findingsCrit.filter(f => f.severidade === 'bloqueante')) {
    // A confirmação de promessa já julgou o reclassificado: não gasta a T3 de novo.
    if (reclassificadosNaIteracao.has(f)) { bloqueantes.push(f); findingsJulgados.push({ iteracao, ...f, confirmado: true, porqueVeredito: f.porquePromessa }); continue }
    // Headline travada: o defeito é sinalizado ao humano, não vira retrabalho nem gasta confirmação.
    // A trava protege a REDAÇÃO (copy / voz / mensagem / ideia da headline); defeito de render com
    // alvo headline (custo overlay/ia) segue o fluxo normal. Decisão 14 do dono (2026-11-03):
    // verdade_comercial na headline NUNCA é sinalizada, qualquer que seja o custo; segue a
    // confirmação normal e, confirmada, encerra o run como bloqueado logo abaixo.
    if (redacaoTravada(f)) { sinalizacoes.push({ iteracao, ...f, motivo: `headline travada: ${f.criterio} sinalizado, não bloqueia (com a trava, só verdade_comercial bloqueia)` }); continue }
    if (f.confianca === 'confirmado') { bloqueantes.push(f); findingsJulgados.push({ iteracao, ...f, confirmado: true, porqueVeredito: 'confirmado pelo próprio crit com evidência' }); continue }
    const v = await chamarValidador('confirmacao',
      `Tarefa T3 (confirmação). Confirme ou refute este finding plausível antes de virar retrabalho:
      critério ${f.criterio} — ${f.resumo}. Evidência apontada: ${f.evidencia}. Cenário: ${f.cenario}.
      Releia ${renderAtual} (zoom na região citada)${copyAtual ? ' e a copy fornecida' : ''}. real=true só com evidência própria.
      porque é obrigatório nos dois vereditos: mínimo de 20 caracteres sem espaços ou caracteres invisíveis, com pelo menos uma letra ou número. Explique o problema apontado e por que a evidência sustenta a confirmação ou a refutação; tamanho sozinho não basta. Refutação sem porque válido não descarta o finding.${f.criterio === 'verdade_comercial' ? `
      Verdade comercial se confirma ou refuta por lookup do catálogo/contexto do negócio em
      ${DIR.contexto}/, nunca de memória; cite em porque o arquivo consultado e o que ele diz.` : ''}`,
      { label: `confirmar:i${iteracao}`, phase: 'Crit', schema: VEREDITO_SCHEMA }
    )
    if (!v) return erroNoLoop('Crit', `o confirmador do finding "${f.resumo}" não retornou`, 'um null descartaria bloqueante plausível em silêncio; reinvocar com resumeFromRunId')
    // Decisão 17A do dono (2026-11-03): só refutação com porque descarta. Porque ausente, vazio ou
    // só com espaços (o schema exige texto, a segunda camada fica aqui) mantém o finding bloqueante.
    if (v.real === false && justificativa(v)) { findingsJulgados.push({ iteracao, ...f, confirmado: false, porqueVeredito: v.porque }); continue }
    bloqueantes.push(f)
    findingsJulgados.push({ iteracao, ...f, confirmado: true, porqueVeredito: v.porque ?? null,
      ...(v.real === true ? {} : { refutacaoRecusada: true, motivo: 'refutação sem porque recusada (só real=false com porque válido (20 caracteres sem espaços/invisíveis e letra ou número) descarta): o finding segue bloqueante, falha fechada, decisão 17A' }) })
  }

  // Critério sem insumo e sem achado não foi julgado, mesmo quando o crítico não diz.
  const citados = [...crit.findings, ...(Array.isArray(crit.criteriosPulados) ? crit.criteriosPulados : [])].map(x => x?.criterio)
  const criteriosPulados = Array.isArray(crit.criteriosPulados)
    ? [...crit.criteriosPulados, ...semInsumo.filter(c => !citados.includes(c)).map(criterio => ({ criterio, motivo: 'insumo não fornecido' }))] : crit.criteriosPulados ?? null
  historico.push({ iteracao, render: renderAtual, comunica3s: crit.comunica3s ?? null, criteriosPulados, preflight: falhasPreflight, bloqueantesConfirmados: bloqueantes, naoBloqueantes: findingsCrit.filter(f => f.severidade === 'nao-bloqueante'), ...(severidadeCoagida.length ? { severidadeCoagida } : {}), ...(reclassificados.length ? { reclassificados } : {}) })
  emCurso = {}

  // Verdade comercial confirmada na headline travada não tem correção no run: a copy não se
  // reescreve (copyCorrigida seria descartada) e recompor não tira a promessa da peça. Iterar
  // queimaria o teto e fechar verde recomendaria aprovar promessa falsa (HERMES-1). O run para
  // aqui, com reports gravados, e a decisão volta ao dono. Vale também para o headline_tem_ideia
  // reclassificado pela confirmação de promessa (18C), com a origem dita no detalhe.
  const promessaTravada = headlineTravada ? bloqueantes.filter(f => ehAlvoHeadline(f) && f.criterio === 'verdade_comercial') : []
  if (promessaTravada.length > 0) {
    return await encerrarComPacote('bloqueado', 'Crit',
      `headline travada com verdade_comercial confirmada: ${promessaTravada.map(f => reclassificadosNaIteracao.has(f) ? `${f.resumo} (headline_tem_ideia reclassificado como verdade_comercial: ${f.reclassificacao})` : f.resumo).join('; ')}. A copy não se reescreve no run, então não há correção possível aqui`,
      variavel ? 'decisão do dono: a promessa vem da headline do pai, e trocar a frase aqui seria uma segunda mudança. Parar este teste e abrir uma variação de copy com uma frase verdadeira'
        : `decisão do dono: destravar a headline, ou editar e aprovar o artefato de rotas com uma headline verdadeira na copy, nos textos de compor e em textoEsperado. Reinvocar com args.headline correspondente e args.reproduzir: true somente após autorizar a sobrescrita${ehTexto ? '' : `, que paga outra rodada de imagens e grava por cima das atuais. ${APROVEITAR}`}`,
      { findingsBloqueio: promessaTravada })
  }

  // Outra imagem também sairia sem ninguém dizer como é o produto certo: a decisão é da pessoa.
  const produtoErrado = rota.mockupPath ? [] : bloqueantes.filter(f => f.criterio === 'fidelidade_mockup')
  if (produtoErrado.length > 0) {
    return await escaladoComPacote('Crit', { motivo: `produto errado na peça, e a rota não traz mockup para corrigir: ${produtoErrado.map(f => f.resumo).join('; ')}` },
      'apontar o mockup do produto no brief e no artefato de rotas e reinvocar, trocar de rota ou decidir vendo a peça; nenhuma imagem nova foi gerada')
  }

  if (falhasPreflight.length === 0 && bloqueantes.length === 0) {
    // O tamanho quem cobra é o schema. Aqui cai o que passa por ele sem dizer nada (invisíveis, só pontuação) e o
    // pulo de critério que se aplica à peça.
    const pulados = crit.criteriosPulados
    const falta = !temTexto(crit.comunica3s, 5) ? 'a frase do que a peça comunica em 3 segundos (comunica3s)'
      : !Array.isArray(pulados) || !pulados.every(p => pulaveis.includes(p?.criterio) && temTexto(p.motivo, 5)) ? 'a lista válida de critérios pulados com motivo (criteriosPulados)' : null
    if (falta) return erroNoLoop('Crit', `a crítica não apontou defeito, mas veio sem ${falta}: não há prova de que a peça foi julgada`,
      'refazer só a crítica sobre o render já composto (hermes:validar-criativo) antes de aprovar; não gerar imagem nova nem liberar entrega',
      { natureza: 'resposta_invalida', solicitacao: `crit:i${iteracao}` })
    verde = true; break
  }
  if (iteracao >= MAX_ITERACOES) break

  // ── correção pela tabela canônica (custo em código) ────────────────────────
  // Coerção em código do invariante "zero API em texto" (finding #4 da revisão 1.0.1):
  // arquétipo texto NÃO tem imagem-base gerada — finding com custo 'ia' nele jamais liga
  // geração; vira correção de overlay, com a coerção registrada no histórico.
  let custoIa = bloqueantes.some(f => f.custoCorrecao === 'ia')
  const custoIaCoergido = custoIa && ehTexto
  if (custoIaCoergido) custoIa = false
  const cor = await chamarProdutor('correcao',
    `Traduza as falhas confirmadas desta iteração em correção executável, pela tabela
    fail→ação canônica (overlay recompõe sobre a base; ia re-gera; copy só reescreve texto):
    Falhas de pre-flight (todas custo overlay): ${JSON.stringify(falhasPreflight)}
    Findings bloqueantes confirmados: ${JSON.stringify(bloqueantes.map(f => ({ criterio: f.criterio, resumo: f.resumo, custoCorrecao: f.custoCorrecao, acaoSugerida: f.acaoSugerida })))}
    ${custoIaCoergido ? "NOTA: findings marcados custo 'ia' foram COERGIDOS a overlay (arquétipo texto não tem imagem gerada) — trate-os como overlay e devolva promptIa null." : ''}
    Ações estruturadas atuais (JSON): ${JSON.stringify([acoesAtuais.gerar, acoesAtuais.compor, acoesAtuais.validar].filter(Boolean))}
    ${promptIaAtual ? `Prompt de IA atual: ${promptIaAtual}` : 'Arquétipo texto — sem prompt de IA.'}
    ${copyAtual ? `Copy atual: ${copyAtual}` : ''}
    ${headlineTravada ? 'HEADLINE TRAVADA: não reescreva a copy — copyCorrigida deve ser null.' : ''}
    ${variavel ? `VARIAÇÃO CONTROLADA de ${variavel}: muda só ${VARIAVEIS[variavel].muda}, na arte e na copy do anúncio. A correção só mexe em ${VARIAVEIS[variavel].campos.join(' e ')}. Se isso não resolve tudo, devolva em acoes a correção que resolveria: o run para e a decisão é da pessoa.` : ''}
    Mantenha intacta a ação validar da rota aprovada. Não acrescente nem remova essa ação.
    Devolva: acoes corrigidas (o array inteiro, só campos do contrato e só compositor/opções/textos declarados no manifesto; null/omitido pra manter${ehTexto ? '' : '; em arquétipo com imagem IA, mantenha base: "{{BASE}}" na ação compor'}), promptIa corrigido (SÓ se alguma
    falha tem custo ia — senão null), copyCorrigida (SÓ se alguma falha tem custo copy — senão
    null). Corrija TODAS as falhas de uma vez. Não invente correção fora da tabela.`,
    { label: `correcao:i${iteracao}`, phase: 'Crit', schema: CORRECAO_SCHEMA }
  )
  if (!cor) return erroNoLoop('Crit', 'o produtor da correção não retornou', 'reinvocar com resumeFromRunId')
  const avisosCorrecao = []
  if (custoIaCoergido) avisosCorrecao.push("findings com custo 'ia' coergidos a overlay — arquétipo texto não tem imagem gerada")
  let comandoAceito = false
  let gerarCorrigido = null
  let acoesRecusadas = null
  if (Array.isArray(cor.acoes) && cor.acoes.length > 0) {
    const v = validarAcoes(cor.acoes, portao.manifesto)
    gerarCorrigido = v.plano?.gerar
    const recusa = v.falha ? v.falha.detalhe
      : !v.plano.compor ? 'sem ação compor'
      : !ehTexto && v.plano.compor.base !== '{{BASE}}' ? 'sem base {{BASE}} na ação compor (arquétipo IA)'
      : headlineNova && !headlineCoerente(v.plano) ? 'headline diferente da aprovada'
      : semTextoEsperado({ ...v.plano, validar: planoAcoes.validar }, rota) ? 'põem texto na arte sem textoEsperado aprovado'
      : semLogRender(v.plano, rota) ? 'texto esperado sem logRender declarado'
      : v.plano.compor.saida !== acoesAtuais.compor.saida ? 'a saída da ação compor não muda no run' : null
    if (recusa) avisosCorrecao.push(acoesRecusadas = `acoes corrigidas recusadas: ${recusa}`)
    else if (variavel && foraDaVariavel(mudancasCorrigidas(v.plano), variavel).length) {
      // Seguir pagaria imagem nova numa peça que a variável em teste não conserta.
      const motivo = `a correção muda ${foraDaVariavel(mudancasCorrigidas(v.plano), variavel).map(m => m.campo).join(', ')}, fora da variável ${variavel}`
      historico[historico.length - 1].correcao = { resumo: cor.resumo, avisos: [motivo] }
      return await escaladoComPacote('Crit', { motivo, resumoCorrecao: cor.resumo }, 'decisão da pessoa: aceitar a segunda mudança como peça nova, corrigir o vencedor ou descartar a variação; nenhuma imagem nova foi gerada')
    }
    else if (assinaturaValidacao(v.plano) !== validacaoAprovada) {
      const motivo = 'a correção tentou alterar a ação validar ou os parâmetros de validação aprovados'
      historico[historico.length - 1].correcao = { resumo: cor.resumo, avisos: [motivo] }
      return await escaladoComPacote('Crit', { motivo }, 'revisar o texto e os critérios com o humano antes de aprovar outra rota')
    } else if (JSON.stringify(v.plano.compor) !== JSON.stringify(acoesAtuais.compor)) {
      // O pré-voo só confere o que está em textoEsperado: outro texto da arte que muda aqui precisa chegar a quem aprova.
      const trocas = grupo => mudancasEntre(acoesAtuais.compor[grupo] || {}, v.plano.compor[grupo] || {})
        .map(({ campo, de, para }) => ({ iteracao, tipo: 'textoDaArte', campo: `compor.${grupo}.${campo}`, de, para, motivo: 'a correção trocou este texto da arte: conferir antes de aprovar' }))
      sinalizacoes.push(...trocas('textos'), ...(textoConferido ? [] : trocas('opcoes').filter(({ de, para }) => [de, para].some(x => typeof x === 'string'))))
      acoesAtuais = { ...v.plano, gerar: planoAcoes.gerar, validar: planoAcoes.validar }
      comandoAceito = true
    }
  }
  let copyAceita = false
  if (cor.copyCorrigida) {
    if (headlineTravada) {
      avisosCorrecao.push('copyCorrigida descartada: headline travada')
      sinalizacoes.push({ iteracao, tipo: 'copyCorrigida', motivo: 'copyCorrigida descartada: headline travada', descartada: cor.copyCorrigida })
    } else if (headlineNova && trocarHeadline(cor.copyCorrigida, headlineNova) !== cor.copyCorrigida) {
      avisosCorrecao.push('copyCorrigida descartada: headline diferente da aprovada')
    } else if (variavel === 'oferta' && headlineDe(cor.copyCorrigida) !== headlineDe(copyAtual || '')) {
      avisosCorrecao.push('copyCorrigida descartada: troca a headline, e a variável é oferta')
    } else { copyAtual = cor.copyCorrigida; copyFoiCorrigida = true; copyAceita = true }
  }
  // Defeito que nenhuma correção deste run alcança volta igual na rodada seguinte, com mais imagens pagas.
  const cheio = p => typeof p === 'string' && p.trim() ? p : null
  const presos = [...bloqueantes, ...falhasPreflight.map(f => ({ ...f, custoCorrecao: 'overlay' }))]
    .filter(f => f.custoCorrecao === 'copy' ? headlineTravada || !!headlineNova && ehAlvoHeadline(f) : f.custoCorrecao === 'overlay' && variavel === 'imagem')
  const semSaida = !custoIa ? null
    : presos.length ? `${presos.map(f => `${f.criterio}: ${f.resumo}`).join('; ')}. Não tem conserto neste run: ${variavel === 'imagem' ? 'na variação de imagem só a foto muda' : headlineTravada ? 'com a headline travada a copy não muda' : 'a headline de args.headline não muda'}`
    : acoesRecusadas && !cheio(cor.promptIa) ? `${acoesRecusadas}. Sem promptIa novo, a rodada paga repetiria o prompt reprovado` : null
  if (custoIa && !semSaida) {
    // O pedido manda devolver as acoes inteiras, então o prompt novo pode vir só na ação gerar: ignorá-lo pagaria de novo
    // pelo prompt reprovado. Sem prompt novo em lugar nenhum, re-gera com o atual: a falha é da imagem.
    promptIaAtual = cheio(cor.promptIa) || cheio(gerarCorrigido?.prompt) || promptIaAtual
    precisaGerarIa = true
    const semEfeito = !gerarCorrigido ? [] : mudancasEntre(retrato({ ...planoAcoes, gerar: { ...planoAcoes.gerar, prompt: promptIaAtual } }, rota), retrato({ ...planoAcoes, gerar: gerarCorrigido }, rota))
    if (semEfeito.length) avisosCorrecao.push(`sem efeito na ação gerar corrigida: ${descreverMudancas(semEfeito)}. Valem promptIa e os ajustes da rota aprovada`)
  }
  historico[historico.length - 1].correcao = { resumo: cor.resumo, avisos: avisosCorrecao }
  if (semSaida) {
    return await escaladoComPacote('Crit', { motivo: semSaida, resumoCorrecao: cor.resumo, avisos: avisosCorrecao },
      `${presos.length && variavel ? 'decisão da pessoa: aceitar a segunda mudança como peça nova, corrigir o vencedor ou descartar a variação' : 'decidir com o humano: ajustar copy, composição ou prompt no artefato de rotas, trocar de rota ou descartar'}; nenhuma imagem nova foi gerada`)
  }
  // Guarda de não-progresso (finding #8 da revisão 1.0.1): correção que não mudou comando,
  // copy nem pediu re-geração re-produziria o MESMO render — iterar só queimaria teto e
  // chamadas de julgamento; escala com o diagnóstico honesto.
  if (!comandoAceito && !copyAceita && !precisaGerarIa) {
    return await escaladoComPacote('Crit', { motivo: 'correção não produziu mudança executável', resumoCorrecao: cor.resumo, avisos: avisosCorrecao }, 'ajustar comando/copy/rota manualmente com o humano — iterar sem mudança só queimaria o teto')
  }
  log(`Iteração ${iteracao} não fechou: ${falhasPreflight.length} falha(s) de pre-flight, ${bloqueantes.length} bloqueante(s) — correção ${custoIa ? 'com re-geração de imagem' : 'só de overlay/copy (custo zero de API)'}`)
}

// ── pacote de aprovação + reports (verde OU teto — os escalados de meio de loop já passam
// por montarPacote dentro de escaladoComPacote) ──────────────────────────────
const desfecho = verde ? 'verde' : 'escalado'
const pac = await montarPacote(desfecho)
if (!pac || !pac.ok) return {
  status: 'erro', fase: 'Pacote', detalhe: pac ? pac.falhas : 'o mecânico do pacote não retornou',
  ...trabalhoFeito(), parcial: { desfecho, ...parcialDoRun() }, fallbacks: fallbacksModelo, modelos: relatorioModelos(),
  acao: pac ? 'conferir o render e os reports já gravados e corrigir a gravação do pacote a partir do relatório parcial'
    : 'conferir gravações parciais e o histórico em /workflows. Se apenas a chamada final do pacote falhou, conferir seus efeitos; reinvocar com resumeFromRunId',
}

// ── relatório final ──────────────────────────────────────────────────────────
if (!verde) {
  return {
    status: 'escalado', fase: 'Loop', detalhe: `${iteracao} iteração(ões) sem fechar (teto ${MAX_ITERACOES}; rodadas de IA ${rodadasIa}/${MAX_RODADAS_IA})`,
    slug: rota.slug, render: renderAtual, pacote: pac.pacotePath, ...trabalhoFeito(),
    historico, findingsJulgados, sinalizacoes, fallbacks: fallbacksModelo, modelos: relatorioModelos(),
    acao: 'decisão humana no pacote: trocar de rota (os roughs das outras seguem válidos), ajustar brief, ou descartar — loop que não converge é sinal de rota/brief errado, não de falta de força bruta',
  }
}

return {
  status: 'verde',
  data: ARGS.hoje,
  slug: rota.slug,
  rotaAprovada: { n: rota.n, nome: rota.nome || null, arquetipo: rota.arquetipo, ...(variavel ? { variavel } : {}) },
  iteracoes: iteracao,
  rodadasIa,
  render: renderAtual,
  selecao: selecaoInfo,
  candidatos: candidatosTodos,
  copy: copyAtual, copyFoiCorrigida,
  comunica3s: historico.at(-1).comunica3s, criteriosPulados: historico.at(-1).criteriosPulados,
  sinalizacoes,
  preflight: preflightFinal,
  pacote: pac.pacotePath,
  reportsGravados: pac.gravados,
  findingsJulgados,
  findingsNaoBloqueantes: historico.length ? historico[historico.length - 1].naoBloqueantes : [],
  fallbacks: fallbacksModelo, modelos: relatorioModelos(),
  proximo: `a skill retoma pós-verde: apresentar o pacote ao humano (render + grid + rationale), e após OK humano gravar o registry canônico do criativo (${DIR.marketing}/registry/criativos/<slug>.md + _indice.csv, status aprovado) e seguir pro /campanha-montar do workspace — o harness nunca commita e nunca marca aprovação humana`,
}
