#!/usr/bin/env node
// Cobra que mudança dentro de um plugin venha com bump de versão dele.
//
// Por que existe: a regra de versionamento do AGENTS.md ("minor ao adicionar skill, patch pra
// ajustes") não tinha gate NENHUM. O `validar.mjs` só confere que `plugin.json` e
// `marketplace.json` estão em sincronia — ninguém verificava se o diff veio acompanhado de
// bump. Era prosa afirmando processo, a mesma família que o resto do cerco combate. E pegou o
// próprio autor: o commit afbd9b8 mexeu em `plugins/odin/tests/` sem subir o odin.
//
// O que conta como mudança que exige bump: qualquer arquivo sob `plugins/<p>/` ou
// `codex/plugins/<p>/`, EXCETO `tests/`. Testes não são contrato publicado — quem instala o
// plugin não os executa —, e exigir bump por teste transformaria o gate em pedágio que se aprende a contornar. A
// fronteira é uma decisão, e está escrita aqui para poder ser discutida em vez de adivinhada.
//
// Pacotes novos e alterados exigem CHANGELOG com a versão publicada.
// O ponto de comparação é o ancestral comum, o mesmo do diff de três pontos.
// Uso: node scripts/verificar-bump.mjs <ref-base>
// No CI: ref-base é a base do PR (`origin/master`) ou o commit anterior, em push.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.argv[2];

if (!base) {
  console.error('ERRO: uso — node scripts/verificar-bump.mjs <ref-base>');
  process.exit(1);
}

const git = (...args) => execFileSync('git', args, { cwd: RAIZ, encoding: 'utf8' }).trim();

let alterados, origem;
try {
  origem = git('merge-base', base, 'HEAD');
  alterados = git('diff', '--no-renames', '--name-only', '-z', origem, 'HEAD').split('\0').filter(Boolean);
} catch (e) {
  console.error(`ERRO: não consegui diffar contra ${base}: ${e.message}`);
  process.exit(1);
}

// A raiz completa distingue plugins homônimos das distribuições Claude e Codex.
// `tests/` só fica isento quando está logo abaixo dessa raiz.
const tocados = new Map();
for (const arquivo of alterados) {
  const m = /^((?:codex\/)?plugins\/[^/]+)\/(.+)$/s.exec(arquivo);
  if (!m) continue;
  if (m[2].startsWith('tests/')) continue;
  const manifesto = m[1].startsWith('codex/') ? '.codex-plugin' : '.claude-plugin';
  tocados.set(m[1], `${m[1]}/${manifesto}/plugin.json`);
}

if (tocados.size === 0) {
  console.log('nenhum plugin tocado fora de tests/ — nada a cobrar.');
  process.exit(0);
}

// O contrato do marketplace usa três componentes numéricos, sem sufixos.
function versaoValida(v) {
  return typeof v === 'string' && /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(v);
}
function aumentou(antes, agora) {
  if (!versaoValida(antes) || !versaoValida(agora)) return false;
  const a = antes.split('.').map(BigInt), b = agora.split('.').map(BigInt);
  const i = a.findIndex((v, n) => v !== b[n]);
  return i !== -1 && b[i] > a[i];
}

const faltando = [];
const semChangelog = [];
const removidos = [];
for (const plugin of [...tocados.keys()].sort()) {
  const manifesto = tocados.get(plugin);
  if (!existsSync(resolve(RAIZ, plugin))) { removidos.push(plugin); continue; }
  if (!existsSync(resolve(RAIZ, manifesto))) {
    console.error(`ERRO: pacote existente sem manifesto ${manifesto}`);
    process.exit(1);
  }
  const novo = !git('ls-tree', '--name-only', origem, '--', manifesto);
  const antes = novo ? null : JSON.parse(git('show', `${origem}:${manifesto}`)).version;
  const agora = JSON.parse(readFileSync(resolve(RAIZ, manifesto), 'utf8')).version;
  if (novo ? !versaoValida(agora) : !aumentou(antes, agora)) {
    faltando.push({ plugin, versao: agora, antes });
    continue;
  }
  const changelog = resolve(RAIZ, `${plugin}/CHANGELOG.md`);
  if (!existsSync(changelog)) {
    semChangelog.push({ plugin, versao: agora });
    continue;
  }
  const linhas = readFileSync(changelog, 'utf8');
  const entrada = new RegExp(`^## ${agora.replaceAll('.', '\\.')}(\\s|$)`, 'm');
  if (!entrada.test(linhas)) semChangelog.push({ plugin, versao: agora });
}

if (faltando.length > 0 || semChangelog.length > 0) {
  console.error('ERRO: gate de bump reprovou:\n');
  for (const f of faltando) {
    console.error(`  ${f.plugin} — alterado sem bump de versão (base ${f.antes}, atual ${f.versao})`);
  }
  for (const f of semChangelog) {
    console.error(
      `  ${f.plugin} — bumpou para ${f.versao} sem entrada \`## ${f.versao}\` no CHANGELOG.md`,
    );
  }
  console.error(
    '\nRegra em AGENTS.md: minor ao adicionar skill, patch pra ajuste, major pra quebra de\n' +
    'contrato. Bump no `plugin.json`; no Claude, sincronize também a entrada de versão\n' +
    'do `marketplace.json`. O marketplace Codex não possui essa versão. Mudança só em `tests/`\n' +
    'não exige bump — se o seu diff é só teste e este gate reprovou, algum arquivo\n' +
    'fora de tests/ entrou junto.\n' +
    'Todo pacote registra a versão no CHANGELOG.md — a explicação da versão\n' +
    'não pode viver só na mensagem de merge.',
  );
  process.exit(1);
}

if (removidos.length) console.log(`pacotes removidos (sem versão atual a cobrar): ${removidos.join(', ')}`);
console.log(`plugins tocados: ${[...tocados.keys()].sort().join(', ')} — todos com bump. ok.`);
