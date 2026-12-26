/** Limiti di ciò che si può scrivere e dettare, uguali per app e server. */
/** Caratteri di un messaggio, scheda del file allegato compresa. Il database ne accetta 40.000. */
export const TESTO_MAX = 36_000;
/** Dieci minuti: Groq concede gratis 30 minuti di audio all'ora per modello. */
export const DETTATURA_MS = 600_000;
/** Dieci minuti a 48 kbit/s sono 3,6 MB; il margine copre i telefoni che ignorano la qualità richiesta. */
export const AUDIO_MAX = 12_000_000;
