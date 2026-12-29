import { senzaSegreti } from '@/lib/segreti';
import { oscuraLink } from './ricerca';

/** Chiavi, password e link privati riconoscibili spariscono. Un segreto scritto come una parola qualunque non si riconosce. */
export const redigi = (t: string): string => oscuraLink(senzaSegreti(t));
/**
 * Il corpo di ogni richiesta a un'AI o a un motore di ricerca si scrive solo da qui: domanda, storia, ricordi, file, GitHub, altre app,
 * tentativi di riserva e giudizio passano tutti dalla stessa pulizia, appena prima di uscire. Restano intatti solo i punti di una foto.
 */
/** Unica eccezione alla pulizia: l'indirizzo che il proprietario ha incollato e chiesto di leggere. Va solo a chi legge la pagina, mai alle AI. */
export const corpoDelLink = (link: string): string => JSON.stringify({ urls: [link], extract_depth: 'basic', format: 'text' });
export const corpoSicuro = (x: unknown): string => JSON.stringify(x, (k, v) => (typeof v !== 'string' || (k === 'url' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(v)) ? v : redigi(v)));
