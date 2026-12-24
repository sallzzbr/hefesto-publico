"""Harness e kit de início juntos: o projeto nasce de iniciar_workspace.py, usa o manifesto do kit e roda os
comandos que o harness monta. Cada metade passava sozinha e a primeira peça de um projeto novo falhava."""
import json
from pathlib import Path
import re
import subprocess
import sys

import pytest

RAIZ = Path(__file__).resolve().parents[1]
RENDER = "marketing/criativos/renders/geral/oferta.png"
TITULO = "Oferta de verão"


def iniciar(pasta):
    subprocess.run([sys.executable, str(RAIZ / "scripts/iniciar_workspace.py")], cwd=pasta, check=True, capture_output=True)


@pytest.fixture
def projeto(tmp_path):
    iniciar(tmp_path)
    return tmp_path


def acoes(titulo=TITULO, formato="feed"):
    return [{"op": "compor", "compositor": "compor_texto", "saida": RENDER, "formato": formato, "textos": {"titulo": titulo}}]


def produzir(projeto, *, args=None, rota=None, **cenario):
    rota = {"n": 1, "nome": "tipográfica", "arquetipo": "texto", "slug": "oferta", "segmento": "geral", "formato": "feed",
            "promptIa": None, "textoEsperado": TITULO, "copy": f"Headline: {TITULO}", "acoes": acoes(), **(rota or {})}
    entrada = {"rota": rota, "args": {"estagio": "produzir", "rotasPath": "rotas.md", "hoje": "2026-12-23",
                                      "python": sys.executable, **(args or {})}, **cenario}
    proc = subprocess.run(["node", str(RAIZ / "tests/support/harness-no-workspace.mjs")], cwd=projeto,
                          input=json.dumps(entrada), capture_output=True, text=True)
    assert proc.returncode == 0, proc.stderr
    return json.loads(proc.stdout)


def comandos(saida, passo):
    return [c for c in saida["chamadas"] if c["label"].startswith(passo)]


def test_primeira_peca_fecha_sem_pasta_feita_a_mao(projeto):
    assert not (projeto / RENDER).parent.exists(), "o kit não conhece os segmentos: a pasta nasce na composição"
    saida = produzir(projeto)
    assert saida["resultado"]["status"] == "verde", saida
    assert saida["resultado"]["iteracoes"] == 1
    assert (projeto / RENDER).is_file()
    assert "--texto-esperado" in comandos(saida, "preflight:")[0]["comando"]


def test_correcao_recompoe_no_mesmo_arquivo_e_fecha(projeto):
    saida = produzir(projeto, rota={"acoes": acoes("Ofreta de verão")}, correcoes=[acoes()])
    primeira, segunda = comandos(saida, "composicao:")
    assert [c["exit"] for c in comandos(saida, "preflight:")] == [1, 0], "o texto errado reprova e o corrigido passa"
    assert "--sobrescrever" not in primeira["comando"] and "--sobrescrever" in segunda["comando"]
    assert saida["resultado"]["status"] == "verde", saida
    assert saida["resultado"]["iteracoes"] == 2
    assert json.loads((projeto / f"{RENDER}.json").read_text(encoding="utf-8"))["titulo"] == TITULO


def test_projeto_do_kit_antigo_volta_a_corrigir_seguindo_o_aviso(projeto):
    manifesto = projeto / "scripts/manifesto-scripts.json"
    antigo = json.loads(manifesto.read_text(encoding="utf-8"))
    del antigo["scripts"][0]["sobrescrever"], antigo["scripts"][0]["logRender"]
    manifesto.write_text(json.dumps(antigo), encoding="utf-8")
    (projeto / "scripts/compor_texto.py").write_text("raise SystemExit('compositor do kit antigo')\n", encoding="utf-8")

    def avisos():
        proc = subprocess.run([sys.executable, str(RAIZ / "scripts/verificar_workspace.py"), "--workspace", str(projeto)],
                              capture_output=True, text=True)
        return [a["effect"] for a in json.loads(proc.stdout)["warnings"] if a["code"] == "scripts.sobrescrever"]

    [aviso] = avisos()
    # O início preserva o que já existe. O manifesto não se apaga: ele pode ter outros compositores da pessoa.
    assert set(re.findall(r"scripts/[\w.-]+", aviso)) == {"scripts/compor_texto.py"} and "iniciar_workspace.py" in aviso
    antigo["scripts"].append({**antigo["scripts"][0], "nome": "da_pessoa", "sobrescrever": True})
    (projeto / "scripts/compor_texto.py").unlink()
    iniciar(projeto)
    modelo = json.loads((RAIZ / "templates/manifesto-scripts.json").read_text(encoding="utf-8"))["scripts"][0]
    assert "templates/manifesto-scripts.json" in aviso
    antigo["scripts"][0].update({campo: modelo[campo] for campo in ("sobrescrever", "logRender") if campo in aviso})
    manifesto.write_text(json.dumps(antigo), encoding="utf-8")
    assert avisos() == []
    assert produzir(projeto, rota={"acoes": acoes("Ofreta de verão")}, correcoes=[acoes()])["resultado"]["status"] == "verde"


def test_reproduzir_regrava_a_peca_que_ja_existe(projeto):
    assert produzir(projeto)["resultado"]["status"] == "verde"
    antes = (projeto / RENDER).read_bytes()
    recusado = produzir(projeto)
    assert recusado["resultado"]["status"] == "bloqueado" and not comandos(recusado, "composicao:")
    assert (projeto / RENDER).read_bytes() == antes
    saida = produzir(projeto, args={"reproduzir": True}, rota={"formato": "story", "acoes": acoes(formato="story")})
    assert saida["resultado"]["status"] == "verde", saida
    assert (projeto / RENDER).read_bytes() != antes
