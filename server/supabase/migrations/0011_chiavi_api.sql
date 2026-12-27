-- Chiavi per usare Gian AI da altri programmi. Solo il proprietario. Qui sta solo l'impronta: la chiave intera si vede una volta, quando nasce.
create table public.chiavi_api (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null references auth.users on delete cascade,
  nome text not null check (char_length(nome) between 1 and 40),
  impronta text not null unique check (impronta ~ '^[0-9a-f]{64}$'),
  coda text not null check (char_length(coda) = 4),
  -- Chi ha questa chiave può far usare i ricordi: lo decide il proprietario quando la crea.
  ricordi boolean not null default false,
  giorno date not null default current_date,
  usate integer not null default 0,
  creata_il timestamptz not null default now(),
  usata_il timestamptz
);
alter table public.chiavi_api enable row level security;
revoke all on public.chiavi_api from anon, authenticated;

create function public.crea_chiave(p_utente uuid, p_nome text, p_impronta text, p_coda text, p_ricordi boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  if not exists (select 1 from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente and i.proprietario) then return 'riservato'; end if;
  if (select count(*) from public.chiavi_api where utente = p_utente) >= 5 then return 'troppe'; end if;
  insert into public.chiavi_api (utente, nome, impronta, coda, ricordi) values (p_utente, p_nome, p_impronta, p_coda, p_ricordi);
  return 'ok';
end $$;

create function public.elenca_chiavi(p_utente uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'coda', coda, 'ricordi', ricordi, 'usata', usata_il,
    'oggi', case when giorno = (now() at time zone 'Europe/Rome')::date then usate else 0 end) order by creata_il), '[]'::jsonb) from public.chiavi_api where utente = p_utente;
$$;

create function public.annulla_chiave(p_utente uuid, p_id uuid) returns void
language sql security definer set search_path = '' as $$ delete from public.chiavi_api where utente = p_utente and id = p_id; $$;

-- Null = chiave sconosciuta, annullata o di chi non è più il proprietario. Il tetto è uno solo per tutte le chiavi: la chat non resta senza capacità.
create function public.apri_chiave(p_impronta text, p_massimo integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.chiavi_api%rowtype; chi uuid; oggi date := (now() at time zone 'Europe/Rome')::date;
begin
  select k.utente into chi from public.chiavi_api k join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where k.impronta = p_impronta;
  if chi is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(chi::text, 11));
  update public.chiavi_api set giorno = oggi, usate = 0 where utente = chi and giorno <> oggi;
  if (select sum(usate) from public.chiavi_api where utente = chi) >= p_massimo then return jsonb_build_object('limite', true); end if;
  -- Riletta dopo il blocco: annullata nel frattempo vuol dire annullata.
  update public.chiavi_api set usate = usate + 1, usata_il = now() where impronta = p_impronta returning * into c;
  if not found then return null; end if;
  return jsonb_build_object('utente', c.utente, 'ricordi', case when c.ricordi then
    (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'tipo', r.tipo, 'testo', r.testo) order by r.aggiornato_il desc, r.id desc), '[]'::jsonb) from public.ricordi r where r.utente = c.utente) end);
end $$;

create function public.chiave_esiste(p_impronta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chiavi_api k join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where k.impronta = p_impronta);
$$;

do $$ declare f text; begin
  foreach f in array array['crea_chiave(uuid, text, text, text, boolean)', 'elenca_chiavi(uuid)', 'annulla_chiave(uuid, uuid)', 'apri_chiave(text, integer)', 'chiave_esiste(text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
