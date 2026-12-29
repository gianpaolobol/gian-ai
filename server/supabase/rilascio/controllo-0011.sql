-- Ultimo pezzo della transazione: se una riga manca o è cambiata in un valore qualsiasi si annulla tutto, copia e migrazioni comprese.
do $$ begin
  if not (not exists (select to_jsonb(r) from riserva_0011.profili r except select to_jsonb(p) from public.profili p)
    and not exists (select to_jsonb(r) from riserva_0011.conversazioni r except select to_jsonb(p) from public.conversazioni p)
    and not exists (select to_jsonb(r) from riserva_0011.messaggi r except select to_jsonb(p) from public.messaggi p)
    and not exists (select to_jsonb(r) from riserva_0011.ricordi r except select to_jsonb(p) from public.ricordi p)
    and not exists (select to_jsonb(r) from riserva_0011.inviti r except select to_jsonb(p) from public.inviti p)
    and not exists (select to_jsonb(r) from riserva_0011.consensi r except select to_jsonb(p) from public.consensi p)) then raise exception 'le migrazioni hanno cambiato dei dati: annullato tutto'; end if;
end $$;
