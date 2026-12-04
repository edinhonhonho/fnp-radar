from radar.coleta import extrair_links, passa_prefiltro
from radar.dedup import Indice, titulos_parecidos
from radar.triagem import interpretar_json, validar_item
from radar.util import normalizar_titulo, url_canonica


def test_url_canonica_remove_rastreio_www_e_barra():
    a = url_canonica("HTTP://www.Exemplo.org/editais/chamada-2026/?utm_source=x&b=2&a=1#topo")
    b = url_canonica("https://exemplo.org/editais/chamada-2026?a=1&b=2")
    assert a == b == "https://exemplo.org/editais/chamada-2026?a=1&b=2"


def test_normalizar_titulo():
    assert normalizar_titulo("Prêmio Mobilidade — Edição 2026!") == "premio mobilidade edicao 2026"


def test_prefiltro():
    assert passa_prefiltro("Edital de mobilidade urbana para municípios", "tema_e_oportunidade")
    assert not passa_prefiltro("Política de privacidade", "tema_ou_oportunidade")
    assert passa_prefiltro("Bloomberg announces new initiative", "tema_ou_oportunidade")
    assert not passa_prefiltro("Bloomberg announces new initiative", "tema")
    assert passa_prefiltro("Fundo para hidrovias", "tema", extras=["hidrovia"])


def test_extrair_links_ignora_menu_redes_e_imagens():
    html = """
    <nav><a href="/sobre">Sobre</a><a href="https://facebook.com/x">Facebook da instituição</a></nav>
    <article><h3>Call for proposals: urban mobility fund</h3><a href="/news/call-2026">Read</a></article>
    <a href="/edital.pdf">Edital de mobilidade ativa 2026</a>
    <a href="/foto.jpg">Foto do evento de mobilidade</a>
    <a href="mailto:x@y.org">Contato por email</a>
    """
    links = dict(extrair_links(html, "https://fundo.org/"))
    assert "https://fundo.org/news/call-2026" in links
    assert links["https://fundo.org/news/call-2026"] == "Call for proposals: urban mobility fund"
    assert "https://fundo.org/edital.pdf" in links
    assert not any("facebook" in u or u.endswith(".jpg") or "sobre" in u for u in links)


def test_titulos_parecidos_e_genericos():
    assert titulos_parecidos(
        normalizar_titulo("UN Road Safety Fund 2026 Call for Proposals"),
        normalizar_titulo("UNRSF 2026 call for proposals - UN Road Safety Fund"),
    )
    assert not titulos_parecidos(normalizar_titulo("Edital 2026"), normalizar_titulo("Edital 2027"))


def test_indice_por_url_e_titulo():
    idx = Indice.de([{
        "id": 1, "url_canonica": "https://a.org/call", "titulo_normalizado": normalizar_titulo("Desafio Cidades Caminháveis 2026"),
        "financiador": "Fundação X", "urls_alternativas": ["https://b.org/desafio"],
    }])
    assert idx.procurar("https://b.org/desafio", "qualquer", None)["id"] == 1
    assert idx.procurar("https://c.org/z", "Desafio Cidades Caminhaveis 2026", "Fundacao X")["id"] == 1
    assert idx.procurar("https://c.org/z", "Desafio Cidades Caminhaveis 2026", "Banco Y") is None


def test_validar_item_limita_valores():
    v = validar_item({
        "id": 3, "tipo": "Prêmio", "nota": "7", "elegiveis": ["prefeituras", "marcianos"], "temas": ["seguranca_viaria", "x"],
        "prazo": "2027-02-31", "valor_min": "500,000", "valor_max": 100000, "abrangencia": "lua", "moeda": "usd",
    })
    assert v["id"] == "3" and v["tipo"] == "premio" and v["nota"] == 5
    assert v["elegiveis"] == ["prefeituras"] and v["temas"] == ["seguranca_viaria"]
    assert v["prazo"] is None and v["abrangencia"] == "indefinida" and v["moeda"] == "USD"
    assert (v["valor_min"], v["valor_max"]) == (100000, 500000)


def test_interpretar_json_com_cercas():
    assert interpretar_json('```json\n{"itens": []}\n```') == {"itens": []}
    assert interpretar_json('Aqui está: {"itens": [1]} fim') == {"itens": [1]}
