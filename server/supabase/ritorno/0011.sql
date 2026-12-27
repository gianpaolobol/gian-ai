-- ATTENZIONE: cancella per sempre tutte le chiavi dei programmi e il conto delle richieste di oggi. Rifacendo la 0011 le chiavi vanno create di nuovo.
-- Non tocca chat, messaggi, ricordi, permessi e inviti.
drop function if exists public.prenota_modello_chiave(text, jsonb, jsonb), public.crea_chiave(uuid, text, text, text, boolean), public.elenca_chiavi(uuid), public.annulla_chiave(uuid, uuid), public.apri_chiave(text, integer), public.chiave_esiste(text);
drop table if exists public.chiavi_api, public.uso_api;
