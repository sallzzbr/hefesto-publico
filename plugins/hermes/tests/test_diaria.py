"""Ensaios locais da CLI em bases sintéticas. Não consultam conectores reais."""
import csv
import hashlib
import io
import json
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "skills/analise-diaria/scripts/diaria.py"
D = "2026-11-30"
BASE = dict(conta="teste", fuso="America/Sao_Paulo", moeda="BRL")
CHAVE = dict(conta="teste", dia_referencia=D)
EXECUCAO = "2026-12-01T03:00:01+00:00"


def chamar(pasta, acao, dados, erro=False):
    assert SCRIPT.is_file(), "falta o controlador diário no pacote"
    p = subprocess.run([sys.executable, "-B", str(SCRIPT), acao, str(pasta)],
                       input=json.dumps(dados), text=True, capture_output=True)
    assert p.returncode == (2 if erro else 0), (p.stdout, p.stderr)
    if erro:
        assert p.stderr and not p.stdout and "Traceback" not in p.stderr
        return p.stderr
    return json.loads(p.stdout)


def arquivos(pasta):
    return {p.relative_to(pasta): p.read_bytes() for p in pasta.rglob("*") if p.is_file()}


@pytest.mark.parametrize("instante,fuso,dia,inicio", [
    ("2026-12-01T02:59:59+00:00", BASE["fuso"], "2026-11-29", "2026-11-01"),
    ("2026-12-01T02:59:59+00:00", "Europe/Lisbon", D, "2026-11-01"),
    (EXECUCAO, BASE["fuso"], D, "2026-11-01"),
    ("2027-01-01T02:00:00+00:00", "UTC", "2026-12-31", "2026-12-01"),
    ("2024-03-01T09:00:00+00:00", "UTC", "2024-02-29", "2024-02-01"),
    ("2026-03-09T00:15:00-04:00", "America/New_York", "2026-03-08", "2026-03-01"),
])
def test_dia_civil_da_conta(tmp_path, instante, fuso, dia, inicio):
    r = chamar(tmp_path, "recorte", dict(BASE, agora=instante, fuso=fuso))
    assert r["dia_referencia"] == r["fim_mtd"] == dia
    assert r["inicio_mtd"] == inicio
    assert arquivos(tmp_path) == {}


def test_atraso_e_entradas_invalidas(tmp_path):
    e = dict(BASE, agora="2026-12-02T08:00:00-03:00")
    assert chamar(tmp_path, "recorte", e)["dia_referencia"] == "2026-12-01"
    r = chamar(tmp_path, "recorte", dict(e, dia_referencia=D))
    assert r["atraso_dias"] == 1 and r["inicio_mtd"] == "2026-11-01"
    for problema in [dict(dia_referencia="2026-12-02"), dict(fuso="Inventado/Falso"),
                     dict(agora="2026-11-30"), dict(conta=""), dict(cobertura="snapshot")]:
        chamar(tmp_path, "recorte", {**e, **problema}, erro=True)
    assert not arquivos(tmp_path)


@pytest.fixture
def projeto(tmp_path):
    pasta = tmp_path / "base alternativa"
    for nivel, coluna, alvos in [("anuncios", "meta_ad_id", ["a", "b"]),
                                  ("campanhas", "meta_campaign_id", ["c"])]:
        d = pasta / "registry" / nivel
        d.mkdir(parents=True)
        cab = ["slug", coluna, "atualizado_em", "status"]
        if nivel == "anuncios":
            cab.append("proxima_acao")
        with (d / "_indice.csv").open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(cab)
            for slug in alvos:
                linha = [slug, slug.upper(), "2026-11-01", "PAUSED"]
                if nivel == "anuncios":
                    linha.append("Decisão humana, manter")
                w.writerow(linha)
                ficha = "---\n" + "".join(f'{k}: "{v}"\n' for k, v in zip(cab, linha))
                ficha += "extra: preservar\n---\n# Briefing\n"
                if slug != "b":
                    ficha += "## Histórico\n- Decisão humana anterior\n"
                (d / (slug + ".md")).write_text(ficha, encoding="utf-8")
            w.writerow(["orfao"] + [""] * (len(cab) - 1))
    return pasta


def entrada(pasta):
    # Export diário sintético e totais independentes da leitura da conta.
    linhas = csv.DictReader(io.StringIO("id,gasto,compras\nB,3000,0\nA,4000,0\n"))
    anuncios = [dict(id=r["id"], gasto_centavos=int(r["gasto"]), compras=int(r["compras"]))
                for r in linhas]
    recorte = chamar(pasta, "recorte", dict(BASE, agora=EXECUCAO))
    dia = dict(BASE, inicio=D, fim=D, gasto_centavos=7000, compras=0, atribuicao="clique",
               elegiveis={"A": 15, "B": 15}, suspensos={}, alerta_perda=None)
    return dict(recorte=recorte, fonte="export v1", origem="local", relatorio="Parecer original",
                financeiro="economia v1", dia=dia, mtd=None, perda=None, anuncios=anuncios,
                propostas=[dict(nivel="anuncios", slug=k, id=k.upper(), acao="pausar",
                                motivo="piso atingido") for k in "ab"])


def test_repetir_preserva_bytes_serie_e_decisao_humana(projeto):
    e = entrada(projeto)
    r = chamar(projeto, "gravar", e)
    antes = arquivos(projeto)
    e["anuncios"].reverse()
    e["propostas"].reverse()
    e.update(origem="nuvem", relatorio="Outra redação")
    e["recorte"] = chamar(projeto, "recorte", dict(BASE, dia_referencia=D, agora="2026-12-02T12:00:00+00:00"))
    assert chamar(projeto, "gravar", e)["id"] == r["id"]
    atual = chamar(projeto, "consultar", CHAVE)
    assert atual["id"] == r["id"] and atual["estado"] == "concluido"
    assert atual["relatorio"] == "inteligencia/analises-diarias/2026-12-01.md"
    assert "Parecer original" in (projeto / atual["relatorio"]).read_text()
    assert sum(x["gasto_centavos"] for x in atual["anuncios"]) == 7000
    for k in "ab":
        s = (projeto / f"registry/anuncios/{k}.md").read_text()
        assert s.count("## Histórico") == s.count("Proposta") == 1
        assert 'proxima_acao: "Decisão humana, manter"' in s and 'status: "PAUSED"' in s
        assert "extra: preservar" in s
    with (projeto / "registry/anuncios/_indice.csv").open() as f:
        linhas = list(csv.DictReader(f))
    assert [x["atualizado_em"] for x in linhas] == ["2026-12-01", "2026-12-01", ""]
    assert linhas[-1]["slug"] == "orfao"
    assert arquivos(projeto) == antes


def test_correcao_exige_base_preserva_original_e_supera_so_a(projeto):
    e = entrada(projeto)
    original = chamar(projeto, "gravar", e)
    arq = projeto / original["relatorio"]
    texto = arq.read_bytes()
    b = projeto / "registry/anuncios/b.md"
    intacto = b.read_bytes()
    e["dia"]["compras"] = e["anuncios"][1]["compras"] = 5
    e.update(fonte="export v2", relatorio="A corrigido", propostas=e["propostas"][1:])
    chamar(projeto, "gravar", e, erro=True)
    e["anterior"] = original["id"]
    novo = chamar(projeto, "gravar", e)
    assert novo["revisao"] == 2 and novo["anterior"] == original["id"]
    assert arq.read_bytes() == texto and b.read_bytes() == intacto
    assert "Superada" in (projeto / "registry/anuncios/a.md").read_text()
    assert "export v2" in (projeto / novo["relatorio"]).read_text()
    antes = arquivos(projeto)
    assert chamar(projeto, "gravar", e)["id"] == novo["id"]
    chamar(projeto, "gravar", dict(entrada(projeto), anterior=novo["id"]), erro=True)
    atual = chamar(projeto, "consultar", CHAVE)
    assert atual["dia"]["compras"] == 5 and atual["dia"]["gasto_centavos"] == 7000
    assert atual["id"] == novo["id"] and arquivos(projeto) == antes


def test_trilha_da_campanha_nao_altera_anuncios(projeto):
    e = entrada(projeto)
    e["propostas"] = [dict(nivel="campanhas", slug="c", id="C", acao="revisar", motivo="checkpoint")]
    anuncios = projeto / "registry/anuncios"
    antes = arquivos(anuncios)
    chamar(projeto, "gravar", e)
    assert arquivos(anuncios) == antes
    assert "checkpoint" in (projeto / "registry/campanhas/c.md").read_text()


def test_cobertura_separada_e_legado_preservado(projeto):
    e = entrada(projeto)
    legado = projeto / "inteligencia/analises-diarias/2026-12-01.md"
    legado.parent.mkdir(parents=True)
    legado.write_text("Relatório humano antigo")
    for tipo in ("indisponivel", "parcial"):
        r = chamar(projeto, "recorte", dict(BASE, agora=EXECUCAO, cobertura=tipo))
        chamar(projeto, "gravar", dict(e, recorte=r, dia=None, anuncios=[], propostas=[]))
        assert chamar(projeto, "consultar", CHAVE)["estado"] == "ausente"
    assert chamar(projeto, "gravar", e)["estado"] == "concluido"
    assert len(list(legado.parent.glob("*.md"))) == 4
    assert legado.read_text() == "Relatório humano antigo"


def interromper(pasta, dados, etapa):
    # Mata o processo após uma troca real no disco. Nenhum gancho no produto.
    programa = """
import sys, runpy, os
from pathlib import Path
trocar = os.replace
def cortar(a, b):
    trocar(a, b)
    if Path(b).name.endswith(etapa):
        os._exit(73)
os.replace = cortar
script, pasta, etapa = sys.argv[1:]
sys.argv = [script, 'gravar', pasta]
runpy.run_path(script, run_name='__main__')
"""
    p = subprocess.run([sys.executable, "-B", "-c", programa, str(SCRIPT), str(pasta), etapa],
                       input=json.dumps(dados), text=True, capture_output=True)
    assert p.returncode == 73, p.stderr


@pytest.mark.parametrize("etapa", [".pendente", "2026-12-01.md", "a.md", "b.md", "_indice.csv"])
def test_retomar_apos_cada_gravacao(projeto, etapa):
    e = entrada(projeto)
    interromper(projeto, e, etapa)
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "pendente"
    r = chamar(projeto, "retomar", CHAVE)
    assert r["estado"] == "concluido"
    for k in "ab":
        assert (projeto / f"registry/anuncios/{k}.md").read_text().count("Proposta") == 1
    assert (projeto / "registry/anuncios/_indice.csv").read_text().count("2026-12-01") == 2
    antes = arquivos(projeto)
    chamar(projeto, "gravar", e)
    assert arquivos(projeto) == antes


def test_mudanca_humana_durante_falha_bloqueia_sem_sobrescrever(projeto):
    interromper(projeto, entrada(projeto), "2026-12-01.md")
    ficha = projeto / "registry/anuncios/b.md"
    ficha.write_text(ficha.read_text() + "Decisão humana posterior\n")
    antes = arquivos(projeto)
    chamar(projeto, "retomar", CHAVE, erro=True)
    assert antes == arquivos(projeto)


def test_duas_execucoes_simultaneas(projeto):
    e = entrada(projeto)
    processos = [subprocess.Popen([sys.executable, "-B", str(SCRIPT), "gravar", str(projeto)],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, text=True) for _ in range(2)]
    for proc in processos:
        proc.stdin.write(json.dumps(e))
        proc.stdin.close()
    for proc in processos:
        assert proc.wait(timeout=15) == 0, proc.stderr.read()
    assert len({json.load(proc.stdout)["id"] for proc in processos}) == 1
    assert (projeto / "registry/anuncios/a.md").read_text().count("Proposta") == 1
    assert chamar(projeto, "consultar", CHAVE)["revisao"] == 1


@pytest.mark.parametrize("caso", ["traversal", "id", "duplicado", "soma", "recorte", "fonte",
                                  "suspenso", "perda", "divergencia", "ausente", "snapshot"])
def test_nao_grava_relatorio_se_preflight_falhar(projeto, caso):
    e = entrada(projeto)
    if caso == "traversal":
        e["propostas"][0]["slug"] = "../campanhas/c"
    if caso == "id":
        e["propostas"][0]["id"] = "B"
    if caso == "duplicado":
        e["anuncios"][0]["id"] = "A"
    if caso == "soma":
        e["dia"]["gasto_centavos"] += 1
    if caso == "recorte":
        e["dia"]["conta"] = "outra"
    if caso == "fonte":
        e["fonte"] = ""
    if caso == "suspenso":
        e["dia"]["suspensos"]["A"] = "sem-ficha"
        del e["dia"]["elegiveis"]["A"]
    if caso == "perda":
        e["perda"] = dict(e["dia"], alerta_perda=True)
        e["propostas"][0]["acao"] = "escalar"
    if caso == "divergencia":
        p = projeto / "registry/anuncios/_indice.csv"
        p.write_text(p.read_text().replace("PAUSED", "ACTIVE"))
    if caso == "ausente":
        (projeto / "registry/anuncios/b.md").unlink()
    if caso == "snapshot":
        e["recorte"]["cobertura"] = "snapshot"
    antes = arquivos(projeto)
    chamar(projeto, "gravar", e, erro=True)
    assert all(p.name == ".trava" or antes.get(p) == v for p, v in arquivos(projeto).items())
    assert not antes.keys() - arquivos(projeto).keys()



def test_correcao_em_outro_dia_retomavel_com_indice_ainda_antigo(projeto):
    e = entrada(projeto)
    original = chamar(projeto, "gravar", e)
    e["anuncios"][1]["compras"] = e["dia"]["compras"] = 5
    e.update(fonte="v2", anterior=original["id"], propostas=[])
    e["recorte"] = chamar(projeto, "recorte", dict(BASE, dia_referencia=D, agora="2026-12-02T12:00:00+00:00"))
    interromper(projeto, e, "a.md")
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "pendente"
    assert chamar(projeto, "retomar", CHAVE)["revisao"] == 2
    assert (projeto / "registry/anuncios/_indice.csv").read_text().count("2026-12-02") == 2


def test_serie_usa_uma_revisao_por_dia_e_expoe_lacunas(projeto):
    e = entrada(projeto)
    primeiro = chamar(projeto, "gravar", e)
    intervalo = dict(conta="teste", inicio="2026-11-29", fim=D)
    s = chamar(projeto, "serie", intervalo)
    assert s["lacunas"] == ["2026-11-29"]
    assert s["dias"][D]["id"] == primeiro["id"]
    seguinte = entrada(projeto)
    seguinte["recorte"] = chamar(projeto, "recorte", dict(BASE, agora="2026-12-02T12:00:00+00:00"))
    seguinte["dia"].update(inicio="2026-12-01", fim="2026-12-01")
    seguinte.update(propostas=[], referencias={D: primeiro["id"]})
    chamar(projeto, "gravar", seguinte)
    e["anuncios"][1]["compras"] = e["dia"]["compras"] = 5
    e.update(fonte="export v2", anterior=primeiro["id"], propostas=[])
    chamar(projeto, "gravar", e)
    serie = chamar(projeto, "serie", intervalo)
    assert serie["dias"][D]["anuncios"][0]["compras"] == 5
    assert sum(a["gasto_centavos"] for a in serie["dias"][D]["anuncios"]) == 7000
    depois = chamar(projeto, "consultar", dict(CHAVE, dia_referencia="2026-12-01"))
    assert depois["estado"] == "desatualizado"


def test_fonte_de_transporte_e_prosa_nao_duplicam_recomendacoes(projeto):
    e = entrada(projeto)
    e["dia"]["fonte_plataforma"] = "export.csv"
    r = chamar(projeto, "gravar", e)
    e["dia"]["fonte_plataforma"] = "leitura equivalente"
    e["propostas"][0]["motivo"] = "Mesmo gatilho descrito de outro modo"
    antes = arquivos(projeto)
    assert chamar(projeto, "gravar", e)["id"] == r["id"]
    assert arquivos(projeto) == antes


def test_edicao_posterior_e_bifurcacao_bloqueiam_leitura(projeto):
    e = entrada(projeto)
    r = chamar(projeto, "gravar", e)
    arquivo = projeto / r["relatorio"]
    original = arquivo.read_bytes()
    arquivo.write_text("Atualizado pelo operador")
    chamar(projeto, "consultar", CHAVE, erro=True)
    assert arquivo.read_text() == "Atualizado pelo operador"
    arquivo.write_bytes(original)
    registro = next((projeto / ".hermes-diaria").glob("*.json"))
    # Um segundo clone concluiu a mesma revisão com outra prosa.
    b = registro.read_bytes().replace(b"original", b"alternativo")
    outro = registro.with_name(registro.stem.rsplit('-', 1)[0] + '-' + hashlib.sha256(b).hexdigest() + ".json")
    outro.write_bytes(b)
    chamar(projeto, "consultar", CHAVE, erro=True)


def test_sem_fuso_compativel_nem_retomada_implicita(projeto):
    e = entrada(projeto)
    interromper(projeto, e, "a.md")
    e["recorte"] = chamar(projeto, "recorte", dict(BASE, agora=EXECUCAO, fuso="UTC"))
    e["dia"]["fuso"] = "UTC"
    antes = arquivos(projeto)
    chamar(projeto, "gravar", e, erro=True)
    assert arquivos(projeto) == antes


def test_csv_com_id_ambiguo_e_arquivo_simbolico_recusados(projeto):
    e = entrada(projeto)
    d = projeto / "registry/anuncios"
    csv_path = d / "_indice.csv"
    inicial = csv_path.read_bytes()
    csv_path.write_bytes(inicial + b"terceiro,A,,,\n")
    chamar(projeto, "gravar", e, erro=True)
    csv_path.write_bytes(inicial)
    p = d / "a.md"
    fora = projeto.parent / "pessoal.md"
    p.rename(fora)
    original = fora.read_bytes()
    p.symlink_to(fora)
    chamar(projeto, "gravar", e, erro=True)
    assert fora.read_bytes() == original


def test_retomada_dia_seguinte_com_mesmas_fichas_da_serie(projeto):
    e = entrada(projeto)
    anterior = chamar(projeto, "gravar", e)
    e["recorte"] = chamar(projeto, "recorte", dict(BASE, agora="2026-12-02T08:00:00-03:00"))
    e["dia"].update(inicio="2026-12-01", fim="2026-12-01")
    e["referencias"] = {D: anterior["id"]}
    interromper(projeto, e, "a.md")
    chave = dict(CHAVE, dia_referencia="2026-12-01")
    assert chamar(projeto, "retomar", chave)["estado"] == "concluido"
    assert (projeto / "registry/anuncios/a.md").read_text().count("Proposta") == 2


def test_mesmo_csv_duas_contas_sem_colisao_de_relatorio(projeto):
    e = dict(entrada(projeto), propostas=[])
    r = chamar(projeto, "gravar", e)
    e["recorte"]["conta"] = e["dia"]["conta"] = "outra"
    outra = chamar(projeto, "gravar", e)
    assert outra["relatorio"] != r["relatorio"]
    assert chamar(projeto, "consultar", CHAVE)["id"] == r["id"]


def test_rejeita_mtd_de_outro_mes_e_snapshot_explicito(projeto):
    e = entrada(projeto)
    chamar(projeto, "gravar", dict(e, mtd=dict(e["dia"], inicio="2026-10-01")), erro=True)
    chamar(projeto, "gravar", dict(e, modo="snapshot"), erro=True)
    assert not (projeto / "inteligencia").exists()


def test_ausencia_de_registro_auxiliar_nao_duplica_trilha(projeto):
    e = entrada(projeto)
    chamar(projeto, "gravar", e)
    next((projeto / ".hermes-diaria").glob("*.json")).unlink()
    antes = arquivos(projeto)
    chamar(projeto, "gravar", e, erro=True)
    assert arquivos(projeto) == antes


def test_exemplo_empacotado_e_valido(tmp_path):
    contrato = SCRIPT.parents[1] / "references/ritual.md"
    corpo = contrato.read_text(encoding="utf-8").split("```json\n")[1].split("```")[0]
    e = json.loads(corpo)
    assert chamar(tmp_path, "gravar", e)["estado"] == "concluido"


def test_perder_registro_da_correcao_nao_reativa_versao_antiga(projeto):
    e = entrada(projeto)
    e["anterior"] = chamar(projeto, "gravar", e)["id"]
    e["dia"]["compras"] = e["anuncios"][1]["compras"] = 1
    chamar(projeto, "gravar", e)
    for p in (projeto / ".hermes-diaria").glob("*.json"):
        if json.loads(p.read_bytes())["revisao"] == 2:
            p.unlink()
    chamar(projeto, "consultar", CHAVE, erro=True)


def test_dias_com_mesmo_gasto_e_atribuicao_diferente_nao_sao_comparaveis(projeto):
    e = entrada(projeto)
    e["anterior"] = chamar(projeto, "gravar", e)["id"]
    antes = arquivos(projeto)
    e["dia"]["atribuicao"] = "visualização"
    chamar(projeto, "gravar", e, erro=True)
    assert arquivos(projeto) == antes


def test_consulta_recusa_total_booleano_e_ids_sobrepostos(projeto):
    e = entrada(projeto)
    e["dia"]["compras"] = False
    chamar(projeto, "gravar", e, erro=True)
    e["dia"]["compras"] = 0
    e["dia"]["suspensos"]["B"] = "edicao-incerta"
    e["propostas"] = []
    chamar(projeto, "gravar", e, erro=True)


def test_retorno_comprovado_e_reenvio_de_extracao_antiga(projeto):
    v1 = dict(entrada(projeto), versao_fonte=1)
    a = chamar(projeto, "gravar", v1)
    original = (projeto / a["relatorio"]).read_bytes()
    v2 = dict(entrada(projeto), fonte="v2", versao_fonte=2, anterior=a["id"], propostas=[])
    v2["dia"]["compras"] = v2["anuncios"][1]["compras"] = 5
    b = chamar(projeto, "gravar", v2)
    antes = arquivos(projeto)
    v1["anuncios"][0]["ctr"] = None
    for versao in (None, 1, 2, True, "3"):
        chamar(projeto, "gravar", dict(v1, anterior=b["id"], versao_fonte=versao), erro=True)
    assert arquivos(projeto) == antes
    v3 = dict(v1, fonte="export v3", anterior=b["id"], versao_fonte=3)
    c = chamar(projeto, "gravar", v3)
    assert (c["revisao"], c["anterior"], c["versao_fonte"]) == (3, b["id"], 3)
    assert original == (projeto / a["relatorio"]).read_bytes()
    antes = arquivos(projeto)
    assert chamar(projeto, "gravar", v3)["id"] == c["id"]
    chamar(projeto, "gravar", dict(v2, anterior=c["id"]), erro=True)
    assert arquivos(projeto) == antes
    s = chamar(projeto, "serie", dict(conta="teste", inicio=D, fim=D))
    assert sum(a["gasto_centavos"] for a in s["dias"][D]["anuncios"]) == 7000
    assert (projeto / "registry/anuncios/a.md").read_text().count("· diário") == 3


def test_sem_ordem_da_fonte_nao_aceita_reversao_por_rotulo(projeto):
    a = chamar(projeto, "gravar", entrada(projeto))
    v2 = dict(entrada(projeto), anterior=a["id"], fonte="v2")
    v2["dia"]["compras"] = v2["anuncios"][0]["compras"] = 1
    b = chamar(projeto, "gravar", v2)
    v3 = dict(entrada(projeto), anterior=b["id"], fonte="v3")
    v3["anuncios"][0]["ctr"] = None
    chamar(projeto, "gravar", v3, erro=True)


@pytest.mark.parametrize("ordem", [0, 1])
def test_duas_distribuicoes_mesmo_recorte_e_mesma_assinatura(projeto, ordem):
    a, b = entrada(projeto), entrada(projeto)
    a["dia"]["atribuicao"] = "7d clique"
    b["dia"]["atribuicao"] = "clique 7 dias"
    a["financeiro"] = "base.md (economia v1)"
    b["financeiro"] = "base.md v1 BRL"
    a["anuncios"][0].update(ctr_pct=2, impressoes=1000, verba_diaria_centavos=4000)
    b["anuncios"][0].update(ctr=2.0, impressoes=1000, cpa_centavos=None, alcance=800, roas=0)
    b["dia"].update(gasto_venda_centavos=7000, pagos_externos=None)
    config = {"piso_opiniao_fadiga": 100}
    a["parametros"] = dict(config=config, reguas={"cac_alvo": 45}, meta_mensal_venda_centavos=30000,
                           janelas={"A": dict(inicio="2026-11-24", fim=D, gasto_centavos=28000, compras=0)})
    b["parametros"] = dict(A=dict(entrada=dict(gasto=280, conversoes=0, receita=0, reguas={"cac_alvo": 45.0}),
                                  config=config, inicio="2026-11-24", fim=D, checkpoint_centavos=20000),
                           meta_centavos=30000)
    x, y = (a, b) if ordem == 0 else (b, a)
    r = chamar(projeto, "gravar", x)
    antes = arquivos(projeto)
    assert chamar(projeto, "gravar", y)["id"] == r["id"]
    assert arquivos(projeto) == antes
    y["dia"]["atribuicao"] = "1d clique"
    chamar(projeto, "gravar", dict(y, anterior=r["id"]), erro=True)
    y["dia"]["atribuicao"] = "7d clique"
    config["piso_opiniao_fadiga"] = 110
    assert chamar(projeto, "gravar", dict(y, anterior=r["id"]))["revisao"] == 2


def test_parcial_tem_evidencia_propria_fora_da_serie(projeto):
    e = entrada(projeto)
    e.update(recorte=dict(e["recorte"], cobertura="parcial"), dia=None, propostas=[], anuncios=[],
             evidencias={"pagina": 1, "gasto_centavos": 4000})
    a = chamar(projeto, "gravar", e)
    e.update(anterior=a["id"], fonte="v2", relatorio="Página 1 corrigida")
    e["evidencias"]["gasto_centavos"] = 5000
    b = chamar(projeto, "gravar", e)
    assert b["revisao"] == 2 and b["evidencias"]["gasto_centavos"] == 5000
    assert chamar(projeto, "gravar", e)["id"] == b["id"]
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "ausente"


@pytest.mark.parametrize("destino", ["relatorio", "ficha"])
def test_retomada_de_revisao_confere_cadeia_antes_de_escrever(projeto, destino):
    e = entrada(projeto)
    a = chamar(projeto, "gravar", e)
    e.update(anterior=a["id"], fonte="v2", propostas=e["propostas"][1:])
    interromper(projeto, e, ".md")
    p = projeto / (a["relatorio"] if destino == "relatorio" else "registry/anuncios/b.md")
    p.write_text(p.read_text().replace("Proposta", "Anotação") + "\nNota local\n")
    antes = arquivos(projeto)
    chamar(projeto, "retomar", CHAVE, erro=True)
    assert arquivos(projeto) == antes
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "pendente"


def test_dependencias_transitivas_na_serie_e_na_gravacao(projeto):
    def seguinte(n, anterior):
        e = entrada(projeto)
        e["recorte"] = chamar(projeto, "recorte", dict(BASE, agora=f"2026-12-0{n+1}T12:00:00Z"))
        dia = e["recorte"]["dia_referencia"]
        e["dia"].update(inicio=dia, fim=dia)
        return dict(e, propostas=[], referencias={anterior["recorte"]["dia_referencia"]: anterior["id"]})

    e = entrada(projeto)
    a = chamar(projeto, "gravar", e)
    b = chamar(projeto, "gravar", seguinte(1, a))
    c = chamar(projeto, "gravar", seguinte(2, b))
    a2 = chamar(projeto, "gravar", dict(e, anterior=a["id"], propostas=[]))
    intervalo = dict(conta="teste", inicio=D, fim="2026-12-02")
    assert chamar(projeto, "serie", intervalo)["lacunas"] == ["2026-12-01", "2026-12-02"]
    assert chamar(projeto, "consultar", dict(CHAVE, dia_referencia="2026-12-02"))["estado"] == "desatualizado"
    for antigo in [b, c]:
        chamar(projeto, "gravar", seguinte(3, antigo), erro=True)
    b2 = chamar(projeto, "gravar", dict(seguinte(1, a2), anterior=b["id"]))
    chamar(projeto, "gravar", dict(seguinte(2, b2), anterior=c["id"]))
    assert chamar(projeto, "serie", intervalo)["lacunas"] == []


@pytest.mark.parametrize("campo", ["gasto_centavos", "compras"])
def test_mtd_incoerente_exige_retirar_acumulado_sem_perder_dia(projeto, campo):
    e = entrada(projeto)
    e["dia"]["compras"] = e["anuncios"][0]["compras"] = 1
    e["mtd"] = dict(e["dia"], inicio="2026-11-01")
    e["mtd"][campo] -= 1
    assert "mtd" in chamar(projeto, "gravar", e, erro=True)
    r = chamar(projeto, "gravar", dict(e, mtd=None))
    assert r["mtd"] is None and r["dia"]["gasto_centavos"] == 7000


def test_orfao_isola_leituras_mas_protege_escritas_compartilhadas(projeto):
    e = dict(entrada(projeto), propostas=[])
    a = chamar(projeto, "gravar", e)
    e["recorte"]["conta"] = e["dia"]["conta"] = "outra"
    b = chamar(projeto, "gravar", e)
    next((projeto / ".hermes-diaria").glob("*-" + a["id"][:16] + "-*.json")).unlink()
    antes = arquivos(projeto)
    assert chamar(projeto, "consultar", dict(CHAVE, conta="outra"))["id"] == b["id"]
    assert D in chamar(projeto, "serie", dict(conta="outra", inicio=D, fim=D))["dias"]
    chamar(projeto, "consultar", CHAVE, erro=True)
    chamar(projeto, "gravar", e, erro=True)
    assert arquivos(projeto) == antes



def test_conflito_de_formato_nao_encobre_mudanca_financeira(projeto):
    e = entrada(projeto)
    e.update(versao_fonte=1, financeiro="base.md v1 BRL")
    a = chamar(projeto, "gravar", e)
    e.update(anterior=a["id"], financeiro="base.md v2 BRL")
    b = chamar(projeto, "gravar", e)
    assert b["revisao"] == 2
    e["anterior"] = b["id"]
    e["anuncios"][0]["compras"] = e["dia"]["compras"] = 2
    antes = arquivos(projeto)
    chamar(projeto, "gravar", e, erro=True)
    assert arquivos(projeto) == antes


def test_extracao_parcial_sem_totais_preserva_ambas_as_fontes(projeto):
    e = entrada(projeto)
    e.update(recorte=dict(e["recorte"], cobertura="parcial"), dia=None, propostas=[], anuncios=[],
             relatorio="Página 1 com R$ 40")
    a = chamar(projeto, "gravar", e)
    b = chamar(projeto, "gravar", dict(e, fonte="v2", anterior=a["id"], relatorio="Página 1 com R$ 50"))
    assert b["revisao"] == 2
    assert "R$ 40" in (projeto / a["relatorio"]).read_text()
    assert "R$ 50" in (projeto / b["relatorio"]).read_text()


def test_arquivo_de_trava_permanece_inerte_e_consumidor_nao_desfaz(projeto):
    interromper(projeto, entrada(projeto), ".pendente")
    chamar(projeto, "retomar", CHAVE)
    assert (projeto / ".hermes-diaria/.trava").is_file()
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "concluido"
    contrato = (SCRIPT.parents[2] / "otimizar-verba/SKILL.md").read_text()
    assert "Não existe comando de desfazer" in contrato and "Nunca recomende removê-lo" in contrato



def test_ajuda_da_cli_e_somente_leitura(tmp_path):
    p = subprocess.run([sys.executable, "-B", str(SCRIPT), "--help"], cwd=tmp_path,
                       input="", text=True, capture_output=True)
    assert p.returncode == 0 and not p.stderr
    assert all(acao in p.stdout for acao in ["recorte", "consultar", "serie", "gravar", "retomar"])
    assert arquivos(tmp_path) == {}
