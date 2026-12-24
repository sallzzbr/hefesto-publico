#!/usr/bin/env python3
"""Plano da abertura do mes: o que entra no livro, o que muda no cadastro e o que pede resposta antes.

Abrir o mes com 15 contas eram 15 linhas escritas a mao pelo modelo, com ultimo dia do mes, parcela a menos
e totais de cabeca. `planejar` devolve isso pronto. O JSON dele entra direto no `gravacao.py` (livro e
cadastro) e e tambem o registro que fica no Drive enquanto os dois arquivos sao gravados.

O script nao decide pelo usuario. Conta que parece ja estar no livro (mesmo nome, nome parecido ou mesmo
valor em dia proximo) trava o plano ate alguem responder. So duas ficam de fora sem pergunta: a conta fixa
com a linha identica ja no livro e a que outra abertura do mesmo mes lancou. Parcela sempre pergunta: a
linha no livro nao prova que o cadastro ja baixou.

`conferir` compara o registro com os dois arquivos como estao agora e diz em que ponto a abertura parou.

100% leitura. Nao grava nada e nao acessa o Drive: quem grava e o fluxo da skill, depois do ok.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from calendar import monthrange
from collections import Counter
from pathlib import Path

from brl import ErroDeEntrada, brl, dinheiro
from dados import CONTRATOS, chave_de_ativo, ler_texto, mesmo_dinheiro, nome_parecido, palavras, utf8
from gravacao import Arquivo, ler_bytes, linhas_do_csv, montar, para_csv, pedido, serializar
from recorrencias import classificar
from resumo_mes import resumir

MES = re.compile(r"\d{4}-(?:0[1-9]|1[0-2])")
PRONTO = "pronto_para_confirmar"
O_QUE_FAZER = {
    "nada_gravado": "os arquivos estao como no plano: grave o livro com este registro e confira de novo",
    "refazer_o_plano": "nada foi gravado, e um arquivo mudou depois do plano: mande este registro para a lixeira e "
                       "planeje de novo, com nova confirmacao",
    "falta_o_cadastro": "o livro ja esta certo: grave o cadastro com este registro e confira de novo",
    "completa": "tudo gravado: tire o `-em-andamento` do nome do registro e diga o total e o saldo projetado",
    "conflito": "pare e mostre em `itens` o que esta como antes, como depois ou diferente do plano: so o usuario sabe "
                "o que vale",
}


def ler(base: bytes | None, nome: str) -> list[dict]:
    if base is None:
        return []
    return ler_texto(utf8(base, nome), CONTRATOS[nome].colunas_antigas, nome, permitir_vazio=True, lancamentos=True)


def ler_livro(base: bytes | None, mes: str) -> list[dict]:
    linhas = ler(base, "livro")
    outros = sorted({l["data"][:7] for l in linhas} - {mes})
    if outros:
        raise ErroDeEntrada(f"--livro: ha lancamento de {', '.join(outros)}, e a abertura e de {mes}")
    return linhas


def tipo_de(linha: dict) -> str:
    return linha.get("tipo", "despesa").strip().lower()


def identidade(linha: dict) -> tuple:
    """A linha inteira, com o valor como numero: 2800.00 do plano e 2800,00 do livro sao o mesmo."""
    return (linha["data"], tipo_de(linha), linha["categoria"], linha["descricao"], brl(linha["valor"]),
            linha.get("metodo") or "")


def em_csv(linha: dict) -> str:
    return serializar([linha[c].replace(".", ",") if c == "valor" else linha[c] for c in CONTRATOS["livro"].colunas], "\n")


def contas_do_cadastro(cadastro: bytes) -> dict[str, dict]:
    contas = {}
    for r in ler(cadastro, "recorrencias"):
        chave = chave_de_ativo(r["nome"])
        if not chave:
            raise ErroDeEntrada("recorrencias: linha sem `nome`. Corrija o cadastro antes de abrir o mes")
        if chave in contas:
            raise ErroDeEntrada(f"recorrencias: nome repetido, {r['nome']!r}. E o nome que liga a conta ao livro e a "
                                f"parcela: de um nome para cada uma antes de abrir o mes")
        contas[chave] = r
    return contas


def lancamento(conta: dict, mes: str, valor) -> dict:
    dia, nome = conta["dia"], conta["nome"]
    if not (dia.isascii() and dia.isdigit() and 1 <= int(dia) <= 31):
        raise ErroDeEntrada(f"recorrencia {nome!r}: dia {dia!r} nao e um dia de 1 a 31. Corrija o cadastro, ou deixe a "
                            f"conta fora com --pular")
    if not conta["categoria"]:
        raise ErroDeEntrada(f"recorrencia {nome!r}: sem categoria. Corrija o cadastro, ou deixe a conta fora com --pular")
    ultimo = monthrange(int(mes[:4]), int(mes[5:]))[1]
    return {"data": f"{mes}-{min(int(dia), ultimo):02d}", "tipo": tipo_de(conta), "categoria": conta["categoria"],
            "descricao": nome, "valor": dinheiro(valor), "metodo": conta["metodo"]}


def linha_de_cada_conta(livro: list[dict], contas: dict[str, dict], resposta: dict, real: dict) -> dict[str, dict]:
    """A linha do livro que fica com cada conta: uma so, com o nome dela e o valor e o dia mais proximos.

    A que sobra pode ser outra conta, anotada com este nome: duas internets pagas como `Internet`. Parcelamento
    zerado nao tem linha no mes, e na conta que o usuario mandou lancar ele disse que a linha e de outra.
    """
    donas = {}
    for chave, conta in contas.items():
        restam, dia = conta["parcelas_restantes"], conta["dia"]
        dela = [l for l in livro if tipo_de(l) == tipo_de(conta) and chave_de_ativo(l["descricao"]) == chave]
        if not dela or resposta.get(chave) == "lancar" or restam and not restam.strip("0"):
            continue
        # A conta pulada pode ter o dia em branco ou errado: ai so o valor escolhe.
        valor, dia = real.get(chave, brl(conta["valor"])), int(dia) if dia.isdecimal() else 0
        donas[chave] = min(dela, key=lambda l: (abs(brl(l["valor"]) - valor), abs(int(l["data"][8:]) - dia)))
    return donas


def no_livro(nova: dict, livro: list[dict], das_outras: list[dict]) -> list[dict]:
    """Lancamentos do mes que podem ser esta conta, fora a linha que ja e de cada uma das outras."""
    nome, valor = nova["descricao"], brl(nova["valor"])
    livres = [l for l in livro if tipo_de(l) == nova["tipo"] and not any(l is d for d in das_outras)]
    perto = mesmo_dinheiro(livres, nova["tipo"], nova["data"], {valor})
    achados = []
    for l in livres:
        if chave_de_ativo(l["descricao"]) == chave_de_ativo(nome):
            motivo = "mesmo nome"
        elif nome_parecido(l["descricao"], nome):
            motivo = "nome parecido"
        elif any(l is p for p in perto):
            motivo = "mesmo valor em dia proximo"
        elif brl(l["valor"]) == valor and palavras(l["descricao"]) & palavras(nome):
            motivo = "mesmo valor e palavra em comum"
        else:
            continue
        achados.append({"data": l["data"], "descricao": l["descricao"], "valor": dinheiro(brl(l["valor"])), "motivo": motivo})
    return achados


def ler_registro(caminho: str) -> dict:
    """O JSON do `planejar`, como ficou no Drive. So o plano sem pergunta aberta vira registro."""
    try:
        registro = json.loads(utf8(ler_bytes(caminho, "registro"), "registro").lstrip("\ufeff"))
        if registro["mudancas"] and MES.fullmatch(registro["mes"]) and {"lancar", "parcelas", "arquivos"} <= set(registro):
            return registro
    except (ValueError, KeyError, TypeError):
        pass
    raise ErroDeEntrada(f"registro: {caminho} nao e o plano confirmado de uma abertura")


def ler_respostas(respostas: dict[str, list[str]], valores: list[str], contas: dict[str, dict]) -> tuple[dict, dict]:
    def conta(nome):
        chave = chave_de_ativo(nome)
        if chave not in contas:
            raise ErroDeEntrada(f"{nome!r} nao esta no cadastro. Ha: {', '.join(r['nome'] for r in contas.values())}")
        return chave

    resposta, real = {}, {}
    for qual, nomes in respostas.items():
        for nome in nomes:
            if resposta.setdefault(conta(nome), qual) != qual:
                raise ErroDeEntrada(f"{nome!r}: mais de uma resposta para a mesma conta")
    for texto in valores:
        nome, igual, valor = texto.rpartition("=")
        if not igual:
            raise ErroDeEntrada(f"--valor {texto!r}: use NOME=VALOR, como \"Conta de luz=213,40\"")
        real[conta(nome)] = brl(para_csv("livro", "valor", valor, f"--valor {nome}"), f"--valor {nome}")
    return resposta, real


def totais(linhas: list[dict]) -> dict:
    r = resumir(linhas, False)
    return {"receitas": r["receitas"], "despesas": r["despesas"], "investido": r["investido_no_mes"],
            "resgatado": r["resgatado_no_mes"], "saldo_projetado": r["saldo_em_caixa"]}


def planejar(mes: str, livro: bytes | None, cadastro: bytes, respostas: dict, valores: list[str],
             registros: list[dict]) -> dict:
    if not MES.fullmatch(mes):
        raise ErroDeEntrada(f"--mes {mes!r}: use AAAA-MM")
    de_outro_mes = [r["mes"] for r in registros if r["mes"] != mes]
    if de_outro_mes:
        raise ErroDeEntrada(f"--registros: a abertura e de {de_outro_mes[0]}, e o plano e de {mes}. Passe so as deste mes")
    contas = contas_do_cadastro(cadastro)
    if not contas:
        raise ErroDeEntrada("recorrencias: nenhuma recorrencia cadastrada, nada para abrir")
    resposta, real = ler_respostas(respostas, valores, contas)
    abertas = {chave_de_ativo(i["nome"]) for r in registros for i in (*r["lancar"], *r["parcelas"])}
    lancados = ler_livro(livro, mes)
    ja_havia = Counter(identidade(l) for l in lancados)
    donas = linha_de_cada_conta(lancados, contas, resposta, real)

    novas, parcelas, perguntas, ja, puladas, zeradas = [], [], [], [], [], []
    for chave, conta in contas.items():
        nome, disse = conta["nome"], resposta.get(chave)
        if disse == "pular":
            puladas.append(nome)
            continue
        _, restam = classificar(conta)
        if restam == 0:
            if disse or chave in real:
                raise ErroDeEntrada(f"{nome!r} esta com 0 parcelas restantes. Corrija o cadastro antes de lancar")
            zeradas.append(nome)
            continue
        baixa = [] if restam is None else [
            {"nome": nome, "antes": restam, "depois": restam - 1, **({"sai_do_cadastro": True} if restam == 1 else {})}]
        if disse == "so_parcela":
            if not baixa:
                raise ErroDeEntrada(f"{nome!r} nao e parcelada, nao ha parcela para baixar. Para deixar fora, use --pular")
            parcelas += baixa
            continue
        nova = lancamento(conta, mes, real.get(chave, brl(conta["valor"])))
        if disse != "lancar":
            if chave in abertas:
                ja.append({"nome": nome, "motivo": "lancada em outra abertura deste mes"})
                continue
            if not baixa and ja_havia[identidade(nova)]:
                ja.append({"nome": nome, "motivo": "a linha identica ja esta no livro"})
                continue
            achados = no_livro(nova, lancados, [l for outra, l in donas.items() if outra != chave])
            if achados:
                perguntas.append({"nome": nome, "linha": nova, "no_livro": achados,
                                  **({"parcelas_restantes": restam} if baixa else {})})
                continue
        novas.append({"nome": nome, "linha": nova,
                      **({"valor_do_cadastro": dinheiro(brl(conta["valor"]))} if brl(conta["valor"]) != brl(nova["valor"]) else {}),
                      **({"iguais_no_livro": ja_havia[identidade(nova)]} if ja_havia[identidade(nova)] else {})})
        parcelas += baixa

    sobra = set(real) - {chave_de_ativo(i["nome"]) for i in (*novas, *perguntas)}
    if sobra:
        raise ErroDeEntrada(f"--valor: {', '.join(contas[c]['nome'] for c in sobra)} nao entra nesta abertura")
    if any(i["linha"]["tipo"] == "receita" for i in novas) and Arquivo("livro", livro).faltam:
        raise ErroDeEntrada("livro: formato anterior, sem a coluna `tipo`, e a abertura lanca receita. Com o ok do usuario, "
                            "migre o livro antes: gravacao.py montar --contrato livro --migrar")

    # `de` leva o saldo de parcelas: se alguem mexeu nele depois do plano, a gravacao recusa em vez de cobrir.
    def como_esta(p):
        return {c: contas[chave_de_ativo(p["nome"])][c] for c in ("nome", "parcelas_restantes")}

    acrescentar = [i["linha"] for i in novas]
    trocar = [{"de": como_esta(p), "para": {"parcelas_restantes": str(p["depois"])}} for p in parcelas if p["depois"]]
    remover = [{"de": como_esta(p)} for p in parcelas if not p["depois"]]
    mudancas = {
        **({"livro": {"acrescentar": "".join(em_csv(l) for l in acrescentar)}} if acrescentar else {}),
        **({"recorrencias": {**({"trocar": trocar} if trocar else {}), **({"remover": remover} if remover else {})}}
           if parcelas else {}),
    }
    # A copia e montada aqui so para saber como cada linha e cada arquivo vao ficar. Nada e gravado.
    todas, avulsas = [*novas, *perguntas], []
    if todas:
        _, previa = montar("livro", livro, pedido(acrescentar=[i["linha"] for i in todas]), False)
        for item, texto in zip(todas, previa["acrescentadas"]):
            item["linha"] = texto
        # O que se parece com linha do livro ja virou pergunta acima, ou e de outra conta. Sobra o que se pergunta da
        # linha em si.
        avulsas = [{"linhas": c["linhas"], "motivo": c["motivo"]} for c in previa["conferir"] if not c["parecidas"]]
    plano = {
        "mes": mes, "estado": "falta_resposta" if perguntas else PRONTO if mudancas else "nada_a_lancar",
        **({"possiveis_ja_lancadas": perguntas,
            "falta": "pergunte se e a mesma conta e rode de novo com --pular (e a mesma), --so-parcela (e a mesma, e a "
                     "parcela ainda nao baixou no cadastro) ou --lancar (e outra)"} if perguntas else {}),
        "lancar": novas, "parcelas": parcelas,
        **{nome: lista for nome, lista in (("conferir", avulsas), ("ja_lancadas", ja), ("puladas", puladas),
                                           ("parcelas_zeradas", zeradas)) if lista},
    }
    if perguntas:
        return plano
    arquivos = {}
    for contrato, base in (("livro", livro), ("recorrencias", cadastro)):
        if contrato in mudancas:
            partes = {"acrescentar": acrescentar} if contrato == "livro" else mudancas[contrato]
            _, r = montar(contrato, base, pedido(**partes), False)
            arquivos[contrato] = {"antes": r["base"], "depois": r["saida"]}
    return {**plano, "totais_da_abertura": totais(acrescentar), "mes_com_a_abertura": totais([*lancados, *acrescentar]),
            "arquivos": arquivos, "mudancas": mudancas}


def mudou_depois_do_plano(registro: dict, nome: str, agora: bytes | None) -> bool:
    if nome not in registro["arquivos"]:
        return False
    antes = registro["arquivos"][nome]["antes"]
    return (antes and antes["sha256"]) != (None if agora is None else hashlib.sha256(agora).hexdigest())


def conferir(registro: dict, livro: bytes | None, cadastro: bytes) -> dict:
    """Em que ponto a abertura parou, pelo conteudo de agora. Gasto novo no livro nao atrapalha a conta."""
    agora, contas = Counter(identidade(l) for l in ler_livro(livro, registro["mes"])), contas_do_cadastro(cadastro)
    itens = []
    gravar = linhas_do_csv(registro["mudancas"].get("livro", {}).get("acrescentar", ""), "livro")
    for item, linha in zip(registro["lancar"], gravar):
        vezes = agora[identidade(linha)] - item.get("iguais_no_livro", 0)
        itens.append({"arquivo": "livro", "situacao": {0: "antes", 1: "depois"}.get(vezes, "diferente"),
                      "linha": item["linha"], "vezes_que_entrou": vezes})
    for p in registro["parcelas"]:
        conta = contas.get(chave_de_ativo(p["nome"]))
        restam = classificar(conta)[1] if conta else 0
        itens.append({"arquivo": "recorrencias", "situacao": {p["antes"]: "antes", p["depois"]: "depois"}.get(restam, "diferente"),
                      **p, "agora": restam})

    # Sem nada a gravar num dos lados, ele ja esta como deveria.
    lado_livro, lado_cadastro = ({i["situacao"] for i in itens if i["arquivo"] == nome} or {"depois"}
                                 for nome in ("livro", "recorrencias"))
    baixou_antes_de_lancar = registro["parcelas"] and lado_livro == {"antes"} and lado_cadastro == {"depois"}
    if len(lado_livro) > 1 or len(lado_cadastro) > 1 or "diferente" in lado_livro | lado_cadastro or baixou_antes_de_lancar:
        estado = "conflito"
    elif lado_livro == {"antes"}:
        mudou = mudou_depois_do_plano(registro, "livro", livro) or mudou_depois_do_plano(registro, "recorrencias", cadastro)
        estado = "refazer_o_plano" if mudou else "nada_gravado"
    else:
        estado = "completa" if lado_cadastro == {"depois"} else "falta_o_cadastro"
    return {"mes": registro["mes"], "estado": estado, "o_que_fazer": O_QUE_FAZER[estado],
            **({"itens": itens} if estado == "conflito" else {})}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    modos = p.add_subparsers(dest="modo", required=True)
    a = modos.add_parser("planejar", help="o que a abertura muda no livro e no cadastro")
    c = modos.add_parser("conferir", help="em que ponto uma abertura registrada parou")
    for modo in (a, c):
        do_mes = modo.add_mutually_exclusive_group(required=True)
        do_mes.add_argument("--livro", help="AAAA-MM.csv do mes, como foi baixado agora")
        do_mes.add_argument("--novo", action="store_true", help="o mes ainda nao tem livro")
        modo.add_argument("--recorrencias", required=True, help="recorrencias.csv, como foi baixado agora")
    a.add_argument("--mes", required=True, help="AAAA-MM")
    a.add_argument("--pular", nargs="+", action="extend", default=[], metavar="NOME", help="conta que fica fora desta abertura")
    a.add_argument("--lancar", nargs="+", action="extend", default=[], metavar="NOME",
                   help="conta que entra mesmo com lancamento parecido no livro")
    a.add_argument("--so-parcela", nargs="+", action="extend", default=[], metavar="NOME",
                   help="conta que ja esta no livro: so baixa a parcela no cadastro")
    a.add_argument("--valor", nargs="+", action="extend", default=[], metavar="NOME=VALOR",
                   help="o valor real da conta neste mes; o cadastro nao muda")
    a.add_argument("--registros", nargs="+", action="extend", default=[], help="aberturas ja concluidas deste mes")
    c.add_argument("--registro", required=True, help="o registro da abertura, como esta no Drive")
    args = p.parse_args(argv)

    try:
        livro = None if args.novo else ler_bytes(args.livro, "--livro")
        cadastro = ler_bytes(args.recorrencias, "--recorrencias")
        if args.modo == "conferir":
            resultado = conferir(ler_registro(args.registro), livro, cadastro)
        else:
            respostas = {"pular": args.pular, "lancar": args.lancar, "so_parcela": args.so_parcela}
            resultado = planejar(args.mes, livro, cadastro, respostas, args.valor, [ler_registro(r) for r in args.registros])
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
