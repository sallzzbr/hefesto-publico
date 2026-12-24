#!/usr/bin/env python3
"""Detecta texto de SVG que estoura o viewBox nos capitulos de um curso.

Mede a largura real com as metricas das fontes auto-hospedadas em
courses/<curso>/fonts/, de nome <familia>-<peso>.woff2 (Inter para o corpo,
Fraunces para os titulos em serifa, ou a familia que o texto declara), em vez
de estimar por numero de caracteres. Estimativa erra: os diagramas ja foram
cortados duas vezes com contas de guardanapo.

    python scripts/checar_svg_overflow.py courses/curso-exemplo [--arquivo modulo-1/cap.html]
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString
from fontTools.misc.transform import Transform
from fontTools.ttLib import TTFont
from soupsieve import SelectorSyntaxError

# O que muda a medida quando aparece numa regra de <style>; "font" vale pelas três de fonte.
MEDIDA = re.compile(r"(?<![\w-])(font|font-size|font-weight|letter-spacing|text-anchor|transform"
                    r"|text-transform|word-spacing|writing-mode)\s*:")
# Mudam a largura ou a direção do texto sem que o script faça a conta: só o valor neutro passa.
NEUTRO = {"text-transform": ("none",), "word-spacing": ("normal", "0", "0px"),
          "writing-mode": ("horizontal-tb", "lr-tb", "lr")}
FAMILIA = re.compile(r"(?<![\w-])font(?:-family)?\s*:([^;{}]*)")
# Valor decidido por regra de <style>, que o script não calcula. NaN contamina a conta relativa a ele.
DO_STYLE = float("nan")


class FonteAusente(Exception):
    """Falta fonte do curso para medir: é preparo, não defeito do diagrama."""


def carregar_fontes(fonts_dir: Path) -> dict[str, tuple[dict, int]]:
    """Mapeia família-peso, que é o nome do arquivo -> (advance widths por caractere, unitsPerEm)."""
    fontes = {}
    for arquivo in sorted(fonts_dir.glob("*.woff2")):
        if not re.fullmatch(r"[\w-]+-\d+", arquivo.stem):
            continue
        tt = TTFont(arquivo, lazy=True)
        upem = tt["head"].unitsPerEm
        cmap = tt.getBestCmap()
        hmtx = tt["hmtx"]
        larguras = {}
        for code, glyph in cmap.items():
            try:
                larguras[chr(code)] = hmtx[glyph][0]
            except KeyError:
                pass
        fontes[arquivo.stem.lower()] = (larguras, upem)
        tt.close()
    return fontes


def _ha_em(pasta: Path) -> str:
    """Mostra também a fonte cujo nome não serve, como Inter-Regular.woff2: ela está lá, mas não é lida."""
    return f"em {pasta} (há: {', '.join(sorted(f.name for f in pasta.glob('*.woff2'))) or 'nenhuma'})"


def _familia(css: str, fontes) -> str:
    """Família do curso que mede o texto com este font-family."""
    familias = {f.rpartition("-")[0] for f in fontes}
    css = css.lower()
    for nome in css.split(","):
        nome = nome.strip(" '\"").replace(" ", "-")
        if nome in familias:
            return nome
    css = css.replace("sans-serif", "")
    if "serif" in css or "fraunces" in css:
        return "fraunces"
    corpo = sorted(familias - {"fraunces"})
    if "inter" in corpo or not corpo:
        return "inter"
    if len(corpo) > 1:
        raise ValueError(f"o curso não tem Inter: ponha no texto o font-family dele ({', '.join(corpo)})")
    return corpo[0]


def largura(texto: str, fontes, familia: str, peso: float, tamanho: float) -> float:
    nome = _familia(familia, fontes)
    pesos = [int(p) for f, _, p in (fonte.rpartition("-") for fonte in fontes) if f == nome]
    if not pesos:
        raise FonteAusente(f"falta {nome}-<peso>.woff2")
    # Peso ausente: o mais próximo da mesma família e, no empate, o mais pesado, que é o mais largo.
    larguras, upem = fontes[f"{nome}-{min(pesos, key=lambda p: (abs(p - peso), -p))}"]
    fallback = larguras.get("x", upem // 2)
    total = sum(larguras.get(c, fallback) for c in texto)
    return total / upem * tamanho


def _numero(valor, atributo: str, em: float | None = None) -> float:
    texto = str(valor).strip().lower()
    fator = 1
    if texto.endswith("px"):
        texto = texto[:-2]
    elif texto.endswith("pt"):
        texto, fator = texto[:-2], 96 / 72
    elif em is not None and texto.endswith("em"):
        texto, fator = texto[:-2], em
    elif em is not None and atributo == "font-size" and texto.endswith("%"):
        texto, fator = texto[:-1], em / 100
    try:
        n = float(texto) * fator
        if math.isfinite(n):
            return n
    except ValueError:
        pass
    raise ValueError(f"{atributo} não mensurável: {valor!r}")


def _transformar(matriz: Transform, valor: str) -> Transform:
    """Compõe a matriz do elemento à direita da matriz dos seus ancestrais."""
    resto = valor.strip()
    while resto and resto != "none":
        chamada = re.match(r"([a-zA-Z]+)\s*\(([^()]*)\)", resto)
        if not chamada:
            raise ValueError(f"transform não mensurável: {valor!r}")
        op, argumentos = chamada.groups()
        nums = [_numero(n.removesuffix("deg"), "transform") for n in re.split(r"[,\s]+", argumentos.strip())]
        if op == "matrix" and len(nums) == 6:
            matriz = matriz.transform(Transform(*nums))
        elif op in ("translate", "scale") and len(nums) in (1, 2):
            matriz = matriz.translate(*nums) if op == "translate" else matriz.scale(*nums)
        elif op == "rotate" and len(nums) in (1, 3):
            x, y = nums[1:] or (0, 0)
            matriz = matriz.translate(x, y).rotate(math.radians(nums[0])).translate(-x, -y)
        elif op in ("skewX", "skewY") and len(nums) == 1:
            angulo = math.radians(nums[0])
            matriz = matriz.skew(angulo, 0) if op == "skewX" else matriz.skew(0, angulo)
        else:
            raise ValueError(f"transform não mensurável: {valor!r}")
        resto = resto[chamada.end():].lstrip(" ,\n\r\t")
    return matriz


def _peso(valor, herdado: float) -> float:
    texto = str(valor).strip().lower()
    if texto in ("bolder", "lighter"):
        if herdado is DO_STYLE:
            return DO_STYLE
        faixas = ((350, 400), (550, 700), (1001, 900)) if texto == "bolder" else ((550, 100), (750, 400), (1001, 700))
        return next(peso for limite, peso in faixas if herdado < limite)
    return _numero({"normal": 400, "bold": 700}.get(texto, texto), "font-weight")


def _blocos(css: str):
    """(seletor, declarações) de cada regra, inclusive dentro de @media. Impressão não conta."""
    inicio = 0
    while (abre := css.find("{", inicio)) >= 0:
        fim, nivel = abre + 1, 1
        while nivel and fim < len(css):
            nivel += (css[fim] == "{") - (css[fim] == "}")
            fim += 1
        seletor = css[inicio:abre].rpartition(";")[2].strip()
        if not seletor.startswith("@"):
            yield seletor, css[abre + 1:fim]
        elif re.match(r"@(?!media\s+print)(media|supports|layer|container)\b", seletor):
            yield from _blocos(css[abre + 1:fim - 1])
        inicio = fim


def regras_de_style(sopa) -> dict[int, dict]:
    """id do elemento -> o que as regras de <style> da página decidem na medida dele."""
    regras = defaultdict(dict)
    for folha in sopa.find_all("style"):
        css = re.sub(r"/\*.*?\*/|<!--|-->|<!\[CDATA\[|\]\]>", " ", folha.get_text(), flags=re.S)
        for seletor, corpo in _blocos(css):
            decide = dict.fromkeys(MEDIDA.findall(corpo), DO_STYLE)
            if "font" in decide:
                decide |= {"font-size": DO_STYLE, "font-weight": DO_STYLE}
            if familia := FAMILIA.findall(corpo):
                decide["font-family"] = familia[-1]  # basta o nome para escolher a fonte
            for parte in re.split(r",(?![^(\[]*[)\]])", seletor) if decide else ():
                try:
                    alvos = sopa.select(parte)
                except (SelectorSyntaxError, NotImplementedError):
                    continue  # pseudoelemento não é o texto
                for tag in alvos:
                    regras[id(tag)] |= decide
                    if not tag.find_parent("svg"):  # girar o SVG inteiro não muda o que cabe nele
                        regras[id(tag)].pop("transform", None)
    return regras


def _do_style(prop: str) -> ValueError:
    return ValueError(f"{prop} vem de uma regra de <style>, que este check não calcula: ponha no style do elemento")


def _estilo(tag, herdado: dict, regras: dict) -> dict:
    # Como no CSS: o style do elemento vence a regra de <style>, que vence o atributo.
    attrs = {**tag.attrs, **regras.get(id(tag), {})}
    for declaracao in tag.get("style", "").split(";"):
        nome, _, valor = declaracao.partition(":")
        if valor.strip():
            attrs[nome.strip().lower()] = valor.strip().removesuffix("!important").strip()
            if nome.strip().lower() == "font":
                raise ValueError("font abreviado não é medido: use font-size, font-weight e font-family")
    if attrs.get("transform") is DO_STYLE:
        raise _do_style("transform")

    def ler(prop, padrao, converter):
        anterior = herdado.get(prop, padrao)
        valor = attrs.get(prop, anterior)
        return converter(valor, anterior) if prop in attrs and valor is not DO_STYLE else valor

    tamanho = ler("font-size", 14, lambda v, em: _numero(v, "font-size", em))
    return {
        "font-size": tamanho,
        "font-family": ler("font-family", "", lambda v, _: v),
        "font-weight": ler("font-weight", 400, _peso),
        "letter-spacing": ler("letter-spacing", 0,
                              lambda v, _: 0 if v == "normal" else _numero(v, "letter-spacing", tamanho)),
        "text-anchor": ler("text-anchor", "start", lambda v, _: v),
        **{prop: ler(prop, neutros[0], lambda v, _: v.strip().lower()) for prop, neutros in NEUTRO.items()},
        "matriz": _transformar(herdado.get("matriz", Transform()), attrs.get("transform", "")),
    }


def _linha(segmentos, fontes, x, y):
    """O texto direto e seus tspans dividem o cursor e a âncora até nova posição absoluta."""
    inicio = x
    grupos = []
    for txt, estilo, dx, dy in segmentos:
        for prop, valor in estilo.items():
            if valor is DO_STYLE:
                raise _do_style(prop)
            if valor not in NEUTRO.get(prop, (valor,)):
                raise ValueError(f"{prop} não é medido: {valor!r}")
        tamanho, espaco = estilo["font-size"], estilo["letter-spacing"]
        x += dx
        y += dy
        fim = x + largura(txt, fontes, estilo["font-family"], estilo["font-weight"], tamanho) + espaco * len(txt)
        # A âncora é da linha inteira, mas o intervalo de um deslocamento
        # não tem glifos. Um deslocamento negativo pode até sobrepor trechos.
        if not grupos or dx or dy:
            grupos.append([])
        # O espaço depois da última letra conta na âncora, mas não aparece.
        grupos[-1].append((x, fim - espaco, y - tamanho * 0.78, y + tamanho * 0.22, estilo["matriz"], txt))
        x = fim
    ajuste = {"middle": (x - inicio) / 2, "end": x - inicio}.get(segmentos[0][1]["text-anchor"], 0)
    caixas_linha = []
    for grupo in grupos:
        pontos = [m.transformPoint((a - ajuste, b)) for e, d, t, base, m, _ in grupo
                  for a in (e, d) for b in (t, base)]
        xs, ys = zip(*pontos)
        texto = "".join(t for *_, t in grupo)
        caixas_linha.append((min(xs), max(xs), min(ys), max(ys), texto))
    return caixas_linha, x, y


def _so_texto_medido(tag) -> None:
    if tag.get_text(strip=True):
        raise ValueError(f"texto dentro de <{tag.name}> não é medido: use <text> e <tspan>")


def caixas(svg, fontes, regras=None) -> list[tuple[float, float, float, float, str]]:
    """Caixas de texto no espaço do viewBox. A altura é aproximada pela baseline."""
    saida = []
    regras = regras or {}
    fora = {}
    for pai in reversed(list(svg.parents)):
        fora |= regras.get(id(pai), {})
    for tag in svg.find_all(["text", "foreignobject"]):
        if tag.find_parent("svg") is not svg:
            continue
        if tag.name == "foreignobject":
            _so_texto_medido(tag)
            continue
        estilo = fora
        pais = []
        for pai in tag.parents:
            pais.append(pai)
            if pai is svg:
                break
        for pai in reversed(pais):
            estilo = _estilo(pai, estilo, regras)
        x = y = dx = dy = 0
        trechos = []

        def concluir():
            nonlocal x, y
            # Espaço entre tspans posicionados em linhas diferentes é indentação.
            while trechos and not trechos[-1][0].strip():
                trechos.pop()
            if trechos:
                fim, estilo_fim, dx_fim, dy_fim = trechos[-1]
                trechos[-1] = (fim.rstrip(), estilo_fim, dx_fim, dy_fim)
                caixas_linha, x, y = _linha(trechos, fontes, x, y)
                saida.extend(caixas_linha)
                trechos.clear()

        def visitar(no, anterior):
            nonlocal x, y, dx, dy
            atual = _estilo(no, anterior, regras)
            tamanho = atual["font-size"]
            if "textlength" in no.attrs:
                raise ValueError("textLength não é medido: a largura vem do atributo, não da fonte")
            if "x" in no.attrs or "y" in no.attrs:
                concluir()
            if "x" in no.attrs:
                x, dx = _numero(no["x"], "x", tamanho), 0
            if "y" in no.attrs:
                y, dy = _numero(no["y"], "y", tamanho), 0
            dx += _numero(no.get("dx", 0), "dx", tamanho)
            dy += _numero(no.get("dy", 0), "dy", tamanho)
            for filho in no.children:
                if isinstance(filho, Comment):
                    continue
                if isinstance(filho, NavigableString):
                    texto = re.sub(r"\s+", " ", str(filho))
                    if not trechos or trechos[-1][0].endswith(" "):
                        texto = texto.lstrip()
                    if texto:
                        trechos.append((texto, atual, dx, dy))
                        dx = dy = 0
                elif filho.name in ("tspan", "a"):
                    visitar(filho, atual)
                elif filho.name not in ("title", "desc"):
                    _so_texto_medido(filho)
        visitar(tag, estilo)
        concluir()
    return saida


def _limites(svg):
    texto = svg.get("viewbox") or svg.get("viewBox")
    if not texto:
        raise ValueError("SVG sem viewBox")
    campos = re.split(r"[,\s]+", texto.strip())
    if len(campos) != 4:
        raise ValueError("viewBox exige quatro números")
    x, y, w, h = (_numero(v, "viewBox") for v in campos)
    if w <= 0 or h <= 0:
        raise ValueError("viewBox exige largura e altura positivas")
    return x, x + w, y, y + h


def medir_pagina(pagina: Path, fontes, folga: float) -> list[tuple[str, str]]:
    """Problemas dos diagramas da página, como (tipo, descrição)."""
    problemas = []
    sopa = BeautifulSoup(pagina.read_text(encoding="utf-8"), "lxml")
    regras = regras_de_style(sopa) if sopa.svg else {}
    for svg in sopa.find_all("svg"):
        try:
            x0, x1, y0, y1 = _limites(svg)
            bbs = caixas(svg, fontes, regras)
        except ValueError as exc:
            problemas.append(("não medido", str(exc)))
            continue
        for esq, dir_, topo, base, txt in bbs:
            if esq < x0 - 0.5 or dir_ > x1 + 0.5 or topo < y0 - 0.5 or base > y1 + 0.5:
                problemas.append(("estouro", f"{txt[:60]!r} em x={esq:.1f}..{dir_:.1f}, y={topo:.1f}..{base:.1f}, "
                                             f"fora de x={x0:g}..{x1:g}, y={y0:g}..{y1:g}"))
        for i, a in enumerate(bbs):
            for b in bbs[i + 1:]:
                sobrepoe_x = a[0] < b[1] - folga and b[0] < a[1] - folga
                sobrepoe_y = a[2] < b[3] - folga and b[2] < a[3] - folga
                if sobrepoe_x and sobrepoe_y:
                    problemas.append(("colisao", f"{a[4][:34]!r} x {b[4][:34]!r}"))
    return problemas


def checar(curso: Path, folga: float = 1.5) -> int:
    fontes = carregar_fontes(curso / "fonts")
    if not fontes:
        print(f"falta fonte de nome família-peso, como inter-400.woff2, {_ha_em(curso / 'fonts')}", file=sys.stderr)
        return 2

    paginas = sorted(curso.rglob("*.html"))
    if not paginas:
        print(f"Nenhum arquivo HTML em {curso}", file=sys.stderr)
        return 2
    total = Counter()
    for pagina in paginas:
        try:
            problemas = medir_pagina(pagina, fontes, folga)
        except FonteAusente as exc:
            problemas = [("não medido", f"{exc} {_ha_em(curso / 'fonts')}")]
        for tipo, descricao in problemas:
            total[tipo] += 1
            print(f"[{tipo}] {pagina.relative_to(curso)}: {descricao}")

    print(f"\n{total['estouro']} estouro(s) de viewBox, {total['colisao']} colisao(oes) entre textos")
    print(f"{len(paginas)} arquivo(s) analisado(s), {total['não medido']} SVG(s) não medido(s).")
    return 1 if total else 0


def checar_lote(curso: Path, arquivos: list[str], folga: float = 1.5) -> int:
    """Reprova só os capítulos pedidos. Problema no resto do curso sai como aviso."""
    fontes = carregar_fontes(curso / "fonts")
    paginas = {p.relative_to(curso).as_posix(): p for p in sorted(curso.rglob("*.html"))}
    ausentes = sorted(set(arquivos) - set(paginas))
    if ausentes:
        print("capítulo ausente ou fora do curso: " + ", ".join(ausentes), file=sys.stderr)
        return 2
    falhas, avisos = [], []
    for nome, pagina in paginas.items():
        try:
            problemas = medir_pagina(pagina, fontes, folga)
        except FonteAusente as exc:
            # Fonte é preparo do curso: quem escreve o capítulo não tem como resolver.
            if nome in arquivos:
                print(f"{nome}: {exc} {_ha_em(curso / 'fonts')}", file=sys.stderr)
                return 2
            avisos.append({"arquivo": nome, "motivo": f"diagrama não medido: {exc} {_ha_em(curso / 'fonts')}"})
            continue
        if nome in arquivos:
            falhas += [{"arquivo": nome, "resumo": f"{tipo}: {descricao}"} for tipo, descricao in problemas]
        elif problemas:
            avisos.append({"arquivo": nome, "quantidade": len(problemas)})
    print(json.dumps({"arquivosAnalisados": len(set(arquivos)), "falhas": falhas, "avisos": avisos}, ensure_ascii=False))
    return 1 if falhas else 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Detecta texto de SVG que estoura o viewBox ou colide com outro.")
    parser.add_argument("curso", type=Path)
    parser.add_argument("--arquivo", action="append",
                        help="Capítulo relativo ao curso, repetível. Saída em JSON: falhas só nele, o resto em avisos.")
    args = parser.parse_args(argv)
    return checar_lote(args.curso, args.arquivo) if args.arquivo else checar(args.curso)


if __name__ == "__main__":
    raise SystemExit(main())
