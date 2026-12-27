-- La prima scelta di una persona parte da ciò che era acceso. Prima quel punto di partenza si calcolava fuori dalla transazione:
-- due tasti premuti insieme potevano riaccendere una voce appena spenta. Qui lo decide la riga, dentro lo stesso blocco.
create function public.cambia_consenso(p_utente uuid, p_concedi text[], p_togli text[], p_versione integer, p_base text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.consensi%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 9));
  select * into v from public.consensi where utente = p_utente;
  -- Una scelta già scritta con questo testo vale sempre più del punto di partenza.
  if v.versione is distinct from p_versione then v.permessi := p_base; end if;
  insert into public.consensi (utente, permessi, versione)
    values (p_utente, array(select distinct x from unnest(coalesce(v.permessi, '{}') || p_concedi) x where x <> all (p_togli) order by x), p_versione)
    on conflict (utente) do update set permessi = excluded.permessi, versione = excluded.versione, dato_il = now();
  return public.leggi_consenso(p_utente);
end $$;
revoke execute on function public.cambia_consenso(uuid, text[], text[], integer, text[]) from public, anon, authenticated;
grant execute on function public.cambia_consenso(uuid, text[], text[], integer, text[]) to service_role;
