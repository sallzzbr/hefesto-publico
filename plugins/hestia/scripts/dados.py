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
from decimal import Decimal
import re
import sys
import unicodedata
from pathlib import Path
from typing import NamedTuple

from brl import ErroDeEntrada, brl

# Aporte e TRANSFERENCIA para o proprio patrimonio, nao gasto (decisao do dono, achado HES-05),
# e resgate e a transferencia de volta, nao renda (decisao do dono seguinte, simetrica). A skill
# `investimentos` lanca o espelho do aporte no livro como `despesa` nesta categoria e o do resgate
# como `receita`; os scripts tiram o aporte das despesas e o resgate das receitas e mostram os
# dois em separado ("investido no mes", "resgatado no mes"). Sem a simetria, aporte e resgate no
# mesmo mes (rebalanceamento) contavam o mesmo dinheiro duas vezes como poupanca.
CATEGORIA_APORTE = "Investimentos"
CATEGORIAS_DE_INVESTIMENTO = {"investimento", "investimentos"}

# Operacoes de `movimentos.csv`. Fora delas a linha nao entra em conta nenhuma, e quem le avisa.
APORTE, RESGATE, PROVENTO = "aporte", "resgate", "provento"
OPERACOES = {APORTE, RESGATE, PROVENTO}


class Contrato(NamedTuple):
    """Um arquivo do hestia: as colunas na ordem em que a linha e gravada."""
    cabecalho: str
    podem_ficar_vazias: tuple[str, ...] = ()
    chave: tuple[str, ...] = ()  # o que identifica a linha: a segunda igual e troca, nao acrescimo
    novas: dict[str, str] = {}   # colunas que o formato anterior nao tem, com o valor da migracao
    por_mes: bool = False        # um arquivo por mes, pela `data` das linhas

    @property
    def colunas(self) -> list[str]:
        return self.cabecalho.split(";")

    @property
    def colunas_antigas(self) -> list[str]:
        return [c for c in self.colunas if c not in self.novas]


# O texto das skills cita estes cabecalhos, e um teste cobra que sejam os mesmos. Com a ordem trocada
# so no texto, a linha nova entraria no livro com valor e metodo invertidos.
CONTRATOS = {
    "livro": Contrato("data;tipo;categoria;descricao;valor;metodo", ("metodo",), novas={"tipo": "despesa"},
                      por_mes=True),
    "recorrencias": Contrato("nome;tipo;categoria;descricao;valor;dia;metodo;parcelas_restantes",
                             ("descricao", "metodo", "parcelas_restantes"), ("nome",)),
    "itens": Contrato("data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota",
                      ("quantidade", "unidade", "valor_unitario"), novas={"nota": ""}, por_mes=True),
    "produtos": Contrato("produto;tipo;marca;categoria;unidade_base;apelidos;conteudo",
                         ("marca", "apelidos", "conteudo"), ("produto",), {"conteudo": ""}),
    "carteira": Contrato("ativo;classe;instituicao;indexador;vencimento;quantidade;saldo;atualizado_em",
                         ("instituicao", "indexador", "vencimento", "quantidade"), ("ativo",)),
    "movimentos": Contrato("data;ativo;operacao;valor;quantidade;observacao", ("quantidade", "observacao")),
    "snapshots": Contrato("data;ativo;saldo;inclui_movimentos_do_dia", ("inclui_movimentos_do_dia",), ("data", "ativo"),
                          {"inclui_movimentos_do_dia": ""}),
    "metas": Contrato("meta;valor_alvo;data_alvo;aporte_mensal_planejado;criada_em;observacao",
                      ("aporte_mensal_planejado", "criada_em", "observacao"), ("meta",)),
}


def _normalizar(texto: str) -> str:
    """Sem acento, sem caixa e sem espaco nas pontas."""
    decomposto = unicodedata.normalize("NFD", texto)
    return "".join(c for c in decomposto if not unicodedata.combining(c)).strip().casefold()


def _na_categoria_de_investimentos(categoria: str | None) -> bool:
    """Aceita tambem o singular, que a skill `orcamento` trata como a mesma categoria: escrito
    "Investimento", o aporte virava gasto e o resgate, renda, sem aviso nenhum."""
    return _normalizar(categoria or "") in CATEGORIAS_DE_INVESTIMENTO


def eh_aporte(tipo: str, categoria: str | None) -> bool:
    """Linha de despesa na categoria de investimentos: espelho de aporte."""
    return tipo == "despesa" and _na_categoria_de_investimentos(categoria)


def eh_resgate(tipo: str, categoria: str | None) -> bool:
    """Linha de receita na categoria de investimentos: espelho de resgate. Mesmo criterio de
    categoria do `eh_aporte`, para que as duas pontas da transferencia nunca discordem."""
    return tipo == "receita" and _na_categoria_de_investimentos(categoria)


def avisos_operacoes(movimentos: list[dict]) -> dict:
    """`aportes` ou `compra` some da conta. Sem o aviso, a meta de 2028 aparecia em 2031."""
    nomes = {(m.get("operacao") or "").lower() or "(vazia)" for m in movimentos}
    desconhecidas = nomes - OPERACOES
    if not desconhecidas:
        return {}
    return {"avisos": [f"operacao nao reconhecida ignorada: {op}" for op in sorted(desconhecidas)]}


def resposta_do_print(snapshot: dict) -> str:
    """`sim`, `nao` ou vazio, que e "ninguem respondeu": o saldo ja trazia os aportes e resgates do dia?"""
    resposta = _normalizar(snapshot.get("inclui_movimentos_do_dia") or "")
    return resposta if resposta in ("sim", "nao") else ""


def chave_de_ativo(nome: str) -> str:
    """Caixa, acento e espaco a mais nao fazem outro ativo."""
    return " ".join(_normalizar(nome).split())


LIGACOES = {"a", "o", "e", "de", "do", "da", "dos", "das", "em", "no", "na", "para", "com"}


def palavras(texto: str) -> set[str]:
    return set(re.findall(r"\w+", chave_de_ativo(texto))) - LIGACOES


def nome_parecido(a: str, b: str) -> bool:
    """As palavras de um cabem todas no outro: `Aluguel` e `aluguel de julho`. Numero diferente nao cabe."""
    a, b = palavras(a), palavras(b)
    return bool(a and b) and (a <= b or b <= a)


def unir_grafias(carteira, *outros) -> tuple[dict[str, str], dict]:
    """Da a cada ativo uma grafia so: a da carteira ou, sem ela, a mais frequente (empate, a
    primeira lida). Troca o nome nas linhas de `outros` e devolve {chave: nome} e o aviso.

    'TESOURO SELIC' no movimento e 'Tesouro Selic' no snapshot contavam como dois ativos: o aporte
    ficava num e o saldo no outro, e um ganho de 100,00 saia como perda de 1.900,00.
    """
    grafias = defaultdict(Counter)
    for linhas in (carteira, *outros):
        for linha in linhas:
            grafias[chave_de_ativo(linha["ativo"])][linha["ativo"]] += 1
    nomes = {chave: contagem.most_common(1)[0][0] for chave, contagem in grafias.items()}
    nomes.update({chave_de_ativo(linha["ativo"]): linha["ativo"] for linha in carteira})
    for linhas in outros:
        for linha in linhas:
            linha["ativo"] = nomes[chave_de_ativo(linha["ativo"])]
    unidas = [{"ativo": nomes[chave], "grafias": sorted(contagem)}
              for chave, contagem in sorted(grafias.items()) if len(contagem) > 1]
    return nomes, {"grafias_unidas": unidas} if unidas else {}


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


def sem_sinal(texto: str, campo: str) -> Decimal:
    """Valor que o contrato grava sempre positivo.

    Extrato de corretora mostra resgate com sinal de menos. Gravado assim, o `rendimento.py`
    subtraia o resgate no lugar de somar, e um ganho de 100,00 saia como perda de 3.900,00.
    """
    valor = brl(texto, campo)
    if valor < 0:
        raise ErroDeEntrada(
            f"{campo}: {texto!r} e negativo. Grave o valor sem sinal; em movimentos, quem diz o "
            f"sentido do dinheiro e `operacao`")
    return valor


def utf8(bruto: bytes, rotulo: str) -> str:
    try:
        return bruto.decode("utf-8")
    except UnicodeDecodeError as e:
        raise ErroDeEntrada(f"{rotulo}: o arquivo nao esta em UTF-8. Salve de novo como CSV UTF-8") from e


def registros(texto: str, rotulo: str):
    """Cada registro do CSV: (numero da ultima linha, texto exato de onde saiu, campos)."""
    fisicas = io.StringIO(texto, newline="").readlines()
    leitor = csv.reader(fisicas, delimiter=";", strict=True)
    inicio = 0
    try:
        for campos in leitor:
            yield leitor.line_num, "".join(fisicas[inicio:leitor.line_num]), campos
            inicio = leitor.line_num
    except csv.Error as e:
        raise ErroDeEntrada(f"{rotulo}, linha {leitor.line_num}: CSV invalido: {e}") from e


def conferir_cabecalho(campos: list[str], obrigatorias: list[str], rotulo: str, lancamentos: bool) -> list[str]:
    """Cobra as colunas obrigatorias pelo NOME, nao pela posicao: arquivo com coluna a mais (ou em
    outra ordem) continua valendo, arquivo sem coluna essencial para na hora com mensagem que
    diz o que faltou. Silenciar isso e como o `tipo` do livro sumiu na 0.2.0 sem ninguem ver.
    """
    campos = [c.strip() for c in campos]
    if lancamentos:
        campos = [c.casefold() for c in campos]
    if not all(campos) or len(set(campos)) != len(campos):
        raise ErroDeEntrada(f"{rotulo}: coluna vazia ou duplicada")
    faltando = [c for c in obrigatorias if c not in campos]
    if faltando:
        virou = ". Colunas separadas por virgula: o arquivo virou planilha do Google ou foi exportado de uma" \
            if len(campos) == 1 and "," in campos[0] else ""
        raise ErroDeEntrada(f"{rotulo}: faltam as colunas {', '.join(faltando)}. Achei: {', '.join(campos)}{virou}")
    # Livros antigos admitem somente as colunas do layout anterior. Uma coluna
    # desconhecida pode ser o tipo renomeado, inclusive com receitas.
    if lancamentos and "tipo" not in campos and set(campos) - set(CONTRATOS["livro"].colunas_antigas):
        raise ErroDeEntrada(f"{rotulo}: coluna tipo ausente e cabecalho diferente do legado")
    return campos


def ler_texto(texto: str, obrigatorias: list[str], rotulo: str, *, permitir_vazio=False, lancamentos=False,
              sem_negativo: tuple[str, ...] = ()) -> list[dict]:
    """Le CSV `;`-separado com cabecalho e devolve lista de dicts, com as regras de quem usa os dados."""
    texto = texto.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    if not texto.strip():
        raise ErroDeEntrada(f"{rotulo}: arquivo vazio")
    linhas, campos = [], None
    for numero, _, valores in registros(texto, rotulo):
        if campos is None:
            campos = conferir_cabecalho(valores, obrigatorias, rotulo, lancamentos)
            continue
        if not valores:
            continue
        onde = f"{rotulo}, linha {numero}"
        if len(valores) != len(campos):
            raise ErroDeEntrada(f"{onde}: quantidade de campos diferente do cabecalho")
        linha = {k: v.strip() for k, v in zip(campos, valores)}
        for campo in ("data", "data_alvo"):
            if campo in obrigatorias:
                iso(linha[campo], f"{onde}, {campo}")
        if lancamentos:
            if linha.get("tipo", "despesa").lower() not in ("despesa", "receita"):
                raise ErroDeEntrada(f"{onde}: tipo '{linha['tipo']}' desconhecido, use despesa ou receita")
            valor = brl(linha["valor"], f"{onde}, valor")
            if valor < 0 or valor.as_tuple().exponent < -2:
                raise ErroDeEntrada(f"{onde}: valor negativo ou com mais de duas casas decimais")
        for campo in sem_negativo:
            if linha.get(campo):
                sem_sinal(linha[campo], f"{onde}, {campo}")
        linhas.append(linha)
    if not linhas and not permitir_vazio:
        raise ErroDeEntrada(f"{rotulo}: nenhuma linha de dados (so cabecalho?)")
    return linhas


def ler_csv(caminho: str, obrigatorias: list[str], rotulo: str, **regras) -> list[dict]:
    if caminho == "-":
        return ler_texto(sys.stdin.read(), obrigatorias, rotulo, **regras)
    p = Path(caminho)
    if not p.is_file():
        raise ErroDeEntrada(f"{rotulo}: arquivo nao encontrado em {caminho}")
    return ler_texto(utf8(p.read_bytes(), rotulo), obrigatorias, rotulo, **regras)


def ler_por_mes(caminhos: list[str], obrigatorias: list[str], rotulo: str, opcao: str, **regras) -> list[list[dict]]:
    """Le um CSV por mes, cada um com o proprio cabecalho, e recusa o mesmo mes em duas entradas.

    O dono do mes e a POSICAO na lista, e nao o caminho: o erro mais provavel aqui e o mesmo arquivo
    entrar duas vezes, e comparar caminho com caminho da igual e deixa passar exatamente esse caso,
    que dobra o mes inteiro com um total que passa por compra real. Um mes pode se repetir DENTRO de
    um arquivo (meses concatenados), nunca entre duas entradas.
    """
    arquivos, dono = [], {}
    for posicao, caminho in enumerate(caminhos):
        linhas = ler_csv(caminho, obrigatorias, f"{rotulo} {caminho}", **regras)
        for linha in linhas:
            mes = linha["data"][:7]
            antes = dono.setdefault(mes, (posicao, caminho))
            if antes[0] != posicao:
                raise ErroDeEntrada(
                    f"o mes {mes} vem de duas entradas de {opcao} ({antes[1]} e {caminho}). Somar as duas "
                    f"dobraria o mes; escolher uma exigiria adivinhar qual e o arquivo bom."
                )
        arquivos.append(linhas)
    return arquivos


def blocos(linhas: list[dict]) -> list[list[dict]]:
    """Linhas de mesmo tipo, data e descricao juntas (a nota entra com uma por categoria), e cada linha sozinha."""
    grupos = defaultdict(list)
    for l in linhas:
        grupos[l.get("tipo", "despesa").strip().lower(), l["data"].strip(), chave_de_ativo(l.get("descricao", ""))].append(l)
    return [g for g in grupos.values() if len(g) > 1] + [[l] for l in linhas]


def mesmo_dinheiro(linhas: list[dict], tipo: str, dia: str, totais: set[Decimal]) -> list[dict]:
    """Lancamentos que podem ser o mesmo dinheiro: um destes totais, do dia anterior ao seguinte.

    So aponta. Duas passagens de onibus no mesmo dia sao duas passagens, e quem sabe e o usuario.
    """
    achadas = [l for b in blocos(linhas) for l in b
               if b[0].get("tipo", "despesa").strip().lower() == tipo and sum(brl(l["valor"]) for l in b) in totais
               and abs((date.fromisoformat(b[0]["data"].strip()) - date.fromisoformat(dia)).days) <= 1]
    return [l for l in linhas if any(l is a for a in achadas)]


def casar_recorrencias(linhas, recorrencias):
    """Cada conta com o lancamento de mesmo tipo e nome. Com mais de um candidato, casa antes o valor mais proximo."""
    candidatos = []
    for i, r in enumerate(recorrencias):
        nome = chave_de_ativo(r["nome"])
        if not nome:
            raise ErroDeEntrada("recorrencias.csv: linha sem `nome`")
        candidatos += [(abs(brl(l["valor"]) - brl(r["valor"])), i, j) for j, l in enumerate(linhas)
                       if l.get("tipo", "despesa").lower() == r["tipo"].lower()
                       and chave_de_ativo(l.get("descricao", "")) == nome]
    pares, usadas = {}, set()
    for _, i, j in sorted(candidatos):
        if i not in pares and j not in usadas:
            pares[i] = linhas[j]
            usadas.add(j)
    livres = [l for j, l in enumerate(linhas) if j not in usadas]
    for i, r in enumerate(recorrencias):
        par = pares.get(i)
        possiveis = [] if par else [
            l["descricao"] for l in livres
            if l.get("tipo", "despesa").lower() == r["tipo"].lower()
            and chave_de_ativo(r["nome"]) in chave_de_ativo(l.get("descricao", ""))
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
