-- Copia di sicurezza prima di 0007-0009. Il piano gratuito di Supabase non ha backup da ripristinare: questa sta nello stesso database,
-- in uno schema che l'app non espone. Contiene chat e ricordi di tutti: si toglie entro 7 giorni con «drop schema riserva cascade;».
create schema riserva;
revoke all on schema riserva from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['profili', 'conversazioni', 'messaggi', 'ricordi', 'inviti', 'impostazioni', 'esiti_ia'] loop
    execute format('create table riserva.%I as table public.%I', t, t);
    execute format('alter table riserva.%I enable row level security', t);
    execute format('revoke all on riserva.%I from public, anon, authenticated', t);
  end loop;
end $$;
