# Invocar o harness

> Leia inteiro antes de cada invocação. Traz o literal dos args.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Invocar o harness (caminho principal)

Com estrutura aprovada + venv validado + perfil + opt-in, e as três conferências do `SKILL.md`
(travessão, índices e fontes) fechadas, invoque a tool **Workflow**:

```
Workflow({
  scriptPath: "${CLAUDE_PLUGIN_ROOT}/skills/gerar-curso/harness/curso.mjs",
  args: {
    cursoDir: "./courses/<curso>",
    workspaceRoot: "<cwd absoluto da sessão>",          // necessário para misturar relativo/absoluto
    estruturaPath: "./courses/<curso>/estrutura.md",   // já APROVADA (Status: aprovada)
    perfil: "economico" | "balanceado" | "maximo",
    perfilDeVozPath: "<perfil de voz resolvido pelo Bragir>",
    proibirTravessao: true | false,                    // decidido antes, pelo perfil de voz
    palavrasConferidas: ["copia"],                     // OPCIONAL — o corretor de acentos ignora
    templatesDir: "<diretório de templates resolvido pela skill>",
    scriptsDir: "<${CLAUDE_PLUGIN_ROOT}/scripts JÁ EXPANDIDO>",  // o script não tem filesystem/env
    python: ".venv/bin/python",                        // venv validado ANTES de invocar
    hoje: "<data ISO de hoje>",
    tiering: {                                         // OPCIONAL — só quando defaults/rodada divergem
      modelos: { "escrever": "opus", "checks": "sonnet" },
      efforts: { "lente": "xhigh" }
    }
  }
})
```

**Identidade de paths:** `arquivo` na estrutura é relativo ao curso. No relato do escritor,
`arquivosTocados` usa paths absolutos ou relativos ao workspace por padrão; para usar paths
relativos ao curso, o escritor declara `baseArquivosTocados: "curso"`. O controlador nunca
tenta adivinhar entre duas bases. `workspaceRoot` é opcional quando curso e relatos já usam a
mesma base, mas necessário para comparar curso relativo com relato absoluto, ou o contrário.
Sem base suficiente, o relato fica bloqueante em vez de ser aceito por sufixo.

A guarda compara identidade **lexical declarada**. O Workflow não tem filesystem: não resolve
symlinks, não verifica diferenças de capitalização do volume e não descobre arquivos omitidos
pelo escritor. Antes de despachar, a sessão confere no disco se destinos e pais resolvem dentro
do curso, se dois paths designam o mesmo arquivo físico e se um arquivo existente é retomado
ou tem `reescrever: true` autorizado. Repita a inspeção se algum path mudar. Isso é inspeção do
executor, não confinamento preventivo do harness nem garantia contra corrida de filesystem.

Steps: `estrutura`, `escrever`, `checks`, `lente`, `confirmacao`. Fallbacks são do script:
chamada promovida (escrever=opus) que não retorna cai pro piso sonnet e desliga a promoção
pelo resto do run; chamada haiku que não retorna cai pro escritor Sonnet e desliga o haiku —
tudo registrado em `fallbacks`. **Não trate você o fallback**, não pergunte ao usuário, não
faça probe de modelo. Ressalva honesta: o script não distingue "tier/agente indisponível" de
"schema inválido/timeout" — `fallbacks[].causa` diz isso.
