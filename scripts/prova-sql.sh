#!/usr/bin/env bash
# Prova lo schema su un PostgreSQL temporaneo: isolamento fra utenti, permessi, contatori atomici.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
D=$(mktemp -d); PORTA=54329
come() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D"
trap 'come "$BIN/pg_ctl" -D "$D/db" -m immediate stop >/dev/null 2>&1; rm -rf "$D"' EXIT
come "$BIN/initdb" -D "$D/db" -A trust -U postgres >/dev/null
come "$BIN/pg_ctl" -D "$D/db" -o "-p $PORTA -k $D -c listen_addresses=" -l "$D/log" -w start >/dev/null
P=(psql -h "$D" -p "$PORTA" -U postgres -v ON_ERROR_STOP=1 -qAt)
chmod 755 "$D"
"${P[@]}" <<'SQL'
create role anon; create role authenticated; create role service_role bypassrls; create role supabase_auth_admin;
create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
-- come Supabase: privilegi predefiniti larghi, che la migrazione deve togliere
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
SQL
for f in server/supabase/migrations/000[12]*.sql; do "${P[@]}" -f "$f"; done
"${P[@]}" -c "insert into auth.users values ('00000000-0000-0000-0000-000000000001','Prima@x.it')"
"${P[@]}" -f server/supabase/migrations/0003_inviti.sql
"${P[@]}" -f server/supabase/migrations/0004_ricerca.sql
"${P[@]}" -f server/supabase/migrations/0005_apprendimento.sql
"${P[@]}" -f server/supabase/migrations/0006_abilita.sql
"${P[@]}" -f server/supabase/migrations/0007_provenienza.sql
"${P[@]}" -f server/supabase/migrations/0008_sculture.sql
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
"${P[@]}" -c "insert into auth.users values ('$A','a@x.it'),('$B','b@x.it')"
"${P[@]}" -c "insert into inviti values ('a@x.it',true)"
n=0
# 0009 dopo gli inviti: solo il proprietario nasce con la scelta già scritta di Gian su Gemini.
"${P[@]}" -f server/supabase/migrations/0009_consensi.sql
uguale() { if [ "$2" = "$3" ]; then n=$((n+1)); echo "ok  $1"; else echo "NO  $1: atteso '$3', ottenuto '$2'"; exit 1; fi; }
utente() { "${P[@]}" -c "set role authenticated; set request.uid='$1'; $2" 2>&1; }
rifiutato() { local r; r=$(utente "$2" "$3" || true); uguale "$1" "$(grep -cE 'permission denied|row-level security|foreign key' <<<"$r" || true)" 1; }

uguale "solo il proprietario nasce con una scelta, e solo su Gemini" "$("${P[@]}" -c "select string_agg(permessi::text,',')||' '||bool_and(i.proprietario)||' '||bool_and(versione=2) from consensi c join auth.users u on u.id=c.utente join inviti i on i.email=lower(u.email)")" "$("${P[@]}" -c "select string_agg('{gemini}',',')||' true true' from inviti i join auth.users u on i.email=lower(u.email) where i.proprietario")"
uguale "profilo creato alla registrazione" "$("${P[@]}" -c 'select count(*) from profili')" 3
"${P[@]}" -f server/supabase/migrations/0017_progetti.sql
progetto=$(utente $A "insert into progetti(nome,note) values ('Tavolo','Prova') returning id")
uguale "solo A vede il progetto" "$(utente $B 'select count(*) from progetti')" 0
uguale "B non scrive nella scheda di A" "$(utente $B "update progetti set note='altro' returning id")" ""
uguale "nuova versione" "$(utente $A "update progetti set note='nuove' where versione=1 returning versione")" 2
uguale "la vecchia versione non cancella la nuova" "$(utente $A 'delete from progetti where versione=1 returning id')" ""
uguale "A elimina la versione corrente" "$(utente $A 'delete from progetti where versione=2 returning id')" "$progetto"
"${P[@]}" -f server/supabase/ritorno/0017.sql
C=$(utente $A "insert into conversazioni (titolo) values ('mia') returning id")
utente $A "insert into messaggi (conversazione,ruolo,testo) values ('$C','user','ciao')" >/dev/null
uguale "A legge il proprio messaggio" "$(utente $A 'select count(*) from messaggi')" 1
utente $A "insert into messaggi (conversazione,ruolo,testo,prova) values ('$C','assistant','eccomi','o.firma')" >/dev/null
uguale "la prova della risposta si conserva" "$(utente $A "select prova from messaggi where prova is not null")" o.firma
uguale "una prova troppo lunga si rifiuta" "$(utente $A "insert into messaggi (conversazione,ruolo,testo,prova) values ('$C','assistant','x',repeat('a',121))" | grep -c check || true)" 1
utente $A "delete from messaggi where ruolo='assistant'" >/dev/null
uguale "B non vede le chat di A" "$(utente $B 'select count(*) from conversazioni')" 0
uguale "B non vede i messaggi di A" "$(utente $B 'select count(*) from messaggi')" 0
rifiutato "B non scrive nella chat di A" $B "insert into messaggi (conversazione,ruolo,testo) values ('$C','user','x')"
rifiutato "B non scrive a nome di A" $B "insert into conversazioni (utente,titolo) values ('$A','x')"
utente $A "insert into ricordi (tipo,testo) values ('regola','breve')" >/dev/null
uguale "A legge il proprio ricordo" "$(utente $A 'select count(*) from ricordi')" 1
uguale "B non vede i ricordi di A" "$(utente $B 'select count(*) from ricordi')" 0
rifiutato "B non scrive ricordi a nome di A" $B "insert into ricordi (utente,testo) values ('$A','x')"
rifiutato "A non passa un ricordo a B" $A "update ricordi set utente='$B'"
utente $B "update ricordi set testo='rubato'; delete from ricordi" >/dev/null
uguale "B non cambia né cancella i ricordi di A" "$(utente $A 'select testo from ricordi')" breve
uguale "un anonimo non legge i ricordi" "$( ("${P[@]}" -c 'set role anon; select * from ricordi' 2>&1 || true) | grep -c 'permission denied')" 1
utente $A "insert into ricordi (testo) select 'r'||n from generate_series(1,499) n" >/dev/null
SRV="set role service_role;"
leggi() { "${P[@]}" -c "$SRV select leggi_consenso('$1')->>'permessi'"; }
cambia() { "${P[@]}" -c "$SRV select cambia_consenso('$1','$2','$3',$4)->>'permessi'" 2>&1; }
"${P[@]}" -c "delete from consensi where utente='$B'"
uguale "chi non ha scelto nulla non ha dato nulla" "$("${P[@]}" -c "$SRV select leggi_consenso('$B')")" "{}"
for q in "insert into consensi (utente,permessi) values ('$A','{groq}') on conflict (utente) do update set permessi='{groq}'" "update consensi set permessi='{groq}'" "delete from consensi" "select leggi_consenso('$B')" "select cambia_consenso('$A','{groq}','{}',2)" "select cambia_consenso('$B','{groq}','{}',2)"; do rifiutato "il client non può: ${q:0:34}" $A "$q"; done
"${P[@]}" -c "delete from consensi where utente='$A'"
uguale "un sì alla volta, gli altri restano" "$(cambia $A '{voce}' '{}' 2) $(cambia $A '{groq,web}' '{}' 2)" '["voce"] ["groq", "voce", "web"]'
uguale "tolto uno, restano gli altri" "$(cambia $A '{}' '{groq}' 2)" '["voce", "web"]'
uguale "dato e tolto insieme: vince il no" "$(cambia $A '{gemini}' '{gemini}' 2)" '["voce", "web"]'
uguale "ripetere non raddoppia" "$(cambia $A '{voce}' '{}' 2)" '["voce", "web"]'
uguale "la chat riceve i permessi insieme all'uso" "$("${P[@]}" -c "$SRV select inizia_chat('$A',1,'cultura','[]')->'consenso'")" '{"permessi": ["voce", "web"], "versione": 2}'
uguale "testo nuovo: i sì di prima cadono tutti" "$(cambia $A '{foto}' '{}' 3)" '["foto"]'
uguale "un nome inventato non entra" "$(cambia $A '{altro}' '{}' 3 | grep -c 'violates check')" 1
uguale "B non vede i permessi di A e non li ha" "$(utente $B "select count(*) from consensi") $(leggi $B)" "0 "
uguale "A vede solo i suoi" "$(utente $A "select count(*) from consensi")" 1
"${P[@]}" -c "delete from consensi where utente='$A'"
for x in groq cloudflare openrouter web voce foto immagini gemini; do cambia $A "{$x}" '{}' 2 >/dev/null & done; wait
uguale "otto tasti insieme: nessuno si perde" "$("${P[@]}" -c "select cardinality(permessi) from consensi where utente='$A'")" 8
"${P[@]}" -f server/supabase/migrations/0010_consenso_atomico.sql
spegni() { "${P[@]}" -c "$SRV select cambia_consenso('$A','{}','{$1}',4,'{groq,cloudflare,openrouter,web,voce,foto,immagini}')" >/dev/null; }
for giro in 1 2 3 4 5; do
  "${P[@]}" -c "delete from consensi where utente='$A'"; [ $((giro % 2)) = 0 ] && cambia $A '{gemini}' '{}' 2 >/dev/null
  spegni web & spegni voce & spegni foto & wait
  uguale "tre voci spente insieme restano spente ($giro)" "$(leggi $A)" '["cloudflare", "groq", "immagini", "openrouter"]'
done
rifiutato "il client non usa la funzione nuova" $A "select cambia_consenso('$A','{groq}','{}',4,'{}')"
uguale "i ricordi li legge solo chi li ha scritti" "$(utente $A 'select count(*) from ricordi') $(utente $B 'select count(*) from ricordi')" "500 0"
"${P[@]}" -c "delete from uso_giornaliero" -c "update impostazioni set richieste=0"
uguale "oltre 500 ricordi si rifiuta" "$( (utente $A "insert into ricordi (testo) values ('uno di troppo')" || true) | grep -c 'memoria piena')" 1
rifiutato "nessuno cambia il proprio piano" $A "update profili set piano='plus'"
rifiutato "nessuno azzera il proprio uso" $A "update uso_giornaliero set secondi=0"
rifiutato "il client non prenota uso" $A "select prenota_uso('$A',1)"
rifiutato "il client non si rimborsa" $A "select correggi_uso('$A',-999,'{}')"
rifiutato "il client non mette in pausa i modelli" $A "select metti_in_pausa('{\"groq-120b\":999}')"
rifiutato "il client non legge le impostazioni" $A "select * from impostazioni"
uguale "un anonimo non legge nulla" "$( ("${P[@]}" -c 'set role anon; select * from profili' 2>&1 || true) | grep -c 'permission denied')" 1

srv() { "${P[@]}" -c "set role service_role; $1"; }
uguale "chi aveva già un account resta, come proprietario" "$(srv "select proprietario from inviti where email='prima@x.it'")" t
uguale "senza invito l'uso è rifiutato" "$(srv "select prenota_uso('$B',1)")" non_invitato
rifiutato "il client non legge gli inviti" $B "select * from inviti"
rifiutato "il client non si invita da solo" $B "insert into inviti (email) values ('b@x.it')"
rifiutato "il client non interroga l'elenco dall'hook" $B "select controlla_invito('{}')"
hook() { "${P[@]}" -c "set role supabase_auth_admin; select controlla_invito('$1') #>> '{error,message}'"; }
uguale "registrazione rifiutata senza invito" "$(hook '{"user":{"email":"b@x.it"}}')" non_invitato
uguale "registrazione rifiutata senza email" "$(hook '{"user":{}}')" non_invitato
srv "insert into inviti (email) values ('b@x.it')" >/dev/null
uguale "registrazione ammessa con invito" "$(hook '{"user":{"email":" B@x.it"}}')" ''
"${P[@]}" -c 'update impostazioni set richieste=max_richieste_giorno-100, giorno=(now() at time zone $$Europe/Rome$$)::date'
uguale "agli amici non tocca la parte riservata" "$(srv "select prenota_uso('$B',1)")" limite_globale
uguale "il proprietario la può usare" "$(srv "select prenota_uso('$A',1)")" ok
srv "select correggi_uso('$A',-1,'{}')" >/dev/null; "${P[@]}" -c 'update impostazioni set richieste=0'
uguale "uso entro il limite" "$(srv "select prenota_uso('$A',7000)")" ok
uguale "uso oltre le 2 ore" "$(srv "select prenota_uso('$A',201)")" limite_giorno
srv "select correggi_uso('$A',-7000,'{}')" >/dev/null
uguale "rimborso" "$(srv "select secondi from uso_giornaliero where utente='$A'")" 0
"${P[@]}" -c 'update impostazioni set max_richieste_minuto_utente=1000' 
# 60 richieste in parallelo su un modello con limite 10: ne passano esattamente 10
"${P[@]}" -c "select pg_sleep(case when extract(second from now())>45 then 61-extract(second from now()) else 0 end)" >/dev/null
seq 60 | xargs -P 20 -I{} "${P[@]}" -c "set role service_role; select prenota_modello('[{\"id\":\"m\",\"fornitore\":\"f\",\"minuto\":10,\"giorno\":100}]',jsonb_build_object())" > "$D/esiti"
uguale "limite per minuto esatto in concorrenza" "$(grep -c '^m$' "$D/esiti")" 10
seq 60 | xargs -P 20 -I{} "${P[@]}" -c "set role service_role; select prenota_uso('$B',300)" > "$D/esiti2"
uguale "2 ore esatte in concorrenza" "$(grep -c '^ok$' "$D/esiti2")" 24
pre() { srv "select coalesce(prenota_modello('$1','$2'),'nessuno')"; }
P1='{"id":"p","fornitore":"x","minuto":10,"giorno":100}'; Q1='{"id":"q","fornitore":"y","minuto":10,"giorno":100}'
uguale "sceglie il primo candidato" "$(pre "[$P1,$Q1]" '{}')" p
uguale "modello in pausa: passa al secondo" "$(pre "[$P1,$Q1]" '{"p":600}')" q
uguale "una pausa breve non accorcia la lunga" "$(pre "[$P1]" '{"p":0}')" nessuno
uguale "fornitore bloccato: fermi tutti i suoi modelli" "$(pre '[{"id":"nuovo","fornitore":"y","minuto":10,"giorno":100}]' '{"fornitore:y":600}')" nessuno
# Apprendimento
E='[{"argomento":"codice","ia":"X","voto":0.8,"peso":1}]'
uguale "la chat riceve uso e classifica insieme" "$(srv "select inizia_chat('$A',1,'codice','[]') - 'consenso'")" '{"esito": "ok", "classifica": []}'
uguale "chi non può usare le AI non insegna nulla" "$(srv "select inizia_chat('00000000-0000-0000-0000-0000000000ff',1,'codice','$E')->>'esito'; select count(*) from esiti_ia")" $'non_invitato\n0'
srv "select inizia_chat('$A',1,'codice','$E')" >/dev/null
uguale "un esito vale per l'argomento e nel totale" "$("${P[@]}" -c "select string_agg(argomento||round(somma::numeric,2)||'/'||round(peso::numeric,2),' ' order by argomento) from esiti_ia")" '*0.80/1.00 codice0.80/1.00'
seq 40 | xargs -P 20 -I{} "${P[@]}" -c "set role service_role; select registra_esiti('$E')" >/dev/null
uguale "40 esiti insieme si contano tutti" "$("${P[@]}" -c "select volte||' '||round(peso) from esiti_ia where argomento='codice'")" '41 41'
"${P[@]}" -c "update esiti_ia set aggiornato_il=now()-interval '60 days'"
uguale "dopo 60 giorni le prove valgono metà" "$(srv "select round((leggi_classifica('codice')->1->>'peso')::numeric,1)")" 20.5
srv "select registra_esiti('[{\"argomento\":\"codice\",\"ia\":\"X\",\"voto\":9,\"peso\":1},{\"argomento\":\"codice\",\"ia\":\"X\",\"voto\":1,\"peso\":99}]')" >/dev/null
uguale "voti e pesi fuori scala si ignorano" "$("${P[@]}" -c "select volte from esiti_ia where argomento='codice'")" 41
srv "select registra_esiti('[{\"argomento\":\"ricerca\",\"ia\":\"X\",\"voto\":1,\"peso\":1},{\"argomento\":\"salute\",\"ia\":\"X\",\"voto\":1,\"peso\":1}]')" >/dev/null
uguale "si leggono argomento, web e totale" "$(srv "select string_agg(r->>'argomento',' ' order by r->>'argomento') from jsonb_array_elements(leggi_classifica('codice')) r")" '* codice ricerca'
G=$(printf 'g%.0s' $(seq 43)); J='[{"id":"giud","fornitore":"zz","minuto":1000,"giorno":3}]'
seq 10 | xargs -P 10 -I{} "${P[@]}" -c "set role service_role; select coalesce(prenota_giudizio('$G','$J'),'no')" > "$D/esiti4"
uguale "una risposta si giudica una volta sola, anche in concorrenza" "$(grep -c giud "$D/esiti4")" 1
rifiutato "il client non legge gli esiti" $A "select * from esiti_ia"
rifiutato "il client non registra esiti" $A "select registra_esiti('$E')"
rifiutato "il client non legge la classifica" $A "select leggi_classifica(null)"
rifiutato "il client non prenota giudizi" $A "select prenota_giudizio('$G','$J')"
rifiutato "il client non usa inizia_chat" $A "select inizia_chat('$A',1,'codice','[]')"
# Abilità dalle altre app
EL='[{"id":"piante","manifesto":"m1"},{"id":"cucina","manifesto":"m1"}]'
pross() { srv "select prossima_abilita('$1','$2',$3)"; }
uguale "si controlla un'abilità per volta" "$(pross $A "$EL" null; pross $A "$EL" null; pross $A "$EL" null)" $'{"id": "cucina", "voci": 0, "vista": "", "restano": 1}\n{"id": "piante", "voci": 0, "vista": "", "restano": 0}\n{}'
srv "select salva_abilita('{\"id\":\"piante\",\"nome\":\"Piante\",\"per_tutti\":false,\"con_nomi\":true,\"istruzioni\":\"Usa le schede.\",\"quando\":[\"botanic*\",\"orto\"],\"firma\":\"m1:c1\",\"voci\":[{\"titolo\":\"Rosa canina\",\"nomi\":[\"rosa canina\",\"rosa selvatica\"],\"testo\":\"Fiori rosa, bacche rosse.\"},{\"titolo\":\"Salvia\",\"nomi\":[\"salvia\"],\"testo\":\"Foglie aromatiche.\"},{\"titolo\":\"Avviso\",\"nomi\":[],\"testo\":\"Non mangiare piante sconosciute.\",\"sempre\":true}]}')" >/dev/null
abil() { srv "select coalesce(string_agg(v->>'titolo',',' order by o),'-') from jsonb_array_elements(leggi_abilita('$1','$2')) a, jsonb_array_elements(a->'voci') with ordinality v(v,o)"; }
uguale "la parola attiva l'abilità e arrivano le voci giuste" "$(abil $A 'Nel mio orto le foglie aromatiche cosa sono?')" 'Avviso,Salvia'
uguale "il prefisso con asterisco vale" "$(abil $A 'domanda di BOTANICA generale')" 'Avviso'
uguale "basta il nome di una scheda, anche un sinonimo" "$(abil $A 'com’è la Rosa Selvatica?')" 'Avviso,Rosa canina'
uguale "una parola dentro un'altra non attiva" "$(abil $A 'il portone è rotto, ortografia corretta')" '-'
uguale "apici e simboli non rompono la ricerca" "$(abil $A "orto ''; drop table abilita; -- | & ! ( :*")" 'Avviso'
uguale "un invitato non riceve ciò che è del proprietario" "$(abil $B 'il mio orto')" '-'
uguale "la chat porta le abilità in una sola richiesta" "$(srv "select inizia_chat('$A',1,'natura','[]','orto')->'abilita'->0->>'nome'")" Piante
srv "select trattieni_abilita('piante','Piante','m2:c2','scende da 3 a 1 voci')" >/dev/null
uguale "versione fermata: resta quella di prima" "$(abil $A 'il mio orto'; "${P[@]}" -c "select firma||' '||vista||' '||motivo from abilita where id='piante'")" $'Avviso\nm1:c1 m2:c2 scende da 3 a 1 voci'
uguale "il proprietario può forzare un controllo" "$(pross $A "$EL" "'piante'")" '{"id": "piante", "voci": 3, "vista": "m2:c2", "restano": 0}'
"${P[@]}" -c "update abilita set controllata_il=now()-interval '2 minutes'"
uguale "un manifesto cambiato si ricontrolla subito" "$(srv "select prossima_abilita('$A','[{\"id\":\"piante\",\"manifesto\":\"m3\"},{\"id\":\"cucina\",\"manifesto\":\"m1\"}]',null)->>'id'")" cucina
uguale "tolta dal registro sparisce con le sue voci" "$(pross $A '[{"id":"cucina","manifesto":"m1"}]' null >/dev/null; "${P[@]}" -c 'select count(*) from abilita_voci')" 0
rifiutato "il client non legge le abilità" $A "select * from abilita_voci"
rifiutato "il client non salva abilità" $A "select salva_abilita('{}')"
rifiutato "il client non chiede abilità altrui" $A "select leggi_abilita('$A','orto')"
uguale "chi non è invitato non fa partire controlli" "$(pross 00000000-0000-0000-0000-0000000000ff "$EL" null)" '{}'
# Ricerca sul web
W='[{"id":"web-groq","fornitore":"groq","minuto":1000,"giorno":1000}]'; I=$(printf 'x' | sha256sum | cut -d' ' -f1)
web() { srv "select prenota_ricerca('$1',$2,$3,'$W','{}')"; }
"${P[@]}" -c "update uso_giornaliero set ricerche=0"
uguale "ricerca prenotata" "$(web $B null true)" '{"id": "web-groq"}'
uguale "il secondo motore non conta due volte" "$(web $B null false; "${P[@]}" -c "select ricerche from uso_giornaliero where utente='$B'")" $'{"id": "web-groq"}\n1'
seq 30 | xargs -P 15 -I{} "${P[@]}" -c "set role service_role; select prenota_ricerca('$B',null,true,'$W',jsonb_build_object())" > "$D/esiti3"
uguale "10 ricerche al giorno per un invitato, anche in concorrenza" "$(grep -c web-groq "$D/esiti3")" 9
uguale "finite le ricerche lo dice" "$(web $B null true)" '{"limite": true}'
"${P[@]}" -c "update uso_giornaliero set ricerche=39 where utente='$A'"
uguale "il proprietario arriva a 40" "$(web $A null true)$(web $A null true)" '{"id": "web-groq"}{"limite": true}'
srv "select salva_ricerca('$I','{\"testo\":\"ciao\"}')" >/dev/null
uguale "ricerca uguale riusata, anche a limite raggiunto" "$(web $B "'$I'" true)" '{"risposta": {"testo": "ciao"}}'
"${P[@]}" -c "update ricerche_recenti set creata_il=now()-interval '4 hours'"
uguale "dopo 3 ore non si riusa" "$(web $B "'$I'" true)" '{"limite": true}'
srv "select salva_ricerca('$(printf 'y' | sha256sum | cut -d' ' -f1)','{}')" >/dev/null
uguale "le vecchie si cancellano" "$("${P[@]}" -c 'select count(*) from ricerche_recenti')" 1
rifiutato "il client non legge le ricerche recenti" $B "select * from ricerche_recenti"
rifiutato "il client non prenota ricerche" $B "select prenota_ricerca('$B',null,true,'$W','{}')"
rifiutato "il client non scrive ricerche" $B "select salva_ricerca('$I','{}')"
"${P[@]}" -c "delete from inviti where email='b@x.it'"
uguale "tolto l'invito niente ricerche" "$(web $B null false)" '{"limite": true}'
"${P[@]}" -c 'update impostazioni set max_richieste_giorno=richieste'
# Modelli 3D da foto: una prenotazione per lavoro.
K=$(printf 'k%.0s' {1..48}); F1=$(printf 'f%.0s' {1..43}); F2=$(printf 'g%.0s' {1..43})
scu() { srv "select prenota_scultura('$A','$1','$2',30,'{\"id\":\"hf-officina\",\"fornitore\":\"huggingface\",\"minuto\":${3:-50},\"giorno\":${4:-50}}')"; }
usati() { "${P[@]}" -c "select secondi from uso_giornaliero where utente='$A' and giorno=(now() at time zone 'Europe/Rome')::date"; }
"${P[@]}" -c "update impostazioni set max_richieste_minuto_utente=1000,max_richieste_giorno=100000"
"${P[@]}" -c "update uso_giornaliero set secondi=0 where utente='$A'"
seq 20 | xargs -P 20 -I{} "${P[@]}" -c "set role service_role; select prenota_scultura('$A','$K','$F1',30,'{\"id\":\"hf-officina\",\"fornitore\":\"huggingface\",\"minuto\":50,\"giorno\":50}')" > "$D/sculture"
segna() { srv "select segna_scultura('$A','$K','$1',30)" >/dev/null; }
uguale "venti avvii insieme: una prenotazione e un solo mittente" "$(grep -c nuovo "$D/sculture") $(grep -c attendi "$D/sculture") $(usati)" "1 19 30"
uguale "stesso codice, altra foto" "$(scu "$K" "$F2") $(usati)" "diverso 30"
uguale "motore al limite: niente consumo" "$(scu "${K/k/j}" "$F1" 50 0) $(usati)" "esaurito 30"
segna ignoto; uguale "spedizione incerta: prima si aspetta" "$(scu "$K" "$F1")" attendi
"${P[@]}" -c "update sculture set libero_dal=now()-interval '1 second'"
seq 20 | xargs -P 20 -I{} "${P[@]}" -c "set role service_role; select prenota_scultura('$A','$K','$F1',30,'{\"id\":\"hf-officina\",\"fornitore\":\"huggingface\",\"minuto\":50,\"giorno\":50}')" > "$D/sculture"
uguale "poi riprova uno solo, senza un altro consumo" "$(grep -c riprova "$D/sculture") $(grep -c attendi "$D/sculture") $(usati)" "1 19 30"
segna avviato; uguale "accettato: nessuno rispedisce" "$(scu "$K" "$F1")" gia
segna ignoto; segna rifiutato; uguale "accettato resta accettato, niente rimborso" "$(scu "$K" "$F1") $(usati)" "gia 30"
"${P[@]}" -c "update sculture set stato='invio'"; segna rifiutato; segna rifiutato
uguale "rifiutato due volte, rimborsato una" "$(usati)" 0
scu "$K" "$F1" >/dev/null; "${P[@]}" -c "update sculture set creato_il=now()-interval '61 minutes'"
uguale "dopo un'ora il lavoro è nuovo" "$(scu "$K" "$F2")" nuovo
"${P[@]}" -c "update sculture set creato_il=now()-interval '61 minutes'"; srv "select inizia_chat('00000000-0000-0000-0000-000000000001',1,'cultura','[]')" >/dev/null
uguale "scaduto, sparisce anche con la chat di un altro" "$("${P[@]}" -c 'select count(*) from sculture')" 0
rifiutato "il client non legge i lavori 3D" $A "select * from sculture"
rifiutato "il client non prenota lavori 3D" $A "select prenota_scultura('$A','$K','$F1',30,'{}')"
rifiutato "il client non segna lavori 3D" $A "select segna_scultura('$A','$K','rifiutato',30)"
uguale "un codice scritto male non entra" "$( (srv "select prenota_scultura('$A','corto','$F1',1,'{\"id\":\"hf-officina\",\"fornitore\":\"huggingface\",\"minuto\":90,\"giorno\":90}')" 2>&1 || true) | grep -c 'violates check')" 1
# Chiavi per altri programmi. A è proprietario, B no.
impronte() { "${P[@]}" -c "select string_agg(proname||' '||md5(prosrc)||' '||prosecdef||' '||coalesce(proacl::text,'-')||' '||coalesce(proconfig::text,'-'),',' order by proname) from pg_proc where proname in ('correggi_uso','prenota_scultura','segna_scultura','metti_in_pausa','prenota_modello','prenota_ricerca','prenota_uso','inizia_chat')"; }
PRIMA=$(impronte)
"${P[@]}" -f server/supabase/migrations/0011_chiavi_api.sql
# La 0013 cambia un numero solo, con gli stessi permessi, e torna indietro.
funzione() { "${P[@]}" -c "select md5(prosrc)||proacl::text||prosecdef||proconfig::text from pg_proc where proname='prenota_ricerca'"; }
COM_ERA=$(funzione)
"${P[@]}" -f server/supabase/migrations/0013_tetti_ricerca.sql; "${P[@]}" -f server/supabase/ritorno/0013.sql; uguale "il ritorno della 0013 rimette la funzione identica" "$(funzione)" "$COM_ERA"
"${P[@]}" -f server/supabase/migrations/0013_tetti_ricerca.sql
"${P[@]}" -c "delete from inviti where email='b@x.it'; insert into inviti values ('b@x.it',false); insert into uso_giornaliero (utente,giorno,ricerche) values ('$A',(now() at time zone 'Europe/Rome')::date,61),('$B',(now() at time zone 'Europe/Rome')::date,9) on conflict (utente,giorno) do update set ricerche=excluded.ricerche"
uguale "con la 0013 il proprietario arriva a 62" "$(web $A null true)$(web $A null true)" '{"id": "web-groq"}{"limite": true}'
uguale "e un invitato resta a 10" "$(web $B null true)$(web $B null true)" '{"id": "web-groq"}{"limite": true}'
rifiutato "il client non prenota ricerche nemmeno dopo la 0013" $B "select prenota_ricerca('$B',null,true,'$W','{}')"
"${P[@]}" -c "delete from inviti where email='b@x.it'; update uso_giornaliero set ricerche=0"
"${P[@]}" -f server/supabase/migrations/0016_revoca.sql
rifiutato "K2 riservato al servizio" $A "select prenota_modello('[]','{}','$A','[]')"
# L'approvazione di una proposta: legata al primo controllo, mai spostata, leggibile solo da chi l'ha ricevuta.
MA=$(utente $A "insert into messaggi (conversazione,ruolo,testo) values ('$C','assistant','proposta') returning id"); MU=$(utente $A "insert into messaggi (conversazione,ruolo,testo) values ('$C','user','domanda') returning id")
lega() { srv "select approvazione_di('$1',$2,'$3','io/a',$4)"; }
uguale "proposta mai controllata" "$(lega $A $MA f1 null)" '{"esito": "nuova"}'
uguale "messaggio di un altro, dell'utente o inesistente: assente" "$(lega $B $MA f1 "'{}'")$(lega $A $MU f1 "'{}'")$(lega $A 999999 f1 "'{}'")" '{"esito": "assente"}{"esito": "assente"}{"esito": "assente"}'
for x in $(seq 12); do lega $A $MA f1 "'{\"id\": $x}'" > "$D/lega$x" & done; wait
uguale "dodici controlli insieme: un legame solo, uguale per tutti" "$(cat "$D"/lega* | sort -u | wc -l) $("${P[@]}" -c "select count(*) from approvazioni")" "1 1"
uguale "un'altra repo non prende il suo posto" "$(lega $A $MA f1 "'{\"id\": 99}'")" "$(cat "$D/lega1")"
uguale "altre modifiche o un altro nome non sono la stessa proposta" "$(lega $A $MA f2 "'{}'")" '{"esito": "diversa"}'
uguale "A sa di quale repo era, B no" "$(utente $A 'select repo from approvazioni')|$(utente $B 'select repo from approvazioni')" "io/a|"
rifiutato "l'app non legge a che cosa è legata" $A "select dati from approvazioni"; rifiutato "l'app non scrive approvazioni" $A "insert into approvazioni (messaggio,utente,impronta,repo,dati) values ($MA,'$A','x','io/a','{}')"; rifiutato "l'app non le cambia" $A "update approvazioni set repo='io/b'"; rifiutato "l'app non chiama la funzione" $A "select approvazione_di('$A',$MA,'f1','io/a',null)"
 "${P[@]}" -f server/supabase/migrations/0014_approvazione.sql
k4() { srv "select apri_lavoro('$A',gen_random_uuid(),$MA,'$1')"; }
uguale "K4 rifiuta impronta diversa" "$(k4 f2)" proposta
rifiutato "K4 solo servizio" $A "select apri_lavoro('$A',gen_random_uuid(),$MA,'f1')"
uguale "K4 un proprietario divenuto ospite non apre un turno" "$("${P[@]}" -c "begin; update inviti set proprietario=false where email='a@x.it'; select apri_lavoro('$A',gen_random_uuid(),$MA,'f1'); rollback")" riservato
uguale "K4 accetta la proposta corrente" "$(srv "begin; select apri_lavoro('$A',gen_random_uuid(),$MA,'f1'); rollback")" ok
utente $A "delete from messaggi where id in ($MA,$MU)" >/dev/null; uguale "cancellato il messaggio l'approvazione sparisce" "$("${P[@]}" -c 'select count(*) from approvazioni')|$(lega $A $MA f1 null)" '0|{"esito": "assente"}'
uguale "K4 nega dopo cancellazione" "$(k4 f1)" proposta
"${P[@]}" -f server/supabase/ritorno/0014.sql
# La seconda tappa di una ripresa si usa una volta sola, e solo dal tentativo di adesso.
rip() { srv "select riprendi_scultura('$A','$K','$1')"; }; suo() { echo "${1#*:}"; }; scade() { "${P[@]}" -c "update sculture set libero_dal=now()-interval '1 second' where utente='$A'"; }
segnaT() { srv "select segna_scultura('$A','$K','$1',30,'$2')" >/dev/null; }; statoS() { "${P[@]}" -c "select stato from sculture where utente='$A'"; }
"${P[@]}" -c "delete from sculture where utente='$A'" -c "update uso_giornaliero set secondi=0 where utente='$A'"
N=$(scu "$K" "$F1"); uguale "un lavoro nuovo porta il suo tentativo, e non si riprende" "${N%%:*} $(rip "$(suo "$N")")" "nuovo f"
segnaT ignoto "$(suo "$N")"; scade; R1=$(scu "$K" "$F1"); uguale "la ripresa ha un tentativo diverso; quello di prima non vale" "${R1%%:*} $([ "$R1" != "$N" ] && echo altro) $(rip "$(suo "$N")")" "riprova altro f"
seq 20 | xargs -P 20 -I{} "${P[@]}" -c "set role service_role; select riprendi_scultura('$A','$K','$(suo "$R1")')" > "$D/riprese"
uguale "venti tappe uguali insieme: spedisce una sola" "$(grep -cx t "$D/riprese") $(grep -cx f "$D/riprese")" "1 19"
segnaT ignoto "$(suo "$R1")"; scade; R2=$(scu "$K" "$F1"); uguale "la tappa di prima non consuma la ripresa di dopo" "$(rip "$(suo "$R1")") $(rip "$(suo "$R2")")" "f t"
segnaT rifiutato "$(suo "$R1")"; segnaT avviato "$(suo "$R1")"; uguale "un esito tardivo del tentativo di prima non tocca nulla" "$(statoS) $(usati)" "invio 30"
scade; R3=$(scu "$K" "$F1"); scade; uguale "scaduta non vale più" "$(rip "$(suo "$R3")")" f
R4=$(scu "$K" "$F1"); segnaT avviato "$(suo "$R4")"; uguale "accettato: niente da riprendere" "$(rip "$(suo "$R4")") $(scu "$K" "$F1")" "f gia"
"${P[@]}" -c "update sculture set stato='ignoto' where utente='$A'"; scade; R5=$(scu "$K" "$F1"); segnaT rifiutato "$(suo "$R5")"; segnaT rifiutato "$(suo "$R5")"; uguale "rifiutato: un solo rimborso, e la tappa non entra nella prenotazione nuova" "$(usati) $(N=$(scu "$K" "$F1"); echo "${N%%:*}") $(rip "$(suo "$R5")")" "0 nuovo f"
rifiutato "il client non riprende lavori 3D" $A "select riprendi_scultura('$A','$K',gen_random_uuid())"; rifiutato "il client non segna esiti con un tentativo" $A "select segna_scultura('$A','$K','rifiutato',30,gen_random_uuid())"; "${P[@]}" -c "delete from sculture where utente='$A'"
"${P[@]}" -f server/supabase/migrations/0015_ricordi.sql
rifiutato "K3 firma riservata al servizio" $A "select apri_chiave(gen_random_uuid(),'x',1,1,'cultura',2)"
# Una copia per i confronti che girano in Node: il modello in memoria contro PostgreSQL, e la rotta vera con più sessioni insieme.
"${P[@]}" -c "create database confronto template postgres"
PROVA_PG="$D:$PORTA:confronto" PATH="$BIN:$PATH" npx vitest run tests/conformita.test.ts tests/due-sessioni.test.ts --no-file-parallelism
n=$((n+1))
I1=$(printf 'a%.0s' {1..64}); I2=$(printf 'b%.0s' {1..64})
# I turni di prima sono finiti: nessun server sta più lavorando.
ferma() { "${P[@]}" -c "update turni_api set chiuso=true, finito=true"; }
iniziato() { local t; t=$(cat /proc/sys/kernel/random/uuid); srv "select apri_chiave('$t','$1',100000,30,'cultura')" >/dev/null; echo $t; }
"${P[@]}" -c "update impostazioni set max_richieste_giorno=100000" -c "update piani set secondi_giorno=1000000"
crea() { srv "select crea_chiave('$1','$2','$3','abcd',$4,${5:-false})"; }
uguale "solo il proprietario crea chiavi" "$(crea $A Strata $I1 true) $(crea $B Altro $I2 false)" "ok riservato"
uguale "una seconda chiave, senza ricordi" "$(crea $A Comandi $I2 false)" ok
QUANTI=$("${P[@]}" -c "select count(*) from ricordi where utente='$A'")
uguale "i ricordi escono solo con la chiave che li ha" "$(srv "select jsonb_array_length(apri_chiave(gen_random_uuid(),'$I1',100,1,'cultura')->'ricordi')") $(srv "select jsonb_typeof(apri_chiave(gen_random_uuid(),'$I2',100,1,'cultura')->'ricordi')")" "$QUANTI null"
uguale "una chiave sconosciuta non apre" "$(srv "select apri_chiave(gen_random_uuid(),repeat('c',64),100,1,'cultura') is null") $(srv "select chiave_esiste(repeat('c',64))")" "t f"
uguale "l'elenco non contiene impronte" "$(srv "select elenca_chiavi('$A')::text" | grep -c aaaaaaaa || true)" 0
"${P[@]}" -c "update chiavi_api set usate=0" -c "delete from uso_api"
for x in $(seq 12); do srv "select apri_chiave(gen_random_uuid(),'$([ $((x % 2)) = 0 ] && echo $I1 || echo $I2)',7,1,'cultura')->>'utente'" >/dev/null & done; wait
uguale "il tetto vale per tutte le chiavi insieme, anche in contemporanea" "$("${P[@]}" -c "select sum(k.usate)||' '||max(a.usate) from chiavi_api k, uso_api a") $(srv "select apri_chiave(gen_random_uuid(),'$I1',7,1,'cultura')->>'limite'")" "7 7 true"
# API40-2: annullare e ricreare una chiave non restituisce richieste.
I3=$(printf 'd%.0s' {1..64})
V2=$("${P[@]}" -c "select id from chiavi_api where impronta='$I2'"); ferma; srv "select annulla_chiave('$A','$V2')" >/dev/null; crea $A Nuova $I3 false >/dev/null
uguale "chiave annullata e ricreata: il conto resta pieno" "$(srv "select apri_chiave(gen_random_uuid(),'$I3',7,1,'cultura')->>'limite'") $(srv "select elenca_chiavi('$A')->>'oggi'") $("${P[@]}" -c "select count(*) from chiavi_api where impronta='$I2'")" "true 7 0"
for x in $(seq 10); do { J=$(printf "%064x" $x); crea $A "g$x" $J false >/dev/null; srv "select apri_chiave(gen_random_uuid(),'$J',7,1,'cultura')->>'utente'"; V=$("${P[@]}" -c "select id from chiavi_api where impronta='$J'"); [ -z "$V" ] || srv "select annulla_chiave('$A','$V')" >/dev/null; } >"$D"/giro.$x & done; wait
uguale "nemmeno creando e annullando chiavi in contemporanea" "$(cat "$D"/giro.* | grep -c . || true) $("${P[@]}" -c "select usate from uso_api")" "0 7"; rm -f "$D"/giro.*
"${P[@]}" -c "delete from uso_api"; for x in $(seq 60); do srv "select apri_chiave(gen_random_uuid(),'$I3',60,1,'cultura')->>'utente'"; done | sort | uniq -c | awk '{print $1}' >"$D"/sessanta
uguale "la sessantunesima resta fuori" "$(cat "$D"/sessanta) $(srv "select apri_chiave(gen_random_uuid(),'$I3',60,1,'cultura')->>'limite'")" "60 true"; rm -f "$D"/sessanta
ferma; srv "select annulla_chiave('$A',(elenca_chiavi('$A')->'chiavi'->-1->>'id')::uuid)" >/dev/null; crea $A Comandi $I2 false >/dev/null
# Chi aspetta il proprio turno mentre la chiave viene annullata non entra. Il blocco è quello delle funzioni.
"${P[@]}" -c "delete from uso_api"
{ "${P[@]}" -c "begin" -c "select pg_advisory_xact_lock(hashtextextended('$A',11))" -c "select pg_sleep(1.5)" -c "delete from chiavi_api where impronta='$I2'" -c "commit" >/dev/null; } & sleep 0.5
uguale "annullata mentre aspetta: non entra e non conta" "$(srv "select apri_chiave(gen_random_uuid(),'$I2',7,1,'cultura') is null") $("${P[@]}" -c "select count(*) from uso_api")" "t 0"; wait; crea $A Comandi $I2 false >/dev/null
{ "${P[@]}" -c "begin" -c "select pg_advisory_xact_lock(hashtextextended('$A',11))" -c "select pg_sleep(1.5)" -c "update inviti set proprietario=false where email='a@x.it'" -c "commit" >/dev/null; } & sleep 0.5
uguale "perde il ruolo mentre aspetta: non entra" "$(srv "select apri_chiave(gen_random_uuid(),'$I2',7,1,'cultura') is null")" t; wait; "${P[@]}" -c "update inviti set proprietario=true where email='a@x.it'"
# API40-5: il giorno è quello di Roma anche con il database in UTC. Si prova con database in fusi lontani.
"${P[@]}" -c "delete from uso_api"; srv "select apri_chiave(gen_random_uuid(),'$I1',7,1,'cultura')" >/dev/null
uguale "il giorno è quello di Roma, non del database" "$("${P[@]}" -c "set timezone='Pacific/Kiritimati'" -c "select bool_and(giorno=(now() at time zone 'Europe/Rome')::date) from chiavi_api" -c "select giorno=(now() at time zone 'Europe/Rome')::date from uso_api" | tail -2 | tr '\n' ' ')" "t t "
for z in UTC Pacific/Kiritimati Pacific/Pago_Pago; do "${P[@]}" -c "set timezone='$z'" -c "insert into chiavi_api(utente,nome,impronta,coda) values ('$A','z',repeat('e',64),'abcd')" -c "select giorno=(now() at time zone 'Europe/Rome')::date from chiavi_api where nome='z'" -c "delete from chiavi_api where nome='z'" | grep -c '^t$'; done >"$D"/zone
uguale "una chiave nuova nasce con il giorno di Roma" "$(tr '\n' ' ' <"$D"/zone)" "1 1 1 "; rm -f "$D"/zone
"${P[@]}" -c "update uso_api set usate=7"; uguale "un minuto prima di mezzanotte il conto è pieno" "$(srv "select apri_chiave(gen_random_uuid(),'$I1',7,1,'cultura')->>'limite'")" true
"${P[@]}" -c "update chiavi_api set giorno=giorno-1" -c "update uso_api set giorno=giorno-1"
uguale "a mezzanotte l'elenco riparte da zero" "$(srv "select (elenca_chiavi('$A')->>'oggi')||' '||(elenca_chiavi('$A')->'chiavi'->0->>'oggi')")" "0 0"
uguale "a mezzanotte si riparte" "$(srv "select apri_chiave(gen_random_uuid(),'$I1',7,1,'cultura')->>'utente'")" $A
for q in "select * from chiavi_api" "select * from uso_api" "select apri_chiave(gen_random_uuid(),'$I1',7,1,'cultura')" "select chiave_esiste('$I1')" "select crea_chiave('$A','x','$I1','abcd',true,true)" "select elenca_chiavi('$A')" "select annulla_chiave('$A',gen_random_uuid())" "select * from turni_api" "select * from eliminazioni_account" "select * from turni_rinunciati" "select turno_rinunciato('$A')" "select prenota_uso('$A',1,'$A')" "select apri_lavoro('$A','$A')" "select inizia_chat('$A',1,'x','[]',null,'$A')" "select apri_chiave('$A','$I1',7,1,'x')" "select prenota_modello_chiave('$A','[]','{}')" "select prenota_ricerca_chiave('$A',true,'[]','{}')" "select chiudi_api('$A','{}',true)" "select fine_turno('$A')" "select turno_vivo('$A')" "select stato_turni('$A',null)" "select prepara_eliminazione('$A','$A')" "select rinuncia_eliminazione('$A')" "select restituisci_uso('$A',-1,'{}','2026-01-01')" "select pause_in_ordine('{}')" "select correggi_uso('$A',-1,'{}')" "select segna_scultura('$A','x','rifiutato',1,'$A')"; do rifiutato "il client non può: ${q:0:30}" $A "$q"; done
K1=$("${P[@]}" -c "select id from chiavi_api where impronta='$I1'")
UNO='[{"id":"prova-chiave","fornitore":"x","minuto":5,"giorno":5}]'
NESSUN=00000000-0000-0000-0000-0000000000ee; T1=$(iniziato $I1)
uguale "a ogni AI si rilegge la chiave: turno buono prenota, sconosciuto no" "$(srv "select prenota_modello_chiave('$T1','$UNO','{}')") $(srv "select prenota_modello_chiave('$NESSUN','$UNO','{}')") $("${P[@]}" -c "select richieste_giorno from uso_modelli where modello='prova-chiave'")" "prova-chiave annullata 1"
uguale "lo stesso turno non si apre due volte, e il secondo tentativo non conta" "$( (srv "select apri_chiave('$T1','$I1',100000,30,'cultura')" 2>&1 || true) | grep -c 'duplicate key') $("${P[@]}" -c "select count(*) from turni_api where id='$T1'")" "1 1"
# API40C-1 e 3: il web è un permesso della chiave, e chiave e ruolo si rileggono a ogni motore.
W=$(printf 'f%.0s' {1..64}); DUE='[{"id":"motore-uno","fornitore":"cercatore","minuto":50,"giorno":50}]'; crea $A Conweb $W false true >/dev/null; "${P[@]}" -c "update uso_giornaliero set ricerche=0"; TW=$(iniziato $W)
rc() { srv "select prenota_ricerca_chiave('$1',true,'$DUE','{}')"; }; chiudi() { srv "select chiudi_api('$1','{}',$2)"; }; fine() { srv "select fine_turno('$1')" >/dev/null; }
uguale "cerca solo il turno di una chiave con il web" "$(rc $TW) $(rc $T1) $(rc $NESSUN)" '{"id": "motore-uno"} {"annullata": true} {"annullata": true}'
uguale "il web risulta nell'elenco e all'apertura" "$(srv "select apri_chiave(gen_random_uuid(),'$W',1000,1,'cultura')->>'web'") $(srv "select apri_chiave(gen_random_uuid(),'$I1',1000,1,'cultura')->>'web'") $(srv "select x->>'web' from jsonb_array_elements(elenca_chiavi('$A')->'chiavi') x where x->>'nome'='Conweb'")" "true false true"
"${P[@]}" -c "update inviti set proprietario=false where email='a@x.it'"
uguale "tolto il ruolo non cerca, non chiede e non consegna" "$(rc $TW) $(srv "select prenota_modello_chiave('$TW','$UNO','{}')") $(chiudi $TW true)" '{"annullata": true} annullata f'
"${P[@]}" -c "update inviti set proprietario=true where email='a@x.it'"
# API40C-2: una chiusura scrive le pause, controlla la chiave e restituisce i secondi se non si consegna.
OGGI="utente='$A' and giorno=(now() at time zone 'Europe/Rome')::date"; T2=$(iniziato $W); T3=$(iniziato $W); "${P[@]}" -c "update uso_giornaliero set secondi=100 where $OGGI"
sec() { "${P[@]}" -c "select secondi from uso_giornaliero where $OGGI"; }
uguale "si consegna: i secondi restano e la pausa è scritta" "$(srv "select chiudi_api('$T2','{\"fornitore:prova\":600}',true)") $(sec) $("${P[@]}" -c "select pausa_fino>now() from uso_modelli where modello='fornitore:prova'")" "t 100 t"
uguale "non riuscita: i secondi tornano, e una volta sola" "$(chiudi $T3 false) $(sec) $(chiudi $T3 false) $(chiudi $T3 true) $(fine $T3)$(sec)" "f 70 f f 70"
uguale "chiusa una volta non riapre: né AI né consegna" "$(srv "select prenota_modello_chiave('$T2','$UNO','{}')") $(chiudi $T2 true) $(sec)" "annullata f 70"
T3=$(iniziato $W); "${P[@]}" -c "update uso_giornaliero set secondi=100 where $OGGI"; for x in 1 2 3 4; do fine $T3 & done; wait; uguale "finita senza chiuderla, quattro volte insieme: i secondi tornano una volta" "$(sec) $(chiudi $T3 true)" "70 f"
uguale "un turno sconosciuto: niente da consegnare, e la rinuncia resta scritta" "$(chiudi $NESSUN true)$(fine $NESSUN) $(sec) $(srv "select apri_chiave('$NESSUN','$W',100000,30,'cultura')->>'esito'") $(srv "select prenota_uso('$A',30,'$NESSUN')") $(sec)" "f 70 rinunciato rinunciato 70"
# API40D-5: la restituzione va alla prenotazione, in qualunque giorno si chiuda.
IERI="(now() at time zone 'Europe/Rome')::date-1"; gg() { "${P[@]}" -c "select coalesce((select secondi from uso_giornaliero where utente='$A' and giorno=$IERI),-1)||' '||coalesce((select secondi from uso_giornaliero where $OGGI),-1)"; }
ieri() { "${P[@]}" -c "update turni_api set giorno=$IERI where id='$1'" -c "delete from uso_giornaliero where utente='$A'" -c "insert into uso_giornaliero (utente,giorno,secondi) values ('$A',$IERI,30)"; }
T4=$(iniziato $W); ieri $T4; chiudi $T4 false >/dev/null; uguale "chiusa dopo mezzanotte senza consumi oggi: torna ieri, oggi non nasce" "$(gg)" "0 -1"
T5=$(iniziato $W); ieri $T5; "${P[@]}" -c "insert into uso_giornaliero (utente,giorno,secondi) values ('$A',(now() at time zone 'Europe/Rome')::date,100)"; for x in 1 2 3; do chiudi $T5 false >/dev/null & done; wait
uguale "con consumi oggi, e chiusa tre volte insieme: torna ieri una volta, oggi non cambia" "$(gg)" "0 100"
ru() { srv "select restituisci_uso('$A',$1,'{}',$2)" >/dev/null; }; TOD="(now() at time zone 'Europe/Rome')::date"
ru -30 "$TOD"; uguale "chat e voce: con il giorno giusto" "$(gg)" "0 70"
ru 25 "$IERI"; uguale "voce più lunga della stima dopo mezzanotte: si segna ieri" "$(gg)" "25 70"
"${P[@]}" -c "delete from uso_giornaliero where utente='$A'"; ru -30 "$TOD"; A1=$(gg); ru 40 "$TOD"; uguale "senza una riga: una restituzione non la crea, un consumo in più sì" "$A1 / $(gg)" "-1 -1 / -1 40"
"${P[@]}" -c "delete from uso_giornaliero where utente='$A'" -c "insert into uso_giornaliero (utente,giorno,secondi) values ('$A',$IERI,30),('$A',$TOD,70)" -c "insert into sculture (utente,codice,impronta,creato_il,tentativo) values ('$A','codice-di-ieri-abcdefghij',repeat('a',64),now()-interval '1 day','00000000-0000-4000-8000-000000000001')"; srv "select segna_scultura('$A','codice-di-ieri-abcdefghij','rifiutato',30,'00000000-0000-4000-8000-000000000001')" >/dev/null; uguale "anche un modello 3D rifiutato dopo mezzanotte" "$(gg)" "0 70"
# API40D-1 e 2, API40E-3: chiesto = nessun nuovo sì. Confermato = ogni server ha detto di aver finito. L'orologio non conferma mai.
an() { srv "select annulla_chiave('$A','$1')"; }; idk() { "${P[@]}" -c "select id from chiavi_api where impronta='$1'"; }; stel() { srv "select x->>'stato' from jsonb_array_elements(elenca_chiavi('$A')->'chiavi') x where x->>'nome'='Conweb'"; }
ID=$(idk $W); ferma; T6=$(iniziato $W); srv "select prenota_modello_chiave('$T6','$UNO','{}')" >/dev/null; T7=$(iniziato $W); T8=$(iniziato $W)
uguale "con un invio autorizzato si aspetta, e l'elenco lo dice" "$(an $ID) $(stel)" "attesa attesa"
uguale "da subito nessun nuovo sì" "$(srv "select apri_chiave(gen_random_uuid(),'$W',100,1,'cultura') is null") $(srv "select chiave_esiste('$W')") $(srv "select prenota_modello_chiave('$T6','$UNO','{}')") $(rc $T6) $(chiudi $T6 true)" 't f annullata {"annullata": true} f'
uguale "si aspettano anche le altre domande" "$(an $ID)" attesa
for q in "10 minutes 1 second" "3 days" "400 days"; do "${P[@]}" -c "update turni_api set visto_il=now()-interval '$q' where not finito"; echo "$(an $ID)"; done >"$D"/mute; uguale "un orologio avanti di minuti o di mesi: muta, mai confermata" "$(tr '\n' ' ' <"$D"/mute)" "muta muta muta "; rm -f "$D"/mute
"${P[@]}" -c "update turni_api set visto_il=now()+interval '3 days' where not finito"; uguale "un orologio indietro: attesa" "$(an $ID)" attesa
fine $T7; uguale "ne manca una: ancora attesa" "$(an $ID)" attesa; fine $T8; uguale "finite tutte: confermata subito, e resta confermata" "$(an $ID) $(an $ID) $("${P[@]}" -c "select count(*) from chiavi_api where impronta='$W'")" "confermata confermata 0"
crea $A Conweb $W false true >/dev/null; ID=$(idk $W); T8=$(iniziato $W); chiudi $T8 true >/dev/null
uguale "dopo il sì alla consegna si aspetta che il server dica di aver finito" "$(an $ID) $(fine $T8)$(an $ID)" "attesa confermata"
uguale "senza chiave è un errore, non una conferma" "$( (srv "select annulla_chiave('$A',null)" 2>&1 || true) | grep -c 'manca la chiave')" 1
# Chi aspetta mentre la chiave viene annullata: né ricerca, né AI, né consegna.
crea $A Conweb $W false true >/dev/null; T9=$(iniziato $W); "${P[@]}" -c "update uso_giornaliero set secondi=70 where $OGGI"
{ "${P[@]}" -c "begin" -c "select pg_advisory_xact_lock(hashtextextended('$A',11))" -c "select pg_sleep(1.5)" -c "update chiavi_api set annullata_il=now() where impronta='$W'" -c "commit" >/dev/null; } & sleep 0.5
rc $T9 >"$D"/r1 & srv "select prenota_modello_chiave('$T9','$UNO','{\"fornitore:altra\":600}')" >"$D"/r2 & wait
chiudi $T9 true >"$D"/r3
uguale "annullata mentre aspettano: nessuna ricerca, nessuna AI, nessuna consegna, secondi restituiti" "$(cat "$D"/r1 "$D"/r2 "$D"/r3 | tr '\n' ' ')$(sec) $("${P[@]}" -c "select count(*) from uso_modelli where modello='fornitore:altra'")" '{"annullata": true} annullata f 40 1'
ferma; an $(idk $W) >/dev/null
# Le abilità si chiedono insieme: ognuno ne riceve una diversa, e alla fine non ne resta nessuna.
EL='[{"id":"ab-uno","manifesto":"m"},{"id":"ab-due","manifesto":"m"},{"id":"ab-tre","manifesto":"m"},{"id":"ab-quattro","manifesto":"m"},{"id":"ab-cinque","manifesto":"m"}]'
pa() { srv "select v->>'id' from prossima_abilita('$A','$EL',null) v"; }; { pa; for x in 1 2 3 4; do pa & done; wait; } | sort >"$D"/ab; while X=$(pa); [ -n "$X" ]; do echo "$X" >>"$D"/ab; done
uguale "abilità chieste insieme: tutte e cinque, ognuna una volta" "$(grep -c . "$D"/ab) $(grep . "$D"/ab | sort -u | wc -l)" "5 5"; rm -f "$D"/ab; "${P[@]}" -c "delete from abilita"
# API40H: GitHub, 3D, giudizi, abilità e inviti aprono un turno che non consuma uso. Chi elimina lo aspetta.
LAV=00000000-0000-0000-0000-0000000000f1; PR=$(sec); uguale "un lavoro aperto non consuma uso e tiene in attesa l'eliminazione; finito, no" "$(srv "select apri_lavoro('$A','$LAV')") $(srv "select stato_turni('$A',null)") $(fine $LAV)$(srv "select stato_turni('$A',null)") $(( $(sec) - PR ))" "ok attesa confermata 0"
# [Codex] Prova del monitor con turno vero, senza traffico verso i fornitori.
"${P[@]}" -f server/supabase/migrations/0018_monitor.sql
rifiutato "misure solo del server" $A "select * from misure_oggi()"
rifiutato "nessuna lettura diretta delle misure" $A "select * from misure_ai"
rifiutato "nessuna scrittura dal client" $A "select registra_misure(gen_random_uuid(),'[]')"
TM=$(cat /proc/sys/kernel/random/uuid)
uguale "apertura per monitor" "$(srv "select apri_lavoro('$A','$TM')")" ok
srv "select fine_turno('$TM')" >/dev/null
for i in 1 2; do
  srv "select registra_misure('$TM','[{\"modello\":\"groq-qwen\",\"osservato\":\"2026-12-30T12:00:00Z\",\"richieste\":30,\"stato\":429,\"ms\":100,\"motivo\":1},{\"modello\":\"groq-qwen\",\"osservato\":\"2026-12-30T11:00:00Z\",\"richieste\":31,\"stato\":200,\"ms\":200,\"motivo\":0,\"uscita\":75}]')" >/dev/null
done
uguale "due invii, niente doppioni" "$(srv 'select invii,errori,limiti,otp,durata,uscita,richieste from misure_oggi()')" '2|1|1|1|300|75|30'
"${P[@]}" -f server/supabase/ritorno/0018.sql
uguale "lo stesso lavoro non si apre due volte; uno rinunciato mai" "$( (srv "select apri_lavoro('$A','$LAV')" 2>&1 || true) | grep -c 'duplicate key') $(srv "select apri_lavoro('$A','$NESSUN')") $(srv "select apri_lavoro('$NESSUN',gen_random_uuid())")" "1 rinunciato non_invitato"
uguale "un permesso cambiato dopo l'eliminazione non si scrive: la persona non c'è più" "$( (srv "select cambia_consenso('$NESSUN',array['web'],array[]::text[],1)" 2>&1 || true) | grep -c 'foreign key') $("${P[@]}" -c "select count(*) from consensi where utente='$NESSUN'")" "1 0"
for x in $(seq 40); do L=$(cat /proc/sys/kernel/random/uuid); srv "select apri_lavoro('$A','$L')" >/dev/null & srv "select fine_turno('$L')" >/dev/null & [ $((x % 8)) = 0 ] && wait; done; wait
uguale "aperture e rinunce insieme, quaranta volte: nessun lavoro resta aperto" "$(srv "select stato_turni('$A',null)")" confermata
# API40E-1: eliminazione dell'account. Tre tentativi, chi crea chiavi e chi apre turni, tutti insieme.
pe() { srv "select prepara_eliminazione('$A','$1')"; }; E1=00000000-0000-0000-0000-0000000000e1; E2=00000000-0000-0000-0000-0000000000e2; "${P[@]}" -c "create table copia as select * from chiavi_api where utente='$A'"
crea $A Conweb $W false true >/dev/null; T10=$(iniziato $W); uguale "con una domanda in corso si aspetta e non resta alcun impedimento" "$(pe $E1) $("${P[@]}" -c "select count(*) from eliminazioni_account") $(srv "select chiave_esiste('$W')")" "attesa 0 f"; fine $T10
uguale "finita: via libera, e chiavi e turni nuovi sono impediti" "$(pe $E1) $(crea $A Nuova $(printf '5%.0s' {1..64}) false) $("${P[@]}" -c "select count(*) from chiavi_api where utente='$A' and annullata_il is null")" "confermata eliminazione 0"
uguale "via libera dato: nemmeno un lavoro senza uso comincia" "$(srv "select apri_lavoro('$A',gen_random_uuid())") $("${P[@]}" -c "select count(*) from turni_api where utente='$A' and not finito")" "eliminazione 0"
uguale "un secondo tentativo che rinuncia non libera il primo" "$(pe $E2) $(srv "select rinuncia_eliminazione('$E2')")$(crea $A Nuova $(printf '5%.0s' {1..64}) false) $(srv "select rinuncia_eliminazione('$E1')")$(crea $A Nuova $(printf '5%.0s' {1..64}) false)" "confermata eliminazione ok"
for giro in 1 2 3 4 5 6; do
  "${P[@]}" -c "delete from eliminazioni_account" -c "delete from chiavi_api where utente='$A'"; crea $A z $(printf '6%.0s' {1..64}) false >/dev/null
  for x in $(seq 12); do case $((x % 3)) in 0) crea $A "c$x" $(printf "%064x" $((giro * 100 + x))) false;; 1) srv "select apri_chiave(gen_random_uuid(),'$(printf '6%.0s' {1..64})',100000,1,'cultura')->>'esito'";; 2) pe $(printf '00000000-0000-0000-0001-%012d' $x);; esac >>"$D"/gara 2>&1 & done; wait
  "${P[@]}" -c "select case when exists (select 1 from eliminazioni_account) and exists (select 1 from chiavi_api where utente='$A' and annullata_il is null) then 'MALE' when exists (select 1 from eliminazioni_account) and exists (select 1 from turni_api where utente='$A' and not finito) then 'MALE' else 'bene' end"; ferma
done >"$D"/gare; uguale "sei gare fra chi elimina, chi crea e chi apre: mai via libera con una chiave attiva o una domanda in corso" "$(sort -u "$D"/gare) $(grep -c ERROR "$D"/gara || true)" "bene 0"; rm -f "$D"/gare "$D"/gara
"${P[@]}" -c "delete from eliminazioni_account" -c "delete from chiavi_api where utente='$A'" -c "insert into chiavi_api select * from copia" -c "update chiavi_api set annullata_il=null" -c "drop table copia"
crea $A Conweb $W false true >/dev/null
for x in $(seq 60); do TT[$x]=$(iniziato $W); done; "${P[@]}" -c "update uso_giornaliero set secondi=0 where $OGGI"
for x in $(seq 60); do case $((x % 6)) in 0) rc ${TT[$x]};; 1) srv "select chiudi_api('${TT[$x]}','{\"motore-uno\":0,\"z$x\":1,\"a$x\":1}',$([ $((x % 12)) = 1 ] && echo true || echo false))";; 2) srv "select prenota_modello_chiave('${TT[$x]}','$UNO','{\"motore-uno\":0,\"a$((x - 1))\":1}')";; 3) srv "select prenota_ricerca('$A',null,true,'$DUE','{\"prova-chiave\":0,\"motore-uno\":0}')";; 4) srv "select correggi_uso('$A',-1,'{\"motore-uno\":0,\"prova-chiave\":0}')";; 5) srv "select fine_turno('${TT[$x]}')";; esac >/dev/null 2>>"$D"/stalli & done; wait
uguale "sessanta richieste insieme, chat compresa: nessuno stallo" "$(grep -c . "$D"/stalli || true)" 0; rm -f "$D"/stalli "$D"/r1 "$D"/r2 "$D"/r3
ferma; an $(idk $W) >/dev/null
srv "select annulla_chiave('$B','$K1')" >/dev/null; uguale "B non annulla le chiavi di A" "$(srv "select chiave_esiste('$I1')")" t
ferma; srv "select annulla_chiave('$A','$K1')" >/dev/null; uguale "annullata smette subito" "$(srv "select apri_chiave(gen_random_uuid(),'$I1',7,1,'cultura') is null")" t
for x in 1 2 3 4; do crea $A "k$x" $(printf "$x%.0s" {1..64}) false >/dev/null; done
uguale "al massimo cinque" "$(crea $A sesta $(printf '9%.0s' {1..64}) false)" troppe
"${P[@]}" -c "update inviti set proprietario=false where email='a@x.it'"
uguale "chi non è più proprietario non entra" "$(srv "select apri_chiave(gen_random_uuid(),'$I2',7,1,'cultura') is null")" t
"${P[@]}" -c "update inviti set proprietario=true where email='a@x.it'"
"${P[@]}" -c 'update impostazioni set max_richieste_giorno=richieste'
uguale "tetto globale" "$(srv "select prenota_uso('$A',1)")" limite_globale
"${P[@]}" -c 'update impostazioni set attivo=false'
uguale "interruttore generale" "$(srv "select prenota_uso('$A',1)")" spento
"${P[@]}" -c "delete from auth.users where id='$A'"
uguale "eliminando l'account spariscono i messaggi" "$("${P[@]}" -c 'select count(*) from messaggi')" 0
uguale "eliminando l'account sparisce la memoria" "$("${P[@]}" -c 'select count(*) from ricordi')" 0
uguale "eliminando l'account spariscono i lavori 3D" "$("${P[@]}" -c 'select count(*) from sculture')" 0
uguale "eliminando l'account spariscono le chiavi" "$("${P[@]}" -c 'select (select count(*) from chiavi_api)+(select count(*) from uso_api)+(select count(*) from turni_api)+(select count(*) from eliminazioni_account)')" 0
# Andata e ritorno delle ultime tre migrazioni, con dati dentro: nulla di ciò che c'era si perde.
"${P[@]}" -c "insert into auth.users values ('$A','a@x.it')" -c "insert into conversazioni (utente,titolo) values ('$A','resta')" -c "insert into messaggi (conversazione,utente,ruolo,testo,prova) select id,'$A','assistant','resta','o.x.y' from conversazioni where titolo='resta'" 2>/dev/null || "${P[@]}" -c "insert into messaggi (conversazione,ruolo,testo,prova) select id,'assistant','resta','o.x.y' from conversazioni where titolo='resta'"
"${P[@]}" -c "insert into ricordi (utente,testo) values ('$A','resta il ricordo')"; crea $A Prova $I1 false >/dev/null
"${P[@]}" -f server/supabase/ritorno/0016.sql
"${P[@]}" -f server/supabase/ritorno/0013.sql
"${P[@]}" -f server/supabase/ritorno/0015.sql
"${P[@]}" -f server/supabase/ritorno/0011.sql
uguale "il ritorno rimette identiche le funzioni della 0001 e della 0008, con gli stessi permessi" "$(impronte)" "$PRIMA"
uguale "il ritorno della 0011 toglie solo chiavi e conto" "$("${P[@]}" -c "select count(*) from information_schema.tables where table_name in ('chiavi_api','uso_api','turni_api','turni_rinunciati','eliminazioni_account','approvazioni')") $("${P[@]}" -c "select count(*) from pg_proc where proname ~ 'approvazione|chiav|_api$|turn[oi]|pause_in|restituisci|eliminazione' or proargnames @> array['p_turno']") $("${P[@]}" -c "select count(*) from ricordi where testo='resta il ricordo'") $("${P[@]}" -c "select count(*) from messaggi where testo='resta'")" "0 0 1 1"
"${P[@]}" -f server/supabase/migrations/0011_chiavi_api.sql; uguale "e si può rifare, senza chiavi" "$(srv "select elenca_chiavi('$A')->'chiavi'")" "[]"; "${P[@]}" -f server/supabase/ritorno/0011.sql; "${P[@]}" -c "delete from ricordi where testo='resta il ricordo'"
"${P[@]}" -f server/supabase/ritorno/0010.sql
"${P[@]}" -f server/supabase/ritorno/0007-0009.sql 2>/dev/null; "${P[@]}" -f server/supabase/ritorno/0007-0009.sql 2>/dev/null
uguale "tornando indietro i messaggi restano" "$("${P[@]}" -c "select count(*) from messaggi where testo='resta'") $("${P[@]}" -c "select count(*) from information_schema.columns where table_schema='public' and column_name='prova'") $("${P[@]}" -c "select count(*) from pg_proc where proname ~ 'scultur|consenso'") $("${P[@]}" -c "select count(*) from pg_proc where proname='inizia_chat' and prosrc ~ 'consenso|scultur'")" "1 0 0 0"
# Il rilascio come si farà davvero: copia, poi le tre migrazioni in una sola transazione, poi la verifica.
"${P[@]}" -c "insert into ricordi (utente,testo) values ('$A','resta anche questo')"
"${P[@]}" -f server/supabase/rilascio/copia.sql
uguale "la copia non si legge dall'app" "$(utente $A 'select count(*) from riserva.messaggi' | grep -c 'permission denied')" 1
tre() { cat server/supabase/migrations/000[789]_*.sql; }
{ tre; echo "select 1/0;"; } | "${P[@]}" -1 >/dev/null 2>&1 && exit 1
uguale "se una fallisce non resta nulla a metà" "$("${P[@]}" -c "select count(*) from information_schema.tables where table_name in ('consensi','sculture')") $("${P[@]}" -c "select count(*) from information_schema.columns where column_name='prova'")" "0 0"
tre | "${P[@]}" -1 >/dev/null
uguale "la verifica dopo il rilascio è tutta vera" "$("${P[@]}" -f server/supabase/rilascio/verifica.sql | grep -c '|t$') $("${P[@]}" -f server/supabase/rilascio/verifica.sql | grep -vc '|t$')" "7 0"
uguale "chi non ha ancora scelto non ha dato nulla nemmeno dopo il rilascio" "$("${P[@]}" -c "$SRV select leggi_consenso('$B')")" "{}"
"${P[@]}" -c "drop schema riserva cascade" 2>/dev/null
# Il rilascio della PR 44: copia, 0010 e 0011 in una sola transazione, verifica, ritorno.
"${P[@]}" -c "insert into auth.users values ('$B','b@x.it') on conflict do nothing" -c "insert into conversazioni (utente,titolo) values ('$B','di B'),('$A','altra')" -c "insert into messaggi (conversazione,utente,ruolo,testo) select id,utente,'user','ciao '||titolo from conversazioni" -c "insert into ricordi (utente,testo) select '$A','r'||n from generate_series(1,500-(select count(*) from ricordi where utente='$A')) n" -c "insert into inviti values ('z@x.it',false) on conflict do nothing" -c "insert into consensi (utente,permessi,versione) values ('$B','{web}',2) on conflict (utente) do update set permessi='{web}'"
R=server/supabase/rilascio
tutto() { cat $R/copia-0011.sql server/supabase/migrations/001[01]_*.sql; }
vuoto() { "${P[@]}" -c "select (select count(*) from information_schema.tables where table_name in ('chiavi_api','approvazioni','turni_api') or table_schema='riserva_0011')+(select count(*) from pg_proc where proname='cambia_consenso' and pronargs=5)"; }
{ tutto; echo "select 1/0;"; } | "${P[@]}" -1 >/dev/null 2>&1 && exit 1
uguale "se la 0011 fallisce non resta nulla, nemmeno la copia e la 0010" "$(vuoto)" 0
for q in "delete from messaggi where id=(select max(id) from messaggi)" "update ricordi set testo='x' where id=(select max(id) from ricordi)" "update consensi set permessi='{}'"; do
  { tutto; echo "$q;"; cat $R/controllo-0011.sql; } | "${P[@]}" -1 >/dev/null 2>&1 && exit 1
  uguale "se un dato cambia durante le migrazioni si annulla tutto (${q%% *})" "$(vuoto)" 0
done
# Mentre si copia e si migra nessuno scrive: una revoca aspetta, poi resta valida.
{ tutto; echo "select pg_sleep(2);"; cat $R/controllo-0011.sql; } | "${P[@]}" -1 >/dev/null & sleep 1
"${P[@]}" -c "delete from inviti where email='z@x.it'" -c "update consensi set permessi='{}' where utente='$B'"; wait $!
uguale "una revoca arrivata durante la migrazione aspetta e poi vale" "$("${P[@]}" -c "select (select count(*) from riserva_0011.inviti where email='z@x.it') || ' ' || (select count(*) from inviti where email='z@x.it') || ' ' || (select permessi::text from consensi where utente='$B')")" "1 0 {}"
uguale "nemmeno la seconda copia si legge dall'app" "$(utente $A 'select count(*) from riserva_0011.messaggi' | grep -c 'permission denied')" 1
V() { "${P[@]}" -f server/supabase/rilascio/verifica-0011.sql; }
uguale "la verifica della 0011 è tutta vera" "$(V | grep -c '|t$') $(V | grep -vc '|t$')" "5 0"
"${P[@]}" -c "grant execute on function public.fine_turno to authenticated" -c "grant insert on public.turni_api to authenticated"
uguale "e si accorge di un permesso di troppo" "$(V | grep -c '|f$')" 2
"${P[@]}" -c "revoke execute on function public.fine_turno from authenticated" -c "revoke insert on public.turni_api from authenticated"
# La copia serve solo se si sa tornare indietro: dati persi, rovinati e nati dopo, con le migrazioni e dopo il loro ritorno.
impronta() { "${P[@]}" -c "select md5(string_agg(x, ',' order by x)) from (select 'm'||to_jsonb(m)::text x from messaggi m where testo<>'dopo' union all select 'c'||to_jsonb(c)::text from conversazioni c union all select 'r'||to_jsonb(r)::text from ricordi r union all select 'p'||to_jsonb(p)::text from profili p) y"; }
GIUSTA=$(impronta); uguale "la prova ha dati di ogni tipo" "$("${P[@]}" -c "select (select count(*)>0 from messaggi) and (select count(*)>1 from conversazioni) and (select count(*)>500-1 from ricordi) and (select count(*)>0 from inviti) and (select count(*)>1 from profili) and (select count(*)>0 from consensi)")" t
guasta() { "${P[@]}" -c "delete from conversazioni where titolo='resta'" -c "update conversazioni set titolo='rovinata'" -c "update ricordi set testo='rovinato' where id%2=0" -c "delete from ricordi where id%5=0" -c "update messaggi set testo='rovinato'" -c "delete from profili where id='$B'" >/dev/null
  "${P[@]}" -c "insert into messaggi (conversazione,utente,ruolo,testo) select id,utente,'user','dopo' from conversazioni limit 1" >/dev/null; }
for quando in "con la 0011" "dopo il ritorno"; do
  guasta; [ "$(impronta)" != "$GIUSTA" ] || exit 1
  "${P[@]}" -f server/supabase/rilascio/ripristino-0011.sql
  uguale "ripristino $quando: ogni riga identica, quelle nuove restano" "$(impronta) $("${P[@]}" -c "select count(*)>0 from messaggi where testo='dopo'")" "$GIUSTA t"
  "${P[@]}" -c "delete from messaggi where testo='dopo'"
  if [ "$quando" = "con la 0011" ]; then "${P[@]}" -f server/supabase/ritorno/0011.sql; "${P[@]}" -f server/supabase/ritorno/0010.sql; fi
done
uguale "il limite dei ricordi è tornato attivo e un messaggio nuovo non riusa un numero vecchio" "$( (utente $A "insert into ricordi (testo) values ('uno di troppo')" || true) | grep -c 'memoria piena') $("${P[@]}" -c "insert into messaggi (conversazione,utente,ruolo,testo) select id,utente,'user','nuovo' from conversazioni limit 1 returning id > (select max(id) from riserva_0011.messaggi)" -c "delete from messaggi where testo='nuovo'")" "1 t"
"${P[@]}" -c "delete from auth.users where id='$B'"; "${P[@]}" -f server/supabase/rilascio/ripristino-0011.sql
uguale "il ripristino non rimette inviti e permessi tolti" "$("${P[@]}" -c "select (select count(*) from riserva_0011.consensi where utente='$B' and permessi='{web}') || ' ' || (select count(*) from inviti where email='z@x.it') || ' ' || (select count(*) from consensi where 'web' = any (permessi) and utente='$B')")" "1 0 0"
uguale "un account eliminato dopo la copia non ricompare" "$("${P[@]}" -c "select (select count(*) from profili where id='$B')+(select count(*) from conversazioni where utente='$B')")" 0

"${P[@]}" -c "drop schema riserva_0011 cascade" 2>/dev/null
uguale "e si può rifare" "$("${P[@]}" -c "select count(*) from messaggi where testo='resta' and prova is null") $("${P[@]}" -c "select relrowsecurity from pg_class where relname='consensi'")" "1 t"
echo "$n controlli superati"
