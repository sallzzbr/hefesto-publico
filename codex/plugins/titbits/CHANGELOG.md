# Changelog

## 0.4.0

- Abertura assistida com primeiro marco, fonte de tarefas local ou GitHub opcional, conferência de destino privado e retomada por recibos. O planejamento aproveita o contrato do Odin quando disponível.
- Pesquisa de variantes e cena de referência antes de produzir conteúdo. O modelo de GDD ganha um caderno HTML progressivo com uma ação completa, cobertura por domínio e revisão de evidências.
- Abertura na raiz do jogo, retomada de lotes interrompidos por sessão e marcadores compatíveis com Odin. O caderno para leitura avulsa reúne jogada ilustrada e fichas navegáveis no mesmo HTML.
- Preparação local e entrega remota continuam separadas. Sem mudança de formato das relações, instalação automática ou publicação por hook.

## 0.3.0 (2026-12-23)

- `verificar` e `reconciliar` rodam também quando a pasta do plugin é acessada por symlink. Antes terminavam sem escrever nada e com código 0, que significa "sem alterações".
- Bloco com nome parecido com `titbits-relacoes` (com acento, no singular ou com sublinhado) e campo desconhecido no nó ou na relação são recusados. A mensagem traz o arquivo e, conforme o caso, a linha do bloco ou o ID e o nome do campo. Projeto que já tinha um bloco assim, ignorado em silêncio até aqui, recebe `nao_avaliado` e código 2 até a correção.
- A saída ganha duas listas: `sem_id`, com os documentos de `gdd/` e `producao/` sem ID, e `avisos`, com os arquivos `.MD` e `.markdown`, que não são lidos. Elas não mudam o código de saída, e `reconciliar` as mostra no stderr. O contexto dos hooks leva só as contagens, e pode alertar uma vez a mais logo depois da atualização.
- O modelo de GDD orienta um arquivo por mecânica ou requisito. A conferência compara o arquivo inteiro, então mudar uma mecânica marcava também as outras do mesmo arquivo. GDD antigo com vários IDs por arquivo continua aceito. `preparar-jogo` copia também esse modelo para o jogo, porque a referência de continuidade aponta para ele.
- O inventário de assets tem endereço único, `producao/assets.md`, e cada fase tem a sua ficha em `gdd/fases/<id>.md`. Contrato, skills e agentes citam os mesmos caminhos.

## 0.2.4

- Limita a retenção de caches, preserva temporários preexistentes em caso de colisão, separa relatórios do inventário e restringe QA a leitura. O guia identifica a memória externa como opcional e indica a versão pelo manifesto.

## 0.2.3

- Separa propostas de revisão em propostas/, mantendo hashes no inventário sem duplicar nós vigentes. Diagnostica gdd/propostas e IDs duplicados com caminhos, orientando migração autorizada sem mover arquivos. Testes executam as duas distribuições.

## 0.2.2

- Defaults respeitam CODEX_HOME explícito, sem fallback para configuração real em sessões isoladas.
- Normaliza local_jogo com ./ inicial e / final; remove o prazo do hook da CLI sem reduzir limites de inventário; cobre os comandos reais dos hooks.

## 0.2.1
- Índice do GDD criado pelo preparar-jogo nasce em estado rascunho e sem versão; o criar-gdd o preenche no lugar e registra a versão 1, sem gerar revisão 2 proposta sobre o template vazio (achado TB-1).
- Continuidade aceita o rascunho sem versão: verificar e hooks informam o motivo sem acusar fonte inconsistente, reconciliar não gera baseline antes da versão 1 e, com baseline existente, a falta de versão vira divergência de versão. Linha de versão malformada continua erro.
- Índices com versão de projetos 0.2.0 continuam aceitos; preencher no lugar o template legado com versão 1 exige confirmação do responsável.
- Decisão 19A do dono (2026-11-03): o `RUNTIME.md` ganha a seção "Perguntas ao usuário". Não se pergunta o que dá para verificar por leitura ou comando, o trabalho que não depende da resposta vem antes, a pergunta necessária é curta e completa, fecha a mensagem e encerra o turno, e nada continua executando depois dela; regra de pergunta da skill ou do contrato de domínio se soma. Vai no RUNTIME próprio do pacote, que não é cópia do genérico. Teste que trava a instrução escrita (não o comportamento): `codex/tests/runtime-pergunta.test.mjs`, que lê o RUNTIME de cada pacote do marketplace Codex.
- Revisão da decisão 19A (2026-11-03): a regra restringe o fim do turno à pergunta direta; pela ferramenta de interação da sessão a resposta volta no mesmo turno, e nada continua executando antes de ela chegar. Mesma redação dos outros pacotes, para a regra comum não divergir: a sessão também pode ter ferramenta de interação. Caso novo por pacote em `codex/tests/runtime-pergunta.test.mjs`.

## 0.2.0
- Relações derivadas e baseline persistente com inspeção de impactos; reconciliação exige revisão dos documentos afetados inalterados ou confirmação explícita, válida apenas com baseline existente.
- Correções de continuidade: raiz do workspace fixada por identidade, exemplos cercados ignorados pelo parser, prazo compartilhado até a inspeção e novo alerta após transição limpa.
- Hooks consultivos opcionais de retomada e alerta, sem bloqueio ou escrita de decisões.
- Skills planejar-prototipo e preparar-lancamento; UX, acessibilidade, assets e retrospectiva integrados.
- Migração explícita preserva projetos 0.1 e privacidade. Compatibilidade nativa depende de validação dos eventos nos runtimes usados.

## 0.1.0

- Primeira versão: nove skills e seis contratos de papéis para GDD, direção audiovisual, produção, playtest e aprendizado local/privado.
- Templates e exemplos sintéticos; sem hooks, executor próprio ou dados de projetos.
