/**
 * Un turno a scadenza: il permesso di spedire o consegnare, dato dal database e misurato qui.
 *
 * Il database controlla la chiave e risponde sì, ma fra quel sì e l'invio la chiave può essere annullata: leggerla ancora sposterebbe solo la
 * finestra. Perciò ogni sì scade. Il tempo si conta sull'orologio di questo server da PRIMA di chiedere, mentre il database lo conta da quando
 * risponde e lo tiene più lungo di `MARGINE`: qui finisce sempre prima, senza confrontare i due orologi. Chi annulla aspetta la fine dei turni e
 * solo allora riceve la conferma (`annulla_chiave`, migrazione 0011).
 *
 * Limite: un processo sospeso fra il controllo e la spedizione, o i byte già nei buffer di rete, non si possono richiamare da nessun orologio.
 */
export class TurnoScaduto extends Error {}

/** Secondi. L'AI più lenta ha 22 secondi, più gli 8 massimi della risposta del database. */
export const DURATA = 30;
/** La risposta è già pronta: deve solo uscire. Copre gli 8 secondi massimi della risposta del database. */
export const CONSEGNA = 10;
/** Quanto il database aspetta in più: orologi che corrono diversamente, ritardi fra il controllo e l'invio. */
export const MARGINE = 3;

/** Orologio che non torna indietro: cambiare l'ora del server non allunga un turno. */
const adesso = () => performance.now();

export class Turno {
  private fino = 0;
  private libero = false;
  constructor(readonly id: string) {}

  /** Chiede il sì al database. `si` dice se la risposta lo contiene: con un no, un errore o una risposta persa non si può spedire. */
  static async chiedi<T>(domanda: (dura: number) => Promise<T>, si: (v: T) => string | null, secondi = DURATA): Promise<{ v: T; turno: Turno | null }> {
    const prima = adesso(), v = await domanda(secondi + MARGINE), id = si(v);
    if (!id) return { v, turno: null };
    const turno = new Turno(id); turno.fino = prima + secondi * 1_000; turno.libero = true;
    return { v, turno };
  }
  async rinnova<T>(domanda: (dura: number) => Promise<T>, si: (v: T) => boolean, secondi = DURATA): Promise<T> {
    this.libero = false;
    const { v, turno } = await Turno.chiedi(domanda, (x) => (si(x) ? this.id : null), secondi);
    if (turno) { this.fino = turno.fino; this.libero = true; }
    return v;
  }
  get vale() { return this.libero && this.fino > adesso(); }
  /** Un sì vale per un solo invio o per una sola consegna. */
  prendi(): number {
    const resta = this.fino - adesso();
    if (!this.libero || resta <= 0) throw new TurnoScaduto();
    this.libero = false;
    return resta;
  }
  /** La sola strada verso l'esterno per una domanda di un programma. A tempo scaduto l'invio si interrompe, anche se l'AI sta ancora leggendo o scrivendo. */
  readonly fetch: typeof fetch = async (dove, init = {}) => {
    const fine = AbortSignal.timeout(Math.max(1, Math.floor(this.prendi())));
    return fetch(dove, { ...init, signal: init.signal ? AbortSignal.any([init.signal, fine]) : fine });
  };
}
