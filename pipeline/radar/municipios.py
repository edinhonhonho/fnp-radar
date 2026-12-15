"""Municípios do recorte da FNP: 80 mil habitantes ou mais, pela estimativa de população mais recente do IBGE.

A lista fica em dados/municipios_fnp.json e é renovada por pipeline/atualizar_municipios.py
(o GitHub roda esse script todo mês e guarda o resultado, então a lista acompanha a estimativa nova do IBGE).
"""
from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

ARQUIVO = Path(__file__).parent / "dados" / "municipios_fnp.json"
LIMITE = 80_000


def sem_acento(texto: str) -> str:
    base = unicodedata.normalize("NFKD", texto or "")
    return re.sub(r"\s+", " ", "".join(c for c in base if not unicodedata.combining(c)).lower()).strip()


def chave(municipio: str | None, uf: str | None) -> str:
    """UF + nome sem acento. Tira o ', UF' e o 'município de' que a IA às vezes deixa no nome."""
    nome = sem_acento(municipio or "")
    nome = re.sub(r"^(municipio|cidade) de ", "", nome)
    nome = re.sub(r"\s*[,/(-]\s*[a-z]{2}\)?$", "", nome)
    return f"{(uf or '').upper()}|{nome}"


@lru_cache(maxsize=1)
def carregar() -> dict:
    try:
        dados = json.loads(ARQUIVO.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"ano": None, "municipios": []}
    return dados


@lru_cache(maxsize=1)
def _indice() -> dict[str, dict]:
    return {chave(m["nome"], m["uf"]): m for m in carregar().get("municipios", [])}


def do_recorte(municipio: str | None, uf: str | None) -> dict | None:
    """Devolve o município (com a população) se ele tem 80 mil habitantes ou mais; senão None."""
    if not municipio or not uf:
        return None
    return _indice().get(chave(municipio, uf))


def ano() -> int | None:
    return carregar().get("ano")


def rotulo(municipio: str | None, uf: str | None) -> str | None:
    """Texto curto para a marcação, ou None se o município está fora do recorte."""
    m = do_recorte(municipio, uf)
    if not m:
        return None
    return f"Recorte FNP · {m['populacao']:,}".replace(",", ".") + f" hab. ({ano()})" if ano() else "Recorte FNP"
