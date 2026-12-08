-- Duas gerências no mesmo radar: Mobilidade urbana e Meio ambiente.
-- Rode no SQL Editor do Supabase, depois de equipe.sql, atualidade.sql e imagens.sql. Pode rodar de novo sem problema.
-- Tudo o que já existe continua sendo da gerência de mobilidade.

-- ---------------------------------------------------------------------------- de que gerência é cada coisa
alter table public.oportunidades add column if not exists gerencia text not null default 'mobilidade';
alter table public.noticias      add column if not exists gerencia text not null default 'mobilidade';
alter table public.fontes        add column if not exists gerencia text not null default 'mobilidade';
alter table public.buscas        add column if not exists gerencia text not null default 'mobilidade';
alter table public.execucoes     add column if not exists gerencia text not null default 'mobilidade';

create index if not exists oportunidades_gerencia_idx on public.oportunidades (gerencia);
create index if not exists noticias_gerencia_idx on public.noticias (gerencia);

-- ---------------------------------------------------------------------------- o mesmo endereço pode estar nas duas gerências
-- Antes, endereço de página, de notícia, de oportunidade e consulta de busca eram únicos no banco inteiro.
-- Agora são únicos dentro de cada gerência.
do $$
declare
  alvo record;
  c record;
begin
  for alvo in select * from (values
      ('oportunidades', array['url_canonica']),
      ('noticias',      array['url_canonica']),
      ('fontes',        array['url']),
      ('buscas',        array['consulta','motor'])
    ) as t(tabela, colunas)
  loop
    for c in
      select con.conname
        from pg_constraint con
       where con.conrelid = format('public.%I', alvo.tabela)::regclass
         and con.contype = 'u'
         and (select array_agg(a.attname::text order by a.attname)
                from unnest(con.conkey) k join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k)
             in (select array_agg(x order by x) from unnest(alvo.colunas) x
                 union all select array_agg(x order by x) from unnest(alvo.colunas || array['secao']) x)
    loop
      execute format('alter table public.%I drop constraint %I', alvo.tabela, c.conname);
    end loop;
  end loop;
end $$;

create unique index if not exists oportunidades_url_gerencia_uq on public.oportunidades (url_canonica, gerencia);
create unique index if not exists noticias_url_gerencia_uq      on public.noticias (url_canonica, gerencia);
create unique index if not exists fontes_url_gerencia_uq        on public.fontes (url, gerencia);
create unique index if not exists buscas_consulta_gerencia_uq   on public.buscas (consulta, motor, secao, gerencia);

-- ---------------------------------------------------------------------------- em quais gerências cada pessoa está
-- Quem está nas duas recebe os dois e-mails diários.
alter table public.membros add column if not exists gerencias text[] not null default '{mobilidade}';

-- ---------------------------------------------------------------------------- um perfil (régua) por gerência
alter table public.perfil add column if not exists gerencia text not null default 'mobilidade';

do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.perfil'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%id = 1%'
  loop
    execute format('alter table public.perfil drop constraint %I', c);
  end loop;
end $$;

create unique index if not exists perfil_gerencia_uq on public.perfil (gerencia);

insert into public.perfil (id, gerencia, texto, nota_minima_resumo, palavras_extras)
select 2, 'meio_ambiente',
$perfil$Somos a equipe de meio ambiente da Frente Nacional de Prefeitas e Prefeitos (FNP), que trabalha com prefeituras brasileiras.

Interessa: editais, prêmios e linhas de financiamento para adaptação e resiliência climática, drenagem e prevenção de enchentes, áreas verdes e arborização, gestão de resíduos sólidos, saneamento, qualidade do ar, energia limpa e redução de emissões em escala municipal, biodiversidade urbana e financiamento climático para cidades. Aceitamos oportunidades para prefeituras, consórcios, associações de municípios e organizações que apoiam governos locais.

Não interessa: bolsas individuais de estudo, editais só para empresas privadas com fins lucrativos, compras públicas (licitações de obras e serviços), oportunidades fora do Brasil sem elegibilidade para o Brasil, eventos sem financiamento.$perfil$,
4,
array['arboriz','resíduo','saneamento','drenagem','enchente','adaptação','biodiversidade','qualidade do ar','calor extremo','descarboniz','cop30']
where not exists (select 1 from public.perfil where gerencia = 'meio_ambiente');

-- A régua das notícias de meio ambiente fica vazia: o robô usa a padrão até alguém editar em Configurações.

-- ---------------------------------------------------------------------------- buscas para começar
insert into public.buscas (consulta, motor, idioma, secao, gerencia, ativo)
select v.consulta, v.motor, 'pt', v.secao, 'meio_ambiente', true
from (values
  ('edital financiamento adaptação climática municípios', 'gemini', 'oportunidades'),
  ('edital prefeituras resíduos sólidos drenagem arborização', 'gemini', 'oportunidades'),
  ('chamada pública clima cidades prefeituras 2026', 'google_news', 'oportunidades'),
  ('prefeituras adaptação climática enchentes calor extremo', 'google_news', 'atualidade'),
  ('política municipal resíduos sólidos saneamento', 'google_news', 'atualidade'),
  ('arborização áreas verdes prefeitura', 'google_news', 'atualidade'),
  ('qualidade do ar cidades política', 'google_news', 'atualidade'),
  ('financiamento climático cidades brasileiras', 'google_news', 'atualidade')
) as v(consulta, motor, secao)
where not exists (
  select 1 from public.buscas b where b.consulta = v.consulta and b.motor = v.motor and b.secao = v.secao and b.gerencia = 'meio_ambiente'
);

-- ---------------------------------------------------------------------------- admins escolhem as gerências de cada pessoa
-- (a política "admins editam membros" já vale para a coluna nova)

notify pgrst, 'reload schema';
