import { nomeQualificado, normalizar } from './ambiente.mjs';

// O Claude Code entrega até 30 mil caracteres da saída de um comando. Acima disso, mostra só o começo.
const TETO = 28_000;
const dica = 'Para itens completos, use --filtro TERMO ou rode sem --resumo com a saída em um arquivo.';

function cortar(valor, itens, letras, naLista = itens) {
  if (typeof valor === 'string') return valor.length > letras ? valor.slice(0, letras - 1) + '…' : valor;
  if (Array.isArray(valor)) {
    const maioresPrimeiro = valor.some(x => typeof x?.bytes === 'number') ? valor.toSorted((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0)) : valor;
    const mostrados = maioresPrimeiro.slice(0, naLista).map(x => cortar(x, itens, letras));
    return valor.length > naLista ? [...mostrados, { omitidos: valor.length - naLista }] : mostrados;
  }
  if (!valor || typeof valor !== 'object') return valor;
  return Object.fromEntries(Object.entries(valor).filter(([, x]) => x !== undefined).map(([c, x]) => [c, cortar(x, itens, letras, c === 'projetos' ? naLista : itens)]));
}

// Um item curto por linha, para caber mais e ainda permitir busca por linha.
function imprimir(valor, recuo = '') {
  const linha = JSON.stringify(valor);
  if (!valor || typeof valor !== 'object' || linha.length <= 400) return linha;
  const lista = Array.isArray(valor), dentro = recuo + ' ';
  const partes = lista ? valor.map(x => imprimir(x, dentro)) : Object.entries(valor).map(([c, x]) => JSON.stringify(c) + ': ' + imprimir(x, dentro));
  return `${lista ? '[' : '{'}\n${dentro}${partes.join(',\n' + dentro)}\n${recuo}${lista ? ']' : '}'}`;
}

function ajustar(valor, tentativas) {
  let texto;
  for (const tentativa of tentativas) {
    texto = imprimir(cortar(valor, ...tentativa));
    if (texto.length <= TETO) break;
  }
  return texto;
}

const relevancia = ['encobre', 'conteúdo diferente', 'conteúdo idêntico', 'mesmo arquivo', 'versões em cache'];
const posicao = ({ tipo }) => relevancia.findIndex(r => tipo.includes(r));

function condensarAmbiente(dados) {
  const { raiz, raizProjeto, sobreposicoes, limites, pedidos, plugins, skills, comandos, agentes, espaco, reversao, papeis, pastas, ...resto } = dados;
  const contagens = {}, sobreposicoesPorTipo = {};
  for (const [campo, itens] of Object.entries({ skills, comandos, agentes })) {
    for (const { runtime, origem } of itens) ((contagens[runtime] ??= {})[origem] ??= { skills: 0, comandos: 0, agentes: 0 })[campo]++;
  }
  for (const { tipo } of sobreposicoes) sobreposicoesPorTipo[tipo] = (sobreposicoesPorTipo[tipo] ?? 0) + 1;
  return { raiz, raizProjeto, contagens, sobreposicoesPorTipo, sobreposicoes: sobreposicoes.toSorted((a, b) => posicao(a) - posicao(b)), limites,
    pedidos: pedidos?.map(p => ({ pedido: p.pedido, total: p.correspondencias.length,
      correspondencias: p.correspondencias.map(s => ({ tipo: s.tipo, runtime: s.runtime, nome: nomeQualificado(s), gatilhoPorDescricao: s.gatilhoPorDescricao, caminho: s.caminho })),
      sobreposicoes: p.sobreposicoes.map(({ runtime, nomes }) => ({ runtime, nomes })) })),
    ...resto, plugins: plugins.map(p => [p.runtime, p.id, p.versao, p.estado].filter(Boolean).join(' · ')),
    // Os limites do inventário já saem em `limites`.
    espaco: espaco && { ...espaco, limitesInventario: espaco.limitesInventario?.length } };
}

function condensarRepositorio({ branches, ...repo }) {
  if (!branches) return repo;
  const nomes = estado => branches.filter(b => b.integradaNaBaseLocal === estado).map(b => b.nome);
  return { ...repo, branches: { total: branches.length, integradas: nomes(true), pendentes: nomes(false), semComparacao: nomes(null) } };
}

export function resumir(resultado) {
  const { projetos, repositorios } = resultado;
  const base = resultado.skills ? condensarAmbiente(resultado) : { ...resultado,
    ...(projetos && { projetos: projetos.map(condensarAmbiente) }), ...(repositorios && { repositorios: repositorios.map(condensarRepositorio) }) };
  // Cada --root vira um projeto. As listas de dentro encurtam antes de algum projeto sair.
  const etapas = [80, 40, 20, 10, 5, 2, 0];
  return ajustar({ ...base, dica }, [...etapas.map(itens => [itens, 400, Infinity]), ...etapas.map(n => [0, 400, n])]);
}

export function filtrar(resultado, termos) {
  const alvos = termos.map(normalizar), achados = new Map();
  (function buscar(valor) {
    if (!valor || typeof valor !== 'object') return;
    const textos = Array.isArray(valor) ? [] : Object.values(valor).filter(x => typeof x === 'string').map(normalizar);
    const inteiro = valor === resultado || resultado.projetos?.includes(valor);
    if (!inteiro && alvos.some(a => textos.some(x => x.includes(a)))) achados.set(JSON.stringify(valor), valor);
    else Object.values(valor).forEach(buscar);
  })(resultado);
  const itens = [...achados.values()];
  return ajustar({ filtro: termos, total: itens.length, itens }, [[80, 4_000], [40, 4_000], [20, 4_000], [10, 4_000], [5, 4_000], [2, 4_000], [2, 400], [0, 400]]);
}
