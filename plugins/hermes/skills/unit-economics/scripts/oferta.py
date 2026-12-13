#!/usr/bin/env python3
"""Margem de um pedido observado. Leia JSON no stdin com valores em centavos."""

import json
import sys
from decimal import Decimal, ROUND_HALF_UP, localcontext


def centavos(valor):
    if type(valor) is not int or valor < 0:
        raise ValueError("use apenas valores inteiros não negativos em centavos")
    return valor


def calcular(pedido):
    if not isinstance(pedido, dict) or set(pedido) != {
        "subtotal", "fornecedor", "taxas", "frete_absorvido", "cac", "descontos"
    }:
        raise ValueError("informe subtotal, fornecedor, taxas, frete_absorvido, cac e descontos")
    descontos = pedido["descontos"]
    if not isinstance(descontos, dict) or set(descontos) != {"progressivo", "pix", "cupom"}:
        raise ValueError("informe os abatimentos observados de progressivo, pix e cupom")
    total = sum(centavos(d) for d in descontos.values())
    ticket = centavos(pedido["subtotal"]) - total
    if ticket <= 0:
        raise ValueError("ticket após descontos deve ser positivo")
    contribuicao = ticket - sum(centavos(pedido[c]) for c in ("fornecedor", "taxas", "frete_absorvido"))
    apos_cac = contribuicao - centavos(pedido["cac"])
    with localcontext() as contexto:
        contexto.prec = len(str(abs(apos_cac))) + len(str(ticket)) + 6
        percentual = (Decimal(apos_cac * 100) / ticket).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {
        "desconto_total": total,
        "empilhamento": sum(d > 0 for d in descontos.values()) > 1,
        "ticket": ticket,
        "contribuicao": contribuicao,
        "apos_cac": apos_cac,
        "margem_liquida_pct": str(percentual),
    }


if __name__ == "__main__":
    try:
        print(json.dumps(calcular(json.load(sys.stdin)), ensure_ascii=False))
    except ValueError as erro:
        print(f"Entrada inválida. {erro}", file=sys.stderr)
        sys.exit(2)
