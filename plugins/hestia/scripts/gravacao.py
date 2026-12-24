#!/usr/bin/env python3
"""Copia nova de um CSV do hestia com as mudancas confirmadas, e comparacao entre duas copias.

O conector do Drive nao edita nem acrescenta linha: cria arquivo novo e manda o antigo para a
lixeira. Toda gravacao regrava o arquivo inteiro, e a copia escrita a mao pelo modelo pode perder
linha, deslocar coluna ou levar o `312.40` do JSON, que a planilha le como 31.240.

`montar` parte do arquivo baixado e cria a copia em disco. Linha que nao muda passa byte a byte. As
mudancas vem por nome de coluna, num JSON escrito para isso ou na propria saida dos outros scripts.
O que volta em `conferir` pede pergunta antes do ok: pode ser dinheiro que ja esta no arquivo, ou em outro
JSON do mesmo pedido.
`comparar` diz se duas copias tem o mesmo conteudo: antes de gravar (alguem mexeu no arquivo?) e
depois (chegou inteiro?).

E o unico script do plugin que escreve, e so o arquivo de `--saida`, que nao pode existir. Quem baixa,
cria no Drive e manda para a lixeira e o fluxo da skill, depois do ok do usuario.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass
from decimal import Decimal
from itertools import combinations, islice
from pathlib import Path

from brl import ErroDeEntrada, arredondar, brl, centavos_exatos, dinheiro, quantidade
from dados import (APORTE, CONTRATOS, OPERACOES, RESGATE, _normalizar, blocos, chave_de_ativo, conferir_cabecalho,
                   eh_aporte, eh_resgate, indexar_produtos, iso, ler_csv, ler_texto, mesmo_dinheiro, registros, utf8)
from nota import FORMATO_NOTA

DATAS = {"data", "vencimento", "atualizado_em", "data_alvo", "criada_em"}
DINHEIRO = {"valor", "valor_total", "saldo", "valor_alvo", "aporte_mensal_planejado"}
NUMEROS = {"quantidade", "valor_unitario"}  # tem tres casas: ali ponto sozinho e decimal, nunca milhar
INTEIROS = {"dia": range(1, 32), "parcelas_restantes": range(0, 1000)}
OPCOES = {
    ("livro", "tipo"): ("despesa", "receita"),
    ("recorrencias", "tipo"): ("despesa", "receita"),
    ("itens", "unidade"): ("kg", "g", "l", "ml", "un"),
    ("produtos", "unidade_base"): ("kg", "l", "un"),
    ("carteira", "classe"): ("renda-fixa", "bolsa", "fundo"),
    ("movimentos", "operacao"): tuple(sorted(OPERACOES)),
    ("snapshots", "inclui_movimentos_do_dia"): ("sim", "nao"),
}
# As regras que os leitores cobram de cada arquivo. A copia tem de passar nelas inteira.
LEITURA = {
    "livro": {"lancamentos": True}, "recorrencias": {"lancamentos": True},
    "carteira": {"sem_negativo": ("saldo",)}, "snapshots": {"sem_negativo": ("saldo",)},
    "movimentos": {"sem_negativo": ("valor",)}, "metas": {"sem_negativo": ("valor_alvo", "aporte_mensal_planejado")},
}
# (campos obrigatorios, campos aceitos) de cada item do pedido. Em `acrescentar` sao as colunas do arquivo.
CAMPOS_DO_PEDIDO = {
    "trocar": ({"de", "para"}, {"de", "para", "todas"}), "remover": ({"de"}, {"de", "todas"}),
    "estornar": ({"de", "valor"}, {"de", "valor"}),
}
FATURA = re.compile(r"\bfatura\b")
CARTAO = re.compile(r"\bcartao\b")
ESTORNO = re.compile(r"\b(?:estorn|reembols|devoluc|devolv)")


@dataclass
class Linha:
    bruto: str           # como esta no arquivo, com o fim de linha
    valores: dict | None  # None na linha em branco, que passa como esta
    mudou: bool = False

    @property
    def texto(self) -> str:
        return self.bruto.rstrip("\r\n")


def fim_de_linha(texto: str) -> str:
    return texto[len(texto.rstrip("\r\n")):]


def serializar(valores, fim: str) -> str:
    destino = io.StringIO()
    csv.writer(destino, delimiter=";", lineterminator="\r\n").writerow(valores)
    return destino.getvalue()[:-2] + fim


def numero(coluna: str, bruto, campo: str) -> Decimal:
    if isinstance(bruto, (int, Decimal)):
        return Decimal(bruto)
    if coluna in DINHEIRO or coluna == "valor_unitario" and "," in bruto:
        return brl(bruto, campo)
    return quantidade(bruto, campo)


def para_csv(nome: str, coluna: str, bruto, onde: str) -> str:
    """O valor na forma do contrato. Vazio passa aqui: quem cobra preenchimento sabe se a coluna pode."""
    campo = f"{onde}, {coluna}"
    if isinstance(bruto, (dict, list, bool)):
        raise ErroDeEntrada(f"{campo}: precisa ser texto ou numero")
    texto = "" if bruto is None else str(bruto).strip()
    if not texto:
        return ""
    if coluna in DATAS:
        iso(texto, campo)
    elif coluna in DINHEIRO | NUMEROS:
        bruto = bruto if isinstance(bruto, (int, Decimal)) else texto
        valor = numero(coluna, bruto, campo)
        if valor < 0:
            raise ErroDeEntrada(f"{campo}: {texto!r} e negativo. O sentido do dinheiro vem de `tipo` ou `operacao`")
        if coluna in DINHEIRO:
            valor = centavos_exatos(bruto, campo, "faria a soma das linhas gravadas divergir do valor de origem")
        if coluna != "quantidade" and valor == arredondar(valor):
            valor = dinheiro(valor)
        return str(valor).replace(".", ",")
    elif coluna in INTEIROS:
        if not (texto.isascii() and texto.isdigit() and int(texto) in INTEIROS[coluna]):
            aceita = INTEIROS[coluna]
            raise ErroDeEntrada(f"{campo}: {texto!r} precisa ser um numero inteiro de {aceita[0]} a {aceita[-1]}")
        return str(int(texto))
    elif (nome, coluna) in OPCOES:
        texto = _normalizar(texto)
        if texto not in OPCOES[nome, coluna]:
            raise ErroDeEntrada(f"{campo}: {texto!r} fora do contrato. Use {', '.join(OPCOES[nome, coluna])}")
    return texto


def comparavel(coluna: str, valor):
    """180.00, 180,00 e R$ 180 sao o mesmo valor; caixa, acento e espaco a mais nao fazem outro texto."""
    if coluna in DINHEIRO | NUMEROS:
        try:
            return numero(coluna, valor.strip() if isinstance(valor, str) else valor, coluna)
        except (ErroDeEntrada, TypeError):
            pass
    return chave_de_ativo("" if valor is None else str(valor))


# --- pedido ---------------------------------------------------------------------------------------

def linhas_do_csv(texto: str, nome: str) -> list[dict]:
    contrato, linhas = CONTRATOS[nome], []
    for n, _, valores in registros(texto, "acrescentar"):
        colunas = next((c for c in (contrato.colunas, contrato.colunas_antigas) if len(c) == len(valores)), None)
        if colunas:
            linhas.append(dict(zip(colunas, valores)))
        elif valores:
            raise ErroDeEntrada(f"acrescentar, linha {n}: {len(valores)} campos; {nome} tem {len(contrato.colunas)}")
    return linhas


def pedido(**partes) -> dict:
    return {"acrescentar": [], "trocar": [], "remover": [], "estornar": [], "completar_nota": False, **partes}


def ler_pedido(caminhos: list[str], nome: str) -> dict:
    """Junta os JSONs. A saida de `extracao.py`, `nota.py` e de quem devolve `mudancas` entra como veio."""
    junto, lidos, em_cada = pedido(), [], []
    for caminho in caminhos:
        onde = "mudancas" if caminho == "-" else f"mudancas {caminho}"
        try:
            bruto = sys.stdin.read() if caminho == "-" else Path(caminho).read_text(encoding="utf-8-sig")
            lido = json.loads(bruto, parse_float=Decimal)
        except (OSError, ValueError) as e:
            raise ErroDeEntrada(f"{onde}: nao consegui ler o JSON ({e})") from e
        if isinstance(lido, dict) and isinstance(lido.get("mudancas"), dict):
            if nome not in lido["mudancas"]:
                raise ErroDeEntrada(f"{onde}: nada para {nome}. Ha para: {', '.join(lido['mudancas']) or 'nenhum'}")
            lido = lido["mudancas"][nome]
        if not isinstance(lido, dict):
            raise ErroDeEntrada(f"{onde}: precisa ser um objeto JSON")
        for chave, dono in (("linhas_csv", "itens"), ("lancamento_proposto", "livro")):
            if chave not in lido:
                continue
            if nome != dono:
                raise ErroDeEntrada(f"{onde}: `{chave}` e do contrato {dono}, e nao de {nome}")
            if not lido[chave]:
                raise ErroDeEntrada(f"{onde}: `{chave}` vazio. Ha duvida pendente no script que gerou esta saida")
            lido = {"acrescentar": lido[chave] if isinstance(lido[chave], str) else lido[chave].get("linhas")}
        if lido in lidos:
            raise ErroDeEntrada(f"{onde}: a mesma saida veio duas vezes neste pedido. Duas compras iguais vao no mesmo JSON")
        lidos.append(lido)
        for chave, valor in lido.items():
            if chave not in junto:
                raise ErroDeEntrada(f"{onde}: `{chave}` desconhecido. Use {', '.join(junto)}")
            if chave == "completar_nota":
                junto[chave] = valor is True
                continue
            if chave == "acrescentar" and isinstance(valor, str):
                valor = linhas_do_csv(valor, nome)
            if not isinstance(valor, list):
                raise ErroDeEntrada(f"{onde}: `{chave}` precisa ser uma lista")
            for n, item in enumerate(valor, 1):
                if not isinstance(item, dict):
                    raise ErroDeEntrada(f"{onde}: {chave} {n} precisa ser um objeto")
                pede, aceita = CAMPOS_DO_PEDIDO.get(chave, (set(), set(item)))
                if not pede <= set(item) <= aceita:
                    raise ErroDeEntrada(f"{onde}: {chave} {n} pede {' e '.join(sorted(pede))}, e veio com "
                                        f"{', '.join(sorted(item)) or 'nada'}")
            junto[chave] += valor
            if chave == "acrescentar":
                em_cada.append(len(valor))
    return {**junto, "novas_em_cada_json": em_cada}


# --- arquivo --------------------------------------------------------------------------------------

class Arquivo:
    """O CSV em linhas. So a linha mudada e reescrita."""

    def __init__(self, nome: str, bruto: bytes | None):
        self.nome, self.contrato = nome, CONTRATOS[nome]
        self.avisos: list[str] = []
        texto = self.contrato.cabecalho + "\n" if bruto is None else utf8(bruto, nome)
        if not texto.lstrip("\ufeff").strip():
            raise ErroDeEntrada(f"{nome}: arquivo vazio")
        self.bom = "\ufeff" if texto.startswith("\ufeff") else ""
        self.linhas: list[Linha] = []
        self.colunas: list[str] = []
        for n, trecho, valores in registros(texto[len(self.bom):], nome):
            if not self.colunas:
                self.cabecalho = trecho
                self.colunas = conferir_cabecalho(valores, self.contrato.colunas_antigas, nome,
                                                  LEITURA.get(nome, {}).get("lancamentos", False))
                continue
            if valores and len(valores) != len(self.colunas):
                raise ErroDeEntrada(f"{nome}, linha {n}: quantidade de campos diferente do cabecalho")
            self.linhas.append(Linha(trecho, dict(zip(self.colunas, valores)) if valores else None))
        self.fim = fim_de_linha(self.cabecalho) or "\n"
        self.faltam = [c for c in self.contrato.colunas if c not in self.colunas]
        if self.colunas != [c for c in self.contrato.colunas if c in self.colunas]:
            self.avisos.append(f"colunas diferentes do contrato ({';'.join(self.colunas)}): a linha nova segue a "
                               f"ordem do arquivo, e coluna que o contrato nao tem fica vazia nela")
        self.chaves_antes = self.chaves()
        self.meses = {l.valores["data"].strip()[:7] for l in self.com_dados()} if self.contrato.por_mes else set()

    def com_dados(self) -> list[Linha]:
        return [l for l in self.linhas if l.valores is not None]

    def chaves(self) -> Counter:
        if not self.contrato.chave:
            return Counter()
        return Counter(tuple(chave_de_ativo(l.valores[c]) for c in self.contrato.chave) for l in self.com_dados())

    def texto(self) -> str:
        return self.bom + self.cabecalho + "".join(l.bruto for l in self.linhas)

    def migrar(self) -> dict | None:
        if not self.faltam:
            return None
        antes = self.cabecalho.rstrip("\r\n")
        na_ordem = self.colunas == self.contrato.colunas_antigas
        self.colunas = self.contrato.colunas if na_ordem else self.colunas + self.faltam
        self.faltam = []
        self.cabecalho = serializar(self.colunas, self.fim)
        for l in self.com_dados():
            l.valores = {c: l.valores.get(c, self.contrato.novas.get(c)) for c in self.colunas}
            l.bruto = serializar(l.valores.values(), fim_de_linha(l.bruto))
        return {"antes": antes, "depois": self.cabecalho.rstrip("\r\n")}

    def converter(self, campos: dict, onde: str) -> dict:
        """Campos do pedido na forma do CSV. Coluna que o arquivo antigo nao tem so passa com o valor padrao."""
        estranhas = set(campos) - set(self.colunas) - set(self.contrato.colunas)
        if estranhas:
            raise ErroDeEntrada(f"{onde}: coluna desconhecida em {self.nome}: {', '.join(sorted(estranhas))}")
        prontos = {c: para_csv(self.nome, c, v, onde) for c, v in campos.items()}
        vazias = [c for c, v in prontos.items()
                  if not v and c in self.contrato.colunas and c not in (*self.contrato.podem_ficar_vazias, *self.faltam)]
        if vazias:
            raise ErroDeEntrada(f"{onde}: falta {', '.join(vazias)}")
        for c in self.faltam:
            if prontos.pop(c, "") not in ("", self.contrato.novas[c]):
                raise ErroDeEntrada(f"{onde}: o arquivo e do formato anterior, sem a coluna `{c}`. Com o ok do "
                                    f"usuario, rode de novo com --migrar para acrescentar a coluna")
        return prontos

    def achar(self, de, onde: str, todas: bool = False) -> list[Linha]:
        if not isinstance(de, dict) or not de:
            raise ErroDeEntrada(f"{onde}: `de` vazio. Diga os campos que identificam a linha")
        estranhas = set(de) - set(self.colunas) - set(self.contrato.colunas)
        if estranhas:
            raise ErroDeEntrada(f"{onde}: coluna desconhecida em {self.nome}: {', '.join(sorted(estranhas))}")
        alvo = {c: comparavel(c, v) for c, v in de.items()}
        achadas = [l for l in self.com_dados() if not l.mudou and all(
            comparavel(c, l.valores.get(c, self.contrato.novas.get(c))) == v for c, v in alvo.items())]
        if not achadas:
            raise ErroDeEntrada(f"{onde}: nenhuma linha com {', '.join(f'{c}={v}' for c, v in de.items())}")
        if todas:
            return achadas
        diferentes = {tuple(l.valores.values()) for l in achadas}
        if len(diferentes) > 1:
            raise ErroDeEntrada(
                f"{onde}: {len(diferentes)} linhas diferentes casam: {' | '.join(l.texto for l in achadas)}. Acrescente "
                f"campos em `de`, ou `\"todas\": true` se a mudanca vale para todas")
        if len(achadas) > 1:
            self.avisos.append(f"ha {len(achadas)} linhas iguais a esta, e so a ultima muda: {achadas[-1].texto}")
        return achadas[-1:]

    def trocar(self, linha: Linha, para: dict, onde: str) -> dict | None:
        antes = linha.texto
        novos = {**linha.valores, **para}
        if novos == linha.valores:
            self.avisos.append(f"{onde}: a linha ja esta assim: {antes}")
            return None
        conferir_nota(novos, onde)
        linha.valores, linha.mudou = novos, True
        linha.bruto = serializar(novos.values(), fim_de_linha(linha.bruto))
        return {"antes": antes, "depois": linha.texto}

    def remover(self, linha: Linha) -> str:
        self.linhas = [l for l in self.linhas if l is not linha]
        return linha.texto

    def acrescentar(self, campos: dict, onde: str) -> Linha:
        obrigatorias = [c for c in self.contrato.colunas if c not in self.contrato.podem_ficar_vazias and c not in self.faltam]
        valores = self.converter({**dict.fromkeys(obrigatorias), **campos}, onde)
        conferir_nota(valores, onde)
        if self.linhas and not fim_de_linha(self.linhas[-1].bruto):
            self.linhas[-1].bruto += self.fim
        elif not fim_de_linha(self.cabecalho):
            self.cabecalho += self.fim
        completos = {c: valores.get(c, "") for c in self.colunas}
        linha = Linha(serializar(completos.values(), self.fim), completos, True)
        self.linhas.append(linha)
        return linha

    def conferir(self) -> None:
        """O arquivo final passa pelas regras de quem o le, e nao ganha chave repetida nem outro mes."""
        try:
            lidas = ler_texto(self.texto(), self.contrato.colunas_antigas, self.nome, permitir_vazio=True,
                              **LEITURA.get(self.nome, {}))
            if self.nome == "produtos":
                indexar_produtos(lidas)
        except ErroDeEntrada as e:
            raise ErroDeEntrada(f"{e}. Se a linha ja estava no arquivo, corrija com `trocar` neste mesmo pedido") from e
        for chave, vezes in self.chaves().items():
            if vezes > max(1, self.chaves_antes[chave]):
                raise ErroDeEntrada(f"{self.nome}: ja existe linha com {' e '.join(self.contrato.chave)} iguais a "
                                    f"{' e '.join(chave)}. Para mudar a que esta la, use `trocar`")
        if self.contrato.por_mes:
            novos = {l.valores["data"][:7] for l in self.com_dados() if l.mudou}
            if novos - self.meses if self.meses else len(novos) > 1:
                raise ErroDeEntrada(f"{self.nome}: linha de {', '.join(sorted(novos))} no arquivo de "
                                    f"{', '.join(sorted(self.meses)) or 'um mes so'}. Cada mes tem o seu arquivo: grave "
                                    f"primeiro no do mes certo e depois tire deste")


def conferir_nota(valores: dict, onde: str) -> None:
    nota = (valores.get("nota") or "").strip()
    if nota:
        formato = FORMATO_NOTA.match(nota)
        if not formato or formato.group(1) != valores["data"].strip():
            raise ErroDeEntrada(f"{onde}: nota {nota!r} precisa ser AAAA-MM-DD-N, com a data da linha")


# --- o que pede pergunta --------------------------------------------------------------------------

def perguntas_do_livro(novas: list[Linha], outras: list[Linha]) -> list[dict]:
    texto = {id(l.valores): l.texto for l in (*novas, *outras)}
    novas, outras = [l.valores for l in novas], [l.valores for l in outras]
    perguntas, vistas = [], set()

    def tipo(l):
        return l.get("tipo", "despesa").strip().lower()

    def perguntar(bloco, motivo, parecidas=()):
        ineditas = [l for l in parecidas if any((id(n), id(l)) not in vistas for n in bloco)]
        vistas.update((id(n), id(l)) for n in bloco for l in parecidas)
        if ineditas or not parecidas:
            perguntas.append({"linhas": [texto[id(n)] for n in bloco], "motivo": motivo,
                              "parecidas": [texto[id(l)] for l in ineditas]})

    for bloco in blocos(novas):
        iguais = mesmo_dinheiro(outras, tipo(bloco[0]), bloco[0]["data"], {sum(brl(n["valor"]) for n in bloco)})
        if iguais:
            perguntar(bloco, "mesmo valor em dia proximo: pode ser o mesmo dinheiro ja lancado", iguais)
    for n in novas:
        nome = chave_de_ativo(n["descricao"])
        mesmas = [l for l in outras if tipo(l) == tipo(n) and chave_de_ativo(l["descricao"]) == nome]
        if mesmas:
            perguntar([n], "mesma descricao no mes: pode ser a mesma conta, com o valor corrigido", mesmas)
        categoria, descricao = _normalizar(n["categoria"]), _normalizar(n["descricao"])
        if tipo(n) == "despesa" and (FATURA.search(f"{categoria} {descricao}") or CARTAO.search(categoria)):
            perguntar([n], "fatura do cartao: as compras dela ja podem estar lancadas uma a uma")
        if tipo(n) == "receita" and ESTORNO.search(f"{categoria} {descricao}"):
            perguntar([n], "estorno: reduz ou apaga a compra original, e nao entra como receita")
        if eh_aporte(tipo(n), n["categoria"]):
            perguntar([n], "aporte: em qual ativo? Ofereca registrar tambem em movimentos.csv, se ainda nao esta la. So no "
                           "livro, a analise conta este dinheiro como rendimento do ativo")
        if eh_resgate(tipo(n), n["categoria"]):
            perguntar([n], "resgate: de qual ativo? Ofereca registrar tambem em movimentos.csv, se ainda nao esta la. So no "
                           "livro, a analise conta este dinheiro como perda do ativo")
    return perguntas


def compra(l: Linha) -> tuple[str, str, str]:
    """(nota, dia, mercado): a identidade da compra. Sem a coluna `nota`, so dia e mercado."""
    return (l.valores.get("nota") or "").strip(), l.valores["data"].strip(), chave_de_ativo(l.valores["mercado"])


def perguntas_dos_itens(novas: list[Linha], outras: list[Linha]) -> list[dict]:
    def por_compra(linhas):
        grupos = defaultdict(list)
        for l in linhas:
            grupos[compra(l)].append(l)
        return {c: (sum(brl(l.valores["valor_total"]) for l in g if l.valores["valor_total"].strip()), g)
                for c, g in grupos.items()}

    existentes, perguntas = por_compra(outras), []
    for (_, *onde), (total, linhas) in por_compra(novas).items():
        iguais = [f"nota {nota or 'sem identificador'}, R$ {dinheiro(t).replace('.', ',')}"
                  for (nota, *o), (t, _) in existentes.items() if o == onde and t == total]
        if iguais:
            perguntas.append({"linhas": [l.texto for l in linhas],
                              "motivo": "mesmo mercado, dia e total: parece a mesma nota", "parecidas": iguais})
    return perguntas


def perguntas_dos_movimentos(novas: list[Linha], outras: list[Linha]) -> list[dict]:
    def identidade(l):
        return tuple(comparavel(c, l.valores[c]) for c in ("data", "ativo", "operacao", "valor"))
    perguntas = []
    for n in novas:
        iguais = [l.texto for l in outras if identidade(l) == identidade(n)]
        if iguais:
            perguntas.append({"linhas": [n.texto], "motivo": "movimento igual ja registrado", "parecidas": iguais})
    return perguntas


PERGUNTAS = {"livro": perguntas_do_livro, "itens": perguntas_dos_itens, "movimentos": perguntas_dos_movimentos}


def perguntas_do_print(movimentos: list[Linha], snapshots: list[dict]) -> list[dict]:
    """Movimento anotado depois do print do mesmo dia. Print sem horario nao diz de que lado do saldo ele ficou."""
    perguntas = []
    for m in movimentos:
        do_dia = [s for s in snapshots if s["data"].strip() == m.valores["data"]
                  and chave_de_ativo(s["ativo"]) == chave_de_ativo(m.valores["ativo"])]
        if do_dia:
            perguntas.append({
                "linhas": [m.texto], "parecidas": [";".join(s.values()) for s in do_dia],
                "motivo": "ja ha print deste ativo neste dia: o saldo dele trazia este movimento? Grave a resposta no "
                          "snapshot, na coluna inclui_movimentos_do_dia. Sem ela, o rendimento do ativo fica sem calculo",
            })
    return perguntas


def conferir_notas(novas: list[Linha], outras: list[Linha], completar: bool) -> None:
    """Duas compras com o mesmo identificador (ou, sem a coluna, com mercado e dia iguais) viram uma."""
    compras, com_coluna = {compra(l) for l in outras}, any("nota" in l.valores for l in novas)
    usados = {nota for nota, _, _ in compras if nota}
    for l in novas:
        nota, dia, _ = compra(l)
        if completar:
            if compra(l) not in compras:
                raise ErroDeEntrada(f"completar_nota: nao achei no arquivo a nota {nota} de {l.valores['mercado']} em {dia}")
        elif nota in usados:
            raise ErroDeEntrada(f"itens: a nota {nota} ja esta no arquivo, ou em outro JSON deste pedido. Outra compra leva "
                                f"o proximo numero do dia; item que faltou nela entra com `\"completar_nota\": true` no pedido")
        elif not com_coluna and compra(l) in compras:
            raise ErroDeEntrada(f"itens: ja ha compra em {l.valores['mercado']} no dia {dia}. Sem a coluna `nota`, duas compras "
                                f"no mesmo mercado e dia viram uma: rode com --migrar e identifique a nova, ou, se for item que "
                                f"faltou, use `\"completar_nota\": true` no pedido")


# --- subcomandos ----------------------------------------------------------------------------------

def ficha(dados: bytes, linhas: int) -> dict:
    return {"linhas": linhas, "bytes": len(dados), "sha256": hashlib.sha256(dados).hexdigest()}


def montar(nome: str, base: bytes | None, pedido: dict, migrar: bool, snapshots: str | None = None) -> tuple[bytes, dict]:
    if snapshots and nome != "movimentos":
        raise ErroDeEntrada(f"--snapshots so serve ao contrato movimentos, e nao a {nome}")
    arquivo = Arquivo(nome, base)
    ficha_da_base = None if base is None else ficha(base, len(arquivo.com_dados()))
    migrado = arquivo.migrar() if migrar else None
    trocadas, removidas = [], []

    for n, p in enumerate(pedido["trocar"], 1):
        onde = f"trocar {n}"
        if not isinstance(p["para"], dict) or not p["para"]:
            raise ErroDeEntrada(f"{onde}: `para` vazio. Diga o que muda")
        for linha in arquivo.achar(p["de"], onde, p.get("todas") is True):
            trocadas.append(arquivo.trocar(linha, arquivo.converter(p["para"], onde), onde))
    for n, p in enumerate(pedido["estornar"], 1):
        onde = f"estornar {n}"
        if nome != "livro":
            raise ErroDeEntrada(f"{onde}: estorno e do livro do mes, e nao de {nome}")
        linha = arquivo.achar(p["de"], onde)[0]
        if linha.valores.get("tipo", "despesa").strip().lower() != "despesa":
            raise ErroDeEntrada(f"{onde}: a linha nao e uma despesa: {linha.texto}")
        devolvido = brl(para_csv(nome, "valor", p["valor"], onde), onde)
        resta = brl(linha.valores["valor"], onde) - devolvido
        if not devolvido:
            raise ErroDeEntrada(f"{onde}: valor zero")
        if resta < 0:
            raise ErroDeEntrada(f"{onde}: {dinheiro(devolvido)} e maior que a compra: {linha.texto}. Confira se ela esta em "
                                f"mais de uma linha")
        if resta:
            trocadas.append(arquivo.trocar(linha, {"valor": dinheiro(resta).replace(".", ",")}, onde))
        else:
            removidas.append(arquivo.remover(linha))
    for n, p in enumerate(pedido["remover"], 1):
        removidas += [arquivo.remover(l) for l in arquivo.achar(p["de"], f"remover {n}", p.get("todas") is True)]
    outras = arquivo.com_dados()
    novas = [arquivo.acrescentar(campos, f"acrescentar {n}") for n, campos in enumerate(pedido["acrescentar"], 1)]
    trocadas = [t for t in trocadas if t]
    if not (novas or trocadas or removidas or migrado):
        raise ErroDeEntrada(f"nenhuma mudanca para gravar em {nome}{': ' + '; '.join(arquivo.avisos) if trocadas else ''}")

    arquivo.conferir()
    if nome == "itens":
        conferir_notas(novas, outras, pedido["completar_nota"])
    elif pedido["completar_nota"]:
        raise ErroDeEntrada(f"completar_nota e do contrato itens, e nao de {nome}")
    perguntas = []
    if nome in PERGUNTAS and not pedido["completar_nota"]:
        perguntas = PERGUNTAS[nome](novas, outras)
        # O total ditado e a nota dele podem vir no mesmo pedido, cada um num JSON. Dentro de um JSON so nao se compara:
        # duas passagens iguais sao duas.
        restantes = iter(novas)
        partes = [list(islice(restantes, n)) for n in pedido.get("novas_em_cada_json", [])]
        for antes, destas in combinations(partes, 2):
            if nome == "itens":
                conferir_notas(destas, antes, False)
            perguntas += [p for p in PERGUNTAS[nome](destas, antes) if p["parecidas"]]
    fluxos = [l for l in novas if nome == "movimentos" and l.valores["operacao"] in (APORTE, RESGATE)]
    if fluxos and snapshots:
        perguntas += perguntas_do_print(fluxos, ler_csv(snapshots, ["data", "ativo", "saldo"], "snapshots.csv", permitir_vazio=True))
    dados = arquivo.texto().encode()
    return dados, {
        "saida": ficha(dados, len(arquivo.com_dados())), "base": ficha_da_base,
        **({"migrado": migrado} if migrado else {}),
        "acrescentadas": [l.texto for l in novas], "trocadas": trocadas, "removidas": removidas,
        "conferir": perguntas, **({"avisos": arquivo.avisos} if arquivo.avisos else {}),
        **({"nao_conferido": ["--snapshots: nao sei se ha print do ativo no dia do movimento"]} if fluxos and not snapshots else {}),
    }


def ler_bytes(caminho: str, rotulo: str) -> bytes:
    if not Path(caminho).is_file():
        raise ErroDeEntrada(f"{rotulo}: arquivo nao encontrado em {caminho}")
    return Path(caminho).read_bytes()


def comparar(esperado: bytes, relido: bytes) -> dict:
    """BOM, fim de linha, linha em branco e aspas sem necessidade nao mudam o conteudo. O resto muda."""
    lados = []
    for bruto, rotulo in ((esperado, "--esperado"), (relido, "--relido")):
        texto = utf8(bruto, rotulo).lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
        lidos = [(tuple(valores), trecho.rstrip("\n")) for _, trecho, valores in registros(texto, rotulo) if valores]
        if not lidos:
            raise ErroDeEntrada(f"{rotulo}: arquivo vazio")
        lados.append(lidos)
    (cabecalho_a, *a), (cabecalho_b, *b) = lados
    resultado = {"iguais": [v for v, _ in lados[0]] == [v for v, _ in lados[1]],
                 "linhas_esperado": len(a), "linhas_relido": len(b)}
    if resultado["iguais"]:
        return resultado

    def sobra(de, contra):
        faltam, fora = Counter(v for v, _ in contra), []
        for valores, trecho in de:
            if faltam[valores]:
                faltam[valores] -= 1
            else:
                fora.append(trecho)
        return fora

    so_a, so_b = sobra(a, b), sobra(b, a)
    igual = cabecalho_a[0] == cabecalho_b[0]
    return {**resultado, "cabecalho_igual": igual, "so_no_esperado": so_a, "so_no_relido": so_b,
            **({"motivo": "as linhas sao as mesmas, em outra ordem"} if igual and not so_a and not so_b else {})}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    modos = p.add_subparsers(dest="modo", required=True)
    m = modos.add_parser("montar", help="cria a copia nova, com as mudancas")
    m.add_argument("--contrato", required=True, choices=sorted(CONTRATOS), help="qual arquivo do hestia e este")
    origem = m.add_mutually_exclusive_group(required=True)
    origem.add_argument("--atual", help="o CSV que acabou de ser baixado")
    origem.add_argument("--novo", action="store_true", help="o arquivo ainda nao existe: comeca do cabecalho")
    m.add_argument("--mudancas", nargs="+", action="extend", default=[],
                   help="JSON com acrescentar, trocar, remover ou estornar, ou a saida de outro script; - para stdin")
    m.add_argument("--snapshots", help="com --contrato movimentos: snapshots.csv, para achar print do ativo no mesmo dia")
    m.add_argument("--migrar", action="store_true", help="leva o arquivo do formato anterior ao cabecalho atual")
    m.add_argument("--saida", required=True, help="caminho da copia nova; nao pode existir")
    c = modos.add_parser("comparar", help="diz se duas copias tem o mesmo conteudo")
    c.add_argument("--esperado", required=True, help="a copia que deveria estar no Drive")
    c.add_argument("--relido", required=True, help="o que foi baixado de la agora")
    args = p.parse_args(argv)

    try:
        if args.modo == "comparar":
            resultado = comparar(ler_bytes(args.esperado, "--esperado"), ler_bytes(args.relido, "--relido"))
        else:
            base = None if args.novo else ler_bytes(args.atual, "--atual")
            dados, resultado = montar(args.contrato, base, ler_pedido(args.mudancas, args.contrato), args.migrar, args.snapshots)
            try:
                with open(args.saida, "xb") as f:
                    f.write(dados)
            except FileExistsError as e:
                raise ErroDeEntrada(f"--saida: ja existe {args.saida}, e este script nunca grava por cima") from e
            except OSError as e:
                raise ErroDeEntrada(f"--saida: nao consegui criar o arquivo ({e})") from e
            resultado["saida"]["caminho"] = args.saida
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
