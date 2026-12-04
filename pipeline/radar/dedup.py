"""Deduplicação: mesma URL (normalizada) ou título muito parecido do mesmo financiador."""
from __future__ import annotations

from dataclasses import dataclass, field

from rapidfuzz import fuzz

from .util import normalizar_titulo

LIMIAR_TITULO = 88
PALAVRAS_GENERICAS = {"edital", "chamada", "call", "for", "proposals", "premio", "de", "da", "do", "the", "of", "2026", "2027"}


def _financiador_norm(f: str | None) -> str:
    return normalizar_titulo(f or "")


def mesmo_financiador(a: str | None, b: str | None) -> bool:
    fa, fb = _financiador_norm(a), _financiador_norm(b)
    if not fa or not fb:
        return True  # sem informação: deixa o título decidir
    return fa == fb or fa in fb or fb in fa or fuzz.token_set_ratio(fa, fb) >= 85


def titulos_parecidos(a: str, b: str) -> bool:
    if not a or not b:
        return False
    # títulos curtos e genéricos ("Edital 2026") não bastam para juntar
    sig_a = {p for p in a.split() if p not in PALAVRAS_GENERICAS}
    sig_b = {p for p in b.split() if p not in PALAVRAS_GENERICAS}
    if len(sig_a) < 2 or len(sig_b) < 2:
        return a == b
    comuns = sig_a & sig_b
    if len(comuns) < min(3, len(sig_a), len(sig_b)):
        return False
    return fuzz.token_set_ratio(a, b) >= LIMIAR_TITULO


@dataclass
class Indice:
    por_url: dict[str, dict] = field(default_factory=dict)
    lista: list[dict] = field(default_factory=list)

    @classmethod
    def de(cls, existentes: list[dict]) -> "Indice":
        idx = cls()
        for o in existentes:
            idx.adicionar(o)
        return idx

    def adicionar(self, o: dict) -> None:
        self.lista.append(o)
        self.por_url[o["url_canonica"]] = o
        for alt in o.get("urls_alternativas") or []:
            self.por_url.setdefault(alt, o)

    def procurar(self, url_canon: str, titulo: str, financiador: str | None) -> dict | None:
        if url_canon in self.por_url:
            return self.por_url[url_canon]
        tn = normalizar_titulo(titulo)
        for o in self.lista:
            if titulos_parecidos(tn, o.get("titulo_normalizado", "")) and mesmo_financiador(financiador, o.get("financiador")):
                return o
        return None
