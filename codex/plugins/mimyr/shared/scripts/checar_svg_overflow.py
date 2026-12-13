#!/usr/bin/env python3
"""Detecta texto de SVG que estoura o viewBox nos capitulos de um curso.

Mede a largura real com as metricas das fontes auto-hospedadas em
courses/<curso>/fonts/ (Inter para o corpo, Fraunces para os titulos em
serifa), em vez de estimar por numero de caracteres. Estimativa erra: os
diagramas ja foram cortados duas vezes com contas de guardanapo.

    python scripts/checar_svg_overflow.py courses/ux-e-tecnologia
"""
from __future__ import annotations

import math
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString
from fontTools.misc.transform import Transform
from fontTools.ttLib import TTFont

# font-weight do <text> -> arquivo da fonte
INTER = {"400": "inter-400", "500": "inter-500", "600": "inter-600", "700": "inter-700"}
FRAUNCES = {"500": "fraunces-500", "600": "fraunces-600", "700": "fraunces-700"}


def carregar_fontes(fonts_dir: Path) -> dict[str, tuple[dict, int]]:
    """Mapeia nome do arquivo -> (advance widths por caractere, unitsPerEm)."""
    fontes = {}
    for arquivo in sorted(fonts_dir.glob("*.woff2")):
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
        fontes[arquivo.stem] = (larguras, upem)
        tt.close()
    return fontes


def largura(texto: str, fontes, familia: str, peso: str, tamanho: float) -> float:
    familia = familia.lower().replace("sans-serif", "")
    tabela = FRAUNCES if "serif" in familia or "fraunces" in familia else INTER
    chave = tabela.get(peso) or tabela[sorted(tabela)[0]]
    if chave not in fontes:  # peso ausente cai no mais proximo disponivel
        chave = sorted(fontes)[0]
    larguras, upem = fontes[chave]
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


def _estilo(tag, herdado: dict) -> dict:
    # A declaração inline prevalece sobre o atributo de apresentação.
    attrs = dict(tag.attrs)
    for declaracao in tag.get("style", "").split(";"):
        nome, _, valor = declaracao.partition(":")
        if valor.strip():
            attrs[nome.strip().lower()] = valor.strip().removesuffix("!important").strip()
    tamanho = herdado.get("font-size", 14)
    return {
        "font-size": _numero(attrs.get("font-size", tamanho), "font-size", tamanho),
        "font-family": attrs.get("font-family", herdado.get("font-family", "")),
        "font-weight": attrs.get("font-weight", herdado.get("font-weight", "400")),
        "text-anchor": attrs.get("text-anchor", herdado.get("text-anchor", "start")),
        "matriz": _transformar(herdado.get("matriz", Transform()), attrs.get("transform", "")),
    }


def _linha(segmentos, fontes, x, y):
    """O texto direto e seus tspans dividem o cursor e a âncora até nova posição absoluta."""
    inicio = x
    grupos = []
    for txt, estilo, dx, dy in segmentos:
        tamanho = estilo["font-size"]
        x += dx
        y += dy
        fim = x + largura(txt, fontes, estilo["font-family"], estilo["font-weight"], tamanho)
        # A âncora é da linha inteira, mas o intervalo de um deslocamento
        # não tem glifos. Um deslocamento negativo pode até sobrepor trechos.
        if not grupos or dx or dy:
            grupos.append([])
        grupos[-1].append((x, fim, y - tamanho * 0.78, y + tamanho * 0.22, estilo["matriz"], txt))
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


def caixas(svg, fontes) -> list[tuple[float, float, float, float, str]]:
    """Caixas de texto no espaço do viewBox. A altura é aproximada pela baseline."""
    saida = []
    for tag in svg.find_all("text"):
        if tag.find_parent("svg") is not svg:
            continue
        estilo = {}
        pais = []
        for pai in tag.parents:
            pais.append(pai)
            if pai is svg:
                break
        for pai in reversed(pais):
            estilo = _estilo(pai, estilo)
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
            atual = _estilo(no, anterior)
            tamanho = atual["font-size"]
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


def checar(curso: Path, folga: float = 1.5) -> int:
    fontes = carregar_fontes(curso / "fonts")
    if not fontes:
        print(f"sem fontes em {curso / 'fonts'}", file=sys.stderr)
        return 2

    paginas = sorted(curso.rglob("*.html"))
    if not paginas:
        print(f"Nenhum arquivo HTML em {curso}", file=sys.stderr)
        return 2
    estouros = colisoes = incompletos = 0
    for pagina in paginas:
        sopa = BeautifulSoup(pagina.read_text(encoding="utf-8"), "lxml")
        for svg in sopa.find_all("svg"):
            rel = pagina.relative_to(curso)
            try:
                x0, x1, y0, y1 = _limites(svg)
                bbs = caixas(svg, fontes)
            except ValueError as exc:
                print(f"[não medido] {rel}: {exc}")
                incompletos += 1
                continue
            for esq, dir_, topo, base, txt in bbs:
                if esq < x0 - 0.5 or dir_ > x1 + 0.5 or topo < y0 - 0.5 or base > y1 + 0.5:
                    estouros += 1
                    print(f"[estouro]  {rel}: x={esq:.1f}..{dir_:.1f}, y={topo:.1f}..{base:.1f} "
                          f"fora de x={x0:g}..{x1:g}, y={y0:g}..{y1:g}")
                    print(f"           {txt[:60]!r}")

            for i, a in enumerate(bbs):
                for b in bbs[i + 1:]:
                    sobrepoe_x = a[0] < b[1] - folga and b[0] < a[1] - folga
                    sobrepoe_y = a[2] < b[3] - folga and b[2] < a[3] - folga
                    if sobrepoe_x and sobrepoe_y:
                        colisoes += 1
                        print(f"[colisao]  {rel}: {a[4][:34]!r} x {b[4][:34]!r}")

    print(f"\n{estouros} estouro(s) de viewBox, {colisoes} colisao(oes) entre textos")
    print(f"{len(paginas)} arquivo(s) analisado(s), {incompletos} SVG(s) não medido(s).")
    return 1 if (estouros or colisoes or incompletos) else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        raise SystemExit(2)
    raise SystemExit(checar(Path(sys.argv[1])))
