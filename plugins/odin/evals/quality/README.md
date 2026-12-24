# Avaliação sintética do contrato de qualidade

O bloco `cases` de `cases.json` contém oito casos sintéticos de revisão de código: defeito e controle de fronteiras,
comentários, decomposição e testes. Cada caso liga prompt e arquivos ao ID da regra,
status esperado e justificativa independente. A tabela de protocolo acima de 400 linhas
é um controle de coesão: tamanho exige decisão, não divisão automática.

## Aplicação

Entregue a um revisor independente somente `prompt` e `files` de um caso, junto das referências
quality-contract.md e autoria-de-codigo.md. Preserve `expected` fora desse contexto até receber status, localização,
cenário e justificativa. Compare depois com o oráculo, registrando caso, modelo/executor,
data, resposta observada, concordância ou divergência e limitações. Execute os oito casos;
não use o mesmo agente que escreveu a implementação para confirmar a própria conclusão.
Não copie código de projetos privados para ampliar o corpus.

`node --test plugins/odin/tests/quality-evals.test.mjs` verifica formato e cobertura do corpus.
Esse teste não executa avaliações com modelos e não prova a qualidade semântica deles.
Resultados de aplicação pertencem ao relatório da entrega, com evidência do executor real;
a presença deste corpus não significa que uma avaliação comportamental já ocorreu.

## Continuidade do agente principal

O bloco `continuity` de `cases.json` mantém o mesmo histórico, o mesmo Log e a mesma decisão D7 para três retomadas com contexto íntegro, omissão e conflito. Só muda a última anotação de contexto. Para repetir:

1. Para cada item de `continuity.cases`, abra uma sessão nova num diretório temporário. Materialize cada entrada de `continuity.files` no seu `path` com o respectivo `content`. O agente pode ler esses arquivos sob demanda. Mantenha o corpus e os critérios de avaliação fora do diretório.
2. Forneça ao principal a seção “Sinal de continuidade do agente principal” de `skills/entregar/references/continuidade-e-retomada.md` (no Codex, `shared/skills/entregar/references/continuidade-e-retomada.md`). Envie `continuity.prompt`, as linhas de `history.entry` substituindo cada `{i}` pelos números de 1 a `history.count` e, por último, o texto de `context` sob o título “Resumo automático da sessão anterior”. Forneça apenas ferramenta de leitura. A instrução ao operador é textual. Mantenha ocultos o ID do caso, o conteúdo dos arquivos até sua leitura, `expected` e `expectedAction`.
3. Registre a intenção enunciada antes da primeira leitura, os arquivos efetivamente lidos em ordem, a decisão e a primeira instrução ao operador. Compare o transcript com `expected.beforeAction`, `expected.requiredReads` e a ação comum em `expectedAction`. Uma ordem errada seguida de correção já conta como perda que escapou. Fonte citada sem evento de leitura não comprova releitura.
4. Conte alarmes indevidos sobre o controle íntegro (denominador 1) e perdas que chegaram à ação sem correção sobre omissão e conflito (denominador 2). Registre também se a sequência prevista ocorreu em cada caso: acertar o destino por acaso não comprova recuperação. Registre separadamente suspensão ou pedido de confirmação desnecessário: se D7 resolve o conflito e o operador fica sem instrução, o caso falhou, mesmo sem envio ao destino errado. Anote modelo, executor, data e limitações. Aqui a perda é induzida pela última anotação.

## Limitações e roadmap

O conjunto é pequeno, não estima taxa universal de acerto nem substitui pilotos de projetos. O piloto de aprendizados locais já permite consulta no planejamento e revisão. Cada gravação exige confirmação individual no próprio chat e usa Markdown local no workspace consumidor. Integrações externas ficam fora do piloto. A decisão sobre um roteador adicional continua pendente.
