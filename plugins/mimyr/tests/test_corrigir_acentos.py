"""Tests for corrigir_acentos.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
from corrigir_acentos import apply_to_file, build_corpus_map, strip_diacritics  # noqa: E402


def _write(tmp_path: Path, name: str, body: str) -> Path:
    html = f"<!DOCTYPE html><html lang='pt-BR'><head><title>x</title></head><body>{body}</body></html>"
    p = tmp_path / name
    p.write_text(html, encoding="utf-8")
    return p


def test_strip_diacritics_handles_accents_and_cedilla():
    assert strip_diacritics("função") == "funcao"
    assert strip_diacritics("você") == "voce"
    assert strip_diacritics("Código") == "Codigo"


def test_corpus_map_learns_from_accented_usage(tmp_path: Path):
    # "módulo" e "você" aparecem acentuados; "modulo"/"voce" são candidatos
    _write(tmp_path, "a.html", "<p>O módulo ensina. Você aprende. módulo de novo.</p>")
    _write(tmp_path, "b.html", "<p>Neste modulo, voce vai ver.</p>")
    mapping = build_corpus_map(str(tmp_path))
    assert mapping["modulo"] == "módulo"
    assert mapping["voce"] == "você"


def test_blocklist_protects_valid_words(tmp_path: Path):
    # "quê" existe no corpus, mas "que" está na blocklist -> nunca vira "quê"
    _write(tmp_path, "a.html", "<p>Sei lá o quê. O que importa é que funciona.</p>")
    mapping = build_corpus_map(str(tmp_path))
    assert "que" not in mapping


def test_apply_skips_code_blocks(tmp_path: Path):
    _write(tmp_path, "a.html", "<p>módulo</p>")  # semente para o mapa
    page = _write(tmp_path, "b.html", "<p>Use o modulo.</p><pre><code>import modulo</code></pre>")
    mapping = build_corpus_map(str(tmp_path))
    apply_to_file(page, mapping)
    html = page.read_text(encoding="utf-8")
    assert "Use o módulo." in html
    assert "import modulo" in html  # código intacto


def test_apply_preserves_case(tmp_path: Path):
    _write(tmp_path, "a.html", "<p>técnico</p>")
    page = _write(tmp_path, "b.html", "<p>Tecnico e tecnico e TECNICO.</p>")
    mapping = build_corpus_map(str(tmp_path))
    apply_to_file(page, mapping)
    html = page.read_text(encoding="utf-8")
    assert "Técnico e técnico e TÉCNICO." in html


def test_apply_is_idempotent(tmp_path: Path):
    _write(tmp_path, "a.html", "<p>página</p>")
    page = _write(tmp_path, "b.html", "<p>Veja a pagina.</p>")
    mapping = build_corpus_map(str(tmp_path))
    first = apply_to_file(page, mapping)
    after_first = page.read_text(encoding="utf-8")
    second = apply_to_file(page, mapping)
    assert first and not second
    assert page.read_text(encoding="utf-8") == after_first


def test_apply_skips_html_comments(tmp_path: Path):
    _write(tmp_path, "a.html", "<p>áreas</p>")  # semente
    page = _write(tmp_path, "b.html", "<p>areas quentes</p><!-- broken areas here -->")
    mapping = build_corpus_map(str(tmp_path))
    apply_to_file(page, mapping)
    html = page.read_text(encoding="utf-8")
    assert "áreas quentes" in html  # texto visível corrigido
    assert "<!-- broken areas here -->" in html  # comentário intacto


def test_diacritic_guard_blocks_non_diacritic_change(tmp_path: Path):
    # Mapa malicioso: trocaria "casa" por "coisa" (não é só diacrítico) -> bloqueado
    page = _write(tmp_path, "b.html", "<p>A casa é azul.</p>")
    apply_to_file(page, {"casa": "coisa"})
    assert "A casa é azul." in page.read_text(encoding="utf-8")


def test_dry_run_localiza_capitulo_e_separa_fora_do_escopo(tmp_path):
    import json
    import subprocess
    script = Path(__file__).parents[1] / "scripts" / "corrigir_acentos.py"
    _write(tmp_path, "indice.html", "<p>público válido cálculo início prático específico crítico técnico página</p>")
    _write(tmp_path, "outra.html", "<p>pagina</p>")
    cap = _write(tmp_path, "um cap.html", "<p>Eu publico, valido, calculo, inicio, pratico, especifico e critico. Tecnico.</p>")
    antes = cap.read_bytes()
    cmd = [sys.executable, str(script), str(tmp_path), "--dry-run"]
    assert "um cap.html" in subprocess.check_output(cmd, text=True)
    res = json.loads(subprocess.check_output(cmd + ["--arquivo=um cap.html"], text=True))
    assert res["falhas"] == [{"arquivo": "um cap.html", "de": "Tecnico", "para": "Técnico", "quantidade": 1, "linhas": [1]}]
    assert res["avisos"] == [{"arquivo": "outra.html", "quantidade": 1}]
    assert cap.read_bytes() == antes
    for invalido in ("../escape.html", "ausente.html"):
        assert subprocess.run(cmd + ["--arquivo", invalido], capture_output=True).returncode != 0


def test_verbos_de_negociacao_nao_viram_substantivos(tmp_path):
    _write(tmp_path, "modelo.html", "<p>O negócio e o comércio de livros. Página.</p>")
    pagina = _write(tmp_path, "cap.html", "<p>Eu negocio e comercio livros. Veja a pagina.</p>")
    mapa = build_corpus_map(str(tmp_path))
    assert apply_to_file(pagina, mapa, dry_run=True) == [("pagina", "página")]
    apply_to_file(pagina, mapa)
    assert "Eu negocio e comercio livros. Veja a página." in pagina.read_text(encoding="utf-8")


def test_primeira_pessoa_preservada_tambem_na_gravacao(tmp_path):
    _write(tmp_path, "dicionario.html", "<p>público válido cálculo início prático específico crítico técnico</p>")
    frase = "Eu publico, valido, calculo, inicio, pratico, especifico e critico."
    cap = _write(tmp_path, "cap.html", f"<p>{frase} Tecnico.</p>")
    assert apply_to_file(cap, build_corpus_map(str(tmp_path))) == [("Tecnico", "Técnico")]
    assert frase in cap.read_text()


def test_preserva_verbos_quando_a_forma_acentuada_aparece_na_mesma_frase(tmp_path):
    frase = "Eu digito um dígito, credito o crédito e deposito o depósito. Eu sabia do sabiá."
    pagina = _write(tmp_path, "cap.html", f"<p>{frase}</p>")
    mapa = build_corpus_map(str(tmp_path))
    assert apply_to_file(pagina, mapa, dry_run=True) == []
    assert apply_to_file(pagina, mapa) == []
    assert frase in pagina.read_text(encoding="utf-8")


def test_dry_run_informa_arquivos_medidos_e_linha_da_troca(tmp_path):
    import json
    import subprocess
    script = Path(__file__).parents[1] / "scripts" / "corrigir_acentos.py"
    _write(tmp_path, "indice.html", "<p>técnico</p>")
    _write(tmp_path, "cap.html", "<p>Exemplo\nTecnico.\nTecnico.</p>")
    cmd = [sys.executable, script, tmp_path, "--dry-run"]
    saida = subprocess.check_output(cmd, text=True)
    assert "cap.html:2" in saida and "cap.html:3" in saida
    resposta = json.loads(subprocess.check_output(cmd + ["--arquivo=cap.html"], text=True))
    assert resposta["arquivosAnalisados"] == 1
    assert resposta["falhas"][0]["linhas"] == [2, 3]
    for nome, codigo in [("cap.html", 1), ("indice.html", 0)]:
        r = subprocess.run(cmd + ["--check", "--arquivo=" + nome], capture_output=True, text=True)
        assert r.returncode == codigo
        assert bool(json.loads(r.stdout)["falhas"]) == bool(codigo)


def test_transformadores_falham_sem_html_e_contam_arquivos_sem_mudanca(tmp_path):
    import subprocess
    scripts = Path(__file__).parents[1] / "scripts"
    vazio = tmp_path / "vazio"
    vazio.mkdir()
    texto = vazio / "exemplo.txt"
    texto.write_text("Texto")
    _write(tmp_path, "a.html", "<p>Um</p>")
    _write(tmp_path, "b.html", "<p>Dois</p>")
    for script in ("corrigir_acentos.py", "melhorar_a11y.py", "remover_travessao.py"):
        for alvo in (tmp_path / "ausente", vazio, texto):
            res = subprocess.run([sys.executable, scripts / script, alvo, "--dry-run"], capture_output=True, text=True)
            assert res.returncode != 0 and res.stderr and "Traceback" not in res.stderr, script
        saida = subprocess.check_output([sys.executable, scripts / script, tmp_path, "--dry-run"], text=True)
        assert "2 arquivo(s) analisado(s)" in saida, script
