# Attivazione [Claude] — 2026-12-24

Tutto con piani gratuiti. Non inserire mai una carta di pagamento.

## 1. Supabase
I punti 1 e 2 sono fatti dal 24/12/2026: progetto `gian-ai`, `https://mjulvraybftmwihfgqzr.supabase.co`. Non rieseguire lo schema.

1. Crea un progetto gratuito su supabase.com, regione UE.
2. **SQL Editor** → incolla ed esegui, in ordine e una volta sola, i file di `server/supabase/migrations/`: `0001_iniziale.sql`, `0002_memoria.sql`, `0003_inviti.sql`, `0004_ricerca.sql`.
3. **Authentication → SMTP**: imposta un SMTP proprio. Il servizio incluso manda 2 email all'ora e solo ai membri del progetto. Con Gmail: `smtp.gmail.com`, porta 465, il tuo indirizzo e una *password per le app* di Google.
4. **Authentication → Email templates**: in *Confirm sign up* e in *Magic link or OTP* scrivi `Il tuo codice Gian AI è {{ .Token }}`. Nei progetti nuovi si può fare solo dopo il punto 3.
5. **Authentication → Hooks**: attiva *Before User Created* → Postgres → `public.controlla_invito`. In *Sign In / Providers → Email* lascia accesa la conferma dell'indirizzo e imposta la password minima a 8.
6. **Authentication → URL Configuration**: in *Site URL* metti l'indirizzo web dell'app.

## 2. Variabili su Expo (ambiente `production`)
Le tre chiavi (`GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_APIKEY`) devono avere visibilità **Sensitive**. Con *Secret* non arrivano a EAS Hosting. Fatto il 24/12/2026. Lo stesso vale per `CLOUDFLARE_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`, aggiunte il 25/12/2026.

| Nome | Valore |
|---|---|
| `FORNITORI_GRATUITI_VERIFICATI` | fornitori con fatturazione **spenta** e data del controllo, es. `groq:2026-12-24,openrouter:2026-12-24`. Vale 30 giorni, poi il fornitore si spegne finché non ripeti il controllo |
| `PROPRIETARIO_EMAIL` | la tua email di accesso |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | da Supabase → API keys (visibilità *Plain text*) |
| `SUPABASE_SECRET_KEY` | da Supabase → API keys (visibilità *Sensitive*) |
| `GITHUB_CONNETTORE` | `acceso` per usare GitHub; senza, letture, modifiche, repo, pubblicazioni e aggiornamento delle abilità restano spenti. Gian ha deciso di accenderlo nel primo rilascio (29/12/2026), conoscendo K1 |
| `GITHUB_TOKEN_REPO` | chiave GitHub *fine-grained* con Contents, Pull requests, Actions e Repository creation in lettura e scrittura; mai Administration, Workflows o Secrets (visibilità *Sensitive*). Fra le repo scelte serve anche `gian-ai` |
| `GITHUB_TOKEN_ABILITA` | chiave GitHub *fine-grained* con il solo permesso Contents in lettura, sul registro e sulle app da cui vengono le abilità (visibilità *Sensitive*) |
| `EXPO_TOKEN` | **non su Expo**: solo su GitHub, repo `gian-ai`, Settings → Environments → `pubblicazione` → segreti. È la chiave di un utente robot di Expo |
| `GITHUB_REPO_AMMESSI` | `tutte` = ogni repo del proprietario, anche futura (scelta di Gian del 26/12/2026); oppure gli ID numerici delle sole repo ammesse |
| `EXPO_PUBLIC_API_URL` | l'indirizzo web dell'app, per iOS e Android |

Controllo del 24/12/2026: Groq piano Free; OpenRouter credito 0 e nessuna transazione; Mistral credito 0, nessuna carta, ricarica automatica spenta. Gemini senza pagamenti attivi, confermato da Gian. **25/12/2026: Mistral è spento nel codice**, perché il piano Free non comprende più l'API e chiede il pagamento a consumo (non attivarlo). La variabile si imposta dopo la revisione indipendente.

**SambaNova (27/12/2026):** sospesa nel codice (`FORNITORI`), anche con la chiave. Se un giorno si riapre: si accende solo con `SAMBANOVA_KEY` e `sambanova:data` nelle verifiche, e solo se al conto non è collegato alcun pagamento. Se la registrazione chiede una carta ci si ferma.

Dove controllare la fatturazione: Groq → Billing (piano Free); Google AI Studio → progetto *Free tier*; OpenRouter → Credits mai acquistati; Cloudflare → Workers piano *Free*. Con *Workers Paid* i neuroni oltre i 10.000 al giorno si pagano: se il piano cambia, togliere `cloudflare` da `FORNITORI_GRATUITI_VERIFICATI`.

## 3. Pubblicazione web
Il repository è collegato al progetto Expo dal 24/12/2026: non serve alcun token. Dopo l'unione in `main`, da expo.dev → gian-ai → *Workflows* si avvia **Pubblica web**. Pubblica solo da `main` e solo in produzione: non esiste un'anteprima, che userebbe le stesse chiavi e lo stesso database.

## 3 bis. App per iPhone (TestFlight)
La prima volta serve un computer, perché Apple chiede l'accesso del proprietario. Le password si scrivono solo nella finestra del terminale.

1. Installa Node.js LTS e Git, poi clona il repository ed esegui `npm ci`.
2. Esegui `npx eas-cli@latest login`.
3. Esegui `npx eas-cli@latest build --platform ios --profile testflight --auto-submit` e accetta di riusare il certificato di distribuzione esistente.

L'app usa il server già online (`EXPO_PUBLIC_API_URL` nel profilo). Finita la build, compare in TestFlight dopo l'elaborazione di Apple. Non va sull'App Store: per quello serve un invio a parte.

## 4. Collaudo
Entra con l'email del proprietario → Impostazioni → **Prova i fornitori**.

## 5. Voce sul Gigabyte
1. Installa Git, Python 3.11 e ffmpeg. Clona il repository.
2. In PowerShell, da `server\voce`: `powershell -ExecutionPolicy Bypass -File installa.ps1`
3. `.\.venv\Scripts\python prepara.py profilo "C:\percorso\Nuova registrazione 3.m4a"`
4. `.\.venv\Scripts\python prepara.py prova` e ascolta `dati\prova.wav`.
5. Avvio: imposta `VOCE_TOKEN` (almeno 32 caratteri casuali) ed esegui `.\.venv\Scripts\python servizio.py`.
6. Per usarla fuori casa: Tailscale Funnel sulla porta 8765, poi su Expo `VOCE_URL` (indirizzo https) e lo stesso `VOCE_TOKEN` (*Sensitive*).

Revoca: `prepara.py elimina` cancella il profilo; senza profilo la voce non può più essere generata.

## Emergenza
Ferma tutta l'AI all'istante, da Supabase → SQL Editor: `update impostazioni set attivo = false;`

Dopo ogni modifica alle variabili Expo bisogna ripubblicare.
