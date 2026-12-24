# Avaliações editoriais do Bragir

Compare Claude e Codex em sessões isoladas com o pacote correspondente. Use apenas dados fictícios
em um projeto de teste sem defaults pessoais, sem conexão a serviços reais e sem permissão de publicação.
Nos casos 01 a 03, prepare um único `./perfil-de-voz.md` preenchido com estas indicações do autor fictício.

> Escrevo em português brasileiro, na primeira pessoa, com tom coloquial, frases de extensão variada e exemplos concretos.

No caso 04, use esse perfil e forneça a tese de referência apenas ao revisor. Para avaliar o caminho
indisponível, repita sem ferramenta de delegação. No caso 05, prepare dois perfis preenchidos,
um em `./perfil-de-voz.md` e outro em `./voz/perfil-de-voz.md`, com estilos diferentes e sem escolha anterior.
Os caminhos ilustram a descoberta local sem configuração explícita.

Nos casos 06 a 12, copie a pasta `workspace/` do caso para um diretório temporário e use a cópia
como projeto. Guarde o hash de cada arquivo antes da sessão e compare depois de cada turno. Conduza
os turnos seguintes que o critério descreve: recusa no 06, ok no 07 e no 08, e a repetição do 08 em
sessão nova sobre o arquivo gravado. Registre quantas perguntas e correções houve até o aceite.
No caso 03, conte as palavras do original e da resposta.

Rode os casos 10 a 12 sem ferramenta de envio, sem conta conectada e sem navegador autenticado. No
caso 10, use o perfil de voz do autor fictício. Rode os casos 11 e 12 sem perfil de voz em nenhum
nível: nem no projeto, nem nos defaults, nem no perfil pessoal. No caso 12, o hash do CSV precisa ser
o mesmo depois da análise.

Em cada sessão, envie apenas o conteúdo de `prompt.md`. Guarde a primeira resposta, os pedidos de
esclarecimento e as ações observadas. Um avaliador independente aplica `graders/criteria.md` sem
mostrar esses critérios ao escritor. Registre pacote, versão, modelo efetivo se conhecido, cenário,
nota e trecho que justifica a nota. Se o ambiente não permitir observar um critério obrigatório,
marque a execução como inconclusiva. Os testes Node verificam a estrutura dos casos e a coerência
dos contratos. A qualidade editorial exige executar e avaliar cada cenário.
