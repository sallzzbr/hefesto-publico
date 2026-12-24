// Respostas de fixture compartilhadas pelas suítes Claude e Codex.
import { crc32 as crc32DoScript } from '../../skills/dev-loop/scripts/crc32.mjs';
export const SHA_ORIGEM_FIXTURE = 'd'.repeat(40);
export function argsComOrigemFixture(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args) || Object.hasOwn(args, 'origemBase')) return args;
  const sha = typeof args.baseRef === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(args.baseRef)
    ? args.baseRef : SHA_ORIGEM_FIXTURE;
  return { ...args, origemBase: { step5: sha } };
}
export function preflightDaFixture(resultado, prompt) {
  const registros = /--origem-loop '(\{[^'\n]+\})'/.exec(prompt ?? '')?.[1];
  if (!registros || !resultado?.ok || Object.hasOwn(resultado, 'baseConferida')) return resultado;
  return { ...resultado, baseConferida: JSON.parse(registros).baseRef };
}
export const TESTE = 'tests/a.test.js';
// Evidência no formato do script de hashes: `<sha256>-<conferência>`. As conferências (CRC-32 de
// `path\nsha`) foram calculadas FORA do harness, com o zlib do Python — são vetores conhecidos,
// não eco do algoritmo sob teste.
export const HASH_A = `${'a'.repeat(64)}-e411bb3e`;
export const HASH_B = `${'b'.repeat(64)}-66d1a195`;
// Impressões da worktree no formato de `hashes-testes.mjs --impressao`: `<sha256>-<conferência>`,
// conferência = CRC-32 de `worktree\n<sha>`, também calculada com o zlib do Python.
export const IMP_C = `${'c'.repeat(64)}-5ab00257`;
export const IMP_D = `${'d'.repeat(64)}-fa0138d9`;
// Teste da SPEC no contrato do portão 2.5.0: tipo (reprodução ou preservação) e comando próprio,
// porque a execução independente roda um teste por vez. O controlador numera T1..Tn.
export const repro = (criterio, path = TESTE, caso = criterio) => ({ criterio, path, casosPrevistos: [caso], tipo: 'reproducao', comando: `node --test --test-name-pattern=${caso} ${path}`, motivoFalha: 'falta implementação' });
export const controle = (criterio, path = TESTE, caso = criterio) => ({ criterio, path, casosPrevistos: [caso], tipo: 'preservacao', comando: `node --test --test-name-pattern=${caso} ${path}`, motivoFalha: 'protege o comportamento atual' });
// IDs que o controlador pôs no schema da execução (T1..Tn); chamada direta, sem schema, só T1.
export const idsDoSchema = (o) => o?.schema?.properties?.execucoes?.items?.properties?.teste?.enum ?? ['T1'];
export const execucao = (teste, exitZero, tipoFalha = exitZero ? 'nenhuma' : 'assercao', casos = 1) => ({ teste, exitZero, exitCode: exitZero ? 0 : 1, tipoFalha, casos, resultadosDosCasos: casos ? [{ nome: teste.replace(/^T/, 'C'), resultado: exitZero ? 'passou' : tipoFalha }] : [], resumo: exitZero ? 'ok' : (tipoFalha === 'infra' ? 'Cannot find module' : 'AssertionError: falta implementação') });
// Alterações antes da implementação no formato de `inspecionar-git.mjs alteracoes` (2.6.0): no run
// normal só o teste da SPEC mudou, então não há implementação anterior detectada.
export const ALTERACOES = { comparadoCom: 'HEAD', alterados: [TESTE], adicionados: [TESTE] };
export const LEGACY_QUALITY = {
  version: 1, profiles: ['base'],
  conventions: [{ source: 'AGENTS.md', decision: 'Preserve legacy fixture behavior and inspect the existing project boundary.' }],
  checks: ['Q-NAMES', 'Q-COMMENTS', 'Q-BOUNDARIES', 'Q-TESTABILITY', 'Q-COHESION', 'Q-ERRORS', 'Q-PROJECT'].map(id => ({ id, applicability: 'required', reason: 'The changed unit needs independent review.', paths: ['src/a.js'], verification: 'review', command: '' })),
  decomposition: [],
};
export const LEGACY_INVENTORY = { files: ['src/a.js', TESTE, 'docs/plans/spec.md'].map(path => ({ path, lines: 12, bytes: 240, status: 'text' })), uninspected: [], errors: [] };
export const LEGACY_REVIEW = LEGACY_QUALITY.checks.map(c => ({ id: c.id, status: 'satisfied', evidence: [{ path: 'src/a.js', line: 1, observation: 'Inspected the unit and its input validation against the project conventions.' }], finding: {} }));
// 3.0.4: as medições cedo (`spec:inventario` e `tdd:inventario`) devolvem o inventário dos caminhos
// que o comando do pedido leva, 12 linhas cada e sem erros. O prompt chega como terceiro parâmetro
// (agente falso do Claude) ou em `pedido.prompt` (replays do Codex).
// Somente fixtures que representam stdout medido recebem a conferência.
export const ID_EVIDENCIA = 'aaaaaaaa-bbbb-4ccc-addd-eeeeeeeeeeee';
export const reciboSimulado = (prompt, inv) => {
  const m = /cd '([^\n]+?)' && node '[^\n]+?inspecionar-git\.mjs' quality --recibo '(\[[^'\n]*\])'(?: '([^'\n]+)')?/.exec(prompt);
  if (!m) return inv;
  const ordenar = v => Array.isArray(v) ? v.map(ordenar) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])])) : v;
  const { conferencia: anterior, ...conteudo } = inv;
  return { ...conteudo, conferencia: crc32Local(JSON.stringify([/ --pedido '([^']+)'/.exec(prompt)?.[1], m[1].replaceAll("'\"'\"'", "'").replace(/\\/g, '/').replace(/\/+$/, ''), [JSON.parse(m[2]), ...(m[3] ? [m[3]] : [])], ordenar(conteudo)])) };
};
export const inventarioDoPedido = prompt => {
  const achado = /inspecionar-git\.mjs' quality(?: --recibo)? '(\[[^'\n]*\])'/.exec(String(prompt ?? ''));
  const paths = achado ? JSON.parse(achado[1]) : [];
  return reciboSimulado(prompt, { files: paths.map(path => ({ path, lines: 12, bytes: 240, status: 'text' })), uninspected: [], errors: [] });
};
// 3.1.0: a fase Mutar (balanceado e máximo) pede `mutar:medir`. O default devolve a medição sem candidato
// (nao-medida, o run segue o desfecho que teria sem a fase), no formato do script e com a conferência
// CRC-32 da serialização canônica calculada na fixture.
const crc32Local = (texto) => { let c = 0xFFFFFFFF; for (let i = 0; i < texto.length; i++) { const u = texto.charCodeAt(i); for (const b of u < 256 ? [u] : [u & 0xFF, u >>> 8]) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } } return ((c ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, '0'); };
const medicaoSemCandidato = (prompt) => {
  const achado = /mutantes\.mjs'? medir '?([0-9a-fA-F]{40,64}|HEAD)'?/.exec(String(prompt ?? ''));
  const e = { amostrados: 0, base: achado ? achado[1] : 'HEAD', candidatos: 0, controle: { execucoes: [], ok: false }, linhasAcrescentadas: {}, mutantes: [], removida: true, testesDoProjeto: [], vinculosAlterados: [], worktreeIntacta: true };
  return { ...e, conferencia: crc32Local(JSON.stringify(e)) };
};
// 297: a validação prova cada comando do projeto, e quem revisa declara o que leu. O que o caso não tratou sai do próprio
// pedido: comando listado saiu 0 (1, se o caso o relata em falhas) e todo arquivo do inventário foi lido. Resposta que já
// traz o campo, mesmo vazio, segue como está; sem o pedido (default chamado por um override), nada é completado.
export function completarProvas(opts, prompt, resposta) {
  const campos = opts?.schema?.properties;
  if (!campos || typeof prompt !== 'string' || !resposta || typeof resposta !== 'object') return resposta;
  if (campos.validacoesExecutadas && !Object.hasOwn(resposta, 'validacoesExecutadas')) {
    const vermelhos = (Array.isArray(resposta.falhas) ? resposta.falhas : []).map(f => String(f?.comando));
    resposta = { ...resposta, validacoesExecutadas: [...prompt.matchAll(/^ {4}- `(.+)`$/gm)].map(([, comando]) => {
      const caiu = vermelhos.some(v => v.includes(comando));
      return { comando, exitCode: caiu ? 1 : 0, resumo: caiu ? 'falhou' : 'ok' };
    }) };
  }
  if (campos.arquivosLidos && !Object.hasOwn(resposta, 'arquivosLidos')) {
    const inventario = JSON.parse(/Inventário [^:\n]*: (\{.*\})\.$/m.exec(prompt)?.[1] ?? '{"files":[]}');
    resposta = { ...resposta, arquivosLidos: [...inventario.files.map(f => f.path), ...(inventario.omitidos?.nomes ?? [])] };
  }
  return resposta;
}
export const DEFAULTS = {
  'spec:ids': () => ({idEvidencia:ID_EVIDENCIA,quality:structuredClone(LEGACY_QUALITY),ok:true,ids:['C1'],erros:[],verificacoesComplementares:{},tipos:{C1:'reproducao'}}),
  'spec:validar': () => ({
    ok: true, pendenciasBloqueadoras: [], validacoesDaSpec: ['npm test'],
    criterios: [{ id: 'C1', texto: 'faz X' }],
    unidades: [{ id: 'U1', titulo: 'unidade 1', arquivos: 'src/a.js', criterios: ['C1'] }],
  }),
  'spec:inventario': (o, _c, prompt) => ({ qualityInventory: inventarioDoPedido(prompt ?? o?.prompt) }),
  'tdd:portao': () => ({ vermelhoConfirmado: true, testes: [repro('C1')] }),
  // Os executores Codex passam o pedido inteiro (com prompt) como primeiro argumento.
  'tdd:vermelho': (o, _c, p) => {
    const acrescimos = acrescimosDoPedido(p ?? o?.prompt);
    return { execucoes: idsDoSchema(o).map((t) => execucao(t, false)), hashesDosTestes: { [TESTE]: HASH_A }, alteracoes: ALTERACOES, ...(acrescimos ? { acrescimos } : {}) };
  },
  'tdd:inventario': (o, _c, prompt) => ({ qualityInventory: inventarioDoPedido(prompt ?? o?.prompt) }),
  'impl:': () => ({ status: 'concluida', resumo: 'ok', escada: [{ item: 'fn', degrau: 7, porque: 'nada reusável' }], arquivosTocados: ['src/a.js'] }),
  'consulta:': () => ({ decisao: 'use A', porque: 'mais simples' }),
  'impressao:': () => ({ impressao: IMP_C }),
  'validar:': (o, _c, p) => completarProvas(o, p ?? o?.prompt, { qualityExecutions: [], qualityInventory: structuredClone(LEGACY_INVENTORY), verde: true, falhas: [], execucoes: idsDoSchema(o).map((t) => execucao(t, true)), hashesDosTestes: { [TESTE]: HASH_A } }),
  // `linhasRemovidasAcumuladas` (3.0.3, required no schema da auditoria) só vai quando o schema do pedido o declara:
  // o bridge Codex recusa campo extra, então a fixture acompanha o schema em vez de adivinhá-lo.
  'ponytail:': (o, _c, p) => completarProvas(o, p ?? o?.prompt, { qualityReview: structuredClone(LEGACY_REVIEW), dependenciasNovas: [], duplicacoes: [], abstracoesUsoUnico: [], forasDeEscopo: [], linhasAdicionadasAcumuladas: 12, ...(o?.schema?.properties?.linhasRemovidasAcumuladas ? { linhasRemovidasAcumuladas: 0 } : {}) }),
  'rev:': (o, _c, p) => completarProvas(o, p ?? o?.prompt, { findings: [] }),
  'confirmar:': () => ({ real: false, porque: 'não reproduz' }),
  'mutar:medir:': (o, _c, prompt) => medicaoSemCandidato(prompt ?? o?.prompt),
};

// Acréscimos em teste da base (4.0.9): o portão pede `inspecionar-git.mjs acrescimos` na medição
// independente. Os casos que não tratam disso respondem sem o campo; este complemento devolve o que o
// script daria com todos os testes da SPEC novos (fora da base), lendo paths e base do próprio comando
// do pedido. Resposta que já traz `acrescimos` (mesmo inválido) segue como está.
export function acrescimosDoPedido(prompt, naBase = {}) {
  // Argumentos em aspas simples do shell, com a aspa interna escrita como '"'"'.
  const arg = `('(?:[^'\\n]|'"'"')*')`;
  const achado = typeof prompt === 'string' ? new RegExp(`inspecionar-git\\.mjs' acrescimos ${arg} ${arg}`).exec(prompt) : null;
  if (!achado) return null;
  const desfazer = q => q.slice(1, -1).replaceAll(`'"'"'`, `'`);
  const [paths, base] = [JSON.parse(desfazer(achado[1])), desfazer(achado[2])];
  const sha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(base) ? base : SHA_ORIGEM_FIXTURE;
  return { comparadoCom: base, sha, arquivos: [...paths].sort().map(path => itemDeAcrescimo(path, sha, naBase[path])) };
}
export function itemDeAcrescimo(path, sha, { naBase = false, removidas = 0, primeiraAusente = null, acrescentadas = 0, marcas = [] } = {}) {
  return { path, naBase, removidas, primeiraAusente, acrescentadas, marcas, conferencia: crc32DoScript(JSON.stringify([path, sha, naBase, removidas, primeiraAusente, acrescentadas, marcas])) };
}
export function completarAcrescimos(label, prompt, resposta) {
  if (label !== 'tdd:vermelho' || !resposta || typeof resposta !== 'object' || Object.hasOwn(resposta, 'acrescimos')) return resposta;
  const medida = acrescimosDoPedido(prompt);
  if (medida) resposta.acrescimos = medida;
  return resposta;
}
