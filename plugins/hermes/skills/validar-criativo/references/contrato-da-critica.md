# Contrato da crítica

> Leia antes de chamar o agente `hermes:validador-de-criativo`, ao julgar a resposta dele e antes de mudar
> critério ou prompt do validador.

## Formato dos achados

Cada item de `findings` aceita somente `criterio`, `resumo`, `evidencia`, `cenario`, `severidade`, `confianca` e `custoCorrecao` (obrigatórios), mais `acaoSugerida` e `alvo` (opcionais). O schema recusa qualquer campo extra. Metadados como `criterioOriginal`, `reclassificacao` e `porquePromessa` pertencem ao controlador e não podem ser enviados pelo crítico. No bridge Codex, resposta recusada não altera o estado; corrija a resposta da solicitação pendente, sem repetir efeitos já executados.

A resposta da crítica traz sempre mais dois campos. `comunica3s` é a frase do teste de 3 segundos: o que a peça comunica e qual é a ideia. `criteriosPulados` lista `{criterio, motivo}` do que não se aplica à peça, vazia quando todos foram julgados. Só dá para pular `rosto_nao_coberto`, `fidelidade_referencia` sem baseline, `fidelidade_mockup` sem mockup, `naturalidade_ia` sem imagem de IA e `voz_da_marca` sem copy. O que ficou sem insumo e o crítico não citou entra sozinho na lista, com o motivo "insumo não fornecido". Crítica sem achado e sem a frase ou a lista termina em `erro`, natureza `resposta_invalida`, solicitação `crit:i<N>`, e nunca em verde. Os dois campos vão para o pacote de aprovação.

A severidade é decidida em código. Os 17 critérios bloqueiam, e o achado declarado `nao-bloqueante` conta como bloqueante, com registro em `severidadeCoagida`. Ficam de fora `fidelidade_referencia` sem baseline e a redação da headline travada, que não bloqueiam nem quando vêm como `bloqueante`, também com registro. Sem mockup, `fidelidade_mockup` só acusa produto que não é o do brief ou do catálogo, e também bloqueia: confirmado, encerra o run com o pacote, sem pagar outra rodada. Observação que não reprova o critério não é achado.

## Justificativa dos vereditos

O campo `porque` exige no mínimo 20 caracteres, desconsiderando espaços e caracteres invisíveis, e pelo menos uma letra ou número (Unicode). Explique o problema apontado e por que a evidência sustenta a confirmação ou a refutação. A checagem de tamanho não garante a qualidade do argumento. Refutação inválida não descarta nem rebaixa o achado; a regra vale também para `promessaFalsa: false`. O schema recusa texto bruto menor que 20; o controlador confere a contagem sem espaços/invisíveis e a presença de letra ou número antes de aceitar uma refutação.

## Resposta inválida no confirmador de promessa

`promessaFalsa: false` com justificativa inválida encerra como `erro`, natureza `resposta_invalida`, identificando a solicitação `promessa:i<N>`. Não reclassifique o achado como verdade comercial, não gere correção ou pacote e não libere a entrega. Corrija a justificativa antes de retomar. O mínimo continua sendo 20 caracteres sem espaços/invisíveis e pelo menos uma letra ou número, com explicação da evidência. Uma promessa falsa confirmada continua bloqueando.

## Calibração (regra de TDD do validador)

Mudou critério ou prompt do validador → rode a suite de calibração contra casos reais do
workspace: renders aprovados devem passar, defeitos conhecidos devem falhar (concordância
errada → G; overlay pequeno → H; oferta/rodapé ausente → I; copy institucional → J; headline
que sobrevive à troca do termo definidor → Q; painel opaco dominando a mancha desfocada → M;
elemento que some sem a peça piorar → N; promessa de produto inexistente → P). **Inclua na
suite ao menos um render tecnicamente impecável e sem ideia — ele TEM de reprovar**; se
passar, a camada 3 não está valendo. Sem calibração verde, a mudança não entra.
