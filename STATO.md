# Stato — Gian AI

## Cos'è
Assistente personale per iOS, Android e web, scritto e a voce, che usa più modelli AI gratuiti con passaggio automatico dall'uno all'altro.

## Fase
`test interno`

## Dove è pubblicata
Web: https://gian-ai.expo.app (solo su invito). Non pubblicata sugli store.

## Prossimi passi
1. Prova su iPhone, compreso il parlato.
2. Entro il 24/01/2027 ricontrollare che i fornitori siano ancora gratuiti e aggiornare `FORNITORI_GRATUITI_VERIFICATI`: dopo si spengono da soli.
3. Voce personale: per ora resta quella del dispositivo; Gian la sostituirà quando vorrà (`VOCE_URL`, `VOCE_TOKEN`).
4. Build TestFlight/APK. Richiesta di Gian (26/12/2026): lì la registrazione continua anche quando si passa a un'altra app, e in `src/server/guida.ts` le AI devono dirlo.
5. Risposte in tempo reale (streaming).

## Blocchi
- GitHub: prima di collegare altre repo, rigenerare `GITHUB_TOKEN_REPO` (Gian) e far revisionare la scrittura da un'altra AI.

## Componenti condivisi
- Usa da altri repository: profondità da foto di `piantalibera` (rete MoGe-2 convertita e procedimento). `MAPPA_COLLEGAMENTI.md` non è pubblica: va aggiornata da chi vi ha accesso.
- Offre agli altri: orchestratore a costo zero (`src/server/orchestratore.ts` con lo schema SQL), servizio vocale (`server/voce/`), sfera (`src/components/Sfera.tsx`), modelli 3D (`src/solido/`), DWG/DXF/SVG e ricalco (`src/vettori/`).

## Linee guida
Segue la versione **1.1.0** (`LINEE_GUIDA.md`).

## Registro aggiornamenti
- 2026-12-24 [Codex] Passaggio di consegne: HANDOFF.md, docs/ARCHITECTURE.md, docs/VOICE.md.
- 2026-12-24 [Claude] Prima versione dell'app, dell'orchestratore, dello schema Supabase e del servizio vocale. Provata con fornitori simulati, non ancora con quelli reali.
- 2026-12-24 [Claude] Corretti i rilievi B1-B3 di ChatGPT: barriera unica dei costi, verifica con scadenza, nessuna anteprima, privacy della voce. Rispettato il limite di 10 richieste esterne di EAS Hosting. Collegati Expo e GitHub.
- 2026-12-24 [Claude] Creato il progetto Supabase gratuito `gian-ai` (Francoforte) e applicato lo schema: 7 tabelle con RLS, funzioni identiche a quelle collaudate. Controllata la fatturazione: Groq, OpenRouter e Mistral senza alcun pagamento attivo; Gemini da controllare. Fornitori non ancora abilitati, in attesa della revisione.
- 2026-12-24 [Claude] Gian ha approvato la metrica: 30 secondi per messaggio scritto, durata reale per la voce.
- 2026-12-25 [Claude] Prova con i fornitori veri (workflow `Prova fornitori`): funzionano GPT-OSS 120B, Qwen 3.8 27B, GPT-OSS 20B e la trascrizione su Groq, Gemini 3.5 Flash-Lite e OpenRouter Free, a costo zero. Mistral spento: l'API ora chiede il pagamento a consumo. Tolti Gemini 3.8 Flash, Nemotron, GLM e Gemma perché non rispondevano in modo affidabile.
- 2026-12-25 [Claude] Interfaccia completata: copia, ascolto e rifacimento della risposta con un'altra AI, ricerca e nome delle chat, tabelle e link nelle risposte, conversazioni a voce in cronologia, prova della voce, collaudo per singola AI. Provata nel browser con fornitori simulati, non ancora su iPhone.
- 2026-12-25 [Claude] Decisioni di Gian: repository pubblico; Gemini senza pagamenti attivi; voce attuale, sostituibile più avanti.
- 2026-12-25 [Claude] Revisione di ChatGPT su 062a130: NO-GO temporaneo per un solo rilievo, il possibile addebito di Groq e Gemini prima del controllo sulla risposta. Isolamento dei dati e segreti a posto. Gian ha deciso di tenere attivi Groq, Gemini e OpenRouter accettando il rischio residuo, con accesso solo per sé. Il piano gratuito di Groq è stato controllato; quello di Gemini si basa su quanto dichiarato da Gian.
- 2026-12-25 [Claude] Prima pubblicazione web da `main` (f18bff0) sul piano gratuito di Expo. Provati online: accesso con codice email, rifiuto senza accesso su `/api/account` e `/api/diagnosi`, una domanda in chat ritrovata in cronologia, collaudo delle cinque AI attive. Non provati online: voce, iPhone.
- 2026-12-25 [Claude] Lettura dei repository GitHub, unica per tutte le AI, in chat e a voce. Provata con GitHub simulato, non ancora con la chiave vera né pubblicata. Fissata la regola «struttura fissa, AI sostituibile».
- 2026-12-25 [Claude] Gian ha autorizzato in chat l'unione e la pubblicazione della PR 3 senza la revisione di Codex. Vale solo per questa PR; la revisione indipendente resta non fatta.
- 2026-12-25 [Claude] Scrittura sulle repo, chiesta da Gian: l'AI propone, Gian vede le righe e approva, la struttura apre una pull request su un ramo nuovo. Provata con GitHub simulato, non ancora con quello vero. Revisione indipendente non fatta. La chiave ora si chiama `GITHUB_TOKEN_REPO`.
- 2026-12-25 [Claude] Corretto il rilievo di ChatGPT sulla cronologia: le chat nate da GitHub non vanno più a Gemini in nessun turno. Aggiunto l'elenco chiuso delle repo per ID. La prova parte dalla sola repo pubblica `test`. Controllata la GitHub App `Gian AI Test` creata da ChatGPT: limitata a `test`, ma senza il permesso Pull requests; non è collegata al codice.
- 2026-12-25 [Claude] Gian ha confermato in chat: si parte con la sola repo `test`, unione e pubblicazione della PR 4 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Pubblicata `main` (2dc7ac6) con GitHub collegato alla sola repo `test`. Provato online con la chiave vera: elenco limitato a `test`; modifica proposta da GPT-OSS 120B, approvata, pull request aperta su un ramo separato con la sola riga prevista e ramo principale invariato. Trovato un difetto di lettura: un file non aperto veniva dato per privo dell'informazione. Corretto aprendo anche i file brevi delle repo piccole e dichiarando all'AI quali file sono aperti; la correzione è provata in locale, non ancora pubblicata. Non provati online: voce, iPhone, email diversa.
- 2026-12-25 [Claude] `GITHUB_TOKEN_REPO` era stata salvata su Expo in chiaro ed è comparsa nella sessione di lavoro di Claude: portata a Sensitive, da rigenerare prima di estenderla ad altre repo.
- 2026-12-25 [Claude] Gian ha confermato in chat l'unione e la pubblicazione della PR 5 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] PR 5 pubblicata (df04acd): lettura della repo `test` provata online con risposta corretta.
- 2026-12-25 [Claude] Memoria della struttura, chiesta da Gian: ricordi nel database, uguali per ogni AI, salvati solo dall'utente. Schermata per vederli, correggerli, copiarli e cancellarli. Provata con fornitori simulati; migrazione `0002_memoria.sql` da eseguire su Supabase prima della pubblicazione. Non provato: quanto bene le AI vere rispettano il formato delle proposte. Revisione indipendente non fatta.
- 2026-12-25 [Claude] Gian ha confermato in chat: tabella dei ricordi su Supabase, unione e pubblicazione della PR 6 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] PR 6 pubblicata (f13e43d) con la tabella `ricordi`; prova online della memoria con le AI vere ancora da fare.
- 2026-12-25 [Claude] Account con email e password, chiesti da Gian, e inviti per gli amici gestiti dall'app. Provati con Supabase simulato. Da fare prima della pubblicazione: `0003_inviti.sql` e hook `controlla_invito`. Revisione indipendente non fatta. Passo successivo deciso da Gian: app per iPhone.
- 2026-12-25 [Claude] Gian ha confermato in chat: inviti nel database, blocco delle registrazioni senza invito, unione e pubblicazione della PR 7 con la pagina sui dati a suo nome, senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] PR 7 pubblicata (21c3f2a) con inviti e hook attivi; minimo password a 8 anche su Supabase, confermato da Gian. Registrazione reale di un invitato non ancora provata.
- 2026-12-25 [Claude] Preparata l'app per iPhone: indirizzo del server nel profilo `testflight` e rinnovo dell'accesso al ritorno in primo piano. Il pacchetto iOS si compone; nessuna build firmata, nessuna prova su iPhone.
- 2026-12-25 [Claude] Gian ha confermato in chat l'unione della PR 8 (app per iPhone) senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Sito installabile dalla schermata Home: icona, nome e apertura a tutto schermo. Gian per ora non può usare il PC, quindi la build TestFlight aspetta. Non provato su un iPhone reale.
- 2026-12-25 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 9 (schermata Home) senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Schermata iniziale essenziale e Gemini sempre acceso per il solo proprietario, chiesti da Gian; tolta la scelta anche dalle impostazioni. Il motto è da scegliere.
- 2026-12-25 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 10 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Chat vuota con la sola sfera al centro, senza titolo né suggerimenti, chiesta da Gian; sfera centrata anche nell'accesso.
- 2026-12-25 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 11 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Microfono al posto delle onde nella chat, chiesto da Gian: un tocco registra, un tocco ferma e lascia il testo nella casella; la freccia invia anche durante la registrazione. Massimo due minuti, nessuna fine automatica per silenzio. La conversazione a voce con la sfera resta in Impostazioni. Provata con microfono simulato, non su iPhone.
- 2026-12-25 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 12 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Tolta dall'accesso la frase sul riconoscimento del dispositivo, chiesta da Gian.
- 2026-12-25 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 13 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Ricerca sul web per tutti, chiesta da Gian: Groq per primo, Tavily di riserva, fonti con collegamenti veri, tetti per persona, riuso per 3 ore delle domande uguali. Groq provato con la chiave vera fuori dall'app (programmi TV, Netflix, notizie, meteo); Tavily e il percorso completo provati solo con fornitori simulati. Da fare prima della pubblicazione: `0004_ricerca.sql`. Per la riserva servono `TAVILY_KEY` e la verifica `tavily:data`. Revisione indipendente non fatta.
- 2026-12-25 [Claude] Tavily provato con la chiave vera fuori dall'app: tre ricerche riuscite in meno di un secondo; programmi TV trovati, per meteo di domani e notizie di oggi solo pagine generiche o vecchie (l'AI ha detto di non sapere). Piano gratuito senza metodi di pagamento e consumo spento, verificato oggi. La chiave su Expo si chiama `TAVILY_KEY`.
- 2026-12-25 [Claude] Gian ha confermato in chat migrazione `0004_ricerca.sql`, unione e pubblicazione della PR 14 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Voce e interfaccia, chieste da Gian. Trascrizione: Whisper large v3 per primo e turbo di riserva, lingua italiana dichiarata, nomi propri presi dalla memoria, tolte le frasi inventate sul silenzio. La registrazione non si perde se la rete cade. Conversazione a voce: soglia che si adatta al rumore e ascolto che riprende dopo ogni risposta. Schermate: onda mentre si detta, risposte lunghe dall'inizio, chat per periodo, eliminazione in due tocchi, fonti toccabili, impostazioni a elenco, sfera che apre la voce. Provata nel browser con microfono e fornitori simulati, non su iPhone. Revisione indipendente non fatta.
- 2026-12-25 [Claude] Confronto della trascrizione con la chiave Groq vera e voce sintetica (ramo `prova/voce`). Nomi tecnici: prima quasi tutti sbagliati, ora giusti. Con rumore: prima scambiato per thailandese, ora italiano con due parole sbagliate. Voce bassissima: sbagliata prima e adesso. Silenzio: Whisper inventava «Grazie», ora non si invia. Non provata con una voce umana.
- 2026-12-25 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 15 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Tolto Mistral dal codice e dal collaudo, chiesto da Gian: la sua API richiede il pagamento a consumo.
- 2026-12-25 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 16 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Aggiunto Cloudflare Workers AI (piano Free) al posto di Mistral, chiesto da Gian: GPT-OSS 120B e 20B subito dopo Groq, Gemma 4 26B di riserva. Prova con la chiave vera fuori dall'app: questi tre hanno risposto bene in italiano; scartati GLM 4.7 Flash e Qwen3 30B. Prova con le chiavi vere attraverso il codice dell’app (workflow `Prova fornitori`): tutte le otto AI e la trascrizione hanno risposto; le tre di Cloudflare in meno di un secondo a una domanda breve. Si accende solo con `cloudflare:data` nelle verifiche. Revisione indipendente non fatta.
- 2026-12-25 [Claude] Gian ha confermato in chat unione, attivazione di Cloudflare su Expo e pubblicazione della PR 17 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-25 [Claude] Microfono che smetteva di funzionare, segnalato da Gian. Aggiunta una prova di uso intensivo con servizi finti: sulla versione pubblicata fallivano 7 prove su 12 (registrazioni buone scartate, schermo bloccato dopo un'interruzione, microfono rimasto acceso, doppia richiesta del microfono, domanda inviata due volte). Dopo la correzione passano tutte. Guasti di iOS imitati in Chrome: non ancora provato su un iPhone vero. Revisione indipendente non fatta.
- 2026-12-25 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 18 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-26 [Claude] Le AI sanno come funziona Gian AI (`src/server/guida.ts`), chiesto da Gian dopo una risposta imprecisa sul microfono: dicono solo ciò che l'app fa oggi, senza parlare di funzioni future. Dettatura riuscita su un iPhone vero secondo uno screenshot di Gian; uso ripetuto e ritorno da un'altra app ancora da confermare. Revisione indipendente non fatta.
- 2026-12-26 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 19 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-26 [Claude] Social e link, chiesti da Gian. Prova reale fuori dall'app: Tavily trova contenuti pubblici di Instagram, Facebook, TikTok, X, YouTube e LinkedIn, nessuno di Reddit; le pagine dei profili non si aprono; Groq su Reddit ha inventato citazioni. Ora i social passano da Tavily, i link si leggono e una risposta di Groq senza fonti si scarta. Non provati: il percorso completo nell'app con un account reale e la lettura di un link non social.
- 2026-12-26 [Claude] Gian ha confermato in chat unione e pubblicazione della PR 20 senza un'altra revisione. Vale solo per questa PR.
- 2026-12-26 [Claude] Banche dati pubbliche (`src/server/canali.ts`), chieste da Gian: libri, audiolibri, podcast, radio, modelli 3D, arte, studi, dati aperti, Wikipedia, Bluesky, Mastodon, forum, immagini libere, web del passato; siti ufficiali preferiti per leggi e archivi storici. 57 fonti provate dal vivo, 48 hanno risposto. Modulo provato dal vivo da GitHub Actions: 23 domande su 24 con risultati. La Wayback Machine ha dato l'elenco delle copie ma ha rifiutato la lettura del testo (429). Non provati: le fonti dal server di Expo e YouTube, che aspetta la chiave.
- 2026-12-26 [Claude] Orchestratore che impara, chiesto da Gian: riconosce l'argomento da sé, sceglie l'AI con l'esperienza raccolta, scarta le risposte difettose, le fa valutare da un'altra AI e conserva solo punteggi. Classifica visibile al proprietario. Esame reale di sei AI con 26 domande dalla risposta certa: Gemini 26, Gemma 23, GPT-OSS 120B 21, Qwen 19, GPT-OSS 20B 18; OpenRouter 8 su 8 risposte date, 5 mancate. Tutte le AI aperte hanno sbagliato domande sui funghi: su salute, leggi e natura ora si parte dal web quando la stima è bassa. In simulazione la distanza dalla migliore AI scende da 0,22 a 0,04 in 600 domande. Da eseguire: `0005_apprendimento.sql`. Non provati: il percorso con account e database reali e quanto il giudice sia preciso su domande vere. Revisione indipendente non fatta.
- 2026-12-26 [Claude] Creazioni, chieste da Gian: documenti Word e PDF, fogli Excel con formule, modelli 3D in 3MF e STL con anteprima, immagini con FLUX su Cloudflare. Nano Banana e Muse Image non sono gratuiti via API, quindi esclusi. File provati: Word ed Excel aperti con LibreOffice, 3MF e STL controllati con trimesh (chiusi e orientati bene). Provato nel browser con servizi finti. Non provati: condivisione su iPhone, stampa vera di un modello. Revisione indipendente non fatta.
- 2026-12-26 [Claude] Seconda prova delle creazioni con le AI vere: 14 file su 14 costruiti (10 modelli 3D, 2 fogli, 2 lettere) e 2 immagini. Un ingranaggio e due scatole erano ridisegnati da zero invece di usare il pezzo pronto: ora il pezzo giusto è indicato per nome e chi lo riscrive viene scartato. Quest'ultima correzione è provata solo con AI simulate. Non provati: stampa vera di un modello, condivisione dei file da iPhone. Revisione indipendente non fatta.
