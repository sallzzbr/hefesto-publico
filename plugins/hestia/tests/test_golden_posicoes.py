"""Golden tests da atualizacao de posicoes (skill `investimentos`, Fluxo 2).

Mesmo desenho dos outros goldens: congela a saida INTEIRA, e o `conferir()` FALHA na primeira
execucao ao criar o esperado. Atualizacao intencional exige `--golden-overwrite`.

O que esta em jogo aqui e diferente das analises: e a tela de CONFIRMACAO de uma escrita. O
usuario ve o antes/depois e aprova reescrever `carteira.csv` e apendar em `snapshots.csv` — um
percentual errado ali e um update ruim aprovado com numero bonito. E o `snapshots.csv` e
exatamente o que o `rendimento.py` le depois para separar aporte de rendimento, entao um
snapshot a mais ou a menos aqui envenena aquela conta tambem.

A fixture cobre os tres casos do Fluxo 2 de uma vez: quatro posicoes confirmadas pelo print
(uma subindo, uma caindo, uma saindo do zero, uma de bolsa com quantidade nova), uma ausente do
print e uma nova no print.
"""

from __future__ import annotations

import json
import sys
from decimal import Decimal
from pathlib import Path

import pytest

from executar import falhar, rodar  # noqa: E402

AQUI = Path(__file__).resolve().parent
GOLDEN = AQUI / "golden"

SOBRESCREVER = "--golden-overwrite" in sys.argv

CARTEIRA = str(GOLDEN / "carteira.csv")
LIDAS = str(GOLDEN / "posicoes_lidas.csv")
DATA = "2026-06-30"


def conferir(nome: str, obtido: dict) -> None:
    caminho = GOLDEN / f"{nome}.golden.json"
    serializado = json.dumps(obtido, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if SOBRESCREVER or not caminho.exists():
        caminho.write_text(serializado, encoding="utf-8")
        if not SOBRESCREVER:
            pytest.fail(f"golden {caminho.name} nao existia e foi CRIADO. Revise e rode de novo.")
        return
    assert serializado == caminho.read_text(encoding="utf-8"), (
        f"saida divergiu de {caminho.name}. Intencional? revise o diff e use --golden-overwrite."
    )


def atualizar(*extra: str) -> dict:
    return rodar("posicoes.py", "--carteira", CARTEIRA, "--print", LIDAS, "--data", DATA, "--snapshots",
                 str(GOLDEN / "snapshots.csv"), "--movimentos", str(GOLDEN / "movimentos.csv"), *extra)


def por_ativo(r: dict) -> dict:
    return {a["ativo"]: a for a in r["atualizadas"]}


# --- golden ---------------------------------------------------------------------------------

def test_golden_posicoes():
    conferir("posicoes", atualizar())


# --- a conta que a skill pede: antes/depois em BRL e % ----------------------------------------

def test_variacao_em_brl_e_pct_por_ativo():
    """A skill: "mostre antes/depois (saldo antigo → novo, com a variacao em BRL e %)".

    CDB 1000 -> 1100 = +100 (+10%). ETF SINTETICO B 2000 -> 1800 = -200 (-10%).
    Titulo 3000 -> 3300 = +300 (+10%).
    """
    a = por_ativo(atualizar())
    assert (a["CDB Sintetico A"]["variacao"],
            a["CDB Sintetico A"]["variacao_pct"]) == ("100.00", "10.00")
    assert (a["ETF SINTETICO B"]["variacao"], a["ETF SINTETICO B"]["variacao_pct"]) == ("-200.00", "-10.00")
    assert (a["Titulo Sintetico C"]["variacao"],
            a["Titulo Sintetico C"]["variacao_pct"]) == ("300.00", "10.00")


def test_percentual_e_sobre_o_saldo_ANTERIOR():
    """Dividir pelo saldo NOVO daria -200/1800 = -11,11% em vez de -10%.
    A base correta é o saldo anterior."""
    ivvb = por_ativo(atualizar())["ETF SINTETICO B"]
    assert ivvb["saldo_antes"] == "2000.00" and ivvb["saldo_depois"] == "1800.00"
    assert ivvb["variacao_pct"] == "-10.00" != "-11.11"


def test_saldo_anterior_zero_nao_divide_por_zero():
    """Mesmo tratamento da taxa de poupanca do `resumo_mes.py`: 0% afirmaria "nao mudou" sobre
    uma posicao que saiu do zero, o que e falso. Devolve null com motivo."""
    fundo = por_ativo(atualizar())["Fundo Sintetico D"]
    assert fundo["saldo_antes"] == "0.00" and fundo["variacao"] == "500.00"
    assert fundo["variacao_pct"] is None
    assert "saiu do zero" in fundo["variacao_pct_motivo"]


def test_patrimonio_e_a_variacao_confirmada_batem_com_a_conta_a_mao():
    """Antes 10000. Depois 11300. Confirmadas: 6000 -> 6700, +700 (+11,67%). O ativo novo tem saldo 600."""
    r = atualizar()
    assert r["patrimonio_antes"] == "10000.00"
    assert r["patrimonio_depois"] == "11300.00"
    assert r["patrimonio_variacao"] == "1300.00"
    c = r["variacao_das_posicoes_confirmadas"]
    assert (c["saldo_antes"], c["saldo_depois"]) == ("6000.00", "6700.00")
    assert (c["variacao"], c["variacao_pct"], c["posicoes"]) == ("700.00", "11.67", 4)


# --- ausente do print: "NUNCA remova sozinho" --------------------------------------------------

def test_ausente_do_print_fica_na_carteira_com_saldo_E_data_antigos():
    """A skill: "NUNCA remova sozinho". Manter o saldo e obvio; manter a DATA e o ponto fino —
    bumpar `atualizado_em` afirmaria que a posicao foi conferida neste print, e ela nao foi."""
    r = atualizar()
    assert [x["ativo"] for x in r["ausentes_do_print"]] == ["LCI Sintetica E"]
    lci = next(l for l in r["carteira_proposta"] if l["ativo"] == "LCI Sintetica E")
    assert Decimal(lci["saldo"]) == Decimal("4000.00")   # valor intacto
    assert lci["atualizado_em"] == "2026-03-31" != DATA


def test_carteira_proposta_sai_toda_no_MESMO_formato_de_numero():
    """A linha intacta vem de `dict(atual)`, ou seja, do texto CRU do CSV — com vírgula decimal,
    enquanto as atualizadas passam pelo `dinheiro()` e saem com ponto. Duas linhas em formatos
    diferentes no MESMO array que a skill vai gravar é sujeira que ninguém revisa, e uma
    planilha em pt-BR lê '3000.00' e '3000,00' como números diferentes por três ordens de
    grandeza. Este teste existe porque o golden saiu com a mistura na primeira execução.
    """
    r = atualizar()
    saldos = [l["saldo"] for l in r["carteira_proposta"]]
    assert all("," not in s for s in saldos), saldos
    assert all(len(s.split(".")[1]) == 2 for s in saldos), saldos


def test_ausente_do_print_nao_ganha_snapshot():
    """Consequencia direta da data nao avancar, e a que protege outro script: um snapshot com o
    saldo velho na data de hoje faria o `rendimento.py` calcular variacao zero e reportar
    "estavel" onde a verdade e "nao sei"."""
    r = atualizar()
    assert "LCI Sintetica E" not in {s["ativo"] for s in r["snapshots_propostos"]}
    assert len(r["snapshots_propostos"]) == len(r["atualizadas"]) == 4
    assert {s["data"] for s in r["snapshots_propostos"]} == {DATA}


# --- novo no print: propor cadastrar, nao inventar ---------------------------------------------

def test_novo_no_print_fica_fora_da_carteira_proposta_com_os_campos_que_faltam():
    """A skill manda PROPOR CADASTRAR (classe, instituicao, indexador/vencimento). Nada disso
    esta no print — montar a linha com `classe` chutada gravaria dado inventado."""
    r = atualizar()
    assert [n["ativo"] for n in r["novos_no_print"]] == ["Fundo Sintetico F"]
    novo = r["novos_no_print"][0]
    assert novo["saldo"] == "600.00"
    assert novo["falta_cadastrar"] == ["classe", "instituicao", "indexador", "vencimento"]
    assert "Fundo Sintetico F" not in {l["ativo"] for l in r["carteira_proposta"]}
    assert "Fundo Sintetico F" not in {s["ativo"] for s in r["snapshots_propostos"]}


# --- quantidade: bandeira, nao conta nova ------------------------------------------------------

def test_quantidade_que_muda_e_sinalizada_porque_mistura_aporte_com_rendimento():
    """ETF SINTETICO B vai de 20 para 24 cotas: parte do +23,46% e compra do usuario, nao mercado. O
    script sinaliza; separar os dois exige `movimentos.csv`, que e o `rendimento.py`."""
    a = por_ativo(atualizar())
    assert a["ETF SINTETICO B"]["quantidade_antes"] == "10"
    assert a["ETF SINTETICO B"]["quantidade_depois"] == "12"
    assert a["ETF SINTETICO B"]["quantidade_mudou"] is True
    # Renda fixa nao tem quantidade: o campo nem aparece, em vez de vir zero ou False.
    assert "quantidade_mudou" not in a["CDB Sintetico A"]


def test_quantidade_nova_entra_na_carteira_proposta():
    ivvb = next(l for l in atualizar()["carteira_proposta"] if l["ativo"] == "ETF SINTETICO B")
    assert ivvb["quantidade"] == "12" and ivvb["saldo"] == "1800.00"
    assert ivvb["atualizado_em"] == DATA
    # Os campos que o print nao traz seguem intactos, vindos da carteira.
    assert ivvb["classe"] == "bolsa" and ivvb["instituicao"] == "Instituicao Sintetica"


# --- invariantes -------------------------------------------------------------------------------

def test_nenhuma_posicao_desaparece_da_carteira_proposta():
    """Invariante que assert por ativo nao pega: uma linha perdida entre a leitura e a proposta
    sumiria da carteira na reescrita, e o patrimonio cairia sem ninguem ter resgatado nada."""
    r = atualizar()
    import csv
    with open(CARTEIRA, encoding="utf-8") as f:
        originais = {l["ativo"] for l in csv.DictReader(f, delimiter=";")}
    assert {l["ativo"] for l in r["carteira_proposta"]} == originais
    assert len(r["carteira_proposta"]) == len(originais) == 5


def test_carteira_proposta_mais_novos_fecha_com_o_patrimonio_depois():
    """O que vai ser GRAVADO tem que fechar com o total anunciado."""
    r = atualizar()
    soma = sum(Decimal(l["saldo"]) for l in r["carteira_proposta"])
    novos = sum(Decimal(n["saldo"]) for n in r["novos_no_print"])
    assert soma + novos == Decimal(r["patrimonio_depois"])


def test_variacao_confirmada_mais_novos_fecha_com_a_variacao_do_patrimonio():
    """Decomposicao do 5.260: 3.060 mexeram de fato, 2.200 sao ativo novo que apareceu, e o
    ausente contribui 0 porque nao foi tocado."""
    r = atualizar()
    confirmada = Decimal(r["variacao_das_posicoes_confirmadas"]["variacao"])
    novos = sum(Decimal(n["saldo"]) for n in r["novos_no_print"])
    assert confirmada + novos == Decimal(r["patrimonio_variacao"])


def test_soma_dos_snapshots_bate_com_os_saldos_confirmados():
    r = atualizar()
    por_snap = {s["ativo"]: Decimal(s["saldo"]) for s in r["snapshots_propostos"]}
    for ficha in r["atualizadas"]:
        assert por_snap[ficha["ativo"]] == Decimal(ficha["saldo_depois"])


def test_a_mistura_do_patrimonio_depois_e_declarada():
    """`patrimonio_depois` soma conferido com nao conferido (o ausente entra pelo saldo antigo).
    Isso e simplificacao, e simplificacao nao declarada e mentira."""
    r = atualizar()
    assert any("ausentes do print pelo saldo ANTIGO" in s for s in r["simplificacoes"])
    assert any("variacao_das_posicoes_confirmadas" in s for s in r["simplificacoes"])


# --- recusas -----------------------------------------------------------------------------------

def test_ativo_repetido_na_carteira_recusa(tmp_path):
    """Contrato: `ativo` e nome unico. Repetido infla o patrimonio somando a mesma posicao."""
    c = tmp_path / "c.csv"
    c.write_text("ativo;classe;saldo;atualizado_em\n"
                 "ETF SINTETICO B;bolsa;5200,00;2026-03-31\n"
                 "ETF SINTETICO B;bolsa;3000,00;2026-03-31\n", encoding="utf-8")
    erro = falhar("posicoes.py", "--carteira", str(c), "--print", LIDAS, "--data", DATA)
    assert "aparece duas vezes" in erro and "inflaria o patrimonio" in erro


def test_ativo_repetido_no_print_recusa(tmp_path):
    """Dois saldos para o mesmo ativo: qual vale? Escolher exigiria adivinhar."""
    pr = tmp_path / "p.csv"
    pr.write_text("ativo;saldo\nETF SINTETICO B;6420,00\nETF SINTETICO B;6500,00\n", encoding="utf-8")
    erro = falhar("posicoes.py", "--carteira", CARTEIRA, "--print", str(pr), "--data", DATA)
    assert "aparece duas vezes" in erro


def test_ativo_sem_nome_recusa(tmp_path):
    pr = tmp_path / "p.csv"
    pr.write_text("ativo;saldo\n;6420,00\n", encoding="utf-8")
    erro = falhar("posicoes.py", "--carteira", CARTEIRA, "--print", str(pr), "--data", DATA)
    assert "linha sem `ativo`" in erro


def test_data_malformada_recusa():
    """A data vira `atualizado_em` e a data do snapshot: errada, desalinha a serie que o
    rendimento.py le."""
    erro = falhar("posicoes.py", "--carteira", CARTEIRA, "--print", LIDAS, "--data", "30/06/2026")
    assert "nao esta em AAAA-MM-DD" in erro


def test_saldo_com_tres_casas_recusa(tmp_path):
    """Saldo de extrato tem centavo exato, e ele vai ser GRAVADO: arredondar em silencio faria o
    patrimonio divergir da soma das linhas gravadas."""
    pr = tmp_path / "p.csv"
    pr.write_text("ativo;saldo\nETF SINTETICO B;6420,005\n", encoding="utf-8")
    erro = falhar("posicoes.py", "--carteira", CARTEIRA, "--print", str(pr), "--data", DATA)
    assert "mais de 2 casas decimais" in erro
    assert "divergir da soma das linhas gravadas" in erro


@pytest.mark.parametrize("onde", ["carteira", "print"])
def test_saldo_negativo_recusa(tmp_path, onde):
    """O saldo lido vira snapshot. Negativo, ele pararia o `rendimento.py` depois de gravado."""
    arq = tmp_path / "a.csv"
    arq.write_text("ativo;saldo\nETF SINTETICO B;-6420,00\n", encoding="utf-8")
    carteira, lidas = (str(arq), LIDAS) if onde == "carteira" else (CARTEIRA, str(arq))
    erro = falhar("posicoes.py", "--carteira", carteira, "--print", lidas, "--data", DATA)
    assert "linha 2, saldo" in erro and "negativo" in erro


# --- a mesma posicao com outra grafia (hestia-6) -----------------------------------------------

def arquivo(caminho, *linhas):
    caminho.write_text("\n".join(linhas) + "\n", encoding="utf-8")
    return str(caminho)


def test_print_com_outra_grafia_atualiza_a_posicao_que_ja_existe(tmp_path):
    """'ivvb11' no print entrava como ativo novo ao lado do 'IVVB11', e o patrimonio inflava."""
    cart = arquivo(tmp_path / "c", "ativo;classe;saldo;atualizado_em", "IVVB11;bolsa;4000,00;2026-05-31",
                   "Título Público;renda-fixa;10000,00;2026-05-31")
    lidas = arquivo(tmp_path / "p", "ativo;saldo", "ivvb11;4150,00", "TITULO  PUBLICO;10000,00")
    r = rodar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", DATA)
    assert r["patrimonio_depois"] == "14150.00"
    assert r["novos_no_print"] == [] and r["ausentes_do_print"] == []
    assert [s["ativo"] for s in r["snapshots_propostos"]] == ["IVVB11", "Título Público"]
    assert r["grafias_unidas"] == [{"ativo": "IVVB11", "grafias": ["IVVB11", "ivvb11"]},
                                   {"ativo": "Título Público", "grafias": ["TITULO  PUBLICO", "Título Público"]}]
    assert "grafias_unidas" not in atualizar()


@pytest.mark.parametrize("onde", ["carteira", "print"])
def test_mesmo_ativo_em_duas_grafias_no_mesmo_arquivo_recusa(tmp_path, onde):
    arq = arquivo(tmp_path / "a", "ativo;saldo", "ETF SINTETICO B;10,00", "etf sintetico b;20,00")
    carteira, lidas = (arq, LIDAS) if onde == "carteira" else (CARTEIRA, arq)
    erro = falhar("posicoes.py", "--carteira", carteira, "--print", lidas, "--data", DATA)
    assert "aparece duas vezes" in erro and "'etf sintetico b'" in erro


# --- print antigo (hestia-10) ------------------------------------------------------------------

def test_print_mais_antigo_que_a_carteira_so_propoe_snapshot(tmp_path):
    """Mandar por engano o print de 30/06 depois de atualizar em 20/07 propunha voltar o saldo e a
    data, como se a posicao tivesse caido 700,00."""
    cart = arquivo(tmp_path / "c", "ativo;classe;saldo;atualizado_em", "CDB A;renda-fixa;5700,00;2026-07-20",
                   "ETF B;bolsa;1000,00;2026-05-31", "FII C;bolsa;300,00;")
    lidas = arquivo(tmp_path / "p", "ativo;saldo", "CDB A;5000,00", "ETF B;1100,00", "FII C;310,00")
    r = rodar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", "2026-06-30")
    velha, = r["print_mais_antigo_que_a_carteira"]
    assert (velha["ativo"], velha["saldo_na_carteira"], velha["atualizado_em"], velha["saldo_no_print"]) == (
        "CDB A", "5700.00", "2026-07-20", "5000.00")
    assert "NAO muda" in velha["motivo"]
    linhas = {l["ativo"]: (l["saldo"], l["atualizado_em"]) for l in r["carteira_proposta"]}
    assert linhas == {"CDB A": ("5700.00", "2026-07-20"), "ETF B": ("1100.00", "2026-06-30"), "FII C": ("310.00", "2026-06-30")}
    assert [a["ativo"] for a in r["atualizadas"]] == ["ETF B", "FII C"]
    assert (r["patrimonio_antes"], r["patrimonio_depois"], r["patrimonio_variacao"]) == ("7000.00", "7110.00", "110.00")
    assert r["variacao_das_posicoes_confirmadas"]["variacao"] == "110.00"
    assert {s["ativo"]: s["saldo"] for s in r["snapshots_propostos"]} == {
        "CDB A": "5000.00", "ETF B": "1100.00", "FII C": "310.00"}
    aviso, = r["avisos"]
    assert "2026-06-30" in aviso and "CDB A" in aviso


def test_ativo_novo_em_print_antigo_avisa_que_pode_ja_ter_saido(tmp_path):
    """So com ativo fora da carteira nao havia aviso de data, e o patrimonio ia de 100,00 a 5.100,00."""
    carteira, lido = tmp_path / "c.csv", tmp_path / "p.csv"
    carteira.write_text("ativo;classe;saldo;atualizado_em\nA;bolsa;100;2026-07-20\nB;bolsa;1;\nC;bolsa;1;2026-05-31\n",
                        encoding="utf-8")
    lido.write_text("ativo;saldo\nCDB;5000\n", encoding="utf-8")
    args = ("posicoes.py", "--carteira", str(carteira), "--print", str(lido), "--data")
    aviso, = rodar(*args, "2026-06-30")["avisos"]
    assert "2026-06-30" in aviso and "2026-07-20" in aviso and "CDB" in aviso
    for data in ("2026-07-20", "2026-07-21"):
        assert "avisos" not in rodar(*args, data)


def test_ativo_novo_traz_o_primeiro_snapshot_dele(tmp_path):
    """Cadastrado sem snapshot, ele deixava a data do proprio print sem total na evolucao."""
    carteira, lido = tmp_path / "c.csv", tmp_path / "p.csv"
    carteira.write_text("ativo;classe;saldo\nA;bolsa;100\n", encoding="utf-8")
    lido.write_text("ativo;saldo\nA;110\nFII N;500\n", encoding="utf-8")
    r = rodar("posicoes.py", "--carteira", str(carteira), "--print", str(lido), "--data", "2026-07-31")
    assert r["novos_no_print"][0]["snapshot_se_cadastrar"] == {"data": "2026-07-31", "ativo": "FII N", "saldo": "500.00"}
    assert [s["ativo"] for s in r["snapshots_propostos"]] == ["A"]


# --- a saida entra na gravacao sem ninguem redigitar saldo (hestia-17) ---------------------------

def gravar(tmp_path, r: dict, contrato: str, base: str, *mais) -> tuple[dict, str]:
    pedido, novo = tmp_path / "posicoes.json", tmp_path / f"{contrato}-novo.csv"
    pedido.write_text(json.dumps(r), encoding="utf-8")
    saida = rodar("gravacao.py", "montar", "--contrato", contrato, "--atual", base,
                  "--mudancas", str(pedido), *mais, "--saida", str(novo))
    return saida, novo.read_text(encoding="utf-8")


def test_saida_do_print_grava_so_as_linhas_conferidas(tmp_path):
    """O saldo saia daqui com ponto e chegava ao CSV copiado a mao, com a virgula por conta do modelo."""
    r = atualizar()
    feito, novo = gravar(tmp_path, r, "carteira", CARTEIRA)
    antes = Path(CARTEIRA).read_text(encoding="utf-8")
    assert novo == (antes.replace(";;1000,00;2026-03-31", ";;1100,00;2026-06-30")
                    .replace(";10;2000,00;2026-03-31", ";12;1800,00;2026-06-30")
                    .replace(";;3000,00;2026-03-31", ";;3300,00;2026-06-30")
                    .replace(";;0,00;2026-03-31", ";;500,00;2026-06-30"))
    assert len(feito["trocadas"]) == 4 and "LCI Sintetica E;renda-fixa;Instituicao Sintetica;90% CDI;2026-12-01;;4000,00;2026-03-31" in novo
    base = arquivo(tmp_path / "s", "data;ativo;saldo", "2026-03-31;CDB Sintetico A;1000,00")
    feito, _ = gravar(tmp_path, r, "snapshots", base)
    assert feito["acrescentadas"] == ["2026-06-30;CDB Sintetico A;1100,00", "2026-06-30;ETF SINTETICO B;1800,00",
                                      "2026-06-30;Fundo Sintetico D;500,00", "2026-06-30;Titulo Sintetico C;3300,00"]


def test_print_antigo_so_tem_mudanca_para_os_snapshots(tmp_path):
    cart = arquivo(tmp_path / "c", "ativo;classe;instituicao;indexador;vencimento;quantidade;saldo;atualizado_em",
                   "CDB A;renda-fixa;;;;;5700,00;2026-07-20")
    lidas = arquivo(tmp_path / "p", "ativo;saldo", "CDB A;5000,00")
    r = rodar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", "2026-06-30")
    assert r["mudancas"] == {"snapshots": {"acrescentar": [{"data": "2026-06-30", "ativo": "CDB A", "saldo": "5000.00"}]}}
    lidas = arquivo(tmp_path / "p", "ativo;saldo", "FII N;500,00")
    r = rodar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", "2026-07-31")
    assert r["mudancas"] == {}, "ativo novo so entra depois que o usuario aceita cadastrar"


def test_print_do_mesmo_dia_atualiza_e_data_malformada_na_carteira_para(tmp_path):
    lidas = arquivo(tmp_path / "p", "ativo;saldo", "A;11")
    cart = arquivo(tmp_path / "c", "ativo;saldo;atualizado_em", f"A;10;{DATA}")
    r = rodar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", DATA)
    assert r["atualizadas"][0]["variacao"] == "1.00" and "print_mais_antigo_que_a_carteira" not in r
    cart = arquivo(tmp_path / "c", "ativo;saldo;atualizado_em", "A;10;30/06/2026")
    erro = falhar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", DATA)
    assert "atualizado_em (A)" in erro and "AAAA-MM-DD" in erro


@pytest.mark.parametrize("data_torta, lida", [
    ("20/07/2026", "FII;500"),    # fora do print, a linha passava calada e a data torta era regravada
    ("31/01/2026", "NOVO;500"),   # e, com ativo novo, virava "a carteira foi atualizada em 31/01/2026"
])
def test_data_torta_na_carteira_para_mesmo_no_ativo_que_nao_veio_no_print(tmp_path, data_torta, lida):
    cart = arquivo(tmp_path / "c", "ativo;saldo;atualizado_em", "FII;10;2026-07-20", f"CDB;10;{data_torta}")
    erro = falhar("posicoes.py", "--carteira", cart, "--print", arquivo(tmp_path / "p", "ativo;saldo", lida), "--data", "2026-07-31")
    assert "atualizado_em (CDB)" in erro and data_torta in erro and "AAAA-MM-DD" in erro


# --- aporte no dia do print e segundo print no mesmo dia (hestia-22) -------------------------------

CARTEIRA_X = ("ativo;classe;instituicao;indexador;vencimento;quantidade;saldo;atualizado_em",
              "CDB X;renda-fixa;;;;;1000,00;2026-06-10", "ETF;bolsa;;;;10;500,00;2026-06-10")
HOJE = "2026-07-10"


@pytest.fixture
def mandar(tmp_path):
    def rodar_(lidas, *extra, snapshots=(), movimentos=(), carteira=CARTEIRA_X, cabecalho="data;ativo;saldo", print_="ativo;saldo"):
        args = ["posicoes.py", "--carteira", arquivo(tmp_path / "c", *carteira), "--print",
                arquivo(tmp_path / "p", print_, *lidas), "--data", HOJE,
                "--snapshots", arquivo(tmp_path / "s", cabecalho, "2026-06-10;CDB X;1000,00" + ";" * (cabecalho.count(";") - 2), *snapshots),
                "--movimentos", arquivo(tmp_path / "m", "data;ativo;operacao;valor;quantidade;observacao",
                                        "2026-06-10;ETF;aporte;500,00;;", *movimentos)]
        return rodar(*args, *extra)
    return rodar_


def test_aporte_no_dia_do_print_vira_pergunta_e_a_resposta_vai_no_snapshot(mandar):
    """Sem a resposta, o rendimento do ativo ficava sem calculo para sempre, e ninguem avisava ao gravar."""
    aporte = [f"{HOJE};cdb x;aporte;2000,00;;", f"{HOJE};ETF;provento;5,00;;", "2026-07-09;ETF;aporte;50,00;;"]
    r = mandar(["CDB X;3010,00", "ETF;560,00"], movimentos=aporte)
    pergunta, = r["perguntas"]
    assert pergunta["ativo"] == "CDB X" and "aporte de 2000.00" in pergunta["pergunta"]
    assert "--inclui" in pergunta["como_responder"] and "--nao-inclui" in pergunta["como_responder"]
    assert all("inclui_movimentos_do_dia" not in s for s in r["snapshots_propostos"])
    for opcao, resposta in (("--inclui", "sim"), ("--nao-inclui", "nao")):
        r = mandar(["CDB X;3010,00", "ETF;560,00"], opcao, "CDB x", movimentos=aporte)
        assert "perguntas" not in r
        assert r["mudancas"]["snapshots"]["acrescentar"] == [
            {"data": HOJE, "ativo": "CDB X", "saldo": "3010.00", "inclui_movimentos_do_dia": resposta},
            {"data": HOJE, "ativo": "ETF", "saldo": "560.00"}]


def test_mais_de_um_movimento_no_dia_vai_na_mesma_pergunta_inclusive_de_ativo_novo(mandar):
    r = mandar(["FII N;700,00"], movimentos=[f"{HOJE};FII N;aporte;900,00;;", f"{HOJE};FII N;resgate;200,00;;"])
    pergunta, = r["perguntas"]
    assert "aporte de 900.00 e resgate de 200.00" in pergunta["pergunta"]
    r = mandar(["FII N;700,00"], "--inclui", "FII N", movimentos=[f"{HOJE};FII N;aporte;900,00;;"])
    assert r["novos_no_print"][0]["snapshot_se_cadastrar"]["inclui_movimentos_do_dia"] == "sim"


def test_segundo_print_no_mesmo_dia_oferece_a_troca(mandar):
    """O segundo snapshot do dia tirava o ativo da conta: `snapshots repetidos do ativo na mesma data`."""
    r = mandar(["CDB X;1020,00", "ETF;510,00"], snapshots=[f"{HOJE};cdb x;1010,00"])
    pergunta, = r["perguntas"]
    assert pergunta["ativo"] == "CDB X" and "1010.00" in pergunta["pergunta"] and "1020.00" in pergunta["pergunta"]
    assert r["mudancas"]["snapshots"] == {
        "acrescentar": [{"data": HOJE, "ativo": "ETF", "saldo": "510.00"}],
        "trocar": [{"de": {"data": HOJE, "ativo": "CDB X", "saldo": "1010.00"},
                    "para": {"saldo": "1020.00", "inclui_movimentos_do_dia": ""}}]}


def test_mesmo_print_duas_vezes_nao_tem_o_que_gravar(mandar):
    carteira = (CARTEIRA_X[0], f"CDB X;renda-fixa;;;;;1010,00;{HOJE}")
    r = mandar(["CDB X;1010,00"], snapshots=[f"{HOJE};CDB X;1010"], carteira=carteira)
    assert r["mudancas"] == {} and "perguntas" not in r


@pytest.mark.parametrize("linha, para", [
    ("CDB X;renda-fixa;;;;;1010,00;2026-07-09", {"saldo": "1010.00", "atualizado_em": HOJE}),
    (f"CDB X;bolsa;;;;10;1010,00;{HOJE}", {"saldo": "1010.00", "atualizado_em": HOJE, "quantidade": "12"}),
])
def test_mesmo_saldo_com_outra_data_ou_quantidade_ainda_atualiza_a_carteira(mandar, linha, para):
    r = mandar(["CDB X;1010,00;12"] if "quantidade" in para else ["CDB X;1010,00"], carteira=(CARTEIRA_X[0], linha),
               print_="ativo;saldo;quantidade" if "quantidade" in para else "ativo;saldo")
    assert r["mudancas"]["carteira"]["trocar"] == [{"de": {"ativo": "CDB X"}, "para": para}]


def test_aporte_anotado_depois_do_print_ganha_a_resposta_sem_repetir_a_linha(mandar):
    """Print de manha, aporte a tarde, e o mesmo print de novo: so falta a resposta."""
    cena = {"snapshots": [f"{HOJE};CDB X;1010,00;"], "movimentos": [f"{HOJE};CDB X;aporte;2000,00;;"],
            "carteira": (CARTEIRA_X[0], f"CDB X;renda-fixa;;;;;1010,00;{HOJE}"),
            "cabecalho": "data;ativo;saldo;inclui_movimentos_do_dia"}
    assert len(mandar(["CDB X;1010,00"], **cena)["perguntas"]) == 1
    r = mandar(["CDB X;1010,00"], "--nao-inclui", "CDB X", **cena)
    assert "perguntas" not in r and r["mudancas"] == {"snapshots": {"trocar": [
        {"de": {"data": HOJE, "ativo": "CDB X", "saldo": "1010.00"},
         "para": {"saldo": "1010.00", "inclui_movimentos_do_dia": "nao"}}]}}
    # Respondida e igual, nao pergunta outra vez. Print novo e outro momento, e a resposta antiga nao vale.
    cena["snapshots"] = [f"{HOJE};CDB X;1010,00;nao"]
    for resposta in ((), ("--nao-inclui", "CDB X")):
        r = mandar(["CDB X;1010,00"], *resposta, **cena)
        assert "perguntas" not in r and r["mudancas"] == {}
    r = mandar(["CDB X;3020,00"], **cena)
    assert len(r["perguntas"]) == 2 and r["mudancas"]["snapshots"]["trocar"][0]["para"]["inclui_movimentos_do_dia"] == ""


@pytest.mark.parametrize("saldo", ["1020,00", "1015,00"])
def test_dois_saldos_ja_gravados_no_dia_viram_um(mandar, tmp_path, saldo):
    antigos = [f"{HOJE};CDB X;1010,00", f"{HOJE};CDB X;1015,00", f"{HOJE};CDB X;1015,00"]
    r = mandar([f"CDB X;{saldo}"], snapshots=antigos)
    assert "1010.00, 1015.00, 1015.00" in r["perguntas"][0]["pergunta"]
    _, novo = gravar(tmp_path, r, "snapshots", str(tmp_path / "s"))
    assert novo.splitlines()[1:] == ["2026-06-10;CDB X;1000,00", f"{HOJE};CDB X;{saldo}"]


def test_do_print_ao_rendimento_com_a_resposta_gravada(mandar, tmp_path):
    aporte = [f"{HOJE};CDB X;aporte;2000,00;;"]
    r = mandar(["CDB X;3010,00"], "--inclui", "CDB X", movimentos=aporte)
    assert "--migrar" in falhar("gravacao.py", "montar", "--contrato", "snapshots", "--atual", str(tmp_path / "s"), "--mudancas",
                                arquivo(tmp_path / "j", json.dumps(r)), "--saida", str(tmp_path / "x"))
    _, novo = gravar(tmp_path, r, "snapshots", str(tmp_path / "s"), "--migrar")
    assert novo.splitlines()[-1] == f"{HOJE};CDB X;3010,00;sim"
    r = rodar("rendimento.py", "--snapshots", str(tmp_path / "snapshots-novo.csv"), "--movimentos", str(tmp_path / "m"), "--ativo", "CDB X")
    assert r["total"]["rendimento"] == "10.00"


@pytest.mark.parametrize("extra, trecho", [
    (("--inclui", "CDB Z"), "'CDB Z' nao esta no print"),
    (("--inclui", "CDB X", "--nao-inclui", "cdb x"), "mais de uma resposta"),
])
def test_resposta_para_ativo_errado_ou_em_dobro_para(tmp_path, extra, trecho):
    carteira, lidas = arquivo(tmp_path / "c", *CARTEIRA_X), arquivo(tmp_path / "p", "ativo;saldo", "CDB X;1010,00")
    assert trecho in falhar("posicoes.py", "--carteira", carteira, "--print", lidas, "--data", HOJE, *extra)


def test_sem_snapshots_ou_movimentos_a_saida_diz_o_que_nao_conferiu(mandar, tmp_path):
    assert "nao_conferido" not in mandar(["CDB X;1010,00"])
    base = ("posicoes.py", "--carteira", str(tmp_path / "c"), "--print", str(tmp_path / "p"), "--data", HOJE)
    assert [i.split(":")[0] for i in rodar(*base)["nao_conferido"]] == ["--snapshots", "--movimentos"]
    assert [i.split(":")[0] for i in rodar(*base, "--snapshots", str(tmp_path / "s"))["nao_conferido"]] == ["--movimentos"]


# --- nome do print diferente do nome da carteira (hestia-24) ----------------------------------------

def test_nome_parecido_novo_e_ausente_vira_pergunta(tmp_path):
    """O app escreve 'CDB BANCO X 102% DO CDI', e o patrimonio ia de 10.000 a 20.120 com o mesmo dinheiro."""
    cart = arquivo(tmp_path / "c", "ativo;classe;saldo", "CDB Banco X 102% CDI;renda-fixa;10000,00",
                   "CDB Banco X 110% CDI;renda-fixa;50,00", "ETF;bolsa;1,00")
    lidas = arquivo(tmp_path / "p", "ativo;saldo", "CDB BANCO X 102% DO CDI;10120,00", "ETF;1,00", "Fundo Y;7,00")
    r = rodar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", DATA)
    pergunta, = r["perguntas"]
    assert pergunta["ativo"] == "CDB BANCO X 102% DO CDI" and "'CDB Banco X 102% CDI'" in pergunta["pergunta"]
    assert "110%" not in pergunta["pergunta"] and "patrimonio_depois" in pergunta["como_responder"]
    # Com o nome da carteira no CSV do print, e um ativo so.
    lidas = arquivo(tmp_path / "p", "ativo;saldo", "CDB Banco X 102% CDI;10120,00", "ETF;1,00", "Fundo Y;7,00")
    r = rodar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", DATA)
    assert "perguntas" not in r and r["patrimonio_depois"] == "10178.00"


def test_nome_curto_do_print_mostra_todos_os_ausentes_que_podem_ser_ele(tmp_path):
    cart = arquivo(tmp_path / "c", "ativo;classe;saldo", "CDB Banco X 2027;renda-fixa;100,00", "CDB Banco X 2028;renda-fixa;200,00",
                   "CDB Banco X 2029;renda-fixa;300,00")
    lidas = arquivo(tmp_path / "p", "ativo;saldo", "CDB BANCO X;105,00", "CDB Banco X 2029;301,00")
    pergunta, = rodar("posicoes.py", "--carteira", cart, "--print", lidas, "--data", DATA)["perguntas"]
    assert "'CDB Banco X 2027' ou 'CDB Banco X 2028'" in pergunta["pergunta"] and "2029" not in pergunta["pergunta"]
