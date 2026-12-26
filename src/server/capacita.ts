import { leggi } from '@/solido/lingua';
import { leggiOpere, type TipoOpera } from '@/lib/opere';

/**
 * Ciò che Gian AI sa creare: documenti, fogli, immagini, modelli 3D. Lo riconosce la struttura dalla domanda e lo spiega
 * all'AI di turno, qualunque sia. L'AI consegna testo in un formato fisso; i file li costruisce l'app.
 */
const CREA = String.raw`\b(cre\w+|gener\w+|fai|fammi|fare|farmi|facciamo|prepar\w+|scriv\w+|realizz\w+|disegn\w+|modell(a|ami|are|iamo)|produc\w+|produrre|costrui\w+|progett(a|ami|are|iamo)|esport\w+|dammi|trasform\w+|convert\w+|mett\w+|salva\w*|vogli\w+|vorrei|serve|servirebbe|compil\w+|redig\w+|impagin\w+|raccogli\w*|illustra\w*|raffigura\w*)\b`;
const DOPO = (cosa: string) => new RegExp(`${CREA}[\\s\\S]{0,160}${cosa}`, 'i');
const SOLIDO = DOPO(String.raw`(\bstl\b|\b3mf\b|\bopenscad\b|\b(in |per la )?3 ?d\b|tridimensional|\bstampabil[ei]\b)`), FOGLIO = DOPO(String.raw`\b(excel|xlsx?|fogli(o|a)? (di calcolo|elettronic\w+)|spreadsheet)\b`);
const DOCUMENTO = DOPO(String.raw`\b(word|docx?|pdf|documento)\b`);
const IMMAGINE = new RegExp(`${DOPO(String.raw`\b(immagin[ei]|illustrazion[ei]|foto(grafi[ae])?|disegn[oi]|logo|locandin[ae]|poster|icon[ae]|sfond[oi]|copertin[ae]|render(ing)?|ritratt[oi]|quadro|vignett[ae]|adesiv[oi])\b`).source}|^\\s*(disegna|illustra|raffigura)\\w*\\b`, 'i');
/** Cercare, spiegare o leggere non è creare. */
const NON = /\b(cerca\w*|trova\w*|scarica\w*|dove (posso|trovo)|come si (fa|crea|stampa|disegna)|come (faccio|posso)|descriv\w+|spieg\w+|legg(i|ere|imi)|analizz\w+|cos['’]è|che cos)\b/i;

export function capacitaDi(domande: string[], ultimaRisposta = ''): TipoOpera | null {
  const t = (domande.at(-1) ?? '').slice(0, 3_000);
  if (!NON.test(t.slice(0, 200))) {
    if (SOLIDO.test(t)) return 'solido';
    if (FOGLIO.test(t)) return 'foglio';
    if (DOCUMENTO.test(t)) return 'documento';
    if (IMMAGINE.test(t)) return 'immagine';
  }
  // «Fallo più alto», «aggiungi una colonna»: si continua l'opera appena consegnata.
  return t.length < 800 ? (leggiOpere(ultimaRisposta).opere.at(-1)?.tipo ?? null) : null;
}

const COMUNE = 'Puoi creare davvero questo file: lo costruisce l’app dal blocco qui sotto. Non dire che non puoi e non spiegare come farlo altrove. Prima del blocco scrivi una o due frasi; non ripetere il contenuto fuori dal blocco e non citare il formato. Se l’utente chiede altro, rispondi normalmente senza blocco. Se chiede una correzione, riscrivi il blocco intero.';
const ISTRUZIONI: Record<TipoOpera, string> = {
  documento: `${COMUNE}
<<<DOCUMENTO titolo breve
contenuto completo in markdown: # titolo, ## sezioni, elenchi, tabelle, **grassetto**
<<<FINE
L’utente lo scarica in Word o in PDF. Scrivi il documento finito, non una traccia. I dati che non conosci lasciali come [da completare]: non inventare nomi, importi, date o norme.`,
  foglio: `${COMUNE}
<<<FOGLIO titolo breve
# Nome del foglio
| Voce | Quantità | Prezzo € | Importo € |
|---|---|---|---|
| Esempio | 2 | 10,50 | =B2*C2 |
| Totale | | | =SOMMA(D2:D2) |
<<<FINE
Ogni titolo con # apre un foglio con una sola tabella, che comincia dalla riga 1: l’intestazione è la riga 1, i dati partono dalla 2. Calcola sempre con formule, mai a mano, e controlla che righe e colonne siano quelle giuste. Numeri senza testo attorno. Dati inventati solo se l’utente chiede un esempio.`,
  solido: `${COMUNE}
<<<SOLIDO titolo breve
codice OpenSCAD
<<<FINE
Regole del modello: millimetri; misure principali come variabili in alto, con un commento; un solo pezzo chiuso appoggiato su z=0, stampabile senza supporti quando si può; pareti di almeno 1,2 mm; giochi di 0,2-0,3 mm negli incastri; nelle sottrazioni fai sporgere di 1 mm ciò che togli; le parti unite devono compenetrarsi. Disponibili: cube, sphere, cylinder, polyhedron, square, circle, polygon, text, linear_extrude, rotate_extrude, translate, rotate, scale, mirror, resize, offset, hull, minkowski, union, difference, intersection, for, if, let, module, function. Niente librerie, import o include. Se mancano misure decisive scegli valori sensati e dilli. Per forme organiche come persone o animali avvisa che il risultato sarà semplificato.`,
  immagine: `${COMUNE}
<<<IMMAGINE quadrata titolo breve
detailed description in English: subject, setting, style, light, framing
<<<FINE
Dopo IMMAGINE scrivi quadrata, orizzontale o verticale. La descrizione va in inglese, da 30 a 80 parole, fedele alla richiesta. Un’eventuale scritta va fra virgolette, breve. Rifiuta con gentilezza e senza blocco: nudità o sesso, minori in contesti inadatti, persone reali riconoscibili, violenza esplicita, documenti falsi, personaggi o marchi altrui.`,
};
export const istruzioniCapacita = (t: TipoOpera, vocale: boolean) => (vocale ? 'A voce non puoi consegnare file, immagini o modelli: di’ di chiederlo nella chat scritta.' : ISTRUZIONI[t]);

/** Un'opera che non si può costruire va rifatta prima di mostrarla. Null = va bene. */
export function operaGuasta(testo: string): string | null {
  for (const o of leggiOpere(testo).opere) {
    if (o.incompleta && o.tipo !== 'documento') return 'opera incompleta';
    if (o.tipo === 'solido') try { if (!leggi(o.corpo).length) return 'modello vuoto'; } catch { return 'modello non valido'; }
    if (o.tipo === 'foglio' && !/^\s*\|?.*\|.*\n\s*\|?\s*:?-{2,}/m.test(o.corpo)) return 'foglio senza tabella';
  }
  return null;
}
