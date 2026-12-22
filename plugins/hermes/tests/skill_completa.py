"""Texto completo do criativo-fluxo: o núcleo e as references por fase, na ordem do fluxo.

Desde a 2.5.2 as regras moram nesses arquivos juntos (issue 274). As references antigas (defaults,
portao-de-ideia, workspace-minimo) ficam de fora: elas documentam os mesmos nomes por conta própria
e fariam passar um contrato que cobra a skill.
"""
from pathlib import Path

PASTA = Path(__file__).parent.parent / "skills" / "criativo-fluxo"
REFERENCIAS_POR_FASE = (
    "workspace-e-preflight", "aprovacao-da-ideia", "plano-de-custo", "estagio-rotas",
    "contrato-de-acoes", "estagio-produzir", "pos-verde-e-fallback",
)


def criativo_fluxo_completo() -> str:
    arquivos = [PASTA / "SKILL.md", *(PASTA / "references" / f"{r}.md" for r in REFERENCIAS_POR_FASE)]
    return "\n".join(a.read_text(encoding="utf-8") for a in arquivos)
