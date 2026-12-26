/** Formato con cui qualunque AI consegna un'opera. L'AI scrive solo testo: file, immagini e solidi li costruisce la struttura. */
export type TipoOpera = 'documento' | 'foglio' | 'solido' | 'immagine';
export type Forma = 'quadrata' | 'orizzontale' | 'verticale';
export type Opera = { tipo: TipoOpera; titolo: string; corpo: string; forma: Forma; incompleta: boolean };

const BLOCCO = /(?:^```\w*[ \t]*\n)?^[ \t]*<<<(DOCUMENTO|FOGLIO|SOLIDO|IMMAGINE)\b[ \t]*(.*?)[ \t]*(?:>>>)?[ \t]*\n([\s\S]*?)(?:^[ \t]*<<<FINE\b[^\n]*(?:\n```[ \t]*$)?|(?![\s\S]))/gm;
const NOMI: Record<TipoOpera, string> = { documento: 'Documento', foglio: 'Foglio', solido: 'Modello 3D', immagine: 'Immagine' };

export function leggiOpere(testo: string): { testo: string; opere: Opera[] } {
  const opere: Opera[] = [];
  const resto = testo.replace(/\r\n/g, '\n').replace(BLOCCO, (tutto, t: string, testa: string, corpo: string) => {
    const tipo = t.toLowerCase() as TipoOpera, f = tipo === 'immagine' ? /^(quadrata|orizzontale|verticale)\b[ :,-]*/i.exec(testa) : null;
    // Alcune AI chiudono il contenuto fra tre apici: non fanno parte del file.
    const pulito = corpo.trim().replace(/^```\w*[ \t]*\n([\s\S]*?)\n?```$/, '$1').trim();
    if (!pulito) return '';
    opere.push({ tipo, titolo: (f ? testa.slice(f[0].length) : testa).replace(/[*`#"«»]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || NOMI[tipo], corpo: pulito, forma: (f?.[1].toLowerCase() as Forma) ?? 'quadrata', incompleta: !/<<<FINE\b/.test(tutto) });
    return '\n';
  });
  return { testo: resto.replace(/\n{3,}/g, '\n\n').trim(), opere };
}
/** Nome di file valido ovunque, con le lettere accentate intatte. */
export const nomeFile = (titolo: string, estensione: string) => `${titolo.normalize('NFC').replace(/[^\p{L}\p{N}._ -]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60) || 'Gian AI'}.${estensione}`;
