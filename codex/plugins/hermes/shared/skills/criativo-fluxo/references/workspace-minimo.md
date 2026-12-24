# Workspace mínimo sintético do criativo-fluxo

Este exemplo descreve o contrato de arquivos que um workspace consumidor precisa fornecer.
Ele serve para montar um fixture descartável e para adaptar scripts reais do projeto. O Hermes fornece compositor e validador mínimos para texto em `scripts/referencia/`. O gerador de imagem, as credenciais e o ambiente Python são do projeto.

> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

```text
workspace/
├── .venv/
│   ├── bin/python                     # Windows: Scripts/python.exe
│   └── lib/pythonX.Y/site-packages/PIL/
├── branding/
│   ├── principios-criativos.md
│   ├── arquetipos-criativos.md
│   └── tom-de-voz-aplicado.md
├── contexto/
│   └── identidade-visual.md
├── marketing/
│   ├── criativos/{briefs,base,renders}/
│   ├── registry/criativos/
│   └── producao/pacotes-aprovacao/
└── scripts/
    ├── gerar_imagem.py                # somente para capacidade imagem-ia
    ├── compor_texto.py                # ao menos um compor_*.py
    └── validar_criativo.py
```

Os quatro diretórios-base podem ter outros nomes. Resolva `local_marketing`, `local_branding`,
`local_contexto` e `local_scripts` pela regra canônica de `references/defaults.md` (na mesma
pasta desta referência) e passe os resultados ao verificador; paths relativos são
interpretados a partir de `--workspace`.

## Contratos dos scripts do consumidor

`gerar_imagem.py` recebe prompt e destino conforme o comando produzido pela rota e grava uma
imagem nesse destino. É requisito exclusivo de `--capability imagem-ia`. Autenticação, flags e
provedor pertencem ao workspace.

`compor_*.py` recebe os argumentos que o manifesto declara para a ação `compor`, cria a pasta de destino se
ela não existir e grava o render composto no destino declarado. Pelo menos um compositor precisa existir tanto
para `texto` quanto para `imagem-ia`. Duas declarações do manifesto decidem se a peça fecha:

- `sobrescrever`: a flag com que o script regrava um render que já existe (`"--sobrescrever"`), ou `true` se ele
  sempre regrava. Toda correção recompõe o mesmo arquivo. Sem a declaração, o fluxo para antes de gastar: já antes
  do rascunho, quando a rota paga imagem, e no portão, quando a peça já existe.
- `logRender`: o arquivo em que o script registra o texto que desenhou. Sem ele, arte com texto não passa do
  portão.

`validar_criativo.py` aceita o render, `--formato`, `--arquetipo` e, quando aplicáveis, `--texto-esperado`,
`--log-render` (o arquivo declarado em `logRender`) e `--baseline`. Imprime um JSON com `ok`, `artefatos`,
`checks` e `falhas`, e sai com `0` só quando nada reprovou:

```json
{
  "ok": true,
  "artefatos": ["marketing/criativos/renders/segmento/slug1.png"],
  "checks": [
    { "nome": "dimensao", "status": "pass" },
    { "nome": "contraste", "status": "warn" },
    { "nome": "texto_fiel", "status": "pass" }
  ],
  "falhas": []
}
```

- `checks` traz tudo o que foi conferido, com `status` `pass`, `warn`, `fail` ou `skip`. Sem ele a peça não fecha
  verde, mesmo com `ok: true`.
- Com `--texto-esperado`, o check `texto_fiel` compara o texto com o log do compositor e precisa sair em `pass` ou
  `warn`. Em `skip` ou ausente, o fluxo termina sem aprovação.
- Cada `fail` também entra em `falhas`, como `{ "criterio": "<nome do check>", "resumo": "<o que foi medido>" }`.
- Erro do próprio script (arquivo ausente, flag inválida) usa o critério `script`, para não virar correção de arte.

O preflight verifica apenas que esse layout está presente, incluindo o pacote `PIL` no venv.
Ele deliberadamente não importa Pillow nem executa esses scripts. Portanto, exit `0` não prova
qualidade visual, credenciais válidas, compatibilidade de flags ou sucesso de uma geração real.
Compositor e validador se provam sem custo, num PNG de exemplo, antes da primeira imagem paga.
