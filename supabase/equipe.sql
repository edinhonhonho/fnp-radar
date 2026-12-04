-- Equipe do Radar mobilidade: foto de cada pessoa e preferência do e-mail diário.
-- Rode no SQL Editor do Supabase, depois do login-google.sql. Pode rodar de novo sem problema.

-- ---------------------------------------------------------------------------- foto
-- A foto vem da conta Google de cada pessoa e é copiada a cada login.
alter table public.membros add column if not exists foto text;

create or replace function public.sincronizar_foto_membro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.membros
     set foto = coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', foto),
         nome = coalesce(nome, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
   where email = lower(new.email);
  return new;
end;
$$;

-- O nome do gatilho vem depois de "radar_incluir_membro" na ordem alfabética, então roda depois dele.
drop trigger if exists radar_sincronizar_foto on auth.users;
create trigger radar_sincronizar_foto
  after insert or update of raw_user_meta_data on auth.users
  for each row execute function public.sincronizar_foto_membro();

-- Quem já entrou alguma vez ganha a foto agora.
update public.membros m
   set foto = coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture')
  from auth.users u
 where lower(u.email) = m.email
   and coalesce(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture') is not null;

-- ---------------------------------------------------------------------------- e-mail diário
-- Todo mundo começa recebendo; a pessoa desliga clicando na própria foto no painel.
alter table public.membros add column if not exists recebe_email boolean not null default true;

-- Membros comuns não editam a tabela membros (só admins mudam papel e acesso).
-- Esta função deixa cada pessoa mudar só a própria preferência de e-mail.
create or replace function public.definir_recebe_email(recebe boolean) returns void
language sql security definer set search_path = public as $$
  update public.membros set recebe_email = recebe where lower(email) = public.email_atual();
$$;
revoke execute on function public.definir_recebe_email(boolean) from public, anon;
grant execute on function public.definir_recebe_email(boolean) to authenticated;

-- Faz a API do Supabase enxergar as colunas e a função novas na hora.
notify pgrst, 'reload schema';
