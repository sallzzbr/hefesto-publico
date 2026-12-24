# Runtime Codex do Hefesto

Leia este arquivo antes do contrato de domínio. Ele governa a execução das skills deste pacote no Codex. Os recursos em `shared/` são cópias verificadas da distribuição Claude; suas regras de domínio continuam valendo, mas as instruções nativas desta distribuição governam ferramentas, paths, modelos e despacho.

## Localização e recursos

- Resolva a raiz do pacote a partir do arquivo da skill carregada: dois diretórios acima de `skills/<nome>/SKILL.md`. Nos comandos, `PLUGIN_DIR` representa esse caminho real, entre aspas, e não uma variável fornecida pelo Codex. Descubra o caminho antes de executar.
- Resolva links relativos ao arquivo que os contém. `../../shared/` dentro de uma skill aponta para os recursos empacotados. Nunca presuma checkout deste repositório na máquina de quem instalou.
- Nas referências legadas, `${CLAUDE_PLUGIN_ROOT}` significa a raiz `shared/` deste pacote **somente para localizar recursos**. Todo `skills/<nome>/SKILL.md` legado foi copiado como `skills/<nome>/CONTRATO.md`; traduza esse sufixo ao ler referências. Não tente executar o contrato como outra skill.
- Nas referências legadas, `CLAUDE.md` significa `AGENTS.md` do workspace, e defaults pessoais se resolvem em `<CODEX_HOME>/hefesto/<plugin>/defaults.md` quando `CODEX_HOME` estiver definido e não vazio; caso contrário, em `~/.codex/hefesto/<plugin>/defaults.md`. A regra vale tanto para leitura quanto para escrita. Com raiz explícita, arquivo ausente não autoriza fallback para a configuração real. Não leia configurações Claude como defaults Codex.
- Paths de dados: pedido explícito do usuário > campos `local_*` em `## Paths do workspace` de `AGENTS.md` > defaults Codex > exatamente um candidato descoberto no workspace > default do domínio. Mais de um candidato exige esclarecimento. Dependência obrigatória ausente bloqueia, salvo scaffold solicitado.
- Personas, dados financeiros, cursos, relatórios, briefs e estado de execução pertencem ao workspace ou ao armazenamento escolhido pelo usuário. Não escreva no pacote instalado. Para analisar recursos Python sem produzir cache no pacote, use `python -B` ou `PYTHONDONTWRITEBYTECODE=1`.

## Ferramentas e autorização

Use ferramentas disponíveis nesta sessão para leitura, escrita, terminal, navegação e conectores. Chamadas legadas `Workflow`, `SlashCommand` e `AskUserQuestion` descrevem intenções, não ferramentas exigidas no Codex. Use a skill nativa pelo nome e suas instruções; faça perguntas com a ferramenta de interação disponível ou uma pergunta direta.

Use apenas subagentes realmente disponíveis e permitidos pelas instruções da sessão. No Codex, o subagente herda por padrão a conversa inteira. Todo papel que exige contexto separado, como revisor, confirmador ou pesquisador, ou que tem modelo ou esforço pedido, é despachado com `fork_turns: "none"` quando o campo existir e com brief completo: pedido, evidências, paths reais, limites e formato da resposta. Quando um contrato exigir revisão independente, faça-a em um contexto separado; se isso não estiver disponível, registre a revisão como pendente, sem simular independência. Execução solo só vale onde o contrato permitir e deve ser declarada. Não interprete uma lista de ferramentas legada como concessão de acesso.

Se um subagente cair por rede, limite de uso ou interrupção, confirme que ele terminou e confira o que ficou gravado. O mesmo pedido pode ser reenviado quando o papel só lê ou quando dá para provar que nada foi gravado. Na dúvida, ou se algo foi gravado, trate como erro: avise e não repita. Geração paga ou mudança em serviço externo que ficou sem resposta é sempre dúvida.

Antes de um papel de agente, leia `shared/agents/<papel-sem-prefixo>.md` quando existir. Preserve as responsabilidades e restrições de domínio. Ignore bindings Claude do frontmatter e instruções de modelo, effort e fallback também no corpo; aplique a seção Modelos abaixo e as capacidades efetivas da sessão. Um revisor não altera o artefato que revisa.

Reaproveite autorização explícita já dada pelo usuário. Para mutação externa ainda não autorizada, prepare o resultado verificável e obtenha aprovação antes de executar. Hestia mantém journal, reconciliação e idempotência; Hermes mantém os portões de ideia e orçamento antes da produção paga. Falta de conector, credencial ou gerador é dependência ausente, nunca sucesso presumido. Não instale dependências, configure contas ou publique automaticamente.

## Perguntas ao usuário

Não pergunte o que dá para verificar por leitura ou comando: verifique e informe o resultado em uma linha. Pergunte só o que pede decisão, preferência, autorização ou informação que só o usuário tem. Faça antes da pergunta todo o trabalho que não depende da resposta. A pergunta necessária é curta e completa, com contexto, opções e recomendação, sem depender de mensagem anterior. Feita como pergunta direta, ela fecha a mensagem e encerra o turno; feita por ferramenta de interação da sessão, a resposta volta no mesmo turno. Depois da pergunta, não continue executando ferramentas, agentes ou passos antes de a resposta chegar, e não a presuma. Regra de pergunta própria de uma skill ou do contrato de domínio se soma a esta.

## Modelos

Por padrão, herde modelo e esforço de raciocínio da sessão, sem transportar os defaults históricos dos controladores. Preferência explícita por papel é opcional. Se a sessão não puder atendê-la, avise e espere a decisão: não troque modelo nem esforço em silêncio. Num run de controlador, siga o `MODELOS.md`, que manda enviar `erro`. Identidade efetiva só é registrada quando informada pelo executor. Perfis de domínio preservam rigor e lotes.

Se o pacote tiver `MODELOS.md` ao lado deste arquivo, leia-o antes de despachar agentes. Se tiver `CONTROLADORES.md`, leia-o antes de usar `runtime/bridge.mjs` ou, no Odin, `runtime/odin.mjs`: ele traz o protocolo do run.
