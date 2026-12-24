"""Métricas determinísticas de um glifo por em. As fontes reais são do curso."""
import json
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


def test_bold_e_medido_com_a_fonte_700(medir, monkeypatch):
    fontes = {**FONTES, "inter-600": FONTES["inter-400"], "inter-700": ({"x": 2000}, 1000)}
    monkeypatch.setattr(svg, "carregar_fontes", lambda _: fontes)
    texto = '<text y="20" font-size="10" {}>xxxxxx</text>'
    for negrito in ('font-weight="700"', 'font-weight="bold"', 'font-weight="bolder"', 'style="font-weight: bold"'):
        assert medir(texto.format(negrito))[0] == 1, negrito
    for fino in ("", 'font-weight="normal"', 'font-weight="400"', 'font-weight="lighter"'):
        assert medir(texto.format(fino))[0] == 0, fino
    assert medir('<g font-weight="bold">' + texto.format('font-weight="normal"') + "</g>")[0] == 0
    assert medir('<g font-weight="bold">' + texto.format("") + "</g>")[0] == 1
    status, saida = medir(texto.format('font-weight="var(--peso)"'))
    assert status == 1 and "[não medido]" in saida and "font-weight" in saida


@pytest.mark.parametrize("arquivos, peso, esperado", [
    (["fraunces-500", "inter-400", "inter-700"], "600", "inter-700"),
    (["fraunces-600", "inter-400", "inter-500"], "600", "inter-500"),
    (["fraunces-400", "inter-700"], "400", "inter-700"),
    # Empate vai para o mais largo: errar para menos esconderia o estouro.
    (["fraunces-600", "inter-500", "inter-700"], "600", "inter-700"),
])
def test_peso_ausente_usa_o_mais_proximo_da_mesma_familia(arquivos, peso, esperado):
    fontes = {nome: ({"x": i}, 1) for i, nome in enumerate(arquivos, 1)}
    assert svg.largura("x", fontes, "Inter, sans-serif", int(peso), 1) == fontes[esperado][0]["x"]


def test_familia_sem_fonte_no_curso_nao_e_medida_com_outra(medir):
    status, saida = medir('<text y="20" font-family="Fraunces, serif">x</text>')
    assert status == 1 and "[não medido]" in saida and "falta fraunces-<peso>.woff2" in saida


def test_curso_sem_inter_e_medido_com_a_fonte_que_ele_tem(medir, monkeypatch):
    texto = '<text y="20" font-size="10" {}>xxxxxx</text>'
    roboto = {"roboto-400": ({"x": 1000}, 1000), "roboto-700": ({"x": 2000}, 1000)}
    monkeypatch.setattr(svg, "carregar_fontes", lambda _: roboto)
    assert medir(texto.format(""))[0] == 0
    assert medir(texto.format('font-weight="bold"'))[0] == 1

    # Com mais de uma família, só o texto sabe qual é a dele.
    monkeypatch.setattr(svg, "carregar_fontes", lambda _: {**roboto, "roboto-mono-400": ({"x": 2000}, 1000)})
    status, saida = medir(texto.format(""))
    assert status == 1 and "[não medido]" in saida and "font-family" in saida and "roboto, roboto-mono" in saida
    assert medir(texto.format('font-family="Roboto, sans-serif"'))[0] == 0
    assert medir(texto.format("""font-family="'Roboto Mono', monospace" """))[0] == 1

    # A dos títulos não mede o corpo.
    monkeypatch.setattr(svg, "carregar_fontes", lambda _: {"fraunces-600": ({"x": 1000}, 1000)})
    assert "falta inter-<peso>.woff2" in medir(texto.format(""))[1]


def test_so_conta_fonte_com_nome_que_diz_familia_e_peso(tmp_path):
    from test_harness_contracts import fonte_de_teste
    fonte_de_teste(tmp_path / "fonts" / "inter-400.woff2")
    for nome in ("Inter-Regular.woff2", "Roboto-Mono-500.woff2"):
        (tmp_path / "fonts" / nome).write_bytes((tmp_path / "fonts/inter-400.woff2").read_bytes())
    assert set(svg.carregar_fontes(tmp_path / "fonts")) == {"inter-400", "roboto-mono-500"}


def test_fonte_com_nome_que_nao_serve_aparece_na_mensagem(tmp_path, capsys):
    from test_harness_contracts import fonte_de_teste
    fonte_de_teste(tmp_path / "fonts" / "Inter-Regular.woff2")
    (tmp_path / "cap.html").write_text(CABE, encoding="utf-8")
    for opcao in ([], ["--arquivo=cap.html"]):
        assert svg.main([str(tmp_path), *opcao]) == 2
        erro = capsys.readouterr().err
        assert "inter-" in erro and "(há: Inter-Regular.woff2)" in erro


@pytest.mark.parametrize("css", [
    "text { font-size: 40px }", ".rotulo { font-size: 40px }", "#grupo { font-weight: 700 }",
    "svg text, p { letter-spacing: 9px }", ".rotulo { font: bold 40px Inter }", ".rotulo { text-transform: uppercase }",
    "@media (max-width: 600px) { text { font-size: 40px } }", "body { font: 18px/1.6 Inter }", ":is(p, text) { font-size: 1px }",
    "@import url(x.css); /* nota */ text { font-size: 40px }", "<![CDATA[ .rotulo { font-size: 40px } ]]>",
])
def test_tamanho_que_vem_de_style_da_pagina_nao_passa_como_medido(medir, css):
    corpo = '<g id="grupo"><text y="40" class="rotulo">xx</text></g>'
    status, saida = medir(f"<style>{css}</style>{corpo}")
    assert status == 1 and "[não medido]" in saida and "<style>" in saida
    assert "0 estouro(s)" in saida


def test_regra_de_style_vence_o_atributo_do_mesmo_elemento(medir):
    status, saida = medir('<style>.rotulo { font-size: 40px }</style><text y="40" class="rotulo" font-size="14">xx</text>')
    assert status == 1 and "<style>" in saida


@pytest.mark.parametrize("css, corpo", [
    # Não muda a medida, ou é de outro elemento.
    (".rotulo { fill: red }", '<text y="40" class="rotulo">xx</text>'),
    ("p, .rotulo::selection { font-size: 40px } @font-face { font-family: Inter }", '<text y="40" class="rotulo">xx</text>'),
    ("@media print { text { font-size: 40px } }", '<text y="40" class="rotulo">xx</text>'),
    ("svg { transform: rotate(5deg) }", '<text y="40" class="rotulo">xx</text>'),
    ("body, :is(p, a) { font-family: Inter, sans-serif }", '<text y="40" class="rotulo">xx</text>'),
    # O style do próprio texto vence a regra; o atributo dele vence a regra herdada do grupo.
    ("text { font-size: 40px }", '<text y="40" style="font-size: 14px">xx</text>'),
    ("svg { text-transform: uppercase }", '<text y="40" style="text-transform: none; word-spacing: normal">xx</text>'),
    ("g { font-size: 40px }", '<g><text y="40" font-size="14">xx</text></g>'),
])
def test_style_da_pagina_que_nao_decide_o_texto_nao_atrapalha(medir, css, corpo):
    status, saida = medir(f"<style>{css}</style>{corpo}")
    assert status == 0, saida


def test_bolder_sobre_peso_que_vem_de_style_nao_e_medido(medir):
    status, saida = medir('<style>.r { font-weight: 700 }</style><g class="r"><text y="20" font-weight="bolder">xx</text></g>')
    assert status == 1 and "[não medido]" in saida and "font-weight" in saida


@pytest.mark.parametrize("conteudo", [
    '<text y="20"><title>dica que só aparece no mouse</title>xx</text>',
    '<text y="20" style="font-size: 14px !important">xx</text>',
    '<text y="20" style="text-transform: None; word-spacing: 0px; writing-mode: lr-tb">xx</text>',
    "<style>text:::x, text:nada(p { font-size: 40px }</style><text y='20'>xx</text>",
])
def test_o_que_nao_muda_a_medida_nao_reprova(medir, conteudo):
    status, saida = medir(conteudo)
    assert status == 0, saida


def test_familia_que_vem_de_style_escolhe_a_fonte(medir, monkeypatch):
    monkeypatch.setattr(svg, "carregar_fontes", lambda _: {**FONTES, "fraunces-600": ({"x": 2000}, 1000)})
    corpo = '<text y="40" font-size="10" class="titulo">xxxxxx</text>'
    assert medir(corpo)[0] == 0
    for css in (".titulo { font-family: Fraunces, serif }", "body { font-family: var(--serif) }"):
        assert medir(f"<style>{css}</style>{corpo}")[0] == 1, css


def test_regra_no_head_e_heranca_relativa_tambem_contam(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(svg, "carregar_fontes", lambda _: FONTES)
    (tmp_path / "cap.html").write_text(
        "<html><head><style>.diagrama g { font-size: 40px } g.fora { transform: scale(3) }</style></head><body><p class=diagrama>"
        '<svg viewBox="0 0 100 100"><g><text y="40"><tspan font-size="2em">xx</tspan></text></g></svg></p>'
        '<svg viewBox="0 0 100 100"><g class="fora"><text y="20" transform="translate(1)">xx</text></g></svg></body></html>',
        encoding="utf-8")
    assert svg.checar(tmp_path) == 1
    assert "2 SVG(s) não medido(s)" in capsys.readouterr().out


@pytest.mark.parametrize("conteudo", [
    '<text><textPath href="#curva">xxxxxxxxxxxxxxxx</textPath></text>',
    '<text y="20">x<tspan><textPath href="#curva">xxxx</textPath></tspan></text>',
    '<foreignObject width="10" height="10"><p>texto que quebra linha</p></foreignObject>',
    '<text y="20" style="font: bold 40px Inter">xxxx</text>',
    '<text y="20" style="text-transform: uppercase">x</text>',
    '<g word-spacing="90"><text y="20">x x</text></g>',
    '<text y="20" textLength="200">x</text>',
    '<text y="20" writing-mode="vertical-rl">x</text>',
])
def test_texto_que_o_script_nao_sabe_medir_nao_sai_com_zero(medir, conteudo):
    status, saida = medir(conteudo)
    assert status == 1 and "[não medido]" in saida


def test_letter_spacing_entra_na_largura(medir):
    texto = '<text y="20" font-size="10" {}>xxxxxx</text>'
    assert medir(texto.format('letter-spacing="0.1em"'))[0] == 0
    assert medir(texto.format('letter-spacing="normal"'))[0] == 0
    assert medir(texto.format('letter-spacing="8"'))[0] == 0  # o espaço depois da última letra não aparece
    for largo in ('letter-spacing="9"', 'style="letter-spacing: 0.9em"'):
        assert medir(texto.format(largo))[0] == 1, largo


ESTOURA = '<svg viewBox="0 0 10 100"><text y="20">xxxx</text></svg>'
CABE = '<svg viewBox="0 0 100 100"><text y="20">xxxx</text></svg>'


@pytest.fixture
def lote(tmp_path, monkeypatch, capsys):
    """Curso com uma página antiga (modulo-0) e um capítulo do run (modulo-1)."""
    def rodar(antiga, capitulo, fontes=FONTES, arquivo="modulo-1/a.html"):
        monkeypatch.setattr(svg, "carregar_fontes", lambda _: fontes)
        for nome, html in (("modulo-0/antiga.html", antiga), ("modulo-1/a.html", capitulo)):
            (tmp_path / nome).parent.mkdir(exist_ok=True)
            (tmp_path / nome).write_text(html, encoding="utf-8")
        codigo = svg.main([str(tmp_path), *[f"--arquivo={arquivo}"] * 2])  # repetido conta uma vez
        saida = capsys.readouterr()
        return codigo, json.loads(saida.out) if saida.out else None, saida.err

    return rodar


def test_lote_reprova_so_o_capitulo_do_run_e_avisa_a_pagina_antiga(lote):
    assert lote(ESTOURA, CABE)[:2] == (0, {
        "arquivosAnalisados": 1, "falhas": [], "avisos": [{"arquivo": "modulo-0/antiga.html", "quantidade": 1}]})
    codigo, resposta, _ = lote(CABE, ESTOURA)
    assert codigo == 1 and resposta["avisos"] == []
    assert [f["arquivo"] for f in resposta["falhas"]] == ["modulo-1/a.html"]
    assert "estouro" in resposta["falhas"][0]["resumo"] and "xxxx" in resposta["falhas"][0]["resumo"]


def test_lote_reprova_o_capitulo_com_texto_que_nao_da_para_medir(lote):
    sem_medida = CABE.replace("<text", '<text textLength="200"')
    codigo, resposta, _ = lote(sem_medida, sem_medida)
    assert codigo == 1 and [f["arquivo"] for f in resposta["falhas"]] == ["modulo-1/a.html"]
    assert "não medido" in resposta["falhas"][0]["resumo"]
    assert resposta["avisos"] == [{"arquivo": "modulo-0/antiga.html", "quantidade": 1}]


def test_lote_sem_fontes_so_falha_quando_o_capitulo_do_run_tem_diagrama(lote):
    codigo, resposta, _ = lote(ESTOURA, "<p>sem diagrama</p>", fontes={})
    assert codigo == 0 and resposta["falhas"] == []
    assert resposta["avisos"][0]["arquivo"] == "modulo-0/antiga.html" and "fonts" in resposta["avisos"][0]["motivo"]
    codigo, resposta, erro = lote("<p>antiga</p>", CABE, fontes={})
    assert codigo == 2 and resposta is None and "fonts" in erro


def test_lote_com_capitulo_ausente_e_erro_de_uso(lote):
    codigo, resposta, erro = lote(CABE, CABE, arquivo="modulo-1/b.html")
    assert codigo == 2 and resposta is None and "modulo-1/b.html" in erro
