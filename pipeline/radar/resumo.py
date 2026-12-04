"""Resumo diário: e-mail (opcional) e resumo na página da execução do GitHub Actions."""
from __future__ import annotations

import html
import logging
import os
import smtplib
from email.message import EmailMessage

log = logging.getLogger("radar")

ROTULO_TIPO = {"edital": "Edital", "premio": "Prêmio", "sinal": "Sinal"}


def _valor(o: dict) -> str:
    vmin, vmax, moeda = o.get("valor_min"), o.get("valor_max"), o.get("moeda") or ""
    def f(v):
        return f"{v:,.0f}".replace(",", ".")
    if vmin and vmax and vmin != vmax:
        return f"{moeda} {f(vmin)}–{f(vmax)}".strip()
    if vmax or vmin:
        return f"{moeda} {f(vmax or vmin)}".strip()
    return ""


def _ordenar(itens: list[dict]) -> list[dict]:
    return sorted(itens, key=lambda o: (o.get("prazo") or "9999-12-31", -int(o.get("nota") or 0)))


def markdown(itens: list[dict], estat: dict) -> str:
    linhas = [
        "## Radar de editais de mobilidade",
        "",
        f"Fontes verificadas: {estat.get('fontes_ok', 0)}/{estat.get('fontes', 0)} · "
        f"candidatos avaliados: {estat.get('triados', 0)} · novas oportunidades: {estat.get('novas', 0)} · "
        f"duplicadas: {estat.get('duplicadas', 0)}",
        "",
    ]
    if not itens:
        linhas.append("Nada novo acima da nota mínima hoje.")
        return "\n".join(linhas)
    linhas += ["| Nota | Tipo | Oportunidade | Financiador | Prazo | Valor |", "|---|---|---|---|---|---|"]
    for o in _ordenar(itens):
        titulo = o["titulo"].replace("|", "/")
        linhas.append(
            f"| {o['nota']} | {ROTULO_TIPO.get(o['tipo'], o['tipo'])} | [{titulo}]({o['url']}) | "
            f"{(o.get('financiador') or '—').replace('|', '/')} | {o.get('prazo') or '—'} | {_valor(o) or '—'} |"
        )
    return "\n".join(linhas)


def html_email(itens: list[dict], painel_url: str) -> str:
    blocos = []
    for o in _ordenar(itens):
        meta = " · ".join(
            x for x in [
                ROTULO_TIPO.get(o["tipo"], o["tipo"]),
                o.get("financiador") or "",
                f"prazo {o['prazo']}" if o.get("prazo") else "",
                _valor(o),
                f"nota {o['nota']}/5",
            ] if x
        )
        blocos.append(
            f"""<tr><td style="padding:14px 0;border-bottom:1px solid #e6e6e1">
<a href="{html.escape(o['url'])}" style="font:600 16px/1.35 Georgia,serif;color:#111;text-decoration:none">{html.escape(o['titulo'])}</a>
<div style="font:12px/1.5 Helvetica,Arial,sans-serif;color:#6b6b63;margin-top:4px;text-transform:uppercase;letter-spacing:.04em">{html.escape(meta)}</div>
<div style="font:14px/1.5 Helvetica,Arial,sans-serif;color:#2b2b27;margin-top:6px">{html.escape(o.get('resumo') or '')}</div>
</td></tr>"""
        )
    link = f'<p style="font:14px Helvetica,Arial,sans-serif"><a href="{html.escape(painel_url)}">Abrir o painel</a></p>' if painel_url else ""
    return f"""<div style="max-width:640px;margin:0 auto;padding:24px;background:#fafaf7">
<div style="font:700 12px Helvetica,Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#d4401f">Radar de editais · mobilidade</div>
<h1 style="font:600 26px/1.2 Georgia,serif;margin:8px 0 16px">{len(itens)} oportunidade{'s' if len(itens) != 1 else ''} nova{'s' if len(itens) != 1 else ''} hoje</h1>
<table style="width:100%;border-collapse:collapse">{''.join(blocos)}</table>{link}</div>"""


def escrever_resumo_actions(texto: str) -> None:
    destino = os.environ.get("GITHUB_STEP_SUMMARY")
    if destino:
        with open(destino, "a", encoding="utf-8") as f:
            f.write(texto + "\n")


def enviar_email(cfg, itens: list[dict]) -> bool:
    if not (cfg.smtp_usuario and cfg.smtp_senha and cfg.resumo_para) or not itens:
        return False
    msg = EmailMessage()
    msg["Subject"] = f"Radar de editais: {len(itens)} nova(s) oportunidade(s)"
    msg["From"] = cfg.smtp_usuario
    msg["To"] = ", ".join(cfg.resumo_para)
    msg.set_content(markdown(itens, {}))
    msg.add_alternative(html_email(itens, cfg.painel_url), subtype="html")
    try:
        with smtplib.SMTP_SSL(cfg.smtp_host, cfg.smtp_porta, timeout=30) as s:
            s.login(cfg.smtp_usuario, cfg.smtp_senha)
            s.send_message(msg)
        return True
    except Exception as e:  # noqa: BLE001
        log.error("Falha ao enviar e-mail: %s", e)
        return False
