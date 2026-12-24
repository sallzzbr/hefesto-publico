#!/usr/bin/env python3
"""Atualizacao de posicoes: antes/depois por ativo, contra o print da corretora.

Cobre o Fluxo 2 da skill `investimentos` ("mostre antes/depois — saldo antigo -> novo, com a
variacao em BRL e %"). Faz uma subtracao e uma divisao por posicao, no momento
em que o usuario confirma uma ESCRITA em `carteira.csv` e `snapshots.csv`. Um `%` errado ali e
um update ruim aprovado com numero bonito.

Por que nao da para o `rendimento.py` fazer isto, ainda que ele tambem compare saldos: ele le
`snapshots.csv`, ou seja, dado JA GRAVADO. Aqui o saldo novo vem de um print da corretora e
ainda nao existe em arquivo nenhum. Entrada diferente, pergunta diferente.

O script nao le o print — quem extrai e o modelo, e a skill manda perguntar o que estiver
ilegivel. As posicoes lidas chegam num CSV `ativo;saldo[;quantidade]`, e o script faz o resto.

Os casos do Fluxo 2, e o que cada um faz com o arquivo:

- **Existente nos dois** — variacao em BRL e %, e a linha entra na carteira proposta com o saldo
  novo e `atualizado_em` = data do print.
- **Novo no print** — a skill manda PROPOR CADASTRAR, e classe/instituicao/indexador nao estao
  no print. Sai em `novos_no_print` com o saldo e os campos que faltam nomeados; nao vira linha
  de carteira, porque montar uma linha com `classe` chutada gravaria dado inventado.
- **Ausente do print** — a skill diz "NUNCA remova sozinho". Ele fica na carteira proposta com o
  saldo ANTIGO e, principalmente, com o `atualizado_em` ANTIGO: bumpar a data afirmaria que a
  posicao foi conferida naquele print, e ela nao foi. E nao ganha snapshot, por consequencia
  direta disso — um snapshot com saldo velho na data de hoje faria o `rendimento.py` calcular
  variacao zero e reportar "estavel" onde a verdade e "nao sei".
- **Print mais antigo que a linha** (`--data` anterior ao `atualizado_em`) — a carteira guarda o
  estado atual, entao a linha NAO muda; o print velho so completa a serie, com o snapshot dele.
  Sem isso, mandar por engano o print de 30/06 depois do de 20/07 propunha a queda de volta.

O que so o usuario sabe sai em `perguntas`, para responder antes do ok:

- **Aporte ou resgate no dia do print** (`--movimentos`): o saldo ja o trazia? A resposta vai no
  snapshot, por `--inclui` ou `--nao-inclui`. Sem ela o `rendimento.py` nao calcula o ativo.
- **Saldo ja gravado nesta data** (`--snapshots`): a mudanca sai como troca. Dois snapshots do ativo
  no mesmo dia tambem o tiravam da conta.
- **Novo no print com nome parecido com o de um ausente**: pode ser o mesmo ativo, escrito de outro
  jeito, e o patrimonio dobraria.

Divisao por zero tem o mesmo tratamento que a taxa de poupanca do `resumo_mes.py`: posicao que
vinha de saldo 0 nao tem variacao percentual, e o campo vem `null` com motivo em vez de um
numero. 0% ali afirmaria "nao mudou" sobre uma posicao que saiu do zero.

100% leitura. Nao grava nada e nao acessa o Drive: os CSVs chegam por caminho ou stdin, e quem
grava e o fluxo da skill, depois da confirmacao do usuario.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from decimal import Decimal

from brl import ErroDeEntrada, brl, centavos_exatos, dinheiro, pct
from dados import APORTE, RESGATE, chave_de_ativo, iso, ler_csv, nome_parecido, resposta_do_print, unir_grafias

MOTIVO_SEM_BASE = (
    "saldo anterior era R$ 0,00 — nao ha base para variacao percentual, e 0% afirmaria "
    "'nao mudou' sobre uma posicao que saiu do zero"
)
CAMPOS_DO_CADASTRO = ("classe", "instituicao", "indexador", "vencimento")
RESPOSTA = "inclui_movimentos_do_dia"


def indexar(linhas: list[dict], campo: str, rotulo: str) -> dict[str, dict]:
    """Indexa por `ativo`, recusando repetido.

    `ativo` e "nome legivel unico" no contrato. Repetido nao e detalhe: em `carteira.csv` ele
    duplicaria a posicao no patrimonio, e no print nao se sabe qual saldo vale. As duas coisas
    mudam um numero, entao as duas param. 'IVVB11' e 'ivvb11' sao o mesmo nome.
    """
    indice: dict[str, dict] = {}
    vistos: dict[str, str] = {}
    for linha in linhas:
        nome = (linha.get(campo) or "").strip()
        if not nome:
            raise ErroDeEntrada(f"{rotulo}: linha sem `{campo}` — sem o nome nao da para casar")
        outro = vistos.setdefault(chave_de_ativo(nome), nome)
        if outro in indice:
            raise ErroDeEntrada(
                f"{rotulo}: o ativo '{nome}' aparece duas vezes"
                f"{'' if outro == nome else f' (a outra como {outro!r})'}. O contrato pede nome unico; "
                f"somar os dois inflaria o patrimonio e escolher um exigiria adivinhar."
            )
        indice[nome] = linha
    return indice


def variacao(antes: Decimal, depois: Decimal) -> dict:
    delta = depois - antes
    return {
        "saldo_antes": dinheiro(antes),
        "saldo_depois": dinheiro(depois),
        "variacao": dinheiro(delta),
        "variacao_pct": pct(delta / antes) if antes > 0 else None,
        **({} if antes > 0 else {"variacao_pct_motivo": MOTIVO_SEM_BASE}),
    }


def mudancas_dos_snapshots(propostos: list[dict], gravados: dict[str, list[dict]]) -> tuple[dict, list[dict]]:
    """Um saldo por ativo e dia: o que ja esta gravado vira troca, com pergunta quando o saldo muda."""
    partes, perguntas = {"acrescentar": [], "trocar": [], "remover": []}, []
    for s in propostos:
        antigos = gravados.get(s["ativo"], [])
        if not antigos:
            partes["acrescentar"].append(s)
            continue
        saldos = [dinheiro(brl(l["saldo"], "snapshots.saldo")) for l in antigos]
        if saldos != [s["saldo"]]:
            perguntas.append({
                "ativo": s["ativo"],
                "pergunta": f"ja ha saldo gravado nesta data ({', '.join(saldos)}). Fica so o deste print, {s['saldo']}?",
                "como_responder": "a troca ja esta em `mudancas`. Se nao for para trocar, tire o ativo do CSV do print e "
                                  "rode de novo",
            })
        elif s.get(RESPOSTA, "") in ("", resposta_do_print(antigos[0])):
            continue
        de = [{"data": s["data"], "ativo": s["ativo"], "saldo": saldo} for saldo in saldos]
        partes["trocar"].append({"de": de[0], "para": {"saldo": s["saldo"], RESPOSTA: s.get(RESPOSTA, "")}})
        partes["remover"] += [{"de": d} for d in de[1:]]
    return {parte: itens for parte, itens in partes.items() if itens}, perguntas


def perguntas_do_dia(lidos: dict[str, str], do_dia: dict[str, list[dict]], respostas: dict, gravados: dict) -> list[dict]:
    """`lidos`: saldo de cada ativo do print. Quem ja tem este saldo gravado com a resposta nao e perguntado de novo."""
    perguntas = []
    for ativo, saldo in sorted(lidos.items()):
        respondido = any(resposta_do_print(l) and dinheiro(brl(l["saldo"], "snapshots.saldo")) == saldo
                         for l in gravados.get(ativo, []))
        if ativo in do_dia and ativo not in respostas and not respondido:
            quais = " e ".join(f"{m['operacao'].lower()} de {dinheiro(brl(m['valor'], 'movimentos.valor'))}" for m in do_dia[ativo])
            perguntas.append({
                "ativo": ativo, "pergunta": f"o saldo do print, {saldo}, ja traz o {quais} deste dia?",
                "como_responder": "rode de novo com o nome do ativo em --inclui ou --nao-inclui. Sem resposta, a analise nao "
                                  "calcula o rendimento dele neste dia",
            })
    return perguntas


def perguntas_de_nome(novos: list[dict], ausentes: list[dict]) -> list[dict]:
    perguntas = []
    for n in novos:
        parecidos = [repr(a["ativo"]) for a in ausentes if nome_parecido(n["ativo"], a["ativo"])]
        if parecidos:
            perguntas.append({
                "ativo": n["ativo"], "pergunta": f"e o mesmo que {' ou '.join(parecidos)}, da carteira, que nao apareceu no print?",
                "como_responder": "se for, use o nome da carteira no CSV do print e rode de novo. Do jeito que esta, "
                                  "`patrimonio_depois` conta os dois",
            })
    return perguntas


def comparar(carteira: dict[str, dict], print_: dict[str, dict], data: str, gravados: dict[str, list[dict]],
             do_dia: dict[str, list[dict]], respostas: dict[str, str]) -> dict:
    """`gravados` e `do_dia`: por ativo, os snapshots e os aportes e resgates que ja existem na data do print."""
    def snapshot(ativo, saldo):
        return {"data": data, "ativo": ativo, "saldo": dinheiro(saldo),
                **({RESPOSTA: respostas[ativo]} if ativo in respostas else {})}

    atualizadas, novos, ausentes, antigas = [], [], [], []
    carteira_proposta, snapshots, mudaram = [], [], []
    antes_total = depois_total = confirmado_antes = confirmado_depois = Decimal(0)

    # Todas as linhas, e nao so as do print: daqui em diante a data e comparada como texto, e "31/01/2026"
    # passaria por mais nova que "2026-07-31".
    for ativo, atual in carteira.items():
        if atual.get("atualizado_em"):
            iso(atual["atualizado_em"], f"carteira.atualizado_em ({ativo})")

    for ativo, atual in sorted(carteira.items()):
        antes = centavos_exatos(
            atual["saldo"], f"carteira.saldo ({ativo})",
            "faria o patrimonio divergir da soma das linhas gravadas",
        )
        antes_total += antes
        lido = print_.get(ativo)
        depois = centavos_exatos(
            lido["saldo"], f"print.saldo ({ativo})",
            "faria o patrimonio divergir da soma das linhas gravadas",
        ) if lido else None
        conferida = atual.get("atualizado_em")
        antigo = lido and conferida and conferida > data

        if lido is None or antigo:
            # "NUNCA remova sozinho": a linha e mantida INTACTA, com a data dela inclusive.
            ficha = {"ativo": ativo, "saldo_na_carteira": dinheiro(antes), "atualizado_em": conferida}
            if antigo:
                antigas.append({
                    **ficha, "saldo_no_print": dinheiro(depois),
                    "motivo": "a carteira ja tem saldo mais novo que este print: a linha NAO muda, e so "
                              "o snapshot da data do print e proposto",
                })
                snapshots.append(snapshot(ativo, depois))
            else:
                ausentes.append({
                    **ficha,
                    "motivo": "nao aparece no print — pergunte o que houve (resgatou? venceu? so nao "
                              "aparece nesse print?). A linha fica como esta, e a data NAO avanca: "
                              "bumpar afirmaria que a posicao foi conferida neste print",
                })
            intacta = dict(atual)
            # O saldo passa pelo `dinheiro()` mesmo sem mudar de valor. Copiar o texto cru do CSV
            # deixaria ESTA linha com virgula decimal e as atualizadas com ponto, no mesmo array
            # que a skill vai gravar — e a linha gravada em formato diferente das vizinhas e
            # exatamente o tipo de sujeira que ninguem revisa. O valor nao muda; o formato, sim.
            intacta["saldo"] = dinheiro(antes)
            carteira_proposta.append(intacta)
            depois_total += antes
            continue

        depois_total += depois
        confirmado_antes += antes
        confirmado_depois += depois

        ficha = {"ativo": ativo, "classe": atual.get("classe"), **variacao(antes, depois)}
        qtd_antes = (atual.get("quantidade") or "").strip()
        qtd_depois = (lido.get("quantidade") or "").strip()
        if qtd_depois:
            ficha["quantidade_antes"] = qtd_antes or None
            ficha["quantidade_depois"] = qtd_depois
            # Bandeira, nao conta nova: com a quantidade mudando, a variacao de saldo mistura
            # aporte com rendimento, e separar os dois exige `movimentos.csv` — que e o
            # `rendimento.py`. Narrar "subiu 12%" sem dizer isso credita ao mercado o que foi
            # compra do usuario.
            ficha["quantidade_mudou"] = bool(qtd_antes) and qtd_antes != qtd_depois
        atualizadas.append(ficha)

        linha = dict(atual)
        linha["saldo"] = dinheiro(depois)
        linha["atualizado_em"] = data
        if qtd_depois:
            linha["quantidade"] = qtd_depois
        carteira_proposta.append(linha)
        snapshots.append(snapshot(ativo, depois))
        if (antes, conferida, qtd_antes) != (depois, data, qtd_depois or qtd_antes):
            mudaram.append(ficha)

    for ativo, lido in sorted(print_.items()):
        if ativo in carteira:
            continue
        saldo = centavos_exatos(
            lido["saldo"], f"print.saldo ({ativo})",
            "faria o patrimonio divergir da soma das linhas gravadas",
        )
        depois_total += saldo
        novos.append({
            "ativo": ativo,
            "saldo": dinheiro(saldo),
            # Fora de `snapshots_propostos` porque so vale com o cadastro. Cadastrado sem ele, o ativo
            # deixava sem total, na evolucao, a data do print em que apareceu.
            "snapshot_se_cadastrar": snapshot(ativo, saldo),
            "quantidade": (lido.get("quantidade") or "").strip() or None,
            "falta_cadastrar": list(CAMPOS_DO_CADASTRO),
            "motivo": "ativo novo no print — a skill manda propor cadastrar, e estes campos nao "
                      "estao no print. Sem eles a linha nao entra na carteira proposta: montar "
                      "uma com `classe` chutada gravaria dado inventado",
        })

    ultima = max((l["atualizado_em"] for l in carteira.values() if l.get("atualizado_em")), default="")
    avisos = []
    if antigas:
        avisos.append(f"o print e de {data}, anterior a ultima atualizacao de: "
                      f"{', '.join(a['ativo'] for a in antigas)}. Nessas linhas a carteira nao muda. Confira a "
                      f"data do print")
    if novos and data < ultima:
        avisos.append(f"o print e de {data}, e a carteira foi atualizada em {ultima}: "
                      f"{', '.join(n['ativo'] for n in novos)} pode ja ter saido. Confirme que ainda existe antes "
                      f"de cadastrar; `patrimonio_depois` conta com ele")
    # So o que muda, na forma que o gravacao.py le: a linha que o print nao tocou nem passa pela gravacao.
    dos_snapshots, trocas = mudancas_dos_snapshots(snapshots, gravados)
    saldos_lidos = {s["ativo"]: s["saldo"] for s in (*snapshots, *(n["snapshot_se_cadastrar"] for n in novos))}
    perguntas = [*perguntas_de_nome(novos, ausentes), *trocas, *perguntas_do_dia(saldos_lidos, do_dia, respostas, gravados)]
    mudancas = {
        **({"carteira": {"trocar": [{
            "de": {"ativo": a["ativo"]},
            "para": {"saldo": a["saldo_depois"], "atualizado_em": data,
                     **({"quantidade": a["quantidade_depois"]} if a.get("quantidade_depois") else {})},
        } for a in mudaram]}} if mudaram else {}),
        **({"snapshots": dos_snapshots} if dos_snapshots else {}),
    }
    alerta = {**({"perguntas": perguntas} if perguntas else {}),
              **({"avisos": avisos} if avisos else {}),
              **({"print_mais_antigo_que_a_carteira": antigas} if antigas else {})}
    return {
        **alerta,
        "data_do_print": data,
        "patrimonio_antes": dinheiro(antes_total),
        "patrimonio_depois": dinheiro(depois_total),
        "patrimonio_variacao": dinheiro(depois_total - antes_total),
        "variacao_das_posicoes_confirmadas": {
            **variacao(confirmado_antes, confirmado_depois),
            "posicoes": len(atualizadas),
        },
        "atualizadas": atualizadas,
        "novos_no_print": novos,
        "ausentes_do_print": ausentes,
        "carteira_proposta": carteira_proposta,
        "snapshots_propostos": snapshots,
        "mudancas": mudancas,
    }


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--carteira", required=True, help="carteira.csv, ou - para stdin")
    p.add_argument("--print", dest="print_", required=True,
                   help="CSV `ativo;saldo[;quantidade]` com o que foi lido do print")
    p.add_argument("--data", required=True, help="AAAA-MM-DD do print (vira `atualizado_em`)")
    p.add_argument("--snapshots", help="snapshots.csv: acha o saldo ja gravado na data do print")
    p.add_argument("--movimentos", help="movimentos.csv: acha aporte e resgate na data do print")
    p.add_argument("--inclui", nargs="+", action="extend", default=[], metavar="ATIVO",
                   help="ativo cujo saldo no print ja traz os aportes e resgates do dia")
    p.add_argument("--nao-inclui", nargs="+", action="extend", default=[], metavar="ATIVO",
                   help="ativo cujo saldo no print ainda nao traz os aportes e resgates do dia")
    args = p.parse_args(argv)

    try:
        iso(args.data, "--data")
        carteira = indexar(
            ler_csv(args.carteira, ["ativo", "saldo"], "carteira.csv", sem_negativo=("saldo",)),
            "ativo", "carteira.csv",
        )
        lido = indexar(
            ler_csv(args.print_, ["ativo", "saldo"], "print", sem_negativo=("saldo",)), "ativo", "print"
        )
        nomes, unidas = unir_grafias(carteira.values(), lido.values())
        lido = {linha["ativo"]: linha for linha in lido.values()}

        def na_data_do_print(linhas):
            por_ativo = defaultdict(list)
            for l in linhas:
                if l["data"] == args.data:
                    por_ativo[nomes.get(chave_de_ativo(l["ativo"]), l["ativo"])].append(l)
            return por_ativo

        gravados = na_data_do_print(ler_csv(args.snapshots, ["data", "ativo", "saldo"], "snapshots.csv", permitir_vazio=True,
                                            sem_negativo=("saldo",)) if args.snapshots else [])
        do_dia = na_data_do_print(m for m in (
            ler_csv(args.movimentos, ["data", "ativo", "operacao", "valor"], "movimentos.csv", permitir_vazio=True,
                    sem_negativo=("valor",)) if args.movimentos else []) if m["operacao"].lower() in (APORTE, RESGATE))
        respostas = {}
        for resposta, ativos in (("sim", args.inclui), ("nao", args.nao_inclui)):
            for nome in ativos:
                ativo = nomes.get(chave_de_ativo(nome))
                if ativo not in lido:
                    raise ErroDeEntrada(f"{nome!r} nao esta no print. Ha: {', '.join(sorted(lido))}")
                if respostas.setdefault(ativo, resposta) != resposta:
                    raise ErroDeEntrada(f"{ativo!r}: mais de uma resposta para o mesmo ativo")
        resultado = comparar(carteira, lido, args.data, gravados, do_dia, respostas)
        resultado.update(unidas)
        faltou = [frase for arquivo, frase in (
            (args.snapshots, "--snapshots: nao sei se ja ha saldo gravado nesta data"),
            (args.movimentos, "--movimentos: nao sei se houve aporte ou resgate nesta data")) if not arquivo]
        if faltou:
            resultado["nao_conferido"] = faltou
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    resultado["criterios"] = {
        "variacao": "saldo_depois - saldo_antes, e o percentual sobre o saldo ANTERIOR; saldo "
                    "anterior zero devolve null com motivo, nunca 0%",
        "ausente_do_print": "mantido na carteira proposta com saldo E data antigos, e SEM "
                            "snapshot — snapshot com saldo velho na data de hoje faria o "
                            "rendimento.py reportar 'estavel' onde a verdade e 'nao sei'",
        "novo_no_print": "sai fora da carteira proposta, com os campos de cadastro que faltam "
                         "nomeados; a skill manda propor cadastrar, e o print nao tem esses dados",
        "quantidade_mudou": "bandeira, nao conta: com a quantidade mudando, a variacao de saldo "
                            "mistura aporte com rendimento, e separar os dois e o rendimento.py",
        "formato": "os valores saem com PONTO decimal, que e o padrao do JSON no hestia. `mudancas` "
                   "entra direto no gravacao.py, que grava com virgula: planilha em pt-BR le "
                   "'312.40' como 31240, e a carteira apareceria inflada no Drive",
    }
    resultado["simplificacoes"] = [
        "`patrimonio_depois` inclui as posicoes ausentes do print pelo saldo ANTIGO (porque nao "
        "sao removidas) — ou seja, mistura conferido com nao conferido. Para o numero limpo do "
        "que de fato mexeu, use `variacao_das_posicoes_confirmadas`",
        "o casamento de ativo ignora caixa, acento e espaco a mais (`grafias_unidas` mostra o que foi "
        "juntado); nome escrito de outro jeito aparece como ativo novo e ausente ao mesmo tempo, e so "
        "vira pergunta quando as palavras de um cabem no outro",
    ]

    json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
