"""Atualidade: notícias, ações de governo e normas sobre mobilidade urbana e segurança viária.

Roda depois das oportunidades, na mesma execução. Junta Google Notícias e proposições da Câmara,
tira as repetidas, pede ao modelo para classificar (relevância, esfera, UF, município, tema) e grava
em `noticias`. Uma falha aqui não derruba as oportunidades.
"""
from __future__ import annotations

import hashlib
import logging
import re
import time
from datetime import date, datetime, timedelta, timezone

import feedparser
import httpx
from bs4 import BeautifulSoup

from . import coleta
from .dedup import titulos_parecidos
from .gerencias import REGUA_MEIO_AMBIENTE, TEMAS_TODOS, prefixar
from .gerencias import filtro as filtro_gerencia
from .gerencias import TEMAS as TEMAS_GER
from .gerencias import TERMOS as TERMOS_GER
from .triagem import TEMAS, ErroConfigLLM, ErroLLM, chamar_llm
from .db import inserir_tolerante
from .util import BloqueadoPorRobots, baixar, imagem_da_pagina, imagem_valida, limpar_espacos, normalizar_titulo, url_canonica

log = logging.getLogger("radar")

UFS = {
    "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR",
    "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
}
CATEGORIAS = {"imprensa", "governo", "norma"}
ESCOPOS = {"federal", "estadual", "municipal", "internacional", "indefinido"}

TERMOS_MOBILIDADE = [
    "mobilidade", "transito", "viari", "onibus", "transporte", "metro", "trem", "vlt", "brt", "ciclov", "ciclofaixa",
    "bicicleta", "ciclist", "pedestre", "calcada", "faixa", "velocidade", "radar", "multa", "cnh", "detran",
    "senatran", "contran", "tarifa", "passagem", "motociclist", "moto", "atropel", "acidente", "sinistro",
    "rodovia", "estrada", "frota", "eletric", "logistica", "entrega", "aplicativo", "uber", "patinete",
    "estacionamento", "rodizio", "congestionamento", "corredor", "terminal", "codigo de transito",
]

# Régua padrão: a equipe pode reescrever em Configurações > Atualidade > Régua de avaliação (coluna perfil.texto_atualidade).
REGUA_PADRAO = """Somos a equipe de mobilidade da Frente Nacional de Prefeitas e Prefeitos (FNP). Acompanhamos políticas de mobilidade urbana e segurança viária no Brasil com olhar para os municípios: o que muda para as prefeituras, o que elas estão fazendo e o que pode virar regra ou dinheiro para elas.

O que entra (relevante):
- Transporte público, trânsito e segurança viária.
- Mobilidade a pé e de bicicleta, eletromobilidade, logística urbana.
- Políticas urbanas ligadas a deslocamento.

O que fica de fora (não relevante):
- Acidente isolado contado como notícia policial, sem dado agregado, política pública ou debate.
- Mercado de carros, corridas e aviação.
- Chamadas de financiamento com inscrição aberta (essas vão para a seção Oportunidades).
- Conteúdo publicitário.
- Notícias de fora do Brasil sem lição clara para cidades brasileiras.

Nota de 0 a 5 (prioridade de leitura):
5 = ler hoje: muda regra, prazo ou dinheiro para municípios em todo o país (lei aprovada, resolução do Contran, programa federal com recursos, decisão judicial com efeito nacional, projeto de lei avançando com impacto direto).
4 = ler esta semana: política relevante em capital ou grande cidade que serve de referência, dado nacional novo, projeto de lei com efeito para municípios ainda no começo, debate federal que pode virar regra.
3 = vale conhecer: ação municipal ou estadual concreta, com resultado ou decisão.
2 = só se o assunto interessar: obra ou anúncio local pequeno, notícia repetida sem fato novo.
0-1 = periférico.
Pese mais o que afeta muitos municípios, o que tem prazo e o que traz número ou decisão. Pese menos anúncio sem data.

Por que ler: diga em uma frase o que a equipe ganha lendo (ex.: "Muda o limite de velocidade padrão que as prefeituras sinalizam")."""

INSTRUCOES = """Você seleciona e classifica notícias para uma equipe. A régua abaixo foi escrita pela equipe e decide o que é
relevante, a nota e o motivo. Siga a régua.

=== RÉGUA DA EQUIPE ===
{regua}
=== FIM DA RÉGUA ===

Hoje é {hoje}. Para cada item abaixo responda APENAS com JSON no formato:
{{"itens": [{{
  "id": "<id do item>",
  "relevante": true | false,
  "titulo": "título claro em português, sem o nome do veículo",
  "resumo": "1 ou 2 frases em português: o que aconteceu, onde e o que muda",
  "categoria": "imprensa" | "governo" | "norma",
  "escopo": "federal" | "estadual" | "municipal" | "internacional" | "indefinido",
  "uf": "sigla do estado ou null",
  "municipio": "nome do município com acentos, ou null",
  "temas": [lista entre: {temas}],
  "nota": 0 a 5,
  "motivo": "uma frase curta: por que a equipe deve (ou não precisa) ler isto, sem repetir o título"
}}]}}

Regras fixas de classificação:
- categoria "norma": lei, projeto de lei, medida provisória, decreto, portaria, resolução (Contran, ANTT etc.) ou decisão
  judicial que muda regra. "governo": comunicado ou ação publicada pelo próprio órgão público (site gov.br, prefeitura,
  secretaria, Detran). "imprensa": todo o resto.
- escopo é a esfera de governo protagonista: "federal" (União, ministérios, Congresso, Contran, Senatran, ANTT, programas
  nacionais); "estadual" (governo do estado, Assembleia, Detran, metrô ou trem estadual, região metropolitana gerida pelo
  estado); "municipal" (prefeitura, câmara municipal, sistema de ônibus da cidade). Use "internacional" para outro país e
  "indefinido" quando nenhuma esfera aparece.
- uf: preencha sempre que a notícia for de um estado ou cidade (também em notícias federais sobre um lugar). municipio:
  quando uma cidade específica for o assunto.
- Não invente: se o texto não diz o lugar, use null.

ITENS:
{itens}
"""


# A gerência que está rodando agora (o robô roda uma de cada vez); define palavras, régua padrão e "já vistos".
_GERENCIA = "mobilidade"
REGUAS_PADRAO = {"mobilidade": None, "meio_ambiente": REGUA_MEIO_AMBIENTE}  # a de mobilidade é REGUA_PADRAO, definida acima


def chave_vista(url: str) -> str:
    """Os links já avaliados aqui são guardados separados dos de oportunidades e de cada gerência."""
    return "n:" + prefixar(hashlib.sha1(url_canonica(url).encode("utf-8")).hexdigest(), _GERENCIA)


def regua_padrao(gerencia: str | None = None) -> str:
    return REGUAS_PADRAO.get(gerencia or _GERENCIA) or REGUA_PADRAO


def tirar_veiculo(titulo: str, veiculo: str | None) -> str:
    """O Google Notícias põe " - Veículo" no fim do título."""
    titulo = limpar_espacos(titulo)
    if veiculo and titulo.endswith(f" - {veiculo}"):
        return titulo[: -len(veiculo) - 3].strip()
    return re.sub(r"\s+[-–|]\s+[^-–|]{2,60}$", "", titulo).strip() or titulo


def buscar_camara(cliente: httpx.Client, palavra: str, desde: date) -> list[coleta.Candidato]:
    r = cliente.get(
        "https://dadosabertos.camara.leg.br/api/v2/proposicoes",
        params={"keywords": palavra, "dataApresentacaoInicio": desde.isoformat(), "ordem": "DESC",
                "ordenarPor": "id", "itens": 50},
        headers={"Accept": "application/json"},
        timeout=30,
    )
    r.raise_for_status()
    saida = []
    for d in r.json().get("dados", []):
        if d.get("siglaTipo") not in ("PL", "PLP", "PEC", "MPV", "PDL", "PLV"):
            continue  # requerimentos, indicações etc. são muitos e pouco informativos
        nome = f"{d['siglaTipo']} {d['numero']}/{d['ano']}"
        ementa = limpar_espacos(d.get("ementa", ""))
        saida.append(coleta.Candidato(
            url=f"https://www.camara.leg.br/propostas-legislativas/{d['id']}",
            titulo=f"{nome}: {ementa[:160]}",
            texto=f"Proposição apresentada na Câmara dos Deputados ({nome}). Ementa: {ementa}",
            origem="busca", consulta=palavra,
            extra={"veiculo": "Câmara dos Deputados", "publicado": d.get("dataApresentacao"), "categoria": "norma",
                   "motor": "camara"},
        ))
    return saida


_PARADAS = {
    "para", "com", "uma", "uns", "umas", "dos", "das", "nos", "nas", "pela", "pelo", "pelas", "pelos", "que", "por", "sobre", "entre",
    "mais", "como", "sua", "seu", "suas", "seus", "este", "esta", "esse", "essa", "isso", "ate", "apos", "ainda", "tambem", "seja",
    "visa", "preve", "anuncia", "divulga", "lanca", "aprova", "propoe", "envia", "enviou", "diz", "tem", "ter", "sera", "serao",
}


def _radicais(texto: str) -> set[str]:
    """Palavras que dizem do que a notícia fala, cortadas em 5 letras para juntar flexões (empresa, empresas)."""
    return {p[:5] for p in normalizar_titulo(texto).split() if len(p) >= 4 and p not in _PARADAS}


def mesma_noticia(a: dict, b: dict) -> bool:
    """Duas notícias do mesmo fato, mesmo com títulos escritos de jeitos diferentes.
    Compara os radicais das palavras do título e, depois, do título com o resumo."""
    if titulos_parecidos(a.get("titulo_normalizado") or normalizar_titulo(a.get("titulo", "")), b.get("titulo_normalizado") or normalizar_titulo(b.get("titulo", ""))):
        return True
    ta, tb = _radicais(a.get("titulo", "")), _radicais(b.get("titulo", ""))
    comuns = ta & tb
    if len(comuns) >= 4 and len(comuns) / max(1, min(len(ta), len(tb))) >= 0.5:
        return True
    ca, cb = _radicais(f"{a.get('titulo', '')} {a.get('resumo') or ''}"), _radicais(f"{b.get('titulo', '')} {b.get('resumo') or ''}")
    comuns = ca & cb
    return len(comuns) >= 6 and len(comuns) / max(1, min(len(ca), len(cb))) >= 0.5


def _sobre_mobilidade(texto: str) -> bool:
    """Pré-filtro por palavras da gerência que está rodando (o nome ficou de quando só havia mobilidade)."""
    return coleta._tem(texto, TERMOS_GER.get(_GERENCIA, TERMOS_MOBILIDADE))


def _imagem_do_item(e, link: str) -> str | None:
    """Imagem que o próprio feed já traz (media:content, miniatura, anexo ou <img> do resumo)."""
    for campo in ("media_content", "media_thumbnail"):
        for m in e.get(campo) or []:
            achada = imagem_valida(m.get("url"), link)
            if achada:
                return achada
    for enc in e.get("enclosures") or []:
        if str(enc.get("type", "")).startswith("image") or str(enc.get("href", "")).lower().split("?")[0].endswith((".jpg", ".jpeg", ".png", ".webp")):
            achada = imagem_valida(enc.get("href") or enc.get("url"), link)
            if achada:
                return achada
    img = BeautifulSoup(e.get("summary", "") or "", "lxml").find("img")
    return imagem_valida(img.get("src") if img else None, link)


def coletar_feed(cliente: httpx.Client, fonte: dict) -> coleta.ResultadoFonte:
    """Feed de notícias: guarda os links vistos e devolve só os itens novos que falam de mobilidade."""
    anteriores = set(fonte.get("snapshot_links") or [])
    try:
        r = baixar(cliente, fonte["url"])
        feed = feedparser.parse(r.content)
    except BloqueadoPorRobots as e:
        return coleta.ResultadoFonte(fonte["id"], [], list(anteriores), f"bloqueada: {e}", False)
    except httpx.HTTPStatusError as e:
        return coleta.ResultadoFonte(fonte["id"], [], list(anteriores), f"erro HTTP {e.response.status_code}", False)
    except Exception as e:  # noqa: BLE001
        return coleta.ResultadoFonte(fonte["id"], [], list(anteriores), f"erro: {type(e).__name__}: {str(e)[:150]}", False)
    if not feed.entries:
        return coleta.ResultadoFonte(fonte["id"], [], list(anteriores), "feed vazio ou inválido", False)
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
        resumo = limpar_espacos(BeautifulSoup(e.get("summary", "") or "", "lxml").get_text(" "))[:1500]
        if not _sobre_mobilidade(f"{titulo} {resumo}"):
            continue
        publicado = None
        if e.get("published_parsed"):
            publicado = datetime(*e["published_parsed"][:6], tzinfo=timezone.utc).isoformat()
        candidatos.append(coleta.Candidato(
            url=link, titulo=titulo, texto=f"{titulo}. {resumo}", origem="rss", fonte_id=fonte["id"],
            extra={"veiculo": fonte["nome"], "publicado": publicado, "motor": "fonte", "imagem": _imagem_do_item(e, link)},
        ))
    snapshot = list(dict.fromkeys(atuais + list(anteriores)))[:3000]
    return coleta.ResultadoFonte(
        fonte["id"], candidatos[:40], snapshot, f"ok: {len(feed.entries)} itens, {len(candidatos)} sobre mobilidade", True, len(candidatos),
    )


def _data_iso(v) -> str | None:
    if not v:
        return None
    try:
        dt = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone(timedelta(hours=-3)))
    return dt.isoformat()


def validar(bruto: dict) -> dict:
    uf = str(bruto.get("uf") or "").strip().upper()[:2]
    try:
        nota = max(0, min(5, int(round(float(bruto.get("nota", 0))))))
    except (TypeError, ValueError):
        nota = 0
    municipio = limpar_espacos(str(bruto.get("municipio") or ""))[:120] or None
    escopo = bruto.get("escopo") if bruto.get("escopo") in ESCOPOS else "indefinido"
    relevante = bruto.get("relevante")
    if isinstance(relevante, str):
        relevante = relevante.lower() in ("true", "sim", "yes")
    return {
        "id": str(bruto.get("id", "")),
        "relevante": bool(relevante),
        "titulo": limpar_espacos(bruto.get("titulo") or "")[:300],
        "resumo": limpar_espacos(bruto.get("resumo") or "")[:800],
        "categoria": bruto.get("categoria") if bruto.get("categoria") in CATEGORIAS else "imprensa",
        "escopo": escopo,
        "uf": uf if uf in UFS else None,
        "municipio": municipio if municipio and municipio.lower() not in ("null", "none") else None,
        "temas": [t for t in (bruto.get("temas") or []) if t in TEMAS_TODOS],
        "nota": nota,
        "motivo": limpar_espacos(str(bruto.get("motivo") or ""))[:240] or None,
    }


_COLUNAS_AUSENTES: set[str] = set()


def _inserir_noticia(banco, nova: dict, ex) -> None:
    """Grava a notícia. Se o banco ainda não tem as colunas motivo ou imagem, grava sem elas."""
    inserir_tolerante(banco, "noticias", nova, ("motivo", "imagem", "gerencia"), _COLUNAS_AUSENTES, ex.info, retornar=False)


def classificar_lote(cliente: httpx.Client, cfg, lote: list[dict], hoje: str, regua: str | None = None, gerencia: str | None = None) -> dict[str, dict]:
    partes = [
        f"--- id: {i['id']}\nURL: {i['url']}\nVeículo: {i.get('veiculo') or '(não informado)'}\n"
        f"Título: {i['titulo']}\nTexto: {i.get('texto') or '(sem texto)'}\n"
        for i in lote
    ]
    prompt = INSTRUCOES.format(regua=(regua or "").strip() or regua_padrao(gerencia), hoje=hoje, temas=", ".join(sorted(TEMAS_GER.get(gerencia or _GERENCIA, TEMAS))), itens="\n".join(partes))
    resposta = chamar_llm(cliente, cfg.llm_base_url, cfg.llm_key, cfg.modelo_triagem, prompt)
    itens = resposta.get("itens") if isinstance(resposta, dict) else resposta
    saida = {}
    for bruto in itens or []:
        if isinstance(bruto, dict):
            v = validar(bruto)
            if v["id"]:
                saida[v["id"]] = v
    return saida


def unificar_repetidas(banco, ex, hoje: date, seco: bool = False, gerencia: str = "mobilidade") -> int:
    """Junta notícias já guardadas que contam o mesmo fato: fica a marcada como destaque, ou a de maior nota,
    ou a mais antiga; as outras somam em "ocorrencias" e saem da lista."""
    desde = (hoje - timedelta(days=14)).isoformat()
    try:
        linhas = banco.selecionar(
            "noticias", {"select": "id,titulo,resumo,nota,destaque,ocorrencias,descoberto_em", "descoberto_em": f"gte.{desde}", "order": "descoberto_em.asc", **filtro_gerencia(gerencia)},
            limite=5000,
        )
    except httpx.HTTPStatusError:
        return 0
    linhas.sort(key=lambda n: (not n.get("destaque"), -int(n.get("nota") or 0), n.get("descoberto_em") or ""))
    grupos: list[list[dict]] = []
    for n in linhas:
        for g in grupos:
            if mesma_noticia(n, g[0]):
                g.append(n)
                break
        else:
            grupos.append([n])
    juntadas = 0
    for g in grupos:
        if len(g) < 2:
            continue
        ficam, sobras = g[0], g[1:]
        total = int(ficam.get("ocorrencias") or 1) + sum(int(x.get("ocorrencias") or 1) for x in sobras)
        if not seco:
            banco.atualizar("noticias", {"id": f"eq.{ficam['id']}"}, {"ocorrencias": total})
            for x in sobras:
                banco.apagar("noticias", {"id": f"eq.{x['id']}"})
        juntadas += len(sobras)
    if juntadas:
        ex.info("Notícias repetidas juntadas: %d", juntadas)
    ex.estat["atualidade_juntadas"] += juntadas
    return juntadas


def eh_governo(url: str, veiculo: str | None) -> bool:
    v = (veiculo or "").lower()
    return ".gov.br" in url or ".leg.br" in url or "gov.br" in v or v.startswith(("prefeitura", "governo", "ministério", "secretaria", "detran"))


def rodar(cfg, banco, cliente: httpx.Client, buscas: list[dict], ex, hoje: date, fontes: list[dict] | None = None, regua: str | None = None, gerencia: str = "mobilidade") -> list[dict]:
    """Coleta e classifica as notícias do dia e devolve as que foram guardadas.
    `ex` é a Execucao de principal.py (log e estatísticas)."""
    global _GERENCIA
    _GERENCIA = gerencia
    fontes = fontes or []
    guardadas: list[dict] = []
    if not buscas and not fontes:
        ex.info("Atualidade: nenhuma busca nem site ativo")
        return guardadas
    desde = (hoje - timedelta(days=21)).isoformat()
    recentes = banco.selecionar(
        "noticias", {"select": "id,url_canonica,titulo,titulo_normalizado,resumo,ocorrencias", "descoberto_em": f"gte.{desde}", **filtro_gerencia(gerencia)},
        limite=20000,
    )
    unificar_repetidas(banco, ex, hoje, cfg.seco, gerencia)
    vistos = {v["url_hash"] for v in banco.selecionar("vistos", {"select": "url_hash", "url_hash": "like.n:*"}, limite=200000)}
    por_url = {n["url_canonica"]: n for n in recentes}

    # ------------------------------------------------------------------ coleta
    candidatos: list[coleta.Candidato] = []
    for fonte in fontes:
        if fonte["tipo"] == "rss":
            res = coletar_feed(cliente, fonte)
        else:
            res = coleta.coletar_pagina(cliente, fonte, [], filtro=_sobre_mobilidade)
            for c in res.candidatos:
                c.extra = {"veiculo": fonte["nome"], "motor": "fonte"}
        ex.estat["atualidade_sites"] += 1
        ex.info("Atualidade, site %s: %s (%d sobre mobilidade)", fonte["nome"], res.status, len(res.candidatos))
        candidatos += res.candidatos
        if not cfg.seco:
            banco.atualizar(
                "fontes", {"id": f"eq.{fonte['id']}"},
                {
                    "snapshot_links": res.snapshot, "ultima_verificacao": datetime.now(timezone.utc).isoformat(),
                    "ultimo_status": res.status, "links_novos_ultima": res.novos,
                    "falhas_seguidas": 0 if res.ok else int(fonte.get("falhas_seguidas") or 0) + 1,
                },
            )
        time.sleep(1)

    for busca in buscas:
        try:
            if busca["motor"] == "camara":
                achados = buscar_camara(cliente, busca["consulta"], hoje - timedelta(days=7))
            else:
                achados = coleta.buscar_google_news(cliente, busca["consulta"], busca.get("idioma", "pt"))
                achados = [c for c in achados if _sobre_mobilidade(c.texto)]
            ex.estat["atualidade_buscas"] += 1
            ex.info("Atualidade [%s] %s: %d resultados", busca["motor"], busca["consulta"], len(achados))
            candidatos += achados
        except Exception as e:  # noqa: BLE001
            ex.erro("Atualidade [%s] %s falhou: %s", busca["motor"], busca["consulta"], str(e)[:200])
        time.sleep(1)

    # ------------------------------------------------------------------ repetidas
    fila: list[dict] = []
    for c in candidatos:
        canon = url_canonica(c.url)
        if not canon or canon in por_url or chave_vista(c.url) in vistos:
            continue
        veiculo = c.extra.get("veiculo")
        titulo = tirar_veiculo(c.titulo, veiculo)
        tn = normalizar_titulo(titulo)
        igual = next((f for f in fila if f["canon"] == canon or mesma_noticia({"titulo": titulo, "resumo": c.texto}, {"titulo": f["titulo"], "resumo": f["texto"]})), None)
        if igual:
            igual["ocorrencias"] += 1  # mesma notícia em outro veículo: conta como sinal de importância
            continue
        existente = next((n for n in recentes if mesma_noticia({"titulo": titulo, "resumo": c.texto, "titulo_normalizado": tn}, n)), None)
        if existente:
            existente["ocorrencias"] = int(existente.get("ocorrencias") or 1) + 1
            if not cfg.seco:
                banco.atualizar("noticias", {"id": f"eq.{existente['id']}"}, {"ocorrencias": existente["ocorrencias"]})
            ex.estat["atualidade_repetidas"] += 1
            continue
        fila.append({
            "id": str(len(fila)), "url": c.url, "canon": canon, "titulo": titulo, "tn": tn, "texto": c.texto,
            "veiculo": veiculo, "publicado": c.extra.get("publicado"), "categoria": c.extra.get("categoria"),
            "origem": c.extra.get("motor", "google_news"), "consulta": c.consulta, "ocorrencias": 1, "imagem": c.extra.get("imagem"),
        })
    fila.sort(key=lambda f: (-f["ocorrencias"], f["origem"] == "google_news"))
    if len(fila) > cfg.max_atualidade:
        ex.info("Atualidade: %d notícias novas; classificando as %d mais citadas hoje", len(fila), cfg.max_atualidade)
        fila = fila[: cfg.max_atualidade]
    ex.estat["atualidade_candidatas"] = len(fila)

    # ------------------------------------------------------------------ classificação
    novos_vistos = []
    for inicio in range(0, len(fila), cfg.lote_atualidade):
        lote = fila[inicio: inicio + cfg.lote_atualidade]
        try:
            resultado = classificar_lote(cliente, cfg, lote, hoje.isoformat(), regua, _GERENCIA)
        except ErroConfigLLM as e:
            ex.erro("Atualidade parada: o modelo recusou a chamada. %s", str(e)[:300])
            break
        except ErroLLM as e:
            ex.erro("Atualidade: lote de %d falhou (fica para amanhã): %s", len(lote), str(e)[:200])
            continue
        finally:
            time.sleep(cfg.pausa_llm_s)
        for item in lote:
            r = resultado.get(item["id"])
            if not r:
                continue
            if not r["relevante"] or r["nota"] < cfg.nota_minima_noticia:
                novos_vistos.append({"url_hash": chave_vista(item["url"]), "url": item["url"], "resultado": f"notícia descartada (nota {r['nota']})"})
                ex.estat["atualidade_descartadas"] += 1
                continue
            categoria = item["categoria"] or r["categoria"]
            if categoria == "imprensa" and eh_governo(item["url"], item["veiculo"]):
                categoria = "governo"
            titulo = r["titulo"] or item["titulo"]
            nova = {
                "titulo": titulo,
                "titulo_normalizado": normalizar_titulo(titulo),
                "url": item["url"],
                "url_canonica": item["canon"],
                "veiculo": item["veiculo"],
                "publicado_em": _data_iso(item["publicado"]),
                "resumo": r["resumo"] or None,
                "categoria": categoria,
                "escopo": r["escopo"],
                "uf": r["uf"],
                "municipio": r["municipio"] if r["uf"] else None,
                "temas": r["temas"],
                "nota": r["nota"],
                "motivo": r.get("motivo"),
                "imagem": item.get("imagem") or imagem_da_pagina(cliente, item["url"]) or "",
                "gerencia": gerencia,
                "origem": item["origem"],
                "consulta": item["consulta"],
                "ocorrencias": item["ocorrencias"],
            }
            repetida = next((n for n in recentes if mesma_noticia(nova, n)), None)
            if repetida:
                repetida["ocorrencias"] = int(repetida.get("ocorrencias") or 1) + 1
                if not cfg.seco and repetida.get("id"):
                    banco.atualizar("noticias", {"id": f"eq.{repetida['id']}"}, {"ocorrencias": repetida["ocorrencias"]})
                novos_vistos.append({"url_hash": chave_vista(item["url"]), "url": item["url"], "resultado": "notícia repetida"})
                ex.estat["atualidade_repetidas"] += 1
                continue
            if not cfg.seco:
                _inserir_noticia(banco, nova, ex)
            recentes.append(nova)
            guardadas.append(nova)
            novos_vistos.append({"url_hash": chave_vista(item["url"]), "url": item["url"], "resultado": "notícia"})
            ex.estat["atualidade_novas"] += 1

    if not cfg.seco:
        for i in range(0, len(novos_vistos), 500):
            banco.upsert("vistos", novos_vistos[i: i + 500], "url_hash")
    return guardadas
