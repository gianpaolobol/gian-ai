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
  -- Da qui in poi non concede più nulla. La riga sparisce quando ogni server ha detto di aver finito.
  annullata_il timestamptz
);
-- Quanto ha usato oggi il proprietario, qualunque chiave abbia adoperato. Sta fuori dalle chiavi: annullarne una non restituisce richieste.
create table public.uso_api (
  utente uuid primary key references auth.users on delete cascade,
  giorno date not null,
  usate integer not null check (usate >= 0)
);
/*
 * Un turno per ogni domanda di un programma, e uno per ogni richiesta dell'app che finisce con una consegna o scrive fuori (chat, dettatura, immagini, voce, GitHub, 3D, giudizi, abilità, inviti). Il controllo della chiave finisce con la transazione, l'invio viene dopo: rileggerla di nuovo
 * sposterebbe solo la finestra. Perciò un turno resta aperto finché il server non dice di aver finito (`finito`): dopo la consegna, dopo averci
 * rinunciato o dopo un errore. L'annullamento ha due momenti:
 *   chiesto    = nessun nuovo sì, da subito e per ogni copia del server;
 *   confermato = tutti i turni sono finiti, detto da chi li usava. Nessun orologio lo può dire al posto suo: un server lento o sospeso
 *                lascia l'annullamento in attesa, e se tace troppo a lungo si dice che non ha confermato, mai che è confermato.
 * I turni dell'app non hanno chiave e servono solo all'eliminazione dell'account: finché uno è aperto una risposta può ancora uscire.
 */
create table public.turni_api (
  -- Lo sceglie il server prima di chiedere: così può chiuderlo anche se la risposta si perde.
  id uuid primary key,
  utente uuid not null references auth.users on delete cascade,
  chiave uuid references public.chiavi_api on delete set null,
  -- Giorno e secondi della prenotazione: si restituiscono lì, in qualunque giorno si chiuda, e una volta sola. Zero = un lavoro che non consuma uso.
  giorno date not null,
  secondi integer not null check (secondi >= 0),
  -- Chiuso: non riceve altri sì. Finito: il server non sta più spedendo né consegnando.
  chiuso boolean not null default false,
  finito boolean not null default false,
  visto_il timestamptz not null default clock_timestamp(),
  check (chiuso or not finito)
);
create index on public.turni_api (chiave);
create index on public.turni_api (utente) where not finito;
-- Un turno finito prima ancora di nascere: il server ha smesso di aspettare l'apertura, che può essere ancora in viaggio. Quando arriva non apre e non addebita.
create table public.turni_rinunciati (
  id uuid primary key,
  dal timestamptz not null default clock_timestamp()
);
-- Un account che si sta eliminando non può avere chiavi nuove né nuovi sì. Una riga per tentativo: la toglie solo chi sa che il suo non è riuscito.
create table public.eliminazioni_account (
  tentativo uuid primary key,
  utente uuid not null references auth.users on delete cascade,
  dal timestamptz not null default clock_timestamp()
);
create index on public.eliminazioni_account (utente);
-- A che cosa è legata l'approvazione di una proposta di modifica: repo (ID e proprietario), commit di partenza e ramo. Una riga per messaggio, scritta dal
-- primo controllo riuscito e mai cambiata: dopo una risposta persa, riaprendo la chat o da un'altra scheda l'approvazione è ancora quella, per quella repo.
create table public.approvazioni (
  messaggio bigint primary key references public.messaggi on delete cascade,
  utente uuid not null references auth.users on delete cascade,
  impronta text not null,
  repo text not null check (char_length(repo) between 3 and 200),
  dati jsonb not null check (jsonb_typeof(dati) = 'object'),
  creata_il timestamptz not null default now()
);
create index on public.approvazioni (utente);
alter table public.approvazioni enable row level security;
revoke all on public.approvazioni from anon, authenticated;
-- L'app legge solo di quale repo era una sua proposta riaperta. Scrive solo il server.
grant select (messaggio, utente, repo) on public.approvazioni to authenticated;
create policy "le proprie" on public.approvazioni for select to authenticated using (utente = (select auth.uid()));
alter table public.chiavi_api enable row level security;
alter table public.uso_api enable row level security;
alter table public.turni_api enable row level security;
alter table public.eliminazioni_account enable row level security;
alter table public.turni_rinunciati enable row level security;
revoke all on public.chiavi_api, public.uso_api, public.turni_api, public.turni_rinunciati, public.eliminazioni_account from anon, authenticated;

-- 'confermata' = nessun turno aperto. 'attesa' = un server sta finendo. 'muta' = tace da dieci minuti: non si sa, e non diventa mai una conferma.
-- Senza chiave guarda tutti i turni della persona.
create function public.stato_turni(p_utente uuid, p_chiave uuid) returns text
language sql volatile security definer set search_path = '' as $$
  select case when count(*) = 0 then 'confermata' when max(t.visto_il) < clock_timestamp() - interval '10 minutes' then 'muta' else 'attesa' end
    from public.turni_api t where t.utente = p_utente and (p_chiave is null or t.chiave = p_chiave) and not t.finito;
$$;

-- Le pause si scrivono con lo stesso blocco di `prenota_modello`: due richieste con pause in ordine diverso non si fermano a vicenda.
create function public.pause_in_ordine(p_pause jsonb) returns void
language plpgsql security definer set search_path = '' as $$ begin
  if p_pause is null or p_pause = '{}'::jsonb then return; end if;
  perform pg_advisory_xact_lock(112);
  perform public.metti_in_pausa(p_pause);
end $$;

-- Restituisce nel giorno della prenotazione, non in quello di chi chiude. La usano anche chat, voce e immagini. Un consumo in più si segna sempre,
-- anche se quel giorno non ha ancora una riga; una restituzione no. Ordine dei blocchi, uguale ovunque: riga dell'uso, poi modelli.
create function public.restituisci_uso(p_utente uuid, p_delta integer, p_pause jsonb, p_giorno date) returns void
language plpgsql security definer set search_path = '' as $$ begin
  if p_delta > 0 then
    insert into public.uso_giornaliero as u (utente, giorno, secondi) values (p_utente, p_giorno, p_delta) on conflict (utente, giorno) do update set secondi = u.secondi + excluded.secondi;
  elsif p_delta < 0 then
    update public.uso_giornaliero set secondi = greatest(0, secondi + p_delta) where utente = p_utente and giorno = p_giorno;
  end if;
  perform public.pause_in_ordine(p_pause);
end $$;
-- La funzione della 0001 prendeva i blocchi al contrario di `prenota_ricerca`: due richieste insieme potevano fermarsi a vicenda.
create or replace function public.correggi_uso(p_utente uuid, p_delta integer, p_pause jsonb) returns void
language sql security definer set search_path = '' as $$ select public.restituisci_uso(p_utente, p_delta, p_pause, (now() at time zone 'Europe/Rome')::date); $$;



-- Ogni volta che un lavoro 3D va a un mittente nasce un tentativo. La ripresa sta in due richieste dell'app e la sua tappa si può ripetere: spedisce solo
-- chi porta il tentativo di adesso, una volta sola, e solo chi ha quel tentativo può segnarne l'esito. 'nuovo' e 'riprova' lo portano dopo i due punti.
alter table public.sculture add column tentativo uuid, add column da_riprendere boolean not null default false;
create or replace function public.prenota_scultura(p_utente uuid, p_codice text, p_impronta text, p_secondi integer, p_candidato jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.sculture%rowtype;
  esito text;
  mio uuid := gen_random_uuid();
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text || p_codice, 8));
  perform public.scadi_sculture();
  select * into v from public.sculture where utente = p_utente and codice = p_codice;
  if found then
    if v.impronta <> p_impronta then return 'diverso'; end if;
    if v.stato = 'avviato' then return 'gia'; end if;
    if v.libero_dal > now() then return 'attendi'; end if;
    update public.sculture set stato = 'invio', libero_dal = now() + interval '60 seconds', tentativo = mio, da_riprendere = true where utente = p_utente and codice = p_codice;
    return 'riprova:' || mio;
  end if;
  esito := public.prenota_uso(p_utente, p_secondi);
  if esito <> 'ok' then return esito; end if;
  if public.prenota_modello(jsonb_build_array(p_candidato), '{}'::jsonb) is null then
    perform public.correggi_uso(p_utente, -p_secondi, '{}'::jsonb);
    return 'esaurito';
  end if;
  insert into public.sculture (utente, codice, impronta, libero_dal, tentativo) values (p_utente, p_codice, p_impronta, now() + interval '60 seconds', mio);
  return 'nuovo:' || mio;
end $$;

create function public.riprendi_scultura(p_utente uuid, p_codice text, p_tentativo uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text || p_codice, 8));
  update public.sculture set da_riprendere = false, libero_dal = now() + interval '60 seconds'
    where utente = p_utente and codice = p_codice and tentativo = p_tentativo and stato = 'invio' and da_riprendere and libero_dal > now();
  return found;
end $$;

-- Un modello 3D rifiutato restituisce i secondi nel giorno in cui era stato prenotato (`creato_il` è della stessa transazione).
drop function public.segna_scultura(uuid, text, text, integer);
create function public.segna_scultura(p_utente uuid, p_codice text, p_esito text, p_secondi integer, p_tentativo uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare nato timestamptz;
begin
  if p_esito = 'rifiutato' then
    delete from public.sculture where utente = p_utente and codice = p_codice and tentativo = p_tentativo and stato <> 'avviato' returning creato_il into nato;
    if found then perform public.restituisci_uso(p_utente, -p_secondi, '{}'::jsonb, (nato at time zone 'Europe/Rome')::date); end if;
  else
    update public.sculture set stato = p_esito, libero_dal = now() + interval '15 seconds'
      where utente = p_utente and codice = p_codice and tentativo = p_tentativo and stato <> 'avviato';
  end if;
end $$;

-- Senza `p_dati` legge. Con `p_dati` lega la prima volta; dopo vale sempre ciò che c'era, chiunque arrivi.
create function public.approvazione_di(p_utente uuid, p_messaggio bigint, p_impronta text, p_repo text, p_dati jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.approvazioni%rowtype;
begin
  if not exists (select 1 from public.messaggi m where m.id = p_messaggio and m.utente = p_utente and m.ruolo = 'assistant') then return '{"esito": "assente"}'::jsonb; end if;
  if p_dati is not null then insert into public.approvazioni (messaggio, utente, impronta, repo, dati) values (p_messaggio, p_utente, p_impronta, p_repo, p_dati) on conflict (messaggio) do nothing; end if;
  select * into v from public.approvazioni where messaggio = p_messaggio;
  if not found then return '{"esito": "nuova"}'::jsonb; end if;
  if v.impronta <> p_impronta then return '{"esito": "diversa"}'::jsonb; end if;
  return jsonb_build_object('esito', 'legata', 'dati', v.dati);
end $$;

create function public.crea_chiave(p_utente uuid, p_nome text, p_impronta text, p_coda text, p_ricordi boolean, p_web boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  if not exists (select 1 from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente and i.proprietario) then return 'riservato'; end if;
  if exists (select 1 from public.eliminazioni_account where utente = p_utente) then return 'eliminazione'; end if;
  delete from public.chiavi_api where utente = p_utente and annullata_il is not null and public.stato_turni(utente, id) = 'confermata';
  if (select count(*) from public.chiavi_api where utente = p_utente and annullata_il is null) >= 5 then return 'troppe'; end if;
  insert into public.chiavi_api (utente, nome, impronta, coda, ricordi, web) values (p_utente, p_nome, p_impronta, p_coda, p_ricordi, p_web);
  return 'ok';
end $$;

-- `stato`: null = attiva; 'attesa' e 'muta' = annullamento chiesto ma non confermato, e si vede finché resta così. Una confermata non c'è più.
create function public.elenca_chiavi(p_utente uuid) returns jsonb
language sql volatile security definer set search_path = '' as $$
  with o as (select (now() at time zone 'Europe/Rome')::date as oggi),
    c as (select k.*, case when k.annullata_il is not null then public.stato_turni(k.utente, k.id) end as stato from public.chiavi_api k where k.utente = p_utente)
  select jsonb_build_object(
    'oggi', coalesce((select a.usate from public.uso_api a, o where a.utente = p_utente and a.giorno = o.oggi), 0),
    'chiavi', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'coda', c.coda, 'ricordi', c.ricordi, 'web', c.web, 'usata', c.usata_il,
      'stato', c.stato, 'oggi', case when c.giorno = o.oggi then c.usate else 0 end) order by c.creata_il), '[]'::jsonb) from c, o where c.stato is distinct from 'confermata'));
$$;

-- Risponde con `stato_turni`: si richiama con la stessa chiave finché non dice 'confermata'. Non aspetta tenendo il blocco: chi sta finendo deve poter chiudere.
create function public.annulla_chiave(p_utente uuid, p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare stato text;
begin
  if p_id is null then raise exception 'manca la chiave'; end if;
  -- Stesso blocco di chi concede: o il turno era già stato dato, e qui si vede, o chi lo chiede trova la chiave annullata.
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  update public.chiavi_api set annullata_il = clock_timestamp() where utente = p_utente and id = p_id and annullata_il is null;
  stato := public.stato_turni(p_utente, p_id);
  if stato = 'confermata' then delete from public.chiavi_api where utente = p_utente and id = p_id; end if;
  return stato;
end $$;

-- Prima di eliminare un account: annulla tutto e, se nessuno sta finendo, impedisce chiavi e sì nuovi finché l'eliminazione non è conclusa.
-- Si elimina solo con 'confermata'. Con 'attesa' e con 'muta' non resta nessun impedimento: l'account continua a funzionare e si richiama.
-- Un server che tace non prova di aver finito: un turno orfano si chiude con `fine_turno` dopo aver visto altrove che la sua richiesta è terminata (docs/RILASCIO.md).
create function public.prepara_eliminazione(p_utente uuid, p_tentativo uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare stato text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  update public.chiavi_api set annullata_il = clock_timestamp() where utente = p_utente and annullata_il is null;
  stato := public.stato_turni(p_utente, null);
  if stato = 'confermata' then insert into public.eliminazioni_account (tentativo, utente) values (p_tentativo, p_utente); end if;
  return stato;
end $$;
-- Solo quando è certo che quel tentativo non ha eliminato e non eliminerà. Nel dubbio l'impedimento resta. Le chiavi annullate restano annullate.
create function public.rinuncia_eliminazione(p_tentativo uuid) returns void
language sql security definer set search_path = '' as $$ delete from public.eliminazioni_account where tentativo = p_tentativo; $$;

-- Apertura e rinuncia dello stesso turno passano una alla volta: o la rinuncia trova il turno, o l'apertura trova la rinuncia.
-- Ordine dei blocchi, uguale ovunque: turno (13), persona (11), righe dell'uso, modelli (112).
create function public.turno_rinunciato(p_turno uuid) returns boolean
language plpgsql security definer set search_path = '' as $$ begin
  perform pg_advisory_xact_lock(hashtextextended(p_turno::text, 13));
  return exists (select 1 from public.turni_rinunciati where id = p_turno);
end $$;

-- Null = chiave sconosciuta, annullata o di chi non è più il proprietario. Il tetto è uno solo per tutte le chiavi: la chat non resta senza capacità.
-- Apre il turno e prenota l'uso nello stesso passo. Se l'uso è rifiutato non nasce nessun turno.
create function public.apri_chiave(p_turno uuid, p_impronta text, p_massimo integer, p_secondi integer, p_argomento text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.chiavi_api%rowtype; chi uuid; oggi date; v jsonb;
begin
  if public.turno_rinunciato(p_turno) then return '{"esito": "rinunciato"}'::jsonb; end if;
  select k.utente into chi from public.chiavi_api k where k.impronta = p_impronta;
  if chi is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(chi::text, 11));
  -- Riletti dopo il blocco: annullata nel frattempo vuol dire annullata, e chi non è più proprietario non entra.
  select k.* into c from public.chiavi_api k join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where k.impronta = p_impronta and k.annullata_il is null;
  if not found or exists (select 1 from public.eliminazioni_account where utente = chi) then return null; end if;
  -- L'ora si legge qui, non all'inizio: chi ha aspettato a cavallo della mezzanotte non deve riportare indietro il giorno.
  oggi := (clock_timestamp() at time zone 'Europe/Rome')::date;
  insert into public.uso_api as a (utente, giorno, usate) select chi, oggi, 1 where p_massimo > 0
    on conflict (utente) do update set usate = case when a.giorno = excluded.giorno then a.usate + 1 else 1 end, giorno = excluded.giorno
    where a.giorno <> excluded.giorno or a.usate < p_massimo;
  if not found then return jsonb_build_object('limite', true); end if;
  update public.chiavi_api set usate = case when giorno = oggi then usate + 1 else 1 end, giorno = oggi, usata_il = clock_timestamp() where id = c.id;
  if not found then raise exception 'chiave annullata'; end if;
  v := public.inizia_chat(chi, p_secondi, p_argomento, '[]'::jsonb);
  if v->>'esito' is distinct from 'ok' then return jsonb_build_object('esito', v->>'esito'); end if;
  delete from public.turni_api where utente = chi and finito and visto_il < now() - interval '1 day';
  -- `now()` è lo stesso per tutta la transazione: è proprio il giorno usato da `prenota_uso`.
  insert into public.turni_api (id, utente, chiave, giorno, secondi) values (p_turno, chi, c.id, (now() at time zone 'Europe/Rome')::date, p_secondi);
  -- `prova` lega persona, chiave e permessi a questo turno e all'impronta presentata: il server la rifà e, se non torna, non è un sì (`provaDi` in contesto.ts).
  return v || jsonb_build_object('prova', encode(sha256(convert_to(concat_ws('|', p_turno, p_impronta, c.utente, c.id, c.web::text, c.ricordi::text), 'UTF8')), 'hex'), 'utente', c.utente, 'chiave', c.id, 'web', c.web, 'ricordi', case when c.ricordi then
    (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'tipo', r.tipo, 'testo', r.testo) order by r.aggiornato_il desc, r.id desc), '[]'::jsonb) from public.ricordi r where r.utente = c.utente) end);
end $$;

-- Gli stessi passi di prima, più il turno: chi elimina l'account aspetta anche le risposte dell'app. Un account in eliminazione non comincia altro.
create function public.prenota_uso(p_utente uuid, p_secondi integer, p_turno uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare esito text;
begin
  if public.turno_rinunciato(p_turno) then return 'rinunciato'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  if exists (select 1 from public.eliminazioni_account where utente = p_utente) then return 'eliminazione'; end if;
  esito := public.prenota_uso(p_utente, p_secondi);
  if esito = 'ok' then
    delete from public.turni_api where utente = p_utente and finito and visto_il < now() - interval '1 day';
    insert into public.turni_api (id, utente, giorno, secondi) values (p_turno, p_utente, (now() at time zone 'Europe/Rome')::date, p_secondi);
  end if;
  return esito;
end $$;
create function public.inizia_chat(p_utente uuid, p_secondi integer, p_argomento text, p_esiti jsonb, p_testo text, p_turno uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if public.turno_rinunciato(p_turno) then return '{"esito": "rinunciato"}'::jsonb; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  if exists (select 1 from public.eliminazioni_account where utente = p_utente) then return '{"esito": "eliminazione"}'::jsonb; end if;
  r := public.inizia_chat(p_utente, p_secondi, p_argomento, p_esiti, p_testo);
  if r->>'esito' = 'ok' then
    delete from public.turni_api where utente = p_utente and finito and visto_il < now() - interval '1 day';
    insert into public.turni_api (id, utente, giorno, secondi) values (p_turno, p_utente, (now() at time zone 'Europe/Rome')::date, p_secondi);
  end if;
  return r;
end $$;

-- Il turno di ciò che non prenota l'uso ma spedisce, scrive o consegna: GitHub, modelli 3D, giudizi, abilità, inviti. Chi elimina l'account lo aspetta.
create function public.apri_lavoro(p_utente uuid, p_turno uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if public.turno_rinunciato(p_turno) then return 'rinunciato'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 11));
  if exists (select 1 from public.eliminazioni_account where utente = p_utente) then return 'eliminazione'; end if;
  if not exists (select 1 from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente) then return 'non_invitato'; end if;
  delete from public.turni_api where utente = p_utente and finito and visto_il < now() - interval '1 day';
  insert into public.turni_api (id, utente, giorno, secondi) values (p_turno, p_utente, (now() at time zone 'Europe/Rome')::date, 0);
  return 'ok';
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
    join auth.users u on u.id = k.utente join public.inviti i on i.email = lower(u.email) and i.proprietario where t.id = p_turno and not t.chiuso)
    and not exists (select 1 from public.eliminazioni_account where utente = chi);
end $$;

-- Una prenotazione per ogni AI e per ogni motore, con la chiave riletta nello stesso passo. Le pause si scrivono comunque: riguardano i fornitori.
create function public.prenota_modello_chiave(p_turno uuid, p_candidati jsonb, p_pause jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.turno_vivo(p_turno) then perform public.pause_in_ordine(p_pause); return 'annullata'; end if;
  update public.turni_api set visto_il = clock_timestamp() where id = p_turno;
  return public.prenota_modello(p_candidati, p_pause);
end $$;

create function public.prenota_ricerca_chiave(p_turno uuid, p_prima boolean, p_candidati jsonb, p_pause jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare chi uuid;
begin
  if public.turno_vivo(p_turno) then select t.utente into chi from public.turni_api t join public.chiavi_api k on k.id = t.chiave and k.web where t.id = p_turno; end if;
  if chi is null then perform public.pause_in_ordine(p_pause); return '{"annullata": true}'::jsonb; end if;
  update public.turni_api set visto_il = clock_timestamp() where id = p_turno;
  -- Senza impronta della domanda: niente riuso e nulla da conservare.
  return public.prenota_ricerca(chi, null, p_prima, p_candidati, p_pause);
end $$;

/*
 * L'ultimo controllo: pause, chiave riletta e, se la risposta non esce, secondi restituiti. Vero = si può consegnare; il turno resta aperto finché
 * il server non chiama `fine_turno`. Falso = non si consegna e il turno è finito. Si chiude una volta: la seconda non consegna e non restituisce nulla.
 */
create function public.chiudi_api(p_turno uuid, p_pause jsonb, p_consegna boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare t public.turni_api%rowtype; esce boolean := false;
begin
  select * into t from public.turni_api where id = p_turno;
  if found then
    perform pg_advisory_xact_lock(hashtextextended(t.utente::text, 11));
    select * into t from public.turni_api where id = p_turno and not chiuso;
    if found then
      esce := p_consegna and public.turno_vivo(p_turno);
      update public.turni_api set chiuso = true, finito = not esce, visto_il = clock_timestamp() where id = p_turno;
      if not esce then perform public.restituisci_uso(t.utente, -t.secondi, '{}'::jsonb, t.giorno); end if;
    end if;
  end if;
  perform public.pause_in_ordine(p_pause);
  return esce;
end $$;

-- Il server non spedisce e non consegna più nulla per questo turno: lo dice solo dopo aver smesso. Vale una volta: ripeterlo non cambia nulla.
-- `p_delta` corregge i secondi nel giorno della prenotazione; senza, tornano tutti se il turno non era nemmeno chiuso.
-- Se il turno non c'è, la sua apertura può essere ancora in viaggio: si scrive la rinuncia, e quando arriva non apre.
create function public.fine_turno(p_turno uuid, p_delta integer default null, p_pause jsonb default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare t public.turni_api%rowtype; chi uuid;
begin
  perform public.turno_rinunciato(p_turno);
  select utente into chi from public.turni_api where id = p_turno;
  if chi is null then insert into public.turni_rinunciati (id) values (p_turno) on conflict do nothing;
  else
    perform pg_advisory_xact_lock(hashtextextended(chi::text, 11));
    select * into t from public.turni_api where id = p_turno and not finito;
    if found then
      update public.turni_api set chiuso = true, finito = true, visto_il = clock_timestamp() where id = p_turno;
      perform public.restituisci_uso(t.utente, coalesce(p_delta, case when t.chiuso then 0 else -t.secondi end), '{}'::jsonb, t.giorno);
    end if;
  end if;
  perform public.pause_in_ordine(p_pause);
end $$;

do $$ declare f text; begin
  foreach f in array array['approvazione_di(uuid, bigint, text, text, jsonb)', 'riprendi_scultura(uuid, text, uuid)', 'segna_scultura(uuid, text, text, integer, uuid)', 'crea_chiave(uuid, text, text, text, boolean, boolean)', 'elenca_chiavi(uuid)', 'annulla_chiave(uuid, uuid)', 'prepara_eliminazione(uuid, uuid)', 'rinuncia_eliminazione(uuid)', 'apri_chiave(uuid, text, integer, integer, text)', 'chiave_esiste(text)', 'turno_vivo(uuid)', 'stato_turni(uuid, uuid)', 'prenota_modello_chiave(uuid, jsonb, jsonb)', 'prenota_ricerca_chiave(uuid, boolean, jsonb, jsonb)', 'chiudi_api(uuid, jsonb, boolean)', 'fine_turno(uuid, integer, jsonb)', 'turno_rinunciato(uuid)', 'prenota_uso(uuid, integer, uuid)', 'apri_lavoro(uuid, uuid)', 'inizia_chat(uuid, integer, text, jsonb, text, uuid)', 'pause_in_ordine(jsonb)', 'restituisci_uso(uuid, integer, jsonb, date)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
