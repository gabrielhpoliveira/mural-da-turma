#!/usr/bin/python3
"""Mural da Turma: contas, turmas, canais e publicacoes. So biblioteca padrao e SQLite.

  mural.py servir            atende em 127.0.0.1:8099 (o Caddy manda /api/ para ca)
  mural.py link EMAIL        gera um link de senha nova, que vale uma vez, por 48 horas
  mural.py turma ARQUIVO     cria uma turma pronta, sem dono, e gera o link para alguem assumir
  mural.py total             quantas contas e turmas existem
  mural.py copiar            guarda a copia do dia e apaga as mais antigas
  mural.py conferir ARQUIVO  diz se uma copia esta inteira
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import unicodedata
from collections import deque
from contextlib import closing
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SITE = os.environ.get("MURAL_SITE", "https://mural.gabrielhpo.duckdns.org")
BANCO = os.environ.get("MURAL_BANCO", "/var/lib/mural/mural.db")
COPIAS = os.path.join(os.path.dirname(BANCO), "copias")
PORTA = 8099
DIA = 86400
SESSAO, RENOVA, CONVITE, POSSE = 180 * DIA, 30 * DIA, 2 * DIA, 30 * DIA
MAX_CORPO = 100_000
MAX_CONTAS, MAX_TURMAS, MAX_CANAIS, MAX_POSTS, MAX_INFOS, MAX_PESSOAS = 5000, 10, 60, 3000, 30, 500
CORES = 8
TIPOS = ("aviso", "prova", "trabalho", "evento")
EMAIL = re.compile(r"[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+")
HORA = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
FRACAS = {"12345678", "123456789", "1234567890", "password", "senha123", "senha1234", "qwertyui", "11111111"}

ESQUEMA = """
CREATE TABLE IF NOT EXISTS conta(
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, nome TEXT NOT NULL,
  senha TEXT NOT NULL, criada INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessao(
  hash TEXT PRIMARY KEY, conta INTEGER NOT NULL REFERENCES conta ON DELETE CASCADE, vence INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS senha_nova(
  hash TEXT PRIMARY KEY, conta INTEGER NOT NULL REFERENCES conta ON DELETE CASCADE, vence INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS turma(
  id INTEGER PRIMARY KEY AUTOINCREMENT, codigo TEXT UNIQUE NOT NULL, agenda TEXT UNIQUE NOT NULL,
  nome TEXT NOT NULL, curso TEXT NOT NULL, semestre TEXT NOT NULL, inicio TEXT NOT NULL, fim TEXT NOT NULL,
  aberta INTEGER NOT NULL DEFAULT 1, versao INTEGER NOT NULL DEFAULT 1, criada INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS membro(
  turma INTEGER NOT NULL REFERENCES turma ON DELETE CASCADE, conta INTEGER NOT NULL REFERENCES conta ON DELETE CASCADE,
  papel TEXT NOT NULL CHECK(papel IN ('dono','admin','membro')), titulo TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(turma, conta));
CREATE TABLE IF NOT EXISTS canal(
  id INTEGER PRIMARY KEY AUTOINCREMENT, turma INTEGER NOT NULL REFERENCES turma ON DELETE CASCADE,
  nome TEXT NOT NULL, tipo TEXT NOT NULL CHECK(tipo IN ('geral','materia','livre')), cor INTEGER NOT NULL,
  professor TEXT NOT NULL DEFAULT '', sala TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '',
  aulas TEXT NOT NULL DEFAULT '[]', arquivado INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS cuida(
  canal INTEGER NOT NULL REFERENCES canal ON DELETE CASCADE, conta INTEGER NOT NULL REFERENCES conta ON DELETE CASCADE,
  PRIMARY KEY(canal, conta));
CREATE TABLE IF NOT EXISTS info(
  id INTEGER PRIMARY KEY AUTOINCREMENT, canal INTEGER NOT NULL REFERENCES canal ON DELETE CASCADE,
  titulo TEXT NOT NULL, texto TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS post(
  id INTEGER PRIMARY KEY AUTOINCREMENT, canal INTEGER NOT NULL REFERENCES canal ON DELETE CASCADE,
  autor INTEGER REFERENCES conta ON DELETE SET NULL, tipo TEXT NOT NULL, titulo TEXT NOT NULL, texto TEXT NOT NULL,
  data TEXT, hora TEXT, local TEXT NOT NULL, valor TEXT NOT NULL, link TEXT NOT NULL,
  fixado INTEGER NOT NULL DEFAULT 0, criado INTEGER NOT NULL, editado INTEGER);
CREATE TABLE IF NOT EXISTS feito(
  conta INTEGER NOT NULL REFERENCES conta ON DELETE CASCADE, post INTEGER NOT NULL REFERENCES post ON DELETE CASCADE,
  PRIMARY KEY(conta, post));
CREATE TABLE IF NOT EXISTS posse(
  hash TEXT PRIMARY KEY, turma INTEGER NOT NULL REFERENCES turma ON DELETE CASCADE, vence INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessao_conta ON sessao(conta);
CREATE INDEX IF NOT EXISTS membro_conta ON membro(conta);
CREATE INDEX IF NOT EXISTS canal_turma ON canal(turma);
CREATE INDEX IF NOT EXISTS info_canal ON info(canal);
CREATE INDEX IF NOT EXISTS post_canal ON post(canal);
CREATE INDEX IF NOT EXISTS post_autor ON post(autor);
CREATE INDEX IF NOT EXISTS feito_post ON feito(post);
CREATE INDEX IF NOT EXISTS cuida_conta ON cuida(conta);
"""


class Erro(Exception):
    def __init__(self, status, msg, **extra):
        self.status, self.corpo = status, {"erro": msg, **extra}


# ---------- banco ----------
def abrir():
    db = sqlite3.connect(BANCO, timeout=5, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA secure_delete=ON")
    return db


def preparar():
    with closing(abrir()) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(ESQUEMA)


def agora():
    return int(time.time())


def conferir(arq):
    """Para tudo se a copia estiver estragada."""
    if not os.path.isfile(arq):
        sys.exit(f"Arquivo não encontrado: {arq}")
    try:
        with closing(sqlite3.connect(arq)) as db:
            if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise sqlite3.DatabaseError
            return [db.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in ("conta", "turma")]
    except sqlite3.Error:
        sys.exit(f"Cópia estragada: {arq}")


def copiar(manter=14):
    """Copia com o site no ar, sem sessoes nem links de senha: quem tiver o arquivo nao entra em conta alguma."""
    if not os.path.isfile(BANCO):
        sys.exit(f"Banco não encontrado: {BANCO}")
    os.makedirs(COPIAS, mode=0o700, exist_ok=True)
    fim = os.path.join(COPIAS, f"mural-{time.strftime('%Y-%m-%d')}.db")
    tmp = fim + ".tmp"
    if os.path.exists(tmp):
        os.remove(tmp)
    os.close(os.open(tmp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
    with closing(abrir()) as db, closing(sqlite3.connect(tmp, isolation_level=None)) as c:
        db.backup(c)
        c.execute("PRAGMA journal_mode=DELETE")
        c.execute("DELETE FROM sessao")
        c.execute("DELETE FROM senha_nova")
        c.execute("DELETE FROM posse")
        c.execute("VACUUM")
    n = conferir(tmp)
    os.replace(tmp, fim)
    # So apaga as antigas depois que a nova passou na conferencia
    for velha in sorted(x for x in os.listdir(COPIAS) if x.startswith("mural-") and x.endswith(".db"))[:-manter]:
        os.remove(os.path.join(COPIAS, velha))
    return fim, n


# ---------- senha ----------
# Cada conta usa 32 MB de memoria; no maximo duas ao mesmo tempo para nao pesar na VPS
vaga = threading.BoundedSemaphore(2)


def scrypt(senha, sal):
    if not vaga.acquire(timeout=8):
        raise Erro(503, "Muita gente entrando agora. Tente de novo em instantes.")
    try:
        s = unicodedata.normalize("NFKC", senha).encode("utf-8", "surrogatepass")
        return hashlib.scrypt(s, salt=sal, n=2**15, r=8, p=1, maxmem=2**26, dklen=32)
    finally:
        vaga.release()


def embaralhar(senha):
    sal = secrets.token_bytes(16)
    return sal.hex() + ":" + scrypt(senha, sal).hex()


def confere(senha, guardada):
    # Sem conta, faz a mesma conta com um valor falso: o tempo nao revela se o e-mail existe
    sal, h = (guardada or "00" * 16 + ":" + "00" * 32).split(":")
    return hmac.compare_digest(scrypt(senha, bytes.fromhex(sal)).hex(), h) and bool(guardada)


def resumo(token):
    return hashlib.sha256(token.encode()).hexdigest()


# ---------- limite de tentativas ----------
class Freio:
    """O Wi-Fi da faculdade poe todo mundo no mesmo IP, por isso o limite por IP e folgado."""
    def __init__(self):
        self.t, self.trava = {}, threading.Lock()

    def usar(self, chave, limite, janela):
        t = time.monotonic()
        with self.trava:
            if len(self.t) > 20000:
                self.t = {k: v for k, v in self.t.items() if v and t - v[-1] < 3600}
            q = self.t.setdefault(chave, deque())
            while q and t - q[0] > janela:
                q.popleft()
            if len(q) >= limite:
                raise Erro(429, "Muitas tentativas. Espere alguns minutos e tente de novo.")
            q.append(t)

    def limpar(self, chave):
        with self.trava:
            self.t.pop(chave, None)


freio = Freio()


# ---------- validacao ----------
def ler_linha(c, campo, nome, maximo, minimo=0):
    v = c.get(campo, "")
    if not isinstance(v, str):
        raise Erro(400, "Pedido inválido.")
    v = " ".join(v.split())
    if any(unicodedata.category(x) in ("Cc", "Cs") for x in v):
        raise Erro(400, f"Confira o campo {nome}.")
    if len(v) < minimo:
        raise Erro(400, f"Preencha o campo {nome}.")
    if len(v) > maximo:
        raise Erro(400, f"O campo {nome} aceita até {maximo} letras.")
    return v


def ler_texto(c, campo, maximo, minimo=0):
    v = c.get(campo, "")
    if not isinstance(v, str) or any(unicodedata.category(x) in ("Cc", "Cs") and x not in "\n\r\t" for x in v):
        raise Erro(400, "Pedido inválido.")
    v = v.replace("\r\n", "\n").replace("\r", "\n").strip()
    if len(v) < minimo:
        raise Erro(400, "Escreva o texto.")
    if len(v) > maximo:
        raise Erro(400, f"O texto passou de {maximo} letras. Resuma ou use um link.")
    return v


def ler_link(c):
    v = ler_linha(c, "link", "link", 500)
    if v and not re.fullmatch(r"https?://[^\s\"'<>]+", v):
        raise Erro(400, "O link precisa começar com https://")
    return v


def ler_data(c, campo="data"):
    v = c.get(campo)
    if v in (None, ""):
        return None
    try:
        if not isinstance(v, str) or len(v) != 10:
            raise ValueError
        d = date.fromisoformat(v)
        if not 2020 <= d.year <= 2100:
            raise ValueError
    except ValueError:
        raise Erro(400, "Confira a data.")
    return d.isoformat()


def ler_hora(v):
    if v in (None, ""):
        return None
    if not isinstance(v, str) or not HORA.fullmatch(v):
        raise Erro(400, "Confira a hora.")
    return v


def ler_aulas(c):
    v = c.get("aulas", [])
    if not isinstance(v, list) or len(v) > 20:
        raise Erro(400, "Confira os horários de aula.")
    r = []
    for a in v:
        if not isinstance(a, list) or len(a) != 3 or type(a[0]) is not int or not 1 <= a[0] <= 6:
            raise Erro(400, "Confira os horários de aula.")
        ini, fim = ler_hora(a[1]), ler_hora(a[2])
        if not ini or not fim or fim <= ini:
            raise Erro(400, "Cada aula precisa terminar depois de começar.")
        r.append([a[0], ini, fim])
    return json.dumps(sorted(r))


def ler_id(c, campo):
    v = c.get(campo)
    if type(v) is not int or not 0 < v < 2**53:
        raise Erro(400, "Pedido inválido.")
    return v


def ler_email(c):
    e = c.get("email")
    e = e.strip().lower() if isinstance(e, str) else ""
    if len(e) > 200 or not EMAIL.fullmatch(e):
        raise Erro(400, "Confira o e-mail.")
    return e


def ler_senha(c, campo="senha"):
    s = c.get(campo)
    if not isinstance(s, str) or not 1 <= len(s) <= 200:
        raise Erro(400, "Digite sua senha.")
    return s


def ler_senha_nova(c, email, campo="senha"):
    s = ler_senha(c, campo)
    if len(s) < 8:
        raise Erro(400, "A senha precisa ter pelo menos 8 caracteres.")
    if s.lower() in FRACAS or s.lower() == email or len(set(s)) < 3:
        raise Erro(400, "Essa senha é fácil de adivinhar. Escolha outra.")
    return s


# ---------- contas ----------
def nova_sessao(p, db, conta):
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessao WHERE vence<?", (agora(),))
    db.execute("INSERT INTO sessao VALUES(?,?,?)", (resumo(token), conta, agora() + SESSAO))
    # No maximo 20 aparelhos por conta; sai o mais antigo
    db.execute("DELETE FROM sessao WHERE conta=? AND hash NOT IN (SELECT hash FROM sessao WHERE conta=? "
               "ORDER BY vence DESC, rowid DESC LIMIT 20)", (conta, conta))
    p.biscoito(token, SESSAO)


def talvez(p, db):
    """A conta de quem pediu, ou None para convidado."""
    token = p.token()
    return token and db.execute(
        "SELECT conta.*, sessao.vence FROM sessao JOIN conta ON conta.id=sessao.conta "
        "WHERE sessao.hash=? AND vence>?", (resumo(token), agora())).fetchone() or None


def quem(p, db):
    c = talvez(p, db)
    if not c:
        raise Erro(401, "Entre na sua conta.")
    return c


def retrato_conta(db, x):
    ts = db.execute("SELECT turma.id, codigo, nome, curso, semestre, papel FROM membro JOIN turma ON turma.id=turma "
                    "WHERE conta=? ORDER BY turma.id DESC", (x["id"],))
    return {"conta": {"id": x["id"], "nome": x["nome"], "email": x["email"]}, "turmas": [dict(t) for t in ts]}


def criar(p, db, c):
    nome, email = ler_linha(c, "nome", "nome", 80, 2), ler_email(c)
    senha = ler_senha_nova(c, email)
    freio.usar(("criar", p.ip()), 60, 3600)
    if db.execute("SELECT count(*) FROM conta").fetchone()[0] >= MAX_CONTAS:
        raise Erro(503, "O site chegou ao limite de contas.")
    ja = Erro(409, "Já existe uma conta com esse e-mail. Entre com a sua senha.")
    if db.execute("SELECT 1 FROM conta WHERE email=?", (email,)).fetchone():
        raise ja
    try:
        i = db.execute("INSERT INTO conta(email,nome,senha,criada) VALUES(?,?,?,?)",
                       (email, nome, embaralhar(senha), agora())).lastrowid
    except sqlite3.IntegrityError:
        raise ja
    nova_sessao(p, db, i)
    return retrato_conta(db, db.execute("SELECT * FROM conta WHERE id=?", (i,)).fetchone())


def entrar(p, db, c):
    email, senha = ler_email(c), ler_senha(c)
    chave = ("entrar", p.ip(), email)
    freio.usar(("entrar", p.ip()), 200, 900)
    freio.usar(("entrar", email), 60, 900)
    freio.usar(chave, 10, 900)
    x = db.execute("SELECT * FROM conta WHERE email=?", (email,)).fetchone()
    if not confere(senha, x and x["senha"]):
        raise Erro(403, "E-mail ou senha não conferem.")
    freio.limpar(chave)
    nova_sessao(p, db, x["id"])
    return retrato_conta(db, x)


def sair(p, db, c):
    if p.token():
        db.execute("DELETE FROM sessao WHERE hash=?", (resumo(p.token()),))
    p.biscoito("", 0)
    return {}


def eu(p, db, c):
    x = talvez(p, db)
    if not x:
        return {"conta": None, "turmas": []}
    if x["vence"] - time.time() < SESSAO - RENOVA:  # quem usa sempre nao precisa entrar de novo
        db.execute("UPDATE sessao SET vence=? WHERE hash=?", (agora() + SESSAO, resumo(p.token())))
        p.biscoito(p.token(), SESSAO)
    return retrato_conta(db, x)


def confirma(p, db, c):
    """Mudancas serias pedem a senha de novo, mesmo com a sessao aberta."""
    x = quem(p, db)
    freio.usar(("confirma", x["id"]), 10, 900)
    if not confere(ler_senha(c), x["senha"]):
        raise Erro(403, "A senha atual não confere.")
    return x


def gravar_senha(p, db, conta, nova):
    db.execute("UPDATE conta SET senha=? WHERE id=?", (nova, conta))
    db.execute("DELETE FROM sessao WHERE conta=?", (conta,))
    db.execute("DELETE FROM senha_nova WHERE conta=?", (conta,))
    nova_sessao(p, db, conta)


def trocar_senha(p, db, c):
    x = quem(p, db)
    nova = ler_senha_nova(c, x["email"], "nova")
    confirma(p, db, c)
    gravar_senha(p, db, x["id"], embaralhar(nova))
    return {}


def senha_pelo_link(p, db, c):
    freio.usar(("link", p.ip()), 60, 900)
    h, ruim = resumo(ler_linha(c, "token", "link", 100, 1)), Erro(403, "Este link já foi usado ou venceu. Peça outro.")
    x = db.execute("SELECT conta.* FROM senha_nova JOIN conta ON conta.id=conta WHERE hash=? AND vence>?",
                   (h, agora())).fetchone()
    if not x:
        raise ruim
    s = embaralhar(ler_senha_nova(c, x["email"]))
    if not db.execute("DELETE FROM senha_nova WHERE hash=?", (h,)).rowcount:
        raise ruim
    gravar_senha(p, db, x["id"], s)
    return retrato_conta(db, x)


def apagar_conta(p, db, c):
    x = confirma(p, db, c)
    db.execute("BEGIN IMMEDIATE")
    try:
        minhas = db.execute("SELECT turma, (SELECT count(*) FROM membro o WHERE o.turma=m.turma) n FROM membro m "
                            "WHERE conta=? AND papel='dono'", (x["id"],)).fetchall()
        if any(t["n"] > 1 for t in minhas):
            raise Erro(409, "Você é dono de uma turma com outras pessoas. Passe a turma para alguém antes.")
        db.executemany("DELETE FROM turma WHERE id=?", [(t["turma"],) for t in minhas])
        db.execute("UPDATE turma SET versao=versao+1 WHERE id IN (SELECT turma FROM membro WHERE conta=?)", (x["id"],))
        db.execute("DELETE FROM conta WHERE id=?", (x["id"],))
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise
    p.biscoito("", 0)
    return {}


# ---------- permissoes ----------
class Acesso:
    """O que a conta pode fazer em uma turma. Todo pedido que muda algo passa por aqui."""
    def __init__(self, db, conta, turma):
        self.db, self.conta, self.turma = db, conta, turma
        m = db.execute("SELECT papel FROM membro WHERE turma=? AND conta=?", (turma, conta)).fetchone()
        if not m:
            raise Erro(403, "Você não faz parte desta turma.")
        self.papel = m["papel"]
        self.admin = self.papel in ("dono", "admin")

    def so_admin(self):
        if not self.admin:
            raise Erro(403, "Só quem administra a turma pode fazer isso.")

    def so_dono(self):
        if self.papel != "dono":
            raise Erro(403, "Só o dono da turma pode fazer isso.")

    def canal(self, i):
        """Devolve o canal se ele for da turma e a pessoa puder mexer nele."""
        x = self.db.execute("SELECT * FROM canal WHERE id=? AND turma=?", (i, self.turma)).fetchone()
        if not x:
            raise Erro(404, "Este canal não existe mais.")
        cuida = self.db.execute("SELECT 1 FROM cuida WHERE canal=? AND conta=?", (i, self.conta)).fetchone()
        if not self.admin and not cuida:
            raise Erro(403, "Você não pode publicar neste canal.")
        return x

    def item(self, tabela, i):
        """Publicacao ou informacao, conferindo o canal onde ela esta."""
        x = self.db.execute(f"SELECT * FROM {tabela} WHERE id=?", (i,)).fetchone()
        dona = x and self.db.execute("SELECT turma FROM canal WHERE id=?", (x["canal"],)).fetchone()
        if not dona or dona["turma"] != self.turma:
            raise Erro(404, "Isso já foi apagado.")
        self.canal(x["canal"])
        return x

    def pessoa(self, i):
        x = self.db.execute("SELECT * FROM membro WHERE turma=? AND conta=?", (self.turma, i)).fetchone()
        if not x:
            raise Erro(404, "Essa pessoa não está mais na turma.")
        return x


# ---------- turma ----------
def retrato(db, t, conta):
    """Tudo o que a tela precisa. Convidado nao recebe a lista de pessoas."""
    m = conta and db.execute("SELECT * FROM membro WHERE turma=? AND conta=?", (t["id"], conta)).fetchone()
    canais = [{**dict(c), "aulas": json.loads(c["aulas"]), "arquivado": bool(c["arquivado"]), "infos": []}
              for c in db.execute("SELECT * FROM canal WHERE turma=? ORDER BY tipo<>'geral', tipo<>'materia', "
                                  "nome COLLATE NOCASE", (t["id"],))]
    por_id = {c["id"]: c for c in canais}
    for i in db.execute("SELECT info.* FROM info JOIN canal ON canal.id=canal WHERE turma=? ORDER BY info.id",
                        (t["id"],)):
        por_id[i["canal"]]["infos"].append({"id": i["id"], "titulo": i["titulo"], "texto": i["texto"]})
    posts = [{**dict(x), "fixado": bool(x["fixado"]), "autor": x["autor_nome"] or "", "meu": bool(conta) and x["autor"] == conta}
             for x in db.execute("SELECT post.*, conta.nome autor_nome FROM post JOIN canal ON canal.id=canal "
                                 "LEFT JOIN conta ON conta.id=autor WHERE turma=? ORDER BY criado DESC, post.id DESC",
                                 (t["id"],))]
    for x in posts:
        del x["autor_nome"]
    r = {"turma": {**{k: t[k] for k in ("id", "codigo", "agenda", "nome", "curso", "semestre", "inicio", "fim",
                                        "versao")},
                   "aberta": bool(t["aberta"])},
         "eu": None, "canais": canais, "posts": posts, "feitos": [], "pessoas": []}
    if not m:
        return r
    cuida = {}
    for x in db.execute("SELECT cuida.* FROM cuida JOIN canal ON canal.id=canal WHERE turma=?", (t["id"],)):
        cuida.setdefault(x["conta"], []).append(x["canal"])
    r["eu"] = {"id": conta, "papel": m["papel"], "cuida": cuida.get(conta, [])}
    r["pessoas"] = [{**dict(x), "cuida": cuida.get(x["id"], [])} for x in db.execute(
        "SELECT conta.id, nome, papel, titulo FROM membro JOIN conta ON conta.id=conta WHERE turma=? "
        "ORDER BY papel='membro', papel='admin', nome COLLATE NOCASE", (t["id"],))]
    r["feitos"] = [x["post"] for x in db.execute(
        "SELECT post FROM feito JOIN post ON post.id=post JOIN canal ON canal.id=post.canal "
        "WHERE feito.conta=? AND turma=?", (conta, t["id"]))]
    return r


def pelo_codigo(p, db, codigo):
    # Quem erra muitos codigos para; quem acerta nao gasta o limite, porque a turma inteira divide o mesmo IP
    t = db.execute("SELECT * FROM turma WHERE codigo=?", (codigo,)).fetchone()
    if not t:
        freio.usar(("codigo", p.ip()), 100, 900)
        raise Erro(404, "Este link não vale mais. Peça o novo para quem administra a turma.")
    return t


def ver(p, db, codigo):
    t, x = pelo_codigo(p, db, codigo), talvez(p, db)
    conta = x and x["id"]
    dentro = conta and db.execute("SELECT 1 FROM membro WHERE turma=? AND conta=?", (t["id"], conta)).fetchone()
    if not t["aberta"] and not dentro:
        raise Erro(403, "Esta turma pede uma conta para entrar.", fechada=t["nome"])
    if p.headers.get("X-Versao") == str(t["versao"]):
        return {"igual": True}
    return retrato(db, t, conta)


def codigo_novo():
    return secrets.token_hex(8)


def ler_turma(c):
    d = {"nome": ler_linha(c, "nome", "nome da turma", 60, 2), "curso": ler_linha(c, "curso", "curso", 80),
         "semestre": ler_linha(c, "semestre", "semestre", 20, 1), "inicio": ler_data(c, "inicio"),
         "fim": ler_data(c, "fim")}
    if not d["inicio"] or not d["fim"]:
        raise Erro(400, "Informe quando o semestre começa e termina.")
    dias = (date.fromisoformat(d["fim"]) - date.fromisoformat(d["inicio"])).days
    if not 7 <= dias <= 370:
        raise Erro(400, "O semestre precisa ter entre uma semana e um ano.")
    return d


def caber_turma(db, conta):
    minhas = db.execute("SELECT count(*) FROM membro WHERE conta=? AND papel='dono'", (conta,)).fetchone()[0]
    if minhas >= MAX_TURMAS:
        raise Erro(409, f"Cada conta pode ter até {MAX_TURMAS} turmas.")


def criar_turma(p, db, x, c):
    caber_turma(db, x["id"])
    i = nova_turma(db, c)
    db.execute("INSERT INTO membro(turma,conta,papel) VALUES(?,?,'dono')", (i, x["id"]))
    return i


def nova_turma(db, c):
    d = ler_turma(c)
    i = db.execute("INSERT INTO turma(codigo,agenda,nome,curso,semestre,inicio,fim,criada) VALUES(?,?,?,?,?,?,?,?)",
                   (codigo_novo(), codigo_novo(), *d.values(), agora())).lastrowid
    db.execute("INSERT INTO canal(turma,nome,tipo,cor) VALUES(?,'Geral','geral',0)", (i,))
    gravar_materias(db, i, c.get("materias", []))
    return i


def assumir_turma(p, db, x, c):
    """Quem abre o link de posse vira o dono. O link vale uma vez, e so para turma que ainda nao tem dono."""
    freio.usar(("link", p.ip()), 60, 900)
    h = resumo(ler_linha(c, "token", "link", 100, 1))
    t = db.execute("SELECT turma FROM posse WHERE hash=? AND vence>? AND NOT EXISTS("
                   "SELECT 1 FROM membro WHERE membro.turma=posse.turma AND papel='dono')", (h, agora())).fetchone()
    if not t:
        raise Erro(403, "Este link já foi usado ou venceu.")
    caber_turma(db, x["id"])
    db.execute("DELETE FROM posse WHERE turma=?", (t["turma"],))
    db.execute("INSERT INTO membro(turma,conta,papel) VALUES(?,?,'dono') "
               "ON CONFLICT(turma,conta) DO UPDATE SET papel='dono'", (t["turma"], x["id"]))
    mexeu(db, t["turma"])
    return t["turma"]


def entrar_turma(p, db, x, c):
    t = pelo_codigo(p, db, ler_linha(c, "codigo", "link", 40, 1))
    if db.execute("SELECT count(*) FROM membro WHERE turma=?", (t["id"],)).fetchone()[0] >= MAX_PESSOAS:
        raise Erro(409, "Esta turma está cheia.")
    if db.execute("INSERT OR IGNORE INTO membro(turma,conta,papel) VALUES(?,?,'membro')",
                  (t["id"], x["id"])).rowcount:
        mexeu(db, t["id"])
    return t["id"]


def mexeu(db, turma):
    db.execute("UPDATE turma SET versao=versao+1 WHERE id=?", (turma,))


def editar_turma(a, c):
    a.so_admin()
    d = ler_turma(c)
    a.db.execute("UPDATE turma SET nome=?, curso=?, semestre=?, inicio=?, fim=?, aberta=? WHERE id=?",
                 (*d.values(), int(c.get("aberta") is True), a.turma))


def trocar_codigo(a, c):
    a.so_admin()
    a.db.execute("UPDATE turma SET codigo=?, agenda=? WHERE id=?", (codigo_novo(), codigo_novo(), a.turma))


def apagar_turma(a, c):
    a.so_dono()
    nome = a.db.execute("SELECT nome FROM turma WHERE id=?", (a.turma,)).fetchone()[0]
    if ler_linha(c, "nome", "nome da turma", 60).casefold() != nome.casefold():
        raise Erro(400, "O nome digitado não é o da turma.")
    a.db.execute("DELETE FROM turma WHERE id=?", (a.turma,))


def tirar(db, turma, conta):
    db.execute("DELETE FROM cuida WHERE conta=? AND canal IN (SELECT id FROM canal WHERE turma=?)", (conta, turma))
    db.execute("DELETE FROM membro WHERE turma=? AND conta=?", (turma, conta))


def sair_turma(a, c):
    if a.papel == "dono":
        raise Erro(409, "Passe a turma para outra pessoa antes de sair.")
    tirar(a.db, a.turma, a.conta)


# ---------- pessoas ----------
def editar_pessoa(a, c):
    a.so_admin()
    alvo = a.pessoa(ler_id(c, "pessoa"))
    papel, titulo, canais = c.get("papel"), ler_linha(c, "titulo", "cargo", 40), c.get("cuida", [])
    if papel not in ("dono", "admin", "membro") or not isinstance(canais, list) or len(canais) > MAX_CANAIS:
        raise Erro(400, "Pedido inválido.")
    if papel != alvo["papel"]:
        a.so_dono()
        if alvo["papel"] == "dono":
            raise Erro(409, "Para deixar de ser dono, passe a turma para outra pessoa.")
        if papel == "dono":
            a.db.execute("UPDATE membro SET papel='admin' WHERE turma=? AND conta=?", (a.turma, a.conta))
    elif alvo["papel"] != "membro" and alvo["conta"] != a.conta:
        a.so_dono()
    ids = {ler_id({"canal": i}, "canal") for i in canais}
    for i in ids:
        a.canal(i)
    a.db.execute("UPDATE membro SET papel=?, titulo=? WHERE turma=? AND conta=?",
                 (papel, titulo, a.turma, alvo["conta"]))
    a.db.execute("DELETE FROM cuida WHERE conta=? AND canal IN (SELECT id FROM canal WHERE turma=?)",
                 (alvo["conta"], a.turma))
    a.db.executemany("INSERT INTO cuida VALUES(?,?)", [(i, alvo["conta"]) for i in ids])


def tirar_pessoa(a, c):
    a.so_admin()
    alvo = a.pessoa(ler_id(c, "pessoa"))
    if alvo["papel"] == "dono" or alvo["conta"] == a.conta:
        raise Erro(409, "Essa pessoa não pode ser tirada da turma.")
    if alvo["papel"] == "admin":
        a.so_dono()
    tirar(a.db, a.turma, alvo["conta"])


# ---------- canais ----------
def ler_canal(c):
    return {"nome": ler_linha(c, "nome", "nome do canal", 80, 2),
            "professor": ler_linha(c, "professor", "professor", 80),
            "sala": ler_linha(c, "sala", "sala", 40), "link": ler_link(c), "aulas": ler_aulas(c)}


def caber_canal(db, turma, quantos=1):
    if db.execute("SELECT count(*) FROM canal WHERE turma=?", (turma,)).fetchone()[0] + quantos > MAX_CANAIS:
        raise Erro(409, f"Cada turma pode ter até {MAX_CANAIS} canais. Apague algum antigo.")


def proxima_cor(db, turma):
    # O canal geral fica com a cor 0; as materias giram pelas outras
    return db.execute("SELECT count(*) FROM canal WHERE turma=? AND tipo<>'geral'", (turma,)).fetchone()[0] \
        % (CORES - 1) + 1


def gravar_materias(db, turma, lista):
    if not isinstance(lista, list) or len(lista) > 30 or not all(isinstance(m, dict) for m in lista):
        raise Erro(400, "Pedido inválido.")
    caber_canal(db, turma, len(lista))
    ja = {x["nome"].casefold() for x in db.execute("SELECT nome FROM canal WHERE turma=? AND arquivado=0", (turma,))}
    for m in lista:
        d = ler_canal(m)
        if d["nome"].casefold() in ja:
            continue
        ja.add(d["nome"].casefold())
        db.execute("INSERT INTO canal(turma,tipo,cor,nome,professor,sala,link,aulas) VALUES(?,'materia',?,?,?,?,?,?)",
                   (turma, proxima_cor(db, turma), *d.values()))


def importar_materias(a, c):
    a.so_admin()
    gravar_materias(a.db, a.turma, c.get("materias"))


def salvar_canal(a, c):
    d = ler_canal(c)
    if c.get("canal"):
        x = a.canal(ler_id(c, "canal"))
        a.db.execute("UPDATE canal SET nome=?, professor=?, sala=?, link=?, aulas=? WHERE id=?", (*d.values(), x["id"]))
        return
    a.so_admin()
    if c.get("tipo") not in ("materia", "livre"):
        raise Erro(400, "Pedido inválido.")
    caber_canal(a.db, a.turma)
    a.db.execute("INSERT INTO canal(turma,tipo,cor,nome,professor,sala,link,aulas) VALUES(?,?,?,?,?,?,?,?)",
                 (a.turma, c["tipo"], proxima_cor(a.db, a.turma), *d.values()))


def arquivar_canal(a, c):
    a.so_admin()
    x = a.canal(ler_id(c, "canal"))
    if x["tipo"] == "geral":
        raise Erro(409, "O canal geral fica sempre na turma.")
    a.db.execute("UPDATE canal SET arquivado=? WHERE id=?", (int(c.get("arquivado") is True), x["id"]))


def apagar_canal(a, c):
    a.so_admin()
    x = a.canal(ler_id(c, "canal"))
    if x["tipo"] == "geral":
        raise Erro(409, "O canal geral fica sempre na turma.")
    a.db.execute("DELETE FROM canal WHERE id=?", (x["id"],))


def salvar_info(a, c):
    titulo, texto = ler_linha(c, "titulo", "título", 120, 2), ler_texto(c, "texto", 5000, 1)
    if c.get("info"):
        x = a.item("info", ler_id(c, "info"))
        a.db.execute("UPDATE info SET titulo=?, texto=? WHERE id=?", (titulo, texto, x["id"]))
        return
    x = a.canal(ler_id(c, "canal"))
    if a.db.execute("SELECT count(*) FROM info WHERE canal=?", (x["id"],)).fetchone()[0] >= MAX_INFOS:
        raise Erro(409, f"Cada canal guarda até {MAX_INFOS} informações.")
    a.db.execute("INSERT INTO info(canal,titulo,texto) VALUES(?,?,?)", (x["id"], titulo, texto))


def apagar_info(a, c):
    a.db.execute("DELETE FROM info WHERE id=?", (a.item("info", ler_id(c, "info"))["id"],))


# ---------- publicacoes ----------
def salvar_post(a, c):
    canal = a.canal(ler_id(c, "canal"))["id"]
    if c.get("tipo") not in TIPOS:
        raise Erro(400, "Escolha o tipo da publicação.")
    d = {"canal": canal, "tipo": c["tipo"], "titulo": ler_linha(c, "titulo", "título", 120, 2),
         "texto": ler_texto(c, "texto", 5000), "data": ler_data(c), "hora": ler_hora(c.get("hora")),
         "local": ler_linha(c, "local", "local", 80), "valor": ler_linha(c, "valor", "valor", 40),
         "link": ler_link(c), "fixado": int(c.get("fixado") is True)}
    if d["tipo"] != "aviso" and not d["data"]:
        raise Erro(400, "Informe a data.")
    if not d["data"]:
        d["hora"] = None
    if c.get("post"):
        x = a.item("post", ler_id(c, "post"))
        a.db.execute("UPDATE post SET canal=?, tipo=?, titulo=?, texto=?, data=?, hora=?, local=?, valor=?, link=?, "
                     "fixado=?, editado=? WHERE id=?", (*d.values(), agora(), x["id"]))
        return
    if a.db.execute("SELECT count(*) FROM post JOIN canal ON canal.id=canal WHERE turma=?",
                    (a.turma,)).fetchone()[0] >= MAX_POSTS:
        raise Erro(409, "A turma chegou ao limite de publicações. Apague as antigas.")
    a.db.execute("INSERT INTO post(canal,tipo,titulo,texto,data,hora,local,valor,link,fixado,autor,criado) "
                 "VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", (*d.values(), a.conta, agora()))


def apagar_post(a, c):
    a.db.execute("DELETE FROM post WHERE id=?", (a.item("post", ler_id(c, "post"))["id"],))


def marcar_feito(a, c):
    i = ler_id(c, "post")
    if not a.db.execute("SELECT 1 FROM post JOIN canal ON canal.id=canal WHERE post.id=? AND turma=?",
                        (i, a.turma)).fetchone():
        raise Erro(404, "Isso já foi apagado.")
    if c.get("feito") is True:
        a.db.execute("INSERT OR IGNORE INTO feito VALUES(?,?)", (a.conta, i))
    else:
        a.db.execute("DELETE FROM feito WHERE conta=? AND post=?", (a.conta, i))


# ---------- agenda do celular ----------
def agenda_texto(v):
    return v.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def dobrar(linha):
    """O formato aceita ate 75 bytes por linha, sem cortar uma letra no meio."""
    partes, atual = [], ""
    for x in linha:
        if len((atual + x).encode()) > 73:
            partes.append(atual)
            atual = ""
        atual += x
    return "\r\n ".join([*partes, atual])


def agenda(p, db, codigo):
    t = db.execute("SELECT * FROM turma WHERE agenda=?", (codigo,)).fetchone()
    if not t:
        freio.usar(("codigo", p.ip()), 100, 900)
        raise Erro(404, "Este calendário não existe mais.")
    ls = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mural da Turma//PT", "X-WR-CALNAME:" + agenda_texto(t["nome"]),
          "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"]
    nomes = {"prova": "Prova: ", "trabalho": "Entrega: "}
    for x in db.execute("SELECT post.*, canal.nome canal_nome, canal.tipo canal_tipo FROM post "
                        "JOIN canal ON canal.id=canal WHERE turma=? AND arquivado=0 AND data IS NOT NULL ORDER BY data",
                        (t["id"],)):
        materia = f" ({x['canal_nome']})" if x["canal_tipo"] != "geral" else ""
        ls += ["BEGIN:VEVENT", f"UID:mural-{x['id']}@{SITE.split('//')[-1]}",
               "DTSTAMP:" + time.strftime("%Y%m%dT%H%M%SZ", time.gmtime(x["editado"] or x["criado"]))]
        if x["hora"]:
            # O horario de Brasilia e sempre UTC-3 desde 2019
            ini = datetime.fromisoformat(f"{x['data']}T{x['hora']}") + timedelta(hours=3)
            ls += [f"DTSTART:{ini:%Y%m%dT%H%M%SZ}", "DURATION:PT1H"]
        else:
            ls += [f"DTSTART;VALUE=DATE:{x['data'].replace('-', '')}"]
        ls += ["SUMMARY:" + agenda_texto(nomes.get(x["tipo"], "") + x["titulo"] + materia)]
        if x["local"]:
            ls += ["LOCATION:" + agenda_texto(x["local"])]
        corpo = "\n".join(v for v in (x["texto"], x["valor"] and "Valor: " + x["valor"], x["link"]) if v)
        if corpo:
            ls += ["DESCRIPTION:" + agenda_texto(corpo)]
        ls += ["END:VEVENT"]
    return "\r\n".join(dobrar(x) for x in [*ls, "END:VCALENDAR"]) + "\r\n"


# ---------- rotas ----------
CONTAS = {"criar": criar, "entrar": entrar, "sair": sair, "senha": trocar_senha, "senha-link": senha_pelo_link,
          "apagar-conta": apagar_conta}
# Criam ou entram em uma turma: devolvem o numero dela
CHEGADA = {"turma-criar": criar_turma, "turma-entrar": entrar_turma, "turma-assumir": assumir_turma}
# Mexem em uma turma onde a pessoa ja esta
ACOES = {"turma-editar": editar_turma, "turma-codigo": trocar_codigo, "turma-apagar": apagar_turma,
         "turma-sair": sair_turma, "pessoa-editar": editar_pessoa, "pessoa-tirar": tirar_pessoa,
         "materias-importar": importar_materias, "canal-salvar": salvar_canal, "canal-arquivar": arquivar_canal,
         "canal-apagar": apagar_canal, "info-salvar": salvar_info, "info-apagar": apagar_info,
         "post-salvar": salvar_post, "post-apagar": apagar_post, "post-feito": marcar_feito}


def agir(p, db, nome, c):
    """Uma acao na turma por vez, inteira ou nada. Responde com a turma ja atualizada."""
    x = quem(p, db)
    freio.usar(("agir", x["id"]), 400, 900)
    db.execute("BEGIN IMMEDIATE")
    try:
        if nome in CHEGADA:
            turma = CHEGADA[nome](p, db, x, c)
        else:
            turma = ler_id(c, "turma")
            ACOES[nome](Acesso(db, x["id"], turma), c)
            if nome != "post-feito":
                mexeu(db, turma)
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise
    if nome in ("turma-apagar", "turma-sair"):
        return {}
    return retrato(db, db.execute("SELECT * FROM turma WHERE id=?", (turma,)).fetchone(), x["id"])


class Pedido(BaseHTTPRequestHandler):
    timeout = 20
    origens = {SITE}
    nome_biscoito, extra = "__Host-mural", "; Secure"

    def version_string(self):
        return "mural"

    def log_message(self, *a):
        pass  # nada de IP nem e-mail em log

    def ip(self):
        # O ultimo da lista e o que o Caddy viu
        return self.headers.get("X-Forwarded-For", self.client_address[0]).split(",")[-1].strip()

    def token(self):
        for p in self.headers.get("Cookie", "").split(";"):
            k, _, v = p.strip().partition("=")
            if k == self.nome_biscoito:
                return v
        return ""

    def biscoito(self, token, dura):
        self.novo = f"{self.nome_biscoito}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={dura}{self.extra}"

    def corpo(self):
        # Origem exata: os outros sites do mesmo dominio nao podem agir em nome de ninguem
        if self.headers.get("Origin") not in self.origens:
            raise Erro(403, "Pedido recusado.")
        if self.headers.get_content_type() != "application/json":
            raise Erro(415, "Pedido inválido.")
        try:
            n = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Erro(411, "Pedido inválido.")
        if not 0 <= n <= MAX_CORPO:
            raise Erro(413, "Tem texto demais para salvar.")
        try:
            c = json.loads(self.rfile.read(n))
        except (ValueError, RecursionError):
            c = None
        if not isinstance(c, dict):
            raise Erro(400, "Pedido inválido.")
        return c

    def responder(self):
        rota = self.path.removeprefix("/api/") if self.path.startswith("/api/") else ""
        with closing(abrir()) as db:
            if self.command == "GET":
                if rota == "eu":
                    return eu(self, db, {})
                parte, _, codigo = rota.partition("/")
                if parte == "turma":
                    return ver(self, db, codigo)
                if parte == "agenda" and codigo.endswith(".ics"):
                    return agenda(self, db, codigo.removesuffix(".ics"))
            elif rota in CONTAS:
                return CONTAS[rota](self, db, self.corpo())
            elif rota in ACOES or rota in CHEGADA:
                return agir(self, db, rota, self.corpo())
        raise Erro(404, "Não encontrado.")

    def atender(self):
        self.novo, self.close_connection = None, True
        try:
            st, r = 200, self.responder()
        except Erro as e:
            st, r, self.novo = e.status, e.corpo, None
        except (TimeoutError, ConnectionError):
            return
        except Exception as e:
            tb = e.__traceback__
            while tb.tb_next:
                tb = tb.tb_next
            print("ERRO", self.command, type(e).__name__, "linha", tb.tb_lineno, file=sys.stderr, flush=True)
            st, r, self.novo = 500, {"erro": "Algo deu errado no site. Tente de novo."}, None
        tipo = "text/calendar; charset=utf-8" if isinstance(r, str) else "application/json"
        b = (r if isinstance(r, str) else json.dumps(r, ensure_ascii=False)).encode()
        self.send_response(st)
        for k, v in (("Content-Type", tipo), ("Content-Length", str(len(b))), ("Cache-Control", "no-store"),
                     ("X-Content-Type-Options", "nosniff")):
            self.send_header(k, v)
        if self.novo:
            self.send_header("Set-Cookie", self.novo)
        self.end_headers()
        self.wfile.write(b)

    do_GET = do_POST = atender


class SemConta(Acesso):
    """Preenche uma turma pela linha de comando, com as mesmas validacoes do site."""
    def __init__(self, db, turma):
        self.db, self.turma, self.conta, self.papel, self.admin = db, turma, None, "dono", True


def turma_pronta(c):
    """Cria a turma descrita em c. Em infos e posts, "canal" e o nome do canal."""
    with closing(abrir()) as db:
        db.execute("BEGIN IMMEDIATE")
        try:
            i = nova_turma(db, c)
            a = SemConta(db, i)
            ids = {x["nome"]: x["id"] for x in db.execute("SELECT id, nome FROM canal WHERE turma=?", (i,))}
            for x in c.get("infos", []):
                salvar_info(a, {**x, "canal": ids[x["canal"]]})
            for x in reversed(c.get("posts", [])):
                salvar_post(a, {**x, "canal": ids[x["canal"]]})
            token = secrets.token_urlsafe(32)
            db.execute("INSERT INTO posse VALUES(?,?,?)", (resumo(token), i, agora() + POSSE))
            codigo = db.execute("SELECT codigo FROM turma WHERE id=?", (i,)).fetchone()[0]
            db.execute("COMMIT")
        except BaseException:
            db.execute("ROLLBACK")
            raise
    return f"{SITE}/#/t/{codigo}", f"{SITE}/#/assumir/{token}"


def link_senha(email):
    with closing(abrir()) as db:
        x = db.execute("SELECT id, nome FROM conta WHERE email=?", (email.strip().lower(),)).fetchone()
        if not x:
            sys.exit("Não há conta com esse e-mail.")
        t = secrets.token_urlsafe(32)
        db.execute("DELETE FROM senha_nova WHERE conta=?", (x["id"],))
        db.execute("INSERT INTO senha_nova VALUES(?,?,?)", (resumo(t), x["id"], agora() + CONVITE))
    return f"Conta de {x['nome']}. Vale uma vez, por 48 horas:\n{SITE}/#/senha/{t}"


def main(a):
    if a == ["servir"]:
        preparar()
        print("mural no ar", flush=True)
        ThreadingHTTPServer(("127.0.0.1", PORTA), Pedido).serve_forever()
    elif a == ["total"]:
        print("%d contas, %d turmas" % tuple(conferir(BANCO)))
    elif a == ["copiar"]:
        arq, (contas, turmas) = copiar()
        print(f"cópia pronta: {arq} ({contas} contas, {turmas} turmas)")
    elif len(a) == 2 and a[0] == "conferir":
        print("cópia inteira: %d contas, %d turmas" % tuple(conferir(a[1])))
    elif len(a) == 2 and a[0] == "turma":
        with open(a[1], encoding="utf-8") as f:
            print("Da turma: %s\nPara assumir, vale uma vez, por 30 dias: %s" % turma_pronta(json.load(f)))
    elif len(a) == 2 and a[0] == "link":
        print(link_senha(a[1]))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
