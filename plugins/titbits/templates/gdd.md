# GDD — índice vigente

- estado: rascunho
- responsável: pendente
- aprovação do incremento: ausente

Sem versão registrada: este índice é o rascunho criado pelo preparar-jogo e ainda não tem baseline de relações. O criar-gdd preenche este índice no lugar, registra `- versão: 1` no cabeçalho e retira este aviso; mudanças seguintes seguem o histórico.

## Visão global
Conceito, público, pilares de experiência, plataforma/controles e limites. Separar decisão, hipótese e pendência. Relacionar loop, vitória/derrota/recomeço e progressão global. Sem fases fixas, documentar ciclos, regiões, eventos ou geração procedural.

## Mapa de documentos
| Domínio | Arquivo | Responsável | Estado |
|---|---|---|---|
| Visão e loop | visao.md | pendente | rascunho |
| Sistemas e regras | sistemas.md | game designer | rascunho |
| Progressão e fases | progressao.md | game designer | rascunho |
| Narrativa | narrativa.md | game designer | rascunho |
| Arte e câmera | arte.md | artista | rascunho |
| Áudio | audio.md | designer sonoro | rascunho |
| UX e acessibilidade | ux.md | designer + QA | rascunho |
| Restrições técnicas | tecnica.md | programador | rascunho |

Os documentos acima dão a visão de cada domínio e não declaram ID. Cada mecânica ou requisito tem o próprio arquivo, com um ID só, criado quando o requisito nasce:

| Requisito | Prefixo | Arquivo |
|---|---|---|
| Mecânica ou regra | MEC | `mecanicas/<id>.md` |
| Fase | FAS | `fases/<id>.md` |
| Narrativa | NAR | `narrativa/<id>.md` |
| Direção de arte | ART | `arte/<id>.md` |
| Áudio | AUD | `audio/<id>.md` |
| Fluxo ou interface | UX | `ux/<id>.md` |
| Restrição técnica | TEC | `tecnica/<id>.md` |

A conferência compara o arquivo inteiro. Com dois requisitos no mesmo arquivo, mudar um marca também o outro e tudo o que depende dele.

## Requisitos
| ID | Regra/experiência esperada | Estado | Responsável | Verificação | Histórico |
|---|---|---|---|---|---|

## Próximo incremento
Escopo aprovado, fora de escopo, placeholders, dependências, hipóteses a testar e critérios de parada. Fases posteriores têm intenção inicial; fase em produção tem contrato detalhado. Não exigir arte final para testar mecânica.

## Histórico relacionado
Links para DEC/EXP; texto substituído fica em ../historico/, não como regra vigente.

## Mapa de sistemas e relações
Para cada sistema: intenção, entradas, saídas, estados, dependências confirmadas, dúvidas e dono. Declarar cada ID uma única vez, no arquivo do próprio requisito, seguindo ../referencias/continuidade.md do jogo preparado. Cobertura não mapeada permanece pendente. Relacionar sistemas a fases, UX, narrativa, inventário de assets e fichas de produção.

## Experiência e conteúdo
Fluxos/controles/feedback, falhas e retomada, acessibilidade e validação por plataforma. Narrativa: intenção, estados, pré-requisitos e consequências. Economia/progressão quando aplicáveis: fontes/gastos, curvas, risco de estratégia dominante e dados necessários.

## Decisão e caderno visual
- decisão solicitada, alternativas, proposta recomendada e evidência que mudaria a escolha:
- fluxo de entrada, situação, comando, resposta, exceção, desfecho e retorno:
- referências da modalidade, variante escolhida e exemplos permitidos e proibidos, se aplicáveis:
- índice de telas e estados, arte conceitual ou captura, dispositivos e limites verificados:
- edição visual correspondente, revisão de origem, responsável e pendências:
- aprovação por assunto, fonte e alcance, próxima decisão e teste:
