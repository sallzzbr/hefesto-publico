# Simular e tributar

Detalhe da seção 5 da skill `analisar-investimentos`, e a regra de toda conta que envolva IR ou IOF.

```bash
# projeção ou objetivo, sempre 3 cenários com as taxas que o usuário aceitou
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/juros_compostos.py" projecao \
  --inicial <v> --aporte <v> --meses <n> --taxas "8;10;12"
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/juros_compostos.py" objetivo \
  --inicial <v> --alvo <v> --meses <n> --taxas "8;10;12"
```

Separe os cenários por ponto e vírgula, entre aspas: `8,5` é uma taxa, `"8,5;10;12"` são três.

## Regras da simulação

- **Projeção**: "aportando R$ X/mês a Y% a.a., em Z anos → R$ W". **Objetivo**: "para chegar em R$ W até <data>, o
  aporte precisa ser R$ X/mês".
- **Sempre 3 cenários** (conservador, base e otimista), com as taxas MOSTRADAS e justificadas como hipóteses (ex.:
  ancoradas em CDI atual, IPCA+ histórico); nunca como previsão.
- **`juros_compostos.py` não tem taxa default.** Premissa é decisão do usuário: proponha, espere o ok e só então
  rode. Taxa embutida seria a IA prevendo mercado, o que o guardrail proíbe. **Sem premissa aceita pelo usuário, não
  simule**, e nunca calcule com número inventado silenciosamente.
- Juros compostos com aportes mensais; considere o patrimônio inicial quando a simulação parte da carteira ou de uma
  meta existente.
- Pode ancorar numa meta de `metas.csv` (usa alvo, prazo e progresso atuais) e, ao final, oferecer atualizar o
  `aporte_mensal_planejado` (escrita delegada à skill `investimentos`).
- Feche sempre com: rentabilidade passada não garante rentabilidade futura; simulação é hipótese, não promessa.

## Tributação: o script sabe, ou recusa

Onde entra o quê, em todo cálculo do hestia:

| | |
|---|---|
| **valor** (taxa esperada, CDI de hoje, IPCA projetado) | entra na chamada, e aparece declarado na saída |
| **regra** (como o IR escalona, IOF antes de IR) | vive em `scripts/ir.py` |
| **tabela que muda por lei** (as alíquotas) | vive em `tabelas/*.json`, versionada |

Alíquota **nunca** chega por parâmetro. Se você informasse "o IR aqui é 15%", a conta teria voltado para a sua
cabeça, e alíquota errada produz número plausível, que ninguém contesta.

`--tributacao` trata **IR e IOF como eixos separados**, porque são impostos diferentes:
`cdb`/`tesouro`/`renda-fixa`/`lc` pagam IR regressivo e IOF regressivo; `lci`/`lca`/`cri`/`cra`/
`debenture-incentivada` são isentos de **IR** (não de IOF); `poupanca` é isenta dos dois.

**Dentro dos primeiros 30 dias, os regimes isentos de IR são RECUSADOS**: a incidência de IOF neles nessa janela não
está modelada com confiança, e chutar daria número exato e errado. Acima de 30 dias o IOF é zero para todos e o
cálculo é seguro. Se o usuário perguntar por resgate em menos de 30 dias numa LCI, diga que a conta não é confiável
ali; não estime.

**Recusa, com exit 1**, três casos, e a recusa é o comportamento certo: `fundo` (come-cotas depende do histórico de
antecipações, que não está na entrada), `acoes` (a isenção de R$ 20 mil depende do total vendido no mês) e `fii`
(regra própria). Quando o script recusar, **diga ao usuário o que faltaria**; não estime por fora.

**`--tributacao` só existe no modo `projecao`.** No modo `objetivo` ele é **recusado com exit 1**, e de propósito: o
aporte calculado leva ao alvo BRUTO, e chegar ao alvo LÍQUIDO exigiria saber a data do resgate para envelhecer cada
aporte. Aceitar e ignorar seria pior. Fluxo certo: rode `objetivo` sem a opção e confira o líquido depois com
`projecao --tributacao`.

**Sem `--tributacao`, o resultado vem rotulado `montante_final_bruto` e com `montante_final_liquido: null` mais um
aviso.** Narre o aviso. Para CDB, Tesouro ou debênture, o valor que a pessoa recebe é menor que o bruto, e omitir
isso é o erro mais caro possível aqui.
