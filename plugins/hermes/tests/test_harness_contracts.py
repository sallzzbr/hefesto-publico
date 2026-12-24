"""Contract checks for the criativo-fluxo harness and its fixed-role agents (hermes 1.0)."""

from __future__ import annotations

import re
from pathlib import Path

from skill_completa import criativo_fluxo_completo


PLUGIN_DIR = Path(__file__).parent.parent
HARNESS = PLUGIN_DIR / "skills" / "criativo-fluxo" / "harness" / "criativo.mjs"
AGENTS_DIR = PLUGIN_DIR / "agents"
DEFAULTS_REF = PLUGIN_DIR / "skills" / "criativo-fluxo" / "references" / "defaults.md"

# papel fixo → piso de modelo no frontmatter (promoções são override de runtime do harness)
EXPECTED_AGENTS = {
    "diretor-de-arte": "opus",
    "produtor-de-criativo": "sonnet",
    "validador-de-criativo": "opus",
    "mecanico-de-criativo": "haiku",
}

# steps whitelisted no harness — a tabela MODELOS_STEP é o enforcement
EXPECTED_STEPS = [
    "rotas", "roughs", "portao", "producao", "selecao", "composicao",
    "preflight", "crit", "confirmacao", "correcao", "pacote",
]

# critérios bloqueantes do validador endurecido (diagnóstico da Fase 7: G-J são os que
# pegam os defeitos que vazavam — concordância, thumbnail, completude, voz)
EXPECTED_CRITERIA_A_J = [
    "arquetipo_correto", "rosto_nao_coberto", "principios_duros", "fidelidade_referencia", "fidelidade_mockup",
    "naturalidade_ia", "texto_correto", "legibilidade_thumbnail",
    "mensagem_completa", "voz_da_marca",
]
# lente de ideia (K-Q): contrato executável desde o hermes 1.5.2 (HERMES-1, decisão 14 do
# dono). Antes o enum tinha só A-J e o validador remapeava K-Q para slugs vizinhos; com a
# headline travada, "[P verdade_comercial]" remapeado para voz_da_marca virava sinalização.
EXPECTED_CRITERIA_K_Q = [
    "tres_segundos", "miniatura", "desfoque", "exclusao", "coerencia_imagem_copy",
    "verdade_comercial", "headline_tem_ideia",
]
EXPECTED_CRITERIA = EXPECTED_CRITERIA_A_J + EXPECTED_CRITERIA_K_Q


def frontmatter(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    match = re.match(r"^---\n(.*?)\n---\n", text, re.DOTALL)
    assert match, f"{path.name} must start with YAML frontmatter"
    fields = {}
    for line in match.group(1).splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            fields[key.strip()] = value.strip()
    return fields


def test_agents_exist_with_model_floor_in_frontmatter() -> None:
    for name, model in EXPECTED_AGENTS.items():
        path = AGENTS_DIR / f"{name}.md"
        assert path.is_file(), f"agent {name} missing"
        fields = frontmatter(path)
        assert fields.get("name") == name
        assert fields.get("model") == model, f"{name} floor must be {model}"
        assert len(fields.get("description", "")) > 40, f"{name} needs a real description"


def test_agents_carry_structured_output_contract() -> None:
    for name in EXPECTED_AGENTS:
        text = (AGENTS_DIR / f"{name}.md").read_text(encoding="utf-8")
        assert "StructuredOutput" in text, f"{name} must state the structured-output contract"
        assert "harness" in text, f"{name} must state it is dispatched by the harness"


def test_harness_exists_and_declares_meta() -> None:
    assert HARNESS.is_file()
    text = HARNESS.read_text(encoding="utf-8")
    assert text.startswith("export const meta"), "meta must be the first statement"
    assert "name: 'hermes-criativo-fluxo'" in text


def test_harness_whitelists_every_step_with_closed_allowlist() -> None:
    text = HARNESS.read_text(encoding="utf-8")
    block = re.search(r"const MODELOS_STEP = \{(.*?)\n\}", text, re.DOTALL)
    assert block, "MODELOS_STEP table missing"
    for step in EXPECTED_STEPS:
        assert re.search(rf"^\s*{step}:", block.group(1), re.MULTILINE), f"step {step} missing from whitelist"
    # nenhum step além dos esperados (whitelist fechada dos dois lados)
    declared = re.findall(r"^\s*(\w+):\s*\{ papel:", block.group(1), re.MULTILINE)
    assert sorted(declared) == sorted(EXPECTED_STEPS), f"unexpected steps: {set(declared) ^ set(EXPECTED_STEPS)}"


def test_harness_hard_invariants_in_code() -> None:
    text = HARNESS.read_text(encoding="utf-8")
    # linha inteira: "= 30" contém "= 3" e passava por aqui
    assert re.search(r"^const MAX_ITERACOES = 3$", text, re.MULTILINE), "iteration cap must be code, not prose"
    assert re.search(r"^const MAX_RODADAS_IA = 3$", text, re.MULTILINE), "image-generation guard must be code"
    assert "coincide com o de itera" in text, "the derived IA cap must be documented honestly"
    assert "rota_aprovada" in text, "the route gate is the core invariant"
    assert text.count("resumeFromRunId") >= 3, "fail-closed aborts must be reinvocable"
    assert "tieringRecusado" in text, "whitelist refusals must be recorded, never silent"
    assert "effortPiso" in text, "judgment steps must carry an effort floor"
    assert "fallbacksModelo" in text, "model fallbacks must be reported"


def test_harness_1_0_1_hardening_in_code() -> None:
    """Cada fix da revisão adversarial 1.0.1 fica fixado aqui — regressão = teste vermelho."""
    text = HARNESS.read_text(encoding="utf-8")
    # B1: pre-flight que quebra (ok=false sem falha nomeada no resumo ou nos checks) aborta — pf.ok é lido
    assert "!pf.ok && !falhasPreflight.length" in text, "pf.ok must be enforced (fail-open #1)"
    # B2: aprovado sem rota completa não é desreferenciado às cegas
    assert "!portao.rota || !portao.rota.arquetipo" in text, "portao.rota must be guarded before dereference"
    # B4: arquétipo texto nunca liga geração de imagem
    assert "custoIa && ehTexto" in text, "custo 'ia' must be coerced on texto archetype"
    assert "ehTexto || !promptIaAtual" in text, "generation block needs the texto/prompt belt guard"
    # B5: a troca da imagem-base é código, não prosa ao mecânico
    assert "c.base === '{{BASE}}' ? base : c.base" in text, "base substitution must be code via {{BASE}}"
    # E1: aprovação visual enforced — rough da rota aprovada precisa existir
    assert "roughExiste === false" in text, "visual approval must be enforced by the gate"
    # E2/E3: escalado de meio de loop passa pelo pacote; correção no-op escala
    assert "escaladoComPacote" in text, "mid-loop escalados must route through the pacote"
    assert "não produziu mudança executável" in text, "no-progress corrections must escalate"
    # E6: relatório de modelos vem do registro de execução real, não de flags globais
    assert "execucoesPorStep" in text, "per-step effective model must be recorded at execution time"
    # E7: texto livre em comando de shell passa por escape
    assert "const shq" in text and "q(textoPf)" in text, "free text into shell must be escaped"


def test_successful_routes_require_the_segment_and_acoes() -> None:
    """O segmento nomeia a subpasta de renders e as acoes são o único contrato de comando: nenhum dos dois pode sumir no runtime."""
    text = HARNESS.read_text(encoding="utf-8")
    assert "!portao.rota.segmento" in text, "approved route must carry the render segment"
    assert "!rotaTemAcoes" in text, "approved route must carry the structured actions"
    assert "segmento e acoes são obrigatórios" in text, "the runtime error must name both fields"


def test_schemas_allow_refusal_and_require_guard_booleans() -> None:
    text = HARNESS.read_text(encoding="utf-8")
    m = re.search(r"const ROTAS_SCHEMA = \{[^\n]*required: \[([^\]]*)\]", text)
    assert m and [s.strip().strip("'") for s in m.group(1).split(",")] == ["ok"], (
        "ROTAS_SCHEMA must require only 'ok' — a refusal (brief vago) must be schema-legal"
    )
    m = re.search(r"const PORTAO_SCHEMA = \{[^\n]*required: \[([^\]]*)\]", text)
    assert m, "PORTAO_SCHEMA required list missing"
    required = {s.strip().strip("'") for s in m.group(1).split(",")}
    assert {"ok", "aprovada", "renderJaExiste", "reproduzir", "roughExiste"} <= required, (
        "guard booleans must be required — omissão schema-legal anularia as proteções"
    )


def test_harness_validador_is_opus_only_and_diretor_promotes_to_fable() -> None:
    text = HARNESS.read_text(encoding="utf-8")
    for step in ("selecao", "crit", "confirmacao"):
        m = re.search(rf"{step}:\s*\{{[^}}]*permitidos: \[([^\]]*)\]", text)
        assert m and m.group(1).strip() == "'opus'", f"{step} must allow opus only"
    m = re.search(r"rotas:\s*\{[^}]*padrao: '(\w+)'", text)
    assert m and m.group(1) == "fable", "diretor defaults to fable (odin arquiteto mirror)"


def test_harness_never_uses_forbidden_runtime_calls() -> None:
    text = HARNESS.read_text(encoding="utf-8")
    for forbidden in ("Date.now", "Math.random", "new Date("):
        assert forbidden not in text, f"{forbidden} breaks workflow resume"


def test_skill_documents_both_stages_and_optin() -> None:
    text = criativo_fluxo_completo()
    assert "estagio: \"rotas\"" in text and "estagio: \"produzir\"" in text
    assert "opt-in" in text, "cost opt-in is mandatory before invoking"
    assert "rota_aprovada" in text
    assert "${CLAUDE_PLUGIN_ROOT}/skills/criativo-fluxo/harness/criativo.mjs" in text


def test_defaults_reference_matches_harness_steps() -> None:
    text = DEFAULTS_REF.read_text(encoding="utf-8")
    for step in EXPECTED_STEPS:
        assert f"`{step}`" in text, f"defaults reference must document step {step}"
    for campo in ("criativo_diretor", "criativo_haiku", "criativo_perfil"):
        assert campo in text


def test_skill_translates_every_documented_default() -> None:
    """Campo documentado em references/defaults.md sem tradução na SKILL é contrato órfão."""
    skill = criativo_fluxo_completo()
    for campo in ("criativo_diretor", "criativo_haiku", "criativo_produtor", "criativo_perfil",
                  "criativo_modelo_por_step", "criativo_effort_por_step"):
        assert campo in skill, f"SKILL.md must teach how to translate {campo}"


def test_skill_always_injects_resolved_dirs_and_harness_only_defaults_for_legacy_callers() -> None:
    skill = criativo_fluxo_completo()
    harness = HARNESS.read_text(encoding="utf-8")
    assert "sempre injeta" in skill, "the skill must pass every resolved base through dirs"
    assert "retrocompatibilidade" in harness, "missing dirs must be documented as legacy fallback only"


def test_validador_agent_carries_hardened_criteria() -> None:
    text = (AGENTS_DIR / "validador-de-criativo.md").read_text(encoding="utf-8")
    for criterio in EXPECTED_CRITERIA:
        assert criterio in text, f"validador must define criterion {criterio}"
    assert "REFUTAR" in text, "adversarial posture must be explicit"
    assert "plausivel" in text, "plausible findings must exist (confirmation flow)"


def test_crit_schema_enum_matches_criteria_exactly() -> None:
    """O critério é ENUM no schema (contrato executável), não string livre num comentário."""
    text = HARNESS.read_text(encoding="utf-8")
    m = re.search(r"criterio: \{ enum: \[([^\]]+)\]", text)
    assert m, "CRIT_SCHEMA.criterio must be an enum"
    declared = sorted(s.strip().strip("'") for s in m.group(1).split(","))
    assert declared == sorted(EXPECTED_CRITERIA), f"enum drifted: {set(declared) ^ set(EXPECTED_CRITERIA)}"


def test_criteria_copies_stay_consistent() -> None:
    """As cópias dos critérios A-Q (agent, skill avulsa, enum do harness) não podem divergir."""
    agent = (AGENTS_DIR / "validador-de-criativo.md").read_text(encoding="utf-8")
    skill = (PLUGIN_DIR / "skills" / "validar-criativo" / "SKILL.md").read_text(encoding="utf-8")
    for criterio in EXPECTED_CRITERIA:
        assert criterio in agent, f"agent lost criterion {criterio}"
        assert criterio in skill, f"skill validar-criativo lost criterion {criterio}"


def test_no_hermes_file_tells_to_remap_k_q_into_a_j_slugs() -> None:
    """K-Q têm slug próprio no enum: instrução de remapear para um slug A-J é contrato morto.

    O remapeamento antigo (K/O para mensagem_completa, L/M/N para legibilidade_thumbnail, P/Q
    para voz_da_marca) fazia a trava de headline engolir verdade comercial. CHANGELOG fica de
    fora porque é histórico; tests/ fica de fora porque cita o padrão para proibi-lo.
    """
    proibidos = [
        re.compile(r"slug mais pr[oó]ximo"),
        re.compile(r"\b[K-Q](?:/[K-Q])+\s*(?:→|->)"),
        re.compile(r"restringir `?criterio`? aos slugs A-J"),
    ]
    vistos = 0
    faltas = []
    for path in sorted(PLUGIN_DIR.rglob("*")):
        if path.is_dir() or path.suffix not in {".md", ".mjs"} or path.name == "CHANGELOG.md":
            continue
        if "tests" in path.relative_to(PLUGIN_DIR).parts:
            continue
        vistos += 1
        texto = path.read_text(encoding="utf-8")
        for padrao in proibidos:
            if padrao.search(texto):
                faltas.append(f"{path.relative_to(PLUGIN_DIR)}: {padrao.pattern}")
    assert vistos > 20, f"varredura viu só {vistos} arquivos: escopo quebrou"
    assert not faltas, f"instrução de remapear K-Q ainda presente: {faltas}"
    agent = (AGENTS_DIR / "validador-de-criativo.md").read_text(encoding="utf-8")
    assert "slug próprio" in agent, "validador must say each criterion uses its own slug"


def _prosa(texto: str) -> str:
    """Ênfase markdown e quebra de linha não contam na comparação de prosa."""
    return re.sub(r"\s+", " ", re.sub(r"[*`]", "", texto))


def _referencia(nome: str) -> str:
    return (PLUGIN_DIR / "skills" / "criativo-fluxo" / "references" / f"{nome}.md").read_text(encoding="utf-8")


def test_q_sends_the_commercial_truth_test_to_p() -> None:
    """O 4º teste de copy de Q (verdade comercial) é julgado e reportado em P.

    Revisão do HERMES-1: Q listava verdade comercial entre os seus testes, então a promessa falsa
    da headline podia sair como headline_tem_ideia, que a trava de headline rebaixa a sinalização.
    """
    for path in (AGENTS_DIR / "validador-de-criativo.md", PLUGIN_DIR / "skills" / "validar-criativo" / "SKILL.md"):
        texto = _prosa(path.read_text(encoding="utf-8"))
        assert "verdade comercial, que é julgada e reportada em P" in texto, f"{path.name}: Q must hand the 4th copy test to P"
        assert "é finding verdade_comercial, nunca headline_tem_ideia" in texto, f"{path.name}: false promise must keep the P slug"
        assert "verdade comercial. Headline reprovada" not in texto, f"{path.name}: Q still owns the commercial truth test"


def test_skill_ties_copy_discard_to_the_trava_and_lists_k_o() -> None:
    """Revisão do HERMES-1: o descarte de copyCorrigida é efeito da trava, não da verdade comercial
    sem trava; K e O entram na lista do que a trava rebaixa."""
    texto = _prosa(_skill_text())
    descarte = texto.find("Com a trava, copyCorrigida da correção é descartada")
    sem_trava = texto.find("Verdade comercial sem a trava")
    assert descarte >= 0, "SKILL must tie the copyCorrigida discard to the trava"
    assert sem_trava > descarte, "the no-trava commercial truth sentence must come after the discard"
    for slug in ("tres_segundos", "coerencia_imagem_copy"):
        assert f"/ {slug}" in texto, f"SKILL must list {slug} among the criteria the trava rebaixa"


def test_design_principles_mirrored_in_agent_and_skill() -> None:
    """Princípios de estúdio: espelho deliberado agent↔skill — este teste avisa se divergir."""
    agent = (AGENTS_DIR / "diretor-de-arte.md").read_text(encoding="utf-8").lower()
    skill = (PLUGIN_DIR / "skills" / "direcao-de-arte" / "SKILL.md").read_text(encoding="utf-8").lower()
    for marcador in ("uma mensagem por pe", "hierarquia", "respiro", "thumbnail", "proximidade"):
        assert marcador in agent, f"diretor agent lost principle marker '{marcador}'"
        assert marcador in skill, f"direcao-de-arte skill lost principle marker '{marcador}'"


# ── hermes 1.4.0 (A3, A5, A6) ────────────────────────────────────────────────

def _skill_text() -> str:
    return criativo_fluxo_completo()


def test_a3_harness_reads_reproduzir_and_headline_args() -> None:
    text = HARNESS.read_text(encoding="utf-8")
    assert "ARGS.reproduzir" in text, "args.reproduzir must release an existing render at the gate"
    assert "ARGS.headline" in text, "args.headline must override the copy of the run"


def test_a3_skill_documents_the_reexecution_roteiro() -> None:
    text = _skill_text()
    assert "args.reproduzir" in text, "SKILL must teach args.reproduzir"
    assert "args.headline" in text, "SKILL must teach args.headline"
    assert "reexecu" in text.lower(), "SKILL must carry the re-execution roteiro"
    assert "rota_aprovada" in text and "reproduzir" in text


def test_a5_catalog_sales_text_does_not_prescribe_cloning() -> None:
    text = _skill_text()
    assert "clonagem de conjunto" not in text, "SKILL must not prescribe adset cloning for Catalog Sales"
    assert "Catalog Sales" in text
    assert "do zero" in text, "SKILL must say the adset is created from scratch"
    assert "imutável" in text, "SKILL must say the promoted product is immutable when cloning"
    assert "herda" in text, "SKILL must say cloning inherits the promoted product"


def test_a5_historic_changelog_stays_intact() -> None:
    changelog = (PLUGIN_DIR / "CHANGELOG.md").read_text(encoding="utf-8")
    assert "exige formato de creative e clonagem de conjunto" in changelog, "historic entry must not be rewritten"


def test_a6_skill_documents_invocation_without_cache_copy() -> None:
    text = _skill_text()
    assert "recusad" in text, "SKILL must cover a refused scriptPath"
    assert re.search(r"`script`", text), "SKILL must tell to pass the .mjs source in `script`"
    assert "ler o `.mjs`" in text or "ler o .mjs" in text, "SKILL must tell to read the .mjs"


def test_a6_harness_is_self_contained_and_parses() -> None:
    import shutil
    import subprocess
    import tempfile

    text = HARNESS.read_text(encoding="utf-8")
    assert not re.search(r"^\s*import\s", text, re.MULTILINE), "harness must not import"
    assert not re.search(r"\brequire\(", text), "harness must not require"
    node = shutil.which("node")
    if node is None:
        import pytest
        pytest.skip("node not available")
    lines = text.split("\n")
    meta_end = next(i for i, line in enumerate(lines) if line == "}")
    wrapped = (
        "\n".join(lines[: meta_end + 1])
        + "\nconst args = {}; const agent = async () => {}; const parallel = async () => {};"
        + " const log = () => {}; const phase = () => {};\nasync function __check() {\n"
        + "\n".join(lines[meta_end + 1 :])
        + "\n}\n"
    )
    with tempfile.NamedTemporaryFile("w", suffix=".mjs", delete=False) as handle:
        handle.write(wrapped)
        tmp = handle.name
    result = subprocess.run([node, "--check", tmp], capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


def test_u1_skill_documents_real_headline_trava_and_flag_behavior() -> None:
    text = _skill_text()
    assert "Subheadline" in text, "SKILL must say args.headline never replaces the Subheadline"
    assert "Limitação" in text and "textos" in text, "SKILL must state the honest limit of headlineTravada"
    assert "sobrescrever: true" in text, "SKILL must say how the compositor overwrite flag is requested"
    assert "gerar_imagem.py" in text and "semGeracao" in text


# ── decisões 17A e 18C do dono (2026-11-03) ──────────────────────────────────

def _schema_line(text: str, nome: str) -> str:
    match = re.search(rf"^const {nome} = (.*)$", text, re.MULTILINE)
    assert match, f"{nome} missing from the harness"
    return match.group(1)


def test_17a_18c_every_verdict_schema_requires_a_non_empty_porque() -> None:
    """17A: refutação sem porque descartava o finding. Todo schema de veredito exige porque não
    vazio; o controlador recusa porque só com espaços (casos 17A no teste comportamental)."""
    text = HARNESS.read_text(encoding="utf-8")
    veredito = _schema_line(text, "VEREDITO_SCHEMA")
    assert "required: ['real', 'porque']" in veredito, "VEREDITO_SCHEMA must require porque"
    assert "porque: { type: 'string', minLength: 20 }" in veredito, "porque must require at least 20 characters"
    promessa = _schema_line(text, "PROMESSA_SCHEMA")
    assert "required: ['promessaFalsa', 'porque']" in promessa, "PROMESSA_SCHEMA must require promessaFalsa and porque"
    assert "porque: { type: 'string', minLength: 20 }" in promessa, "porque must require at least 20 characters"
    assert "additionalProperties: false" in veredito and "additionalProperties: false" in promessa
    assert "label: `promessa:i${iteracao}`" in text, "the promise confirmation needs its own label"


def test_18c_docs_describe_the_promise_confirmation_and_17a() -> None:
    """A trava descrita na SKILL e no validador precisa dizer que headline_tem_ideia passa pela
    confirmação de promessa, e a T3 precisa dizer que refutação sem porque não descarta."""
    skill = _prosa(_skill_text())
    agent = _prosa((AGENTS_DIR / "validador-de-criativo.md").read_text(encoding="utf-8"))
    for nome, texto in (("SKILL.md", skill), ("validador-de-criativo.md", agent)):
        assert "confirmação de promessa" in texto, f"{nome} must describe the promise confirmation"
        assert "produto, variação, serviço ou condição" in texto, f"{nome} must state the promise question"
        assert "refutação sem porque" in texto, f"{nome} must say a refutation without porque is refused"


def test_critic_writes_the_3s_phrase_and_the_skips_where_the_harness_reads_them() -> None:
    """O agente era mandado escrever "na observação", campo que a resposta não tem."""
    agent = (AGENTS_DIR / "validador-de-criativo.md").read_text(encoding="utf-8")
    validar = (PLUGIN_DIR / "skills" / "validar-criativo" / "SKILL.md").read_text(encoding="utf-8")
    for nome, texto in (("agente", agent), ("validar-criativo", validar), ("criativo-fluxo", criativo_fluxo_completo())):
        assert "`comunica3s`" in texto and "`criteriosPulados`" in texto, nome
    apresentacao = _prosa(_referencia("pos-verde-e-fallback"))
    assert "a frase do que a peça comunica em 3 segundos, os critérios pulados com o motivo" in apresentacao, "a pessoa aprova vendo os dois"
    assert "na observação" not in agent


def test_wrong_product_without_mockup_blocks_in_every_copy() -> None:
    """Sem mockup, produto errado virava observação e a peça saía recomendada para aprovação."""
    contrato = PLUGIN_DIR / "skills" / "validar-criativo" / "references" / "contrato-da-critica.md"
    for nome, texto in (("agente", (AGENTS_DIR / "validador-de-criativo.md").read_text(encoding="utf-8")), ("contrato-da-critica", contrato.read_text(encoding="utf-8")),
                        ("validar-criativo", _skill("validar-criativo")), ("estagio-produzir", _referencia("estagio-produzir"))):
        assert "produto que não é o do brief ou do catálogo" in _prosa(texto), nome
    agente = _prosa((AGENTS_DIR / "validador-de-criativo.md").read_text(encoding="utf-8"))
    assert "menos D sem baseline, que nunca bloqueia. Sem mockup, E só acusa produto que não é o do brief ou do catálogo, e também bloqueia" in agente, "a severidade declarada não decide: produto errado fechava verde"


def test_new_workspace_learns_what_its_scripts_need_before_paying() -> None:
    """Sem estes avisos, quem monta um projeto novo só descobre a falta depois das imagens pagas."""
    preflight = _prosa(_referencia("workspace-e-preflight"))
    minimo = _prosa(_referencia("workspace-minimo"))
    for texto, regras in ((preflight, (
        "componha um exemplo fora de renders/ e valide com --texto-esperado e --log-render, sem custo",
        "Só siga para imagem IA se o validador imprimir checks com texto_fiel em pass")), (minimo, (
        "sobrescrever: a flag com que o script regrava um render que já existe",
        "já antes do rascunho, quando a rota paga imagem, e no portão, quando a peça já existe",
        "logRender: o arquivo em que o script registra o texto que desenhou. Sem ele, arte com texto não passa",
        "o check texto_fiel compara o texto com o log do compositor e precisa sair em pass ou warn"))):
        assert [r for r in regras if r not in texto] == []


# ── o que foi pago não se perde (hermes-25, 26 e 27) ─────────────────────────

def test_rough_savings_never_reach_the_paid_image() -> None:
    """O diretor era mandado baratear a ação gerar, a mesma de onde saem as imagens finais."""
    diretor = _prosa((AGENTS_DIR / "diretor-de-arte.md").read_text(encoding="utf-8"))
    contrato = _prosa(_referencia("contrato-de-acoes"))
    custo = _prosa(_referencia("plano-de-custo"))
    assert "deve ser a mais barata" not in diretor
    for nome, texto in (("diretor-de-arte.md", diretor), ("contrato-de-acoes.md", contrato), ("plano-de-custo.md", custo)):
        assert "gerar.rough" in texto, nome
    for nome, texto in (("diretor-de-arte.md", diretor), ("contrato-de-acoes.md", contrato)):
        assert "mesmo texto de gerar.prompt" in texto, nome


def test_partial_report_fields_are_the_documented_ones() -> None:
    """Quem recebe um erro só acha as imagens pagas se o texto usar os nomes que o harness devolve."""
    montador = re.search(r"const parcialDoRun = \(\) => \(\{(.*?)\n\}\)", HARNESS.read_text(encoding="utf-8"), re.DOTALL)
    assert montador
    campos = {c.split(":")[0].strip() for c in montador.group(1).split(",")} - {""}
    assert {"candidatos", "selecao", "render", "historico", "findingsJulgados", "emCurso"} <= campos
    documentado = _referencia("estagio-produzir")
    assert [c for c in sorted(campos) if f"`{c}`" not in documentado] == []
    assert "`parcial.geracao`" in documentado


def test_reports_carry_the_route_in_every_copy() -> None:
    """Rota 1 e rota 2 do mesmo slug gravavam os mesmos nomes, e o CSV não dizia de qual era a linha."""
    harness = HARNESS.read_text(encoding="utf-8")
    header = re.search(r"slug,iteracao,[a-z_,]+", harness).group(0)
    assert header == "slug,iteracao,veredito,criterios_falhos,criado_em,rota"
    validar = (PLUGIN_DIR / "skills" / "validar-criativo" / "SKILL.md").read_text(encoding="utf-8")
    assert re.findall(r"slug,iteracao,[a-z_,]+", validar) == [header]
    for nome, texto in (("validar-criativo", validar), ("workspace-e-preflight", _referencia("workspace-e-preflight"))):
        assert "__rota<n>__validacao_iter<N>.md" in texto, nome
    for nome in ("estagio-produzir", "pos-verde-e-fallback"):
        assert "`<slug>__rota<n>__cand<k>_iter<N>.png`" in _referencia(nome), f"{nome}: sem harness, a rota 2 regravaria a imagem paga da 1"
        assert "`<slug>__cand*`" in _referencia(nome), f"{nome}: imagem paga com o nome da versão anterior seria paga outra vez"
    produzir = _prosa(_referencia("estagio-produzir"))
    assert "o caminho dela em compor.base, com semGeracao: true, promptIa: null e sem a ação gerar" in produzir, "aproveitar a imagem já paga da mesma rota"
    assert "Voltar a uma rota que já foi paga é refazer: chame primeiro sem args.reproduzir" in produzir, "a mesma opção libera o render e o gasto"
    assert produzir.count("Em rota com imagem isso paga outra rodada") == 2, "headline nova e headline travada"


# ── rotas avulsas e variação controlada (hermes-29 e 30) ─────────────────────

def _skill(nome: str) -> str:
    return (PLUGIN_DIR / "skills" / nome / "SKILL.md").read_text(encoding="utf-8")


def test_standalone_routes_ask_for_what_the_gate_reads() -> None:
    """A skill avulsa pedia comando pronto em texto; o portão exige segmento e acoes e recusava o arquivo dela."""
    skill = _skill("direcao-de-arte")
    for antigo in ("prompt_ia", "comando de rough", "comando de overlay"):
        assert antigo not in _prosa(skill), antigo
    for campo in ("`segmento`", "`acoes`", "`textoEsperado`", "`rotasPath`", "references/artefato-de-rotas.md"):
        assert campo in skill, campo
    assert "`rotasPath`" in _referencia("estagio-rotas") and "`roughAnterior: true`" in _referencia("estagio-rotas")
    assert "rotasPath no lugar de briefPath" in _prosa(_skill("criativo-fluxo"))
    artefato = (PLUGIN_DIR / "skills" / "direcao-de-arte" / "references" / "artefato-de-rotas.md").read_text(encoding="utf-8")
    assert "Se o prompt mudou depois dele, dê outro nome a gerar.saida" in _prosa(artefato), "o rough antigo não é refeito com o mesmo nome"


def test_controlled_variation_has_one_list_of_variables() -> None:
    """Variável oferecida pela skill e desconhecida pelo harness mata o brief pronto na porta do fluxo."""
    tabela = re.search(r"const VARIAVEIS = \{\n(.*?)\n\}", HARNESS.read_text(encoding="utf-8"), re.DOTALL).group(1)
    no_harness = re.findall(r"^  (\w+):", tabela, re.MULTILINE)
    evoluir = _skill("evoluir-vencedor")
    assert re.findall(r"^\s*\| `(\w+)` \|", evoluir, re.MULTILINE) == no_harness
    for nome, texto in (("evoluir-vencedor", evoluir), ("estagio-rotas", _referencia("estagio-rotas"))):
        for campo in ("`baseado_em`", "`variavel`", "`rotasPathPai`", "`imagemBase`", "`variacao.mudancas`"):
            assert campo in texto, f"{nome}: {campo}"
    for aviso in ("Pai feito fora do fluxo não tem artefato de rotas", "peça o registro da peça que foi ao ar antes de escrever o brief"):
        assert aviso in _prosa(evoluir), "sem o pai não há com o que comparar"
    diretor = _prosa((AGENTS_DIR / "diretor-de-arte.md").read_text(encoding="utf-8"))
    for modo in ("Rotas já escritas", "Variação controlada"):
        assert modo in diretor, f"diretor-de-arte.md: {modo}"
    assert "acrescente variacao" in _prosa(_skill("criativo-fluxo"))
    ideia = _prosa(_referencia("aprovacao-da-ideia"))
    assert "entra a headline do pai, idêntica" in ideia and "Promessa falsa não passa em caso nenhum" in ideia
    assert "leve a ação compor da peça final" in _prosa(_referencia("pos-verde-e-fallback")), "a próxima variação parte do que foi ao ar"
    assert "composicao_final: true" in _referencia("estagio-rotas") and "composicao_final: true" in HARNESS.read_text(encoding="utf-8"), "saída para o vencedor antigo"
    assert "uma rota só, igual à do pai menos a variável" in _prosa(_referencia("pos-verde-e-fallback")), "sem harness, a variação virava duas ou três ideias"
    assert "não entra na ficha. Exceção: em variação controlada" in _prosa(_referencia("portao-de-ideia")), "o portão proibia a headline que a variação manda manter"
    assert "`variavel`" in _skill("direcao-de-arte"), "brief de variação não vira rotas distintas"
    assert "compor.base fica como veio na rota do pai" in diretor, "a regra do {{BASE}} fazia o harness recusar a variação"


# ── skills longas (conjunto-2, issue 302) ────────────────────────────────────

# Depois de resumir a conversa, o Claude Code devolve os primeiros 5.000 tokens da skill: cerca de 12.000 bytes na medida
# de plugins/odin/tests/skills-longas-compactacao.test.mjs. Com o arquivo inteiro abaixo disso, nenhuma regra se perde.
CORTE_DA_COMPACTACAO = 12_000

# O que saiu do SKILL.md tem de continuar escrito no arquivo que ele manda ler.
REGRAS_LEVADAS = {
    "direcao-de-arte": ("composicao-e-producao.md", (
        "caixa ajustada ao conteúdo", "Margem de segurança se mede da BANDA", "Sombra de contato obrigatória",
        "Mockup vem da fonte oficial", "Posição medida no produto real", "duas peças não argumentam a mesma coisa")),
    "sugerir-criativos": ("conceito-e-gravacao.md", (
        "Sem ela o conceito não é escrito", "nunca copiar texto", "exatamente UMA", "nunca números de memória",
        "observacao_humana", "banner no topo do backlog")),
    "validar-criativo": ("contrato-da-critica.md", (
        "O schema recusa qualquer campo extra", "no mínimo 20 caracteres", "não libere a entrega",
        "Ficam de fora fidelidade_referencia sem baseline e a redação da headline travada",
        "Sem mockup, fidelidade_mockup só acusa produto que não é o do brief ou do catálogo, e também bloqueia",
        "Sem calibração verde, a mudança não entra")),
}


def test_long_creative_skills_survive_a_conversation_summary() -> None:
    for nome, (arquivo, regras) in REGRAS_LEVADAS.items():
        skill = _skill(nome)
        tamanho = len(skill.encode("utf-8"))
        assert tamanho <= CORTE_DA_COMPACTACAO, f"{nome}: {tamanho} bytes; leve detalhe de uma etapa para references/"
        assert "exige autorização" in skill, f"{nome}: perdeu o pedido de autorização"
        assert "Depois de um resumo automático da conversa, leia de novo" in _prosa(skill), f"{nome}: ninguém manda reler a reference"
        pasta = PLUGIN_DIR / "skills" / nome / "references"
        for path in pasta.glob("*.md"):
            assert f"`references/{path.name}`" in skill, f"{nome}: ninguém manda ler {path.name}"
        levado = _prosa((pasta / arquivo).read_text(encoding="utf-8"))
        assert [r for r in regras if r not in levado] == [], f"{arquivo}: regra perdida"
    validar = _skill("validar-criativo").lower()
    assert validar.index("contrato-da-critica.md") < validar.index("invoque o agent"), "a ordem de ler vem antes da etapa que usa"
    assert "Se o produto físico aparece" in _skill("direcao-de-arte"), "peça só de texto não precisa de mockup"
