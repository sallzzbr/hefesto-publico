// Texto completo de uma skill longa: as references por fase, na ordem do fluxo, e o núcleo
// (`SKILL.md` ou `CONTRATO.md`) por último. Desde a 4.0.18 as regras moram nesses arquivos juntos
// (issue 274), e um contrato de documentação que lesse só o núcleo cobraria a metade errada. O
// núcleo fica no fim para que o primeiro acerto de um marcador caia na regra completa, não no resumo.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const REFERENCIAS_POR_FASE = {
  'dev-loop': ['principios-e-continuidade', 'qualidade-e-ponytail', 'portao-tdd', 'validacao-e-mutacao', 'entrada-e-plano-de-custo',
    'recuperar-inventario', 'ensaio-do-portao', 'invocar-harness', 'desfechos', 'fallback-sequencial'],
  entregar: ['continuidade-e-retomada', 'entrada-da-entrega', 'planejamento-da-spec', 'implementacao-e-validacao', 'commit-e-pr'],
};

/** `dirSkills` é a pasta que contém as skills; `nucleo` é o nome do arquivo principal nela. */
export function skillCompleta(dirSkills, skill, nucleo = 'SKILL.md') {
  const base = resolve(dirSkills, skill);
  return [...REFERENCIAS_POR_FASE[skill].map((r) => `references/${r}.md`), nucleo]
    .map((rel) => readFileSync(resolve(base, rel), 'utf8')).join('\n');
}
