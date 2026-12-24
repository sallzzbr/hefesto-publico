# Regras para escrever código

> Lido por quem escreve o código, o operário no Loop e o agente principal no Solo, antes do primeiro diff e a cada
> correção. O formato do contrato, a decomposição e a auditoria ficam em `quality-contract.md`.

## Autoria de código

Este piso vale para qualquer linguagem, no primeiro diff e em cada correção. Use os
recursos idiomáticos da linguagem, as regras explícitas do projeto e os contratos dos chamadores.

1. **Antes de editar**, busque consumidores que já ofereçam comportamento análogo.
   Se encontrar um, abra um caminho ativo a partir da entrada usada pelo chamador e
   siga as chamadas até a implementação que toma a decisão. Um leitor pode só apresentar
   um resultado histórico. Identifique quem calcula o resultado atual e onde ele produz
   efeito. Compare o significado das entradas e saídas, unidades de medida, momento da
   decisão, falhas e efeitos relevantes. Reuse a implementação responsável quando esses
   contratos coincidirem. Se a nova mudança precisar de uma implementação separada de
   uma regra existente, cite no resumo o chamador e a implementação que leu, com
   arquivo:linha, e a diferença concreta que impede o reuso.
2. **Ao implementar**, decida o desenho interno dos arquivos da unidade. Procure a
   solução em que a regra muda em um lugar só. Represente estados válidos diretamente,
   preserve contratos de tipos e erros, isole efeitos quando necessário e proteja atualizações
   que precisam ocorrer juntas. Escolha uma abstração quando ela explica a responsabilidade
   ou protege uma fronteira. Remova camadas que apenas repassam dados quando isso simplifica
   a mudança. Preserve a ordem de efeitos e introduza concorrência só com independência comprovada.
3. **Antes de devolver**, releia seu diff como a pessoa que fará a próxima mudança.
   Localize onde ela alteraria a regra e que caminhos precisaria sincronizar. Havendo
   uma alternativa local claramente mais simples, aplique-a e rode os testes pertinentes.
   Exemplo: ao acrescentar uma condição de cancelamento, use a mesma decisão na tela e na
   execução se ambas operam sobre a mesma regra. Preserve verificações com responsabilidades
   próprias, como a autorização que o servidor precisa fazer independentemente da tela.

Essa autonomia cobre decisões privadas da unidade que preservam comportamento aprovado,
API, dependências, arquivos autorizados e contratos entre unidades. Se a solução exigir
alterar uma dessas decisões da SPEC, use a consulta existente. Registre dívida fora do escopo
como pendência. O agente pode escrever uma mudança idiomática junto de código legado.

Na auditoria, uma regressão de manutenção pode ser demonstrada com os testes verdes.
Identifique o que o diff introduziu, cite as linhas, descreva uma mudança concreta que
ficou mais difícil e a simplificação local que preservaria o comportamento. No Loop,
registre o achado semântico no check pertinente de `qualityReview` para confirmação
independente; no Solo, declare a autorrevisão. Preferência de estilo sem regra do
projeto ou custo demonstrado não justifica retrabalho.

### Evolução do código e poda incremental

Prefira evoluir a implementação existente quando os contratos coincidem e a regra
pode continuar num único lugar. Se substituir um trecho reduzir acoplamento ou corrigir
um contrato inadequado, mostre o ganho, preserve o comportamento aprovado com testes e
migre os consumidores no escopo. Atualize comentários afetados, preserve justificativas,
unidades e restrições úteis e descarte explicações obsoletas ou que só repetem o código.

No Loop adaptativo, a auditoria registra em `poda` a comparação da base com o diff
acumulado. Por exemplo, se uma regra compartilhada substituiu o último chamador de
uma função privada, procure também usos em testes, arquivos novos, configuração,
registros, reflexão e reexports. Cite comandos, resultados e o chamador perdido.
Uma busca textual vazia sozinha é insuficiente.

Apenas o operário da unidade responsável remove o símbolo, após confirmação independente
e nova conferência local. O arquivo precisa estar na entrega e ter dona inequívoca na
tabela da SPEC. A validação e a revisão da entrega inteira se repetem. APIs, efeitos de
inicialização, uso duvidoso, dívida anterior e arquivos fora do escopo ficam preservados
como pendências. A revisão final permanece somente leitura.

Após uma correção, registre em `poda.reexame` cada par de `arquivo` e `simbolo` pedido
uma única vez. Informe `removido` como booleano e a busca com resultado em `evidencia`.
Se o símbolo continuar no arquivo, mantenha o par em `candidatos` para nova análise.
Um homônimo em outro arquivo não resolve a pendência. O controlador pede uma recoleta
se faltar prova ou houver contradição e recusa o verde se ela persistir.

## Regras base

| ID | Planejar e implementar | Conferir com evidência |
|---|---|---|
| Q-NAMES | Identificadores novos em inglês, com nomes de domínio e intenção; preserve contratos existentes. | Nome permite entender responsabilidade sem abrir a implementação; não renomeie legado fora do escopo. |
| Q-COMMENTS | Comentários e JSDoc em português quando explicam contrato, unidade, efeito, restrição ou motivo não evidente. | Remova comentário que apenas traduz a linha; não exija quota de JSDoc nem comentários de processo. |
| Q-BOUNDARIES | Valide dado externo na fronteira de confiança; exponha interface mínima que o consumidor precisa. | Entrada inválida tem tratamento explícito; núcleo recebe dados validados sem duplicar validação por hábito. |
| Q-TESTABILITY | Separe decisão de I/O quando houver ganho verificável; injete fronteiras necessárias, inclusive interface de uso único. | Oráculo independente da implementação, casos negativos e controle válido; teste falha quando o comportamento quebra, sem reproduzir o algoritmo. |
| Q-COHESION | Uma responsabilidade coerente por módulo; decomponha por motivo de mudança, não por contagem de linhas. | Fronteiras, dependências e nomes explicam o recorte; aplique a decisão de `decomposition` do contrato aprovado. |
| Q-ERRORS | Erros preservam causa e contexto útil sem expor segredos; defina propagação, recuperação e limpeza. | Falha não vira sucesso, lista vazia ou fallback silencioso; caminhos de erro são exercitados. |
| Q-PROJECT | Reuse convenções e ferramentas existentes; documente divergências necessárias no contrato. | Compatibilidade, arquitetura, segurança e escopo preservados; não instalar bibliotecas para satisfazer o checklist. |

Exemplo sintético: uma interface `ReceiptStore` usada por um único serviço pode separar a
persistência do cálculo e permitir testes de falha. Um wrapper que só repassa argumentos sem
proteger contrato ou fronteira não ganha valor só porque tem vários chamadores.

## Perfis por área

Sempre inclua `base`. Se a área tocada usa TypeScript, UI ou servidor, acrescente respectivamente
`typescript`, `frontend`, `backend` e leia `quality-typescript.md`, `quality-frontend.md`,
`quality-backend.md`. Perfis podem se combinar. O catálogo de IDs/perfis em
`../scripts/quality-rules.json` é canônico para o parser; estes documentos explicam como agir.
O auditor confronta seleção com arquivos reais: declarar só base não dispensa a stack existente.
