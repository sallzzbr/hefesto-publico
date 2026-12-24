"""Ensaios locais da CLI em bases sintéticas. Não consultam conectores reais."""
import csv
import hashlib
import io
import json
import re
import shutil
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


def interromper(pasta, dados, etapa, script=SCRIPT):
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
    p = subprocess.run([sys.executable, "-B", "-c", programa, str(script), str(pasta), etapa],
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
    gravado = chamar(tmp_path, "gravar", e)
    assert gravado["estado"] == "concluido"
    assert chamar(tmp_path, "consultar", dict(conta="demo", dia_referencia=D))["id"] == gravado["id"]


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


@pytest.mark.parametrize("campo,valores", [
    ("gasto_centavos", (-1, 7001)), ("gasto_centavos", (3500.5, 3499.5)), ("compras", (-1, 1)),
])
def test_total_certo_nao_esconde_numero_invalido_por_anuncio(projeto, campo, valores):
    # a soma fecha com a conta: só a conferência de cada anúncio pega
    e = entrada(projeto)
    for anuncio, valor in zip(e["anuncios"], valores):
        anuncio[campo] = valor
    assert campo + " inválido" in chamar(projeto, "gravar", e, erro=True)


def test_alerta_de_perda_em_texto_e_recusado(projeto):
    e = entrada(projeto)
    e["dia"]["alerta_perda"] = "não"
    assert "alerta inválido" in chamar(projeto, "gravar", e, erro=True)


def test_parcial_que_perde_a_conferencia_do_dia_ainda_se_corrige(projeto):
    e = entrada(projeto)
    e.update(recorte=dict(e["recorte"], cobertura="parcial"), propostas=[], anuncios=[], evidencias={"pagina": 1})
    primeira = chamar(projeto, "gravar", e)
    e.update(dia=None, anterior=primeira["id"], fonte="v2")
    assert chamar(projeto, "gravar", e)["revisao"] == 2


def test_revisao_de_outro_clone_nao_emenda_na_historia_deste(projeto, tmp_path):
    outro = tmp_path / "outro clone"
    shutil.copytree(projeto, outro)
    chamar(projeto, "gravar", entrada(projeto))
    e = entrada(outro)
    e["dia"]["compras"] = e["anuncios"][0]["compras"] = 5
    primeira = chamar(outro, "gravar", e)
    e["dia"]["compras"] = e["anuncios"][0]["compras"] = 6
    segunda = chamar(outro, "gravar", dict(e, anterior=primeira["id"], fonte="v2"))
    # a sincronização trouxe só a segunda revisão: o número dela encaixa, a anterior não é a daqui
    registro = next(p for p in (outro / ".hermes-diaria").glob("*.json") if json.loads(p.read_bytes())["revisao"] == 2)
    for p in (registro, outro / segunda["relatorio"]):
        shutil.copy(p, projeto / p.relative_to(outro))
    assert "revisões concorrentes" in chamar(projeto, "consultar", CHAVE, erro=True)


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
                           janelas={"A": dict(inicio="2026-11-24", fim=D, gasto_centavos=28000, compras=0,
                                              ultimo_aumento="2026-11-20")})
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


def test_data_do_ultimo_aumento_faz_parte_do_dia_e_a_fonte_dela_nao(projeto):
    e = entrada(projeto)
    janela = dict(inicio="2026-11-24", fim=D, dias_efetivos=7, ultima_edicao="2026-11-10", ultimo_aumento=None,
                  gasto_centavos=28000, compras=0, fonte_edicao="histórico", fonte_aumento="histórico")
    e["parametros"] = dict(config={}, reguas={}, meta_centavos=None, janelas={"A": janela})
    r = chamar(projeto, "gravar", e)
    janela.update(fonte_edicao="histórico de atividade", fonte_aumento="histórico de atividade")
    assert chamar(projeto, "gravar", e)["id"] == r["id"], "outra redação da fonte não é fato novo"
    janela["ultimo_aumento"] = "2026-11-20"
    chamar(projeto, "gravar", e, erro=True)
    assert chamar(projeto, "gravar", dict(e, anterior=r["id"]))["revisao"] == 2


@pytest.mark.parametrize("campos,degrau,igual", [
    (dict(ultimo_aumento=None), None, False), ({}, None, False), ({}, 12, False), (dict(ultimo_aumento="2026-11-18"), 12, False),
    (dict(ultimo_aumento="2026-11-20"), 10, True), ({}, 10, True), ({}, "ausente", True),
])
def test_aumento_diferente_nas_duas_formas_de_gravar_pede_revisao(projeto, campos, degrau, igual):
    a, b = entrada(projeto), entrada(projeto)
    individual = dict(gasto=280, conversoes=0, dias_desde_ultimo_degrau=degrau)
    if degrau == "ausente":  # gravado antes de o campo existir
        del individual["dias_desde_ultimo_degrau"]
    a["parametros"] = dict(A=dict(entrada=individual, inicio="2026-11-24", fim=D, **campos))
    b["parametros"] = dict(janelas={"A": dict(inicio="2026-11-24", fim=D, gasto_centavos=28000, compras=0,
                                              ultimo_aumento="2026-11-20")})
    r = chamar(projeto, "gravar", a)
    if igual:
        assert chamar(projeto, "gravar", b)["id"] == r["id"]
    else:
        assert "anterior" in chamar(projeto, "gravar", b, erro=True)
        assert chamar(projeto, "gravar", dict(b, anterior=r["id"]))["revisao"] == 2


def test_proposta_para_anuncio_que_nao_esta_no_dia_e_recusada(projeto):
    e = entrada(projeto)
    e["propostas"] = [dict(nivel="anuncios", slug="a", id="A", acao="escalar", motivo="meta")]
    e["dia"].update(elegiveis={"B": 15}, gasto_centavos=3000)
    e["anuncios"] = [a for a in e["anuncios"] if a["id"] == "B"]
    antes = arquivos(projeto)
    r = chamar(projeto, "gravar", e, erro=True)
    assert "parecer suspenso" in r
    assert all(p.name == ".trava" or antes.get(p) == v for p, v in arquivos(projeto).items())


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


def corrido(caminho):
    """O texto sem ênfase nem quebra de linha, para cobrar a frase e não a largura do parágrafo."""
    return re.sub(r"\s+", " ", re.sub(r"[*`]", "", caminho.read_text(encoding="utf-8")))


def test_roteiro_de_destravar_nao_perde_o_historico_nem_inventa_zero():
    ritual = corrido(SCRIPT.parents[1] / "references/ritual.md")
    for frase in ("Nunca edite, renomeie ou apague nada dentro de .hermes-diaria/.",
                  "mostre o motivo, siga Destravar e não conte o dia como zero",
                  "Se ela se perdeu de vez, com ok do humano, mova os relatórios sem registro",
                  "Não regrave esses dias:"):
        assert frase in ritual, frase


def preencher(projeto, slug, valores, destinos):
    """Grava os campos como a sintese-semanal manda: na linha do índice, no cabeçalho da ficha ou nos dois."""
    pasta = projeto / "registry/anuncios"
    if "indice" in destinos:
        with (pasta / "_indice.csv").open(newline="", encoding="utf-8") as f:
            linhas = list(csv.DictReader(f))
        colunas = list(linhas[0]) + [k for k in valores if k not in linhas[0]]
        with (pasta / "_indice.csv").open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, colunas, restval="", lineterminator="\n")
            w.writeheader()
            w.writerows({**x, **(valores if x["slug"] == slug else {})} for x in linhas)
    if "ficha" in destinos:
        ficha = pasta / (slug + ".md")
        campos = "".join(f'{k}: "{v}"\n' for k, v in valores.items())
        ficha.write_text(ficha.read_text(encoding="utf-8").replace("---\n", "---\n" + campos, 1), encoding="utf-8")


def dia_seguinte(projeto, anterior):
    e = entrada(projeto)
    e["recorte"] = chamar(projeto, "recorte", dict(BASE, agora="2026-12-02T12:00:00+00:00"))
    e["dia"].update(inicio="2026-12-01", fim="2026-12-01")
    return dict(e, referencias={D: anterior["id"]})


def test_sintese_semanal_nao_trava_o_diario(projeto):
    plugin = SCRIPT.parents[3]
    passo = corrido(plugin / "skills/sintese-semanal/SKILL.md").split("1. Registry:")[1].split(" 2. ")[0]
    assert "propor resultado_resumo e classificacao." in passo
    assert "Com o sim do humano, grave o mesmo valor nos dois lugares: na linha do anúncio no _indice.csv e no cabeçalho" in passo
    nativa = plugin.parents[1] / "codex/plugins/hermes/skills/sintese-semanal/SKILL.md"
    assert "com o mesmo valor na linha do _indice.csv e no cabeçalho da ficha" in corrido(nativa)
    assert re.search(r"Toda coluna do índice, [^.]*precisa ter o mesmo valor no cabeçalho da ficha",
                     corrido(plugin / "skills/analise-diaria/references/ritual.md"))
    assert "Toda coluna do índice tem o mesmo valor no cabeçalho da ficha." in corrido(plugin / "templates/registry.md")

    primeiro = chamar(projeto, "gravar", entrada(projeto))
    valores = {"resultado_resumo": "CPA de 40, acima do alvo", "classificacao": "perdedor"}
    preencher(projeto, "a", valores, ["indice"])
    for acao, dados in [("consultar", CHAVE), ("gravar", dia_seguinte(projeto, primeiro))]:
        erro = chamar(projeto, acao, dados, erro=True)
        # o erro diz o campo, os dois arquivos e o conserto
        assert all(t in erro for t in ["resultado_resumo", "registry/anuncios/a.md", "registry/anuncios/_indice.csv", "mesmo valor"])
    preencher(projeto, "a", valores, ["ficha"])
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "concluido"
    assert D in chamar(projeto, "serie", dict(conta="teste", inicio=D, fim=D))["dias"]
    segundo = chamar(projeto, "gravar", dia_seguinte(projeto, primeiro))
    assert segundo["estado"] == "concluido" and len(segundo["propostas"]) == 2
    a = (projeto / "registry/anuncios/a.md").read_text(encoding="utf-8")
    assert 'classificacao: "perdedor"' in a and a.count("Proposta") == 2


def test_dia_aberto_so_vale_parcial_e_so_hoje(tmp_path):
    # EXECUCAO é 01/12 na conta: hoje ainda está aberto e o último dia fechado é 30/11.
    e = dict(BASE, agora=EXECUCAO)
    r = chamar(tmp_path, "recorte", dict(e, dia_referencia="2026-12-01", cobertura="parcial"))
    assert (r["dia_referencia"], r["cobertura"], r["atraso_dias"]) == ("2026-12-01", "parcial", 0)
    for dia, cobertura in [("2026-12-01", "completa"), ("2026-12-01", "indisponivel"), ("2026-12-02", "parcial")]:
        erro = chamar(tmp_path, "recorte", dict(e, dia_referencia=dia, cobertura=cobertura), erro=True)
        assert "dia futuro, aberto" in erro, (dia, cobertura)


def test_acumulado_igual_no_dia_primeiro_e_maior_no_resto_do_mes(projeto):
    e = entrada(projeto)
    e["mtd"] = dict(e["dia"], inicio="2026-11-01", gasto_centavos=90000, compras=4)
    assert chamar(projeto, "gravar", e)["mtd"]["compras"] == 4
    primeiro = entrada(projeto)
    primeiro["recorte"] = chamar(projeto, "recorte", dict(BASE, agora="2026-12-02T12:00:00+00:00"))
    primeiro["dia"].update(inicio="2026-12-01", fim="2026-12-01")
    r = chamar(projeto, "gravar", dict(primeiro, mtd=dict(primeiro["dia"])))
    assert r["estado"] == "concluido" and r["mtd"] == r["dia"]


def escalar(projeto, **conferencias):
    e = entrada(projeto)
    acumulado = dict(e["dia"], inicio="2026-11-01")
    e.update(mtd=acumulado, perda=dict(acumulado), propostas=[dict(e["propostas"][0], acao="escalar")])
    for nome, alerta in conferencias.items():
        e[nome] = dict(e[nome], alerta_perda=alerta)
    return e


def test_proposta_de_aumento_sai_sem_alerta_de_perda(projeto):
    sem_alerta = escalar(projeto, dia=None, mtd=False, perda=False)
    r = chamar(projeto, "gravar", sem_alerta)
    assert r["estado"] == "concluido" and r["propostas"][0]["acao"] == "escalar"


@pytest.mark.parametrize("nome", ["dia", "mtd", "perda"])
def test_alerta_de_perda_em_qualquer_conferencia_barra_o_aumento(projeto, nome):
    e = escalar(projeto, **{"dia": False, "mtd": False, "perda": False, nome: True})
    assert "alerta de perda exige revisão" in chamar(projeto, "gravar", e, erro=True)
    assert not (projeto / "inteligencia").exists()


@pytest.mark.parametrize("versao", [1, None])
def test_extracao_mais_antiga_com_os_mesmos_numeros_e_recusada(projeto, versao):
    atual = chamar(projeto, "gravar", dict(entrada(projeto), versao_fonte=2))
    antes = arquivos(projeto)
    antiga = dict(entrada(projeto), versao_fonte=versao)
    assert "versão da fonte ausente ou antiga" in chamar(projeto, "gravar", antiga, erro=True)
    assert arquivos(projeto) == antes
    assert chamar(projeto, "gravar", dict(antiga, versao_fonte=2))["id"] == atual["id"]


def test_campo_auxiliar_antigo_nao_volta_com_a_mesma_versao_da_fonte(projeto):
    # os totais são iguais nas três: só o CTR vai e volta
    v1, v2 = (dict(entrada(projeto), versao_fonte=v) for v in (1, 2))
    v1["anuncios"][0]["ctr"], v2["anuncios"][0]["ctr"] = 1, 2
    a = chamar(projeto, "gravar", v1)
    b = chamar(projeto, "gravar", dict(v2, anterior=a["id"]))
    volta = dict(v1, anterior=b["id"], versao_fonte=2)
    assert "retorno histórico" in chamar(projeto, "gravar", volta, erro=True)
    assert chamar(projeto, "gravar", dict(volta, versao_fonte=3))["revisao"] == 3


INTERVALO = dict(conta="teste", inicio="2026-11-29", fim="2026-12-01")
NOTA = "pausei o anúncio A às 9h\n"


def dois_dias(projeto, **segundo):
    a = chamar(projeto, "gravar", entrada(projeto))
    return a, chamar(projeto, "gravar", dict(dia_seguinte(projeto, a), **segundo))


def anotar(arquivo, nota=NOTA):
    original = arquivo.read_bytes()
    arquivo.write_bytes(original + nota.encode())
    return original


def test_relatorio_anotado_nao_derruba_os_outros_dias_da_serie(projeto):
    a, b = dois_dias(projeto, referencias={}, propostas=[])
    original = anotar(projeto / a["relatorio"])
    linha_da_nota = original.count(b"\n") + 1
    antes = arquivos(projeto)
    s = chamar(projeto, "serie", INTERVALO)
    assert list(s["dias"]) == ["2026-12-01"] and s["dias"]["2026-12-01"]["id"] == b["id"]
    # quem só olha as lacunas continua vendo que o dia faltou
    assert s["lacunas"] == ["2026-11-29", D] and list(s["bloqueados"]) == [D]
    for motivo in (s["bloqueados"][D], chamar(projeto, "consultar", CHAVE, erro=True)):
        assert all(t in motivo for t in [a["relatorio"], "editado", "Desfaça a edição", "-notas.md"]), motivo
        # a nota entrou depois da última linha: é essa que o erro aponta
        assert f"a partir da linha {linha_da_nota}." in motivo, motivo
    assert arquivos(projeto) == antes
    (projeto / a["relatorio"]).write_bytes(original)
    s = chamar(projeto, "serie", INTERVALO)
    assert s["bloqueados"] == {} and list(s["dias"]) == [D, "2026-12-01"]


def test_registro_que_nao_abre_bloqueia_so_o_dia_dele(projeto):
    a, _ = dois_dias(projeto, referencias={}, propostas=[])
    registro = next((projeto / ".hermes-diaria").glob("*-" + a["id"][:16] + "-*.json"))
    registro.unlink()
    registro.mkdir()  # erro do sistema ao abrir, e não conteúdo inválido
    s = chamar(projeto, "serie", INTERVALO)
    assert list(s["dias"]) == ["2026-12-01"] and list(s["bloqueados"]) == [D]


def dia_n(projeto, n, anterior):
    """O n-ésimo dia depois de D, apoiado no anterior como o ritual manda (referencias)."""
    e = entrada(projeto)
    e["recorte"] = chamar(projeto, "recorte", dict(BASE, agora=f"2026-12-{n + 1:02d}T12:00:00Z"))
    dia = e["recorte"]["dia_referencia"]
    e["dia"].update(inicio=dia, fim=dia)
    return dict(e, propostas=[], referencias={anterior["recorte"]["dia_referencia"]: anterior["id"]})


def cadeia(projeto, dias):
    gravados = [chamar(projeto, "gravar", entrada(projeto))]
    for n in range(1, dias):
        gravados.append(chamar(projeto, "gravar", dia_n(projeto, n, gravados[-1])))
    return gravados


@pytest.mark.parametrize("estrago", ["nota", "sem relatório", "sem registro"])
def test_dias_apoiados_no_que_travou_voltam_na_serie_com_a_marca(projeto, estrago):
    gravados = cadeia(projeto, 4)
    culpado = projeto / gravados[0]["relatorio"]
    registro = next((projeto / ".hermes-diaria").glob("*-" + gravados[0]["id"][:16] + "-*.json"))
    guardado, texto_do_registro = culpado.read_bytes(), registro.read_bytes()
    if estrago == "nota":
        anotar(culpado)
    else:
        (culpado if estrago == "sem relatório" else registro).unlink()
    seguintes = ["2026-12-01", "2026-12-02", "2026-12-03"]
    s = chamar(projeto, "serie", dict(conta="teste", inicio=D, fim=seguintes[-1]))
    # os números de cada dia são dele: só o dia do arquivo mexido falta na série
    assert list(s["dias"]) == seguintes and s["lacunas"] == [D] == list(s["bloqueados"])
    for dia in seguintes:
        assert sum(a["gasto_centavos"] for a in s["dias"][dia]["anuncios"]) == 7000
        assert list(s["dias"][dia]["base_bloqueada"]) == [D]
        assert gravados[0]["relatorio"] in s["dias"][dia]["base_bloqueada"][D]
    # fora do intervalo pedido, a marca continua dizendo qual arquivo consertar
    s = chamar(projeto, "serie", dict(conta="teste", inicio=seguintes[1], fim=seguintes[2]))
    assert s["bloqueados"] == {} and all(gravados[0]["relatorio"] in x["base_bloqueada"][D] for x in s["dias"].values())
    # gravar por cima da base travada continua proibido
    chamar(projeto, "gravar", dia_n(projeto, 4, gravados[-1]), erro=True)
    culpado.write_bytes(guardado)
    registro.write_bytes(texto_do_registro)
    s = chamar(projeto, "serie", dict(conta="teste", inicio=D, fim=seguintes[-1]))
    assert len(s["dias"]) == 4 and s["bloqueados"] == {} and not any("base_bloqueada" in x for x in s["dias"].values())


def test_dia_desatualizado_nao_volta_na_serie_quando_a_base_dele_trava(projeto):
    a, b, c, d = cadeia(projeto, 4)
    intervalo = dict(conta="teste", inicio=D, fim="2026-12-03")

    def vencidos(*esperados):
        s = chamar(projeto, "serie", intervalo)
        assert [x for x in s["dias"] if "base_bloqueada" in s["dias"][x]] == []
        assert [x for x, m in s["bloqueados"].items() if "Recalcule" in m] == list(esperados)

    # a base do dia 2 ganhou revisão, e alguém anotou no relatório novo dela
    b2 = chamar(projeto, "gravar", dict(dia_n(projeto, 1, a), anterior=b["id"], parametros={"meta_centavos": 90000}))
    vencidos("2026-12-02", "2026-12-03")
    original = anotar(projeto / b2["relatorio"])
    vencidos("2026-12-02", "2026-12-03")
    # o vencido também aparece atrás de uma base travada que continua sendo a esperada
    (projeto / b2["relatorio"]).write_bytes(original)
    anotar(projeto / c["relatorio"])
    vencidos("2026-12-03")


def test_consulta_do_dia_apoiado_no_relatorio_editado_diz_qual_arquivo_consertar(projeto):
    a, _ = dois_dias(projeto)
    anotar(projeto / a["relatorio"])
    erro = chamar(projeto, "consultar", dict(CHAVE, dia_referencia="2026-12-01"), erro=True)
    assert a["relatorio"] in erro and "Desfaça a edição" in erro
    (projeto / a["relatorio"]).unlink()
    erro = chamar(projeto, "consultar", CHAVE, erro=True)
    assert a["relatorio"] in erro and "Traga" in erro


def test_serie_diz_por_que_falta_um_dia_que_foi_gravado(projeto):
    a, b, c = cadeia(projeto, 3)
    chamar(projeto, "gravar", dict(entrada(projeto), anterior=a["id"], propostas=[]))
    interromper(projeto, dia_n(projeto, 4, a) | dict(referencias={}), ".pendente")
    s = chamar(projeto, "serie", dict(conta="teste", inicio="2026-11-29", fim="2026-12-04"))
    # 29/11 e 03/12 nunca foram gravados: só aparecem nas lacunas
    assert s["lacunas"] == ["2026-11-29", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]
    assert set(s["bloqueados"]) == {"2026-12-01", "2026-12-02", "2026-12-04"}
    for dia in ("2026-12-01", "2026-12-02"):
        assert "Recalcule" in s["bloqueados"][dia] and "retomar" not in s["bloqueados"][dia]
    assert "retomar" in s["bloqueados"]["2026-12-04"] and "Recalcule" not in s["bloqueados"]["2026-12-04"]


def test_entrada_invalida_da_serie_continua_sendo_erro(projeto):
    dois_dias(projeto)
    for ruim in [dict(conta=""), dict(inicio="2026-12-02"), dict(fim="01/12/2026")]:
        chamar(projeto, "serie", {**INTERVALO, **ruim}, erro=True)
    chamar(projeto, "serie", {k: v for k, v in INTERVALO.items() if k != "conta"}, erro=True)


def test_notas_humanas_nos_lugares_reservados_nao_bloqueiam(projeto):
    a, _ = dois_dias(projeto)
    relatorio = projeto / a["relatorio"]
    lugar = relatorio.with_name("2026-12-01-notas.md")
    assert lugar.name in relatorio.read_text(encoding="utf-8"), "o próprio relatório diz onde anotar"
    lugar.write_text(NOTA, encoding="utf-8")
    anotar(projeto / "registry/anuncios/b.md", "- 2026-12-01 · " + NOTA)
    s = chamar(projeto, "serie", INTERVALO)
    assert list(s["dias"]) == [D, "2026-12-01"] and s["bloqueados"] == {}
    terceiro = entrada(projeto)
    terceiro["recorte"] = chamar(projeto, "recorte", dict(BASE, agora="2026-12-03T12:00:00+00:00"))
    terceiro["dia"].update(inicio="2026-12-02", fim="2026-12-02")
    assert chamar(projeto, "gravar", terceiro)["estado"] == "concluido"
    assert NOTA in (projeto / "registry/anuncios/b.md").read_text(encoding="utf-8")
    assert lugar.read_text(encoding="utf-8") == NOTA


def roteiro(titulo):
    ritual = (SCRIPT.parents[1] / "references/ritual.md").read_text(encoding="utf-8")
    return ritual.split("## Destravar")[1].split("\n## ")[0].split(f"**{titulo}**")[1].split("\n- **")[0]


def test_roteiro_do_relatorio_editado_recupera_o_original_pelo_registro(projeto):
    a, _ = dois_dias(projeto)
    relatorio = projeto / a["relatorio"]
    original = relatorio.read_bytes()
    relatorio.write_text(relatorio.read_text(encoding="utf-8").replace("Parecer original", "Parecer refeito"), encoding="utf-8")
    passos = roteiro("Relatório editado")
    assert all(t in passos for t in ["`id_operacao`", "`texto`", "`.hermes-diaria/`", "-notas.md"])
    cabecalho = relatorio.read_text(encoding="utf-8").split("---\n\n", 1)[0] + "---\n\n"
    operacao = json.loads(cabecalho.split("id_operacao: ")[1].splitlines()[0])
    registro = next((projeto / ".hermes-diaria").glob(f"*-{operacao[:16]}-*.json"))
    relatorio.write_text(cabecalho + json.loads(registro.read_text(encoding="utf-8"))["texto"] + "\n", encoding="utf-8")
    assert relatorio.read_bytes() == original
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "concluido"


def test_roteiro_da_pasta_auxiliar_ausente(projeto):
    a, b = dois_dias(projeto)
    pasta, guardada = projeto / ".hermes-diaria", projeto.parent / "guardada"
    pasta.rename(guardada)
    s = chamar(projeto, "serie", INTERVALO)
    assert set(s["bloqueados"]) == {D, "2026-12-01"} and a["relatorio"] in s["bloqueados"][D]
    terceiro = entrada(projeto)
    terceiro["recorte"] = chamar(projeto, "recorte", dict(BASE, agora="2026-12-03T12:00:00+00:00"))
    terceiro["dia"].update(inicio="2026-12-02", fim="2026-12-02")
    erro = chamar(projeto, "gravar", terceiro, erro=True)
    assert all(t in erro for t in [".hermes-diaria", a["relatorio"], "Traga"])

    passos = roteiro("Pasta auxiliar ausente")
    assert "`inteligencia/analises-diarias/legado/`" in passos and "ok do humano" in passos
    # perdida de vez: os relatórios sem registro vão para o legado e o próximo dia grava
    legado = projeto / "inteligencia/analises-diarias/legado"
    legado.mkdir()
    for r in (a, b):
        (projeto / r["relatorio"]).rename(legado / Path(r["relatorio"]).name)
    novo = chamar(projeto, "gravar", terceiro)
    assert novo["estado"] == "concluido" and len(list(legado.glob("*.md"))) == 2
    assert chamar(projeto, "serie", dict(INTERVALO, fim="2026-12-02"))["lacunas"] == ["2026-11-29", D, "2026-12-01"]


def test_pasta_auxiliar_de_volta_destrava_sem_mexer_nos_relatorios(projeto):
    dois_dias(projeto)
    pasta, guardada = projeto / ".hermes-diaria", projeto.parent / "guardada"
    pasta.rename(guardada)
    chamar(projeto, "consultar", CHAVE, erro=True)
    guardada.rename(pasta)
    s = chamar(projeto, "serie", INTERVALO)
    assert list(s["dias"]) == [D, "2026-12-01"] and s["bloqueados"] == {}


def test_roteiro_da_gravacao_pendente_com_ficha_editada(projeto):
    interromper(projeto, entrada(projeto), "2026-12-01.md")
    ficha = projeto / "registry/anuncios/b.md"
    original = anotar(ficha)
    erro = chamar(projeto, "retomar", CHAVE, erro=True)
    assert all(t in erro for t in ["registry/anuncios/b.md", "retomar", "à parte"]), erro
    passos = roteiro("Gravação pendente com ficha editada")
    assert passos.index("à parte") < passos.index("**retomar**") < passos.index("de volta")
    ficha.write_bytes(original)
    assert chamar(projeto, "retomar", CHAVE)["estado"] == "concluido"
    anotar(ficha)
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "concluido"


@pytest.mark.parametrize("arquivo,antes,depois", [
    ("b.md", 'status: "PAUSED"', 'status: "ACTIVE"'), ("_indice.csv", "PAUSED", "ACTIVE"),
    ("b.md", 'meta_ad_id: "B"\n', ""), ("b.md", None, None),
])
def test_pendencia_com_campo_mudado_manda_desfazer_e_nunca_copiar_a_mudanca(projeto, arquivo, antes, depois):
    interromper(projeto, entrada(projeto), "2026-12-01.md")
    p = projeto / "registry/anuncios" / arquivo
    original = p.read_bytes()
    if antes is None:
        p.unlink()
    else:
        assert antes in original.decode()
        p.write_bytes(original.decode().replace(antes, depois).encode())
    erro = chamar(projeto, "retomar", CHAVE, erro=True)
    assert all(t in erro for t in ["registry/anuncios/" + arquivo, "pendente", "à parte", "retomar"]), erro
    assert "mesmo valor" not in erro and "registry/README.md" not in erro, "mandaria mexer em mais um arquivo"
    p.write_bytes(original)
    assert chamar(projeto, "retomar", CHAVE)["estado"] == "concluido"


def test_revisao_de_dia_gravado_pela_versao_antiga_so_cita_o_que_mudou(projeto):
    a = chamar(projeto, "gravar", entrada(projeto))
    e = entrada(projeto)
    e["dia"]["alerta_perda_motivo"] = "sem ledger"  # campo que a versão antiga não devolvia
    b = chamar(projeto, "gravar", dict(e, anterior=a["id"], parametros={"meta_centavos": 90000}))
    assert "Mudou parametros." in (projeto / b["relatorio"]).read_text(encoding="utf-8")
    e["dia"]["compras"] = e["anuncios"][1]["compras"] = 5
    c = chamar(projeto, "gravar", dict(e, anterior=b["id"], parametros={"meta_centavos": 90000}, versao_fonte=2))
    assert "Mudou anuncios, dia, versao_fonte." in (projeto / c["relatorio"]).read_text(encoding="utf-8")


def test_ordem_dos_campos_do_recorte_nao_e_edicao(projeto):
    # o exemplo do ritual.md traz o recorte em outra ordem que a da saída de recorte
    e = entrada(projeto)
    e["recorte"] = dict(reversed(e["recorte"].items()))
    interromper(projeto, e, ".pendente")
    a = chamar(projeto, "retomar", CHAVE)
    assert a["estado"] == "concluido" and chamar(projeto, "consultar", CHAVE)["id"] == a["id"]
    # relatório que uma versão antiga gravou em outra ordem volta a ser lido, e uma nota nele continua travando
    relatorio = projeto / a["relatorio"]
    cabecalho, corpo = relatorio.read_text(encoding="utf-8").split("\n---\n", 1)
    linhas = cabecalho.split("\n")
    assert linhas[3].startswith("id_operacao") and len(linhas) > 12
    relatorio.write_text("\n".join(linhas[:4] + linhas[:3:-1]) + "\n---\n" + corpo, encoding="utf-8")
    assert chamar(projeto, "consultar", CHAVE)["id"] == a["id"]
    linha_da_nota = anotar(relatorio).count(b"\n") + 1
    assert f"foi editado depois de gravado, a partir da linha {linha_da_nota}." in chamar(projeto, "consultar", CHAVE, erro=True)


@pytest.mark.parametrize("etapa", [".pendente", "2026-12-01.md", "a.md"])
def test_pendencia_da_versao_antiga_com_recorte_em_outra_ordem_e_retomada(projeto, tmp_path, etapa):
    # a versão antiga escrevia o recorte na ordem em que ele chegava
    fonte, ordenado = SCRIPT.read_text(encoding="utf-8"), 'dict(sorted(plano["recorte"].items()))'
    assert fonte.count(ordenado) == 1
    antiga = tmp_path / "antiga.py"
    antiga.write_text(fonte.replace(ordenado, 'plano["recorte"]'), encoding="utf-8")
    e = entrada(projeto)
    e["recorte"] = dict(reversed(e["recorte"].items()))
    interromper(projeto, e, etapa, antiga)
    assert "pendente" in chamar(projeto, "gravar", dia_n(projeto, 1, dict(id="x", recorte=e["recorte"])) | dict(referencias={}), erro=True)
    r = chamar(projeto, "retomar", CHAVE)
    assert r["estado"] == "concluido" and chamar(projeto, "consultar", CHAVE)["id"] == r["id"]
    for k in "ab":
        assert (projeto / f"registry/anuncios/{k}.md").read_text(encoding="utf-8").count("Proposta") == 1


def test_pendencia_com_relatorio_de_outro_formato_nao_e_concluida(projeto, tmp_path):
    fonte, campo = SCRIPT.read_text(encoding="utf-8"), 'revisao=plano["revisao"], '
    assert fonte.count(campo) == 1
    outra = tmp_path / "outra.py"
    outra.write_text(fonte.replace(campo, ""), encoding="utf-8")
    interromper(projeto, entrada(projeto), "2026-12-01.md", outra)
    antes = arquivos(projeto)
    assert "outra versão do plugin" in chamar(projeto, "retomar", CHAVE, erro=True)
    assert arquivos(projeto) == antes


def test_motivo_do_alerta_nulo_nao_vira_revisao_do_mesmo_dia(projeto):
    # Gravado por uma versão que ainda não devolvia o motivo e repetido por uma que devolve.
    r = chamar(projeto, "gravar", entrada(projeto))
    antes = arquivos(projeto)
    repetido = entrada(projeto)
    repetido["dia"]["alerta_perda_motivo"] = "sem ledger"
    assert chamar(projeto, "gravar", repetido)["id"] == r["id"]
    assert arquivos(projeto) == antes


INICIO = SCRIPT.parents[3] / "scripts/iniciar_workspace.py"
MODELO = SCRIPT.parents[3] / "templates/registry.md"


def modelo_do_registro():
    """O que o template ensina: as colunas de cada nível, uma linha de índice e a ficha dela."""
    texto = MODELO.read_text(encoding="utf-8")
    colunas = {nivel: re.findall(r"`(\w+)`", campos)
               for nivel, campos in re.findall(r"^\| `(\w+)/` \| (.+?) \|$", texto, re.M)}
    cabecalho, linha = re.search(r"```csv\n(.*?)```", texto, re.S)[1].splitlines()
    return colunas, dict(zip(cabecalho.split(","), linha.split(","))), re.search(r"```markdown\n(.*?)```", texto, re.S)[1]


def test_projeto_novo_grava_a_primeira_proposta_com_o_modelo_do_registro(tmp_path):
    subprocess.run([sys.executable, "-B", str(INICIO)], cwd=tmp_path, check=True, capture_output=True)
    base = tmp_path / "marketing"
    assert (base / "registry/README.md").read_bytes() == MODELO.read_bytes()
    assert (base / "registry/criativos").is_dir()
    colunas, exemplo, ficha = modelo_do_registro()
    assert set(colunas) == {"anuncios", "conjuntos", "campanhas"}
    assert list(exemplo) == colunas["anuncios"]
    i = exemplo["meta_ad_id"]
    for nivel, campos in colunas.items():
        indice = base / "registry" / nivel / "_indice.csv"
        assert indice.read_text(encoding="utf-8") == ",".join(campos) + "\n", "índice nasce vazio, com as colunas do modelo"
        id_do_nivel = next(c for c in campos if c.startswith("meta_"))
        with indice.open("a", newline="", encoding="utf-8") as f:
            csv.writer(f, lineterminator="\n").writerow([exemplo.get(c, i) for c in campos])
        indice.with_name(exemplo["slug"] + ".md").write_text(ficha.replace("meta_ad_id", id_do_nivel), encoding="utf-8")
    e = entrada(base)
    e["anuncios"] = [dict(id=i, gasto_centavos=7000, compras=0)]
    e["dia"]["elegiveis"] = {i: 15}
    e["propostas"] = [dict(nivel=n, slug=exemplo["slug"], id=i, acao="revisar", motivo="primeira leitura") for n in colunas]
    r = chamar(base, "gravar", e)
    assert r["estado"] == "concluido" and len(r["propostas"]) == 3
    for nivel in colunas:
        assert "primeira leitura" in (base / "registry" / nivel / (exemplo["slug"] + ".md")).read_text(encoding="utf-8")
    assert chamar(base, "consultar", CHAVE)["estado"] == "concluido"


def test_inicio_nao_mexe_em_indice_que_ja_existe(tmp_path):
    indice = tmp_path / "marketing/registry/anuncios/_indice.csv"
    indice.parent.mkdir(parents=True)
    indice.write_text("slug,meta_ad_id,atualizado_em\nmeu,1,2026-12-01\n", encoding="utf-8")
    subprocess.run([sys.executable, "-B", str(INICIO)], cwd=tmp_path, check=True, capture_output=True)
    assert indice.read_text(encoding="utf-8") == "slug,meta_ad_id,atualizado_em\nmeu,1,2026-12-01\n"


@pytest.mark.parametrize("arquivo,antes,depois,termos", [
    ("_indice.csv", None, None, ["registry/README.md"]),
    ("a.md", None, None, ["registry/README.md"]),
    ("_indice.csv", "\na,", "\nz,", ["falta a linha a"]),
    ("_indice.csv", "atualizado_em", "data", ["atualizado_em"]),
    ("_indice.csv", '"Decisão humana, manter"', "Decisão humana, manter", ["entre aspas"]),
    ("a.md", 'meta_ad_id: "A"\n', "", ["meta_ad_id"]),
    ("a.md", 'atualizado_em: "2026-11-01"\n', "", ["atualizado_em"]),
    ("a.md", 'meta_ad_id: "A"', 'meta_ad_id: "9"', ["meta_ad_id", "_indice.csv"]),
    ("a.md", "extra: preservar\n---\n", "extra: preservar\n", ["frontmatter"]),
])
def test_erro_do_registro_diz_o_arquivo_e_o_que_falta(projeto, arquivo, antes, depois, termos):
    p = projeto / "registry/anuncios" / arquivo
    if antes is None:
        p.unlink()
    else:
        s = p.read_text(encoding="utf-8")
        assert antes in s
        p.write_text(s.replace(antes, depois, 1), encoding="utf-8")
    erro = chamar(projeto, "gravar", entrada(projeto), erro=True)
    assert all(t in erro for t in ["registry/anuncios/" + arquivo, *termos]), erro
    assert "Errno" not in erro and not (projeto / "inteligencia").exists()


def test_coluna_propria_com_qualquer_nome_nao_trava_a_gravacao(projeto):
    assert "colunas suas" in MODELO.read_text(encoding="utf-8")
    valores = {"público-alvo": "mães de primeira viagem", "página de destino": "/ofertas", "CTR % (meta)": "2,5", "R$/dia": "40"}
    preencher(projeto, "a", valores, ["indice", "ficha"])
    r = chamar(projeto, "gravar", entrada(projeto))
    assert r["estado"] == "concluido" and chamar(projeto, "consultar", CHAVE)["id"] == r["id"]
    ficha = projeto / "registry/anuncios/a.md"
    assert all(f'{k}: "{v}"' in ficha.read_text(encoding="utf-8") for k, v in valores.items())
    # e continua conferindo o valor dela
    ficha.write_text(ficha.read_text(encoding="utf-8").replace("/ofertas", "/natal"), encoding="utf-8")
    assert "página de destino" in chamar(projeto, "consultar", CHAVE, erro=True)


def test_campo_repetido_na_ficha_so_trava_quando_e_coluna_do_indice(projeto):
    r = chamar(projeto, "gravar", entrada(projeto))
    for _ in range(2):
        preencher(projeto, "a", {"data-fim": "2026-12-20", "observação": "ver com o time"}, ["ficha"])
    assert chamar(projeto, "consultar", CHAVE)["id"] == r["id"], "campo que o índice não tem não interessa ao diário"
    preencher(projeto, "a", {"status": "ACTIVE"}, ["ficha"])
    erro = chamar(projeto, "consultar", CHAVE, erro=True)
    assert "registry/anuncios/a.md" in erro and "repetido" in erro and "status" in erro, erro


@pytest.mark.parametrize("coluna", ["#vendas", "-x"])
def test_coluna_que_nao_cabe_na_ficha_manda_trocar_o_nome(projeto, coluna):
    preencher(projeto, "a", {coluna: "5"}, ["indice", "ficha"])
    erro = chamar(projeto, "gravar", entrada(projeto), erro=True)
    assert coluna in erro and "nome da coluna" in erro and "registry/anuncios/_indice.csv" in erro, erro
    assert "não comece com # nem hífen" in corrido(MODELO)


def test_linha_em_branco_no_indice_nao_trava_e_continua_no_arquivo(projeto):
    # em branco de verdade, e a que o Excel deixa quando alguém apaga o conteúdo da linha
    indice = projeto / "registry/anuncios/_indice.csv"
    indice.write_text(indice.read_text(encoding="utf-8").replace("\nb,", "\n\n,,,,\nb,") + "\n", encoding="utf-8")
    assert chamar(projeto, "gravar", entrada(projeto))["estado"] == "concluido"
    linhas = indice.read_text(encoding="utf-8").split("\n")
    assert [linha[:2] for linha in linhas] == ["sl", "a,", "", ",,", "b,", "or", "", ""]
    assert "2026-12-01" in linhas[1] and "2026-12-01" in linhas[4]
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "concluido"
    indice.write_text("\n".join(linhas).replace("\nb,", "\n,"), encoding="utf-8")
    assert "linha CSV 5 sem slug" in chamar(projeto, "consultar", CHAVE, erro=True)


@pytest.mark.parametrize("valores,aspas", [(4, False), (6, True)])
def test_dica_das_aspas_so_quando_sobra_valor_na_linha(projeto, valores, aspas):
    indice = projeto / "registry/anuncios/_indice.csv"
    indice.write_text(indice.read_text(encoding="utf-8") + ",".join(["novo", "9", "2026-12-01", "x", "y", "z"][:valores]) + "\n",
                      encoding="utf-8")
    erro = chamar(projeto, "gravar", entrada(projeto), erro=True)
    assert f"linha CSV 5 com {valores} valores para 5 colunas" in erro and ("aspas" in erro) is aspas, erro


def test_indice_salvo_pelo_excel_e_lido_e_separador_errado_e_dito(projeto):
    indice = projeto / "registry/anuncios/_indice.csv"
    original = indice.read_bytes()
    indice.write_bytes(b"\xef\xbb\xbf" + original)
    assert chamar(projeto, "gravar", entrada(projeto))["estado"] == "concluido"
    gravado = indice.read_bytes()
    assert gravado.startswith(b"\xef\xbb\xbfslug,") and gravado.count(b"2026-12-01") == 2
    assert chamar(projeto, "consultar", CHAVE)["estado"] == "concluido"
    indice.write_bytes(gravado.replace(b",", b";"))
    erro = chamar(projeto, "consultar", CHAVE, erro=True)
    assert "separad" in erro and "vírgula" in erro and "registry/anuncios/_indice.csv" in erro
