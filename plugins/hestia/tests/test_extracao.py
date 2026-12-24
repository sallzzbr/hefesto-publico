"""Etapa de extracao do cupom (issue 255). Todos os cupons sao sinteticos.

O que precisa valer: nenhum campo incerto vira valor, a duvida que muda o lancamento aparece
agrupada, e o que esta claro segue pronto. O limite tambem tem teste: troca feita ja na
transcricao passa, e a saida diz que essa conferencia e humana.
"""

from __future__ import annotations

import copy
import io
import json

import pytest

from executar import executar, falhar, rodar

ILEGIVEL = {"situacao": "ilegivel"}
AUSENTE = {"situacao": "ausente"}


def linha(posicao, nome, qtd, un, unit, total, trecho=None, fonte="foto 1", **extra):
    if trecho is None:
        trecho = f"{nome} {qtd} {un} x {unit} {total}"
    return {"fonte": fonte, "posicao": f"linha {posicao}", "trecho": trecho, "nome": nome,
            "quantidade": qtd, "unidade": un, "valor_unitario": unit, "valor_total": total, **extra}


def arroz(**k):
    return linha(1, "ARROZ TESTE 5KG", "1", "un", "18,90", "18,90", **k)


def leite(**k):
    return linha(2, "LEITE TESTE 1L", "6", "un", "4,89", "29,34", **k)


def cupom(*linhas, total="48,24", tipo="foto", **extra):
    return {"tipo": tipo, "mercado": "Mercado Teste", "data": "2026-07-12",
            "total_da_nota": total, "linhas": list(linhas), **extra}


@pytest.fixture
def extrair(monkeypatch):
    def _extrair(dados, *args):
        monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(dados)))
        return rodar("extracao.py", "--extracao", "-", *args)
    return _extrair


@pytest.fixture
def recusar(monkeypatch):
    def _recusar(dados, *args):
        monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(dados)))
        return falhar("extracao.py", "--extracao", "-", *args)
    return _recusar


def tipos(r):
    return [d["tipo"] for d in r["duvidas"]]


def ids(itens):
    return [i["id"] for i in itens]


def test_cupom_limpo_fica_pronto_sem_pergunta(extrair):
    r = extrair(cupom(arroz(), leite()))
    assert r["estado"] == "pronto_para_revisao" and r["duvidas"] == [] and r["avisos"] == []
    assert r["conferencia_do_total"]["estado"] == "confere"
    assert r["itens_prontos"][1]["conferencias"] == ["trecho", "conta"]
    assert r["itens_prontos"][1]["origem"] == "foto 1, linha 2"


# --- linhas trocadas com total correto --------------------------------------------------------

def trocados():
    a, b = arroz(), leite()
    for campo in ("quantidade", "valor_unitario", "valor_total"):
        a[campo], b[campo] = b[campo], a[campo]
    return a, b


def test_o_nota_py_sozinho_aceita_a_troca(tmp_path):
    """A linha de base: soma, conta por linha e total impresso fecham com o preco trocado."""
    itens, catalogo = tmp_path / "itens.csv", tmp_path / "produtos.csv"
    itens.write_text(
        "data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota\n"
        "2026-07-12;Mercado Teste;Arroz;6;un;4,89;29,34;2026-07-12-1\n"
        "2026-07-12;Mercado Teste;Sabao;1;un;18,90;18,90;2026-07-12-1\n", encoding="utf-8")
    catalogo.write_text("produto;categoria\nArroz;Alimentação\nSabao;Limpeza\n", encoding="utf-8")
    r = rodar("nota.py", "--itens", str(itens), "--catalogo", str(catalogo),
              "--nota", "2026-07-12-1", "--total-da-nota", "48,24")
    assert r["divergencias_de_extracao"] == []
    assert r["conferencia_do_total_da_nota"]["confere"] is True


def test_troca_entre_linhas_e_apontada_mesmo_com_total_correto(extrair):
    r = extrair(cupom(*trocados()))
    assert r["itens_prontos"] == [] and ids(r["itens_pendentes"]) == ["L1", "L2"]
    assert tipos(r) == ["valor_total"]
    casos = r["duvidas"][0]["casos"]
    assert "aparece em L2, possivel troca" in casos[0]["detalhe"]
    assert "aparece em L1, possivel troca" in casos[1]["detalhe"]


def test_nome_trocado_entre_linhas_tambem_e_apontado(extrair):
    a, b = arroz(), leite()
    a["nome"], b["nome"] = b["nome"], a["nome"]
    r = extrair(cupom(a, b))
    assert tipos(r) == ["nome"] and r["itens_prontos"] == []


def test_so_o_total_trocado_tambem_e_apontado(extrair):
    a, b = arroz(), leite()
    a["valor_total"], b["valor_total"] = b["valor_total"], a["valor_total"]
    r = extrair(cupom(a, b))
    assert r["itens_prontos"] == []


def test_limite_troca_na_propria_transcricao_passa_e_a_saida_pede_conferencia_humana(extrair):
    r = extrair(cupom(
        linha(1, "ARROZ TESTE 5KG", "6", "un", "4,89", "29,34"),
        linha(2, "LEITE TESTE 1L", "1", "un", "18,90", "18,90")))
    assert r["estado"] == "pronto_para_revisao"
    assert "precos trocados ja na transcricao" in r["conferencia_humana"]
    assert all(i["trecho"] and i["origem"] for i in r["itens_prontos"])


# --- peso decimal -----------------------------------------------------------------------------

@pytest.mark.parametrize("peso, total", [("0,850", "21,17"), ("0,850", "21,16"), ("1.250", "31,13")])
def test_peso_decimal(extrair, peso, total):
    r = extrair(cupom(linha(1, "FRANGO TESTE", peso, "kg", "24,90", total), total=total))
    item = r["itens_prontos"][0]
    assert item["quantidade"] == peso.replace(",", ".")
    assert "conta" in item["conferencias"]


def test_peso_com_virgula_deslocada_nao_passa(extrair):
    l = linha(1, "FRANGO TESTE", "8,50", "kg", "24,90", "21,17",
              trecho="FRANGO TESTE 0,850 kg x 24,90 21,17")
    r = extrair(cupom(l, total="21,17"))
    assert r["itens_prontos"][0]["quantidade"] is None
    assert r["itens_prontos"][0]["valor_total"] == "21.17"


# --- desconto ---------------------------------------------------------------------------------

def com_desconto(total_impresso, desconto="3,00", **mudancas):
    l = linha(1, "CAFE TESTE", "2", "un", "10,00", total_impresso, desconto=desconto,
              trecho=f"CAFE TESTE 2 un x 10,00 {total_impresso} DESCONTO -3,00")
    return {**l, **mudancas}


@pytest.mark.parametrize("impresso", ["20,00", "17,00"])
def test_desconto_com_total_cheio_ou_liquido(extrair, impresso):
    r = extrair(cupom(com_desconto(impresso), total="17,00"))
    assert r["estado"] == "pronto_para_revisao"
    assert r["itens_prontos"][0]["valor_total"] == "17.00"
    assert r["itens_prontos"][0]["desconto_aplicado"] == "3.00"


def test_desconto_sem_a_conta_para_provar_vira_pergunta(extrair):
    r = extrair(cupom(com_desconto("20,00", quantidade=ILEGIVEL), total="17,00"))
    assert tipos(r) == ["desconto"] and r["itens_prontos"] == []


def test_desconto_que_nao_fecha_de_nenhum_jeito_vira_pergunta(extrair):
    r = extrair(cupom(com_desconto("19,00"), total="17,00"))
    assert tipos(r) == ["desconto"]


def test_desconto_ilegivel_vira_pergunta(extrair):
    r = extrair(cupom(com_desconto("20,00", desconto=ILEGIVEL), total="17,00"))
    assert tipos(r) == ["desconto"]


def test_desconto_esquecido_no_trecho_gera_aviso_e_a_soma_diverge(extrair):
    r = extrair(cupom(com_desconto("20,00", desconto=AUSENTE), total="17,00"))
    assert any("3,00 sem campo" in a for a in r["avisos"])
    assert tipos(r) == ["total_da_nota"]


def test_desconto_geral_nao_e_rateado_sozinho(extrair):
    dados = cupom(arroz(), leite(), total="43,24", desconto_da_nota="5,00")
    r = extrair(dados)
    assert tipos(r) == ["total_da_nota"]
    assert "desconto geral 5.00 ainda sem distribuicao" in r["duvidas"][0]["casos"][0]["detalhe"]
    aceito = extrair({**dados, "total_divergente_aceito": True})
    assert aceito["duvidas"] == [] and "aceita pelo usuario" in aceito["avisos"][0]


def test_desconto_geral_com_total_igual_a_soma_cheia_tambem_pergunta(extrair):
    """O total lido era o de antes do desconto: a soma batia, e o livro ficava com 5,00 a mais."""
    dados = cupom(arroz(produto="Arroz"), leite(produto="Leite"), total="48,24", desconto_da_nota="5,00")
    r = extrair(dados, "--sem-nota")
    assert tipos(r) == ["desconto_geral"] and r["linhas_csv"] is None
    assert "desconto geral 5.00" in r["duvidas"][0]["casos"][0]["detalhe"]
    aceito = extrair({**dados, "total_divergente_aceito": True})
    assert aceito["duvidas"] == [] and "aceita pelo usuario" in aceito["avisos"][0]
    # O usuario confirma que pagou 48,24: o desconto ja estava no preco das linhas.
    pago = {"situacao": "confirmado", "valor": "48,24"}
    assert extrair({**dados, "total_da_nota": pago})["duvidas"] == []


@pytest.mark.parametrize("total", ["43,24", AUSENTE])
def test_desconto_distribuido_em_item_sem_quantidade_encerra_com_o_total_confirmado(extrair, total):
    """Sem quantidade nao ha conta que mostre a distribuicao: quem fecha a duvida e o total pago."""
    pago = lambda v: {"situacao": "confirmado", "valor": v}
    a = {**arroz(), "quantidade": ILEGIVEL, "valor_unitario": ILEGIVEL, "valor_total": pago("13,90")}
    assert extrair(cupom(a, leite(), total=pago("43,24"), desconto_da_nota="5,00"))["duvidas"] == []
    # O total lido, sozinho, pode ser o de antes do desconto.
    r = extrair(cupom(a, leite(), total=total, desconto_da_nota="5,00"))
    assert tipos(r) == ["desconto_geral" if total == "43,24" else "total_da_nota"]


@pytest.mark.parametrize("total", ["43,24", AUSENTE])
def test_desconto_geral_distribuido_pelo_usuario_encerra_a_duvida(extrair, total):
    a = {**arroz(), "valor_total": {"situacao": "confirmado", "valor": "16,90"}}
    b = {**leite(), "valor_total": {"situacao": "confirmado", "valor": "26,34"}}
    r = extrair(cupom(a, b, total=total, desconto_da_nota="5,00"))
    assert r["duvidas"] == [] and not any("desconto geral" in aviso for aviso in r["avisos"])
    # Distribuir so uma parte nao encerra.
    r = extrair(cupom(a, leite(), total="46,24", desconto_da_nota="5,00"))
    assert tipos(r) == ["desconto_geral"]


@pytest.mark.parametrize("geral, tipo", [("2,00", []), ("2,02", ["desconto_geral"])])
def test_distribuicao_tolera_so_o_centavo_da_balanca(extrair, geral, tipo):
    """0,850 kg x 24,90 da 21,165, e o cupom imprime 21,17."""
    frango = linha(1, "FRANGO TESTE", "0,850", "kg", "24,90", "21,17")
    frango["valor_total"] = {"situacao": "confirmado", "valor": "19,17"}
    assert tipos(extrair(cupom(frango, total="19,17", desconto_da_nota=geral))) == tipo


def test_centavo_exato_entre_a_conta_e_o_valor_confirmado_nao_e_desconto(extrair):
    """1 x 12,45 confirmado em 12,44 e arredondamento: o desconto de 0,01 do rodape segue sem lugar."""
    l = linha(1, "SUCO TESTE", "1", "un", "12,45", "12,45")
    l["valor_total"] = {"situacao": "confirmado", "valor": "12,44"}
    assert tipos(extrair(cupom(l, total="12,44", desconto_da_nota="0,01"))) == ["desconto_geral"]


@pytest.mark.parametrize("geral", ["0,03", "0,01"])
def test_desconto_geral_de_centavos_nao_se_esconde_na_folga_dos_itens(extrair, geral):
    """A folga e do arredondamento da conta. Desconto impresso e exato e nao da folga nenhuma."""
    linhas = [linha(n, f"ITEM {'ABC'[n - 1]}", "1", "un", "10,00", "9,00", desconto="1,00",
                    trecho=f"ITEM {'ABC'[n - 1]} 1 un x 10,00 desc 1,00 9,00") for n in (1, 2, 3)]
    assert tipos(extrair(cupom(*linhas, total="27,00", desconto_da_nota=geral))) == ["desconto_geral"]


def test_desconto_geral_que_so_soma_os_das_linhas_nao_pergunta(extrair):
    """Muito cupom imprime no rodape 'descontos: 3,00' com o que ja saiu em cada linha."""
    r = extrair(cupom(com_desconto("20,00"), leite(), total="46,34", desconto_da_nota="3,00"))
    assert r["duvidas"] == []
    # E uma leitura, nao uma prova: sai dita.
    assert any("desconto geral de 3.00 lido como a soma dos descontos das linhas" in a for a in r["avisos"])
    r = extrair(cupom(com_desconto("20,00"), leite(), total="46,34", desconto_da_nota="5,00"))
    assert tipos(r) == ["desconto_geral"]
    # O desconto da linha e o geral, um em cima do outro, com o geral ja distribuido.
    l = com_desconto("20,00", valor_total={"situacao": "confirmado", "valor": "12,00"})
    assert extrair(cupom(l, leite(), total="41,34", desconto_da_nota="5,00"))["duvidas"] == []


def test_desconto_geral_sem_total_legivel_tambem_pergunta(extrair):
    r = extrair(cupom(arroz(), total=ILEGIVEL, desconto_da_nota="5,00"))
    assert tipos(r) == ["total_da_nota"]


@pytest.mark.parametrize("geral", [ILEGIVEL, {"situacao": "divergente", "leituras": ["5,00", "6,00"]}])
def test_desconto_geral_ilegivel_e_avisado(extrair, geral):
    r = extrair(cupom(arroz(), total="18,90", desconto_da_nota=geral))
    assert any("desconto geral" in a for a in r["avisos"])
    # Ha desconto impresso, a soma esta cheia e ninguem sabe quanto foi pago: tambem pergunta.
    assert tipos(r) == ["desconto_geral"]


# --- linha duplicada --------------------------------------------------------------------------

def dois_arroz(**k):
    segundo = arroz(**k)
    segundo["posicao"] = "linha 2"
    return arroz(), segundo


def test_linha_duplicada_que_estoura_o_total_vira_pergunta(extrair):
    r = extrair(cupom(*dois_arroz(), total="18,90"))
    assert tipos(r) == ["repeticao"] and r["itens_prontos"] == []
    assert "contando uma vez cada, a soma da o total impresso" in r["duvidas"][0]["casos"][0]["detalhe"]


def test_linha_repetida_de_verdade_fecha_o_total_e_nao_gera_pergunta(extrair):
    r = extrair(cupom(*dois_arroz(), total="37,80"))
    assert r["duvidas"] == [] and len(r["itens_prontos"]) == 2
    assert "L1, L2" in r["avisos"][0] or "L2, L1" in r["avisos"][0]


def test_linha_repetida_sem_total_impresso_pergunta(extrair):
    r = extrair(cupom(*dois_arroz(), total=AUSENTE))
    assert tipos(r) == ["repeticao"]


def test_resposta_distinta_ou_numeros_de_item_diferentes_encerram_a_duvida(extrair):
    assert extrair(cupom(*dois_arroz(distinta=True), total=AUSENTE))["duvidas"] == []
    a, b = dois_arroz(item="002")
    assert extrair(cupom({**a, "item": "001"}, b, total=AUSENTE))["duvidas"] == []


def test_mesma_posicao_ou_mesmo_item_na_mesma_foto_e_recusado(recusar):
    assert "ja foi usada" in recusar(cupom(arroz(), arroz()))
    assert "duas linhas da mesma fonte" in recusar(cupom(arroz(item="1"), leite(item="001")))


# --- quantidade ilegivel ----------------------------------------------------------------------

@pytest.mark.parametrize("quantidade", [
    ILEGIVEL, AUSENTE, {"situacao": "divergente", "leituras": ["6", "8"]}])
def test_quantidade_incerta_com_total_claro_segue_sem_pergunta_e_sem_valor(extrair, quantidade):
    l = leite(trecho="LEITE TESTE 1L ? un x 4,89 29,34")
    l["quantidade"] = quantidade
    r = extrair(cupom(l, total="29,34"))
    item = r["itens_prontos"][0]
    assert r["duvidas"] == []
    assert item["quantidade"] is None and item["valor_unitario"] is None
    assert item["valor_total"] == "29.34"
    assert item["situacoes"]["quantidade"] == quantidade["situacao"]
    assert any("sem quantidade" in a for a in r["avisos"])


def test_quantidade_inventada_e_descartada(extrair):
    r = extrair(cupom(leite(trecho="LEITE TESTE 1L x 4,89 29,34"), total="29,34"))
    item = r["itens_prontos"][0]
    assert item["quantidade"] is None and item["situacoes"]["quantidade"] == "divergente"


def test_unitario_inventado_a_partir_do_total_e_descartado(extrair):
    """Um numero do trecho sustenta um campo so."""
    r = extrair(cupom(arroz(trecho="ARROZ TESTE 5KG 1 un 18,90"), total="18,90"))
    assert r["itens_prontos"][0]["quantidade"] == "1"
    assert r["itens_prontos"][0]["valor_unitario"] is None


def test_unidade_ilegivel_deixa_quantidade_vazia(extrair):
    r = extrair(cupom({**leite(), "unidade": ILEGIVEL}, total="29,34"))
    assert r["itens_prontos"][0]["quantidade"] is None


# --- valor cortado ----------------------------------------------------------------------------

def test_valor_cortado_pergunta_e_mostra_a_conta_sem_preencher(extrair):
    l = leite(trecho="LEITE TESTE 1L 6 un x 4,89 29,")
    l["valor_total"] = ILEGIVEL
    r = extrair(cupom(arroz(), l))
    assert ids(r["itens_prontos"]) == ["L1"] and ids(r["itens_pendentes"]) == ["L2"]
    assert tipos(r) == ["valor_total"]
    assert "daria 29.34" in r["duvidas"][0]["casos"][0]["detalhe"]
    assert "valor_total" not in r["itens_pendentes"][0]
    assert r["conferencia_do_total"]["estado"] == "parcial"


@pytest.mark.parametrize("cortado, palpite", [
    ("29,", "29,00"), ("29,3", "29,30"), ("29", "29,00"), ("29,3?", "29,30"), ("2?,34", "2,34"),
    ("29,34?", "29,34"), ("?9,34", "9,34"), ("2?9,34", "9,34"), ("?.234,56", "234,56"),
    ("1.234,", "1234,00"), ("1.234,5?", "1234,00"), ("1.234,?", "1234,00"),
    ("1.25,80", "125,80"), ("1.25,80", "25,80")])
def test_palpite_sobre_valor_cortado_nao_passa(extrair, cortado, palpite):
    l = leite(trecho=f"LEITE TESTE 1L {cortado}")
    l.update(quantidade=AUSENTE, valor_unitario=AUSENTE, valor_total=palpite)
    r = extrair(cupom(l, total=palpite))
    assert r["itens_prontos"] == [] and tipos(r) == ["valor_total"]


@pytest.mark.parametrize("impresso, valor", [
    ("....29,34", "29,34"), ("29,34.", "29,34"), ("29,34, pago", "29,34"), ("1.234,56", "1234,56")])
def test_pontuacao_em_volta_nao_vira_valor_cortado(extrair, impresso, valor):
    l = leite(trecho=f"LEITE TESTE 1L {impresso}")
    l.update(quantidade=AUSENTE, valor_unitario=AUSENTE, valor_total=valor)
    assert extrair(cupom(l, total=valor))["duvidas"] == []


def test_resposta_do_usuario_fecha_a_duvida(extrair):
    l = leite(trecho="LEITE TESTE 1L 6 un x 4,89 29,")
    l["valor_total"] = {"situacao": "confirmado", "valor": "29,34"}
    r = extrair(cupom(arroz(), l))
    assert r["estado"] == "pronto_para_revisao"
    assert r["itens_prontos"][1]["conferencias"] == ["usuario"]


def test_confirmado_que_diverge_da_conta_vale_e_e_avisado(extrair):
    l = leite()
    l["valor_total"] = {"situacao": "confirmado", "valor": "25,00"}
    r = extrair(cupom(l, total="25,00"))
    assert r["duvidas"] == [] and any("valor confirmado 25.00" in a for a in r["avisos"])


# --- duas fotos da mesma nota -----------------------------------------------------------------

def test_fotos_sobrepostas_com_numero_de_item_contam_uma_vez(extrair):
    a, b = arroz(item="001"), leite(item="002")
    b2 = {**leite(item="2", fonte="foto 2"), "posicao": "linha 1"}
    r = extrair(cupom(a, b, b2))
    assert r["estado"] == "pronto_para_revisao" and len(r["itens_prontos"]) == 2
    assert r["itens_prontos"][1]["origem"] == "foto 1, linha 2; foto 2, linha 1"


def test_foto_legivel_supre_a_ilegivel_e_leituras_diferentes_viram_pergunta(extrair):
    cortada = {**leite(item="2", trecho="LEITE TESTE 1L 6 un x 4,89"), "valor_total": ILEGIVEL}
    boa = leite(item="2", fonte="foto 2")
    assert extrair(cupom(cortada, boa, total="29,34"))["duvidas"] == []
    outra = linha(1, "LEITE TESTE 1L", "6", "un", "4,89", "29,84", fonte="foto 2", item="2")
    r = extrair(cupom(leite(item="2"), outra, total="29,34"))
    assert tipos(r) == ["valor_total"]
    assert "29.34 / 29.84" in r["duvidas"][0]["casos"][0]["detalhe"]


def test_as_duas_fotos_ilegiveis_continuam_ilegiveis(extrair):
    a = {**leite(item="2"), "quantidade": ILEGIVEL}
    b = {**leite(item="2", fonte="foto 2"), "quantidade": ILEGIVEL}
    r = extrair(cupom(a, b, total="29,34"))
    assert r["itens_prontos"][0]["situacoes"]["quantidade"] == "ilegivel"


def test_confirmacao_vence_a_leitura_da_outra_foto(extrair):
    a = {**leite(item="2"), "valor_total": {"situacao": "confirmado", "valor": "29,34"}}
    b = {**leite(item="2", fonte="foto 2"), "valor_total": {"situacao": "divergente", "leituras": ["29,34", "29,84"]}}
    assert extrair(cupom(a, b, total="29,34"))["duvidas"] == []


def test_fotos_sobrepostas_sem_numero_geram_uma_pergunta_agrupada(extrair):
    a2, b2 = arroz(fonte="foto 2"), leite(fonte="foto 2")
    sabao = linha(9, "SABAO TESTE", "1", "un", "5,00", "5,00", fonte="foto 2")
    r = extrair(cupom(arroz(), leite(), a2, b2, sabao, total="53,24"))
    assert len(r["duvidas"]) == 1 and len(r["duvidas"][0]["casos"]) == 2
    assert "contando uma vez cada" in r["duvidas"][0]["casos"][0]["detalhe"]
    assert ids(r["itens_prontos"]) == ["L5"]


def test_mesmo_produto_em_outra_foto_com_preco_diferente_e_duvida_mas_em_pdf_nao(extrair):
    a = arroz()
    b = linha(1, "ARROZ TESTE 5KG", "1", "un", "19,90", "19,90", fonte="foto 2")
    assert tipos(extrair(cupom(a, b, total=AUSENTE))) == ["repeticao"]
    assert extrair(cupom(a, b, total=AUSENTE, tipo="pdf"))["duvidas"] == []


def test_produto_diferente_para_o_mesmo_item_e_recusado(recusar):
    assert "produtos diferentes" in recusar(cupom(
        leite(item="2", produto="Leite A"), leite(item="2", fonte="foto 2", produto="Leite B")))


# --- demais regras ----------------------------------------------------------------------------

def test_conta_que_nao_fecha_vira_pergunta(extrair):
    r = extrair(cupom(linha(1, "LEITE TESTE", "6", "un", "4,89", "24,34"), total="24,34"))
    assert tipos(r) == ["conta"]


@pytest.mark.parametrize("total, fecha", [
    ("29,34", True), ("29,35", True), ("29,33", True), ("29,36", False), ("29,32", False)])
def test_conta_aceita_um_centavo_e_pergunta_com_dois(extrair, total, fecha):
    r = extrair(cupom(linha(1, "LEITE TESTE", "6", "un", "4,89", total), total=total))
    assert tipos(r) == ([] if fecha else ["conta"])
    # Valor confirmado vale; a diferenca de dois centavos so e avisada.
    l = {**linha(1, "LEITE TESTE", "6", "un", "4,89", total), "valor_total": {"situacao": "confirmado", "valor": total}}
    assert extrair(cupom(l, total=total))["avisos"] == ([] if fecha else [
        f"L1: valor confirmado {total.replace(',', '.')}; a conta quantidade x unitario daria 29.34"])


@pytest.mark.parametrize("impresso, pago", [
    ("20,01", "17,01"), ("19,99", "16,99"), ("20,02", None), ("19,98", None),   # total cheio
    ("17,01", "17,01"), ("16,99", "16,99"), ("17,02", None), ("16,98", None)])  # total ja liquido
def test_desconto_da_linha_aceita_um_centavo_e_pergunta_com_dois(extrair, impresso, pago):
    r = extrair(cupom(com_desconto(impresso), total=pago or "17,00"))
    assert tipos(r) == ([] if pago else ["desconto"])
    assert [i["valor_total"] for i in r["itens_prontos"]] == ([pago.replace(",", ".")] if pago else [])


@pytest.mark.parametrize("total, estado", [("48,24", "confere"), ("48,25", "diverge"), ("48,23", "diverge")])
def test_total_da_nota_nao_tem_tolerancia(extrair, total, estado):
    """Item arredonda; total impresso, nao. Um centavo de diferenca e linha mal lida."""
    r = extrair(cupom(arroz(), leite(), total=total))
    assert r["conferencia_do_total"]["estado"] == estado
    assert tipos(r) == ([] if estado == "confere" else ["total_da_nota"])


def test_total_nao_positivo_vira_pergunta(extrair):
    r = extrair(cupom({**arroz(), "valor_total": {"situacao": "confirmado", "valor": "-18,90"}}))
    assert "cancelamento" in r["duvidas"][0]["casos"][0]["detalhe"]


def so_total(trecho, valor):
    l = arroz(trecho=trecho)
    return {**l, "quantidade": AUSENTE, "valor_unitario": AUSENTE, "valor_total": valor}


@pytest.mark.parametrize("impresso", [
    "-18,90", "- 18,90", "18,90-", "18,90 -", "-R$ 18,90", "R$ -18,90", "\u221218,90"])
def test_sinal_impresso_nao_se_perde(extrair, impresso):
    trecho = f"CANCELADO ARROZ TESTE 5KG {impresso}"
    sem_sinal = extrair(cupom(so_total(trecho, "18,90"), total=AUSENTE))
    assert sem_sinal["itens_prontos"] == []
    assert "nao aparece no trecho" in sem_sinal["duvidas"][0]["casos"][0]["detalhe"]
    com_sinal = extrair(cupom(so_total(trecho, "-18,90"), total=AUSENTE))
    assert "cancelamento" in com_sinal["duvidas"][0]["casos"][0]["detalhe"]


def test_travessao_de_texto_ditado_nao_e_sinal(extrair):
    l = so_total("arroz teste 5kg - 18,90", "18,90")
    assert extrair(cupom(l, total=AUSENTE, tipo="ditado"))["duvidas"] == []


def test_item_cancelado_sai_com_a_linha_do_cancelamento_e_o_csv_fecha(extrair):
    cancelado = {**so_total("CANCELADO ARROZ TESTE 5KG -18,90", "-18,90"), "posicao": "linha 2"}
    sal = linha(3, "SAL TESTE", "1", "un", "2,00", "2,00", produto="Sal")
    r = extrair(cupom(arroz(produto="Arroz"), cancelado, sal, total="2,00"), "--sem-nota")
    assert r["linhas_csv"] is None
    assert "tire da lista esta linha e a do item cancelado" in r["duvidas"][0]["casos"][0]["detalhe"]
    r = extrair(cupom(sal, total="2,00"), "--sem-nota")
    assert r["conferencia_do_total"]["estado"] == "confere"
    assert r["linhas_csv"] == "2026-07-12;Mercado Teste;Sal;1;un;2,00;2,00\n"


def test_mercado_e_data_incertos_sao_uma_pergunta_so(extrair):
    r = extrair({**cupom(arroz(), leite()), "data": ILEGIVEL, "mercado": AUSENTE})
    assert tipos(r) == ["cabecalho"] and len(r["duvidas"][0]["casos"]) == 2
    assert len(r["itens_prontos"]) == 2


def test_ditado_aceita_valor_inteiro(extrair):
    l = linha(1, "arroz teste", "2", "kg", "", "18,00", trecho="2kg de arroz teste por 18 reais", fonte="ditado")
    l["valor_unitario"] = AUSENTE
    r = extrair(cupom(l, total=AUSENTE, tipo="ditado"))
    assert r["duvidas"] == []
    assert (r["itens_prontos"][0]["quantidade"], r["itens_prontos"][0]["valor_total"]) == ("2", "18.00")


def test_duvidas_do_mesmo_tipo_saem_agrupadas(extrair):
    a, b = arroz(), leite()
    a["valor_total"] = b["valor_total"] = ILEGIVEL
    r = extrair(cupom(a, b))
    assert len(r["duvidas"]) == 1 and len(r["duvidas"][0]["casos"]) == 2


# --- linhas do CSV ----------------------------------------------------------------------------

def test_csv_preserva_colunas_e_passa_no_nota_py(extrair, tmp_path):
    frango = linha(3, "FRANGO TESTE", "0,850", "kg", "24,90", "21,17", produto="Frango")
    dados = cupom(arroz(produto="Arroz"), leite(produto="Leite; integral"), frango, total="69,41")
    r = extrair(dados, "--nota", "2026-07-12-1")
    assert r["linhas_csv"].splitlines() == [
        "2026-07-12;Mercado Teste;Arroz;1;un;18,90;18,90;2026-07-12-1",
        '2026-07-12;Mercado Teste;"Leite; integral";6;un;4,89;29,34;2026-07-12-1',
        "2026-07-12;Mercado Teste;Frango;0,850;kg;24,90;21,17;2026-07-12-1"]
    itens, catalogo = tmp_path / "i.csv", tmp_path / "p.csv"
    itens.write_text("data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota\n"
                     + r["linhas_csv"], encoding="utf-8")
    catalogo.write_text('produto;categoria\nArroz;A\n"Leite; integral";A\nFrango;A\n', encoding="utf-8")
    n = rodar("nota.py", "--itens", str(itens), "--catalogo", str(catalogo), "--nota", "2026-07-12-1",
              "--total-da-nota", "69,41")
    assert n["divergencias_de_extracao"] == [] and n["conferencia_do_total_da_nota"]["confere"]


def test_da_extracao_ate_a_analise_de_mercado(extrair, tmp_path):
    """O caminho inteiro do cupom, sem redigitar nada: extracao.py, nota.py e mercado.py leem o
    mesmo arquivo. Cada um passava sozinho enquanto `1 un` de 5 kg derrubava a analise."""
    dados = cupom(
        arroz(produto="Arroz 5kg"),
        linha(2, "CAFE UM 500G", "2", "un", "20,00", "40,00", desconto="10,00", produto="Café Um 500g",
              trecho="CAFE UM 500G 2 un x 20,00 40,00 DESCONTO -10,00"),
        linha(3, "CAFE DOIS 500G", "1", "un", "17,50", "17,50", produto="Café Dois 500g"),
        linha(4, "FRANGO TESTE", "0,850", "kg", "24,90", "21,17", produto="Frango"),
        linha(5, "LEITE TESTE 1L", ILEGIVEL, "un", "4,89", "29,34", produto="Leite 1l",
              trecho="LEITE TESTE 1L ? un x 4,89 29,34"),
        total="116,91")
    r = extrair(dados, "--nota", "2026-07-12-1")
    itens, catalogo = tmp_path / "2026-07-itens.csv", tmp_path / "produtos.csv"
    itens.write_text("data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota\n"
                     + r["linhas_csv"], encoding="utf-8")
    catalogo.write_text(
        "produto;tipo;marca;categoria;unidade_base;apelidos;conteudo\n"
        "Arroz 5kg;arroz;Teste;Alimentação;kg;;5 kg\nCafé Um 500g;café;Um;Alimentação;kg;;500 g\n"
        "Café Dois 500g;café;Dois;Alimentação;kg;;500 g\nFrango;frango;;Alimentação;kg;;\n"
        "Leite 1l;leite;Teste;Alimentação;l;;1 l\n", encoding="utf-8")
    arquivos = ("--itens", str(itens), "--catalogo", str(catalogo))

    n = rodar("nota.py", *arquivos, "--nota", "2026-07-12-1", "--total-da-nota", "116,91")
    assert n["conferencia_do_total_da_nota"]["confere"] and n["lancamento_proposto"]["total"] == "116.91"
    # So o desconto aparece como divergencia, e com o valor dele: e o que a skill manda explicar.
    assert [(d["produto"], d["diferenca"]) for d in n["divergencias_de_extracao"]] == [("Café Um 500g", "-10.00")]

    m = rodar("mercado.py", *arquivos)
    assert {e["produto"]: e["preco_ultimo"] for e in m["evolucao_de_preco"]} == {
        "Arroz 5kg": "3.78", "Café Um 500g": "30.00", "Café Dois 500g": "35.00", "Frango": "24.90"}
    assert m["comparacao_marcas"] == [{"tipo": "café", "unidade_base": "kg", "marcas": [
        {"marca": "Dois", "preco_medio": "35.00", "compras": 1},
        {"marca": "Um", "preco_medio": "30.00", "compras": 1, "preco_medio_etiqueta": "40.00"}]}]
    assert [s["produto"] for s in m["sem_comparacao"]] == ["Leite 1l"] and "sem_conversao" not in m
    assert m["visao_mensal"][0]["total"] == "116.91"


def test_csv_formato_anterior_e_campos_vazios(extrair):
    l = {**arroz(produto="Arroz"), "quantidade": AUSENTE, "unidade": AUSENTE}
    r = extrair(cupom(l, total="18,90"), "--sem-nota")
    assert r["linhas_csv"] == "2026-07-12;Mercado Teste;Arroz;;;;18,90\n"


def test_csv_preserva_unitario_com_tres_casas(extrair):
    l = linha(1, "GRANEL TESTE", "2", "kg", "4,895", "9,79", produto="Granel")
    r = extrair(cupom(l, total="9,79"), "--nota", "2026-07-12-1")
    assert ";2;kg;4,895;9,79;" in r["linhas_csv"]


def test_csv_nao_sai_com_duvida_nem_sem_produto(extrair):
    a, b = trocados()
    r = extrair(cupom(a, b), "--nota", "2026-07-12-1")
    assert r["linhas_csv"] is None and "duvidas" in r["linhas_csv_motivo"]
    r = extrair(cupom(arroz(produto="Arroz"), leite()), "--nota", "2026-07-12-1")
    assert r["linhas_csv"] is None and "L2" in r["linhas_csv_motivo"]


@pytest.mark.parametrize("nota", ["2026-07-13-1", "2026-07-12"])
def test_nota_com_formato_ou_data_errada_e_recusada(recusar, nota):
    assert "--nota" in recusar(cupom(arroz(), leite()), "--nota", nota)


# --- entrada malformada -----------------------------------------------------------------------

@pytest.mark.parametrize("campo, valor, esperado", [
    ("valor_total", {"situacao": "ilegivel", "valor": "18,90"}, "nao aceita valor"),
    ("valor_total", {"situacao": "divergente", "leituras": ["1", "1"]}, "duas leituras"),
    ("valor_total", {"situacao": "provavel", "valor": "18,90"}, "situacao em"),
    ("valor_total", "", "exige valor"),
    ("valor_total", "18,905", "mais de 2 casas"),
    ("valor_total", "I8,90", "nao e um valor"),
    ("quantidade", "0", "maior que zero"),
    ("unidade", "caixa", "fora do contrato"),
    ("trecho", "", "`trecho` vazio"),
    ("item", 1, "precisa ser texto"),
    ("distinta", "sim", "true ou false"),
    ("valro", "1", "chave desconhecida"),
])
def test_linha_malformada_e_recusada(recusar, campo, valor, esperado):
    assert esperado in recusar(cupom({**arroz(), campo: valor}))


def test_campo_sem_situacao_e_recusado(recusar):
    l = arroz()
    del l["quantidade"]
    assert "campo sem situacao" in recusar(cupom(l))


@pytest.mark.parametrize("mudanca, esperado", [
    ({"tipo": "video"}, "`tipo`"), ({"linhas": []}, "`linhas`"), ({"linhas": ["x"]}, "objeto"),
    ({"total_divergente_aceito": 1}, "true ou false"), ({"data": "12/07/2026"}, "AAAA-MM-DD")])
def test_nota_malformada_e_recusada(recusar, mudanca, esperado):
    assert esperado in recusar({**cupom(arroz()), **mudanca})


def test_json_invalido_ou_ausente_sai_com_erro(tmp_path):
    ruim = tmp_path / "x.json"
    ruim.write_text("{", encoding="utf-8")
    assert "JSON" in falhar("extracao.py", "--extracao", str(ruim))
    assert "JSON" in falhar("extracao.py", "--extracao", str(tmp_path / "nada.json"))


def test_nao_grava_nada_nem_muda_a_entrada(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    arquivo = tmp_path / "extracao.json"
    dados = cupom(*trocados())
    arquivo.write_text(json.dumps(copy.deepcopy(dados)), encoding="utf-8")
    assert executar("extracao.py", "--extracao", str(arquivo))[0] == 0
    assert [p.name for p in tmp_path.iterdir()] == ["extracao.json"]
    assert json.loads(arquivo.read_text(encoding="utf-8")) == dados
