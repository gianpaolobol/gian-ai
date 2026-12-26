import { costruisci } from './costruisci';
import { ErroreSolido } from './lingua';
import type { Risorse } from './rilievo';

/**
 * Esegue il modello senza costruire nulla: trova nomi sbagliati, misure mancanti e cicli senza fine in pochi millesimi,
 * anche sul server dove il motore 3D non può girare. Le forme sono finte; ciò che dipende dalla geometria si scopre sul dispositivo.
 */
const finta: any = new Proxy(function () {}, {
  apply: () => finta, construct: () => finta,
  get: (_, k) => (k === 'isEmpty' ? () => false : k === 'volume' || k === 'area' ? () => 1 : k === 'bounds' ? () => ({ min: [0, 0], max: [10, 10] }) : k === 'boundingBox' ? () => ({ min: [0, 0, 0], max: [10, 10, 10] }) : typeof k === 'symbol' ? undefined : finta),
});
export type Allegato = 'immagine' | 'solido' | 'disegno';
const PUNTI: [number, number][][] = [[[0, 0], [1, 0], [1, 1]]], GRIGLIA = { l: 2, h: 2, v: new Float32Array(4), soggetto: new Uint8Array(4).fill(1) };
/** Con un allegato si controlla anche che il modello usi quello giusto: un'immagine non si taglia come un STL. */
const FINTE: Record<Allegato, Risorse> = { immagine: { contorno: PUNTI, luce: GRIGLIA, profondita: GRIGLIA }, solido: { modello: { punti: new Float32Array(9), triangoli: new Uint32Array(3) } }, disegno: { disegno: PUNTI } };
export function erroreModello(sorgente: string, allegato?: Allegato): string | null {
  try { costruisci(sorgente, finta, (t, c) => ({ contorni: [[[0, 0], [1, 0], [1, 1]]], larghezza: t.length * c * 0.9 }), 250_000, allegato && FINTE[allegato]); return null; }
  catch (e) { return e instanceof ErroreSolido ? e.message : 'il modello non si costruisce'; }
}
