# Metas: rodar o `meta.py` e narrar

Detalhe da seção 4 da skill `analisar-investimentos`.

Antes de rodar, **pergunte quanto já foi juntado em cada meta, a cada análise**, numa pergunta só. Nenhum arquivo
guarda esse valor: não o deduza da carteira nem repita o de outra análise, e diga na resposta que o progresso parte
do que o usuário informou agora.

```bash
# progresso, ritmo, projeção de chegada, aporte que corrige
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/meta.py" \
  --metas <metas.csv> --acumulado "<nome da meta>=<valor>" [--movimentos <movimentos.csv>]

# ritmo de uma meta em cadastro com vários potes: movimentos JÁ RECORTADOS para ela
python3 "${CLAUDE_PLUGIN_ROOT}/scripts/meta.py" \
  --metas <metas.csv> --meta "<nome>" --acumulado <valor> \
  --movimentos <movimentos-da-meta.csv> --movimentos-da-meta "<nome>"
```

Omita `--movimentos` só com a ausência de fluxos confirmada. Falha de leitura exige parar.

Para cada meta de `metas.csv`:

- **progresso**: "R$ 18.400 de R$ 30.000 — 61%";
- **ritmo real** (média de aportes menos resgates dos três meses calendário até hoje, incluindo o mês atual parcial
  e zeros nos meses sem movimento, sem rendimento) vs `aporte_mensal_planejado`;
- **projeção honesta de chegada**: "no ritmo atual você chega em set/2027, 3 meses depois do alvo; para voltar ao
  prazo, o aporte precisa ir de R$ 800 para R$ 1.050".

## O que não desfazer na narração

- **Sem base, ele recusa.** O ritmo pede 3+ meses de histórico: primeiro aporte ou resgate até o primeiro mês da
  janela. Meta sem isso devolve `ritmo_mensal: null` com o motivo. Diga o motivo; não preencha o buraco com
  estimativa.
- **`--acumulado` é obrigatório por meta.** Metas são potes distintos; reaproveitar o valor de uma na outra
  produziria progresso falso, e por isso o script para em vez de adivinhar.
- **O ritmo também precisa de recorte por meta.** Com mais de uma meta no cadastro, **ritmo e projeção só saem com
  os movimentos de cada meta separados** e declarados com `--movimentos-da-meta`. Um histórico global não pode ser
  aplicado inteiro a cada pote: o script mantém o progresso, mas devolve ritmo e projeção indisponíveis. `--meta`
  apenas seleciona a meta, não filtra movimentos. Use `--movimentos-da-meta "<nome>"` somente depois de separar
  movimentos comprovadamente atribuídos àquela meta; a opção declara o recorte, não o executa nem autoriza rateio
  inventado. Nenhum arquivo guarda essa ligação: pergunte quais aportes foram para qual meta, ou entregue só o
  progresso e o aporte que fecha no prazo, dizendo por quê.
- **`avisos` de operação desconhecida** (`aportes`, `compra`) quer dizer linha fora da conta: peça a conferência
  antes de apresentar o ritmo como completo.
- **Projeção**: use `atraso_dias` para informar a diferença exata entre chegada e alvo. Valor positivo indica
  atraso, negativo indica antecipação e zero indica a data exata. Em `atraso_meses`, frações contam como um mês no
  sentido da diferença. Para intervalos curtos, prefira dias. Uma última parcela disponível em `meses_ate_alvo` pode
  vencer hoje.

Descrever e mostrar a conta; a decisão de ajustar é do usuário. Se ele decidir mudar o aporte planejado, delegue a
escrita à skill `investimentos`.
