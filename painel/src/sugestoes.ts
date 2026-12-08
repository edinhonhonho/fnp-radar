// Sugestões de sites e buscas. Espelham supabase/sugestoes.sql: um admin as traz para a gerência pelo botão
// "Adicionar sugestões" em Configurações, sem precisar rodar SQL. O que já existe não se repete.
import type { Gerencia } from "./tipos";

export interface SugestaoFonte {
  nome: string;
  url: string;
  tipo: "pagina" | "rss";
  secao: "oportunidades" | "atualidade";
  gerencia: Gerencia;
  financiador?: string;
  observacao: string;
}
export interface SugestaoBusca {
  consulta: string;
  motor: "gemini" | "google_news";
  idioma: "pt" | "en";
  secao: "oportunidades" | "atualidade";
  gerencia: Gerencia;
}

export const SUGESTOES_FONTES: SugestaoFonte[] = [
  {
    "nome": "IKI: Find funding",
    "url": "https://www.international-climate-initiative.com/en/find-funding/",
    "gerencia": "meio_ambiente",
    "financiador": "IKI (Iniciativa Internacional do Clima, Alemanha)",
    "observacao": "Lista as chamadas abertas (Small, Medium e Large Grants) com prazo.",
    "secao": "oportunidades",
    "tipo": "pagina"
  },
  {
    "nome": "IKI: Find funding",
    "url": "https://www.international-climate-initiative.com/en/find-funding/",
    "gerencia": "mobilidade",
    "financiador": "IKI (Iniciativa Internacional do Clima, Alemanha)",
    "observacao": "Lista as chamadas abertas; vale para projetos de mobilidade de baixo carbono.",
    "secao": "oportunidades",
    "tipo": "pagina"
  },
  {
    "nome": "GIZ Brasil: licitações",
    "url": "https://www.giz.de/de/pt-br/brasil/ausschreibungen",
    "gerencia": "meio_ambiente",
    "financiador": "GIZ (Cooperação Alemã)",
    "observacao": "Contratações de consultoria dos projetos da GIZ no Brasil, como o Adapta Cidades. Quase tudo é para empresas, serve de sinal de onde a GIZ está investindo.",
    "secao": "oportunidades",
    "tipo": "pagina"
  },
  {
    "nome": "GIZ Brasil: licitações",
    "url": "https://www.giz.de/de/pt-br/brasil/ausschreibungen",
    "gerencia": "mobilidade",
    "financiador": "GIZ (Cooperação Alemã)",
    "observacao": "Contratações de consultoria dos projetos da GIZ no Brasil. Quase tudo é para empresas, serve de sinal de onde a GIZ está investindo.",
    "secao": "oportunidades",
    "tipo": "pagina"
  },
  {
    "nome": "Instituto Clima e Sociedade (iCS): editais",
    "url": "https://climaesociedade.org/editais/",
    "gerencia": "meio_ambiente",
    "financiador": "Instituto Clima e Sociedade",
    "observacao": "O Instituto Itaúsa financia editais por meio do iCS e de outros institutos, então esta página mostra as chamadas dele.",
    "secao": "oportunidades",
    "tipo": "pagina"
  },
  {
    "nome": "Instituto Itaúsa",
    "url": "https://www.itausa.com.br/en/sustainability/itausa-institute/",
    "gerencia": "meio_ambiente",
    "financiador": "Instituto Itaúsa",
    "observacao": "Página institucional: o Itaúsa apoia por meio de parceiros (iCS, Fundo Brasil, Ibirapitanga, Arapyaú). Acompanhe as chamadas dos parceiros.",
    "secao": "oportunidades",
    "tipo": "pagina"
  },
  {
    "nome": "Fundação Grupo Boticário: notícias",
    "url": "https://fundacaogrupoboticario.org.br/noticias",
    "gerencia": "meio_ambiente",
    "financiador": "Fundação Grupo Boticário",
    "observacao": "Os editais são anunciados aqui. A página dos editais mudou de endereço; se achar o link direto, troque por ele.",
    "secao": "oportunidades",
    "tipo": "pagina"
  },
  {
    "nome": "Itaú Social: editais",
    "url": "https://www.itausocial.org.br/editais",
    "gerencia": "meio_ambiente",
    "financiador": "Itaú Social",
    "observacao": "Foco em educação e infância; só cai no radar se abrir algo para cidades ou clima.",
    "secao": "oportunidades",
    "tipo": "pagina"
  },
  {
    "nome": "((o))eco",
    "url": "https://oeco.org.br/feed/",
    "tipo": "rss",
    "observacao": "Feed conferido em dezembro de 2026. Jornalismo ambiental, com foco em biodiversidade e política ambiental.",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "nome": "Agência Senado",
    "url": "https://www12.senado.leg.br/noticias/rss",
    "tipo": "rss",
    "observacao": "Feed geral do Senado; o robô fica só com o que fala de meio ambiente e clima.",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "nome": "Agência Câmara de Notícias",
    "url": "https://www.camara.leg.br/noticias/rss/ultimas-noticias",
    "tipo": "rss",
    "observacao": "Endereço não verificado. O robô fica só com o que fala de meio ambiente e clima.",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "nome": "Ministério do Meio Ambiente: notícias",
    "url": "https://www.gov.br/mma/pt-br/assuntos/noticias",
    "tipo": "pagina",
    "observacao": "Endereço não verificado.",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  }
];

export const SUGESTOES_BUSCAS: SugestaoBusca[] = [
  {
    "consulta": "chamada pública fundação instituto apoio a projetos clima cidades",
    "motor": "gemini",
    "idioma": "pt",
    "secao": "oportunidades",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "Fundação Grupo Boticário edital apoio a projetos conservação",
    "motor": "gemini",
    "idioma": "pt",
    "secao": "oportunidades",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "Instituto Itaúsa Instituto Clima e Sociedade edital chamada 2026",
    "motor": "gemini",
    "idioma": "pt",
    "secao": "oportunidades",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "Fundo Nacional do Meio Ambiente edital chamamento público municípios",
    "motor": "gemini",
    "idioma": "pt",
    "secao": "oportunidades",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "Fundo Clima BNDES chamada prefeituras adaptação resíduos drenagem",
    "motor": "gemini",
    "idioma": "pt",
    "secao": "oportunidades",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "GIZ Brasil chamada projetos cidades adaptação climática",
    "motor": "gemini",
    "idioma": "pt",
    "secao": "oportunidades",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "IKI call for proposals Brazil cities climate adaptation",
    "motor": "gemini",
    "idioma": "en",
    "secao": "oportunidades",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "call for proposals climate adaptation local governments Latin America",
    "motor": "gemini",
    "idioma": "en",
    "secao": "oportunidades",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "Fundo Clima BNDES novas linhas prefeituras",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "Plano Clima adaptação municípios governo federal",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "defesa civil riscos climáticos municípios recursos federais",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "logística reversa coleta seletiva prefeituras política nacional de resíduos",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "licenciamento ambiental lei municípios Conama resolução",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "COP30 cidades financiamento climático prefeitos",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "ilhas de calor plano municipal prefeitura",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "meio_ambiente"
  },
  {
    "consulta": "edital Fundo Clima BNDES mobilidade urbana ônibus elétricos prefeituras",
    "motor": "gemini",
    "idioma": "pt",
    "secao": "oportunidades",
    "gerencia": "mobilidade"
  },
  {
    "consulta": "chamada projetos segurança viária fundação financiamento municípios",
    "motor": "gemini",
    "idioma": "pt",
    "secao": "oportunidades",
    "gerencia": "mobilidade"
  },
  {
    "consulta": "IKI call for proposals sustainable urban mobility Brazil",
    "motor": "gemini",
    "idioma": "en",
    "secao": "oportunidades",
    "gerencia": "mobilidade"
  },
  {
    "consulta": "Bloomberg Philanthropies Initiative for Global Road Safety call for proposals",
    "motor": "gemini",
    "idioma": "en",
    "secao": "oportunidades",
    "gerencia": "mobilidade"
  },
  {
    "consulta": "Novo PAC mobilidade urbana seleção municípios",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "mobilidade"
  },
  {
    "consulta": "tarifa zero transporte público prefeituras subsídio",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "mobilidade"
  },
  {
    "consulta": "Contran resolução trânsito municípios",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "mobilidade"
  },
  {
    "consulta": "mortes no trânsito redução velocidade prefeitura dados",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "mobilidade"
  },
  {
    "consulta": "ônibus elétricos prefeitura compra financiamento",
    "motor": "google_news",
    "idioma": "pt",
    "secao": "atualidade",
    "gerencia": "mobilidade"
  }
];
