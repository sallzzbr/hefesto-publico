# Retirar dispositivos e imagens iOS

Detalhes da seção "Retirar dispositivos e imagens iOS por ID" da skill. As regras de autorização e de preservação ficam lá.

## Ler a prévia

Use os UUIDs de imagem do registro que o Xcode mostra em `xcrun simctl runtime list -j`. A prévia traz o modelo, a versão, o ID e o tamanho informado pelo Xcode para os dados, os logs e a imagem. Um campo nulo indica tamanho indisponível. Para repor uma imagem depois, procure a versão em Xcode > Settings > Components. [Componentes do Xcode](https://developer.apple.com/documentation/xcode/downloading-and-installing-additional-xcode-components)

O campo `coberturaDependencias` diz o que foi conferido: o conjunto padrão, o Previews e o XCTestDevices da conta atual, quando encontrado. A seleção de aparelhos para exclusão cobre só o conjunto padrão. A prévia recusa aparelho ativo ou pareado, alvo ambíguo e imagem com algum dispositivo dependente fora da seleção.

## Conferir as outras contas do Mac

Em cada outra conta que usa o Simulator, peça que sejam conferidos:

- o conjunto padrão, com `xcrun simctl list -j devices`;
- o Previews, com `xcrun simctl --set previews list -j devices`;
- o XCTestDevices, se existir, com `xcrun simctl --set "$HOME/Library/Developer/XCTestDevices" list -j devices`;
- cada conjunto personalizado conhecido, com `xcrun simctl --set "<diretório>" list -j devices`, na conta que o usa.

Busque pela chave do runtime no campo `devices`.

## Conferir o resultado

O executor relê o inventário imediatamente antes de cada exclusão, usa apenas o `simctl` do Xcode e retira os aparelhos dependentes antes da imagem. No fim, confere a lista de apps dos aparelhos preservados que já estavam ligados. Nos desligados, confere o registro do aparelho e do runtime.

O espaço é uma medição do volume, sujeita à atividade concorrente e a liberações posteriores do APFS. Em falha parcial, a tentativa incerta exige inspeção do inventário, e os alvos restantes pedem outra prévia.
