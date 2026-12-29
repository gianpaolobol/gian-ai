export const FORMATO = 'application/x-gian-chat';
export const FASI = {
  ricerca: 'Cerco le fonti…', modello: 'Preparo la risposta…',
  verifica: 'Verifico la risposta…', nuovo: 'Riprovo la risposta…',
};
export type Fase = keyof typeof FASI;
export type Avanza = (fase: Fase) => void;

/** Le righe di controllo precedono il JSON normale. Dopo lo stato il corpo
 * rimane un flusso, così leggiSubito non attende la contabilità finale. */
export async function leggiFasi(r: Response, avanza: Avanza): Promise<Response> {
  if (r.headers.get('content-type') !== FORMATO) return r;
  const lettore = r.body!.getReader(), d = new TextDecoder();
  let testo = '';
  try {
    for (;;) {
      const i = testo.indexOf('\n');
      if (i < 0) {
        if (testo.length > 4096) throw new Error('fase troppo lunga');
        const x = await lettore.read();
        if (x.done) throw new Error('risposta interrotta');
        testo += d.decode(x.value, { stream: true });
        continue;
      }
      const evento = JSON.parse(testo.slice(0, i));
      testo = testo.slice(i + 1);
      // Solo durate e nomi fissi, consultabili in DevTools, senza invii o testo.
      if (typeof performance !== 'undefined' && typeof evento.precedente === 'string' && Object.hasOwn(FASI, evento.precedente)
        && Number.isSafeInteger(evento.ms) && evento.ms >= 0) {
        try {
          const nome = 'gian-ai.' + evento.precedente;
          if (performance.getEntriesByName(nome).length >= 100) performance.clearMeasures(nome);
          performance.measure(nome, { duration: evento.ms, end: performance.now() });
        } catch { /* browser senza misure avanzate */ }
      }
      if (Object.hasOwn(FASI, evento.fase)) { avanza(evento.fase); continue; }
      if (!Number.isInteger(evento.stato) || evento.stato < 200 || evento.stato > 599) throw new Error('stato non valido');
      // Il primo frammento del corpo può terminare nel mezzo di un carattere.
      const enc = new TextEncoder();
      return new Response(new ReadableStream<Uint8Array>({
        start(c) { if (testo) c.enqueue(enc.encode(testo)); },
        async pull(c) {
          for (;;) {
            const x = await lettore.read();
            const parte = d.decode(x.value, { stream: !x.done });
            if (parte) c.enqueue(enc.encode(parte));
            if (x.done) c.close();
            if (parte || x.done) return;
          }
        },
        cancel() { return lettore.cancel(); },
      }), { status: evento.stato, headers: { 'content-type': 'application/json' } });
    }
  } catch (e) { await lettore.cancel().catch(() => {}); throw e; }
}
