#!/usr/bin/env python3
"""Restaura acentos e cedilhas em palavras do texto VISÍVEL dos cursos.

Estratégia: o próprio corpus do curso é o dicionário. A maioria dos capítulos
já tem os acentos certos, então para cada palavra sem acento verificamos se a
forma acentuada já existe no corpus e, em caso afirmativo, corrigimos.

Segurança (três camadas):
1. Só toca nós de texto visível — pula <code>, <pre>, <script>, <style>, <head>.
2. Blocklist de formas ASCII que SÃO palavras válidas (que, tem, nos, usa, ...),
   evitando trocas erradas como "que" -> "quê".
3. Trava de diacrítico: uma substituição só é aplicada se as duas formas forem
   idênticas ao remover acentos/cedilha — nunca reescreve palavra.

Uso:
    python corrigir_acentos.py <dir-do-curso> [--dry-run [--check]] [--arquivo cap.html] [--extra de=dê,...]
"""
import argparse
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict, deque
from html.parser import HTMLParser
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString

SKIP_TAGS = {"code", "pre", "script", "style", "head", "title"}
WORD_RE = re.compile(r"[A-Za-zÀ-ÿ]{2,}")

# Formas ASCII que também são palavras pt-BR válidas (verbos, pronomes, conjunções).
# Auto-correção NUNCA mexe nelas; se precisarem de acento, é caso a caso.
BLOCKLIST = {
    "que", "tem", "nos", "vem", "usa", "conecta", "completa", "continua",
    "junta", "chama", "saia", "especifica", "ai", "ve", "le", "ha",
    "esta", "este", "estas", "estes", "so", "sera", "serao", "pode",
    "para", "publica", "publicas", "pratica", "praticas", "duvida",
    "secretaria", "de", "da", "do", "no", "na", "as", "os", "la", "sao",
    "porque", "e", "a", "o", "pelo", "regiao", "numero", "sede", "area",
    # Verbos cuja forma sem acento é correta (o substantivo/forma com acento é homógrafo):
    "publico", "valido", "calculo", "inicio", "pratico", "especifico", "critico",
    "negocio", "comercio", "digito", "credito", "deposito", "sabia",
    "referencia", "copia", "analise", "critica", "pratica", "indica",
    "deixa", "completa", "continua", "conecta", "junta", "chama", "usa",
}


def strip_diacritics(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text)
    bare = "".join(c for c in nfd if unicodedata.category(c) != "Mn")
    return bare.replace("ç", "c").replace("Ç", "C")


def _visible_strings(soup):
    for node in soup.find_all(string=True):
        if isinstance(node, Comment):
            continue  # comentários HTML não são texto visível
        if isinstance(node, NavigableString) and not any(
            anc.name in SKIP_TAGS for anc in node.parents
        ):
            yield node


def build_corpus_map(course_dir: str) -> dict:
    """Constrói {forma_ascii: forma_acentuada} a partir do uso real no corpus."""
    forms = Counter()
    for html in Path(course_dir).rglob("*.html"):
        soup = BeautifulSoup(html.read_text(encoding="utf-8"), "html.parser")
        for node in _visible_strings(soup):
            for word in WORD_RE.findall(str(node)):
                forms[word.lower()] += 1

    by_key = defaultdict(list)
    for word, count in forms.items():
        by_key[strip_diacritics(word)].append((word, count))

    mapping = {}
    for key, variants in by_key.items():
        if key in BLOCKLIST:
            continue
        has_bare = any(word == key for word, _ in variants)
        accented = [(w, c) for w, c in variants if w != key and strip_diacritics(w) == key]
        if has_bare and accented:
            mapping[key] = max(accented, key=lambda x: x[1])[0]
    return mapping


def _match_case(source: str, target: str) -> str:
    if source.isupper():
        return target.upper()
    if source[:1].isupper():
        return target[:1].upper() + target[1:]
    return target


class _Linhas(HTMLParser):
    """Posição inicial de cada nó textual, inclusive repetições em código e prosa."""
    def __init__(self, html):
        super().__init__()
        self.inicios = defaultdict(deque)
        self.feed(html)
        self.close()

    def handle_data(self, data):
        self.inicios[data].append(self.getpos()[0])


def apply_to_file(path: Path, mapping: dict, *, dry_run=False, linhas=None) -> list[tuple[str, str]]:
    """Aplica as correções a um arquivo. Retorna [(de, para), ...] do que mudou."""
    html = path.read_text(encoding="utf-8")
    soup = BeautifulSoup(html, "html.parser")
    inicios = {}
    if linhas is not None:
        posicoes = _Linhas(html).inicios
        for node in soup.find_all(string=True):
            if not isinstance(node, Comment) and posicoes.get(str(node)):
                inicios[id(node)] = posicoes[str(node)].popleft()
    changes: list[tuple[str, str]] = []

    def repl(match: re.Match) -> str:
        word = match.group(0)
        target = mapping.get(word.lower())
        if not target:
            return word
        # Trava de diacrítico: só troca se for idêntico sem acentos
        if strip_diacritics(word).lower() != strip_diacritics(target).lower():
            return word
        fixed = _match_case(word, target)
        if fixed != word:
            changes.append((word, fixed))
            if linhas is not None and inicio is not None:
                linhas[(word, fixed)].append(inicio + match.string.count("\n", 0, match.start()))
        return fixed

    for node in list(_visible_strings(soup)):
        inicio = inicios.get(id(node))
        new_text = WORD_RE.sub(repl, str(node))
        if new_text != str(node):
            node.replace_with(new_text)

    if changes and not dry_run:
        path.write_text(str(soup), encoding="utf-8")
    return changes


def por_arquivo(course_dir, dry_run, extra):
    mapping = build_corpus_map(course_dir)
    mapping.update(extra)
    raiz = Path(course_dir)
    for html in sorted(raiz.rglob("*.html")):
        linhas = defaultdict(list)
        pares = apply_to_file(html, mapping, dry_run=dry_run, linhas=linhas if dry_run else None)
        yield html.relative_to(raiz).as_posix(), Counter(pares), linhas


def run(course_dir: str, dry_run: bool, extra: dict) -> dict:
    total = Counter()
    for _, contagem, _ in por_arquivo(course_dir, dry_run, extra):
        total.update(contagem)
    return total


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Restaura acentos no texto visível do curso.")
    parser.add_argument("course_dir")
    parser.add_argument("--dry-run", action="store_true", help="Só reporta, não grava.")
    parser.add_argument("--check", action="store_true", help="Em dry-run, termina com código 1 se houver correções no escopo.")
    parser.add_argument("--arquivo", action="append", help="Capítulo relativo ao curso, repetível. Dry-run em JSON.")
    parser.add_argument("--extra", default="", help="Pares extra forma=acentuada,sep por vírgula.")
    args = parser.parse_args()

    extra = {}
    if args.extra:
        for pair in args.extra.split(","):
            k, _, v = pair.partition("=")
            if k and v:
                extra[k.strip().lower()] = v.strip()

    if (args.arquivo or args.check) and not args.dry_run:
        parser.error("--arquivo e --check exigem --dry-run")
    if not Path(args.course_dir).is_dir():
        parser.error("diretório do curso ausente")
    alvos = set(args.arquivo or [])
    counts = Counter()
    falhas, avisos = [], []
    examinados = set()
    for arquivo, pares, linhas in por_arquivo(args.course_dir, args.dry_run, extra):
        if alvos and arquivo not in alvos:
            if pares:
                avisos.append({"arquivo": arquivo, "quantidade": sum(pares.values())})
            continue
        examinados.add(arquivo)
        counts.update(pares)
        for (de, para), n in pares.most_common():
            if alvos:
                falhas.append({"arquivo": arquivo, "de": de, "para": para, "quantidade": n,
                               "linhas": sorted(set(linhas[(de, para)]))})
            elif linhas[(de, para)]:
                for linha, qtd in Counter(linhas[(de, para)]).items():
                    print(f"{arquivo}:{linha}: {qtd:3}  {de!r} -> {para!r}")
            else:
                print(f"{arquivo}: {n:3}  {de!r} -> {para!r}")
    if alvos:
        if alvos != examinados:
            parser.error("capítulo ausente ou fora do curso: " + ", ".join(sorted(alvos - examinados)))
        print(json.dumps({"arquivosAnalisados": len(examinados), "falhas": falhas, "avisos": avisos}, ensure_ascii=False))
    else:
        if not examinados:
            parser.error("nenhum arquivo HTML encontrado")
        print(f"\n{'(dry-run) ' if args.dry_run else ''}{sum(counts.values())} substituição(ões) em {len(counts)} forma(s).")
        print(f"{len(examinados)} arquivo(s) analisado(s).")
    sys.exit(1 if args.check and counts else 0)
