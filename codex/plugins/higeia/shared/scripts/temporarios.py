"""Reservas de arquivos descartáveis por sessão. Somente a biblioteca padrão POSIX."""
import fcntl
import hashlib
import json
import os
import re
import secrets
import shlex
import stat
import sys
import tempfile
import time
from contextlib import ExitStack
from pathlib import Path
from urllib.parse import unquote


NOME = re.compile(r"rascunho-[0-9a-f]{32}\.[A-Za-z0-9]{1,12}")
CHAVE = re.compile(r"[a-f0-9]{64}")
DIAS_PARADO = 7
DIRETORIO = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


def abrir_pasta(pilha, pai, nome, criar):
    if criar:
        try:
            os.mkdir(nome, 0o700, dir_fd=pai)
        except FileExistsError:
            pass
    fd = os.open(nome, DIRETORIO, dir_fd=pai)
    pilha.callback(os.close, fd)
    atributos = os.fstat(fd)
    if atributos.st_uid != os.getuid() or atributos.st_mode & 0o077:
        raise ValueError("A pasta de temporários precisa ser privada e pertencer ao usuário.")
    return fd


def atributos(fd, nome):
    try:
        return os.stat(nome, dir_fd=fd, follow_symlinks=False)
    except FileNotFoundError:
        return None


def rascunho(item):
    # Vale o nome reservado, aleatório e dentro da pasta privada. O inode não serve de
    # identidade: Write e Edit gravam em outro arquivo e o renomeiam por cima do reservado.
    return item is not None and stat.S_ISREG(item.st_mode) and item.st_uid == os.getuid()


def coletar(sessao, recibos, pasta, mensagem):
    resposta = unquote(mensagem)
    citados = []
    # O nome da pasta é único: qualquer menção a ela vale, menos o caminho inteiro de um rascunho, que cita só ele.
    pasta_citada = re.search(re.escape(pasta.name) + r"(?!/+rascunho-[0-9a-f]{32})", resposta)
    for recibo in os.listdir(recibos):
        estado, _, nome = recibo.partition(".")
        if estado not in ("fim", "reter") or not NOME.fullmatch(nome):
            continue
        captura = "coleta." + nome
        if rascunho(atributos(recibos, captura)):
            os.unlink(captura, dir_fd=recibos)  # Coleta anterior interrompida depois da captura.
        atual = atributos(sessao, nome)
        if not rascunho(atual):
            os.unlink(recibo, dir_fd=recibos)
            continue
        if estado == "reter":
            continue
        if nome[9:41] in resposta or pasta_citada:  # Os 32 caracteres aleatórios bastam, com ou sem extensão.
            os.rename(recibo, "reter." + nome, src_dir_fd=recibos, dst_dir_fd=recibos)
            citados.append(nome)
            continue
        if atributos(recibos, captura):
            print(f"Higeia: item preservado em .recibos/{captura}.", file=sys.stderr)
            continue
        # A captura tira o nome de circulação para conferir e apagar exatamente o mesmo arquivo.
        os.rename(nome, captura, src_dir_fd=sessao, dst_dir_fd=recibos)
        if os.path.samestat(atual, atributos(recibos, captura)):
            os.unlink(captura, dir_fd=recibos)
            os.unlink(recibo, dir_fd=recibos)
            continue
        # Um escritor externo trocou o arquivo durante a captura. Devolva-o e deixe para o próximo
        # Stop. O link não sobrescreve um terceiro que tenha surgido enquanto o nome estava livre.
        try:
            os.link(captura, nome, src_dir_fd=recibos, dst_dir_fd=sessao, follow_symlinks=False)
            os.unlink(captura, dir_fd=recibos)
        except OSError:
            print("Higeia: rascunho ainda em gravação. A limpeza fica para o próximo Stop.", file=sys.stderr)
    return citados


def duracao(sessao, recibos, caminho, pasta, reter):
    nome = os.path.basename(caminho)
    if not NOME.fullmatch(nome) or caminho not in (nome, str(pasta / nome)):
        raise ValueError("O caminho precisa pertencer a esta sessão.")
    destino, origem = ("reter.", "fim.") if reter else ("fim.", "reter.")
    if not rascunho(atributos(sessao, nome)):
        raise ValueError("O caminho reservado não guarda mais um arquivo comum desta conta.")
    if atributos(recibos, destino + nome):
        return
    if not atributos(recibos, origem + nome):
        raise ValueError("O arquivo está sem registro nesta sessão.")
    os.rename(origem + nome, destino + nome, src_dir_fd=recibos, dst_dir_fd=recibos)


def esvaziar(base, chave, sessao, recibos):
    if not os.listdir(recibos) and os.listdir(sessao) == [".recibos"]:
        os.rmdir(".recibos", dir_fd=sessao)
        os.rmdir(chave, dir_fd=base)


def marca(item):
    return [item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns, item.st_ctime_ns]


def paradas(base, chave, ficaram):
    """Rascunhos da sessão que ninguém reteve nem mexeu nos últimos DIAS_PARADO dias."""
    limite, achados = time.time() - DIAS_PARADO * 24 * 3600, []
    with ExitStack() as pilha:
        sessao = abrir_pasta(pilha, base, chave, False)
        recibos = abrir_pasta(pilha, sessao, ".recibos", False)
        itens = [(sessao, "", n) for n in sorted(os.listdir(sessao)) if n != ".recibos"]
        itens += [(recibos, "coleta.", n[7:]) for n in sorted(os.listdir(recibos)) if n.startswith("coleta.")]
        for fd, prefixo, nome in itens:
            atual = atributos(fd, prefixo + nome)
            if not NOME.fullmatch(nome) or not rascunho(atual):
                ficaram["outros"] += 1
            elif atributos(recibos, "reter." + nome):
                ficaram["retidos"] += 1
            elif max(atual.st_mtime, atual.st_ctime) > limite:
                ficaram["recentes"] += 1
            else:
                achados.append((chave, prefixo, nome, atual))
    return achados


def apagar(base, chave, achados, resultado):
    with ExitStack() as pilha:
        sessao = abrir_pasta(pilha, base, chave, False)
        recibos = abrir_pasta(pilha, sessao, ".recibos", False)
        for _, prefixo, nome, visto in achados:
            fd = recibos if prefixo else sessao
            atual = atributos(fd, prefixo + nome)
            if atual is None or marca(atual) != marca(visto):
                raise ValueError("Um arquivo mudou durante a limpeza.")
            os.unlink(prefixo + nome, dir_fd=fd)
            resultado["removidos"] += 1
            resultado["bytes"] += visto.st_blocks * 512
            if atributos(recibos, "fim." + nome) and not atributos(sessao, nome):
                os.unlink("fim." + nome, dir_fd=recibos)
        esvaziar(base, chave, sessao, recibos)


def sobras(raiz, plano=None):
    """Sem plano, mostra o que está parado em todas as sessões. Com o plano da prévia, apaga."""
    ficaram = {"retidos": 0, "recentes": 0, "outros": 0}
    resultado = {"pasta": str(raiz), "diasParado": DIAS_PARADO, "ficaram": ficaram}
    sessoes = {}
    with ExitStack() as pilha:
        pai = os.open(raiz.parent, DIRETORIO)
        pilha.callback(os.close, pai)
        try:
            base = abrir_pasta(pilha, pai, raiz.name, False)
            fcntl.flock(base, fcntl.LOCK_EX)
            chaves = sorted(filter(CHAVE.fullmatch, os.listdir(base)))
        except FileNotFoundError:
            chaves = []
        for chave in chaves:
            try:
                sessoes[chave] = paradas(base, chave, ficaram)
            except (OSError, ValueError):
                ficaram["outros"] += 1
        achados = [item for itens in sessoes.values() for item in itens]
        lista = json.dumps([[chave, prefixo, nome, marca(visto)] for chave, prefixo, nome, visto in achados])
        atual = hashlib.sha256(lista.encode()).hexdigest()[:16] if achados else None
        if plano is None:
            maiores = [{"caminho": str(raiz / chave / (".recibos" if prefixo else "") / (prefixo + nome)),
                        "bytes": visto.st_blocks * 512,
                        "parado": time.strftime("%Y-%m-%d", time.localtime(max(visto.st_mtime, visto.st_ctime)))}
                       for chave, prefixo, nome, visto in sorted(achados, key=lambda item: -item[3].st_blocks)[:40]]
            return {**resultado, "arquivos": len(achados), "bytes": sum(item[3].st_blocks * 512 for item in achados),
                    "plano": atual, "maiores": maiores}
        if plano != atual:
            raise ValueError("A lista mudou desde a prévia. Gere outra e mostre ao usuário.")
        resultado.update(removidos=0, bytes=0, falhas=[])
        for chave, itens in sessoes.items():
            try:
                if itens:
                    apagar(base, chave, itens, resultado)
            except (OSError, ValueError) as erro:
                resultado["falhas"].append({"pasta": str(raiz / chave), "erro": str(erro)})
        return resultado


def operar(raiz, chave, acao, arg=None):
    criar = acao == "novo"
    pasta = raiz / chave
    with ExitStack() as pilha:
        pai = os.open(raiz.parent, DIRETORIO)
        pilha.callback(os.close, pai)
        try:
            base = abrir_pasta(pilha, pai, raiz.name, criar)
            # O lock do SO é liberado se o hook cair. Abrange reservar, reter e limpar.
            fcntl.flock(base, fcntl.LOCK_EX)
            sessao = abrir_pasta(pilha, base, chave, criar)
            recibos = abrir_pasta(pilha, sessao, ".recibos", criar)
        except FileNotFoundError:
            if acao in ("listar", "limpar"):
                return []
            raise
        if criar:
            extensao = arg or "tmp"
            if not re.fullmatch(r"[A-Za-z0-9]{1,12}", extensao):
                raise ValueError("Extensão inválida.")
            nome = "rascunho-" + secrets.token_hex(16) + "." + extensao
            for fd, item in ((recibos, "fim." + nome), (sessao, nome)):
                os.close(os.open(item, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=fd))
            return str(pasta / nome)
        if acao in ("reter", "liberar"):
            duracao(sessao, recibos, arg, pasta, acao == "reter")
        elif acao == "listar":
            arquivos = []
            for nome in sorted(os.listdir(sessao)):
                if nome == ".recibos":
                    continue
                atual = atributos(sessao, nome)
                estado = "sem registro"
                for prefixo, descricao in [("fim.", "descartável"), ("reter.", "retido")]:
                    if rascunho(atual) and atributos(recibos, prefixo + nome):
                        estado = descricao
                        break
                arquivos.append({"caminho": str(pasta / nome), "estado": estado})
            return arquivos
        elif acao == "limpar":
            citados = coletar(sessao, recibos, pasta, arg)
            esvaziar(base, chave, sessao, recibos)
            return citados


def principal():
    runtime, *args = sys.argv[1:]
    raiz = Path(tempfile.gettempdir()).resolve() / f"higeia-sessoes-{os.getuid()}"
    if runtime == "sobras" and len(args) < 2:
        print(json.dumps(sobras(raiz, *args), ensure_ascii=False, indent=1))
        return
    if runtime not in ("claude", "codex"):
        raise ValueError("Cliente desconhecido.")
    if args:
        if len(args) < 2:
            raise ValueError("Informe a chave e a operação da sessão.")
        chave, acao, *resto = args
        if (not CHAVE.fullmatch(chave) or acao not in ("novo", "reter", "liberar", "listar")
                or len(resto) not in {"novo": (0, 1), "listar": (0,), "reter": (1,), "liberar": (1,)}[acao]):
            raise ValueError("Reserva ou operação inválida.")
        saida = operar(raiz, chave, acao, next(iter(resto), None))
        if saida is not None:
            print(json.dumps(saida, ensure_ascii=False) if isinstance(saida, list) else saida)
        return
    entrada = sys.stdin.buffer.read(1024 * 1024 + 1)
    if len(entrada) > 1024 * 1024:
        raise ValueError("Evento excedeu o limite de leitura.")
    evento = json.loads(entrada)
    if not isinstance(evento, dict):
        raise ValueError("Evento inválido.")
    sid = evento.get("session_id")
    if not isinstance(sid, str) or not 0 < len(sid) <= 512:
        raise ValueError("Identificador de sessão ausente ou inválido.")
    chave = hashlib.sha256((runtime + "\0" + sid).encode()).hexdigest()
    tipo = evento.get("hook_event_name")
    if tipo == "SessionStart":
        if runtime == "claude" and evento.get("scratchpad_dir"):
            return  # O cliente já deu à sessão uma pasta temporária própria e a instrução de uso.
        itens = operar(raiz, chave, "listar")
        comando = shlex.join(["env", "TMPDIR=" + str(raiz.parent), "python3", "-I", "-S", "-B",
                              str(Path(__file__).resolve()), runtime, chave])
        contexto = (f"Higeia: para cada arquivo descartável deste turno execute {comando} novo [extensão] "
                    "(omita os colchetes). Escreva no caminho devolvido. O Stop limpa a reserva automaticamente. "
                    "Para trabalho em segundo plano ou entre turnos, use o mesmo comando com reter CAMINHO antes de iniciar "
                    "e liberar CAMINHO quando terminar. Grave entregas no destino final ou mova-as para lá antes de concluir. "
                    "Use listar para revisar a área desta sessão. Preserve arquivos de origem desconhecida.")
        if itens:
            contexto += f" Há {len(itens)} arquivo(s) anterior(es) na área {raiz / chave}. Confira a continuidade."
        print(json.dumps({"hookSpecificOutput": {"hookEventName": tipo, "additionalContext": contexto}}))
    elif tipo == "Stop":
        mensagem = evento.get("last_assistant_message")
        if not isinstance(mensagem, str) or evento.get("background_tasks") or evento.get("session_crons"):
            return
        citados = operar(raiz, chave, "limpar", mensagem)
        if citados and not evento.get("stop_hook_active"):
            print(json.dumps({"decision": "block", "reason":
                "Higeia reteve um rascunho citado na resposta. Copie a entrega ao destino permanente do pedido, "
                "confira a cópia e atualize o link. Libere o original quando a entrega estiver confirmada."}))


if __name__ == "__main__":
    try:
        principal()
    except (OSError, ValueError, TypeError) as exc:
        print(f"Higeia: {exc}", file=sys.stderr)
        sys.exit(1)
