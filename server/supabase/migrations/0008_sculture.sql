-- Un modello 3D da foto si prenota una volta sola, anche se la risposta si perde o l'app riprova insieme da due schede.
-- Qui stanno solo codice e impronta: mai la foto, il nome o le opzioni in chiaro. Si cancella da sé dopo un’ora, come nel motore.
create table public.sculture (
  utente uuid not null references auth.users on delete cascade,
  codice text not null check (codice ~ '^[A-Za-z0-9_-]{24,64}$'),
  impronta text not null check (char_length(impronta) between 40 and 64),
  creato_il timestamptz not null default now(),
  primary key (utente, codice)
);
alter table public.sculture enable row level security;
revoke all on public.sculture from anon, authenticated;

-- 'nuovo' = prenotato adesso. 'gia' = stesso lavoro, nessun altro consumo. 'diverso' = stesso codice, foto o opzioni cambiate.
-- 'esaurito' = motore al limite. Il resto sono i rifiuti di prenota_uso.
create function public.prenota_scultura(p_utente uuid, p_codice text, p_impronta text, p_secondi integer, p_candidato jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  vecchia text;
  esito text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text || p_codice, 8));
  delete from public.sculture where creato_il < now() - interval '1 hour';
  select impronta into vecchia from public.sculture where utente = p_utente and codice = p_codice;
  if found then return case when vecchia = p_impronta then 'gia' else 'diverso' end; end if;
  esito := public.prenota_uso(p_utente, p_secondi);
  if esito <> 'ok' then return esito; end if;
  if public.prenota_modello(jsonb_build_array(p_candidato), '{}'::jsonb) is null then
    perform public.correggi_uso(p_utente, -p_secondi, '{}'::jsonb);
    return 'esaurito';
  end if;
  insert into public.sculture (utente, codice, impronta) values (p_utente, p_codice, p_impronta);
  return 'nuovo';
end $$;

-- Il motore ha risposto di no: il lavoro non è partito e i secondi tornano, una volta sola.
create function public.annulla_scultura(p_utente uuid, p_codice text, p_secondi integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.sculture where utente = p_utente and codice = p_codice;
  if found then perform public.correggi_uso(p_utente, -p_secondi, '{}'::jsonb); end if;
end $$;

revoke execute on function public.prenota_scultura(uuid, text, text, integer, jsonb) from public, anon, authenticated;
revoke execute on function public.annulla_scultura(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.prenota_scultura(uuid, text, text, integer, jsonb) to service_role;
grant execute on function public.annulla_scultura(uuid, text, integer) to service_role;
