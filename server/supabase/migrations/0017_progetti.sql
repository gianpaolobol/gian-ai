create table public.progetti (
  id uuid primary key default gen_random_uuid(),
  utente uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 1 and 80),
  note text not null check (length(btrim(note)) between 1 and 6000),
  versione integer not null default 1,
  aggiornato timestamptz not null default now()
);
create index progetti_utente on public.progetti(utente, aggiornato desc);
alter table public.progetti enable row level security;
revoke all on public.progetti from anon, authenticated, service_role;
grant select,insert(nome,note),update(nome,note),delete on public.progetti to authenticated;
create policy propri on public.progetti for all to authenticated
  using (utente = (select auth.uid())) with check (utente = (select auth.uid()));

create function public.versiona_progetto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.utente::text,17));
    if (select count(*) from public.progetti where utente = new.utente) >= 100 then raise exception 'Limite di 100 progetti'; end if;
  else
    new.versione := old.versione + 1;
    new.aggiornato := clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function public.versiona_progetto() from public, anon, authenticated;
create trigger versione before insert or update on public.progetti for each row execute function public.versiona_progetto();
