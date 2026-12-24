"""Contract checks for the gerar-curso harness and its fixed-role agents (mimyr 1.1)."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest


PLUGIN_DIR = Path(__file__).parent.parent
HARNESS = PLUGIN_DIR / "skills" / "gerar-curso" / "harness" / "curso.mjs"
AGENTS_DIR = PLUGIN_DIR / "agents"
SKILL_DIR = PLUGIN_DIR / "skills" / "gerar-curso"
DEFAULTS_REF = SKILL_DIR / "references" / "defaults.md"
# O núcleo da skill mais as references que ele manda abrir por fase.
SKILL = "\n".join(p.read_text(encoding="utf-8") for p in [SKILL_DIR / "SKILL.md", *sorted((SKILL_DIR / "references").glob("*.md"))])

# papel fixo → piso de modelo no frontmatter (a promoção é override de runtime do harness)
EXPECTED_AGENTS = {
    "escritor-de-capitulo": "sonnet",
    "revisor-de-curso": "opus",
    "mecanico-de-curso": "haiku",
}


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
    assert text.startswith("export const meta")
    assert "'mimyr-gerar-curso'" in text


def test_harness_encodes_the_invariants_in_code() -> None:
    text = HARNESS.read_text(encoding="utf-8")
    # portão de estrutura fail-closed + whitelist de tiering + rede tentar() + fallbacks
    for marker in [
        "MODELOS_STEP",
        "effortPiso",
        "const tentar",
        "fallbacksModelo",
        "tieringRecusado",
        "resumeFromRunId",
        "capitulosComArquivoExistente",
    ]:
        assert marker in text, f"harness lost invariant marker: {marker}"
    # linha inteira: "MAX_ITERACOES = 3" sozinho também casava com 30
    assert re.search(r"^const MAX_ITERACOES = 3$", text, re.MULTILINE)
    # revisão nunca rebaixa; escrita promove só até opus; mecânicos só até haiku
    assert re.search(r"lente:\s*\{[^}]*permitidos: \['opus'\]", text)
    assert re.search(r"confirmacao:\s*\{[^}]*permitidos: \['opus'\]", text)
    assert re.search(r"escrever:\s*\{[^}]*permitidos: \['sonnet', 'opus'\]", text)
    assert re.search(r"checks:\s*\{[^}]*permitidos: \['haiku', 'sonnet'\]", text)
    # o harness nunca commita
    assert "nunca commita" in text.lower() or "NUNCA commita" in text


@pytest.mark.skipif(shutil.which("node") is None, reason="node not available")
def test_harness_parses_as_javascript() -> None:
    # O corpo do script roda em contexto async com globals do Workflow (agent, parallel, log,
    # phase, args) e usa top-level return — pra checar sintaxe, embrulha o corpo num async fn.
    text = HARNESS.read_text(encoding="utf-8")
    lines = text.split("\n")
    meta_end = next(i for i, line in enumerate(lines) if line == "}")
    meta = "\n".join(lines[: meta_end + 1])
    body = "\n".join(lines[meta_end + 1 :])
    wrapped = (
        meta
        + "\nconst args = {}; const agent = async () => {}; const parallel = async () => {};"
        + " const log = () => {}; const phase = () => {};\n"
        + "async function __check() {\n"
        + body
        + "\n}\n"
    )
    with tempfile.NamedTemporaryFile("w", suffix=".mjs", delete=False) as handle:
        handle.write(wrapped)
        tmp = handle.name
    result = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    assert result.returncode == 0, f"node --check failed:\n{result.stderr}"


def comandos_de_check(curso: Path, capitulos: list[str]) -> list[str]:
    """Roda o harness com agentes falsos e devolve os comandos que ele manda o mecânico executar."""
    script = """
    const fs = require('node:fs')
    const [harness, args, capitulos] = [process.argv[1], JSON.parse(process.argv[2]), JSON.parse(process.argv[3])]
    const linhas = fs.readFileSync(harness, 'utf8').split('\\n')
    const corpo = linhas.slice(linhas.indexOf('}') + 1).join('\\n')
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
    const agent = async (prompt, { label, agentType }) => {
      // Sem resposta, o harness repete a chamada no escritor: guarde só a do mecânico.
      if (label.startsWith('checks:')) { if (agentType === 'mimyr:mecanico-de-curso') console.log(prompt); return null }
      if (label.startsWith('escrever:')) return { status: 'concluido', resumo: 'ok', baseArquivosTocados: 'curso', arquivosTocados: [label.slice(9)] }
      return { ok: true, aprovada: true, capitulosComArquivoExistente: [], capitulos: capitulos.map(arquivo => (
        { id: arquivo, titulo: arquivo, arquivo, objetivo: 'o', criterios: ['c'] })) }
    }
    new AsyncFunction('args', 'agent', 'parallel', 'phase', 'log', corpo)(
      args, agent, fs => Promise.all(fs.map(f => f())), () => {}, () => {})
    """
    args = {"cursoDir": str(curso), "estruturaPath": "estrutura.md", "perfil": "economico", "proibirTravessao": True,
            "scriptsDir": str(PLUGIN_DIR / "scripts"), "python": sys.executable, "hoje": "2026-12-23"}
    prompt = subprocess.run(["node", "-e", script, str(HARNESS), json.dumps(args), json.dumps(capitulos)],
                            capture_output=True, text=True, check=True).stdout
    return re.findall(r"^ *\d\. ('.+\.py' .+)$", prompt, re.MULTILINE)


def fonte_de_teste(destino: Path) -> None:
    """Fonte mínima: todo caractere mede 1 em."""
    from fontTools.fontBuilder import FontBuilder

    fonte = FontBuilder(1000, isTTF=True)
    fonte.setupGlyphOrder([".notdef", "x"])
    fonte.setupCharacterMap({ord("x"): "x"})
    fonte.setupGlyf({nome: fonte_vazia() for nome in (".notdef", "x")})
    fonte.setupHorizontalMetrics({".notdef": (1000, 0), "x": (1000, 0)})
    fonte.setupHorizontalHeader()
    fonte.setupOS2()
    fonte.setupPost()
    fonte.font.flavor = "woff2"
    destino.parent.mkdir(parents=True)
    fonte.save(destino)


def fonte_vazia():
    from fontTools.pens.ttGlyphPen import TTGlyphPen

    return TTGlyphPen(None).glyph()


@pytest.mark.skipif(shutil.which("node") is None, reason="node not available")
def test_pagina_antiga_com_problema_vira_aviso_nos_comandos_reais(tmp_path) -> None:
    """Issue 299: três capítulos limpos fecham verde num curso com página antiga ruim."""
    curso = tmp_path / "curso com espaço"
    fonte_de_teste(curso / "fonts" / "inter-400.woff2")
    diagrama = '<svg viewBox="0 0 {} 90"><text y="20">xxxx</text></svg>'
    paginas = {f"modulo-1/c{n}.html": f"<p>A técnica certa.</p>{diagrama.format(90)}" for n in (1, 2, 3)}
    paginas["modulo-0/antiga.html"] = f"<p>Sem tecnica — e com travessão.</p>{diagrama.format(10)}"
    for nome, html in paginas.items():
        (curso / nome).parent.mkdir(exist_ok=True)
        (curso / nome).write_text(html, encoding="utf-8")

    capitulos = [nome for nome in paginas if nome.startswith("modulo-1/")]
    comandos = comandos_de_check(curso, capitulos)
    assert [re.search(r"(\w+)\.py'", c).group(1) for c in comandos] == [
        "corrigir_acentos", "remover_travessao", "checar_svg_overflow"]
    for comando in comandos:
        res = subprocess.run(["/bin/sh", "-c", comando], capture_output=True, text=True)
        assert res.returncode == 0, comando + res.stdout + res.stderr
        assert json.loads(res.stdout) == {
            "arquivosAnalisados": 3, "falhas": [], "avisos": [{"arquivo": "modulo-0/antiga.html", "quantidade": 1}]}, comando

    # O mesmo defeito num capítulo do run continua reprovando.
    (curso / "modulo-1/c2.html").write_text(paginas["modulo-0/antiga.html"], encoding="utf-8")
    for comando in comandos:
        res = subprocess.run(["/bin/sh", "-c", comando], capture_output=True, text=True)
        assert res.returncode == 1, comando + res.stderr
        assert {f["arquivo"] for f in json.loads(res.stdout)["falhas"]} == {"modulo-1/c2.html"}, comando


def test_skill_explica_o_relato_por_capitulo() -> None:
    harness = HARNESS.read_text(encoding="utf-8")
    for campo in ("escrito", "revisado", "achados", "achadosSemCapitulo"):
        assert f"  {campo}: " in harness and f"`{campo}" in SKILL, campo
    # A numeração da página depende do índice: ele precisa existir, completo, antes do run.
    assert "número da página" in SKILL


def test_skill_wires_the_harness_and_cost_plan() -> None:
    for required in [
        "harness/curso.mjs",
        "Workflow({",
        "estrutura.md",
        "Status: aprovada",
        "opt-in",
        "resumeFromRunId",
        "relatorio-geracao.md",
        "Fallback sem multi-agente",
        "~/.claude/mimyr/defaults.md",
    ]:
        assert required in SKILL, f"gerar-curso missing: {required}"


def test_defaults_reference_matches_harness_steps() -> None:
    text = DEFAULTS_REF.read_text(encoding="utf-8")
    for field in [
        "gerar_curso_perfil_padrao",
        "gerar_curso_haiku",
        "gerar_curso_escritor",
        "gerar_curso_modelo_por_step",
        "gerar_curso_effort_por_step",
    ]:
        assert field in text, f"defaults reference missing field: {field}"
    harness = HARNESS.read_text(encoding="utf-8")
    steps = re.findall(r"^  (\w[\w-]*):\s*\{ papel:", harness, re.MULTILINE)
    assert steps, "could not extract steps from MODELOS_STEP"
    for step in steps:
        assert f"`{step}`" in text, f"step {step} not documented in defaults reference"
