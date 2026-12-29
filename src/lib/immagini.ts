import { chiaveLocale } from '@/lib/identita';
import { chiama } from './api';
import type { Opera } from './opere';

export type Immagine = { dati: string; tipo: string; autore: string };
/** Le immagini restano solo su questo dispositivo: il server non le conserva. */
const memoria = new Map<string, Immagine>();
const MASSIMO = 60;
export const db = () => new Promise<IDBDatabase | null>((ok) => {
  try { const r = indexedDB.open('gian-ai', 2); r.onupgradeneeded = () => { for (const n of ['immagini', 'allegati']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }; r.onblocked = () => ok(null); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); }
});
export const attendi = <T,>(r: IDBRequest<T>) => new Promise<T | null>((ok) => { r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });

/** Stessa descrizione, stesso numero: rifacendola esce la stessa immagine. */
function seme(t: string): number { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0) % 2_147_483_647; }
const chiave = (o: Opera) => chiaveLocale(`${seme(o.corpo)}-${o.corpo.length}-${o.forma}`);

export async function ritrova(o: Opera): Promise<Immagine | null> {
  const k = chiave(o), pronta = memoria.get(k); if (pronta) return pronta;
  const d = await db(); if (!d) return null;
  try { const v = await attendi<Immagine>(d.transaction('immagini').objectStore('immagini').get(k)); if (v) memoria.set(k, v); return v ?? null; } catch { return null; }
}
const inCorso = new Map<string, Promise<Immagine>>();
export function disegna(o: Opera): Promise<Immagine> {
  const k = chiave(o), gia = inCorso.get(k); if (gia) return gia;
  const p = (async () => {
    const v: Immagine = await (await chiama('immagine', { body: JSON.stringify({ descrizione: o.corpo.slice(0, 2_000), forma: o.forma, seme: seme(o.corpo) }) })).json();
    memoria.set(k, v);
    const d = await db();
    if (d) try {
      const s = d.transaction('immagini', 'readwrite').objectStore('immagini'); s.put(v, k);
      const tutte = await attendi(s.getAllKeys()); if (tutte && tutte.length > MASSIMO) for (const x of tutte.slice(0, tutte.length - MASSIMO)) if (x !== k) s.delete(x);
    } catch { /* senza archivio resta visibile fino alla chiusura */ }
    return v;
  })().finally(() => inCorso.delete(k));
  inCorso.set(k, p); return p;
}
export const svuotaImmagini = () => { memoria.clear(); try { indexedDB.deleteDatabase('gian-ai'); } catch { /* non c'è */ } };
export const byte = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
