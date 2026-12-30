import { runTask } from 'expo-server';
import { intera } from './insieme';

/**
 * Il permesso di spedire o consegnare per una domanda di un programma.
 *
 * Il database controlla la chiave e risponde sì, ma fra quel sì e l'invio la chiave può essere annullata: leggerla ancora sposterebbe solo la
 * finestra. Perciò il turno resta aperto nel database finché questo server non dice «ho finito», e lo dice solo dopo aver smesso davvero.
 * Chi annulla riceve la conferma solo allora. Nessun orologio conferma qualcosa: un server lento o sospeso tiene in attesa chi annulla,
 * non lo inganna. I tempi qui sotto servono solo a non far durare troppo un turno.
 *
 * Limite: «smesso» vuol dire che il testo è uscito dal nostro codice. Ciò che la piattaforma o la rete hanno già in mano non si richiama.
 */
export class TurnoScaduto extends Error {}

/**
 * Chiavi e account di cui questo server ha già ricevuto l'annullamento, mentre il database non l'ha ancora registrato. Da qui in poi questo server non
 * usa più nessun sì per loro, nemmeno se il database lo dà. Le altre copie del server lo sanno solo dal database: è il limite scritto in AGENTS.md.
 * Se la registrazione non riesce il segno resta: meglio una chiave ferma di una che risponde dopo che si è chiesto di annullarla.
 */
const ferme = new Set<string>();
export const ferma = (id: string) => { ferme.add(id); };
/** Il database ha registrato: da adesso decide lui, per tutte le copie. */
export const registrata = (id: string) => { ferme.delete(id); };
export const azzeraFerme = () => ferme.clear();

/** Secondi. L'AI più lenta ne ha 22, più gli 8 massimi della risposta del database. */
export const DURATA = 30;
/** La risposta è pronta e aspetta che qualcuno la prelevi. */
export const CONSEGNA = 10;

const adesso = () => performance.now();

export class Turno {
  /** Scelto qui, prima di chiedere: se la risposta del database si perde il turno si può chiudere lo stesso. */
  readonly id = crypto.randomUUID();
  /** Chiave e persona di una domanda di un programma: un annullamento arrivato qui la ferma. Vuoto per l'app, che chi elimina aspetta. */
  di: string[] = [];
  /** La fine, quando è cominciata: si dice una volta sola. */
  fine: Promise<void> | null = null;
  /** Richieste esterne fatte per questa domanda, database compreso: chi ha ancora spazio può ripetere la fine. */
  richieste = 0;
  spazioMisure = false;
  readonly misure: import('./monitor').Misura[] = [];
  /** Di chi è, appena si sa. */
  utente = '';
  /** Si risolve quando non c'è più nulla da dire al database. */
  readonly concluso: Promise<void>;
  concludi!: () => void;
  constructor() {
    this.concluso = new Promise((r) => { this.concludi = r; });
    // Chi chiude l'app o il programma non deve interrompere a metà: la piattaforma tiene viva la richiesta finché il turno non è finito, entro i suoi limiti.
    try { runTask(() => this.concluso); } catch { /* nelle prove e dove non è offerto */ }
  }
  /** Annullamento già arrivato qui, anche se il database non lo sa ancora. */
  get fermato() { return this.di.some((x) => ferme.has(x)); }
  private limite = 0;
  private libero = false;
  private inCorso: AbortController | null = null;

  /** Chiede un sì al database. Prima toglie quello di prima e ferma l'invio di prima, se non è finito: ce n'è sempre al massimo uno. */
  async chiedi<T>(domanda: () => Promise<T>, si: (v: T) => boolean, secondi = DURATA): Promise<T> {
    this.butta();
    const prima = adesso(); this.richieste++; const v = await domanda();
    if (si(v) && !this.fermato) { this.limite = prima + secondi * 1_000; this.libero = true; }
    return v;
  }
  get resta() { return this.libero ? this.limite - adesso() : 0; }
  /** Un sì vale per un solo invio o per una sola consegna. */
  prendi(): number {
    const resta = this.resta;
    if (resta <= 0) throw new TurnoScaduto();
    this.libero = false;
    return resta;
  }
  /** Da qui in poi questo server non può più spedire né consegnare nulla. Va fatto prima di dirlo al database. */
  butta(): void { this.libero = false; this.inCorso?.abort(); this.inCorso = null; }
  /** La sola strada verso l'esterno per una domanda di un programma. */
  readonly fetch: typeof fetch = async (dove, init = {}) => {
    const fine = AbortSignal.timeout(Math.max(1, Math.floor(this.prendi()))), ferma = this.inCorso = new AbortController(); this.richieste++;
    const signal = AbortSignal.any([fine, ferma.signal, ...(init.signal ? [init.signal] : [])]);
    return intera(await fetch(dove, { ...init, signal }), signal);
  };
}

/**
 * Un corpo che esce solo quando chi trasporta la risposta lo chiede, una volta sola. Poi, prima di chiudere, il server dice di aver finito: così chi
 * annulla o elimina sa che è già uscito. Se nessuno lo preleva in tempo, o chi l'aveva chiesto se ne va, si butta e anche questo si dice.
 */
export function corpoNelTurno(corpo: Uint8Array | string, turno: Turno, fine: () => Promise<void>): ReadableStream<Uint8Array> {
  let attesa: ReturnType<typeof setTimeout> | undefined;
  return new ReadableStream<Uint8Array>({
    start(c) { attesa = setTimeout(() => { turno.butta(); c.error(new TurnoScaduto()); void fine(); }, Math.max(1, turno.resta)); },
    async pull(c) {
      clearTimeout(attesa);
      try { turno.prendi(); } catch (e) { c.error(e); await fine(); return; }
      c.enqueue(typeof corpo === 'string' ? new TextEncoder().encode(corpo) : corpo);
      await fine();
      try { c.close(); } catch { /* chi leggeva se n'è già andato */ }
    },
    async cancel() { clearTimeout(attesa); turno.butta(); await fine(); },
  }, { highWaterMark: 0 });
}
