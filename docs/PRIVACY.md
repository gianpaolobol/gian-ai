# Dati e confini [Claude] — 2026-12-24

Ogni invio di dati riservati, voce, foto, descrizioni di immagini e ogni ricerca nata da una chat riservata ha un permesso della persona, uno per voce, acceso di partenza (decisione di Gian del 26/12/2026) e revocabile in Impostazioni, Permessi (`src/lib/consenso.ts`, migrazione 0009). Solo Gemini, che addestra, nasce spento. Tutto ciò che esce verso AI e motori passa da `src/server/invio.ts`, che toglie chiavi, password e link privati riconoscibili.

La conversazione vocale **non è locale**: solo la sintesi della voce personale avviene sul computer di Gian.

| Dato | Dove va | Cosa resta |
|---|---|---|
| Registrazione di una domanda | Server EAS, poi Groq per la trascrizione, se il permesso «voce» è acceso. I nomi propri dei ricordi partono solo se la memoria è accesa e Groq ha anche il permesso per i dati riservati | Gian AI non la salva. Per la conservazione presso Groq valgono i suoi termini |
| Testo di domande e risposte | Il fornitore del modello che risponde | Le chat, scritte e a voce, restano su Supabase come testo, associate all’account |
| Risposta da leggere con la voce personale | Computer di Gian, dal tunnel protetto | File temporaneo, cancellato subito |
| Campione e profilo della voce | Solo computer di Gian | Fino a `prepara.py elimina` |
| Parti di repository GitHub ammessi, solo se la domanda li riguarda | Groq, Cloudflare o OpenRouter. Mai Gemini, neppure nei turni successivi della stessa chat | Il testo letto non viene salvato. La risposta, che può citarlo, resta nella chat |
| Memoria: ricordi salvati dall'utente | Supabase. Quelli utili a una risposta vanno a Groq, Cloudflare o OpenRouter, anche quando si parte dal web. Solo per il proprietario, che lo ha deciso il 27/12/2026: anche a Gemini, che addestra, e alla ricerca di Groq | Fino a quando l'utente li cancella |
| Ricerca sul web | Groq (con Exa) riceve gli ultimi messaggi della chat, mai i ricordi (tranne quelli del proprietario, per sua scelta), e sceglie le parole da cercare. Tavily, di riserva, riceve l'ultima domanda senza recapiti né numeri lunghi, o le parole scelte dall'AI: i suoi termini ammettono l'addestramento. Mai nelle chat nate da GitHub | Per 3 ore l'impronta della domanda e la risposta trovata, senza testo della domanda né autore, solo per le domande che aprono una chat scritta |
| Tappe di una mappa | Dal dispositivo dell'utente, senza passare dal nostro server: nomi a Photon (komoot) e Nominatim (OpenStreetMap), coordinate a FOSSGIS per strada e altezze. Le tessere arrivano da OpenStreetMap, OpenTopoMap, EOX, Geoportale Nazionale, Regione Emilia-Romagna e IGN Spagna, che vedono l'indirizzo di rete | Le ultime 15 mappe, nel browser. Si cancellano con l'account |
| Password | Supabase, solo come impronta non reversibile | Fino all'eliminazione dell'account |
| Email degli invitati | Supabase, visibili solo al proprietario | Finché il proprietario non le toglie |
| Email | Supabase | Fino all'eliminazione dell'account |

- Gemini può usare i messaggi per l'addestramento: solo per il proprietario, acceso per sua scelta del 25/12/2026 e revocabile in Impostazioni, Permessi. Mai per gli invitati, né con fonti GitHub, file o altre app. Con i ricordi solo quelli del proprietario, dal 27/12/2026. Cloudflare dichiara di non addestrare sui messaggi. A OpenRouter si chiede di usare solo fornitori che non raccolgono i messaggi (`data_collection: deny`).
- I registri del server contengono id del modello e codice HTTP, mai testi, audio, email o chiavi.
- Eliminando l'account si cancellano chat, memoria e contatori.
- L'informativa per gli utenti è in `src/app/dati.tsx`, adatta alla prova con pochi amici invitati. Prima di un'apertura al pubblico va rivista da chi se ne occupa per mestiere, con un recapito del titolare.

## [Codex] Funzioni in collaudo, 29 dicembre 2026

Queste indicazioni si applicano quando la funzione corrispondente è disponibile.

| Funzione | Dati e destinazione | Limite |
|---|---|---|
| Revoca confermata, 0016 | Nuovi controlli su prenotazioni di modelli e ricerca, anche a risposta iniziata | Una richiesta già autorizzata può completarsi |
| Lettore di documenti | Nome ed estratto modificabile inviati con la chat ai fornitori ammessi | La lettura è parziale e il testo estratto può includere elementi invisibili |
| Schede, 0017 | Nome e note su Supabase, comprese le misure salvate | Una copia inviata in chat segue la conservazione di quella chat. Le esportazioni locali restano sul dispositivo |
| Dettatura su app abilitata | Audio temporaneo sul dispositivo, trascrizione tramite Groq | La modalità a schermo bloccato richiede una scelta per ogni registrazione. Durata massima dieci minuti |
| Chat locale del proprietario | Strata sul computer. Pagina e accesso online, ricordi da Supabase a ogni invio se attivati. Il piano si copia solo su conferma | Il sistema può sincronizzare gli appunti. Nessuna esecuzione automatica del piano |
