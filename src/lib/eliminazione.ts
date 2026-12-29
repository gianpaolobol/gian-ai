/**
 * L'eliminazione dell'account vista dall'app: finché una risposta sta arrivando si richiede ogni due secondi, e solo finché la persona lo vuole.
 * `fermata` si alza con «Annulla», quando si lascia la pagina e quando cambia l'account collegato: da lì non parte più nessuna richiesta.
 * Quella già partita non si può richiamare: se ne aspetta l'esito e si dice com'è andata, mai «annullato» prima di saperlo.
 */
/** Il codice di una richiesta fermata sul dispositivo: il server non ha ricevuto nulla. */
export const NON_PARTITA = 'non_partita';
export type Esito = 'eliminato' | 'fermato';
export const RITMO = { attesa: 2_000, tentativi: 31 };
export const ASPETTO = 'Una risposta sta ancora arrivando: aspetto che finisca, poi elimino.';
export const IN_VOLO = 'Una richiesta è già partita e non si può richiamare: aspetto di sapere com’è andata. Non ne mando altre.';
/** Le chiavi si annullano al primo tentativo, prima di sapere se si potrà eliminare: chi si ferma deve saperlo. */
export const fermatoTesto = (chiavi: boolean) => `Mi sono fermato: l’account non è stato eliminato.${chiavi ? ' Le chiavi per altri programmi restano però annullate.' : ''}`;

export async function eliminaFinche(chiedi: (fermata: AbortSignal) => Promise<unknown>, fermata: AbortSignal, avvisa: (t: string) => void): Promise<Esito> {
  for (let i = 1; ; i++) {
    if (fermata.aborted) return 'fermato';
    try { await chiedi(fermata); return 'eliminato'; }
    catch (e) {
      if ((e as { codice?: string }).codice === NON_PARTITA) return 'fermato';
      // Solo «attesa» dice con certezza che non è stato eliminato nulla e che ha senso richiedere.
      if ((e as { codice?: string }).codice !== 'attesa') throw e;
      if (fermata.aborted) return 'fermato';
      if (i >= RITMO.tentativi) throw e;
    }
    avvisa(ASPETTO);
    await new Promise<void>((ok) => { const fine = () => { clearTimeout(t); fermata.removeEventListener('abort', fine); ok(); }, t = setTimeout(fine, RITMO.attesa); fermata.addEventListener('abort', fine); });
  }
}
