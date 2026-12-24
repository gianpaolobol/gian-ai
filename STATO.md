# Stato — Gian AI

## Cos'è
Assistente personale per iOS, Android e web, scritto e a voce, che usa più modelli AI gratuiti con passaggio automatico dall'uno all'altro.

## Fase
`in sviluppo`

## Dove è pubblicata
Non pubblicata.

## Prossimi passi
1. Revisione indipendente della PR iniziale (Codex): accesso, RLS, contatori, blocco costi.
2. Attivazione di Supabase ed Expo secondo `docs/ATTIVAZIONE.md`, poi collaudo reale dei quattro fornitori.
3. Installazione della voce sul Gigabyte, profilo vocale e giudizio di Gian sulla somiglianza.
4. Prova su iPhone e build TestFlight/APK.
5. Risposte in tempo reale (streaming).

## Blocchi
- Progetto Supabase e verifica degli account gratuiti (Gian).
- Campione vocale e accesso al Gigabyte (Gian).
- Metrica delle ore: ora 30 secondi per messaggio scritto, durata reale per l'audio (approvazione di Gian).
- Repository ancora pubblico (Gian).

## Componenti condivisi
- Usa da altri repository: nessuno. `MAPPA_COLLEGAMENTI.md` non è pubblica, quindi il controllo sul riuso resta da fare.
- Offre agli altri: orchestratore a costo zero (`src/server/orchestratore.ts` con lo schema SQL), servizio vocale (`server/voce/`), sfera (`src/components/Sfera.tsx`).

## Linee guida
Segue la versione **1.1.0** (`LINEE_GUIDA.md`).

## Registro aggiornamenti
- 2026-12-24 [Codex] Passaggio di consegne: HANDOFF.md, docs/ARCHITECTURE.md, docs/VOICE.md.
- 2026-12-24 [Claude] Prima versione dell'app, dell'orchestratore, dello schema Supabase e del servizio vocale. Provata con fornitori simulati, non ancora con quelli reali.
- 2026-12-24 [Claude] Corretti i rilievi B1-B3 di ChatGPT: barriera unica dei costi, verifica con scadenza, nessuna anteprima, privacy della voce. Rispettato il limite di 10 richieste esterne di EAS Hosting. Collegati Expo e GitHub.
