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


@pytest.mark.parametrize("inicial,meses,aporte", [("1000", "12", "1000.00"), ("0", "12", "1083.33"),
                                                  ("13000", "12", "0.00"), ("14000", "12", "0.00")])
def test_objetivo_com_taxa_zero_divide_o_que_falta(inicial, meses, aporte):
    """12.000,00 em 12 meses. Somar o que ja existe ao alvo daria 1.166,67, e nenhum teste via."""
    c, = rodar("juros_compostos.py", "objetivo", "--inicial", inicial, "--alvo", "13000",
               "--meses", meses, "--taxas", "0")["cenarios"]
    assert c["aporte_mensal_necessario_bruto"] == aporte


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
    # B saiu da carteira e nao tem snapshot depois: em fevereiro ele ja nao existia.
    assert final["sem_snapshot"] == [] and final["total"] == "20.00"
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


# --- sinal: o sentido vem de `operacao` (hestia-3) -------------------------------------------------

def carteira_de_um_ativo(tmp_path, movimento, saldo_final="8100,00"):
    snaps, mov = tmp_path / "snapshots.csv", tmp_path / "movimentos.csv"
    snaps.write_text(f"data;ativo;saldo\n2026-01-01;A;10000,00\n2026-01-31;A;{saldo_final}\n", encoding="utf-8")
    mov.write_text(f"data;ativo;operacao;valor\n{movimento}\n", encoding="utf-8")
    return "rendimento.py", "--snapshots", str(snaps), "--movimentos", str(mov)


def test_resgate_com_sinal_de_menos_para_em_vez_de_virar_prejuizo(tmp_path):
    """Extrato de corretora mostra resgate com menos. Gravado assim, um ganho de 100,00 saia como
    perda de 3.900,00, sem aviso."""
    certo = rodar(*carteira_de_um_ativo(tmp_path, "2026-01-15;A;resgate;2000,00"))
    assert certo["total"]["rendimento"] == "100.00"
    erro = falhar(*carteira_de_um_ativo(tmp_path, "2026-01-15;A;resgate;-2000,00"))
    assert "movimentos.csv, linha 2" in erro and "negativo" in erro and "`operacao`" in erro


def test_snapshot_negativo_para(tmp_path):
    erro = falhar(*carteira_de_um_ativo(tmp_path, "2026-01-15;A;resgate;2000,00", saldo_final="-8100,00"))
    assert "snapshots.csv, linha 3" in erro and "negativo" in erro


def test_carteira_com_saldo_negativo_para(tmp_path):
    """Com A 10.000,00 e B -5.000,00, a alocacao saia com total de 5.000,00."""
    cart = escrever(tmp_path / "c", "ativo;classe;saldo", "A;bolsa;10000,00", "B;bolsa;-5000,00")
    erro = falhar("rendimento.py", "--carteira", cart)
    assert "carteira.csv, linha 3" in erro and "saldo" in erro and "negativo" in erro


def test_meta_com_valor_negativo_para(tmp_path):
    """Um resgate negativo contava como aporte: a chegada pulava de 2027-09 para 2027-02."""
    metas, mov = tmp_path / "metas.csv", tmp_path / "movimentos.csv"
    linhas = "data;ativo;operacao;valor\n2026-05-05;A;aporte;3000,00\n2026-06-05;A;aporte;3000,00\n2026-07-05;A;resgate;"
    args = ("meta.py", "--metas", str(metas), "--movimentos", str(mov), "--hoje", "2026-07-28", "--acumulado")
    metas.write_text("meta;valor_alvo;data_alvo;aporte_mensal_planejado\nM;30000,00;2027-12-31;800,00\n", encoding="utf-8")
    mov.write_text(linhas + "2000,00\n", encoding="utf-8")
    assert rodar(*args, "12000,00")["metas"][0]["projecao_chegada"] == "2027-09-28"
    assert "--acumulado" in falhar(*args[:-1], "--acumulado=-12000,00")
    assert "--acumulado[M]" in falhar(*args, "M=-12000,00")
    mov.write_text(linhas + "-2000,00\n", encoding="utf-8")
    assert "movimentos.csv, linha 4" in falhar(*args, "12000,00")
    for campo, linha in (("valor_alvo", "M;-30000,00;2027-12-31;800,00"),
                         ("aporte_mensal_planejado", "M;30000,00;2027-12-31;-800,00")):
        metas.write_text(f"meta;valor_alvo;data_alvo;aporte_mensal_planejado\n{linha}\n", encoding="utf-8")
        erro = falhar(*args, "12000,00")
        assert "metas.csv, linha 2" in erro and campo in erro and "negativo" in erro


# --- o mesmo ativo com outra grafia (hestia-6) -------------------------------------------------------

def escrever(caminho, cabecalho, *linhas):
    caminho.write_text("\n".join([cabecalho, *linhas]) + "\n", encoding="utf-8")
    return str(caminho)


def test_ativo_com_outra_caixa_acento_ou_espaco_e_o_mesmo_ativo(tmp_path):
    """'TESOURO SELIC' no movimento e 'Tesouro Selic' no snapshot davam -1900,00 no lugar de 100,00."""
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-01-01;Tesouro Selic;10000,00",
                     "2026-01-31;tesouro  sélic;12100,00")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-01-15;TESOURO SELIC;aporte;2000,00")
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs)
    assert r["total"]["rendimento"] == "100.00" and "sem_base_de_calculo" not in r
    assert r["grafias_unidas"] == [{"ativo": "Tesouro Selic", "grafias": [
        "TESOURO SELIC", "Tesouro Selic", "tesouro  sélic"]}]
    # Com a carteira, vale a grafia do cadastro.
    cart = escrever(tmp_path / "c", "ativo;classe;saldo", "Tesouro Selic;renda-fixa;12100,00")
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs, "--carteira", cart, "--ativo", "tesouro selic")
    assert [a["ativo"] for a in r["por_ativo"]] == ["Tesouro Selic"]
    assert r["carteira_atual"]["total"] == "12100.00"
    assert [d["total"] for d in r["evolucao_por_classe"]] == ["10000.00", "12100.00"]


def test_vale_a_grafia_da_carteira_mesmo_quando_ela_e_a_menos_usada(tmp_path):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-01-31;ivvb11;9", "2026-02-28;ivvb11;10")
    cart = escrever(tmp_path / "c", "ativo;classe;saldo", "IVVB11;bolsa;10")
    r = rodar("rendimento.py", "--snapshots", snaps, "--carteira", cart)
    assert [(d["por_classe"], d["total"]) for d in r["evolucao_por_classe"]] == [
        ({"bolsa": "9.00"}, "9.00"), ({"bolsa": "10.00"}, "10.00")]
    assert r["grafias_unidas"] == [{"ativo": "IVVB11", "grafias": ["IVVB11", "ivvb11"]}]


def test_grafia_unica_nao_gera_aviso_e_nomes_diferentes_nao_se_juntam(tmp_path):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-01-01;CDB A;100", "2026-01-31;CDB A;110",
                     "2026-01-01;CDB AB;200", "2026-01-31;CDB AB;220")
    r = rodar("rendimento.py", "--snapshots", snaps)
    assert "grafias_unidas" not in r
    assert {a["ativo"]: a["rendimento"] for a in r["por_ativo"]} == {"CDB A": "10.00", "CDB AB": "20.00"}


def test_carteira_com_o_mesmo_ativo_em_duas_grafias_para(tmp_path):
    cart = escrever(tmp_path / "c", "ativo;classe;saldo", "IVVB11;bolsa;10", "ivvb11;bolsa;20")
    erro = falhar("rendimento.py", "--carteira", cart)
    assert "duas vezes" in erro and "'IVVB11'" in erro and "'ivvb11'" in erro


# --- snapshot da vespera (hestia-7) ------------------------------------------------------------------

@pytest.mark.parametrize("inicio,rendimento,sugerido", [
    ("2026-07-01", None, "2026-06-30"),        # so o print de 31/07 cai no periodo
    ("2026-05-01", "200.00", "2026-04-30"),    # sem abril, falta o rendimento de maio
    ("2026-04-30", "300.00", None),            # o print cai no proprio inicio
    (None, "300.00", None),
])
def test_periodo_que_comeca_no_dia_1_avisa_do_snapshot_da_vespera(tmp_path, inicio, rendimento, sugerido):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-04-30;A;1000", "2026-05-31;A;1100",
                     "2026-06-30;A;1200", "2026-07-31;A;1300")
    args = ("rendimento.py", "--snapshots", snaps, "--fim", "2026-07-31")
    r = rodar(*args, *(("--inicio", inicio) if inicio else ()))
    assert r["total"]["rendimento"] == rendimento
    if sugerido is None:
        assert "snapshot_antes_do_inicio" not in r
    else:
        aviso = r["snapshot_antes_do_inicio"]
        assert aviso["inicio_sugerido"] == sugerido and aviso["ativos"] == {"A": sugerido}
        # A sugestao resolve: com ela o periodo inteiro entra na conta, e o aviso some.
        cheio = rodar(*args, "--inicio", sugerido)
        assert cheio["total"]["rendimento"] is not None and "snapshot_antes_do_inicio" not in cheio


def test_sugestao_usa_a_vespera_mais_proxima_sem_esticar_o_periodo_dos_outros(tmp_path):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2025-01-31;B;10", "2026-06-30;A;1000",
                     "2026-07-31;A;1100", "2026-07-31;B;12")
    aviso = rodar("rendimento.py", "--snapshots", snaps, "--inicio", "2026-07-01")["snapshot_antes_do_inicio"]
    assert aviso["inicio_sugerido"] == "2026-06-30"
    assert aviso["ativos"] == {"A": "2026-06-30", "B": "2025-01-31"}


def test_vespera_tao_perto_quanto_o_primeiro_print_de_dentro_tambem_e_avisada(tmp_path):
    """Print em 30/06 e outro em 02/07: o rendimento de julho saia pela metade, sem aviso."""
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-06-30;A;1000", "2026-07-02;A;1100", "2026-07-31;A;1200")
    r = rodar("rendimento.py", "--snapshots", snaps, "--inicio", "2026-07-01")
    assert r["total"]["rendimento"] == "100.00"
    assert r["snapshot_antes_do_inicio"]["inicio_sugerido"] == "2026-06-30"


def test_ativo_so_com_print_anterior_ao_periodo_aparece_sem_base(tmp_path):
    """Ele sumia da saida, e `cobertura` dizia que o resto estava em fora_do_calculo."""
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2024-01-31;Vendido;70", "2025-01-31;Encerrado;50",
                     "2025-06-30;Encerrado;0", "2026-06-30;C;1000", "2026-07-01;A;10", "2026-07-31;A;20",
                     "2026-08-31;So depois;5")
    args = ("rendimento.py", "--snapshots", snaps, "--inicio", "2026-07-01", "--fim", "2026-07-31")
    r = rodar(*args)
    assert [(i["ativo"], i["snapshots_no_periodo"]) for i in r["sem_base_de_calculo"]] == [("C", 0), ("Vendido", 0)]
    assert r["total"]["rendimento"] == "10.00"
    # Com a carteira, quem ja saiu dela nao volta a cada analise. Saldo zero encerra sem precisar dela.
    cart = escrever(tmp_path / "c", "ativo;classe;saldo", "A;bolsa;20", "C;bolsa;1000")
    r = rodar(*args, "--carteira", cart)
    assert [i["ativo"] for i in r["sem_base_de_calculo"]] == ["C"]


def test_snapshot_antigo_distante_nao_vira_sugestao(tmp_path):
    """Print todo dia 5: comecar 26 dias antes piora o recorte de julho, que ja tem 2 prints."""
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-06-05;A;1000", "2026-07-05;A;1100", "2026-08-05;A;1200")
    r = rodar("rendimento.py", "--snapshots", snaps, "--inicio", "2026-07-01")
    assert r["total"]["rendimento"] == "100.00" and "snapshot_antes_do_inicio" not in r


@pytest.mark.parametrize("dia", ["01", "05", "14"])
def test_unico_print_no_comeco_do_periodo_pede_o_do_fim_e_nao_o_mes_anterior(tmp_path, dia):
    """O unico print de julho e o do comeco. Recuar dava 100,00, que e o rendimento de junho; o de julho e 200,00."""
    linhas = [f"2026-06-{dia};A;1000", f"2026-07-{dia};A;1100", f"2026-08-{dia};A;1300", f"2026-09-{dia};A;1700"]
    args = ("--inicio", "2026-07-01", "--fim")
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", *linhas)
    r = rodar("rendimento.py", "--snapshots", snaps, *args, "2026-07-31")
    assert r["total"]["rendimento"] is None and "snapshot_antes_do_inicio" not in r
    aviso = r["falta_snapshot_no_fim"]
    assert (aviso["fim_sugerido"], aviso["ativos"]) == (f"2026-08-{dia}", {"A": f"2026-08-{dia}"})
    # A sugestao resolve, e o aviso some.
    cheio = rodar("rendimento.py", "--snapshots", snaps, *args, aviso["fim_sugerido"])
    assert cheio["total"]["rendimento"] == "200.00"
    assert not {"falta_snapshot_no_fim", "snapshot_antes_do_inicio"} & set(cheio)
    # Sem print depois, falta tirar um: nao ha data para sugerir.
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", *linhas[:2])
    r = rodar("rendimento.py", "--snapshots", snaps, *args, "2026-07-31")
    assert "snapshot_antes_do_inicio" not in r
    assert "fim_sugerido" not in r["falta_snapshot_no_fim"] and r["falta_snapshot_no_fim"]["ativos"] == {"A": None}


@pytest.mark.parametrize("prints,extra,antes,falta_fim", [
    # Mes em curso: de 30/06 a 10/07 quase tudo e julho, e recuar continua sendo a melhor conta.
    (("2026-06-30", "2026-07-10"), ("--fim", "2026-07-31"), "2026-06-30", None),
    # Perto do fim, o print serve de ultimo: falta o do comeco, mesmo que o anterior seja velho.
    (("2026-01-31", "2026-07-31"), ("--fim", "2026-07-31"), "2026-01-31", None),
    (("2026-06-16", "2026-07-16", "2026-08-16"), ("--fim", "2026-07-31"), "2026-06-16", None),
    # Sem print anterior, o do fim e o unico que da para sugerir.
    (("2026-07-01", "2026-08-01"), ("--fim", "2026-07-31"), None, {"A": "2026-08-01"}),
    # Sem --fim nao ha distancia ate o fim. Print no proprio inicio nao deixa nada do periodo para tras.
    (("2026-06-01", "2026-07-01"), (), None, {"A": None}),
    (("2026-06-05", "2026-07-05"), (), "2026-06-05", None),
])
def test_print_que_falta_e_o_do_lado_mais_longe(tmp_path, prints, extra, antes, falta_fim):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", *(f"{d};A;{1000 + i}" for i, d in enumerate(prints)))
    r = rodar("rendimento.py", "--snapshots", snaps, "--inicio", "2026-07-01", *extra)
    assert r.get("snapshot_antes_do_inicio", {}).get("inicio_sugerido") == antes
    assert r.get("falta_snapshot_no_fim", {}).get("ativos") == falta_fim


def test_fim_sugerido_e_o_mais_proximo_e_cada_ativo_fica_com_a_sua_data(tmp_path):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-07-01;A;1", "2026-09-30;A;2", "2026-07-02;B;1", "2026-08-02;B;2",
                     "2026-07-03;C;1", "2026-06-30;D;1", "2026-07-31;D;2")
    r = rodar("rendimento.py", "--snapshots", snaps, "--inicio", "2026-07-01", "--fim", "2026-07-31")
    aviso = r["falta_snapshot_no_fim"]
    assert (aviso["fim_sugerido"], aviso["ativos"]) == ("2026-08-02", {"A": "2026-09-30", "B": "2026-08-02", "C": None})
    assert r["snapshot_antes_do_inicio"]["ativos"] == {"D": "2026-06-30"}


# --- aporte no dia do print (hestia-22) ----------------------------------------------------------------

COM_RESPOSTA = "data;ativo;saldo;inclui_movimentos_do_dia"


@pytest.mark.parametrize("resposta, saldos", [
    ("sim", ("1000", "2010", "3030", "4060")),   # aporta e depois tira o print
    ("nao", ("0", "1010", "2030", "3060")),      # tira o print e depois aporta
])
def test_aportar_e_mandar_o_print_todo_dia_10_tem_rendimento(tmp_path, resposta, saldos):
    """O habito mais natural deixava o ativo fora da conta para sempre: rendimento 0.00 depois de 4 meses."""
    dias = [f"2026-{mes:02d}-10" for mes in range(4, 8)]
    snaps = escrever(tmp_path / "s", COM_RESPOSTA, *(f"{d};CDB;{s};{resposta}" for d, s in zip(dias, saldos)))
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", *(f"{d};CDB;aporte;1000,00" for d in dias))
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs)
    assert r["total"]["rendimento"] == "60.00" and r["total"]["aportes"] == "3000.00"
    assert "sem_base_de_calculo" not in r
    fora, = r["movimentos_fora_do_intervalo"]
    assert (fora["ativo"], fora["aportes"], fora["quantidade"]) == ("CDB", "1000.00", 1)


@pytest.mark.parametrize("dia, no_primeiro, no_ultimo, rendimento", [
    ("2026-02-08", "sim", "", "0.00"), ("2026-02-08", "nao", "", "-200.00"),
    ("2026-02-20", "", "sim", "-200.00"), ("2026-02-20", "", "nao", "0.00"),
    ("2026-02-08", "SIM", "nao", "0.00"), ("2026-02-20", "sim", "Não", "0.00"),
    # Sem resposta naquele dia, a do outro print nao serve.
    ("2026-02-08", "", "sim", None), ("2026-02-20", "nao", "", None), ("2026-02-08", "talvez", "", None),
])
def test_a_resposta_gravada_com_o_print_diz_de_que_lado_fica_o_movimento(tmp_path, dia, no_primeiro, no_ultimo, rendimento):
    snaps = escrever(tmp_path / "s", COM_RESPOSTA, f"2026-02-08;Pote;1200,00;{no_primeiro}", f"2026-02-20;Pote;1200,00;{no_ultimo}")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", f"{dia};Pote;aporte;200,00")
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs)
    assert r["total"]["rendimento"] == rendimento
    if rendimento is None:
        item, = r["sem_base_de_calculo"]
        assert item["dias_sem_resposta"] == [dia] and "horario" in item["motivo"]


def test_provento_no_dia_do_print_nao_tira_o_ativo_da_conta(tmp_path):
    """A formula nao usa provento, e aporte de zero nao muda saldo: nao ha ordem para descobrir."""
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-06-30;FII;1000,00", "2026-07-31;FII;1030,00")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-06-30;FII;provento;8,00", "2026-07-31;FII;provento;9,00",
                    "2026-07-31;FII;aporte;0,00")
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs)
    assert (r["total"]["rendimento"], r["total"]["proventos"]) == ("30.00", "17.00")


# --- aporte que so foi para o orcamento (hestia-23) ------------------------------------------------------

def test_saldo_que_muda_sem_movimento_pede_conferencia(tmp_path):
    """2.000 aportados pelo orcamento saiam como 201% de rendimento, sem aviso, porque outro ativo tinha movimento."""
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-06-30;CDB;1000", "2026-07-31;CDB;3010",
                     "2026-06-30;FII;1000", "2026-07-31;FII;990", "2026-06-30;Parado;500", "2026-07-31;Parado;500",
                     "2026-06-30;ETF;1000", "2026-07-31;ETF;1600", "2026-06-30;LCI;1000", "2026-07-31;LCI;510",
                     "2026-06-30;Novo;0", "2026-07-31;Novo;50", "2026-06-30;Tesouro;100000", "2026-07-31;Tesouro;100900")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-07-10;ETF;aporte;500", "2026-07-10;LCI;resgate;500",
                    "2026-07-15;FII;provento;8")
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs)
    aviso = r["saldo_mudou_sem_movimento"]
    # Pelo tamanho do percentual, para cima ou para baixo. Provento nao explica saldo, e quem partiu do zero nao tem percentual.
    assert aviso["ativos"] == ["Novo", "CDB", "FII", "Tesouro"]
    assert "so rendeu" in aviso["motivo"] and "confira" in aviso["motivo"]
    cdb = next(a for a in r["por_ativo"] if a["ativo"] == "CDB")
    assert cdb["rendimento_pct_sobre_base"] == "201.00"
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-07-10;CDB;aporte;2000")
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs, "--ativo", "CDB")
    assert r["total"]["rendimento"] == "10.00" and "saldo_mudou_sem_movimento" not in r


# --- falta de base e nome inexistente (hestia-8) -------------------------------------------------------

def test_ativo_que_nao_existe_em_arquivo_nenhum_para(tmp_path):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-01-01;CDB;100", "2026-01-31;CDB;110")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2025-01-15;FII;provento;5")
    cart = escrever(tmp_path / "c", "ativo;classe;saldo", "ETF;bolsa;10")
    todos = ("rendimento.py", "--snapshots", snaps, "--movimentos", movs, "--carteira", cart, "--inicio", "2026-01-01")
    erro = falhar(*todos, "--ativo", "CDB X")
    assert "--ativo" in erro and "'CDB X'" in erro and "CDB, ETF, FII" in erro
    # Existe em algum arquivo, mesmo fora do periodo: nao e erro de nome.
    for nome in ("CDB", "ETF", "FII"):
        rodar(*todos, "--ativo", nome)


def test_sem_nenhum_ativo_com_base_o_total_e_null_com_motivo(tmp_path):
    """0,00 le como 'nao rendeu'. A verdade e que nada foi calculado."""
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-01-31;CDB;110")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-01-15;CDB;aporte;10")
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs)
    total = r["total"]
    assert "2+ snapshots" in total.pop("motivo") and total.pop("cobertura")
    assert set(total) == {"saldo_inicial", "saldo_final", "aportes", "resgates", "proventos", "rendimento",
                          "rendimento_pct_sobre_base"}
    assert set(total.values()) == {None}
    assert r["fora_do_calculo"]["aportes"] == "10.00"


# --- troca de ativo na evolucao (hestia-9) ---------------------------------------------------------------

def test_troca_de_ativo_nao_apaga_o_total_da_evolucao(tmp_path):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo",
                     "2026-01-31;CDB;100", "2026-01-31;ETF;50", "2026-02-28;CDB;110", "2026-02-28;ETF;55",
                     "2026-03-31;ETF;60", "2026-03-31;FII;120", "2026-04-30;ETF;65", "2026-04-30;FII;125")
    cart = escrever(tmp_path / "c", "ativo;classe;saldo", "ETF;bolsa;65", "FII;bolsa;125")
    args = ("rendimento.py", "--snapshots", snaps, "--carteira", cart)
    r = rodar(*args)["evolucao_por_classe"]
    assert [(d["data"], d["total"], d["sem_snapshot"]) for d in r] == [
        ("2026-01-31", "150.00", []), ("2026-02-28", "165.00", []),
        ("2026-03-31", "180.00", []), ("2026-04-30", "190.00", [])]
    # Quem ficou fora sem nenhum sinal de que existia sai dito: se ja existia, aquele total esta incompleto.
    assert [d["presumidos_inexistentes"] for d in r] == [["FII"], ["FII"], ["CDB"], ["CDB"]]


def test_ativo_que_some_de_um_print_e_volta_deixa_a_data_sem_total(tmp_path):
    """O CDB nao esta mais na carteira. O recorte de datas nao pode esconder que ele voltou depois."""
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-01-31;A;1", "2026-01-31;CDB;5", "2026-02-28;A;1",
                     "2026-03-31;A;1", "2026-03-31;CDB;6")
    cart = escrever(tmp_path / "c", "ativo;classe;saldo", "A;bolsa;1")
    args = ("rendimento.py", "--snapshots", snaps, "--carteira", cart)
    assert [(d["total"], d["sem_snapshot"]) for d in rodar(*args)["evolucao_por_classe"]] == [
        ("6.00", []), (None, ["CDB"]), ("7.00", [])]
    fevereiro, = rodar(*args, "--inicio", "2026-02-01", "--fim", "2026-02-28")["evolucao_por_classe"]
    assert (fevereiro["total"], fevereiro["sem_snapshot"]) == (None, ["CDB"])


@pytest.mark.parametrize("snapshots,movimentos,carteira,sem_total,presumidos", [
    # Comprado em abril e so fotografado em julho: em abril ele ja existia.
    (("2026-07-31;X;5000",), ("2026-04-10;X;aporte;4800",), "5000;2026-07-31", ["2026-04-30", "2026-05-31", "2026-06-30"], []),
    (("2026-07-31;X;5000",), ("2026-05-10;X;provento;8",), "5000;2026-07-31", ["2026-05-31", "2026-06-30"], ["2026-04-30"]),
    # O primeiro aporte diz quando comecou: antes dele nao ha o que avisar.
    (("2026-07-31;X;5000",), ("2026-06-10;X;aporte;4800",), "5000;2026-07-31", ["2026-06-30"], []),
    # Vendido em julho e ja fora da carteira: em junho ele ainda existia.
    (("2026-04-30;X;5000", "2026-05-31;X;5000"), ("2026-07-20;X;resgate;5100",), None, ["2026-06-30"], []),
    # Provento pago depois da venda nao prova que o ativo ainda estava la.
    (("2026-04-30;X;5000", "2026-05-31;X;5000"), ("2026-07-20;X;provento;9",), None, [], ["2026-06-30", "2026-07-31"]),
    # Nunca fotografado, mas comprado e vendido no arquivo de movimentos.
    ((), ("2026-05-10;X;aporte;100", "2026-07-10;X;resgate;101"), None, ["2026-05-31", "2026-06-30"], []),
    # Movimento no proprio dia do print: a ordem nao e verificavel, entao nao derruba o total.
    (("2026-06-30;X;5000",), ("2026-05-31;X;aporte;4800",), "5000;2026-07-31", ["2026-07-31"], ["2026-05-31"]),
    # Zerado em abril e recomprado: a carteira de 15/06 prova que em 30/06 ele existia de novo. Em 31/05, ninguem sabe.
    (("2026-04-30;X;0",), (), "5000;2026-06-15", ["2026-06-30", "2026-07-31"], ["2026-05-31"]),
    # Zerado depois da ultima atualizacao da carteira: a linha dela e que ficou velha.
    (("2026-04-30;X;5000", "2026-06-30;X;0"), (), "5000;2026-05-10", ["2026-05-31"], []),
    (("2026-04-30;X;5000", "2026-06-30;X;0"), (), "5000;", ["2026-05-31"], []),
    # Na carteira e nunca fotografado: `atualizado_em` prova que existia dali em diante, e so.
    ((), (), "5000;2026-06-10", ["2026-06-30", "2026-07-31"], ["2026-04-30", "2026-05-31"]),
    ((), (), "5000;2026-06-30", ["2026-06-30", "2026-07-31"], ["2026-04-30", "2026-05-31"]),
    ((), (), "5000;", [], ["2026-04-30", "2026-05-31", "2026-06-30", "2026-07-31"]),
    ((), (), "0;2026-06-10", [], ["2026-04-30", "2026-05-31", "2026-06-30", "2026-07-31"]),
    # Um aporte pequeno nao explica o primeiro saldo: o ativo ja existia, e as datas antes dele saiam caladas.
    (("2026-07-31;X;5200",), ("2026-06-10;X;aporte;200",), "5200;2026-07-31", ["2026-06-30"], ["2026-04-30", "2026-05-31"]),
    (("2026-07-31;X;5600",), ("2026-05-10;X;aporte;200", "2026-06-10;X;aporte;200", "2026-07-10;X;aporte;200"),
     "5600;2026-07-31", ["2026-05-31", "2026-06-30"], ["2026-04-30"]),
    (("2026-07-31;X;5200",), ("2026-06-10;X;aporte;0",), "5200;2026-07-31", ["2026-06-30"], ["2026-04-30", "2026-05-31"]),
    # O que ja saiu tambem precisa caber no que entrou.
    (("2026-07-31;X;100",), ("2026-06-10;X;aporte;200", "2026-06-20;X;resgate;5000"), "100;2026-07-31",
     ["2026-06-30"], ["2026-04-30", "2026-05-31"]),
    ((), ("2026-05-10;X;aporte;200", "2026-07-10;X;resgate;5300"), None, ["2026-05-31", "2026-06-30"], ["2026-04-30", "2026-07-31"]),
    # Sem saldo em arquivo nenhum, so a conta fechada (tudo o que entrou saiu) dispensa o aviso.
    ((), ("2026-05-10;X;aporte;1000", "2026-06-10;X;resgate;300"), None, ["2026-05-31"], ["2026-04-30", "2026-06-30", "2026-07-31"]),
    ((), ("2026-06-10;X;aporte;200",), None, [], ["2026-04-30", "2026-05-31", "2026-06-30", "2026-07-31"]),
    ((), ("2026-06-10;X;resgate;200",), None, [], ["2026-04-30", "2026-05-31", "2026-06-30", "2026-07-31"]),
    # Movimento no dia do print de outro ativo: sem horario, ele podia estar la.
    (("2026-07-31;X;5000",), ("2026-05-31;X;resgate;4000", "2026-06-10;X;aporte;4800"), "5000;2026-07-31",
     ["2026-06-30"], ["2026-04-30", "2026-05-31"]),
    (("2026-04-30;X;0", "2026-06-30;X;0"), ("2026-05-31;X;aporte;200",), None, [], ["2026-05-31"]),
    # Sem print, o saldo que o aporte tem de explicar e o da carteira, com ou sem data.
    ((), ("2026-06-10;X;aporte;200",), "5200;2026-07-31", ["2026-06-30", "2026-07-31"], ["2026-04-30", "2026-05-31"]),
    ((), ("2026-06-10;X;aporte;200",), "5200;", ["2026-06-30", "2026-07-31"], ["2026-04-30", "2026-05-31"]),
    ((), ("2026-06-10;X;aporte;5000",), "5200;", ["2026-06-30", "2026-07-31"], []),
    # Ate 10% acima do que entrou ainda passa por rendimento.
    (("2026-07-31;X;5500",), ("2026-06-10;X;aporte;5000",), "5500;2026-07-31", ["2026-06-30"], []),
    (("2026-07-31;X;5500,01",), ("2026-06-10;X;aporte;5000",), "5500,01;2026-07-31", ["2026-06-30"], ["2026-04-30", "2026-05-31"]),
    # Resgate parcial tambem nao encerra, e um aporte depois do ultimo print entra no que falta sair.
    (("2026-04-30;X;5000",), ("2026-05-10;X;resgate;200",), None, [], ["2026-05-31", "2026-06-30", "2026-07-31"]),
    (("2026-04-30;X;5000",), ("2026-05-05;X;aporte;1000", "2026-05-10;X;resgate;5000"), None, [],
     ["2026-05-31", "2026-06-30", "2026-07-31"]),
    (("2026-04-30;X;5500",), ("2026-05-10;X;resgate;5000",), None, [], []),
    (("2026-04-30;X;5500,01",), ("2026-05-10;X;resgate;5000",), None, [], ["2026-05-31", "2026-06-30", "2026-07-31"]),
    # Zerado que volta: com o aporte da volta anotado, a data de antes dele nao tem duvida.
    (("2026-04-30;X;0", "2026-07-31;X;5000"), ("2026-06-10;X;aporte;4800",), "5000;2026-07-31", ["2026-06-30"], []),
    (("2026-04-30;X;0", "2026-07-31;X;5000"), ("2026-06-10;X;aporte;200",), "5000;2026-07-31", ["2026-06-30"], ["2026-05-31"]),
    # Quem resgatou depois do zero tinha voltado, mesmo sem o aporte da volta anotado.
    (("2026-04-30;X;0",), ("2026-07-10;X;resgate;5000",), None, [], ["2026-05-31", "2026-06-30"]),
    # Provento pago depois da venda nao traz o ativo de volta: nem como duvida, nem apagando o total de quem recomprou.
    (("2026-04-30;X;5000",), ("2026-05-10;X;resgate;5000", "2026-06-15;X;provento;20"), None, [], []),
    (("2026-04-30;X;5000", "2026-05-31;X;0", "2026-07-31;X;5000"), ("2026-06-15;X;provento;20", "2026-07-10;X;aporte;5000"),
     "5000;2026-07-31", [], []),
])
def test_total_da_evolucao_usa_tudo_o_que_prova_que_o_ativo_existia(
        tmp_path, snapshots, movimentos, carteira, sem_total, presumidos):
    """Um total sem o ativo que ja existia parecia completo: o patrimonio saltava 5.000,00 em julho."""
    dias = ("2026-04-30", "2026-05-31", "2026-06-30", "2026-07-31")
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", *(f"{d};A;100" for d in dias), *snapshots)
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-04-01;A;aporte;100", *movimentos)
    cart = escrever(tmp_path / "c", "ativo;classe;saldo;atualizado_em", "A;bolsa;100;2026-07-31",
                    *([f"X;bolsa;{carteira}"] if carteira else []))
    args = ("rendimento.py", "--snapshots", snaps, "--movimentos", movs, "--carteira", cart)
    r = rodar(*args)["evolucao_por_classe"]
    assert [d["data"] for d in r if d["sem_snapshot"] == ["X"]] == sem_total
    assert [d["data"] for d in r if d["total"] is None] == sem_total
    assert [d["data"] for d in r if d["presumidos_inexistentes"] == ["X"]] == presumidos
    # O recorte de datas nao muda a resposta: o que prova pode estar fora dele.
    assert rodar(*args, "--inicio", "2026-06-01", "--fim", "2026-06-30")["evolucao_por_classe"] == [
        d for d in r if d["data"] == "2026-06-30"]


@pytest.mark.parametrize("resposta,presumidos", [("sim", []), ("nao", ["X"]), ("", ["X"])])
def test_aporte_no_dia_do_primeiro_print_so_explica_o_saldo_que_ja_o_trazia(tmp_path, resposta, presumidos):
    """Se o saldo de 5.000,00 ainda nao trazia o aporte do dia, ele ja estava la. Sem resposta, tambem se avisa."""
    snaps = escrever(tmp_path / "s", COM_RESPOSTA, "2026-05-31;A;100;", "2026-06-30;A;100;", f"2026-06-30;X;5000;{resposta}")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-06-30;X;aporte;5000")
    cart = escrever(tmp_path / "c", "ativo;classe;saldo;atualizado_em", "A;bolsa;100;2026-06-30", "X;bolsa;5000;2026-06-30")
    maio, junho = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs, "--carteira", cart)["evolucao_por_classe"]
    assert (maio["total"], maio["sem_snapshot"], maio["presumidos_inexistentes"]) == ("100.00", [], presumidos)
    assert junho["total"] == "5100.00"


@pytest.mark.parametrize("resposta,presumidos", [("nao", []), ("sim", ["X"]), ("", ["X"])])
def test_resgate_no_dia_do_ultimo_print_so_encerra_o_que_ainda_estava_no_saldo(tmp_path, resposta, presumidos):
    """Se o saldo de 5.000,00 ja vinha sem o resgate do dia, ele continuou la. Sem resposta, tambem se avisa."""
    snaps = escrever(tmp_path / "s", COM_RESPOSTA, "2026-05-31;A;100;", f"2026-05-31;X;5000;{resposta}", "2026-06-30;A;100;")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-05-31;X;resgate;5000")
    cart = escrever(tmp_path / "c", "ativo;classe;saldo;atualizado_em", "A;bolsa;100;2026-06-30")
    maio, junho = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs, "--carteira", cart)["evolucao_por_classe"]
    assert (junho["total"], junho["sem_snapshot"], junho["presumidos_inexistentes"]) == ("100.00", [], presumidos)
    assert maio["total"] == "5100.00"


@pytest.mark.parametrize("linhas,carteira,sem_snapshot", [
    # Print de so um dos dois ativos que existiam: o total continua indisponivel.
    (("2026-01-31;A;1", "2026-01-31;B;2", "2026-02-28;A;1", "2026-03-31;A;1", "2026-03-31;B;2"), ("A;2026-03-31", "B;2026-03-31"), [[], ["B"], []]),
    # Encerramento registrado com saldo zero vale mesmo com o ativo ainda na carteira.
    (("2026-01-31;A;1", "2026-01-31;B;2", "2026-02-28;A;1", "2026-02-28;B;0", "2026-03-31;A;1"), ("A;2026-03-31", "B;2026-02-10"), [[], [], []]),
    # Zerou e voltou: no intervalo ele nao existia.
    (("2026-01-31;A;1", "2026-01-31;B;0", "2026-02-28;A;1", "2026-03-31;A;1", "2026-03-31;B;2"), ("A;2026-03-31", "B;2026-03-31"), [[], [], []]),
    # Na carteira e sem snapshot nenhum: a data da linha prova que ele existia dali em diante.
    (("2026-01-31;A;1", "2026-02-28;A;1", "2026-03-31;A;1"), ("A;2026-03-31", "C;2026-02-10"), [[], ["C"], ["C"]]),
])
def test_cada_data_so_cobra_o_ativo_que_existia_nela(tmp_path, linhas, carteira, sem_snapshot):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", *linhas)
    cart = escrever(tmp_path / "c", "ativo;atualizado_em;classe;saldo", *(f"{a};bolsa;1" for a in carteira))
    r = rodar("rendimento.py", "--snapshots", snaps, "--carteira", cart)["evolucao_por_classe"]
    assert [d["sem_snapshot"] for d in r] == sem_snapshot
    assert [d["total"] is None for d in r] == [bool(s) for s in sem_snapshot]


# --- operacao desconhecida na meta (hestia-14) ------------------------------------------------------------

def test_meta_avisa_da_operacao_que_nao_conhece(tmp_path):
    """'aportes' e 'compra' sumiam da conta: a chegada de 2028 aparecia em 2031 sem explicacao."""
    metas = escrever(tmp_path / "metas", "meta;valor_alvo;data_alvo", "M;30000;2028-01-28")
    args = ("meta.py", "--metas", metas, "--acumulado", "12000", "--hoje", "2026-07-28", "--movimentos")
    linhas = ("2026-05-05;A;aporte;1000", "2026-06-05;A;{};1000", "2026-07-05;A;{};1000")
    certo = rodar(*args, escrever(tmp_path / "ok", "data;ativo;operacao;valor", *(l.format("aporte") for l in linhas)))
    assert certo["metas"][0]["projecao_chegada"] == "2028-01-28" and "avisos" not in certo
    errado = rodar(*args, escrever(tmp_path / "m", "data;ativo;operacao;valor",
                                   linhas[0], linhas[1].format("aportes"), linhas[2].format("compra")))
    assert (errado["metas"][0]["ritmo_mensal"], errado["metas"][0]["projecao_chegada"]) == ("333.33", "2031-01-28")
    assert errado["avisos"] == ["operacao nao reconhecida ignorada: aportes",
                                "operacao nao reconhecida ignorada: compra"]


# --- limites com valor exato (ci-5) -------------------------------------------------------------------------

def test_primeiro_e_ultimo_dia_do_periodo_entram(tmp_path):
    snaps = escrever(tmp_path / "s", "data;ativo;saldo", "2026-06-30;A;1", "2026-07-01;A;100",
                     "2026-07-31;A;500", "2026-08-01;A;9000")
    movs = escrever(tmp_path / "m", "data;ativo;operacao;valor", "2026-06-30;B;provento;1", "2026-07-01;B;provento;20",
                    "2026-07-31;B;provento;300", "2026-08-01;B;provento;4000")
    r = rodar("rendimento.py", "--snapshots", snaps, "--movimentos", movs, "--inicio", "2026-07-01", "--fim", "2026-07-31")
    assert (r["total"]["saldo_inicial"], r["total"]["saldo_final"]) == ("100.00", "500.00")
    assert r["proventos_do_periodo"]["total"] == "320.00"


def test_janela_de_vencimento_e_de_saldo_velho_no_dia_exato(tmp_path):
    """Hoje e 2026-07-28: vence em 12 meses quem vence de hoje ate 2027-07-28, e 60 dias ja e velho."""
    cart = escrever(tmp_path / "c", "ativo;classe;saldo;vencimento;atualizado_em",
                    "Ontem;rf;1;2026-07-27;2026-05-30", "Hoje;rf;1;2026-07-28;2026-05-29",
                    "Um ano;rf;1;2027-07-28;2026-07-28", "Um ano e um dia;rf;1;2027-07-29;2026-07-28")
    c = rodar("rendimento.py", "--carteira", cart, "--hoje", "2026-07-28")["carteira_atual"]
    assert sorted(c["vencimentos_em_12_meses"]) == ["Hoje", "Um ano"]
    assert c["desatualizados"] == ["Hoje"]
