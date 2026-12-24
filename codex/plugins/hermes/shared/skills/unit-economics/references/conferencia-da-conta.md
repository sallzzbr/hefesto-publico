# Conferência da conta

Use na análise diária ou quando pedirem o custo por pedido confirmado. Resolva os caminhos e as fontes conforme o workspace. Envie somente totais agregados e identificadores técnicos de anúncios, sem registros de clientes. Execute com Python 3.10 ou superior, sem dependências externas.

```sh
python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/conferir_conta.py" < entrada.json
```

Exemplo sintético. `inicio` e `fim` são inclusivos no fuso da conta. Moeda, conta, fuso e datas precisam coincidir em todas as fontes. Use o gasto de toda a conta, inclusive tráfego sem ficha. Cada anúncio entra uma única vez.

```json
{
  "plataforma": {"conta":"A","inicio":"2026-05-01","fim":"2026-05-10","fuso":"UTC","moeda":"BRL","fonte":"extrato","atribuicao":"sete dias após clique","compras":3,"gasto_centavos":2000},
  "anuncios": [{"id":"a","gasto_centavos":2000,"ficha":true,"objetivo_venda":true,"ultima_edicao":"2026-05-02","fonte_edicao":"histórico de atividade","ultimo_aumento":null,"fonte_aumento":"histórico de atividade"}],
  "ledger": {"conta":"A","inicio":"2026-05-01","fim":"2026-05-10","fuso":"UTC","moeda":"BRL","fonte":"fechamento","pagos_externos":2,"contribuicao_centavos":1500},
  "limite": {"conta":"A","inicio":"2026-05-01","fim":"2026-05-10","fuso":"UTC","moeda":"BRL","fonte":"aprovação do período","centavos":500}
}
```

- Confira `ficha` pelo identificador no registry e `objetivo_venda` pelo objetivo e otimização do anúncio. Use `false` quando não conseguir confirmar.
- `ultima_edicao` é a última edição significativa do anúncio e `ultimo_aumento`, o último aumento de verba ainda não revertido, contando o conjunto e a campanha dele, onde a verba mora. Cada data leva a fonte ao lado. `ultimo_aumento` em `null` com `fonte_aumento` preenchida diz que a fonte confirma que não houve aumento. Na falta de histórico confiável, omita a data e a fonte dela.
- `elegiveis` informa dias corridos da última edição até o fim do recorte, apenas um teto para os dias efetivos veiculados. `suspensos` impede o veredito individual e traz o motivo: `sem-ficha`, `fora-de-venda`, `edicao-incerta`, `aumento-incerto` ou os dois últimos juntos. A conferência não autentica as fontes.
- `ledger` é opcional. Elimine duplicatas entre os pedidos por identificador antes de contar os pagos de clientes externos. Exclua internos, cancelados, estornados e não pagos. Registre exclusões, defasagem e janela de atribuição. Compare `cpa_atribuido_centavos` com `custo_pago_centavos` usando o mesmo gasto. `compras_por_pago` é a razão descritiva entre as duas contagens. Denominador zero ou ausente dá `null`. Não atribua os pedidos da conta a anúncios individuais.
- Para medir a perda acumulada, rode o recorte desde o início do período aprovado, separadamente de ontem ou do mês se necessário. Use `contribuicao_centavos` realizada após custos variáveis e antes dos anúncios e custos fixos. O resultado desconta o gasto uma vez. Inclua `limite` somente com fonte de aprovação explícita, no mesmo recorte. `alerta_perda` fica verdadeiro ao atingir ou superar a perda aprovada. Sem ledger, contribuição ou limite, fica `null` e `alerta_perda_motivo` diz o que faltou: nulo não é ausência de perda. Solicite revisão humana, sem alterar campanhas.
- Entrada inválida ou com campo que o script não conhece sai com código 2 e sem relatório. Corrija a fonte indicada antes de seguir. Não substitua valores ausentes por zero.
