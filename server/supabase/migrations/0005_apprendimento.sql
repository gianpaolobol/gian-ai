-- L'orchestratore che impara: quanto bene risponde ogni AI su ogni argomento. Si esegue una volta, anche prima di pubblicare l'app.
-- Solo argomento, AI e punteggi: mai domande, risposte o chi le ha fatte.
create table public.esiti_ia (
  argomento text not null check (argomento ~ '^([a-z]{3,20}|\*)$'),
  ia text not null check (char_length(ia) between 1 and 40),
  peso double precision not null default 0 check (peso >= 0),
  somma double precision not null default 0 check (somma >= 0),
  volte integer not null default 0,
  aggiornato_il timestamptz not null default now(),
  primary key (argomento, ia)
);
-- Contrassegni già usati, perché una risposta si giudichi una volta sola. Durano un'ora.
create table public.giudizi_usati (impronta text primary key check (char_length(impronta) between 20 and 100), creato_il timestamptz not null default now());
alter table public.esiti_ia enable row level security;
alter table public.giudizi_usati enable row level security;
revoke all on public.esiti_ia, public.giudizi_usati from anon, authenticated;

-- [{"argomento": "codice", "ia": "GPT-OSS 20B", "voto": 0.8, "peso": 1}]. Ogni esito vale anche nel totale dell'AI ('*').
-- Le prove perdono metà del peso ogni 60 giorni.
create function public.registra_esiti(p_esiti jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.esiti_ia as e (argomento, ia, peso, somma, volte)
  select a.argomento, x.ia, sum(x.peso), sum(x.peso * x.voto), count(*)
  from (select * from jsonb_to_recordset(p_esiti) as r (argomento text, ia text, voto double precision, peso double precision) limit 5) x,
    lateral (values (x.argomento), ('*')) as a (argomento)
  where x.voto between 0 and 1 and x.peso > 0 and x.peso <= 3
  group by a.argomento, x.ia order by a.argomento, x.ia
  on conflict (argomento, ia) do update set
    peso = e.peso * power(0.5, extract(epoch from now() - e.aggiornato_il) / 5184000) + excluded.peso,
    somma = e.somma * power(0.5, extract(epoch from now() - e.aggiornato_il) / 5184000) + excluded.somma,
    volte = e.volte + excluded.volte, aggiornato_il = now();
$$;

create function public.leggi_classifica(p_argomento text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('argomento', argomento, 'ia', ia, 'volte', volte,
    'peso', peso * power(0.5, extract(epoch from now() - aggiornato_il) / 5184000),
    'somma', somma * power(0.5, extract(epoch from now() - aggiornato_il) / 5184000)) order by argomento, ia), '[]'::jsonb)
  from public.esiti_ia where p_argomento is null or argomento in (p_argomento, 'ricerca', '*');
$$;

-- Prenota l'uso e legge la classifica in una sola chiamata: EAS Hosting gratuito ne concede 10 per richiesta.
-- p_esiti: ciò che la domanda stessa insegna, per esempio una risposta fatta rifare. Conta solo se l'uso è concesso.
create function public.inizia_chat(p_utente uuid, p_secondi integer, p_argomento text, p_esiti jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare esito text := public.prenota_uso(p_utente, p_secondi);
begin
  if esito <> 'ok' then return jsonb_build_object('esito', esito); end if;
  if jsonb_array_length(p_esiti) > 0 then perform public.registra_esiti(p_esiti); end if;
  return jsonb_build_object('esito', 'ok', 'classifica', public.leggi_classifica(p_argomento));
end $$;

-- Un contrassegno vale una volta. Null = già usato, oppure il giudice non è libero.
create function public.prenota_giudizio(p_impronta text, p_candidati jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.giudizi_usati where creato_il < now() - interval '1 hour';
  insert into public.giudizi_usati (impronta) values (p_impronta) on conflict do nothing;
  if not found then return null; end if;
  return public.prenota_modello(p_candidati, '{}'::jsonb);
end $$;

revoke execute on function public.registra_esiti(jsonb) from public, anon, authenticated;
revoke execute on function public.leggi_classifica(text) from public, anon, authenticated;
revoke execute on function public.inizia_chat(uuid, integer, text, jsonb) from public, anon, authenticated;
revoke execute on function public.prenota_giudizio(text, jsonb) from public, anon, authenticated;
grant execute on function public.registra_esiti(jsonb) to service_role;
grant execute on function public.leggi_classifica(text) to service_role;
grant execute on function public.inizia_chat(uuid, integer, text, jsonb) to service_role;
grant execute on function public.prenota_giudizio(text, jsonb) to service_role;
