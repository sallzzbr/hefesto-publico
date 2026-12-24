# Desfechos e retomada

> Leia quando o run terminar, em qualquer desfecho, e antes de retomar capítulos.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Desfechos

O script roda em background e devolve um resultado estruturado. Validada a estrutura, todo
desfecho traz `capitulos`, com o estado de cada um: `escrito` (gravado no destino neste run, ou
retomado e achado no disco), `revisado` (o texto atual passou pelos checks e por todas as lentes) e
`achados` ainda em aberto, inclusive os não bloqueantes.
`achados` vazio só quer dizer capítulo limpo com `revisado: true`. Achado sem capítulo certo vem
em `achadosSemCapitulo`. Trate os 4 desfechos:

- **`status: "verde"`** → capítulos escritos com critérios cobertos, checks mecânicos ok,
  revisão sem bloqueante confirmado. Siga `references/pos-verde.md` e persista o relatório.
  Mostre `avisos` (check que não rodou, índice de módulo sem o capítulo ou em outra ordem) e
  `checks.avisos` (página antiga com problema, palavra que existe com e sem acento): não travam
  o run, mas alguém precisa ver. Índice errado: corrija o `index.html` antes da sidebar e confira
  o número e os links das páginas escritas.
- **`status: "bloqueado"`** (fase Estrutura) → estrutura sem aprovação, capítulo sem
  objetivo/critérios, arquivo já existente sem `reescrever: true`. Corrija a estrutura COM o
  humano e reinvoque — o harness não improvisa.
- **`status: "escalado"`** → teto de iterações, escritor bloqueado (fonte ausente), falha de
  check em arquivo fora dos capítulos (shell/asset — correção é sua, não dos escritores), ou
  finding bloqueante sem capítulo mapeável (furo de ESTRUTURA). Apresente o diagnóstico ao
  humano e espere decisão — loop que não converge é sinal de estrutura ruim.
- **`status: "erro"`** → se os checks retornaram zero arquivos após a escrita, uma contagem
  diferente do total de capítulos do lote ou resultado negativo sem detalhar falhas
  (`requerRunNovo: true`), preserve os capítulos, confira os caminhos e o venv e repita
  os checks nos arquivos existentes. Para refazer o workflow inteiro, confira o escopo
  de reescrita de um run novo. Se a chamada falhou ou ficou sem resposta, siga a ação
  do controlador e confira seus efeitos antes de usar `resumeFromRunId` na mesma sessão.

## Retomar capítulos sem reescrever

Depois de um `escalado` ou de `requerRunNovo: true`, resolva a causa e obtenha a decisão
humana. Parta dos `capitulos` do relato com `escrito: true` e confira cada arquivo no disco
contra a estrutura aprovada. Escritor que não respondeu, ou que declarou outro
caminho, pode ter deixado arquivo com `escrito: false`. No novo run, passe por exemplo
`retomarCapitulos: [{id: "c1", arquivo: "modulo-1/a.html"}]` nos args, apenas para os
capítulos conferidos. O caminho é relativo ao curso, como na estrutura. Id, destino
e presença no disco precisam coincidir. Um capítulo retomado passa direto aos checks e à
revisão. Só pode receber correção com `reescrever: true` aprovado. Se faltar a autorização
e houver falha, o controlador escala. No fallback sequencial (Solo), preserve a mesma restrição.

Verifique se cada escritor relatou o destino em `arquivosTocados`. Exija
`arquivosAnalisados` igual ao número de capítulos distintos do lote, inclusive os retomados.
Use `corrigir_acentos.py --dry-run --check` com um `--arquivo` relativo por capítulo.
Leia o JSON nos códigos 0 (sem falhas) e 1 (achados). Código 2 ou saída ausente exige
conferir ambiente e entradas. Preserve os avisos sobre páginas externas sem reescrevê-las.
Se o corretor reprovou uma palavra que está certa, passe-a em `palavrasConferidas`.
O relatório registra `retomado` e `vezesEscrito` nesta execução. Sem escritor, mantenha
tempo e critérios declarados anteriores no histórico, sem inventar declarações novas.
