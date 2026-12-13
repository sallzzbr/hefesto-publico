---
name: unit-economics
description: "Compute e-commerce unit economics and ad-budget scenarios. Use when the user wants margins, breakeven CAC, target ROAS or to simulate an ad budget — unit economics, margem por pedido, CAC máximo, ROAS alvo, cenário de verba, quanto posso pagar por venda."
allowed-tools: Read, Grep, Glob
---

# Unit Economics (+ cenário de verba)

> Paths do workspace (`marketing/`, `branding/`, `contexto/`, `financeiro/`, `scripts/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.

> Conectores: esta skill fala em categorias (ver `${CLAUDE_PLUGIN_ROOT}/CONNECTORS.md`); o que é específico do canal vive em `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/ledger.md`. Sem conector da categoria, peça o export (CSV) em vez de inventar o número.


Calcula a economia unitária de um e-commerce e deriva as réguas que governam TODAS as
decisões de ads: **CAC breakeven, CAC alvo e ROAS alvo**. Opcionalmente simula cenários de
verba ("essa verba mensal fecha a conta?"). É a **fonte canônica das réguas** — as outras
skills do hermes leem o relatório mais recente desta, nunca números de memória.

## Modo 1 — unit economics

Insumos (do workspace: catálogo com custos, premissas financeiras, ledger/histórico; o que
faltar, pergunte — e trate campo `PREENCHER` com estimativa conservadora, sinalizada):

1. **Margem por produto**: preço − custo do fornecedor − taxas de plataforma/pagamento −
   frete absorvido − desconto médio praticado. Em moeda do perfil e %.
2. **Margem de contribuição por pedido**: margem ponderada × itens médios por pedido (use o
   ticket médio e o mix REAIS do ledger; sem ledger, declare a premissa).
3. **CAC breakeven** = margem de contribuição por pedido (acima disso, prejuízo por venda).
4. **CAC alvo** = margem − lucro desejado por pedido (tabela pra 10/20/30% de margem líquida).
5. **ROAS breakeven** = ticket médio ÷ margem por pedido (= 1 ÷ margem%); **ROAS alvo** idem
   sobre o CAC alvo.

6. **Custos fixos** (mensalidade de plano, ferramentas, pessoas; do workspace): não alteram o
   CAC breakeven nem o ROAS breakeven. Calcule **pedidos por mês para cobrir os custos fixos**
   = custos fixos ÷ margem de contribuição por pedido, e compare com o volume atual. Campo
   vazio ou "a confirmar" → sinalize que o resultado do mês fica "antes de custos fixos".

Destaque o número-chave (CAC máximo) e grave em
`financeiro/relatorios/unit-economics-AAAA-MM.md` — as demais skills fazem lookup daqui.

## Modo oferta vigente

Para o item 14 da auditoria CRO, use o pedido observado com oferta vigente e o CAC real do mesmo período. Confirme o identificador da oferta, a data, o mix e as fontes do carrinho e do ledger. Sem ledger, só aceite CAC de plataforma se houver fator de conciliação conforme `pnl-mensal`. Não use CAC alvo nesse cálculo. Se faltar um insumo, registre **não verificado**.

Execute `python -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/oferta.py"` com JSON no stdin. Requer Python 3 com biblioteca padrão. Exemplo sintético em centavos de uma única moeda:

```json
{"subtotal":10000,"fornecedor":4000,"taxas":250,"frete_absorvido":500,"cac":1800,"descontos":{"progressivo":1000,"pix":0,"cupom":0}}
```

- Use o subtotal dos itens antes de descontos, o custo total do fornecedor, as taxas variáveis reais sobre a venda e o frete líquido absorvido. Os valores são totais do pedido. Desconte cada custo uma vez.
- Lance só os abatimentos efetivamente aplicados no checkout. Informe zero quando confirmar ausência. Para comparar ofertas alternativas, processe um cenário por vez. Se `empilhamento` for verdadeiro, sinalize a combinação no item 15 e confira o carrinho.
- O ticket é o subtotal menos os abatimentos. A contribuição é o ticket menos custos variáveis. O resultado após CAC é a contribuição menos CAC. A margem líquida operacional do item 14, `margem_liquida_pct`, divide esse resultado pelo ticket em percentual, antes de custos fixos. Código 2 indica entrada inválida. Sem ticket positivo, não há percentual.
- Registre no relatório de unit-economics do mês a seção **Oferta vigente** com período, moeda, fontes, condições, entradas, resultado e eventuais alertas, sem dados pessoais. Se a sessão só permitir leitura, entregue a seção pronta para registro e explicite o que ficou sem gravar. Preserve a análise do mix e as réguas gerais. Ao mudar a oferta, recalcule antes de reutilizar a seção.

## Modo 2 — cenário de verba

Dada uma verba mensal candidata: vendas necessárias por nível de CAC (`vendas = verba ÷
CAC`), resultado projetado (margem de contribuição total − verba), CAC/ROAS de breakeven
**pra essa verba**, reality check contra o volume atual do negócio (a verba exige N× as
vendas de hoje? diga), e recomendação de rampa (subir em degraus com critério de validação
por degrau, não tudo de uma vez). Grave em `financeiro/relatorios/cenario-ads-AAAA-MM.md`.

## Regras

- Toda premissa declarada no relatório (mix, ticket, taxas) — número sem fonte não entra.
- Estimativa conservadora quando faltar dado nos modos 1 e 2, sempre sinalizada como estimativa. A oferta vigente exige valores observados.
- Recalcule quando custo/preço/mix mudar — relatório velho envenena todas as réguas a
  jusante (as outras skills citam o arquivo + mês que usaram).
- Português BR; valores na moeda do perfil.

## Réguas para as demais análises

Registre `reguas` no relatório com `fonte` (arquivo, período e moeda do perfil), `cac_breakeven` (CAC máximo), `cac_alvo`, `roas_breakeven` e `roas_alvo`. Use só o cenário de lucro escolhido pelo dono e derive os dois alvos desse mesmo cenário. Sem escolha, deixe os alvos pendentes e peça confirmação antes de usar a régua. Não selecione a primeira simulação automaticamente.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.

## Conferência da conta

Use na análise diária ou quando pedirem o custo por pedido confirmado. Resolva os caminhos e as fontes conforme o workspace. Envie somente totais agregados e identificadores técnicos de anúncios, sem registros de clientes. Execute com Python 3.10 ou superior, sem dependências externas.

```sh
python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/conferir_conta.py" < entrada.json
```

Exemplo sintético. `inicio` e `fim` são inclusivos no fuso da conta. Moeda, conta, fuso e datas precisam coincidir em todas as fontes. Use o gasto de toda a conta, inclusive tráfego sem ficha. Cada anúncio entra uma única vez.

```json
{
  "plataforma": {"conta":"A","inicio":"2026-05-01","fim":"2026-05-10","fuso":"UTC","moeda":"BRL","fonte":"extrato","atribuicao":"sete dias após clique","compras":3,"gasto_centavos":2000},
  "anuncios": [{"id":"a","gasto_centavos":2000,"ficha":true,"objetivo_venda":true,"ultima_edicao":"2026-05-02","fonte_edicao":"histórico de atividade"}],
  "ledger": {"conta":"A","inicio":"2026-05-01","fim":"2026-05-10","fuso":"UTC","moeda":"BRL","fonte":"fechamento","pagos_externos":2,"contribuicao_centavos":1500},
  "limite": {"conta":"A","inicio":"2026-05-01","fim":"2026-05-10","fuso":"UTC","moeda":"BRL","fonte":"aprovação do período","centavos":500}
}
```

- Confira `ficha` pelo identificador no registry e `objetivo_venda` pelo objetivo e otimização do anúncio. Use `false` quando não conseguir confirmar. Na falta de histórico confiável, omita a edição e sua fonte. `elegiveis` informa dias corridos até o fim do recorte, apenas um teto para os dias efetivos veiculados. `suspensos` impede o veredito individual. A conferência não autentica as fontes.
- `ledger` é opcional. Elimine duplicatas entre os pedidos por identificador antes de contar os pagos de clientes externos. Exclua internos, cancelados, estornados e não pagos. Registre exclusões, defasagem e janela de atribuição. Compare `cpa_atribuido_centavos` com `custo_pago_centavos` usando o mesmo gasto. `compras_por_pago` é a razão descritiva entre as duas contagens. Denominador zero ou ausente dá `null`. Não atribua os pedidos da conta a anúncios individuais.
- Para medir a perda acumulada, rode o recorte desde o início do período aprovado, separadamente de ontem ou do mês se necessário. Use `contribuicao_centavos` realizada após custos variáveis e antes dos anúncios e custos fixos. O resultado desconta o gasto uma vez. Inclua `limite` somente com fonte de aprovação explícita, no mesmo recorte. `alerta_perda` fica verdadeiro ao atingir ou superar a perda aprovada. Sem contribuição ou limite, fica `null`. Solicite revisão humana, sem alterar campanhas.
- Entrada inválida sai com código 2 e sem relatório. Corrija a fonte indicada antes de seguir. Não substitua valores ausentes por zero.
