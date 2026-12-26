import type { CrossSection, ManifoldToplevel } from 'manifold-3d';
import { ErroreDisegno, type Passo, type Punto } from './lingua';

type P<C extends Passo['c']> = Extract<Passo, { c: C }>;
export type Tratto = { p: Punto[]; chiusa: boolean };
export type Pianta = { muri: Punto[][]; porte: (Tratto | { o: Punto; r: number; da: number; a: number })[]; finestre: Tratto[]; aree: (number | null)[]; avvisi: string[] };
const d = (a: Punto, b: Punto) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const area = (c: Punto[]) => c.reduce((s, p, i) => { const q = c[(i + 1) % c.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const dentro = ([x, y]: Punto, c: Punto[]) => { let si = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i][1] > y) !== (c[j][1] > y) && x < ((c[j][0] - c[i][0]) * (y - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) si = !si; return si; };

/**
 * Muri scritti per asse: qui si uniscono agli angoli, si tagliano porte e finestre e si misurano gli ambienti.
 * L'AI dice solo dove passano; la geometria pulita è compito della struttura.
 */
export function componi(K: ManifoldToplevel, muri: P<'muro'>[], porte: P<'porta'>[], finestre: P<'finestra'>[], ambienti: P<'ambiente'>[]): Pianta {
  const { CrossSection } = K, avvisi: string[] = [];
  const assi = muri.flatMap((m) => m.p.slice(1).map((b, i) => ({ a: m.p[i], b, s: m.s, riga: m.riga })).filter((x) => d(x.a, x.b) > 1e-9));
  if (!assi.length) { if (porte.length || finestre.length) throw new ErroreDisegno('porte e finestre vanno messe su un muro disegnato nello stesso blocco', (porte[0] ?? finestre[0]).riga); return { muri: [], porte: [], finestre: [], aree: ambienti.map(() => null), avvisi }; }
  const striscia = (a: Punto, b: Punto, s: number, ea: number, eb: number): Punto[] => { const l = d(a, b), u: Punto = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n: Punto = [-u[1] * s / 2, u[0] * s / 2], p: Punto = [a[0] - u[0] * ea, a[1] - u[1] * ea], q: Punto = [b[0] + u[0] * eb, b[1] + u[1] * eb]; return [[p[0] - n[0], p[1] - n[1]], [q[0] - n[0], q[1] - n[1]], [q[0] + n[0], q[1] + n[1]], [p[0] + n[0], p[1] + n[1]]]; };
  const forme: CrossSection[] = [];
  assi.forEach((x, i) => {
    const vicini = (p: Punto) => assi.filter((y, j) => j !== i && (d(p, y.a) < (x.s + y.s) / 2 || d(p, y.b) < (x.s + y.s) / 2));
    // Agli angoli il muro prosegue di mezzo spessore dell'altro; contro il fianco di un muro si ferma al suo asse.
    const punta = (p: Punto) => { const v = vicini(p); return v.length ? Math.max(...v.map((y) => y.s)) / 2 : 0; };
    forme.push(new CrossSection([striscia(x.a, x.b, x.s, 0, 0)]));
    for (const [p, q] of [[x.a, x.b], [x.b, x.a]] as const) {
      const v = vicini(p); if (!v.length) continue;
      const dritti = v.every((y) => { const l = d(x.a, x.b) * d(y.a, y.b), c = Math.abs(((x.b[0] - x.a[0]) * (y.b[0] - y.a[0]) + (x.b[1] - x.a[1]) * (y.b[1] - y.a[1])) / l); return c < 0.02 || c > 0.999; });
      if (dritti) { const l = d(p, q), e = Math.min(punta(p), l); forme.push(new CrossSection([striscia(p, [p[0] + (q[0] - p[0]) / l * e, p[1] + (q[1] - p[1]) / l * e], x.s, v.some((y) => Math.abs((x.b[0] - x.a[0]) * (y.b[1] - y.a[1]) - (x.b[1] - x.a[1]) * (y.b[0] - y.a[0])) > 1e-9 * l) ? punta(p) : 0, 0)])); }
      // Angoli non retti: un raccordo tondo dello spessore del muro chiude la fessura.
      else forme.push(CrossSection.circle(x.s / 2, 24).translate(p));
    }
  });
  let pieno = CrossSection.union(forme);
  const eps = Math.min(...assi.map((x) => x.s)) / 500, contorni = (c: CrossSection) => c.simplify(eps).toPolygons() as Punto[][];
  const vuoti = contorni(pieno).filter((c) => area(c) < 0);
  const aree = ambienti.map((x) => { const v = vuoti.filter((c) => dentro(x.o, c)).map((c) => Math.abs(area(c))); return v.length ? Math.min(...v) : null; });
  const buchi: CrossSection[] = [], sp: Pianta['porte'] = [], sf: Tratto[] = [];
  const posa = (x: P<'porta'> | P<'finestra'>) => {
    let m: { s: number; t: number; l: number; q: Punto; u: Punto; dist: number } | null = null;
    for (const y of assi) { const l = d(y.a, y.b), u: Punto = [(y.b[0] - y.a[0]) / l, (y.b[1] - y.a[1]) / l], t = Math.min(l, Math.max(0, (x.o[0] - y.a[0]) * u[0] + (x.o[1] - y.a[1]) * u[1])), q: Punto = [y.a[0] + u[0] * t, y.a[1] + u[1] * t], dist = d(q, x.o); if (!m || dist < m.dist - 1e-9 || (dist < m.dist + 1e-9 && l > m.l)) m = { s: y.s, t, l, q: y.a, u, dist }; }
    const w = m!, nome = x.c === 'porta' ? 'la porta' : 'la finestra';
    if (x.l > w.l) throw new ErroreDisegno(`${nome} è più larga del muro`, x.riga);
    if (w.dist > w.s * 2) avvisi.push(`Riga ${x.riga}: ${nome} era lontana dal muro ed è stata portata sul più vicino.`);
    const t = Math.min(w.l - x.l / 2, Math.max(x.l / 2, w.t)), c: Punto = [w.q[0] + w.u[0] * t, w.q[1] + w.u[1] * t];
    const a: Punto = [c[0] - w.u[0] * x.l / 2, c[1] - w.u[1] * x.l / 2], b: Punto = [c[0] + w.u[0] * x.l / 2, c[1] + w.u[1] * x.l / 2];
    buchi.push(new CrossSection([striscia(a, b, w.s * 1.02, 0, 0)]));
    return { a, b, c, u: w.u, n: [-w.u[1], w.u[0]] as Punto, s: w.s };
  };
  for (const x of porte) {
    const g = posa(x), lato = x.verso ? Math.sign((x.verso[0] - g.c[0]) * g.n[0] + (x.verso[1] - g.c[1]) * g.n[1]) || 1 : 1, n: Punto = [g.n[0] * lato, g.n[1] * lato];
    // «Sinistra» e «destra» viste da chi sta nella stanza verso cui la porta si apre e guarda il muro.
    const [k, z] = (x.cardine === 'sinistra') === (lato > 0) ? [g.a, g.b] : [g.b, g.a], h: Punto = [k[0] + n[0] * g.s / 2, k[1] + n[1] * g.s / 2], f: Punto = [h[0] + n[0] * x.l, h[1] + n[1] * x.l];
    sp.push({ p: [h, f], chiusa: false });
    const g1 = Math.atan2(n[1], n[0]), g2 = Math.atan2(z[1] - k[1], z[0] - k[0]), giro = Math.sin(g2 - g1) > 0;
    sp.push({ o: h, r: x.l, da: giro ? g1 : g2, a: giro ? g2 : g1 });
  }
  for (const x of finestre) { const g = posa(x); sf.push({ p: striscia(g.a, g.b, g.s, 0, 0), chiusa: true }, { p: [g.a, g.b], chiusa: false }); }
  if (buchi.length) pieno = CrossSection.difference([pieno, ...buchi]);
  return { muri: contorni(pieno).filter((c) => c.length > 2), porte: sp, finestre: sf, aree, avvisi };
}
