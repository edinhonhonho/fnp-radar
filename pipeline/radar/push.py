"""Notificações push no celular: depois de cada rodada, avisa quem instalou o Radar e ligou as notificações."""
from __future__ import annotations

import base64
import json
import logging

import httpx

from . import gerencias, resumo

log = logging.getLogger("radar")

ASSUNTO_PADRAO = "mailto:edson.guimaraes@fnp.org.br"
MAX_TITULOS = 2


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def gerar_chaves() -> tuple[str, str]:
    """Par VAPID novo: (pública, privada), as duas em base64 sem preenchimento."""
    from cryptography.hazmat.primitives import serialization
    from py_vapid import Vapid01

    v = Vapid01()
    v.generate_keys()
    publica = v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    privada = v.private_key.private_numbers().private_value.to_bytes(32, "big")
    return _b64(publica), _b64(privada)


def garantir_chaves(banco) -> tuple[str, str] | None:
    """Lê o par guardado no banco; se ainda não existe, cria e guarda. None se a tabela não existir (push.sql não rodou)."""
    try:
        achadas = banco.selecionar("push_chaves", {"select": "publica,privada", "id": "eq.1"})
    except httpx.HTTPStatusError:
        return None
    if achadas:
        return achadas[0]["publica"], achadas[0]["privada"]
    publica, privada = gerar_chaves()
    try:
        banco.inserir("push_chaves", {"id": 1, "publica": publica, "privada": privada})
    except httpx.HTTPStatusError:
        pass  # outra rodada criou no mesmo instante: vale o que ficou guardado
    achadas = banco.selecionar("push_chaves", {"select": "publica,privada", "id": "eq.1"})
    return (achadas[0]["publica"], achadas[0]["privada"]) if achadas else None


def _resumo_titulos(itens: list[dict]) -> str:
    titulos = [str(n.get("titulo") or "").strip() for n in itens[:MAX_TITULOS]]
    texto = " | ".join(t for t in titulos if t)
    sobra = len(itens) - MAX_TITULOS
    return f"{texto} (+{sobra})" if sobra > 0 else texto


def montar_avisos(noticias: list[dict], oportunidades: list[dict], cidades: list[str], gerencia: str, painel_url: str) -> list[dict]:
    """Até três avisos para uma pessoa: notícias das cidades dela, notícias nota 5 e editais ou prêmios novos."""
    base = (painel_url or "").rstrip("/")
    nome = gerencias.NOMES.get(gerencia, gerencia)
    avisos = []
    das_cidades = resumo.noticias_das_cidades(noticias, cidades) if cidades else []
    if das_cidades:
        n = das_cidades[0]
        lugar = n.get("municipio") or "sua cidade"
        avisos.append({
            "titulo": f"{lugar}: notícia nova" if len(das_cidades) == 1 else f"{len(das_cidades)} notícias das suas cidades",
            "corpo": _resumo_titulos(das_cidades), "url": f"{base}/#inicio", "tag": f"radar-{gerencia}-cidades",
        })
    ja = {id(n) for n in das_cidades}
    ler_hoje, _ = resumo.dividir_noticias([n for n in noticias if id(n) not in ja])
    if ler_hoje:
        avisos.append({
            "titulo": f"{nome}: " + ("1 notícia para ler" if len(ler_hoje) == 1 else f"{len(ler_hoje)} notícias para ler"),
            "corpo": _resumo_titulos(ler_hoje), "url": f"{base}/#atualidade", "tag": f"radar-{gerencia}-noticias",
        })
    if oportunidades:
        avisos.append({
            "titulo": f"{nome}: " + ("novo edital ou prêmio" if len(oportunidades) == 1 else f"{len(oportunidades)} editais e prêmios novos"),
            "corpo": _resumo_titulos(oportunidades), "url": f"{base}/#triagem", "tag": f"radar-{gerencia}-editais",
        })
    return avisos


def _mandar(assinatura: dict, aviso: dict, privada: str, assunto: str) -> int:
    """Envia um aviso a um aparelho. Devolve o código HTTP do serviço de push (201 = entregue ao serviço)."""
    from pywebpush import WebPushException, webpush

    try:
        r = webpush(
            subscription_info={"endpoint": assinatura["endpoint"], "keys": {"p256dh": assinatura["chave_p256dh"], "auth": assinatura["chave_auth"]}},
            data=json.dumps(aviso, ensure_ascii=False), vapid_private_key=privada, vapid_claims={"sub": assunto}, ttl=6 * 3600, timeout=15,
        )
        return r.status_code
    except WebPushException as e:
        return getattr(e.response, "status_code", 0) or 0


def enviar(cfg, banco, ex, gerencia: str, noticias: list[dict], oportunidades: list[dict]) -> int:
    """Manda os avisos desta rodada. Devolve quantos avisos saíram. Nunca derruba a rodada: falha vira linha de log."""
    if cfg.seco or not (noticias or oportunidades):
        return 0
    try:
        assinaturas = banco.selecionar("push_assinaturas", {"select": "id,email,endpoint,chave_p256dh,chave_auth"})
    except httpx.HTTPStatusError:
        return 0  # push.sql ainda não rodou
    if not assinaturas:
        return 0
    chaves = garantir_chaves(banco)
    if not chaves:
        return 0
    membros = {m["email"].lower(): m for m in banco.selecionar("membros", {"select": "email,gerencias,cidades,ativo"}) if m.get("email")}
    enviados = 0
    for a in assinaturas:
        m = membros.get(a["email"].lower())
        if not m or m.get("ativo") is False:
            continue
        if gerencia not in (m["gerencias"] if m.get("gerencias") is not None else ["mobilidade"]):
            continue
        for aviso in montar_avisos(noticias, oportunidades, m.get("cidades") or [], gerencia, cfg.painel_url):
            codigo = _mandar(a, aviso, chaves[1], cfg.vapid_assunto)
            if codigo in (404, 410):  # aparelho desinstalou ou cancelou: apaga a assinatura
                banco.apagar("push_assinaturas", {"id": f"eq.{a['id']}"})
                break
            if 200 <= codigo < 300:
                enviados += 1
            else:
                ex.info("Push: o serviço respondeu %s para um aparelho de %s", codigo or "sem resposta", a["email"])
    if enviados:
        ex.info("Push: %d avisos enviados (%s)", enviados, gerencias.NOMES.get(gerencia, gerencia))
        ex.estat["push_enviados"] = enviados
    return enviados


if __name__ == "__main__":  # python -m radar.push: cria as chaves se ainda não existem
    from .config import Config
    from .db import Banco

    c = Config()
    r = garantir_chaves(Banco(c.supabase_url, c.supabase_key))
    print("Chaves de push prontas." if r else "A tabela push_chaves não existe: rode supabase/push.sql primeiro.")
