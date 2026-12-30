-- [Codex] Disattivare MONITOR_0018 prima del ritorno. Rimuove gli aggregati.
drop function if exists public.registra_misure(uuid,jsonb);
alter table public.turni_api drop column if exists misurato;
drop function if exists public.misure_oggi();
drop table if exists public.misure_ai;
