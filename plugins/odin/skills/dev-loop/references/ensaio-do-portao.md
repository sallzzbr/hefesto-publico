# Ensaio do portão

> **O ensaio do portão é obrigatório em toda SPEC nova ou alterada.** Rode-o antes do primeiro run real, corrija os bloqueios e repita até `ensaiado`.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.
> `baseRef` é sempre o SHA completo da origem aprovada.

## Ensaio do portão antes do run (4.0.6)

Numa base existente, cada peculiaridade do repositório (runner só no pacote, alias de import,
arquivo grande, suíte legada) custava um run inteiro: o portão para no primeiro problema e manda
repetir em run novo. O ensaio é um run do harness com `ensaio` nos args. Ele passa pela mesma fase
Spec e pelas mesmas conferências da declaração do portão TDD, mas, onde o run para na primeira
recusa, o ensaio a anota e segue sem o item recusado. Todos os bloqueios saem num relatório só.

- `ensaio: true` roda a fase Spec (preflight, validação da SPEC, inventário de linhas e hashes dos
  legados aprovados) e confere cada alias de `importAliases` na fonte da base, com
  `modulo-ausente.mjs --conferir-aliases '<importAliases>' <baseRef>`.
- `ensaio: { testes, provasLegadas?, apoio? }` acrescenta a declaração planejada, no formato da
  resposta do `tdd:portao`: para cada critério, o caminho do teste da tabela de critérios, o tipo da
  SPEC, o comando que vai rodá-lo (o runner já validado na base no Step 4a da `entregar`), os nomes
  previstos dos casos e o motivo. O controlador confere caminho, vínculo do comando com o arquivo,
  casos e comandos repetidos, tipo, critério sem teste, provas legadas e apoio.
- Nas duas formas, o ensaio antecipa `sem-vermelho` quando só há controles de preservação
  sem cobertura para todos os testes necessários. Sem declaração, considera os testes
  obrigatórios fora das verificações manuais. Provas legadas sozinhas não bastam. Para refatorar,
  combine caracterização verde com uma restrição estrutural real que a base viole, se houver.
  Exceções seguem a regra do portão e o ensaio nunca concede autorização.
- Desfecho: `ensaiado`, sem bloqueio, ou `bloqueado` na fase `Ensaio`, com `ensaio.bloqueios[]`
  (fase, motivo, detalhe e ação de cada um). Bloqueio que para a fase Spec, como SPEC fora do
  formato, também entra na lista, e aí nada depois dele roda (nem a declaração nem os aliases); erro
  de Args também volta com o campo `ensaio`. Só a ausência de `ensaio` ou `false` é run real:
  `null` ou outro valor é erro de Args, nunca um run que implementa.
- Item recusado sai da lista e o ensaio segue sem ele. Conferência que o compararia com outro item
  (comando repetido, chave de caso repetida) só aparece no ensaio seguinte, depois da correção; o
  tipo do critério continua contando o teste recusado.
- Onde o run tentaria uma emenda confirmada pelo revisor, o ensaio só anota o bloqueio: comando
  `unittest` pontilhado, tipo divergente com um teste só e apoio em arquivo de unidade com
  `vermelhoNaBase` ou `rebaselineTdd`. A ação aponta a forma que o run aceita sem emenda.
- Alias de `importAliases` é conferido na fonte, sem o escopo: o portão ainda recusa o import por
  alias de teste fora do diretório da fonte. Alias declarado e não lido vira `alias-nao-conferido`
  mesmo que nenhum teste o use; tire do contrato o alias que a entrega não usa.
- O ensaio não chama o operário do TDD, não escreve nem roda teste, não implementa nem revisa. Ele
  não abre o portão nem conta como vermelho: o run real repete todas as conferências e mede o
  vermelho. O que depende dos testes escritos (falha por asserção, módulo ausente medido, tamanho
  dos testes novos) só aparece no run.
- Custo: preflight, validação da SPEC e inventário, mais os hashes dos legados e a conferência dos
  aliases quando houver. Ele roda sob o mesmo opt-in do Loop.
- Use os mesmos args do run que vem a seguir (workspace, SPEC, branch, perfil e origem), registre o
  desfecho e a lista de bloqueios no Log, corrija a SPEC ou a declaração e repita até `ensaiado`.
