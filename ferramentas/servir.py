"""Site e servidor juntos no seu computador: python ferramentas/servir.py  ->  http://localhost:5180

O banco de teste fica em .local/, fora do Git.
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORTA = int(os.environ.get("PORT", 5180))
RAIZ = Path(__file__).resolve().parent.parent
os.environ.setdefault("MURAL_BANCO", str(RAIZ / ".local" / "mural.db"))
os.environ.setdefault("MURAL_SITE", f"http://localhost:{PORTA}")
sys.path.insert(0, str(RAIZ / "servidor"))
import mural  # noqa: E402


class Local(mural.Pedido, SimpleHTTPRequestHandler):
    origens = {f"http://localhost:{PORTA}", f"http://127.0.0.1:{PORTA}"}
    nome_biscoito, extra = "mural-local", ""  # sem HTTPS no computador
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".svg": "image/svg+xml"}

    def __init__(self, *a):
        SimpleHTTPRequestHandler.__init__(self, *a, directory=str(RAIZ / "site"))

    def do_GET(self):
        if self.path.startswith("/api/"):
            self.atender()
        else:
            SimpleHTTPRequestHandler.do_GET(self)

    def end_headers(self):
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
            # A mesma regra do servidor: o que quebraria no ar quebra aqui tambem
            self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; "
                             "base-uri 'none'; form-action 'none'")
        super().end_headers()


def main():
    if sys.argv[1:]:
        return mural.main(sys.argv[1:])
    Path(mural.BANCO).parent.mkdir(exist_ok=True)
    mural.preparar()
    print(f"http://localhost:{PORTA}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORTA), Local).serve_forever()


if __name__ == "__main__":
    main()
