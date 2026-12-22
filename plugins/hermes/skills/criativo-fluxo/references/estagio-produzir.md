# Estágio B, reexecução, desfechos e vereditos

> Leia antes de invocar o estágio `produzir`, ao reexecutar e ao receber qualquer desfecho.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## ▶️ Estágio B — produzir

```
Workflow({
  scriptPath: "${CLAUDE_PLUGIN_ROOT}/skills/criativo-fluxo/harness/criativo.mjs",
  args: {
    estagio: "produzir",
    rotasPath: "marketing/registry/criativos/<slug>__rotas.md",   // com rota_aprovada gravada
    python: ".venv/bin/python",
    hoje: "<data ISO de hoje>",
    segmentos: <perfil.segmentos do preflight, o array>,
    perfil: "balanceado",             // ou o criativo_perfil dos defaults do usuário
    tiering: { ... },            // só se os defaults divergirem, igual ao estágio A
    dirs: {                      // obrigatório na invocação da skill; bases já resolvidas
      marketing: "<local_marketing resolvido>",
      branding: "<local_branding resolvido>",
      contexto: "<local_contexto resolvido>",
      scripts: "<local_scripts resolvido>",
      manifesto: "<local_manifesto resolvido>"
    }
  }
})
```

Steps: `portao`, `producao`, `selecao`, `composicao`, `preflight`, `crit`, `confirmacao`,
`correcao`, `pacote` (estágio A: `rotas`, `roughs`). Fallbacks são do script: fable→opus no
diretor, promoção→piso na correção, haiku→sonnet nos demais steps mecânicos.
**Roughs e produção não recebem fallback**, pois a ausência de retorno pode esconder uma
geração já paga. Os fallbacks permitidos ficam registrados em `fallbacks`, com
desliga-pelo-run. **Não trate você o fallback** e não faça probe de modelo.

### Invocação sem cópia do cache (scriptPath recusado)

Se o `scriptPath` apontando para o cache do plugin for recusado pela tool Workflow, não copie o
harness para o workspace: ler o `.mjs` (Read em
`${CLAUDE_PLUGIN_ROOT}/skills/criativo-fluxo/harness/criativo.mjs`) e passar o conteúdo
inteiro em `script` no lugar de `scriptPath`, com os mesmos `args`. O harness é autocontido
(começa com `export const meta`, sem `import`/`require`), então roda assim sem ajuste.

### Roteiro de reexecução (render já existe, rota ou headline mudam)

Reexecutar o estágio B sobre um slug que já tem render exige decisão humana, nunca é padrão:

- **Trocar de rota:** grave a nova `rota_aprovada: <n>` no frontmatter de `<slug>__rotas.md`
  (o humano escolhe vendo os roughs) e reinvoque o estágio B com `args.reproduzir: true`;
  sem ele o portão bloqueia o render existente.
- **Headline nova:** edite e aprove primeiro o artefato de rotas. A headline precisa coincidir com
  `compor.textos.titulo` ou `compor.textos.headline` (apenas um deles) e com `textoEsperado`.
  A divergência bloqueia antes de gerar. Só então reinvoque com `args.headline: "<texto>"`. Copy estruturada (rótulos
  `Headline`, `Subheadline`, `Body`/`Corpo`, `Descrição`, `CTA`): o harness troca SÓ o valor do rótulo
  `Headline` (ancorado no início ou após `|`, `/`, quebra de linha ou ". "; nunca dentro de
  `Subheadline`), até o próximo rótulo, `|` ou quebra de linha, e preserva o resto. Copy SEM nenhum
  rótulo reconhecido é só a headline e é trocada inteira. Copy com rótulos mas sem `Headline` ganha
  `Headline: <texto> | ` na frente. Com mais de um rótulo `Headline`, a troca fica bloqueada até a aprovação de uma única headline. O controlador descarta correções com rótulo duplicado. Vale para todo o run (crit, correção, pacote e resultado).
  Combine com `args.reproduzir: true` se o render do slug já existe.
- **Headline que não pode mudar:** `headlineTravada: true` na rota (ou em `args`). Finding do
  crit com `alvo: 'headline'` (sem diferença de caixa ou espaço) de REDAÇÃO (`custoCorrecao:
  'copy'` ou critério `voz_da_marca` / `mensagem_completa` / `headline_tem_ideia` /
  `tres_segundos` / `coerencia_imagem_copy`) deixa de bloquear e vai para `sinalizacoes`
  (resultado e pacote, com o motivo); **exceção: `verdade_comercial` com alvo headline nunca é
  sinalizada**, qualquer que seja o custo, e conta como bloqueante mesmo que o crit a declare
  `nao-bloqueante` (a coerção fica em `severidadeCoagida` no histórico da iteração). Ela segue a
  confirmação normal e, confirmada, encerra o run como `bloqueado` (fase Crit) logo depois da
  confirmação, sem iteração de correção e com os reports gravados: a copy travada não se
  reescreve, então não há correção possível no run. A ação é do dono: destravar a headline, ou
  trocá-la por uma verdadeira com `args.headline`, e reinvocar com `args.reproduzir: true`.
  `headline_tem_ideia` com alvo headline, em qualquer severidade e confiança, passa antes por uma
  **confirmação de promessa** (chamada própria `promessa:i<N>` do validador, com a pasta de
  contexto resolvida e lookup do catálogo): a crítica aponta promessa de produto, variação, serviço
  ou condição que o negócio não oferece? `promessaFalsa: true` é verdade comercial confirmada na
  headline travada: mesmo fim `bloqueado`, com o detalhe dizendo que veio de `headline_tem_ideia`
  reclassificado (registro em `reclassificados` no histórico). `promessaFalsa: false` com `porque`
  segue o tratamento de sempre (sinalização, ou não-bloqueante quando o crit o declara assim, com
  o `porquePromessa` anexado); com justificativa inválida, o run termina `erro` de resposta, sem afirmar promessa falsa
  nem liberar entrega. Confirmador de promessa que não retorna é erro. Sem a trava, essa chamada não existe. Com a
  trava, `copyCorrigida` da correção é descartada com registro (entrada `tipo: 'copyCorrigida'` em
  `sinalizacoes` e aviso na correção) e a copy final fica como está. Defeito de RENDER com alvo
  headline (ex.: "headline cortada", `texto_correto`/`legibilidade_thumbnail`, e também
  `miniatura`/`desfoque`/`exclusao`, com custo overlay ou ia) NÃO é suprimido: segue o fluxo
  normal. Verdade comercial sem a trava, ou na imagem (sem alvo headline), segue o fluxo normal de
  bloqueante e correção, com a copy corrigida aceita quando não há trava.
  **Limitação:** a trava protege a copy, não o texto já
  embutido nas `acoes` — uma correção de overlay pode reescrever os `textos` da ação `compor`; o
  pre-flight `--texto-esperado` é a única barreira.
- **Rota sem geração de imagem fora do arquétipo `texto`** (ex.: `produtotexto` sobre mockup):
  `semGeracao: true` e `promptIa: null` na rota; as `acoes` dela não têm `gerar`
  (render determinístico do mockup, custo zero); sem o campo, rota não-texto sem `{{BASE}}`
  continua bloqueada.
- **Composição que só regrava com flag:** `sobrescrever: true` na ação `compor` (a flag vem do
  manifesto, `sobrescrever` do compositor). O harness a anexa a partir da iteração 2 e, no reuso de
  render existente (liberado por `reproduzir`), já na iteração 1.

Trate os desfechos:

- **`verde`** → pacote pronto. Retome o pós-verde (`references/pos-verde-e-fallback.md`).
- **`aguardando-rota`** (estágio A) → apresentar roughs, gravar `rota_aprovada`, estágio B.
- **`bloqueado`** → brief incompleto, rota não aprovada, ou render existente sem
  `reproduzir: true` no artefato nem `args.reproduzir`. Resolva COM o humano e reinvoque — o harness não improvisa
  (e não gastou API de imagem). O único `bloqueado` depois da crítica é a headline travada com
  `verdade_comercial` confirmada (fase Crit), inclusive o `headline_tem_ideia` reclassificado pela
  confirmação de promessa: o render já foi composto e os reports estão
  gravados; apresente o finding e a ação (destravar ou trocar a headline) ao dono.
- **`escalado`** → teto de iterações/rodadas de IA, estado de geração inválido ou
  composição impossível. Apresente o pacote/diagnóstico e espere decisão — loop que não converge é sinal
  de rota/brief errado, não de falta de força bruta.
- **`erro`** → preserve o relatório e os artefatos. Com `requerReconciliacao: true`,
  examine `parcial` e confronte comandos, arquivos e recibos com o efeito real antes de
  retomar. Não reenvie geração pela falta de arquivo ou resposta, nem troque o executor
  para contornar a interrupção. Só uma decisão humana após reconciliação e revisão de
  orçamento permite outra tentativa. Se o pré-voo retornou `requerRunNovo: true`,
  preserve o render, corrija o ambiente e repita o pré-voo sobre o arquivo composto.
  Para repetir a produção inteira, confira os efeitos e o orçamento de um run novo.
  Se uma chamada ficou sem resposta, consulte a execução em `/workflows`. Em um histórico
  completo, a primeira falha é a chamada com `state: "error"` de menor `index`.
  O índice indica a ordem de enfileiramento. Chamadas paralelas podem começar em outra ordem.
  Mesmo quando um fallback funcionou, a reinvocação pode partir da primeira chamada
  que falhou e repetir as posteriores, inclusive geração e crítica. Confira os efeitos
  e o orçamento desse trecho. Para uma seleção inválida, use os candidatos já gerados.
  Para um pacote com falha de gravação, confira o render e os reports no relatório parcial.

## Justificativa dos vereditos

O campo `porque` exige no mínimo 20 caracteres, desconsiderando espaços e caracteres invisíveis, e pelo menos uma letra ou número (Unicode). Explique o problema apontado e por que a evidência sustenta a confirmação ou a refutação. A checagem de tamanho não garante a qualidade do argumento. Refutação inválida não descarta nem rebaixa o achado; a regra vale também para `promessaFalsa: false`. O schema recusa texto bruto menor que 20; o controlador confere a contagem sem espaços/invisíveis e a presença de letra ou número antes de aceitar uma refutação.

## Formato dos achados

Cada item de `findings` aceita somente `criterio`, `resumo`, `evidencia`, `cenario`, `severidade`, `confianca` e `custoCorrecao` (obrigatórios), mais `acaoSugerida` e `alvo` (opcionais). O schema recusa qualquer campo extra. Metadados como `criterioOriginal`, `reclassificacao` e `porquePromessa` pertencem ao controlador e não podem ser enviados pelo crítico. No bridge Codex, resposta recusada não altera o estado; corrija a resposta da solicitação pendente, sem repetir efeitos já executados.

## Resposta inválida no confirmador de promessa

`promessaFalsa: false` com justificativa inválida encerra como `erro`, natureza `resposta_invalida`, identificando a solicitação `promessa:i<N>`. Não reclassifique o achado como verdade comercial, não gere correção ou pacote e não libere a entrega. Corrija a justificativa antes de retomar. O mínimo continua sendo 20 caracteres sem espaços/invisíveis e pelo menos uma letra ou número, com explicação da evidência. Uma promessa falsa confirmada continua bloqueando.
