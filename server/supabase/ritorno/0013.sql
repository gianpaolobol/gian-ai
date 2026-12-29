-- Rimette il tetto di 40 ricerche al giorno per il proprietario. Nessun dato si perde.
create or replace function public.prenota_ricerca(p_utente uuid, p_impronta text, p_prima boolean, p_candidati jsonb, p_pause jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  trovata jsonb;
  padrone boolean;
  fatte integer;
  scelto text;
  oggi date := (now() at time zone 'Europe/Rome')::date;
begin
  if p_impronta is not null then
    select risposta into trovata from public.ricerche_recenti where impronta = p_impronta and creata_il > now() - interval '3 hours';
    if found then return jsonb_build_object('risposta', trovata); end if;
  end if;
  select i.proprietario into padrone from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente;
  if padrone is null then return '{"limite": true}'::jsonb; end if;
  if p_prima then
    select ricerche into fatte from public.uso_giornaliero where utente = p_utente and giorno = oggi for update;
    if coalesce(fatte, 0) >= (case when padrone then 40 else 10 end) then return '{"limite": true}'::jsonb; end if;
  end if;
  scelto := public.prenota_modello(p_candidati, p_pause);
  if scelto is null then return '{}'::jsonb; end if;
  if p_prima then update public.uso_giornaliero set ricerche = ricerche + 1 where utente = p_utente and giorno = oggi; end if;
  return jsonb_build_object('id', scelto);
end $$;
