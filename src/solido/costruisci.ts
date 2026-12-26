import type { CrossSection, Manifold, ManifoldToplevel, Mat4 } from 'manifold-3d';
import { LIBRERIA } from './libreria';
import { solidoDa } from './importa';
import { pieni, rilievo, type Risorse } from './rilievo';
import { ErroreSolido, Intervallo, leggi, type Espressione, type Istruzione, type Valore } from './lingua';

type Forma = { d: 2; v: CrossSection } | { d: 3; v: Manifold };
/** Contorni di una scritta, con y verso l'alto. */
export type Scritta = (testo: string, corpo: number) => { contorni: [number, number][][]; larghezza: number };
type Ambito = { v: Map<string, Valore>; m: Map<string, Extract<Istruzione, { t: 'modulo' }> & { dove: Ambito }>; f: Map<string, Extract<Istruzione, { t: 'funzione' }> & { dove: Ambito }>; su?: Ambito; figli?: { corpo: Istruzione[]; dove: Ambito } };

const RAD = Math.PI / 180, TEMPO = 12_000, PROFONDITA = 120;
const num = (v: Valore, se: number) => (typeof v === 'number' && Number.isFinite(v) ? v : se);
const vero = (v: Valore) => (Array.isArray(v) ? v.length > 0 : Boolean(v));
const elenco = (v: Valore): Valore[] => {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (!(v instanceof Intervallo)) return v === undefined ? [] : [v];
  const e: number[] = [], n = Math.floor((v.a - v.da) / v.passo + 1e-9);
  if (!Number.isFinite(n) || n > 20_000) throw new ErroreSolido('un ciclo ha troppi passi');
  for (let i = 0; i <= n; i++) e.push(v.da + i * v.passo);
  return e;
};
const testo = (v: Valore): string => (typeof v === 'string' ? v : Array.isArray(v) ? `[${v.map(testo).join(', ')}]` : typeof v === 'number' ? String(Number(v.toPrecision(6))) : String(v ?? 'undef'));
const uguali = (a: Valore, b: Valore): boolean => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => uguali(x, b[i])) : a === b);
/** Gradi esatti: senza, i seni di 90 e 180 lasciano facce storte di miliardesimi. */
const pulito = (x: number) => (Math.abs(x) < 1e-12 ? 0 : Math.abs(Math.abs(x) - 1) < 1e-12 ? Math.sign(x) : x);
const FUNZIONI: Record<string, (...a: any[]) => Valore> = {
  sin: (x) => pulito(Math.sin(x * RAD)), cos: (x) => pulito(Math.cos(x * RAD)), tan: (x) => Math.tan(x * RAD), asin: (x) => Math.asin(x) / RAD, acos: (x) => Math.acos(x) / RAD, atan: (x) => Math.atan(x) / RAD, atan2: (y, x) => Math.atan2(y, x) / RAD,
  abs: Math.abs, sqrt: Math.sqrt, pow: Math.pow, exp: Math.exp, ln: Math.log, log: Math.log10, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  min: (...a) => Math.min(...(Array.isArray(a[0]) ? a[0] : a)), max: (...a) => Math.max(...(Array.isArray(a[0]) ? a[0] : a)),
  len: (v) => (Array.isArray(v) || typeof v === 'string' ? v.length : undefined), concat: (...a) => a.flatMap((x) => (Array.isArray(x) ? x : [x])), str: (...a) => a.map(testo).join(''),
  norm: (v) => Math.hypot(...v), cross: (a, b) => (a.length === 2 ? a[0] * b[1] - a[1] * b[0] : [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]),
  is_undef: (v) => v === undefined, is_num: (v) => typeof v === 'number', is_list: Array.isArray, is_string: (v) => typeof v === 'string', is_bool: (v) => typeof v === 'boolean', chr: (n) => String.fromCodePoint(n), ord: (t) => t.codePointAt(0),
  // Senza vero caso: lo stesso modello deve uscire uguale ogni volta.
  rands: (a, b, n, s = 1) => { let k = (s * 2654435761) >>> 0; return Array.from({ length: Math.min(n, 5_000) }, () => { k = (Math.imul(k, 1664525) + 1013904223) >>> 0; return a + (b - a) * (k / 4294967296); }); },
  lookup: (x, t) => { const p = [...t].sort((a, b) => a[0] - b[0]); if (x <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (x <= p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (x - p[i - 1][0])) / (p[i][0] - p[i - 1][0]); return p.at(-1)![1]; },
};
/** Nomi dei parametri nell'ordine in cui si possono scrivere senza nome. */
const ORDINE: Record<string, string[]> = {
  cube: ['size', 'center'], sphere: ['r'], cylinder: ['h', 'r1', 'r2', 'center'], square: ['size', 'center'], circle: ['r'], polygon: ['points', 'paths'], polyhedron: ['points', 'faces'], text: ['text', 'size', 'font', 'halign', 'valign'],
  translate: ['v'], rotate: ['a', 'v'], scale: ['v'], mirror: ['v'], resize: ['newsize', 'auto'], multmatrix: ['m'], color: ['c'], offset: ['r'], linear_extrude: ['height', 'center', 'convexity', 'twist', 'slices', 'scale'], rotate_extrude: ['angle'], projection: ['cut'], children: ['i'],
  immagine_contorno: ['larghezza'], immagine_rilievo: ['larghezza', 'base', 'rilievo', 'inverti'], immagine_profondita: ['larghezza', 'base', 'rilievo', 'sfondo'], disegno_allegato: ['larghezza'], modello_allegato: [],
};

let pronti: Istruzione[] | null = null;
export function costruisci(sorgente: string, K: ManifoldToplevel, scritta?: Scritta, PASSI = 400_000, risorse: Risorse = {}): Manifold {
  const { Manifold, CrossSection } = K;
  const fine = Date.now() + TEMPO; let passi = 0, fondo = 0;
  const conta = (riga: number) => { if (++passi > PASSI || (passi % 64 === 0 && Date.now() > fine)) throw new ErroreSolido('il modello è troppo complesso: semplificalo', riga); };
  const nuovo = (su?: Ambito, figli?: Ambito['figli']): Ambito => ({ v: new Map(), m: new Map(), f: new Map(), su, figli });
  const cerca = <C extends 'v' | 'm' | 'f'>(a: Ambito | undefined, c: C, n: string): any => { for (let x = a; x; x = x.su) if (x[c].has(n)) return x[c].get(n); return undefined; };

  const calcola = (e: Espressione, a: Ambito): Valore => {
    conta(e.riga);
    switch (e.t) {
      case 'v': return e.v;
      case 'nome': {
        for (let x: Ambito | undefined = a; x; x = x.su) if (x.v.has(e.n!)) return x.v.get(e.n!);
        if (e.n === 'PI') return Math.PI; if (e.n![0] === '$') return undefined;
        throw new ErroreSolido(`«${e.n}» non ha un valore`, e.riga);
      }
      case '?': return vero(calcola(e.a!, a)) ? calcola(e.b!, a) : calcola(e.c!, a);
      case 'uno': { const x = calcola(e.a!, a); return e.n === '!' ? !vero(x) : e.n === '+' ? x : opera('*', -1, x, e.riga); }
      case 'bin': {
        const x = calcola(e.a!, a);
        if (e.n === '&&') return vero(x) && vero(calcola(e.b!, a)); if (e.n === '||') return vero(x) || vero(calcola(e.b!, a));
        return opera(e.n!, x, calcola(e.b!, a), e.riga);
      }
      case 'indice': { const v = calcola(e.a!, a), i = calcola(e.b!, a); return (Array.isArray(v) || typeof v === 'string') && typeof i === 'number' ? v[Math.floor(i)] : undefined; }
      case 'elenco': return e.voci!.flatMap((x) => voci(x, a));
      case 'intervallo': { const x = calcola(e.a!, a), y = calcola(e.b!, a), z = e.c && calcola(e.c, a); if ([x, y, ...(e.c ? [z] : [])].some((n) => typeof n !== 'number') || (e.c && y === 0)) throw new ErroreSolido('intervallo non valido', e.riga); return e.c ? new Intervallo(x as number, y as number, z as number) : new Intervallo(x as number, 1, y as number); }
      case 'sia': { const n = nuovo(a); for (const x of e.argomenti!) if (x.nome) n.v.set(x.nome, calcola(x.e, n)); return calcola(e.a!, n); }
      case 'chiama': {
        const f = cerca(a, 'f', e.n!);
        if (f) {
          if (++fondo > PROFONDITA) throw new ErroreSolido(`«${e.n}» richiama sé stessa senza fermarsi`, e.riga);
          const r = calcola(f.e, lega(f.parametri, e.argomenti!, f.dove, a)); fondo--; return r;
        }
        if (e.n === 'larghezza_testo') { const v = e.argomenti!.map((x) => calcola(x.e, a)), c = num(v[1], 10); return scritta ? scritta(testo(v[0] ?? ''), c).larghezza : testo(v[0] ?? '').length * c; }
        const g = Object.hasOwn(FUNZIONI, e.n!) ? FUNZIONI[e.n!] : undefined;
        if (!g) throw new ErroreSolido(`la funzione «${e.n}» non esiste`, e.riga);
        try { const r = g(...e.argomenti!.map((x) => calcola(x.e, a))); return typeof r === 'number' && Number.isNaN(r) ? undefined : r; } catch (x) { if (x instanceof ErroreSolido) throw x; throw new ErroreSolido(`«${e.n}» ha ricevuto valori sbagliati`, e.riga); }
      }
    }
    throw new ErroreSolido('espressione non valida', e.riga);
  };
  const voci = (e: Espressione, a: Ambito): Valore[] => {
    if (e.t === 'per') return giri(e.argomenti!, a, e.riga).flatMap((n) => voci(e.a!, n));
    if (e.t === 'sia') { const n = nuovo(a); for (const x of e.argomenti!) if (x.nome) n.v.set(x.nome, calcola(x.e, n)); return voci(e.a!, n); }
    if (e.t === 'se') return vero(calcola(e.a!, a)) ? voci(e.b!, a) : e.c ? voci(e.c, a) : [];
    if (e.t === 'each') return voci(e.a!, a).flatMap(elenco);
    return [calcola(e, a)];
  };
  const giri = (arg: { nome?: string; e: Espressione }[], a: Ambito, riga: number): Ambito[] => arg.reduce<Ambito[]>((tutti, x) => tutti.flatMap((n) => elenco(calcola(x.e, n)).map((v) => { conta(riga); const m = nuovo(n); if (x.nome) m.v.set(x.nome, v); return m; })), [a]);
  const opera = (n: string, x: Valore, y: Valore, riga: number): Valore => {
    if (n === '==') return uguali(x, y); if (n === '!=') return !uguali(x, y);
    if (typeof x === 'number' && typeof y === 'number') switch (n) {
      case '+': return x + y; case '-': return x - y; case '*': return x * y; case '/': return x / y; case '%': return x % y; case '^': return x ** y;
      case '<': return x < y; case '<=': return x <= y; case '>': return x > y; case '>=': return x >= y;
    }
    if (Array.isArray(x) && Array.isArray(y)) {
      if (n === '+' || n === '-') return x.slice(0, y.length).map((v, i) => opera(n, v, y[i], riga));
      if (n === '*' && !Array.isArray(x[0]) && !Array.isArray(y[0])) return x.reduce<number>((s, v, i) => s + num(v, 0) * num(y[i], 0), 0);
      if (n === '*' && Array.isArray(x[0]) && !Array.isArray(y[0])) return x.map((r) => opera('*', r, y, riga));
    }
    if (Array.isArray(x) && typeof y === 'number' && '*/'.includes(n)) return x.map((v) => opera(n, v, y, riga));
    if (typeof x === 'number' && Array.isArray(y) && n === '*') return y.map((v) => opera(n, x, v, riga));
    if (typeof x === 'string' && typeof y === 'string' && '<=>='.includes(n)) return n[0] === '<' ? x < y : x > y;
    return undefined;
  };
  const lega = (par: { nome: string; e?: Espressione }[], arg: { nome?: string; e: Espressione }[], dove: Ambito, da: Ambito, figli?: Ambito['figli']): Ambito => {
    const n = nuovo(dove, figli); let i = 0;
    // Le variabili speciali ($fn e simili) valgono anche dentro ciò che si chiama.
    for (let x: Ambito | undefined = da; x; x = x.su) for (const [k, v] of x.v) if (k[0] === '$' && !n.v.has(k)) n.v.set(k, v);
    for (const x of arg) { const nome = x.nome ?? par[i++]?.nome; if (nome) n.v.set(nome, calcola(x.e, da)); }
    for (const q of par) if (!n.v.has(q.nome)) n.v.set(q.nome, q.e && calcola(q.e, n));
    return n;
  };

  const unisci = (f: Forma[], riga: number): Forma | null => {
    if (f.length < 2) return f[0] ?? null;
    if (f.some((x) => x.d !== f[0].d)) throw new ErroreSolido('qui si mescolano forme piane e solidi: serve linear_extrude', riga);
    return f[0].d === 3 ? { d: 3, v: Manifold.union(f.map((x) => x.v as Manifold)) } : { d: 2, v: CrossSection.union(f.map((x) => x.v as CrossSection)) };
  };
  /** Esegue un blocco: prima moduli, funzioni e variabili (vince l'ultima assegnazione), poi le forme, una per istruzione. */
  const esegui = (corpo: Istruzione[], a: Ambito): Forma[] => {
    const ultime = new Map<string, Espressione>();
    for (const s of corpo) if (s.t === 'modulo') a.m.set(s.nome, { ...s, dove: a }); else if (s.t === 'funzione') a.f.set(s.nome, { ...s, dove: a }); else if (s.t === 'assegna') ultime.set(s.nome, s.e);
    for (const [n, e] of ultime) a.v.set(n, calcola(e, a));
    return corpo.flatMap((s) => { const f = una(s, a); return f ? [f] : []; });
  };
  function una(s: Istruzione, a: Ambito): Forma | null {
    conta(s.riga);
    if (s.t === 'blocco') return unisci(esegui(s.corpo, nuovo(a)), s.riga);
    if (s.t === 'se') { const r = vero(calcola(s.e, a)) ? s.si : s.no; return r ? una(r, nuovo(a)) : null; }
    if (s.t !== 'chiama' || /[*%]/.test(s.segno)) return null;
    return chiama(s, a);
  }
  const corpoDi = (s?: Istruzione): Istruzione[] => (!s ? [] : s.t === 'blocco' ? s.corpo : [s]);

  const chiama = (s: Extract<Istruzione, { t: 'chiama' }>, a: Ambito): Forma | null => {
    // Qualche AI traduce il nome in inglese: è lo stesso pezzo.
    if (/^image_(contorno|rilievo|profondita)$/.test(s.nome)) s = { ...s, nome: s.nome.replace('image', 'immagine') };
    const riga = s.riga, mio = cerca(a, 'm', s.nome);
    if (mio) {
      if (++fondo > PROFONDITA) throw new ErroreSolido(`«${s.nome}» richiama sé stesso senza fermarsi`, riga);
      const dentro = lega(mio.parametri, s.argomenti, mio.dove, a, { corpo: corpoDi(s.figli), dove: a });
      dentro.v.set('$children', corpoDi(s.figli).filter((x) => x.t === 'chiama' || x.t === 'se' || x.t === 'blocco').length);
      const r = unisci(esegui(corpoDi(mio.corpo), dentro), riga); fondo--; return r;
    }
    if (s.nome === 'for' || s.nome === 'intersection_for') {
      const f = giri(s.argomenti, a, riga).flatMap((n) => { const x = unisci(esegui(corpoDi(s.figli), nuovo(n)), riga); return x ? [x] : []; });
      return s.nome === 'for' ? unisci(f, riga) : interseca(f);
    }
    if (s.nome === 'echo') return null;
    if (s.nome === 'assert') { if (s.argomenti[0] && !vero(calcola(s.argomenti[0].e, a))) throw new ErroreSolido(`misure non compatibili${s.argomenti[1] ? `: ${testo(calcola(s.argomenti[1].e, a))}` : ''}`, riga); return null; }
    const o: Record<string, Valore> = {}; let k = 0; const dentro = nuovo(a);
    for (const x of s.argomenti) { const v = calcola(x.e, a), n = x.nome ?? ORDINE[s.nome]?.[k++]; if (n) { o[n] = v; if (n[0] === '$' || s.nome === 'let') dentro.v.set(n, v); } }
    if (s.nome === 'children') {
      let x: Ambito | undefined = a; while (x && !x.figli) x = x.su;
      if (!x?.figli) return null;
      const c = x.figli.corpo.filter((y) => y.t === 'chiama' || y.t === 'se' || y.t === 'blocco'), base = x.figli.corpo.filter((y) => !(c as Istruzione[]).includes(y)), n = nuovo(x.figli.dove);
      for (let y: Ambito | undefined = a; y; y = y.su) for (const [q, v] of y.v) if (q[0] === '$' && !n.v.has(q)) n.v.set(q, v);
      return unisci(esegui([...base, ...(o.i === undefined ? c : elenco(o.i).flatMap((i) => c[num(i, -1)] ?? []))], n), riga);
    }
    const lati = (r: number) => { const fn = num(o.$fn ?? cerca(a, 'v', '$fn'), 0); return fn >= 3 ? Math.min(360, Math.floor(fn)) : Math.min(180, Math.max(16, Math.ceil(Math.min(360 / num(o.$fa ?? cerca(a, 'v', '$fa'), 5), (2 * Math.PI * Math.abs(r)) / num(o.$fs ?? cerca(a, 'v', '$fs'), 0.5))))); };
    const vec = (v: Valore, n: number, se: number): number[] => (typeof v === 'number' ? Array(n).fill(v) : Array.from({ length: n }, (_, i) => num(Array.isArray(v) ? v[i] : undefined, se)));
    const positivo = (v: Valore, cosa: string) => { if (typeof v !== 'number' || !(v > 0) || !Number.isFinite(v)) throw new ErroreSolido(`${s.nome}: ${cosa} deve essere maggiore di zero`, riga); return v; };
    const raggio = (r: Valore, d: Valore, se?: number) => (typeof d === 'number' ? d / 2 : typeof r === 'number' ? r : se);
    const tre = (v: Manifold): Forma => ({ d: 3, v }), due = (v: CrossSection): Forma => ({ d: 2, v });

    switch (s.nome) {
      case 'cube': { const v = vec(o.size, 3, 1); v.forEach((x) => positivo(x, 'ogni lato')); return tre(Manifold.cube(v as any, o.center === true)); }
      case 'sphere': { const r = positivo(raggio(o.r, o.d, 1), 'il raggio'); return tre(Manifold.sphere(r, lati(r))); }
      case 'cylinder': {
        // cylinder(h, r) e cylinder(h, r1, r2): il secondo valore senza nome vale per entrambi se manca il terzo.
        const comune = raggio(o.r, o.d) ?? (o.r2 === undefined && o.d2 === undefined ? raggio(o.r1, o.d1) : undefined), b = raggio(o.r1, o.d1) ?? comune ?? 1, t = raggio(o.r2, o.d2) ?? comune ?? 1, h = positivo(o.h ?? 1, 'l’altezza');
        if (b < 0 || t < 0 || b + t <= 0) throw new ErroreSolido('cylinder: il raggio deve essere maggiore di zero', riga);
        const n = lati(Math.max(b, t)), v = b > 0 ? Manifold.cylinder(h, b, t, n, o.center === true) : Manifold.cylinder(h, t, 0, n).mirror([0, 0, 1]).translate([0, 0, o.center === true ? h / 2 : h]);
        return tre(v);
      }
      case 'square': { const v = vec(o.size, 2, 1); v.forEach((x) => positivo(x, 'ogni lato')); return due(CrossSection.square(v as any, o.center === true)); }
      case 'circle': { const r = positivo(raggio(o.r, o.d, 1), 'il raggio'); return due(CrossSection.circle(r, lati(r))); }
      case 'polygon': {
        const p = elenco(o.points).map((x) => vec(x, 2, 0) as [number, number]);
        const giro = (c: [number, number][], su: boolean) => { const area = c.reduce((t, q, i) => { const z = c[(i + 1) % c.length]; return t + q[0] * z[1] - z[0] * q[1]; }, 0); return area > 0 === su ? c : [...c].reverse(); };
        const c = o.paths === undefined ? [p] : elenco(o.paths).map((q) => elenco(q).map((i) => p[num(i, -1)]).filter(Boolean));
        if (!c[0] || c[0].length < 3) throw new ErroreSolido('polygon: servono almeno tre punti', riga);
        return due(new CrossSection(c.map((q, i) => giro(q, i === 0))));
      }
      case 'polyhedron': {
        const p = elenco(o.points ?? undefined).map((x) => vec(x, 3, 0)), f = elenco(o.faces ?? o.triangles).map((x) => elenco(x).map((i) => num(i, 0)));
        const tri = f.flatMap((q) => q.slice(2).flatMap((_, i) => [q[0], q[i + 2], q[i + 1]]));
        const prova = (t: number[]) => { const m = new K.Mesh({ numProp: 3, vertProperties: new Float32Array(p.flat()), triVerts: new Uint32Array(t) }); m.merge(); return new Manifold(m); };
        try { let v = prova(tri); if (v.volume() < 0) v = prova(tri.map((_, i) => tri[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i])); return tre(v); } catch { throw new ErroreSolido('polyhedron: le facce non chiudono un solido', riga); }
      }
      case 'text': {
        if (!scritta) throw new ErroreSolido('le scritte non sono disponibili qui', riga);
        const corpo = positivo(o.size ?? 10, 'la grandezza'), t = scritta(testo(o.text ?? ''), corpo);
        if (!t.contorni.length) return null;
        let v = new CrossSection(t.contorni); if (v.area() < 0 || v.isEmpty()) v = new CrossSection(t.contorni.map((c) => [...c].reverse()));
        const b = v.bounds(), x = o.halign === 'center' ? -t.larghezza / 2 : o.halign === 'right' ? -t.larghezza : 0, y = o.valign === 'center' ? -(b.min[1] + b.max[1]) / 2 : o.valign === 'top' ? -b.max[1] : o.valign === 'bottom' ? -b.min[1] : 0;
        return due(v.translate([x, y]));
      }
      case 'immagine_contorno': case 'disegno_allegato': {
        const c = s.nome === 'disegno_allegato' ? risorse.disegno : risorse.contorno; if (!c) throw new ErroreSolido(s.nome === 'disegno_allegato' ? 'disegno_allegato: serve un DWG, DXF o SVG allegato con linee chiuse' : 'immagine_contorno: serve un’immagine allegata', riga);
        // Un disegno senza larghezza resta nelle sue misure; una foto non ne ha, quindi prende 80 mm. Si ingrandisce prima di costruire: sotto il millimetro i dettagli si perdono.
        const x = c.flat().map((q) => q[0]), y = c.flat().map((q) => q[1]), e = (v: number[]) => v.reduce(([a, b], w) => [Math.min(a, w), Math.max(b, w)], [Infinity, -Infinity]), [[x0, x1], [y0, y1]] = [e(x), e(y)];
        const k = o.larghezza !== undefined ? positivo(o.larghezza, 'la larghezza') / (x1 - x0) : s.nome === 'disegno_allegato' ? 1 : 80 / (x1 - x0);
        return due(new CrossSection(pieni(c).map((q) => q.map((w) => [(w[0] - (x0 + x1) / 2) * k, (w[1] - (y0 + y1) / 2) * k] as [number, number]))));
      }
      case 'immagine_rilievo': case 'immagine_profondita': {
        const p = s.nome === 'immagine_profondita', a = p ? risorse.profondita : risorse.luce; if (!a) throw new ErroreSolido(`${s.nome}: serve un’immagine allegata`, riga);
        return tre(rilievo(K, a, { larghezza: positivo(o.larghezza ?? 100, 'la larghezza'), base: o.base === 0 ? 0.2 : positivo(o.base ?? (p ? 2 : 0.8), 'la base'), rilievo: positivo(o.rilievo ?? (p ? 25 : 2.4), 'il rilievo'), inverti: o.inverti === true, sfondo: o.sfondo !== false }));
      }
      case 'modello_allegato': { if (!risorse.modello) throw new ErroreSolido('modello_allegato: serve un STL o un 3MF allegato', riga); return tre(solidoDa(K, risorse.modello)); }
    }

    const NOTI = ['union', 'difference', 'intersection', 'hull', 'minkowski', 'translate', 'rotate', 'scale', 'mirror', 'resize', 'multmatrix', 'color', 'render', 'group', 'let', 'offset', 'linear_extrude', 'rotate_extrude', 'projection'];
    if (!NOTI.includes(s.nome)) throw new ErroreSolido(`«${s.nome}» non esiste in questo linguaggio`, riga);
    const f = esegui(corpoDi(s.figli), dentro);
    if (s.nome === 'intersection') return interseca(f);
    if (s.nome === 'difference') {
      if (f.length < 2) return f[0] ?? null;
      if (f.some((x) => x.d !== f[0].d)) throw new ErroreSolido('difference: forme piane e solidi insieme', riga);
      return f[0].d === 3 ? tre(Manifold.difference(f.map((x) => x.v as Manifold))) : due(CrossSection.difference(f.map((x) => x.v as CrossSection)));
    }
    if (s.nome === 'hull' && f.length) { unisci(f, riga); return f[0].d === 3 ? tre(Manifold.hull(f.map((x) => x.v as Manifold))) : due(CrossSection.hull(f.map((x) => x.v as CrossSection))); }
    if (s.nome === 'minkowski') {
      if (f.length < 2) return f[0] ?? null;
      if (f.some((x) => x.d !== 3)) throw new ErroreSolido('minkowski: funziona solo con solidi; per arrotondare una forma piana usa offset', riga);
      return tre(f.slice(1).reduce((t, x) => t.minkowskiSum(x.v as Manifold), f[0].v as Manifold));
    }
    const u = unisci(f, riga);
    if (!u) return null;
    const v3 = (se: number) => vec(o.v, 3, se) as [number, number, number];
    switch (s.nome) {
      case 'translate': { const [x, y, z] = v3(0); return u.d === 3 ? tre(u.v.translate([x, y, z])) : due(u.v.translate([x, y])); }
      case 'rotate': {
        if (u.d === 2) return due(u.v.rotate(Array.isArray(o.a) ? num(o.a[2], 0) : num(o.a, 0)));
        if (Array.isArray(o.a)) return tre(u.v.rotate(vec(o.a, 3, 0) as any));
        const g = num(o.a, 0); if (o.v === undefined) return tre(u.v.rotate([0, 0, g]));
        const [x, y, z] = v3(0), n = Math.hypot(x, y, z) || 1, [i, j, l] = [x / n, y / n, z / n], c = pulito(Math.cos(g * RAD)), q = pulito(Math.sin(g * RAD)), w = 1 - c;
        return tre(u.v.transform([w * i * i + c, w * i * j + q * l, w * i * l - q * j, 0, w * i * j - q * l, w * j * j + c, w * j * l + q * i, 0, w * i * l + q * j, w * j * l - q * i, w * l * l + c, 0, 0, 0, 0, 1] as Mat4));
      }
      case 'scale': { const v = typeof o.v === 'number' ? Array(3).fill(o.v) : v3(1); if (v.some((x) => x === 0)) throw new ErroreSolido('scale: zero schiaccia il pezzo', riga); return u.d === 3 ? tre(u.v.scale(v as any)) : due(u.v.scale([v[0], v[1]])); }
      case 'mirror': { const v = v3(0); return u.d === 3 ? tre(u.v.mirror(v)) : due(u.v.mirror([v[0], v[1]])); }
      case 'resize': {
        const b = u.d === 3 ? u.v.boundingBox() : u.v.bounds(), n = vec(o.newsize, 3, 0), l = [0, 1, 2].map((i) => ((b.max as any)[i] ?? 0) - ((b.min as any)[i] ?? 0)), noto = [0, 1, 2].find((i) => n[i] > 0);
        const q = l.map((x, i) => (n[i] > 0 && x > 0 ? n[i] / x : vero(o.auto) && noto !== undefined ? n[noto] / l[noto] : 1));
        return u.d === 3 ? tre(u.v.scale(q as any)) : due(u.v.scale([q[0], q[1]]));
      }
      case 'multmatrix': { const m = elenco(o.m).map((r) => vec(r, 4, 0)); if (u.d === 2 || m.length < 3) throw new ErroreSolido('multmatrix: serve una matrice 4x4 su un solido', riga); return tre(u.v.transform([0, 1, 2, 3].flatMap((c) => [m[0][c], m[1][c], m[2][c], c === 3 ? 1 : 0]) as Mat4)); }
      case 'offset': { if (u.d === 3) throw new ErroreSolido('offset: funziona solo con forme piane', riga); const tondo = typeof o.delta !== 'number', q = num(tondo ? o.r : o.delta, 0); return due(u.v.offset(q, tondo ? 'Round' : o.chamfer === true ? 'Bevel' : 'Miter', 2, lati(q))); }
      case 'linear_extrude': {
        if (u.d === 3) throw new ErroreSolido('linear_extrude: dentro serve una forma piana', riga);
        const h = positivo(o.height ?? o.h ?? 100, 'l’altezza'), g = num(o.twist, 0), q = Array.isArray(o.scale) ? vec(o.scale, 2, 1) : Array(2).fill(num(o.scale, 1));
        const n = g ? Math.min(400, Math.max(1, num(o.slices, Math.ceil(Math.abs(g) / 4)))) : 0;
        // In OpenSCAD un twist positivo gira in senso orario.
        return tre(u.v.extrude(h, n, -g, q as any, o.center === true));
      }
      case 'rotate_extrude': {
        if (u.d === 3) throw new ErroreSolido('rotate_extrude: dentro serve una forma piana', riga);
        const b = u.v.bounds(); if (b.min[0] < -1e-6) { if (b.max[0] > 1e-6) throw new ErroreSolido('rotate_extrude: la forma non deve attraversare l’asse (x negative)', riga); }
        const g = num(o.angle, 360), c = b.max[0] <= 1e-6 ? u.v.rotate(180).mirror([0, 1]) : u.v, r = c.revolve(lati(Math.max(Math.abs(b.min[0]), Math.abs(b.max[0]))), Math.min(360, Math.abs(g)));
        return tre(g < 0 ? r.rotate([0, 0, g]) : r);
      }
      case 'projection': { if (u.d === 2) return u; return due(o.cut === true ? u.v.slice(0) : u.v.project()); }
      default: return u;
    }
  };
  const interseca = (f: Forma[]): Forma | null => {
    if (f.length < 2) return f[0] ?? null;
    if (f.some((x) => x.d !== f[0].d)) throw new ErroreSolido('intersection: forme piane e solidi insieme');
    return f[0].d === 3 ? { d: 3, v: Manifold.intersection(f.map((x) => x.v as Manifold)) } : { d: 2, v: CrossSection.intersection(f.map((x) => x.v as CrossSection)) };
  };

  // I pezzi pronti stanno in un ambito più esterno: un modello può ridefinirli senza conflitti.
  const scaffale = nuovo(); esegui((pronti ??= leggi(LIBRERIA)), scaffale);
  const programma = leggi(sorgente), radice = nuovo(scaffale);
  const solo = programma.filter((s) => s.t === 'chiama' && s.segno.includes('!'));
  const tutte = esegui(solo.length ? programma.filter((s) => s.t !== 'chiama' || solo.includes(s)) : programma, radice);
  if (!tutte.length) throw new ErroreSolido('il modello è vuoto');
  const r = unisci(tutte, 1)!;
  if (r.d === 2) throw new ErroreSolido('il modello è piatto: manca linear_extrude');
  if (r.v.isEmpty()) throw new ErroreSolido('il modello è vuoto: le sottrazioni tolgono tutto');
  return r.v;
}
