"""Execução completa contra um banco falso e uma internet simulada."""
import json
from collections import defaultdict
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
        for campo, cond in params.items():
            if cond == "is.true":
                linhas = [l for l in linhas if l.get(campo, True)]
            if "->>" in campo:
                col, chave = campo.split("->>")
                if cond == "is.null":
                    linhas = [l for l in linhas if (l.get(col) or {}).get(chave) is None]
                elif cond.startswith("eq."):
                    linhas = [l for l in linhas if str((l.get(col) or {}).get(chave)) == cond[3:]]
            elif cond.startswith("gte.") and campo in ("descoberto_em", "iniciado_em"):
                linhas = [l for l in linhas if str(l.get(campo) or "9") >= cond[4:]]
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

    def apagar(self, tabela, filtro):
        for k, v in filtro.items():
            self.t[tabela] = [l for l in self.t.get(tabela, []) if str(l.get(k)) != v.replace('eq.', '')]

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


def test_atualidade_classifica_junta_repetidas_e_separa_de_oportunidades():
    rss = """<?xml version="1.0"?><rss><channel>
    <item><title>Recife amplia faixas exclusivas de ônibus - Jornal A</title><link>https://news.google.com/a1</link>
      <source url="https://a.com">Jornal A</source><pubDate>Wed, 02 Dec 2026 12:00:00 GMT</pubDate><description>Prefeitura do Recife</description></item>
    <item><title>Recife amplia faixas exclusivas de ônibus no centro - Jornal B</title><link>https://news.google.com/b1</link>
      <source url="https://b.com">Jornal B</source><description>Prefeitura do Recife</description></item>
    <item><title>Carro de luxo é lançado no salão - Jornal C</title><link>https://news.google.com/c1</link>
      <source url="https://c.com">Jornal C</source><description>Montadora apresenta modelo</description></item>
    <item><title>Motociclista morre em acidente na BR - Jornal D</title><link>https://news.google.com/d1</link>
      <source url="https://d.com">Jornal D</source><description>Acidente de trânsito</description></item>
    </channel></rss>"""
    camara = {"dados": [
        {"id": 77, "siglaTipo": "PL", "numero": 10, "ano": 2026, "ementa": "Altera o Código de Trânsito Brasileiro.", "dataApresentacao": "2026-12-01T10:00"},
        {"id": 78, "siglaTipo": "REQ", "numero": 11, "ano": 2026, "ementa": "Requer informações.", "dataApresentacao": "2026-12-01T10:00"},
    ]}
    respostas = {
        "news.google.com/a1": {"relevante": True, "titulo": "Recife amplia faixas de ônibus", "categoria": "imprensa", "escopo": "municipal",
                               "uf": "pe", "municipio": "Recife", "temas": ["transporte_coletivo"], "nota": 3, "resumo": "r"},
        "news.google.com/d1": {"relevante": False, "nota": 0},
        "propostas-legislativas/77": {"relevante": True, "titulo": "PL muda o CTB", "categoria": "norma", "escopo": "federal",
                                      "uf": None, "temas": ["seguranca_viaria"], "nota": 4, "resumo": "r"},
    }
    banco = BancoFalso({
        "perfil": [], "fontes": [], "oportunidades": [], "vistos": [], "execucoes": [], "noticias": [],
        "buscas": [
            {"id": 1, "consulta": "mobilidade urbana", "motor": "google_news", "idioma": "pt", "ativo": True, "secao": "atualidade"},
            {"id": 2, "consulta": "trânsito", "motor": "camara", "idioma": "pt", "ativo": True, "secao": "atualidade"},
        ],
    })
    chamadas = []

    def responder(req):
        url = str(req.url)
        chamadas.append(url)
        if "news.google.com/rss" in url:
            return httpx.Response(200, text=rss, headers={"content-type": "application/rss+xml"})
        if "dadosabertos.camara.leg.br" in url:
            return httpx.Response(200, json=camara)
        if url.endswith("/chat/completions"):
            prompt = json.loads(req.content)["messages"][0]["content"]
            assert "FNP" in prompt  # é o prompt da Atualidade, não o de oportunidades
            itens = []
            for bloco in prompt.split("--- id: ")[1:]:
                item_id = bloco.split("\n", 1)[0].strip()
                url_item = bloco.split("URL: ", 1)[1].split("\n", 1)[0]
                chave = next((k for k in respostas if k in url_item), None)
                itens.append({"id": item_id, **(respostas.get(chave) or {"relevante": False, "nota": 0})})
            return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"itens": itens})}}]})
        return httpx.Response(404)

    with httpx.Client(transport=httpx.MockTransport(responder)) as cliente:
        r = rodar(config(), banco, cliente, hoje=date(2026, 12, 3))
    assert r["status"] == "ok", banco.t["execucoes"][0]["log"]
    assert not banco.t["oportunidades"]  # buscas de Atualidade não viram oportunidades
    noticias = {n["titulo"]: n for n in banco.t["noticias"]}
    assert set(noticias) == {"Recife amplia faixas de ônibus", "PL muda o CTB"}
    recife = noticias["Recife amplia faixas de ônibus"]
    assert recife["uf"] == "PE" and recife["municipio"] == "Recife" and recife["escopo"] == "municipal"
    assert recife["ocorrencias"] == 2 and recife["veiculo"] == "Jornal A"  # mesma notícia em dois jornais
    assert recife["publicado_em"].startswith("2026-12-02")
    assert noticias["PL muda o CTB"]["categoria"] == "norma"
    assert not any("Carro de luxo" in c for c in chamadas)  # pré-filtro tirou o que não é mobilidade
    assert any(v["url_hash"].startswith("n:") and "descartada" in v["resultado"] for v in banco.t["vistos"])

    # 2ª execução: nada é classificado de novo
    antes = len([c for c in chamadas if c.endswith("/chat/completions")])
    with httpx.Client(transport=httpx.MockTransport(responder)) as cliente:
        rodar(config(), banco, cliente, hoje=date(2026, 12, 4))
    assert len([c for c in chamadas if c.endswith("/chat/completions")]) == antes
    assert len(banco.t["noticias"]) == 2


def test_sem_migracao_atualidade_fica_desligada():
    banco = BancoFalso({"perfil": [], "fontes": [], "oportunidades": [], "vistos": [], "execucoes": [],
                        "buscas": [{"id": 1, "consulta": "edital", "motor": "google_news", "idioma": "pt", "ativo": True}]})
    with httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(200, text="<rss></rss>"))) as cliente:
        r = rodar(config(), banco, cliente, hoje=date(2026, 12, 3))
    assert r["status"] == "ok"
    assert "Atualidade desligada" in banco.t["execucoes"][0]["log"]


def test_atualidade_le_sites_monitorados():
    feed = """<?xml version="1.0"?><rss><channel>
    <item><title>CAE aprova passe livre estudantil no transporte coletivo</title><link>https://senado.leg.br/n/1</link>
      <pubDate>Thu, 03 Dec 2026 15:00:00 GMT</pubDate><description>Projeto segue para o plenário</description></item>
    <item><title>Comissão debate cursinhos populares</title><link>https://senado.leg.br/n/2</link><description>Educação</description></item>
    </channel></rss>"""
    banco = BancoFalso({
        "perfil": [], "oportunidades": [], "vistos": [], "execucoes": [], "noticias": [], "buscas": [],
        "fontes": [
            {"id": 1, "nome": "Agência Senado", "url": "https://senado.leg.br/rss", "tipo": "rss", "secao": "atualidade", "snapshot_links": [], "ativo": True},
            {"id": 2, "nome": "Fundo X", "url": "https://fundo.org/", "tipo": "pagina", "secao": "oportunidades", "snapshot_links": [], "ativo": True},
        ],
    })
    prompts = []

    def responder(req):
        url = str(req.url)
        if url == "https://senado.leg.br/rss":
            return httpx.Response(200, text=feed, headers={"content-type": "application/rss+xml"})
        if url.endswith("/chat/completions"):
            prompt = json.loads(req.content)["messages"][0]["content"]
            prompts.append(prompt)
            if "FNP" not in prompt:
                return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"itens": []})}}]})
            ids = [b.split("\n", 1)[0].strip() for b in prompt.split("--- id: ")[1:]]
            itens = [{"id": i, "relevante": True, "titulo": "Passe livre estudantil avança no Senado", "categoria": "norma",
                      "escopo": "federal", "temas": ["transporte_coletivo"], "nota": 4, "resumo": "r"} for i in ids]
            return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"itens": itens})}}]})
        return httpx.Response(404)

    with httpx.Client(transport=httpx.MockTransport(responder)) as cliente:
        r = rodar(config(), banco, cliente, hoje=date(2026, 12, 4))
    assert r["status"] == "ok", banco.t["execucoes"][0]["log"]
    [n] = banco.t["noticias"]
    assert n["veiculo"] == "Agência Senado" and n["origem"] == "fonte" and n["categoria"] == "norma"
    assert not any("cursinhos" in p for p in prompts)  # o item fora do tema nem chega à IA
    senado = next(f for f in banco.t["fontes"] if f["id"] == 1)
    assert senado["ultimo_status"].startswith("ok") and "https://senado.leg.br/n/2" in senado["snapshot_links"]


def test_regua_da_atualidade_vai_para_o_prompt(monkeypatch):
    from types import SimpleNamespace
    from radar import atualidade

    vistos = []
    monkeypatch.setattr(atualidade, "chamar_llm", lambda c, u, k, m, prompt: vistos.append(prompt) or {"itens": []})
    cfg = SimpleNamespace(llm_base_url="", llm_key="", modelo_triagem="m")
    lote = [{"id": "1", "url": "https://x.org/a", "titulo": "Ônibus", "texto": "t"}]
    atualidade.classificar_lote(None, cfg, lote, "2026-12-04", "Só quero notícias de Brasília.")
    atualidade.classificar_lote(None, cfg, lote, "2026-12-04", "  ")
    assert "Só quero notícias de Brasília." in vistos[0]
    assert "Frente Nacional de Prefeitas e Prefeitos" in vistos[1]


def test_email_diario_vai_para_membros_com_noticias(monkeypatch):
    from radar import resumo

    enviados = []

    class SMTPFalso:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def login(self, u, s): pass
        def send_message(self, msg, to_addrs=None): enviados.append(msg)

    monkeypatch.setattr(resumo.smtplib, "SMTP_SSL", SMTPFalso)
    rss = """<?xml version="1.0"?><rss><channel>
    <item><title>Contran muda regra de velocidade - Jornal A</title><link>https://news.google.com/a1</link>
      <source url="https://a.com">Jornal A</source><description>trânsito</description></item>
    <item><title>Recife amplia faixas de ônibus - Jornal B</title><link>https://news.google.com/b1</link>
      <source url="https://b.com">Jornal B</source><description>ônibus</description></item>
    </channel></rss>"""
    respostas = {
        "a1": {"relevante": True, "titulo": "Contran muda regra de velocidade", "escopo": "federal", "nota": 5, "resumo": "r",
               "motivo": "Muda a sinalização das prefeituras"},
        "b1": {"relevante": True, "titulo": "Recife amplia faixas de ônibus", "escopo": "municipal", "uf": "PE", "municipio": "Recife",
               "nota": 3, "resumo": "r"},
    }

    def responder(req):
        url = str(req.url)
        if "news.google.com/rss" in url:
            return httpx.Response(200, text=rss, headers={"content-type": "application/rss+xml"})
        if url.endswith("/chat/completions"):
            prompt = json.loads(req.content)["messages"][0]["content"]
            if "Resuma o dia" in prompt:
                return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"frases": ["Recife mexeu em faixas de ônibus."]})}}]})
            itens = []
            for bloco in prompt.split("--- id: ")[1:]:
                item_id = bloco.split("\n", 1)[0].strip()
                url_item = bloco.split("URL: ", 1)[1].split("\n", 1)[0]
                chave = next((k for k in respostas if k in url_item), None)
                itens.append({"id": item_id, **(respostas.get(chave) or {"relevante": False, "nota": 0})})
            return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"itens": itens})}}]})
        return httpx.Response(404)

    banco = BancoFalso({
        "perfil": [], "fontes": [], "oportunidades": [], "vistos": [], "execucoes": [], "noticias": [],
        "buscas": [{"id": 1, "consulta": "mobilidade urbana", "motor": "google_news", "idioma": "pt", "ativo": True, "secao": "atualidade"}],
        "membros": [
            {"email": "ana@fnp.org.br", "ativo": True, "recebe_email": True},
            {"email": "caio@fnp.org.br", "ativo": True, "recebe_email": False},
            {"email": "saiu@fnp.org.br", "ativo": False, "recebe_email": True},
        ],
    })
    cfg = config()
    cfg.smtp_usuario, cfg.smtp_senha, cfg.painel_url = "radar@fnp.org.br", "x", "https://radar.fnp.org.br"
    with httpx.Client(transport=httpx.MockTransport(responder)) as cliente:
        r = rodar(cfg, banco, cliente, hoje=date(2026, 12, 3))
    assert r["status"] == "ok", banco.t["execucoes"][0]["log"]
    assert len(enviados) == 1
    msg = enviados[0]
    assert msg["To"] == "ana@fnp.org.br"
    assert msg["Bcc"] is None
    assert "radar@fnp.org.br" not in str(msg["To"])
    assert "1 notícia para ler hoje" in msg["Subject"]
    corpo = msg.get_body(("html",)).get_content()
    assert "Contran muda regra de velocidade" in corpo and "Muda a sinalização das prefeituras" in corpo
    assert "Recife mexeu em faixas de ônibus." in corpo and "https://radar.fnp.org.br/#atualidade" in corpo


def test_tentativa_agendada_pula_se_ja_rodou_hoje():
    from datetime import datetime, timezone
    from radar.principal import ja_rodou_hoje

    class B:
        def __init__(self, linhas): self.linhas, self.params = linhas, None
        def selecionar(self, tabela, params=None, limite=10000):
            self.params = params
            return self.linhas

    b = B([{"id": 1}])
    # 01:30 UTC de 5/12 ainda é 22:30 de 4/12 em Brasília: conta desde a meia-noite de 4/12 (03:00 UTC).
    assert ja_rodou_hoje(b, datetime(2026, 12, 5, 1, 30, tzinfo=timezone.utc))
    assert b.params["iniciado_em"] == "gte.2026-12-04T03:00:00+00:00"
    assert b.params["status"] == "in.(ok,parcial)"
    assert not ja_rodou_hoje(B([]), datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc))


def test_imagem_da_pagina_e_do_feed():
    from radar.util import imagem_da_pagina, imagem_valida

    html = '<html><head><meta property="og:image" content="/fotos/capa.jpg"></head></html>'
    transporte = httpx.MockTransport(lambda req: httpx.Response(200, text=html, headers={"content-type": "text/html"}))
    with httpx.Client(transport=transporte) as cliente:
        assert imagem_da_pagina(cliente, "https://exemplo.gov.br/noticia", httpx.Response(200, text=html, headers={"content-type": "text/html"}, request=httpx.Request("GET", "https://exemplo.gov.br/noticia"))) == "https://exemplo.gov.br/fotos/capa.jpg"
        assert imagem_da_pagina(cliente, "https://news.google.com/rss/articles/abc") is None
    assert imagem_valida("https://x.com/logo.png") is None
    assert imagem_valida("javascript:alert(1)") is None
    assert imagem_valida("/a/b.jpg", "https://x.com/p") == "https://x.com/a/b.jpg"


def test_noticias_do_mesmo_fato_com_titulos_diferentes_sao_juntadas():
    from radar.atualidade import mesma_noticia, unificar_repetidas

    a = {"id": 1, "titulo": "Projeto veta recursos públicos para empresas de transporte ligadas ao crime", "resumo": "Governo Federal envia ao Congresso proposta que impacta as concessões e contratos de transporte público em todo o país.", "nota": 5, "destaque": False, "ocorrencias": 1, "descoberto_em": "2026-12-02T10:00:00+00:00"}
    b = {"id": 2, "titulo": "Projeto de lei federal visa restringir repasses a empresas ligadas ao crime", "resumo": "O governo enviou ao Congresso projeto que impede empresas ligadas ao crime organizado de receberem dinheiro público, afetando concessões de ônibus.", "nota": 5, "destaque": False, "ocorrencias": 1, "descoberto_em": "2026-12-02T11:00:00+00:00"}
    c = {"id": 3, "titulo": "Campinas adota tarifa zero aos domingos", "resumo": "A medida vale por seis meses.", "nota": 3, "destaque": False, "ocorrencias": 1, "descoberto_em": "2026-12-02T12:00:00+00:00"}
    assert mesma_noticia(a, b) and not mesma_noticia(a, c)
    banco = BancoFalso({"noticias": [a, b, c]})
    ex = type("E", (), {"info": lambda *x, **k: None, "estat": defaultdict(int)})()
    assert unificar_repetidas(banco, ex, date(2026, 12, 6)) == 1
    assert [n["id"] for n in banco.t["noticias"]] == [1, 3] and banco.t["noticias"][0]["ocorrencias"] == 2


def test_email_vai_so_para_quem_e_da_gerencia_e_quem_esta_nas_duas_recebe_os_dois():
    from radar import resumo

    class Banco:
        def selecionar(self, tabela, params=None, limite=10000):
            return [
                {"email": "a@fnp.org.br", "gerencias": ["mobilidade"], "recebe_email": True},
                {"email": "b@fnp.org.br", "gerencias": ["meio_ambiente"], "recebe_email": True},
                {"email": "c@fnp.org.br", "gerencias": ["mobilidade", "meio_ambiente"], "recebe_email": True},
                {"email": "d@fnp.org.br", "gerencias": ["mobilidade", "meio_ambiente"], "recebe_email": False},
                {"email": "e@fnp.org.br", "gerencias": None, "recebe_email": True},
            ]

    cfg = type("C", (), {"resumo_para": []})()
    assert resumo.destinatarios(cfg, Banco(), "mobilidade")[0] == ["a@fnp.org.br", "c@fnp.org.br", "e@fnp.org.br"]
    assert resumo.destinatarios(cfg, Banco(), "meio_ambiente")[0] == ["b@fnp.org.br", "c@fnp.org.br"]


def test_cada_gerencia_tem_seus_links_vistos_e_suas_palavras():
    from radar import atualidade, gerencias

    assert gerencias.prefixar("abc", "mobilidade") == "abc" and gerencias.prefixar("abc", "meio_ambiente") == "ma:abc"
    atualidade._GERENCIA = "meio_ambiente"
    try:
        assert atualidade._sobre_mobilidade("Prefeitura amplia arborização contra ilhas de calor")
        assert not atualidade._sobre_mobilidade("Novo corredor de ônibus abre em Curitiba")
    finally:
        atualidade._GERENCIA = "mobilidade"
    assert atualidade._sobre_mobilidade("Novo corredor de ônibus abre em Curitiba")


def test_noticias_das_cidades_ignoram_acento_e_respeitam_a_uf():
    from radar import resumo

    noticias = [
        {"titulo": "Fortaleza amplia faixa de ônibus", "resumo": "", "uf": "CE", "nota": 3, "url": "u1"},
        {"titulo": "Prefeitura de São Paulo muda tarifa", "resumo": "", "uf": "SP", "nota": 5, "url": "u2"},
        {"titulo": "Mudança em Santa Fé", "resumo": "Em Santa Fé, NM", "uf": None, "nota": 2, "url": "u3"},
        {"titulo": "Trânsito em Fortalezinha", "resumo": "", "uf": "MA", "nota": 4, "url": "u4"},
    ]
    assert [n["url"] for n in resumo.noticias_das_cidades(noticias, ["fortaleza", "Sao Paulo"])] == ["u2", "u1"]
    assert resumo.noticias_das_cidades(noticias, ["Fortaleza, MA"]) == []
    assert [n["url"] for n in resumo.noticias_das_cidades(noticias, ["Fortaleza, CE"])] == ["u1"]
    assert resumo.noticias_das_cidades(noticias, []) == []


def test_email_da_manha_leva_as_noticias_do_meio_dia_e_so_depois_do_ultimo_email():
    from radar import resumo

    chamadas = []

    class B:
        def selecionar(self, tabela, params=None, limite=0):
            chamadas.append((tabela, params))
            if tabela == "execucoes":
                return [{"terminado_em": "2026-12-14T10:30:00+00:00"}]
            return [
                {"url_canonica": "https://a", "titulo": "já está na lista"},
                {"url_canonica": "https://b", "titulo": "achada ao meio-dia"},
            ]

    desde = resumo.ultimo_email_em(B(), "mobilidade")
    assert desde == "2026-12-14T10:30:00+00:00"
    assert chamadas[0][1]["estatisticas->>email_enviado"] == "eq.1"
    extra = resumo.noticias_desde(B(), desde, "mobilidade", [{"url_canonica": "https://a"}])
    assert [n["url_canonica"] for n in extra] == ["https://b"]
    assert chamadas[1][1]["descoberto_em"].startswith("gte.2026-12-")
    # sem nenhum e-mail marcado ainda, olha as últimas 20 horas
    chamadas.clear()
    resumo.noticias_desde(B(), None, "mobilidade", [])
    assert chamadas[0][1]["descoberto_em"].startswith("gte.")


def test_rodada_do_meio_dia_nao_conta_como_a_rodada_da_manha():
    from datetime import datetime, timezone
    from radar.principal import ja_rodou_hoje, ja_rodou_meio_dia

    vistos = []

    class B:
        def selecionar(self, tabela, params=None, limite=0):
            vistos.append(params)
            return []

    agora = datetime(2026, 12, 15, 16, 0, tzinfo=timezone.utc)
    ja_rodou_hoje(B(), agora)
    ja_rodou_meio_dia(B(), agora)
    assert vistos[0]["estatisticas->>meio_dia"] == "is.null"
    assert vistos[1]["estatisticas->>meio_dia"] == "eq.1"


def test_rodada_do_meio_dia_nao_manda_email_e_a_da_manha_leva_as_noticias_dela(monkeypatch):
    from radar import resumo

    enviados = []

    class SMTPFalso:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def login(self, u, s): pass
        def send_message(self, msg, to_addrs=None): enviados.append(msg)

    monkeypatch.setattr(resumo.smtplib, "SMTP_SSL", SMTPFalso)
    feeds = {"atual": """<?xml version="1.0"?><rss><channel>
    <item><title>Meio-dia: Contran muda regra - Jornal A</title><link>https://news.google.com/meiodia1</link>
      <source url="https://a.com">Jornal A</source><description>trânsito</description></item></channel></rss>"""}

    def responder(req):
        url = str(req.url)
        if "news.google.com/rss" in url:
            return httpx.Response(200, text=feeds["atual"], headers={"content-type": "application/rss+xml"})
        if url.endswith("/chat/completions"):
            prompt = json.loads(req.content)["messages"][0]["content"]
            if "Resuma o dia" in prompt:
                return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"frases": ["Resumo."]})}}]})
            itens = []
            for bloco in prompt.split("--- id: ")[1:]:
                itens.append({"id": bloco.split("\n", 1)[0].strip(), "relevante": True, "titulo": "Contran muda regra",
                              "escopo": "federal", "nota": 5, "resumo": "r", "motivo": "Muda a regra"})
            return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps({"itens": itens})}}]})
        return httpx.Response(404)

    banco = BancoFalso({
        "perfil": [], "fontes": [], "oportunidades": [], "vistos": [], "execucoes": [], "noticias": [],
        "buscas": [{"id": 1, "consulta": "mobilidade urbana", "motor": "google_news", "idioma": "pt", "ativo": True, "secao": "atualidade"}],
        "membros": [{"email": "ana@fnp.org.br", "ativo": True, "recebe_email": True}],
    })
    cfg = config()
    cfg.smtp_usuario, cfg.smtp_senha, cfg.painel_url = "radar@fnp.org.br", "x", "https://radar.fnp.org.br"
    with httpx.Client(transport=httpx.MockTransport(responder)) as cliente:
        r1 = rodar(cfg, banco, cliente, hoje=date(2026, 12, 15), meio_dia=True)
        assert r1["status"] == "ok"
        assert enviados == []
        assert r1["estatisticas"]["meio_dia"] == 1
        # amanhã de manhã: nada de novo na busca, mas a notícia do meio-dia vai no e-mail
        feeds["atual"] = '<?xml version="1.0"?><rss><channel></channel></rss>'
        r2 = rodar(cfg, banco, cliente, hoje=date(2026, 12, 16))
    assert r2["estatisticas"].get("email_enviado") == 1
    assert len(enviados) == 1
    assert "Contran muda regra" in enviados[0].get_body(("html",)).get_content()


def test_remetente_nao_recebe_copia_dos_emails(monkeypatch):
    """O endereço que envia não entra nos destinatários: só quem está no campo Para recebe, e todos veem quem são."""
    import smtplib
    from radar import resumo

    destinos = []
    real = smtplib.SMTP.send_message
    base = smtplib.SMTP

    class SMTPFalso:
        def __init__(self, *a, **k): ...
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def starttls(self): ...
        def login(self, *a): ...
        def send_message(self, msg, from_addr=None, to_addrs=None):
            captura = []
            class Fake(base):
                def __init__(self):
                    self.local_hostname, self.esmtp_features = "x", {}
                def has_extn(self, *a): return False
                def ehlo_or_helo_if_needed(self): ...
                def sendmail(self, de, para, texto, *a, **k): captura.append(para)
            real(Fake(), msg, from_addr, to_addrs)
            destinos.extend(captura[0])

    monkeypatch.setattr(smtplib, "SMTP", SMTPFalso)
    cfg = config()
    cfg.smtp_usuario, cfg.smtp_senha, cfg.smtp_porta = "robo@fnp.org.br", "x", 587
    cfg.smtp_remetente = "dono@fnp.org.br"
    assert resumo.enviar_email(cfg, ["ana@fnp.org.br", "caio@fnp.org.br"], "Assunto", "texto", "<p>oi</p>")
    assert sorted(destinos) == ["ana@fnp.org.br", "caio@fnp.org.br"]


def test_destinatarios_aparecem_no_campo_para(monkeypatch):
    """Quem recebe fica visível para os outros, sem cópia oculta."""
    import smtplib
    from radar import resumo

    visto = {}
    base = smtplib.SMTP

    class SMTPFalso(base):
        def __init__(self, *a, **k): ...
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def starttls(self): ...
        def login(self, *a): ...
        def send_message(self, msg, from_addr=None, to_addrs=None):
            visto["para"], visto["bcc"], visto["envelope"] = msg["To"], msg["Bcc"], to_addrs

    monkeypatch.setattr(smtplib, "SMTP", SMTPFalso)
    cfg = config()
    cfg.smtp_usuario, cfg.smtp_senha, cfg.smtp_porta = "robo@fnp.org.br", "x", 587
    assert resumo.enviar_email(cfg, ["ana@fnp.org.br", "caio@fnp.org.br"], "A", "t", "<p>t</p>")
    assert visto == {"para": "ana@fnp.org.br, caio@fnp.org.br", "bcc": None, "envelope": ["ana@fnp.org.br", "caio@fnp.org.br"]}


def test_cidade_aceita_virgula_barra_e_hifen():
    from radar import resumo

    assert resumo.separar_cidade("Fortaleza, CE") == ("Fortaleza", "CE")
    assert resumo.separar_cidade("Araguaína/TO") == ("Araguaína", "TO")
    assert resumo.separar_cidade("Santa Maria - rs") == ("Santa Maria", "RS")
    assert resumo.separar_cidade("Pelotas (RS)") == ("Pelotas", "RS")
    assert resumo.separar_cidade("Fortaleza") == ("Fortaleza", "")
    noticias = [
        {"titulo": "Pelotas muda o transporte", "uf": "RS", "nota": 3},
        {"titulo": "Santa Maria, em SC, ganha ciclovia", "uf": "SC", "nota": 4},
    ]
    assert [n["titulo"] for n in resumo.noticias_das_cidades(noticias, ["Pelotas/RS", "Santa Maria/RS"])] == ["Pelotas muda o transporte"]


def test_cidades_de_interesse_viram_buscas_da_gerencia():
    from radar import resumo

    banco = BancoFalso({"membros": [
        {"email": "a@fnp.org.br", "ativo": True, "recebe_email": True, "gerencias": ["mobilidade"], "cidades": ["Fortaleza, CE", "Águas Lindas de Goiás/GO"]},
        {"email": "b@fnp.org.br", "ativo": True, "recebe_email": True, "gerencias": ["mobilidade", "meio_ambiente"], "cidades": ["fortaleza", "Pelotas/RS"]},
        {"email": "c@fnp.org.br", "ativo": True, "recebe_email": True, "gerencias": ["meio_ambiente"], "cidades": ["Recife"]},
        {"email": "d@fnp.org.br", "ativo": True, "recebe_email": False, "gerencias": ["mobilidade"], "cidades": ["Sinop"]},
        {"email": "e@fnp.org.br", "ativo": False, "recebe_email": True, "gerencias": ["mobilidade"], "cidades": ["Caruaru"]},
    ]})
    mob = resumo.cidades_para_buscar(banco, "mobilidade")
    assert mob == ["Águas Lindas de Goiás", "Fortaleza", "Pelotas"]
    ma = resumo.cidades_para_buscar(banco, "meio_ambiente")
    assert ma == ["fortaleza", "Pelotas", "Recife"] or ma == ["Fortaleza", "Pelotas", "Recife"]
    busca = resumo.buscas_das_cidades(["Fortaleza"], "meio_ambiente")[0]
    assert busca["consulta"].startswith('"Fortaleza" (clima OR') and busca["motor"] == "google_news" and busca["secao"] == "atualidade"
    assert "ônibus" in resumo.buscas_das_cidades(["Fortaleza"], "mobilidade")[0]["consulta"]


def test_google_noticias_tenta_de_novo_depois_do_429(monkeypatch):
    from radar import coleta

    esperas, chamadas = [], []
    monkeypatch.setattr(coleta.time, "sleep", lambda n: esperas.append(n))
    rss = b'<?xml version="1.0"?><rss version="2.0"><channel><item><title>Pelotas muda o onibus</title><link>https://x.com/a</link></item></channel></rss>'

    def responder(req):
        chamadas.append(1)
        return httpx.Response(429) if len(chamadas) < 3 else httpx.Response(200, content=rss)

    with httpx.Client(transport=httpx.MockTransport(responder)) as c:
        achados = coleta.buscar_google_news(c, "Pelotas onibus", "pt")
    assert len(achados) == 1 and esperas == [8, 20]

    chamadas.clear()
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(429))) as c:
        try:
            coleta.buscar_google_news(c, "Pelotas onibus", "pt")
            assert False
        except httpx.HTTPStatusError:
            pass


def test_quem_tem_cidades_recebe_um_email_so_com_a_secao_das_cidades(monkeypatch):
    from radar import principal, resumo

    enviados = []

    class SMTPFalso:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def login(self, u, s): pass
        def send_message(self, msg, to_addrs=None): enviados.append((list(to_addrs), msg))

    monkeypatch.setattr(resumo.smtplib, "SMTP_SSL", SMTPFalso)
    monkeypatch.setattr(resumo, "ultimo_email_em", lambda banco, g: None)
    monkeypatch.setattr(resumo, "noticias_desde", lambda banco, d, g, ja: [])
    monkeypatch.setattr(resumo, "resumir_outras", lambda *a, **k: [])

    class Banco:
        def selecionar(self, tabela, params=None, limite=10000):
            return [
                {"email": "ana@fnp.org.br", "gerencias": ["mobilidade"], "recebe_email": True, "cidades": ["Fortaleza, CE"]},
                {"email": "caio@fnp.org.br", "gerencias": ["mobilidade"], "recebe_email": True, "cidades": ["Recife"]},
                {"email": "bia@fnp.org.br", "gerencias": ["mobilidade"], "recebe_email": True, "cidades": None},
            ]

    class Ex:
        def __init__(self): self.estat, self.logs = {}, []
        def info(self, *a): self.logs.append(a)
        def erro(self, *a): self.logs.append(a)

    cfg = type("C", (), {"resumo_para": [], "smtp_usuario": "u", "smtp_senha": "s", "smtp_host": "h", "smtp_porta": 465,
                          "painel_url": "https://radar.exemplo", "seco": False})()
    fortaleza = {"titulo": "Fortaleza amplia ciclovias", "url": "https://x/1", "escopo": "municipal", "uf": "CE", "municipio": "Fortaleza",
                 "nota": 5, "resumo": "r", "motivo": "m", "veiculo": "Jornal"}
    contran = {"titulo": "Contran muda regra", "url": "https://x/2", "escopo": "federal", "nota": 5, "resumo": "r", "motivo": "m", "veiculo": "Jornal"}
    principal._enviar_emails(cfg, Banco(), None, Ex(), "mobilidade", __import__("datetime").date(2026, 12, 25), {}, [], [fortaleza, contran])

    por_destino = {tuple(para): msg for para, msg in enviados}
    assert set(por_destino) == {("ana@fnp.org.br",), ("bia@fnp.org.br", "caio@fnp.org.br")}
    ana = por_destino[("ana@fnp.org.br",)]
    corpo = ana.get_body(("html",)).get_content()
    assert "Notícias das suas cidades" in corpo and "Para ler hoje" in corpo
    assert corpo.count("Fortaleza amplia ciclovias") == 1  # aparece na seção das cidades, não de novo em "Para ler hoje"
    assert "das suas cidades" in ana["Subject"]
    geral = por_destino[("bia@fnp.org.br", "caio@fnp.org.br")].get_body(("html",)).get_content()
    assert "Notícias das suas cidades" not in geral and "Fortaleza amplia ciclovias" in geral
    assert len(enviados) == 2  # nenhum e-mail separado só de cidades
