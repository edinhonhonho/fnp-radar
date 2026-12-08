-- Cidades de interesse: cada pessoa escolhe as suas no menu da foto, e o robô manda um e-mail
-- sempre que achar uma notícia nova que cite uma delas. Rode no SQL Editor do Supabase. Pode rodar de novo.
alter table public.membros add column if not exists cidades text[] not null default '{}';

-- Cada pessoa muda só a própria lista (membros comuns não editam a tabela).
create or replace function public.definir_minhas_cidades(cidades_novas text[]) returns void
language sql security definer set search_path = public as $$
  update public.membros
     set cidades = array(
       select distinct on (lower(btrim(c))) btrim(c) from unnest(cidades_novas) c
        where btrim(c) <> '' and length(btrim(c)) <= 80 limit 30)
   where lower(email) = public.email_atual();
$$;
revoke execute on function public.definir_minhas_cidades(text[]) from public, anon;
grant execute on function public.definir_minhas_cidades(text[]) to authenticated;

notify pgrst, 'reload schema';
