-- Ripetere il controllo nella prenotazione, senza un viaggio HTTP aggiuntivo.
-- Se è stato tolto anche un solo permesso che il server crede attivo,
-- la decisione presa in precedenza non è più affidabile.
create function public.consenso_ancora(p_utente uuid, p_consenso jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v public.consensi%rowtype;
  iniziali text[] := array['groq','cloudflare','openrouter','web','voce','foto','immagini'];
  attivi text[];
begin
  if p_utente is null or jsonb_typeof(p_consenso) is distinct from 'array' then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text,9));
  select * into v from public.consensi where utente = p_utente;
  if not found or v.versione < 2 then attivi := iniziali;
  elsif v.versione = 2 then attivi := iniziali || v.permessi;
  elsif v.versione = 3 then attivi := v.permessi;
  else return false;
  end if;
  return coalesce(to_jsonb(attivi) @> p_consenso,false);
end $$;
revoke all on function public.consenso_ancora(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.consenso_ancora(uuid,jsonb) to service_role;

create function public.prenota_modello(p_candidati jsonb,p_pause jsonb,p_utente uuid,p_consenso jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.consenso_ancora(p_utente,p_consenso) then return null; end if;
  return public.prenota_modello(p_candidati,p_pause);
end $$;
revoke all on function public.prenota_modello(jsonb,jsonb,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.prenota_modello(jsonb,jsonb,uuid,jsonb) to service_role;

create function public.prenota_ricerca(p_utente uuid,p_impronta text,p_prima boolean,p_candidati jsonb,p_pause jsonb,p_consenso jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.consenso_ancora(p_utente,p_consenso) then return '{}'::jsonb; end if;
  return public.prenota_ricerca(p_utente,p_impronta,p_prima,p_candidati,p_pause);
end $$;
revoke all on function public.prenota_ricerca(uuid,text,boolean,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.prenota_ricerca(uuid,text,boolean,jsonb,jsonb,jsonb) to service_role;

create function public.prenota_giudizio(p_impronta text,p_candidati jsonb,p_utente uuid,p_consenso jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.consenso_ancora(p_utente,p_consenso) then return null; end if;
  return public.prenota_giudizio(p_impronta,p_candidati);
end $$;
revoke all on function public.prenota_giudizio(text,jsonb,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.prenota_giudizio(text,jsonb,uuid,jsonb) to service_role;

create function public.prenota_modello_chiave(p_turno uuid,p_candidati jsonb,p_pause jsonb,p_consenso jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.consenso_ancora((select utente from public.turni_api where id=p_turno),p_consenso) then return 'annullata'; end if;
  return public.prenota_modello_chiave(p_turno,p_candidati,p_pause);
end $$;
revoke all on function public.prenota_modello_chiave(uuid,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.prenota_modello_chiave(uuid,jsonb,jsonb,jsonb) to service_role;

create function public.prenota_ricerca_chiave(p_turno uuid,p_prima boolean,p_candidati jsonb,p_pause jsonb,p_consenso jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.consenso_ancora((select utente from public.turni_api where id=p_turno),p_consenso) then return '{"annullata":true}'::jsonb; end if;
  return public.prenota_ricerca_chiave(p_turno,p_prima,p_candidati,p_pause);
end $$;
revoke all on function public.prenota_ricerca_chiave(uuid,boolean,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.prenota_ricerca_chiave(uuid,boolean,jsonb,jsonb,jsonb) to service_role;
