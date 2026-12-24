#!/usr/bin/env python3
"""Analise de mercado: preco unitario comparavel, evolucao e quantidade fora do padrao.

Cobre a skill `analisar-mercado`, que ate agora comparava precos de cabeca. O erro aqui e sutil
e caro: comparar R$/un com R$/kg da uma conclusao invertida sobre qual marca e mais barata.

Regras que vem da skill e ficam travadas por golden test:

- **Preco comparavel = valor PAGO por `unidade_base` do catalogo**, convertendo `g -> kg`,
  `ml -> l` e, pelo `conteudo` do catalogo (quanto vem em 1 embalagem), `un -> kg` ou `un -> l`.
  Item sem catalogo NAO e comparado: vai para `sem_catalogo` com o motivo. Item sem conversao
  segura vai para `sem_conversao`, e o resto e analisado. Comparar na unidade crua e o modo de
  falha que este script existe para impedir.
- **Pago, e nao a etiqueta**: a nota guarda o unitario cheio e o total ja com desconto. Comparar
  pela etiqueta aponta como mais cara a marca que saiu mais barata. Quando os dois diferem, a
  etiqueta sai ao lado, com outro nome: promocao pode nao se repetir.
- **Quantidade fora do padrao = acima da media + 1 desvio** do historico do proprio item,
  convertido para a mesma `unidade_base` do catalogo.
- Item com quantidade ou preco unitario ausente fica em `sem_comparacao`, com os campos
  ausentes. Seu `valor_total` continua contando nos gastos do periodo.
- **Desvio AMOSTRAL (n-1)** das somas por semana ISO com compra, inclusive a ultima,
  nao populacional — o porque vive no `estatistica.py`, que e a
  definicao unica compartilhada com o `gastos.py`. Com n < 3 nao ha desvio confiavel e o item
  sai em `sem_base_de_desvio` com o motivo — a skill manda pular secao sem base dizendo o
  porque, nao inventar faixa.
- **Ausencias notaveis** (item recorrente que sumiu no periodo) sao apontadas COM a ressalva de
  que pode ser estoque em casa, nao economia. Isso e da skill, e importa: virar "voce economizou"
  seria conclusao falsa.

100% leitura. Nao grava nada e nao acessa o Drive.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from statistics import median

from brl import pct, quantidade, ErroDeEntrada, brl, dinheiro
from dados import indexar_produtos, ler_csv, ler_por_mes, no_periodo
from estatistica import desvio_amostral, media
from nota import TOLERANCIA_EXTRACAO

MINIMO_PARA_DESVIO = 3

# Conversao para a unidade base. Fator = quanto da unidade base cabe em 1 da unidade medida.
CONVERSAO = {
    ("g", "kg"): Decimal("0.001"),
    ("kg", "kg"): Decimal(1),
    ("ml", "l"): Decimal("0.001"),
    ("l", "l"): Decimal(1),
    ("un", "un"): Decimal(1),
}


# Conteudo da embalagem no catalogo: "5 kg", "900 ml". `1.000 g` fica de fora porque o ponto pode
# ser milhar, e ler um grama no lugar de mil multiplicaria o preco por mil.
CONTEUDO = re.compile(r"(\d+(?:[.,]\d{1,2}|[.,]\d{3}(?=\s*(?:kg|l)))?)\s*(kg|g|l|ml)", re.IGNORECASE)


def fator_para_base(unidade: str, base: str, conteudo: str) -> tuple[Decimal | None, str | None]:
    """Quanto da unidade base cabe em 1 da unidade medida, ou o motivo de nao dar para saber.

    `un` so vira kg ou l pelo `conteudo` do catalogo. O nome do produto costuma trazer o peso, mas
    deduzir dele em silencio e chutar o numero que decide qual marca e mais barata.
    """
    if (unidade, base) in CONVERSAO:
        return CONVERSAO[(unidade, base)], None
    if unidade != "un" or base not in ("kg", "l"):
        return None, f"nao sei converter '{unidade}' para a unidade base '{base}'"
    if not conteudo:
        return None, ("comprado por unidade e o catalogo nao diz quanto vem na embalagem: "
                      "preencha `conteudo` (ex.: 5 kg)")
    m = CONTEUDO.fullmatch(conteudo)
    fator = quantidade(m[1]) * CONVERSAO.get((m[2].lower(), base), 0) if m else 0
    if not fator:
        return None, (f"`conteudo` '{conteudo}' do catalogo nao da para ler em {base}: use numero e "
                      f"unidade, como 5 kg, 500 g ou 900 ml")
    return fator, None


def unitario_pago(valor: Decimal | None, qtd: Decimal, etiqueta: Decimal) -> Decimal:
    """Preco por unidade medida, ja com o desconto do item.

    Dentro da tolerancia da nota nao houve desconto: vale a etiqueta, sem o ruido do centavo que a
    balanca arredonda no total (0,850 kg x 24,90 sai 21,17, que daria 24,91 por kg).
    """
    if valor is None or qtd <= 0 or abs(qtd * etiqueta - valor) <= TOLERANCIA_EXTRACAO:
        return etiqueta
    return valor / qtd


def comparar_marcas(por_produto):
    """Preço por unidade base ponderado pela quantidade comprada."""
    grupos = defaultdict(lambda: defaultdict(list))
    for compras in por_produto.values():
        for c in compras:
            if c["tipo"] and c["marca"] and c["quantidade"] > 0:
                grupos[(c["tipo"], c["unidade_base"])][c["marca"]].append(c)
    saida = []
    for (tipo, base), marcas in sorted(grupos.items()):
        if len(marcas) < 2:
            continue
        precos = []
        for marca, compras in sorted(marcas.items()):
            qtd = sum(c["quantidade"] for c in compras)
            pago, etiqueta = (dinheiro(sum(c["quantidade"] * c[campo] for c in compras) / qtd)
                              for campo in ("preco_base", "etiqueta_base"))
            precos.append({"marca": marca, "preco_medio": pago, "compras": len(compras)})
            if etiqueta != pago:
                precos[-1]["preco_medio_etiqueta"] = etiqueta
        saida.append({"tipo": tipo, "unidade_base": base, "marcas": precos})
    return saida


def visao_mensal(por_mes):
    saida, totais = [], {}
    for mes, linhas in sorted(por_mes.items()):
        def agrupar(campo):
            somas = defaultdict(Decimal)
            for linha in linhas:
                if linha["valor"] is not None:
                    somas[linha[campo]] += linha["valor"]
            return {k: dinheiro(v) for k, v in sorted(somas.items())}

        faltantes = sum(l["valor"] is None for l in linhas)
        total = None if faltantes else sum(l["valor"] for l in linhas)
        data = date.fromisoformat(mes + "-01")
        anterior = (data - timedelta(days=1)).isoformat()[:7] if data > date.min else None
        # Preserve a precisão dos dois meses até a serialização da diferença.
        previo = totais.get(anterior)
        totais[mes] = total
        saida.append({
            "mes": mes, "total": dinheiro(total) if total is not None else None,
            "itens_sem_total": faltantes, "por_tipo": agrupar("tipo"), "por_categoria": agrupar("categoria"),
            "variacao": dinheiro(total - previo) if total is not None and previo is not None else None,
        })
    return saida


def semana(data):
    return (date.fromisoformat(data).toordinal() - 1) // 7  # Segunda-feira inicia a semana ISO.


def analisar(itens: list[dict], catalogo: dict[str, dict], fim=None, sugerir=False) -> dict:
    por_produto: dict[str, list[dict]] = defaultdict(list)
    gasto = defaultdict(Decimal)
    por_mes = defaultdict(list)
    presencas = defaultdict(set)
    referencia = fim or max(i["data"] for i in itens)
    sem_catalogo = []
    sem_comparacao = []
    sem_conversao = {}

    for i in itens:
        cat = catalogo.get(i["produto"].casefold(), {})
        nome = cat.get("produto", i["produto"])
        valor = brl(i["valor_total"], f"valor_total ({nome})") if i.get("valor_total") else None
        if valor is not None:
            gasto[nome] += valor
        por_mes[i["data"][:7]].append({
            "valor": valor, "categoria": cat.get("categoria") or "(sem categoria)",
            "tipo": cat.get("tipo") or "(sem tipo)",
        })
        if not cat:
            sem_catalogo.append({
                "produto": nome, "data": i.get("data"),
                "motivo": "produto fora do catalogo — sem unidade_base nao ha preco comparavel",
            })
            continue
        presencas[nome].add(semana(i["data"]))
        ausentes = [
            campo for campo in ("quantidade", "valor_unitario")
            if not str(i.get(campo) or "").strip()
        ]
        if ausentes:
            sem_comparacao.append({
                "produto": nome, "data": i.get("data"), "campos_ausentes": ausentes,
                "motivo": "sem quantidade ou preco unitario: fora das comparacoes; valor_total preservado nos gastos",
            })
            continue
        base = (cat.get("unidade_base") or "").strip().lower()
        unidade = (i.get("unidade") or "").strip().lower()
        etiqueta = brl(i["valor_unitario"], f"valor_unitario ({nome})")
        qtd = quantidade(i["quantidade"], f"quantidade ({nome})")
        if valor is not None and valor < 0:
            sem_comparacao.append({
                "produto": nome, "data": i.get("data"), "campos_ausentes": [],
                "motivo": "valor_total negativo (devolucao ou erro de digitacao): nao e preco de compra. "
                          "Segue descontado nos gastos",
            })
            continue
        fator, motivo = fator_para_base(unidade, base, (cat.get("conteudo") or "").strip())
        if fator is None:
            sem_conversao.setdefault((nome, unidade), {
                "produto": nome, "unidade": unidade, "unidade_base": base, "compras": 0, "motivo": motivo,
            })["compras"] += 1
            continue
        por_produto[nome].append({
            "data": i.get("data"), "mercado": i.get("mercado"),
            "quantidade": qtd * fator, "unidade_base": base,
            "preco_base": unitario_pago(valor, qtd, etiqueta) / fator, "etiqueta_base": etiqueta / fator,
            "tipo": cat.get("tipo"), "marca": cat.get("marca"),
        })

    evolucao, quantidades, sem_desvio = [], [], []
    for nome, compras in sorted(por_produto.items()):
        compras.sort(key=lambda c: c["data"] or "")
        primeiro, ultimo = compras[0], compras[-1]
        item = {
            "produto": nome, "tipo": ultimo["tipo"], "marca": ultimo["marca"],
            "unidade_base": ultimo["unidade_base"],
            "compras": len(compras),
            "preco_primeiro": dinheiro(primeiro["preco_base"]),
            "preco_ultimo": dinheiro(ultimo["preco_base"]),
            "de": primeiro["data"], "ate": ultimo["data"],
        }
        if len(compras) >= 2 and primeiro["preco_base"] > 0:
            var = (ultimo["preco_base"] - primeiro["preco_base"]) / primeiro["preco_base"]
            item["variacao_pct"] = pct(var)
        else:
            item["variacao_pct"] = None
        if any(c["etiqueta_base"] != c["preco_base"] for c in (primeiro, ultimo)):
            item["etiqueta_primeiro"] = dinheiro(primeiro["etiqueta_base"])
            item["etiqueta_ultimo"] = dinheiro(ultimo["etiqueta_base"])
        evolucao.append(item)

        semanal = defaultdict(Decimal)
        for c in compras:
            semanal[semana(c["data"])] += c["quantidade"]
        qs = list(semanal.values())
        if len(qs) < MINIMO_PARA_DESVIO:
            sem_desvio.append({
                "produto": nome, "compras": len(compras), "semanas": len(qs),
                "motivo": f"desvio amostral exige {MINIMO_PARA_DESVIO}+ semanas com compras do item",
            })
            continue
        m, s = media(qs), desvio_amostral(qs)
        limite = m + s
        # Quantidade não é dinheiro: 4 g são 0,004 kg, nunca 0,00 kg.
        # Mesma precisão na linha inteira, inclusive se o limite ultrapassa 0,01.
        expoente = min((v.adjusted() - 3 for v in (m, s, limite, qs[-1])
                        if 0 < abs(v) < Decimal("0.01")), default=-2)
        # Preserve a soma medida e não exiba um alerta com quantidade igual ao limite.
        expoente = min(expoente, qs[-1].normalize().as_tuple().exponent)
        if qs[-1] > limite:
            expoente = min(expoente, (qs[-1] - limite).adjusted())
        def formatar(v):
            return format(v.quantize(Decimal(1).scaleb(expoente), rounding=ROUND_HALF_UP), "f")
        quantidades.append({
            "produto": nome,
            "unidade_base": ultimo["unidade_base"],
            "media": formatar(m),
            "desvio": formatar(s),
            "limite_media_mais_1_desvio": formatar(limite),
            "ultima_quantidade": formatar(qs[-1]),
            "acima_do_padrao": qs[-1] > limite,
        })

    atual = semana(referencia)
    recorrentes = set(range(atual - 3, atual))
    resultado = {
        "produtos": len(por_produto),
        "comparacao_marcas": comparar_marcas(por_produto),
        "visao_mensal": visao_mensal(por_mes),
        "ausencias_notaveis": [
            {"produto": nome, "ate": referencia,
             "ressalva": "sem compra nesta semana ate a data indicada. Pode haver estoque em casa."}
            for nome, semanas in sorted(presencas.items())
            if atual not in semanas and recorrentes <= semanas
        ],
        "evolucao_de_preco": sorted(
            evolucao, key=lambda e: Decimal(e["variacao_pct"] or 0), reverse=True
        ),
        "quantidade_fora_do_padrao": [q for q in quantidades if q["acima_do_padrao"]],
        "quantidade_no_padrao": [q for q in quantidades if not q["acima_do_padrao"]],
        "maiores_gastos": [
            {"produto": p, "total": dinheiro(v)}
            for p, v in sorted(gasto.items(), key=lambda kv: (-kv[1], kv[0]))[:5]
        ],
        "criterios": {
            "preco": "valor pago por unidade_base do catalogo: valor_total / quantidade, com o desconto "
                     "do item; sem desconto (diferenca de ate 0.01 no total) ou sem valor_total vale o valor_unitario. "
                     "Quando a etiqueta difere, ela sai em `preco_medio_etiqueta` e `etiqueta_*`",
            "unidade": "g->kg, ml->l e, pelo `conteudo` do catalogo, un->kg ou un->l; sem conversao "
                       "segura o item sai em `sem_conversao`",
            "desvio": f"amostral (n-1), minimo de {MINIMO_PARA_DESVIO} semanas ISO com compras do item",
            "fora_do_padrao": "ultima soma semanal acima de media + 1 desvio, incluindo a ultima semana",
        },
    }
    if sugerir:
        resultado["lista_sugerida"] = []
        for nome, compras in sorted(por_produto.items()):
            recentes = [c for c in compras if atual - 3 <= semana(c["data"]) <= atual
                        and c["quantidade"] > 0 and c["preco_base"] > 0]
            semanas = len({semana(c["data"]) for c in recentes})
            if semanas >= 3:
                resultado["lista_sugerida"].append({
                    "produto": nome, "semanas": semanas, "unidade_base": recentes[-1]["unidade_base"],
                    "preco_mediano": dinheiro(median(c["preco_base"] for c in recentes))
                })
    if sem_desvio:
        resultado["sem_base_de_desvio"] = sem_desvio
    if sem_catalogo:
        resultado["sem_catalogo"] = sem_catalogo
    if sem_comparacao:
        resultado["sem_comparacao"] = sem_comparacao
    if sem_conversao:
        resultado["sem_conversao"] = [sem_conversao[chave] for chave in sorted(sem_conversao)]
    return resultado


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    # `extend`: com a acao padrao, a opcao repetida ficava so com o ultimo mes, sem aviso.
    p.add_argument("--itens", required=True, nargs="+", action="extend",
                   help="um ou mais AAAA-MM-itens.csv, um por mes, cada um com o proprio cabecalho (ou - para stdin)")
    p.add_argument("--catalogo", required=True, help="produtos.csv")
    p.add_argument("--inicio", help="AAAA-MM-DD inclusive")
    p.add_argument("--fim", help="AAAA-MM-DD inclusive")
    p.add_argument("--sugerir-lista", action="store_true")
    args = p.parse_args(argv)

    try:
        colunas = ["data", "produto", "quantidade", "unidade", "valor_unitario"]
        itens = [linha for arquivo in ler_por_mes(args.itens, colunas, "itens", "--itens") for linha in arquivo]
        cat_linhas = ler_csv(args.catalogo, ["produto", "unidade_base"], "produtos.csv")
        catalogo = indexar_produtos(cat_linhas)
        itens = no_periodo(itens, "data", args.inicio, args.fim)
        if not itens:
            raise ErroDeEntrada("nenhum item no periodo informado")
        resultado = analisar(itens, catalogo, args.fim, args.sugerir_lista)
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    resultado["periodo"] = {"inicio": args.inicio, "fim": args.fim}
    json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
