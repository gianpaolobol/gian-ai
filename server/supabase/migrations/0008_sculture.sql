-- Un modello 3D da foto si prenota e si spedisce una volta sola, anche se la risposta si perde o l'app riprova insieme da due schede.
-- Qui stanno solo codice, impronta e stato: mai la foto, il nome o le opzioni in chiaro. Dopo un'ora, come nel motore, la riga non vale più;
-- sparisce alla prima chat o al primo modello successivi, di chiunque.
create table public.sculture (
  utente uuid not null references auth.users on delete cascade,
  codice text not null check (codice ~ '^[A-Za-z0-9_-]{24,64}$'),
  impronta text not null check (char_length(impronta) between 40 and 64),
  -- invio: qualcuno sta spedendo. ignoto: la risposta si è persa. avviato: il motore ce l'ha.
  stato text not null default 'invio' check (stato in ('invio', 'ignoto', 'avviato')),
  -- Fino ad allora nessun altro può spedire lo stesso lavoro.
  libero_dal timestamptz not null default now(),
  creato_il timestamptz not null default now(),
  primary key (utente, codice)
);
alter table public.sculture enable row level security;
revoke all on public.sculture from anon, authenticated;

create function public.scadi_sculture() returns void
language sql security definer set search_path = '' as $$ delete from public.sculture where creato_il < now() - interval '1 hour' $$;

-- 'nuovo' = prenotato adesso, tocca a te spedire. 'riprova' = la spedizione di prima è incerta: tocca a te, ma chiedi prima al motore.
-- 'attendi' = sta spedendo un'altra richiesta. 'gia' = il motore ce l'ha. 'diverso' = stesso codice, foto o opzioni cambiate.
-- 'esaurito' = motore al limite. Il resto sono i rifiuti di prenota_uso. I contatori si toccano solo con 'nuovo'.
create function public.prenota_scultura(p_utente uuid, p_codice text, p_impronta text, p_secondi integer, p_candidato jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.sculture%rowtype;
  esito text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text || p_codice, 8));
  perform public.scadi_sculture();
  select * into v from public.sculture where utente = p_utente and codice = p_codice;
  if found then
    if v.impronta <> p_impronta then return 'diverso'; end if;
    if v.stato = 'avviato' then return 'gia'; end if;
    if v.libero_dal > now() then return 'attendi'; end if;
    update public.sculture set stato = 'invio', libero_dal = now() + interval '60 seconds' where utente = p_utente and codice = p_codice;
    return 'riprova';
  end if;
  esito := public.prenota_uso(p_utente, p_secondi);
  if esito <> 'ok' then return esito; end if;
  if public.prenota_modello(jsonb_build_array(p_candidato), '{}'::jsonb) is null then
    perform public.correggi_uso(p_utente, -p_secondi, '{}'::jsonb);
    return 'esaurito';
  end if;
  insert into public.sculture (utente, codice, impronta, libero_dal) values (p_utente, p_codice, p_impronta, now() + interval '60 seconds');
  return 'nuovo';
end $$;

-- 'avviato' = accettato. 'ignoto' = non si sa: si lascia al motore il tempo di registrarlo. 'rifiutato' = non è partito, i secondi tornano una volta sola.
create function public.segna_scultura(p_utente uuid, p_codice text, p_esito text, p_secondi integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_esito = 'rifiutato' then
    delete from public.sculture where utente = p_utente and codice = p_codice and stato <> 'avviato';
    if found then perform public.correggi_uso(p_utente, -p_secondi, '{}'::jsonb); end if;
  else
    update public.sculture set stato = p_esito, libero_dal = now() + interval '15 seconds'
      where utente = p_utente and codice = p_codice and stato <> 'avviato';
  end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['scadi_sculture()', 'prenota_scultura(uuid, text, text, integer, jsonb)', 'segna_scultura(uuid, text, text, integer)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
