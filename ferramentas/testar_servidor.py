"""Testa o servidor pela rede, com um banco temporario: python ferramentas/testar_servidor.py"""
import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

PASTA = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["MURAL_BANCO"] = str(Path(PASTA.name) / "mural.db")
os.environ["MURAL_SITE"] = "https://teste"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "servidor"))
import mural  # noqa: E402

TURMA = {"nome": "Computação 4", "curso": "", "semestre": "2027/1", "inicio": "2027-02-08", "fim": "2027-07-03"}


class Pessoa:
    """Um navegador: guarda o biscoito entre os pedidos."""
    n = 0

    def __init__(self, nome=None):
        self.biscoito = ""
        if nome:
            Pessoa.n += 1
            self.email = f"p{Pessoa.n}@exemplo.com"
            self.id = self.ok("criar", nome=nome, email=self.email, senha="giz-verde-9")["conta"]["id"]

    def pedir(self, metodo, rota, corpo=None, **cab):
        c = http.client.HTTPConnection("127.0.0.1", PORTA, timeout=10)
        cab = {"Origin": "https://teste", "Content-Type": "application/json", "Cookie": self.biscoito,
               **{k.replace("_", "-"): v for k, v in cab.items()}}
        c.request(metodo, "/api/" + rota, None if corpo is None else json.dumps(corpo), cab)
        r = c.getresponse()
        if r.getheader("Set-Cookie"):
            self.biscoito = r.getheader("Set-Cookie").split(";")[0]
        b = r.read().decode()
        c.close()
        return r.status, json.loads(b) if r.getheader("Content-Type") == "application/json" else b

    def ok(self, rota, **corpo):
        st, r = self.pedir("POST", rota, corpo)
        assert st == 200, (rota, st, r)
        return r

    def nao(self, rota, **corpo):
        return self.pedir("POST", rota, corpo)[0]

    def ver(self, codigo, **cab):
        return self.pedir("GET", "turma/" + codigo, **cab)


class Base(unittest.TestCase):
    def setUp(self):
        mural.freio = mural.Freio()
        self.dono = Pessoa("Ana Dona")
        t = self.dono.ok("turma-criar", **TURMA, materias=[{"nome": "Cálculo II"}, {"nome": "Física I"}])
        self.t, self.codigo = t["turma"]["id"], t["turma"]["codigo"]
        self.canal = {c["nome"]: c["id"] for c in t["canais"]}

    def membro(self, nome="Beto Silva"):
        p = Pessoa(nome)
        p.ok("turma-entrar", codigo=self.codigo)
        return p

    def post(self, quem, canal="Geral", **c):
        c = {"tipo": "aviso", "titulo": "Recado", **c}
        return quem.ok("post-salvar", turma=self.t, canal=self.canal[canal], **c)["posts"][0]

    def cargo(self, p, *canais, papel="membro", **c):
        return self.dono.ok("pessoa-editar", turma=self.t, pessoa=p.id, papel=papel, titulo="Monitor",
                            cuida=[self.canal[x] for x in canais], **c)


class Convidado(Base):
    def test_ve_pelo_link_sem_conta_e_sem_lista_de_pessoas(self):
        self.post(self.dono)
        st, r = Pessoa().ver(self.codigo)
        self.assertEqual((st, r["eu"], r["pessoas"], len(r["posts"])), (200, None, [], 1))
        self.assertNotIn("@exemplo.com", json.dumps(r))

    def test_nao_muda_nada(self):
        for rota in [*mural.ACOES, *mural.CHEGADA]:
            self.assertEqual(Pessoa().nao(rota, turma=self.t, codigo=self.codigo), 401, rota)

    def test_turma_fechada_pede_conta(self):
        self.dono.ok("turma-editar", turma=self.t, **TURMA, aberta=False)
        st, r = Pessoa().ver(self.codigo)
        self.assertEqual((st, r["fechada"]), (403, "Computação 4"))
        self.assertEqual(self.membro().ver(self.codigo)[0], 200)

    def test_link_trocado_deixa_de_valer(self):
        novo = self.dono.ok("turma-codigo", turma=self.t)["turma"]["codigo"]
        self.assertEqual(Pessoa().ver(self.codigo)[0], 404)
        self.assertEqual(Pessoa().ver(novo)[0], 200)


class Cargos(Base):
    def test_membro_comum_nao_administra(self):
        p, x = self.membro(), self.post(self.dono)
        geral = self.canal["Geral"]
        info = self.dono.ok("info-salvar", turma=self.t, canal=geral, titulo="Regra", texto="x")
        i = info["canais"][0]["infos"][0]["id"]
        casos = {
            "turma-editar": TURMA, "turma-codigo": {}, "turma-apagar": {"nome": TURMA["nome"]},
            "pessoa-editar": {"pessoa": p.id, "papel": "admin"}, "pessoa-tirar": {"pessoa": self.dono.id},
            "materias-importar": {"materias": []}, "canal-salvar": {"nome": "Novo", "tipo": "livre"},
            "canal-arquivar": {"canal": self.canal["Física I"]}, "canal-apagar": {"canal": self.canal["Física I"]},
            "info-salvar": {"canal": geral, "titulo": "aa", "texto": "b"}, "info-apagar": {"info": i},
            "post-salvar": {"canal": geral, "tipo": "aviso", "titulo": "oi"}, "post-apagar": {"post": x["id"]}}
        self.assertEqual(set(mural.ACOES) - set(casos), {"turma-sair", "post-feito"})
        for rota, c in casos.items():
            self.assertEqual(p.nao(rota, turma=self.t, **c), 403, rota)

    def test_cargo_vale_so_no_canal_dele(self):
        p = self.membro()
        self.cargo(p, "Cálculo II")
        x = self.post(p, "Cálculo II", tipo="prova", data="2027-03-10")
        c = {"turma": self.t, "tipo": "aviso", "titulo": "oi"}
        self.assertEqual(p.nao("post-salvar", canal=self.canal["Física I"], **c), 403)
        self.assertEqual(p.nao("post-salvar", canal=self.canal["Geral"], post=x["id"], **c), 403)
        alheio = self.post(self.dono, "Física I")
        self.assertEqual(p.nao("post-salvar", canal=self.canal["Cálculo II"], post=alheio["id"], **c), 403)
        self.assertEqual(p.nao("post-apagar", turma=self.t, post=alheio["id"]), 403)
        self.assertEqual(p.nao("canal-apagar", turma=self.t, canal=self.canal["Cálculo II"]), 403)

    def test_quem_sai_e_volta_perde_o_cargo(self):
        p = self.membro()
        self.cargo(p, "Geral")
        p.ok("turma-sair", turma=self.t)
        self.assertEqual(p.ok("turma-entrar", codigo=self.codigo)["eu"]["cuida"], [])

    def test_admin_nao_cria_nem_tira_admin(self):
        a, b, m = self.membro(), self.membro(), self.membro()
        self.cargo(a, papel="admin")
        self.cargo(b, papel="admin")
        base = {"turma": self.t, "titulo": "", "cuida": []}
        self.assertEqual(a.nao("pessoa-editar", pessoa=m.id, papel="admin", **base), 403)
        self.assertEqual(a.nao("pessoa-editar", pessoa=b.id, papel="membro", **base), 403)
        self.assertEqual(a.nao("pessoa-editar", pessoa=a.id, papel="dono", **base), 403)
        self.assertEqual(a.nao("pessoa-tirar", turma=self.t, pessoa=b.id), 403)
        self.assertEqual(a.nao("pessoa-editar", pessoa=self.dono.id, papel="dono", **base), 403)
        a.ok("pessoa-editar", pessoa=m.id, papel="membro", **{**base, "cuida": [self.canal["Geral"]]})
        a.ok("pessoa-tirar", turma=self.t, pessoa=m.id)

    def test_dono_passa_a_turma(self):
        p = self.membro()
        self.assertEqual(self.dono.nao("turma-sair", turma=self.t), 409)
        r = self.cargo(p, papel="dono")
        self.assertEqual(r["eu"]["papel"], "admin")
        self.assertEqual([x["id"] for x in r["pessoas"] if x["papel"] == "dono"], [p.id])

    def test_turmas_nao_se_misturam(self):
        outro = Pessoa("Caio Outro")
        o = outro.ok("turma-criar", **TURMA)
        x = self.post(self.dono)
        t = o["turma"]["id"]
        self.assertEqual(outro.nao("post-apagar", turma=t, post=x["id"]), 404)
        self.assertEqual(outro.nao("post-feito", turma=t, post=x["id"], feito=True), 404)
        self.assertEqual(outro.nao("canal-apagar", turma=t, canal=self.canal["Física I"]), 404)
        self.assertEqual(outro.nao("post-apagar", turma=self.t, post=x["id"]), 403)
        self.assertEqual(outro.nao("pessoa-editar", turma=t, pessoa=outro.id, papel="dono",
                                   cuida=[self.canal["Geral"]]), 404)


class Posse(Base):
    def test_link_de_posse_vale_uma_vez(self):
        link, posse = mural.turma_pronta({
            **TURMA, "materias": [{"nome": "Física II"}],
            "infos": [{"canal": "Geral", "titulo": "Regras", "texto": "x"}],
            "posts": [{"canal": "Física II", "tipo": "prova", "titulo": "P1", "data": "2027-04-01"}]})
        codigo, token = link.rsplit("/", 1)[1], posse.rsplit("/", 1)[1]
        self.assertEqual(Pessoa().nao("turma-assumir", token=token), 401)
        p = Pessoa("Davi Novo")
        p.ok("turma-entrar", codigo=codigo)
        self.assertEqual(p.nao("turma-assumir", token="errado"), 403)
        r = p.ok("turma-assumir", token=token)
        self.assertEqual((r["eu"]["papel"], r["posts"][0]["titulo"], r["posts"][0]["autor"]), ("dono", "P1", ""))
        self.assertEqual(self.dono.nao("turma-assumir", token=token), 403)
        self.assertEqual(len(p.ver(codigo)[1]["pessoas"]), 1)


class Publicacoes(Base):
    def test_prova_exige_data_e_aviso_nao(self):
        c = {"turma": self.t, "canal": self.canal["Geral"], "titulo": "P1"}
        self.assertEqual(self.dono.nao("post-salvar", tipo="prova", **c), 400)
        self.dono.ok("post-salvar", tipo="aviso", **c)

    def test_recusa_valor_errado(self):
        c = {"turma": self.t, "canal": self.canal["Geral"], "titulo": "P1", "tipo": "prova", "data": "2027-03-10"}
        for ruim in ({"data": "2027-02-30"}, {"hora": "25:00"}, {"link": "javascript:alert(1)"}, {"titulo": ""},
                     {"tipo": "outro"}, {"titulo": "x" * 121}, {"texto": 5}, {"canal": True}, {"data": 3}):
            self.assertEqual(self.dono.nao("post-salvar", **{**c, **ruim}), 400, ruim)

    def test_editar_guarda_autor_e_marca_edicao(self):
        x = self.post(self.dono)
        y = self.post(self.dono, titulo="Recado novo", post=x["id"])
        self.assertEqual((y["id"], y["titulo"], y["autor"]), (x["id"], "Recado novo", "Ana Dona"))
        self.assertTrue(y["editado"])

    def test_feito_e_de_cada_um(self):
        p, x = self.membro(), self.post(self.dono, tipo="trabalho", data="2027-03-01")
        self.assertEqual(p.ok("post-feito", turma=self.t, post=x["id"], feito=True)["feitos"], [x["id"]])
        self.assertEqual(self.dono.ver(self.codigo)[1]["feitos"], [])
        self.assertEqual(p.ok("post-feito", turma=self.t, post=x["id"], feito=False)["feitos"], [])

    def test_versao_igual_nao_manda_tudo_de_novo(self):
        v = self.dono.ver(self.codigo)[1]["turma"]["versao"]
        self.assertEqual(self.dono.ver(self.codigo, X_Versao=str(v))[1], {"igual": True})
        self.post(self.dono)
        self.assertIn("posts", self.dono.ver(self.codigo, X_Versao=str(v))[1])


class Canais(Base):
    def test_importar_nao_repete_materia(self):
        r = self.dono.ok("materias-importar", turma=self.t, materias=[
            {"nome": "cálculo ii"}, {"nome": "Química", "aulas": [[1, "07:00", "08:40"]]}])
        self.assertEqual([c["nome"] for c in r["canais"]], ["Geral", "Cálculo II", "Física I", "Química"])

    def test_geral_fica_sempre(self):
        for rota in ("canal-apagar", "canal-arquivar"):
            self.assertEqual(self.dono.nao(rota, turma=self.t, canal=self.canal["Geral"], arquivado=True), 409)

    def test_aula_precisa_terminar_depois(self):
        self.assertEqual(self.dono.nao("canal-salvar", turma=self.t, tipo="materia", nome="Robótica",
                                       aulas=[[1, "09:00", "08:00"]]), 400)


class Agenda(Base):
    def test_calendario_do_celular(self):
        self.post(self.dono, "Cálculo II", tipo="prova", titulo="P1, limites; " + "ção" * 25, data="2027-03-10",
                  hora="22:30", texto="linha 1\nlinha 2")
        self.post(self.dono, titulo="Feriado", tipo="evento", data="2027-04-21")
        self.post(self.dono, titulo="Sem data")
        st, r = Pessoa().pedir("GET", f"agenda/{self.dono.ver(self.codigo)[1]['turma']['agenda']}.ics")
        self.assertEqual(st, 200)
        self.assertEqual(r.count("BEGIN:VEVENT"), 2)
        self.assertIn("DTSTART:20270311T013000Z", r)
        self.assertIn("DTSTART;VALUE=DATE:20270421", r)
        self.assertIn("linha 1\\nlinha 2", r)
        self.assertIn("P1\\, limites\\;", r)
        self.assertTrue(all(len(x.encode()) <= 75 for x in r.split("\r\n")))

    def test_codigo_da_turma_nao_abre_a_agenda(self):
        self.assertEqual(Pessoa().pedir("GET", f"agenda/{self.codigo}.ics")[0], 404)


class Contas(Base):
    def test_entrar_sair_e_senha_errada(self):
        p = Pessoa()
        self.assertEqual(p.nao("entrar", email=self.dono.email, senha="errada-errada"), 403)
        p.ok("entrar", email=self.dono.email, senha="giz-verde-9")
        self.assertEqual(p.pedir("GET", "eu")[1]["turmas"][0]["codigo"], self.codigo)
        velho = p.biscoito
        p.ok("sair")
        p.biscoito = velho
        self.assertIsNone(p.pedir("GET", "eu")[1]["conta"])

    def test_pedido_de_outro_site_e_recusado(self):
        self.assertEqual(self.dono.pedir("POST", "turma-codigo", {"turma": self.t}, Origin="https://mau")[0], 403)

    def test_apagar_conta(self):
        p = self.membro()
        x = self.dono
        self.assertEqual(x.nao("apagar-conta", senha="giz-verde-9"), 409)
        self.cargo(p, "Geral")
        self.post(p)
        p.ok("apagar-conta", senha="giz-verde-9")
        self.assertEqual(x.ver(self.codigo)[1]["posts"][0]["autor"], "")
        x.ok("apagar-conta", senha="giz-verde-9")
        self.assertEqual(Pessoa().ver(self.codigo)[0], 404)

    def test_link_de_senha_vale_uma_vez(self):
        token = mural.link_senha(self.dono.email).rsplit("/", 1)[1]
        p = Pessoa()
        p.ok("senha-link", token=token, senha="outra-senha-7")
        self.assertEqual(Pessoa().nao("senha-link", token=token, senha="outra-senha-8"), 403)
        self.assertIsNone(self.dono.pedir("GET", "eu")[1]["conta"])

    def test_limite_de_tentativas(self):
        ps = [Pessoa().nao("entrar", email=self.dono.email, senha="errada-errada") for _ in range(11)]
        self.assertEqual((ps[0], ps[-1]), (403, 429))

    def test_copia_sai_sem_sessoes(self):
        arq, n = mural.copiar()
        db = mural.sqlite3.connect(arq)
        self.assertEqual(db.execute("SELECT count(*) FROM sessao").fetchone()[0], 0)
        db.close()
        self.assertGreater(n[0], 0)


if __name__ == "__main__":
    mural.preparar()
    mural.Pedido.nome_biscoito, mural.Pedido.extra = "mural-teste", ""
    # Senha mais leve so no teste
    leve = mural.hashlib.scrypt
    mural.hashlib.scrypt = lambda s, **k: leve(s, **{**k, "n": 16})
    servidor = ThreadingHTTPServer(("127.0.0.1", 0), mural.Pedido)
    PORTA = servidor.server_port
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    unittest.main()
