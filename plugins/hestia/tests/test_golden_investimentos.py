"""Golden tests dos scripts de investimento do hestia.

O que golden test faz aqui, e por que ele e o gate certo para este codigo: congela a SAIDA
INTEIRA para uma entrada fixa. Qualquer mudanca de numero, de arredondamento, de nome de campo
ou de estrutura reprova — inclusive as que um teste de asserção pontual deixaria passar, porque
ninguem escreve assert para o campo que nem sabia que existia.

Isso importa mais aqui do que no resto do repo: ate 2026-07-28 estas contas eram feitas pelo
MODELO, lendo prosa do SKILL.md. Nao havia como duas execucoes divergirem e alguem notar. O
golden e o que torna "a conta mudou" um evento visivel.

REGRA AO VER ESTE TESTE VERMELHO: nao atualize o arquivo `.golden.json` por reflexo. Ou o
codigo regrediu, ou a mudanca e intencional — e se for intencional, o diff do golden e
exatamente a revisao que voce quer ler. Regravar sem olhar transforma o gate em carimbo.
Regrave com: pytest --golden-overwrite (flag deste arquivo, abaixo).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

from executar import SCRIPTS, executar, falhar, rodar  # noqa: E402

AQUI = Path(__file__).resolve().parent
GOLDEN = AQUI / "golden"

# `--golden-overwrite` regrava os esperados. Existe para a atualizacao intencional ser um
# comando explicito, e nao alguem editando JSON na mao ate o teste calar.
SOBRESCREVER = "--golden-overwrite" in sys.argv




def conferir(nome: str, obtido: dict) -> None:
    esperado_path = GOLDEN / f"{nome}.golden.json"
    serializado = json.dumps(obtido, ensure_ascii=False, indent=2, sort_keys=True) + "\n"

    if SOBRESCREVER or not esperado_path.exists():
        esperado_path.write_text(serializado, encoding="utf-8")
        if not SOBRESCREVER:
            pytest.fail(
                f"golden {esperado_path.name} nao existia e foi CRIADO. Revise o conteudo e "
                f"rode de novo — teste que se auto-aprova na primeira execucao nao e gate."
            )
        return

    esperado = esperado_path.read_text(encoding="utf-8")
    assert serializado == esperado, (
        f"saida divergiu de {esperado_path.name}.\n"
        f"Se a mudanca for INTENCIONAL, revise o diff e regrave com --golden-overwrite.\n"
        f"Se nao for, o codigo regrediu."
    )


# --- juros compostos ---------------------------------------------------------------------

def test_golden_projecao():
    conferir("projecao", rodar(
        "juros_compostos.py", "projecao",
        "--inicial", "10000", "--aporte", "800", "--meses", "60", "--taxas", "8;10;12",
    ))


def test_golden_projecao_tributada_cdb():
    """IR por tranche: cada aporte tem idade propria e cai numa faixa propria."""
    conferir("projecao_cdb", rodar(
        "juros_compostos.py", "projecao",
        "--inicial", "10000", "--aporte", "800", "--meses", "60", "--taxas", "10",
        "--tributacao", "cdb",
    ))


def test_golden_projecao_isenta_lci():
    conferir("projecao_lci", rodar(
        "juros_compostos.py", "projecao",
        "--inicial", "10000", "--aporte", "800", "--meses", "60", "--taxas", "10",
        "--tributacao", "lci",
    ))


def test_sem_tributacao_o_liquido_e_null_e_o_aviso_aparece():
    """Nao aplicar imposto e uma ESCOLHA visivel, nao um silencio."""
    r = rodar("juros_compostos.py", "projecao",
              "--inicial", "1000", "--aporte", "0", "--meses", "12", "--taxas", "10")
    c = r["cenarios"][0]
    assert c["montante_final_liquido"] is None
    assert "NENHUM imposto aplicado" in c["nota_tributacao"]


def test_tributacao_recusada_sai_1():
    erro = falhar("juros_compostos.py", "projecao", "--inicial", "1000",
         "--aporte", "0", "--meses", "12", "--taxas", "10", "--tributacao", "fundo")
    assert "come-cotas" in erro


@pytest.mark.parametrize("args,pista", [
    # Lista de tranches VAZIA: capital zero e sem aporte, ou prazo de 1 mes. Antes, `tributar()`
    # nunca era chamado e o regime recusado passava com imposto 0,00 e exit 0.
    (("--inicial", "0", "--aporte", "0", "--meses", "60", "--tributacao", "fundo"), "come-cotas"),
    (("--inicial", "0", "--aporte", "500", "--meses", "1", "--tributacao", "acoes"), "20 mil"),
    (("--inicial", "0", "--aporte", "0", "--meses", "12", "--tributacao", "cripto"), "desconhecida"),
])
def test_recusa_nao_depende_de_haver_tranche(args, pista):
    """BLOQUEANTE achado na revisao: a validacao de regime nao pode morar dentro do laco."""
    assert pista in falhar("juros_compostos.py", "projecao", "--taxas", "10", *args)


def test_objetivo_nao_aceita_tributacao_em_silencio():
    """BLOQUEANTE: o flag era aceito e IGNORADO no modo objetivo — mesmo script, comportamento
    oposto conforme o subcomando, e o SKILL.md afirmava a recusa sem ressalva."""
    erro = falhar("juros_compostos.py", "objetivo", "--inicial", "10000",
         "--alvo", "30000", "--meses", "60", "--taxas", "10", "--tributacao", "cdb")
    assert "nao se aplica ao modo `objetivo`" in erro


@pytest.mark.parametrize("meses,dias,aliquota", [(6, 182, "20.0"), (12, 365, "17.500"), (24, 730, "15.00")])
def test_prazos_naturais_caem_na_faixa_CERTA(meses, dias, aliquota):
    """Com 30 dias/mes, 6/12/24 meses caiam sempre na faixa PIOR — vies sistematico contra o
    usuario (R$ 300 a mais num CDB de 12 meses com R$ 12k de rendimento). Agora usa 365/12."""
    sys.path.insert(0, str(SCRIPTS))
    from juros_compostos import idade_em_dias
    from ir import aliquota_ir
    assert idade_em_dias(meses) == dias
    assert str(aliquota_ir(dias) * 100) == aliquota


def test_golden_objetivo():
    conferir("objetivo", rodar(
        "juros_compostos.py", "objetivo",
        "--inicial", "10000", "--alvo", "30000", "--meses", "60", "--taxas", "8;10;12",
    ))


def test_golden_objetivo_ja_atingido():
    """Capital inicial que sozinho passa do alvo: aporte necessario e 0, com observacao."""
    conferir("objetivo_ja_atingido", rodar(
        "juros_compostos.py", "objetivo",
        "--inicial", "50000", "--alvo", "30000", "--meses", "60", "--taxas", "8;10;12",
    ))


def test_taxa_zero_nao_divide_por_zero():
    """Cenario legitimo ('e se nao render nada?') que a formula fechada quebraria."""
    r = rodar("juros_compostos.py", "projecao",
              "--inicial", "1000", "--aporte", "100", "--meses", "10", "--taxas", "0")
    assert r["cenarios"][0]["montante_final_bruto"] == "2000.00"
    assert r["cenarios"][0]["rendimento_bruto"] == "0.00"


def test_equivalencia_anual_fecha_exata():
    """12% a.a. capitalizado 12 meses tem que dar exatamente 12%.

    E o teste que separa taxa EQUIVALENTE de PROPORCIONAL: com `a/12` daria 12,68%.
    """
    r = rodar("juros_compostos.py", "projecao",
              "--inicial", "1000", "--aporte", "0", "--meses", "12", "--taxas", "12")
    assert r["cenarios"][0]["montante_final_bruto"] == "1120.00"


# --- rendimento --------------------------------------------------------------------------

def test_golden_rendimento():
    conferir("rendimento", rodar(
        "rendimento.py",
        "--snapshots", str(GOLDEN / "snapshots.csv"),
        "--movimentos", str(GOLDEN / "movimentos.csv"),
    ))


def test_ativo_com_um_snapshot_nao_inventa_rendimento():
    """Degradacao com aviso, como a skill manda — o Fundo Sintetico G tem 1 snapshot so."""
    r = rodar("rendimento.py",
              "--snapshots", str(GOLDEN / "snapshots.csv"),
              "--movimentos", str(GOLDEN / "movimentos.csv"))
    sem_base = {i["ativo"] for i in r["sem_base_de_calculo"]}
    assert "Fundo Sintetico G" in sem_base
    assert all(i["ativo"] != "Fundo Sintetico G" for i in r["por_ativo"])


def test_total_fecha_com_a_soma_das_partes():
    """Regressao do bug que o golden pegou na primeira leitura.

    O ativo sem base tinha o APORTE somado no total sem o SALDO correspondente, entao o
    rendimento total saia 500 a menos que a soma por ativo — errado e calado, no campo que a
    pessoa mais olha. Agora o total cobre so ativos com base, e o resto vai para
    `fora_do_calculo` em vez de sumir.
    """
    from decimal import Decimal
    r = rodar("rendimento.py",
              "--snapshots", str(GOLDEN / "snapshots.csv"),
              "--movimentos", str(GOLDEN / "movimentos.csv"))
    soma = sum(Decimal(a["rendimento"]) for a in r["por_ativo"])
    assert Decimal(r["total"]["rendimento"]) == soma, (
        f"total {r['total']['rendimento']} != soma das partes {soma}"
    )
    # E o que ficou de fora continua visivel, com o valor certo.
    assert r["fora_do_calculo"]["aportes"] == "75.00"


def test_csv_com_ponto_e_virgula_entre_aspas_nao_desloca_colunas():
    """O motivo de usar o modulo csv e nao split(';').

    A fixture tem `"Evento sintetico; parser de aspas"` na observacao. Com split ingenuo, o valor lido
    viraria outro campo e o rendimento sairia errado — calado.
    """
    r = rodar("rendimento.py",
              "--snapshots", str(GOLDEN / "snapshots.csv"),
              "--movimentos", str(GOLDEN / "movimentos.csv"), "--ativo", "ETF SINTETICO B")
    ivvb = r["por_ativo"][0]
    assert ivvb["aportes"] == "50.00"
    assert ivvb["proventos"] == "25.00"


# --- metas -------------------------------------------------------------------------------

def test_golden_meta():
    """Progresso de dois potes permanece; historico global nao inventa ritmo por meta."""
    conferir("meta", rodar(
        "meta.py",
        "--metas", str(GOLDEN / "metas.csv"),
        "--acumulado", "Reserva de emergência=18400",
        "--acumulado", "Entrada do apê=9200",
        "--movimentos", str(GOLDEN / "movimentos.csv"),
        "--hoje", "2026-07-28",
    ))


def test_acumulado_faltando_para_uma_meta_para_em_vez_de_reaproveitar():
    """Metas sao potes distintos. Antes, um `--acumulado` global era aplicado a todas e o
    dinheiro da reserva virava progresso da entrada do apê — errado e calado."""
    erro = falhar("meta.py", "--metas", str(GOLDEN / "metas.csv"),
         "--acumulado", "Reserva de emergência=18400", "--hoje", "2026-07-28")
    assert "Entrada do apê" in erro


def test_ritmo_exige_tres_meses():
    """Com historico antigo e janela vazia o ritmo e zero. Sem dados fica indisponivel."""
    com = rodar("meta.py", "--metas", str(GOLDEN / "metas.csv"), "--meta", "Reserva de emergência",
                "--acumulado", "18400",
                "--movimentos-da-meta", "Reserva de emergência",
                "--movimentos", str(GOLDEN / "movimentos.csv"), "--hoje", "2026-07-28")
    assert com["metas"][0]["ritmo_mensal"] == "0.00"
    assert com["metas"][0]["projecao_chegada"] is None

    sem = rodar("meta.py", "--metas", str(GOLDEN / "metas.csv"), "--meta", "Reserva de emergência",
                "--acumulado", "18400", "--hoje", "2026-07-28")
    assert sem["metas"][0]["ritmo_mensal"] is None
    assert "movimentos.csv nao informado" in sem["metas"][0]["ritmo_motivo"]


def test_meta_atingida():
    r = rodar("meta.py", "--metas", str(GOLDEN / "metas.csv"), "--meta", "Reserva de emergência",
              "--acumulado", "30000", "--hoje", "2026-07-28")
    assert r["metas"][0]["situacao"] == "atingida"
    assert r["metas"][0]["falta"] == "0.00"


# --- entradas ruins param, nao chutam ------------------------------------------------------

@pytest.mark.parametrize("args", [
    ("juros_compostos.py", "projecao", "--aporte", "abc", "--meses", "12", "--taxas", "10"),
    ("juros_compostos.py", "projecao", "--aporte", "100", "--meses", "0", "--taxas", "10"),
    ("meta.py", "--metas", "/nao/existe.csv", "--acumulado", "100"),
    ("meta.py", "--metas", str(GOLDEN / "metas.csv"), "--acumulado", "100"),  # solto com 2 metas
])
def test_entrada_invalida_sai_1(args):
    assert "ERRO" in falhar(args[0], *args[1:])


# P1: expectativas calculadas sem usar helpers do produto.
@pytest.mark.parametrize("dia,esperado", [
    ("2026-02-03", "0.00"),  # aporte ja incorporado ao saldo inicial
    ("2026-02-12", "-200.00"),
    ("2026-02-25", "0.00"),  # aporte ainda fora do saldo final
])
def test_p1_rendimento_alinha_fluxos_aos_snapshots(tmp_path, dia, esperado):
    snaps = tmp_path / "snap.csv"
    snaps.write_text("data;ativo;saldo\n2026-02-08;Pote;1200,00\n2026-02-20;Pote;1200,00\n")
    movs = tmp_path / "mov.csv"
    movs.write_text(f"data;ativo;operacao;valor\n{dia};Pote;aporte;200,00\n")
    r = rodar("rendimento.py", "--snapshots", str(snaps), "--movimentos", str(movs),
              "--inicio", "2026-02-01", "--fim", "2026-02-28")
    assert r["total"]["rendimento"] == esperado
    assert r["por_ativo"][0]["rendimento"] == esperado
    if esperado == "0.00":
        assert r["movimentos_fora_do_intervalo"][0]["aportes"] == "200.00"
        assert r["movimentos_fora_do_intervalo"][0]["quantidade"] == 1


@pytest.mark.parametrize("dia", ["2026-02-08", "2026-02-20"])
def test_p1_rendimento_nao_inventa_ordem_intradiaria(tmp_path, dia):
    snaps = tmp_path / "snap.csv"
    snaps.write_text("data;ativo;saldo\n2026-02-08;Pote;1200,00\n2026-02-20;Pote;1200,00\n")
    movs = tmp_path / "mov.csv"
    movs.write_text(f"data;ativo;operacao;valor\n{dia};Pote;aporte;200,00\n")
    r = rodar("rendimento.py", "--snapshots", str(snaps), "--movimentos", str(movs))
    assert r["por_ativo"] == []
    assert r["sem_base_de_calculo"][0]["ativo"] == "Pote"
    assert "horario" in r["sem_base_de_calculo"][0]["motivo"]
    assert r["fora_do_calculo"]["aportes"] == "200.00"


def test_p1_rendimento_respeita_intervalo_de_cada_ativo(tmp_path):
    snaps = tmp_path / "snap.csv"
    snaps.write_text("data;ativo;saldo\n2026-02-08;A;1200,00\n2026-02-20;A;1200,00\n"
                     "2026-02-01;B;1200,00\n2026-02-28;B;1200,00\n")
    movs = tmp_path / "mov.csv"
    movs.write_text("data;ativo;operacao;valor\n2026-02-03;A;aporte;200,00\n2026-02-03;B;aporte;200,00\n")
    r = rodar("rendimento.py", "--snapshots", str(snaps), "--movimentos", str(movs))
    assert {a["ativo"]: a["rendimento"] for a in r["por_ativo"]} == {"A": "0.00", "B": "-200.00"}
    assert r["total"]["rendimento"] == "-200.00"


def test_p1_rendimento_preserva_fluxos_excluidos_por_tipo(tmp_path):
    snaps = tmp_path / "snap.csv"
    snaps.write_text("data;ativo;saldo\n2026-02-08;A;1200,00\n2026-02-20;A;1200,00\n")
    movs = tmp_path / "mov.csv"
    movs.write_text("data;ativo;operacao;valor\n2026-02-03;A;resgate;100,00\n"
                   "2026-02-25;A;provento;50,00\n2026-02-12;A;resgate;25,00\n")
    r = rodar("rendimento.py", "--snapshots", str(snaps), "--movimentos", str(movs))
    assert r["total"]["rendimento"] == "25.00"
    assert r["total"]["proventos"] == "0.00"
    excluido = r["movimentos_fora_do_intervalo"][0]
    assert (excluido["resgates"], excluido["proventos"], excluido["quantidade"]) == ("100.00", "50.00", 2)


def arquivos_metas_p1(tmp_path, varias=True):
    metas = tmp_path / "metas.csv"
    metas.write_text("meta;valor_alvo;data_alvo\nA;3600,00;2027-12-31\n" +
                    ("B;3600,00;2027-12-31\n" if varias else ""))
    movs = tmp_path / "mov.csv"
    movs.write_text("data;ativo;operacao;valor\n2026-01-05;Fundo;aporte;1200,00\n"
                   "2026-02-05;Fundo;aporte;1200,00\n2026-03-05;Fundo;aporte;1200,00\n")
    return metas, movs


def test_p1_meta_nao_multiplica_historico_global(tmp_path):
    metas, movs = arquivos_metas_p1(tmp_path)
    r = rodar("meta.py", "--metas", str(metas), "--movimentos", str(movs),
              "--acumulado", "A=0", "--acumulado", "B=0", "--hoje", "2026-09-09")
    assert len(r["metas"]) == 2
    for m in r["metas"]:
        assert m["progresso_pct"] == "0.00"
        assert m["ritmo_mensal"] is None
        assert m["projecao_chegada"] is None
        assert "recorte" in m["ritmo_motivo"]


def test_p1_meta_filtro_de_nome_nao_aloca_movimentos(tmp_path):
    metas, movs = arquivos_metas_p1(tmp_path)
    r = rodar("meta.py", "--metas", str(metas), "--meta", "A", "--movimentos", str(movs),
              "--acumulado", "0", "--hoje", "2026-09-09")
    assert r["metas"][0]["ritmo_mensal"] is None


def test_p1_meta_recorte_explicito_preserva_projecao_individual(tmp_path):
    metas, movs = arquivos_metas_p1(tmp_path)
    movs.write_text(movs.read_text().replace("1200,00", "300,00"))
    r = rodar("meta.py", "--metas", str(metas), "--meta", "A", "--movimentos", str(movs),
              "--movimentos-da-meta", "A", "--acumulado", "0", "--hoje", "2026-03-31")
    assert r["metas"][0]["ritmo_mensal"] == "300.00"
    assert r["metas"][0]["meses_no_ritmo"] == 12


def test_p1_meta_unica_preserva_historico_existente(tmp_path):
    metas, movs = arquivos_metas_p1(tmp_path, varias=False)
    r = rodar("meta.py", "--metas", str(metas), "--movimentos", str(movs),
              "--acumulado", "0", "--hoje", "2026-03-31")
    assert r["metas"][0]["ritmo_mensal"] == "1200.00"
    assert r["metas"][0]["meses_no_ritmo"] == 3


@pytest.mark.parametrize("extra", [
    ["--meta", "A", "--movimentos-da-meta", "B", "--acumulado", "0"],
    ["--movimentos-da-meta", "A", "--acumulado", "A=0", "--acumulado", "B=0"],
])
def test_p1_meta_recorte_incompativel_e_recusado(tmp_path, extra):
    metas, movs = arquivos_metas_p1(tmp_path)
    assert "recorte" in falhar("meta.py", "--metas", str(metas), "--movimentos", str(movs),
                              "--hoje", "2026-09-09", *extra)


@pytest.mark.parametrize("invalida", ["28/06/2026", "2026-9-30", "2026-02-30", "2026-13-45", "20260628"])
def test_datas_reais_canonicas(tmp_path, invalida):
    snaps = tmp_path / "snaps.csv"
    snaps.write_text(f"data;ativo;saldo\n{invalida};A;100\n2026-07-05;A;105\n")
    assert "AAAA-MM-DD" in falhar("rendimento.py", "--snapshots", str(snaps))
    assert "AAAA-MM-DD" in falhar("posicoes.py", "--carteira", str(snaps), "--print", str(snaps), "--data", invalida)
    metas, mov = arquivos_metas_p1(tmp_path, False)
    mov.write_text(f"data;ativo;operacao;valor\n{invalida};A;aporte;1\n")
    assert "linha 2" in falhar("meta.py", "--metas", str(metas), "--movimentos", str(mov), "--acumulado", "0")


def test_rendimento_sem_movimentos(tmp_path):
    snaps, mov = tmp_path / "s", tmp_path / "m"
    snaps.write_text("data;ativo;saldo\n2026-06-28;A;100\n2026-07-05;A;105\n")
    mov.write_text("data;ativo;operacao;valor\n")
    for args in ([], ["--movimentos", str(mov)]):
        r = rodar("rendimento.py", "--snapshots", str(snaps), *args)
        assert r["total"]["rendimento"] == "5.00"
    assert "--inicio" in falhar("rendimento.py", "--snapshots", str(snaps), "--inicio", "2026-02-29")
    for invalid in ("", "data;ativo\n"):
        mov.write_text(invalid)
        assert falhar("rendimento.py", "--snapshots", str(snaps), "--movimentos", str(mov))


@pytest.mark.parametrize("alvo", ["2026-02-28", "2026-02-01", "2026-01-31", "2026-01-30"])
def test_parcela_final(tmp_path, alvo):
    m = tmp_path / "m"
    m.write_text(f"meta;valor_alvo;data_alvo\nA;100;{alvo}\n")
    r = rodar("meta.py", "--metas", str(m), "--acumulado", "20", "--hoje", "2026-01-31")["metas"][0]
    if alvo < "2026-01-31":
        assert r["situacao"] == "prazo vencido"
    else:
        assert r["meses_ate_alvo"] == 1 and r["aporte_para_o_prazo_sem_juros"] == "80.00"


def test_janela_calendario_inclui_zeros_e_ignora_futuro(tmp_path):
    metas, mov = arquivos_metas_p1(tmp_path, False)
    def resultado():
        return rodar("meta.py", "--metas", str(metas), "--movimentos", str(mov),
                     "--acumulado", "0", "--hoje", "2026-09-09")["metas"][0]
    assert resultado()["projecao_chegada"] is None
    mov.write_text(mov.read_text() + "2026-07-03;A;aporte;900\n2026-09-09;A;resgate;30\n2026-09-10;A;aporte;500\n")
    assert resultado()["ritmo_mensal"] == "290.00"
    assert "2026-07" in resultado()["ritmo_motivo"]


@pytest.mark.parametrize("modo,flag", [("projecao", "--aporte"), ("objetivo", "--alvo")])
def test_taxas_decimais(modo, flag):
    args = ("juros_compostos.py", modo, flag, "1000", "--meses", "12", "--taxas")
    for taxas, esperado in [("8,5", ["8.50"]), ("8,5;10", ["8.50", "10.00"]), ("13,65", ["13.65"])]:
        assert [c["taxa_anual_pct"] for c in rodar(*args, taxas)["cenarios"]] == esperado
    assert ";" in falhar(*args, "8,5,10")


@pytest.mark.parametrize("alvo,meses,dias", [
    ("2026-08-15", 1, 13), ("2026-08-28", 0, 0), ("2026-08-29", -1, -1),
    ("2026-07-28", 1, 31), ("2026-02-01", 7, 208),
])
def test_atraso_compara_chegada_com_data_real(tmp_path, alvo, meses, dias):
    metas, mov = tmp_path / "metas", tmp_path / "movimentos"
    metas.write_text(f"meta;valor_alvo;data_alvo\nA;1000;{alvo}\n")
    mov.write_text("data;ativo;operacao;valor\n2026-05-05;X;aporte;300\n")
    r = rodar("meta.py", "--metas", str(metas), "--movimentos", str(mov),
              "--acumulado", "900", "--hoje", "2026-07-28")["metas"][0]
    assert r["projecao_chegada"] == "2026-08-28"
    assert r["atraso_meses"] == meses
    assert r["atraso_dias"] == dias


@pytest.mark.parametrize("valor,meses,chegada", [
    ("100", 6, "2027-01-28"), ("99,99", 7, "2027-02-28"), ("100,01", 6, "2027-01-28"),
])
def test_projecao_sem_arredondar_media_periodica(tmp_path, valor, meses, chegada):
    metas, mov = tmp_path / "metas", tmp_path / "movimentos"
    metas.write_text("meta;valor_alvo;data_alvo\nA;300;2027-01-28\n")
    mov.write_text(f"data;ativo;operacao;valor\n2026-05-05;X;aporte;{valor}\n")
    r = rodar("meta.py", "--metas", str(metas), "--movimentos", str(mov),
              "--acumulado", "100", "--hoje", "2026-07-28")["metas"][0]
    assert r["meses_no_ritmo"] == meses
    assert r["projecao_chegada"] == chegada


def test_alocacao_e_volumes_por_classe_separam_instantaneos_parciais(tmp_path):
    carteira, snaps, mov = (tmp_path / nome for nome in ("carteira", "snaps", "mov"))
    carteira.write_text("ativo;classe;instituicao;saldo\nA;fundo;X;20\nB;bolsa;X;60\nC;fundo;Y;20\n")
    snaps.write_text("data;ativo;saldo\n2026-01-01;A;10\n2026-01-01;B;40\n"
                     "2026-01-01;C;15\n2026-02-01;A;20\n2026-02-01;C;20\n")
    mov.write_text("data;ativo;operacao;valor\n2026-01-20;A;aporte;5\n"
                   "2026-01-15;B;provento;1\n2026-01-16;A;provento;2\n2026-02-15;A;provento;3\n")
    args = "--carteira", str(carteira), "--snapshots", str(snaps), "--movimentos", str(mov)
    r = rodar("rendimento.py", *args)
    assert r["carteira_atual"]["total"] == "100.00"
    assert r["carteira_atual"]["por_classe"]["fundo"] == {"saldo": "40.00", "pct": "40.00"}
    assert r["carteira_atual"]["por_instituicao"]["X"]["saldo"] == "80.00"
    cheia, parcial = r["evolucao_por_classe"]
    assert cheia["total"] == "65.00" and cheia["por_classe"]["fundo"] == "25.00"
    assert parcial["total"] is None and parcial["sem_snapshot"] == ["B"]
    assert parcial["por_classe"] == {"fundo": "40.00"}
    assert r["proventos_do_periodo"]["por_mes"] == {"2026-01": "3.00", "2026-02": "3.00"}
    assert r["proventos_do_periodo"]["por_ativo"] == {"A": "5.00", "B": "1.00"}
    assert r["total"]["proventos"] == "2.00"
    recorte = rodar("rendimento.py", *args, "--ativo", "A", "--fim", "2026-01-31")
    assert recorte["proventos_do_periodo"]["total"] == "2.00"
    assert recorte["carteira_atual"]["total"] == "20.00"


def test_proventos_avisam_operacoes_ignoradas_no_recorte_com_ou_sem_snapshots(tmp_path):
    mov, snaps = tmp_path / "mov", tmp_path / "snaps"
    mov.write_text("data;ativo;operacao;valor\n2026-01-02;A;Proventos;123,45\n"
                   "2026-01-03;A;;1\n2026-01-04;A;proventos;2\n2026-01-05;A;PROVENTO;7\n"
                   "2026-01-06;B;outra;3\n2026-02-01;A;futura;4\n")
    snaps.write_text("data;ativo;saldo\n2026-01-01;A;10\n2026-01-31;A;20\n")
    args = "--movimentos", str(mov), "--ativo", "A", "--fim", "2026-01-31"
    for extra in ((), ("--snapshots", str(snaps))):
        resultado = rodar("rendimento.py", *args, *extra)
        assert resultado["avisos"] == [
            "operacao nao reconhecida ignorada: (vazia)",
            "operacao nao reconhecida ignorada: proventos",
        ]
        assert resultado["proventos_do_periodo"]["total"] == "7.00"
    assert "avisos" not in rodar("rendimento.py", *args, "--inicio", "2026-01-05")


def test_carteira_sem_historico_com_total_zero(tmp_path):
    carteira = tmp_path / "carteira"
    carteira.write_text("ativo;classe;saldo\nA;bolsa;0\n")
    r = rodar("rendimento.py", "--carteira", str(carteira))
    assert r["carteira_atual"]["por_classe"]["bolsa"]["pct"] is None
    assert "total" not in r and "evolucao_por_classe" not in r
    carteira.write_text("ativo;classe;saldo\nA;bolsa;1\nA;bolsa;2\n")
    assert "duas vezes" in falhar("rendimento.py", "--carteira", str(carteira))


def test_evolucao_sem_classe_atual_e_sem_ordem_intradiaria(tmp_path):
    carteira, snaps = tmp_path / "carteira", tmp_path / "snaps"
    carteira.write_text("ativo;classe;saldo\nA;fundo;20\n")
    snaps.write_text("data;ativo;saldo\n2026-01-01;A;10\n2026-01-01;A;12\n"
                     "2026-01-01;B;5\n2026-02-01;A;20\n")
    r = rodar("rendimento.py", "--carteira", str(carteira), "--snapshots", str(snaps))
    inicial, final = r["evolucao_por_classe"]
    assert inicial["total"] is None and inicial["repetidos"] == ["A"]
    assert inicial["por_classe"] == {"(sem classe)": "5.00"}
    assert final["sem_snapshot"] == ["B"]
    assert {a["ativo"] for a in r["sem_base_de_calculo"]} == {"A", "B"}


def test_carteira_prazos_em_ano_bissexto_e_saldo_sem_data(tmp_path):
    carteira = tmp_path / "carteira"
    carteira.write_text("ativo;classe;saldo;vencimento;atualizado_em\n"
                        "A;renda-fixa;20;2025-02-28;2023-12-31\n"
                        "B;renda-fixa;10;2025-03-01;2024-01-01\n"
                        "C;bolsa;30;;\n")
    r = rodar("rendimento.py", "--carteira", str(carteira), "--hoje", "2024-02-29")["carteira_atual"]
    assert r["vencimentos_em_12_meses"] == {"A": "2025-02-28"}
    assert r["desatualizados"] == ["A"] and r["sem_atualizacao"] == ["C"]
    assert "AAAA-MM-DD" in falhar("rendimento.py", "--carteira", str(carteira), "--hoje", "2025-02-29")
