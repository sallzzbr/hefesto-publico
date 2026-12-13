"""Pré-voo mínimo para o compositor de referência. Foto requer revisão visual."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

from compor_texto import FORMATOS, compor


def luminancia(cor):
    def linear(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return sum(linear(c) * peso for c, peso in zip(cor, (0.2126, 0.7152, 0.0722)))


def validar(args):
    from PIL import Image, ImageChops
    checks = []

    def verificar(nome, resultado):
        status = "skip" if resultado is None else "pass" if resultado else "fail"
        checks.append({"nome": nome, "status": status})

    with Image.open(args.render) as original:
        dimensao = original.size == FORMATOS[args.formato]
        verificar("dimensao", dimensao)
        if not dimensao:
            return checks
        imagem = original.convert("RGB")
        opaco = original.convert("RGBA").getchannel("A").getextrema()[0] == 255
    foto = args.arquetipo == "foto"
    if foto:
        verificar("zona_segura", None)
        verificar("contraste", None)
        verificar("revisao_visual", False)
    else:
        fundo = imagem.getpixel((0, 0))
        mascara = ImageChops.difference(imagem, Image.new("RGB", imagem.size, fundo))
        caixa = mascara.getbbox()
        meio = imagem.height // 2
        verificar("zona_segura", bool(caixa) and caixa[0] >= 54 and caixa[2] <= 1026
                  and caixa[1] >= meio - 486 and caixa[3] <= meio + 486)
        # A referência usa fundo uniforme e uma tinta. Tons intermediários são antialiasing.
        cores = imagem.getcolors(256)
        fundo_l = luminancia(fundo)
        verificar("contraste", opaco and bool(cores) and any(
            (max(l, fundo_l) + 0.05) / (min(l, fundo_l) + 0.05) >= 4.5
            for n, cor in cores if n >= 50 for l in [luminancia(cor)]))
    fiel = None
    if args.texto_esperado is not None:
        fiel = False
        if not foto and args.log_render:
            log = json.loads(args.log_render.read_text(encoding="utf-8"))
            fiel = (isinstance(log, dict) and log.get("titulo") == args.texto_esperado
                    and log.get("formato") == args.formato
                    and log.get("sha256") == sha256(args.render.read_bytes()).hexdigest()
                    and ImageChops.difference(imagem, compor(args.texto_esperado, args.formato)).getbbox() is None)
    verificar("texto_fiel", fiel)
    if args.baseline:
        verificar("baseline_requer_revisao", False)
    return checks


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("render", type=Path)
    cli.add_argument("--formato", choices=FORMATOS, default="feed")
    cli.add_argument("--arquetipo", choices=("texto", "fundo-chapado", "foto"), default="texto")
    cli.add_argument("--texto-esperado")
    cli.add_argument("--log-render", type=Path)
    cli.add_argument("--baseline", type=Path)
    args = cli.parse_args()
    try:
        checks = validar(args)
    except (OSError, ImportError, ValueError, TypeError, SyntaxError) as exc:
        print(json.dumps({"ok": False, "artefatos": [], "checks": [],
                          "falhas": [{"criterio": "script", "resumo": str(exc)}]}))
        return 2
    falhas = [{"criterio": c["nome"], "resumo": c["nome"] + " requer revisão"}
              for c in checks if c["status"] == "fail"]
    print(json.dumps({"ok": not falhas, "checks": checks, "falhas": falhas, "artefatos": [str(args.render)]}))
    return int(bool(falhas))


if __name__ == "__main__":
    raise SystemExit(main())
