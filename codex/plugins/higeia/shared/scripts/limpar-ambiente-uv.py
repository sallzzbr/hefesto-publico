"""Prova e retira um ambiente de ferramenta no layout do uv 0.12.0 no macOS."""

import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile


VERSAO_UV = "0.12.0"
DIAGNOSTICO = Path(__file__).with_name("diagnostico.mjs")


def exigir(condicao, mensagem):
    if not condicao:
        raise ValueError(mensagem)


def executar(args, *, etapa, **opcoes):
    resultado = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=120, **opcoes)
    exigir(resultado.returncode == 0, f"{etapa} falhou (código {resultado.returncode}).")
    return resultado.stdout


@contextmanager
def trava(cache):
    import fcntl

    caminho = cache / ".lock"
    # Mesmo arquivo e flock que o uv usa para impedir limpeza durante operações de cache.
    fd = os.open(caminho, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(fd)
        exigir(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, "Trava uv inesperada.")
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as erro:
            raise ValueError("O cache está em uso pelo uv.") from erro
        exigir(os.path.samestat(info, caminho.lstat()), "Trava uv mudou durante a captura.")
        yield
    finally:
        os.close(fd)


def inventario(cache, comando, raizes, alvo, *, reconstruido=False):
    retorno = executar(["node", str(DIAGNOSTICO), "uv", "--executavel", comando,
                       *(arg for raiz in raizes for arg in ("--root", raiz))],
                       etapa="Inventário uv", env=dict(os.environ, UV_CACHE_DIR=str(cache)))
    espaco = json.loads(retorno)["espaco"]
    exigir(not espaco["parcial"], "Inventário uv incompleto.")
    itens = [i for i in espaco["itens"] if reconstruido or i["caminho"] == str(alvo)]
    exigir(len(itens) == 1, "Ambiente selecionado ausente ou ambíguo.")
    item = itens[0]
    exigir(item["classe"] == "revisar" and item["completa"],
           f"Ambiente preservado: {item['motivo']}.")
    return item


def assinatura(raiz):
    """Compara também conteúdo e arquivos fora da lista de pacotes, inclusive diretórios vazios."""
    atributos = executar(["/usr/bin/xattr", "-rs", str(raiz)], etapa="Atributos do ambiente")
    exigir(not atributos.strip(), "O ambiente contém atributos estendidos.")
    digest = hashlib.sha256()
    volume = raiz.stat().st_dev
    def falhou(erro):
        raise erro
    entradas = (Path(pasta) / nome for pasta, dirs, arquivos in os.walk(raiz, onerror=falhou)
                for nome in dirs + arquivos)
    for caminho in sorted(entradas):
        info = caminho.lstat()
        relativo = caminho.relative_to(raiz)
        exigir(info.st_dev == volume, "Ambiente contém outro volume.")
        if stat.S_ISLNK(info.st_mode):
            exigir(relativo.parent == Path("bin") and re.fullmatch(r"python(?:3(?:\.\d+t?)?)?", relativo.name),
                   "Link inesperado no ambiente.")
            valor = os.readlink(caminho)
        elif stat.S_ISREG(info.st_mode):
            with caminho.open("rb") as arquivo:
                valor = hashlib.file_digest(arquivo, "sha256").hexdigest()
        else:
            exigir(stat.S_ISDIR(info.st_mode), "Tipo de arquivo inesperado no ambiente.")
            valor = ""
        digest.update(json.dumps([str(relativo), info.st_mode, valor]).encode())
    return digest.hexdigest()


def validar_indice(cache, alvo, item):
    indices = []
    for caminho in item["indices"]:
        indice = Path(caminho)
        partes = indice.relative_to(cache / "environments-v2").parts
        exigir(len(partes) == 2 and all(re.fullmatch(r"[a-f0-9]{16}", parte) for parte in partes)
               and indice.parent.resolve() == indice.parent and indice.is_symlink()
               and indice.resolve(strict=True) == alvo, "Formato ou destino do índice uv inesperado.")
        indices.append(str(indice))
    return sorted(indices)


def sandbox(args, scratch, *, etapa, rede=False):
    perfil = "(version 1)(allow default)(deny file-write*)" + "(allow file-write* (subpath " + json.dumps(str(scratch)) + "))"
    if not rede:
        perfil += "(deny network*)"
    ambiente = dict(PATH="/usr/bin:/bin", HOME=str(scratch), TMPDIR=str(scratch),
                    UV_TOOL_DIR=str(scratch / "tools"), PYTHONDONTWRITEBYTECODE="1")
    return executar(["/usr/bin/sandbox-exec", "-p", perfil, *args], etapa=etapa, cwd=scratch, env=ambiente)


def provar(raiz, config, scratch, etapa):
    comando = raiz / "bin" / config["comando"]
    exigir(comando.is_file() and not comando.is_symlink(), f"{etapa}: executável ausente ou redirecionado.")
    saida = sandbox([str(comando), *config["argumentos"]], scratch, etapa=etapa)
    exigir(config["esperado"].encode() in saida, f"{etapa}: saída esperada ausente.")


def reconstruir(config, alvo, uv, scratch):
    cache = scratch / "cache"
    python = (alvo / "bin/python").resolve(strict=True)
    exigir(not python.is_relative_to(alvo), "O Python base pertence ao ambiente avaliado.")
    opcoes = []
    if config["wheels"]:
        origem = Path(config["wheels"]).resolve(strict=True)
        exigir(origem.is_dir() and not origem.is_relative_to(alvo.parent.parent),
               "O diretório de wheels precisa estar fora do cache avaliado.")
        opcoes = ["--offline", "--no-index", "--find-links", str(origem)]
    sandbox([uv, "tool", "run", "--cache-dir", str(cache), "--no-config", "--no-env-file",
             "--no-python-downloads", "--no-build", "--python", str(python), *opcoes,
             "--from", config["pacote"], "--", "python", "-IB", "-c", "pass"],
            scratch, etapa="Reconstrução em cache vazio", rede=not opcoes)
    item = inventario(cache, config["comando"], [str(scratch)], None, reconstruido=True)
    return Path(item["caminho"])


def config_validada(config):
    exigir(set(config) == {"alvo", "comando", "pacote", "argumentos", "esperado", "raizes", "wheels"},
           "Campos inválidos na seleção.")
    exigir(isinstance(config["comando"], str) and re.fullmatch(r"[\w][\w.+-]*", config["comando"]),
           "Informe apenas o nome do executável consumidor.")
    exigir(isinstance(config["pacote"], str) and re.fullmatch(r"[\w.-]+==[a-zA-Z0-9][\w.+!-]*", config["pacote"]),
           "Fixe o pacote consumidor em nome==versão.")
    exigir(isinstance(config["argumentos"], list) and all(isinstance(a, str) for a in config["argumentos"])
           and isinstance(config["esperado"], str) and config["esperado"].strip(),
           "Informe os argumentos e um trecho da saída do teste funcional.")
    exigir(isinstance(config["raizes"], list) and config["raizes"]
           and all(isinstance(r, str) and Path(r).is_dir() for r in config["raizes"]),
           "Informe as raízes dos projetos consumidores.")
    exigir(isinstance(config["alvo"], str) and
           (config["wheels"] is None or isinstance(config["wheels"], str)),
           "Informe o alvo e, opcionalmente, o diretório de wheels.")


def conferir(config, aprovado=None):
    config_validada(config)
    alvo = Path(config["alvo"])
    exigir(alvo.is_absolute() and alvo.parent.name == "archive-v0",
           "Selecione um caminho canônico em archive-v0.")
    cache = alvo.parent.parent
    exigir(cache.resolve(strict=True) == cache, "Selecione um cache com caminho canônico.")
    reserva = cache.with_name(f".higeia-ambiente-uv-{cache.name}")
    with trava(cache):
        exigir(not os.path.lexists(reserva), f"Inspecione a operação anterior em {reserva}.")
        exigir(alvo.resolve(strict=True) == alvo and alvo.is_dir(), "Selecione um ambiente com caminho canônico.")
        uv = shutil.which("uv")
        exigir(uv and executar([uv, "--version"], etapa="Versão do uv").decode().split()[:2] == ["uv", VERSAO_UV],
               f"A remoção exige uv {VERSAO_UV}.")
        cfg = alvo / "pyvenv.cfg"
        exigir(stat.S_ISREG(cfg.lstat().st_mode) and f"uv = {VERSAO_UV}" in cfg.read_text().splitlines(),
               "O ambiente foi criado por outra versão do uv.")
        item = inventario(cache, config["comando"], config["raizes"], alvo)
        indices = validar_indice(cache, alvo, item)
        info = alvo.stat()
        plano = dict(versao=1, selecao=config, indices=indices, dispositivo=info.st_dev, inode=info.st_ino,
                     assinatura=assinatura(alvo), bytes=item["bytes"])
        exigir(aprovado is None or aprovado == plano, "O ambiente mudou desde a prévia.")
        with tempfile.TemporaryDirectory(prefix="higeia-uv-") as temp:
            scratch = Path(temp).resolve()
            antes = scratch / "antes"
            antes.mkdir()
            provar(alvo, config, antes, "Consumidor antes da retirada")
            novo = reconstruir(config, alvo, uv, scratch)
            exigir(assinatura(novo) == plano["assinatura"],
                   "A reconstrução diverge dos arquivos originais; preserve o ambiente.")
            if aprovado is None:
                provar(novo, config, scratch, "Consumidor reconstruído")
                return plano

            atual = inventario(cache, config["comando"], config["raizes"], alvo)
            exigir(os.path.samestat(info, alvo.stat()) and assinatura(alvo) == plano["assinatura"]
                   and validar_indice(cache, alvo, atual) == indices, "Ambiente mudou durante a prova.")
            depois = scratch / "depois"
            depois.mkdir()
            capacidade, _, livre_antes = shutil.disk_usage(cache)
            retirar(alvo, indices, reserva, lambda: provar(novo, config, depois, "Consumidor após isolamento"))
            _, _, livre_depois = shutil.disk_usage(cache)
            variacao = livre_depois - livre_antes
            return dict(caminho=str(alvo), removido=True, bytesPrevistos=plano["bytes"],
                        variacaoLivreBytes=variacao, variacaoLivreGB=variacao / 10**9,
                        percentualLiberado=100 * variacao / capacidade)


def retirar(alvo, indices, reserva, provar_depois):
    fontes = [Path(i) for i in indices] + [alvo]
    exigir(reserva.parent.stat().st_dev == alvo.stat().st_dev,
           "A reserva precisa estar no mesmo volume do ambiente.")
    reserva.mkdir(mode=0o700)
    pares = [(origem, reserva / str(n)) for n, origem in enumerate(fontes)]
    mapa = reserva / "origens.json"
    with mapa.open("x") as arquivo:
        json.dump([[str(origem), str(destino)] for origem, destino in pares], arquivo)
        arquivo.flush()
        os.fsync(arquivo.fileno())
    expurgando = reserva / "expurgando"
    restaurando = False
    anteriores = {}

    def interromper(numero, _frame):
        nonlocal restaurando
        if not restaurando:
            restaurando = True
            raise SystemExit(128 + numero)

    try:
        for numero in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            anteriores[numero] = signal.getsignal(numero)
            signal.signal(numero, interromper)
        for origem, destino in pares:
            origem.rename(destino)
        provar_depois()
        expurgando.touch(exist_ok=False)
    except BaseException:
        if os.path.lexists(expurgando):
            raise
        restaurando = True
        # Um sinal pode chegar entre o rename e o retorno a Python. Consulte o destino.
        for origem, destino in reversed(pares):
            if os.path.lexists(destino):
                exigir(not os.path.lexists(origem), f"Colisão ao restaurar. Confira {mapa}.")
                destino.rename(origem)
        mapa.unlink()
        reserva.rmdir()
        raise
    finally:
        for numero, anterior in anteriores.items():
            signal.signal(numero, anterior)
    # Uma reserva com o marcador pode conter arquivos parcialmente expurgados.
    shutil.rmtree(pares[-1][1])
    for _, destino in pares[:-1]:
        destino.unlink()
    mapa.unlink()
    expurgando.unlink()
    reserva.rmdir()


def main():
    exigir(sys.platform == "darwin", "A limpeza seletiva do uv requer macOS.")
    exigir(sys.version_info >= (3, 11), "A limpeza seletiva do uv requer Python 3.11 ou posterior.")
    parser = argparse.ArgumentParser()
    parser.add_argument("modo", choices=["prever", "aplicar"])
    args = parser.parse_args()
    entrada = json.load(sys.stdin)
    exigir(isinstance(entrada, dict), "Informe um objeto JSON.")
    plano = entrada if args.modo == "aplicar" else None
    config = entrada["selecao"] if plano is not None else entrada
    print(json.dumps(conferir(config, plano), indent=2))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired) as erro:
        sys.exit(str(erro))
