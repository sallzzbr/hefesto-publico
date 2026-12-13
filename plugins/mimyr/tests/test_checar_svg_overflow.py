"""Métricas determinísticas de um glifo por em. As fontes reais são do curso."""
import sys
from pathlib import Path

import pytest
from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import checar_svg_overflow as svg


FONTES = {"inter-400": ({"x": 1000}, 1000)}


@pytest.fixture
def medir(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(svg, "carregar_fontes", lambda _: FONTES)

    def medir_html(conteudo, viewbox='viewBox="0 0 100 100"'):
        (tmp_path / "cap.html").write_text(f"<svg {viewbox}>{conteudo}</svg>", encoding="utf-8")
        codigo = svg.checar(tmp_path)
        saida = capsys.readouterr()
        return codigo, saida.out + saida.err

    return medir_html


def test_translate_em_grupos_evitar_colisao_falsa_e_detectar_real(medir):
    fixo = '<text y="20">xx</text>'
    assert medir(fixo + f'<g transform="translate(33,0)">{fixo}</g>')[0] == 0
    status, saida = medir(fixo + f'<g transform="translate(2,0)">{fixo}</g>')
    assert status == 1 and "[colisao]" in saida


@pytest.mark.parametrize("atributo", ['font-size="14px"', 'style="font-size: 14px" font-size="8"'])
def test_viewbox_com_virgulas_e_tamanho_px(medir, atributo):
    status, saida = medir(f'<text x="1" y="20" {atributo}>xxxx</text>', 'viewBox="0,0,50,90"')
    assert status == 1 and "[estouro]" in saida


def test_tamanho_em_style_herdado_e_texto_misto(medir):
    assert medir('<g style="font-size:40px"><text y="40">xxx</text></g>')[0] == 1
    assert medir('<text y="40">xxxx<tspan>xx</tspan>xx</text>')[0] == 1
    assert medir('<text y="40">xx<tspan>xx</tspan>xx</text>')[0] == 0
    assert medir('<text y="40">xxxx<tspan x="0" dy="20">xxxx</tspan></text>')[0] == 0
    assert medir('<text y="40">\n  <tspan x="0">xxxxxxx</tspan>\n  <tspan x="0" dy="20">xxxx</tspan>\n</text>')[0] == 0


def test_transformacoes_compostas_e_ancora_no_trecho_inteiro(medir):
    elemento = '<g transform="translate(10 5)"><text transform="scale(2)" x="10" y="20">xxx</text></g>'
    assert medir(elemento)[0] == 1
    assert medir('<text y="30" x="50" text-anchor="middle">xxx<tspan>xxx</tspan></text>')[0] == 0
    rotacao = BeautifulSoup('<svg><text x="0" y="0" font-size="10" transform="translate(60,30) rotate(90)">xx</text></svg>', "html.parser")
    caixa = svg.caixas(rotacao.svg, FONTES)[0]
    assert caixa[:4] == pytest.approx((57.8, 67.8, 30, 50))
    assert medir('<g transform="translate(0 90)"><text x="10" y="30">xx</text></g>')[0] == 1


def test_tspans_deslocados_nao_ocupam_o_espaco_vazio_entre_trechos(medir):
    horizontal = '<text x="50" text-anchor="middle" y="20">xx<tspan dx="40">xx</tspan></text>'
    assert medir(horizontal + '<text x="33" y="20">xx</text>')[0] == 0
    assert medir(horizontal + '<text x="70" y="20">xx</text>')[0] == 1
    vertical = '<text y="20">xx<tspan dy="45">xx</tspan></text>'
    assert medir(vertical + '<text x="20" y="40">xx</text>')[0] == 0


def test_tspan_com_deslocamento_negativo_pode_sobrepor_texto_anterior(medir):
    status, saida = medir('<text y="20">xx<tspan dx="-20">xx</tspan></text>')
    assert status == 1 and "[colisao]" in saida


@pytest.mark.parametrize("viewbox", ["", 'viewBox="0 0 0 10"', 'viewBox="erro"'])
def test_viewbox_ausente_ou_invalido_nao_e_verde(medir, viewbox):
    status, saida = medir('<text>xx</text>', viewbox)
    assert status and "viewBox" in saida and "cap.html" in saida


def test_entrada_nao_interpretavel_nao_silencia_metrica(medir):
    status, saida = medir('<text font-size="calc(1em + 2px)">x</text>')
    assert status and "font-size" in saida and "cap.html" in saida


def test_sem_paginas_nao_sinaliza_sucesso(tmp_path, monkeypatch):
    monkeypatch.setattr(svg, "carregar_fontes", lambda _: FONTES)
    assert svg.checar(tmp_path) == 2
