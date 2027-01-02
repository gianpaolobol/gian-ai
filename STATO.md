# Stato — Gian AI

## Cos'è
Assistente personale per iOS, Android e web, scritto e a voce, che sceglie fra più modelli AI gratuiti e può passare a un altro fornitore.

## Fase
[Codex] 2 gennaio 2027. Chat, API e diagnosi indicano quando manca una risposta utilizzabile, senza attribuire la causa a una quota non verificata. Invariati i codici di errore, i tentativi e le pause.

`test interno` · [Codex] 2 gennaio 2027. Pubblicazione sospesa. Il [codice dopo la #113](https://github.com/gianpaolobol/gian-ai/commit/7d1ffd1637390af48913b1b8c368ca6ce8a7e80f) ha superato la [CI cumulativa](https://github.com/gianpaolobol/gian-ai/actions/runs/53223559285), inclusi 48 percorsi web, 277 controlli SQL e 21 prove di stress della chat. Restano da misurare qualità e tempi con fornitori reali su questa versione.

## Dove è pubblicata
[Web su invito](https://gian-ai.expo.app). Ultimo [rilascio web riuscito su GitHub](https://github.com/gianpaolobol/gian-ai/actions/runs/52425218420) il 29 dicembre 2026 con `a28d5dc`. Nessun rilascio sugli store documentato.

## Prossimi passi
1. Verificare le quote gratuite prima del [confronto alla cieca](tests/confronto/PROTOCOLLO.md) con `a28d5dc`. Tenere le 12 varianti simulate separate dalle 29 conversazioni originali.
2. Confrontare errori gravi, fonti, mediana e 95° percentile, distinguendo i guasti dei servizi. Contare le promozioni effettive del selettore sperimentale.
3. Verificare lo schema e il ritorno alla versione precedente prima di ogni migrazione. Ricontrollare i vincoli di [rilascio](docs/RILASCIO.md) e del [monitor](docs/MONITOR.md).
4. Provare su iPhone voce, dettatura in background e collegamento GitHub su una repo di prova. Restano da collaudare TestFlight e APK.
5. Ricontrollare la gratuità dei fornitori entro il 24 gennaio 2027 e aggiornare la verifica solo a condizioni confermate.

## Blocchi
- Gian decide eventuali migrazioni e pubblicazione. La `0013` porta il tetto giornaliero del proprietario da 40 a 62 ricerche, gli invitati restano a 10. Confermare `RICERCA_0013=applicata` solo dopo la verifica sul database. Le disponibilità dei motori possono essere inferiori.
- GitHub richiede la verifica della proprietà descritta in K1 prima del rilascio. Evitare trasferimenti e rinomine durante il lavoro. Motore 3D da foto spento in attesa dei prerequisiti Hugging Face e della decisione di Gian.

[Codex] 2 gennaio 2027. Nella sola CI Supabase uso le porte locali 25431 e 25432 dopo il conflitto Docker sulla 54322. Nessun cambio al database online.

## Componenti condivisi
- Usa da altri repository: profondità da foto di `piantalibera` (rete MoGe-2 convertita e procedimento). `MAPPA_COLLEGAMENTI.md` non è pubblica: va aggiornata da chi vi ha accesso.
- Offre agli altri: orchestratore a costo zero (`src/server/orchestratore.ts` con lo schema SQL), servizio vocale (`server/voce/`), sfera (`src/components/Sfera.tsx`), modelli 3D (`src/solido/`), DWG/DXF/SVG e ricalco (`src/vettori/`), mappe e percorsi (`src/mappe/`).

## Linee guida
Versione [1.1.0](LINEE_GUIDA.md).

## Registro aggiornamenti
- 2027-01-02 [Codex] Excel dichiara lo stile predefinito Normal per evitare avvisi nei lettori OOXML. Valori e formule invariati.
[Registro e note precedenti fino alla #113, conservati integralmente](STATO-fino-a-113.md).

- 2027-01-02 [Codex] Consolidato lo stato dopo #110–113. Aggiunti confronto cieco, controllo di luogo e data negli estratti, selezione sperimentale per qualità e tempi e supporto per condizioni meteo composte. I bollettini narrativi possono essere scartati. Nessuna pubblicazione.
- 2027-01-02 [Codex] Per le notizie di oggi escludo le homepage e gli indici più comuni, inclusi i file index di sezione (R2 con Dot), prima di selezionare le fonti. La data di pubblicazione non certifica il giorno dei fatti.
