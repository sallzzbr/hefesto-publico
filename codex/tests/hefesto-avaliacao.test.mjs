// Somente formato e recursos distribuídos. A escolha e a resposta exigem sessão real.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const raiz = resolve(import.meta.dirname, '../..');
const ler = (...partes) => readFileSync(resolve(raiz, ...partes), 'utf8');
const guia = 'skills/criar-skill/references/avaliar-comportamento.md';

test('criação e validação encontram o mesmo roteiro na fonte e no pacote Codex', () => {
  const fonte = ler('plugins/hefesto', guia);
  assert.ok(fonte.trim());
  assert.equal(ler('codex/plugins/hefesto/shared', guia), fonte);
  for (const skill of ['criar-skill', 'validar-plugin']) {
    const entrada = 'skills/' + skill + '/SKILL.md';
    assert.ok(ler('plugins/hefesto', entrada).includes('${CLAUDE_PLUGIN_ROOT}/' + guia));
    assert.ok(ler('codex/plugins/hefesto', entrada).includes('](../../shared/' + guia + ')'));
  }
});

test('a matriz da forja contém pedidos naturais distintos e critérios observáveis', () => {
  const pasta = resolve(raiz, 'plugins/hefesto/evals/criar-skill');
  const casos = readdirSync(pasta, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
  const pedidos = new Set();
  for (const nome of ['01-natural', '02-vizinho', '03-reserva', '04-autorizacao']) {
    assert.ok(casos.includes(nome), nome);
  }
  for (const nome of casos) {
    const pedido = ler(pasta, nome, 'prompt.md').trim();
    assert.ok(pedido && !pedidos.has(pedido), nome);
    assert.doesNotMatch(pedido, /\bcriar-skill\b/i);
    pedidos.add(pedido);
    const regras = ler(pasta, nome, 'graders/criteria.md').replaceAll('\r\n', '\n');
    for (const titulo of ['Esperado', 'Score']) {
      const corpo = regras.split(/^## /m).slice(1).find(s => s.startsWith(titulo + '\n'))?.slice(titulo.length);
      assert.ok(corpo?.trim(), nome + ' / ' + titulo);
    }
  }
});
