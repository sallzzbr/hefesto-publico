#!/usr/bin/env python3
"""Transcribe audio files using Whisper (local GPU).

Usage:
    python transcrever.py <audio_path> [output_path] [--model large-v3]

Outputs a Markdown file with timestamped transcript.
"""
import argparse
import os
import sys
from contextlib import suppress
from itertools import count
from pathlib import Path

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None
    import msvcrt


def format_time(seconds: float) -> str:
    """Convert seconds to HH:MM:SS format."""
    m, s = divmod(int(seconds), 60)
    h, m = divmod(m, 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def format_transcript(result: dict, model_name: str = "whisper") -> str:
    """Format Whisper result dict into readable Markdown."""
    lines = [
        "# Transcrição\n",
        f"**Modelo:** {model_name}",
        f"**Idioma:** pt\n",
        "---\n",
    ]
    for segment in result["segments"]:
        start = format_time(segment["start"])
        end = format_time(segment["end"])
        text = segment["text"].strip()
        lines.append(f"[{start} → {end}] {text}\n")

    return "\n".join(lines)


def transcribe(audio_path: str, model_name: str = "large-v3") -> dict:
    """Transcribe an audio file using Whisper.

    Args:
        audio_path: Path to .wav or .mp3 file.
        model_name: Whisper model size (tiny, base, small, medium, large-v3).

    Returns:
        Whisper result dict with segments.
    """
    import whisper

    audio = Path(audio_path)
    if not audio.exists():
        raise FileNotFoundError(f"Audio not found: {audio_path}")

    print(f"Loading model '{model_name}'...")
    model = whisper.load_model(model_name)
    print(f"Transcribing {audio.name}...")
    result = model.transcribe(str(audio), language="pt", verbose=False)
    return result


def travar(arquivo) -> None:
    """Trava o arquivo sem esperar. O sistema solta quando ele fecha ou o processo morre."""
    if fcntl:
        fcntl.flock(arquivo, fcntl.LOCK_EX | fcntl.LOCK_NB)
    else:
        msvcrt.locking(arquivo.fileno(), msvcrt.LK_NBLCK, 1)


def vazio(arquivo) -> bool:
    return not os.fstat(arquivo.fileno()).st_size


def no_lugar(arquivo) -> bool:
    """True se o caminho ainda leva ao arquivo aberto. Alguém pode ter apagado, movido ou posto outro ali."""
    if not fcntl:
        return True  # o Windows não deixa apagar nem mover arquivo aberto
    try:
        return os.path.samestat(os.fstat(arquivo.fileno()), os.stat(arquivo.name))
    except OSError:
        return False


def reservar(destino) -> bool:
    """Trava o destino recém-aberto. False se outra transcrição está com ele."""
    try:
        travar(destino)
    except (BlockingIOError, PermissionError):  # ocupado, no flock e no msvcrt
        return False
    except OSError:
        return True  # disco sem suporte a trava: segue sem ela
    return no_lugar(destino)  # entre abrir e travar, a outra pode ter falhado e apagado o arquivo


def recriar(caminho):
    """Cria o destino de novo. Se outro arquivo ocupou o lugar, não toca nele e cria um ao lado."""
    caminho.parent.mkdir(parents=True, exist_ok=True)
    novo = caminho
    for n in count(1):
        try:
            return novo.open("x", encoding="utf-8")
        except FileExistsError:
            novo = caminho.with_name(f"{caminho.stem}-transcricao-{n}{caminho.suffix}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Transcribe audio with Whisper")
    parser.add_argument("audio_path", help="Path to audio file")
    parser.add_argument("output_path", nargs="?", help="Output .md path (default: same name)")
    parser.add_argument("--model", default="large-v3", help="Whisper model (default: large-v3)")
    args = parser.parse_args()

    output = Path(args.output_path or Path(args.audio_path).with_suffix(".md"))

    if not Path(args.audio_path).is_file():
        sys.exit(f"Áudio não encontrado: {args.audio_path}")
    criou = not output.exists()
    # O destino abre antes do modelo: uma aula leva horas, e falhar só no fim perderia tudo.
    try:
        output.parent.mkdir(parents=True, exist_ok=True)
        destino = output.open("a", encoding="utf-8")
    except OSError as exc:
        sys.exit(f"Não foi possível criar o destino {output}: {exc}")
    if not reservar(destino):
        sys.exit(f"Outra transcrição já está rodando para {output}. O texto só entra no arquivo quando "
                 "ela terminar: espere, ou escolha outro destino.")
    # Vazio é o que sobra de uma transcrição que o sistema matou no meio: pode usar.
    if not vazio(destino):
        sys.exit(f"Destino já existe: {output}. Escolha outro arquivo.")
    gravando = False
    try:
        texto = format_transcript(transcribe(args.audio_path, args.model), model_name=args.model)
        if not (no_lugar(destino) and vazio(destino)):  # alguém mexeu ali enquanto o modelo rodava
            destino = recriar(output)
        gravando = True
        destino.write(texto)
        destino.flush()
    except BaseException as exc:
        # Só apaga o que é desta execução: o texto pela metade ou o vazio que ela criou, que pareceria pronto.
        if (gravando or (criou and vazio(destino))) and no_lugar(destino):
            # Antes de soltar a trava: depois, outra transcrição já poderia estar com o arquivo.
            if not fcntl:  # o Windows não apaga arquivo aberto
                with suppress(OSError):
                    destino.close()
            with suppress(OSError):
                Path(destino.name).unlink()
        if isinstance(exc, ImportError):
            sys.exit("Whisper indisponível. Confira o ambiente de requirements-transcricao.txt.")
        if isinstance(exc, (OSError, RuntimeError, ValueError)):
            sys.exit(f"Falha na transcrição: {exc}")
        raise
    destino.close()
    if destino.name != str(output):
        print(f"Outro conteúdo ocupou {output} durante a transcrição e ficou como estava. "
              f"O texto foi para {destino.name}.")
    print(f"Transcript saved: {destino.name}")
