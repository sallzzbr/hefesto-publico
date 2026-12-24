#!/usr/bin/env node
// Validador determinístico de marketplace + plugins Claude Code.
// Uso: node validar.mjs [raiz-do-marketplace] [--plugin <nome>]
// Exit 0 = sem erros (avisos permitidos); exit 1 = erros.
// Sem dependências: Node >= 16, ESM puro.

import { readFileSync, readdirSync, existsSync, statSync, lstatSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';

const SEMVER = /^\d+\.\d+\.\d+$/;
const MEDIA_DESCRIPTION = 400; // teto da faixa que a criar-skill recomenda por skill
const WIN_PATH = /(^|[^A-Za-z0-9+.-])[A-Za-z]:[\\/]/;
const UNIX_HOME = /(^|[\s"'(=`:])\/(Users|home|root)\//;

// Paths de domínio: tokens relativos que assumem estrutura do workspace consumidor.
// A extração cobre prosa, backticks e strings de harness; prefixos internos são delimitados
// por segmento para não liberar, por exemplo, docs/roteamento-clientes por coincidência parcial.
const PREFIXOS_INTERNOS_PLUGIN = /^(?:\$?\{CLAUDE_PLUGIN_ROOT\}(?:\/|$)|references(?:\/|$)|scripts(?:\/|$)|harness(?:\/|$)|skills(?:\/|$)|commands(?:\/|$)|agents(?:\/|$)|tests(?:\/|$)|evals(?:\/|$)|docs\/(?:roteamento-matrix\.md|inventario-skills\.md|roteamento\/)|plugins(?:\/|$)|\.claude-plugin(?:\/|$)|\.claude(?:\/|$)|\.venv(?:\/|$)|\.git(?:\/|$)|node_modules(?:\/|$))/;
const RAIZES_DOMINIO = new Set([
  'financas', 'marketing', 'branding', 'contexto', 'financeiro',
  'courses', 'templates', 'personas', 'diagnostics', 'transcriptions',
  'agenda', 'rascunhos', 'ideias', 'metricas', 'voz', 'posts',
]);
const SEGMENTOS_DOCS_DOMINIO = /^(?:desafios|plans|pendencias(?:\.md)?|roteamento-clientes)$/i;
const CONTEXTO_OPERACIONAL = /\b(?:leia|ler|liste|listar|busque|buscar|salve|salvar|grave|gravar|escreva|escrever|crie|criar|carregue|carregar|localize|localizar|procure|procurar|atualize|atualizar|dados vivem)\b/i;
const CLAUSULA_RESOLUCAO = {
  workspace: /CLAUDE\.md|workspace/i,
  defaults: /defaults[\s\S]{0,180}local_|local_[a-z0-9_*]+[\s\S]{0,180}defaults/i,
  cwd: /convenç[aã]o[\s\S]{0,120}cwd|descobert[ao][\s\S]{0,120}cwd/i,
  fallback: /default\s+documentado|fallback[\s\S]{0,120}default/i,
  illustrative: /ilustrativ/i,
};
const DELEGACAO_RESOLUCAO_CANONICA = /regra\s+única[\s\S]{0,600}(?:references\/[^\s`)"']*defaults\.md|capa-template\.md)/i;

function temClausulaResolucaoCompleta(texto) {
  // O marcador `> ` da citação quebra os regexes no meio de uma cláusula correta; a
  // formatação não pode decidir se o contrato foi declarado.
  const semCitacao = texto.replace(/^[ \t]*>[ \t]?/gm, '');
  const cadeiaCompleta = Object.values(CLAUSULA_RESOLUCAO).every((re) => re.test(semCitacao));
  const delegacaoCanonica = DELEGACAO_RESOLUCAO_CANONICA.test(semCitacao)
    && CLAUSULA_RESOLUCAO.illustrative.test(semCitacao);
  return cadeiaCompleta || delegacaoCanonica;
}

function pathsDeDominio(texto) {
  const achados = new Set();
  const semUrls = texto.replace(/https?:\/\/[^\s"'`)]+/g, '');
  const re = /(?:\$\{CLAUDE_PLUGIN_ROOT\}\/|\.\.?\/)?[A-Za-z0-9_.à-úÀ-Ú<>*{}-]+(?:\/[A-Za-z0-9_.à-úÀ-Ú<>*{}-]+)+\/?/g;
  let m;
  while ((m = re.exec(semUrls)) !== null) {
    const token = m[0].replace(/[.,;:]+$/, '');
    if (token.startsWith('../')) continue;
    const puro = token.replace(/^\.\//, '');
    if (/^\{DIR\.[^}]+\}\//i.test(puro)) continue;
    if (/^[a-z0-9-]+\/SKILL\.md$/i.test(puro)) continue;
    if (PREFIXOS_INTERNOS_PLUGIN.test(puro)) continue;
    const niveis = puro.split('/').filter(Boolean);
    if (niveis.length < 2) continue;
    const raiz = niveis[0].toLocaleLowerCase('pt-BR');
    const ultimo = niveis[niveis.length - 1] || '';
    const raizConhecida = RAIZES_DOMINIO.has(raiz)
      || (raiz === 'docs' && SEGMENTOS_DOCS_DOMINIO.test(niveis[1] || ''));
    const inicioLinha = semUrls.lastIndexOf('\n', m.index) + 1;
    const fimLinhaEncontrado = semUrls.indexOf('\n', m.index);
    const fimLinha = fimLinhaEncontrado === -1 ? semUrls.length : fimLinhaEncontrado;
    const linha = semUrls.slice(inicioLinha, fimLinha);
    const terminaEmBarra = puro.endsWith('/');
    const terminaEmArquivo = /\.[A-Za-z0-9]{1,8}$/.test(ultimo);
    const operacional = CONTEXTO_OPERACIONAL.test(linha);
    if (raizConhecida && !(terminaEmBarra || terminaEmArquivo || operacional)) continue;
    if (!raizConhecida && !((terminaEmBarra || terminaEmArquivo) && operacional)) continue;

    achados.add(token);
  }
  return [...achados];
}
const TEXT_EXTS = new Set(['.md', '.mjs', '.js', '.json', '.py', '.sh', '.txt', '.yml', '.yaml']);

const erros = [];
const avisos = [];
const erro = (arquivo, msg) => erros.push(`ERRO  ${arquivo}: ${msg}`);
const aviso = (arquivo, msg) => avisos.push(`AVISO ${arquivo}: ${msg}`);

// --- args ---------------------------------------------------------------
let raizArg = null;
let soPlugin = null;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--plugin' || argv[i].startsWith('--plugin=')) {
    soPlugin = argv[i] === '--plugin' ? argv[++i] : argv[i].slice('--plugin='.length);
    if (!soPlugin || soPlugin.startsWith('--')) {
      console.error('ERRO: --plugin requer um nome (uso: validar.mjs [raiz] [--plugin <nome>])');
      process.exit(1);
    }
  } else if (!argv[i].startsWith('--') && !raizArg) raizArg = argv[i];
  else { console.error('ERRO: argumento desconhecido ou raiz duplicada: ' + argv[i]); process.exit(1); }
}

// --- localizar raiz do marketplace ---------------------------------------
function acharRaiz(inicio) {
  let dir = resolve(inicio);
  for (;;) {
    if (existsSync(join(dir, '.claude-plugin', 'marketplace.json'))) return dir;
    const pai = dirname(dir);
    if (pai === dir) return null;
    dir = pai;
  }
}

const raiz = acharRaiz(raizArg ?? process.cwd());
if (!raiz) {
  console.error('ERRO: nenhum .claude-plugin/marketplace.json encontrado a partir de ' + (raizArg ?? process.cwd()));
  process.exit(1);
}
const rel = (p) => relative(raiz, p) || '.';
const SELF = resolve(process.argv[1] ?? '');

// --- helpers -------------------------------------------------------------
function lerJson(caminho) {
  if (!existsSync(caminho)) { erro(rel(caminho), 'arquivo não existe'); return null; }
  try {
    const valor = JSON.parse(readFileSync(caminho, 'utf8'));
    if (valor !== null && typeof valor === 'object' && !Array.isArray(valor)) return valor;
    erro(rel(caminho), 'o conteúdo precisa ser um objeto JSON');
  } catch (e) {
    erro(rel(caminho), 'JSON inválido — ' + e.message);
  }
  return null;
}

// Aspa sem par quebra o YAML e o Claude Code descarta o frontmatter inteiro: a skill perde a
// description, o agente perde model e disallowedTools. Confere só as aspas, não o resto do YAML:
// tira os blocos de texto (> e |), tira os valores citados que fecham e procura aspa no que sobrou.
const CHAVE_CITADA = String.raw`(?:"[^"\n]*"|'[^'\n]*')[ \t]*:(?:\s|$)`;
// Antes, dois ajustes: o campo que abre um item de lista perde o traço e fica na coluna dos irmãos,
// e o valor citado que começa na linha de baixo sobe para a linha do campo.
const ITEM_COM_CAMPO = new RegExp(String.raw`^([ \t]*)-( +)(?=- |[\w.-]+:|${CHAVE_CITADA})`, 'gm');
const VALOR_ABAIXO = new RegExp(String.raw`^([ \t]*[\w.-]+:)[ \t]*\n[ \t]+(?=["'])(?!${CHAVE_CITADA})`, 'gm');
const BLOCO_DE_TEXTO = /^([ \t]*)((?:- +)*(?:(?:[^\s"':]+|"[^"\n]*"|'[^'\n]*'):[ \t]+|- +)[|>])[-+\d]*[ \t]*(?:#.*)?$(?:\n(?:\1[ \t]+.*|[ \t]*)$)*/gm;
// O valor que fecha e continua numa linha mais recuada não sai: para o YAML é texto depois do fecho.
const VALOR_CITADO = /^(?!["'])(([ \t]*)(?:- +)*(?:[\w.-]+:[ \t]+)?)(?:"(?:[^"\\\n]|\\(?:[\s0abefnrtvLNP_"/\\]|x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8})|\n(?=\s))*"|'(?:[^'\n]|''|\n(?=\s))*')[ \t]*(?:[ \t]#.*)?$(?!\n\2[ \t]+[^\s#\]},])/gm;
const ASPA_ABERTA = new RegExp(String.raw`^(?:(?!${CHAVE_CITADA})|[ \t]*(?:- +)*(?:- +|[\w.-]+:[ \t]+)(?:[|>][-+\d]*)?)["']`, 'm');
// Em lista entre colchetes e mapa entre chaves pode vir vírgula depois do par, então só vale a aspa que não fechou.
const MAPA_OU_LISTA = /^[\w.-]+:\s*[[{]|[[{][ \t]*$/m;
const SIMPLES_FECHADA = /(^|[\s,[({=:])'(?:[^'\n]|''|\n(?=\s))*'(?=$|[\s,\])}:])/gm;
// A mesma aspa simples sem fecho, abrindo um item no meio da linha.
const SIMPLES_NA_LISTA = /^[ \t]*(?:- +)*[\w.-]+:\s*[[{](?:[^\]}]*[[{,:])?\s*'/m;
// Aqui a aspa que sobra fora dos parênteses vira parte do nome, e a ferramenta deixa de ser liberada ou proibida.
const FERRAMENTAS = /^(?:(?:dis)?allowed-?tools|tools):/i;
function campoComAspaSolta(bloco) {
  const resto = bloco.replace(/\r/g, '').replace(ITEM_COM_CAMPO, '$1 $2').replace(BLOCO_DE_TEXTO, '$1$2')
    .replace(VALOR_ABAIXO, '$1 ').replace(VALOR_CITADO, '$1');
  const campo = resto.split(/\n(?=[^\s#-])/).find((c) => {
    const sobra = c.replace(/'"'/g, '').replace(SIMPLES_FECHADA, '$1').replace(/\\./g, '').replace(/"[^"]*"/g, '').replace(/(^|\s)#.*/g, '');
    return ASPA_ABERTA.test(MAPA_OU_LISTA.test(c) ? sobra : c) || sobra.includes('"') || SIMPLES_NA_LISTA.test(sobra)
      || (FERRAMENTAS.test(c) && sobra.replace(/\([^)]*\)/g, '').includes("'"));
  });
  return campo?.trim().split(':')[0];
}

function frontmatter(caminho) {
  const texto = readFileSync(caminho, 'utf8');
  if (!/^---[ \t]*\r?\n/.test(texto)) return { ok: false, motivo: 'sem frontmatter (arquivo não começa com ---)' };
  // o fecho precisa ser uma linha contendo só "---" (evita aceitar "---qualquer-coisa")
  const fecho = texto.slice(3).match(/\r?\n---[ \t]*(\r?\n|$)/);
  if (!fecho) return { ok: false, motivo: 'frontmatter não fechado (falta linha com apenas ---)' };
  const bloco = texto.slice(3, 3 + fecho.index);
  const solta = campoComAspaSolta(bloco);
  if (solta) return { ok: false, aspas: true, motivo: `aspas sem par ou com escape inválido em "${solta}" — o Claude Code pode descartar o frontmatter inteiro; feche o par ou, se a aspa é do texto, ponha o valor todo entre aspas simples, com cada apóstrofo dobrado ('')` };
  // YAML exige espaço depois dos dois-pontos: "description:valor" não é o campo description
  const m = bloco.match(/^description:(?:[ \t]+(.*))?$/m);
  if (!m) return { ok: false, motivo: 'frontmatter sem campo description' };
  let desc = (m[1] ?? '').trim();
  // valor iniciando em "#" é comentário YAML, não conteúdo (description: # TODO)
  if (desc.startsWith('#')) desc = '';
  // scalars multilinha (>, |, variantes): coleta só as linhas indentadas CONTÍGUAS;
  // para na primeira linha não-indentada pra não capturar o valor da chave seguinte
  if (['', '>', '|', '>-', '|-', '>+', '|+'].includes(desc)) {
    const continuacao = [];
    for (const linha of bloco.slice(m.index + m[0].length).split('\n').slice(1)) {
      if (/^[ \t]+\S/.test(linha)) continuacao.push(linha.trim());
      else break;
    }
    desc = continuacao.join(' ');
  }
  if (/^["']/.test(desc)) desc = desc.replace(/^["']|["']$/g, '');
  if (!desc) return { ok: false, motivo: 'description vazia (valor ausente, só comentário ou scalar multilinha sem conteúdo)' };
  const nome = bloco.match(/^name:(?:[ \t]+(.*))?$/m);
  const name = nome ? (nome[1] ?? '').replace(/[ \t]+#.*$/, '').trim().replace(/^["']|["']$/g, '') : undefined;
  return { ok: true, description: desc, name, foraDaLista: /^disable-model-invocation:[ \t]+true\b/m.test(bloco) };
}

function arquivosTextoRecursivos(dir) {
  const achados = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    const st = lstatSync(caminho);
    if (st.isSymbolicLink()) { aviso(rel(caminho), 'symlink ignorado na validação'); continue; }
    if (st.isDirectory()) {
      if (nome === 'tests') continue;
      achados.push(...arquivosTextoRecursivos(caminho));
    }
    else {
      if (resolve(caminho) === SELF) continue;
      const idx = nome.lastIndexOf('.');
      const ext = idx >= 0 ? nome.slice(idx).toLowerCase() : '';
      if (TEXT_EXTS.has(ext)) achados.push(caminho);
    }
  }
  return achados;
}

function extrairInventarioDeLinha(arquivo, texto, regex, rotulo, marca) {
  const formato = `escreva numa linha só, com todos os plugins: publica os plugins ${marca}nome${marca} (resumo), ${marca}outro${marca} (resumo)`;
  const linhas = texto.split(/\r?\n/);
  // Uma frase de abertura ("este repositório publica plugins...") não esconde a do inventário, que traz os nomes marcados.
  const frase = (linha) => /publica\b.*plugins?\b/i.test(linha);
  const comNomes = linhas.findIndex((linha) => frase(linha) && linha.search(regex) !== -1);
  const idx = comNomes === -1 ? linhas.findIndex(frase) : comNomes;
  if (idx === -1) {
    convencao(rel(arquivo), `sem linha de inventário de plugins em ${rotulo} — ${formato}`);
    return null;
  }
  const nomes = [...linhas[idx].matchAll(regex)].map((m) => m[1]);
  if (!nomes.length) {
    convencao(rel(arquivo), `linha de inventário de plugins em ${rotulo} sem nomes reconhecíveis — ${formato}`);
    return null;
  }
  const unicos = [...new Set(nomes)];
  if (unicos.length !== nomes.length) {
    convencao(rel(arquivo), `linha de inventário de plugins em ${rotulo} repete nomes`);
    return null;
  }
  return { nomes: unicos, linha: idx + 1 };
}

function compararInventarioDoDoc(arquivo, texto, regex, rotulo, marca, esperados) {
  const inventario = extrairInventarioDeLinha(arquivo, texto, regex, rotulo, marca);
  if (!inventario) return;

  const faltando = esperados.filter((nome) => !inventario.nomes.includes(nome));
  const extras = inventario.nomes.filter((nome) => !esperados.includes(nome));
  if (faltando.length || extras.length) {
    const partes = [];
    if (faltando.length) partes.push(`faltando: ${faltando.join(', ')}`);
    if (extras.length) partes.push(`extras: ${extras.join(', ')}`);
    convencao(
      rel(arquivo),
      `inventário de plugins difere do marketplace.json (linha ${inventario.linha}; ${partes.join('; ')})`,
    );
  }
}

function normalizarTituloInventario(titulo) {
  return titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function tipoDeInventarioDoTitulo(titulo) {
  const normalizado = normalizarTituloInventario(titulo);
  if (/\bskills?\b/.test(normalizado)) return 'skills';
  if (/\bcommands?\b|\bcomandos?\b/.test(normalizado)) return 'commands';
  if (/\bagents?\b|\bagentes?\b/.test(normalizado)) return 'agents';
  return null;
}

function primeiraCelulaDaTabela(linha) {
  const colunas = linha.split('|');
  if (colunas.length < 3) return null;
  return colunas[1].trim();
}

function extrairNomeDaCelula(celula, tipo) {
  if (!celula) return null;
  const texto = celula.trim();
  if (tipo === 'commands') {
    const comando = texto.match(/^`?\/(?:[a-z0-9-]+:)?([a-z0-9-]+)(?:`)?(?=\s|$|[—-])/i);
    if (comando) return comando[1];
  }
  if (texto.startsWith('`')) {
    const slug = texto.match(/^`([a-z0-9-]+)`(?=\s|$|[—-])/i);
    if (slug) return slug[1];
  }
  return null;
}

function extrairInventarioDaSecao(linhas, tipo) {
  const nomes = [];
  let emBlocoDeCodigo = false;
  for (const linha of linhas) {
    const aparada = linha.trim();
    if (/^```/.test(aparada)) {
      emBlocoDeCodigo = !emBlocoDeCodigo;
      continue;
    }
    if (emBlocoDeCodigo) continue;

    if (/^\s*\|/.test(linha)) {
      const nome = extrairNomeDaCelula(primeiraCelulaDaTabela(linha), tipo);
      if (nome) nomes.push(nome);
      continue;
    }

    if (/^\s*(?:[-*+]|\d+\.)\s+/.test(linha)) {
      const conteudo = linha.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '');
      const nome = extrairNomeDaCelula(conteudo, tipo);
      if (nome) nomes.push(nome);
    }
  }
  return nomes;
}

function compararInventarioDoReadmePlugin(arquivo, texto, inventarioEsperado) {
  const linhas = texto.split(/\r?\n/);
  const headings = [];
  for (let i = 0; i < linhas.length; i++) {
    const match = linhas[i].match(/^(#{1,6})\s+(.*\S)\s*$/);
    if (!match) continue;
    headings.push({
      indice: i,
      linha: i + 1,
      nivel: match[1].length,
      titulo: match[2].trim(),
    });
  }

  const secoes = headings
    .map((heading) => {
      const tipo = tipoDeInventarioDoTitulo(heading.titulo);
      return tipo ? { ...heading, tipo } : null;
    })
    .filter(Boolean);

  const vistos = {
    skills: { presente: false, nomes: [], linhas: [] },
    commands: { presente: false, nomes: [], linhas: [] },
    agents: { presente: false, nomes: [], linhas: [] },
  };

  for (let i = 0; i < secoes.length; i++) {
    const secao = secoes[i];
    const bucket = vistos[secao.tipo];
    bucket.presente = true;

    let fim = linhas.length;
    for (const heading of headings) {
      if (heading.indice > secao.indice && heading.nivel <= secao.nivel) {
        fim = heading.indice;
        break;
      }
    }

    const nomes = extrairInventarioDaSecao(linhas.slice(secao.indice + 1, fim), secao.tipo);
    if (!nomes.length) {
      erro(rel(arquivo), `seção "${secao.titulo}" em README.md sem inventário reconhecível`);
      continue;
    }

    bucket.nomes.push(...nomes);
    bucket.linhas.push(secao.linha);
  }

  for (const tipo of ['skills', 'commands', 'agents']) {
    const esperado = inventarioEsperado[tipo];
    const bucket = vistos[tipo];
    const rotulo = tipo === 'skills' ? 'skills' : tipo === 'commands' ? 'commands' : 'agents';

    if (esperado.length && !bucket.presente) {
      erro(rel(arquivo), `sem seção de inventário de ${rotulo} em README.md`);
      continue;
    }
    if (!bucket.nomes.length) continue;

    const repetidos = bucket.nomes.filter((nome, idx) => bucket.nomes.indexOf(nome) !== idx);
    if (repetidos.length) {
      erro(rel(arquivo), `inventário de ${rotulo} em README.md repete nomes: ${[...new Set(repetidos)].join(', ')}`);
      continue;
    }

    const unicos = [...new Set(bucket.nomes)];
    const faltando = esperado.filter((nome) => !unicos.includes(nome));
    const extras = unicos.filter((nome) => !esperado.includes(nome));
    if (faltando.length || extras.length) {
      const partes = [];
      if (faltando.length) partes.push(`faltando: ${faltando.join(', ')}`);
      if (extras.length) partes.push(`extras: ${extras.join(', ')}`);
      erro(
        rel(arquivo),
        `inventário de ${rotulo} em README.md difere do conteúdo em disco (linha ${bucket.linhas[0]}; ${partes.join('; ')})`,
      );
    }
  }
}

function normalizarCaminhoDoc(caminho) {
  return caminho.replace(/\\/g, '/').replace(/\/+$/, '');
}

function limparComentarioEstrutura(texto) {
  return texto.replace(/\s+#.*$/, '').trim();
}

function compararEstruturaDoReadmePlugin(arquivo, texto, dirPlugin) {
  const linhas = texto.split(/\r?\n/);
  const idxSecao = linhas.findIndex((linha) => /^##\s+Estrutura\s*$/i.test(linha.trim()));
  if (idxSecao === -1) return;

  let idxBloco = -1;
  for (let i = idxSecao + 1; i < linhas.length; i++) {
    if (/^```/.test(linhas[i].trim())) {
      idxBloco = i;
      break;
    }
    if (/^#{1,6}\s+/.test(linhas[i].trim())) break;
  }
  if (idxBloco === -1) {
    erro(rel(arquivo), 'seção "Estrutura" sem bloco de código');
    return;
  }

  let raizDoc = null;
  const stack = [];
  let viuRaiz = false;
  for (let i = idxBloco + 1; i < linhas.length; i++) {
    const linhaOriginal = linhas[i];
    const linha = linhaOriginal.trimEnd();
    if (/^```/.test(linha.trim())) break;
    if (!linha.trim()) continue;

    if (!viuRaiz) {
      const raizMatch = linha.trim().match(/^([A-Za-z0-9_.\-\/]+\/?)\s*(?:#.*)?$/);
      if (!raizMatch) {
        erro(rel(arquivo), 'bloco "Estrutura" sem raiz de plugin reconhecível');
        return;
      }
      raizDoc = normalizarCaminhoDoc(raizMatch[1]);
      viuRaiz = true;
      const esperado = normalizarCaminhoDoc(rel(dirPlugin));
      if (raizDoc !== esperado) {
        erro(rel(arquivo), `raiz da estrutura "${raizDoc}" difere do diretório real "${esperado}"`);
      }
      continue;
    }

    const branch = linha.match(/^(?<prefix>(?:│   |    )*)(?<marker>[├└]── )(?<rest>.*\S)\s*$/);
    if (!branch?.groups) {
      erro(rel(arquivo), `linha de estrutura não reconhecida: ${linha.trim()}`);
      return;
    }

    const depth = (branch.groups.prefix.match(/(?:│   |    )/g) || []).length;
    const conteudo = limparComentarioEstrutura(branch.groups.rest);
    const itemDir = conteudo.endsWith('/');
    const itemNome = normalizarCaminhoDoc(conteudo.replace(/\/+$/, ''));
    if (!itemNome) {
      erro(rel(arquivo), 'item vazio no bloco "Estrutura"');
      return;
    }

    const pais = stack.slice(0, depth);
    const caminhoRel = join(raizDoc, ...pais, itemNome);
    const caminhoAbs = resolve(raiz, caminhoRel);
    if (!existsSync(caminhoAbs)) {
      erro(rel(arquivo), `estrutura em README.md aponta para caminho inexistente: ${normalizarCaminhoDoc(caminhoRel)}`);
    } else {
      const ehDiretorio = statSync(caminhoAbs).isDirectory();
      if (itemDir && !ehDiretorio) erro(rel(arquivo), `estrutura em README.md esperava diretório, mas encontrou arquivo: ${normalizarCaminhoDoc(caminhoRel)}`);
      if (!itemDir && ehDiretorio) erro(rel(arquivo), `estrutura em README.md esperava arquivo, mas encontrou diretório: ${normalizarCaminhoDoc(caminhoRel)}`);
    }

    if (itemDir) {
      stack.length = depth;
      stack.push(itemNome);
    }
  }

  if (!viuRaiz) {
    erro(rel(arquivo), 'bloco "Estrutura" sem raiz de plugin reconhecível');
  }
}

// --- marketplace ----------------------------------------------------------
const mpCaminho = join(raiz, '.claude-plugin', 'marketplace.json');
const mp = lerJson(mpCaminho);
if (!mp) { imprimir(); process.exit(1); }
// A frase de inventário e a regra de paths de workspace são convenções do Hefesto. No marketplace de
// outra pessoa elas só avisam: o Claude Code carrega o plugin do mesmo jeito.
const convencao = mp.name === 'hefesto' ? erro : aviso;

const plugins = Array.isArray(mp.plugins) ? mp.plugins.map(p => p ?? {}) : [];
const nomesPlugins = plugins.map(p => p.name).filter(Boolean);
const listados = new Set();
for (const nome of nomesPlugins) {
  if (listados.has(nome)) erro(rel(mpCaminho), `nome de plugin duplicado: "${nome}"`);
  listados.add(nome);
}
// Plugin que o inventário de publicação (scripts/espelho-publico.json) marca como exclusivo do
// repositório de desenvolvimento não aparece nos docs: fica fora da conferência do inventário dos docs.
let internosDoEspelho = [];
try { internosDoEspelho = JSON.parse(readFileSync(join(raiz, 'scripts', 'espelho-publico.json'), 'utf8')).internos ?? []; } catch { /* sem inventário do espelho: todo plugin é público */ }
const nomesPublicos = nomesPlugins.filter((nome) => !internosDoEspelho.includes(`plugins/${nome}/`));
for (const [arquivo, regex, rotulo, marca] of [
  [join(raiz, 'README.md'), /\*\*([\w.-]+)(?<!\.(?:json|md))\*\*\s*\(/g, 'README.md', '**'],
  [join(raiz, 'AGENTS.md'), /`([\w.-]+)(?<!\.(?:json|md))`\s*\(/g, 'AGENTS.md', '`'],
]) {
  if (existsSync(arquivo)) {
    const texto = readFileSync(arquivo, 'utf8');
    compararInventarioDoDoc(arquivo, texto, regex, rotulo, marca, nomesPublicos);
  }
}

// O Claude Code instala por plugin@marketplace e recusa qualquer outro caractere nos dois lados.
const NOME_INSTALAVEL = /^[A-Za-z0-9][\w.-]*$/;
const nomeRuim = (nome) => `name "${nome}" não serve para instalar: use só letras sem acento, números, ".", "_" e "-", começando por letra ou número`;

if (!mp.name) erro(rel(mpCaminho), 'marketplace sem name');
else if (!NOME_INSTALAVEL.test(mp.name)) erro(rel(mpCaminho), nomeRuim(mp.name));
if (typeof mp.owner?.name !== 'string' || !mp.owner.name.trim()) erro(rel(mpCaminho), 'marketplace sem owner.name');
if (!mp.metadata?.version) erro(rel(mpCaminho), 'sem metadata.version');
else if (!SEMVER.test(mp.metadata.version)) erro(rel(mpCaminho), `metadata.version "${mp.metadata.version}" não é semver X.Y.Z`);
if (plugins.length === 0) erro(rel(mpCaminho), 'lista plugins[] vazia ou ausente');

const entradas = plugins.filter((p) => !soPlugin || p.name === soPlugin);
if (soPlugin && entradas.length === 0) erro(rel(mpCaminho), `plugin "${soPlugin}" não está no marketplace.json`);

// `dependencies` do plugin.json, no formato da doc do Claude Code: "nome", "nome@marketplace"
// ou { name, marketplace?, version? }. Nome sem marketplace resolve neste marketplace. O Claude
// Code instala a dependência junto e desativa o plugin quando ela falta: nome que não existe
// aqui é plugin que não carrega para quem instala. A busca usa todos os plugins do manifesto,
// não só os filtrados por --plugin.
const NOME_DEPENDENCIA = /^[^@\s]+$/;
// O marketplace só publica versões X.Y.Z. Faixas são compiladas antes de avaliar,
// inclusive ramos OR: sintaxe desconhecida nunca vira aprovação por curto-circuito.
function compilarFaixa(texto) {
  const parse = value => {
    const match = /^(?:v)?(0|[1-9]\d*|[xX*])(?:\.(0|[1-9]\d*|[xX*]))?(?:\.(0|[1-9]\d*|[xX*]))?$/.exec(value);
    if (!match) throw Error('faixa de versão inválida ou não suportada');
    const parts=match.slice(1), first=parts.findIndex(x=>x===undefined || /^[xX*]$/.test(x));
    const count=first<0?3:first;
    if(parts.slice(count).some(x=>x!==undefined && !/^[xX*]$/.test(x))) throw Error('faixa de versão inválida');
    return {v:parts.map((x,i)=>i<count?Number(x):0),count};
  };
  const cmp=(a,b)=>a[0]-b[0] || a[1]-b[1] || a[2]-b[2];
  const upper=({v,count})=>{const out=[...v];out[count-1]++;for(let i=count;i<3;i++)out[i]=0;return out;};
  if(!texto.trim()) throw Error('faixa de versão vazia');
  const branches=texto.split('||').map(branch=>{
    branch=branch.trim();if(!branch) throw Error('faixa de versão vazia');
    const hyphen=/^(\S+)\s+-\s+(\S+)$/.exec(branch);
    if(hyphen) {const lo=parse(hyphen[1]),hi=parse(hyphen[2]);return v=>(!lo.count || cmp(v,lo.v)>=0) && (!hi.count || (hi.count===3?cmp(v,hi.v)<=0:cmp(v,upper(hi))<0));}
    const predicates=branch.replace(/([<>]=?|[=~^])\s+/g,'$1').split(/\s+/).map(token=>{
      const m=/^(<=|>=|<|>|=|~|\^)?(.+)$/.exec(token);if(!m) throw Error('faixa de versão inválida');
      const op=m[1]||'=',p=parse(m[2]),{v:lo,count}=p;
      if(!count) {if(!['=','~','^'].includes(op)) throw Error('comparador sem versão');return ()=>true;}
      if(op==='=') return v=>cmp(v,lo)>=0 && (count===3?cmp(v,lo)===0:cmp(v,upper(p))<0);
      if(op==='^' || op==='~') {
        let index=op==='~'?Math.min(count-1,1):lo.findIndex((n,i)=>i<count && n!==0);
        if(index<0) index=count-1;
        const hi=[...lo];hi[index]++;for(let i=index+1;i<3;i++)hi[i]=0;
        return v=>cmp(v,lo)>=0 && cmp(v,hi)<0;
      }
      if(op==='>=')return v=>cmp(v,lo)>=0;
      if(op==='<')return v=>cmp(v,lo)<0;
      if(op==='>')return v=>count===3?cmp(v,lo)>0:cmp(v,upper(p))>=0;
      return v=>count===3?cmp(v,lo)<=0:cmp(v,upper(p))<0;
    });
    return v=>predicates.every(p=>p(v));
  });
  return version=>{if(!SEMVER.test(version))return false;const v=version.split('.').map(Number);return branches.some(p=>p(v));};
}
function validarDependencias(arquivo, deps) {
  if (!Array.isArray(deps)) {
    erro(rel(arquivo), 'dependencies deve ser lista de "nome", "nome@marketplace" ou { name, marketplace?, version? }');
    return;
  }
  const permitidos = Array.isArray(mp.allowCrossMarketplaceDependenciesOn) ? mp.allowCrossMarketplaceDependenciesOn : [];
  deps.forEach((dep, i) => {
    const doTexto = typeof dep === 'string' ? /^([^@\s]+)(?:@([^@\s]+))?$/.exec(dep) : null;
    const doObjeto = doTexto === null && dep !== null && typeof dep === 'object'
      && typeof dep.name === 'string' && NOME_DEPENDENCIA.test(dep.name)
      && (dep.marketplace === undefined || (typeof dep.marketplace === 'string' && NOME_DEPENDENCIA.test(dep.marketplace)))
      && (dep.version === undefined || typeof dep.version === 'string');
    if (!doTexto && !doObjeto) {
      erro(rel(arquivo), `entrada ${i + 1} de dependencies inválida: use "nome", "nome@marketplace" ou { name, marketplace?, version? } com valores string`);
      return;
    }
    let faixa;
    if (doObjeto && dep.version !== undefined) {
      try { faixa = compilarFaixa(dep.version); }
      catch (e) { erro(rel(arquivo), `dependência "${dep.name}": ${e.message}: ${JSON.stringify(dep.version)}`); return; }
    }
    const nome = doTexto ? doTexto[1] : dep.name;
    const alvo = (doTexto ? doTexto[2] : dep.marketplace) ?? mp.name;
    if (alvo === mp.name) {
      if (!nomesPlugins.includes(nome)) erro(rel(arquivo), `dependência "${nome}" não existe no marketplace "${mp.name}"`);
      else if (faixa) {
        const versao = plugins.find(p => p.name === nome).version;
        if (!faixa(versao)) erro(rel(arquivo), `dependência "${nome}" versão ${versao} não satisfaz faixa ${dep.version}`);
      }
    } else if (!permitidos.includes(alvo)) {
      erro(rel(arquivo), `dependência "${nome}@${alvo}" vem de outro marketplace sem "${alvo}" em allowCrossMarketplaceDependenciesOn do marketplace.json: o Claude Code não a instala e o plugin não carrega`);
    } else {
      aviso(rel(arquivo), `dependência "${nome}@${alvo}" é de outro marketplace: existência não verificada localmente`);
    }
  });
}

// --- cada plugin -----------------------------------------------------------
for (const entrada of entradas) {
  const ctx = `${rel(mpCaminho)} [${entrada.name ?? '?'}]`;
  if (!entrada.name) { erro(ctx, 'entrada sem name'); continue; }
  if (!NOME_INSTALAVEL.test(entrada.name)) erro(ctx, nomeRuim(entrada.name));
  if (typeof entrada.source !== 'string' || !entrada.source.startsWith('./')) {
    erro(ctx, `source deve ser string relativa "./..." (atual: ${JSON.stringify(entrada.source)})`);
    continue;
  }
  if (entrada.source.split('/').includes('..')) {
    erro(ctx, `source não pode escapar da raiz do marketplace com ".." (atual: ${entrada.source})`);
    continue;
  }
  if (!entrada.description) aviso(ctx, 'entrada sem description');
  if (!entrada.category) aviso(ctx, 'entrada sem category');
  if (!Array.isArray(entrada.tags) || entrada.tags.length === 0) aviso(ctx, 'entrada sem tags');
  if (!entrada.version) erro(ctx, 'entrada sem version');
  else if (!SEMVER.test(entrada.version)) erro(ctx, `version "${entrada.version}" não é semver`);

  const dirPlugin = resolve(raiz, entrada.source);
  if (!existsSync(dirPlugin)) { erro(ctx, `source aponta para diretório inexistente: ${entrada.source}`); continue; }

  const nomeDir = dirPlugin.split(/[\\/]/).pop();
  if (nomeDir !== entrada.name) aviso(ctx, `nome da entrada "${entrada.name}" difere do diretório "${nomeDir}"`);

  const pjCaminho = join(dirPlugin, '.claude-plugin', 'plugin.json');
  const pj = lerJson(pjCaminho);
  if (pj) {
    if (pj.name !== entrada.name) erro(rel(pjCaminho), `name "${pj.name}" difere da entrada do marketplace "${entrada.name}"`);
    if (!pj.version) erro(rel(pjCaminho), 'sem version');
    else if (!SEMVER.test(pj.version)) erro(rel(pjCaminho), `version "${pj.version}" não é semver`);
    else if (entrada.version && pj.version !== entrada.version) {
      erro(rel(pjCaminho), `version ${pj.version} dessincronizada do marketplace.json (${entrada.version})`);
    }
    if (!pj.description) erro(rel(pjCaminho), 'sem description');
    for (const campo of ['author', 'license']) {
      if (!pj[campo]) aviso(rel(pjCaminho), `sem ${campo}`);
    }
    if (!Array.isArray(pj.keywords) || pj.keywords.length === 0) aviso(rel(pjCaminho), 'sem keywords');
    if (!pj.homepage && !pj.repository) aviso(rel(pjCaminho), 'sem homepage nem repository');
    if (pj.dependencies !== undefined) validarDependencias(pjCaminho, pj.dependencies);
  }

  // hooks.json quebrado derruba a carga do plugin inteiro; .mcp.json quebrado sobe sem servidor nenhum.
  for (const opcional of ['hooks/hooks.json', '.mcp.json']) {
    const caminho = join(dirPlugin, opcional);
    if (existsSync(caminho)) lerJson(caminho);
  }

  const inventarioEsperado = {
    skills: existsSync(join(dirPlugin, 'skills'))
      ? readdirSync(join(dirPlugin, 'skills')).filter((nome) => statSync(join(dirPlugin, 'skills', nome)).isDirectory())
      : [],
    commands: existsSync(join(dirPlugin, 'commands'))
      ? readdirSync(join(dirPlugin, 'commands'))
          .filter((nome) => nome.endsWith('.md') && nome !== 'README.md')
          .map((nome) => nome.replace(/\.md$/i, ''))
      : [],
    agents: existsSync(join(dirPlugin, 'agents'))
      ? readdirSync(join(dirPlugin, 'agents'))
          .filter((nome) => nome.endsWith('.md') && nome !== 'README.md')
          .map((nome) => nome.replace(/\.md$/i, ''))
      : [],
  };

  const readmeCaminho = join(dirPlugin, 'README.md');
  if (existsSync(readmeCaminho)) {
    const textoReadme = readFileSync(readmeCaminho, 'utf8');
    compararInventarioDoReadmePlugin(readmeCaminho, textoReadme, inventarioEsperado);
    compararEstruturaDoReadmePlugin(readmeCaminho, textoReadme, dirPlugin);
  }

  // skills/
  const dirSkills = join(dirPlugin, 'skills');
  if (existsSync(dirSkills)) {
    const tamanhos = [];
    for (const nome of readdirSync(dirSkills)) {
      const dirSkill = join(dirSkills, nome);
      if (!statSync(dirSkill).isDirectory()) { aviso(rel(dirSkill), 'arquivo solto em skills/ — skills são diretórios com SKILL.md'); continue; }
      const skillMd = join(dirSkill, 'SKILL.md');
      if (!existsSync(skillMd)) { erro(rel(dirSkill), 'diretório de skill sem SKILL.md'); continue; }
      const fm = frontmatter(skillMd);
      if (fm.ok && fm.name === undefined) erro(rel(skillMd), 'frontmatter sem campo name');
      if (fm.ok && fm.name !== undefined && (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fm.name) || fm.name !== nome || fm.name.length > 64)) {
        erro(rel(skillMd), 'name deve ser kebab-case, ter até 64 caracteres e coincidir com o diretório da skill');
      }
      if (fm.ok && !fm.foraDaLista) tamanhos.push(fm.description.length);
      if (!fm.ok) erro(rel(skillMd), fm.motivo);
      else if (fm.description.length > 1024) erro(rel(skillMd), `description com ${fm.description.length} chars (máx 1024)`);
      else if (fm.description.length < 60) aviso(rel(skillMd), `description curta (${fm.description.length} chars) — provavelmente sem gatilhos suficientes`);
    }
    // A lista de skills do Claude Code tem espaço fixo para todos os plugins; ao estourar, ele apaga descrições.
    const soma = tamanhos.reduce((total, n) => total + n, 0);
    if (soma > MEDIA_DESCRIPTION * tamanhos.length) {
      aviso(rel(dirSkills), `descriptions com média de ${Math.ceil(soma / tamanhos.length)} chars por skill (recomendado até ${MEDIA_DESCRIPTION}) — encurte, senão o Claude Code apaga descrições da lista`);
    }
  }

  // No Claude Code o comando vence a skill de mesmo nome: o modelo recebe o texto dele, nunca o SKILL.md.
  for (const nome of inventarioEsperado.commands.filter((n) => inventarioEsperado.skills.includes(n))) {
    erro(rel(join(dirPlugin, 'commands', `${nome}.md`)), `esconde a skill "${nome}" no Claude Code — leve para o SKILL.md o que só existe no comando e apague-o; se ele abre outro fluxo, troque o nome`);
  }

  // commands/ e agents/
  for (const sub of ['commands', 'agents']) {
    const dirSub = join(dirPlugin, sub);
    if (!existsSync(dirSub)) continue;
    for (const nome of readdirSync(dirSub).filter((n) => n.endsWith('.md'))) {
      const fm = frontmatter(join(dirSub, nome));
      if (!fm.ok) erro(rel(join(dirSub, nome)), fm.motivo);
    }
  }

  // portabilidade de paths em todos os arquivos de texto relevantes do plugin
  for (const arquivo of arquivosTextoRecursivos(dirPlugin)) {
    const texto = readFileSync(arquivo, 'utf8');
    if (WIN_PATH.test(texto)) erro(rel(arquivo), 'contém path absoluto de Windows (letra de unidade e separador)');
    if (UNIX_HOME.test(texto)) aviso(rel(arquivo), 'contém path absoluto de home Unix (raiz Users, home ou root) — confirme se é exemplo intencional');
    // O Claude Code também carrega comando e agente de subpasta. Ali pode haver nota sem frontmatter, então só as aspas contam.
    if (!/^(?:commands|agents)[\\/].+[\\/].+\.md$/.test(relative(dirPlugin, arquivo))) continue;
    const fm = frontmatter(arquivo);
    if (fm.aspas) erro(rel(arquivo), fm.motivo);
  }

  // Paths de domínio (estrutura de workspace assumida) sem cláusula completa de resolução.
  // A conformidade é por arquivo: uma referência irmã não mascara o arquivo operacional.
  if (existsSync(dirSkills)) {
    for (const nomeSkill of readdirSync(dirSkills)) {
      const dirSkill = join(dirSkills, nomeSkill);
      if (!statSync(dirSkill).isDirectory()) continue;
      // Todo arquivo de texto da skill entra: prompt hardcoded num .py/.sh do harness
      // quebra igual ao de um .md, e o scan de portabilidade acima já usa o mesmo escopo.
      for (const arquivo of arquivosTextoRecursivos(dirSkill)) {
        const texto = readFileSync(arquivo, 'utf8');
        const achados = pathsDeDominio(texto);
        if (achados.length > 0 && !temClausulaResolucaoCompleta(texto)) {
          convencao(rel(arquivo), `assume estrutura de workspace (ex.: \`${achados[0]}\`) sem cláusula de resolução completa — declare CLAUDE.md do workspace → defaults local_* → convenção descoberta no cwd → default documentado e marque paths literais como ilustrativos`);
        }
      }
    }
  }
  // README do plugin: é a vitrine lida antes de qualquer skill rodar, então path de domínio
  // aqui ensina a estrutura errada a quem acabou de instalar.
  if (existsSync(readmeCaminho)) {
    const texto = readFileSync(readmeCaminho, 'utf8');
    const achados = pathsDeDominio(texto);
    if (achados.length > 0 && !temClausulaResolucaoCompleta(texto)) {
      convencao(rel(readmeCaminho), `assume estrutura de workspace (ex.: \`${achados[0]}\`) sem cláusula de resolução completa — declare CLAUDE.md do workspace → defaults local_* → convenção descoberta no cwd → default documentado e marque paths literais como ilustrativos`);
    }
  }
  for (const sub of ['commands', 'agents']) {
    const dirSub = join(dirPlugin, sub);
    if (!existsSync(dirSub)) continue;
    for (const nome of readdirSync(dirSub).filter((n) => n.endsWith('.md'))) {
      const texto = readFileSync(join(dirSub, nome), 'utf8');
      const achados = pathsDeDominio(texto);
      if (achados.length > 0 && !temClausulaResolucaoCompleta(texto)) {
        convencao(rel(join(dirSub, nome)), `assume estrutura de workspace (ex.: \`${achados[0]}\`) sem cláusula de resolução completa — declare CLAUDE.md do workspace → defaults local_* → convenção descoberta no cwd → default documentado e marque paths literais como ilustrativos`);
      }
    }
  }
}

// --- plugins em disco fora do marketplace -----------------------------------
if (!soPlugin) {
  const dirPlugins = join(raiz, 'plugins');
  if (existsSync(dirPlugins)) {
    for (const nome of readdirSync(dirPlugins)) {
      if (statSync(join(dirPlugins, nome)).isDirectory() && !listados.has(nome)) {
        aviso(`plugins/${nome}`, 'existe em disco mas não está no marketplace.json');
      }
    }
  }
}

// --- saída -------------------------------------------------------------------
function imprimir() {
  for (const e of erros) console.log(e);
  for (const a of avisos) console.log(a);
  console.log(`\n${erros.length} erro(s), ${avisos.length} aviso(s) — marketplace: ${raiz}`);
}
imprimir();
process.exit(erros.length ? 1 : 0);
