# Desfecho e Solo no Codex

Leia [desfechos](../../../shared/skills/dev-loop/references/desfechos.md): ele diz o que todo desfecho traz depois de iniciada a implementação (`relatosDosOperarios`, `consultas`, `arquivosForaDaUnidade` e `findingsRefutados`), o que mostrar ao dono, o que fazer com cada `status` e cada `motivo`, onde gravar o relatório e como colher a verificação manual. Aqui fica o que muda no bridge.

## Desfecho

- `concluido` com `verde`: grave o relatório completo no Log de execução da entrega ou no apêndice Relatório dev-loop da SPEC avulsa, com `validacaoFinal` inteiro (inclusive `excluidos` e `excluidosNaoRastreados`). Diff e auditoria cobrem as mudanças acumuladas desde a `baseRef` conferida (o SHA completo da origem aprovada). Retorne a entregar Step 8.
- `bloqueado`: apresente a causa e siga `detalhe`, `acao` e `motivo`. Decisão do dono vem precedida da explicação entre reprodução e preservação. O run bloqueado fica como está, e a correção abre um `RUN_DIR` novo. Em `VerificacaoManual`, conserve o relatório, entregue os IDs e as verificações ao operador e siga o procedimento de evidência humana da skill entregar antes do Step 8.
- `escalado`: quando há `falhasOperacionais`, mostre os desfechos em `unidades` e as chamadas interrompidas. Uma unidade com furo na SPEC traz a pergunta e a decisão registrada pelo arquiteto; ao atingir o teto de consultas, traz a consulta que ficou aberta. Nos demais casos, mostre o histórico, as consultas e, quando houver, `resumoDaEscalada`. Teto ou furo de SPEC requer decisão do dono.
- `erro`: preserve evidência da falha, sem converter revisor/confirmador ausente em zero findings. Com `motivo: "ambiente"`, medição independente ainda incompleta ou ambígua, cópia da base divergente (hashes ou sha que não confere com a `baseRef`) ou erro de hashes, `proximo` devolve o mesmo terminal: corrija a causa e inicie um `RUN_DIR` novo; depois que a implementação existe, ele leva `baseRef` + `vermelhoNaBase`, ou `rebaselineTdd` quando a base não pode ser medida.
- Em uma falha operacional, confira o diff e os pedidos interrompidos de cada unidade. Um run terminal requer novo diretório após a reconciliação.

O executor efetivo fica em `modelos.execucoes`, que não é `tdd.execucoes` (o resultado medido de cada teste no portão).

## Aprendizados

O piloto de aprendizados locais já permite consulta no planejamento e revisão. Cada gravação exige confirmação individual no próprio chat e usa Markdown local no workspace consumidor. Integrações externas ficam fora do piloto. A decisão sobre um roteador adicional continua pendente.

## Solo

Solo permitido pelo contrato: siga o [fallback sequencial](../../../shared/skills/dev-loop/references/fallback-sequencial.md), com testes de reprodução vermelhos por asserção e controles de preservação verdes, hashes registrados e autorrevisão pelas lentes do perfil.

Sem nenhuma reprodução vermelha, o Solo não segue com exceção, nem com autorrevisão pelas lentes do perfil `maximo` (decisão do dono, 2026-11-03): a entrega passa para o Loop (bridge com subagentes) no perfil `maximo`, em run novo com `autorizacoesTdd` e o opt-in de custo registrado no Log; sem esse opt-in, ou sem subagentes, fica bloqueada no portão. Vale por fase, critério a critério, mesmo ao lado de outras reproduções vermelhas. Quando a entrega passa para o Loop com fases já implementadas no Solo, elas contam como implementação anterior: o run leva `baseRef` + `vermelhoNaBase: true`, e `autorizacoesTdd` cobre só os critérios sem vermelho.

Para concluir a revisão independente depois do Solo, vincule ao Log a revisão humana no PR ou o parecer de um revisor em contexto independente autorizado sobre o diff entregue. Registre **revisão independente pendente** enquanto essa evidência faltar.

A limitação de independência precisa ser visível. Não marque esse modo como resultado verde emitido pelo bridge. Commit/push/PR são externos ao loop e exigem autorização própria.
