-- Sugestões de sites e buscas diárias para as duas gerências.
-- Rode no SQL Editor do Supabase DEPOIS de gerencias.sql. Pode rodar de novo sem problema:
-- nada que já existe é repetido. Depois de rodar, desligue ou apague em Configurações o que não servir.

-- Garante as colunas de seção (criadas pelo atualidade.sql) caso o banco ainda não as tenha.
alter table public.fontes add column if not exists secao text not null default 'oportunidades';
alter table public.buscas add column if not exists secao text not null default 'oportunidades';

-- ---------------------------------------------------------------------------- sites (todos conferidos em dezembro de 2026)
insert into public.fontes (nome, url, tipo, secao, gerencia, financiador, ativo, observacao, criado_por)
select v.nome, v.url, 'pagina', 'oportunidades', v.gerencia, v.financiador, true, v.observacao, 'sugestao'
from (values
  ('IKI: Find funding', 'https://www.international-climate-initiative.com/en/find-funding/', 'meio_ambiente', 'IKI (Iniciativa Internacional do Clima, Alemanha)', 'Lista as chamadas abertas (Small, Medium e Large Grants) com prazo.'),
  ('IKI: Find funding', 'https://www.international-climate-initiative.com/en/find-funding/', 'mobilidade', 'IKI (Iniciativa Internacional do Clima, Alemanha)', 'Lista as chamadas abertas; vale para projetos de mobilidade de baixo carbono.'),
  ('GIZ Brasil: licitações', 'https://www.giz.de/de/pt-br/brasil/ausschreibungen', 'meio_ambiente', 'GIZ (Cooperação Alemã)', 'Contratações de consultoria dos projetos da GIZ no Brasil, como o Adapta Cidades. Quase tudo é para empresas, serve de sinal de onde a GIZ está investindo.'),
  ('GIZ Brasil: licitações', 'https://www.giz.de/de/pt-br/brasil/ausschreibungen', 'mobilidade', 'GIZ (Cooperação Alemã)', 'Contratações de consultoria dos projetos da GIZ no Brasil. Quase tudo é para empresas, serve de sinal de onde a GIZ está investindo.'),
  ('Instituto Clima e Sociedade (iCS): editais', 'https://climaesociedade.org/editais/', 'meio_ambiente', 'Instituto Clima e Sociedade', 'O Instituto Itaúsa financia editais por meio do iCS e de outros institutos, então esta página mostra as chamadas dele.'),
  ('Instituto Itaúsa', 'https://www.itausa.com.br/en/sustainability/itausa-institute/', 'meio_ambiente', 'Instituto Itaúsa', 'Página institucional: o Itaúsa apoia por meio de parceiros (iCS, Fundo Brasil, Ibirapitanga, Arapyaú). Acompanhe as chamadas dos parceiros.'),
  ('Fundação Grupo Boticário: notícias', 'https://fundacaogrupoboticario.org.br/noticias', 'meio_ambiente', 'Fundação Grupo Boticário', 'Os editais são anunciados aqui. A página dos editais mudou de endereço; se achar o link direto, troque por ele.'),
  ('Itaú Social: editais', 'https://www.itausocial.org.br/editais', 'meio_ambiente', 'Itaú Social', 'Foco em educação e infância; só cai no radar se abrir algo para cidades ou clima.')
) as v(nome, url, gerencia, financiador, observacao)
where not exists (select 1 from public.fontes f where f.url = v.url and f.gerencia = v.gerencia);

-- ---------------------------------------------------------------------------- sites de notícias de Meio ambiente
-- Aparecem em Configurações > Notícias > Sites monitorados, com Meio ambiente selecionado.
insert into public.fontes (nome, url, tipo, secao, gerencia, ativo, observacao, criado_por)
select v.nome, v.url, v.tipo, 'atualidade', 'meio_ambiente', true, v.observacao, 'sugestao'
from (values
  ('((o))eco', 'https://oeco.org.br/feed/', 'rss', 'Feed conferido em dezembro de 2026. Jornalismo ambiental, com foco em biodiversidade e política ambiental.'),
  ('Agência Senado', 'https://www12.senado.leg.br/noticias/rss', 'rss', 'Feed geral do Senado; o robô fica só com o que fala de meio ambiente e clima.'),
  ('Agência Câmara de Notícias', 'https://www.camara.leg.br/noticias/rss/ultimas-noticias', 'rss', 'Endereço não verificado. O robô fica só com o que fala de meio ambiente e clima.'),
  ('Ministério do Meio Ambiente: notícias', 'https://www.gov.br/mma/pt-br/assuntos/noticias', 'pagina', 'Endereço não verificado.')
) as v(nome, url, tipo, observacao)
where not exists (select 1 from public.fontes f where f.url = v.url and f.gerencia = 'meio_ambiente');

-- ---------------------------------------------------------------------------- buscas diárias
insert into public.buscas (consulta, motor, idioma, secao, gerencia, ativo, criado_por)
select v.consulta, v.motor, v.idioma, v.secao, v.gerencia, true, 'sugestao'
from (values
  -- Meio ambiente: oportunidades
  ('chamada pública fundação instituto apoio a projetos clima cidades', 'gemini', 'pt', 'oportunidades', 'meio_ambiente'),
  ('Fundação Grupo Boticário edital apoio a projetos conservação', 'gemini', 'pt', 'oportunidades', 'meio_ambiente'),
  ('Instituto Itaúsa Instituto Clima e Sociedade edital chamada 2026', 'gemini', 'pt', 'oportunidades', 'meio_ambiente'),
  ('Fundo Nacional do Meio Ambiente edital chamamento público municípios', 'gemini', 'pt', 'oportunidades', 'meio_ambiente'),
  ('Fundo Clima BNDES chamada prefeituras adaptação resíduos drenagem', 'gemini', 'pt', 'oportunidades', 'meio_ambiente'),
  ('GIZ Brasil chamada projetos cidades adaptação climática', 'gemini', 'pt', 'oportunidades', 'meio_ambiente'),
  ('IKI call for proposals Brazil cities climate adaptation', 'gemini', 'en', 'oportunidades', 'meio_ambiente'),
  ('call for proposals climate adaptation local governments Latin America', 'gemini', 'en', 'oportunidades', 'meio_ambiente'),
  -- Meio ambiente: notícias
  ('Fundo Clima BNDES novas linhas prefeituras', 'google_news', 'pt', 'atualidade', 'meio_ambiente'),
  ('Plano Clima adaptação municípios governo federal', 'google_news', 'pt', 'atualidade', 'meio_ambiente'),
  ('defesa civil riscos climáticos municípios recursos federais', 'google_news', 'pt', 'atualidade', 'meio_ambiente'),
  ('logística reversa coleta seletiva prefeituras política nacional de resíduos', 'google_news', 'pt', 'atualidade', 'meio_ambiente'),
  ('licenciamento ambiental lei municípios Conama resolução', 'google_news', 'pt', 'atualidade', 'meio_ambiente'),
  ('COP30 cidades financiamento climático prefeitos', 'google_news', 'pt', 'atualidade', 'meio_ambiente'),
  ('ilhas de calor plano municipal prefeitura', 'google_news', 'pt', 'atualidade', 'meio_ambiente'),
  -- Mobilidade: oportunidades
  ('edital Fundo Clima BNDES mobilidade urbana ônibus elétricos prefeituras', 'gemini', 'pt', 'oportunidades', 'mobilidade'),
  ('chamada projetos segurança viária fundação financiamento municípios', 'gemini', 'pt', 'oportunidades', 'mobilidade'),
  ('IKI call for proposals sustainable urban mobility Brazil', 'gemini', 'en', 'oportunidades', 'mobilidade'),
  ('Bloomberg Philanthropies Initiative for Global Road Safety call for proposals', 'gemini', 'en', 'oportunidades', 'mobilidade'),
  -- Mobilidade: notícias
  ('Novo PAC mobilidade urbana seleção municípios', 'google_news', 'pt', 'atualidade', 'mobilidade'),
  ('tarifa zero transporte público prefeituras subsídio', 'google_news', 'pt', 'atualidade', 'mobilidade'),
  ('Contran resolução trânsito municípios', 'google_news', 'pt', 'atualidade', 'mobilidade'),
  ('mortes no trânsito redução velocidade prefeitura dados', 'google_news', 'pt', 'atualidade', 'mobilidade'),
  ('ônibus elétricos prefeitura compra financiamento', 'google_news', 'pt', 'atualidade', 'mobilidade')
) as v(consulta, motor, idioma, secao, gerencia)
where not exists (
  select 1 from public.buscas b
   where b.consulta = v.consulta and b.motor = v.motor and b.secao = v.secao and b.gerencia = v.gerencia
);

notify pgrst, 'reload schema';
