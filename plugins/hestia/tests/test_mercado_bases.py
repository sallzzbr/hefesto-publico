"""Regressões de comparação com bases incompletas ou unidades diferentes."""

import pytest
from decimal import Decimal

from executar import falhar, rodar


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
        f"2026-07-{dia};Teste;Produto;1.250;kg;{preco};10,00\n"
        for dia, preco in [("01","8"), ("08","7"), ("15","8,01")]))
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
    assert r["saldo_projetado"] == "10.00"
