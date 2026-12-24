// As conferências feitas logo antes de fechar, mover ou apagar. Cada caso usa arquivos reais em pasta temporária
// e confere que nada foi perdido. Nenhum processo é iniciado: ps, lsof, osascript e open são respostas do teste.
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const posix = { skip: process.platform === 'win32' };

function python(t, script, preparo, caso) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'higeia-recusas-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync('python3', ['-I', '-B', '-c', `
import os, runpy, subprocess, sys
from pathlib import Path
from subprocess import CompletedProcess
from unittest.mock import patch
m = runpy.run_path(sys.argv[1])
root = Path(sys.argv[2])

def recusa(motivo, operacao, *args, **kwargs):
    try:
        operacao(*args, **kwargs)
    except (ValueError, RuntimeError) as erro:
        assert motivo in str(erro), str(erro)
        return str(erro)
    raise AssertionError('Deveria ter recusado: ' + motivo)

def proibido(*args, **kwargs):
    raise AssertionError('Nenhum processo pode ser iniciado: ' + repr(args))
subprocess.Popen = proibido

def trocar(path, conteudo=b'entrega'):
    """Põe outra pasta no lugar da que foi conferida."""
    path.rename(path.with_name(path.name + '.antiga'))
    path.mkdir(mode=0o700)
    (path / 'entrega').write_bytes(conteudo)
${preparo}
${caso}
`, fileURLToPath(new URL('../scripts/' + script, import.meta.url)), root], { stdio: 'pipe' });
}

// O bundle inventado garante que nem um executor sem a trava alcançaria um app instalado.
const apps = (t, caso) => python(t, 'caches-apps.py', `
APPS = m['APPS']
APPS['chrome'] = ('Higeia Teste A', 'teste.higeia.a', ['A'])
APPS['claude'] = ('Higeia Teste B', 'teste.higeia.b', ['B'])
APPS['slack'] = ('Higeia Teste C', 'teste.higeia.c', ['C'])
def cache(app): return root / APPS[app][2][0] / 'Cache/Cache_Data'
for app in APPS:
    cache(app).mkdir(parents=True)
    (cache(app) / 'bloco').write_bytes(b'x' * 65536)
def plano(selecao): return m['previa'](root, selecao)[0]['plano']
class Controle:
    def __init__(self, nome): self.nome, self.ativo = nome, True
    def hospeda_sessao(self): return False
    def estado(self): return {'ativo': self.ativo}
    def parado(self): return not self.ativo
    def fechar(self): self.ativo = False
    def abrir(self): self.ativo = True
    def pronto(self): return self.ativo
def rodar(selecao, classe=Controle): return m['aplicar'](root, selecao, plano(selecao), classe)
`, caso);

// Processos de mentira acima do executor, do mais próximo ao mais distante.
const acima = `
class Vigiado(m['Aplicativo']):
    def fechar(self): raise AssertionError('fechou ' + self.bundle)
def ps(*comandos):
    pids = [os.getpid(), *range(70001, 70001 + len(comandos))]
    linhas = [f'{pid:>5} {pai:>5} {comando}' for pid, pai, comando in zip(pids, [*pids[1:], 1], ['/usr/bin/python3', *comandos])]
    return '\\n'.join(['    1     0 /sbin/launchd', *linhas, '  501     1 /Applications/Higeia Teste B.app/Contents/MacOS/B', ''])
def com_ps(saida, operacao, **ambiente):
    os.environ.pop('__CFBundleIdentifier', None)
    os.environ.update(ambiente)
    def responder(args, **kwargs):
        assert args[0] == '/bin/ps', args
        return saida
    with patch('subprocess.check_output', responder):
        return operacao()
`;

test('app que abriu a sessão é recusado antes de fechar qualquer app', posix, t => {
  apps(t, acima + `
selecao = ['chrome', 'claude']
chave = plano(selecao)
aplicar = lambda: m['aplicar'](root, selecao, chave, Vigiado)
dentro = ps('/bin/zsh', '/opt/x/claude', '/Applications/Higeia Teste B.app/Contents/Helpers/auxiliar',
            '/Applications/Higeia Teste B.app/Contents/MacOS/B')
motivo = com_ps(dentro, lambda: recusa('O app Higeia Teste B abriu esta sessão', aplicar))
assert 'nenhum app foi fechado' in motivo.lower() and 'Terminal' in motivo, motivo
# Um executor em segundo plano perde os pais, mas herda do app o identificador.
solto = ps()
com_ps(solto, lambda: recusa('O app Higeia Teste B abriu esta sessão', aplicar), __CFBundleIdentifier='teste.higeia.b')
# Sem encontrar o próprio processo, a resposta é desconhecida, e não "pode fechar".
com_ps('    1     0 /sbin/launchd\\n', lambda: recusa('Não foi possível conferir', aplicar))
assert all((cache(app) / 'bloco').is_file() for app in APPS)
`);
});

test('fora do app, a mesma limpeza segue', posix, t => {
  apps(t, acima + `
class Livre(Controle):
    def __init__(self, nome):
        super().__init__(nome)
        self.real = m['Aplicativo'](nome)
    def hospeda_sessao(self): return self.real.hospeda_sessao()
terminal = ps('/bin/zsh', '/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal')
r = com_ps(terminal, lambda: rodar(['chrome', 'claude'], Livre), __CFBundleIdentifier='com.apple.Terminal')
assert r['completo'], r
assert not (cache('claude') / 'bloco').exists() and (cache('slack') / 'bloco').is_file()
`);
});

test('cache de outro dono ou em outro volume interrompe a medição', posix, t => {
  apps(t, `
with patch('os.getuid', return_value=os.getuid() + 1):
    recusa('Proprietário ou volume inesperado', plano, ['chrome'])
real = os.stat
class OutroVolume:
    def __init__(self, st): self.st = st
    def __getattr__(self, nome): return self.st.st_dev + 1 if nome == 'st_dev' else getattr(self.st, nome)
def montado(path, **kwargs):
    st = real(path, **kwargs)
    return OutroVolume(st) if path == 'bloco' else st
with patch('os.stat', montado):
    recusa('Proprietário ou volume inesperado', plano, ['chrome'])
assert plano(['chrome'])
`);
});

test('pasta de cache trocada em qualquer etapa fica inteira', posix, t => {
  apps(t, `
raiz, reserva = cache('chrome'), m['reserva'](cache('chrome'))
def rodar_e_conferir(motivo, classe, entrega):
    r = rodar(['chrome'], classe)
    item = r['apps']['chrome']
    assert not r['completo'] and motivo in item['erro'], item
    assert entrega.read_bytes() == b'entrega', 'a pasta posta no lugar não pode ser apagada'
def recomecar():
    import shutil
    shutil.rmtree(raiz.parent)
    raiz.mkdir(parents=True)
    (raiz / 'bloco').write_bytes(b'x')

class TrocaAoFechar(Controle):
    def fechar(self):
        super().fechar()
        trocar(raiz)
rodar_e_conferir('Raízes mudaram', TrocaAoFechar, raiz / 'entrega')

recomecar()
class TrocaDepoisDeMedir(Controle):
    def parado(self):
        if not (raiz / 'entrega').exists(): trocar(raiz)
        return super().parado()
rodar_e_conferir('Raiz substituída', TrocaDepoisDeMedir, raiz / 'entrega')

recomecar()
class ReabreNoMeio(Controle):
    def parado(self): return False
rodar_e_conferir('Aplicativo reaberto', type('R', (ReabreNoMeio,), {'fechar': lambda self: (raiz / 'entrega').write_bytes(b'entrega')}), raiz / 'entrega')

recomecar()
class TrocaAReserva(Controle):
    def pronto(self):
        if not (reserva / 'entrega').exists(): trocar(reserva)
        return super().pronto()
rodar_e_conferir('Confira as reservas', TrocaAReserva, reserva / 'entrega')
`);
});

test('auxiliar ainda aberto, app que não volta e outra limpeza em curso preservam o cache', posix, t => {
  apps(t, `
import fcntl
relogio, bloco = [0], cache('chrome') / 'bloco'
def esperar(_): relogio[0] += 60
def preservado(motivo, classe):
    with patch('time.sleep', esperar), patch('time.monotonic', lambda: relogio[0]):
        r = rodar(['chrome'], classe)
    assert not r['completo'] and motivo in r['apps']['chrome']['erro'], r
    assert bloco.is_file()

class Real(m['Aplicativo']):
    ativo = True
    def hospeda_sessao(self): return False
    def abrir(self): Real.ativo = True
    def pronto(self): return True
def responder(args, **kwargs):
    if args[0] == '/bin/ps': return '/sbin/launchd\\n/Applications/Higeia Teste A.app/Contents/Frameworks/Auxiliar\\n'
    assert args[0] == '/usr/bin/osascript', args
    if args[-1] == 'sair': Real.ativo = False
    return '{"ativo": %s}' % str(Real.ativo).lower()
with patch('subprocess.check_output', responder):
    preservado('auxiliar continua em uso', Real)

class NaoVolta(Controle):
    def abrir(self): pass
preservado('Reabertura sem confirmação', NaoVolta)

trava = os.open(root, os.O_RDONLY)
fcntl.flock(trava, fcntl.LOCK_EX)
try: rodar(['chrome'])
except BlockingIOError: pass
else: raise AssertionError('duas limpezas ao mesmo tempo')
os.close(trava)
assert bloco.is_file() and rodar(['chrome'])['completo'] and not bloco.exists()
`);
});

test('subpasta trocada durante a remoção fica inteira', posix, t => {
  apps(t, `
sub = cache('chrome') / 'sub'
sub.mkdir()
(sub / 'velho').write_bytes(b'x')
real, apagando = os.stat, []
class Reaberto(Controle):
    def abrir(self):
        super().abrir()
        apagando.append(True)
def trocar_depois_de_ver(path, **kwargs):
    st = real(path, **kwargs)
    if path == 'sub' and apagando:
        apagando.clear()
        trocar(m['reserva'](cache('chrome')) / 'sub')
    return st
with patch('os.stat', trocar_depois_de_ver):
    r = rodar(['chrome'], Reaberto)
assert not r['completo'] and 'Diretório substituído' in r['apps']['chrome']['erro'], r
assert (sub / 'entrega').read_bytes() == b'entrega'
`);
});

const modulos = (t, caso) => python(t, 'cache-modulos.py', `
cache, reserva = root / 'cache', root / '.higeia-modulos-em-revisao'
a, b = cache / 'ABC' / 'Foundation-ABC.pcm', cache / 'ABC' / 'Darwin-ABC.pcm'
a.parent.mkdir(parents=True)
for arquivo in (a, b): arquivo.write_bytes(b'CPCHorigem')
def aplicar(testar=lambda _: True, checar=lambda _: None):
    return m['aplicar'](cache, m['inventario'](cache)[1], checar, testar)
m['aplicar'].__globals__['blocos_do_cache'] = lambda _: 0
def intactos():
    assert a.read_bytes() == b.read_bytes() == b'CPCHorigem' and not reserva.exists()
`, caso);

test('compilador ativo, cache aberto ou consulta inconclusiva impede mover módulos', posix, t => {
  modulos(t, `
conferir = m['conferir_uso']
livre = (1, b'', b'')
def com(processos, lsof=livre, isolados=livre):
    def responder(args, **kwargs):
        if args[0] == '/bin/ps': return CompletedProcess(args, 0, processos, '')
        assert args[0] == '/usr/sbin/lsof', args
        return CompletedProcess(args, *{str(cache): lsof, str(reserva): isolados}[args[-1]])
    return patch('subprocess.run', responder)
outros = '/sbin/launchd\\n/usr/bin/clangd-parecido\\n/Applications/Xcodes.app/Contents/MacOS/Xcodes\\n'
for ativo in ('/Applications/Xcode.app/Contents/MacOS/Xcode', '/usr/bin/xcodebuild', '/x/bin/clang', '/x/bin/clang++',
              '/x/bin/clang-17', '/x/bin/swift-frontend', '/x/XCBBuildService'):
    with com(outros + ativo + '\\n'): recusa('Xcode ou compilador ativo', aplicar, checar=conferir)
for lsof in ((0, b'4321\\n', b''), (1, b'4321\\n', b''), (1, b'', b'lsof: sem acesso\\n'), (2, b'', b'')):
    with com(outros, lsof): recusa('Cache em uso ou inspeção', aplicar, checar=conferir)
    # Quem abriu o módulo antes do isolamento continua com ele aberto na pasta isolada.
    with com(outros, isolados=lsof): recusa('Cache em uso ou inspeção', aplicar, checar=conferir)
intactos()
# Um compilador que começa durante a prova também conta.
def compilar_e_deixar_aberto(_):
    ativos.append('/x/bin/clang\\n')
    return True
ativos = [outros]
def responder(args, **kwargs):
    return CompletedProcess(args, 0, ''.join(ativos), '') if args[0] == '/bin/ps' else CompletedProcess(args, *livre)
with patch('subprocess.run', responder): recusa('Xcode ou compilador ativo', aplicar, compilar_e_deixar_aberto, conferir)
def abrir_o_cache(_):
    abertos.append(str(cache))
    return True
abertos = []
def responder(args, **kwargs):
    if args[0] == '/bin/ps': return CompletedProcess(args, 0, outros, '')
    return CompletedProcess(args, *((0, b'4321\\n', b'') if args[-1] in abertos else livre))
with patch('subprocess.run', responder): recusa('Cache em uso ou inspeção', aplicar, abrir_o_cache, conferir)
intactos()
with com(outros): assert aplicar(checar=conferir)['arquivos'] == 2
`);
});

test('módulo alterado entre o plano e o isolamento volta para o lugar', posix, t => {
  modulos(t, `
g = m['aplicar'].__globals__
resumir = g['previa']
def alterar_depois_do_plano(*args):
    resumo = resumir(*args)
    b.write_bytes(b'CPCHnovo')
    return resumo
with patch.dict(g, previa=alterar_depois_do_plano):
    recusa('O arquivo mudou antes do isolamento', aplicar)
assert a.read_bytes() == b'CPCHorigem' and b.read_bytes() == b'CPCHnovo' and not reserva.exists()

b.write_bytes(b'CPCHorigem')
mover = os.rename
def alterar_ao_mover(origem, destino, **kwargs):
    if origem == a.name: a.write_bytes(b'CPCHnovo')
    mover(origem, destino, **kwargs)
with patch('os.rename', alterar_ao_mover):
    recusa('O arquivo capturado diverge do plano', aplicar)
assert a.read_bytes() == b'CPCHnovo' and b.read_bytes() == b'CPCHorigem' and not reserva.exists()
`);
});

test('conjunto isolado que mudou é devolvido, e a remoção para no arquivo trocado', posix, t => {
  modulos(t, `
def acrescentar(_):
    (reserva / 'ABC' / 'Entrega-ABC.pcm').write_bytes(b'entrega')
    return True
recusa('O conjunto isolado mudou', aplicar, acrescentar)
assert (cache / 'ABC' / 'Entrega-ABC.pcm').read_bytes() == b'entrega'
(cache / 'ABC' / 'Entrega-ABC.pcm').unlink()
def alterar(_):
    (reserva / 'ABC' / a.name).write_bytes(b'CPCHnovo')
    return True
recusa('O conjunto isolado mudou', aplicar, alterar)
assert a.read_bytes() == b'CPCHnovo' and b.read_bytes() == b'CPCHorigem' and not reserva.exists()

apagar, restante = os.unlink, []
def trocar_o_proximo(nome, **kwargs):
    apagar(nome, **kwargs)
    if not restante:
        restante.extend((reserva / 'ABC').iterdir())
        restante[0].write_bytes(b'entrega')
with patch('os.unlink', trocar_o_proximo):
    recusa('Expurgo interrompido', aplicar)
assert len(restante) == 1 and restante[0].read_bytes() == b'entrega'
`);
});

test('pasta de rascunhos aberta a outros usuários ou de outro dono é recusada', posix, t => {
  python(t, 'temporarios.py', '', `
base, chave = root / 'higeia-sessoes', 'a' * 64
operar = lambda acao, *args: m['operar'](base, chave, acao, *args)
motivo = 'precisa ser privada e pertencer ao usuário'
rascunho = Path(operar('novo'))
for pasta in (base, base / chave, base / chave / '.recibos'):
    for modo in (0o750, 0o705, 0o701):
        pasta.chmod(modo)
        for acao in (['novo'], ['listar'], ['reter', rascunho.name], ['limpar', '']): recusa(motivo, operar, *acao)
    pasta.chmod(0o700)
with patch('os.getuid', return_value=os.getuid() + 1):
    recusa(motivo, operar, 'limpar', '')
assert rascunho.is_file()
operar('limpar', '')
assert not base.joinpath(chave).exists()
`);
});

const rascunhos = `
base, chave = root / 'higeia-sessoes', 'a' * 64
pasta = base / chave
recibos = pasta / '.recibos'
operar = lambda acao, *args: m['operar'](base, chave, acao, *args)
def trocar(path, texto):
    novo = path.with_name('gravando')
    novo.write_text(texto)
    os.replace(novo, path)
estado = lambda: [item['estado'] for item in operar('listar')]`;

test('rascunho regravado no meio da coleta volta ao lugar e continua registrado', posix, t => {
  python(t, 'temporarios.py', rascunhos, `
rascunho = Path(operar('novo'))
renomear, ligar = os.rename, os.link
def troca_antes(origem, destino, **pastas):
    if destino.startswith('coleta.'): trocar(rascunho, 'segunda')
    return renomear(origem, destino, **pastas)
with patch('os.rename', troca_antes): operar('limpar', '')
assert rascunho.read_text() == 'segunda' and estado() == ['descartável']
assert os.listdir(recibos) == ['fim.' + rascunho.name]

# Uma terceira versão ocupa o nome antes da devolução: ela não é sobrescrita.
def ocupa_o_nome(*args, **pastas):
    rascunho.write_text('terceira')
    return ligar(*args, **pastas)
with patch('os.rename', troca_antes), patch('os.link', ocupa_o_nome): operar('limpar', '')
assert rascunho.read_text() == 'terceira' and estado() == ['descartável']
operar('limpar', '')
assert not pasta.exists()
`);
});

test('coleta não apaga pasta, link nem arquivo de outra conta', posix, t => {
  python(t, 'temporarios.py', rascunhos, `
entrega = root / 'entrega'
entrega.write_text('entrega')
# Algo que não é arquivo comum ficou no lugar da captura. O rascunho espera, e nada some.
for por_no_lugar in (lambda path: path.symlink_to(entrega), lambda path: path.mkdir()):
    rascunho = Path(operar('novo'))
    captura = recibos / ('coleta.' + rascunho.name)
    por_no_lugar(captura)
    operar('limpar', '')
    assert rascunho.is_file() and (captura.is_symlink() or captura.is_dir())
alheio, conferir = Path(operar('novo')), os.stat
def de_outra_conta(path, **opcoes):
    visto = conferir(path, **opcoes)
    return os.stat_result([*visto[:4], visto.st_uid + 1, *visto[5:]]) if path == alheio.name else visto
with patch('os.stat', de_outra_conta):
    recusa('arquivo comum desta conta', operar, 'reter', alheio.name)
    operar('limpar', '')
assert alheio.is_file() and entrega.read_text() == 'entrega'
`);
});

test('limpeza de sobras para no arquivo que mudou e conta o que falhou', posix, t => {
  python(t, 'temporarios.py', rascunhos, `
import time
antigos = [Path(operar('novo')) for _ in range(3)]
agora, desvincular = time.time, os.unlink
restantes = lambda: [path for path in antigos if path.exists()]
def muda_os_outros(nome, **pastas):
    desvincular(nome, **pastas)
    for path in restantes(): path.write_text('voltou a ser usado')
with patch('time.time', lambda: agora() + 8 * 86400):
    plano = m['sobras'](base)['plano']
    with patch('os.unlink', muda_os_outros): feito = m['sobras'](base, plano)
assert feito['removidos'] == 1 and len(feito['falhas']) == 1, feito
assert [path.read_text() for path in restantes()] == ['voltou a ser usado'] * 2
assert estado() == ['descartável'] * 2
# A data que o conteúdo trouxe de outro lugar não conta: o arquivo chegou agora.
os.utime(antigos[-1], (0, 0)) if antigos[-1].exists() else os.utime(restantes()[0], (0, 0))
assert m['sobras'](base)['ficaram'] == {'retidos': 0, 'recentes': 2, 'outros': 0}
# Pasta aberta a outros usuários fica de fora, e o motivo aparece na contagem.
pasta.chmod(0o755)
with patch('time.time', lambda: agora() + 8 * 86400): previa = m['sobras'](base)
assert previa['arquivos'] == 0 and previa['ficaram']['outros'] == 1 and previa['plano'] is None
recusa('mudou desde a prévia', m['sobras'], base, plano)
`);
});

test('prévia de sobras mostra os 40 maiores, espera a trava e não toca em registro com outro nome', posix, t => {
  python(t, 'temporarios.py', rascunhos, `
import fcntl, threading, time
criados = [Path(operar('novo')) for _ in range(41)]
criados[7].write_bytes(b'x' * 9000)
agora = time.time
with patch('time.time', lambda: agora() + 8 * 86400): previa = m['sobras'](base)
assert (previa['arquivos'], len(previa['maiores'])) == (41, 40)
assert previa['maiores'][0]['caminho'] == str(criados[7]) and previa['maiores'][0]['bytes'] >= 9000

alheio = pasta / 'anotacoes.txt'
for path in (alheio, recibos / 'fim.anotacoes.txt'): path.write_text('do usuário')
trava = os.open(base, os.O_RDONLY)
for acao in (lambda: m['sobras'](base), lambda: operar('limpar', '')):
    fcntl.flock(trava, fcntl.LOCK_EX)
    fio = threading.Thread(target=acao)
    fio.start()
    fio.join(0.2)
    assert fio.is_alive() and all(path.exists() for path in criados)
    fcntl.flock(trava, fcntl.LOCK_UN)
    fio.join(60)
    assert not fio.is_alive()
assert not any(path.exists() for path in criados) and alheio.read_text() == 'do usuário'
`);
});
