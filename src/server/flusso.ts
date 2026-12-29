import { FORMATO, type Avanza, type Fase } from '@/lib/flusso';

/** Nessun testo, identificativo o nome del fornitore negli eventi.
 * Un solo lettore. La risposta verificata si legge solo su richiesta del client. */
export function flusso(esegui: (avanza: Avanza, stop: AbortSignal) => Promise<Response>): Response {
  const controllo = new AbortController();
  let lettore: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let chiuso = false, inizio = performance.now(), ultima: Fase | undefined;
  const enc = new TextEncoder();
  const corpo = new ReadableStream<Uint8Array>({
    start(c) {
      const evento = (dati: object) => {
        if (chiuso) return;
        const ora = performance.now();
        c.enqueue(enc.encode(JSON.stringify({ ...dati, precedente: ultima, ms: Math.round(ora - inizio) }) + '\n'));
        inizio = ora;
      };
      void esegui(fase => { evento({ fase }); ultima = fase; }, controllo.signal).then(async r => {
        lettore = r.body!.getReader();
        if (chiuso) await lettore.cancel();
        else evento({ stato: r.status });
      }).catch(e => { if (!chiuso) c.error(e); });
    },
    async pull(c) {
      if (!lettore || chiuso) return;
      const x = await lettore.read();
      if (chiuso) return;
      if (x.done) c.close();
      else c.enqueue(x.value);
    },
    async cancel() { chiuso = true; controllo.abort(); await lettore?.cancel(); },
  }, { highWaterMark: 0 });
  return new Response(corpo, { headers: { 'content-type': FORMATO, 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
}
