#!/usr/bin/env python3
"""Confere um recorte agregado pelo stdin. Não acessa contas nem decide verba."""

import json
import re
import sys
from datetime import date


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


def custo(gasto, pedidos):
    # Divisão inteira em centavos, com meio centavo arredondado para cima.
    return (2 * gasto + pedidos) // (2 * pedidos) if pedidos else None


def conferir(entrada):
    p = entrada["plataforma"]
    ledger = entrada.get("ledger")
    limite = entrada.get("limite")
    campos = ("conta", "inicio", "fim", "moeda", "fuso")
    recorte = {k: p[k] for k in campos}
    fim = data(p["fim"])
    if data(p["inicio"]) > fim or not re.fullmatch("[A-Z]{3}", p["moeda"]):
        raise ValueError("período ou moeda inválidos")
    if not all(map(texto, recorte.values())) or not texto(p["atribuicao"]):
        raise ValueError("recorte ou atribuição ausente")
    for item in (p, ledger, limite):
        if item is not None and (not texto(item["fonte"]) or any(item[k] != p[k] for k in campos)):
            raise ValueError("fonte ausente ou recortes incompatíveis")

    gasto = natural(p["gasto_centavos"])
    compras = natural(p["compras"])
    total = venda = 0
    elegiveis, suspensos = {}, {}
    if not isinstance(entrada["anuncios"], list):
        raise ValueError("informe a lista de anúncios")
    for a in entrada["anuncios"]:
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
            try:
                dias = (fim - data(a.get("ultima_edicao"))).days
            except ValueError:
                dias = -1
            if dias < 0 or not texto(a.get("fonte_edicao")):
                suspensos[chave] = "edicao-incerta"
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
        "alerta_perda": -resultado >= teto if teto is not None and resultado is not None else None,
        "elegiveis": elegiveis, "suspensos": suspensos,
    }


if __name__ == "__main__":
    try:
        print(json.dumps(conferir(json.load(sys.stdin)), allow_nan=False))
    except (KeyError, TypeError, ValueError, OverflowError) as erro:
        motivo = str(erro) if type(erro) is ValueError else "confira os campos do JSON"
        print("conta: " + motivo, file=sys.stderr)
        sys.exit(2)
