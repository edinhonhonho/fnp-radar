"""Funções utilitárias: URLs, textos, HTTP e robots.txt."""
from __future__ import annotations

import hashlib
import io
import logging
import re
import unicodedata
from functools import lru_cache
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

import httpx

log = logging.getLogger("radar")

USER_AGENT = (
    "Mozilla/5.0 (compatible; RadarEditaisMobilidade/1.0; "
    "+https://github.com/) monitor de editais de mobilidade urbana"
)
ROBOTS_AGENT = "RadarEditaisMobilidade"

PARAMS_RASTREIO = re.compile(
    r"^(utm_.*|fbclid|gclid|gclsrc|dclid|msclkid|mc_cid|mc_eid|_hsenc|_hsmi|ref|ref_src|"
    r"igshid|si|spm|cmpid|campaign|source)$",
    re.I,
)


# ---------------------------------------------------------------------------
# URLs
# ---------------------------------------------------------------------------
def url_canonica(url: str) -> str:
    """Normaliza uma URL para comparar duplicados: sem www, sem rastreio, sem âncora, sem / final."""
    url = (url or "").strip()
    if not url:
        return ""
    partes = urlsplit(url)
    esquema = "https" if partes.scheme in ("http", "https", "") else partes.scheme.lower()
    host = (partes.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if partes.port and partes.port not in (80, 443):
        host = f"{host}:{partes.port}"
    caminho = re.sub(r"/{2,}", "/", partes.path or "/")
    if len(caminho) > 1:
        caminho = caminho.rstrip("/")
    consulta = [(k, v) for k, v in parse_qsl(partes.query, keep_blank_values=False) if not PARAMS_RASTREIO.match(k)]
    consulta.sort()
    return urlunsplit((esquema, host, caminho, urlencode(consulta), ""))


def hash_url(url: str) -> str:
    return hashlib.sha1(url_canonica(url).encode("utf-8")).hexdigest()


def absoluta(base: str, href: str) -> str | None:
    href = (href or "").strip()
    if not href or href.startswith(("#", "mailto:", "tel:", "javascript:", "data:")):
        return None
    url = urljoin(base, href)
    if not url.startswith(("http://", "https://")):
        return None
    return url.split("#", 1)[0]


def dominio(url: str) -> str:
    host = (urlsplit(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


# ---------------------------------------------------------------------------
# Textos
# ---------------------------------------------------------------------------
def sem_acentos(texto: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", texto or "") if not unicodedata.combining(c))


def normalizar_titulo(titulo: str) -> str:
    t = sem_acentos(titulo or "").lower()
    t = re.sub(r"[^a-z0-9 ]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def limpar_espacos(texto: str) -> str:
    return re.sub(r"\s+", " ", texto or "").strip()


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------
def cliente_http(timeout: float = 30.0) -> httpx.Client:
    return httpx.Client(
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf;q=0.8,*/*;q=0.7",
            "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8,es;q=0.7",
        },
        timeout=timeout,
        follow_redirects=True,
    )


@lru_cache(maxsize=512)
def _robots_para(origem: str) -> RobotFileParser | None:
    rp = RobotFileParser()
    try:
        with cliente_http(timeout=10) as c:
            r = c.get(origem + "/robots.txt")
        if r.status_code >= 400:
            return None  # sem robots.txt = liberado
        rp.parse(r.text.splitlines())
        return rp
    except Exception:  # noqa: BLE001 — robots inacessível não deve travar a coleta
        return None


def permitido_por_robots(url: str) -> bool:
    partes = urlsplit(url)
    rp = _robots_para(f"{partes.scheme}://{partes.netloc}")
    if rp is None:
        return True
    return rp.can_fetch(ROBOTS_AGENT, url) and rp.can_fetch("*", url)


class BloqueadoPorRobots(Exception):
    pass


def baixar(cliente: httpx.Client, url: str, respeitar_robots: bool = True) -> httpx.Response:
    if respeitar_robots and not permitido_por_robots(url):
        raise BloqueadoPorRobots(f"robots.txt não permite acessar {url}")
    r = cliente.get(url)
    r.raise_for_status()
    return r


def texto_principal(resposta: httpx.Response, limite: int = 7000) -> tuple[str, str]:
    """Devolve (título, texto) de uma página HTML ou PDF."""
    tipo = resposta.headers.get("content-type", "").lower()
    if "pdf" in tipo or str(resposta.url).lower().endswith(".pdf"):
        return _texto_pdf(resposta.content, limite)
    html = resposta.text
    titulo = ""
    try:
        from bs4 import BeautifulSoup

        sopa = BeautifulSoup(html, "lxml")
        og = sopa.find("meta", property="og:title")
        if og and og.get("content"):
            titulo = og["content"]
        elif sopa.title and sopa.title.string:
            titulo = sopa.title.string
    except Exception:  # noqa: BLE001
        pass
    texto = ""
    try:
        import trafilatura

        texto = trafilatura.extract(html, include_comments=False, include_tables=True, favor_recall=True) or ""
    except Exception:  # noqa: BLE001
        texto = ""
    if len(texto) < 200:
        try:
            from bs4 import BeautifulSoup

            sopa = BeautifulSoup(html, "lxml")
            for tag in sopa(["script", "style", "nav", "footer", "header", "noscript"]):
                tag.decompose()
            texto = sopa.get_text(" ")
        except Exception:  # noqa: BLE001
            pass
    return limpar_espacos(titulo), limpar_espacos(texto)[:limite]


def _texto_pdf(conteudo: bytes, limite: int) -> tuple[str, str]:
    try:
        from pypdf import PdfReader

        leitor = PdfReader(io.BytesIO(conteudo))
        titulo = (leitor.metadata.title if leitor.metadata else "") or ""
        partes = []
        for pagina in leitor.pages[:6]:
            partes.append(pagina.extract_text() or "")
            if sum(len(p) for p in partes) > limite:
                break
        return limpar_espacos(titulo), limpar_espacos(" ".join(partes))[:limite]
    except Exception as e:  # noqa: BLE001
        log.warning("PDF ilegível: %s", e)
        return "", ""


# ------------------------------------------------------------------ imagem de capa
_SEM_IMAGEM = ("news.google.com", "google.com/rss")
_LIXO_IMAGEM = ("logo", "favicon", "sprite", "placeholder", "default-image", "avatar", "1x1", "pixel")


def imagem_valida(url: str | None, base: str | None = None) -> str | None:
    """Devolve a URL absoluta da imagem, ou None se não parece uma foto de capa."""
    from urllib.parse import urljoin, urlparse

    if not url or not isinstance(url, str):
        return None
    url = url.strip()
    if base:
        url = urljoin(base, url)
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.netloc or len(url) > 600:
        return None
    caminho = url.lower().split("?")[0]
    if any(t in caminho for t in _LIXO_IMAGEM) or caminho.endswith((".svg", ".ico", ".gif")):
        return None
    return url


def _id_google_news(url: str) -> str | None:
    from urllib.parse import urlparse

    p = urlparse(url)
    if p.netloc != "news.google.com":
        return None
    partes = [x for x in p.path.split("/") if x]
    if len(partes) >= 2 and partes[-2] == "articles":
        return partes[-1]
    return None


def decodificar_google_news(artigo_id: str) -> str | None:
    """Links antigos do Google Notícias trazem o endereço da matéria dentro do próprio código (base64)."""
    import base64

    try:
        bruto = base64.urlsafe_b64decode(artigo_id + "=" * (-len(artigo_id) % 4))
        if bruto.startswith(b"\x08\x13\x22"):
            bruto = bruto[3:]
        if bruto.endswith(b"\xd2\x01\x00"):
            bruto = bruto[:-3]
        tamanho = bruto[0]
        corpo = bruto[2:tamanho + 1] if tamanho >= 0x80 else bruto[1:tamanho + 1]
        texto = corpo.decode("utf-8")
        return texto if texto.startswith("http") else None
    except Exception:  # noqa: BLE001
        return None


def resolver_google_news(cliente: httpx.Client, url: str) -> str | None:
    """Endereço real da matéria por trás de um link do Google Notícias, ou None se não der."""
    artigo_id = _id_google_news(url)
    if not artigo_id:
        return None
    direto = decodificar_google_news(artigo_id)
    if direto:
        return direto
    # Links novos: o Google pede o endereço de volta por uma chamada interna.
    try:
        import json
        import re

        pagina = cliente.get(f"https://news.google.com/rss/articles/{artigo_id}", timeout=20)
        sg = re.search(r'data-n-a-sg="([^"]+)"', pagina.text)
        ts = re.search(r'data-n-a-ts="([^"]+)"', pagina.text)
        if not (sg and ts):
            return None
        carga = ["garturlreq", [["X", "X", ["X", "X"], None, None, 1, 1, "US:en", None, 1, None, None, None, None, None, 0, 1],
                                "X", "X", 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0], artigo_id, int(ts.group(1)), sg.group(1)]
        req = json.dumps([[["Fbv4je", json.dumps(carga), None, "generic"]]])
        r = cliente.post(
            "https://news.google.com/_/DotsSplashUi/data/batchexecute",
            data={"f.req": req}, headers={"content-type": "application/x-www-form-urlencoded;charset=UTF-8"}, timeout=20,
        )
        bloco = r.text.split("\n\n", 1)[1]
        achado = json.loads(json.loads(bloco)[0][2])[1]
        return achado if isinstance(achado, str) and achado.startswith("http") else None
    except Exception:  # noqa: BLE001
        return None


def imagem_da_pagina(cliente: httpx.Client, url: str, resposta: httpx.Response | None = None) -> str | None:
    """Foto de capa de uma página (og:image ou twitter:image). Nunca levanta erro: sem imagem, devolve None.
    Se a página já foi baixada, passe `resposta` para não baixar de novo. Links do Google Notícias são
    traduzidos para o endereço real da matéria antes."""
    if url and "news.google.com" in url:
        real = resolver_google_news(cliente, url)
        if not real:
            return None
        url, resposta = real, None
    if not url or any(t in url for t in _SEM_IMAGEM):
        return None
    try:
        r = resposta if resposta is not None else baixar(cliente, url)
        if "html" not in r.headers.get("content-type", "html").lower():
            return None
        from bs4 import BeautifulSoup

        sopa = BeautifulSoup(r.text[:400_000], "lxml")
        for atributo, nome in (("property", "og:image"), ("name", "twitter:image"), ("property", "og:image:url"), ("name", "twitter:image:src")):
            tag = sopa.find("meta", attrs={atributo: nome})
            achada = imagem_valida(tag.get("content") if tag else None, str(r.url))
            if achada:
                return achada
    except Exception:  # noqa: BLE001
        return None
    return None
