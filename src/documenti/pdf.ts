import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFString, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
// Un solo modulo caricato su richiesta per i PDF di testo e i disegni.
// Due importazioni dinamiche diverse spostano le librerie nel bundle iniziale di Metro.
export { PDFDocument, rgb, fontkit };
export { degrees, LineCapStyle } from 'pdf-lib';
import { leggiBlocchi, nudo, type Tratto } from './testo';

export type Caratteri = Record<'normale' | 'grassetto' | 'corsivo', ArrayBuffer>;
const L = 595.28, A = 841.89, M = 62, UTILE = L - 2 * M;
const NERO = rgb(0.08, 0.08, 0.1), GRIGIO = rgb(0.47, 0.47, 0.5), LINEA = rgb(0.78, 0.78, 0.81), FONDO = rgb(0.93, 0.93, 0.95), BLU = rgb(0.04, 0.34, 0.82);
const CAMBI: Record<string, string> = { '☐': '[ ]', '☑': '[x]', '✓': 'x', '✔': 'x', '→': '->', '←': '<-', '⇒': '=>', '≤': '<=', '≥': '>=', '≈': '~', '\u2011': '-', '\u202f': ' ', '\u00a0': ' ', '\u2009': ' ', '\t': '  ', ' ': ' ' };
type Pezzo = { t: string; f: PDFFont; url?: string; l: number };

export async function pdf(testo: string, titolo: string, caratteri: Caratteri): Promise<Uint8Array> {
  const d = await PDFDocument.create(); d.registerFontkit(fontkit); d.setTitle(titolo); d.setLanguage('it-IT'); d.setCreator('Gian AI'); d.setProducer('Gian AI');
  const [N, B, I] = await Promise.all([caratteri.normale, caratteri.grassetto, caratteri.corsivo].map((c) => d.embedFont(c, { subset: true })));
  const noti = new Set(N.getCharacterSet());
  /** Ciò che il carattere non sa disegnare si sostituisce o si toglie: mai quadratini vuoti. */
  const pulito = (t: string) => [...t.normalize('NFC')].map((c) => (noti.has(c.codePointAt(0)!) && !/\s/.test(c) ? c : (CAMBI[c] ?? ''))).join('');
  let p: PDFPage = d.addPage([L, A]), y = A - M;
  const nuova = () => { p = d.addPage([L, A]); y = A - M; };
  const spazio = (h: number) => { if (y - h < M) nuova(); };

  /** Divide in righe misurando ogni parola; una parola più larga della riga si spezza. */
  const righe = (v: Tratto[], corpo: number, largo: number, tutto?: PDFFont): Pezzo[][] => {
    const r: Pezzo[][] = [[]]; let usato = 0;
    for (const x of v) {
      const f = tutto ?? (x.b ? B : x.i ? I : N);
      for (let w of pulito(x.t).split(/(\s+)/)) {
        if (!w) continue; const vuoto = !w.trim(); if (vuoto) w = ' ';
        let l = f.widthOfTextAtSize(w, corpo);
        if (usato + l > largo && usato > 0 && !vuoto) { r.push([]); usato = 0; }
        while (l > largo && w.length > 1) { let n = w.length - 1; while (n > 1 && f.widthOfTextAtSize(w.slice(0, n), corpo) > largo) n--; r.at(-1)!.push({ t: w.slice(0, n), f, url: x.url, l: largo }); r.push([]); w = w.slice(n); l = f.widthOfTextAtSize(w, corpo); usato = 0; }
        if (vuoto && !usato) continue;
        r.at(-1)!.push({ t: w, f, url: x.url, l }); usato += l;
      }
    }
    return r;
  };
  const disegna = (r: Pezzo[], x: number, base: number, corpo: number, colore = NERO) => {
    for (const k of r) {
      p.drawText(k.t, { x, y: base, size: corpo, font: k.f, color: k.url ? BLU : colore });
      if (k.url && k.t.trim()) {
        const nota = d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, base - 3, x + k.l, base + corpo], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(encodeURI(decodeURI(k.url))) } }));
        const c = p.node.Annots(); if (c) c.push(nota); else p.node.set(PDFName.of('Annots'), d.context.obj([nota]));
      }
      x += k.l;
    }
  };
  const lunga = (r: Pezzo[]) => { let n = r.length; while (n && !r[n - 1].t.trim()) n--; return r.slice(0, n).reduce((s, k) => s + k.l, 0); };
  const scrivi = (v: Tratto[], o: { corpo?: number; x?: number; dopo?: number; f?: PDFFont; prima?: () => void }) => {
    const { corpo = 10.5, x = M, dopo = 7 } = o, alta = corpo * 1.45;
    righe(v, corpo, L - M - x, o.f).forEach((r, i) => { spazio(alta); y -= alta; if (!i) o.prima?.(); disegna(r, x, y + corpo * 0.35, corpo); });
    y -= dopo;
  };

  const blocchi = leggiBlocchi(testo);
  blocchi.forEach((b, i) => {
    switch (b.t) {
      case 'titolo': { const corpo = i === 0 && b.livello === 1 ? 20 : [16, 13, 11.5][b.livello - 1]; if (i) y -= 8; spazio(corpo * 1.5 + 44); scrivi(b.tratti, { corpo, f: B, dopo: i ? 5 : 12 }); break; }
      case 'testo': scrivi(b.tratti, {}); break;
      case 'voce': { const x = M + 16 + b.livello * 16, segno = b.numero === null ? (b.livello % 2 ? '–' : '•') : `${b.numero}.`; scrivi(b.tratti, { x, dopo: blocchi[i + 1]?.t === 'voce' ? 2 : 7, prima: () => p.drawText(segno, { x: x - (b.numero === null ? 11 : 5 + N.widthOfTextAtSize(segno, 10.5)), y: y + 3.7, size: 10.5, font: N, color: NERO }) }); break; }
      case 'codice': for (const r of b.righe) scrivi([{ t: r.trim() || ' ' }], { corpo: 9, x: M + 8 + Math.min(40, r.length - r.trimStart().length) * 4.5, dopo: 0 }); y -= 8; break;
      case 'linea': spazio(16); y -= 8; p.drawLine({ start: { x: M, y }, end: { x: L - M, y }, thickness: 0.7, color: LINEA }); y -= 8; break;
      case 'pagina': nuova(); break;
      case 'tabella': {
        const n = b.righe[0].length, corpo = n > 6 ? 8 : 9.5, alta = corpo * 1.4, q = 5;
        // Ogni colonna ha almeno la sua parola più lunga; il resto si divide secondo il testo.
        const minima = b.righe[0].map((_, j) => Math.max(...b.righe.map((r) => Math.max(0, ...pulito(nudo(r[j])).split(/\s+/).map((w) => B.widthOfTextAtSize(w, corpo))))) + 2 * q + 1), voluta = b.righe[0].map((_, j) => Math.max(...b.righe.map((r) => B.widthOfTextAtSize(pulito(nudo(r[j])), corpo))) + 2 * q + 1);
        const sm = minima.reduce((s, x) => s + x, 0), extra = voluta.map((v, j) => Math.max(0, Math.min(v, UTILE) - minima[j])), se = extra.reduce((s, x) => s + x, 0) || 1;
        const col = sm >= UTILE ? minima.map((x) => (x / sm) * UTILE) : minima.map((x, j) => x + (extra[j] / se) * Math.min(se, UTILE - sm)), resto = UTILE - col.reduce((s, x) => s + x, 0); if (resto > 0) col.forEach((c, j) => { col[j] = c + (resto * c) / (UTILE - resto); });
        const pronte = b.righe.map((r, k) => r.map((c, j) => righe(k ? c : c.map((x) => ({ ...x, b: true })), corpo, col[j] - 2 * q)));
        const riga = (r: Pezzo[][][], testa: boolean) => {
          const h = Math.max(...r.map((c) => c.length)) * alta + 2 * q - 2; let x = M;
          if (testa) p.drawRectangle({ x: M, y: y - h, width: UTILE, height: h, color: FONDO });
          r.forEach((c, j) => { c.forEach((t, k) => disegna(t, b.destra[j] ? x + col[j] - q - lunga(t) : x + q, y - q - alta * (k + 1) + corpo * 0.55, corpo)); x += col[j]; });
          y -= h; p.drawLine({ start: { x: M, y }, end: { x: L - M, y }, thickness: 0.5, color: LINEA }); return h;
        };
        const altezza = (r: Pezzo[][][]) => Math.max(...r.map((c) => c.length)) * alta + 2 * q - 2;
        spazio(altezza(pronte[0]) + (pronte[1] ? altezza(pronte[1]) : 0)); y -= 2; riga(pronte[0], true);
        for (const r of pronte.slice(1)) { if (y - altezza(r) < M) { nuova(); riga(pronte[0], true); } riga(r, false); }
        y -= 12;
      }
    }
  });
  const pagine = d.getPages();
  if (pagine.length > 1) pagine.forEach((x, i) => { const t = `${i + 1} / ${pagine.length}`; x.drawText(t, { x: L - M - N.widthOfTextAtSize(t, 8.5), y: 34, size: 8.5, font: N, color: GRIGIO }); });
  return d.save();
}
