import type { NomeFornitore } from './modelli';
import { FORNITORI, MODELLI } from './modelli';
import { DATI, type Consenso } from '@/lib/consenso';

/**
 * Chi può ricevere cosa. Una regola sola per prima risposta, rilettura, giudizio, rifacimento e riserve:
 * si ricontrolla subito prima di ogni invio, e la qualità di un'AI non la supera mai.
 *
 * `chiuso` = il contenuto è riservato, deriva da qualcosa di riservato o non si sa da dove viene.
 */
export type Perimetro = { proprietario: boolean; consenso: Consenso; chiuso: boolean; /** È chiuso soltanto perché contiene ricordi: niente file, GitHub, altre app o provenienza sconosciuta. */ soloMemoria?: boolean };

/**
 * Con contenuti chiusi servono tutte e due: il fornitore è in questo elenco E la persona gli ha detto di sì, per nome (`consensi`, migrazione 0009).
 * Nessun consenso, tabella mancante, testo cambiato = nessuno riceve nulla. Il ruolo di proprietario non conta.
 *
 * Gli stessi nomi scritti in `src/app/dati.tsx`, che l'utente legge. Un fornitore nuovo non ci entra da solo, anche se dichiara di non addestrare.
 */
export const AUTORIZZATI: readonly NomeFornitore[] = DATI;
type Ambiente = Record<string, string | undefined>;
/** `DESTINATARI_RISERVATI` può solo restringere, e vale per tutto ciò che può essere riservato: risposte, voce, foto, ricerca (groq, tavily, archivi). */
const ammesso = (nome: string, env: Ambiente) => {
  const scelti = env.DESTINATARI_RISERVATI?.split(',').map((x) => x.trim()).filter(Boolean);
  return !scelti?.length || scelti.includes(nome);
};
const autorizzato = (n: NomeFornitore, env: Ambiente) => AUTORIZZATI.includes(n) && !FORNITORI[n].usaDati && ammesso(n, env);

/**
 * Decisione di Gian del 27/12/2026: i SUOI ricordi vanno a tutte le AI, anche a quella che addestra, finché il permesso `gemini` è acceso.
 * Vale solo per lui e solo per i ricordi: agli invitati nessuno ha chiesto questa scelta.
 */
const ricordiSuoi = (n: NomeFornitore, p: Perimetro, env: Ambiente) => Boolean(p.soloMemoria && p.proprietario && FORNITORI[n].usaDati && p.consenso.includes(n) && ammesso(n, env));
/** Fornitori riservati a lui che non addestrano: stessa decisione, senza un permesso a parte. File, GitHub e altre app restano esclusi. */
const soloMieiRicordi = (n: NomeFornitore, p: Perimetro, env: Ambiente) => Boolean(p.soloMemoria && p.proprietario && FORNITORI[n].soloProprietario && !FORNITORI[n].usaDati && ammesso(n, env));
export const puoRispondere = (n: NomeFornitore, p: Perimetro, env: Ambiente = process.env) =>
  (!FORNITORI[n].soloProprietario || p.proprietario) && (p.chiuso ? (autorizzato(n, env) && p.consenso.includes(n)) || ricordiSuoi(n, p, env) || soloMieiRicordi(n, p, env) : !FORNITORI[n].usaDati || p.consenso.includes(n));
/** Cercare con contenuti chiusi: serve il sì alla ricerca, e a Groq anche quello ai dati riservati. Ogni destinazione si controlla da sola. */
export const puoCercare = (dove: 'web-groq' | 'web-tavily' | 'archivi', p: Perimetro, env: Ambiente = process.env) =>
  !p.chiuso || (p.consenso.includes('web') && ammesso(dove.replace('web-', ''), env) && (dove !== 'web-groq' || p.consenso.includes('groq')));
/** La registrazione può contenere qualunque cosa: serve il suo sì, distinto da quello ai dati riservati. */
export const puoTrascrivere = (c: Consenso, env: Ambiente = process.env) => c.includes('voce') && ammesso('groq', env);
/** Chi può leggere una foto se la persona preme il tasto: i nomi firmati nel permesso, solo fra chi ha un'AI che vede. */
export const lettoriFoto = (env: Ambiente = process.env) => AUTORIZZATI.filter((n) => autorizzato(n, env) && MODELLI.some((m) => m.fornitore === n && m.vede));
/** La descrizione di un'immagine può nascere da una chat riservata: serve il suo sì, distinto dagli altri. */
export const puoDisegnare = (c: Consenso, env: Ambiente = process.env) => c.includes('immagini') && ammesso('cloudflare', env);
/** Almeno un'AI può rispondere? Se no si chiede il permesso, prima di mandare qualunque cosa. */
export const qualcunoPuo = (p: Perimetro, env: Ambiente = process.env) => AUTORIZZATI.some((n) => puoRispondere(n, p, env));

/**
 * Rileggere o giudicare: è un invio in più, quindi serve un'autorizzazione in più.
 * I ricordi non la impediscono: chi rilegge è fra chi li riceve già per rispondere. Prima bastava un ricordo salvato perché Gian AI non imparasse più nulla.
 * Altri contenuti chiusi: nessun invio, bastano i controlli della struttura. `RILETTURA_RISERVATA=stesso-fornitore`, decisione di Gian,
 * permette la rilettura al solo fornitore che ha appena ricevuto quegli stessi testi per rispondere.
 */
export function puoRileggere(n: NomeFornitore, autore: NomeFornitore, p: Perimetro, env: Ambiente = process.env): boolean {
  if (FORNITORI[n].usaDati || !puoRispondere(n, p, env)) return false;
  return !p.chiuso || Boolean(p.soloMemoria) || (env.RILETTURA_RISERVATA === 'stesso-fornitore' && n === autore);
}
