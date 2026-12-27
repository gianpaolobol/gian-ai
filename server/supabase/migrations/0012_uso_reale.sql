-- Il proprietario non ha più il tetto teorico di 2 ore e di 300 richieste: lo fermano solo le quote vere delle AI, contate in `uso_modelli`.
-- Per gli invitati non cambia nulla: 2 ore a testa e 100 richieste al giorno lasciate libere. Restano per tutti il limite al minuto e l'interruttore.
create or replace function public.prenota_uso(p_utente uuid, p_secondi integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  imp public.impostazioni%rowtype;
  uso public.uso_giornaliero%rowtype;
  oggi date := (now() at time zone 'Europe/Rome')::date;
  questo_minuto timestamptz := date_trunc('minute', now());
  massimo integer;
  padrone boolean;
begin
  if p_secondi < 1 then raise exception 'secondi non validi'; end if;

  select i.proprietario into padrone from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente;
  if padrone is null then return 'non_invitato'; end if;

  select * into imp from public.impostazioni where unica for update;
  if not found or not imp.attivo then return 'spento'; end if;
  if imp.giorno <> oggi then imp.giorno := oggi; imp.richieste := 0; end if;
  if not padrone and imp.richieste >= imp.max_richieste_giorno - 100 then return 'limite_globale'; end if;

  select p.secondi_giorno into massimo
    from public.profili u join public.piani p using (piano) where u.id = p_utente;
  if massimo is null then return 'limite_giorno'; end if;

  insert into public.uso_giornaliero (utente, giorno) values (p_utente, oggi) on conflict do nothing;
  select * into uso from public.uso_giornaliero
    where utente = p_utente and giorno = oggi for update;

  if uso.minuto is distinct from questo_minuto then uso.richieste_minuto := 0; end if;
  if uso.richieste_minuto >= imp.max_richieste_minuto_utente then return 'limite_minuto'; end if;
  if not padrone and uso.secondi + p_secondi > massimo then return 'limite_giorno'; end if;

  update public.uso_giornaliero set secondi = uso.secondi + p_secondi, richieste = uso.richieste + 1,
    minuto = questo_minuto, richieste_minuto = uso.richieste_minuto + 1
    where utente = p_utente and giorno = oggi;
  update public.impostazioni set giorno = oggi, richieste = imp.richieste + 1 where unica;
  return 'ok';
end $$;
