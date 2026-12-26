import type { Punto } from './lingua';

/**
 * Dall'immagine alle linee, sul dispositivo e senza AI: il risultato segue l'immagine punto per punto.
 * «contorni» segue i bordi delle macchie di colore (loghi, sagome, scritte); «linee» segue l'asse dei tratti (schizzi, piante, disegni tecnici).
 */
export type Pixel = { dati: Uint8ClampedArray | Uint8Array; l: number; h: number };
export type Ricalco = { larghezza: number; altezza: number; forme: { p: Punto[]; chiusa: boolean; colore: string }[] };

const lum = (d: Pixel['dati'], i: number) => { const a = d[i + 3] / 255; return (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * a + 255 * (1 - a); };
/** Il colore più presente lungo il bordo è lo sfondo. */
function sfondo({ dati: d, l, h }: Pixel): number[] {
  const c = new Map<number, [number, number, number, number]>(), metti = (x: number, y: number) => { const i = (y * l + x) * 4, a = d[i + 3] / 255, v = [0, 1, 2].map((k) => d[i + k] * a + 255 * (1 - a)), k = (v[0] >> 4) * 256 + (v[1] >> 4) * 16 + (v[2] >> 4), q = c.get(k) ?? [0, 0, 0, 0]; c.set(k, [q[0] + v[0], q[1] + v[1], q[2] + v[2], q[3] + 1]); };
  for (let x = 0; x < l; x++) { metti(x, 0); metti(x, h - 1); } for (let y = 0; y < h; y++) { metti(0, y); metti(l - 1, y); }
  const m = [...c.values()].sort((a, b) => b[3] - a[3])[0]; return [m[0] / m[3], m[1] / m[3], m[2] / m[3]];
}
export function otsu(v: ArrayLike<number>): number {
  const g = new Float64Array(256); for (let i = 0; i < v.length; i++) g[Math.min(255, Math.max(0, Math.round(v[i])))]++;
  let tot = 0; for (let i = 0; i < 256; i++) tot += i * g[i]; let w = 0, s = 0, meglio = -1, a = 128, b = 128;
  for (let i = 0; i < 256; i++) { w += g[i]; if (!w || w === v.length) continue; s += i * g[i]; const m = s / w - (tot - s) / (v.length - w), q = w * (v.length - w) * m * m; if (q > meglio * 1.000001) { meglio = q; a = b = i; } else if (q >= meglio * 0.999999) b = i; }
  return (a + b) / 2;
}
/** 1 dove c'è il soggetto. Con uno sfondo uniforme conta la distanza dal suo colore, quindi funziona anche il chiaro su scuro. */
export function sagoma(q: Pixel): Uint8Array { return campo(q).m; }
/** Con la maschera anche il valore da cui nasce: serve a mettere il bordo fra un pixel e l'altro, non a gradini. */
function campo(q: Pixel): { m: Uint8Array; v: Float32Array; s: number } {
  const { dati: d, l, h } = q, m = new Uint8Array(l * h); let vuoti = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 40) vuoti++;
  if (vuoti > l * h * 0.02) { const v = new Float32Array(l * h); for (let i = 0; i < m.length; i++) { v[i] = d[i * 4 + 3]; m[i] = v[i] > 127 ? 1 : 0; } return { m, v, s: 127.5 }; }
  const f = sfondo(q), v = new Float32Array(l * h); for (let i = 0; i < v.length; i++) { const k = i * 4, a = d[k + 3] / 255; v[i] = Math.min(255, Math.hypot(...[0, 1, 2].map((j) => d[k + j] * a + 255 * (1 - a) - f[j])) / 1.732); }
  const s = Math.max(10, otsu(v)); for (let i = 0; i < m.length; i++) m[i] = v[i] > s ? 1 : 0; return { m, v, s };
}
/** Tratti scuri su carta illuminata male: ogni punto si confronta con la media dei suoi vicini. */
function tratti(q: Pixel): Uint8Array {
  const { dati: d, l, h } = q, g = new Float32Array(l * h), t = new Float64Array((l + 1) * (h + 1)), m = new Uint8Array(l * h); let s = 0; for (let i = 0; i < g.length; i++) s += g[i] = lum(d, i * 4);
  if (s / g.length < 110) for (let i = 0; i < g.length; i++) g[i] = 255 - g[i];
  for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < l; x++) { r += g[y * l + x]; t[(y + 1) * (l + 1) + x + 1] = t[y * (l + 1) + x + 1] + r; } }
  const r = Math.max(6, Math.round(Math.max(l, h) / 40)), totale = otsu(g), f = new Float32Array(g);
  // Una media leggera toglie la grana della foto, così si possono accettare anche i segni chiari.
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < l - 1; x++) { const i = y * l + x; f[i] = (4 * g[i] + 2 * (g[i - 1] + g[i + 1] + g[i - l] + g[i + l]) + g[i - l - 1] + g[i - l + 1] + g[i + l - 1] + g[i + l + 1]) / 16; }
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(l, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1), media = (t[y1 * (l + 1) + x1] - t[y0 * (l + 1) + x1] - t[y1 * (l + 1) + x0] + t[y0 * (l + 1) + x0]) / ((x1 - x0) * (y1 - y0)), v = f[y * l + x];
    if (v < media * 0.94 - 2.5 || (v < totale * 0.6 && v < 90)) m[y * l + x] = 1;
  }
  return m;
}
/** Toglie le macchie più piccole di `minimo` punti; `buchi` tappa anche i forellini. */
function pulisci(m: Uint8Array, l: number, h: number, minimo: number, buchi = true) {
  for (const valore of buchi ? [1, 0] : [1]) { const visto = new Uint8Array(m.length), pila: number[] = []; for (let i = 0; i < m.length; i++) { if (visto[i] || m[i] !== valore) continue; const g = [i]; visto[i] = 1; pila.push(i); while (pila.length) { const k = pila.pop()!, x = k % l; for (const j of [x ? k - 1 : -1, x < l - 1 ? k + 1 : -1, k - l, k + l]) if (j >= 0 && j < m.length && !visto[j] && m[j] === valore) { visto[j] = 1; g.push(j); pila.push(j); } } if (g.length < minimo) for (const k of g) m[k] = 1 - valore; } }
}
/** Bordi delle macchie: esterni in un verso, buchi nell'altro. I punti stanno a metà fra pixel dentro e fuori. */
export function bordi(m: Uint8Array, l: number, h: number, c0?: { m: Uint8Array; v: Float32Array; s: number }): Punto[][] {
  const piu = new Map<number, number[]>(), W = l + 1, v = (x: number, y: number) => x >= 0 && y >= 0 && x < l && y < h && m[y * l + x] === 1, lato = (a: number, b: number) => { const e = piu.get(a); if (e) e.push(b); else piu.set(a, [b]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) { if (!v(x, y)) continue; const a = y * W + x, b = a + 1, c = a + W + 1, e = a + W; if (!v(x, y - 1)) lato(b, a); if (!v(x - 1, y)) lato(a, e); if (!v(x, y + 1)) lato(e, c); if (!v(x + 1, y)) lato(c, b); }
  const esce: Punto[][] = [];
  for (const [da] of piu) while (piu.get(da)?.length) {
    const c: Punto[] = []; let k = da, prima = 0;
    do { c.push([k % W, Math.floor(k / W)]); const e: number[] = piu.get(k)!; let j = 0; if (e.length > 1) { const p = prima; j = e.findIndex((x) => x - k === (Math.abs(p) === 1 ? p * W : -p / W)); if (j < 0) j = 0; } const n = e.splice(j, 1)[0]; prima = n - k; k = n; } while (k !== da && c.length < 4_000_000);
    if (c.length > 3) esce.push(c.map((a, i) => {
      // Ogni lato del bordo sta fra un pixel dentro e uno fuori: si sposta dove il valore passa davvero la soglia.
      const b = c[(i + 1) % c.length], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, oriz = a[1] === b[1], p = oriz ? [Math.floor(x), y - 1] : [x - 1, Math.floor(y)], q = oriz ? [Math.floor(x), y] : [x, Math.floor(y)];
      if (!c0 || p[0] < 0 || p[1] < 0 || q[0] >= l || q[1] >= h) return [x, y] as Punto;
      const i1 = p[1] * l + p[0], i2 = q[1] * l + q[0]; if (c0.m[i1] === c0.m[i2]) return [x, y] as Punto;
      const t = (c0.s - c0.v[i1]) / (c0.v[i2] - c0.v[i1]) - 0.5, k = Number.isFinite(t) ? Math.max(-0.5, Math.min(0.5, t)) : 0; return (oriz ? [x, y + k] : [x + k, y]) as Punto;
    }));
  }
  return esce;
}
const distanza = (p: Punto, a: Punto, b: Punto) => { const x = b[0] - a[0], y = b[1] - a[1], q = x * x + y * y, t = q ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / q)) : 0; return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); };
/** Douglas-Peucker senza ricorsione: pochi punti, stesso disegno. */
export function semplifica(p: Punto[], e: number, chiusa: boolean): Punto[] {
  if (p.length < 4) return p;
  let v = p; if (chiusa) { let k = 0, m = 0; v.forEach((q, i) => { const d = Math.hypot(q[0] - v[0][0], q[1] - v[0][1]); if (d > m) { m = d; k = i; } }); const a = semplifica(v.slice(0, k + 1), e, false), b = semplifica([...v.slice(k), v[0]], e, false); v = [...a.slice(0, -1), ...b.slice(0, -1)]; if (v.length > 4) { const i = v.length; if (distanza(v[0], v[i - 1], v[1]) < e) v = v.slice(1); } return v; }
  const tieni = new Uint8Array(v.length), pila: [number, number][] = [[0, v.length - 1]]; tieni[0] = tieni[v.length - 1] = 1;
  while (pila.length) { const [a, b] = pila.pop()!; let m = e, k = -1; for (let i = a + 1; i < b; i++) { const d = distanza(v[i], v[a], v[b]); if (d > m) { m = d; k = i; } } if (k > 0) { tieni[k] = 1; pila.push([a, k], [k, b]); } }
  return v.filter((_, i) => tieni[i]);
}
/** Ammorbidisce la scaletta dei pixel lasciando gli spigoli veri. */
function liscia(p: Punto[], chiusa: boolean): Punto[] {
  const n = p.length; if (n < 8) return p; const at = (i: number) => (chiusa ? p[(i + n) % n] : p[Math.min(n - 1, Math.max(0, i))]);
  return p.map((q, i) => { if (!chiusa && (i === 0 || i === n - 1)) return q; let x = 0, y = 0, w = 0; for (let k = -2; k <= 2; k++) { const c = [1, 2, 3, 2, 1][k + 2], a = at(i + k); x += a[0] * c; y += a[1] * c; w += c; } return [x / w, y / w]; });
}
/** Assottiglia i tratti fino all'asse, un punto di larghezza (Zhang-Suen). */
function asse(m: Uint8Array, l: number, h: number) {
  for (let g = 0; g < 400; g++) { let mosso = false; for (const passo of [0, 1]) { const via: number[] = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < l - 1; x++) { const i = y * l + x; if (!m[i]) continue; const v = [m[i - l], m[i - l + 1], m[i + 1], m[i + l + 1], m[i + l], m[i + l - 1], m[i - 1], m[i - l - 1]], b = v[0] + v[1] + v[2] + v[3] + v[4] + v[5] + v[6] + v[7]; if (b < 2 || b > 6) continue; let a = 0; for (let k = 0; k < 8; k++) if (!v[k] && v[(k + 1) % 8]) a++; if (a !== 1) continue; if (passo ? v[0] * v[2] * v[6] || v[0] * v[4] * v[6] : v[0] * v[2] * v[4] || v[2] * v[4] * v[6]) continue; via.push(i); } for (const i of via) m[i] = 0; mosso ||= via.length > 0; } if (!mosso) break; }
}
/** Segue l'asse da un nodo all'altro. */
function percorsi(m: Uint8Array, l: number, h: number): { p: Punto[]; chiusa: boolean }[] {
  const V = [-l, 1, l, -1, -l + 1, l + 1, l - 1, -l - 1], vicini = (i: number) => { const x = i % l, o = V.filter((d) => { const j = i + d; return j >= 0 && j < m.length && Math.abs((j % l) - x) < 2 && m[j]; }); return o.filter((d) => Math.abs(d) === 1 || Math.abs(d) === l || !o.some((e) => (Math.abs(e) === 1 || Math.abs(e) === l) && [1, l].includes(Math.abs(d - e)))).map((d) => i + d); };
  const nodi = new Set<number>(), gradi = new Map<number, number[]>(); for (let i = 0; i < m.length; i++) if (m[i]) { const v = vicini(i); gradi.set(i, v); if (v.length !== 2) nodi.add(i); }
  const fatti = new Set<number>(), K = (a: number, b: number) => (a < b ? a * m.length + b : b * m.length + a), pt = (i: number): Punto => [(i % l) + 0.5, Math.floor(i / l) + 0.5], esce: { p: Punto[]; chiusa: boolean }[] = [];
  const segui = (a: number, b: number) => { const p = [pt(a)]; let q = a, k = b; for (;;) { fatti.add(K(q, k)); p.push(pt(k)); if (nodi.has(k) || k === a) break; const n = gradi.get(k)!.find((x) => x !== q && !fatti.has(K(k, x))); if (n === undefined) break; q = k; k = n; } return { p, chiusa: k === a && p.length > 3 }; };
  for (const a of nodi) for (const b of gradi.get(a)!) if (!fatti.has(K(a, b))) esce.push(segui(a, b));
  for (const [a, v] of gradi) if (!nodi.has(a)) for (const b of v) if (!fatti.has(K(a, b))) esce.push(segui(a, b));
  return esce.map((x) => (x.chiusa ? { p: x.p.slice(0, -1), chiusa: true } : x));
}
/** Divide i colori in gruppi, partendo da quelli più lontani fra loro: stesso risultato ogni volta. */
function gruppi(q: Pixel, m: Uint8Array, quanti: number): { centri: number[][]; di: Int8Array } {
  const { dati: d, l } = q, pos: number[] = []; for (let i = 0; i < m.length; i++) if (m[i]) pos.push(i); const passo = Math.max(1, Math.floor(pos.length / 6_000)), v = pos.filter((_, i) => i % passo === 0).map((i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]), dist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  if (!v.length) return { centri: [], di: new Int8Array(m.length).fill(-1) };
  let centri = [v[Math.floor(v.length / 2)]]; while (centri.length < quanti) { let k = v[0], x = 0; for (const c of v) { const e = Math.min(...centri.map((y) => dist(c, y))); if (e > x) { x = e; k = c; } } if (x < 900) break; centri.push(k); }
  for (let g = 0; g < 12; g++) { const s = centri.map(() => [0, 0, 0, 0]); for (const c of v) { let b = 0; centri.forEach((y, i) => { if (dist(c, y) < dist(c, centri[b])) b = i; }); const t = s[b]; t[0] += c[0]; t[1] += c[1]; t[2] += c[2]; t[3]++; } centri = centri.map((c, i) => (s[i][3] ? [s[i][0] / s[i][3], s[i][1] / s[i][3], s[i][2] / s[i][3]] : c)); }
  const di = new Int8Array(m.length).fill(-1); for (const i of pos) { const c = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]; let b = 0; for (let k = 1; k < centri.length; k++) if (dist(c, centri[k]) < dist(c, centri[b])) b = k; di[i] = b; }
  // I pixel sfumati sul bordo hanno colori intermedi inventati: prendono quello del vicino più interno.
  const fuori = new Uint8Array(m.length); let fronte: number[] = []; for (let g = 0; g < 2; g++) { const w = g ? fuori.slice() : null; for (const i of pos) { const x = i % l; if ([x ? i - 1 : -1, x < l - 1 ? i + 1 : -1, i - l, i + l].some((j) => j >= 0 && j < m.length && (w ? w[j] || !m[j] : !m[j]))) fuori[i] = 1; } }
  for (const i of pos) if (!fuori[i]) fronte.push(i); while (fronte.length) { const poi: number[] = []; for (const i of fronte) { const x = i % l; for (const j of [x ? i - 1 : -1, x < l - 1 ? i + 1 : -1, i - l, i + l]) if (j >= 0 && j < m.length && fuori[j]) { fuori[j] = 0; di[j] = di[i]; poi.push(j); } } fronte = poi; }
  return { centri, di };
}
const hex = (c: number[]) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
const MASSIMO = 4_000;

export function ricalca(q: Pixel, o: { modo: 'contorni' | 'linee'; colori: number }): Ricalco {
  const { l, h } = q, grande = Math.max(l, h), forme: Ricalco['forme'] = [];
  if (o.modo === 'linee') {
    const m = tratti(q); for (let x = 0; x < l; x++) m[x] = m[(h - 1) * l + x] = 0; for (let y = 0; y < h; y++) m[y * l] = m[y * l + l - 1] = 0;
    pulisci(m, l, h, Math.max(6, grande / 60)); asse(m, l, h);
    for (const x of percorsi(m, l, h)) { const lungo = x.p.length; if (lungo < Math.max(3, grande / 150)) continue; const p = semplifica(x.p, Math.max(0.9, grande / 900), x.chiusa); if (p.length > 1) forme.push({ p, chiusa: x.chiusa && p.length > 2, colore: '#000000' }); }
    raddrizza(forme, grande);
  } else {
    const c0 = campo(q), m = c0.m; pulisci(m, l, h, Math.max(4, (l * h) / 40_000));
    const strati = o.colori > 1 ? (() => { const g = gruppi(q, m, o.colori); return g.centri.map((c, k) => { const x = new Uint8Array(m.length); for (let i = 0; i < x.length; i++) x[i] = g.di[i] === k ? 1 : 0; pulisci(x, l, h, Math.max(6, (l * h) / 20_000)); return { x, colore: hex(c) }; }); })() : [{ x: m, colore: '#000000' }];
    for (const { x, colore } of strati) for (const c of bordi(x, l, h, c0)) { const p = semplifica(liscia(c, true), Math.max(0.35, grande / 3_000), true); if (p.length > 2) forme.push({ p, chiusa: true, colore }); }
  }
  forme.sort((a, b) => b.p.length - a.p.length);
  return { larghezza: l, altezza: h, forme: forme.slice(0, MASSIMO) };
}
/** Una linea quasi orizzontale o verticale in un disegno tecnico è storta solo per colpa della scansione. */
function raddrizza(forme: Ricalco['forme'], grande: number) {
  for (const f of forme) for (let i = 0; i < f.p.length - (f.chiusa ? 0 : 1); i++) { const a = f.p[i], b = f.p[(i + 1) % f.p.length], x = Math.abs(a[0] - b[0]), y = Math.abs(a[1] - b[1]); if (Math.max(x, y) < grande / 60) continue; if (x < y * 0.02) { const m = (a[0] + b[0]) / 2; a[0] = b[0] = m; } else if (y < x * 0.02) { const m = (a[1] + b[1]) / 2; a[1] = b[1] = m; } }
}
