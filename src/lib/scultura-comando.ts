import type { Allegato } from './opere';

/** Solo testo, senza rete né dispositivo: le stesse regole valgono nell'app e sul server. */
export type Dettaglio = 'bozza' | 'normale' | 'fine';
export type Ordine = { altezza: number; dettaglio: Dettaglio; seme: number };

const TRE_D = /\b(3 ?d|tridimensional\w*|tutto tondo|scultura|statua|statuetta)\b/i;
/** Questi lavori li fa già l'app sul dispositivo, senza mandare la foto a nessuno. */
const ALTRO = /\b(litofani\w*|(basso|alto)?rilievo|contorn\w*|sagom\w*|silhouette|logo|scritt[ae]|portachiav\w*|estru\w+|targ(a|he|hett\w*)|vettorial\w*|dxf|dwg|svg|piant[ae]|planimetri\w*|timbro|formin\w*|scatol\w*|incastr\w*|for[oi]|openscad)\b/i;
const NON = /\b(come (si|faccio|posso|funziona)|cos['’]è|spieg\w+|descriv\w+|cerca\w*|trova\w*|dimmi|quanto|perch[eé]|puoi dirmi)\b/i;
const misura = (t: string): number | null => { const m = /(\d+(?:[.,]\d+)?)\s*(mm|cm|millimetri|centimetri)\b/i.exec(t); if (!m) return null; const v = Number(m[1].replace(',', '.')) * (/^m/i.test(m[2]) ? 1 : 10); return Math.min(1_000, Math.max(5, Math.round(v * 10) / 10)); };
const blocco = (titolo: string, o: Ordine) => `<<<SCULTURA ${titolo}\naltezza ${o.altezza}\ndettaglio ${o.dettaglio}\nvariante ${o.seme}\n<<<FINE`;

/** «Fai il modello 3D di questa foto»: lo riconosce la struttura, senza chiamare un'AI. Null = non è questo. */
export function comandoScultura(testo: string, a: Allegato | null): string | null {
  const t = testo.trim(); if (a?.tipo !== 'immagine' || t.length > 300 || !TRE_D.test(t) || ALTRO.test(t) || NON.test(t)) return null;
  const nome = a.nome.replace(/\.\w+$/, '').replace(/[<>\n]/g, ' ').slice(0, 50), h = misura(t);
  return `Posso ricavare dalla foto un oggetto 3D intero. ${h ? '' : 'Non mi hai dato l’altezza: ho messo 100 mm, cambiala qui sotto. '}Il retro non si vede nella foto, quindi lo immagina il modello.\n\n${blocco(nome, { altezza: h ?? 100, dettaglio: 'normale', seme: 1 })}`;
}
export function leggiOrdine(corpo: string): Ordine {
  const v = (k: string) => new RegExp(`^${k} (\\S+)$`, 'm').exec(corpo)?.[1], a = Number(v('altezza')), d = v('dettaglio'), s = Number(v('variante'));
  return { altezza: a >= 5 && a <= 1_000 ? a : 100, dettaglio: d === 'bozza' || d === 'fine' ? d : 'normale', seme: Number.isInteger(s) && s >= 0 && s < 1e9 ? s : 1 };
}
export const altezzaDa = (t: string) => { const v = Number(t.replace(',', '.').trim()); return t.trim() && v >= 5 && v <= 1_000 ? v : null; };

/** Chiedere un modello 3D non autorizza a far vedere la foto a un'altra AI: se il motore non c'è si dice, e basta. */
export const SCULTURA_SPENTA = 'Il motore che crea oggetti 3D interi da una foto ora non è disponibile. **Non ho mandato la foto a nessuno.** Puoi riprovare più tardi.\n\nSe vuoi, nel frattempo:\n\n- «Fammi un bassorilievo 3D di questa foto»: lo calcola il tuo dispositivo, la foto resta qui.\n- «Descrivi questa foto»: in questo caso la legge un’AI.';
export const SCULTURA_IGNOTA = 'Non riesco a controllare se il motore 3D è collegato al tuo account. **Non ho mandato la foto a nessuno.** Riprova fra poco.';
const GUARDA = /\b(descri\w+|analizz\w+|guard\w+|ved\w+|osserv\w+|legg\w+|riconosc\w+|identific\w+|foto\w*|immagin\w+|raffigur\w+|litofani\w*|(basso|alto)?rilievo|contorn\w*|ricalc\w*|vettorial\w*|disegn\w*)\b/i;
/** Una foto allegata per farne un modello 3D arriva alle AI della chat solo se poi l'utente chiede proprio di guardarla. */
export const fotoPerAI = (richiesta: string, domanda: string, a: Allegato | null) => !comandoScultura(domanda, a) && (!comandoScultura(richiesta, a) || GUARDA.test(domanda));
