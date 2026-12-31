# Contrato de trabalho TitBits

## Paths e dependências
Leia esta referência antes de qualquer operação. Dados pertencem ao workspace consumidor, nunca a este plugin ou à cópia instalada. Recurso interno é somente leitura. Os paths dos exemplos são defaults ilustrativos, não hardcode.

Para documentos, instruções e tarefas do jogo, workspace significa a **raiz autorizada do jogo**. Identifique-a antes da resolução de paths. Confirme o destino efetivo da pasta e do remoto aplicável. Se a raiz estiver ambígua ou inacessível, esclareça antes de gravar. Não herde configurações ou remoto de um estúdio ou checkout vizinho. Resolva as instruções AGENTS.md e CLAUDE.md, a configuração e os caminhos relativos nessa raiz. Mantenha instruções, configuração, Git e fonte de tarefas do jogo vinculados a essa raiz. Por padrão, mantenha os documentos nela também. Uma base documental externa explicitamente autorizada para o jogo pode continuar em uso apenas para documentos, sem ativar hooks ou aplicar a CLI de continuidade nessa base. Confira cada caminho efetivo, inclusive após resolver links, e respeite os limites da raiz ou da base autorizada correspondente. A única alteração de estúdio prevista neste fluxo é a atualização autorizada do catálogo em seu próprio destino.

Resolva `local_jogo` nesta ordem: pedido explícito do usuário; campo em `## Paths do workspace` do CLAUDE.md; defaults pessoais `~/.claude/titbits/defaults.md`; exatamente um candidato descoberto entre `docs/jogo/` e `design/jogo/`; default `docs/jogo/`. Múltiplos candidatos exigem esclarecimento. No Codex, o RUNTIME.md nativo traduz configuração para AGENTS.md e defaults Codex. Path relativo é relativo ao workspace; não escreva paths pessoais absolutos em conteúdo versionado. Não siga um destino que resolva para dentro do plugin instalado. Recurso obrigatório ausente bloqueia só a operação dependente; `preparar-jogo` é o scaffold explícito.

Endereços fixos na base resolvida:

- `producao/assets.md`: inventário de assets, uma lista só, comum a arte, áudio, UX e produção.
- `gdd/fases/<id>.md`: ficha de cada fase, uma por arquivo, como `gdd/fases/FAS-001.md`.

Antes de criar, procurar a lista ou a ficha que o jogo já tenha em outro lugar. Se houver, continuar nela, apontar a diferença e mover só com autorização. Nunca abrir uma segunda lista.

`local_acervo_jogos` é opcional e só existe quando configurado explicitamente pelo responsável, via pedido, configuração local ou defaults pessoais. Não descubra acervos buscando fora do workspace nem escolha o checkout Hefesto automaticamente. Não criar/mudar defaults pessoais sem solicitação. Sem configuração ou acesso, trabalhar localmente e registrar consolidação pendente. Não inscrever projeto no Munin, mudar ACL, instalar, publicar, fazer commit ou push por efeito destas skills. Munin só complementa recuperação de contexto se disponível e autorizado; documentos do jogo são suficientes.

## Leitura e entrega
1. Resolver paths e ler `projeto.md`, `gdd/README.md`, índices de `historico/` e `aprendizados/`, e as seções relevantes. Para shared knowledge, aplicar primeiro [compartilhamento](compartilhamento.md).
2. Identificar versão e requisitos afetados; separar pedido aprovado de proposta e identificar responsável decisor. GDD em rascunho sem versão (scaffold do preparar-jogo) ainda não tem versão vigente: só o criar-gdd o preenche e registra a versão 1; as demais operações registram versão pendente, sem inventar número. Desconhecido continua pendente; não preencher fato inventado.
3. Consultar tentativas relacionadas por assunto, requisito e ferramenta; citar IDs. Repetição exige registrar condição nova ou objetivo de replicação.
4. Produzir só artefatos da operação e atualizar índice/histórico quando pertinente. Não carregar todos os domínios sem necessidade.
5. Atualizar producao/estado.md como um único resumo vigente: substituir o próximo passo anterior quando resolvido, sem acumular blocos contraditórios. Se o estado anterior tiver valor histórico, movê-lo para o registro relacionado, mantendo links.
6. Entregar: arquivos alterados, versão, decisões/propostas, evidência observada, pendências, próxima ação e responsável. Quando sem escrita, entregar conteúdo copiável com mesmos campos e declarar não persistido.

GDD descreve experiência e comportamento. SPEC descreve implementação do incremento. Plano de produção define ordem e recursos. Fase do jogo é conteúdo, não etapa de desenvolvimento.

## Estados e autoridade
Requisitos: `hipotese`, `proposto`, `aprovado`, `substituido`. Registrar aprovador e referência à aprovação (pedido humano ou faixa de autonomia previamente aprovada). O agente não aprova sua própria proposta nem concede autoridade a si. Projeto pode autorizar ajustes limitados; registrar a regra concreta usada. Aprovação já dada não é perguntada novamente.

Achados de QA não mudam o design: classificam observações e propõem alternativas. Arte/áudio prontos em texto não significam assets gerados. Testes automatizados não provam diversão; playtest pequeno não prova mercado. Não inventar participantes, medições, ferramenta disponível ou aceitação.

## Limites de execução
Sem engine ou estilo global. Sem geradores, MCPs, ferramentas ou APIs presumidos. Hooks consultivos opcionais seguem [continuidade.md](continuidade.md). Sem configuração explícita, não atuam. Não há loop de execução, serviço ou coordenação concorrente. Um escritor por conjunto GDD/histórico; conflito entre escritores exige reconciliar. Se paralelismo não estiver autorizado/disponível, papéis são exercidos sequencialmente. Uma revisão pelo próprio autor não é independente.

## Histórico e retomada
Leia [historico.md](historico.md) para atualizar GDD. No fim de uma tentativa relevante, preencher EXP e resultado observado. Nada relevante novo: registrar que não houve mudança, sem fabricar experimento. Nunca usar conhecimento privado para completar exemplo público, mesmo anonimizado ou generalizado. Templates distribuídos são vazios; exemplos/evals são sintéticos independentes.

## Consistência proporcional
Consultar [continuidade.md](continuidade.md) ao mapear sistemas, alterar GDD ou preparar produção. Profundidade acompanha risco e incremento; documento longo não prova completude, contagem de testes não prova qualidade e hipótese não vira fato. Nenhum mínimo de documentação dispensa evidência essencial para o comportamento prometido. O aviso automático é apoio: verificar relações e histórico explicitamente antes de decidir.

## Caderno visual progressivo

Para apresentar ou revisar design, partir da decisão do marco. Com o pedido de GDD visual ou essa preferência no projeto, usar o modelo caderno.html em modelos/ do jogo, ou o template do pacote, para produzir design.html na base resolvida. Adaptar a edição existente em vez de descartá-la. O HTML é editável. Preservar os IDs, as fichas Markdown e a história como referência das regras. Nenhuma edição visual aprova uma mudança por si só.

Preencher o percurso de uma ação com quadros, controles e consequências. Usar arte autorizada, mockups identificados ou diagramas próprios. Colocar texto alternativo e incluir navegação que funcione no dispositivo de leitura. Cenários ausentes ficam pendentes. Não entregar espaços vazios como direção aprovada. No mapa, ligar cada domínio pertinente à ficha, explicitar lacunas e destacar o que depende de decisão. Verificar o estado mais carregado nas dimensões alvo. Diferenciar teste de layout, simulação e aparelho real.

Organizar dois níveis de leitura. No primeiro, mostrar a decisão, uma jogada completa e a falha. Colocar destino, custo e saldo junto da ação quando aplicáveis. Comparar opções e recomendar uma com critério de teste. No segundo, ligar o mapa a fichas internas por ID, com regra, exemplo, responsável, estado e volta ao mapa. Manter no projeto os vínculos entre Markdown e edição visual. Na tela estreita, oferecer recortes ampliados e repetir em texto o que depende de rótulos pequenos.

Para envio avulso ou leitura no celular sem checkout, preparar um único HTML autossuficiente por padrão. Incorporar ilustrações autorizadas e fichas essenciais, com âncoras internas. Se houver dependências locais na edição de trabalho, preservar o original e gerar uma cópia portátil da mesma revisão. Não embutir dados privados além do escopo autorizado. Testar a cópia isolada, sem rede nem arquivos vizinhos, na largura mínima de leitura. Conferir imagens, cada link nos dois sentidos, IDs únicos, rolagem horizontal e legibilidade. Sem navegador, declarar o limite e registrar o que foi conferido estaticamente.

Na mudança de versão, conferir regra, imagem e exemplo contra os requisitos revisados. Sinalizar edição desatualizada até reconciliar. Quando solicitado, derivar o PDF da mesma edição, conferir cortes e testar links. Sem ferramenta, declarar exportação pendente. A conferência de relações não cobre HTML, imagens ou PDF.

Quando houver entrega remota autorizada, conferir destino privado, revisão efetiva, acesso do leitor e correspondência com a versão local. Distinguir documento, código, build usada e aceite humano. Se o leitor não acessa o repositório, oferecer arquivo direto ou endereço privado autorizado. Não ampliar a audiência nem publicar por efeito de atualizar o GDD.
