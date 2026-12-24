# Parâmetros e lucro da régua de decisão

Heurística é parâmetro do workspace, não constante do script. A skill resolve cada campo
(seção `## Réguas de decisão` do CLAUDE.md do workspace; `~/.claude/hermes/defaults.md`; o arquivo de perfil validado pelo `verificar_workspace.py` guarda só a identidade do negócio, não as heurísticas),
injeta em `config` e a saída devolve a config efetiva. Sem valor resolvido para uma heurística,
a skill pergunta ao usuário: não há padrão silencioso. Os valores da coluna Referência
reproduzem as constantes das versões anteriores e são só ponto de partida, na moeda do perfil.
Janela mínima, avaliação de degrau e aprendizado têm default no script (não são heurística de mercado).

| Campo | Referência | Papel | Origem da regra |
|---|---|---|---|
| `piso_diagnostico` | 50 | piso de diagnóstico: abaixo, "dados insuficientes" | heurística |
| `piso_opiniao_fadiga` | 100 | piso de opinião de fadiga: abaixo, a fadiga não opina | heurística |
| `piso_veredito_pausa` | 200 (faixa 200 a 250) | piso de veredito de pausa: gasto mínimo para `pausar`; o efetivo nunca fica abaixo de um CAC breakeven | heurística |
| `janela_minima_veredito_dias` | 7 (não aceita menos) | janela mínima de veredito | metodologia |
| `dias_adicionais_degrau` | 7 | dias inteiros positivos após a janela mínima, até consolidar o aumento | metodologia |
| `piso_reversao_sem_venda` | 0 | piso monetário na moeda do perfil, nunca negativo. Vale o maior entre esse valor e o CAC breakeven | metodologia |
| `dias_minimos_desde_edicao` | 7 | edição significativa recente = em aprendizado | oficial (aprendizado) |
| `eventos_minimos_aprendizado` | desligado | se configurado, eventos abaixo = em aprendizado | oficial (o uso como guarda é opcional) |
| `conversoes_minimas_escala` | 10 | conversões mínimas para `escalar` | heurística |
| `intervalo_minimo_degrau_dias` | 7 (aceita 3 a 7) | dias desde o último degrau para novo `escalar` | heurística |
| `lucro_por_real_referencia_min` | 0,70 | início da faixa de referência de lucro operacional por real investido | heurística |
| `lucro_por_real_referencia_max` | 1,50 | fim da mesma faixa (informa, não decide) | heurística |

## O que o script recusa

Campo desconhecido (na entrada, em `reguas` ou em `config`) ou valor fora do tipo sai com exit 1 e o campo
citado, para erro de digitação não virar decisão. Réguas incoerentes também: CAC alvo acima do CAC
breakeven, ROAS alvo abaixo do ROAS breakeven, ou ROAS breakeven abaixo de 1 (margem acima da receita).
Heurística ausente é recusada com a chave citada: o script não guarda valor.

## Comparação em centavos

Dinheiro (gasto, CPA, réguas e pisos) é comparado em centavos e ROAS em centésimos: a régua decide com
exatamente o número que o motivo mostra. CPA igual ao CAC breakeven não está acima dele, nem o ROAS igual ao
breakeven abaixo, por mais que a divisão em ponto flutuante dê 30,490000000000002.

## Lucro do período (informa, não decide)

Além de CPA e ROAS, a saída traz `lucro`: o **lucro do período** (lucro operacional = margem de
contribuição da receita menos o gasto, sem custo fixo, que é do mês e não da campanha) e o
**lucro por real investido**. A margem vem da régua do unit-economics: ROAS da janela × gasto ÷
ROAS breakeven, com o mesmo ROAS em centésimos que decidiu (pela receita ou o `roas`
explícito); com receita e sem gasto, receita ÷ ROAS breakeven; sem receita nem ROAS, conversões
× CAC breakeven, a margem de contribuição por pedido (`lucro.base` diz qual das três).

Retorno menor por real pode dar lucro total maior: a skill chamadora mostra os dois antes de
recomendar, e o lucro não muda a árvore. Com números da plataforma de anúncios (o padrão,
`numeros: plataforma`), o lucro sai como lucro de plataforma, que não é lucro de ledger. Para o
lucro real, rode de novo com os pedidos do ledger e `numeros: ledger`, se o ledger disser quais pedidos
vieram desta entidade: sai como lucro operacional. Sem essa origem, o lucro real só existe para a conta
inteira, no `pnl-mensal`: pedidos da conta lançados em cada anúncio contariam a mesma venda várias vezes.
O fator do `pnl-mensal` compara CPA e não corrige lucro. A faixa de referência de lucro
operacional por real investido é heurística, parâmetro das réguas do workspace ou dos defaults (referência 0,70 a 1,50)
(`lucro_por_real_referencia_min` e `lucro_por_real_referencia_max`); `lucro.leitura` diz se o
período ficou abaixo, dentro ou acima dela, e prejuízo sai com essa palavra.
