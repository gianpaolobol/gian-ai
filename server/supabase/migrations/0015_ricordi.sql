-- La firma a cinque parametri rimane per le versioni già distribuite.
create function public.apri_chiave(p_turno uuid, p_impronta text, p_massimo integer, p_secondi integer, p_argomento text, p_versione integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb; campi text[]; permessi text[]; ricordi text[];
begin
  if p_versione is distinct from 2 then raise exception 'versione non supportata'; end if;
  v := public.apri_chiave(p_turno,p_impronta,p_massimo,p_secondi,p_argomento);
  if v->>'esito' is distinct from 'ok' then return v; end if;
  -- Array JSON di stringhe in ordine. Il testo può contenere separatori, accenti e a capo.
  permessi := array(select jsonb_array_elements_text(v->'consenso'->'permessi'));
  if jsonb_typeof(v->'ricordi') = 'array' then
    select array_agg(to_json(array[r->>'id',r->>'tipo',r->>'testo'])::text order by i)
      into ricordi from jsonb_array_elements(v->'ricordi') with ordinality as x(r,i);
  end if;
  campi := array['v2',p_turno::text,p_impronta,v->>'utente',v->>'chiave',v->>'web',
    (jsonb_typeof(v->'ricordi') = 'array')::text,v->'consenso'->>'versione',to_json(permessi)::text]
    || coalesce(ricordi,array[]::text[]);
  return v || jsonb_build_object('prova',encode(sha256(convert_to(to_json(campi)::text,'UTF8')),'hex'));
end $$;
revoke all on function public.apri_chiave(uuid,text,integer,integer,text,integer) from public, anon, authenticated;
grant execute on function public.apri_chiave(uuid,text,integer,integer,text,integer) to service_role;
