---
destino: openai
aplicaA: "GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.1 Terra e GPT-6 Luna na API, escolha de Sol e Luna no Codex e histórico OpenAI e Codex"
cobertura: [api/gpt-6.3-astra, api/gpt-6.2-sol, api/gpt-6.1-terra, api/gpt-6-luna, codex/gpt-6.2-sol, codex/gpt-6-luna]
consultadoEm: 2026-12-22
revisarAte: 2027-01-22
fontes: [O1, O2, O3, O4, O5, O6, O7, O8, O9, O10, O11, O12, O13, O14, O15, O16]
---

# Destino OpenAI

## GPT-6.3 Astra na API [O9]

Parta do prompt existente e compare uma mudança por vez com as mesmas tarefas e esforço.
Preserve formatos obrigatórios. Para trabalho autônomo, especifique como conferir o
resultado e o que depende de aprovação. Permita tentar outro caminho dentro do escopo
e terminar partes independentes quando uma etapa bloquear. Só substitua o entregável
com autorização. Na migração de 6.2 Astra, confira a API usada antes de sugerir parâmetros.
O 6.3 Astra não aceita os modos Pro e Ultrafast. O guia da API não prova quais controles
aparecem no Codex ou no ChatGPT.

## GPT-6.2 Sol na API [O11, O12]

O guia da família 6.2 vale para Astra e Sol. A lista detalhada de comportamentos está sob o
nome do Astra, e não há seção de desvios só do Sol. Trate os itens como ponto de partida e
confira nas suas tarefas.

- Reveja "seja conciso" herdado: o 6.2 Astra já escreve de forma mais curta e direta.
- Com intenção pouco clara, o modelo pode propor o próximo passo e esperar. Diga qual resultado
  terminar, que suposições reversíveis pode fazer e que decisões dependem do usuário.
- Peça uma resposta final que se entenda sem as mensagens intermediárias.
- Em código, descreva convenções, o que reaproveitar e quando um teste novo é necessário.
- Em interface, descreva imagens e tipografia quando o visual importar.

Configuração: comece em esforço `medium` numa integração nova. `none` não é aceito. Uso de
ferramentas exige a Responses API. Omita `temperature`, `top_p` e `top_logprobs`.

## GPT-6.1 Terra na API [O10, O16]

Indicado para raciocínio visual, uso preciso de computador e escrita clara e natural. Exemplos
oficiais: associar foto a item de catálogo, interpretar desenho técnico, agir em telas e redigir ou
revisar texto.

Não há comportamento descrito só para o Terra. Os textos do guia GPT-6 são ponto de partida para a
família, mas tratam do Astra: avalie-os no Terra antes de adotar. Na migração do GPT-5.6 Terra,
compare os dois com imagens e fluxos representativos no mesmo esforço.

Configuração: esforço de `none` a `max`, com `medium` de padrão. Chamada de ferramenta exige a
Responses API. Com esforço diferente de `none`, retire `temperature`, `top_p` e `top_logprobs`.

## GPT-6 Luna na API [O10, O13]

Não há guia de comportamento específico do Luna. A OpenAI oferece os textos do guia GPT-6 como
ponto de partida para a família, mas eles tratam de comportamentos vistos no Astra e devem ser
avaliados no modelo escolhido. Não atribua ao Luna os desvios do Astra. A indicação oficial é
tarefa delimitada e de alto volume. Dar um critério claro do que é um bom resultado é prática da
Iris coerente com esse uso.

Configuração: esforço de `none` a `max`, com `medium` de padrão. Na Chat Completions, chamada de
função só funciona com `none`. Com raciocínio e ferramentas, use a Responses API. Com esforço
diferente de `none`, retire `temperature`, `top_p` e `top_logprobs`.

## Sol e Luna em subagentes do Codex [O14, O15]

As páginas orientam escolha e esforço, não texto de prompt específico por modelo. Para o texto,
use o núcleo portátil e as seções do Codex abaixo.

- **GPT-6.2 Sol:** trabalho do dia a dia em que o agente planeja, usa ferramentas e confere o
  resultado. Para subagentes de uma sessão Sol, comece com o mesmo modelo e esforço.
- **GPT-6 Luna:** tarefa clara, estreita, repetível ou de alto volume. Se escolhido
  explicitamente, comece em `high`. Aceita até `max`, sem `ultra`.
- Sem configuração, o subagente herda modelo e esforço. Se só o modelo for escolhido, por
  chamada ou no padrão de `[agents]`, vale o esforço padrão dele. Declare os dois quando o
  esforço importar.
- O brief diz como dividir o trabalho, se é preciso esperar todos e que resumo devolver.

## Histórico de 2026-11-03

Abaixo estão as orientações arquivadas e as observações do cliente daquela época.
Não estenda os desvios do Astra original a versões novas.

### GPT-6 Astra na consulta original

- **Não reescreva um prompt que funciona.** Mude prompt por falha medida, exigência documentada
  de migração ou pedido explícito; edite cirurgicamente o trecho ligado à falha [O2].
- **Instruções em skills e `AGENTS.md` pesam mais.** O GPT-6 Astra segue instruções longas
  melhor, mas é mais sensível ao que está no contexto: orientação confusa ou conflitante num
  arquivo de skill pode fazê-lo pausar e bloquear o trabalho cedo. A OpenAI recomenda auditar
  skills e arquivos acessíveis e deixar explícita a precedência (instrução do usuário vence a
  skill) [O1].
- **Pergunta demais por padrão.** O Astra tende a perguntar quando a resposta pode mudar o
  resultado e a fazer perguntas não bloqueantes durante o trabalho. Para autonomia: tratar
  "pode…", "quero…" como pedido de ação; concluir o trabalho já autorizado e só então pedir
  aprovação de um resultado concreto e revisável; preservar os limites de acesso e as aprovações da sessão [O1].
- **Estilo:** tende a respostas detalhadas, com listas e tabelas. Se quer prosa, diga; a OpenAI
  dá um bloco curto contra jargão e frases feitas [O1].
- **Subagentes:** pode delegar menos do que o desejado; diga quando e quanto delegar [O1].
- **Testes:** em código, tende a testar mais que o necessário em mudanças pequenas; calibre o
  quanto verificar [O1].
- **Configuração separada.** O guia de migração original [O2] orienta preservar o esforço
  efetivo. Consulte os valores aceitos para a versão e a API específicas.

## GPT-5.5/5.6

Orientação dos modelos anteriores, que continuam em uso. A OpenAI não a declara herdada pelo
GPT-6 — para um alvo nomeado vale o guia dele [O5] —, mas o núcleo ("simplifique", "absoluto só
para invariante") coincide com o que ela diz para skills do Codex [O3].

- **Simplifique antes de acrescentar.** Ao migrar, corte regra repetida, "seja minucioso", "seja
  conciso", "pense passo a passo", exemplo que não muda o comportamento, instrução de processo
  que o modelo já cumpre e ferramenta alheia à tarefa. Mantenha resultado visível, critério de
  sucesso e de parada, restrições de segurança/negócio/evidência/permissão, regra de roteamento
  de ferramenta quando não é óbvia e formato de saída [O6].
- **Comece pelo menor prompt que passa nas suas avaliações** e acrescente só o que corrige uma
  falha medida [O6].
- **Absolutos só para invariantes.** ALWAYS/NEVER/must/only para segurança, campo obrigatório e
  ação proibida; para decisões de julgamento (buscar, perguntar, usar ferramenta, continuar),
  regra de decisão [O6][O7].
- **Condição de parada explícita** — o que conta como pronto e o que fazer quando falta
  evidência — evita laços de exploração e validação repetida [O6].
- **Controle de tamanho concreto** ("comece pela conclusão e traga a evidência que a sustenta")
  em vez de "seja breve", que no 5.6 já comprimido pode omitir evidência [O6].

## Codex: skills, AGENTS.md e plugins

- **Assuma que o Codex já é capaz.** Inclua só o que muda decisões; remova conselho genérico,
  instrução repetida e caso hipotético. Linguagem absoluta e passos fixos só onde correção,
  segurança, permissão ou fluxo frágil exigem [O3].
- **Divulgação progressiva:** nome e descrição são lidos na seleção; o corpo da skill quando ela
  se aplica; referências só quando a tarefa precisa. A descrição diz o que faz e quando, com
  exclusão só para evitar roteamento errado [O3].
- **Escolha a superfície menor:** restrição pontual vai no prompt; convenção durável do
  repositório vai no `AGENTS.md`; fluxo reutilizável vai em skill; pacote instalável em plugin;
  imposição mecânica em hook [O4].
- **Acionamento:** seleção automática de skill é o padrão; `allow_implicit_invocation: false` em
  `agents/openai.yaml` deixa a skill só explícita (`$nome`) [O3].
- **Delegação entre agentes:** mensagens entre agentes podem sair com erro de espaçamento; a
  OpenAI dá uma linha pedindo legibilidade [O1]. O subagente herda o modelo da sessão e o próprio
  Codex instrui a não definir `model` sem pedido explícito do usuário [O8]. O schema exposto pelo host governa a
  herança: não deduza isolamento pela flag `multi_agent_v2`. Quando disponível, use
  `fork_turns: "none"` para revisor independente; `fork_context` falso só é alternativa se o
  schema o expuser e sua semântica estiver confirmada.

Observação em 2026-11-03, Codex CLI 0.155.1: sessões persistentes com a flag desligada e ligada
expuseram `collaboration.spawn_agent` com `fork_turns` opcional e herdaram contexto quando os
campos de fork foram omitidos. Nenhum `model` foi enviado. Isso limita a generalização de [O8],
leitura histórica de código que descreve também a implementação antiga com `fork_context`;
não comprova modelo efetivo. Em ensaio adicional com `fork_turns: "none"`, o filho respondeu
`SEM_CONTEXTO` para outro código presente somente no pai.

## Consequência prática para prompts longos no Codex

Instrução que repete o que `AGENTS.md`, a skill ou o próprio modelo já fazem custa contexto e,
no GPT-6, pode virar motivo de pausa. Antes de acrescentar uma linha, pergunte: o que daria
errado sem ela? Se a resposta é "nada observado", corte. Precedência explícita e autorização
reutilizável reduzem pausas mais que ênfase.

## Incertezas

- [O8] é leitura de código; a observação de execução acima cobre somente o runtime e os
  cenários declarados. O schema do `spawn_agent` pode variar por host e versão.
- Para GPT-5.x, a orientação de cada modelo é a dele; não aplique GPT-6 a um alvo GPT-5.x
  nomeado [O5].
