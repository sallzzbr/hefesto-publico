# Portão 1: aprovação da ideia

> Leia antes de montar a ficha da ideia. Os critérios de cada campo estão em `references/portao-de-ideia.md`.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## 🚦 Portão 1 — ideia (BLOQUEANTE, antes de qualquer imagem)

**Inversão obrigatória:** primeiro UMA ideia clara, depois a ordem de leitura, **só então** a
composição. Nunca comece pelo template/layout e encaixe uma frase dentro dele — é assim que
sai peça tecnicamente correta e sem ideia nenhuma.

Este portão é **texto puro**. Zero chamada de API de imagem antes do OK humano: nem rough "só
pra ilustrar", nem mockup, nem candidato. O estágio A **gera roughs** — invocar o harness com
este portão fechado é violação do fluxo, não atalho.

**Quem segura o portão é você, com uma rede embaixo:** o harness não lê a ficha, mas o
*briefing interrogado* do diretor recusa (`bloqueado`, antes de qualquer rough, custo zero) o
brief que chega sem observação humana, sem headline aprovada nos 4 testes ou sem hierarquia de
leitura. A rede pega o esquecimento; ela **não** substitui o OK humano na ficha — o diretor
julga o que está escrito no brief, não se um humano aprovou.

Apresente ao humano a **ficha da ideia**, estes 8 campos, nesta ordem (critério de aceite de
cada campo, testes de copy, teto de elementos e formato do artefato em
`references/portao-de-ideia.md`):

1. **Objetivo do anúncio** — efeito concreto que a peça precisa causar (não "vender mais").
2. **Estágio do funil** — topo/meio/fundo, e o que isso permite e proíbe na peça.
3. **Observação humana que fundamenta a ideia** — comportamento observável, situação
   cotidiana, contradição ou característica reconhecível. Cumplicidade sem verdade específica
   não é observação. Cite o achado do dossiê do segmento que a sustenta
   (`hermes:pesquisar-antes-de-criar`); sem dossiê, só com "sem pesquisa" dito pelo humano.
4. **Headline** — uma só, já aprovada nos quatro testes de copy (troca do termo definidor,
   fala humana, "e daí?", verdade comercial). Em variação controlada que não testa a frase, entra a
   headline do pai, idêntica. Se ela reprova em algum teste, mostre qual e deixe o humano decidir; a
   decisão de mantê-la vai escrita na ficha e no brief. Promessa falsa não passa em caso nenhum.
5. **Produto exibido** — qual produto real aparece e como.
6. **Hierarquia de leitura** — 1º/2º/3º: o que é entendido primeiro, o que completa ou muda o
   significado, onde entram produto e ação. A maior informação da peça carrega o significado
   principal — não se aumenta expressão vazia por parecer punchline.
7. **Esboço textual da composição** — wireframe em palavras (blocos, posições, ordem). Sem
   imagem.
8. **Justificativa de cada elemento** — por que cada bloco existe e ocupa o espaço que ocupa.
   Área que não destaca produto, mensagem ou ação sai do esboço.

Aprovado, grave a ficha em `marketing/registry/criativos/<stem-do-brief>__ideia.md`
(`aprovada_em` preenchido) **e** consolide os 8 campos no próprio brief (`briefPath`) — o
harness lê o brief; ideia que não está no brief não chega no diretor de arte.

Reprovou em qualquer campo → volta pra **ideia**, não pra composição. Campo vago = portão
fechado; não se avança "preenchendo depois".
