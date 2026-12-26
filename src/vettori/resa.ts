import type { Punto } from './lingua';
import { ingombro, type Segno } from './cad';

const n = (x: number, c = 3) => String(Number(x.toFixed(c)));
const xml = (t: string) => t.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Sulla carta il bianco diventa nero e i colori troppo chiari si scuriscono. */
export function suCarta(c: string): string { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), l = 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]; if (Math.max(...v) - Math.min(...v) < 24 && l > 150) return '#000000'; const k = l > 150 ? 150 / l : 1; return `#${v.map((x) => Math.round(x * k).toString(16).padStart(2, '0')).join('')}`; }
const percorso = (p: Punto[], chiusa: boolean, m: (p: Punto) => Punto) => `M${p.map((q) => m(q).map((x) => n(x)).join(' ')).join('L')}${chiusa ? 'Z' : ''}`;

/** SVG in millimetri di carta quando il disegno è piccolo, altrimenti nelle sue unità. Un gruppo per layer. */
export function svg(s: Segno[], unita: string, titolo: string): string {
  const b = ingombro(s); if (!b) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';
  const l = b[1][0] - b[0][0], h = b[1][1] - b[0][1], bordo = Math.max(l, h) * 0.02 || 1, k = 1000 / (Math.max(l, h) || 1), m = ([x, y]: Punto): Punto => [(x - b[0][0] + bordo) * k, (b[1][1] - y + bordo) * k], L = (l + 2 * bordo) * k, H = (h + 2 * bordo) * k, mm = unita === 'mm' ? 1 : unita === 'cm' ? 10 : 0;
  const gruppi = new Map<string, string[]>(), tratto = (x: Segno) => n(Math.max(0.6, x.spessore * 5));
  for (const x of s) {
    const g = gruppi.get(x.layer) ?? gruppi.set(x.layer, []).get(x.layer)!, c = suCarta(x.colore);
    if (x.t === 'linea') g.push(`<path d="${percorso(x.p, x.chiusa, m)}${(x.buchi ?? []).map((q) => percorso(q, true, m)).join('')}" ${x.pieno ? `fill="${c}" fill-rule="evenodd"` : `stroke="${c}" stroke-width="${tratto(x)}"`}/>`);
    else { const o = m(x.o), a = -x.ang * 180 / Math.PI, r = x.s.split('\n'), alta = x.h * k; g.push(`<text transform="translate(${n(o[0])} ${n(o[1])}) rotate(${n(a, 2)})" font-size="${n(alta * 1.38)}" fill="${c}" text-anchor="${x.ax === 0.5 ? 'middle' : x.ax ? 'end' : 'start'}">${r.map((t, i) => `<tspan x="0" y="${n(alta * (x.ay + (i - (r.length - 1) * (1 - x.ay)) * 1.6))}">${xml(t)}</tspan>`).join('')}</text>`); }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(L)} ${n(H)}"${mm && Math.max(l, h) * mm < 2_000 ? ` width="${n((l + 2 * bordo) * mm)}mm" height="${n((h + 2 * bordo) * mm)}mm"` : ''} fill="none" stroke-linecap="round" stroke-linejoin="round" font-family="Arial, Helvetica, sans-serif"><title>${xml(titolo)}</title>${[...gruppi].map(([nome, g]) => `<g data-layer="${xml(nome)}">${g.join('')}</g>`).join('')}</svg>`;
}

const FOGLI: [string, number, number][] = [['A4', 297, 210], ['A3', 420, 297]], SCALE = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10_000, 25_000, 50_000];
/** Il foglio e la scala più grandi che contengono il disegno. Senza unità dichiarate si adatta e basta. */
export function impagina(l: number, h: number, unita: string): { foglio: string; L: number; H: number; scala: number | null; k: number } {
  const mm = ({ mm: 1, cm: 10, m: 1000 } as Record<string, number>)[unita], prova = (L: number, H: number) => [L - 20, H - 32];
  if (mm) for (const s of SCALE) for (const [foglio, a, b] of FOGLI) for (const [L, H] of l >= h ? [[a, b], [b, a]] : [[b, a], [a, b]]) { const [u, v] = prova(L, H); if (l * mm / s <= u && h * mm / s <= v) return { foglio, L, H, scala: s, k: mm / s }; }
  const [L, H] = l >= h ? [297, 210] : [210, 297], [u, v] = prova(L, H); return { foglio: 'A4', L, H, scala: null, k: Math.min(u / (l || 1), v / (h || 1)) };
}
export async function pdf(s: Segno[], unita: string, titolo: string, carattere: ArrayBuffer): Promise<Uint8Array> {
  const [{ PDFDocument, rgb, degrees, LineCapStyle }, { default: fontkit }] = await Promise.all([import('pdf-lib'), import('@pdf-lib/fontkit')]);
  const d = await PDFDocument.create(); d.registerFontkit(fontkit); d.setTitle(titolo); d.setCreator('Gian AI'); d.setProducer('Gian AI'); const f = await d.embedFont(carattere, { subset: true }), noti = new Set(f.getCharacterSet());
  const b = ingombro(s) ?? [[0, 0], [1, 1]], l = b[1][0] - b[0][0], h = b[1][1] - b[0][1], g = impagina(l, h, unita), P = 72 / 25.4, p = d.addPage([g.L * P, g.H * P]), ox = (g.L - l * g.k) / 2, oy = 22 + (g.H - 32 - h * g.k) / 2;
  const m = ([x, y]: Punto): Punto => [(ox + (x - b[0][0]) * g.k) * P, (oy + (y - b[0][1]) * g.k) * P], tinta = (c: string) => { const v = parseInt(suCarta(c).slice(1), 16); return rgb((v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255); }, scrivibile = (t: string) => [...t.normalize('NFC').replace(/²/g, '2').replace(/³/g, '3').replace(/⌀/g, 'Ø')].filter((c) => noti.has(c.codePointAt(0)!)).join('');
  // drawSvgPath ha la y verso il basso.
  const giu = (q: Punto): Punto => { const [x, y] = m(q); return [x, -y]; };
  for (const x of s) {
    if (x.t === 'linea') { const c = percorso(x.p, x.chiusa, giu) + (x.buchi ?? []).map((q) => percorso(q, true, giu)).join(''); if (x.pieno) p.drawSvgPath(c, { x: 0, y: 0, color: tinta(x.colore) }); else p.drawSvgPath(c, { x: 0, y: 0, borderColor: tinta(x.colore), borderWidth: Math.max(0.18, x.spessore * P), borderLineCap: LineCapStyle.Round }); continue; }
    const o = m(x.o), corpo = x.h * g.k * P * 1.38, alta = x.h * g.k * P, r = x.s.split('\n').map(scrivibile); if (corpo < 0.3) continue;
    r.forEach((t, i) => { const u = -f.widthOfTextAtSize(t, corpo) * x.ax, v = -alta * x.ay - (i - (r.length - 1) * (1 - x.ay)) * alta * 1.6, c = Math.cos(x.ang), z = Math.sin(x.ang); if (t) p.drawText(t, { x: o[0] + u * c - v * z, y: o[1] + u * z + v * c, size: corpo, font: f, color: tinta(x.colore), rotate: degrees(x.ang * 180 / Math.PI) }); });
  }
  p.drawLine({ start: { x: 10 * P, y: 14 * P }, end: { x: (g.L - 10) * P, y: 14 * P }, thickness: 0.5, color: rgb(0, 0, 0) });
  const nota = `${g.scala ? `Scala 1:${g.scala}` : 'Non in scala'} · ${g.foglio}`; p.drawText(scrivibile(titolo).slice(0, 90), { x: 10 * P, y: 8.5 * P, size: 9, font: f }); p.drawText(nota, { x: (g.L - 10) * P - f.widthOfTextAtSize(nota, 9), y: 8.5 * P, size: 9, font: f });
  return d.save();
}

// ————— Lettura degli SVG —————
type M = [number, number, number, number, number, number];
const per = (m: M, k: M): M => [m[0] * k[0] + m[2] * k[1], m[1] * k[0] + m[3] * k[1], m[0] * k[2] + m[2] * k[3], m[1] * k[2] + m[3] * k[3], m[0] * k[4] + m[2] * k[5] + m[4], m[1] * k[4] + m[3] * k[5] + m[5]];
const NOMI: Record<string, string> = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', lime: '#00ff00', blue: '#0000ff', yellow: '#ffff00', cyan: '#00ffff', aqua: '#00ffff', magenta: '#ff00ff', orange: '#ffa500', gray: '#808080', grey: '#808080', purple: '#800080', brown: '#a52a2a', pink: '#ffc0cb', navy: '#000080', gold: '#ffd700', silver: '#c0c0c0', maroon: '#800000', teal: '#008080', olive: '#808000' };
const tinta = (c?: string): string | null => { if (!c) return null; const v = c.trim().toLowerCase(); if (v === 'none' || v === 'transparent') return null; if (/^#[0-9a-f]{6}/.test(v)) return v.slice(0, 7); if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map((x) => x + x).join('')}`; const r = /^rgba?\(([^)]+)\)/.exec(v); if (r) return `#${r[1].split(/[\s,/]+/).slice(0, 3).map((x) => Math.min(255, Math.round(x.endsWith('%') ? parseFloat(x) * 2.55 : Number(x))).toString(16).padStart(2, '0')).join('')}`; return NOMI[v] ?? '#000000'; };
const numeri = (t = '') => (t.match(/[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/gi) ?? []).map(Number);
function trasforma(t = ''): M { let m: M = [1, 0, 0, 1, 0, 0]; for (const [, nome, arg] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) { const v = numeri(arg), g = (v[0] ?? 0) * Math.PI / 180; const k: M | null = nome === 'matrix' && v.length === 6 ? (v as M) : nome === 'translate' ? [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0] : nome === 'scale' ? [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0] : nome === 'rotate' ? per(per([1, 0, 0, 1, v[1] ?? 0, v[2] ?? 0], [Math.cos(g), Math.sin(g), -Math.sin(g), Math.cos(g), 0, 0]), [1, 0, 0, 1, -(v[1] ?? 0), -(v[2] ?? 0)]) : nome === 'skewX' ? [1, 0, Math.tan(g), 1, 0, 0] : nome === 'skewY' ? [1, Math.tan(g), 0, 1, 0, 0] : null; if (k) m = per(m, k); } return m; }
/** Comandi di un tracciato, curve comprese, ridotti a punti. */
export function tracciato(t: string): { p: Punto[]; chiusa: boolean }[] {
  const esce: { p: Punto[]; chiusa: boolean }[] = []; let c: Punto[] = [], x = 0, y = 0, x0 = 0, y0 = 0, cx = 0, cy = 0, prima = '';
  const chiudi = (z: boolean) => { if (c.length > 1) esce.push({ p: c, chiusa: z }); c = []; }, a = (u: number, v: number) => { if (!c.length) c.push([x, y]); x = u; y = v; c.push([x, y]); };
  const bez = (p: number[], k = 14) => { const [a1, b1, a2, b2, a3, b3] = p, [u, v] = [x, y]; for (let i = 1; i <= k; i++) { const s = i / k, r = 1 - s; a(r ** 3 * u + 3 * r * r * s * a1 + 3 * r * s * s * a2 + s ** 3 * a3, r ** 3 * v + 3 * r * r * s * b1 + 3 * r * s * s * b2 + s ** 3 * b3); } };
  for (const [, k, resto] of t.matchAll(/([a-df-z])([^a-df-z]*)/gi)) {
    const K = k.toUpperCase(), r = k !== K, q = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[K]; if (q === undefined) continue;
    if (K === 'Z') { if (c.length) { const u = c.at(-1)!; if (c.length > 2 && Math.hypot(u[0] - c[0][0], u[1] - c[0][1]) < 1e-9) c.pop(); } chiudi(true); x = x0; y = y0; prima = K; continue; }
    // Nei flag degli archi le cifre possono essere attaccate: «0 01» vale tre numeri.
    const v = K === 'A' ? [...resto.matchAll(/\s*,?\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,?\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,?\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,?\s*([01])\s*,?\s*([01])\s*,?\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*,?\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/gi)].flatMap((g) => g.slice(1, 8).map(Number)) : numeri(resto);
    for (let i = 0; i + q <= v.length; i += q) {
      const g = v.slice(i, i + q), X = (n: number) => (r ? n + x : n), Y = (n: number) => (r ? n + y : n);
      if (K === 'M') { if (!i) { chiudi(false); x = x0 = X(g[0]); y = y0 = Y(g[1]); } else a(X(g[0]), Y(g[1])); }
      else if (K === 'L') a(X(g[0]), Y(g[1])); else if (K === 'H') a(X(g[0]), y); else if (K === 'V') a(x, Y(g[0]));
      else if (K === 'C') { const w = [X(g[0]), Y(g[1]), X(g[2]), Y(g[3]), X(g[4]), Y(g[5])]; cx = w[2]; cy = w[3]; bez(w); }
      else if (K === 'S') { const s = 'CS'.includes(prima) ? [2 * x - cx, 2 * y - cy] : [x, y], w = [...s, X(g[0]), Y(g[1]), X(g[2]), Y(g[3])]; cx = w[2]; cy = w[3]; bez(w); }
      else if (K === 'Q' || K === 'T') { const s = K === 'Q' ? [X(g[0]), Y(g[1])] : 'QT'.includes(prima) ? [2 * x - cx, 2 * y - cy] : [x, y], e = K === 'Q' ? [X(g[2]), Y(g[3])] : [X(g[0]), Y(g[1])]; cx = s[0]; cy = s[1]; bez([x + (2 / 3) * (s[0] - x), y + (2 / 3) * (s[1] - y), e[0] + (2 / 3) * (s[0] - e[0]), e[1] + (2 / 3) * (s[1] - e[1]), e[0], e[1]]); }
      else if (K === 'A') {
        let [rx, ry] = [Math.abs(g[0]), Math.abs(g[1])]; const f = g[2] * Math.PI / 180, ex = X(g[5]), ey = Y(g[6]), C = Math.cos(f), S = Math.sin(f), dx = (x - ex) / 2, dy = (y - ey) / 2, u = C * dx + S * dy, w = -S * dx + C * dy; if (!rx || !ry || (!dx && !dy)) { a(ex, ey); prima = K; continue; }
        const z = (u * u) / (rx * rx) + (w * w) / (ry * ry); if (z > 1) { rx *= Math.sqrt(z); ry *= Math.sqrt(z); }
        const j = (g[3] === g[4] ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * w * w - ry * ry * u * u) / (rx * rx * w * w + ry * ry * u * u))), cu = (j * rx * w) / ry, cw = (-j * ry * u) / rx, ox = C * cu - S * cw + (x + ex) / 2, oy = S * cu + C * cw + (y + ey) / 2, t0 = Math.atan2((w - cw) / ry, (u - cu) / rx); let dt = Math.atan2((-w - cw) / ry, (-u - cu) / rx) - t0; if (g[4] && dt < 0) dt += 2 * Math.PI; if (!g[4] && dt > 0) dt -= 2 * Math.PI;
        const n = Math.max(2, Math.ceil(Math.abs(dt) / (Math.PI / 18))); for (let i2 = 1; i2 <= n; i2++) { const h = t0 + (dt * i2) / n; a(ox + rx * Math.cos(h) * C - ry * Math.sin(h) * S, oy + rx * Math.cos(h) * S + ry * Math.sin(h) * C); }
      }
      prima = K;
    }
  }
  chiudi(false); return esce;
}
const entita = (t: string) => t.replace(/<[^>]+>/g, '').replace(/&#(x?)([0-9a-f]+);/gi, (_, h, v) => String.fromCodePoint(parseInt(v, h ? 16 : 10))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
/** Legge un SVG come insieme di linee e testi, con y verso l'alto. Sfumature, immagini e ritagli non diventano linee. */
export function leggiSvg(sorgente: string): { forme: { p: Punto[]; chiusa: boolean; colore: string; pieno: boolean }[]; testi: { o: Punto; h: number; s: string; colore: string }[]; mm: boolean } {
  const t = sorgente.replace(/<!--[\s\S]*?-->|<!DOCTYPE[^>]*(\[[\s\S]*?\])?>|<\?[\s\S]*?\?>/g, ''), stili = new Map<string, Record<string, string>>(), voci = (x: string) => Object.fromEntries(x.split(';').map((y) => y.split(':').map((z) => z.trim())).filter((y) => y.length === 2));
  for (const [, c] of t.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) for (const [, k, d] of c.replace(/<!\[CDATA\[|\]\]>/g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) for (const s of k.split(',')) stili.set(s.trim(), { ...stili.get(s.trim()), ...voci(d) });
  type Stato = { m: M; fill?: string; stroke?: string; corpo: number; nascosto: boolean }; const pila: { nome: string; s: Stato }[] = [], forme: ReturnType<typeof leggiSvg>['forme'] = [], testi: ReturnType<typeof leggiSvg>['testi'] = []; let s: Stato = { m: [1, 0, 0, -1, 0, 0], corpo: 16, nascosto: false }, mm = false, primo = true;
  for (const g of t.matchAll(/<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g)) {
    const nome = g[2].replace(/^svg:/, ''); if (g[1]) { while (pila.length) { const x = pila.pop()!; s = x.s; if (x.nome === nome) break; } continue; }
    const a: Record<string, string> = Object.fromEntries([...g[3].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((x) => [x[1], x[2] ?? x[3]])), st = { ...stili.get(nome), ...(a.class ?? '').split(/\s+/).reduce((o, c) => ({ ...o, ...stili.get(`.${c}`) }), {}), ...stili.get(`#${a.id}`), ...voci(a.style ?? '') } as Record<string, string>, v = (k: string) => st[k] ?? a[k], prec = s;
    const N = (k: string, se = 0) => (a[k] === undefined ? se : parseFloat(a[k]) || 0);
    s = { m: a.transform ? per(s.m, trasforma(a.transform)) : s.m, fill: v('fill') ?? s.fill, stroke: v('stroke') ?? s.stroke, corpo: parseFloat(v('font-size') ?? '') || s.corpo, nascosto: s.nascosto || v('display') === 'none' || v('visibility') === 'hidden' || ['defs', 'clipPath', 'mask', 'pattern', 'symbol', 'marker'].includes(nome) };
    if (nome === 'svg' && primo) { primo = false; const b = numeri(a.viewBox), u = /mm|cm/.exec(a.width ?? '')?.[0]; if (b.length === 4 && u && parseFloat(a.width)) { const k = parseFloat(a.width) * (u === 'cm' ? 10 : 1) / b[2]; s.m = [k, 0, 0, -k, -b[0] * k, (b[1] + b[3]) * k]; mm = true; } else if (b.length === 4) s.m = [1, 0, 0, -1, -b[0], b[1] + b[3]]; else { const h = parseFloat(a.height ?? ''); if (h) s.m = [1, 0, 0, -1, 0, h]; } }
    const pieno = tinta(s.fill ?? '#000000'), bordo = tinta(s.stroke), colore = bordo ?? pieno, V = ([x, y]: Punto): Punto => [s.m[0] * x + s.m[2] * y + s.m[4], s.m[1] * x + s.m[3] * y + s.m[5]];
    const metti = (p: Punto[], chiusa: boolean) => { const q = p.map(V).filter((x) => Number.isFinite(x[0]) && Number.isFinite(x[1])); if (q.length > 1) forme.push({ p: q, chiusa, colore: colore!, pieno: Boolean(pieno) }); };
    const tondo = (cx: number, cy: number, rx: number, ry: number) => metti(Array.from({ length: 72 }, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 36), cy + ry * Math.sin((i * Math.PI) / 36)]), true);
    if (colore && !s.nascosto) switch (nome) {
      case 'path': for (const x of tracciato(a.d ?? '')) metti(x.p, x.chiusa); break;
      case 'rect': { const [x, y, w, h] = [N('x'), N('y'), N('width'), N('height')], r = Math.min(N('rx', N('ry')), w / 2, h / 2); if (w && h) { if (r) metti(([[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]] as const).flatMap(([a1, b1, d]) => Array.from({ length: 7 }, (_, i) => { const f = ((d + i * 15) * Math.PI) / 180; return [a1 + r * Math.cos(f), b1 + r * Math.sin(f)] as Punto; })), true); else metti([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true); } break; }
      case 'circle': tondo(N('cx'), N('cy'), N('r'), N('r')); break; case 'ellipse': tondo(N('cx'), N('cy'), N('rx'), N('ry')); break;
      case 'line': metti([[N('x1'), N('y1')], [N('x2'), N('y2')]], false); break;
      case 'polyline': case 'polygon': { const q = numeri(a.points), p: Punto[] = []; for (let i = 0; i + 1 < q.length; i += 2) p.push([q[i], q[i + 1]]); metti(p, nome === 'polygon'); break; }
      case 'text': { const dentro = entita(t.slice(g.index! + g[0].length, t.indexOf('</', g.index! + g[0].length) < 0 ? undefined : t.indexOf('</text', g.index!))).replace(/\s+/g, ' ').trim(); if (dentro) testi.push({ o: V([N('x'), N('y')]), h: s.corpo * 0.72 * Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2])), s: dentro, colore: pieno ?? colore }); break; }
    }
    if (g[4]) s = prec; else pila.push({ nome, s: prec });
  }
  return { forme, testi, mm };
}
