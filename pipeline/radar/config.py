"""Configuração lida das variáveis de ambiente (segredos do GitHub Actions)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field


def _int(nome: str, padrao: int) -> int:
    try:
        return int(os.environ.get(nome, padrao))
    except ValueError:
        return padrao


@dataclass
class Config:
    supabase_url: str = field(default_factory=lambda: os.environ.get("SUPABASE_URL", "").rstrip("/"))
    supabase_key: str = field(default_factory=lambda: os.environ.get("SUPABASE_SERVICE_ROLE_KEY", ""))

    # Gemini (grátis no AI Studio). Usado na triagem. A busca com Google pelo Gemini só funciona em chave paga;
    # sem ela, as buscas do motor "gemini" rodam pelo Google Notícias.
    gemini_key: str = field(default_factory=lambda: os.environ.get("GEMINI_API_KEY", ""))
    modelo_busca: str = field(default_factory=lambda: os.environ.get("MODELO_BUSCA", "gemini-3.1-flash-lite"))

    # Triagem: qualquer endpoint compatível com OpenAI. Padrão = Gemini. Para usar Groq:
    # LLM_BASE_URL=https://api.groq.com/openai/v1  LLM_API_KEY=<chave groq>  MODELO_TRIAGEM=<modelo>
    llm_base_url: str = field(
        default_factory=lambda: os.environ.get(
            "LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai"
        ).rstrip("/")
    )
    llm_key: str = field(default_factory=lambda: os.environ.get("LLM_API_KEY") or os.environ.get("GEMINI_API_KEY", ""))
    modelo_triagem: str = field(default_factory=lambda: os.environ.get("MODELO_TRIAGEM", "gemini-3.1-flash-lite"))

    # Limites para caber nas cotas grátis
    max_triagem: int = field(default_factory=lambda: _int("MAX_TRIAGEM", 160))
    lote_triagem: int = field(default_factory=lambda: _int("LOTE_TRIAGEM", 4))
    pausa_llm_s: float = field(default_factory=lambda: float(os.environ.get("PAUSA_LLM_S", "4.5")))
    nota_minima_salvar: int = field(default_factory=lambda: _int("NOTA_MINIMA_SALVAR", 2))
    # Atualidade (notícias): quantas classificar por dia, quantas por chamada ao modelo e a nota mínima para guardar
    max_atualidade: int = field(default_factory=lambda: _int("MAX_ATUALIDADE", 150))
    lote_atualidade: int = field(default_factory=lambda: _int("LOTE_ATUALIDADE", 15))
    nota_minima_noticia: int = field(default_factory=lambda: _int("NOTA_MINIMA_NOTICIA", 2))
    max_links_novos_por_fonte: int = field(default_factory=lambda: _int("MAX_LINKS_POR_FONTE", 25))

    # Resumo diário por e-mail (opcional). Gmail: use uma "senha de app".
    smtp_host: str = field(default_factory=lambda: os.environ.get("SMTP_HOST", "smtp.gmail.com"))
    smtp_porta: int = field(default_factory=lambda: _int("SMTP_PORTA", 465))
    smtp_usuario: str = field(default_factory=lambda: os.environ.get("SMTP_USUARIO", ""))
    smtp_senha: str = field(default_factory=lambda: os.environ.get("SMTP_SENHA", ""))
    # Em serviços como o Brevo o usuário de login não é um e-mail; aqui vai o endereço que aparece como remetente.
    smtp_remetente: str = field(default_factory=lambda: os.environ.get("SMTP_REMETENTE", ""))
    resumo_para: list[str] = field(
        default_factory=lambda: [e.strip() for e in os.environ.get("RESUMO_PARA", "").split(",") if e.strip()]
    )
    painel_url: str = field(default_factory=lambda: os.environ.get("PAINEL_URL", ""))
    # Contato que os serviços de push recebem junto com cada aviso (exigência do protocolo).
    vapid_assunto: str = field(default_factory=lambda: os.environ.get("VAPID_ASSUNTO", "mailto:edson.guimaraes@fnp.org.br"))

    seco: bool = field(default_factory=lambda: os.environ.get("DRY_RUN", "").lower() in ("1", "true", "sim"))

    def validar(self) -> list[str]:
        faltando = []
        if not self.supabase_url:
            faltando.append("SUPABASE_URL")
        if not self.supabase_key:
            faltando.append("SUPABASE_SERVICE_ROLE_KEY")
        if not self.llm_key:
            faltando.append("GEMINI_API_KEY (ou LLM_API_KEY)")
        return faltando
