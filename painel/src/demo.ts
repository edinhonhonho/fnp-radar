// Dados FICTÍCIOS para o modo demonstração (quando o painel abre sem Supabase configurado).
import type { Busca, Execucao, Fonte, Historico, Membro, Oportunidade, Perfil, Status, Tipo } from "./tipos";

const hoje = new Date();
const dia = (n: number) => new Date(hoje.getTime() + n * 86400000);
const iso = (d: Date) => d.toISOString();
const data = (n: number) => iso(dia(n)).slice(0, 10);

let seq = 1;
function op(
  tipo: Tipo, titulo: string, financiador: string, prazoEm: number | null, nota: number, descobertoHa: number,
  extra: Partial<Oportunidade> = {},
): Oportunidade {
  return {
    id: seq++, tipo, titulo, financiador, url: "https://exemplo.org/demonstracao", urls_alternativas: [],
    resumo: "Oportunidade fictícia, criada só para demonstrar o painel. Conecte o Supabase para ver dados reais.",
    elegiveis: ["prefeituras", "osc"], abrangencia: "america_latina", valor_min: null, valor_max: null, moeda: null,
    prazo: prazoEm === null ? null : data(prazoEm), temas: ["transporte_coletivo"], nota,
    justificativa: "Exemplo de justificativa da nota.", origem: "pagina", consulta: null, ocorrencias: 1,
    status: "novo" as Status, responsavel: null, anotacoes: null, descoberto_em: iso(dia(-descobertoHa)),
    atualizado_em: iso(dia(-descobertoHa)), ...extra,
  };
}

const oportunidades: Oportunidade[] = [
  op("edital", "Ruas Seguras para Crianças: chamada 2027", "Aliança Ruas Seguras", 9, 5, 0, { temas: ["seguranca_viaria"], valor_max: 250000, moeda: "USD" }),
  op("premio", "Prêmio Cidade que Caminha", "Instituto Passo a Passo", 16, 4, 0, { temas: ["mobilidade_ativa"] }),
  op("edital", "Fundo Ônibus Limpo: eletrificação de frotas municipais", "Fundo Ônibus Limpo", 27, 5, 1, { temas: ["eletromobilidade", "transporte_coletivo"], valor_min: 100000, valor_max: 1500000, moeda: "USD", status: "avaliando", responsavel: "ana@fnp.org.br" }),
  op("edital", "Dados abertos de transporte: aceleradora", "Rede Cidades em Movimento", 34, 3, 2, { temas: ["dados_tecnologia"], elegiveis: ["osc", "startups"] }),
  op("edital", "Calçadas resilientes ao calor", "Fundação Caminhos Abertos", 41, 4, 3, { temas: ["mobilidade_ativa", "clima_cidades"], valor_max: 3000000, moeda: "BRL", status: "vai_submeter", responsavel: "edinho@fnp.org.br" }),
  op("premio", "Prêmio Gestão Pública em Mobilidade", "Associação Exemplo de Municípios", 48, 3, 5, { elegiveis: ["prefeituras"], abrangencia: "brasil" }),
  op("edital", "Corredores de ônibus em cidades médias", "Banco de Fomento Exemplo", 63, 5, 4, { temas: ["transporte_coletivo", "planejamento_urbano"], valor_min: 500000, valor_max: 5000000, moeda: "USD" }),
  op("edital", "Logística urbana de baixo carbono", "Fundação Caminhos Abertos", 78, 2, 6, { temas: ["logistica_urbana"] }),
  op("edital", "Motociclistas mais seguros: projetos-piloto", "Aliança Ruas Seguras", 92, 4, 8, { temas: ["seguranca_viaria"], valor_max: 400000, moeda: "USD" }),
  op("premio", "Desafio Tarifa Zero: avaliação de impacto", "Instituto Passo a Passo", 110, 3, 9, { temas: ["transporte_coletivo"] }),
  op("edital", "Bicicleta na escola", "Rede Cidades em Movimento", 4, 3, 12, { temas: ["mobilidade_ativa"], status: "submetido", responsavel: "ana@fnp.org.br" }),
  op("sinal", "Aliança Ruas Seguras anuncia 10 novas cidades na América Latina", "Aliança Ruas Seguras", null, 5, 0, { origem: "busca", temas: ["seguranca_viaria"] }),
  op("sinal", "Banco de Fomento Exemplo cria linha para ônibus elétricos", "Banco de Fomento Exemplo", null, 4, 1, { origem: "busca", temas: ["eletromobilidade"] }),
  op("sinal", "Fundação Caminhos Abertos abre escritório no Brasil", "Fundação Caminhos Abertos", null, 4, 3, { temas: ["clima_cidades"] }),
  op("sinal", "Rede Cidades em Movimento renova programa de dados por mais 3 anos", "Rede Cidades em Movimento", null, 3, 6, { temas: ["dados_tecnologia"] }),
  op("edital", "Chamada de inverno 2026", "Fundo Ônibus Limpo", null, 2, 40, { status: "descartado" }),
];
// histórico de um ano para o calendário dos financiadores
const financiadores = ["Aliança Ruas Seguras", "Fundo Ônibus Limpo", "Fundação Caminhos Abertos", "Instituto Passo a Passo", "Rede Cidades em Movimento", "Banco de Fomento Exemplo"];
financiadores.forEach((f, i) => {
  [2, 5, 8, 11].forEach((m, j) => {
    if ((i + j) % 3 === 0) return;
    oportunidades.push(op(j % 2 ? "premio" : "edital", `Rodada ${j + 1} (arquivo)`, f, -(m * 30 - 20 + i), 3, m * 30 + i * 3, { status: "arquivado" }));
  });
});

const fontes: Fonte[] = [
  { id: 1, nome: "Aliança Ruas Seguras — Notícias", url: "https://exemplo.org/noticias", tipo: "pagina", financiador: "Aliança Ruas Seguras", ativo: true, observacao: null, ultima_verificacao: iso(dia(0)), ultimo_status: "ok: 84 links, 3 novos", links_novos_ultima: 3, falhas_seguidas: 0, criado_por: "seed" },
  { id: 2, nome: "Fundo Ônibus Limpo — Chamadas", url: "https://exemplo.org/chamadas", tipo: "pagina", financiador: "Fundo Ônibus Limpo", ativo: true, observacao: null, ultima_verificacao: iso(dia(0)), ultimo_status: "ok: 41 links, 0 novos", links_novos_ultima: 0, falhas_seguidas: 0, criado_por: "seed" },
  { id: 3, nome: "Portal de editais (exemplo)", url: "https://exemplo.org/editais", tipo: "agregador", financiador: null, ativo: true, observacao: null, ultima_verificacao: iso(dia(0)), ultimo_status: "sem links legíveis (a página pode depender de JavaScript; tente o RSS ou outra página do site)", links_novos_ultima: 0, falhas_seguidas: 4, criado_por: "seed" },
  { id: 4, nome: "Alerta do Google: edital mobilidade", url: "https://exemplo.org/alerts/feed", tipo: "rss", financiador: null, ativo: true, observacao: null, ultima_verificacao: iso(dia(0)), ultimo_status: "ok: 20 itens, 2 candidatos", links_novos_ultima: 2, falhas_seguidas: 0, criado_por: "ana@fnp.org.br" },
  { id: 5, nome: "Instituto Passo a Passo", url: "https://exemplo.org/instituto", tipo: "pagina", financiador: "Instituto Passo a Passo", ativo: false, observacao: "Pausada: site em reforma.", ultima_verificacao: iso(dia(-9)), ultimo_status: "erro HTTP 503", links_novos_ultima: 0, falhas_seguidas: 2, criado_por: "seed" },
];

const buscas: Busca[] = [
  { id: 1, consulta: "edital aberto mobilidade urbana para municípios brasileiros", motor: "gemini", idioma: "pt", ativo: true, criado_por: "seed" },
  { id: 2, consulta: "call for proposals urban mobility cities Latin America", motor: "gemini", idioma: "en", ativo: true, criado_por: "seed" },
  { id: 3, consulta: "edital mobilidade urbana", motor: "google_news", idioma: "pt", ativo: true, criado_por: "seed" },
];

const perfil: Perfil = {
  id: 1, texto: "Equipe de mobilidade urbana que trabalha com prefeituras brasileiras. (Texto de demonstração.)",
  nota_minima_resumo: 4, palavras_extras: [], atualizado_em: iso(dia(-2)), atualizado_por: "edinho@fnp.org.br",
};

const membros: Membro[] = [
  { email: "edinho@fnp.org.br", nome: "Edinho", papel: "admin" },
  { email: "ana@fnp.org.br", nome: "Ana", papel: "membro", ativo: true },
  { email: "caio@fnp.org.br", nome: "Caio", papel: "membro", ativo: true },
  { email: "estagio@fnp.org.br", nome: null, papel: "membro", ativo: false },
];

const execucoes: Execucao[] = Array.from({ length: 10 }, (_, i) => ({
  id: 100 - i, iniciado_em: iso(dia(-i)), terminado_em: iso(new Date(dia(-i).getTime() + 9 * 60000)),
  status: i === 3 ? "parcial" : "ok",
  estatisticas: { fontes: 13, fontes_ok: i === 3 ? 11 : 12, buscas: 16, candidatos: 40 - i * 2, triados: 38 - i * 2, novas: (i * 7) % 5, duplicadas: i % 3, descartados: 30 - i },
  log: i === 3 ? "Busca [gemini] ... falhou: HTTP 429 (cota do dia)" : "Fim: ok",
}));

const historico: Historico[] = [
  { id: 1, oportunidade_id: 3, autor: "ana@fnp.org.br", campo: "status", de: "novo", para: "avaliando", em: iso(dia(-1)) },
  { id: 2, oportunidade_id: 5, autor: "edinho@fnp.org.br", campo: "status", de: "avaliando", para: "vai_submeter", em: iso(dia(-2)) },
];

export const demo = {
  oportunidades, fontes, buscas, perfil, membros, execucoes, historico,
  atualizar(id: number, v: Partial<Oportunidade>): Oportunidade {
    const o = oportunidades.find((x) => x.id === id)!;
    for (const [campo, valor] of Object.entries(v)) {
      const antes = (o as unknown as Record<string, unknown>)[campo];
      if (["status", "responsavel", "anotacoes"].includes(campo) && antes !== valor) {
        historico.unshift({ id: Date.now(), oportunidade_id: id, autor: "você (demonstração)", campo, de: (antes as string) ?? null, para: (valor as string) ?? null, em: new Date().toISOString() });
      }
    }
    Object.assign(o, v, { atualizado_em: new Date().toISOString() });
    return { ...o };
  },
  salvarFonte(f: Partial<Fonte> & { id?: number }) {
    if (f.id) Object.assign(fontes.find((x) => x.id === f.id)!, f);
    else fontes.push({ id: Date.now(), nome: "", url: "", tipo: "pagina", financiador: null, ativo: true, observacao: null, ultima_verificacao: null, ultimo_status: null, links_novos_ultima: 0, falhas_seguidas: 0, criado_por: "você", ...f } as Fonte);
  },
  removerFonte(id: number) { fontes.splice(fontes.findIndex((x) => x.id === id), 1); },
  salvarBusca(b: Partial<Busca> & { id?: number }) {
    if (b.id) Object.assign(buscas.find((x) => x.id === b.id)!, b);
    else buscas.push({ id: Date.now(), consulta: "", motor: "gemini", idioma: "pt", ativo: true, criado_por: "você", ...b } as Busca);
  },
  removerBusca(id: number) { buscas.splice(buscas.findIndex((x) => x.id === id), 1); },
  salvarPerfil(p: Partial<Perfil>) { Object.assign(perfil, p, { atualizado_em: new Date().toISOString() }); },
  atualizarMembro(email: string, valores: Partial<Membro>) {
    const e = membros.find((x) => x.email === email);
    if (e) Object.assign(e, valores);
  },
};
