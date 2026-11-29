---
name: limpar-desenvolvimento
description: "Measure and clean development caches and older simulator runtimes on macOS. Use when o usuário pedir para limpar o cache de módulos do Xcode, medir caches de desenvolvimento, simuladores antigos, ambientes recriáveis do cache uv, espaço liberável em GB ou percentual do disco por categoria."
---

# limpar-desenvolvimento

Leia [o runtime](../../RUNTIME.md) e [o contrato](../../shared/skills/limpar-desenvolvimento/CONTRATO.md) antes de executar.

No macOS, execute com Node.js 22+ o [coletor do pacote](../../shared/scripts/diagnostico.mjs) no modo `desenvolvimento`. Para um pedido combinado, use `espaco --desenvolvimento` e as raízes do usuário. Apresente por categoria e por volume as estimativas em GB e percentual conforme o contrato.

Quando o pedido envolver Claude-Mem, execute a [prova de consulta](../../shared/scripts/verificar-claude-mem.py) e passe o inventário uv à [prova dos ambientes](../../shared/scripts/provar-ambientes-uv.py). Para manter determinado modelo e versão do iOS, use a consulta em leitura do [planejador](../../shared/scripts/plano-ios.mjs). Para retirar dispositivos ou imagens aprovados, use o mesmo script com `prever --manter <UDID> [--dispositivo <UDID>] [--imagem <UUID>]` e entregue o JSON da prévia a `aplicar` pela entrada padrão após a autorização. Use o contrato para esclarecer a perda de dados, as dependências e a conferência do resultado.

Para retirar um ambiente de ferramenta do uv, siga a seleção JSON e a prova funcional do contrato com o [executor do uv](../../shared/scripts/limpar-ambiente-uv.py). Use `prever` e aplique somente o JSON do alvo autorizado.

Para limpeza de módulos do Xcode, use o [executor de módulos do Clang](../../shared/scripts/cache-modulos.py) com `prever` e, para o lote autorizado, `aplicar <plano>`. Siga o contrato para a medição final e a recuperação.
