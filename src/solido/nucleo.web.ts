import type { ManifoldToplevel } from 'manifold-3d';
import { costruisci } from './costruisci';
import { pixel, ritrovaAllegato } from '@/lib/allegati';
import type { Allegato } from '@/lib/opere';
import { finisci, type Maglia, type Solido } from './esporta';
import { leggi3mf, leggiStl } from './importa';
import { ErroreSolido } from './lingua';
import { USA, contornoDi, luceDi, type Risorse } from './rilievo';
import { scrittaDa } from './scritta';

export const disponibile = true;
/** Il calcolo dei solidi (manifold-3d, Apache-2.0) pesa mezzo megabyte: si scarica solo quando serve un modello. */
let motore: Promise<ManifoldToplevel> | null = null;
export const carica = () => (motore ??= (async () => {
  const m = await (new Function('u', 'return import(u)') as (u: string) => Promise<{ default: (o: object) => Promise<ManifoldToplevel> }>)('/motori/manifold.js');
  const k = await m.default({ locateFile: () => '/motori/manifold.wasm' }); k.setup(); return k;
})().catch((e) => { motore = null; throw e; }));

/** Prepara solo ciò che il modello nomina davvero: la profondità scarica un motore da 59 MB. */
async function risorse(sorgente: string, a: Allegato | null): Promise<Risorse> {
  const r: Risorse = {}, chiede = (k: keyof typeof USA) => USA[k].test(sorgente); if (!a) return r;
  const f = (chiede('contorno') || chiede('luce') || chiede('profondita') || chiede('modello') || chiede('disegno')) ? await ritrovaAllegato(a.id) : null;
  if (!f) { if (Object.values(USA).some((x) => x.test(sorgente))) throw new ErroreSolido(`«${a.nome}» non è più su questo dispositivo: allegalo di nuovo`); return r; }
  if (a.tipo === 'immagine') {
    if (chiede('contorno')) r.contorno = contornoDi(await pixel(f.dati, 1_200)); if (chiede('luce')) r.luce = luceDi(await pixel(f.dati, 1_200));
    if (chiede('profondita')) try { r.profondita = await (await import('./profondita')).profonditaDi(await pixel(f.dati, 800)); } catch (e) { throw new ErroreSolido((e as Error).message === 'vuota' ? 'in questa foto non riconosco nessuna profondità' : 'non riesco a preparare la profondità: serve una buona connessione la prima volta'); }
  }
  if (a.tipo === 'solido' && chiede('modello')) r.modello = maglia(f.nome, f.dati);
  if (a.tipo === 'disegno' && chiede('disegno')) { const { apriDisegno } = await import('@/vettori/nucleo'), { segni, unitaDi } = await import('@/vettori/cad'), d = await apriDisegno(f.nome, f.dati), k = ({ m: 1_000, cm: 10, dm: 100, pollici: 25.4, piedi: 304.8 } as Record<string, number>)[unitaDi(d)] ?? 1, c = segni(d).flatMap((x) => (x.t === 'linea' && x.p.length > 2 && (x.chiusa || Math.hypot(x.p[0][0] - x.p.at(-1)![0], x.p[0][1] - x.p.at(-1)![1]) < 1e-6) ? [x.p.map((p) => [p[0] * k, p[1] * k] as [number, number])] : [])); if (!c.length) throw new ErroreSolido('nel disegno non ci sono linee chiuse da estrudere'); r.disegno = c; }
  return r;
}
export const maglia = (nome: string, dati: Uint8Array): Maglia => (/\.3mf$/i.test(nome) ? leggi3mf(dati) : leggiStl(dati));

export async function solido(sorgente: string, carattere: () => Promise<ArrayBuffer>, allegato: Allegato | null = null): Promise<Solido> {
  let k: ManifoldToplevel, scritta;
  try { k = await carica(); scritta = /\btext\s*\(/.test(sorgente) ? scrittaDa(await carattere()) : undefined; } catch { throw new Error('Non riesco a scaricare il motore 3D. Controlla la connessione e riprova.'); }
  const mezzi = await risorse(sorgente, allegato);
  try { return finisci(costruisci(sorgente, k, scritta, undefined, mezzi)); }
  // La memoria del motore non si libera da sola: dopo un errore grave si riparte da zero.
  catch (e) { if ((e as { noto?: boolean }).noto) throw e; motore = null; throw new Error('Il modello non si costruisce: le forme non si combinano.'); }
}
