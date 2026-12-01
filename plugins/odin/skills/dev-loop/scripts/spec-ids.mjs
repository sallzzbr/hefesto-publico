#!/usr/bin/env node
// Lê a tabela canônica original, antes de o modelo extrair/interpretar a SPEC.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { realpathSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parseQualityContract } from './quality-contract.mjs';
import { relativoSeguro } from './copia-descartavel.mjs';

const ids = [], erros = [];
const includeQuality = process.argv.includes('--quality');
let quality, testesLegados, baseConferida;
const verificacoesComplementares = {};
// Tipo do critério decidido pela SPEC aprovada, nunca pelo agente que escreve os testes:
// reprodução (default) falha antes e passa depois; preservação começa verde e continua verde.
// Só a coluna Tipo conta: sufixo "(R)"/"(P)" ou legenda no texto do critério não é lido.
const tipos = {};
const TIPOS = { reproducao: 'reproducao', preservacao: 'preservacao' };
try {
  const texto = readFileSync(process.argv[2], 'utf8');
  if (includeQuality) {
    const [qualityFlag, origemFlag, registros, branch, ...extras] = process.argv.slice(3);
    if (qualityFlag !== '--quality' || extras.length ||
        (origemFlag !== undefined && (origemFlag !== '--origem-loop' || !registros || !branch))) {
      throw new Error('uso: spec-ids.mjs <spec> --quality [--origem-loop <registros JSON> <branch>]');
    }
    if (origemFlag) {
      const resultado = spawnSync(process.execPath, [join(import.meta.dirname, 'inspecionar-git.mjs'), 'base-loop', registros, branch],
        { encoding: 'utf8', timeout: 60000 });
      if (resultado.error) throw resultado.error;
      if (resultado.status !== 0) throw new Error(resultado.stderr.trim() || 'a conferência Git da origem do Loop falhou');
      baseConferida = resultado.stdout.trim();
    }
    quality = parseQualityContract(texto);
  }
  let ativa = false, cerca = false, secoes = 0, tabela = null, secaoLegada = null;
  const secoesLegadas = [];
  const tabelas = [];
  const celulas = linha => linha.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
  const identidade = celula => celula.replace(/^[`*]+|[`*]+$/g, '').trim();
  for (const linha of texto.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(linha)) { cerca = !cerca; tabela = null; continue; }
    if (cerca) continue;
    const heading = /^(#{1,6})\s+(.+)/.exec(linha);
    if (heading) {
      const titulo = heading[2].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      ativa = /^criterios de aceite\b/.test(titulo);
      if (ativa) secoes++;
      secaoLegada = /^testes existentes que esta entrega altera$/.test(titulo.trim()) ? [] : null;
      if (secaoLegada) secoesLegadas.push(secaoLegada);
      tabela = null;
      continue;
    }
    if (secaoLegada && linha.trim()) secaoLegada.push(linha.trim());
    if (!ativa || !/^\s*\|/.test(linha)) { tabela = null; continue; }
    if (!tabela) { tabela = []; tabelas.push(tabela); }
    tabela.push(celulas(linha));
  }
  if (secoes !== 1 || tabelas.length !== 1) erros.push('SPEC exige uma seção e uma tabela inequívocas de Critérios de aceite');
  for (const linhas of tabelas) {
    if (!['#', 'id'].includes(identidade(linhas[0][0]).toLowerCase())) {
      erros.push('a primeira coluna do cabeçalho da tabela de critérios deve ser # ou ID');
      continue;
    }
    if (linhas[1]?.length !== linhas[0].length || !linhas[1].every(c => /^:?-+:?$/.test(c))) {
      erros.push('separador Markdown inválido na tabela de critérios: use uma célula por coluna, com pelo menos um hífen e dois-pontos opcionais de alinhamento');
      continue;
    }
    // Só as duas primeiras linhas são estrutura. Um critério chamado ID é um ID real.
    const semAcento = c => identidade(c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const ehColunaManual = c => semAcento(c) === 'verificacao complementar';
    const ehColunaTipo = c => semAcento(c) === 'tipo';
    if (linhas[0].filter(ehColunaManual).length > 1) erros.push('coluna Verificação complementar duplicada');
    if (linhas[0].filter(ehColunaTipo).length > 1) erros.push('coluna Tipo duplicada');
    const colunaManual = linhas[0].findIndex(ehColunaManual);
    const colunaTipo = linhas[0].findIndex(ehColunaTipo);
    for (const linha of linhas.slice(2)) {
      const id = identidade(linha[0]);
      if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) erros.push(`ID vazio ou inválido na tabela: ${id || '(vazio)'}`);
      else ids.push(id);
      const manual = colunaManual < 0 ? '' : linha[colunaManual];
      if (manual === undefined) erros.push(`coluna Verificação complementar ausente na linha ${id}`);
      else if (manual.trim()) verificacoesComplementares[id] = manual.trim();
      const tipo = colunaTipo < 0 ? '' : linha[colunaTipo];
      if (tipo === undefined) erros.push(`coluna Tipo ausente na linha ${id}`);
      else if (!tipo.trim()) tipos[id] = TIPOS.reproducao;
      else if (Object.hasOwn(TIPOS, semAcento(tipo))) tipos[id] = TIPOS[semAcento(tipo)];
      else erros.push(`Tipo inválido na linha ${id}: ${tipo.trim()} (use reprodução ou preservação)`);
    }
  }
  if (secoesLegadas.length) {
    testesLegados = [];
    const titulo = 'Testes existentes que esta entrega altera';
    const secao = secoesLegadas[0];
    const [cabecalho, separador, ...linhas] = secao.map(celulas);
    const colunas = ['arquivo', 'caso', 'critério', 'antes', 'depois', 'aprovado por'];
    const visto = new Set();
    if (secoesLegadas.length !== 1) erros.push(titulo + ': seção duplicada');
    else if (secao.length === 1 && /^Nenhum, conferido com\s+\S/i.test(secao[0])) {
      // SPEC nova declara a busca, mesmo quando não há testes a alterar.
    } else if (!linhas.length || secao.some(l => !l.startsWith('|')) ||
               JSON.stringify(cabecalho?.map(c => c.toLowerCase())) !== JSON.stringify(colunas) ||
               separador?.length !== colunas.length || !separador.every(c => /^:?-{3,}:?$/.test(c))) {
      erros.push(titulo + ': use a tabela do template ou registre “Nenhum, conferido com <comando>”');
    } else for (const linha of linhas) {
      const [arquivo, caso, criterio, antes, depois, aprovadoPor] = linha.map(identidade);
      const id = JSON.stringify([arquivo, caso]);
      if (linha.length !== colunas.length || ![caso, antes, depois, aprovadoPor].every(Boolean) ||
          !relativoSeguro(arquivo) || arquivo === '.' || arquivo.endsWith('/') || posix.normalize(arquivo) !== arquivo ||
          !ids.includes(criterio) || visto.has(id)) {
        erros.push(`${titulo}: linha inválida ou duplicada para ${arquivo || '(vazio)'}`);
        continue;
      }
      visto.add(id);
      testesLegados.push({ path: arquivo, caso, criterio, antes, depois, aprovadoPor });
    }
  }
  if (!ids.length) erros.push('tabela de critérios vazia ou ausente');
  for (const id of new Set(ids)) if (ids.filter(x => x === id).length > 1) erros.push(`ID repetido: ${id}`);
} catch (e) { erros.push(e.message); }
console.log(JSON.stringify({ ok: erros.length === 0, ids, erros, verificacoesComplementares, tipos, ...(baseConferida ? { baseConferida } : {}), ...(testesLegados ? { testesLegados } : {}), ...(includeQuality && quality ? { quality, idEvidencia: randomUUID(), raizMedida: realpathSync(process.cwd()) } : {}) }));
if (erros.length) process.exitCode = 1;
