# Plano de custo e invariantes do harness

> Leia antes de pedir o opt-in.
> Caminhos entre crases partem da pasta da skill, como no `SKILL.md`. Troque `${CLAUDE_PLUGIN_ROOT}` pela
> raiz do plugin que o `SKILL.md` informa: na leitura deste arquivo a variável não é expandida.
> Os paths do workspace resolvem pela regra única de `references/defaults.md`; os literais são ilustrativos do
> default, não hardcode.

## 💸 Plano de custo/rigor (OBRIGATÓRIO antes de invocar)

Leia os defaults do usuário (`~/.claude/hermes/defaults.md`, campos `criativo_*` — contrato
em `references/defaults.md`) e traduza TODOS os campos presentes:
`criativo_diretor: opus` → `tiering.modelos.rotas=opus` (desliga a promoção a Fable);
`criativo_haiku: desligado` → `roughs/composicao/preflight/pacote=sonnet`;
`criativo_produtor: opus` → `producao=opus` e `correcao=opus`;
`criativo_perfil` → vira o arg `perfil` do Workflow;
`criativo_modelo_por_step` / `criativo_effort_por_step` → entradas em `tiering.modelos` /
`tiering.efforts` tal qual (a whitelist do harness decide e registra recusas).
Arquivo/campos ausentes → **não pergunte nada e não monte `tiering`**: os defaults embutidos
do script já são o comportamento certo (diretor fable·high com fallback opus, produtor
sonnet, validador opus·high, mecânicos haiku·low, perfil balanceado).

| Perfil | Rotas | Candidatos/rodada | Quando sugerir |
|---|---|---|---|
| `economico` | 2 | 2 | variação simples de vencedor, arquétipo texto |
| `balanceado` (default) | 3 | 3 | caso comum |
| `maximo` | 3 | 4 | conceito novo, aposta cara, segmento novo |

Variação controlada é sempre 1 rota. Com a variável `imagem`, custa 1 rough e os candidatos do perfil; com as
outras, nenhuma imagem. Com `rotasPath` no estágio `rotas`, conte só os roughs que ainda não estão no disco.

Custo de imagem por run (arquétipo IA): roughs = 1 por rota; candidatos = N na rodada
inicial e N-1 (mín. 2) nas re-gerações — com o teto de 3 iterações, o teto de rodadas de
geração coincide com o de iterações. Estime os candidatos com o `tamanho` e o `provedor` da
ação `gerar`, que são os da versão final, e os roughs com os de `gerar.rough`, quando houver.
Cada comando tem **uma tentativa**, sem retry
automático. Falha ou retorno incerto interrompe o fluxo; preserve recibos, logs e arquivos,
reconcilie o efeito real com o humano e revise a estimativa antes de autorizar outra
tentativa. Re-geração por crítica é uma rodada distinta, dentro do teto e orçamento
autorizados; não é retry de comando falho. Isso vale também no modo Solo. Estime e diga. Agentes: estágio A = 1 diretor (+1 leitor do pai, em
variação controlada) + 1 mecânico por rough; estágio B = 1 portão + por iteração (até 3): [1 produtor + 1 seleção
SOMENTE quando a iteração gera candidatos — iteração de correção só-overlay não os chama] +
2 mecânicos (composição + pre-flight) + 1 crit (+1 confirmação por finding plausível; com a
headline travada, +1 confirmação de promessa por `headline_tem_ideia` na headline) +
1 correção (iterações que não fecham) — e 1 pacote no fim (também nos escalados com
histórico). Faça a pergunta de **opt-in explícito**: *"posso orquestrar com multi-agentes?
(~N agentes, ~M chamadas de imagem)"*. Sem opt-in → fallback sequencial (`references/pos-verde-e-fallback.md`).

Invariantes que NENHUM perfil remove (estão no script): portão de rota aprovada antes de
qualquer candidato — e a rota aprovada precisa ter **rough no disco** (a aprovação é VISUAL;
sem rough o portão bloqueia); em arquétipo com imagem IA o comando de overlay carrega o
placeholder **`{{BASE}}`** e a troca pelo candidato selecionado é feita em código (o mecânico
nunca edita comando); seleção pelo validador (nunca pelo produtor); pre-flight + crítica em
toda iteração — pre-flight que **quebra** (exit ≠ 0 sem falha nomeada) aborta o run, não
passa; **qualquer bloqueante confirmado = fail** (não existe "1 fail vira borderline");
finding plausível confirmado antes de virar retrabalho, e **refutação sem porque** não o
descarta (o schema do veredito exige `porque` não vazio e o controlador recusa `porque` só com
espaços ou caracteres invisíveis, como U+200B: o finding segue bloqueante, com o motivo em `findingsJulgados`); teto de 3 iterações (o teto de
rodadas de geração coincide com ele no default); arquétipo `texto` **nunca** liga geração de
imagem (finding com custo `ia` é coergido a overlay, em código); falha de overlay recompõe
sem re-gerar (custo zero); correção que não muda nada **escala** em vez de queimar teto;
crit/confirmação/seleção/pacote que não retornam ABORTAM o run (fail-closed, reinvocável);
reports de validação gravados SEMPRE que houve iteração (verde ou escalado); e **Haiku
somente nos steps mecânicos whitelisted em código**.
