import { sistemaTotali } from './totali';
import { strToU8, zipSync } from 'fflate';
import { TESTA, celle, inizioTabella, nudo, tratti, xml } from './testo';

export type Cella = { v?: number | string; f?: string; s: 'testo' | 'numero' | 'intero' | 'euro' | 'percento' | 'data'; b?: boolean; testa?: boolean };
export type Foglio = { nome: string; righe: (Cella | null)[][] };

const NOMI: Record<string, string> = { SOMMA: 'SUM', MEDIA: 'AVERAGE', SE: 'IF', 'CONTA.SE': 'COUNTIF', 'SOMMA.SE': 'SUMIF', 'CONTA.NUMERI': 'COUNT', CONTA: 'COUNT', 'CONTA.VALORI': 'COUNTA', ARROTONDA: 'ROUND', MINIMO: 'MIN', MASSIMO: 'MAX', PRODOTTO: 'PRODUCT', 'SE.ERRORE': 'IFERROR', 'CERCA.VERT': 'VLOOKUP', 'MATR.SOMMA.PRODOTTO': 'SUMPRODUCT', E: 'AND', O: 'OR', OGGI: 'TODAY', ASS: 'ABS', RADQ: 'SQRT', MEDIANA: 'MEDIAN' };
/** Dentro il file le formule stanno in inglese con le virgole; Excel le mostra poi nella lingua di chi apre. */
export function formula(t: string): string {
  // «0,22» e una virgola fuori dalle parentesi sono decimali all'italiana anche senza punti e virgola.
  t = t.replace(/(?<![\d,.])0,(?=\d)/g, '0.'); let fondo = 0; t = [...t].map((c, i) => { if (c === '(') fondo++; if (c === ')') fondo--; return c === ',' && !fondo && /\d/.test(t[i - 1] ?? '') && /\d/.test(t[i + 1] ?? '') ? '.' : c; }).join('');
  const pezzi = t.replace(/^=/, '').split(/("[^"]*")/), italiana = pezzi.some((p, i) => i % 2 === 0 && p.includes(';'));
  return pezzi.map((p, i) => (i % 2 ? p : (italiana ? p.replace(/(\d),(\d)/g, '$1.$2').replace(/;/g, ',') : p).replace(/([A-Z]+(?:\.[A-Z]+)*)(?=\s*\()/gi, (n) => NOMI[n.toUpperCase()] ?? n.toUpperCase()))).join('').trim();
}
/** Numeri all'italiana, valute, percentuali e date. Ciò che non è chiaro resta testo. */
export function cella(grezza: string): Cella | null {
  const b = /^\*\*[\s\S]+\*\*$/.test(grezza.trim()), t = nudo(tratti(grezza));
  if (!t) return null;
  if (t[0] === '=' && t.length > 1) return { f: formula(t), s: 'numero', b };
  const d = /^(\d{1,2})[/.-](\d{1,2})[/.-]((?:19|20)\d\d)$/.exec(t);
  if (d && +d[2] <= 12 && +d[1] <= 31) return { v: Math.round(Date.UTC(+d[3], +d[2] - 1, +d[1]) / 86_400_000) + 25_569, s: 'data', b };
  const n = /^([-+−]?)\s*(€)?\s*([-+−]?)(\d{1,3}(?:[. ]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(€|%|euro)?$/i.exec(t);
  // Zeri iniziali e numeri lunghi sono codici, telefoni o partite IVA: non si toccano.
  if (!n || /^0\d/.test(n[4]) || /^\d{12,}$/.test(n[4])) return { v: t, s: 'testo', b };
  const x = Number(/[. ]\d{3}(?=[. ,]|$)/.test(n[4]) && !/^\d+\.\d+$/.test(n[4].replace(/^\d{1,3}\.\d{3}$/, '')) ? n[4].replace(/[. ]/g, '').replace(',', '.') : n[4].replace(',', '.')) * (/[-−]/.test(n[1] + n[3]) ? -1 : 1);
  if (n[5] === '%') return { v: x / 100, s: 'percento', b };
  return { v: x, s: n[2] || n[5] ? 'euro' : Number.isInteger(x) ? 'intero' : 'numero', b };
}

export function leggiFogli(testo: string): Foglio[] {
  const righe = sistemaTotali(testo).replace(/\r\n/g, '\n').split('\n'), fogli: Foglio[] = [];
  let f: Foglio | null = null;
  const su = (nome = 'Foglio 1') => { f = { nome, righe: [] }; fogli.push(f); return f; };
  for (let i = 0; i < righe.length; i++) {
    const r = righe[i], t = /^\s*#{1,6}\s+(.*)$/.exec(r);
    if (!r.trim() || /^\s*```/.test(r)) continue;
    if (t) { su(nudo(tratti(t[1]))); continue; }
    const g = f ?? su();
    if (g.righe.length && (inizioTabella(righe, i) || !r.includes('|'))) g.righe.push([]);
    if (inizioTabella(righe, i)) {
      const larga = celle(r).length;
      // Le formule contano le righe del foglio: la prima tabella deve cominciare dalla riga 1.
      g.righe.push(celle(r).map((c) => ({ v: nudo(tratti(c)), s: 'testo', b: true, testa: true }))); i++;
      while (righe[i + 1]?.includes('|')) g.righe.push(celle(righe[++i]).slice(0, larga).map(cella));
    } else g.righe.push(r.includes('|') ? celle(r).map(cella) : [cella(r.replace(/^\s*[-*•]\s+/, ''))]);
  }
  const usati = new Set<string>();
  return (fogli.filter((x) => x.righe.length).length ? fogli.filter((x) => x.righe.length) : [{ nome: 'Foglio 1', righe: [] }]).map((x) => {
    const base = x.nome.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'|'$/g, '').slice(0, 28) || 'Foglio'; let nome = base;
    for (let k = 2; usati.has(nome.toLowerCase()); k++) nome = `${base} ${k}`;
    usati.add(nome.toLowerCase()); return { ...x, nome };
  });
}

const colonna = (j: number): string => (j < 26 ? '' : colonna(Math.floor(j / 26) - 1)) + String.fromCharCode(65 + (j % 26));
const indice = (c: string) => [...c.toUpperCase()].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1;
type V = number | string | boolean | null;

/**
 * Calcola le formule comuni, così il risultato si vede anche nelle anteprime (l'iPhone non ricalcola).
 * Undefined = non la sa calcolare: ci pensa Excel all'apertura.
 */
export function calcolaFormula(fogli: Foglio[], qui: number, f: string, visti = new Set<string>()): V | undefined {
  const p = f.match(/"[^"]*"|'[^']+'!|[A-Za-zÀ-ÿ_][\wÀ-ÿ]*!|\$?[A-Za-z]{1,3}\$?\d+(?![\w(])|\d+\.?\d*(?:[eE][+-]?\d+)?|[A-Za-z][\w.]*|<>|<=|>=|[-+*/^&=<>%(),:]|\S/g) ?? []; let i = 0;
  class No extends Error {}
  const leggiCella = (s: number, rif: string): V => {
    const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(rif); if (!m || !fogli[s]) throw new No();
    const c = fogli[s].righe[+m[2] - 1]?.[indice(m[1])]; if (!c) return null; if (!c.f) return c.v ?? null;
    const k = `${s}!${m[1].toUpperCase()}${m[2]}`; if (visti.has(k) || visti.size > 200) throw new No();
    const v = calcolaFormula(fogli, s, c.f, new Set(visti).add(k)); if (v === undefined) throw new No(); return v;
  };
  const n = (v: V | V[]): number => { if (Array.isArray(v)) throw new No(); if (v === null) return 0; if (typeof v === 'string') throw new No(); return Number(v); };
  const uno = (v: V | V[]): V => { if (Array.isArray(v)) throw new No(); return v; };
  const espr = (): V | V[] => { let a = concat(); while (['=', '<>', '<', '>', '<=', '>='].includes(p[i])) { const o = p[i++], x = uno(a) ?? 0, y = uno(concat()) ?? 0; a = o === '=' ? x === y : o === '<>' ? x !== y : o === '<' ? x < y : o === '>' ? x > y : o === '<=' ? x <= y : x >= y; } return a; };
  const concat = (): V | V[] => { let a = somma(); while (p[i] === '&') { i++; a = `${uno(a) ?? ''}${uno(somma()) ?? ''}`; } return a; };
  const somma = (): V | V[] => { let a = prod(); while (p[i] === '+' || p[i] === '-') { const o = p[i++], b = n(prod()); a = o === '+' ? n(a) + b : n(a) - b; } return a; };
  const prod = (): V | V[] => { let a = pot(); while (p[i] === '*' || p[i] === '/') { const o = p[i++], b = n(pot()); if (o === '/' && b === 0) throw new No(); a = o === '*' ? n(a) * b : n(a) / b; } return a; };
  const pot = (): V | V[] => { let a = segno(); while (p[i] === '^') { i++; a = n(a) ** n(segno()); } return a; };
  const segno = (): V | V[] => { if (p[i] === '-') { i++; return -n(segno()); } if (p[i] === '+') { i++; return segno(); } let a = atomo(); while (p[i] === '%') { i++; a = n(a) / 100; } return a; };
  const atomo = (): V | V[] => {
    const x = p[i++]; if (x === undefined) throw new No();
    if (x === '(') { const v = espr(); if (p[i++] !== ')') throw new No(); return v; }
    if (x[0] === '"') return x.slice(1, -1); if (/^\d/.test(x)) return Number(x); if (/^(TRUE|VERO)$/i.test(x)) return true; if (/^(FALSE|FALSO)$/i.test(x)) return false;
    if (/!$/.test(x) || /^\$?[A-Za-z]{1,3}\$?\d+$/.test(x)) {
      const s = x.endsWith('!') ? fogli.findIndex((q) => q.nome.toLowerCase() === x.slice(0, -1).replace(/^'|'$/g, '').toLowerCase()) : qui, a = x.endsWith('!') ? p[i++] : x;
      if (p[i] !== ':') return leggiCella(s, a);
      i++; const b = p[i++], [m, q] = [a, b].map((y) => /^\$?([A-Za-z]+)\$?(\d+)$/.exec(y ?? '')); if (!m || !q) throw new No();
      const v: V[] = []; if (+q[2] - +m[2] > 5_000) throw new No();
      for (let r = +m[2]; r <= +q[2]; r++) for (let c = indice(m[1]); c <= indice(q[1]); c++) v.push(leggiCella(s, colonna(c) + r)); return v;
    }
    if (p[i] !== '(') throw new No(); i++;
    const a: (V | V[])[] = []; while (p[i] !== ')') { a.push(espr()); if (p[i] === ',') i++; else if (p[i] !== ')') throw new No(); } i++;
    const num = a.flat().filter((v): v is number => typeof v === 'number'), F = x.toUpperCase();
    switch (F) {
      case 'SUM': return num.reduce((q, w) => q + w, 0); case 'AVERAGE': if (!num.length) throw new No(); return num.reduce((q, w) => q + w, 0) / num.length;
      case 'MIN': return num.length ? Math.min(...num) : 0; case 'MAX': return num.length ? Math.max(...num) : 0; case 'COUNT': return num.length; case 'COUNTA': return a.flat().filter((v) => v !== null).length; case 'PRODUCT': return num.reduce((q, w) => q * w, 1);
      case 'ROUND': { const k = 10 ** n(a[1] ?? 0), v = n(a[0]); return (Math.sign(v) * Math.round(Math.abs(v) * k + 1e-9)) / k; } case 'ABS': return Math.abs(n(a[0])); case 'SQRT': return Math.sqrt(n(a[0]));
      case 'IF': return uno(uno(a[0]) ? a[1] : a[2] ?? false); case 'AND': return a.flat().every(Boolean); case 'OR': return a.flat().some(Boolean);
      case 'SUMPRODUCT': { const l = a as V[][]; if (!l.every(Array.isArray)) throw new No(); return l[0].reduce<number>((q, _, k) => q + l.reduce((w, c) => w * (typeof c[k] === 'number' ? (c[k] as number) : 0), 1), 0); }
    }
    throw new No();
  };
  try { const v = espr(); if (i < p.length || Array.isArray(v) || (typeof v === 'number' && !Number.isFinite(v))) return undefined; return v ?? 0; } catch (x) { if (x instanceof No) return undefined; throw x; }
}

const STILI = ['testo', 'numero', 'intero', 'euro', 'percento', 'data'] as const;
export function excel(testo: string, titolo: string): Uint8Array {
  const fogli = leggiFogli(testo.trimStart().startsWith('#') ? testo : `# ${titolo}\n${testo}`);
  // Una formula prende il formato della colonna: il totale di importi in euro resta in euro.
  const formato = (g: Foglio, i: number, j: number, c: Cella): Cella['s'] => {
    if (!c.f) return c.s;
    for (const k of [...Array(i).keys()].reverse().concat([...Array(Math.max(0, g.righe.length - i - 1)).keys()].map((x) => i + 1 + x))) { const v = g.righe[k][j]; if (v?.testa) { if (/€|euro|prezz|import|totale|cost|spes|imponibil|iva/i.test(String(v.v)) && !/%/.test(String(v.v))) return 'euro'; if (/%|percent/i.test(String(v.v))) return 'percento'; break; } if (v && !v.f && v.s !== 'testo') return v.s; }
    const euro = [...c.f.matchAll(/\$?([A-Z]{1,3})\$?(\d+)/g)].some((m) => g.righe[+m[2] - 1]?.[indice(m[1])]?.s === 'euro'); return euro ? 'euro' : 'numero';
  };
  const S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
  const pagine = fogli.map((g, s) => {
    const larghe: number[] = [];
    const righe = g.righe.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => {
      if (!c) return '';
      const f = formato(g, i, j, c), v = c.f ? calcolaFormula(fogli, s, c.f, new Set([`${s}!${colonna(j)}${i + 1}`])) : c.v, st = c.testa ? 12 : STILI.indexOf(typeof v === 'string' || typeof v === 'boolean' ? 'testo' : f) + (c.b ? 6 : 0), dove = `r="${colonna(j)}${i + 1}" s="${st}"`;
      if (g.righe[i].length > 1) larghe[j] = Math.max(larghe[j] ?? 0, Math.min(48, typeof v === 'number' ? v.toFixed(2).length + 5 : String(v ?? '').length + 2));
      if (c.f) return `<c ${dove}${typeof v === 'string' ? ' t="str"' : typeof v === 'boolean' ? ' t="b"' : ''}><f>${xml(c.f)}</f>${v === undefined ? '' : `<v>${typeof v === 'boolean' ? Number(v) : xml(String(v))}</v>`}</c>`;
      return typeof v === 'number' ? `<c ${dove}><v>${v}</v></c>` : `<c ${dove} t="inlineStr"><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`;
    }).join('')}</row>`).join('');
    const col = Array.from({ length: Math.max(1, larghe.length) }, (_, j) => `<col min="${j + 1}" max="${j + 1}" width="${Math.max(9, larghe[j] ?? 12)}" customWidth="1"/>`).join('');
    const ferma = g.righe[0]?.some((c) => c?.testa);
    return `<worksheet xmlns="${S}"><sheetViews><sheetView workbookViewId="0"${s ? '' : ' tabSelected="1"'}>${ferma ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews><cols>${col}</cols><sheetData>${righe}</sheetData><pageSetup paperSize="9" orientation="${larghe.length > 6 ? 'landscape' : 'portrait'}"/></worksheet>`;
  });
  const formati = [0, 4, 3, 164, 10, 14], xf = (n: number, font: number, fill = 0, extra = '') => `<xf numFmtId="${n}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"${extra ? ' applyAlignment="1"' : ''}>${extra}</xf>`, avvolgi = '<alignment vertical="top" wrapText="1"/>';
  return zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml': `<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${pagine.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${PKG}/relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${S}" xmlns:r="${REL}"><sheets>${fogli.map((g, i) => `<sheet name="${xml(g.nome)}" sheetId="${i + 1}" r:id="f${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PKG}/relationships">${pagine.map((_, i) => `<Relationship Id="f${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="s" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${S}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEDF1"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="13">${[0, 1].map((b) => formati.map((n, i) => xf(n, b, 0, i ? '' : avvolgi)).join('')).join('')}${xf(0, 1, 2, avvolgi)}</cellXfs></styleSheet>`,
    ...Object.fromEntries(pagine.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, x])),
  }).map(([k, v]) => [k, strToU8(TESTA + v)])));
}
