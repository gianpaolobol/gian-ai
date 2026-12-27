-- ATTENZIONE: cancella per sempre tutte le chiavi dei programmi e il conto delle richieste di oggi. Rifacendo la 0011 le chiavi vanno create di nuovo.
-- Non tocca chat, messaggi, ricordi, permessi e inviti.
drop function if exists public.chiudi_api(text, uuid, integer, jsonb, boolean), public.prenota_ricerca_chiave(text, uuid, boolean, jsonb, jsonb), public.prenota_modello_chiave(text, jsonb, jsonb), public.chiave_viva(text), public.crea_chiave(uuid, text, text, text, boolean, boolean), public.elenca_chiavi(uuid), public.annulla_chiave(uuid, uuid), public.apri_chiave(text, integer), public.chiave_esiste(text);
drop table if exists public.chiavi_api, public.uso_api;
