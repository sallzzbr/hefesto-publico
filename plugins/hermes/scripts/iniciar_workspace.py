"""Cria um workspace novo no cwd, sem executar scripts nem instalar dependências."""
import argparse
import json
import os
from pathlib import Path
import stat

ROOT = Path(__file__).resolve().parents[1]
PASTAS = ("marketing/criativos/briefs", "marketing/criativos/base", "marketing/criativos/renders",
          "marketing/producao/pacotes-aprovacao", "marketing/registry/criativos", "contexto")
ARQUIVOS = {
    "perfil-do-negocio.md": "templates/perfil-do-negocio.md",
    "defaults.md": "templates/defaults.md",
    "marketing/registry/README.md": "templates/registry.md",
    "branding/arquetipos-criativos.md": "templates/arquetipos-criativos.md",
    "scripts/manifesto-scripts.json": "templates/manifesto-scripts.json",
    "scripts/compor_texto.py": "scripts/referencia/compor_texto.py",
    "scripts/validar_criativo.py": "scripts/referencia/validar_criativo.py",
}
# Índices vazios da análise diária. As colunas são as que templates/registry.md documenta.
INDICES = {
    "anuncios": "slug,meta_ad_id,atualizado_em,status,tipo_destino,proxima_acao,resultado_resumo,classificacao",
    "conjuntos": "slug,meta_adset_id,atualizado_em,status,proxima_acao",
    "campanhas": "slug,meta_campaign_id,atualizado_em,status,proxima_acao",
}


def preparar(relativo, dados=None, *, simular=False):
    """Prende cada ancestral por descritor quando o SO oferece openat."""
    partes = Path(relativo).parts
    pastas = partes if dados is None else partes[:-1]
    if os.name == "nt":
        atual = Path.cwd()
        for nome in partes:
            atual /= nome
            if os.path.lexists(atual) and atual.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                raise ValueError(f"link não permitido em {relativo}")
        if not simular:
            Path(*pastas).mkdir(parents=True, exist_ok=True)
        if dados is not None:
            if atual.exists():
                if not atual.is_file():
                    raise ValueError(f"destino inválido em {relativo}")
                return "preservado"
            if not simular:
                with atual.open("xb") as arquivo:
                    arquivo.write(dados)
    else:
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
        base = os.open(".", flags)
        try:
            for nome in pastas:
                try:
                    novo = os.open(nome, flags, dir_fd=base)
                except FileNotFoundError:
                    if simular:
                        return "criar"
                    os.mkdir(nome, dir_fd=base)
                    novo = os.open(nome, flags, dir_fd=base)
                os.close(base)
                base = novo
            if dados is not None:
                nome = partes[-1]
                try:
                    modo = os.stat(nome, dir_fd=base, follow_symlinks=False).st_mode
                except FileNotFoundError:
                    if not simular:
                        fd = os.open(nome, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                                     0o600, dir_fd=base)
                        with os.fdopen(fd, "wb") as arquivo:
                            arquivo.write(dados)
                else:
                    if not stat.S_ISREG(modo):
                        raise ValueError(f"destino inválido em {relativo}")
                    return "preservado"
        finally:
            os.close(base)
    return "criar" if simular else "preparado"


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--dry-run", action="store_true")
    args = cli.parse_args()
    try:
        plano = {p: None for p in PASTAS}
        plano.update({p: (ROOT / origem).read_bytes() for p, origem in ARQUIVOS.items()})
        plano.update({f"marketing/registry/{nivel}/_indice.csv": f"{colunas}\n".encode()
                      for nivel, colunas in INDICES.items()})
        resultado = {p: preparar(p, d, simular=True) for p, d in plano.items()}
        if not args.dry_run:
            resultado = {p: preparar(p, d) for p, d in plano.items()}
        print(json.dumps(resultado, ensure_ascii=False))
        return 0
    except (OSError, ValueError) as exc:
        print(json.dumps({"erro": str(exc)}))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
