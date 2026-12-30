-- [Codex] Disattivare MONITOR_0018 prima del ritorno. Rimuove gli aggregati.
drop function if exists public.fine_con_misure(uuid,integer,jsonb,jsonb);
drop function if exists public.misure_oggi();
drop table if exists public.misure_ai;
