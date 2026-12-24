import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathsDoComandoDeHashes } from './quality-fixtures.mjs';
import { DEFAULTS as defaults } from './fixtures-harness.mjs';
import { ARGS, rodarMutar, TESTE } from './mutar-fixtures.mjs';

export const scripts = resolve(import.meta.dirname, '../../skills/dev-loop/scripts');
const apoio = 'tests/apoio.js';
const raiz = 'a.test.js';
const vizinho = 'pkg/a.test.js';
export const specPath = 'docs/plans/spec.md';
export const validar = 'node --test ' + TESTE;
const teste = (nome, expressao) => `require('node:test')('${nome}', () => { ${expressao} });\n`;
const forte = (nome, prefixo) => teste(nome, `require('node:assert/strict').equal(require('${prefixo}src/a.js')(0), true)`);
export const confirmacao = 'A entrada zero deve ser aceita e a troca passa a recusá-la.';

export async function entrega(t, { comando = 'node --test a.test.js', autor = 'U1', area1 = './src/a.js', area2 = 'src/b.js', manual = false, correcaoExtra = false, equivalencia, reforcar = true, tardia = false, duasTrocas = false, intervir = {}, transporte, diretorioScripts = scripts, validacoes = [validar] } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'odin-entrega-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const escrever = (path, valor) => writeFileSync(join(root, path), valor);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  delete env.NODE_TEST_CONTEXT;
  const exec = (bin, argv) => execFileSync(bin, argv, { cwd: root, env, encoding: 'utf8' });
  const helper = (nome, ...argv) => JSON.parse(exec(process.execPath, [join(diretorioScripts, nome + '.mjs'), ...argv]));
  const hashes = paths => ({ hashesDosTestes: helper('hashes-testes', JSON.stringify(paths)) });
  const impressao = (excluidos, novos) => helper('hashes-testes', '--impressao', JSON.stringify(excluidos), JSON.stringify(novos)).impressao;
  for (const dir of ['src', 'pkg', 'tests', 'docs/plans']) mkdirSync(join(root, dir), { recursive: true });
  exec('git', ['init', '-q']);
  escrever('src/a.js', 'module.exports = () => null;\n');
  escrever('src/b.js', 'module.exports = 0;\n');
  escrever(vizinho, forte('a.test.js vizinho', '../'));
  escrever(specPath, 'Critério C2: conferir contraste no preview.\n');
  exec('git', ['add', '.']);
  exec('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base']);
  const baseRef = exec('git', ['rev-parse', 'HEAD']).trim();
  const args = { ...ARGS, origemBase: { step5: baseRef }, workspaceRoot: root, scriptsDir: diretorioScripts, validacoes };
  const medidas = [];
  const execucoes = [];
  const julgamentos = [];
  const executarTeste = (p, opts) => {
    const comandoRecebido = /- T1 \([^\n)]+\): `([^`\n]+)`/.exec(p)[1];
    const r = spawnSync(comandoRecebido, { cwd: root, env, shell: true, encoding: 'utf8' });
    assert.match(r.stdout, /C1/);
    execucoes.push([opts.label, r.status]);
    return [{ teste: 'T1', exitZero: r.status === 0, casos: 1, resultadosDosCasos: [{ nome: 'C1', resultado: r.status ? 'assercao' : 'passou' }], tipoFalha: r.status ? 'assercao' : 'nenhuma', resumo: r.status ? 'AssertionError: tipo esperado boolean' : 'C1 passou' }];
  };
  const jsonDoPedido = p => JSON.parse(execFileSync(p.match(/\x60\x60\x60bash\n\s*(.*?)\n/)[1], { cwd: root, env, shell: true, encoding: 'utf8' }));
  const { resultado, chamadas, fases } = await rodarMutar({ args, transporte, overrides: {
    'spec:ids': () => ({ ...defaults['spec:ids'](), ...(manual && { ids: ['C1', 'C2'], tipos: { C1: 'reproducao', C2: 'reproducao' }, verificacoesComplementares: { C2: 'conferir contraste no preview' } }) }),
    'spec:validar': () => {
      const spec = defaults['spec:validar']();
      spec.validacoesDaSpec = validacoes;
      if (manual) spec.criterios.push({ id: 'C2', texto: 'contraste legível' });
      spec.unidades = [{ ...spec.unidades[0], arquivos: area1, criterios: spec.criterios.map(c => c.id) }, { id: 'U2', titulo: 'segunda', arquivos: area2, criterios: ['C1'] }];
      return spec;
    },
    'tdd:portao': () => {
      escrever(apoio, 'exports.tipo = "boolean";\n');
      const saida = duasTrocas ? "require('../src/a.js')(1)?.[0]" : "require('../src/a.js')(1)";
      escrever(TESTE, teste('C1', "require('node:assert/strict').equal(typeof " + saida + ", require('./apoio').tipo)"));
      return { ...defaults['tdd:portao'](), apoio: [apoio] };
    },
    'tdd:vermelho': (o, c, p) => ({ ...defaults['tdd:vermelho'](o), execucoes: executarTeste(p, o), ...hashes([TESTE, apoio]), alteracoes: { comparadoCom: baseRef, sha: baseRef, alterados: [TESTE, apoio], adicionados: [TESTE, apoio] } }),
    'impl:': (o, c, prompt) => {
      const id = o.label.split(':')[1];
      const rodada = c.filter(p => p.label === o.label).length;
      if (rodada === 1 && id === 'U1') escrever('src/a.js', duasTrocas ? 'module.exports = n => [n >= 0, n >= 0];\n' : 'module.exports = n => n >= 0;\n');
      const privada = 'const aceita = n => n >= 1;\n';
      if (rodada === 1 && id === 'U2') escrever('src/b.js', (equivalencia ? privada : '') + (tardia ? 'module.exports = [0, 0];\n' : 'module.exports = 1;\n'));
      const arquivosTocados = rodada === 1 ? [id === 'U1' ? 'src/a.js' : 'src/b.js'] : [];
      const reforcos = [];
      if (correcaoExtra && rodada === 3 && id === 'U2') { escrever('src/b.js', 'module.exports = 2;\n'); arquivosTocados.push('src/b.js'); }
      if (equivalencia === 'mudou' && rodada === 2 && id === 'U2') {
        escrever('src/b.js', privada + 'module.exports = aceita;\n');
        arquivosTocados.push('src/b.js');
      }
      if (tardia && id === 'U2' && [2, 3].includes(rodada)) {
        assert.ok(prompt.includes('corrigir o índice ' + (rodada - 2)));
        escrever('src/b.js', 'module.exports = ' + (rodada === 2 ? '[2, 0]' : '[2, 3]') + ';\n');
        arquivosTocados.push('src/b.js');
      }
      if (reforcar && medidas.length && rodada >= 2 && id === autor && (!equivalencia || rodada === 2)) {
        escrever(raiz, comando.includes(vizinho) ? teste('a.test.js raiz', '') : forte('a.test.js raiz', './'));
        if (equivalencia === 'producao-indexada') exec('git', ['add', 'src/b.js']);
        if (equivalencia === 'indexada') exec('git', ['add', raiz]);
        arquivosTocados.push(raiz);
        reforcos.push({ path: raiz, comando, mutante: medidas[0].mutantes[0].id });
      }
      intervir.implementacao?.({ unidade: id, rodada, escrever, arquivosTocados, reforcos });
      if (o.label === 'impl:U1' && rodada === 4) intervir.autoria?.({ escrever, arquivosTocados, reforcos, exec });
      return { ...defaults['impl:'](), arquivosTocados, reforcos };
    },
    'validar:': (o, c, p) => {
      exec(process.execPath, ['--test', TESTE]);
      return { ...defaults['validar:'](o), execucoes: executarTeste(p, o), ...hashes(pathsDoComandoDeHashes(p)), qualityInventory: defaults['spec:inventario'](o, c, p).qualityInventory, impressaoWorktree: impressao([specPath], []) };
    },
    'hashes:reforco:': (o, c, p) => hashes(pathsDoComandoDeHashes(p)),
    'reforco:arvore:': (o, c, p) => {
      intervir.conferencia?.(o.label, escrever);
      try { return jsonDoPedido(p); }
      catch { return { impressao: '', semReforcos: '' }; }
    },
    'rev:': o => {
      if (tardia && /^rev:corretude:i[12]$/.test(o.label)) {
        const indice = o.label.endsWith('i1') ? 0 : 1;
        const atual = exec(process.execPath, ['-p', 'require("./src/b.js")[' + indice + ']']).trim();
        assert.equal(atual, '0');
        return { findings: [{ arquivo: 'src/b.js', linha: 1, resumo: 'corrigir o índice ' + indice, cenario: 'O valor medido foi 0 e deve ser ' + (indice + 2), severidade: 'bloqueante', confianca: 'confirmado' }] };
      }
      const achado = intervir.revisao?.(o.label);
      if (achado) return { findings: [achado] };
      if (correcaoExtra && o.label === 'rev:corretude:i2') return { findings: [{ arquivo: 'src/b.js', linha: 1, resumo: 'corrigir o valor de U2', cenario: 'U2 deveria retornar 2', severidade: 'bloqueante', confianca: 'confirmado' }] };
      return { findings: o.label.startsWith('rev:corretude:') ? [{ arquivo: 'src/b.js', linha: 1, resumo: 'observação da segunda unidade', cenario: 'leitura', severidade: 'nao-bloqueante', confianca: 'confirmado' }] : [] };
    },
  }, mutar: c => {
    const resposta = intervir.medicao?.(c, { root, env });
    if (resposta) return resposta;
    const medicao = jsonDoPedido(c.prompt);
    medidas.push(medicao);
    return medicao;
  }, confirmarMutante: ({ prompt, iteracao }) => {
    const primeiraUnidade = prompt.includes('src/a.js:1');
    julgamentos.push([iteracao, primeiraUnidade ? 'U1' : 'U2']);
    if (primeiraUnidade) return { real: reforcar || iteracao === 1, porque: confirmacao };
    return iteracao === 1 ? { real: false, porque: 'A função privada não tem chamadores.' }
      : { real: true, porque: 'Na função exportada a troca rejeita a entrada 1.' };
  } });
  if (!intervir.medicao) assert.ok(medidas.length, JSON.stringify([resultado.fase, resultado.detalhe, resultado.acao]));
  return { resultado, chamadas, fases, medidas, execucoes, julgamentos, root, impressao, escrever };
}
