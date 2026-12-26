/**
 * Lingua dei disegni: una riga, un comando, coordinate nell'unità del disegno. La scrive qualunque AI, la esegue la struttura.
 * Serve sia a creare un disegno nuovo sia a ritoccare un DWG, DXF o SVG aperto: chi non viene nominato non cambia.
 */
import { componiAlloggio, muriDi, type Stanza } from './alloggio';
export type Punto = [number, number];
export type Unita = 'mm' | 'cm' | 'm';
export type Scelta = { tutto?: boolean; layer?: string[]; tipo?: string[]; colore?: string[]; testo?: string; id?: string[]; zona?: [Punto, Punto] };
export type Passo = { riga: number } & (
  | { c: 'unita'; u: Unita }
  | { c: 'layer'; nome: string; colore?: string; spessore?: number }
  /** `curve`: bombatura di ogni lato, come in AutoCAD. Serve agli angoli raccordati, che restano archi veri. */
  | { c: 'linea'; p: Punto[]; chiusa: boolean; curve?: number[] }
  | { c: 'curva'; p: Punto[] }
  | { c: 'cerchio'; o: Punto; r: number }
  | { c: 'arco'; o: Punto; r: number; da: number; a: number }
  | { c: 'ellisse'; o: Punto; rx: number; ry: number; ang: number }
  | { c: 'testo'; o: Punto; h: number; t: string; allinea: 'sinistra' | 'centro' | 'destra'; ang: number }
  | { c: 'quota'; a: Punto; b: Punto; d: number }
  | { c: 'campitura'; stile: 'pieno' | 'righe' | 'incrocio'; p: Punto[] }
  | { c: 'muro'; p: Punto[]; s: number }
  | { c: 'porta'; o: Punto; l: number; verso?: Punto; cardine: 'sinistra' | 'destra' }
  | { c: 'finestra'; o: Punto; l: number }
  | { c: 'ambiente'; nome: string; o: Punto }
  | { c: 'ricalca'; larghezza: number; modo: 'contorni' | 'linee'; colori: number; o: Punto }
  | { c: 'seleziona'; q: Scelta }
  | { c: 'sposta'; d: Punto }
  | { c: 'copia'; d: Punto; n: number }
  | { c: 'ruota'; ang: number; o?: Punto }
  | { c: 'scala'; f: number; o?: Punto }
  | { c: 'specchia'; a: Punto; b: Punto }
  | { c: 'elimina' }
  /** Nessuna modifica: serve a convertire e basta. */
  | { c: 'salva' }
  | { c: 'cambia'; cosa: 'layer' | 'colore' | 'altezza' | 'testo' | 'spessore'; v: string }
  | { c: 'sostituisci'; da: string; a: string }
  | { c: 'rinomina'; da: string; a: string }
  | { c: 'spegni' | 'accendi' | 'togli'; nome: string }
);
export class ErroreDisegno extends Error { readonly noto = true; constructor(t: string, riga?: number) { super(riga ? `Riga ${riga}: ${t}` : t[0].toUpperCase() + t.slice(1)); } }

export const COLORI: Record<string, string> = { rosso: '#ff0000', giallo: '#ffff00', verde: '#00ff00', ciano: '#00ffff', azzurro: '#00bfff', blu: '#0000ff', magenta: '#ff00ff', viola: '#7f00ff', rosa: '#ff7fbf', arancione: '#ff7f00', marrone: '#7f3f00', grigio: '#808080', 'grigio chiaro': '#c0c0c0', nero: '#ffffff', bianco: '#ffffff', oro: '#d4af37', beige: '#d8c8a0', red: '#ff0000', yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', blue: '#0000ff', gray: '#808080', grey: '#808080', black: '#ffffff', white: '#ffffff' };
/** Nel disegno tecnico il «nero» è il colore 7: scuro sulla carta, chiaro sullo schermo nero. */
export const colore = (t: string, riga?: number): string => {
  const v = t.toLowerCase().replace(/^colore /, ''); if (Object.hasOwn(COLORI, v)) return COLORI[v];
  if (/^#[0-9a-f]{6}$/.test(v)) return v; if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join('')}`;
  if (/^\d{1,3}$/.test(v) && Number(v) <= 256) return v;
  throw new ErroreDisegno(`il colore «${t}» non esiste: usa un nome o #rrggbb`, riga);
};
const TIPI: Record<string, string[]> = { linea: ['Line', 'LwPolyline', 'Polyline2D', 'Polyline3D', 'MLine'], polilinea: ['LwPolyline', 'Polyline2D', 'Polyline3D'], cerchio: ['Circle'], arco: ['Arc'], ellisse: ['Ellipse'], curva: ['Spline'], testo: ['TextEntity', 'MText'], quota: ['Dimension'], campitura: ['Hatch', 'Solid'], blocco: ['Insert'], punto: ['Point'] };
const PLURALI: Record<string, string> = { linee: 'linea', polilinee: 'polilinea', cerchi: 'cerchio', archi: 'arco', ellissi: 'ellisse', curve: 'curva', testi: 'testo', quote: 'quota', campiture: 'campitura', blocchi: 'blocco', punti: 'punto' };
export const tipiDi = (t: string): string[] | undefined => { const k = t.toLowerCase(); return TIPI[PLURALI[k] ?? k]; };

const MASSIMO = 20_000;
/** Calcolatrice minima: numeri, nomi e + - * / con parentesi. Mai eval. */
export function calcola(t: string, v: Map<string, number>, riga: number): number {
  let i = 0;
  const male = () => new ErroreDisegno(`«${t}» non è un numero`, riga);
  const salta = () => { while (t[i] === ' ') i++; };
  const fattore = (): number => {
    salta(); const c = t[i];
    if (c === '-') { i++; return -fattore(); } if (c === '+') { i++; return fattore(); }
    if (c === '(') { i++; const x = somma(); salta(); if (t[i++] !== ')') throw male(); return x; }
    const n = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(t.slice(i)); if (n) { i += n[0].length; return Number(n[0]); }
    const p = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(t.slice(i)); if (!p) throw male(); i += p[0].length;
    const nome = p[0].toLowerCase(); salta();
    if (t[i] === '(' && ['sin', 'cos', 'tan', 'sqrt', 'abs'].includes(nome)) { i++; const x = somma(); salta(); if (t[i++] !== ')') throw male(); return nome === 'sqrt' ? Math.sqrt(x) : nome === 'abs' ? Math.abs(x) : (Math as any)[nome](x * Math.PI / 180); }
    if (nome === 'pi') return Math.PI; const x = v.get(nome); if (x === undefined) throw new ErroreDisegno(`«${p[0]}» non ha un valore`, riga); return x;
  };
  const prodotto = (): number => { let x = fattore(); for (;;) { salta(); const c = t[i]; if (c !== '*' && c !== '/') return x; i++; const y = fattore(); if (c === '/' && y === 0) throw new ErroreDisegno('divisione per zero', riga); x = c === '*' ? x * y : x / y; } };
  const somma = (): number => { let x = prodotto(); for (;;) { salta(); const c = t[i]; if (c !== '+' && c !== '-') return x; i++; const y = prodotto(); x = c === '+' ? x + y : x - y; } };
  const r = somma(); salta(); if (i < t.length || !Number.isFinite(r)) throw male(); return r;
}

/** Divide una riga in pezzi: le virgolette e le parentesi tengono insieme, gli spazi separano. */
function pezzi(r: string): string[] {
  const e: string[] = []; let c = '', fondo = 0, virg = false;
  for (const x of r) {
    if (x === '"') { virg = !virg; c += x; continue; }
    if (!virg && (x === '(' || x === '[')) fondo++; if (!virg && (x === ')' || x === ']')) fondo--;
    if (!virg && fondo <= 0 && /\s/.test(x)) { if (c) e.push(c); c = ''; } else c += x;
  }
  if (c) e.push(c); return e;
}
const senza = (t: string) => t.replace(/^"([\s\S]*)"$/, '$1');
function punti(t: string): string[] | null {
  const n = t.replace(/^\[(.*)\]$/, '$1').replace(/^\((.*)\)$/, (tutto, d: string) => { let f = 0; for (const c of d) { if (c === '(') f++; if (c === ')' && --f < 0) return tutto; } return d; });
  const e = ['']; let f = 0; for (const c of n) { if (c === '(') f++; if (c === ')') f--; if (c === ',' && !f) e.push(''); else e[e.length - 1] += c; }
  return e.length === 2 && e.every((x) => x.trim()) ? e : null;
}
const ALIAS: Record<string, string> = { polilinea: 'linea', linee: 'linea', segmento: 'linea', line: 'linea', esagono: 'regolare', fori: 'foro', hole: 'foro', cerchi: 'cerchio', circle: 'cerchio', rect: 'rettangolo', polygon: 'poligono', text: 'testo', scritta: 'testo', spline: 'curva', arc: 'arco', ellissi: 'ellisse', parete: 'muro', muri: 'muro', appartamento: 'alloggio', casa: 'alloggio', locale: 'stanza', vano: 'stanza', cancella: 'elimina', trasla: 'sposta', muovi: 'sposta', specchio: 'specchia', select: 'seleziona', unità: 'unita', unit: 'unita', dimensione: 'quota', riempimento: 'campitura', retino: 'campitura', nascondi: 'spegni', mostra: 'accendi' };
const COMANDI = 'unita layer linea poligono rettangolo cerchio foro stella regolare arco ellisse curva testo quota campitura alloggio stanza muro porta finestra ambiente ricalca seleziona sposta copia ruota scala specchia elimina cambia sostituisci rinomina spegni accendi togli salva ripeti fine'.split(' ');

export function leggiDisegno(sorgente: string): Passo[] {
  const righe = decimali(sorgente.replace(/\r/g, '').replace(/[“”«»]/g, '"')).split('\n');
  const v = new Map<string, number>(), esce: Passo[] = [], stanze: { riga: number; s: Stanza; muro: number }[] = [];
  const metti = (p: Passo) => { if (esce.push(p) > MASSIMO) throw new ErroreDisegno('il disegno ha troppi elementi'); };
  const esegui = (da: number, a: number, ox: number, oy: number, fondo: number) => {
    for (let i = da; i < a; i++) {
      const riga = i + 1;
      // Commenti, elenchi e punti e virgola: abitudini delle AI che non cambiano il senso. Un colore #rrggbb non è un commento.
      const r = righe[i].replace(/("[^"]*")|(^|\s)(?:\/\/|#(?![0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b)).*$/g, (_, v0?: string) => v0 ?? '').replace(/^\s*(?:[-*•]|\d+[.)])\s+(?=\p{L})/u, '').replace(/;\s*$/, '').replace(/(^|\s)\[(\p{L}[^\[\],|]*)\](?=\s|$)/gu, '$1$2').replace(/,\s+(?=[-+(\d.\p{L}])/gu, (m, k: number, t: string) => ((t.slice(0, k).match(/"/g)?.length ?? 0) % 2 ? m : ',')).trim();
      if (!r || /^```/.test(r)) continue;
      const da1 = /^([\p{L}_][\p{L}\p{N}_]*)\s*=\s*([^="]+)$/u.exec(r);
      if (da1) { v.set(da1[1].toLowerCase(), calcola(da1[2], v, riga)); continue; }
      const [primo, ...resto] = pezzi(r), nome = primo.toLowerCase().replace(/:$/, ''), c = ALIAS[nome] ?? nome;
      if (!COMANDI.includes(c)) throw new ErroreDisegno(`il comando «${primo}» non esiste. Comandi: ${COMANDI.join(', ')}`, riga);
      const n = (t: string | undefined, cosa: string): number => { if (t === undefined) throw new ErroreDisegno(`${c}: manca ${cosa}`, riga); return calcola(t.replace(/^(\p{L}+)=/u, ''), v, riga); };
      const pos = (t: string | undefined, cosa: string, libero = false): Punto => { const q = t === undefined ? null : punti(t.replace(/^\p{L}+=(?=.*,)/u, '')); if (!q) throw new ErroreDisegno(`${c}: ${cosa} si scrive x,y`, riga); return [calcola(q[0], v, riga) + (libero ? 0 : ox), calcola(q[1], v, riga) + (libero ? 0 : oy)]; };
      const positivo = (t: string | undefined, cosa: string) => { const x = n(t, cosa); if (!(x > 0)) throw new ErroreDisegno(`${c}: ${cosa} deve essere maggiore di zero`, riga); return x; };
      const tanti = (t: string[], minimo: number) => { const male = t.find((x) => /^[-+(]?[\d.]/.test(x) && x.includes(',') && !punti(x)); if (male) throw new ErroreDisegno(`${c}: «${male}» non è un punto x,y: i decimali si scrivono con il punto`, riga); const p = t.filter((x) => punti(x)).map((x) => pos(x, 'ogni punto')); if (p.length < minimo) throw new ErroreDisegno(`${c}: servono almeno ${minimo} punti x,y`, riga); return p; };
      const voce = (k: string) => { const t = resto.find((x) => x.toLowerCase().startsWith(`${k}=`)); return t === undefined ? undefined : senza(t.slice(k.length + 1)); };
      const nudi = resto.filter((x) => !/^\p{L}+=/u.test(x));
      const parola = (t: string | undefined, cosa: string) => { const x = t === undefined ? '' : senza(t).trim(); if (!x) throw new ErroreDisegno(`${c}: manca ${cosa}`, riga); return x; };
      switch (c) {
        case 'unita': { const u = parola(resto[0], 'l’unità').toLowerCase().replace(/^met.*/, 'm').replace(/^cent.*/, 'cm').replace(/^mill.*/, 'mm'); if (!['mm', 'cm', 'm'].includes(u)) throw new ErroreDisegno('le unità sono mm, cm o m', riga); metti({ riga, c, u: u as Unita }); break; }
        case 'layer': {
          // «layer spegni X» e simili: stessa cosa detta al contrario.
          const v0 = resto[0]?.toLowerCase(); if (resto.length > 1 && ['spegni', 'accendi', 'togli', 'elimina'].includes(v0)) { metti({ riga, c: v0 === 'elimina' ? 'togli' : (v0 as 'spegni'), nome: parola(resto[1], 'il nome') }); break; }
          const col = voce('colore') ?? (nudi[1] && !/^\d*\.\d+$/.test(nudi[1]) ? senza(nudi[1]) : undefined), sp = voce('spessore') ?? nudi.slice(1).find((x) => /^\d*\.\d+$/.test(x));
          metti({ riga, c, nome: parola(nudi[0], 'il nome'), colore: col === undefined ? undefined : colore(col, riga), spessore: sp === undefined ? undefined : n(sp, 'lo spessore') }); break;
        }
        case 'linea': { const chiusa = resto.some((x) => /^chius[ao]$/i.test(x)); metti({ riga, c, p: tanti(resto, 2), chiusa }); break; }
        case 'poligono': metti({ riga, c: 'linea', p: tanti(resto, 3), chiusa: true }); break;
        case 'rettangolo': {
          const o = pos(nudi[0], 'l’angolo'), q = nudi[1] !== undefined && punti(nudi[1]) ? pos(nudi[1], 'l’angolo opposto') : null, l = q ? q[0] - o[0] : positivo(voce('larghezza') ?? nudi[1], 'la larghezza'), h = q ? q[1] - o[1] : positivo(voce('altezza') ?? nudi[2], 'l’altezza');
          const tondo = voce('raggio') ?? voce('r') ?? (q ? nudi[2] : nudi[3]), smusso = voce('smusso'), t = tondo ?? smusso, r = t === undefined ? 0 : Math.min(positivo(t, 'il raggio'), Math.abs(l) / 2, Math.abs(h) / 2);
          if (!r) { metti({ riga, c: 'linea', chiusa: true, p: [o, [o[0] + l, o[1]], [o[0] + l, o[1] + h], [o[0], o[1] + h]] }); break; }
          const [x0, y0, x1, y1] = [Math.min(o[0], o[0] + l), Math.min(o[1], o[1] + h), Math.max(o[0], o[0] + l), Math.max(o[1], o[1] + h)], k = tondo === undefined ? 0 : Math.tan(Math.PI / 8);
          metti({ riga, c: 'linea', chiusa: true, p: [[x0 + r, y0], [x1 - r, y0], [x1, y0 + r], [x1, y1 - r], [x1 - r, y1], [x0 + r, y1], [x0, y1 - r], [x0, y0 + r]], curve: [0, k, 0, k, 0, k, 0, k] }); break;
        }
        case 'cerchio': { const d = voce('diametro') ?? voce('d'); metti({ riga, c, o: pos(nudi[0], 'il centro'), r: d === undefined ? positivo(voce('raggio') ?? voce('r') ?? nudi[1], 'il raggio') : positivo(d, 'il diametro') / 2 }); break; }
        // Le punte le calcola la struttura: le AI, a mano, uniscono i vertici vicini e la stella diventa un pentagono.
        case 'stella': case 'regolare': {
          const o = pos(nudi[0], 'il centro'), k = primo.toLowerCase() === 'esagono' ? 6 : Math.round(n(voce(c === 'stella' ? 'punte' : 'lati') ?? nudi[1], c === 'stella' ? 'il numero di punte' : 'il numero di lati')), q = primo.toLowerCase() === 'esagono' ? 1 : 2, R = positivo(voce('raggio') ?? nudi[q], 'il raggio'); if (k < 3 || k > 200) throw new ErroreDisegno(`${c}: servono da 3 a 200 ${c === 'stella' ? 'punte' : 'lati'}`, riga);
          const dentro = c === 'regolare' ? R : (voce('interno') ?? nudi[3]) !== undefined ? positivo(voce('interno') ?? nudi[3], 'il raggio interno') : k > 4 ? (R * Math.cos((2 * Math.PI) / k)) / Math.cos(Math.PI / k) : R * 0.4, m = c === 'stella' ? 2 * k : k;
          metti({ riga, c: 'linea', chiusa: true, p: Array.from({ length: m }, (_, i): Punto => { const g = Math.PI / 2 + (2 * Math.PI * i) / m, r0 = c === 'stella' && i % 2 ? dentro : R; return [o[0] + r0 * Math.cos(g), o[1] + r0 * Math.sin(g)]; }) }); break;
        }
        // Di un foro si dà sempre il diametro: nella prova reale un'AI ha scritto il diametro al posto del raggio e i fori erano doppi.
        case 'foro': metti({ riga, c: 'cerchio', o: pos(nudi[0], 'il centro'), r: voce('raggio') !== undefined ? positivo(voce('raggio'), 'il raggio') : positivo(voce('diametro') ?? voce('d') ?? nudi[1], 'il diametro') / 2 }); break;
        case 'arco': metti({ riga, c, o: pos(nudi[0], 'il centro'), r: positivo(nudi[1], 'il raggio'), da: n(nudi[2], 'l’angolo iniziale'), a: n(nudi[3], 'l’angolo finale') }); break;
        case 'ellisse': metti({ riga, c, o: pos(nudi[0], 'il centro'), rx: positivo(nudi[1], 'il raggio orizzontale'), ry: positivo(nudi[2], 'il raggio verticale'), ang: nudi[3] === undefined ? 0 : n(nudi[3], 'l’angolo') }); break;
        case 'curva': metti({ riga, c, p: tanti(resto, 3) }); break;
        case 'testo': {
          const t = resto.find((x) => /^"/.test(x)), altri = nudi.filter((x) => x !== t), lato = altri.find((x) => /^(sinistra|centro|destra)$/i.test(x))?.toLowerCase(), num = altri.slice(1).filter((x) => x.toLowerCase() !== lato);
          if (t === undefined) throw new ErroreDisegno('testo: la scritta va fra virgolette', riga);
          metti({ riga, c, o: pos(altri[0], 'il punto'), h: positivo(voce('altezza') ?? num[0], 'l’altezza'), t: senza(t).slice(0, 500), allinea: (lato as 'centro') ?? 'sinistra', ang: num[1] === undefined ? 0 : n(num[1], 'l’angolo') }); break;
        }
        case 'quota': metti({ riga, c, a: pos(nudi[0], 'il primo punto'), b: pos(nudi[1], 'il secondo punto'), d: n(voce('distanza') ?? nudi[2] ?? '0', 'la distanza') }); break;
        case 'campitura': { const s = resto.find((x) => /^\p{L}+$/u.test(x))?.toLowerCase(); metti({ riga, c, stile: s === 'righe' || s === 'incrocio' ? s : 'pieno', p: tanti(resto, 3) }); break; }
        case 'alloggio': {
          const f = { mm: 1000, cm: 100, m: 1 }[(esce.findLast((x) => x.c === 'unita') as { u: Unita } | undefined)?.u ?? 'm']; if (!esce.some((x) => x.c === 'unita')) metti({ riga, c: 'unita', u: 'm' });
          const voci = [...r.matchAll(/("[^"]+"|[\p{L}][\p{L}\p{N}_]*)\s*=\s*(\d+(?:[.,]\d{1,2}(?!\d))?)/gu)].map((x) => ({ nome: senza(x[1]).replace(/_/g, ' ').replace(/^./, (y) => y.toUpperCase()), mq: Number(x[2].replace(',', '.')) }));
          if (!voci.length || voci.some((x) => !(x.mq >= 1 && x.mq <= 400)) || voci.length > 14) throw new ErroreDisegno('alloggio: si scrive Soggiorno=20 Cucina=8 Camera=14 Bagno=5, con le superfici in metri quadri', riga);
          const a = componiAlloggio(voci), P = (q: Punto): Punto => [q[0] * f + ox, q[1] * f + oy];
          for (const m of muriDi(a.stanze, 0.3, 0.1)) metti({ riga, c: 'muro', p: [P(m.a), P(m.b)], s: m.s * f });
          for (const x of a.porte) metti({ riga, c: 'porta', o: P(x.o), l: x.l * f, verso: P(x.verso), cardine: 'sinistra' }); for (const x of a.finestre) metti({ riga, c: 'finestra', o: P(x.o), l: x.l * f });
          for (const x of a.stanze) metti({ riga, c: 'ambiente', nome: x.nome, o: P([x.o[0] + x.l / 2, x.o[1] + x.h / 2]) });
          metti({ riga, c: 'quota', a: P([0, 0]), b: P([a.L, 0]), d: -0.8 * f }); metti({ riga, c: 'quota', a: P([a.L, 0]), b: P([a.L, a.H]), d: -0.8 * f }); break;
        }
        case 'stanza': {
          const p = nudi.filter((x) => punti(x)), o = pos(p[0], 'l’angolo in basso a sinistra'), num = nudi.filter((x) => !punti(x) && !/^"/.test(x) && /^[\d.(+-]/.test(x)), q = p[1] ? pos(p[1], 'le misure', true) : [positivo(voce('larghezza') ?? num[0], 'la larghezza'), positivo(voce('altezza') ?? voce('profondita') ?? num[1], 'la profondità')];
          if (!(q[0] > 0 && q[1] > 0)) throw new ErroreDisegno('stanza: larghezza e profondità devono essere maggiori di zero', riga);
          const nome = parola(nudi.filter((x) => !punti(x) && !num.includes(x)).join(' '), 'il nome').replace(/"/g, ''), s: Stanza = { nome, o, l: q[0], h: q[1] };
          const sopra = stanze.find((x) => Math.min(x.s.o[0] + x.s.l, o[0] + s.l) - Math.max(x.s.o[0], o[0]) > 1e-6 * s.l && Math.min(x.s.o[1] + x.s.h, o[1] + s.h) - Math.max(x.s.o[1], o[1]) > 1e-6 * s.h); if (sopra) throw new ErroreDisegno(`le stanze «${nome}» e «${sopra.s.nome}» si sovrappongono`, riga);
          stanze.push({ riga, s, muro: 0 }); metti({ riga, c: 'ambiente', nome, o: [o[0] + s.l / 2, o[1] + s.h / 2] }); break;
        }
        case 'muro': { const s = nudi.find((x) => !punti(x)); metti({ riga, c, p: tanti(resto, 2), s: positivo(voce('spessore') ?? s, 'lo spessore') }); break; }
        case 'porta': { const p = nudi.filter((x) => punti(x)), l = nudi.find((x) => !punti(x) && !/^(sinistra|destra|verso)$/i.test(x)), verso = voce('verso') ?? p[1]; metti({ riga, c, o: pos(p[0], 'il punto sul muro'), l: positivo(voce('larghezza') ?? l, 'la larghezza'), verso: verso === undefined ? undefined : pos(verso, 'il verso'), cardine: resto.some((x) => /^destra$/i.test(x)) ? 'destra' : 'sinistra' }); break; }
        case 'finestra': { const l = nudi.find((x) => !punti(x)); metti({ riga, c, o: pos(nudi.find((x) => punti(x)), 'il punto sul muro'), l: positivo(voce('larghezza') ?? l, 'la larghezza') }); break; }
        case 'ambiente': { const p = resto.find((x) => punti(x)); metti({ riga, c, nome: parola(resto.filter((x) => x !== p).join(' '), 'il nome').replace(/"/g, ''), o: pos(p, 'un punto interno') }); break; }
        case 'ricalca': { const m = (voce('modo') ?? nudi.find((x) => /^\p{L}+$/u.test(x)) ?? 'contorni').toLowerCase(); metti({ riga, c, larghezza: positivo(voce('larghezza') ?? nudi.find((x) => !/^\p{L}+$/u.test(x) && !punti(x)), 'la larghezza'), modo: /line/.test(m) ? 'linee' : 'contorni', colori: Math.min(8, Math.max(1, Math.round(voce('colori') === undefined ? 1 : n(voce('colori'), 'il numero di colori')))), o: nudi.some((x) => punti(x)) ? pos(nudi.find((x) => punti(x)), 'il punto') : [ox, oy] }); break; }
        case 'seleziona': {
          const q: Scelta = {}, lista = (t?: string) => t?.split(/[,;]/).map((x) => senza(x.trim())).filter(Boolean);
          if (/\b(tutto|all)\b/i.test(nudi.join(' '))) q.tutto = true;
          q.layer = lista(voce('layer')); q.testo = voce('testo'); q.id = lista(voce('id'))?.map((x) => x.replace(/^#/, '').toUpperCase());
          q.colore = lista(voce('colore'))?.map((x) => colore(x, riga));
          q.tipo = lista(voce('tipo'))?.flatMap((x) => { const t = tipiDi(x); if (!t) throw new ErroreDisegno(`il tipo «${x}» non esiste: ${Object.keys(TIPI).join(', ')}`, riga); return t; });
          const z = voce('zona'); if (z) { const k = z.split(/[,\s]+/).filter(Boolean).map((x) => calcola(x, v, riga)); if (k.length !== 4) throw new ErroreDisegno('zona si scrive zona=x1,y1,x2,y2', riga); q.zona = [[Math.min(k[0], k[2]), Math.min(k[1], k[3])], [Math.max(k[0], k[2]), Math.max(k[1], k[3])]]; }
          for (const k of Object.keys(q) as (keyof Scelta)[]) if (q[k] === undefined) delete q[k];
          if (!Object.keys(q).length) throw new ErroreDisegno('seleziona: scrivi tutto, layer=, tipo=, colore=, testo=, id= oppure zona=', riga);
          metti({ riga, c, q }); break;
        }
        case 'sposta': metti({ riga, c, d: pos(resto[0], 'lo spostamento', true) }); break;
        case 'copia': metti({ riga, c, d: pos(resto[0], 'lo spostamento', true), n: Math.min(500, Math.max(1, Math.round(resto[1] === undefined ? 1 : n(resto[1], 'il numero di copie')))) }); break;
        case 'ruota': metti({ riga, c, ang: n(resto[0], 'l’angolo'), o: resto[1] === undefined ? undefined : pos(resto[1], 'il centro') }); break;
        case 'scala': metti({ riga, c, f: positivo(resto[0], 'il fattore'), o: resto[1] === undefined ? undefined : pos(resto[1], 'il centro') }); break;
        case 'specchia': metti({ riga, c, a: pos(resto[0], 'il primo punto dell’asse'), b: pos(resto[1], 'il secondo punto dell’asse') }); break;
        case 'elimina': if (/^layer$/i.test(resto[0] ?? '')) metti({ riga, c: 'togli', nome: parola(resto[1], 'il nome') }); else metti({ riga, c }); break;
        case 'cambia': {
          const m = /^(layer|colore|altezza|testo|spessore)$/i.exec(resto[0] ?? '') ?? /^(layer|colore|altezza|testo|spessore)=/i.exec(resto[0] ?? '');
          if (!m) throw new ErroreDisegno('cambia: si possono cambiare layer, colore, altezza, testo o spessore', riga);
          const cosa = m[1].toLowerCase() as 'layer', x = parola(resto[0].includes('=') ? resto[0].slice(resto[0].indexOf('=') + 1) : resto[1], 'il valore');
          metti({ riga, c, cosa, v: (cosa as string) === 'colore' ? colore(x, riga) : (cosa as string) === 'altezza' || (cosa as string) === 'spessore' ? String(positivo(x, 'il valore')) : x }); break;
        }
        case 'sostituisci': { const t = resto.filter((x) => x !== '->' && x !== '→' && !/^(con|in)$/i.test(x)); metti({ riga, c, da: parola(t[0], 'il testo da cercare'), a: t[1] === undefined ? '' : senza(t[1]) }); break; }
        case 'rinomina': { const t = resto.filter((x) => !/^(->|→|layer|in)$/i.test(x)); metti({ riga, c, da: parola(t[0], 'il nome attuale'), a: parola(t[1], 'il nome nuovo') }); break; }
        case 'spegni': case 'accendi': case 'togli': metti({ riga, c, nome: parola(resto.filter((x) => !/^layer$/i.test(x))[0], 'il nome del layer') }); break;
        case 'ripeti': {
          const volte = Math.round(n(resto[0], 'il numero')), d: Punto = resto[1] === undefined ? [0, 0] : pos(resto[1], 'il passo', true);
          if (volte < 1 || volte > 1_000 || fondo > 3) throw new ErroreDisegno('ripeti: da 1 a 1000 volte, al massimo quattro uno dentro l’altro', riga);
          let k = i + 1, aperti = 1; for (; k < a; k++) { const t = righe[k].trim().toLowerCase(); if (/^ripeti\b/.test(t)) aperti++; if (/^fine\b/.test(t) && --aperti === 0) break; }
          if (aperti) throw new ErroreDisegno('ripeti: manca «fine»', riga);
          const prima = v.get('i'); for (let q = 0; q < volte; q++) { v.set('i', q); esegui(i + 1, k, ox + d[0] * q, oy + d[1] * q, fondo + 1); if (esce.length > MASSIMO) break; }
          if (prima === undefined) v.delete('i'); else v.set('i', prima); i = k; break;
        }
        case 'salva': metti({ riga, c }); break;
        case 'fine': throw new ErroreDisegno('«fine» senza «ripeti»', riga);
      }
    }
  };
  esegui(0, righe.length, 0, 0, 0);
  if (stanze.length) { const f = { mm: 1000, cm: 100, m: 1 }[(esce.findLast((x) => x.c === 'unita') as { u: Unita } | undefined)?.u ?? 'mm'], k = Math.max(...stanze.map((x) => x.s.l)) < 100 && f === 1000 ? 1 : f; if (k !== f) esce.unshift({ riga: 1, c: 'unita', u: 'm' }); for (const m of muriDi(stanze.map((x) => x.s), 0.3 * k, 0.1 * k)) metti({ riga: stanze[0].riga, c: 'muro', p: [m.a, m.b], s: m.s }); }
  if (!esce.length) throw new ErroreDisegno('il disegno è vuoto');
  return esce;
}
const DISEGNA = new Set(['linea', 'curva', 'cerchio', 'arco', 'ellisse', 'testo', 'quota', 'campitura', 'muro', 'ambiente', 'ricalca']);
/**
 * «9,00,7,00» vuol dire 9.00,7.00: alcune AI scrivono i decimali all'italiana. Si corregge solo se nel testo c'è almeno un punto
 * di quattro parti, che non si può leggere in altro modo, e il file non è in millimetri o centimetri; un punto di tre parti ambiguo resta un errore.
 */
export function decimali(t: string): string {
  if (/^\s*unita\s+(mm|cm)/im.test(t) || !/(^|\s)-?\d+,\d\d,-?\d+,\d\d(?=\s|$)/m.test(t)) return t;
  return t.split(/("[^"]*")/).map((x, i) => (i % 2 ? x : x.replace(/(^|\s)(-?\d+),(\d\d),(-?\d+),(\d\d)(?=\s|$)/gm, '$1$2.$3,$4.$5').replace(/(^|\s)(-?\d+),(\d\d),(-?\d+\.\d+|-?\d)(?=\s|$)/gm, '$1$2.$3,$4').replace(/(^|\s)(-?\d+\.\d+|-?\d),(-?\d),(\d\d)(?=\s|$)/gm, '$1$2,$3.$4'))).join('');
}
/** Prova sul server, senza costruire nulla. Null = va bene. */
export function erroreDisegno(sorgente: string, ritocco: boolean, conImmagine: boolean): string | null {
  try {
    const p = leggiDisegno(sorgente);
    if (!ritocco && p.some((x) => (x.c === 'porta' || x.c === 'finestra')) && !p.some((x) => x.c === 'muro')) return 'porte e finestre vanno messe su un muro';
    if (!ritocco && !p.some((x) => DISEGNA.has(x.c))) return 'il disegno è vuoto';
    if (p.some((x) => x.c === 'ricalca') && !conImmagine) return 'ricalca funziona solo con un’immagine allegata';
    let scelto = false; for (const x of p) { if (x.c === 'seleziona') scelto = true; if (['sposta', 'copia', 'ruota', 'scala', 'specchia', 'elimina', 'cambia'].includes(x.c) && !scelto) return `Riga ${x.riga}: prima di «${x.c}» serve «seleziona»`; }
    return null;
  } catch (e) { return e instanceof ErroreDisegno ? e.message : 'il disegno non si legge'; }
}
