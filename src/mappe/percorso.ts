import { identita } from '@/lib/identita';
import type { Mezzo, Punto } from './formato';
import { ALTEZZE, ErroreMappa, PERCORSI, perIdentita } from './servizi';

export type Percorso = {
  linea: Punto[];
  /** Metri fra una tappa e la successiva. */
  tratti: number[];
  metri: number;
  secondi: number;
  salita: number | null;
  discesa: number | null;
};

/** Formato compatto delle linee usato da OSRM e Valhalla. */
export function decodifica(testo: string, cifre = 5): Punto[] {
  const punti: Punto[] = [], f = 10 ** cifre;
  let i = 0, lat = 0, lon = 0;
  const numero = () => {
    let v = 0, s = 0, b: number;
    do { b = testo.charCodeAt(i++) - 63; v |= (b & 31) << s; s += 5; } while (b >= 32 && i < testo.length);
    return v & 1 ? ~(v >> 1) : v >> 1;
  };
  while (i < testo.length) { lat += numero(); lon += numero(); punti.push([lat / f, lon / f]); }
  return punti;
}

/** Salita e discesa. I piccoli saltelli dell'altimetria non sono salite: si contano solo i cambi di almeno 5 metri. */
export function dislivello(quote: number[]): { salita: number; discesa: number } {
  let salita = 0, discesa = 0, base = quote[0] ?? 0;
  for (const q of quote) {
    if (Math.abs(q - base) < 5) continue;
    if (q > base) salita += q - base; else discesa += base - q;
    base = q;
  }
  return { salita: Math.round(salita), discesa: Math.round(discesa) };
}

/** In montagna le mappe calcolano il tempo come in piano: mezz'ora in più ogni 300 metri di salita. */
export const tempo = (p: Percorso, mezzo: Mezzo) => p.secondi + (mezzo === 'piedi' && p.salita ? p.salita * 6 : 0);

const PROFILI = { piedi: 'routed-foot/route/v1/foot', bici: 'routed-bike/route/v1/bike', auto: 'routed-car/route/v1/driving' };

async function altezze(linea: Punto[], chi = identita()): Promise<number[] | null> {
  const chiedi = perIdentita(chi);
  const passo = Math.max(1, Math.ceil(linea.length / 400));
  const shape = linea.filter((_, i) => i % passo === 0 || i === linea.length - 1).map(([lat, lon]) => ({ lat, lon }));
  const r = await chiedi(ALTEZZE, { method: 'POST', body: JSON.stringify({ shape }) });
  const quote = Array.isArray(r?.height) ? r.height.filter((x: unknown) => typeof x === 'number') : [];
  return quote.length === shape.length ? quote : null;
}

export async function calcolaPercorso(punti: Punto[], mezzo: Mezzo, chi = identita()): Promise<Percorso | null> {
  const chiedi = perIdentita(chi);
  if (mezzo === 'nessuno' || punti.length < 2) return null;
  const tappe = punti.map(([lat, lon]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';');
  const r = await chiedi(`${PERCORSI}/${PROFILI[mezzo]}/${tappe}?overview=full&geometries=polyline&steps=false`);
  const via = r?.routes?.[0];
  if (r?.code !== 'Ok' || typeof via?.geometry !== 'string') throw new ErroreMappa(r ? 'Non c’è una strada che unisce queste tappe.' : 'Il calcolo del percorso ora non risponde. Riprova fra poco.');
  const linea = decodifica(via.geometry);
  // In auto il dislivello non interessa: una richiesta in meno.
  const quote = mezzo === 'auto' ? null : await altezze(linea, chi);
  return { linea, tratti: via.legs.map((l: any) => l.distance), metri: via.distance, secondi: via.duration, ...(quote ? dislivello(quote) : { salita: null, discesa: null }) };
}
