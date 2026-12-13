#!/usr/bin/env python3
"""Remove travessões (—, em-dash) da PROSA visível dos cursos.

Use somente quando o perfil selecionado proibir travessões. Este tool substitui
o travessão pela pontuação adequada, só no texto visível (pula <code>, <pre>,
<script>, <style>, <head>, comentários e atributos):

1. aparte que contém vírgula, entre dois travessões -> parênteses
   "perfil inteiro — nome, email, bio — e clica"  ->  "perfil inteiro (nome, email, bio) e clica"
2. "TERMO — definição" em <li> (item começa com travessão) -> dois-pontos
   "<strong>GET</strong> — ler"  ->  "GET: ler"
3. demais travessões " — " -> vírgula (default da voz, conversacional)

Casos que ficariam melhor como ponto (duas orações independentes) devem ser
revisados à mão depois; a escolha da pontuação depende do contexto.

Uso:
    python remover_travessao.py <dir-ou-arquivo> [--dry-run]
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString

SKIP = {"code", "pre", "script", "style", "head", "title"}
DASH = "—"


def _visible_strings(soup):
    for node in soup.find_all(string=True):
        if isinstance(node, Comment):
            continue
        if isinstance(node, NavigableString) and not any(a.name in SKIP for a in node.parents):
            yield node


TERM_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6", "dt", "li"}


def _transform(text: str, term_context: bool, anterior=False) -> str:
    if DASH not in text:
        return text
    # Um travessão de abertura não tem termo anterior. Preserve intervalos numéricos.
    inicio = ": " if term_context else ", "
    out = re.sub(r"^(\s*)—\s*", lambda m: inicio if anterior else m[1], text)
    # Preserve também espaços e separadores nos intervalos escritos como "2020 — 2024".
    def pontuar(trecho):
        trecho = re.sub(r"\s+—\s+([^—]+?,[^—]+?)\s+—\s+", r" (\1) ", trecho)
        if term_context:
            trecho = re.sub(r"^(\s*)([^\s—]+)\s+—\s+([^—]+?)(\s*)$", r"\1\2: \3\4", trecho)
        return re.sub(r"\s*—\s*", ", ", trecho)

    partes = re.split(r"(?<=\d)(\s*—\s*)(?=\d)", out)
    return "".join(parte if i % 2 else pontuar(parte) for i, parte in enumerate(partes))


def process_html(html: str) -> tuple[str, list[tuple[str, str]]]:
    soup = BeautifulSoup(html, "html.parser")
    changes = []
    for node in list(_visible_strings(soup)):
        text = str(node)
        if DASH not in text:
            continue
        term_context = node.parent.name in TERM_TAGS
        anterior = any(str(n.get_text() if hasattr(n, "get_text") else n).strip()
                       for n in node.previous_siblings if not isinstance(n, Comment))
        new = _transform(text, term_context, anterior)
        if new != text:
            node.replace_with(new)
            changes.append((text.strip(), new.strip()))
    return str(soup), changes


def process_path(target: str, dry_run: bool):
    p = Path(target)
    files = [p] if p.is_file() and p.suffix.lower() == ".html" else sorted(p.rglob("*.html"))
    if not files:
        raise ValueError(f"Nenhum arquivo HTML encontrado em {p}")
    total = 0
    for f in files:
        html = f.read_text(encoding="utf-8")
        new_html, changes = process_html(html)
        if changes:
            total += len(changes)
            if dry_run:
                print(f"\n## {f}")
                for before, after in changes:
                    print(f"  - {before}")
                    print(f"  + {after}")
            else:
                f.write_text(new_html, encoding="utf-8")
    print(f"{len(files)} arquivo(s) analisado(s).")
    return total


if __name__ == "__main__":
    args = sys.argv[1:]
    dry = "--dry-run" in args
    targets = [a for a in args if a != "--dry-run"]
    if not targets:
        print("Usage: python remover_travessao.py <dir-ou-arquivo> [--dry-run]")
        sys.exit(1)
    try:
        n = process_path(targets[0], dry)
    except (OSError, ValueError) as exc:
        print(exc, file=sys.stderr)
        sys.exit(2)
    print(f"\n{'(dry-run) ' if dry else ''}{n} travessão(ões) substituído(s).")
