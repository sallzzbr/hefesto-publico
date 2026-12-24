#!/usr/bin/env python3
"""Restaura acentos e cedilhas em palavras do texto VISÍVEL dos cursos.

Estratégia: o próprio corpus do curso é o dicionário. A maioria dos capítulos
já tem os acentos certos, então para cada palavra sem acento verificamos se a
forma acentuada já existe no corpus e, em caso afirmativo, corrigimos.

Segurança (quatro camadas):
1. Só toca texto visível: pula <code>, <pre>, <kbd>, <samp>, <var>, <script>, <style>,
   <head> e trecho com cara de endereço, e-mail, caminho ou nome de arquivo.
2. Só corrige palavra que NÃO existe sem acento. A que existe das duas formas (por/pôr,
   valida/válida) e o nome próprio (Cesar/César) viram aviso para conferir na frase:
   não reprovam e não são gravados.
3. As mais comuns (que, esta, nos, ...) nem aviso geram: apareceriam em toda página.
4. Trava de diacrítico: uma substituição só é aplicada se as duas formas forem
   idênticas ao remover acentos/cedilha — nunca reescreve palavra.

Uso:
    python corrigir_acentos.py <dir-do-curso> [--dry-run [--check]] [--arquivo cap.html]
                               [--ignorar palavra,...] [--extra de=dê,...]
"""
import argparse
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict, deque
from html.parser import HTMLParser
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString

SKIP_TAGS = {"code", "pre", "kbd", "samp", "var", "script", "style", "head", "title"}
WORD_RE = re.compile(r"[A-Za-zÀ-ÿ]{2,}")
# Endereço, e-mail, caminho, nome de arquivo, {variável}, --opção e sigla de duas letras (PE não é pé):
# o leitor copia ou digita, então ficam como estão. "primeira/unica" também fica de fora: sem espaço
# em volta da barra, não dá para separar de caminho.
LITERAL_RE = re.compile(r"[/\\@=_{}]|[#$]\w|^--\w|\w\.(?:[a-z]|[A-Z]{2})|\b[A-Z]{2}\b")
# Marcação que não separa palavras: em exemplo.com/<b>unica</b> o endereço continua.
INLINE = frozenset("""
    a abbr b bdi bdo cite code data del dfn em font i ins kbd mark q s samp small span strong sub sup
    time tspan tt u var wbr
""".split())
# Maiúscula aqui é de nome próprio. O \f separa blocos: item de lista e célula começam de novo.
MEIO_DA_FRASE_RE = re.compile(r"[a-zà-ÿ,;][^\S\f]+$")
# "validá-lo" não ensina "validá": esse acento só existe antes do pronome.
ENCLISE_RE = re.compile(r"-l[oa]s?\b", re.IGNORECASE)

# Palavras tão comuns (ou tão usadas sem acento) que nem aviso geram: apareceriam em toda página.
BLOCKLIST = {
    "que", "tem", "nos", "vem", "usa", "conecta", "completa", "junta", "chama", "ai", "ve", "le", "ha",
    "esta", "este", "estas", "estes", "so", "sera", "serao", "pode", "para", "de", "da", "das", "do", "dos",
    "no", "na", "as", "os", "la", "lo", "los", "sao", "porque", "e", "a", "o", "pelo", "regiao", "sede", "area",
    "indica", "deixa", "se", "ela", "sua", "min",
}

# Existem com e sem acento, cada uma com seu sentido: valida/válida, pais/país, copia/cópia. Falta par?
# Acrescente a forma sem acento, ou use --ignorar. Ficam de fora, e seguem reprovando, as que só o
# dicionário conhece ("acoes", de acoar; "atras", de atro).
DUAS_FORMAS = frozenset("""
    acionaria acorda acordas acumulo adultera agencia agencias agora agua aguas alias alivio amanha ambrosia
    amem ampere ana analise analises ancora ancoras angustia anime animes animo aniversario anodo anuncio
    aquela aquelas aquele aqueles aquilo arbitra arbitraria arbitrarias arbitras arbitro arcade assedio ate
    atuaria autentica autenticas autentico autopsia autopsias auxilio averigua avo avos baba babas baco baia
    baias bancaria barca bebe bebes beca beneficiaria beneficio biopsia biopsias biotipo bobo bobos boemia
    breve breves caca cacas cache caches caco cadencia cadencias calculo calunia calunias cambio camelo
    camelos campus capitania capitanias capitula capitulo careca carecas carie caries carimbo carne carnes
    catalise catalogo cateter catodo celebre celebres centrifuga chato cientifica cientifico circuito circulo
    cirurgia cirurgias clinica clinicas clinico coca cocada cocar cocares coco cocos comercio computo concilio
    conferencia conferencias confidencia confidencias consome contagio contem contingencia contingencias
    continua continuas continuo contraria contrarias contrario copia copias copula corpus cortes credito
    crista cristas critica criticas critico cronometro cumulo custodia debito deficit degrade delicia delicias
    denuncia denuncias denuncio deposito desanimo desprestigio devem diagnostica diagnostico dialogo digito
    diligencia diligencias diodo diodos dispares distancia distancias divida dividas divorcio dizima doida
    doido domestica domesticas domestico domino duble duplex duplica duvida duvidas edito eletrodo eletrodos
    enuncio equivoca equivoco especifica especificas especifico espia espias estacionaria estagiaria estagio
    esterco estimulo evidencia evidencias exercito experiencia experiencias explicita explicitas explicito
    fabrica fabricas faca facas faisca faiscas feria filosofa filosofo florida fluida fluidas fluido fluidos
    forca forcas formula formulas forro forros fortuito fotocopia fotocopias fotografa fotografas fotografo
    fracionaria fragmentaria franca funcionaria gala galas gales gaucha gaucho gerencia gerencias gloria
    glorias gratuita gratuitas gratuito gratuitos gravata habitat habito hipotecaria historia historias
    homilia homologa homologo hortifruti hospeda hospedas hospede hospedes ibero idolatra imaginaria
    incendiaria incomoda incomodas incomodo indicio indico inflacionaria influencia influencias inicio injuria
    injurias instancia instancias integra integras integro intercambio intermediaria interprete intima intimas
    intimo intuito invalida invalidas invalido inventario ira jaca laca lamina laminas las lastima legitima
    legitimas legitimo leu licita licitas licito liquida liquidas liquido louca loucas maca macas magnifica
    magoa magoas maio manga mangas manha manhas manipulo maquina maquinas marco marcos mares marques mas
    mascara mascaras matricula matriculas max meca mecas media medias medica medicas medico metro metros
    mingua mobilia mobilias moca mocas modulo monitoria montes musica musicas musico mutua mutuas mutuo
    naufraga naufrago necropsia necropsias negligencia negocio neon noticia noticias numero obvia obvias obvio
    oficio opera operaria operas orbita orbitas orca orcas originaria ovni ovnis pacifica paga pagas pagina
    paginas pais paramos parodia parodias parque parques participe peca pecam pecamos pecas peco pele
    penitencia pericia pericias perpetua perpetuas perpetuo pia pias plagio policia por porem potencia
    potencias pratica praticas pratico premie premio prenuncio presidio pressagio prestigio previa previas
    primaria principio privilegio pro prognostico projetil prolifera pronuncia pronuncias propicia propicias
    propicio pros prospera prosperas prospero prove provem providencia providencias psique publica publicas
    publico quadrupla quadruplo quica quorum radio recorde referencia referencias refugio regia reinicio reis
    reles renuncia renuncias replica replicas reptil republica republicas repudio retifica retro reverencia
    revolucionaria revolver roca rocas role roles roma rotula rotulo rubrica rupia rupias sabia sabias safari
    saque saques secretaria secretarias secretario seda sedas sequencia sequencias seria serias serie series
    servia silencio sois solicita solicitas solicito subsecretaria subsecretarias subsidio substancia sumaria
    sumario sumo superavit suplica suplicas tabula taca tacas tais tangencia te tempera termino termostato
    teve titulo to tome tora torques trafego trafico tramite tramites transito tremula triangulo tributaria
    tributarias triplica tulipa tulipas ultima ultimas ultimo urinaria valida validas valido vangloria varia
    varias vario veiculo vicio vila vilas vinculo vitima vitimas vitro vivencia vivencias vivida vividas
    vivido vividos voluntaria voluntarias voluntario vomito vos xerox
""".split())
# Conjugações inteiras com as duas formas: usara/usará, extraia/extraía, sais/saís, inclui/incluí, trocar/troçar...
# Verbo em -air, em -uir ou com ç não faz par no futuro: "saira", "incluira" e "comecara" não existem.
CONJUGACAO_RE = re.compile(
    r"^[^ç]*(?:[ae]|(?<!a)(?<![^gq]u)i)rás?$|(?:tra|ca|sa)ía?[ms]?$|uí$|^(?:cal|(?:des)?(?:tro|tran))ç(?!ão$|ões$)")
# ...menos o futuro irregular, que só existe com acento: ninguém escreve "tera" nem "podera".
FUTURO_SO_COM_ACENTO = frozenset("""
    dara dira estara fara havera podera querera sabera sera tera trara cabera
    abstera atera contera detera entretera mantera obtera reavera retera sustera advira convira
    desavira intervira provira sobrevira
    antevera prevera revera bendira contradira desdira interdira maldira predira contrafara desfara perfara
    liquefara refara satisfara
""".split())
# Acento que a grafia atual não usa: citação antiga (idéia, vôo, freqüente, êle, pára), Portugal (falámos)
# ou deslize (ítem, aquí, juíz, saíu, raínha, fazía, alcançei, áudiovisual, fácilmente, compôr). Quem está
# certa é a forma sem ele, então não ensina.
FORA_DA_GRAFIA_RE = re.compile(
    r"ü|[gq]ú[ei]|[éó]i(?:[acdot]|e(?!r))|áic|êem|óem|ôo|ính|ç(?![aouãõáóúâô])"
    r"|(?<![aeiou])[áéíóúâêô][b-df-hj-np-tv-zç]+(?:[aeo]s?|em|ens)$|ámos$|[úê]niores$|^carácteres$"
    r"|(?:^|[^aeiou]|[gq]u)(?:[íú]s?|ía[ms]?)$|[íú][lmrz]$|í(?:u|ndo|rmos)$"
    r"|[áéíóúâêô][aeiou]*(?:[^aeiou]+[aeiou]+){3}|[áéíóúâêô]\w*(?:mente|zinh[oa]s?)$|^(?!pôr$).*ôr$")


def strip_diacritics(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text)
    bare = "".join(c for c in nfd if unicodedata.category(c) != "Mn")
    return bare.replace("ç", "c").replace("Ç", "C")


def _palavras_visiveis(soup):
    """(nó, início, palavras) de cada texto visível, com as posições no texto corrido da página.

    O texto corrido junta o que a marcação separa, para reconhecer exemplo.com/<b>unica</b>.
    """
    nos, corrido = [], ""
    for item in soup.descendants:
        if isinstance(item, Comment):
            continue  # comentários HTML não são texto visível
        if isinstance(item, NavigableString):
            nos.append((item, len(corrido)))
            corrido += item
        elif item.name not in INLINE:
            corrido += "\f"
    corrido = re.sub(r"\S+", lambda m: " " * len(m[0]) if LITERAL_RE.search(m[0]) else m[0], corrido)
    for no, inicio in nos:
        if not any(pai.name in SKIP_TAGS for pai in no.parents):
            yield no, inicio, WORD_RE.finditer(corrido, inicio, inicio + len(no))


def existe_sem_acento(palavra: str, acentuada: str) -> bool:
    """As duas formas são palavras em português: qual é a certa depende da frase."""
    conjugacao = CONJUGACAO_RE.search(acentuada) and palavra.rstrip("s") not in FUTURO_SO_COM_ACENTO
    return palavra in DUAS_FORMAS or bool(conjugacao)


def mapas_do_corpus(course_dir: str, ignorar=frozenset()) -> tuple[dict, dict]:
    """Dois {forma_ascii: forma_acentuada} do uso real no corpus: (corrigir, conferir)."""
    forms, nomes, comuns = Counter(), set(), set()
    for html in Path(course_dir).rglob("*.html"):
        soup = BeautifulSoup(html.read_text(encoding="utf-8"), "html.parser")
        for _, _, palavras in _palavras_visiveis(soup):
            for word in palavras:
                escrita, forma = word.group(), word.group().lower()
                if ENCLISE_RE.match(word.string, word.end()) or FORA_DA_GRAFIA_RE.search(forma):
                    continue
                forms[forma] += 1
                if escrita[0].islower():
                    comuns.add(forma)
                elif escrita[1:].islower() and MEIO_DA_FRASE_RE.search(word.string[max(0, word.start() - 80):word.start()]):
                    nomes.add(forma)
    nomes -= comuns

    by_key = defaultdict(list)
    for word, count in forms.items():
        by_key[strip_diacritics(word)].append((word, count))

    corrigir, conferir = {}, {}
    for key, variants in by_key.items():
        if key in BLOCKLIST or key in ignorar:
            continue
        has_bare = any(word == key for word, _ in variants)
        accented = [(w, c) for w, c in variants if w != key and strip_diacritics(w) == key]
        if has_bare and accented:
            duas_formas = key in nomes or any(w in nomes or existe_sem_acento(key, w) for w, _ in accented)
            (conferir if duas_formas else corrigir)[key] = max(accented, key=lambda x: x[1])[0]
    return corrigir, conferir


def build_corpus_map(course_dir: str) -> dict:
    """Só o que se corrige: palavras que não existem em português sem o acento."""
    return mapas_do_corpus(course_dir)[0]


def _match_case(source: str, target: str) -> str:
    if source.isupper():
        return target.upper()
    if source[:1].isupper():
        return target[:1].upper() + target[1:]
    return target


class _Linhas(HTMLParser):
    """Posição inicial de cada nó textual, inclusive repetições em código e prosa."""
    def __init__(self, html):
        super().__init__()
        self.inicios = defaultdict(deque)
        self.feed(html)
        self.close()

    def handle_data(self, data):
        self.inicios[data].append(self.getpos()[0])


def apply_to_file(path: Path, mapping: dict, *, dry_run=False, linhas=None) -> list[tuple[str, str]]:
    """Aplica as correções a um arquivo. Retorna [(de, para), ...] do que mudou."""
    html = path.read_text(encoding="utf-8")
    soup = BeautifulSoup(html, "html.parser")
    inicios = {}
    if linhas is not None:
        posicoes = _Linhas(html).inicios
        for node in soup.find_all(string=True):
            if not isinstance(node, Comment) and posicoes.get(str(node)):
                inicios[id(node)] = posicoes[str(node)].popleft()
    changes: list[tuple[str, str]] = []

    def repl(match: re.Match) -> str:
        word = match.group(0)
        target = mapping.get(word.lower())
        if not target:
            return word
        # Trava de diacrítico: só troca se for idêntico sem acentos
        if strip_diacritics(word).lower() != strip_diacritics(target).lower():
            return word
        fixed = _match_case(word, target)
        if fixed != word:
            changes.append((word, fixed))
            if id(node) in inicios:
                linhas[(word, fixed)].append(inicios[id(node)] + match.string.count("\n", base, match.start()))
        return fixed

    for node, base, palavras in list(_palavras_visiveis(soup)):
        texto, partes, fim = str(node), [], 0
        for word in palavras:
            partes += [texto[fim:word.start() - base], repl(word)]
            fim = word.end() - base
        new_text = "".join(partes) + texto[fim:]
        if new_text != texto:
            node.replace_with(new_text)

    if changes and not dry_run:
        path.write_text(str(soup), encoding="utf-8")
    return changes


def por_arquivo(course_dir, dry_run, extra, ignorar=frozenset()):
    corrigir, conferir = mapas_do_corpus(course_dir, ignorar)
    # O par pedido à mão vale até para palavra que só geraria aviso.
    corrigir.update(extra)
    conferir = {k: v for k, v in conferir.items() if k not in extra}
    raiz = Path(course_dir)
    for html in sorted(raiz.rglob("*.html")):
        linhas, avisos = defaultdict(list), defaultdict(list)
        pares = apply_to_file(html, corrigir, dry_run=dry_run, linhas=linhas if dry_run else None)
        duas_formas = Counter(de.lower() for de, _ in apply_to_file(html, conferir, dry_run=True, linhas=avisos))
        yield html.relative_to(raiz).as_posix(), Counter(pares), linhas, [
            (de, conferir[de], n, sorted({linha for (forma, _), onde in avisos.items() if forma.lower() == de for linha in onde}))
            for de, n in duas_formas.items()]


def run(course_dir: str, dry_run: bool, extra: dict) -> dict:
    total = Counter()
    for _, contagem, _, _ in por_arquivo(course_dir, dry_run, extra):
        total.update(contagem)
    return total


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Restaura acentos no texto visível do curso.")
    parser.add_argument("course_dir")
    parser.add_argument("--dry-run", action="store_true", help="Só reporta, não grava.")
    parser.add_argument("--check", action="store_true", help="Em dry-run, termina com código 1 se houver correções no escopo.")
    parser.add_argument("--arquivo", action="append", help="Capítulo relativo ao curso, repetível. Dry-run em JSON.")
    parser.add_argument("--extra", default="", help="Pares extra forma=acentuada,sep por vírgula.")
    parser.add_argument("--ignorar", default="", help="Palavras já conferidas, sep por vírgula: não reprovam, não avisam e não mudam.")
    args = parser.parse_args()

    extra = {}
    if args.extra:
        for pair in args.extra.split(","):
            k, _, v = pair.partition("=")
            if k and v:
                extra[k.strip().lower()] = v.strip()

    if (args.arquivo or args.check) and not args.dry_run:
        parser.error("--arquivo e --check exigem --dry-run")
    if not Path(args.course_dir).is_dir():
        parser.error("diretório do curso ausente")
    ignorar = {strip_diacritics(p.strip().lower()) for p in args.ignorar.split(",") if p.strip()}
    alvos = set(args.arquivo or [])
    counts = Counter()
    falhas, avisos, conferir = [], [], {}
    examinados = set()
    for arquivo, pares, linhas, duas_formas in por_arquivo(args.course_dir, args.dry_run, extra, ignorar):
        if alvos and arquivo not in alvos:
            if pares:
                avisos.append({"arquivo": arquivo, "quantidade": sum(pares.values())})
            continue
        examinados.add(arquivo)
        counts.update(pares)
        for (de, para), n in pares.most_common():
            if alvos:
                falhas.append({"arquivo": arquivo, "de": de, "para": para, "quantidade": n,
                               "linhas": sorted(set(linhas[(de, para)]))})
            elif linhas[(de, para)]:
                for linha, qtd in Counter(linhas[(de, para)]).items():
                    print(f"{arquivo}:{linha}: {qtd:3}  {de!r} -> {para!r}")
            else:
                print(f"{arquivo}: {n:3}  {de!r} -> {para!r}")
        for de, para, n, onde in duas_formas:
            aviso = conferir.setdefault(de, {"de": de, "para": para, "quantidade": 0, "onde": []})
            aviso["quantidade"] += n
            aviso["onde"] += [f"{arquivo}:{linha}" for linha in onde] or [arquivo]
    if alvos:
        if alvos != examinados:
            parser.error("capítulo ausente ou fora do curso: " + ", ".join(sorted(alvos - examinados)))
        print(json.dumps({"arquivosAnalisados": len(examinados), "falhas": falhas,
                          "avisos": avisos + list(conferir.values())}, ensure_ascii=False))
    else:
        if not examinados:
            parser.error("nenhum arquivo HTML encontrado")
        print(f"\n{'(dry-run) ' if args.dry_run else ''}{sum(counts.values())} substituição(ões) em {len(counts)} forma(s).")
        if conferir:
            print("Aviso: existem com e sem acento. Nada foi trocado; confira na frase:")
            for a in conferir.values():
                print(f"  {a['de']}/{a['para']}: {a['quantidade']} em {', '.join(a['onde'])}")
        print(f"{len(examinados)} arquivo(s) analisado(s).")
    sys.exit(1 if args.check and counts else 0)
