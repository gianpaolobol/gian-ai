/** Il testo che l'utente legge prima di premere. Se cambiano destinatari o parole si alza la versione: il sì di prima non vale più. */
export const VERSIONE = 1;
/** `web` = motori di ricerca (Groq e Tavily) e archivi pubblici: ricevono solo l'ultima domanda, ripulita. */
export const DESTINATARI = ['groq', 'cloudflare', 'openrouter', 'web'] as const;
export const CONSENSO_DA_CHIEDERE = 'Per risponderti qui dovrei usare **dati riservati**: i tuoi ricordi, un file, GitHub, un’altra tua app oppure una chat che li contiene. **Non ho ancora mandato nulla alle AI.**\n\nSe premi il tasto, da ora in poi:\n\n- Groq, Cloudflare e OpenRouter ricevono ciò che serve per rispondere. Possono trovarsi fuori dall’Unione Europea. Secondo le loro condizioni non lo usano per addestrare.\n- I motori di ricerca ricevono solo la tua ultima domanda.\n\nLo chiedo una volta sola. Puoi cambiare idea in Impostazioni, Memoria.';
export const CONSENSO_A_VOCE = 'Per usare i tuoi ricordi mi serve un permesso. Apri la chat scritta, fammi una domanda e premi il tasto: basta una volta.';
export type Consenso = { destinatari: string[]; addestra: string[] };
export const NESSUNO: Consenso = { destinatari: [], addestra: [] };
