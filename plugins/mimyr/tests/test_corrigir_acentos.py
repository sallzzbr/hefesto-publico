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
    # "código" e "você" aparecem acentuados; "codigo"/"voce" são candidatos
    _write(tmp_path, "a.html", "<p>O código ensina. Você aprende. código de novo.</p>")
    _write(tmp_path, "b.html", "<p>Neste codigo, voce vai ver.</p>")
    mapping = build_corpus_map(str(tmp_path))
    assert mapping["codigo"] == "código"
    assert mapping["voce"] == "você"


def test_blocklist_protects_valid_words(tmp_path: Path):
    # "quê" existe no corpus, mas "que" está na blocklist -> nunca vira "quê"
    _write(tmp_path, "a.html", "<p>Sei lá o quê. O que importa é que funciona.</p>")
    mapping = build_corpus_map(str(tmp_path))
    assert "que" not in mapping


def test_apply_skips_code_blocks(tmp_path: Path):
    _write(tmp_path, "a.html", "<p>código</p>")  # semente para o mapa
    page = _write(tmp_path, "b.html", "<p>Use o codigo.</p><pre><code>import codigo</code></pre>")
    mapping = build_corpus_map(str(tmp_path))
    apply_to_file(page, mapping)
    html = page.read_text(encoding="utf-8")
    assert "Use o código." in html
    assert "import codigo" in html  # código intacto


def test_apply_preserves_case(tmp_path: Path):
    _write(tmp_path, "a.html", "<p>técnico</p>")
    page = _write(tmp_path, "b.html", "<p>Tecnico e tecnico e TECNICO.</p>")
    mapping = build_corpus_map(str(tmp_path))
    apply_to_file(page, mapping)
    html = page.read_text(encoding="utf-8")
    assert "Técnico e técnico e TÉCNICO." in html


def test_apply_is_idempotent(tmp_path: Path):
    _write(tmp_path, "a.html", "<p>técnica</p>")
    page = _write(tmp_path, "b.html", "<p>Veja a tecnica.</p>")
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
    _write(tmp_path, "indice.html", "<p>público válido cálculo início prático específico crítico técnico você</p>")
    _write(tmp_path, "outra.html", "<p>voce</p>")
    cap = _write(tmp_path, "um cap.html", "<p>Eu publico, valido, calculo, inicio, pratico, especifico e critico. Tecnico.</p>")
    antes = cap.read_bytes()
    cmd = [sys.executable, str(script), str(tmp_path), "--dry-run"]
    assert "um cap.html" in subprocess.check_output(cmd, text=True)
    res = json.loads(subprocess.check_output(cmd + ["--arquivo=um cap.html"], text=True))
    assert res["falhas"] == [{"arquivo": "um cap.html", "de": "Tecnico", "para": "Técnico", "quantidade": 1, "linhas": [1]}]
    assert res["avisos"] == [{"arquivo": "outra.html", "quantidade": 1}] + [
        {"de": de, "para": para, "quantidade": 1, "onde": ["um cap.html:1"]}
        for de, para in [("publico", "público"), ("valido", "válido"), ("calculo", "cálculo"), ("inicio", "início"),
                         ("pratico", "prático"), ("especifico", "específico"), ("critico", "crítico")]
    ]
    assert cap.read_bytes() == antes
    for invalido in ("../escape.html", "ausente.html"):
        assert subprocess.run(cmd + ["--arquivo", invalido], capture_output=True).returncode != 0


def test_verbos_de_negociacao_nao_viram_substantivos(tmp_path):
    _write(tmp_path, "modelo.html", "<p>O negócio e o comércio de livros. Técnica.</p>")
    pagina = _write(tmp_path, "cap.html", "<p>Eu negocio e comercio livros. Veja a tecnica.</p>")
    mapa = build_corpus_map(str(tmp_path))
    assert apply_to_file(pagina, mapa, dry_run=True) == [("tecnica", "técnica")]
    apply_to_file(pagina, mapa)
    assert "Eu negocio e comercio livros. Veja a técnica." in pagina.read_text(encoding="utf-8")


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
    _write(tmp_path, "cap.html", "<p>Exemplo.\nTecnico.\nTecnico.</p>")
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


SCRIPT = Path(__file__).parents[1] / "scripts" / "corrigir_acentos.py"
# Página toda correta: cada par aparece nas duas formas, cada uma no lugar certo.
PAGINA_CERTA = (
    "<p>Para pôr o pedido na fila, ele passa por três etapas, mas evite as más práticas.</p>"
    "<p>A API valida cada campo e devolve uma resposta válida.</p>"
    "<p>Os pais viajaram pelo país. Seria uma empresa séria.</p>"
)


def _cli(curso, *opcoes):
    import subprocess
    return subprocess.run([sys.executable, SCRIPT, curso, *opcoes], capture_output=True, text=True)


def test_palavra_que_existe_das_duas_formas_so_vira_aviso(tmp_path):
    import json
    cap = _write(tmp_path, "cap.html", PAGINA_CERTA)
    antes = cap.read_bytes()

    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert lote.returncode == 0, lote.stdout
    resposta = json.loads(lote.stdout)
    assert resposta["falhas"] == []
    assert {(a["de"], a["para"]) for a in resposta["avisos"]} == {
        ("por", "pôr"), ("mas", "más"), ("valida", "válida"), ("pais", "país"), ("seria", "séria"),
    }

    curso = _cli(tmp_path, "--dry-run", "--check")
    assert curso.returncode == 0, curso.stdout
    assert "\n  por/pôr: 1 em cap.html:1\n" in curso.stdout
    assert "0 substituição(ões)" in curso.stdout

    assert _cli(tmp_path).returncode == 0
    assert cap.read_bytes() == antes, "o modo de escrita não pode trocar palavra que existe"


def test_conjugacoes_que_existem_com_e_sem_acento_nao_viram_falha(tmp_path):
    import json
    cap = _write(tmp_path, "cap.html", (
        "<p>Ela usará o editor que já usara antes. Tu partirás; tu partiras cedo. Ele escreverá o que ela escrevera.</p>"
        "<p>Eu extraí o arquivo; agora extraia o seu. Eu incluí a capa; ela inclui o resto.</p>"
        "<p>Antes eu extraía, caía e saía; que ela caia e saia.</p>"
        "<p>Vão troçar de quem trocar a ordem. Vou calçar o sapato e calcar o papel.</p>"
        "<p>Vou trançar a corda e trancar a porta; destroçar o plano e destrocar a nota.</p>"
        # Basta uma das formas acentuadas fazer par: aqui também existe a cântara, que é outra palavra.
        "<p>Ela cantará como cantara ontem. A cântara e a cântara do lado caíram.</p>"
    ))
    antes = cap.read_bytes()
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert lote.returncode == 0, lote.stdout
    assert {a["de"] for a in json.loads(lote.stdout)["avisos"]} == {
        "usara", "partiras", "escrevera", "extraia", "inclui", "caia", "saia",
        "trocar", "calcar", "trancar", "destrocar", "cantara"}
    assert _cli(tmp_path).returncode == 0
    assert cap.read_bytes() == antes


def test_futuro_irregular_so_existe_com_acento_e_continua_reprovando(tmp_path):
    import json
    _write(tmp_path, "modelo.html", "<p>Você terá e poderá. Tu farás. O disco manterá tudo.</p>")
    _write(tmp_path, "cap.html", "<p>Ela tera e podera. Tu faras. Ele mantera a cópia.</p>")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html").stdout)
    assert [f["para"] for f in lote["falhas"]] == ["terá", "poderá", "farás", "manterá"]


def test_forma_sem_par_sem_acento_continua_reprovando(tmp_path):
    import json
    # O outro tempo desses verbos também leva acento (incluíra, saíra) ou cedilha (começara). Calção não é de calçar.
    _write(tmp_path, "modelo.html", "<p>O curso incluirá exemplos, começará cedo e sairá às dez. Você seguirá. O calção secou.</p>")
    _write(tmp_path, "cap.html", "<p>Ele incluira, comecara e saira. Ela seguira antes. O calcao molhou.</p>")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html").stdout)
    assert [f["para"] for f in lote["falhas"]] == ["incluirá", "começará", "sairá", "calção"]
    assert [a["de"] for a in lote["avisos"]] == ["seguira"]


def test_acento_fora_da_grafia_atual_nao_ensina_correcao(tmp_path):
    import json
    # Citação antiga e deslize de quem escreve: a forma certa é justamente a sem acento.
    erradas = (
        "idéia heróico vôo vêem freqüente êle tôda pára falámos ítem hífens aquí menú juíz ruím fácilmente sózinho compôr"
        " apóie constróem averigúe arcáica avaliámos áudiovisual carácteres júniores sêniores"
        " alcançei conheçe saíu contribuíndo concluírmos raínha conseguí estaríam fazía seguía"
    )
    certas = strip_diacritics(erradas)
    _write(tmp_path, "citacao.html", f"<p>{erradas}</p>")
    cap = _write(tmp_path, "cap.html", f"<p>{certas}</p>")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert (lote.returncode, json.loads(lote.stdout)["falhas"], json.loads(lote.stdout)["avisos"]) == (0, [], [])
    assert _cli(tmp_path).returncode == 0
    assert certas in cap.read_text(encoding="utf-8")


def test_hiato_com_acento_certo_continua_ensinando(tmp_path):
    import json
    certas = "saúde saída egoísta juízes conteúdo reúne"
    _write(tmp_path, "modelo.html", f"<p>{certas}</p>")
    _write(tmp_path, "cap.html", f"<p>{strip_diacritics(certas)}</p>")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html").stdout)
    assert " ".join(f["para"] for f in lote["falhas"]) == certas


def test_abreviacao_de_minimo_nao_reprova_o_tempo_de_leitura(tmp_path):
    import json
    _write(tmp_path, "senha.html", "<p>A senha pede mín. 8 e máx. 20 caracteres.</p>")
    frase = "5 min de leitura. No CSS, use max e min."
    cap = _write(tmp_path, "cap.html", f"<p>{frase}</p>")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert (lote.returncode, json.loads(lote.stdout)["falhas"]) == (0, [])
    # "N min de leitura" está em toda página, então nem avisa.
    assert [a["de"] for a in json.loads(lote.stdout)["avisos"]] == ["max"]
    assert _cli(tmp_path).returncode == 0
    assert frase in cap.read_text(encoding="utf-8")


def test_palavra_corrente_com_par_raro_nao_trava_o_curso(tmp_path):
    import json
    _write(tmp_path, "rara.html", "<p>Àquele que dás a ágora, na íntegra: a cirurgiã viu a tevê, aliás, até o serviço de cachê.</p>")
    _write(tmp_path, "cap.html", "<p>Aquele curso das nove agora integra a cirurgia, teve cache e um alias. Ate o laço.</p>")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert lote.returncode == 0, lote.stdout
    assert {a["de"] for a in json.loads(lote.stdout)["avisos"]} == {
        "aquele", "agora", "integra", "cirurgia", "teve", "cache", "alias", "ate"}


def test_listas_de_palavras_sao_chaves_sem_acento_e_nao_se_contradizem():
    from corrigir_acentos import BLOCKLIST, DUAS_FORMAS, FUTURO_SO_COM_ACENTO
    for lista in (BLOCKLIST, DUAS_FORMAS, FUTURO_SO_COM_ACENTO):
        assert all(p == strip_diacritics(p).lower() for p in lista)
    assert not BLOCKLIST & DUAS_FORMAS


def test_acento_que_so_existe_antes_do_pronome_nao_ensina_correcao(tmp_path):
    import json
    frase = "Ele cria, escreve e distribui o arquivo. Para criá-lo, escrevê-la e DISTRIBUÍ-LOS, abra o editor."
    cap = _write(tmp_path, "cap.html", f"<p>{frase}</p>")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert (lote.returncode, json.loads(lote.stdout)["falhas"], json.loads(lote.stdout)["avisos"]) == (0, [], [])
    assert _cli(tmp_path).returncode == 0
    assert frase in cap.read_text(encoding="utf-8")


def test_aviso_sai_mesmo_quando_a_linha_nao_e_localizada(tmp_path):
    import json
    _write(tmp_path, "cap.html", "<p>Vou pôr.</p><p>Se 1 < 2, passe por aqui.</p>")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert lote.returncode == 0, lote.stdout
    assert json.loads(lote.stdout)["avisos"] == [{"de": "por", "para": "pôr", "quantidade": 1, "onde": ["cap.html"]}]
    assert "\n  por/pôr: 1 em cap.html\n" in _cli(tmp_path, "--dry-run").stdout


def test_avisos_de_palavra_vem_um_por_palavra_com_os_lugares(tmp_path):
    import json
    _write(tmp_path, "a.html", "<p>Vou pôr.</p>\n<p>Passe por aqui.</p>\n<p>Por ali. Por lá.</p>")
    _write(tmp_path, "b.html", "<p>Siga por aqui.</p>")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=a.html", "--arquivo=b.html").stdout)
    assert lote["avisos"] == [{"de": "por", "para": "pôr", "quantidade": 4, "onde": ["a.html:2", "a.html:3", "b.html:1"]}]
    assert "\n  por/pôr: 4 em a.html:2, a.html:3, b.html:1\n" in _cli(tmp_path, "--dry-run").stdout


def test_ignorar_tira_da_conta_a_palavra_ja_conferida(tmp_path):
    import json
    # "video" não existe em português sem acento, mas é o nome do elemento HTML.
    cap = _write(tmp_path, "cap.html", "<p>O elemento video toca o vídeo. Passa por aqui para pôr o som. Tecnico, técnico.</p>")
    base = ("--dry-run", "--check", "--arquivo=cap.html")
    sem = json.loads(_cli(tmp_path, *base).stdout)
    assert [f["de"] for f in sem["falhas"]] == ["video", "Tecnico"]
    assert [a["de"] for a in sem["avisos"]] == ["por"]

    com = _cli(tmp_path, *base, "--ignorar=Vídeo, por")
    assert com.returncode == 1, "o que não foi conferido continua reprovando"
    assert [f["de"] for f in json.loads(com.stdout)["falhas"]] == ["Tecnico"]
    assert json.loads(com.stdout)["avisos"] == []

    assert _cli(tmp_path, "--ignorar=video,por").returncode == 0
    texto = cap.read_text(encoding="utf-8")
    assert "O elemento video toca o vídeo. Passa por aqui para pôr o som. Técnico, técnico." in texto


def test_par_extra_pedido_pelo_humano_vale_mesmo_para_palavra_que_so_avisa(tmp_path):
    import json
    _write(tmp_path, "modelo.html", "<p>Uma forma válida.</p>")
    cap = _write(tmp_path, "cap.html", "<p>A resposta valida chegou.</p>")
    base = ("--dry-run", "--check", "--arquivo=cap.html")
    assert [a["de"] for a in json.loads(_cli(tmp_path, *base).stdout)["avisos"]] == ["valida"]
    com = json.loads(_cli(tmp_path, *base, "--extra=valida=válida").stdout)
    assert ([f["para"] for f in com["falhas"]], com["avisos"]) == (["válida"], [])
    assert _cli(tmp_path, "--extra", "valida=válida").returncode == 0
    assert "A resposta válida chegou." in cap.read_text(encoding="utf-8")


def test_endereco_email_caminho_e_tecla_saem_iguais(tmp_path):
    import json
    _write(tmp_path, "modelo.html", "<p>A versão técnica é única. O código do vídeo.</p>")
    literais = (
        "<p>Abra exemplo.com/unica ou https://exemplo.com/tecnica?codigo=unica#tecnica.</p>"
        "<p>Escreva para codigo.unica@example.com e (tecnica@unica.example).</p>"
        "<p>Os arquivos ./codigo/unica, ~/tecnica, /codigo, modulo-1/tecnica.html, codigo.html e C:\\codigo\\unica ficam.</p>"
        "<p>Digite <kbd>codigo unica</kbd>, leia <samp>tecnica unica</samp> e troque <var>codigo</var>.</p>"
        "<svg><text>exemplo.com/unica</text><text>codigo@example.com</text></svg>"
        "<p>Em exemplo.com/<strong>unica</strong>, exemplo.com/<wbr/>tecnica e pasta/<b>codigo</b>/fim.</p>"
        "<p>Para <b>codigo</b>@example.com ou <i><b>tecnica</b></i>.<b>unica</b>@example.com.</p>"
        "<p>Compile codigo.c, siga #codigo, abra ?codigo=unica, troque {codigo} e $codigo, use --codigo e codigo_unico.</p>"
        "<p>Marque @tecnica e baixe CODIGO.PDF.</p>"
    )
    cap = _write(tmp_path, "cap.html", literais + "<p>Uma pagina tecnica.</p>")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html").stdout)
    assert [(f["de"], f["quantidade"]) for f in lote["falhas"]] == [("tecnica", 1)]
    assert _cli(tmp_path).returncode == 0
    texto = cap.read_text(encoding="utf-8")
    assert literais in texto
    assert "<p>Uma pagina técnica.</p>" in texto


def test_endereco_e_tecla_nao_ensinam_correcao(tmp_path):
    _write(tmp_path, "modelo.html", "<p>Em exemplo.com/código e código.html, tecle <kbd>código</kbd>.</p>")
    _write(tmp_path, "cap.html", "<p>O codigo da aula.</p>")
    assert build_corpus_map(str(tmp_path)) == {}


def test_aviso_de_endereco_nao_conta_como_palavra(tmp_path):
    import json
    _write(tmp_path, "cap.html", "<p>A chave é válida em exemplo.com/valida.</p>")
    assert json.loads(_cli(tmp_path, "--dry-run", "--arquivo=cap.html").stdout)["avisos"] == []


def test_celula_vizinha_de_endereco_nao_faz_parte_dele(tmp_path):
    import json
    _write(tmp_path, "cap.html", "<table><tr><td>exemplo.com/</td><td>codigo</td></tr></table><p>exemplo.com/<br/>codigo, código</p>")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html").stdout)
    assert [(f["de"], f["quantidade"]) for f in lote["falhas"]] == [("codigo", 2)]


# Cada frase está certa e traz as duas formas da palavra.
PARES_CORRENTES = {
    "revolucionaria": "Era uma ideia revolucionária. A máquina revolucionaria a indústria.",
    "acionaria": "A participação acionária mudou. O botão acionaria o alarme.",
    "operaria": "A classe operária cresceu. A fábrica operaria no limite.",
    "negligencia": "Foi negligência. Quem negligencia a manutenção responde.",
    "delicia": "O bolo é uma delícia. Quem prova se delicia.",
    "pacifica": "A convivência é pacífica. O acordo pacifica a região.",
    "tangencia": "No ponto de tangência, a reta tangencia o círculo.",
    "tempera": "A têmpera endurece o aço. O cozinheiro tempera a carne.",
    "equivoca": "A frase é equívoca. Quem lê depressa se equivoca.",
    "leu": "O barco vagava ao léu. Ela leu o livro.",
    "acorda": "A açorda esfria. Ele acorda cedo.",
    "espia": "A espiã fugiu. Ele espia pela janela.",
    "gala": "O galã chegou. Era noite de gala.",
    "seda": "O sedã parou. O lenço é de seda.",
    "pele": "O Pelé marcou. O sol queima a pele.",
    "careca": "Que nada careça de prova. O professor careca riu.",
    "quica": "Um dia, quiçá. A bola quica.",
    "campus": "O câmpus abriu. O campus fechou.",
    "saias": "Tu saías cedo. As saias secam.",
    "cais": "Vós caís de sono. O cais está cheio.",
}


def test_par_de_uso_corrente_avisa_e_nao_muda(tmp_path):
    import json
    cap = _write(tmp_path, "cap.html", "".join(f"<p>{frase}</p>" for frase in PARES_CORRENTES.values()))
    antes = cap.read_bytes()
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert json.loads(lote.stdout)["falhas"] == [] and lote.returncode == 0
    assert set(PARES_CORRENTES) <= {a["de"] for a in json.loads(lote.stdout)["avisos"]}
    assert _cli(tmp_path).returncode == 0
    assert cap.read_bytes() == antes


def test_palavra_de_toda_pagina_nao_vira_o_par_raro(tmp_path):
    import json
    frase = ("Da Praça da Sé, ele viu os dós, o pão de ló, o elã da turma e a suã do arroz. "
             "Se ela quer fazê-lo, que se sirva dos sonhos e da sua ideia, sem deixá-los.")
    cap = _write(tmp_path, "cap.html", f"<p>{frase}</p>")
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert (lote.returncode, json.loads(lote.stdout)["falhas"], json.loads(lote.stdout)["avisos"]) == (0, [], [])
    assert _cli(tmp_path).returncode == 0
    assert frase in cap.read_text(encoding="utf-8")


def test_nome_proprio_so_avisa_porque_a_grafia_e_do_dono(tmp_path):
    import json
    certa = ("<p>O poeta Cesar Vallejo citou o imperador <strong>César Augusto</strong>.</p>"
             "<p>Ela põe o livro de Edgar Allan Poe na mesa. O Bank of America atua na América.</p>")
    cap = _write(tmp_path, "cap.html", certa)
    lote = _cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html")
    assert (lote.returncode, json.loads(lote.stdout)["falhas"]) == (0, [])
    assert {a["de"] for a in json.loads(lote.stdout)["avisos"]} == {"cesar", "poe", "america"}
    assert _cli(tmp_path).returncode == 0
    assert certa in cap.read_text(encoding="utf-8")


def test_maiuscula_so_e_nome_proprio_no_meio_da_frase_e_sem_uso_em_minuscula(tmp_path):
    import json
    _write(tmp_path, "modelo.html", "<p>Leia o código. Título: Lógica. Na aula de Técnica, a técnica vem antes.</p>")
    _write(tmp_path, "cap.html", "<ul><li>um item</li><li>Codigo limpo</li></ul><p>Fim. Logica nova, com logica e tecnica.</p>")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html").stdout)
    assert [f["de"] for f in lote["falhas"]] == ["Codigo", "Logica", "logica", "tecnica"]


def test_sigla_de_duas_letras_nao_e_palavra_sem_acento(tmp_path):
    import json
    frase = "Em Recife (PE) e Olinda-PE, o PO ficou de pé, no pó."
    cap = _write(tmp_path, "cap.html", f"<p>{frase}</p>")
    lote = json.loads(_cli(tmp_path, "--dry-run", "--check", "--arquivo=cap.html").stdout)
    assert (lote["falhas"], lote["avisos"]) == ([], [])
    assert _cli(tmp_path).returncode == 0
    assert frase in cap.read_text(encoding="utf-8")
