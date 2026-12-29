import { ErroreApi } from './contesto';

/**
 * L'interruttore di tutto ciò che parla con GitHub: letture, modifiche, nuove repo, pubblicazioni e aggiornamento delle abilità. Spento se non c'è scritto
 * `GITHUB_CONNETTORE=acceso`: le chiavi da sole non bastano. Motivo (K1, undicesima revisione): qui le repo si chiedono per nome, e fra il controllo
 * dell'identità e l'operazione quel nome può passare a un'altra repo. Resta spento finché le operazioni non sono legate all'identificativo della repo.
 */
export const githubAcceso = (env: Record<string, string | undefined> = process.env) => env.GITHUB_CONNETTORE?.trim() === 'acceso';
export const GITHUB_SPENTO = 'Il collegamento con GitHub è spento in questa versione. Nulla è stato letto o modificato.';
/** Prima di aprire il lavoro e prima di ogni invio: così una rotta nuova che se ne dimentica non esce lo stesso. */
export function esigiGithub() { if (!githubAcceso()) throw new ErroreApi(503, 'github_spento', GITHUB_SPENTO); }

/** Così comincia il testo con il solo elenco delle repo: chi risponde deve sapere che nessun file è aperto. */
export const ELENCO_REPO = 'Elenco delle repo GitHub dell’utente';
