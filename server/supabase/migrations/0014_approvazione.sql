-- Solo la tappa che scrive usa questa firma. La verifica e l'apertura sono
-- nella stessa transazione. Una cancellazione già conclusa impedisce il turno.
create function public.apri_lavoro(p_utente uuid, p_turno uuid, p_messaggio bigint, p_impronta text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.messaggi m join public.approvazioni a on a.messaggio = m.id
    where m.id = p_messaggio and m.utente = p_utente and m.ruolo = 'assistant'
    and a.utente = p_utente and a.impronta = p_impronta for key share of m, a;
  if not found then return 'proposta'; end if;
  -- Bloccare anche gli aggiornamenti del ruolo finché il turno non è aperto.
  perform 1 from auth.users u join public.inviti i on i.email = lower(u.email)
    where u.id = p_utente and i.proprietario for share of i, u;
  if not found then return 'riservato'; end if;
  return public.apri_lavoro(p_utente, p_turno);
end $$;
revoke all on function public.apri_lavoro(uuid,uuid,bigint,text) from public, anon, authenticated;
grant execute on function public.apri_lavoro(uuid,uuid,bigint,text) to service_role;
