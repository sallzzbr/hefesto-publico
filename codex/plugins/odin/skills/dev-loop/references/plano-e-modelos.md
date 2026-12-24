# Plano, custo e modelos no Codex

Leia antes do opt-in de um run novo e quando o host não oferecer o que o plano pede.

## Plano de custo e instalação

Para um run novo, use `iris:delegar-agente` uma vez no agente principal conforme
[DEPENDENCIAS.md](../../../DEPENDENCIAS.md). Confira a preferência do usuário, os modelos,
o esforço, o isolamento de contexto e a concorrência disponíveis no host. A CLI no PATH
pode ser outra instalação. Siga [MODELOS.md](../../../MODELOS.md).

Monte o mapa por papel para esta SPEC conforme dificuldade e risco. Reserve a coleta
prescrita ao mecânico e a implementação ao operário. Para decisões difíceis, proponha
reforçar o arquiteto ou o revisor dentro da disponibilidade verificada. Mostre o motivo,
modelo e esforço propostos por papel, inclusive os herdados. No único opt-in, apresente
perfil, mapa opcional e teto de chamadas. Permita autorizar o Loop com a herança da sessão.
Só aplique escolhas explícitas em `execucaoCodex.papeis`. Sem pedido explícito de modelo,
omita esse campo. Preserve o mapa aprovado entre rodadas e no replay. Não use `tiering`
nem mude a configuração global. Se uma preferência autorizada estiver indisponível,
siga o protocolo de erro, sem substituição silenciosa.

### Propor o roteamento

Se o host permitir escolher modelos, prefira oferecer o mapa junto do orçamento
adaptativo. Consulte o catálogo real da sessão (por exemplo, `list_agent_models`).
A Iris seleciona e ordena candidatos por papel, priorizando coleta barata, implementação
competente e julgamento independente. Não deduza aptidão pelo nome ou pela versão.
Use um arquivo fora do repositório ou ignorado, sem credenciais. Exemplo fictício de
`catalogo.json`, a substituir pelas opções e esforços permitidos pelo host e pela tarefa.

```json
[
  {"modelo":"gpt-coleta","efforts":["low","medium"],"papeis":["mecanico"]},
  {"modelo":"gpt-codigo","efforts":["medium","high"],"papeis":["operario"]},
  {"modelo":"gpt-juizo","efforts":["high","xhigh"],"papeis":["arquiteto","revisor"]}
]
```

```sh
node "<PLUGIN_ROOT>/runtime/odin.mjs" plano "<catalogo.json>"
```

O comando propõe o primeiro candidato apto por papel e o menor esforço compatível
da lista fornecida. O piso é `low` para mecânico, `medium` para operário e `high`
para julgamento. Para risco maior, restrinja os esforços ofertados para aquele papel.
O catálogo é uma entrada do plano. O comando não descobre disponibilidade nem chama modelos.
Mostre o mapa resultante na autorização. Use-o somente com escolha explícita do usuário
para esses modelos e esforços. Se o usuário escolher herança, omita o mapa.
Papéis ausentes também herdam. O perfil de rigor controla as revisões e os testes.

### Perfil e teto

Sugira Econômico para ajuste isolado de baixo risco, Balanceado para integração moderada
e Máximo para arquitetura, dados sensíveis ou regressão ampla. `autorizacoesTdd` exige
Máximo e autorização específica. Confirme que o host permite revisão independente antes
de propor Loop. Quando faltar essa capacidade, confira **Modelo, custo e disponibilidade**.

No Balanceado, registre no plano aprovado o risco dominante e a justificativa ligada à SPEC. Passe `riscoRevisao: {tipo, justificativa}`. Use `regra-compartilhada` ou `arquitetura` para R3 (ponytail e arquitetura), `permissao` ou `bordas` para R2 (segurança e bordas). São exatamente dois despachos sequenciais, começando pela corretude. Transcreva `quality.revisaoBalanceada` no Log.

Execute o mesmo estimador usado no Claude, com os dados da SPEC aprovada:

```sh
node "<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/preflight-loop.mjs" custo '{"perfil":"balanceado","unidades":3,"iteracoes":6,"testesExecutaveis":true,"orcamentoChamadas":80}'
node "<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/preflight-loop.mjs" instalacao codex "<PLUGIN_ROOT>" "<MARKETPLACE_LOCAL>"
```

Recomende o orçamento adaptativo e registre o plano aprovado no Log. Aqui `piso` projeta
49 chamadas em seis rodadas completas, incluindo uma avaliação do arquiteto. Com a medição
de mutação, `chamadasAoFecharNaIteracao` projeta 50. Só `orcamentoChamadas` limita o run,
inclusive preparação, fallback, consulta, parecer, recoleta, confirmação e mutação. Uma
correção seletiva pode custar menos. O saldo pode acabar antes da previsão. Explicite
custos anteriores ao run e o do ensaio do portão no plano. Meça o tempo pelo
menor limite entre quatro operários por lote e a concorrência que a ferramenta autoriza e
suporta, sem presumir quatro se o limite é desconhecido. O Econômico é sequencial.
Quando houver execução anterior comparável no Log, apresente o observado junto da previsão.

Use a raiz reportada por `codex plugin marketplace list` para o Hefesto quando identificável.
Sem essa raiz, omita o último argumento e registre que a comparação local ficou indisponível.
Registre a versão carregada e a revisão no Log antes de iniciar. Se houver versão local mais
nova, mostre o aviso. Antes de atualizar, consulte o Log e confira com `proximo` se
há run pendente. Registre raiz do pacote, workspace, diretório do run, `scriptsDir` e
snapshot (tag ou commit) quando conhecido. Com `aguardando`, conclua com a versão
original antes do upgrade. Se o pacote já mudou, siga o
[procedimento de recuperação](https://github.com/sallzzbr/hefesto-publico/blob/v7.0.0/codex/README.md#atualizar-o-odin-com-um-loop-em-andamento).
Revisão nula identifica instalação anterior a este contrato. O bridge lê o manifesto
do pacote efetivamente carregado e devolve `harness.versaoPlugin` e `harness.revisao`.
Compare as duas com o preflight e com o run de origem em retomadas.

## Modelo, custo e disponibilidade

Leia [MODELOS.md](../../../MODELOS.md): modelo e effort herdam a sessão por padrão. Preferências explícitas usam `execucaoCodex.papeis` em args; não são identidade efetiva. Ignore modelos/efforts/fallbacks no frontmatter e no corpo dos papéis históricos. O bridge encerra qualquer envelope `erro` e registra `falhasOperacionais` e `solicitacoesInterrompidas` para reconciliação. Durante a implementação, `unidades` contém os desfechos já concluídos na iteração, inclusive de lotes anteriores. Se alguma unidade já exigia decisão do dono, o terminal é `escalado`: apresente o motivo da unidade, as unidades concluídas e as chamadas interrompidas antes de iniciar um run novo. Se a rodada de reforço for interrompida, o relatório conserva a fase, os pedidos atribuídos e as fases iniciadas em `continuacao`. Uma interrupção puramente operacional mantém `status: erro`. `resultado` negativo válido segue os gates e tetos do domínio. Os perfis `economico`, `balanceado`, `maximo` preservam rigor, lentes e lotes; não são modelos ou preços.

Para usar tipos disponíveis, informe `papeis` em args, por exemplo `{"revisor":"explorer"}`. O bridge conserva `papel` e preferências por papel, lê o contrato integral do pacote e emite `tipoAgente` na solicitação. Use esse tipo somente quando disponível, com custo autorizado, contexto independente e permissões conferidas no runtime (escrita limitada ao operário, sem delegação pelos revisores). Falta de autorização ou de restrição equivalente encerra o pedido com erro. O texto do papel não concede ferramentas nem o opt-in multiagente. MODELOS.md prevalece sobre qualquer modelo no contrato histórico.

Sem subagentes disponíveis/autorizados, não simule revisão independente preenchendo o bridge sozinho. Se o dono optar pelo Solo já previsto no contrato deste domínio, execute a sequência de [Solo](desfecho-e-solo.md#solo) e registre literalmente `modo: Solo; revisão independente não realizada`. Não atribua o resultado aos gates executáveis do harness, nem chame autorrevisão de independente. Revisão independente pendente e verificação humana pendente permanecem explícitas no relatório. Autorizações já dadas são reutilizadas; escolha pendente não se presume pelo silêncio.
