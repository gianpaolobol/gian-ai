/** Si alza quando cambiano destinatari o significato di una voce: le scelte scritte con un'altra versione non si leggono più come scelte. */
export const VERSIONE = 3;
/** Chi può ricevere dati riservati per rispondere. */
export const DATI = ['groq', 'cloudflare', 'openrouter'] as const;
/**
 * Ogni voce è un sì a parte, dato e tolto da sola:
 * - i nomi in `DATI`: quel fornitore riceve ricordi, file, GitHub, altre app e le chat che li contengono;
 * - `web`: nelle chat con dati riservati le ultime domande vanno ai motori di ricerca e agli archivi;
 * - `voce`: la registrazione va a Groq per essere trascritta;
 * - `foto`: le foto allegate si fanno leggere senza chiederlo ogni volta;
 * - `immagini`: la descrizione di un'immagine da creare va a Cloudflare;
 * - `gemini`: le chat, anche con i ricordi (decisione di Gian del 27/12/2026), possono andare a Google, che le usa per addestrare. Solo il proprietario.
 */
export const PERMESSI = [...DATI, 'web', 'voce', 'foto', 'immagini', 'gemini'] as const;
/**
 * Decisione di Gian del 26/12/2026: nessuna richiesta mentre si usa l'app. Tutto è acceso di partenza, è scritto in «Come usiamo i tuoi dati» e
 * ognuno spegne ciò che vuole in Impostazioni, Permessi. Resta fuori `gemini`, che addestra: si accende solo con una scelta.
 */
export const DI_PARTENZA: Consenso = PERMESSI.filter((x) => x !== 'gemini');
export type Permesso = (typeof PERMESSI)[number];
export type Consenso = readonly string[];
export const NESSUNO: Consenso = [];

export const CONSENSO_DA_CHIEDERE = 'Per risponderti qui dovrei usare **dati riservati**: i tuoi ricordi, un file, GitHub, un’altra tua app oppure una chat che li contiene. **Non ho ancora mandato nulla alle AI.**\n\nSe premi il tasto, da ora in poi Groq, Cloudflare e OpenRouter ricevono ciò che serve per rispondere. Possono trovarsi fuori dall’Unione Europea. Secondo le loro condizioni non lo usano per addestrare.\n\nLi hai spenti in Impostazioni, Permessi: il tasto li riaccende.';
export const CONSENSO_A_VOCE = 'Hai spento i permessi per i dati riservati. Li riaccendi in Impostazioni, Permessi.';
export const WEB_DA_CHIEDERE = 'Per rispondere cercherei sul web, ma in questa chat ci sono **dati riservati**. **Non ho ancora cercato nulla.**\n\nSe premi «Va bene, cerca», da ora in poi in chat come questa le tue ultime domande, senza recapiti, vanno a Groq, a Tavily o a un archivio pubblico. I ricordi e le risposte non partono. Tavily può usare le domande per addestrare.\n\nL’hai spento in Impostazioni, Permessi: il tasto lo riaccende.';
export const VOCE_DA_CHIEDERE = 'Per trascrivere la tua voce mando la registrazione a Groq, che può trovarsi fuori dall’Unione Europea. Noi non la conserviamo. Finché non premi il tasto il microfono resta spento.';
export const IMMAGINI_DA_CHIEDERE = 'Per disegnare l’immagine mando la sua descrizione a Cloudflare. Può contenere parole di questa chat. Non ho ancora mandato nulla.';
