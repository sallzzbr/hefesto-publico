#!/usr/bin/env node
// Materializa recursos de distribuição; nunca roda durante instalação de plugin.
import { readFileSync, writeFileSync, readdirSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const codex = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(codex, '..');
export const caminhoInventario = (base, path, paths = { relative, sep }) => paths.relative(base, path).split(paths.sep).join('/');
const dentro = (base, path) => { const r = relative(base, path); return r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r); };
function caminho(base, p) {
  if (typeof p !== 'string' || !p || p.startsWith('/') || p.includes('\\') || p.split('/').some(x => !x || x === '..' || x === '.')) throw new Error(`caminho inválido: ${p}`);
  const dest = resolve(base, p);
  if (!dentro(base, dest)) throw new Error(`caminho fora da raiz: ${p}`);
  // Validar cada ancestral já existente: um symlink não pode redirecionar a escrita.
  for (let d = dest; d !== base; d = dirname(d)) {
    try { if (lstatSync(d).isSymbolicLink()) throw new Error(`symlink não permitido: ${p}`); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return dest;
}
// Manifesto Codex da raiz do repositório: o Codex instala por git só com `.agents/plugins/marketplace.json`
// na raiz. É derivado do manifesto de `codex/` (fonte única), com cada path relativo à raiz.
export const MARKETPLACE_RAIZ = '.agents/plugins/marketplace.json';
export function marketplaceRaiz(textoFonte) {
  const dados = JSON.parse(textoFonte);
  for (const p of dados.plugins ?? []) {
    const path = p?.source?.path;
    if (typeof path !== 'string' || !path.startsWith('./plugins/')) throw new Error(`marketplace Codex: path fora de ./plugins/ para ${String(p?.name)}`);
    p.source.path = `./codex/${path.slice(2)}`;
  }
  return `${JSON.stringify(dados, null, 2)}\n`;
}
function sincronizarRaiz(escrever, erros) {
  const esperado = marketplaceRaiz(readFileSync(resolve(codex, '.agents/plugins/marketplace.json'), 'utf8'));
  const destino = caminho(repo, MARKETPLACE_RAIZ);
  if (escrever) { mkdirSync(dirname(destino), { recursive: true }); writeFileSync(destino, esperado); return; }
  try { if (readFileSync(destino, 'utf8') !== esperado) erros.push(`marketplace da raiz diverge de codex/.agents/plugins/marketplace.json: ${MARKETPLACE_RAIZ} (rode npm --prefix codex run sync)`); }
  catch (err) { if (err.code === 'ENOENT') erros.push(`marketplace da raiz ausente: ${MARKETPLACE_RAIZ} (rode npm --prefix codex run sync)`); else throw err; }
}
// A lista de cópias não pode ser a única fonte de verdade sobre o que existe.
// Comandos Claude têm adaptação explícita quando também são skills nativas.
function conferirFontes(entradas) {
  const destinos = new Map();
  for (const {source, target} of entradas) {
    // A licença e o runtime comuns são replicados nos pacotes.
    if (!source.startsWith('plugins/')) continue;
    if (destinos.has(source)) throw new Error(`fonte duplicada no inventário Codex: ${source}`);
    destinos.set(source, target);
  }
  const ausentes = [];
  const exclusivos = new Set(['.claude-plugin', 'commands', 'tests', 'evals', 'README.md', 'CHANGELOG.md']);
  function visitar(pasta, raiz = false) {
    for (const item of readdirSync(pasta, { withFileTypes: true })) {
      if (raiz && exclusivos.has(item.name)) continue;
      if (item.isDirectory() && ['__pycache__', '.pytest_cache', '.venv', 'node_modules', '.vscode', '.idea'].includes(item.name)) continue;
      if (item.isFile() && (/^(?:\.DS_Store|Thumbs\.db|\.env(?:\.local)?|\.coverage(?:\..*)?|secrets\.json|credentials\.json)$/.test(item.name)
          || /(?:\.(?:pyc|log|swp|swo|pem|key)|~)$/.test(item.name))) continue;
      const path = resolve(pasta, item.name);
      if (item.isDirectory()) { visitar(path); continue; }
      const src = caminhoInventario(repo, path);
      if (/^plugins\/[^/]+\/hooks\/hooks\.json$/.test(src)) continue; // configuração exclusiva do Claude
      const dst = src.replace(/^(plugins\/[^/]+)\//, '$1/shared/').replace(/\/SKILL\.md$/, '/CONTRATO.md');
      if (!item.isFile() || destinos.get(src) !== dst) ausentes.push(src);
    }
  }
  for (const plugin of readdirSync(resolve(repo, 'plugins'), { withFileTypes: true })) {
    if (plugin.isDirectory()) visitar(resolve(repo, 'plugins', plugin.name), true);
  }
  if (ausentes.length) throw new Error(`fonte sem inventário Codex ou destino incorreto: ${ausentes.join(', ')}`);
}
export function sincronizar({ escrever = false } = {}) {
  const entradas = JSON.parse(readFileSync(resolve(codex, 'resources.json'), 'utf8')).arquivos;
  if (!Array.isArray(entradas) || !entradas.length) throw new Error('inventário de recursos vazio');
  const vistos = new Set();
  const plano = entradas.map(e => {
    if (vistos.has(e.target)) throw new Error(`destino duplicado: ${e.target}`);
    vistos.add(e.target);
    const source = caminho(repo, e.source), target = caminho(codex, e.target);
    if (!lstatSync(source).isFile() || !dentro(repo, realpathSync(source))) throw new Error(`fonte não regular: ${e.source}`);
    return { ...e, targetPath: target, bytes: readFileSync(source) };
  });
  conferirFontes(entradas);
  const erros = [];
  sincronizarRaiz(escrever, erros);
  for (const e of plano) {
    if (escrever) { mkdirSync(dirname(e.targetPath), { recursive: true }); writeFileSync(e.targetPath, e.bytes); }
    else {
      try { if (!readFileSync(e.targetPath).equals(e.bytes)) erros.push(`recurso divergente: ${e.target}`); }
      catch (err) { if (err.code === 'ENOENT') erros.push(`recurso ausente: ${e.target}`); else throw err; }
    }
  }
  // Nenhum recurso extra pode esconder uma cópia obsoleta removida da lista.
  function varrer(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = resolve(dir, e.name);
      if (e.isDirectory()) varrer(p);
      else if (!vistos.has(caminhoInventario(codex, p))) erros.push(`recurso não inventariado: ${caminhoInventario(codex, p)}`);
    }
  }
  for (const plugin of readdirSync(resolve(codex, 'plugins'))) {
    for (const sub of ['shared', 'runtime']) {
      const d = resolve(codex, 'plugins', plugin, sub);
      try { if (lstatSync(d).isDirectory()) varrer(d); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
  }
  if (erros.length) throw new Error(erros.join('\n'));
  return plano.length;
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!['--write', '--check'].includes(process.argv[2])) throw new Error('uso: sync-resources.mjs --write | --check');
    console.log(`${sincronizar({ escrever: process.argv[2] === '--write' })} recursos sincronizados/verificados.`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
