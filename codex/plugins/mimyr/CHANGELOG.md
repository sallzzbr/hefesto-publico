# Changelog

## 0.2.2 (2026-12-22)

- `MODELOS.md` troca exemplos de modelo, alguns já em retirada no Codex, por critério de escolha por papel e link para a página oficial. Também sai a contagem fixa de plugins. Quem pede um modelo passa a ser orientado a informar o `effort`, porque escolher só o modelo usa o effort padrão dele. A herança da sessão continua sendo o padrão (issue 276).

## 0.2.1 (2026-12-22)

- O relatório do harness mostra `não definido pelo harness (o runtime decide)` quando o step sai sem effort. Antes dizia `herdado da sessão`, o que o harness não tem como saber (issue 275).

## 0.2.0 (2026-12-12)

Usa o perfil resolvido na escrita e revisão, corrige pontuação e torna falhas de extração e acessibilidade mais claras.

- Permite retomar capítulos conferidos para repetir checks e revisão sem sobrescrever prosa. O relatório conserva as declarações de cada escritor ao longo das iterações.
- Interrompe a geração quando o escritor devolve status inválido ou omite o destino, a cobertura dos checks diverge do lote ou um resultado negativo omite falhas. Os scripts contam os arquivos examinados. A checagem de acentos localiza linhas e oferece código de saída específico para achados.
- O índice reconhece horas, links de diretório e módulos sem duração. O SEO prepara o lote antes de gravar e preserva exemplos de HTML no JSON-LD.
- A medição de texto em SVG compõe transformações, interpreta estilos inline e mede texto misto. Informa diagramas sem viewBox ou com medidas não interpretáveis.

## 0.1.18 (2026-12-12)

O dry-run de acentos identifica os arquivos, separa avisos externos aos capítulos selecionados e preserva formas verbais ambíguas. Usa a raiz do curso ao localizar o capítulo com falha de acentuação e mantém avisos externos em leitura.

## 0.1.17 (2026-12-01)

Acompanha a atualização do bridge compartilhado, com a fase das solicitações no relatório de execução.

## 0.1.16

- O runtime compartilhado preserva as respostas originais no histórico do replay.

## 0.1.15

- Sincroniza o bridge compartilhado com suporte aos tipos alternativos de agente do Odin.

## 0.1.14

- Sincroniza o bridge compartilhado que vincula a evidência de retomada do Odin ao run.

## 0.1.13

- Atualiza a cópia compartilhada do bridge Codex que registra a rodada de reforço do Odin em uma interrupção operacional.

## 0.1.12

- Atualiza a cópia do controlador compartilhado que acompanha a distribuição Codex do Mimyr. A alteração trata o relato de unidades paralelas do Odin.

## 0.1.11 — 2026-11-25

- Checks que examinam zero arquivos após a escrita orientam preservar os capítulos, conferir o ambiente e repetir a validação. O relatório distingue esse caso de uma chamada que falhou antes de responder.

## 0.1.10 (2026-11-10)

Paridade com o mimyr 1.1.14: higiene de resíduos de nome, sem mudança de comportamento.

## 0.1.9

Referências operacionais pessoais abstraídas e consumidores atualizados para o contrato de perfil local do autor.

## 0.1.8

- Runtime do bridge: `responder` com `.lock` preexistente falha com diagnóstico (caminho do lock, execução interrompida, conferir o pid e remover manualmente) em vez do erro cru, sem remover o lock sozinho. O schema mede `minLength` e `maxLength` em pontos de código, não em unidades UTF-16.

## 0.1.7

- Runtime respeita CODEX_HOME explícito para defaults, sem ler configuração real por fallback.
- Respeita templates e Python resolvidos, delimita correções por capítulo e recusa verde com falhas.
- Corrige execução direta do bridge em paths com symlink e `--preserve-symlinks-main`.

- Falha mecânica com campo extra `capitulo` não desvia o roteamento por arquivo nem oculta falha fora do escopo.

## 0.1.6 — 2026-11-01

- Perfil desconhecido do controlador é erro de args (antes caía em silêncio no default); acento/caixa normalizados.
- Bridge: diagnostica diretório do run existente, pai ausente ou sem escrita; ignora `__pycache__`, `*.pyc` e `.DS_Store` no fingerprint (scripts Python de shared/ rodados sem `-B` deixavam de recusar a retomada); recusa por fonte alterada lista os arquivos envolvidos e orienta reinstalar a mesma versão em vez de apagar à mão; symlink com nome de cache continua recusado; erro de gravação preserva código e causa e não deixa diretório órfão.
- Decisão 19A do dono (2026-11-03): o `RUNTIME.md` ganha a seção "Perguntas ao usuário". Não se pergunta o que dá para verificar por leitura ou comando, o trabalho que não depende da resposta vem antes, a pergunta necessária é curta e completa, fecha a mensagem e encerra o turno, e nada continua executando depois dela; regra de pergunta da skill ou do contrato de domínio se soma. Teste que trava a instrução escrita (não o comportamento): `codex/tests/runtime-pergunta.test.mjs`, que lê o RUNTIME de cada pacote do marketplace Codex.
- Revisão da decisão 19A (2026-11-03): a regra restringe o fim do turno à pergunta direta; pela ferramenta de interação da sessão a resposta volta no mesmo turno, e nada continua executando antes de ela chegar. Sem a ressalva, a seção contradizia a linha do mesmo `RUNTIME.md` que oferece perguntar pela ferramenta de interação ou por pergunta direta, e proibia seguir depois da resposta. Caso novo por pacote em `codex/tests/runtime-pergunta.test.mjs`.

## 0.1.5 — 2026-09-11

- Revisão de acessibilidade usa melhorar_a11y.py --dry-run: mostra alterações propostas sem escrever no original. A aplicação explícita mantém o modo de correção e idempotência; opção inválida é recusada antes de escrever.

## 0.1.4 — 2026-09-09

- Geração valida objetivo, critérios, IDs e destinos disjuntos antes dos escritores. Relatos de escrita exigem path lexical completo e base explícita; workspaceRoot resolve bases relativas/absolutas. Limite físico de symlinks e efeitos omitidos permanece explícito.

## 0.1.3

Distribuição pública inicial no marketplace v3.18.0. Metadados apontam para o repositório público; pacote autocontido e política nativa de modelos preservados.

## 0.1.2 — 2026-09-08

- Política Codex explícita: herança de modelo/effort, preferência OpenAI por papel e identidade efetiva separada; instruções históricas de modelo não governam esta distribuição.
- Falha operacional encerra o bridge sem fallback legado; respostas e solicitações interrompidas são preservadas para reconciliação. Achados de conteúdo mantêm os gates e tetos.

## 0.1.1 — 2026-09-06

- Recursos compartilhados sincronizados com mimyr 1.1.8. Sincronização do índice preserva a duração de cursos curtos, sem arredondar tempo positivo para zero; reaplicação permanece idempotente.

## 0.1.0 — 2026-09-06

Primeira adaptação Codex. Verificação técnica nesta etapa; avaliação comportamental e publicação seguem o plano do repositório.
