export type TipoRicordo = 'regola' | 'fatto';
export type Ricordo = { id: number; tipo: TipoRicordo; testo: string };
/** Ricordo suggerito da un'AI. Con `id` sostituisce quello indicato, che diceva `prima`. */
export type RicordoProposto = { tipo: TipoRicordo; testo: string; id?: number; prima?: string };
export const RICORDO_MAX = 300;

const piano = (t: string) => t.toLocaleLowerCase('it').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const uguali = (a: string, b: string) => piano(a) === piano(b);

/** "Ricorda che…" è un ordine alla struttura: si esegue senza passare da nessuna AI. */
export function comandoRicorda(testo: string): { tipo: TipoRicordo; testo: string } | null {
  const m = /^\s*(?:gian ai[, ]+)?(?:ricorda|ricordati|memorizza|tieni a mente|segnati)(?:\s+(?:sempre\s+)?che\s+|\s*:\s*)([\s\S]+)$/i.exec(testo);
  // Con una domanda dentro, o su più righe, risponde l'AI.
  if (!m || /\?|\n/.test(m[1].trim())) return null;
  const t = m[1].trim();
  return { tipo: /\b(sempre|mai|preferisco|voglio|vorrei|rispondi\w*|evita\w*)\b/i.test(t) ? 'regola' : 'fatto', testo: t[0].toLocaleUpperCase('it') + t.slice(1) };
}

/** Un ricordo per riga: così si può incollare un elenco. */
export const dividi = (t: string) => t.split('\n').map((r) => r.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
