import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const SCRIPT=resolve(import.meta.dirname,'../skills/dev-loop/scripts/spec-ids.mjs');
function run(t, rows){const dir=mkdtempSync(join(tmpdir(),'odin-spec-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const file=join(dir,'spec.md');writeFileSync(file,`# SPEC: soma\n## Critérios de aceite\n| # | Critério | Teste |\n|---|---|---|\n${rows}\n## Non-goals\nNada mais.\n`);const r=spawnSync(process.execPath,[SCRIPT,file],{encoding:'utf8'});return {...r,json:r.stdout?JSON.parse(r.stdout):null};}
test('extrai IDs da tabela original na ordem e sem deduplicar silenciosamente',t=>{const r=run(t,'| C1 | Soma | `soma.test.js` |\n| C2 | Zero | `soma.test.js` |');assert.equal(r.status,0,r.stderr);assert.deepEqual(r.json.ids,['C1','C2']);});
test('C1 duplicado bloqueia mesmo quando textos são distintos',t=>{const r=run(t,'| C1 | Soma | `soma.test.js` |\n| C1 | Zero | `soma.test.js` |');assert.equal(r.status,1);assert.equal(r.json.ok,false);assert.match(r.json.erros.join(' '),/C1/);});
test('tabela vazia e ID vazio reprovam',t=>{for(const rows of ['', '| | Soma | `soma.test.js` |']){const r=run(t,rows);assert.equal(r.status,1);assert.equal(r.json.ok,false);}});
test('ID pode ser identidade de critério; duplicá-lo não equivale a outro cabeçalho',t=>{
 const r=run(t,'| C1 | Soma | teste |\n| ID | Zero | teste |\n| ID | Negativo | teste |');
 assert.equal(r.status,1);assert.deepEqual(r.json.ids,['C1','ID','ID']);assert.match(r.json.erros.join(' '),/ID repetido: ID/);
});
test('tabela de subseção não é parte da tabela de critérios',t=>{
 const r=run(t,'| C1 | Soma | teste |\n\n### Casos de borda\n| Entrada | Resultado |\n|---|---|\n| 0 | zero |');
 assert.equal(r.status,0);assert.deepEqual(r.json.ids,['C1']);
});

test('verificação complementar vem somente da coluna explícita, sem confundir teste com revisão humana',t=>{
 const dir=mkdtempSync(join(tmpdir(),'odin-manual-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'spec.md');
 writeFileSync(file,'# SPEC\n## Critérios de aceite\n| # | Critério | Teste | Verificação complementar |\n|---|---|---|---|\n| C1 | soma | `soma.test.js` a escrever | |\n| C2 | visual | | revisar contraste |\n');
 const r=spawnSync(process.execPath,[SCRIPT,file],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 assert.deepEqual(JSON.parse(r.stdout).verificacoesComplementares,{C2:'revisar contraste'});
});

test('coluna de verificação complementar duplicada é ambígua e bloqueia',t=>{
 const dir=mkdtempSync(join(tmpdir(),'odin-coluna-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'spec.md');
 writeFileSync(file,'# SPEC\n## Critérios de aceite\n| # | Critério | Verificação complementar | Verificação complementar |\n|---|---|---|---|\n| C1 | soma | | revisar tela |\n');
 const r=spawnSync(process.execPath,[SCRIPT,file],{encoding:'utf8'});
 assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).ok,false);
});

// Tipo do critério (2.6.0): a SPEC aprovada classifica reprodução × preservação; o agente que
// escreve os testes não decide. Ausência da coluna = tudo reprodução.
function runTabela(t, tabela){const dir=mkdtempSync(join(tmpdir(),'odin-tipo-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const file=join(dir,'spec.md');writeFileSync(file,`# SPEC\n## Critérios de aceite\n${tabela}\n`);const r=spawnSync(process.execPath,[SCRIPT,file],{encoding:'utf8'});return {...r,json:JSON.parse(r.stdout)};}
test('coluna Tipo classifica reprodução e preservação, com acento e caixa livres, e célula vazia vira reprodução',t=>{
 const r=runTabela(t,'| # | Critério | Tipo | Teste |\n|---|---|---|---|\n| C1 | corrige | Reprodução | a |\n| C2 | mantém | preservacao | b |\n| C3 | outro |  | c |');
 assert.equal(r.status,0,r.stderr);
 assert.deepEqual(r.json.tipos,{C1:'reproducao',C2:'preservacao',C3:'reproducao'});
});
test('sem coluna Tipo todos os critérios são reprodução, e o sufixo (P) no texto não é lido',t=>{
 const r=runTabela(t,'| # | Critério | Teste |\n|---|---|---|\n| C1 | soma (R) | a |\n| C2 | zero (P) | b |');
 assert.equal(r.status,0);assert.deepEqual(r.json.tipos,{C1:'reproducao',C2:'reproducao'});
});
test('Tipo inválido, coluna Tipo duplicada ou célula ausente bloqueiam em vez de adivinhar',t=>{
 for(const tabela of ['| # | Critério | Tipo |\n|---|---|---|\n| C1 | x | controle |','| # | Critério | Tipo | Tipo |\n|---|---|---|---|\n| C1 | x | reprodução | preservação |','| # | Critério | Teste | Tipo |\n|---|---|---|---|\n| C1 | x | a |']){
  const r=runTabela(t,tabela);assert.equal(r.status,1,tabela);assert.equal(r.json.ok,false);assert.match(r.json.erros.join(' '),/Tipo/);
 }
});

test('lê a declaração de testes legados na SPEC e recusa autorização ambígua', t => {
  const tabela = '| # | Critério | Teste |\n|---|---|---|\n| C1 | regra | novo |';
  const secao = '\n## Testes existentes que esta entrega altera\n';
  const cabecalho = '| Arquivo | Caso | Critério | Antes | Depois | Aprovado por |\n|---|---|---|---|---|---|\n';
  const linha = '| `test/legado.test.js` | entrada zero | C1 | rejeita zero | aceita zero | Responsável |';
  const aceito = runTabela(t, tabela + secao + cabecalho + linha);
  assert.equal(aceito.status, 0, aceito.stderr);
  assert.deepEqual(aceito.json.testesLegados, [
    { path: 'test/legado.test.js', caso: 'entrada zero', criterio: 'C1', antes: 'rejeita zero', depois: 'aceita zero', aprovadoPor: 'Responsável' },
  ]);
  assert.deepEqual(runTabela(t, tabela + secao + 'Nenhum, conferido com `rg entrada test/`.').json.testesLegados, []);
  assert.equal(runTabela(t, tabela).status, 0, 'SPECs anteriores seguem válidas');
  for (const invalido of [
    secao, secao + cabecalho + linha.replace('Responsável', ' '),
    secao + cabecalho + linha.replace('C1', 'C9'),
    secao + cabecalho + linha.replace('test/legado', '../legado'),
    secao + cabecalho + linha + '\n' + linha,
    secao + 'Nenhum, conferido com rg.' + secao + cabecalho + linha,
  ]) {
    const r = runTabela(t, tabela + invalido);
    assert.equal(r.status, 1, JSON.stringify(r.json));
    assert.match(r.json.erros.join(' '), /testes existentes/i);
  }
});

test('separador curto aceita alinhamento e recusa estrutura inválida com diagnóstico próprio', t => {
 const linhas = ['| # | Critério | Tipo |', '', '| C1 | x | preservação |'];
 const rodar = separador => runTabela(t, [linhas[0], separador, linhas[2]].join('\n'));
 const curto = rodar('|:-|--:|:-:|');
 assert.equal(curto.status, 0);
 assert.deepEqual(curto.json.tipos, { C1: 'preservacao' });
 for (const invalido of ['|---|---|', '|---|xx|---|', '|---||---|']) {
  const r = rodar(invalido);
  assert.equal(r.status, 1);
  assert.match(r.json.erros[0], /separador Markdown inválido/);
  assert.doesNotMatch(r.json.erros[0], /cabeçalho/);
 }
});

// Issue 229: os arquivos de cada unidade saem da célula literal, por script, como os critérios.
const TABELA_C = '| # | Critério | Teste |\n|---|---|---|\n| C1 | regra | novo |';
const UNIDADES = '\n## Unidades de trabalho (paralelizáveis)\n| # | Unidade | Arquivos/área | Contrato/interface com as outras | Critérios que cobre |\n|---|---|---|---|---|\n';
test('coluna de arquivos com caminhos completos sai igual à da SPEC, na ordem, com diretório e comentário fora das crases', t => {
  const r = runTabela(t, TABELA_C + UNIDADES +
    '| U1 | layout | `apps/app/app/_layout.tsx`, `apps/app/__tests__/layout.test.tsx` (só o setup) | n/a | C1 |\n' +
    '| **U2** | modais | src/modais/ ./src/x.ts; src/y.ts | consome U1 | C1 |');
  assert.equal(r.status, 0, JSON.stringify(r.json));
  assert.deepEqual(r.json.unidades, [
    { id: 'U1', arquivos: ['apps/app/app/_layout.tsx', 'apps/app/__tests__/layout.test.tsx'] },
    { id: 'U2', arquivos: ['src/modais/', 'src/x.ts', 'src/y.ts'] },
  ]);
});
test('SPEC sem seção de unidades, com unidades em prosa ou com cabeçalho fora do template não devolve unidades', t => {
  for (const resto of ['', '\n## Unidades de trabalho\nU1 cuida de src/a.js.\n',
    '\n## Unidades de trabalho\n| Unidade | Arquivos |\n|---|---|\n| U1 | src/a.js |\n',
    '\n## Unidades de trabalho\n| # | Unidade | Contrato |\n|---|---|---|\n| U1 | a | n/a |\n']) {
    const r = runTabela(t, TABELA_C + resto);
    assert.equal(r.status, 0, resto);
    assert.equal(Object.hasOwn(r.json, 'unidades'), false, resto);
  }
});
test('célula de arquivos inválida ou ambígua bloqueia com a unidade e o motivo', t => {
  const casos = [
    ['| U1 | a | | n/a | C1 |', /U1 vazia/],
    ['| U1 | a | `src/a.js` e src/b.js | n/a | C1 |', /U1 ambígua.*src\/b\.js/],
    ['| U1 | a | `src/a.js | n/a | C1 |', /U1 com crase sem par/],
    ['| U1 | a | `../fora.js` | n/a | C1 |', /U1 com caminho inválido/],
    ['| U1 | a | `/abs/a.js` | n/a | C1 |', /U1 com caminho inválido/],
    ['| U1 | a | `src/*.js` | n/a | C1 |', /U1 com caminho inválido/],
    ['| U1 | a | `src/a.js` | n/a | C1 |\n| U1 | b | `src/b.js` | n/a | C1 |', /ID de unidade repetido: U1/],
    ['| U1 | a | `src/a.js` | C1 |', /U1 com número de colunas/],
  ];
  for (const [linha, erro] of casos) {
    const r = runTabela(t, TABELA_C + UNIDADES + linha);
    assert.equal(r.status, 1, linha);
    assert.equal(r.json.ok, false);
    assert.match(r.json.erros.join(' '), erro, linha);
  }
  for (const estrutura of [
    UNIDADES + '| U1 | a | `src/a.js` | n/a | C1 |\n\n| # | Arquivos |\n|---|---|\n| U2 | `src/b.js` |',
    '\n## Unidades de trabalho\n| # | Arquivos | Arquivos/área |\n|---|---|---|\n| U1 | `a.js` | `b.js` |',
    UNIDADES + '| U1 | a | `src/a.js` | n/a | C1 |' + '\n## Unidades de trabalho\n',
  ]) {
    const r = runTabela(t, TABELA_C + estrutura);
    assert.equal(r.status, 1, estrutura);
    assert.match(r.json.erros.join(' '), /Unidades de trabalho/);
  }
});
test('formas comuns em SPEC de projeto real seguem válidas: ID numérico, rota dinâmica, tabela extra na seção e comentário com ponto', t => {
  const r = runTabela(t, TABELA_C + UNIDADES +
    '| 1 | rotas | `app/[id].tsx`, `pages/blog/[slug]/index.tsx`, `app/(auth)/` | n/a | C1 |\n' +
    '| U1.1 | doc | `docs/a.md` (ex.: v2.0, e.g. a seção 3.2) | n/a | C1 |\n' +
    '\nOrdem de execução:\n\n| Ordem | Unidade |\n|---|---|\n| 1 | U1.1 |');
  assert.equal(r.status, 0, JSON.stringify(r.json));
  assert.deepEqual(r.json.unidades, [
    { id: '1', arquivos: ['app/[id].tsx', 'pages/blog/[slug]/index.tsx', 'app/(auth)/'] },
    { id: 'U1.1', arquivos: ['docs/a.md'] },
  ]);
  const ambiguo = runTabela(t, TABELA_C + UNIDADES + '| U1 | a | `src/a.js` e package.json | n/a | C1 |');
  assert.equal(ambiguo.status, 1);
  assert.match(ambiguo.json.erros.join(' '), /U1 ambígua.*package\.json/);
});

test('297: arquivo repetido em duas unidades sem contrato bloqueia com as unidades e o caminho', t => {
  const linha = (id, arquivos, contrato) => `| ${id} | x | ${arquivos} | ${contrato} | C1 |\n`;
  const com = (...linhas) => runTabela(t, TABELA_C.replace('| novo |', '| `tests/a.test.js` |') + UNIDADES + linhas.join(''));
  for (const vazio of ['', 'n/a', '-', '—', 'Nenhuma', 'não há', 'Não se aplica', 'Sem contrato.']) {
    const r = com(linha('U1', '`src/a.js`, `src/x.js`', vazio), linha('U2', '`src/b.js`, `./src/a.js`', vazio));
    assert.equal(r.status, 1, vazio);
    assert.match(r.json.erros.join(' '), /src\/a\.js.*U1.*U2.*contrato/, vazio);
    assert.doesNotMatch(r.json.erros.join(' '), /src\/[bx]\.js/, vazio);
  }
  for (const [nome, ...linhas] of [
    ['contrato numa das unidades', linha('U1', '`src/a.js`', 'n/a'), linha('U2', '`src/a.js`', 'consome soma() que a U1 cria')],
    ['mesmo diretório', linha('U1', '`src/a.js`, `src/telas/`', ''), linha('U2', '`src/b.js`, `src/telas/`', '')],
    ['teste citado nos critérios, que o portão congela', linha('U1', '`src/a.js`, `tests/a.test.js`', ''), linha('U2', '`src/b.js`, `tests/a.test.js`', '')],
    ['arquivo repetido na mesma unidade', linha('U1', '`src/a.js`, `src/a.js`', ''), linha('U2', '`src/b.js`', '')],
  ]) {
    const r = com(...linhas);
    assert.equal(r.status, 0, nome + ': ' + r.json.erros.join(' '));
  }
  // Tabela sem a coluna de contrato: não há onde ele estar escrito.
  const semColuna = runTabela(t, TABELA_C + '\n## Unidades de trabalho\n| # | Unidade | Arquivos/área | Critérios |\n|---|---|---|---|\n| U1 | a | `src/a.js` | C1 |\n| U2 | b | `src/a.js` | C1 |\n');
  assert.equal(semColuna.status, 1);
});
