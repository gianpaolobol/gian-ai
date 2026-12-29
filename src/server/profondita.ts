import type { Fonte } from './ricerca';

/**
 * Ricerca più profonda senza una richiesta in più nel caso normale: con i risultati arriva il testo intero delle pagine, e qui si sceglie cosa leggere.
 * 1. le pagine si ordinano per quanto rispondono alla domanda; 2. delle prime tre si leggono i brani giusti, delle altre solo l'anteprima;
 * 3. se nessuna risponde davvero si cerca una seconda volta con parole diverse. Nessuna AI in mezzo: solo parole dell'utente.
 */
export const A_FONDO = 3, TESTO_RISULTATI = 8_000, PER_PAGINA = 1_900, ANTEPRIMA = 320;
const VUOTE = new Set(('a ad al allo alla ai agli alle di del dello della dei degli delle da dal dallo dalla dai dagli dalle in nel nello nella nei negli nelle su sul sullo sulla sui sugli sulle con per tra fra il lo la i gli le un uno una e o ed ma se che chi cosa come dove quando quanto quanti quante quanta quale quali perché perche è sono era sta stato stata ha hanno ho ci si mi ti vi ne non più piu anche ancora adesso ora mio mia miei mie tuo tua questo questa questi queste quello quella quel ' +
  'cerca cercare cercami cerchi trova trovami trovare dimmi sapere vorrei voglio puoi potresti web internet online rete google sito informazioni notizie favore grazie approfondisci approfondita approfondito fondo dettaglio ricerca mostrami spiegami parlami').split(' '));
const pulisci = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const PIATTE = new Set([...VUOTE].map(pulisci));
const parole = (t: string) => t.replace(/https?:\/\/\S+/gi, ' ').replace(/['’]/g, ' ').match(/[\p{L}\p{N}]+/gu)?.filter((p) => (p.length > 1 || /\d/.test(p)) && !PIATTE.has(pulisci(p))) ?? [];
/** «orari» e «orario», «inaugurato» e «inaugurazione»: bastano le prime lettere. I numeri restano interi. */
const radice = (p: string) => { const x = pulisci(p); return /\d/.test(x) ? x : x.slice(0, 5); };
const radici = (t: string) => new Set(parole(t).map(radice));
/** Quante parole della domanda ci sono, da 0 a 1. */
export function copre(testo: string, domanda: string): number {
  const d = radici(domanda); if (!d.size) return 1;
  const t = radici(testo); let n = 0; for (const x of d) if (t.has(x)) n++;
  return n / d.size;
}

/** La stessa domanda in poche parole: i motori trovano pagine diverse. Null se non cambierebbe nulla. */
export function riformula(domanda: string): string | null {
  // «Documenti pubblici ma non il fascicolo»: senza il «non» si cercherebbe proprio ciò che è escluso.
  if (/(?<!\p{L})(non|né|senza|tranne|eccetto|salvo|esclus[oaie]|escludi|mai|niente|nessun[oa]?|solo|soltanto)(?!\p{L})/iu.test(domanda)) return null;
  const p = [...new Set(parole(domanda))].slice(0, 8), nuova = p.join(' ');
  return p.length < 2 || pulisci(nuova) === pulisci(domanda).replace(/[^\p{L}\p{N} ]/gu, '').trim() ? null : nuova;
}

/** I pezzi della pagina che parlano della domanda, nell'ordine in cui stanno nella pagina. */
export function brani(pagina: string, domanda: string, spazio: number): string {
  const testo = pagina.slice(0, 200_000).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (testo.length <= spazio) return testo;
  const pezzi: string[] = [];
  for (const riga of testo.split(/\n+/)) for (let r = riga.trim(); r; ) {
    let fine = r.length <= 500 ? r.length : r.lastIndexOf('. ', 500) + 1; if (fine < 120) fine = Math.min(500, r.length);
    const pezzo = r.slice(0, fine).trim(), ultimo = pezzi.at(-1); r = r.slice(fine).trim();
    if (ultimo !== undefined && ultimo.length + pezzo.length < 400) pezzi[pezzi.length - 1] = `${ultimo}\n${pezzo}`; else if (pezzo) pezzi.push(pezzo);
  }
  const d = [...radici(domanda)], dentro = pezzi.map(radici);
  // Una parola che sta ovunque nella pagina non aiuta a scegliere.
  const peso = new Map(d.map((x) => [x, Math.log(1 + pezzi.length / (1 + dentro.filter((s) => s.has(x)).length))]));
  const voti = pezzi.map((p, i) => ({ i, p, v: d.reduce((n, x) => n + (dentro[i].has(x) ? peso.get(x)! : 0), 0) }));
  if (!voti.some((x) => x.v > 0)) return testo.slice(0, spazio);
  const scelti: typeof voti = []; let usato = 0;
  for (const x of [...voti].sort((a, b) => b.v - a.v || a.i - b.i)) { if (x.v <= 0) break; if (usato + x.p.length + 3 > spazio) continue; scelti.push(x); usato += x.p.length + 3; }
  return scelti.length ? scelti.sort((a, b) => a.i - b.i).map((x, k, t) => (k && x.i !== t[k - 1].i + 1 ? `… ${x.p}` : x.p)).join('\n') : testo.slice(0, spazio);
}

/** Un risultato com'è arrivato: `intera` è il testo della pagina, se il motore l'ha dato. */
export type Trovata = Fonte & { intera: string; punti: number };
const indirizzo = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[#?].*$/, '').replace(/\/$/, '').toLowerCase();
const quanto = (f: Trovata, domanda: string) => 0.6 * copre(`${f.titolo} ${f.testo} ${f.intera.slice(0, 60_000)}`, domanda) + 0.25 * copre(`${f.titolo} ${f.testo}`, domanda) + 0.15 * Math.min(1, Math.max(0, f.punti));

/** Le più pertinenti per prime, lette a fondo; le altre in anteprima. In tutto resta ciò che le AI gratuite riescono a leggere. */
export function scegli(trovate: Trovata[], domanda: string, quante = 10): Fonte[] {
  const viste = new Set<string>(), uniche = trovate.filter((f) => { const k = indirizzo(f.url); return viste.has(k) ? false : (viste.add(k), true); });
  const inOrdine = uniche.map((f) => ({ f, q: quanto(f, domanda) })).sort((a, b) => b.q - a.q).slice(0, quante);
  let resta = TESTO_RISULTATI;
  return inOrdine.flatMap(({ f }, i) => {
    // Un'anteprima più lunga della pagina letta vuol dire che la pagina era vuota o chiusa.
    const testo = i < A_FONDO && f.intera.length > f.testo.length ? brani(f.intera, domanda, PER_PAGINA) : f.testo.slice(0, i < A_FONDO ? 1_200 : ANTEPRIMA), dato = testo.slice(0, resta);
    resta -= dato.length;
    return dato ? [{ titolo: f.titolo, url: f.url, testo: dato }] : [];
  });
}
/** Nessuna pagina contiene almeno due terzi delle parole della domanda: vale la pena riprovare con parole diverse. */
export const debole = (trovate: Trovata[], domanda: string) => !trovate.some((f) => copre(`${f.titolo} ${f.testo} ${f.intera.slice(0, 60_000)}`, domanda) >= 0.66);
/** Chiede un lavoro a fondo: qui parte prima il motore che restituisce le pagine intere. */
export const VUOLE_FONDO = /\b(approfondi\w*|a fondo|nel dettaglio|in dettaglio|dettagliat[oaie]|ricerca (completa|accurata)|confront[aoi]\w*|analizza|quali sono (tutt[ie]|le differenze)|differenz[ae] (tra|fra)|pro e contro)\b/i;
