---
name: planejar-producao
description: "Plan a game milestone. Use when pedir organizar o primeiro marco, abrir ou retomar issues de um jogo, criar tarefas de descoberta, derivar SPECs para Odin ou planejar produção, dependências e aceite por disciplina."
---

# Planejar produção

## Antes de agir
Leia `${CLAUDE_PLUGIN_ROOT}/references/contrato.md`, `${CLAUDE_PLUGIN_ROOT}/references/historico.md` e `${CLAUDE_PLUGIN_ROOT}/references/compartilhamento.md`. Consulte o GDD e histórico relacionados antes de nova tentativa; registre resultado relevante conforme o contrato comum.

## Input
Brief e objetivo para descoberta, ou GDD vigente e incremento aprovado para produção. Conferir orçamento, autonomia, dependências, responsáveis e ferramentas disponíveis. Sem aprovação de escopo, plano fica proposto. Consulta do histórico evita reabrir alternativas sem motivo.

## Primeiro marco e retomada de tarefas
Ler `${CLAUDE_PLUGIN_ROOT}/references/abertura.md` e aplicar a fonte de tarefas e o procedimento de retomada. Antes de um GDD versionado, usar origem e revisão do brief para descoberta ou ensaio explicitamente autorizado. Registrar a decisão a tomar, o limite do ensaio e o que fica fora da produção. Nesse recorte, substituir referências a versão e IDs ainda ausentes por pendências. Não liberar implementação de produto com base no rascunho.

Quando houver issues, vincular os recibos ao incremento e manter a execução na fonte escolhida. Registrar no estado efeitos parciais, marcadores, divergências e próxima ação. Conferir evidência de cada disciplina e autorização de execução separadamente.

## Output
Usar `${CLAUDE_PLUGIN_ROOT}/templates/incremento.md` em producao/<incremento>/README.md. Na produção, cada tarefa referencia versão e IDs GDD, objetivo observável, dependências, responsável, arquivos que pode alterar, contrato de saída, critério de aceite/evidência, orçamento de tentativas/tempo/custo e parada. Número não definido fica pendente; não inventar orçamento aprovado. Distinguir protótipo, fatia vertical e produção de conteúdo conforme risco, sem confundir com fases jogáveis.

Código recebe SPEC técnica separada. Se Odin disponível, ler seu formato vigente e preparar objetivo, critérios/testes, restrições, unidades/interfaces, validações, riscos, dependências e prontidão; encaminhar a odin:dev-loop apenas quando execução autorizada e pré-requisitos satisfeitos. Se Odin ausente, entregar SPEC documental com os mesmos campos essenciais e execução não realizada. Nunca instalar Odin nem alterar seu contrato para encaixar o GDD.

Arte/áudio recebem briefs ligados à direção aprovada e formatos de integração; QA recebe build/cenário/resultado esperado e protocolo de evidência. Explicitar ordem entre entregas e ponto de integração. Um escritor integra arquivos compartilhados. Tarefa só pronta quando critérios, aprovação e dependências resolvidos; aceita exige evidência real. Mudança de GDD marca tarefas afetadas revisao_necessaria.

Atualizar producao/estado.md: última ação, arquivos, impedimentos, próxima ação e responsável. Interrupção exige conferir efeito real antes de repetir geração ou outra operação externa. Sem scheduler, hook ou execução recorrente nesta skill.

## Exemplo sintético
GDD v2 MEC-001 reiniciar e ART-002 paleta: SPEC de restauração de estado, brief de aplicação visual e QA de reinício/legibilidade, cada um referenciado. Sem Odin disponível, entregar pacote; nenhuma execução ou teste é presumido.

## Resolução de paths
Pedido explícito > local_jogo no CLAUDE.md do workspace > defaults pessoais local_* > exatamente uma convenção descoberta no cwd > default documentado docs/jogo/. Paths citados são ilustrativos. Múltiplos candidatos exigem esclarecimento. No Codex, usar AGENTS.md e defaults do RUNTIME.md. Acervo só por configuração explícita e autorização.

## Fatia representativa e contratos
Para incerteza de uma mecânica, usar titbits:planejar-prototipo. Para provar integração e capacidade de produção, planejar fatia vertical: trecho representativo do loop com arte, áudio, UX, conteúdo e integração, registrando placeholders e evidência exigida de cada disciplina. Duração, esforço e orçamento vêm do projeto; não impor semanas ou minutos universais. Comparar esforço real com estimado, gargalos e retrabalho antes de ampliar produção.
Usar `producao/assets.md` como inventário único (modelo em `${CLAUDE_PLUGIN_ROOT}/templates/assets.md`) e as fichas de fase de `gdd/fases/<id>.md`; relacionar briefs aos IDs sem duplicar autoridade. Aplicar `${CLAUDE_PLUGIN_ROOT}/references/continuidade.md` para vínculos entre requisitos, fichas de SPEC, tarefas e evidências. SPEC fora da base do jogo precisa de ficha local com revisão consumida e pendências; não presumir que o hook leu código ou assets externos. Prontidão depende de critérios observáveis e dependências, não de tamanho de story.
