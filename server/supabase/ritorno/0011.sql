-- ATTENZIONE: cancella per sempre tutte le chiavi dei programmi e il conto delle richieste di oggi. Rifacendo la 0011 le chiavi vanno create di nuovo.
-- Non tocca chat, messaggi, ricordi, permessi e inviti. Prima si rimettono `correggi_uso`, `prenota_scultura` e `segna_scultura` com'erano nella 0001 e nella 0008.
-- Prima va ripubblicata un'app che non usa la 0011: quella che la usa, senza, tiene chiuse API ed eliminazione dell'account (la chat funziona).
create or replace function public.prenota_scultura(p_utente uuid, p_codice text, p_impronta text, p_secondi integer, p_candidato jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.sculture%rowtype;
  esito text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text || p_codice, 8));
  perform public.scadi_sculture();
  select * into v from public.sculture where utente = p_utente and codice = p_codice;
  if found then
    if v.impronta <> p_impronta then return 'diverso'; end if;
    if v.stato = 'avviato' then return 'gia'; end if;
    if v.libero_dal > now() then return 'attendi'; end if;
    update public.sculture set stato = 'invio', libero_dal = now() + interval '60 seconds' where utente = p_utente and codice = p_codice;
    return 'riprova';
  end if;
  esito := public.prenota_uso(p_utente, p_secondi);
  if esito <> 'ok' then return esito; end if;
  if public.prenota_modello(jsonb_build_array(p_candidato), '{}'::jsonb) is null then
    perform public.correggi_uso(p_utente, -p_secondi, '{}'::jsonb);
    return 'esaurito';
  end if;
  insert into public.sculture (utente, codice, impronta, libero_dal) values (p_utente, p_codice, p_impronta, now() + interval '60 seconds');
  return 'nuovo';
end $$;
alter table public.sculture drop column if exists da_riprendere, drop column if exists tentativo;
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
revoke execute on function public.segna_scultura(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.segna_scultura(uuid, text, text, integer) to service_role;
create or replace function public.correggi_uso(p_utente uuid, p_delta integer, p_pause jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.metti_in_pausa(p_pause);
  update public.uso_giornaliero set secondi = greatest(0, secondi + p_delta)
    where utente = p_utente and giorno = (now() at time zone 'Europe/Rome')::date;
end $$;
drop function if exists public.approvazione_di(uuid, bigint, text, text, jsonb), public.riprendi_scultura(uuid, text, uuid), public.segna_scultura(uuid, text, text, integer, uuid), public.fine_turno(uuid, integer, jsonb), public.inizia_chat(uuid, integer, text, jsonb, text, uuid), public.prenota_uso(uuid, integer, uuid), public.apri_lavoro(uuid, uuid), public.turno_rinunciato(uuid), public.chiudi_api(uuid, jsonb, boolean), public.prenota_ricerca_chiave(uuid, boolean, jsonb, jsonb), public.prenota_modello_chiave(uuid, jsonb, jsonb), public.turno_vivo(uuid), public.apri_chiave(uuid, text, integer, integer, text), public.rinuncia_eliminazione(uuid), public.prepara_eliminazione(uuid, uuid), public.crea_chiave(uuid, text, text, text, boolean, boolean), public.elenca_chiavi(uuid), public.annulla_chiave(uuid, uuid), public.chiave_esiste(text), public.stato_turni(uuid, uuid), public.restituisci_uso(uuid, integer, jsonb, date), public.pause_in_ordine(jsonb);
drop table if exists public.approvazioni, public.eliminazioni_account, public.turni_rinunciati, public.turni_api, public.chiavi_api, public.uso_api;
