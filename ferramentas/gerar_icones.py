"""Gera os PNG do icone a partir do mesmo desenho de site/icone.svg. Precisa do Pillow.

  python ferramentas/gerar_icones.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

SITE = Path(__file__).resolve().parent.parent / "site"
VERDE, AMARELO, BRANCO = "#0f5c46", "#f2b63c", "#ffffff"


def desenhar(lado, cheio):
    e = 4 * lado / 32  # desenha quatro vezes maior e reduz, para a borda sair lisa
    im = Image.new("RGBA", (4 * lado, 4 * lado), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, 4 * lado, 4 * lado), 0 if cheio else 6 * e, fill=VERDE)
    # O Android corta a borda do icone cheio: o desenho fica menor, no meio
    k = 0.72 if cheio else 1

    def p(v):
        return (16 + (v - 16) * k) * e
    d.rounded_rectangle((p(7), p(8), p(15), p(16)), 2 * e * k, fill=AMARELO)
    for x1, x2, y in ((19, 25, 9.5), (19, 23, 14.5), (7, 25, 21), (7, 18, 25)):
        d.rounded_rectangle((p(x1 - 1), p(y - 1), p(x2 + 1), p(y + 1)), e * k, fill=BRANCO)
    return im.resize((lado, lado), Image.LANCZOS)


def main():
    for nome, lado, cheio in (("icone-192", 192, False), ("icone-512", 512, False), ("icone-cheio", 512, True)):
        desenhar(lado, cheio).save(SITE / f"{nome}.png", optimize=True)


if __name__ == "__main__":
    main()
