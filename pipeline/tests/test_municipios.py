import json

from radar import municipios


def test_chave_ignora_acento_uf_no_nome_e_prefixo():
    assert municipios.chave("São Paulo", "sp") == "SP|sao paulo"
    assert municipios.chave("Município de Campinas", "SP") == "SP|campinas"
    assert municipios.chave("Campinas, SP", "SP") == "SP|campinas"


def test_so_entra_no_recorte_quem_tem_80_mil_ou_mais_e_a_mesma_uf(tmp_path, monkeypatch):
    arq = tmp_path / "m.json"
    arq.write_text(json.dumps({"ano": 2025, "municipios": [
        {"ibge": "3509502", "nome": "Campinas", "uf": "SP", "populacao": 1_185_000},
        {"ibge": "4305108", "nome": "Caxias do Sul", "uf": "RS", "populacao": 531_000},
    ]}), encoding="utf-8")
    monkeypatch.setattr(municipios, "ARQUIVO", arq)
    municipios.carregar.cache_clear()
    municipios._indice.cache_clear()
    assert municipios.do_recorte("Campinas", "SP")["populacao"] == 1_185_000
    assert municipios.do_recorte("campinas", "MG") is None      # outra UF
    assert municipios.do_recorte("Santa Luzia", "MG") is None    # fora da lista
    assert municipios.do_recorte("Campinas", None) is None
    assert municipios.rotulo("Caxias do Sul", "RS") == "Recorte FNP · 531.000 hab. (2025)"
    municipios.carregar.cache_clear()
    municipios._indice.cache_clear()


def test_extrair_pega_o_formato_do_ibge_e_corta_em_80_mil():
    import sys
    sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))
    from atualizar_municipios import extrair

    bruto = [{"resultados": [{"series": [
        {"localidade": {"id": "3509502", "nome": "Campinas - SP"}, "serie": {"2025": "1185000"}},
        {"localidade": {"id": "3100104", "nome": "Abadia dos Dourados (MG)"}, "serie": {"2025": "6800"}},
        {"localidade": {"id": "3304557", "nome": "Rio de Janeiro - RJ"}, "serie": {"2025": "6730000"}},
        {"localidade": {"id": "1", "nome": "Sem dado - AC"}, "serie": {"2025": "..."}},
    ]}]}]
    saida = extrair(bruto, "2025")
    assert [m["nome"] for m in saida] == ["Rio de Janeiro", "Campinas"]
    assert saida[1]["uf"] == "SP" and saida[1]["populacao"] == 1185000


def test_selo_fnp_aparece_no_email_so_para_municipio_do_recorte():
    from radar import resumo

    municipios.carregar.cache_clear(); municipios._indice.cache_clear()
    assert "Recorte FNP" in resumo._selo_fnp({"municipio": "Fortaleza", "uf": "CE"})
    assert resumo._selo_fnp({"municipio": "Abadia dos Dourados", "uf": "MG"}) == ""
    assert resumo._selo_fnp({"municipio": None, "uf": "CE"}) == ""
