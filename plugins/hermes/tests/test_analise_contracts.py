"""Contratos da análise do hermes (issue 294): conta que duas skills faziam de jeitos diferentes.

Sempre que dá, o teste mede o efeito: tira o exemplo do texto da skill e roda o script do plugin com
os mesmos números. Valores sintéticos, em nenhuma conta real.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

import pytest

from skill_completa import skill_completa as completa


PLUGIN = Path(__file__).parent.parent
CODEX = PLUGIN.parent.parent / "codex" / "plugins" / "hermes"


def skill(nome: str) -> str:
    return (PLUGIN / "skills" / nome / "SKILL.md").read_text(encoding="utf-8")


def nativa(nome: str) -> str:
    return (CODEX / "skills" / nome / "SKILL.md").read_text(encoding="utf-8")


def prosa(texto: str) -> str:
    """Sem ênfase nem quebra de linha: a largura do parágrafo não decide se um termo existe."""
    return re.sub(r"\s+", " ", re.sub(r"[*`]", "", texto))


def secao(texto: str, titulo: str) -> str:
    achado = re.search(rf"^#+ {re.escape(titulo)}\n(.*?)(?=^#|\Z)", texto, re.DOTALL | re.MULTILINE)
    assert achado, f"falta a seção {titulo}"
    return prosa(achado.group(1))


def frases(texto: str) -> list[str]:
    return re.split(r"(?<=[.;:])\s", prosa(texto))


def versoes(nome: str) -> tuple[tuple[str, str], tuple[str, str]]:
    """A mesma skill nas duas distribuições, já em prosa."""
    return ("claude", prosa(skill(nome))), ("codex", prosa(nativa(nome)))


def referencia(caminho: str) -> str:
    return prosa((PLUGIN / caminho).read_text(encoding="utf-8"))


REGUA = PLUGIN / "skills" / "regua-decisao" / "scripts" / "regua-decisao.mjs"
# Quem pede veredito à régua, na skill do Claude e na nativa do Codex.
CHAMADORAS = ("analise-diaria", "otimizar-verba", "fadiga-criativa", "sintese-semanal")


def entrada_da_regua(**extra) -> dict:
    return {
        "moeda": "BRL", "janela_dias": 7, "gasto": 180, "conversoes": 2, "receita": 450,
        "dias_desde_ultima_edicao": 10, "dias_desde_ultimo_degrau": None,
        "reguas": {"fonte": "unit-economics-exemplo.md", "cac_breakeven": 100, "cac_alvo": 80, "roas_breakeven": 2},
        "config": {"piso_diagnostico": 50, "piso_opiniao_fadiga": 100, "piso_veredito_pausa": 200,
                   "conversoes_minimas_escala": 10, "intervalo_minimo_degrau_dias": 7,
                   "lucro_por_real_referencia_min": 0.7, "lucro_por_real_referencia_max": 1.5},
        **extra,
    }


def decidir(tmp_path: Path, **extra) -> dict:
    arquivo = tmp_path / "entrada.json"
    arquivo.write_text(json.dumps(entrada_da_regua(**extra)), encoding="utf-8")
    r = subprocess.run(["node", str(REGUA), "--entrada", str(arquivo)], capture_output=True, text=True, timeout=20)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


# ── hermes-1 e hermes-12: compra que faltou não é zero ───────────────────────

def test_quem_monta_a_entrada_nao_troca_compra_ausente_por_zero() -> None:
    # o script não distingue o zero medido do zero que alguém preencheu: aqui só o texto protege
    contrato = referencia("skills/analisar-produto/references/contrato.md")
    for origem, texto in (*versoes("analisar-produto"), ("contrato", contrato)):
        assert "0 só quando o export mediu zero" in texto, origem
        for frase in frases(texto):
            if re.search(r"\bausentes?\b|\bfalt(?:ar|ou|am)\b", frase):
                assert not re.search(r"(?:como|valem?|informe|preencha com|use) 0(?! só)\b", frase), f"{origem}: {frase}"
    for origem, texto in versoes("analisar-produto"):
        assert re.search(r"Com compras_ausentes ou ga4_fora_do_catalogo, Produzir, Investir e Rever saem suspensos: "
                         r"complete o dado .*?ou reconcilie os nomes e rode de novo", texto), origem
        assert re.search(r"Item anunciado sem linha no GA4 também é compra ausente: só escreva ga4_views: 0 e "
                         r"ga4_compras: 0 se o export cobre o catálogo inteiro e ele não aparece lá\.", texto), origem
        # sem anúncio e sem linha não suspende nada: quem segue os blocos precisa saber que a média pode estar errada
        assert re.search(r"sem_linha_no_ga4, confira se o export veio inteiro antes de seguir Produzir, Investir ou Rever",
                         texto), origem
    assert re.search(r"A linha aceita item, os quatro campos do exemplo e eixos [^.]*\. Qualquer outro nome é recusado", contrato)
    assert "Preserve impressões, cliques e compras ausentes" in prosa(skill("analisar-produto"))
    # item anunciado que o export do GA4 não traz é dado que faltou, a não ser que o export cubra o catálogo
    ausente = secao((PLUGIN / "skills/analisar-produto/references/contrato.md").read_text(encoding="utf-8"),
                    "Dado incompleto (ausente não é zero)")
    assert re.search(r"impressões no anúncio e nenhuma linha do GA4[^.]*desconhecid", ausente)
    assert re.search(r"ga4_views: 0 e ga4_compras: 0[^.]*cobre o catálogo inteiro", ausente)
    assert re.search(r"sem impressões e sem linha do GA4 não suspende nada[^.]*\. Ele fica fora da média", ausente)


# ── hermes-2: custo do item e custo do pedido ────────────────────────────────

def test_frete_e_descontado_uma_vez_por_pedido_no_texto_e_no_script() -> None:
    texto = skill("unit-economics")
    exemplo = re.search(r"\((\d+) − (\d+) − (\d+)\) × (\d+) − (\d+) = R\$ (\d+)", texto)
    assert exemplo, "a skill precisa do exemplo com a conta do pedido escrita"
    preco, fornecedor, taxa, itens, frete, margem = map(int, exemplo.groups())
    assert itens > 1 and frete > 0, "com um item só, o erro de descontar o frete por item não aparece"
    assert (preco - fornecedor - taxa) * itens - frete == margem == 90

    pedido = {"subtotal": preco * itens * 100, "fornecedor": fornecedor * itens * 100,
              "taxas": taxa * itens * 100, "frete_absorvido": frete * 100, "cac": 8000,
              "descontos": {"progressivo": 0, "pix": 0, "cupom": 0}}
    r = subprocess.run([sys.executable, "-B", str(PLUGIN / "skills/unit-economics/scripts/oferta.py")],
                       input=json.dumps(pedido), capture_output=True, text=True, timeout=10)
    assert r.returncode == 0, r.stderr
    assert json.loads(r.stdout)["contribuicao"] == margem * 100
    assert json.loads(r.stdout)["apos_cac"] > 0, "venda a R$ 80 dá lucro nesse pedido"

    por_item = re.search(r"^1\. (.*?)^2\. ", texto, re.DOTALL | re.MULTILINE).group(1)
    assert "frete" not in por_item.lower(), "frete é custo do pedido, não do item"
    for origem, conta in versoes("unit-economics"):
        assert re.search(r"margem por item ponderada pelo mix × itens (médios )?por pedido − custos do pedido "
                         r"\(frete absorvido[^)]*\), cada um descontado uma vez", conta), origem
    assert "ROAS breakeven = ticket médio ÷ margem por pedido (= 1 ÷ margem% do pedido)" in prosa(texto)


# ── hermes-10 e hermes-14: uma janela padrão, escrita num lugar só ───────────

def test_janela_padrao_mora_na_regua_e_o_script_a_aceita(tmp_path) -> None:
    texto = prosa(skill("regua-decisao"))
    # a regra inteira e em ordem: com palavras soltas, "o que for mais antigo" ou "incluindo hoje" passavam
    regra = re.search(
        r"Janela padrão\. Todos os dias depois da última edição significativa ou do último aumento de verba, o que for "
        r"mais recente, até o teto de (\d+) dias \(ou a janela mínima configurada, se for maior\), terminando no "
        r"último dia fechado ou, na análise de uma data passada, nessa data\. Com aumento mais recente que a janela "
        r"mínima, use a janela mínima mais recente\.", texto)
    assert regra, "a regua-decisao define a janela padrão: começo, teto, fim e o caso do aumento recente"
    teto = int(regra.group(1))
    assert teto == 28
    for termo in ("O relatório cita a janela usada (datas e janela_dias).", "Outra janela, só a pedido do usuário",
                  "Nunca trocar a janela padrão por conta própria"):
        assert termo in texto, termo
    # a regra escrita nunca monta uma janela que o script recusa como curta ou mista
    for edicao, degrau in ((7, None), (20, None), (90, None), (30, 0), (30, 6), (30, 12), (90, 45), (9, 30)):
        janela = min(teto, edicao, edicao if degrau is None else max(degrau, 7))
        saida = decidir(tmp_path, janela_dias=janela, dias_desde_ultima_edicao=edicao, dias_desde_ultimo_degrau=degrau)
        assert saida["gatilho"] not in ("janela-minima", "janela-mista"), (edicao, degrau, saida["motivo"])
        assert saida["janela_dias"] == janela
    # "desde a edição" contava o dia dela, e com esse dia a mais o script não julga
    assert decidir(tmp_path, janela_dias=21, dias_desde_ultima_edicao=20)["gatilho"] == "janela-mista"
    assert not re.search(r"dias desde a última edição[^.]*até o teto", texto)


def test_analise_de_dia_passado_nao_usa_dado_de_depois_dele() -> None:
    # recorte de 20/11 pedido em 01/12: com a janela até 30/11, o veredito de 20/11 sai com dez dias de futuro
    coleta = referencia("skills/analise-diaria/references/coleta-do-diario.md")
    for origem, texto in (*versoes("analise-diaria"), ("coleta", coleta)):
        assert re.search(r"janela padrão da (?:hermes:)?regua-decisao,? inteira e terminada em D\b", texto), origem


def test_molde_de_janela_do_ritual_segue_a_janela_padrao(tmp_path) -> None:
    # o ritual manda usar o molde "exatamente": com 7 dias onde a regra dá 20, ele ensinava a janela errada
    corpo = (PLUGIN / "skills/analise-diaria/references/ritual.md").read_text(encoding="utf-8")
    janela = json.loads(re.search(r'^\{"config":.*"janelas":.*\}$', corpo, re.MULTILINE).group(0))["janelas"]["A"]
    inicio, fim, edicao = (date.fromisoformat(janela[c]) for c in ("inicio", "fim", "ultima_edicao"))
    assert janela["ultimo_aumento"] is None and (inicio - edicao).days == 1
    assert janela["dias_efetivos"] == (fim - edicao).days <= 28
    saida = decidir(tmp_path, janela_dias=janela["dias_efetivos"], dias_desde_ultima_edicao=(fim - edicao).days,
                    gasto=janela["gasto_centavos"] / 100, conversoes=janela["compras"], receita=janela["receita_centavos"] / 100)
    assert saida["decisao"] == "pausar", "a janela do molde passa pela régua sem ser recusada"
    exemplo = json.loads(re.search(r"```json\n(.*?)```", corpo, re.S)[1])
    assert exemplo["recorte"]["dia_referencia"] == janela["fim"]
    assert exemplo["dia"]["elegiveis"] == {"A": janela["dias_efetivos"]}, "o mesmo anúncio nos dois exemplos"


def test_regua_nativa_aponta_a_janela_padrao_do_contrato_sem_copiar_metade() -> None:
    # o resumo sem o caso do aumento recente dava janela de 3 dias e "manter" onde o contrato dá 7 e "escalar"
    codex = prosa(nativa("regua-decisao"))
    assert re.search(r"Use a Janela padrão do contrato inteira, inclusive com aumento de verba recente", codex)
    assert "o que for mais recente" not in codex, "metade da regra copiada muda o veredito"
    assert re.search(r"outra janela, só a pedido do usuário", codex, re.IGNORECASE)
    assert re.search(r"o relatório cita a janela usada", codex)


def test_quem_chama_a_regua_aponta_a_janela_padrao_e_cita_a_usada() -> None:
    faltas = []
    for nome in CHAMADORAS:
        for origem, texto in versoes(nome):
            pedido = re.search(r"\b(?:veredito|decisão)\b[^.;]*?janela padrão d(?:a régua|ela)\b", texto)
            if not pedido or re.search(r"\bnão\b", pedido.group(0)):
                faltas.append(f"{origem} {nome}: o veredito não sai da janela padrão da régua")
            if not re.search(r"cit[ae] a janela usada", texto):
                faltas.append(f"{origem} {nome}: não manda citar a janela usada")
            for frase in frases(texto):
                resto = frase.replace("não com os 7d da comparação de fadiga", "")
                if re.search(r"\b28 dias", resto) or "janela padrão" in resto and re.search(r"\d+ ?d(?:ias)?\b", resto):
                    faltas.append(f"{origem} {nome}: número de dias da janela, que mora na regua-decisao: {frase}")
    assert not faltas, "\n".join(faltas)


def test_otimizar_verba_usa_o_mes_corrente_so_no_ritmo_de_gasto() -> None:
    for origem, texto in versoes("otimizar-verba"):
        do_mes = [f for f in frases(texto) if re.search(r"mês (corrente|atual)", f)]
        assert do_mes == ["O gasto do mês corrente serve só ao pacing."], origem
        assert re.search(r"janela móvel que termina no último dia fechado[.:] [Aa] tabela compara todas na mesma "
                         r"janela[:,] o teto da janela padrão", texto), origem


def test_otimizar_verba_separa_a_chamada_do_lucro_da_chamada_que_decide(tmp_path) -> None:
    # campanha editada há 10 dias: na janela da tabela a régua devolve o lucro comparável, mas não decide
    ruim = dict(gasto=400, conversoes=2, receita=300, dias_desde_ultima_edicao=10)
    tabela, propria = decidir(tmp_path, janela_dias=28, **ruim), decidir(tmp_path, janela_dias=10, **ruim)
    assert (tabela["gatilho"], propria["decisao"]) == ("janela-mista", "pausar")
    for origem, texto in versoes("otimizar-verba"):
        assert re.search(r"são duas chamadas: a da tabela serve só ao lucro, e a da janela padrão decide", texto), origem
        assert "uma campanha por chamada" in texto and "uma chamada por campanha" not in texto, origem


def test_datas_da_regua_contam_no_nivel_em_que_a_mudanca_acontece(tmp_path) -> None:
    # conjunto aumentado há 2 dias: o anúncio e a campanha não têm aumento no log, e "null" mandava escalar de novo
    boa = dict(janela_dias=7, gasto=700, conversoes=14, receita=2100, dias_desde_ultima_edicao=40)
    assert [decidir(tmp_path, dias_desde_ultimo_degrau=d, **boa)["decisao"] for d in (None, 2)] == ["escalar", "manter"]
    for origem, texto in versoes("regua-decisao"):
        assert re.search(r"a verba mora no conjunto ou na campanha, nunca no anúncio", texto), origem
        assert re.search(r"[Vv]ale a mudança mais recente entre a entidade e o que está acima dela; numa campanha, conte "
                         r"também os conjuntos dela", texto), origem
        assert "conjunto, anúncio ou campanha" in texto, f"{origem}: a otimizar-verba chama a régua com campanha"
    for origem, texto in versoes("otimizar-verba"):
        assert re.search(r"último aumento de verba[^.]*contando os conjuntos dela[^.]*desconhecida", texto), origem
    for origem, texto in (*versoes("analise-diaria"),
                          ("coleta", referencia("skills/analise-diaria/references/coleta-do-diario.md")),
                          ("conferência", referencia("skills/unit-economics/references/conferencia-da-conta.md"))):
        assert re.search(r"contando (?:as mudanças d)?o conjunto e (?:d)?a campanha dele", texto), origem


def test_dias_da_regua_contam_ate_o_fim_da_janela(tmp_path) -> None:
    # aumento em 24/11 e janela até 30/11 são 6 dias; contado até a execução, em 01/12, seriam 7 e outra decisão
    escala = dict(gasto=400, conversoes=12, receita=1500, dias_desde_ultima_edicao=40)
    assert [decidir(tmp_path, dias_desde_ultimo_degrau=d, **escala)["decisao"] for d in (6, 7)] == ["manter", "escalar"]
    for origem, texto in versoes("regua-decisao"):
        assert re.search(r"até o último dia da janela, não até a data da execução", texto), origem
    for campo in ("dias_desde_ultima_edicao", "dias_desde_ultimo_degrau"):
        assert re.search(rf"\| {campo} \| sim \| [^|]*até o fim da janela;", prosa(skill("regua-decisao"))), campo


def test_diario_coleta_os_dados_da_janela_padrao() -> None:
    # sem este passo a janela só existia na série gravada: no primeiro dia ou no começo do mês, faltavam dias
    coleta = referencia("skills/analise-diaria/references/coleta-do-diario.md")
    for origem, texto in (*versoes("analise-diaria"), ("coleta", coleta)):
        passo = re.search(r"[Ll]evante[^.;]*última edição[^.;]*último aumento de verba.*?colete[^.;]*janela padrão[^.]*\.", texto)
        assert passo, f"{origem}: primeiro as duas datas, depois a janela inteira"
        assert "mesma fonte e atribuição" in passo.group(0), origem
        assert re.search(r"série gravada", texto[passo.start():passo.end() + 200]), f"{origem}: a série não monta a janela"
    for termo in ("gasto", "compras", "receita", "dias em que veiculou"):
        assert re.search(rf"colete[^.]*{termo}[^.]*janela padrão|colete[^.]*janela padrão[^.]*{termo}", coleta), termo


def test_depois_de_compactar_o_diario_nao_grava_numero_tirado_do_resumo() -> None:
    # antes de gravar, os números por anúncio só existem na conversa: "sem refazer a coleta" mandava usar o resumo
    texto = secao(skill("analise-diaria"), "Depois de uma compactação")
    # sem a exceção, uma correção interrompida pelo resumo morria aqui: a revisão antiga já consta como concluido
    assert re.search(r"concluido, não refaça a coleta, a não ser que estivesse corrigindo o dia: aí volte à fonte e "
                     r"grave com anterior\.", texto)
    assert re.search(r"pendente, use retomar\.", texto)
    assert re.search(r"ausente, refaça o recorte com o mesmo D e a coleta na fonte\.", texto)
    assert re.search(r"desatualizado, siga o ritual\.", texto)
    assert re.search(r"[Nn]enhum número[^.]*sai do resumo", texto)


def test_regua_aceita_a_entrada_pelo_stdin_de_quem_so_pode_ler(tmp_path) -> None:
    def rodar(texto):
        return subprocess.run(["node", str(REGUA), "--entrada", "-"], input=texto, capture_output=True, text=True,
                              timeout=20, cwd=tmp_path)
    r = rodar(json.dumps(entrada_da_regua()))
    assert r.returncode == 0, r.stderr
    assert not list(tmp_path.iterdir()), "a sessão só de leitura não cria arquivo, nem temporário"
    assert json.loads(r.stdout) == decidir(tmp_path)
    assert rodar("{").returncode == 1 and rodar("").returncode == 1
    for origem, texto in versoes("regua-decisao"):
        assert "--entrada -" in texto, origem


# ── hermes-13: a data do último aumento de verba ─────────────────────────────

def test_data_do_ultimo_aumento_e_levantada_e_desconhecida_nao_vira_null() -> None:
    regua = prosa(skill("regua-decisao"))
    assert re.search(r"\| dias_desde_ultimo_degrau \| sim \|", regua)
    assert "Nunca mandar null no lugar de data desconhecida, nem contar dado ausente como zero." in regua
    # o script não distingue o null confirmado do null de quem não sabe: aqui só o texto protege
    for origem, texto in versoes("regua-decisao"):
        assert re.search(r"null só quando a fonte confirma que não houve aumento(?!,? ou\b)", texto), origem
        assert re.search(r"(?:a data é unknown:|datas desconhecida,) suspenda o veredito da entidade", texto), origem
    for origem, texto in versoes("otimizar-verba"):
        assert re.search(r"último aumento de verba[^.]*desconhecida, (?:não há|sem) veredito nem proposta", texto), origem
    for (origem, texto), sem in zip(versoes("analise-diaria"), (
            r"Sem veredito individual fica o ad [^.]*da última edição significativa e do último aumento de verba\.",
            r"Sem ficha, [^.]*edição com fonte ou data do último aumento de verba, informe o motivo e suspenda")):
        assert re.search(sem, texto), f"{origem}: sem a data do último aumento não há veredito"
    conferencia = referencia("skills/unit-economics/references/conferencia-da-conta.md")
    assert "ultimo_aumento em null com fonte_aumento preenchida diz que a fonte confirma que não houve aumento." in conferencia
    assert "Na falta de histórico confiável, omita a data e a fonte dela." in conferencia
    assert ("Não use a data de consulta no lugar da data da edição ou do aumento de verba."
            in referencia("skills/analise-diaria/references/coleta-do-diario.md"))
    ritual = (PLUGIN / "skills/analise-diaria/references/ritual.md").read_text(encoding="utf-8")
    molde = json.loads(re.search(r'^\{"config":.*"janelas":.*\}$', ritual, re.MULTILINE).group(0))
    assert all({"ultima_edicao", "ultimo_aumento"} <= set(j) for j in molde["janelas"].values()), "o registro guarda as duas datas"


# ── hermes-11: todo gatilho de espera vira OBSERVAR ──────────────────────────

def test_diario_so_chama_de_manter_o_que_esta_dentro_da_regua() -> None:
    esperas = set(re.findall(r"resultado\('manter', '([a-z-]+)'", REGUA.read_text(encoding="utf-8")))
    assert {"aprendizado-edicao", "aprendizado-eventos", "piso-pausa"} < esperas
    for origem, texto in versoes("analise-diaria"):
        regra = re.search(r"manter vira MANTER só com o gatilho ([a-z-]+); com qualquer outro \(([^)]*)\) vira OBSERVAR", texto)
        assert regra, f"{origem}: a regra é por exclusão, para gatilho novo não ficar de fora"
        assert regra.group(1) == "dentro-da-regua" and regra.group(1) in esperas
        assert regra.group(2).startswith("aprendizado,"), f"{origem}: aprendizado não é MANTER"
    saida = prosa(skill("analise-diaria"))
    assert "MANTER: dentro das réguas, sem gatilho batido." in saida and "OBSERVAR: aprendizado, " in saida


# ── hermes-9: poucas vendas avisam, e a decisão continua a do script ─────────

def test_aviso_de_evidencia_fraca_vai_ao_relatorio_e_nao_muda_a_pausa() -> None:
    claude, codex = (texto for _, texto in versoes("regua-decisao"))
    assert "Evidência fraca não muda a decisão de pausar:" in claude and "Leve o aviso inteiro ao relatório" in claude
    assert "Poucas vendas não mudam a regra de pausar" in codex and "leve o aviso inteiro ao relatório" in codex
    # quem explica o aviso descreve a conta do script: a chance de um anúncio no CAC breakeven, não no alvo
    for caminho in ("skills/regua-decisao/references/arvore.md", "references/regras-origem.md"):
        conta = [f for f in frases(referencia(caminho)) if re.search(r"\bchance\b", f)]
        assert conta and all("CAC alvo" not in f for f in conta), caminho
        assert any("CAC breakeven" in f for f in conta), caminho


# ── hermes-8: o fator compara CPA, não corrige lucro ─────────────────────────

def test_fator_de_cpa_e_definido_so_no_pnl_mensal_e_nao_toca_o_lucro() -> None:
    textos = {str(p.relative_to(PLUGIN.parent.parent)): prosa(p.read_text(encoding="utf-8"))
              for raiz in (PLUGIN / "skills", PLUGIN / "references", CODEX / "skills") for p in sorted(raiz.rglob("*.md"))}
    assert len(textos) > 40
    definem = [nome for nome, t in textos.items() if re.search(r"CPA do ledger ÷ CPA da plataforma", t)]
    assert definem == ["plugins/hermes/skills/pnl-mensal/SKILL.md"]
    assert "não multiplique por ele o CPA de outro período nem o lucro" in textos[definem[0]]
    negada = re.compile(r"\b(?:não|nunca|sem|nem)\b[^.;:]*(?:multipli|corri[gj])", re.IGNORECASE)
    for nome, texto in textos.items():
        assert not re.search(r"com o fator|a diferença vira o fator", texto), nome
        assert not re.search(r"cit(?:e|am) o fator", texto) or negada.search(texto), f"{nome}: cita o fator sem o limite dele"
        for frase in frases(texto):
            if re.search(r"multipli|\bfator\b.*corri[gj]|corri[gj].*\bfator\b", frase, re.IGNORECASE):
                assert negada.search(frase) and not re.search(r"\bantes (?:de )?(?:multipli|corri[gj])", frase), (
                    f"{nome}: o fator não corrige lucro nem CPA: {frase}")
    assert "compara CPA, não receita nem lucro" in textos["plugins/hermes/references/adaptadores/ledger.md"]
    # pedido da conta inteira em cada anúncio também inflaria o lucro: a conferência proíbe, e a régua diz a condição
    for origem, texto in (*versoes("regua-decisao"), ("parametros", referencia("skills/regua-decisao/references/parametros-e-lucro.md"))):
        assert re.search(r"rode de novo com os pedidos do ledger e numeros: ledger, se o ledger disser quais pedidos "
                         r"vieram desta entidade", texto), origem


def test_fator_e_cac_real_usam_a_mesma_base_de_pedidos() -> None:
    # R$ 3.000, 60 pedidos atribuíveis, 100 pagos e 50 compras na plataforma: por CPA dá 0,83; pelos pagos, 0,50
    fator = re.search(r"Fator ledger ÷ plataforma = .*?É a única definição", prosa(skill("pnl-mensal"))).group(0)
    assert "O CPA do ledger é o CAC real acima" in fator
    assert re.search(r"compras atribuídas pela plataforma ÷ (?:os mesmos|esses) pedidos atribuíveis", fator)
    assert "pagos externos" not in fator, "outra base de pedidos dá outro número"
    assert "Ledger que não diz a origem do pedido não dá CAC real nem fator." in fator
    assert re.search(r"com os mesmos pedidos atribuíveis do CAC real; sem a origem do pedido no ledger, não há CAC real "
                     r"nem fator", prosa(nativa("pnl-mensal")))


def test_margem_por_pedido_usa_o_cac_real_do_pnl_mensal() -> None:
    item = re.search(r"^14\. (.*?)^15\. ", skill("auditoria-cro"), re.DOTALL | re.MULTILINE).group(1)
    trechos = {"auditoria-cro": prosa(item), "unit-economics": secao(skill("unit-economics"), "Modo oferta vigente"),
               "codex auditoria-cro": prosa(nativa("auditoria-cro")), "codex unit-economics": prosa(nativa("unit-economics"))}
    for origem, texto in trechos.items():
        assert re.search(r"CAC real[^.]*pnl-mensal", texto), origem
        assert re.search(r"CPA de plataforma (?:e CAC alvo não entram|não entra) no lugar dele", texto), origem
        assert re.search(r"(?:sem o CAC real|inclusive o CAC real|sem ele)\b[^.]*não verificado", texto), (
            f"{origem}: sem o CAC real, o item não sai com número")
        for frase in frases(texto):
            if "plataforma" in frase and re.search(r"\bC(?:AC|PA)\b", frase):
                assert "não entra" in frase or "CPA atribuído" in frase, f"{origem}: CAC de plataforma como custo real: {frase}"


# ── hermes-15: conferência da conta ──────────────────────────────────────────

CONFERENCIA = PLUGIN / "skills" / "unit-economics" / "scripts" / "conferir_conta.py"


def exemplo_da_conta() -> dict:
    """O exemplo da skill: 20,00 de gasto, 15,00 de contribuição e 5,00 de perda aprovada."""
    texto = (PLUGIN / "skills" / "unit-economics" / "references" / "conferencia-da-conta.md").read_text(encoding="utf-8")
    return json.loads(re.search(r"```json\n(.*?)```", texto, re.S)[1])


def conferir(entrada: dict) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, "-B", str(CONFERENCIA)], input=json.dumps(entrada),
                          capture_output=True, text=True, timeout=20)


@pytest.mark.parametrize("nivel,certo,errado", [
    (None, "limite", "limites"), (None, "ledger", "ledgers"),
    ("ledger", "contribuicao_centavos", "contribuicao"), ("limite", None, "teto"),
    ("plataforma", None, "gastos_centavos"), ("anuncios", "ultima_edicao", "ultima_edição"),
])
def test_campo_errado_na_conferencia_nao_apaga_o_alerta_de_perda(nivel, certo, errado) -> None:
    entrada = exemplo_da_conta()
    assert json.loads(conferir(entrada).stdout)["alerta_perda"] is True
    alvo = entrada if nivel is None else entrada[nivel]
    alvo = alvo[0] if isinstance(alvo, list) else alvo
    alvo[errado] = alvo.pop(certo) if certo else 1
    r = conferir(entrada)
    assert r.returncode == 2 and not r.stdout, "campo que o script não conhece não pode passar calado"
    assert r.stderr.startswith("conta: ") and f'"{errado}"' in r.stderr
    assert (certo or "fonte") in r.stderr, "o erro lista os campos aceitos"


def test_campo_errado_e_recusado_em_qualquer_anuncio_da_lista() -> None:
    entrada = exemplo_da_conta()
    segundo = dict(entrada["anuncios"][0], id="b", gasto_centavos=0)
    entrada["anuncios"].append(segundo)
    assert set(json.loads(conferir(entrada).stdout)["elegiveis"]) == {"a", "b"}
    segundo["ultima_edição"] = segundo.pop("ultima_edicao")
    r = conferir(entrada)
    assert r.returncode == 2 and '"ultima_edição"' in r.stderr


# hermes-13: a régua exige as duas datas, então a conferência suspende quem não tem as duas confirmadas.
@pytest.mark.parametrize("trocar,motivo", [
    ({}, None), ({"ultimo_aumento": "2026-05-09"}, None), ({"ultimo_aumento": "2026-05-10"}, None),
    ({"ultimo_aumento": "ausente"}, "aumento-incerto"), ({"ultimo_aumento": "2026-02-30"}, "aumento-incerto"),
    ({"ultimo_aumento": "2026-05-11"}, "aumento-incerto"), ({"ultimo_aumento": 3}, "aumento-incerto"),
    ({"fonte_aumento": "ausente"}, "aumento-incerto"), ({"fonte_aumento": " "}, "aumento-incerto"),
    ({"ultimo_aumento": "2026-05-09", "fonte_aumento": "ausente"}, "aumento-incerto"),
    ({"ultima_edicao": "ausente"}, "edicao-incerta"),
    ({"ultima_edicao": "ausente", "ultimo_aumento": "ausente"}, "edicao-incerta e aumento-incerto"),
])
def test_anuncio_sem_a_data_do_ultimo_aumento_fica_suspenso_com_o_motivo(trocar, motivo) -> None:
    entrada = exemplo_da_conta()
    anuncio = entrada["anuncios"][0]
    assert "ultimo_aumento" in anuncio and anuncio["ultimo_aumento"] is None, "o exemplo mostra o null de quem confirmou"
    for campo, valor in trocar.items():
        if valor == "ausente":
            del anuncio[campo]
        else:
            anuncio[campo] = valor
    r = conferir(entrada)
    assert r.returncode == 0, r.stderr
    r = json.loads(r.stdout)
    assert (r["elegiveis"], r["suspensos"]) == (({"a": 8}, {}) if motivo is None else ({}, {"a": motivo}))
    assert r["gasto_venda_centavos"] == 2000, "suspender o veredito não tira o gasto da conta"


@pytest.mark.parametrize("retirar,motivo", [
    (["ledger"], "sem ledger"), (["limite"], "sem limite aprovado"),
    (["contribuicao_centavos"], "sem contribuição no ledger"),
    (["ledger", "limite"], "sem ledger e sem limite aprovado"),
])
def test_alerta_nulo_diz_o_que_faltou(retirar, motivo) -> None:
    completo = json.loads(conferir(exemplo_da_conta()).stdout)
    assert completo["alerta_perda"] is True and completo["alerta_perda_motivo"] is None
    entrada = exemplo_da_conta()
    for campo in retirar:
        (entrada if campo in entrada else entrada["ledger"]).pop(campo)
    r = json.loads(conferir(entrada).stdout)
    assert r["alerta_perda"] is None and r["alerta_perda_motivo"] == motivo


def test_quem_le_a_conferencia_para_no_alerta_e_mostra_o_motivo_do_nulo() -> None:
    # com o alerta nulo o diário aceita proposta de aumento: quem segura é o texto
    esperado = {
        ("claude", "analise-diaria"): ("Verdadeiro, interrompa propostas de aumento e peça revisão humana.",
                                       "Nulo, a checagem está indisponível: mostre o alerta_perda_motivo."),
        ("codex", "analise-diaria"): ("Alerta de perda exige revisão e suspende propostas de aumento;",
                                      "nulo é checagem indisponível, com o alerta_perda_motivo ao lado."),
        ("claude", "unit-economics"): ("alerta_perda verdadeiro pede revisão humana.",
                                       "Nulo não é ausência de perda: mostre o alerta_perda_motivo."),
        ("codex", "unit-economics"): ("alerta_perda exige revisão humana quando verdadeiro.",
                                      "Nulo significa indisponível: mostre o alerta_perda_motivo."),
    }
    for (origem, nome), termos in esperado.items():
        texto = dict(versoes(nome))[origem]
        for termo in termos:
            assert termo in texto, f"{origem} {nome}: {termo}"
    conferencia = referencia("skills/unit-economics/references/conferencia-da-conta.md")
    assert "nulo não é ausência de perda. Solicite revisão humana" in conferencia


# ── hermes-6: uma definição só de anúncio cansado ────────────────────────────

def test_analisar_criativos_usa_a_definicao_de_cansaco_da_fadiga_criativa() -> None:
    dona = prosa(skill("fadiga-criativa"))
    for condicao in ("Frequência > 3,0", "CTR caiu > 15%", "> 7 dias", "TODAS verdadeiras"):
        assert condicao in dona, condicao
    for origem, texto in (("claude", prosa(skill("analisar-criativos"))), ("codex", prosa(nativa("analisar-criativos")))):
        assert re.search(r"exaustão[^:]*pela definição da (hermes:)?fadiga-criativa: as três condições[^.]*"
                         r"duas janelas iguais dela[^.]*não no período desta análise", texto), origem
        assert not re.search(r"frequência(?: alta|[^.;:]*\d)", texto), f"{origem}: número ou adjetivo próprio de frequência"
        assert 'Com uma ou duas, diga "observar"' in texto, f"{origem}: uma condição só não é exaustão"
        # R$ 60 de gasto passa no filtro desta análise e não no piso de opinião: a fadiga-criativa não opinaria
        assert re.search(r"As guardas dela vêm antes: abaixo do piso de opinião de fadiga \(piso_opiniao_fadiga\) ou em "
                         r"aprendizado, não chame de exaustão", texto), origem
    assert "piso_opiniao_fadiga" in dona and "Gatilho aprendizado-" in dona


def test_fadiga_no_diario_compara_janelas_iguais_e_nao_a_media_da_serie() -> None:
    alerta = re.search(r"- Fadiga: .*?(?=- Pacing:)", referencia("skills/analise-diaria/references/coleta-do-diario.md")).group(0)
    assert "contra a janela anterior de mesmo tamanho" in alerta
    assert "média da série" not in alerta, "a média da série acusa fadiga onde as duas janelas são iguais"


# ── hermes-17: conta pequena não é conta mal montada ─────────────────────────

def test_auditoria_de_estrutura_nao_reprova_a_conta_por_ser_pequena(tmp_path) -> None:
    item = re.search(r"^2\. (.*?)^3\. ", skill("auditoria-de-estrutura"), re.DOTALL | re.MULTILINE)
    dimensao = prosa(item.group(1))
    assert "por conjunto" in dimensao and "por campanha" not in dimensao.replace("não por campanha", "")
    # quem não paga nem o piso também não paga o volume: lido por último, o vermelho virava "é normal, não junte"
    vermelho, amarelo = dimensao.split("🛑")[1].split("⚠️")
    assert "não impede veredito" in amarelo.lower()
    assert re.search(r"nem num conjunto só: é o normal em conta pequena\. Explique isso e não recomende juntar", amarelo)
    # R$ 10.000 em 10 conjuntos de R$ 1.000 também é amarelo, e aí o conselho é o contrário
    assert re.search(r"com menos conjuntos pagaria: [^.]*pulverizada\. Recomende avaliar a junção[^.]*"
                     r"reinici[^.]*aprendizado", amarelo)
    criterio, acao = vermelho.split("Recomende", 1)
    assert not re.search(r"evento|conversões|compras|aprendizado|por semana|~ ?\d", criterio), \
        "o volume que a conta pequena não tem não reprova"
    for termo in ("piso_diagnostico", "janela mínima", "com menos conjuntos pagaria esse piso"):
        assert termo in criterio, termo
    assert re.search(r"^ juntar conjuntos até cada um passar do piso", acao)
    assert amarelo.strip().startswith("nos demais casos")
    # o piso citado é a chave que o script lê: abaixo dela a régua não opina, e 2 vendas em 7 dias já dão veredito
    assert decidir(tmp_path, gasto=49, conversoes=0, receita=0)["gatilho"] == "piso-diagnostico"
    assert decidir(tmp_path, gasto=250, conversoes=2, receita=200)["decisao"] == "pausar"
    codex = prosa(nativa("auditoria-de-estrutura"))
    assert "O volume de eventos do aprendizado vale por conjunto" in codex
    assert re.search(r"🛑 só quando a verba média por conjunto não paga nem o piso de diagnóstico na janela mínima "
                     r"e com menos conjuntos pagaria esse piso: recomende juntar conjuntos até cada um passar dele\. "
                     r"⚠️ nos demais casos em que não paga o volume do aprendizado: conta pequena[^;]*nem num conjunto só[^;]*; "
                     r"se com menos conjuntos pagaria o volume, recomende avaliar a junção", codex)


# ── hermes-18: o resumo da conta segue a regra do diário ─────────────────────

def test_resumo_da_conta_deixa_o_impulsionamento_fora_do_cpa_e_do_roas() -> None:
    resumo = secao(completa("analise-diaria"), "Modo snapshot")
    codex = nativa("analise-diaria")
    for origem, texto in (("claude", resumo), ("codex", prosa(codex[codex.index("Snapshot: "):]).split("Nenhuma criação")[0])):
        assert "blended" not in texto, origem
        assert "optimization_goal" in texto, f"{origem}: é o campo que separa venda de impulsionamento"
        assert re.search(r"CPA, ROAS e CTR do consolidado só com o tráfego de venda", texto), origem
        assert re.search(r"impulsionamento[^.;]*linha própria[.;]", texto), origem
    assert re.search(r"level=adset com gasto, compras, receita, cliques, impressões e optimization_goal", resumo), (
        "sem a consulta por conjunto não há como separar a venda")
    assert "e não pelos campos prontos da conta" in resumo
    # quem está no resumo só abre este arquivo: a regra vem inteira, sem apontar para o texto do diário
    assert re.search(r"optimization_goal do conjunto e pelo objetivo da campanha, nunca pelo nome", resumo)
    assert "Boost fora da régua" not in resumo
    assert "fica fora de CPA, ROAS, CTR e veredito, com o gasto numa linha própria" in prosa(skill("analise-diaria"))
    assert "fica FORA de CPA/ROAS/CTR médios e de qualquer veredito" in \
        referencia("skills/analise-diaria/references/coleta-do-diario.md")


# ── hermes-19: CAC e ROAS do mês com os mesmos pedidos ───────────────────────

def test_cac_e_roas_do_mes_usam_os_mesmos_pedidos() -> None:
    for origem, texto in (("claude", prosa(skill("pnl-mensal"))), ("codex", prosa(nativa("pnl-mensal")))):
        assert "CAC real = ads de venda ÷ pedidos atribuíveis" in texto, origem
        assert "ROAS real = receita líquida desses mesmos pedidos ÷ ads de venda" in texto, origem
        assert not re.search(r"receita ?[÷/] ?(ads|pedidos)", texto), f"{origem}: receita sem dizer qual"
        assert re.search(r"custo de anúncio por pedido total.{0,60}receita total por real de anúncio.{0,120}"
                         r"não os compare com o CAC máximo nem com o ROAS breakeven", texto), \
            f"{origem}: o número geral tem outro nome e não vai para a régua"
        assert "fica fora de CAC real e ROAS real" in texto, f"{origem}: o impulsionamento só entra na cascata"


# ── hermes-20: permissão só para o script da skill, pelo caminho ─────────────

def permissoes(texto: str) -> list[str]:
    """Toda liberação de terminal do cabeçalho, em qualquer forma de YAML: vírgula, espaço, aspas ou lista."""
    return re.findall(r'Bash(?:\((?:[^()"]|"[^"]*")*\))?', texto.split("\n---\n")[0])


# Um script do plugin, pelo caminho inteiro e entre aspas, e nada antes nem no lugar dele.
SCRIPT_PELO_CAMINHO = re.compile(
    r'Bash\(((?:node|python3 -B) "\$\{CLAUDE_PLUGIN_ROOT\}/(skills/[a-z-]+/scripts/[a-z_-]+\.(?:mjs|py))"(?: ([a-z]+))?) \*\)')


@pytest.mark.parametrize("larga", [
    "Bash", "Bash(*)", "Bash(node:*)", "Bash(node *)", "Bash(node -e *)", "Bash(python3:*)", "Bash(python3 *)",
    "Bash(python3 -B *)", "Bash(python3 -c *)", "Bash(sh:*)", 'Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/*" *)',
    'Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/regua-decisao/scripts/regua-decisao.mjs*)',
])
def test_regra_de_terminal_sem_o_caminho_do_script_e_recusada(larga) -> None:
    boa = 'Bash(node "${CLAUDE_PLUGIN_ROOT}/skills/regua-decisao/scripts/regua-decisao.mjs" *)'
    for campo in ("{}, {}", "Read Grep {} {}", '"{}, {}"', "[Read, {}, {}]", "\n  - Read\n  - {}\n  - {}", "\n- {}\n- {}"):
        def achadas(primeira, segunda):
            return permissoes(f"---\nname: x\nallowed-tools: {campo.format(primeira, segunda)}\n---\n# X\n")
        assert achadas(boa, boa) == [boa, boa], campo
        # a permissão larga aparece mesmo ao lado de uma estreita, e nenhuma forma de escrever a esconde
        assert not all(SCRIPT_PELO_CAMINHO.fullmatch(r) for r in achadas(boa, larga)), (campo, larga)
        assert not all(SCRIPT_PELO_CAMINHO.fullmatch(r) for r in achadas(larga, boa)), (campo, larga)


def test_skill_do_hermes_so_libera_no_terminal_o_script_que_ela_manda_rodar() -> None:
    faltas, liberados = [], {}
    for arquivo in sorted((PLUGIN / "skills").glob("*/SKILL.md")):
        nome = arquivo.parent.name
        for regra in permissoes(skill(nome)):
            achado = SCRIPT_PELO_CAMINHO.fullmatch(regra)
            if not achado:
                faltas.append(f"{nome}: {regra} libera mais que um script")
                continue
            comando, caminho, acao = achado.groups()
            if not (PLUGIN / caminho).is_file():
                faltas.append(f"{nome}: {caminho} não existe")
            # A regra casa o texto do comando, e o Claude Code só troca a variável dele no SKILL.md: se o núcleo
            # não mostra o comando, ou o escreve de outro jeito, a liberação não vale.
            corpo = skill(nome).split("\n---\n", 1)[1]
            if comando.removesuffix(f" {acao}") not in corpo or (acao and acao not in corpo):
                faltas.append(f"{nome}: o núcleo não manda rodar {comando}")
            liberados.setdefault(nome, set()).add((Path(caminho).name, acao))
    assert not faltas, "\n".join(faltas)
    assert liberados["regua-decisao"] == {("regua-decisao.mjs", None)}
    assert liberados["analisar-produto"] == {("analisar-produto.mjs", None)}
    assert liberados["unit-economics"] == {("oferta.py", None), ("conferir_conta.py", None)}
    # gravar e retomar escrevem no projeto: continuam pedindo permissão
    consulta = {("diaria.py", "recorte"), ("diaria.py", "consultar"), ("diaria.py", "serie")}
    assert liberados["analise-diaria"] == consulta | {("conferir_conta.py", None)}
    assert liberados["otimizar-verba"] == {("diaria.py", "consultar")}


def test_acao_liberada_do_diario_nao_grava_nada(tmp_path) -> None:
    diaria = PLUGIN / "skills" / "analise-diaria" / "scripts" / "diaria.py"
    entradas = {"recorte": {"conta": "demo", "fuso": "UTC", "moeda": "BRL"},
                "consultar": {"conta": "demo", "dia_referencia": "2026-11-30"},
                "serie": {"conta": "demo", "inicio": "2026-11-29", "fim": "2026-11-30"}}
    acoes = {r.rsplit(" ", 2)[1] for r in permissoes(skill("analise-diaria")) if "diaria.py" in r}
    assert acoes == set(entradas)
    for acao, entrada in entradas.items():
        r = subprocess.run([sys.executable, "-B", str(diaria), acao, str(tmp_path)], input=json.dumps(entrada),
                           capture_output=True, text=True, timeout=20)
        assert r.returncode == 0, r.stderr
        assert not list(tmp_path.rglob("*")), f"{acao} criou arquivo na base"
