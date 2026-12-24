"""Exercita os scripts copiados, sem provedor externo."""
import json
from pathlib import Path
import subprocess
import sys

from PIL import Image, ImageDraw
import pytest

INICIO = Path(__file__).resolve().parents[1] / "scripts/iniciar_workspace.py"


def executar(raiz, nome, *args, esperado=0):
    proc = subprocess.run([sys.executable, str(raiz / "scripts" / nome), *args], cwd=raiz,
                          capture_output=True, text=True)
    assert proc.returncode == esperado, proc.stdout + proc.stderr
    return json.loads(proc.stdout)


@pytest.fixture
def workspace(tmp_path):
    subprocess.run([sys.executable, str(INICIO)], cwd=tmp_path, check=True)
    return tmp_path


def test_fluxo_texto_real_com_log_e_sem_sobrescrita(workspace):
    args = ["arte.png", "--titulo", "Café da manhã", "--formato", "story"]
    r = executar(workspace, "compor_texto.py", *args)
    validar = ["arte.png", "--formato", "story", "--texto-esperado", "Café da manhã"]
    ok = executar(workspace, "validar_criativo.py", *validar, "--log-render", r["logRender"])
    assert ok["ok"] and ok["artefatos"] == ["arte.png"]
    assert {c["nome"] for c in ok["checks"] if c["status"] == "pass"} == {
        "dimensao", "zona_segura", "texto_fiel", "contraste"}
    executar(workspace, "validar_criativo.py", *validar, esperado=1)
    executar(workspace, "compor_texto.py", *args, esperado=2)
    validar[-1] = "Outro título"
    falhou = executar(workspace, "validar_criativo.py", *validar, "--log-render", r["logRender"], esperado=1)
    assert falhou["falhas"][0]["criterio"] == "texto_fiel"


def test_sobrescrever_e_opcao_explicita_e_troca_imagem_e_log_juntos(workspace):
    arte, log = workspace / "nova/pasta/arte.png", workspace / "nova/pasta/arte.png.json"
    executar(workspace, "compor_texto.py", "nova/pasta/arte.png", "--titulo", "Primeiro")
    antes = arte.read_bytes(), log.read_bytes()
    recusado = executar(workspace, "compor_texto.py", "nova/pasta/arte.png", "--titulo", "Segundo", esperado=2)
    assert "--sobrescrever" in recusado["erro"]
    assert (arte.read_bytes(), log.read_bytes()) == antes
    # Só o log sobrou: sem a opção, a imagem nova também não nasce ao lado de um log de outra peça.
    arte.unlink()
    executar(workspace, "compor_texto.py", "nova/pasta/arte.png", "--titulo", "Segundo", esperado=2)
    assert not arte.exists() and log.read_bytes() == antes[1]
    executar(workspace, "compor_texto.py", "nova/pasta/arte.png", "--titulo", "Segundo", "--sobrescrever")
    executar(workspace, "validar_criativo.py", "nova/pasta/arte.png", "--texto-esperado", "Segundo", "--log-render", "nova/pasta/arte.png.json")
    assert sorted(p.name for p in arte.parent.iterdir()) == ["arte.png", "arte.png.json"], "nada provisório fica na pasta"


def test_sobrescrever_nao_escreve_atraves_de_link(workspace):
    fora = workspace / "fora.png"
    fora.write_bytes(b"original")
    (workspace / "arte.png").symlink_to(fora)
    executar(workspace, "compor_texto.py", "arte.png", "--titulo", "Oferta", esperado=2)
    executar(workspace, "compor_texto.py", "arte.png", "--titulo", "Oferta", "--sobrescrever")
    assert fora.read_bytes() == b"original" and not (workspace / "arte.png").is_symlink()
    # Link quebrado também ocupa o nome do log: sem ver isso, a imagem ficaria gravada sem log nenhum.
    (workspace / "outra.png.json").symlink_to(workspace / "sumiu.json")
    executar(workspace, "compor_texto.py", "outra.png", "--titulo", "Oferta", esperado=2)
    assert not (workspace / "outra.png").exists()


def test_log_que_nao_grava_deixa_a_peca_antiga_inteira(workspace):
    """Nome no limite do sistema de arquivos: a imagem cabe, e o log, com .json a mais, não."""
    arte = workspace / ("a" * 247 + ".png")
    arte.write_bytes(b"peca antiga")
    executar(workspace, "compor_texto.py", arte.name, "--titulo", "Nova", "--sobrescrever", esperado=2)
    assert arte.read_bytes() == b"peca antiga"


def test_disco_cheio_na_primeira_gravacao_nao_deixa_imagem_pela_metade(workspace):
    """Sobrava um PNG cortado e sem log, e a tentativa seguinte era recusada por causa dele."""
    comando = [sys.executable, "scripts/compor_texto.py", "nova/arte.png", "--titulo", "Oferta"]
    cheio = subprocess.run(["/bin/sh", "-c", 'ulimit -f 1; exec "$@"', "sh", *comando], cwd=workspace, capture_output=True, text=True)
    assert cheio.returncode != 0
    assert list((workspace / "nova").iterdir()) == [], "nem a imagem, nem o log, nem a pasta provisória"
    executar(workspace, "compor_texto.py", *comando[2:])
    executar(workspace, "validar_criativo.py", "nova/arte.png", "--texto-esperado", "Oferta", "--log-render", "nova/arte.png.json")


def test_borda_e_contraste_medidos_nos_pixels(workspace):
    img = Image.new("RGB", (1080, 1080), "white")
    ImageDraw.Draw(img).rectangle((0, 0, 300, 300), fill="#eeeeee")
    img.save(workspace / "a.png")
    r = executar(workspace, "validar_criativo.py", "a.png", esperado=1)
    assert {c["criterio"] for c in r["falhas"]} == {"zona_segura", "contraste"}
    foto = executar(workspace, "validar_criativo.py", "a.png", "--arquetipo", "foto", esperado=1)
    assert foto["falhas"][0]["criterio"] == "revisao_visual"


def test_dimensao_e_erro_operacional_distintos(workspace):
    Image.new("RGB", (8, 8)).save(workspace / "a.png")
    r = executar(workspace, "validar_criativo.py", "a.png", esperado=1)
    assert r["falhas"][0]["criterio"] == "dimensao"
    erro = executar(workspace, "validar_criativo.py", "ausente.png", esperado=2)
    assert erro["falhas"][0]["criterio"] == "script"
