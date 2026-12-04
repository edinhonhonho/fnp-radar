-- Radar de Editais de Mobilidade — dados iniciais
-- Rode depois do schema.sql. Pode rodar de novo: não duplica nada.

-- 1) Primeiro admin. Troque/adicione os e-mails da equipe aqui ou depois pelo painel (aba Equipe).
insert into public.membros (email, nome, papel) values
  ('edsonvargas125@gmail.com', 'Edinho', 'admin')
on conflict (email) do nothing;

-- 2) Perfil usado pelo modelo para dar nota de aderência (editável no painel, aba Ajustes)
insert into public.perfil (id, texto, nota_minima_resumo, palavras_extras) values (1,
$perfil$Somos uma equipe que trabalha com mobilidade urbana junto a prefeituras brasileiras (perfil semelhante ao da Frente Nacional de Prefeitas e Prefeitos e do WRI Brasil).

Interessa: editais, chamadas, prêmios, desafios e fundos de porte relevante (idealmente acima de US$ 100 mil ou equivalente, mas prêmios de visibilidade também contam) sobre transporte coletivo, segurança viária, mobilidade ativa (a pé e bicicleta), descarbonização e eletrificação do transporte, clima e cidades, dados e tecnologia para mobilidade, logística urbana e planejamento urbano.

Elegibilidade ideal: prefeituras, consórcios ou redes de municípios, organizações da sociedade civil e associações de municípios no Brasil, ou programas abertos à América Latina / ao Sul Global que incluam o Brasil.

Também interessam SINAIS: um financiador (Bloomberg Philanthropies, Google.org, FedEx, Itaúsa, BID, CAF, Banco Mundial, GIZ, fundações, embaixadas, ministérios) anunciando novo programa, nova rodada, nova cidade-alvo, novo fundo ou nova parceria ligada a mobilidade ou clima urbano, mesmo sem chamada aberta.

Não interessa: bolsas individuais de estudo, editais só para empresas privadas com fins lucrativos, compras públicas (licitações de obras e serviços), oportunidades fora do Brasil sem elegibilidade para o Brasil, eventos sem financiamento.$perfil$,
  4, '{}')
on conflict (id) do nothing;

-- 3) Lista fixa de páginas monitoradas (adicione mais pelo painel, aba Fontes)
insert into public.fontes (nome, url, tipo, financiador, observacao, criado_por) values
  ('Bloomberg Philanthropies — Press', 'https://www.bloomberg.org/press/', 'pagina', 'Bloomberg Philanthropies', 'Comunicados: bom para sinais (novas iniciativas e cidades).', 'seed'),
  ('Google.org — Latest', 'https://www.google.org/latest/', 'pagina', 'Google.org', 'Novidades, Impact Challenges e aceleradoras.', 'seed'),
  ('Instituto Itaúsa', 'https://www.itausa.com.br/sustentabilidade/instituto-itausa/', 'pagina', 'Itaúsa', null, 'seed'),
  ('Instituto Clima e Sociedade — Editais', 'https://climaesociedade.org/editais/', 'pagina', 'Instituto Clima e Sociedade', null, 'seed'),
  ('Instituto Clima e Sociedade — Notícias', 'https://climaesociedade.org/noticias/', 'pagina', 'Instituto Clima e Sociedade', null, 'seed'),
  ('UN Road Safety Fund — Call for proposals', 'https://roadsafetyfund.un.org/what-we-do/call-for-proposals', 'pagina', 'UN Road Safety Fund', null, 'seed'),
  ('UN Road Safety Fund — Início', 'https://roadsafetyfund.un.org/', 'pagina', 'UN Road Safety Fund', null, 'seed'),
  ('FIA Foundation — News', 'https://www.fiafoundation.org/news/', 'pagina', 'FIA Foundation', 'Segurança viária; anuncia rodadas de grants.', 'seed'),
  ('VREF — Funding and opportunities', 'https://vref.se/funding-and-opportunities/', 'pagina', 'Volvo Research and Educational Foundations', 'Financia pesquisa em mobilidade urbana no Sul Global.', 'seed'),
  ('TUMI — Challenges', 'https://transformative-mobility.org/focus-area/tumi-challenges/', 'pagina', 'TUMI / GIZ', null, 'seed'),
  ('TUMI — Blog', 'https://transformative-mobility.org/blog/', 'pagina', 'TUMI / GIZ', null, 'seed'),
  ('CAF — Convocatorias', 'https://www.caf.com/es/convocatorias/', 'pagina', 'CAF', 'Endereço não verificado: confira a saúde da fonte após a 1ª execução.', 'seed'),
  ('fundsforNGOs — Transportation', 'https://www2.fundsforngos.org/category/transportation/', 'agregador', null, 'Agregador global: muito ruído, o filtro e a nota fazem a triagem.', 'seed')
on conflict (url) do nothing;

-- 4) Buscas abertas diárias (adicione mais pelo painel, aba Fontes > Buscas)
--    motor 'gemini'      = busca no Google via Gemini (cota grátis diária)
--    motor 'google_news' = RSS do Google Notícias (sem chave, ótimo para sinais)
--    motor 'ddg'         = DuckDuckGo (opcional, pode ser bloqueado de vez em quando)
insert into public.buscas (consulta, motor, idioma, criado_por) values
  ('edital aberto mobilidade urbana para municípios brasileiros', 'gemini', 'pt', 'seed'),
  ('chamada pública financiamento segurança viária cidades Brasil', 'gemini', 'pt', 'seed'),
  ('prêmio mobilidade urbana sustentável inscrições abertas', 'gemini', 'pt', 'seed'),
  ('call for proposals urban mobility cities Latin America', 'gemini', 'en', 'seed'),
  ('road safety grant call for proposals cities low and middle income countries', 'gemini', 'en', 'seed'),
  ('sustainable urban transport funding open call municipalities global south', 'gemini', 'en', 'seed'),
  ('convocatoria movilidad urbana sostenible ciudades América Latina', 'gemini', 'es', 'seed'),
  ('FedEx Cares grants road safety transportation nonprofits', 'gemini', 'en', 'seed'),
  ('Google.org impact challenge cities climate transportation', 'gemini', 'en', 'seed'),
  ('Bloomberg Philanthropies new cities initiative transport road safety', 'gemini', 'en', 'seed'),
  ('edital mobilidade urbana', 'google_news', 'pt', 'seed'),
  ('chamamento público mobilidade', 'google_news', 'pt', 'seed'),
  ('prêmio mobilidade urbana', 'google_news', 'pt', 'seed'),
  ('Bloomberg Philanthropies cidades', 'google_news', 'pt', 'seed'),
  ('Itaúsa mobilidade urbana', 'google_news', 'pt', 'seed'),
  ('"call for proposals" road safety', 'google_news', 'en', 'seed')
on conflict (consulta, motor) do nothing;
