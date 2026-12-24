// As instruções críticas das skills longas da lista cabem no que o Claude Code devolve depois de uma
// compactação (issue 274).
//
// Regra do host, conferida em 2026-12-22 em https://code.claude.com/docs/en/skills.md: ao resumir a
// conversa, o Claude Code recoloca a última invocação de cada skill com os primeiros 5.000 tokens
// dela, dentro de um orçamento somado de 25.000 tokens. O que vem depois some sem aviso.
//
// Estimativa de tokens, sem tokenizador (dependência nova não cabe aqui, e a documentação não diz
// como o host conta): 1 token a cada 2 bytes UTF-8. Em textos deste repositório, o consumo medido numa
// sessão real em 2026-12-22 ficou em cerca de 2,4 bytes por token. Dividir por 2 superestima os
// tokens em uns 20%, então o erro cai do lado seguro: 5.000 tokens viram um teto de 10.000 bytes.
// As variáveis do host contam pelo tamanho de um caminho longo, porque chegam expandidas.
//
// Duas regras, porque uma só deixaria furo: a instrução termina dentro do orçamento, e vem antes do
// índice "Leitura por fase", que é o fim do arquivo. Com o núcleo menor que o teto, só a segunda pega
// uma instrução que escorregou para o fim, onde o próximo texto acrescentado a empurra para fora.
//
// O teste cobre texto: não prova que o modelo obedece nem que o host devolve exatamente esse trecho.
// O hermes entra aqui, e não na suíte dele, para a régua existir num lugar só.

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { REFERENCIAS_POR_FASE } from './support/skill-completa.mjs';

const PLUGINS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ORCAMENTO = 5000;
const BYTES_POR_TOKEN = 2;
const INDICE = '## Leitura por fase';
const CAMINHO_LONGO = '/'.padEnd(120, 'x');
const RELER = ['reler após compactar', '**Releia esta skill**'];
// Skill sem emoji escreve a proibição por extenso.
const PROIBICAO = /^- (?:❌|Nunca) /;

// [nome, trecho literal]. O trecho identifica a instrução; o parágrafo ou item inteiro é medido.
const SKILLS = {
  'odin/skills/dev-loop': [
    ['ativação', '🔁 Skill `dev-loop` ATIVADA'], RELER,
    ['portão SPEC', '1. **SPEC aprovada** pelo dono'],
    ['opt-in de custo', '2. **Opt-in de custo** explícito'],
    ['portão branch', '3. **Branch de trabalho** fora da principal'],
    ['portão TDD', '4. **Portão TDD**'],
    ['portão escalada', '5. **Desfecho `escalado`'],
    ['portão commit', '6. **Commit, push e PR**'],
    ['portas: entrada pelo meio', 'Na entrada direta com SPEC indicada'],
    ['invocar: preflight', 'preflight-loop.mjs" instalacao claude'],
    ['invocar: ensaio', '2. **O ensaio do portão é obrigatório'],
    ['invocar: Workflow', '3. Chame a tool **Workflow**'],
    ['invocar: retomada', '4. Confira a revisão do harness'],
    ['invocar: fallback do script', '5. Fallback de modelo é do script'],
    ['desfechos', '**Desfechos**'],
    ['nunca: rodar sem portões', '- ❌ Rodar o harness sem spec aprovada'],
    ['nunca: não-software', '- ❌ Rodar pra entrega não-software'],
    ['nunca: loop em prosa', '- ❌ Re-implementar o loop em prosa'],
    ['nunca: portão aberto', '- ❌ Começar implementação com o portão TDD aberto'],
    ['nunca: fabricar vermelho', '- ❌ Reverter, fazer stash'],
    ['nunca: presumir autorização', '- ❌ Presumir autorização do dono'],
    ['nunca: ignorar escalada', '- ❌ Ignorar um `status: "escalado"`'],
    ['nunca: autorar spec', '- ❌ Autorar spec de trabalho novo'],
    ['nunca: commit próprio', '- ❌ Commit/push/PR por conta própria'],
    ['nunca: relatório sem casa', '- ❌ Relatório sem casa'],
  ],
  'odin/skills/entregar': [
    ['ativação', '🟢 Skill `entregar` ATIVADA'], RELER,
    ['limites: consulta e retomada', 'Em consulta direta, responda sem iniciar a retomada'],
    ['limites: instruções do projeto sozinhas', 'leia-o sozinho com Read'],
    ['limites: adaptador permitido', 'Identifique o adaptador permitido antes do preflight'],
    ['limites: branch', '- Escolher a base não autoriza criar ou trocar de branch'],
    ['limites: parar no PR', '- Se o dono mandar parar ao confirmar o PR'],
    ['limites: ponto de parada', 'Pare onde o pedido mandar'],
    ['OK por step', '**Regra geral: pergunte antes de executar cada step/fase**'],
    ['portão de desafio', '- **Step 0.5:**'],
    ['portão SPEC', '- **Step 4:**'],
    ['opt-in do Loop', '- **Loop:**'],
    ['portão TDD', '- **Step 7, portão TDD:**'],
    ['OK de commit, push e PR', '- **Steps 9 e 10:**'],
    ['invocar o Loop', 'Invoque a skill **`dev-loop`**'],
    ['nunca: mutação sem OK', '- ❌ `git commit`, `git push`, `gh pr create`'],
    ['nunca: publicar', '- ❌ Publicar dashboard'],
    ['nunca: add -A', '- ❌ `git add -A`'],
    ['nunca: pendências no commit', '- ❌ Incluir no commit'],
    ['nunca: amend', '- ❌ `git commit --amend`'],
    ['nunca: no-verify', '- ❌ `--no-verify`'],
    ['nunca: concluir vermelho', '- ❌ Marcar entrega como concluída'],
    ['nunca: pular brainstorming', '- ❌ Pular o brainstorming'],
    ['nunca: pular desafio', '- ❌ Pular o portão de desafio'],
    ['nunca: implementar sem vermelho', '- ❌ Começar implementação sem critérios'],
    ['nunca: afrouxar teste', '- ❌ Afrouxar/editar/skipar teste'],
    ['nunca: pular validação', '- ❌ Pular validações/testes'],
    ['nunca: credencial', '- ❌ Hardcodar credenciais'],
    ['nunca: encadear steps', '- ❌ Encadear steps'],
    ['nunca: refazer na retomada', '- ❌ Em retomada:'],
  ],
  'hermes/skills/criativo-fluxo': [
    RELER,
    ['preflight', '1. **Workspace e preflight**'],
    ['portão 1', '2. **Portão 1'],
    ['opt-in de custo', '3. **Opt-in de custo**'],
    ['portão 2', '4. **Portão 2'],
    ['decisão final humana', '5. **Pacote**'],
    ['invocar: Workflow', 'Tool **Workflow**'],
    ['invocar: rotas', '- `estagio: "rotas"`'],
    ['invocar: produzir', '- `estagio: "produzir"`'],
    ['invocar: tentativa única', '- Fallback de modelo é do script'],
    ['desfechos', '**Desfechos**'],
    ['nunca: imagem antes do OK', '- ❌ Gerar QUALQUER imagem'],
    ['nunca: começar pelo layout', '- ❌ Começar pelo template/layout'],
    ['nunca: fundir portões', '- ❌ Fundir os portões'],
    ['nunca: rodar sem portões', '- ❌ Invocar o harness sem brief'],
    ['nunca: gravar aprovação', '- ❌ Gravar `aprovada_em`'],
    ['nunca: portão aberto', '- ❌ Produzir com o portão aberto'],
    ['nunca: loop em prosa', '- ❌ Re-implementar o loop em prosa'],
    ['nunca: pular validação', '- ❌ Pular validação'],
    ['nunca: aprovar sem OK', '- ❌ Marcar `status: aprovado`'],
    ['nunca: subir anúncio', '- ❌ Subir qualquer coisa pro Meta'],
    ['nunca: commit próprio', '- ❌ Commit/push por conta própria'],
    ['autorização de dados', 'O envio de dados ou a execução de ações exige autorização'],
  ],
  'hermes/skills/analise-diaria': [
    RELER,
    ['modo snapshot', '- **Modo snapshot**'],
    ['recorte e retomada', '1. **Recorte.**'],
    ['coleta', '2. **Coleta.**'],
    ['conferência da conta', '3. **Conferência da conta.**'],
    ['ad sem veredito', '**Sem veredito individual**'],
    ['alerta de perda', '**Alerta de perda**'],
    ['veredito', '4. **Veredito por ad.**'],
    ['saída: manter', '- **MANTER**'],
    ['saída: observar', '- **OBSERVAR**'],
    ['saída: decidir', '- **RÉGUA ATINGIDA — DECIDIR**'],
    ['alertas', '5. **Alertas.**'],
    ['gravação', '6. **Gravar.**'],
    ['gravação: proposta', 'como **proposta**'],
    ['nunca: agir na plataforma', '- Nunca criar, editar, ativar ou pausar'],
    ['nunca: régua de memória', '- Nunca usar régua de memória'],
    ['nunca: rodando sem conferir', '- Nunca marcar um ad como rodando'],
    ['nunca: veredito próprio', '- Nunca dar veredito fora dos três valores'],
    ['nunca: ausente como zero', '- Nunca contar dia ou compra ausente como zero'],
    ['nunca: gravar por fora', '- Nunca gravar por fora do controlador'],
    ['nunca: gravar sem autorização', '- Nunca criar arquivo'],
    ['autorização de dados', 'O envio de dados ou a execução de ações exige autorização'],
  ],
  'hermes/skills/regua-decisao': [
    RELER,
    ['comando', 'regua-decisao.mjs" --entrada <entrada.json>'],
    ['datas', '**De onde vêm os dias.**'],
    ['janela padrão', '**Janela padrão.**'],
    ['réguas por lookup', '**Réguas por lookup.**'],
    ['heurística sem padrão', '**Heurísticas sem padrão.**'],
    ['saída: veredito', '- `decisao`'],
    ['saída: evidência fraca', '- **Evidência fraca**'],
    ['saída: lucro', '- `lucro`'],
    ['saída: janela usada', '- `janela_dias`: '],
    ['nunca: decidir de cabeça', '- Nunca decidir de cabeça'],
    ['nunca: data desconhecida', '- Nunca mandar `null`'],
    ['nunca: outra janela', '- Nunca trocar a janela'],
    ['nunca: heurística inventada', '- Nunca preencher heurística'],
    ['nunca: heurística como regra', '- Nunca apresentar heurística'],
    ['nunca: lucro de plataforma', '- Nunca chamar lucro de plataforma'],
    ['nunca: agir na plataforma', '- Nunca pausar, escalar ou reverter'],
    ['autorização de dados', 'O envio de dados ou a execução de ações exige autorização'],
  ],
  'mimyr/skills/gerar-curso': [
    RELER,
    ['paths do workspace', 'Se o diretório de templates **resolvido** não existir'],
    ['preparação', '1. **Preparação**'],
    ['portão de estrutura', '2. **Portão de estrutura**'],
    ['opt-in de custo', '3. **Opt-in de custo**'],
    ['publicação humana', '4. **Publicação**'],
    ['invocar: travessão', '- **Travessão:**'],
    ['invocar: índices', '- **Índices:**'],
    ['invocar: fontes', '- **Fontes:**'],
    ['invocar: Workflow', 'Tool **Workflow**'],
    ['invocar: fallback do script', 'Fallback de modelo é do script'],
    ['desfechos', '**Desfechos**'],
    ['desfecho verde e onde ler o pós-verde', '- `verde` → pós-verde, por `references/pos-verde.md`'],
    ['desfecho bloqueado', '- `bloqueado` →'],
    ['desfecho escalado', '- `escalado` →'],
    ['desfecho erro', '- `erro` →'],
    ['onde ler a retomada', '**Retomar capítulos** sem reescrever: `references/desfechos-e-retomada.md`'],
    ['nunca: rodar sem portões', '- Nunca invocar o harness sem estrutura aprovada'],
    ['nunca: portão aberto', '- Nunca escrever capítulo com o portão de estrutura aberto'],
    ['nunca: loop em prosa', '- Nunca re-implementar o loop em prosa'],
    ['nunca: tocar o que é do workspace', '- Nunca tocar templates/build/deploy'],
    ['nunca: ignorar escalada', '- Nunca ignorar um `status: "escalado"`'],
    ['nunca: commit próprio', '- Nunca fazer commit ou push'],
    ['nunca: relatório sem casa', '- Nunca deixar relatório sem casa'],
  ],
  'hestia/skills/orcamento': [
    RELER,
    ['conta por script', '1. **Conta de dinheiro é do script.**'],
    ['confirmar escrita', '2. **Confirme antes de QUALQUER escrita.**'],
    ['pasta por regra única', '3. **Dados ficam no Google Drive'],
    ['BRL na tela, cru no arquivo', '4. **Exiba em BRL'],
    ['gravação: dois iguais', '1. Ache o arquivo pelo nome exato'],
    ['gravação: script e ok', '2. Baixe o arquivo, monte a cópia'],
    ['gravação: reler antes', '3. Releia imediatamente antes'],
    ['gravação: CSV', '4. Crie o arquivo novo como CSV'],
    ['gravação: reler depois', '5. Releia depois de gravar'],
    ['gravação: resultado incerto', 'Em timeout ou resultado incerto'],
    ['cabeçalho do livro', '`data;tipo;categoria;descricao;valor;metodo`'],
    ['cabeçalho do cadastro', '`nome;tipo;categoria;descricao;valor;dia;metodo;parcelas_restantes`'],
    ['cabeçalho estranho', 'Cabeçalho diferente desses'],
    ['lançar: fatura', '- **Fatura do cartão**'],
    ['lançar: estorno', '- **Estorno ou devolução**'],
    ['lançar: aporte', '- **Aporte ou resgate**'],
    ['lançar: conferir e confirmar', '4. Monte a cópia com o `gravacao.py`'],
    ['abrir: seguir a reference', 'Siga integralmente `references/abertura-mes-segura.md`'],
    ['abrir: conta já lançada', '- Pergunte sobre cada uma dessas contas'],
    ['abrir: um ok só', '- Um ok só para o efeito completo'],
    ['status: transferências', '- Aporte e resgate são transferências'],
    ['status: dois saldos', '- Com cadastro, dê os dois saldos projetados'],
    ['status: provisório', '- `classificacao_pendente`'],
    ['fechar: só leitura', 'Só leitura: é o mesmo script'],
    ['corrigir: antes e depois', 'Mostre o **antes e o depois**'],
    ['nunca: mexer em categoria', '- Nunca renomear, unificar'],
    ['nunca: apagar no fechamento', '- Nunca apagar, mover ou sobrescrever'],
    ['nunca: excluir ou migrar sem ok', '- Nunca excluir linha idêntica'],
    ['nunca: reclassificar sozinho', '- Nunca reclassificar receita antiga'],
    ['nunca: conselho', '- Nunca dar conselho de investimento'],
    ['nunca: ID do Drive', '- Nunca citar ID de pasta'],
  ],
  'hestia/skills/mercado': [
    ['análise é de outra skill', 'Pedido de análise'], RELER,
    ['conta por script', '1. **Conta de dinheiro é do script.**'],
    ['extração não inventa', '2. **Extração nunca inventa.**'],
    ['confirmar escrita', '3. **Confirme antes de QUALQUER escrita**'],
    ['pasta por regra única', '4. **Dados ficam no Google Drive**'],
    ['BRL na tela, cru no arquivo', '5. **Exiba em BRL'],
    ['gravação: dois iguais', '1. Ache o arquivo pelo nome exato'],
    ['gravação: script e ok', '2. Baixe o arquivo, monte a cópia'],
    ['gravação: reler antes', '3. Releia imediatamente antes'],
    ['gravação: CSV', '4. Crie o arquivo novo como CSV'],
    ['gravação: reler depois', '5. Releia depois de gravar'],
    ['gravação: resultado incerto', 'Em timeout ou resultado incerto'],
    ['cabeçalho dos itens', '`data;mercado;produto;quantidade;unidade;valor_unitario;valor_total;nota`'],
    ['cabeçalho do catálogo', '`produto;tipo;marca;categoria;unidade_base;apelidos;conteudo`'],
    ['registrar: extração conferida', '1. **Extração conferida, antes do catálogo.**'],
    ['registrar: dúvidas', '2. Pergunte as `duvidas`'],
    ['registrar: catálogo', '3. **Case cada item com o catálogo**'],
    ['registrar: nota repetida', '4. **Nota repetida?**'],
    ['registrar: tabela final', '5. Mostre a **tabela final completa**'],
    ['corrigir', '**Corrigir ou apagar**'],
    ['lançar: divergência', '1. Narre divergência'],
    ['lançar: não duplicar', '2. **Não duplicar**'],
    ['lançar: uma confirmação', '3. Ofereça uma linha de despesa por categoria'],
    ['catálogo: antes e depois', 'Listar, renomear, ajustar, remover ou fundir'],
    ['nunca: redigitar valor', '- Nunca redigitar valor'],
    ['nunca: compra verificada', '- Nunca apresentar a compra como verificada'],
    ['nunca: inventar identificador', '- Nunca inventar identificador'],
    ['nunca: juntar compras', '- Nunca juntar duas compras'],
    ['nunca: reescrever o histórico', '- Nunca reescrever itens'],
    ['nunca: anexo no Drive', '- Nunca levar ao Drive'],
    ['nunca: conselho', '- Nunca dar conselho financeiro'],
  ],
};

const ler = (skill) => readFileSync(resolve(PLUGINS, skill, 'SKILL.md'), 'utf8');
const expandir = (texto) => texto.replace(/\$\{CLAUDE_[A-Z_]+\}/g, CAMINHO_LONGO);
const tokens = (texto) => Math.ceil(Buffer.byteLength(expandir(texto), 'utf8') / BYTES_POR_TOKEN);

// Bloco da instrução: da linha do trecho até a próxima linha vazia, item ou título.
function bloco(texto, trecho) {
  const posicao = texto.indexOf(trecho);
  if (posicao < 0) return null;
  const inicio = texto.lastIndexOf('\n', posicao) + 1;
  const resto = texto.slice(texto.indexOf('\n', posicao) + 1);
  const proximo = resto.search(/^(?:$|- |\d+\. |#|```)/m);
  return { inicio, fim: texto.indexOf('\n', posicao) + 1 + (proximo < 0 ? resto.length : proximo) };
}

// Nomes das instruções que não sobrevivem, com o motivo.
function perdidas(texto, criticas) {
  const indice = texto.indexOf(`\n${INDICE}\n`);
  return criticas.flatMap(([nome, trecho]) => {
    const b = bloco(texto, trecho);
    if (!b) return [`${nome}: ausente`];
    if (tokens(texto.slice(0, b.fim)) > ORCAMENTO) return [`${nome}: fora do orçamento`];
    return indice < 0 || b.inicio > indice ? [`${nome}: depois do índice`] : [];
  });
}

function moverParaOFim(texto, trecho) {
  const { inicio, fim } = bloco(texto, trecho);
  return `${texto.slice(0, inicio)}${texto.slice(fim)}\n${texto.slice(inicio, fim)}`;
}

for (const [skill, criticas] of Object.entries(SKILLS)) {
  // Comando homônimo toma o lugar da skill: o host devolveria o texto dele, sem nenhuma instrução daqui.
  test(`${skill}: nenhum comando do plugin tem o nome da skill`, () => {
    const [plugin, , nome] = skill.split('/');
    assert.ok(!existsSync(resolve(PLUGINS, plugin, 'commands', `${nome}.md`)));
  });

  test(`${skill}: as instruções críticas e o índice sobrevivem à compactação`, () => {
    const texto = ler(skill);
    assert.deepEqual(perdidas(texto, criticas), []);
    assert.ok(tokens(texto) <= ORCAMENTO, `o núcleo inteiro, com o índice, tem ${tokens(texto)} tokens estimados`);
    const proibicoes = texto.split('\n').filter((l) => PROIBICAO.test(l)).length;
    assert.equal(criticas.filter(([nome]) => nome.startsWith('nunca: ')).length, proibicoes, 'proibição nova entra na lista');
  });

  test(`${skill}: mover qualquer instrução crítica para o fim reprova`, () => {
    const texto = ler(skill);
    for (const [nome, trecho] of criticas) {
      assert.ok(perdidas(moverParaOFim(texto, trecho), criticas).some((p) => p.startsWith(`${nome}: `)), nome);
    }
  });

  test(`${skill}: o detalhe de volta ao arquivo, antes das críticas, estoura o orçamento`, () => {
    // Reproduz o formato antigo: as fases no meio do SKILL.md e as proibições depois delas.
    const texto = ler(skill);
    const pasta = resolve(PLUGINS, skill, 'references');
    const detalhe = readdirSync(pasta).filter((f) => f.endsWith('.md')).map((f) => readFileSync(resolve(pasta, f), 'utf8')).join('\n');
    const antigo = texto.replace('## NUNCA fazer', () => `${detalhe}\n## NUNCA fazer`);
    const falhas = perdidas(antigo, criticas.filter(([nome]) => nome.startsWith('nunca: ')));
    assert.ok(falhas.length > 0 && falhas.every((f) => f.endsWith('fora do orçamento')), falhas.join('; '));
  });

  test(`${skill}: o índice aponta para arquivos que existem e não esquece nenhuma fase`, () => {
    const texto = ler(skill);
    const citadas = [...texto.slice(texto.indexOf(`\n${INDICE}\n`)).matchAll(/`((?:\.\.\/[a-z-]+\/)?references\/[a-z-]+\.md)`/g)].map((m) => m[1]);
    for (const rel of citadas) assert.ok(existsSync(resolve(PLUGINS, skill, rel)), `${rel} não existe`);
    const nome = skill.split('/').at(-1);
    const fases = REFERENCIAS_POR_FASE[nome] ?? readdirSync(resolve(PLUGINS, skill, 'references'))
      .filter((f) => f.endsWith('.md') && f !== 'workspace-minimo.md').map((f) => f.slice(0, -3));
    assert.deepEqual(fases.filter((f) => !citadas.includes(`references/${f}.md`)), [], 'reference fora do índice');
  });
}

test('a régua conta a favor da segurança', () => {
  assert.equal(tokens('a'.repeat(10000)), ORCAMENTO);
  assert.ok(tokens('a'.repeat(10001)) > ORCAMENTO);
  assert.ok(tokens('${CLAUDE_PLUGIN_ROOT}') > tokens('x'.repeat(22)), 'variável conta expandida');
});
