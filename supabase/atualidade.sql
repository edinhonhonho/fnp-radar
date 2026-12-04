-- Radar mobilidade: seção Atualidade (notícias, governo, leis e normas).
-- Rode no SQL Editor do Supabase depois de schema.sql. Pode rodar de novo sem quebrar nada.

-- Buscas e fontes passam a dizer a que seção servem.
alter table public.buscas add column if not exists secao text not null default 'oportunidades';
alter table public.buscas drop constraint if exists buscas_secao_check;
alter table public.buscas add constraint buscas_secao_check check (secao in ('oportunidades', 'atualidade'));
alter table public.buscas drop constraint if exists buscas_consulta_motor_key;
alter table public.buscas drop constraint if exists buscas_consulta_motor_secao_key;
alter table public.buscas add constraint buscas_consulta_motor_secao_key unique (consulta, motor, secao);
alter table public.buscas drop constraint if exists buscas_motor_check;
alter table public.buscas add constraint buscas_motor_check check (motor in ('gemini', 'google_news', 'ddg', 'camara'));

alter table public.fontes add column if not exists secao text not null default 'oportunidades';
alter table public.fontes drop constraint if exists fontes_secao_check;
alter table public.fontes add constraint fontes_secao_check check (secao in ('oportunidades', 'atualidade'));

-- Notícias
create table if not exists public.noticias (
  id                  bigint generated always as identity primary key,
  titulo              text not null,
  titulo_normalizado  text not null,
  url                 text not null,
  url_canonica        text not null unique,
  veiculo             text,
  publicado_em        timestamptz,
  resumo              text,
  categoria           text not null default 'imprensa' check (categoria in ('imprensa', 'governo', 'norma')),
  escopo              text not null default 'indefinido'
                      check (escopo in ('federal', 'estadual', 'municipal', 'internacional', 'indefinido')),
  uf                  text check (uf is null or uf ~ '^[A-Z]{2}$'),
  municipio           text,
  temas               text[] not null default '{}',
  nota                int not null default 0 check (nota between 0 and 5),
  motivo              text,
  origem              text,
  consulta            text,
  ocorrencias         int not null default 1,
  destaque            boolean not null default false,
  destacado_por       text,
  destacado_em        timestamptz,
  descoberto_em       timestamptz not null default now()
);
-- Bancos que rodaram a primeira versão deste arquivo: acrescenta o porquê da nota.
alter table public.noticias add column if not exists motivo text;
create index if not exists noticias_nota on public.noticias (nota desc, publicado_em desc);
create index if not exists noticias_publicado on public.noticias (publicado_em desc);
create index if not exists noticias_descoberto on public.noticias (descoberto_em desc);
create index if not exists noticias_uf on public.noticias (uf, municipio);

create or replace function public.registrar_destaque() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.destaque is distinct from old.destaque then
    new.destacado_por := case when new.destaque then nullif(public.email_atual(), '') end;
    new.destacado_em  := case when new.destaque then now() end;
  end if;
  return new;
end;
$$;
drop trigger if exists noticias_destaque on public.noticias;
create trigger noticias_destaque before update on public.noticias
  for each row execute function public.registrar_destaque();

alter table public.noticias enable row level security;
drop policy if exists "membros leem" on public.noticias;
create policy "membros leem" on public.noticias for select to authenticated using (public.eh_membro());
drop policy if exists "admins destacam noticias" on public.noticias;
create policy "admins destacam noticias" on public.noticias
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Buscas iniciais da Atualidade (editáveis em Configurações > Buscas diárias)
insert into public.buscas (consulta, motor, idioma, secao, criado_por) values
  ('mobilidade urbana', 'google_news', 'pt', 'atualidade', 'seed'),
  ('segurança viária', 'google_news', 'pt', 'atualidade', 'seed'),
  ('mortes no trânsito', 'google_news', 'pt', 'atualidade', 'seed'),
  ('transporte coletivo ônibus prefeitura', 'google_news', 'pt', 'atualidade', 'seed'),
  ('tarifa zero ônibus', 'google_news', 'pt', 'atualidade', 'seed'),
  ('subsídio transporte público', 'google_news', 'pt', 'atualidade', 'seed'),
  ('ciclovia OR ciclofaixa prefeitura', 'google_news', 'pt', 'atualidade', 'seed'),
  ('BRT OR VLT OR metrô obras', 'google_news', 'pt', 'atualidade', 'seed'),
  ('ônibus elétrico frota', 'google_news', 'pt', 'atualidade', 'seed'),
  ('marco legal do transporte público coletivo', 'google_news', 'pt', 'atualidade', 'seed'),
  ('mobilidade urbana site:gov.br', 'google_news', 'pt', 'atualidade', 'seed'),
  ('trânsito site:gov.br', 'google_news', 'pt', 'atualidade', 'seed'),
  ('Ministério das Cidades mobilidade', 'google_news', 'pt', 'atualidade', 'seed'),
  ('Senatran OR Contran resolução', 'google_news', 'pt', 'atualidade', 'seed'),
  ('projeto de lei trânsito Senado', 'google_news', 'pt', 'atualidade', 'seed'),
  ('trânsito', 'camara', 'pt', 'atualidade', 'seed'),
  ('mobilidade urbana', 'camara', 'pt', 'atualidade', 'seed'),
  ('transporte público', 'camara', 'pt', 'atualidade', 'seed'),
  ('transporte coletivo', 'camara', 'pt', 'atualidade', 'seed')
on conflict (consulta, motor, secao) do nothing;

-- Sites de notícias monitorados pela Atualidade (editáveis em Configurações > Atualidade > Sites monitorados).
-- Os que dizem "não verificado" foram cadastrados sem teste: confira a situação depois da primeira rodada.
insert into public.fontes (nome, url, tipo, secao, observacao, criado_por) values
  ('Agência Senado', 'https://www12.senado.leg.br/noticias/rss', 'rss', 'atualidade', 'Feed geral do Senado; o robô fica só com o que fala de trânsito e transporte.', 'seed'),
  ('Agência Câmara de Notícias', 'https://www.camara.leg.br/noticias/rss/ultimas-noticias', 'rss', 'atualidade', 'Endereço não verificado.', 'seed'),
  ('Diário do Transporte', 'https://diariodotransporte.com.br/feed/', 'rss', 'atualidade', 'Endereço não verificado.', 'seed'),
  ('Ministério das Cidades — Notícias', 'https://www.gov.br/cidades/pt-br/assuntos/noticias-1', 'pagina', 'atualidade', 'Endereço não verificado.', 'seed'),
  ('Ministério dos Transportes — Notícias', 'https://www.gov.br/transportes/pt-br/assuntos/noticias', 'pagina', 'atualidade', 'Endereço não verificado. Inclui Senatran.', 'seed')
on conflict (url) do nothing;

-- Régua da Atualidade: o texto que a IA lê antes de selecionar e dar nota às notícias.
-- A equipe edita em Configurações > Atualidade > Régua de avaliação. Rodar de novo não apaga o que foi editado.
alter table public.perfil add column if not exists texto_atualidade text;
update public.perfil set texto_atualidade = $regua$Somos a equipe de mobilidade da Frente Nacional de Prefeitas e Prefeitos (FNP). Acompanhamos políticas de mobilidade urbana e segurança viária no Brasil com olhar para os municípios: o que muda para as prefeituras, o que elas estão fazendo e o que pode virar regra ou dinheiro para elas.

O que entra (relevante):
- Transporte público, trânsito e segurança viária.
- Mobilidade a pé e de bicicleta, eletromobilidade, logística urbana.
- Políticas urbanas ligadas a deslocamento.

O que fica de fora (não relevante):
- Acidente isolado contado como notícia policial, sem dado agregado, política pública ou debate.
- Mercado de carros, corridas e aviação.
- Chamadas de financiamento com inscrição aberta (essas vão para a seção Oportunidades).
- Conteúdo publicitário.
- Notícias de fora do Brasil sem lição clara para cidades brasileiras.

Nota de 0 a 5 (prioridade de leitura):
5 = ler hoje: muda regra, prazo ou dinheiro para municípios em todo o país (lei aprovada, resolução do Contran, programa federal com recursos, decisão judicial com efeito nacional, projeto de lei avançando com impacto direto).
4 = ler esta semana: política relevante em capital ou grande cidade que serve de referência, dado nacional novo, projeto de lei com efeito para municípios ainda no começo, debate federal que pode virar regra.
3 = vale conhecer: ação municipal ou estadual concreta, com resultado ou decisão.
2 = só se o assunto interessar: obra ou anúncio local pequeno, notícia repetida sem fato novo.
0-1 = periférico.
Pese mais o que afeta muitos municípios, o que tem prazo e o que traz número ou decisão. Pese menos anúncio sem data.

Por que ler: diga em uma frase o que a equipe ganha lendo (ex.: "Muda o limite de velocidade padrão que as prefeituras sinalizam").$regua$
where id = 1 and texto_atualidade is null;

-- Faz a API do Supabase enxergar as colunas novas na hora.
notify pgrst, 'reload schema';
