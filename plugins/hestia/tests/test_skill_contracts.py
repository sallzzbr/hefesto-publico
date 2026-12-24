"""Contratos das skills e commands do hestia — o plugin so tinha golden test de script.

O que trava (auditoria de 2026-09-01): toda escrita confirma antes de gravar; skills de
analise sao 100% leitura; investimentos nunca recomenda ativo; cada command aponta para uma
skill que existe; todo script citado nas skills existe em scripts/; versoes em sincronia; sem
dado pessoal. E o codigo que mexe com dinheiro — a prosa que o modelo carrega e contrato.
"""

from __future__ import annotations

import json
import re
import shlex
from pathlib import Path

import pytest

PLUGIN = Path(__file__).resolve().parent.parent
RAIZ = PLUGIN.parent.parent
SKILLS = sorted(p.name for p in (PLUGIN / "skills").iterdir() if p.is_dir())
COMMANDS = sorted(p.stem for p in (PLUGIN / "commands").glob("*.md"))
ESCREVEM = {"orcamento", "mercado", "investimentos"}
SO_LEITURA = {"analisar-gastos", "analisar-mercado", "analisar-investimentos"}


def skill(nome: str) -> str:
    return (PLUGIN / "skills" / nome / "SKILL.md").read_text(encoding="utf-8")


def referencias(nome: str) -> dict[str, str]:
    pasta = PLUGIN / "skills" / nome / "references"
    return {p.name: p.read_text(encoding="utf-8") for p in sorted(pasta.glob("*.md"))}


def skill_completa(nome: str) -> str:
    """O SKILL.md e as references dele: levar um trecho para uma reference nao pode apagar a regra."""
    return "\n".join([skill(nome), *referencias(nome).values()])


def descricao(texto: str) -> str:
    m = re.match(r"^---\n(.*?)\n---", texto, re.S)
    assert m, "SKILL.md sem frontmatter"
    d = re.search(r"^description:\s*(.*)$", m.group(1), re.M)
    assert d, "frontmatter sem description"
    return d.group(1).strip().strip('"')


def test_inventario_de_skills_e_o_esperado() -> None:
    assert SKILLS == sorted(ESCREVEM | SO_LEITURA), SKILLS


@pytest.mark.parametrize("nome", SKILLS)
def test_description_tem_gatilho_e_tamanho_de_roteamento(nome: str) -> None:
    d = descricao(skill(nome))
    assert len(d) >= 80, f"{nome}: description curta ({len(d)})"
    assert re.search(r"Use (when|quando|para)", d), f"{nome}: sem gatilho de uso"


@pytest.mark.parametrize("nome", sorted(ESCREVEM))
def test_skill_que_escreve_confirma_antes_de_gravar(nome: str) -> None:
    texto = skill(nome)
    assert re.search(r"Confirme antes de QUALQUER escrita|confirma(ção)? antes de (toda )?escrita", texto), (
        f"{nome}: a regra 'confirma antes de gravar' sumiu do SKILL.md"
    )


@pytest.mark.parametrize("nome", sorted(SO_LEITURA))
def test_skill_de_analise_e_so_leitura(nome: str) -> None:
    texto = skill(nome)
    assert "100% leitura" in texto, f"{nome}: perdeu a declaracao '100% leitura'"
    assert re.search(r"[Nn]unca cria, edita ou apaga|[Úu]nica escrita poss[íi]vel", texto), (
        f"{nome}: perdeu a proibicao de escrita (ou a excecao unica: relatorio em arquivo separado)"
    )


# --- distribuicao Codex: gravar exige mostrar e confirmar (achado CX-01) ----------------------

CODEX_SKILLS = RAIZ / "codex" / "plugins" / "hestia" / "skills"
# Formas de "o pedido ja autoriza a escrita" que as skills nativas usavam ate a 0.1.5. Comparadas
# sem caixa e com espacos colapsados, para que quebra de linha nao esconda a volta do texto.
REAPROVEITA_AUTORIZACAO = [
    "execute se já autorizado",
    "já estiver autorizada",
    "dentro da autorização existente",
    "aprovação apenas para mutações novas",
    "quando já autorizado",
    "segue a autorização já dada",
    "segue autorização",
]


def nas_duas(nome: str) -> tuple[str, str]:
    """O que o modelo le sobre a skill em cada distribuicao: no Claude, o SKILL.md com as references."""
    return " ".join(skill_completa(nome).split()), skill_codex(nome)


def skill_codex(nome: str) -> str:
    return " ".join((CODEX_SKILLS / nome / "SKILL.md").read_text(encoding="utf-8").split())


def test_inventario_codex_e_o_mesmo_do_claude() -> None:
    assert sorted(p.name for p in CODEX_SKILLS.iterdir() if p.is_dir()) == SKILLS


@pytest.mark.parametrize("nome", SKILLS)
def test_skill_codex_nao_trata_o_pedido_como_autorizacao_de_escrita(nome: str) -> None:
    """No Claude, toda escrita mostra a linha exata e espera o ok. As skills nativas Codex diziam
    "execute se ja autorizado", e o proprio pedido de lancar virava autorizacao: tipo ou valor
    mal lido ia direto para o livro financeiro. Decisao do dono: o Codex volta a mostrar e pedir
    ok, salvo o usuario dizer explicitamente na sessao que pode gravar sem mostrar."""
    texto = skill_codex(nome).lower()
    for frase in REAPROVEITA_AUTORIZACAO:
        assert frase not in texto, f"codex/{nome}: voltou '{frase}'"
    assert "espere o ok do usuário" in texto, f"codex/{nome}: sem a confirmacao antes de gravar"
    assert "não autoriza a escrita" in texto, f"codex/{nome}: pedido ainda vale como autorizacao"
    assert "explicitamente, nesta sessão, que pode gravar sem mostrar" in texto, (
        f"codex/{nome}: a unica excecao (dispensa explicita na sessao) sumiu ou mudou"
    )
    assert "prevalece sobre o reaproveitamento de autorização do runtime" in texto, (
        f"codex/{nome}: a regra precisa dizer que vence o RUNTIME compartilhado"
    )


@pytest.mark.parametrize("nome", sorted(ESCREVEM))
def test_skill_codex_que_grava_no_livro_mostra_a_linha_ou_o_lote_final(nome: str) -> None:
    texto = skill_codex(nome).lower()
    assert "mostre a linha ou o lote final exato" in texto, (
        f"codex/{nome}: a confirmacao precisa mostrar o que sera gravado, nao so perguntar"
    )


# --- resgate como transferencia e nota antiga em arquivo migrado (Claude e Codex) -------------

def _colapsado(caminho: Path) -> str:
    return " ".join(caminho.read_text(encoding="utf-8").split())


TEXTOS_DO_PLUGIN = sorted(
    [*(PLUGIN / "skills").rglob("*.md"), *(PLUGIN / "commands").glob("*.md"), PLUGIN / "README.md",
     *CODEX_SKILLS.glob("*/SKILL.md")]
)
# Formas de "resgate e receita" que a 0.13.0 escreveu antes da decisao de trata-lo como
# transferencia de volta. Voltar a qualquer uma delas faria a skill narrar o contrario do script.
RESGATE_COMO_RECEITA = [
    "resgate continua somando em receitas",
    "resgate) continua somando em receitas",
    "resgate) continua receita",
    "resgate (receita em `investimentos`) continua receita",
]


def test_nenhum_texto_diz_que_resgate_e_receita() -> None:
    for caminho in TEXTOS_DO_PLUGIN:
        texto = _colapsado(caminho).lower()
        for frase in RESGATE_COMO_RECEITA:
            assert frase not in texto, f"{caminho.relative_to(RAIZ)}: voltou '{frase}'"


def test_resumo_do_mes_nomeia_o_resgatado_nas_duas_distribuicoes() -> None:
    assert "**Resgatado no mês**" in _colapsado(PLUGIN / "skills" / "orcamento" / "SKILL.md")
    assert "`resgatado_no_mes`" in _colapsado(CODEX_SKILLS / "orcamento" / "SKILL.md")
    assert "`resgatado_no_mes`" in _colapsado(CODEX_SKILLS / "analisar-gastos" / "SKILL.md")


def test_analisar_gastos_diz_qual_saldo_vai_no_exemplo() -> None:
    """O exemplo "saldo R$ 1.240,00, R$ 380,00 acima de maio" e a poupanca do mes; a queda do
    caixa explicada pelo aporte nao e piora. Sem isso a skill compara o caixa e le o mes em que
    o usuario mais investiu como o pior."""
    for caminho in (PLUGIN / "skills" / "analisar-gastos" / "SKILL.md",
                    CODEX_SKILLS / "analisar-gastos" / "SKILL.md"):
        texto = _colapsado(caminho)
        assert "`poupanca_delta`" in texto, caminho.relative_to(RAIZ)
        assert "`investido_delta`" in texto and "não é piora" in texto, caminho.relative_to(RAIZ)


def test_mercado_cita_o_filtro_das_linhas_sem_identificador() -> None:
    for texto in nas_duas("mercado"):
        assert "--sem-nota" in texto


def test_investimentos_nunca_recomenda_ativo() -> None:
    # A lista do que a skill NAO faz e o guardrail; a frase e a mesma nas duas skills de proposito.
    for nome in ("investimentos", "analisar-investimentos"):
        texto = skill(nome)
        assert re.search(r"recomendar ativo, papel, fundo ou corretora espec[íi]ficos", texto), (
            f"{nome}: guardrail 'nao recomenda ativo/papel/fundo/corretora' sumiu"
        )


def comando(nome: str) -> str:
    return (PLUGIN / "commands" / f"{nome}.md").read_text(encoding="utf-8")


def destino(nome: str) -> str:
    """Skill em que a pessoa cai ao digitar /hestia:<nome>."""
    if nome in COMMANDS:
        m = re.search(r"skills? `([a-z-]+)`", comando(nome))
        assert m, f"/hestia:{nome}: nao diz qual skill usa"
        nome = m.group(1)
    assert nome in SKILLS, f"/hestia:{nome}: nao existe"
    return nome


def test_atalho_leva_a_uma_skill_sem_ocupar_o_lugar_dela() -> None:
    """No Claude Code o comando vence a skill de mesmo nome: pedir para registrar a nota chegava
    ao comando de analise. Os atalhos que ficam sao para digitar; o modelo escolhe pela skill."""
    assert len(COMMANDS) == 12, COMMANDS
    for cmd in COMMANDS:
        assert cmd not in SKILLS, f"/hestia:{cmd}: esconde a skill de mesmo nome"
        destino(cmd)
        cabecalho = comando(cmd).split("\n---\n", 1)[0]
        assert "\ndisable-model-invocation: true" in cabecalho, f"/hestia:{cmd}: aparece na lista do modelo"


@pytest.mark.parametrize("nome", ["mercado", "investimentos"])
def test_registro_encaminha_quem_pede_analise(nome: str) -> None:
    # Ate a 1.x, `/hestia:<nome>` abria a analise; quem digita por habito nao pode cair num pedido de nota.
    abertura = skill(nome).split("\n## ", 1)[0].split("\n---\n", 1)[1]
    assert re.search(rf"[Pp]edido de análise[^.]*`analisar-{nome}`: siga com ela", " ".join(abertura.split())), nome
    assert re.search(r"Sem pedido nenhum, pergunte se é para registrar[^.]* ou ver a análise\.", " ".join(abertura.split())), nome


def test_analise_respeita_o_recorte_do_pedido() -> None:
    assert re.search(r"Com produto ou tipo no pedido \(.café.\), analise só ele", " ".join(skill("analisar-mercado").split()))
    assert re.search(r"Sem foco no pedido, entregue as seções 1 a 4; com foco[^.]*, só a pedida",
                     " ".join(skill("analisar-investimentos").split()))


def test_atalho_citado_leva_para_onde_o_texto_diz() -> None:
    """Titulo com atalho promete chegar naquela skill. No corpo, so nome de skill, e outra que nao a atual:
    o atalho esta fora da lista do modelo, e a ferramenta Skill devolve erro se o agente o chamar."""
    textos = [(f"skill {nome}", nome, skill(nome)) for nome in SKILLS]
    textos += [(f"comando {cmd}", destino(cmd), comando(cmd)) for cmd in COMMANDS]
    textos += [(str(p.relative_to(PLUGIN)), p.relative_to(PLUGIN).parts[1], p.read_text(encoding="utf-8"))
               for p in (PLUGIN / "skills").glob("*/references/**/*.md")]
    titulos, citados = 0, 0
    for onde, aqui, texto in textos:
        for linha in texto.splitlines():
            for nome in re.findall(r"/?hestia:([a-z-]+)", linha):  # a ferramenta Skill recebe o nome sem a barra
                if linha.startswith("#"):
                    assert destino(nome) == aqui, f"{onde}: '{linha}' anuncia /hestia:{nome}"
                    titulos += 1
                else:
                    assert nome in SKILLS and nome != aqui, f"{onde}: manda o agente para /hestia:{nome}"
                    assert "aponte" not in linha, f"{onde}: manda a pessoa digitar o que o agente pode seguir"
                    citados += 1
    assert titulos >= 4 and citados >= 2, (titulos, citados)  # menos que isso, a busca deixou de achar


def test_scripts_citados_nos_textos_existem() -> None:
    existentes = {p.name for p in (PLUGIN / "scripts").glob("*.py")}
    for caminho in TEXTOS_DO_PLUGIN:
        for citado in set(re.findall(r"\b([a-z_]+\.py)\b", caminho.read_text(encoding="utf-8"))):
            assert citado in existentes, f"{caminho.relative_to(RAIZ)} cita {citado}, que nao existe em scripts/"


def test_comando_de_script_aguenta_espaco_no_caminho_do_plugin() -> None:
    """Sem aspas o shell parte o caminho no espaco, e o Python procura um arquivo que nao existe."""
    comandos = [(caminho.relative_to(RAIZ), comando) for caminho in TEXTOS_DO_PLUGIN
                for comando in re.findall(r"python3? +[^\n`]*CLAUDE_PLUGIN_ROOT[^\n`]*", caminho.read_text(encoding="utf-8"))]
    assert len(comandos) >= 19, len(comandos)
    for onde, comando in comandos:
        palavras = shlex.split(comando.rstrip(" \\").replace("${CLAUDE_PLUGIN_ROOT}", "/pasta com espaco"))
        assert re.fullmatch(r"/pasta com espaco/scripts/[a-z_]+\.py", palavras[1]), f"{onde}: {comando}"


def test_versoes_em_sincronia() -> None:
    pj = json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))
    mp = json.loads((RAIZ / ".claude-plugin" / "marketplace.json").read_text(encoding="utf-8"))
    entrada = next(p for p in mp["plugins"] if p["name"] == "hestia")
    assert pj["version"] == entrada["version"]


def test_sem_dado_pessoal_no_plugin() -> None:
    proibidos = [re.compile(r"/Users/"), re.compile(r"@gmail\.com")]
    for path in PLUGIN.rglob("*"):
        if path.is_dir() or "tests" in path.parts or path.suffix in {".png", ".pyc"}:
            continue
        texto = path.read_text(encoding="utf-8", errors="ignore")
        for re_ in proibidos:
            assert not re_.search(texto), f"{path.relative_to(PLUGIN)} casa {re_.pattern}"


def test_abertura_descricao_usa_nome_para_relatorios_sem_substituir_journal():
    from pathlib import Path
    texto = (Path(__file__).parent.parent / 'skills/orcamento/references/abertura-mes-segura.md').read_text()
    assert 'descrição da linha no livro é o `nome` da recorrência' in texto
    assert 'essa estimativa não substitui o registro da abertura' in " ".join(texto.split())


@pytest.mark.parametrize("nome", sorted(ESCREVEM))
def test_reconciliar_escrita_parcial_ou_incerta_antes_de_repetir(nome):
    for texto in (skill(nome), skill_codex(nome)):
        regra = " ".join(texto.lower().split())
        assert "releia imediatamente antes" in regra and "releia depois" in regra
        assert "resultado incerto" in regra and "nunca repita" in regra and "arquivo" in regra
        assert "pendente" in regra and "interrompa" in regra


def test_mercado_confere_a_extracao_antes_do_catalogo_e_declara_o_limite():
    for texto in (_colapsado(PLUGIN / "skills" / "mercado" / "SKILL.md"),
                  _colapsado(CODEX_SKILLS / "mercado" / "SKILL.md")):
        assert "extracao.py" in texto and "Extração conferida" in texto
        assert "a transcrição, não a imagem" in texto
        assert "`linhas_csv`" in texto and "transcrição" in texto


def test_exemplo_de_extracao_da_skill_roda_no_script(monkeypatch):
    import io
    from executar import rodar
    exemplo = re.search(r"```json\n(.*?)```", referencias("mercado")["registrar-nota.md"], re.S).group(1)
    monkeypatch.setattr("sys.stdin", io.StringIO(exemplo))
    r = rodar("extracao.py", "--extracao", "-")
    assert r["estado"] == "pronto_para_revisao" and r["conferencia_do_total"]["estado"] == "confere"
    assert r["itens_prontos"][1]["quantidade"] is None


@pytest.mark.parametrize("arquivo", ["skills/mercado/references/itens-e-catalogo.md", "README.md"])
def test_exemplos_de_compra_e_catalogo_chegam_a_um_preco_por_quilo(arquivo, tmp_path):
    """O exemplo da propria skill derrubava a analise: `1 un` de arroz com base `kg`."""
    from executar import rodar
    blocos = re.findall(r"```\n(.*?)```", (PLUGIN / arquivo).read_text(encoding="utf-8"), re.S)
    args = []
    for opcao, cabecalho in (("--itens", "data;mercado;produto;"), ("--catalogo", "produto;tipo;marca;")):
        com_dados = [b for b in blocos if b.startswith(cabecalho) and b.count("\n") > 1]
        caminho = tmp_path / f"{opcao[2:]}.csv"
        caminho.write_text(com_dados[0], encoding="utf-8")
        args += [opcao, str(caminho)]
    r = rodar("mercado.py", *args)
    arroz = next(e for e in r["evolucao_de_preco"] if e["produto"] == "Arroz Camil 5kg")
    assert (arroz["preco_ultimo"], arroz["unidade_base"]) == ("3.78", "kg")
    assert "sem_conversao" not in r


def test_valor_do_movimento_e_sempre_positivo_nas_duas_distribuicoes():
    for texto in (_colapsado(PLUGIN / "skills" / "investimentos" / "SKILL.md"),
                  _colapsado(CODEX_SKILLS / "investimentos" / "SKILL.md")):
        assert "sempre positivo" in texto.replace("**", "") and "sentido vem de `operacao`" in texto


def test_analise_de_mercado_explica_preco_pago_e_item_sem_conversao():
    for texto in (_colapsado(PLUGIN / "skills" / "analisar-mercado" / "SKILL.md"),
                  _colapsado(CODEX_SKILLS / "analisar-mercado" / "SKILL.md")):
        assert "`preco_medio_etiqueta`" in texto and "`sem_conversao`" in texto and "`conteudo`" in texto
        assert "para o script com erro" not in texto
        # Sem conversao, a compra sai tambem do desvio de quantidade e da lista sugerida.
        assert "fora das comparações de preço e de quantidade" in texto
        # Quem pagou mais que a etiqueta ouvia que houve desconto.
        assert re.search(r"[Pp]ago menor é desconto[^.]*\. Pago maior não é[^.]*confer", texto)


def test_investimentos_narram_os_avisos_dos_scripts_nas_duas_distribuicoes():
    for registro, analise in zip(nas_duas("investimentos"), nas_duas("analisar-investimentos")):
        assert "`print_mais_antigo_que_a_carteira`" in registro and "só o snapshot" in registro
        assert "`snapshot_se_cadastrar`" in registro
        assert "`snapshot_antes_do_inicio`" in analise and "`inicio_sugerido`" in analise
        assert "`falta_snapshot_no_fim`" in analise and "`fim_sugerido`" in analise
        assert "Total `null`" in analise and "nenhum arquivo prova que exist" in analise
        # Sem print no periodo, o script nao sabe se o ativo so nao foi atualizado ou se ja tinha saido.
        assert re.search(r"`snapshots_no_periodo: 0`.{0,60}não ter sido atualizado ou já ter saído.{0,20}pergunte", analise)
        # Sem os movimentos, o total da evolucao sai sem o ativo comprado antes do primeiro print.
        assert re.search(r"[Ee]volu[cç][aã]o.{0,60}`--snapshots`.{0,30}`--movimentos`", analise)
    # No comando pronto, colchete quer dizer opcional: a skill rodaria sem os dois arquivos.
    assert "--snapshots <snapshots.csv> --carteira <carteira.csv> --movimentos <movimentos.csv> [" in nas_duas(
        "analisar-investimentos")[0]
    # Primeiro print, sem carteira.csv, e print so com ativo novo: quem seguia o texto parava num erro do script.
    registro = nas_duas("investimentos")[0]
    assert "cadastre os ativos do print pelo Fluxo 3, cada um com o primeiro snapshot" in registro
    assert "passe só o segundo JSON" in registro


@pytest.mark.parametrize("arquivo", ["skills/analisar-investimentos/SKILL.md", "commands/meta.md", "README.md"])
def test_com_varias_metas_ritmo_e_previsao_exigem_movimentos_separados(arquivo):
    texto = _colapsado(PLUGIN / arquivo).replace("**", "")
    assert re.search(r"Com mais de uma meta[^.]*só saem com os movimentos de cada (?:uma|meta) separados", texto)


def test_desconto_distribuido_pede_tambem_o_total_pago_nas_duas_distribuicoes():
    """Item sem quantidade legivel nao mostra a distribuicao na conta: so o total pago encerra a duvida."""
    for texto in nas_duas("mercado"):
        assert "o valor pago de cada item e o `total_da_nota` entram como `confirmado`" in texto
    # Com itens cheios e total liquido, confirmar so o total nao encerra: o script pergunta de novo.
    assert "Confirmar só o `total_da_nota` basta quando ele é igual à soma dos itens" in nas_duas("mercado")[0]


def test_analise_de_gastos_abre_dizendo_que_o_mes_nao_fechou():
    for texto in (_colapsado(PLUGIN / "skills" / "analisar-gastos" / "SKILL.md"),
                  _colapsado(CODEX_SKILLS / "analisar-gastos" / "SKILL.md")):
        assert "`mes_em_curso`" in texto and "o mês ainda não fechou" in texto
        # A abertura do mes lanca as contas no dia cadastrado: o livro tem data que ainda nao chegou.
        assert "só até hoje" not in texto and "inclusive conta com data que ainda não chegou" in texto
        assert "último mês fechado, com `--mes`" in texto
    assert "Mês em curso" in _colapsado(PLUGIN / "commands" / "analisar.md")


def test_exemplo_de_varios_meses_da_skill_roda_no_script(tmp_path):
    """A skill mostra um arquivo por mes. Copiar o exemplo tem que dar a variacao dos tres."""
    from executar import rodar
    bloco = re.search(r"```bash\n(python3 .*?mercado\.py.*?)```", skill("analisar-mercado"), re.S).group(1)
    argumentos = bloco.replace("\\\n", " ").split("[")[0].split()[2:]
    meses = [a for a in argumentos if a.endswith("-itens.csv")]
    assert len(meses) == 3
    for arquivo, preco in zip(meses, ("40,00", "42,00", "44,00")):
        (tmp_path / arquivo).write_text("data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota\n"
                                        f"{arquivo[:7]}-10;M;Café;1;kg;{preco};{preco};\n", encoding="utf-8")
    (tmp_path / "produtos.csv").write_text("produto;unidade_base\nCafé;kg\n", encoding="utf-8")
    r = rodar("mercado.py", *[str(tmp_path / a) if a.endswith(".csv") else a for a in argumentos])
    assert r["evolucao_de_preco"][0]["variacao_pct"] == "10.00"
    codex = _colapsado(CODEX_SKILLS / "analisar-mercado" / "SKILL.md")
    assert "--itens <arquivos...>" in codex and "concaten" not in codex


def test_status_explica_os_dois_saldos_e_a_conta_paga_com_outro_valor():
    for texto in nas_duas("orcamento"):
        for campo in ("sem_receitas_a_cair", "com_receitas_a_cair", "em_duvida", "lancadas_com_outro_valor",
                      "lancadas_mais_de_uma_vez"):
            assert f"`{campo}`" in texto, campo
        assert "mesmo com outro valor" in texto and "apenas pares de mesmo valor" not in texto
    atalho = _colapsado(PLUGIN / "commands" / "status.md")
    assert "dois saldos projetados" in atalho and "outro valor" in atalho


@pytest.mark.parametrize("arquivo", ["skills/analisar-investimentos/SKILL.md", "commands/meta.md", "README.md",
                                     "../../codex/plugins/hestia/skills/analisar-investimentos/SKILL.md"])
def test_valor_ja_juntado_na_meta_e_perguntado_a_cada_analise(arquivo):
    """O script exige o numero e nenhum arquivo guarda. Decisao do dono: perguntar, e dizer isso."""
    texto = _colapsado(PLUGIN / arquivo).replace("**", "")
    assert re.search(r"quanto já foi juntado em cada meta[^.]*a cada análise", texto)
    assert "nenhum arquivo guarda" in texto.lower()


# --- gravacao, correcao, fatura, estorno e nota ja ditada (hestia-17, 19, 20, 21) --------------
GRAVACAO = PLUGIN / "skills/orcamento/references/gravacao-segura.md"
ORDEM_DA_GRAVACAO = ("baixe", "`gravacao.py`", "crie o arquivo novo como csv", "releia depois", "compare",
                     "mande o antigo para a lixeira")


def _secao(caminho: Path, titulo: str) -> str:
    texto = caminho.read_text(encoding="utf-8")
    assert texto.count(f"\n## {titulo}") == 1, f"{caminho.relative_to(RAIZ)}: sem a secao {titulo!r}"
    return " ".join(texto.split(f"\n## {titulo}", 1)[1].split("\n## ", 1)[0].split())


def _em_ordem(texto: str, trechos: tuple[str, ...]) -> None:
    posicao = -1
    for trecho in trechos:
        posicao = texto.find(trecho, posicao + 1)
        assert posicao >= 0, f"{trecho!r} falta, ou esta fora da ordem {trechos}"


def test_as_tres_skills_que_gravam_seguem_um_so_passo_a_passo():
    """Cada uma mandava "acrescentar a linha", que o conector nao faz: ele cria arquivo e manda para a lixeira."""
    nucleos = set()
    for base, raiz in ((PLUGIN / "skills", "${CLAUDE_PLUGIN_ROOT}/"), (CODEX_SKILLS, "../../shared/")):
        for nome in sorted(ESCREVEM):
            secao = _secao(base / nome / "SKILL.md", "Escrita segura no Drive")
            nucleo, fim, _ = secao.partition("peça que o usuário apague o antigo.")
            assert fim and f"`{raiz}skills/orcamento/references/gravacao-segura.md`" in nucleo, (base, nome)
            _em_ordem(nucleo.lower(), ORDEM_DA_GRAVACAO)
            nucleos.add(nucleo.replace(raiz, ""))
    assert len(nucleos) == 1, "as seis copias do nucleo tem que ser a mesma"


def test_referencia_de_gravacao_traz_a_ordem_e_os_casos_dificeis():
    passos = _secao(GRAVACAO, "Passo a passo")
    _em_ordem(passos, ("**Ache o arquivo**", "**Baixe", 'gravacao.py" montar', "espere o ok", "**Releia imediatamente antes",
                       "**Crie o arquivo novo**", "planilha do Google", "**Releia depois", "**Só então mande o antigo para a lixeira**"))
    texto = GRAVACAO.read_text(encoding="utf-8")
    for caso, regras in {
        "Dois arquivos com o mesmo nome": ("Não leia nem grave em nenhum dos dois até saber qual vale",
                                           "Nunca junte os dois por conta própria"),
        "O arquivo criado saiu diferente": ("O antigo fica onde está", "Mande para a lixeira só o que esta operação criou"),
        "Lixeira recusada": ("não insista, e não tente renomear, mover nem copiar", "peça que o usuário apague o antigo"),
        "Duas sessões ao mesmo tempo": ("Mande para a lixeira só o arquivo que você criou",
                                        "Baixe o que a outra sessão gravou, refaça a cópia a partir dele"),
        "Timeout ou resposta incerta": ("Nunca repita a criação",),
    }.items():
        assert f"\n### {caso}\n" in texto, caso
        assert texto.count(f'"{caso}"') >= 1, f"{caso}: nenhum passo leva a esta regra"
        _em_ordem(" ".join(texto.split(f"\n### {caso}\n", 1)[1].split("\n### ", 1)[0].split()), regras)
    # A busca do Drive pode atrasar, e a criacao pode terminar depois do erro: concluir cedo cria o arquivo duas vezes.
    _em_ordem(passos, ("**Procure outra vez pelo nome.**", "o novo ainda não aparece, espere", "**Só então mande o antigo"))
    _em_ordem(_colapsado(GRAVACAO).split("### Timeout ou resposta incerta", 1)[1],
              ("Nunca repita a criação", "espere um minuto e procure de novo", "a gravação não aconteceu", "nova confirmação"))


def test_quem_so_le_tambem_para_diante_de_dois_arquivos_com_o_mesmo_nome():
    """Gravacao interrompida deixa dois `2026-07.csv`. A analise que lesse um deles erraria sem aviso."""
    regra = _secao(PLUGIN / "skills/orcamento/references/defaults.md", "Dois arquivos com o mesmo nome")
    assert "não escolha" in regra and "pergunte qual vale" in regra and "só para ler" in regra
    for nome in SKILLS:
        for texto in (skill(nome), skill_codex(nome)):
            assert "defaults" in texto, nome


def test_busca_no_drive_le_todas_as_paginas_e_ignora_a_lixeira():
    """No teste real da issue 293, o segundo `2026-07.csv` so veio na segunda pagina da busca, e o descartado ainda
    aparecia, marcado. Quem para na primeira pagina ve um arquivo so e da total errado sem aviso."""
    busca = _secao(PLUGIN / "skills/orcamento/references/defaults.md", "Procurar um arquivo no Drive")
    assert "até não haver outra página" in busca and "mesmo que uma venha vazia" in busca
    assert "marcado como na lixeira" in busca
    passos = _secao(GRAVACAO, "Passo a passo")
    assert "todas as páginas da busca" in passos.partition("2. **Baixe")[0]
    assert "todas as páginas" in passos.partition("5. **Releia")[2].partition("6. **Crie")[0]
    assert "todas as páginas" in passos.partition("8. **Procure")[2].partition("9. **Só então")[0]
    for nome in sorted(ESCREVEM):
        for texto in (skill(nome), skill_codex(nome)):
            primeiro = " ".join(texto.split()).partition("1. Ache o arquivo")[2].partition(" 2. Baixe")[0]
            assert "todas as páginas da busca" in primeiro and "fora da lixeira" in primeiro, nome
    for nome in sorted(SO_LEITURA):
        texto = " ".join(skill(nome).split())
        assert "todas as páginas da busca" in texto and "mesmo nome: pare e pergunte qual vale" in texto, nome
    assert "todas as páginas da busca" in _secao(ABERTURA, "Preparar, sem escrever").partition(" 2. ")[0]


def test_nenhum_texto_manda_acrescentar_no_arquivo_nem_converter_valor_a_mao():
    manda = re.compile(r"\bappend|\bapenda|linhas? no fim do arquivo|converta\s+para\s+vírgula|numa só operação do\s+conector", re.I)
    for caminho in TEXTOS_DO_PLUGIN:
        achado = manda.search(caminho.read_text(encoding="utf-8"))
        assert not achado, f"{caminho.relative_to(RAIZ)}: {achado.group(0)!r}"


def test_exemplo_do_pedido_de_mudancas_roda_no_script(tmp_path):
    from executar import rodar
    pedido = tmp_path / "pedido.json"
    pedido.write_text(re.search(r"```json\n(.*?)```", GRAVACAO.read_text(encoding="utf-8"), re.S).group(1), encoding="utf-8")
    assert set(json.loads(pedido.read_text(encoding="utf-8"))) == {"acrescentar", "trocar", "remover", "estornar"}
    r = rodar("gravacao.py", "montar", "--contrato", "livro", "--atual", str(PLUGIN / "tests/golden/livro.csv"),
              "--mudancas", str(pedido), "--saida", str(tmp_path / "novo.csv"))
    assert (len(r["acrescentadas"]), len(r["trocadas"]), len(r["removidas"])) == (1, 2, 1)


def test_orcamento_tem_regra_de_fatura_de_estorno_e_de_correcao():
    for base in (PLUGIN / "skills", CODEX_SKILLS):
        texto = _colapsado(base / "orcamento" / "SKILL.md")
        assert re.search(r"[Ff]atura[^.]*não é gasto novo[^.]*compras dela já foram lançadas", texto), base
        assert re.search(r"[Ee]storno[^.]*reduz ou apaga a compra original", texto) and "nunca entra como receita" in texto, base
        for mudanca in ("`trocar`", "`remover`", "`estornar`"):
            assert mudanca in texto, (base, mudanca)
        assert re.search(r"antes e o depois[^.]*espere o ok", texto.replace("**", "")), base
        assert "`conferir`" in texto, base


ABERTURA = PLUGIN / "skills/orcamento/references/abertura-mes-segura.md"


def test_gravar_e_retomar_a_abertura_e_o_mesmo_laco_conduzido_pelo_script():
    """Dois roteiros, um para gravar e outro para retomar, divergiam. Agora o `conferir` diz o proximo passo nos dois."""
    laco = _secao(ABERTURA, "Gravar, e retomar o que parou")
    _em_ordem(laco, ("Registro primeiro", "compare", 'abertura.py" conferir', "`o_que_fazer`", "`completa`", "renomeie"))
    assert "nunca repita a gravação" in laco and "`conflito`" in laco and "`itens`" in laco


def test_abertura_pergunta_da_conta_que_ja_parece_lancada_antes_do_ok():
    _em_ordem(_secao(ABERTURA, "Preparar, sem escrever"), (
        "`-em-andamento`", 'abertura.py" planejar', "`possiveis_ja_lancadas`", '`--pular "Aluguel"`', '`--so-parcela "Sofá 6x"`',
        '`--lancar "Aluguel"`', "uma confirmação para o efeito completo"))
    for texto in (_secao(PLUGIN / "skills/orcamento/SKILL.md", "Fluxo 2"), " ".join(skill_codex("orcamento").split())):
        assert "`abertura.py" in texto or "/abertura.py" in texto
        assert "já estar no livro" in texto and re.search(r"[Pp]ergunte", texto)
        assert re.search(r"linha no livro, sozinha, nunca autoriza baixar", texto)
        assert '--valor "Conta de luz=213,40"' in texto
    comando = " ".join((PLUGIN / "commands/abrir-mes.md").read_text(encoding="utf-8").split())
    assert "já parece lançada" in comando and "uma confirmação" in comando


def test_registro_antigo_da_abertura_so_e_citado_para_sair_dele():
    """O arquivo unico relia e regravava o ano inteiro a cada abertura."""
    citam = [p for p in TEXTOS_DO_PLUGIN if "aberturas-do-mes" in p.read_text(encoding="utf-8")]
    assert [p.name for p in citam if "shared" not in p.parts] == [ABERTURA.name]
    antigo = _secao(ABERTURA, "Registro do formato anterior")
    assert "aberturas-do-mes.jsonl" in antigo and "Não escreva nele" in antigo and "uma vez" in antigo


def test_nota_repetida_e_gasto_ja_ditado_sao_vistos_antes_de_gravar():
    """A etapa "Nota repetida?" vinha depois da que grava, e a compra ditada tinha outra descricao."""
    _em_ordem(_secao(PLUGIN / "skills/mercado/SKILL.md", "Fluxo 1"), ("**Nota repetida?**", "única confirmação"))
    _em_ordem(_secao(PLUGIN / "skills/mercado/SKILL.md", "Fluxo 2"), ("--livros <AAAA-MM.csv>", "`possiveis_ja_lancadas`", "Lançar no orçamento?"))
    _em_ordem(_colapsado(PLUGIN / "commands/nota.md"), ("nota repetida", "grave", "já ditada", "ofereça"))
    codex = _colapsado(CODEX_SKILLS / "mercado" / "SKILL.md")
    _em_ordem(codex, ("nota repetida", "--livros", "`possiveis_ja_lancadas`", "Grave"))


# --- cabecalho de CSV e opcao de script citados nos textos (hestia-29) ------------------------
def test_aporte_no_dia_do_print_e_perguntado_nas_duas_pontas_e_a_resposta_fica_gravada():
    """Nem o registro do aporte nem o do print avisavam, e o ativo ficava fora do rendimento para sempre."""
    investimentos = PLUGIN / "skills/investimentos/SKILL.md"
    _em_ordem(_secao(investimentos, "Fluxo 1"), ("--snapshots <snapshots.csv>", "já trazia", "`inclui_movimentos_do_dia`", "**confirme**"))
    _em_ordem(_secao(investimentos, "Fluxo 2"), (
        "--snapshots <snapshots.csv> --movimentos <movimentos.csv>", "`perguntas`", '`--inclui "CDB X"`',
        '`--nao-inclui "CDB X"`', "troca", "uma confirmação"))
    codex = _colapsado(CODEX_SKILLS / "investimentos" / "SKILL.md")
    for trecho in ("`--snapshots`", "`--movimentos`", "`perguntas`", "`--inclui`", "`--nao-inclui`", "`inclui_movimentos_do_dia`"):
        assert trecho in codex, trecho
    for base in (PLUGIN / "skills", CODEX_SKILLS):
        analise = _colapsado(base / "analisar-investimentos" / "SKILL.md")
        assert re.search(r"`dias_sem_resposta`[^.]*pergunte[^.]*`investimentos`", analise), base


def test_aporte_lancado_no_orcamento_leva_a_oferta_do_movimento_e_a_analise_pede_conferencia():
    """So no livro, 2.000 aportados saiam como 201% de rendimento."""
    for texto in (_secao(PLUGIN / "skills/orcamento/SKILL.md", "Fluxo 1"), _secao(ABERTURA, "Preparar, sem escrever"),
                  _colapsado(CODEX_SKILLS / "orcamento" / "SKILL.md"), _colapsado(PLUGIN / "commands/lancar.md")):
        assert re.search(r"[Aa]porte[^.]*pergunte[^.]*ativo[^.]*ofereça registrar[^.]*movimento[^.]*`investimentos`", texto), texto[:80]
    for base in (PLUGIN / "skills", CODEX_SKILLS):
        analise = _colapsado(base / "analisar-investimentos" / "SKILL.md")
        assert re.search(r"`saldo_mudou_sem_movimento`.{0,400}[Pp]ergunte se faltou registrar", analise), base


def test_nome_do_print_casa_com_o_da_carteira_antes_do_script():
    """'CDB BANCO X 102% DO CDI' virava ativo novo, e o patrimonio contava o mesmo dinheiro duas vezes."""
    _em_ordem(_secao(PLUGIN / "skills/investimentos/SKILL.md", "Fluxo 2"), (
        '"CDB BANCO X 102% DO CDI"', "nome da carteira", "confirmação", "posicoes.py", "uma confirmação"))
    codex = _colapsado(CODEX_SKILLS / "investimentos" / "SKILL.md")
    _em_ordem(codex, ("nome da carteira", "posicoes.py"))


# --- skills longas depois de uma compactacao (issue 302) ---------------------------------------
def test_skill_inteira_cabe_no_que_volta_depois_de_uma_compactacao():
    """O Claude Code devolve so os primeiros 5.000 tokens de cada skill: "nao some de cabeca" sumia do orcamento e
    do mercado, e o pedido de autorizacao, das de investimento. A medida (2,4 bytes por token, com a variavel do
    host expandida) e a de `plugins/odin/tests/skills-longas-compactacao.test.mjs`, que cobra mais das duas maiores."""
    tamanhos = {nome: len(re.sub(r"\$\{CLAUDE_[A-Z_]+\}", "x" * 120, skill(nome)).encode("utf-8")) for nome in SKILLS}
    assert not {nome: t for nome, t in tamanhos.items() if t > 12_000}


@pytest.mark.parametrize("nome", sorted(n for n in SKILLS if (PLUGIN / "skills" / n / "references").is_dir()))
def test_reference_tem_quem_mande_ler_nas_duas_distribuicoes(nome):
    indice = _secao(PLUGIN / "skills" / nome / "SKILL.md", "Leitura por fase")
    assert [r for r in referencias(nome) if f"`references/{r}`" not in indice] == []
    assert skill(nome).rstrip().endswith("|"), "o indice e o fim do arquivo: texto novo entra antes dele"
    codex = skill_codex(nome)
    assert "**Leitura por fase**" in codex and f"shared/skills/{nome}/references/" in codex
    assert re.search(r"Após uma compactação, releia esta skill, o contrato e a reference", codex)


@pytest.mark.parametrize("nome", ["orcamento", "mercado"])
def test_conta_por_script_e_a_primeira_regra_da_skill(nome):
    regras = _secao(PLUGIN / "skills" / nome / "SKILL.md", "Regras invioláveis")
    primeira = regras.partition(" 2. ")[0]
    assert "1. **Conta de dinheiro é do script.**" in primeira and "de cabeça" in primeira


def test_fluxo_citado_no_atalho_e_um_titulo_da_skill():
    """O atalho manda para "o fluxo X": com o titulo trocado, a pessoa cai na skill e o passo nao existe."""
    citados = 0
    for cmd in COMMANDS:
        titulos = re.findall(r"^##+ (.*)$", skill(destino(cmd)), re.M)
        for fluxo in re.findall(r'(?:fluxo|saída) "([^"]+)"', " ".join(comando(cmd).split())):
            citados += 1
            assert any(fluxo in titulo for titulo in titulos), f"/hestia:{cmd}: {fluxo!r} nao esta em {titulos}"
    assert citados >= 12, citados


CABECALHO_CITADO = re.compile(r"(?<![\w;])[a-z_]+(?:;[a-z_]+){2,}(?![\w;])")
OPCAO_CITADA = re.compile(r"(?<![\w-])--[a-z][a-z-]+")


def _cabecalhos():
    from executar import SCRIPTS  # poe scripts/ no caminho de import
    from dados import CONTRATOS
    atuais = {c.cabecalho for c in CONTRATOS.values()}
    return atuais, atuais | {";".join(c.colunas_antigas) for c in CONTRATOS.values()}


def test_cabecalho_citado_nos_textos_e_o_do_contrato_dos_scripts():
    """Com `metodo;valor` no texto da skill, tudo seguia verde, e o livro podia ser gravado invertido."""
    atuais, validos = _cabecalhos()
    citados = [(c, str(p.relative_to(RAIZ))) for p in TEXTOS_DO_PLUGIN
               for c in CABECALHO_CITADO.findall(p.read_text(encoding="utf-8"))]
    assert not [x for x in citados if x[0] not in validos]
    assert atuais <= {c for c, _ in citados}  # contrato sem citacao: o texto mudou ou a busca parou de achar


def test_contrato_e_o_cabecalho_dos_arquivos_que_os_scripts_leem_nos_goldens():
    _, validos = _cabecalhos()
    lidos = {p.name: p.read_text(encoding="utf-8").splitlines()[0] for p in (PLUGIN / "tests/golden").glob("*.csv")}
    del lidos["posicoes_lidas.csv"]  # o que foi lido do print, e nao um arquivo do Drive
    assert set(lidos.values()) == validos & set(lidos.values()) and len(set(lidos.values())) >= 9


def _opcoes_do_help(script: str) -> set[str]:
    import contextlib
    import importlib
    import io
    from executar import SCRIPTS
    modulo = importlib.import_module(script.removesuffix(".py"))

    def ajuda(*args):
        saida = io.StringIO()
        with contextlib.redirect_stdout(saida), pytest.raises(SystemExit) as fim:
            modulo.main([*args, "--help"])
        assert fim.value.code == 0
        return saida.getvalue()

    texto = ajuda()
    for modos in re.findall(r"^  \{([a-z,]+)\}$", texto, re.M):
        texto += "".join(ajuda(modo) for modo in modos.split(","))
    return set(re.findall(r"^  (--[a-z-]+)", texto, re.M))


def test_opcao_citada_nos_textos_existe_no_help_do_script():
    """Trocar `--nota` por `--cupom` no comando da skill passava em tudo, e o erro so aparecia em uso."""
    com_cli = sorted(p.name for p in (PLUGIN / "scripts").glob("*.py") if "add_argument" in p.read_text(encoding="utf-8"))
    aceitas = {s: _opcoes_do_help(s) for s in com_cli}
    assert all(aceitas.values()), aceitas
    erradas, conferidas = [], 0
    for caminho in TEXTOS_DO_PLUGIN:
        texto = caminho.read_text(encoding="utf-8")
        citados = [s for s in com_cli if s in texto] or com_cli
        blocos = re.findall(r"```\w*\n(.*?)```", texto, re.S)
        trechos = [c for b in blocos for c in b.replace("\\\n", " ").splitlines()]
        trechos += re.findall(r"`([^`]+)`", re.sub(r"```.*?```", "", texto, flags=re.S))
        for trecho in trechos:
            do_comando = [s for s in com_cli if s in trecho]
            assert len(do_comando) < 2, f"{caminho.name}: um comando por linha: {trecho!r}"
            for opcao in OPCAO_CITADA.findall(trecho):
                conferidas += 1
                if not any(opcao in aceitas[s] for s in do_comando or citados):
                    erradas.append((str(caminho.relative_to(RAIZ)), opcao, do_comando or citados))
        # Fora de codigo nao sobra opcao sem conferir.
        soltas = OPCAO_CITADA.findall(re.sub(r"```.*?```|`[^`]+`", "", texto, flags=re.S))
        assert not soltas, f"{caminho.relative_to(RAIZ)}: opcao fora de crase: {soltas}"
    assert not erradas
    assert conferidas >= 80, conferidas
