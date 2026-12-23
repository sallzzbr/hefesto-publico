# Evals do odin

Casos executáveis de `claude plugin eval` derivados das frases golden de
`../docs/roteamento-matrix.md` (a matriz continua sendo a fonte legível; este diretório é a
versão executável dela).

## Layout

Um diretório por frase, no formato `evals/**/prompt.md + graders/*.md` documentado pelo
`claude plugin eval --help`:

```
evals/roteamento/<NN>-<slug>/
├── prompt.md            # a frase golden (derivada da matriz: mesma intenção, placeholder X concretizado)
└── graders/
    └── criteria.md      # critério LLM: qual banner de ativação deve (e não deve) aparecer
```

O sinal observável é o **banner de ativação** que toda skill imprime como primeira linha
(ex.: `🧭 Skill \`descobrir\` ATIVADA`). Casos "nenhum/fluxo direto" verificam a ausência de
qualquer banner. Casos com comportamento extra (portão 0.5, /odin:spec parando no gate, falta de
spec bloqueando o dev-loop) declaram isso em "Comportamento adicional".

## Como rodar

Para inspecionar um caso nativo sem publicar o relatório ou abrir uma segunda
sessão sem plugin, use uma fixture descartável e execute na raiz do marketplace:

```bash
claude plugin eval plugins/odin --case '21-escreve-a-spec-da-entrega' --runs 1 --ablation none --no-publish
```

O grader nativo é do tipo `llm`. Além da sessão avaliada, o runner pode usar uma
chamada para julgar o resultado. Confira a matriz manualmente antes de cada release.

## O que o CI verifica

`tests/evals-formato.test.mjs` confere a estrutura, incluindo o frontmatter dos
graders. Cada frase da matriz tem um caso, cada `criteria.md` cita a frase certa e
contém `## Esperado` e `## Score`, e todo banner esperado existe literalmente no
`SKILL.md` da skill. Essas verificações cobrem o formato e o contrato de ativação.

## Carregamento do plugin

Na CLI 2.1.284, um teste do caso 21 pelo runner com alvo local anunciou Odin, mas
não carregou o plugin na sessão avaliada. Se usar o runner nativo, confira Odin,
Iris e as skills no evento `init` do trace (`--keep-temp`). Para medir a primeira
rota diretamente em uma fixture, execute a CLI com as dependências explícitas,
sem chamar o grader LLM. Solicite saída stream-json e observe a primeira chamada
real da skill antes de avaliar o texto ou qualquer gate posterior.

```bash
claude -p --verbose --output-format stream-json --no-session-persistence \
  --plugin-dir "$iris" --plugin-dir "$odin" --tools 'Skill,Read,Glob,Grep' -- "$frase"
```

Aponte `iris` e `odin` para os respectivos diretórios dos plugins e use o corpo de
`prompt.md` sem o frontmatter como `frase`. Para casos com estado, prepare a
fixture correspondente. Decisão da base, autorização da branch e aprovação da
SPEC exigem interações distintas. A observação de uma primeira rota sozinha
cobre apenas a seleção inicial.
