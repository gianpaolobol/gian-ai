-- Prima ripristinare il codice. Non eliminare progetti degli utenti.
do $$ begin
  lock table public.progetti in access exclusive mode;
  if exists(select from public.progetti) then raise exception 'Progetti presenti, ritorno interrotto'; end if;
  drop table public.progetti;
  drop function public.versiona_progetto();
end $$;
