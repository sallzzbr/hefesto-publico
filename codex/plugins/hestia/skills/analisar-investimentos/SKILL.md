---
name: analisar-investimentos
description: Use quando o usuário quiser entender carteira, proventos, rendimento, evolução e metas, ou simular juros compostos e aporte necessário com premissas explícitas.
---

# Analisar Investimentos

Na primeira utilização, leia `../../RUNTIME.md` e `../../shared/skills/orcamento/references/defaults.md`.
Antes de executar este fluxo, leia `../../shared/skills/analisar-investimentos/CONTRATO.md`, que traz as regras e
as proibições, e, antes de cada fase, a reference que ele indica em **Leitura por fase**
(`../../shared/skills/analisar-investimentos/references/`). Após uma compactação, releia esta skill, o contrato e
a reference da fase atual antes de agir. Este entrypoint e o runtime prevalecem para paths, ferramentas e
autorização.

## Fluxo nativo

1. Resolva `investimentos/` e leia carteira, movimentos, snapshots e metas. Sem leitura do Drive,
   pare com instrução útil; nunca estime dados ausentes.
2. Para rendimento, metas e simulação, execute respectivamente `../../shared/scripts/rendimento.py`,
   `meta.py` e `juros_compostos.py`. Use as tabelas em `../../shared/tabelas/`. Narre recusas,
   base insuficiente, bruto/líquido e tributação exatamente como o contrato e a reference da fase definem. Rendimento usa
   somente fluxos entre os snapshots efetivos de cada ativo. Omita `--movimentos` apenas se a ausência de fluxos foi confirmada. Aporte ou resgate no dia
   do primeiro ou do último print só entra na conta com a resposta gravada no snapshot
   (`inclui_movimentos_do_dia`). Sem ela, o ativo fica fora, com `dias_sem_resposta`: pergunte se o saldo daquele
   dia já trazia o movimento e ofereça gravar a resposta pela `investimentos`. `saldo_mudou_sem_movimento` traz
   os ativos com a variação inteira contada como rendimento: diga quais são, do maior percentual ao menor.
   Pergunte se faltou registrar algum aporte ou resgate antes de dizer que renderam. Total `null` significa nada
   calculado, com o motivo, nunca rendimento zero; com `snapshot_antes_do_inicio`, diga que há print
   anterior e ofereça o `inicio_sugerido`; com `falta_snapshot_no_fim`, diga que falta o print do fim e ofereça
   o `fim_sugerido`, se vier. Ativo com `snapshots_no_periodo: 0` pode não ter sido atualizado ou já ter saído:
   pergunte. Para metas, pergunte quanto já foi juntado em cada meta, a
   cada análise: nenhum arquivo guarda esse valor, e a resposta diz que ele foi informado agora. Com várias metas no cadastro,
   `--meta` não atribui fluxos: ritmo exige histórico realmente recortado e declaração
   `--movimentos-da-meta <nome>`, ou permanece indisponível sem inventar rateio.
   Com `rendimento.py --carteira <arquivo> --hoje AAAA-MM-DD`, narre a alocação atual.
   Para evolução pela classe atual inclua `--snapshots` e `--movimentos` e só compare datas completas.
   Ativo em `presumidos_inexistentes` ficou fora daquele total porque nenhum arquivo prova que existia na data:
   pergunte se já existia antes de ler o salto entre duas datas como ganho ou perda.
   `--movimentos` também fornece os proventos do período por mês e ativo, mesmo sem snapshots.
3. Simulação exige premissas aceitas e sempre usa três cenários. Use `--taxas "8,5;10;12"` para três percentuais, com vírgula decimal e ponto e vírgula entre cenários. Taxas são hipóteses declaradas,
   nunca previsão. Não calcule de cabeça nem contorne exit de recusa.
4. Educação, cálculo e simulação são permitidos. Opinião somente se pedida e apenas sobre
   alocação entre classes, com disclaimer. Nunca recomende ativo, corretora, compra ou venda.

## Confirmação antes de gravar

Esta skill é leitura. O pedido de análise não autoriza a escrita de relatório: antes de salvar
um relatório em arquivo separado, mostre o caminho e o conteúdo e espere o ok do usuário. A
única exceção é o usuário dizer explicitamente, nesta sessão, que pode gravar sem mostrar. Esta
regra prevalece sobre o reaproveitamento de autorização do runtime.

Mudança de meta vai para `investimentos`. Dados nunca ficam no cache.
