import { sistemaTotali } from '../documenti/totali';
// [Codex] Istruzioni fisse, senza riportare in un messaggio di sistema dati della conversazione.
export function indicazioni(q: string) {
  if (/\b(?:falloide\w*|avvelenament\w*|intossicazione da funghi)\b/i.test(q)) return 'In caso di sospetta ingestione tossica raccomanda subito Centro Antiveleni o 112, senza attendere i sintomi. Distingui latenza e durata.';
  if (/\b(?:figli[oa]|bambin[oa]|neonato)\b/i.test(q) && /\b(?:febbre|3[89]|4[01])\b/i.test(q)) return 'Per febbre pediatrica indica quando contattare il pediatra e i segnali di emergenza per il 112. Evita diagnosi e dosi di farmaci.';
  if (/\b(?:mail|email|lettera)\b/i.test(q)) return 'Redigi un testo breve e pronto da inviare. Verifica genere e concordanze. Non inventare nomi o insegne, usa [Firma] se manca il mittente.';
  if (/\b(?:PLA|PETG|stampa\w* (?:in )?3D)\b/i.test(q)) return 'Per stime di stampa dai un intervallo con ipotesi e verifica nello slicer. Più pareti di solito richiedono più tempo, valuta la modalità vaso se adatta. Distingui resistenza al calore e ai raggi UV, evita garanzie assolute e considera carico e durata.';
  if (/codice civile/i.test(q)) return 'Verifica il testo dell’articolo pertinente. Distingui regola generale, eccezioni e regolamenti locali. Non spacciare esempi per norme.';
  return '';
}

export function segnalaEsempio(testo: string, richieste: string[]) {
  testo = testo.replace(/(^<<<FOGLIO[^\n]*\n)([\s\S]*?)(?=^<<<FINE)/gm, (_, apertura, corpo) => apertura + sistemaTotali(corpo));
  if (!richieste.some(q => /\b(?:spese|bilancio|budget|uscite)\b/i.test(q))) return testo;
  if (richieste.some(q => /\b(?:esempio|fittizi|simulati)\b/i.test(q)))
    return testo.replace(/^<<<FOGLIO[ \t]+/m, '<<<FOGLIO Esempio - ');
  // La presenza del numero non certifica la corrispondenza con la voce.
  // Non cambiare formule, intestazioni o separatori della tabella.
  const valore = (s: string) => Number(s.replace(',', '.'));
  const dati = new Set(richieste.flatMap(q => (q.match(/\d+(?:[.,]\d+)?/g) ?? []).map(valore)));
  let numeri = false;
  const foglio = testo.replace(/^\s*\|[^\n]+/gm, riga => riga.split('|').map(cella => {
    const m = /^\s*€?\s*(\d+(?:[.,]\d+)?)\s*(?:€|euro)?\s*$/i.exec(cella);
    if (!m) return cella;
    numeri = true;
    return dati.has(valore(m[1])) ? cella : ' ';
  }).join('|'));
  return numeri ? foglio.replace(/^<<<FOGLIO /m, 'Verifica gli importi e le voci. Completa le celle vuote prima di usare i totali.\n\n<<<FOGLIO ') : foglio;
}

export function difettoDocumento(q: string, testo: string) {
  const corpo = /<<<DOCUMENTO[^\n]*\n([\s\S]*?)<<<FINE/.exec(testo)?.[1];
  if (!corpo || !/\b(?:regole|regolamento|sicurezza|norme)\b/i.test(q)) return null;
  const numero = /\b(due|tre|quattro|cinque|sei|sette|otto|nove|dieci|[1-9]\d?) (?:punti|regole)\b/i.exec(q)?.[1].toLowerCase();
  if (numero) {
    const n = Number(numero) || 'zero uno due tre quattro cinque sei sette otto nove dieci'.split(' ').indexOf(numero);
    const voci = corpo.split('\n').filter(r => /^(?:#{1,6} +)?(?:[-*+] +|(?:\*\*)?\d+[.)]\s*)\S/.test(r.trimStart()));
    const livello = Math.min(...voci.map(r => r.length - r.trimStart().length));
    if (voci.filter(r => r.length - r.trimStart().length === livello).length !== n)
      return 'Usa il numero esatto di regole richieste in un elenco numerato.';
  }
  if (/\b(?:bombole|attrezzi|utensili)\b[^.\n]{0,80}\brilett[ei]\b|\ble torchi\b|\bofficicina\b/i.test(testo))
    return 'Rileggi ogni regola ed elimina termini impropri e procedure tecniche non verificate.';
  return null;
}
