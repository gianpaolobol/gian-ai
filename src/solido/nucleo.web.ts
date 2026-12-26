import type { ManifoldToplevel } from 'manifold-3d';
import { costruisci } from './costruisci';
import { finisci, type Solido } from './esporta';
import { scrittaDa } from './scritta';

export const disponibile = true;
/** Il calcolo dei solidi (manifold-3d, Apache-2.0) pesa mezzo megabyte: si scarica solo quando serve un modello. */
let motore: Promise<ManifoldToplevel> | null = null;
const carica = () => (motore ??= (async () => {
  const m = await (new Function('u', 'return import(u)') as (u: string) => Promise<{ default: (o: object) => Promise<ManifoldToplevel> }>)('/motori/manifold.js');
  const k = await m.default({ locateFile: () => '/motori/manifold.wasm' }); k.setup(); return k;
})().catch((e) => { motore = null; throw e; }));

export async function solido(sorgente: string, carattere: () => Promise<ArrayBuffer>): Promise<Solido> {
  let k: ManifoldToplevel, scritta;
  try { k = await carica(); scritta = /\btext\s*\(/.test(sorgente) ? scrittaDa(await carattere()) : undefined; } catch { throw new Error('Non riesco a scaricare il motore 3D. Controlla la connessione e riprova.'); }
  try { return finisci(costruisci(sorgente, k, scritta)); }
  // La memoria del motore non si libera da sola: dopo un errore grave si riparte da zero.
  catch (e) { if ((e as { noto?: boolean }).noto) throw e; motore = null; throw new Error('Il modello non si costruisce: le forme non si combinano.'); }
}
