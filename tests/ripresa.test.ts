import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Allegato, Opera } from '@/lib/opere';

/** Il telefono vero: la rete cade, la pagina si chiude, lo Space dorme. Motore, rete e memoria del dispositivo sono finti. */
const f = vi.hoisted(() => ({ disco: new Map<string, any>(), chiama: vi.fn() }));
vi.mock('@/lib/api', () => ({ chiama: f.chiama, ErroreRete: class extends Error { constructor(m: string, readonly codice = 'rete') { super(m); } } }));
vi.mock('@/lib/allegati', () => ({ perScultura: async () => 'data:image/jpeg;base64,FOTO' }));
vi.mock('@/lib/immagini', () => ({
  attendi: async (r: any) => r,
  db: async () => ({ transaction: () => ({ objectStore: () => ({ get: (k: string) => structuredClone(f.disco.get(k)), put: (v: any, k: string) => { f.disco.set(k, structuredClone(v)); }, delete: (k: string) => { f.disco.delete(k); }, count: () => 1 }) }) }),
}));
const MAGLIA = new Uint8Array(Buffer.from(readFileSync('tests/dati/maglia-officina.b64', 'utf8'), 'base64'));
const A: Allegato = { id: 'a1', tipo: 'immagine', nome: 'vaso.jpg', scheda: '' }, O = { tipo: 'scultura', titolo: 'vaso', corpo: 'altezza 100' } as Opera, ORDINE = { altezza: 100, dettaglio: 'normale', seme: 1 } as const;
/** Motore finto: come quello vero, lo stesso codice non parte due volte. */
let lavori: Map<string, { n: number; stato: string }>, avvii: string[], partiti: number, guasti: ((a: any) => any)[], pronto: number, biglietti: any[], ritiri: number;
const caricaApp = async () => { vi.resetModules(); const m = await import('@/lib/scultura'); m.RITMO.accensione = m.RITMO.esito = 1; return m; };
beforeEach(() => {
  f.disco.clear(); lavori = new Map(); avvii = []; partiti = 0; guasti = []; pronto = 2; biglietti = []; ritiri = 0;
  f.chiama.mockReset(); f.chiama.mockImplementation(async (_: string, { body, signal }: any) => {
    signal?.throwIfAborted(); const a = JSON.parse(body), g = guasti.shift()?.(a); if (g) return g;
    if (a.azione === 'avvia') { avvii.push(a.codice); if (!lavori.has(a.codice)) { lavori.set(a.codice, { n: 0, stato: 'lavoro' }); partiti++; } return Response.json({ stato: 'lavoro', biglietto: `b-${a.codice}` }); }
    biglietti.push([a.codice, a.biglietto]); const l = lavori.get(a.codice);
    if (a.azione === 'esito') return Response.json(!l ? { stato: 'sconosciuto' } : l.stato !== 'lavoro' ? { stato: l.stato, messaggio: 'finiti' } : ++l.n >= pronto ? { stato: 'pronto', rapporto: { dimensioni: [1, 2, 3] } } : { stato: 'lavoro' });
    ritiri++; return new Response(MAGLIA);
  });
});
const errore = async (codice?: string) => { const { ErroreRete } = await import('@/lib/api'); return new ErroreRete('x', codice); };
const via = () => new AbortController();

describe('ripresa dei lavori', () => {
  it('chiusa a metà e riaperta riprende lo stesso lavoro, senza rifarlo', async () => {
    let app = await caricaApp(); const c = via(); pronto = 1e9; const p = app.scolpisci(A, O, ORDINE, (x) => { if (x === 'lavoro') setTimeout(() => c.abort(), 5); }, c.signal); await expect(p).rejects.toThrow();
    app = await caricaApp(); pronto = 1; const passi: string[] = [], l = await app.scolpisci(A, O, null, (x) => passi.push(x), via().signal);
    expect(l.maglia).toEqual(MAGLIA); expect(partiti).toBe(1); expect(passi).toEqual(['lavoro', 'ritiro']); expect(biglietti.every(([k, b]) => b === `b-${k}` && k === avvii[0])).toBe(true);
    app = await caricaApp(); f.chiama.mockClear(); expect((await app.scolpisci(A, O, null, () => {}, via().signal)).maglia).toEqual(MAGLIA); expect(f.chiama).not.toHaveBeenCalled();
  });
  it('rete persa proprio all’avvio: riprovando usa lo stesso codice e non consuma un altro lavoro', async () => {
    let app = await caricaApp(); const e = await errore(); guasti = [(a) => { lavori.set(a.codice, { n: 0, stato: 'lavoro' }); partiti++; avvii.push(a.codice); throw e; }];
    await expect(app.scolpisci(A, O, ORDINE, () => {}, via().signal)).rejects.toThrow();
    app = await caricaApp(); await expect(app.scolpisci(A, O, null, () => {}, via().signal), 'non finge di lavorare').rejects.toThrow(); expect((await app.ritrovaScultura(A, O))?.sospeso).toBe(true);
    await app.scolpisci(A, O, ORDINE, () => {}, via().signal); expect(new Set(avvii).size).toBe(1); expect(partiti).toBe(1);
    await app.scolpisci(A, O, { ...ORDINE, seme: 2 }, () => {}, via().signal); expect(partiti).toBe(2);
  });
  it('se il server dice di no non resta nulla in sospeso', async () => {
    for (const codice of ['costo', 'riservatezza', 'esaurito', 'spento']) { const app = await caricaApp(), e = await errore(codice); guasti = [() => { throw e; }]; await expect(app.scolpisci(A, O, ORDINE, () => {}, via().signal)).rejects.toThrow(); expect(await app.ritrovaScultura(A, O)).toBeNull(); expect(partiti).toBe(0); }
  });
  it('Space addormentato: aspetta e avvia una volta sola', async () => {
    const app = await caricaApp(), sonno = () => Response.json({ stato: 'accensione' }); guasti = [sonno, sonno, sonno]; const passi: string[] = [];
    await app.scolpisci(A, O, ORDINE, (x) => passi.push(x), via().signal); expect(passi.filter((x) => x === 'accensione')).toHaveLength(3); expect(partiti).toBe(1);
  });
  it('un attimo senza rete durante il lavoro non lo fa perdere', async () => {
    const app = await caricaApp(), e = await errore(), giu = () => { throw e; }; guasti = [() => undefined, giu, giu, giu]; expect((await app.scolpisci(A, O, ORDINE, () => {}, via().signal)).maglia).toEqual(MAGLIA); expect(partiti).toBe(1);
  });
  it('download a metà: si richiede il file, non si rifà il modello; se non arriva non si dice pronto', async () => {
    let app = await caricaApp(); pronto = 1; const mezzo = () => new Response(MAGLIA.slice(0, 60)); guasti = [() => undefined, () => undefined, mezzo, mezzo]; await app.scolpisci(A, O, ORDINE, () => {}, via().signal); expect(partiti).toBe(1); expect(ritiri).toBe(1);
    f.disco.clear(); app = await caricaApp(); guasti = [() => undefined, () => undefined, mezzo, mezzo, mezzo]; await expect(app.scolpisci(A, O, ORDINE, () => {}, via().signal)).rejects.toThrow('rovinato'); expect((await app.ritrovaScultura(A, O))?.maglia).toBeUndefined();
    expect((await app.scolpisci(A, O, null, () => {}, via().signal)).maglia).toEqual(MAGLIA); expect(partiti).toBe(2);
  });
  it('quota finita o modello scaduto: lo dice e torna quello di prima', async () => {
    const app = await caricaApp(); await app.scolpisci(A, O, ORDINE, () => {}, via().signal);
    for (const stato of ['quota', 'errore', 'occupato']) { guasti = [(a) => { lavori.set(a.codice, { n: 0, stato }); return undefined; }]; await expect(app.scolpisci(A, O, { ...ORDINE, seme: 9 }, () => {}, via().signal)).rejects.toThrow('Finiti'); expect((await app.ritrovaScultura(A, O))?.maglia).toEqual(MAGLIA); }
  });
});
