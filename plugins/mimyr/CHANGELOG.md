# Changelog — mimyr

## 1.3.1 (2026-12-24)

- Texto de ajuda do `checar_svg_overflow.py` revisado. O resultado do script não muda.
- `transcrever.py`: a segunda transcrição para o mesmo destino é recusada na hora, antes de carregar o modelo, e quem falha só apaga o que pôs no arquivo. Antes, as duas gravavam juntas, e a que falhasse apagava o texto da outra. Se alguém tirar o arquivo do lugar no meio, o texto ainda vai para o destino; se outro o ocupou, vai para um arquivo ao lado, e a mensagem diz qual.

## 1.3.0 (2026-12-23)

Corrige os 17 achados do Mimyr na revisão do repositório (issue 299).

- **O corretor de acentos não reprova mais palavra certa.** A que existe com e sem acento (por/pôr, mas/más, valida/válida, pais/país) sai como aviso e nunca é gravada. Endereço, e-mail, caminho e texto em `<kbd>`, `<samp>` e `<var>` ficam como estão. `--ignorar` dispensa palavra que alguém já conferiu; no harness, o arg é `palavrasConferidas`.
- **Página antiga não trava capítulo novo.** Travessão e SVG aceitam `--arquivo`: só os capítulos do run reprovam, e o resto do curso vira aviso. A decisão sobre travessão sai do perfil de voz e vai no arg `proibirTravessao`; sem ela o check não roda e `avisos` registra a falta. A pasta `fonts/` entrou na preparação do curso, com o nome que o check de SVG lê.
- **Todo desfecho mostra cada capítulo.** Validada a estrutura, o relato traz `escrito`, `revisado` e os achados em aberto, também os não bloqueantes. Posição e links anterior/próximo contam dentro do módulo, na ordem do índice dele, que passa a ser feito depois da estrutura aprovada; capítulo fora do índice ou em outra ordem sai em `avisos`.
- **SEO:** o JSON-LD feito à mão fica na página, com aviso quando repete o tipo do gerado. Canonical e metadados de Twitter que já existem acompanham o manifesto, e a troca de canonical sai como aviso.
- **Travessão:** perto de pontuação ele sai sem virar vírgula, e o que não tem troca segura fica como está e é listado para decisão humana.
- **SVG:** bold é medido como 700, o peso que falta usa o mais próximo da mesma família, curso sem Inter é medido com a fonte que ele tem, e texto que não dá para medir sai como não medido, com saída 1.
- **Transcrição e DOCX:** `transcrever.py` cria o destino antes de carregar o modelo, e uma transcrição interrompida não barra a próxima. `extract_docx.py` traz as notas de rodapé e de fim, lê cada caixa de texto uma vez e ignora definição de tabulação.
- Os scripts de SEO e de índice rodam no Python 3.9, que é o `python3` do macOS.
- **A `gerar-curso` sobrevive a uma compactação da conversa.** Portões, desfechos, proibições e onde ler cada fase cabem no `SKILL.md`; o detalhe foi para `references/`, um arquivo por fase.

## 1.2.1 (2026-12-22)

- Os três agentes deixam de herdar os conectores MCP da sessão, e o mecânico também a lista de skills (issue 273). O escritor e o revisor mantêm as skills porque podem precisar do Bragir para aplicar ou resolver a voz. Fonte de capítulo que só existe num conector precisa virar arquivo do workspace antes do run.
- O relatório do harness mostra `não definido pelo harness (o runtime decide)` quando o step sai sem effort. Antes dizia `herdado da sessão`, o que o harness não tem como saber (issue 275).

## 1.2.0 (2026-12-12)

Usa o perfil resolvido na escrita e revisão, corrige pontuação e torna falhas de extração e acessibilidade mais claras.

- Permite retomar capítulos conferidos para repetir checks e revisão sem sobrescrever prosa. Divergências entre id e arquivo na revisão suspendem a reescrita. O relatório conserva as declarações de cada escritor ao longo das iterações.
- Interrompe a geração quando o escritor devolve status inválido ou omite o destino, a cobertura dos checks diverge do lote ou um resultado negativo omite falhas. Os scripts contam os arquivos examinados. A checagem de acentos localiza linhas e oferece código de saída específico para achados.
- O índice reconhece horas, inclusive decimais, links de diretório e módulos sem duração. O SEO prepara e codifica o lote em UTF-8 antes de gravar e preserva exemplos de HTML no JSON-LD.
- A medição de texto em SVG compõe transformações, interpreta estilos inline e distingue trechos deslocados na mesma linha. Informa diagramas sem viewBox ou com medidas não interpretáveis.

## 1.1.16 (2026-12-12)

O dry-run de acentos identifica os arquivos, separa avisos externos aos capítulos selecionados e preserva formas verbais ambíguas. Usa a raiz do curso ao localizar o capítulo com falha de acentuação e mantém avisos externos em leitura.

## 1.1.15 — 2026-11-25

- Checks que examinam zero arquivos após a escrita orientam preservar os capítulos, conferir o ambiente e repetir a validação. O relatório distingue esse caso de uma chamada que falhou antes de responder.

## 1.1.14 (2026-11-10)

Higiene do espelho público: resíduos de nome removidos do CHANGELOG e do teste de contrato. Sem mudança de comportamento das skills.

## 1.1.13

Referências operacionais pessoais abstraídas e consumidores atualizados para o contrato de perfil local do autor.

> Histórico anterior à 1.1.6 vive nos commits do repositório privado; o espelho público nasce
> com histórico fresco a cada release, e este arquivo é o que sobrevive à travessia.

## 1.1.12

- Respeita templates e Python resolvidos, delimita correções por capítulo e recusa verde com falhas.

- Falha mecânica com campo extra `capitulo` não desvia o roteamento por arquivo nem oculta falha fora do escopo.

## 1.1.11 — 2026-11-01

- **Perfil fora do enum não cai mais em silêncio no econômico.** "Máximo" (acento/caixa) é normalizado; valor desconhecido é erro de args antes de qualquer agente. Antes, um typo rodava com 1 lente e escritores sequenciais e fechava verde sem registro (achado MIMYR-01 da revisão geral de 2026-11-01).

## 1.1.10 — 2026-09-11

- Revisão de acessibilidade usa melhorar_a11y.py --dry-run: mostra alterações propostas sem escrever no original. A aplicação explícita mantém o modo de correção e idempotência; opção inválida é recusada antes de escrever.

## 1.1.9 — 2026-09-09

- Geração valida objetivo, critérios, IDs e destinos disjuntos antes dos escritores. Relatos de escrita exigem path lexical completo e base explícita; workspaceRoot resolve bases relativas/absolutas. Limite físico de symlinks e efeitos omitidos permanece explícito.

## 1.1.8 — 2026-09-06 (correções dos testes Codex)

- Sincronização do índice preserva a duração de cursos curtos, sem arredondar tempo positivo para zero; reaplicação permanece idempotente.

## 1.1.7 — 2026-09-05 (preparação para teste Claude)

- Sidebar valida todos os índices e destinos antes da primeira escrita; recusa caminhos inseguros e destinos inválidos, preservando idempotência.
- `name` explícito em todas as skills, alinhado ao diretório.

## 1.1.6 — 2026-09-02 (harness com teto de concorrência e relatório honesto)

Correções da auditoria adversarial de 2026-09-01.

- **Teto de concorrência** no harness `curso.mjs`: `PARALELO_MAX = 4` escritores simultâneos
  nos perfis paralelos (antes, um curso de 12 capítulos disparava 12 escritores de uma vez).
- **Relatório de modelo efetivo por execução** (`registrarExec`), portado do hermes 1.0.1:
  fallback tardio não re-rotula step que já rodou no tier certo.
- `scripts/checar_svg_overflow.py`: a ajuda embutida mandava rodar `tools/…`; o arquivo vive
  em `scripts/`.
- README: o link do repositório de origem apontava para o perfil do GitHub (repo privado).
