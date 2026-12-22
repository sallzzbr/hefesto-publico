---
name: escrever-como-autor
description: "Use quando o usuário pedir conteúdo na própria voz, consistente com um perfil-de-voz.md e com personas locais: artigo, post, email, roteiro, resumo de um texto dele ou chamada para divulgar uma publicação. Para só revisar um rascunho pronto, use revisar-naturalidade."
---

# Escrever como autor

Na primeira utilização, leia `../../RUNTIME.md` e
`../../shared/skills/escrever-como-autor/CONTRATO.md`. Este entrypoint e o runtime prevalecem
para paths, ferramentas e autorização.

## Fluxo nativo

1. Resolva `local_voz` nesta ordem: `local_voz` no `AGENTS.md` do workspace; `local_voz` nos
   defaults Codex (`<CODEX_HOME>/hefesto/bragir/defaults.md` com `CODEX_HOME` definido e não vazio; senão `~/.codex/hefesto/bragir/defaults.md`); perfil no workspace
   (`./perfil-de-voz.md`, `./voz/perfil-de-voz.md`, legado `./voice-profile.md`); e, como default
   documentado, o perfil pessoal `<CODEX_HOME>/hefesto/bragir/perfil-de-voz.md` (com `CODEX_HOME` definido e não vazio; senão `~/.codex/hefesto/bragir/perfil-de-voz.md`), que vale sem registro
   nos defaults. Com `CODEX_HOME` explícito, arquivo ausente ali não autoriza fallback para `~/.codex`. Ignore scaffold vazio. Respeite a prioridade entre níveis; dentro da descoberta local, resolva concorrência pela regra abaixo. Leia o perfil escolhido por inteiro e não mescle perfis.
2. Sem perfil preenchido, pare antes de escrever na voz do autor e ofereça `bragir:analisar-voz` com amostras do usuário. O pacote não distribui perfil de voz. Scaffold vazio não é perfil.
3. Resolva personas no workspace. A persona calibra conhecimento, objeções e exemplos; ela não
   substitui a voz. Sem persona compatível, use a audiência do pedido ou do perfil. Avise
   se a ausência afetar a entrega para o público solicitado. Uso pessoal dispensa persona.
4. Para artigos ou opinião, extraia a tese do material do autor. Se faltar, peça a fonte.
   Sem material, proponha a tese em 3 a 5 linhas e o esqueleto e aguarde aprovação antes do
   rascunho. Use diretamente uma tese já aprovada. Para chamada de divulgação, ligue o motivo
   à abertura, ao convite e ao link, sem repetir a história ou a provocação. Não invente
   exemplo, cena, dado nem promessa sobre o artigo, e só use emoji se o pedido ou o perfil trouxer essa escolha. Pedido explícito de
   resumo pede síntese com menos palavras que o original, mesmo que ele já seja curto; não acrescente
   exemplo, explicação ou fecho, conte as palavras dos dois antes de entregar e corte se preciso.
   Preserve literalmente os trechos já aprovados em ajustes pontuais.
   Sem teto dado pelo autor, e fora do limite do resumo, privilegie fluidez e português correto, mesmo em registro informal.
   Aplique a voz ao texto inteiro. Exceção explícita do usuário prevalece nesta entrega;
   declare o ajuste e preserve o restante do perfil.
5. Antes de entregar artigos e posts, aplique `bragir:revisar-naturalidade` com o perfil e
   as fontes já resolvidos. Preserve tese, fatos, opiniões e incertezas; não gere um segundo
   texto nem alegue revisão independente. A revisão não chama este escritor de volta.
6. Entregue no formato, idioma, canal e extensão pedidos. Em resumos para arquivo pessoal e
   pedidos de texto pronto sem comentários, entregue só o texto, sem avisos sobre persona
   nem perguntas de revisão, e sem anunciar perfil, skill ou etapa antes dele. Resolva dúvidas indispensáveis antes de escrever.

Personas e perfis ficam no workspace ou path pessoal configurado, nunca no cache. Para criar uma
persona, use `gerenciar-personas`.

## Escolha entre perfis locais

Configuração explícita de `local_voz` mantém prioridade sobre a descoberta local; pedido explícito do dono prevalece. Não perguntar por concorrência em níveis inferiores quando o perfil já foi resolvido por um nível superior. Se nenhum perfil de leitura tiver sido resolvido por configuração explícita (inclusive quando ela aponta para scaffold vazio), e houver dois ou mais perfis locais preenchidos entre `./perfil-de-voz.md`, `./voz/perfil-de-voz.md` e `./voice-profile.md`, liste os caminhos e pergunte qual perfil usar; encerre o turno e aguarde. Não escolher pelo nome, ordem da lista, data ou tamanho, nem mesclar conteúdo. Um único perfil local preenchido resolve a leitura; scaffold vazio não conta como perfil de leitura.

Reaproveite a escolha na mesma sessão e no mesmo workspace, inclusive ao passar entre analisar-voz, escrever-como-autor e revisar-naturalidade, sem repetir a pergunta. Reconfira o path: se sumiu, se o workspace mudou, se há nova configuração explícita ou se o dono pediu outra voz, resolva novamente pelos dados atuais. Não grave essa preferência em defaults ou configuração sem pedido explícito. Não mescle perfis nem sobrescreva o não escolhido.

Escolher o perfil não autoriza sobrescrever seu arquivo. Em analisar-voz, continue mostrando destino e pedindo OK antes de sobrescrever. Scaffold existente continua candidato de destino para escrita: se houver múltiplos destinos e nenhuma escolha prévia que resolva, pergunte qual preencher. Uma escolha já dada de perfil resolve o destino correspondente; não substitua silenciosamente o perfil escolhido por um scaffold. A diferença entre leitura e destino de escrita não altera a prioridade da configuração explícita.
