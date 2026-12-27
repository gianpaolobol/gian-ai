-- Chiavi per usare Gian AI da altri programmi. Solo il proprietario. Qui sta solo l'impronta: la chiave intera si vede una volta, quando nasce.
create table public.chiavi_api (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null references auth.users on delete cascade,
  nome text not null check (char_length(nome) between 1 and 40),
  impronta text not null unique check (impronta ~ '^[0-9a-f]{64}$'),
  coda text not null check (char_length(coda) = 4),
  -- Chi ha questa chiave può far usare i ricordi: lo decide il proprietario quando la crea.
  ricordi boolean not null default false,
  -- Può cercare sul web: ciò che si cerca esce verso i motori. È un permesso a parte, fuori dal testo delle domande.
  web boolean not null default false,
  giorno date not null default (now() at time zone 'Europe/Rome')::date,
  usate integer not null default 0,
  creata_il timestamptz not null default now(),
  usata_il timestamptz
);
-- Quanto ha usato oggi il proprietario, qualunque chiave abbia adoperato. Sta fuori dalle chiavi: annullarne una non restituisce richieste.
create table public.uso_api (
  utente uuid primary key references auth.users on delete cascade,
  giorno date not null,
  usate integer not null check (usate >= 0)
);
alter table public.chiavi_api enable row level security;
alter table public.uso_api enable row level security;
revoke all on public.chiavi_api, public.uso_api from anon, authenticated;

create function public.crea_chiave(p_utente uuid, p_nome text, p_impronta text, p_coda text, p_ricordi boolean, p_web boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  if not exists (select 1 from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente and i.proprietario) then return 'riservato'; end if;
  if (select count(*) from public.chiavi_api where utente = p_utente) >= 5 then return 'troppe'; end if;
  insert into public.chiavi_api (utente, nome, impronta, coda, ricordi, web) values (p_utente, p_nome, p_impronta, p_coda, p_ricordi, p_web);
  return 'ok';
end $$;

create function public.elenca_chiavi(p_utente uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with o as (select (now() at time zone 'Europe/Rome')::date as oggi)
  select jsonb_build_object(
    'oggi', coalesce((select a.usate from public.uso_api a, o where a.utente = p_utente and a.giorno = o.oggi), 0),
    'chiavi', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'nome', k.nome, 'coda', k.coda, 'ricordi', k.ricordi, 'web', k.web, 'usata', k.usata_il,
      'oggi', case when k.giorno = o.oggi then k.usate else 0 end) order by k.creata_il), '[]'::jsonb) from public.chiavi_api k, o where k.utente = p_utente));
$$;

create function public.annulla_chiave(p_utente uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$ begin
  -- Stesso blocco di chi apre: o la richiesta era già passata, o trova la chiave annullata.
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  delete from public.chiavi_api where utente = p_utente and id = p_id;
end $$;

-- Null = chiave sconosciuta, annullata o di chi non è più il proprietario. Il tetto è uno solo per tutte le chiavi: la chat non resta senza capacità.
create function public.apri_chiave(p_impronta text, p_massimo integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.chiavi_api%rowtype; chi uuid; oggi date;
begin
  select k.utente into chi from public.chiavi_api k where k.impronta = p_impronta;
  if chi is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(chi::text, 11));
  -- Riletti dopo il blocco: annullata nel frattempo vuol dire annullata, e chi non è più proprietario non entra.
  select k.* into c from public.chiavi_api k join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where k.impronta = p_impronta;
  if not found then return null; end if;
  -- L'ora si legge qui, non all'inizio: chi ha aspettato a cavallo della mezzanotte non deve riportare indietro il giorno.
  oggi := (clock_timestamp() at time zone 'Europe/Rome')::date;
  insert into public.uso_api as a (utente, giorno, usate) select chi, oggi, 1 where p_massimo > 0
    on conflict (utente) do update set usate = case when a.giorno = excluded.giorno then a.usate + 1 else 1 end, giorno = excluded.giorno
    where a.giorno <> excluded.giorno or a.usate < p_massimo;
  if not found then return jsonb_build_object('limite', true); end if;
  update public.chiavi_api set usate = case when giorno = oggi then usate + 1 else 1 end, giorno = oggi, usata_il = clock_timestamp() where id = c.id;
  if not found then raise exception 'chiave annullata'; end if;
  return jsonb_build_object('utente', c.utente, 'web', c.web, 'ricordi', case when c.ricordi then
    (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'tipo', r.tipo, 'testo', r.testo) order by r.aggiornato_il desc, r.id desc), '[]'::jsonb) from public.ricordi r where r.utente = c.utente) end);
end $$;

create function public.chiave_esiste(p_impronta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chiavi_api k join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where k.impronta = p_impronta);
$$;

-- Aspetta il proprio turno con chi annulla, poi rilegge chiave e ruolo. Da lì alla fine del passo nessuno può annullarla.
create function public.chiave_viva(p_impronta text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare chi uuid;
begin
  select k.utente into chi from public.chiavi_api k where k.impronta = p_impronta;
  if chi is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(chi::text, 11));
  return public.chiave_esiste(p_impronta);
end $$;

-- Una prenotazione per ogni AI e per ogni motore, sempre con la chiave riletta. Le pause raccolte si scrivono comunque: riguardano i fornitori.
create function public.prenota_modello_chiave(p_impronta text, p_candidati jsonb, p_pause jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.chiave_viva(p_impronta) then perform public.metti_in_pausa(p_pause); return 'annullata'; end if;
  return public.prenota_modello(p_candidati, p_pause);
end $$;

create function public.prenota_ricerca_chiave(p_chiave text, p_utente uuid, p_prima boolean, p_candidati jsonb, p_pause jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.chiave_viva(p_chiave) or not exists (select 1 from public.chiavi_api k where k.impronta = p_chiave and k.utente = p_utente and k.web) then
    perform public.metti_in_pausa(p_pause); return '{"annullata": true}'::jsonb;
  end if;
  -- Senza impronta della domanda: niente riuso e nulla da conservare.
  return public.prenota_ricerca(p_utente, null, p_prima, p_candidati, p_pause);
end $$;

-- La sola chiusura: pause, ultimo controllo della chiave e, se la risposta non esce, i secondi restituiti. Vero = si può consegnare.
create function public.chiudi_api(p_chiave text, p_utente uuid, p_delta integer, p_pause jsonb, p_consegna boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare esce boolean := p_consegna and public.chiave_viva(p_chiave);
begin
  -- Stesso ordine di `prenota_ricerca`, prima la riga della persona e poi i modelli: due richieste insieme non si aspettano a vicenda.
  perform 1 from public.uso_giornaliero where utente = p_utente and giorno = (now() at time zone 'Europe/Rome')::date for update;
  perform public.correggi_uso(p_utente, case when esce then 0 else p_delta end, p_pause);
  return esce;
end $$;

do $$ declare f text; begin
  foreach f in array array['crea_chiave(uuid, text, text, text, boolean, boolean)', 'elenca_chiavi(uuid)', 'annulla_chiave(uuid, uuid)', 'apri_chiave(text, integer)', 'chiave_esiste(text)', 'chiave_viva(text)', 'prenota_modello_chiave(text, jsonb, jsonb)', 'prenota_ricerca_chiave(text, uuid, boolean, jsonb, jsonb)', 'chiudi_api(text, uuid, integer, jsonb, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
