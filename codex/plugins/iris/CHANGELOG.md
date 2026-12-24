# Changelog

## 0.2.5 (2026-12-24)

- O cartão Claude registra os pares já consultados que não têm guia de prompt: Opus 5.6, Sonnet 5.6 e Haiku 5.5 no Claude Code. Para eles, as duas skills entregam a versão portátil sem nova consulta e sem abrir o corpo do cartão (issue 302).
- O cartão é lido primeiro só pelo cabeçalho. Do corpo, entra só o que a decisão de cobertura manda usar: com destino só pela família, como "Codex", são as seções gerais ou do produto.
- As skills dizem o nome dos cartões e mandam decidir a cobertura antes de abrir o corpo ou consultar a documentação.
- `verificar-referencias.mjs` aceita o registro `semGuia`, reprova o par que estiver nas duas listas e não o conta mais como pendência.
- `verificar-referencias.mjs` roda também quando chamado por um link simbólico. Antes saía sem conferir nada (issue 304).

## 0.2.4 (2026-12-23)

- O README compartilhado cita os atalhos do Claude Code com o prefixo do plugin. No Codex nada muda.

## 0.2.3 (2026-12-22)

- Os cartões cobrem Gemini Helium, Gemini 4 Neon, Gemini 4 Carbon e GPT-6.1 Terra na API, a partir das páginas oficiais lidas em 2026-12-22 (issue 288).
- Só o Carbon tem guia de prompt próprio. Os cartões dizem isso para Helium, Neon e Terra, em vez de estender a eles conselhos de outro modelo.

## 0.2.2 (2026-12-22)

- O cartão Claude cobre o Haiku 5.5 na API, a partir do guia oficial lido em 2026-12-22: busca com data, parada antes do fim, checagem de código, chatbot, JSON com ferramentas e escolha de effort. A linha antiga da tabela por modelo saiu, porque a seção nova a substitui.

## 0.2.1 (2026-12-22)

- Os cartões cobrem Claude Opus 5.6 e Sonnet 5.6 na API, GPT-6.2 Sol e GPT-6 Luna na API e a escolha de Sol e Luna em subagentes do Codex, a partir dos guias oficiais lidos em 2026-12-22 (issue 276).
- Os cartões dizem onde não há guia específico: comportamento próprio do GPT-6 Luna e textos de prompt para Opus 5.6 e Sonnet 5.6 no Claude Code.

## 0.2.0

- As duas skills conferem versão e produto antes de aplicar conselhos. Quando falta cobertura, consultam documentação oficial se a sessão permitir e mantêm uma saída portátil sem rede.
- Atualiza referências para GPT-6.3 Astra, Claude Fable 5.2 e Gemini. Inclui conferência local de prazos, fontes e lançamentos informados, sem agendamento automático.

## 0.1.3

- Esclarece a dependência da Iris no Claude Code e a verificação por etapa no Codex.

## 0.1.2

Referências operacionais pessoais abstraídas e consumidores atualizados para o contrato de perfil local do autor.

## 0.1.1

- Registra observação do Codex CLI 0.155.1: contexto herdado com a flag v2 desligada e ligada; isolamento depende do schema exposto, preservando O8 como evidência histórica de código.

- Preserva a fronteira de aprovação para ações destrutivas e efeitos externos ao enxugar perguntas redundantes; teste de contrato após avaliação em sessão Codex real.

## 0.1.0 (2026-11-01)

Primeira distribuição Codex do Iris (fonte: plugin Claude 0.1.0). Skills nativas apontam para os contratos e referências em `shared/`.

O `shared/README.md` traz a integração com a forja: a forja Claude 4.1.0 declara a `iris` como
dependência. No Codex a forja não declara a dependência.

RUNTIME.md próprio, curto: o genérico do marketplace (com bridge, Hestia, Hermes e o MODELOS.md de papéis) mandava herdar modelo e dizia substituir as instruções de modelo dos contratos, que pedem recomendar `model`/`effort` ao destino. O próprio runtime diz que essa recomendação é conteúdo para o destino e não muda a sessão. O `defaultPrompt` deixa de nomear só a família ("para o Codex").

Decisão 19A do dono (2026-11-03): o `RUNTIME.md` ganha a seção "Perguntas ao usuário". Não se pergunta o que dá para verificar por leitura ou comando, o trabalho que não depende da resposta vem antes, a pergunta necessária é curta e completa, fecha a mensagem e encerra o turno, e nada continua executando depois dela; regra de pergunta da skill ou do contrato de domínio se soma. Vai no RUNTIME próprio do pacote, que não é cópia do genérico. Teste que trava a instrução escrita (não o comportamento): `codex/tests/runtime-pergunta.test.mjs`, que lê o RUNTIME de cada pacote do marketplace Codex.

Revisão da decisão 19A (2026-11-03): a regra restringe o fim do turno à pergunta direta; pela ferramenta de interação da sessão a resposta volta no mesmo turno, e nada continua executando antes de ela chegar. Mesma redação dos outros pacotes, para a regra comum não divergir: a sessão também pode ter ferramenta de interação. Caso novo por pacote em `codex/tests/runtime-pergunta.test.mjs`.
