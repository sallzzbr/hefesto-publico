#!/usr/bin/env python3
"""Separa RENDIMENTO de APORTE num periodo, e extrai proventos. Skill `analisar-investimentos`.

A formula esta escrita na skill e agora e executavel:

    rendimento = (saldo_final - saldo_inicial) - aportes + resgates

O ponto dela e responder "meu patrimonio subiu 12.400: quanto disso eu botei e quanto o
dinheiro fez sozinho?". Sem separar, aporte alto parece performance boa.

Degradacao com aviso, como a skill manda: rendimento de um ativo exige **2+ snapshots** dele.
Com menos, o script devolve o ativo em `sem_base_de_calculo` com o motivo — e NAO chuta. Numero
ausente e dito e melhor que numero inventado.

Uso:
    rendimento.py --snapshots snapshots.csv [--movimentos movimentos.csv] \\
                  [--inicio 2026-01-01] [--fim 2026-03-31] [--ativo IVVB11]

Saida: JSON em stdout. Erro: stderr e exit 1.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from decimal import Decimal

from brl import ErroDeEntrada, brl, dinheiro, pct
from dados import iso, ler_csv, no_periodo
from posicoes import indexar

APORTE, RESGATE, PROVENTO = "aporte", "resgate", "provento"
OPERACOES = {APORTE, RESGATE, PROVENTO}


def avisos_operacoes(movimentos):
    """A consulta isolada de proventos exige o mesmo aviso que o cálculo completo."""
    nomes = {(m.get("operacao") or "").lower() or "(vazia)" for m in movimentos}
    desconhecidas = nomes - OPERACOES
    if not desconhecidas:
        return {}
    return {"avisos": [f"operacao nao reconhecida ignorada: {op}" for op in sorted(desconhecidas)]}


def por_ativo(snapshots: list[dict]) -> dict[str, list[dict]]:
    agrupado = defaultdict(list)
    for s in snapshots:
        agrupado[s["ativo"]].append(s)
    # Ordena por data: o arquivo e append-only, mas nada garante ordem cronologica nele.
    for ativo in agrupado:
        agrupado[ativo].sort(key=lambda s: s["data"])
    return agrupado


def calcular(snapshots: list[dict], movimentos: list[dict]) -> dict:
    agrupado = por_ativo(snapshots)

    movs = defaultdict(lambda: {APORTE: Decimal(0), RESGATE: Decimal(0), PROVENTO: Decimal(0)})
    fora_intervalo = {}
    ordem_ambigua = set()
    duplicados = {ativo for ativo, serie in agrupado.items()
                  if len({s["data"] for s in serie}) != len(serie)}
    for m in movimentos:
        op = (m.get("operacao") or "").lower()
        if op not in OPERACOES:
            continue
        valor = brl(m["valor"], f"movimentos.valor ({m.get('ativo')})")
        serie = agrupado.get(m["ativo"], [])
        # Prints guardam data, sem horario: nao presumir se um fluxo na fronteira
        # ja esta no saldo. Fora das datas efetivas, o movimento nao participa.
        if len(serie) >= 2 and not (serie[0]["data"] <= m["data"] <= serie[-1]["data"]):
            fora = fora_intervalo.setdefault(m["ativo"], {
                APORTE: Decimal(0), RESGATE: Decimal(0), PROVENTO: Decimal(0), "quantidade": 0,
            })
            fora[op] += valor
            fora["quantidade"] += 1
            continue
        if len(serie) >= 2 and valor and m["data"] in (serie[0]["data"], serie[-1]["data"]):
            ordem_ambigua.add(m["ativo"])
        movs[m["ativo"]][op] += valor

    detalhe, sem_base = [], []
    tot_ini = tot_fim = tot_ap = tot_res = tot_prov = Decimal(0)

    for ativo in sorted(set(agrupado) | set(movs)):
        serie = agrupado.get(ativo, [])
        ap = movs[ativo][APORTE]
        res = movs[ativo][RESGATE]
        prov = movs[ativo][PROVENTO]

        if len(serie) < 2 or ativo in ordem_ambigua or ativo in duplicados:
            # NAO soma nos totais. Esta linha e o conserto de um bug que o golden test pegou na
            # primeira leitura: os aportes do ativo sem base entravam em `tot_ap`, mas o saldo
            # dele nao entrava em `tot_ini`/`tot_fim` — aporte subtraido sem o saldo
            # correspondente. O total saia 500 a menos que a soma das partes, calado. O total
            # agora cobre SO os ativos com base, e por isso fecha com a soma por ativo; o que
            # ficou de fora aparece em `fora_do_calculo` para nao sumir da vista.
            sem_base.append({
                "ativo": ativo,
                "snapshots_no_periodo": len(serie),
                "motivo": (
                    "snapshots repetidos do ativo na mesma data sem ordem verificavel"
                    if ativo in duplicados else
                    "movimento na data de snapshot sem horario: ordem intradiaria nao verificavel"
                    if ativo in ordem_ambigua else "rendimento exige 2+ snapshots do ativo no periodo"
                ),
                "aportes": dinheiro(ap),
                "resgates": dinheiro(res),
                "proventos": dinheiro(prov),
            })
            continue

        tot_ap += ap
        tot_res += res
        tot_prov += prov

        ini = brl(serie[0]["saldo"], f"snapshots.saldo ({ativo})")
        fim = brl(serie[-1]["saldo"], f"snapshots.saldo ({ativo})")
        tot_ini += ini
        tot_fim += fim
        rend = (fim - ini) - ap + res

        # Yield sobre a base investida do periodo. Denominador zero (saldo inicial 0 e nenhum
        # aporte) nao rende percentual — devolve null em vez de dividir por zero ou fingir 0%.
        base = ini + ap
        detalhe.append({
            "ativo": ativo,
            "saldo_inicial": dinheiro(ini),
            "saldo_final": dinheiro(fim),
            "aportes": dinheiro(ap),
            "resgates": dinheiro(res),
            "proventos": dinheiro(prov),
            "rendimento": dinheiro(rend),
            "rendimento_pct_sobre_base": pct(rend / base) if base > 0 else None,
            "primeiro_snapshot": serie[0]["data"],
            "ultimo_snapshot": serie[-1]["data"],
        })

    rend_total = (tot_fim - tot_ini) - tot_ap + tot_res
    base_total = tot_ini + tot_ap

    saida = {
        "total": {
            "saldo_inicial": dinheiro(tot_ini),
            "saldo_final": dinheiro(tot_fim),
            "aportes": dinheiro(tot_ap),
            "resgates": dinheiro(tot_res),
            "proventos": dinheiro(tot_prov),
            "rendimento": dinheiro(rend_total),
            "rendimento_pct_sobre_base": pct(rend_total / base_total) if base_total > 0 else None,
        },
        "por_ativo": detalhe,
        "formula": "rendimento = (saldo_final - saldo_inicial) - aportes + resgates",
    }
    saida["total"]["cobertura"] = (
        "so ativos com 2+ snapshots e ordem temporal verificavel; o resto esta em fora_do_calculo"
        if ordem_ambigua or duplicados else "so ativos com 2+ snapshots no periodo; o resto esta em fora_do_calculo"
    )
    if sem_base:
        saida["sem_base_de_calculo"] = sem_base
        saida["fora_do_calculo"] = {
            "aportes": dinheiro(sum((brl(i["aportes"]) for i in sem_base), Decimal(0))),
            "resgates": dinheiro(sum((brl(i["resgates"]) for i in sem_base), Decimal(0))),
            "proventos": dinheiro(sum((brl(i["proventos"]) for i in sem_base), Decimal(0))),
            "nota": "movimentos reais, fora do total porque o rendimento deles nao e calculavel",
        }
    saida.update(avisos_operacoes(movimentos))
    if fora_intervalo:
        saida["movimentos_fora_do_intervalo"] = [
            {"ativo": ativo, "aportes": dinheiro(fluxos[APORTE]),
             "resgates": dinheiro(fluxos[RESGATE]), "proventos": dinheiro(fluxos[PROVENTO]),
             "quantidade": fluxos["quantidade"],
             "motivo": "antes do primeiro snapshot ou depois do ultimo; excluido do rendimento"}
            for ativo, fluxos in sorted(fora_intervalo.items())
        ]
    return saida


def em_reais(valores):
    return {k: dinheiro(v) for k, v in sorted(valores.items())}


def proventos(movimentos):
    """Fluxo recebido no recorte completo, independente da cobertura do rendimento."""
    por_mes, por_papel = defaultdict(Decimal), defaultdict(Decimal)
    for mov in movimentos:
        if mov["operacao"].lower() == PROVENTO:
            valor = brl(mov["valor"], "movimentos.valor")
            por_mes[mov["data"][:7]] += valor
            por_papel[mov["ativo"]] += valor
    return {"total": dinheiro(sum(por_mes.values(), Decimal(0))),
            "por_mes": em_reais(por_mes), "por_ativo": em_reais(por_papel)}


def alocacao(carteira):
    grupos = {campo: defaultdict(Decimal) for campo in ("classe", "instituicao")}
    total = Decimal(0)
    for posicao in carteira.values():
        saldo = brl(posicao["saldo"], "carteira.saldo")
        total += saldo
        for campo, por_grupo in grupos.items():
            por_grupo[posicao.get(campo) or f"(sem {campo})"] += saldo
    saida = {"total": dinheiro(total)}
    for campo, por_grupo in grupos.items():
        saida["por_" + campo] = {
            grupo: {"saldo": dinheiro(saldo), "pct": pct(saldo / total) if total > 0 else None}
            for grupo, saldo in sorted(por_grupo.items())
        }
    return saida


def prazos(carteira, hoje):
    vencimentos, atualizacoes, antigos, sem_data = {}, {}, [], []
    for nome, linha in sorted(carteira.items()):
        if linha.get("vencimento"):
            data = iso(linha["vencimento"], "vencimento")
            if hoje <= data and (data.year, data.month, data.day) <= (hoje.year + 1, hoje.month, hoje.day):
                vencimentos[nome] = data.isoformat()
        if linha.get("atualizado_em"):
            ultima = iso(linha["atualizado_em"], "atualizado_em")
            atualizacoes[nome] = ultima.isoformat()
            if (hoje - ultima).days >= 60:
                antigos.append(nome)
        else:
            sem_data.append(nome)
    return {"referencia": hoje.isoformat(), "vencimentos_em_12_meses": vencimentos,
            "atualizado_em": atualizacoes, "desatualizados": antigos, "sem_atualizacao": sem_data}


def evolucao(snapshots, carteira):
    """Datas parciais não permitem afirmar um total. Nunca transporte saldos entre datas."""
    por_data = defaultdict(list)
    ativos = set(carteira)
    for s in snapshots:
        por_data[s["data"]].append(s)
        ativos.add(s["ativo"])
    serie = []
    for dia, linhas in sorted(por_data.items()):
        contagens = Counter(s["ativo"] for s in linhas)
        faltantes = sorted(ativos - contagens.keys())
        repetidos = sorted(a for a, n in contagens.items() if n > 1)
        por_classe = defaultdict(Decimal)
        for s in linhas:
            if contagens[s["ativo"]] == 1:
                classe = carteira.get(s["ativo"], {}).get("classe") or "(sem classe)"
                por_classe[classe] += brl(s["saldo"], "snapshots.saldo")
        serie.append({
            "data": dia, "por_classe": em_reais(por_classe),
            "total": None if faltantes or repetidos else dinheiro(sum(por_classe.values())),
            "sem_snapshot": faltantes, "repetidos": repetidos,
        })
    return serie


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--snapshots", help="caminho do snapshots.csv, ou - para stdin")
    p.add_argument("--carteira", help="carteira.csv para alocacao atual e classes historicas pela classificacao atual")
    p.add_argument("--hoje", help="AAAA-MM-DD de referencia para vencimentos e atualizacoes da carteira")
    p.add_argument("--movimentos", help="caminho do movimentos.csv, ou - para stdin")
    p.add_argument("--inicio", help="AAAA-MM-DD inclusive")
    p.add_argument("--fim", help="AAAA-MM-DD inclusive")
    p.add_argument("--ativo", help="restringe a um ativo")
    args = p.parse_args(argv)

    if not any((args.snapshots, args.movimentos, args.carteira)):
        print("ERRO: informe --snapshots, --movimentos ou --carteira", file=sys.stderr)
        return 1
    if (args.snapshots, args.movimentos, args.carteira).count("-") > 1:
        print("ERRO: so um arquivo pode vir por stdin", file=sys.stderr)
        return 1

    try:
        if args.hoje and not args.carteira:
            raise ErroDeEntrada("--hoje exige --carteira")
        hoje = iso(args.hoje, "--hoje") if args.hoje is not None else None
        snaps = ler_csv(args.snapshots, ["data", "ativo", "saldo"], "snapshots.csv") if args.snapshots else []
        movs = (ler_csv(args.movimentos, ["data", "ativo", "operacao", "valor"], "movimentos.csv",
                        permitir_vazio=True) if args.movimentos is not None else [])

        snaps = no_periodo(snaps, "data", args.inicio, args.fim)
        movs = no_periodo(movs, "data", args.inicio, args.fim)
        if args.ativo:
            snaps = [s for s in snaps if s["ativo"] == args.ativo]
            movs = [m for m in movs if m["ativo"] == args.ativo]

        resultado = calcular(snaps, movs) if args.snapshots else avisos_operacoes(movs)
        if args.movimentos:
            resultado["proventos_do_periodo"] = proventos(movs)
        if args.carteira:
            carteira = indexar(ler_csv(args.carteira, ["ativo", "classe", "saldo"], "carteira.csv"),
                               "ativo", "carteira.csv")
            if args.ativo:
                carteira = {a: linha for a, linha in carteira.items() if a == args.ativo}
            if carteira:
                resultado["carteira_atual"] = alocacao(carteira)
                if hoje:
                    resultado["carteira_atual"].update(prazos(carteira, hoje))
            if args.snapshots:
                resultado["evolucao_por_classe"] = evolucao(snaps, carteira)
                resultado["criterio_classes"] = "classe atual, sem retroagir saldos. Em data parcial, so saldos observados."
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    if args.snapshots and not movs:
        resultado["premissa"] = "sem movimentos no recorte, validar antes de interpretar a variacao como rendimento"
    resultado["periodo"] = {"inicio": args.inicio, "fim": args.fim, "ativo": args.ativo}
    json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
