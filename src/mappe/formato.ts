/**
 * Il blocco MAPPA, così come lo scrive qualunque AI: solo nomi di luoghi, mai coordinate o distanze.
 *
 *   zona: Vergato, Bologna
 *   mezzo: piedi
 *   km: 12
 *   tappa: Stazione | Partenza
 *   tappa: Chiesa di Riola
 *
 * `km` è la lunghezza che ha detto l'utente: serve a capire se i luoghi trovati sono quelli giusti.
 * I punti e la strada li trova l'app su OpenStreetMap: un'AI che scrive coordinate a memoria le sbaglia.
 */
export type Mezzo = 'piedi' | 'bici' | 'auto' | 'nessuno';
export type Punto = [lat: number, lon: number];
export type Tappa = { luogo: string; nota: string };
export type Itinerario = { zona: string; mezzo: Mezzo; tappe: Tappa[]; km?: number };

export const MASSIMO_TAPPE = 25;
const MEZZI: [RegExp, Mezzo][] = [
  [/^(a )?pied|^cammin|^trek|^escurs|^corsa/i, 'piedi'],
  [/^(in )?bici|^ciclo|^mtb|^mountain/i, 'bici'],
  [/^(in )?(auto|macchina|moto|camper|furgone)/i, 'auto'],
  [/^nessun|^solo punti|^-+$/i, 'nessuno'],
];

/** `testo` è ciò che l'utente vede: niente numero d'ordine, chilometri o trattini rimasti dalla lista di partenza. */
const ripulisci = (testo: string) =>
  testo
    .replace(/^\s*(\d{1,2}[.)]|[-*•])\s+/, '')
    .replace(/[\s,;–—-]*\(?\bkm\b[.:]?\s*~?\d+([.,]\d+)?\)?\s*$/i, '')
    .replace(/[\s,;–—-]*\(?~?\d+([.,]\d+)?\s*km\)?\s*$/i, '')
    .replace(/[*_`"«»<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export function leggiItinerario(corpo: string): Itinerario | { errore: string } {
  const tappe: Tappa[] = [];
  let zona = '';
  let mezzo: Mezzo | null = null, km: number | undefined;
  for (const riga of corpo.split('\n')) {
    const m = /^\s*[-*]?\s*(zona|mezzo|km|tappa|luogo|partenza|arrivo)\s*\d*\s*:\s*(.+)$/i.exec(riga);
    if (!m) {
      if (riga.trim()) return { errore: `riga non capita: «${riga.trim().slice(0, 60)}». Sono ammesse solo zona, mezzo, km e tappa` };
      continue;
    }
    const chiave = m[1].toLowerCase();
    if (chiave === 'zona') zona = ripulisci(m[2]).slice(0, 120);
    else if (chiave === 'km') { const n = Number(/\d+([.,]\d+)?/.exec(m[2])?.[0].replace(',', '.')); if (n > 0 && n < 5_000) km = n; }
    else if (chiave === 'mezzo') {
      mezzo = MEZZI.find(([r]) => r.test(m[2].trim()))?.[1] ?? null;
      if (!mezzo) return { errore: 'mezzo può essere piedi, bici, auto o nessuno' };
    } else {
      const [luogo, ...nota] = m[2].split('|');
      const tappa = { luogo: ripulisci(luogo).slice(0, 120), nota: ripulisci(nota.join(' ')).slice(0, 60) };
      if (chiave !== 'tappa' && chiave !== 'luogo' && !tappa.nota) tappa.nota = chiave === 'partenza' ? 'Partenza' : 'Arrivo';
      if (tappa.luogo) tappe.push(tappa);
    }
  }
  if (!tappe.length) return { errore: 'manca almeno una riga tappa' };
  if (tappe.length > MASSIMO_TAPPE) return { errore: `al massimo ${MASSIMO_TAPPE} tappe` };
  return { zona, mezzo: tappe.length < 2 ? 'nessuno' : (mezzo ?? 'piedi'), tappe, ...(km ? { km } : {}) };
}

export const erroreItinerario = (corpo: string): string | null => {
  const r = leggiItinerario(corpo);
  return 'errore' in r ? r.errore : null;
};

/** «44.49, 11.34»: coordinate scritte dall'utente. */
export function coordinate(testo: string): Punto | null {
  const m = /^\s*(-?\d{1,2}[.,]\d{3,})\s*[,;/ ]\s*(-?\d{1,3}[.,]\d{3,})\s*$/.exec(testo);
  if (!m) return null;
  const [lat, lon] = [m[1], m[2]].map((x) => Number(x.replace(',', '.')));
  return Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? [lat, lon] : null;
}

/** Metri in linea d'aria. */
export function distanza(a: Punto, b: Punto): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
