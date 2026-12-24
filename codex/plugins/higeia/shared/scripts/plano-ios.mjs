import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, rmdirSync, statfsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';

const prefixo = 'com.apple.CoreSimulator.SimRuntime.iOS-';
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function planoIos(dispositivos, imagens, tipos, modelo, versao) {
  if (!modelo || !/^\d+\.\d+(?:\.\d+)?$/.test(versao)) throw Error('Informe modelo e versão exatos.');
  const destino = prefixo + versao.replaceAll('.', '-');
  const tiposDoModelo = tipos.filter(t => t.name === modelo);
  if (tiposDoModelo.length !== 1 || !tiposDoModelo[0].identifier) throw Error('Tipo de aparelho desconhecido ou ambíguo.');
  const ios = Object.entries(dispositivos).filter(([runtime]) => runtime.startsWith(prefixo))
    .flatMap(([runtime, aparelhos]) => aparelhos.map(({ udid, name, state, isAvailable, deviceTypeIdentifier }) => ({ udid, name, state, isAvailable, deviceTypeIdentifier, runtime })));
  const candidatas = ios.filter(a => a.runtime === destino && a.deviceTypeIdentifier === tiposDoModelo[0].identifier && a.isAvailable);
  if (candidatas.length !== 1) throw Error('O aparelho solicitado está ausente ou é ambíguo.');
  const manter = candidatas[0];
  const remover = ios.filter(a => a !== manter);
  if (ios.some(a => !uuid.test(a.udid)) || new Set(ios.map(a => a.udid)).size !== ios.length
      || remover.some(a => a.state !== 'Shutdown')) throw Error('Identidade ou estado dos aparelhos requer revisão.');
  const imagensIos = Object.values(imagens).filter(i => i.platformIdentifier === 'com.apple.platform.iphonesimulator');
  if (imagensIos.filter(i => i.runtimeIdentifier === destino && i.state === 'Ready').length !== 1
      || imagensIos.some(i => !uuid.test(i.identifier) || !i.runtimeIdentifier?.startsWith(prefixo))
      || new Set(imagensIos.map(i => i.identifier)).size !== imagensIos.length) throw Error('Registro de imagens ambíguo ou incompleto.');
  const removerImagens = imagensIos.filter(i => i.runtimeIdentifier !== destino);
  if (removerImagens.some(i => !i.deletable || i.state !== 'Ready')) throw Error('Imagem ocupada ou indisponível.');
  return { manter, remover: remover.sort((a, b) => a.udid.localeCompare(b.udid)),
    removerImagens: removerImagens.map(({ identifier, version }) => ({ identifier, version })).sort((a, b) => a.identifier.localeCompare(b.identifier)) };
}

const plataformaIos = 'com.apple.platform.iphonesimulator';

function indexar(inventario) {
  const { devices, runtimes, pairs, imagens } = inventario;
  const objetos = [devices, pairs, imagens];
  if (objetos.some(objeto => !objeto || typeof objeto !== 'object' || Array.isArray(objeto))
      || !Array.isArray(runtimes)) throw Error('O Xcode retornou um inventário incompleto.');
  const dispositivos = indexarDispositivos(devices);
  const pareados = new Set();
  for (const { phone, watch } of Object.values(pairs)) {
    if (!uuid.test(phone?.udid) || !uuid.test(watch?.udid)) throw Error('O Xcode retornou um pareamento incompleto.');
    pareados.add(phone.udid.toUpperCase());
    pareados.add(watch.udid.toUpperCase());
  }
  return { dispositivos, runtimes, pareados, imagens: Object.values(imagens) };
}

function indexarDispositivos(devices) {
  if (!devices || typeof devices !== 'object' || Array.isArray(devices)) {
    throw Error('O Xcode não retornou a lista de dispositivos do conjunto.');
  }
  const dispositivos = new Map();
  for (const [runtime, lista] of Object.entries(devices)) {
    for (const aparelho of lista) {
      const { udid } = aparelho;
      if (!uuid.test(udid) || dispositivos.has(udid.toUpperCase())) throw Error('UDID ausente ou ambíguo no Xcode.');
      dispositivos.set(udid.toUpperCase(), { ...aparelho, runtime });
    }
  }
  return dispositivos;
}

function ids(valores) {
  if (!Array.isArray(valores) || valores.some(valor => typeof valor !== 'string' || !uuid.test(valor))) {
    throw Error('Cada seleção exige um UUID completo.');
  }
  const ordenados = valores.map(valor => valor.toUpperCase()).sort();
  if (new Set(ordenados).size !== ordenados.length) throw Error('Há UUIDs repetidos na seleção.');
  return ordenados;
}

function runtimeDe(inventario, identificador) {
  const encontrados = inventario.runtimes.filter(runtime => runtime.identifier === identificador);
  const runtime = encontrados[0];
  if (encontrados.length !== 1 || runtime.isAvailable !== true || !runtime.buildversion) {
    throw Error('O runtime ' + identificador + ' está indisponível ou é ambíguo.');
  }
  return runtime;
}

function dispositivoDe(inventario, id) {
  const aparelho = inventario.dispositivos.get(id);
  if (!aparelho?.runtime.startsWith(prefixo) || !aparelho.name || !aparelho.deviceTypeIdentifier) {
    throw Error('Dispositivo iOS não identificado: ' + id);
  }
  return aparelho;
}

function preservar(inventario, id) {
  const { name, state, isAvailable, deviceTypeIdentifier, runtime, dataPath } = dispositivoDe(inventario, id);
  if (isAvailable !== true || !['Shutdown', 'Booted'].includes(state) || !dataPath || !isAbsolute(dataPath)) {
    throw Error('O aparelho a preservar não está disponível em estado estável: ' + id);
  }
  return { udid: id, name, state, deviceTypeIdentifier, runtime, build: runtimeDe(inventario, runtime).buildversion, dataPath };
}

export function preverSelecao(inventario, selecao) {
  const indice = indexar(inventario);
  const { dispositivos, imagens, pareados } = indice;
  const preservarIds = ids(selecao.manter);
  const removerIds = ids(selecao.dispositivos);
  const imagemIds = ids(selecao.imagens);
  if (!preservarIds.length || !(removerIds.length || imagemIds.length)) {
    throw Error('Informe ao menos um dispositivo a manter e um alvo para remoção.');
  }

  const manter = preservarIds.map(id => preservar(indice, id));
  const alvos = removerIds.map(id => {
    if (preservarIds.includes(id)) throw Error('O dispositivo a preservar também foi selecionado para remoção: ' + id);
    if (pareados.has(id)) {
      throw Error('O dispositivo está pareado: ' + id);
    }
    const { name, state, isAvailable, deviceTypeIdentifier, runtime, dataPath, dataPathSize, logPath, logPathSize } = dispositivoDe(indice, id);
    if (state !== 'Shutdown') throw Error('O dispositivo precisa estar desligado: ' + id);
    if (typeof dataPath !== 'string' || !isAbsolute(dataPath)
        || (logPath != null && (typeof logPath !== 'string' || !isAbsolute(logPath)))) {
      throw Error('O Xcode não identificou os caminhos dos dados locais: ' + id);
    }
    return { udid: id, name, state, isAvailable, deviceTypeIdentifier, runtime, dataPath,
      dataPathSize: dataPathSize ?? null, logPath: logPath ?? null, logPathSize: logPathSize ?? null };
  });
  const conjuntosAdicionais = imagemIds.length ? inventario.conjuntosAdicionais : {};
  if (!conjuntosAdicionais || typeof conjuntosAdicionais !== 'object' || Array.isArray(conjuntosAdicionais)
      || (imagemIds.length && !Object.hasOwn(conjuntosAdicionais, 'Previews'))) {
    throw Error('O inventário dos conjuntos adicionais está incompleto.');
  }
  const adicionais = Object.entries(conjuntosAdicionais)
    .map(([nome, devices]) => [nome, indexarDispositivos(devices)]);
  const coberturaDependencias = ['padrão', ...adicionais.map(([nome]) => nome)];

  const imagensAlvo = imagemIds.map(id => {
    const encontradas = imagens.filter(imagem => imagem.identifier?.toUpperCase() === id);
    const imagem = encontradas[0];
    if (encontradas.length !== 1 || imagem.platformIdentifier !== plataformaIos
        || imagem.state !== 'Ready' || imagem.deletable !== true || !imagem.runtimeIdentifier?.startsWith(prefixo)
        || typeof imagem.path !== 'string' || !isAbsolute(imagem.path)) {
      throw Error('Imagem iOS não removível ou identidade ambígua: ' + id);
    }
    const { runtimeIdentifier, version, build, path, sizeBytes } = imagem;
    const runtime = runtimeDe(indice, runtimeIdentifier);
    if (runtime.buildversion !== build || runtime.version !== version
        || imagens.filter(i => i.runtimeIdentifier === runtimeIdentifier).length !== 1) {
      throw Error('Vínculo entre runtime e imagem ambíguo: ' + id);
    }
    const dependentes = [...dispositivos].filter(([, aparelho]) => aparelho.runtime === runtimeIdentifier)
      .map(([udid]) => udid).sort();
    if (dependentes.some(udid => !removerIds.includes(udid))) {
      throw Error('A imagem ainda tem dispositivos dependentes: ' + id);
    }
    for (const [nome, aparelhos] of adicionais) {
      const dependentesNoConjunto = [...aparelhos.values()].filter(aparelho => aparelho.runtime === runtimeIdentifier);
      if (dependentesNoConjunto.length) {
        throw Error(`A imagem ${id} ainda tem dispositivos dependentes em ${nome}. Preserve a imagem.`);
      }
    }
    return { identifier: id, runtimeIdentifier, version, build, path, sizeBytes: sizeBytes ?? null,
      dependentes, coberturaDependencias };
  });
  return { versaoPlano: 1, manter, dispositivos: alvos, imagens: imagensAlvo };
}

export async function aplicarSelecao(plano, xcode, {
  esperarConfirmacao = () => esperar(1000), tentativasAdicionais = 10,
} = {}) {
  if (plano?.versaoPlano !== 1 || !Array.isArray(plano.manter)
      || !Array.isArray(plano.dispositivos) || !Array.isArray(plano.imagens)) throw Error('Informe o JSON da prévia.');
  const manter = plano.manter.map(d => d.udid);
  const dispositivos = plano.dispositivos.map(d => d.udid);
  const imagens = plano.imagens.map(i => i.identifier);
  const revalidar = () => {
    const atual = preverSelecao(xcode.ler(imagens.length > 0), { manter, dispositivos, imagens });
    const restante = { ...plano,
      dispositivos: plano.dispositivos.filter(d => dispositivos.includes(d.udid)),
      imagens: plano.imagens.filter(i => imagens.includes(i.identifier))
        .map(i => ({ ...i, dependentes: i.dependentes.filter(id => dispositivos.includes(id)) })),
    };
    if (!isDeepStrictEqual(atual, restante)) throw Error('O inventário mudou. Gere outra prévia.');
  };

  revalidar();
  const apps = new Map(plano.manter.filter(d => d.state === 'Booted').map(d => [d.udid, xcode.aplicativos(d.udid)]));
  const medirDepois = xcode.prepararMedicao(plano);
  const fila = [...dispositivos.map(id => ({ categoria: 'dispositivo', id })),
    ...imagens.map(id => ({ categoria: 'imagem', id }))];
  const concluidos = [];
  let ultimaTentativa, erro, erroPreservacao, erroMedicao;
  let preservados = [], volumes = [];

  try {
    for (const alvo of fila) {
      revalidar();
      ultimaTentativa = alvo;
      xcode.remover(alvo.categoria, alvo.id);
      for (let tentativa = 0; ; tentativa++) {
        const inventario = indexar(xcode.ler());
        const presente = alvo.categoria === 'dispositivo'
          ? inventario.dispositivos.has(alvo.id)
          : inventario.imagens.some(i => i.identifier?.toUpperCase() === alvo.id)
            || inventario.runtimes.some(r => r.identifier === plano.imagens.find(i => i.identifier === alvo.id).runtimeIdentifier);
        if (!presente) break;
        if (tentativa === tentativasAdicionais) throw Error('O Xcode ainda lista o alvo após a remoção: ' + alvo.id);
        await esperarConfirmacao();
      }
      concluidos.push(alvo);
      const idsRestantes = alvo.categoria === 'dispositivo' ? dispositivos : imagens;
      idsRestantes.shift();
      ultimaTentativa = undefined;
    }
  } catch (e) {
    erro = e?.message || 'A aplicação da remoção falhou.';
  }

  try {
    const inventario = indexar(xcode.ler());
    preservados = plano.manter.map(original => {
      const atual = preservar(inventario, original.udid);
      if (!isDeepStrictEqual(atual, original)) throw Error('O dispositivo preservado mudou: ' + original.udid);
      const appsConferidos = apps.has(original.udid);
      if (appsConferidos && apps.get(original.udid) !== xcode.aplicativos(original.udid)) {
        throw Error('A lista de apps do dispositivo preservado mudou: ' + original.udid);
      }
      return { ...atual, appsConferidos };
    });
  } catch (e) {
    erroPreservacao = e?.message || 'A conferência dos dispositivos preservados falhou.';
  }
  try {
    volumes = medirDepois();
  } catch (e) {
    erroMedicao = e?.message || 'A medição final do espaço livre falhou.';
  }
  return { estado: erro || erroPreservacao || erroMedicao ? 'incompleto' : 'verificado',
    concluidos, pendentes: fila.slice(concluidos.length + (ultimaTentativa ? 1 : 0)),
    ultimaTentativa, preservados, volumes, erro, erroPreservacao, erroMedicao };
}

function medirVolume(caminho) {
  let ancora = dirname(caminho);
  for (;;) {
    try {
      const { dev } = statSync(ancora);
      const { blocks, bsize, bavail } = statfsSync(ancora);
      if (!(blocks > 0 && bsize > 0 && bavail >= 0)) throw Error('Capacidade indisponível para ' + ancora);
      return { ancora, dev, capacidadeBytes: blocks * bsize, livreBytes: bavail * bsize };
    } catch (e) {
      if (e.code !== 'ENOENT' || dirname(ancora) === ancora) throw e;
      ancora = dirname(ancora);
    }
  }
}

function prepararMedicao(plano) {
  const caminhos = [...plano.dispositivos.flatMap(d => [d.dataPath, d.logPath]).filter(Boolean), ...plano.imagens.map(i => i.path)];
  const antes = new Map();
  for (const caminho of caminhos) {
    const amostra = medirVolume(caminho);
    if (!antes.has(amostra.dev)) antes.set(amostra.dev, { ...amostra, caminho });
  }
  return () => [...antes.values()].map(({ caminho, dev, capacidadeBytes, livreBytes: livreAntesBytes }) => {
    const depois = medirVolume(caminho);
    if (depois.dev !== dev || depois.capacidadeBytes !== capacidadeBytes) throw Error('O volume mudou durante a operação: ' + caminho);
    const livreDepoisBytes = depois.livreBytes;
    const variacaoLivreBytes = livreDepoisBytes - livreAntesBytes;
    return { volume: dev, caminhoMedido: depois.ancora, capacidadeBytes, livreAntesBytes, livreDepoisBytes, variacaoLivreBytes,
      variacaoLivreGB: variacaoLivreBytes / 1e9, percentualLiberado: 100 * variacaoLivreBytes / capacidadeBytes };
  });
}

function lerSelecao(argumentos) {
  const selecao = { manter: [], dispositivos: [], imagens: [] };
  const campos = new Map([['--manter', 'manter'], ['--dispositivo', 'dispositivos'], ['--imagem', 'imagens']]);
  for (let i = 0; i < argumentos.length; i += 2) {
    const campo = campos.get(argumentos[i]);
    if (!campo) throw Error('Opção desconhecida: ' + argumentos[i]);
    selecao[campo].push(argumentos[i + 1]);
  }
  return selecao;
}

function lerInventario(ler, pastaUsuario, incluirConjuntos, stat) {
  const inventario = { ...ler('list', '-j', 'devices', 'runtimes', 'pairs'), imagens: ler('runtime', 'list', '-j') };
  if (incluirConjuntos) {
    const conjuntos = { Previews: ler('--set', 'previews', 'list', '-j', 'devices').devices };
    const xctest = join(pastaUsuario, 'Library', 'Developer', 'XCTestDevices');
    const pasta = stat(xctest, { throwIfNoEntry: false });
    if (pasta) {
      if (!pasta.isDirectory()) throw Error('XCTestDevices não é um diretório.');
      conjuntos.XCTestDevices = ler('--set', xctest, 'list', '-j', 'devices').devices;
    }
    inventario.conjuntosAdicionais = conjuntos;
  }
  return inventario;
}

export async function executarCli([modo, ...argumentos], { simctl, pastaUsuario = homedir(), stat = statSync }) {
  const ler = (...args) => JSON.parse(simctl(args));
  const inventario = incluirConjuntos => lerInventario(ler, pastaUsuario, incluirConjuntos, stat);
  if (modo === 'prever') {
    const selecao = lerSelecao(argumentos);
    return preverSelecao(inventario(selecao.imagens.length > 0), selecao);
  }
  if (modo === 'aplicar' && !argumentos.length) {
    const plano = JSON.parse(readFileSync(0, 'utf8'));
    const trava = join(pastaUsuario, 'Library', 'Developer', 'CoreSimulator', '.higeia-remocao-ios');
    mkdirSync(trava, { mode: 0o700 });
    try {
      return await aplicarSelecao(plano, {
        ler: inventario,
        aplicativos: id => simctl(['listapps', id]),
        prepararMedicao,
        remover: (categoria, id) => simctl(categoria === 'dispositivo' ? ['delete', id] : ['runtime', 'delete', id], 300_000),
      });
    } finally {
      rmdirSync(trava);
    }
  }
  if (modo && argumentos.length === 1) {
    return planoIos(ler('list', 'devices', '-j').devices, ler('runtime', 'list', '-j'),
      ler('list', 'devicetypes', '-j').devicetypes, modo, argumentos[0]);
  }
  throw Error('Use prever --manter UUID [--dispositivo UUID] [--imagem UUID] ou aplicar com a prévia JSON na entrada padrão.');
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    if (process.platform !== 'darwin') throw Error('A operação requer macOS e Xcode.');
    const simctl = (args, timeout = 30_000) => execFileSync('/usr/bin/xcrun', ['simctl', ...args], {
      encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const resultado = await executarCli(process.argv.slice(2), { simctl });
    if (resultado.estado === 'incompleto') process.exitCode = 1;
    console.log(JSON.stringify(resultado, null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
