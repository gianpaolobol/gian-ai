import type { Aperta } from './estensione';

/**
 * Gian AI mostrata nel pannello della sua estensione per Chrome (cartella `estensione/`). Il ponte è con quella sola estensione:
 * l'identificativo nasce dalla chiave pubblica in `manifest.json` e nessun'altra può averlo. Un sito che mostrasse Gian AI in un riquadro non riceve nulla.
 */
export const ESTENSIONE = 'chrome-extension://heeaenkaoiibkdebdjoeidbnehiddokp';
const NIENTE = 'L’estensione non risponde. Chiudi e riapri il pannello di Gian AI.';
export const nelPannello = typeof window !== 'undefined' && window.parent !== window && window.location.ancestorOrigins?.length === 1 && window.location.ancestorOrigins[0] === ESTENSIONE;

function chiedi<T>(fa: 'leggi' | 'compila', dati: string | undefined, massimo: number): Promise<T | { ferma: string }> {
  if (!nelPannello) return Promise.resolve({ ferma: NIENTE });
  return new Promise((ok) => {
    const id = crypto.randomUUID(), fine = (r: T | { ferma: string }) => { clearTimeout(t); window.removeEventListener('message', ascolta); ok(r); };
    const ascolta = (ev: MessageEvent) => { if (ev.origin === ESTENSIONE && ev.source === window.parent && ev.data?.gianai === 1 && ev.data.id === id && ev.data.r && typeof ev.data.r === 'object') fine(ev.data.r); };
    const t = setTimeout(() => fine({ ferma: NIENTE }), massimo);
    window.addEventListener('message', ascolta); window.parent.postMessage({ gianai: 1, id, fa, dati }, ESTENSIONE);
  });
}
export const leggiAperta = () => chiedi<Aperta>('leggi', undefined, 15_000);
export const compilaAperta = (pacchetto: string) => chiedi<{ fatto?: string; ferma?: string }>('compila', pacchetto, 90_000);
