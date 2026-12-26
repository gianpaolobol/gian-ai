import { strFromU8, unzipSync } from 'fflate';
import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Maglia } from './esporta';
import { ErroreSolido } from './lingua';

/** Unisce i vertici uguali: un STL ripete ogni punto in ogni triangolo. */
function salda(v: ArrayLike<number>): Maglia {
  let m = 0; for (let i = 0; i < v.length; i++) if (Math.abs(v[i]) > m) m = Math.abs(v[i]);
  const passo = Math.max(1e-6, m * 1e-6), noti = new Map<string, number>(), punti: number[] = [], tri: number[] = [];
  for (let i = 0; i + 8 < v.length; i += 9) { const t = [0, 3, 6].map((k) => { const c = [v[i + k], v[i + k + 1], v[i + k + 2]], q = c.map((x) => Math.round(x / passo)).join(','); let j = noti.get(q); if (j === undefined) { j = punti.length / 3; noti.set(q, j); punti.push(...c); } return j; }); if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tri.push(...t); }
  return { punti: new Float32Array(punti), triangoli: new Uint32Array(tri) };
}
export function leggiStl(b: Uint8Array): Maglia {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length >= 84 ? d.getUint32(80, true) : 0;
  if (n && b.length >= 84 + n * 50 && b.length < 84 + n * 50 + 1_000) { const v = new Float32Array(n * 9); for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) v[t * 9 + k] = d.getFloat32(84 + t * 50 + 12 + k * 4, true); return salda(v); }
  const v: number[] = []; for (const m of new TextDecoder().decode(b).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)) v.push(Number(m[1]), Number(m[2]), Number(m[3]));
  if (v.length < 9 || v.some((x) => !Number.isFinite(x))) throw new ErroreSolido('il file STL non si legge'); return salda(v);
}
const UNITA: Record<string, number> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
export function leggi3mf(b: Uint8Array): Maglia {
  let f: Record<string, Uint8Array>; try { f = unzipSync(b, { filter: (x) => /\.model$/i.test(x.name) && x.originalSize < 200e6 }); } catch { throw new ErroreSolido('il file 3MF non si legge'); }
  const attr = (t: string, k: string) => new RegExp(`(?:^|\\s)(?:\\w+:)?${k}="([^"]*)"`).exec(t)?.[1], base = Object.keys(f).find((x) => /3dmodel\.model$/i.test(x)) ?? Object.keys(f)[0], v: number[] = [];
  const ogg = new Map<string, { p: number[]; t: number[]; c: { id: string; m: number[] }[] }>(), matrice = (t?: string) => { const n = t?.trim().split(/\s+/).map(Number); return n?.length === 12 && n.every(Number.isFinite) ? n : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; };
  for (const [nome, dati] of Object.entries(f)) for (const o of strFromU8(dati).matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) ogg.set(`${nome === base ? '' : nome}#${attr(o[1], 'id')}`, {
    p: [...o[2].matchAll(/<vertex\b([^>]*)/g)].flatMap((x) => ['x', 'y', 'z'].map((k) => Number(attr(x[1], k)))), t: [...o[2].matchAll(/<triangle\b([^>]*)/g)].flatMap((x) => ['v1', 'v2', 'v3'].map((k) => Number(attr(x[1], k)))),
    c: [...o[2].matchAll(/<component\b([^>]*)/g)].map((x) => ({ id: `${attr(x[1], 'path')?.replace(/^\//, '') ?? (nome === base ? '' : nome)}#${attr(x[1], 'objectid')}`, m: matrice(attr(x[1], 'transform')) })) });
  const testo = base ? strFromU8(f[base]) : '', k = UNITA[attr(/<model\b([^>]*)/.exec(testo)?.[1] ?? '', 'unit') ?? 'millimeter'] ?? 1, va = (m: number[], x: number, y: number, z: number) => [0, 1, 2].map((i) => m[i] * x + m[3 + i] * y + m[6 + i] * z + m[9 + i]);
  const posa = (id: string, ms: number[][], fondo: number) => { const o = ogg.get(id); if (!o || fondo > 8) return; for (const i of o.t) { let q = o.p.slice(i * 3, i * 3 + 3); for (const m of ms) q = va(m, q[0], q[1], q[2]); v.push(...q.map((x) => x * k)); } for (const c of o.c) posa(c.id, [c.m, ...ms], fondo + 1); };
  for (const x of testo.matchAll(/<item\b([^>]*)/g)) posa(`${attr(x[1], 'path')?.replace(/^\//, '') ?? ''}#${attr(x[1], 'objectid')}`, [matrice(attr(x[1], 'transform'))], 0);
  if (v.length < 9 || v.some((x) => !Number.isFinite(x))) throw new ErroreSolido('il file 3MF non contiene un modello leggibile'); return salda(v);
}
/** Da triangoli a solido vero, centrato e appoggiato sul piano. Se la superficie ha buchi non si può tagliare né unire: lo si dice. */
export function solidoDa(K: ManifoldToplevel, m: Maglia): Manifold {
  const mesh = new K.Mesh({ numProp: 3, vertProperties: m.punti, triVerts: m.triangoli }); mesh.merge(); let s: Manifold;
  try { s = new K.Manifold(mesh); } catch { throw new ErroreSolido('il modello allegato ha buchi o facce sovrapposte: va riparato prima di modificarlo'); }
  if (s.volume() < 0) { const t = m.triangoli.slice(); for (let i = 0; i < t.length; i += 3) [t[i + 1], t[i + 2]] = [t[i + 2], t[i + 1]]; s = solidoDa(K, { punti: m.punti, triangoli: t }); }
  const b = s.boundingBox(); return s.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]);
}
export function misureDi(m: Maglia): [number, number, number] { const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < m.punti.length; i++) { const x = m.punti[i], k = i % 3; if (x < a[k]) a[k] = x; if (x > b[k]) b[k] = x; } return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; }
