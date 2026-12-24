---
name: unit-economics
description: "Compute e-commerce unit economics and ad-budget scenarios. Use when the user wants margins, breakeven CAC, target ROAS or to simulate an ad budget — unit economics, margem por pedido, CAC máximo, ROAS alvo, cenário de verba, quanto posso pagar por venda."
allowed-tools: Read, Grep, Glob, Bash(python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/oferta.py" *), Bash(python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/conferir_conta.py" *)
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

1. **Margem por item**: preço − custo do fornecedor − taxa percentual de plataforma/pagamento −
   desconto médio do item. Em moeda do perfil e %. Só entra aqui o custo que se repete a cada item.
2. **Margem de contribuição por pedido**: margem por item ponderada pelo mix × itens médios por
   pedido − custos do pedido (frete absorvido, taxa fixa por transação, cupom), cada um descontado
   uma vez. Use o ticket médio e o mix REAIS do ledger; sem ledger, declare a premissa.
   Exemplo: 2 itens de R$ 100, com fornecedor de R$ 40 e taxa de R$ 5 por item, e frete de R$ 20 por
   pedido: (100 − 40 − 5) × 2 − 20 = R$ 90. O frete tirado de cada item daria R$ 70, e um anúncio
   que dá lucro pareceria caro. O `oferta.py` faz a mesma conta com os totais do pedido.
3. **CAC breakeven** = margem de contribuição por pedido (acima disso, prejuízo por venda).
4. **CAC alvo** = margem − lucro desejado por pedido (tabela pra 10/20/30% de margem líquida).
5. **ROAS breakeven** = ticket médio ÷ margem por pedido (= 1 ÷ margem% do pedido); **ROAS alvo** idem
   sobre o CAC alvo.

6. **Custos fixos** (mensalidade de plano, ferramentas, pessoas; do workspace): não alteram o
   CAC breakeven nem o ROAS breakeven. Calcule **pedidos por mês para cobrir os custos fixos**
   = custos fixos ÷ margem de contribuição por pedido, e compare com o volume atual. Campo
   vazio ou "a confirmar" → sinalize que o resultado do mês fica "antes de custos fixos".

Destaque o número-chave (CAC máximo) e grave em
`financeiro/relatorios/unit-economics-AAAA-MM.md` — as demais skills fazem lookup daqui.

## Modo oferta vigente

Para o item 14 da auditoria CRO, use o pedido observado com oferta vigente e o CAC real do `pnl-mensal` do mesmo período. Confirme o identificador da oferta, a data, o mix e as fontes do carrinho e do ledger. CPA de plataforma e CAC alvo não entram no lugar dele: um não é custo real, o outro é meta. Se faltar um insumo, inclusive o CAC real, registre **não verificado**.

Execute `python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/oferta.py"` com JSON no stdin. Requer Python 3 com biblioteca padrão. Exemplo sintético em centavos de uma única moeda:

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

Na análise diária, ou quando pedirem o custo por pedido confirmado, siga
`references/conferencia-da-conta.md` e envie só totais agregados, sem registro de cliente:

    python3 -B "${CLAUDE_PLUGIN_ROOT}/skills/unit-economics/scripts/conferir_conta.py" < entrada.json

`alerta_perda` verdadeiro pede revisão humana. Nulo não é ausência de perda: mostre o `alerta_perda_motivo`.
