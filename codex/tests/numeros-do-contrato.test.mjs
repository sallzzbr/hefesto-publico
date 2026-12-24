// O texto nativo de Mimyr e Hermes é escrito à mão e lido junto do contrato. Número de regra copiado nele fica velho
// quando o contrato muda, e nada reprovava: `teto 3` trocado por `teto 9` passava (issue 303, codex-4). Por isso o
// nativo não traz número de regra: manda ler o contrato. Por extenso, pega antes de coisa que o contrato conta (COISA)
// e depois de limite, "exatamente" ou em faixa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACOTES = fileURLToPath(new URL('../plugins/', import.meta.url));
// Algarismo que não é regra. O que não couber aqui sai do texto nativo.
const NAO_E_REGRA = [
  /^\s*\d+\. /gm,                                                   // numeração de lista
  /\b\d{4}-\d{2}-\d{2}\b/g,                                         // data de exemplo
  /[\w-]+(?:\/[\w-]+)*\.(?:html|py|woff2)\b/g,                      // arquivo
  /\b(?!last_)[A-Za-z_]\w*\d\w*(?:: 0\b)?/g,                        // nome (GA4, P1, `comunica3s`) e campo zerado; período é regra
  /\bexit ?(?:≠ ?)?[01]\b|\bcódigo (?:0 \([^)]*\) e 1|2)\b/gi,      // código de saída
  /\bPython 3\.\d+/g, /\bPortão [12]\b/g, /#[123]\b/g, /\b1:1\b/g,  // versão, portão, ordem e proporção
  /\b3 ?s(?:egundos)?\b/g, /×100\b/g, /\(0 só quando\b/g,           // nome do teste, porcentagem e zero medido
  /\b(?:mais|os) dois campos\b|\bsão duas chamadas: a da\b/gi,      // contagem do que a própria frase nomeia em seguida
];
const EXTENSO = '(?:dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|dezessete|vinte|trinta|cem)';
const COISA = '(?:rodadas|iterações|regenerações|lentes|rotas|candidat[ao]s|conceitos|ângulos|variações|ações|dimensões|recomendações|itens|testes|campos|parâmetros|critérios'
  + '|chamadas|agentes|capítulos|checagens|caracteres|palavras|linhas|passos|dias|minutos|eixos|referências|famílias|anúncios|problemas)';
const REGRA = new RegExp(`\\S*\\d\\S*|\\b${EXTENSO} (?:\\S+ )?${COISA}\\b|(?:teto|máximo|mínimo|até|piso|pelo menos|ao menos|exatamente)(?: de)? ${EXTENSO}\\b|\\bde ${EXTENSO} a ${EXTENSO}\\b`, 'gi');
const numerosDeRegra = texto => [...NAO_E_REGRA.reduce((resto, nome) => resto.replace(nome, ' '), texto).replace(/[*\s]+/g, ' ').matchAll(REGRA)]
  .map(({ 0: achado, index, input }) => input.slice(Math.max(0, index - 30), index + achado.length + 20));

test('Mimyr e Hermes: o texto nativo não copia número de regra, inclusive em references', () => {
  const copiados = ['mimyr', 'hermes'].flatMap(plugin => {
    const pasta = join(PACOTES, plugin, 'skills');
    const arquivos = readdirSync(pasta, { recursive: true }).filter(nome => nome.endsWith('.md'));
    assert.ok(arquivos.some(nome => nome.includes('references')), `${plugin}: nenhuma reference lida`);
    return arquivos.flatMap(nome => numerosDeRegra(readFileSync(join(pasta, nome), 'utf8')).map(trecho => `${plugin}/${nome}: …${trecho}…`));
  });
  assert.equal(copiados.length, 0, `tire o número e mande ler o contrato; o que não é regra entra em NAO_E_REGRA:\n${copiados.join('\n')}`);
});

test('o detector pega o número de regra e deixa passar nome, código de saída e exemplo', () => {
  for (const regra of ['confirmação de achados e teto 9 não são opcionais', 'piso = 9 + iterações × lentes', 'o piso é `9 + lentes`', 'defina 2–3 rotas', 'celular a 390 px',
    'default last_7d', '"maxIteracoes": 9', 'os 17 critérios', 'saia com exit 9', 'até nove rodadas', 'teto de três iterações', 'exatamente três ações', 'de oito a dez candidatas',
    'Cubra cinco ângulos', 'propor três variações controladas', 'os dez itens fixos', 'nas **quatro** novas\n  dimensões', 'headline nos quatro testes']) {
    assert.notDeepEqual(numerosDeRegra(regra), [], regra);
  }
  for (const nome of ['3. Rode o GA4 no Portão 2', '`ga4_views: 0`, `comunica3s` e P1/P2/P3', 'exit≠0, Exit 1, código 0 (sem achados) e 1 (achados); Código 2', 'Python 3.10+',
    '`inter-400.woff2`, melhorar_a11y.py e "modulo-1/a.html"', 'a frase dos 3 segundos em 1:1', 'os dois portões e as três fontes',
    'traz sempre mais dois campos. Os dois campos vão', 'São duas chamadas: a da tabela', 'nos três níveis, em duas janelas iguais']) {
    assert.deepEqual(numerosDeRegra(nome), [], nome);
  }
});

// Onde o número saiu ficou o caminho até ele. Sem os dois, o texto manda estimar gasto pago sem dizer o teto.
// `[rótulo]()` recebe o caminho do destino em shared/skills, e o destino tem de trazer o número.
const CURSO = 'mimyr/skills/gerar-curso', FLUXO = 'hermes/skills/criativo-fluxo', VALIDAR = 'hermes/skills/validar-criativo', REGUA = 'hermes/skills/regua-decisao';
const CUSTO_CURSO = 'gerar-curso/references/plano-de-custo.md', CUSTO_FLUXO = 'criativo-fluxo/references/plano-de-custo.md';
const CRITICA = 'validar-criativo/references/contrato-da-critica.md', LUCRO = 'regua-decisao/references/parametros-e-lucro.md';
const MINIMO = 'O campo porque exige o tamanho mínimo do [contrato da crítica](),';
const CAMINHOS = [
  [`${CURSO}/SKILL.md`, 'por retomarCapitulos e sem reescrever ([desfechos e retomada]())', 'gerar-curso/references/desfechos-e-retomada.md', /retomarCapitulos/],
  [`${CURSO}/SKILL.md`, 'estime o piso de chamadas pelo [plano de custo](): capítulo retomado não conta como escrita,', CUSTO_CURSO, /\d \+ capítulos a escrever \+ \d \+ lentes/],
  [`${CURSO}/references/execucao.md`, 'O piso de chamadas para fechar na primeira iteração e o teto de iterações estão no [plano de custo]().', CUSTO_CURSO, /teto de \d+ iterações/],
  [`${CURSO}/references/execucao.md`, 'até o teto de iterações do [Solo do contrato]()', 'gerar-curso/references/fallback-sequencial.md', /\(máx \d+\)/],
  [`${FLUXO}/SKILL.md`, 'pelo [plano de custo](), diga as rotas e os candidatos de cada um, estime agentes e chamadas de imagem,', CUSTO_FLUXO, /economico \| \d+ \| \d+ \|/],
  [`${FLUXO}/references/execucao.md`, 'teto de rodadas/iterações e agentes por estágio estão no [plano de custo]().', CUSTO_FLUXO, /teto de \d+ iterações/],
  [`${FLUXO}/references/execucao.md`, 'até o teto de iterações e de regenerações do [Solo do contrato]()', 'criativo-fluxo/references/pos-verde-e-fallback.md', /re-gera, máx \d+;.*teto de \d+ iterações/],
  [`${FLUXO}/SKILL.md`, MINIMO, CRITICA, /no mínimo \d+ caracteres/],
  [`${FLUXO}/references/execucao.md`, MINIMO, CRITICA, /no mínimo \d+ caracteres/],
  [`${VALIDAR}/SKILL.md`, MINIMO, CRITICA, /no mínimo \d+ caracteres/],
  [`${VALIDAR}/SKILL.md`, 'Leia o contrato integral A–Q e o [contrato da crítica](),', CRITICA, /Os \d+ critérios bloqueiam/],
  [`${REGUA}/SKILL.md`, 'papel e valor de referência de cada um estão em [parâmetros e lucro]().', LUCRO, /piso_diagnostico \| \d+/],
  [`${REGUA}/SKILL.md`, 'o padrão de cada um está em [parâmetros e lucro]().', LUCRO, /dias_adicionais_degrau \| \d+/],
  ['hermes/skills/analise-diaria/SKILL.md', 'segue só o [modo snapshot](), que traz o período padrão,', 'analise-diaria/references/snapshot.md', /last_\d+d \(default\).*top \d+/],
  ['hermes/skills/direcao-de-arte/SKILL.md', 'na quantidade que o perfil de custo do criativo-fluxo permite ([artefato de rotas]()),', 'direcao-de-arte/references/artefato-de-rotas.md', /até \d+ no economico/],
  ['hermes/skills/analisar-produto/SKILL.md', 'A partir da quantidade de eixos que o [contrato do cálculo]() fixa, a lacuna é a célula de um par de eixos, e a lista tem o teto de linhas dele.',
    'analisar-produto/references/contrato.md', /Com \*\*\d+ ou mais eixos\*\*.*teto de \d+ linhas/],
];

// Pontos em que o nativo já tinha ficado para trás, comparados com o contrato.
test('Mimyr e Hermes: travessão, retomada, critério E e o caminho até cada número dizem o mesmo que o contrato', () => {
  const ler = (...partes) => readFileSync(join(PACOTES, ...partes), 'utf8').replace(/[`\s]+/g, ' ');
  for (const arquivo of ['shared/skills/revisar-capitulo/CONTRATO.md', 'skills/revisar-capitulo/SKILL.md']) {
    assert.match(ler('mimyr', arquivo), /remover_travessao\.py <dir> --dry-run (?:— )?somente se o perfil selecionado proibir travessões ou o usuário pedir explicitamente\./, arquivo);
  }
  const faltas = CAMINHOS.flatMap(([arquivo, frase, destino, numero]) => {
    const [pacote, ...resto] = arquivo.split('/');
    const comCaminho = frase.replace(']()', `](${'../'.repeat(resto.length - 1)}shared/skills/${destino})`);
    return [ler(arquivo).includes(comCaminho) || `${arquivo} não diz: ${comCaminho}`,
      numero.test(ler(pacote, 'shared/skills', destino)) || `${destino} não traz ${numero}, que ${arquivo} manda ler ali`].filter(ok => ok !== true);
  });
  assert.deepEqual(faltas, []);
  assert.ok(ler(CURSO, 'references/execucao.md').includes('retomarCapitulos'));
  assert.match(ler('hermes/shared/skills/validar-criativo/CONTRATO.md'), /- \*\*E fidelidade_mockup \*\* .* diferente do mockup é fail\. Sem mockup → skip, salvo produto que não é o do brief ou do catálogo: fail\. - \*\*F /, 'o contrato do E mudou: acerte a frase nativa abaixo');
  assert.ok(ler(FLUXO, 'references/execucao.md').includes('O E é fidelidade_mockup , a fidelidade do produto ao mockup: com mockup, bloqueia; sem mockup, só bloqueia produto que não é o do brief ou do catálogo; nos outros casos, é pulado.'));
  for (const arquivo of [`${VALIDAR}/SKILL.md`, `${FLUXO}/references/execucao.md`]) {
    assert.match(ler(arquivo), /fidelidade do produto ao mockup/, arquivo);
    assert.doesNotMatch(ler(arquivo), /sem E\b|arte aplicada/, arquivo);
  }
  for (const arquivo of [`${VALIDAR}/SKILL.md`, `${FLUXO}/SKILL.md`, `${FLUXO}/references/execucao.md`]) {
    assert.match(ler(arquivo), /todos os critérios bloqueiam, (?:menos|e o achado declarado nao-bloqueante conta como bloqueante, com registro em severidadeCoagida \. Ficam de fora) fidelidade_referencia sem baseline e a redação da headline travada(?:, que não bloqueiam nem quando vêm como bloqueante , também com registro)?[;.] sem mockup, fidelidade_mockup só acusa produto que não é o do brief ou do catálogo, e também bloqueia/i, arquivo);
  }
});
