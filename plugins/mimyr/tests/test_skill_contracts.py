"""Regression checks for the mimyr plugin skill contracts."""

from __future__ import annotations

import ast
import re
from pathlib import Path


PLUGIN_DIR = Path(__file__).parent.parent
SKILLS_DIR = PLUGIN_DIR / "skills"
SCRIPTS_DIR = PLUGIN_DIR / "scripts"

ALL_SKILLS = [
    "gerar-curso",
    "gerar-modulo",
    "escrever-capitulo",
    "revisar-capitulo",
    "analise-de-aula",
]


def read_skill(name: str) -> str:
    return (SKILLS_DIR / name / "SKILL.md").read_text(encoding="utf-8")


def skill_completa(name: str) -> str:
    """SKILL.md mais as referências que ele manda abrir por fase."""
    referencias = sorted((SKILLS_DIR / name / "references").glob("*.md"))
    return "\n".join([read_skill(name), *(r.read_text(encoding="utf-8") for r in referencias)])


def secao(texto: str, titulo: str) -> str:
    inicio = texto.index(f"\n## {titulo}")
    fim = texto.find("\n## ", inicio + 1)
    return texto[inicio : fim if fim > 0 else None]


def test_paths_resolvem_pela_regra_unica() -> None:
    """Paths de workspace são resolvidos (workspace → defaults → convenção), nunca hardcode."""
    defaults = (
        SKILLS_DIR / "gerar-curso" / "references" / "defaults.md"
    ).read_text(encoding="utf-8")
    for campo in [
        "local_cursos",
        "local_templates",
        "local_personas",
        "local_transcricoes",
        "local_diagnosticos",
    ]:
        assert campo in defaults
    assert "## Paths do workspace" in defaults
    assert "ilustrativos" in defaults

    # As skills que assumem estrutura de workspace declaram a regra de resolução.
    for name in ["gerar-curso", "gerar-modulo", "escrever-capitulo"]:
        text = read_skill(name)
        assert "regra única" in text, name
        assert "ilustrativ" in text, name


def test_gerar_curso_skill_orchestrates_reusable_course_pipeline() -> None:
    text = skill_completa("gerar-curso")

    for required in [
        "bragir:analisar-voz",
        "bragir:gerenciar-personas",
        "analise-de-aula",
        "gerar-modulo",
        "escrever-capitulo",
        "revisar-capitulo",
        "./courses/<curso>/personas.md",
        "./courses/<curso>/modulo-N/index.html",
        "./courses/<curso>/seo.json",
    ]:
        assert required in text


def test_gerar_curso_validates_prerequisites_and_multi_course() -> None:
    text = skill_completa("gerar-curso")

    # Pré-checagens explícitas antes de gerar conteúdo
    assert "Pré-requisitos" in text
    assert "./perfil-de-voz.md" in text
    # Multi-curso: prefixo de scripts parametrizado, não hardcoded
    assert "--scripts-prefix" in text
    assert "./templates/personas-curso.md" in text


def test_gerar_curso_prepara_fontes_e_decide_travessao_antes_do_harness() -> None:
    texto = skill_completa("gerar-curso")
    # Sem fonts/, ou com outro nome de arquivo, capítulo com diagrama para o run depois de tudo escrito e pago.
    preparo = secao(texto, "Course setup")
    assert "`./courses/<curso>/fonts/`" in preparo
    invocar = secao(texto, "Invocar o harness")
    assert "fonts/" in invocar and "proibirTravessao:" in invocar
    readme = (PLUGIN_DIR / "README.md").read_text(encoding="utf-8")
    contrato = secao(readme, "Contrato de workspace")
    assert "fonts/" in contrato
    for trecho in (preparo, invocar, contrato):
        assert "inter-400.woff2" in trecho


def test_gerar_curso_faz_o_indice_do_modulo_depois_da_estrutura_aprovada() -> None:
    """Dele saem o número da página e os links: feito antes, traz a ordem que o humano ainda ia mudar."""
    nucleo = read_skill("gerar-curso")
    portao = nucleo[nucleo.index("2. **Portão de estrutura**"):nucleo.index("3. **Opt-in de custo**")]
    assert portao.index("Status: aprovada") < portao.index("`index.html` de cada módulo")
    assert "**Índices:**" in secao(nucleo, "Invocar o harness")
    assert "**depois** da estrutura aprovada" in secao(skill_completa("gerar-curso"), "Course setup")


def test_gerar_curso_repete_no_pos_verde_as_palavras_ja_conferidas() -> None:
    """Sem --ignorar, o modo de escrita troca a palavra que alguém já tinha conferido."""
    pos_verde = (SKILLS_DIR / "gerar-curso" / "references" / "pos-verde.md").read_text(encoding="utf-8")
    assert "palavrasConferidas" in pos_verde and "--ignorar=" in pos_verde


def test_references_da_gerar_curso_avisam_que_a_variavel_nao_expande() -> None:
    """O Claude Code só expande a variável no SKILL.md: aberta com Read, a reference traz o nome cru."""
    assert "Raiz do plugin: `${CLAUDE_PLUGIN_ROOT}`" in read_skill("gerar-curso")
    for reference in (SKILLS_DIR / "gerar-curso" / "references").glob("*.md"):
        texto = reference.read_text(encoding="utf-8")
        assert "${CLAUDE_PLUGIN_ROOT}" not in texto or "a variável não é expandida" in texto, reference.name


def test_revisar_capitulo_skill_covers_quality_gates() -> None:
    text = read_skill("revisar-capitulo")

    for required in [
        "perfil-de-voz.md",
        "./courses/<curso>/personas.md",
        "./personas/",
        "href",
        "acessibilidade",
        "SEO",
        "mini-exercicio",
    ]:
        assert required in text


def test_gerar_modulo_targets_current_directory_layout() -> None:
    text = read_skill("gerar-modulo")

    assert "./courses/<curso>/modulo-N/index.html" in text
    assert "./templates/module-index.html" in text
    assert "./templates/subpage.html" in text
    assert "redirect legado" in text
    assert "capítulos" in text
    assert "./courses/<curso>/modulo-N.html" not in text


def test_escrever_capitulo_delegates_voice_and_uses_template_file() -> None:
    text = read_skill("escrever-capitulo")

    assert "invoque `bragir:escrever-como-autor`" in text
    assert "./templates/subpage.html" in text
    assert "<!DOCTYPE html>" not in text


def test_analise_de_aula_has_output_path_and_evidence_contract() -> None:
    text = read_skill("analise-de-aula")

    assert "./diagnostics/<slug-da-unidade>.md" in text
    assert "Evidências usadas" in text
    assert "timestamps" in text


def test_skills_do_not_leak_pilot_personas_or_topic_cuts() -> None:
    # Os prenomes e o nome de curso abaixo são fictícios: este arquivo é público e não traz os reais. A defesa
    # contra o vazamento dos prenomes reais das personas-piloto é o guard do espelho (regras em
    # scripts/espelho-publico.json, interno) e a suíte privada scripts/tests/publicacao.test.mjs.
    banned_terms = ["Fulana", "Ciclano", "quantum", "blockchain", "NFT", "Jardinagem e astronomia"]

    for name in ALL_SKILLS:
        text = skill_completa(name)
        for term in banned_terms:
            assert term not in text, f"{term!r} leaked into skill {name}"


def test_every_script_referenced_by_a_skill_exists() -> None:
    referenced = set()
    for name in ALL_SKILLS:
        referenced.update(re.findall(r"scripts/([a-z0-9_]+\.py)", skill_completa(name)))

    assert referenced, "skills should reference plugin scripts"
    for script in sorted(referenced):
        assert (SCRIPTS_DIR / script).is_file(), f"{script} referenced but missing in scripts/"


def test_skills_reference_scripts_portably_and_document_bootstrap() -> None:
    for name in ALL_SKILLS:
        text = skill_completa(name)
        if "scripts/" in text:
            assert "${CLAUDE_PLUGIN_ROOT}/scripts/" in text, f"{name} must use CLAUDE_PLUGIN_ROOT"
            assert "venv" in text, f"{name} invokes scripts but does not mention the venv bootstrap"


def test_scripts_use_resolved_venv_and_quote_plugin_paths():
    for name in ['gerar-curso', 'gerar-modulo', 'escrever-capitulo', 'analise-de-aula']:
        texto = skill_completa(name)
        assert 'python ${CLAUDE_PLUGIN_ROOT}' not in texto
        assert '"<python-do-venv-resolvido>" "${CLAUDE_PLUGIN_ROOT}/scripts/' in texto
        assert 'sem instalar sozinho' in texto
    assert 'templatesDir:' in skill_completa('gerar-curso')


def test_scripts_rodam_no_python_39() -> None:
    """O preparo manda `python3 -m venv`, e o python3 do macOS é o 3.9."""
    readme = (PLUGIN_DIR / "README.md").read_text(encoding="utf-8")
    assert "Python 3.9" in secao(readme, "Scripts Python")
    for script in sorted(SCRIPTS_DIR.glob("*.py")):
        arvore = ast.parse(script.read_text(encoding="utf-8"), feature_version=(3, 9))
        if any(isinstance(no, ast.ImportFrom) and no.module == "__future__" for no in arvore.body):
            continue  # as anotações não são avaliadas
        anotacoes = [a for no in ast.walk(arvore) for a in (getattr(no, "annotation", None), getattr(no, "returns", None)) if a]
        unioes = [f"{script.name}:{u.lineno}" for a in anotacoes for u in ast.walk(a)
                  if isinstance(u, ast.BinOp) and isinstance(u.op, ast.BitOr)]
        assert not unioes, f"`X | Y` na anotação falha no 3.9 sem `from __future__ import annotations`: {unioes}"
