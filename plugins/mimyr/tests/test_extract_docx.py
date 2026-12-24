"""Tests for docx text extraction used in pedagogical analysis."""

from __future__ import annotations

import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape


sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
from extract_docx import extract_docx_text


def write_minimal_docx(path: Path, paragraphs: list[str]) -> None:
    body = "".join(
        f"<w:p><w:r><w:t>{escape(paragraph)}</w:t></w:r></w:p>"
        for paragraph in paragraphs
    )
    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{body}</w:body>"
        "</w:document>"
    )
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("word/document.xml", document_xml)


def test_extract_docx_text_reads_paragraphs_from_temp_file(tmp_path: Path) -> None:
    path = tmp_path / "aula.docx"
    write_minimal_docx(
        path,
        [
            "Primeiro paragrafo da aula.",
            "Segundo paragrafo com API e UX.",
            "Fechamento do roteiro.",
        ],
    )

    text = extract_docx_text(path)

    assert text == (
        "Primeiro paragrafo da aula.\n\n"
        "Segundo paragrafo com API e UX.\n\n"
        "Fechamento do roteiro."
    )


def test_quebras_e_tab_e_erro_cli(tmp_path):
    import subprocess
    p = tmp_path / 'demo.docx'
    with zipfile.ZipFile(p, 'w') as z:
        z.writestr("word/document.xml", '<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:t>A</w:t><w:br/><w:t>B</w:t><w:tab/><w:t>C</w:t></w:p>')
    assert extract_docx_text(p) == "A\nB\tC"
    p.write_bytes(b"erro")
    r = subprocess.run([sys.executable, str(Path(__file__).parents[1]/"scripts/extract_docx.py"), str(p)],capture_output=True,text=True)
    assert r.returncode and "Traceback" not in r.stderr and "docx" in r.stderr.lower()


NS = ('xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
      'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
      'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" '
      'xmlns:v="urn:schemas-microsoft-com:vml"')


def _p(texto: str, antes: str = "", depois: str = "") -> str:
    return f"<w:p>{antes}<w:r><w:t>{texto}</w:t></w:r>{depois}</w:p>"


def _docx(caminho: Path, corpo: str, **partes: str) -> Path:
    with zipfile.ZipFile(caminho, "w") as z:
        z.writestr("word/document.xml", f"<w:document {NS}><w:body>{corpo}</w:body></w:document>")
        for nome, conteudo in partes.items():
            z.writestr(f"word/{nome}.xml", f"<w:{nome} {NS}>{conteudo}</w:{nome}>")
    return caminho


def _caixa(*paragrafos: str) -> str:
    """Como o Word grava: a mesma caixa no formato novo e no antigo."""
    dentro = f"<w:txbxContent>{''.join(paragrafos)}</w:txbxContent>"
    return ("<w:r><mc:AlternateContent>"
            f'<mc:Choice Requires="wps"><w:drawing><wps:wsp><wps:txbx>{dentro}</wps:txbx></wps:wsp></w:drawing></mc:Choice>'
            f"<mc:Fallback><w:pict><v:shape><v:textbox>{dentro}</v:textbox></v:shape></w:pict></mc:Fallback>"
            "</mc:AlternateContent></w:r>")


def test_texto_de_caixa_sai_uma_vez_depois_do_paragrafo(tmp_path):
    corpo = _p("antes") + _p("na linha", antes=_caixa(_p("caixa um"), _p("caixa dois"))) + _p("depois")
    assert extract_docx_text(_docx(tmp_path / "a.docx", corpo)) == "antes\n\nna linha\n\ncaixa um\n\ncaixa dois\n\ndepois"


def test_caixa_dentro_de_caixa_e_texto_so_no_formato_antigo(tmp_path):
    dupla = _p("fora", antes=_caixa(_p("externa", depois=_caixa(_p("interna")))))
    antiga = ("<w:p><w:r><mc:AlternateContent><mc:Choice Requires='wps'><w:drawing/></mc:Choice>"
              f"<mc:Fallback><w:pict><v:textbox><w:txbxContent>{_p('só no antigo')}</w:txbxContent></v:textbox></w:pict>"
              "</mc:Fallback></mc:AlternateContent></w:r></w:p>")
    assert extract_docx_text(_docx(tmp_path / "a.docx", dupla + antiga)) == "fora\n\nexterna\n\ninterna\n\nsó no antigo"


def test_definicao_de_tabulacao_nao_vira_texto(tmp_path):
    estilo = '<w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/><w:tab w:val="right" w:pos="9000"/></w:tabs></w:pPr>'
    corpo = _p("Sumário", antes=estilo, depois="<w:r><w:tab/><w:t>12</w:t></w:r>") + f"<w:p>{estilo}</w:p>" + _p("fim")
    assert extract_docx_text(_docx(tmp_path / "a.docx", corpo)) == "Sumário\t12\n\nfim"


def test_notas_de_rodape_e_de_fim_saem_marcadas_no_texto_e_no_fim(tmp_path):
    def nota(tipo, id_, *paragrafos, extra=""):
        return f'<w:{tipo} w:id="{id_}"{extra}>{"".join(paragrafos)}</w:{tipo}>'

    def chamada(tipo, id_):
        return f'<w:r><w:{tipo}Reference w:id="{id_}"/></w:r>'

    separador = nota("footnote", 0, _p("———"), extra=' w:type="separator"')
    arquivo = _docx(
        tmp_path / "a.docx",
        _p("API", depois=chamada("footnote", 2)) + _p("UX", depois=chamada("footnote", 3) + chamada("endnote", 2)),
        footnotes=separador + nota("footnote", 2, _p("Interface de programação."), _p("Ver aula 2."))
        + nota("footnote", 3, _p("Experiência.")),
        endnotes=nota("endnote", 2, _p("Fonte: apostila.")),
    )
    assert extract_docx_text(arquivo) == (
        "API[rodapé 1]\n\nUX[rodapé 2][fim 1]\n\n"
        "Notas de rodapé\n\n[rodapé 1] Interface de programação.\nVer aula 2.\n\n[rodapé 2] Experiência.\n\n"
        "Notas de fim\n\n[fim 1] Fonte: apostila."
    )


def test_arquivo_so_com_separadores_nao_ganha_secao_de_notas(tmp_path):
    separadores = "".join(f'<w:footnote w:id="{i}" w:type="{tipo}">{_p("-")}</w:footnote>'
                          for i, tipo in ((-1, "separator"), (0, "continuationSeparator")))
    assert extract_docx_text(_docx(tmp_path / "a.docx", _p("texto"), footnotes=separadores)) == "texto"
