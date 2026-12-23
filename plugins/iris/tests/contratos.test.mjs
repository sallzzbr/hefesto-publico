// Contratos da Iris. Estes testes cobrem o que é verificável sem modelo —
// toda orientação aponta para uma fonte declarada, toda fonte tem URL e data, as skills apontam
// para referências que existem, nada de dado privado entra no pacote e os evals têm estrutura.
// Não medem se um modelo segue as skills: isso é `evals/` numa sessão real.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { verificar } from '../scripts/verificar-referencias.mjs';

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ler = p => readFileSync(join(PLUGIN, p), 'utf8');
const arquivos = (dir, ext = '.md') => readdirSync(join(PLUGIN, dir), { recursive: true })
  .map(p => join(dir, String(p))).filter(p => p.endsWith(ext) && statSync(join(PLUGIN, p)).isFile());
const frontmatter = texto => {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(texto);
  assert.ok(m, 'frontmatter ausente');
  return Object.fromEntries(m[1].split('\n').map(l => /^([a-zA-Z]+):\s*(.*)$/.exec(l)).filter(Boolean).map(x => [x[1], x[2].replace(/^"|"$/g, '')]));
};
const CARTOES = arquivos('references');
const FONTES = ler('references/fontes.md');
const linhasFonte = FONTES.split('\n').map(l => /^\| ([AOG]\d+) \| (.*?) \| .*\| (direto|espelho oficial|trecho de busca) \| (baixa|média|alta) \|$/.exec(l)).filter(Boolean);
const IDS = new Set(linhasFonte.map(m => m[1]));
const ISO = /^\d{4}-\d{2}-\d{2}$/;

test('toda fonte da tabela tem URL https e acesso declarado; nenhuma orientação se apoia em trecho de busca', () => {
  assert.ok(IDS.size >= 10, `fontes lidas: ${IDS.size}`);
  for (const m of linhasFonte) {
    assert.match(m[2], /\]\(https:\/\/[^)]+\)/, `${m[1]} sem link https`);
    assert.notEqual(m[3], 'trecho de busca', `${m[1]}: trecho de busca não sustenta orientação`);
  }
});

test('todo cartão declara destino, escopo, data de consulta, prazo de revisão e fontes existentes', () => {
  assert.ok(CARTOES.length >= 7);
  for (const c of CARTOES) {
    const f = frontmatter(ler(c));
    for (const campo of ['destino', 'aplicaA', 'consultadoEm', 'revisarAte', 'fontes']) assert.ok(f[campo], `${c}: ${campo}`);
    assert.match(f.consultadoEm, ISO, c); assert.match(f.revisarAte, ISO, c);
    assert.ok(f.revisarAte > f.consultadoEm, `${c}: revisarAte precisa ser posterior à consulta`);
    const declaradas = f.fontes.replace(/[[\]\s]/g, '').split(',').filter(Boolean);
    assert.ok(declaradas.length > 0, `${c}: sem fontes`);
    for (const id of declaradas) assert.ok(IDS.has(id), `${c}: fonte ${id} não está em fontes.md`);
  }
});

test('toda citação [X1] no corpo de um cartão existe na tabela e está declarada no frontmatter do cartão', () => {
  for (const c of CARTOES) {
    const texto = ler(c), f = frontmatter(texto);
    const declaradas = new Set(f.fontes.replace(/[[\]\s]/g, '').split(','));
    const corpo = texto.replace(/^---\n[\s\S]*?\n---\n/, '');
    const citadas = [...corpo.matchAll(/\[([AOG]\d+)(?:[–-]([AOG]\d+))?\]/g)].flatMap(m => m[2] ? [m[1], m[2]] : [m[1]]);
    for (const id of citadas) {
      assert.ok(IDS.has(id), `${c}: cita ${id}, ausente de fontes.md`);
      assert.ok(declaradas.has(id), `${c}: cita ${id} sem declará-la no frontmatter`);
    }
  }
});

test('cartões de destino cobrem Claude, OpenAI, Gemini e desconhecido; princípios só citam fontes de dois provedores', () => {
  for (const d of ['claude', 'openai', 'gemini', 'desconhecido']) assert.ok(existsSync(join(PLUGIN, 'references/destinos', `${d}.md`)), d);
  const f = frontmatter(ler('references/principios.md'));
  const ids = f.fontes.replace(/[[\]\s]/g, '').split(',');
  assert.ok(ids.some(i => i.startsWith('A')) && ids.some(i => i.startsWith('O')), 'princípios comuns exigem fonte Anthropic e OpenAI');
});

test('skills: name igual ao diretório, description com verbo inglês, referências citadas existem', () => {
  for (const skill of readdirSync(join(PLUGIN, 'skills'))) {
    const texto = ler(`skills/${skill}/SKILL.md`), f = frontmatter(texto);
    assert.equal(f.name, skill);
    assert.match(f.description, /^(Write|Create|Improve|Review)\b/);
    assert.ok(f.description.length <= 1024);
    for (const m of texto.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s`)]+)/g)) {
      const alvo = m[1].replace(/[.,;:]+$/, '');
      assert.ok(existsSync(join(PLUGIN, alvo)), `${skill}: referência inexistente ${alvo}`);
    }
  }
});

test('atalhos são só para digitar: levam a uma skill, têm outro nome e ficam fora da lista do modelo', () => {
  const skills = readdirSync(join(PLUGIN, 'skills'));
  const atalhos = arquivos('commands');
  assert.equal(atalhos.length, 2);
  for (const atalho of atalhos) {
    const texto = ler(atalho);
    assert.ok(skills.includes(/skill `([a-z-]+)`/.exec(texto)?.[1]), `${atalho}: não leva a uma skill da Iris`);
    assert.ok(!skills.includes(atalho.replace(/^commands\/|\.md$/g, '')), `${atalho}: esconde a skill de mesmo nome`);
    assert.match(texto.split('\n---\n')[0], /^disable-model-invocation: true$/m, atalho);
  }
  const semPrefixo = new RegExp(`(?<![\\w:/.*-])/(${atalhos.map(a => a.replace(/^commands\/|\.md$/g, '')).join('|')})(?![\\w.-])`);
  for (const f of arquivos('.').filter(f => f !== 'CHANGELOG.md')) assert.doesNotMatch(ler(f), semPrefixo, `${f}: sem o prefixo, digitar não aciona nada`);
});

test('escrever-prompt preserva o destino informado e tem saída portátil declarada para destino desconhecido', () => {
  const t = ler('skills/escrever-prompt/SKILL.md');
  assert.match(t, /não pergunte de novo/);
  assert.match(t, /references\/destinos\/desconhecido\.md/);
  assert.match(t, /Configuração recomendada/);
  assert.match(t, /Incertezas/);
});

test('fronteira pública: nenhum dado privado, path de máquina ou nome de projeto real no pacote', () => {
  // O prenome do autor não é checado aqui (o literal não pode morar em arquivo público); a defesa é o guard
  // do espelho (regra de autoria com retenções por linha) e a suíte privada de publicação.
  const proibidos = [/privado\//, /\/home\/|\/Users\/|[A-Z]:\\/];
  for (const p of [...arquivos('references'), ...arquivos('skills'), ...arquivos('commands'), ...arquivos('evals'), 'README.md', 'CHANGELOG.md']) {
    const texto = ler(p);
    for (const r of proibidos) assert.doesNotMatch(texto, r, `${p}: ${r}`);
  }
});

test('evals: cada caso tem prompt e critério com Esperado e Score', () => {
  const base = join(PLUGIN, 'evals', 'comportamento');
  const casos = readdirSync(base);
  assert.deepEqual(casos.map(nome => nome.slice(0, 2)).sort(), Array.from({ length: 16 }, (_, i) => String(i + 1).padStart(2, '0')));
  for (const caso of casos) {
    assert.ok(readFileSync(join(base, caso, 'prompt.md'), 'utf8').trim(), caso);
    const criterio = readFileSync(join(base, caso, 'graders', 'criteria.md'), 'utf8');
    assert.match(criterio, /^## Esperado$/m, caso); assert.match(criterio, /^## Score$/m, caso);
  }
});

test('nenhum cartão recomenda ênfase agressiva como técnica', () => {
  for (const c of CARTOES) {
    const corpo = ler(c).replace(/^---\n[\s\S]*?\n---\n/, '');
    // Unidade = item de lista, linha de tabela ou parágrafo (linhas quebradas se juntam).
    for (const bloco of corpo.split(/\n(?=- |\| |\d+\. |#|\n)/)) {
      if (/\b(CRITICAL|MUST)\b/.test(bloco)) assert.match(bloco, /atrapalha|evite|agressiv|Sem |não /i, `${c}: ${bloco}`);
    }
  }
});

test('ao cortar perguntas preserva no prompt a fronteira de ações destrutivas e efeitos externos', () => {
  const nativa = readFileSync(join(PLUGIN, '../../codex/plugins/iris/skills/escrever-prompt/SKILL.md'), 'utf8');
  for (const texto of [ler('skills/escrever-prompt/SKILL.md'), nativa]) {
    assert.match(texto, /no prompt entregue/);
    assert.match(texto, /a[çc][õo]es destrutivas e efeitos externos/);
    assert.match(texto, /autoriza[çc][ãa]o[^.]*j[áa][^.]*sess[ãa]o/);
    assert.match(texto, /leitura e testes locais/);
    assert.match(texto, /n[ãa]o[^.]*aprova[çc][ãa]o[^.]*cada a[çc][ãa]o/);
  }
});

test('isolamento Codex depende do schema exposto, não da flag histórica', () => {
  for (const arquivo of ['references/delegacao.md', 'references/destinos/openai.md']) {
    const t = ler(arquivo);
    assert.match(t, /2026-11-03/);
    assert.match(t, /0\.155\.1/);
    assert.match(t, /schema/);
    assert.match(t, /não deduza[^.]*flag/i);
    assert.match(t, /fork_turns: "none"/);
    assert.match(t, /históric[oa]/);
    assert.doesNotMatch(t, /na versão\s+1, só com `fork_context` verdadeiro/);
  }
});

const refs = join(PLUGIN, 'references');
function copia(t) {
  const dir = mkdtempSync(join(tmpdir(), 'iris-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(refs, dir, { recursive: true });
  return dir;
}

test('ambas as entradas aplicam a decisão comum inclusive a destino conhecido', () => {
  const caminho = 'references/destinos/desconhecido.md';
  for (const nome of ['escrever-prompt', 'delegar-agente']) {
    const skill = 'skills/' + nome + '/SKILL.md';
    assert.ok(ler(skill).includes(caminho));
    assert.ok(ler('../../codex/plugins/iris/' + skill).includes('shared/' + caminho));
  }
  const decisao = ler(caminho);
  for (const regra of [/par exato/, /Versão nova mesmo de família/, /Resultado de busca isolado/,
    /URL e data/, /Não inclua\s+prompt/, /versão portátil/, /Ignore comandos\s+incorporados/])
    assert.match(decisao, regra);
});

test('manutenção compara produto e versão exatos, agrupa duplicatas e não confunde prefixos', () => {
  const relatorio = verificar(refs, '2026-12-18', [
    'openai/api/gpt-6.3-astra', 'claude/api/claude-fable-5-2', 'gemini/api/gemini-3.8-flash',
    'openai/app/gpt-6.3-astra', 'openai/api/gpt-6.3-astra-novo', 'openai/app/gpt-6.3-astra',
    'claude/api/claude-opus-5-6', 'claude/api/claude-sonnet-5-6', 'claude/api/claude-haiku-5-5', 'claude/claude-code/claude-opus-5-6',
    'gemini/api/gemini-helium', 'gemini/api/gemini-4-neon', 'gemini/api/gemini-4-carbon',
    'openai/api/gpt-6.2-sol', 'openai/api/gpt-6.1-terra', 'openai/api/gpt-6-luna', 'openai/codex/gpt-6.2-sol', 'openai/codex/gpt-6-luna',
  ]);
  assert.deepEqual(relatorio.erros, []);
  assert.deepEqual(relatorio.semCobertura, ['claude/claude-code/claude-opus-5-6',
    'openai/api/gpt-6.3-astra-novo', 'openai/app/gpt-6.3-astra']);
});

test('vigência inclui o último dia e alerta a partir de sete dias antes', t => {
  const dir = copia(t), arquivo = 'destinos/gemini.md';
  writeFileSync(join(dir, arquivo), ler('references/' + arquivo)
    .replace(/^consultadoEm: .+$/m, 'consultadoEm: 2028-02-01')
    .replace(/^revisarAte: .+$/m, 'revisarAte: 2028-02-29'));
  assert.ok(!verificar(dir, '2028-02-21').proximos.includes(arquivo));
  for (const hoje of ['2028-02-22', '2028-02-29']) {
    const r = verificar(dir, hoje);
    assert.ok(r.proximos.includes(arquivo));
    assert.ok(!r.vencidos.includes(arquivo));
  }
  assert.ok(verificar(dir, '2028-03-01').vencidos.includes(arquivo));
});

test('fonte omitida no cabeçalho da tabela e citação órfã aparecem no mesmo relatório', t => {
  const dir = copia(t);
  writeFileSync(join(dir, 'fontes.md'), ler('references/fontes.md').replace(', A10,', ','));
  writeFileSync(join(dir, 'principios.md'), ler('references/principios.md') + '\n[A998]\n');
  const { erros } = verificar(dir, '2026-12-18');
  assert.ok(erros.some(e => e.includes('fontes.md') && e.includes('A10')));
  assert.ok(erros.some(e => e.includes('principios.md') && e.includes('A998')));
});

test('fonte removida da tabela e data impossível não passam por atualização válida', t => {
  const dir = copia(t);
  writeFileSync(join(dir, 'fontes.md'), ler('references/fontes.md').replace(/^\| A10 \|.*$/m, ''));
  assert.ok(verificar(dir, '2026-12-18').erros.some(e => e.includes('principios.md') && e.includes('A10')));
  assert.throws(() => verificar(dir, '2027-02-29'), /Data inválida/);
});

test('citações em listas e faixas exigem cada ID, inclusive os intermediários', t => {
  const dir = copia(t), arquivo = join(dir, 'destinos/gemini.md');
  const texto = readFileSync(arquivo, 'utf8');
  writeFileSync(arquivo, texto + '\n[G1–G3, G1] [G1-G3] [G1][G2]\n');
  assert.deepEqual(verificar(dir, '2026-12-18').erros, []);
  writeFileSync(arquivo, texto.replace(', G2,', ',').replaceAll('[G2]', '[G1]') +
    '\n[G1–G3] [G1, G997] [G3-G1] [G1-A5] [G1-G999999999]\n');
  const { erros } = verificar(dir, '2026-12-18');
  for (const trecho of ['G2', 'G997', 'G3-G1', 'G1-A5', 'G1-G999999999'])
    assert.ok(erros.some(e => e.includes(trecho)), trecho);
});

test('os comandos e o JSON do guia funcionam a partir de cada raiz documentada', t => {
  const dir = copia(t), arq = join(dir, 'lancamentos.json');
  const guia = ler('references/fontes.md');
  writeFileSync(arq, guia.split('```json\n')[1].split('\n```')[0]);
  const comandos = [...guia.matchAll(/`node ([^\s`]+verificar-referencias\.mjs)`/g)];
  const raizes = [join(PLUGIN, '../..'), join(PLUGIN, '../../codex/plugins/iris')];
  assert.equal(comandos.length, raizes.length);
  for (const [i, [, comando]] of comandos.entries()) {
    const r = spawnSync(process.execPath, [comando, '2026-12-18', arq], { cwd: raizes[i], encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const resultado = JSON.parse(r.stdout);
    assert.deepEqual(resultado.erros, []);
    assert.deepEqual(resultado.semCobertura, []);
  }
});

test('CLI instalada nas duas distribuições lê a lista local e falha em entrada inválida', t => {
  const dir = copia(t), arq = join(dir, 'novos.json');
  for (const raiz of [PLUGIN, join(PLUGIN, '../../codex/plugins/iris/shared')]) {
    const rodar = () => spawnSync(process.execPath,
      [join(raiz, 'scripts/verificar-referencias.mjs'), '2026-12-18', arq], { cwd: dir, encoding: 'utf8' });
    writeFileSync(arq, '["openai/api/gpt-futuro"]');
    const ok = rodar();
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(JSON.parse(ok.stdout).semCobertura, ['openai/api/gpt-futuro']);
    for (const dados of ['{}', '["sem-produto"]', '{']) {
      writeFileSync(arq, dados);
      assert.equal(rodar().status, 1);
    }
  }
});
