-- Chi può ricevere i dati riservati di una persona (ricordi, file, GitHub, altre app, chat di provenienza incerta): lo decide lei, con un tasto.
-- Nessuna riga = nessun invio. Essere il proprietario non conta come consenso.
create table public.consensi (
  utente uuid primary key references auth.users on delete cascade,
  -- Nomi dei destinatari mostrati quando ha premuto: uno nuovo non è compreso. 'web' = motori di ricerca e archivi, con la sola ultima domanda.
  destinatari text[] not null default '{}' check (cardinality(destinatari) <= 10),
  -- Fornitori che usano i messaggi per addestrare: solo per chat senza dati riservati.
  addestra text[] not null default '{}' check (cardinality(addestra) <= 5),
  versione integer not null default 0,
  dato_il timestamptz not null default now()
);
alter table public.consensi enable row level security;
revoke all on public.consensi from anon, authenticated;
grant select on public.consensi to authenticated;
grant select, insert, update, delete on public.consensi to service_role;
create policy propri on public.consensi for select to authenticated using (utente = (select auth.uid()));

-- Decisione di Gian del 25/12/2026: Gemini per le sue chat ordinarie. Qui diventa una scelta scritta, che si può togliere. Nessun dato riservato.
insert into public.consensi (utente, addestra) select u.id, '{gemini}' from auth.users u join public.inviti i on i.email = lower(u.email) where i.proprietario on conflict do nothing;

create function public.leggi_consenso(p_utente uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('destinatari', destinatari, 'addestra', addestra, 'versione', versione) from public.consensi where utente = p_utente), '{}'::jsonb);
$$;

-- Come prima, più il consenso: resta una sola richiesta. Toglie anche i lavori 3D scaduti.
create or replace function public.inizia_chat(p_utente uuid, p_secondi integer, p_argomento text, p_esiti jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare esito text := public.prenota_uso(p_utente, p_secondi);
begin
  if esito <> 'ok' then return jsonb_build_object('esito', esito); end if;
  perform public.scadi_sculture();
  if jsonb_array_length(p_esiti) > 0 then perform public.registra_esiti(p_esiti); end if;
  return jsonb_build_object('esito', 'ok', 'classifica', public.leggi_classifica(p_argomento), 'consenso', public.leggi_consenso(p_utente));
end $$;

-- I ricordi di chi chiede, solo se ha detto sì a quel destinatario. Li legge con il proprio accesso.
create function public.ricordi_per(p_destinatario text) returns setof public.ricordi
language sql stable security invoker set search_path = '' as $$
  select r.* from public.ricordi r where exists (select 1 from public.consensi c where c.utente = (select auth.uid()) and p_destinatario = any (c.destinatari))
  order by r.aggiornato_il desc, r.id desc limit 500;
$$;

revoke execute on function public.leggi_consenso(uuid) from public, anon, authenticated;
grant execute on function public.leggi_consenso(uuid) to service_role;
revoke execute on function public.ricordi_per(text) from public, anon;
grant execute on function public.ricordi_per(text) to authenticated;
