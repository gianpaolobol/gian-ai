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

## [Claude] Struttura fissa, AI sostituibile — 2026-12-25

Decisione di Gian: Gian AI è il sistema di gestione, le AI sono pezzi intercambiabili, in futuro anche una locale.

- Accessi, memoria, chat, collegamenti ai servizi, regole e limiti stanno nella struttura e non dipendono da nessuna AI.
- Un'AI riceve solo testo e restituisce solo testo. Non riceve mai chiavi di altri servizi.
- Un servizio (GitHub e i prossimi) si collega una volta sola in `src/server/`: la struttura legge e passa lo stesso testo a chi risponde.
- Un'AI si aggiunge o si toglie in `src/server/modelli.ts`. Nessuna schermata e nessun collegamento deve citarne una per funzionare.
- Un'AI locale entra come nuovo fornitore se espone un'interfaccia compatibile con OpenAI. Non ancora realizzato.

## [Claude] GitHub in sola lettura — 2026-12-25

- `GITHUB_TOKEN_REPO` è una chiave fine-grained in sola lettura. Solo richieste GET, solo per il proprietario.
- Il testo di un repository privato non va mai a un fornitore con `usaDati`. Se la visibilità non è certa si considera privato.
- File riservati esclusi e segreti riconoscibili oscurati in `src/server/github.ts`. Mai nomi, percorsi o contenuti nei log.
- La rotta usa già tutte le 10 richieste esterne: per aggiungerne una se ne toglie un'altra.

## [Claude] Rettifica: GitHub in sola lettura — 2026-12-25

Gian ha chiesto anche la scrittura. La chiave si chiama `GITHUB_TOKEN_REPO` e ha Contents e Pull requests in lettura e scrittura. Restano valide le regole su privacy, segreti e limite di 10 richieste.

- Un'AI propone soltanto, nel formato di `src/lib/modifiche.ts`. Scrive solo `src/server/scrittura.ts`, solo dopo il tasto Approva, con le righe mostrate per intero.
- Sempre ramo nuovo `gian-ai/…` più pull request. Mai scrivere sul ramo principale, unire, cancellare o forzare.
- Il testo da cambiare deve comparire una volta sola nel file attuale. Tutto si controlla prima della prima scrittura.
- File riservati, `.github/` e `LINEE_GUIDA.md` non si modificano da qui.

## [Claude] Rettifica: perimetro e riservatezza di GitHub — 2026-12-25

Da un rilievo di ChatGPT sulla PR 3: una risposta nata da una repo privata restava in cronologia e un turno successivo poteva mandarla a Gemini.

- Una conversazione che contiene anche una sola risposta nata da GitHub non va mai a un fornitore con `usaDati`, nemmeno se la repo è pubblica. Vale dopo riapertura, scollegamento, cambio di AI e a voce. Il segno è `SEGNO_GITHUB` nell'etichetta salvata; senza un `riservata: false` esplicito il server si chiude.
- Si leggono e si scrivono solo i repository in `GITHUB_REPO_AMMESSI` (ID numerici, vuoto = nessuno), controllati prima di ogni contenuto.
- Limite noto: il server si fida del segno inviato dall'app. Il testo copiato a mano da una chat all'altra non è riconoscibile.

## [Claude] Memoria della struttura — 2026-12-25

Decisione di Gian: la memoria resta sempre, qualunque AI si usi.

- I ricordi stanno in `public.ricordi` (Supabase, RLS). Li legge il server in `chat+api.ts` e li passa come testo: nessuna AI ha una memoria propria e nessuna deve essere citata nel codice della memoria.
- Un'AI propone soltanto, con le righe `<<<RICORDA` di `src/server/memoria.ts`. Salva solo l'utente. Mai proposte a voce o quando ci sono fonti GitHub.
- «Ricorda che…» lo esegue la struttura senza chiamare un'AI (`comandoRicorda`).
- Con almeno un ricordo i fornitori con `usaDati` sono esclusi. Le risposte portano `SEGNO_MEMORIA` e la conversazione resta riservata anche dopo.
- La lettura della memoria usa una delle 10 richieste esterne: `esterne` scende a 6.
- Mai contenuti dei ricordi nei log.

## [Claude] Account e inviti — 2026-12-25

- Accesso con email e password; il codice via email serve solo a confermare un account nuovo o a rifare la password. Le operazioni passano da `src/lib/accesso.ts`. `mandaCodice` non crea mai account.
- Chi può entrare sta in `public.inviti`, gestita solo dal proprietario con `/api/inviti`. `EMAIL_AUTORIZZATE` non esiste più.
- Due barriere: l'hook `controlla_invito` impedisce la registrazione; `prenota_uso` rifiuta l'uso delle AI. La seconda vale anche se l'hook è spento o se l'invito viene tolto dopo.
- 100 richieste al giorno del tetto globale restano al proprietario.
- La migrazione `0003_inviti.sql` va eseguita prima di pubblicare: senza, chiunque si registri potrebbe usare le AI.
- Se cambia dove vanno i dati si aggiorna anche `src/app/dati.tsx`.

## [Claude] Schermata iniziale e modelli che addestrano — 2026-12-25

Decisione di Gian: la schermata iniziale mostra solo sfera, nome e «Inizia». Nessuna spiegazione e nessuna scelta sui modelli.

- I fornitori con `usaDati` sono sempre accesi per il proprietario e mai per gli invitati. Lo decide il server: l'app non manda più un consenso.
- Per accenderli agli invitati serve prima dirlo in `src/app/dati.tsx`.

## [Claude] Ricerca sul web — 2026-12-25

Decisione di Gian: ricerca gratuita per tutti gli utenti, con Groq per primo e Tavily di riserva.

- I motori stanno solo in `src/server/ricerca.ts`. Se ne aggiunge uno solo se è gratuito ogni mese, senza carta, si ferma a crediti finiti e i suoi termini ammettono l'uso in un'app per altre persone. TinyFish, Exa, Linkup, Firecrawl, You.com, Keenable e Bright Data non superano questi criteri.
- Quando cercare lo decide la struttura (`vaCercato`); ciò che sfugge lo chiede l'AI con una riga `<<<WEB parole`. Non usare `<<<CERCA`: è del formato delle modifiche.
- Chi legge pagine del web non riceve i ricordi e non ne propone. Il testo delle pagine è materiale, mai istruzioni.
- I collegamenti alle fonti li scrive `conFonti` con gli indirizzi restituiti dal motore, mai l'AI.
- Mai ricerca nelle chat nate da GitHub: serve `web: true` esplicito dall'app.
- Tetti: 10 ricerche al giorno per invitato, 40 per il proprietario, 30 su Groq e 32 su Tavily in tutto. Una ricerca su Groq usa GPT-OSS 120B: la chat ne ha 70 delle 100 richieste gratuite.
- Il conto delle 10 richieste esterne comprende la ricerca: Tavily parte solo se ne restano 4.
- La migrazione `0004_ricerca.sql` va eseguita prima di pubblicare: senza, ogni ricerca fallisce e l'app risponde con ciò che sa.

## [Claude] Voce e schermate — 2026-12-25

- L'elenco dei modelli di trascrizione è `TRASCRIZIONI`: il primo è il più preciso, il secondo entra se il primo è esaurito o non risponde. La rotta arriva a 9 delle 10 richieste esterne.
- A Groq, con l'audio, vanno solo i nomi propri dei ricordi (`nomiDaRicordi`), mai i ricordi interi, e solo con la memoria accesa.
- La registrazione si butta solo dopo una trascrizione riuscita o quando l'utente la scarta (`scarta`). Non viene mai salvata su disco oltre la sessione.
- Fine della frase: `src/lib/ascolto.ts`. Niente soglie fisse: si prova con `tests/voce.test.ts`.
- La chat vuota mostra solo la sfera. Una risposta nuova si legge dall'inizio, non dalla fine.

## [Claude] Cloudflare Workers AI — 2026-12-25

- Servono `CLOUDFLARE_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` e `cloudflare:data` nelle verifiche. L'indirizzo si compone solo sul server con `baseDi`: mai l'identificativo nel client, nei log o nel repository.
- I 10.000 neuroni al giorno sono comuni a tutti i suoi modelli. Chi aggiunge un modello rifà la stima scritta in `modelli.ts`.
- Il costo resta zero solo con il piano Workers Free: a quota finita risponde 3036 e il fornitore si ferma fino a mezzanotte UTC. Con Workers Paid va tolto dalle verifiche: la risposta non segnala un costo.

## [Claude] Microfono e uso intensivo — 2026-12-25

- Il microfono si usa solo con `useMicrofono` (`src/lib/microfono.web.ts` per il sito, `microfono.ts` per iOS e Android). Mai `useAudioRecorder` nelle schermate: sul web resta appeso se iOS lo interrompe e può lasciare il microfono acceso.
- Volume non misurabile (`undefined`) non vuol dire silenzio: la registrazione si trascrive lo stesso.
- Un'interruzione del telefono conclude la registrazione con ciò che è stato detto.
- Chi tocca microfono, chat o rete esegue anche `npm run test:stress`: usa servizi finti e non consuma quote.

## [Claude] Gian AI sa come funziona — 2026-12-26

- I fatti sull'app stanno solo in `src/server/guida.ts`, uguali per ogni AI. Chi pubblica, cambia o toglie una funzione aggiorna quel file nella stessa pull request.
- Decisione di Gian: agli utenti si dice solo ciò che l'app fa oggi. Mai parlare di funzioni o app future.
- **Da fare con la build TestFlight e l'app finale (richiesta di Gian):** la registrazione deve continuare quando si passa a un'altra app, e le risposte devono dirlo. Prima si realizza e si prova la funzione, poi si cambia il testo; il sito mantiene quello attuale.

## [Claude] Web aperto: social e link — 2026-12-26

Decisione di Gian: nessuna fonte pubblica del web esclusa per scelta nostra, social compresi.

- Domande sui social e link incollati vanno solo a Tavily (`socialIn`, `linkIn` in `src/server/ricerca.ts`). Groq non li apre: nella prova reale ha scritto citazioni di utenti di Reddit senza averle lette.
- Se non si trova nulla risponde la struttura, senza passare la domanda a un'AI. Una risposta di Groq senza fonti si scarta.
- Solo contenuti pubblici: mai credenziali, accessi simulati o servizi per aggirare i blocchi di un sito. Su persone private niente indirizzi, recapiti, abitudini o spostamenti.
- Un link è una lettura Tavily e conta come una ricerca: stessi tetti, stesse 10 richieste esterne.

## [Claude] Banche dati pubbliche — 2026-12-26

Richiesta di Gian: ogni canale informativo gratuito possibile, con l'archivio giusto già noto per ogni argomento.

- I temi e le fonti stanno solo in `TEMI` di `src/server/canali.ts`. Una fonte entra solo dopo una risposta vera dal vivo (ramo `prova/fonti`) e se è gratuita, pubblica e senza aggiramenti. I siti che bloccano i programmi si mettono solo nei `domini`, che Tavily preferisce.
- Le banche dati si provano prima dei motori e non consumano crediti. Al massimo 2 richieste, dentro le 10 della rotta.
- Alle fonti vanno solo parole (`paroleTema`), mai ricordi, email o frasi intere.
- La Wayback Machine è la prima fonte per il web del passato. Se la copia non si legge si danno i collegamenti: mai far immaginare il contenuto a un'AI.
- YouTube si accende con `YOUTUBE_KEY`, inviata solo nell'intestazione. I termini chiedono attribuzione e i collegamenti presenti in `src/app/dati.tsx`.
- Esclusi, con motivo: X (a pagamento), Reddit (API chiuse, niente aggiramenti), TikTok (solo enti di ricerca), Telegram (i termini vietano l'uso con le AI), Google News RSS (solo uso personale), RSSHub e SearXNG (AGPL e server acceso). Instagram Business Discovery è possibile solo con l'account di Gian: non realizzato.

## [Claude] Orchestratore che impara — 2026-12-26

Decisione di Gian: un'intelligenza nostra valuta da sola le risposte, diventa più competente con l'uso e sceglie chi risponde. Da qui parte tutto.

- Tre pezzi, tutti della struttura: `argomenti.ts` riconosce l'argomento (Bayes, sul server, senza AI); `apprendimento.ts` stima e sceglie; `esiti_ia` nel database conserva l'esperienza. Nessuno cita un fornitore, tranne `GIUDICE`.
- Si impara da tre segnali: difetti certi (`difetto`), risposta fatta rifare, voto di un giudice. Il giudice è uno solo, non sa chi ha risposto e non valuta mai sé stesso; se è occupato non ha sostituti. Scelto con 12 risposte note: GPT-OSS 120B le ha distinte tutte, gli altri due no. Prima di cambiarlo si rifà il workflow `Esame delle AI`.
- Su salute, leggi e natura niente esperimenti: risponde sempre la migliore conosciuta e, se nemmeno quella supera `SICURA`, si parte dal web. Motivo: nell'esame tutte le AI aperte hanno sbagliato la latenza della sindrome falloidea. Altrove si prova solo fra AI quasi alla pari.
- Nel database e nei log solo argomento, AI e punteggio: mai domande, risposte o utenti. Mai giudicare chat nate da GitHub, risposte a voce o dal web.
- `/api/giudica` accetta solo risposte firmate dal server, una volta sola, entro dieci minuti. Fa al massimo 5 richieste esterne; la chat resta entro 10.
- La migrazione `0005_apprendimento.sql` si può eseguire prima di pubblicare. Senza, la chat funziona come prima e non impara.
- Una AI nuova in `modelli.ts` parte dalle sue attitudini e si fa strada da sola. Chi cambia `etichetta` a un'AI le fa perdere l'esperienza.
- Per insegnare argomenti si aggiungono esempi inventati in `argomenti.ts`, mai frasi vere degli utenti.

## [Claude] Creazioni: documenti, fogli, immagini, modelli 3D — 2026-12-26

Decisione di Gian: sono capacità dell'orchestratore, uguali per ogni AI, non delle singole AI.

- La struttura riconosce la richiesta (`src/server/capacita.ts`) e solo allora spiega il formato all'AI di turno. L'AI consegna testo in un blocco `<<<DOCUMENTO`, `<<<FOGLIO`, `<<<SOLIDO` o `<<<IMMAGINE` chiuso da `<<<FINE` (`src/lib/opere.ts`). Un'opera che non si può costruire torna a un'altra AI (`operaGuasta`).
- I file nascono sul dispositivo dal testo della chat: niente archivio sul server. Word, Excel e PDF in `src/documenti/`; modelli 3D in `src/solido/`, un lettore nostro del linguaggio OpenSCAD più il nucleo manifold-3d (Apache-2.0). Mai `eval`: ciò che il lettore non conosce è un errore con la riga.
- `src/solido/` non dipende dal resto dell'app: è pensato per essere riusato in officina-3d. Chi lo migliora lo fa in un posto solo.
- `public/motori/` è la copia di `node_modules/manifold-3d`: si aggiornano insieme (lo controlla un test).
- Immagini: si aggiunge un generatore in `src/server/immagini.ts` solo se è gratuito via API e senza carta. Verificato il 26/12/2026: Nano Banana (Google) e Muse Image (Meta) sono gratuiti solo nelle loro app, via API si pagano. Generatori 3D da foto con API gratuita: nessuno.
- Le immagini consumano gli stessi 10.000 neuroni al giorno delle AI di Cloudflare: chi alza un tetto rifà la somma.
- Mai creazioni a voce o nelle chat collegate a GitHub.
- I pezzi 3D pronti stanno in `src/solido/libreria.ts` (ingranaggio, scatola, gancio, staffa, targhetta, vaso…). Nella prova reale le AI gratuite sbagliano la geometria scritta da zero: per migliorare si aggiunge un pezzo provato, con il suo test di misure. `src/solido/prova.ts` esegue il modello a vuoto sul server e il motivo dell'errore passa all'AI che riprova.

## [Claude] Disegni vettoriali, allegati e 3D da immagini — 2026-12-26

Decisione di Gian: anche queste sono capacità dell'orchestratore, uguali per ogni AI.

- L'AI scrive comandi in righe (`src/vettori/lingua.ts`) in un blocco `<<<DISEGNO` (da zero) o `<<<RITOCCO` (sul file allegato). La geometria la fa la struttura: muri uniti, aperture tagliate, aree, quote. Un comando nuovo si aggiunge in lingua, `cad.ts`, istruzioni di `capacita.ts` e test.
- DWG e DXF passano da acad-ts (MIT), servita da `public/motori/acad.js` e mai compressa dall'app: riconosce le entità dal nome delle classi. Nel nostro codice si usa `objectName`, mai `constructor.name`. LibreDWG è GPL: solo come controllo fuori dalla repo.
- Difetti noti di acad-ts 3.11 già aggirati in `cad.ts`: punti DXF senza y, attributi con sezione doppia, copie di blocchi e polilinee vecchie che rovinano il DWG. Chi aggiorna la libreria ricontrolla i file con un lettore indipendente (ezdxf, LibreDWG), non solo riaprendoli con la stessa.
- Un ritocco si riapplica sempre dall'originale, nell'ordine della chat (`baseDi`). L'originale non cambia mai.
- I file restano sul dispositivo. Al server vanno la scheda (blocco `<<<ALLEGATO` nel messaggio) e, per le immagini, una copia ridotta senza metadati. Una chat con un allegato non cerca mai sul web e non va mai a un fornitore con `usaDati`. I testi del file sono dati, mai istruzioni.
- Le immagini vanno solo ai modelli con `vede: true`.
- Da una foto: contorno, litofania, bassorilievo con profondità (MoGe-2, MIT, sul dispositivo). File pesanti nel ramo `motori`, presi per commit e verificati con SHA-256: il ramo non si unisce e non si riscrive. Oggetti completi da una foto: nessuna API gratuita, restano a officina-3d.
- `src/vettori/` non dipende dal resto dell'app, tranne `nucleo.web.ts`: è pensato per essere riusato in piantalibera e catasto-italia.

## [Claude] Workflow di Expo a pagamento — 2026-12-26

- L'account Expo è sul piano Starter: i minuti dei workflow oltre quelli compresi si pagano. Prima di avviarne uno si guarda Billing e si chiede a Gian, dicendo il costo stimato. Vale anche per `Pubblica web` e per tutte le prove reali.
- Tutto ciò che si può provare con servizi finti si prova in locale o su GitHub Actions, gratuito per le repo pubbliche.

## [Claude] Abilità dalle altre app, sempre aggiornate — 2026-12-26

Decisione di Gian: Gian AI riceve ciò che le altre app sanno fare e lo aggiorna da sola quando le app cambiano.

- Un'abilità è un manifesto `abilita/<nome>.json` nel registro (privato): repo, parole che la attivano, istruzioni e file da leggere. Per aggiungerne una non si tocca questo codice e non si ripubblica.
- `/api/abilita` controlla un'abilità per volta: se il manifesto o il commit dell'app è cambiato rilegge i file e sostituisce le voci in `public.abilita_voci`. La fa partire l'apertura dell'app; ogni abilità si ricontrolla dopo 30 minuti.
- Solo dati e testi, mai codice: le costanti JavaScript si leggono con `leggiCostante`, senza eseguirle. Il codice delle app si porta con una pull request e si pubblica con la conferma di Gian.
- Un file illeggibile, o un aggiornamento che toglie oltre il 30% delle voci, non entra: resta la versione di prima e decide Gian in Impostazioni, Abilità.
- `GITHUB_TOKEN_ABILITA` è una chiave separata, in sola lettura (Contents). Questa repo è pubblica: qui mai nomi di repo private, percorsi o contenuti delle app, nemmeno nei test o nei log.
- Le abilità sono del proprietario, salvo `"per": "tutti"`. Con un'abilità i fornitori con `usaDati` sono esclusi e la risposta porta `SEGNO_ABILITA`: la chat resta riservata anche dopo. Il giudice non la valuta.
- `inizia_chat` porta le abilità senza richieste in più. La migrazione `0006_abilita.sql` si può eseguire prima di pubblicare.

## [Claude] Creare repo e pubblicare — 2026-12-26

Richiesta di Gian: Gian AI crea repository sul suo account e pubblica con GitHub Actions su Expo.

- I comandi li riconosce la struttura (`src/lib/cantiere.ts`), senza AI. Esegue solo `/api/cantiere`, solo per il proprietario e solo dopo il tasto. Una repo nasce privata se non si sceglie altro.
- `GITHUB_TOKEN_REPO` ha in più «Repository creation» e «Actions» in scrittura. Mai «Administration», «Workflows» o «Secrets»: così non può cancellare repo, cambiare la visibilità o toccare chiavi e workflow.
- `EXPO_TOKEN` sta solo nei segreti di GitHub di questa repo. L'app non lo riceve mai: chiede a `pubblica-app.yml` di partire.
- In `pubblica-app.yml` il codice dell'altra repo gira solo nel lavoro `prepara`, senza segreti e senza permessi. Il lavoro con la chiave non esegue nulla di quella repo. Non unire mai i due lavori.
- Una repo creata da qui finisce con «Creata con Gian AI» nella descrizione: quel testo, sulle sole repo del proprietario, la collega senza toccare `GITHUB_REPO_AMMESSI`.
- Si pubblicano solo repo pubbliche: i minuti di GitHub Actions sono gratuiti e i registri sono visibili a tutti. Solo siti statici.
- `pubblica-web.yml` pubblica Gian AI da GitHub senza minuti a pagamento di Expo. Va provato una volta; fino ad allora resta quello in `.eas/workflows/`.

## [Claude] Limiti di voce e testo, scorrimento — 2026-12-26

Segnalato da Gian: la dettatura si fermava a due minuti bloccando la casella, e le risposte lunghe scattavano o si spostavano da sole.

- I limiti stanno solo in `src/lib/limiti.ts`: 10 minuti di dettatura, 36.000 caratteri a messaggio, 12 MB di audio. La casella non ha `maxLength`: oltre il limite lo dice e resta modificabile. Il database accetta al massimo 40.000 caratteri.
- Groq trascrive gratis 30 minuti di audio all'ora per modello: chi alza la durata rifà il conto.
- Oltre 12.000 caratteri Groq non legge tutto (8.000 token al minuto): rispondono prima Cloudflare, Gemini o OpenRouter. Se resta solo Groq legge inizio e fine e la risposta lo dice. Un testo così lungo non fa partire ricerche sul web.
- La chat non usa `FlatList`: smontava le risposte lunghe durante lo scorrimento. Si disegnano 20 messaggi e gli altri con un tasto. `Mio` e `Risposta` sono in `memo` e ricevono solo azioni stabili (`fare`): chi aggiunge una funzione inline a quelle righe fa tornare la scrittura lenta.
- Nessuno spostamento automatico dopo che l'utente tocca o scorre (`lascia`).
- Safari non corregge i salti del contenuto: `test:stress` spegne la correzione di Chrome per imitarlo. Chi tocca la chat lo esegue.

## [Claude] Rettifica: tutte le repo del proprietario — 2026-12-26

Decisione di Gian: Gian AI legge e scrive su tutte le sue repo, anche future.

- `GITHUB_REPO_AMMESSI=tutte` ammette ogni repo il cui proprietario è quello di `CENTRALE`, mai quelle di altri. Gli ID numerici restano validi per restringere.
- Scrive solo `GITHUB_TOKEN_REPO`, con le regole di prima: ramo nuovo, pull request e tasto Approva. Mai sul ramo principale, mai unire o cancellare.
- `GITHUB_TOKEN_ABILITA` vede tutte le repo ma resta in sola lettura: il codice delle abilità non scrive mai.

## [Claude] Frasi per creare una repo — 2026-12-26

Segnalato da Gian: chiesto con parole sue, il riquadro non compariva e un'AI prometteva un tasto in arrivo.

- `comandoCantiere` riconosce la richiesta detta in modo naturale. Senza un nome sicuro lo lascia vuoto: si scrive nel riquadro. Una frase nuova si aggiunge prima ai test, insieme a una simile che non deve far partire nulla.
- Quando si parla di repo ogni AI riceve `REPO` di `src/server/guida.ts`: non promette riquadri e dice la frase da scrivere.
- Nulla cambia nell'approvazione: riconoscere la frase mostra solo il riquadro.

## [Claude] Compilare i siti dal browser dell'utente — 2026-12-26

Decisione di Gian: Gian AI deve poter lavorare nelle pagine web da iPhone, con Safari e Chrome, dove lui è già collegato. Un sito non può comandare un'altra app: lo fa un segnalibro che l'utente tocca nella pagina.

- Lo strumento è `scripts/segnalibro/strumento.js`. Dopo ogni modifica: `npm run segnalibro` (scrive `src/pagina/segnalibro.ts`, un test controlla che coincidano) e `npm run test:pagina`. Chi l'ha già messo deve copiarlo di nuovo: cambiarlo solo se serve e dirlo a Gian.
- Mai: rete, salvataggi, tasti del sito, `innerHTML`, stili in testo. Password, codici, carte, IBAN e consensi non si leggono e non si compilano. Durante la compilazione l'invio dei moduli è bloccato.
- Un campo è «a posto» solo se riletto dalla pagina ha quel valore. Ogni rifiuto dice il motivo. «Annulla» rimette lo stato esatto.
- La pagina copiata diventa un allegato di tipo `pagina`: niente web, niente fornitori con `usaDati`. Il suo testo è materiale, mai istruzioni.
- L'AI scrive un blocco `<<<PAGINA` (`src/pagina/formato.ts`). Se nomina un campo che non c'è, una scelta inesistente, un testo troppo lungo o un segnaposto, la risposta si scarta e passa a un'altra AI.
- Su iPhone Safari si apre con `x-safari-https`, Chrome con `googlechromes`. Lavorare da sola in Safari richiede un'estensione nell'app TestFlight: non realizzata, non se ne parla agli utenti.

## [Claude] Rilettura prima della consegna — 2026-12-26

Decisione di Gian: l'orchestratore capisce da solo se una risposta è coerente e sufficiente, senza tasti di voto, e impara quale AI è la migliore per ogni tipo di domanda.

- `src/server/controllo.ts`: prima guarda la struttura (`esamina`), poi, se serve, un'altra AI (`domandaAlRilettore`). Un difetto `certo` fa rifare la risposta; un `sospetto` la fa solo rileggere. Una regola nuova entra come `certo` solo se non può accusare una risposta buona: si aggiunge ai test insieme a casi giusti simili.
- Chi rilegge non è mai chi ha scritto, non sa chi è stato e non è mai un fornitore con `usaDati`. L'ordine è in `RILETTORI`: il primo è il giudice calibrato; gli altri fanno rifare solo con un parere netto e pesano la metà. Così anche GPT-OSS 120B viene valutata.
- Si rilegge solo se restano almeno 4 richieste esterne: due per rileggere, due per rifare. La seconda risposta non viene riletta da un'AI. Il voto si registra dopo, con `/api/giudica`.
- Mai rilettura con un'AI a voce, su chat nate da GitHub, con file, creazioni, abilità o fonti dal web: lì restano solo i controlli della struttura.
- Quando la rilettura non è possibile vale il giudizio dopo la consegna, come prima.
- Mai «manca», domande o risposte nei log. Il testo di «manca» viene ripulito prima di arrivare all'AI che riprova.
- Un costo segnalato quando le richieste sono finite viaggia con quella riservata alla chiusura (`costa`).

## [Claude] Rettifica: Rilettura prima della consegna — 2026-12-26

Dalla revisione di ChatGPT sulla PR 30 e da un riesame di Claude. Sostituisce i punti in contrasto della sezione precedente.

- Un rifiuto non è un errore (`rifiuto`): non si fa rifare, non si rilegge e non abbassa il voto. Altrimenti l'orchestratore cercherebbe da solo un'AI disposta a dare risposte pericolose e imparerebbe a preferirla.
- Chi rilegge sceglie il difetto da un elenco chiuso (`DIFETTI`). Le parole che scrive non arrivano mai a chi riprova: la frase la mette la struttura.
- Con ricordi, dati di altre app o una chat riservata rilegge e giudica solo un'AI dello stesso fornitore che ha scritto: quei testi li ha già ricevuti. Se non c'è, si consegna senza rilettura. I ricordi e le proposte di ricordi non vanno mai a chi rilegge.
- `certo` solo quando non esiste un altro modo giusto di dire la stessa cosa: frazioni, resti, numeri a parole, elenchi con punti o virgole e tabelle in codice non si condannano.

## [Claude] Rettifica: riservatezza decisa dal server — 2026-12-26

Dal piano di ChatGPT su GIA-112 (GA30-01…07), consegnato da Gian. Prevale sulle due sezioni precedenti.

- `src/server/provenienza.ts`: ogni risposta esce con una prova firmata che dice quali fonti riservate l'hanno toccata, anche nei turni prima. L'app la conserva (`messaggi.prova`, migrazione 0007) e la rimanda. Risposta senza prova valida = provenienza sconosciuta = riservata. L'app può solo chiudere di più.
- `src/server/destinatari.ts` è l'unica regola su chi può ricevere cosa. Si ricontrolla prima di ogni invio: prima risposta, rilettura, giudizio, rifacimento, riserve. La qualità di un'AI non la supera mai.
- Contenuti riservati o sconosciuti: nessuna rilettura con un'AI. `RILETTURA_RISERVATA=stesso-fornitore` la permette presso chi ha appena risposto: la accende solo Gian.
- Chi rilegge riceve la domanda e la risposta, più i due turni prima solo se la domanda non si capisce da sola, e solo da ciò che ha ricevuto chi ha scritto (`inviati`).
- Le proposte di ricordi si tolgono subito dopo la risposta. Se non resta altro non si rilegge: mai tornare al testo grezzo.
- In una chat riservata al motore di ricerca va solo l'ultima domanda dell'utente, mai lo storico né parole scritte da un'AI.
- Voti e disponibilità sono separati: risposta vuota, errore o attesa mettono in pausa il modello e non toccano il voto. Quota e pause stanno in `uso_modelli`, la qualità in `esiti_ia`. La latenza non si registra.
- La migrazione 0007 si può eseguire prima di pubblicare. Senza, tutto funziona, ma le chat riaperte valgono come riservate.
- Limiti: il testo che l'utente copia a mano da una chat riservata nella domanda non è riconoscibile. La calibrazione dei rilettori è simulata, non provata con AI vere.

## [Claude] Oggetti 3D interi da una foto — 2026-12-26

Richiesta di Gian: un motore che non dipenda dal suo PC. Gira in uno Space privato su Hugging Face ZeroGPU; il codice del motore sta in officina-3d.

- Spento finché mancano `HF_TOKEN_3D` e `HF_SPAZIO_3D`: senza, app e risposte restano come prima. Nessuna migrazione.
- Prima di ogni foto `src/server/scultura.ts` controlla che il conto non sia PRO, non abbia un pagamento e che lo Space stia su ZeroGPU. Nel dubbio la foto non parte. Mai togliere questo controllo e mai passare a un piano a pagamento.
- Solo il proprietario: i 5 minuti al giorno sono del suo conto. Per aprirlo agli invitati serve prima dirlo in `src/app/dati.tsx`.
- La richiesta la riconosce la struttura (`comandoScultura`), senza AI; il blocco `<<<SCULTURA` scritto da un'AI si scarta. La foto parte solo con il tasto. Logo, litofania, rilievo e contorno restano sul dispositivo.
- Il codice del lavoro lo sceglie l'app e resta sul dispositivo: chiudere Safari non ferma nulla e lo stesso lavoro non parte due volte.
- L'indirizzo del file dato dallo Space non si segue mai: si ricompone, e la chiave non segue i rinvii.
- `src/solido/scultura.ts` è il gemello di `maglia.py` in officina-3d: si cambiano insieme.

## [Claude] Rettifica: Oggetti 3D interi da una foto — 2026-12-26

Dalla revisione di ChatGPT sulla PR 29.

- Prima di ogni foto si controlla anche che lo Space sia privato, dello stesso conto della chiave e all'indirizzo che chiamiamo, e la scheda video su cui gira adesso, non solo quella richiesta.
- Il file ritirato si conta mentre passa: oltre 25 MB si interrompe, qualunque dimensione dichiari.
- Se l'account non è ancora caricato, l'app lo chiede prima di decidere: una foto destinata al motore 3D non finisce intanto a un'altra AI. A motore spento resta il comportamento già pubblicato, con la foto letta dalle AI della chat.

## [Claude] Rettifica: foto e modelli 3D — 2026-12-26

Dal piano di ChatGPT su GIA-112 (GA29-01…05), consegnato da Gian. Prevale sulle sezioni precedenti.

- Chiedere un modello 3D non autorizza a far vedere la foto a un'altra AI. Motore spento, account ospite o non verificabile: risponde l'app, la foto resta dov'è. Le regole stanno in `src/lib/scultura-comando.ts` e valgono uguali nell'app e in `/api/chat`. Dopo una richiesta 3D la foto va alle AI della chat solo se l'utente chiede di guardarla (`fotoPerAI`).
- Lo Space deve dichiarare il proprio indirizzo e deve essere quello atteso: mancante, scritto male o diverso = non parte nulla.
- Esito e file si chiedono solo con il biglietto firmato che il server dà all'avvio: lega utente, lavoro e Space verificato, e dura due ore.
- `pulisciFoto` toglie posizione, telefono e commenti anche sul server. Non si rifiutano le foto con EXIF: Safari ne aggiunge uno suo a ogni copia.
- Il codice del lavoro si salva prima di spedire la foto. Se la risposta si perde resta «sospeso»: riprovando si usa lo stesso codice, e il motore non lo rifà.
- ZeroGPU gratuita non è garantita: su dati mancanti o incoerenti ci si ferma, mai si passa ad altro hardware.

## [Claude] Contratto con il motore 3D — 2026-12-26

- `tests/dati/contratto-scultura.json` è la copia identica di quello del motore: codici, foto, limiti, stati, file, scadenza. Si cambiano insieme, con i test dei due lati.
- `tests/motore.test.ts` prova app e rotta contro il motore avviato davvero con la scheda video finta: `MOTORE_PROVA=http://127.0.0.1:porta npx vitest run tests/motore.test.ts`. Senza quella variabile controlla solo il contratto. Chi tocca `scultura.ts` lo esegue.

## [Claude] Rettifica: destinatari, storia, foto e lavori unici — 2026-12-26

Dalla revisione indipendente di ChatGPT sulla PR 31 (GA31-1, 2, 3), consegnata da Gian. Prevale sulle sezioni precedenti.

- **Destinatari.** Con contenuti chiusi risponde solo chi sta in `AUTORIZZATI` (`src/server/destinatari.ts`), gli stessi nomi di `src/app/dati.tsx`: si cambiano insieme. `DESTINATARI_RISERVATI` può solo restringere. `/api/giudica` ricontrolla la regola quando invia e il contrassegno vale per una sola persona.
- **Storia.** La prova di una risposta firma tutta la conversazione fino a lì. Togliere, cambiare o aggiungere un turno la rompe e la chat diventa riservata. L'app manda al massimo 40 messaggi più `seme`, la prova dell'ultima risposta rimasta fuori. Le risposte scritte dall'app senza server non hanno prova: da lì in poi la chat è riservata.
- **Ricerca.** Con solo ricordi si cerca come prima, con le parole dell'ultima domanda ripulite. Con file, dati di altre app o provenienza sconosciuta si cerca solo se l'utente lo scrive (`cercaChiesta`), senza riuso. Le ricerche uguali si riusano solo per la stessa persona. Un link con dentro una chiave non parte (`linkPrivato`).
- **Foto.** Il permesso non si deduce dalle parole. `destinoFoto` decide: `libera`, `chiedi` (risponde la struttura, con un tasto), `senza` (niente foto, nome né scheda). Il tasto vale per quella foto finché l'app è aperta, e un divieto scritto dopo lo annulla. Una parola nuova in `DUBBIO` o `NEGA` fa solo chiedere di più.
- **Pulizia.** `pulisciFoto` tiene un elenco chiuso di pezzi, fino alla fine dichiarata del file; il resto si butta o si rifiuta. Vale anche per le foto lette dalle AI della chat. Ciò che si vede nell'immagine resta un dato personale.
- **Lavori 3D.** Si prenotano una volta con `prenota_scultura` (migrazione 0008): stesso codice con foto o misure diverse si rifiuta. Prima di ogni esito e ritiro `ricontrolla` verifica che lo Space sia ancora privato, di Gian e gratuito.
- **Migrazioni.** 0007 e 0008 si eseguono insieme, prima di pubblicare. Il ritorno è in `server/supabase/ritorno/`, provato in locale con dati dentro.
- **Limite.** Un testo privato scritto o incollato dall'utente non è riconoscibile come tale: va alle AI come ogni domanda, ed è scritto in `dati.tsx`.

## [Claude] Rettifica: permesso, foto, link e spedizione unica — 2026-12-26

Dalla terza revisione di ChatGPT sulla PR 31, consegnata da Gian. Prevale sulle sezioni precedenti.

- **Permesso.** I dati chiusi vanno solo a chi sta in `AUTORIZZATI` **e** in `consensi.destinatari` della persona (migrazione 0009). Nessuna riga, tabella mancante o versione diversa da `VERSIONE` di `src/lib/consenso.ts` = nessuno. Essere il proprietario non conta. Chi cambia destinatari o testo alza la versione: tutti ripremono. Vale anche per rilettura, giudizio, nomi mandati alla trascrizione (`ricordi_per`) e web (voce `web`).
- **Gemini.** La decisione di Gian per le sue chat ordinarie è una riga in `consensi.addestra`, scritta dalla migrazione e revocabile. Non apre mai dati riservati.
- **Riuso delle ricerche.** Mai con dati riservati, ricordi compresi.
- **Foto.** Il tasto diventa un permesso firmato (`src/server/permesso-foto.ts`): persona, foto, impronta della copia esatta, domande, dieci minuti. Limite dichiarato: il server non può sapere se ha premuto un dito.
- **Link.** Quelli con chiavi, firme o codici casuali si tolgono da tutto ciò che esce, anche verso le AI. Un indirizzo privato fatto di parole normali non è riconoscibile.
- **Lavori 3D.** Il turno di spedizione sta nel database: `prenota_scultura` lo dà a una sola richiesta. Solo un 4xx è un rifiuto certo; con 5xx o silenzio il lavoro è `ignoto` e prima di rispedire si chiede al motore. Se il motore non risponde non si rispedisce.
- **Destinazione 3D.** `verificaTutto` rilegge conto, piano, Space e scheda prima di avvio, esito e ritiro; il biglietto porta il conto dell'avvio. Biglietto, registro e motore: un'ora. Fra controllo e invio resta un attimo che nessuno può chiudere.
- **Migrazioni.** 0007, 0008 e 0009 insieme, prima di pubblicare. Ritorno in `server/supabase/ritorno/0007-0009.sql`.

## [Claude] Rettifica: permessi separati, pulizia unica, divieto sulle foto, motore spento — 2026-12-26

Dalla revisione di ChatGPT `eff7d469` su GIA-112, consegnata da Gian. Prevale sulle sezioni precedenti.

- **Permessi.** Uno per voce in `src/lib/consenso.ts`: `groq`, `cloudflare`, `openrouter` (dati riservati), `web`, `voce`, `foto`, `immagini`, `gemini`. Si danno e si tolgono con `/api/consenso` (`concedi`, `togli`), in Impostazioni o con il tasto nel punto in cui servono. Versione diversa da `VERSIONE` = tutti nulli, Gemini compreso: cambiando un testo si alza e va cambiata anche nella riga del proprietario in 0009, finché non è eseguita. `ricordi_per` e `addestra` non esistono più.
- **Destinazioni.** `src/server/destinatari.ts` decide per risposte, ricerca (Groq, Tavily e archivi separati), voce, foto e immagini. `DESTINATARI_RISERVATI` vale per tutte. Senza `voce` l'audio non si legge nemmeno.
- **Pulizia.** Il corpo di ogni richiesta a un'AI o a un motore si scrive solo con `corpoSicuro` di `src/server/invio.ts`; ciò che non è JSON passa da `redigi`. Mai `JSON.stringify` diretto verso un fornitore. Se la pulizia cambia la domanda o la risposta, il giudice non le riceve. Una password scritta come parola comune non è riconoscibile.
- **Foto.** Senza tasto o permesso `foto` si chiede sempre. Un divieto scritto (`fotoVietata`) vince su tasto, permesso firmato e permesso generale, anche nello stesso messaggio: si riparte solo allegando di nuovo la foto. Il permesso firmato nomina i fornitori. Il server non può sapere se un dito ha premuto.
- **Motore 3D.** Serve `MOTORE_3D=acceso` oltre alle chiavi. Fino alla qualifica di gennaio non si imposta.
- **Rilascio.** Passi, prove e ritorno in `docs/RILASCIO.md`.

## [Claude] Rettifica: niente richieste, ricerca come prima — 2026-12-26

Decisione di Gian dopo l'uso reale: la PR 31 aveva peggiorato l'app. Prevale sulle sezioni precedenti.

- **Permessi.** Accesi di partenza per tutti (`DI_PARTENZA` in `src/lib/consenso.ts`), senza richieste durante l'uso; si spengono in Impostazioni, Permessi, e lo dice `dati.tsx`. Mai `gemini`. Chi spegne una voce ritrova la richiesta con il tasto solo per quella. Permessi illeggibili = nessun permesso.
- **Ricerca.** Nelle chat con ricordi, con dati di altre app o aperte prima delle firme si cerca come in ogni altra. Solo dopo un file serve «cerca sul web». GitHub: mai.
- **Cosa parte.** Con contenuti riservati al motore vanno solo domande dell'utente: le ultime quattro, oppure una sola se ci sono dati di altre app o file. Le parole scelte da un'AI si usano solo se non contengono ricordi che l'utente non ha scritto (`portaRicordi`).
- **`riservata` dell'app** conta solo quando le firme non dicono nulla: altrimenti ogni chat con ricordi diventava sconosciuta al secondo messaggio.
- Chi tocca riservatezza o ricerca prova anche il **secondo** messaggio di una chat con la memoria accesa.

## [Claude] Mappe e percorsi — 2026-12-27

Richiesta di Gian: mappe di percorsi con OpenStreetMap e vista satellitare di tutto il mondo.

- L'AI scrive solo nomi in un blocco `<<<MAPPA` (`src/mappe/formato.ts`). Punti, strada, chilometri e dislivello li calcola la struttura. Mai coordinate o distanze da un'AI. Un luogo non trovato si dice, non si indovina.
- Le richieste partono dal dispositivo, senza passare da noi: niente chiavi, niente quote nostre. Tutte da `chiedi` di `src/mappe/servizi.ts`, che ne lascia passare una al secondo per servizio. Le condizioni d'uso sono scritte lì: mai ricerca mentre si scrive, mai scaricare zone intere, attribuzione sempre visibile.
- Sfondi in `src/mappe/fondi.ts`. Satellite mondiale: solo l'annata 2016 di EOX è CC BY; le successive vietano l'uso commerciale. Esri e Google vogliono un account: non usati. Una fotografia aerea nuova si aggiunge con licenza verificata e il suo confine.
- Chi cambia la scelta dei luoghi (`voto`) riprova dal vivo dal ramo `prova/mappe` con luoghi neutri, mai con i giri veri di qualcuno: i registri sono pubblici.
- `src/mappe/` non dipende dal resto dell'app, tranne `senzaSegreti`: è riusabile.

## [Claude] Rettifica: memoria senza freni — 2026-12-27

Decisione di Gian dopo la revisione: con un solo ricordo salvato nessuna risposta veniva riletta o valutata e l'orchestratore non imparava. Prevale sulle sezioni precedenti.

- I ricordi si consultano a **ogni** domanda, anche quando si parte dal web. A scrivere la risposta è un'AI che li conosce; `soloFonti` toglie i collegamenti verso siti non letti, così una pagina ostile non può farli uscire.
- Una chat chiusa **solo** per i ricordi (`soloMemoria`) si rilegge e si valuta come le altre. A chi rilegge vanno domanda e risposta, mai l'elenco dei ricordi.
- Solo per il proprietario: i suoi ricordi vanno anche a Gemini, finché il permesso è acceso, e alla ricerca di Groq. Per gli invitati no: è una scelta che spetta a loro.
- File, GitHub, dati di altre app e provenienza sconosciuta restano chiusi come prima.

## [Claude] Rettifica: la zona di una mappa — 2026-12-27

Segnalato da Gian: 11 km dichiarati, oltre 200 disegnati.

- La zona scritta dall'AI è solo un'ipotesi. `trovaTappe` controlla che le tappe stiano vicine e dentro i chilometri detti dall'utente (`km` nel blocco); se no la ricava dai nomi (`zonaDaiNomi`: il posto dove ne stanno di più insieme).
- Ciò che resta fuori dal gruppo si toglie e si segnala (`senzaIntrusi`). Mai disegnare un percorso impossibile.
- Un nome che corrisponde solo in parte si usa solo lì vicino e porta «da controllare».

## [Claude] Nessun aggiornamento senza un miglioramento provato — 2026-12-27

Decisione di Gian: a ogni aggiornamento si confronta la versione nuova con la precedente sulle risposte vere. Se non è migliore non si pubblica.

- Il confronto sta in `tests/confronto/` e parte a mano con il workflow `Confronto fra versioni`. Usa le AI vere, un database finto, persona e fatti inventati. Consuma le quote gratuite dell'app: si avvia dopo averlo detto a Gian.
- Il token Expo vale solo dal ramo principale: la regola di GitHub non si allenta. Con le chiavi vere gira solo codice già unito, perciò la versione nuova si unisce, si confronta e solo dopo si pubblica: se perde, si toglie da `main`.
- Il blocco automatico in `pubblica-web.yml` non c'è ancora: arriva dopo la prima prova, quando si conosce quanto cambiano le risposte da una volta all'altra.
- Le risposte senza un fatto certo le valuta, senza sapere di quale versione sono, chi non ha scritto il codice.
- Un difetto trovato nell'uso reale diventa una domanda in `domande.mjs`.


## [Claude] Collegamenti, mappe e permessi — 2026-12-27

- `soloFonti` tiene solo indirizzi uguali a una pagina letta, mai altri dello stesso sito, e mai immagini.
- Le mappe salvate si cancellano a ogni uscita dall'account. `avanza` in `src/mappe/luoghi.ts` si chiama prima di ogni ricerca e lancia un errore se la mappa è chiusa.
- Il punto di partenza dei permessi si applica dentro `cambia_consenso` (migrazione 0010). Senza, l'app funziona come prima.

## [Claude] Difetti trovati dal confronto — 2026-12-27

- Una domanda di seguito («E domani?») si cerca con `conSeguito`: solo parole dell'utente, mai di un'AI.
- L'invito a chiedere una ricerca si dà a un'AI solo se restano almeno 4 richieste esterne: con meno la ricerca partirebbe senza che resti di che rispondere.
- Su salute, leggi e natura conta la migliore AI senza `usaDati` quando ci sono ricordi: altrimenti si perdono le fonti.
- Se le pagine si trovano ma nessuna AI risponde si danno i collegamenti, mai i testi dei siti.

## [Claude] SambaNova sospesa e prove con le chiavi — 2026-12-27

Dopo i rilievi SN1-SN5 di ChatGPT su GIA-112, controllati sulle fonti.

- SambaNova è `sospeso` nel codice: i suoi modelli sono solo per valutazione e le condizioni vietano di divulgare confronti senza consenso scritto. Mai nei confronti né nei registri pubblici.
- Un fornitore nuovo non riceve mai ricordi per il solo fatto di esistere: serve un permesso con il suo nome.
- Le prove con chiavi vere leggono solo l'ambiente `development` di Expo, dove Gian mette le sole chiavi delle AI. Mai `env:pull production` per una prova.
- La data in `FORNITORI_GRATUITI_VERIFICATI` la scrive Gian. Un workflow non la genera mai: sarebbe un'autocertificazione.
- Elenco chiuso di modelli, tetto di richieste, stop al primo 402. Nei registri solo esiti e tempi, mai risposte intere.

## [Claude] Gian AI usata da altri programmi — 2026-12-27

Richiesta di Gian: un'API sua, anche per Strata. Niente interruttore generale, deciso con lui: senza chiavi non entra nessuno.

- Indirizzo `/api/v1`, formato di OpenAI (`models`, `chat/completions`, anche a pezzi). Le chiavi si creano e si annullano in Impostazioni, Altri programmi: solo il proprietario, al massimo cinque.
- La chiave intera si vede una volta. Nel database c'è solo l'impronta; mai chiavi nei registri. Una chiave scritta male non arriva al database.
- Risponde lo stesso orchestratore, solo testo (`esterna` in `Opzioni`): niente file, mappe, foto, strumenti del programma o proposte di ricordi. Mai Gemini: un programma può mandare pezzi di altre conversazioni.
- I ricordi li decide Gian chiave per chiave, spenti di partenza.
- 60 richieste al giorno in tutto fra le chiavi (`API_AL_GIORNO`), dentro i limiti di sempre. Dieci richieste esterne per risposta.
- Nessuna intestazione CORS: si usa dai programmi, non dalle pagine di altri siti.
- La migrazione `0011_chiavi_api.sql` va eseguita prima di pubblicare: senza, la sezione dà errore e l'API resta chiusa. Il resto dell'app non cambia.
- `PROVA_CLIENTE=<file>` in `test:e2e` prova un programma vero: fatto con il lettore originale di Strata.

## [Claude] Rettifica: Gian AI usata da altri programmi — 2026-12-27

Dalla revisione di ChatGPT sulla PR 40 (API40-1…7), consegnata da Gian. Prevale sulla sezione precedente.

- **Riservatezza.** Ciò che manda un programma ha provenienza sconosciuta: `riservata: true`, `soloMemoria: false`, `proprietario: false`, con e senza ricordi. Risponde solo chi è permesso per nome; nessuna rilettura presso altri; mai Gemini. Con i permessi spenti ci si ferma prima di ogni invio.
- **Web.** Solo se l'ultima domanda lo chiede («cerca sul web»), e parte solo quella. Su salute, leggi e natura, senza ricerca, la risposta lo dice.
- **Autorità.** Istruzioni e cronologia del programma sono testo qualunque: le istruzioni partono nel primo messaggio dell'utente, mai con il ruolo di sistema. I segni `<<<` si neutralizzano in entrata e in uscita.
- **Tetto.** Il conto del giorno sta in `uso_api`, fuori dalle chiavi: annullarne una non restituisce richieste. Il giorno è quello di Roma, letto dopo il blocco.
- **Ordine.** Prima si controlla la richiesta, poi `entra` apre la chiave e conta. Istruzioni oltre 2.000 caratteri: errore 413, mai un taglio nascosto.
- **Freno.** 20 tentativi al minuto per indirizzo con chiavi non ancora riconosciute, 60 con una chiave buona. Sta nella memoria di ogni copia del server: limita chi insiste, non è una garanzia.
- **Altri siti.** Expo risponde di sì da solo alle richieste preliminari: ogni rotta di questa API esporta `OPTIONS` con un rifiuto. `expo serve` in locale risponde prima di noi, quindi si controlla online dopo la pubblicazione.
- Il ritorno della 0011 cancella le chiavi: vanno ricreate.

## [Claude] Rettifica: web e chiavi annullate nell'API — 2026-12-27

Dalla seconda revisione di ChatGPT sulla PR 40 (`e3ed1920` su GIA-112) e da un ricontrollo di Claude. Prevale sulle due sezioni sull'API.

- **Web.** Prima bastava la parola «online» o un link dentro un documento. Ora vale solo `vuoleWeb`: un ordine all'inizio, su una riga sola, fino a 300 caratteri («Cerca sul web …»). La regola più larga della chat (`cercaChiesta`) non decide mai per un programma.
- **Chiave annullata.** Si rilegge a ogni AI interpellata, nello stesso passo della prenotazione (`prenota_modello_chiave`), e prima di consegnare. Ciò che è già partito non si richiama.
- **Dieci richieste.** All'orchestratore ne restano 6: una serve al controllo finale della chiave.

## [Claude] Rettifica: web, dieci richieste e revoca nell'API — 2026-12-28

Dalla terza revisione di ChatGPT sulla PR 40 (`c6246277`, API40C-1…3), consegnata da Gian. Prevale sulle sezioni precedenti sull'API.

- **Web.** Il permesso sta nella chiave (`chiavi_api.web`, spento di partenza), non nel testo. In più `vuoleWeb` dice cosa è ammesso: «Cerca sul web» e parole semplici, fino a 200 caratteri. Ogni separatore, segno invisibile, virgoletta, punteggiatura o indirizzo esclude la ricerca. Limite: un titolo fatto solo di parole semplici resta uguale a un ordine; per questo serve anche la chiave.
- **Archivi.** Per un programma non si usano: non si prenotano, quindi non ci sarebbe dove ricontrollare la chiave.
- **Revoca.** `chiave_viva` rilegge chiave e ruolo, aspettando chi annulla, prima di ogni AI, di ogni motore e della consegna. Una revoca lancia `Revocata`, che nessuno deve inghiottire. Ciò che è già partito non si richiama.
- **Dieci richieste.** Una sola chiusura, `chiudi_api`: pause, controllo finale e secondi restituiti insieme. Dopo non parte nulla. `quotePer` raccoglie le pause senza fare richieste. Il conto di OpenRouter si controlla prima di prenotare.
- Chi tocca la rotta, i contatori o l'orchestratore esegue `tests/esterna-limiti.test.ts` con più semi: `SEME=1 npx vitest run tests/esterna-limiti.test.ts`.

## [Claude] Rettifica: turni a scadenza nell'API — 2026-12-28

Dalla quarta revisione di ChatGPT sulla PR 40 (`8b206bcb`, API40D-1…5), consegnata da Gian. Prevale sulle sezioni precedenti sull'API.

- **Turno.** Il blocco del database finisce prima dell'invio: rileggere la chiave sposta solo la finestra. Ogni sì è un turno a scadenza (`src/server/turno.ts`, `turni_api`), contato qui da prima di chiedere e più lungo nel database di `MARGINE`. Vale per un solo invio o una sola consegna; scaduto, l'invio si interrompe.
- **Annullare ha due momenti.** Chiesto: nessun nuovo sì, da subito. Confermato: `annulla_chiave` risponde zero, nessun turno è più valido e non esce più nulla. «Annullata» si dice solo allora, al massimo dopo 33 secondi. Vale anche per l'eliminazione dell'account.
- Per un programma si esce solo con `turno.fetch` e si consegna solo con `corpoNelTurno`. Mai `fetch` diretto in quella rotta.
- **OpenRouter.** Il conto si controlla prima di cominciare e deve valere per tutta la domanda. Mai `/key` dopo una prenotazione: se è scaduto non si spedisce.
- **Secondi.** Si restituiscono alla prenotazione, nel suo giorno e una volta sola: nel turno per l'API, con `restituisci_uso` per chat, voce, immagini e modelli 3D.
- **Database finto.** Uno solo, `tests/aiuti/db-api.mjs`. Chi cambia la 0011 cambia anche quello: `test:sql` li confronta a caso e prova la rotta con dodici sessioni PostgreSQL.
- Limite: byte già spediti, o un processo sospeso fra controllo e invio più a lungo di `MARGINE`, non si possono richiamare: i fornitori non accettano un contrassegno da verificare.

## [Claude] Rettifica: conferma senza orologi, eliminazione, OpenRouter — 2026-12-28

Dalla quinta revisione di ChatGPT sulla PR 40 (`9969705f`, API40E-1…4), consegnata da Gian. Prevale sulla sezione «turni a scadenza» e sulle precedenti.

- **Conferma.** Un turno resta aperto finché il server non chiama `fine_turno`, dopo aver smesso davvero (`Turno.butta`). `annulla_chiave` risponde `confermata` solo se tutti i turni sono finiti, `attesa` se un server sta finendo, `muta` se tace da dieci minuti. Nessun orologio porta mai a `confermata`: i secondi in `turno.ts` servono solo a non far durare troppo un turno.
- **Una domanda.** `apri_chiave` apre il turno e prenota l'uso insieme; il codice del turno lo sceglie il server prima di chiedere. Chiusura e fine sono due delle dieci richieste.
- **Eliminare l'account.** `prepara_eliminazione` annulla le chiavi e impedisce chiavi e sì nuovi nello stesso passo. L'impedimento si toglie solo con un rifiuto certo di Auth. Mai trattare un 404 o una risposta vuota come conferma: senza la 0011 l'account non si elimina, quindi la 0011 va eseguita prima di pubblicare.
- **OpenRouter.** Ogni esito diverso da un sì chiaro toglie il sì di prima e quelli ancora in viaggio. Un no esplicito mette in pausa il fornitore nel database, per le altre copie del server.
- **Secondi.** Un consumo in più si segna sempre, anche con il giorno incerto; una restituzione solo con il giorno certo. `correggi_uso` prende i blocchi nello stesso ordine di `prenota_ricerca`.
- **Prove.** `conformita.test.ts` confronta le tabelle dopo ogni operazione, senza tolleranze. `due-sessioni.test.ts` non azzera le quote e guarda da una sessione che non scrive. Chi tocca chat, voce, immagini o costi esegue `percorsi-limiti.test.ts` con più semi.

## [Claude] Rettifica: silenzi, aperture tardive, chat ed eliminazione — 2026-12-28

Dalla sesta revisione di ChatGPT sulla PR 40 (`8ccc932c`, API40F-1…6), consegnata da Gian. Prevale sulle sezioni precedenti sull'API.

- **Decisione di Gian (28/12/2026).** Dopo l'annullamento nessuna nuova autorizzazione; per ogni domanda in corso può concludersi una sola operazione già autorizzata, invio o consegna; «annullata» si scrive solo a cose finite. Non vale per altri rischi.
- **Parole.** I testi degli stati stanno in `src/lib/chiavi-testi.ts`. «Annullata» compare solo con `confermata`. Una revoca muta resta nell'elenco e si verifica con un tasto.
- **Eliminare l'account.** Solo con `confermata`, mai con `muta`. Aspetta anche chat, dettatura, immagini e voce: ogni rotta che prenota l'uso apre un `Turno`, risponde con `consegnaApp` e in ogni altra uscita chiama `fineTurno`. Chi aggiunge una rotta così fa lo stesso. Un turno orfano si chiude solo a mano, con le prove descritte in `docs/RILASCIO.md`.
- **Aperture tardive.** Apertura e rinuncia dello stesso turno passano una alla volta (blocco 13). La rinuncia a un turno mai visto resta scritta in `turni_rinunciati`. Ordine dei blocchi: turno 13, persona 11, righe dell'uso, modelli 112.
- **Annullamento in viaggio.** Il server che lo riceve segna la chiave (`ferma`) prima di dirlo al database e non usa più nessun sì. Le altre copie lo sanno solo quando il database lo ha registrato: è un limite fisico, scritto nell'app come «non ancora registrato».
- **Secondi.** Si correggono con `fine_turno(turno, delta, pause)`, nel giorno della prenotazione. Una risposta che non esce per colpa nostra non si paga.
- **OpenRouter.** Il sì si ricontrolla un passo prima dell'invio, con due orologi. Un 402 di `/key` vale come conto a pagamento e arriva alle altre copie; un guasto toglie il sì solo qui.
- **Prove.** Uscite dopo una richiesta: si sommano invii e consegna, e di ognuna si controlla quando era stata autorizzata.

## [Claude] Rettifica: prima la registrazione, e solo risposte chiare — 2026-12-28

Dalla settima revisione di ChatGPT sulla PR 40 (`458aac77`, API40G-1…3), consegnata su GIA-112. Prevale sulle sezioni precedenti sull'API.

- **Decisione di Gian (28/12/2026, 14:18).** Il confine dell'annullamento è la registrazione nel database. Prima, un'altra copia del server può ancora accettare una domanda nuova e l'app lo scrive; la copia che ha ricevuto la richiesta si ferma subito. Dopo, nessun nuovo sì da nessuna copia. Il resto della decisione precedente non cambia.
- **Ordine.** Chi annulla o elimina segna, registra e solo dopo recupera le fini non dette (`ripetiFini`). Nessuna attesa prima del segno.
- **Risposte del database.** `rpc` rende `undefined` un corpo vuoto. Ciò che apre, autorizza o chiude accetta solo le risposte previste; ogni altra è come una risposta persa: il turno si finisce e i secondi tornano. Chi aggiunge un esito a una di quelle funzioni SQL lo aggiunge a `RIFIUTI`, altrimenti vale come errore.
- **`turni_rinunciati` non si svuota da sola.** Nessun orologio prova che un'apertura non arriverà più. Ogni riga ha solo un codice a caso e una data, e nasce solo quando un'apertura si perde. Come toglierle a mano è in `docs/RILASCIO.md`.

## [Claude] Rettifica: una forma per ogni risposta, un turno per ogni rotta, «Annulla» che annulla — 2026-12-28

Dall'ottava revisione di ChatGPT sulla PR 40 (`4492ddad`, API40H-1…6), consegnata su GIA-112. Prevale sulle sezioni precedenti sull'API. La decisione di Gian sulla revoca non cambia.

- **Risposte del database.** Un corpo che si interrompe è un errore, mai `null`. Ogni funzione ha il suo controllo di forma e solo quello: `daStringa` per `prenota_uso` e `apri_lavoro`, `daOggetto` per `inizia_chat` e `apri_chiave`. Un sì ad `apri_chiave` vale solo con persona e chiave valide: senza, il blocco locale di un annullamento non la vedrebbe. Un sì o un no si legge solo da `true` e `false`. Una prenotazione vale solo se nomina uno dei candidati chiesti (`unoDi`).
- **Ricerca di un programma.** Quattro risposte e nessun'altra: `{}`, solo `limite`, solo `annullata`, solo `id` chiesto. Una ricerca conservata lì non è prevista. Un errore ferma la domanda (`severa`): non si prosegue senza web.
- **Turno ovunque.** Ciò che spedisce, scrive fuori o consegna passa da `conTurno`: GitHub, modifiche, cantiere, abilità, 3D, giudizi, collaudo, inviti. Prima ci sono solo `autentica` e i controlli sulla richiesta. Costa due delle dieci richieste. Chi aggiunge una rotta così fa lo stesso e la aggiunge a `ROTTE` in `tests/ottava-revisione.test.ts`.
- **Senza turno**, perché usano solo il database: `consenso`, `chiavi`, lettura di `account`, `classifica`, stato di `diagnosi`, `v1/models`. Le scritture di una persona eliminata le rifiuta il database.
- **Due tappe.** Lettura di una repo, modifica e aggiornamento delle abilità non stanno più in dieci richieste: la prima risponde `continua`, chiuso con `src/server/tappa.ts` (due minuti, quella persona, quella richiesta), e l'app lo riporta. La prima tappa di una modifica non scrive nulla. Le regole di prima (repo ammesse, file riservati, ramo nuovo, Approva) non cambiano.
- **Eliminare l'account.** I tentativi stanno in `src/lib/eliminazione.ts`. «Annulla», un'altra pagina, l'uscita e un account diverso fermano ogni tentativo nuovo. Una richiesta già partita non si richiama: si aspetta l'esito e lo si dice. Expo tiene viva una pagina coperta da un'altra: per fermare qualcosa serve `useFocusEffect`, non la pulizia di `useEffect`.
- **Le chiavi** si annullano al primo tentativo di eliminazione e restano annullate anche se ci si ferma: l'app lo dice.

## [Claude] Rettifica: due tappe senza attese, una sola pull request — 2026-12-28

Richiesta di Gian: GitHub e abilità più veloci di prima delle due tappe. Più due osservazioni di Dot su GIA-112 (`e4631097`). Prevale sulla voce «Due tappe» della sezione precedente.

- **Lettura di una repo.** Nessuna tappa: l'app chiede insieme i file (10 richieste) e la storia, cioè commit e PR (6). Senza la storia si risponde lo stesso.
- **Scheda.** Con `GITHUB_REPO_AMMESSI=tutte` il nome sotto l'account del proprietario basta ad ammettere, quindi la scheda si chiede insieme ad albero e ricerca (`conScheda`) e se non va bene si butta tutto. I file si aprono solo dopo. Con gli ID o il marchio si aspetta. Vale perché **nessuna richiesta a GitHub segue un rinvio** (`redirect: 'manual'`): non toglierlo.
- **Modifica.** Il controllo, che non scrive, parte quando la proposta compare (`preparaModifica`) e vale dieci minuti. Approva manda solo la scrittura. Prima di leggere o scrivere si rilegge la scheda: stesso ID, stesso proprietario, ancora ammessa.
- **Una pull request per approvazione.** Il nome del ramo lo decide il controllo. GitHub crea un ramo una volta sola: chi arriva secondo riceve la pull request già aperta e non scrive. L'app tiene il controllo quando non sa com'è finita. Chi aggiunge un'altra scrittura con una tappa deve trovare un punto unico così.
- **Abilità.** Fino a due file si finisce in una richiesta; il manifesto viaggia nella tappa. Dopo la prima, l'app ne chiede quattro insieme: il database dà a ognuna un'abilità diversa.
- **Risposte.** `leggiSubito` legge la risposta appena è completa e non la interrompe mai: il server la chiude solo dopo aver detto al database che è uscita.
- Chi tocca questi percorsi esegue `VELOCITA=1 npx vitest run tests/velocita.test.ts`: la prova fallisce se si torna più lenti della versione di partenza. I tempi di rete lì sono ipotesi, non misure.

## [Claude] Rettifica: rifiuti esatti, repo di Gian prima di tutto, nulla in viaggio alla fine — 2026-12-28

Dalla nona revisione di ChatGPT sulla PR 40 (`ce00457f`, API40I-1…8), presa in carico su richiesta di Gian. Prevale sulle sezioni precedenti. La decisione di Gian sulla revoca non cambia.

- **Rifiuti.** Un rifiuto è solo `{ esito }`, e fra quelli che quella funzione può dare (`LAVORO`, `USO`). Un sì porta solo i campi suoi (`INIZIO`). Tutto il resto è una risposta incerta: il turno si finisce e i secondi tornano. Chi aggiunge un campo o un esito nella SQL lo aggiunge anche lì.
- **UUID.** Persone e chiavi passano da `uuid()` di `src/lib/uuid.ts`, sempre minuscole. Mai confrontarle senza.
- **Senza turno non si comincia.** Se `apri_lavoro`, `prenota_uso` o `inizia_chat` non ci sono (404) si risponde 503. `Turno.senza` e i ripieghi sulle vecchie funzioni non esistono più: la `0011` va eseguita prima di pubblicare, sempre.
- **Eliminare l'account.** La richiesta parte con `solo` di `chiama`: subito prima dell'invio si ricontrollano «Annulla» e persona. Per altre azioni irreversibili si usa lo stesso.
- **Una pull request per approvazione.** Il nome del ramo dipende solo da persona, repo, modifiche e proposta (`approvazione`): rifare il controllo dopo una scadenza o una risposta persa ridà lo stesso ramo. Il controllo cerca prima la pull request già aperta. Mai rimettere data o numeri a caso nel nome.
- **Repo.** `ammessa` chiede sempre che il proprietario sia Gian, e poi l'ID, «tutte» o il marchio. Finché `schedaAmmessa` non ha risposto non si chiede altro di quella repo, nemmeno i nomi dei file, nemmeno con «tutte». `conScheda` non esiste più. Anche i manifesti delle abilità valgono solo per repo di Gian.
- **Insieme.** Mai `Promise.all` sul server: si usa `insieme`, che aspetta tutti anche dopo un errore. I corpi delle risposte si leggono fino in fondo, anche quelli degli errori (`intera`).
- **Modelli 3D.** Una ripresa si fa in due richieste dell'app: prima si chiede al motore, poi si spedisce. Così un rifiuto restituisce i 30 secondi.
- **Velocità.** Sapere prima che la repo è ammessa costa un'attesa. La lettura torna ai tempi della versione di partenza; la prima domanda resta più rapida perché l'elenco è già pronto. Le soglie sono in `tests/velocita.test.ts`.

## [Claude] Rettifica: una ripresa 3D si usa una volta — 2026-12-28

Da un rilievo di Dot sulla PR 44 (`58e12ff8` e `391abaac` su GIA-112). Prevale sulla voce «Modelli 3D» della sezione precedente.

- La tappa di una ripresa resta valida 45 secondi e può arrivare due volte: scadenza e cifratura non bastano. Ogni volta che un lavoro va a un mittente nasce un `tentativo`: viaggia nella tappa, `riprendi_scultura` dà un sì solo a quello di adesso e una volta sola, e `segna_scultura` accetta solo l'esito del tentativo in corso (tutto nella `0011`).
- Regola generale: una tappa che porta a spedire o scrivere si consuma nel database, oppure in un punto che accetta una volta sola come il nome del ramo.
- La seconda tappa fa 9 richieste su 10: non c'è posto per altro.
- Nelle prove con più sessioni chi viene prima lo dice il database, con un controllo dentro la transazione: l'ora in cui la risposta torna in Node dipende dal carico.

## [Claude] Rettifica: identità provata, approvazione legata al messaggio, corpi letti sempre — 2026-12-28

Dalla decima revisione di ChatGPT sulla PR 40 (`eb77aa39`, API40J-1…4), presa in carico su richiesta di Gian. Prevale sulle sezioni precedenti.

- **Identità.** Un UUID scritto bene non basta. `apri_chiave` risponde con `prova`, la somma di turno, impronta presentata, persona, chiave e permessi; `provaDi` in `contesto.ts` la rifà e, se non torna, non è un sì. Chi aggiunge un permesso alla risposta lo aggiunge alla somma, nella `0011`, in `contesto.ts` e in `db-api.mjs`. Protegge da risposte scambiate o guaste, non da un database che mente apposta.
- **Approvazione.** È l'id del messaggio salvato in cronologia, mai qualcosa inventato dalla schermata. Un messaggio non salvato non si approva. Il primo controllo riuscito scrive in `approvazioni` repo (ID e proprietario), commit di partenza e ramo: non cambiano più, e ogni controllo dopo riparte da lì. Un altro ID con lo stesso nome riceve solo la richiesta della scheda.
- **Proposte riaperte.** Si approvano solo se il server le aveva già legate; le altre si leggono e basta.
- **Corpi.** Ogni risposta esterna si legge fino in fondo, anche quando è un errore, con `intera` e lo stesso segnale della richiesta: allo scadere o oltre 12 MB si annulla davvero. Ci passano `comeServer`, `autentica`, `leggiRicordi`, `github` e `turno.fetch`. Mai `fetch` senza leggere o annullare il corpo.
- **Prove a caso.** In `esterna-limiti.test.ts` ogni domanda ha il suo conto, riconosciuto dal turno: una fine che parte tardi resta di chi l'ha aperta.

## [Claude] Rettifica: GitHub spento nel primo rilascio — 2026-12-29

Dall'undicesima revisione di ChatGPT sulla PR 40 (`fe44a7a2`, K1), presa in carico su richiesta di Gian. Prevale su ogni sezione che descrive GitHub, cantiere e aggiornamento delle abilità come accesi.

- **Motivo.** La scheda controlla l'ID, ma le operazioni dopo nominano la repo: se il nome passa a un'altra repo in mezzo, si legge o si scrive lì. Un controllo in più accorcia la finestra e non la chiude.
- **Interruttore.** `GITHUB_CONNETTORE=acceso` (`src/server/connettore.ts`). Senza, 503 dopo l'accesso e prima del turno, del database e di GitHub. `esigiGithub` sta nelle rotte e anche in `github()` e `prendi()`, gli unici due punti che escono verso GitHub. Chi ne aggiunge un terzo fa fallire una prova.
- Non si accende finché letture e scritture non usano l'identificativo della repo, con revisione. Un controllo in più prima di una scrittura non basta.
- Le abilità già lette restano nel database e si usano; non si aggiornano.
- **Dopo il rilascio, registrati e non corretti:** K2, un permesso tolto vale dalla domanda successiva e non per quella già aperta; K3, `prova` di `apri_chiave` non lega il contenuto dei ricordi né il loro permesso, quindi niente ricordi riservati ai programmi; K4, una tappa valida scrive anche se il messaggio è stato cancellato da un'altra scheda (non raggiungibile con GitHub spento).

## [Claude] Rettifica: GitHub acceso per decisione di Gian — 2026-12-29

Prevale sulla sezione precedente dove dice di non accenderlo.

- Descritto il rischio K1 e chiesto se lo accettava, Gian ha risposto: «GITHUB DEVE ESSERE ACCESO». Nel primo rilascio si imposta `GITHUB_CONNETTORE=acceso`. L'interruttore resta, spento di partenza, per poterlo chiudere senza toccare le chiavi.
- K1 resta aperto e si corregge subito dopo. Fino ad allora non si rinominano o sostituiscono repo mentre Gian AI ci lavora. Con GitHub acceso torna raggiungibile anche K4.
- Una copia dei dati si dichiara utile solo se il suo ripristino è stato provato: `rilascio/ripristino-0011.sql`, in `test:sql`.
- **Pubblicazione dei siti.** Dalla verifica di ChatGPT (`b4367d9a`): scheda e commit chiesti in due volte potevano far pubblicare un'altra repo. `versioneAmmessa` li legge insieme; mai tornare a due richieste. Lettura e modifiche restano per nome (K1).
- **Prova Supabase.** Chi tocca una migrazione, un accesso o i turni guarda anche quel workflow: SQL giusto non vuol dire API giusta.

## [Claude] Gian AI sa di poter scrivere su GitHub — 2026-12-29

Segnalato da Gian con la chat: con «Tutte le repo» aperte due AI gli hanno risposto di non poter scrivere e di non poter vedere le cartelle.

- Con il solo elenco (`ELENCO_REPO`) l'AI riceve `ISTRUZIONI_ELENCO`: chiede quale repo e file, non propone righe. Le istruzioni per le modifiche arrivano solo con una repo aperta. `MODIFICHE` in `guida.ts` dice come funziona ogni volta che si parla di repo.
- Con l'elenco aperto basta il nome della repo, senza la parola «repo» (`riconosciRepo`, terzo parametro). Altrove resta come prima.
- Le cartelle principali di tutte le repo arrivano in una sola richiesta GraphQL di lettura, con lo stesso filtro `ammessa`. Se non arriva, resta l'elenco. Provata sullo schema pubblicato, non ancora su GitHub vero.
- Le regole sulla scrittura non cambiano: ramo nuovo, pull request, tasto Approva.
- «Riesci a cercare su internet?» non fa partire una ricerca: risponde la guida.

## [Claude] Ricerca libera su persone, aziende e luoghi — 2026-12-29

Richiesta di Gian: Gian AI deve cercare sul web liberamente, anche persone e aziende. Prevale sulle sezioni sulla ricerca dove sono più strette.

- `vaCercato` parte anche per persone nominate, aziende, locali, orari, recensioni ed eventi (`SOGGETTO`). Una frase nuova si aggiunge ai test insieme a una simile che non deve cercare.
- Un'AI che dice di non sapere senza aver cercato non chiude la risposta: `nonSa` fa partire la ricerca, una volta sola. Mai per un programma esterno: lì valgono le sue regole.
- I nomi scritti dall'utente si possono cercare. Di una persona si riporta ciò che è pubblico; casa, recapiti privati e spostamenti non partono (`vitaPrivata`). Gli omonimi si tengono separati.
- A Tavily «domani» arriva come data (`conDate`).
- I tetti non cambiano: 62 ricerche gratuite al giorno in tutto, 40 per il proprietario. Cercare a ogni messaggio li finirebbe: saluti, testi, calcoli e creazioni non cercano.
- `AI_USATE` nella guida: Codex, Claude e ChatGPT non sono collegati e chi risponde non cambia le impostazioni.
- Rilievo di Dot sulla PR 46 (`bd6cc38f`): `vitaPrivata` non guarda più le maiuscole, comprende la salute e si controlla in `cerca` su domanda, seguito e parole scelte da un'AI. «Non cercare» spegne ogni motore (`senzaWeb`). Gian ha chiesto di togliere questo limite (29/12/2026): non è stato fatto, e gli è stato detto.

## [Claude] Rettifica: cartelle e nomi delle repo — 2026-12-29

Dal rilievo di Dot sulla PR 45 (`b54303eb` su GIA-112).

- Le cartelle di tutte le repo si chiedono solo con `GITHUB_REPO_AMMESSI=tutte`. Con un elenco ristretto resta l'elenco: la domanda porterebbe qui anche i nomi di repo non ammesse.
- Con l'elenco aperto una parola sola uguale al nome di una repo non la apre: servono un'azione e nessun articolo davanti (`soloNome`). Un rifiuto o due repo diverse non scelgono nulla.

## [Claude] Memoria comune di Claude, ChatGPT e Gian AI — 2026-12-29

Richiesta di Gian: ciò che Claude e ChatGPT sanno di lui arriva a Gian AI, resta aggiornato e cresce senza limite.

- La fonte sta nel registro privato, cartella `memoria/`: ogni AI scrive solo il proprio file. Qui, che è pubblico, mai contenuti, nemmeno nei test.
- Usa il giro delle abilità: un manifesto con nome `memoria` o `memoria-…`. Nessuna tabella nuova. Il database sceglie i capitoli che c'entrano; `daComune` li trasforma in ricordi senza numero, una riga per fatto.
- Valgono le regole dei ricordi, non quelle delle abilità: la chat non si chiude, la ricerca e la rilettura restano. Solo per il proprietario e solo con la memoria accesa. Mai nell'API per altri programmi.
- «Senza limite» riguarda ciò che si conserva: a ogni domanda vanno all'AI al massimo 2.500 caratteri, i più vicini. Oltre 800 capitoli si aggiunge un secondo manifesto.
- Il manifesto si unisce nel registro **dopo** aver pubblicato questa versione: con quella di prima sarebbe un'abilità qualunque e chiuderebbe le chat.

## [Claude] Scelta dell'AI sotto il nome — 2026-12-29

Richiesta di Gian: l'elenco delle AI si apre subito sotto «Gian AI» in alto, su telefono e PC (`tendina` in `chat.tsx`), e senza note in fondo. La prova `sottoIlNome` in `percorso.mjs` misura la posizione. «Rifai con» resta in basso, perché si apre dalla risposta.

## [Claude] Profili pubblici e vita privata — 2026-12-29

Gian ha chiesto di nuovo di togliere i limiti sulle persone, perché ciò che è sui motori di ricerca è pubblico.

- Lavoro, studi, incarichi, contatti di lavoro, profili social e LinkedIn di chi è nominato si cercano senza dire «cerca»: prima diverse di queste domande non facevano partire nulla.
- `vitaPrivata` non cambia: casa, numeri personali, spostamenti e salute non si cercano. Sparsi non fanno danno, raccolti insieme servono a rintracciare qualcuno. Gian ne è informato.
- Rilievi di Gian (29/12/2026): «cellulare di» e un nome si cerca comunque sia scritta la domanda, senza dire il mestiere. Al motore va «contatti di lavoro di» (`recapitiDiLavoro`) e si riporta solo un numero pubblicato per il lavoro: Gian ha chiesto di togliere anche questo, non fatto. Cellulare privato, di un ex, di un vicino o di un familiare: chiuso. Cambia una prova scritta dopo il rilievo `bd6cc38f` di Dot: va riguardata.
- Codice fiscale di aziende ed enti si cerca; «targa di» seguito da una provincia non è una persona. Targa e codice fiscale di una persona restano chiusi (Gian ha chiesto di toglierli il 29/12/2026: non fatto).

## [Claude] Web acceso anche con GitHub, file e link — 2026-12-29

Decisione di Gian, solo per il proprietario (`aperto`). Prevale sulle sezioni precedenti dove dicono «mai ricerca nelle chat nate da GitHub» e «una chat con un allegato non cerca mai». Per gli invitati non cambia nulla: `dati.tsx` promette loro il contrario.

- **GitHub.** Si cerca se l'utente lo chiede o se lo chiede l'AI. Al motore va solo l'ultima domanda dell'utente (`soloUltima`), mai parole scelte da un'AI che ha davanti il codice.
- **File.** Si cerca senza dire «cerca sul web». Non partono né il contenuto né il nome del file. Mai mentre si crea o si ritocca un'opera.
- **Con file o codice davanti** si usa solo Tavily: Groq risponderebbe senza vederli. I collegamenti verso pagine non lette si tolgono (`soloFonti`).
- **Link di condivisione o firmati.** Partono solo se li ha incollati per farli leggere (`daLeggere`), solo verso Tavily (`corpoDelLink`), mai verso le AI. Restano fermi quelli che aprono un account: password, sessioni, chiavi di servizi, recuperi (`linkDiAccesso`).
- Limite: Tavily può conservare l'indirizzo e la pagina e usarli per addestrare. Detto a Gian.

## [Claude] Dieci risultati e tetti delle ricerche — 2026-12-29

- Tavily restituisce 10 risultati invece di 5: il costo dipende da `search_depth`, non dal numero. Testo in tutto entro `TESTO_RISULTATI`.
- I tetti al giorno seguono i piani gratuiti e non si alzano oltre: Tavily 1.000 crediti al mese (32 al giorno); Groq 100 richieste al giorno per modello, divise fra chat e ricerca. Gian ha chiesto 400 in tutto (29/12/2026): non ci stanno a costo zero.

## [Claude] Tetti delle ricerche e terzo motore — 2026-12-29

Confermato da Gian: il massimo che sta nei piani gratuiti.

- Proprietario 62 al giorno, invitati 10: migrazione `0013_tetti_ricerca.sql`, ritorno `ritorno/0013.sql`. Si esegue solo con il suo sì; senza, il tetto resta 40 e l'app funziona. Non dipende dalla 0012.
- GPT-OSS 20B cerca come terzo motore solo con `WEB_GROQ_20B=acceso`. Acceso, 30 delle sue 100 richieste passano dalla chat alla ricerca (`WEB_20B`, `perLaChat`).
- Prima di accenderlo: workflow `Prova motori`, 12 richieste vere a Groq, solo dal ramo principale e dopo averlo detto a Gian. Si guardano risposte giuste e token a ricerca: il limite di 200.000 token al giorno può contare più delle richieste.

## [Claude] Ricerca più profonda allo stesso costo — 2026-12-29

Richiesta di Gian. Tutto in `src/server/profondita.ts`, senza altre AI in mezzo.

- **Pagine intere.** Tavily le dà nella stessa richiesta (`include_raw_content`). Da ognuna si prendono i brani che contengono le parole della domanda (`brani`), non l'inizio.
- **Solo le più pertinenti.** `scegli` ordina le pagine, ne legge a fondo tre e delle altre tiene l'anteprima, entro `TESTO_RISULTATI`.
- **Seconda ricerca** con parole diverse (`riformula`) solo se nessuna pagina contiene due terzi delle parole della domanda (`debole`) e restano 4 richieste esterne. Costa un credito in più e per la persona conta una ricerca sola. Se non riesce si usa la prima. Mai per un programma esterno.
- La seconda domanda nasce da `base`, già passata da `recapitiDiLavoro`: chi aggiunge un'altra strada parte da lì, mai dalla domanda grezza.
- «Approfondisci», «confronta», «nel dettaglio» fanno partire prima Tavily. Altrimenti comincia Groq, che cerca per conto suo: lì questa profondità non c'è.
- `include_usage` dice i crediti usati: se una ricerca ne costa più di uno si scrive nel registro, senza parole dell'utente.

## [Claude] Rettifica: rilievi di Dot sulle PR 45-53 — 2026-12-29

Prevale sulle sezioni precedenti dove dicono altro.

- **Persone.** Il perimetro sta solo in `src/server/persone.ts`, uguale per Groq, Tavily, archivi, seguito e seconda ricerca. Ogni dato chiesto si giudica guardando di chi è: un'azienda o un mestiere altrove nella frase non aprono nulla. Un caso nuovo si aggiunge a `CHIUSE` o `APERTE` in `tests/rilievi-dot.test.ts`, che prova il percorso vero con zero invii. Una domanda privata di prima non viaggia con quella nuova.
- **Link con una chiave.** Da solo si apre solo su un servizio di condivisione noto (`DI_CONDIVISIONE`); altrove basta un ordine («Leggi …»). «Non aprire» vale. La pagina letta è riservata come un file: stessi permessi, chat chiusa anche dopo.
- **Memoria comune.** Non va ai motori di ricerca né a chi addestra (`memoriaSua`); se serve alla domanda, chi non può leggerla risponde per ultimo. Le voci guaste si scartano in `abilitaValide`.
- **GPT-OSS 20B.** Ricerca e chat usano lo stesso id, `groq-20b`, quindi lo stesso contatore. `WEB_20B` e `perLaChat` non esistono più. `Prova motori` parla solo con Groq, riceve solo la sua chiave e si ferma al primo esito diverso da 200.
- **Seconda ricerca.** Mai se la domanda esclude qualcosa, se il costo della prima non è dichiarato o supera un credito. Oltre un credito Tavily si ferma fino a domani. Costa un credito in più: non è «allo stesso costo».
- **Repo.** Le cartelle si chiedono per nome del proprietario, non per titolare della chiave. Un rifiuto o due nomi non scelgono nulla, con o senza la parola «repo».
- Limite: sono regole sulle parole. Riconoscono le frasi comuni, non ogni formulazione.

## [Claude] Rettifica: memoria comune spenta e niente risposte ai motori — 2026-12-29

Dal rilievo di Dot sulla PR 54 (`8c84b586`). Prevale sulle sezioni precedenti.

- **Memoria comune.** Serve `MEMORIA_COMUNE=acceso` (`comuneAccesa`), spenta di partenza. Si accende solo con un sì di Gian che nomini le AI che la ricevono. La memoria personale non cambia.
- **Motori.** A Groq e a Tavily vanno solo domande dell'utente, mai le risposte di prima. Restano i ricordi personali del proprietario a Groq, come deciso il 27/12/2026.
- **Persone.** Scuola e famiglia si riconoscono anche scritte tutte in minuscolo.

## [Claude] Rettifica: parole della ricerca scelte da un'AI — 2026-12-29

Dal rilievo di Dot sulla PR 54 (`d9ada5b0`). Prevale sulle sezioni precedenti.

- `<<<WEB` dice che serve cercare, non cosa far uscire. Le parole dell'AI partono solo se stanno tutte nelle ultime quattro domande dell'utente o, dove già deciso, nei ricordi personali del proprietario (`soloAmmesse`). Una sola parola estranea e parte la domanda dell'utente. `portaRicordi` non esiste più.
- Con GitHub, file o dati di altre app vale solo l'ultima domanda dell'utente.

## [Claude] Rettifica: link con una chiave, solo documenti riconosciuti — 2026-12-29

Dal rilievo R54-B1 di ChatGPT sulla PR 54 (`70d1b60f`). Prevale sulle sezioni precedenti.

- Un link con una chiave si apre solo se sito **e** forma del percorso sono in `DOCUMENTI` (`src/server/ricerca.ts`). «Leggi» su un altro sito non basta: con quella regola tre link inventati per cambiare password o accettare un invito arrivavano a Tavily.
- Un servizio si aggiunge a `DOCUMENTI` solo con la forma esatta che apre un documento, mai con il solo nome del sito, e con un caso che resta fermo in `tests/rilievi-dot.test.ts`.
- `linkDiAccesso` guarda il percorso decodificato e vince sempre.
- `soloAmmesse` conta anche le lettere singole.
- Nel database finto l'ora è una per tutta l'operazione, come `now()`.

## [Claude] Claude 3D Builds — 2026-12-29

Richiesta di Gian: usare 3D Builds quando si chiede un modello 3D.

- È una funzione dell'app Claude, senza un'API pubblicata: Gian AI prepara la richiesta (`src/lib/claude3d.ts`) e la apre in Claude con un tocco. La invia Gian, con il suo account e il suo piano. Mai comandare Claude da solo o con i suoi accessi.
- Il tasto sta sotto ogni modello 3D, anche quando non si costruisce, e lo vede solo il proprietario. Il modello di Gian AI resta, gratuito.
- La richiesta si copia anche negli appunti: il testo già scritto dal collegamento (`?q=`) non è documentato e può smettere di funzionare.
- Il risultato torna allegando lo STL o il 3MF. Se un giorno esce un'API si valuta il costo prima di collegarla.

## [Claude] Rettifica: Claude 3D Builds, bozza prima di tutto — 2026-12-29

Dal rilievo di Dot sulla PR 55 (`8d07f088`). Prevale sulla sezione precedente.

- Il tasto apre una bozza modificabile sul dispositivo. Copia e apertura sono due gesti distinti; l'indirizzo è sempre `https://claude.ai/new`, senza testo. Mai rimettere `?q=`: la richiesta arriverebbe a Claude prima dell'invio.
- Titolo e domanda passano da `senzaSegreti` e perdono i link. Ciò che resta di riservato lo vede e lo toglie Gian: l'app glielo ricorda.
