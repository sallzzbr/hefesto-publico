"""Anota em que pastas o Python procura cada módulo.

O erro do Python traz só o nome que faltou. modulo-ausente.mjs copia este arquivo como sitecustomize.py para uma pasta
do PYTHONPATH, e o interpretador o carrega antes do runner: vale para pytest, unittest e script.
"""

import os
import sys

DESTINO = os.environ.get("ODIN_PROCURADO")


class Procura:
    """Fica na frente do PathFinder, anota a busca e deixa a importação seguir."""

    @staticmethod
    def find_spec(nome, caminho=None, alvo=None):
        pastas = sys.path if caminho is None else caminho
        linha = "\0".join([nome, *(os.path.abspath(p) for p in pastas if isinstance(p, str))])
        try:
            with open(DESTINO, "a", encoding="utf-8", errors="surrogateescape") as arquivo:
                arquivo.write(linha + "\n")
        except OSError:
            pass  # processo que sobreviveu à medição não pode parar de importar
        return None


if DESTINO:
    posicoes = [i for i, f in enumerate(sys.meta_path) if getattr(f, "__name__", "") == "PathFinder"]
    sys.meta_path.insert(posicoes[0] if posicoes else 0, Procura)

# O ambiente pode ter o próprio sitecustomize, que este encobriu.
sys.path[:] = [p for p in sys.path if p != os.path.dirname(__file__)]
este = sys.modules.pop("sitecustomize", None)
try:
    import sitecustomize  # noqa: F401
except ImportError as erro:
    if erro.name != "sitecustomize":
        raise
if este:
    sys.modules.setdefault("sitecustomize", este)
