/**
 * Lettore del linguaggio dei solidi: il sottoinsieme di OpenSCAD che serve per modelli stampabili, riscritto da noi.
 * Legge testo e costruisce solidi. Non esegue mai codice: ciò che non conosce è un errore con il numero di riga.
 */
export class ErroreSolido extends Error {
  readonly noto = true;
  constructor(messaggio: string, readonly riga?: number) { super(riga ? `Riga ${riga}: ${messaggio}` : messaggio); }
}
export type Valore = number | boolean | string | undefined | Valore[] | Intervallo;
export class Intervallo { constructor(readonly da: number, readonly passo: number, readonly a: number) {} }

export type Espressione = { t: string; riga: number; v?: Valore; n?: string; a?: Espressione; b?: Espressione; c?: Espressione; voci?: Espressione[]; argomenti?: Argomento[] };
type Argomento = { nome?: string; e: Espressione };
type Parametro = { nome: string; e?: Espressione };
export type Istruzione =
  | { t: 'assegna'; nome: string; e: Espressione; riga: number }
  | { t: 'modulo'; nome: string; parametri: Parametro[]; corpo: Istruzione; riga: number }
  | { t: 'funzione'; nome: string; parametri: Parametro[]; e: Espressione; riga: number }
  | { t: 'blocco'; corpo: Istruzione[]; riga: number }
  | { t: 'se'; e: Espressione; si: Istruzione; no?: Istruzione; riga: number }
  | { t: 'chiama'; nome: string; argomenti: Argomento[]; figli?: Istruzione; segno: string; riga: number };

type Pezzo = { t: 'n' | 's' | 'id' | 'op' | 'fine'; v: string; riga: number };
function spezza(testo: string): Pezzo[] {
  const r = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|"((?:[^"\\]|\\.)*)"|(\$?[A-Za-z_]\w*)|(&&|\|\||[<>=!]=|[-+*/%^<>=!?:;,.(){}[\]#])/y;
  const p: Pezzo[] = []; let riga = 1;
  while (r.lastIndex < testo.length) {
    const i = r.lastIndex, m = r.exec(testo);
    if (!m) throw new ErroreSolido(`simbolo non valido «${testo[i]}»`, riga);
    if (m[1] !== undefined) p.push({ t: 'n', v: m[1], riga });
    else if (m[2] !== undefined) p.push({ t: 's', v: m[2].replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c)), riga });
    else if (m[3] !== undefined) p.push({ t: 'id', v: m[3], riga });
    else if (m[4] !== undefined) p.push({ t: 'op', v: m[4], riga });
    riga += m[0].split('\n').length - 1;
  }
  p.push({ t: 'fine', v: '', riga });
  return p;
}

export function leggi(testo: string): Istruzione[] {
  const p = spezza(testo); let i = 0;
  const vede = (v: string, t = 'op') => p[i].t === t && p[i].v === v;
  const prende = (v: string, t = 'op') => (vede(v, t) ? (i++, true) : false);
  const vuole = (v: string) => { if (!prende(v)) throw new ErroreSolido(`manca «${v}» prima di «${p[i].v || 'fine'}»`, p[i].riga); };
  const nome = () => { if (p[i].t !== 'id') throw new ErroreSolido(`qui serve un nome, non «${p[i].v || 'fine'}»`, p[i].riga); return p[i++].v; };

  const LIVELLI = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];
  const espressione = (): Espressione => {
    const a = binaria(0), riga = p[i].riga;
    if (!prende('?')) return a;
    const b = espressione(); vuole(':');
    return { t: '?', riga, a, b, c: espressione() };
  };
  const binaria = (l: number): Espressione => {
    if (l === LIVELLI.length) return unaria();
    let a = binaria(l + 1);
    while (p[i].t === 'op' && LIVELLI[l].includes(p[i].v)) { const { v: n, riga } = p[i++]; a = { t: 'bin', n, riga, a, b: binaria(l + 1) }; }
    return a;
  };
  const unaria = (): Espressione => {
    const riga = p[i].riga;
    for (const n of ['-', '+', '!']) if (prende(n)) return { t: 'uno', n, riga, a: unaria() };
    const a = suffisso();
    return prende('^') ? { t: 'bin', n: '^', riga, a, b: unaria() } : a;
  };
  const suffisso = (): Espressione => {
    let a = base();
    for (;;) {
      const riga = p[i].riga;
      if (prende('[')) { const b = espressione(); vuole(']'); a = { t: 'indice', riga, a, b }; }
      else if (prende('.')) { const n = nome(), k = 'xyz'.indexOf(n); if (n.length !== 1 || k < 0) throw new ErroreSolido(`«.${n}» non esiste`, riga); a = { t: 'indice', riga, a, b: { t: 'v', riga, v: k } }; }
      else return a;
    }
  };
  const argomenti = (): Argomento[] => {
    const v: Argomento[] = []; vuole('(');
    while (!prende(')')) {
      if (p[i].t === 'id' && p[i + 1].v === '=' && p[i + 1].t === 'op') { const n = nome(); i++; v.push({ nome: n, e: espressione() }); } else v.push({ e: espressione() });
      if (!vede(')')) vuole(',');
    }
    return v;
  };
  /** Voce di un elenco: può essere un ciclo, una condizione o variabili di appoggio. */
  const voce = (): Espressione => {
    const riga = p[i].riga;
    if (prende('for', 'id')) { const a = argomenti(); return { t: 'per', riga, argomenti: a, a: voce() }; }
    if (prende('let', 'id')) { const a = argomenti(); return { t: 'sia', riga, argomenti: a, a: voce() }; }
    if (prende('each', 'id')) return { t: 'each', riga, a: voce() };
    if (prende('if', 'id')) { vuole('('); const a = espressione(); vuole(')'); const b = voce(); return { t: 'se', riga, a, b, c: prende('else', 'id') ? voce() : undefined }; }
    if (vede('(') && ['for', 'if', 'let', 'each'].includes(p[i + 1].v)) { i++; const v = voce(); vuole(')'); return v; }
    return espressione();
  };
  const base = (): Espressione => {
    const x = p[i], riga = x.riga;
    if (x.t === 'n') { i++; return { t: 'v', riga, v: Number(x.v) }; }
    if (x.t === 's') { i++; return { t: 'v', riga, v: x.v }; }
    if (prende('(')) { const e = espressione(); vuole(')'); return e; }
    if (prende('[')) {
      if (prende(']')) return { t: 'elenco', riga, voci: [] };
      const a = voce();
      if (prende(':')) { const b = espressione(); const c = prende(':') ? espressione() : undefined; vuole(']'); return { t: 'intervallo', riga, a, b, c }; }
      const voci = [a];
      while (!prende(']')) { vuole(','); if (prende(']')) break; voci.push(voce()); }
      return { t: 'elenco', riga, voci };
    }
    if (x.t !== 'id') throw new ErroreSolido(`espressione incompleta vicino a «${x.v || 'fine'}»`, riga);
    i++;
    if (x.v === 'true' || x.v === 'false') return { t: 'v', riga, v: x.v === 'true' };
    if (x.v === 'undef') return { t: 'v', riga, v: undefined };
    if (x.v === 'let' && vede('(')) { const a = argomenti(); return { t: 'sia', riga, argomenti: a, a: espressione() }; }
    if (vede('(')) return { t: 'chiama', n: x.v, riga, argomenti: argomenti() };
    return { t: 'nome', n: x.v, riga };
  };
  const parametri = (): Parametro[] => {
    const v: Parametro[] = []; vuole('(');
    while (!prende(')')) { const n = nome(); v.push({ nome: n, e: prende('=') ? espressione() : undefined }); if (!vede(')')) vuole(','); }
    return v;
  };
  /** Molte AI scrivono `let(a=1, b=2);` in cima per dichiarare le misure: si accetta come elenco di assegnazioni. */
  const inAttesa: Istruzione[] = [];
  const istruzione = (): Istruzione | null => {
    const riga = p[i].riga;
    if (prende(';')) return null;
    if (prende('{')) { const corpo: Istruzione[] = []; while (!prende('}')) { if (p[i].t === 'fine') throw new ErroreSolido('manca «}»: il modello è incompleto', riga); const s = istruzione(); corpo.push(...inAttesa.splice(0)); if (s) corpo.push(s); } return { t: 'blocco', corpo, riga }; }
    let segno = '';
    while (p[i].t === 'op' && '#%*!'.includes(p[i].v)) segno += p[i++].v;
    const vuoto: Istruzione = { t: 'blocco', corpo: [], riga };
    if (prende('module', 'id')) { const n = nome(); return { t: 'modulo', nome: n, parametri: parametri(), corpo: istruzione() ?? vuoto, riga }; }
    if (prende('function', 'id')) { const n = nome(), a = parametri(); vuole('='); const e = espressione(); vuole(';'); return { t: 'funzione', nome: n, parametri: a, e, riga }; }
    if (vede('use', 'id') || vede('include', 'id') || vede('import', 'id')) throw new ErroreSolido('file e librerie esterne non si possono usare', riga);
    if (prende('if', 'id')) { vuole('('); const e = espressione(); vuole(')'); const si = istruzione() ?? vuoto; return { t: 'se', e, si, no: prende('else', 'id') ? istruzione() ?? vuoto : undefined, riga }; }
    const n = nome();
    if (prende('=')) { const e = espressione(); vuole(';'); return { t: 'assegna', nome: n, e, riga }; }
    const a = argomenti();
    if (n === 'let' && prende(';')) { for (const x of a) if (x.nome) inAttesa.push({ t: 'assegna', nome: x.nome, e: x.e, riga }); return null; }
    return { t: 'chiama', nome: n, argomenti: a, figli: prende(';') ? undefined : istruzione() ?? undefined, segno, riga };
  };
  const tutto: Istruzione[] = [];
  while (p[i].t !== 'fine') { const s = istruzione(); tutto.push(...inAttesa.splice(0)); if (s) tutto.push(s); }
  return tutto;
}
