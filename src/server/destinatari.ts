import type { NomeFornitore } from './modelli';
import { FORNITORI } from './modelli';

/**
 * Chi può ricevere cosa. Una regola sola per prima risposta, rilettura, giudizio, rifacimento, riserve e ricerca:
 * si ricontrolla subito prima di ogni invio, e la qualità di un'AI non la supera mai.
 *
 * `chiuso` = il contenuto è riservato, deriva da qualcosa di riservato o non si sa da dove viene.
 */
export type Perimetro = { proprietario: boolean; consensoDati: boolean; chiuso: boolean };

/** Rispondere: chi usa i messaggi per addestrare non riceve mai contenuti chiusi. Gli altri fornitori sono quelli dichiarati in `src/app/dati.tsx`. */
export const puoRispondere = (n: NomeFornitore, p: Perimetro) =>
  (!FORNITORI[n].soloProprietario || p.proprietario) && (!FORNITORI[n].usaDati || (p.consensoDati && !p.chiuso));

/**
 * Rileggere o giudicare: è un invio in più, quindi serve un'autorizzazione in più.
 * Contenuti chiusi: nessun invio, bastano i controlli della struttura. `RILETTURA_RISERVATA=stesso-fornitore`, decisione di Gian,
 * permette la rilettura al solo fornitore che ha appena ricevuto quegli stessi testi per rispondere.
 */
export function puoRileggere(n: NomeFornitore, autore: NomeFornitore, p: Perimetro, env: Record<string, string | undefined> = process.env): boolean {
  if (FORNITORI[n].usaDati || !puoRispondere(n, p)) return false;
  return !p.chiuso || (env.RILETTURA_RISERVATA === 'stesso-fornitore' && n === autore);
}
