"""Leitura dos CSVs do hestia. Contratos definidos nas skills `orcamento` e `investimentos`.

Usa o modulo `csv` da stdlib de proposito, e nao `split(";")`: os campos de texto
(`descricao`, `observacao`) podem conter ponto e virgula, e o parser ingenuo quebraria calado,
deslocando as colunas e produzindo numero errado com cara de numero certo. E o modo de falha
mais perigoso que existe aqui, porque nada reclama.

Os scripts nao acessam o Google Drive: quem busca o arquivo e o conector, e o caminho chega
como argumento (ou `-` para stdin). Isso mantem a regra da skill — "ela nao le nem escreve
arquivos sozinha" — e deixa a funcao pura, que e o que golden test consegue congelar.
"""

from __future__ import annotations

import csv
import io
from collections import Counter, defaultdict
from datetime import date
import re
import sys
import unicodedata
from pathlib import Path

from brl import ErroDeEntrada, brl

# Aporte e TRANSFERENCIA para o proprio patrimonio, nao gasto (decisao do dono, achado HES-05),
# e resgate e a transferencia de volta, nao renda (decisao do dono seguinte, simetrica). A skill
# `investimentos` lanca o espelho do aporte no livro como `despesa` nesta categoria e o do resgate
# como `receita`; os scripts tiram o aporte das despesas e o resgate das receitas e mostram os
# dois em separado ("investido no mes", "resgatado no mes"). Sem a simetria, aporte e resgate no
# mesmo mes (rebalanceamento) contavam o mesmo dinheiro duas vezes como poupanca.
CATEGORIA_APORTE = "Investimentos"


def _normalizar(texto: str) -> str:
    """Sem acento, sem caixa e sem espaco nas pontas: a mesma comparacao que a skill `orcamento`
    usa ao deduplicar categoria. "INVESTIMENTOS" digitado no Drive continua sendo aporte."""
    decomposto = unicodedata.normalize("NFD", texto)
    return "".join(c for c in decomposto if not unicodedata.combining(c)).strip().casefold()


def _na_categoria_de_investimentos(categoria: str | None) -> bool:
    return _normalizar(categoria or "") == _normalizar(CATEGORIA_APORTE)


def eh_aporte(tipo: str, categoria: str | None) -> bool:
    """Linha de despesa na categoria de investimentos: espelho de aporte."""
    return tipo == "despesa" and _na_categoria_de_investimentos(categoria)


def eh_resgate(tipo: str, categoria: str | None) -> bool:
    """Linha de receita na categoria de investimentos: espelho de resgate. Mesmo criterio de
    categoria do `eh_aporte`, para que as duas pontas da transferencia nunca discordem."""
    return tipo == "receita" and _na_categoria_de_investimentos(categoria)


def grafias_de_despesa(linhas):
    """A grafia mais frequente representa a categoria. Empate usa a primeira lida."""
    grupos = defaultdict(Counter)
    for linha in linhas:
        tipo = linha.get("tipo", "despesa").lower()
        nome = linha.get("categoria")
        if nome and tipo == "despesa" and not eh_aporte(tipo, nome):
            grupos[_normalizar(nome)][nome] += 1
    nomes, avisos = {}, []
    for contagem in grupos.values():
        rotulo = contagem.most_common(1)[0][0]
        nomes.update(dict.fromkeys(contagem, rotulo))
        if len(contagem) > 1:
            avisos.append({"categoria": rotulo, "grafias_fundidas": sorted(contagem)})
    return nomes, avisos


def indexar_produtos(linhas):
    """O nome canônico tem precedência. Um apelido ambíguo exige corrigir o catálogo."""
    produtos, apelidos = {}, {}
    for item in linhas:
        chave = item["produto"].casefold()
        if not chave or chave in produtos:
            raise ErroDeEntrada(f"produtos.csv: produto vazio ou repetido: {item['produto']!r}")
        produtos[chave] = item
    for item in produtos.values():
        for nome in item.get("apelidos", "").split("|"):
            chave = nome.strip().casefold()
            if not chave or chave in produtos:
                continue
            if apelidos.setdefault(chave, item) is not item:
                raise ErroDeEntrada(f"produtos.csv: apelido ambiguo: {nome!r}")
    return {**produtos, **apelidos}


def conferencia_proventos(linhas: list[dict]) -> dict | None:
    """Sinaliza ambiguidade textual, sem inferir classificação ou alterar lançamentos."""
    suspeitos = []
    termos = r"\b(?:dividendos?|proventos?|jcp|cupom|cupons|rendimentos?|juros sobre (?:o )?capital(?: proprio)?)\b"
    for indice, linha in enumerate(linhas, 1):
        tipo = linha.get("tipo", "despesa").strip().lower()
        if eh_resgate(tipo, linha.get("categoria")) and re.search(termos, _normalizar(linha.get("descricao") or "")):
            suspeitos.append({
                "indice_na_entrada": indice, "data": linha.get("data"),
                "mes": linha.get("_mes") or (linha.get("data") or "")[:7],
                "descricao": linha.get("descricao"), "categoria": linha.get("categoria"),
                "valor": linha.get("valor"),
            })
    if not suspeitos:
        return None
    return {
        "estado": "classificacao_pendente", "totais_provisorios": True,
        "lancamentos": suspeitos,
        "motivo": "Receita em Investimentos menciona possível provento; a categoria atual a soma como resgate. A descrição não prova a classificação.",
        "acao": "Antes de apresentar resumo ou comparação como conferidos, pedir ao dono a classificação: resgate permanece transferência; provento recebido é renda em outra categoria. Não alterar lançamentos automaticamente. Recalcular após correção autorizada.",
    }


def iso(texto: str, campo: str) -> date:
    try:
        d = date.fromisoformat(texto)
        if d.isoformat() == texto:
            return d
    except ValueError:
        pass
    raise ErroDeEntrada(f"{campo}: {texto!r} nao esta em AAAA-MM-DD ou nao existe (mes fora de 01-12 ou dia/formato invalido)")


def ler_csv(caminho: str, obrigatorias: list[str], rotulo: str, *, permitir_vazio=False, lancamentos=False) -> list[dict]:
    """Le CSV `;`-separado com cabecalho e devolve lista de dicts.

    Cobra as colunas obrigatorias pelo NOME, nao pela posicao: arquivo com coluna a mais (ou em
    outra ordem) continua valendo, arquivo sem coluna essencial para na hora com mensagem que
    diz o que faltou. Silenciar isso e como o `tipo` do livro sumiu na 0.2.0 sem ninguem ver.
    """
    if caminho == "-":
        texto = sys.stdin.read()
    else:
        p = Path(caminho)
        if not p.is_file():
            raise ErroDeEntrada(f"{rotulo}: arquivo nao encontrado em {caminho}")
        texto = p.read_text(encoding="utf-8-sig")

    if not texto.strip():
        raise ErroDeEntrada(f"{rotulo}: arquivo vazio")

    leitor = csv.DictReader(io.StringIO(texto.lstrip("\ufeff")), delimiter=";", strict=True)
    linhas = []
    try:
        campos = [c.strip() for c in leitor.fieldnames or []]
        if lancamentos:
            campos = [c.casefold() for c in campos]
        if not all(campos) or len(set(campos)) != len(campos):
            raise ErroDeEntrada(f"{rotulo}: coluna vazia ou duplicada")
        leitor.fieldnames = campos
        faltando = [c for c in obrigatorias if c not in campos]
        if faltando:
            raise ErroDeEntrada(f"{rotulo}: faltam as colunas {', '.join(faltando)}. Achei: {', '.join(campos)}")
        # Livros antigos admitem somente as colunas do layout anterior. Uma coluna
        # desconhecida pode ser o tipo renomeado, inclusive com receitas.
        if lancamentos and "tipo" not in campos and set(campos) - {"data", "categoria", "descricao", "valor", "metodo"}:
            raise ErroDeEntrada(f"{rotulo}: coluna tipo ausente e cabecalho diferente do legado")
        for bruta in leitor:
            onde = f"{rotulo}, linha {leitor.line_num}"
            if None in bruta or None in bruta.values():
                raise ErroDeEntrada(f"{onde}: quantidade de campos diferente do cabecalho")
            linha = {k: v.strip() for k, v in bruta.items()}
            for campo in ("data", "data_alvo"):
                if campo in obrigatorias:
                    iso(linha[campo], f"{onde}, {campo}")
            if lancamentos:
                if linha.get("tipo", "despesa").lower() not in ("despesa", "receita"):
                    raise ErroDeEntrada(f"{onde}: tipo '{linha['tipo']}' desconhecido, use despesa ou receita")
                valor = brl(linha["valor"], f"{onde}, valor")
                if valor < 0 or valor.as_tuple().exponent < -2:
                    raise ErroDeEntrada(f"{onde}: valor negativo ou com mais de duas casas decimais")
            linhas.append(linha)
    except csv.Error as e:
        raise ErroDeEntrada(f"{rotulo}, linha {leitor.reader.line_num}: CSV invalido: {e}") from e
    if not linhas and not permitir_vazio:
        raise ErroDeEntrada(f"{rotulo}: nenhuma linha de dados (so cabecalho?)")
    return linhas


def casar_recorrencias(linhas, recorrencias, *, aceitar_divergencia=False):
    """Reserva primeiro as coincidencias exatas de valor, inclusive para nomes repetidos."""
    livres = list(linhas)
    pares = [None] * len(recorrencias)
    for exato in ([True, False] if aceitar_divergencia else [True]):
        for i, r in enumerate(recorrencias):
            if pares[i] is not None:
                continue
            nome = r["nome"].casefold()
            if not nome:
                raise ErroDeEntrada("recorrencias.csv: linha sem `nome`")
            for j, l in enumerate(livres):
                if (l.get("tipo", "despesa").lower() == r["tipo"].lower()
                        and l.get("descricao", "").casefold() == nome
                        and (not exato or brl(l["valor"]) == brl(r["valor"]))):
                    pares[i] = livres.pop(j)
                    break
    for r, par in zip(recorrencias, pares):
        possiveis = [] if par else [
            l["descricao"] for l in livres
            if l.get("tipo", "despesa").lower() == r["tipo"].lower()
            and r["nome"].casefold() in l.get("descricao", "").casefold()
        ]
        yield r, par, possiveis


def no_periodo(linhas: list[dict], campo: str, inicio: str | None, fim: str | None) -> list[dict]:
    """Filtra por data em ISO (AAAA-MM-DD). Comparacao de string funciona porque ISO ordena
    lexicograficamente — e evita depender de parse de data para um filtro."""
    if inicio is not None:
        iso(inicio, "--inicio")
    if fim is not None:
        iso(fim, "--fim")
    if inicio and fim and inicio > fim:
        raise ErroDeEntrada("--inicio posterior a --fim")
    def dentro(l):
        d = l.get(campo, "")
        if inicio and d < inicio:
            return False
        if fim and d > fim:
            return False
        return True
    return [l for l in linhas if dentro(l)]
