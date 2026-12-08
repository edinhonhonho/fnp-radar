export type Gerencia = "mobilidade" | "meio_ambiente";
export const GERENCIAS: Gerencia[] = ["mobilidade", "meio_ambiente"];
export const NOME_GERENCIA: Record<Gerencia, string> = { mobilidade: "Mobilidade urbana", meio_ambiente: "Meio ambiente" };
export const CURTO_GERENCIA: Record<Gerencia, string> = { mobilidade: "Mobilidade", meio_ambiente: "Meio ambiente" };
/** Linhas antigas, sem a coluna preenchida, são da gerência de mobilidade. */
export const daGerencia = (x: { gerencia?: Gerencia | null }, g: Gerencia) => (x.gerencia ?? "mobilidade") === g;

export type Tipo = "edital" | "premio" | "sinal";
export type Status = "novo" | "avaliando" | "vai_submeter" | "submetido" | "descartado" | "arquivado";

export interface Oportunidade {
  id: number;
  tipo: Tipo;
  titulo: string;
  financiador: string | null;
  url: string;
  urls_alternativas: string[];
  resumo: string | null;
  elegiveis: string[];
  abrangencia: string | null;
  valor_min: number | null;
  valor_max: number | null;
  moeda: string | null;
  prazo: string | null;
  temas: string[];
  nota: number;
  justificativa: string | null;
  origem: string | null;
  consulta: string | null;
  ocorrencias: number;
  status: Status;
  responsavel: string | null;
  anotacoes: string | null;
  descoberto_em: string;
  atualizado_em: string;
  imagem?: string | null;
  gerencia?: Gerencia;
}

export interface Fonte {
  id: number;
  nome: string;
  url: string;
  tipo: "pagina" | "agregador" | "rss";
  secao?: Secao;
  gerencia?: Gerencia;
  financiador: string | null;
  ativo: boolean;
  observacao: string | null;
  ultima_verificacao: string | null;
  ultimo_status: string | null;
  links_novos_ultima: number;
  falhas_seguidas: number;
  criado_por: string | null;
}

export type Secao = "oportunidades" | "atualidade";

export interface Busca {
  id: number;
  consulta: string;
  motor: "gemini" | "google_news" | "ddg" | "camara";
  idioma: "pt" | "en" | "es";
  secao?: Secao;
  gerencia?: Gerencia;
  ativo: boolean;
  criado_por: string | null;
}

export interface Perfil {
  id: number;
  gerencia?: Gerencia;
  texto: string;
  nota_minima_resumo: number;
  palavras_extras: string[];
  /** Régua da Atualidade; ausente enquanto atualidade.sql não for rodado de novo. */
  texto_atualidade?: string | null;
  atualizado_em: string;
  atualizado_por: string | null;
}

export interface Membro {
  email: string;
  nome: string | null;
  papel: "admin" | "membro";
  ativo?: boolean;
  /** Ausente enquanto supabase/equipe.sql não for rodado. */
  recebe_email?: boolean;
  foto?: string | null;
  /** Gerências em que a pessoa está (define de quais e-mails recebe). Ausente enquanto gerencias.sql não rodar. */
  gerencias?: Gerencia[];
  /** Cidades de interesse: notícias que citam alguma delas chegam por e-mail. Ausente enquanto cidades.sql não rodar. */
  cidades?: string[];
}

export interface Execucao {
  id: number;
  iniciado_em: string;
  terminado_em: string | null;
  status: "rodando" | "ok" | "parcial" | "erro";
  estatisticas: Record<string, number>;
  gerencia?: Gerencia;
  log: string | null;
}

export interface Historico {
  id: number;
  oportunidade_id: number;
  autor: string | null;
  campo: string;
  de: string | null;
  para: string | null;
  em: string;
}

export const ROTULO_TIPO: Record<Tipo, string> = { edital: "Edital", premio: "Prêmio", sinal: "Sinal" };

export const ROTULO_STATUS: Record<Status, string> = {
  novo: "Sem decisão",
  avaliando: "Avaliando",
  vai_submeter: "Vamos submeter",
  submetido: "Submetido",
  descartado: "Descartado",
  arquivado: "Arquivado",
};

export const ROTULO_TEMA: Record<string, string> = {
  transporte_coletivo: "Transporte coletivo",
  seguranca_viaria: "Segurança viária",
  mobilidade_ativa: "Mobilidade ativa",
  clima_transporte: "Clima e transporte",
  eletromobilidade: "Eletromobilidade",
  dados_tecnologia: "Dados e tecnologia",
  planejamento_urbano: "Planejamento urbano",
  logistica_urbana: "Logística urbana",
  clima_cidades: "Clima e cidades",
  outro: "Outro",
};

export const ROTULO_ELEGIVEL: Record<string, string> = {
  prefeituras: "Prefeituras",
  consorcios_redes_municipais: "Consórcios e redes",
  governos_estaduais: "Estados",
  governo_federal: "Governo federal",
  osc: "OSCs",
  academia: "Academia",
  empresas: "Empresas",
  startups: "Startups",
  pessoas: "Pessoas físicas",
  nao_informado: "Não informado",
};

export const ROTULO_ABRANGENCIA: Record<string, string> = {
  brasil: "Brasil",
  america_latina: "América Latina",
  sul_global: "Sul Global",
  global: "Global",
  outro_pais: "Outro país",
  indefinida: "Abrangência não informada",
};

// Sinais não têm chamada para submeter: a equipe só decide se vale acompanhar.
// Usam os mesmos valores no banco, com nomes próprios.
export const STATUS_DO_TIPO: Record<Tipo, Status[]> = {
  edital: ["novo", "avaliando", "vai_submeter", "submetido", "descartado"],
  premio: ["novo", "avaliando", "vai_submeter", "submetido", "descartado"],
  sinal: ["novo", "avaliando", "descartado"],
};

const ROTULO_STATUS_SINAL: Partial<Record<Status, string>> = {
  novo: "Sem decisão",
  avaliando: "Acompanhando",
  descartado: "Sem interesse",
};

export function rotuloStatus(tipo: Tipo, status: Status): string {
  return (tipo === "sinal" && ROTULO_STATUS_SINAL[status]) || ROTULO_STATUS[status];
}

// ------------------------------------------------------------------ Atualidade
export type Categoria = "imprensa" | "governo" | "norma";
export type Escopo = "federal" | "estadual" | "municipal" | "internacional" | "indefinido";

export interface Noticia {
  id: number;
  titulo: string;
  url: string;
  veiculo: string | null;
  publicado_em: string | null;
  resumo: string | null;
  categoria: Categoria;
  escopo: Escopo;
  uf: string | null;
  municipio: string | null;
  temas: string[];
  nota: number;
  motivo?: string | null;
  ocorrencias: number;
  destaque: boolean;
  destacado_por: string | null;
  descoberto_em: string;
  imagem?: string | null;
  gerencia?: Gerencia;
}

export const ROTULO_CATEGORIA: Record<Categoria, string> = { imprensa: "Imprensa", governo: "Governo", norma: "Leis e normas" };
export const ROTULO_ESCOPO: Record<Escopo, string> = {
  federal: "Federal", estadual: "Estadual", municipal: "Municipal", internacional: "Outros países", indefinido: "Sem esfera",
};

export const NOME_UF: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal",
  ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
  PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};
