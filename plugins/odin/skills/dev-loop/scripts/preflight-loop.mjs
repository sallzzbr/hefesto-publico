#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LENTES = { economico: 1, balanceado: 2, maximo: 3 };
const LIMITE_ITERACOES = 3;
const LIMITE_CONSULTAS = 2;
const TAMANHO_LOTE = 4;
const MARCA = /^const REVISAO_HARNESS = 'sha256:([a-f0-9]{64}|RECALCULAR)'$/m;

export function estimar({ perfil, unidades, iteracoes, testesExecutaveis, limiteRuntime }) {
  if (!Object.hasOwn(LENTES, perfil) || !Number.isSafeInteger(unidades) || unidades < 1 ||
      !Number.isInteger(iteracoes) || iteracoes < 1 || iteracoes > LIMITE_ITERACOES ||
      typeof testesExecutaveis !== 'boolean' ||
      (limiteRuntime !== undefined && (!Number.isSafeInteger(limiteRuntime) || limiteRuntime < 1))) {
    throw new Error('custo exige perfil válido, unidades positivas, 1 a 3 iterações, testesExecutaveis booleano e limiteRuntime positivo quando conhecido');
  }
  const lentes = LENTES[perfil];
  const fixas = ['spec:ids', 'spec:validar', 'spec:inventario', 'tdd:portao'];
  if (testesExecutaveis) fixas.push('tdd:vermelho', 'tdd:inventario');

  const chamadasPorIteracao = unidades + lentes + 2; // Implementar, lentes, Validar e Auditar.
  const medicaoDeMutacao = perfil !== 'economico' && testesExecutaveis;
  const piso = fixas.length + iteracoes * chamadasPorIteracao;
  const maximoConsultasPorIteracao = unidades * LIMITE_CONSULTAS;
  const maximoChamadasConsultaPorIteracao = 2 * maximoConsultasPorIteracao;
  const limiteOperarios = Math.min(unidades, perfil === 'economico' ? 1 : TAMANHO_LOTE);
  return {
    perfil, unidades, iteracoes, lentes, fixas, chamadasPorIteracao, piso,
    medicaoDeMutacao, chamadasAoFecharNaIteracao: piso + Number(medicaoDeMutacao),
    maximoConsultasPorIteracao, maximoChamadasConsultaPorIteracao,
    tetoAteTresIteracoesComConsultas: fixas.length + LIMITE_ITERACOES *
      (chamadasPorIteracao + maximoChamadasConsultaPorIteracao + Number(medicaoDeMutacao)),
    concorrencia: {
      limiteOdin: limiteOperarios, limiteRuntime: limiteRuntime ?? null,
      efetiva: limiteOperarios === 1 ? 1 : limiteRuntime === undefined ? null : Math.min(limiteOperarios, limiteRuntime),
    },
  };
}

export function revisaoHarness(fonte) {
  const texto = fonte.replaceAll('\r\n', '\n');
  const marca = MARCA.exec(texto);
  if (!marca) throw new Error('marca de revisão ausente no harness');
  const revisao = 'sha256:' + createHash('sha256')
    .update(texto.replace(MARCA, "const REVISAO_HARNESS = 'sha256:RECALCULAR'")).digest('hex');
  return { revisao, gravada: 'sha256:' + marca[1] };
}

const lerJson = arquivo => JSON.parse(readFileSync(arquivo, 'utf8'));

export function instalacao(plataforma, raizCarregada, raizMarketplace) {
  if (!['claude', 'codex'].includes(plataforma)) throw new Error('plataforma deve ser claude ou codex');
  const manifesto = plataforma === 'claude' ? '.claude-plugin/plugin.json' : '.codex-plugin/plugin.json';
  const raiz = realpathSync(raizCarregada);
  const lerVersao = pasta => {
    const { name, version } = lerJson(join(pasta, manifesto));
    if (name !== 'odin' || typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
      throw new Error('manifesto instalado deve identificar odin e uma versão de release X.Y.Z');
    }
    return version;
  };
  const versaoPlugin = lerVersao(raiz);
  const caminhoHarness = join(raiz, plataforma === 'codex' ? 'shared' : '', 'skills/dev-loop/harness/loop.mjs');
  const fonte = readFileSync(caminhoHarness, 'utf8');
  const identidade = MARCA.test(fonte) ? revisaoHarness(fonte) : null;
  if (identidade && identidade.revisao !== identidade.gravada) {
    throw new Error('a revisão gravada diverge do conteúdo do harness carregado');
  }

  let versaoMarketplace = null;
  if (raizMarketplace) {
    const raizLocal = realpathSync(raizMarketplace);
    const caminho = plataforma === 'claude' ? '.claude-plugin/marketplace.json' : '.agents/plugins/marketplace.json';
    const marketplace = lerJson(join(raizLocal, caminho));
    const entrada = marketplace.plugins?.find(item => item.name === 'odin');
    const origem = plataforma === 'claude' ? entrada?.source : entrada?.source?.path;
    if (marketplace.name !== 'hefesto' || !['./plugins/odin', './codex/plugins/odin'].includes(origem)) {
      throw new Error('marketplace local não aponta para um pacote Odin do Hefesto');
    }
    versaoMarketplace = lerVersao(join(raizLocal, origem));
  }
  const partes = versaoMarketplace?.split('.').map(Number);
  const comparacao = versaoPlugin.split('.').map((valor, i) => (partes?.[i] ?? Number(valor)) - Number(valor)).find(Boolean);
  return { plataforma, versaoPlugin, revisao: identidade?.revisao ?? null, caminhoHarness, versaoMarketplace,
    aviso: comparacao > 0 ? 'Marketplace local tem Odin mais novo. Atualize o plugin, abra uma nova sessão e confira novamente.' : null };
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [modo, ...args] = process.argv.slice(2);
  try {
    let dados;
    if (modo === 'custo' && args.length === 1) dados = estimar(JSON.parse(args[0]));
    else if (modo === 'instalacao' && (args.length === 2 || args.length === 3)) dados = instalacao(...args);
    else if (modo === 'revisao' && args.length === 1) dados = revisaoHarness(readFileSync(args[0], 'utf8'));
    else throw new Error('uso: preflight-loop.mjs custo <json> | instalacao <claude|codex> <raiz-carregada> [raiz-marketplace-local] | revisao <loop.mjs>');
    console.log(JSON.stringify(dados));
  } catch (erro) {
    console.error(erro.message);
    process.exitCode = 1;
  }
}
