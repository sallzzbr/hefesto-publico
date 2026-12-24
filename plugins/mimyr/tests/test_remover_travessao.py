"""Tests for remover_travessao.py."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
from remover_travessao import process_html, travessoes_mantidos  # noqa: E402


def _body(inner: str) -> str:
    return f"<!DOCTYPE html><html><head><title>x</title></head><body>{inner}</body></html>"


def test_default_dash_becomes_comma():
    out, changes = process_html(_body("<p>o endereço — uma URL.</p>"))
    assert "o endereço, uma URL." in out
    assert len(changes) == 1


def test_comma_aside_becomes_parentheses():
    out, _ = process_html(_body("<p>o perfil inteiro — nome, email, bio — e clica.</p>"))
    assert "o perfil inteiro (nome, email, bio) e clica." in out


def test_term_definition_heading_becomes_colon():
    out, _ = process_html(_body("<h3>GET — ler</h3>"))
    assert "<h3>GET: ler</h3>" in out


def test_term_definition_in_li_becomes_colon():
    out, _ = process_html(_body("<ul><li>POST — criar</li></ul>"))
    assert "<li>POST: criar</li>" in out


def test_skips_code_and_pre():
    out, _ = process_html(_body('<p>veja — isso</p><pre><code>a — b</code></pre>'))
    assert "veja, isso" in out
    assert "a — b" in out  # código intacto


def test_skips_title_separator_in_head():
    out, changes = process_html(_body("<p>nada aqui</p>"))
    # o travessão do <title> não é tocado
    assert "<title>x</title>" in out
    assert changes == []


def test_idempotent():
    once, _ = process_html(_body("<p>é só leitura — você não vai quebrar nada.</p>"))
    twice, changes2 = process_html(once)
    # invariante real: re-rodar não produz novas mudanças e não sobra travessão
    assert changes2 == []
    assert "—" not in once.split("<body>")[1]


def test_title_attribute_not_touched():
    # travessão em atributo (não é texto visível) permanece
    out, _ = process_html(_body('<p><abbr title="a — b">x</abbr> — y</p>'))
    assert 'title="a — b"' in out
    assert "</abbr>, y" in out  # o travessão visível virou vírgula


def test_inicio_intervalo_e_vizinhanca():
    out, _ = process_html("<p>— Fala</p><li>— item</li><p>2020—2024  ( teste ) ,ok — fim</p><li><strong>GET</strong> — ler</li>")
    assert "<p>Fala</p>" in out and "<li>item</li>" in out
    assert "2020—2024  ( teste ) ,ok, fim" in out and "</strong>: ler" in out
    assert "2020 — 2024" in process_html("<li>2020 — 2024</li>")[0]


@pytest.mark.parametrize("entrada, saida", [
    # Depois de pontuação ou de abrir parêntese e aspas, vírgula sobra.
    ("<p>Ele disse: — Oi</p>", "<p>Ele disse: Oi</p>"),
    ("<p>Sério? — perguntou</p>", "<p>Sério? perguntou</p>"),
    ("<p>Não! — gritou; — e saiu</p>", "<p>Não! gritou; e saiu</p>"),
    ("<p>Ele saiu. — Até logo</p>", "<p>Ele saiu. Até logo</p>"),
    ("<p>Ele disse: — Oi, tudo bem? — e riu</p>", "<p>Ele disse: Oi, tudo bem? e riu</p>"),
    ("<p>(— um aparte)</p>", "<p>(um aparte)</p>"),
    ("<p>“— Oi”, disse</p>", "<p>“Oi”, disse</p>"),
    ('<p>"— Oi", disse</p>', '<p>"Oi", disse</p>'),
    # A pontuação pode estar no elemento vizinho.
    ("<p><strong>Sério?</strong> — perguntou</p>", "<p><strong>Sério?</strong> perguntou</p>"),
    ("<li><strong>GET:</strong> — ler</li>", "<li><strong>GET:</strong> ler</li>"),
    ("<p>o perfil — <em>nome</em></p>", "<p>o perfil, <em>nome</em></p>"),
    ("<p>o perfil —<em>, então</em></p>", "<p>o perfil<em>, então</em></p>"),
    ("<li>Sério? — perguntou</li>", "<li>Sério? perguntou</li>"),
    ("<li>GET —, então</li>", "<li>GET, então</li>"),
    # Antes de pontuação ou de parêntese também.
    ("<p>o perfil — nome e email —, que você edita</p>", "<p>o perfil, nome e email, que você edita</p>"),
    ("<p>o perfil — nome, email —, que você edita</p>", "<p>o perfil (nome, email), que você edita</p>"),
    ("<p>um sinal — (o travessão)</p>", "<p>um sinal (o travessão)</p>"),
    # Fechado o parêntese, a vírgula do aposto é a certa.
    ("<p>A API (interface) — a ponte</p>", "<p>A API (interface), a ponte</p>"),
    ("<p>“Sério” — perguntou</p>", "<p>“Sério”, perguntou</p>"),
    # Cada linha do diálogo começa de novo.
    ("<p>— Oi<br/>— Olá</p>", "<p>Oi<br/>Olá</p>"),
    ("<p>Oi<br/><em>— Olá</em></p>", "<p>Oi<br/><em>Olá</em></p>"),
    ("<div><p>Oi</p><em>— Olá</em></div>", "<div><p>Oi</p><em>Olá</em></div>"),
    # O vizinho pode estar fora da marcação em que o travessão está.
    ("<p><strong>GET</strong><span>— ler</span></p>", "<p><strong>GET</strong><span>, ler</span></p>"),
    ("<p>Sério?<b><i> — perguntou</i></b></p>", "<p>Sério?<b><i> perguntou</i></b></p>"),
    ("<p><strong>Dica —</strong> salve o arquivo.</p>", "<p><strong>Dica, </strong> salve o arquivo.</p>"),
    ('<p>Veja <img src="x.png"/> — nota</p>', '<p>Veja <img src="x.png"/>, nota</p>'),
    ('<p><img src="x.png"/> — nota</p>', '<p><img src="x.png"/> nota</p>'),
    # No diagrama, o tspan com posição própria é outra linha.
    ("<text><tspan>GET</tspan> — ler</text>", "<text><tspan>GET</tspan>, ler</text>"),
    ('<text><tspan>GET</tspan><tspan dy="20">— ler</tspan></text>', '<text><tspan>GET</tspan><tspan dy="20">ler</tspan></text>'),
    # Comentário e elemento vazio não são vizinhos.
    ("<p>Sério?<!-- nota --> — perguntou</p>", "<p>Sério?<!-- nota --> perguntou</p>"),
    ("<p>GET<i></i> — ler</p>", "<p>GET<i></i>, ler</p>"),
    ("<p>um sinal — [nota]</p>", "<p>um sinal [nota]</p>"),
    ("<p>uma —— duas</p>", "<p>uma, duas</p>"),
    ('<p>"o perfil —" disse</p>', '<p>"o perfil" disse</p>'),
    ("<p>Saiu — casaco, chapéu. — Voltou</p>", "<p>Saiu, casaco, chapéu. Voltou</p>"),
    ("<li>GET — , então</li>", "<li>GET, então</li>"),
    # O ponto, os dois-pontos ou a chave do termo técnico não são pontuação da frase.
    ("<p>O arquivo — <code>.env</code> — guarda as chaves.</p>", "<p>O arquivo, <code>.env</code>, guarda as chaves.</p>"),
    ("<li><code>git add .</code> — prepara</li>", "<li><code>git add .</code>: prepara</li>"),
    ("<li><strong><code>{</code></strong> — abre o bloco</li>", "<li><strong><code>{</code></strong>: abre o bloco</li>"),
    ("<p>Tecle — <kbd>.</kbd> — e siga</p>", "<p>Tecle, <kbd>.</kbd>, e siga</p>"),
    ("<li>Classe — .card</li>", "<li>Classe: .card</li>"),
    ("<p>o estado — :hover — muda a cor</p>", "<p>o estado, :hover, muda a cor</p>"),
    # Travessões de frases diferentes não fazem um aparte.
    ("<p>O navegador pede a página — o servidor responde. Se der erro, vem um código — o famoso 404.</p>",
     "<p>O navegador pede a página, o servidor responde. Se der erro, vem um código, o famoso 404.</p>"),
    # Dois-pontos é do termo que abre o item, não de qualquer travessão dele.
    ("<li>Use GET para ler — e POST para criar</li>", "<li>Use GET para ler, e POST para criar</li>"),
    ("<p><b>2020 —</b> o ano da virada</p>", "<p><b>2020, </b> o ano da virada</p>"),
])
def test_troca_nao_cria_pontuacao_errada(entrada, saida):
    out, changes = process_html(entrada)
    assert out == saida
    assert changes and travessoes_mantidos(out) == []


@pytest.mark.parametrize("html", [
    "<td>—</td>", "<td> — </td>", "<kbd>—</kbd>", "<td><span>—</span> </td>", "<td>(—)</td>",
    "<td>— / —</td>", "<td>— %</td>", "<p>sem valor (—) na tabela</p>", "<p>o sinal “—” some</p>", "<p>Eu queria —</p>",
    # O espaço é do elemento vizinho: a vírgula ficaria solta, "GET , ler".
    "<p><strong>GET </strong>— ler</p>", "<p><strong>GET</strong> <span>— ler</span></p>",
    "<div>Verbos —<ul><li>GET</li></ul></div>",
    # Tirar o travessão deixaria o <b> vazio.
    "<p>Fim. <b>—</b> Oi</p>",
    # Célula sem valor, com chamada de nota.
    "<td>—<sup>1</sup></td>",
    '<p>Veja <img src="x.png"/> <span>— nota</span></p>',
])
def test_travessao_sem_troca_segura_fica_e_e_listado(html):
    out, changes = process_html(html)
    assert out == html and changes == []
    assert len(travessoes_mantidos(out)) == 1
    assert travessoes_mantidos("<p>2020—2024 e 2020 — 2024</p><code>a — b</code>") == []


SCRIPT = Path(__file__).parent.parent / "scripts" / "remover_travessao.py"


def _cli(curso, *opcoes):
    return subprocess.run([sys.executable, SCRIPT, curso, *opcoes], capture_output=True, text=True)


def test_lote_reprova_so_o_capitulo_do_run_e_avisa_a_pagina_antiga(tmp_path):
    antiga, nova = tmp_path / "modulo-0" / "antiga.html", tmp_path / "modulo-1" / "a.html"
    for pagina in (antiga, nova):
        pagina.parent.mkdir()
    antiga.write_text("<p>uma — duas</p><p>três — quatro</p>", encoding="utf-8")
    nova.write_text("<p>sem travessão</p>", encoding="utf-8")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=modulo-1/a.html")
    assert lote.returncode == 0, lote.stdout + lote.stderr
    assert json.loads(lote.stdout) == {
        "arquivosAnalisados": 1, "falhas": [], "avisos": [{"arquivo": "modulo-0/antiga.html", "quantidade": 2}]}
    # Sem --arquivo, o check vale para o curso inteiro. Na página antiga, conta também o que pede decisão.
    assert _cli(tmp_path, "--dry-run", "--check").returncode == 1
    antiga.write_text("<p>Eu queria —</p>", encoding="utf-8")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=modulo-1/a.html", "--arquivo=modulo-1/a.html")
    assert lote.returncode == 0 and json.loads(lote.stdout) == {
        "arquivosAnalisados": 1, "falhas": [], "avisos": [{"arquivo": "modulo-0/antiga.html", "quantidade": 1}]}

    nova.write_text("<p>o endereço — uma URL.</p>", encoding="utf-8")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=modulo-1/a.html")
    assert lote.returncode == 1, lote.stderr
    assert json.loads(lote.stdout)["falhas"] == [
        {"arquivo": "modulo-1/a.html", "de": "o endereço — uma URL.", "para": "o endereço, uma URL."}]
    assert "—" in nova.read_text(encoding="utf-8"), "o check não grava"


def test_cli_lista_o_travessao_que_ficou_para_decisao_humana(tmp_path):
    pagina = tmp_path / "a.html"
    pagina.write_text("<td>—</td><p>uma — duas</p>", encoding="utf-8")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=a.html").stdout)
    assert [f["de"] for f in lote["falhas"]] == ["uma — duas"]
    assert lote["avisos"] == [{"arquivo": "a.html", "motivo": "travessão sem troca segura: decida à mão", "trechos": ["—"]}]

    res = _cli(tmp_path)
    assert pagina.read_text(encoding="utf-8") == "<td>—</td><p>uma, duas</p>"
    assert "decida à mão" in res.stdout and "a.html: —" in res.stdout
    # O que ficou não reprova: célula sem valor não é travessão de prosa.
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=a.html")
    assert lote.returncode == 0 and len(json.loads(lote.stdout)["avisos"]) == 1


def test_lote_com_capitulo_ausente_ou_sem_dry_run_e_erro_de_uso(tmp_path):
    (tmp_path / "a.html").write_text("<p>ok</p>", encoding="utf-8")
    for opcoes in (["--dry-run", "--check", "--arquivo=b.html"], ["--check", "--arquivo=a.html"], ["--check"]):
        res = _cli(tmp_path, *opcoes)
        assert res.returncode == 2 and res.stderr and "Traceback" not in res.stderr, opcoes
