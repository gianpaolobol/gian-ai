import { senzaSegreti } from './segreti';

/**
 * 3D Builds è una funzione dell'app Claude (beta dal 21/12/2026, piani Pro, Max e Ultra). Non risulta un'API: Gian AI non può usarla da sola.
 * Qui si prepara soltanto la richiesta; la invia l'utente, dal suo account Claude, dopo averla letta.
 */
const MASSIMO = 1_500;
export function richiestaClaude(titolo: string, chiesta: string, misure?: { x: number; y: number; z: number } | null, allegato = false): string {
  const cifra = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
  const dopo = [misure && `Misure della prima versione: ${cifra(misure.x)} × ${cifra(misure.y)} × ${cifra(misure.z)} mm.`, allegato && 'Allego anche il file di partenza.', 'Lo stampo in 3D: controlla che si possa stampare e dimmi cosa non hai potuto verificare.'].filter(Boolean).join('\n');
  const prima = `Usa 3D Builds per progettare: ${titolo}.`, t = senzaSegreti(chiesta).replace(/\s+/g, ' ').trim(), spazio = MASSIMO - prima.length - dopo.length - 20;
  return [prima, t && `Richiesta: ${t.length > spazio ? `${t.slice(0, Math.max(0, spazio - 1))}…` : t}`, dopo].filter(Boolean).join('\n');
}
export const linkClaude = (richiesta: string) => `https://claude.ai/new?q=${encodeURIComponent(richiesta)}`;
