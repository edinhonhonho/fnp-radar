"""Execução diária: coleta → filtro → triagem → deduplicação → gravação → resumo."""
from __future__ import annotations

import argparse
import logging
import time
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

import httpx

from . import atualidade, coleta, gerencias, push, resumo
from .config import Config
from .db import Banco, inserir_tolerante
from .dedup import Indice
from .triagem import ErroConfigLLM, ErroLLM, triar_lote
from .util import BloqueadoPorRobots, baixar, dominio, imagem_da_pagina, hash_url, normalizar_titulo, texto_principal, url_canonica

log = logging.getLogger("radar")

PRIORIDADE = {"pagina": 0, "rss": 1, "agregador": 2, "busca": 3}


def agora() -> str:
    return datetime.now(timezone.utc).isoformat()


class Execucao:
    """Junta o log da execução para gravar no banco e mostrar no painel."""

    def __init__(self):
        self.linhas: list[str] = []
        self.estat: dict[str, int] = defaultdict(int)
        self.erros = 0

    def info(self, msg: str, *args) -> None:
        texto = msg % args if args else msg
        log.info(texto)
        self.linhas.append(f"{datetime.now(timezone.utc):%H:%M:%S} {texto}")

    def erro(self, msg: str, *args) -> None:
        self.erros += 1
        texto = msg % args if args else msg
        log.error(texto)
        self.linhas.append(f"{datetime.now(timezone.utc):%H:%M:%S} ERRO {texto}")


_COLUNAS_AUSENTES: set[str] = set()


def _banco_tem_gerencias(banco) -> bool:
    """O banco já recebeu supabase/gerencias.sql? (a tabela de oportunidades tem a coluna gerencia)"""
    try:
        banco.selecionar("oportunidades", {"select": "gerencia"}, limite=1)
        return True
    except httpx.HTTPStatusError:
        return False


def chave_vista(url: str) -> str:
    """Chave do link já visto; cada gerência tem as suas, porque a mesma página pode servir às duas."""
    return gerencias.prefixar(hash_url(url), _GERENCIA_ATUAL[0])


_GERENCIA_ATUAL = ["mobilidade"]


def completar_imagens(cfg: Config, banco: Banco, cliente: httpx.Client, ex, limite: int = 40) -> int:
    """Pega a foto de capa dos achados recentes que ainda não têm (os de antes desta função existir).
    Quem não tem foto na página fica com texto vazio, para não tentar de novo todo dia."""
    feitas = 0
    desde = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    for tabela, filtro in (("noticias", {"descoberto_em": f"gte.{desde}"}), ("oportunidades", {"descoberto_em": f"gte.{desde}", "status": "neq.descartado"})):
        try:
            sem = banco.selecionar(tabela, {"select": "id,url", "imagem": "is.null", "order": "descoberto_em.desc", **filtro}, limite=limite)
        except httpx.HTTPStatusError:
            ex.info("Imagens: coluna imagem não existe em %s; rode supabase/imagens.sql.", tabela)
            continue
        # Links do Google Notícias que antes ficaram sem foto (o endereço real não era resolvido) ganham outra chance.
        if tabela == "noticias":
            try:
                sem += banco.selecionar(tabela, {"select": "id,url", "imagem": "eq.", "url": "like.*news.google.com*", "order": "descoberto_em.desc", **filtro}, limite=limite)
            except httpx.HTTPStatusError:
                pass
        for linha in sem[:limite * 2]:
            achada = imagem_da_pagina(cliente, linha["url"]) or ""
            if not cfg.seco:
                banco.atualizar(tabela, {"id": f"eq.{linha['id']}"}, {"imagem": achada})
            feitas += 1 if achada else 0
            time.sleep(0.5)
    return feitas


def rodar(cfg: Config, banco: Banco, cliente: httpx.Client, hoje: date | None = None, gerencia: str = "mobilidade", meio_dia: bool = False) -> dict:
    """meio_dia=True: rodada só de notícias, sem e-mail; o que ela achar entra no e-mail da manhã seguinte."""
    hoje = hoje or date.today()
    _GERENCIA_ATUAL[0] = gerencia
    ex = Execucao()
    if meio_dia:
        ex.estat["meio_dia"] = 1
    execucao_id = None
    if not cfg.seco:
        execucao_id = inserir_tolerante(banco, "execucoes", {"status": "rodando", "gerencia": gerencia}, ("gerencia",), _COLUNAS_AUSENTES)[0]["id"]

    try:
        # ------------------------------------------------------------------ carga
        gerencias.COLUNA["ok"] = _banco_tem_gerencias(banco)
        ex.info("Gerência: %s", gerencias.NOMES.get(gerencia, gerencia))
        perfil_linhas = banco.selecionar("perfil", {"gerencia": f"eq.{gerencia}"} if gerencias.COLUNA["ok"] else {"id": "eq.1"})
        padrao = "Meio ambiente e clima nas cidades do Brasil." if gerencia == "meio_ambiente" else "Mobilidade urbana no Brasil."
        perfil = perfil_linhas[0] if perfil_linhas else {"texto": padrao, "nota_minima_resumo": 4, "palavras_extras": []}
        extras = perfil.get("palavras_extras") or []
        todas_fontes = [f for f in banco.selecionar("fontes", {"ativo": "is.true", "order": "id"}) if f.get("gerencia", "mobilidade") == gerencia]
        fontes = [f for f in todas_fontes if f.get("secao", "oportunidades") == "oportunidades"]
        fontes_atualidade = [f for f in todas_fontes if f.get("secao") == "atualidade"]
        todas_buscas = [b for b in banco.selecionar("buscas", {"ativo": "is.true", "order": "id"}) if b.get("gerencia", "mobilidade") == gerencia]
        # Sem a coluna "secao" (supabase/atualidade.sql ainda não rodou), tudo é de oportunidades.
        tem_atualidade = any("secao" in b for b in todas_buscas) or any("secao" in f for f in todas_fontes)
        buscas = [b for b in todas_buscas if b.get("secao", "oportunidades") == "oportunidades" and b["motor"] != "camara"]
        buscas_atualidade = [b for b in todas_buscas if b.get("secao") == "atualidade"]
        if tem_atualidade:
            # As cidades que a equipe pediu para acompanhar também viram buscas, juntas com as palavras do tema.
            cidades_busca = resumo.cidades_para_buscar(banco, gerencia)
            buscas_atualidade += resumo.buscas_das_cidades(cidades_busca, gerencia)
            if cidades_busca:
                ex.info("Cidades de interesse viraram %d buscas de notícias", len(cidades_busca))
        desde = (hoje - timedelta(days=540)).isoformat()
        existentes = banco.selecionar(
            "oportunidades",
            {"select": "id,url_canonica,titulo_normalizado,financiador,urls_alternativas,ocorrencias,prazo",
             "descoberto_em": f"gte.{desde}", **gerencias.filtro(gerencia)},
            limite=20000,
        )
        if meio_dia:
            fontes, buscas, existentes = [], [], []  # a rodada do meio-dia só procura notícias
        vistos = {v["url_hash"] for v in banco.selecionar("vistos", {"select": "url_hash"}, limite=200000)}
        indice = Indice.de(existentes)
        ex.info("Carregado: %d fontes, %d buscas, %d oportunidades recentes, %d links já vistos",
                len(fontes), len(buscas), len(existentes), len(vistos))

        # ------------------------------------------------------------------ coleta
        candidatos: list[coleta.Candidato] = []
        ultimo_acesso: dict[str, float] = {}
        for fonte in fontes:
            fonte["_max_links"] = cfg.max_links_novos_por_fonte
            dom = dominio(fonte["url"])
            espera = 2.0 - (time.monotonic() - ultimo_acesso.get(dom, 0))
            if espera > 0:
                time.sleep(espera)  # gentileza com o mesmo site
            func = coleta.coletar_rss if fonte["tipo"] == "rss" else coleta.coletar_pagina
            res = func(cliente, fonte, extras)
            ultimo_acesso[dom] = time.monotonic()
            ex.estat["fontes"] += 1
            if res.ok:
                ex.estat["fontes_ok"] += 1
            ex.info("Fonte %s: %s (%d candidatos)", fonte["nome"], res.status, len(res.candidatos))
            candidatos += res.candidatos
            if not cfg.seco:
                banco.atualizar(
                    "fontes", {"id": f"eq.{fonte['id']}"},
                    {
                        "snapshot_links": res.snapshot,
                        "ultima_verificacao": agora(),
                        "ultimo_status": res.status,
                        "links_novos_ultima": res.novos,
                        "falhas_seguidas": 0 if res.ok else int(fonte.get("falhas_seguidas") or 0) + 1,
                    },
                )

        hoje_txt = hoje.isoformat()
        gemini_fora = not cfg.gemini_key
        for busca in buscas:
            motor = busca["motor"]
            if motor == "gemini" and gemini_fora:
                busca = {**busca, "motor": "google_news"}
                motor = "google_news"
            try:
                try:
                    achados = coleta.executar_busca(cliente, busca, cfg.gemini_key, cfg.modelo_busca, hoje_txt)
                except httpx.HTTPStatusError as e:
                    if motor != "gemini" or e.response.status_code not in (400, 401, 403, 404, 429):
                        raise
                    # Busca com Google pelo Gemini indisponível (chave gratuita ou cota): segue pelo Google Notícias.
                    gemini_fora = True
                    ex.info(
                        "Busca com Google pelo Gemini indisponível (HTTP %s); as buscas desse motor vão pelo Google Notícias hoje",
                        e.response.status_code,
                    )
                    busca = {**busca, "motor": "google_news"}
                    motor = "google_news"
                    achados = coleta.executar_busca(cliente, busca, cfg.gemini_key, cfg.modelo_busca, hoje_txt)
                if motor == "google_news":
                    achados = [c for c in achados if coleta.passa_prefiltro(c.texto, "tema_ou_oportunidade", extras)]
                elif motor == "ddg":
                    achados = [c for c in achados if coleta.passa_prefiltro(f"{c.titulo} {c.url}", "tema", extras)]
                ex.estat["buscas"] += 1
                ex.info("Busca [%s] %s: %d resultados", motor, busca["consulta"], len(achados))
                candidatos += achados
                if motor == "gemini":
                    time.sleep(cfg.pausa_llm_s)
            except Exception as e:  # noqa: BLE001
                ex.erro("Busca [%s] %s falhou: %s", motor, busca["consulta"], str(e)[:200])

        # ------------------------------------------------------------------ filtro
        unicos: dict[str, coleta.Candidato] = {}
        for c in sorted(candidatos, key=lambda c: PRIORIDADE.get(c.origem, 9)):
            chave = c.chave
            if not chave or chave in unicos:
                continue
            if chave_vista(c.url) in vistos:
                ex.estat["ja_vistos"] += 1
                continue
            if chave in indice.por_url:
                ex.estat["ja_cadastrados"] += 1
                continue
            unicos[chave] = c
        fila = list(unicos.values())
        ex.estat["candidatos"] = len(fila)
        if len(fila) > cfg.max_triagem:
            ex.info("Fila com %d candidatos; avaliando os %d primeiros hoje (o resto entra amanhã)", len(fila), cfg.max_triagem)
            fila = fila[: cfg.max_triagem]

        # ------------------------------------------------------------------ texto
        itens = []
        for i, c in enumerate(fila):
            item = {"id": str(i), "url": c.url, "titulo": c.titulo, "financiador": c.financiador, "texto": c.texto, "_c": c}
            if not c.texto:
                try:
                    r = baixar(cliente, c.url)
                    titulo, texto = texto_principal(r)
                    item["url"] = str(r.url)
                    item["titulo"] = titulo or c.titulo
                    item["texto"] = texto
                    item["imagem"] = imagem_da_pagina(cliente, item["url"], r)
                except BloqueadoPorRobots:
                    item["texto"] = ""
                    ex.estat["bloqueados_robots"] += 1
                except Exception:  # noqa: BLE001
                    item["texto"] = ""
                    ex.estat["falhas_download"] += 1
            if not item["texto"] and not item["titulo"]:
                continue
            if not item["texto"]:
                item["texto"] = f"(não foi possível abrir a página; avalie só pelo título) {item['titulo']}"
            itens.append(item)

        # ------------------------------------------------------------------ triagem
        novas: list[dict] = []
        novos_vistos: list[dict] = []
        for inicio in range(0, len(itens), cfg.lote_triagem):
            lote = itens[inicio: inicio + cfg.lote_triagem]
            try:
                resultado = triar_lote(cliente, cfg, perfil["texto"], lote, hoje_txt, gerencia)
            except ErroConfigLLM as e:
                ex.erro("Triagem parada: o modelo recusou a chamada. Confira GEMINI_API_KEY e MODELO_TRIAGEM. %s", str(e)[:300])
                break
            except ErroLLM as e:
                ex.erro("Triagem falhou para um lote de %d (fica para amanhã): %s", len(lote), str(e)[:200])
                continue
            finally:
                time.sleep(cfg.pausa_llm_s)
            for item in lote:
                c: coleta.Candidato = item["_c"]
                ex.estat["triados"] += 1
                r = resultado.get(item["id"])
                if not r:
                    continue  # o modelo pulou: tenta de novo amanhã
                url_final = item["url"]
                canon = url_canonica(url_final)
                if r["tipo"] == "nenhum" or r["nota"] < cfg.nota_minima_salvar:
                    novos_vistos.append({"url_hash": chave_vista(c.url), "url": c.url, "resultado": f"descartado ({r['tipo']}, nota {r['nota']})"})
                    ex.estat["descartados"] += 1
                    continue
                titulo = r["titulo"] or item["titulo"] or url_final
                financiador = r["financiador"] or c.financiador
                existente = indice.procurar(canon, titulo, financiador)
                if existente:
                    ex.estat["duplicadas"] += 1
                    alts = list(dict.fromkeys((existente.get("urls_alternativas") or []) + [canon]))
                    alts = [a for a in alts if a != existente["url_canonica"]][:30]
                    mudancas = {"ocorrencias": int(existente.get("ocorrencias") or 1) + 1, "urls_alternativas": alts}
                    if not existente.get("prazo") and r["prazo"]:
                        mudancas["prazo"] = r["prazo"]
                    existente.update(mudancas)
                    for a in alts:
                        indice.por_url.setdefault(a, existente)
                    if not cfg.seco and existente.get("id"):
                        banco.atualizar("oportunidades", {"id": f"eq.{existente['id']}"}, mudancas)
                    novos_vistos.append({"url_hash": chave_vista(c.url), "url": c.url, "resultado": "duplicado"})
                    continue
                nova = {
                    "tipo": r["tipo"],
                    "titulo": titulo,
                    "titulo_normalizado": normalizar_titulo(titulo),
                    "financiador": financiador,
                    "url": url_final,
                    "url_canonica": canon,
                    "resumo": r["resumo"],
                    "elegiveis": r["elegiveis"],
                    "abrangencia": r["abrangencia"],
                    "valor_min": r["valor_min"],
                    "valor_max": r["valor_max"],
                    "moeda": r["moeda"],
                    "prazo": r["prazo"],
                    "temas": r["temas"],
                    "nota": r["nota"],
                    "justificativa": r["justificativa"],
                    "idioma": r["idioma"],
                    "origem": c.origem,
                    "fonte_id": c.fonte_id,
                    "consulta": c.consulta,
                    "imagem": (item["imagem"] if "imagem" in item else imagem_da_pagina(cliente, url_final)) or "",
                    "gerencia": gerencia,
                }
                if not cfg.seco:
                    gravada = inserir_tolerante(banco, "oportunidades", nova, ("imagem", "gerencia"), _COLUNAS_AUSENTES, ex.info)[0]
                    nova["id"] = gravada["id"]
                indice.adicionar({**nova, "ocorrencias": 1, "urls_alternativas": []})
                novas.append(nova)
                novos_vistos.append({"url_hash": chave_vista(c.url), "url": c.url, "resultado": "oportunidade"})
                ex.estat["novas"] += 1

        if not cfg.seco:
            for i in range(0, len(novos_vistos), 500):
                banco.upsert("vistos", novos_vistos[i: i + 500], "url_hash")

        # ------------------------------------------------------------------ atualidade
        noticias_novas: list[dict] = []
        if not tem_atualidade:
            ex.info("Atualidade desligada: rode supabase/atualidade.sql no Supabase para ligar")
        else:
            try:
                noticias_novas = atualidade.rodar(cfg, banco, cliente, buscas_atualidade, ex, hoje, fontes_atualidade, perfil.get("texto_atualidade"), gerencia) or []
            except Exception as e:  # noqa: BLE001
                ex.erro("Atualidade interrompida: %s: %s", type(e).__name__, str(e)[:300])

        # ------------------------------------------------------------------ fotos de capa
        try:
            ex.estat["imagens_novas"] = completar_imagens(cfg, banco, cliente, ex)
        except Exception as e:  # noqa: BLE001
            ex.info("Imagens: não foi possível completar (%s)", str(e)[:150])

        # ------------------------------------------------------------------ arrumação
        if not cfg.seco and not meio_dia:
            limite = (hoje - timedelta(days=30)).isoformat()
            banco.atualizar("oportunidades", {"status": "eq.novo", "prazo": f"lt.{limite}"}, {"status": "arquivado"})

        # ------------------------------------------------------------------ notificações no celular
        try:
            minimo = int(perfil.get("nota_minima_resumo") or 4)
            push.enviar(cfg, banco, ex, gerencia, noticias_novas, [o for o in novas if o["nota"] >= minimo])
        except Exception as e:  # noqa: BLE001
            ex.info("Push: não foi possível enviar (%s)", str(e)[:150])

        # ------------------------------------------------------------------ resumo
        if meio_dia:
            ex.info("Rodada do meio-dia: nenhum e-mail sai agora; as %d notícias novas entram no e-mail de amanhã", len(noticias_novas))
        else:
            _enviar_emails(cfg, banco, cliente, ex, gerencia, hoje, perfil, novas, noticias_novas)
        ex.info("Fim: %s", dict(ex.estat))
        status = "ok" if ex.erros == 0 else "parcial"
    except Exception as e:  # noqa: BLE001
        ex.erro("Execução interrompida: %s: %s", type(e).__name__, e)
        status = "erro"
        novas = []

    if execucao_id is not None:
        try:
            banco.atualizar(
                "execucoes", {"id": f"eq.{execucao_id}"},
                {"terminado_em": agora(), "status": status, "estatisticas": dict(ex.estat), "log": "\n".join(ex.linhas)[-60000:]},
            )
        except Exception as e:  # noqa: BLE001
            log.error("Não consegui gravar o fim da execução: %s", e)
    return {"status": status, "estatisticas": dict(ex.estat), "novas": novas}



def _enviar_emails(cfg, banco, cliente, ex, gerencia, hoje, perfil, novas, noticias_novas) -> None:
    """E-mail diário e avisos de cidades. Leva também as notícias achadas na rodada do meio-dia anterior."""
    desde = resumo.ultimo_email_em(banco, gerencia)
    noticias_novas = list(noticias_novas) + resumo.noticias_desde(banco, desde, gerencia, noticias_novas)
    destaque = [o for o in novas if o["nota"] >= int(perfil.get("nota_minima_resumo") or 4)]
    texto_md = resumo.markdown(destaque, ex.estat, noticias_novas, gerencia)
    resumo.escrever_resumo_actions(texto_md)
    ler_hoje, outras = resumo.dividir_noticias(noticias_novas)
    smtp_ok = bool(cfg.smtp_usuario and cfg.smtp_senha)
    # Quem tem cidades de interesse com notícia nova recebe um e-mail só: o do dia, com a seção das suas cidades na frente.
    com_cidades: dict[str, tuple[list[dict], list[str]]] = {}
    if noticias_novas and not cfg.seco and smtp_ok:
        try:
            for pessoa in resumo.pessoas_com_cidades(cfg, banco, gerencia):
                achadas = resumo.noticias_das_cidades(noticias_novas, pessoa["cidades"])
                if achadas:
                    com_cidades[pessoa["email"].lower()] = (achadas, pessoa["cidades"])
        except Exception as e:  # noqa: BLE001
            ex.erro("Cidades de interesse falharam: %s: %s", type(e).__name__, str(e)[:200])
    atendidos: set[str] = set()
    if (destaque or ler_hoje or outras) and not cfg.seco:
        if not smtp_ok:
            ex.info("E-mail diário desligado: faltam os secrets SMTP_USUARIO e SMTP_SENHA no GitHub")
        else:
            try:
                para, origem = resumo.destinatarios(cfg, banco, gerencia)
                frases = resumo.resumir_outras(cliente, cfg, outras, gerencia)
                grupo = [e for e in para if e.lower() not in com_cidades]
                pessoais = [e for e in para if e.lower() in com_cidades]
                enviados, falhou = 0, False
                if grupo:
                    ok = resumo.enviar_email(
                        cfg, grupo, resumo.assunto(destaque, ler_hoje, outras, hoje, gerencia), texto_md,
                        resumo.html_email(destaque, cfg.painel_url, noticias_novas, frases, hoje, gerencia), gerencia,
                    )
                    enviados += len(grupo) if ok else 0
                    falhou = falhou or not ok
                for email in pessoais:
                    achadas, cidades = com_cidades[email.lower()]
                    ok = resumo.enviar_email(
                        cfg, [email], resumo.assunto(destaque, ler_hoje, outras, hoje, gerencia, len(achadas)),
                        resumo.texto_com_cidades(texto_md, achadas),
                        resumo.html_email(destaque, cfg.painel_url, noticias_novas, frases, hoje, gerencia, achadas, cidades), gerencia,
                    )
                    if ok:
                        enviados += 1
                        atendidos.add(email.lower())
                    falhou = falhou or not ok
                if enviados:
                    ex.estat["email_enviado"] = 1  # a próxima rodada da manhã leva só o que vier depois deste e-mail
                    ex.info("E-mail diário enviado para %d pessoas (%s), %d com a seção das suas cidades", enviados, origem, len(atendidos))
                elif not para:
                    ex.info("E-mail diário: ninguém da equipe está com o recebimento ligado")
                else:
                    ex.erro("E-mail diário não saiu: confira SMTP_USUARIO e SMTP_SENHA")
                if enviados and falhou:
                    ex.erro("E-mail diário: parte da equipe não recebeu; veja os erros de envio acima")
            except Exception as e:  # noqa: BLE001
                ex.erro("E-mail diário falhou: %s: %s", type(e).__name__, str(e)[:200])
    # ------------------------------------------------------------------ cidades de interesse sem e-mail do dia
    # Se o dia não tinha nada além das notícias das cidades, essas pessoas recebem só a seção delas.
    sobra = {e: v for e, v in com_cidades.items() if e not in atendidos}
    if sobra and not (destaque or ler_hoje or outras):
        try:
            enviados = 0
            for email, (achadas, cidades) in sobra.items():
                ok = resumo.enviar_email(
                    cfg, [email],
                    f"{resumo.rotulo(gerencia)}: {len(achadas)} {'notícia cita' if len(achadas) == 1 else 'notícias citam'} as suas cidades",
                    resumo.texto_cidades(achadas), resumo.html_cidades(achadas, cidades, cfg.painel_url, hoje), gerencia,
                )
                enviados += 1 if ok else 0
            if enviados:
                ex.info("Aviso de cidades de interesse enviado para %d pessoas", enviados)
        except Exception as e:  # noqa: BLE001
            ex.erro("Aviso das cidades falhou: %s: %s", type(e).__name__, str(e)[:200])


def ja_rodou_hoje(banco: Banco, agora_utc: datetime | None = None, gerencia: str = "mobilidade") -> bool:
    """Diz se já houve uma rodada completa da gerência hoje, no horário de Brasília (UTC-3)."""
    agora_utc = agora_utc or datetime.now(timezone.utc)
    meia_noite_brt = (agora_utc - timedelta(hours=3)).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(hours=3)
    linhas = banco.selecionar("execucoes", {
        "select": "id", "status": "in.(ok,parcial)",
        "iniciado_em": f"gte.{meia_noite_brt.isoformat()}", "estatisticas->>meio_dia": "is.null", **gerencias.filtro(gerencia),
    }, limite=1)
    return bool(linhas)


def ja_rodou_meio_dia(banco: Banco, agora_utc: datetime | None = None, gerencia: str = "mobilidade") -> bool:
    """Diz se a rodada do meio-dia da gerência já aconteceu hoje (horário de Brasília)."""
    agora_utc = agora_utc or datetime.now(timezone.utc)
    meia_noite_brt = (agora_utc - timedelta(hours=3)).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(hours=3)
    linhas = banco.selecionar("execucoes", {
        "select": "id", "status": "in.(ok,parcial)", "estatisticas->>meio_dia": "eq.1",
        "iniciado_em": f"gte.{meia_noite_brt.isoformat()}", **gerencias.filtro(gerencia),
    }, limite=1)
    return bool(linhas)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Radar mobilidade: execução diária")
    ap.add_argument("--seco", action="store_true", help="não grava nada no banco (teste)")
    ap.add_argument("--agendado", action="store_true",
                    help="rodada automática: não faz nada se já houve uma rodada completa hoje")
    ap.add_argument("--meio-dia", action="store_true", dest="meio_dia",
                    help="rodada do meio-dia: só notícias, sem e-mail (o que achar vai no e-mail da manhã seguinte)")
    ap.add_argument("--gerencia", choices=list(gerencias.GERENCIAS), help="roda só uma gerência (padrão: as duas)")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    cfg = Config()
    if args.seco:
        cfg.seco = True
    faltando = cfg.validar()
    if faltando:
        log.error("Faltam variáveis de ambiente: %s", ", ".join(faltando))
        return 2
    banco = Banco(cfg.supabase_url, cfg.supabase_key)
    from .util import cliente_http

    gerencias.COLUNA["ok"] = _banco_tem_gerencias(banco)
    # Sem gerencias.sql rodado, só a gerência de mobilidade roda, como antes.
    fazer = list(gerencias.GERENCIAS) if gerencias.COLUNA["ok"] else ["mobilidade"]
    if args.gerencia:
        fazer = [g for g in fazer if g == args.gerencia]
    codigo = 0
    if args.agendado and not cfg.seco and (datetime.now(timezone.utc) - timedelta(hours=3)).hour < 7:
        # O GitHub às vezes dispara tentativas atrasadas de madrugada; elas gastariam a rodada do dia
        # e o e-mail sairia à meia-noite em vez de às 7h.
        log.info("Antes das 7h em Brasília: a rodada automática espera o horário da manhã.")
        return 0
    if args.meio_dia and not cfg.seco and (datetime.now(timezone.utc) - timedelta(hours=3)).hour < 12:
        log.info("Antes do meio-dia em Brasília: a rodada do meio-dia espera o horário.")
        return 0
    with cliente_http() as cliente:
        for g in fazer:
            if args.meio_dia:
                if not cfg.seco and ja_rodou_meio_dia(banco, gerencia=g):
                    log.info("%s: a rodada do meio-dia já aconteceu hoje; esta tentativa não faz nada.", gerencias.NOMES[g])
                    continue
                res = rodar(cfg, banco, cliente, gerencia=g, meio_dia=True)
                if res["status"] == "erro":
                    codigo = 1
                continue
            if args.agendado and not cfg.seco and ja_rodou_hoje(banco, gerencia=g):
                log.info("%s: já houve uma rodada completa hoje; esta tentativa agendada não faz nada.", gerencias.NOMES[g])
                continue
            res = rodar(cfg, banco, cliente, gerencia=g)
            if res["status"] == "erro":
                codigo = 1
    return codigo
