// Manutenção offline. A skill não precisa de Node, nem lê uma lista de lançamentos do usuário.
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function dia(data) {
  const ms = Date.parse(data + 'T00:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== data)
    throw new Error('Data inválida, use AAAA-MM-DD');
  return ms / 86400000;
}

function lista(valor, campo) {
  if (!/^\[[^\]]+\]$/.test(valor)) throw new Error('Lista inválida em ' + campo);
  const itens = valor.slice(1, -1).split(',').map(s => s.trim());
  if (itens.some(s => !s) || new Set(itens).size !== itens.length)
    throw new Error('Item vazio ou repetido em ' + campo);
  return itens;
}

// Uma faixa válida nunca pode ser maior que a tabela inteira.
function conferirCitacoes(corpo, fontes, total, arquivo, erros) {
  for (const [, grupo] of corpo.matchAll(/\[([A-Z]\d+[^\]\n]*)\]/g)) {
    for (const item of grupo.split(/\s*,\s*/)) {
      const m = /^([A-Z])([1-9]\d*)(?:\s*[–-]\s*\1([1-9]\d*))?$/.exec(item.trim());
      const inicio = Number(m?.[2]), fim = Number(m?.[3] ?? inicio);
      if (!m || !Number.isSafeInteger(fim) || fim < inicio || fim - inicio >= total) {
        erros.push(arquivo + ' tem citação inválida ' + item);
        continue;
      }
      for (let n = inicio; n <= fim; n++) {
        const id = m[1] + n;
        if (!fontes.includes(id)) erros.push(arquivo + ' cita fonte não declarada ' + id);
      }
    }
  }
}

const par = /^[a-z][a-z0-9-]*\/[a-z0-9][a-z0-9._-]*$/;

export function verificar(raiz, hoje, lancamentos = []) {
  const agora = dia(hoje);
  const ler = arquivo => readFileSync(join(raiz, arquivo), 'utf8').replaceAll('\r\n', '\n');
  const tabela = [...ler('fontes.md').matchAll(/^\| ([A-Z]\d+) \|/gm)].map(m => m[1]);
  if (!tabela.length || new Set(tabela).size !== tabela.length) throw new Error('Tabela de fontes vazia ou com IDs repetidos');
  const erros = [], vencidos = [], proximos = [];
  const cobertura = new Set(), consultados = new Set(), novas = new Set(), semGuia = new Set();
  const nomes = dir => readdirSync(join(raiz, dir)).filter(n => n.endsWith('.md')).sort();
  const arquivos = [...nomes(''), ...nomes('destinos').map(n => 'destinos/' + n)];
  for (const arquivo of arquivos) {
    const texto = ler(arquivo);
    const cab = /^---\n([\s\S]*?)\n---\n/.exec(texto);
    if (!cab) throw new Error('Cabeçalho ausente em ' + arquivo);
    const campos = Object.fromEntries([...cab[1].matchAll(/^(\w+): (.+)$/gm)].map(m => [m[1], m[2].trim()]));
    const fontes = lista(campos.fontes, arquivo);
    for (const id of fontes) if (!tabela.includes(id)) erros.push(arquivo + ' declara fonte inexistente ' + id);
    if (arquivo === 'fontes.md') {
      for (const id of tabela) if (!fontes.includes(id)) erros.push('Cabeçalho de fontes.md omite ' + id);
    }
    conferirCitacoes(texto.slice(cab[0].length), fontes, tabela.length, arquivo, erros);
    const limite = dia(campos.revisarAte);
    if (limite <= dia(campos.consultadoEm)) erros.push('Prazo inválido em ' + arquivo);
    if (limite < agora) vencidos.push(arquivo);
    else if (limite - agora <= 7) proximos.push(arquivo);
    if (!arquivo.startsWith('destinos/') || arquivo === 'destinos/desconhecido.md') continue;
    if (arquivo !== 'destinos/' + campos.destino + '.md') erros.push('Destino divergente em ' + arquivo);
    for (const alvo of lista(campos.cobertura, arquivo)) {
      if (!par.test(alvo)) erros.push('Produto/ID inválido em ' + arquivo);
      cobertura.add(campos.destino + '/' + alvo);
    }
    // Par já consultado que não tem guia. Fica fora das pendências para a consulta não se repetir.
    for (const alvo of campos.semGuia ? lista(campos.semGuia, arquivo) : []) {
      if (!par.test(alvo)) erros.push('Produto/ID inválido em ' + arquivo);
      if (cobertura.has(campos.destino + '/' + alvo)) erros.push(arquivo + ' põe o mesmo par em cobertura e em semGuia ' + alvo);
      consultados.add(campos.destino + '/' + alvo);
    }
  }
  if (!Array.isArray(lancamentos)) throw new Error('Esperada uma lista de lançamentos');
  for (const item of lancamentos) {
    if (typeof item !== 'string' || !/^[a-z][a-z0-9-]*\//.test(item) || !par.test(item.slice(item.indexOf('/') + 1)))
      throw new Error('Use provedor/produto/id em cada lançamento');
    if (!cobertura.has(item)) (consultados.has(item) ? semGuia : novas).add(item);
  }
  return { hoje, vencidos, proximos, semCobertura: [...novas].sort(), semGuia: [...semGuia].sort(), erros };
}

if (existsSync(process.argv[1] ?? '') && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const [hoje = new Date().toISOString().slice(0, 10), arquivo, ...extra] = process.argv.slice(2);
    if (extra.length) throw new Error('Uso: verificar-referencias.mjs [AAAA-MM-DD [lancamentos.json]]');
    const resultado = verificar(fileURLToPath(new URL('../references/', import.meta.url)), hoje,
      arquivo ? JSON.parse(readFileSync(arquivo, 'utf8')) : []);
    console.log(JSON.stringify(resultado, null, 2));
    if (resultado.erros.length) process.exitCode = 1;
  } catch (erro) {
    console.error(erro.message);
    process.exitCode = 1;
  }
}
