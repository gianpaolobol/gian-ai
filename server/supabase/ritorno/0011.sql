-- ATTENZIONE: cancella per sempre tutte le chiavi dei programmi e il conto delle richieste di oggi. Rifacendo la 0011 le chiavi vanno create di nuovo.
-- Non tocca chat, messaggi, ricordi, permessi e inviti. Prima si rimette `segna_scultura` com'era nella 0008.
create or replace function public.segna_scultura(p_utente uuid, p_codice text, p_esito text, p_secondi integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_esito = 'rifiutato' then
    delete from public.sculture where utente = p_utente and codice = p_codice and stato <> 'avviato';
    if found then perform public.correggi_uso(p_utente, -p_secondi, '{}'::jsonb); end if;
  else
    update public.sculture set stato = p_esito, libero_dal = now() + interval '15 seconds'
      where utente = p_utente and codice = p_codice and stato <> 'avviato';
  end if;
end $$;
drop function if exists public.chiudi_api(uuid, integer, jsonb, boolean), public.prenota_ricerca_chiave(uuid, integer, boolean, jsonb, jsonb), public.prenota_modello_chiave(uuid, integer, jsonb, jsonb), public.inizia_api(uuid, integer, integer, text), public.turno_vivo(uuid), public.crea_chiave(uuid, text, text, text, boolean, boolean), public.elenca_chiavi(uuid), public.annulla_chiave(uuid, uuid), public.apri_chiave(text, integer, integer), public.chiave_esiste(text), public.restituisci_uso(uuid, integer, jsonb, date), public.pause_in_ordine(jsonb), public.attesa_chiave(uuid), public.scadenza_turno(integer);
drop table if exists public.turni_api, public.chiavi_api, public.uso_api;
