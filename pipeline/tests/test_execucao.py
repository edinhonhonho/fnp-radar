"""Execução completa contra um banco falso e uma internet simulada."""
import json
from datetime import date

import httpx

from radar.config import Config
from radar.principal import rodar


class BancoFalso:
    def __init__(self, tabelas):
        self.t = tabelas
        self.proximo_id = 1000

    def selecionar(self, tabela, params=None, limite=10000):
        linhas = list(self.t.get(tabela, []))
        params = params or {}
        if params.get("ativo") == "is.true":
            linhas = [l for l in linhas if l.get("ativo", True)]
        if params.get("id", "").startswith("eq."):
            linhas = [l for l in linhas if str(l["id"]) == params["id"][3:]]
        return [dict(l) for l in linhas]

    def inserir(self, tabela, linhas, retornar=True):
        linhas = linhas if isinstance(linhas, list) else [linhas]
        saida = []
        for l in linhas:
            self.proximo_id += 1
            nova = {"id": self.proximo_id, **l}
            self.t.setdefault(tabela, []).append(nova)
            saida.append(nova)
        return saida

    def upsert(self, tabela, linhas, conflito):
        existentes = {l[conflito]: l for l in self.t.setdefault(tabela, [])}
        for l in linhas:
            if l[conflito] in existentes:
                existentes[l[conflito]].update(l)
            else:
                self.t[tabela].append(dict(l))

    def atualizar(self, tabela, filtro, valores):
        for l in self.t.get(tabela, []):
            ok = True
            for campo, cond in filtro.items():
                op, val = cond.split(".", 1)
                atual = l.get(campo)
                if op == "eq" and str(atual) != val:
                    ok = False
                if op == "lt" and not (atual and str(atual) < val):
                    ok = False
            if ok:
                l.update(valores)


PAGINA_FONTE_V1 = """<html><body>
<a href="/sobre">Sobre nós</a>
<article><h3>Road safety grants 2027 call for proposals</h3><a href="/call-2027">Saiba mais</a></article>
</body></html>"""
PAGINA_FONTE_V2 = PAGINA_FONTE_V1 + """
<a href="/news/new-cities-initiative">Foundation announces new cities initiative for safer streets</a>
<a href="/news/annual-gala">Annual gala dinner with cities partners: photos of the evening</a>
"""

PAGINAS = {
    "https://fundo.org/call-2027": "<html><head><title>Call 2027</title></head><body><p>"
    + "The Fund invites cities in Latin America including Brazil to apply for road safety grants up to USD 500,000. "
    * 5 + "</p></body></html>",
    "https://fundo.org/news/new-cities-initiative": "<html><head><title>New initiative</title></head><body><p>"
    + "The foundation will invest in 10 new cities in Brazil and Mexico to make streets safer. " * 5 + "</p></body></html>",
    "https://outro.org/edital-onibus": "<html><head><title>Edital ônibus</title></head><body><p>"
    + "Edital para prefeituras brasileiras melhorarem o transporte coletivo por ônibus, prazo 10/03/2027. " * 5
    + "</p></body></html>",
}

RESPOSTAS_LLM = {
    "call-2027": {"tipo": "edital", "titulo": "UN Road Safety grants 2027", "financiador": "Fundo X", "nota": 5,
                  "prazo": "2027-02-18", "valor_max": 500000, "moeda": "USD", "elegiveis": ["prefeituras"],
                  "temas": ["seguranca_viaria"], "abrangencia": "america_latina", "resumo": "r", "justificativa": "j"},
    "new-cities-initiative": {"tipo": "sinal", "titulo": "Nova iniciativa de cidades", "financiador": "Fundo X",
                              "nota": 4, "temas": ["seguranca_viaria"], "resumo": "r", "justificativa": "j"},
    "edital-onibus": {"tipo": "edital", "titulo": "Edital de transporte coletivo por ônibus", "financiador": "Ministério",
                      "nota": 4, "prazo": "2027-03-10", "resumo": "r", "justificativa": "j"},
    "copia-call": {"tipo": "edital", "titulo": "UN Road Safety grants 2027 (cópia)", "financiador": "Fundo X", "nota": 5,
                   "resumo": "r", "justificativa": "j"},
}


def internet(chamadas):
    def responder(req: httpx.Request) -> httpx.Response:
        url = str(req.url)
        chamadas.append(url)
        if url.startswith("https://fundo.org/") and url.rstrip("/") == "https://fundo.org":
            return httpx.Response(200, text=PAGINA_FONTE_V2 if chamadas.count("V2") else PAGINA_FONTE_V1)
        if "generativelanguage.googleapis.com/v1beta/models" in url:
            return httpx.Response(200, json={"candidates": [{"groundingMetadata": {"groundingChunks": [
                {"web": {"uri": "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", "title": "outro.org"}},
            ]}}]})
        if "grounding-api-redirect/abc" in url:
            return httpx.Response(302, headers={"location": "https://outro.org/edital-onibus?utm_source=g"})
        if url.endswith("/chat/completions"):
            prompt = json.loads(req.content)["messages"][0]["content"]
            itens = []
            for bloco in prompt.split("--- id: ")[1:]:
                item_id = bloco.split("\n", 1)[0].strip()
                url_item = bloco.split("URL: ", 1)[1].split("\n", 1)[0]
                chave = next((k for k in RESPOSTAS_LLM if k in url_item), None)
                itens.append({"id": item_id, **(RESPOSTAS_LLM.get(chave) or {"tipo": "nenhum", "nota": 0})})
            return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"itens": itens})}}]})
        base = url.split("?")[0]
        if base in PAGINAS:
            return httpx.Response(200, text=PAGINAS[base], headers={"content-type": "text/html"})
        return httpx.Response(404)
    return responder


def config():
    cfg = Config()
    cfg.supabase_url, cfg.supabase_key, cfg.gemini_key, cfg.llm_key = "https://x.supabase.co", "k", "g", "g"
    cfg.llm_base_url = "https://generativelanguage.googleapis.com/v1beta/openai"
    return cfg


def test_execucao_completa_linha_de_base_novidades_e_duplicados():
    banco = BancoFalso({
        "perfil": [{"id": 1, "texto": "perfil", "nota_minima_resumo": 4, "palavras_extras": []}],
        "fontes": [{"id": 1, "nome": "Fundo X", "url": "https://fundo.org/", "tipo": "pagina", "financiador": "Fundo X",
                    "snapshot_links": [], "ativo": True}],
        "buscas": [{"id": 1, "consulta": "edital ônibus", "motor": "gemini", "idioma": "pt", "ativo": True}],
        "oportunidades": [], "vistos": [], "execucoes": [],
    })
    chamadas = []
    with httpx.Client(transport=httpx.MockTransport(internet(chamadas))) as cliente:
        r1 = rodar(config(), banco, cliente, hoje=date(2026, 12, 3))

    assert r1["status"] == "ok", banco.t["execucoes"]
    titulos = {o["titulo"] for o in banco.t["oportunidades"]}
    # 1ª vez: só links com tema E oportunidade viram candidatos (o "Sobre nós" não)
    assert titulos == {"UN Road Safety grants 2027", "Edital de transporte coletivo por ônibus"}
    onibus = next(o for o in banco.t["oportunidades"] if "ônibus" in o["titulo"])
    assert onibus["url_canonica"] == "https://outro.org/edital-onibus"  # redirecionamento resolvido, utm removido
    assert banco.t["fontes"][0]["snapshot_links"]
    assert banco.t["execucoes"][0]["status"] == "ok"

    # 2ª execução: página ganhou dois links novos; só o relevante vira oportunidade
    chamadas.append("V2")
    with httpx.Client(transport=httpx.MockTransport(internet(chamadas))) as cliente:
        r2 = rodar(config(), banco, cliente, hoje=date(2026, 12, 4))
    assert r2["status"] == "ok"
    titulos = {o["titulo"] for o in banco.t["oportunidades"]}
    assert "Nova iniciativa de cidades" in titulos
    assert len(banco.t["oportunidades"]) == 3  # busca repetiu o edital de ônibus: não duplicou
    assert any(v["resultado"].startswith("descartado") for v in banco.t["vistos"])  # o jantar de gala


def test_modo_seco_nao_grava():
    banco = BancoFalso({
        "perfil": [], "fontes": [{"id": 1, "nome": "F", "url": "https://fundo.org/", "tipo": "pagina", "snapshot_links": [], "ativo": True}],
        "buscas": [], "oportunidades": [], "vistos": [], "execucoes": [],
    })
    cfg = config()
    cfg.seco = True
    with httpx.Client(transport=httpx.MockTransport(internet([]))) as cliente:
        r = rodar(cfg, banco, cliente, hoje=date(2026, 12, 3))
    assert r["novas"] and not banco.t["oportunidades"] and not banco.t["execucoes"]
    assert banco.t["fontes"][0]["snapshot_links"] == []


def test_fonte_quebrada_nao_derruba_execucao():
    banco = BancoFalso({
        "perfil": [], "fontes": [
            {"id": 1, "nome": "Quebrada", "url": "https://sumiu.org/", "tipo": "pagina", "snapshot_links": [], "ativo": True},
            {"id": 2, "nome": "Robots", "url": "https://bloqueado.org/", "tipo": "pagina", "snapshot_links": [], "ativo": True},
        ],
        "buscas": [], "oportunidades": [], "vistos": [], "execucoes": [],
    })
    with httpx.Client(transport=httpx.MockTransport(internet([]))) as cliente:
        r = rodar(config(), banco, cliente, hoje=date(2026, 12, 3))
    assert r["status"] == "ok"
    st = {f["nome"]: f for f in banco.t["fontes"]}
    assert st["Quebrada"]["ultimo_status"].startswith("erro HTTP 404") and st["Quebrada"]["falhas_seguidas"] == 1
    assert st["Robots"]["ultimo_status"].startswith("bloqueada")


def test_busca_gemini_sem_cota_cai_para_google_noticias():
    rss = """<?xml version="1.0"?><rss><channel><item><title>Edital de mobilidade urbana abre inscrições</title>
    <link>https://noticias.org/edital-mobilidade</link><description>Chamada pública para ônibus</description></item></channel></rss>"""
    banco = BancoFalso({
        "perfil": [], "fontes": [], "oportunidades": [], "vistos": [], "execucoes": [],
        "buscas": [{"id": 1, "consulta": "edital mobilidade", "motor": "gemini", "idioma": "pt", "ativo": True},
                   {"id": 2, "consulta": "prêmio mobilidade", "motor": "gemini", "idioma": "pt", "ativo": True}],
    })
    chamadas = []
    base = internet(chamadas)

    def responder(req):
        url = str(req.url)
        if "models/" in url and "generateContent" in url:
            chamadas.append(url)
            return httpx.Response(400, json={"error": {"message": "grounding not available on free tier"}})
        if "news.google.com" in url:
            chamadas.append(url)
            return httpx.Response(200, text=rss, headers={"content-type": "application/rss+xml"})
        return base(req)

    with httpx.Client(transport=httpx.MockTransport(responder)) as cliente:
        rodar(config(), banco, cliente, hoje=date(2026, 12, 3))
    assert sum("generateContent" in c for c in chamadas) == 1  # desiste do Gemini após a primeira recusa
    assert sum("news.google.com" in c for c in chamadas) == 2
    assert not any("falhou" in str(e) for e in banco.t["execucoes"][0].get("log", "").splitlines() if "Busca" in e)
