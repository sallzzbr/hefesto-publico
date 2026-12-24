"""Tests for atualizar_seo.py."""
import json
import tempfile
from pathlib import Path
import pytest

import sys
sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
from atualizar_seo import update_from_seo_file, update_seo


MINIMAL_HTML = """<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Old Title</title>
</head>
<body><p>Content</p></body>
</html>"""

SEO_DATA = {
    "title": "APIs para Designers — Mimyr",
    "description": "Entenda APIs, servidores e bancos de dados sem precisar programar.",
    "author": "Autora Exemplo",
    "url": "https://curso.example.invalid/curso-exemplo/modulo-1",
}


def test_update_title():
    with tempfile.NamedTemporaryFile(suffix=".html", mode="w", delete=False, encoding="utf-8") as f:
        f.write(MINIMAL_HTML)
        path = f.name
    try:
        update_seo(path, SEO_DATA)
        html = Path(path).read_text(encoding="utf-8")
        assert "<title>APIs para Designers — Mimyr</title>" in html
    finally:
        Path(path).unlink()


def test_update_meta_description():
    with tempfile.NamedTemporaryFile(suffix=".html", mode="w", delete=False, encoding="utf-8") as f:
        f.write(MINIMAL_HTML)
        path = f.name
    try:
        update_seo(path, SEO_DATA)
        html = Path(path).read_text(encoding="utf-8")
        assert 'name="description"' in html
        assert "Entenda APIs" in html
    finally:
        Path(path).unlink()


def test_update_open_graph():
    with tempfile.NamedTemporaryFile(suffix=".html", mode="w", delete=False, encoding="utf-8") as f:
        f.write(MINIMAL_HTML)
        path = f.name
    try:
        update_seo(path, SEO_DATA)
        html = Path(path).read_text(encoding="utf-8")
        assert 'property="og:title"' in html
        assert 'property="og:description"' in html
        assert 'property="og:url"' in html
    finally:
        Path(path).unlink()


def test_update_jsonld():
    with tempfile.NamedTemporaryFile(suffix=".html", mode="w", delete=False, encoding="utf-8") as f:
        f.write(MINIMAL_HTML)
        path = f.name
    try:
        update_seo(path, SEO_DATA)
        html = Path(path).read_text(encoding="utf-8")
        assert "application/ld+json" in html
        assert '"@type": "Course"' in html
        assert "Autora Exemplo" in html
    finally:
        Path(path).unlink()


def test_idempotent():
    """Running update_seo twice should not duplicate tags."""
    with tempfile.NamedTemporaryFile(suffix=".html", mode="w", delete=False, encoding="utf-8") as f:
        f.write(MINIMAL_HTML)
        path = f.name
    try:
        update_seo(path, SEO_DATA)
        update_seo(path, SEO_DATA)
        html = Path(path).read_text(encoding="utf-8")
        assert html.count("application/ld+json") == 1
        assert html.count('property="og:title"') == 1
    finally:
        Path(path).unlink()


def test_default_image_applied_when_entry_has_no_image():
    with tempfile.NamedTemporaryFile(suffix=".html", mode="w", delete=False, encoding="utf-8") as f:
        f.write(MINIMAL_HTML)
        path = f.name
    try:
        update_seo(path, SEO_DATA, default_image="https://curso.example.invalid/og-image.png")
        html = Path(path).read_text(encoding="utf-8")
        assert 'property="og:image" content="https://curso.example.invalid/og-image.png"' in html.replace("content=", "content=") or (
            'property="og:image"' in html and "og-image.png" in html
        )
        assert 'property="og:image:width"' in html
        assert 'property="og:image:height"' in html
        assert 'name="twitter:card"' in html
    finally:
        Path(path).unlink()


def test_entry_image_overrides_default_image():
    with tempfile.NamedTemporaryFile(suffix=".html", mode="w", delete=False, encoding="utf-8") as f:
        f.write(MINIMAL_HTML)
        path = f.name
    try:
        update_seo(path, SEO_DATA | {"image": "https://curso.example.invalid/custom.png"}, default_image="https://curso.example.invalid/og-image.png")
        html = Path(path).read_text(encoding="utf-8")
        assert "custom.png" in html
        assert "og-image.png" not in html
        # Dimensões só são conhecidas para a imagem default
        assert 'property="og:image:width"' not in html
    finally:
        Path(path).unlink()


def _write_course_tree(tmp_path: Path) -> Path:
    """Cria um mini-curso (index + módulo + capítulo) com manifest no padrão do seo.json real."""
    (tmp_path / "modulo-1").mkdir()
    for filename in ["index.html", "modulo-1/index.html", "modulo-1/apis-conceito.html"]:
        (tmp_path / filename).write_text(MINIMAL_HTML, encoding="utf-8")
    manifest = [
        {
            "file": "index.html",
            "title": "Curso Exemplo | Mimyr",
            "description": "Curso para designers.",
            "author": "Autora Exemplo",
            "url": "https://curso.example.invalid/curso-exemplo/",
        },
        {
            "file": "modulo-1/index.html",
            "title": "Módulo 1: Introdução a APIs — Mimyr",
            "description": "Vocabulário técnico mínimo.",
            "author": "Autora Exemplo",
            "url": "https://curso.example.invalid/curso-exemplo/modulo-1/",
        },
        {
            "file": "modulo-1/apis-conceito.html",
            "title": "API: conceito e aplicação — Módulo 1 | Mimyr",
            "description": "O que é uma API.",
            "author": "Autora Exemplo",
            "url": "https://curso.example.invalid/curso-exemplo/modulo-1/apis-conceito.html",
        },
    ]
    manifest_path = tmp_path / "seo.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    return manifest_path


def test_course_index_keeps_course_type(tmp_path: Path):
    manifest_path = _write_course_tree(tmp_path)
    update_from_seo_file(str(tmp_path), str(manifest_path))
    html = (tmp_path / "index.html").read_text(encoding="utf-8")
    assert '"@type": "Course"' in html
    assert '"@type": "LearningResource"' not in html


def test_subpage_gets_learning_resource_with_is_part_of(tmp_path: Path):
    manifest_path = _write_course_tree(tmp_path)
    update_from_seo_file(str(tmp_path), str(manifest_path))
    html = (tmp_path / "modulo-1" / "apis-conceito.html").read_text(encoding="utf-8")
    assert '"@type": "LearningResource"' in html
    assert '"isPartOf"' in html
    assert "Curso Exemplo" in html


def test_subpage_gets_breadcrumb_with_three_levels(tmp_path: Path):
    manifest_path = _write_course_tree(tmp_path)
    update_from_seo_file(str(tmp_path), str(manifest_path))
    html = (tmp_path / "modulo-1" / "apis-conceito.html").read_text(encoding="utf-8")
    data = _extract_jsonld_blocks(html)
    breadcrumbs = [block for block in data if block.get("@type") == "BreadcrumbList"]
    assert len(breadcrumbs) == 1
    items = breadcrumbs[0]["itemListElement"]
    assert [item["position"] for item in items] == [1, 2, 3]
    assert items[0]["name"] == "Curso Exemplo"
    assert items[1]["name"].startswith("Módulo 1")
    assert items[2]["name"] == "API: conceito e aplicação"


def test_module_index_gets_breadcrumb_with_two_levels(tmp_path: Path):
    manifest_path = _write_course_tree(tmp_path)
    update_from_seo_file(str(tmp_path), str(manifest_path))
    html = (tmp_path / "modulo-1" / "index.html").read_text(encoding="utf-8")
    data = _extract_jsonld_blocks(html)
    breadcrumbs = [block for block in data if block.get("@type") == "BreadcrumbList"]
    assert len(breadcrumbs) == 1
    assert [item["position"] for item in breadcrumbs[0]["itemListElement"]] == [1, 2]


def test_type_override_per_entry(tmp_path: Path):
    manifest_path = _write_course_tree(tmp_path)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest[2]["type"] = "Course"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    update_from_seo_file(str(tmp_path), str(manifest_path))
    html = (tmp_path / "modulo-1" / "apis-conceito.html").read_text(encoding="utf-8")
    blocks = _extract_jsonld_blocks(html)
    assert any(block.get("@type") == "Course" for block in blocks)
    assert not any(block.get("@type") == "LearningResource" for block in blocks)


def test_manifest_rerun_is_idempotent(tmp_path: Path):
    manifest_path = _write_course_tree(tmp_path)
    update_from_seo_file(str(tmp_path), str(manifest_path))
    first = (tmp_path / "modulo-1" / "apis-conceito.html").read_text(encoding="utf-8")
    update_from_seo_file(str(tmp_path), str(manifest_path))
    second = (tmp_path / "modulo-1" / "apis-conceito.html").read_text(encoding="utf-8")
    assert first == second
    assert second.count("BreadcrumbList") == 1


def _extract_jsonld_blocks(html: str) -> list:
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    return [json.loads(tag.string) for tag in soup.find_all("script", type="application/ld+json")]


def test_update_from_manifest_list_matches_single_html(tmp_path: Path):
    html_path = tmp_path / "modulo-1.html"
    html_path.write_text(MINIMAL_HTML, encoding="utf-8")
    manifest_path = tmp_path / "seo.json"
    manifest_path.write_text(json.dumps([SEO_DATA | {"file": "modulo-1.html"}]), encoding="utf-8")

    updated = update_from_seo_file(str(html_path), str(manifest_path))

    html = html_path.read_text(encoding="utf-8")
    assert updated == [html_path]
    assert "<title>APIs para Designers — Mimyr</title>" in html


def test_update_from_manifest_list_can_update_course_directory(tmp_path: Path):
    for filename in ["modulo-1.html", "modulo-2.html"]:
        (tmp_path / filename).write_text(MINIMAL_HTML, encoding="utf-8")
    manifest_path = tmp_path / "seo.json"
    manifest_path.write_text(
        json.dumps(
            [
                SEO_DATA | {"file": "modulo-1.html", "title": "Modulo 1 — Mimyr"},
                SEO_DATA | {"file": "modulo-2.html", "title": "Modulo 2 — Mimyr"},
            ]
        ),
        encoding="utf-8",
    )

    updated = update_from_seo_file(str(tmp_path), str(manifest_path))

    assert updated == [tmp_path / "modulo-1.html", tmp_path / "modulo-2.html"]
    assert "<title>Modulo 1 — Mimyr</title>" in (tmp_path / "modulo-1.html").read_text(encoding="utf-8")
    assert "<title>Modulo 2 — Mimyr</title>" in (tmp_path / "modulo-2.html").read_text(encoding="utf-8")


def test_jsonld_preserva_marcacao_literal_em_todos_os_blocos(tmp_path):
    manifest_path = _write_course_tree(tmp_path)
    manifest = json.loads(manifest_path.read_text())
    texto = "Curso </ScRiPt> e <!-- comentário -->"
    manifest[0]["title"] = texto
    manifest[-1]["description"] = texto
    manifest_path.write_text(json.dumps(manifest))
    update_from_seo_file(str(tmp_path), str(manifest_path))
    html = (tmp_path / "modulo-1/apis-conceito.html").read_text()
    recurso, trilha = _extract_jsonld_blocks(html)
    assert recurso["description"] == recurso["isPartOf"]["name"] == texto
    assert trilha["itemListElement"][0]["name"] == texto
    assert html.lower().count("</script>") == 2
    assert "<!--" not in html


def test_seo_individual_recusa_unicode_invalido_antes_de_abrir_para_escrita(tmp_path):
    pagina = tmp_path / "index.html"
    pagina.write_text(MINIMAL_HTML, encoding="utf-8")
    antes = pagina.read_bytes()
    with pytest.raises(ValueError):
        update_seo(str(pagina), SEO_DATA | {"description": "cap\udc00"})
    assert pagina.read_bytes() == antes


def test_manifesto_invalido_nao_grava_a_primeira_pagina(tmp_path):
    import subprocess
    script = Path(__file__).parents[1] / "scripts" / "atualizar_seo.py"
    for modo in ("ausente", "sem-head", "sem-descricao", "objeto-invalido", "duplicado", "unicode-invalido"):
        curso = tmp_path / modo
        curso.mkdir()
        manifest = _write_course_tree(curso)
        entradas = json.loads(manifest.read_text())
        pagina = curso / "modulo-1/index.html"
        if modo == "ausente":
            pagina.unlink()
        elif modo == "sem-head":
            pagina.write_text("<p>Fragmento</p>")
        elif modo == "sem-descricao":
            del entradas[1]["description"]
        elif modo == "objeto-invalido":
            entradas[1] = None
        elif modo == "unicode-invalido":
            entradas[1]["description"] = "cap\udc00"
        else:
            entradas[1]["file"] = "./index.html"
        manifest.write_text(json.dumps(entradas))
        antes = {p: p.read_bytes() for p in curso.rglob("*.html")}
        res = subprocess.run([sys.executable, script, curso, manifest], capture_output=True, text=True)
        assert res.returncode != 0 and res.stderr and "Traceback" not in res.stderr, modo
        assert all(p.read_bytes() == dados for p, dados in antes.items()), modo


FAQ = '<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}</script>'
MARCA = ' data-gerado-por="mimyr"'


def _pagina(tmp_path: Path, no_head: str) -> Path:
    pagina = tmp_path / "pagina.html"
    pagina.write_text(MINIMAL_HTML.replace("</head>", no_head + "</head>"), encoding="utf-8")
    return pagina


def test_jsonld_feito_a_mao_fica_como_estava(tmp_path, capsys):
    pagina = _pagina(tmp_path, FAQ)
    update_seo(str(pagina), SEO_DATA)
    update_seo(str(pagina), SEO_DATA | {"title": "Outro título"})
    html = pagina.read_text(encoding="utf-8")
    assert html.count(FAQ) == 1
    assert [bloco["@type"] for bloco in _extract_jsonld_blocks(html)] == ["FAQPage", "Course"]
    assert _extract_jsonld_blocks(html)[1]["name"] == "Outro título"
    assert capsys.readouterr().err == ""


@pytest.mark.parametrize("com_curso", [True, False])
def test_bloco_gerado_por_versao_sem_marca_e_trocado_e_nao_duplicado(tmp_path, capsys, com_curso):
    manifesto = _write_course_tree(tmp_path)
    entradas = json.loads(manifesto.read_text(encoding="utf-8"))[0 if com_curso else 1:]
    entradas[-1]["description"] = "Menor que <b> e fim."
    manifesto.write_text(json.dumps(entradas), encoding="utf-8")
    paginas = [tmp_path / entrada["file"] for entrada in entradas]
    update_from_seo_file(str(tmp_path), str(manifesto))
    atuais = [p.read_text(encoding="utf-8") for p in paginas]
    # Curso, índice do módulo com trilha e capítulo; sem a entrada do curso, só o capítulo tem trilha.
    assert [html.count(MARCA) for html in atuais] == ([1, 2, 2] if com_curso else [1, 2])

    # O manifesto mudou desde então: o bloco antigo combina com o título que a página ainda tem.
    for entrada in entradas:
        entrada["title"] = "Novo: " + entrada["title"]
    manifesto.write_text(json.dumps(entradas), encoding="utf-8")
    update_from_seo_file(str(tmp_path), str(manifesto))
    novos = [p.read_text(encoding="utf-8") for p in paginas]
    # Até a 1.1 o "<" saía cru dentro do JSON; depois, escapado. Nenhuma das duas marcava o bloco.
    for menor in (r"\u003c", "<"):
        for pagina, html in zip(paginas, atuais):
            pagina.write_text(html.replace(MARCA, "").replace(r"\u003c", menor), encoding="utf-8")
        update_from_seo_file(str(tmp_path), str(manifesto))
        assert [p.read_text(encoding="utf-8") for p in paginas] == novos
    assert capsys.readouterr().err == ""


def test_bloco_com_a_marca_e_trocado_mesmo_se_a_pagina_mudou(tmp_path):
    pagina = _pagina(tmp_path, "")
    update_seo(str(pagina), SEO_DATA)
    html = pagina.read_text(encoding="utf-8").replace(f"<title>{SEO_DATA['title']}", "<title>Título à mão")
    pagina.write_text(html.replace('  "description"', '"description"'), encoding="utf-8")
    update_seo(str(pagina), SEO_DATA)
    assert len(_extract_jsonld_blocks(pagina.read_text(encoding="utf-8"))) == 1


def _como_a_versao_antiga(dados: dict) -> str:
    return f'<script type="application/ld+json">{json.dumps(dados, ensure_ascii=False, indent=2)}</script>'


CURSO = {"@context": "https://schema.org", "@type": "Course", "name": "Old Title", "description": "Descrição velha",
         "provider": {"@type": "Person", "name": "Autora Exemplo"}}
TRILHA = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
    {"@type": "ListItem", "position": 1, "name": "Início", "item": "https://a.example/"},
    {"@type": "ListItem", "position": 2, "name": "Old Title"}]}
DESCRICAO = '<meta name="description" content="Descrição velha">'


def test_so_sai_sem_marca_o_que_a_versao_antiga_escreveria_para_a_pagina(tmp_path, capsys):
    com_trilha = SEO_DATA | {"breadcrumb": [{"name": "Início", "item": "https://a.example/"}, {"name": "APIs"}]}
    pagina = _pagina(tmp_path, DESCRICAO + _como_a_versao_antiga(CURSO) + _como_a_versao_antiga(TRILHA))
    update_seo(str(pagina), com_trilha)
    html = pagina.read_text(encoding="utf-8")
    assert html.count("application/ld+json") == html.count(MARCA) == 2 and capsys.readouterr().err == ""

    # Qualquer diferença é mão humana: o bloco fica e o aviso diz qual repete.
    outra_trilha = [*TRILHA["itemListElement"][:1], {"@type": "ListItem", "position": 2, "name": "Outra página"}]
    for tipo, bloco in [
        ("Course", _como_a_versao_antiga(CURSO | {"name": "Outro curso"})),
        ("Course", _como_a_versao_antiga(CURSO | {"description": "Outra descrição"})),
        ("Course", _como_a_versao_antiga(CURSO | {"provider": {"@type": "Organization", "name": "Escola"}})),
        ("Course", _como_a_versao_antiga(CURSO | {"provider": "Escola"})),
        ("Course", _como_a_versao_antiga(CURSO | {"offers": []})),
        ("Course", f'<script type="application/ld+json">{json.dumps(CURSO, ensure_ascii=False)}</script>'),
        ("BreadcrumbList", _como_a_versao_antiga(TRILHA | {"itemListElement": outra_trilha})),
        ("BreadcrumbList", _como_a_versao_antiga(TRILHA | {"itemListElement": ["solto"]})),
    ]:
        pagina = _pagina(tmp_path, DESCRICAO + bloco)
        update_seo(str(pagina), com_trilha)
        assert bloco in pagina.read_text(encoding="utf-8")
        assert f"JSON-LD {tipo} feito à mão" in capsys.readouterr().err, bloco

    # Sem trilha no manifesto, tirar a da página deixaria a página sem nenhuma.
    pagina = _pagina(tmp_path, DESCRICAO + _como_a_versao_antiga(TRILHA))
    update_seo(str(pagina), SEO_DATA)
    assert _como_a_versao_antiga(TRILHA) in pagina.read_text(encoding="utf-8")


@pytest.mark.parametrize("dados", [
    {"@graph": [{"@type": "WebSite"}, {"@type": "Course", "name": "Feito à mão"}]},
    [{"@type": "FAQPage"}, {"@type": "https://schema.org/Course"}],
    {"@graph": {"@type": ["Thing", "http://schema.org/Course"]}},
])
def test_aviso_acha_o_tipo_repetido_em_lista_grafo_e_url(tmp_path, capsys, dados):
    bloco = f'<script type="application/ld+json">{json.dumps(dados, ensure_ascii=False)}</script>'
    pagina = _pagina(tmp_path, bloco)
    update_seo(str(pagina), SEO_DATA)
    assert bloco in pagina.read_text(encoding="utf-8")
    assert "JSON-LD Course feito à mão" in capsys.readouterr().err


def test_bloco_com_tipo_invalido_fica_e_nao_derruba(tmp_path, capsys):
    bloco = '<script type="application/ld+json">{"@type": {"nome": "Course"}, "@graph": 1}</script>'
    pagina = _pagina(tmp_path, bloco)
    update_seo(str(pagina), SEO_DATA)
    assert bloco in pagina.read_text(encoding="utf-8") and capsys.readouterr().err == ""


def test_aviso_tambem_sai_no_modo_manifesto(tmp_path, capsys):
    manifesto = _write_course_tree(tmp_path)
    pagina = tmp_path / "modulo-1/index.html"
    pagina.write_text(MINIMAL_HTML.replace("</head>", '<LINK REL="Canonical" href="https://velho.example/x"></head>'), encoding="utf-8")
    update_from_seo_file(str(tmp_path), str(manifesto))
    assert "velho" not in pagina.read_text(encoding="utf-8")
    aviso = capsys.readouterr().err
    assert "modulo-1/index.html: canonical trocado de https://velho.example/x" in aviso


def test_bloco_feito_a_mao_do_mesmo_tipo_fica_e_o_script_avisa(tmp_path, capsys):
    curso = '<script type="application/ld+json">{"@type": ["Course", "Product"], "name": "Feito à mão", "offers": []}</script>'
    pagina = _pagina(tmp_path, curso + '<script type="application/ld+json">{ inválido </script>')
    update_seo(str(pagina), SEO_DATA)
    html = pagina.read_text(encoding="utf-8")
    assert curso in html and "{ inválido </script>" in html
    aviso = capsys.readouterr().err
    assert "pagina.html" in aviso and "Course" in aviso and "feito à mão" in aviso


def test_canonical_e_twitter_existentes_acompanham_o_manifesto(tmp_path, capsys):
    pagina = _pagina(tmp_path, """
  <link rel="canonical" href="https://velho.example/x">
  <meta name="twitter:title" content="Título velho">
  <meta property="twitter:description" content="Descrição velha">
  <meta name="twitter:url" content="https://velho.example/x">
  <meta name="twitter:image" content="https://velho.example/x.png">
  <meta name="twitter:site" content="@perfil">
""")
    update_seo(str(pagina), SEO_DATA | {"image": "https://curso.example.invalid/nova.png"})
    html = pagina.read_text(encoding="utf-8")
    assert "velh" not in html and "@perfil" in html
    assert f'<link href="{SEO_DATA["url"]}" rel="canonical"/>' in html
    assert f'<meta content="{SEO_DATA["title"]}" name="twitter:title"/>' in html
    assert f'<meta content="{SEO_DATA["description"]}" property="twitter:description"/>' in html
    assert f'<meta content="{SEO_DATA["url"]}" name="twitter:url"/>' in html
    assert '<meta content="https://curso.example.invalid/nova.png" name="twitter:image"/>' in html
    aviso = capsys.readouterr().err
    # Endereço oficial trocado precisa aparecer: a página pode apontar para outro lugar de propósito.
    assert "canonical" in aviso and "https://velho.example/x" in aviso and SEO_DATA["url"] in aviso
    update_seo(str(pagina), SEO_DATA | {"image": "https://curso.example.invalid/nova.png"})
    assert pagina.read_text(encoding="utf-8") == html and capsys.readouterr().err == ""


def test_canonical_e_twitter_nao_sao_criados_nem_trocados_sem_valor_no_manifesto(tmp_path):
    sem_url = {k: v for k, v in SEO_DATA.items() if k != "url"}
    pagina = _pagina(tmp_path, '<link rel="canonical" href="https://a.example/"/><meta content="x.png" name="twitter:image"/>')
    update_seo(str(pagina), sem_url)
    html = pagina.read_text(encoding="utf-8")
    assert 'href="https://a.example/"' in html and '<meta content="x.png" name="twitter:image"/>' in html
    pagina = _pagina(tmp_path, "")
    update_seo(str(pagina), SEO_DATA)
    html = pagina.read_text(encoding="utf-8")
    assert "canonical" not in html and "twitter:" not in html
