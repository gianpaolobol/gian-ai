-- Ricerca sul web: tetto per persona, prenotazione del motore e riuso delle ricerche uguali. Si esegue una volta, prima di pubblicare l'app.
alter table public.uso_giornaliero add column ricerche integer not null default 0;

-- Solo l'impronta della domanda, mai il testo né chi l'ha fatta. Durano 3 ore.
create table public.ricerche_recenti (
  impronta text primary key check (impronta ~ '^[0-9a-f]{64}$'),
  risposta jsonb not null,
  creata_il timestamptz not null default now()
);
alter table public.ricerche_recenti enable row level security;
revoke all on public.ricerche_recenti from anon, authenticated;

-- Una sola chiamata: EAS Hosting gratuito ne concede 10 per richiesta. Esiti:
-- {"risposta": …} già cercata | {"id": "web-groq"} motore prenotato | {"limite": true} finite per oggi | {} motori occupati
create function public.prenota_ricerca(p_utente uuid, p_impronta text, p_prima boolean, p_candidati jsonb, p_pause jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  trovata jsonb;
  padrone boolean;
  fatte integer;
  scelto text;
  oggi date := (now() at time zone 'Europe/Rome')::date;
begin
  if p_impronta is not null then
    select risposta into trovata from public.ricerche_recenti where impronta = p_impronta and creata_il > now() - interval '3 hours';
    if found then return jsonb_build_object('risposta', trovata); end if;
  end if;
  select i.proprietario into padrone from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente;
  if padrone is null then return '{"limite": true}'::jsonb; end if;
  if p_prima then
    select ricerche into fatte from public.uso_giornaliero where utente = p_utente and giorno = oggi for update;
    if coalesce(fatte, 0) >= (case when padrone then 40 else 10 end) then return '{"limite": true}'::jsonb; end if;
  end if;
  scelto := public.prenota_modello(p_candidati, p_pause);
  if scelto is null then return '{}'::jsonb; end if;
  if p_prima then update public.uso_giornaliero set ricerche = ricerche + 1 where utente = p_utente and giorno = oggi; end if;
  return jsonb_build_object('id', scelto);
end $$;

create function public.salva_ricerca(p_impronta text, p_risposta jsonb) returns void
language sql security definer set search_path = '' as $$
  delete from public.ricerche_recenti where creata_il < now() - interval '3 hours';
  insert into public.ricerche_recenti (impronta, risposta) values (p_impronta, p_risposta)
  on conflict (impronta) do update set risposta = excluded.risposta, creata_il = now();
$$;

revoke execute on function public.prenota_ricerca(uuid, text, boolean, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.salva_ricerca(text, jsonb) from public, anon, authenticated;
grant execute on function public.prenota_ricerca(uuid, text, boolean, jsonb, jsonb) to service_role;
grant execute on function public.salva_ricerca(text, jsonb) to service_role;
