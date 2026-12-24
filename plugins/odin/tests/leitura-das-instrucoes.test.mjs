// Onde a regra fica e quanto o agente precisa ler para achá-la (issues 298, 302 e 303).
// Mede o arquivo real das duas distribuições: o texto nativo do Codex é escrito à mão e já ficou para trás.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { bytesLidos, referenciasDaEntregar, tabelaDeLeitura } from './support/leitura-por-fase.mjs';

const ODIN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CODEX = resolve(ODIN, '..', '..', 'codex', 'plugins', 'odin');
const ler = (arquivo) => readFileSync(arquivo, 'utf8');
// README, CHANGELOG, docs e evals falam com quem mantém o plugin, não com o agente em serviço.
const instrucoes = (raiz) => readdirSync(raiz, { recursive: true })
  .filter((rel) => rel.endsWith('.md') && !/^(README|CHANGELOG)\.md$/.test(basename(rel)))
  .filter((rel) => !rel.split(sep).some((parte) => ['tests', 'docs', 'evals'].includes(parte)));

// Parágrafo é o que não dá para ler em parte: acaba em linha vazia, item de lista, linha de tabela ou título.
const paragrafos = (texto) => texto.replace(/^(\s*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\2[^\n]*$/gm, '')
  .split(/\n\s*\n|\n(?=\s*(?:[-*] |\d+\. |\||#))/).map((p) => p.replace(/\s+/g, ' ').trim());
const plano = (texto) => texto.replace(/^> ?/gm, '').replace(/\s+/g, ' ').trim();
const titulos = (arquivo, niveis = '2,6') => [...ler(arquivo).matchAll(new RegExp(`^#{${niveis}} (.+)$`, 'gm'))].map(([, titulo]) => titulo.replace(/[`*]/g, ''));
// O rótulo que abre um item de lista também vem em negrito, mas não é seção citada.
const negritos = (trecho) => [...trecho.replace(/^(?:[-*]|\d+\.) \*\*[^*]+\*\*/, '').matchAll(/\*\*([^*]+)\*\*/g)].map(([, nome]) => nome.replace(/`/g, ''));

// Os arquivos do caminho da issue 298. No Loop, o agente principal lê os quatro de POR_SECAO por seção: inteiros, só o Solo e os agentes.
const SKILLS = join(ODIN, 'skills'), dev = (...nomes) => nomes.map((n) => `dev-loop/references/${n}.md`);
const POR_SECAO = dev('qualidade-e-ponytail', 'quality-contract', 'escada-ponytail', 'portao-tdd');
const DA_ENTREGAR = ['entregar/SKILL.md', 'descobrir/references/contrato-de-conversa.md', ...['commit-e-pr', 'continuidade-e-retomada', 'defaults', 'entrada-da-entrega',
  'fonte-de-tarefas', 'implementacao-e-validacao', 'planejamento-da-spec'].map((n) => `entregar/references/${n}.md`)];
const DO_PLANEJAMENTO = dev('spec-template', 'quality-contract', 'autoria-de-codigo', 'escada-ponytail');
const DO_LOOP = ['dev-loop/SKILL.md', ...dev('entrada-e-plano-de-custo', 'principios-e-continuidade', 'qualidade-e-ponytail', 'ensaio-do-portao', 'portao-tdd',
  'validacao-e-mutacao', 'invocar-harness', 'desfechos')];
const AVULSA = [...DA_ENTREGAR, ...DO_PLANEJAMENTO, ...DO_LOOP];

test('nenhum parágrafo de instrução do odin passa de 2.000 caracteres', () => {
  for (const raiz of [ODIN, CODEX]) {
    const docs = instrucoes(raiz);
    assert.ok(docs.length > 20, `${raiz}: só ${docs.length} arquivos de instrução`);
    const longos = docs.flatMap((rel) => paragrafos(ler(join(raiz, rel)))
      .filter((p) => p.length > 2000).map((p) => `${rel}: ${p.length} em "${p.slice(0, 60)}"`));
    assert.deepEqual(longos, [], longos.join('\n'));
  }
});

// O bloco estava em quatro arquivos, e cada cópia envelhece sozinha. Uma marca por parágrafo dele.
test('as regras do inventário de qualidade ficam num arquivo só', () => {
  for (const [raiz, skills] of [[ODIN, 'skills'], [CODEX, 'shared/skills']]) {
    for (const marca of ['Pendência exata regular', 'Arquivos alheios marcados', 'lote NUL', 'targetBase64']) {
      const onde = instrucoes(raiz).filter((rel) => ler(join(raiz, rel)).replace(/\s+/g, ' ').includes(marca));
      assert.deepEqual(onde, [join(skills, 'dev-loop/references/quality-contract.md')], marca);
    }
  }
});

// Cópia literal é a que diverge sem ninguém notar: a retomada da entregar chegou a ter duas listas. A contagem é a de
// hoje, quase tudo aviso que cada arquivo repete porque é lido sozinho. É exata: com folga, a cópia que sai abre vaga.
test('frase longa de instrução não ganha cópia nova em outro arquivo', () => {
  for (const [raiz, esperadas] of [[ODIN, 11], [CODEX, 22]]) {
    const casas = new Map();
    for (const rel of instrucoes(raiz)) {
      const corpo = ler(join(raiz, rel)).replace(/^---\n[\s\S]*?\n---\n/, '');
      for (const frase of paragrafos(corpo).flatMap((p) => p.split(/(?<=[.:;!?])\s+(?=[^a-záéíóúâêôãõç])/))) {
        if (frase.length >= 120) casas.set(frase, (casas.get(frase) ?? new Set()).add(rel));
      }
    }
    const copias = [...casas].filter(([, onde]) => onde.size > 1);
    const lista = copias.map(([frase, onde]) => `${[...onde].join(' | ')}\n    ${frase.slice(0, 90)}`).join('\n');
    assert.equal(copias.length, esperadas, `${raiz}: ${copias.length} frases em mais de um arquivo, esperadas ${esperadas}. `
      + `Cópia nova sai do texto. Cópia que saiu, ou frase repetida que foi partida, muda o número aqui.\n${lista}`);
  }
});

// Decisão do dono em 2026-12-23: ensaio obrigatório em toda SPEC nova ou alterada. O contrato dizia isso, e a entrada
// nativa do Codex dizia "considere, em migração ou refatoração". A frase sai do arquivo do ensaio: mudou só um, reprova.
test('a regra do ensaio do portão é a mesma em todo lugar que a cita', () => {
  const regra = plano(ler(join(ODIN, 'skills/dev-loop/references/ensaio-do-portao.md'))).match(/\*\*O ensaio do portão[^*]*\*\*[^`]*`ensaiado`\./)?.[0];
  assert.match(regra ?? '', /obrigatório em toda SPEC nova ou alterada.*antes do primeiro run real/, 'o arquivo do ensaio perdeu a regra');
  const citam = {
    [ODIN]: ['dev-loop/SKILL.md', 'dev-loop/references/ensaio-do-portao.md', 'entregar/SKILL.md', 'entregar/references/implementacao-e-validacao.md'],
    [CODEX]: ['dev-loop/SKILL.md', 'dev-loop/references/args.md', 'entregar/SKILL.md'],
  };
  for (const [raiz, arquivos] of Object.entries(citam)) {
    for (const rel of arquivos) assert.equal(plano(ler(join(raiz, 'skills', rel))).split(regra).length, 2, `${raiz}: ${rel} sem a regra, ou com ela repetida`);
    // Redação própria em qualquer outro arquivo é a segunda versão da regra, e a que afrouxa costuma nascer assim: "eventual ensaio",
    // na conta de custo, ficou para trás. Olha a frase que cita o ensaio e a seguinte.
    const propria = instrucoes(raiz).flatMap((rel) => paragrafos(ler(join(raiz, rel)).replace(/^> ?/gm, '')).map((p) => p.replace(regra, '').split(/(?<=[.:;!?])\s+/))
      .flatMap((frases) => frases.filter((f, i) => /\bensaio\b(?!-do-portao)/i.test(f) && /SPEC nova|considere|opcional|eventual|dispens|pul[ae]r?\b|quando couber|se for executá-lo|se previsto|recomend/i.test(`${f} ${frases[i + 1] ?? ''}`)))
      .map((f) => `${rel}: ${f.slice(0, 120)}`));
    assert.deepEqual(propria, [], propria.join('\n'));
  }
});

// O Log recebe entrada desde o Step 0.5, e `/odin:spec` acaba no Step 4. A proibição de gravar segredo estava só no
// arquivo dos Steps 7 e 8, que esse caminho nunca abre.
test('as regras de toda entrada do Log estão no arquivo que a entregar manda ler no início', () => {
  for (const nucleo of [join(ODIN, 'skills/entregar/SKILL.md'), join(CODEX, 'shared/skills/entregar/CONTRATO.md')]) {
    const inicio = ler(nucleo).match(/^\| Início[^|]*\| `([^`]+)` \|$/m)?.[1];
    assert.ok(inicio, `${nucleo}: a tabela não diz o que ler no início`);
    const regras = (ler(join(dirname(nucleo), inicio)).split('\n## Regras do Log de execução\n')[1] ?? '').split('\n## ')[0].replace(/\s+/g, ' ');
    // Alcance e proibição entram até o ponto final: "só nos Steps 7 e 8" ou "sem mascarar" já seriam outra regra.
    for (const regra of [/^ ?Valem para qualquer entrada, desde o Step 0\.5:/, /Toda entrada referencia o step/, /`\[Step N\] \[pendente\]/, /`\[Step N\] \[autorização\]/,
      /nunca dump de log nem diff/, /\*\*NUNCA\*\* (?:\S+ )?credenciais, tokens, API keys ou PII\.(?: -| ?$)/, /não introduz informação nova/]) {
      assert.match(regras, regra, inicio);
    }
    assert.match(ler(join(dirname(nucleo), 'references/planejamento-da-spec.md')), /^- `## Log de execução`.*\(continuidade-e-retomada\.md#regras-do-log-de-execução\)/m);
    assert.match(ler(nucleo), /^- ❌ [^.]*nem gravar (?:credencial ou dado pessoal|dado pessoal ou credencial) no Log$/m, `${nucleo}: a proibição não volta depois de compactar`);
  }
});

// Depois de resumir a conversa, o Claude Code devolve só os primeiros 5.000 tokens da skill: uns 12.000 bytes na
// medida deste repositório. No fim do arquivo fica o que é consulta: a lista de fontes e o desenho do fluxo.
test('descobrir: regra, proibição e pedido de autorização acabam antes dos 12.000 bytes', () => {
  for (const arquivo of [join(ODIN, 'skills/descobrir/SKILL.md'), join(CODEX, 'shared/skills/descobrir/CONTRATO.md')]) {
    const texto = ler(arquivo), corte = texto.indexOf('\n## Onde olhar no DISCOVER\n');
    assert.ok(corte > 0, `${arquivo}: sem a seção de consulta no fim`);
    const antes = texto.slice(0, corte), regras = Buffer.byteLength(antes);
    assert.ok(regras <= 12_000, `${arquivo}: a última regra acaba em ${regras} bytes`);
    for (const secao of ['NUNCA fazer', 'Protocolo de transição (OBRIGATÓRIO)', 'Entregável: descobertas.md', 'GATE 1 (DISCOVER→DEFINE)']) {
      assert.ok(antes.includes(`\n## ${secao}\n`), `${arquivo}: "${secao}" fora do começo`);
    }
    // Depois do corte só cabem a lista de fontes e o desenho. O que sobrar é regra que não volta, seja qual for a redação.
    const lista = texto.slice(corte).replace(/\n## [^\n]*O mapa: double diamond\n\n```\w*\n(?:(?!```)[\s\S])+\n```\n$/, '');
    const sobra = lista.replace('\n## Onde olhar no DISCOVER\n', '').replace(/^- \*\*(?:[^*\n]+\(§\d+\)|Perguntas ao arquiteto):\*\*[^\n]+\n(?: {2}\S[^\n]*\n)*/gm, '').trim();
    assert.equal(sobra, '', `${arquivo}: depois da lista de fontes e do desenho sobrou "${sobra.slice(0, 160)}"`);
    const ordem = (lista.match(/(?:^|[.:;!?*] *)(?:nunca|não|só|pare|peça|espere)(?!\p{L}).{0,60}|obrigat.{0,40}/imu) ?? lista.match(/❌|NUNCA|\bOK\b/))?.[0];
    assert.equal(ordem, undefined, `${arquivo}: ordem dentro da lista de fontes: "${ordem}"`);
  }
});

// A tabela pode estar certa e a frase do passo mandar abrir o arquivo inteiro. Era assim na v9.0.0, e voltaria sem erro nenhum.
test('no Loop, nenhum texto manda abrir inteiro um arquivo que se lê por seção', () => {
  const tabelas = [...tabelaDeLeitura(SKILLS, 'dev-loop'), ...referenciasDaEntregar(SKILLS)].filter((l) => POR_SECAO.includes(l.arquivo));
  for (const l of tabelas) assert.ok(l.secoes.length, `${l.arquivo}: a tabela manda ler inteiro`);
  const mandaAbrir = (frase, a) => new RegExp(`(?:carreg\\p{L}+|leia|ler|abra|abrir|consult\\p{L}+)(?!\\p{L})[^.;]*[\`(][^\`)#]*${basename(a)}[\`)]`, 'iu').test(frase);
  // Escapam a frase que dá em negrito uma seção daquele arquivo e a que fala só do Solo.
  const porSecao = (frase, a) => !/\binteir/i.test(frase) && negritos(frase).some((nome) => titulos(join(SKILLS, a)).some((titulo) => titulo.includes(nome)));
  const soDoSolo = (frase) => /\bSolo\b/.test(frase) && !/\bLoop\b/.test(frase);
  const inteiras = AVULSA.flatMap((rel) => paragrafos(ler(join(SKILLS, rel))).flatMap((p) => p.split(/(?<=[.;])\s+/)).flatMap((frase) => POR_SECAO
    .filter((a) => mandaAbrir(frase, a) && !porSecao(frase, a) && !soDoSolo(frase)).map((a) => `${rel}: ${basename(a)} sem a seção em "${frase.slice(0, 160)}"`)));
  assert.deepEqual(inteiras, [], inteiras.join('\n'));
  // O topo do arquivo é a última ordem lida antes de decidir quanto abrir. Na abertura da tabela, o Solo inteiro é decisão do dono.
  for (const a of POR_SECAO) {
    assert.match(plano(ler(join(SKILLS, a)).split('\n## ')[0]), /(?:leia|lê) só (?:as seções|a seção) (?:que a tabela \*\*Leitura por fase\*\* d[ao] `[^`]+` indica|P1 a P18, ao planejar)/i, `${a}: o topo não manda ler por seção`);
  }
  const abertura = plano(ler(join(SKILLS, 'dev-loop/SKILL.md')).split('\n## Leitura por fase\n')[1].split('\n| ')[0]);
  assert.match(abertura, / Quando a linha dá seções em negrito, leia só elas: no Loop, [^.]+\. No Solo e no fallback sequencial, leia esses arquivos inteiros\.$/);
});

// Lido por seção, o arquivo perde em silêncio a que ninguém cita. Foi o que houve com a de refatoração de legado, que diz o que a SPEC registra.
test('toda seção do contrato de qualidade tem quem a leia no Loop, e a que vale para a SPEC, também na entregar', () => {
  const contrato = 'dev-loop/references/quality-contract.md', secoes = titulos(join(SKILLS, contrato), '2');
  // Uma é do Solo, que lê o arquivo inteiro. A outra repete para os agentes a **Recoleta de evidência** da qualidade-e-ponytail.md.
  const foraDoLoop = ['Revisão independente no Solo', 'Recoleta de evidência com falha de formato'], foraDaSpec = [...foraDoLoop, 'Execução e auditoria'];
  const citadas = (linhas) => linhas.filter((l) => l.arquivo === contrato).flatMap((l) => l.secoes);
  const passo = paragrafos(ler(join(SKILLS, 'entregar/references/planejamento-da-spec.md'))).find((p) => /^- \*\*Contrato de qualidade de software/.test(p)) ?? '';
  for (const [onde, lidas, fora] of [
    ['tabela da dev-loop', citadas(tabelaDeLeitura(SKILLS, 'dev-loop')), foraDoLoop],
    ['tabela da entregar', citadas(referenciasDaEntregar(SKILLS)), foraDaSpec],
    ['Step 4 da entregar', negritos(passo), foraDaSpec],
  ]) {
    assert.deepEqual(secoes.filter((s) => !fora.includes(s) && !lidas.includes(s)), [], `${onde}: seção sem quem a leia`);
    assert.deepEqual(fora.filter((s) => !secoes.includes(s)), [], 'exceção que não existe mais');
  }
});

// No Codex quem responde ao bridge é o próprio agente, com o que a skill nativa manda ler. Seção que muda de nome ou de arquivo some da leitura dele.
test('no Codex, seção citada em negrito existe num arquivo ligado', () => {
  // Negrito que é ênfase, ou nome de coluna e de seção da SPEC.
  const enfase = ['O ensaio do portão é obrigatório em toda SPEC nova ou alterada.', 'revisão independente pendente', 'mesmo id', 'antes', 'fora de resultado',
    'Arquivos/área', 'Testes existentes que esta entrega altera'];
  const soltas = readdirSync(join(CODEX, 'skills'), { recursive: true }).filter((rel) => rel.endsWith('.md')).flatMap((rel) => {
    const arquivo = join(CODEX, 'skills', rel), texto = ler(arquivo);
    const ligados = [arquivo, ...[...texto.matchAll(/\]\(([^)#\s:]+\.md)/g)].map(([, link]) => resolve(dirname(arquivo), link))].flatMap((a) => titulos(a));
    return paragrafos(texto.replace(/^---\n[\s\S]*?\n---\n/, '')).flatMap(negritos)
      .filter((nome) => !enfase.includes(nome) && !ligados.some((titulo) => titulo.includes(nome))).map((nome) => `${rel}: ${nome}`);
  });
  assert.deepEqual(soltas, [], `negrito que não é seção de nenhum arquivo ligado:\n${soltas.join('\n')}`);
});

test('no Codex, as entradas mandam ler toda a qualidade e, do portão, só as duas seções de sempre', () => {
  const dominio = (nome) => join(CODEX, 'shared/skills/dev-loop/references', nome), nativo = (rel) => ler(join(CODEX, 'skills/dev-loop', rel));
  // Vale a frase que traz o link, porque é ela que manda ler: citar a seção mais abaixo não a põe na leitura.
  const mandaLer = (rel, arquivo) => {
    const frases = plano(nativo(rel)).split(/(?<=\.)\s+/), i = frases.findIndex((f) => f.includes(`/${arquivo})`));
    return { secoes: negritos(frases[i]).filter((nome) => titulos(dominio(arquivo)).some((titulo) => titulo.includes(nome))), frase: `${frases[i]} ${frases[i + 1]}` };
  };
  const validacao = 'references/validacao-e-revisao-no-bridge.md';
  for (const rel of ['SKILL.md', validacao]) {
    const { secoes } = mandaLer(rel, 'qualidade-e-ponytail.md');
    assert.deepEqual(titulos(dominio('qualidade-e-ponytail.md'), '2').filter((titulo) => !secoes.some((nome) => titulo.includes(nome))), [], `${rel}: seção da qualidade-e-ponytail.md sem quem a leia`);
  }
  // Quando a regra muda de seção, a citação antiga continua apontando para uma que existe. Esta já ficou para trás uma vez.
  const citada = nativo(validacao).match(/na segunda falha estão em \*\*([^*]+)\*\*/)?.[1];
  assert.match(ler(dominio('qualidade-e-ponytail.md')).split('\n## ').find((secao) => secao.startsWith(citada)) ?? '', /\n- Na segunda falha /, `a regra da segunda falha não está em "${citada}"`);
  // Quase todo o arquivo do portão só serve num bloqueio: pedir tudo de saída numa das entradas desfaz a leitura por seção.
  for (const rel of ['SKILL.md', 'references/portao-no-bridge.md']) {
    const { secoes, frase } = mandaLer(rel, 'portao-tdd.md');
    assert.deepEqual(secoes, ['Tipos de teste', 'Comando de cada teste'], rel);
    assert.match(frase, /[Nn]um bloqueio[^.]* só a seção do motivo/, `${rel}: as outras seções do portão são só pelo motivo`);
  }
});

test('no Codex, cada arquivo nativo da dev-loop é mandado ler pela skill e tem fase na execução', () => {
  const pasta = join(CODEX, 'skills/dev-loop/references'), skill = ler(join(CODEX, 'skills/dev-loop/SKILL.md'));
  const fases = ler(join(pasta, 'execucao.md')).split('\n## Leitura por fase\n')[1].split('\n## ')[0];
  for (const nome of readdirSync(pasta)) {
    assert.ok(skill.includes(`](references/${nome})`), `a skill nativa não manda ler ${nome}`);
    assert.ok(nome === 'execucao.md' || fases.includes(`](${nome})`), `${nome} sem fase na execução nativa`);
  }
});

// Sem teto, cada regra nova engorda o que o agente lê antes de trabalhar, e a leitura adianta a compactação que a apaga.
// O caminho é o da issue 298: 286.648 bytes na v9.0.0, sem as quatro leituras condicionais. O teto é o de hoje com uns
// 2% de folga; passou dele, corte ou mova para uma seção condicional antes de subir o número.
test('cada caminho de leitura cabe no teto', () => {
  const CONDICIONAIS = ['entregar/references/tipos-de-entrega.md', 'entregar/references/aprendizados.md', 'descobrir/references/capa-template.md',
    ...dev('protocolo-revisao-adversarial', 'recuperar-inventario', 'fallback-sequencial')];
  const tabelas = [...tabelaDeLeitura(SKILLS, 'entregar'), ...tabelaDeLeitura(SKILLS, 'dev-loop'), ...referenciasDaEntregar(SKILLS)];
  const sempre = tabelas.filter((l) => !l.condicional);
  // Arquivo novo numa tabela entra na conta, e leitura do caminho não sai dela virando linha "Se".
  assert.deepEqual([...new Set(tabelas.map((l) => l.arquivo))].filter((a) => !AVULSA.includes(a) && !CONDICIONAIS.includes(a)), [], 'arquivo nas tabelas e fora da conta');
  for (const arquivo of DO_LOOP.slice(1)) assert.ok(sempre.some((l) => l.arquivo === arquivo), `${arquivo} só aparece em linha condicional`);
  for (const [caminho, arquivos, leituras, teto] of [
    ['entrega avulsa em Loop, com as seções de bloqueio', AVULSA, tabelas, 286_648],
    ['entrega avulsa em Loop', AVULSA, sempre, 225_000],
    ['dev-loop direto', [...DO_LOOP, ...DO_PLANEJAMENTO, 'descobrir/references/contrato-de-conversa.md'], sempre, 114_500],
    ['entrega avulsa em Solo', [...DA_ENTREGAR, ...DO_PLANEJAMENTO, 'entregar/references/convencoes-formatacao.md'], [], 173_000],
  ]) {
    const lidos = bytesLidos(SKILLS, arquivos, leituras), total = Object.values(lidos).reduce((a, b) => a + b, 0);
    assert.ok(total < teto, `${caminho}: ${total} bytes, teto ${teto}\n${Object.entries(lidos).sort((a, b) => b[1] - a[1]).map(([a, b]) => `${b} ${a}`).join('\n')}`);
  }
});
