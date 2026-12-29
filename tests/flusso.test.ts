// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { FORMATO, leggiFasi } from '@/lib/flusso';
import { flusso } from '@/server/flusso';

it('mostra le fasi prima del testo verificato, senza attendere la fine del turno', async () => {
  let libera!: () => void;
  const attesa = new Promise<void>(ok => { libera = ok; });
  const avanza = vi.fn();
  const r = flusso(async fase => {
    fase('ricerca'); await attesa; fase('modello'); fase('verifica'); fase('nuovo');
    return Response.json({ testo: 'Caffè 🌊' });
  });
  const esito = leggiFasi(r, avanza);
  await vi.waitFor(() => expect(avanza).toHaveBeenCalledWith('ricerca'));
  libera();
  expect(await (await esito).json()).toEqual({ testo: 'Caffè 🌊' });
  expect(avanza.mock.calls.flat()).toEqual(['ricerca','modello','verifica','nuovo']);
});

it('ricompone anche righe e caratteri spezzati e mantiene lo stato di errore', async () => {
  const b = new TextEncoder().encode('{"fase":"modello"}\n{"stato":403}\n{"errore":"è 🌊"}');
  const r = await leggiFasi(new Response(new ReadableStream({ start(c) {
    for (const x of b) c.enqueue(Uint8Array.of(x));
    c.close();
  } }), { headers: { 'content-type': FORMATO } }), vi.fn());
  expect(r.status).toBe(403);
  expect(await r.json()).toEqual({ errore: 'è 🌊' });
});

it('chiudendo prima della risposta viene annullata la consegna', async () => {
  const annulla = vi.fn();
  const r = flusso(async () => new Response(new ReadableStream({ cancel: annulla }, { highWaterMark: 0 })));
  await r.body!.cancel();
  await vi.waitFor(() => expect(annulla).toHaveBeenCalledOnce());
});
it('lascia passare la risposta dei server precedenti', async () => {
  const r = Response.json({ testo: 'ciao' });
  expect(await leggiFasi(r, vi.fn())).toBe(r);
});
