import { identita, verifica } from '@/lib/identita';
import { senzaSegreti } from '@/lib/segreti';

/**
 * Servizi gratuiti della comunità OpenStreetMap, chiamati dal dispositivo dell'utente: niente chiavi, niente costi, niente passaggi dal nostro server.
 * Provati dal vivo il 27/12/2026 (ramo `prova/mappe`). Condizioni da rispettare:
 * - Nominatim: al massimo una richiesta al secondo, niente ricerca mentre si scrive, risultati conservati, attribuzione.
 *   https://operations.osmfoundation.org/policies/nominatim/
 * - Photon (komoot): uso ragionevole. https://photon.komoot.io
 * - Percorsi FOSSGIS: una richiesta al secondo, attribuzione e collegamento a «correggi la mappa». https://routing.openstreetmap.de/about.html
 * - Tessere OpenStreetMap: attribuzione visibile, mai scaricare zone intere. https://operations.osmfoundation.org/policies/tiles/
 * Il browser manda da sé l'indirizzo del sito, che è il modo richiesto per farsi riconoscere.
 */
export const PHOTON = 'https://photon.komoot.io/api/';
export const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
export const PERCORSI = 'https://routing.openstreetmap.de';
export const ALTEZZE = 'https://valhalla1.openstreetmap.de/height';

const PAUSA = 1_100;
const libero = new Map<string, number>();

/** Una richiesta al secondo per servizio, in tutta l'app: anche con più mappe aperte insieme. */
async function turno(servizio: string): Promise<void> {
  const quando = Math.max(Date.now(), libero.get(servizio) ?? 0);
  libero.set(servizio, quando + PAUSA);
  const attesa = quando - Date.now();
  if (attesa > 0) await new Promise((ok) => setTimeout(ok, attesa));
}

export class ErroreMappa extends Error {}

/** `null` = il servizio non risponde o rifiuta. Un risultato vuoto è un'altra cosa e torna così com'è. */
export const perIdentita = (chi = identita()) => async (indirizzo: string, init: RequestInit = {}): Promise<any | null> => {
  verifica(chi);
  await turno(new URL(indirizzo).host);
  verifica(chi);
  const c = new AbortController(), ferma = () => c.abort();
  const limite = setTimeout(ferma, 15_000);
  chi.signal.addEventListener('abort', ferma);
  try {
    const r = await fetch(indirizzo, { ...init, signal: c.signal });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(limite);
    chi.signal.removeEventListener('abort', ferma);
  }
};

/** Il nome di un luogo esce dal dispositivo: le chiavi riconoscibili no. */
export const parole = (testo: string) => encodeURIComponent(senzaSegreti(testo).slice(0, 200));
