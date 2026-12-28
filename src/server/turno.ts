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

/** Secondi. L'AI più lenta ne ha 22, più gli 8 massimi della risposta del database. */
export const DURATA = 30;
/** La risposta è pronta e aspetta che qualcuno la prelevi. */
export const CONSEGNA = 10;

const adesso = () => performance.now();

export class Turno {
  /** Scelto qui, prima di chiedere: se la risposta del database si perde il turno si può chiudere lo stesso. */
  readonly id = crypto.randomUUID();
  private limite = 0;
  private libero = false;
  private inCorso: AbortController | null = null;

  /** Chiede un sì al database. Prima toglie quello di prima e ferma l'invio di prima, se non è finito: ce n'è sempre al massimo uno. */
  async chiedi<T>(domanda: () => Promise<T>, si: (v: T) => boolean, secondi = DURATA): Promise<T> {
    this.butta();
    const prima = adesso(), v = await domanda();
    if (si(v)) { this.limite = prima + secondi * 1_000; this.libero = true; }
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
    const fine = AbortSignal.timeout(Math.max(1, Math.floor(this.prendi()))), ferma = this.inCorso = new AbortController();
    return fetch(dove, { ...init, signal: AbortSignal.any([fine, ferma.signal, ...(init.signal ? [init.signal] : [])]) });
  };
}
