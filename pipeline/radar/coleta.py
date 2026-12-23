"""Coleta de candidatos: páginas monitoradas, agregadores, RSS e busca aberta."""
from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.parse import quote_plus

import feedparser
import httpx
from bs4 import BeautifulSoup

from .util import BloqueadoPorRobots, absoluta, baixar, dominio, limpar_espacos, sem_acentos, url_canonica

log = logging.getLogger("radar")


@dataclass
class Candidato:
    url: str
    titulo: str = ""
    texto: str = ""  # quando já vem pronto (RSS, notícia), a triagem não baixa a página
    origem: str = "pagina"  # pagina | agregador | rss | busca
    fonte_id: int | None = None
    financiador: str | None = None
    consulta: str | None = None
    extra: dict = field(default_factory=dict)

    @property
    def chave(self) -> str:
        return url_canonica(self.url)


# ---------------------------------------------------------------------------
# Pré-filtro por palavras (barato, evita gastar a cota do modelo com menu, rodapé etc.)
# ---------------------------------------------------------------------------
TERMOS_TEMA = [
    "mobilidade", "transporte", "onibus", "transito", "viaria", "viario", "bicicleta", "ciclov", "ciclist",
    "pedestre", "calcada", "brt", "metro", "trilho", "tarifa", "cidade", "urban", "municip", "prefeitura",
    "mobility", "transport", "transit", "road safety", "traffic", "cycling", "bike", "walking", "walkab",
    "pedestrian", "bus ", "buses", "streets", "street", "cities", "city", "e-mobility", "electric vehicle",
    "movilidad", "ciudad", "seguridad vial", "clima", "climate", "climatic", "emiss", "descarbon",
    "decarbon", "carbon", "resilien", "logistica", "logistics",
]
TERMOS_OPORTUNIDADE = [
    "edital", "editais", "chamada", "chamamento", "selecao", "inscric", "premio", "premiacao", "concurso",
    "desafio", "fundo", "financiamento", "apoio a projetos", "convocat", "call for", "calls for", "open call",
    "grant", "funding", "fund ", "award", "prize", "challenge", "accelerator", "aceleradora", "fellowship",
    "rfp", "request for proposals", "proposals", "apply", "applications", "deadline", "prazo",
    "lanca", "launch", "announc", "anuncia", "new initiative", "nova iniciativa", "programa", "program",
    "initiative", "iniciativa", "parceria", "partnership", "commit", "investimento", "investment", "subsid",
]
LIXO_URL = re.compile(
    r"(/tag/|/author/|/autor/|/login|/signin|/sign-in|/cart|/carrinho|/privacy|/privacidade|/cookie|/terms|"
    r"/termos|/contato|/contact|/sobre|/about-us|/careers|/carreiras|/vagas|/jobs|/search|/busca|/feed/?$|"
    r"\.(jpg|jpeg|png|gif|svg|webp|mp4|mp3|zip|css|js)(\?|$))",
    re.I,
)
GENERICOS = re.compile(
    r"^(saiba mais|leia mais|ler mais|ver mais|veja mais|mais|acesse|acessar|clique aqui|aqui|confira|"
    r"read more|learn more|more|see more|find out more|details|detalhes|leer mas|ver mas|mas informacion)\W*$"
)
REDES = {
    "facebook.com", "twitter.com", "x.com", "instagram.com", "linkedin.com", "youtube.com", "youtu.be",
    "tiktok.com", "whatsapp.com", "t.me", "flickr.com", "spotify.com", "apple.com", "play.google.com",
}


def _tem(texto: str, termos: list[str]) -> bool:
    """Procura cada termo no início de uma palavra ("cidade" não casa com "privacidade")."""
    t = " " + sem_acentos(texto).lower() + " "
    return any(re.search(r"(?<![a-z0-9])" + re.escape(termo), t) for termo in termos)


def passa_prefiltro(texto: str, modo: str, extras: list[str] | None = None) -> bool:
    """modo: 'tema_e_oportunidade' | 'tema_ou_oportunidade' | 'tema'."""
    extras = [sem_acentos(e).lower() for e in (extras or []) if e]
    tema = _tem(texto, TERMOS_TEMA + extras)
    oportunidade = _tem(texto, TERMOS_OPORTUNIDADE)
    if modo == "tema":
        return tema
    if modo == "tema_ou_oportunidade":
        return tema or oportunidade
    return tema and oportunidade


# ---------------------------------------------------------------------------
# Páginas e agregadores: compara os links de hoje com os de ontem
# ---------------------------------------------------------------------------
def extrair_links(html: str, base: str) -> list[tuple[str, str]]:
    sopa = BeautifulSoup(html, "lxml")
    for tag in sopa(["script", "style", "noscript"]):
        tag.decompose()
    vistos: dict[str, tuple[str, str]] = {}
    for a in sopa.find_all("a", href=True):
        url = absoluta(base, a["href"])
        if not url or LIXO_URL.search(url) or dominio(url) in REDES:
            continue
        texto = limpar_espacos(a.get_text(" ")) or limpar_espacos(a.get("title", "")) or limpar_espacos(a.get("aria-label", ""))
        if len(texto) < 6 or GENERICOS.match(sem_acentos(texto).lower()):
            # cartões de notícia costumam ter "Saiba mais" no link e o título num elemento vizinho
            pai = a.find_parent(["article", "li", "div"])
            if pai:
                cab = pai.find(["h1", "h2", "h3", "h4"])
                if cab:
                    texto = limpar_espacos(cab.get_text(" "))
        if len(texto) < 6:
            continue
        chave = url_canonica(url)
        if chave == url_canonica(base):
            continue
        if chave not in vistos or len(texto) > len(vistos[chave][1]):
            vistos[chave] = (url, texto[:300])
    return list(vistos.values())


@dataclass
class ResultadoFonte:
    fonte_id: int
    candidatos: list[Candidato]
    snapshot: list[str]
    status: str
    ok: bool
    novos: int = 0


def coletar_pagina(cliente: httpx.Client, fonte: dict, extras: list[str], filtro=None) -> ResultadoFonte:
    """`filtro(texto) -> bool` troca o pré-filtro de oportunidades; com ele, a 1ª visita só cria a linha de base."""
    anteriores = set(fonte.get("snapshot_links") or [])
    primeira_vez = not anteriores
    try:
        r = baixar(cliente, fonte["url"])
    except BloqueadoPorRobots as e:
        return ResultadoFonte(fonte["id"], [], list(anteriores), f"bloqueada: {e}", False)
    except httpx.HTTPStatusError as e:
        return ResultadoFonte(fonte["id"], [], list(anteriores), f"erro HTTP {e.response.status_code}", False)
    except Exception as e:  # noqa: BLE001
        return ResultadoFonte(fonte["id"], [], list(anteriores), f"erro: {type(e).__name__}: {str(e)[:150]}", False)

    links = extrair_links(r.text, str(r.url))
    if not links:
        return ResultadoFonte(
            fonte["id"], [], list(anteriores),
            "sem links legíveis (a página pode depender de JavaScript; tente o RSS ou outra página do site)",
            False,
        )

    atuais = [url_canonica(u) for u, _ in links]
    novos = [(u, t) for u, t in links if url_canonica(u) not in anteriores]

    tipo = fonte["tipo"]
    if primeira_vez:
        modo = "tema_e_oportunidade" if tipo == "pagina" else "tema"
    else:
        modo = "tema_ou_oportunidade" if tipo == "pagina" else "tema"

    candidatos = []
    for url, texto in novos:
        if filtro is not None:
            passa = not primeira_vez and filtro(texto)
        else:
            passa = passa_prefiltro(f"{texto} {url}", modo, extras)
        if passa:
            candidatos.append(
                Candidato(
                    url=url, titulo=texto, origem="agregador" if tipo == "agregador" else "pagina",
                    fonte_id=fonte["id"], financiador=fonte.get("financiador"),
                )
            )
    candidatos = candidatos[: int(fonte.get("_max_links", 25))]

    # guarda a lista de links mais recente (com folga para páginas que alternam destaques)
    snapshot = list(dict.fromkeys(atuais + [a for a in fonte.get("snapshot_links") or [] if a not in atuais]))[:3000]
    status = f"ok: {len(links)} links, {len(novos)} novos" + (" (linha de base criada)" if primeira_vez else "")
    return ResultadoFonte(fonte["id"], candidatos, snapshot, status, True, len(novos))


def coletar_rss(cliente: httpx.Client, fonte: dict, extras: list[str]) -> ResultadoFonte:
    anteriores = set(fonte.get("snapshot_links") or [])
    try:
        r = baixar(cliente, fonte["url"])
        feed = feedparser.parse(r.content)
    except BloqueadoPorRobots as e:
        return ResultadoFonte(fonte["id"], [], list(anteriores), f"bloqueada: {e}", False)
    except Exception as e:  # noqa: BLE001
        return ResultadoFonte(fonte["id"], [], list(anteriores), f"erro: {type(e).__name__}: {str(e)[:150]}", False)
    if not feed.entries:
        return ResultadoFonte(fonte["id"], [], list(anteriores), "feed vazio ou inválido", False)

    atuais, candidatos = [], []
    for e in feed.entries[:100]:
        link = e.get("link")
        if not link:
            continue
        chave = url_canonica(link)
        atuais.append(chave)
        if chave in anteriores:
            continue
        titulo = limpar_espacos(e.get("title", ""))
        resumo = limpar_espacos(BeautifulSoup(e.get("summary", "") or "", "lxml").get_text(" "))
        if passa_prefiltro(f"{titulo} {resumo}", "tema_ou_oportunidade", extras):
            candidatos.append(
                Candidato(
                    url=link, titulo=titulo, texto=f"{titulo}. {resumo}"[:3000] if len(resumo) > 400 else "",
                    origem="rss", fonte_id=fonte["id"], financiador=fonte.get("financiador"),
                )
            )
    snapshot = list(dict.fromkeys(atuais + list(anteriores)))[:3000]
    return ResultadoFonte(
        fonte["id"], candidatos[: int(fonte.get("_max_links", 25))], snapshot,
        f"ok: {len(feed.entries)} itens, {len(candidatos)} candidatos", True, len(candidatos),
    )


# ---------------------------------------------------------------------------
# Busca aberta
# ---------------------------------------------------------------------------
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent"


def buscar_gemini(cliente: httpx.Client, consulta: str, chave: str, modelo: str, hoje: str) -> list[Candidato]:
    """Busca no Google via Gemini (grounding). Devolve as páginas que o Google usou como fonte."""
    prompt = (
        f"Hoje é {hoje}. Pesquise na web por: {consulta}.\n"
        "Procure editais, chamadas, prêmios, desafios ou fundos ABERTOS ou anunciados nos últimos 60 dias, "
        "e anúncios recentes de novos programas de financiadores. Liste cada oportunidade encontrada em uma linha, "
        "com nome, financiador e prazo, se houver. Prefira páginas oficiais dos financiadores."
    )
    corpo = {"contents": [{"parts": [{"text": prompt}]}], "tools": [{"google_search": {}}]}
    r = cliente.post(GEMINI_URL.format(modelo=modelo), params={"key": chave}, json=corpo, timeout=90)
    r.raise_for_status()
    dados = r.json()
    candidatos: list[Candidato] = []
    for cand in dados.get("candidates", []):
        meta = cand.get("groundingMetadata") or {}
        for chunk in meta.get("groundingChunks", []):
            web = chunk.get("web") or {}
            uri = web.get("uri")
            if not uri:
                continue
            final = resolver_redirecionamento(cliente, uri)
            if not final:
                continue
            candidatos.append(Candidato(url=final, titulo=web.get("title", ""), origem="busca", consulta=consulta))
    return candidatos


def resolver_redirecionamento(cliente: httpx.Client, uri: str) -> str | None:
    """Os links do grounding passam por um redirecionador do Google; descobre o endereço real."""
    if "grounding-api-redirect" not in uri and "vertexaisearch" not in uri:
        return uri
    try:
        r = cliente.get(uri, follow_redirects=False, timeout=20)
        destino = r.headers.get("location")
        if destino:
            return destino
        r = cliente.get(uri, follow_redirects=True, timeout=20)
        return str(r.url)
    except Exception:  # noqa: BLE001
        return None


def buscar_google_news(cliente: httpx.Client, consulta: str, idioma: str) -> list[Candidato]:
    regiao = {"pt": ("pt-BR", "BR", "BR:pt-419"), "en": ("en-US", "US", "US:en"), "es": ("es-419", "MX", "MX:es-419")}
    hl, gl, ceid = regiao.get(idioma, regiao["pt"])
    url = f"https://news.google.com/rss/search?q={quote_plus(consulta + ' when:7d')}&hl={hl}&gl={gl}&ceid={ceid}"
    # O Google Notícias responde 429 quando as buscas vêm coladas: espera um pouco e tenta de novo.
    for espera in (8, 20, None):
        r = cliente.get(url, timeout=30)
        if r.status_code != 429 or espera is None:
            break
        time.sleep(espera)
    r.raise_for_status()
    feed = feedparser.parse(r.content)
    candidatos = []
    for e in feed.entries[:30]:
        titulo = limpar_espacos(e.get("title", ""))
        fonte = (e.get("source") or {}).get("title", "")
        resumo = limpar_espacos(BeautifulSoup(e.get("summary", "") or "", "lxml").get_text(" "))
        publicado = None
        if e.get("published_parsed"):
            publicado = datetime(*e["published_parsed"][:6], tzinfo=timezone.utc).isoformat()
        candidatos.append(
            Candidato(
                url=e.get("link", ""), titulo=titulo, origem="busca", consulta=consulta,
                # links do Google Notícias não abrem fora do navegador; a triagem usa título e resumo
                texto=f"Notícia ({fonte}): {titulo}. {resumo}",
                extra={"noticia": True, "veiculo": fonte, "publicado": publicado},
            )
        )
    return [c for c in candidatos if c.url]


def buscar_ddg(consulta: str, idioma: str) -> list[Candidato]:
    try:
        from ddgs import DDGS
    except ImportError:
        return []
    regiao = {"pt": "br-pt", "en": "us-en", "es": "xl-es"}.get(idioma, "wt-wt")
    resultados = DDGS().text(consulta, region=regiao, timelimit="m", max_results=15)
    return [
        Candidato(url=r["href"], titulo=r.get("title", ""), origem="busca", consulta=consulta)
        for r in resultados or [] if r.get("href")
    ]


def executar_busca(cliente: httpx.Client, busca: dict, chave_gemini: str, modelo: str, hoje: str) -> list[Candidato]:
    motor = busca["motor"]
    if motor == "gemini":
        if not chave_gemini:
            return []
        return buscar_gemini(cliente, busca["consulta"], chave_gemini, modelo, hoje)
    if motor == "google_news":
        return buscar_google_news(cliente, busca["consulta"], busca.get("idioma", "pt"))
    if motor == "ddg":
        time.sleep(2)
        return buscar_ddg(busca["consulta"], busca.get("idioma", "pt"))
    return []
