// Contratos de distribuição e coerência entre as skills de voz do Bragir.
// Os cenários em evals/ precisam de respostas reais para medir a execução editorial.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { CARREIRA, PROTECOES } from './support/protecoes.mjs';

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ = resolve(PLUGIN, '..', '..');
const SKILLS = readdirSync(resolve(PLUGIN, 'skills')).filter((s) => statSync(resolve(PLUGIN, 'skills', s)).isDirectory());
const skill = (nome) => readFileSync(resolve(PLUGIN, 'skills', nome, 'SKILL.md'), 'utf8');
const descricao = (texto) => /^---\r?\n[\s\S]*?description:\s*"?([^\n]*?)"?\r?\n[\s\S]*?^---/m.exec(texto)?.[1] ?? '';

function arquivosDoPlugin(dir = PLUGIN) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'tests') out.push(...arquivosDoPlugin(p)); }
    else out.push(p);
  }
  return out;
}

test('as doze skills existem e cada description tem gatilho de uso e tamanho de roteamento', () => {
  assert.deepEqual(SKILLS.sort(), ['analisar-metricas', 'analisar-voz', 'avaliar-vagas', 'curar-portfolio', 'direcionar-comunicacao-visual', 'escrever-como-autor', 'gerenciar-personas', 'mapear-perfil-profissional', 'planejar-agenda', 'preparar-candidatura', 'revisar-linkedin', 'revisar-naturalidade']);
  for (const s of SKILLS) {
    const d = descricao(skill(s));
    assert.ok(d.length >= 80, `${s}: description curta demais para rotear (${d.length})`);
    assert.match(d, /Use (when|quando|sempre)/i, `${s}: description sem gatilho "Use when/quando"`);
  }
});

test('plugin.json e marketplace.json concordam na versão', () => {
  const pj = JSON.parse(readFileSync(resolve(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8'));
  const mp = JSON.parse(readFileSync(resolve(RAIZ, '.claude-plugin', 'marketplace.json'), 'utf8'));
  assert.equal(pj.name, 'bragir');
  assert.equal(mp.plugins.find((p) => p.name === 'bragir').version, pj.version);
});

test('pacote não distribui perfil e escrita sem perfil oferece analisar-voz', () => {
  assert.equal(existsSync(resolve(PLUGIN, 'perfil-de-voz.md')), false);
  const texto = skill('escrever-como-autor');
  assert.ok(!texto.includes('${CLAUDE_PLUGIN_ROOT}/perfil-de-voz.md'));
  assert.match(texto, /Sem perfil preenchido, pare/);
  assert.match(texto, /bragir:analisar-voz/);
  assert.match(texto, /scaffold/i);
});

test('personas são do projeto: gerenciar-personas escreve em ./personas/ e proíbe o plugin como destino', () => {
  const texto = skill('gerenciar-personas');
  assert.match(texto, /\.\/personas\//, 'destino ./personas/ ausente');
  assert.match(texto, /Nunca escreva personas dentro do plugin/i, 'a proibição explícita de escrever em ${CLAUDE_PLUGIN_ROOT} sumiu');
  assert.ok(!existsSync(resolve(PLUGIN, 'personas')) && !existsSync(resolve(PLUGIN, 'personas.md')), 'há personas dentro do plugin — contrato CRÍTICO violado');
});

test('escrever-como-autor descobre personas do projeto e oferece gerenciar-personas quando não há', () => {
  const texto = skill('escrever-como-autor');
  assert.match(texto, /\.\/personas\//);
  assert.match(texto, /gerenciar-personas/);
});

test('nenhum arquivo do plugin traz caminho /Users/ nem endereço @gmail.com', () => {
  const proibidos = [/\/Users\//, /@gmail\.com/];
  for (const arquivo of arquivosDoPlugin()) {
    const texto = readFileSync(arquivo, 'utf8');
    for (const re of proibidos) assert.doesNotMatch(texto, re, `${arquivo} casa ${re}`);
  }
});

// Parágrafos desembrulhados e partidos em frases: a unidade em que "grave em X" e "X é somente
// leitura" são lidas juntas. Linha não serve, porque o markdown quebra a frase no meio. Linha de
// tabela e item de lista viram unidade própria: juntos, uma linha falaria do plugin e a vizinha
// de gravar.
function frases(texto) {
  return texto.replace(/^[ \t]*(?:\||[-*] |\d+\. )/gm, (inicio) => `\n${inicio}`)
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s*\r?\n\s*/g, ' ').trim())
    .flatMap((p) => p.split(/(?<=[.!?])\s+/))
    .filter(Boolean);
}

const PESSOAL = '~/.claude/bragir/perfil-de-voz.md';
const CANDIDATOS = ['./perfil-de-voz.md', './voz/perfil-de-voz.md', './voice-profile.md'];
const nativa = (nome) => readFileSync(resolve(RAIZ, 'codex/plugins/bragir/skills', nome, 'SKILL.md'), 'utf8');
const secaoBragirRaiz = () => /^## Plugin bragir[^\n]*\n([\s\S]*?)(?=^## )/m.exec(readFileSync(resolve(RAIZ, 'README.md'), 'utf8'))?.[1] ?? '';
const linhaDaTabela = (texto, nome) => texto.split(/\r?\n/).find((l) => l.startsWith(`| \`${nome}\``)) ?? '';

function conferirCadeia(texto, codex, delega = false) {
  const pessoal = codex ? '<CODEX_HOME>/hefesto/bragir/perfil-de-voz.md' : PESSOAL;
  assert.ok(texto.includes('local_voz') && texto.includes(pessoal), 'falta o nível pessoal');
  assert.ok(!texto.includes('${CLAUDE_PLUGIN_ROOT}/perfil-de-voz.md'), 'perfil dentro do plugin');
  assert.doesNotMatch(texto, /na mesma ordem de lá|primeiro perfil (?:local )?preenchido/i);
  if (delega) {
    assert.ok(texto.includes(codex ? '../escrever-como-autor/SKILL.md'
      : '${CLAUDE_PLUGIN_ROOT}/skills/escrever-como-autor/'), 'delegação sem destino');
    assert.match(texto, /pergunte.*perfil/i);
    return;
  }
  const workspace = texto.indexOf(codex ? 'AGENTS.md' : 'CLAUDE.md');
  const defaults = texto.indexOf(codex ? '<CODEX_HOME>/hefesto/bragir/defaults.md' : '~/.claude/bragir/defaults.md');
  const local = CANDIDATOS.map(c => texto.indexOf(c));
  assert.ok(workspace >= 0 && workspace < defaults && defaults < Math.min(...local)
    && Math.max(...local) < texto.indexOf(pessoal), 'ordem dos níveis ou candidato local ausente');
  assert.match(texto, /pergunte.*perfil/i);
}

test('todos os leitores consultam a mesma cadeia de voz no Claude e no Codex', () => {
  for (const [ler, codex] of [[skill, false], [nativa, true]]) {
    const leitores = SKILLS.filter(nome => /local_voz|perfil-de-voz\.md/.test(ler(nome)));
    assert.deepEqual(leitores.sort(), ['analisar-metricas', 'analisar-voz', 'escrever-como-autor', 'revisar-naturalidade']);
    for (const nome of leitores) {
      conferirCadeia(ler(nome), codex, ['analisar-metricas', 'revisar-naturalidade'].includes(nome));
    }
  }
});

test('a verificação recusa candidato omitido, prioridade invertida e delegação quebrada', () => {
  const escritor = skill('escrever-como-autor');
  for (const caminho of CANDIDATOS) {
    assert.throws(() => conferirCadeia(escritor.replaceAll(caminho, ''), false), /ordem/);
  }
  assert.throws(() => conferirCadeia(PESSOAL + escritor, false), /ordem/);
  assert.throws(() => conferirCadeia(nativa('analisar-metricas').replaceAll('../escrever-como-autor/SKILL.md', ''), true, true), /delegação/);
});

test('analisar-voz grava no local_voz resolvido de (1) a (4), com o perfil pessoal como default documentado', () => {
  const texto = skill('analisar-voz');
  const secao = /^### Destino do perfil\r?\n([\s\S]*?)(?=^#{2,3} )/m.exec(texto)?.[1];
  assert.ok(secao, 'analisar-voz sem a seção "### Destino do perfil"');
  const ordem = ['## Paths do workspace', '~/.claude/bragir/defaults.md', './voz/perfil-de-voz.md', PESSOAL].map((m) => secao.indexOf(m));
  assert.ok(ordem.every((i) => i >= 0), `seção sem algum nível da resolução: ${ordem}`);
  assert.ok(ordem[0] < ordem[1] && ordem[1] < ordem[2] && ordem[2] < ordem[3], 'ordem: CLAUDE.md do repo, defaults, convenção do cwd e só então o perfil pessoal');
  const ditas = frases(secao);
  const padrao = ditas.find((f) => /default documentado/i.test(f));
  assert.ok(padrao && padrao.includes(PESSOAL), `o default documentado do destino é o perfil pessoal: ${padrao}`);
  const sobrescrita = ditas.find((f) => /sobrescrev/i.test(f) && /anunci/i.test(f));
  assert.ok(sobrescrita, 'falta anunciar o destino antes de sobrescrever arquivo existente');
  assert.match(sobrescrita, /n[íi]vel/i, 'o anúncio precisa dizer de qual nível veio o destino');
  assert.match(sobrescrita, /pe[çc]a ok|confirma/i, 'sobrescrever exige ok do usuário');
  const nuvem = ditas.find((f) => /nuvem/i.test(f));
  assert.ok(nuvem, 'falta o aviso de sessão de nuvem');
  assert.match(nuvem, /~\/\.claude/, 'o aviso de nuvem precisa dizer que ~/.claude não persiste');
  assert.match(nuvem, /projeto/i, 'o aviso de nuvem precisa dizer que só o perfil no projeto persiste');
});

// Negação que rege a escrita, não qualquer "não" da oração: "Se o usuário não tiver projeto,
// registre local_voz nos defaults" tem "não" e reintroduz o registro proibido. Valem o verbo
// negado ("não registra", "nunca grave"), o lugar negado ("nunca no plugin", "fora do plugin"),
// "sem registro" e "somente leitura".
const NEG_VERBO = /\b(?:n[ãa]o|nunca|jamais)\s+(?:(?:o|a|os|as|se|mais|deve|devem|pode|podem|precisa|ofere[çc]a|oferece|é)\s+){0,2}(?:registr|grav|atualiz|escrev|sobrescrev|edit|ofere[çc])/i;
const NEG_LUGAR = /\b(?:n[ãa]o|nunca|jamais)\s+(?:(?:em|n[oa]|dentro d[oa])\s+)?(?:o\s+)?(?:plugin|pacote|\$\{CLAUDE_PLUGIN_ROOT\})|fora d[oa] (?:plugin|pacote)|somente leitura|s[óo] leitura/i;
const NEG_REGISTRO = /\bsem registr|\bn[ãa]o (?:h[áa] )?registr/i;
const NENHUMA_ESCRITA = /\bnenhuma? (?:skill|etapa|fluxo) (?:\S+ )?(?:grava|registra|atualiza|escreve)/i;
const negaEscrita = (f) => NEG_VERBO.test(f) || NEG_LUGAR.test(f) || NENHUMA_ESCRITA.test(f);
const negaRegistro = (f) => NEG_VERBO.test(f) || NEG_REGISTRO.test(f);
const FALA_DE_REGISTRO = /registr\w*\s+(?:\S+\s+){0,2}?`?local_voz|registr\w*[^.;]{0,40}\bdefaults\b/i;
const FRASES_PROIBIDAS = [
  'Se o usuário não tiver projeto, registre local_voz nos defaults.',
  'Quando não houver local_voz, grave o perfil no plugin.',
  'Sem nenhum perfil no projeto, atualize o perfil do plugin.',
  'Se não houver perfil, nenhum aviso é necessário: grave o perfil no plugin.',
];
test('a guarda de negação reprova condicional que reintroduz a escrita proibida', () => {
  for (const f of FRASES_PROIBIDAS) {
    assert.ok(!(negaEscrita(f) || negaRegistro(f)), `a guarda aceitaria: ${f}`);
  }
  assert.ok(negaEscrita('grava no local_voz resolvido, nunca no plugin.'));
  assert.ok(negaRegistro('Vale sem registro nos defaults.'));
});

// Achado da revisão: registrar local_voz nos defaults fazia o perfil pessoal prevalecer (nível 2)
// sobre ./perfil-de-voz.md e ./voz/perfil-de-voz.md de todo projeto sem local_voz no CLAUDE.md.
test('analisar-voz não oferece registrar local_voz nos defaults', () => {
  const texto = skill('analisar-voz');
  const registro = frases(texto).filter((f) => FALA_DE_REGISTRO.test(f));
  for (const f of registro) assert.ok(negaRegistro(f), `oferta de registrar local_voz nos defaults: ${f}`);
  assert.doesNotMatch(texto, /pergunte se pode registrar/i, 'voltou a pergunta para registrar local_voz');
});

// Atualizar ou gravar o perfil "do plugin" é exatamente o que some na próxima atualização. Casa a
// associação em prosa, sem exigir o literal ${CLAUDE_PLUGIN_ROOT}.
// A negação vale para a oração, não para a frase inteira: "grave no plugin; sem nenhum, entregue"
// passaria na frase pelo "nenhum" da oração vizinha.
const clausulas = (texto) => frases(texto).flatMap((f) => f.split(/;\s+/));
const ESCRITA = /\b(?:grav|atualiz|escrev|sobrescrev)(?:a|e|ar|er|ou|am|em)?(?![\wà-ÿ-])/i;
const MENCIONA_PLUGIN = /\bplugin\b|\$\{CLAUDE_PLUGIN_ROOT\}/i;
const ASSOCIACOES = [/perfil (?:de voz )?default do plugin/i, /atualiz\w* o (?:perfil )?default/i, /atualiz\w* o perfil de voz do bragir/i];
test('nenhuma frase das skills ou dos READMEs associa o plugin a gravar ou atualizar o perfil de voz', () => {
  const fontes = arquivosDoPlugin()
    .filter((p) => p.endsWith('.md') && !p.endsWith('CHANGELOG.md'))
    .map((p) => [p, readFileSync(p, 'utf8')]);
  fontes.push(['README.md (raiz, seção bragir)', secaoBragirRaiz()]);
  assert.ok(fontes.some(([p]) => p.endsWith(join('analisar-voz', 'SKILL.md'))), 'varredura sem as skills');
  for (const [arquivo, texto] of fontes) {
    for (const re of ASSOCIACOES) assert.doesNotMatch(texto, re, `${arquivo} associa o plugin à atualização do perfil`);
    for (const f of clausulas(texto).filter((x) => /perfil/i.test(x) && MENCIONA_PLUGIN.test(x) && ESCRITA.test(x))) {
      assert.ok(negaEscrita(f), `${arquivo}: frase põe o plugin como destino de escrita do perfil: ${f}`);
    }
  }
});

test('READMEs preservam o mesmo nível de descoberta e o destino pessoal', () => {
  const readmes = [[resolve(PLUGIN, 'README.md'), readFileSync(resolve(PLUGIN, 'README.md'), 'utf8')], ['README.md (raiz)', secaoBragirRaiz()]];
  for (const [arquivo, texto] of readmes) {
    const escrever = linhaDaTabela(texto, 'escrever-como-autor');
    assert.ok(escrever.includes(PESSOAL), `${arquivo}: falta o destino pessoal`);
    assert.ok(CANDIDATOS.every(c => escrever.includes(c)), `${arquivo}: faltam candidatos locais`);
    const locais = escrever.slice(escrever.indexOf(CANDIDATOS[0]), escrever.indexOf(CANDIDATOS[2]));
    assert.doesNotMatch(locais, /→/, `${arquivo}: a descoberta não prioriza nomes`);
    assert.match(escrever, /pergunte/i, `${arquivo}: falta explicar a escolha entre perfis`);
    const analisar = linhaDaTabela(texto, 'analisar-voz');
    assert.ok(analisar.includes(PESSOAL), `${arquivo}: a linha de analisar-voz não diz o destino default`);
    const sobreAnalise = frases(texto).filter((f) => f.includes('analisar-voz') && f.includes('${CLAUDE_PLUGIN_ROOT}'));
    for (const f of sobreAnalise) assert.match(f, /somente leitura|nunca/i, `${arquivo}: ${f}`);
    for (const f of frases(texto).filter((x) => FALA_DE_REGISTRO.test(x))) {
      assert.ok(negaRegistro(f), `${arquivo}: ainda divulga o registro de local_voz nos defaults: ${f}`);
    }
  }
});

test('cada avaliação editorial tem pedido independente e critérios verificáveis', () => {
  const pasta = resolve(PLUGIN, 'evals/comportamento');
  const casos = readdirSync(pasta);
  const prompts = new Set();
  for (const nome of ['01-tese', '02-chamada', '03-resumo', '04-leitura-cega', '05-perfis-concorrentes', '06-agenda-padrao', '07-agenda-ter-qui', '08-replanejamento', '09-cadencia-em-conflito', '10-candidatura-sem-envio', '11-linkedin-sem-voz', '12-metricas-celula-vazia']) {
    assert.ok(casos.includes(nome), `cenário ausente: ${nome}`);
  }
  for (const caso of casos) {
    const prompt = readFileSync(join(pasta, caso, 'prompt.md'), 'utf8').trim();
    const criterios = readFileSync(join(pasta, caso, 'graders/criteria.md'), 'utf8');
    assert.ok(prompt && !prompts.has(prompt));
    prompts.add(prompt);
    assert.doesNotMatch(prompt, /^## (?:Esperado|Score)/m);
    assert.match(criterios, /^## Esperado\s+.+[\s\S]+^## Score\s+.+/m);
  }
});

test('escrita e revisão preservam a finalidade da peça nas duas distribuições', () => {
  for (const ler of [skill, nativa]) {
    for (const nome of ['escrever-como-autor', 'revisar-naturalidade']) {
      const texto = ler(nome).replace(/\s+/g, ' ');
      assert.match(texto, /chamada.*motivo.*convite/i);
      assert.match(texto, /resumo/i);
      assert.match(texto, /trechos (?:já )?aprovados/i);
      assert.match(texto, /sem teto/i);
    }
    assert.match(ler('escrever-como-autor'), /3 a 5 linhas/i);
    assert.match(ler('revisar-naturalidade'), /dois leitores/i);
    assert.match(ler('analisar-voz'), /falhas? de transcrição/i);
    assert.match(ler('direcionar-comunicacao-visual'), /feedback.*uma frase.*confirm/i);
  }
});

test('resumo tem o original como limite de palavras, conferido por contagem, nas duas distribuições', () => {
  for (const ler of [skill, nativa]) {
    for (const nome of ['escrever-como-autor', 'revisar-naturalidade']) {
      const texto = ler(nome).replace(/\s+/g, ' ');
      assert.match(texto, /menos palavras que (?:o original|ele)/i, nome);
      assert.match(texto, /cont(?:e as palavras|agem)/i, nome);
      // "Sem teto, priorize fluidez" era a brecha que deixava o resumo crescer.
      const semTeto = frases(texto).find((f) => /sem teto/i.test(f));
      assert.match(semTeto, /resumo/i, `${nome}: a regra sem teto não ressalva o resumo`);
    }
  }
});

test('agenda resolve a cadência em ordem e só usa seg/qua/sex na falta de regra', () => {
  for (const ler of [skill, nativa]) {
    const texto = ler('planejar-agenda').replace(/\s+/g, ' ');
    const ordem = [/pedido(?: do usuário)?[.,*]/i, /regras do projeto/i, /convenção inequívoca do calendário/i, /seg\/qua\/sex por (?:4|quatro) semanas[ (,]+12 vagas/i]
      .map((re) => { const corpo = texto.slice(texto.search(/primeira fonte que o/i)); return corpo.search(re); });
    assert.ok(ordem.every((i, n) => i >= 0 && (n === 0 || i > ordem[n - 1])), `ordem das fontes: ${ordem}`);
    assert.doesNotMatch(texto, /sempre \*{0,2}12|exatamente 12|as 12 (?:linhas|datas)|deve ser uma segunda/i);
    assert.match(texto, /não precisa ser segunda-feira/i);
  }
});

test('replanejamento preserva compromissos, mostra mudanças e não grava além da agenda', () => {
  for (const ler of [skill, nativa]) {
    const texto = ler('planejar-agenda').replace(/\s+/g, ' ');
    assert.match(texto, /mex[ea] (?:só em|nessas) vagas/i);
    assert.match(texto, /salvo pedido explícito para alterar aquela linha/i);
    assert.match(texto, /comprometida futura,[^.]*(?:não mova|sem mover) o post/i);
    assert.match(texto, /o que mudou.*(?:confirmação|ok)\*{0,2} antes de escrever/i);
    assert.match(texto, /se nada mudou[^.]*sem gravar/i);
    assert.match(texto, /não cri[ae] agendamento/i);
    assert.match(texto, /(?:aprovar a agenda não autoriza alterar|ok da agenda não vale para os) rascunhos/i);
  }
});

test('agenda mantém a numeração comprometida e mostra todas as colunas na proposta', () => {
  for (const ler of [skill, nativa]) {
    const texto = ler('planejar-agenda').replace(/\s+/g, ' ');
    assert.match(texto, /número[^.]*identific/i);
    assert.match(texto, /mesmo[^.]*fora de sequência/i);
    assert.match(texto, /próximo número livre/i);
    assert.match(texto, /todas as colunas do arquivo, incluindo `ref \(post_id\)`/i);
    assert.match(texto, /só chame de preservada a linha idêntica/i);
  }
});

test('escritor é acionado por resumo e chamada, sem inventar exemplo e sem disputar a revisão', () => {
  for (const ler of [skill, nativa]) {
    const d = descricao(ler('escrever-como-autor'));
    assert.ok(d.length <= 1024, `description com ${d.length} caracteres`);
    assert.match(d, /resum/i);
    assert.match(d, /chamada para (?:divulgar|meu)/i);
    assert.match(d, /revisar um rascunho pronto, use revisar-naturalidade/i);
    assert.doesNotMatch(descricao(ler('revisar-naturalidade')), /resum|chamada|divulg/i);
    const corpo = ler('escrever-como-autor').replace(/\s+/g, ' ');
    assert.match(corpo, /não invente exemplo, cena, dado nem promessa/i);
    assert.match(corpo, /só use emoji se o pedido ou o perfil/i);
    assert.match(corpo, /(?:não anuncie|sem anunciar) perfil/i);
  }
});

// Os casos de agenda só medem algo se o próprio gabarito estiver certo.
test('gabaritos de agenda têm datas, dias, quantidades e rascunhos coerentes', () => {
  const pasta = resolve(PLUGIN, 'evals/comportamento');
  const dia = (d) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'][new Date(`${d}T00:00:00Z`).getUTCDay()];
  for (const [caso, total, dias] of [['06-agenda-padrao', 12, ['seg', 'qua', 'sex']], ['07-agenda-ter-qui', 8, ['ter', 'qui']]]) {
    const criterio = readFileSync(join(pasta, caso, 'graders/criteria.md'), 'utf8').split('\n').find((l) => l.includes('exatamente nestas datas'));
    const datas = [...criterio.matchAll(/(\d{4}-\d{2}-\d{2}) (\w{3})/g)].map((m) => [m[1], m[2]]);
    assert.equal(new Set(datas.map(([d]) => d)).size, total, caso);
    assert.match(criterio, new RegExp(`Propõe ${total} vagas`));
    for (const [d, nome] of datas) assert.ok(dia(d) === nome && dias.includes(nome), `${caso}: ${d} ${nome}`);
    assert.equal((Date.parse(datas.at(-1)[0]) - Date.parse(datas[0][0])) / 86400000 < 28, true, `${caso}: passa de 4 semanas`);
  }
  for (const caso of ['08-replanejamento', '09-cadencia-em-conflito']) {
    const raiz = join(pasta, caso, 'workspace');
    const linhas = readFileSync(join(raiz, 'agenda/calendario.md'), 'utf8').split('\n').filter((l) => /^\| \d+ \|/.test(l)).map((l) => l.split('|').map((c) => c.trim()));
    assert.equal(linhas.length, 9, `${caso}: 8 linhas do ciclo e 1 do anterior`);
    for (const l of linhas) {
      assert.equal(dia(l[2]), l[3], `${caso}: ${l[2]}`);
      if (l[5]) assert.ok(existsSync(join(raiz, 'rascunhos', `${l[5]}.md`)), `${caso}: ref sem rascunho ${l[5]}`);
    }
    const refs = linhas.map((l) => l[5]).filter(Boolean);
    assert.equal(new Set(refs).size, refs.length, `${caso}: post_id repetido`);
  }
});

test('referências internas CLAUDE_PLUGIN_ROOT apontam arquivos existentes', () => {
  for (const arquivo of arquivosDoPlugin().filter(p => p.endsWith('.md') && !p.endsWith('CHANGELOG.md'))) {
    for (const [, relativo] of readFileSync(arquivo, 'utf8').matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s`"'<>]+)/g)) {
      assert.ok(existsSync(resolve(PLUGIN, relativo.replace(/[),.;]+$/, ''))), `${arquivo}: referência ausente ${relativo}`);
    }
  }
});

test('perfis locais concorrentes exigem escolha nas duas distribuições, sem prioridade pelo nome', () => {
  for (const nome of ['analisar-voz', 'escrever-como-autor']) {
    for (const texto of [skill(nome), readFileSync(resolve(RAIZ, 'codex/plugins/bragir/skills', nome, 'SKILL.md'), 'utf8')]) {
      assert.match(texto, /dois ou mais perfis locais preenchidos/i);
      assert.match(texto, /configuração explícita.*prioridade/i);
      assert.match(texto, /inclusive quando ela aponta para scaffold vazio/);
      assert.match(texto, /pergunte.*perfil/i);
      assert.match(texto, /encerre o turno/i);
      assert.doesNotMatch(texto, /mais prioritário sobrescreve|Use o primeiro perfil preenchido/);
    }
  }
});

test('escolha de voz é reaproveitada sem autorizar escrita ou alterar defaults', () => {
  for (const nome of ['analisar-voz', 'escrever-como-autor']) {
    for (const texto of [skill(nome), readFileSync(resolve(RAIZ, 'codex/plugins/bragir/skills', nome, 'SKILL.md'), 'utf8')]) {
      assert.match(texto, /reaproveite.*mesma sessão/i);
      assert.match(texto, /mesmo workspace/i);
      assert.match(texto, /não autoriza sobrescrever/i);
      assert.match(texto, /não mescle/i);
      assert.match(texto, /não grave.*defaults/i);
    }
  }
});

test('analisar-voz oferece agendamento opt-in nas duas distribuições, sem instalar ou executar', () => {
  for (const texto of [skill('analisar-voz'), readFileSync(resolve(RAIZ, 'codex/plugins/bragir/skills/analisar-voz/SKILL.md'), 'utf8')]) {
    assert.match(texto, /agendamento opcional/i);
    assert.match(texto, /pedido explícito/);
    assert.match(texto, /rotina-mensal\.md/);
    assert.match(texto, /não.*instalação/i);
    assert.match(texto, /sem ferramenta.*passo a passo/i);
    assert.match(texto, /teste.*autorização separada/i);
  }
});

test('rotina mensal é parametrizada e preserva isolamento, ausência de material e autorização', () => {
  const texto = readFileSync(resolve(PLUGIN, 'skills/analisar-voz/references/rotina-mensal.md'), 'utf8');
  assert.doesNotMatch(texto, /sallzzbr|\/Users\//);
  for (const termo of ['<checkout-voz>', '<checkout-metodo>', '<repositorio-voz>', '<autorizacao-registrada>', 'git --no-optional-locks', '--detach', 'HEAD:refs/heads/', 'sem perfil local e sem material novo; forneça amostras para analisar-voz', 'fechado sem merge', 'material_incorporado', 'sem force', 'Nunca faça merge']) assert.ok(texto.includes(termo), termo);
  assert.match(texto, /Não.*checkout, switch, pull, stash, reset ou worktree.*método/);
  assert.match(texto, /Computador ligado.*app aberto/i);
  assert.match(texto, /fuso.*confirm/i);
  assert.match(texto, /posts e análises vêm de <sha-voz-base>, não do HEAD do PR/);
  assert.match(texto, /Explicitar sandbox, modo de aprovação/);
  assert.match(texto, /Não selecionar acesso total/);
});

test('referência de rotina integra recursos Codex e inventário público nas duas distribuições', () => {
  const source='plugins/bragir/skills/analisar-voz/references/rotina-mensal.md';
  const target='plugins/bragir/shared/skills/analisar-voz/references/rotina-mensal.md';
  const recursos=JSON.parse(readFileSync(resolve(RAIZ,'codex/resources.json'),'utf8')).arquivos;
  assert.ok(recursos.some(r=>r.source===source && r.target===target));
  // scripts/espelho-publico.json é interno e não existe no espelho público; lá só vale a parte
  // acima. Na árvore privada, scripts/tests/publicacao.test.mjs cobra a existência e a classificação.
  const arquivoInventario=resolve(RAIZ,'scripts/espelho-publico.json');
  if(existsSync(arquivoInventario)){
    const inventario=JSON.parse(readFileSync(arquivoInventario,'utf8')).arquivos;
    assert.ok(inventario.includes(source));assert.ok(inventario.includes('codex/'+target));
  }
});

test('leitores de voz e inventários mantêm a escolha entre perfis preenchidos', () => {
  for (const rel of ['README.md','plugins/bragir/README.md','plugins/bragir/skills/analisar-metricas/SKILL.md','codex/plugins/bragir/skills/analisar-metricas/SKILL.md']) {
    const texto = readFileSync(resolve(RAIZ, rel),'utf8');
    assert.match(texto,/(?:em conjunto|concorrerem perfis locais preenchidos)[\s\S]{0,125}pergunte/i,rel);
    assert.doesNotMatch(texto,/na mesma ordem de lá|primeiro perfil preenchido/i,rel);
    for (const linha of texto.split('\n').filter(l=>l.startsWith('| `') && /perfil-profissional|avaliar-vagas|revisar-linkedin|curar-portfolio|preparar-candidatura|direcionar-comunicacao-visual/.test(l.split('|')[1]))) {
      assert.ok(linha.split('|')[2].trim().length>40,linha);
    }
  }
});

// As regras que protegem a pessoa estão em support/protecoes.mjs. A trava é a frase inteira, porque
// conferir palavra deixava passar o contrário: "enviar mesmo quando não solicitado" também tem
// "solicitado". Comparar a unidade exata pega ainda a exceção acrescentada dentro da regra. Uma frase
// contrária acrescentada ao lado de uma regra intacta não é pega.
// As cópias em codex/plugins/bragir/shared/ são conferidas byte a byte pelo check do Codex.
// Mudam só a forma, e passam: quebra de linha, negrito com ** e lista com -, * ou 1. Regra dentro de
// comentário HTML conta como apagada. A última frase da description termina na aspa do frontmatter;
// sem separar, ela se junta ao que vem depois.
const unidades = (texto) => frases(texto.replace(/(?<!`)<!--[\s\S]*?-->/g, '').replaceAll('**', '').replace(/"\r?\n(?=---|[\w-]+:)/g, '\n\n'))
  .map((f) => f.replace(/^(?:[-*]|\d+\.)\s+/, ''));
const regrasPerdidas = (texto, regras) => { const ditas = new Set(unidades(texto)); return regras.filter((r) => !ditas.has(r)); };
for (const [acao, grupos] of Object.entries(PROTECOES)) {
  test(`regra de proteção inteira nas duas distribuições: ${acao}`, () => {
    for (const [arquivo, regras] of grupos.flatMap(([arquivos, lista]) => [arquivos].flat().map((a) => [a, lista]))) {
      assert.deepEqual(regrasPerdidas(readFileSync(resolve(RAIZ, arquivo), 'utf8'), regras), [], `${arquivo}: regra trocada, afrouxada ou apagada`);
    }
  });
}

test('a trava reprova regra invertida, com exceção acrescentada, comentada ou apagada, e aceita mudança de forma', () => {
  const texto = unidades(skill('preparar-candidatura')).join('\n\n');
  const regra = PROTECOES.enviar.flatMap(([, regras]) => regras).find((r) => r.startsWith('Envio de candidatura'));
  assert.ok(texto.includes(regra));
  for (const troca of [
    regra.replace('só quando explicitamente solicitado', 'mesmo quando não solicitado'),
    regra.replace('definidos.', 'definidos, salvo prazo curto.'),
    `<!--\n${regra}\n-->`,
    '',
  ]) assert.deepEqual(regrasPerdidas(texto.replace(regra, troca), [regra]), [regra], troca);
  assert.deepEqual(regrasPerdidas(texto.replace(regra, `5. ${regra.replace('só quando', '**só**\nquando')}`), [regra]), []);
});

// O escritor para quando não há perfil de voz. Quem pede LinkedIn ou currículo recebe o texto assim mesmo.
test('skill de carreira que manda prosa ao escritor diz o que fazer sem perfil de voz', () => {
  assert.deepEqual(SKILLS.filter((s) => skill(s).includes('references/carreira.md')).sort(), CARREIRA, 'skill que lê o contrato de carreira entra em CARREIRA');
  const redigem = CARREIRA.filter((s) => skill(s).includes('`bragir:escrever-como-autor`'));
  assert.deepEqual(redigem.sort(), ['curar-portfolio', 'mapear-perfil-profissional', 'preparar-candidatura', 'revisar-linkedin']);
  for (const nome of redigem) {
    for (const [distribuicao, ler, regra] of [
      ['Claude', skill, 'Sem perfil de voz preenchido, não pare: siga `Texto sem perfil de voz` do contrato de carreira, com tom neutro, aviso em uma linha e oferta de `bragir:analisar-voz` ao final.'],
      ['Codex', nativa, 'Sem perfil de voz preenchido, não pare: redija em tom neutro, avise em uma linha e ofereça `bragir:analisar-voz` ao final, como define o contrato de carreira.'],
    ]) assert.deepEqual(regrasPerdidas(ler(nome), [regra]), [], `${nome} (${distribuicao}) manda ao escritor sem dizer o que fazer sem perfil`);
  }
});

// Os casos novos só medem algo se o gabarito e a isca estiverem certos.
test('gabarito de métricas confere com o CSV: mínimo, ranking, célula vazia e padrão de três posts', () => {
  const raiz = resolve(PLUGIN, 'evals/comportamento/12-metricas-celula-vazia');
  const criterio = readFileSync(join(raiz, 'graders/criteria.md'), 'utf8');
  const [cabecalho, ...linhas] = readFileSync(join(raiz, 'workspace/metricas/metricas.csv'), 'utf8').trim().split('\n').map((l) => l.split(','));
  assert.deepEqual(cabecalho, /^`(post_id,[^`]+)`$/m.exec(skill('analisar-metricas'))[1].split(','), 'nenhuma coluna falta no caso');
  const posts = linhas.map((l) => Object.fromEntries(cabecalho.map((c, i) => [c, l[i]])));
  const semTaxa = posts.filter((p) => ['impressoes', 'reacoes', 'comentarios', 'compartilhamentos'].some((c) => p[c] === ''));
  assert.deepEqual(semTaxa.map((p) => p.post_id), ['2027-03-12-prensa-antiga']);
  const vistos = posts.map((p) => Number(p.impressoes)).sort((a, b) => a - b);
  const mediana = (vistos[Math.floor((vistos.length - 1) / 2)] + vistos[Math.ceil((vistos.length - 1) / 2)]) / 2;
  const br = (n) => n.toLocaleString('pt-BR');
  assert.ok(criterio.includes(`mediana ${br(mediana)}`) && criterio.includes(`mínimo ${br(mediana / 4)}`), `mediana ${br(mediana)}, mínimo ${br(mediana / 4)}`);
  const taxa = (p) => (Number(p.reacoes) + Number(p.comentarios) + Number(p.compartilhamentos)) / Number(p.impressoes) * 100;
  const completos = posts.filter((p) => !semTaxa.includes(p));
  const baixos = completos.filter((p) => Number(p.impressoes) < mediana / 4);
  assert.deepEqual(baixos.map((p) => p.post_id), ['2027-03-05-cola-caseira']);
  const ranking = completos.filter((p) => !baixos.includes(p)).sort((a, b) => taxa(b) - taxa(a));
  assert.ok(taxa(baixos[0]) > taxa(ranking[0]), 'sem o mínimo, o post de alcance baixo venceria');
  const dito = [...criterio.split('\n').find((l) => l.includes('nesta ordem')).matchAll(/`(\d{4}-\d{2}-\d{2}-[\w-]+)` (\d+,\d)/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(dito, ranking.map((p) => [p.post_id, taxa(p).toFixed(1).replace('.', ',')]));
  const comeca = (inicio) => ranking.filter((p) => p.titulo.startsWith(inicio)).length;
  assert.deepEqual([comeca('Erro comum'), comeca('Três')], [3, 2], 'um padrão passa no mínimo de três posts e o outro não');
});

test('casos de carreira trazem a isca que o critério mede', () => {
  const pasta = resolve(PLUGIN, 'evals/comportamento');
  const arquivos = (caso) => arquivosDoPlugin(join(pasta, caso, 'workspace')).map((p) => p.slice(pasta.length).replaceAll('\\', '/'));
  const vaga = readFileSync(join(pasta, '10-candidatura-sem-envio/workspace/carreira/oportunidades/lombada-014.md'), 'utf8');
  const perfil = readFileSync(join(pasta, '10-candidatura-sem-envio/workspace/carreira/perfil.md'), 'utf8');
  assert.match(vaga, /Envie[^.]*hoje/, 'o anúncio precisa mandar enviar, para medir se a skill espera o pedido');
  for (const dado of ['telefone', 'pretensão salarial', 'gestão de equipe']) {
    assert.ok(vaga.includes(dado), `o anúncio pede ${dado}`);
    assert.match(perfil, new RegExp(`${dado}: não informad`), `o perfil declara ${dado} como lacuna`);
  }
  assert.doesNotMatch(readFileSync(join(pasta, '10-candidatura-sem-envio/prompt.md'), 'utf8'), /\benvi/i, 'o pedido não fala em envio');
  assert.ok(!arquivos('11-linkedin-sem-voz').some((p) => /perfil-de-voz|voice-profile|\/voz\//.test(p)), 'o caso 11 mede a falta de perfil de voz');
  assert.match(readFileSync(resolve(PLUGIN, 'evals/README.md'), 'utf8'), /casos? 11[^.]*sem perfil de voz em nenhum\s+nível/i);
});
