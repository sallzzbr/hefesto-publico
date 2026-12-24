#!/usr/bin/env python3
"""Leitura de cupom -> linhas conferidas, antes de casar com o catalogo.

Cobre a etapa de extracao do Fluxo 1 da skill `mercado` (issue 255). O `nota.py` so ve valores ja
extraidos: duas linhas com o preco trocado fecham a soma, fecham o total impresso e gravam o preco
no produto errado. Aqui cada linha chega com a origem, o trecho transcrito e a situacao de cada
campo, e o codigo confere o que da para conferir:

- **associacao**: nome e valores da linha precisam aparecer no trecho DELA. Valor que so existe no
  trecho de outra linha e troca na montagem da tabela, mesmo com a soma certa;
- **conta**: quantidade x unitario, com o desconto da linha, contra o total;
- **sobreposicao e repeticao**: a mesma linha em duas fotos, ou duas vezes na nota;
- **soma** contra o total impresso.

**O limite, sem disfarce**: o codigo le a transcricao, nao a imagem. Se a transcricao ja trouxer
os precos trocados entre duas linhas, tudo fecha e nada acusa. Essa conferencia e humana, e por
isso cada item sai com origem e trecho ao lado do valor.

Campo incerto nunca vira valor: sem total, nome ou desconto confiavel a linha fica pendente; sem
quantidade ou unitario confiavel ela segue so com o total, como o contrato dos itens ja previa. O
que a conta sugeriria aparece na pergunta, nunca no campo.

100% leitura. O JSON chega por stdin (`-`) ou arquivo temporario; nada e gravado.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
from decimal import Decimal
from pathlib import Path

from brl import ErroDeEntrada, brl, centavos_exatos, dinheiro, quantidade
from dados import _normalizar, iso
from nota import FORMATO_NOTA, TOLERANCIA_EXTRACAO

# Fotos e prints de rolagem mostram a mesma linha duas vezes; pagina de PDF e ditado, nao.
TIPOS_SOBREPOSTOS = {"foto", "print"}
# Texto do proprio usuario pode dizer "18 reais"; no cupom, valor sem centavos e valor cortado.
TIPOS_DE_TEXTO = {"ditado", "transcricao"}
TIPOS = TIPOS_SOBREPOSTOS | TIPOS_DE_TEXTO | {"pdf"}
UNIDADES = {"kg", "g", "l", "ml", "un"}
LIDOS = {"lido", "confirmado"}
SITUACOES = LIDOS | {"ausente", "ilegivel", "divergente"}
CAMPOS = ("nome", "quantidade", "unidade", "valor_unitario", "valor_total", "desconto")

# Numero cortado ("17,", "1.234,") ou com digito ilegivel em qualquer ponta ("18,9?", "?8,90") nao
# conta como lido. Ponto e virgula em volta de valor completo ("....18,90", "18,90.") sao pontuacao.
# Inteiro colado a letra ("T1") e parte de texto; o `x` de "6x4,89" e a excecao.
NUMERO = re.compile(
    r"(?<![\d?])(?<![\d?][.,])\d+(?:[.,]\d+)+(?![\d?])(?![.,][\d?])(?!(?<=\.\d{3})[.,])"
    r"|(?<![a-wyz\d.,?])\d+(?![\d.,?])")
# O sinal impresso separa compra de cancelamento, antes ou depois do valor. Em texto do usuario,
# "arroz - 18,90" e travessao: la o sinal precisa estar colado.
MENOS_ANTES = re.compile(r"[-\u2212\u2013]\s*(?:r\$\s*)?$")
MENOS_ANTES_EM_TEXTO = re.compile(r"(?:^|\s)[-\u2212](?:r\$\s*)?$")
MENOS_DEPOIS = re.compile(r"[-\u2212](?!\w)|\s+[-\u2212]\s*$")

PERGUNTAS = {
    "cabecalho": "Confirme mercado e data da compra.",
    "nome": "Qual e o produto destas linhas?",
    "valor_total": "Qual e o valor cobrado nestas linhas?",
    "desconto": "Quanto foi pago nestas linhas, ja com o desconto?",
    "conta": "Quantidade x unitario nao da o total. Quais valores estao no cupom?",
    "repeticao": "Sao a mesma linha lida mais de uma vez ou compras distintas?",
    "total_da_nota": "Os itens nao fecham com o valor pago. O que falta, sobra ou foi descontado?",
    "desconto_geral": "O cupom tem um desconto geral que nao aparece em nenhum item. Quanto foi pago no "
                      "total, e o desconto entra em quais itens?",
}


def texto(v) -> str:
    return " ".join(_normalizar(v).split())


def converter(nome: str, v: str, onde: str):
    if nome == "quantidade":
        q = quantidade(v, onde)
        if q <= 0:
            raise ErroDeEntrada(f"{onde}: quantidade precisa ser maior que zero")
        return q
    if nome == "unidade":
        if v.lower() not in UNIDADES:
            raise ErroDeEntrada(f"{onde}: unidade {v!r} fora do contrato ({', '.join(sorted(UNIDADES))})")
        return v.lower()
    if nome == "valor_unitario":
        return brl(v, onde)
    if nome in ("valor_total", "desconto", "total_da_nota", "desconto_da_nota"):
        valor = centavos_exatos(v, onde, "mudaria o valor lido no cupom")
        return abs(valor) if nome.startswith("desconto") else valor
    if nome == "data":
        iso(v, onde)
    return v


def ler_campo(dono: dict, nome: str, onde: str, opcional: bool = False) -> dict:
    """Campo na forma {situacao, valor, leituras, motivo}. Texto simples equivale a `lido`."""
    onde = f"{onde}, {nome}"
    if nome not in dono:
        if opcional:
            return {"situacao": "ausente", "valor": None}
        raise ErroDeEntrada(f"{onde}: campo sem situacao. Informe o valor lido ou ausente, ilegivel ou divergente")
    bruto = dono[nome]
    if isinstance(bruto, str):
        bruto = {"situacao": "lido", "valor": bruto}
    if not isinstance(bruto, dict) or bruto.get("situacao") not in SITUACOES:
        raise ErroDeEntrada(f"{onde}: use texto ou objeto com situacao em {', '.join(sorted(SITUACOES))}")
    situacao, valor = bruto["situacao"], bruto.get("valor")
    if situacao in LIDOS:
        if not isinstance(valor, str) or not valor.strip():
            raise ErroDeEntrada(f"{onde}: situacao {situacao} exige valor em texto")
        return {"situacao": situacao, "valor": converter(nome, valor.strip(), onde)}
    if valor is not None:
        raise ErroDeEntrada(f"{onde}: situacao {situacao} nao aceita valor. Palpite nao entra no campo")
    campo = {"situacao": situacao, "valor": None}
    if situacao == "divergente":
        leituras = bruto.get("leituras")
        if (not isinstance(leituras, list) or not all(isinstance(l, str) for l in leituras)
                or len(set(leituras)) < 2):
            raise ErroDeEntrada(f"{onde}: situacao divergente exige duas leituras diferentes")
        campo["leituras"] = leituras
    return campo


def divergir(campo: dict, motivo: str) -> None:
    campo.update(situacao="divergente", leituras=[str(campo["valor"])], valor=None, motivo=motivo)


def numeros(trecho: str, nome: dict, tipo: str) -> list[str]:
    """Numeros do trecho, com o sinal impresso, fora os do nome do produto (`5KG`) e a numeracao
    com zeros (`003`)."""
    base = texto(trecho)
    if nome["situacao"] in LIDOS:
        base = base.replace(texto(nome["valor"]), " ", 1)
    antes = MENOS_ANTES_EM_TEXTO if tipo in TIPOS_DE_TEXTO else MENOS_ANTES
    achados = []
    for m in NUMERO.finditer(base):
        if re.fullmatch(r"0\d+", m.group()):
            continue
        negativo = antes.search(base[:m.start()]) or MENOS_DEPOIS.match(base[m.end():])
        achados.append(("-" if negativo else "") + m.group())
    return achados


def igual(numero: str, campo: str, valor: Decimal, tipo: str) -> bool:
    if campo != "valor_total":
        numero = numero.lstrip("-")  # so o total cobrado muda de sentido com o sinal
    try:
        if campo == "quantidade":
            return quantidade(numero) == valor
        casas = re.search(r"[.,](\d+)$", numero)
        if tipo not in TIPOS_DE_TEXTO and (not casas or len(casas.group(1)) < 2):
            return False
        return brl(numero) == valor
    except ErroDeEntrada:
        return False


def conferir_trechos(linhas: list[dict], tipo: str, avisos: list[str]) -> None:
    """Cada valor lido precisa estar no trecho da propria linha, e cada numero serve uma vez."""
    disponiveis = {l["id"]: numeros(l["trecho"], l["campos"]["nome"], tipo) for l in linhas}
    for l in linhas:
        nome = l["campos"]["nome"]
        if nome["situacao"] == "lido" and texto(nome["valor"]) not in texto(l["trecho"]):
            divergir(nome, "o nome nao aparece no trecho desta linha")
        livres = list(disponiveis[l["id"]])
        for campo in ("valor_total", "desconto", "valor_unitario", "quantidade"):
            c = l["campos"][campo]
            if c["situacao"] not in LIDOS:
                continue
            valor = c["valor"]
            achado = next((n for n in livres if igual(n, campo, valor, tipo)), None)
            if achado is not None:
                livres.remove(achado)
            elif c["situacao"] == "lido":
                motivo = "o valor nao aparece no trecho desta linha"
                outras = [o["id"] for o in linhas if o is not l
                          and any(igual(n, campo, valor, tipo) for n in disponiveis[o["id"]])]
                if outras and campo != "quantidade":
                    motivo += f"; aparece em {', '.join(outras)}, possivel troca entre linhas"
                divergir(c, motivo)
        sobras = [n for n in livres if re.search(r"[.,]\d{2}$", n)]
        if sobras:
            avisos.append(f"{l['id']}: o trecho tem {', '.join(sobras)} sem campo correspondente. "
                          f"Confira se e desconto, imposto ou valor de outra linha")


def fundir_campo(campos: list[dict]) -> dict:
    """Leituras da mesma linha em fotos diferentes. Uma foto legivel supre a outra ilegivel."""
    confirmados = [c for c in campos if c["situacao"] == "confirmado"]
    lidos = confirmados or [c for c in campos if c["situacao"] == "lido"]
    divergentes = [] if confirmados else [c for c in campos if c["situacao"] == "divergente"]
    chaves = {texto(c["valor"]) if isinstance(c["valor"], str) else c["valor"] for c in lidos}
    if len(chaves) == 1 and not divergentes:
        return lidos[0]
    if lidos or divergentes:
        leituras = [str(c["valor"]) for c in lidos] + [x for c in divergentes for x in c["leituras"]]
        motivos = [c["motivo"] for c in divergentes if "motivo" in c]
        return {"situacao": "divergente", "valor": None, "leituras": list(dict.fromkeys(leituras)),
                "motivo": "; ".join(dict.fromkeys(motivos)) or "as leituras da mesma linha discordam"}
    return next((c for c in campos if c["situacao"] == "ilegivel"), campos[0])


def fundir(linhas: list[dict]) -> list[dict]:
    """Une linhas com o mesmo numero de item impresso, vistas em fontes diferentes."""
    grupos: dict = {}
    for l in linhas:
        grupos.setdefault(("item", l["item"]) if l["item"] else ("id", l["id"]), []).append(l)
    saida = []
    for grupo in grupos.values():
        fontes = [f for l in grupo for f in l["fontes"]]
        if len(set(fontes)) != len(fontes):
            raise ErroDeEntrada(
                f"item {grupo[0]['item']} aparece em duas linhas da mesma fonte ({fontes[0]}). Confira "
                f"o numero impresso e omita `item` se nao der para ler"
            )
        produtos = {l["produto"] for l in grupo if l["produto"]}
        if len(produtos) > 1:
            raise ErroDeEntrada(f"item {grupo[0]['item']}: produtos diferentes para a mesma linha")
        saida.append({
            **grupo[0],
            "ids": [l["id"] for l in grupo], "fontes": fontes,
            "origem": "; ".join(l["origem"] for l in grupo),
            "trecho": " | ".join(l["trecho"] for l in grupo),
            "produto": next(iter(produtos), None),
            "distinta": any(l["distinta"] for l in grupo),
            "campos": {c: fundir_campo([l["campos"][c] for l in grupo]) for c in CAMPOS},
        })
    return saida


def detalhar(campo: dict) -> str:
    partes = [campo["situacao"]]
    if campo.get("leituras"):
        partes.append("leituras: " + " / ".join(campo["leituras"]))
    if campo.get("motivo"):
        partes.append(campo["motivo"])
    return "; ".join(partes)


def avaliar(l: dict, avisos: list[str]) -> list[tuple[str, str]]:
    """Define `liquido` quando a linha tem valor confiavel e devolve as duvidas dela."""
    c = l["campos"]
    l["liquido"], l["conferencias"] = None, []
    # Quanto o valor final ficou abaixo do preco cheio. `desconto_nas_linhas` usa para saber se o
    # desconto geral da nota ja esta nos itens.
    l["abatido"] = c["desconto"]["valor"] or Decimal(0)
    duvidas = []
    if c["nome"]["situacao"] not in LIDOS:
        duvidas.append(("nome", detalhar(c["nome"])))
    qtd, unit, total, desc = (c[k]["valor"] for k in ("quantidade", "valor_unitario", "valor_total", "desconto"))
    bruto = qtd * unit if qtd is not None and unit is not None else None
    calculo = f"; a conta quantidade x unitario daria {dinheiro(bruto)}" if bruto is not None else ""
    if total is None:
        duvidas.append(("valor_total", detalhar(c["valor_total"]) + calculo))
    elif total <= 0:
        duvidas.append(("valor_total", f"valor {dinheiro(total)}: cancelamento, devolucao ou leitura errada. "
                                       f"Se for cancelamento, tire da lista esta linha e a do item cancelado"))
    elif c["valor_total"]["situacao"] == "confirmado":
        # O usuario disse quanto pagou: vale como valor final, e a conta vira so informacao.
        l["liquido"], l["conferencias"] = total, ["usuario"]
        if bruto is not None:
            l["abatido"] = max(bruto - total, Decimal(0)) if abs(bruto - total) > TOLERANCIA_EXTRACAO else Decimal(0)
            if abs(bruto - (desc or 0) - total) > TOLERANCIA_EXTRACAO:
                avisos.append(f"{l['id']}: valor confirmado {dinheiro(total)}{calculo}")
    elif c["desconto"]["situacao"] not in LIDOS | {"ausente"}:
        duvidas.append(("desconto", detalhar(c["desconto"])))
    elif desc:
        # O cupom ora imprime o total cheio, ora o liquido. So a conta diz qual e; sem ela, pergunta.
        cheio = bruto is not None and abs(bruto - total) <= TOLERANCIA_EXTRACAO
        liquido = bruto is not None and abs(bruto - desc - total) <= TOLERANCIA_EXTRACAO
        if cheio != liquido and (liquido or total > desc):
            l["liquido"] = total if liquido else total - desc
            l["conferencias"] = ["trecho", "conta", "desconto"]
        else:
            duvidas.append(("desconto", f"total {dinheiro(total)} e desconto {dinheiro(desc)}: nao da para "
                                        f"provar se o total ja e liquido{calculo}"))
    elif bruto is not None and abs(bruto - total) > TOLERANCIA_EXTRACAO:
        duvidas.append(("conta", f"total lido {dinheiro(total)}{calculo}"))
    else:
        l["liquido"] = total
        l["conferencias"] = ["trecho"] + (["conta"] if bruto is not None else [])
    return duvidas


def desconto_nas_linhas(linhas: list[dict], geral: Decimal, avisos: list[str]) -> bool:
    """O desconto geral ja saiu do valor dos itens? Sim quando ele so repete a soma dos descontos
    impressos nas linhas, e quando o usuario o distribuiu ao dizer quanto pagou em cada item."""
    abatido = sum((l["abatido"] for l in linhas), Decimal(0))
    impresso = sum((l["campos"]["desconto"]["valor"] or Decimal(0) for l in linhas), Decimal(0))
    # So a conta quantidade x unitario arredonda. Desconto impresso e exato: com folga para ele, um
    # desconto geral de poucos centavos passava por ja distribuido.
    folga = TOLERANCIA_EXTRACAO * sum(
        l["abatido"] > 0 and l["campos"]["valor_total"]["situacao"] == "confirmado" for l in linhas)
    if abatido == impresso == geral:
        avisos.append(f"desconto geral de {dinheiro(geral)} lido como a soma dos descontos das linhas, que ja "
                      f"sairam dos itens. Se for outro desconto, confirme quanto foi pago")
    return any(abs(ja_saiu - geral) <= folga for ja_saiu in (abatido, abatido - impresso))


def repetidas(linhas: list[dict], tipo: str) -> list[list[dict]]:
    """Grupos que podem ser a mesma linha. Numeros de item diferentes provam que sao distintas."""
    pais = list(range(len(linhas)))

    def raiz(i):
        while pais[i] != i:
            i = pais[i]
        return i

    for i, a in enumerate(linhas):
        for j in range(i):
            b = linhas[j]
            na, nb = a["campos"]["nome"]["valor"], b["campos"]["nome"]["valor"]
            if a["distinta"] or b["distinta"] or (a["item"] and b["item"]) or not na or not nb:
                continue
            if texto(na) != texto(nb):
                continue
            outra_foto = tipo in TIPOS_SOBREPOSTOS and not set(a["fontes"]) & set(b["fontes"])
            if outra_foto or a["campos"]["valor_total"]["valor"] == b["campos"]["valor_total"]["valor"]:
                pais[raiz(i)] = raiz(j)
    grupos: dict = {}
    for i, l in enumerate(linhas):
        grupos.setdefault(raiz(i), []).append(l)
    return [g for g in grupos.values() if len(g) > 1]


def saida_item(l: dict) -> dict:
    """Quantidade so vale com unidade, e unitario so vale com quantidade (contrato dos itens)."""
    c = l["campos"]
    qtd = c["quantidade"]["valor"] if c["unidade"]["valor"] else None
    unit = c["valor_unitario"]["valor"] if qtd is not None else None
    return {
        "id": l["id"], "origem": l["origem"], "trecho": l["trecho"],
        "nome": c["nome"]["valor"], "produto": l["produto"],
        "quantidade": str(qtd) if qtd is not None else None,
        "unidade": c["unidade"]["valor"],
        "valor_unitario": str(unit) if unit is not None else None,
        "valor_total": dinheiro(l["liquido"]),
        "desconto_aplicado": dinheiro(c["desconto"]["valor"]) if "desconto" in l["conferencias"] else None,
        "conferencias": l["conferencias"],
        "situacoes": {k: v["situacao"] for k, v in c.items()},
    }


def montar_csv(itens: list[dict], cabecalho: dict, nota: str | None) -> str:
    """Linhas do AAAA-MM-itens.csv, para ninguem redigitar valor depois do casamento."""
    destino = io.StringIO()
    escritor = csv.writer(destino, delimiter=";", lineterminator="\n")
    for i in itens:
        unit = i["valor_unitario"]
        if unit is not None and Decimal(unit) == Decimal(dinheiro(Decimal(unit))):
            unit = dinheiro(Decimal(unit))
        numericos = [(v or "").replace(".", ",") for v in (i["quantidade"], unit, i["valor_total"])]
        linha = [cabecalho["data"], cabecalho["mercado"], i["produto"],
                 numericos[0], i["unidade"] or "", numericos[1], numericos[2]]
        escritor.writerow(linha + ([nota] if nota else []))
    return destino.getvalue()


def ler_linhas(dados: dict) -> list[dict]:
    brutas = dados.get("linhas")
    if not isinstance(brutas, list) or not brutas:
        raise ErroDeEntrada("extracao: `linhas` precisa ser uma lista com ao menos uma linha")
    linhas, posicoes = [], set()
    for n, b in enumerate(brutas, 1):
        ident = f"L{n}"
        if not isinstance(b, dict):
            raise ErroDeEntrada(f"{ident}: cada linha precisa ser um objeto")
        for chave in ("fonte", "posicao", "trecho"):
            if not isinstance(b.get(chave), str) or not b[chave].strip():
                raise ErroDeEntrada(f"{ident}: `{chave}` vazio. Sem a origem nao ha como conferir a linha")
        for chave in ("item", "produto"):
            if b.get(chave) is not None and not isinstance(b[chave], str):
                raise ErroDeEntrada(f"{ident}: `{chave}` precisa ser texto")
        if not isinstance(b.get("distinta", False), bool):
            raise ErroDeEntrada(f"{ident}: `distinta` precisa ser true ou false")
        estranhas = set(b) - set(CAMPOS) - {"fonte", "posicao", "trecho", "item", "produto", "distinta"}
        if estranhas:
            raise ErroDeEntrada(f"{ident}: chave desconhecida: {', '.join(sorted(estranhas))}")
        fonte, posicao = texto(b["fonte"]), texto(b["posicao"])
        if (fonte, posicao) in posicoes:
            raise ErroDeEntrada(f"{ident}: {fonte}, {posicao} ja foi usada por outra linha. A mesma linha "
                                f"do cupom entra uma vez so")
        posicoes.add((fonte, posicao))
        linhas.append({
            "id": ident, "fontes": [fonte], "origem": f"{b['fonte'].strip()}, {b['posicao'].strip()}",
            "trecho": b["trecho"].strip(), "item": (b.get("item") or "").strip().lstrip("0") or None,
            "produto": (b.get("produto") or "").strip() or None, "distinta": b.get("distinta", False),
            "campos": {c: ler_campo(b, c, ident, opcional=c == "desconto") for c in CAMPOS},
        })
    return linhas


def analisar(dados: dict, nota: str | None = None, sem_nota: bool = False) -> dict:
    if not isinstance(dados, dict) or dados.get("tipo") not in TIPOS:
        raise ErroDeEntrada(f"extracao: `tipo` precisa ser um de {', '.join(sorted(TIPOS))}")
    aceito = dados.get("total_divergente_aceito", False)
    if not isinstance(aceito, bool):
        raise ErroDeEntrada("extracao: `total_divergente_aceito` precisa ser true ou false")
    tipo, avisos, duvidas = dados["tipo"], [], {}
    topo = {c: ler_campo(dados, c, "nota", opcional=c == "desconto_da_nota")
            for c in ("mercado", "data", "total_da_nota", "desconto_da_nota")}

    def duvidar(chave, ids, detalhe):
        duvidas.setdefault(chave, []).append({"linhas": ids, "detalhe": detalhe})

    for c in ("mercado", "data"):
        if topo[c]["situacao"] not in LIDOS:
            duvidar("cabecalho", [], f"{c}: {detalhar(topo[c])}")

    linhas = ler_linhas(dados)
    conferir_trechos(linhas, tipo, avisos)
    linhas = fundir(linhas)
    pendentes = set()
    for l in linhas:
        for chave, detalhe in avaliar(l, avisos):
            pendentes.add(l["id"])
            duvidar(chave, l["ids"], detalhe)

    total = topo["total_da_nota"]["valor"]
    somar = lambda ls: sum((l["liquido"] for l in ls), Decimal(0))
    fecha = total is not None and not pendentes and somar(linhas) == total
    grupos = repetidas(linhas, tipo)
    for grupo in grupos:
        ids = [i for l in grupo for i in l["ids"]]
        if fecha:
            # O total impresso e evidencia independente: linha contada a mais passaria dele.
            avisos.append(f"{', '.join(ids)}: linhas parecidas mantidas, porque o total impresso fecha com todas")
        else:
            repetiu = {l["id"] for g in grupos for l in g[1:]}
            sem_repetir = [l for l in linhas if l["id"] not in repetiu]
            dica = ""
            if total is not None and not pendentes - {l["id"] for g in grupos for l in g} \
                    and all(l["liquido"] is not None for l in sem_repetir) and somar(sem_repetir) == total:
                dica = "; contando uma vez cada, a soma da o total impresso"
            duvidar("repeticao", ids, " / ".join(f"{l['id']} ({l['origem']})" for l in grupo) + dica)
    if not fecha:
        pendentes |= {l["id"] for g in grupos for l in g}

    prontos = [l for l in linhas if l["id"] not in pendentes]
    soma, geral = somar(prontos), topo["desconto_da_nota"]
    # A soma bater nao resolve o desconto geral: o total lido pode ser o de antes dele, e o livro ficaria
    # com mais do que foi pago. So os itens, ou o usuario confirmando o total, encerram a pergunta.
    ilegivel = geral["situacao"] in ("ilegivel", "divergente")
    sem_destino = ilegivel or bool(geral["valor"]) and not desconto_nas_linhas(prontos, geral["valor"], avisos)
    conferencia = {
        "total_da_nota": dinheiro(total) if total is not None else None,
        "soma_dos_prontos": dinheiro(soma),
        "diferenca": dinheiro(soma - total) if total is not None else None,
        "estado": "nao_conferido" if total is None else "parcial" if pendentes
                  else "confere" if soma == total else "diverge",
    }
    if total is None:
        avisos.append(f"total da nota {topo['total_da_nota']['situacao']}: linha faltando, sobrando ou "
                      f"repetida nao aparece na soma")
    if ilegivel:
        avisos.append(f"desconto geral da nota: {detalhar(geral)}")
    fechou = conferencia["estado"] == "confere" and topo["total_da_nota"]["situacao"] == "confirmado"
    if conferencia["estado"] == "diverge" or sem_destino and not fechou:
        detalhe = f"itens {dinheiro(soma)}, valor pago {conferencia['total_da_nota'] or 'nao lido'}"
        if sem_destino:
            detalhe += (f", desconto geral {'ilegivel' if ilegivel else dinheiro(geral['valor'])} "
                        f"ainda sem distribuicao entre os itens")
        if aceito:
            avisos.append(f"diferenca aceita pelo usuario: {detalhe}")
        elif not pendentes:
            duvidar("desconto_geral" if conferencia["estado"] == "confere" else "total_da_nota", [], detalhe)

    itens = [saida_item(l) for l in prontos]
    for i in itens:
        if i["quantidade"] is None or i["valor_unitario"] is None:
            avisos.append(f"{i['id']}: sem quantidade ou unitario confiavel, segue com o total e fica fora "
                          f"das comparacoes de preco")

    resultado = {
        "estado": "com_duvidas" if duvidas else "pronto_para_revisao",
        "mercado": topo["mercado"]["valor"], "data": topo["data"]["valor"],
        "itens_prontos": itens,
        "itens_pendentes": [
            {"id": l["id"], "origem": l["origem"], "trecho": l["trecho"],
             "situacoes": {k: detalhar(v) for k, v in l["campos"].items()}}
            for l in linhas if l["id"] in pendentes
        ],
        "duvidas": [{"tipo": t, "pergunta": PERGUNTAS[t], "casos": duvidas[t]} for t in PERGUNTAS if t in duvidas],
        "avisos": avisos,
        "conferencia_do_total": conferencia,
        "conferencia_humana": "Compare no cupom o nome e o valor de cada linha. O codigo confere a "
                              "transcricao, nao a imagem: precos trocados ja na transcricao, unidade "
                              "e nomes mal lidos passam sem aviso.",
    }
    if nota or sem_nota:
        if nota:
            formato = FORMATO_NOTA.match(nota)
            if not formato or (resultado["data"] and formato.group(1) != resultado["data"]):
                raise ErroDeEntrada(f"--nota {nota!r}: use AAAA-MM-DD-N com a data da compra")
        faltam = [i["id"] for i in itens if not i["produto"]]
        resultado["linhas_csv"] = None
        if duvidas:
            resultado["linhas_csv_motivo"] = "ha duvidas abertas que alteram o lancamento"
        elif faltam:
            resultado["linhas_csv_motivo"] = f"sem `produto` do catalogo em {', '.join(faltam)}"
        else:
            resultado["linhas_csv"] = montar_csv(itens, resultado, nota)
    return resultado


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--extracao", required=True, help="JSON da extracao, ou - para stdin")
    grupo = p.add_mutually_exclusive_group()
    grupo.add_argument("--nota", help="AAAA-MM-DD-N; devolve as linhas do CSV de itens")
    grupo.add_argument("--sem-nota", action="store_true",
                       help="devolve as linhas do CSV no formato anterior, sem a coluna `nota`")
    args = p.parse_args(argv)
    try:
        try:
            bruto = sys.stdin.read() if args.extracao == "-" else Path(args.extracao).read_text(encoding="utf-8-sig")
            dados = json.loads(bruto)
        except (OSError, ValueError) as e:
            raise ErroDeEntrada(f"extracao: nao consegui ler o JSON ({e})") from e
        resultado = analisar(dados, args.nota, args.sem_nota)
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1
    json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
