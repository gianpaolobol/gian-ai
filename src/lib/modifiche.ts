/** Formato con cui qualunque AI propone una modifica. La struttura lo legge, l'utente approva, il server lo applica. */
export type Modifica = { file: string; cerca: string; sostituisci: string };

const BLOCCO = /(?:^```\w*[ \t]*\n)?^<<<MODIFICA[ \t]+(.+?)[ \t]*\n<<<CERCA[ \t]*\n([\s\S]*?)^<<<SOSTITUISCI[ \t]*\n([\s\S]*?)^<<<FINE[ \t]*(?:\n```[ \t]*$)?/gm;
const senzaCoda = (t: string) => t.replace(/\n$/, '');

/** `incompleta` = la risposta è stata troncata o il formato è sbagliato: non si può approvare. */
export function leggiProposta(testo: string): { testo: string; modifiche: Modifica[]; incompleta: boolean } {
  const modifiche: Modifica[] = [];
  const resto = testo.replace(/\r\n/g, '\n').replace(BLOCCO, (_, file: string, cerca: string, sostituisci: string) => {
    modifiche.push({ file: file.replace(/^`|`$/g, ''), cerca: senzaCoda(cerca), sostituisci: senzaCoda(sostituisci) });
    return '';
  });
  const taglio = resto.search(/^<<<(MODIFICA|CERCA|SOSTITUISCI|FINE)/m);
  return { testo: (taglio < 0 ? resto : resto.slice(0, taglio)).trim(), modifiche, incompleta: taglio >= 0 };
}
