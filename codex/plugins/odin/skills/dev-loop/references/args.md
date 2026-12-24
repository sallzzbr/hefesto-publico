# Args e pré-condições

Monte o `args.json` com estes campos, conforme o passo 1 do [contrato de replay](execucao.md#contrato-de-replay). Os do bloco são obrigatórios, salvo `orcamentoChamadas`.

```json
{
  "workspaceRoot": "<raiz física absoluta obtida com pwd -P>",
  "scriptsDir": "<PLUGIN_ROOT>/shared/skills/dev-loop/scripts",
  "specPath": "<arquivo aprovado de entrega ou SPEC avulsa>",
  "branch": "<branch de trabalho já criada e confirmada>",
  "origemBase": { "step5": "<SHA completo aprovado no Log>" },
  "perfil": "economico",
  "orcamentoChamadas": 80,
  "validacoes": ["<comando real do projeto>"],
  "hoje": "<data ISO real>"
}
```

`perfil` aceita `economico`, `balanceado` ou `maximo` sem diferença de caixa ou acento; perfil desconhecido é erro na fase Args, antes de qualquer agente.

- `orcamentoChamadas` é opcional e exige inteiro seguro positivo aprovado. Substitua 80 pelo teto real. É incompatível com `rodadasExtras` positivo (modo anterior, inteiro de 0 a 2). Sem ambos, valem três iterações gerais. Não altere args no replay.
- `origemBase` é obrigatória. Passe os SHAs do Step 5 (`step5`) ou de `[branch-spec]` (`branchSpec`) e a `baseRef` registrada, quando houver. Em SPEC avulsa, confirme o commit de origem com o dono, registre no relatório e passe `avulsa`. Em entrega nova pode ser o commit inicial da branch de trabalho.

Nunca rode na branch principal nem invente branch/comandos. `workspaceRoot` e `scriptsDir` são absolutos expandidos e correspondem ao projeto e ao pacote desta execução. specPath pode ser absoluto; se relativo, resolve contra workspaceRoot. O controlador não cria branch. Lista de validações vazia não dispensa testes da SPEC.

## Opcionais: custo, papéis, retomada e portão TDD

- `rodadasExtras` admite de 0 a 2 no modo anterior. Omita no modo adaptativo.
- `riscoRevisao`: tipo do risco e justificativa do plano aprovado no Balanceado. Determine a segunda passada conforme o protocolo.
- `papeis`: mapa parcial dos tipos disponíveis e autorizados, por papel lógico.
- `baseRef`: SHA completo (40 ou 64 caracteres hex) da origem aprovada. O controlador resolve o valor de `origemBase` e exige concordância de qualquer `baseRef` fornecida explicitamente. Para conferir uma ref que identifica essa origem, use `git rev-parse --verify '<ref>^{commit}'`. Maiúsculas valem como minúsculas.
- `vermelhoNaBase: true` (usa a `baseRef` conferida): retomada com a implementação já na worktree, inclusive fases já implementadas no Solo quando a entrega passa para o Loop. O vermelho é medido numa cópia descartável da base, criada por `<PLUGIN_ROOT>/shared/skills/dev-loop/scripts/copia-base.mjs` fora do workspace (`criar <baseRef> '<testes JSON>' --apoio '<JSON>'`, depois `remover <dir>`); não reverta, stashe nem edite a worktree. Com `uv run`, o script não vincula o `.venv` e o uv cria outro na cópia. Copie `vinculosAlterados` da saída de `remover` em `copiaBase.vinculosAlterados`.
- `pendenciasPath`: o arquivo de pendências resolvido, relativo ao workspace, o mesmo em todo run da entrega, nunca commitado. Fica fora da impressão só como não rastreado (o `specPath` sai do diff); pendências rastreadas (HEAD ou índice), symlink ou diretório fazem o script recusar a impressão, sem reuso, e arquivo de unidade de trabalho é erro na fase Spec.
- `autorizacoesTdd`: `[{ "criterios": ["<IDs do escopo>"], "evidencia": "<o que o dono viu>", "autorizadoPor": "<quem>", "registradaEm": "AAAA-MM-DD", "autorizacao": "<frase do dono, literal, copiada do Log>", "motivo": "<opcional>" }]`. Só com autorização registrada do dono, depois de explicar a ele a diferença entre teste de reprodução e controle de preservação, e só no perfil `maximo`: com qualquer item num perfil efetivo diferente, o run termina como erro na fase Args, antes de qualquer agente. `autorizacao` é obrigatória; o harness confere presença, não autenticidade, e autorização antiga sem citação se pergunta uma vez, nunca se reconstrói. Cobre apenas ausência de vermelho; evidência inválida e controle vermelho continuam bloqueando.
- `rebaselineTdd`: `{ "criteriosAprovados": ["<IDs da SPEC aprovada>"], "motivo": "...", "autorizadoPor": "...", "registradaEm": "AAAA-MM-DD", "validacaoAnterior": <validacaoFinal do relatório verde anterior, inteiro, opcional> }`, com `autorizadoPor` e `registradaEm` de quem aprovou de fato. Use na retomada com a implementação já na worktree quando a base não pode ser medida: não reverta nem faça stash para fabricar vermelho. Não exige perfil `maximo`.
- `ensaio`: `true` ou `{ "testes": [...], "provasLegadas": [...], "apoio": [...] }`, no formato da resposta do `tdd:portao`. Só a ausência ou `false` é run real: `null` é erro de Args. **O ensaio do portão é obrigatório em toda SPEC nova ou alterada.** Rode-o antes do primeiro run real, corrija os bloqueios e repita até `ensaiado`. Use os mesmos args do run real. Ele não abre o portão nem conta como vermelho; o que confere e o que fica para o run real está em [ensaio do portão](../../../shared/skills/dev-loop/references/ensaio-do-portao.md).

Campo desconhecido no args.json, em `autorizacoesTdd` ou em `rebaselineTdd` é erro de Args, com o nome do campo e antes de qualquer pedido.

Exceção e rebaseline nunca se aplicam editando `state.json`, o controlador ou um relatório anterior: o run bloqueado fica como está e a continuidade nasce em run novo, com os args acima. O relatório mantém `vermelhoConfirmado` como foi medido e registra `tdd.continuidade`.

## Campos que o bridge preenche ou recusa

- `versaoPlugin`: dado interno, sempre lido do manifesto pelo bridge. Omita do arquivo de args.
- `contratosPapeis`: interno ao controlador. O bridge injeta o conteúdo do pacote e recusa esse campo fornecido no args.json.
- `vinculoExecucaoTdd`: o bridge deriva o vínculo da observação do executor persistida com o pedido original (`execucaoDaCopia`, em [vermelho medido na cópia da base](portao-no-bridge.md#vermelho-medido-na-cópia-da-base)). Omita do arquivo de args.
- `recuperacaoInventarioSpec`: campo do controlador compartilhado para a retomada de Workflow. No bridge, resolva o mesmo id pendente antes de responder, conforme o [inventário da SPEC](portao-no-bridge.md#inventário-da-spec).

## Antes de iniciar

Antes de `iniciar`, confirme que o diretório pai do run existe e é gravável dentro do workspace. Se o bridge recusar por fonte do pacote alterada, leia a lista de arquivos novos, removidos e alterados da mensagem: arquivo estranho ao pacote (criado por ferramenta, como `__pycache__` ou `.pytest_cache`) se resolve reinstalando a mesma versão do pacote e chamando `proximo`, sem apagar à mão no pacote instalado e sem editar o fingerprint; versão nova exige concluir com a fonte original ou abrir run novo (com a implementação presente, ele leva os args de retomada acima). Run criado por versão anterior do bridge não traz a lista e não se resolve removendo arquivos. Diretório existente sem `state.json` não é run: use um diretório novo.
