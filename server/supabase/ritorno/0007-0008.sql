-- Torna a prima delle migrazioni 0007 e 0008. Non tocca chat, ricordi o contatori: si perdono solo le prove, e le chat riaperte valgono come riservate.
-- La versione dell'app pubblicata prima di queste migrazioni funziona sia con sia senza.
drop function if exists public.annulla_scultura(uuid, text, integer);
drop function if exists public.prenota_scultura(uuid, text, text, integer, jsonb);
drop table if exists public.sculture;
alter table public.messaggi drop column if exists prova;
