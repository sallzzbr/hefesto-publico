# Pós-verde, fallback sequencial e relato final

> Leia quando o pacote ficar pronto, ou quando não houver opt-in ou a tool Workflow.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## Pós-verde (fora do harness)

1. **Apresente o pacote ao humano**: render final (Read no PNG), rationale da seleção, grid
   (roughs + candidatos), copy final (marcando se foi corrigida no run), findings
   não-bloqueantes. A decisão é dele.
2. **Após OK humano**: grave o registry canônico do criativo
   (`marketing/registry/criativos/<slug>.md` com briefing/execução/copy + linha em
   `_indice.csv`, `status: aprovado`) — o harness deixou os reports de validação prontos.
3. Aprendizado novo no run (campo `aprendizado:` em report) → promova pra seção
   `## Aprendizados de produção` de `branding/principios-criativos.md`.
   **Cláusula de inferência (bloqueante)** — antes de uma medição do run virar regra
   promovida, responda: (1) **quantos casos** foram olhados, e com que **variância**? (2) a
   amostra cobre as **variantes relevantes** (cor/modelo/contexto)? (3) qual
   **contra-exemplo** barato refutaria — foi checado? Medição sem essas três respostas se
   promove como OBSERVAÇÃO, não como regra.
4. Próximo passo do workspace: montar campanha e subir (commands do workspace, ex.:
   `/campanha-montar`). Commit é do humano — **o harness nunca commita**.

**Subida tem regra própria por objetivo de campanha.** Subir o criativo aprovado via API não
é um POST genérico: cada objetivo de campanha tem exigências próprias (ex.: Catalog Sales
exige formato específico de creative, e o conjunto de anúncios se cria do zero: clonar um
conjunto herda o produto promovido, que é imutável). O
pacote final deve **apontar para o playbook de subida do workspace** — o plugin não carrega
payloads, endpoints nem credenciais de subida.

## 🔁 Fallback sem multi-agente (sem opt-in ou sem a tool Workflow)

O protocolo não muda; só o paralelismo — e **os dois portões continuam obrigatórios**. Execute
você mesmo, sequencial: ficha da ideia (8 campos, texto puro) → OK humano → brief interrogado →
prancheta → rotas com roughs (`hermes:direcao-de-arte` como contrato) → humano escolhe vendo
→ candidatos (N conforme perfil) → seleção comparando com a baseline → composição →
pre-flight (`validar_criativo.py`) → crítica com os critérios A-Q de
`hermes:validar-criativo`, cada um pelo slug próprio (postura de refutar; qualquer bloqueante =
fail; plausível se confirma relendo; headline travada segue a mesma regra do harness) → correção pela tabela fail→ação (overlay recompõe grátis; IA re-gera, máx
2; copy reescreve) → teto de 3 iterações → pacote com rationale + reports gravados SEMPRE.

## Output

Relato curto ao final: slug, path da ficha da ideia (Portão 1) e headline aprovada, rota
aprovada (n/nome, Portão 2), iterações e rodadas de IA, veredito,
path do pacote e do render, modelos efetivos por step (do relatório do harness), fallbacks e
recusas de tiering se houve, e o próximo passo concreto.
