# Dati e confini [Claude] — 2026-12-24

La conversazione vocale **non è locale**: solo la sintesi della voce personale avviene sul computer di Gian.

| Dato | Dove va | Cosa resta |
|---|---|---|
| Registrazione di una domanda | Server EAS, poi Groq per la trascrizione. Con la memoria accesa Groq riceve anche i nomi propri presenti nei ricordi | Gian AI non la salva. Per la conservazione presso Groq valgono i suoi termini |
| Testo di domande e risposte | Il fornitore del modello che risponde | Le chat, scritte e a voce, restano su Supabase come testo, visibili solo all'utente |
| Risposta da leggere con la voce personale | Computer di Gian, dal tunnel protetto | File temporaneo, cancellato subito |
| Campione e profilo della voce | Solo computer di Gian | Fino a `prepara.py elimina` |
| Parti di repository GitHub ammessi, solo se la domanda li riguarda | Groq, Cloudflare o OpenRouter. Mai Gemini, neppure nei turni successivi della stessa chat | Il testo letto non viene salvato. La risposta, che può citarlo, resta nella chat |
| Memoria: ricordi salvati dall'utente | Supabase. Quelli utili a una risposta vanno a Groq, Cloudflare o OpenRouter. Mai a Gemini, neppure nei turni successivi della stessa chat | Fino a quando l'utente li cancella |
| Ricerca sul web | Groq (con Exa) riceve gli ultimi messaggi della chat, mai i ricordi, e sceglie le parole da cercare. Tavily, di riserva, riceve l'ultima domanda senza recapiti né numeri lunghi, o le parole scelte dall'AI: i suoi termini ammettono l'addestramento. Mai nelle chat nate da GitHub | Per 3 ore l'impronta della domanda e la risposta trovata, senza testo della domanda né autore, solo per le domande che aprono una chat scritta |
| Password | Supabase, solo come impronta non reversibile | Fino all'eliminazione dell'account |
| Email degli invitati | Supabase, visibili solo al proprietario | Finché il proprietario non le toglie |
| Email | Supabase | Fino all'eliminazione dell'account |

- Gemini può usare i messaggi per l'addestramento: solo per il proprietario, sempre acceso per sua scelta del 25/12/2026 e deciso dal server. Mai per gli invitati, né con memoria o fonti GitHub. Cloudflare dichiara di non addestrare sui messaggi. A OpenRouter si chiede di usare solo fornitori che non raccolgono i messaggi (`data_collection: deny`).
- I registri del server contengono id del modello e codice HTTP, mai testi, audio, email o chiavi.
- Eliminando l'account si cancellano chat, memoria e contatori.
- L'informativa per gli utenti è in `src/app/dati.tsx`, adatta alla prova con pochi amici invitati. Prima di un'apertura al pubblico va rivista da chi se ne occupa per mestiere, con un recapito del titolare.
