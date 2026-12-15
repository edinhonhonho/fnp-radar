"""Baixa a estimativa de população mais recente do IBGE e grava a lista de municípios com 80 mil habitantes ou mais.

Uso: python atualizar_municipios.py   (precisa de internet; o GitHub Actions roda todo mês)
Escreve pipeline/radar/dados/municipios_fnp.json e painel/src/municipiosFnp.json (o painel usa a mesma lista).
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import httpx

TABELA = 6579  # Estimativas de população (IBGE, SIDRA)
VARIAVEL = 9324  # População residente estimada
LIMITE = 80_000
RAIZ = Path(__file__).resolve().parent.parent
SAIDAS = [RAIZ / "pipeline" / "radar" / "dados" / "municipios_fnp.json", RAIZ / "painel" / "src" / "municipiosFnp.json"]
BASE = "https://servicodados.ibge.gov.br/api/v3/agregados"


def periodo_mais_recente(c: httpx.Client) -> str:
    r = c.get(f"{BASE}/{TABELA}/periodos", timeout=60)
    r.raise_for_status()
    anos = [str(p["id"]) for p in r.json()]
    return max(anos, key=lambda a: int(re.sub(r"\D", "", a) or 0))


def baixar(c: httpx.Client, periodo: str) -> list[dict]:
    r = c.get(f"{BASE}/{TABELA}/periodos/{periodo}/variaveis/{VARIAVEL}", params={"localidades": "N6[all]"}, timeout=180)
    r.raise_for_status()
    return r.json()


def extrair(bruto: list[dict], periodo: str) -> list[dict]:
    """Do JSON do IBGE para [{ibge, nome, uf, populacao}] só com quem tem LIMITE habitantes ou mais."""
    saida = []
    for resultado in bruto[0]["resultados"]:
        for s in resultado["series"]:
            loc = s["localidade"]
            valor = s["serie"].get(periodo)
            if not valor or not str(valor).isdigit():
                continue
            nome = loc["nome"]
            m = re.match(r"^(.*?)\s*[-(]\s*([A-Z]{2})\)?$", nome)  # "Campinas - SP" ou "Campinas (SP)"
            if not m:
                continue
            populacao = int(valor)
            if populacao >= LIMITE:
                saida.append({"ibge": str(loc["id"]), "nome": m.group(1).strip(), "uf": m.group(2), "populacao": populacao})
    return sorted(saida, key=lambda x: -x["populacao"])


def main() -> int:
    with httpx.Client(follow_redirects=True) as c:
        periodo = periodo_mais_recente(c)
        municipios = extrair(baixar(c, periodo), periodo)
    if len(municipios) < 250:  # o Brasil tem cerca de 330; menos que isso é resposta quebrada
        print(f"Resposta estranha: só {len(municipios)} municípios com {LIMITE} habitantes ou mais.", file=sys.stderr)
        return 1
    dados = {
        "ano": int(re.sub(r"\D", "", periodo)[:4]),
        "fonte": f"IBGE, estimativas da população (tabela {TABELA})",
        "limite": LIMITE,
        "municipios": municipios,
    }
    texto = json.dumps(dados, ensure_ascii=False, indent=1) + "\n"
    for caminho in SAIDAS:
        caminho.parent.mkdir(parents=True, exist_ok=True)
        caminho.write_text(texto, encoding="utf-8")
    print(f"{len(municipios)} municípios com {LIMITE:,} habitantes ou mais (estimativa {dados['ano']}).".replace(",", "."))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
