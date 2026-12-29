/**
 * Più richieste insieme, ma si va avanti solo quando sono finite tutte, anche se una fallisce subito: `Promise.all` da solo lascerebbe le altre in viaggio
 * mentre il server dice al database di aver finito. Poi vale il primo errore, nell'ordine in cui sono state scritte.
 * Ogni voce deve leggere anche il corpo della sua risposta: finché arriva, la richiesta non è finita.
 */
export async function insieme<T extends readonly unknown[]>(voci: readonly [...T]): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }> {
  const v = await Promise.allSettled(voci), no = v.find((x): x is PromiseRejectedResult => x.status === 'rejected');
  if (no) throw no.reason;
  return v.map((x) => (x as PromiseFulfilledResult<unknown>).value) as { -readonly [K in keyof T]: Awaited<T[K]> };
}
/** Nessuna risposta attesa qui è più grande: oltre si smette di leggere. */
const MASSIMA = 12_000_000;
/**
 * La risposta con il corpo già arrivato tutto, anche quando è un errore: finché arriva, la richiesta non è finita. Un corpo che si interrompe, che supera
 * `massima` o che non arriva prima di `segnale` si annulla davvero e vale come una rete che cade. `segnale` è lo stesso della richiesta: un tempo solo per tutte e due.
 */
export async function intera(r: Response, segnale?: AbortSignal | null, massima = MASSIMA): Promise<Response> {
  if (!r.body) return r;
  const lettore = r.body.getReader(), pezzi: Uint8Array<ArrayBuffer>[] = []; let n = 0, basta!: (e: unknown) => void;
  const fermo = new Promise<never>((_, no) => { basta = no; }), ferma = () => basta(segnale!.reason); fermo.catch(() => {});
  if (segnale?.aborted) ferma(); else segnale?.addEventListener('abort', ferma, { once: true });
  try {
    for (;;) {
      const { done, value } = await Promise.race([lettore.read(), fermo]); if (done) break;
      if ((n += value.byteLength) > massima) throw new Error('risposta troppo grande'); pezzi.push(value as Uint8Array<ArrayBuffer>);
    }
  } catch (e) {
    // Si aspetta l'annullamento, ma non per sempre: chi trasporta potrebbe non rispondere più nemmeno a quello.
    let sveglia: ReturnType<typeof setTimeout> | undefined; await Promise.race([lettore.cancel(e).catch(() => {}), new Promise((si) => { sveglia = setTimeout(si, 1_000); })]); clearTimeout(sveglia);
    throw e;
  } finally { segnale?.removeEventListener('abort', ferma); }
  return new Response(n ? new Blob(pezzi) : null, { status: r.status, headers: r.headers });
}
