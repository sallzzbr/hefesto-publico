// Respostas de fixture compartilhadas pelas suítes Claude e Codex.
const nomesT = Array.from({ length: 13 }, (_, i) => `t${i}`);
export const MANIFESTO = { scripts: [
  { nome: 'compor_x', executavel: 'compor_x.py',
    campos: {
      base: { flag: '--base' }, saida: { flag: '--saida' }, formato: { flag: '--formato' },
      textos: { titulo: { flag: '--titulo' }, ...Object.fromEntries(nomesT.map((n) => [n, { flag: `--${n}` }])) },
      opcoes: { fonte: { flag: '--fonte' }, peso: { flag: '--peso' } },
    },
    sobrescrever: '--sobrescrever', logRender: 'logs/render.jsonl' },
  { nome: 'compor_pos', executavel: 'compor_pos.py',
    campos: { saida: { posicao: 0 }, formato: { flag: '--formato' }, textos: { titulo: { flag: '--titulo' } }, opcoes: { fonte: { flag: '--fonte' } } },
    sobrescrever: '--sobrescrever', logRender: 'logs/render.jsonl' },
] };
export const SAIDA = 'marketing/criativos/renders/segmento/slug1.png';
export const COMPOR = { op: 'compor', compositor: 'compor_x', base: '{{BASE}}', saida: SAIDA, textos: { titulo: 'Oferta de verão' }, formato: 'feed', opcoes: { fonte: 'Inter' }, sobrescrever: false };
export const GERAR = { op: 'gerar', prompt: 'foto realista', saida: 'marketing/criativos/base/slug1__rota1_rough.png' };
export const COMPOR_TEXTO = { op: 'compor', compositor: 'compor_x', saida: SAIDA, textos: { titulo: 'Oferta' }, formato: 'feed', opcoes: {}, sobrescrever: false };
export const ACOES_V2 = [{ ...COMPOR, opcoes: { fonte: 'v2' } }];
export const ACOES_V2_TEXTO = [{ ...COMPOR_TEXTO, opcoes: { fonte: 'v2' } }];
export const ROTA = { n: 1, nome: 'cena', arquetipo: 'foto', slug: 'slug1', segmento: 'segmento', formato: 'feed', promptIa: 'foto realista', acoes: [COMPOR], textoEsperado: 'Oferta', copy: 'headline', baselinePath: null, mockupPath: null, briefPath: 'brief.md', briefResumo: 'resumo' };
export const ROTA_TEXTO = { ...ROTA, arquetipo: 'texto', promptIa: null, acoes: [COMPOR_TEXTO] };
export const DEFAULTS = {
  'rotas:dirigir': () => ({ ok: true, slug: 'slug1', artefatoPath: 'rotas.md', rotas: [{ n: 1, nome: 'a', arquetipo: 'foto', segmento: 'segmento', acoes: [GERAR, COMPOR] }, { n: 2, nome: 'b', arquetipo: 'texto', segmento: 'segmento', acoes: [{ ...GERAR, saida: 'marketing/criativos/base/slug1__rota2_rough.png' }, COMPOR_TEXTO] }] }),
  'rough:': (opts) => ({ ok: true, artefatos: [`${opts.label}.png`], falhas: [] }),
  'portao:validar': () => ({ ok: true, aprovada: true, renderJaExiste: false, reproduzir: false, roughExiste: true, manifesto: MANIFESTO, rota: ROTA }),
  'producao:': () => ({ ok: true, candidatos: ['cand1.png', 'cand2.png'], falhas: [] }),
  'selecao:': () => ({ escolhido: 'cand2.png', ranking: [] }),
  'composicao:': () => ({ ok: true, artefatos: [SAIDA], falhas: [] }),
  'preflight:': () => ({ ok: true, artefatos: [SAIDA], falhas: [], checks: [{ nome: 'texto_fiel', status: 'pass' }] }),
  'crit:': () => ({ findings: [] }),
  'confirmar:': () => ({ real: true, porque: 'a evidência da região confirma o defeito apontado' }),
  'promessa:': () => ({ promessaFalsa: false, porque: 'o catálogo em contexto/ oferece o que a headline diz; a crítica é só de ideia' }),
  'correcao:': () => ({ resumo: 'nada', promptIa: null, copyCorrigida: null }),
  'pacote:montar': () => ({ ok: true, pacotePath: 'pacotes/slug1', gravados: ['a.md'], falhas: [] }),
};
