#!/usr/bin/env node
// analisar-produto: algum eixo do perfil do negócio explica a venda? Cálculo determinístico, Node puro, sem dependência.
// Uso: node analisar-produto.mjs --entrada <entrada.json> --saida <dir>
// Contrato de entrada/saída e fórmulas: references/contrato.md. Grava analise-produto.md e .csv; stdout = JSON.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Constantes estatísticas fixas (documentadas no SKILL): alfa 0,05 bicaudal, poder 80%.
const ALFA = 0.05;
const Z_ALFA_2 = 1.959964; // quantil normal para alfa 0,05 bicaudal
const Z_PODER = 0.841621; // quantil normal para poder 80%

// Limiares de vitrine, junção, lacunas e re-estética: parâmetros nomeados, sobrescrevíveis em entrada.parametros.
const PARAMETROS_PADRAO = {
  fatiaAlta: 0.15, // fatia de impressões a partir da qual o item "domina" a vitrine
  fatiaBaixa: 0.03, // fatia de impressões até a qual o item está "escondido"
  razaoConversaoBaixa: 0.7, // taxa do item / taxa média: abaixo disso converte pouco
  razaoConversaoAlta: 1.3, // taxa do item / taxa média: acima disso converte muito
  minViewsSinal: 200, // views mínimas para um item receber sinal (evita taxa de amostra minúscula)
  jaccardMinimo: 0.5, // similaridade mínima de tokens na junção de nomes
  lacunaMaxItens: 1, // célula do catálogo (um valor por eixo) com até N itens = lacuna de portfólio
  razaoCliqueAlta: 1.3, // CTR do item / CTR médio: acima disso chama clique (re-estética)
  razaoCompraBaixa: 0.7, // taxa de compra do item / média: abaixo disso vende pouco (re-estética)
};

// Teto de linhas de lacuna emitidas (relatório e JSON): o excedente é contado e avisado, nunca silenciado.
const MAX_LACUNAS_EMITIDAS = 500;

// Formato do nome de eixo e nomes reservados (colunas fixas do CSV: o eixo com o mesmo nome deixaria a coluna
// ambígua). A lista vive em references/eixos.json, lida também pelo verificar_workspace.py: preflight e script
// aplicam a mesma regra à mesma entrada.
const { formato: FORMATO_EIXO, reservados: COLUNAS_FIXAS } = JSON.parse(readFileSync(new URL('../../../references/eixos.json', import.meta.url), 'utf8'));
const NOME_DE_EIXO = new RegExp(FORMATO_EIXO);
const CHAVES_DA_ENTRADA = ['periodo', 'vendas_internas_excluidas', 'eixos', 'itens', 'catalogo', 'excecoes', 'conjuntos', 'parametros'];

// Guard de PII: varre SÓ valores string já decodificados (escapes \uXXXX não escondem nada), após NFKC,
// sem caracteres invisíveis e com [at]/(at)/[dot] desofuscados. Falso positivo aceito (renomear o item).
const INVISIVEIS = /[­​-‍⁠﻿]/g;
const normalizarPII = (s) => s.normalize('NFKC').replace(INVISIVEIS, '')
  .replace(/\s*[[(]\s*(?:at|arroba)\s*[\])]\s*/gi, '@').replace(/\s*[[(]\s*(?:dot|ponto)\s*[\])]\s*/gi, '.');
function cpfValido(d) {
  if (/^(\d)\1{10}$/.test(d)) return false;
  for (const n of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    if ((soma * 10) % 11 % 10 !== Number(d[n])) return false;
  }
  return true;
}
const SEM_DIGITO_ANTES = '(?<!\\d)(?<!\\d[.,])'; // não começa no meio de número nem na fração de um decimal
const PII = [
  ['e-mail', (t) => /[\w.+-]+@[\w-]+\.[\w.-]+/.test(t)],
  ['CPF', (t) => /(?<!\d)\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)/.test(t) || [...t.matchAll(new RegExp(`${SEM_DIGITO_ANTES}\\d{11}(?!\\d)`, 'g'))].some((m) => cpfValido(m[0]))],
  ['telefone', (t) => new RegExp(`${SEM_DIGITO_ANTES}(?:\\+?55[ \\t-]?)?\\(?[1-9]\\d\\)?[ \\t-]?9?\\d{4}[ \\t-]?\\d{4}(?!\\d)`).test(t)],
  ['endereço', (t) => /(?<![\p{L}\p{N}])(?:r|av|rua|avenida|travessa|alameda|estrada|rodovia|pra[cç]a)\.?[ \t]+[^\n]{1,60}?[,\s]\s*\d+/iu.test(t)],
];
const tipoPII = (texto) => { const t = normalizarPII(texto); return PII.find(([, teste]) => teste(t))?.[0] ?? null; };
function* strings(v, caminho = '') { // [caminho, valor] das strings e dos nomes de campo; no caminho, chave fora de \w{1,40} vira "?" (também pode ser PII)
  if (typeof v === 'string') yield [caminho, v];
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const kk = /^\w{1,40}$/.test(k) ? k : '?';
      if (!Array.isArray(v)) yield [`${caminho || 'entrada'} (no nome de um campo)`, k];
      yield* strings(x, Array.isArray(v) ? `${caminho}[${k}]` : caminho ? `${caminho}.${kk}` : kk);
    }
  }
}
const COMO_PROCEDER = 'Renomeie o item/campo (ou agregue antes de chamar o script) e rode de novo.';
const recusarPIIEntrada = (e) => {
  for (const [caminho, valor] of strings(e)) {
    const tipo = tipoPII(valor);
    if (tipo) falhar(`entrada recusada: padrão de ${tipo} (PII) no campo ${caminho}. ${COMO_PROCEDER}`);
  }
};
const recusarPIISaida = (partes) => { // partes: [rótulo, texto]; texto de md/csv ou valores string do stdout
  for (const [rotulo, texto] of partes) {
    const tipo = tipoPII(texto);
    if (tipo) falhar(`saída bloqueada: padrão de ${tipo} (PII) em ${rotulo}. ${COMO_PROCEDER}`);
  }
};
const falhar = (msg, codigo = 1) => { process.stderr.write(`analisar-produto: ${msg}\n`); process.exit(codigo); };

// ── estatística ──────────────────────────────────────────────────────────────
function erfc(x) { // Numerical Recipes erfcc, erro relativo < 1,2e-7
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806
    + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}

function comparar(escopo, a, b, A, B) {
  if (A.views <= 0 || B.views <= 0 || A.compras === null || B.compras === null) return null;
  if (A.compras > A.views || B.compras > B.views) { // taxa > 100%: GA4 conta unidades; não há teste válido
    return { escopo, a, b, viewsA: A.views, viewsB: B.views, comprasA: A.compras, comprasB: B.compras, taxaA: A.compras / A.views, taxaB: B.compras / B.views, z: 0, p: 1, nMinimo: null, semPoder: false, rotulo: 'dados inconsistentes (compras > views)' };
  }
  const p1 = A.compras / A.views, p2 = B.compras / B.views;
  const pool = (A.compras + B.compras) / (A.views + B.views);
  const se = Math.sqrt(pool * (1 - pool) * (1 / A.views + 1 / B.views));
  const z = se > 0 ? (p1 - p2) / se : 0;
  const p = Math.min(1, erfc(Math.abs(z) / Math.SQRT2));
  const d = Math.abs(p1 - p2);
  const pm = (p1 + p2) / 2;
  const nMinimo = d > 0
    ? (Z_ALFA_2 * Math.sqrt(2 * pm * (1 - pm)) + Z_PODER * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (d * d)
    : null;
  const semPoder = nMinimo !== null && Math.min(A.views, B.views) < nMinimo;
  const rotulo = p < ALFA ? (semPoder ? 'sem poder para afirmar' : 'comprovado') : 'não comprovado';
  return { escopo, a, b, viewsA: A.views, viewsB: B.views, comprasA: A.compras, comprasB: B.compras, taxaA: p1, taxaB: p2, z, p, nMinimo, semPoder, rotulo };
}

// ── junção de nomes ──────────────────────────────────────────────────────────
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = (s) => new Set(norm(s).split(' ').filter(Boolean));
function jaccard(x, y) {
  let inter = 0;
  for (const t of x) if (y.has(t)) inter++;
  return inter / (x.size + y.size - inter);
}

// ── entrada ──────────────────────────────────────────────────────────────────
function lerEntrada(argv) {
  const arg = (nome) => { const i = argv.indexOf(nome); return i >= 0 ? argv[i + 1] : undefined; };
  const entrada = arg('--entrada'), saida = arg('--saida');
  if (!entrada || !saida) falhar('uso: analisar-produto.mjs --entrada <entrada.json> --saida <dir>', 2);
  let bruto;
  try { bruto = readFileSync(entrada, 'utf8'); } catch (e) { falhar(`não consegui ler a entrada: ${e.message}`); }
  let e;
  try { e = JSON.parse(bruto); } catch { falhar('entrada não é JSON válido'); } // sem eco: a mensagem do parser cita trecho da entrada
  recusarPIIEntrada(e);
  return { e, saida };
}

function validar(e) {
  if (!e || typeof e !== 'object') falhar('entrada deve ser um objeto JSON');
  // chave desconhecida (um campo da versão anterior ao lado do novo) não passa calada
  for (const k of Object.keys(e)) if (!CHAVES_DA_ENTRADA.includes(k)) falhar(`campo desconhecido na entrada: "${k}" (aceitos: ${CHAVES_DA_ENTRADA.join(', ')})`);
  if (typeof e.periodo !== 'string' || !e.periodo) falhar('campo "periodo" (string) obrigatório');
  if (typeof e.vendas_internas_excluidas !== 'number' || !Number.isFinite(e.vendas_internas_excluidas) || e.vendas_internas_excluidas < 0) falhar('campo "vendas_internas_excluidas" deve ser um número >= 0 (contagem, nunca dados de pessoas)');
  if (!Array.isArray(e.itens)) falhar('campo "itens" deve ser um array');
  if (!Array.isArray(e.eixos) || e.eixos.length === 0 || e.eixos.some((x) => typeof x !== 'string' || !x)) falhar('campo "eixos" deve ser uma lista não vazia de nomes de eixo (strings), a do perfil do negócio');
  for (const x of e.eixos) if (!NOME_DE_EIXO.test(x)) falhar(`campo "eixos": nome de eixo inválido ${JSON.stringify(x)} (formato ${FORMATO_EIXO}: sem vírgula, quebra de linha, espaço nem maiúscula)`);
  if (new Set(e.eixos).size !== e.eixos.length) falhar('campo "eixos" tem eixo duplicado');
  for (const x of e.eixos) if (COLUNAS_FIXAS.includes(x)) falhar(`campo "eixos": o eixo "${x}" colide com uma coluna fixa do CSV`);
  if (!Array.isArray(e.catalogo) || e.catalogo.length === 0) falhar('campo "catalogo" deve ser um array não vazio (os valores dos eixos vêm só do catálogo)');
  const vistos = new Set();
  for (const c of e.catalogo) {
    if (typeof c?.item !== 'string' || !c.item) falhar('catalogo: linha sem "item"');
    if (!c.eixos || typeof c.eixos !== 'object' || Array.isArray(c.eixos)) falhar(`catalogo: item "${c.item}" sem o mapa "eixos"`);
    for (const k of Object.keys(c.eixos)) if (!e.eixos.includes(k)) falhar(`catalogo: o eixo "${k}" do item "${c.item}" não está na lista "eixos" do perfil`);
    for (const k of e.eixos) if (typeof c.eixos[k] !== 'string' || !c.eixos[k]) falhar(`catalogo: item "${c.item}" sem valor para o eixo "${k}"`);
    if (vistos.has(norm(c.item))) falhar(`catalogo: item duplicado "${c.item}"`);
    vistos.add(norm(c.item));
  }
  if (e.excecoes != null && !Array.isArray(e.excecoes)) falhar('campo "excecoes" deve ser um array de { de, para }');
  for (const x of e.excecoes ?? []) {
    if (typeof x?.de !== 'string' || !vistos.has(norm(x?.para ?? ''))) falhar(`excecoes: "para" precisa ser um item do catálogo (${JSON.stringify(x)})`);
  }
  const CAMPOS = ['meta_impressoes', 'meta_cliques', 'ga4_views', 'ga4_compras'];
  for (const l of e.itens) {
    if (typeof l?.item !== 'string' || !l.item) falhar('itens: linha sem "item"');
    // nome de campo errado some da conta sem erro; só o `eixos` da linha segue ignorado
    for (const k of Object.keys(l)) if (!['item', 'eixos', ...CAMPOS].includes(k)) falhar(`itens: campo desconhecido "${k}" em "${l.item}" (aceitos: ${CAMPOS.join(', ')})`);
    if (!CAMPOS.some((k) => l[k] != null)) falhar(`itens: linha sem dados de nenhuma fonte ("${l.item}")`);
    for (const k of CAMPOS) if (l[k] != null && (typeof l[k] !== 'number' || !Number.isFinite(l[k]) || l[k] < 0)) falhar(`itens: "${k}" inválido em "${l.item}"`);
    // funil coerente por fonte: taxa > 100% quebra nMinimo (raiz negativa) e o ajuste por estratos
    for (const [num, den] of [['ga4_compras', 'ga4_views'], ['meta_cliques', 'meta_impressoes']]) {
      if (l[num] != null && l[den] == null) falhar(`itens: "${num}" sem "${den}" em "${l.item}"`);
      if (l[num] != null && l[num] > l[den]) falhar(`itens: "${num}" (${l[num]}) maior que "${den}" (${l[den]}) em "${l.item}"`);
    }
  }
  if (e.conjuntos != null) {
    if (!Array.isArray(e.conjuntos)) falhar('campo "conjuntos" deve ser um array de { conjunto, status, itens }');
    e.conjuntos.forEach((c, i) => {
      if (!c || typeof c !== 'object' || Array.isArray(c)) falhar(`conjuntos[${i}] deve ser um objeto { conjunto, status, itens }`);
      if (typeof c.conjunto !== 'string' || !c.conjunto.trim()) falhar(`conjuntos[${i}]: "conjunto" deve ser uma string não vazia`);
      if (c.status != null && typeof c.status !== 'string') falhar(`conjuntos[${i}]: "status" deve ser uma string`);
      if (!Array.isArray(c.itens) || c.itens.some((x) => typeof x !== 'string')) falhar(`conjuntos[${i}]: "itens" deve ser um array de strings`);
    });
  }
  const parametros = { ...PARAMETROS_PADRAO };
  if (e.parametros != null && (typeof e.parametros !== 'object' || Array.isArray(e.parametros))) falhar('campo "parametros" deve ser um objeto');
  for (const [k, v] of Object.entries(e.parametros ?? {})) {
    if (!Object.hasOwn(PARAMETROS_PADRAO, k) || typeof v !== 'number' || !Number.isFinite(v)) falhar(`parametros: "${k}" desconhecido ou não numérico`);
    parametros[k] = v;
  }
  return parametros;
}

// ── análise ──────────────────────────────────────────────────────────────────
// Visita sem compra informada não é venda zero: o total fica desconhecido em qualquer ordem, como nos cliques.
function somarGa4(s, l) {
  s.views += l.ga4_views ?? 0;
  if (l.ga4_views > 0 && l.ga4_compras == null) s.compras = null;
  else if (s.compras !== null) s.compras += l.ga4_compras ?? 0;
}

function juntar(e, parametros) {
  const porNorm = new Map(e.catalogo.map((c) => [norm(c.item), c]));
  const excecoes = new Map((e.excecoes ?? []).map((x) => [norm(x.de), porNorm.get(norm(x.para))]));
  const catTokens = e.catalogo.map((c) => [c, tokens(c.item)]);
  const casar = (nome) => { // { alvo, aprox, jaccard } | null; aprox = nem exato nem exceção
    const n = norm(nome);
    if (excecoes.has(n)) return { alvo: excecoes.get(n), aprox: false };
    if (porNorm.has(n)) return { alvo: porNorm.get(n), aprox: false };
    const t = tokens(nome);
    let melhor = [], max = 0;
    for (const [c, tc] of catTokens) {
      const j = jaccard(t, tc);
      if (j > max) { max = j; melhor = [c]; } else if (j === max && j > 0) melhor.push(c);
    }
    return max >= parametros.jaccardMinimo && melhor.length === 1 ? { alvo: melhor[0], aprox: true, jaccard: max } : null;
  };
  const soma = new Map(e.catalogo.map((c) => [c.item, { impressoes: null, cliques: 0, ga4: false, views: 0, compras: 0 }]));
  const naoCasou = [];
  let foraMeta = false; // anúncio com impressão que não casou: a vitrine ficou incompleta
  let foraGa4 = null; // { nomes, views, compras } do GA4 que não casaram: podem ser de qualquer item do catálogo
  const aprox = new Map(); // `${norm}|${alvo}` -> { de, para, jaccard }
  const nomesPorAlvo = new Map(); // `${fonte}|${alvo}` -> Map(norm -> nome cru)
  const grafiasPorAlvo = new Map(); // alvo -> Map(norm -> { nome, aprox })
  for (const l of e.itens) {
    const m = casar(l.item);
    const fontes = [(l.meta_impressoes != null || l.meta_cliques != null) && 'meta', (l.ga4_views != null || l.ga4_compras != null) && 'ga4'].filter(Boolean);
    if (!m) {
      for (const fonte of fontes) naoCasou.push({ item: l.item, fonte });
      // sem impressão ou sem visita nada ficou de fora: o nome só aparece na junção
      foraMeta ||= l.meta_impressoes > 0;
      if (l.ga4_views > 0) {
        foraGa4 ??= { nomes: new Set(), views: 0, compras: 0 };
        foraGa4.nomes.add(norm(l.item));
        somarGa4(foraGa4, l);
      }
      continue;
    }
    const { alvo } = m, n = norm(l.item);
    const s = soma.get(alvo.item);
    if (l.meta_impressoes != null) {
      s.impressoes = (s.impressoes ?? 0) + l.meta_impressoes;
      // Um subtotal sem cliques medidos invalida o agregado em qualquer ordem.
      if (l.meta_impressoes > 0 && l.meta_cliques == null) s.cliques = null;
      else if (s.cliques !== null) s.cliques += l.meta_cliques ?? 0;
    }
    somarGa4(s, l);
    s.ga4 ||= fontes.includes('ga4');
    if (m.aprox) aprox.set(`${n}|${alvo.item}`, { de: l.item, para: alvo.item, jaccard: m.jaccard });
    if (!grafiasPorAlvo.has(alvo.item)) grafiasPorAlvo.set(alvo.item, new Map());
    grafiasPorAlvo.get(alvo.item).set(n, { nome: l.item, aprox: m.aprox });
    for (const fonte of fontes) {
      const k = `${fonte}|${alvo.item}`;
      if (!nomesPorAlvo.has(k)) nomesPorAlvo.set(k, new Map());
      nomesPorAlvo.get(k).set(n, l.item);
    }
  }
  // Item com anúncio e nenhuma linha do GA4: faltou o dado, não é visita zero.
  for (const s of soma.values()) if (s.impressoes > 0 && !s.ga4) s.compras = null;
  const col = new Map(); // auditoria de colisões
  const marca = (alvo, nomes) => { if (!col.has(alvo)) col.set(alvo, new Set()); for (const n of nomes) col.get(alvo).add(n); };
  for (const [k, nomes] of nomesPorAlvo) { // >1 nome distinto na MESMA fonte
    if (nomes.size >= 2) marca(k.slice(k.indexOf('|') + 1), nomes.values());
  }
  for (const [alvo, grafias] of grafiasPorAlvo) { // duas grafias APROXIMADAS (mesmo de fontes diferentes) com tokens diferentes: variante v1/v2/neon
    const ap = [...grafias].filter(([, g]) => g.aprox);
    const difere = ap.some(([n1], i) => ap.slice(i + 1).some(([n2]) => [...tokens(n1)].sort().join(' ') !== [...tokens(n2)].sort().join(' ')));
    if (difere) marca(alvo, ap.map(([, g]) => g.nome));
  }
  const colisoes = [...col].map(([alvo, o]) => ({ alvo, origens: [...o] }));
  return { soma, juncao: { naoCasou, colisoes, aproximados: [...aprox.values()] }, foraMeta, foraGa4: foraGa4 && { ...foraGa4, nomes: foraGa4.nomes.size } };
}

const somar = (itens) => itens.reduce((t, i) => ({ views: t.views + i.views, compras: t.compras === null || i.compras === null ? null : t.compras + i.compras }), { views: 0, compras: 0 });

// Controle de confusão por Cochran-Mantel-Haenszel nos estratos que os dois grupos compartilham
// (`dim` = os demais eixos do perfil, cada estrato é uma combinação dos valores deles):
// - sem estrato compartilhado: grupo e demais eixos são inseparáveis nesse dado (nada a controlar);
// - o total só fica afirmado se o efeito ajustado for significativo E no MESMO sentido do total:
//   ajustado não significativo = o estrato explica o total (inversão de Simpson); ajustado significativo
//   em sentido oposto = não comprovado após o ajuste. Estrato isolado sem poder NÃO é confusão.
function ajustarPorEstratos(dentro, total, dim) {
  const inseparavel = { confundida: false, inseparavel: true, pAjustado: null, motivo: null, dim };
  if (dentro.length === 0) return inseparavel;
  let dif = 0, variancia = 0;
  for (const c of dentro) {
    const nA = c.viewsA, nB = c.viewsB, n = nA + nB, m1 = c.comprasA + c.comprasB;
    if (n < 2) continue;
    dif += c.comprasA - (nA * m1) / n; // > 0: A converte mais que B dentro dos estratos
    variancia += (nA * nB * m1 * (n - m1)) / (n * n * (n - 1));
  }
  if (variancia <= 0) return inseparavel;
  const pAjustado = Math.min(1, erfc(Math.abs(dif) / Math.sqrt(variancia) / Math.SQRT2));
  const oposto = Math.sign(dif) !== Math.sign(total.taxaA - total.taxaB);
  const motivo = pAjustado >= ALFA ? 'estrato-explica-total' : oposto ? 'efeito-oposto' : null;
  return { confundida: motivo !== null, inseparavel: false, pAjustado, motivo, dim };
}

function analisar(e, parametros) {
  const { soma, juncao, foraMeta: anunciosIncompletos, foraGa4 } = juntar(e, parametros);
  const eixos = e.eixos;
  const linhas = e.catalogo.map((c) => ({ ...c, ...soma.get(c.item) }));
  const valoresDe = Object.fromEntries(eixos.map((x) => [x, [...new Set(linhas.map((l) => l.eixos[x]))].sort()]));
  const comparacoes = [];
  const pares = (xs, fn) => { for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) fn(xs[i], xs[j]); };
  const grupo = (f) => somar(linhas.filter(f));
  const empurra = (c, eixo) => { if (c) { c.eixo = eixo; comparacoes.push(c); } return c; };
  // Cada eixo é comparado entre os seus valores e controlado pelos demais: um estrato é uma combinação de valores deles.
  eixos.forEach((eixo, posicao) => {
    const outros = eixos.filter((x) => x !== eixo);
    const estratos = [...new Map(linhas.map((l) => { const v = outros.map((x) => l.eixos[x]); return [v.join('\u0001'), v]; }))]
      .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([, v]) => v);
    const doEstrato = (v) => (l) => outros.every((x, i) => l.eixos[x] === v[i]);
    pares(valoresDe[eixo], (a, b) => {
      const ga = (l) => l.eixos[eixo] === a, gb = (l) => l.eixos[eixo] === b;
      const t = empurra(comparar('total', a, b, grupo(ga), grupo(gb)), eixo);
      const dentro = outros.length === 0 ? [] : estratos.map((v) => {
        const no = doEstrato(v);
        const c = comparar(outros.map((x, i) => `${x}:${v[i]}`).join(','), a, b, grupo((l) => ga(l) && no(l)), grupo((l) => gb(l) && no(l)));
        // ponytail: só o primeiro eixo lista os estratos na saída (o golden de dois eixos de antes não os listava
        // no segundo); todos entram no ajuste. Upgrade: listar os de todos os eixos e atualizar o golden.
        return posicao === 0 ? empurra(c, eixo) : c;
      }).filter(Boolean);
      if (t && t.rotulo === 'comprovado' && outros.length > 0) Object.assign(t, ajustarPorEstratos(dentro, t, outros.join(' + ')));
    });
  });

  const totImp = linhas.reduce((t, l) => t + (l.impressoes ?? 0), 0);
  const cliquesAusentes = linhas.filter(l => l.cliques === null).map(l => l.item);
  const totCli = cliquesAusentes.length ? null : linhas.reduce((t, l) => t + l.cliques, 0);
  // Compra ausente ou perdida na junção: a média e o "resto" de TODOS os itens dependem do número que falta.
  const comprasAusentes = linhas.filter(l => l.compras === null).map(l => l.item);
  const comprasIncompletas = comprasAusentes.length > 0 || foraGa4 !== null;
  // Sem anúncio e sem linha do GA4: item parado é comum e não suspende nada, mas a média não o inclui.
  const semLinhaGa4 = linhas.filter(l => !l.ga4 && l.compras !== null).map(l => l.item);
  const tot = somar(linhas);
  const media = comprasIncompletas ? null : tot.views > 0 ? tot.compras / tot.views : 0;
  const ctrMedio = totImp > 0 && totCli !== null ? totCli / totImp : null;
  const vitrine = linhas.map((l) => {
    const fatia = !anunciosIncompletos && l.impressoes !== null && totImp > 0 ? l.impressoes / totImp : null;
    const taxaCompra = l.views > 0 && l.compras !== null ? l.compras / l.views : null;
    const razao = taxaCompra !== null && taxaCompra <= 1 && media > 0 ? taxaCompra / media : null; // média null: nenhum sinal nem bloco
    let sinal = '';
    if (fatia !== null && razao !== null && l.views >= parametros.minViewsSinal) {
      if (fatia >= parametros.fatiaAlta && razao <= parametros.razaoConversaoBaixa) sinal = 'fatia-alta-conversao-baixa';
      else if (fatia <= parametros.fatiaBaixa && razao >= parametros.razaoConversaoAlta) sinal = 'fatia-baixa-conversao-alta';
    }
    const candidato = sinal === 'fatia-alta-conversao-baixa' ? 'rever'
      : sinal === 'fatia-baixa-conversao-alta' ? 'investir'
      : razao !== null && l.views >= parametros.minViewsSinal && razao >= parametros.razaoConversaoAlta ? 'produzir' : '';
    // ação só com evidência: item vs resto, p < 0,05 COM poder (mesma regra do rótulo "comprovado")
    const teste = !comprasIncompletas && taxaCompra !== null && taxaCompra <= 1 ? comparar('item', l.item, 'resto', { views: l.views, compras: l.compras }, { views: tot.views - l.views, compras: tot.compras - l.compras }) : null;
    const evidencia = teste ? teste.rotulo : null;
    const bloco = evidencia === 'comprovado' ? candidato : '';
    // re-estética (bom clique, compra fraca): CTR >= razaoCliqueAlta x o médio e compra <= razaoCompraBaixa x a média,
    // com minViewsSinal views. comprovada só com clique MAIOR e compra MENOR que o resto, cada um com p < 0,05 e poder
    // (o mesmo teste de duas proporções; no clique, impressões fazem o papel de views e cliques o de compras).
    const ctr = l.impressoes > 0 && l.cliques !== null ? l.cliques / l.impressoes : null;
    const razaoClique = ctr !== null && ctrMedio > 0 ? ctr / ctrMedio : null;
    let reestetica = null;
    if (!anunciosIncompletos && razaoClique !== null && razao !== null && l.views >= parametros.minViewsSinal
      && razaoClique >= parametros.razaoCliqueAlta && razao <= parametros.razaoCompraBaixa) {
      const clique = comparar('clique', l.item, 'resto', { views: l.impressoes, compras: l.cliques }, { views: totImp - l.impressoes, compras: totCli - l.cliques });
      const comprovada = clique?.rotulo === 'comprovado' && clique.taxaA > clique.taxaB && evidencia === 'comprovado' && teste.taxaA < teste.taxaB;
      reestetica = { item: l.item, eixos: l.eixos, ctr, razaoClique, taxaCompra, razaoCompra: razao,
        evidenciaClique: clique ? clique.rotulo : null, pClique: clique ? clique.p : null, evidenciaCompra: evidencia, pCompra: teste ? teste.p : null, comprovada };
    }
    return { item: l.item, eixos: l.eixos, impressoes: l.impressoes, cliques: l.impressoes === null ? null : l.cliques, views: l.ga4 ? l.views : null, compras: l.ga4 ? l.compras : null, fatia, taxaCompra, sinal, bloco, candidato, evidencia, pEvidencia: teste ? teste.p : null, reestetica };
  });
  // lacunas de portfólio: célula do CATÁLOGO (contagem de itens, não de venda) com até lacunaMaxItens.
  // Com 1 ou 2 eixos a célula tem um valor por eixo. Com 3 ou mais, o produto cartesiano explodia (4 eixos de
  // 30 valores = 810 mil células): a célula passa a ser um PAR de eixos (um valor em cada), para cada par na
  // ordem do perfil. Com 2 eixos o resultado é idêntico ao de antes. Os valores já vêm ordenados: o sort
  // estável por contagem desempata pela ordem dos pares e dos valores. A lista emitida tem teto: o excedente
  // é contado em lacunasOmitidas e avisado no relatório.
  const gruposDeEixos = eixos.length <= 2 ? [eixos] : eixos.flatMap((x, i) => eixos.slice(i + 1).map((y) => [x, y]));
  const todasLacunas = gruposDeEixos.flatMap((grupo) => {
    const celulas = grupo.reduce((acc, x) => acc.flatMap((c) => valoresDe[x].map((v) => ({ ...c, [x]: v }))), [{}]);
    return celulas.map((celula) => ({ celula, itens: linhas.filter((l) => grupo.every((x) => l.eixos[x] === celula[x])).length }))
      .filter((c) => c.itens <= parametros.lacunaMaxItens);
  }).sort((x, y) => x.itens - y.itens);
  const lacunas = todasLacunas.slice(0, MAX_LACUNAS_EMITIDAS);
  const lacunasOmitidas = todasLacunas.length - lacunas.length;
  return { comparacoes, juncao, anunciosIncompletos, foraGa4, semLinhaGa4, vitrine, media, ctrMedio, cliquesAusentes, comprasAusentes, comprasIncompletas, lacunas, lacunasOmitidas, gruposDeEixos, reestetica: vitrine.map((v) => v.reestetica).filter(Boolean) };
}

// Sugestão de conjunto (Fase 1: SÓ sugestão; nada é criado). Casa o nome do conjunto com o catálogo pela
// mesma `norm` da junção, igualdade exata. "Com evidência" = os itens dos blocos Produzir e Investir.
const AVISO_CONJUNTO = 'Isto é só sugestão: a skill não cria nada. Antes de criar, avalie usar um conjunto existente compatível; cada conjunto novo reinicia o aprendizado da plataforma e divide a verba.';
function sugerirConjunto(e, vitrine) {
  const informado = Array.isArray(e.conjuntos);
  const doCatalogo = new Set(e.catalogo.map((c) => norm(c.item)));
  const cobertura = new Map(); // norm(item) -> [{ conjunto, status }]
  const fora = new Map(); // norm -> nome cru
  for (const c of e.conjuntos ?? []) {
    for (const nome of c.itens) {
      const n = norm(nome);
      if (!doCatalogo.has(n)) { if (!fora.has(n)) fora.set(n, nome); continue; }
      if (!cobertura.has(n)) cobertura.set(n, []);
      const lista = cobertura.get(n);
      if (!lista.some((x) => x.conjunto === c.conjunto)) lista.push({ conjunto: c.conjunto, status: c.status ?? '' });
    }
  }
  const comEvidencia = vitrine.filter((v) => v.bloco === 'produzir' || v.bloco === 'investir');
  const reusar = [], candidatas = [];
  for (const v of comEvidencia) {
    const conj = cobertura.get(norm(v.item));
    if (conj) reusar.push({ item: v.item, conjuntos: conj }); else candidatas.push(v.item);
  }
  return { checou_conta: informado, reusar, candidatas_novo: candidatas, fora_do_catalogo: [...fora.values()], aviso: AVISO_CONJUNTO, temEvidencia: comEvidencia.length > 0 };
}

const SUSPENSO = 'Suspenso: dados de compra incompletos (veja o aviso no topo).';
function secaoConjunto(sc, incompletas) {
  const out = ['## Sugestão de conjunto', ''];
  if (!sc.temEvidencia) out.push(`${incompletas ? SUSPENSO : 'Nenhum item tem evidência estatística para conjunto próprio.'} Não criar conjunto agora.`);
  else if (!sc.checou_conta) {
    out.push('Não foi informada a lista de conjuntos existentes: não dá para checar se algum já serve. Confira na conta antes de criar qualquer um.', '',
      `- Com evidência: candidatas a conjunto próprio: ${sc.candidatas_novo.map(linha1).join(', ')}`);
  } else {
    for (const r of sc.reusar) out.push(`- ${linha1(r.item)}: reusar: ${r.conjuntos.map((c) => `${linha1(c.conjunto)}${c.status ? ` (${linha1(c.status)})` : ''}`).join(', ')}`);
    if (sc.candidatas_novo.length) out.push(`- Sem conjunto existente que cubra: candidatas a um conjunto novo: ${sc.candidatas_novo.map(linha1).join(', ')}`);
  }
  if (sc.checou_conta) out.push('', `- Lista de itens de conjunto fora do catálogo: ${sc.fora_do_catalogo.length ? sc.fora_do_catalogo.map(linha1).join(', ') : 'nenhuma'}`);
  out.push('', sc.aviso, '');
  return out;
}

// ── saída ────────────────────────────────────────────────────────────────────
const fx = (x, d = 2) => x.toFixed(d).replace('.', ',');
const pct = (x) => `${fx(x * 100)}%`;
const fp = (p) => (p < 0.001 ? p.toExponential(2).replace('.', ',') : fx(p, 4));
const linha1 = (v) => String(v ?? '').replace(/[\r\n\u2028\u2029]+/g, ' '); // nome ecoado no md nunca abre linha/seção nova
const csvCel = (v) => { // células = + - @ viram texto (apóstrofo); CR/LF/aspas/vírgula aspeiam
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function linhaComparacao(c) {
  const rot = c.escopo === 'total' ? `Total (${linha1(c.eixo)})` : `Dentro de ${linha1(c.escopo)}`;
  const n = c.nMinimo === null ? '' : `, n mínimo ${Math.ceil(c.nMinimo).toLocaleString('pt-BR')} por grupo (menor grupo: ${Math.min(c.viewsA, c.viewsB)})`;
  return `- ${rot}: ${linha1(c.a)} ${pct(c.taxaA)} (${c.comprasA}/${c.viewsA}) vs ${linha1(c.b)} ${pct(c.taxaB)} (${c.comprasB}/${c.viewsB}); z=${fx(c.z)}, p=${fp(c.p)}${n}`;
}

const motivoConfusao = (c) => {
  if (c.inseparavel) return `não separável de ${linha1(c.dim)} (os dois grupos não compartilham ${linha1(c.dim)} no catálogo)`;
  if (c.motivo === 'estrato-explica-total') return `inversão (paradoxo de Simpson): ${linha1(c.dim)} explica o total (p ajustado ${fp(c.pAjustado)})`;
  return `não comprovado após ajuste por ${c.dim} (efeito ajustado em sentido oposto ao total, p ajustado ${fp(c.pAjustado)})`;
};

function relatorio(e, r, parametros) {
  const valores = (x) => e.eixos.map((k) => linha1(x.eixos[k])).join(', ');
  const ressalva = (c) => c.confundida || c.inseparavel;
  const afirmado = r.comparacoes.filter((c) => c.rotulo === 'comprovado' && !ressalva(c));
  const nao = r.comparacoes.filter((c) => c.rotulo !== 'comprovado' || ressalva(c));
  // "nenhum" é resultado de teste feito: com a compra incompleta o teste não foi feito
  const nada = (texto) => `- ${r.comprasIncompletas ? SUSPENSO : texto}`;
  // as comparações com o dado que existe continuam: aí o vazio é resultado, só que parcial
  const semLinhas = (completo, parcial) => (r.comprasIncompletas && r.comparacoes.length ? `- Nenhuma das comparações feitas ${parcial}. Faltam dados de compra (veja o aviso no topo).` : nada(completo));
  const vazio = nada('Nenhum item com evidência.');
  const bloco = (nome, criterio) => {
    const itens = r.vitrine.filter((v) => v.bloco === nome);
    return [criterio, '', ...(itens.length ? itens.map((v) => `- ${linha1(v.item)} (${valores(v)}): conversão ${pct(v.taxaCompra)} (média ${pct(r.media)}), fatia de impressões ${v.fatia === null ? 'indisponível' : pct(v.fatia)}`) : [vazio]), ''];
  };
  const obs = r.vitrine.filter((v) => v.candidato && !v.bloco);
  // re-estética: só a comprovada recomenda; a sem evidência entra em Observações, sem recomendação
  const leituraRe = (x) => `${linha1(x.item)} (${valores(x)}): clique ${pct(x.ctr)} (CTR médio ${pct(r.ctrMedio)}), compra ${pct(x.taxaCompra)} (média ${pct(r.media)})`;
  const evid = (rotulo, p) => `${rotulo ?? 'sem teste'}${p === null ? '' : `, p=${fp(p)}`}`;
  const reComprovadas = r.reestetica.filter((x) => x.comprovada);
  const linhasObs = [
    ...obs.map((v) => `- ${linha1(v.item)} (${valores(v)}): conversão ${pct(v.taxaCompra)} (média ${pct(r.media)}), fatia de impressões ${v.fatia === null ? 'indisponível' : pct(v.fatia)}; evidência: ${evid(v.evidencia, v.pEvidencia)}`),
    ...r.reestetica.filter((x) => !x.comprovada).map((x) => `- ${leituraRe(x)}; evidência de re-estética: clique ${evid(x.evidenciaClique, x.pClique)}; compra ${evid(x.evidenciaCompra, x.pCompra)}`),
  ];
  const f = r.foraGa4, semLinha = r.semLinhaGa4.length;
  const avisos = [
    ...(r.comprasAusentes.length ? [`> **Compras ausentes no GA4: ${r.comprasAusentes.map(linha1).join(', ')}.** Ausente não é zero. As comparações que incluem esses itens não aparecem. Preencha \`ga4_views\` e \`ga4_compras\` (0 só quando o export mediu zero, ou cobre o catálogo inteiro e o item não aparece nele) e rode de novo.`, ''] : []),
    ...(f ? [`> **${f.nomes} ${f.nomes === 1 ? 'nome' : 'nomes'} do GA4 fora do catálogo, com ${f.compras === null ? 'compras não informadas' : `${f.compras} compras`} em ${f.views} views fora da conta.** Essas vendas podem ser de qualquer item abaixo, inclusive nas comparações. Confira a junção no fim do relatório e reconcilie os nomes.`, ''] : []),
    ...(r.comprasIncompletas ? ['> Produzir, Investir, Rever e re-estética ficam suspensos até completar os dados de compra.', ''] : []),
    ...(semLinha ? [`> **${semLinha} ${semLinha === 1 ? 'item do catálogo não tem linha no GA4 e ficou' : 'itens do catálogo não têm linha no GA4 e ficaram'} fora da média** (nomes no fim do relatório, na junção). Se algum deles vende, o export veio incompleto e os blocos abaixo podem mudar: complete e rode de novo.`, ''] : []),
  ];
  const out = [
    `# Análise de produto ${linha1(e.periodo)}`, '',
    ...avisos,
    `Itens do catálogo: ${e.catalogo.length}. Vendas internas retiradas da fonte de vendas: ${e.vendas_internas_excluidas} unidades. A fonte de tráfego (GA4) não as separa: as taxas de compra abaixo (GA4) podem incluí-las.`, '',
    '> Aviso: o canal "sem anúncio" do GA4 vem contaminado por pedidos internos e de conhecidos (entram como tráfego sem anúncio). Leia esse canal como piso de contaminação, nunca como demanda orgânica pura.', '',
    '## Leitura estatística: afirmado (p < 0,05)', '',
    ...(afirmado.length ? afirmado.map(linhaComparacao) : [semLinhas('Nenhuma diferença atingiu p < 0,05 com amostra suficiente.', 'teve diferença comprovada')]), '',
    '## Leitura estatística: não comprovado', '',
    ...(nao.length ? nao.map((c) => linhaComparacao(c) + ` => ${ressalva(c) ? motivoConfusao(c) : c.rotulo}`) : [semLinhas('Nada nesta categoria.', 'ficou sem prova')]), '',
    '## Produzir', ...bloco('produzir', `Só entra com p < 0,05 e poder (item contra o resto); conversão >= ${parametros.razaoConversaoAlta}x a média com pelo menos ${parametros.minViewsSinal} views, sem sinal de vitrine.`),
    ...(r.anunciosIncompletos
      ? ['**Sinais de vitrine não confiáveis.** Há anúncios sem correspondência no catálogo. Confira a junção antes de decidir sobre verba.', ''] : []),
    '## Investir', ...bloco('investir', `Só entra com p < 0,05 e poder; fatia de impressões <= ${pct(parametros.fatiaBaixa)} e conversão >= ${parametros.razaoConversaoAlta}x a média: converte e quase não aparece.`),
    '## Rever', ...bloco('rever', `Só entra com p < 0,05 e poder; fatia de impressões >= ${pct(parametros.fatiaAlta)} e conversão <= ${parametros.razaoConversaoBaixa}x a média: ocupa a vitrine e converte pouco.`),
    '## Candidatas a re-estética', `Só entra com clique maior e compra menor que o resto, os dois com p < 0,05 e poder; CTR >= ${parametros.razaoCliqueAlta}x o CTR médio e compra <= ${parametros.razaoCompraBaixa}x a média, com pelo menos ${parametros.minViewsSinal} views.`, '',
    ...(r.cliquesAusentes.length ? [`- Cliques ausentes em ${r.cliquesAusentes.map(linha1).join(', ')}. A comparação de CTR e a recomendação de re-estética ficam suspensas.`]
      : reComprovadas.length ? reComprovadas.map((x) => `- ${leituraRe(x)}; p clique ${fp(x.pClique)}, p compra ${fp(x.pCompra)}: mesma ideia, nova cor, fonte ou estrutura.`) : [vazio]), '',
    '## Observações (não comprovado)', '',
    'Passaram o corte de conversão, vitrine ou re-estética, mas sem p < 0,05 com poder contra o resto. Leitura apenas, sem recomendação.', '',
    ...(linhasObs.length ? linhasObs : [nada('Nenhuma observação.')]), '',
    '## Lacunas de portfólio', '',
    e.eixos.length <= 2
      ? `Células ${e.eixos.map(linha1).join(' × ')} do catálogo com até ${parametros.lacunaMaxItens} item(ns). Contagem do catálogo, não de venda: lacuna não prova demanda.`
      : `Células por PAR de eixos (${r.gruposDeEixos.map((g) => g.map(linha1).join(' × ')).join('; ')}) do catálogo com até ${parametros.lacunaMaxItens} item(ns). Com 3 ou mais eixos o produto de todos explodiria; o par mostra onde falta item. Contagem do catálogo, não de venda: lacuna não prova demanda.`, '',
    ...(r.lacunas.length ? r.lacunas.map((c) => `- ${Object.keys(c.celula).map((x) => linha1(c.celula[x])).join(' × ')}${e.eixos.length > 2 ? ` (${Object.keys(c.celula).map(linha1).join(' × ')})` : ''}: ${c.itens} ${c.itens === 1 ? 'item' : 'itens'} no catálogo`) : ['- Nenhuma lacuna.']),
    ...(r.lacunasOmitidas > 0 ? ['', `Aviso: lista limitada a ${MAX_LACUNAS_EMITIDAS} linhas; ${r.lacunasOmitidas} lacuna(s) a mais não foram emitidas. Reduza os eixos ou suba o limite de itens por célula só se precisar.`] : []), '',
    ...secaoConjunto(r.sugestao, r.comprasIncompletas),
    '## Qualidade da junção de nomes', '',
    `- Colisões (grafias distintas no mesmo alvo): ${r.juncao.colisoes.length ? '' : 'nenhuma'}`,
    ...r.juncao.colisoes.map((c) => `  - colisão em "${linha1(c.alvo)}": ${c.origens.map(linha1).join(' + ')}; confira se são variantes (v1/v2) que deveriam ser somadas ou itens diferentes`),
    `- Casamentos aproximados (nem exatos nem por exceção; somados no alvo, confira): ${r.juncao.aproximados.length ? '' : 'nenhum'}`,
    ...r.juncao.aproximados.map((a) => `  - "${linha1(a.de)}" => "${linha1(a.para)}" (jaccard ${fx(a.jaccard)})`),
    `- Não casaram com o catálogo: ${r.juncao.naoCasou.length ? '' : 'nenhuma'}`,
    ...r.juncao.naoCasou.map((n) => `  - ${linha1(n.item)} (fonte ${n.fonte})`),
    ...(semLinha ? [`- Itens do catálogo sem linha no GA4: ${r.semLinhaGa4.map(linha1).join(', ')}`] : []), '',
  ];
  return out.join('\n');
}

function csv(e, r) {
  const f6 = (x) => (x === null ? '' : x.toFixed(6));
  return [['item', ...e.eixos, 'impressoes', 'cliques', 'views', 'compras', 'taxa_compra', 'fatia_impressoes', 'sinal_vitrine', 'bloco'].map(csvCel).join(','), ...r.vitrine.map((v) => [v.item, ...e.eixos.map((x) => v.eixos[x]), v.impressoes, v.cliques, v.views, v.compras, f6(v.taxaCompra), f6(v.fatia), v.sinal, v.bloco].map(csvCel).join(','))].join('\n') + '\n';
}

function principal() {
  const { e, saida } = lerEntrada(process.argv.slice(2));
  const parametros = validar(e);
  const r = analisar(e, parametros);
  r.sugestao = sugerirConjunto(e, r.vitrine);
  const md = relatorio(e, r, parametros), tabela = csv(e, r);
  const json = {
    parametros,
    comparacoes: r.comparacoes,
    juncao: r.juncao,
    aproximados: r.juncao.aproximados,
    vitrine: r.vitrine.map(({ item, fatia, taxaCompra, sinal, bloco, evidencia }) => ({ item, fatia, taxaCompra, sinal, bloco, evidencia })),
    lacunas: r.lacunas,
    lacunas_omitidas: r.lacunasOmitidas,
    reestetica: r.reestetica,
    ...(r.cliquesAusentes.length ? { cliques_ausentes: r.cliquesAusentes } : {}),
    ...(r.comprasAusentes.length ? { compras_ausentes: r.comprasAusentes } : {}),
    ...(r.foraGa4 ? { ga4_fora_do_catalogo: r.foraGa4 } : {}),
    ...(r.semLinhaGa4.length ? { sem_linha_no_ga4: r.semLinhaGa4 } : {}),
    sugestao_conjunto: (({ temEvidencia, ...resto }) => resto)(r.sugestao),
  };
  // nada com PII (nem eco de nome de item, valor de eixo ou período) chega ao disco ou ao stdout
  recusarPIISaida([['analise-produto.md', md], ['analise-produto.csv', tabela], ...[...strings(json)].map(([c, v]) => [`stdout (${c})`, v])]);
  mkdirSync(saida, { recursive: true });
  for (const [nome, conteudo] of [['analise-produto.md', md], ['analise-produto.csv', tabela]]) {
    const alvo = join(saida, nome);
    if (existsSync(alvo)) process.stderr.write(`analisar-produto: sobrescrevendo ${alvo}\n`);
    writeFileSync(alvo, conteudo);
  }
  process.stdout.write(JSON.stringify(json) + '\n');
}

try { principal(); } catch (err) { falhar(`erro inesperado (${err?.name ?? 'Error'}); verifique o formato da entrada em references/contrato.md`); }
