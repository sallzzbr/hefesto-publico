# Provas do Claude-Mem com Chroma

Detalhes da seção "Verificações executáveis no macOS" da skill. As regras de preservação ficam lá.

## Ler as provas

`verificar-claude-mem.py` confere uma observação existente pelo ID, recupera a observação por busca e exige que uma consulta sem correspondência textual encontre memórias. A opção `--dados` aponta para a pasta do Claude-Mem quando o usuário usa um local personalizado. A saída omite os textos.

`provar-ambientes-uv.py` isola a inicialização de cada chroma-mcp com o sandbox do macOS. A regra reconhece a combinação chroma-mcp 0.2.6, mcp 1.6.0 e Pydantic 2.14.x com erro de importação de eval_type_backport. `candidato` marca o ambiente com essa falha que só tem referências de cache nas fontes examinadas e arquivos explicados pelos recibos ou pela estrutura do ambiente. É diagnóstico: não o apague à mão.

## Corrigir a falha conhecida

Para essa falha específica no Claude-Mem 13.6.0, ensaie a receita do consumidor acrescentando `--with pydantic==2.13.5` ao uvx que inicia `chroma-mcp==0.2.6`. Com o ensaio aprovado e a autorização do usuário, use a opção de processo `CLAUDE_MEM_CHROMA_UVX_PATH` apontando para um lançador privado chamado `uvx`: ele delega ao executável real do uv com `tool run`, acrescentando a restrição somente para esse pacote e versão. Configure a variável no ambiente do host que inicia o worker. Espere uma fila vazia, pare e inicie o worker com esse ambiente, confira o novo processo e rode a prova de consulta. Para outra versão, investigue a receita atual.
