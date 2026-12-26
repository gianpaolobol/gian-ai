import type * as Acad from '@node-projects/acad-ts';
import type { ManifoldToplevel } from 'manifold-3d';
import { COLORI, ErroreDisegno, type Passo, type Punto, type Scelta, type Unita } from './lingua';
import { componi } from './pianta';
import type { Ricalco } from './ricalco';

/** La libreria DWG/DXF (acad-ts, MIT) arriva da fuori: qui se ne usano solo i tipi, così non pesa sull'app né sul server. */
export type Cad = typeof Acad;
type Doc = Acad.CadDocument; type Ente = Acad.Entity;
export type Disegno = { doc: Doc; origine: 'dwg' | 'dxf' | 'svg' | null; avvisi: string[] };
/** Forma pronta da mostrare: punti già nelle coordinate del disegno. */
export type Segno = { layer: string; colore: string; spessore: number } & ({ t: 'linea'; p: Punto[]; chiusa: boolean; pieno?: boolean; buchi?: Punto[][] } | { t: 'testo'; o: Punto; h: number; ang: number; s: string; ax: number; ay: number });
export type Mezzi = { K?: () => Promise<ManifoldToplevel>; ricalca?: (o: { modo: 'contorni' | 'linee'; colori: number }) => Promise<Ricalco> };
export type Esito = { aggiunti: number; cambiati: number; tolti: number; avvisi: string[] };

const RAD = Math.PI / 180, UNITA: Record<Unita, number> = { mm: 4, cm: 5, m: 6 }, NOMI_UNITA: Record<number, string> = { 1: 'pollici', 2: 'piedi', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km', 14: 'dm' };
export const unitaDi = (d: Disegno) => NOMI_UNITA[d.doc.header!.insUnits as number] ?? '';
const VERSIONI: Record<number, string> = { 8: 'R10', 9: 'R12', 19: 'R13', 21: 'R14', 23: '2000', 25: '2004', 27: '2007', 29: '2010', 31: '2013', 33: '2018' };
/** Nome DXF, uguale in ogni file: il nome della classe cambierebbe con la compressione dell'app. */
const nomeDi = (e: Ente) => String(e.objectName ?? '').toUpperCase();
const NOME_TIPO: Record<string, string> = { LINE: 'linea', LWPOLYLINE: 'polilinea', POLYLINE: 'polilinea', MLINE: 'linea', CIRCLE: 'cerchio', ARC: 'arco', ELLIPSE: 'ellisse', SPLINE: 'curva', TEXT: 'testo', MTEXT: 'testo', ATTRIB: 'testo', DIMENSION: 'quota', HATCH: 'campitura', SOLID: 'campitura', INSERT: 'blocco', POINT: 'punto' };
const TIPO_DXF: Record<string, string[]> = { Line: ['LINE'], LwPolyline: ['LWPOLYLINE'], Polyline2D: ['POLYLINE'], Polyline3D: ['POLYLINE'], MLine: ['MLINE'], Circle: ['CIRCLE'], Arc: ['ARC'], Ellipse: ['ELLIPSE'], Spline: ['SPLINE'], TextEntity: ['TEXT'], MText: ['MTEXT'], Dimension: ['DIMENSION'], Hatch: ['HATCH'], Solid: ['SOLID'], Insert: ['INSERT'], Point: ['POINT'] };
const idDi = (e: Ente) => Number(e.handle).toString(16).toUpperCase();
const n = (x: number, c = 3) => String(Number(x.toFixed(c)));
const esadecimale = (c: number[]) => `#${c.slice(0, 3).map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;

/** Spazio modello; se è vuoto, il primo foglio con qualcosa dentro. */
export function spazio(d: Disegno): Acad.BlockRecord {
  const m = d.doc.modelSpace!; if (m.entities.count) return m;
  for (const b of d.doc.blockRecords!) if (/^\*paper_space/i.test(b.name) && [...b.entities].some((e) => nomeDi(e) !== 'VIEWPORT')) return b;
  return m;
}
export function nuovo(A: Cad): Disegno {
  const doc = new A.CadDocument(); doc.header!.version = A.ACadVersion.AC1024; doc.header!.insUnits = 4 as Acad.UnitsType;
  return { doc, origine: null, avvisi: [] };
}
export function apri(A: Cad, nome: string, byte: Uint8Array): Disegno {
  const dwg = byte[0] === 0x41 && byte[1] === 0x43 && byte[2] === 0x31;
  try {
    const doc = dwg ? A.DwgReader.readFromStream(byte.slice().buffer as ArrayBuffer) : A.DxfReader.readFromStream(byte);
    if (!doc?.modelSpace) throw new Error('vuoto');
    return { doc, origine: dwg ? 'dwg' : 'dxf', avvisi: [] };
  } catch { throw new ErroreDisegno(`non riesco ad aprire «${nome}»: può essere danneggiato, protetto o di una versione non supportata`); }
}
/** Dopo aver scritto si riapre e si contano gli elementi: un file che perde pezzi non si consegna in silenzio. */
export function salva(A: Cad, d: Disegno, formato: 'dwg' | 'dxf'): { byte: Uint8Array; persi: number } {
  const v = d.doc.header!.version as number, prima = d.doc.modelSpace!.entities.count;
  if (![23, 25, 27, 29, 31, 33].includes(v)) d.doc.header!.version = A.ACadVersion.AC1015;
  let byte: Uint8Array;
  if (formato === 'dwg') byte = new Uint8Array(A.DwgWriter.writeToBuffer(d.doc));
  else { const p: string[] = []; const w = new A.DxfWriter({ write: (x: string) => { p.push(x); } }, d.doc); w.write(); const t = sanaDxf(p.join('')); byte = (d.doc.header!.version as number) < 27 ? latino(t) : new TextEncoder().encode(t); }
  let dopo = 0; try { dopo = apri(A, 'copia', byte).doc.modelSpace!.entities.count; } catch { throw new ErroreDisegno(`il file ${formato.toUpperCase()} non è uscito leggibile: prova l’altro formato`); }
  return { byte, persi: Math.max(0, prima - dopo) };
}
/** Un punto non definito la libreria (3.11) lo scrive con la sola x: altri programmi rifiutano il file. Si completano y e z. */
function sanaDxf(t: string): string {
  const r = t.split(/\r?\n/), e: string[] = [];
  for (let i = 0; i + 1 < r.length; i += 2) {
    const c = Number(r[i]);
    // Negli attributi dei blocchi ripete una sezione: gli altri programmi perdono il nome dell'attributo.
    if (c === 100 && r[i + 1] === 'AcDbText' && Number(r[i + 2]) === 100 && /^AcDbAttribute/.test(r[i + 3] ?? '')) continue;
    e.push(r[i], r[i + 1]);
    if (((c >= 10 && c <= 18) || (c >= 110 && c <= 112) || c === 210 || (c >= 1010 && c <= 1013)) && Number(r[i + 2]) !== c + 10) { if (c === 111) e[e.length - 1] = '1.0'; e.push(String(c + 10), c === 112 ? '1.0' : '0.0', String(c + 20), c === 210 ? '1.0' : '0.0'); }
  }
  return `${e.join('\r\n')}\r\n`;
}
/** I DXF prima del 2007 non sono in UTF-8: gli accenti si scrivono nella codifica dichiarata, il resto con il codice \U+. */
const latino = (t: string) => { const s = t.replace(/[^\u0000-\u00ff]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };

// ————— Lettura: dalle entità ai segni da mostrare —————
type M = [number, number, number, number, number, number];
const per = (m: M, k: M): M => [m[0] * k[0] + m[2] * k[1], m[1] * k[0] + m[3] * k[1], m[0] * k[2] + m[2] * k[3], m[1] * k[2] + m[3] * k[3], m[0] * k[4] + m[2] * k[5] + m[4], m[1] * k[4] + m[3] * k[5] + m[5]];
const va = (m: M, x: number, y: number): Punto => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const giro = (r: number, da: number, a: number, passi: number) => Array.from({ length: passi + 1 }, (_, i) => { const t = da + ((a - da) * i) / passi; return [Math.cos(t) * r, Math.sin(t) * r] as Punto; });
const verso = (e: { normal?: Acad.XYZ }): M => (e.normal && e.normal.z < 0 ? [-1, 0, 0, 1, 0, 0] : [1, 0, 0, 1, 0, 0]);
const freno = (da: number, a: number) => Math.max(2, Math.ceil(Math.abs(a - da) / (Math.PI / 24)));
function curvata(v: { x: number; y: number; bulge: number }[], chiusa: boolean): Punto[] {
  const p: Punto[] = [];
  v.forEach((a, i) => {
    p.push([a.x, a.y]); const b = v[i + 1] ?? (chiusa ? v[0] : undefined); if (!b || !a.bulge) return;
    const ang = 4 * Math.atan(a.bulge), c = Math.hypot(b.x - a.x, b.y - a.y); if (c < 1e-12) return;
    const r = c / 2 / Math.sin(ang / 2), m: Punto = [(a.x + b.x) / 2, (a.y + b.y) / 2], h = r * Math.cos(ang / 2), o: Punto = [m[0] - ((b.y - a.y) / c) * h, m[1] + ((b.x - a.x) / c) * h], g0 = Math.atan2(a.y - o[1], a.x - o[0]), k = freno(0, ang);
    for (let j = 1; j < k; j++) p.push([o[0] + Math.abs(r) * Math.cos(g0 + (ang * j) / k), o[1] + Math.abs(r) * Math.sin(g0 + (ang * j) / k)]);
  });
  return p;
}
const testoDi = (e: any): string => String(nomeDi(e) === 'MTEXT' ? e.plainText ?? e.value : e.value ?? '').replace(/\\P/g, '\n').replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/%%p/gi, '±').replace(/%%[uok]/gi, '').replace(/\r/g, '');
const MASSIMO_SEGNI = 60_000;

export function segni(d: Disegno): Segno[] {
  const esce: Segno[] = [];
  const spento = (l: Acad.Layer | null) => Boolean(l && (!l.isOn || (Number(l.layerFlags) & 1)));
  const visita = (enti: Iterable<Ente>, m: M, fondo: number, padre: { colore: string; layer: string; spessore: number } | null) => {
    for (const e0 of enti) {
      if (esce.length > MASSIMO_SEGNI) return;
      const e = e0 as any, tipo = nomeDi(e0), l = e0.layer; if (e0.isInvisible || (spento(l) && !(padre && l?.name === '0'))) continue;
      const nome = padre && l?.name === '0' ? padre.layer : (l?.name ?? '0');
      const diLayer = padre && l?.name === '0' ? padre.colore : l ? esadecimale(l.color.getRgb()) : '#ffffff';
      const colore = e0.color.isByLayer ? diLayer : e0.color.isByBlock ? (padre?.colore ?? '#ffffff') : esadecimale(e0.color.getRgb());
      const lw = Number(e0.lineWeight), ll = Number(l?.lineWeight ?? -3), spessore = lw >= 0 ? lw / 100 : lw === -2 && padre ? padre.spessore : ll >= 0 ? ll / 100 : 0.18;
      const base = { layer: nome, colore, spessore }, w = per(m, verso(e));
      const linea = (p: Punto[], chiusa: boolean, k: M = w, extra: object = {}) => { const q = p.map(([x, y]) => va(k, x, y)); if (q.length > 1 && q.every((x) => Number.isFinite(x[0]) && Number.isFinite(x[1]))) esce.push({ ...base, t: 'linea', p: q, chiusa, ...extra }); };
      const tre = (v: Acad.XYZ[]): Punto[] => v.map((x) => [x.x, x.y]);
      const scritta = (s: string, x: number, y: number, h: number, ang: number, ax: number, ay: number, k: M) => { if (!s.trim() || !(h > 0)) return; const o = va(k, x, y), u: Punto = [k[0] * Math.cos(ang) + k[2] * Math.sin(ang), k[1] * Math.cos(ang) + k[3] * Math.sin(ang)]; esce.push({ ...base, t: 'testo', o, h: h * Math.sqrt(Math.abs(k[0] * k[3] - k[1] * k[2])), ang: Math.atan2(u[1], u[0]), s, ax, ay }); };
      try {
        switch (tipo) {
          case 'LINE': linea(tre([e.startPoint, e.endPoint]), false, m); break;
          case 'LWPOLYLINE': linea(curvata(e.vertices.map((v: any) => ({ x: v.location.x, y: v.location.y, bulge: v.bulge })), e.isClosed), e.isClosed); break;
          case 'POLYLINE': case 'POLYGON MESH': case 'POLYFACE MESH': { const v = [...e.vertices].filter((x: any) => x.location); linea(curvata(v.map((x: any) => ({ x: x.location.x, y: x.location.y, bulge: x.bulge || 0 })), e.isClosed), e.isClosed); break; }
          case 'CIRCLE': linea(giro(e.radius, 0, 2 * Math.PI, 72).slice(0, -1).map(([x, y]) => [x + e.center.x, y + e.center.y]), true); break;
          case 'ARC': { const da = e.startAngle, a = e.endAngle <= da + 1e-12 ? e.endAngle + 2 * Math.PI : e.endAngle; linea(giro(e.radius, da, a, freno(da, a)).map(([x, y]) => [x + e.center.x, y + e.center.y]), false); break; }
          case 'ELLIPSE': linea(tre(e.polygonalVertexes(72)), Boolean(e.isFullEllipse), m); break;
          case 'SPLINE': { const r = e.tryPolygonalVertexes(Math.min(200, 12 * Math.max(4, e.controlPoints.length))); linea(tre(r.success ? r.points : e.fitPoints.length ? e.fitPoints : e.controlPoints), Boolean(e.isClosed), m); break; }
          case 'MLINE': linea(tre(e.vertices.map((v: any) => v.position)), Boolean(Number(e.flags) & 2), m); break;
          case 'LEADER': linea(tre(e.vertices), false, m); break;
          case '3DFACE': linea(tre([e.firstCorner, e.secondCorner, e.thirdCorner, e.fourthCorner]), true, m); break;
          case 'SOLID': case 'TRACE': linea(tre([e.firstCorner, e.secondCorner, e.fourthCorner, e.thirdCorner]), true, w, { pieno: true }); break;
          case 'POINT': linea([[e.location.x, e.location.y], [e.location.x, e.location.y]], false, m); break;
          case 'HATCH': {
            const c = e.paths.map((p: any) => tre(p.getPoints(24))).filter((p: Punto[]) => p.length > 2); if (!c.length) break;
            if (e.isSolid) { const q = c.map((p: Punto[]) => p.map(([x, y]) => va(w, x, y))); esce.push({ ...base, t: 'linea', p: q[0], chiusa: true, pieno: true, buchi: q.slice(1) }); break; }
            // Un tratteggio fitto su un'area grande sono milioni di linee: oltre il limite si mostra solo il bordo.
            const x = c.flat().map((p: Punto) => p[0]), y = c.flat().map((p: Punto) => p[1]), diag = Math.hypot(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y));
            const righe = e.pattern.lines.reduce((s: number, r: any) => s + diag / Math.max(1e-9, Math.abs(r.lineOffset)) * Math.max(1, r.dashLengths.length ? diag / Math.max(1e-9, r.dashLengths.reduce((a: number, b: number) => a + Math.abs(b), 0)) : 1), 0);
            if (righe < 4_000) for (const r of e.explodePattern()) linea(tre([r.startPoint, r.endPoint]), false); else c.forEach((p: Punto[]) => linea(p, true)); break;
          }
          case 'TEXT': case 'ATTRIB': case 'ATTDEF': {
            if (tipo === 'ATTDEF' && fondo) break; if (tipo === 'ATTRIB' && Number(e.flags) & 1) break;
            const h = Number(e.horizontalAlignment), v = Number(e.verticalAlignment), q = h || v ? e.alignmentPoint : e.insertPoint;
            scritta(testoDi(e), q.x, q.y, e.height, e.rotation, h === 1 || h === 4 ? 0.5 : h === 2 ? 1 : 0, h === 4 || v === 2 ? 0.5 : v === 3 ? 1 : 0, w); break;
          }
          case 'MTEXT': { const a = Number(e.attachmentPoint) || 1, largo = e.rectangleWidth > 0 ? Math.max(4, Math.floor(e.rectangleWidth / (e.height * 0.62))) : Infinity; const s = testoDi(e).split('\n').flatMap((r) => aCapo(r, largo)).join('\n'); scritta(s, e.insertPoint.x, e.insertPoint.y, e.height, e.rotation, ((a - 1) % 3) / 2, a <= 3 ? 1 : a <= 6 ? 0.5 : 0, m); break; }
          case 'DIMENSION': if (e.block && fondo < 8) visita(e.block.entities, m, fondo + 1, { colore, layer: nome, spessore }); break;
          case 'INSERT': {
            if (!e.block || fondo > 7) break; const b = e.block.blockEntity?.basePoint ?? { x: 0, y: 0 }, c = Math.cos(e.rotation), s = Math.sin(e.rotation);
            for (let r = 0; r < Math.max(1, e.rowCount || 1); r++) for (let k = 0; k < Math.max(1, e.columnCount || 1); k++) { const dx = k * (e.columnSpacing || 0), dy = r * (e.rowSpacing || 0); visita(e.block.entities, per(w, per([c, s, -s, c, e.insertPoint.x + dx * c - dy * s, e.insertPoint.y + dx * s + dy * c], [e.xScale, 0, 0, e.yScale, -b.x * e.xScale, -b.y * e.yScale])), fondo + 1, { colore, layer: nome, spessore }); }
            visita(e.attributes ?? [], m, fondo + 1, { colore, layer: nome, spessore }); break;
          }
          default: if (e.block?.entities && fondo < 8) visita(e.block.entities, m, fondo + 1, { colore, layer: nome, spessore });
        }
      } catch { /* un elemento strano non deve nascondere gli altri */ }
    }
  };
  // I segnaposto delle quote non si stampano mai.
  visita([...spazio(d).entities].filter((e) => e.layer?.name.toLowerCase() !== 'defpoints'), [1, 0, 0, 1, 0, 0], 0, null);
  return esce.filter((s) => s.layer.toLowerCase() !== 'defpoints');
}
function aCapo(r: string, largo: number): string[] { if (r.length <= largo) return [r]; const e = ['']; for (const w of r.split(' ')) { if (e.at(-1) && e.at(-1)!.length + w.length + 1 > largo) e.push(w); else e[e.length - 1] += (e.at(-1) ? ' ' : '') + w; } return e; }

export type Ingombro = [Punto, Punto];
export function ingombro(s: Segno[]): Ingombro | null {
  let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity; const metti = ([x, y]: Punto) => { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > e) e = y; };
  for (const x of s) if (x.t === 'linea') x.p.forEach(metti); else scatola(x).forEach(metti);
  return Number.isFinite(a) ? [[a, b], [c, e]] : null;
}
/** Angoli del rettangolo che contiene una scritta: larghezza stimata, basta per inquadrare. */
export function scatola(x: Extract<Segno, { t: 'testo' }>): Punto[] { const r = x.s.split('\n'), l = Math.max(...r.map((y) => y.length)) * x.h * 0.7, h = x.h * (1 + (r.length - 1) * 1.6), c = Math.cos(x.ang), s = Math.sin(x.ang); return [[0, 0], [l, 0], [l, h], [0, h]].map(([u, v]) => { const q = u - l * x.ax, w = v - h * x.ay; return [x.o[0] + q * c - w * s, x.o[1] + q * s + w * c]; }); }

// ————— Scheda: ciò che un'AI deve sapere del file —————
const nomeColore = (c: Acad.Color) => { if (c.isByLayer) return ''; const e = esadecimale(c.getRgb()); return Object.entries(COLORI).find(([, v]) => v === e)?.[0].replace('nero', 'bianco') ?? e; };
export function scheda(d: Disegno, nome: string, limite = 4_200): string {
  const enti = [...spazio(d).entities], s = segni(d), b = ingombro(s), u = unitaDi(d), layer = new Map<string, Map<string, number>>(), blocchi = new Map<string, number>();
  for (const e of enti) { const l = e.layer?.name ?? '0', t = NOME_TIPO[nomeDi(e)] ?? nomeDi(e).toLowerCase(); layer.set(l, (layer.get(l) ?? new Map()).set(t, (layer.get(l)?.get(t) ?? 0) + 1)); const k = (e as any).block?.name; if (nomeDi(e) === 'INSERT' && k) blocchi.set(k, (blocchi.get(k) ?? 0) + 1); }
  const righe = [`File ${d.origine?.toUpperCase() ?? 'CAD'} «${nome}»${d.origine === 'svg' ? '' : ` (AutoCAD ${VERSIONI[d.doc.header!.version as number] ?? 'non noto'})`}. Unità: ${u || 'non dichiarata'}. Elementi: ${enti.length}.`];
  if (b) righe.push(`Ingombro: ${n(b[1][0] - b[0][0])} x ${n(b[1][1] - b[0][1])}, da ${n(b[0][0])},${n(b[0][1])} a ${n(b[1][0])},${n(b[1][1])}.`);
  const tutti = [...d.doc.layers!], usati = [...layer].sort((x, y) => somma(y[1]) - somma(x[1]));
  righe.push(`Layer usati (${layer.size} su ${tutti.length}):`, ...usati.slice(0, 40).map(([k, v]) => { const l = tutti.find((x) => x.name === k); return `- ${k}${l ? ` ${nomeColore(l.color)}` : ''}${l && !l.isOn ? ' spento' : ''}: ${[...v].map(([t, q]) => `${t} ${q}`).join(', ')}`; }));
  if (blocchi.size) righe.push(`Blocchi: ${[...blocchi].sort((x, y) => y[1] - x[1]).slice(0, 25).map(([k, q]) => `${k} x${q}`).join(', ')}.`);
  let testo = righe.join('\n').slice(0, limite);
  const metti = (titolo: string, voci: string[], quanto: number) => { if (!voci.length) return; const max = Math.min(limite, testo.length + quanto); let r = `\n${titolo}`, k = 0; for (; k < voci.length && testo.length + r.length + voci[k].length + 60 < max; k++) r += `\n${voci[k]}`; if (!k) return; testo += k < voci.length ? `${r}\n(altri ${voci.length - k} non mostrati)` : r; };
  const pos = (e: any) => { const q = Number(e.horizontalAlignment) || Number(e.verticalAlignment) ? e.alignmentPoint : e.insertPoint; return `${n(q.x)},${n(q.y)}`; };
  metti('Testi (id posizione altezza):', enti.flatMap((e: any) => [e, ...(nomeDi(e) === 'INSERT' ? [...(e.attributes ?? [])] : [])]).filter((e) => ['TEXT', 'MTEXT', 'ATTRIB'].includes(nomeDi(e)) && testoDi(e).trim()).map((e) => `${idDi(e)} ${pos(e)} ${n(e.height)} "${testoDi(e).replace(/\s+/g, ' ').slice(0, 80)}"`), (limite - testo.length) * 0.5);
  metti('Elementi (id tipo layer geometria):', enti.flatMap((e: any) => {
    const t = nomeDi(e), q = (x: any) => `${n(x.x)},${n(x.y)}`;
    const g = t === 'LINE' ? `${q(e.startPoint)} ${q(e.endPoint)}` : t === 'CIRCLE' ? `${q(e.center)} r${n(e.radius)}` : t === 'ARC' ? `${q(e.center)} r${n(e.radius)} ${n(e.startAngle / RAD, 1)}-${n(e.endAngle / RAD, 1)}` : t === 'LWPOLYLINE' ? `${e.isClosed ? 'chiusa' : 'aperta'} ${e.vertices.slice(0, 10).map((v: any) => q(v.location)).join(' ')}${e.vertices.length > 10 ? ` … ${e.vertices.length} punti` : ''}` : t === 'INSERT' ? `«${e.block?.name ?? '?'}» ${q(e.insertPoint)} ${n(e.rotation / RAD, 1)}°` : t === 'DIMENSION' && e.firstPoint && e.secondPoint ? `${q(e.firstPoint)} ${q(e.secondPoint)}` : '';
    return g ? [`${idDi(e)} ${NOME_TIPO[t]} ${e.layer?.name ?? '0'} ${g}`] : [];
  }), limite);
  return testo;
}
const somma = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

// ————— Scrittura: i comandi sulle entità —————
const SPESSORI = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
export async function applica(A: Cad, d: Disegno, passi: Passo[], mezzi: Mezzi = {}): Promise<Esito> {
  const { doc } = d, casa = spazio(d), esito: Esito = { aggiunti: 0, cambiati: 0, tolti: 0, avvisi: [] }, z = (p: Punto) => new A.XYZ(p[0], p[1], 0);
  const tinta = (c: string) => (/^\d+$/.test(c) ? new A.Color(Number(c)) : c === '#ffffff' ? new A.Color(7) : (() => { const v = parseInt(c.slice(1), 16), [r, g, b] = [v >> 16, (v >> 8) & 255, v & 255], i = A.Color.approxIndex(r, g, b), e = A.Color.getIndexRGB(i); return e[0] === r && e[1] === g && e[2] === b ? new A.Color(i) : new A.Color(r, g, b); })());
  const peso = (mm: number) => SPESSORI.reduce((a, b) => (Math.abs(b - mm * 100) < Math.abs(a - mm * 100) ? b : a)) as Acad.LineWeightType;
  const strato = (nome: string, colore?: string, spessore?: number): Acad.Layer => {
    const pulito = nome.replace(/[<>/\\":;?*|=`,]/g, '_').slice(0, 200); let l = doc.layers!.tryGetValue(pulito);
    if (!l) { l = new A.Layer(pulito); l.color = tinta(colore ?? '#ffffff'); doc.layers!.add(l); } else if (colore) l.color = tinta(colore);
    if (spessore !== undefined) l.lineWeight = peso(spessore); return l;
  };
  let attuale: Acad.Layer = doc.layers!.tryGetValue('0')!, voluto = false;
  const metti = <T extends Ente>(e: T, l = attuale): T => { e.layer = l; casa.entities.add(e); esito.aggiunti++; return e; };
  const poli = (p: Punto[], chiusa: boolean, curve?: number[]) => { const e = new A.LwPolyline(); e.vertices = p.map((q, i) => { const x = new A.LwPolylineVertex(new A.XY(q[0], q[1])); x.bulge = curve?.[i] ?? 0; return x; }); e.isClosed = chiusa; return e; };
  const scritta = (o: Punto, h: number, t: string, ax: 0 | 1 | 2, ang = 0, mezzo = false) => { const e = new A.TextEntity(t); e.insertPoint = z(o); e.height = h; e.rotation = ang; if (ax || mezzo) { e.horizontalAlignment = ax as Acad.TextHorizontalAlignment; e.verticalAlignment = (mezzo ? 2 : 0) as Acad.TextVerticalAlignmentType; e.alignmentPoint = z(o); } return e; };
  const riempi = (p: Punto[], buchi: Punto[][] = []) => { const h = new A.Hatch(); h.pattern = A.HatchPattern.solid; h.isSolid = true; h.paths = [p, ...buchi].map((c) => { const b = new A.HatchBoundaryPathPolyline(); b.isClosed = true; b.vertices = c.map((q) => new A.XYZ(q[0], q[1], 0)); return new A.HatchBoundaryPath([b]); }); return h; };
  const quote: Quota[] = [];
  let scelti: Ente[] | null = null, vuota = false;
  const testi = (e: Ente): any[] => { const t = nomeDi(e); return t === 'TEXT' || t === 'MTEXT' || t === 'ATTRIB' || t === 'ATTDEF' ? [e] : t === 'INSERT' ? [...((e as any).attributes ?? [])] : []; };
  const presi = (riga: number): Ente[] => { if (!scelti) throw new ErroreDisegno('prima serve «seleziona»', riga); return scelti; };

  // La pianta si compone tutta insieme: gli angoli dipendono da tutti i muri.
  const di = <C extends Passo['c']>(c: C) => passi.filter((p): p is Extract<Passo, { c: C }> => p.c === c), muri = di('muro'), ambienti = di('ambiente');
  for (const p of di('unita')) doc.header!.insUnits = UNITA[p.u] as Acad.UnitsType;
  if (muri.length || di('porta').length || di('finestra').length) {
    if (!mezzi.K) throw new ErroreDisegno('il motore geometrico non è disponibile'); const r = componi(await mezzi.K(), muri, di('porta'), di('finestra'), ambienti); esito.avvisi.push(...r.avvisi);
    const chi = (nome: string, colore: string, sp: number) => doc.layers!.tryGetValue(nome) ?? strato(nome, colore, sp);
    // Il layer scelto dall'AI prima dei muri vale per i muri; porte e finestre stanno sui loro.
    const prima = passi.slice(0, passi.indexOf(muri[0])).findLast((p) => p.c === 'layer') as Extract<Passo, { c: 'layer' }> | undefined, lm = prima ? strato(prima.nome, prima.colore, prima.spessore) : chi('MURI', '#ffffff', 0.35);
    r.muri.forEach((p) => metti(poli(p, true), lm)); if (r.porte.length) { const l = chi('PORTE', '#00ffff', 0.18); r.porte.forEach((x) => metti('r' in x ? new A.Arc(z(x.o), x.r, x.da, x.a) : poli(x.p, x.chiusa), l)); }
    if (r.finestre.length) { const l = chi('FINESTRE', '#00bfff', 0.18); r.finestre.forEach((x) => metti(poli(x.p, x.chiusa), l)); }
    ambienti.forEach((x, i) => { aree.set(x, r.aree[i]); });
  }
  for (const p of passi) switch (p.c) {
    case 'unita': case 'muro': case 'porta': case 'finestra': case 'salva': break;
    case 'layer': attuale = strato(p.nome, p.colore, p.spessore); voluto = true; break;
    case 'linea': metti(p.p.length === 2 && !p.chiusa ? new A.Line(z(p.p[0]), z(p.p[1])) : poli(p.p, p.chiusa, p.curve)); break;
    case 'curva': metti(poli(morbida(p.p), false)); break;
    case 'cerchio': { const e = new A.Circle(); e.center = z(p.o); e.radius = p.r; metti(e); break; }
    case 'arco': metti(new A.Arc(z(p.o), p.r, p.da * RAD, p.a * RAD)); break;
    case 'ellisse': { const e = new A.Ellipse(), lungo = p.rx >= p.ry, g = (p.ang + (lungo ? 0 : 90)) * RAD, r = Math.max(p.rx, p.ry); e.center = z(p.o); e.majorAxisEndPoint = z([Math.cos(g) * r, Math.sin(g) * r]); e.radiusRatio = Math.min(p.rx, p.ry) / r; e.startParameter = 0; e.endParameter = 2 * Math.PI; metti(e); break; }
    case 'testo': metti(scritta(p.o, p.h, p.t, p.allinea === 'centro' ? 1 : p.allinea === 'destra' ? 2 : 0, p.ang * RAD)); break;
    case 'campitura': if (p.stile === 'pieno') metti(riempi(p.p)); else { for (const [a, b] of [...tratteggio(p.p, 45), ...(p.stile === 'incrocio' ? tratteggio(p.p, 135) : [])]) metti(new A.Line(z(a), z(b))); } break;
    case 'quota': quote.push(p); break;
    case 'ambiente': {
      const f = { 4: 1000, 5: 100, 6: 1 }[doc.header!.insUnits as number] ?? 1, h = 0.18 * f, l = doc.layers!.tryGetValue('TESTI') ?? strato('TESTI', '#ffff00'), mq = aree.get(p);
      metti(scritta(p.o, h, p.nome, 1), l); if (mq) metti(scritta([p.o[0], p.o[1] - h * 1.7], h * 0.8, `${(mq / f / f).toFixed(2).replace('.', ',')} mq`, 1), l); break;
    }
    case 'ricalca': {
      if (!mezzi.ricalca) throw new ErroreDisegno('per ricalcare serve un’immagine allegata a questa chat', p.riga);
      const r = await mezzi.ricalca({ modo: p.modo, colori: p.colori }), k = p.larghezza / r.larghezza, m = (c: Punto[]) => c.map(([x, y]) => [p.o[0] + x * k, p.o[1] + (r.altezza - y) * k] as Punto);
      if (!r.forme.length) throw new ErroreDisegno('nell’immagine non trovo contorni netti da ricalcare', p.riga);
      r.forme.forEach((x) => { const l = p.colori > 1 ? strato(`RICALCO ${x.colore.slice(1).toUpperCase()}`, x.colore === '#000000' ? '#ffffff' : x.colore) : attuale; metti(poli(m(x.p), x.chiusa), l); }); break;
    }
    case 'seleziona': scelti = scegli(d, casa, p.q, tinta); vuota ||= !scelti.length; if (!scelti.length) esito.avvisi.push(`Riga ${p.riga}: nessun elemento corrisponde alla selezione.`); break;
    case 'sposta': presi(p.riga).forEach((e) => e.applyTranslation(z(p.d))); esito.cambiati += scelti!.length; break;
    case 'copia': for (let i = 1; i <= p.n; i++) for (const e of presi(p.riga)) { const k = clona(A, e); if (!k.length && !esito.avvisi.includes(NON_COPIATI)) esito.avvisi.push(NON_COPIATI); for (const c of k) { const l = c === k[0] ? e.layer : c.layer; c.applyTranslation(z([p.d[0] * i, p.d[1] * i])); metti(c, l); } } break;
    case 'ruota': case 'scala': case 'specchia': {
      const s = presi(p.riga); if (!s.length) break;
      if (p.c === 'specchia') { s.forEach((e) => { const q = quotaSpecchiata(e, p); if (q) { quote.push(q); casa.entities.remove(e); scelti = scelti!.filter((x) => x !== e); } else specchia(A, e, p.a, p.b, esito); }); esito.cambiati += s.length; break; }
      const o = p.o ?? centro(d, s);
      for (const e of s) { e.applyTranslation(z([-o[0], -o[1]])); if (p.c === 'ruota') e.applyRotation(new A.XYZ(0, 0, 1), p.ang * RAD); else e.applyScaling(new A.XYZ(p.f, p.f, p.f)); e.applyTranslation(z(o)); }
      esito.cambiati += s.length; break;
    }
    case 'elimina': presi(p.riga).forEach((e) => casa.entities.remove(e)); esito.tolti += scelti!.length; scelti = []; break;
    case 'cambia': {
      const s = presi(p.riga), l = p.cosa === 'layer' ? strato(p.v) : null; let k = 0;
      for (const e of s) {
        if (l) { e.layer = l; k++; } else if (p.cosa === 'colore') { e.color = tinta(p.v); k++; } else if (p.cosa === 'spessore') { e.lineWeight = peso(Number(p.v)); k++; }
        else for (const t of testi(e)) { if (p.cosa === 'altezza') t.height = Number(p.v); else t.value = p.v; k++; }
      }
      esito.cambiati += k; if (s.length && !k) esito.avvisi.push(`Riga ${p.riga}: nella selezione non ci sono testi.`); break;
    }
    case 'sostituisci': {
      // Sempre in tutto il file, cartiglio e blocchi compresi. Per un testo solo c'è «cambia testo».
      const dove = [...doc.blockRecords!].flatMap((b) => [...b.entities]).flatMap(testi); let k = 0;
      for (const t of new Set(dove)) if (String(t.value).includes(p.da)) { t.value = String(t.value).split(p.da).join(p.a); k++; }
      esito.cambiati += k; if (!k) { vuota = true; esito.avvisi.push(`Riga ${p.riga}: «${p.da}» non compare nei testi.`); } break;
    }
    case 'rinomina': case 'spegni': case 'accendi': case 'togli': {
      const nome = p.c === 'rinomina' ? p.da : p.nome, l = doc.layers!.tryGetValue(nome);
      if (!l) { vuota = true; esito.avvisi.push(`Riga ${p.riga}: il layer «${nome}» non esiste.`); break; }
      if (p.c === 'spegni' || p.c === 'accendi') { l.isOn = p.c === 'accendi'; if (l.isOn) l.layerFlags = (Number(l.layerFlags) & ~1) as Acad.LayerFlags; esito.cambiati++; break; }
      if (l.name === '0') throw new ErroreDisegno('il layer 0 non si può togliere né rinominare', p.riga);
      if (p.c === 'togli') { const via = [...casa.entities].filter((e) => e.layer === l); via.forEach((e) => casa.entities.remove(e)); esito.tolti += via.length; if (![...doc.blockRecords!].some((b) => [...b.entities].some((e) => e.layer === l))) doc.layers!.remove(l.name); break; }
      const gia = p.c === 'rinomina' ? doc.layers!.tryGetValue(p.a) : undefined;
      // Se il nome nuovo esiste già i due layer si uniscono.
      if (p.c !== 'rinomina') break; if (gia && gia !== l) { for (const b of doc.blockRecords!) for (const e of b.entities) if (e.layer === l) e.layer = gia; doc.layers!.remove(l.name); } else l.name = p.a; esito.cambiati++; break;
    }
  }
  if (quote.length) quota(A, d, quote, voluto && passi.some((p, i) => p.c === 'quota' && passi.slice(0, i).findLast((x) => x.c === 'layer')) ? null : (doc.layers!.tryGetValue('QUOTE') ?? strato('QUOTE', '#ff0000', 0.13)), passi, strato, esito, casa);
  if (vuota && !esito.aggiunti && !esito.cambiati && !esito.tolti) throw new ErroreDisegno(esito.avvisi.at(-1)!.replace(/\.$/, ''));
  const b = ingombro(segni(d)); if (b) { doc.header!.modelSpaceExtMin = z(b[0]); doc.header!.modelSpaceExtMax = z(b[1]); inquadra(d, b, A); }
  return esito;
}
const aree = new WeakMap<object, number | null>();
/** AutoCAD apre il file già inquadrato sul disegno, non su un angolo vuoto. */
function inquadra(d: Disegno, b: Ingombro, A: Cad) { try { if (d.origine) return; for (const v of (d.doc as any).vPorts ?? []) if (/^\*active$/i.test(v.name)) { v.center = new A.XY((b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2); v.viewHeight = Math.max(b[1][1] - b[0][1], (b[1][0] - b[0][0]) / Math.max(0.5, v.aspectRatio || 1.6)) * 1.1 || 1; } } catch { /* facoltativo */ } }
const centro = (d: Disegno, s: Ente[]): Punto => { const b = ingombro(segni({ ...d, doc: { ...d.doc, modelSpace: { entities: Object.assign([...s], { count: s.length }) } } as any })); return b ? [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2] : [0, 0]; };

function scegli(d: Disegno, casa: Acad.BlockRecord, q: Scelta, tinta: (c: string) => Acad.Color): Ente[] {
  const tipi = q.tipo && new Set(q.tipo.flatMap((t) => TIPO_DXF[t] ?? [])), layer = q.layer && q.layer.map((l) => new RegExp(`^${l.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i')), colori = q.colore?.map((c) => esadecimale(tinta(c).getRgb()));
  return [...casa.entities].filter((e: any) => {
    if (q.tutto) return true; if (layer && !layer.some((l) => l.test(e.layer?.name ?? '0'))) return false; if (tipi && !tipi.has(nomeDi(e))) return false; if (q.id && !q.id.includes(idDi(e))) return false;
    if (colori && !colori.includes(esadecimale(e.getActiveColor().getRgb()))) return false;
    if (q.testo !== undefined && ![e, ...(e.attributes ?? [])].some((t: any) => ['TEXT', 'MTEXT', 'ATTRIB'].includes(nomeDi(t)) && testoDi(t).toLowerCase().includes(q.testo!.toLowerCase()))) return false;
    if (q.zona) { const b = ingombro(segni({ ...d, doc: { modelSpace: { entities: Object.assign([e], { count: 1 }) } } as any })); if (!b || b[0][0] < q.zona[0][0] - 1e-9 || b[0][1] < q.zona[0][1] - 1e-9 || b[1][0] > q.zona[1][0] + 1e-9 || b[1][1] > q.zona[1][1] + 1e-9) return false; }
    return true;
  });
}

const NON_COPIATI = 'Alcuni elementi particolari non si possono copiare.';
/**
 * Copia un elemento. Blocchi, attributi e polilinee vecchie copiati dalla libreria (3.11) rendono il DWG illeggibile altrove, quindi:
 * il blocco è un nuovo richiamo alla stessa definizione, i suoi attributi diventano testi, la polilinea vecchia diventa una leggera.
 */
function clona(A: Cad, e: Ente): Ente[] {
  const t = nomeDi(e), punto = (p: Acad.XYZ) => new A.XYZ(p.x, p.y, p.z), veste = <T extends Ente>(c: T, da: Ente): T => { c.color = da.color; c.lineWeight = da.lineWeight; return c; };
  if (t === 'INSERT') {
    const a = e as Acad.Insert, c = veste(new A.Insert(), a); c.block = a.block; for (const k of ['xScale', 'yScale', 'zScale', 'rotation', 'rowCount', 'columnCount', 'rowSpacing', 'columnSpacing'] as const) c[k] = a[k]; c.insertPoint = punto(a.insertPoint); c.normal = a.normal;
    return [c, ...[...(a.attributes ?? [])].filter((x) => x.value.trim() && !(Number(x.flags) & 1)).map((x) => { const q = veste(new A.TextEntity(x.value), x); q.insertPoint = punto(x.insertPoint); q.alignmentPoint = punto(x.alignmentPoint); q.height = x.height; q.rotation = x.rotation; q.horizontalAlignment = x.horizontalAlignment; q.verticalAlignment = x.verticalAlignment; q.layer = x.layer; return q; })];
  }
  if (t === 'POLYLINE') { const a = e as Acad.Polyline, v = [...a.vertices].filter((x: any) => x.location) as any[]; if (v.length < 2 || v.some((x) => Math.abs(x.location.z - v[0].location.z) > 1e-9)) return []; const c = veste(new A.LwPolyline(), a); c.vertices = v.map((x) => { const q = new A.LwPolylineVertex(new A.XY(x.location.x, x.location.y)); q.bulge = x.bulge || 0; return q; }); c.isClosed = a.isClosed; c.normal = a.normal; return [c]; }
  return ['LINE', 'LWPOLYLINE', 'CIRCLE', 'ARC', 'ELLIPSE', 'SPLINE', 'TEXT', 'MTEXT', 'HATCH', 'SOLID', 'POINT', 'DIMENSION', '3DFACE', 'LEADER', 'MLINE'].includes(t) ? [e.clone() as Ente] : [];
}
/** `su`: una quota che c'era già e si ridisegna altrove, sul suo layer. */
type Quota = Extract<Passo, { c: 'quota' }> & { su?: Acad.Layer };
/** Una quota specchiata si ridisegna: il suo blocco contiene scritte che altrimenti si leggerebbero al contrario. Null se non è allineata ai suoi punti o ha un testo scritto a mano. */
function quotaSpecchiata(e0: Ente, p: { riga: number; a: Punto; b: Punto }): Quota | null {
  const e = e0 as Acad.DimensionLinear; if (nomeDi(e0) !== 'DIMENSION' || !e.firstPoint || !e.secondPoint || (e.text && e.text !== '<>')) return null;
  const [a, b, f] = [e.firstPoint, e.secondPoint, e.definitionPoint], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy); if (l < 1e-9 || (typeof e.rotation === 'number' && Math.abs(Math.sin(e.rotation - Math.atan2(dy, dx))) > 1e-6)) return null;
  const g = 2 * Math.atan2(p.b[1] - p.a[1], p.b[0] - p.a[0]), c = Math.cos(g), s = Math.sin(g), v = (q: Acad.XYZ): Punto => [p.a[0] + (q.x - p.a[0]) * c + (q.y - p.a[1]) * s, p.a[1] + (q.x - p.a[0]) * s - (q.y - p.a[1]) * c];
  return { riga: p.riga, c: 'quota', a: v(a), b: v(b), d: -(dx * (f.y - a.y) - dy * (f.x - a.x)) / l, su: e.layer };
}
/** Specchia rispetto a un asse. Le scritte cambiano posto ma restano leggibili. */
function specchia(A: Cad, e0: Ente, a: Punto, b: Punto, esito: Esito) {
  const g = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(2 * g), s = Math.sin(2 * g), v = (p: Acad.XYZ | Acad.XY): Punto => [a[0] + (p.x - a[0]) * c + (p.y - a[1]) * s, a[1] + (p.x - a[0]) * s - (p.y - a[1]) * c], e = e0 as any, z = (p: Acad.XYZ) => { const q = v(p); return new A.XYZ(q[0], q[1], p.z); };
  switch (nomeDi(e0)) {
    case 'LINE': e.startPoint = z(e.startPoint); e.endPoint = z(e.endPoint); return;
    case 'CIRCLE': e.center = z(e.center); return;
    case 'ARC': { const [i, f] = [e.startAngle, e.endAngle]; e.center = z(e.center); e.startAngle = 2 * g - f; e.endAngle = 2 * g - i; return; }
    case 'LWPOLYLINE': for (const q of e.vertices) { const p = v(q.location); q.location = new A.XY(p[0], p[1]); q.bulge = -q.bulge; } return;
    case 'TEXT': { const o = z(e.insertPoint); if (e.alignmentPoint) e.alignmentPoint = z(e.alignmentPoint); e.insertPoint = o; e.rotation = Math.abs(Math.cos(2 * g - e.rotation)) > 0.999 ? e.rotation : 2 * g - e.rotation; return; }
    case 'MTEXT': e.insertPoint = z(e.insertPoint); return;
    case 'POINT': e.location = z(e.location); return;
    case 'INSERT': e.insertPoint = z(e.insertPoint); e.rotation = 2 * g - e.rotation; e.yScale = -e.yScale; for (const t of e.attributes ?? []) specchia(A, t, a, b, esito); return;
    case 'SOLID': for (const k of ['firstCorner', 'secondCorner', 'thirdCorner', 'fourthCorner']) e[k] = z(e[k]); return;
    default:
      if (!esito.avvisi.includes('Alcuni elementi non si possono specchiare e sono rimasti al loro posto.')) esito.avvisi.push('Alcuni elementi non si possono specchiare e sono rimasti al loro posto.');
  }
}

/** Curva morbida che passa per tutti i punti. */
function morbida(p: Punto[]): Punto[] { const e: Punto[] = []; for (let i = 0; i < p.length - 1; i++) { const [a, b, c, d] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]]; for (let k = 0; k < 12; k++) { const t = k / 12; e.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)) as Punto); } } e.push(p.at(-1)!); return e; }
/** Righe parallele dentro un poligono qualunque. */
function tratteggio(p: Punto[], gradi: number): [Punto, Punto][] {
  const g = gradi * RAD, c = Math.cos(g), s = Math.sin(g), q = p.map(([x, y]) => [x * c + y * s, -x * s + y * c] as Punto), y0 = Math.min(...q.map((x) => x[1])), y1 = Math.max(...q.map((x) => x[1])), passo = Math.max((y1 - y0) / 120, Math.min((y1 - y0) / 6, Math.hypot(y1 - y0, Math.max(...q.map((x) => x[0])) - Math.min(...q.map((x) => x[0]))) / 24)), e: [Punto, Punto][] = [];
  for (let y = y0 + passo / 2; y < y1; y += passo) { const x = q.flatMap((a, i) => { const b = q[(i + 1) % q.length]; return (a[1] > y) !== (b[1] > y) ? [a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])] : []; }).sort((a, b) => a - b); for (let i = 0; i + 1 < x.length; i += 2) e.push([[x[i] * c - y * s, x[i] * s + y * c], [x[i + 1] * c - y * s, x[i + 1] * s + y * c]]); }
  return e;
}

/** Quote vere, che AutoCAD riconosce e aggiorna, con il loro disegno già pronto per chi non le sa ricalcolare. */
function quota(A: Cad, d: Disegno, quote: Quota[], fisso: Acad.Layer | null, passi: Passo[], strato: (n: string, c?: string, s?: number) => Acad.Layer, esito: Esito, casa: Acad.BlockRecord) {
  const { doc } = d; if (!doc.layers!.tryGetValue('Defpoints')) { const l = new A.Layer('Defpoints'); l.plotFlag = false; doc.layers!.add(l); }
  const s = segni(d), b = ingombro(s), alte = s.flatMap((x) => (x.t === 'testo' ? [x.h] : [])).sort((x, y) => x - y), diag = b ? Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) : Math.max(...quote.map((q) => Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1])));
  const h = Number(Math.min(alte[Math.floor(alte.length / 2)] ?? Infinity, diag / 60).toPrecision(2)) || 1, metri = Number(doc.header!.insUnits) === 6, dec = metri ? 2 : quote.every((q) => { const l = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]); return Math.abs(l - Math.round(l)) < 1e-6; }) ? 0 : 1, nome = `GIAN ${h}`.replace('.', '_');
  let stile = doc.dimensionStyles!.tryGetValue(nome);
  if (!stile) { stile = new A.DimensionStyle(nome); Object.assign(stile, { textHeight: h, arrowSize: h * 0.7, tickSize: h * 0.5, dimensionLineGap: h * 0.4, extensionLineExtension: h * 0.5, extensionLineOffset: h * 0.5, decimalPlaces: dec, decimalSeparator: ',', scaleFactor: 1, zeroHandling: 0 }); doc.dimensionStyles!.add(stile); }
  for (const q of quote) {
    const l = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]); if (l < 1e-9) { esito.avvisi.push(`Riga ${q.riga}: quota fra due punti uguali, saltata.`); continue; }
    const u: Punto = [(q.b[0] - q.a[0]) / l, (q.b[1] - q.a[1]) / l], nn: Punto = [-u[1], u[0]], z = (p: Punto) => new A.XYZ(p[0], p[1], 0), va = (p: Punto, k: number, j = 0): Punto => [p[0] + nn[0] * k + u[0] * j, p[1] + nn[1] * k + u[1] * j];
    let g = Math.atan2(u[1], u[0]); const capo = g > Math.PI / 2 + 1e-9 || g <= -Math.PI / 2 + 1e-9; if (capo) g += g > 0 ? -Math.PI : Math.PI;
    const p1 = va(q.a, q.d), p2 = va(q.b, q.d), mezzo: Punto = va([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], h * 0.95 * (capo ? -1 : 1)), e = new A.DimensionAligned(z(q.a), z(q.b)), lato = Math.sign(q.d) || 1;
    e.definitionPoint = z(p2); e.textMiddlePoint = z(mezzo); e.attachmentPoint = 5 as Acad.AttachmentPointType;
    const mio = q.su ?? fisso ?? (() => { const x = passi.slice(0, passi.indexOf(q)).findLast((y) => y.c === 'layer') as Extract<Passo, { c: 'layer' }> | undefined; return x ? strato(x.nome) : strato('QUOTE'); })();
    e.layer = mio; casa.entities.add(e); if (!q.su) esito.aggiunti++; e.style = stile; e.updateBlock();
    const k = e.block!.entities; k.clear(); const seg = (a: Punto, c: Punto) => { const x = new A.Line(z(a), z(c)); x.layer = mio; k.add(x); };
    seg(p1, p2); if (Math.abs(q.d) > h * 0.6) for (const [a, c] of [[q.a, p1], [q.b, p2]] as [Punto, Punto][]) seg(va(a, h * 0.5 * lato), va(c, h * 0.5 * lato));
    for (const c of [p1, p2]) { const t = h * 0.45; seg([c[0] - (u[0] + nn[0]) * t * 0.7, c[1] - (u[1] + nn[1]) * t * 0.7], [c[0] + (u[0] + nn[0]) * t * 0.7, c[1] + (u[1] + nn[1]) * t * 0.7]); }
    const t = new A.MText(l.toFixed(dec).replace('.', ',')); t.insertPoint = z(mezzo); t.height = h; t.attachmentPoint = 5 as Acad.AttachmentPointType; t.rotation = g; t.layer = mio; k.add(t);
  }
}

/** Un SVG aperto diventa un disegno CAD con un layer per colore: da lì si ritocca e si salva come gli altri. */
export function daForme(A: Cad, forme: { p: Punto[]; chiusa: boolean; colore: string; pieno: boolean }[], testi: { o: Punto; h: number; s: string; colore: string }[]): Disegno {
  const d = nuovo(A), casa = d.doc.modelSpace!, tinta = (c: string) => { const v = parseInt(c.slice(1), 16); return c === '#000000' || c === '#ffffff' ? new A.Color(7) : new A.Color(v >> 16, (v >> 8) & 255, v & 255); };
  const strato = (c: string) => { const nome = `COLORE ${c.slice(1).toUpperCase()}`; let l = d.doc.layers!.tryGetValue(nome); if (!l) { l = new A.Layer(nome); l.color = tinta(c); d.doc.layers!.add(l); } return l; };
  for (const f of forme) { const e = new A.LwPolyline(); e.vertices = f.p.map((q) => new A.LwPolylineVertex(new A.XY(q[0], q[1]))); e.isClosed = f.chiusa; e.layer = strato(f.colore); casa.entities.add(e); }
  for (const t of testi) { const e = new A.TextEntity(t.s); e.insertPoint = new A.XYZ(t.o[0], t.o[1], 0); e.height = t.h; e.layer = strato(t.colore); casa.entities.add(e); }
  d.origine = 'svg'; return d;
}
