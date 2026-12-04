-- Radar de Editais de Mobilidade — esquema do banco (Supabase / Postgres)
-- Rode este arquivo inteiro no SQL Editor do Supabase. Pode rodar de novo sem quebrar nada.

create extension if not exists pg_trgm;
create extension if not exists unaccent;

-- ---------------------------------------------------------------------------
-- Equipe: quem pode entrar no painel
-- ---------------------------------------------------------------------------
create table if not exists public.membros (
  email      text primary key,
  nome       text,
  papel      text not null default 'membro' check (papel in ('admin', 'membro')),
  criado_em  timestamptz not null default now()
);

create or replace function public.email_atual() returns text
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.eh_membro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros m where lower(m.email) = public.email_atual());
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros m
                 where lower(m.email) = public.email_atual() and m.papel = 'admin');
$$;

-- ---------------------------------------------------------------------------
-- Perfil: a régua que o modelo usa para dar nota (editável no painel)
-- ---------------------------------------------------------------------------
create table if not exists public.perfil (
  id                    int primary key default 1 check (id = 1),
  texto                 text not null,
  nota_minima_resumo    int  not null default 4 check (nota_minima_resumo between 0 and 5),
  palavras_extras       text[] not null default '{}',
  atualizado_em         timestamptz not null default now(),
  atualizado_por        text
);

-- ---------------------------------------------------------------------------
-- Fontes monitoradas (lista fixa, editável no painel)
-- ---------------------------------------------------------------------------
create table if not exists public.fontes (
  id                  bigint generated always as identity primary key,
  nome                text not null,
  url                 text not null unique,
  tipo                text not null check (tipo in ('pagina', 'agregador', 'rss')),
  financiador         text,
  ativo               boolean not null default true,
  observacao          text,
  snapshot_links      jsonb not null default '[]'::jsonb,
  ultima_verificacao  timestamptz,
  ultimo_status       text,
  links_novos_ultima  int not null default 0,
  falhas_seguidas     int not null default 0,
  criado_por          text,
  criado_em           timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Buscas abertas diárias (editáveis no painel)
-- ---------------------------------------------------------------------------
create table if not exists public.buscas (
  id          bigint generated always as identity primary key,
  consulta    text not null,
  motor       text not null default 'gemini' check (motor in ('gemini', 'google_news', 'ddg')),
  idioma      text not null default 'pt' check (idioma in ('pt', 'en', 'es')),
  ativo       boolean not null default true,
  criado_por  text,
  criado_em   timestamptz not null default now(),
  unique (consulta, motor)
);

-- ---------------------------------------------------------------------------
-- Oportunidades: editais, prêmios e sinais
-- ---------------------------------------------------------------------------
create table if not exists public.oportunidades (
  id                  bigint generated always as identity primary key,
  tipo                text not null check (tipo in ('edital', 'premio', 'sinal')),
  titulo              text not null,
  titulo_normalizado  text not null,
  financiador         text,
  url                 text not null,
  url_canonica        text not null unique,
  urls_alternativas   text[] not null default '{}',
  resumo              text,
  elegiveis           text[] not null default '{}',
  abrangencia         text,
  valor_min           numeric,
  valor_max           numeric,
  moeda               text,
  prazo               date,
  temas               text[] not null default '{}',
  nota                int not null default 0 check (nota between 0 and 5),
  justificativa       text,
  idioma              text,
  origem              text check (origem in ('pagina', 'agregador', 'rss', 'busca')),
  fonte_id            bigint references public.fontes (id) on delete set null,
  consulta            text,
  ocorrencias         int not null default 1,
  status              text not null default 'novo'
                      check (status in ('novo', 'avaliando', 'vai_submeter', 'submetido', 'descartado', 'arquivado')),
  responsavel         text,
  anotacoes           text,
  descoberto_em       timestamptz not null default now(),
  atualizado_em       timestamptz not null default now()
);

create index if not exists oportunidades_titulo_trgm on public.oportunidades using gin (titulo_normalizado gin_trgm_ops);
create index if not exists oportunidades_descoberto on public.oportunidades (descoberto_em desc);
create index if not exists oportunidades_prazo on public.oportunidades (prazo);
create index if not exists oportunidades_status on public.oportunidades (status);

-- Histórico de mudanças feitas pela equipe (status, responsável, anotações)
create table if not exists public.historico (
  id               bigint generated always as identity primary key,
  oportunidade_id  bigint not null references public.oportunidades (id) on delete cascade,
  autor            text,
  campo            text not null,
  de               text,
  para             text,
  em               timestamptz not null default now()
);
create index if not exists historico_oportunidade on public.historico (oportunidade_id, em desc);

create or replace function public.registrar_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  quem text := nullif(public.email_atual(), '');
begin
  new.atualizado_em := now();
  if new.status is distinct from old.status then
    insert into historico (oportunidade_id, autor, campo, de, para)
    values (new.id, coalesce(quem, 'radar'), 'status', old.status, new.status);
  end if;
  if new.responsavel is distinct from old.responsavel then
    insert into historico (oportunidade_id, autor, campo, de, para)
    values (new.id, coalesce(quem, 'radar'), 'responsavel', old.responsavel, new.responsavel);
  end if;
  if new.anotacoes is distinct from old.anotacoes then
    insert into historico (oportunidade_id, autor, campo, de, para)
    values (new.id, coalesce(quem, 'radar'), 'anotacoes', left(old.anotacoes, 200), left(new.anotacoes, 200));
  end if;
  if new.prazo is distinct from old.prazo then
    insert into historico (oportunidade_id, autor, campo, de, para)
    values (new.id, coalesce(quem, 'radar'), 'prazo', old.prazo::text, new.prazo::text);
  end if;
  return new;
end;
$$;

drop trigger if exists oportunidades_historico on public.oportunidades;
create trigger oportunidades_historico
  before update on public.oportunidades
  for each row execute function public.registrar_historico();

-- Links já avaliados (evita gastar cota do modelo duas vezes com o mesmo link)
create table if not exists public.vistos (
  url_hash   text primary key,
  url        text not null,
  resultado  text not null,
  visto_em   timestamptz not null default now()
);

-- Registro de cada execução diária
create table if not exists public.execucoes (
  id             bigint generated always as identity primary key,
  iniciado_em    timestamptz not null default now(),
  terminado_em   timestamptz,
  status         text not null default 'rodando' check (status in ('rodando', 'ok', 'parcial', 'erro')),
  estatisticas   jsonb not null default '{}'::jsonb,
  log            text
);

-- ---------------------------------------------------------------------------
-- Segurança (RLS): só membros da equipe leem e editam. O robô usa a service key.
-- ---------------------------------------------------------------------------
alter table public.membros       enable row level security;
alter table public.perfil        enable row level security;
alter table public.fontes        enable row level security;
alter table public.buscas        enable row level security;
alter table public.oportunidades enable row level security;
alter table public.historico     enable row level security;
alter table public.vistos        enable row level security;
alter table public.execucoes     enable row level security;

do $$
declare t text;
begin
  foreach t in array array['membros','perfil','fontes','buscas','oportunidades','historico','execucoes'] loop
    execute format('drop policy if exists "membros leem" on public.%I', t);
    execute format('create policy "membros leem" on public.%I for select to authenticated using (public.eh_membro())', t);
  end loop;
end $$;

drop policy if exists "membros editam oportunidades" on public.oportunidades;
drop policy if exists "admins editam oportunidades" on public.oportunidades;
create policy "admins editam oportunidades" on public.oportunidades
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "membros editam perfil" on public.perfil;
drop policy if exists "admins editam perfil" on public.perfil;
create policy "admins editam perfil" on public.perfil
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "membros gerenciam fontes" on public.fontes;
drop policy if exists "admins gerenciam fontes" on public.fontes;
create policy "admins gerenciam fontes" on public.fontes
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "membros gerenciam buscas" on public.buscas;
drop policy if exists "admins gerenciam buscas" on public.buscas;
create policy "admins gerenciam buscas" on public.buscas
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "admins gerenciam membros" on public.membros;
create policy "admins gerenciam membros" on public.membros
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Membros não apagam oportunidades (arquivam). Histórico é só leitura.
