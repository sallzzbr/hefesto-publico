#!/usr/bin/env python3
"""Separa RENDIMENTO de APORTE num periodo, e extrai proventos. Skill `analisar-investimentos`.

A formula esta escrita na skill e agora e executavel:

    rendimento = (saldo_final - saldo_inicial) - aportes + resgates

O ponto dela e responder "meu patrimonio subiu 12.400: quanto disso eu botei e quanto o
dinheiro fez sozinho?". Sem separar, aporte alto parece performance boa.

Degradacao com aviso, como a skill manda: rendimento de um ativo exige **2+ snapshots** dele.
Com menos, o script devolve o ativo em `sem_base_de_calculo` com o motivo — e NAO chuta. Numero
ausente e dito e melhor que numero inventado. Sem nenhum ativo com base, o total inteiro vem null.

Aporte ou resgate no dia do print so entra na conta quando o snapshot diz se o saldo ja o trazia
(`inclui_movimentos_do_dia`: sim ou nao). Sem a resposta, o ativo fica em `sem_base_de_calculo`.

O mesmo ativo com outra caixa, acento ou espaco a mais e um ativo so (`grafias_unidas`), e
`--ativo` que nao existe em arquivo nenhum para com erro: 0,00 seria lido como "nao rendeu".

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
from datetime import date
from decimal import Decimal
from typing import NamedTuple

from brl import ErroDeEntrada, brl, dinheiro, pct
from dados import (APORTE, OPERACOES, PROVENTO, RESGATE, avisos_operacoes, chave_de_ativo, iso, ler_csv,
                   no_periodo, resposta_do_print, unir_grafias)
from posicoes import indexar


def por_ativo(snapshots: list[dict]) -> dict[str, list[dict]]:
    agrupado = defaultdict(list)
    for s in snapshots:
        agrupado[s["ativo"]].append(s)
    # Ordena por data: o arquivo e append-only, mas nada garante ordem cronologica nele.
    for ativo in agrupado:
        agrupado[ativo].sort(key=lambda s: s["data"])
    return agrupado


def entre_os_saldos(dia: str, serie: list[dict]) -> bool | None:
    """O aporte ou resgate deste dia aconteceu entre o primeiro e o ultimo saldo?

    Print guarda data, sem horario. No dia de um deles, quem sabe e a resposta que o usuario deu ao
    gravar: o saldo ja trazia o movimento? None: ninguem respondeu, e nao se presume.
    """
    primeiro, ultimo = serie[0], serie[-1]
    ponta = primeiro if dia == primeiro["data"] else ultimo if dia == ultimo["data"] else None
    if ponta is None:
        return primeiro["data"] < dia < ultimo["data"]
    resposta = resposta_do_print(ponta)
    return None if not resposta else resposta == ("sim" if ponta is ultimo else "nao")


def calcular(snapshots: list[dict], movimentos: list[dict], vivos=()) -> dict:
    """`vivos`: ativos que existiam no periodo. Quem deles nao tem snapshot dentro sai em `sem_base`."""
    agrupado = por_ativo(snapshots)

    movs = defaultdict(lambda: {APORTE: Decimal(0), RESGATE: Decimal(0), PROVENTO: Decimal(0)})
    fora_intervalo = {}
    sem_resposta = defaultdict(set)
    duplicados = {ativo for ativo, serie in agrupado.items()
                  if len({s["data"] for s in serie}) != len(serie)}
    for m in movimentos:
        op = (m.get("operacao") or "").lower()
        if op not in OPERACOES:
            continue
        valor = brl(m["valor"], f"movimentos.valor ({m.get('ativo')})")
        serie = agrupado.get(m["ativo"], [])
        if len(serie) >= 2:
            # Provento nao entra na formula: para ele a data basta.
            entre = (serie[0]["data"] <= m["data"] <= serie[-1]["data"] if op == PROVENTO
                     else entre_os_saldos(m["data"], serie))
            if entre is False:
                fora = fora_intervalo.setdefault(m["ativo"], {
                    APORTE: Decimal(0), RESGATE: Decimal(0), PROVENTO: Decimal(0), "quantidade": 0,
                })
                fora[op] += valor
                fora["quantidade"] += 1
                continue
            if entre is None and valor:
                sem_resposta[m["ativo"]].add(m["data"])
        movs[m["ativo"]][op] += valor

    detalhe, sem_base, sem_movimento = [], [], []
    tot_ini = tot_fim = tot_ap = tot_res = tot_prov = Decimal(0)

    for ativo in sorted({*agrupado, *movs, *vivos}):
        serie = agrupado.get(ativo, [])
        ap = movs[ativo][APORTE]
        res = movs[ativo][RESGATE]
        prov = movs[ativo][PROVENTO]

        if len(serie) < 2 or ativo in sem_resposta or ativo in duplicados:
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
                    "aporte ou resgate no dia do print, sem horario: falta dizer se o saldo ja o trazia"
                    if ativo in sem_resposta else "rendimento exige 2+ snapshots do ativo no periodo"
                ),
                **({"dias_sem_resposta": sorted(sem_resposta[ativo])} if ativo in sem_resposta else {}),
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
        if rend and not ap and not res:
            sem_movimento.append((-abs(rend / ini) if ini else Decimal("-Infinity"), ativo))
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

    total = {
        "saldo_inicial": dinheiro(tot_ini),
        "saldo_final": dinheiro(tot_fim),
        "aportes": dinheiro(tot_ap),
        "resgates": dinheiro(tot_res),
        "proventos": dinheiro(tot_prov),
        "rendimento": dinheiro(rend_total),
        "rendimento_pct_sobre_base": pct(rend_total / base_total) if base_total > 0 else None,
    }
    if not detalhe:
        total = {**dict.fromkeys(total), "motivo": (
            "nenhum ativo tem 2+ snapshots no periodo com ordem verificavel: nada foi calculado, e "
            "0,00 seria lido como 'nao rendeu'")}
    saida = {
        "total": total,
        "por_ativo": detalhe,
        "formula": "rendimento = (saldo_final - saldo_inicial) - aportes + resgates",
    }
    saida["total"]["cobertura"] = (
        "so ativos com 2+ snapshots e ordem temporal verificavel; o resto esta em fora_do_calculo"
        if sem_resposta or duplicados else "so ativos com 2+ snapshots no periodo; o resto esta em fora_do_calculo"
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
    if sem_movimento:
        saida["saldo_mudou_sem_movimento"] = {
            "ativos": [ativo for _, ativo in sorted(sem_movimento)],
            "motivo": "nenhum aporte ou resgate deles entre os dois prints, e a variacao inteira saiu como rendimento. "
                      "Quem so rendeu tambem aparece aqui, do maior percentual ao menor: confira com o usuario se "
                      "faltou registrar algum movimento",
        }
    if fora_intervalo:
        saida["movimentos_fora_do_intervalo"] = [
            {"ativo": ativo, "aportes": dinheiro(fluxos[APORTE]),
             "resgates": dinheiro(fluxos[RESGATE]), "proventos": dinheiro(fluxos[PROVENTO]),
             "quantidade": fluxos["quantidade"],
             "motivo": "antes do primeiro snapshot ou depois do ultimo; excluido do rendimento"}
            for ativo, fluxos in sorted(fora_intervalo.items())
        ]
    return saida


def prints_de_fora(todos: list[dict], no_recorte: list[dict], inicio: str | None, fim: str | None) -> dict:
    """O print que falta numa ponta do periodo, e a data que o inclui.

    Print do ultimo dia do mes fica fora do periodo que comeca no dia 1, e leva junto o rendimento ate
    o primeiro print de dentro. A regra de so usar os de dentro continua; aqui sai o aviso, com o
    `--inicio` que aproveita o anterior. Com um print so, no comeco do periodo, recuar daria o mes
    passado no lugar do pedido: o que falta e o print do fim.
    """
    dentro, vespera, seguinte = por_ativo(no_recorte), {}, {}
    for ativo, serie in por_ativo(todos).items():
        if not inicio or ativo not in dentro:
            continue
        antes = [s["data"] for s in serie if s["data"] < inicio]
        primeiro, comeco = (date.fromisoformat(d) for d in (dentro[ativo][0]["data"], inicio))
        andado = primeiro - comeco
        sozinho = len(dentro[ativo]) < 2
        falta_o_fim = sozinho and (andado < date.fromisoformat(fim) - primeiro if fim else not andado)
        # Recuar vale quando acrescenta mais do periodo do que de fora dele, ou quando o print unico serve de fim.
        if antes and (comeco - date.fromisoformat(antes[-1]) <= andado or sozinho and not falta_o_fim):
            vespera[ativo] = antes[-1]
        elif falta_o_fim:
            seguinte[ativo] = next((s["data"] for s in serie if fim and s["data"] > fim), None)
    saida = {}
    if vespera:
        saida["snapshot_antes_do_inicio"] = {
            "inicio_sugerido": max(vespera.values()), "ativos": dict(sorted(vespera.items())),
            "motivo": "ha snapshot antes de --inicio, e so os de dentro do periodo entram na conta. Para "
                      "contar desde ele, rode com --inicio igual a `inicio_sugerido`; ativo com data mais "
                      "antiga em `ativos` pede uma rodada so dele, com --ativo",
        }
    if seguinte:
        datas = [d for d in seguinte.values() if d]
        saida["falta_snapshot_no_fim"] = {
            **({"fim_sugerido": min(datas)} if datas else {}), "ativos": dict(sorted(seguinte.items())),
            "motivo": "o unico snapshot do ativo no periodo esta no comeco dele: falta o do fim. `ativos` traz o "
                      "primeiro depois de --fim, ou null se ainda nao ha. Para contar ate ele, rode com --fim igual a "
                      "`fim_sugerido`; ativo com data mais distante pede uma rodada so dele, com --ativo",
        }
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


class Sinal(NamedTuple):
    """Uma prova de que o ativo existia. `ordem` desempata o que tem a mesma data."""
    data: str
    ordem: int
    tipo: str  # aporte, resgate, provento, ou um dos SALDOS
    valor: Decimal


SALDOS = ("visto", "zerado", "carteira")
# Ate 10% entre o saldo e o dinheiro que entrou ou saiu ainda passa por rendimento, perda ou imposto.
FOLGA = Decimal("1.1")


def explica(sinais, fluxo: str, contrario: str) -> bool:
    """Os aportes (ou resgates) do caminho explicam sozinhos o primeiro saldo que aparece nele?

    Sem saldo no caminho, so a conta fechada confirma: tudo o que entrou saiu.
    """
    somas = defaultdict(Decimal)
    for sinal in sinais:
        if sinal.tipo in SALDOS:
            return somas[contrario] + sinal.valor <= somas[fluxo] * FOLGA
        somas[sinal.tipo] += sinal.valor
    menor, maior = sorted((somas[fluxo], somas[contrario]))
    return maior <= menor * FOLGA


def sinais_de_vida(serie: list[dict], fluxos: list[dict], cadastro: dict | None) -> list[Sinal]:
    respostas = {s["data"]: resposta_do_print(s) for s in serie}
    sinais = []
    for m in fluxos:
        # No dia do print, quem ordena e a resposta gravada. Sem ela, fica a ordem que deixa a duvida de pe.
        op, resposta = m["operacao"].lower(), respostas.get(m["data"])
        depois_do_print = resposta == "nao" or resposta == "" and op == APORTE
        sinais.append(Sinal(m["data"], 4 if depois_do_print else 0, op, brl(m["valor"], "movimentos.valor")))
    for s in serie:
        saldo = brl(s["saldo"], "snapshots.saldo")
        sinais.append(Sinal(s["data"], *((1, "visto") if saldo else (2, "zerado")), saldo))
    saldo = brl(cadastro["saldo"], "carteira.saldo") if cadastro else Decimal(0)
    quando = cadastro.get("atualizado_em") if cadastro else None
    if saldo and (quando or not serie):
        # Sem data e sem print nenhum, o saldo da carteira vai para o fim: e ele que os aportes tem de explicar.
        sinais.append(Sinal(iso(quando, "carteira.atualizado_em").isoformat() if quando else "9999-12-31", 3, "carteira", saldo))
    return sorted(sinais)


def existia(dia: str, serie: list[dict], fluxos: list[dict], cadastro: dict | None) -> bool | None:
    """O ativo sem snapshot em `dia` existia nessa data?

    True: ha sinal dele antes e depois. False: ja tinha encerrado, ou ainda nao tinha comecado, e o
    dinheiro que saiu ou entrou confirma. None: nenhum arquivo diz.

    Cobrar todo ativo em toda data deixava sem total qualquer periodo com troca de ativo. Olhar so os
    snapshots errava para o outro lado: um ativo comprado em abril e fotografado em julho saia calado
    dos totais de abril a junho. Movimento no proprio dia do print nao prova nada: sem horario, nao da
    para saber se veio antes dele. E aporte nao prova que comecou ali: 200,00 nao explicam um primeiro
    saldo de 5.200,00, que ja era quase todo do ativo e sumia do total anterior sem aviso.
    """
    sinais = sinais_de_vida(serie, fluxos, cadastro)
    antes = [s for s in sinais if s.data < dia or s.data == dia and s.tipo == "carteira"]
    depois = [s for s in sinais if s.data > dia]
    # Provento pode cair depois da venda: nem desfaz o que os outros sinais dizem, nem prova sozinho que seguia la.
    antes = [s for s in antes if s.tipo != PROVENTO] or antes
    tinha = bool(antes) and antes[-1].tipo != "zerado"
    if tinha and (cadastro is not None and brl(cadastro["saldo"], "carteira.saldo") or any(s.tipo != PROVENTO for s in depois)):
        return True
    if any(s.data == dia and s.tipo in (APORTE, RESGATE) for s in sinais):
        return None  # sem horario, o movimento pode ter vindo antes ou depois do print
    if tinha:
        fora = antes[-1].tipo == RESGATE and explica(reversed(antes), RESGATE, APORTE)
    elif antes and not any(s.tipo in (APORTE, RESGATE, "visto", "carteira") for s in depois):
        fora = True  # zerou e nao voltou
    else:
        fora = bool(depois) and depois[0].tipo == APORTE and explica(depois, APORTE, RESGATE)
    return False if fora else None


def vivos_no_inicio(historico, movimentos, inicio, carteira) -> list[str]:
    """Ativos com print anterior ao periodo que ainda existiam no comeco dele. Quem nao tinha print
    dentro sumia da saida, e `cobertura` dizia que o resto estava em fora_do_calculo. `carteira`
    None: sem ela para dizer quem ja saiu, na duvida o ativo aparece."""
    fluxos, saida = por_ativo(movimentos), []
    for ativo, serie in por_ativo(historico).items():
        if inicio and serie[0]["data"] < inicio:
            situacao = existia(inicio, serie, fluxos.get(ativo, []), (carteira or {}).get(ativo))
            if situacao or situacao is None and carteira is None:
                saida.append(ativo)
    return saida


def evolucao(snapshots, carteira, historico, movimentos):
    """Datas parciais não permitem afirmar um total. Nunca transporte saldos entre datas.

    `historico` e `movimentos` vêm sem o recorte de período: ele não muda quando um ativo começou ou
    terminou. Quem ficou fora do total sem prova de que não existia sai em `presumidos_inexistentes`.
    """
    por_data = defaultdict(list)
    for s in snapshots:
        por_data[s["data"]].append(s)
    series, fluxos = por_ativo(historico), por_ativo(movimentos)
    serie = []
    for dia, linhas in sorted(por_data.items()):
        contagens = Counter(s["ativo"] for s in linhas)
        situacao = {ativo: existia(dia, series.get(ativo, []), fluxos.get(ativo, []), carteira.get(ativo))
                    for ativo in {*carteira, *series, *fluxos} if ativo not in contagens}
        faltantes = sorted(ativo for ativo, sim in situacao.items() if sim)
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
            "presumidos_inexistentes": sorted(ativo for ativo, sim in situacao.items() if sim is None),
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
        snaps = (ler_csv(args.snapshots, ["data", "ativo", "saldo"], "snapshots.csv",
                         sem_negativo=("saldo",)) if args.snapshots else [])
        movs = (ler_csv(args.movimentos, ["data", "ativo", "operacao", "valor"], "movimentos.csv",
                        permitir_vazio=True, sem_negativo=("valor",)) if args.movimentos is not None else [])
        carteira = indexar(ler_csv(args.carteira, ["ativo", "classe", "saldo"], "carteira.csv",
                                   sem_negativo=("saldo",)), "ativo", "carteira.csv") if args.carteira else {}

        nomes, unidas = unir_grafias(carteira.values(), snaps, movs)
        ativo = nomes.get(chave_de_ativo(args.ativo)) if args.ativo else None
        if args.ativo:
            # Antes do recorte de datas: ativo sem registro no periodo nao e nome errado.
            if ativo is None:
                raise ErroDeEntrada(f"--ativo: nenhum ativo chamado {args.ativo!r} nos arquivos. "
                                    f"Ha: {', '.join(sorted(nomes.values()))}")
            snaps, movs = ([l for l in linhas if l["ativo"] == ativo] for linhas in (snaps, movs))
            carteira = {a: linha for a, linha in carteira.items() if a == ativo}

        historico, fluxos = snaps, [m for m in movs if m["operacao"].lower() in OPERACOES]
        snaps = no_periodo(snaps, "data", args.inicio, args.fim)
        movs = no_periodo(movs, "data", args.inicio, args.fim)

        vivos = vivos_no_inicio(historico, fluxos, args.inicio, carteira if args.carteira else None)
        resultado = calcular(snaps, movs, vivos) if args.snapshots else avisos_operacoes(movs)
        resultado.update(unidas)
        resultado.update(prints_de_fora(historico, snaps, args.inicio, args.fim))
        if args.movimentos:
            resultado["proventos_do_periodo"] = proventos(movs)
        if args.carteira:
            if carteira:
                resultado["carteira_atual"] = alocacao(carteira)
                if hoje:
                    resultado["carteira_atual"].update(prazos(carteira, hoje))
            if args.snapshots:
                resultado["evolucao_por_classe"] = evolucao(snaps, carteira, historico, fluxos)
                resultado["criterio_classes"] = ("classe atual, sem retroagir saldos. Em data parcial, so saldos observados. "
                                                 "`presumidos_inexistentes` ficou fora do total porque nenhum arquivo prova que "
                                                 "existia na data: se existia, aquele total esta incompleto.")
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    if args.snapshots and not movs:
        resultado["premissa"] = "sem movimentos no recorte, validar antes de interpretar a variacao como rendimento"
    resultado["periodo"] = {"inicio": args.inicio, "fim": args.fim, "ativo": ativo}
    json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
