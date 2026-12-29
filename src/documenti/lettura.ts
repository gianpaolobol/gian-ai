import { strFromU8, unzipSync } from 'fflate';

const MAX = 8000;
const vuoto = 'Non ho trovato testo leggibile. Per una scansione serve il riconoscimento del testo.';
function estratto() {
  let testo = '', parziale = false;
  return {
    aggiungi(riga: string) {
      if (testo.length + riga.length + 1 > MAX) parziale = true;
      if (testo.length < MAX) testo += (riga + '\n').slice(0, MAX - testo.length);
      return !parziale;
    },
    fine(incompleto = false) {
      if (!testo.trim()) throw new Error(vuoto);
      return ((parziale || incompleto ? '[Estratto parziale. Alcune parti non sono state lette.]\n' : '') + testo.trim()).slice(0, MAX);
    },
  };
}

const tutti = (n: Document | Element, tag: string) => Array.from(n.getElementsByTagNameNS('*', tag));
const contenuto = (n: Element) => tutti(n, 't').map(t => t.textContent ?? '').join('').trim();
export function office(dati: Uint8Array, word: boolean): string {
  let peso = 0, numero = 0;
  const file = unzipSync(dati, { filter(x) {
    if (!/^(word\/document|xl\/(workbook|sharedStrings|worksheets\/[\w-]+))\.xml$|^xl\/_rels\/workbook\.xml\.rels$/.test(x.name)) return false;
    if (++numero > 70 || (peso += x.originalSize) > 12_000_000) throw new Error('Il documento contiene troppi dati da leggere.');
    return true;
  } });
  function xml(nome: string) {
    if (!file[nome]) throw new Error('Documento incompleto o formato non riconosciuto.');
    const sorgente = strFromU8(file[nome]);
    if (/<!DOCTYPE/i.test(sorgente)) throw new Error('Formato XML non supportato.');
    const doc = new DOMParser().parseFromString(sorgente, 'application/xml');
    if (tutti(doc, 'parsererror').length) throw new Error('Il documento contiene XML non valido.');
    return doc;
  }
  const out = estratto();
  let omesso = false;
  const nascosto = (n: Element) => ['1', 'true'].includes(n.getAttribute('hidden') ?? '');
  if (word) {
    let n = 0;
    for (const p of tutti(xml('word/document.xml'), 'p')) {
      const t = tutti(p, 'r').filter(r => {
        if (['vanish', 'webHidden', 'specVanish'].some(tag => tutti(r, tag).length)) { omesso = true; return false; }
        return true;
      }).map(contenuto).join(' ').trim(); n++;
      if (t && !out.aggiungi('[Paragrafo ' + n + '] ' + t)) break;
    }
  } else {
    const rel = new Map(tutti(xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const shared = 'xl/sharedStrings.xml';
    const stringhe = file[shared] ? tutti(xml(shared), 'si').map(contenuto) : [];
    for (const foglio of tutti(xml('xl/workbook.xml'), 'sheet')) {
      if (['hidden', 'veryHidden'].includes(foglio.getAttribute('state') ?? '')) { omesso = true; continue; }
      const path = rel.get(foglio.getAttribute('r:id'));
      if (!path || !/^(?:\/xl\/)?worksheets\/[\w-]+\.xml$/.test(path)) continue;
      const pagina = xml(path.startsWith('/') ? path.slice(1) : 'xl/' + path);
      const nascoste = tutti(pagina, 'col').filter(nascosto).map(x => [Number(x.getAttribute('min')), Number(x.getAttribute('max'))]);
      for (const riga of tutti(pagina, 'row')) {
        if (nascosto(riga)) { omesso = true; continue; }
        for (const c of tutti(riga, 'c')) {
          const lettere = /^([A-Z]+)\d+$/.exec(c.getAttribute('r') ?? '')?.[1];
          const col = [...(lettere ?? '')].reduce((n, l) => 26 * n + l.charCodeAt(0) - 64, 0);
          if (!col || nascosto(c) || nascoste.some(([a,b]) => a <= col && col <= b)) { omesso = true; continue; }
          const tipo = c.getAttribute('t'), v = tutti(c, 'v')[0]?.textContent ?? '', f = tutti(c, 'f')[0]?.textContent;
          const valore = tipo === 's' ? stringhe[Number(v)] : tipo === 'inlineStr' ? contenuto(c) : v;
          if (!valore && !f) continue;
          const fonte = '[' + foglio.getAttribute('name') + '!' + c.getAttribute('r') + '] ';
          if (!out.aggiungi(fonte + (valore ?? '') + (f ? ' (formula salvata =' + f + ')' : ''))) return out.fine();
        }
      }
    }
  }
  return out.fine(omesso);
}

type Lettore = typeof import('pdfjs-dist');
let pronto: Promise<Lettore> | undefined;
function carica(): Promise<Lettore> {
  return pronto ??= new Promise<Lettore>((ok, no) => {
    const s = document.createElement('script');
    s.type = 'module'; s.src = '/lettore-pdf/pdf.mjs';
    s.onload = () => {
      const lib = (globalThis as unknown as { pdfjsLib: Lettore }).pdfjsLib;
      if (!lib) { no(new Error('Lettore PDF non disponibile.')); return; }
      lib.GlobalWorkerOptions.workerSrc = '/lettore-pdf/pdf.worker.mjs';
      ok(lib);
    };
    s.onerror = () => no(new Error('Non riesco a caricare il lettore PDF.'));
    document.head.appendChild(s);
  }).catch(e => { pronto = undefined; throw e; });
}

export async function leggiPdf(dati: Uint8Array, lettore?: Lettore) {
  const lavoro = (lettore ?? await carica()).getDocument({ data: dati, isEvalSupported: false, useSystemFonts: true });
  const out = estratto();
  try {
    const doc = await lavoro.promise;
    let mancanti = false;
    for (let i = 1; i <= Math.min(40, doc.numPages); i++) {
      const pagina = await doc.getPage(i);
      const testo = (await pagina.getTextContent()).items.map(x => 'str' in x ? x.str : '').join(' ').trim();
      pagina.cleanup();
      if (!testo) { mancanti = true; continue; }
      if (!out.aggiungi('[Pagina ' + i + '] ' + testo)) break;
    }
    return out.fine(mancanti || doc.numPages > 40);
  } finally { await lavoro.destroy(); }
}
