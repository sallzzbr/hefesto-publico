---
name: dev-loop
description: "Run dev-loop somente para software/código com SPEC ou plano aprovado: roda o dev-loop, implementa em loop, spec driven, loop até passar, run until the approved spec passes, modo econômico/balanceado/máximo nessa execução. Perfil não substitui SPEC. Não use sem SPEC, para multi-agente sem SPEC, mudança trivial ou escrever só SPEC (entregar). Dashboard, documento, processo, experimento, prompt, skill e agente são entregas não-software no Solo de entregar, mesmo com SPEC. Mudar perfil padrão é defaults."
---

# dev-loop

Na primeira utilização, leia [RUNTIME.md](../../RUNTIME.md). Antes de executar este fluxo, leia o [contrato de domínio completo](../../shared/skills/dev-loop/CONTRATO.md), incluindo os gates e formatos aplicáveis; abra as referências de domínio sob demanda. Os caminhos relativos no contrato são relativos à sua localização em shared, conforme RUNTIME. A instrução nativa deste arquivo e o RUNTIME governam ferramentas, paths, autorização e identidade de execução: referências históricas não autorizam chamadas de plataforma antigas, aliases de modelos ou configuração pessoal legada.

## Fluxo Codex

1. Confirme SPEC aprovada, critérios executáveis, prontidão, unidades disjuntas e branch de trabalho fora da principal. Trabalho novo sem SPEC volta a entregar; plano aprovado pode ser formalizado com o dono. SPEC-lite não entra. Onde o contrato manda montar o brief do arquiteto com `iris:delegar-agente`, exija a skill `iris:delegar-agente` do pacote iris disponível no ambiente desta sessão e siga a [verificação de dependência](../../DEPENDENCIAS.md). Ausência bloqueia a autoria do brief, sem fallback silencioso.
2. Exija o [contrato de qualidade](../../shared/skills/dev-loop/references/quality-contract.md) na SPEC, incluindo base, especialidades, convenções e decomposição; `spec-ids.mjs --quality` é o preflight obrigatório. SPEC antiga incompleta exige completar contrato e run novo. Leia spec-template.md, escada-ponytail.md (P1–P18) e protocolo-revisao-adversarial.md do domínio. Recomende perfil Econômico/Balanceado/Máximo: 1/2/3 lentes, unidades sequenciais no econômico, máximo 4 operários simultâneos nos demais. Piso de chamadas: 3 + iterações × (unidades + lentes + 2); consultas e confirmações aumentam o piso. Reaproveite opt-in multiagentes já concedido.
3. Leia [execução nativa](references/execucao.md), monte args reais e opere o bridge até concluir. Ele preserva o portão TDD confirmado por execução independente teste a teste, hashes reais dos testes, auditoria ponytail e revisão adversarial antes de verde. Cada teste é de reprodução (falha antes por asserção, passa depois) ou controle de preservação (verde antes e depois), conforme a coluna `Tipo` da SPEC (divergência bloqueia com `tipo-divergente`); verificações complementares não contam como teste. Suíte mista com reprodução vermelha e controles verdes abre o portão; erro de import, sintaxe ou infraestrutura e controle vermelho bloqueiam sem exceção.
4. Ausência de vermelho só segue por args de um run novo: `autorizacoesTdd` com a autorização registrada do dono (escopo, evidência, autor, data e `autorizacao`, a frase dele citada literalmente), depois de explicar a ele reprodução × preservação, e só no perfil `maximo` (fora dele é erro de Args antes de qualquer agente). No Solo não há exceção, nem com autorrevisão pelas lentes do perfil: a entrega passa para este Loop no perfil `maximo`, em run novo, com o opt-in de custo pedido e registrado no Log (decisão do dono, 2026-11-03). Sem esse opt-in, ou sem subagentes, fica bloqueada no portão. Quando a entrega passa para cá com fases já implementadas no Solo, elas contam como implementação anterior: o run leva `baseRef` + `vermelhoNaBase: true`, e `autorizacoesTdd` cobre só os critérios sem vermelho. Retomada com a implementação já na worktree não reverte nada: `baseRef` (o SHA completo do merge-base gravado no Log; outra forma é erro de Args) + `vermelhoNaBase` mede o vermelho numa cópia da base; `rebaselineTdd` quando a base não pode ser medida. Sem autorização registrada, não presuma exceção.
5. Teto de 3 iterações e 2 consultas por unidade/iteração. Consultas de arquitetura ficam serializadas; mudança de SPEC escala. Dependência sem justificativa e teste alterado são bloqueantes automáticos; escada vazia com arquivos tocados também, salvo `semCriacao: true` (só modificou o existente), e a auditoria confronta o diff com o relato; hash que não confere com a própria conferência é erro de transporte, recolhido uma vez, não teste alterado. Revisão/auditoria/confirmador ausente é erro, nunca ausência de finding. Falha de validação tem `natureza`; quando todas as falhas da iteração são de ambiente, o run encerra como erro (`motivo: "ambiente"`): corrija o ambiente (variável de cache no próprio comando de `validacoes`, ex.: `UV_CACHE_DIR=.cache/uv`), nunca código ou teste, e abra run novo.
6. Confira comandos de qualidade executados sem cache, inventário reconciliado (incluindo testes, apoio e SPEC autorizados) e qualityReview vinculada aos alvos de todos os checks. A auditoria confronta outputs literais; SPEC citada exige medida textual e linha existente. Falha funcional medida segue correção/revalidação, sem ser confundida com erro estrutural. Arquivo textual acima de 400 linhas exige decisão explícita de coesão; issue semântico passa por confirmação independente. Grave quality (contrato, execuções, inventário, revisão, confirmações e limitações), resultado, evidências, bloco ponytail completo, revisões e executor/modelo real no Log da entrega ou Relatório dev-loop da SPEC avulsa. Pendências fora do escopo têm destino próprio. Concluído no bridge não significa verde no domínio; trate bloqueado/escalado/erro (o escalado por teto de iterações traz `resumoDaEscalada`: só procedimento não é verde nem falha funcional; as outras escaladas não o trazem). Retorne a entregar Step 8, sem commit automático.

## Dependências e saída

No Solo, registre **revisão independente pendente** depois da autorrevisão até obter
a revisão humana no PR ou o parecer de outro contexto autorizado, conforme o
[contrato de qualidade](../../shared/skills/dev-loop/references/quality-contract.md).

Resolva inputs e destinos pelo RUNTIME: pedido explícito, AGENTS.md do workspace, defaults Codex do plugin, descoberta inequívoca, default do domínio. Artefatos pertencem ao workspace, nunca ao cache do pacote. Reutilize autorizações registradas no Log para a mesma entrega, ação e custo igual ou menor, inclusive na retomada; commit, push, PR e publicação continuam exigindo OK na sessão corrente e conferência do estado real. Verifique por leitura ou comando o que é mecânico (branch principal, validações, branch da entrega, `baseRef`) em vez de perguntar. Pergunta necessária segue o [contrato de conversa](../../shared/skills/descobrir/references/contrato-de-conversa.md): é curta, completa, registrada como `[pendente]` no Log quando muda args, escopo ou custo, fecha a mensagem e encerra o turno; o trabalho que não depende dela vem antes. Sem ferramenta/conector/dependência real, informe o passo bloqueado e a evidência faltante, sem inventar resultados ou instalar silenciosamente. O relatório distingue executado, proposto, bloqueado e não verificado, com paths e fontes reais.

O inventário usa `inspecionar-git.mjs quality <paths-json> [base [pendenciasPath]]` no diretório
`shared/skills/dev-loop/scripts/` do pacote resolvido. O argumento final é um único arquivo
de pendências local; passe `HEAD` quando não houver base explícita. Loop o encaminha pelo
harness; Solo aplica a mesma elegibilidade do [contrato](../../shared/skills/dev-loop/references/quality-contract.md):
fora de alvos, arquivos tocados/declarados, testes, apoio, SPEC e área de implementação.
O helper dispensa somente arquivo regular não rastreado ou ausente. Pendência exata regular
em HEAD ou índice segue o inventário normal, inclusive mudanças e remoções; recusa entrada
somente na base, diretório, symlink ou fuga. Flags `skip-worktree` ou `assume-unchanged` em alvos ou pendências recusam
a inspeção. Arquivos alheios marcados só passam com bytes literais, tipo e modo iguais ao
índice; ausência fora das regras sparse sem mudança base–índice é permitida. Diferenças ocultas, erro de
leitura ou índice unmerged recusam com diagnóstico, sem alterar bits Git. Preserve o JSON literal e todas as outras omissões.


Ausências sparse elegíveis usam um único lote NUL de membership; fallback prepara regras
e configuração uma vez por inventário, sem cache persistente. Symlink interno válido para
arquivo regular é objeto `symlink`, com zero linhas e bytes positivos de `readlink`, sem
ler conteúdo do alvo. No diff, novo link declarado usa `{path,type:"symlink",targetBase64}`.
Registre classificação, destino literal observado (ou bytes escapados/hex identificados),
resolução interna, limitação e inspeção na SPEC local inventariada. Evidência nontext cita
essa linha real da SPEC; nunca uma linha inventada no link. Links externos, dangling,
diretórios, tipos especiais e pendência-link continuam recusados.
