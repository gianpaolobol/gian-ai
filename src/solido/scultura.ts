import { Gunzip } from 'fflate';
import type { Maglia } from './esporta';

const MASSIMO = 60e6;
/**
 * Maglia compatta del motore di Officina 3D: gzip di «O3D1», numero di vertici, numero di triangoli, vertici in mm, triangoli.
 * Gemello di `server/spazio/maglia.py` in officina-3d: si cambiano insieme.
 */
export function leggiMaglia(b: Uint8Array): Maglia {
  const guasto = () => new Error('Il modello è arrivato rovinato. Riprova.'), parti: Uint8Array[] = []; let n = 0;
  // Si apre un pezzo per volta: un file piccolo che si gonfia all'infinito si ferma qui.
  const g = new Gunzip((p) => { n += p.length; if (n > MASSIMO) throw guasto(); parti.push(p); });
  try { for (let i = 0; i < b.length; i += 65_536) g.push(b.subarray(i, i + 65_536), i + 65_536 >= b.length); } catch { throw guasto(); }
  const d = new Uint8Array(n); let o = 0; for (const p of parti) { d.set(p, o); o += p.length; }
  const v = new DataView(d.buffer); if (n < 12 || String.fromCharCode(...d.subarray(0, 4)) !== 'O3D1') throw guasto();
  const nv = v.getUint32(4, true), nt = v.getUint32(8, true); if (!nv || !nt || n !== 12 + nv * 12 + nt * 12) throw guasto();
  const punti = new Float32Array(d.buffer.slice(12, 12 + nv * 12)), triangoli = new Uint32Array(d.buffer.slice(12 + nv * 12));
  if (punti.some((x) => !Number.isFinite(x)) || triangoli.some((i) => i >= nv)) throw guasto();
  return { punti, triangoli };
}
