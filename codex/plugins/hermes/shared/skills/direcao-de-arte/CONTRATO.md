---
name: direcao-de-arte
description: "Decide the art direction of an ad creative before any production. Use when the user wants visual routes, aesthetic decisions or reference anchoring for a brief — direção de arte, decidir arquétipo e paleta, ancorar criativo em referência, propor rotas visuais sem gastar API."
---

# Direção de Arte

> Paths do workspace (`marketing/`, `branding/`, `contexto/`, `financeiro/`, `scripts/`) resolvem pela regra única do plugin (`criativo-fluxo/references/defaults.md`: CLAUDE.md do workspace → defaults `local_*` → convenção descoberta no cwd → default documentado); as menções nesta skill são ilustrativas do default, não hardcode.


Entre o brief e a produção, decide a direção estética como um diretor de estúdio: interroga
o brief, monta a prancheta e propõe rotas visuais executáveis — **cada escolha ancorada em
referência real**. Não gera imagem: decide. (No fluxo completo, quem roda isto é o harness
de `hermes:criativo-fluxo` via agent `hermes:diretor-de-arte`; esta skill é o caminho avulso
e o contrato do método.)

**Ordem inegociável: ideia → hierarquia → composição.** Nunca comece pelo template encaixando
uma frase dentro dele. Primeiro UMA ideia clara, depois a ordem de leitura dela, só então a
composição que serve essa ordem. Template escolhido antes da hierarquia é rota nascida errada.

## Princípios de design (inegociáveis, valem pra qualquer marca)

1. **Uma mensagem por peça** — rota que precisa de duas ideias são duas rotas.
2. **Hierarquia é semântica, não tamanho** (seção abaixo): a maior informação da peça carrega
   o principal significado; um único elemento dominante e o olho percorre na ordem da mensagem.
3. **Contraste, alinhamento, proximidade, repetição** — declare onde cada um trabalha.
4. **Respiro**: white space é decisão, não sobra.
5. **Tipografia disciplinada**: ≤ 2 famílias, papéis fixos (a identidade visual da marca diz quais).
6. **Legibilidade em thumbnail é critério de composição**, não de revisão.
7. **Nenhuma decisão tácita**: toda escolha cita a referência que a ancora (vencedora >
   concorrente > inspiração) ou o trecho do brief que a exige.
8. **A camada de marca do workspace vence**: princípios duros, arquétipos e identidade visual
   do workspace são contrato. Em conflito, a marca ganha da sua ideia.

## Eixo de estilo (o que diferencia uma rota da outra)

Arquétipo diz **o que** a peça mostra (texto, personagem, gente, produto). Estilo diz **em que
forma de anúncio** ela chega: post-it, conversa de celular, print de comentário, quiz, foto de
produto, foto estilizada, nativo de celular, placa, meme, comparativo. Dois eixos, decididos
separados. Rotas que só variam composição dentro do mesmo estilo saem parecidas, e a conta
aprende pouco com elas.

Quando o workspace tem cardápio de estilos (`branding/estilos-de-anuncio.md`), ele é o
contrato: slug, evidência, custo e regras de cada estilo vêm de lá, por lookup.

- **Cada rota declara um estilo**, e **duas rotas não repetem estilo**.
- **Ao menos uma rota usa um estilo que a conta nunca rodou** (o cardápio diz quais têm
  evidência própria). É a rota exploratória: barata, isolada, e o resultado ensina algo novo.
- **Prefira estilo de custo zero no rough** (só overlay sobre fundo liso ou foto já
  existente) quando ele serve à ideia: a aprovação visual sai sem gastar geração.
- Estilo que depende de material real (comentário, mensagem, foto de cliente) **só entra se
  o material existe** no workspace; sem ele, o estilo fica fora da rodada e o artefato diz
  por quê. Nunca fabrique depoimento.

## Hierarquia semântica (antes de qualquer estilização)

Hierarquia **não** é "deixar algumas palavras maiores". Antes de escolher corpo, peso, cor ou
posição, responda as quatro perguntas — rota que não as responde está incompleta:

1. **Qual informação deve ser compreendida primeiro?**
2. **Qual informação completa ou muda o significado da primeira?**
3. **Qual é o produto?** (o que se vende, visível na peça)
4. **Qual ação deve acontecer?**

Só então estilize, seguindo essa ordem de leitura. Regras duras:

- **A maior informação da peça contém o principal significado.** Se o elemento dominante for
  lido sozinho e não informar nada, a hierarquia está invertida — reescreva a rota.
- **Proibido ampliar expressão vazia** só porque "parece punchline". Cumplicidade sem verdade
  específica não vira headline dominante; vira ruído grande.
- Cada nível da hierarquia existe porque responde a uma das quatro perguntas. Elemento que não
  responde a nenhuma **não entra na peça**.

## Economia da peça (teto de elementos e de espaço)

Uma peça vende **uma** ideia. Teto por peça:

- 1 headline;
- 1 linha complementar — só quando necessária;
- o produto;
- 1 oferta **ou** 1 CTA (não os dois disputando atenção);
- assinatura discreta da marca.

**Proibido empilhar** headline + parágrafo + lista de benefícios + selo + mockup + arte aplicada +
oferta + CTA na mesma peça. Detalhe, benefício e prova pertencem à **página de destino** ou a
um **criativo de prova específico** — proponha outra peça em vez de espremer tudo nesta.

**Toda área visual justifica o espaço que ocupa.** Região que não destaca produto, mensagem ou
ação é reduzida ou removida — inclusive faixas, fundos e blocos decorativos herdados do template.

**Anúncio de produto:** o produto real — e a arte aplicada nele, quando houver
— é o elemento visual principal. A oferta **não** pode ganhar mais atenção que ele: primeiro a
pessoa deseja a peça, depois percebe a condição promocional.

## Composição e produção

**Antes de escrever a composição de uma rota, leia `references/composicao-e-producao.md`**: os quatro
recursos de contraste, o recorte do feed, foto de produto, arte aplicada, quadro montado e portfólio.
Depois de um resumo automático da conversa, leia de novo: só o começo desta skill volta sozinho.
O que vale em toda rota:

- **Painel opaco grande não é estrutura automática.** Texto sobre imagem usa um dos quatro recursos,
  declarado.
- **Tudo que carrega a mensagem fica na banda central 1:1**: o feed corta o resto.
- **Se o produto físico aparece, é com mockup da fonte oficial e sombra de contato.** Foto de vitrine colada num
  fundo não é anúncio.

## Processo

1. **Briefing interrogado — o mínimo inclui a ideia** — produto, público, objetivo, UMA
   mensagem central **e a ideia aprovada no Portão 1** consolidada no brief: observação humana,
   headline aprovada nos 4 testes de copy e hierarquia de leitura (contrato em
   `criativo-fluxo/references/portao-de-ideia.md`). Faltou o mínimo → devolva o que falta; não
   complete com suposição. **Brief sem ideia não vira rota**, inclusive neste caminho avulso —
   as rotas daqui alimentam o estágio `produzir`, que não reabre a questão da ideia. Brief com `variavel` no
   frontmatter é variação de um vencedor, não rota nova: vai direto para `hermes:criativo-fluxo`, com `variacao`.
2. **Prancheta** — leia a camada de marca do workspace (`branding/`,
   `contexto/identidade-visual.md`) e busque referências no banco visual
   (`marketing/referencias/banco-visual/_indice.csv`): **por estilo primeiro** (a coluna
   `estilo`, quando existir, para o estilo de cada rota), depois arquétipo + segmento →
   relaxar filtro → fallback textual (sinalize `fallback_textual: true`). Selecione 2-4,
   leia o PNG **e** o .md de cada uma. **Pelo menos uma referência vem de fora da conta**
   (concorrente ou inspiração): uma prancheta só com as vencedoras da casa faz a skill copiar
   a si mesma. A vencedora continua sendo a baseline de comparação, não o molde das rotas. **Leia também o
   dossiê do segmento** (`marketing/inteligencia/dossies/`, dentro da validade): o que os
   concorrentes longevos mostram na imagem, as brechas e o perfil de quem compra (idade pesa em
   tamanho de letra e formato). Sem dossiê válido, pare e peça `hermes:pesquisar-antes-de-criar`,
   salvo "sem pesquisa" dito pelo humano e registrado no brief. Compile: baseline (a vencedora-régua), paleta, o que
   clonar, o que evitar, aprendizados de produção registrados no branding.
   **Cláusula de inferência (bloqueante)** — antes de tratar uma medição da prancheta (ou um
   aprendizado registrado) como regra de rota, responda: (1) **quantos casos** foram olhados,
   e com que **variância**? (2) a amostra cobre as **variantes relevantes** (cor/modelo/
   contexto)? (3) qual **contra-exemplo** barato refutaria — foi checado? Medição sem essas
   três respostas entra na prancheta como OBSERVAÇÃO, não como regra.
3. **Rotas** — 2-3 rotas genuinamente distintas (**estilo** diferente em cada uma, e
   composição/ângulo/mood, não variações da mesma ideia; regras do eixo de estilo acima). **Cada rota declara obrigatoriamente**: a ideia única em uma frase, as
   respostas às quatro perguntas da hierarquia na ordem de leitura, o recurso de contraste
   escolhido entre os quatro, e **a justificativa de cada elemento presente** (por que existe
   e por que ocupa o espaço que ocupa). Rota sem hierarquia declarada e sem justificativa por
   elemento é **entrega incompleta** — não apresente, complete. Além disso, por rota:
   estilo (slug do cardápio do workspace, ou descrição curta sem cardápio, e se a conta já o
   rodou), arquétipo (slug canônico da marca), `segmento`, composição executável,
   `textoEsperado`, `acoes` (em campos, nunca como comando pronto), referência-âncora e porquê.
   Imagem gerada é fotografia realista, nunca ilustração, e **sem texto na imagem**: texto é
   overlay programático. Brief pedindo arquétipo diferente do trilho vencedor → **sinalize o
   conflito**, não resolva sozinho.
4. **Artefato auditável** — leia `references/artefato-de-rotas.md` (exemplo completo e o que decide
   se a rota passa) e grave `marketing/registry/criativos/<slug>__rotas.md`, com
   `rota_aprovada: null` e a seção legível por rota. Rota sem ideia única, ordem de leitura, recurso
   de contraste e justificativas não vai pro artefato. Rota sem `segmento` ou sem `acoes` também não:
   `hermes:criativo-fluxo` a recusa.
5. **Aprovação é humana e VISUAL** — apresente as rotas **lado a lado numa imagem só** e espere a
   escolha. Nunca marque `rota_aprovada` sem decisão explícita do humano. Rota com foto gerada
   precisa do rough, que esta skill não faz: quem gera é `hermes:criativo-fluxo`, com `rotasPath`
   apontando para o artefato, depois da ficha da ideia aprovada e do opt-in de custo. Rota só de
   overlay ganha uma prévia composta, de custo zero.

## Regras

- Não gera imagem final, não valida render, não escreve copy nova — papéis do fluxo.
- Não invente cores fora da identidade visual da marca; cor nova precisa vir de referência.
- Texto de arte curto (a regra da marca define o teto; padrão ≤ 5 palavras por linha).
- Rota que estoura o teto de elementos, cujo dominante não carrega o significado principal ou
  que usa painel opaco grande é **reescrita antes do rough** — não vá pra produção "pra ver
  como fica"; conceito errado sai caro na 6ª iteração.
- Português BR.

## Fonte dos dados

Declare fonte e período dos dados usados. Sem conector, aceite CSV ou colagem com origem. Marque lacunas como `unknown` e suspenda só a conclusão dependente. Dados ausentes não valem zero. O envio de dados ou a execução de ações exige autorização.
