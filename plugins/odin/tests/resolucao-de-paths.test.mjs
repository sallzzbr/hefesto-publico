// Contrato: nenhum passo executável do odin pode voltar ao default literal depois de a skill
// ter resolvido o diretório. A regressão que este teste tranca: o Step 2 gravava a spec avulsa
// em `docs/plans/` enquanto a busca de retomada já varria `<dirSpecs>` — com `local_specs`
// declarado, a retomada não achava a spec e criava uma segunda entrega.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Verbos que caracterizam passo imperativo — é aqui que o literal causa dano.
const IMPERATIVO = /\b(?:grave|gravar|salve|salvar|crie|criar|criar\/abrir|varrer|varra|liste|listar|escreva|escrever|localize|localizar|procure|procurar|registre|registrar|inclua|incluir|commite|commitar)\b/i;
// Onde o literal continua legítimo: linha que o apresenta COMO default, ou comentário de exemplo.
const APRESENTA_COMO_DEFAULT = /\bdefaults?\b|ilustrativ|\/\/|legad[ao]/i;

const DEFAULTS_LITERAIS = /`?docs\/(?:desafios|plans|pendencias)/;

function arquivosMd(dir, achados = []) {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      if (nome !== 'tests') arquivosMd(caminho, achados);
    } else if (nome.endsWith('.md')) {
      achados.push(caminho);
    }
  }
  return achados;
}

test('odin never writes to or scans the literal default after resolving the directory', () => {
  const ofensores = [];

  for (const arquivo of arquivosMd(PLUGIN_DIR)) {
    const linhas = readFileSync(arquivo, 'utf8').split(/\r?\n/);
    linhas.forEach((linha, i) => {
      if (!DEFAULTS_LITERAIS.test(linha)) return;
      if (!IMPERATIVO.test(linha)) return;
      if (APRESENTA_COMO_DEFAULT.test(linha)) return;
      ofensores.push(`${relative(PLUGIN_DIR, arquivo)}:${i + 1} — ${linha.trim().slice(0, 120)}`);
    });
  }

  assert.deepEqual(
    ofensores,
    [],
    `passo imperativo usando o default literal em vez do diretório resolvido:\n${ofensores.join('\n')}`,
  );
});

// ODIN-05/CX-06: a `entregar` mandava perguntar e gravar defaults quando o arquivo faltava,
// contra o protocolo de `references/defaults.md`. Num HOME efêmero (nuvem) isso virava um
// questionário a cada sessão. Vale para as duas distribuições: a cópia Codex sai do sync, mas
// as skills nativas são escritas à mão.
test('nenhuma doc do odin manda perguntar só porque o arquivo de defaults falta', () => {
  const CODEX_DIR = resolve(PLUGIN_DIR, '..', '..', 'codex', 'plugins', 'odin');
  const ofensores = [];
  for (const raiz of [PLUGIN_DIR, CODEX_DIR]) {
    for (const arquivo of arquivosMd(raiz)) {
      if (arquivo.endsWith('CHANGELOG.md')) continue;
      readFileSync(arquivo, 'utf8').split(/\r?\n/).forEach((linha, i) => {
        if (/arquivo (ou campo )?ausente\s*→\s*perguntar/i.test(linha)) ofensores.push(`${relative(raiz, arquivo)}:${i + 1}`);
      });
    }
  }
  assert.deepEqual(ofensores, [], `defaults ausentes não são motivo de pergunta:\n${ofensores.join('\n')}`);
});

// ODIN-07: command de plugin não ganha "Base directory"; path relativo resolve contra o cwd
// do projeto consumidor, onde a reference não existe. Só `${CLAUDE_PLUGIN_ROOT}` é resolvido.
test('commands citam references do plugin por ${CLAUDE_PLUGIN_ROOT}, e o alvo existe', () => {
  const ofensores = [];
  const COMMANDS = join(PLUGIN_DIR, 'commands');
  for (const nome of readdirSync(COMMANDS).filter((n) => n.endsWith('.md'))) {
    const texto = readFileSync(join(COMMANDS, nome), 'utf8');
    for (const m of texto.matchAll(/(\$\{CLAUDE_PLUGIN_ROOT\}\/)?(skills\/[\w-]+\/references\/[\w.-]+\.md)/g)) {
      if (!m[1]) ofensores.push(`commands/${nome}: ${m[2]} sem \${CLAUDE_PLUGIN_ROOT}/`);
      else if (!statSync(join(PLUGIN_DIR, m[2]), { throwIfNoEntry: false })) ofensores.push(`commands/${nome}: ${m[2]} não existe`);
    }
  }
  assert.deepEqual(ofensores, [], ofensores.join('\n'));
});

// Issue 298, odin-33. Link com âncora errada abre o arquivo certo no topo, e quem segue o protocolo lê outra coisa.
// O check do Codex confere só o arquivo, e só nas skills nativas; aqui entram as duas distribuições e o título.
const semCercas = (texto) => texto.replace(/^(\s*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\s*\2[^\n]*$/gm, '');
const ancora = (titulo) => titulo.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s/g, '-');
const titulosDe = (arquivo) => [...semCercas(readFileSync(arquivo, 'utf8')).matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => m[1].trim());
const RAIZES_DO_ODIN = [PLUGIN_DIR, resolve(PLUGIN_DIR, '..', '..', 'codex', 'plugins', 'odin')];
const docsDoOdin = (raiz) => arquivosMd(raiz).filter((a) => !a.endsWith('CHANGELOG.md'));

test('todo link relativo do odin leva a um arquivo e a um título que existem, nas duas distribuições', () => {
  const quebrados = [];
  for (const raiz of RAIZES_DO_ODIN) {
    let comTitulo = 0;
    for (const arquivo of docsDoOdin(raiz)) {
      for (const [, alvo] of semCercas(readFileSync(arquivo, 'utf8')).matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(alvo) || /[<>]/.test(alvo)) continue; // endereço externo ou marcador a preencher
        const [caminho, titulo] = decodeURIComponent(alvo).split('#');
        const destino = caminho ? resolve(dirname(arquivo), caminho) : arquivo;
        const existe = statSync(destino, { throwIfNoEntry: false });
        if (existe && titulo === undefined) continue;
        if (existe) comTitulo++;
        if (!existe || !titulosDe(destino).map(ancora).includes(titulo)) quebrados.push(`${relative(raiz, arquivo)}: ${alvo}`);
      }
    }
    assert.ok(comTitulo > 0, `${raiz}: nenhum link com título foi conferido`);
  }
  assert.deepEqual(quebrados, [], quebrados.join('\n'));
});

// Os protocolos e templates citados pelos steps moravam num arquivo só, de 34 KB, reaberto inteiro a cada fase, e a
// retomada estava escrita em dois lugares. Cada um mora uma vez só, no arquivo que a fase já manda ler.
test('cada protocolo da entregar mora uma vez só, no arquivo da fase que o usa', () => {
  const FASE = {
    'Regras do Log de execução': 'continuidade-e-retomada',
    'Entrada pelo meio': 'continuidade-e-retomada',
    'Trabalho iniciado fora do Odin': 'continuidade-e-retomada',
    '🔄 Retomada e idempotência (OBRIGATÓRIO ao re-entrar)': 'continuidade-e-retomada',
    'Sinalização ao usuário (exemplos)': 'planejamento-da-spec',
    'Branch local no planejamento /spec': 'planejamento-da-spec',
    'Base da entrega no Loop': 'implementacao-e-validacao',
    'Self-review do modo Solo': 'implementacao-e-validacao',
    'Gate de qualidade do modo Solo': 'implementacao-e-validacao',
    'Registro de desvios': 'implementacao-e-validacao',
    'FUPs de implementação no Log': 'implementacao-e-validacao',
    'Fechamento versionado (Steps 9–11)': 'commit-e-pr',
    'Reporte final (Step 11)': 'commit-e-pr',
  };
  for (const raiz of RAIZES_DO_ODIN) {
    const entregar = join(raiz, raiz === PLUGIN_DIR ? '' : 'shared', 'skills', 'entregar');
    const refs = join(entregar, 'references');
    assert.equal(statSync(join(refs, 'steps-detalhados.md'), { throwIfNoEntry: false }), undefined, 'o arquivo único dos protocolos voltou');
    // Toda instrução do plugin conta, do núcleo ao comando e à entrada nativa do Codex: protocolo repetido é a segunda casa.
    const foraDaConta = ['docs', 'evals', 'README.md'];
    const textos = docsDoOdin(raiz).filter((a) => !relative(raiz, a).split(sep).some((parte) => foraDaConta.includes(parte)));
    const casas = (acha) => textos.flatMap((a) => acha(a).map(() => basename(a, '.md')));
    for (const [titulo, fase] of Object.entries(FASE)) {
      assert.deepEqual(casas((a) => titulosDe(a).filter((t) => t === titulo)), [fase], `${relative(PLUGIN_DIR, refs)}: ${titulo}`);
    }
    // A segunda lista de retomada tinha outro título: estes dois passos dela só podem aparecer uma vez.
    for (const passo of [/Reconstitu\S+ a posição lendo/, /`git log --all[^`]*`,\s+`git reflog/]) {
      assert.deepEqual(casas((a) => readFileSync(a, 'utf8').split(passo).slice(1)), ['continuidade-e-retomada'], String(passo));
    }
  }
  // Citar o arquivo que saiu manda abrir o que não existe. Vale para o repositório inteiro, menos o histórico (CHANGELOG
  // e docs/), o inventário do espelho, que já reprova caminho sem arquivo, e este teste.
  const repo = resolve(PLUGIN_DIR, '..', '..'), naoConta = /(?:^|\/)(?:node_modules|CHANGELOG\.md|espelho-publico\.json|resolucao-de-paths\.test\.mjs)(?:\/|$)/;
  const lidos = ['.', '.github', 'codex', 'plugins', 'scripts'].flatMap((dir) => readdirSync(join(repo, dir), { recursive: dir !== '.' }).map((rel) => join(dir, rel).split(sep).join('/')))
    .filter((rel) => /\.(?:json|md|mjs|py|sh|toml|ya?ml)$/.test(rel) && !naoConta.test(rel));
  for (const rel of ['README.md', '.github/workflows/ci.yml', 'codex/resources.json', 'plugins/odin/commands/desafio.md', 'scripts/testes-node.mjs']) assert.ok(lidos.includes(rel), `a busca não leu ${rel}`);
  assert.deepEqual(lidos.filter((rel) => readFileSync(join(repo, rel), 'utf8').includes('steps-detalhados')), [], 'ainda citam o arquivo que saiu');
});

// Digitado sem o plugin na frente só resolve nome de skill, porque o atalho curto nasce do `name:` dela.
// Comando não repete nome de skill (o validador reprova), então onde o texto o apresenta ele leva o
// prefixo: a pessoa copia dali, e o agente repete. Vale para todo plugin com comandos.
test('comando de plugin é citado com o prefixo, sem o qual digitar não aciona nada', () => {
  const RAIZ = resolve(PLUGIN_DIR, '..', '..');
  const citados = {}, ofensores = [];
  for (const plugin of readdirSync(join(RAIZ, 'plugins'))) {
    const dir = join(RAIZ, 'plugins', plugin);
    if (!statSync(join(dir, 'commands'), { throwIfNoEntry: false })) continue;
    const nomes = arquivosMd(join(dir, 'commands')).map((a) => basename(a, '.md')).join('|');
    if (!nomes) continue; // pasta sobrando no disco (.DS_Store) depois que os comandos saíram
    // Entre crases ou solto na frase; barra de caminho e extensão de arquivo ficam de fora.
    const citacao = new RegExp(`(?<![\\w.:/}>-])/(?:(${plugin}):)?(${nomes})(?![\\w:/-]|\\.\\w)`, 'g');
    citados[plugin] = 0;
    // As skills nativas do Codex traduzem o nome que os textos copiados do Claude usam.
    const nativas = arquivosMd(join(RAIZ, 'codex', 'plugins', plugin, 'skills'));
    const textos = [join(RAIZ, 'README.md'), join(RAIZ, 'AGENTS.md'), ...arquivosMd(join(RAIZ, 'plugins')), ...nativas];
    for (const arquivo of textos.filter((a) => !a.endsWith('CHANGELOG.md'))) {
      // Título de seção do Odin, citado por outros arquivos: não é instrução para digitar.
      const texto = readFileSync(arquivo, 'utf8').replaceAll('Branch local no planejamento /spec', '');
      for (const [, prefixo, nome] of texto.matchAll(citacao)) {
        if (prefixo) citados[plugin]++; else ofensores.push(`${relative(RAIZ, arquivo)}: /${nome}`);
      }
    }
  }
  assert.deepEqual(ofensores, [], ofensores.join('\n'));
  assert.ok(Object.keys(citados).length > 0 && Object.values(citados).every(Boolean), JSON.stringify(citados));
});
