-- Radar de Editais — login só com Google e só para contas @fnp.org.br
-- Rode este arquivo inteiro no SQL Editor do Supabase, depois do schema.sql e do seed.sql.
-- Pode rodar de novo sem quebrar nada. Para trocar o domínio, mude a função dominio_permitido().

-- Domínio aceito
create or replace function public.dominio_permitido() returns text
language sql immutable as $$ select 'fnp.org.br' $$;

-- Quem foi bloqueado por um admin continua na lista, mas sem acesso
alter table public.membros add column if not exists ativo boolean not null default true;

-- Só entra quem: fez login pelo Google, tem e-mail do domínio e está ativo na equipe.
-- O provedor vem de app_metadata, que só o servidor do Supabase escreve.
-- 'provider' guarda só o primeiro jeito de entrar; 'providers' lista todos,
-- por isso uma conta criada por e-mail e depois ligada ao Google também vale.
create or replace function public.eh_membro() returns boolean
language sql stable security definer set search_path = public as $$
  select (coalesce(auth.jwt() -> 'app_metadata' ->> 'provider', '') = 'google'
          or coalesce(auth.jwt() -> 'app_metadata' -> 'providers', '[]'::jsonb) ? 'google')
     and public.email_atual() like '%@' || public.dominio_permitido()
     and exists (select 1 from public.membros m
                 where lower(m.email) = public.email_atual() and m.ativo);
$$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_membro()
     and exists (select 1 from public.membros m
                 where lower(m.email) = public.email_atual() and m.papel = 'admin');
$$;

-- A primeira pessoa do domínio a entrar vira admin; as seguintes entram como membro.
create or replace function public.incluir_membro_novo() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e text := lower(new.email);
begin
  if e like '%@' || public.dominio_permitido() then
    insert into public.membros (email, nome, papel)
    values (
      e,
      coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
      case when exists (select 1 from public.membros where papel = 'admin' and ativo
                        and email like '%@' || public.dominio_permitido())
           then 'membro' else 'admin' end
    )
    on conflict (email) do update
      set nome = coalesce(public.membros.nome, excluded.nome);
  end if;
  return new;
end;
$$;

drop trigger if exists radar_incluir_membro on auth.users;
create trigger radar_incluir_membro
  after insert on auth.users
  for each row execute function public.incluir_membro_novo();

-- Gancho "Before User Created": recusa a criação de contas fora do domínio.
-- Ative em Authentication → Hooks → Before User Created → Postgres → public.hook_somente_dominio.
create or replace function public.hook_somente_dominio(event jsonb) returns jsonb
language plpgsql as $$
begin
  if lower(coalesce(event -> 'user' ->> 'email', '')) like '%@' || public.dominio_permitido() then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Use sua conta Google @' || public.dominio_permitido() || '.'
  ));
end;
$$;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_somente_dominio(jsonb) to supabase_auth_admin;
grant execute on function public.dominio_permitido() to supabase_auth_admin;
revoke execute on function public.hook_somente_dominio(jsonb) from public, anon, authenticated;

-- Contas do domínio que já existiam antes deste arquivo entram na equipe
insert into public.membros (email, nome, papel)
select lower(u.email), coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'), 'membro'
from auth.users u
where lower(u.email) like '%@' || public.dominio_permitido()
on conflict (email) do nothing;

-- Admins antigos de fora do domínio (o e-mail pessoal do seed) saem da lista
delete from public.membros where email not like '%@' || public.dominio_permitido();

-- Se ainda não há admin do domínio, a conta mais antiga vira admin
update public.membros set papel = 'admin'
where email = (select email from public.membros where ativo order by criado_em limit 1)
  and not exists (select 1 from public.membros where papel = 'admin' and ativo);

-- Membros podem ver a lista da equipe; só admins mudam papel ou bloqueiam
drop policy if exists "admins gerenciam membros" on public.membros;
create policy "admins gerenciam membros" on public.membros
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
