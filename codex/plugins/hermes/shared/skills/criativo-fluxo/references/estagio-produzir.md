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
  sem ele o portão bloqueia o render existente. Candidatos (`<slug>__rota<n>__cand<k>_iter<N>.png`),
  relatórios (`<slug>__rota<n>__validacao_iter<N>.md`) e pasta do pacote levam o número da rota, então nada
  da rota anterior é regravado. Só o render final é um por slug; a cópia da rota anterior fica no pacote dela.
  Voltar a uma rota que já foi paga é refazer: chame primeiro sem `args.reproduzir`, e a recusa lista as imagens dela.
- **Refazer a mesma rota:** os nomes se repetem, e uma chamada nova pagaria de novo e gravaria por cima. Com imagem
  dela no disco, o portão para antes de gastar e lista os caminhos. Imagem com o nome da versão anterior
  (`<slug>__cand*`, sem a rota) também para, com o aviso de que pode ser de outra rota. As saídas, com o humano:
  - aproveitar uma imagem, sem pagar: no artefato de rotas, o caminho dela em `compor.base`, com
    `semGeracao: true`, `promptIa: null` e sem a ação `gerar`. Serve também para trocar só a headline ou o overlay;
  - o run que as gerou parou no meio: `resumeFromRunId` retoma de onde ele estava;
  - pagar outra rodada: `args.reproduzir: true`. Copie antes os candidatos que quiser guardar.
- **Headline nova:** edite e aprove primeiro o artefato de rotas. A headline precisa coincidir com
  `compor.textos.titulo` ou `compor.textos.headline` (apenas um deles) e com `textoEsperado`.
  A divergência bloqueia antes de gerar. Só então reinvoque com `args.headline: "<texto>"`. Copy estruturada (rótulos
  `Headline`, `Subheadline`, `Body`/`Corpo`, `Descrição`, `CTA`): o harness troca SÓ o valor do rótulo
  `Headline` (ancorado no início ou após `|`, `/`, quebra de linha ou ". "; nunca dentro de
  `Subheadline`), até o próximo rótulo, `|` ou quebra de linha, e preserva o resto. Copy SEM nenhum
  rótulo reconhecido é só a headline e é trocada inteira. Copy com rótulos mas sem `Headline` ganha
  `Headline: <texto> | ` na frente. Com mais de um rótulo `Headline`, a troca fica bloqueada até a aprovação de uma única headline. O controlador descarta correções com rótulo duplicado. Vale para todo o run (crit, correção, pacote e resultado).
  Combine com `args.reproduzir: true` se o render do slug já existe. Em rota com imagem isso paga outra rodada: para
  manter a foto, aproveite a imagem como em "Refazer a mesma rota".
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
  trocá-la por uma verdadeira com `args.headline`, e reinvocar com `args.reproduzir: true`. Em rota com imagem
  isso paga outra rodada: para manter a foto, aproveite a imagem do mesmo jeito.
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
  pre-flight `--texto-esperado` é a única barreira, e por isso arte com texto exige `textoEsperado`. O que ele
  não cobre (condição, selo) vai para `sinalizacoes` quando a correção troca: `tipo: 'textoDaArte'`, com `de` e
  `para`. Texto passado em `compor.opcoes` não se distingue de cor ou fonte: rota sem `textoEsperado` leva sempre a
  sinalização "texto da arte não conferido". Mostre ao humano antes do OK.
- **Rota sem geração de imagem fora do arquétipo `texto`** (ex.: `produtotexto` sobre mockup):
  `semGeracao: true` e `promptIa: null` na rota; as `acoes` dela não têm `gerar`
  (render determinístico do mockup, custo zero); sem o campo, rota não-texto sem `{{BASE}}`
  continua bloqueada.
- **Composição que só regrava com flag:** a flag vem do manifesto (`sobrescrever` do compositor) e o harness a
  anexa sozinho a partir da iteração 2 e, no reuso de render existente (liberado por `reproduzir`), já na
  iteração 1. `sobrescrever: true` na ação `compor` só é preciso para pedi-la fora desses casos.

Trate os desfechos:

- **`verde`** → pacote pronto. Retome o pós-verde (`references/pos-verde-e-fallback.md`).
- **`aguardando-rota`** (estágio A) → apresentar roughs, gravar `rota_aprovada`, estágio B.
- **`bloqueado`** → brief incompleto, rota não aprovada, render existente ou imagem da mesma rota já paga, sem
  `reproduzir: true` no artefato nem `args.reproduzir`. Resolva COM o humano e reinvoque — o harness não improvisa
  (e não gastou API de imagem). O único `bloqueado` depois da crítica é a headline travada com
  `verdade_comercial` confirmada (fase Crit), inclusive o `headline_tem_ideia` reclassificado pela
  confirmação de promessa: o render já foi composto e os reports estão
  gravados; apresente o finding e a ação (destravar ou trocar a headline) ao dono.
- **`escalado`** → teto de iterações/rodadas de IA, estado de geração inválido ou
  composição impossível. Apresente o pacote/diagnóstico e espere decisão — loop que não converge é sinal
  de rota/brief errado, não de falta de força bruta. Defeito que o run não tem como corrigir também escala, antes de
  pagar outra rodada: correção recusada sem prompt novo, copy com a headline travada, copy ou composição numa variação
  de `imagem`, produto errado sem mockup.
- **`erro`** → preserve o relatório e os artefatos. `requerReconciliacao: true` diz que este run já
  pagou, ou pode ter pago, imagem: parta de `parcial` antes de decidir qualquer coisa. Se ele traz
  `parcial.geracao` (ou `parcial.geracoes`, nos roughs), a própria geração ficou sem confirmação:
  confronte comandos, arquivos e recibos com o efeito real antes de retomar.
  Não reenvie geração pela falta de arquivo ou resposta, nem troque o executor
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

Depois do portão, todo desfecho sem verde traz `parcial` com o que já existe: `candidatos` (o path de cada
imagem paga), `selecao`, `render`, `historico` (iterações julgadas), `findingsJulgados`, `sinalizacoes`,
`emCurso` (o pré-voo e a crítica da iteração que parou no meio), `iteracao`, `rodadasIa` e `rotasPath`. Mostre
ao dono o que já foi pago antes de propor nova geração.

## Justificativa dos vereditos

O campo `porque` exige no mínimo 20 caracteres, desconsiderando espaços e caracteres invisíveis, e pelo menos uma letra ou número (Unicode). Explique o problema apontado e por que a evidência sustenta a confirmação ou a refutação. A checagem de tamanho não garante a qualidade do argumento. Refutação inválida não descarta nem rebaixa o achado; a regra vale também para `promessaFalsa: false`. O schema recusa texto bruto menor que 20; o controlador confere a contagem sem espaços/invisíveis e a presença de letra ou número antes de aceitar uma refutação.

## Formato dos achados

Cada item de `findings` aceita somente `criterio`, `resumo`, `evidencia`, `cenario`, `severidade`, `confianca` e `custoCorrecao` (obrigatórios), mais `acaoSugerida` e `alvo` (opcionais). O schema recusa qualquer campo extra. Metadados como `criterioOriginal`, `reclassificacao` e `porquePromessa` pertencem ao controlador e não podem ser enviados pelo crítico. No bridge Codex, resposta recusada não altera o estado; corrija a resposta da solicitação pendente, sem repetir efeitos já executados.

A resposta da crítica traz sempre mais dois campos. `comunica3s` é a frase do teste de 3 segundos: o que a peça comunica e qual é a ideia. `criteriosPulados` lista `{criterio, motivo}` do que não se aplica à peça, vazia quando todos foram julgados. Só dá para pular `rosto_nao_coberto`, `fidelidade_referencia` sem baseline, `fidelidade_mockup` sem mockup, `naturalidade_ia` sem imagem de IA e `voz_da_marca` sem copy. O que ficou sem insumo e o crítico não citou entra sozinho na lista, com o motivo "insumo não fornecido". Crítica sem achado e sem a frase ou a lista termina em `erro`, natureza `resposta_invalida`, solicitação `crit:i<N>`, e nunca em verde. Os dois campos vão para o pacote de aprovação.

A severidade é decidida em código. Os 17 critérios bloqueiam, e o achado declarado `nao-bloqueante` conta como bloqueante, com registro em `severidadeCoagida`. Ficam de fora `fidelidade_referencia` sem baseline e a redação da headline travada, que não bloqueiam nem quando vêm como `bloqueante`, também com registro. Sem mockup, `fidelidade_mockup` só acusa produto que não é o do brief ou do catálogo, e também bloqueia: confirmado, encerra o run com o pacote, sem pagar outra rodada. Observação que não reprova o critério não é achado.

## Resposta inválida no confirmador de promessa

`promessaFalsa: false` com justificativa inválida encerra como `erro`, natureza `resposta_invalida`, identificando a solicitação `promessa:i<N>`. Não reclassifique o achado como verdade comercial, não gere correção ou pacote e não libere a entrega. Corrija a justificativa antes de retomar. O mínimo continua sendo 20 caracteres sem espaços/invisíveis e pelo menos uma letra ou número, com explicação da evidência. Uma promessa falsa confirmada continua bloqueando.
