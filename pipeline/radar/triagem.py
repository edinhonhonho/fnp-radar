"""Triagem com modelo de linguagem: classifica, resume e dá nota a cada candidato."""
from __future__ import annotations

import json
import logging
import re
import time
from datetime import date

import httpx

log = logging.getLogger("radar")

TIPOS = {"edital", "premio", "sinal", "nenhum"}
ELEGIVEIS = {
    "prefeituras", "consorcios_redes_municipais", "governos_estaduais", "governo_federal", "osc",
    "academia", "empresas", "startups", "pessoas", "nao_informado",
}
TEMAS = {
    "transporte_coletivo", "seguranca_viaria", "mobilidade_ativa", "clima_transporte", "eletromobilidade",
    "dados_tecnologia", "planejamento_urbano", "logistica_urbana", "clima_cidades", "outro",
}
from .gerencias import AREA, PERGUNTA_SINAL, TEMAS_TODOS
from .gerencias import TEMAS as TEMAS_GER

ABRANGENCIAS = {"brasil", "america_latina", "sul_global", "global", "outro_pais", "indefinida"}

INSTRUCOES = """Você faz a triagem de oportunidades de financiamento para uma equipe de {area}.

PERFIL DA EQUIPE (use como régua para a nota):
{perfil}

Hoje é {hoje}. Para cada item abaixo, decida o que ele é e responda APENAS com JSON no formato:
{{"itens": [{{
  "id": "<id do item>",
  "tipo": "edital" | "premio" | "sinal" | "nenhum",
  "titulo": "nome curto e claro da oportunidade, em português",
  "financiador": "quem paga ou organiza (ou null)",
  "resumo": "2 frases em português: o que financia e para quem",
  "elegiveis": [lista entre: {elegiveis}],
  "abrangencia": uma entre: {abrangencias},
  "valor_min": número ou null, "valor_max": número ou null, "moeda": "USD" | "BRL" | "EUR" | ... | null,
  "prazo": "AAAA-MM-DD" ou null,
  "temas": [lista entre: {temas}],
  "nota": 0 a 5,
  "justificativa": "1 frase explicando a nota",
  "idioma": "pt" | "en" | "es"
}}]}}

Regras:
- "edital": chamada, edital, call for proposals, convocatoria, fundo com inscrição, aceleradora, desafio com financiamento.
- "premio": prêmio ou reconhecimento com inscrição.
- "sinal": um FINANCIADOR (fundação, banco de desenvolvimento, empresa, governo como financiador, organismo internacional) anuncia
  programa, fundo ou linha de crédito novo, rodada futura, nova cidade-alvo, parceria ou compromisso de investimento em cidades,
  ainda sem inscrição aberta. A pergunta é: {pergunta}
- "nenhum": página genérica, licitação de compra pública, vaga de emprego, evento sem financiamento, e também notícia de
  política pública sem financiador (lei, obra, tarifa, dado de trânsito, ação de prefeitura): essas vão para outra seção.
- Nota 5 = encaixe perfeito no perfil e aberto; 4 = forte; 3 = vale olhar; 2 = periférico; 0-1 = irrelevante.
- Prazo já vencido: tipo continua, mas nota no máximo 1 (salvo se houver nova rodada prevista: aí é "sinal").
- Não invente valores, prazos ou elegibilidade: se o texto não diz, use null ou "nao_informado".
- Seja cético com agregadores: confira se o Brasil é elegível.

ITENS:
{itens}
"""


class ErroLLM(Exception):
    pass


def _montar_itens(lote: list[dict]) -> str:
    partes = []
    for item in lote:
        partes.append(
            f"--- id: {item['id']}\nURL: {item['url']}\nTítulo da página: {item.get('titulo') or '(sem título)'}\n"
            f"Pista de financiador: {item.get('financiador') or '(nenhuma)'}\n"
            f"Texto: {item.get('texto') or '(sem texto)'}\n"
        )
    return "\n".join(partes)


class ErroConfigLLM(Exception):
    pass


def chamar_llm(cliente: httpx.Client, base_url: str, chave: str, modelo: str, prompt: str, tentativas: int = 4) -> dict:
    corpo = {
        "model": modelo,
        "messages": [{"role": "user", "content": prompt}],
        "response_format": {"type": "json_object"},
    }
    espera = 15.0
    for tentativa in range(1, tentativas + 1):
        try:
            r = cliente.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {chave}"},
                json=corpo,
                timeout=120,
            )
            if r.status_code == 429 or r.status_code >= 500:
                raise ErroLLM(f"HTTP {r.status_code}: {r.text[:200]}")
            if r.status_code >= 400:
                # Erro de configuração (modelo inexistente, chave inválida): não adianta repetir.
                raise ErroConfigLLM(f"HTTP {r.status_code} do modelo {modelo}: {r.text[:300]}")
            conteudo = r.json()["choices"][0]["message"]["content"]
            return interpretar_json(conteudo)
        except (ErroLLM, httpx.TransportError, ValueError, KeyError) as e:
            if tentativa == tentativas:
                raise ErroLLM(str(e)) from e
            log.warning("LLM falhou (%s), tentando de novo em %.0fs", e, espera)
            time.sleep(espera)
            espera *= 2
    raise ErroLLM("sem resposta")


def interpretar_json(conteudo: str) -> dict:
    conteudo = (conteudo or "").strip()
    conteudo = re.sub(r"^```(?:json)?\s*|\s*```$", "", conteudo)
    try:
        return json.loads(conteudo)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", conteudo, re.S)
        if not m:
            raise ValueError("resposta sem JSON")
        return json.loads(m.group(0))


def _num(v):
    if v is None or v == "":
        return None
    try:
        return float(str(v).replace(",", "").replace("_", ""))
    except ValueError:
        return None


def _data(v) -> str | None:
    if not v or not isinstance(v, str):
        return None
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", v.strip())
    if not m:
        return None
    try:
        return date(int(m[1]), int(m[2]), int(m[3])).isoformat()
    except ValueError:
        return None


def validar_item(bruto: dict) -> dict:
    """Garante que o que o modelo devolveu cabe no banco."""
    tipo = str(bruto.get("tipo", "nenhum")).lower().strip()
    tipo = {"prêmio": "premio", "prize": "premio", "award": "premio", "call": "edital"}.get(tipo, tipo)
    if tipo not in TIPOS:
        tipo = "nenhum"
    try:
        nota = max(0, min(5, int(round(float(bruto.get("nota", 0))))))
    except (TypeError, ValueError):
        nota = 0
    elegiveis = [e for e in (bruto.get("elegiveis") or []) if e in ELEGIVEIS]
    temas = [t for t in (bruto.get("temas") or []) if t in TEMAS_TODOS]
    abr = bruto.get("abrangencia")
    vmin, vmax = _num(bruto.get("valor_min")), _num(bruto.get("valor_max"))
    if vmin and vmax and vmin > vmax:
        vmin, vmax = vmax, vmin
    return {
        "id": str(bruto.get("id", "")),
        "tipo": tipo,
        "titulo": (bruto.get("titulo") or "").strip()[:300],
        "financiador": (bruto.get("financiador") or None) and str(bruto["financiador"]).strip()[:200],
        "resumo": (bruto.get("resumo") or "").strip()[:1200],
        "elegiveis": elegiveis,
        "abrangencia": abr if abr in ABRANGENCIAS else "indefinida",
        "valor_min": vmin,
        "valor_max": vmax,
        "moeda": (str(bruto.get("moeda")).upper()[:5] if bruto.get("moeda") else None),
        "prazo": _data(bruto.get("prazo")),
        "temas": temas,
        "nota": nota,
        "justificativa": (bruto.get("justificativa") or "").strip()[:500],
        "idioma": bruto.get("idioma") if bruto.get("idioma") in ("pt", "en", "es") else None,
    }


def triar_lote(cliente: httpx.Client, cfg, perfil: str, lote: list[dict], hoje: str, gerencia: str = "mobilidade") -> dict[str, dict]:
    prompt = INSTRUCOES.format(
        area=AREA.get(gerencia, AREA["mobilidade"]),
        pergunta=PERGUNTA_SINAL.get(gerencia, PERGUNTA_SINAL["mobilidade"]),
        perfil=perfil,
        hoje=hoje,
        elegiveis=", ".join(sorted(ELEGIVEIS)),
        abrangencias=", ".join(sorted(ABRANGENCIAS)),
        temas=", ".join(sorted(TEMAS_GER.get(gerencia, TEMAS))),
        itens=_montar_itens(lote),
    )
    resposta = chamar_llm(cliente, cfg.llm_base_url, cfg.llm_key, cfg.modelo_triagem, prompt)
    itens = resposta.get("itens") if isinstance(resposta, dict) else None
    if itens is None and isinstance(resposta, list):
        itens = resposta
    saida = {}
    for bruto in itens or []:
        if isinstance(bruto, dict):
            v = validar_item(bruto)
            if v["id"]:
                saida[v["id"]] = v
    return saida
