#!/usr/bin/env python3
"""Persistência local do ritual diário. JSON pelo stdin, sem acesso à plataforma."""
import csv
import hashlib
import io
import json
import os
import re
import sys
import tempfile
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from itertools import zip_longest
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

NIVEIS = {"anuncios": "meta_ad_id", "conjuntos": "meta_adset_id", "campanhas": "meta_campaign_id"}
COBERTURAS = {"completa", "parcial", "indisponivel"}
PASTA = Path("inteligencia/analises-diarias")
FALHAS = (OSError, KeyError, TypeError, ValueError, OverflowError, AttributeError, csv.Error)
NOME_DE_CAMPO = r"[^\s:#-][^:\r\n]*?"


def exigir(ok, motivo):
    if not ok:
        raise ValueError(motivo)


def motivo_de(erro):
    return "fuso desconhecido ou base IANA indisponível" if isinstance(erro, ZoneInfoNotFoundError) else str(erro)


def texto(s):
    exigir(isinstance(s, str) and s.strip() == s and s and len(s.splitlines()) == 1
           and "\0" not in s, "esperado texto não vazio em uma linha")
    return s


def serializar(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":")).encode()


def hash_de(b):
    return hashlib.sha256(b).hexdigest() if b is not None else None


def data(s):
    d = date.fromisoformat(s)
    exigir(d.isoformat() == s, "use AAAA-MM-DD")
    return d


def chave(e):
    cobertura = e.get("cobertura", "completa")
    exigir(cobertura in COBERTURAS, "cobertura inválida")
    return hash_de(serializar([texto(e["conta"]), str(data(e["dia_referencia"])), cobertura]))


def recorte(e):
    zona = ZoneInfo(texto(e["fuso"]))
    instante = (datetime.fromisoformat(e["agora"].replace("Z", "+00:00"))
                if "agora" in e else datetime.now(timezone.utc))
    exigir(instante.utcoffset() is not None, "instante sem offset")
    hoje = instante.astimezone(zona).date()
    ontem = hoje - timedelta(days=1)
    dia = data(e.get("dia_referencia", str(ontem)))
    cobertura = e.get("cobertura", "completa")
    exigir(cobertura in COBERTURAS and (dia <= ontem or (dia == hoje and cobertura == "parcial")),
           "dia futuro, aberto ou cobertura inválida")
    exigir(re.fullmatch("[A-Z]{3}", e["moeda"]), "moeda inválida")
    return dict(conta=texto(e["conta"]), fuso=zona.key, moeda=e["moeda"], agora=instante.isoformat(),
                data_execucao=str(hoje), dia_referencia=str(dia), cobertura=cobertura,
                inicio_mtd=str(dia.replace(day=1)), fim_mtd=str(dia), atraso_dias=max(0, (ontem-dia).days))


def alvo(p):
    nivel, slug = p["nivel"], texto(p["slug"])
    exigir(nivel in NIVEIS and re.fullmatch(r"[\w][\w.-]*", slug) and not slug.startswith("_")
           and not slug.upper().startswith("README"), "destino do registry inválido")
    return nivel, slug


def atribuicao(valor):
    janela = " ".join(texto(valor).casefold().split())
    m = re.fullmatch(r"(?:(\d+)\s*(?:d|dias?) (clique|visualização)|(clique|visualização) (\d+)\s*(?:d|dias?))", janela)
    if m:
        return f"{m[1] or m[4]}d {m[2] or m[3]}"
    return janela


def normalizar(e):
    r = e["recorte"]
    exigir(r == recorte(r), "recorte alterado")
    for campo in ("fonte", "origem", "financeiro"):
        texto(e[campo])
    exigir(isinstance(e["relatorio"], str) and e["relatorio"].strip(), "relatório vazio")
    completa = r["cobertura"] == "completa"
    exigir(isinstance(e["anuncios"], list) and isinstance(e["propostas"], list), "listas inválidas")
    exigir(completa or not e["propostas"], "cobertura insuficiente para gravar propostas")
    exigir(completa or not e["anuncios"], "série exige dia completo")
    anuncios = {}
    for a in e["anuncios"]:
        i = texto(a["id"])
        exigir(i not in anuncios, "anúncio repetido")
        for campo in ("gasto_centavos", "compras"):
            exigir(type(a[campo]) is int and a[campo] >= 0, campo + " inválido")
        if "ctr" in a:
            exigir("ctr_pct" not in a or a["ctr"] == a["ctr_pct"], "CTR ambíguo")
            a["ctr_pct"] = a.pop("ctr")
        anuncios[i] = a
    dia = e["dia"]
    exigir(not completa or dia is not None, "dia sem conferência")
    for nome in ("dia", "mtd", "perda"):
        item = e[nome]
        if item is None:
            continue
        exigir(all(item[k] == r[k] for k in ("conta", "moeda", "fuso"))
               and item["fim"] == r["dia_referencia"] and data(item["inicio"]) <= data(item["fim"]),
               "recorte incompatível em " + nome)
        if nome != "perda":
            exigir(item["inicio"] == (r["inicio_mtd"] if nome == "mtd" else r["dia_referencia"]),
                   "início incompatível em " + nome)
        item["atribuicao"] = atribuicao(item["atribuicao"])
        for campo in ("gasto_centavos", "compras"):
            exigir(type(item[campo]) is int and item[campo] >= 0, "total inválido de " + campo)
        exigir(item["alerta_perda"] is None or type(item["alerta_perda"]) is bool, "alerta inválido")
        if dia is not None:
            exigir(item["atribuicao"] == dia["atribuicao"], "atribuição divergente")
    if completa:
        elegiveis, suspensos = dia["elegiveis"], dia["suspensos"]
        exigir(isinstance(elegiveis, dict) and isinstance(suspensos, dict)
               and set(elegiveis).isdisjoint(suspensos)
               and set(anuncios) == set(elegiveis) | set(suspensos), "cobertura de IDs divergente")
        for campo in ("gasto_centavos", "compras"):
            exigir(sum(a[campo] for a in anuncios.values()) == dia[campo], "total divergente de " + campo)
            if e["mtd"] is not None:
                exigir(e["mtd"][campo] >= dia[campo], "mtd inferior ao dia em " + campo +
                       ", suspenda o acumulado e refaça com mtd null")
    propostas = {}
    for p in e["propostas"]:
        nivel, slug = alvo(p)
        i = texto(p["id"])
        if nivel == "anuncios":
            exigir(i in dia["elegiveis"] and i not in dia["suspensos"], "parecer suspenso")
        exigir(p["acao"] in ("manter", "pausar", "escalar", "reverter-degrau", "observar", "revisar"),
               "ação inválida")
        if p["acao"] == "escalar":
            exigir(not any(e[k] and e[k]["alerta_perda"] for k in ("dia", "mtd", "perda")),
                   "alerta de perda exige revisão")
        texto(p["motivo"])
        exigir((nivel, slug) not in propostas, "destino repetido")
        propostas[nivel, slug] = p
    versao = e.get("versao_fonte")
    exigir(versao is None or (type(versao) is int and versao > 0), "versao_fonte inválida")
    evidencias = e.get("evidencias", {})
    exigir(isinstance(evidencias, dict), "evidências inválidas")
    if not completa and not evidencias:
        # Sem fatos conciliados a extração é a única evidência disponível.
        evidencias = {"extracao": e["fonte"]}
    referencias = e.get("referencias", {})
    exigir(isinstance(referencias, dict) and all(data(d) < data(r["dia_referencia"]) for d in referencias),
           "referências devem ser de dias anteriores")
    return dict(anuncios=[anuncios[k] for k in sorted(anuncios)],
                propostas=[propostas[k] for k in sorted(propostas)],
                financeiro=e["financeiro"], dia=dia, mtd=e["mtd"], perda=e["perda"],
                parametros=e.get("parametros", {}), referencias=referencias,
                versao_fonte=versao, evidencias=evidencias)


def decisao(p):
    return {k: v for k, v in p.items() if k != "motivo"} if p else None


def sem_nulos(obj):
    if isinstance(obj, dict):
        return {k: sem_nulos(v) for k, v in obj.items() if v is not None}
    if isinstance(obj, list):
        return [sem_nulos(v) for v in obj]
    if isinstance(obj, float) and obj.is_integer():
        return int(obj)
    return obj


def base_financeira(fonte, moeda):
    # Só unifique rótulos quando caminho e versão estiverem inequívocos.
    caminho, _, rotulo = fonte.partition(".md ")
    versoes = re.findall(r"\bv\d+\b", rotulo)
    if len(versoes) == 1 and (rotulo == f"{versoes[0]} {moeda}" or
                              re.fullmatch(r"\([\w ]+ v\d+\)", rotulo)):
        return f"{caminho}.md {versoes[0]}"
    return fonte


def parametros_por_id(params):
    """Uma única representação para janela agregada ou entrada individual da régua."""
    exigir(isinstance(params, dict), "parametros inválidos")
    janelas = params.get("janelas", {})
    exigir(isinstance(janelas, dict), "janelas inválidas")
    individuais = {k: v for k, v in params.items() if isinstance(v, dict) and "entrada" in v}
    if not individuais and not janelas:
        return params
    exigir(not (individuais and janelas), "janelas ambíguas")
    saida = {k: v for k, v in params.items()
             if k not in individuais and k not in ("config", "reguas", "janelas", "meta_mensal_venda_centavos")}
    if "meta_mensal_venda_centavos" in params:
        saida["meta_centavos"] = params["meta_mensal_venda_centavos"]
    saida["janelas"] = {}
    for i, j in (individuais or janelas).items():
        entrada = j.get("entrada", {})
        reguas = dict(entrada.get("reguas", params.get("reguas", {})))
        reguas.pop("fonte", None)  # identidade em financeiro
        janela = {k: v for k, v in j.items() if k not in ("entrada", "fonte_edicao", "fonte_aumento", "criterio_backlog")}
        janela.update(reguas=reguas, config=j.get("config", params.get("config", {})))
        if entrada:
            if "janela_dias" in entrada:
                janela["dias_efetivos"] = entrada["janela_dias"]
            if "dias_desde_ultima_edicao" in entrada:
                janela["ultima_edicao"] = str(data(j["fim"]) - timedelta(days=entrada["dias_desde_ultima_edicao"]))
            janela["compras"] = entrada["conversoes"]
            janela["gasto_centavos"] = round(entrada["gasto"] * 100)
            if "receita" in entrada:
                janela["receita_centavos"] = round(entrada["receita"] * 100)
        saida["janelas"][i] = janela
    return saida


def identidade(fatos):
    # Origem, versão da extração e texto são auditados separadamente.
    valores = {k: fatos[k] for k in ("anuncios", "referencias", "evidencias")}
    valores["propostas"] = [decisao(p) for p in fatos["propostas"]]
    valores["parametros"] = parametros_por_id(fatos["parametros"])
    valores["financeiro"] = base_financeira(fatos["financeiro"], (fatos["dia"] or {}).get("moeda", ""))
    for k in ("dia", "mtd", "perda"):
        if fatos[k]:
            item = dict(fatos[k])
            for auditado in ("fonte_plataforma", "alerta_perda_motivo"):
                item.pop(auditado, None)
            if not item.get("suspensos") and item.get("gasto_venda_centavos") == item["gasto_centavos"]:
                item.pop("gasto_venda_centavos")
            valores[k] = item
    return sem_nulos(valores)


def assinar(fatos):
    return hash_de(serializar(identidade(fatos)))


def ultimo_aumento(params, i):
    """[data] do último aumento, ou [] se ninguém informou. Null escrito é a confirmação de que não houve."""
    janela = params.get("janelas", params)[i]
    if "ultimo_aumento" in janela:
        return [janela["ultimo_aumento"]]
    entrada = janela.get("entrada", {})
    if "dias_desde_ultimo_degrau" not in entrada:
        return []
    dias = entrada["dias_desde_ultimo_degrau"]
    return [None if dias is None else str(data(janela["fim"]) - timedelta(days=dias))]


def representacoes_equivalentes(a, b):
    # A entrada da régua por ID e o consolidado podem ter detalhes
    # complementares. Um conflito em qualquer valor comum exige revisão.
    if ("janelas" in a["parametros"]) == ("janelas" in b["parametros"]):
        return False
    x, y = identidade(a), identidade(b)

    def comuns(p, q, opcionais):
        for k in opcionais:
            if k not in p or k not in q:
                p.pop(k, None)
                q.pop(k, None)

    for p, q in zip(x["anuncios"], y["anuncios"]):
        comuns(p, q, ("alcance", "verba_diaria_centavos", "roas", "cpa_centavos"))
    u, v = x["parametros"].get("janelas", {}), y["parametros"].get("janelas", {})
    for i in u.keys() & v.keys():
        # Antes de tirar os nulos: aqui null e data são respostas diferentes.
        informados = [ultimo_aumento(f["parametros"], i) for f in (a, b)]
        if all(informados) and informados[0] != informados[1]:
            return False
        comuns(u[i], v[i], ("checkpoint_centavos", "receita_centavos", "ultimo_aumento"))
        comuns(u[i]["config"], v[i]["config"], ("dias_adicionais_degrau", "piso_reversao_sem_venda"))
    return x == y


def totais(fatos):
    return [(a["id"], a["gasto_centavos"], a["compras"]) for a in fatos["anuncios"]]


def seguro(base, relativo):
    p = base / relativo
    exigir(p.is_relative_to(base) and p.resolve() == p and not p.is_symlink(),
           "caminho externo, ambíguo ou simbólico")
    return p


def trocar(p, conteudo):
    p.parent.mkdir(parents=True, exist_ok=True)
    f = tempfile.NamedTemporaryFile(dir=p.parent, delete=False)
    tmp = Path(f.name)
    try:
        with f:
            f.write(conteudo)
            f.flush()
            os.fsync(f.fileno())
        if p.exists():
            tmp.chmod(p.stat().st_mode & 0o777)
        os.replace(tmp, p)
    finally:
        tmp.unlink(missing_ok=True)


@contextmanager
def exclusiva(p):
    # O SO libera a trava até quando o processo morre. Não remover o arquivo da trava.
    with p.open("a+b") as f:
        if os.name == "nt":
            import msvcrt
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX)
        yield


def ficha(b):
    linhas = b.decode().splitlines(keepends=True)
    exigir(linhas and linhas[0].strip() == "---", "ficha sem frontmatter")
    campos, repetidos = {}, set()
    for i, linha in enumerate(linhas[1:], 1):
        if linha.strip() == "---":
            return linhas, campos, i, repetidos
        # O nome vai até o primeiro dois-pontos: coluna própria pode ter hífen, espaço ou sinal. Comentário,
        # item de lista e linha recuada não são campo.
        m = re.match(rf"^({NOME_DE_CAMPO})\s*:\s*(.*)$", linha)
        if m:
            k, v = m[1], m[2].strip()
            if k in campos:
                repetidos.add(k)
            if len(v) >= 2 and v[0] == v[-1] and v[0] in "'\"":
                v = v[1:-1]
            campos[k] = (i, "" if v in ("null", "~") else v)
    raise ValueError("frontmatter aberto")


def indice(b, coluna):
    # Preserva células e bytes de registros alheios, inclusive linhas sem ficha.
    linhas = b.decode().splitlines(keepends=True)
    # O Excel põe uma marca invisível (BOM) no começo: ela fica no arquivo e sai só da leitura.
    leitor = csv.reader([l.removeprefix("\ufeff") for l in linhas], strict=True)
    cab = next(leitor, [])
    exigir(len(set(cab)) == len(cab) and {"slug", coluna, "atualizado_em"} <= set(cab),
           f"o cabeçalho precisa de slug, {coluna} e atualizado_em, separados por vírgula e sem repetir coluna")
    registros, ids = {}, set()
    inicio = leitor.line_num
    for row in leitor:
        if not any(row):  # linha em branco, ou só com vírgulas, fica no arquivo e não é registro
            inicio = leitor.line_num
            continue
        exigir(len(row) == len(cab), f"linha CSV {leitor.line_num} com {len(row)} valores para {len(cab)} colunas"
               + (". Texto com vírgula vai entre aspas" if len(row) > len(cab) else ""))
        campos = dict(zip(cab, row))
        exigir(campos["slug"], f"linha CSV {leitor.line_num} sem slug")
        slug, i = texto(campos["slug"]), campos[coluna]
        exigir(slug not in registros and (not i or i not in ids), f"slug ou ID repetido na linha {slug}")
        registros[slug] = (inicio, leitor.line_num, campos)
        if i:
            ids.add(i)
        inicio = leitor.line_num
    return linhas, registros


def linha_csv(campos, quebra):
    saida = io.StringIO(newline="")
    csv.writer(saida, lineterminator=quebra).writerow(campos.values())
    return saida.getvalue()


def abrir(nome, interpretar, *args):
    try:
        return interpretar(*args)
    except (ValueError, csv.Error) as erro:
        raise ValueError(f"{nome}: {erro}") from erro


def projetar(base, plano, conferir=False, previstos=None):
    """Prepara todas as edições em memória. Na retomada, aceita antes ou depois exatos."""
    # Na recuperação valide também a cadeia anterior contra a ficha e o índice
    # que ficarão no disco, mesmo se só um dos dois já tiver sido substituído.
    def ler(p):
        if previstos and p in previstos:
            return previstos[p]
        exigir(p.is_file(), f"falta {p.relative_to(base).as_posix()}. O modelo do índice e da ficha é o template "
               "registry.md do Hermes, que um projeto novo recebe em registry/README.md")
        return p.read_bytes()

    arquivos = {}
    indices = {}
    r = plano["recorte"]
    for item in plano["entradas"]:
        nivel, slug = alvo(item)
        coluna = NIVEIS[nivel]
        pasta = Path("registry") / nivel
        md = seguro(base, pasta / (slug + ".md"))
        idx = seguro(base, pasta / "_indice.csv")
        nome_md, nome_idx = (p.relative_to(base).as_posix() for p in (md, idx))
        if idx not in indices:
            indices[idx] = abrir(nome_idx, indice, ler(idx), coluna)
        linhas_csv, registros = indices[idx]
        exigir(slug in registros, f"falta a linha {slug} em {nome_idx}")
        ini, fim, row = registros[slug]
        linhas, fm, separador, repetidos = abrir(nome_md, ficha, ler(md))
        repetidos = sorted(repetidos & row.keys())  # os outros campos não interessam aqui
        exigir(not repetidos, f"{nome_md}: campo repetido no cabeçalho: {', '.join(repetidos)}. Deixe uma linha só")
        faltam = [k for k in ("slug", coluna, "atualizado_em") if k not in fm]
        exigir(not faltam, f"{nome_md}: falta no cabeçalho {', '.join(faltam)}")
        exigir(row[coluna] == item["id"] == fm[coluna][1] and fm["slug"][1] == slug,
               f"identidade divergente: slug e {coluna} precisam ser os mesmos na proposta, em {nome_md} e em {nome_idx}")
        for k, v in row.items():
            if k != "atualizado_em" or conferir or "hashes" not in plano:
                exigir(fm.get(k, (0, ""))[1] == v, f"ficha e índice divergem em {k}. " + (
                       f"Grave o mesmo valor no cabeçalho de {nome_md} e na linha {slug} de {nome_idx}"
                       if re.fullmatch(NOME_DE_CAMPO, k) else
                       f"Troque o nome da coluna em {nome_idx}: na ficha ele não pode ter dois-pontos nem começar com # ou hífen"))
        titulos = [i for i, l in enumerate(linhas) if i > separador and l.strip() == "## Histórico"]
        exigir(len(titulos) <= 1, f"{nome_md} tem mais de um ## Histórico")
        pos = titulos[0] + 1 if titulos else len(linhas)
        fim_hist = next((i for i in range(pos, len(linhas)) if linhas[i].startswith("## ")), len(linhas))
        entrada = item["linha"]
        presentes = sum(l.rstrip("\r\n") == entrada for l in linhas[pos:fim_hist])
        if conferir:
            exigir(presentes == 1, f"o Histórico de {nome_md} precisa ter uma vez, sem mudança, a linha: {entrada}")
            continue
        quebra = "\r\n" if linhas[0].endswith("\r\n") else "\n"
        if not presentes:
            if not titulos:
                linhas.extend([quebra, "## Histórico" + quebra])
                fim_hist = len(linhas)
            if not linhas[fim_hist - 1].endswith("\n"):
                linhas[fim_hist - 1] += quebra
            linhas.insert(fim_hist, entrada + quebra)
        i, anterior = fm["atualizado_em"]
        atualizado = str(max(data(anterior), data(r["data_execucao"]))) if anterior else r["data_execucao"]
        if anterior != atualizado:
            linhas[i] = "atualizado_em: " + atualizado + quebra
        arquivos[md] = "".join(linhas).encode()
        if row["atualizado_em"] != atualizado:
            row["atualizado_em"] = atualizado
            quebra_csv = "\r\n" if linhas_csv[fim-1].endswith("\r\n") else "\n"
            linhas_csv[ini] = linha_csv(row, quebra_csv)
            for i in range(ini+1, fim):
                linhas_csv[i] = ""
    for idx, (linhas, _) in indices.items():
        arquivos[idx] = "".join(linhas).encode()
    return arquivos


def leitura(p):
    return p.read_bytes() if p.exists() else None


def conteudo(plano):
    # Ordem fixa: o registro relido do JSON não guarda a ordem em que o recorte chegou.
    r = dict(sorted(plano["recorte"].items()))
    cab = dict(tipo="analise-diaria", chave_diaria=chave(r), id_operacao=plano["id"], **r, origem=plano["origem"], fonte=plano["fonte"],
               revisao=plano["revisao"], anterior=plano["anterior"])
    campos = "".join(f"{k}: {serializar(v).decode()}\n" for k, v in cab.items())
    return ("---\n" + campos + "---\n\n" + plano["texto"] + "\n").encode()


def arquivo_de_notas(r):
    return (PASTA / (r["data_execucao"] + "-notas.md")).as_posix()


def sem_ordem(relatorio):
    # Até a 2.x o cabeçalho saía na ordem em que o recorte chegava: ordem diferente não é edição.
    cabecalho, _, corpo = relatorio.partition(b"\n---\n")
    return sorted(cabecalho.split(b"\n")), corpo


def verificar(base, plano, previstos=None):
    rel = plano["relatorio"]
    atual, gravado = leitura(seguro(base, rel)), conteudo(plano)
    exigir(atual is not None, f"falta o relatório {rel}. Traga o arquivo de volta do backup ou do histórico do projeto")
    (cab, corpo), (cab_gravado, corpo_gravado) = sem_ordem(atual), sem_ordem(gravado)
    if (cab, corpo) != (cab_gravado, corpo_gravado):
        # Cabeçalho antigo, só em outra ordem, não é a edição: a linha está no corpo, depois dele e do `---`.
        a, b, inicio = (corpo, corpo_gravado, len(cab) + 2) if cab == cab_gravado else (atual, gravado, 1)
        linha = next(n for n, (x, y) in enumerate(zip_longest(a.split(b"\n"), b.split(b"\n")), inicio) if x != y)
        raise ValueError(f"o relatório {rel} foi editado depois de gravado, a partir da linha {linha}. "
                         f"Desfaça a edição e leve a nota para {arquivo_de_notas(plano['recorte'])}")
    projetar(base, plano, conferir=True, previstos=previstos)


def chaves_orfas(base, pasta):
    # A perda do registro auxiliar não transforma um relatório gerenciado em legado.
    orfas = {}
    destinos = {p.name.rsplit("-", 1)[0] for p in pasta.glob("*-*") if p.suffix in (".json", ".pendente")}
    for p in sorted(seguro(base, PASTA).glob("*.md")):
        with seguro(base, p).open("rb") as f:
            cab = f.read(256)
        m = re.match(rb'---\ntipo: "analise-diaria"\nchave_diaria: "([a-f0-9]{64})"\nid_operacao: "([a-f0-9]{64})"', cab)
        if m and (m[1] + b"-" + m[2][:16]).decode() not in destinos:
            orfas[m[1].decode()] = p.relative_to(base).as_posix()
    return orfas


def sem_registro(relatorio):
    return (f"o relatório {relatorio} está sem registro em .hermes-diaria. Traga essa pasta de volta do backup ou da "
            "outra máquina. Se ela se perdeu, siga Destravar no ritual.md")


def nome_registro(k, plano, b):
    return f"{k}-{plano['id'][:16]}-{hash_de(b)}"


def registros(base, pasta, k):
    """A cadeia de revisões como está em .hermes-diaria, sem abrir os arquivos que ela gravou."""
    planos = []
    for p in pasta.glob(k + "-*"):
        b = seguro(base, p).read_bytes()
        plano = json.loads(b)
        exigir(p.suffix in (".json", ".pendente") and p.stem == nome_registro(k, plano, b),
               "registro divergente ou corrompido")
        exigir(chave(plano["recorte"]) == k, "registro de outro recorte")
        planos.append((plano, p))
    anterior = None
    planos.sort(key=lambda par: par[0]["revisao"])
    for n, (plano, p) in enumerate(planos, 1):
        exigir(plano["revisao"] == n and plano["anterior"] == anterior,
               "revisões concorrentes ou incompletas, reconciliar")
        if p.suffix == ".pendente":
            exigir(n == len(planos), "pendência anterior à revisão")
        anterior = plano["id"]
    return planos


def conferir_gravados(base, planos, previstos=None):
    # Uma revisão interrompida pode ter atualizado a ficha antes do índice.
    if planos and planos[-1][1].suffix != ".pendente":
        for plano, _ in planos:
            verificar(base, plano, previstos)


def historico(base, pasta, k):
    planos = registros(base, pasta, k)
    conferir_gravados(base, planos)
    return planos


def resumo(plano):
    return {k: v for k, v in plano.items() if k not in ("texto", "hashes", "entradas", "assinatura")}


def preparar(base, e, fatos, anterior):
    r = e["recorte"]
    dia = r["dia_referencia"]
    execucao = r["data_execucao"]
    revisao = anterior["revisao"] + 1 if anterior else 1
    assinatura = assinar(fatos)
    pai = anterior["id"] if anterior else None
    identificador = hash_de(serializar([chave(r), pai, assinatura]))
    destino = PASTA / (execucao + ".md")
    if revisao > 1 or r["cobertura"] != "completa" or seguro(base, destino).exists():
        destino = PASTA / f"{execucao}-{r['cobertura']}-{identificador[:12]}.md"
    exigir(not seguro(base, destino).exists(), "relatório já ocupado, conferir legado")
    novas = {alvo(p): p for p in fatos["propostas"]}
    antigas = {alvo(p): p for p in anterior["propostas"]} if anterior else {}
    entradas = []
    for destino_ficha in sorted(novas.keys() | antigas.keys()):
        nova, antiga = novas.get(destino_ficha), antigas.get(destino_ficha)
        if decisao(nova) == decisao(antiga):
            continue
        if nova and antiga:
            exigir(nova["id"] == antiga["id"], "ID da ficha mudou")
        msg = f"- {execucao} · diário {dia} · "
        if antiga:
            msg += f"Superada a proposta anterior ({antiga['acao']}). "
        if nova:
            msg += f"Proposta para decisão humana — {nova['acao']} ({nova['motivo']}). "
        entradas.append(dict(nova or antiga, linha=msg + f"[{identificador}] {destino.as_posix()}"))
    texto_relatorio = (e["relatorio"] + "\n\nNão edite este arquivo: qualquer mudança bloqueia a leitura do dia. Anote sobre o dia "
                       f"em {arquivo_de_notas(r)} e sobre um anúncio no Histórico da ficha.")
    if anterior:
        # O mesmo critério que abre a revisão: campo que uma versão nova passou a devolver não é mudança.
        agora, antes = (dict(identidade(f), versao_fonte=f.get("versao_fonte")) for f in (fatos, anterior))
        mudancas = [campo for campo in fatos if agora.get(campo) != antes.get(campo)]
        texto_relatorio = (f"Revisão {revisao} de {anterior['relatorio']} · "
                           f"{anterior['fonte']} → {e['fonte']}. Mudou {', '.join(mudancas)}.\n\n"
                           + texto_relatorio)
    plano = dict(fatos, id=identificador, anterior=pai, assinatura=assinatura, recorte=r,
                 revisao=revisao, relatorio=destino.as_posix(), texto=texto_relatorio,
                 fonte=e["fonte"], origem=e["origem"], entradas=entradas)
    saidas = projetar(base, plano)
    saidas[seguro(base, destino)] = conteudo(plano)
    plano["hashes"] = {p.relative_to(base).as_posix(): [hash_de(leitura(p)), hash_de(b)]
                       for p, b in saidas.items()}
    return plano


def concluir(base, plano, pendente, anteriores):
    # Pré-condições de TODOS os destinos antes de retomar, inclusive o índice compartilhado.
    rel = Path(plano["relatorio"])
    exigir(rel.parent == PASTA and rel.suffix == ".md", "destino do relatório inválido")
    # Antes de projetar: a conferência entre ficha e índice mandaria copiar a mudança para o outro arquivo.
    for nome, hashes in plano["hashes"].items():
        exigir(hash_de(leitura(seguro(base, nome))) in hashes,
               f"{nome} mudou com uma gravação pendente. Guarde a mudança à parte, desfaça a edição (ou traga o "
               "arquivo de volta), rode retomar e só então refaça a mudança")
    relatorio = seguro(base, rel)
    saidas = {relatorio: conteudo(plano), **projetar(base, plano)}
    gravar = []
    for p, b in saidas.items():
        antes, depois = plano["hashes"][p.relative_to(base).as_posix()]
        atual = leitura(p)
        # Até a 2.x o hash do relatório guardava a ordem em que o recorte chegava. O conteúdo é o mesmo.
        so_a_ordem = p == relatorio and (atual is None or sem_ordem(atual) == sem_ordem(b))
        exigir(hash_de(b) == depois or so_a_ordem,
               "outra versão do plugin começou esta gravação pendente. Retome com a mesma versão")
        if hash_de(atual) != depois:
            gravar.append((p, b, antes))
    def conferir_cadeia(previstos=None):
        for anterior, _ in anteriores:
            verificar(base, anterior, previstos)
        exigir(referencias_vigentes(base, pendente.parent, plano["recorte"]["conta"],
                                    plano["referencias"], previstos=previstos),
               "referência mudou durante a pendência")

    conferir_cadeia(saidas)
    for p, b, antes in gravar:
        exigir(hash_de(leitura(p)) == antes, "destino mudou durante a gravação")
        trocar(p, b)
    verificar(base, plano)
    conferir_cadeia()
    os.replace(pendente, pendente.with_suffix(".json"))
    return dict(resumo(plano), estado="concluido")


def referencias_vigentes(base, pasta, conta, referencias, orfas=(), previstos=None, cache=None, bloqueios=None):
    # Caminhe só pelas dependências declaradas, sem exigir que o agente copie
    # todas as arestas. O cache dura uma consulta, sob a mesma trava.
    # Com `bloqueios` (a série), a base que não dá para ler fica anotada ali e a caminhada segue.
    # O cache guarda o ID de cada dia já conferido e as bases travadas abaixo dele.
    pilha = list(referencias.items())
    vistos = set()
    while pilha:
        dia, esperado = pilha.pop()
        k = chave(dict(conta=conta, dia_referencia=dia))
        if k in orfas:
            if bloqueios is None:
                return False
            bloqueios[dia] = sem_registro(orfas[k])
            continue
        if cache is not None and k in cache:
            vigente, travadas = cache[k]
            if vigente != esperado:
                return False
            bloqueios.update(travadas)
            continue
        if (k, texto(esperado)) in vistos:
            continue
        planos = None
        try:
            planos = registros(base, pasta, k)
            conferir_gravados(base, planos, previstos)
        except FALHAS as erro:
            if bloqueios is None:
                raise
            bloqueios[dia] = motivo_de(erro)
            if planos is None:
                continue
            # O registro abre e diz se esta base ainda é a vigente, mesmo com o relatório mexido.
        if not planos or planos[-1][1].suffix == ".pendente" or planos[-1][0]["id"] != esperado:
            return False
        vistos.add((k, esperado))
        pilha.extend(planos[-1][0]["referencias"].items())
    if cache is not None and not bloqueios:
        cache.update((k, (i, {})) for k, i in vistos)
    return True


def consultar(base, pasta, e, orfas, cache=None, bloqueios=None):
    k = chave(e)
    exigir(k not in orfas, sem_registro(orfas.get(k)))
    planos = historico(base, pasta, k)
    if not planos:
        return dict(estado="ausente")
    plano, p = planos[-1]
    if p.suffix == ".pendente":
        return dict(estado="pendente", id=plano["id"], recorte=plano["recorte"])
    atual = referencias_vigentes(base, pasta, e["conta"], plano["referencias"], orfas, cache=cache, bloqueios=bloqueios)
    if atual and cache is not None:
        cache[k] = (plano["id"], bloqueios)
    return dict(resumo(plano), estado="concluido" if atual else "desatualizado")


O_QUE_FAZER = {
    "pendente": "a gravação deste dia parou no meio. Rode retomar com a chave dele",
    "desatualizado": "um dia em que este se apoia mudou, falta ou está pendente. Recalcule este dia sobre o vigente "
                     "e grave como revisão",
}


def serie(base, pasta, e, orfas):
    conta, inicio, fim = texto(e["conta"]), data(e["inicio"]), data(e["fim"])
    exigir(inicio <= fim, "intervalo invertido")
    dias, lacunas, bloqueados, cache = {}, [], {}, {}
    for n in range((fim - inicio).days + 1):
        dia, travadas = str(inicio + timedelta(days=n)), {}
        try:
            r = consultar(base, pasta, dict(conta=conta, dia_referencia=dia), orfas, cache, travadas)
        except FALHAS as erro:
            # O dia continua bloqueado, os outros não. Segue nas lacunas para ninguém tomar o intervalo por completo.
            bloqueados[dia] = motivo_de(erro)
            r = dict(estado="bloqueado")
        if r["estado"] == "concluido":
            dias[dia] = {k: r[k] for k in ("id", "anuncios", "recorte", "referencias", "relatorio")}
            if travadas:
                # Os números são do próprio dia. A marca avisa que a base dele não pôde ser conferida.
                dias[dia]["base_bloqueada"] = travadas
        else:
            lacunas.append(dia)
            if r["estado"] in O_QUE_FAZER:
                bloqueados[dia] = O_QUE_FAZER[r["estado"]]
    return dict(dias=dias, lacunas=lacunas, bloqueados=bloqueados)


def executar(acao, base, e):
    exigir(base.is_dir(), "base de marketing ausente")
    exigir(e.get("modo", "diario") == "diario", "snapshot não usa o controlador diário")
    if acao == "recorte":
        return recorte(e)
    pasta = seguro(base, ".hermes-diaria")
    if acao in ("consultar", "serie"):
        leitor = consultar if acao == "consultar" else serie
        trava = seguro(base, pasta / ".trava")
        if trava.exists():
            with exclusiva(trava):
                return leitor(base, pasta, e, chaves_orfas(base, pasta))
        return leitor(base, pasta, e, chaves_orfas(base, pasta))
    exigir(acao in ("gravar", "retomar"), "ação inválida")
    r = e["recorte"] if acao == "gravar" else e
    k = chave(r)
    fatos = normalizar(e) if acao == "gravar" else None
    pasta.mkdir(exist_ok=True)
    with exclusiva(seguro(base, pasta / ".trava")):
        orfas = chaves_orfas(base, pasta)
        exigir(not orfas, sem_registro(next(iter(orfas.values()), None)))
        planos = historico(base, pasta, k)
        ultimo, caminho = planos[-1] if planos else (None, None)
        if ultimo and caminho.suffix == ".pendente":
            exigir(acao == "retomar" or (assinar(fatos) == ultimo["assinatura"]
                   and fatos["versao_fonte"] == ultimo.get("versao_fonte")
                   and all(r[c] == ultimo["recorte"][c] for c in ("fuso", "moeda"))),
                   "retome a operação pendente antes de revisar")
            return concluir(base, ultimo, caminho, planos[:-1])
        exigir(acao != "retomar", "sem operação pendente para esta chave")
        exigir(referencias_vigentes(base, pasta, r["conta"], fatos["referencias"]),
               "referência ausente, desatualizada ou pendente")
        exigir(not any(pasta.glob("*.pendente")), "outra gravação pendente na base")
        if ultimo:
            exigir(all(r[c] == ultimo["recorte"][c] for c in ("fuso", "moeda")),
                   "fuso ou moeda mudou")
            if ultimo["dia"] and fatos["dia"]:
                exigir(ultimo["dia"]["atribuicao"] == fatos["dia"]["atribuicao"],
                       "janela de atribuição incompatível")
            anterior = ultimo.get("versao_fonte")
            versao = fatos["versao_fonte"]
            if anterior is not None:
                exigir(versao is not None and versao >= anterior, "versão da fonte ausente ou antiga")
            assinatura = assinar(fatos)
            if assinatura == ultimo["assinatura"] or representacoes_equivalentes(fatos, ultimo):
                return dict(resumo(ultimo), estado="concluido")
            # Uma alteração só na régua ou nas referências pode usar a mesma
            # extração. Nunca aceite totais conflitantes da mesma versão.
            mudou = totais(fatos) != totais(ultimo)
            if anterior is not None and mudou:
                exigir(versao > anterior, "totais divergentes na mesma versão da fonte")
            if any(p["assinatura"] == assinatura or (mudou and totais(p) == totais(fatos))
                   for p, _ in planos):
                exigir(anterior is not None and versao > anterior,
                       "retorno histórico sem sucessão comprovada, reconciliar")
        exigir(e.get("anterior") == (ultimo["id"] if ultimo else None),
               "compare a revisão vigente e informe anterior")
        plano = preparar(base, e, fatos, ultimo)
        b = serializar(plano)
        pendente = pasta / (nome_registro(k, plano, b) + ".pendente")
        trocar(pendente, b)
        return concluir(base, plano, pendente, planos)


if __name__ == "__main__":
    if sys.argv[1:] in (["--help"], ["-h"]):
        print("Uso: diaria.py {recorte,consultar,serie,gravar,retomar} BASE_MARKETING < entrada.json")
        sys.exit(0)
    try:
        acao, caminho = sys.argv[1:]
        resultado = executar(acao, Path(caminho).resolve(), json.load(sys.stdin))
        print(serializar(resultado).decode())
    except FALHAS as erro:
        print("diária bloqueada: " + motivo_de(erro), file=sys.stderr)
        sys.exit(2)
