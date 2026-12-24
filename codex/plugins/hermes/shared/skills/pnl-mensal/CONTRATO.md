---
name: pnl-mensal
description: "Build the monthly P&L of an e-commerce operation. Use when the user wants the month's results — P&L mensal, DRE simplificada, fechar o resultado do mês, CAC real e ROAS real do mês, margem do mês."
allowed-tools: Read, Grep, Glob
---

# P&L Mensal

> Paths do workspace (`marketing/`, `branding/`, `contexto/`, `financeiro/`, `scripts/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.

> Conectores: esta skill fala em categorias (ver `${CLAUDE_PLUGIN_ROOT}/CONNECTORS.md`); o que é específico do canal vive em `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/ledger.md`, `${CLAUDE_PLUGIN_ROOT}/references/adaptadores/meta-ads.md`. Sem conector da categoria, peça o export (CSV) em vez de inventar o número.


Monta a DRE simplificada do mês de uma operação de e-commerce e calcula os indicadores
reais — fechando o ciclo entre o planejado (unit economics) e o acontecido.

## Cascata (nesta ordem, sem pular linha)

1. **Receita bruta** (pedidos pagos do mês, do ledger do workspace)
2. − descontos concedidos
3. = **Receita líquida**
4. − custo dos produtos (COGS do fornecedor)
5. − taxas de plataforma/pagamento
6. − frete absorvido
7. = **Margem de contribuição**
8. − investimento em ads do mês (da plataforma de ads — dado real, não planejado; sem
   acesso, pergunte o valor)
9. = **Resultado operacional do mês (antes de custos fixos)**
10. − **custos fixos** do mês (mensalidade de plano da plataforma de produção, assinaturas,
    ferramentas, pessoas — do workspace; sem o dado, pergunte)
11. = **Resultado líquido do mês**

**Custos fixos vazios = resultado sem validade.** Se o workspace não declarar custos fixos
(ou declarar "a confirmar"), o relatório mostra o resultado como "antes de custos fixos" e
**nenhum mês pode ser declarado positivo** sem essa ressalva na primeira linha. Custo fixo
NÃO entra no CAC breakeven nem no ROAS breakeven (são marginais por pedido); ele entra aqui
e no `unit-economics` como pedidos por mês para cobri-lo.

## Indicadores derivados

- **Pedidos** e **ticket médio** (receita líquida ÷ pedidos)
- **CAC real** = ads de venda ÷ pedidos atribuíveis · **ROAS real** = receita líquida desses
  mesmos pedidos ÷ ads de venda. Os dois usam a mesma base: com bases diferentes, um diz lucro e
  o outro diz prejuízo no mesmo mês. **Boost fora da régua:** gasto que NÃO otimiza por conversão
  (boost/impulsionamento e afins — identificado pelo `optimization_goal`/objetivo da campanha,
  NUNCA pelo nome) entra na cascata como dinheiro real, mas fica fora de CAC real e ROAS real e
  aparece numa linha própria, rotulada — gasto sem compra nessa conta contamina a régua e derruba
  decisão boa.
- **Números gerais**, quando pedidos ou quando o ledger não diz a origem do pedido:
  **custo de anúncio por pedido total** (ads ÷ todos os pedidos) e **receita total por real de
  anúncio** (receita líquida do mês ÷ ads). Use esses nomes e não os compare com o CAC máximo nem
  com o ROAS breakeven.
- **Margem %** por linha da cascata
- **Confronto com a régua**: CAC real vs CAC máximo do `unit-economics` mais recente
  (lookup do relatório — nunca número de memória) — acima/abaixo e por quanto.

## Reconciliação plataforma × ledger

Antes de comparar CAC real com a régua, **reconcilie** as compras que a plataforma de ads
atribui com os pedidos do ledger (mesmo mês, mesmas fronteiras de data). Mostre as duas
contagens, a diferença e as causas possíveis: pedidos internos, janela de atribuição,
evento de compra reenviado (recarregar a página de confirmação ou a do Pix), compra de teste
do lojista, pedido sem atribuição. Não declare causa sem conciliar por dia; diferença sem
explicação aparece como "inexplicada".

**Fator ledger ÷ plataforma** = CPA do ledger ÷ CPA da plataforma, no mesmo mês e com os mesmos ads de
venda. O CPA do ledger é o CAC real acima, então o fator também é compras atribuídas pela plataforma ÷ esses
pedidos atribuíveis. Ledger que não diz a origem do pedido não dá CAC real nem fator. Acima de 1, a venda
custa mais do que a plataforma mostra. É a única definição do fator, e as outras skills só o citam, com o
período: não multiplique por ele o CPA de outro período nem o lucro (o lucro real sai da
`hermes:regua-decisao` rodada de novo com os pedidos do ledger).

## Regras

- Fonte de cada número declarada (ledger, plataforma, estimativa sinalizada).
- Mês incompleto → diga "parcial até dia D" em tudo.
- Grave em `financeiro/relatorios/pnl-AAAA-MM.md`; série mensal permite tendência — cite o
  mês anterior quando existir.
- Português BR; valores na moeda do perfil.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
