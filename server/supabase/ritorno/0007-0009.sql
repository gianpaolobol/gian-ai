-- Torna a prima delle migrazioni 0007, 0008 e 0009. Non tocca chat, ricordi o contatori: si perdono le prove (le chat riaperte valgono come
-- riservate), i lavori 3D in corso e i consensi, che andranno ridati. La versione dell'app di prima funziona sia con sia senza.
create or replace function public.inizia_chat(p_utente uuid, p_secondi integer, p_argomento text, p_esiti jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare esito text := public.prenota_uso(p_utente, p_secondi);
begin
  if esito <> 'ok' then return jsonb_build_object('esito', esito); end if;
  if jsonb_array_length(p_esiti) > 0 then perform public.registra_esiti(p_esiti); end if;
  return jsonb_build_object('esito', 'ok', 'classifica', public.leggi_classifica(p_argomento));
end $$;
drop function if exists public.cambia_consenso(uuid, text[], text[], integer);
drop function if exists public.leggi_consenso(uuid);
drop table if exists public.consensi;
drop function if exists public.segna_scultura(uuid, text, text, integer);
drop function if exists public.prenota_scultura(uuid, text, text, integer, jsonb);
drop function if exists public.scadi_sculture();
drop table if exists public.sculture;
alter table public.messaggi drop column if exists prova;
