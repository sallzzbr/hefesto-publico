"""Regressões de comparação com bases incompletas ou unidades diferentes."""

import pytest
from decimal import Decimal
from pathlib import Path

from executar import falhar, rodar

GOLDEN = Path(__file__).resolve().parent / "golden"


def entradas(tmp_path, linhas, base="kg"):
    itens = tmp_path / "itens.csv"
    catalogo = tmp_path / "produtos.csv"
    itens.write_text(
        "data;mercado;produto;quantidade;unidade;valor_unitario;valor_total\n"
        + linhas, encoding="utf-8",
    )
    catalogo.write_text(
        f"produto;tipo;marca;unidade_base\nProduto;alimento;Sintética;{base}\n",
        encoding="utf-8",
    )
    return itens, catalogo


@pytest.mark.parametrize("quantidade,preco", [("", ""), ("", "0,04"), ("500", ""), (" ", " ")])
def test_linha_incompleta_preserva_gasto_sem_fabricar_base(tmp_path, quantidade, preco):
    itens, catalogo = entradas(tmp_path,
        "2099-07-01;Teste;Produto;500;g;0,04;20,00\n"
        "2099-07-08;Teste;Produto;1;kg;42,00;42,00\n"
        f"2099-07-15;Teste;Produto;{quantidade};g;{preco};9,00\n")
    antes = (itens.read_bytes(), catalogo.read_bytes())
    r = rodar("mercado.py", "--itens", str(itens), "--catalogo", str(catalogo))
    assert r["maiores_gastos"] == [{"produto": "Produto", "total": "71.00"}]
    assert r["evolucao_de_preco"][0]["compras"] == 2
    assert r["evolucao_de_preco"][0]["preco_ultimo"] == "42.00"
    assert r["sem_base_de_desvio"][0]["compras"] == 2
    assert r["quantidade_no_padrao"] == r["quantidade_fora_do_padrao"] == []
    assert len(r["sem_comparacao"]) == 1
    omitida = r["sem_comparacao"][0]
    assert omitida["produto"] == "Produto" and omitida["data"] == "2099-07-15"
    assert set(omitida["campos_ausentes"]) == {
        campo for campo, valor in [("quantidade", quantidade), ("valor_unitario", preco)]
        if not valor.strip()
    }
    assert omitida["motivo"]
    assert (itens.read_bytes(), catalogo.read_bytes()) == antes


@pytest.mark.parametrize("pequena,base", [("g", "kg"), ("ml", "l"), (" G ", " KG ")])
def test_quantidades_equivalentes_usam_a_mesma_base(tmp_path, pequena, base):
    itens, catalogo = entradas(tmp_path,
        f"2099-07-01;Teste;Produto;500;{pequena};0,04;20,00\n"
        f"2099-07-08;Teste;Produto;1;{base};42,00;42,00\n"
        f"2099-07-15;Teste;Produto;500;{pequena};0,046;23,00\n", base)
    r = rodar("mercado.py", "--itens", str(itens), "--catalogo", str(catalogo))
    assert r["quantidade_fora_do_padrao"] == []
    assert r["quantidade_no_padrao"] == [{
        "produto": "Produto", "unidade_base": base.strip().lower(),
        "media": "0.67", "desvio": "0.29",
        "limite_media_mais_1_desvio": "0.96", "ultima_quantidade": "0.50",
        "acima_do_padrao": False,
    }]
    assert r["evolucao_de_preco"][0]["preco_primeiro"] == "40.00"
    assert r["evolucao_de_preco"][0]["preco_ultimo"] == "46.00"


@pytest.mark.parametrize("quantidade,preco", [("ilegível", "0,04"), ("500", "ilegível")])
def test_numero_malformado_nao_vira_omissao_silenciosa(tmp_path, quantidade, preco):
    itens, catalogo = entradas(tmp_path,
        f"2099-07-01;Teste;Produto;{quantidade};g;{preco};20,00\n")
    erro = falhar("mercado.py", "--itens", str(itens), "--catalogo", str(catalogo))
    assert ("quantidade decimal inválida" if quantidade == "ilegível" else "nao e um valor monetario reconhecido") in erro


@pytest.mark.parametrize("unidade,base,quantidade,dobro,ultima", [
    ("g", "kg", "2", "4", "0.004"),
    ("ml", "l", "2", "4", "0.004"),
    ("g", "kg", "0,002", "0,004", "0.000004"),
    ("g", "kg", "6", "12", "0.012"),
])
def test_quantidade_pequena_nao_vira_zero_apos_conversao(tmp_path, unidade, base, quantidade, dobro, ultima):
    itens, catalogo = entradas(tmp_path,
        f"2099-07-01;Teste;Produto;{quantidade};{unidade};1;2,00\n"
        f"2099-07-08;Teste;Produto;{quantidade};{unidade};1;2,00\n"
        f"2099-07-15;Teste;Produto;{dobro};{unidade};1;4,00\n", base)
    r = rodar("mercado.py", "--itens", str(itens), "--catalogo", str(catalogo))
    q = r["quantidade_fora_do_padrao"][0]
    assert Decimal(q["ultima_quantidade"]) == Decimal(ultima)
    assert Decimal(q["media"]) > 0 and Decimal(q["desvio"]) > 0
    assert Decimal(q["ultima_quantidade"]) > Decimal(q["limite_media_mais_1_desvio"])
    assert q["unidade_base"] == base


def arquivos(tmp_path, catalogo, compras):
    itens, produtos = tmp_path / "itens.csv", tmp_path / "produtos.csv"
    itens.write_text("data;mercado;produto;quantidade;unidade;valor_unitario;valor_total\n" + compras, encoding="utf-8")
    produtos.write_text("produto;tipo;marca;categoria;unidade_base;apelidos\n" + catalogo, encoding="utf-8")
    return "--itens", str(itens), "--catalogo", str(produtos)


def test_apelido_preserva_serie_e_nota_antiga(tmp_path):
    args = arquivos(tmp_path, "Grão 1kg;grão;X;Secos;kg;GRÃO | grao antigo\n",
                    "2026-05-10;M;Grão;1;kg;20;20\n"
                    "2026-06-10;M;GRAO ANTIGO;1;kg;22;22\n"
                    "2026-07-10;M;grão 1KG;1;kg;30;30\n")
    r = rodar("mercado.py", *args)
    assert "sem_catalogo" not in r
    assert r["evolucao_de_preco"][0]["variacao_pct"] == "50.00"
    assert r["maiores_gastos"] == [{"produto": "Grão 1kg", "total": "72.00"}]
    nota = rodar("nota.py", *args, "--data", "2026-05-10", "--nota-unica-confirmada")
    assert nota["lancamento_proposto"]["linhas"][0]["categoria"] == "Secos"
    assert nota["lancamento_proposto"]["nao_coberto"] == "0.00"


@pytest.mark.parametrize("script", ["mercado.py", "nota.py"])
@pytest.mark.parametrize("catalogo", [
    "A;t;M;X;un;\na;t;N;Y;un;\n",
    "A;t;M;X;un;Z\nB;t;N;Y;un;z\n",
    ";t;M;X;un;Z\n",
])
def test_catalogo_invalido_nao_escolhe_categoria_por_ordem(tmp_path, script, catalogo):
    args = arquivos(tmp_path, catalogo, "2026-01-01;M;Z;1;un;5;5\n")
    assert "produtos.csv" in falhar(script, *args)


def test_canonico_tem_prioridade_e_apelido_nao_casa_por_pedaco(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;un;Z\nZ;t;N;Y;un;\n",
                    "2026-01-01;M;z;1;un;5;5\n2026-01-01;M;Z extra;1;un;10;10\n")
    r = rodar("nota.py", *args)
    assert r["por_categoria"][0]["categoria"] == "Y"
    assert r["total_sem_categoria"] == "10.00"


def test_tres_idas_na_semana_sao_uma_observacao_iso(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;un;\n",
                    "".join(f"{dia};M;A;6;un;1;6\n" for dia in (
                        "2025-12-08", "2025-12-15", "2025-12-22", "2025-12-29", "2026-01-01", "2026-01-02")))
    r = rodar("mercado.py", *args)
    assert r["quantidade_fora_do_padrao"][0]["ultima_quantidade"] == "18.00"
    assert r["quantidade_fora_do_padrao"][0]["media"] == "9.00"
    recorte = rodar("mercado.py", *args, "--inicio", "2025-12-29")
    assert recorte["sem_base_de_desvio"][0]["semanas"] == 1


def test_alerta_semanal_preserva_gramas_e_distingue_o_limite(tmp_path):
    for gramas, ultima in [(25, "0.125"), (10, "0.110")]:
        args = arquivos(tmp_path, "A;t;M;X;kg;\n",
                        "2026-03-02;M;A;100;g;0,01;1\n2026-03-09;M;A;100;g;0,01;1\n"
                        f"2026-03-16;M;A;100;g;0,01;1\n2026-03-17;M;A;{gramas};g;0,01;0,{gramas}\n")
        alerta, = rodar("mercado.py", *args)["quantidade_fora_do_padrao"]
        assert Decimal(alerta["ultima_quantidade"]) == Decimal(ultima)
        assert Decimal(alerta["limite_media_mais_1_desvio"]) < Decimal(alerta["ultima_quantidade"])


def test_ausencia_exige_tres_semanas_seguidas_e_respeita_item_incompleto(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;un;\nB;t;N;Y;un;\n",
                    "".join(f"2026-03-{dia};M;{produto};1;un;2;2\n"
                            for dia in ("02", "09", "16") for produto in ("A", "B"))
                    + "2026-03-23;M;B;;un;;1\n")
    r = rodar("mercado.py", *args)
    assert [a["produto"] for a in r["ausencias_notaveis"]] == ["A"]
    assert "estoque" in r["ausencias_notaveis"][0]["ressalva"]
    assert rodar("mercado.py", *args, "--inicio", "2026-03-09")["ausencias_notaveis"] == []


def test_comparacao_por_marca_pondera_quantidade_e_separa_unidades(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;kg;\nB;t;N;Y;kg;\nC;t;O;Y;un;\n",
                    "2026-01-01;M;A;250;g;0,04;10\n2026-01-02;M;A;0,75;kg;20;15\n"
                    "2026-01-03;M;B;1;kg;30;30\n2026-01-04;M;C;1;un;5;5\n")
    r = rodar("mercado.py", *args)["comparacao_marcas"]
    assert len(r) == 1 and r[0]["unidade_base"] == "kg"
    assert {m["marca"]: m["preco_medio"] for m in r[0]["marcas"]} == {"M": "25.00", "N": "30.00"}


def test_mes_calendario_sem_inventar_zero_nem_perder_orfaos(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;un;\n",
                    "2025-12-01;M;A;2;un;2;4\n2026-01-02;M;A;;un;;10\n"
                    "2026-01-03;M;Z;1;un;3;3\n2026-03-01;M;A;1;un;5;5\n")
    dez, jan, mar = rodar("mercado.py", *args)["visao_mensal"]
    assert dez["total"] == "4.00" and dez["variacao"] is None
    assert jan["total"] == "13.00" and jan["variacao"] == "9.00"
    assert jan["por_tipo"] == {"t": "10.00", "(sem tipo)": "3.00"}
    assert jan["por_categoria"] == {"X": "10.00", "(sem categoria)": "3.00"}
    assert mar["variacao"] is None
    args = arquivos(tmp_path, "A;t;M;X;un;\n",
                    "2026-02-01;M;A;1;un;1,005;1,005\n2026-03-01;M;A;1;un;1,005;1,005\n")
    assert rodar("mercado.py", *args)["visao_mensal"][-1]["variacao"] == "0.00"


def test_peso_decimal_arredondamento_e_lista_com_referencia(tmp_path):
    itens, cat = entradas(tmp_path, "".join(
        f"2026-07-{dia};Teste;Produto;1.250;kg;{preco};{total}\n"
        for dia, preco, total in [("01","8","10,00"), ("08","7","8,75"), ("15","8,01","10,01")]))
    r = rodar("mercado.py", "--itens", str(itens), "--catalogo", str(cat), "--sugerir-lista")
    assert r["evolucao_de_preco"][0]["variacao_pct"] == "0.13"
    assert r["quantidade_no_padrao"][0]["media"] == "1.25"
    assert r["lista_sugerida"] == [{"produto":"Produto", "semanas":3, "unidade_base":"kg", "preco_mediano":"8.00"}]
    assert not rodar("mercado.py", "--itens", str(itens), "--catalogo", str(cat),
                     "--sugerir-lista", "--fim", "2026-08-26")["lista_sugerida"]

def test_prazo_extremo_e_digito_nao_decimal(tmp_path):
    assert "meses" in falhar("juros_compostos.py", "projecao", "--aporte", "50", "--meses", "999999999", "--taxas", "8;10;12")
    rec = tmp_path / "rec.csv"
    rec.write_text("nome;tipo;valor;dia;parcelas_restantes\nLuz;despesa;10;²;²\n", encoding="utf8")
    assert "parcelas_restantes" in falhar("recorrencias.py", "--recorrencias", str(rec))
    rec.write_text(rec.read_text(encoding="utf8").replace(";²;²",";²;0"), encoding="utf8")
    livro = tmp_path / "livro.csv"
    livro.write_text("data;categoria;valor;tipo\n2026-01-01;A;20;receita\n", encoding="utf8")
    r = rodar("resumo_mes.py", "--livro", str(livro), "--recorrencias", str(rec))
    assert r["comprometido_restante"]["parcelas_zeradas"] == ["Luz"]
    assert r["saldo_projetado"]["sem_receitas_a_cair"] == "10.00"


# --- embalagem vendida por unidade (hestia-1) --------------------------------------------------

def compras_da_nota(catalogo=GOLDEN / "nota_produtos.csv"):
    return rodar("mercado.py", "--itens", str(GOLDEN / "nota_itens.csv"), "--catalogo", str(catalogo))


def test_nota_real_por_unidade_sai_na_unidade_base():
    """A nota grava `1 un` de arroz e o catalogo compara em kg. Isso parava a analise inteira."""
    r = compras_da_nota()
    precos = {e["produto"]: (e["preco_primeiro"], e["preco_ultimo"], e["unidade_base"])
              for e in r["evolucao_de_preco"]}
    assert precos["Arroz Camil 5kg"] == ("3.78", "3.70", "kg")
    assert precos["Óleo de soja Liza 900ml"] == ("9.77", "9.77", "l")
    assert precos["Leite Itambé Integral 1l"] == ("4.89", "4.89", "l")
    assert precos["Filé de frango"] == ("24.90", "24.90", "kg")
    assert precos["Detergente Ypê 500ml"] == ("3.29", "3.19", "un")


def test_item_sem_conteudo_vai_para_lista_com_motivo_e_o_resto_segue():
    r = compras_da_nota()
    assert r["sem_conversao"] == [{
        "produto": "Feijão carioca Camil 1kg", "unidade": "un", "unidade_base": "kg", "compras": 1,
        "motivo": "comprado por unidade e o catalogo nao diz quanto vem na embalagem: "
                  "preencha `conteudo` (ex.: 5 kg)",
    }]
    assert all(e["produto"] != "Feijão carioca Camil 1kg" for e in r["evolucao_de_preco"])
    julho = r["visao_mensal"][0]
    assert julho["total"] == "658.29" and julho["itens_sem_total"] == 0


def test_catalogo_antigo_sem_a_coluna_conteudo_continua_valendo(tmp_path):
    antigo = tmp_path / "produtos.csv"
    linhas = (GOLDEN / "nota_produtos.csv").read_text(encoding="utf-8").splitlines()
    antigo.write_text("".join(l.rsplit(";", 1)[0] + "\n" for l in linhas), encoding="utf-8")
    assert "conteudo" not in antigo.read_text(encoding="utf-8")
    r = compras_da_nota(antigo)
    assert {s["produto"]: s["compras"] for s in r["sem_conversao"]} == {
        "Arroz Camil 5kg": 2, "Leite Itambé Integral 1l": 1, "Café Pilão 500g": 2,
        "Açúcar União 1kg": 1, "Óleo de soja Liza 900ml": 1, "Feijão carioca Camil 1kg": 1}
    assert {e["produto"] for e in r["evolucao_de_preco"]} >= {"Filé de frango", "Detergente Ypê 500ml"}


@pytest.mark.parametrize("unidade,base,conteudo,preco", [
    ("un", "kg", "5 kg", "4.00"), ("un", "kg", "5KG", "4.00"), ("UN", "kg", " 500 g ", "40.00"),
    ("un", "kg", "1,6 kg", "12.50"), ("un", "l", "900 ml", "22.22"), ("un", "l", "2.000 l", "10.00"),
])
def test_conteudo_da_embalagem_converte_a_unidade(tmp_path, unidade, base, conteudo, preco):
    args = arquivos(tmp_path, "", f"2026-01-01;M;A;1;{unidade};20,00;20,00\n")
    Path(args[3]).write_text(
        f"produto;tipo;marca;categoria;unidade_base;apelidos;conteudo\nA;t;M;X;{base};;{conteudo}\n",
        encoding="utf-8")
    r = rodar("mercado.py", *args)
    assert r["evolucao_de_preco"][0]["preco_ultimo"] == preco and "sem_conversao" not in r


@pytest.mark.parametrize("unidade,base,conteudo,trecho", [
    ("un", "kg", "", "preencha `conteudo`"),
    ("un", "kg", "900 ml", "'900 ml'"),       # volume nao vira peso
    ("un", "kg", "0 kg", "'0 kg'"),
    ("un", "kg", "cinco quilos", "'cinco quilos'"),
    ("un", "kg", "1.000 g", "'1.000 g'"),     # mil gramas ou um grama? nao adivinha
    ("duzia", "kg", "5 kg", "'duzia'"),
    ("kg", "un", "", "'kg'"),
    ("", "kg", "5 kg", "''"),
    ("un", "", "5 kg", "''"),
])
def test_sem_conversao_segura_nao_vira_preco(tmp_path, unidade, base, conteudo, trecho):
    args = arquivos(tmp_path, "", f"2026-01-01;M;A;1;{unidade};20,00;20,00\n2026-01-01;M;B;1;un;5,00;5,00\n")
    Path(args[3]).write_text(
        "produto;tipo;marca;categoria;unidade_base;apelidos;conteudo\n"
        f"A;t;M;X;{base};;{conteudo}\nB;t;N;X;un;;\n", encoding="utf-8")
    r = rodar("mercado.py", *args)
    fora, = r["sem_conversao"]
    assert fora["produto"] == "A" and trecho in fora["motivo"]
    assert [e["produto"] for e in r["evolucao_de_preco"]] == ["B"]
    assert r["visao_mensal"][0]["total"] == "25.00"


def test_numero_malformado_para_mesmo_sem_conversao(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;kg;\n", "2026-01-01;M;A;1;un;I8,90;18,90\n")
    assert "nao e um valor monetario reconhecido" in falhar("mercado.py", *args)


# --- preco pago, e nao o da etiqueta (hestia-2) ------------------------------------------------

def cafe_em_promocao(tmp_path):
    return arquivos(tmp_path, "Pilao;cafe;Pilão;X;kg;\nMelitta;cafe;Melitta;X;kg;\n",
                    "2026-01-01;M;Pilao;2;kg;40,00;50,00\n2026-01-01;M;Melitta;2;kg;30,00;60,00\n")


def test_marca_mais_barata_e_a_que_custou_menos_com_o_desconto(tmp_path):
    r = rodar("mercado.py", *cafe_em_promocao(tmp_path))
    marcas = {m["marca"]: m for m in r["comparacao_marcas"][0]["marcas"]}
    assert marcas["Pilão"]["preco_medio"] == "25.00" and marcas["Melitta"]["preco_medio"] == "30.00"
    # A etiqueta aparece com outro nome: a promocao explica a diferenca e pode nao se repetir.
    assert marcas["Pilão"]["preco_medio_etiqueta"] == "40.00"
    assert "preco_medio_etiqueta" not in marcas["Melitta"]
    assert "valor_total" in r["criterios"]["preco"] and "desconto" in r["criterios"]["preco"]


def test_evolucao_e_lista_usam_o_preco_pago_e_mostram_a_etiqueta(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;kg;\n",
                    "2026-01-05;M;A;1;kg;40,00;40,00\n2026-01-12;M;A;2;kg;40,00;70,00\n"
                    "2026-01-19;M;A;2;kg;40,00;50,00\n")
    r = rodar("mercado.py", *args, "--sugerir-lista")
    e, = r["evolucao_de_preco"]
    assert (e["preco_primeiro"], e["preco_ultimo"], e["variacao_pct"]) == ("40.00", "25.00", "-37.50")
    assert (e["etiqueta_primeiro"], e["etiqueta_ultimo"]) == ("40.00", "40.00")
    assert r["lista_sugerida"][0]["preco_mediano"] == "35.00"


@pytest.mark.parametrize("total,preco", [
    ("21,17", "24.90"),  # 0,850 x 24,90 = 21,165: arredondamento da balanca nao e desconto
    ("21,16", "24.90"), ("21,15", "24.88"), ("", "24.90")])
def test_centavo_de_arredondamento_nao_muda_o_preco(tmp_path, total, preco):
    args = arquivos(tmp_path, "A;t;M;X;kg;\n", f"2026-01-01;M;A;0,850;kg;24,90;{total}\n")
    e, = rodar("mercado.py", *args)["evolucao_de_preco"]
    assert e["preco_ultimo"] == preco
    assert ("etiqueta_ultimo" in e) == (preco != "24.90")


@pytest.mark.parametrize("total,preco", [("12,45", "24.90"), ("12,46", "24.90"), ("12,44", "24.90"),
                                         ("12,47", "24.94"), ("12,43", "24.86")])
def test_um_centavo_exato_e_etiqueta_e_dois_ja_e_o_preco_pago(tmp_path, total, preco):
    args = arquivos(tmp_path, "A;t;M;X;kg;\n", f"2026-01-01;M;A;0,500;kg;24,90;{total}\n")
    assert rodar("mercado.py", *args)["evolucao_de_preco"][0]["preco_ultimo"] == preco


def test_promocao_so_na_primeira_compra_mostra_as_duas_etiquetas(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;kg;\n", "2026-01-05;M;A;2;kg;40,00;50,00\n2026-01-12;M;A;1;kg;40,00;40,00\n")
    e, = rodar("mercado.py", *args)["evolucao_de_preco"]
    assert (e["preco_primeiro"], e["etiqueta_primeiro"], e["etiqueta_ultimo"]) == ("25.00", "40.00", "40.00")


def test_quantidade_zero_nao_derruba_a_analise(tmp_path):
    args = arquivos(tmp_path, "A;t;M;X;kg;\nB;t;N;X;kg;\n", "2026-01-01;M;A;0;kg;10,00;10,00\n2026-01-01;M;B;1;kg;9,00;9,00\n")
    assert rodar("mercado.py", *args)["evolucao_de_preco"][0]["preco_ultimo"] == "10.00"


def test_item_de_graca_baixa_o_preco_medio(tmp_path):
    """Leve 2, pague 1, com a segunda unidade numa linha de total zero: cada quilo saiu a 5,00."""
    args = arquivos(tmp_path, "A;t;M;X;kg;\nB;t;N;X;kg;\n", "2026-01-01;M;A;1;kg;10,00;10,00\n"
                    "2026-01-01;M;A;1;kg;10,00;0,00\n2026-01-01;M;B;1;kg;9,00;9,00\n")
    r = rodar("mercado.py", *args)
    assert [(m["marca"], m["preco_medio"]) for m in r["comparacao_marcas"][0]["marcas"]] == [("M", "5.00"), ("N", "9.00")]


def test_total_negativo_nao_vira_a_marca_mais_barata(tmp_path):
    """Devolucao digitada a mao: M saia a -40,00 por quilo, abaixo de qualquer outra marca."""
    args = arquivos(tmp_path, "A;t;M;X;kg;\nB;t;N;X;kg;\nC;t;O;X;kg;\n",
                    "2026-01-01;M;A;1;kg;40,00;-40,00\n2026-01-01;M;B;1;kg;30,00;30,00\n2026-01-01;M;C;1;kg;20,00;20,00\n")
    r = rodar("mercado.py", *args)
    assert [m["marca"] for m in r["comparacao_marcas"][0]["marcas"]] == ["N", "O"]
    fora, = r["sem_comparacao"]
    assert fora["produto"] == "A" and "negativo" in fora["motivo"]
    assert r["visao_mensal"][0]["total"] == "10.00"


# --- varios meses (hestia-25) ------------------------------------------------------------------

def tres_meses(tmp_path):
    cat = tmp_path / "produtos.csv"
    cat.write_text("produto;tipo;marca;categoria;unidade_base;apelidos\nCafé;café;M;Alimentação;kg;\n", encoding="utf-8")
    meses = []
    for mes, preco in (("2026-05", "40,00"), ("2026-06", "42,00"), ("2026-07", "44,00")):
        # Maio e de antes da coluna `nota`: cada arquivo tem o proprio cabecalho.
        nota = ("", "") if mes == "2026-05" else (";nota", f";{mes}-10-1")
        arq = tmp_path / f"{mes}-itens.csv"
        arq.write_text(f"data;mercado;produto;quantidade;unidade;valor_unitario;valor_total{nota[0]}\n"
                       f"{mes}-10;M;Café;1;kg;{preco};{preco}{nota[1]}\n", encoding="utf-8")
        meses.append(str(arq))
    return cat, meses


def test_tres_meses_em_tres_arquivos(tmp_path):
    cat, meses = tres_meses(tmp_path)
    r = rodar("mercado.py", "--itens", *meses, "--catalogo", str(cat))
    evolucao, = r["evolucao_de_preco"]
    assert (evolucao["compras"], evolucao["variacao_pct"]) == (3, "10.00")
    assert [(m["mes"], m["total"]) for m in r["visao_mensal"]] == [
        ("2026-05", "40.00"), ("2026-06", "42.00"), ("2026-07", "44.00")]
    # `--itens` repetido usava so o ultimo mes e saia 0: a variacao de preco sumia calada.
    repetido = [a for m in meses for a in ("--itens", m)]
    assert rodar("mercado.py", *repetido, "--catalogo", str(cat)) == r


def test_o_mesmo_mes_em_dois_arquivos_para(tmp_path):
    cat, meses = tres_meses(tmp_path)
    erro = falhar("mercado.py", "--itens", *meses, meses[0], "--catalogo", str(cat))
    assert "o mes 2026-05 vem de duas entradas de --itens" in erro


def test_domingo_e_segunda_sao_semanas_diferentes(tmp_path):
    """12/07/2026 e domingo. De segunda a domingo e uma semana so."""
    def semanas(*dias):
        args = arquivos(tmp_path, "A;t;M;X;un;\n", "".join(f"2026-07-{d};M;A;1;un;1;1\n" for d in dias))
        return rodar("mercado.py", *args)["sem_base_de_desvio"][0]["semanas"]
    assert semanas("06", "12") == 1
    assert semanas("12", "13") == 2
