import { chiaveLocale } from '@/lib/identita';
import type { Percorso } from './percorso';
import type { Trovato } from './luoghi';

/** Le mappe già costruite restano sul dispositivo: riaprire una chat non richiede di nuovo gli stessi luoghi. */
export type Conservata = { luoghi: (Trovato | null)[]; percorso: Percorso | null };
const DOVE = 'gian-ai-mappe', MASSIMO = 15;

const tutte = (): [string, Conservata][] => {
  try { const v = JSON.parse(globalThis.localStorage?.getItem(chiaveLocale(DOVE)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
};
export const ritrova = (chiave: string): Conservata | null => tutte().find(([k]) => k === chiave)?.[1] ?? null;
export function conserva(chiave: string, v: Conservata): void {
  const altre = tutte().filter(([k]) => k !== chiave);
  // Se lo spazio è poco si lasciano andare le più vecchie, fino a rinunciare.
  for (let n = MASSIMO - 1; n >= 0; n = n > 3 ? Math.floor(n / 2) : n - 1) {
    try { globalThis.localStorage?.setItem(chiaveLocale(DOVE), JSON.stringify([[chiave, v], ...altre.slice(0, n)])); return; } catch { /* spazio finito */ }
  }
}
export const svuotaMappe = () => { try { globalThis.localStorage?.removeItem(chiaveLocale(DOVE)); } catch { /* non c'è */ } };
