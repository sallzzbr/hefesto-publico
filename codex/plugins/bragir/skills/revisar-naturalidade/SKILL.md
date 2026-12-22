---
name: revisar-naturalidade
description: "Use quando o usuário pedir para revisar a naturalidade de um rascunho, deixar o texto mais humano, tirar cara de IA ou preservar sua voz em artigos, posts e outras comunicações."
---

# Revisar naturalidade

Na primeira utilização, leia `../../RUNTIME.md` e
`../../shared/skills/revisar-naturalidade/CONTRATO.md`. O runtime governa paths e autorização;
o contrato governa a revisão editorial.

## Finalidade e leitura cega

Na chamada de divulgação, confira se a abertura liga o motivo do autor ao convite e ao link.
Remova a história recontada, perguntas equivalentes que repetem a provocação, exemplos ou promessas
que o autor não forneceu e emojis sem apoio no pedido ou no perfil. No resumo,
preserve o argumento e a síntese solicitada. Quando o original estiver disponível, confira por
contagem que o resumo tem menos palavras que ele; se não tiver, corte, e não devolva um resumo
mais longo que o recebido. Não imponha formato. Em revisão pontual, mantenha
literalmente os trechos já aprovados. Sem teto de palavras no pedido, priorize fluidez e português
correto, sem passar desse limite no resumo, inclusive em registro informal.

Se o usuário pedir leitura cega, use dois leitores independentes em contextos novos, quando
disponíveis e autorizados. Compartilhe só o rascunho autorizado e peça que cada um devolva a tese
entendida e o trecho que a sustenta. Oculte briefing, tese aprovada e resposta do outro leitor.
Compare as duas leituras com a tese aprovada só depois de recebê-las. Se faltarem leitores,
explique a limitação e entregue a pergunta para leitura externa. Não simule independência.

Se concorrerem perfis locais preenchidos, pergunte qual perfil usar antes de continuar.

## Fluxo nativo

1. Receba rascunho, objetivo, canal e público. Pedido de diagnóstico entrega só diagnóstico.
2. Resolva `local_voz` pela cadeia de [escrever-como-autor](../escrever-como-autor/SKILL.md), sem executar o escritor: o perfil
   pessoal `<CODEX_HOME>/hefesto/bragir/perfil-de-voz.md` (com `CODEX_HOME` definido e não vazio; senão `~/.codex/hefesto/bragir/perfil-de-voz.md`) é o último nível.
   Leia um único perfil preenchido. Sem perfil do autor, informe que a revisão não está
   calibrada à sua voz; ofereça `analisar-voz` para obter um perfil preenchido.
3. Faça a menor revisão útil de ritmo, clareza e expressão. Preserve fatos, opinião,
   hipóteses e incertezas; diferencie regra documentada de restrição aplicada no código.
4. Entregue no formato pedido, com até três justificativas quando cabíveis. Texto já adequado
   pode permanecer igual. Não prometa autoria humana, alcance ou aprovação por detector de IA.

Perfis, amostras e feedback ficam no workspace. Não escreva no cache nem registre memória
automaticamente. Não chame o escritor de volta nem apresente autocorreção como revisão independente.
