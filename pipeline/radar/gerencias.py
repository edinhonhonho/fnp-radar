"""As duas gerências da Coordenação de Mobilidade Urbana e Meio Ambiente da FNP.

Cada uma tem as próprias fontes, buscas, régua de avaliação, notícias, oportunidades e e-mail diário.
O robô roda uma vez para cada gerência; o painel mostra uma de cada vez."""
from __future__ import annotations

GERENCIAS = ("mobilidade", "meio_ambiente")
NOMES = {"mobilidade": "Mobilidade urbana", "meio_ambiente": "Meio ambiente"}
# Prefixo que separa o que cada gerência já viu (tabela vistos): a mesma notícia pode interessar às duas.
PREFIXO_VISTOS = {"mobilidade": "", "meio_ambiente": "ma:"}

AREA = {
    "mobilidade": "mobilidade urbana",
    "meio_ambiente": "meio ambiente e clima nas cidades",
}
PERGUNTA_SINAL = {
    "mobilidade": "alguém vai pôr dinheiro em mobilidade ou clima urbano?",
    "meio_ambiente": "alguém vai pôr dinheiro em meio ambiente, adaptação climática ou serviços ambientais urbanos?",
}

TEMAS_MOBILIDADE = {
    "transporte_coletivo", "seguranca_viaria", "mobilidade_ativa", "clima_transporte", "eletromobilidade",
    "dados_tecnologia", "planejamento_urbano", "logistica_urbana", "clima_cidades", "outro",
}
TEMAS_MEIO_AMBIENTE = {
    "adaptacao_climatica", "areas_verdes", "residuos_saneamento", "qualidade_do_ar", "drenagem_enchentes",
    "energia_emissoes", "biodiversidade", "financiamento_climatico", "planejamento_urbano", "clima_cidades", "outro",
}
TEMAS = {"mobilidade": TEMAS_MOBILIDADE, "meio_ambiente": TEMAS_MEIO_AMBIENTE}
TEMAS_TODOS = TEMAS_MOBILIDADE | TEMAS_MEIO_AMBIENTE

# Pré-filtro de notícias por palavra (início de palavra, sem acento).
TERMOS_MOBILIDADE = [
    "mobilidade", "transito", "viari", "onibus", "transporte", "metro", "trem", "vlt", "brt", "ciclov", "ciclofaixa",
    "bicicleta", "ciclist", "pedestre", "calcada", "faixa", "velocidade", "radar", "multa", "cnh", "detran",
    "senatran", "contran", "tarifa", "passagem", "motociclist", "moto", "atropel", "acidente", "sinistro",
    "rodovia", "estrada", "frota", "eletric", "logistica", "entrega", "aplicativo", "uber", "patinete",
    "estacionamento", "rodizio", "congestionamento", "corredor", "terminal", "codigo de transito",
]
TERMOS_MEIO_AMBIENTE = [
    "clima", "climatic", "ambient", "sustentab", "arboriz", "arvore", "areas verdes", "parque", "residuo", "lixo",
    "reciclag", "coleta seletiva", "compostagem", "aterro", "saneamento", "esgoto", "agua", "drenagem", "enchente",
    "alagament", "inundac", "calor", "seca", "queimada", "incendio", "poluic", "qualidade do ar", "emiss", "carbono",
    "descarboniz", "energia", "solar", "renovav", "biodiversidade", "desmatament", "adaptac", "resilien", "risco",
    "deslizamento", "encosta", "mata atlantica", "licenciamento", "conservac", "cop30", "cop 30", "transicao energetica",
    "plano diretor", "ilha de calor",
]
TERMOS = {"mobilidade": TERMOS_MOBILIDADE, "meio_ambiente": TERMOS_MEIO_AMBIENTE}

REGUA_MEIO_AMBIENTE = """Somos a equipe de meio ambiente da Frente Nacional de Prefeitas e Prefeitos (FNP). Acompanhamos políticas ambientais e climáticas com olhar para os municípios: o que muda para as prefeituras, o que elas estão fazendo e o que pode virar regra ou dinheiro para elas.

O que entra (relevante):
- Adaptação e resiliência climática nas cidades: enchentes, calor extremo, deslizamentos, seca.
- Áreas verdes, arborização, drenagem, resíduos sólidos, saneamento e qualidade do ar.
- Energia limpa e redução de emissões em escala municipal; financiamento climático para cidades.
- Leis, normas e programas federais ou estaduais que mudam a atuação das prefeituras no tema.

O que fica de fora (não relevante):
- Notícia policial ou de desastre sem dado agregado, política pública ou debate.
- Meio ambiente rural, agronegócio e conservação sem ligação com cidades ou municípios.
- Chamadas de financiamento com inscrição aberta (essas vão para a seção Oportunidades).
- Conteúdo publicitário.
- Notícias de fora do Brasil sem lição clara para cidades brasileiras.

Nota de 0 a 5 (prioridade de leitura):
5 = ler hoje: muda regra, prazo ou dinheiro para municípios em todo o país (lei aprovada, norma do Conama ou de ministério, programa federal com recursos, decisão judicial com efeito nacional).
4 = ler esta semana: política relevante em capital ou grande cidade que serve de referência, dado nacional novo, projeto de lei com efeito para municípios, debate federal que pode virar regra.
3 = vale conhecer: ação municipal ou estadual concreta, com resultado ou decisão.
2 = só se o assunto interessar: anúncio local pequeno, notícia repetida sem fato novo.
0-1 = periférico.
Pese mais o que afeta muitos municípios, o que tem prazo e o que traz número ou decisão. Pese menos anúncio sem data.

Por que ler: diga em uma frase o que a equipe ganha lendo (ex.: "Abre linha de crédito para drenagem que prefeituras podem acessar")."""


def prefixar(chave: str, gerencia: str) -> str:
    """Torna a chave de "link já visto" própria da gerência."""
    return PREFIXO_VISTOS.get(gerencia, "") + chave


# Fica verdadeiro quando o banco já tem a coluna "gerencia" (supabase/gerencias.sql rodado).
COLUNA = {"ok": False}


def filtro(gerencia: str) -> dict[str, str]:
    """Filtro de consulta para só uma gerência. As linhas antigas, sem a coluna preenchida, são de mobilidade."""
    if not COLUNA["ok"]:
        return {}
    return {"gerencia": "eq.meio_ambiente"} if gerencia == "meio_ambiente" else {"or": "(gerencia.is.null,gerencia.eq.mobilidade)"}
