"""Resumo diário: e-mail para a equipe e resumo na página da execução do GitHub Actions.

O e-mail junta três partes: oportunidades novas acima da nota mínima, notícias com nota 5 ("ler hoje")
e um resumo curto, escrito pela IA, das outras notícias do dia.
"""
from __future__ import annotations

import html
import logging
import os
import re
import smtplib
import unicodedata
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage

import httpx

from . import gerencias, municipios
from .gerencias import AREA, NOMES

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


def _ordenar(itens: list[dict]) -> list[dict]:
    return sorted(itens, key=lambda o: (o.get("prazo") or "9999-12-31", -int(o.get("nota") or 0)))


def _lugar(n: dict) -> str:
    if n.get("municipio") and n.get("uf"):
        return f"{n['municipio']}, {n['uf']}"
    return n.get("uf") or ""


def _selo_fnp(n: dict) -> str:
    """Selo "Recorte FNP" para o e-mail: notícia de município com 80 mil habitantes ou mais."""
    m = municipios.do_recorte(n.get("municipio"), n.get("uf"))
    if not m:
        return ""
    return (f' <span style="display:inline-block;padding:1px 8px;border-radius:99px;background:#fbf1cf;color:#6b4e00;'
            f'font:700 11px/1.5 {FONTE};white-space:nowrap">Recorte FNP</span>')


def dividir_noticias(noticias: list[dict]) -> tuple[list[dict], list[dict]]:
    """Separa as notícias com nota 5 (vão inteiras no e-mail) das outras (entram só no resumo)."""
    ler_hoje = sorted([n for n in noticias if int(n.get("nota") or 0) >= 5], key=lambda n: -int(n.get("ocorrencias") or 1))
    outras = sorted([n for n in noticias if int(n.get("nota") or 0) < 5], key=lambda n: (-int(n.get("nota") or 0), -int(n.get("ocorrencias") or 1)))
    return ler_hoje, outras


# ---------------------------------------------------------------------------------------------- o que entra no e-mail

def ultimo_email_em(banco, gerencia: str) -> str | None:
    """Quando terminou a última rodada que mandou o e-mail diário da gerência (None se nunca)."""
    try:
        linhas = banco.selecionar("execucoes", {
            "select": "terminado_em", "status": "in.(ok,parcial)", "estatisticas->>email_enviado": "eq.1",
            "order": "iniciado_em.desc", **gerencias.filtro(gerencia),
        }, limite=1)
    except Exception:  # noqa: BLE001
        return None
    return linhas[0]["terminado_em"] if linhas and linhas[0].get("terminado_em") else None


def noticias_desde(banco, desde: str | None, gerencia: str, ja_tem: list[dict]) -> list[dict]:
    """Notícias achadas depois do último e-mail (as das rodadas do meio-dia), sem repetir as que já estão na lista."""
    if not desde:
        # Ainda não há rodada marcada como "e-mail enviado" (as de antes desta função): usa as últimas 20 horas,
        # que cobrem a rodada do meio-dia de ontem sem repetir as notícias do e-mail de ontem de manhã.
        desde = (datetime.now(timezone.utc) - timedelta(hours=20)).isoformat()
    limite_dias = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    try:
        linhas = banco.selecionar("noticias", {
            "descoberto_em": f"gte.{max(desde, limite_dias)}", "order": "descoberto_em.desc", **gerencias.filtro(gerencia),
        }, limite=500)
    except Exception:  # noqa: BLE001
        return []
    urls = {n.get("url_canonica") or n.get("url") for n in ja_tem}
    return [n for n in linhas if (n.get("url_canonica") or n.get("url")) not in urls]


# ---------------------------------------------------------------------------------------------- resumo das outras

PROMPT_RESUMO = """Você escreve o fim de um e-mail diário para a equipe de {area} da FNP (Frente Nacional de Prefeitas e Prefeitos).
Abaixo estão as notícias de hoje que NÃO são urgentes. Resuma o dia em 3 a 5 frases curtas, em português, cada uma juntando
notícias parecidas (ex.: "Três capitais mexeram em tarifa: ..."). Cite cidades e estados. Não use adjetivos de opinião,
não invente nada e não repita títulos inteiros.

Responda APENAS com JSON: {{"frases": ["...", "..."]}}

NOTÍCIAS:
{lista}
"""


def resumir_outras(cliente: httpx.Client | None, cfg, outras: list[dict], gerencia: str = "mobilidade") -> list[str]:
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
        r = chamar_llm(cliente, cfg.llm_base_url, cfg.llm_key, cfg.modelo_triagem, PROMPT_RESUMO.format(lista=lista, area=AREA.get(gerencia, AREA["mobilidade"])), tentativas=2)
    except ErroLLM as e:
        log.warning("Resumo das notícias falhou, uso os títulos: %s", e)
        return reserva
    frases = r.get("frases") if isinstance(r, dict) else None
    frases = [str(f).strip() for f in (frases or []) if str(f).strip()]
    return frases[:6] or reserva


# ---------------------------------------------------------------------------------------------- textos

def rotulo(gerencia: str = "mobilidade") -> str:
    return "Radar meio ambiente" if gerencia == "meio_ambiente" else "Radar mobilidade"


def assunto(oportunidades: list[dict], ler_hoje: list[dict], outras: list[dict], hoje: date, gerencia: str = "mobilidade",
            cidades: int = 0) -> str:
    partes = []
    if cidades:
        partes.append(f"{cidades} {'notícia' if cidades == 1 else 'notícias'} das suas cidades")
    if oportunidades:
        partes.append(f"{len(oportunidades)} {'oportunidade nova' if len(oportunidades) == 1 else 'oportunidades novas'}")
    if ler_hoje:
        partes.append(f"{len(ler_hoje)} {'notícia para ler hoje' if len(ler_hoje) == 1 else 'notícias para ler hoje'}")
    if not partes and outras:
        partes.append(f"{len(outras)} {'notícia' if len(outras) == 1 else 'notícias'}")
    return f"{rotulo(gerencia)}, {hoje.day} de {MESES[hoje.month - 1]}: " + ", ".join(partes)


def markdown(itens: list[dict], estat: dict, noticias: list[dict] | None = None, gerencia: str = "mobilidade") -> str:
    noticias = noticias or []
    ler_hoje, outras = dividir_noticias(noticias)
    linhas = [
        f"## {rotulo(gerencia)}",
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


def _secao(titulo: str, nota: str, conteudo: str) -> str:
    return f"""<tr><td class="px" style="padding:30px 32px 6px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font:800 17px/1.3 {FONTE};color:{MARINHO}">{html.escape(titulo)}</td>
<td class="sem-cel" align="right" style="font:400 12px/1.3 {FONTE};color:{TEXTO_2}">{html.escape(nota)}</td>
</tr></table></td></tr>{conteudo}"""


def _barrinhas(nota: int) -> str:
    """A mesma régua do painel: "Nota 4" escrito e cinco tracinhos."""
    return f'<span style="font:400 12px {FONTE};color:{TEXTO_2};margin-right:6px">Nota <b style="color:{MARINHO}">{nota}</b></span>' + "".join(
        f'<span style="display:inline-block;width:9px;height:4px;border-radius:2px;margin-right:2px;'
        f'background:{AMARELO if i <= nota else "#c7d0de"}"></span>'
        for i in range(1, 6)
    )


def _etiqueta(texto: str, cor: str, fundo: str) -> str:
    return (f'<span style="display:inline-block;padding:3px 9px;border-radius:99px;background:{fundo};color:{cor};'
            f'font:700 12px/1.4 {FONTE};margin:0 6px 4px 0">{html.escape(texto)}</span>')


def _cartao(cor: str, conteudo: str) -> str:
    return f"""<tr><td class="px" style="padding:8px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid {LINHA};border-radius:10px">
<tr><td width="4" style="background:{cor};border-radius:10px 0 0 10px;font-size:0;line-height:0">&nbsp;</td>
<td style="padding:14px 18px 15px">{conteudo}</td></tr></table></td></tr>"""


def _prazo_etiqueta(iso: str | None, hoje: date) -> str:
    if not iso:
        return ""
    try:
        d = date.fromisoformat(iso[:10])
    except ValueError:
        return ""
    faltam = (d - hoje).days
    data = f"{d.day} de {MESES[d.month - 1][:3]}"
    if faltam < 0:
        return _etiqueta(f"fechou em {data}", TEXTO_2, FUNDO)
    quando = "fecha hoje" if faltam == 0 else ("fecha amanhã" if faltam == 1 else f"fecha em {faltam} dias")
    urgente = faltam <= 14
    return _etiqueta(f"{quando}, {data}", "#b42318" if urgente else MARINHO, "#fdecea" if urgente else "#e8eef7")


def html_email(itens: list[dict], painel_url: str, noticias: list[dict] | None = None, frases: list[str] | None = None,
               hoje: date | None = None, gerencia: str = "mobilidade", cidades: list[dict] | None = None,
               minhas_cidades: list[str] | None = None) -> str:
    """E-mail do dia. Com `cidades`, abre com a seção "Notícias das suas cidades" (personalizada) e tira essas
    notícias de "Para ler hoje", para não aparecerem duas vezes."""
    hoje = hoje or date.today()
    rot = rotulo(gerencia)
    noticias = noticias or []
    frases = frases or []
    cidades = cidades or []
    ler_hoje, outras = dividir_noticias(noticias)
    if cidades:
        ja = {n["url"] for n in cidades}
        ler_hoje = [n for n in ler_hoje if n["url"] not in ja]
    base = painel_url.rstrip("/") if painel_url else ""
    corpo = []

    # Uma frase no topo diz o que tem no e-mail, sem precisar rolar.
    partes = []
    if cidades:
        partes.append(f"{len(cidades)} {'notícia' if len(cidades) == 1 else 'notícias'} das suas cidades")
    if itens:
        partes.append(f"{len(itens)} {'oportunidade nova' if len(itens) == 1 else 'oportunidades novas'}")
    if ler_hoje:
        partes.append(f"{len(ler_hoje)} {'notícia para ler hoje' if len(ler_hoje) == 1 else 'notícias para ler hoje'}")
    if outras:
        partes.append(f"{len(outras)} {'outra notícia' if len(outras) == 1 else 'outras notícias'} resumidas")
    chamada = (", ".join(partes[:-1]) + " e " + partes[-1]) if len(partes) > 1 else (partes[0] if partes else "Nada novo")
    chamada = chamada[0].upper() + chamada[1:] + "."

    if cidades:
        corpo.append(_secao("Notícias das suas cidades", ", ".join(minhas_cidades or []), _cartoes_cidades(cidades)))

    if itens:
        cartoes = []
        for o in _ordenar(itens):
            cor = {"edital": MARINHO, "premio": AMARELO, "sinal": VERDE}.get(o["tipo"], MARINHO)
            cor_txt = {"edital": MARINHO, "premio": "#8a6300", "sinal": VERDE}.get(o["tipo"], MARINHO)
            etiquetas = _prazo_etiqueta(o.get("prazo"), hoje) + (_etiqueta(_valor(o), MARINHO, "#e8eef7") if _valor(o) else "")
            cartoes.append(_cartao(cor, f"""
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font:700 12px/1.4 {FONTE};color:{cor_txt}">{ROTULO_TIPO.get(o['tipo'], o['tipo'])}<span style="font-weight:400;color:{TEXTO_2}">{' · ' + html.escape(o['financiador']) if o.get('financiador') else ''}</span></td>
<td align="right" style="white-space:nowrap" title="nota {o['nota']} de 5">{_barrinhas(int(o.get('nota') or 0))}</td>
</tr></table>
<a href="{html.escape(o['url'])}" style="display:block;margin:5px 0 0;font:800 17px/1.35 {FONTE};color:{MARINHO};text-decoration:none">{html.escape(o['titulo'])}</a>
<div style="font:400 14px/1.55 {FONTE};color:#33415c;margin:6px 0 0">{html.escape(o.get('resumo') or '')}</div>
{f'<div style="margin-top:10px">{etiquetas}</div>' if etiquetas else ''}"""))
        corpo.append(_secao("Oportunidades novas", "editais, prêmios e sinais", "".join(cartoes)))

    if ler_hoje:
        cartoes = []
        for n in ler_hoje:
            escopo = n.get("escopo") or "indefinido"
            cor = COR_ESCOPO.get(escopo, TEXTO_2)
            barra = {"estadual": AMARELO}.get(escopo, cor)
            lugar = " · ".join(x for x in [_lugar(n), n.get("veiculo") or ""] if x)
            motivo = (f'<div style="margin-top:12px;padding:9px 12px;border-radius:8px;background:#fdf6e3;font:400 14px/1.5 {FONTE};color:#33415c">'
                      f'<b style="color:{MARINHO}">Por que ler:</b> {html.escape(n["motivo"])}</div>') if n.get("motivo") else ""
            cartoes.append(_cartao(barra, f"""
<div style="font:700 12px/1.4 {FONTE};color:{cor}">{html.escape(ROTULO_ESCOPO.get(escopo, '') or 'Notícia')}<span style="font-weight:400;color:{TEXTO_2}">{' · ' + html.escape(lugar) if lugar else ''}</span>{_selo_fnp(n)}</div>
<a href="{html.escape(n['url'])}" style="display:block;margin:5px 0 0;font:800 17px/1.35 {FONTE};color:{MARINHO};text-decoration:none">{html.escape(n['titulo'])}</a>
<div style="font:400 14px/1.55 {FONTE};color:#33415c;margin:6px 0 0">{html.escape(n.get('resumo') or '')}</div>{motivo}"""))
        corpo.append(_secao("Para ler hoje", "notícias com nota 5", "".join(cartoes)))

    if outras:
        linhas = "".join(
            f"""<tr><td width="18" valign="top" style="padding:9px 0 0"><span style="display:block;width:10px;height:4px;border-radius:2px;background:{AMARELO}"></span></td>
<td style="padding:2px 0 8px;font:400 15px/1.55 {FONTE};color:#33415c">{html.escape(f)}</td></tr>"""
            for f in frases
        )
        link = (f'<a href="{html.escape(base)}/#atualidade" style="font:700 14px {FONTE};color:{AZUL};text-decoration:none">'
                f'Ver as {len(outras)} notícias no painel &rsaquo;</a>') if base else ""
        corpo.append(_secao("O resto do dia", f"{len(outras)} notícias de nota 2 a 4", f"""<tr><td class="px" style="padding:8px 32px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{linhas}</table>
<div style="padding:6px 0 0">{link}</div></td></tr>"""))

    logo = (f'<img src="{html.escape(base)}/marca/fnp-logo-email.png" width="132" height="35" alt="FNP" '
            f'style="display:block;border:0;width:132px;height:auto">') if base else f'<b style="font:800 18px {FONTE};color:{MARINHO}">FNP</b>'
    botao = (f'<a href="{html.escape(base)}" style="display:inline-block;padding:12px 22px;border-radius:99px;background:{MARINHO};'
             f'color:#ffffff;font:700 14px {FONTE};text-decoration:none">Abrir o {rot}</a>') if base else ""
    rodape = (f"Você recebe este e-mail por ser da equipe do {rot}. Para parar, abra o painel, clique na sua foto "
              "no canto de cima e desligue “Receber o e-mail diário”.")
    dia_semana = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"][hoje.weekday()]
    data = f"{dia_semana}, {hoje.day} de {MESES[hoje.month - 1]}"
    listra = (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
              f'<td width="70%" style="height:5px;background:{MARINHO};font-size:0;line-height:0;border-radius:12px 0 0 0">&nbsp;</td>'
              f'<td width="15%" style="height:5px;background:{AMARELO};font-size:0;line-height:0">&nbsp;</td>'
              f'<td width="15%" style="height:5px;background:{VERDE};font-size:0;line-height:0;border-radius:0 12px 0 0">&nbsp;</td></tr></table>')
    return f"""<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light"><title>{rot}</title>
<style>@media (max-width:480px){{.px{{padding-left:16px!important;padding-right:16px!important}}.sem-cel{{display:none!important}}}}</style></head>
<body style="margin:0;padding:0;background:{FUNDO}">
<div style="display:none;max-height:0;overflow:hidden">{html.escape(chamada)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{FUNDO}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border-radius:12px">
<tr><td>{listra}</td></tr>
<tr><td class="px" style="padding:22px 32px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="middle">{logo}</td>
<td align="right" valign="middle" style="font:700 13px/1.3 {FONTE};color:{MARINHO}">{rot}<br><span style="font-weight:400;color:{TEXTO_2}">{data}</span></td>
</tr></table></td></tr>
<tr><td class="px" style="padding:26px 32px 4px;border-bottom:1px solid {LINHA}">
<div style="font:800 24px/1.3 {FONTE};color:{MARINHO};padding-bottom:22px">{html.escape(chamada)}</div></td></tr>
{''.join(corpo)}
<tr><td class="px" style="padding:30px 32px 30px">{botao}</td></tr>
<tr><td class="px" style="padding:18px 32px 24px;background:{FUNDO};border-radius:0 0 12px 12px;border-top:1px solid {LINHA}">
<p style="font:400 12px/1.55 {FONTE};color:{TEXTO_2};margin:0">{rodape}</p></td></tr>
</table></td></tr></table></body></html>"""


def escrever_resumo_actions(texto: str) -> None:
    destino = os.environ.get("GITHUB_STEP_SUMMARY")
    if destino:
        with open(destino, "a", encoding="utf-8") as f:
            f.write(texto + "\n")


# ---------------------------------------------------------------------------------------------- cidades de interesse

def _sem_acento(t: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", t.lower()) if unicodedata.category(c) != "Mn")


_CIDADE_UF = re.compile(r"^(?P<nome>.+?)\s*(?:[,/]|\s-\s|\()\s*(?P<uf>[A-Za-z]{2})\s*\)?$")


def separar_cidade(texto: str) -> tuple[str, str]:
    """Divide "Fortaleza, CE", "Fortaleza/CE", "Fortaleza - CE" ou "Fortaleza (CE)" em nome e UF. Sem UF, devolve só o nome."""
    t = (texto or "").strip()
    m = _CIDADE_UF.match(t)
    if m:
        return m.group("nome").strip(), m.group("uf").upper()
    return t, ""


def noticias_das_cidades(noticias: list[dict], cidades: list[str]) -> list[dict]:
    """Notícias que citam alguma das cidades, sem diferenciar acento nem maiúscula. Com a UF ("Fortaleza, CE" ou
    "Fortaleza/CE"), só entram notícias que não digam ser de outro estado."""
    achadas = []
    alvos = []
    for c in cidades:
        nome, uf = separar_cidade(c)
        nome = _sem_acento(nome)
        if nome:
            alvos.append((re.compile(r"(?<![a-z0-9])" + re.escape(nome) + r"(?![a-z0-9])"), uf))
    for n in noticias:
        texto = _sem_acento(" ".join(str(n.get(k) or "") for k in ("titulo", "resumo", "municipio")))
        for padrao, uf in alvos:
            if padrao.search(texto) and (not uf or not n.get("uf") or str(n["uf"]).upper() == uf):
                achadas.append(n)
                break
    return sorted(achadas, key=lambda n: -int(n.get("nota") or 0))


# Palavras do tema que acompanham o nome da cidade na busca: sozinha, "Fortaleza" traz esporte, polícia e fofoca.
TEMA_BUSCA_CIDADE = {
    "mobilidade": '(ônibus OR transporte OR trânsito OR mobilidade OR BRT OR metrô OR tarifa OR ciclovia)',
    "meio_ambiente": '(clima OR resíduos OR saneamento OR drenagem OR enchente OR "qualidade do ar" OR arborização)',
}
MAX_CIDADES_BUSCA = 40


def cidades_para_buscar(banco, gerencia: str = "mobilidade") -> list[str]:
    """Nomes das cidades de interesse de quem recebe os e-mails desta gerência, sem repetir (a mesma cidade em
    duas listas vira uma busca só; "Santa Maria/RS" e "Santa Maria, SC" também, e a UF filtra depois)."""
    try:
        linhas = banco.selecionar("membros", {"select": "email,cidades,gerencias,recebe_email", "ativo": "is.true"})
    except httpx.HTTPStatusError:
        return []
    vistas: dict[str, str] = {}
    for lin in linhas:
        if not lin.get("email") or lin.get("recebe_email") is False:
            continue
        if gerencia not in (lin["gerencias"] if lin.get("gerencias") is not None else ["mobilidade"]):
            continue
        for c in lin.get("cidades") or []:
            nome, _ = separar_cidade(c)
            if nome:
                vistas.setdefault(_sem_acento(nome), nome)
    return sorted(vistas.values(), key=_sem_acento)[:MAX_CIDADES_BUSCA]


def buscas_das_cidades(cidades: list[str], gerencia: str = "mobilidade") -> list[dict]:
    """Uma busca do Google Notícias por cidade: o nome entre aspas somado às palavras do tema da gerência."""
    tema = TEMA_BUSCA_CIDADE.get(gerencia, TEMA_BUSCA_CIDADE["mobilidade"])
    return [
        {"id": None, "consulta": f'"{c}" {tema}', "motor": "google_news", "idioma": "pt", "secao": "atualidade", "gerencia": gerencia}
        for c in cidades
    ]


def pessoas_com_cidades(cfg, banco, gerencia: str = "mobilidade") -> list[dict]:
    """Quem escolheu cidades de interesse, não desligou o e-mail e recebe os e-mails desta gerência. Sem a coluna "cidades" (cidades.sql não rodado), ninguém."""
    if cfg.resumo_para:
        return []
    try:
        linhas = banco.selecionar("membros", {"select": "email,cidades,gerencias,recebe_email", "ativo": "is.true"})
    except httpx.HTTPStatusError:
        return []
    return [
        {"email": lin["email"], "cidades": lin["cidades"]}
        for lin in linhas
        if lin.get("email") and lin.get("cidades") and lin.get("recebe_email") is not False
        and gerencia in (lin["gerencias"] if lin.get("gerencias") is not None else ["mobilidade"])
    ]


def _cartoes_cidades(noticias: list[dict]) -> str:
    cartoes = []
    for n in noticias:
        lugar = " · ".join(x for x in [_lugar(n), n.get("veiculo") or ""] if x)
        cartoes.append(_cartao(VERDE, f"""
<div style="font:700 12px/1.4 {FONTE};color:{VERDE}">Notícia<span style="font-weight:400;color:{TEXTO_2}">{' · ' + html.escape(lugar) if lugar else ''}</span>{_selo_fnp(n)}</div>
<a href="{html.escape(n['url'])}" style="display:block;margin:5px 0 0;font:800 17px/1.35 {FONTE};color:{MARINHO};text-decoration:none">{html.escape(n['titulo'])}</a>
<div style="font:400 14px/1.55 {FONTE};color:#33415c;margin:6px 0 0">{html.escape(n.get('resumo') or '')}</div>"""))
    return "".join(cartoes)


def html_cidades(noticias: list[dict], cidades: list[str], painel_url: str, hoje: date | None = None) -> str:
    hoje = hoje or date.today()
    base = painel_url.rstrip("/") if painel_url else ""
    lista = ", ".join(cidades)
    cartoes = [_cartoes_cidades(noticias)]
    chamada = f"{len(noticias)} {'notícia nova cita' if len(noticias) == 1 else 'notícias novas citam'} as suas cidades."
    botao = (f'<a href="{html.escape(base)}" style="display:inline-block;padding:12px 22px;border-radius:99px;background:{MARINHO};'
             f'color:#ffffff;font:700 14px {FONTE};text-decoration:none">Abrir o radar</a>') if base else ""
    return f"""<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light"><title>Notícias das suas cidades</title>
<style>@media (max-width:480px){{.px{{padding-left:16px!important;padding-right:16px!important}}.sem-cel{{display:none!important}}}}</style></head>
<body style="margin:0;padding:0;background:{FUNDO}">
<div style="display:none;max-height:0;overflow:hidden">{html.escape(chamada)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{FUNDO}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border-radius:12px">
<tr><td class="px" style="padding:26px 32px 4px;border-bottom:1px solid {LINHA}">
<div style="font:800 24px/1.3 {FONTE};color:{MARINHO}">{html.escape(chamada)}</div>
<div style="font:400 14px/1.5 {FONTE};color:{TEXTO_2};padding:6px 0 22px">Suas cidades: {html.escape(lista)}</div></td></tr>
{_secao("Notícias das suas cidades", f"{hoje.day} de {MESES[hoje.month - 1]}", "".join(cartoes))}
<tr><td class="px" style="padding:30px 32px 30px">{botao}</td></tr>
<tr><td class="px" style="padding:18px 32px 24px;background:{FUNDO};border-radius:0 0 12px 12px;border-top:1px solid {LINHA}">
<p style="font:400 12px/1.55 {FONTE};color:{TEXTO_2};margin:0">Você recebe este aviso porque escolheu cidades de interesse. Para mudar a lista, abra o painel e clique na sua foto no canto de cima.</p></td></tr>
</table></td></tr></table></body></html>"""


def texto_com_cidades(texto: str, achadas: list[dict]) -> str:
    """Versão em texto do e-mail do dia com a seção das cidades na frente."""
    return "### Notícias das suas cidades\n\n" + texto_cidades(achadas) + "\n\n" + texto


def texto_cidades(noticias: list[dict]) -> str:
    return "\n".join(f"- {n['titulo']}{' (' + _lugar(n) + ')' if _lugar(n) else ''}: {n['url']}" for n in noticias)


# ---------------------------------------------------------------------------------------------- envio

def destinatarios(cfg, banco, gerencia: str = "mobilidade") -> tuple[list[str], str]:
    """Quem recebe o e-mail desta gerência: RESUMO_PARA, se estiver preenchido; senão, os membros ativos que
    pertencem à gerência e não desligaram o e-mail. Quem é das duas gerências recebe os dois e-mails."""
    if cfg.resumo_para:
        return cfg.resumo_para, "lista RESUMO_PARA"
    base = {"select": "email,gerencias,recebe_email", "ativo": "is.true"}
    try:
        linhas = banco.selecionar("membros", base)
    except httpx.HTTPStatusError:
        # Banco sem as colunas novas (equipe.sql e gerencias.sql ainda não rodados): vai o que der.
        try:
            linhas = banco.selecionar("membros", {"select": "email,recebe_email", "ativo": "is.true"})
        except httpx.HTTPStatusError:
            linhas = banco.selecionar("membros", {"select": "email", "ativo": "is.true"})
    para = set()
    for lin in linhas:
        if not lin.get("email") or lin.get("recebe_email") is False:
            continue
        # Sem a coluna "gerencias", a pessoa conta como da gerência de mobilidade. Lista vazia: não quer nenhum e-mail.
        suas = lin["gerencias"] if lin.get("gerencias") is not None else ["mobilidade"]
        if gerencia in suas:
            para.add(lin["email"])
    return sorted(para), f"membros da gerência de {NOMES.get(gerencia, gerencia).lower()}"


def enviar_email(cfg, para: list[str], assunto_txt: str, texto: str, corpo_html: str, gerencia: str = "mobilidade") -> bool:
    if not (cfg.smtp_usuario and cfg.smtp_senha and para):
        return False
    msg = EmailMessage()
    msg["Subject"] = assunto_txt
    remetente = getattr(cfg, "smtp_remetente", "") or cfg.smtp_usuario
    msg["From"] = f"{rotulo(gerencia)} <{remetente}>"
    # Os destinatários aparecem no campo "Para" para a equipe ver quem recebe. O endereço remetente não entra aí:
    # senão a conta que envia receberia uma cópia de todo e-mail, de todas as gerências e dos avisos de cidades.
    msg["To"] = ", ".join(para)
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
            s.send_message(msg, to_addrs=para)
        return True
    except Exception as e:  # noqa: BLE001
        log.error("Falha ao enviar e-mail: %s", e)
        return False
