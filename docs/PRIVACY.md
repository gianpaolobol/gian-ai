# Dati e confini [Claude] — 2026-12-24

La conversazione vocale **non è locale**: solo la sintesi della voce personale avviene sul computer di Gian.

| Dato | Dove va | Cosa resta |
|---|---|---|
| Registrazione di una domanda | Server EAS, poi Groq per la trascrizione | Gian AI non la salva. Per la conservazione presso Groq valgono i suoi termini |
| Testo di domande e risposte | Il fornitore del modello che risponde | Le chat scritte restano su Supabase, visibili solo all'utente; quelle a voce non vengono salvate |
| Risposta da leggere con la voce personale | Computer di Gian, dal tunnel protetto | File temporaneo, cancellato subito |
| Campione e profilo della voce | Solo computer di Gian | Fino a `prepara.py elimina` |
| Email | Supabase | Fino all'eliminazione dell'account |

- Mistral e Gemini possono usare i messaggi per l'addestramento: servono solo a chi ha dato il consenso. Gemini solo al proprietario.
- I registri del server contengono id del modello e codice HTTP, mai testi, audio, email o chiavi.
- Eliminando l'account si cancellano chat e contatori.
- Prima di aprire l'app ad altri serve un'informativa vera e propria, approvata da Gian.
