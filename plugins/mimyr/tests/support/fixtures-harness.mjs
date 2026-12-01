// Respostas de fixture compartilhadas pelas suítes Claude e Codex.
export const CAP = (id, arquivo) => ({ id, titulo: `Cap ${id}`, arquivo, objetivo: `ensinar ${id}`, criterios: ['explica X'], preRequisitos: '', naoCobre: '' });
export const DEFAULTS = {
  'estrutura:validar': () => ({ ok: true, aprovada: true, capitulos: [CAP('c1', 'modulo-1/a.html')], capitulosComArquivoExistente: [] }),
  'escrever:': (opts) => ({ status: 'concluido', resumo: 'ok', arquivosTocados: [`./courses/x/${/escrever:(\S+)/.exec(opts.label)[1] === 'c1' ? 'modulo-1/a.html' : 'modulo-1/outro.html'}`] }),
  'checks:': () => ({ verde: true, arquivosAnalisados: 1, falhas: [] }),
  'rev:': () => ({ findings: [] }),
  'confirmar:': () => ({ real: false, porque: 'não reproduz' }),
};
