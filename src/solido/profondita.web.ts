import type { Pixel } from '@/vettori/ricalco';
import { otsu } from '@/vettori/ricalco';
import type { Altezze } from './rilievo';

/**
 * Profondità da una sola foto, calcolata sul dispositivo: la foto non esce da qui.
 * Rete MoGe-2 ViT-S di Microsoft (MIT), già convertita per Pianta Libera. origine: piantalibera@45585fc editor-src/077-foto3d.js.
 * Rete e motore (onnxruntime-web, MIT) stanno nel ramo `motori` di questa repo: si scaricano una volta, si verificano con la loro impronta e restano in memoria.
 */
const RAMO = 'https://raw.githubusercontent.com/gianpaolobol/gian-ai/23212eb9d8b65404b82a8105df7ea964fb47db26/';
const RETE = { parti: ['moge2.0', 'moge2.1', 'moge2.2'], impronta: '01199d0babeff5de3121d407b46f40eb1e19a55dd437d8548e3bf349b1e4d61a' }, MOTORE = { parti: ['ort.wasm'], impronta: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d' };
const L = 560, H = 420;
async function prendi(o: { parti: string[]; impronta: string }): Promise<Uint8Array> {
  const c = await caches.open('gian-ai-motori-1').catch(() => null), pezzi: Uint8Array[] = [];
  for (const p of o.parti) { const u = RAMO + p; let r = await c?.match(u); if (!r) { r = await fetch(u); if (!r.ok) throw new Error('rete'); try { await c?.put(u, r.clone()); } catch { /* senza spazio si riscaricherà */ } } pezzi.push(new Uint8Array(await r.arrayBuffer())); }
  const t = new Uint8Array(pezzi.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of pezzi) { t.set(x, k); k += x.length; }
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', t))].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (h !== o.impronta) { await caches.delete('gian-ai-motori-1').catch(() => {}); throw new Error('impronta'); }
  return t;
}
let sessione: Promise<any> | null = null;
const avvia = () => (sessione ??= (async () => {
  const [rete, motore] = await Promise.all([prendi(RETE), prendi(MOTORE)]), ort = await (new Function('u', 'return import(u)') as (u: string) => Promise<any>)('/motori/ort.mjs');
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = motore; ort.env.wasm.wasmPaths = { mjs: `${location.origin}/motori/ort-wasm-simd-threaded.mjs` };
  return { ort, s: await ort.InferenceSession.create(rete, { executionProviders: ['wasm'] }) };
})().catch((e) => { sessione = null; throw e; }));

/** Altezza 1 = più vicino a chi guarda. Il soggetto è ciò che sta davanti, separato dal fondo dove la distanza salta. */
export async function profonditaDi(q: Pixel): Promise<Altezze> {
  const { ort, s } = await avvia(), k = Math.min(L / q.l, H / q.h), w = Math.max(1, Math.round(q.l * k)), h = Math.max(1, Math.round(q.h * k)), ox = Math.floor((L - w) / 2), oy = Math.floor((H - h) / 2);
  const x = new Float32Array(3 * L * H).fill(0.5);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = Math.min(q.l - 1, Math.floor((i + 0.5) / k)), b = Math.min(q.h - 1, Math.floor((j + 0.5) / k)), n = (b * q.l + a) * 4, m = (j + oy) * L + i + ox; for (let c = 0; c < 3; c++) x[c * L * H + m] = q.dati[n + c] / 255; }
  const o = await s.run({ image: new ort.Tensor('float32', x, [1, 3, H, L]) });
  return daPunti(o.points.data, o.mask.data, L, ox, oy, w, h);
}
export function daPunti(p: Float32Array, m: Float32Array, L0: number, ox: number, oy: number, w0: number, h0: number, lato = 260): Altezze {
  // Una casella è la media dei punti che contiene: meno triangoli e niente scalini del modello.
  const k = Math.min(1, lato / Math.max(w0, h0)), w = Math.max(2, Math.round(w0 * k)), h = Math.max(2, Math.round(h0 * k)), z = new Float32Array(w * h).fill(NaN), buoni: number[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x0 = Math.floor((i * w0) / w), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * w0) / w)), y0 = Math.floor((j * h0) / h), y1 = Math.max(y0 + 1, Math.floor(((j + 1) * h0) / h)); let s = 0, n = 0, tutti = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const q = (y + oy) * L0 + x + ox; tutti++; if (m[q] > 0.5) { s += p[q * 3 + 2]; n++; } }
    if (n * 2 >= tutti) { z[j * w + i] = s / n; buoni.push(s / n); }
  }
  if (buoni.length < w * h * 0.05) throw new Error('vuota'); buoni.sort((a, b) => a - b);
  const a = buoni[Math.floor(buoni.length * 0.005)], b = buoni[Math.floor(buoni.length * 0.98)], v = (x: number) => Math.min(1, Math.max(0, (b - x) / (b - a || 1))), g = Float32Array.from(z, (x) => (Number.isNaN(x) ? 0 : v(x)));
  const s = otsu(buoni.map((x) => v(x) * 255)) / 255, soggetto = Uint8Array.from(z, (x) => (!Number.isNaN(x) && v(x) > s ? 1 : 0));
  return { l: w, h, v: g, soggetto };
}
