import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ios from '../scripts/plano-ios.mjs';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const atual = 'com.apple.CoreSimulator.SimRuntime.iOS-26-5';
const anterior = 'com.apple.CoreSimulator.SimRuntime.iOS-26-1';
const manter = id(1), retirar = id(2), imagem = id(4);
const tipo = 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro';

function fixture() {
  const device = (udid, state = 'Shutdown') => ({
    udid, name: 'iPhone', deviceTypeIdentifier: tipo, state, isAvailable: true,
    dataPath: '/simulators/' + udid + '/data', dataPathSize: 100,
    logPath: '/logs/' + udid, logPathSize: 20,
  });
  const runtime = (identifier, buildversion, version) => ({ identifier, buildversion, version, isAvailable: true });
  const image = (identifier, runtimeIdentifier, build, version) => ({
    identifier, runtimeIdentifier, build, version, path: '/images/' + identifier, sizeBytes: 300,
    platformIdentifier: 'com.apple.platform.iphonesimulator', deletable: true, state: 'Ready',
  });
  const inventario = {
    devices: { [atual]: [device(manter, 'Booted')], [anterior]: [device(retirar)] },
    runtimes: [runtime(atual, '23F77', '26.5'), runtime(anterior, '23B85', '26.1')],
    pairs: {},
    conjuntosAdicionais: { Previews: {}, XCTestDevices: {} },
    imagens: { [id(3)]: image(id(3), atual, '23F77', '26.5'), [imagem]: image(imagem, anterior, '23B85', '26.1') },
  };
  const selecao = { manter: [manter], dispositivos: [retirar], imagens: [imagem] };
  const acoes = [];
  const adapter = {
    ler: () => inventario,
    remover: (categoria, uuid) => {
      acoes.push([categoria, uuid]);
      if (categoria === 'dispositivo') inventario.devices[anterior] = [];
      else {
        delete inventario.imagens[imagem];
        inventario.runtimes.pop();
      }
    },
    aplicativos: () => 'com.example.app',
    prepararMedicao: () => () => [{ capacidadeBytes: 2000, livreAntesBytes: 600, livreDepoisBytes: 800,
      variacaoLivreGB: 200 / 1e9, percentualLiberado: 10 }],
  };
  return { inventario, selecao, acoes, adapter, device };
}

test('a seleção explícita carrega os dados locais e a dependência do runtime, preservando os demais', () => {
  const { inventario, selecao, device } = fixture();
  inventario.devices[atual].push(device(id(5)));
  const plano = ios.preverSelecao(inventario, selecao);
  assert.deepEqual(plano.manter.map(d => d.udid), [manter]);
  assert.deepEqual(plano.dispositivos.map(d => d.udid), [retirar]);
  assert.equal(plano.dispositivos[0].dataPathSize + plano.dispositivos[0].logPathSize, 120);
  assert.deepEqual(plano.imagens[0].dependentes, [retirar]);
  assert.equal(plano.imagens[0].sizeBytes, 300);
});

test('recusa runtime com dependência restante, vínculo ambíguo ou alvo fora dos IDs aprovados', () => {
  const { inventario, selecao, device } = fixture();
  inventario.devices[anterior].push(device(id(6)));
  assert.throws(() => ios.preverSelecao(inventario, selecao), /dependentes/);
  inventario.devices[anterior].pop();
  inventario.imagens[id(7)] = { ...inventario.imagens[imagem], identifier: id(7) };
  assert.throws(() => ios.preverSelecao(inventario, selecao), /ambígu/);
  assert.throws(() => ios.preverSelecao(inventario, { ...selecao, imagens: ['all'] }), /UUID/);
  delete inventario.imagens[id(7)];
  inventario.pairs.teste = { phone: { udid: retirar }, watch: { udid: id(8) } };
  assert.throws(() => ios.preverSelecao(inventario, selecao), /pareado/);
});

test('recusa preservar um aparelho em transição', () => {
  const { inventario, selecao } = fixture();
  inventario.devices[atual][0].state = 'Booting';
  assert.throws(() => ios.preverSelecao(inventario, selecao), /estado estável/);
});

test('recusa a prévia de imagem se o conjunto Previews estiver ausente do inventário', () => {
  const { inventario, selecao } = fixture();
  delete inventario.conjuntosAdicionais.Previews;
  assert.throws(() => ios.preverSelecao(inventario, selecao), /inventário dos conjuntos adicionais está incompleto/);
});

test('um alvo que mudou desde a prévia bloqueia a primeira remoção', async () => {
  const { inventario, selecao, acoes, adapter } = fixture();
  const plano = ios.preverSelecao(inventario, selecao);
  inventario.devices[anterior][0].state = 'Booted';
  await assert.rejects(ios.aplicarSelecao(plano, adapter), /desligado/);
  assert.deepEqual(acoes, []);
});

test('remove por UUID na ordem das dependências e verifica preservação e espaço', async () => {
  const { inventario, selecao, acoes, adapter } = fixture();
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter);
  assert.deepEqual(acoes, [['dispositivo', retirar], ['imagem', imagem]]);
  assert.equal(saida.estado, 'verificado');
  assert.deepEqual(saida.concluidos.map(item => item.id), [retirar, imagem]);
  assert.equal(saida.preservados[0].udid, manter);
  assert.equal(saida.preservados[0].appsConferidos, true);
  assert.equal(saida.volumes[0].variacaoLivreGB, 200 / 1e9);
  assert.equal(saida.volumes[0].percentualLiberado, 10);
});

test('interrompe o lote quando surge outro dependente e relata a remoção parcial', async () => {
  const { inventario, selecao, acoes, adapter, device } = fixture();
  const remover = adapter.remover;
  adapter.remover = (categoria, uuid) => {
    remover(categoria, uuid);
    inventario.devices[anterior].push(device(id(6)));
  };
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter);
  assert.deepEqual(acoes, [['dispositivo', retirar]]);
  assert.equal(saida.estado, 'incompleto');
  assert.deepEqual(saida.concluidos.map(item => item.id), [retirar]);
  assert.deepEqual(saida.pendentes.map(item => item.id), [imagem]);
  assert.match(saida.erro, /dependentes/);
});

test('registra tentativa incerta e confere o simulador mantido após falha do Xcode', async () => {
  const { inventario, selecao, acoes, adapter } = fixture();
  adapter.remover = (categoria, uuid) => {
    acoes.push([categoria, uuid]);
    throw Error('simctl falhou');
  };
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter);
  assert.deepEqual(acoes, [['dispositivo', retirar]]);
  assert.equal(saida.estado, 'incompleto');
  assert.deepEqual(saida.ultimaTentativa, { categoria: 'dispositivo', id: retirar });
  assert.equal(saida.preservados[0].appsConferidos, true);
});

test('mudança nos apps do aparelho preservado impede um resultado verificado', async () => {
  const { inventario, selecao, acoes, adapter } = fixture();
  adapter.aplicativos = () => acoes.length ? 'com.example.changed' : 'com.example.app';
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter);
  assert.equal(saida.estado, 'incompleto');
  assert.deepEqual(saida.concluidos.map(item => item.id), [retirar, imagem]);
  assert.match(saida.erroPreservacao, /lista de apps/);
});

test('recusa o mesmo aparelho na seleção para preservar e excluir', () => {
  const { inventario, selecao } = fixture();
  inventario.devices[atual][0].state = 'Shutdown';
  assert.throws(() => ios.preverSelecao(inventario, { ...selecao, dispositivos: [manter], imagens: [] }), /também foi selecionado/);
});

test('recusa imagem com build ou versão diferentes do runtime registrado', () => {
  const { inventario, selecao } = fixture();
  const original = inventario.imagens[imagem];
  for (const diferenca of [{ build: '23B86' }, { version: '26.2' }]) {
    inventario.imagens[imagem] = { ...original, ...diferenca };
    assert.throws(() => ios.preverSelecao(inventario, selecao), /Vínculo entre runtime e imagem/);
  }
});

test('recusa imagem em transição ou marcada como não removível', () => {
  const { inventario, selecao } = fixture();
  const original = inventario.imagens[imagem];
  for (const diferenca of [{ deletable: false }, { state: 'Deleting' }]) {
    inventario.imagens[imagem] = { ...original, ...diferenca };
    assert.throws(() => ios.preverSelecao(inventario, selecao), /não removível/);
  }
});

test('mantém o alvo listado como tentativa incerta e só os seguintes como pendentes', async () => {
  const { inventario, selecao, acoes, adapter } = fixture();
  adapter.remover = (categoria, uuid) => acoes.push([categoria, uuid]);
  let esperas = 0;
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter, {
    esperarConfirmacao: async () => { esperas++; }, tentativasAdicionais: 1,
  });
  assert.equal(esperas, 1);
  assert.deepEqual(acoes, [['dispositivo', retirar]]);
  assert.equal(saida.estado, 'incompleto');
  assert.deepEqual(saida.concluidos, []);
  assert.deepEqual(saida.ultimaTentativa, { categoria: 'dispositivo', id: retirar });
  assert.deepEqual(saida.pendentes, [{ categoria: 'imagem', id: imagem }]);
});

test('uma imagem só é confirmada depois que também sai do registro de runtimes', async () => {
  const { inventario, selecao, adapter } = fixture();
  adapter.remover = categoria => {
    if (categoria === 'dispositivo') inventario.devices[anterior] = [];
    else delete inventario.imagens[imagem];
  };
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter, { tentativasAdicionais: 0 });
  assert.equal(saida.estado, 'incompleto');
  assert.deepEqual(saida.concluidos, [{ categoria: 'dispositivo', id: retirar }]);
  assert.deepEqual(saida.ultimaTentativa, { categoria: 'imagem', id: imagem });
  assert.deepEqual(saida.pendentes, []);
});

test('a ausência do runtime ainda não confirma a exclusão se a imagem continua listada', async () => {
  const { inventario, selecao, adapter } = fixture();
  adapter.remover = categoria => {
    if (categoria === 'dispositivo') inventario.devices[anterior] = [];
    else inventario.runtimes.pop();
  };
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter, { tentativasAdicionais: 0 });
  assert.equal(saida.estado, 'incompleto');
  assert.deepEqual(saida.concluidos, [{ categoria: 'dispositivo', id: retirar }]);
  assert.deepEqual(saida.ultimaTentativa, { categoria: 'imagem', id: imagem });
  assert.deepEqual(saida.pendentes, []);
});

test('mudança no registro do aparelho preservado invalida a conferência final', async () => {
  const { inventario, selecao, adapter } = fixture();
  const remover = adapter.remover;
  adapter.remover = (categoria, uuid) => {
    remover(categoria, uuid);
    if (categoria === 'imagem') inventario.devices[atual][0].state = 'Shutdown';
  };
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter);
  assert.equal(saida.estado, 'incompleto');
  assert.match(saida.erroPreservacao, /preservado mudou/);
  assert.deepEqual(saida.concluidos.map(item => item.id), [retirar, imagem]);
});

test('falha na medição pós-remoção distingue resultado incompleto de exclusão confirmada', async () => {
  const { inventario, selecao, adapter } = fixture();
  adapter.prepararMedicao = () => () => { throw Error('volume mudou'); };
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter);
  assert.equal(saida.estado, 'incompleto');
  assert.equal(saida.erroMedicao, 'volume mudou');
  assert.deepEqual(saida.concluidos.map(item => item.id), [retirar, imagem]);
  assert.deepEqual(saida.volumes, []);
});

test('falha sem mensagem preserva a tentativa incerta e impede sucesso', async () => {
  const { inventario, selecao, adapter } = fixture();
  adapter.remover = () => { throw Error(''); };
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter);
  assert.equal(saida.estado, 'incompleto');
  assert.ok(saida.erro);
  assert.deepEqual(saida.concluidos, []);
  assert.deepEqual(saida.ultimaTentativa, { categoria: 'dispositivo', id: retirar });
});

test('a entrada legada da CLI continua consultando por modelo e versão', async () => {
  const { inventario } = fixture();
  const chamadas = [];
  const saida = await ios.executarCli(['iPhone 17 Pro', '26.5'], {
    simctl: args => {
      chamadas.push(args);
      if (args[1] === 'devices') return JSON.stringify({ devices: inventario.devices });
      if (args[0] === 'runtime') return JSON.stringify(inventario.imagens);
      if (args[1] === 'devicetypes') return JSON.stringify({ devicetypes: [{ name: 'iPhone 17 Pro', identifier: tipo }] });
      assert.fail('Chamada inesperada: ' + args.join(' '));
    },
  });
  assert.equal(saida.manter.udid, manter);
  assert.deepEqual(saida.remover.map(d => d.udid), [retirar]);
  assert.deepEqual(saida.removerImagens.map(d => d.identifier), [imagem]);
  assert.deepEqual(chamadas, [['list', 'devices', '-j'], ['runtime', 'list', '-j'], ['list', 'devicetypes', '-j']]);
});

test('a prévia de imagem consulta Previews e XCTestDevices e identifica a cobertura', async () => {
  const { inventario, device } = fixture();
  const pastaUsuario = resolve('perfil-fixture');
  const caminhoXctest = resolve(pastaUsuario, 'Library', 'Developer', 'XCTestDevices');
  const simctl = args => {
    if (args[0] === 'runtime') return JSON.stringify(inventario.imagens);
    if (args[0] === 'list') return JSON.stringify(inventario);
    assert.deepEqual(args.slice(2), ['list', '-j', 'devices']);
    assert.ok(['previews', caminhoXctest].includes(args[1]));
    const nome = args[1] === 'previews' ? 'Previews' : 'XCTestDevices';
    return JSON.stringify({ devices: inventario.conjuntosAdicionais[nome] });
  };
  const preview = stat => ios.executarCli(['prever', '--manter', manter, '--dispositivo', retirar, '--imagem', imagem], {
    simctl, pastaUsuario, stat,
  });
  const pastaExiste = caminho => {
    assert.equal(caminho, caminhoXctest);
    return { isDirectory: () => true };
  };
  assert.deepEqual((await preview(pastaExiste)).imagens[0].coberturaDependencias, ['padrão', 'Previews', 'XCTestDevices']);
  assert.deepEqual((await preview(() => undefined)).imagens[0].coberturaDependencias, ['padrão', 'Previews']);

  await assert.rejects(preview(() => ({ isDirectory: () => false })), /XCTestDevices não é um diretório/);

  for (const nome of ['Previews', 'XCTestDevices']) {
    inventario.conjuntosAdicionais[nome] = { [anterior]: [device(id(9))] };
    await assert.rejects(preview(pastaExiste), new RegExp('dependentes em ' + nome));
    inventario.conjuntosAdicionais[nome] = {};
  }
  delete inventario.conjuntosAdicionais.Previews;
  await assert.rejects(preview(pastaExiste), /lista de dispositivos/);
});

test('surgimento de dependente em Previews após excluir o aparelho bloqueia a imagem', async () => {
  const { inventario, selecao, acoes, adapter, device } = fixture();
  const remover = adapter.remover;
  adapter.remover = (categoria, uuid) => {
    remover(categoria, uuid);
    inventario.conjuntosAdicionais.Previews = { [anterior]: [device(id(9))] };
  };
  const ler = adapter.ler;
  adapter.ler = incluirConjuntos => {
    const dados = { ...ler() };
    if (!incluirConjuntos) delete dados.conjuntosAdicionais;
    return dados;
  };
  const saida = await ios.aplicarSelecao(ios.preverSelecao(inventario, selecao), adapter);
  assert.deepEqual(acoes, [['dispositivo', retirar]]);
  assert.deepEqual(saida.pendentes, [{ categoria: 'imagem', id: imagem }]);
  assert.equal(saida.estado, 'incompleto');
  assert.match(saida.erro, /dependentes em Previews/);
});

test('a CLI sai com código 1, relata a tentativa incerta e libera a trava', t => {
  const { inventario, selecao } = fixture();
  const pastaUsuario = mkdtempSync(join(tmpdir(), 'higeia-ios-'));
  t.after(() => rmSync(pastaUsuario, { recursive: true, force: true }));
  const coreSimulator = join(pastaUsuario, 'Library', 'Developer', 'CoreSimulator');
  mkdirSync(coreSimulator, { recursive: true });
  const aparelho = inventario.devices[anterior][0];
  aparelho.dataPath = join(coreSimulator, 'data');
  aparelho.logPath = null;
  const plano = ios.preverSelecao(inventario, { ...selecao, imagens: [] });

  // Substitui o xcrun somente no processo filho. O teste roda também fora do macOS.
  const preambulo = `
    import assert from 'node:assert/strict';
    import childProcess from 'node:child_process';
    import os from 'node:os';
    import { syncBuiltinESMExports } from 'node:module';
    import { pathToFileURL } from 'node:url';
    const inventario = ${JSON.stringify(inventario)};
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    os.homedir = () => ${JSON.stringify(pastaUsuario)};
    childProcess.execFileSync = (programa, [simctl, comando, ...argumentos]) => {
      assert.equal(programa, '/usr/bin/xcrun');
      assert.equal(simctl, 'simctl');
      if (comando === 'list') return JSON.stringify(inventario);
      if (comando === 'runtime') return JSON.stringify(inventario.imagens);
      if (comando === 'listapps') return 'com.example.app';
      assert.deepEqual([comando, ...argumentos], ['delete', ${JSON.stringify(retirar)}]);
      throw Error('');
    };
    syncBuiltinESMExports();
    await import(pathToFileURL(process.argv[1]));
  `;
  const script = fileURLToPath(new URL('../scripts/plano-ios.mjs', import.meta.url));
  const resultado = spawnSync(process.execPath, ['--input-type=module', '-e', preambulo, script, 'aplicar'], {
    input: JSON.stringify(plano), encoding: 'utf8', timeout: 5000,
  });

  assert.equal(resultado.status, 1, resultado.error?.message || resultado.stderr);
  const saida = JSON.parse(resultado.stdout);
  assert.equal(saida.estado, 'incompleto');
  assert.equal(saida.erro, 'A aplicação da remoção falhou.');
  assert.deepEqual(saida.concluidos, []);
  assert.deepEqual(saida.ultimaTentativa, { categoria: 'dispositivo', id: retirar });
  assert.deepEqual(saida.pendentes, []);
  assert.equal(existsSync(join(coreSimulator, '.higeia-remocao-ios')), false);
});

test('a CLI também roda quando o caminho do plugin passa por link simbólico', t => {
  const pasta = mkdtempSync(join(tmpdir(), 'higeia-ios-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const real = fileURLToPath(new URL('../scripts/plano-ios.mjs', import.meta.url));
  symlinkSync(dirname(real), join(pasta, 'scripts'), 'junction');
  // Um modo desconhecido é recusado antes de qualquer consulta ao simctl.
  for (const script of [real, join(pasta, 'scripts', 'plano-ios.mjs')]) {
    const resultado = spawnSync(process.execPath, [script, 'desconhecido'], { encoding: 'utf8', timeout: 5000 });
    assert.equal(resultado.status, 1, script);
    assert.match(resultado.stderr, process.platform === 'darwin' ? /^Use prever/ : /requer macOS/);
  }
});
