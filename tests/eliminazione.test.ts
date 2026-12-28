/** API40H-6: «Annulla» ferma davvero i tentativi. Lo stesso percorso con i tasti veri è in `tests/e2e/percorso.mjs`. */
import { beforeEach, expect, it, vi } from 'vitest';
import { ASPETTO, RITMO, eliminaFinche, fermatoTesto } from '@/lib/eliminazione';

const ATTESA = Object.assign(new Error('Una risposta sta ancora arrivando.'), { codice: 'attesa' });
let partite: number, a: AbortController, avvisi: string[];
beforeEach(() => { vi.useFakeTimers(); partite = 0; a = new AbortController(); avvisi = []; });
const via = (f: (n: number) => unknown) => eliminaFinche(async () => { partite++; const r = await f(partite); if (r instanceof Error) throw r; }, a.signal, (t) => avvisi.push(t));

it('409 attesa, «Annulla» entro due secondi, orologio avanti di ore: zero richieste in più', async () => {
  for (const ms of [0, 1, 1_000, 1_999]) { partite = 0; a = new AbortController(); const p = via(() => ATTESA); await vi.advanceTimersByTimeAsync(ms); expect(partite).toBe(1); a.abort(); expect(await p).toBe('fermato'); await vi.advanceTimersByTimeAsync(9e6); expect(partite).toBe(1); expect(vi.getTimerCount()).toBe(0); }
  expect(avvisi).toContain(ASPETTO);
});
it('«Annulla» prima del primo tentativo: non parte nulla', async () => { a.abort(); expect(await via(() => null)).toBe('fermato'); expect(partite).toBe(0); });
it('richiesta già partita: se ne dice l’esito vero, e non ne parte un’altra', async () => {
  for (const [v, atteso] of [[null, 'eliminato'], [ATTESA, 'fermato']] as const) { partite = 0; a = new AbortController(); let ok!: (x: unknown) => void; const p = via(() => new Promise((r) => { ok = r; })); a.abort(); ok(v); expect(await p).toBe(atteso); await vi.advanceTimersByTimeAsync(9e6); expect(partite).toBe(1); }
  // Un errore dopo «Annulla» non diventa «non è stato eliminato»: non si sa.
  a = new AbortController(); let ko!: (x: unknown) => void; const p = via(() => new Promise((r) => { ko = r; })); a.abort(); ko(Object.assign(new Error('Riprova'), { codice: 'eliminazione' })); await expect(p).rejects.toThrow('Riprova');
});
it('senza «Annulla» continua, si ferma da solo e un altro errore non si ripete', async () => {
  const p = via((n) => n < 4 ? ATTESA : null); await vi.advanceTimersByTimeAsync(3 * RITMO.attesa); expect(await p).toBe('eliminato'); expect(partite).toBe(4);
  partite = 0; const q = expect(via(() => ATTESA)).rejects.toBe(ATTESA); await vi.advanceTimersByTimeAsync(9e6); await q; expect(partite).toBe(RITMO.tentativi);
  partite = 0; await expect(via(() => Object.assign(new Error('muta'), { codice: 'muta' }))).rejects.toThrow('muta'); expect(partite).toBe(1);
});
it('chi si ferma sa che cosa è già cambiato', () => { expect(fermatoTesto(true)).toMatch(/non è stato eliminato.*chiavi.*annullate/); expect(fermatoTesto(false)).not.toMatch(/chiavi/); });
