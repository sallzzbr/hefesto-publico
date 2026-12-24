"""Extract text from .docx files for analysis."""
import sys
import zipfile
import xml.etree.ElementTree as ET

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
MC = "{http://schemas.openxmlformats.org/markup-compatibility/2006}"
SIMBOLOS = {W + "br": "\n", W + "cr": "\n", W + "tab": "\t"}
# (parte do arquivo, elemento, título da seção, marca no texto)
NOTAS = (("word/footnotes.xml", "footnote", "Notas de rodapé", "rodapé"),
         ("word/endnotes.xml", "endnote", "Notas de fim", "fim"))


def _ler(no, atual, paragrafos, marcas):
    """Junta em `paragrafos` o texto de cada w:p. O de uma caixa vem depois do parágrafo que a contém."""
    for filho in no:
        if filho.tag == W + "p":
            paragrafos.append([])
            _ler(filho, paragrafos[-1], paragrafos, marcas)
        elif filho.tag == MC + "AlternateContent":
            # O Word grava a mesma caixa em dois formatos: vale o primeiro que tem texto.
            _ler(next((alt for alt in filho if any(t.text for t in alt.iter(W + "t"))), ()), atual, paragrafos, marcas)
        elif filho.tag == W + "t" or filho.tag in SIMBOLOS:
            atual.append(SIMBOLOS.get(filho.tag) or filho.text or "")
        elif (filho.tag, filho.get(W + "id")) in marcas:
            atual.append(marcas[filho.tag, filho.get(W + "id")])
        elif filho.tag != W + "pPr":  # ali a tabulação é definição de estilo, não texto
            _ler(filho, atual, paragrafos, marcas)


def _texto(no, separador, marcas):
    paragrafos = []
    _ler([no], [], paragrafos, marcas)
    return separador.join(filter(None, map("".join, paragrafos)))


def extract_docx_text(path):
    """Extract all text from a .docx file, with footnotes and endnotes at the end."""
    marcas, notas = {}, []
    with zipfile.ZipFile(path, "r") as z:
        corpo = ET.fromstring(z.read("word/document.xml"))
        for parte, elemento, titulo, marca in NOTAS:
            if parte not in z.namelist():
                continue
            # As de w:type são os separadores que o Word põe entre o texto e as notas.
            lista = [n for n in ET.fromstring(z.read(parte)) if n.get(W + "type", "normal") == "normal"]
            notas += [titulo] if lista else []
            for i, nota in enumerate(lista, 1):
                marcas[f"{W}{elemento}Reference", nota.get(W + "id")] = f"[{marca} {i}]"
                notas.append(f"[{marca} {i}] " + _texto(nota, "\n", {}).strip())
    return "\n\n".join(filter(None, [_texto(corpo, "\n\n", marcas), *notas]))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python extract_docx.py <path_to_docx>")
        sys.exit(1)
    try:
        text = extract_docx_text(sys.argv[1])
    except (OSError, zipfile.BadZipFile, ET.ParseError, KeyError, RuntimeError, LookupError) as exc:
        sys.exit(f"Erro de leitura do DOCX: {exc}")
    print(text)
