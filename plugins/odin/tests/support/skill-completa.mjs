// Texto completo de uma skill longa: as references por fase, na ordem do fluxo, e o núcleo
// (`SKILL.md` ou `CONTRATO.md`) por último. Desde a 4.0.18 as regras moram nesses arquivos juntos
// (issue 274), e um contrato de documentação que lesse só o núcleo cobraria a metade errada. O
// núcleo fica no fim para que o primeiro acerto de um marcador caia na regra completa, não no resumo.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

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

/** O que o agente lê no Codex para rodar o Loop: da skill nativa às references nativas, só pelos links que mandam ler, e delas
 * às de domínio. Link com âncora leva a uma seção, não ao arquivo. Quem perde o link sai daqui, e o contrato que dependia dele
 * reprova. O texto da própria skill e o domínio que ela liga ficam de fora: dali ela só manda ler seções. */
export function rotaCodex(pacote) {
  const ligados = (arquivo, link) => [...readFileSync(arquivo, 'utf8').matchAll(link)].map((m) => resolve(dirname(arquivo), m[1]));
  const nativas = new Set(ligados(resolve(pacote, 'skills/dev-loop/SKILL.md'), /\]\((references\/[\w-]+\.md)\)/g));
  for (const arquivo of nativas) for (const outro of ligados(arquivo, /\]\(([\w-]+\.md)\)/g)) nativas.add(outro);
  const dominio = [...nativas].flatMap((arquivo) => ligados(arquivo, /\]\(((?:\.\.\/)+shared\/skills\/dev-loop\/[^)#]+\.md)\)/g));
  return [...new Set([...nativas, ...dominio])].map((arquivo) => readFileSync(arquivo, 'utf8')).join('\n');
}
