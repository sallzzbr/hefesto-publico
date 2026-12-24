# Changelog

## 0.3.1 (2026-12-24)

- Revisor, confirmador, pesquisador e papel com modelo ou esforço pedido são abertos sem a conversa herdada (`fork_turns: "none"`), com brief completo. Com ela, o revisor lia o resultado de quem escreveu e a ferramenta recusava trocar modelo ou esforço (issue 303).
- Subagente que cai por rede, limite de uso ou interrupção não encerra mais o run por regra. O mesmo pedido pode ser reenviado quando o papel só lê ou quando dá para provar que nada foi gravado, e as respostas já aceitas continuam valendo. Na dúvida, ou se algo foi gravado, continua `erro`. Geração paga ou mudança em serviço externo que ficou sem resposta é sempre dúvida.
- O protocolo do bridge e a recuperação manual saíram do `RUNTIME.md` para o `CONTROLADORES.md`. O `RUNTIME.md` manda lê-lo antes de usar o bridge. A mensagem de trava presa também leva a ele e manda guardar o arquivo com outro nome, em vez de apagar.
- A pasta do run passa a ser pedida fora do Git, porque guarda argumentos e respostas.
- `gerar-curso`: a referência de execução segue as duas regras acima. Antes ela não falava da conversa herdada, mandava enviar `erro` em qualquer falha e deixava repetir um efeito depois de só conferir o arquivo.
- O texto nativo não copia mais número de regra (tempos, piso e teto de chamadas): manda ler o contrato. `revisar-capitulo` só roda o corretor de travessão quando o perfil proíbe travessão ou a pessoa pede, e `gerar-curso` cita a retomada de capítulo sem reescrever. Check, lente ou confirmador que não respondeu segue a regra da queda antes de encerrar o run.
- Texto de ajuda do `checar_svg_overflow.py` revisado. O resultado do script não muda.
- `transcrever.py`: a segunda transcrição para o mesmo destino é recusada na hora, antes de carregar o modelo, e quem falha só apaga o que pôs no arquivo. Antes, as duas gravavam juntas, e a que falhasse apagava o texto da outra. Se alguém tirar o arquivo do lugar no meio, o texto ainda vai para o destino; se outro o ocupou, vai para um arquivo ao lado, e a mensagem diz qual.

## 0.3.0 (2026-12-23)

Corrige os achados do Mimyr na revisão do repositório que valem para o Codex (issue 299).

- **O corretor de acentos não reprova mais palavra certa.** A que existe com e sem acento (por/pôr, mas/más, valida/válida, pais/país) sai como aviso e nunca é gravada. Endereço, e-mail, caminho e texto em `<kbd>`, `<samp>` e `<var>` ficam como estão. `--ignorar` dispensa palavra que alguém já conferiu; no harness, o arg é `palavrasConferidas`.
- **Página antiga não trava capítulo novo.** Travessão e SVG aceitam `--arquivo`: só os capítulos do run reprovam, e o resto do curso vira aviso. A decisão sobre travessão sai do perfil de voz e vai no arg `proibirTravessao`; sem ela o check não roda e `avisos` registra a falta. A pasta `fonts/` entrou na preparação do curso, com o nome que o check de SVG lê.
- **Todo desfecho mostra cada capítulo.** Validada a estrutura, o relato traz `escrito`, `revisado` e os achados em aberto, também os não bloqueantes. Posição e links anterior/próximo contam dentro do módulo, na ordem do índice dele, que passa a ser feito depois da estrutura aprovada; capítulo fora do índice ou em outra ordem sai em `avisos`. Se o run cai por falha operacional, o relato vem em `continuacao`.
- **SEO:** o JSON-LD feito à mão fica na página, com aviso quando repete o tipo do gerado. Canonical e metadados de Twitter que já existem acompanham o manifesto, e a troca de canonical sai como aviso.
- **Travessão:** perto de pontuação ele sai sem virar vírgula, e o que não tem troca segura fica como está e é listado para decisão humana.
- **SVG:** bold é medido como 700, o peso que falta usa o mais próximo da mesma família, curso sem Inter é medido com a fonte que ele tem, e texto que não dá para medir sai como não medido, com saída 1.
- **Transcrição e DOCX:** `transcrever.py` cria o destino antes de carregar o modelo, e uma transcrição interrompida não barra a próxima. `extract_docx.py` traz as notas de rodapé e de fim, lê cada caixa de texto uma vez e ignora definição de tabulação.
- Os scripts de SEO e de índice rodam no Python 3.9, que é o `python3` do macOS.
- O contrato da `gerar-curso` traz portões, desfechos, proibições e onde ler cada fase; o detalhe foi para `references/`, um arquivo por fase.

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
