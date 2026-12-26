/** Lavori sui repository che esegue la struttura, senza chiamare un'AI: creare una repo e pubblicare un sito. Parte tutto dal tasto di approvazione. */
export type Lavoro = { tipo: 'crea' | 'pubblica'; nome: string };
export const NOME_REPO = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){2,39}$/;

export const nomePulito = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

const INIZIO = '^\\s*(?:gian ai[, ]+)?(?:(?:puoi|mi|per favore|vorrei)\\s+)*';
/** "Apri la repo orto" e "aggiungi la repo orto" parlano di una repo che c'è già: con quei verbi serve "una" o "nuova". */
const CREA = /\b(?:(?:crea|creare|creami|crearmi|creiamo|genera|generare)(?:\s+(?:un[ao']?|la|il|mi|nuov[ao]|altr[ao]|pubblic[ao]|privat[ao]|piccol[ao]|semplice))*|(?:apri|aprire|aprimi|apriamo|aggiungi|aggiungere|aggiungimi|aggiungiamo|fai|fare|fammi|facciamo|inizia|iniziare|avvia|avviare|voglio|vorrei|serve)(?:\s+(?:mi|la|il|pubblic[ao]|privat[ao]))*\s+(?:un[ao']?|nuov[ao]|un[ao']?altr[ao])(?:\s+(?:nuov[ao]|altr[ao]|pubblic[ao]|privat[ao]|piccol[ao]|semplice))*)\s+(?:repo|ripo|repository|repositori)\b/i;
/** Domande, racconti e divieti restano all'AI. */
const NON_ORDINE = /^\s*(?:come|cosa|cos'è|che cos|perch[eé]|quando|dove|quanto|spiega\w*|dimmi|differenza|ho |hai )|\bnon\s+(?:\w+\s+)?(?:crea|apri|aggiung|genera|voglio|vorrei|fare|serve)|\bcome (?:si |posso |faccio )/i;
const PAROLE = String.raw`["“«]?([^"”»\n?!.,;:]{1,60})`;
const NOME = new RegExp(String.raw`\b(?:chiamat[ao]|chiamal[ao]|chiamarl[ao]|(?:si|la) (?:chiam[aio]|chiamerà|deve chiamare)|di nome|(?:con|dal|il)\s+(?:il\s+)?nome(?:\s+(?:è|sarà|sia))?|nome)\s*:?\s*${PAROLE}`, 'i');
const CONTORNO = /\s+(?:(?:e|ed|con|per|poi|dove|in cui|che|così|grazie|su(?:l)?|nel|pubblic[ao]|privat[ao])(?:\s.*)?)$/i;
const VUOTE = /^(?:(?:nuov[ao]|pubblic[ao]|privat[ao]|su|sul|nel|mio|github|account|profilo|per favore|grazie|di|:)\s*)+/i;

/** Il nome, se è stato detto. Nel dubbio resta vuoto: si scrive nel riquadro, prima di approvare. */
function nomeDetto(testo: string, resto: string): string {
  const detto = NOME.exec(testo)?.[1];
  if (detto) return nomePulito(` ${detto}`.replace(CONTORNO, ''));
  const coda = resto.trim().replace(VUOTE, '').split(/[?!.,;]/)[0].replace(/["“”«»]/g, '');
  const breve = ` ${coda}`.replace(CONTORNO, '').trim();
  return breve && breve.split(/\s+/).length <= 3 && !/^(?:e|ed|con|per|poi|che|dove|in|ma|o)\b/i.test(breve) ? nomePulito(breve) : '';
}
const PUBBLICA = new RegExp(`${INIZIO}pubblica(?:re|mi)?\\s+(?:(?:la|il|l['’]|una?)\\s*)?(?:(repo|repository|sito|app|progetto)\\s+)?(?:di\\s+)?["“«]?([\\w][\\w .-]{1,60}?)["”»]?(\\s+(?:online|(?:su|con|tramite)\\s+(?:expo|github actions)(?:\\s+(?:e|con)\\s+(?:su\\s+|con\\s+)?(?:expo|github actions))?))?[\\s.?]*$`, 'i');

export function comandoCantiere(testo: string): Lavoro | null {
  if (testo.length > 300 || testo.trim().includes('\n')) return null;
  const piano = testo.replace(/’/g, "'"), c = NON_ORDINE.test(piano) ? null : CREA.exec(piano);
  if (c) return { tipo: 'crea', nome: nomeDetto(piano, piano.slice(c.index + c[0].length)) };
  if (testo.length > 200) return null;
  const p = PUBBLICA.exec(testo);
  // "Pubblica un post su Instagram" non riguarda i repository: serve la parola repo, oppure la destinazione.
  return p && (/^repo/i.test(p[1] ?? '') || p[3]) && !/\b(su|sul|sulla|post|storia|reel|foto|video)\b/i.test(p[2]) ? { tipo: 'pubblica', nome: nomePulito(p[2]) } : null;
}
