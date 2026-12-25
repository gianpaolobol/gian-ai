-- Accesso su invito: entra e usa l'AI solo chi è in elenco. Si esegue una volta, prima di pubblicare l'app.
create table public.inviti (
  email text primary key check (email = lower(btrim(email)) and char_length(email) between 5 and 254),
  -- il proprietario ha una parte della capacità giornaliera riservata
  proprietario boolean not null default false,
  creato_il timestamptz not null default now()
);
alter table public.inviti enable row level security;
revoke all on public.inviti from anon, authenticated;
grant select, insert, delete on public.inviti to service_role;
-- Chi ha già un account resta dentro. Al 25/12/2026 esiste solo quello del proprietario.
insert into public.inviti (email, proprietario) select lower(email), true from auth.users where email is not null;

-- Hook "Before User Created" di Supabase Auth: senza invito l'account non nasce nemmeno.
create function public.controlla_invito(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.inviti where email = lower(btrim(event -> 'user' ->> 'email'))) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'non_invitato'));
end $$;
revoke execute on function public.controlla_invito(jsonb) from public, anon, authenticated;
grant execute on function public.controlla_invito(jsonb) to supabase_auth_admin;

-- Come prima, più due controlli: l'invito (togliendolo l'uso si ferma subito) e 100 richieste al giorno riservate al proprietario.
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
  if imp.richieste >= imp.max_richieste_giorno - (case when padrone then 0 else 100 end) then return 'limite_globale'; end if;

  select p.secondi_giorno into massimo
    from public.profili u join public.piani p using (piano) where u.id = p_utente;
  if massimo is null then return 'limite_giorno'; end if;

  insert into public.uso_giornaliero (utente, giorno) values (p_utente, oggi) on conflict do nothing;
  select * into uso from public.uso_giornaliero
    where utente = p_utente and giorno = oggi for update;

  if uso.minuto is distinct from questo_minuto then uso.richieste_minuto := 0; end if;
  if uso.richieste_minuto >= imp.max_richieste_minuto_utente then return 'limite_minuto'; end if;
  if uso.secondi + p_secondi > massimo then return 'limite_giorno'; end if;

  update public.uso_giornaliero set secondi = uso.secondi + p_secondi, richieste = uso.richieste + 1,
    minuto = questo_minuto, richieste_minuto = uso.richieste_minuto + 1
    where utente = p_utente and giorno = oggi;
  update public.impostazioni set giorno = oggi, richieste = imp.richieste + 1 where unica;
  return 'ok';
end $$;
