"""Referência local de fundo chapado. Não consome rede nem sobrescreve arquivos."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys

FORMATOS = {"feed": (1080, 1080), "story": (1080, 1920), "4-5": (1080, 1350)}


def compor(titulo, formato):
    from PIL import Image, ImageDraw, ImageFont
    if not isinstance(titulo, str) or not titulo.strip() or len(titulo) > 160 or not titulo.isprintable():
        raise ValueError("Informe um título curto em uma linha.")
    fonte = ImageFont.load_default(size=60)
    imagem = Image.new("RGB", FORMATOS[formato], "#101820")
    desenho = ImageDraw.Draw(imagem)
    linhas = []
    for palavra in titulo.split(" "):
        if not linhas or desenho.textlength(linhas[-1] + " " + palavra, fonte) > 920:
            linhas.append(palavra)
        else:
            linhas[-1] += " " + palavra
    centro = imagem.width // 2, imagem.height // 2
    desenho.multiline_text(centro, "\n".join(linhas), font=fonte, fill="white",
                           align="center", anchor="mm", spacing=16)
    return imagem


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("saida", type=Path)
    cli.add_argument("--titulo", required=True)
    cli.add_argument("--formato", choices=FORMATOS, default="feed")
    args = cli.parse_args()
    try:
        if args.saida.suffix.lower() != ".png":
            raise ValueError("Use uma saída PNG.")
        imagem = compor(args.titulo, args.formato)
        buffer = BytesIO()
        imagem.save(buffer, "PNG")
        dados = buffer.getvalue()
        registro = {"titulo": args.titulo, "formato": args.formato, "sha256": sha256(dados).hexdigest()}
        log = Path(str(args.saida) + ".json")
        if log.exists() or log.is_symlink():
            raise FileExistsError("O log já existe. Escolha outro destino.")
        with args.saida.open("xb") as arquivo:
            arquivo.write(dados)
        with log.open("x", encoding="utf-8") as arquivo:
            json.dump(registro, arquivo, ensure_ascii=False)
        print(json.dumps({"ok": True, "artefatos": [str(args.saida)], "logRender": str(log)}))
        return 0
    except (ImportError, OSError, TypeError, ValueError) as exc:
        print(json.dumps({"ok": False, "erro": str(exc), "acao": "Confira destino, título e Pillow no venv."}))
        return 2


if __name__ == "__main__":
    sys.exit(main())
