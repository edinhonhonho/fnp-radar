-- Só admins mudam alguma coisa pelo painel. Membros continuam vendo tudo.
-- Rode depois de schema.sql, seed.sql e login-google.sql. Pode rodar de novo sem problema.
-- O robô diário usa a chave service_role, que não passa por estas regras.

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
