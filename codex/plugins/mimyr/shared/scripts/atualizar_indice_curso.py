#!/usr/bin/env python3
"""Sincroniza a meta de tempo/capítulos no índice do curso.

Lê cada `modulo-N/index.html` (número de capítulos + "Tempo total: ~X min") e
atualiza, no `index.html` do curso, de forma idempotente:

- dentro de cada card `.module-item`: uma linha `.module-meta` com
  "N capítulos · ~X min";
- logo abaixo do título da seção de módulos: uma linha `.course-meta` com o
  total do curso ("M capítulos · ~Hh MM de leitura").

Uso:
    python atualizar_indice_curso.py <dir-do-curso>
"""
from __future__ import annotations

import re
import sys
from decimal import Decimal
from pathlib import Path
from urllib.parse import unquote, urlsplit

from bs4 import BeautifulSoup


def _duracao_minutos(texto: str) -> int | None:
    # Um número solto após a hora pode ser a contagem de capítulos. Sem
    # unidade, só aceite o sufixo compacto (1h20) ou o fim da duração.
    m = re.search(
        r"(?<![\w.,])(?:"
        r"(?P<minutos>\d+)\s*min(?:utos?)?"
        r"|(?P<horas>\d+(?:[.,]\d+)?)\s*h(?:oras?)?"
        r"(?:\s+e\s+(?P<meia>meia)"
        r"|\s*(?:e\s+)?(?P<resto>\d{1,2})(?:\s*min(?:utos?)?|(?=\s*(?:$|de leitura|[·,.;])))"
        r"|(?P<compacto>\d{1,2}))?)\b", texto, re.I,
    )
    if not m:
        return None
    if m["minutos"]:
        return int(m["minutos"])
    horas = Decimal(m["horas"].replace(",", "."))
    resto = 30 if m["meia"] else int(m["resto"] or m["compacto"] or 0)
    if resto >= 60 or (resto and horas != int(horas)):
        return None
    return round(horas * 60) + resto


def module_stats(module_index: Path) -> tuple[int, str | None, int | None]:
    """Retorna (n_capitulos, texto_tempo, minutos) de um índice de módulo."""
    soup = BeautifulSoup(module_index.read_text(encoding="utf-8"), "html.parser")
    chapters = len(soup.select(".module-index-list .module-index-item"))
    rt = soup.find("p", class_="reading-time")
    text = rt.get_text() if rt else ""
    minutes = _duracao_minutos(text)
    if minutes is None:
        return chapters, None, None
    time_label = f"~{minutes} min"
    return chapters, time_label, minutes


def _meta_label(chapters: int, time_label: str) -> str:
    unit = "capítulo" if chapters == 1 else "capítulos"
    return f"{chapters} {unit} · {time_label}"


def _course_total_label(total_chapters: int, total_minutes: int | None) -> str:
    unit = "capítulo" if total_chapters == 1 else "capítulos"
    count = f"{total_chapters} {unit}"
    if total_minutes is None:
        return count
    # A aproximação de 5 min não serve para cursos menores que esse intervalo.
    rounded = total_minutes if total_minutes < 5 else round(total_minutes / 5) * 5
    hours, mins = divmod(rounded, 60)
    if hours:
        dur = f"~{hours}h{mins:02d}" if mins else f"~{hours}h"
    else:
        dur = f"~{rounded} min"
    return f"{count} · {dur} de leitura"


def update_course_index(course_dir: str) -> bool:
    """Atualiza o index.html do curso. Retorna True se mudou."""
    root = Path(course_dir).resolve()
    index = root / "index.html"
    soup = BeautifulSoup(index.read_text(encoding="utf-8"), "html.parser")
    before = str(soup)

    total_chapters = 0
    total_minutes = 0

    cards = soup.select(".module-item")
    if not cards:
        raise ValueError(f"Nenhum módulo encontrado em {index}")
    for item in cards:
        link = item.select_one("h3 a")
        href = link.get("href", "") if link else ""
        url = urlsplit(href)
        if url.scheme or url.netloc or not url.path:
            raise ValueError(f"Link local de módulo ausente ou inválido em {index}: {href}")
        module_index = root / unquote(url.path)
        if module_index.is_dir():
            module_index /= "index.html"
        module_index = module_index.resolve()
        if not module_index.is_relative_to(root) or not module_index.is_file() or module_index == index:
            raise ValueError(f"Índice de módulo ausente ou fora do curso: {href}")
        chapters, time_label, minutes = module_stats(module_index)
        total_chapters += chapters
        total_minutes = None if minutes is None or total_minutes is None else total_minutes + minutes

        meta = item.find("p", class_="module-meta")
        if time_label is None:
            if meta:
                meta.decompose()
            continue
        if meta is None:
            meta = soup.new_tag("p")
            meta["class"] = ["module-meta"]
            # insere no mesmo container do título/descrição
            container = link.parent
            while container is not item and container.name != "div":
                container = container.parent
            container.append(meta)
        meta.string = _meta_label(chapters, time_label)

    # total do curso, abaixo do título da seção de módulos
    section = soup.find(class_="modules-section")
    if section:
        heading = section.find(["h2", "h3"])
        if heading:
            course_meta = section.find("p", class_="course-meta")
            if course_meta is None:
                course_meta = soup.new_tag("p")
                course_meta["class"] = ["course-meta"]
                heading.insert_after(course_meta)
            course_meta.string = _course_total_label(total_chapters, total_minutes)

    after = str(soup)
    if after != before:
        index.write_text(after, encoding="utf-8")
        return True
    return False


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python atualizar_indice_curso.py <dir-do-curso>")
        sys.exit(1)
    try:
        changed = update_course_index(sys.argv[1])
    except (OSError, ValueError) as exc:
        sys.exit(f"Índice não atualizado: {exc}")
    print("índice atualizado." if changed else "índice já estava em dia.")
