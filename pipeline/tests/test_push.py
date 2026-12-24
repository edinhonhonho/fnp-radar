import httpx
import pytest

from radar import push


class Ex:
    def __init__(self):
        self.linhas, self.estat = [], {}

    def info(self, msg, *a):
        self.linhas.append(msg % a if a else msg)


class Cfg:
    seco = False
    painel_url = "https://radar.exemplo.app/"
    vapid_assunto = "mailto:x@fnp.org.br"


class BancoFalso:
    def __init__(self, tabelas):
        self.t = {k: [dict(l) for l in v] for k, v in tabelas.items()}
        self.apagados = []

    def selecionar(self, tabela, params=None, limite=0):
        if tabela not in self.t:
            raise httpx.HTTPStatusError("404", request=httpx.Request("GET", "http://x"), response=httpx.Response(404))
        linhas = self.t[tabela]
        for k, v in (params or {}).items():
            if k == "id" and v.startswith("eq."):
                linhas = [l for l in linhas if str(l["id"]) == v[3:]]
        return linhas

    def inserir(self, tabela, linha, retornar=True):
        self.t.setdefault(tabela, []).append(dict(linha))
        return [linha]

    def apagar(self, tabela, filtro):
        self.apagados.append((tabela, filtro))


NOTICIAS = [
    {"titulo": "Fortaleza amplia faixas de ônibus", "municipio": "Fortaleza", "uf": "CE", "nota": 5, "ocorrencias": 2},
    {"titulo": "Governo federal lança programa de BRT", "municipio": None, "uf": None, "nota": 5, "ocorrencias": 1},
    {"titulo": "Estudo sobre bicicletas", "municipio": None, "uf": None, "nota": 3, "ocorrencias": 1},
]
EDITAIS = [{"titulo": "Edital de ônibus elétricos", "nota": 5}]


def test_chaves_sao_criadas_uma_vez_e_reaproveitadas():
    banco = BancoFalso({"push_chaves": []})
    publica, privada = push.garantir_chaves(banco)
    assert len(publica) == 87 and len(privada) == 43  # ponto não comprimido da curva P-256 e chave de 32 bytes, em base64 sem "="
    assert push.garantir_chaves(banco) == (publica, privada)
    assert len(banco.t["push_chaves"]) == 1


def test_sem_a_tabela_de_chaves_nada_acontece():
    assert push.garantir_chaves(BancoFalso({})) is None


def test_avisos_separam_cidade_noticias_e_editais():
    avisos = push.montar_avisos(NOTICIAS, EDITAIS, ["Fortaleza, CE"], "mobilidade", "https://radar.exemplo.app/")
    assert [a["tag"] for a in avisos] == ["radar-mobilidade-cidades", "radar-mobilidade-noticias", "radar-mobilidade-editais"]
    assert avisos[0]["titulo"] == "Fortaleza: notícia nova" and avisos[0]["url"] == "https://radar.exemplo.app/#inicio"
    # a notícia da cidade não se repete no aviso de "para ler"
    assert "Fortaleza" not in avisos[1]["corpo"] and "BRT" in avisos[1]["corpo"]
    assert avisos[1]["titulo"] == "Mobilidade urbana: 1 notícia para ler"
    assert avisos[2]["titulo"] == "Mobilidade urbana: novo edital ou prêmio"


def test_sem_novidade_nao_ha_aviso():
    assert push.montar_avisos([NOTICIAS[2]], [], [], "meio_ambiente", "") == []


def test_envio_respeita_gerencia_apaga_aparelho_morto_e_nao_manda_em_teste(monkeypatch):
    banco = BancoFalso({
        "push_chaves": [{"id": 1, "publica": "p", "privada": "k"}],
        "membros": [
            {"email": "ana@fnp.org.br", "gerencias": ["mobilidade"], "cidades": [], "ativo": True},
            {"email": "leo@fnp.org.br", "gerencias": ["meio_ambiente"], "cidades": [], "ativo": True},
            {"email": "caio@fnp.org.br", "gerencias": ["mobilidade"], "cidades": ["Fortaleza/CE"], "ativo": True},
        ],
        "push_assinaturas": [
            {"id": 1, "email": "ana@fnp.org.br", "endpoint": "https://push/a", "chave_p256dh": "x", "chave_auth": "y"},
            {"id": 2, "email": "leo@fnp.org.br", "endpoint": "https://push/l", "chave_p256dh": "x", "chave_auth": "y"},
            {"id": 3, "email": "caio@fnp.org.br", "endpoint": "https://push/c", "chave_p256dh": "x", "chave_auth": "y"},
        ],
    })
    mandados = []

    def falso(assinatura, aviso, privada, assunto):
        mandados.append((assinatura["endpoint"], aviso["tag"]))
        return 410 if assinatura["endpoint"] == "https://push/c" and aviso["tag"].endswith("cidades") else 201

    monkeypatch.setattr(push, "_mandar", falso)
    ex = Ex()
    n = push.enviar(Cfg(), banco, ex, "mobilidade", NOTICIAS, EDITAIS)
    # Ana recebe 2 avisos (notícias e editais). Léo é do Meio ambiente e não recebe nada. Caio: o aparelho respondeu 410 e foi apagado.
    assert [m for m in mandados if m[0] == "https://push/a"] == [("https://push/a", "radar-mobilidade-noticias"), ("https://push/a", "radar-mobilidade-editais")]
    assert not [m for m in mandados if m[0] == "https://push/l"]
    assert banco.apagados == [("push_assinaturas", {"id": "eq.3"})]
    assert n == 2 and ex.estat["push_enviados"] == 2

    class Seco(Cfg):
        seco = True

    mandados.clear()
    assert push.enviar(Seco(), banco, Ex(), "mobilidade", NOTICIAS, EDITAIS) == 0 and not mandados


def test_pywebpush_assina_e_cifra_de_verdade():
    """Sem rede: confere que a chave gerada serve para montar o envio (assinatura VAPID e cifra do conteúdo)."""
    from pywebpush import WebPusher
    from py_vapid import Vapid01
    import base64
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives import serialization

    publica, privada = push.gerar_chaves()
    pad = lambda s: s + "=" * (-len(s) % 4)
    assert len(base64.urlsafe_b64decode(pad(publica))) == 65
    v = Vapid01.from_string(privada)
    assert v.public_key.public_numbers().x > 0
    # aparelho de mentira: um par de chaves P-256 e um segredo de autenticação
    chave = ec.generate_private_key(ec.SECP256R1())
    p256dh = base64.urlsafe_b64encode(chave.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)).rstrip(b"=").decode()
    auth = base64.urlsafe_b64encode(b"0123456789abcdef").rstrip(b"=").decode()
    p = WebPusher({"endpoint": "https://push.exemplo/abc", "keys": {"p256dh": p256dh, "auth": auth}})
    pedido = p.encode("olá", "aes128gcm")
    assert pedido and pedido.get("body")


def test_envio_real_leva_assinatura_vapid_e_conteudo_cifrado():
    import base64
    from unittest import mock

    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    _, privada = push.gerar_chaves()
    b64 = lambda x: base64.urlsafe_b64encode(x).rstrip(b"=").decode()
    chave = ec.generate_private_key(ec.SECP256R1())
    aparelho = {
        "endpoint": "https://fcm.googleapis.com/fcm/send/abc",
        "chave_p256dh": b64(chave.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)),
        "chave_auth": b64(b"0123456789abcdef"),
    }
    visto = {}

    def post(url, data=None, headers=None, **k):
        visto.update(url=url, headers=headers)
        return mock.Mock(status_code=201)

    with mock.patch("requests.post", post), mock.patch("requests.Session.post", lambda self, *a, **k: post(*a, **k)):
        assert push._mandar(aparelho, {"titulo": "t", "corpo": "c", "url": "/", "tag": "x"}, privada, "mailto:a@b.c") == 201
    assert visto["headers"]["Authorization"].startswith("vapid t=") and visto["headers"]["Content-Encoding"] == "aes128gcm"
