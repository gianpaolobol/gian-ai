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
/** La risposta con il corpo già arrivato tutto. Un corpo che si interrompe è un errore, come una rete che cade. */
export async function intera(r: Response): Promise<Response> {
  const corpo = await r.arrayBuffer();
  return new Response(corpo.byteLength ? corpo : null, { status: r.status, headers: r.headers });
}
