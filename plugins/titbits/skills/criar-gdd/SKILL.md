---
name: criar-gdd
description: "Write a progressive game design document. Use when pedir criar GDD, caderno visual ou GDD navegável, documentar mecânicas, desenhar fases ou organizar a visão, as decisões e a progressão de um jogo."
---

# Criar GDD

## Antes de agir
Leia `${CLAUDE_PLUGIN_ROOT}/references/contrato.md`, `${CLAUDE_PLUGIN_ROOT}/references/historico.md` e `${CLAUDE_PLUGIN_ROOT}/references/compartilhamento.md`. Consulte o GDD e histórico relacionados antes de nova tentativa; registre resultado relevante conforme o contrato comum.

## Input
Brief, público, plataforma/controles, referências permitidas, papéis e escopo conhecido. Se não houver base documental, usar titbits:preparar-jogo. Nunca escolher engine/estilo como padrão do plugin.

## Escolhas de abertura
Aplicar a pesquisa e as decisões de `${CLAUDE_PLUGIN_ROOT}/references/abertura.md`. Separar variantes, escolhas autorais e lacunas. Apresentar uma hipótese com alternativa, recomendação e critério de avaliação. Com direção pendente, pedir ao responsável uma decisão sobre cena, interface e som antes de escalar a produção de assets.

Para GDD visual, aplicar o contrato comum e usar `${CLAUDE_PLUGIN_ROOT}/templates/caderno.html` como ponto de partida na ausência de modelo local. Apresentar a experiência completa em nível de visão e detalhar a próxima decisão. Mostrar primeiro a jogada, depois o mapa com fichas da mesma revisão e links de ida e volta. Para leitura avulsa, incorporar essas fichas e imagens no HTML conforme o contrato. Um resumo ilustrado não substitui a cobertura dos sistemas.

## Output
Usar `${CLAUDE_PLUGIN_ROOT}/templates/gdd.md` para gdd/README.md e criar os documentos referenciados. Índice em estado rascunho e sem versão (criado pelo preparar-jogo) ainda não é GDD existente: preenchê-lo no lugar, preservando o que já foi escrito, registrar `- versão: 1` no cabeçalho e retirar o aviso do template, sem DEC de mudança nem revisão proposta. Sem gdd/README.md, criar a partir do template e registrar a versão 1 do mesmo modo. A versão 1 registra o conteúdo inicial, não aprovação: requisitos mantêm hipótese/proposto até fonte humana. Índice com versão registrada é GDD existente e passa por revisão/atualização, sem reiniciar histórico. Isso inclui o template com `- versão: 1` deixado por versões anteriores do preparar-jogo: preenchê-lo no lugar como versão 1 exige confirmação explícita do responsável, com aprovador e referência registrados. Cada requisito recebe ID estável, estado, responsável e verificação. Definir loop, controles, estados, recursos, vitória/derrota/reinício, câmera, espaço, narrativa, audiovisual, UX/acessibilidade, técnica e validação. Se domínio não se aplica, registrar decisão explícita.

Visão global descreve campanha/progressão inteira; detalhe é progressivo. Para fases fixas, criar um rascunho por fase planejada em `gdd/fases/<id>.md`, usando `${CLAUDE_PLUGIN_ROOT}/templates/fase.md`; registrar desconhecidos. Para jogo sem fases, descrever ciclos, eventos, regiões ou geração. Fase do próximo incremento precisa de estado inicial, ações/regras, objetivos, desafios, critérios de conclusão e hipóteses a testar. Fases futuras não precisam de arte final. Exemplos inventados são propostas identificadas, nunca decisões aprovadas.

Consultar os responsáveis pelas disciplinas e separar propostas por responsável. Entregar pendências bloqueantes, hipótese/protocolo de protótipo, limites e perguntas decisórias. Só registrar aprovação com fonte humana ou faixa já autorizada. Atualizar estado de produção com próximo passo.

## Exemplo sintético
Puzzle de seis fases: índice global com objetivo de aprendizado de cada uma, FAS-001 detalhada com um espelho e receptor como proposta, FAS-002 a FAS-006 em rascunho. MEC-001 rotação é hipótese até aprovação. Direção visual tem intenção e placeholders; engine pendente impede escolher formato final de assets, não impede documentar o jogo.

## Resolução de paths
Pedido explícito > local_jogo no CLAUDE.md do workspace > defaults pessoais local_* > exatamente uma convenção descoberta no cwd > default documentado docs/jogo/. Paths citados são ilustrativos. Múltiplos candidatos exigem esclarecimento. No Codex, usar AGENTS.md e defaults do RUNTIME.md. Acervo só por configuração explícita e autorização.

## Sistemas e experiência
Mapear intenção, entradas, saídas, estados e dependências dos sistemas. Separar sistemas existentes de inferências propostas. Criar um arquivo por mecânica ou requisito, no endereço que o mapa do índice dá ao prefixo, e deixar os documentos de domínio só com a visão geral: requisitos no mesmo arquivo são marcados juntos quando um deles muda. Declarar IDs/relações confirmadas nos blocos de gdd/ e producao/ conforme `${CLAUDE_PLUGIN_ROOT}/references/continuidade.md`; gerar a primeira baseline apenas com a versão 1 registrada e revisão explícita das fontes e relações. Identificar quem revisou, inclusive se foi o próprio autor. Informar cobertura e lacunas, ou registrar baseline pendente se não houver revisão ou ferramenta (reconciliar recusa rascunho sem versão). UX usa `${CLAUDE_PLUGIN_ROOT}/templates/ux.md`: fluxos, controles, feedback, erro/retomada e acessibilidade verificável. Narrativa registra função na experiência, estados/ramificações, pré-requisitos e vínculo com fases. Inventário de assets deriva desses sistemas/fluxos e fica em `producao/assets.md`, a partir de `${CLAUDE_PLUGIN_ROOT}/templates/assets.md`; não inventar produção concluída.

## Propostas de revisão

Guardar alternativas e propostas de mudança em `propostas/` na base `local_jogo` resolvida, conforme `${CLAUDE_PLUGIN_ROOT}/references/historico.md`. Preservar o ID do requisito original ao incorporar mudança aprovada. Conferir propostas antigas em `gdd/` e apresentar migração para autorização, sem mover arquivos automaticamente; não confundir requisito inicial em hipótese/proposto com cópia alternativa do vigente.
