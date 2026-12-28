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
  usata_il timestamptz,
  -- Da qui in poi non concede più nulla. La riga sparisce quando nessun server può più spedire o consegnare per suo conto.
  annullata_il timestamptz
);
-- Quanto ha usato oggi il proprietario, qualunque chiave abbia adoperato. Sta fuori dalle chiavi: annullarne una non restituisce richieste.
create table public.uso_api (
  utente uuid primary key references auth.users on delete cascade,
  giorno date not null,
  usate integer not null check (usate >= 0)
);
/*
 * Un turno per ogni domanda di un programma. Il controllo della chiave finisce con la transazione, l'invio viene dopo: rileggerla di nuovo
 * sposterebbe solo la finestra. Quindi il database, insieme al sì, dà un tempo massimo (`fino_a`). Il server spedisce o consegna solo entro
 * quel tempo, misurato sul proprio orologio da PRIMA di chiedere, e a tempo scaduto interrompe. L'annullamento ha due momenti:
 *   richiesto  = nessun nuovo sì, da subito e per ogni copia del server;
 *   confermato = tutti i turni sono chiusi o scaduti: da qui nessun invio e nessuna consegna. Solo allora si dice «annullata».
 */
create table public.turni_api (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null references auth.users on delete cascade,
  chiave uuid references public.chiavi_api on delete set null,
  -- Giorno e secondi della prenotazione: si restituiscono lì, in qualunque giorno si chiuda, e una volta sola.
  giorno date,
  secondi integer not null default 0 check (secondi >= 0),
  fino_a timestamptz not null,
  chiuso boolean not null default false,
  nato_il timestamptz not null default clock_timestamp()
);
create index on public.turni_api (chiave);
create index on public.turni_api (utente);
alter table public.chiavi_api enable row level security;
alter table public.uso_api enable row level security;
alter table public.turni_api enable row level security;
revoke all on public.chiavi_api, public.uso_api, public.turni_api from anon, authenticated;

-- Oltre un minuto un annullamento resterebbe in attesa troppo a lungo.
create function public.scadenza_turno(p_dura integer) returns timestamptz
language plpgsql volatile set search_path = '' as $$ begin
  if p_dura is null or p_dura not between 1 and 60 then raise exception 'durata non valida'; end if;
  return clock_timestamp() + make_interval(secs => p_dura);
end $$;

-- Secondi prima che nessun server possa più agire per questa chiave. Zero = adesso.
create function public.attesa_chiave(p_id uuid) returns integer
language sql volatile set search_path = '' as $$
  select greatest(0, coalesce(ceil(extract(epoch from max(t.fino_a) - clock_timestamp())), 0))::integer from public.turni_api t where t.chiave = p_id;
$$;

-- Le pause si scrivono con lo stesso blocco di `prenota_modello`: due richieste con pause in ordine diverso non si fermano a vicenda.
create function public.pause_in_ordine(p_pause jsonb) returns void
language plpgsql security definer set search_path = '' as $$ begin
  if p_pause is null or p_pause = '{}'::jsonb then return; end if;
  perform pg_advisory_xact_lock(112);
  perform public.metti_in_pausa(p_pause);
end $$;

-- Restituisce nel giorno della prenotazione, non in quello di chi chiude. Senza giorno certo non tocca nessun conto. La usano anche chat, voce e immagini.
create function public.restituisci_uso(p_utente uuid, p_delta integer, p_pause jsonb, p_giorno date) returns void
language plpgsql security definer set search_path = '' as $$ begin
  update public.uso_giornaliero set secondi = greatest(0, secondi + p_delta) where utente = p_utente and giorno = p_giorno;
  perform public.pause_in_ordine(p_pause);
end $$;

-- Un modello 3D rifiutato restituisce i secondi nel giorno in cui era stato prenotato (`creato_il` è della stessa transazione).
create or replace function public.segna_scultura(p_utente uuid, p_codice text, p_esito text, p_secondi integer) returns void
language plpgsql security definer set search_path = '' as $$
declare nato timestamptz;
begin
  if p_esito = 'rifiutato' then
    delete from public.sculture where utente = p_utente and codice = p_codice and stato <> 'avviato' returning creato_il into nato;
    if found then perform public.restituisci_uso(p_utente, -p_secondi, '{}'::jsonb, (nato at time zone 'Europe/Rome')::date); end if;
  else
    update public.sculture set stato = p_esito, libero_dal = now() + interval '15 seconds'
      where utente = p_utente and codice = p_codice and stato <> 'avviato';
  end if;
end $$;

create function public.crea_chiave(p_utente uuid, p_nome text, p_impronta text, p_coda text, p_ricordi boolean, p_web boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  if not exists (select 1 from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente and i.proprietario) then return 'riservato'; end if;
  delete from public.chiavi_api where utente = p_utente and annullata_il is not null and public.attesa_chiave(id) = 0;
  if (select count(*) from public.chiavi_api where utente = p_utente and annullata_il is null) >= 5 then return 'troppe'; end if;
  insert into public.chiavi_api (utente, nome, impronta, coda, ricordi, web) values (p_utente, p_nome, p_impronta, p_coda, p_ricordi, p_web);
  return 'ok';
end $$;

-- `attesa`: annullamento richiesto e non ancora confermato, con i secondi che mancano al massimo.
create function public.elenca_chiavi(p_utente uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  with o as (select (now() at time zone 'Europe/Rome')::date as oggi)
  select jsonb_build_object(
    'oggi', coalesce((select a.usate from public.uso_api a, o where a.utente = p_utente and a.giorno = o.oggi), 0),
    'chiavi', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'nome', k.nome, 'coda', k.coda, 'ricordi', k.ricordi, 'web', k.web, 'usata', k.usata_il,
      'attesa', case when k.annullata_il is not null then public.attesa_chiave(k.id) end, 'oggi', case when k.giorno = o.oggi then k.usate else 0 end) order by k.creata_il), '[]'::jsonb) from public.chiavi_api k, o where k.utente = p_utente and (k.annullata_il is null or public.attesa_chiave(k.id) > 0)));
$$;

-- Zero = confermato. Altrimenti i secondi che mancano al massimo: si richiama con la stessa chiave finché non risponde zero.
-- Senza chiave le annulla tutte: serve prima di eliminare l'account. Non aspetta tenendo il blocco: chi sta finendo deve poter chiudere.
create function public.annulla_chiave(p_utente uuid, p_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare attesa integer;
begin
  -- Stesso blocco di chi concede: o il turno era già stato dato, e qui si vede, o chi lo chiede trova la chiave annullata.
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  update public.chiavi_api set annullata_il = clock_timestamp() where utente = p_utente and (p_id is null or id = p_id) and annullata_il is null;
  delete from public.chiavi_api where utente = p_utente and (p_id is null or id = p_id) and public.attesa_chiave(id) = 0;
  select coalesce(max(public.attesa_chiave(id)), 0) into attesa from public.chiavi_api where utente = p_utente and (p_id is null or id = p_id);
  return attesa;
end $$;

-- Null = chiave sconosciuta, annullata o di chi non è più il proprietario. Il tetto è uno solo per tutte le chiavi: la chat non resta senza capacità.
create function public.apri_chiave(p_impronta text, p_massimo integer, p_dura integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.chiavi_api%rowtype; chi uuid; oggi date; turno uuid;
begin
  select k.utente into chi from public.chiavi_api k where k.impronta = p_impronta;
  if chi is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(chi::text, 11));
  -- Riletti dopo il blocco: annullata nel frattempo vuol dire annullata, e chi non è più proprietario non entra.
  select k.* into c from public.chiavi_api k join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where k.impronta = p_impronta and k.annullata_il is null;
  if not found then return null; end if;
  -- L'ora si legge qui, non all'inizio: chi ha aspettato a cavallo della mezzanotte non deve riportare indietro il giorno.
  oggi := (clock_timestamp() at time zone 'Europe/Rome')::date;
  insert into public.uso_api as a (utente, giorno, usate) select chi, oggi, 1 where p_massimo > 0
    on conflict (utente) do update set usate = case when a.giorno = excluded.giorno then a.usate + 1 else 1 end, giorno = excluded.giorno
    where a.giorno <> excluded.giorno or a.usate < p_massimo;
  if not found then return jsonb_build_object('limite', true); end if;
  update public.chiavi_api set usate = case when giorno = oggi then usate + 1 else 1 end, giorno = oggi, usata_il = clock_timestamp() where id = c.id;
  if not found then raise exception 'chiave annullata'; end if;
  delete from public.turni_api where utente = chi and nato_il < now() - interval '1 day' and fino_a < now();
  insert into public.turni_api (utente, chiave, fino_a) values (chi, c.id, public.scadenza_turno(p_dura)) returning id into turno;
  return jsonb_build_object('utente', c.utente, 'turno', turno, 'web', c.web, 'ricordi', case when c.ricordi then
    (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'tipo', r.tipo, 'testo', r.testo) order by r.aggiornato_il desc, r.id desc), '[]'::jsonb) from public.ricordi r where r.utente = c.utente) end);
end $$;

create function public.chiave_esiste(p_impronta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chiavi_api k join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where k.impronta = p_impronta and k.annullata_il is null);
$$;

-- Aspetta il proprio momento con chi annulla, poi rilegge turno, chiave e ruolo. Da lì alla fine del passo nessuno può annullarla.
create function public.turno_vivo(p_turno uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare chi uuid;
begin
  select t.utente into chi from public.turni_api t where t.id = p_turno;
  if chi is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(chi::text, 11));
  return exists (select 1 from public.turni_api t join public.chiavi_api k on k.id = t.chiave and k.utente = t.utente and k.annullata_il is null
    join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where t.id = p_turno and not t.chiuso);
end $$;

-- L'uso si prenota una volta per turno e il turno ricorda in quale giorno.
create function public.inizia_api(p_turno uuid, p_dura integer, p_secondi integer, p_argomento text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb; chi uuid;
begin
  if not public.turno_vivo(p_turno) then return '{"annullata": true}'::jsonb; end if;
  select t.utente into chi from public.turni_api t where t.id = p_turno and t.giorno is null;
  if chi is null then raise exception 'turno già iniziato'; end if;
  v := public.inizia_chat(chi, p_secondi, p_argomento, '[]'::jsonb);
  -- `now()` è lo stesso per tutta la transazione: è proprio il giorno usato da `prenota_uso`.
  if v->>'esito' = 'ok' then update public.turni_api set giorno = (now() at time zone 'Europe/Rome')::date, secondi = p_secondi, fino_a = public.scadenza_turno(p_dura) where id = p_turno; end if;
  return v;
end $$;

-- Una prenotazione per ogni AI e per ogni motore: chiave riletta e turno rinnovato nello stesso passo. Le pause si scrivono comunque: riguardano i fornitori.
create function public.prenota_modello_chiave(p_turno uuid, p_dura integer, p_candidati jsonb, p_pause jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare scelto text;
begin
  if not public.turno_vivo(p_turno) then perform public.pause_in_ordine(p_pause); return 'annullata'; end if;
  scelto := public.prenota_modello(p_candidati, p_pause);
  if scelto is not null then update public.turni_api set fino_a = public.scadenza_turno(p_dura) where id = p_turno; end if;
  return scelto;
end $$;

create function public.prenota_ricerca_chiave(p_turno uuid, p_dura integer, p_prima boolean, p_candidati jsonb, p_pause jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb; chi uuid;
begin
  if public.turno_vivo(p_turno) then select t.utente into chi from public.turni_api t join public.chiavi_api k on k.id = t.chiave and k.web where t.id = p_turno; end if;
  if chi is null then perform public.pause_in_ordine(p_pause); return '{"annullata": true}'::jsonb; end if;
  -- Senza impronta della domanda: niente riuso e nulla da conservare.
  v := public.prenota_ricerca(chi, null, p_prima, p_candidati, p_pause);
  if v ? 'id' then update public.turni_api set fino_a = public.scadenza_turno(p_dura) where id = p_turno; end if;
  return v;
end $$;

/*
 * La sola chiusura: ultimo controllo della chiave, secondi restituiti se la risposta non esce, pause. Vero = si può consegnare entro `p_dura`.
 * Un turno si chiude una volta: la seconda non consegna e non restituisce nulla.
 * Ordine dei blocchi, uguale ovunque: persona (11), riga dell'uso, modelli (112).
 */
create function public.chiudi_api(p_turno uuid, p_dura integer, p_pause jsonb, p_consegna boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare t public.turni_api%rowtype; esce boolean := false;
begin
  select * into t from public.turni_api where id = p_turno;
  if found then
    perform pg_advisory_xact_lock(hashtextextended(t.utente::text, 11));
    select * into t from public.turni_api where id = p_turno and not chiuso;
    if found then
      -- Consegna solo chi ha prenotato: un turno mai iniziato non ha una risposta.
      esce := p_consegna and t.giorno is not null and public.turno_vivo(p_turno);
      update public.turni_api set chiuso = true, fino_a = case when esce then public.scadenza_turno(p_dura) else clock_timestamp() end where id = p_turno;
      if not esce then perform public.restituisci_uso(t.utente, -t.secondi, '{}'::jsonb, t.giorno); end if;
    end if;
  end if;
  perform public.pause_in_ordine(p_pause);
  return esce;
end $$;

do $$ declare f text; begin
  foreach f in array array['crea_chiave(uuid, text, text, text, boolean, boolean)', 'elenca_chiavi(uuid)', 'annulla_chiave(uuid, uuid)', 'apri_chiave(text, integer, integer)', 'chiave_esiste(text)', 'turno_vivo(uuid)', 'inizia_api(uuid, integer, integer, text)', 'prenota_modello_chiave(uuid, integer, jsonb, jsonb)', 'prenota_ricerca_chiave(uuid, integer, boolean, jsonb, jsonb)', 'chiudi_api(uuid, integer, jsonb, boolean)', 'scadenza_turno(integer)', 'attesa_chiave(uuid)', 'pause_in_ordine(jsonb)', 'restituisci_uso(uuid, integer, jsonb, date)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
