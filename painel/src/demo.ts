import { REGUA_ATUALIDADE_PADRAO } from "./regua";
// Dados FICTÍCIOS para o modo demonstração (quando o painel abre sem Supabase configurado).
import type { Busca, Categoria, Escopo, Execucao, Fonte, Historico, Membro, Noticia, Oportunidade, Perfil, Status, Tipo } from "./tipos";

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

fontes.push(
  { id: 6, nome: "Agência Senado", url: "https://www12.senado.leg.br/noticias/rss", tipo: "rss", secao: "atualidade", financiador: null, ativo: true, observacao: null, ultima_verificacao: iso(dia(0)), ultimo_status: "ok: 20 itens, 2 sobre mobilidade", links_novos_ultima: 2, falhas_seguidas: 0, criado_por: "seed" },
  { id: 7, nome: "Jornal de transporte (exemplo)", url: "https://exemplo.org/feed/", tipo: "rss", secao: "atualidade", financiador: null, ativo: true, observacao: null, ultima_verificacao: iso(dia(0)), ultimo_status: "ok: 30 itens, 9 sobre mobilidade", links_novos_ultima: 9, falhas_seguidas: 0, criado_por: "seed" },
  { id: 8, nome: "Ministério (exemplo) — Notícias", url: "https://exemplo.gov.br/noticias", tipo: "pagina", secao: "atualidade", financiador: null, ativo: true, observacao: null, ultima_verificacao: iso(dia(0)), ultimo_status: "ok: 64 links, 3 novos", links_novos_ultima: 1, falhas_seguidas: 0, criado_por: "seed" },
);

const buscas: Busca[] = [
  { id: 1, consulta: "edital aberto mobilidade urbana para municípios brasileiros", motor: "gemini", idioma: "pt", ativo: true, criado_por: "seed" },
  { id: 2, consulta: "call for proposals urban mobility cities Latin America", motor: "gemini", idioma: "en", ativo: true, criado_por: "seed" },
  { id: 3, consulta: "edital mobilidade urbana", motor: "google_news", idioma: "pt", ativo: true, criado_por: "seed" },
  { id: 4, consulta: "mobilidade urbana", motor: "google_news", idioma: "pt", secao: "atualidade", ativo: true, criado_por: "seed" },
  { id: 5, consulta: "segurança viária", motor: "google_news", idioma: "pt", secao: "atualidade", ativo: true, criado_por: "seed" },
  { id: 6, consulta: "trânsito site:gov.br", motor: "google_news", idioma: "pt", secao: "atualidade", ativo: true, criado_por: "seed" },
  { id: 7, consulta: "trânsito", motor: "camara", idioma: "pt", secao: "atualidade", ativo: true, criado_por: "seed" },
];

let nseq = 1;
function nt(
  horasAtras: number, escopo: Escopo, categoria: Categoria, titulo: string, resumo: string, veiculo: string,
  uf: string | null, municipio: string | null, temas: string[], nota: number, extra: Partial<Noticia> = {},
): Noticia {
  const quando = iso(new Date(hoje.getTime() - horasAtras * 3600000));
  return {
    id: nseq++, titulo, url: "https://exemplo.org/noticia", veiculo, publicado_em: quando, resumo, categoria, escopo,
    uf, municipio, temas, nota, ocorrencias: 1, destaque: false, destacado_por: null, descoberto_em: quando, ...extra,
  };
}

// Notícias FICTÍCIAS: os lugares são reais, os fatos não.
const MOTIVOS = [
  "Muda a velocidade padrão que as prefeituras sinalizam; vale acompanhar a tramitação.",
  "Exemplo recente de faixa exclusiva com meta de tempo de viagem.",
  "Mostra quais municípios receberam recursos e o prazo dos contratos.",
  "Integração tarifária metropolitana envolve 34 prefeituras.",
  "Resultado de redução de velocidade com dado de três anos.",
  "Teste de ônibus elétrico antes da compra; útil para cidades que estudam a troca.",
  "Gratuidade estadual com custeio definido.",
  "Padrão de calçada que outras cidades podem copiar.",
  "A resolução deixa aos municípios as regras de circulação em calçadas e ciclovias.",
  "Mostra o debate de subsídio que outras capitais vão enfrentar em 2027.",
  "Obra local, sem decisão nova.",
  "Concessão estadual com prazo para o edital.",
  "Dado nacional novo sobre mortes de motociclistas, com recorte por região.",
  "Reorganização de rede com início marcado.",
  "Tarifa zero parcial com avaliação por dados de bilhetagem.",
  "O marco legal cria fundo de custeio e regras para contratos de ônibus municipais.",
  "Tecnologia de semáforo sem resultado medido ainda.",
  "Estudo técnico de VLT, sem financiamento definido.",
  "Ideia em discussão, sem proposta formal.",
  "Referência de financiamento misto para metrô.",
  "Balanço com dado de sinistros graves em faixa azul.",
  "Anúncio de BRT com fonte de recursos.",
];

const noticias: Noticia[] = [
  nt(3, "federal", "norma", "Projeto de lei propõe limite de 30 km/h em vias locais de áreas urbanas", "A proposta altera o Código de Trânsito para reduzir a velocidade padrão em ruas locais e deixa aos municípios a sinalização das exceções.", "Câmara dos Deputados", null, null, ["seguranca_viaria"], 5, { ocorrencias: 4, destaque: true, destacado_por: "edinho@fnp.org.br" }),
  nt(5, "municipal", "imprensa", "Recife amplia faixas exclusivas de ônibus no centro", "A prefeitura implantou mais 6 km de faixas e promete reduzir em 10 minutos o tempo das linhas que cruzam a região central.", "Jornal Exemplo", "PE", "Recife", ["transporte_coletivo"], 3, { ocorrencias: 2 }),
  nt(7, "federal", "governo", "Ministério divulga resultado da seleção de projetos de mobilidade para cidades médias", "A lista inclui corredores de ônibus e ciclovias em 42 municípios; os contratos devem ser assinados até março.", "gov.br (exemplo)", null, null, ["transporte_coletivo", "mobilidade_ativa"], 5, { ocorrencias: 3 }),
  nt(9, "estadual", "governo", "Governo de Minas abre consulta sobre nova rede metropolitana de ônibus", "A consulta pública vai até o fim do mês e prevê integração tarifária entre 34 municípios da região metropolitana.", "Agência Minas (exemplo)", "MG", null, ["transporte_coletivo", "planejamento_urbano"], 4),
  nt(20, "municipal", "imprensa", "Fortaleza registra queda de mortes no trânsito pelo terceiro ano", "Os dados da prefeitura atribuem a queda à redução de velocidade em avenidas e à fiscalização eletrônica.", "Portal Cidade Exemplo", "CE", "Fortaleza", ["seguranca_viaria"], 4, { destaque: true, destacado_por: "ana@fnp.org.br" }),
  nt(22, "municipal", "imprensa", "Curitiba testa ônibus elétricos em duas linhas do expresso", "Os veículos rodam em fase de testes por 90 dias antes de uma possível compra de frota.", "Jornal Exemplo", "PR", "Curitiba", ["eletromobilidade", "transporte_coletivo"], 3),
  nt(26, "estadual", "norma", "Assembleia aprova gratuidade no metrô para estudantes da rede pública", "O projeto segue para sanção e beneficia cerca de 200 mil alunos, com custo coberto pelo tesouro estadual.", "Diário Exemplo", "SP", null, ["transporte_coletivo"], 3),
  nt(30, "municipal", "governo", "Prefeitura de Belo Horizonte lança plano de calçadas acessíveis", "O plano prioriza rotas até escolas e postos de saúde e define padrão único de piso.", "Prefeitura de Belo Horizonte (exemplo)", "MG", "Belo Horizonte", ["mobilidade_ativa"], 3),
  nt(34, "federal", "norma", "Contran publica resolução sobre fiscalização de patinetes elétricos", "A norma define equipamentos obrigatórios e deixa aos municípios as regras de circulação em calçadas e ciclovias.", "gov.br (exemplo)", null, null, ["seguranca_viaria", "mobilidade_ativa"], 4, { ocorrencias: 2 }),
  nt(46, "municipal", "imprensa", "Porto Alegre discute subsídio para segurar a tarifa de 2027", "A câmara municipal avalia o repasse proposto pela prefeitura; empresas pedem reajuste acima da inflação.", "Jornal Exemplo", "RS", "Porto Alegre", ["transporte_coletivo"], 4),
  nt(50, "municipal", "imprensa", "Salvador inaugura trecho de ciclovia na orla", "São 4 km ligando dois bairros e o terminal de ônibus, com paraciclos e iluminação.", "Portal Cidade Exemplo", "BA", "Salvador", ["mobilidade_ativa"], 2),
  nt(54, "estadual", "imprensa", "Rio de Janeiro anuncia nova concessão de trens urbanos", "O edital da concessão deve sair no primeiro semestre e prevê troca de toda a frota em oito anos.", "Diário Exemplo", "RJ", null, ["transporte_coletivo"], 3),
  nt(70, "federal", "imprensa", "Estudo nacional mostra que motociclistas são metade das mortes no trânsito urbano", "O levantamento cruza dados de saúde de 2015 a 2025 e aponta crescimento maior nas cidades médias do Nordeste.", "Revista Exemplo", null, null, ["seguranca_viaria"], 4, { ocorrencias: 3 }),
  nt(75, "municipal", "imprensa", "Goiânia reorganiza linhas e cria terminais de integração em bairros", "A mudança começa em janeiro e reduz o número de linhas que passam pelo centro.", "Jornal Exemplo", "GO", "Goiânia", ["transporte_coletivo", "planejamento_urbano"], 3),
  nt(80, "municipal", "imprensa", "Campinas adota tarifa zero aos domingos", "A medida vale por seis meses e será avaliada com dados de bilhetagem.", "Portal Cidade Exemplo", "SP", "Campinas", ["transporte_coletivo"], 3),
  nt(96, "federal", "norma", "Senado analisa marco legal do transporte público coletivo", "O relator apresentou parecer com fundo nacional de custeio e regras de transparência para contratos de ônibus.", "Senado (exemplo)", null, null, ["transporte_coletivo"], 5, { ocorrencias: 5 }),
  nt(100, "municipal", "imprensa", "Manaus amplia rede de semáforos inteligentes", "A prefeitura conectou 120 cruzamentos à central e promete reduzir o tempo de espera de pedestres.", "Jornal Exemplo", "AM", "Manaus", ["dados_tecnologia"], 2),
  nt(120, "estadual", "governo", "Governo do Ceará entrega estudo do VLT metropolitano", "O estudo indica a ligação entre o aeroporto e o centro como primeira etapa.", "Governo do Ceará (exemplo)", "CE", null, ["transporte_coletivo"], 3),
  nt(150, "municipal", "imprensa", "Florianópolis estuda pedágio urbano na ponte", "A ideia ainda está em discussão técnica e enfrenta resistência de comerciantes.", "Diário Exemplo", "SC", "Florianópolis", ["planejamento_urbano"], 3),
  nt(170, "internacional", "imprensa", "Bogotá conclui primeira linha de metrô elevado", "A obra serve de referência para cidades latino-americanas que estudam financiamento misto.", "Revista Exemplo", null, null, ["transporte_coletivo"], 2),
  nt(200, "municipal", "governo", "Prefeitura de São Paulo publica balanço das faixas azuis para motos", "Segundo a prefeitura, as vias com faixa azul tiveram menos sinistros graves no último ano.", "Prefeitura de São Paulo (exemplo)", "SP", "São Paulo", ["seguranca_viaria"], 4),
  nt(260, "estadual", "imprensa", "Pará anuncia BRT metropolitano em Belém", "As obras devem começar no segundo semestre, com recursos estaduais e financiamento externo.", "Jornal Exemplo", "PA", null, ["transporte_coletivo"], 3),
];
noticias.forEach((n, i) => { n.motivo = MOTIVOS[i] ?? null; });
// Fotos de capa de demonstração (ilustrações em /demo). Só algumas notícias têm foto, como no dado real.
[0, 2, 4, 6, 8, 9, 13, 15, 19].forEach((i, k) => { if (noticias[i]) noticias[i].imagem = `/demo/capa-${(k % 6) + 1}.svg`; });
[0, 2, 6, 10, 11].forEach((i, k) => { if (oportunidades[i]) oportunidades[i].imagem = `/demo/capa-${((k + 3) % 6) + 1}.svg`; });
// Gerência de Meio ambiente: itens fictícios próprios.
oportunidades.push(
  op("edital", "Chamada de projetos de drenagem sustentável para municípios (exemplo)", "Fundo Clima (exemplo)", 38, 5, 1, { temas: ["drenagem_enchentes"], gerencia: "meio_ambiente", imagem: "/demo/capa-2.svg" }),
  op("edital", "Programa de arborização e áreas verdes urbanas (exemplo)", "Fundação Verde (exemplo)", 61, 4, 2, { temas: ["areas_verdes"], gerencia: "meio_ambiente" }),
  op("premio", "Prêmio de boas práticas em resíduos sólidos municipais (exemplo)", "Instituto Circular (exemplo)", 25, 4, 3, { temas: ["residuos_saneamento"], gerencia: "meio_ambiente", imagem: "/demo/capa-5.svg" }),
  op("sinal", "Banco anuncia linha de crédito para adaptação climática em cidades (exemplo)", "Banco Regional (exemplo)", null, 4, 1, { temas: ["financiamento_climatico"], gerencia: "meio_ambiente" }),
  op("edital", "Apoio técnico a planos municipais de adaptação climática (exemplo)", "Cooperação Internacional (exemplo)", 90, 3, 5, { temas: ["adaptacao_climatica"], gerencia: "meio_ambiente" }),
);
noticias.push(
  nt(4, "federal", "norma", "Conselho aprova nova regra de qualidade do ar com metas para municípios", "A resolução fixa padrões mais rígidos e prevê planos de controle nas regiões metropolitanas.", "gov.br (exemplo)", null, null, ["qualidade_do_ar"], 5, { gerencia: "meio_ambiente", motivo: "Muda o padrão que as prefeituras de regiões metropolitanas precisam cumprir.", imagem: "/demo/capa-3.svg" }),
  nt(10, "municipal", "imprensa", "Porto Alegre amplia sistema de drenagem após as chuvas do ano passado", "A prefeitura contratou novas casas de bombas e promete concluir 14 obras até o fim do ano.", "Jornal Exemplo", "RS", "Porto Alegre", ["drenagem_enchentes"], 4, { gerencia: "meio_ambiente", motivo: "Mostra o pacote de obras e a fonte dos recursos.", imagem: "/demo/capa-1.svg" }),
  nt(30, "estadual", "governo", "São Paulo lança programa de arborização para reduzir ilhas de calor", "O programa prevê o plantio de 200 mil árvores em 40 municípios, com apoio técnico do estado.", "Governo de SP (exemplo)", "SP", null, ["areas_verdes", "adaptacao_climatica"], 4, { gerencia: "meio_ambiente", motivo: "Programa estadual que pode servir de modelo para outras prefeituras." }),
  nt(52, "municipal", "imprensa", "Belo Horizonte inicia coleta seletiva com cooperativas em todas as regionais", "A cobertura passa de 60% para 100% dos bairros e inclui pagamento por serviço às cooperativas.", "Portal Cidade Exemplo", "MG", "Belo Horizonte", ["residuos_saneamento"], 3, { gerencia: "meio_ambiente", motivo: "Exemplo de contratação de cooperativas com pagamento por serviço." }),
  nt(75, "federal", "imprensa", "Governo federal prepara plano de adaptação climática para cidades costeiras", "O plano deve priorizar municípios com maior risco de inundação e erosão.", "Jornal Exemplo", null, null, ["adaptacao_climatica"], 4, { gerencia: "meio_ambiente", motivo: "Pode definir quais municípios entram na primeira rodada de recursos." }),
);
buscas.push(
  { id: 101, consulta: "edital financiamento adaptação climática municípios", motor: "gemini", idioma: "pt", secao: "oportunidades", gerencia: "meio_ambiente", ativo: true, criado_por: "seed" },
  { id: 102, consulta: "prefeituras adaptação climática enchentes calor extremo", motor: "google_news", idioma: "pt", secao: "atualidade", gerencia: "meio_ambiente", ativo: true, criado_por: "seed" },
);



const perfil: Perfil = {
  id: 1, gerencia: "mobilidade", texto: "Equipe de mobilidade urbana que trabalha com prefeituras brasileiras. (Texto de demonstração.)",
  nota_minima_resumo: 4, palavras_extras: [], texto_atualidade: REGUA_ATUALIDADE_PADRAO, atualizado_em: iso(dia(-2)), atualizado_por: "edinho@fnp.org.br",
};

const perfilMA: Perfil = {
  id: 2, gerencia: "meio_ambiente", texto: "Equipe de meio ambiente que trabalha com prefeituras brasileiras. (Texto de demonstração.)",
  nota_minima_resumo: 4, palavras_extras: [], texto_atualidade: null, atualizado_em: iso(dia(-2)), atualizado_por: "edinho@fnp.org.br",
};

const membros: Membro[] = [
  { email: "edinho@fnp.org.br", nome: "Edinho", papel: "admin", recebe_email: true, gerencias: ["mobilidade"], cidades: ["Fortaleza, CE"] },
  { email: "ana@fnp.org.br", nome: "Ana", papel: "membro", ativo: true, recebe_email: true, gerencias: ["mobilidade", "meio_ambiente"], cidades: [] },
  { email: "caio@fnp.org.br", nome: "Caio", papel: "membro", ativo: true, recebe_email: false, gerencias: ["meio_ambiente"] },
  { email: "estagio@fnp.org.br", nome: null, papel: "membro", ativo: false },
];

const execucoes: Execucao[] = Array.from({ length: 10 }, (_, i) => ({
  id: 100 - i, iniciado_em: iso(dia(-i)), terminado_em: iso(new Date(dia(-i).getTime() + 9 * 60000)),
  status: i === 3 ? "parcial" : "ok",
  estatisticas: { fontes: 13, fontes_ok: i === 3 ? 11 : 12, buscas: 16, candidatos: 40 - i * 2, triados: 38 - i * 2, novas: (i * 7) % 5, atualidade_novas: 14 - i, atualidade_buscas: 19, duplicadas: i % 3, descartados: 30 - i },
  gerencia: "mobilidade" as const,
  log: i === 3 ? "Busca [gemini] ... falhou: HTTP 429 (cota do dia)" : "Fim: ok",
}));

const historico: Historico[] = [
  { id: 1, oportunidade_id: 3, autor: "ana@fnp.org.br", campo: "status", de: "novo", para: "avaliando", em: iso(dia(-1)) },
  { id: 2, oportunidade_id: 5, autor: "edinho@fnp.org.br", campo: "status", de: "avaliando", para: "vai_submeter", em: iso(dia(-2)) },
];

export const demo = {
  oportunidades, fontes, buscas, perfil, perfilMA, membros, execucoes, historico, noticias,
  destacar(id: number, destaque: boolean): Noticia {
    const n = noticias.find((x) => x.id === id)!;
    Object.assign(n, { destaque, destacado_por: destaque ? "edinho@fnp.org.br" : null });
    return { ...n };
  },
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
  salvarPerfil(p: Partial<Perfil>, g?: string) { Object.assign(g === "meio_ambiente" ? perfilMA : perfil, p, { atualizado_em: new Date().toISOString() }); },
  incluirMembro(m: Membro) { membros.push(m); },
  atualizarMembro(email: string, valores: Partial<Membro>) {
    const e = membros.find((x) => x.email === email);
    if (e) Object.assign(e, valores);
  },
};
