-- Abilità prese dalle altre app di Gian: istruzioni e voci lette dai loro repository, tenute aggiornate dal server.
-- Si esegue una volta, anche prima di pubblicare l'app: senza, la chat funziona come prima.
create table public.abilita (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  nome text not null default '',
  per_tutti boolean not null default false,
  quando text[] not null default '{}',
  con_nomi boolean not null default false,
  istruzioni text not null default '',
  -- Impronta del manifesto e commit della app da cui viene ciò che è in uso.
  firma text not null default '',
  -- Ultima versione vista. Diversa da `firma` se è in attesa: resta in uso quella di prima.
  vista text not null default '',
  motivo text not null default '',
  controllata_il timestamptz,
  aggiornata_il timestamptz
);
create table public.abilita_voci (
  abilita text not null references public.abilita (id) on delete cascade,
  n integer not null,
  titolo text not null,
  nomi text[] not null default '{}',
  testo text not null check (char_length(testo) <= 1500),
  sempre boolean not null default false,
  parole tsvector generated always as (to_tsvector('pg_catalog.italian'::regconfig, titolo || ' ' || testo)) stored,
  primary key (abilita, n)
);
alter table public.abilita enable row level security;
alter table public.abilita_voci enable row level security;
revoke all on public.abilita, public.abilita_voci from anon, authenticated;

-- Quale abilità controllare adesso. Toglie quelle non più elencate. Null in `id` = tutte controllate da poco.
-- p_elenco: [{"id": "...", "manifesto": "..."}]. p_forza: abilità che il proprietario vuole applicare comunque.
create function public.prossima_abilita(p_utente uuid, p_elenco jsonb, p_forza text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.abilita; restano integer; n integer;
begin
  if not exists (select 1 from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente) then return '{}'::jsonb; end if;
  delete from public.abilita where id not in (select x->>'id' from jsonb_array_elements(p_elenco) x);
  insert into public.abilita (id) select x->>'id' from jsonb_array_elements(p_elenco) x on conflict do nothing;
  select b.* into a from public.abilita b join jsonb_array_elements(p_elenco) x on x->>'id' = b.id
    where case when p_forza is not null then b.id = p_forza
      else b.controllata_il is null or b.controllata_il < now() - interval '30 minutes' or (split_part(b.vista, ':', 1) <> x->>'manifesto' and b.controllata_il < now() - interval '1 minute') end
    order by b.controllata_il nulls first, b.id limit 1 for update of b skip locked;
  if not found then return '{}'::jsonb; end if;
  update public.abilita set controllata_il = now() where id = a.id;
  select count(*) into restano from public.abilita b join jsonb_array_elements(p_elenco) x on x->>'id' = b.id
    where b.id <> a.id and (b.controllata_il is null or b.controllata_il < now() - interval '30 minutes' or (split_part(b.vista, ':', 1) <> x->>'manifesto' and b.controllata_il < now() - interval '1 minute'));
  select count(*) into n from public.abilita_voci where abilita = a.id;
  return jsonb_build_object('id', a.id, 'vista', a.vista, 'voci', n, 'restano', restano);
end $$;

-- Tutto o niente: le voci nuove sostituiscono le vecchie in un colpo solo.
create function public.salva_abilita(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.abilita set nome = p->>'nome', per_tutti = (p->>'per_tutti')::boolean, con_nomi = (p->>'con_nomi')::boolean, istruzioni = p->>'istruzioni',
    quando = array(select jsonb_array_elements_text(p->'quando')), firma = p->>'firma', vista = p->>'firma', motivo = '', aggiornata_il = now() where id = p->>'id';
  if not found then return; end if;
  delete from public.abilita_voci where abilita = p->>'id';
  insert into public.abilita_voci (abilita, n, titolo, nomi, testo, sempre)
  select p->>'id', v.o, v.x->>'titolo', array(select jsonb_array_elements_text(v.x->'nomi')), v.x->>'testo', coalesce((v.x->>'sempre')::boolean, false)
  from jsonb_array_elements(p->'voci') with ordinality as v (x, o);
end $$;
-- Versione rifiutata: si annota perché, e resta in uso quella di prima.
create function public.trattieni_abilita(p_id text, p_nome text, p_vista text, p_motivo text) returns void
language sql security definer set search_path = '' as $$
  update public.abilita set vista = p_vista, motivo = left(p_motivo, 300), nome = case when nome = '' then left(p_nome, 80) else nome end where id = p_id;
$$;

-- Le abilità che servono a questa domanda, al massimo due, con le voci più pertinenti. Il testo non viene conservato.
create function public.leggi_abilita(p_utente uuid, p_testo text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  piano text := ' ' || trim(regexp_replace(translate(lower(left(p_testo, 3000)), 'àáèéìíòóùú’', 'aaeeiioouu '), '[^a-z0-9]+', ' ', 'g')) || ' ';
  padrone boolean := coalesce((select i.proprietario from auth.users u join public.inviti i on i.email = lower(u.email) where u.id = p_utente), false);
  cerca tsquery;
begin
  select string_agg(quote_literal(l), ' | ')::tsquery into cerca from unnest(tsvector_to_array(to_tsvector('pg_catalog.italian'::regconfig, left(p_testo, 3000)))) l;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'istruzioni', s.istruzioni, 'del', s.aggiornata_il, 'voci', coalesce((
      select jsonb_agg(jsonb_build_object('titolo', v.titolo, 'testo', v.testo) order by v.peso desc, v.n) from (
        select w.titolo, w.testo, w.n, (case when w.sempre then 200 else 0 end) + (case when exists (select 1 from unnest(w.nomi) x where position(' ' || x || ' ' in piano) > 0) then 100 else 0 end) + coalesce(ts_rank(w.parole, cerca), 0) as peso
        from public.abilita_voci w where w.abilita = s.id order by 4 desc, w.n limit 8) v where v.peso > 0), '[]'::jsonb)) order by s.forza desc, s.id)
    from (
      select a.*, (select count(*) from unnest(a.quando) q where position(' ' || rtrim(q, '*') || (case when q like '%*' then '' else ' ' end) in piano) > 0)
        + (case when a.con_nomi and exists (select 1 from public.abilita_voci w, unnest(w.nomi) x where w.abilita = a.id and char_length(x) > 4 and position(' ' || x || ' ' in piano) > 0) then 3 else 0 end) as forza
      from public.abilita a where a.firma <> '' and (a.per_tutti or padrone)
      order by forza desc, a.id limit 2) s
    where s.forza > 0), '[]'::jsonb);
end $$;

-- Come inizia_chat, più le abilità: resta una sola richiesta.
create function public.inizia_chat(p_utente uuid, p_secondi integer, p_argomento text, p_esiti jsonb, p_testo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb := public.inizia_chat(p_utente, p_secondi, p_argomento, p_esiti);
begin
  if r->>'esito' <> 'ok' or p_testo is null then return r; end if;
  return r || jsonb_build_object('abilita', public.leggi_abilita(p_utente, p_testo));
end $$;

create function public.elenca_abilita() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nome', case when a.nome = '' then a.id else a.nome end, 'attiva', a.firma <> '', 'motivo', a.motivo, 'aggiornata', a.aggiornata_il,
    'controllata', a.controllata_il, 'voci', (select count(*) from public.abilita_voci v where v.abilita = a.id)) order by a.nome, a.id), '[]'::jsonb) from public.abilita a;
$$;

do $$ declare f text; begin
  foreach f in array array['prossima_abilita(uuid, jsonb, text)', 'salva_abilita(jsonb)', 'trattieni_abilita(text, text, text, text)', 'leggi_abilita(uuid, text)', 'inizia_chat(uuid, integer, text, jsonb, text)', 'elenca_abilita()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
