# Rilascio del candidato PR 31 [Claude] — 2026-12-26

Nulla di questo elenco è stato eseguito in produzione. Ogni passo richiede il sì di Gian.

## Prima
1. Revisione finale di un'altra AI sullo SHA esatto, CI verde sullo stesso SHA.
2. PR 31 contiene le PR 29 e 30: si unisce solo la 31, le altre due si chiudono.
3. Su Expo: `MOTORE_3D` non deve esistere. Le altre variabili non cambiano. `FORNITORI_GRATUITI_VERIFICATI` è valida fino al 24/01/2027.
4. Costo: la pubblicazione con `Pubblica web` usa minuti del piano Expo. Si guarda Billing e si dice la stima prima di avviarla.

## Database (Supabase, SQL Editor)
1. `server/supabase/rilascio/copia.sql`. Il piano gratuito non ha backup ripristinabili: la copia sta in uno schema non esposto e si toglie entro 7 giorni.
2. `0007`, `0008` e `0009` **insieme, in una sola transazione**: `begin;`, i tre file, `commit;`. La 0009 usa una funzione della 0008. Se una fallisce non resta nulla.
3. `server/supabase/rilascio/verifica.sql`: sette righe, tutte `true`.

La versione online di oggi continua a funzionare anche con il database già aggiornato: prima si migra, poi si pubblica.

## Prova dopo la pubblicazione, con dati inventati
1. Proprietario: domanda normale; domanda con un ricordo inventato → compare la richiesta; sì → risponde; togliere il permesso → richiede.
2. Dettatura: prima volta chiede; dopo il sì trascrive. Immagine: chiede. Foto: chiede; con «non mandarla» rifiuta.
3. «Fai il modello 3D di questa foto»: risponde che non è disponibile.
4. Invitato: non vede Gemini, GitHub, abilità, né chat, ricordi e permessi di altri.
5. iPhone, Safari e schermata Home: microfono, tastiera, scorrimento. **Finora mai provato su un telefono vero.**
6. Supabase: `drop schema riserva cascade;` entro 7 giorni.

## Ritorno
1. Ripubblicare il commit `f1355c1`: funziona con il database nuovo.
2. Solo se serve, `server/supabase/ritorno/0007-0009.sql`: chat e ricordi restano, si perdono prove, permessi e lavori 3D.

## Cosa resta spento
| Funzione | Come |
|---|---|
| Oggetti 3D interi da foto | `MOTORE_3D` diversa da `acceso`: 503 prima di qualunque richiesta a Hugging Face, anche con le chiavi presenti |
| GitHub: lettura, modifiche, nuove repo, pubblicazione dei siti, aggiornamento delle abilità | `GITHUB_CONNETTORE` diversa da `acceso`: 503 prima di qualunque richiesta a GitHub, anche con le chiavi presenti. Le chiavi e i permessi non si toccano |
| Rilettura delle chat riservate con un'AI | `RILETTURA_RISERVATA` vuota |
| Gemini, che addestra sulle chat | spento per tutti tranne il proprietario, che l'ha scelto. Gli altri permessi sono accesi di partenza e si spengono in Impostazioni |

## Funzioni del proprietario che restano accese
- **GitHub**: acceso per decisione di Gian (K1, sotto). Legge, propone e, solo dopo «Approva», apre una pull request su un ramo nuovo. Mai sul ramo principale. I permessi reali delle chiavi si controllano su GitHub prima di pubblicare: il codice non li può vedere tutti.
- **Creare e pubblicare repo**: solo dopo il tasto, solo repo pubbliche per la pubblicazione.
- **Compilare i siti**: lo strumento non preme mai Salva e blocca l'invio dei moduli. Un sito che salva da solo mentre si scrive può registrare la modifica: è scritto nell'app e non si può impedire.

## API per altri programmi (PR 40 e 44) [Claude] — 2026-12-28
1. Prima si esegue la `0011`, poi si pubblica: senza, **non funziona quasi nulla**: chat, dettatura, voce, immagini, GitHub, modelli 3D, API ed eliminazione dell'account rispondono «non disponibile». È voluto: senza turno un account eliminato non fermerebbe ciò che è in corso.
2. Ritorno: prima si ripubblica un commit che non usa la `0011` (online oggi c'è `35b10e4`), poi si esegue `ritorno/0011.sql`. Si perdono chiavi, turni, conto del giorno e i legami delle proposte già controllate (le pull request aperte restano su GitHub).
3. Da provare online con dati inventati: `OPTIONS` rifiutata, `x-real-ip`, risposta intera e a pezzi, chiave annullata durante una risposta (deve passare da «in corso» ad «annullata»), programma chiuso a metà risposta.
4. Da provare online anche: `runTask` tiene viva la richiesta se si chiude l'app a metà risposta (in Supabase il turno deve risultare finito).

5. Con GitHub acceso, da provare subito con una repo di prova vuota: leggere una repo, proporre e approvare una modifica, aggiornare un'abilità. Cronometrare: dovrebbero essere più rapide di prima. Premere Approva due volte, chiudere la rete a metà e riprovare: deve nascere una pull request sola, dal ramo `gian-ai/` seguito da 24 lettere e numeri.
6. Una pagina aperta prima della pubblicazione usa ancora il codice vecchio: per GitHub, modifiche e abilità va ricaricata.

### Un turno rimasto aperto
Vale anche per GitHub, modelli 3D, giudizi, abilità, cantiere, collaudo e inviti.
Succede solo se un server muore a metà. L'app dice «Annullamento non confermato», oppure non elimina l'account: il silenzio non prova che abbia finito.
1. Supabase, SQL: `select id, visto_il from turni_api where not finito and visto_il < now() - interval '10 minutes';`
2. Expo, registri della pubblicazione: cercare quel codice (`[turno] <codice>`) e aprire la richiesta. Si prosegue **solo se risulta terminata** (conclusa, interrotta o in errore). Se non si trova o è in corso, si aspetta.
3. Supabase, SQL: `select fine_turno('<codice>');`. Poi nell'app si preme di nuovo «Verifica» o «Elimina definitivamente».

### Eliminazione con esito incerto
Se Supabase Auth non risponde, l'account resta bloccato e l'app chiede di ripetere: di solito basta. Se la persona cambia idea e l'account esiste ancora, si controlla nei registri di Auth che la richiesta di eliminazione sia finita con un errore, poi `delete from eliminazioni_account where utente = '<id>';`. Le chiavi annullate restano annullate.

### Le rinunce
`turni_rinunciati` cresce solo quando si perde la risposta di un'apertura: poche righe, senza dati della persona. Non serve pulirla. Se un giorno servisse, si tolgono solo le righe nate prima di una pubblicazione ormai sostituita e spenta su Expo: nessun server di allora può più spedire un'apertura. `delete from turni_rinunciati where dal < '<data di quella nuova>';`

## Primo rilascio limitato della PR 44 [Claude] — 2026-12-29
Undicesima revisione di ChatGPT (`fe44a7a2` su GIA-112): il rilascio limitato proposto teneva spenti GitHub e motore 3D. **Decisione di Gian del 29/12/2026, dopo che gli è stato descritto il rischio K1: «GITHUB DEVE ESSERE ACCESO».** Il motore 3D resta spento. Nulla di ciò che segue è stato eseguito: ogni passo chiede il sì di Gian.

### Prima
1. Su Expo `GITHUB_CONNETTORE=acceso`, da impostare al momento della pubblicazione; `MOTORE_3D` non deve esistere. Le chiavi di GitHub restano dove sono. Prima di attivare il collegamento applicare i controlli K1 qui sotto. Non rinominare, sostituire o trasferire la proprietà di una repo mentre Gian AI ci lavora.
2. Qualifica in ambienti isolati, mai sul database vero: `npm run test:sql` (PostgreSQL 16, sessioni insieme) e il workflow «Prova Supabase» (Auth, API e ruoli veri di Supabase dentro GitHub Actions, gratis e senza chiavi reali).
3. Il workflow prova: account solo su invito, versione di oggi prima e dopo la migrazione, funzioni nuove viste dall'API, due ospiti separati, due copie del server, chiave annullata e account eliminato durante una risposta, app chiusa a metà, fornitore che chiede di pagare, ritorno. Restano da provare solo online: EAS Hosting (`runTask` vero), GitHub vero, Safari e telefoni.

### Database vero, con l'app online ancora vecchia
1. In una sola transazione: `begin;`, `rilascio/copia-0011.sql`, `0010`, `0011`, `rilascio/controllo-0011.sql`, `commit;`. Le scritture aspettano qualche secondo; se un solo dato cambia si annulla tutto. 2. `rilascio/verifica-0011.sql`: cinque righe, tutte `true`. 3. Solo dopo si pubblica.

### Se mancano o sono cambiati dei dati
`rilascio/ripristino-0011.sql`: solo per dati persi davvero e con il sì di Gian. Riporta profili, chat, messaggi e ricordi ai valori della copia, tutto o niente. Mai inviti e permessi: potrebbe riaccendere ciò che è stato revocato. Ciò che è nato dopo resta; ricompare anche ciò che una persona ha cancellato dopo la copia. Provato su PostgreSQL 16 temporaneo con righe cancellate e rovinate, prima e dopo il ritorno. La copia sta nello stesso database: non protegge da un guasto di Supabase. Contatori d'uso e voti delle AI non si ripristinano.

### Ritorno
Prima si ripubblica `35b10e4`, poi `ritorno/0011.sql` e `ritorno/0010.sql`. Si perdono chiavi dei programmi, conti dell'API, turni e legami delle proposte. Chat e ricordi restano. `riserva_0011` si toglie entro 7 giorni.

### [Codex] K1 · Proprietà del repository durante il lavoro

La #63 usa l’ID numerico del repository dopo la verifica della scheda GitHub. Se il nome viene assegnato a un altro repository, l’operazione continua a riferirsi all’ID verificato. Anche la pubblicazione dei siti è legata a un preciso commit con `versioneAmmessa`.

**Non trasferire la proprietà durante il lavoro.** Un repository trasferito conserva l’ID. Il controllo iniziale sul proprietario non garantisce che una richiesta già autorizzata venga respinta dopo un trasferimento. Per trasferire una repo, interrompere le nuove attività e attendere che le operazioni in corso siano concluse. Verificare di nuovo proprietario e autorizzazioni prima di riprendere.

**Prima di abilitare il connettore della nuova versione** serve una verifica del vincolo imposto da GitHub sull’accesso alla risorsa. Con autorizzazione di Gian, usare esclusivamente un repository di prova con dati sintetici e controllare che i permessi effettivi non consentano letture o scritture dopo il passaggio a un proprietario non autorizzato. Se la verifica manca o fallisce, non procedere all’abilitazione. Registrare solo l’esito e il perimetro verificato, senza dati riservati. Il via libera al merge non costituisce autorizzazione ad attivare il servizio.
