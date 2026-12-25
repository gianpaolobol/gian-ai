-- Gian AI — schema iniziale.
-- Si esegue una volta nell'SQL Editor di Supabase (piano gratuito).
-- Principio: il client legge solo i propri dati; contatori, piani e quote si cambiano solo dal server.

create table public.piani (
  piano text primary key,
  secondi_giorno integer not null check (secondi_giorno > 0)
);
-- Metrica: secondi di capacità al giorno. Plus = 5 volte Pro. Approvata da Gian il 24/12/2026.
insert into public.piani values ('free', 7200), ('pro', 18000), ('plus', 90000);

create table public.profili (
  id uuid primary key references auth.users (id) on delete cascade,
  piano text not null default 'free' references public.piani (piano),
  creato_il timestamptz not null default now()
);

create table public.conversazioni (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titolo text not null default 'Nuova chat' check (char_length(titolo) <= 120),
  aggiornata_il timestamptz not null default now(),
  unique (id, utente)
);
create index conversazioni_recenti on public.conversazioni (utente, aggiornata_il desc);

create table public.messaggi (
  id bigint generated always as identity primary key,
  conversazione uuid not null,
  utente uuid not null default auth.uid(),
  ruolo text not null check (ruolo in ('user', 'assistant')),
  testo text not null check (char_length(testo) between 1 and 40000),
  modello text check (char_length(modello) <= 80),
  creato_il timestamptz not null default now(),
  -- la coppia garantisce che un messaggio non finisca nella chat di un altro utente
  foreign key (conversazione, utente) references public.conversazioni (id, utente) on delete cascade
);
create index messaggi_chat on public.messaggi (conversazione, id);

create table public.uso_giornaliero (
  utente uuid not null references auth.users (id) on delete cascade,
  giorno date not null,
  secondi integer not null default 0,
  richieste integer not null default 0,
  minuto timestamptz,
  richieste_minuto integer not null default 0,
  primary key (utente, giorno)
);

create table public.uso_modelli (
  modello text primary key,
  giorno date not null default (now() at time zone 'UTC')::date,
  richieste_giorno integer not null default 0,
  minuto timestamptz not null default date_trunc('minute', now()),
  richieste_minuto integer not null default 0,
  pausa_fino timestamptz
);

-- Interruttore generale: update impostazioni set attivo = false ferma tutta l'AI all'istante.
create table public.impostazioni (
  unica boolean primary key default true check (unica),
  attivo boolean not null default true,
  max_richieste_giorno integer not null default 300,
  max_richieste_minuto_utente integer not null default 12,
  giorno date not null default current_date,
  richieste integer not null default 0
);
insert into public.impostazioni default values;

-- Profilo automatico alla registrazione
create function public.crea_profilo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profili (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger crea_profilo after insert on auth.users
  for each row execute function public.crea_profilo();

-- RLS
alter table public.piani enable row level security;
alter table public.profili enable row level security;
alter table public.conversazioni enable row level security;
alter table public.messaggi enable row level security;
alter table public.uso_giornaliero enable row level security;
alter table public.uso_modelli enable row level security;
alter table public.impostazioni enable row level security;

revoke all on public.piani, public.profili, public.conversazioni, public.messaggi,
  public.uso_giornaliero, public.uso_modelli, public.impostazioni from anon, authenticated;
grant select on public.piani, public.profili, public.uso_giornaliero to authenticated;
grant select, insert, update, delete on public.conversazioni to authenticated;
grant select, insert, delete on public.messaggi to authenticated;

create policy leggi on public.piani for select to authenticated using (true);
create policy proprio on public.profili for select to authenticated using (id = (select auth.uid()));
create policy proprio on public.uso_giornaliero for select to authenticated using (utente = (select auth.uid()));
create policy proprie on public.conversazioni for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));
create policy propri on public.messaggi for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));

-- Prenotazione atomica della quota utente e del tetto globale.
-- Esiti: ok | spento | limite_minuto | limite_giorno | limite_globale
create function public.prenota_uso(p_utente uuid, p_secondi integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  imp public.impostazioni%rowtype;
  uso public.uso_giornaliero%rowtype;
  oggi date := (now() at time zone 'Europe/Rome')::date;
  questo_minuto timestamptz := date_trunc('minute', now());
  massimo integer;
begin
  if p_secondi < 1 then raise exception 'secondi non validi'; end if;

  select * into imp from public.impostazioni where unica for update;
  if not found or not imp.attivo then return 'spento'; end if;
  if imp.giorno <> oggi then imp.giorno := oggi; imp.richieste := 0; end if;
  if imp.richieste >= imp.max_richieste_giorno then return 'limite_globale'; end if;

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

-- Mette in pausa modelli o interi fornitori: {"groq-120b": 90, "fornitore:groq": 3600} (secondi).
-- Una pausa non accorcia mai la precedente.
create function public.metti_in_pausa(p_pause jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.uso_modelli (modello, pausa_fino)
  select key, now() + make_interval(secs => value::integer) from jsonb_each_text(p_pause)
  on conflict (modello) do update set
    pausa_fino = greatest(public.uso_modelli.pausa_fino, excluded.pausa_fino);
$$;

-- Corregge i secondi dopo la risposta (durata reale dell'audio, rimborso se tutto fallisce)
-- e registra le ultime pause. Una sola chiamata: EAS Hosting gratuito ne concede 10 per richiesta.
create function public.correggi_uso(p_utente uuid, p_delta integer, p_pause jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.metti_in_pausa(p_pause);
  update public.uso_giornaliero set secondi = greatest(0, secondi + p_delta)
    where utente = p_utente and giorno = (now() at time zone 'Europe/Rome')::date;
end $$;

-- Registra le pause, poi prenota il primo modello libero fra i candidati, nell'ordine dato:
-- [{"id": "groq-120b", "fornitore": "groq", "minuto": 10, "giorno": 100}, ...]
-- Restituisce l'id prenotato, oppure null. Il giorno è quello UTC dei fornitori.
create function public.prenota_modello(p_candidati jsonb, p_pause jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  m public.uso_modelli%rowtype;
  oggi date := (now() at time zone 'UTC')::date;
  questo_minuto timestamptz := date_trunc('minute', now());
begin
  -- Un solo blocco per tutti: niente attese incrociate fra richieste con ordini diversi.
  perform pg_advisory_xact_lock(112);
  perform public.metti_in_pausa(p_pause);
  for c in select x.* from jsonb_array_elements(p_candidati) with ordinality e (v, n),
      lateral jsonb_to_record(e.v) as x (id text, fornitore text, minuto integer, giorno integer) order by e.n
  loop
    continue when exists (select 1 from public.uso_modelli u
      where u.modello = 'fornitore:' || c.fornitore and u.pausa_fino > now());
    insert into public.uso_modelli (modello) values (c.id) on conflict do nothing;
    select * into m from public.uso_modelli where modello = c.id;
    continue when m.pausa_fino > now();
    if m.giorno <> oggi then m.richieste_giorno := 0; end if;
    if m.minuto <> questo_minuto then m.richieste_minuto := 0; end if;
    continue when m.richieste_giorno >= c.giorno or m.richieste_minuto >= c.minuto;
    update public.uso_modelli set giorno = oggi, minuto = questo_minuto,
      richieste_giorno = m.richieste_giorno + 1, richieste_minuto = m.richieste_minuto + 1
      where modello = c.id;
    return c.id;
  end loop;
  return null;
end $$;

revoke execute on function public.crea_profilo() from public, anon, authenticated;
revoke execute on function public.prenota_uso(uuid, integer) from public, anon, authenticated;
revoke execute on function public.correggi_uso(uuid, integer, jsonb) from public, anon, authenticated;
revoke execute on function public.prenota_modello(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.metti_in_pausa(jsonb) from public, anon, authenticated;
grant execute on function public.prenota_uso(uuid, integer) to service_role;
grant execute on function public.correggi_uso(uuid, integer, jsonb) to service_role;
grant execute on function public.prenota_modello(jsonb, jsonb) to service_role;
grant execute on function public.metti_in_pausa(jsonb) to service_role;
grant select on public.uso_modelli, public.impostazioni, public.profili, public.piani, public.uso_giornaliero to service_role;
