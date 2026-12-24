# Fallback sequencial

> Leia quando não houver opt-in ou a tool Workflow.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Fallback sem multi-agente (sem opt-in ou sem a tool Workflow)

O protocolo não muda; só o paralelismo. Execute você mesmo, sequencial:

1. Portão de estrutura: `estrutura.md` aprovada, critérios por capítulo fechados. Sem isso,
   nada de prosa.
2. Por capítulo, na ordem: `mimyr:escrever-capitulo` com o contrato do capítulo (objetivo,
   critérios, tom, personas, pré-requisitos, não-cobre) — nunca tocar arquivo de outro capítulo.
3. Checks mecânicos, com `--arquivo` por capítulo relativo ao curso (JSON com falhas só do lote e
   avisos do resto, sem reescrita): `corrigir_acentos.py --dry-run --check`,
   `checar_svg_overflow.py` e, somente quando o perfil selecionado proibir travessões ou o usuário
   pedir explicitamente, `remover_travessao.py --dry-run --check`. Depois, links/placeholders (venv).
4. Revisão adversarial: as lentes do perfil, uma por vez, tentando refutar — didática sobre o
   curso inteiro (progressão × contratos), voz contra `perfilDeVozPath`, técnica se Máximo
   (`mimyr:revisar-capitulo` como checklist-base); finding sem arquivo + cenário é descartado;
   plausível é confirmado antes de reescrever.
5. Não fechou → próxima iteração só nos capítulos com falha (máx 3); estourou → escalar ao
   humano com diagnóstico. Verde → `references/pos-verde.md`, mesmo relatório, mesmo destino.
