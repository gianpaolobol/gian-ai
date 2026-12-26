/** Il testo che l'utente legge prima di premere. Se cambiano destinatari o parole si alza la versione: nessun sì di prima vale più, nemmeno quello su Gemini. */
export const VERSIONE = 2;
/** Chi può ricevere dati riservati per rispondere. */
export const DATI = ['groq', 'cloudflare', 'openrouter'] as const;
/**
 * Ogni voce è un sì a parte, dato e tolto da sola:
 * - i nomi in `DATI`: quel fornitore riceve ricordi, file, GitHub, altre app e le chat che li contengono;
 * - `web`: nelle chat con dati riservati l'ultima domanda va ai motori di ricerca e agli archivi;
 * - `voce`: la registrazione va a Groq per essere trascritta;
 * - `foto`: le foto allegate si fanno leggere senza chiederlo ogni volta;
 * - `immagini`: la descrizione di un'immagine da creare va a Cloudflare;
 * - `gemini`: le chat senza dati riservati possono andare a Google, che le usa per addestrare. Solo il proprietario.
 */
export const PERMESSI = [...DATI, 'web', 'voce', 'foto', 'immagini', 'gemini'] as const;
export type Permesso = (typeof PERMESSI)[number];
export type Consenso = readonly string[];
export const NESSUNO: Consenso = [];

export const CONSENSO_DA_CHIEDERE = 'Per risponderti qui dovrei usare **dati riservati**: i tuoi ricordi, un file, GitHub, un’altra tua app oppure una chat che li contiene. **Non ho ancora mandato nulla alle AI.**\n\nSe premi il tasto, da ora in poi Groq, Cloudflare e OpenRouter ricevono ciò che serve per rispondere. Possono trovarsi fuori dall’Unione Europea. Secondo le loro condizioni non lo usano per addestrare.\n\nLo chiedo una volta sola. Puoi togliere anche un solo nome in Impostazioni, Permessi.';
export const CONSENSO_A_VOCE = 'Per usare i tuoi dati riservati mi serve un permesso. Apri la chat scritta, fammi una domanda e premi il tasto: basta una volta.';
export const WEB_DA_CHIEDERE = 'Per rispondere cercherei sul web, ma in questa chat ci sono **dati riservati**. **Non ho ancora cercato nulla.**\n\nSe premi «Va bene, cerca», da ora in poi in chat come questa la tua ultima domanda, senza recapiti, va a Groq, a Tavily o a un archivio pubblico. I ricordi e il resto della chat non partono. Tavily può usare le domande per addestrare.\n\nLo chiedo una volta sola. Puoi cambiare idea in Impostazioni, Permessi.';
export const VOCE_DA_CHIEDERE = 'Per trascrivere la tua voce mando la registrazione a Groq, che può trovarsi fuori dall’Unione Europea. Noi non la conserviamo. Finché non premi il tasto il microfono resta spento.';
export const IMMAGINI_DA_CHIEDERE = 'Per disegnare l’immagine mando la sua descrizione a Cloudflare. Può contenere parole di questa chat. Non ho ancora mandato nulla.';
