#!/usr/bin/env python3
"""Confere um recorte agregado pelo stdin. Não acessa contas nem decide verba."""

import json
import re
import sys
from datetime import date

RECORTE = ("conta", "inicio", "fim", "moeda", "fuso")
ACEITOS = {
    "entrada": ("plataforma", "anuncios", "ledger", "limite"),
    "plataforma": (*RECORTE, "fonte", "atribuicao", "compras", "gasto_centavos"),
    "ledger": (*RECORTE, "fonte", "pagos_externos", "contribuicao_centavos"),
    "limite": (*RECORTE, "fonte", "centavos"),
    "anuncios": ("id", "gasto_centavos", "ficha", "objetivo_venda", "ultima_edicao", "fonte_edicao",
                 "ultimo_aumento", "fonte_aumento"),
}


def conhecer(valor, onde):
    # Um nome trocado (limites no lugar de limite) apagaria o alerta de perda sem erro.
    if not isinstance(valor, dict):
        raise ValueError(f"{onde}: esperado um objeto")
    for campo in valor:
        if campo not in ACEITOS[onde]:
            raise ValueError(f'campo desconhecido em {onde}: "{campo}" (aceitos: {", ".join(ACEITOS[onde])})')


def texto(valor):
    return isinstance(valor, str) and bool(valor.strip())


def natural(valor):
    if type(valor) is not int or valor < 0:
        raise ValueError("esperado um inteiro não negativo")
    return valor


def data(valor):
    if not texto(valor) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", valor):
        raise ValueError("data inválida")
    return date.fromisoformat(valor)


def dias_ate(fim, valor, fonte):
    # None quando a data falta, é posterior ao recorte ou veio sem fonte.
    try:
        dias = (fim - data(valor)).days
    except ValueError:
        return None
    return dias if dias >= 0 and texto(fonte) else None


def custo(gasto, pedidos):
    # Divisão inteira em centavos, com meio centavo arredondado para cima.
    return (2 * gasto + pedidos) // (2 * pedidos) if pedidos else None


def conferir(entrada):
    conhecer(entrada, "entrada")
    p = entrada["plataforma"]
    ledger = entrada.get("ledger")
    limite = entrada.get("limite")
    for onde, item in (("plataforma", p), ("ledger", ledger), ("limite", limite)):
        if item is not None or onde == "plataforma":
            conhecer(item, onde)
    recorte = {k: p[k] for k in RECORTE}
    fim = data(p["fim"])
    if data(p["inicio"]) > fim or not re.fullmatch("[A-Z]{3}", p["moeda"]):
        raise ValueError("período ou moeda inválidos")
    if not all(map(texto, recorte.values())) or not texto(p["atribuicao"]):
        raise ValueError("recorte ou atribuição ausente")
    for item in (p, ledger, limite):
        if item is not None and (not texto(item["fonte"]) or any(item[k] != p[k] for k in RECORTE)):
            raise ValueError("fonte ausente ou recortes incompatíveis")

    gasto = natural(p["gasto_centavos"])
    compras = natural(p["compras"])
    total = venda = 0
    elegiveis, suspensos = {}, {}
    if not isinstance(entrada["anuncios"], list):
        raise ValueError("informe a lista de anúncios")
    for a in entrada["anuncios"]:
        conhecer(a, "anuncios")
        chave = a["id"]
        if not texto(chave) or chave != chave.strip() or chave in elegiveis or chave in suspensos:
            raise ValueError("id vazio, ambíguo ou repetido")
        valor = natural(a["gasto_centavos"])
        total += valor
        if type(a["ficha"]) is not bool or type(a["objetivo_venda"]) is not bool:
            raise ValueError("ficha e objetivo_venda devem ser booleanos")
        if not a["ficha"]:
            suspensos[chave] = "sem-ficha"
        elif not a["objetivo_venda"]:
            suspensos[chave] = "fora-de-venda"
        else:
            venda += valor
            dias = dias_ate(fim, a.get("ultima_edicao"), a.get("fonte_edicao"))
            fonte = a.get("fonte_aumento")
            # Null escrito, com fonte, é a confirmação de que não houve aumento. Campo ausente não confirma nada.
            sem_aumento = "ultimo_aumento" in a and a["ultimo_aumento"] is None and texto(fonte)
            incertos = ["edicao-incerta"] if dias is None else []
            if not sem_aumento and dias_ate(fim, a.get("ultimo_aumento"), fonte) is None:
                incertos.append("aumento-incerto")
            if incertos:
                suspensos[chave] = " e ".join(incertos)
            else:
                elegiveis[chave] = dias
    if total != gasto:
        raise ValueError("soma dos anúncios diverge do gasto da conta")

    teto = None if limite is None else natural(limite["centavos"])
    if teto == 0:
        raise ValueError("o limite aprovado deve ser positivo")
    pagos = resultado = None
    if ledger is not None:
        pagos = natural(ledger["pagos_externos"])
        margem = ledger.get("contribuicao_centavos")
        if margem is not None:
            if type(margem) is not int:
                raise ValueError("contribuição deve ser inteira em centavos")
            resultado = margem - gasto
    faltou = []
    if ledger is None:
        faltou.append("sem ledger")
    elif resultado is None:
        faltou.append("sem contribuição no ledger")
    if teto is None:
        faltou.append("sem limite aprovado")

    return {
        **recorte, "atribuicao": p["atribuicao"], "fonte_plataforma": p["fonte"],
        "fonte_ledger": ledger["fonte"] if ledger is not None else None,
        "fonte_limite": limite["fonte"] if limite is not None else None,
        "gasto_centavos": gasto, "gasto_venda_centavos": venda,
        "compras": compras, "pagos_externos": pagos,
        "cpa_atribuido_centavos": custo(gasto, compras),
        "custo_pago_centavos": custo(gasto, pagos),
        "compras_por_pago": compras / pagos if pagos else None,
        "resultado_centavos": resultado, "limite_centavos": teto,
        "alerta_perda": None if faltou else -resultado >= teto,
        "alerta_perda_motivo": " e ".join(faltou) or None,
        "elegiveis": elegiveis, "suspensos": suspensos,
    }


if __name__ == "__main__":
    try:
        print(json.dumps(conferir(json.load(sys.stdin)), allow_nan=False))
    except (KeyError, TypeError, ValueError, OverflowError) as erro:
        motivo = str(erro) if type(erro) is ValueError else "confira os campos do JSON"
        print("conta: " + motivo, file=sys.stderr)
        sys.exit(2)
