-- Notificações no celular (PWA). Rode uma vez no SQL Editor do Supabase.
-- O painel guarda a assinatura de cada aparelho; o robô manda o aviso depois de cada rodada.

-- Chaves do envio (VAPID). O robô cria o par na primeira rodada e guarda aqui. A pública o painel lê;
-- a privada só o robô enxerga (a tabela não tem política de leitura, só a chave de serviço acessa).
create table if not exists public.push_chaves (
  id        int primary key default 1 check (id = 1),
  publica   text not null,
  privada   text not null,
  criada_em timestamptz not null default now()
);
alter table public.push_chaves enable row level security;
revoke all on public.push_chaves from anon, authenticated;

create or replace function public.chave_publica_push() returns text
language sql stable security definer set search_path = public as $$
  select publica from public.push_chaves where id = 1;
$$;
revoke execute on function public.chave_publica_push() from public, anon;
grant execute on function public.chave_publica_push() to authenticated;

-- Um aparelho (navegador ou app instalado) por linha.
create table if not exists public.push_assinaturas (
  id              bigint generated always as identity primary key,
  email           text not null,
  endpoint        text not null unique,
  chave_p256dh    text not null,
  chave_auth      text not null,
  aparelho        text,
  criada_em       timestamptz not null default now(),
  ultimo_envio_em timestamptz
);
create index if not exists push_assinaturas_email on public.push_assinaturas (lower(email));
alter table public.push_assinaturas enable row level security;
drop policy if exists "ver as proprias assinaturas" on public.push_assinaturas;
create policy "ver as proprias assinaturas" on public.push_assinaturas
  for select to authenticated using (public.eh_membro() and lower(email) = public.email_atual());

-- Quem registra e quem remove passa por estas funções: o aparelho passa a ser de quem entrou por último.
create or replace function public.registrar_push(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_membro() then raise exception 'Seu e-mail ainda não está na equipe.'; end if;
  insert into public.push_assinaturas (email, endpoint, chave_p256dh, chave_auth, aparelho)
  values (public.email_atual(), p_endpoint, p_p256dh, p_auth, p_aparelho)
  on conflict (endpoint) do update
    set email = excluded.email, chave_p256dh = excluded.chave_p256dh, chave_auth = excluded.chave_auth,
        aparelho = excluded.aparelho;
end $$;

create or replace function public.remover_push(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_assinaturas where endpoint = p_endpoint and lower(email) = public.email_atual();
$$;

revoke execute on function public.registrar_push(text, text, text, text) from public, anon;
revoke execute on function public.remover_push(text) from public, anon;
grant execute on function public.registrar_push(text, text, text, text) to authenticated;
grant execute on function public.remover_push(text) to authenticated;
