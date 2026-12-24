#!/usr/bin/env python3
"""Analise do historico de gastos: evolucao por categoria, medias, variacoes e recorrencias.

Cobre a skill `analisar-gastos`. As contas
dela sao as mais faceis de errar sem ninguem notar, porque o erro sai com cara de numero certo:
uma media sobre a base errada muda o "32% acima" para "18% acima" e a frase continua plausivel.

Regras que vem da skill e ficam travadas por golden test:

- **Aporte e transferencia, nao gasto** (decisao do dono, achado HES-05), com a mesma regra do
  `resumo_mes.py`: a despesa na categoria `Investimentos` sai das despesas e de toda a analise
  por categoria (evolucao, fora do padrao, categorias novas, maiores mudancas) e aparece em
  `investido_no_mes` e na serie `aportes_por_mes`. Aporte de 10x a media nao e "gasto fora do
  padrao": e o usuario poupando.
- **Resgate e a transferencia de volta, nao renda**, simetrico ao aporte e com a mesma regra do
  `resumo_mes.py`: a receita na categoria `Investimentos` sai das receitas e aparece em
  `resgatado_no_mes` e na serie `resgates_por_mes`.
- **Taxa de poupanca = (receitas - despesas) / receitas**, com o aporte contado como poupanca e o
  resgate fora das receitas, e **saldo em caixa = receitas + resgates - despesas - aportes**. Mes
  sem receita devolve `null` com motivo (mesma regra do `resumo_mes.py`: 0% e uma afirmacao falsa
  no lugar de uma ausencia), e o mes anterior segue a mesma regra na comparacao.
- **A comparacao com o mes anterior traz a poupanca, nao so o caixa.** O "saldo R$ X, R$ Y acima
  de maio" da skill e a poupanca do mes (`poupanca_delta`); o caixa cai quando o usuario investe
  mais, e essa queda aparece explicada em `investido_delta` (e a alta por resgate em
  `resgatado_delta`), para nao ser narrada como piora.
- **Degradacao por tamanho de base**, literal da skill: 1 mes -> so a visao do mes; 2 meses ->
  variacoes mes a mes, sem media historica; 3+ meses -> media e desvio entram. Como a media
  historica exclui o proprio mes (ver abaixo), "3+ meses de dados" e o mesmo que "2+ meses de
  BASE" — e e assim que o minimo esta escrito no codigo.
- **Fora do padrao = acima de media + 1 desvio OU mais de 30% acima da media**, e o simetrico
  para baixo, que a skill pede em separado ("pode ser conta que nao chegou, nao economia").
- **Tendencia pelos ultimos 3 meses fechados da janela.**
- **Mes em curso nao e mes fechado.** O livro nasce no dia 1, e no dia 3 so tem salario e aluguel: a
  poupanca parece subir e toda conta que ainda nao venceu parece cair 100%. `--hoje` (padrao: a data
  do sistema) marca a visao do mes com `mes_em_curso`, e nesse caso nenhuma queda por categoria e
  apontada e o mes fica fora da media e da tendencia. Estouro continua valendo: o que ja passou da
  media nao volta. Sem `--mes`, livro de mes que ainda nao comecou fica para depois.
- **Recorrencias x realidade**: divergencia de valor e recorrencia que nao apareceu.

Tres decisoes que a skill NAO fecha, decididas com o dono em 2026-07-29 e escritas aqui para o
golden nao congelar acidente:

1. **A media historica usa SO os meses anteriores ao analisado.** O mes nao entra na base contra
   a qual ele e medido. Com janela de 7 meses, a base tem 6 — e e por isso que a fixture
   reproduz literalmente o "media de 6 meses" que a skill escreve. A alternativa (janela
   inteira, mes incluso) tem vies sistematico numa direcao so: o mes puxa 1/n da media para
   perto de si, o desvio sai sempre subestimado e o gate sempre erra a favor de nao acusar.
2. **Mes sem lancamento na categoria conta como R$ 0,00 na media.** Assim o n e o mesmo para
   toda categoria e a frase "media de 6 meses" e verdade em toda linha. O preco e que categoria
   esporadica (IPVA, presente) aparece como fora do padrao no mes em que acontece — por isso
   toda variacao carrega `meses_com_gasto_na_base` e `base_esparsa`, para ser narrada como
   observacao e nao como alarme.
3. **Tendencia = monotonicidade estrita** nos ultimos 3 meses: sobe-sobe -> subindo,
   desce-desce -> caindo, qualquer zigue-zague -> estavel. E a leitura literal de "pelo
   movimento dos ultimos 3 meses" e a unica que nao inventa um limiar numerico que a skill
   nao tem.

E o que este script deliberadamente NAO faz: rotular caso "limitrofe". A skill chama os limiares
de "heuristica de apresentacao" e manda narrar caso limitrofe como observacao — mas nao define
onde comeca o limitrofe, e um `limitrofe: true` com banda inventada por mim seria regra de
negocio nova disfarcada de calculo. O script devolve `folga_sobre_o_limite`, a menor distancia
ate um limiar atingido: folga pequena e o insumo do "isso e limitrofe", e a frase e do modelo.

100% leitura. Nao grava nada, nao acessa o Drive: os CSVs chegam por caminho ou stdin.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import date
from decimal import Decimal
from statistics import median

from brl import ErroDeEntrada, brl, dinheiro, pct
from dados import (grafias_de_despesa, casar_recorrencias, conferencia_proventos, CATEGORIA_APORTE, eh_aporte, eh_resgate,
                   iso, ler_csv, ler_por_mes)
from estatistica import desvio_amostral, media

# Meses de BASE (meses anteriores ao analisado). 2 de base = 3 de dados, que e onde a skill
# manda media e desvio entrarem. Ver a decisao 1 no cabecalho.
MINIMO_MESES_DE_BASE = 2
MESES_DA_TENDENCIA = 3
LIMIAR_PCT = Decimal("0.30")
QUANTAS_MUDANCAS = 3

CRITERIO = {
    "media_mais_1_desvio": "desvio",
    "media_menos_1_desvio": "desvio",
    "pct_acima": "pct",
    "pct_abaixo": "pct",
}


def mes_de(linha: dict) -> str:
    """`data` (AAAA-MM-DD) -> `AAAA-MM`. O mes vem do DADO, nao do nome do arquivo.

    Nome de arquivo e renomeavel e o conteudo nao: derivar o mes do `data` faz um livro salvo
    como `copia de 2026-06.csv` continuar valendo, e impede que um arquivo mal nomeado jogue o
    mes inteiro na coluna errada da serie.
    """
    return linha["data"][:7]  # ISO validada na leitura.


def em_aberto(mes: str, hoje: date) -> bool:
    return mes >= hoje.isoformat()[:7]


def classificar(linha: dict) -> str:
    tipo = linha.get("tipo", "despesa").strip().lower()
    if tipo not in ("despesa", "receita"):
        raise ErroDeEntrada(
            f"tipo '{tipo}' desconhecido em {linha.get('data', '?')} — o contrato admite "
            f"'despesa' ou 'receita'. Linha com tipo invalido nao pode ser somada num lado "
            f"nem no outro sem inventar."
        )
    return tipo


def carregar(caminhos: list[str]) -> tuple[list[dict], list[str]]:
    """Le os livros mensais e devolve (linhas, arquivos com cabecalho legado).

    O legado e detectado POR ARQUIVO, nao pelo conjunto: uma janela de 6 meses pode ter os
    quatro primeiros no cabecalho antigo (sem `tipo`, tudo despesa) e os dois ultimos no novo.
    Decidir isso uma vez para o lote leria receita como despesa — ou o contrario — em metade
    da janela, e a serie por categoria sairia errada sem nenhum sintoma.
    """
    linhas, legados = [], []
    arquivos = ler_por_mes(caminhos, ["data", "categoria", "valor"], "livro", "--livros", lancamentos=True)
    for caminho, do_arquivo in zip(caminhos, arquivos):
        legado = "tipo" not in do_arquivo[0]
        if legado:
            legados.append(caminho)
        for linha in do_arquivo:
            if legado:
                linha["tipo"] = "despesa"
            linha["_mes"] = mes_de(linha)
            linhas.append(linha)
    return linhas, legados


def agregar(linhas: list[dict], grafias: dict) -> tuple[dict, dict, dict, dict, dict, set]:
    """Soma por mes e por (mes, categoria). Categoria so de DESPESA: receita nao tem quebra, e
    aporte e resgate (as duas pontas da transferencia com o proprio patrimonio) tem as series
    proprias em `aportes` e `resgates`."""
    receitas: dict[str, Decimal] = defaultdict(Decimal)
    despesas: dict[str, Decimal] = defaultdict(Decimal)
    aportes: dict[str, Decimal] = defaultdict(Decimal)
    resgates: dict[str, Decimal] = defaultdict(Decimal)
    # defaultdict e o que materializa a decisao 2: (mes, categoria) sem lancamento vale 0.
    por_categoria: dict[tuple[str, str], Decimal] = defaultdict(Decimal)
    categorias: set[str] = set()

    for linha in linhas:
        valor = brl(linha["valor"], f"valor (linha {linha.get('data', '?')})")
        mes = linha["_mes"]
        tipo = classificar(linha)
        if eh_resgate(tipo, linha.get("categoria")):
            resgates[mes] += valor
            continue
        if tipo == "receita":
            receitas[mes] += valor
            continue
        if eh_aporte(tipo, linha.get("categoria")):
            aportes[mes] += valor
            continue
        categoria = grafias.get(linha.get("categoria"), "(sem categoria)")
        despesas[mes] += valor
        por_categoria[(mes, categoria)] += valor
        categorias.add(categoria)

    return receitas, despesas, aportes, resgates, por_categoria, categorias


MOTIVO_SEM_RECEITA = (
    "mes sem receita lancada (resgate nao conta: e dinheiro do proprio patrimonio voltando). A "
    "taxa exige dividir pelas receitas, e 0% seria uma afirmacao falsa em vez de uma ausencia"
)


MOTIVO_MES_ABERTO = (
    "o mes analisado nao fechou: conta que ainda nao venceu ou nao foi lancada pareceria queda"
)


def visao_do_mes(
    mes: str, anterior: str | None, receitas: dict, despesas: dict, aportes: dict,
    resgates: dict, hoje: date,
) -> dict:
    r, d, a, g = receitas[mes], despesas[mes], aportes[mes], resgates[mes]
    caixa = r + g - d - a
    poupanca = r - d
    visao = {
        "mes": mes,
        "receitas": dinheiro(r),
        "despesas": dinheiro(d),
        "investido_no_mes": dinheiro(a),
        "resgatado_no_mes": dinheiro(g),
        "saldo_em_caixa": dinheiro(caixa),
        "poupanca_do_mes": dinheiro(poupanca),
        "taxa_de_poupanca_pct": pct(poupanca / r) if r > 0 else None,
    }
    if em_aberto(mes, hoje):
        visao["mes_em_curso"] = {
            "hoje": hoje.isoformat(),
            "aviso": "o mes nao fechou: receitas, despesas, saldo, poupanca, taxa e a comparacao com o mes "
                     "anterior sao parciais. Somam tudo o que ja esta no livro, inclusive o que tem data depois "
                     "de hoje, e recorrencia que nao apareceu pode so nao ter vencido",
        }
    if r <= 0:
        visao["taxa_de_poupanca_motivo"] = MOTIVO_SEM_RECEITA
    if anterior is None:
        visao["comparacao_com_mes_anterior"] = None
    else:
        r0, d0, a0, g0 = receitas[anterior], despesas[anterior], aportes[anterior], resgates[anterior]
        caixa_anterior = r0 + g0 - d0 - a0
        poupanca_anterior = r0 - d0
        comparacao = {
            "mes_anterior": anterior,
            "receitas_anterior": dinheiro(r0),
            "despesas_anterior": dinheiro(d0),
            "investido_anterior": dinheiro(a0),
            "resgatado_anterior": dinheiro(g0),
            "saldo_em_caixa_anterior": dinheiro(caixa_anterior),
            "poupanca_anterior": dinheiro(poupanca_anterior),
            "taxa_de_poupanca_anterior_pct": pct(poupanca_anterior / r0) if r0 > 0 else None,
            "receitas_delta": dinheiro(r - r0),
            "despesas_delta": dinheiro(d - d0),
            "investido_delta": dinheiro(a - a0),
            "resgatado_delta": dinheiro(g - g0),
            "saldo_em_caixa_delta": dinheiro(caixa - caixa_anterior),
            "poupanca_delta": dinheiro(poupanca - poupanca_anterior),
        }
        if r0 <= 0:
            comparacao["taxa_de_poupanca_anterior_motivo"] = MOTIVO_SEM_RECEITA
        visao["comparacao_com_mes_anterior"] = comparacao
    return visao


def tendencia(valores: list[Decimal]) -> str:
    """Monotonicidade estrita. Ver a decisao 3 no cabecalho."""
    if all(a < b for a, b in zip(valores, valores[1:])):
        return "subindo"
    if all(a > b for a, b in zip(valores, valores[1:])):
        return "caindo"
    return "estavel"


def evolucao_por_categoria(janela: list[str], fechados: list[str], categorias: set, por_categoria: dict) -> list[dict]:
    itens = []
    ultimos = fechados[-MESES_DA_TENDENCIA:]
    for categoria in sorted(categorias):
        serie = [por_categoria[(m, categoria)] for m in janela]
        item = {
            "categoria": categoria,
            "serie": [
                {"mes": m, "valor": dinheiro(v)} for m, v in zip(janela, serie)
            ],
            "total_na_janela": dinheiro(sum(serie, Decimal(0))),
        }
        if len(fechados) < MESES_DA_TENDENCIA:
            item["tendencia"] = None
            item["tendencia_motivo"] = (
                f"tendencia exige {MESES_DA_TENDENCIA} meses fechados na janela; ha {len(fechados)}"
            )
        else:
            item["tendencia"] = tendencia([por_categoria[(m, categoria)] for m in ultimos])
            item["tendencia_base"] = ultimos
        itens.append(item)
    return sorted(itens, key=lambda i: (-Decimal(i["total_na_janela"]), i["categoria"]))


def variacoes_fora_do_padrao(
    mes: str, base: list[str], categorias: set, por_categoria: dict
) -> tuple[list[dict], list[dict]]:
    """Devolve (variacoes, categorias novas no mes).

    Categoria sem nenhum gasto na base sai em lista propria em vez de virar variacao: com media
    zero nao existe "X% acima da media" — a divisao nao e possivel, e a comparacao com media +
    desvio (que tambem e zero) acusaria qualquer centavo. Ela e noticia, mas de outro tipo.
    """
    variacoes, novas = [], []
    for categoria in sorted(categorias):
        valor = por_categoria[(mes, categoria)]
        historico = [por_categoria[(m, categoria)] for m in base]
        m = media(historico)

        if m == 0:
            if valor > 0:
                novas.append({
                    "categoria": categoria,
                    "valor": dinheiro(valor),
                    "motivo": (
                        f"sem gasto nesta categoria em nenhum dos {len(base)} meses da base — "
                        f"nao ha media para comparar, entao nao ha percentual a afirmar"
                    ),
                })
            continue

        s = desvio_amostral(historico)
        limites = {
            "media_mais_1_desvio": m + s,
            "media_menos_1_desvio": m - s,
            "pct_acima": m * (Decimal(1) + LIMIAR_PCT),
            "pct_abaixo": m * (Decimal(1) - LIMIAR_PCT),
        }
        acima = [k for k in ("media_mais_1_desvio", "pct_acima") if valor > limites[k]]
        abaixo = [k for k in ("media_menos_1_desvio", "pct_abaixo") if valor < limites[k]]
        atingidos = acima or abaixo
        if not atingidos:
            continue

        com_gasto = sum(1 for v in historico if v != 0)
        variacoes.append({
            "categoria": categoria,
            "direcao": "acima" if acima else "abaixo",
            "valor": dinheiro(valor),
            "media": dinheiro(m),
            "media_de_n_meses": len(base),
            "desvio": dinheiro(s),
            "variacao_pct": pct((valor - m) / m),
            "limites": {k: dinheiro(v) for k, v in limites.items()},
            "criterios_atingidos": sorted({CRITERIO[k] for k in atingidos}),
            "folga_sobre_o_limite": dinheiro(min(abs(valor - limites[k]) for k in atingidos)),
            "meses_com_gasto_na_base": com_gasto,
            "base_esparsa": com_gasto < len(base),
        })

    variacoes.sort(key=lambda v: (v["direcao"], -abs(Decimal(v["variacao_pct"])), v["categoria"]))
    return variacoes, novas


def maiores_mudancas(mes: str, anterior: str, categorias: set, por_categoria: dict) -> dict:
    deltas = []
    for categoria in categorias:
        atual, previo = por_categoria[(mes, categoria)], por_categoria[(anterior, categoria)]
        if atual == previo:
            continue
        deltas.append({
            "categoria": categoria,
            "valor": dinheiro(atual),
            "valor_anterior": dinheiro(previo),
            "delta": dinheiro(atual - previo),
            "_d": atual - previo,
        })

    def sem_interno(itens):
        return [{k: v for k, v in i.items() if k != "_d"} for i in itens]

    subiram = sorted([d for d in deltas if d["_d"] > 0], key=lambda d: (-d["_d"], d["categoria"]))
    cairam = sorted([d for d in deltas if d["_d"] < 0], key=lambda d: (d["_d"], d["categoria"]))
    return {
        "mes_anterior": anterior,
        # Listas curtas quando ha menos que QUANTAS_MUDANCAS movimentos reais e o certo: encher
        # com categoria de delta zero seria apresentar "nao mudou" como uma das maiores mudancas.
        "mais_subiram": sem_interno(subiram[:QUANTAS_MUDANCAS]),
        "mais_cairam": sem_interno(cairam[:QUANTAS_MUDANCAS]),
    }


def recorrencias_x_realidade(linhas_do_mes: list[dict], recorrencias: list[dict]) -> dict:
    """Mesmo tipo e descricao integral. Compara precos depois de reservar os pares exatos."""
    conferem, divergencias, nao_apareceram = [], [], []
    for r, par, possiveis in casar_recorrencias(linhas_do_mes, recorrencias):
        nome = r["nome"]
        cadastrado = brl(r["valor"], f"recorrencias.valor ({nome})")
        ficha = {
            "nome": nome,
            "tipo": r["tipo"].strip().lower(),
            "categoria": r.get("categoria"),
            "valor_cadastrado": dinheiro(cadastrado),
        }
        if not par:
            nao_apareceram.append({
                **ficha, "motivo": "sem lancamento disponivel do mesmo tipo e descricao igual ao nome",
                **({"possiveis": possiveis} if possiveis else {}),
            })
            continue
        v = brl(par["valor"])
        if v == cadastrado:
            conferem.append({**ficha, "lancamentos": 1})
        else:
            divergencias.append({
                **ficha, "lancado": [{
                    "data": par["data"], "descricao": par["descricao"],
                    "valor": dinheiro(v), "diferenca": dinheiro(v - cadastrado),
                }],
            })
    return {
        "conferem": conferem,
        "divergencias": divergencias,
        "nao_apareceram": nao_apareceram,
        "criterio": "mesmo tipo e descricao igual ao nome, sem reutilizar lancamento. Prioriza valor exato e compara os demais.",
    }


def analisar(linhas: list[dict], mes: str, janela: list[str], recorrencias: list[dict] | None, hoje: date,
             sugerir=False) -> dict:
    grafias, avisos = grafias_de_despesa(linhas)
    receitas, despesas, aportes, resgates, por_categoria, categorias = agregar(linhas, grafias)
    fechados = [m for m in janela if not em_aberto(m, hoje)]
    base = [m for m in fechados if m < mes]
    anterior = base[-1] if base else None
    puladas: dict[str, str] = {}

    resultado: dict = {
        "mes": mes,
        "janela": janela,
        "meses_de_base": base,
        "visao_do_mes": visao_do_mes(mes, anterior, receitas, despesas, aportes, resgates, hoje),
        "evolucao_por_categoria": evolucao_por_categoria(janela, fechados, categorias, por_categoria),
        "aportes_por_mes": [{"mes": m, "valor": dinheiro(aportes[m])} for m in janela],
        "resgates_por_mes": [{"mes": m, "valor": dinheiro(resgates[m])} for m in janela],
    }
    if sugerir:
        resultado["orcamento_sugerido"] = []
        if len(base) >= 4:
            for categoria in sorted(categorias):
                serie = [por_categoria[m, categoria] for m in base]
                valor = median(serie)
                if valor > 0:
                    resultado["orcamento_sugerido"].append({
                        "categoria": categoria, "meses": len(base), "mediana": dinheiro(valor)
                    })
    if avisos:
        resultado["avisos"] = avisos
    if anterior is None:
        puladas["visao_do_mes.comparacao_com_mes_anterior"] = (
            "nao ha mes fechado antes do analisado: comparacao mes a mes exige pelo menos 2 meses na janela"
        )

    if len(base) >= MINIMO_MESES_DE_BASE:
        variacoes, novas = variacoes_fora_do_padrao(mes, base, categorias, por_categoria)
        resultado["variacoes_fora_do_padrao"] = variacoes
        resultado["categorias_novas_no_mes"] = novas
    else:
        resultado["variacoes_fora_do_padrao"] = None
        resultado["categorias_novas_no_mes"] = None
        puladas["variacoes_fora_do_padrao"] = (
            f"a media historica exige {MINIMO_MESES_DE_BASE} meses ANTERIORES ao analisado, ja fechados "
            f"({MINIMO_MESES_DE_BASE + 1} meses de dados); a janela tem {len(base)}"
        )

    if anterior is None:
        resultado["maiores_mudancas"] = None
        puladas["maiores_mudancas"] = "mudanca mes a mes exige um mes anterior na janela"
    else:
        resultado["maiores_mudancas"] = maiores_mudancas(
            mes, anterior, categorias, por_categoria
        )

    if em_aberto(mes, hoje):
        if resultado["variacoes_fora_do_padrao"]:
            resultado["variacoes_fora_do_padrao"] = [
                v for v in resultado["variacoes_fora_do_padrao"] if v["direcao"] == "acima"]
        if resultado["variacoes_fora_do_padrao"] is not None:
            puladas["variacoes_fora_do_padrao (abaixo)"] = MOTIVO_MES_ABERTO
        if resultado["maiores_mudancas"]:
            resultado["maiores_mudancas"]["mais_cairam"] = None
            puladas["maiores_mudancas.mais_cairam"] = MOTIVO_MES_ABERTO

    if recorrencias is None:
        resultado["recorrencias_x_realidade"] = None
        puladas["recorrencias_x_realidade"] = (
            "nao ha recorrencias cadastradas (recorrencias.csv nao informado)"
        )
    else:
        resultado["recorrencias_x_realidade"] = recorrencias_x_realidade(
            [l for l in linhas if l["_mes"] == mes], recorrencias
        )

    resultado["criterios"] = {
        "base_da_media": (
            "media historica = SO os meses anteriores ao analisado; o mes nao entra na base "
            "contra a qual e medido"
        ),
        "meses_sem_gasto_na_categoria": (
            "contam como R$ 0,00 na media, para que o n seja o mesmo em toda categoria e "
            "'media de N meses' seja verdade em toda linha"
        ),
        "fora_do_padrao": (
            f"acima de media + 1 desvio OU mais de {LIMIAR_PCT * 100:.0f}% acima da media; "
            f"o simetrico marca o desvio para baixo"
        ),
        "desvio": "amostral (n-1), a definicao unica do estatistica.py",
        "precisao": (
            "as comparacoes rodam na precisao cheia e o arredondamento para 2 casas "
            "acontece so na exibicao; num caso muito justo o `valor` pode sair igual "
            "ao limite exibido e ainda assim ter cruzado o limite real"
        ),
        "tendencia": (
            f"monotonicidade estrita nos ultimos {MESES_DA_TENDENCIA} meses fechados da janela; "
            f"qualquer zigue-zague e 'estavel'"
        ),
        "limitrofe": (
            "nao ha rotulo de limitrofe: a skill chama os limiares de heuristica de "
            "apresentacao mas nao define a banda, entao o script devolve `folga_sobre_o_limite` "
            "(menor distancia ate um limiar atingido) e a leitura fica com quem narra"
        ),
        "categorias": "a quebra por categoria e so de DESPESA; receita entra so na visao do mes",
        "aporte": (
            f"despesa na categoria '{CATEGORIA_APORTE}' (ou no singular; sem caixa nem acento) e aporte: "
            f"transferencia para o proprio patrimonio, fora das despesas e de toda a analise "
            f"por categoria; aparece em `investido_no_mes` e em `aportes_por_mes`"
        ),
        "resgate": (
            f"receita na categoria '{CATEGORIA_APORTE}' (ou no singular; sem caixa nem acento) e resgate: "
            f"transferencia de volta do proprio patrimonio, fora das receitas e da taxa de "
            f"poupanca; aparece em `resgatado_no_mes` e em `resgates_por_mes`"
        ),
        "taxa_de_poupanca": (
            "(receitas - despesas) / receitas: o aporte conta como poupanca e o resgate nao conta "
            "como renda; o saldo em caixa e receitas + resgates - despesas - aportes, porque o "
            "resgate entrou na conta e o aporte saiu dela"
        ),
        "comparacao_com_mes_anterior": (
            "a poupanca (`poupanca_delta`) e o saldo que mede o mes; a variacao do caixa e "
            "poupanca_delta - investido_delta + resgatado_delta, entao queda do caixa explicada "
            "por aporte maior nao e piora"
        ),
    }
    resultado["simplificacoes"] = [
        "'mes anterior' e o mes imediatamente anterior PRESENTE nos livros informados, que pode "
        "nao ser o mes calendario anterior se houver buraco na janela",
        "mes que nao veio nos livros nao entra na janela nem vira R$ 0,00 — a base e o que foi "
        "informado, e nao um calendario preenchido por conta propria",
    ]
    if puladas:
        resultado["secoes_puladas"] = puladas
    conferencia = conferencia_proventos(linhas)
    if conferencia:
        resultado["conferencia"] = conferencia
    return resultado


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    # `extend`: com a acao padrao, a opcao repetida ficava so com a ultima lista, sem aviso.
    p.add_argument("--livros", required=True, nargs="+", action="extend",
                   help="um ou mais AAAA-MM.csv, um por mes (ou - para stdin)")
    p.add_argument("--mes", help="AAAA-MM a analisar (default: o mais recente nos livros que ja comecou)")
    p.add_argument("--hoje", help="AAAA-MM-DD; default = data do sistema. Mes que nao fechou ate aqui sai como em curso")
    p.add_argument("--recorrencias", help="recorrencias.csv, para a secao recorrencias x realidade")
    p.add_argument("--sugerir-orcamento", action="store_true")
    args = p.parse_args(argv)

    try:
        hoje = iso(args.hoje, "--hoje") if args.hoje else date.today()
        linhas, legados = carregar(args.livros)
        presentes = sorted({l["_mes"] for l in linhas})
        mes = args.mes or max((m for m in presentes if m <= hoje.isoformat()[:7]), default=presentes[-1])
        if mes not in presentes:
            raise ErroDeEntrada(
                f"--mes {mes} nao tem nenhum lancamento nos livros informados (meses presentes: "
                f"{', '.join(presentes)}). Analisar um mes sem dado exigiria inventar o dado."
            )

        janela = [m for m in presentes if m <= mes]
        fora = [m for m in presentes if m > mes]
        recorrencias = (
            ler_csv(args.recorrencias, ["nome", "tipo", "valor"], "recorrencias.csv", permitir_vazio=True, lancamentos=True)
            if args.recorrencias else None
        )
        resultado = analisar(
            [l for l in linhas if l["_mes"] in set(janela)], mes, janela, recorrencias, hoje, args.sugerir_orcamento
        )
    except ErroDeEntrada as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 1

    if fora:
        resultado["meses_posteriores_ignorados"] = fora
    if legados:
        resultado["compatibilidade"] = (
            f"{len(legados)} livro(s) com cabecalho antigo (sem coluna `tipo`): todas as linhas "
            f"deles lidas como despesa"
        )

    json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
