-- Solo se dopo 0010 e 0011 mancano dati o sono cambiati: li riprende da riserva_0011. Funziona sia dopo le migrazioni sia dopo il loro ritorno.
-- Ogni riga della copia torna identica a com'era: quelle sparite ricompaiono, quelle cambiate tornano al valore di prima. Quelle nate dopo la copia restano.
-- Mai inviti e permessi: potrebbe riaccendere qualcosa che nel frattempo è stato revocato. Se mancano si guardano a mano.
-- Si usa solo per dati persi davvero, con il sì di Gian. Attenzione: ricompare anche ciò che una persona ha cancellato di proposito dopo la copia. Gli account eliminati no. Tutto o niente.
begin;
alter table public.ricordi disable trigger limita_ricordi;
do $$ declare t text; colonne text; chiave text; cambi text; persona text; begin
  -- Nell'ordine dei collegamenti: prima le chat, poi i loro messaggi.
  foreach t in array array['profili', 'conversazioni', 'messaggi', 'ricordi'] loop
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum), string_agg(format('%1$I = excluded.%1$I', a.attname), ', ') filter (where not a.attnum = any (i.indkey)),
      string_agg(quote_ident(a.attname), ', ') filter (where a.attnum = any (i.indkey)), max(a.attname::text) filter (where a.attname = 'utente' or (t = 'profili' and a.attname = 'id'))
      into colonne, cambi, chiave, persona
      from pg_attribute a join pg_index i on i.indrelid = a.attrelid and i.indisprimary where a.attrelid = ('public.' || t)::regclass and a.attnum > 0 and not a.attisdropped;
    execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from riserva_0011.%1$I %3$s on conflict (%4$s) do update set %5$s', t, colonne,
      case when persona is null then 'where false' else format('where %I in (select id from auth.users)', persona) end, chiave, cambi);
  end loop;
end $$;
alter table public.ricordi enable trigger limita_ricordi;
commit;
