---
name: revisar-naturalidade
description: "Review editorial drafts. Use when o usuário pedir para revisar a naturalidade, deixar mais humano, tirar cara de IA, evitar texto genérico ou preservar a própria voz em artigos, posts e outras comunicações."
---

# Revisar naturalidade

Revisar é preservar o raciocínio do autor e melhorar sua expressão. Naturalidade depende do
contexto e da voz; não é uma pontuação nem prova de autoria humana.

## Input

Receba o rascunho, objetivo, canal e público. Use o contexto já informado; pergunte apenas pelo
que muda a revisão. Sem rascunho, peça o texto. Pedido de diagnóstico entrega só diagnóstico.

## Antes de revisar

Resolva `local_voz` pela mesma cadeia declarada em `escrever-como-autor`: configuração do
workspace, defaults do usuário, convenção descoberta, o perfil pessoal
`~/.claude/bragir/perfil-de-voz.md` como default documentado. Os paths são resolvidos, nunca hardcoded. Leia [a resolução de voz de `escrever-como-autor`](${CLAUDE_PLUGIN_ROOT}/skills/escrever-como-autor/) sem executar a escrita. Se concorrerem, pergunte qual perfil usar.
Use um único perfil preenchido; não mescle perfis. Instruções explícitas desta entrega prevalecem.

Sem perfil do autor, informe em uma frase: a revisão trata de clareza e naturalidade, sem
calibração autoral. Ofereça `analisar-voz` para obter um perfil preenchido. Persona calibra público, não substitui voz.

Identifique tese, fatos, opiniões, hipóteses e limites da entrega. Em compartilhamentos,
separe a legenda autoral do texto de terceiros. Um rascunho assistido por IA não é, por si só,
amostra comprovada da voz do autor.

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

## Fluxo

1. Leia o texto inteiro. Localize problemas reais de ritmo, clareza e voz: repetição,
   abstração sem explicação, promessa vaga, transição pronta, ressalva que quebra o argumento
   ou cadência uniforme. Julgue pelo efeito na leitura, não por palavras isoladas.
2. Faça a menor revisão útil. Desenvolva a ligação entre ideias e preserve as escolhas
   expressivas do autor. Listas, termos técnicos, paralelismos e frases breves podem funcionar.
   Não imponha gíria, metáfora, humor, emoção, erro ou pergunta de engajamento.
3. Confira o sentido contra o original e as fontes fornecidas. Preserve pessoa, acontecimento,
   resultado e grau de certeza. Não acrescente diálogos, experiências, métricas ou referências
   não sustentadas. Opinião continua opinião; proposta não vira resultado. Regra documentada
   não vira restrição aplicada no código. Lacuna factual pede confirmação, não preenchimento.
4. Se já funciona, conserve o texto e diga que não houve alteração necessária. Não use
   volume de mudanças como medida de qualidade.

## Output

Entregue a versão no formato e extensão pedidos, seguida de até três justificativas relevantes,
com trecho literal quando ajudar a localizar o problema. Informe lacunas factuais separadamente.
Se o usuário pedir somente o texto, omita as justificativas, mantendo o aviso de falta de
calibração autoral quando aplicável. Não crie nota de humanidade, garantia de alcance nem
promessa de passar por detector de IA.

## Exemplo fictício

Original: "Documentei a regra, mas não conferi se o código a aplica."
Revisão possível: "A regra está documentada. Falta conferir se o código a aplica."
"O código garante a regra" alteraria o fato e reprova a revisão.

## Limites

Edite arquivo apenas no escopo autorizado; sem autorização de escrita, entregue em conversa.
Perfis, amostras e correções pertencem ao workspace, nunca ao plugin ou ao cache.
Não publique, atualize o perfil nem registre memória automaticamente. A revisão não chama
`escrever-como-autor` de volta e não se apresenta como revisão independente.
