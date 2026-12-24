#!/usr/bin/env python3
"""Remove travessões (—, em-dash) da PROSA visível dos cursos.

Use somente quando o perfil selecionado proibir travessões. Este tool substitui
o travessão pela pontuação adequada, só no texto visível (pula <code>, <pre>,
<script>, <style>, <head>, comentários e atributos):

1. aparte que contém vírgula, entre dois travessões -> parênteses
   "perfil inteiro — nome, email, bio — e clica"  ->  "perfil inteiro (nome, email, bio) e clica"
2. "TERMO — definição" em <li> (item começa com travessão) -> dois-pontos
   "<strong>GET</strong> — ler"  ->  "GET: ler"
3. travessão encostado em pontuação sai sem virar vírgula
   "Sério? — perguntou"  ->  "Sério? perguntou"
4. demais travessões " — " -> vírgula (default da voz, conversacional)

Travessão sem troca segura fica como está e é listado para decisão humana: célula que só
tem "—", "(—)", frase que termina nele, "<b>GET </b>— ler" (a vírgula ficaria solta).
Casos que ficariam melhor como ponto (duas orações independentes) devem ser revisados à
mão depois; a pontuação depende do contexto.

Uso:
    python remover_travessao.py <dir-ou-arquivo> [--dry-run [--check] [--arquivo cap.html]]
"""
import argparse
import json
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString

SKIP = {"code", "pre", "script", "style", "head", "title"}
# Marcação dentro da frase: o que encosta no travessão pode estar fora dela.
INLINE = frozenset("""
    a abbr b bdi bdo button cite code data del dfn em font i ins kbd label mark q s samp small span
    strong sub sup time tspan tt u var wbr
""".split())
TECNICO = {"code", "kbd", "samp", "var"}
DASH = "—"


def _visible_strings(soup):
    for node in soup.find_all(string=True):
        if isinstance(node, Comment):
            continue
        if isinstance(node, NavigableString) and not any(a.name in SKIP for a in node.parents):
            yield node


TERM_TAGS = {"h1", "h2", "h3", "h4", "h5", "h6", "dt", "li"}


# "2020—2024" e "2020 — 2024" são intervalos, não pontuação.
INTERVALO = re.compile(r"(?<=\d)\s*—\s*(?=\d)")
PONTUACAO = "?!:;,.…"
# Aparte com vírgula, na mesma frase. Travessão que vem depois de pontuação abre uma fala, não um aparte.
_NA_FRASE = r"(?:(?![.?!…]\s)[^—])"
APARTE = re.compile(r"(?<=[^\s—?!:;,.…(\[{«“‘])\s+—\s+(" + _NA_FRASE + "+?," + _NA_FRASE
                    + r"*?[^\s—.:;,])\s+—(?=[\s,.;:!?…)\]])")
ABRE = re.compile(r"[(\[{«“‘]$|(?:^|[\s(\[])[\"']$")
# Em ".env" e ":hover" o sinal é do termo: só pontua a frase quando não encosta numa palavra.
FECHA = re.compile(r"[)\]}»”’,;…]|[.:!?\"'](?!\w)")
TERMO = re.compile(r"^(\s*)([^\s—]*[^\s—?!:;,.…(\[{«“‘])\s+—\s+(?!" + FECHA.pattern + r")([^—]+?)(\s*)$")


def _transform(text: str, term_context: bool, vizinho_antes: str = "", vizinho_depois: str = "") -> str:
    out = APARTE.sub(r" (\1)", INTERVALO.sub(lambda m: m[0].replace(DASH, "\0"), text))
    if term_context:
        out = TERMO.sub(r"\1\2: \3\4", out)

    def trocar(m):
        texto_antes = vizinho_antes + out[:m.start()]
        antes = texto_antes.rstrip()
        depois = (out[m.end():] + vizinho_depois).lstrip()
        if not depois or (ABRE.search(antes) and FECHA.match(depois)):
            return m[0]  # não há troca segura
        if not antes:
            return m[1]  # abre a fala ou o item
        if ABRE.search(antes) or FECHA.match(depois):
            return ""
        espaco_no_vizinho = texto_antes != antes
        if antes[-1] in PONTUACAO or depois[0] in "([":
            return "" if espaco_no_vizinho else " "
        if espaco_no_vizinho:
            return m[0]  # a vírgula ficaria solta: "GET , ler"
        return ": " if term_context and not out[: m.start()].strip() else ", "

    return re.sub(r"(\s*)—(?:\s*—)*\s*", trocar, out).replace("\0", DASH)


def _texto_vizinho(no, lado: str, atravessa: frozenset) -> str:
    """Texto que encosta no nó, com o espaço entre os dois. Vazio no começo ou no fim da linha.

    Termo técnico vira uma palavra qualquer: o sinal de dentro dele não pontua a frase.
    """
    espaco, encostado = "", True
    while True:
        for irmao in getattr(no, lado):
            if isinstance(irmao, Comment):
                continue
            if isinstance(irmao, NavigableString):
                texto = str(irmao)
            elif irmao.name in atravessa:
                texto = "".join("termo" if s.strip() and any(pai.name in TECNICO for pai in s.parents) else s
                                for s in irmao.strings)
            elif irmao.name in ("br", "hr") or irmao.get_text(strip=True):
                return ""
            else:
                encostado = False  # imagem no meio da frase: o espaço do outro lado dela não conta
                continue
            if not encostado:
                texto = texto.rstrip()
            if texto.strip():
                return texto + espaco
            espaco += texto
        no = no.parent
        if no.name not in atravessa or no.name == "tspan":  # tspan costuma ser outra linha do diagrama
            return ""


def process_html(html: str) -> tuple[str, list[tuple[str, str]]]:
    soup = BeautifulSoup(html, "html.parser")
    changes = []
    for node in list(_visible_strings(soup)):
        text = str(node)
        if DASH not in text:
            continue
        # Elemento sem palavra nenhuma, ou bloco só com número: o travessão é o conteúdo ("sem valor"), não pontuação.
        bloco = next(pai for pai in node.parents if pai.name not in INLINE)
        if not re.search(r"\w", node.parent.get_text()) or not re.search(r"[^\W\d_]", bloco.get_text()):
            continue
        # Depois de <br> começa outra linha; antes dele, a frase pode continuar na linha de baixo.
        new = _transform(text, node.parent.name in TERM_TAGS,
                         _texto_vizinho(node, "previous_siblings", INLINE),
                         _texto_vizinho(node, "next_siblings", INLINE | {"br"}))
        if new != text:
            node.replace_with(new)
            changes.append((text.strip(), new.strip()))
    return str(soup), changes


def travessoes_mantidos(html: str) -> list[str]:
    """Trechos da prosa em que ainda há travessão, fora intervalo numérico."""
    if DASH not in html:
        return []
    return [str(node).strip() for node in _visible_strings(BeautifulSoup(html, "html.parser"))
            if DASH in INTERVALO.sub("", node)]


def processar(alvo: str, dry_run: bool):
    """(arquivo, mudanças, travessões mantidos) de cada página; grava quando não é dry-run."""
    p = Path(alvo)
    files = [p] if p.is_file() and p.suffix.lower() == ".html" else sorted(p.rglob("*.html"))
    if not files:
        raise ValueError(f"Nenhum arquivo HTML encontrado em {p}")
    for f in files:
        new_html, changes = process_html(f.read_text(encoding="utf-8"))
        if changes and not dry_run:
            f.write_text(new_html, encoding="utf-8")
        yield f, changes, travessoes_mantidos(new_html)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Troca travessões da prosa visível pela pontuação adequada.")
    parser.add_argument("alvo", help="Diretório do curso ou arquivo HTML.")
    parser.add_argument("--dry-run", action="store_true", help="Só mostra, não grava.")
    parser.add_argument("--check", action="store_true", help="Em dry-run, termina com código 1 se houver travessão a trocar. O que pede decisão só avisa.")
    parser.add_argument("--arquivo", action="append",
                        help="Capítulo relativo ao curso, repetível. Dry-run em JSON: falhas só nele, o resto em avisos.")
    args = parser.parse_args()
    if (args.arquivo or args.check) and not args.dry_run:
        parser.error("--arquivo e --check exigem --dry-run")
    try:
        paginas = list(processar(args.alvo, args.dry_run))
    except (OSError, ValueError) as exc:
        print(exc, file=sys.stderr)
        sys.exit(2)
    if args.arquivo:
        curso = {f.relative_to(args.alvo).as_posix(): (changes, mantidos) for f, changes, mantidos in paginas}
        ausentes = sorted(set(args.arquivo) - set(curso))
        if ausentes:
            parser.error("capítulo ausente ou fora do curso: " + ", ".join(ausentes))
        falhas = [{"arquivo": a, "de": de, "para": para}
                  for a, (changes, _) in curso.items() if a in args.arquivo for de, para in changes]
        avisos = [{"arquivo": a, "quantidade": len(changes) + len(mantidos)}
                  for a, (changes, mantidos) in curso.items() if (changes or mantidos) and a not in args.arquivo]
        avisos += [{"arquivo": a, "motivo": "travessão sem troca segura: decida à mão", "trechos": mantidos}
                   for a, (_, mantidos) in curso.items() if mantidos and a in args.arquivo]
        print(json.dumps({"arquivosAnalisados": len(set(args.arquivo)), "falhas": falhas, "avisos": avisos},
                         ensure_ascii=False))
        n = len(falhas)
    else:
        for f, changes, _ in paginas:
            if changes and args.dry_run:
                print(f"\n## {f}")
                for before, after in changes:
                    print(f"  - {before}")
                    print(f"  + {after}")
        n = sum(len(changes) for _, changes, _ in paginas)
        print(f"{len(paginas)} arquivo(s) analisado(s).")
        print(f"\n{'(dry-run) ' if args.dry_run else ''}{n} travessão(ões) substituído(s).")
        if any(mantidos for _, _, mantidos in paginas):
            print("\nAviso: travessão sem troca segura ficou como estava; decida à mão:")
            print("\n".join(f"  {f}: {trecho}" for f, _, mantidos in paginas for trecho in mantidos))
    sys.exit(1 if args.check and n else 0)
