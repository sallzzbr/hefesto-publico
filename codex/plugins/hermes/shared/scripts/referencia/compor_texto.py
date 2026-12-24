"""Referência local de fundo chapado. Não consome rede e só regrava arquivo existente com --sobrescrever."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import sys
import tempfile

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


def gravar(arquivos, sobrescrever):
    """Imagem e log andam juntos: o validador só aceita o texto se o log for o daquela imagem."""
    pasta = next(iter(arquivos)).parent
    pasta.mkdir(parents=True, exist_ok=True)
    # Escreve os dois ao lado antes de pôr qualquer um no lugar: disco cheio não deixa imagem cortada nem estraga a antiga.
    with tempfile.TemporaryDirectory(dir=pasta, prefix=".compor-") as provisoria:
        novos = {destino: Path(provisoria) / destino.name for destino in arquivos}
        for destino, novo in novos.items():
            novo.write_bytes(arquivos[destino])
        if not sobrescrever and any(os.path.lexists(destino) for destino in arquivos):
            raise FileExistsError("A imagem ou o log já existe. Escolha outro destino ou use --sobrescrever.")
        for destino, novo in novos.items():
            os.replace(novo, destino)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("saida", type=Path)
    cli.add_argument("--titulo", required=True)
    cli.add_argument("--formato", choices=FORMATOS, default="feed")
    cli.add_argument("--sobrescrever", action="store_true", help="regrava a imagem e o log que já existem")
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
        gravar({args.saida: dados, log: json.dumps(registro, ensure_ascii=False).encode()}, args.sobrescrever)
        print(json.dumps({"ok": True, "artefatos": [str(args.saida)], "logRender": str(log)}))
        return 0
    except (ImportError, OSError, TypeError, ValueError) as exc:
        print(json.dumps({"ok": False, "erro": str(exc), "acao": "Confira destino, título e Pillow no venv."}))
        return 2


if __name__ == "__main__":
    sys.exit(main())
