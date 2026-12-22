"""Roda todos os testes e conferencias: python ferramentas/conferir.py"""
import compileall
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def main():
    passos = [["node", "--test", "ferramentas/testes.mjs"], [sys.executable, "ferramentas/testar_servidor.py"]]
    passos += [["node", "--check", str(f.relative_to(RAIZ))] for f in sorted((RAIZ / "site").glob("*.js"))]
    for p in passos:
        r = subprocess.run(p, cwd=RAIZ, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode:
            print(r.stdout, r.stderr, sep="\n")
            sys.exit(f"Falhou: {' '.join(p)}")
    if not all(compileall.compile_dir(RAIZ / d, quiet=1) for d in ("servidor", "ferramentas")):
        sys.exit("Falhou: sintaxe do Python")
    print("Tudo certo.")


if __name__ == "__main__":
    main()
