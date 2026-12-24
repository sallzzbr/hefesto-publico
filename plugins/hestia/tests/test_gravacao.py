"""Copia nova de um arquivo do Drive (`gravacao.py`): montar sem mexer no que nao mudou, e comparar.

O conector so cria arquivo novo e manda o antigo para a lixeira. O que estes testes seguram e que
nenhuma linha antiga se perde ou muda de forma no caminho, e que a duvida aparece antes do ok.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
from pathlib import Path

import pytest

from executar import falhar, rodar

LIVRO = "data;tipo;categoria;descricao;valor;metodo\n"
LUZ = "2026-07-10;despesa;Moradia;Conta de luz;180,00;pix\n"
TENIS = "2026-07-12;despesa;Vestuário;Tênis;800,00;crédito\n"
RECORRENCIAS = "nome;tipo;categoria;descricao;valor;dia;metodo;parcelas_restantes\n"
ITENS = "data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota\n"
CARTEIRA = "ativo;classe;instituicao;indexador;vencimento;quantidade;saldo;atualizado_em\n"


@pytest.fixture
def cena(tmp_path, monkeypatch):
    """`montar(contrato, atual, mudancas)` devolve (JSON, texto da copia); com `erro=True`, o stderr."""
    vez = iter(range(100))

    def montar(contrato, atual, mudancas=None, *extra, erro=False):
        n = next(vez)
        saida, args = tmp_path / f"novo-{n}.csv", ["--contrato", contrato]
        if atual is None:
            args.append("--novo")
        else:
            base = tmp_path / f"base-{n}.csv"
            base.write_bytes(atual if isinstance(atual, bytes) else atual.encode())
            args += ["--atual", str(base)]
        if mudancas is not None:
            monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(mudancas)))
            args += ["--mudancas", "-"]
        args = ["gravacao.py", "montar", *args, "--saida", str(saida), *extra]
        if erro:
            mensagem = falhar(*args)
            assert not saida.exists(), "recusou e deixou a copia para tras"
            return mensagem
        r = rodar(*args)
        if atual is not None:
            assert base.read_bytes() == (atual if isinstance(atual, bytes) else atual.encode())
        return r, saida.read_bytes().decode()

    return montar


def gasto(**campos):
    return {"data": "2026-07-15", "tipo": "despesa", "categoria": "Casa", "descricao": "Vaso", "valor": "50,00",
            "metodo": "pix", **campos}


# --- acrescentar --------------------------------------------------------------------------------

def test_linha_que_nao_muda_passa_byte_a_byte(cena):
    """BOM, fim de linha do Excel, aspas a toa, valor com milhar e linha em branco: tudo como estava."""
    antigo = ("\ufeff" + LIVRO + '2026-07-01;despesa;"Casa";"Mesa; 4 lugares";1.234,56;"pix"\n\n'
              + '2026-07-02;Despesa;Casa;"Vaso ""azul""";10,00;\n').replace("\n", "\r\n")
    r, novo = cena("livro", antigo, {"acrescentar": [gasto()]})
    assert novo == antigo + "2026-07-15;despesa;Casa;Vaso;50,00;pix\r\n"
    assert r["acrescentadas"] == ["2026-07-15;despesa;Casa;Vaso;50,00;pix"]
    assert (r["base"]["linhas"], r["saida"]["linhas"]) == (2, 3)
    assert r["saida"]["bytes"] == len(novo.encode())
    assert r["saida"]["sha256"] == hashlib.sha256(novo.encode()).hexdigest()
    assert r["base"]["bytes"] == len(antigo.encode())
    assert Path(r["saida"]["caminho"]).read_bytes() == novo.encode()


def test_arquivo_sem_quebra_no_fim_nao_cola_a_linha_nova_na_ultima(cena):
    _, novo = cena("livro", LIVRO + LUZ.rstrip("\n"), {"acrescentar": [gasto()]})
    assert novo == LIVRO + LUZ + "2026-07-15;despesa;Casa;Vaso;50,00;pix\n"
    # Mes que so tem o cabecalho: a linha nova colava nele, e a gravacao parava por falta da coluna `metodo`.
    _, novo = cena("livro", LIVRO.rstrip("\n"), {"acrescentar": [gasto()]})
    assert novo == LIVRO + "2026-07-15;despesa;Casa;Vaso;50,00;pix\n"


def test_mes_sem_arquivo_nasce_com_o_cabecalho_do_contrato(cena):
    r, novo = cena("livro", None, {"acrescentar": [gasto()]})
    assert novo == LIVRO + "2026-07-15;despesa;Casa;Vaso;50,00;pix\n"
    assert r["base"] is None


@pytest.mark.parametrize("escrito, gravado", [
    ("312.40", "312,40"), ("R$ 1.234,56", "1234,56"), ("1500.00", "1500,00"), ("50", "50,00"), ("0,9", "0,90"),
])
def test_valor_em_qualquer_forma_vai_no_formato_do_csv(cena, escrito, gravado):
    """O JSON dos scripts sai com ponto. Gravado assim, a planilha le 312.40 como 31.240."""
    r, _ = cena("livro", LIVRO + LUZ, {"acrescentar": [gasto(valor=escrito)]})
    assert r["acrescentadas"] == [f"2026-07-15;despesa;Casa;Vaso;{gravado};pix"]


def test_numero_do_json_nao_passa_por_float(cena):
    r, _ = cena("livro", LIVRO + LUZ, {"acrescentar": [gasto(valor=213.4), gasto(valor=7)]})
    assert [l.split(";")[4] for l in r["acrescentadas"]] == ["213,40", "7,00"]


def test_quantidade_e_preco_unitario_guardam_as_casas(cena):
    item = {"data": "2026-07-15", "mercado": "M", "produto": "Gasolina", "quantidade": "1.250", "unidade": "l",
            "valor_unitario": "5.799", "valor_total": "7.25", "nota": "2026-07-15-1"}
    r, _ = cena("itens", ITENS, {"acrescentar": [item, {**item, "quantidade": "", "valor_unitario": None}]})
    assert r["acrescentadas"] == ["2026-07-15;M;Gasolina;1,250;l;5,799;7,25;2026-07-15-1",
                                  "2026-07-15;M;Gasolina;;l;;7,25;2026-07-15-1"]


def test_texto_com_separador_aspas_ou_quebra_volta_igual_na_leitura(cena, tmp_path):
    r, novo = cena("livro", LIVRO + LUZ, {"acrescentar": [gasto(descricao='Jantar "à la carte"; dois\nlugares')]})
    lido = list(csv.reader(io.StringIO(novo, newline=""), delimiter=";", strict=True))
    assert lido[2][3] == 'Jantar "à la carte"; dois\nlugares'
    assert r["acrescentadas"] == ['2026-07-15;despesa;Casa;"Jantar ""à la carte""; dois\nlugares";50,00;pix']


def test_coluna_do_usuario_e_outra_ordem_sao_respeitadas(cena):
    """A linha entra pelo nome da coluna. Pela posicao, valor e metodo sairiam trocados."""
    r, novo = cena("livro", "data;tipo;categoria;descricao;metodo;valor;conta\n2026-07-01;despesa;Casa;Vaso;pix;1,00;X\n",
                   {"acrescentar": [gasto(valor="213,40")]})
    assert novo.splitlines()[2] == "2026-07-15;despesa;Casa;Vaso;pix;213,40;"
    assert "colunas" in r["avisos"][0]


def test_linhas_csv_do_extracao_entram_sem_ninguem_redigitar(cena):
    lote = "2026-07-15;M;Arroz;1;un;18,90;18,90;2026-07-15-1\n2026-07-15;M;\"Chá; mate\";2;un;5,00;10,00;2026-07-15-1\n"
    r, novo = cena("itens", ITENS, {"estado": "pronto_para_revisao", "avisos": [], "linhas_csv": lote})
    assert novo == ITENS + lote
    assert "pendente" in cena("itens", ITENS, {"linhas_csv": None}, erro=True)


def test_lancamento_do_nota_py_entra_direto_no_livro(cena):
    linhas = [{"data": "2026-07-12", "tipo": "despesa", "categoria": c, "descricao": "Mercado M (nota 2026-07-12-1)",
               "valor": v, "metodo": "crédito"} for c, v in (("Alimentação", "50.00"), ("Limpeza", "19.41"))]
    r, _ = cena("livro", LIVRO + LUZ, {"total_dos_itens": "69.41", "lancamento_proposto": {"linhas": linhas}})
    assert r["acrescentadas"][1] == "2026-07-12;despesa;Limpeza;Mercado M (nota 2026-07-12-1);19,41;crédito"
    assert "pendente" in cena("livro", LIVRO + LUZ, {"lancamento_proposto": None}, erro=True)
    assert "livro" in cena("itens", ITENS, {"lancamento_proposto": {"linhas": linhas}}, erro=True)


def test_saida_de_script_soma_com_o_que_so_a_conversa_sabe(tmp_path):
    """O ativo novo aceito pelo usuario vai junto com as linhas que o script propos."""
    base, um, dois = (tmp_path / n for n in ("s.csv", "um.json", "dois.json"))
    base.write_text("data;ativo;saldo\n2026-07-01;X;1,00\n", encoding="utf-8")
    um.write_text('{"mudancas": {"snapshots": {"acrescentar": [{"data": "2026-07-20", "ativo": "X", "saldo": "2.00"}]}}}')
    dois.write_text('{"acrescentar": [{"data": "2026-07-20", "ativo": "Y", "saldo": "3.00"}]}')
    r = rodar("gravacao.py", "montar", "--contrato", "snapshots", "--atual", str(base), "--mudancas", str(um), str(dois),
              "--saida", str(tmp_path / "n.csv"))
    assert r["acrescentadas"] == ["2026-07-20;X;2,00", "2026-07-20;Y;3,00"]


def test_saida_de_script_com_mudancas_usa_a_parte_do_contrato(cena):
    plano = {"totais": {}, "mudancas": {"livro": {"acrescentar": [gasto()]}, "recorrencias": {"remover": []}}}
    r, _ = cena("livro", LIVRO + LUZ, plano)
    assert len(r["acrescentadas"]) == 1
    assert "carteira" in cena("carteira", CARTEIRA, plano, erro=True)


# --- recusas: nada incerto chega ao arquivo -----------------------------------------------------

@pytest.mark.parametrize("mudancas, trecho", [
    ({"acrescentar": [gasto(valr="1,00")]}, "valr"),
    ({"acresentar": [gasto()]}, "acresentar"),
    ({"acrescentar": []}, "nenhuma mudanca"),
    ({}, "nenhuma mudanca"),
    ([gasto()], "objeto"),
    ({"mudancas": [gasto()]}, "mudancas"),
    ({"mudancas": {"livro": [gasto()]}}, "objeto"),
    ({"lancamento_proposto": {"nota": "2026-07-12-1"}}, "lista"),
    ({"acrescentar": None}, "lista"),
    ({"acrescentar": [gasto(descricao=["Vaso"])]}, "descricao"),
    ({"acrescentar": [gasto(valor=True)]}, "valor"),
    ({"acrescentar": gasto()}, "lista"),
    ({"acrescentar": ["2026-07-15;despesa"]}, "objeto"),
    ({"acrescentar": "2026-07-15;despesa;Casa\n"}, "3 campos"),
    ({"acrescentar": [gasto(descricao="  ")]}, "descricao"),
    ({"acrescentar": [{"data": "2026-07-15", "valor": "1,00"}]}, "categoria"),
    ({"acrescentar": [gasto(data="15/07/2026")]}, "AAAA-MM-DD"),
    ({"acrescentar": [gasto(tipo="gasto")]}, "despesa"),
    ({"acrescentar": [gasto(valor="-50,00")]}, "negativo"),
    ({"acrescentar": [gasto(valor="50,005")]}, "2 casas"),
    ({"acrescentar": [gasto(valor="pix", metodo="50,00")]}, "valor"),
    ({"acrescentar": [gasto(data="2026-08-01")]}, "2026-08"),
    ({"trocar": [{"de": {"descricao": "Água"}, "para": {"valor": "1,00"}}]}, "nenhuma linha"),
    ({"trocar": [{"de": {}, "para": {"valor": "1,00"}}]}, "vazio"),
    ({"trocar": [{"de": {"descricao": "Tênis"}, "para": {}}]}, "vazio"),
    ({"trocar": [{"de": {"tipo": "despesa"}, "para": {"valor": "1,00"}}]}, "2 linhas diferentes"),
    ({"trocar": [{"de": {"descricao": "Tênis"}, "para": {"valor": ""}}]}, "valor"),
    ({"trocar": [{"de": {"nome": "Tênis"}, "para": {"valor": "1,00"}}]}, "nome"),
    ({"remover": [{"de": {"data": "2026-07-10", "observacao": ""}}]}, "coluna desconhecida em livro: observacao"),
    ({"trocar": [{"de": {"descricao": "Tênis"}, "para": {"valor": "1,00"}, "obs": "x"}]}, "obs"),
    ({"trocar": [{"de": {"descricao": "Tênis"}}]}, "para"),
    ({"remover": [{"de": {"descricao": "Água"}}]}, "nenhuma linha"),
    ({"remover": [{"descricao": "Tênis"}]}, "descricao"),
])
def test_mudanca_errada_para_com_o_motivo_e_sem_arquivo(cena, mudancas, trecho):
    assert trecho in cena("livro", LIVRO + LUZ + TENIS, mudancas, erro=True)


def test_mes_novo_tambem_nao_mistura_dois_meses(cena):
    assert "2026-08" in cena("livro", None, {"acrescentar": [gasto(), gasto(data="2026-08-01")]}, erro=True)
    lote = {"acrescentar": "2026-08-01;M;Arroz;1;un;1,00;1,00;2026-08-01-1\n"}
    assert "2026-08" in cena("itens", ITENS + "2026-07-15;M;Arroz;1;un;1,00;1,00;2026-07-15-1\n", lote, erro=True)


def test_cadastro_nao_e_por_mes(cena):
    r, _ = cena("movimentos", "data;ativo;operacao;valor;quantidade;observacao\n2026-06-01;X;aporte;1,00;;\n",
                {"acrescentar": [{"data": "2026-07-15", "ativo": "X", "operacao": "aporte", "valor": "1"}]})
    assert r["acrescentadas"] == ["2026-07-15;X;aporte;1,00;;"]


@pytest.mark.parametrize("contrato, arquivo, linha, trecho", [
    ("recorrencias", RECORRENCIAS + "Água;despesa;Casa;;80,00;10;pix;\n",
     {"nome": "agua", "tipo": "despesa", "categoria": "Casa", "valor": "90", "dia": "10"}, "ja existe"),
    ("carteira", CARTEIRA + "CDB  Banco X;renda-fixa;;;;;1,00;2026-07-01\n",
     {"ativo": "cdb banco x", "classe": "renda-fixa", "saldo": "2", "atualizado_em": "2026-07-02"}, "ja existe"),
    ("snapshots", "data;ativo;saldo\n2026-07-01;X;1,00\n", {"data": "2026-07-01", "ativo": "x", "saldo": "2"}, "ja existe"),
    ("recorrencias", RECORRENCIAS, {"nome": "X", "tipo": "despesa", "categoria": "C", "valor": "1", "dia": "32"}, "dia"),
    ("recorrencias", RECORRENCIAS, {"nome": "X", "tipo": "despesa", "categoria": "C", "valor": "1", "dia": "0"}, "dia"),
    ("recorrencias", RECORRENCIAS, {"nome": "X", "tipo": "despesa", "categoria": "C", "valor": "1", "dia": "5",
                                    "parcelas_restantes": "1,5"}, "parcelas_restantes"),
    ("movimentos", "data;ativo;operacao;valor;quantidade;observacao\n",
     {"data": "2026-07-01", "ativo": "X", "operacao": "compra", "valor": "1"}, "aporte"),
    ("carteira", CARTEIRA, {"ativo": "X", "classe": "ação", "saldo": "2", "atualizado_em": "2026-07-02"}, "renda-fixa"),
    ("carteira", CARTEIRA, {"ativo": "X", "classe": "bolsa", "saldo": "2", "atualizado_em": "02/07/2026"}, "atualizado_em"),
    ("carteira", CARTEIRA, {"ativo": "X", "classe": "bolsa", "saldo": "2", "atualizado_em": "2026-07-02", "vencimento": "2029"},
     "vencimento"),
    ("itens", ITENS, {"data": "2026-07-01", "mercado": "M", "produto": "P", "valor_total": "1", "unidade": "kilo",
                      "nota": "2026-07-01-1"}, "kg"),
    ("itens", ITENS, {"data": "2026-07-01", "mercado": "M", "produto": "P", "valor_total": "1", "quantidade": "2 un",
                      "nota": "2026-07-01-1"}, "quantidade"),
    ("itens", ITENS, {"data": "2026-07-01", "mercado": "M", "produto": "P", "valor_total": "1"}, "nota"),
    ("itens", ITENS, {"data": "2026-07-01", "mercado": "M", "produto": "P", "valor_total": "1", "nota": "2026-07-02-1"},
     "2026-07-02-1"),
])
def test_cada_contrato_confere_os_proprios_campos(cena, contrato, arquivo, linha, trecho):
    assert trecho in cena(contrato, arquivo, {"acrescentar": [linha]}, erro=True)


def test_limites_do_dia_e_dois_ativos_no_mesmo_dia_passam(cena):
    base = {"tipo": "despesa", "categoria": "C", "valor": "1", "parcelas_restantes": "0"}
    r, _ = cena("recorrencias", RECORRENCIAS, {"acrescentar": [{**base, "nome": "A", "dia": "1"}, {**base, "nome": "B", "dia": "31"}]})
    assert r["acrescentadas"] == ["A;despesa;C;;1,00;1;;0", "B;despesa;C;;1,00;31;;0"]
    r, _ = cena("snapshots", "data;ativo;saldo\n2026-07-01;X;1,00\n",
                {"acrescentar": [{"data": "2026-07-01", "ativo": "Y", "saldo": "0"}, {"data": "2026-07-02", "ativo": "X", "saldo": "2"}]})
    assert len(r["acrescentadas"]) == 2


def test_nome_repetido_que_ja_estava_no_cadastro_nao_trava_outra_mudanca(cena):
    agua = "Água;despesa;Casa;;80,00;10;pix;\n"
    luz = {"nome": "Luz", "tipo": "despesa", "categoria": "Casa", "valor": "90", "dia": "10"}
    r, _ = cena("recorrencias", RECORRENCIAS + agua + agua, {"acrescentar": [luz]})
    assert r["saida"]["linhas"] == 3
    assert "ja existe" in cena("recorrencias", RECORRENCIAS + agua + agua, {"acrescentar": [{**luz, "nome": "agua"}]}, erro=True)


def test_duas_linhas_novas_com_a_mesma_chave_param(cena):
    linha = {"data": "2026-07-01", "ativo": "X", "saldo": "1"}
    assert "ja existe" in cena("snapshots", None, {"acrescentar": [linha, {**linha, "saldo": "2"}]}, erro=True)


def test_nunca_grava_por_cima_de_arquivo_existente(tmp_path):
    base, saida = tmp_path / "base.csv", tmp_path / "saida.csv"
    base.write_text(LIVRO + LUZ, encoding="utf-8")
    saida.write_text("nao me apague", encoding="utf-8")
    pedido = tmp_path / "m.json"
    pedido.write_text(json.dumps({"acrescentar": [gasto()]}), encoding="utf-8")
    comum = ["gravacao.py", "montar", "--contrato", "livro", "--atual", str(base), "--mudancas", str(pedido), "--saida"]
    assert "ja existe" in falhar(*comum, str(saida))
    assert saida.read_text(encoding="utf-8") == "nao me apague"
    assert "ja existe" in falhar(*comum, str(base))
    assert base.read_text(encoding="utf-8") == LIVRO + LUZ
    assert "--saida" in falhar(*comum, str(tmp_path / "pasta-que-nao-existe" / "x.csv"))
    pedido.write_text("{", encoding="utf-8")
    assert "JSON" in falhar(*comum, str(tmp_path / "x.csv"))


@pytest.mark.parametrize("arquivo, trecho", [
    ("", "vazio"),
    ("data;tipo;valor\n", "faltam as colunas categoria, descricao, metodo"),
    ("data,tipo,categoria,descricao,valor,metodo\n2026-07-01,despesa,Casa,Vaso,\"1,00\",pix\n", "planilha do Google"),
    (LIVRO + '2026-07-01;despesa;Casa;"Vaso;1,00;pix\n', "CSV invalido"),
    (LIVRO + "2026-07-01;despesa;Casa;Vaso;1,00\n", "quantidade de campos"),
    (LIVRO.encode() + "2026-07-01;despesa;Vestuário;Tênis;1,00;pix\n".encode("cp1252"), "UTF-8"),
])
def test_arquivo_que_nao_da_para_ler_para_antes_de_qualquer_mudanca(cena, arquivo, trecho):
    assert trecho in cena("livro", arquivo, {"acrescentar": [gasto()]}, erro=True)


def test_linha_com_campo_a_mais_nao_e_regravada_pela_metade(cena):
    """`Bar; do Ze` sem aspas: a troca de valor cortaria a descricao, poria 50,00 no metodo e perderia o pix."""
    base = LIVRO + "2026-07-02;despesa;Lazer;Bar; do Ze;50,00;pix\n"
    muda = {"trocar": [{"de": {"categoria": "Lazer"}, "para": {"valor": "60,00"}}]}
    assert "linha 2: quantidade de campos" in cena("livro", base, muda, erro=True)


def test_linha_antiga_que_os_scripts_recusam_e_apontada_e_se_corrige_junto(cena):
    """Resgate gravado com sinal de menos para a analise. Acrescentar sem dizer deixaria o arquivo quebrado."""
    base = "data;ativo;operacao;valor;quantidade;observacao\n2026-06-01;X;resgate;-2.000,00;;\n"
    novo = {"data": "2026-07-15", "ativo": "X", "operacao": "aporte", "valor": "1"}
    erro = cena("movimentos", base, {"acrescentar": [novo]}, erro=True)
    assert "linha 2" in erro and "negativo" in erro and "trocar" in erro
    r, _ = cena("movimentos", base, {"acrescentar": [novo], "trocar": [{"de": {"valor": "-2.000,00"}, "para": {"valor": "2000"}}]})
    assert r["trocadas"] == [{"antes": "2026-06-01;X;resgate;-2.000,00;;", "depois": "2026-06-01;X;resgate;2000,00;;"}]


# --- corrigir, apagar e estornar ------------------------------------------------------------------

def test_corrigir_o_valor_real_da_luz_nao_soma_a_estimativa(cena, tmp_path):
    r, novo = cena("livro", LIVRO + LUZ + TENIS, {"trocar": [{"de": {"descricao": "conta de luz"}, "para": {"valor": "213,40"}}]})
    assert r["trocadas"] == [{"antes": LUZ.strip(), "depois": LUZ.strip().replace("180,00", "213,40")}]
    assert novo == LIVRO + LUZ.replace("180,00", "213,40") + TENIS
    (tmp_path / "livro.csv").write_text(novo, encoding="utf-8")
    assert rodar("resumo_mes.py", "--livro", str(tmp_path / "livro.csv"))["despesas"] == "1013.40"


def test_valor_da_busca_casa_em_qualquer_forma(cena):
    r, _ = cena("livro", LIVRO + LUZ + TENIS, {"remover": [{"de": {"valor": "R$ 800"}}]})
    assert r["removidas"] == [TENIS.strip()]


def test_linhas_identicas_mudam_uma_por_vez(cena):
    """Duas compras iguais existem. Corrigir uma nao pode levar as duas."""
    r, novo = cena("livro", LIVRO + TENIS + LUZ + TENIS, {"remover": [{"de": {"descricao": "Tênis"}}]})
    assert novo == LIVRO + TENIS + LUZ and r["removidas"] == [TENIS.strip()]
    assert "2 linhas iguais" in r["avisos"][0]
    r, novo = cena("livro", LIVRO + TENIS + LUZ + TENIS, {"remover": [{"de": {"descricao": "Tênis"}}] * 2})
    assert novo == LIVRO + LUZ and len(r["removidas"]) == 2


def test_todas_so_com_o_pedido_explicito(cena):
    """Apagar uma nota registrada duas vezes, ou trocar o nome de uma categoria no mes inteiro."""
    muda = {"de": {"tipo": "despesa"}, "todas": True}
    r, novo = cena("livro", LIVRO + LUZ + TENIS, {"trocar": [{**muda, "para": {"categoria": "Casa"}}]})
    assert novo == (LIVRO + LUZ + TENIS).replace("Moradia", "Casa").replace("Vestuário", "Casa") and len(r["trocadas"]) == 2
    r, novo = cena("livro", LIVRO + LUZ + TENIS, {"remover": [muda]})
    assert novo == LIVRO and len(r["removidas"]) == 2


def test_todas_so_vale_com_true_de_verdade(cena):
    """`"todas": "false"` e um texto, e texto preenchido vale como verdadeiro: apagaria as duas compras."""
    base = LIVRO + "2026-07-02;despesa;Lazer;Bar;50,00;pix\n2026-07-09;despesa;Lazer;Bar;70,00;pix\n"
    muda = {"de": {"descricao": "Bar"}, "todas": "false"}
    for mudancas in ({"remover": [muda]}, {"trocar": [{**muda, "para": {"valor": "60,00"}}]}):
        erro = cena("livro", base, mudancas, erro=True)
        assert "2 linhas diferentes" in erro and "50,00" in erro and "70,00" in erro


def test_troca_que_nao_muda_nada_nao_conta_como_mudanca(cena):
    igual = {"de": {"descricao": "Tênis"}, "para": {"valor": "800"}}
    r, novo = cena("livro", LIVRO + LUZ + TENIS, {"trocar": [igual, {"de": {"descricao": "Conta de luz"}, "para": {"valor": "1"}}]})
    assert len(r["trocadas"]) == 1 and "ja esta assim" in r["avisos"][0] and TENIS in novo
    assert "nenhuma mudanca" in cena("livro", LIVRO + LUZ + TENIS, {"trocar": [igual]}, erro=True)


def test_linha_ja_trocada_nao_e_achada_de_novo_no_mesmo_pedido(cena):
    r, novo = cena("livro", LIVRO + LUZ + TENIS, {"trocar": [
        {"de": {"valor": "180,00"}, "para": {"valor": "800,00"}}, {"de": {"valor": "800,00"}, "para": {"valor": "180,00"}}]})
    assert novo == LIVRO + LUZ.replace("180,00", "800,00") + TENIS.replace("800,00", "180,00")


def test_estorno_parcial_reduz_e_total_apaga_a_compra(cena):
    r, novo = cena("livro", LIVRO + LUZ + TENIS, {"estornar": [{"de": {"descricao": "Tênis"}, "valor": "150,10"}]})
    assert r["trocadas"] == [{"antes": TENIS.strip(), "depois": TENIS.strip().replace("800,00", "649,90")}]
    r, novo = cena("livro", LIVRO + LUZ + TENIS, {"estornar": [{"de": {"descricao": "Tênis"}, "valor": "800"}]})
    assert novo == LIVRO + LUZ and r["removidas"] == [TENIS.strip()] and not r["trocadas"]


@pytest.mark.parametrize("de, valor, trecho", [
    ("Tênis", "800,01", "maior que a compra"), ("Tênis", "0", "zero"), ("Tênis", "-1", "negativo"), ("Salário", "10", "despesa"),
])
def test_estorno_impossivel_para(cena, de, valor, trecho):
    livro = LIVRO + TENIS + "2026-07-01;receita;Salário;Salário;8500,00;pix\n"
    assert trecho in cena("livro", livro, {"estornar": [{"de": {"descricao": de}, "valor": valor}]}, erro=True)


def test_estorno_e_so_do_livro(cena):
    assert "livro" in cena("snapshots", "data;ativo;saldo\n2026-07-01;X;1,00\n",
                           {"estornar": [{"de": {"ativo": "X"}, "valor": "1"}]}, erro=True)


def test_trocar_a_chave_por_uma_que_ja_existe_para(cena):
    base = RECORRENCIAS + "Água;despesa;Casa;;80,00;10;pix;\nLuz;despesa;Casa;;90,00;10;pix;\n"
    assert "ja existe" in cena("recorrencias", base, {"trocar": [{"de": {"nome": "Luz"}, "para": {"nome": "Agua"}}]}, erro=True)
    r, _ = cena("recorrencias", base, {"trocar": [{"de": {"nome": "Luz"}, "para": {"nome": "LUZ", "valor": "95"}}]})
    assert r["trocadas"][0]["depois"] == "LUZ;despesa;Casa;;95,00;10;pix;"


# --- formato antigo -------------------------------------------------------------------------------

LEGADO = "data;categoria;descricao;valor;metodo\n2026-07-01;Casa;Vaso;1,00;pix\n"


def test_livro_antigo_recebe_despesa_sem_mudar_de_formato(cena):
    r, novo = cena("livro", LEGADO, {"acrescentar": [gasto(valor="9")]})
    assert novo == LEGADO + "2026-07-15;Casa;Vaso;9,00;pix\n"
    assert "tipo" in cena("livro", LEGADO, {"acrescentar": [gasto(tipo="receita")]}, erro=True)


def test_migrar_leva_o_livro_antigo_ao_cabecalho_atual(cena):
    r, novo = cena("livro", LEGADO, {"acrescentar": [gasto(tipo="receita")]}, "--migrar")
    assert novo == LIVRO + "2026-07-01;despesa;Casa;Vaso;1,00;pix\n2026-07-15;receita;Casa;Vaso;50,00;pix\n"
    assert r["migrado"] == {"antes": LEGADO.splitlines()[0], "depois": LIVRO.strip()}


@pytest.mark.parametrize("contrato, antigo, novo", [
    ("itens", "data;mercado;produto;quantidade;unidade;valor_unitario;valor_total\n2026-07-01;M;P;1;un;1,00;1,00\n",
     ITENS + "2026-07-01;M;P;1;un;1,00;1,00;\n"),
    ("produtos", "produto;tipo;marca;categoria;unidade_base;apelidos\nP;t;;Casa;un;\n",
     "produto;tipo;marca;categoria;unidade_base;apelidos;conteudo\nP;t;;Casa;un;;\n"),
])
def test_migrar_sozinho_so_acrescenta_a_coluna(cena, contrato, antigo, novo):
    r, texto = cena(contrato, antigo, None, "--migrar")
    assert texto == novo and r["acrescentadas"] == []


def test_migrar_o_que_ja_esta_no_formato_atual_nao_reescreve(cena):
    base = LIVRO + '2026-07-01;despesa;"Casa";Vaso;1,00;pix\n'
    r, novo = cena("livro", base, {"acrescentar": [gasto()]}, "--migrar")
    assert novo.startswith(base) and "migrado" not in r
    assert "nenhuma mudanca" in cena("livro", base, None, "--migrar", erro=True)


def test_nota_nova_em_arquivo_sem_a_coluna_pede_migracao(cena):
    antigo = "data;mercado;produto;quantidade;unidade;valor_unitario;valor_total\n2026-07-01;M;P;1;un;1,00;1,00\n"
    item = {"data": "2026-07-15", "mercado": "M", "produto": "P", "valor_total": "1"}
    assert "--migrar" in cena("itens", antigo, {"acrescentar": [{**item, "nota": "2026-07-15-1"}]}, erro=True)
    r, novo = cena("itens", antigo, {"acrescentar": [item]})
    assert novo == antigo + "2026-07-15;M;P;;;;1,00\n"
    # No mesmo mercado e dia, sem identificador, as duas compras virariam uma.
    mesma = {"acrescentar": [{**item, "data": "2026-07-01", "mercado": "m"}]}
    assert "mesmo mercado" in cena("itens", antigo, mesma, erro=True)
    r, novo = cena("itens", antigo, {**mesma, "completar_nota": True})
    assert novo == antigo + "2026-07-01;m;P;;;;1,00\n"


# --- o que pede pergunta antes do ok --------------------------------------------------------------

def conferir(r):
    return [(c["motivo"].split(":")[0], c["parecidas"]) for c in r["conferir"]]


@pytest.mark.parametrize("dia, acha", [("2026-07-11", True), ("2026-07-12", True), ("2026-07-13", True),
                                       ("2026-07-10", False), ("2026-07-14", False)])
def test_mesmo_valor_no_dia_ou_no_vizinho_vira_pergunta(cena, dia, acha):
    r, _ = cena("livro", LIVRO + LUZ + TENIS, {"acrescentar": [gasto(data=dia, valor="800")]})
    assert conferir(r) == ([("mesmo valor em dia proximo", [TENIS.strip()])] if acha else [])


DA_NOTA = ("2026-07-12;despesa;Alimentação;Mercado M (nota 2026-07-12-1);50,00;pix\n"
           "2026-07-12;despesa;Limpeza;Mercado M (nota 2026-07-12-1);19,41;pix\n")


def test_gasto_ditado_antes_e_reconhecido_quando_a_nota_chega(cena):
    """R$ 69,41 ditado no dia e a nota de R$ 69,41 depois, em duas categorias: o livro ficava com o dobro."""
    ditado = "2026-07-11;despesa;Alimentação;Mercado;69,41;pix\n"
    r, _ = cena("livro", LIVRO + LUZ + ditado, {"acrescentar": DA_NOTA})
    assert conferir(r) == [("mesmo valor em dia proximo", [ditado.strip()])]
    assert r["conferir"][0]["linhas"] == DA_NOTA.strip().split("\n")
    r, _ = cena("livro", LIVRO + LUZ + DA_NOTA, {"acrescentar": DA_NOTA})
    assert conferir(r) == [("mesmo valor em dia proximo", DA_NOTA.strip().split("\n"))]


def test_nota_ja_lancada_por_categoria_e_reconhecida_pela_soma(cena):
    nota = DA_NOTA
    r, _ = cena("livro", LIVRO + LUZ + nota, {"acrescentar": [gasto(data="2026-07-12", descricao="Mercado", valor="69,41")]})
    assert conferir(r) == [("mesmo valor em dia proximo", nota.strip().split("\n"))]


def test_mesma_descricao_no_mes_vira_pergunta_mesmo_com_outro_valor(cena):
    r, _ = cena("livro", LIVRO + LUZ + TENIS, {"acrescentar": [gasto(data="2026-07-28", descricao="CONTA de luz", valor="213,40")]})
    assert conferir(r) == [("mesma descricao no mes", [LUZ.strip()])]


def test_mesma_linha_sai_uma_vez_so_no_motivo_mais_forte(cena):
    r, _ = cena("livro", LIVRO + LUZ, {"acrescentar": [gasto(data="2026-07-10", descricao="Conta de luz", valor="180")]})
    assert conferir(r) == [("mesmo valor em dia proximo", [LUZ.strip()])]


def test_receita_e_despesa_de_mesmo_valor_nao_se_confundem(cena):
    r, _ = cena("livro", LIVRO + TENIS, {"acrescentar": [gasto(tipo="receita", data="2026-07-12", descricao="Freela", valor="800")]})
    assert r["conferir"] == []


@pytest.mark.parametrize("campos, motivo", [
    ({"descricao": "Paguei a fatura", "valor": "1900"}, "fatura do cartao"),
    ({"descricao": "Nubank", "categoria": "Cartão de crédito"}, "fatura do cartao"),
    ({"tipo": "receita", "descricao": "Estorno do tênis"}, "estorno"),
    ({"tipo": "receita", "descricao": "Loja", "categoria": "Reembolsos"}, "estorno"),
    ({"tipo": "receita", "descricao": "Devolução da jaqueta"}, "estorno"),
])
def test_fatura_e_estorno_viram_pergunta_na_hora_de_gravar(cena, campos, motivo):
    r, _ = cena("livro", LIVRO + LUZ, {"acrescentar": [gasto(**campos)]})
    assert conferir(r) == [(motivo, [])]


def test_pagar_de_volta_o_que_se_deve_e_despesa_e_nao_estorno(cena):
    r, _ = cena("livro", LIVRO + LUZ, {"acrescentar": [gasto(descricao="Devolução do empréstimo")]})
    assert r["conferir"] == []


def test_aporte_e_resgate_no_livro_perguntam_o_ativo(cena):
    """So no livro, 2.000 aportados viravam 201% de rendimento na analise, sem aviso nenhum."""
    r, _ = cena("livro", LIVRO + LUZ, {"acrescentar": [
        gasto(categoria="investimento", descricao="Guardei no CDB", valor="2000"), gasto(),
        gasto(tipo="Receita", categoria="Investimentos", descricao="Tirei do CDB", valor="700"),
        gasto(tipo="receita", categoria="Rendimentos", descricao="Dividendo", valor="8")]})
    assert [(c["linhas"][0].split(";")[3], c["motivo"].split(":")[0]) for c in r["conferir"]] == [
        ("Guardei no CDB", "aporte"), ("Tirei do CDB", "resgate")]
    assert all("ativo" in c["motivo"] and "movimentos.csv" in c["motivo"] for c in r["conferir"])


def test_linha_que_sai_na_mesma_gravacao_nao_e_parecida(cena):
    """Trocar o gasto ditado pelas linhas da nota: a linha ditada esta saindo, nao ha o que perguntar."""
    r, _ = cena("livro", LIVRO + TENIS, {"remover": [{"de": {"descricao": "Tênis"}}], "acrescentar": [gasto(data="2026-07-12", valor="800")]})
    assert r["conferir"] == []


NOTA = "2026-07-12;Pão de Açúcar;Arroz;1;un;50,00;50,00;2026-07-12-1\n2026-07-12;Pão de Açúcar;Sabão;1;un;19,41;19,41;2026-07-12-1\n"


def test_nota_mandada_duas_vezes_e_apontada_antes_de_gravar(cena):
    """Com o final -2, a mesma nota passava sem aviso, e a pergunta vinha depois da gravacao."""
    outra = {"data": "2026-07-12", "mercado": "PAO DE ACUCAR", "produto": "X", "valor_total": "69.41", "nota": "2026-07-12-2"}
    r, _ = cena("itens", ITENS + NOTA, {"acrescentar": [outra]})
    assert conferir(r) == [("mesmo mercado, dia e total", ["nota 2026-07-12-1, R$ 69,41"])]
    r, _ = cena("itens", ITENS + NOTA, {"acrescentar": [outra, {**outra, "mercado": "Outro", "nota": "2026-07-12-3"}]})
    assert [c["linhas"] for c in r["conferir"]] == [r["acrescentadas"][:1]]
    for muda in ({"valor_total": "69.40"}, {"mercado": "Outro"}, {"data": "2026-07-13", "nota": "2026-07-13-1"}):
        r, _ = cena("itens", ITENS + NOTA, {"acrescentar": [{**outra, **muda}]})
        assert r["conferir"] == [], muda


def test_identificador_de_nota_ja_usado_so_entra_para_completar_a_nota(cena):
    """Duas compras com o mesmo identificador viram uma. O item esquecido e o unico caso legitimo."""
    item = {"data": "2026-07-12", "mercado": "pão de açúcar", "produto": "X", "valor_total": "1", "nota": "2026-07-12-1"}
    erro = cena("itens", ITENS + NOTA, {"acrescentar": [item]}, erro=True)
    assert "2026-07-12-1" in erro and "completar_nota" in erro
    r, _ = cena("itens", ITENS + NOTA, {"acrescentar": [item], "completar_nota": True})
    assert len(r["acrescentadas"]) == 1 and r["conferir"] == []
    for muda in ({"mercado": "Outro"}, {"nota": "2026-07-12-3"}):
        assert "nao achei" in cena("itens", ITENS + NOTA, {"acrescentar": [{**item, **muda}], "completar_nota": True}, erro=True)
    r, _ = cena("itens", ITENS + NOTA, {"acrescentar": [{**item, "valor_total": "69.41"}], "completar_nota": True})
    assert r["conferir"] == [], "completar ja diz que e a mesma nota"
    assert "completar_nota" in cena("livro", LIVRO + LUZ, {"acrescentar": [gasto()], "completar_nota": True}, erro=True)


def test_mudar_o_dia_do_item_sem_mudar_a_nota_para(cena):
    erro = cena("itens", ITENS + NOTA, {"trocar": [{"de": {"produto": "Arroz"}, "para": {"data": "2026-07-13"}}]}, erro=True)
    assert "2026-07-12-1" in erro


def test_movimento_igual_ja_registrado_vira_pergunta(cena):
    base = "data;ativo;operacao;valor;quantidade;observacao\n2026-07-10;CDB X;aporte;2000,00;;\n"
    novo = {"data": "2026-07-10", "ativo": "cdb x", "operacao": "aporte", "valor": "2000", "observacao": "pix"}
    r, _ = cena("movimentos", base, {"acrescentar": [novo]})
    assert conferir(r) == [("movimento igual ja registrado", ["2026-07-10;CDB X;aporte;2000,00;;"])]
    for muda in ({"valor": "2000,01"}, {"data": "2026-07-11"}, {"operacao": "resgate"}, {"ativo": "CDB Y"}):
        r, _ = cena("movimentos", base, {"acrescentar": [{**novo, **muda}]})
        assert r["conferir"] == [], muda


@pytest.fixture
def juntos(cena, tmp_path):
    """Dois JSONs na mesma gravacao, como a saida de um script e o que so a conversa sabe."""
    def juntos(contrato, atual, um, dois, **opcoes):
        (tmp_path / "dois.json").write_text(json.dumps(dois), encoding="utf-8")
        return cena(contrato, atual, um, "--mudancas", str(tmp_path / "dois.json"), **opcoes)
    return juntos


def test_gasto_ditado_e_a_nota_dele_no_mesmo_pedido_viram_pergunta(cena, juntos):
    """A linha nova so era comparada com o que ja estava no arquivo: os dois entravam, sem aviso."""
    ditado, nota = {"acrescentar": [gasto(data="2026-07-12", descricao="Mercado", valor="69,41")]}, {"acrescentar": DA_NOTA}
    for um, dois in ((ditado, nota), (nota, ditado)):
        r, _ = juntos("livro", LIVRO + LUZ, um, dois)
        assert len(r["acrescentadas"]) == 3 and [m for m, _ in conferir(r)] == ["mesmo valor em dia proximo"]
        duvida, = r["conferir"]
        assert [*duvida["parecidas"], *duvida["linhas"]] == r["acrescentadas"]
    # Num arquivo so, quem repetiu a linha quis as duas: sao duas passagens.
    r, _ = cena("livro", LIVRO + LUZ, {"acrescentar": [gasto(), gasto()]})
    assert len(r["acrescentadas"]) == 2 and r["conferir"] == []
    aporte = gasto(categoria="Investimentos", descricao="CDB", valor="2000")
    r, _ = juntos("livro", LIVRO + LUZ, {"acrescentar": [gasto()]}, {"acrescentar": [aporte]})
    assert [m for m, _ in conferir(r)] == ["aporte"], "pergunta que nao depende de outra linha sai uma vez so"


def test_dividir_o_pedido_em_dois_nao_esconde_o_que_ja_esta_no_livro(juntos):
    """A soma da nota gravada, ou a da que chega em duas partes, nao pode mudar por causa do outro JSON."""
    mercado = gasto(data="2026-07-12", descricao="Mercado", valor="69,41")
    esquecido = gasto(data="2026-07-12", descricao="Mercado M (nota 2026-07-12-1)", valor="10,00")
    r, _ = juntos("livro", LIVRO + LUZ + DA_NOTA, {"acrescentar": [esquecido]}, {"acrescentar": [mercado]})
    assert ("mesmo valor em dia proximo", DA_NOTA.strip().split("\n")) in conferir(r)
    ditado = "2026-07-12;despesa;Alimentação;Mercado;69,41;pix\n"
    um, dois = ({"acrescentar": linha} for linha in DA_NOTA.splitlines(keepends=True))
    r, _ = juntos("livro", LIVRO + LUZ + ditado, um, dois)
    assert ("mesmo valor em dia proximo", [ditado.strip()]) in conferir(r)


def test_duas_notas_e_dois_movimentos_do_mesmo_pedido_tambem_se_comparam(juntos):
    outra = {"data": "2026-07-12", "mercado": "PAO DE ACUCAR", "produto": "X", "valor_total": "69.41", "nota": "2026-07-12-2"}
    r, _ = juntos("itens", ITENS, {"acrescentar": NOTA}, {"acrescentar": [outra]})
    assert conferir(r) == [("mesmo mercado, dia e total", ["nota 2026-07-12-1, R$ 69,41"])]
    # Lidas em separado, as duas notas do dia saem com o final -1, e virariam uma compra so.
    erro = juntos("itens", ITENS, {"acrescentar": NOTA}, {"acrescentar": [{**outra, "mercado": "Outro", "nota": "2026-07-12-1"}]}, erro=True)
    assert "proximo numero do dia" in erro
    aporte = {"data": "2026-07-10", "ativo": "CDB X", "operacao": "aporte", "valor": "2000"}
    r, _ = juntos("movimentos", None, {"acrescentar": [aporte]}, {"acrescentar": [{**aporte, "observacao": "pix"}]})
    assert conferir(r) == [("movimento igual ja registrado", ["2026-07-10;CDB X;aporte;2000,00;;"])]


def test_mesma_saida_duas_vezes_no_pedido_para(juntos):
    for contrato, base, saida in (("itens", ITENS, {"linhas_csv": NOTA}), ("livro", LIVRO + LUZ, {"acrescentar": DA_NOTA}),
                                  ("livro", LIVRO + LUZ + LUZ, {"remover": [{"de": {"descricao": "Conta de luz"}}]})):
        assert "duas vezes" in juntos(contrato, base, saida, saida, erro=True)


@pytest.mark.parametrize("muda, acha", [
    ({}, True), ({"ativo": "cdb  x"}, True), ({"operacao": "Resgate"}, True),
    ({"operacao": "provento"}, False), ({"data": "2026-07-11"}, False), ({"ativo": "CDB Y"}, False),
])
def test_movimento_no_dia_de_um_print_pergunta_se_o_saldo_ja_o_trazia(cena, tmp_path, muda, acha):
    """Print de manha e aporte anotado a noite: sem a resposta, o rendimento do ativo fica sem calculo."""
    prints = tmp_path / "snapshots.csv"
    prints.write_text("data;ativo;saldo;inclui_movimentos_do_dia\n2026-07-10;CDB X;1010,00;sim\n2026-07-09;CDB X;1,00;\n")
    novo = {"data": "2026-07-10", "ativo": "CDB X", "operacao": "aporte", "valor": "2000", **muda}
    r, _ = cena("movimentos", None, {"acrescentar": [novo]}, "--snapshots", str(prints))
    assert [c["parecidas"] for c in r["conferir"]] == ([["2026-07-10;CDB X;1010,00;sim"]] if acha else [])
    assert all("inclui_movimentos_do_dia" in c["motivo"] for c in r["conferir"]) and "nao_conferido" not in r
    # Sem o arquivo, a saida diz que nao olhou. Provento nao mexe no saldo que a formula usa.
    r, _ = cena("movimentos", None, {"acrescentar": [novo]})
    assert r["conferir"] == [] and ("nao_conferido" in r) == (muda.get("operacao") != "provento")


def test_snapshots_so_servem_ao_contrato_dos_movimentos(cena, tmp_path):
    (tmp_path / "s.csv").write_text("data;ativo;saldo\n")
    erro = cena("livro", LIVRO + LUZ, {"acrescentar": [gasto()]}, "--snapshots", str(tmp_path / "s.csv"), erro=True)
    assert "--snapshots" in erro and "movimentos" in erro


@pytest.mark.parametrize("dita, gravada", [("Sim", "sim"), ("não", "nao"), ("nao", "nao"), ("", "")])
def test_resposta_do_print_vai_na_linha_que_ja_existe(cena, dita, gravada):
    base = "data;ativo;saldo;inclui_movimentos_do_dia\n2026-07-10;CDB X;1010,00;x\n"
    troca = {"trocar": [{"de": {"data": "2026-07-10", "ativo": "cdb x"}, "para": {"inclui_movimentos_do_dia": dita}}]}
    _, novo = cena("snapshots", base, troca)
    assert novo.splitlines()[1] == f"2026-07-10;CDB X;1010,00;{gravada}"
    troca["trocar"][0]["para"] = {"inclui_movimentos_do_dia": "talvez"}
    assert "sim, nao" in cena("snapshots", base, troca, erro=True)


# --- comparar -------------------------------------------------------------------------------------

def comparar(tmp_path, a, b):
    for nome, texto in (("a.csv", a), ("b.csv", b)):
        (tmp_path / nome).write_bytes(texto if isinstance(texto, bytes) else texto.encode())
    return rodar("gravacao.py", "comparar", "--esperado", str(tmp_path / "a.csv"), "--relido", str(tmp_path / "b.csv"))


@pytest.mark.parametrize("b", [
    LIVRO + LUZ, "\ufeff" + LIVRO + LUZ, (LIVRO + LUZ).replace("\n", "\r\n"), (LIVRO + LUZ).rstrip("\n"),
    LIVRO + LUZ.replace("Conta de luz", '"Conta de luz"'), LIVRO + LUZ + "\n",
])
def test_bom_fim_de_linha_e_aspas_a_toa_nao_sao_diferenca(tmp_path, b):
    assert comparar(tmp_path, LIVRO + LUZ, b) == {"iguais": True, "linhas_esperado": 1, "linhas_relido": 1}


def test_diferenca_mostra_o_que_ha_so_em_cada_lado(tmp_path):
    r = comparar(tmp_path, LIVRO + LUZ + TENIS, LIVRO + LUZ + LUZ)
    assert r["iguais"] is False and r["cabecalho_igual"] is True
    assert r["so_no_esperado"] == [TENIS.strip()] and r["so_no_relido"] == [LUZ.strip()]
    assert "motivo" not in r


def test_ordem_e_cabecalho_tambem_contam(tmp_path):
    r = comparar(tmp_path, LIVRO + LUZ + TENIS, LIVRO + TENIS + LUZ)
    assert r["iguais"] is False and r["so_no_esperado"] == r["so_no_relido"] == []
    assert "ordem" in r["motivo"]
    r = comparar(tmp_path, LIVRO + LUZ, LIVRO.replace("valor;metodo", "metodo;valor") + LUZ)
    assert r["iguais"] is False and r["cabecalho_igual"] is False


def test_espaco_dentro_do_campo_e_diferenca(tmp_path):
    assert comparar(tmp_path, LIVRO + LUZ, LIVRO + LUZ.replace(";pix", "; pix"))["iguais"] is False


def test_dois_arquivos_vazios_nao_sao_copia_conferida(tmp_path):
    (tmp_path / "v.csv").write_text("", encoding="utf-8")
    (tmp_path / "l.csv").write_text(LIVRO + LUZ, encoding="utf-8")
    for a, b in (("v", "v"), ("v", "l"), ("l", "v")):
        assert "vazio" in falhar("gravacao.py", "comparar", "--esperado", str(tmp_path / f"{a}.csv"), "--relido", str(tmp_path / f"{b}.csv"))
    assert "nao encontrado" in falhar("gravacao.py", "comparar", "--esperado", str(tmp_path / "x.csv"), "--relido", str(tmp_path / "l.csv"))


def test_copia_que_virou_planilha_nao_passa_por_igual(tmp_path):
    assert comparar(tmp_path, LIVRO + LUZ, (LIVRO + LUZ).replace(",", ".").replace(";", ","))["iguais"] is False


# --- ida e volta com um ano de livro ----------------------------------------------------------------

def test_golden_de_uma_gravacao_com_tudo(cena):
    from test_golden_orcamento_mercado import conferir as golden
    base = (Path(__file__).parent / "golden" / "livro.csv").read_text(encoding="utf-8")
    r, novo = cena("livro", base, {
        "acrescentar": [gasto(data="2026-06-20", descricao="Fatura do cartão", categoria="Cartão", valor="352.90")],
        "trocar": [{"de": {"descricao": "Conta de luz"}, "para": {"valor": "213,40"}}],
        "estornar": [{"de": {"descricao": "Gasolina"}, "valor": "50"}],
    })
    r["saida"]["caminho"] = "novo.csv"
    golden("gravacao_montar", r)
