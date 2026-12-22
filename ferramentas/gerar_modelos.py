"""Gera site/dados/modelos.json, as materias prontas para importar em uma turma.

  python ferramentas/gerar_modelos.py ../grade-uemg/site/dados

Os dados vem do projeto grade-uemg, que os le do PPC e dos PDFs de horario da UEMG.
"""
import json
import sys
from pathlib import Path

DESTINO = Path(__file__).resolve().parent.parent / "site" / "dados" / "modelos.json"
AULA, INTERVALO = 50, 15  # minutos


def minutos(h):
    a, b = h.split(":")
    return int(a) * 60 + int(b)


def hora(m):
    return f"{m // 60:02}:{m % 60:02}"


def juntar(aulas):
    """Aulas seguidas viram um bloco so, mesmo com o intervalo no meio."""
    blocos = []
    for dia, h in sorted((d, minutos(h)) for d, h in aulas):
        if blocos and blocos[-1][0] == dia and 0 <= h - blocos[-1][2] <= INTERVALO:
            blocos[-1][2] = h + AULA
        else:
            blocos.append([dia, h, h + AULA])
    return [[d, hora(i), hora(f)] for d, i, f in blocos]


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    origem = Path(sys.argv[1])
    curriculo = json.loads((origem / "curriculo.json").read_text(encoding="utf-8"))
    semestre = json.loads((origem / "semestres.json").read_text(encoding="utf-8"))[-1]
    horario = json.loads((origem / f"horario-{semestre.replace('/', '-')}.json").read_text(encoding="utf-8"))
    nomes = {d["id"]: d["nome"] for d in curriculo["disciplinas"]}
    grupos = {}
    for t in horario["turmas"]:
        nome = t.get("titulo") or nomes.get(t["disciplina"])
        if not nome:
            sys.exit(f"Turma sem nome: {t['id']}")
        if t.get("turma"):
            nome += f" (turma {t['turma']})"
        grupos.setdefault((t["periodo"], t["turno"]), []).append(
            {"nome": nome, "professor": t.get("professor") or "", "sala": t.get("sala") or "",
             "aulas": juntar(t["aulas"])})
    com_horario = {p for p, _ in grupos}
    for p in sorted({d["periodo"] for d in curriculo["disciplinas"]} - com_horario):
        grupos[(p, "")] = [{"nome": d["nome"], "professor": "", "sala": "", "aulas": []}
                           for d in curriculo["disciplinas"] if d["periodo"] == p]
    modelo = {"curso": curriculo["curso"], "unidade": curriculo["unidade"], "semestre": semestre,
              "fonte": "https://www.uemg.br/ensino-divinopolis/horarios-de-aula",
              "periodos": [{"periodo": p, "turno": t, "materias": sorted(ms, key=lambda m: m["nome"])}
                           for (p, t), ms in sorted(grupos.items())]}
    DESTINO.write_text(json.dumps([modelo], ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{DESTINO.name}: {sum(len(g['materias']) for g in modelo['periodos'])} matérias")


if __name__ == "__main__":
    main()
