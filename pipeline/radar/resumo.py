"""Resumo diário: e-mail para a equipe e resumo na página da execução do GitHub Actions.

O e-mail junta três partes: oportunidades novas acima da nota mínima, notícias com nota 5 ("ler hoje")
e um resumo curto, escrito pela IA, das outras notícias do dia.
"""
from __future__ import annotations

import html
import logging
import os
import smtplib
from datetime import date
from email.message import EmailMessage

import httpx

log = logging.getLogger("radar")

ROTULO_TIPO = {"edital": "Edital", "premio": "Prêmio", "sinal": "Sinal"}
ROTULO_ESCOPO = {"federal": "Federal", "estadual": "Estadual", "municipal": "Municipal", "internacional": "Outros países", "indefinido": ""}
MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]

# Paleta da FNP
MARINHO, AZUL, AMARELO, VERDE = "#103758", "#1e4784", "#eeaf19", "#1c8846"
TEXTO_2, LINHA, FUNDO = "#4a5b78", "#dde3ee", "#f4f6fa"
COR_ESCOPO = {"federal": MARINHO, "estadual": "#8a6300", "municipal": VERDE, "internacional": "#7d8ca6", "indefinido": TEXTO_2}
FONTE = "Nunito,'Segoe UI',Helvetica,Arial,sans-serif"


def _valor(o: dict) -> str:
    vmin, vmax, moeda = o.get("valor_min"), o.get("valor_max"), o.get("moeda") or ""
    def f(v):
        return f"{v:,.0f}".replace(",", ".")
    if vmin and vmax and vmin != vmax:
        return f"{moeda} {f(vmin)}–{f(vmax)}".strip()
    if vmax or vmin:
        return f"{moeda} {f(vmax or vmin)}".strip()
    return ""


def _prazo(iso: str | None) -> str:
    if not iso:
        return ""
    try:
        d = date.fromisoformat(iso[:10])
    except ValueError:
        return iso
    return f"prazo {d.day} de {MESES[d.month - 1][:3]}"


def _ordenar(itens: list[dict]) -> list[dict]:
    return sorted(itens, key=lambda o: (o.get("prazo") or "9999-12-31", -int(o.get("nota") or 0)))


def _lugar(n: dict) -> str:
    if n.get("municipio") and n.get("uf"):
        return f"{n['municipio']}, {n['uf']}"
    return n.get("uf") or ""


def dividir_noticias(noticias: list[dict]) -> tuple[list[dict], list[dict]]:
    """Separa as notícias com nota 5 (vão inteiras no e-mail) das outras (entram só no resumo)."""
    ler_hoje = sorted([n for n in noticias if int(n.get("nota") or 0) >= 5], key=lambda n: -int(n.get("ocorrencias") or 1))
    outras = sorted([n for n in noticias if int(n.get("nota") or 0) < 5], key=lambda n: (-int(n.get("nota") or 0), -int(n.get("ocorrencias") or 1)))
    return ler_hoje, outras


# ---------------------------------------------------------------------------------------------- resumo das outras

PROMPT_RESUMO = """Você escreve o fim de um e-mail diário para a equipe de mobilidade da FNP (Frente Nacional de Prefeitas e Prefeitos).
Abaixo estão as notícias de hoje que NÃO são urgentes. Resuma o dia em 3 a 5 frases curtas, em português, cada uma juntando
notícias parecidas (ex.: "Três capitais mexeram em tarifa: ..."). Cite cidades e estados. Não use adjetivos de opinião,
não invente nada e não repita títulos inteiros.

Responda APENAS com JSON: {{"frases": ["...", "..."]}}

NOTÍCIAS:
{lista}
"""


def resumir_outras(cliente: httpx.Client | None, cfg, outras: list[dict]) -> list[str]:
    """Pede à IA um resumo em poucas frases. Se a IA falhar, devolve os títulos mais importantes."""
    if not outras:
        return []
    reserva = [n["titulo"] + (f" ({_lugar(n)})" if _lugar(n) else "") for n in outras[:5]]
    if cliente is None or not getattr(cfg, "llm_key", ""):
        return reserva
    from .triagem import ErroLLM, chamar_llm

    lista = "\n".join(
        f"- [{ROTULO_ESCOPO.get(n.get('escopo') or '', '') or 'sem esfera'}{', ' + _lugar(n) if _lugar(n) else ''}] "
        f"{n['titulo']}: {n.get('resumo') or ''}"
        for n in outras[:40]
    )
    try:
        r = chamar_llm(cliente, cfg.llm_base_url, cfg.llm_key, cfg.modelo_triagem, PROMPT_RESUMO.format(lista=lista), tentativas=2)
    except ErroLLM as e:
        log.warning("Resumo das notícias falhou, uso os títulos: %s", e)
        return reserva
    frases = r.get("frases") if isinstance(r, dict) else None
    frases = [str(f).strip() for f in (frases or []) if str(f).strip()]
    return frases[:6] or reserva


# ---------------------------------------------------------------------------------------------- textos

def assunto(oportunidades: list[dict], ler_hoje: list[dict], outras: list[dict], hoje: date) -> str:
    partes = []
    if oportunidades:
        partes.append(f"{len(oportunidades)} {'oportunidade nova' if len(oportunidades) == 1 else 'oportunidades novas'}")
    if ler_hoje:
        partes.append(f"{len(ler_hoje)} {'notícia para ler hoje' if len(ler_hoje) == 1 else 'notícias para ler hoje'}")
    if not partes and outras:
        partes.append(f"{len(outras)} {'notícia' if len(outras) == 1 else 'notícias'}")
    return f"Radar mobilidade, {hoje.day} de {MESES[hoje.month - 1]}: " + ", ".join(partes)


def markdown(itens: list[dict], estat: dict, noticias: list[dict] | None = None) -> str:
    noticias = noticias or []
    ler_hoje, outras = dividir_noticias(noticias)
    linhas = [
        "## Radar mobilidade",
        "",
        f"Fontes verificadas: {estat.get('fontes_ok', 0)}/{estat.get('fontes', 0)} · "
        f"candidatos avaliados: {estat.get('triados', 0)} · novas oportunidades: {estat.get('novas', 0)} · "
        f"notícias novas: {len(noticias)} · duplicadas: {estat.get('duplicadas', 0)}",
        "",
    ]
    if itens:
        linhas += ["### Oportunidades", "", "| Nota | Tipo | Oportunidade | Financiador | Prazo | Valor |", "|---|---|---|---|---|---|"]
        for o in _ordenar(itens):
            titulo = o["titulo"].replace("|", "/")
            linhas.append(
                f"| {o['nota']} | {ROTULO_TIPO.get(o['tipo'], o['tipo'])} | [{titulo}]({o['url']}) | "
                f"{(o.get('financiador') or '—').replace('|', '/')} | {o.get('prazo') or '—'} | {_valor(o) or '—'} |"
            )
        linhas.append("")
    else:
        linhas += ["Nenhuma oportunidade nova acima da nota mínima hoje.", ""]
    if ler_hoje:
        linhas += ["### Notícias para ler hoje", ""]
        for n in ler_hoje:
            linhas.append(f"- [{n['titulo']}]({n['url']}){' (' + _lugar(n) + ')' if _lugar(n) else ''}")
        linhas.append("")
    if outras:
        linhas.append(f"Outras {len(outras)} notícias no painel.")
    return "\n".join(linhas)


def _secao(titulo: str, conteudo: str, nota: str = "") -> str:
    sub = f'<div style="font:400 13px/1.4 {FONTE};color:{TEXTO_2};margin-top:2px">{html.escape(nota)}</div>' if nota else ""
    return f"""<tr><td style="padding:28px 0 4px">
<div style="font:800 18px/1.3 {FONTE};color:{MARINHO}">{html.escape(titulo)}</div>{sub}
</td></tr>{conteudo}"""


def _meia_lua(cor: str) -> str:
    # Marcador de tipo e esfera do painel (a curva do P da FNP), feito com bordas para funcionar em qualquer leitor de e-mail.
    return (f'<span style="display:inline-block;width:4px;height:7px;border:2px solid {cor};border-left:0;'
            f'border-radius:0 6px 6px 0;margin-right:6px;vertical-align:0"></span>')


def html_email(itens: list[dict], painel_url: str, noticias: list[dict] | None = None, frases: list[str] | None = None,
               hoje: date | None = None) -> str:
    hoje = hoje or date.today()
    noticias = noticias or []
    frases = frases or []
    ler_hoje, outras = dividir_noticias(noticias)
    base = painel_url.rstrip("/") if painel_url else ""
    corpo = []

    if itens:
        blocos = []
        for o in _ordenar(itens):
            meta = " · ".join(x for x in [o.get("financiador") or "", _prazo(o.get("prazo")), _valor(o)] if x)
            cor = {"edital": MARINHO, "premio": "#8a6300", "sinal": VERDE}.get(o["tipo"], MARINHO)
            blocos.append(f"""<tr><td style="padding:14px 0;border-bottom:1px solid {LINHA}">
<div style="font:700 12px/1.4 {FONTE};color:{cor}">{_meia_lua(cor)}{ROTULO_TIPO.get(o['tipo'], o['tipo'])}<span style="color:{TEXTO_2};font-weight:400"> · nota {o['nota']}</span></div>
<a href="{html.escape(o['url'])}" style="display:block;margin-top:4px;font:800 16px/1.35 {FONTE};color:{MARINHO};text-decoration:none">{html.escape(o['titulo'])}</a>
<div style="font:400 13px/1.5 {FONTE};color:{TEXTO_2};margin-top:2px">{html.escape(meta)}</div>
<div style="font:400 14px/1.55 {FONTE};color:#24324a;margin-top:6px">{html.escape(o.get('resumo') or '')}</div>
</td></tr>""")
        corpo.append(_secao("Oportunidades novas", "".join(blocos), "Editais, prêmios e sinais encontrados hoje"))

    if ler_hoje:
        blocos = []
        for n in ler_hoje:
            escopo = n.get("escopo") or "indefinido"
            cor = COR_ESCOPO.get(escopo, TEXTO_2)
            rotulo = " · ".join(x for x in [ROTULO_ESCOPO.get(escopo, ""), _lugar(n), n.get("veiculo") or ""] if x)
            motivo = (f'<div style="margin-top:8px;padding-left:10px;border-left:3px solid {AMARELO};font:400 14px/1.5 {FONTE};color:#24324a">'
                      f'<b>Por que ler:</b> {html.escape(n["motivo"])}</div>') if n.get("motivo") else ""
            blocos.append(f"""<tr><td style="padding:14px 0;border-bottom:1px solid {LINHA}">
<div style="font:700 12px/1.4 {FONTE};color:{cor}">{_meia_lua(cor)}{html.escape(rotulo)}</div>
<a href="{html.escape(n['url'])}" style="display:block;margin-top:4px;font:800 16px/1.35 {FONTE};color:{MARINHO};text-decoration:none">{html.escape(n['titulo'])}</a>
<div style="font:400 14px/1.55 {FONTE};color:#24324a;margin-top:6px">{html.escape(n.get('resumo') or '')}</div>{motivo}
</td></tr>""")
        corpo.append(_secao("Para ler hoje", "".join(blocos), "Notícias com nota 5 na régua da Atualidade"))

    if outras:
        itens_frase = "".join(
            f'<li style="margin:0 0 8px;font:400 14px/1.55 {FONTE};color:#24324a">{html.escape(f)}</li>' for f in frases
        )
        link = (f'<a href="{html.escape(base)}/#atualidade" style="color:{AZUL};font-weight:700">'
                f'Ver as {len(outras)} no painel</a>') if base else f"{len(outras)} no painel"
        conteudo = f"""<tr><td style="padding:10px 0 0">
<ul style="margin:0;padding-left:18px">{itens_frase}</ul>
<div style="font:400 14px/1.5 {FONTE};margin-top:6px">{link}</div>
</td></tr>"""
        corpo.append(_secao("O resto do dia", conteudo, f"{len(outras)} {'notícia' if len(outras) == 1 else 'notícias'} com nota de 2 a 4, resumidas"))

    botao = (f'<a href="{html.escape(base)}" style="display:inline-block;padding:10px 18px;border-radius:99px;background:{MARINHO};'
             f'color:#fff;font:700 14px {FONTE};text-decoration:none">Abrir o Radar mobilidade</a>') if base else ""
    rodape = ("Você recebe este e-mail por ser da equipe do Radar mobilidade. Para parar, abra o painel, clique na sua foto "
              "no canto de cima e desligue “Receber o e-mail diário”.")
    data = f"{hoje.day} de {MESES[hoje.month - 1]} de {hoje.year}"
    return f"""<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;padding:0;background:{FUNDO}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{FUNDO}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border-radius:14px">
<tr><td style="padding:22px 28px;background:{MARINHO};border-radius:14px 14px 0 0">
<div style="font:800 18px/1.2 {FONTE};color:#ffffff">Radar mobilidade</div>
<div style="font:400 13px/1.4 {FONTE};color:#c9d4e6;margin-top:2px">{data}</div>
</td></tr>
<tr><td style="padding:0 28px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{''.join(corpo)}</table></td></tr>
<tr><td style="padding:20px 28px 26px">{botao}
<p style="font:400 12px/1.5 {FONTE};color:{TEXTO_2};margin:18px 0 0">{rodape}</p></td></tr>
</table></td></tr></table></body></html>"""


def escrever_resumo_actions(texto: str) -> None:
    destino = os.environ.get("GITHUB_STEP_SUMMARY")
    if destino:
        with open(destino, "a", encoding="utf-8") as f:
            f.write(texto + "\n")


# ---------------------------------------------------------------------------------------------- envio

def destinatarios(cfg, banco) -> tuple[list[str], str]:
    """Quem recebe: RESUMO_PARA, se estiver preenchido; senão, os membros ativos que não desligaram o e-mail."""
    if cfg.resumo_para:
        return cfg.resumo_para, "lista RESUMO_PARA"
    try:
        linhas = banco.selecionar("membros", {"select": "email", "ativo": "is.true", "recebe_email": "is.true"})
        return sorted({lin["email"] for lin in linhas if lin.get("email")}), "membros da equipe"
    except httpx.HTTPStatusError:
        # Banco sem a coluna recebe_email (equipe.sql ainda não rodado): manda para todos os ativos.
        linhas = banco.selecionar("membros", {"select": "email", "ativo": "is.true"})
        return sorted({lin["email"] for lin in linhas if lin.get("email")}), "membros da equipe (rode supabase/equipe.sql para cada um poder desligar)"


def enviar_email(cfg, para: list[str], assunto_txt: str, texto: str, corpo_html: str) -> bool:
    if not (cfg.smtp_usuario and cfg.smtp_senha and para):
        return False
    msg = EmailMessage()
    msg["Subject"] = assunto_txt
    remetente = getattr(cfg, "smtp_remetente", "") or cfg.smtp_usuario
    msg["From"] = f"Radar mobilidade <{remetente}>"
    # Os endereços vão em cópia oculta: ninguém vê a lista da equipe nem responde para todos.
    msg["To"] = remetente
    msg["Bcc"] = ", ".join(para)
    msg.set_content(texto)
    msg.add_alternative(corpo_html, subtype="html")
    try:
        if int(cfg.smtp_porta) == 465:
            conexao = smtplib.SMTP_SSL(cfg.smtp_host, cfg.smtp_porta, timeout=30)
        else:
            # 587 e 2525 (Brevo e outros serviços): conexão normal que passa a ser cifrada com STARTTLS.
            conexao = smtplib.SMTP(cfg.smtp_host, cfg.smtp_porta, timeout=30)
            conexao.starttls()
        with conexao as s:
            s.login(cfg.smtp_usuario, cfg.smtp_senha)
            s.send_message(msg)
        return True
    except Exception as e:  # noqa: BLE001
        log.error("Falha ao enviar e-mail: %s", e)
        return False
