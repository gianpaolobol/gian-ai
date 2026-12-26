import type { NomeFornitore } from './modelli';
import { FORNITORI } from './modelli';

/**
 * Chi può ricevere cosa. Una regola sola per prima risposta, rilettura, giudizio, rifacimento e riserve:
 * si ricontrolla subito prima di ogni invio, e la qualità di un'AI non la supera mai.
 *
 * `chiuso` = il contenuto è riservato, deriva da qualcosa di riservato o non si sa da dove viene.
 */
export type Perimetro = { proprietario: boolean; consensoDati: boolean; chiuso: boolean };

/**
 * Elenco esplicito di chi può rispondere quando il contenuto è chiuso: gli stessi nomi scritti in `src/app/dati.tsx`, che l'utente legge.
 * Un fornitore nuovo non ci entra da solo, anche se dichiara di non addestrare. `DESTINATARI_RISERVATI` può solo restringere.
 */
export const AUTORIZZATI: readonly NomeFornitore[] = ['groq', 'cloudflare', 'openrouter'];
type Ambiente = Record<string, string | undefined>;
const autorizzato = (n: NomeFornitore, env: Ambiente) => {
  const scelti = env.DESTINATARI_RISERVATI?.split(',').map((x) => x.trim()).filter(Boolean);
  return AUTORIZZATI.includes(n) && !FORNITORI[n].usaDati && (!scelti?.length || scelti.includes(n));
};

export const puoRispondere = (n: NomeFornitore, p: Perimetro, env: Ambiente = process.env) =>
  (!FORNITORI[n].soloProprietario || p.proprietario) && (p.chiuso ? autorizzato(n, env) : !FORNITORI[n].usaDati || p.consensoDati);

/**
 * Rileggere o giudicare: è un invio in più, quindi serve un'autorizzazione in più.
 * Contenuti chiusi: nessun invio, bastano i controlli della struttura. `RILETTURA_RISERVATA=stesso-fornitore`, decisione di Gian,
 * permette la rilettura al solo fornitore che ha appena ricevuto quegli stessi testi per rispondere.
 */
export function puoRileggere(n: NomeFornitore, autore: NomeFornitore, p: Perimetro, env: Ambiente = process.env): boolean {
  if (FORNITORI[n].usaDati || !puoRispondere(n, p, env)) return false;
  return !p.chiuso || (env.RILETTURA_RISERVATA === 'stesso-fornitore' && n === autore);
}
