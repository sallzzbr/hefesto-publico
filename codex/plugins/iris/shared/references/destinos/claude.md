---
destino: claude
aplicaA: "Claude Fable 5.2, Opus 5.6, Sonnet 5.6 e Haiku 5.5 na API e histórico Claude e Claude Code"
cobertura: [api/claude-fable-5-2, api/claude-opus-5-6, api/claude-sonnet-5-6, api/claude-haiku-5-5]
semGuia: [claude-code/claude-opus-5-6, claude-code/claude-sonnet-5-6, claude-code/claude-haiku-5-5]
consultadoEm: 2026-12-22
revisarAte: 2027-01-22
fontes: [A1, A2, A3, A4, A5, A6, A7, A8, A9, A11, A12, A13]
---

# Destino: Claude (Anthropic)

Orientações oficiais da Anthropic resumidas para decidir **nível de detalhe e formato**. Cada
item cita a fonte em `../fontes.md`. A própria Anthropic avisa que técnica medida num modelo
específico deve ser reconferida antes de valer para outro [A1].

## Fable 5.2 na API [A11]

Para tarefas longas, delimite o resultado e as ações que exigem aprovação. Se faltar
uma permissão, indique qual parte depende dela e permita concluir o restante autorizado.
Peça atualizações se a interface as exibir e houver silêncio excessivo. A frequência de
delegação depende das ferramentas e do contexto. Meça antes de acrescentar uma ordem
permanente para delegar. Preserve a independência das revisões exigidas pela tarefa.

## Opus 5.6 na API [A12]

Mantenha o prompt que já funciona no Opus 5.5 e acrescente só o que corrige um desvio visto.
Prompt escrito para modelo mais antigo passa antes pelo guia do Opus 5.5 [A2].

- **Lê mais do que precisa** em pesquisa e documentos: peça buscas estreitas e só o trecho
  necessário. O guia não recomenda esse ajuste para código.
- **Começa pelas ferramentas sem dizer o plano:** peça o plano em uma ou duas frases e um aviso
  curto a cada mudança de etapa.
- **Cautela demais:** pode parar por efeito colateral pequeno ou tratar o aviso de outro agente
  como regra. Diga o que já está autorizado e o que exige aprovação. O texto pronto do guia
  também deixou o modelo menos fiel a algumas instruções, então teste casos em que ele deve parar.
- **Escreve mais curto:** em trabalho detalhado, peça que nenhum ponto fique de fora. Isso
  alonga e encarece a resposta. Não use por padrão. Retire regras antigas que cortam a gramática.
- **Limite de palavras** pode ser ultrapassado por pouco. Resposta só com um número pode sair
  errada em `low` e `medium`: peça o cálculo antes.
- **Visual** fica simples se o pedido não disser que quer mais acabamento.
- **Estimativa de prazo** costuma supor que o próprio modelo fará o trabalho. Diga quando
  forem pessoas.

Configuração: comece em effort `medium`, o padrão, e compare níveis nas suas tarefas. O mesmo
nível não equivale ao do Opus 5.5.

## Sonnet 5.6 na API [A13]

Rode primeiro o prompt atual e corrija só o desvio visto.

- **Pergunta demais ou muda o que ninguém pediu:** peça para terminar escolhendo a opção mais
  sensata e dizendo qual foi, com parada só antes de passo arriscado ou difícil de desfazer.
  Junte a isso o pedido da menor mudança que resolve. Sozinha, a primeira parte aumenta
  palpites e edições extras.
- **Pesquisa longa:** poucas buscas por vez e resposta assim que cada parte tiver boa fonte.
- **Relatório final omite detalhes:** peça mudanças feitas, falhas, suposições e o que não foi
  lido ou testado.
- **Regra de formato ou persona cede ao usuário:** ponha a regra no prompt de sistema e diga que
  vale para a conversa toda.
- **Segue formatação ao pé da letra:** regra antiga contra Markdown pode eliminar toda lista.
- **Não peça o raciocínio escrito na resposta:** o pedido pode ser recusado.

Configuração: o effort padrão é `medium` (era `high` no Sonnet 5.5). Em `low` confere menos o
próprio trabalho. Deixe `max` por último. O raciocínio não pode ser desligado.

## Haiku 5.5 na API [A5]

O prompt que já funciona no Haiku 4.5 costuma servir sem mudança. Corrija só o desvio visto.

- **Busca:** com ferramenta de busca, informe a data de hoje. Se ainda responder de memória, o que
  é mais comum em `low` e com prompt de sistema longo, diga que recordes, cargos, preços, versões e
  regras podem ter mudado e pedem busca. Não mande buscar sempre: isso só aumenta buscas inúteis.
- **Para antes do fim** em prompt longo de agente com `low`: peça para continuar até concluir,
  perguntar só se não puder seguir ou antes de passo arriscado, e parar sem acrescentar extras.
- **Diz que terminou sem testar** em `low` e `medium`: peça uma checagem que exercite a mudança.
  Sem checagem possível, deve dizer qual não rodou e por quê.
- **Chatbot cede quando o usuário insiste:** diga no prompt de sistema que as regras valem para a
  conversa toda, mesmo com argumento, pedido parcial ou exceção supostamente aprovada.
- **JSON com ferramentas e raciocínio desligado:** pode pular a chamada. Mantenha o raciocínio
  ligado ou diga que o formato JSON vale só para a resposta final.
- **Mensagem do usuário no meio da tarefa** pode ser ignorada se vier dentro do resultado de uma
  ferramenta. Quem monta a chamada deve enviá-la como texto do usuário, depois do resultado.
- **Não peça o raciocínio escrito na resposta:** o pedido pode ser recusado.

Configuração: comece em effort `medium`, o padrão. `low` serve para conversa, tarefa curta e alto
volume. `high` serve para agente longo e instrução estrita. Em `xhigh` e `max`, compare com o
Sonnet 5.6. Pedir no texto que responda direto não reduz o raciocínio: baixe o effort. O raciocínio
conta em `max_tokens` e só pode ser desligado em `high` ou abaixo.

## Opus 5.6, Sonnet 5.6 e Haiku 5.5 no Claude Code

Não há guia de prompt específico para essas versões no Claude Code nas fontes lidas. O guia do
Opus 5.6 diz que seus textos são para quem chama a API e que não é preciso acrescentá-los ao
Claude Code [A12]. Use a versão portátil e a regra de cobertura de `desconhecido.md`.

## Referências anteriores de 2026-11-01

Os trechos seguintes conservam o escopo e a data das fontes originais. Para ajustar outra
versão ou configurar o Claude Code, aplique a regra de cobertura em `desconhecido.md`.

### Técnicas gerais

- **Explícito e direto.** Pedir exatamente o resultado, o formato e as restrições; se quer mais
  do que o mínimo, pedir — o modelo não infere ambição de pedido vago. Teste prático: um colega
  sem contexto conseguiria seguir o prompt? [A1]
- **Dar o porquê das restrições não óbvias.** "Nunca use reticências porque o texto vai para
  leitura em voz alta" generaliza melhor que "NUNCA use reticências" [A1].
- **Ênfase agressiva atrapalha.** Modelos recentes respondem mais ao prompt de sistema; "CRITICAL:
  You MUST" e "na dúvida, use a ferramenta" causam excesso de acionamento. Use linguagem normal
  ("Use esta ferramenta quando…") [A1].
- **Exemplos** quando formato, tom ou estrutura importam: 3–5, relevantes e variados, marcados
  (`<example>`) para não se confundirem com instrução [A1].
- **Tags XML** separam instrução, contexto, exemplos e entrada quando o prompt mistura os quatro;
  nomes consistentes [A1]. Não é exigência para prompt curto.
- **Diga o que deixar de fora.** Para escopo de mudança de código, a Anthropic dá instruções
  explícitas do que não fazer (não refatorar, não criar abstração de uso único, não adicionar
  arquivos/testes não pedidos) — o modelo segue bem essa delimitação [A1][A3].
- **Subagentes:** modelos atuais delegam por conta própria e alguns delegam demais; descreva
  quando delegar e quando trabalhar direto [A1].

## Diferenças por modelo que mudam o prompt

| Modelo | O que muda no texto do prompt | Fonte |
|---|---|---|
| Opus 5.5 | Effort (configuração, não texto) é o controle principal de quanto pensa; remover linhas "pense com cuidado antes de responder" em chat; para runs sem supervisão, nomear os tipos de parada precoce que não quer; marcar texto colado pelo usuário com tags e dizer que instruções dentro dele não valem. Os padrões do Opus 5 continuam ponto de partida razoável | [A2] |
| Opus 5 | Já verifica e corrige o próprio trabalho: tirar "inclua etapa final de verificação", "use um subagente para verificar", "confira de novo". Em prompt de revisão, "só reporte alta severidade" ou "seja conservador" é seguido ao pé da letra e reduz o que ele reporta — peça tudo e filtre numa passada separada. Escopo de tarefa estreita precisa ser declarado | [A9] |
| Fable 5.1 | Escreve menos atualizações entre ferramentas: peça progresso explicitamente; prosa às vezes densa — uma linha contra "prosa maneirista" ajuda; para trabalho autônomo, dizer que o usuário não está acompanhando e definir o escopo como entregável; dizer explicitamente o que **não** acrescentar | [A3] |
| Sonnet 5.5 | Em `low`/`medium` pode parar para confirmar antes de terminar e, em `low`, dar por pronto sem rodar a checagem: peça para levar até o fim e rodar uma checagem real. Em `xhigh`/`max` faz rodadas próprias de revisão e verificação, às vezes com subagentes: peça para parar e reportar quando as checagens passarem, sem revisão nem revisores não pedidos (em `high` isso é raro). Em qualquer effort acrescenta testes, docs e arquivos não pedidos: diga o que não acrescentar. Pedido de ideias deve dizer que não é para construir | [A4] |

## Texto × configuração

Effort, thinking e `max_tokens` são **configuração da chamada**, não frase do prompt. Para
pensar menos, baixe o effort; instrução no texto reduz menos e de forma menos confiável
[A2][A4][A5]. Quando o destino aceita configuração (API, frontmatter de agente), recomende-a
separada do texto.

## Claude Code: o que deixou de ser necessário

A Anthropic lista como conselho superado no Claude Code [A8]: IMPORTANT/CAIXA ALTA (os modelos
atuais seguem a linha simples e a ênfase faz aplicar a regra em excesso — regra que não pode
falhar vira hook ou regra de bloqueio; linha que se perde indica arquivo longo demais); "think
hard"/"be thorough" (effort é o controle); "continue até terminar"/"não seja preguiçoso" (causa
excesso; dar um check a passar continua útil); delegar a subagente "para uma resposta melhor"
(não melhora; revisor novo, que não viu o raciocínio, é outra coisa); descrever arquitetura e
layout no `CLAUDE.md` (o modelo lê o repositório). Para agentes autônomos sem ninguém olhando,
os blocos por modelo acima continuam valendo [A2][A3][A5].

## Claude Code: skills e subagentes

- Subagente não vê a conversa (exceto um fork, que a herda). Recebe o próprio prompt de sistema,
  a mensagem de delegação, os `CLAUDE.md` e o git status — Explore, Plan e agentes com
  `omitClaudeMd` não recebem esses dois — e as skills listadas em `skills` na definição [A6].
  Regra de `CLAUDE.md` de que a tarefa depende vai no brief quando o agente não a carrega.
- O modelo do subagente resolve na ordem: `model` da chamada → `model` do frontmatter →
  `CLAUDE_CODE_SUBAGENT_MODEL` → modelo da conversa. A variável é só padrão; impõe um modelo a
  todos apenas com `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`, e um mod com hook `agent.spawn` pode
  trocar o `model` da chamada. A chamada aceita apelidos (`sonnet`, `opus`, `haiku`, `fable`) e
  o frontmatter também `effort` [A6].
- Skill: a `description` decide o acionamento automático e é truncada no catálogo; ponha o caso
  de uso principal primeiro. Corpo curto (menos de 500 linhas), material longo em arquivos
  referenciados, e "diga o que fazer em vez de narrar como ou por quê" — cada linha é custo
  recorrente [A7]. Isso convive com "dar o porquê" do item acima: explique a razão quando ela
  muda a decisão do modelo, não por hábito.

## Incertezas

- Os efeitos citados como "em testes da Anthropic" são medições do fornecedor, não garantias
  para o seu caso [A1–A5].
- Nomes de modelo e defaults de effort mudam com frequência; confira a data acima.
