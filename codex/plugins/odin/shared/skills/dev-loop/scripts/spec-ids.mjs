#!/usr/bin/env node
// Lê a tabela canônica original, antes de o modelo extrair/interpretar a SPEC.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { realpathSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parseQualityContract } from './quality-contract.mjs';
import { relativoSeguro } from './copia-descartavel.mjs';
import { errosDaBaseExistente } from './reconhecer-base.mjs';

const ids = [], erros = [];
const includeQuality = process.argv.includes('--quality');
let quality, testesLegados, baseConferida, unidades;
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
  }
  // A origem conferida pelo Git pode ser anterior ao HEAD de uma retomada.
  erros.push(...errosDaBaseExistente(texto, baseConferida));
  if (includeQuality) quality = parseQualityContract(texto);
  let ativa = false, cerca = false, secoes = 0, tabela = null, secaoLegada = null, secaoUnidades = null;
  const secoesLegadas = [];
  const secoesUnidades = [];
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
      secaoUnidades = /^unidades de trabalho\b/.test(titulo.trim()) ? [] : null;
      if (secaoUnidades) secoesUnidades.push(secaoUnidades);
      tabela = null;
      continue;
    }
    if (secaoLegada && linha.trim()) secaoLegada.push(linha.trim());
    if (secaoUnidades) secaoUnidades.push(linha);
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
  if (secoesUnidades.length > 1) erros.push('Unidades de trabalho: seção duplicada');
  else if (secoesUnidades.length) unidades = lerUnidades(secoesUnidades[0], celulas, identidade, JSON.stringify(tabelas));
  if (!ids.length) erros.push('tabela de critérios vazia ou ausente');
  for (const id of new Set(ids)) if (ids.filter(x => x === id).length > 1) erros.push(`ID repetido: ${id}`);
} catch (e) { erros.push(e.message); }
console.log(JSON.stringify({ ok: erros.length === 0, ids, erros, verificacoesComplementares, tipos, ...(baseConferida ? { baseConferida } : {}), ...(testesLegados ? { testesLegados } : {}), ...(unidades ? { unidades } : {}), ...(includeQuality && quality ? { quality, idEvidencia: randomUUID(), raizMedida: realpathSync(process.cwd()) } : {}) }));
if (erros.length) process.exitCode = 1;

// Arquivos de cada unidade lidos da célula literal (issue 229): a extração pelo modelo resumia a
// coluna e a unidade dona de um teste legado sumia. Sem tabela no formato do template (SPEC
// legada em prosa ou com outro cabeçalho), nada é devolvido e o harness decide. Com tabela, a célula precisa ser inequívoca: caminhos
// entre crases, ou todos sem crase separados por vírgula, ponto e vírgula ou espaço. Texto fora
// das crases só é aceito quando não parece caminho, para um caminho solto não sumir em silêncio.
function lerUnidades(linhasDaSecao, celulas, identidade, criterios) {
  const titulo = 'Unidades de trabalho';
  const tabelasDaSecao = [];
  let atual = null;
  for (const linha of linhasDaSecao) {
    if (!/^\s*\|/.test(linha)) { atual = null; continue; }
    if (!atual) { atual = []; tabelasDaSecao.push(atual); }
    atual.push(celulas(linha));
  }
  const semAcento = c => identidade(c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const colunasDeArquivoDe = cabecalho => cabecalho.map((c, i) => [semAcento(c), i]).filter(([c]) => /arquivo|^area\b/.test(c));
  // Cabeçalho fora do template (sem # ou ID na frente, sem coluna de arquivos): outra tabela da seção
  // (ordem, notas) ou SPEC legada. Sem nenhuma tabela de unidades, o harness decide.
  const tabelasDeUnidades = tabelasDaSecao.filter(([cabecalho]) => ['#', 'id'].includes(semAcento(cabecalho[0])) && colunasDeArquivoDe(cabecalho).length);
  if (!tabelasDeUnidades.length) return undefined;
  if (tabelasDeUnidades.length > 1) { erros.push(`${titulo}: mais de uma tabela de unidades na seção`); return undefined; }
  const [cabecalho, separador, ...linhas] = tabelasDeUnidades[0];
  const colunasDeArquivo = colunasDeArquivoDe(cabecalho);
  if (colunasDeArquivo.length > 1) { erros.push(`${titulo}: o cabeçalho tem mais de uma coluna de arquivos; deixe só Arquivos/área`); return undefined; }
  if (separador?.length !== cabecalho.length || !separador.every(c => /^:?-+:?$/.test(c))) { erros.push(`${titulo}: separador Markdown inválido na tabela`); return undefined; }
  const coluna = colunasDeArquivo[0][1];
  const colunaDoContrato = cabecalho.findIndex(c => /contrato|interface/.test(semAcento(c)));
  const comContrato = new Set();
  const resultado = [];
  for (const linha of linhas) {
    const id = identidade(linha[0] ?? '');
    const celula = linha[coluna];
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(id)) { erros.push(`${titulo}: ID de unidade vazio ou inválido: ${id || '(vazio)'}`); continue; }
    if (resultado.some(u => u.id === id)) { erros.push(`${titulo}: ID de unidade repetido: ${id}`); continue; }
    if (linha.length !== cabecalho.length || celula === undefined) { erros.push(`${titulo}: linha ${id} com número de colunas diferente do cabeçalho`); continue; }
    const lido = arquivosDaCelula(celula);
    if (lido.erro) { erros.push(`${titulo}: célula de arquivos da unidade ${id} ${lido.erro}: ${celula || '(vazia)'}`); continue; }
    resultado.push({ id, arquivos: lido.arquivos });
    if (!/^(?:n\/?a|nenhuma?|nao (?:ha|se aplica)|sem contrato)?[^a-z0-9]*$/.test(semAcento(linha[colunaDoContrato] ?? ''))) comContrato.add(id);
  }
  // Dois operários no mesmo arquivo podem desfazer um o trabalho do outro (issue 297). Com contrato, o harness os põe em
  // sequência. Diretório pode ser só vizinhança, e teste citado nos critérios fica congelado pelo portão.
  for (const path of new Set(resultado.flatMap(u => u.arquivos))) {
    const donas = resultado.filter(u => u.arquivos.includes(path)).map(u => u.id);
    if (donas.length > 1 && !path.endsWith('/') && !criterios.includes(path) && !donas.some(id => comContrato.has(id))) {
      erros.push(`${titulo}: ${path} está em ${donas.join(' e ')} sem contrato; junte as unidades ou escreva na coluna Contrato quem cria e quem consome`);
    }
  }
  if (!linhas.length) erros.push(`${titulo}: tabela sem unidades`);
  return resultado;
}

function arquivosDaCelula(celula) {
  const texto = celula.replace(/\\\|/g, '|').trim();
  if (!texto) return { erro: 'vazia' };
  if ((texto.match(/`/g) || []).length % 2) return { erro: 'com crase sem par' };
  const entreCrases = [...texto.matchAll(/`([^`]*)`/g)].map(m => m[1].trim());
  let candidatos;
  if (entreCrases.length) {
    const fora = texto.replace(/`[^`]*`/g, ' ').split(/[\s,;]+/).map(t => t.replace(/^[('"]+|[)'".:]+$/g, '')).filter(Boolean);
    // Parece caminho: tem barra ou é nome.extensão (v2.0, e.g. e 3.2 não são).
    const solto = fora.find(t => t.includes('/') || /^[\w-]{2,}\.[A-Za-z][A-Za-z0-9]*$/.test(t));
    if (solto) return { erro: `ambígua (caminho fora de crase ao lado de caminhos entre crases: ${solto})` };
    candidatos = entreCrases;
  } else {
    candidatos = texto.split(/[\s,;]+/).map(t => t.replace(/^[('"]+|[)'"]+$/g, '')).filter(Boolean);
  }
  const arquivos = [];
  for (const bruto of candidatos) {
    const diretorio = bruto.endsWith('/');
    const path = bruto.split('/').filter(p => p && p !== '.').join('/');
    // Colchetes são literais (rotas dinâmicas como app/[id].tsx); * ? { } são glob.
    if (!path || !relativoSeguro(bruto) || /[*?{}]/.test(bruto)) return { erro: `com caminho inválido (relativo à raiz, sem .., glob * ? { } ou :) ${JSON.stringify(bruto)}` };
    const normalizado = diretorio ? path + '/' : path;
    if (!arquivos.includes(normalizado)) arquivos.push(normalizado);
  }
  return { arquivos };
}
