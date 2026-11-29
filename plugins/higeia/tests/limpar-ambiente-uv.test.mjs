import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../scripts/limpar-ambiente-uv.py', import.meta.url));

function exercitar(caso) {
  const trecho = `
import json, os, runpy, sys, tempfile
from pathlib import Path
funcs = runpy.run_path(sys.argv[1])
with tempfile.TemporaryDirectory() as temp:
    raiz = Path(temp).resolve()
    alvo = raiz / 'ambiente'
    alvo.mkdir()
    (alvo / 'conteudo').write_text('reconstituível')
    indice = raiz / 'indice'
    indice.symlink_to(alvo)
    reserva = raiz / 'reserva'
${caso.split('\n').map(linha => '    ' + linha).join('\n')}
`;
  const r = spawnSync(process.env.PYTHON || 'python3', ['-B', '-c', trecho, script], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.error?.message ?? r.stderr);
}

const opcoes = { skip: process.platform === 'win32' };
test('ambiente uv é isolado durante a prova e só o alvo aprovado é retirado', opcoes, () => {
  exercitar(`
vizinho = raiz / 'outro ambiente'
vizinho.mkdir()
def provar():
    assert not alvo.exists() and not os.path.lexists(indice)
    assert (reserva / '1/conteudo').read_text() == 'reconstituível'
    assert (reserva / '0').is_symlink()
funcs['retirar'](alvo, [str(indice)], reserva, provar)
assert not alvo.exists() and not os.path.lexists(indice) and not reserva.exists()
assert vizinho.is_dir()
`);
});

test('falha na prova após isolamento devolve o ambiente uv e seu índice', opcoes, () => {
  exercitar(`
def falhar():
    raise ValueError('consumidor não funcionou')
try:
    funcs['retirar'](alvo, [str(indice)], reserva, falhar)
except ValueError as erro:
    assert str(erro) == 'consumidor não funcionou'
else:
    raise AssertionError('falha não propagada')
assert (alvo / 'conteudo').is_file()
assert indice.resolve(strict=True) == alvo
assert not reserva.exists()
`);
});

test('uma operação de cache em andamento impede obter a trava exclusiva do uv', opcoes, () => {
  exercitar(`
import fcntl
with (raiz / '.lock').open('w') as leitor:
    fcntl.flock(leitor, fcntl.LOCK_SH)
    try:
        with funcs['trava'](raiz):
            raise AssertionError('obteve a trava apesar do leitor')
    except ValueError as erro:
        assert 'em uso' in str(erro)
with funcs['trava'](raiz):
    pass
`);
});

test('SIGINT, SIGTERM e SIGHUP restauram o ambiente isolado e os handlers anteriores', opcoes, () => {
  exercitar(`
import signal
for numero in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
    anterior = signal.getsignal(numero)
    def interromper():
        assert not alvo.exists()
        os.kill(os.getpid(), numero)
    try:
        funcs['retirar'](alvo, [str(indice)], reserva, interromper)
    except SystemExit as erro:
        assert erro.code == 128 + numero
    else:
        raise AssertionError('sinal ignorado')
    assert signal.getsignal(numero) == anterior
    assert (alvo / 'conteudo').read_text() == 'reconstituível'
    assert indice.resolve(strict=True) == alvo
    assert not reserva.exists()
`);
});

test('a reserva pendente é informada mesmo quando o alvo original está isolado', opcoes, () => {
  exercitar(`
cache = raiz / 'cache'
cache.mkdir()
(cache / '.lock').touch()
reserva = raiz / '.higeia-ambiente-uv-cache'
reserva.mkdir()
alvo = cache / 'archive-v0/ausente'
config = dict(alvo=str(alvo), comando='demo', pacote='demo==1', argumentos=[], esperado='ok',
              raizes=[str(raiz)], wheels=None)
try:
    funcs['conferir'](config)
except ValueError as erro:
    assert str(erro) == f'Inspecione a operação anterior em {reserva}.'
else:
    raise AssertionError('reserva não informada')
`);
});

test('a aplicação recusa um plano que mudou e uma reconstrução com conteúdo diferente', opcoes, () => {
  exercitar(`
from unittest.mock import Mock, patch
cache = raiz / 'cache'
(cache / 'archive-v0').mkdir(parents=True)
(cache / '.lock').touch()
destino = cache / 'archive-v0/selecionado'
alvo.rename(destino)
alvo = destino
(alvo / 'pyvenv.cfg').write_text('uv = 0.12.0')
config = dict(alvo=str(alvo), comando='demo', pacote='demo==1', argumentos=[], esperado='ok',
              raizes=[str(raiz)], wheels=None)
provar = Mock()
retirar = Mock()
reconstruido = raiz / 'ambiente refeito'
def assinar(caminho):
    return 'aprovada' if caminho == alvo else 'diferente'
def recusar(plano, mensagem):
    try:
        funcs['conferir'](config, plano)
    except ValueError as erro:
        assert mensagem in str(erro)
    else:
        raise AssertionError('aplicação insegura permitida')
with patch.dict(funcs['conferir'].__globals__, dict(
    executar=Mock(return_value=b'uv 0.12.0'), inventario=Mock(return_value={'bytes': 32}),
    validar_indice=Mock(return_value=[]), assinatura=assinar, provar=provar,
    reconstruir=Mock(return_value=reconstruido), retirar=retirar
)), patch('shutil.which', return_value='/uv'):
    recusar({}, 'mudou desde a prévia')
    provar.assert_not_called()
    info = alvo.stat()
    plano = dict(versao=1, selecao=config, indices=[], dispositivo=info.st_dev, inode=info.st_ino,
                 assinatura='aprovada', bytes=32)
    recusar(plano, 'reconstrução diverge')
    provar.assert_called_once()
    retirar.assert_not_called()
    assert (alvo / 'conteudo').is_file()
`);
});
