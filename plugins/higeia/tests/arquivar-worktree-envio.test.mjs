// O push tem prazo próprio e diz por que falhou, sem mostrar credencial de URL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { fixture, recusa, selecao, semShell } from './support/worktree-falsa.mjs';

function abandonada(t) {
  const f = fixture(t); f.exclusivo(); f.envelhecer();
  const hook = (repositorio, nome, linhas) => {
    const pasta = join(repositorio, 'hooks'); mkdirSync(pasta, { recursive: true });
    writeFileSync(join(pasta, nome), ['#!/bin/sh', ...linhas, ''].join('\n'), { mode: 0o700 });
  };
  return { f, prePush: (...linhas) => hook(join(f.repo, '.git'), 'pre-push', linhas), servidor: (...linhas) => hook(f.remote, 'pre-receive', linhas) };
}

test('push com hook de 35 segundos termina e a worktree sai', semShell, t => {
  const { f, prePush } = abandonada(t);
  prePush('sleep 35');
  const inicio = Date.now();
  const p = f.prever(); assert.equal(p.acao, 'enviar-conferir-remover', p.motivo);
  const out = f.aplicar(p);
  assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.ok(Date.now() - inicio >= 35_000, 'o hook precisa ter rodado inteiro');
  assert.equal(f.git(f.remote, 'rev-parse', 'topico'), p.head);
  assert.equal(existsSync(f.wt), false);
});

test('motivo do hook, do git e do servidor chega à resposta', semShell, t => {
  const { f, prePush, servidor } = abandonada(t);
  const recusado = motivo => recusa(f, () => f.aplicar(f.prever()), motivo).motivo;
  prePush('echo "BLOQUEADO: falta changelog"', 'exit 1');
  assert.match(recusado(/Push recusado.*BLOQUEADO: falta changelog/), /failed to push some refs/);
  // Um hook falante na saída de erro não pode empurrar para fora o que ele disse na saída padrão, nem o contrário.
  prePush('echo "MOTIVO: teste vermelho"', 'i=0; while [ $i -lt 50 ]; do echo "linha $i" >&2; i=$((i + 1)); done', 'exit 1');
  recusado(/MOTIVO: teste vermelho/);
  prePush('i=0; while [ $i -lt 50 ]; do echo "linha $i"; i=$((i + 1)); done', 'printf "\\033[31mERRO: cor e fim\\033[0m\\n" >&2', 'exit 1');
  const colorido = recusado(/\| ERRO: cor e fim \|/);
  assert.ok(colorido.length < 1200, colorido);
  prePush('echo "MOTIVO: antes das dicas" >&2', 'for i in 1 2 3 4 5; do echo "hint: dica $i" >&2; done', 'exit 1');
  recusado(/MOTIVO: antes das dicas/);
  // O git também imprime uma linha "To", com o endereço.
  prePush('echo "To fix this, run: npm run format"', 'exit 1');
  assert.doesNotMatch(recusado(/To fix this, run: npm run format/), /\bTo \S+remote\.git/);
  prePush('exit 0');
  servidor('echo "ramo protegido pelo servidor"', 'exit 1');
  recusado(/remote: ramo protegido pelo servidor/);
  assert.equal(f.git(f.remote, 'branch', '--list', 'topico'), '');
});

// Só as últimas cinco linhas de cada saída aparecem: cada grupo de cinco pede um push.
function respostas(f, prePush, linhas) {
  const vistas = [];
  for (let i = 0; i < linhas.length; i += 5) {
    writeFileSync(join(f.root, 'impresso'), linhas.slice(i, i + 5).join('\n') + '\n');
    prePush(`cat '${join(f.root, 'impresso')}'`, 'exit 1');
    vistas.push(recusa(f, () => f.aplicar(f.prever()), /Push recusado/).motivo);
  }
  return vistas.join('\n');
}

test('a resposta tira usuário, senha, token e consulta das URLs', semShell, t => {
  const { f, prePush } = abandonada(t);
  const enderecos = ['https://ana:segredo1@exemplo.test/a.git', 'https://token-segredo2@exemplo.test/b.git',
    'ssh://ana:segredo3@exemplo.test:22/c.git', 'https://ana:segre/do4@exemplo.test/d.git', 'https://exemplo.test/e.git?token=segredo5#segredo6',
    'https://ana:123/segredo7@exemplo.test/f.git', 'https://:segre/do8@exemplo.test/g.git', 'https://segre/do9@exemplo.test/h.git', 'https://ana:se@gredo10@exemplo.test/i.git',
    "https://exemplo.test/j.git?a='segredo11'&b=segredo12", 'https://ana:segredo13 segredo14@exemplo.test/k.git'];
  const motivo = respostas(f, prePush, enderecos.map(url => `negado em '${url}'`));
  assert.doesNotMatch(motivo, /segre|gredo|do\d|ana/);
  for (const visivel of ['a', 'b', 'd', 'f', 'g', 'h', 'i', 'k']) assert.ok(motivo.includes(`'https://…@exemplo.test/${visivel}.git'`), visivel + ' em ' + motivo);
  for (const visivel of ["'ssh://…@exemplo.test:22/c.git'", "'https://exemplo.test/e.git'", "'https://exemplo.test/j.git'"]) assert.ok(motivo.includes(visivel), motivo);
});

test('a resposta tira os segredos que o hook imprime e mantém o motivo', semShell, t => {
  const { f, prePush } = abandonada(t), falso = prefixo => prefixo + 'FALSO0'.repeat(6);
  const motivo = respostas(f, prePush, ['Authorization: Bearer ' + falso('a'), "+ curl -H 'authorization: token " + falso('b') + "' https://exemplo.test", 'recebi bearer ' + falso('c'),
    'erro: ' + falso('gh' + 'p_') + ' sem escopo', falso('github' + '_pat_') + ' vencido', '//registro.test/:_authToken=' + falso('d'), '+ export AWS_SECRET_ACCESS_KEY=' + falso('e'),
    'x-access-token:' + falso('f') + '@exemplo.test/org/repo', 'DB_PASSWORD="' + falso('g') + ' com espaço ' + falso('h') + '"', '{"apiKey": "' + falso('i') + '", "ok": 1}',
    '/r.git?access_token=' + falso('j'), 'senha: ' + falso('k'), 'chave ' + falso('AK' + 'IA'),
    '+ docker login --username ana --password ' + falso('l') + ' registro.test', 'volta=https%3A%2F%2Fana%3A' + falso('m') + '%40exemplo.test',
    'Set-Cookie: sessao=' + falso('n') + '; HttpOnly', 'DB_PASS=' + falso('o'), '{"url":"https:\\/\\/ana:' + falso('p') + '@exemplo.test\\/r.git"}', 'npm_config_registry=https://exemplo.test/npm', 'MOTIVO: Authorization failed em src/token.ts',
    'soltos: ' + ['gl' + 'pat-', 'np' + 'm_', 'xo' + 'xb-', 's' + 'k-', 'r' + 'k_live_', 'AI' + 'za', 'ey' + 'J'].map(falso).join(' '),
    'APP_SECRET=' + falso('q') + ' DB_CREDENTIAL=' + falso('r') + " DB_SENHA='" + falso('s') + ' com espaço ' + falso('t') + "'",
    'ENCRYPTION_KEY=' + falso('u') + ' MYSQL_PWD=' + falso('v') + ' SSH_PASSPHRASE=' + falso('w') + ' //registro.test/:_auth=' + falso('x') + ' nome=n;AccountKey=' + falso('y'),
    "'password' => '" + falso('z') + "', password := " + falso('a') + ' {"password": "abc\\"' + falso('b') + '"}',
    'POST https://hooks.slack.com/services/T0/B0/' + falso('c') + ' https://discord.com/api/webhooks/1/' + falso('d') + ' https://api.telegram.org/bot1:' + falso('e') + '/sendMessage']);
  assert.doesNotMatch(motivo, /FALSO/);
  for (const visivel of ['sem escopo', ' vencido', 'AWS_SECRET_ACCESS_KEY=…', '"ok": 1', 'npm_config_registry=https://exemplo.test/npm', 'MOTIVO: Authorization failed em src/token.ts']) {
    assert.ok(motivo.includes(visivel), visivel + ' em ' + motivo);
  }
});

test('a resposta tira o usuário e a senha dados por opção de comando', semShell, t => {
  const { f, prePush } = abandonada(t);
  const motivo = respostas(f, prePush, ['+ curl -u ana:segredo1 https://exemplo.test/a', '+ curl --user ana:segredo2 https://exemplo.test/b', '+ curl --user=ana:segredo3 https://exemplo.test/c',
    "+ curl -sSu 'ana:segredo4 segredo5' https://exemplo.test/d", '+ curl -uana:segredo6 https://exemplo.test/e', '+ curl -u "ana:segredo7 \\" segredo8" https://exemplo.test/f',
    '+ curl -U ana:segredo9 https://exemplo.test/g', '+ curl --proxy-user ana:segredo10 https://exemplo.test/h', "+ curl -u ana:'segredo11 segredo12' https://exemplo.test/i",
    '+ curl -u ana:segredo13\\ segredo14 https://exemplo.test/j', '-u ana:segredo15 https://exemplo.test/k', "Command '['curl', '-u', 'ana:segredo16 segredo17', 'https://exemplo.test/l']' falhou",
    '["curl","--user","ana:segredo18 segredo19"]', '{"cmd": "curl -u \\"ana:segredo20 segredo21\\" x"}', "+ curl -u 'ana:segredo22 segredo23 sem fim", '+ curl -u "ana:segredo24 segredo25 sem fim',
    '+ curl -4u ana:segredo26 https://exemplo.test/m', '+ curl -0su ana:segredo27 https://exemplo.test/n', '+ curl -#u ana:segredo28 https://exemplo.test/o', '+ curl -:u ana:segredo29 https://exemplo.test/p',
    '+ git push -u origin topico', '+ python -u suite.py', '+ pip install --user pacote', 'nota-u ana:visivel']);
  assert.doesNotMatch(motivo, /segredo|ana:(?!visivel)/);
  for (const visivel of [...'abcdefghijklmnop'].map(letra => 'https://exemplo.test/' + letra).concat('git push -u origin topico', 'python -u suite.py', 'pip install --user pacote', 'nota-u ana:visivel')) {
    assert.ok(motivo.includes(visivel), visivel + ' em ' + motivo);
  }
});

test('a resposta tira a chave privada impressa numa linha ou em várias', semShell, t => {
  const { f, prePush } = abandonada(t), chave = 'PRIVATE' + ' KEY', corpo = 'falsa '.repeat(9);
  const inteira = (tipo, separador = ' ', meio = corpo) => `-----BEGIN ${tipo}-----${separador}${meio}${separador}-----END ${tipo}-----`;
  const ssh2 = { inicio: `---- BEGIN SSH2 ENCRYPTED ${chave} ----`, fim: `---- END SSH2 ENCRYPTED ${chave} ----` };
  const motivo = respostas(f, prePush, [inteira(chave), 'DEPLOY_KEY=' + inteira('RSA ' + chave, '\\n'), '{"private_key": "' + inteira('EC ' + chave, '\\n') + '"}',
    inteira('PGP ' + chave + ' BLOCK'), `${ssh2.inicio} ${corpo} ${ssh2.fim}`,
    inteira('OPENSSH ' + chave, ' ', corpo.repeat(50)), `BLOQUEADO: config.pem traz -----BEGIN ${chave}-----`, 'BLOQUEADO: tire a chave', inteira('PUBLIC KEY', ' ', 'visivel'),
    // Só um pedaço da chave: sem o cabeçalho ou sem o rodapé.
    `${corpo} ${ssh2.fim}`, `${ssh2.inicio} ${corpo}`,
    // Em várias linhas, a última do corpo pode ser curta demais para parecer token.
    inteira('RSA ' + chave, '\n', 'falsa1\nfalsa2=='), `BLOQUEADO: outro.pem traz -----BEGIN ${chave}-----`, 'BLOQUEADO: são duas chaves', [ssh2.inicio, 'falsa3', ssh2.fim].join('\n')]);
  assert.doesNotMatch(motivo, /falsa/);
  for (const visivel of ['DEPLOY_KEY=', 'BLOQUEADO: config.pem traz …', 'BLOQUEADO: tire a chave', '-----BEGIN PUBLIC KEY----- visivel', 'BLOQUEADO: outro.pem traz …', 'BLOQUEADO: são duas chaves']) assert.ok(motivo.includes(visivel), visivel + ' em ' + motivo);
});

test('a resposta tira token de prefixo desconhecido e mantém nome, caminho e versão', semShell, t => {
  const { f, prePush } = abandonada(t);
  // Montados na hora e sempre iguais: um token escrito aqui dispararia o detector de segredos do servidor.
  let semente = 0;
  const corpo = (tamanho, alfabeto) => Array.from({ length: tamanho }, () => alfabeto[createHash('sha256').update('ficticio ' + semente++).digest().readUInt32BE() % alfabeto.length]).join('');
  const numeros = '0123456789', hex = numeros + 'abcdef', maiusculas = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', minusculas = maiusculas.toLowerCase(), letras = maiusculas + minusculas, alfanumerico = letras + numeros, url = alfanumerico + '-_';
  const formatos = [() => 'hf_' + corpo(34, letras), () => 'dop_v1_' + corpo(64, hex), () => 'shpat_' + corpo(32, hex), () => 'pypi-' + corpo(120, url), () => 'glrt-' + corpo(20, url),
    () => 'SG.' + corpo(22, url) + '.' + corpo(43, url), () => 'ya29.' + corpo(80, url), () => 'dckr_pat_' + corpo(27, url), () => 'sbp_' + corpo(40, hex), () => 'AGE-SECRET-KEY-1' + corpo(58, maiusculas + numeros),
    () => [8, 4, 4, 4, 12].map(tamanho => corpo(tamanho, hex)).join('-'), () => corpo(16, hex), () => corpo(24, alfanumerico), () => corpo(40, hex), () => corpo(40, alfanumerico),
    () => corpo(13, letras) + '/' + corpo(7, alfanumerico) + '/' + corpo(18, letras), () => corpo(64, alfanumerico + '+/'), () => corpo(42, alfanumerico + '+/') + '==',
    () => 'tok_' + corpo(12, minusculas) + corpo(5, numeros), () => 'tok_' + corpo(20, minusculas), () => 'TOK-' + corpo(20, maiusculas),
    () => Array.from({ length: 4 }, () => corpo(8, alfanumerico)).join('-'), () => 'servicos/notificacoes/integracoes/producao/' + corpo(24, alfanumerico)];
  const nomes = ['plugins/higeia/tests/arquivar-worktree-envio.test.mjs:57:3', 'src/components/UserProfileSettingsPage.tsx', 'shouldReturnErrorWhenUserIsNotFound', 'claude/296-odin-loop-990ba6',
    'commit 6f054e83', '2026-12-24T06:00:00.000Z', 'dados/relatorio2024-final.csv', 'incompatibilidades', 'node_modules/@types/node/index.d.ts', 'eslint-plugin-react-hooks/exhaustive-deps', 'com.exemplo.aplicativo.MainActivity',
    '/Applications/Exemplo.app/Contents/MacOS/Exemplo', 'pacote-de-exemplo==12.10.3', 'CONFIGURACAO_DE_PRODUCAO_2026', 'x86_64-unknown-linux-gnu', '==================================================', 'esperava 1735036200123456789',
    // Sigla e número no meio do nome são comuns no arquivo e no teste que falharam, que é o que a pessoa precisa ler.
    'FAIL src/api/OAuth2Client.test.ts', 'TestHTTPServerTimeout', 'src/hooks/useSQLiteDatabase.ts', './sqlite3Adapter', 'src/utils/base64Encoder.test.ts', 'src/services/UserAPIController.spec.ts',
    'github.com/org/repo/internal/oauth2provider', 'supabase/migrations/20241224T103000_create_users.sql', 'OAuth2ClientCredentialsTest', 'testLoginV2WithInvalidPassword', 'src/lib/convertUtf8ToBase64.ts',
    'src/regras/validaCpfCnpj.test.ts', 'customresourcedefinitions', 'PYTHONDONTWRITEBYTECODE', 'claude/301-forja-ci-29fc6a'];
  const motivo = respostas(f, prePush, [...formatos.map((gerar, i) => `formato ${i}: ${Array.from({ length: 4 }, gerar).join(' ')} fim`), ...nomes.map(nome => `nome ${nome} fim`)]);
  for (const i of formatos.keys()) assert.ok(motivo.includes(`formato ${i}: … … … … fim`), `formato ${i} em ${motivo}`);
  for (const nome of nomes) assert.ok(motivo.includes(`nome ${nome} fim`), `${nome} em ${motivo}`);
});

test('linha enorme no hook não trava a resposta nem mostra segredo cortado ao meio', semShell, t => {
  const { f, prePush } = abandonada(t), inicio = Date.now();
  const motivo = respostas(f, prePush, ['a'.repeat(320_000), 'https://exemplo.test/b,'.repeat(90_000),
    'x '.repeat(3000) + 'https://ana:' + 'segredo'.repeat(400) + '@exemplo.test/fim', 'MOTIVO: fim da linha longa']);
  assert.match(motivo, /MOTIVO: fim da linha longa/);
  assert.doesNotMatch(motivo, /segredo/);
  // Uma busca quadrática levaria minutos com esses tamanhos.
  assert.ok(Date.now() - inicio < 25_000, `${Date.now() - inicio} ms`);
});

test('push de seleção recusado também diz o motivo', semShell, t => {
  const { f, prePush } = abandonada(t); const args = selecao(f);
  prePush('echo "BLOQUEADO: branch de arquivo"', 'exit 1');
  recusa(f, () => f.aplicar(f.prever(...args), ...args), /Push recusado.*BLOQUEADO: branch de arquivo/);
});

test('endereço de envio trocado depois da prévia não recebe a branch', t => {
  const { f } = abandonada(t), outro = join(f.root, 'outro.git');
  const p = f.prever(); assert.equal(p.acao, 'enviar-conferir-remover', p.motivo);
  f.git(f.repo, 'init', '--bare', outro); f.git(f.repo, 'remote', 'set-url', '--push', 'origin', outro);
  recusa(f, () => f.aplicar(p), /plano atual/);
  for (const servidor of [outro, f.remote]) assert.equal(f.git(servidor, 'branch', '--list', 'topico'), '');
});

test('a prévia mostra para onde a branch inteira vai, e só quando vai enviar', t => {
  const { f } = abandonada(t), outro = join(f.root, 'outro.git');
  f.git(f.repo, 'init', '--bare', outro); f.git(f.repo, 'remote', 'set-url', '--push', 'origin', outro);
  const p = f.prever(); assert.equal(p.acao, 'enviar-conferir-remover', p.motivo);
  assert.equal(p.destinoEnvio, outro);
  f.git(f.repo, 'push', outro, 'topico');
  const copiada = f.prever(); assert.equal(copiada.acao, 'remover-com-copia', copiada.motivo);
  f.git(f.repo, 'merge', '--ff-only', 'topico'); f.git(f.repo, 'push', f.remote, 'main');
  const integrada = f.prever(); assert.equal(integrada.acao, 'remover-integrada', integrada.motivo);
  for (const semEnvio of [copiada, integrada]) assert.equal('destinoEnvio' in semEnvio, false);
});

test('a branch inteira vai para o endereço mostrado, mesmo com regras encadeadas', t => {
  const { f } = abandonada(t), backup = join(f.root, 'backup.git'), outro = join(f.root, 'outro.git');
  for (const pasta of [backup, outro]) f.git(f.repo, 'init', '--bare', pasta);
  f.git(f.repo, 'config', `url.${backup}.pushInsteadOf`, f.remote);
  const antes = f.prever(); assert.equal(antes.destinoEnvio, backup, antes.motivo);
  // O remoto continua apontando para o backup, mas o git levaria a branch para outro endereço.
  f.git(f.repo, 'config', `url.${outro}.insteadOf`, backup);
  recusa(f, () => f.aplicar(antes), /plano atual/);
  assert.equal(f.prever().destinoEnvio, outro);
  f.git(f.repo, 'config', '--unset', `url.${outro}.insteadOf`);
  f.git(f.repo, 'config', `url.${outro}.pushInsteadOf`, backup);
  const p = f.prever(); assert.equal(p.destinoEnvio, backup, p.motivo);
  // Com GIT_CONFIG, o comando git config lê outro arquivo e não vê a regra, mas o push continua obedecendo a ela.
  f.env.GIT_CONFIG = join(f.root, 'outra-config'); writeFileSync(f.env.GIT_CONFIG, '');
  const out = f.aplicar(p); assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.equal(f.git(backup, 'rev-parse', 'topico'), p.head);
  for (const servidor of [outro, f.remote]) assert.equal(f.git(servidor, 'branch', '--list', 'topico'), '');
});

test('endereço que também é nome de remoto não leva a branch para o pushurl dele', t => {
  const { f } = abandonada(t), args = selecao(f), [mostrado, outro] = ['mostrado.git', 'outro.git'].map(nome => join(f.root, nome));
  for (const pasta of [mostrado, outro]) f.git(f.repo, 'init', '--bare', pasta);
  const apontar = (nome, url) => { for (const [chave, valor] of [['origin.pushurl', nome], [nome + '.url', url], [nome + '.pushurl', outro]]) f.git(f.repo, 'config', 'remote.' + chave, valor); };
  const recebidas = () => [mostrado, outro].map(servidor => f.git(servidor, 'for-each-ref', '--format=%(refname:short)'));
  apontar('backup', mostrado);
  for (const extras of [args, []]) {
    if (!extras.length) { rmSync(join(f.wt, 'entrega.txt')); f.envelhecer(); }
    const p = f.prever(...extras); assert.equal(p.destinoEnvio, mostrado, p.motivo);
    recusa(f, () => f.aplicar(p, ...extras), /Destinos de push e consulta divergentes/);
    assert.deepEqual(recebidas(), ['', '']);
  }
  // Se o nome do remoto é o próprio endereço, a branch chega ao que a prévia mostrou.
  const endereco = pathToFileURL(mostrado).href; apontar(endereco, endereco);
  const p = f.prever(); assert.equal(p.destinoEnvio, endereco, p.motivo);
  const out = f.aplicar(p); assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.deepEqual(recebidas(), ['topico', '']);
});

test('o hook de pre-push recebe o endereço de envio, pelo qual o Git LFS acha o remoto de verdade', semShell, t => {
  const { f, prePush } = abandonada(t), args = selecao(f), envio = join(f.root, 'envio.git'), visto = join(f.root, 'visto');
  // Como quem lê por https e envia por ssh: a regra leva ao endereço de envio, mas não alcança esse endereço.
  f.git(f.repo, 'init', '--bare', envio); f.git(f.repo, 'config', `url.${envio}.pushInsteadOf`, f.remote);
  prePush(`printf '%s ' "$1" "$2" >> '${visto}'`);
  const arquivada = f.aplicar(f.prever(...args), ...args); assert.equal(arquivada.resultado, 'seleção arquivada', arquivada.motivo);
  rmSync(join(f.wt, 'entrega.txt')); f.envelhecer();
  const out = f.aplicar(f.prever()); assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.equal(readFileSync(visto, 'utf8'), `${envio} `.repeat(4));
});

test('endereço que muda na hora do envio não recebe a branch inteira', semShell, t => {
  const { f } = abandonada(t), desvio = join(f.root, 'desvio.git'), p = f.prever();
  f.git(f.repo, 'init', '--bare', desvio);
  f.interceptar('*"ls-remote --get-url -- higeia-"*', { antes: `'${f.gitReal}' -C '${f.repo}' config 'url.${desvio}.insteadOf' '${f.remote}'` });
  recusa(f, () => f.aplicar(p), /Destinos de push e consulta divergentes/);
  for (const servidor of [desvio, f.remote]) assert.equal(f.git(servidor, 'branch', '--list', 'topico'), '');
});

test('o endereço de envio aparece sem senha, token nem consulta', semShell, t => {
  const { f } = abandonada(t), args = selecao(f);
  for (const [endereco, visivel] of [['https://ana:segredo@exemplo.test/r.git?token=segredo#segredo', 'https://exemplo.test/r.git'], ['https://segredo@exemplo.test/r.git', 'https://exemplo.test/r.git'],
    ['HTTPS://ana:se@gredo@exemplo.test/r@v1/r.git', 'HTTPS://exemplo.test/r@v1/r.git'], ['ssh://git:segredo@exemplo.test:2222/r.git', 'ssh://git@exemplo.test:2222/r.git'],
    ['ssh://git@exemplo.test:2222/r.git', 'ssh://git@exemplo.test:2222/r.git'], ['git@exemplo.test:org/r.git', 'git@exemplo.test:org/r.git'],
    ['ssh+git://git:segredo@exemplo.test/r.git', 'ssh+git://git@exemplo.test/r.git'], ['git+ssh://git:segredo@exemplo.test/r.git', 'git+ssh://git@exemplo.test/r.git'],
    ['https::https://ana:segredo@exemplo.test/r.git', 'https::https://exemplo.test/r.git']]) {
    for (const extras of [[], args]) {
      if (extras.length) writeFileSync(join(f.wt, 'entrega.txt'), 'seleção\n'); else rmSync(join(f.wt, 'entrega.txt'), { force: true });
      f.envelhecer(); f.interceptar('*"ls-remote --get-url"*', { noLugar: `echo '${endereco}'` });
      const p = f.prever(...extras); assert.equal(p.destinoEnvio, visivel, p.motivo);
      assert.doesNotMatch(JSON.stringify(p), /segredo|gredo@/);
    }
  }
});

test('tag local não acompanha o push da seleção nem o da branch', t => {
  const { f } = abandonada(t); const args = selecao(f);
  f.git(f.repo, 'config', 'push.followTags', 'true'); f.git(f.repo, 'tag', '-a', 'interna', '-m', 'só local', 'topico');
  const arquivada = f.aplicar(f.prever(...args), ...args); assert.equal(arquivada.resultado, 'seleção arquivada', arquivada.motivo);
  rmSync(join(f.wt, 'entrega.txt')); f.envelhecer();
  const out = f.aplicar(f.prever()); assert.equal(out.resultado, 'worktree removida', out.motivo);
  assert.equal(f.git(f.remote, 'tag', '--list'), '');
});

test('push e remoção cortados pelo prazo dizem que o tempo esgotou', semShell, t => {
  const { f, prePush } = abandonada(t);
  prePush('echo "rodando a suíte"', 'sleep 20');
  // Encurta só os prazos longos, para não esperar o limite real.
  const prazos = join(f.root, 'prazos');
  f.interceptarNode(`const original = childProcess.spawnSync;
childProcess.spawnSync = (comando, args, opcoes) => {
  if (comando === 'git' && opcoes.timeout > 60_000) {
    fs.appendFileSync(${JSON.stringify(prazos)}, args.includes('push') ? 'push ' : args.includes('remove') ? 'remove ' : 'outro ');
    opcoes = { ...opcoes, timeout: 3000 };
  }
  return original(comando, args, opcoes);
};`);
  recusa(f, () => f.aplicar(f.prever()), /Push recusado ou inconclusivo.*Tempo esgotado: o git passou de 10 minutos.*rodando a suíte/);
  prePush('exit 0');
  f.interceptar('*"worktree remove"*', { noLugar: 'sleep 20' });
  const out = recusa(f, () => f.aplicar(f.prever()), /pasta pode estar incompleta.*commits estão salvos.*Tempo esgotado/);
  assert.equal(f.git(f.repo, 'rev-parse', out.recuperacao.branchLocal), out.recuperacao.commit);
  assert.equal(readFileSync(prazos, 'utf8'), 'push push remove ', 'só o push e a remoção têm o prazo longo');
});

test('nome comum de credencial é recusado em qualquer parte do caminho', t => {
  const f = fixture(t);
  const args = ['--branch-arquivo', 'arquivo/teste', '--destino-local', join(f.root, 'recuperacao')];
  const recusar = caminho => assert.match(f.prever(...args, '--selecionar', 'normal.txt', '--selecionar', caminho).motivo,
    /^Seleção recusa .*nome comum de credencial/, caminho);
  writeFileSync(join(f.wt, 'normal.txt'), 'texto');
  // Os que já eram recusados e os que passavam antes da issue 300.
  for (const caminho of ['.env', '.env.local', '.envrc', '.netrc', '.npmrc', '.pypirc', '.git-credentials', '.ssh/config', '.aws/x', '.kube/config',
    '.docker/config.json', 'credentials', 'credentials.json', 'secret', 'secrets.yml', 'id_rsa', 'id_ed25519', 'x.db', 'x.sqlite3-wal', 'x.tfstate.backup',
    'x.tfvars', 'x.key', 'X.PEM', 'x.pfx', 'x.p12', 'x.kdbx',
    'producao.env', 'prod.env', 'client_secret_123.json', 'serviceAccountKey.json', 'AuthKey_ABC.p8', 'chave.jks', 'upload.keystore', '.pgpass',
    '.htpasswd', '.dockercfg', 'chave.ppk', 'aws_credentials', 'senhas.txt', 'app-secrets.yaml', 'config/service-account.prod.json', 'Credenciais.md',
    '.env cópia', '.env 2', '.env2', '.env~', 'rootkey.csv', 'ana_accessKeys.csv', 'token.json', 'kubeconfig.yaml', 'keystore.properties', '.dev.vars', '.vault-token',
    'rclone.conf', '.my.cnf', 'testes/.auth/user.json', 'senhas.md', 'senhas-clientes.xlsx']) recusar(caminho);
});

test('nome que só lembra credencial continua podendo ser arquivado', t => {
  const f = fixture(t);
  const nomes = ['secretaria.md', 'Secretário.txt', 'ambiente.md', 'environment.ts', 'redefinir-senha.tsx', 'chaveiro.txt', 'monkey.txt', 'service-accounting.md',
    'password-reset.json', 'tokens.json', 'auth.json', 'x.environment', 'politica-de-senhas.md'];
  for (const nome of nomes) writeFileSync(join(f.wt, nome), 'texto');
  const p = f.prever(...nomes.flatMap(nome => ['--selecionar', nome]), '--branch-arquivo', 'arquivo/teste', '--destino-local', join(f.root, 'recuperacao'));
  assert.equal(p.selecao?.length, nomes.length, p.motivo);
});

test('conteúdo com cabeçalho de chave privada é recusado, qualquer que seja o nome', t => {
  const f = fixture(t); const args = selecao(f);
  const arquivo = join(f.wt, 'entrega.txt');
  const cabecalho = tipo => `-----BEGIN ${tipo}-----`;
  const chave = 'PRIVATE' + ' KEY';
  const casos = [cabecalho(chave), cabecalho('RSA ' + chave), cabecalho('ENCRYPTED ' + chave), cabecalho('OPENSSH ' + chave),
    cabecalho('PGP ' + chave + ' BLOCK'), '---- BEGIN SSH2 ENCRYPTED ' + chave + ' ----', 'PuTTY-User-Key-File' + '-3: ssh-ed25519',
    JSON.stringify({ private_key: cabecalho(chave) + '\nficticio' })];
  for (const texto of casos) {
    for (const codificacao of ['utf8', 'utf16le']) {
      writeFileSync(arquivo, 'anotações\n' + texto + '\nficticio\n', codificacao);
      recusa(f, () => f.prever(...args), /^Seleção recusa entrega\.txt: o conteúdo tem cabeçalho de chave privada/);
    }
  }
  writeFileSync(arquivo, cabecalho('PUBLIC KEY') + '\n' + cabecalho('CERTIFICATE') + '\nA private key fica fora daqui.\n');
  assert.equal(f.prever(...args).acao, 'arquivar-selecao');
});
