#!/usr/bin/env python3
"""Acompanhamento de meta: progresso, ritmo real, projecao de chegada e o aporte que corrige.

Responde a saida 4 da skill `analisar-investimentos`, que hoje o modelo faz de cabeca:

    progresso   R$ 18.400 de R$ 30.000 — 61%
    ritmo       aporte liquido medio dos ultimos tres meses, incluindo o atual ate hoje
    projecao    no ritmo atual voce chega em set/2027, 3 meses depois do alvo
    correcao    para voltar ao prazo, o aporte precisa ir de R$ 800 para R$ 1.050

Duas honestidades que a skill exige e que o script encarna em vez de prometer:

- **Ritmo pede 3+ meses de historico.** Com menos, devolve `ritmo: null` e diz o porque; o
  chamador mostra so o progresso simples. Media de dois meses e ruido com cara de tendencia.
- **A projecao usa o ritmo OBSERVADO, sem taxa de juros embutida.** Para
  projecao com premissa de taxa existe o `juros_compostos.py`, onde a premissa e declarada.

Uso:
    meta.py --metas metas.csv --acumulado 18400 [--movimentos movimentos.csv] [--hoje 2026-07-28]

`--acumulado` e o que ja foi juntado para a meta, informado pelo usuario a cada analise (decisao do
dono, hestia-26): nenhum arquivo guarda esse valor, porque meta nao e vinculada a ativo nem a aporte.
Com varias metas no cadastro, o historico global nao define o ritmo de cada pote.
Para calcular uma meta selecionada, passe movimentos ja recortados e declare esse escopo
com `--movimentos-da-meta <nome>`. O flag declara o recorte, nao filtra nem aloca dinheiro.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from decimal import Decimal

from brl import ErroDeEntrada, brl, dinheiro, pct
from dados import APORTE, RESGATE, avisos_operacoes, iso, ler_csv, sem_sinal

MINIMO_MESES_RITMO = 3


def meses_entre(a: date, b: date) -> int:
    """Meses completos, com o mesmo ajuste de fim de mes da projecao."""
    meses = (b.year - a.year) * 12 + b.month - a.month
    return meses - int(somar_mes(a, meses) > b)


def somar_mes(d: date, n: int) -> date:
    total = d.month - 1 + n
    ano, mes = d.year + total // 12, total % 12 + 1
    # Preserva o dia quando cabe; senao cai para o ultimo dia do mes (31 jan + 1 mes = 28 fev).
    for dia in range(d.day, 0, -1):
        try:
            return date(ano, mes, dia)
        except ValueError:
            continue
    raise ErroDeEntrada("data invalida ao somar meses")


def total_da_janela(movimentos: list[dict], hoje: date) -> tuple[Decimal | None, str]:
    """Preserva a soma exata. A media pode ser uma dizima periodica."""
    inicio = somar_mes(hoje.replace(day=1), 1 - MINIMO_MESES_RITMO).isoformat()
    fim = hoje.isoformat()
    historico = False
    total = Decimal(0)
    for m in movimentos:
        op = m["operacao"].lower()
        if op not in (APORTE, RESGATE) or m["data"] > fim:
            continue
        if m["data"][:7] <= inicio[:7]:
            historico = True
        if m["data"] >= inicio:
            valor = brl(m["valor"], "movimentos.valor")
            total += valor if op == APORTE else -valor
    janela = f"{inicio} a {fim}"
    if not historico:
        return None, f"historico insuficiente para {janela}"
    return total, f"media de aportes menos resgates em {janela}, meses sem movimento valem zero"


def avaliar(linha: dict, acumulado: Decimal, total: Decimal | None, motivo: str, hoje: date) -> dict:
    alvo = brl(linha["valor_alvo"], "metas.valor_alvo")
    if alvo <= 0:
        raise ErroDeEntrada(f"metas.valor_alvo: {linha['valor_alvo']!r} precisa ser positivo")
    data_alvo = iso(linha["data_alvo"], "metas.data_alvo")
    falta = alvo - acumulado
    meses_ate_alvo = max(1, meses_entre(hoje, data_alvo)) if data_alvo >= hoje else 0

    item = {
        "meta": linha["meta"],
        "valor_alvo": dinheiro(alvo),
        "acumulado": dinheiro(acumulado),
        "falta": dinheiro(max(Decimal(0), falta)),
        "progresso_pct": pct(acumulado / alvo),
        "data_alvo": linha["data_alvo"],
        "meses_ate_alvo": meses_ate_alvo,
        "aporte_mensal_planejado": (
            dinheiro(brl(linha["aporte_mensal_planejado"], "metas.aporte_mensal_planejado"))
            if linha.get("aporte_mensal_planejado") else None
        ),
    }

    if falta <= 0:
        item["situacao"] = "atingida"
        return item

    # Aporte que fecha no prazo, SEM juros — e o piso honesto. Com premissa de taxa, use o
    # juros_compostos.py, onde a premissa aparece.
    if data_alvo >= hoje:
        item["aporte_para_o_prazo_sem_juros"] = dinheiro(falta / Decimal(meses_ate_alvo))
    else:
        item["situacao"] = "prazo vencido"
        item["aporte_para_o_prazo_sem_juros"] = None

    item["ritmo_mensal"] = None if total is None else dinheiro(total / MINIMO_MESES_RITMO)
    item["ritmo_motivo"] = motivo
    if total is None or total <= 0:
        if total is not None:
            item["ritmo_motivo"] += ", ritmo nao positivo"
        item["projecao_chegada"] = None
        return item

    # Teto de falta / (total / 3) sem arredondar a media no meio da conta.
    inteiros, resto = divmod(falta * MINIMO_MESES_RITMO, total)
    meses_no_ritmo = int(inteiros) + int(resto > 0)
    chegada = somar_mes(hoje, meses_no_ritmo)
    item["projecao_chegada"] = chegada.isoformat()
    item["meses_no_ritmo"] = meses_no_ritmo
    # A parcela final pode vencer hoje. Compare datas, sem usar o numero de parcelas.
    inicio, fim = sorted((data_alvo, chegada))
    completos = meses_entre(inicio, fim)
    distancia = completos + int(somar_mes(inicio, completos) < fim)
    item["atraso_dias"] = (chegada - data_alvo).days
    item["atraso_meses"] = distancia if chegada >= data_alvo else -distancia
    return item


def resolver_acumulados(entradas: list[str], metas: list[dict]) -> dict[str, Decimal]:
    """Casa cada meta com seu acumulado, e PARA se faltar alguma.

    Falhar aqui e o ponto: sem isso, uma meta sem valor herdaria o da outra e o progresso
    sairia errado sem nenhum sinal. Erro alto e melhor que porcentagem plausivel e falsa.
    """
    nomes = [m["meta"] for m in metas]
    soltos = [e for e in entradas if "=" not in e]
    pares = dict(e.split("=", 1) for e in entradas if "=" in e)

    if soltos:
        if len(entradas) > 1 or len(nomes) != 1:
            raise ErroDeEntrada(
                "--acumulado sem '=' so vale com exatamente uma meta. Com varias, passe "
                "'--acumulado \"<meta>=<valor>\"' para cada uma (ou filtre com --meta)."
            )
        return {nomes[0]: sem_sinal(soltos[0], "--acumulado")}

    desconhecidas = [n for n in pares if n not in nomes]
    if desconhecidas:
        raise ErroDeEntrada(
            f"--acumulado cita meta inexistente: {', '.join(desconhecidas)}. "
            f"No arquivo ha: {', '.join(nomes)}"
        )
    faltando = [n for n in nomes if n not in pares]
    if faltando:
        raise ErroDeEntrada(
            f"--acumulado nao informado para: {', '.join(faltando)}. Metas sao potes distintos; "
            f"reaproveitar o valor de uma na outra produziria progresso falso."
        )
    return {n: sem_sinal(v, f"--acumulado[{n}]") for n, v in pares.items()}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--metas", required=True, help="caminho do metas.csv, ou - para stdin")
    # Repetivel e POR META. Um valor global aplicado a varias metas produz numero errado calado:
    # com duas metas, o acumulado da reserva de emergencia virava progresso da entrada do apê.
    # Metas sao potes distintos e o CSV nao guarda o acumulado (meta nunca e vinculada a ativo,
    # por guardrail), entao quem sabe o recorte e o chamador — e agora precisa dizer por meta.
    p.add_argument(
        "--acumulado", required=True, action="append",
        help='"<meta>=<valor>", repetivel. Um valor solto so vale se houver exatamente 1 meta.',
    )
    p.add_argument("--meta", help="restringe a uma meta pelo nome")
    p.add_argument("--movimentos", help="movimentos.csv, para calcular o ritmo real")
    p.add_argument("--movimentos-da-meta", help="declara que movimentos.csv foi recortado para esta unica meta")
    p.add_argument("--hoje", help="AAAA-MM-DD; default = data do sistema")
    args = p.parse_args(argv)

    try:
        hoje = iso(args.hoje, "--hoje") if args.hoje else date.today()
        metas = ler_csv(args.metas, ["meta", "valor_alvo", "data_alvo"], "metas.csv",
                        sem_negativo=("valor_alvo", "aporte_mensal_planejado"))
        varias_metas = len(metas) > 1
        if args.meta:
            metas = [m for m in metas if m["meta"] == args.meta]
            if not metas:
                raise ErroDeEntrada(f"--meta: nenhuma meta chamada {args.meta!r} no arquivo")

        acumulados = resolver_acumulados(args.acumulado, metas)
        if args.movimentos_da_meta and (
            not args.movimentos or len(metas) != 1 or args.movimentos_da_meta != metas[0]["meta"]
        ):
            raise ErroDeEntrada(
                "recorte --movimentos-da-meta exige --movimentos e uma unica meta selecionada com o mesmo nome"
            )

        total, motivo, avisos = None, "movimentos.csv nao informado", {}
        if args.movimentos:
            movs = ler_csv(args.movimentos, ["data", "ativo", "operacao", "valor"], "movimentos.csv",
                           permitir_vazio=True, sem_negativo=("valor",))
            if varias_metas and not args.movimentos_da_meta:
                motivo = (
                    "cadastro com varias metas: historico sem recorte por meta; "
                    "--meta so seleciona o pote, nao aloca movimentos. Para calcular ritmo, "
                    "forneca movimentos recortados e declare --movimentos-da-meta <nome>"
                )
            else:
                total, motivo = total_da_janela(movs, hoje)
                avisos = avisos_operacoes(movs)

        avaliadas = [avaliar(l, acumulados[l["meta"]], total, motivo, hoje) for l in metas]
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    json.dump(
        {"hoje": hoje.isoformat(), "metas": avaliadas, **avisos,
         "nota": "projecao usa o ritmo observado, sem premissa de juros; para cenarios com taxa, use juros_compostos.py"},
        sys.stdout, ensure_ascii=False, indent=2,
    )
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
