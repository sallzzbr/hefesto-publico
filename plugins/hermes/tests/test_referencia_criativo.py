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
