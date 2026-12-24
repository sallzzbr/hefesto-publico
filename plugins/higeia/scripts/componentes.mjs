import { existsSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

// Regras conferidas no Claude Code 2.1.284 e no Codex CLI 0.177.4.

const juntar = linhas => linhas.join(' ').replace(/\s+/g, ' ').trim();

// `null` é campo vazio. `undefined` é lista, mapa ou texto que o YAML recusa.
function lerTexto(inicio, resto) {
  if (/^[|>](?:[-+]?[1-9]?|[1-9][-+])(?:[ \t]+#.*)?$/.test(inicio)) return juntar(resto) || null;
  const tudo = juntar([inicio, ...resto]);
  if (/^["']/.test(tudo)) {
    const duplas = tudo.match(/^"((?:[^"\\]|\\.)*)"(?: #.*)?$/)?.[1];
    if (duplas !== undefined) {
      return duplas.replace(/\\(?:x([\da-f]{2})|u([\da-f]{4})|(.))/gi, (_, x, u, c) =>
        c ? ('ntr'.includes(c) ? ' ' : c) : String.fromCharCode(parseInt(x || u, 16))) || null;
    }
    const simples = tudo.match(/^'((?:[^']|'')*)'(?: #.*)?$/)?.[1];
    return simples === undefined ? undefined : simples.replaceAll("''", "'") || null;
  }
  const linhas = [inicio, ...resto].map(l => l.replace(/(^|[ \t])#.*$/, '').trim()).filter(Boolean);
  const texto = juntar(linhas);
  if (/^(?:\[[^\]]*\]|\{[^}]*\})$|^[-?](?: |$)|^[&!]/.test(texto)) return undefined;
  if (resto.some(l => l.trim()) && linhas.some(l => /:(?:[ \t]|$)/.test(l))) return undefined;
  return texto || null;
}

// Lê os textos do primeiro nível do cabeçalho. O que não for texto volta em `naoLidos`, para o
// inventário apontar a lacuna em vez de guardar só um pedaço da descrição.
export function lerCabecalho(raw) {
  const linhas = raw.replace(/^\uFEFF/, '').split(/\r?\n/);
  const cerca = linha => /^---[ \t]*$/.test(linha);
  const fim = cerca(linhas[0]) ? linhas.findIndex((l, i) => i > 0 && cerca(l)) : -1;
  const bloco = linhas.slice(1, Math.max(fim, 1));
  const recuo = linha => linha.search(/[^ \t]/);
  const base = Math.max(recuo(bloco.find(l => l.trim()) ?? ''), 0);
  const campos = new Map(), naoLidos = new Set();
  for (let i = 0; i < bloco.length; i++) {
    const achado = bloco[i].slice(base).match(/^(?:"([^"]+)"|'([^']+)'|([\w-]+))[ \t]*:(?:[ \t]+(.*))?$/);
    if (!achado) continue;
    const chave = achado[1] ?? achado[2] ?? achado[3], inicio = (achado[4] ?? '').trim(), resto = [];
    while (i + 1 < bloco.length && (!bloco[i + 1].trim() || recuo(bloco[i + 1]) > base
      || (!inicio && /^-(?:[ \t]|$)/.test(bloco[i + 1].slice(base))))) resto.push(bloco[++i]);
    const valor = lerTexto(inicio, resto);
    campos.set(chave, valor ?? null);
    if (valor === undefined) naoLidos.add(chave);
    else naoLidos.delete(chave);
  }
  const corpo = linhas.slice(fim + 1).find(l => l.trim());
  return { campos, naoLidos, temCabecalho: fim > 0, primeiraLinha: corpo?.trim().replace(/^#+[ \t]+/, '') || null };
}

// O texto que o cliente oferece ao modelo, com o aviso do que falta ou não foi lido no arquivo.
export function descrever(tipo, runtime, emPlugin, { campos, naoLidos, primeiraLinha }) {
  const descricao = campos.get('description') ?? null, quando = campos.get('when_to_use');
  const invocavel = runtime === 'Claude' && tipo !== 'agente';
  if (naoLidos.has('description') || (invocavel && naoLidos.has('when_to_use'))) {
    return { descricao, aviso: 'descrição ou when_to_use em formato que o coletor não lê; confira no cliente' };
  }
  if (!invocavel) {
    return { descricao, aviso: descricao ? null : runtime === 'Codex' ? 'sem descrição no cabeçalho; o Codex não carrega a skill'
      : 'agente sem descrição no cabeçalho; o Claude o oferece com um texto genérico' };
  }
  // Sem descrição, o Claude usa a primeira linha do corpo. Em plugin, só faz isso se houver when_to_use.
  const soDigitado = !descricao && !quando && emPlugin;
  const inicio = descricao ?? (soDigitado ? null : primeiraLinha);
  return { descricao: [inicio, quando].filter(Boolean).join(' - ') || null, soDigitado, aviso: descricao || tipo === 'comando' ? null
    : `sem descrição no cabeçalho; o Claude ${soDigitado ? 'só abre a skill quando digitada' : 'usa a primeira linha do corpo'}` };
}

// Formato que o Claude cobra em cada campo. No plugin.json, um valor fora dele recusa o plugin inteiro.
// Na entrada do marketplace, só o valor é ignorado.
const formatoClaude = {
  name: v => v !== '', skills: v => v === '.' || v.startsWith('./'), commands: v => v.startsWith('./'), agents: v => v.startsWith('./') && v.endsWith('.md'),
};
function recusadosPeloClaude({ caminho, dados }) {
  if (!existsSync(caminho)) return [];
  const mapa = valor => valor && typeof valor === 'object' && !Array.isArray(valor);
  return Object.entries(formatoClaude).filter(([campo, aceita]) => (campo === 'name' || dados[campo] !== undefined)
    && !(campo === 'commands' && mapa(dados[campo])) && ![dados[campo]].flat().every(v => typeof v === 'string' && aceita(v))).map(([campo]) => campo);
}

// Pastas e arquivos que o cliente lê de um plugin instalado, conforme o manifesto e, no Claude, a
// entrada do marketplace. Cada fonte vem com seu arquivo de origem, citado nos avisos.
export function caminhosDoPlugin(runtime, base, { manifesto, entrada }) {
  const avisos = [], recusados = runtime === 'Claude' ? recusadosPeloClaude(manifesto) : [];
  if (recusados.length) {
    avisos.push({ caminho: manifesto.caminho, erro: `manifesto fora do formato (${recusados.join(', ')}); o Claude recusa o plugin inteiro` });
    return { skills: [], comandos: [], agentes: [], avisos };
  }
  const lista = valor => (typeof valor === 'string' ? [valor] : Array.isArray(valor) ? valor.filter(v => typeof v === 'string') : []);
  const dentro = valor => {
    const rel = relative(base, resolve(base, valor));
    return !isAbsolute(valor) && rel !== '..' && !rel.startsWith('..' + sep);
  };
  function declarados(fonte, campo) {
    const valor = fonte?.dados[campo];
    const avisar = erro => avisos.push({ caminho: fonte.caminho, erro });
    if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      avisar(`${campo} declarado como mapa; confira a lista no cliente`);
      return [];
    }
    return lista(valor).filter(v => {
      if (runtime === 'Codex' && !(v.startsWith('./') && dentro(v) && relative(base, resolve(base, v)))) {
        avisar(`${campo}: ${v} ignorado pelo Codex; o caminho precisa começar com ./ e apontar para dentro do plugin`);
      } else if (runtime === 'Claude' && !formatoClaude[campo](v)) {
        avisar(`${campo}: ${v} ignorado pelo Claude; o caminho precisa começar com ./${campo === 'agents' ? ' e terminar em .md' : ''}`);
      } else if (!dentro(v)) avisar(`${campo}: ${v} fica fora do plugin`);
      else return true;
      return false;
    }).map(v => {
      const alvo = resolve(base, v);
      if (!existsSync(alvo)) avisar(`${campo}: ${v} não existe na cópia instalada`);
      return alvo;
    });
  }
  const skills = declarados(manifesto, 'skills'), padrao = join(base, 'skills');
  if (runtime === 'Codex') return { skills: skills.length ? skills : [padrao], comandos: [], agentes: [], avisos };
  const daEntrada = declarados(entrada, 'skills');
  // Com o plugin na raiz do marketplace, a lista da entrada restringe. Nos outros casos, soma.
  const naRaiz = typeof entrada?.dados.source === 'string' && !relative('.', entrada.dados.source);
  // O SKILL.md da raiz do plugin só vale sem pasta skills e sem caminho declarado no plugin.json.
  const soRaiz = !existsSync(padrao) && !skills.length && existsSync(join(base, 'SKILL.md'));
  const somarOuTrocar = (campo, pasta) =>
    [...(manifesto.dados[campo] ? declarados(manifesto, campo) : [join(base, pasta)]), ...declarados(entrada, campo)];
  return {
    skills: naRaiz && daEntrada.length ? daEntrada : [soRaiz ? base : padrao, ...skills, ...daEntrada],
    comandos: somarOuTrocar('commands', 'commands'), agentes: somarOuTrocar('agents', 'agents'), avisos,
  };
}
