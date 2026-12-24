---
name: analisar-investimentos
description: "Analyze and simulate investments, read-only. Use when o usuário perguntar 'como estão meus investimentos?', 'quanto rendeu?' ou 'estou no ritmo da meta?', quiser ver proventos ou simular juros e aportes para um objetivo. Para registrar movimento, posição ou meta, use investimentos."
argument-hint: "[foco opcional] ex.: 'proventos do semestre', 'evolução', 'metas'"
---

# Analisar Investimentos

Esta skill lê a carteira, os movimentos, os snapshots e as metas, e devolve **pensamento com
números**: onde o patrimônio está, quanto veio de aporte vs rendimento, se as metas estão no
ritmo, e o que as projeções dizem, sempre com premissas explícitas.

## Guardrail de investimentos (leia primeiro)

A IA **educa**, **calcula** e **simula**. Opinião só **sob pedido explícito** do usuário
("o que você faria?") e **somente sobre alocação entre classes** (% renda fixa × variável),
sempre com o disclaimer: **não é assessoria; a decisão é sua**. É PROIBIDO, mesmo se pedido:

- recomendar ativo, papel, fundo ou corretora específicos;
- dizer "compre" ou "venda";
- prever mercado, taxa ou preço futuro como fato (premissa de simulação é hipótese declarada,
  nunca previsão).

## Regras invioláveis

1. **Os cálculos rodam em script, não de cabeça.** Nunca calcule rendimento, meta ou projeção mentalmente:
   materialize os CSVs em arquivo temporário local, rode o script e **narre o JSON de saída**. Quando ele recusar
   ou devolver `null`, diga o motivo e o que faltaria; não estime por fora.
2. **100% leitura.** Única escrita possível: salvar relatório em arquivo SEPARADO (ex.:
   `Financas/hestia/investimentos/analise-2026-07.md`), com confirmação. Mudar o `aporte_mensal_planejado` de uma
   meta é escrita da skill `investimentos`: delegue.
3. **Dados via conector do Drive**, pela subpasta `investimentos/` da pasta-base resolvida pela regra única de
   `../orcamento/references/defaults.md` (workspace → defaults do usuário → default `Financas/hestia/`; caminho,
   nunca ID; os exemplos citam o default de forma ilustrativa). Indisponível → PARE e peça para conectar; nunca
   invente números. Leia todas as páginas da busca. Dois arquivos com o mesmo nome: pare e pergunte qual vale.
4. **Números na frente das frases**, em BRL, com período e base explícitos.

## Rodar o `rendimento.py`

```bash
# carteira atual, vencimentos e posições desatualizadas
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/rendimento.py" --carteira <carteira.csv> --hoje AAAA-MM-DD

# rendimento separado de aporte, proventos e evolução pela classe atual
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/rendimento.py" \
  --snapshots <snapshots.csv> --carteira <carteira.csv> --movimentos <movimentos.csv> [--inicio AAAA-MM-DD] [--fim AAAA-MM-DD]
```

Omita `--movimentos` só com a ausência de fluxos confirmada. Sem ele, o ativo comprado antes do primeiro print fica
fora do total da evolução; sem `--carteira`, o script não sabe quem já saiu. Falha de leitura exige parar. Metas usam
o `meta.py` (`references/metas.md`), e simulação, o `juros_compostos.py` (`references/simular-e-tributar.md`).

## Base de leitura

Contratos definidos na skill `investimentos`: `carteira.csv` (estado atual), `movimentos.csv`
(aportes/resgates/proventos), `snapshots.csv` (série histórica de saldos), `metas.csv`.

Degradação com aviso (padrão da casa):
- evolução/rendimento de um ativo pede **2+ snapshots** dele; com menos, ele vai para `sem_base_de_calculo`;
- ritmo de meta pede **3+ meses** de histórico; antes disso, mostre só o progresso simples e diga que o ritmo ainda
  não é confiável;
- carteira vazia → explique e ofereça cadastrar pela skill `investimentos`.

Rendimento de um período = (saldo final − saldo inicial, via snapshots) − aportes + resgates do
intervalo efetivo dos snapshots de cada ativo. Diga sempre as datas efetivamente usadas;
elas podem não cobrir toda a janela pedida. O script informa em `movimentos_fora_do_intervalo`
os fluxos anteriores ao primeiro snapshot ou posteriores ao último; não os esconda nem some
ao rendimento. O print não guarda horário, e aporte ou resgate no dia do primeiro ou do último
só entra na conta com a resposta gravada no snapshot (`inclui_movimentos_do_dia`). Sem ela, o
ativo vai para `sem_base_de_calculo` com `dias_sem_resposta`: pergunte se o saldo daquele dia já
trazia o movimento e ofereça gravar a resposta pela `investimentos`. Não presuma nem recalcule por fora.

`saldo_mudou_sem_movimento` traz os ativos sem aporte nem resgate entre os prints, com a variação inteira
contada como rendimento. Pode ser só rendimento, ou dinheiro que entrou apenas no orçamento: diga quais são,
do maior percentual ao menor, e pergunte se faltou registrar algum movimento antes de dizer que renderam.

Total `null` quer dizer que nada foi calculado: dê o `motivo`, nunca "rendeu zero". Ativo em
`sem_base_de_calculo` com `snapshots_no_periodo: 0` não tem print no período: pode não ter sido
atualizado ou já ter saído. Diga isso e pergunte. Com `snapshot_antes_do_inicio`, há um print antes do
período pedido (o do último dia do mês, por exemplo): diga e ofereça rodar com o `inicio_sugerido`. Com
`falta_snapshot_no_fim`, o único print está no começo do período e falta o do fim: diga e, se vier
`fim_sugerido`, ofereça rodar até essa data. Em `grafias_unidas`, mostre os nomes que foram tratados
como o mesmo ativo. `--ativo` que não existe em nenhum arquivo para com erro e lista os nomes que há.

## Saídas

Sem foco no pedido, entregue as seções 1 a 4; com foco ("proventos do semestre", "evolução", "metas"), só a pedida.

### 1. Visão da carteira (`/hestia:analisar-investimentos`)

Leia `carteira_atual` de `rendimento.py --carteira ... --hoje ...`. O recorte de datas vale apenas para movimentos e snapshots. Sem `--ativo`, use todos os ativos para a distribuição da carteira.

Total atual, alocação por `classe` com % e valores, por instituição, vencimentos próximos da
renda fixa (próximos 12 meses), proventos acumulados no ano e a data da última atualização de
cada posição (aponte posições desatualizadas há 60+ dias).

### 2. Proventos & rendimento (extrato dedicado)

Acessível direto ("mostra só meus proventos do semestre"):
- Se houver `avisos` de operações vazias ou desconhecidas, informe que o subtotal cobre só os registros reconhecidos. Peça a conferência das linhas ignoradas antes de afirmar que o total está completo, mesmo quando der zero.
- `proventos_do_periodo` de `rendimento.py --movimentos ...` traz proventos por ativo, mês e acumulado no recorte. Rode com início no primeiro dia do ano para o acumulado anual. Inclui ativos sem snapshots, portanto pode divergir do total coberto no cálculo de rendimento. Use o percentual de rendimento apenas sobre a base indicada pelo script.
- rendimento separado de aporte, com a frase-modelo: "teu patrimônio subiu **R$ 12.400** no
  trimestre: **R$ 9.000** de aportes + **R$ 3.400** de rendimento (~3,1% no período)".

### 3. Evolução

Use `evolucao_por_classe` de `rendimento.py` com `--snapshots`, `--carteira` e `--movimentos`. Cada data agrupa os saldos observados pela classe do cadastro atual e só cobra os ativos que existiam nela: os que têm snapshot ou movimento antes e depois, ou antes dela e seguem na carteira. Saldo zero registra o encerramento. Um ativo encerrado pode ficar sem classe. Datas com ativos em `sem_snapshot` ou repetidos apresentam subtotais parciais e total indisponível. Só compare datas completas, sem transportar saldos entre datas.

`presumidos_inexistentes` são os ativos deixados fora daquele total porque nenhum arquivo prova que existiam na data. O que aparece com saldo bem maior que os aportes anotados provavelmente já existia. Ao comparar duas datas, cite quem está nessa lista só em uma delas e pergunte se ele já existia: se existia, o total está incompleto, e o salto entre as datas não é ganho nem perda.

### 4. Metas (acompanhamento)

Leia antes `references/metas.md`. **Pergunte quanto já foi juntado em cada meta, a cada análise**: nenhum arquivo
guarda esse valor, e a resposta diz que ele foi informado agora. Para cada meta, dê o progresso, o ritmo real
contra o planejado e a projeção de chegada. Com mais de uma meta no cadastro, **ritmo e projeção só saem com os
movimentos de cada meta separados**. A decisão de ajustar é do usuário.

### 5. Simular (`/hestia:simular`)

Leia antes `references/simular-e-tributar.md`. **Projeção** ("aportando R$ X por mês, chego onde?") ou **objetivo**
("para chegar em R$ W, aporto quanto?"), sempre em **3 cenários**. **Sem premissa aceita pelo usuário, não
simule**: proponha as taxas como hipótese e espere o ok. Alíquota nunca vem da sua cabeça nem do pedido. Sem
tributação, o resultado é bruto: diga isso. Feche com: rentabilidade passada não garante rentabilidade futura;
simulação é hipótese, não promessa.

### 6. Educar

Conceitos explicados no contexto da carteira real: IR regressivo pela idade de cada aporte,
bruto × líquido, liquidez × vencimento, marcação a mercado, o que é "102% CDI" em termos de
rendimento corrente. Educação usa os números do usuário, não genéricos.

### 7. Opinião sob pedido

Só quando o usuário perguntar explicitamente ("o que você acha?", "o que você faria?"):
comente a **alocação entre classes** com os números da carteira ("hoje você está 78% em renda
fixa e 22% em bolsa; concentração de 40% num único emissor é o ponto que mais chama atenção") e
feche com o disclaimer: **isto não é assessoria de investimento; a decisão é sua**. Dentro dos
limites do guardrail: nunca ativo específico, nunca compre/venda.

## Fecho padrão

Toda análise termina com 2–3 frases de observação (não ordem), e o lembrete curto de que nada
aqui é recomendação de ativo.

## Leitura por fase

Depois de um resumo automático da conversa, estes arquivos não voltam: leia de novo o da fase antes de agir.

| Quando | Leia |
|---|---|
| Acompanhar meta: progresso, ritmo e projeção | `references/metas.md` |
| Simular, e qualquer conta de IR ou IOF | `references/simular-e-tributar.md` |
