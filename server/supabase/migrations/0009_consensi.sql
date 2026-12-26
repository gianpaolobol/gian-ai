-- Permessi di ogni persona: a chi possono andare i suoi dati e per cosa. Uno per voce, dati e tolti da lei.
-- Nessuna riga, o un testo cambiato dopo il sì = nessun invio. Essere il proprietario non conta come permesso.
create table public.consensi (
  utente uuid primary key references auth.users on delete cascade,
  -- groq, cloudflare, openrouter = dati riservati a quel fornitore. Il resto è descritto in src/lib/consenso.ts.
  permessi text[] not null default '{}' check (permessi <@ array['groq', 'cloudflare', 'openrouter', 'web', 'voce', 'foto', 'immagini', 'gemini']),
  -- Il testo che la persona ha letto. Il server accetta solo l'ultima versione.
  versione integer not null default 0,
  dato_il timestamptz not null default now()
);
alter table public.consensi enable row level security;
revoke all on public.consensi from anon, authenticated;
grant select on public.consensi to authenticated;
create policy propri on public.consensi for select to authenticated using (utente = (select auth.uid()));

-- Decisione di Gian del 25/12/2026, scritta in AGENTS.md: Gemini per le sue chat ordinarie, mai per i dati riservati.
-- Vale solo per la persona segnata come proprietaria negli inviti; si toglie in Impostazioni, Permessi.
insert into public.consensi (utente, permessi, versione) select u.id, '{gemini}', 2 from auth.users u join public.inviti i on i.email = lower(u.email) where i.proprietario on conflict do nothing;

create function public.leggi_consenso(p_utente uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('permessi', permessi, 'versione', versione) from public.consensi where utente = p_utente), '{}'::jsonb);
$$;

-- Aggiunge e toglie in una sola transazione. Se il testo è cambiato i sì di prima cadono tutti, prima di aggiungere quelli nuovi.
create function public.cambia_consenso(p_utente uuid, p_concedi text[], p_togli text[], p_versione integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.consensi%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_utente::text, 9));
  select * into v from public.consensi where utente = p_utente;
  if v.versione is distinct from p_versione then v.permessi := '{}'; end if;
  insert into public.consensi (utente, permessi, versione)
    values (p_utente, array(select distinct x from unnest(coalesce(v.permessi, '{}') || p_concedi) x where x <> all (p_togli) order by x), p_versione)
    on conflict (utente) do update set permessi = excluded.permessi, versione = excluded.versione, dato_il = now();
  return public.leggi_consenso(p_utente);
end $$;

-- Come prima, più i permessi: resta una sola richiesta. Toglie anche i lavori 3D scaduti.
create or replace function public.inizia_chat(p_utente uuid, p_secondi integer, p_argomento text, p_esiti jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare esito text := public.prenota_uso(p_utente, p_secondi);
begin
  if esito <> 'ok' then return jsonb_build_object('esito', esito); end if;
  perform public.scadi_sculture();
  if jsonb_array_length(p_esiti) > 0 then perform public.registra_esiti(p_esiti); end if;
  return jsonb_build_object('esito', 'ok', 'classifica', public.leggi_classifica(p_argomento), 'consenso', public.leggi_consenso(p_utente));
end $$;

do $$ declare f text; begin
  foreach f in array array['leggi_consenso(uuid)', 'cambia_consenso(uuid, text[], text[], integer)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
