// Depois de resumir a conversa, o Claude Code devolve só o começo de cada skill: 5.000 tokens, perto de
// 12.000 bytes nos textos deste repositório. O que vem depois some sem aviso, então regra, proibição e
// pedido de autorização precisam caber ali. O passo a passo longo fica em references/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TETO = 12_000;
const skills = fileURLToPath(new URL('../skills/', import.meta.url));
const ler = nome => readFileSync(join(skills, nome, 'SKILL.md'), 'utf8');

// Trecho literal de cada regra que decide o que pode ser apagado, enviado ou preservado.
const REGRAS = {
  'limpar-desenvolvimento': [
    'reaproveite a autorização para o lote apresentado. Em um pedido só de prévia, termine aqui.',
    'Aparelho com sinais de uso, estado ativo ou leitura inconclusiva fica preservado',
    'Não apague pastas nem links do cache do uv à mão',
    'A manutenção é pelos comandos do próprio uv, só com autorização explícita',
    'Excluir um aparelho apaga os dados locais dele',
    'Antes de pedir a autorização, leia [retirar-simuladores.md]',
    'Um dependente em Previews ou XCTestDevices bloqueia a retirada da imagem.',
    'Preserve-a se houver dependentes em outra conta ou em conjunto personalizado',
    'Aplique só com autorização explícita para os IDs da prévia',
    'confira se o executor e o simctl terminaram antes de remover a trava vazia',
    'Preserve as combinações que funcionam, os erros diferentes, os itens inconclusivos',
    'A remoção de módulos requer o modo explícito de aplicação.',
  ],
  'revisar-residuos-ia': [
    'Consulte apenas o pacote de confiança que executou o workflow.',
    'Um resultado verde ainda precisa de aprovação humana antes da publicação.',
    'o plano apaga todos os `arquivos`: se houver mais, diga isso ao usuário.',
    'Só com a autorização do usuário para essa lista, repita o comando com o valor de `plano` no fim.',
    'Worktrees administradas por aplicativos devem seguir o fluxo do aplicativo.',
    'Sem ela e com menos de 14 dias desde o sinal Git mais recente',
    'a prévia traz em `destinoEnvio` o endereço que vai recebê-los',
    'mostre-o antes de pedir a autorização.',
    'Faça isso somente com inatividade confirmada e autorização para a ação e o destino apresentados.',
    'Mostre a lista com os tamanhos e pergunte o destino',
    'pergunte se há arquivo próprio ali',
    'Mostre a lista antes de pedir a autorização.',
    'Revise com o usuário o conteúdo selecionado e o histórico antes de autorizar o envio.',
    'uma autorização específica para essa prévia',
    'Descartar a pasta de recuperação, uma cópia ou uma referência local exige autorização explícita.',
  ],
};

for (const nome of readdirSync(skills)) {
  test(`${nome}: a skill inteira e cada regra cabem no que sobra depois do resumo da conversa`, () => {
    const raw = ler(nome), devolvido = Buffer.from(raw).subarray(0, TETO).toString();
    for (const regra of REGRAS[nome] || []) assert.ok(devolvido.includes(regra), `fora dos primeiros ${TETO} bytes: ${regra}`);
    assert.ok(Buffer.byteLength(raw) <= TETO, `${Buffer.byteLength(raw)} bytes`);
  });
}

test('toda skill com regra listada existe', () => {
  assert.deepEqual(Object.keys(REGRAS).filter(nome => !existsSync(join(skills, nome, 'SKILL.md'))), []);
});

test('cada arquivo de references é citado pela skill, e cada citação existe', () => {
  for (const nome of readdirSync(skills)) {
    const citados = [...ler(nome).matchAll(/\]\((references\/[^)#]+)\)/g)].map(m => m[1]);
    for (const citado of citados) assert.ok(existsSync(join(skills, nome, citado)), `${nome}: ${citado}`);
    const pasta = join(skills, nome, 'references');
    const presentes = existsSync(pasta) ? readdirSync(pasta).map(f => 'references/' + f) : [];
    assert.deepEqual([...new Set(citados)].sort(), presentes.sort(), nome);
  }
});
