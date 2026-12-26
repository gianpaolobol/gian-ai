import { costruisci } from './costruisci';
import { ErroreSolido } from './lingua';

/**
 * Esegue il modello senza costruire nulla: trova nomi sbagliati, misure mancanti e cicli senza fine in pochi millesimi,
 * anche sul server dove il motore 3D non può girare. Le forme sono finte; ciò che dipende dalla geometria si scopre sul dispositivo.
 */
const finta: any = new Proxy(function () {}, {
  apply: () => finta, construct: () => finta,
  get: (_, k) => (k === 'isEmpty' ? () => false : k === 'volume' || k === 'area' ? () => 1 : k === 'bounds' ? () => ({ min: [0, 0], max: [10, 10] }) : k === 'boundingBox' ? () => ({ min: [0, 0, 0], max: [10, 10, 10] }) : typeof k === 'symbol' ? undefined : finta),
});
export function erroreModello(sorgente: string): string | null {
  try { costruisci(sorgente, finta, (t, c) => ({ contorni: [[[0, 0], [1, 0], [1, 1]]], larghezza: t.length * c * 0.9 }), 250_000); return null; }
  catch (e) { return e instanceof ErroreSolido ? e.message : 'il modello non si costruisce'; }
}
