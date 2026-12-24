"""Abertura do mes por script (`abertura.py`): plano, conta que ja esta no livro e retomada.

O aluguel pago no dia 4 e lancado a mao entrava de novo no dia 5, e o registro da abertura crescia o ano
inteiro. O que estes testes seguram: nada que pareca lancado passa sem resposta, os dois arquivos saem do
plano sem ninguem redigitar, e uma abertura interrompida diz em que ponto parou.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from executar import falhar, rodar

LIVRO = "data;tipo;categoria;descricao;valor;metodo\n"
CADASTRO = "nome;tipo;categoria;descricao;valor;dia;metodo;parcelas_restantes\n"
ALUGUEL = "Aluguel;despesa;Moradia;Apê;2800,00;5;pix;\n"
LUZ = "Conta de luz;despesa;Moradia;;180,00;10;pix;\n"
SOFA = "Sofá 6x;despesa;Casa;;350,00;20;crédito;3\n"
SALARIO = "Salário;receita;Salário;;8500,00;1;transferência;\n"


@pytest.fixture
def abrir(tmp_path):
    """`abrir(cadastro, livro)` devolve o plano; sem livro, o mes ainda nao tem arquivo. Com `erro=True`, o stderr."""
    def abrir(cadastro, livro=None, *extra, mes="2026-07", erro=False):
        (tmp_path / "recorrencias.csv").write_text(CADASTRO + cadastro, encoding="utf-8")
        args = ["abertura.py", "planejar", "--mes", mes, "--recorrencias", str(tmp_path / "recorrencias.csv")]
        if livro is None:
            args.append("--novo")
        else:
            (tmp_path / "livro.csv").write_text(livro if livro.startswith("data;") else LIVRO + livro, encoding="utf-8")
            args += ["--livro", str(tmp_path / "livro.csv")]
        return (falhar if erro else rodar)(*args, *extra)
    return abrir


def linhas(plano):
    return [i["linha"] for i in plano["lancar"]]


def nomes(itens):
    return [i["nome"] for i in itens]


# --- o plano --------------------------------------------------------------------------------------

def test_plano_traz_linhas_parcelas_e_totais(abrir):
    r = abrir(ALUGUEL + SOFA + SALARIO)
    assert r["estado"] == "pronto_para_confirmar"
    assert linhas(r) == ["2026-07-05;despesa;Moradia;Aluguel;2800,00;pix", "2026-07-20;despesa;Casa;Sofá 6x;350,00;crédito",
                         "2026-07-01;receita;Salário;Salário;8500,00;transferência"]
    assert r["parcelas"] == [{"nome": "Sofá 6x", "antes": 3, "depois": 2}]
    assert r["totais_da_abertura"] == {"receitas": "8500.00", "despesas": "3150.00", "investido": "0.00",
                                       "resgatado": "0.00", "saldo_projetado": "5350.00"}
    assert "possiveis_ja_lancadas" not in r


def test_mes_que_ja_tem_gastos_soma_os_dois(abrir):
    r = abrir(ALUGUEL + SALARIO, "2026-07-02;despesa;Alimentação;Feira;100,10;pix\n2026-07-03;receita;Freela;Projeto;50,00;pix\n")
    assert r["totais_da_abertura"]["saldo_projetado"] == "5700.00"
    assert r["mes_com_a_abertura"] == {"receitas": "8550.00", "despesas": "2900.10", "investido": "0.00",
                                       "resgatado": "0.00", "saldo_projetado": "5649.90"}


def test_aporte_e_resgate_recorrentes_nao_viram_gasto_nem_renda(abrir):
    r = abrir("Previdência;despesa;Investimentos;;500,00;5;pix;\nRenda do CDB;receita;Investimento;;80,00;6;pix;\n" + SALARIO)
    assert r["totais_da_abertura"] == {"receitas": "8500.00", "despesas": "0.00", "investido": "500.00",
                                       "resgatado": "80.00", "saldo_projetado": "8080.00"}


@pytest.mark.parametrize("mes, dia, data", [
    ("2026-02", "31", "2026-02-28"), ("2028-02", "30", "2028-02-29"), ("2026-04", "31", "2026-04-30"),
    ("2026-07", "31", "2026-07-31"), ("2026-12", "1", "2026-12-01"),
])
def test_dia_que_o_mes_nao_tem_vira_o_ultimo(abrir, mes, dia, data):
    assert linhas(abrir(ALUGUEL.replace(";5;", f";{dia};"), mes=mes))[0].startswith(data)


def test_ultima_parcela_tira_a_linha_do_cadastro(abrir):
    r = abrir(SOFA.replace(";3\n", ";1\n") + ALUGUEL)
    assert r["parcelas"] == [{"nome": "Sofá 6x", "antes": 1, "depois": 0, "sai_do_cadastro": True}]
    assert r["mudancas"]["recorrencias"] == {"remover": [{"de": {"nome": "Sofá 6x", "parcelas_restantes": "1"}}]}


def test_parcelamento_ja_zerado_nao_e_lancado_nem_some_calado(abrir):
    r = abrir(SOFA.replace(";3\n", ";0\n") + ALUGUEL)
    assert nomes(r["lancar"]) == ["Aluguel"] and r["parcelas_zeradas"] == ["Sofá 6x"]
    assert "recorrencias" not in r["mudancas"]


def test_conta_que_veio_com_outro_valor_entra_pelo_valor_real(abrir):
    """Estimativa de 180,00 e conta de 213,40: lancar as duas dava 393,40 no mes."""
    r = abrir(LUZ + ALUGUEL, None, "--valor", "conta de LUZ=213,40")
    assert linhas(r)[0] == "2026-07-10;despesa;Moradia;Conta de luz;213,40;pix"
    assert r["lancar"][0]["valor_do_cadastro"] == "180.00" and "valor_do_cadastro" not in r["lancar"][1]
    assert r["totais_da_abertura"]["despesas"] == "3013.40"
    assert "recorrencias" not in r["mudancas"], "o cadastro so muda pelo fluxo de recorrencias"


def test_conta_pulada_nao_entra_nem_baixa_parcela(abrir):
    r = abrir(ALUGUEL + SOFA, None, "--pular", "sofa 6x")
    assert nomes(r["lancar"]) == ["Aluguel"] and r["puladas"] == ["Sofá 6x"]
    assert r["parcelas"] == [] and "recorrencias" not in r["mudancas"]


def test_tudo_pulado_nao_tem_o_que_gravar(abrir):
    r = abrir(ALUGUEL, None, "--pular", "Aluguel")
    assert r["estado"] == "nada_a_lancar" and r["mudancas"] == {}
    assert r["mes_com_a_abertura"]["saldo_projetado"] == "0.00"


# --- conta que parece ja estar no livro --------------------------------------------------------

def test_aluguel_pago_no_dia_4_e_perguntado_antes_de_entrar_de_novo(abrir):
    """So a linha identica contava como repetida: com a data do cadastro no dia 5, entravam 5.600,00."""
    pago = "2026-07-04;despesa;Moradia;Aluguel;2800,00;pix\n"
    r = abrir(ALUGUEL + SALARIO, pago)
    assert r["estado"] == "falta_resposta"
    assert r["possiveis_ja_lancadas"] == [{
        "nome": "Aluguel", "linha": "2026-07-05;despesa;Moradia;Aluguel;2800,00;pix",
        "no_livro": [{"data": "2026-07-04", "descricao": "Aluguel", "valor": "2800.00", "motivo": "mesmo nome"}]}]
    # Sem a resposta nao ha nada para gravar, nem total que pareca final.
    assert not {"mudancas", "arquivos", "totais_da_abertura", "mes_com_a_abertura"} & set(r)
    assert nomes(r["lancar"]) == ["Salário"]

    r = abrir(ALUGUEL + SALARIO, pago, "--pular", "Aluguel")
    assert r["estado"] == "pronto_para_confirmar" and nomes(r["lancar"]) == ["Salário"]
    assert r["mes_com_a_abertura"]["despesas"] == "2800.00"
    r = abrir(ALUGUEL + SALARIO, pago, "--lancar", "Aluguel")
    assert nomes(r["lancar"]) == ["Aluguel", "Salário"] and r["mes_com_a_abertura"]["despesas"] == "5600.00"


@pytest.mark.parametrize("linha, motivo", [
    ("2026-07-28;despesa;Casa;ALUGUEL;2650,00;", "mesmo nome"),
    ("2026-07-28;despesa;Casa;aluguel de julho;2650,00;", "nome parecido"),
    ("2026-07-06;despesa;Casa;Pix para o João;2800;", "mesmo valor em dia proximo"),
    ("2026-07-06;despesa;Casa;Pix para o João;2800,00;", "mesmo valor em dia proximo"),
    ("2026-07-28;despesa;Casa;Boleto aluguel julho 07;2800,00;", "nome parecido"),
])
def test_sinais_de_que_a_conta_ja_foi_lancada(abrir, linha, motivo):
    r = abrir(ALUGUEL, linha + "\n")
    assert [l["motivo"] for p in r["possiveis_ja_lancadas"] for l in p["no_livro"]] == [motivo]


@pytest.mark.parametrize("linha", [
    "2026-07-05;receita;Moradia;Aluguel;2800,00;pix",          # aluguel recebido nao e o pago
    "2026-07-08;despesa;Casa;Pix para o João;2800,00;",        # mesmo valor, longe do dia
    "2026-07-05;despesa;Moradia;Alugueis atrasados;900,00;",   # palavra parecida nao basta
    "2026-07-28;despesa;Casa;;2800,00;",                       # sem descricao, longe do dia
])
def test_o_que_nao_e_sinal_nao_vira_pergunta(abrir, linha):
    assert "possiveis_ja_lancadas" not in abrir(ALUGUEL, linha + "\n")


def test_mesmo_valor_com_palavra_em_comum_pergunta_em_qualquer_dia(abrir):
    """`Parcela do sofá` nao cabe em `Sofá 6x`, e o valor igual no mes e sinal bastante para perguntar."""
    r = abrir(SOFA, "2026-07-03;despesa;Casa;Parcela do sofá;350,00;crédito\n")
    assert r["possiveis_ja_lancadas"][0]["no_livro"][0]["motivo"] == "mesmo valor e palavra em comum"
    assert "possiveis_ja_lancadas" not in abrir(SOFA, "2026-07-03;despesa;Casa;Capa do sofá;80,00;crédito\n")
    # `de` nao e palavra em comum, e `Luz` cabe em `Conta de luz` sem precisar do valor.
    r = abrir(LUZ, "2026-07-28;despesa;Casa;Pacote de fraldas;180,00;pix\n2026-07-20;despesa;Casa;Luz;95,00;pix\n")
    assert [(l["descricao"], l["motivo"]) for l in r["possiveis_ja_lancadas"][0]["no_livro"]] == [("Luz", "nome parecido")]


def test_fatura_recorrente_vem_com_a_pergunta_da_fatura(abrir):
    """A pergunta que o lancamento avulso faz vale na abertura, sem travar quem lanca so a fatura."""
    r = abrir("Fatura do cartão;despesa;Cartão;;1900,00;8;débito;\n" + ALUGUEL)
    assert r["estado"] == "pronto_para_confirmar"
    assert [(c["linhas"], c["motivo"].split(":")[0]) for c in r["conferir"]] == [
        (["2026-07-08;despesa;Cartão;Fatura do cartão;1900,00;débito"], "fatura do cartao")]
    assert "conferir" not in abrir(ALUGUEL)


def test_aporte_recorrente_vem_com_a_pergunta_do_ativo(abrir):
    r = abrir("Previdência;despesa;Investimentos;;500,00;5;pix;\n" + ALUGUEL)
    assert r["estado"] == "pronto_para_confirmar"
    pergunta, = r["conferir"]
    assert pergunta["linhas"] == ["2026-07-05;despesa;Investimentos;Previdência;500,00;pix"]
    assert "ativo" in pergunta["motivo"] and "movimentos.csv" in pergunta["motivo"]


def test_lancamento_de_outra_conta_do_cadastro_nao_levanta_duvida(abrir):
    """Netflix e Spotify custam o mesmo e caem no mesmo dia: o Spotify lancado e o Spotify."""
    contas = "Netflix;despesa;Assinaturas;;55,90;10;crédito;\nSpotify;despesa;Assinaturas;;55,90;11;crédito;\n"
    r = abrir(contas, "2026-07-10;despesa;Assinaturas;Spotify;55,90;crédito\n")
    assert nomes(r["possiveis_ja_lancadas"]) == ["Spotify"] and nomes(r["lancar"]) == ["Netflix"]


@pytest.mark.parametrize("contas, pago, conta, despesas", [
    ("Aluguel;receita;Renda;;1500,00;10;pix;\nAluguel do apartamento;despesa;Moradia;;2800,00;5;pix;\n",
     "2026-07-04;despesa;Moradia;Aluguel;2800,00;pix\n", "Aluguel do apartamento", "2800.00"),
    ("Notebook;despesa;Casa;;250,00;10;crédito;0\nNotebook novo;despesa;Casa;;250,00;10;crédito;9\n",
     "2026-07-10;despesa;Casa;Notebook;250,00;crédito\n", "Notebook novo", "250.00"),
])
def test_linha_com_o_nome_de_conta_que_nao_pode_ser_ela_vira_pergunta(abrir, contas, pago, conta, despesas):
    """Uma receita ou um parcelamento encerrado com o nome da linha escondia a conta paga, que entrava de novo."""
    r = abrir(contas, pago)
    assert r["estado"] == "falta_resposta" and nomes(r["possiveis_ja_lancadas"]) == [conta]
    assert abrir(contas, pago, "--pular", conta)["mes_com_a_abertura"]["despesas"] == despesas


INTERNETS = "Internet;despesa;Moradia;;120,00;5;pix;\nInternet da loja;despesa;Trabalho;;{};6;pix;\n"


@pytest.mark.parametrize("da_loja, dia, valor", [("120,00", "06", "120,00"), ("99,90", "05", "99,90")])
def test_cada_conta_fica_com_uma_linha_so_e_a_que_sobra_vira_pergunta(abrir, da_loja, dia, valor):
    """As duas internets pagas e anotadas como `Internet`: a da loja entrava de novo, sem pergunta."""
    contas = INTERNETS.format(da_loja)
    casa, loja = "2026-07-05;despesa;Moradia;Internet;120,00;pix\n", f"2026-07-{dia};despesa;Moradia;Internet;{valor};pix\n"
    for livro in (casa + loja, loja + casa):
        r = abrir(contas, livro)
        assert r["estado"] == "falta_resposta" and nomes(r["ja_lancadas"]) == ["Internet"]
        duvida, = r["possiveis_ja_lancadas"]
        assert duvida["nome"] == "Internet da loja"
        assert duvida["no_livro"] == [{"data": f"2026-07-{dia}", "descricao": "Internet", "motivo": "nome parecido",
                                       "valor": valor.replace(",", ".")}]
    # Uma linha so e da conta que tem o nome dela.
    assert nomes(abrir(contas, casa)["lancar"]) == ["Internet da loja"]


def test_linha_que_o_usuario_disse_ser_outra_conta_volta_a_ser_possivel(abrir):
    contas, paga = INTERNETS.format("120,00"), "2026-07-06;despesa;Moradia;Internet;120,00;pix\n"
    assert nomes(abrir(contas, paga)["possiveis_ja_lancadas"]) == ["Internet"]
    r = abrir(contas, paga, "--lancar", "Internet")
    assert nomes(r["possiveis_ja_lancadas"]) == ["Internet da loja"] and nomes(r["lancar"]) == ["Internet"]


def test_conta_fixa_identica_fica_de_fora_sem_pergunta(abrir):
    igual = "2026-07-05;despesa;Moradia;Aluguel;2800,00;pix\n"
    r = abrir(ALUGUEL + SALARIO, igual)
    assert r["estado"] == "pronto_para_confirmar" and nomes(r["lancar"]) == ["Salário"]
    assert nomes(r["ja_lancadas"]) == ["Aluguel"]
    for muda in (igual.replace("pix", "boleto"), igual.replace("Moradia", "Casa"), igual.replace("2800,00", "2800,01")):
        assert abrir(ALUGUEL, muda)["estado"] == "falta_resposta", muda


def test_parcela_identica_no_livro_sempre_pergunta(abrir):
    """A linha no livro nao prova que a parcela saiu do cadastro: pode ser abertura que parou no meio."""
    r = abrir(SOFA, "2026-07-20;despesa;Casa;Sofá 6x;350,00;crédito\n")
    assert r["estado"] == "falta_resposta" and r["possiveis_ja_lancadas"][0]["parcelas_restantes"] == 3
    r = abrir(SOFA, "2026-07-20;despesa;Casa;Sofá 6x;350,00;crédito\n", "--so-parcela", "Sofá 6x")
    assert r["lancar"] == [] and r["parcelas"] == [{"nome": "Sofá 6x", "antes": 3, "depois": 2}]
    assert r["mudancas"] == {"recorrencias": {"trocar": [
        {"de": {"nome": "Sofá 6x", "parcelas_restantes": "3"}, "para": {"parcelas_restantes": "2"}}]}}
    assert r["mes_com_a_abertura"]["despesas"] == "350.00"


def test_segunda_abertura_do_mes_sabe_o_que_a_primeira_lancou(abrir, tmp_path):
    """Sem o registro, a parcela que ja baixou seria perguntada de novo, e um sim baixaria outra vez."""
    primeira = abrir(ALUGUEL + SOFA)
    (tmp_path / "abertura.json").write_text(json.dumps(primeira), encoding="utf-8")
    corrigido = "".join(l + "\n" for l in linhas(primeira)).replace("2800,00", "2650,00")
    r = abrir(ALUGUEL + SOFA.replace(";3\n", ";2\n") + LUZ, corrigido, "--registros", str(tmp_path / "abertura.json"))
    assert nomes(r["lancar"]) == ["Conta de luz"] and r["parcelas"] == []
    assert [(j["nome"], j["motivo"]) for j in r["ja_lancadas"]] == [
        (n, "lancada em outra abertura deste mes") for n in ("Aluguel", "Sofá 6x")]
    assert "2026-07" in abrir(ALUGUEL, None, "--registros", str(tmp_path / "abertura.json"), mes="2026-08", erro=True)


def test_parcela_baixada_na_primeira_abertura_nao_baixa_na_segunda(abrir, tmp_path):
    no_livro = "2026-07-20;despesa;Casa;Sofá 6x;350,00;crédito\n"
    (tmp_path / "abertura.json").write_text(json.dumps(abrir(SOFA, no_livro, "--so-parcela", "Sofá 6x")), encoding="utf-8")
    r = abrir(SOFA.replace(";3\n", ";2\n"), no_livro, "--registros", str(tmp_path / "abertura.json"))
    assert r["estado"] == "nada_a_lancar" and nomes(r["ja_lancadas"]) == ["Sofá 6x"]


# --- recusas ------------------------------------------------------------------------------------

@pytest.mark.parametrize("cadastro, livro, extra, trecho", [
    (ALUGUEL, None, ("--pular", "Alugel"), "Alugel"),
    (ALUGUEL, None, ("--pular", "Aluguel", "--lancar", "aluguel"), "mais de uma resposta"),
    (ALUGUEL, None, ("--so-parcela", "Aluguel"), "parcela"),
    (ALUGUEL, None, ("--pular", "Aluguel", "--valor", "Aluguel=1"), "Aluguel"),
    (ALUGUEL, None, ("--valor", "Aluguel"), "NOME=VALOR"),
    (ALUGUEL, None, ("--valor", "Aluguel=-10"), "negativo"),
    (ALUGUEL, None, ("--valor", "Aluguel=10,005"), "2 casas"),
    (ALUGUEL + ALUGUEL.upper().replace("DESPESA", "despesa").replace("PIX", "pix"), None, (), "nome repetido"),
    (ALUGUEL.replace(";5;", ";;"), None, (), "dia"),
    (ALUGUEL.replace(";5;", ";32;"), None, (), "dia"),
    (ALUGUEL.replace("Moradia", ""), None, (), "'Aluguel': sem categoria"),
    (SOFA.replace(";3\n", ";0\n"), None, ("--lancar", "Sofá 6x"), "0 parcelas restantes"),
    (ALUGUEL.replace("Aluguel", ""), None, (), "nome"),
    (SOFA.replace(";3\n", ";três\n"), None, (), "parcelas_restantes"),
    (ALUGUEL, "2026-06-01;despesa;Casa;Vaso;1,00;pix\n", (), "2026-06"),
    (SALARIO, "data;categoria;descricao;valor;metodo\n2026-07-01;Casa;Vaso;1,00;pix\n", (),
     "gravacao.py montar --contrato livro --migrar"),
    ("", None, (), "nenhuma recorrencia"),
])
def test_plano_incerto_para_com_o_motivo(abrir, cadastro, livro, extra, trecho):
    assert trecho in abrir(cadastro, livro, *extra, erro=True)


def test_conta_com_defeito_pode_ser_pulada(abrir):
    pagas = "2026-07-10;despesa;Moradia;Conta de luz;180,00;pix\n2026-07-11;despesa;Moradia;Conta de luz;180,00;pix\n"
    for defeito in (LUZ.replace(";10;", ";;"), LUZ.replace("pix;", "pix;três")):
        for livro in (None, pagas):
            assert nomes(abrir(ALUGUEL + defeito, livro, "--pular", "Conta de luz")["lancar"]) == ["Aluguel"]


def test_mes_invalido_para(abrir):
    for mes in ("2026-13", "07/2026", "2026-7"):
        assert "AAAA-MM" in abrir(ALUGUEL, None, mes=mes, erro=True)


def test_livro_antigo_sem_receita_continua_no_formato_dele(abrir):
    r = abrir(ALUGUEL, "data;categoria;descricao;valor;metodo\n2026-07-01;Casa;Vaso;1,00;pix\n")
    assert linhas(r) == ["2026-07-05;Moradia;Aluguel;2800,00;pix"]


# --- do plano aos dois arquivos, e a retomada ------------------------------------------------------

class Drive:
    """A pasta do Drive: cada gravacao cria o arquivo inteiro pelo `gravacao.py`, como na skill."""

    def __init__(self, pasta: Path, cadastro: str, livro: str | None = None):
        self.pasta, self.vez = pasta, 0
        self.cadastro, self.livro = pasta / "recorrencias.csv", None
        self.cadastro.write_text(CADASTRO + cadastro, encoding="utf-8")
        if livro is not None:
            self.livro = pasta / "livro.csv"
            self.livro.write_text(LIVRO + livro, encoding="utf-8")

    def argumentos(self):
        return [*(["--livro", str(self.livro)] if self.livro else ["--novo"]), "--recorrencias", str(self.cadastro)]

    def planejar(self, mes="2026-07", *extra):
        self.plano = rodar("abertura.py", "planejar", "--mes", mes, *self.argumentos(), *extra)
        self.registro = self.pasta / f"abertura-{mes}-em-andamento.json"
        self.registro.write_text(json.dumps(self.plano, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return self.plano

    def gravar(self, contrato):
        self.vez += 1
        atual = self.livro if contrato == "livro" else self.cadastro
        saida = self.pasta / f"{contrato}-{self.vez}.csv"
        r = rodar("gravacao.py", "montar", "--contrato", contrato, *(["--atual", str(atual)] if atual else ["--novo"]),
                  "--mudancas", str(self.registro), "--saida", str(saida))
        if contrato == "livro":
            self.livro = saida
        else:
            self.cadastro = saida
        return r

    def conferir(self):
        return rodar("abertura.py", "conferir", "--registro", str(self.registro), *self.argumentos())


def test_os_dois_arquivos_saem_do_plano_sem_redigitar(tmp_path):
    d = Drive(tmp_path, ALUGUEL + SOFA, "2026-07-02;despesa;Alimentação;Feira;100,00;pix\n")
    plano = d.planejar()
    for contrato in ("livro", "recorrencias"):
        r = d.gravar(contrato)
        assert plano["arquivos"][contrato] == {"antes": r["base"], "depois": {k: r["saida"][k] for k in ("linhas", "bytes", "sha256")}}
    assert d.livro.read_text(encoding="utf-8") == (LIVRO + "2026-07-02;despesa;Alimentação;Feira;100,00;pix\n"
                                                  + "".join(l + "\n" for l in linhas(plano)))
    assert d.cadastro.read_text(encoding="utf-8") == CADASTRO + ALUGUEL + SOFA.replace(";3\n", ";2\n")


def test_conferir_diz_em_que_ponto_a_abertura_parou(tmp_path):
    d = Drive(tmp_path, ALUGUEL + SOFA)
    d.planejar()
    assert d.conferir()["estado"] == "nada_gravado"
    d.gravar("livro")
    assert d.conferir()["estado"] == "falta_o_cadastro"
    d.gravar("recorrencias")
    r = d.conferir()
    assert r["estado"] == "completa" and "itens" not in r


def test_sem_parcela_a_abertura_acaba_no_livro(tmp_path):
    d = Drive(tmp_path, ALUGUEL, "2026-07-02;despesa;Casa;Vaso;1,00;pix\n")
    d.planejar()
    assert d.conferir()["estado"] == "nada_gravado"
    d.gravar("livro")
    assert d.conferir()["estado"] == "completa"


def test_ultima_parcela_que_ja_saiu_do_cadastro_conta_como_gravada(tmp_path):
    d = Drive(tmp_path, SOFA.replace(";3\n", ";1\n") + ALUGUEL)
    d.planejar()
    d.gravar("livro")
    d.gravar("recorrencias")
    assert "Sofá" not in d.cadastro.read_text(encoding="utf-8") and d.conferir()["estado"] == "completa"


def test_parcela_que_mudou_depois_do_plano_nao_e_coberta(tmp_path):
    d = Drive(tmp_path, ALUGUEL + SOFA)
    d.planejar()
    trocar(d.cadastro, ";3\n", ";5\n")
    assert "parcelas_restantes=3" in falhar("gravacao.py", "montar", "--contrato", "recorrencias", "--atual", str(d.cadastro),
                                            "--mudancas", str(d.registro), "--saida", str(tmp_path / "x.csv"))


def test_registro_relido_do_drive_se_compara_com_o_que_foi_gravado(tmp_path):
    """O `comparar` nasceu para CSV. O registro e JSON, com aspas e ponto e virgula no texto."""
    d = Drive(tmp_path, 'Feira;despesa;Casa;;50,00;5;pix;\n"Luz; gás";despesa;Casa;;90,00;6;pix;\n')
    d.planejar()
    copia = tmp_path / "relido.json"
    copia.write_bytes(d.registro.read_bytes())
    comparar = ("gravacao.py", "comparar", "--esperado", str(d.registro), "--relido", str(copia))
    assert rodar(*comparar)["iguais"] is True
    copia.write_text(copia.read_text(encoding="utf-8").replace("90,00", "91,00"), encoding="utf-8")
    assert rodar(*comparar)["iguais"] is False


@pytest.mark.parametrize("mexer", [
    lambda d: d.livro.write_text(d.livro.read_text(encoding="utf-8") + "2026-07-04;despesa;Moradia;Aluguel;2800,00;pix\n", encoding="utf-8"),
    lambda d: trocar(d.cadastro, "2800,00", "2900,00"),
    lambda d: setattr(d, "livro", None),
])
def test_arquivo_que_mudou_depois_do_plano_pede_outro_plano(tmp_path, mexer):
    """O aluguel lancado a mao enquanto o ok nao vinha: gravar o plano velho poria os dois no livro."""
    d = Drive(tmp_path, ALUGUEL + SOFA, "2026-07-02;despesa;Casa;Vaso;1,00;pix\n")
    d.planejar()
    mexer(d)
    assert d.conferir()["estado"] == "refazer_o_plano"


def test_livro_criado_depois_do_plano_pede_outro_plano(tmp_path):
    d = Drive(tmp_path, ALUGUEL)
    d.planejar()
    d.livro = tmp_path / "livro.csv"
    d.livro.write_text(LIVRO + "2026-07-02;despesa;Casa;Vaso;1,00;pix\n", encoding="utf-8")
    assert d.conferir()["estado"] == "refazer_o_plano"


def test_livro_de_outro_mes_para_a_conferencia(tmp_path):
    d = Drive(tmp_path, ALUGUEL)
    d.planejar()
    d.livro = tmp_path / "agosto.csv"
    d.livro.write_text(LIVRO + "2026-08-05;despesa;Moradia;Aluguel;2800,00;pix\n", encoding="utf-8")
    assert "2026-08" in falhar("abertura.py", "conferir", "--registro", str(d.registro), *d.argumentos())


def test_gasto_lancado_no_meio_nao_atrapalha_a_retomada(tmp_path):
    d = Drive(tmp_path, ALUGUEL + SOFA)
    d.planejar()
    d.gravar("livro")
    d.livro.write_text(d.livro.read_text(encoding="utf-8") + "2026-07-09;despesa;Casa;Vaso;1,00;pix\n", encoding="utf-8")
    assert d.conferir()["estado"] == "falta_o_cadastro"


def test_linha_igual_que_ja_existia_nao_conta_como_gravada(tmp_path):
    igual = "2026-07-20;despesa;Casa;Sofá 6x;350,00;crédito\n"
    d = Drive(tmp_path, SOFA, igual)
    d.planejar("2026-07", "--lancar", "Sofá 6x")
    assert d.conferir()["estado"] == "nada_gravado"
    d.gravar("livro")
    assert d.livro.read_text(encoding="utf-8") == LIVRO + igual + igual and d.conferir()["estado"] == "falta_o_cadastro"


@pytest.mark.parametrize("mexer, situacao, trecho", [
    (lambda d: d.gravar("recorrencias"), "antes", "Aluguel"),                                 # cadastro antes do livro
    (lambda d: (d.gravar("livro"), trocar(d.livro, "2026-07-05;despesa;Moradia;Aluguel;2800,00;pix\n", "")), "antes", "Aluguel"),
    (lambda d: (d.gravar("livro"), trocar(d.livro, "pix\n", "pix\n2026-07-05;despesa;Moradia;Aluguel;2800,00;pix\n")),
     "diferente", "Aluguel"),
    (lambda d: (d.gravar("livro"), trocar(d.cadastro, ";3\n", ";1\n")), "diferente", "Sofá 6x"),
    (lambda d: (d.gravar("livro"), trocar(d.cadastro, SOFA, "")), "diferente", "Sofá 6x"),
])
def test_estado_que_nao_e_nem_antes_nem_depois_e_conflito(tmp_path, mexer, situacao, trecho):
    d = Drive(tmp_path, ALUGUEL + SOFA)
    d.planejar()
    mexer(d)
    r = d.conferir()
    assert r["estado"] == "conflito"
    assert trecho in json.dumps([i for i in r["itens"] if i["situacao"] == situacao], ensure_ascii=False)


def test_conflito_mostra_cada_item_para_o_usuario_decidir(tmp_path):
    """Duas parcelas, e so uma ja baixada: o cadastro e gravado de uma vez, entao alguem mexeu na mao."""
    tv = "TV;despesa;Casa;;200,00;12;crédito;5\n"
    d = Drive(tmp_path, SOFA + tv)
    d.planejar()
    d.gravar("livro")
    trocar(d.cadastro, ";5\n", ";4\n")
    r = d.conferir()
    assert r["estado"] == "conflito"
    assert [(i["arquivo"], i["situacao"], i.get("vezes_que_entrou"), i.get("agora")) for i in r["itens"]] == [
        ("livro", "depois", 1, None), ("livro", "depois", 1, None),
        ("recorrencias", "antes", None, 3), ("recorrencias", "depois", None, 4)]


def trocar(caminho, de, para):
    texto = caminho.read_text(encoding="utf-8")
    assert texto.count(de) == 1
    caminho.write_text(texto.replace(de, para), encoding="utf-8")


def test_registro_que_nao_e_de_abertura_para(tmp_path):
    d = Drive(tmp_path, ALUGUEL, "2026-07-04;despesa;Moradia;Aluguel;2800,00;pix\n")
    d.planejar()  # falta resposta: nao ha o que gravar, logo nao e registro
    assert "registro" in falhar("abertura.py", "conferir", "--registro", str(d.registro), *d.argumentos())
    d = Drive(tmp_path, ALUGUEL)
    inteiro = d.planejar()
    faltando = [{k: v for k, v in inteiro.items() if k != campo} for campo in ("mes", "lancar", "parcelas", "arquivos", "mudancas")]
    assert d.conferir()["estado"] == "nada_gravado"
    for texto in ("", "[]", "{}", json.dumps({**inteiro, "mes": "julho"}), *map(json.dumps, faltando)):
        d.registro.write_text(texto, encoding="utf-8")
        assert "registro" in falhar("abertura.py", "conferir", "--registro", str(d.registro), *d.argumentos())


def test_um_ano_com_quinze_contas_nao_faz_o_registro_crescer(tmp_path):
    """O arquivo unico guardava os dois CSVs inteiros de todos os meses: 10 KB em janeiro, 119 KB em dezembro."""
    fixas = "".join(f"Conta {n:02d};despesa;Casa;;{100 + n},90;{n * 2};pix;\n" for n in range(1, 14))
    d = Drive(tmp_path, fixas + SOFA.replace(";3\n", ";36\n") + SALARIO)
    tamanhos = []
    for mes in range(1, 13):
        d.livro = None
        plano = d.planejar(f"2026-{mes:02d}")
        assert len(plano["lancar"]) == 15
        tamanhos.append(d.registro.stat().st_size)
        d.gravar("livro")
        d.gravar("recorrencias")
        assert d.conferir()["estado"] == "completa"
    assert ";24\n" in d.cadastro.read_text(encoding="utf-8")
    assert max(tamanhos) - min(tamanhos) <= 20 and max(tamanhos) < 6_000, tamanhos


def test_golden_de_uma_abertura_com_pergunta_e_da_resposta(tmp_path):
    from test_golden_orcamento_mercado import conferir as golden
    pasta = Path(__file__).parent / "golden"
    args = ["abertura.py", "planejar", "--mes", "2026-06", "--livro", str(pasta / "livro.csv"),
            "--recorrencias", str(pasta / "recorrencias.csv")]
    golden("abertura_pergunta", rodar(*args))
    golden("abertura", rodar(*args, "--pular", "Aluguel", "Netflix", "Salário"))
