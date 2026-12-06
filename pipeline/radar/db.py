"""Acesso mínimo ao Supabase pela API REST (PostgREST), com a service key."""
from __future__ import annotations

from typing import Any

import httpx


class Banco:
    def __init__(self, url: str, chave: str, cliente: httpx.Client | None = None):
        self.base = f"{url}/rest/v1"
        self.c = cliente or httpx.Client(
            timeout=60,
            headers={
                "apikey": chave,
                "Authorization": f"Bearer {chave}",
                "Content-Type": "application/json",
            },
        )

    # -- leitura -------------------------------------------------------------
    def selecionar(self, tabela: str, params: dict[str, str] | None = None, limite: int = 10000) -> list[dict]:
        linhas: list[dict] = []
        passo = 1000
        inicio = 0
        while inicio < limite:
            fim = min(inicio + passo, limite) - 1
            r = self.c.get(
                f"{self.base}/{tabela}",
                params={"select": "*", **(params or {})},
                headers={"Range-Unit": "items", "Range": f"{inicio}-{fim}"},
            )
            r.raise_for_status()
            lote = r.json()
            linhas.extend(lote)
            if len(lote) < (fim - inicio + 1):
                break
            inicio = fim + 1
        return linhas

    # -- escrita -------------------------------------------------------------
    def inserir(self, tabela: str, linhas: list[dict] | dict, retornar: bool = True) -> list[dict]:
        r = self.c.post(
            f"{self.base}/{tabela}",
            json=linhas,
            headers={"Prefer": "return=representation" if retornar else "return=minimal"},
        )
        r.raise_for_status()
        return r.json() if retornar else []

    def upsert(self, tabela: str, linhas: list[dict], conflito: str) -> None:
        if not linhas:
            return
        r = self.c.post(
            f"{self.base}/{tabela}",
            params={"on_conflict": conflito},
            json=linhas,
            headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
        )
        r.raise_for_status()

    def apagar(self, tabela: str, filtro: dict[str, str]) -> None:
        r = self.c.delete(f"{self.base}/{tabela}", params=filtro, headers={"Prefer": "return=minimal"})
        r.raise_for_status()

    def atualizar(self, tabela: str, filtro: dict[str, str], valores: dict[str, Any]) -> None:
        r = self.c.patch(f"{self.base}/{tabela}", params=filtro, json=valores, headers={"Prefer": "return=minimal"})
        r.raise_for_status()


def inserir_tolerante(banco, tabela: str, linha: dict, opcionais: tuple[str, ...], ausentes: set[str], aviso=None, retornar: bool = True) -> list[dict]:
    """Insere a linha; se o banco ainda não tem alguma coluna opcional (SQL novo ainda não rodado), grava sem ela.
    `ausentes` guarda as colunas já descobertas como faltando, para não repetir o erro."""
    import httpx

    while True:
        corpo = {k: v for k, v in linha.items() if k not in ausentes}
        try:
            return banco.inserir(tabela, corpo, retornar=retornar)
        except httpx.HTTPStatusError as e:
            faltando = next((c for c in opcionais if c in corpo and c in e.response.text), None)
            if not faltando:
                raise
            ausentes.add(faltando)
            if aviso:
                aviso(f"coluna {faltando} não existe em {tabela}; rode supabase/imagens.sql para guardar as fotos de capa.")
