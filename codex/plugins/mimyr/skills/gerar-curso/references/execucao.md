# Execução do controlador no Codex

Esta referência substitui integralmente a invocação e os modelos da plataforma histórica. Leia o RUNTIME da raiz do pacote. `PLUGIN_ROOT` abaixo significa a raiz física do pacote instalado, resolvida a partir da skill; não é uma variável de ambiente suposta. `RUN_DIR` é um diretório novo de execução dentro do workspace autorizado, fora do cache do plugin. Os comandos usam caminhos absolutos concretos, com quoting de shell; os marcadores são substituídos antes de executar.

## Contrato de replay

1. Valide os gates do domínio e autorização do escopo/custo. Escreva `args.json` com os campos da seção abaixo: objeto puro, sem wrapper, `scriptPath`, `tiering`, `modeloArquiteto` ou credenciais. O bridge escolhe o controlador pelo manifesto do pacote. Ele não chama modelo, API ou conector; os efeitos reais são executados por você e pelos subagentes autorizados.
2. Execute da raiz física do workspace:

   ```sh
   node "<PLUGIN_ROOT>/runtime/bridge.mjs" iniciar "<RUN_DIR>" "<args.json>"
   ```

   O diretório pai do run precisa existir; `RUN_DIR` deve ser novo. Não escreva os args dentro de `RUN_DIR` antes de iniciar. O controlador é o arquivo byte-idêntico listado abaixo, dentro de shared; nunca o importe para substituir o protocolo com um loop de prosa.
3. Leia JSON de saída. `status: "aguardando"` traz `solicitacoes` com `id`, `papel`, `prompt`, `schema`, `modeloSolicitado`, `effort` e, quando presentes, `label`/`fase`. Execute somente solicitações realmente emitidas. Leia o contrato do papel pela tabela abaixo junto do RUNTIME; repasse prompt e schema completos, paths reais e escopo de escrita. Uma solicitação não autoriza ampliar escopo ou gastos.
4. Use ferramentas Codex disponíveis. Mecânica pode ser realizada pela sessão, preservando independência da execução dos testes e coleta de evidências. Autoria, seleção/revisão e confirmação exigem contextos independentes quando o protocolo pede: o autor nunca valida seu próprio trabalho. Use um subagente apropriado por solicitação de papel, despachado com `fork_turns: "none"` quando o campo existir e com brief completo: sem isso ele herda a conversa inteira. Não reutilize um autor como revisor. Revisores são somente leitura, inclusive shell; não mutam arquivos nem delegam novos trabalhos. Lentes rodam na ordem emitida; chamadas independentes podem executar em paralelo dentro do teto do domínio e da ferramenta, desde que autorizado.
5. Registre outputs/arquivos realmente observados. Capture comandos, exit codes e referências de evidência; não invente hashes, checks, leitura de imagem, status ou achados para preencher schema. Escreva `resposta.json` com envelope:

   ```json
   {"resultado": {"campos": "exatamente conforme o schema da solicitação"}}
   ```

   O exemplo ilustra o envelope, não um resultado válido para todos os papéis. Inclua `modeloEfetivo` somente se a ferramenta disponibilizou a identidade real do executor (string). Não deduza modelo da sua preferência, do nome do papel ou dos tiers legados. Ausência significa desconhecido/não informado. Falha real usa `{"erro":"causa concreta"}` em vez de resultado falso; não envie resultado e erro juntos. Se o subagente não respondeu, siga antes [Subagente que caiu](../../../CONTROLADORES.md#subagente-que-caiu).
6. Persista a resposta com:

   ```sh
   node "<PLUGIN_ROOT>/runtime/bridge.mjs" responder "<RUN_DIR>" "<request-id>" "<resposta.json>"
   node "<PLUGIN_ROOT>/runtime/bridge.mjs" proximo "<RUN_DIR>"
   ```

   Inspecione cada retorno e repita até `status: "concluido"`. O bridge valida schema e id pendente antes de aceitar; resposta rejeitada não vale como execução concluída. Não responda id antigo ou pertencente a outro run. Se `responder` já trouxe saída atual, use-a sem repetir trabalho. `proximo` recupera estado persistido após interrupção; não requer reiniciar o run. Efeito cuja resposta não foi persistida só se repete nas condições de [Subagente que caiu](../../../CONTROLADORES.md#subagente-que-caiu).
7. `concluido` é término do controlador, não aprovação: leia `resultado.status` e trate cada desfecho abaixo. Preserve relatório e execuções reais. Não atribua aliases/fallbacks históricos a modelos Codex. Não invente API de retomada: `resumeFromRunId` pertence à invocação legada; aqui a retomada é `proximo`. Um terminal erro/escalado não se resolve apagando state.json: corrija a causa, obtenha a decisão humana exigida e confira efeitos existentes antes de um run novo. Mudança da fonte/fingerprint exige run novo, sem editar estado nem o controlador.

## Modelo, custo e disponibilidade

Leia [MODELOS.md](../../../MODELOS.md): modelo e effort herdam a sessão por padrão. Preferências explícitas usam `execucaoCodex.papeis` em args; não são identidade efetiva. Ignore modelos/efforts/fallbacks no frontmatter e no corpo dos papéis históricos. O bridge encerra qualquer envelope `erro` sem fallback e registra solicitações interrompidas para reconciliação. `resultado` negativo válido segue os gates e tetos do domínio. Os perfis `economico`, `balanceado`, `maximo` preservam rigor, lentes e lotes; não são modelos ou preços.

Sem subagentes disponíveis/autorizados, não simule revisão independente preenchendo o bridge sozinho. Se o dono optar pelo Solo já previsto no contrato deste domínio, execute a sequência Solo da seção abaixo e registre literalmente `modo: Solo; revisão independente não realizada`. Não atribua o resultado aos gates executáveis do harness, nem chame autorrevisão de independente. Revisão independente pendente e verificação humana pendente permanecem explícitas no relatório. Autorizações já dadas são reutilizadas; escolha pendente não se presume pelo silêncio.

## Controlador e contratos de papel

Controlador: [curso.mjs](../../../shared/skills/gerar-curso/harness/curso.mjs).

| Papel emitido | Contrato a ler |
|---|---|
| mimyr:escritor-de-capitulo | [escritor](../../../shared/agents/escritor-de-capitulo.md) |
| mimyr:mecanico-de-curso | [mecânico](../../../shared/agents/mecanico-de-curso.md) |
| mimyr:revisor-de-curso | [revisor](../../../shared/agents/revisor-de-curso.md) |

A geração usa os contratos das skills nativas escrever-capitulo e revisar-capitulo e Bragir disponível para voz. Revise os paths reais no contexto de cada escritor: ele só escreve o arquivo designado, nunca shell/template/índice/sidebar/estilo.

## Args e pré-condições

```json
{
  "workspaceRoot": "<raiz absoluta real do workspace>",
  "cursoDir": "<diretório real do curso no workspace>",
  "estruturaPath": "<cursoDir>/estrutura.md",
  "perfil": "balanceado",
  "perfilDeVozPath": "<perfil-de-voz-resolvido-pelo-Bragir>",
  "proibirTravessao": false,
  "templatesDir": "<diretorio-de-templates-resolvido>",
  "scriptsDir": "<PLUGIN_ROOT>/shared/scripts",
  "python": "<Python absoluto do venv do workspace>",
  "hoje": "<data ISO real>"
}
```

Expanda todos os marcadores e use cwd do workspace. cursoDir/estruturaPath podem ser relativos ao cwd real, mas prefira absolutos para não perder contexto entre subagentes. Confirme templates de curso/módulo/subpágina, voz local, manifesto e perfis de personas, Bragir e Python/dependências antes de invocar; bootstrap é decisão do workspace e não efeito implícito da skill. Confira também se `fonts/` do curso tem os `.woff2` com o nome que o check de SVG lê, `<família>-<peso>` (`inter-400.woff2` e, se algum diagrama usa serifa, `fraunces-600.woff2`): sem eles, ou com outro nome, um capítulo com diagrama para o run depois de tudo escrito. Transcrição é dependência distinta com Whisper/ffmpeg.

`proibirTravessao` sai da leitura do perfil de voz: `true` se ele proíbe travessão ou o usuário pediu, senão `false`. Quem roda os checks não recebe o perfil; sem o campo, esse check não roda e `avisos` registra a falta. `palavrasConferidas` é opcional: lista de palavras certas que o corretor de acentos deve ignorar.

Aprovação da estrutura é humana e precede prosa. `Status: aprovada` é marca literal obrigatória; cada capítulo tem arquivo único, objetivo, critérios verificáveis, fontes, tom/personas, pré-requisitos e non-goals. Arquivo existente exige retomada conferida ou autorização explícita de `reescrever: true`. O controlador recusa IDs vazios/repetidos, objetivo vazio, critérios vazios e destinos coincidentes antes dos escritores. Shells compartilhados são criados uma vez fora do harness. O `index.html` de cada módulo é feito ou atualizado depois da aprovação e lista todas as páginas na ordem da estrutura, inclusive as novas: daí saem o número da página, os links anterior/próximo e a sidebar. Confira isso antes de cada run.

`arquivo` é relativo ao curso. Cada escritor relata paths absolutos ou relativos ao workspace; se relatar paths relativos ao curso, deve declarar `baseArquivosTocados: "curso"` na resposta. O padrão é `"workspace"`; não se tenta outra base para fazer o relato coincidir. `workspaceRoot` permite comparar paths relativos com absolutos; sem a base necessária, a validação bloqueia. A comparação exige identidade lexical completa, sem traversal. Antes de despachar, a sessão inspeciona os paths físicos e symlinks. O controlador não tem filesystem: não detecta aliases físicos, corridas ou arquivos omitidos no relato e não constitui sandbox de escrita.

Econômico: capítulos sequenciais e lente didática; balanceado: capítulos em paralelo, no lote que o controlador emite, e didática+voz; máximo acrescenta precisão técnica. O piso de chamadas para fechar na primeira iteração e o teto de iterações estão no [plano de custo](../../../shared/skills/gerar-curso/references/plano-de-custo.md). Cada rodada extra soma os escritores efetivamente despachados, os checks e as lentes. Confirmações são extras. Nenhum perfil dispensa portão, checks ou independência. Check, lente ou confirmador que não respondeu nunca vale como zero achados: siga antes [Subagente que caiu](../../../CONTROLADORES.md#subagente-que-caiu). Escrita fora do próprio capítulo é bloqueante automático.

## Retomada e checks

Após `escalado` ou `requerRunNovo: true`, resolva a causa, obtenha a decisão humana e confira no disco, contra a estrutura aprovada, os `capitulos` do relato com `escrito: true`. Escritor que não respondeu, ou que declarou outro caminho, pode ter deixado arquivo com `escrito: false`. Para reaproveitar os capítulos conferidos, inicie outro diretório de execução e acrescente aos args, por exemplo, `"retomarCapitulos": [{"id": "c1", "arquivo": "modulo-1/a.html"}]`. O agente de estrutura informa em `capitulosComArquivoExistente` todos os ids encontrados no curso. Id e arquivo relativo ao curso precisam coincidir. Os retomados entram nos checks e na revisão sem nova escrita. Uma correção neles exige `reescrever: true` autorizado. Respeite a mesma restrição em Solo.

Exija de cada escritor o destino gravado em `arquivosTocados`. Os scripts de acento, travessão e SVG recebem um `--arquivo` por capítulo: `falhas` traz só os capítulos do run, e `avisos` traz página antiga com problema, palavra que existe com e sem acento e travessão que ficou para decisão humana. Leia o JSON no código 0 (sem achados) e 1 (achados). Código 2 ou saída ausente exige conferir o ambiente. Em `arquivosAnalisados`, conte os capítulos distintos examinados por todos os checks aplicáveis, inclusive retomados. Contagem divergente do lote ou resultado negativo sem falhas detalhadas interrompe a execução. Preserve os avisos externos e mostre-os ao usuário com `avisos` (check que não rodou, índice de módulo sem o capítulo ou em outra ordem). Se o corretor reprovou uma palavra certa, passe-a em `palavrasConferidas` no run novo. O relatório informa `retomado` e `vezesEscrito` no run atual.

## Desfecho, pós-verde e Solo

Validada a estrutura, todo desfecho traz `capitulos` com o estado de cada um: `escrito` (gravado no destino neste run, ou retomado e achado no disco), `revisado` (o texto atual passou pelos checks e por todas as lentes) e `achados` ainda em aberto, inclusive os não bloqueantes. `achados` vazio só quer dizer capítulo limpo com `revisado: true`. Achado sem capítulo certo vem em `achadosSemCapitulo`. Quando o run cai por falha operacional (`falhasOperacionais` no resultado), o mesmo relato vem dentro de `continuacao`, com o que se sabia até a chamada que caiu: confira no disco o capítulo que estava sendo escrito.

- `verde`: execute sidebar, índice e SEO em shared/scripts, uma vez sobre o curso. Em execução parcial, use `corrigir_acentos.py` somente com `--dry-run` e `--arquivo` relativo ao curso por capítulo. Preserve as páginas externas e registre seus avisos. Palavra que existe com e sem acento (por/pôr) também sai como aviso: confira na frase antes de corrigir. Se o run usou `palavrasConferidas`, repita as mesmas em `--ignorar=<palavra>,<palavra>`. Execute correções mecânicas autorizadas, checks de links e SVG com métricas reais das fontes. Atualize seo.json/meta e og:image próprios; confira os avisos do script de SEO (canonical trocado, JSON-LD feito à mão que repete o tipo do gerado). GA4 usa scripts do workspace, prefixo /<curso>/; não invente tools/injetar_ga4.py quando ausente. Preserve analytics.js/cookie-consent.js próprios quando a configuração exige.
- `bloqueado`: estrutura sem aprovação/critérios ou arquivo existente sem autorização; corrija com o dono antes de reiniciar.
- `escalado`: teto, fonte ausente, falha fora de capítulo ou finding sem capítulo mapeável; shells não viram escopo de escritor por conveniência.
- `erro`: registre a causa. Com `requerRunNovo: true`, os checks já responderam. Confira os caminhos e o venv e repita a validação dos capítulos existentes. `proximo` lê o resultado salvo. Para repetir o workflow, confira o escopo de reescrita e use um novo diretório de execução.

Persista `<cursoDir>/relatorio-geracao.md`: critérios, iterações, achados confirmados/refutados por capítulo, execuções/modelo real ou não informado e lacunas de revisão. Não escreva tabelas de modelos/fallbacks históricos como se fossem execução Codex. Relate páginas criadas/reusadas e próximo passo; build/deploy/commit/push ficam fora da geração.

Solo permitido: estrutura aprovada → escrever-capitulo em sequência e só no arquivo designado → acentos em dry-run, SVG, links/placeholders (check de travessões somente se o perfil proibir ou o usuário pedir explicitamente) → autorrevisão por didática/voz/técnica do perfil, com evidência e releitura de achados → corrigir apenas capítulos com falha, até o teto de iterações do [Solo do contrato](../../../shared/skills/gerar-curso/references/fallback-sequencial.md) → pós-verde e mesmo relatório, declarando ausência de revisão independente. Não relaxe pré-requisitos nem transforme uma execução Solo em aprovação pelo harness.
