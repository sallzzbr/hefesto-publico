# Princípios do Loop e regra de continuação

> Leia antes do opt-in e antes de autorizar, estender ou encerrar iterações.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Paths do workspace resolvem pela regra única em `../descobrir/references/capa-template.md`; os literais são
> ilustrativos do default, não hardcode.

## O que a skill é (e o que ela não é mais)

Os invariantes do loop — portão TDD bloqueante, orçamento de chamadas ou limite de iterações, reforço tardio, até 2 consultas por
unidade e iteração, revisão adversarial com confirmação de findings, escalada pro humano — **vivem em
código** no harness `harness/loop.mjs` e nos agentes de papel fixo do plugin (`agents/`:
`operario` = Sonnet, `revisor` = Opus, `arquiteto` = Fable por default com fallback mecânico
pra Opus (o frontmatter fixa Opus como PISO; a promoção é override de runtime), `mecanico` =
Haiku, exclusivo dos steps mecânicos whitelisted em código no harness). Desde a v2.3 o
modelo/effort de cada step é configurável via defaults (`~/.claude/odin/defaults.md`, campos
`dev_loop_*`) dentro da whitelist da tabela `MODELOS_STEP` do script — promoção só dentro do
papel, rebaixamento só nos steps mecânicos. A skill define **quando** rodar,
**como montar** a invocação e os princípios que o script aplica. Não re-implemente o loop em
prosa: invoque o harness.

**References (sob demanda, nas seções que a tabela de leitura do `SKILL.md` dá):** `references/quality-contract.md` (piso obrigatório do
planejamento à execução e auditoria; carregar perfis adjacentes selecionados na SPEC) · `references/autoria-de-codigo.md`
(o que cada `Q-*` pede e como escrever o código; no Loop, quem lê inteiro é o operário) · `references/spec-template.md` (formato canônico da SPEC
+ gate de prontidão) · `references/escada-ponytail.md` (FONTE ÚNICA das regras ponytail P1–P18
+ resumo do portão TDD; compartilhada com a `entregar`) · `references/protocolo-revisao-adversarial.md`
(as 3 lentes que o harness usa; leitura pra entender/ajustar) · `harness/loop.mjs` (o script —
leia o cabeçalho pra montar os args) · `../descobrir/references/contrato-de-conversa.md`
(SEMPRE que precisar de informação do humano — perfil, opt-in, escaladas: 1 pergunta por vez,
com o porquê).

## Princípios (o que o harness garante)

1. **A spec é o contrato** — pronto = critério verificado com evidência, não opinião.
2. **O melhor código é o que você nunca escreveu** — regras ponytail P1–P18, com enforcement em
   código no harness (`references/escada-ponytail.md`).
3. **Custo consciente, escolha humana** — a IA recomenda o menor gasto seguro; o usuário escolhe.
4. **Revisão adversarial, nunca do autor** — revisores instruídos a REFUTAR; finding plausível é
   confirmado antes de virar retrabalho; 1 revisor por vez, passadas cegas.
5. **O loop tem fim** — o controlador limita os despachos ao orçamento aprovado e decide
   [quando o Loop pode continuar](#quando-o-loop-pode-continuar).
6. **Nada antes do vermelho** — testes de **reprodução** falhando pelo motivo certo abrem o
   loop, ao lado de **controles de preservação** que já passam (portão classificado, 2.5.0; o
   tipo vem da coluna `Tipo` da SPEC, nunca do agente, desde a 2.6.0); o
   implementador não edita o teste que precisa passar. Os dois são verificados em código: o
   mecânico roda CADA teste da SPEC pelo próprio comando, de forma independente, e executa o
   script Node de hashes; a validação de cada iteração repete as duas coisas, e teste alterado,
   reprodução ainda vermelha ou controle que ficou vermelho é bloqueante automático, sem
   confirmação. Teste vermelho volta só para a unidade dona do critério e, se seguir vermelho, para todas, com o relato dela; sem dona única, para
   todas. Cada hash viaja com uma conferência que o controlador recalcula (desde a
   2.4.12): cópia errada do agente é erro de transporte, recolhido uma vez, e nunca conta como
   teste alterado.
7. **O operário decide o desenho interno da unidade.** Mudança de contrato, interface pública
   ou dependência exige consulta ao arquiteto (**Fable quando disponível, senão Opus**), com teto de 2 por unidade
   por iteração; consulta que revela furo na spec escala pro humano. A decisão segue em todo pedido posterior à unidade, ao arquiteto e aos revisores. Nunca 2 arquitetos em
   paralelo — o script tem **fila em código**: com operários paralelos, duas unidades bloqueadas
   ao mesmo tempo esperam a vez em vez de decidir arquitetura concorrentemente.

> "Arquiteto" aqui é papel de modelo dentro do loop; decisão de comportamento/spec sobe sempre
> pro **arquiteto humano**.

### Quando o Loop pode continuar

Com `orcamentoChamadas`, o controlador decide uma extensão por vez após a terceira
iteração. Não há limite fixo de iterações. Preserve a SPEC, os testes protegidos e a base
aprovada. Reaproveite a execução compatível. Nunca reinicie para renovar o saldo.

- **Progresso.** Compare testes por ID, falhas por comando, caso e evidência, e achados
  por lente, arquivo e linha próxima, mesmo com outra redação. Confira as impressões das duas
  últimas árvores: a que falta ou não confere ganha uma recoleta, `recoleta:impressao:i<N>`.
  Na árvore nova, demonstre redução dos bloqueios sem introduzir outros, ou a primeira validação verde com pendência
  de revisão localizada. Reformular o relato não conta. Um ciclo A–B–A encerra.
- **Estratégia.** Após duas tentativas sem progresso, só `mudar` com uma alternativa
  inédita e verificável do arquiteto pode liberar nova tentativa. A partir da quinta
  iteração, ele avalia cada extensão em `estrategia:i<N>`. Repetir uma estratégia falha
  encerra o run. Para mudar de novo sem progresso, um revisor independente precisa aprovar
  a segunda alternativa em `parecer:i<N>` (`aprovar` booleano e `porque` fundamentado,
  de 1 a 500 caracteres). Duas estratégias novas consecutivas sem sucesso encerram o run.
  Uma mudança fora da SPEC exige decisão humana. Pare com o diagnóstico quando faltar saldo
  ou prova.
- **Poda.** Na [poda incremental](autoria-de-codigo.md#evolução-do-código-e-poda-incremental), a auditoria procura código morto causado pela entrega. Em `poda` registre
  `antes`, `depois` e `candidatos`. Só bloqueie após confirmação independente de que um
  símbolo privado de arquivo tocado, com unidade única na tabela, perdeu o último uso
  nesta entrega. Busque usos na base e na árvore atual, inclusive os dinâmicos.
  API pública, uso incerto ou dívida anterior ficam em `findingsNaoBloqueantes`. Só a
  unidade responsável remove o código na correção seguinte. Confira `quality.iterations[].poda`
  e `confirmations`. Mantenha validação, auditoria e revisão globais.

Com orçamento adaptativo ou `rodadasExtras` positivo, o controlador pode pedir antes de
Validar uma recoleta de escada por unidade e iteração. Confira o diff em leitura. Após
validação verde, se cada achado restante for de revisão e tiver uma única unidade na
tabela da SPEC, só as responsáveis corrigem. As verificações cobrem a entrega inteira.

Sem `orcamentoChamadas`, o limite anterior é de três iterações gerais. `rodadasExtras`
permite até duas extensões já autorizadas, com árvore inédita e menos bloqueios ou
primeira validação verde com pendência localizada. O reforço restrito de mutação não
se acumula com essas extensões. Sem progresso nesse modo, siga a ação do relatório.
