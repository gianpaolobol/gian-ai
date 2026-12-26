import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { bordi, sagoma, semplifica, type Pixel } from '@/vettori/ricalco';
import type { Punto } from '@/vettori/lingua';
import type { Maglia } from './esporta';
import { ErroreSolido } from './lingua';

/** Griglia di altezze da 0 a 1, prima riga in alto. `soggetto` = 1 dove c'è la figura e 0 sullo sfondo. */
export type Altezze = { l: number; h: number; v: Float32Array; soggetto?: Uint8Array };
/** Ciò che un modello può prendere dal file allegato. Si prepara prima, perché il modello si calcola tutto in un colpo. */
export type Risorse = { contorno?: Punto[][]; luce?: Altezze; profondita?: Altezze; modello?: Maglia; disegno?: Punto[][] };
export const USA = { contorno: /\bimmagine_contorno\b/, luce: /\bimmagine_rilievo\b/, profondita: /\bimmagine_profondita\b/, modello: /\bmodello_allegato\b/, disegno: /\bdisegno_allegato\b/ } as const;

/** Sagoma della figura, pronta da estrudere: larga 1, centrata, y verso l'alto. */
export function contornoDi(q: Pixel): Punto[][] {
  const m = sagoma(q), grande = Math.max(q.l, q.h), c = bordi(m, q.l, q.h).map((p) => semplifica(p, Math.max(0.7, grande / 1_200), true)).filter((p) => p.length > 2 && Math.abs(area(p)) > (q.l * q.h) / 60_000).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a))).slice(0, 600);
  if (!c.length) throw new ErroreSolido('nell’immagine non trovo una figura che si stacchi dallo sfondo'); return normale(c, true);
}
const area = (c: Punto[]) => c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
export function normale(c: Punto[][], gira: boolean): Punto[][] { const x = c.flat().map((p) => p[0]), y = c.flat().map((p) => p[1]), m = (v: number[], f: (a: number, b: number) => number) => v.reduce((r, w) => f(r, w)), a = m(x, Math.min), b = m(x, Math.max), d = m(y, Math.min), e = m(y, Math.max), k = 1 / (b - a || 1); return c.map((p) => p.map(([u, v]) => [(u - (a + b) / 2) * k, (v - (d + e) / 2) * k * (gira ? -1 : 1)] as Punto)); }
/** Un contorno dentro un altro è un buco, uno dentro il buco torna pieno: lo decide la profondità, non il verso con cui è disegnato. */
export function pieni(c: Punto[][]): Punto[][] {
  const v = c.filter((p) => p.length > 2 && Math.abs(area(p)) > 0), dentro = ([x, y]: Punto, p: Punto[]) => { let si = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) si = !si; return si; };
  return v.map((p, i) => { const a = Math.abs(area(p)), fondo = v.filter((q, j) => j !== i && Math.abs(area(q)) > a && dentro(p[0], q)).length; return area(p) > 0 === (fondo % 2 === 0) ? p : [...p].reverse(); });
}
/** Media per quadretti: il rilievo segue l'immagine senza riprodurne la grana. */
export function luceDi({ dati: d, l, h }: Pixel, lato = 260): Altezze {
  const k = Math.min(1, lato / Math.max(l, h)), L = Math.max(2, Math.round(l * k)), H = Math.max(2, Math.round(h * k)), v = new Float32Array(L * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) { const x0 = Math.floor((x * l) / L), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * l) / L)), y0 = Math.floor((y * h) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / H)); let s = 0; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const p = (j * l + i) * 4, a = d[p + 3] / 255; s += ((0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) * a) / 255 + 1 - a; } v[y * L + x] = s / ((x1 - x0) * (y1 - y0)); }
  const o = Float32Array.from(v).sort(), a = o[Math.floor(o.length * 0.01)], b = o[Math.floor(o.length * 0.99)]; if (b - a > 0.02) for (let i = 0; i < v.length; i++) v[i] = Math.min(1, Math.max(0, (v[i] - a) / (b - a))); return { l: L, h: H, v };
}
/** Superficie a rilievo chiusa sotto, larga `larghezza`, centrata sul piano. */
export function rilievo(K: ManifoldToplevel, a: Altezze, o: { larghezza: number; base: number; rilievo: number; inverti: boolean; sfondo: boolean }): Manifold {
  const { l, h } = a; let { v } = a;
  // Tolto lo sfondo, l'altezza si misura solo sul soggetto: altrimenti resterebbe schiacciato in cima.
  if (!o.sfondo && a.soggetto) { let m = 1; for (let i = 0; i < v.length; i++) if (a.soggetto[i] && v[i] < m) m = v[i]; v = v.map((x) => Math.max(0, (x - m) / (1 - m || 1))); }
  const k = o.larghezza / (l - 1), n = l * h, p = new Float32Array(n * 6), t: number[] = [], z = (i: number) => o.base + o.rilievo * (o.inverti ? 1 - v[i] : v[i]);
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { const i = y * l + x, X = (x - (l - 1) / 2) * k, Y = ((h - 1) / 2 - y) * k; p.set([X, Y, z(i)], i * 3); p.set([X, Y, 0], (n + i) * 3); }
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < l - 1; x++) { const i = y * l + x, j = i + l; t.push(i, j, i + 1, i + 1, j, j + 1, n + i, n + i + 1, n + j, n + i + 1, n + j + 1, n + j); }
  const lato = (i: number, j: number) => t.push(i, n + i, j, j, n + i, n + j);
  for (let x = 0; x < l - 1; x++) { lato(x + 1, x); lato((h - 1) * l + x, (h - 1) * l + x + 1); } for (let y = 0; y < h - 1; y++) { lato(y * l, (y + 1) * l); lato((y + 1) * l + l - 1, y * l + l - 1); }
  let s = new K.Manifold(new K.Mesh({ numProp: 3, vertProperties: p, triVerts: new Uint32Array(t) }));
  if (!o.sfondo) {
    if (!a.soggetto) throw new ErroreSolido('qui non riconosco lo sfondo da togliere');
    const c = bordi(a.soggetto, l, h).map((q) => semplifica(q, 0.6, true)).filter((q) => q.length > 2 && Math.abs(area(q)) > n / 400).map((q) => q.map(([x, y]) => [(x - 0.5 - (l - 1) / 2) * k, ((h - 1) / 2 - y + 0.5) * k] as Punto));
    if (!c.length) throw new ErroreSolido('non trovo un soggetto che si stacchi dallo sfondo: lascia sfondo=true');
    const f: CrossSection = new K.CrossSection(pieni(c)); s = s.intersect(f.extrude(o.base + o.rilievo + 1).translate([0, 0, -0.5]));
  }
  return s;
}
