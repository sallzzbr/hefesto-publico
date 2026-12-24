# Higeia

Diagnóstico local de ambientes de IA, caches e simuladores. Node.js 22+; a revisão de repositórios também requer Git. A consulta ao Munin é opcional.

## Skills

| Skill | O que faz |
|---|---|
| `auditar-ambiente-ia` | Compara a origem, o escopo e os gatilhos de skills, comandos e agentes em um ou mais projetos, mostra quem esconde quem e indica onde corrigir ou reverter a configuração. |
| `revisar-residuos-ia` | Revisa resíduos de IA e arquiva worktrees inativas com prova de merge ou de cópia remota. |
| `limpar-computador` | Mede o espaço no Mac e limpa caches de Chrome, Claude e Slack com prévia e medição após reabertura. |
| `limpar-desenvolvimento` | Mede caches, simuladores e ambientes do uv no macOS, limpa módulos recompiláveis do Clang e retira simuladores iOS selecionados, com verificação do espaço livre. |

Peça “audite as skills deste projeto” ou “revise as worktrees antigas desta pasta”. Informe o diretório para ampliar a análise. A saída vai para a conversa.

Os diagnósticos devolvem JSON. Com `--resumo`, a saída tem até 30 mil caracteres, o limite do Claude Code, e diz quantos itens ficaram de fora. Com `--filtro "<termo>"`, traz completos só os itens que citam o termo. Sem as duas opções, sai o inventário inteiro, que convém gravar em um arquivo.

O inventário considera os perfis locais, fontes de projeto e os plugins instalados, seguindo o manifesto de cada um. Habilitação declarada pode depender da confiança do projeto e de políticas administrativas. A idade do último commit, versões antigas no cache e histórico de uso desconhecido são sinais para investigar. A análise Git local usa as referências disponíveis no disco.

Para investigar um rascunho que sobrou, peça “por que o Stop do Higeia não limpou este rascunho?”. No Claude, a auditoria confere a origem dos hooks e as causas conhecidas. No Codex, usa `diagnostico.mjs ambiente --resumo --hooks-codex --root "<projeto>"` e mostra o estado de cada evento segundo o Codex CLI. No sandbox do Codex, a consulta pode responder “Permissão negada”. Nesse caso, rode fora do sandbox ou confira em `/hooks`. Para confirmar que o hook executou, confira o resultado de uma sessão de teste. Sem o CLI ou sem suporte à consulta, o inventário de arquivos continua disponível.

Em uma dúvida de continuidade, a consulta ao contexto de projeto ou branch do Munin recupera até três notas pertinentes. Em máquinas sem o motor ou o acervo, as duas skills continuam.

## Conferir uma execução

Peça “confira se este workflow terminou, onde ficou a entrega e como retomar”. Informe a pasta do run Codex ou o registro do Claude se estiver fora das pastas examinadas no projeto. O relatório mostra o estado que o executor registrou, o desfecho do controlador e os arquivos que ele identificou. Uma execução encerrada pode ter terminado com bloqueio. Entregas e checkpoints ficam preservados.

## Arquivar uma worktree

Peça “confira se a worktree desta branch já foi integrada e prepare o arquivamento”. Informe a base e o remoto quando houver mais de uma opção. A prévia consulta o servidor e mostra o commit, a ação, o identificador do plano e, quando for enviar, o endereço que vai receber os commits. A remoção direta exige uma worktree sem alterações, sem outro repositório dentro, e evidência de que a sessão encerrou. Para branches com pelo menos 14 dias sem atividade Git e sem merge comprovado, o Higeia envia os commits se necessário e confere a ponta da branch no destino. A branch local continua disponível. Para recriar o checkout, use `git worktree add <nova-pasta> <branch>`. Se houver outra worktree do projeto registrada dentro da pasta, leve-a para fora antes: a prévia recusa a retirada e também o arquivamento de alterações locais.

Quando a branch já foi integrada e só restam arquivos ignorados, a prévia lista cada um com o tamanho. Você escolhe quais recriáveis apagar, como `node_modules`, e uma pasta para guardar o resto, como `.env`. O Higeia reconhece o recriável só pelo nome: confira se não há arquivo seu ali. A prévia também mostra os commits que nenhuma branch ou tag alcança e que só o histórico interno do git (reflog) ainda guarda. A retirada cria uma referência local para os que sumiriam com a worktree.

O push e a remoção têm até 10 minutos, tempo para os testes que o projeto rodar antes do envio. Se o git recusar, a resposta traz o motivo e mascara credenciais, chaves privadas e o que parece token. Um token curto, só de letras ou impresso de outro jeito pode escapar: leia o motivo antes de levá-lo para fora da conversa.

Para arquivar alterações locais, escolha os arquivos, uma branch remota de arquivo e uma pasta de recuperação no mesmo volume. O arquivamento confere o commit no remoto e copia o checkout e o índice para recuperação local. A worktree continua no lugar. Se quiser removê-la, peça uma nova prévia e confirme o plano específico de remoção. Arquivos ignorados e fora da seleção ficam disponíveis na recuperação local. O envio recusa nomes comuns de credencial, chave e banco e arquivos com cabeçalho de chave privada. Revise o resto, porque nem todo segredo é reconhecido.

## Potencial de limpeza

Os diagnósticos incluem `espaco`. Para uma estimativa conjunta, execute `node scripts/diagnostico.mjs espaco --root "<raiz dos projetos>" --root "<pasta de worktrees>"` com o script do pacote. O modo combinado mede uma única vez os caminhos sobrepostos. Cada volume mostra a capacidade, o espaço disponível, os bytes dos candidatos condicionais e seu percentual da capacidade. Uma referência de branch sozinha ocupa espaço compartilhado pelo Git e fica fora do cálculo.

Entram como candidatos condicionais as worktrees secundárias limpas integradas à base local, as pastas apenas com marcador do Codex e uma cópia excedente de cada arquivo de skill idêntico em outra origem. Confirme o vínculo com a sessão ou o gerenciador de plugins antes de qualquer ação. O tamanho de um pacote inteiro não pode ser inferido a partir de seu SKILL.md. Outras worktrees e artefatos ambíguos ficam em `preservarBytes`. O indicador cobre os locais examinados.

Em sistemas POSIX, a medida usa blocos alocados; no Windows usa tamanho lógico identificado no relatório. A medição preserva links simbólicos e exclui do potencial arquivos com vários hard links, que podem continuar alocados por outro caminho. Clones e snapshots do APFS também podem reduzir o espaço efetivamente liberado. Falhas de leitura aparecem em `limites` e marcam a estimativa parcial.

## Revisão de arquivos pessoais no macOS

Peça “mostre os compactados em Downloads” ou “revise os arquivos grandes de Documentos” para ver tamanho e ação por item. A skill `limpar-computador` com Python 3 pode guardar e restaurar arquivos regulares selecionados de Downloads e arquivos de pelo menos 500 MB em Mesa, Documentos e Filmes. A reserva mantém o arquivo no mesmo volume e a movimentação libera zero bytes. A quarentena original de instaladores continua acessível.

## Desenvolvimento no macOS

O modo `desenvolvimento` mede nas pastas padrão do usuário os caches identificados de Node, Python, Gradle, Xcode, Homebrew, SwiftPM, CocoaPods e Playwright. Em `espaco --desenvolvimento`, o mesmo inventário entra uma vez no total com as raízes de Git e IA. Cada categoria tem potencial em GB decimais e percentual da capacidade do volume. Os stores compartilhados ficam identificados para investigação.

O coletor lê o registro de imagens e os dispositivos do CoreSimulator. Compara versões numéricas da mesma plataforma e mede o arquivo de imagem no disco de origem. Aparelhos desligados sem inicialização, apps ou contêineres observados entram em revisão individual, inclusive na versão mais recente. Um sinal de uso preserva os dados do aparelho e mantém a imagem dependente e seu cache dyld fora do potencial até esclarecer a necessidade de compatibilidade. A imagem mais recente e registros incertos ficam preservados. O relatório distingue as ferramentas instaladas pelo uv e os ambientes encontrados no cache compartilhado. O Android AVD e suas imagens entram como ocupação a preservar. A cobertura inclui os caminhos padrão e as imagens registradas em DMG. Veja como o Xcode gerencia a retirada de [runtimes e dispositivos](https://developer.apple.com/documentation/safari-developer-tools/adding-additional-simulators).

### Limpar módulos do Clang

Peça “mostre a prévia do cache recriável do Xcode, limpe e confira quanto voltou ao disco”. A skill mede o subconjunto recompilável de ModuleCache.noindex, verifica o uso e reconstrói Foundation antes de expurgar os originais. Uma segunda compilação verifica a ferramenta. O relatório traz a redução da pasta, a variação líquida do espaço livre em GB e o percentual da capacidade do volume. Requer macOS, Xcode e Python 3.8+.

### Investigar ambientes Python

Use `node scripts/diagnostico.mjs uv --executavel "<nome>" --root "<projeto>"`. As raízes repetíveis indicam quais ambientes de projeto conferir. Sem filtro, o coletor investiga todos os ambientes Python sob `archive-v0`. Ele cruza os links dos índices do uv, as instalações da ferramenta, executáveis do usuário, as pastas `.venv` indicadas, o ambiente ativo e uma amostra dos arquivos abertos visíveis ao usuário no macOS. Mostra composição, referências, motivos e GB por classe. A análise mantém fontes diretas e itens adicionais na raiz para revisão individual. A medição expressa uma hipótese de recriação, sujeita à disponibilidade das dependências e à preservação do estado do consumidor. O coletor só lê arquivos e metadados, e o Higeia não retira ambientes. A manutenção é pelos comandos do uv, e o `uv cache prune` vale para o cache inteiro.

Para executar as provas de Claude-Mem, rode `python3 -B scripts/verificar-claude-mem.py` e forneça o JSON do modo uv a `python3 -B scripts/provar-ambientes-uv.py` pela entrada padrão. Para preparar uma lista exata de aparelhos e imagens, rode `node scripts/plano-ios.mjs "<modelo a manter>" "<versão do iOS>"`. Os três comandos produzem evidência em leitura. Para retirar dispositivos ou imagens de forma seletiva, gere o JSON com `scripts/plano-ios.mjs prever`, passando `--manter`, `--dispositivo` e `--imagem` conforme os IDs selecionados. Com a seleção autorizada, entregue aquele JSON ao modo `aplicar` pela entrada padrão. A skill detalha como conferir dependências, o estado dos simuladores preservados e a variação de espaço.

## Rascunhos por sessão

No macOS e Linux, Codex e Claude Code recebem uma instrução em `SessionStart` para criar cada arquivo descartável com o comando `novo` fornecido pelo hook. Ele cria um arquivo vazio, com nome aleatório, numa pasta privada do usuário e registra esse nome. O próximo `Stop` normal apaga o arquivo que estiver com o nome registrado, gravado pelo shell, por Write, por Edit ou por `apply_patch`. Uma sessão que apenas faz diagnósticos dispensa a criação de reservas. São necessários Node.js 22+ e Python 3.8+.

Parte das sessões do Claude Code 2.1.257 ou mais novo já recebe do cliente uma pasta temporária própria, indicada por `scratchpad_dir` no evento do hook. Nelas a instrução do Higeia não sai, para não haver duas ordens sobre o mesmo assunto. O `Stop` continua limpando o que a sessão já tinha reservado.

- **Entrega:** grave o resultado no projeto ou mova o rascunho para o destino final antes de concluir. Se a resposta apontar para uma reserva ou para a pasta da sessão, o hook retém o arquivo e pede ao agente que confira o destino e atualize o link.
- **Trabalho entre turnos ou em segundo plano:** aplique `reter CAMINHO` antes de iniciar e `liberar CAMINHO` quando terminar. O Claude pode informar trabalho em segundo plano no evento de parada. Nesse caso a coleta aguarda outro turno.
- **Interrupção:** na retomada da mesma sessão, o hook diz quantos rascunhos ficaram e em que pasta, enquanto o sistema a mantiver. Nas sessões com pasta própria do Claude ele não diz. Use `listar` para ver cada um.
- **Sobras antigas:** peça “mostre os rascunhos antigos do Higeia”. A skill `revisar-residuos-ia` lista os que estão parados há sete dias, de qualquer sessão, e só apaga com a sua autorização.
- **Cobertura:** a limpeza alcança arquivos criados com o comando `novo`. Se um link ou uma pasta ocupar o nome reservado, o item fica no lugar. Pastas de build, arquivos anteriores e temporários de outras ferramentas ficam fora da coleta. Os diagnósticos continuam disponíveis no Windows.

Abra uma nova sessão após instalar ou atualizar o plugin. No Codex, confira a habilitação e a confiança dos dois hooks em `/hooks`. No Claude Code, use `/hooks` para conferir a origem. O modo de diagnóstico não requer executar nenhum comando de rascunhos.
