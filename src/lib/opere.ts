/** Formato con cui qualunque AI consegna un'opera. L'AI scrive solo testo: file, immagini e solidi li costruisce la struttura. */
/** `scultura` è un oggetto intero da una foto: lo scrive solo la struttura, mai un'AI. */
/** `disegno` nasce da zero; `ritocco` cambia il DWG, DXF o SVG allegato e lascia intatto tutto il resto. */
export type TipoOpera = 'documento' | 'foglio' | 'solido' | 'immagine' | 'disegno' | 'ritocco' | 'pagina' | 'scultura' | 'mappa';
export type Forma = 'quadrata' | 'orizzontale' | 'verticale';
export type Opera = { tipo: TipoOpera; titolo: string; corpo: string; forma: Forma; incompleta: boolean };

const BLOCCO = /(?:^```\w*[ \t]*\n)?^[ \t]*<<<(DOCUMENTO|FOGLIO|SOLIDO|IMMAGINE|DISEGNO|RITOCCO|PAGINA|SCULTURA|MAPPA)\b[ \t]*(.*?)[ \t]*(?:>>>)?[ \t]*\n([\s\S]*?)(?:^[ \t]*<<<FINE\b[^\n]*(?:\n```[ \t]*$)?|(?![\s\S]))/gm;
const NOMI: Record<TipoOpera, string> = { documento: 'Documento', foglio: 'Foglio', solido: 'Modello 3D', immagine: 'Immagine', disegno: 'Disegno', ritocco: 'Disegno modificato', pagina: 'Pagina web', scultura: 'Modello 3D', mappa: 'Mappa' };

export function leggiOpere(testo: string): { testo: string; opere: Opera[] } {
  const opere: Opera[] = [];
  const resto = testo.replace(/\r\n/g, '\n').replace(BLOCCO, (tutto, t: string, testa: string, corpo: string) => {
    const tipo = t.toLowerCase() as TipoOpera, f = tipo === 'immagine' ? /^(quadrata|orizzontale|verticale)\b[ :,-]*/i.exec(testa) : null;
    // Alcune AI chiudono il contenuto fra tre apici: non fanno parte del file.
    const pulito = corpo.trim().replace(/^```\w*[ \t]*\n([\s\S]*?)\n?```$/, '$1').trim();
    if (!pulito) return '';
    opere.push({ tipo, titolo: (f ? testa.slice(f[0].length) : testa).replace(/^titolo breve\b:?/i, '').replace(/[*`#"«»]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || NOMI[tipo], corpo: pulito, forma: (f?.[1].toLowerCase() as Forma) ?? 'quadrata', incompleta: !/<<<FINE\b/.test(tutto) });
    return '\n';
  });
  return { testo: resto.replace(/\n{3,}/g, '\n\n').trim(), opere };
}
/** Un file allegato resta sul dispositivo: nel messaggio viaggiano solo il nome e la scheda di ciò che contiene. */
export type TipoAllegato = 'immagine' | 'disegno' | 'solido' | 'pagina' | 'lettura';
export type Allegato = { id: string; tipo: TipoAllegato; nome: string; scheda: string };
const ALLEGATO = /\n*<<<ALLEGATO (\w+) (immagine|disegno|solido|pagina|lettura) ([^\n]*)\n([\s\S]*?)\n<<<FINE ALLEGATO\s*$/;
export const conAllegato = (testo: string, a: Allegato | null) => (a ? `${testo}\n\n<<<ALLEGATO ${a.id} ${a.tipo} ${a.nome.replace(/\s+/g, ' ').slice(0, 120)}\n${a.scheda.replace(/<<</g, '‹‹‹')}\n<<<FINE ALLEGATO` : testo);
export function leggiAllegato(testo: string): { testo: string; allegato: Allegato | null } { const m = ALLEGATO.exec(testo); return m ? { testo: testo.slice(0, m.index).trim(), allegato: { id: m[1], tipo: m[2] as TipoAllegato, nome: m[3], scheda: m[4] } } : { testo, allegato: null }; }

/** Il file su cui lavora la risposta numero `i`, con i ritocchi già fatti prima: si riapplicano in ordine, così ogni versione resta raggiungibile. */
export type Base = { allegato: Allegato; prima: string[] };
export function baseDi(messaggi: { ruolo: string; testo: string }[], i: number): Base | null {
  for (let k = i; k >= 0; k--) { const a = messaggi[k].ruolo === 'user' ? leggiAllegato(messaggi[k].testo).allegato : null; if (a) return { allegato: a, prima: messaggi.slice(k + 1, i).filter((m) => m.ruolo === 'assistant').flatMap((m) => leggiOpere(m.testo).opere.filter((o) => o.tipo === 'ritocco').map((o) => o.corpo)) }; }
  return null;
}
/** Nome di file valido ovunque, con le lettere accentate intatte. */
export const nomeFile = (titolo: string, estensione: string) => `${titolo.normalize('NFC').replace(/[^\p{L}\p{N}._ -]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60) || 'Gian AI'}.${estensione}`;
