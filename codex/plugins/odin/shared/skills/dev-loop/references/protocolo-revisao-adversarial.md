# Protocolo de revisão adversarial (etapa 6 do dev-loop)

> Carregue este arquivo ao montar a revisão. A quantidade de passadas e o nível vêm
> do Plano de custo/rigor aprovado: Econômico usa 1 passada se houver risco relevante;
> Balanceado 2; Máximo 2–3 — sempre **sequenciais: 1 revisor Opus (effort high) por
> vez, NUNCA revisores em paralelo** (arquiteto roda sozinho). Revisar é julgar → é
> papel de **arquiteto** (Opus), nunca do operário que implementou. Cada passada é
> cega: o revisor não vê a conclusão das anteriores.

## As lentes (prompts)

Escolha as lentes conforme risco e perfil — **uma lente por passada, um revisor por vez** (R1 + R2 + R3 no Máximo = três passadas sequenciais, nunca três agentes juntos):

- **Econômico:** R1 é obrigatória quando houver revisão; adicionar R2 ou R3 só se o risco justificar.
- **Balanceado:** R1 + a lente mais relevante ao risco dominante. No Balanceado, registre no plano aprovado o risco dominante e a justificativa ligada à SPEC. Passe `riscoRevisao: {tipo, justificativa}`: use `regra-compartilhada` ou `arquitetura` para R3, `permissao` ou `bordas` para R2. São exatamente duas passadas sequenciais, começando pela corretude. Transcreva `quality.revisaoBalanceada` no Log.
- **Máximo:** R1 + R2 + R3.

| Revisor | Lente | Instrução |
|---------|-------|-----------|
| R1 | **Corretude vs spec** | "Tente REFUTAR que esta implementação satisfaz os critérios A1..An. Procure o caso de entrada/estado que quebra cada critério. Verifique também se a implementação OVERFITOU nos testes (passa no teste mas não satisfaz o critério — ex.: hardcode do valor esperado) e se os testes realmente cobrem os critérios. Cite arquivo:linha." |
| R2 | **Segurança & bordas** | "Investigue entradas hostis, estados-limite, erros engolidos e exposição de dados sensíveis. Siga o caminho real até o efeito. Se um caminho mudar entre a conferência e o uso, a operação ainda usa o objeto conferido? Como erro de enumeração, lista vazia legítima e timeout se distinguem do sucesso? O recibo de sucesso confere o estado remoto atual? Quem tem acesso ao arquivo sensível e quem é seu dono? O parser e a ferramenta que consome o mesmo dado concordam? Um campo inesperado pode levar conteúdo sensível ao Log ou à resposta? Cite a linha e o efeito observável. Confira as garantias do chamador e da ferramenta antes de apontar defeito. Investigue também os limites de entrada e acessibilidade aplicáveis." |
| R3 | **Ponytail & arquitetura** | "Procure código que não deveria existir: reuso ignorado (prove com o grep), abstração desnecessária, dependência nova injustificada, responsabilidades misturadas, decomposição inadequada, violação dos padrões do projeto. Cite arquivo:linha." |

## Regras

- Revisor é instruído que **na dúvida, reporta** — o filtro vem depois.
- **Verificação de findings:** exija `arquivo:linha` e um cenário concreto de falha ou de
  manutenção. Para manutenção, confronte a mudança dificultada e a alternativa local com o
  diff e o contrato da unidade. Cada bloqueante de R3 passa a outro revisor para julgar existência e
  impacto com evidência, inclusive quando a lente o marcou como confirmado.
  Finding plausível é CONFIRMADO pelo orquestrador (ou um 4º agente)
  reproduzindo/lendo o código antes de virar retrabalho — revisão adversarial sem verificação
  gera loop infinito de falso-positivo.
- **Afirmação mecânica se confere, não se presume.** "Uso único", "nenhum chamador", "já existe
  em X", "a mudança só afeta Y" são fatos contáveis: o finding cita a busca executada nos
  chamadores reais (comando e resultado, incluindo testes, reexports e imports dinâmicos; com
  `git grep -n -w --untracked <nome> -- .`, porque arquivo novo fora do índice também chama) e o
  confirmador reconta antes de virar retrabalho ou bloqueio. Contagem que não bate refuta o
  fato alegado. A contagem não decide a qualidade: interface de uso único pode proteger
  fronteira e testabilidade; explique o defeito concreto da abstração para propor mudança.
- R3 avalia necessidade, responsabilidade e manutenção; poucas linhas/arquivos não provam
  simplicidade. Use `quality-contract.md`, `autoria-de-codigo.md` e perfis selecionados em toda lente. Receba o
  contrato aprovado com recorte da unidade, convenções e `decomposition`, além da SPEC/diff.
- A auditoria já existente cobre cada check em `qualityReview`, confrontando `qualityInventory`
  e `qualityExecutions` literais, incluindo outputs, com os alvos aprovados de cada check.
  Citar arquivo alheio inventariado não cobre o alvo; a exceção da SPEC exige medição textual
  e linha existente. Exit não zero com relato completo é resultado, não falha estrutural:
  se funcional, volta à correção; se ambiental, preserva parada operacional.
  Arquivo tocado >400 linhas novo, que cruza o limite ou cresce >40 sobre a base exige decisão explícita;
  não recomende divisão cega nem refatoração geral. Evidência incompleta impede verde,
  issue semântico é confirmado antes de retrabalho. P10 aceita fonte durável verificável
  em SPEC/plano/ADR/PR acessível; comentários de processo não são obrigatórios.
- Revisor que aprova tudo em rodada 1 de uma mudança grande é suspeito: orquestrador confere se
  ele realmente leu o diff (pede evidência de leitura).
- Cada revisor recebe: a spec inteira, o diff consolidado e as convenções do projeto. Nunca a
  conclusão das passadas anteriores — a independência vem dessa cegueira, não da simultaneidade.
