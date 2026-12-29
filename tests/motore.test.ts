import { conTurni } from './aiuti/turni';
import { deflateSync, crc32 } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/scultura+api';
import type { Allegato, Opera } from '@/lib/opere';
import { CODICE, FOTO, LATI } from '@/server/scultura';

/**
 * Il contratto con il motore 3D (`contratto-scultura.json`, copia identica nell'altro progetto) e il percorso intero contro il motore
 * avviato davvero, con la sola scheda video finta: app → rotta → motore → file → modello letto. Il secondo gruppo gira solo con
 * MOTORE_PROVA=http://127.0.0.1:porta. Nessuna credenziale, foto sintetica.
 */
const CONTRATTO = JSON.parse(readFileSync('tests/dati/contratto-scultura.json', 'utf8')), MOTORE = process.env.MOTORE_PROVA;
const disco = vi.hoisted(() => ({ m: new Map<string, any>(), foto: '' }));
vi.mock('@/lib/api', () => ({
  ErroreRete: class extends Error { constructor(m: string, readonly codice = 'rete') { super(m); } },
  chiama: async (_: string, { body }: any) => {
    const r = await manda(JSON.parse(body)); if (r.ok) return r;
    const { ErroreRete } = await import('@/lib/api'), e = await r.json(); throw new (ErroreRete as any)(e.errore ?? e.messaggio ?? 'no', e.codice ?? String(r.status));
  },
}));
vi.mock('@/lib/allegati', () => ({ perScultura: async () => disco.foto }));
vi.mock('@/lib/immagini', () => ({
  attendi: async (r: any) => r,
  db: async () => ({ transaction: () => ({ objectStore: () => ({ get: (k: string) => disco.m.get(k), put: (v: any, k: string) => { disco.m.set(k, structuredClone(v)); }, delete: (k: string) => { disco.m.delete(k); }, count: () => 1 }) }) }),
}));
const manda = (corpo: object) => POST(new Request('http://app/api/scultura', { method: 'POST', body: JSON.stringify(corpo), headers: { authorization: 'Bearer t' } }));

/** Un quadrato rosso su fondo chiaro, oppure tutto rosso: PNG scritto a mano. */
function png(lato: number, pieno = false): string {
  const righe = Buffer.alloc(lato * (lato * 3 + 1), 245);
  for (let y = 0; y < lato; y++) { righe[y * (lato * 3 + 1)] = 0; for (let x = 0; x < lato; x++) if (pieno || (x > lato * 0.3 && x < lato * 0.7 && y > lato * 0.2 && y < lato * 0.8)) righe.set([170, 60, 40], y * (lato * 3 + 1) + 1 + x * 3); }
  const pezzo = (tipo: string, d: Buffer) => { const c = Buffer.concat([Buffer.from(tipo), d]), n = Buffer.alloc(4), k = Buffer.alloc(4); n.writeUInt32BE(d.length); k.writeUInt32BE(crc32(c)); return Buffer.concat([n, c, k]); };
  const testa = Buffer.alloc(13); testa.writeUInt32BE(lato, 0); testa.writeUInt32BE(lato, 4); testa.set([8, 2, 0, 0, 0], 8);
  return `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), pezzo('IHDR', testa), pezzo('IDAT', deflateSync(righe)), pezzo('IEND', Buffer.alloc(0))]).toString('base64')}`;
}

const registro = new Map<string, string>();
let avviati: any[], esterne: string[];
beforeEach(() => {
  registro.clear(); disco.m.clear(); disco.foto = png(300); avviati = []; esterne = [];
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', MOTORE_3D: 'acceso', HF_TOKEN_3D: 'finta', HF_SPAZIO_3D: 'prova/motore' })) vi.stubEnv(k, v);
  const vera = globalThis.fetch;
  vi.stubGlobal('fetch', conTurni(async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: '2026-01-01' });
    if (url.endsWith('prenota_uso')) return Response.json('ok');
    if (url.endsWith('prenota_modello')) return Response.json('hf-officina');
    if (url.endsWith('prenota_scultura')) { const a = JSON.parse(String(init.body)), v = registro.get(a.p_codice); if (v) return Response.json(v === a.p_impronta ? 'gia' : 'diverso'); registro.set(a.p_codice, a.p_impronta); return Response.json(`nuovo:${crypto.randomUUID()}`); }
    if (url.endsWith('segna_scultura')) return Response.json(null);
    if (url.endsWith('/whoami-v2')) return Response.json({ id: 'i', name: 'prova', isPro: false, canPay: false });
    if (url.endsWith('/spaces/prova/motore/runtime')) return Response.json({ stage: 'RUNNING', hardware: { current: 'zero-a10g', requested: 'zero-a10g' } });
    if (url.endsWith('/spaces/prova/motore')) return Response.json({ id: 'prova/motore', private: true, host: 'https://prova-motore.hf.space' });
    if (url.startsWith('https://prova-motore.hf.space/')) {
      if (url.endsWith('/call/avvia')) avviati.push(JSON.parse(String(init.body)).data);
      return MOTORE ? vera(url.replace('https://prova-motore.hf.space', MOTORE), init) : Response.json({ event_id: 'ev-12345678' });
    }
    esterne.push(url); throw new Error('rete vietata');
  }));
  return () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); };
});
const COD = 'k'.repeat(48), avvia = (extra: object = {}) => manda({ azione: 'avvia', codice: COD, foto: disco.foto, altezza_mm: 80, dettaglio: 'bozza', seme: 1, ...extra });

describe('contratto con il motore 3D', () => {
  it('codici, foto e limiti sono quelli scritti', async () => {
    expect(CODICE.source).toBe(CONTRATTO.codice);
    for (const t of CONTRATTO.foto.tipi) expect(FOTO.test(`data:${t};base64,AAAA`)).toBe(true);
    for (const t of ['image/webp', 'image/heic', 'image/svg+xml']) expect(FOTO.test(`data:${t};base64,AAAA`)).toBe(false);
    const o = CONTRATTO.opzioni;
    for (const x of [{ altezza_mm: o.altezza_mm[0] }, { altezza_mm: o.altezza_mm[1] }, { seme: o.seme[0] }, { seme: o.seme[1] }, ...o.dettaglio.map((dettaglio: string) => ({ dettaglio }))]) { registro.clear(); if (!MOTORE) expect((await avvia(x)).status, JSON.stringify(x)).toBe(200); }
    for (const x of [{ altezza_mm: o.altezza_mm[0] - 1 }, { altezza_mm: o.altezza_mm[1] + 1 }, { seme: o.seme[1] + 1 }, { seme: -1 }, { dettaglio: 'massimo' }, { foto: `data:image/png;base64,${'A'.repeat(CONTRATTO.foto.caratteri_massimi)}` }]) expect((await avvia(x)).status).toBe(400);
  });
  it.skipIf(MOTORE)('manda i tre dati nell’ordine e con i nomi scritti', async () => {
    await avvia(); expect(avviati[0]).toHaveLength(CONTRATTO.chiamate.avvia.length); expect(avviati[0][0]).toBe(COD); expect(FOTO.test(avviati[0][1])).toBe(true);
    expect(Object.keys(avviati[0][2]).sort()).toEqual(Object.keys(CONTRATTO.opzioni).sort()); expect(avviati[0][2].base_piatta).toBe(CONTRATTO.opzioni.base_piatta);
  });
  it('il server e l’app usano gli stessi stati, peso massimo e scadenza', () => {
    const server = readFileSync('src/server/scultura.ts', 'utf8'), app = readFileSync('src/lib/scultura.ts', 'utf8');
    expect(LATI).toEqual({ minimo: CONTRATTO.foto.lato_minimo_px, massimo: CONTRATTO.foto.lato_massimo_px });
    for (const s of CONTRATTO.stati) expect(server).toContain(`'${s}'`);
    expect(Number(/MASSIMO = ([\de]+)/.exec(server)?.[1])).toBe(CONTRATTO.file.byte_massimi);
    // L'app smette di sperarci poco prima che il motore cancelli.
    const minuti = Number(/SCADE = (\d+) \* 60_000/.exec(app)?.[1]); expect(minuti * 60).toBeLessThan(CONTRATTO.scadenza_s); expect(minuti * 60).toBeGreaterThan(CONTRATTO.scadenza_s * 0.8);
  });
});

describe.runIf(MOTORE)('percorso intero con il motore vero, scheda video finta', () => {
  const O = { tipo: 'scultura', titolo: 'vaso', corpo: 'altezza 80' } as Opera, foto = (id: string): Allegato => ({ id, tipo: 'immagine', nome: 'x.png', scheda: '' });
  const app = async () => { const m = await import('@/lib/scultura'); m.RITMO.esito = 300; return m; };
  it('dalla foto al modello, in millimetri', async () => {
    const { scolpisci } = await app(), passi: string[] = [], l = await scolpisci(foto('a'), O, { altezza: 80, dettaglio: 'bozza', seme: 1 }, (p) => passi.push(p), new AbortController().signal);
    expect(passi).toEqual(['invio', 'lavoro', 'ritiro']); expect(l.rapporto).toMatchObject({ chiuso: true, pezzi: 1 }); expect(l.rapporto!.dimensioni[2]).toBeCloseTo(80, 1); expect(l.rapporto!.volume).toBeGreaterThan(1000);
    const { leggiMaglia } = await import('@/solido/scultura'), { misureDi } = await import('@/solido/importa'), m = misureDi(leggiMaglia(l.maglia!) as any) as any;
    expect(JSON.stringify(m)).toMatch(/(80|79\.99|80\.0)/); expect(esterne).toEqual([]);
  }, 60_000);
  it('due modelli insieme: il secondo aspetta il turno e arriva', async () => {
    const { scolpisci } = await app(), via = (id: string) => scolpisci(foto(id), O, { altezza: 50, dettaglio: 'bozza', seme: 2 }, () => {}, new AbortController().signal);
    const [x, y] = await Promise.all([via('b'), via('c')]); expect(x.codice).not.toBe(y.codice); expect(x.maglia!.length).toBeGreaterThan(1000); expect(y.maglia!.length).toBeGreaterThan(1000);
  }, 90_000);
  it('lo stesso codice due volte: un solo lavoro', async () => {
    const codice = 'z'.repeat(48); const r = await Promise.all([avvia({ codice }), avvia({ codice })]); expect(r.map((x) => x.status)).toEqual([200, 200]);
    const { biglietto } = await r[0].json(); let e: any; const inizio = Date.now(); do { await new Promise((ok) => setTimeout(ok, 300)); e = await (await manda({ azione: 'esito', codice, biglietto })).json(); } while (e.stato === 'lavoro'); expect(e.stato).toBe('pronto'); expect(Date.now() - inizio).toBeLessThan(20_000);
  }, 60_000);
  it('gli errori del motore arrivano con parole nostre, poi non resta nulla in sospeso', async () => {
    const { scolpisci } = await app(); disco.foto = png(300, true);
    await expect(scolpisci(foto('d'), O, { altezza: 50, dettaglio: 'bozza', seme: 1 }, () => {}, new AbortController().signal)).rejects.toThrow(/sfondo|oggetto/); expect(disco.m.size).toBe(0);
    const sconosciuto = await avvia({ codice: 'q'.repeat(48) }).then((r) => r.json()); expect((await manda({ azione: 'ritira', codice: 'w'.repeat(48), biglietto: sconosciuto.biglietto })).status).toBe(403);
  }, 60_000);
});
