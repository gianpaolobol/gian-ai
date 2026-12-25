# Istruzioni per gli agenti AI — gian-ai

<!-- inizio-protocollo-comune -->
## [Gian] Protocollo comune — gestito dalla sincronizzazione, non modificare

Questo repository fa parte della piattaforma di Gian Paolo Franceschini.

1. **Leggi prima `LINEE_GUIDA.md`** (nella radice): struttura, regole e protocollo validi per tutti i progetti. Poi questo file, comprese le deroghe `[Gian]`, poi `STATO.md`.
   Poi il **giro di controllo** (cap. 8 delle linee guida): leggi l'ultimo diario del registro e la mappa dei collegamenti, e riusa ciò che esiste già in altri repository.
2. **Firma tutto ciò che aggiungi:** `[Codex]`, `[Claude]`, `[Gemini]`, `[Copilot]`, `[Gian]`.
3. **Questo file si aggiunge, non si riscrive:** nuova sezione `## [Firma] Titolo — AAAA-MM-GG`; per superarne una scrivi una `Rettifica`.
4. **Aggiorna `STATO.md`** nella stessa pull request del lavoro.
5. **Deroghe** alle linee guida: solo Gian, in una sezione `## [Gian] Deroghe alle linee guida` di questo file.
<!-- fine-protocollo-comune -->

## [Claude] Regole del progetto — 2026-12-24

- Costo zero assoluto. Un modello si aggiunge solo in `src/server/modelli.ts`, con la fonte del limite gratuito. Mai aggirare `prenota_modello`, `prenota_uso` o `FORNITORI_GRATUITI_VERIFICATI`.
- Le chiavi stanno solo in `src/server/` e nelle rotte `+api.ts`; mai con prefisso `EXPO_PUBLIC_`. La prova `test:e2e` controlla che non finiscano nel client.
- Nei log solo id del modello e codice HTTP: mai testi, audio, email o chiavi.
- Campione e profilo vocale mai nel repository. La voce personale resta riservata al proprietario.
- Non aggiungere `src/app/+html.tsx`: con Expo 58 la pagina usciva senza script. Titolo e stile sono in `_layout.tsx`.
- Prima di una PR: `npm run typecheck && npm test && npm run test:sql && npm run test:e2e`.

## [Claude] Barriera dei costi e limiti di EAS Hosting — 2026-12-24

- Ogni richiesta a un fornitore passa dai controlli di `src/server/costi.ts`, anche voce e collaudo. Una risposta con segnale di costo si scarta.
- Ogni rotta può fare al massimo 10 richieste esterne (piano gratuito). Chi aggiunge una chiamata aggiorna il conto in `rispondi` e il test relativo.
- La funzione SQL `pausa_modello` si chiama ora `metti_in_pausa`.

## [Claude] Solo AI che rispondono — 2026-12-25

- Un modello entra nell'elenco solo dopo essere risultato `FUNZIONA` nel workflow `Prova fornitori`. Chi è `sospeso` in `FORNITORI` resta spento anche con chiave e verifica.
- La somma dei modelli OpenRouter non supera 20 richieste al minuto e 50 al giorno: il limite è del conto, non del modello.
- Le operazioni sulla cronologia passano da `src/lib/cronologia.ts`.
