// Confere as observações registradas depois que o loop devolveu VerificacaoManual.
// Recebe o relatório integral e os registros humanos em dois arquivos JSON.
import { readFileSync } from 'node:fs';
import { impressaoWorktree } from './hashes-testes.mjs';

try {
  const ler = arquivo => JSON.parse(readFileSync(arquivo, 'utf8'));
  const [relatorioPath, observacoesPath] = process.argv.slice(2);
  const relatorio = ler(relatorioPath);
  const previstas = relatorio.verificacoesManuaisPendentes;
  if (relatorio.status !== 'bloqueado' || relatorio.fase !== 'VerificacaoManual' ||
      relatorio.validacaoFinal?.verde !== true || !Array.isArray(previstas) || !previstas.length) {
    throw new Error('É necessário o relatório integral do terminal VerificacaoManual.');
  }
  const temTexto = valor => typeof valor === 'string' && valor.trim().length > 0;
  const porCriterio = new Map(previstas.map(p => [p.criterio, p.verificacao]));
  if (porCriterio.size !== previstas.length || previstas.some(p => !temTexto(p.criterio) || !temTexto(p.verificacao))) {
    throw new Error('Critérios manuais incompletos ou repetidos no relatório.');
  }
  const observacoes = ler(observacoesPath);
  if (!Array.isArray(observacoes)) throw new Error('Forneça a lista das observações registradas no Log.');
  const porId = new Map();
  for (const obs of observacoes) {
    if (!porCriterio.has(obs?.criterio) || porCriterio.get(obs.criterio) !== obs.verificacao || porId.has(obs.criterio) || !['aprovado', 'reprovado'].includes(obs.resultado)) {
      throw new Error('Cada observação precisa de um critério pendente único, da verificação literal prevista nesse relatório e do resultado aprovado ou reprovado.');
    }
    porId.set(obs.criterio, obs);
  }
  const pendentes = [], reprovados = [];
  for (const p of previstas) {
    const obs = porId.get(p.criterio);
    if (!temTexto(obs?.evidencia) || (relatorio.validacaoFinal.impressao && obs.impressao !== relatorio.validacaoFinal.impressao)) pendentes.push(p);
    else if (obs.resultado === 'reprovado') reprovados.push({ ...p, evidencia: obs.evidencia });
  }
  let destino = reprovados.length ? 'corrigir' : 'pendente';
  let motivo;
  if (!pendentes.length && !reprovados.length) {
    const v = relatorio.validacaoFinal;
    destino = 'revalidar';
    try {
      if (v.impressao && v.impressao === impressaoWorktree(process.cwd(), v.excluidos, v.excluidosNaoRastreados)) destino = 'Step 8';
      else motivo = 'A impressão do relatório está ausente ou diverge da árvore atual.';
    } catch (erro) {
      motivo = erro.message;
    }
  }
  console.log(JSON.stringify({ destino, pendentes, reprovados, motivo }));
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
}
