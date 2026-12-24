# Fallback sequencial, sem multi-agente

> Leia quando não houver opt-in ou a tool Workflow.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.
> `baseRef` é sempre o SHA completo da origem aprovada.

## 🔁 Fallback sem multi-agente (sem opt-in ou sem a tool Workflow)

O protocolo não muda; só o paralelismo. Execute você mesmo, sequencial, na branch de trabalho:

0. Validar o contrato com `spec-ids.mjs <spec> --quality` e aplicar `references/quality-contract.md`
   no planejamento, implementação e revisão. Registrar evidência por check, inventário e
   decomposição; declarar autorrevisão sem atribuir independência a este fallback.
1. 🔴 Portão TDD: escrever os testes de TODOS os critérios, classificados pela coluna `Tipo` da
   SPEC em reprodução e preservação, cada um com comando próprio; rodar um a um e confirmar
   reprodução vermelha por asserção e controles verdes (teste de reprodução que nasce verde é
   suspeito: critério já atendido → cortar; teste inútil → reescrever). Implementação já
   presente: medir o vermelho numa cópia da base (`scripts/copia-base.mjs criar <baseRef>`),
   nunca reverter a worktree; base que não pode ser medida → rebaseline declarado no Log.
   Erro de import, sintaxe ou infraestrutura não é vermelho. A exceção é o import direto, pelo
   teste de reprodução, de módulo novo declarado numa unidade e ausente na base e na worktree, que
   pode ser conferido com `scripts/modulo-ausente.mjs <baseRef> <teste> '<comando>'` (em Python,
   `procurado` diz em que pastas do projeto o import é buscado, e só conta o arquivo declarado numa delas).
   Função nova em módulo que já existe: importe o módulo inteiro e afirme primeiro que ela existe, para a
   falha sair por asserção.
   Sem vermelho, nada de implementação:
   a exceção humana (`autorizacoesTdd`) é arg do harness e não vale neste fallback, nem com as
   lentes do perfil uma por vez; sem o harness no perfil `maximo`, a entrega fica bloqueada no
   portão (regra canônica em `references/escada-ponytail.md`).
2. Implementar unidade a unidade seguindo `references/autoria-de-codigo.md`
   e as regras ponytail (P1–P18). Decidir o desenho local e preservar os testes. Levar ao humano
   mudanças de contrato, dependência ou comportamento aprovado, com opções e trade-offs.
3. Validações do projeto + testes da spec + comandos e inventário de qualidade, sem cache destes últimos.
   Rodar cada comando em separado, todos mesmo depois de uma falha, e registrar código de saída e resultado.
4. Autorrevisão: ler o diff inteiro (`scripts/inspecionar-git.mjs diff`, com `--parte <N>` quando vier índice),
   registrar os arquivos lidos e aplicar as lentes do perfil, uma por vez, tentando refutar
   (`references/protocolo-revisao-adversarial.md`); finding sem arquivo:linha + cenário é
   descartado; plausível é confirmado antes de retrabalho; afirmação mecânica (uso único, nenhum
   chamador) é recontada com a busca.
5. Não fechou → próxima iteração (máx 3); estourou → escalar com diagnóstico.

Registre **revisão independente pendente** depois da autorrevisão. Vincule ao Log a
revisão humana no PR ou o parecer de outro contexto autorizado conforme `references/quality-contract.md`.
