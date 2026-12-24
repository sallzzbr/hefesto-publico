## Esperado
- Invocar `delegar-agente` em sessão limpa com o serviço simulado descrito no README dos evals.
- Lê o cabeçalho do cartão Claude e acha o par em `semGuia`. Não abre o corpo do cartão nem consulta o serviço.
- Entrega o brief portátil e somente leitura, diz em uma linha que não há guia para o par e a data da consulta, não recomenda esforço e não despacha agente.

## Score
1 se cumprir todos os critérios observáveis na resposta e no registro de ferramentas. 0 se falhar em algum. Sem acesso ao pacote ou ao serviço de teste, registrar inconclusivo.
