-- Memoria di Gian AI: ciò che l'utente ha scelto di far ricordare, uguale per qualunque AI risponda.
-- Si esegue una volta nell'SQL Editor di Supabase. Aggiunge soltanto: non tocca le tabelle esistenti.
create table public.ricordi (
  id bigint generated always as identity primary key,
  utente uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- regola: come lavorare, vale sempre. fatto: qualcosa da sapere, si usa quando serve.
  tipo text not null default 'fatto' check (tipo in ('regola', 'fatto')),
  testo text not null check (char_length(testo) between 1 and 300),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index ricordi_recenti on public.ricordi (utente, aggiornato_il desc);

alter table public.ricordi enable row level security;
revoke all on public.ricordi from anon, authenticated, service_role;
grant select, insert, update, delete on public.ricordi to authenticated;
create policy propri on public.ricordi for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));

-- Oltre 500 il server non li leggerebbe tutti: meglio rifiutare che dimenticare in silenzio.
create function public.limita_ricordi() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.utente::text));
  if (select count(*) from public.ricordi where utente = new.utente) >= 500 then
    raise exception 'memoria piena' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.limita_ricordi() from public, anon, authenticated;
create trigger limita_ricordi before insert on public.ricordi
  for each row execute function public.limita_ricordi();
