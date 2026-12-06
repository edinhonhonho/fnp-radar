-- Foto de capa de editais, prêmios, sinais e notícias (usada na página Início).
-- Pode rodar mais de uma vez. Rode no SQL Editor do Supabase.
alter table public.oportunidades add column if not exists imagem text;
alter table public.noticias add column if not exists imagem text;
notify pgrst, 'reload schema';
