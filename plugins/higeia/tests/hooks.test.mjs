import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';

const pacote = fileURLToPath(new URL('../', import.meta.url));
const posix = { skip: !['darwin', 'linux'].includes(process.platform) };

function ensaio(t, runtime = 'claude') {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'higeia hooks ')));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const env = { ...process.env, TMPDIR: temp };
  const codex = runtime === 'codex';
  const root = codex ? join(pacote, '../../codex/plugins/higeia') : pacote;
  const helper = join(root, codex ? 'shared/scripts' : 'scripts', 'temporarios.py');
  const hooks = JSON.parse(readFileSync(join(root, 'hooks/hooks.json'))).hooks;
  const chave = sid => createHash('sha256').update(runtime + '\0' + sid).digest('hex');
  function evento(sid, hook_event_name, extra = {}) {
    const cmd = hooks[hook_event_name][0].hooks[0].command;
    const r = spawnSync('/bin/sh', ['-c', cmd], { env: { ...env, CLAUDE_PLUGIN_ROOT: root, PLUGIN_ROOT: root },
      cwd: temp, input: JSON.stringify({ hook_event_name, session_id: sid, cwd: temp, last_assistant_message: "concluído", ...extra }), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    const saida = r.stdout ? JSON.parse(r.stdout) : {};
    return saida.hookSpecificOutput?.additionalContext || saida.decision || '';
  }
  function helperCmd(sid, ...args) {
    return execFileSync('python3', ['-I', '-S', '-B', helper, runtime, chave(sid), ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  }
  // Roda a limpeza de sobras como se `dias` já tivessem passado, sempre dentro da pasta falsa do teste.
  function sobras(dias, ...args) {
    const r = spawnSync('python3', ['-I', '-S', '-B', '-c', `import runpy, sys, time
agora, dias = time.time, float(sys.argv.pop(1)); time.time = lambda: agora() + dias * 86400
sys.argv.pop(0); runpy.run_path(sys.argv[0], run_name='__main__')`, String(dias), helper, 'sobras', ...args], { env, encoding: 'utf8' });
    return r.status === 0 ? JSON.parse(r.stdout) : r.stderr.trim();
  }
  return { temp, evento, helperCmd, chave, env, helper, sobras };
}
const estados = (f, sid) => JSON.parse(f.helperCmd(sid, 'listar')).map(i => i.estado);

// Medido em 2026-12-23 com as ferramentas reais. Write e Edit do Claude Code 2.1.284 trocam o arquivo por
// outro. O apply_patch do Codex CLI 0.177.4 grava por cima ao atualizar e troca quando apaga e recria.
const gravacoes = {
  'Write e Edit do Claude': [true, (path, texto) => { writeFileSync(path + '.tmp', texto); renameSync(path + '.tmp', path); }],
  '> do shell': [false, (path, texto) => execFileSync('/bin/sh', ['-c', 'printf %s "$2" > "$1"', 'sh', path, texto])],
  'apply_patch que atualiza': [false, (path, texto) => writeFileSync(path, texto)],
  'apply_patch que apaga e recria': [true, (path, texto) => { unlinkSync(path); writeFileSync(path + '.novo', ''); writeFileSync(path, texto); unlinkSync(path + '.novo'); }],
};

for (const runtime of ['claude', 'codex']) {
  test(runtime + ' cria somente sob demanda e recolhe só o rascunho registrado da própria sessão', posix, t => {
    const f = ensaio(t, runtime);
    const contexto = f.evento('s1', 'SessionStart');
    assert.ok(contexto.includes(f.chave('s1')) && contexto.includes(f.helper) && contexto.includes('reter'));
    assert.deepEqual(readdirSync(f.temp), []);
    const a = f.helperCmd('s1', 'novo', 'csv'), b = f.helperCmd('s2', 'novo');
    const entrega = join(f.temp, 'entrega.csv'), incerto = join(dirname(a), 'outro.csv');
    for (const file of [a, b, entrega, incerto]) writeFileSync(file, 'preservar');
    f.evento('s1', 'Stop');
    assert.equal(existsSync(a), false);
    for (const file of [b, entrega, incerto]) assert.equal(readFileSync(file, 'utf8'), 'preservar');
    f.evento('s1', 'Stop', { stop_hook_active: true });
    assert.equal(readFileSync(incerto, 'utf8'), 'preservar');
  });
}

test('sessão do Claude com pasta temporária própria não recebe a instrução; sem ela, e no Codex, recebe', posix, t => {
  const claude = ensaio(t), codex = ensaio(t, 'codex');
  for (const source of ['startup', 'resume', 'clear', 'compact']) {
    const propria = { source, scratchpad_dir: join(claude.temp, 'scratchpad') };
    assert.equal(claude.evento('s', 'SessionStart', propria), '', source);
    assert.match(codex.evento('s', 'SessionStart', propria), / novo \[extensão\] /, source);
    for (const scratchpad_dir of [undefined, null, '']) assert.match(claude.evento('s', 'SessionStart', { source, scratchpad_dir }), / novo \[extensão\] /, source);
  }
  // Rascunho criado antes de a sessão ganhar a pasta continua saindo no Stop.
  const antigo = claude.helperCmd('s', 'novo');
  claude.evento('s', 'Stop', { scratchpad_dir: join(claude.temp, 'scratchpad') });
  assert.equal(existsSync(antigo), false);
});

test('retenção sobrevive a Stop e à retomada até liberação explícita', posix, t => {
  const f = ensaio(t);
  const continuar = f.helperCmd('a', 'novo'), pronto = f.helperCmd('a', 'novo');
  f.helperCmd('a', 'reter', continuar);
  f.helperCmd('a', 'reter', continuar);
  f.helperCmd('b', 'novo');
  assert.throws(() => f.helperCmd('b', 'liberar', continuar), /pertencer a esta sessão/);
  for (const pendente of [{ background_tasks: [{ type: 'shell' }] }, { session_crons: [{ id: 'c1' }] }]) {
    f.evento('a', 'Stop', pendente);
    assert.ok(existsSync(pronto));
  }
  assert.match(f.evento('a', 'SessionStart', { source: 'resume' }), /2 arquivo/);
  f.evento('a', 'Stop');
  assert.ok(existsSync(continuar) && !existsSync(pronto));
  f.helperCmd('a', 'liberar', basename(continuar));
  f.evento('a', 'Stop');
  assert.equal(existsSync(dirname(continuar)), false);
});

for (const [forma, [troca, gravar]] of Object.entries(gravacoes)) {
  for (const runtime of ['claude', 'codex']) test(`${runtime}: rascunho gravado com ${forma} some no Stop e aceita reter e liberar`, posix, t => {
    const f = ensaio(t, runtime), solto = f.helperCmd('s', 'novo', 'md'), retido = f.helperCmd('s', 'novo', 'md'), citado = f.helperCmd('s', 'novo', 'md');
    const antes = statSync(solto).ino;
    for (const path of [solto, retido, citado]) gravar(path, 'primeira versão');
    assert.equal(statSync(solto).ino !== antes, troca, 'a simulação precisa trocar ou manter o arquivo como a ferramenta real');
    f.helperCmd('s', 'reter', retido); gravar(retido, 'segunda versão');
    assert.deepEqual(estados(f, 's').sort(), ['descartável', 'descartável', 'retido']);
    assert.equal(f.evento('s', 'Stop', { last_assistant_message: 'Veja ' + citado }), 'block');
    assert.deepEqual([solto, retido, citado].map(p => existsSync(p)), [false, true, true]);
    assert.equal(readFileSync(retido, 'utf8'), 'segunda versão'); assert.equal(readFileSync(citado, 'utf8'), 'primeira versão');
    for (const path of [retido, citado]) { gravar(path, 'última versão'); f.helperCmd('s', 'liberar', path); }
    f.evento('s', 'Stop');
    assert.equal(existsSync(dirname(retido)), false);
  });
}

test('preserva entrega movida e o que não é arquivo comum no lugar do rascunho', posix, t => {
  const f = ensaio(t), novo = () => f.helperCmd('s1', 'novo');
  const entrega = join(f.temp, 'relatorio'), r = novo();
  writeFileSync(r, 'entrega'); renameSync(r, entrega);
  const link = novo(); unlinkSync(link); symlinkSync(entrega, link);
  const quebrado = novo(); unlinkSync(quebrado); symlinkSync(join(f.temp, 'ausente'), quebrado);
  const pasta = novo(); unlinkSync(pasta); mkdirSync(pasta); writeFileSync(join(pasta, 'final'), 'final');
  for (const path of [r, link, quebrado, pasta]) for (const acao of ['reter', 'liberar']) assert.throws(() => f.helperCmd('s1', acao, path), /arquivo comum/);
  f.evento('s1', 'Stop'); f.evento('s1', 'Stop');
  assert.equal(readFileSync(entrega, 'utf8'), 'entrega');
  assert.equal(readFileSync(link, 'utf8'), 'entrega');
  assert.ok(readdirSync(dirname(link)).includes(basename(quebrado)));
  assert.equal(readFileSync(join(pasta, 'final'), 'utf8'), 'final');
  assert.deepEqual(estados(f, 's1'), ['sem registro', 'sem registro', 'sem registro']);
});

test('rascunho reservado pela versão anterior também some, com ou sem troca do arquivo', posix, t => {
  const f = ensaio(t);
  // Até a 0.17.0, o registro era um segundo nome do próprio arquivo, e não um arquivo vazio à parte.
  const antigo = () => {
    const path = f.helperCmd('s', 'novo'), recibo = join(dirname(path), '.recibos', 'fim.' + basename(path));
    unlinkSync(recibo); linkSync(path, recibo);
    return path;
  };
  const porCima = antigo(), trocado = antigo(), retido = antigo();
  gravacoes['> do shell'][1](porCima, 'texto'); gravacoes['Write e Edit do Claude'][1](trocado, 'texto');
  f.helperCmd('s', 'reter', retido); gravacoes['Write e Edit do Claude'][1](retido, 'texto');
  f.evento('s', 'Stop');
  assert.deepEqual([porCima, trocado, retido].map(p => existsSync(p)), [false, false, true]);
  f.helperCmd('s', 'liberar', retido);
  f.evento('s', 'Stop');
  assert.equal(existsSync(dirname(retido)), false);
});

test('outro nome do mesmo arquivo continua existindo depois da limpeza', posix, t => {
  const f = ensaio(t), entrega = join(f.temp, 'entrega.txt');
  writeFileSync(entrega, 'entrega');
  const r = f.helperCmd('s', 'novo'); unlinkSync(r); linkSync(entrega, r);
  f.evento('s', 'Stop');
  assert.equal(existsSync(r), false); assert.equal(readFileSync(entrega, 'utf8'), 'entrega');
});

test('sem python3 o hook não promete limpeza, não trava a conversa e diz o motivo', posix, t => {
  const f = ensaio(t), a = f.helperCmd('s', 'novo'), vazio = join(f.temp, 'sem-programas');
  mkdirSync(vazio);
  for (const hook_event_name of ['SessionStart', 'Stop']) {
    const r = spawnSync(process.execPath, [join(pacote, 'scripts/hook-sessao.mjs'), 'claude'], { env: { ...f.env, PATH: vazio }, encoding: 'utf8',
      input: JSON.stringify({ session_id: 's', hook_event_name, last_assistant_message: 'ok' }) });
    assert.equal(r.status, 0); assert.equal(r.stdout, ''); assert.match(r.stderr, /Python 3 não encontrado/);
    // No macOS sem as ferramentas da Apple, o comando existe e falha.
    const quebrado = join(f.temp, 'quebrado'); mkdirSync(quebrado, { recursive: true });
    writeFileSync(join(quebrado, 'python3'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const q = spawnSync(process.execPath, [join(pacote, 'scripts/hook-sessao.mjs'), 'claude'], { env: { ...f.env, PATH: quebrado }, encoding: 'utf8', input: '{}' });
    assert.equal(q.status, 0); assert.equal(q.stdout, ''); assert.match(q.stderr, /python3 --version/);
  }
  assert.ok(existsSync(a));
});

test('sobra de sessão antiga que nunca teve Stop sai só com prévia, plano e sete dias parada', posix, t => {
  const f = ensaio(t);
  const [antigo, retido, link, pasta] = Array.from({ length: 4 }, () => f.helperCmd('antiga', 'novo'));
  writeFileSync(antigo, 'x'.repeat(5000)); f.helperCmd('antiga', 'reter', retido);
  const fora = join(f.temp, 'fora'); writeFileSync(fora, 'dados');
  unlinkSync(link); symlinkSync(fora, link); unlinkSync(pasta); mkdirSync(pasta);
  const alheio = join(dirname(antigo), 'anotacoes.txt'); writeFileSync(alheio, 'do usuário');
  // Versões até a 0.17.0 apagavam só o registro do rascunho gravado com Write ou Edit.
  const orfao = f.helperCmd('orfa', 'novo'); gravacoes['Write e Edit do Claude'][1](orfao, 'órfão'); unlinkSync(join(dirname(orfao), '.recibos', 'fim.' + basename(orfao)));
  // Coleta interrompida entre a captura e a remoção.
  const caido = f.helperCmd('caida', 'novo'), capturado = join(dirname(caido), '.recibos', 'coleta.' + basename(caido)); renameSync(caido, capturado);
  f.evento('outra', 'Stop');
  assert.ok([antigo, orfao, capturado].every(p => existsSync(p)), 'o Stop de uma sessão não alcança as outras');

  assert.equal(f.sobras(6.9).arquivos, 0);
  const previa = f.sobras(7.1);
  assert.deepEqual(previa.maiores.map(i => i.caminho).sort(), [antigo, orfao, capturado].sort());
  assert.deepEqual([previa.arquivos, previa.ficaram], [3, { retidos: 1, recentes: 0, outros: 3 }]);
  assert.throws(() => f.helperCmd('orfa', 'reter', orfao), /sem registro/);
  assert.ok(previa.bytes >= 5000 && previa.plano);
  assert.ok([antigo, orfao, capturado].every(p => existsSync(p)), 'a prévia não apaga');
  assert.match(f.sobras(7.1, 'plano-inventado'), /mudou desde a prévia/);
  writeFileSync(orfao, 'voltou a ser usado');
  assert.match(f.sobras(7.1, previa.plano), /mudou desde a prévia/);
  assert.ok([antigo, orfao, capturado].every(p => existsSync(p)), 'plano vencido não apaga');

  const feito = f.sobras(7.1, f.sobras(7.1).plano);
  assert.deepEqual([feito.removidos, feito.falhas], [3, []]);
  assert.ok(![antigo, dirname(orfao), dirname(caido)].some(p => existsSync(p)));
  assert.equal(readFileSync(alheio, 'utf8'), 'do usuário'); assert.equal(readFileSync(link, 'utf8'), 'dados'); assert.ok(existsSync(pasta) && existsSync(retido));
  assert.deepEqual(estados(f, 'antiga').sort(), ['retido', 'sem registro', 'sem registro', 'sem registro']);
});

test('a prévia de sobras roda como a skill ensina, e só lê', posix, t => {
  const f = ensaio(t), a = f.helperCmd('s', 'novo'), bin = join(f.temp, 'bin');
  const [comando] = readFileSync(join(pacote, 'skills/revisar-residuos-ia/SKILL.md'), 'utf8').match(/^TMPDIR=.* sobras$/m);
  mkdirSync(bin); writeFileSync(join(bin, 'getconf'), '#!/bin/sh\n[ "$1" = DARWIN_USER_TEMP_DIR ] && echo "$PASTA_FALSA"\n', { mode: 0o755 });
  const saida = JSON.parse(execFileSync('/bin/sh', ['-c', comando], { encoding: 'utf8',
    env: { ...f.env, TMPDIR: bin, PATH: bin + ':' + process.env.PATH, PASTA_FALSA: f.temp, CLAUDE_PLUGIN_ROOT: pacote } }));
  assert.equal(saida.pasta, dirname(dirname(a))); assert.equal(saida.ficaram.recentes, 1); assert.ok(existsSync(a));
});

test('a auditoria explica o rascunho que sobrou por cliente, com as causas de cada um', () => {
  const skill = readFileSync(join(pacote, 'skills/auditar-ambiente-ia/SKILL.md'), 'utf8');
  const parte = titulo => skill.split('\n### ' + titulo + '\n')[1].split(/\n##/)[0];
  for (const causa of ['/hooks', 'scratchpad_dir', 'Write ou Edit', 'Python 3 ausente', 'interrompida', 'segundo plano']) assert.ok(parte('No Claude').includes(causa), causa);
  assert.ok(!/codex/i.test(parte('No Claude')));
  for (const causa of ['hooksCodex', 'untrusted', 'Permissão negada']) assert.ok(parte('No Codex').includes(causa), causa);
});

test('retoma uma coleta interrompida depois da captura e recusa caminhos de fora', posix, t => {
  const f = ensaio(t), r = f.helperCmd('a', 'novo');
  const fora = join(f.temp, 'externo'); writeFileSync(fora, 'dados');
  assert.throws(() => f.helperCmd('a', 'reter', fora));
  assert.throws(() => f.helperCmd('a', 'novo', '../externo'));
  gravacoes['Write e Edit do Claude'][1](r, 'rascunho');
  const parar = path => renameSync(path, join(dirname(path), '.recibos', 'coleta.' + basename(path)));
  parar(r);
  f.evento('a', 'Stop');
  assert.equal(existsSync(dirname(r)), false);
  assert.equal(readFileSync(fora, 'utf8'), 'dados');
  // O nome foi regravado enquanto a coleta estava parada: o registro vale para a versão nova.
  const guardado = f.helperCmd('b', 'novo'), solto = f.helperCmd('b', 'novo');
  for (const path of [guardado, solto]) { parar(path); writeFileSync(path, 'segunda versão'); }
  f.helperCmd('b', 'reter', guardado);
  f.evento('b', 'Stop');
  assert.deepEqual(readdirSync(join(dirname(solto), '.recibos')), ['reter.' + basename(guardado)]);
  assert.equal(readFileSync(guardado, 'utf8'), 'segunda versão'); assert.equal(existsSync(solto), false);
});

test('cliente e sessão particionam o mesmo TMPDIR, e eventos sem identidade preservam o arquivo', posix, t => {
  const f = ensaio(t), r = f.helperCmd('id', 'novo');
  const hook = join(pacote, 'scripts/hook-sessao.mjs');
  for (const [runtime, event] of [['codex', { session_id: 'id', hook_event_name: 'Stop' }],
    ['claude', { hook_event_name: 'Stop' }], ['claude', { session_id: 'id', hook_event_name: 'SessionEnd' }]]) {
    const result = spawnSync(process.execPath, [hook, runtime], { input: JSON.stringify(event), env: f.env });
    assert.equal(result.status, 0);
    assert.ok(existsSync(r));
  }
});

test('um link de entrega na resposta retém o arquivo entre turnos e impede apenas a primeira conclusão', posix, t => {
  const f = ensaio(t), a = f.helperCmd('s', 'novo', 'pdf'), b = f.helperCmd('s', 'novo');
  writeFileSync(a, 'relatório');
  const resposta = { last_assistant_message: '[Baixar PDF](' + a.replace('rascunho', '%72ascunho') + ')' };
  assert.equal(f.evento('s', 'Stop', resposta), 'block');
  assert.equal(readFileSync(a, 'utf8'), 'relatório');
  assert.ok(!existsSync(b));
  assert.equal(f.evento('s', 'Stop', { ...resposta, stop_hook_active: true }), '');
  f.evento('s', 'Stop');
  assert.equal(JSON.parse(f.helperCmd('s', 'listar'))[0].estado, 'retido');
  const final = join(f.temp, 'resultado.pdf'); renameSync(a, final);
  f.evento('s', 'Stop');
  assert.equal(readFileSync(final, 'utf8'), 'relatório');
});

test('fim sem resposta preserva as reservas e citar a pasta, de qualquer jeito, retém seus arquivos', posix, t => {
  const f = ensaio(t), novo = () => { const path = f.helperCmd('s', 'novo', 'md'); gravacoes['Write e Edit do Claude'][1](path, 'relatório'); return path; };
  const a = novo(), pasta = dirname(a);
  f.evento('s', 'Stop', { last_assistant_message: null });
  assert.ok(existsSync(a));
  for (const citar of [p => `Arquivos em <${p}/>`, p => `Os três relatórios estão em ${p}.`, p => `Em ${p}, há três`, p => `Em ${p}: três`, p => `Prontos em **${p}**`,
    p => `Prontos em _${p}_`, p => `|pasta|${p}|`, p => `Prontos em “${p}”`, p => `Abra ${p}/*.md`, p => `Abra ${p}/rascunho-0123….md`]) {
    const b = novo();
    assert.equal(f.evento('s', 'Stop', { last_assistant_message: citar(pasta) }), 'block', citar('PASTA'));
    f.evento('s', 'Stop');
    assert.ok(existsSync(b), citar('PASTA'));
  }
  assert.ok(existsSync(a));
});

test('citar um rascunho sem a extensão ou com escape o retém, e o caminho inteiro de um não retém os outros', posix, t => {
  const f = ensaio(t);
  for (const citar of [p => p, p => basename(p).split('.')[0], p => basename(p).replace('-', '\\-').replace('.', '\\.'), p => dirname(p) + '//' + basename(p)]) {
    const [citado, outro] = [1, 2].map(() => f.helperCmd('s', 'novo', 'md'));
    assert.equal(f.evento('s', 'Stop', { last_assistant_message: `Veja ${citar(citado)}.` }), 'block', citar(citado));
    assert.deepEqual([citado, outro].map(p => existsSync(p)), [true, false], citar(citado));
  }
});

test('reservas simultâneas têm identidades independentes e dois Stop são idempotentes', posix, async t => {
  const f = ensaio(t);
  const executar = promisify(execFile);
  const reservar = async sid => (await executar('python3', ['-I', '-S', '-B', f.helper, 'claude', f.chave(sid), 'novo'], { env: f.env })).stdout.trim();
  const [a, b, c] = await Promise.all([reservar('a'), reservar('b'), reservar('a')]);
  assert.equal(new Set([a, b, c]).size, 3);
  const parar = () => new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [join(pacote, 'scripts/hook-sessao.mjs'), 'claude'], { env: f.env }, (e, out, err) => {
      if (e || err) reject(e || Error(err));
      else resolve(out);
    });
    child.stdin.end(JSON.stringify({ session_id: 'a', hook_event_name: 'Stop', last_assistant_message: 'ok' }));
  });
  await Promise.all([parar(), parar()]);
  assert.ok(!existsSync(a) && !existsSync(c) && existsSync(b));
});

test('uma pasta de sessão redirecionada não permite alcançar a reserva através do link', posix, t => {
  const f = ensaio(t), a = f.helperCmd('s', 'novo');
  writeFileSync(a, 'preservar');
  const antes = dirname(a), movido = join(f.temp, 'movido');
  renameSync(antes, movido); symlinkSync(movido, antes);
  const r = spawnSync(process.execPath, [join(pacote, 'scripts/hook-sessao.mjs'), 'claude'], {
    env: f.env, input: JSON.stringify({ session_id: 's', hook_event_name: 'Stop', last_assistant_message: 'ok' }), encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stderr, /incompleta/);
  assert.equal(readFileSync(join(movido, basename(a)), 'utf8'), 'preservar');
});
