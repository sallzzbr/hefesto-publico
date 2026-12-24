import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
const root = resolve(import.meta.dirname, '..');
const read = path => readFileSync(resolve(root, path), 'utf8');

for (const [plugin, skills] of Object.entries({ hefesto: ['criar-skill', 'criar-plugin'], odin: ['entregar', 'dev-loop'] })) {
  test(`${plugin}: autoria declara dependência Iris verificada na sessão, sem instalação implícita`, () => {
    const contract = read(`plugins/${plugin}/DEPENDENCIAS.md`);
    assert.match(contract, /skills efetivamente disponibilizadas pela sessão/);
    assert.match(contract, /não prova que a skill está habilitada/);
    assert.match(contract, /pare antes de gerar o conteúdo dependente/);
    assert.match(contract, /Não instale, habilite, modifique configuração/);
    for (const skill of skills) {
      const text = read(`plugins/${plugin}/skills/${skill}/SKILL.md`);
      assert.match(text, /\.\.\/\.\.\/DEPENDENCIAS\.md/);
      assert.doesNotMatch(text, /sem ela, monte o brief|iris quando ela estiver disponível/);
    }
  });
}

test('Iris exigida pela autoria integra o inventário de recursos, com seus contratos disponíveis', () => {
  const inventory = JSON.parse(read('resources.json')).arquivos;
  for (const plugin of ['hefesto', 'odin']) {
    assert.ok(inventory.some(x => x.source === 'codex/runtime/DEPENDENCIAS-IRIS.md' && x.target === `plugins/${plugin}/DEPENDENCIAS.md`));
  }
  for (const skill of ['escrever-prompt', 'delegar-agente']) {
    assert.match(read(`plugins/iris/skills/${skill}/SKILL.md`), /RUNTIME\.md/);
    const contrato = read(`plugins/iris/shared/skills/${skill}/CONTRATO.md`);
    assert.match(contrato, new RegExp('^name: '+skill+'$', 'm'));
    assert.match(contrato, /^description: .+/m);
    assert.equal(contrato, read(`../plugins/iris/skills/${skill}/SKILL.md`));
  }
});

// O Codex não instala dependência sozinho: quem copia só o exemplo do Hefesto fica com a forja parada
// em "dependência ausente" (issue 303).
test('os dois READMEs mandam instalar a dependência junto do plugin que precisa dela', () => {
  const precisam = JSON.parse(read('resources.json')).arquivos
    .filter(x => x.source === 'codex/runtime/DEPENDENCIAS-IRIS.md').map(x => x.target.split('/')[1]);
  assert.ok(precisam.length > 0);
  for (const [arquivo, titulo] of [['../README.md', '## Como instalar no Codex'], ['README.md', '## Instalação']]) {
    const secao = read(arquivo).split(`\n${titulo}\n`)[1].split('\n## ')[0];
    const exemplos = [...secao.matchAll(/```sh\n([\s\S]*?)```/g)].map(m => m[1])
      .filter(bloco => precisam.some(p => bloco.includes(`codex plugin add ${p}@hefesto`)));
    assert.ok(exemplos.length > 0, `${arquivo}: nenhum exemplo instala ${precisam.join(' ou ')}`);
    for (const bloco of exemplos) assert.match(bloco, /^codex plugin add iris@hefesto(?: &&)?$/m, `${arquivo}: exemplo sem a Iris`);
    const nomes = precisam.map(p => p[0].toUpperCase() + p.slice(1)).sort().join(' e ');
    assert.ok(secao.includes(`. ${nomes} precisam da Iris. Mimyr precisa do Bragir: para ele, troque também \`iris\` por \`bragir\` na linha anterior. O Codex não instala a dependência sozinho`),
      `${arquivo}: falta dizer quem precisa de quem, e que o Codex não instala sozinho`);
  }
  // Quem só atualiza também pode estar sem ela: a exigência chegou depois de Hefesto e Odin.
  const atualizar = read('../README.md').split('\n## Atualizar\n')[1].split('\n## ')[0].split('\n### Codex\n')[1];
  assert.match(atualizar, /`codex plugin add iris@hefesto`/, 'atualizar no Codex: falta mandar instalar a Iris');
});

test('runtime comum resolve defaults na mesma raiz de consulta e escrita de Odin', () => {
  const runtime = read('runtime/RUNTIME.md');
  assert.match(runtime, /CODEX_HOME.*definido e não vazio/);
  assert.match(runtime, /tanto para leitura quanto para escrita/);
  assert.match(runtime, /arquivo ausente não autoriza fallback/);
  assert.match(read('plugins/titbits/RUNTIME.md'), /CODEX_HOME.*definido e não vazio/);
  assert.match(read('plugins/titbits/RUNTIME.md'), /arquivo ausente não autoriza fallback/);
  const defaults = read('plugins/odin/skills/defaults/SKILL.md');
  assert.match(defaults, /CODEX_HOME/);
  assert.match(defaults, /não procure outra raiz/);
});
