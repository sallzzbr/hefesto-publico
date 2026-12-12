#!/usr/bin/env node
// Interface do Odin. O bridge continua sendo o único dono do estado e do replay.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { iniciar, proximo, responder } from './bridge.mjs';

const raiz = resolve(import.meta.dirname, '..');
const ler = caminho => JSON.parse(readFileSync(caminho, 'utf8'));

// A Iris ordena os modelos elegíveis que o host oferece para cada papel.
// O plano só pode escolher entre os esforços informados e aceitos pelo bridge.
const esforcos = {
  mecanico: ['low', 'medium', 'high'],
  operario: ['medium', 'high', 'xhigh', 'max', 'ultra'],
  revisor: ['high', 'xhigh', 'max', 'ultra'],
  arquiteto: ['high', 'xhigh', 'max', 'ultra'],
};
function planejar(catalogo) {
  if (!Array.isArray(catalogo) || !catalogo.length) throw new Error('catálogo de modelos vazio ou inválido');
  const papeis = {};
  const pedidos = new Set();
  for (const item of catalogo) {
    if (!item || typeof item.modelo !== 'string' || !/^(?:gpt-[a-z0-9][a-z0-9._-]*|o[1-9][a-z0-9._-]*)$/.test(item.modelo) ||
        !Array.isArray(item.efforts) || !item.efforts.length || !item.efforts.every(e => typeof e === 'string') ||
        !Array.isArray(item.papeis) || !item.papeis.length ||
        Object.keys(item).some(k => !['modelo', 'efforts', 'papeis'].includes(k))) {
      throw new Error('modelo inválido no catálogo. Informe modelo, efforts e papeis');
    }
    for (const nome of item.papeis) {
      if (typeof nome !== 'string' || !Object.hasOwn(esforcos, nome)) throw new Error('papel desconhecido no catálogo');
      pedidos.add(nome);
      const effort = esforcos[nome].find(e => item.efforts.includes(e));
      if (effort) papeis['odin:' + nome] ??= { modelo: item.modelo, effort };
    }
  }
  for (const nome of pedidos) {
    if (!papeis['odin:' + nome]) throw new Error('nenhum modelo com esforço compatível para ' + nome);
  }
  return { papeis };
}

function resumir(saida) {
  if (saida.status !== 'aguardando') return saida;
  return { status: saida.status, solicitacoes: saida.solicitacoes.map(p => {
    const parametros = {};
    if (p.modeloSolicitado) parametros.model = p.modeloSolicitado;
    if (p.effort) parametros.reasoning_effort = p.effort;
    return { id: p.id, papel: p.papel, label: p.label, fase: p.fase, tipoAgente: p.tipoAgente, parametros };
  }) };
}

async function executar([modo, caminho, alvo, entrada, ...extras]) {
  if (!caminho || extras.length) throw new Error('argumentos inválidos para odin.mjs');
  if (modo === 'plano' && alvo === undefined) return planejar(ler(caminho));
  const dir = resolve(caminho);
  if (modo === 'iniciar' && alvo) {
    const args = ler(alvo);
    if (entrada !== undefined) {
      if (Object.hasOwn(args, 'execucaoCodex')) throw new Error('use apenas o mapa aprovado ou args.execucaoCodex');
      const mapa = ler(entrada);
      if (!mapa?.papeis || !Object.keys(mapa.papeis).length) throw new Error('mapa aprovado sem papéis');
      for (const [papel, pref] of Object.entries(mapa.papeis)) {
        const nome = papel.slice('odin:'.length);
        if (!papel.startsWith('odin:') || !Object.hasOwn(esforcos, nome) ||
            !pref?.modelo || !esforcos[nome].includes(pref.effort)) {
          throw new Error('modelo ou esforço incompatível no mapa aprovado para ' + papel);
        }
      }
      args.execucaoCodex = mapa;
    }
    return resumir(await iniciar(raiz, dir, args));
  }
  if (modo === 'proximo' && alvo === undefined) return resumir(await proximo(raiz, dir));
  if (modo === 'pedido' && alvo && entrada === undefined) {
    const saida = await proximo(raiz, dir);
    const pedido = saida.solicitacoes?.find(p => p.id === alvo);
    if (!pedido) throw new Error('id não está pendente neste run');
    return pedido;
  }
  if (modo === 'responder' && alvo && entrada) return resumir(await responder(raiz, dir, alvo, ler(entrada)));
  throw new Error('uso: odin.mjs plano <catalogo> | iniciar <run> <args> [mapa-aprovado] | proximo <run> | pedido <run> <id> | responder <run> <id> <resposta>');
}

try {
  console.log(JSON.stringify(await executar(process.argv.slice(2))));
} catch (erro) {
  console.error(JSON.stringify({ status: 'erro', detalhe: erro.message }));
  process.exitCode = 1;
}
