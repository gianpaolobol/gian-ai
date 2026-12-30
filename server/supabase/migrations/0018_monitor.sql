-- [Codex] Aggregati UTC condivisi, senza utenti o testi. Una riga per modello e giorno.
create table public.misure_ai (
 giorno date not null, modello text not null, primary key(giorno, modello),
 invii bigint not null, errori bigint not null, limiti bigint not null, indisponibili bigint not null,
 durata bigint not null, ingresso bigint not null, uscita bigint not null, crediti bigint not null,
 richieste integer, minuto integer, visto timestamptz not null, otp bigint not null, tpd bigint not null
);
alter table public.misure_ai enable row level security;
revoke all on public.misure_ai from public, anon, authenticated, service_role;

create function public.misure_oggi() returns setof public.misure_ai
language sql stable security definer set search_path='' as $$
 select * from public.misure_ai where giorno = (now() at time zone 'UTC')::date order by modello
$$;

create function public.fine_con_misure(p_turno uuid, p_delta integer, p_pause jsonb, p_misure jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare aperto boolean; m record; oggi date := (now() at time zone 'UTC')::date;
begin
 -- Stesso blocco della 0011. Una consegna ripetuta non duplica le misure.
 perform public.turno_rinunciato(p_turno);
 select not finito into aperto from public.turni_api where id=p_turno;
 perform public.fine_turno(p_turno,p_delta,p_pause);
 if aperto is not true then return; end if;
 begin
   delete from public.misure_ai where giorno < oggi - 29;
   for m in select * from jsonb_to_recordset(p_misure) as r(modello text, stato int, ms int,
     ingresso int, uscita int, crediti int, richieste int, minuto int, motivo int)
     where modello in ('groq-120b','groq-20b','groq-qwen','web-groq','web-tavily','openrouter-free',
       'gemini-lite','cloudflare-120b','cloudflare-20b','cloudflare-gemma')
     order by modello limit 10 loop
     insert into public.misure_ai as a values (oggi,m.modello,1,(m.stato not between 200 and 299)::int,
       (m.stato=429)::int,(m.stato=503)::int,m.ms,coalesce(m.ingresso,0),coalesce(m.uscita,0),
       coalesce(m.crediti,0),m.richieste,m.minuto,clock_timestamp(),(m.motivo=1)::int,(m.motivo=2)::int)
     on conflict (giorno,modello) do update set
       invii=a.invii+1,errori=a.errori+excluded.errori,limiti=a.limiti+excluded.limiti,
       indisponibili=a.indisponibili+excluded.indisponibili,durata=a.durata+excluded.durata,
       ingresso=a.ingresso+excluded.ingresso,uscita=a.uscita+excluded.uscita,crediti=a.crediti+excluded.crediti,
       richieste=excluded.richieste,minuto=excluded.minuto,visto=excluded.visto,
       otp=a.otp+excluded.otp,tpd=a.tpd+excluded.tpd;
   end loop;
 exception when others then
   -- La telemetria non può annullare la chiusura o il rimborso.
   raise warning '[Codex] Misure non disponibili';
 end;
end $$;
revoke all on function public.misure_oggi(), public.fine_con_misure(uuid,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.misure_oggi(), public.fine_con_misure(uuid,integer,jsonb,jsonb) to service_role;
