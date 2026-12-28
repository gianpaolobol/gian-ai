-- Copia di sicurezza prima di 0010 e 0011, come copia.sql ma in uno schema suo: così non tocca quella di prima, se c'è ancora.
-- Contiene chat e ricordi di tutti: si toglie entro 7 giorni con «drop schema riserva_0011 cascade;».
begin;
create schema riserva_0011;
revoke all on schema riserva_0011 from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['profili', 'conversazioni', 'messaggi', 'ricordi', 'inviti', 'impostazioni', 'consensi', 'sculture', 'esiti_ia', 'uso_giornaliero'] loop
    execute format('create table riserva_0011.%I as table public.%I', t, t);
    execute format('alter table riserva_0011.%I enable row level security', t);
    execute format('revoke all on riserva_0011.%I from public, anon, authenticated', t);
  end loop;
end $$;
commit;
