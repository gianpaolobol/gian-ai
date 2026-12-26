import { pixel, ritrovaAllegato } from '@/lib/allegati';
import type { Base } from '@/lib/opere';
import { apri, applica, daForme, nuovo, segni, unitaDi, type Cad, type Disegno, type Segno } from './cad';
import { ErroreDisegno, leggiDisegno } from './lingua';

export const disponibile = true;
/** La libreria DWG (acad-ts, MIT) pesa 1,3 MB: si scarica solo quando c'è un disegno. Sta fuori dal pacchetto perché riconosce le entità dal nome delle classi, che la compressione cambierebbe. */
let libreria: Promise<Cad> | null = null;
export const cad = () => (libreria ??= (new Function('u', 'return import(u)') as (u: string) => Promise<Cad>)('/motori/acad.js').catch(() => { libreria = null; throw new ErroreDisegno('non riesco a scaricare il motore dei disegni: controlla la connessione e riprova'); }));

export async function apriDisegno(nome: string, dati: Uint8Array): Promise<Disegno> {
  const A = await cad(); if (!/\.svg$/i.test(nome)) return apri(A, nome, dati);
  const { leggiSvg } = await import('./resa'), s = leggiSvg(new TextDecoder().decode(dati)); if (!s.forme.length && !s.testi.length) throw new ErroreDisegno(`in «${nome}» non trovo linee`);
  return daForme(A, s.forme, s.testi);
}
export type Tavola = { disegno: Disegno; segni: Segno[]; unita: string; avvisi: string[]; persi?: number };
/** Rifà il disegno da capo ogni volta: file originale, ritocchi precedenti, poi questo. L'originale non cambia mai. */
export async function tavola(tipo: 'disegno' | 'ritocco', corpo: string, base: Base | null): Promise<Tavola> {
  const A = await cad(), a = base?.allegato ?? null, mezzi = {
    K: async () => (await import('@/solido/nucleo')).carica(),
    ricalca: a?.tipo === 'immagine' ? async (o: { modo: 'contorni' | 'linee'; colori: number }) => { const f = await ritrovaAllegato(a.id); if (!f) throw new ErroreDisegno(`«${a.nome}» non è più su questo dispositivo: allegala di nuovo`); return (await import('./ricalco')).ricalca(await pixel(f.dati, 1_600), o); } : undefined,
  };
  let d: Disegno;
  if (tipo === 'disegno') d = nuovo(A);
  else {
    const f = a?.tipo === 'disegno' ? await ritrovaAllegato(a.id) : null; if (!f) throw new ErroreDisegno(a ? `«${a.nome}» non è più su questo dispositivo: allegalo di nuovo` : 'manca il file da modificare');
    d = await apriDisegno(f.nome, f.dati); const riusciti: string[] = [];
    // Un ritocco che non era riuscito può aver lasciato il lavoro a metà: si riparte dall'originale con quelli buoni.
    for (const p of base!.prima) try { await applica(A, d, leggiDisegno(p), mezzi); riusciti.push(p); } catch { d = await apriDisegno(f.nome, f.dati); for (const q of riusciti) await applica(A, d, leggiDisegno(q), mezzi); }
  }
  const e = await applica(A, d, leggiDisegno(corpo), mezzi); return { disegno: d, segni: segni(d), unita: unitaDi(d), avvisi: e.avvisi };
}
