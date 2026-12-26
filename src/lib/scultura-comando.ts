import { leggiAllegato, type Allegato } from './opere';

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
/**
 * Chi può vedere una foto allegata. Non si indovina il permesso dalle parole: serve un tasto, per quella foto o per tutte (Impostazioni, Permessi).
 * - `vietata`: l'utente ha scritto di non mandarla. Vince su tutto, tasto e permesso generale compresi, in qualunque punto l'abbia scritto. Per cambiare idea si allega di nuovo.
 * - `libera`: c'è il tasto per questa foto, oppure il permesso generale e nessun dubbio.
 * - `chiedi`: risponde la struttura, con il tasto.
 * - `senza`: si continua a parlare d'altro. Alle AI non arrivano né foto, né nome, né scheda.
 */
const DUBBIO = /\b3\s?-?\s?d\b|\btridimension|\btutto tondo\b|\bscultur|\bstatu(a|e|in|ett)|\bmodell(a|ami|are|ino|al[oa])\b|\bmodello (di|del|dell|della|da)\b/i;
/** Un ordine di non farla uscire. «Non mandarmi un elenco» parla della risposta, «non riesco a caricarla» di un problema: non sono divieti. */
const VIETA = /\b(?:non|mai|senza|evita\w*|vietat\w*|proibit\w*|nessun\w*|niente)\b(?!\s+(?:riesc|riusc|so|ho|è riuscit|si riesce))[^.!?\n]{0,40}?\b(?:(?:in|rin)?vi(?:a|are|arl[aeo]|ate|atel[aeo]|al[aeo]|at[aio]|o)|(?:ri)?mand(?:a|are|arl[aeo]|ate|atel[aeo]|al[aeo]|at[aio])|condivi(?:d|s)\w*|caric(?:a|are|arl[aeo]|al[aeo]|at[aeio])|trasm\w+|divulg\w*|spedi\w*|inoltr\w*|pubblic(?:a|are|arl[aeo])|pass(?:arl[aeo]|al[aeo])|mostr(?:arl[aeo]|al[aeo]|are)|far(?:l[aeo]|e)? (?:vedere|leggere|guardare|analizzare)|(?:deve|devono|pu[oò]|possono|voglio che \w+) (?:veder|legger|guardar)\w*|us(?:are|a) (?:altre )?(?:ai|ia|intelligenz\w+)|(?:altre|ad? altre|alle?|a una|a un[’'])\s?(?:ai|ia)\b|(?:deve|esca|uscire|uscir) (?:uscire )?(?:da qui|dal (?:telefono|dispositivo)))(?![\wà-ù])|\b(?:don['’]?t|do not|never)\b.{0,30}\b(?:send|share|upload)/i;
const RESTA = /\b(?:deve |fa(?:i|lla) )?(?:restare?|resti|resta|rimanere?|rimanga|rimane|tenerla|tienila) (?:solo |soltanto )?(?:qui|sul (?:mio )?(?:telefono|dispositivo|computer)|in locale|privat\w+)/i;
const NEGA = /\b(non|senza|mai|nessun\w*|evita\w*|vietat\w*)\b.{0,60}\b(invi\w*|mand\w*|condivid\w*|caric\w*|mostr\w*|ved\w*|legg\w*|guard\w*|us(a|are|arla)|pass(a|are|arla)|trasmett\w*|divulg\w*|altr[ei] (ai|ia)|privat\w*)\b|\b(riservat|privat|confidenzial)\w*/i;
const GUARDA = /\b(descri\w+|analizz\w+|guard\w+|ved\w+|osserv\w+|legg\w+|riconosc\w+|identific\w+|foto\w*|immagin\w+|raffigur\w+|ritrat\w+|litofani\w*|(basso|alto)?rilievo|contorn\w*|ricalc\w*|vettorial\w*|disegn\w*|che cos|cos['’]è)\b/i;
export type DestinoFoto = 'libera' | 'chiedi' | 'senza' | 'vietata';
export const fotoVietata = (domande: string[]) => domande.some((t) => VIETA.test(t) || RESTA.test(t));
/** Quante domande copre un permesso: la firma la controlla il server (`src/server/permesso-foto.ts`), qui serve solo a non spedire a vuoto. */
export const coperte = (p: unknown) => { const n = typeof p === 'string' ? Number(p.split('.')[0]) : 0; return Number.isInteger(n) && n > 0 ? n : 0; };
/** `domande` = testi dell'utente da quando ha allegato la foto, l'ultimo è quello di adesso. `sempre` = permesso generale per le foto. */
export function destinoFoto(domande: string[], permesse = 0, sempre = false): DestinoFoto {
  if (fotoVietata(domande)) return 'vietata';
  const inDubbio = (t: string) => DUBBIO.test(t) || NEGA.test(t), adesso = domande.at(-1) ?? '', n = permesse <= domande.length ? permesse : 0;
  if (n && !domande.slice(n).some((t) => NEGA.test(t))) return 'libera';
  if (sempre && !domande.some(inDubbio)) return 'libera';
  return domande.length < 2 || inDubbio(adesso) || GUARDA.test(adesso) ? 'chiedi' : 'senza';
}
export const FOTO_DA_CHIEDERE = '**Non ho mandato la foto a nessuno.** Per rispondere la deve leggere un’AI, presso Groq o Cloudflare.\n\n- Se va bene, premi il tasto qui sotto. Vale solo per questa foto.\n- Per un oggetto 3D intero scrivi: «Fai il modello 3D di questa foto».\n- Per un rilievo calcolato sul tuo dispositivo scrivi: «Fammi un bassorilievo 3D di questa foto».';
export const FOTO_VIETATA = 'Hai scritto di non mandare la foto, quindi **resta sul tuo dispositivo** e nessuna AI la vede.\n\nSe cambi idea, allegala di nuovo e fammi la domanda.';
/** Le domande sulla foto più recente, con quella. Null = nessuna foto. */
export function domandeSullaFoto(testi: string[]): { foto: Allegato; domande: string[] } | null {
  const letti = testi.map((t) => leggiAllegato(t)), i = letti.findLastIndex((x) => x.allegato), foto = letti[i]?.allegato;
  if (foto?.tipo !== 'immagine') return null;
  const primo = letti.findIndex((x) => x.allegato?.id === foto.id);
  return { foto, domande: letti.slice(primo).map((x) => x.testo) };
}
/** Toglie dai messaggi foto, nome e scheda. */
export function senzaFoto<T extends { ruolo: string; testo: string }>(messaggi: T[], foto: Allegato): T[] {
  const nomi = [foto.nome, foto.nome.replace(/\.\w+$/, '')].filter((x) => x.length > 2);
  return messaggi.map((m) => {
    const a = m.ruolo === 'user' ? leggiAllegato(m.testo) : null; let testo = a?.allegato?.id === foto.id ? a.testo || 'Ho allegato una foto.' : m.testo;
    for (const n of nomi) testo = testo.split(n).join('foto');
    return { ...m, testo };
  });
}
