"""Contrato dos agents de papel fixo do hermes.

Espelha `plugins/odin/tests/contratos-de-agente.test.mjs` — mesmo contrato, linguagem do
plugin. Por que existe: `disallowedTools` num frontmatter que ninguém verifica volta a ser
prosa no primeiro PR que "limpar" o arquivo, e nada falharia.

A lista é por EXCECAO: o teste varre `agents/` e cobra a restricao de todo agent que nao
esteja em PODE_ESCREVER. Enumerar os restritos por nome deixaria agent NOVO de julgamento
nascer sem restricao com a suite verde — o modo de falha por lista que apodrece.

O QUE ESTE TESTE **NAO** GARANTE: nada sobre o furo do `Bash`. Quem tem shell escreve
arquivo; isto fecha a escrita acidental, nao a deliberada. So o pesquisador, que le pagina de
terceiro, fica tambem sem shell. O que ele garante e que a declaracao existe e nao regride. O
enforcement de runtime foi verificado uma vez, em 2026-07-28, despachando `odin:revisor` numa
sessao limpa: `Write`/`Edit`/`NotebookEdit` nao aparecem no pool. Ver o design doc do cerco.
"""

from pathlib import Path
import re

import pytest

AGENTS_DIR = Path(__file__).resolve().parents[1] / "agents"

# Quem PRODUZ artefato — e aqui a lista NAO e obvia, entao o porque de cada um fica escrito:
#
# - `mecanico-de-criativo`: apesar do nome espelhar o mecanico do mimyr (que e read-only), este
#   GRAVA. A regra 4 dele diz "ao montar pacote de aprovacao ou gravar report de validacao [...]
#   voce formata e grava". Restringi-lo quebraria o criativo-fluxo. A pendencia registrada no
#   design doc do cerco mandava restringir "os dois mecanico-*"; estava errada para o hermes, e
#   a leitura do contrato de cada agente e o que decidiu, nao a simetria dos nomes.
# - `produtor-de-criativo`: executa a rota aprovada e roda a geracao de candidatos.
# - `diretor-de-arte`: "compila a prancheta" e ambiguo entre devolver dado e gravar arquivo. Fica
#   de fora ate um run real resolver — restringir por analogia e o erro que esta lista evita.
PODE_ESCREVER = {"mecanico-de-criativo", "produtor-de-criativo", "diretor-de-arte"}

# Piso de modelo por papel. Promocoes/rebaixamentos sao override de runtime do harness; o
# frontmatter guarda o PISO.
PISO_DE_MODELO = {
    "diretor-de-arte": "opus",
    "produtor-de-criativo": "sonnet",
    "validador-de-criativo": "opus",
    "mecanico-de-criativo": "haiku",
    "pesquisador": "sonnet",
}

# `Task` E `Agent`: a tool chamava-se `Task` e virou `Agent`, com `Task(...)` valendo como
# alias. Nome desconhecido em denylist e no-op silencioso, entao declarar ambos custa nada e
# cobre as duas versoes. Spawnar subagent e escrever por procuracao: sem essa entrada, o
# validador despacha um `produtor-de-criativo` e edita o que esta julgando.
TOOLS_DE_ESCRITA = ["Write", "Edit", "NotebookEdit", "Task", "Agent"]


def frontmatter(caminho: Path) -> dict:
    """Le o frontmatter YAML sem depender de pyyaml (o CI nao instala a dep para isto).

    Aceita as quatro formas validas do campo e RECUSA tabulacao, que YAML nao permite como
    indentacao: parser que aceita invalido aprova config que o runtime pode ignorar. RECUSA
    tambem valor quebrado em varias linhas, que o runtime junta e este leitor perderia.
    """
    texto = caminho.read_text(encoding="utf-8")
    bloco = re.match(r"---\r?\n(.*?)\r?\n---\r?\n", texto, re.S)
    assert bloco, f"{caminho.name}: precisa comecar com frontmatter YAML"
    campos: dict[str, str] = {}
    chave_aberta = None
    for linha in bloco.group(1).split("\n"):
        if not linha.strip():
            continue
        assert not re.match(r"^ *\t", linha), (
            f"{caminho.name}: frontmatter usa TAB para indentar — YAML nao aceita, e o runtime "
            f"pode recusar o bloco inteiro. Use espacos. Linha: {linha!r}"
        )
        item = re.match(r"^ +-\s+(.*)$", linha)
        if item and chave_aberta:
            valor = _desaspar(item.group(1))
            campos[chave_aberta] = f"{campos[chave_aberta]}, {valor}" if campos[chave_aberta] else valor
            continue
        assert not linha.startswith(" "), (
            f"{caminho.name}: valor em varias linhas. O runtime junta as linhas e este teste nao: use "
            f"uma linha so ou um item por linha. Linha: {linha!r}"
        )
        if ":" not in linha:
            continue
        chave, _, bruto = linha.partition(":")
        chave = chave.strip()
        if not chave:
            continue
        valor = _desflow(_desaspar(bruto.strip()))
        if valor == "":
            chave_aberta = chave
            campos[chave] = ""
            continue
        chave_aberta = None
        campos[chave] = valor
    return campos


def _desaspar(v: str) -> str:
    m = re.match(r"^([\"'])(.*)\1$", v)
    return m.group(2) if m else v


def _desflow(v: str) -> str:
    """`[Write, Edit]` -> `Write, Edit`. Normaliza a sequencia inline para a forma das outras."""
    m = re.match(r"^\[(.*)\]$", v)
    return ", ".join(_desaspar(t.strip()) for t in m.group(1).split(",")) if m else v


@pytest.mark.parametrize("bloco", ["tools: Read, WebFetch,\n  PowerShell", "tools: Read,\n  PowerShell(git log:*)", "tools: >-\n  Read, PowerShell"])
def test_valor_em_varias_linhas_e_recusado(tmp_path: Path, bloco: str):
    """O YAML junta as linhas e o leitor daqui nao: a ferramenta da segunda linha passaria sem ser vista."""
    agente = tmp_path / "agente.md"
    agente.write_text(f"---\nname: agente\n{bloco}\n---\ncorpo\n", encoding="utf-8")
    with pytest.raises(AssertionError, match="varias linhas"):
        frontmatter(agente)


def todos_os_agents() -> list[Path]:
    arquivos = sorted(AGENTS_DIR.glob("*.md"))
    # Diretorio vazio passaria todo `for` em silencio. Piso explicito.
    assert len(arquivos) >= 4, f"esperado ao menos 4 agents em {AGENTS_DIR}, achei {len(arquivos)}"
    return arquivos


def test_todo_agent_declara_nome_e_piso_de_modelo():
    """Varre o diretorio, nao a tabela: agent novo sem `model` passaria despercebido."""
    for caminho in todos_os_agents():
        campos = frontmatter(caminho)
        nome = caminho.stem
        assert campos.get("name") == nome, f"{caminho.name}: campo name divergente"
        assert campos.get("model"), (
            f"{caminho.name}: agent sem campo model. O piso de modelo e contrato de papel — sem "
            f"ele o agente herda o modelo da sessao e o custo/qualidade do step vira acidente."
        )
        esperado = PISO_DE_MODELO.get(nome)
        if esperado:
            assert campos["model"] == esperado, f"{caminho.name}: piso deve ser {esperado}"


@pytest.mark.parametrize(
    "caminho", [c for c in sorted(AGENTS_DIR.glob("*.md")) if c.stem not in PODE_ESCREVER],
    ids=lambda c: c.stem,
)
def test_agents_que_julgam_sao_read_only_por_configuracao(caminho: Path):
    declarado = frontmatter(caminho).get("disallowedTools")
    assert declarado, (
        f"{caminho.name} nao declara disallowedTools — sem ele o agente herda Write/Edit e o "
        f"read-only volta a ser so a frase na prosa"
    )
    # Grafia exata importa: o campo e case-sensitive e um typo nao gera erro, so deixa de
    # restringir. Comparar contra a lista literal e o que pega "Wrtie".
    tools = [t.strip() for t in declarado.split(",")]
    for tool in TOOLS_DE_ESCRITA:
        assert tool in tools, f"{caminho.name}: disallowedTools precisa negar {tool} (declarado: {declarado!r})"


# --- E1 (hermes 1.5.9): restricao de ferramentas por EFEITO ------------------------------------
# O que o agente alcanca numa sessao com conectores ligados, e nao o que o texto dele declara. Os
# servidores sao inventados: conector novo na sessao de alguem tem de cair na mesma regra.
ESCRITA_EXTERNA = [
    "mcp__conta__ads_create_campaign", "mcp__conta__ads_activate_entity", "mcp__conta__ads_update_entity",
    "mcp__anuncios__criar_campanha", "mcp__correio__send_message", "mcp__pagamentos__pagar",
    "mcp__00000000-0000-4000-8000-000000000000__ads_create_ads",  # conector remoto aparece por UUID
]
LEITURA_E_WEB = {"Read", "Grep", "Glob", "WebSearch", "WebFetch"}
# Portas laterais que uma lista de negacoes esquece, e uma ferramenta que ainda nao existe.
RESTO_DA_SESSAO = [
    "Write", "Edit", "NotebookEdit", "Bash", "Skill", "Task", "Agent", "Monitor", "SendMessage", "CronCreate",
    "RemoteTrigger", "ReadMcpResourceTool", "FerramentaFutura", "mcp__conta__ads_library_search",
]
ADS_MCP = re.compile(r"^mcp__[\w*-]*(ads|anuncios)[\w*-]*", re.I)
VERBO_DE_ESCRITA = re.compile(r"(create|update|delete|pause|enable|set|edit|write|upload|publish|duplicate|remove|budget|\*)", re.I)
TOOLS_DE_ARQUIVO = {"Write", "Edit", "NotebookEdit", "MultiEdit"}
SKILLS_DIR = Path(__file__).resolve().parents[1] / "skills"
# So o pesquisador vai a web (hermes 2.4.0); o diretor trabalha sobre referencias e o dossie.
PESQUISAM_NA_WEB: set[str] = {"pesquisador"}
SKILLS_ANALITICAS = [
    "analisar-criativos", "analisar-produto", "analise-diaria", "auditoria-cro",
    "auditoria-de-estrutura", "diagnostico-site-funil", "fadiga-criativa", "otimizar-verba",
    "pnl-mensal", "regua-decisao", "saude-do-funil", "sintese-semanal", "unit-economics",
    "sugerir-criativos", "evoluir-vencedor",
]


def _lista(valor: str | None) -> list[str]:
    return [t.strip() for t in (valor or "").split(",") if t.strip()]


def _nome_da_tool(entrada: str) -> str:
    """`Write(./x/**)` e `Write` sao a mesma tool para esta checagem."""
    return entrada.split("(", 1)[0].strip()


def _casa(entrada: str, tool: str) -> bool:
    """So as formas documentadas: nome exato, `mcp__*`, `mcp__servidor` e `mcp__servidor__*`.

    Curinga no meio (`mcp__*ads_create*`) nao e uma delas: num run real o agente que negava assim
    recebeu as tools de escrita mesmo assim, com este arquivo verde.
    """
    entrada = _nome_da_tool(entrada)
    if entrada == tool:
        return True
    servidor = tool.split("__")[1] if tool.startswith("mcp__") else None
    return servidor is not None and entrada in ("mcp__*", f"mcp__{servidor}", f"mcp__{servidor}__*")


def alcanca(campos: dict, sessao: list[str]) -> set[str]:
    """O que sobra da sessao: primeiro sai o negado; com `tools`, fica so o que ela lista."""
    negadas = _lista(campos.get("disallowedTools"))
    sobra = {t for t in sessao if not any(_casa(n, t) for n in negadas)}
    if "tools" in campos:
        sobra = {t for t in sobra if any(_casa(p, t) for p in _lista(campos["tools"]))}
    return sobra


@pytest.mark.parametrize("caminho", sorted(AGENTS_DIR.glob("*.md")), ids=lambda c: c.stem)
def test_nenhum_agente_alcanca_escrita_em_servico_externo(caminho: Path):
    alcancadas = alcanca(frontmatter(caminho), ESCRITA_EXTERNA)
    assert not alcancadas, f"{caminho.name}: alcanca escrita fora do workspace: {sorted(alcancadas)}"


@pytest.mark.parametrize("caminho", sorted(AGENTS_DIR.glob("*.md")), ids=lambda c: c.stem)
def test_web_so_para_quem_pesquisa_e_quem_pesquisa_so_le(caminho: Path):
    """Pagina, comentario e anuncio sao texto de terceiro: quem os le nao tem ferramenta que aja.

    O que o proprio agente lista em `tools` entra na sessao: a lista fixa acima nunca sera completa.
    """
    campos = frontmatter(caminho)
    declaradas = [_nome_da_tool(t) for t in _lista(campos.get("tools"))]
    alcancadas = alcanca(campos, [*LEITURA_E_WEB, *RESTO_DA_SESSAO, *ESCRITA_EXTERNA, *declaradas])
    if caminho.stem in PESQUISAM_NA_WEB:
        assert alcancadas == LEITURA_E_WEB, f"{caminho.name}: alcanca {sorted(alcancadas ^ LEITURA_E_WEB)} a mais ou a menos"
    else:
        assert not alcancadas & {"WebSearch", "WebFetch"}, f"{caminho.name}: nao pesquisa, entao nao alcanca a web"


@pytest.mark.parametrize("caminho", sorted(AGENTS_DIR.glob("*.md")), ids=lambda c: c.stem)
def test_agente_nao_herda_skills_nem_conectores(caminho: Path):
    """Conectores e lista de skills da sessao entram no contexto a cada despacho, alem do risco.

    `tools` fechada fica so para agente que nenhum harness de Workflow despacha: nao foi provado
    que o StructuredOutput do Workflow sobrevive a ela.
    """
    campos = frontmatter(caminho)
    negadas = _lista(campos.get("disallowedTools"))
    for tool in ("Skill", "mcp__*"):
        assert tool in negadas, f"{caminho.name}: disallowedTools precisa negar {tool}"
    if "tools" in campos:
        harness = [h.name for h in SKILLS_DIR.glob("*/harness/*.mjs") if caminho.stem in h.read_text(encoding="utf-8")]
        assert not harness, f"{caminho.name}: lista tools fechada em agente despachado por {harness}"


@pytest.mark.parametrize("nome", sorted(PODE_ESCREVER))
def test_quem_produz_mantem_escrita_de_arquivo(nome: str):
    """A assimetria continua: quem produz artefato grava arquivo. O que muda na 1.5.9 e que ele
    tambem declara disallowedTools, mas so para anuncios/web — nunca Write/Edit/NotebookEdit.
    """
    negadas = {_nome_da_tool(t) for t in _lista(frontmatter(AGENTS_DIR / f"{nome}.md").get("disallowedTools"))}
    assert negadas, f"{nome}.md precisa declarar disallowedTools (anuncios/web) — A9"
    assert not (negadas & TOOLS_DE_ARQUIVO), (
        f"{nome}.md nao pode negar tools de escrita de arquivo — ver o porque na lista PODE_ESCREVER acima."
    )


@pytest.mark.parametrize("skill", SKILLS_ANALITICAS)
def test_skill_analitica_declara_allowed_tools_sem_escrita(skill: str):
    caminho = SKILLS_DIR / skill / "SKILL.md"
    assert caminho.is_file(), f"skill analitica inexistente: {skill} (a lista do contrato apodreceu?)"
    campos = frontmatter(caminho)
    declarado = campos.get("allowed-tools")
    assert declarado, f"{skill}: skill analitica precisa declarar allowed-tools (A9)"
    permitidas = _lista(declarado)
    nomes = {_nome_da_tool(t) for t in permitidas}
    assert not (nomes & TOOLS_DE_ARQUIVO), f"{skill}: allowed-tools nao pode liberar {sorted(nomes & TOOLS_DE_ARQUIVO)}"
    escrita_ads = [t for t in permitidas if ADS_MCP.match(_nome_da_tool(t)) and VERBO_DE_ESCRITA.search(_nome_da_tool(t))]
    assert not escrita_ads, f"{skill}: allowed-tools nao pode liberar escrita em anuncios: {escrita_ads}"
