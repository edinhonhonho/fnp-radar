-- Disparo do robô às 7h17 (rodada com e-mail) e às 12h00 (só notícias, sem e-mail), feito pelo próprio Supabase.
-- Motivo: o agendamento do GitHub Actions não garante horário e chega a atrasar horas.
-- O Supabase chama a API do GitHub no horário certo; os horários do GitHub ficam só como reserva.
--
-- Antes de rodar: troque COLE_O_TOKEN_AQUI pelo token do GitHub (fine-grained, só o repositório
-- fnp-radar, permissão Actions: Read and write). O token fica guardado cifrado no Vault do Supabase.
-- Pode rodar de novo, por exemplo para trocar o token quando ele vencer.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Guarda (ou troca) o token no Vault.
do $$
declare
  novo text := 'COLE_O_TOKEN_AQUI';
  existente uuid;
begin
  if novo = 'COLE_O_TOKEN_AQUI' then
    raise exception 'Troque COLE_O_TOKEN_AQUI pelo token do GitHub antes de rodar.';
  end if;
  select id into existente from vault.secrets where name = 'github_token_radar';
  if existente is null then
    perform vault.create_secret(novo, 'github_token_radar', 'Dispara o Radar mobilidade no GitHub Actions');
  else
    perform vault.update_secret(existente, novo);
  end if;
end $$;

-- Função que pede ao GitHub para rodar o robô agora.
create or replace function public.disparar_radar() returns bigint
language sql security definer set search_path = public, extensions as $$
  select net.http_post(
    url := 'https://api.github.com/repos/edinhonhonho/fnp-radar/actions/workflows/radar-diario.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'github_token_radar'),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'fnp-radar-supabase',
      'Content-Type', 'application/json'
    ),
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('agendado', 'true'))
  );
$$;
revoke execute on function public.disparar_radar() from public, anon, authenticated;

-- Mesma coisa para a rodada do meio-dia: só busca notícias e não manda e-mail.
create or replace function public.disparar_radar_meio_dia() returns bigint
language sql security definer set search_path = public, extensions as $$
  select net.http_post(
    url := 'https://api.github.com/repos/edinhonhonho/fnp-radar/actions/workflows/radar-diario.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'github_token_radar'),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'fnp-radar-supabase',
      'Content-Type', 'application/json'
    ),
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('meio_dia', 'true'))
  );
$$;
revoke execute on function public.disparar_radar_meio_dia() from public, anon, authenticated;

-- Agenda: 10:17 UTC = 07:17 em Brasília, todos os dias. Rodar de novo só atualiza o horário.
select cron.schedule('radar-mobilidade-diario', '17 10 * * *', 'select public.disparar_radar()');
-- 15:00 UTC = 12:00 em Brasília, todos os dias.
select cron.schedule('radar-meio-dia', '0 15 * * *', 'select public.disparar_radar_meio_dia()');

-- Para testar agora, rode a linha abaixo e confira em GitHub > Actions se uma rodada começou:
-- select public.disparar_radar();
-- A resposta do GitHub aparece em: select status_code, content from net._http_response order by created desc limit 1;
-- (status 204 = deu certo; 401 = token errado; 403 ou 404 = token sem a permissão Actions ou sem o repositório)
