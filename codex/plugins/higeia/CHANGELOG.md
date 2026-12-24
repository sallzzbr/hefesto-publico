# Changelog

## 0.18.2 (2026-12-24)

- `revisar-residuos-ia`: a pasta para guardar os ignorados é recusada dentro da worktree, do projeto e do `.git` também quando o caminho vem por outro nome do mesmo lugar, como `/System/Volumes/Data/...` no Mac. Antes ela era aceita, e os arquivos guardados sumiam com a worktree.
- `revisar-residuos-ia`: outra worktree do projeto registrada dentro da pasta impede a retirada e o arquivamento por seleção. Antes, na seleção, ela ia junto para a cópia sem aviso, e um commit feito só nela podia se perder depois.
- `revisar-residuos-ia`: um repositório dentro de pasta versionada, que o `git status` não mostra, impede a retirada da worktree. Antes ele era apagado junto, sem aviso. Pasta versionada com nome fora de UTF-8, que não dá para conferir, também impede.
- `revisar-residuos-ia`: a prévia da branch inteira mostra em `destinoEnvio`, sem credencial, o endereço que vai receber os commits, e o envio vai só para ele. Antes ela mostrava só o nome do remoto. Quando o `pushurl` é o nome de outro remoto, o envio é recusado, porque o git seguiria o `pushurl` desse outro. No arquivamento por seleção, o hook `pre-push` também passa a receber o endereço, pelo qual o Git LFS acha o remoto de verdade.
- `revisar-residuos-ia`: o motivo de um envio recusado também esconde o usuário e a senha de `curl -u` e `--user`, a chave privada impressa numa linha ou em várias e o token de prefixo desconhecido. O nome do arquivo ou do teste que falhou continua visível. Um token curto ou só de letras ainda pode aparecer.

## 0.18.1 (2026-12-24)

- O `RUNTIME.md` manda abrir sem a conversa herdada (`fork_turns: "none"`), com brief completo, o papel que exige contexto separado ou tem modelo ou esforço pedido. Preferência que a sessão não puder atender é avisada, sem troca em silêncio. Nenhuma skill deste pacote abre esses papéis hoje (issue 303).
- Subagente que cai por rede, limite de uso ou interrupção pode receber o mesmo pedido de novo quando só lê ou quando dá para provar que nada foi gravado. Na dúvida, ou se algo foi gravado, continua tratado como erro.
- O pacote não traz mais `MODELOS.md` nem o protocolo dos controladores, que só Odin, Hermes e Mimyr usam. O `RUNTIME.md`, lido por toda skill, cai de 9,5 KB para 6 KB.
- `revisar-residuos-ia`: num run do Mimyr que terminou sem verde, o capítulo escrito aparece em `paraRevisao`, e o que não foi escrito fica fora das listas. Desde que o Mimyr relata os capítulos em todo desfecho, os dois saíam como entrega. No run verde nada muda.
- `auditar-ambiente-ia`: a consulta aos hooks do Codex diz a causa também quando ele fecha antes de ler o pedido, o que acontece com a máquina carregada. Antes a permissão negada podia aparecer como "Falha de comunicação com o Codex.".

## 0.18.0 — 2026-12-23

- O Stop apaga o rascunho gravado com Write, com Edit, com o `>` do shell ou com `apply_patch`, e `reter` e `liberar` aceitam todas essas formas. Antes, o que o Write e o Edit gravavam perdia o registro e ficava no disco. Link, pasta e arquivo citado na resposta continuam preservados, também quando ela cita só a pasta da sessão.
- No Claude, a sessão que já recebe do cliente uma pasta temporária própria (`scratchpad_dir` no evento do hook) deixa de receber a instrução de rascunhos do Higeia. O Stop continua limpando o que ela já tinha reservado. No Codex e nas outras sessões do Claude, nada muda.
- `revisar-residuos-ia` lista os rascunhos parados há sete dias, de qualquer sessão, e só apaga com a sua autorização. Quando o Python 3 falta ou não roda, o hook escreve o motivo na saída de erro.
- A prévia de uma worktree já integrada lista os arquivos ignorados com o tamanho e dá uma saída: você escolhe quais recriáveis apagar e uma pasta para guardar o resto. Os commits que só o reflog alcança também aparecem, e a retirada cria uma referência local para os que sumiriam com a worktree.
- O push e a remoção de worktree têm até 10 minutos, tempo para um hook que roda testes. A recusa traz o motivo do hook, do git ou do servidor, com credenciais em URL, cabeçalhos de autorização e tokens conhecidos mascarados. O arquivamento por seleção recusa mais nomes de credencial, como `producao.env`, `.p8`, `.jks` e `.pgpass`, e qualquer arquivo com cabeçalho de chave privada.
- A limpeza do cache de Chrome, Claude e Slack recusa, antes de fechar qualquer app, o pedido feito de dentro do app que abriu a sessão.
- `limpar-desenvolvimento` não retira mais ambientes do cache uv. A retirada recusava quase todo ambiente já usado e só aceitava uma versão do uv. O diagnóstico continua, e a manutenção fica com os comandos do uv.
- A auditoria inclui os comandos e agentes do Claude, segue o manifesto de cada plugin, lê descrições em várias linhas e mostra qual item do Claude abre quando dois têm o mesmo nome. Também lista o plugin guardado numa pasta de skills (`nome@skills-dir`) e avisa quando o Claude recusa um manifesto. O que ficou de fora aparece em `limites`. `--resumo` tem até 30 mil caracteres, e `--filtro` traz completos só os itens procurados.
- `auditar-ambiente-ia` explica por que um rascunho sobrou em cada cliente, e a consulta aos hooks do Codex diz quando a causa é permissão negada.
- `plano-ios.mjs` funciona quando o caminho do plugin passa por um link simbólico.
- O contrato de cada skill ficou abaixo de 12.000 bytes. O passo a passo longo foi para `references/`.

## 0.17.1 (2026-12-22)

- `MODELOS.md` troca exemplos de modelo, alguns já em retirada no Codex, por critério de escolha por papel e link para a página oficial. Também sai a contagem fixa de plugins. Quem pede um modelo passa a ser orientado a informar o `effort`, porque escolher só o modelo usa o effort padrão dele. A herança da sessão continua sendo o padrão (issue 276).

## 0.17.0 — 2026-11-29

- Arquiva alterações selecionadas com as conversões internas do Git. A prévia mostra os commits ainda por confirmar no destino e os arquivos deixados de fora. Após conferir o commit remoto, copia o checkout e o índice para recuperação local. A remoção da worktree tem prévia e confirmação próprias.

## 0.16.0 — 2026-11-28

- Compara a origem e o escopo de skills entre projetos, localiza a configuração lida e explica como reverter uma desativação. Usa exemplos para investigar gatilhos sobrepostos, indica as restrições encontradas na configuração e informa a janela de uso quando o cliente fornece evidência.

## 0.15.0 — 2026-11-28

- Prepara e aplica a retirada individual de um ambiente recriável do cache uv no macOS. Confere os arquivos contra uma reconstrução, testa o ambiente original antes da retirada e a cópia reconstruída após o isolamento. Mede a variação do espaço livre.

## 0.14.0 — 2026-11-26

- Prepara a retirada seletiva de dispositivos e imagens iOS por UUID. Revalida os alvos e dependências antes de cada exclusão pelo Xcode, confere os aparelhos preservados e mede GB e percentual do espaço livre. A prévia de imagens indica a cobertura do inventário da conta e bloqueia dependentes em Previews e XCTestDevices.

## 0.13.0 — 2026-11-26

- Mostra tamanho ocupado e ação por item na revisão das categorias pessoais do macOS. Preserva arquivos parciais ou de controle conhecidos e os nomes finais associados em Downloads.
- Guarda e restaura arquivos selecionados de Downloads, Mesa, Documentos e Filmes no mesmo volume, sem sobrescrever destinos. Mostra a ocupação da quarentena e mantém a recuperação de instaladores.

## 0.12.0 — 2026-11-25

- Em falhas de validação do Hermes e do Mimyr, distingue uma chamada interrompida de uma resposta já salva. Reconhece registros antigos e orienta repetir a validação dos arquivos existentes quando o replay repetiria o resultado.

- A revisão de resíduos identifica o estado de workflows pelo registro Claude ou pelo controlador Codex de origem. Confere a origem antes de associar arquivos e identifica material para revisão. No Claude, cruza o pedido de reinvocação com o histórico das chamadas e indica quais etapas um replay poderia repetir. No Codex, mostra os pedidos pendentes e a incerteza sobre a atividade da sessão.

## 0.11.0 — 2026-11-25

- Permite guardar um instalador selecionado de Downloads em quarentena e restaurá-lo ao nome original ou a outro nome escolhido. O diagnóstico mostra o espaço ocupado na quarentena.

## 0.10.1 — 2026-11-23

- A prévia de caches continua quando a leitura de um app é negada. O relatório identifica os apps medidos e calcula o subtotal em GB e percentual do volume.
- Ao encontrar acesso negado, a skill mostra onde conferir a permissão do app no macOS e como testar a leitura depois.

## 0.10.0 — 2026-11-23

- A skill `limpar-computador` mede em leitura os caches recriáveis e separa downloads, Lixeira, arquivos grandes e relatórios antigos para decisão. A prévia traz GB, percentual do volume e limites de acesso.
- Com autorização, o Higeia limpa caches de Chrome, Claude Desktop e Slack. Mede a redução após reabrir cada app e apresenta a variação de espaço livre do volume.

## 0.9.0 — 2026-11-23

- A limpeza de desenvolvimento estreia com módulos recompiláveis do Clang no macOS. A prévia seleciona arquivos pelo formato e pela identidade. A aplicação isola o lote, reconstrói Foundation pelo Xcode e mede o espaço disponível depois de verificar o compilador.

## 0.8.0 — 2026-11-23

- A auditoria consulta o Codex CLI para mostrar a habilitação e a confiança dos hooks SessionStart e Stop do Higeia por projeto. Falha na consulta preserva o restante do inventário.

## 0.7.0 — 2026-11-23

- Arquiva uma worktree secundária inativa após verificar o merge na base remota ou, para branches antigas, a cópia exata do commit no destino do push. A prévia identifica o checkout e a aplicação reconfere os arquivos locais antes da remoção.

## 0.6.0 — 2026-11-23

- Os hooks de sessão reservam e recolhem rascunhos individuais no macOS e Linux. Arquivos retidos ficam disponíveis na retomada e entregas movidas para o projeto são preservadas.

## 0.5.0 — 2026-11-23

- Confere a busca semântica do Claude-Mem, testa o erro de cada ambiente Chroma do uv e gera o plano de simuladores por modelo, versão e identificador.

## 0.4.0 — 2026-11-22

- Investiga ambientes arquivados pelo uv em leitura com evidência de vínculos, arquivos abertos e composição. A skill avalia o fluxo real de teste ao propor quais simuladores manter.

## 0.3.1 — 2026-11-22

- Refina a triagem de simuladores pelo histórico de inicialização, apps e contêineres observados. Distingue ferramentas instaladas com uv de ambientes encontrados no cache.

## 0.3.0 — 2026-11-22

- Nova skill `limpar-desenvolvimento` para medir caches e versões anteriores de simuladores no macOS. Mostra por categoria os GB e o percentual do volume, com revisão separada dos dados dos dispositivos.

## 0.2.0 — 2026-11-22

- Mede o potencial condicional em bytes e em percentual da capacidade de cada volume. O modo `espaco` consolida diagnósticos e raízes sobrepostas.

## 0.1.0

- Diagnóstico em leitura de skills e plugins, branches, worktrees e diretórios de execução. Contexto do Munin opcional por projeto e branch.
