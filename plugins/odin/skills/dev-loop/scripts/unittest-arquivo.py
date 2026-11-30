"""Execute unittest depois de conferir a origem do módulo selecionado por caminho."""

import importlib.util
from pathlib import Path
import sys
import unittest


def main():
    arquivo = Path(sys.argv[1])
    # Ao executar um script, Python põe o diretório dele no início do path.
    # O runner original (python -m unittest) resolve o módulo a partir da raiz.
    sys.path[0] = str(Path.cwd())
    modulo = ".".join(arquivo.with_suffix("").parts)
    try:
        origem = importlib.util.find_spec(modulo)
    except Exception as erro:
        print(f"Não foi possível conferir a origem de {modulo}: {erro}", file=sys.stderr)
        sys.exit(86)
    if not origem or not origem.origin or Path(origem.origin).resolve() != arquivo.resolve():
        print(f"Origem do unittest divergente para {arquivo}: {getattr(origem, 'origin', None)}", file=sys.stderr)
        sys.exit(86)
    unittest.main(module=None, argv=["python -m unittest", *sys.argv[2:]])


if __name__ == "__main__":
    main()
