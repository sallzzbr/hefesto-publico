"""Tests for transcrever.py — formatting logic only (no GPU needed)."""
import os
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
from transcrever import format_time, format_transcript


def test_format_time_zero():
    assert format_time(0.0) == "00:00:00"


def test_format_time_seconds():
    assert format_time(45.7) == "00:00:45"


def test_format_time_minutes():
    assert format_time(125.0) == "00:02:05"


def test_format_time_hours():
    assert format_time(3661.0) == "01:01:01"


def test_format_transcript_basic():
    result = {
        "segments": [
            {"start": 0.0, "end": 5.0, "text": " Oi pessoal!"},
            {"start": 5.0, "end": 12.0, "text": " Vamos falar sobre APIs."},
        ]
    }
    output = format_transcript(result, model_name="large-v3")
    assert "# Transcrição" in output
    assert "large-v3" in output
    assert "[00:00:00 → 00:00:05] Oi pessoal!" in output
    assert "[00:00:05 → 00:00:12] Vamos falar sobre APIs." in output


def test_format_transcript_strips_whitespace():
    result = {
        "segments": [
            {"start": 0.0, "end": 3.0, "text": "  texto com espacos  "},
        ]
    }
    output = format_transcript(result)
    assert "texto com espacos" in output
    assert "  texto" not in output


def test_cli_ausencia_de_dependencias_e_colisao(tmp_path):
    audio = tmp_path / "a.wav"
    audio.write_bytes(b"teste")
    output = tmp_path / "destino.md"
    def cli(nome):
        return subprocess.run([sys.executable, "-I", "-S", str(Path(__file__).parents[1]/"scripts"/nome),
                               str(audio),str(output)],env={**os.environ,"PATH":str(tmp_path)},capture_output=True,text=True)
    for nome,dep in [("transcrever.py","whisper"),("extrair_audio.py","ffmpeg")]:
        r=cli(nome)
        assert r.returncode and dep in r.stderr.lower() and "Traceback" not in r.stderr
    assert not output.exists()
    output.write_bytes(b"existente")
    r = cli("transcrever.py")
    assert r.returncode and "existe" in r.stderr and output.read_bytes() == b"existente"


SCRIPT = str(Path(__file__).parents[1] / "scripts" / "transcrever.py")

WHISPER_FALSO = '''
import os, pathlib, sys, time
apagar = pathlib.Path.unlink
def unlink(caminho, **kwargs):  # anota se o arquivo ainda estava aberto, e portanto travado
    aberto = False
    for fd in range(3, 64):
        try:
            aberto |= os.path.samestat(os.fstat(fd), caminho.stat())
        except OSError:
            pass
    pathlib.Path("apagou-aberto" if aberto else "apagou-fechado").touch()
    apagar(caminho, **kwargs)
def load_model(nome):
    pathlib.Path("modelo-carregado").touch()
    pathlib.Path.unlink = unlink
    return sys.modules[__name__]
def transcribe(audio, **_):
    if "lenta" in audio:
        for _ in range(3000):
            if pathlib.Path("termine").exists():
                break
            time.sleep(0.02)
    if "cheio" in audio:  # o disco enche no meio da gravação
        import resource
        resource.setrlimit(resource.RLIMIT_FSIZE, (1000, resource.getrlimit(resource.RLIMIT_FSIZE)[1]))
        return {"segments": [{"start": 0, "end": 5400, "text": "aula inteira " * 300}]}
    if "falha" in audio:
        raise RuntimeError("sem memória")
    if "interrompe" in audio:
        raise KeyboardInterrupt
    if "morre" in audio:
        os._exit(137)
    return {"segments": [{"start": 0, "end": 5400, "text": "aula inteira"}]}
'''

# Os dois trechos abaixo rodam no processo do script, antes dele.
# Sem fcntl e com um msvcrt que responde como o do Windows. Não prova o Windows de verdade.
WINDOWS = '''
import fcntl, sys, types
def locking(fd, modo, tamanho):
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise PermissionError(13, "Permission denied")
sys.modules["msvcrt"] = types.SimpleNamespace(LK_NBLCK=2, locking=locking)
sys.modules["fcntl"] = None
'''
# Algo acontece com o destino já aberto e ainda sem a trava.
ANTES_DA_TRAVA = '''
import errno, fcntl, pathlib
destino, travar = pathlib.Path("aula.md"), fcntl.flock
def flock(arquivo, modo):
    {}
    travar(arquivo, modo)
fcntl.flock = flock
'''
RODAR = '''
import runpy, sys
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name="__main__")
'''


@pytest.fixture
def transcrever(tmp_path):
    (tmp_path / "whisper.py").write_text(WHISPER_FALSO, encoding="utf-8")
    for nome in ("aula", "falha", "interrompe", "morre", "lenta", "lenta-falha", "lenta-cheio", "cheio"):
        (tmp_path / f"{nome}.wav").write_bytes(b"audio")
    (tmp_path / "arquivo").write_bytes(b"audio")

    def abrir(*args, windows=False, antes_da_trava=""):
        preparo = WINDOWS if windows else ANTES_DA_TRAVA.format(antes_da_trava) if antes_da_trava else ""
        return subprocess.Popen(
            [sys.executable, *(["-c", preparo + RODAR] if preparo else []), SCRIPT, *args],
            cwd=tmp_path, env={**os.environ, "PYTHONPATH": str(tmp_path), "PYTHONDONTWRITEBYTECODE": "1"},
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

    def cli(*args, **opcoes):
        processo = abrir(*args, **opcoes)
        saida = processo.communicate()
        return (subprocess.CompletedProcess(args, processo.returncode, *saida),
                (tmp_path / "modelo-carregado").exists())

    @contextmanager
    def em_andamento(audio, **opcoes):
        """Uma transcrição viva, com o modelo já carregado. Ela termina quando o bloco acaba, e deixa a saída nela."""
        modelo = tmp_path / "modelo-carregado"
        with abrir(audio, "aula.md", **opcoes) as processo:
            try:
                while not modelo.exists():
                    assert processo.poll() is None, processo.stderr.read()
                    time.sleep(0.02)
                modelo.unlink()
                yield processo
            finally:
                (tmp_path / "termine").touch()
                processo.saida = processo.communicate(timeout=60)[0]

    cli.em_andamento = em_andamento
    return cli


def test_pasta_de_destino_ausente_e_criada(transcrever, tmp_path):
    res, _ = transcrever("aula.wav", "transcriptions/curso/aula.md")
    assert res.returncode == 0, res.stderr
    assert "aula inteira" in (tmp_path / "transcriptions/curso/aula.md").read_text(encoding="utf-8")


@pytest.mark.parametrize("args, motivo", [
    (("aula.wav", "arquivo/aula.md"), "não foi possível criar o destino"),  # a "pasta" é um arquivo
    (("aula.wav", "arquivo"), "já existe"),
    (("sumiu.wav", "transcriptions/aula.md"), "sumiu.wav"),
])
def test_destino_ou_audio_invalido_falha_antes_de_carregar_o_modelo(transcrever, tmp_path, args, motivo):
    res, carregou = transcrever(*args)
    assert res.returncode and motivo in res.stderr.lower() and "Traceback" not in res.stderr
    assert not carregou and not (tmp_path / "transcriptions").exists()
    assert (tmp_path / "arquivo").read_bytes() == b"audio"


@pytest.mark.parametrize("audio, windows", [("falha.wav", False), ("interrompe.wav", False), ("falha.wav", True)])
def test_transcricao_que_falha_nao_deixa_destino_vazio(transcrever, tmp_path, audio, windows):
    res, carregou = transcrever(audio, "aula.md", windows=windows)
    assert res.returncode and carregou
    assert not (tmp_path / "aula.md").exists()
    # Fechar solta a trava, e outra transcrição poderia pegar o arquivo antes de ele sumir.
    # O Windows não apaga arquivo aberto: lá, fecha antes.
    assert (tmp_path / ("apagou-fechado" if windows else "apagou-aberto")).exists()
    if audio == "falha.wav":
        assert "sem memória" in res.stderr and "Traceback" not in res.stderr


def test_transcricao_morta_pelo_sistema_nao_barra_a_proxima(transcrever, tmp_path):
    # Limite de tempo da ferramenta ou falta de memória: o processo some sem limpar nada.
    assert transcrever("morre.wav", "aula.md")[0].returncode == 137
    res, _ = transcrever("aula.wav", "aula.md")
    assert res.returncode == 0, res.stderr
    assert "aula inteira" in (tmp_path / "aula.md").read_text(encoding="utf-8")


@pytest.mark.parametrize("segunda, windows", [("aula.wav", False), ("falha.wav", False), ("falha.wav", True)])
def test_segunda_transcricao_para_o_mesmo_destino_para_antes_do_modelo(transcrever, tmp_path, segunda, windows):
    # A transcrição leva horas: quem perde a espera do comando pode rodar de novo com a primeira ainda viva.
    destino = tmp_path / "aula.md"
    with transcrever.em_andamento("lenta.wav", windows=windows) as primeira:
        antes = destino.stat()
        res, carregou = transcrever(segunda, "aula.md", windows=windows)
        assert res.returncode and "outra transcrição" in res.stderr.lower() and "Traceback" not in res.stderr
        assert not carregou
        assert (destino.stat().st_ino, destino.stat().st_mtime_ns) == (antes.st_ino, antes.st_mtime_ns)
    assert primeira.returncode == 0
    assert destino.read_text(encoding="utf-8").count("aula inteira") == 1


def mover(destino):
    destino.rename(destino.with_name("antiga.md"))


def trocar(destino):
    mover(destino)
    destino.write_text("de outra pessoa")


def escrever(destino):
    destino.write_text("de outra pessoa")


@pytest.mark.parametrize("tirar", [Path.unlink, mover])
def test_texto_vai_para_o_destino_mesmo_se_alguem_tirou_o_vazio_dali(transcrever, tmp_path, tirar):
    # Vazio, o arquivo parece lixo: alguém apaga ou renomeia com a transcrição rodando.
    destino = tmp_path / "aula.md"
    with transcrever.em_andamento("lenta.wav") as primeira:
        tirar(destino)
    assert primeira.returncode == 0 and primeira.saida.endswith("Transcript saved: aula.md\n")
    assert "aula inteira" in destino.read_text(encoding="utf-8")


@pytest.mark.parametrize("ocupar", [trocar, escrever])
def test_destino_ocupado_fica_intacto_e_o_texto_vai_para_o_lado(transcrever, tmp_path, ocupar):
    destino = tmp_path / "aula.md"
    with transcrever.em_andamento("lenta.wav") as primeira:
        ocupar(destino)
    assert primeira.returncode == 0 and destino.read_text(encoding="utf-8") == "de outra pessoa"
    aviso, ao_lado = primeira.saida.split("Transcript saved: ")
    assert "aula.md" in aviso and ao_lado.strip() != "aula.md"
    assert "aula inteira" in (tmp_path / ao_lado.strip()).read_text(encoding="utf-8")


def test_recriar_refaz_a_pasta_e_nunca_abre_arquivo_que_ja_existe(tmp_path):
    from transcrever import recriar
    nomes = []
    for _ in range(3):
        with recriar(tmp_path / "curso" / "aula.md") as arquivo:
            nomes.append(Path(arquivo.name).name)
    assert nomes[0] == "aula.md" and len(set(nomes)) == 3


@pytest.mark.parametrize("ocupar", [trocar, escrever])
@pytest.mark.parametrize("audio", ["lenta-falha.wav", "lenta-cheio.wav"])
def test_quem_falha_nao_apaga_o_que_outro_pos_no_destino(transcrever, tmp_path, audio, ocupar):
    with transcrever.em_andamento(audio) as primeira:
        ocupar(tmp_path / "aula.md")
    assert primeira.returncode == 1 and "Transcript saved" not in primeira.saida
    textos = {p.name: p.read_text(encoding="utf-8") for p in tmp_path.glob("*.md") if p.name != "antiga.md"}
    assert textos == {"aula.md": "de outra pessoa"}  # nem apaga, nem deixa texto pela metade ao lado


@pytest.mark.parametrize("audio, windows, sobra", [
    ("falha.wav", False, 0), ("cheio.wav", False, None), ("cheio.wav", True, None)])
def test_quem_falha_so_apaga_o_que_pos_no_destino(transcrever, tmp_path, audio, windows, sobra):
    # O vazio já estava lá e fica. Texto pela metade é desta execução e sai.
    destino = tmp_path / "aula.md"
    destino.touch()
    res, carregou = transcrever(audio, "aula.md", windows=windows)
    assert res.returncode and carregou and "Traceback" not in res.stderr
    assert (destino.stat().st_size if destino.exists() else None) == sobra


@pytest.mark.parametrize("a_outra, motivo, sobra", [
    ('destino.write_text("pronta")', "já existe", "pronta"),
    ("destino.unlink()", "outra transcrição", None),
    ("destino.unlink(); destino.touch()", "outra transcrição", ""),
], ids=["terminou", "falhou e apagou", "falhou e uma terceira entrou"])
def test_destino_que_muda_entre_abrir_e_travar_nao_serve(transcrever, tmp_path, a_outra, motivo, sobra):
    destino = tmp_path / "aula.md"
    res, carregou = transcrever("aula.wav", "aula.md", antes_da_trava=a_outra)
    assert res.returncode and motivo in res.stderr.lower() and "Traceback" not in res.stderr
    assert not carregou
    assert (destino.read_text() if destino.exists() else None) == sobra


def test_disco_sem_suporte_a_trava_nao_impede_a_transcricao(transcrever, tmp_path):
    res, _ = transcrever("aula.wav", "aula.md", antes_da_trava='raise OSError(errno.ENOTSUP, "sem trava")')
    assert res.returncode == 0, res.stderr
    assert "aula inteira" in (tmp_path / "aula.md").read_text(encoding="utf-8")
