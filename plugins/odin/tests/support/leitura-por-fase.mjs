// Quanto o agente principal lê, medido no arquivo real a partir das tabelas das próprias skills (issue 298, odin-32).
import { readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';

const limpo = (titulo) => titulo.replace(/[`*]/g, '');
// Numa célula, cada arquivo citado leva as seções em negrito que vêm depois dele. Sem seção, é o arquivo inteiro.
const citacoes = (celula) => [...celula.matchAll(/`((?:references|\.\.)\/[^`]+\.md)`((?:(?!`(?:references|\.\.)\/)[^|])*)/g)]
  .map(([, arquivo, resto]) => ({ arquivo, secoes: [...resto.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => limpo(m[1])) }));

/** Linhas da tabela "Leitura por fase" de uma skill. A que começa por "Se" é leitura condicional. */
export function tabelaDeLeitura(dirSkills, skill) {
  const texto = readFileSync(resolve(dirSkills, skill, 'SKILL.md'), 'utf8').split('\n## Leitura por fase\n')[1] ?? '';
  return [...texto.matchAll(/^\| (?!Quando|-)([^|]+) \| ([^|]+) \|$/gm)].flatMap(([, quando, leia]) =>
    citacoes(leia).map((c) => ({ ...c, arquivo: posix.join(skill, c.arquivo), condicional: /^Se /.test(quando) })));
}

/** Linhas da tabela "References de domínio" da entregar que apontam para o dev-loop. O que vale só no Solo fica de fora, e o
 * trecho que começa por "se" ou "com alvo" é leitura condicional, como a linha "Se" da outra tabela. */
export function referenciasDaEntregar(dirSkills) {
  const texto = readFileSync(resolve(dirSkills, 'entregar/references/entrada-da-entrega.md'), 'utf8');
  return [...texto.matchAll(/^\| (`\.\.\/dev-loop\/[^`]+`) \| ([^|]+) \|$/gm)].flatMap(([, arquivo, quando]) =>
    quando.split('No Solo')[0].split(/;\s+/).flatMap((trecho) => citacoes(`${arquivo} ${trecho}`)
      .map((c) => ({ ...c, arquivo: posix.join('entregar', c.arquivo), condicional: /^(?:se|com alvo) /.test(trecho) }))));
}

function linhasDaSecao(texto, nome, arquivo) {
  const linhas = texto.split('\n'), titulos = []; let cerca = false;
  linhas.forEach((linha, i) => {
    if (/^\s*(?:```|~~~)/.test(linha)) cerca = !cerca;
    const m = !cerca && linha.match(/^(#{2,6}) (.+)$/);
    if (m) titulos.push({ i, nivel: m[1].length, titulo: limpo(m[2]) });
  });
  const achados = titulos.filter((t) => t.titulo.includes(nome));
  if (achados.length !== 1) throw new Error(`${arquivo}: a seção "${nome}" aparece ${achados.length} vezes`);
  const fim = titulos.find((t) => t.i > achados[0].i && t.nivel <= achados[0].nivel)?.i ?? linhas.length;
  return linhas.slice(achados[0].i, fim).map((linha, n) => [achados[0].i + n, Buffer.byteLength(linha) + 1]);
}

/** Bytes lidos por arquivo. `leituras` são as linhas das tabelas: arquivo sem linha, ou com uma linha sem seção, conta inteiro. */
export function bytesLidos(dirSkills, arquivos, leituras = []) {
  return Object.fromEntries(arquivos.map((arquivo) => {
    const texto = readFileSync(resolve(dirSkills, arquivo), 'utf8'), linhas = leituras.filter((l) => l.arquivo === arquivo);
    if (!linhas.length || linhas.some((l) => !l.secoes.length)) return [arquivo, Buffer.byteLength(texto)];
    // Por linha do arquivo: seção citada duas vezes, ou dentro de outra, conta uma vez só.
    const lidas = new Map(linhas.flatMap((l) => l.secoes).flatMap((nome) => linhasDaSecao(texto, nome, arquivo)));
    return [arquivo, [...lidas.values()].reduce((a, b) => a + b, 0)];
  }));
}
