# Árvore da régua de decisão

O script decide; este texto serve para explicar o veredito que ele devolveu.

## A primeira condição que casa decide

1. Edição significativa há menos de `dias_minimos_desde_edicao` → `manter` (`aprendizado-edicao`).
2. `eventos_minimos_aprendizado` configurado e eventos abaixo dele, ou não informados → `manter` (`aprendizado-eventos`).
3. Janela abaixo da janela mínima de veredito (7 dias) → `manter` (`janela-minima`).
4. Janela que começa antes da última edição significativa, ou antes do último degrau (em
   avaliação ou consolidado) mais do que a janela mínima obriga → `manter` (`janela-mista`):
   qualquer veredito (pausar, escalar, reverter ou manter) julgaria a configuração antiga. Refaça
   só com os dias depois da edição ou do degrau; com degrau mais recente que a janela mínima, com a
   janela mínima mais recente.
5. Gasto abaixo do piso de diagnóstico → `manter` (`piso-diagnostico`): dados insuficientes.
6. Desempenho ruim (0 conversões com gasto, ou CPA acima do CAC breakeven) com ROAS abaixo do breakeven ou desconhecido:
   - degrau em avaliação (há menos de `teto_avaliacao_degrau_dias` dias; 14 no padrão):
     - sem uma janela mínima inteira depois dele (7 dias no padrão) → `manter` (`degrau-recente`);
     - 0 conversões com gasto abaixo do piso efetivo de reversão → `manter` (`piso-reversao`);
     - senão → `reverter-degrau`;
   - sem degrau, ou degrau consolidado (`teto_avaliacao_degrau_dias` dias ou mais), e gasto no piso de veredito de pausa ou acima → `pausar` (`pausa`), com aviso de evidência fraca quando o acaso explica o resultado;
   - sem degrau, ou degrau consolidado, e gasto abaixo do piso → `manter` (`piso-pausa`).
7. Sinais divergentes, nos dois sentidos → `manter` (`sinais-divergentes`): CPA acima do CAC
   breakeven com ROAS no breakeven ou acima, ou CPA no breakeven ou abaixo com ROAS abaixo do breakeven.
8. CPA no CAC alvo ou abaixo, com ROAS na régua (`roas_alvo`, senão o breakeven) ou desconhecido:
   - menos conversões que `conversoes_minimas_escala` → `manter` (`escala-sem-sinal`);
   - último degrau mais recente que `intervalo_minimo_degrau_dias` → `manter` (`intervalo-degrau`);
   - senão → `escalar` (`escala`): um degrau; o tamanho do degrau é da `hermes:otimizar-verba`.
9. Senão → `manter` (`dentro-da-regua`), com o motivo dizendo a relação verdadeira (CPA entre o
   alvo e o breakeven, ou CPA no alvo com ROAS abaixo do ROAS alvo).

**Evidência fraca.** Poucas vendas não mudam a regra de pausar, mas o motivo avisa: "evidência fraca:
N vendas", com a chance de um anúncio no CAC breakeven, que ainda não dá prejuízo, ficar com essas vendas
ou menos por acaso. O aviso sai a partir de 5% de chance (corte da metodologia). Ele também aparece com
muitas vendas quando o CPA passa pouco do breakeven: onde se esperavam 20 vendas, ficar com 19 ou menos
acontece em 47% das vezes. Leve-o inteiro ao relatório, ao lado do veredito.

**Reverter degrau** só com pelo menos 7 dias após o degrau (ou a janela mínima configurada, se
maior), a janela inteira depois dele e CPA acima do breakeven; sem conversão, só com gasto de
pelo menos um CAC breakeven e o piso configurado, se maior. A reversão vale para o
degrau em avaliação: com `janela_minima_veredito_dias + dias_adicionais_degrau` dias ou mais (14 dias no padrão) o
degrau está consolidado, e desempenho ruim segue a regra de pausa, com o piso. Sem esse teto,
conjunto que já subiu de verba nunca recebia pausar, só reverter, de novo a cada rodada. O
intervalo de escala configurado não antecipa a reversão; com degrau mais recente que a janela
mínima, a escala ainda olha a janela que o inclui (o intervalo é heurística de mercado).

## Avaliação do aumento

`dias_adicionais_degrau` e `piso_reversao_sem_venda` são opcionais. Sem eles, o script avalia o aumento até
`janela_minima_veredito_dias + 7` dias e usa um CAC breakeven como piso, que só vale quando não houve venda.
Cite `teto_avaliacao_degrau_dias` e `piso_reversao_efetivo`, que ele devolve. Um alerta agregado de perda na
conta não substitui a avaliação de cada conjunto. Não altere verba automaticamente.

## Aprendizado em conta pequena

A plataforma de referência documenta cerca de 50 eventos de otimização em 7 dias, depois da última edição
significativa, para um conjunto sair do aprendizado. Conta com poucas compras por semana nunca chega lá, e
usar esse número como guarda fazia as skills nunca opinarem. Por isso o limiar de eventos é opcional
(`eventos_minimos_aprendizado`, desligado por padrão) e o fallback é **7 dias desde a última edição
significativa + piso de gasto**: o status de aprendizado limitado da plataforma não impede veredito.

## Heurística avaliada e rejeitada

"Pausar com gasto abaixo de um CAC breakeven em 3 dias" foi avaliada e **rejeitada** por dois
motivos: mata o anúncio antes da primeira venda esperada (com gasto abaixo de um CAC breakeven,
nem uma venda é esperada ainda) e, no histórico de conta, vereditos tomados em janela curta
precisaram ser revertidos depois. Por isso a janela mínima não aceita menos de 7 dias e o piso de pausa
efetivo nunca fica abaixo de um CAC breakeven, mesmo que o workspace configure valor menor.
