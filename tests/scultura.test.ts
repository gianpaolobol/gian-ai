import { conTurni } from './aiuti/turni';
import { createHash } from 'node:crypto';
import { gzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as ACCOUNT } from '@/app/api/account+api';
import { POST } from '@/app/api/scultura+api';
import { comandoScultura, leggiOrdine } from '@/lib/scultura';
import { conAllegato, leggiOpere, type Allegato } from '@/lib/opere';
import { capacitaDi, operaGuasta } from '@/server/capacita';
import { guidaApp } from '@/server/guida';
import { biglietto, pulisciFoto } from '@/server/scultura';
import { FOTO_DA_CHIEDERE, SCULTURA_SPENTA, destinoFoto } from '@/lib/scultura-comando';
import { POST as CHAT } from '@/app/api/chat+api';
import { leggiMaglia } from '@/solido/scultura';
import { stl } from '@/solido/esporta';
import { leggiStl, misureDi } from '@/solido/importa';

vi.mock('@/lib/api', () => ({ chiama: vi.fn() }));
const MAGLIA = Buffer.from(readFileSync('tests/dati/maglia-officina.b64', 'utf8'), 'base64');
const CODICE = 'c'.repeat(48), FINTE = JSON.parse(readFileSync('tests/dati/foto.json', 'utf8')) as Record<'pulita' | 'conDati' | 'png', string>, FOTO = FINTE.pulita;
let chiamate: { url: string; metodo: string; corpo: any; chiave: string | null; rinvio?: string }[] = [], email = 'io@x.it';
let lento = 0, prenotazioni = 0, registro: Record<string, { impronta: string; stato: string; fino: number; ripresa?: boolean; tentativo?: string }> = {}, conto: any, spazio: any, scheda: any, maglia: () => Response, eventi: Record<string, any>, prenotato: string | null, codici: Record<string, number>;
const evento = (v: unknown, tipo = 'complete') => `event: heartbeat\ndata: null\n\nevent: ${tipo}\ndata: ${JSON.stringify(v)}\n\n`;
beforeEach(() => {
  lento = 0; registro = {}; prenotazioni = 0; chiamate = []; email = 'io@x.it'; maglia = () => new Response(MAGLIA); scheda = { id: 'Gian_P/Officina-3D', private: true, host: 'https://gian-p-officina-3d.hf.space' }; conto = { id: 'id-1', name: 'Gian_P', isPro: false, canPay: false }; spazio = { stage: 'RUNNING', hardware: { current: 'zero-a10g', requested: 'zero-a10g' } }; prenotato = 'hf-officina'; codici = {};
  eventi = { esito: [{ stato: 'pronto', secondi: 3, byte: 9, rapporto: { dimensioni: [40, 30, 60], volume: 72_000, triangoli: 12, pezzi: 1, chiuso: true, tempi_s: { scheda_video: 21.4 }, segreto: 'x' } }], file: [{ path: `/tmp/officina-a1/${CODICE}.maglia`, url: 'https://cattivo.example/x' }] };
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', MOTORE_3D: 'acceso', HF_TOKEN_3D: 'chiave-hf', HF_SPAZIO_3D: 'Gian_P/Officina-3D' })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', conTurni(async (url: string, init: RequestInit = {}) => {
    const h = new Headers(init.headers), via = url.replace('https://gian-p-officina-3d.hf.space/gradio_api', 'S').replace('https://huggingface.co/api', 'H');
    chiamate.push({ url: via, metodo: init.method ?? 'GET', corpo: init.body && JSON.parse(String(init.body)), chiave: h.get('authorization'), rinvio: init.redirect });
    const guasto = Object.entries(codici).find(([k]) => via.includes(k)); if (guasto) return new Response('', { status: guasto[1] });
    if (via.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' });
    if (via.endsWith('prenota_uso')) return Response.json('ok');
    if (via.endsWith('prenota_modello')) return Response.json(prenotato);
    if (via.endsWith('prenota_scultura')) { const a = JSON.parse(String(init.body)), v = registro[a.p_codice]; if (v) { if (v.impronta !== a.p_impronta) return Response.json('diverso'); if (v.stato === 'avviato') return Response.json('gia'); if (v.fino > Date.now()) return Response.json('attendi'); v.stato = 'invio'; v.fino = Date.now() + 60_000; v.ripresa = true; v.tentativo = crypto.randomUUID(); return Response.json(`riprova:${v.tentativo}`); } if (!prenotato) return Response.json('esaurito'); prenotazioni++; registro[a.p_codice] = { impronta: a.p_impronta, stato: 'invio', fino: Date.now() + 60_000, tentativo: crypto.randomUUID() }; return Response.json(`nuovo:${registro[a.p_codice].tentativo}`); }
    // Come nella 0011: una ripresa si usa una volta, finché il lavoro è ancora suo.
    if (via.endsWith('riprendi_scultura')) { const a = JSON.parse(String(init.body)), v = registro[a.p_codice], si = Boolean(v && v.tentativo === a.p_tentativo && v.stato === 'invio' && v.ripresa && v.fino > Date.now()); if (si) Object.assign(v, { ripresa: false, fino: Date.now() + 60_000 }); return Response.json(si); }
    if (via.endsWith('segna_scultura')) { const a = JSON.parse(String(init.body)); if (registro[a.p_codice]?.tentativo !== a.p_tentativo) return Response.json(null); if (a.p_esito === 'rifiutato') delete registro[a.p_codice]; else if (registro[a.p_codice]) Object.assign(registro[a.p_codice], { stato: a.p_esito, fino: Date.now() + 15_000 }); return Response.json(null); }
    if (via === 'H/whoami-v2') return Response.json(conto);
    if (via === 'H/spaces/Gian_P/Officina-3D/runtime') return Response.json(spazio);
    if (via === 'H/spaces/Gian_P/Officina-3D') return Response.json(scheda);
    if (via === 'S/info') return Response.json({});
    if (lento && via === 'S/call/avvia') await new Promise((ok) => setTimeout(ok, lento));
    const m = /^S\/call\/(\w+)(\/ev-12345678)?$/.exec(via);
    if (m) return m[2] ? new Response(evento(eventi[m[1]])) : Response.json({ event_id: 'ev-12345678' });
    if (via === `S/file=/tmp/officina-a1/${CODICE}.maglia`) return maglia();
    throw new Error(`rete vietata: ${url}`);
  }));
});
/** Il conto finto, come lo riassume il server. */
const CONTO = createHash('sha256').update('id-1|Gian_P').digest('base64url').slice(0, 22);
const B = (utente = '00000000-0000-4000-8000-0000000000aa', codice = CODICE, quando = Date.now()) => biglietto('s', utente, codice, CONTO, quando);
const manda = (corpo: object) => POST(new Request('http://app/api/scultura', { method: 'POST', body: JSON.stringify(corpo), headers: { authorization: 'Bearer t' } }));
const chiedi = async (corpo: object) => { const r = await manda(corpo); return { http: r.status, ...(await r.json()) }; };
const avvia = (extra: object = {}) => chiedi({ azione: 'avvia', codice: CODICE, foto: FOTO, altezza_mm: 80, dettaglio: 'normale', seme: 1, ...extra });
/** Come l'app: la ripresa di un lavoro sconosciuto al motore si fa in due richieste. */
const riprendi = async () => { const r = await avvia(); return typeof r.continua === 'string' ? avvia({ continua: r.continua }) : r; };
const partite = () => chiamate.filter((c) => c.url === 'S/call/avvia');

describe('avvio', () => {
  it('controlla il conto, prenota e manda la foto', async () => {
    expect(await avvia()).toMatchObject({ http: 200, stato: 'lavoro', biglietto: expect.stringMatching(/^\d{13}\.[\w-]{22}\.[\w-]{43}$/) });
    expect(partite()[0].corpo).toEqual({ data: [CODICE, FOTO, { altezza_mm: 80, dettaglio: 'normale', seme: 1, base_piatta: true }] });
    expect(chiamate.length).toBeLessThanOrEqual(10);
    // La chiave va solo a Hugging Face e non segue mai un rinvio.
    for (const c of chiamate) { const hf = /^[HS]\//.test(c.url); expect(c.chiave === 'Bearer chiave-hf', c.url).toBe(hf); if (hf) expect(c.rinvio).toBe('manual'); }
  });
  it('se il conto o la scheda non sono certamente gratuiti la foto non parte', async () => {
    const casi: [any, any][] = [[{ ...conto, isPro: true }, spazio], [{ ...conto, canPay: true }, spazio], [{ name: 'x' }, spazio], [null, spazio], [conto, { stage: 'RUNNING', hardware: { current: 'a10g-small', requested: 'a10g-small' } }], [conto, { stage: 'RUNNING', hardware: { current: 'zero-a10g', requested: 't4-small' } }], [conto, { stage: 'RUNNING' }], [conto, { stage: 'RUNNING', hardware: { current: null, requested: 'zero-a10g' } }], [conto, {}]];
    for (const [c, s] of casi) { conto = c; spazio = s; const r = await avvia(); expect(r.http, JSON.stringify([c, s])).toBe(503); }
    codici = { whoami: 500 }; conto = { name: 'Gian_P', isPro: false, canPay: false }; spazio = { stage: 'RUNNING', hardware: { current: 'zero-a10g' } }; expect((await avvia()).codice).toBe('costo');
    codici = { whoami: 302 }; expect((await avvia()).codice).toBe('costo');
    expect(partite()).toHaveLength(0); expect(chiamate.some((c) => c.url.includes('prenota_'))).toBe(false);
  });
  it('se lo Space è pubblico, di altri o altrove la foto non parte', async () => {
    const giusta = scheda; for (const s of [{ ...giusta, private: false }, { ...giusta, private: undefined }, { ...giusta, id: 'altro/spazio' }, { ...giusta, host: 'https://male.example' }, null]) { scheda = s; expect((await avvia()).codice, JSON.stringify(s)).toBe('riservatezza'); }
    scheda = giusta; conto = { ...conto, name: 'altro' }; expect((await avvia()).codice).toBe('riservatezza'); conto = { ...conto, name: 'Gian_P' }; for (const host of [undefined, null, '', 'http://gian-p-officina-3d.hf.space', 'gian-p-officina-3d.hf.space', 'https://gian-p-officina-3d.hf.space.male.example', 5]) { scheda = { ...giusta, host }; expect((await avvia()).codice, String(host)).toBe('riservatezza'); }
    expect(partite()).toHaveLength(0); scheda = giusta; expect((await avvia()).http).toBe(200);
    expect(partite()).toHaveLength(1); expect(JSON.stringify(chiamate.filter((c) => c.url !== 'S/call/avvia'))).not.toContain(FOTO.slice(30, 80));
  });
  it('sveglia lo Space addormentato senza consumare nulla', async () => {
    for (const stage of ['SLEEPING', 'APP_STARTING', 'BUILDING']) { chiamate = []; spazio = { stage, hardware: { current: null, requested: 'zero-a10g' } }; expect((await avvia()).stato).toBe('accensione'); expect(chiamate.some((c) => c.url === 'S/info')).toBe(stage === 'SLEEPING'); }
    expect(partite()).toHaveLength(0); expect(chiamate.some((c) => c.url.includes('prenota_'))).toBe(false);
    spazio = { stage: 'PAUSED' }; expect((await avvia()).codice).toBe('spento');
  });
  it('quota finita o motore muto: l’uso torna indietro', async () => {
    prenotato = null; expect((await avvia()).http).toBe(429); expect(partite()).toHaveLength(0); expect(registro).toEqual({});
    prenotato = 'hf-officina'; for (const http of [400, 422, 429]) { codici = { 'S/call/avvia': http }; expect((await avvia()).codice).toBe('rifiuto'); expect(chiamate.at(-1)!).toMatchObject({ url: 'http://db/rest/v1/rpc/segna_scultura', corpo: { p_esito: 'rifiutato', p_secondi: expect.any(Number) } }); } expect(registro).toEqual({});
  });
  it('spento finché MOTORE_3D non dice «acceso»: con le chiavi presenti nessuna azione tocca Hugging Face', async () => {
    const b = await B();
    for (const v of ['', 'si', 'true', '1', 'Acceso']) { vi.stubEnv('MOTORE_3D', v); chiamate = []; for (const c of [{ azione: 'avvia', codice: CODICE, foto: FOTO, altezza_mm: 80, dettaglio: 'normale', seme: 1 }, { azione: 'esito', codice: CODICE, biglietto: b }, { azione: 'ritira', codice: CODICE, biglietto: b }]) expect(await chiedi(c), v).toMatchObject({ http: 503, codice: 'spento' }); expect(chiamate.map((c) => c.url)).toEqual(Array(3).fill('http://db/auth/v1/user')); }
  });
  it('solo il proprietario, solo se collegato, solo richieste sensate', async () => {
    for (const c of [{ codice: 'corto' }, { codice: '../'.repeat(10) }, { foto: 'http://x/y.jpg' }, { foto: 'data:image/svg+xml;base64,AAAA' }, { altezza_mm: 2 }, { altezza_mm: '80' }, { dettaglio: 'max' }, { seme: 1.5 }, { azione: 'altro' }]) expect((await avvia(c)).http, JSON.stringify(c)).toBe(400);
    email = 'amica@x.it'; expect((await avvia()).http).toBe(403); expect((await chiedi({ azione: 'esito', codice: CODICE, biglietto: await B() })).http).toBe(403);
    email = 'io@x.it'; vi.stubEnv('HF_TOKEN_3D', ''); expect((await avvia()).codice).toBe('spento');
    vi.stubEnv('HF_TOKEN_3D', 'k'); vi.stubEnv('HF_SPAZIO_3D', 'evil.com/a/b'); expect((await avvia()).codice).toBe('spento');
    expect(chiamate.every((c) => c.url.endsWith('/auth/v1/user'))).toBe(true);
  });
});
describe('seguire e ritirare', () => {
  it('senza il biglietto di quel lavoro la chiave non va da nessuna parte', async () => {
    const altro = 'd'.repeat(48);
    for (const b of [undefined, '', 5, 'x', await B('altro'), await B('00000000-0000-4000-8000-0000000000aa', altro), await B('00000000-0000-4000-8000-0000000000aa', CODICE, Date.now() - 3_700_000), `${Date.now() + 9e6}.${'a'.repeat(22)}.${'a'.repeat(43)}`, (await B()).replace(/^\d{13}/, String(Date.now() + 9e7))]) for (const azione of ['esito', 'ritira']) { chiamate = []; expect((await chiedi({ azione, codice: CODICE, biglietto: b })).codice, `${azione} ${b}`).toBe('biglietto'); expect(chiamate.every((c) => c.url.startsWith('http://db'))).toBe(true); }
    const b = await B(); vi.stubEnv('HF_SPAZIO_3D', 'altro/spazio'); expect((await chiedi({ azione: 'esito', codice: CODICE, biglietto: b })).codice).toBe('biglietto');
  });
  it('un rinvio o il file di un altro lavoro si rifiutano', async () => {
    codici = { 'S/file=': 302 }; expect((await manda({ azione: 'ritira', codice: CODICE, biglietto: await B() })).status).toBe(502); codici = {};
    eventi.file = [{ path: `/tmp/officina-a1/${'d'.repeat(48)}.maglia` }]; expect((await manda({ azione: 'ritira', codice: CODICE, biglietto: await B() })).status).toBe(502);
  });
  it('l’esito passa ripulito', async () => {
    const r = await chiedi({ azione: 'esito', codice: CODICE, biglietto: await B() });
    expect(r).toEqual({ http: 200, stato: 'pronto', rapporto: { dimensioni: [40, 30, 60], volume: 72_000, triangoli: 12, pezzi: 1, chiuso: true, guscio: false, secondi: 21.4 } });
    eventi.esito = [{ stato: 'quota', messaggio: 'finiti' }]; expect(await chiedi({ azione: 'esito', codice: CODICE, biglietto: await B() })).toEqual({ http: 200, stato: 'quota', messaggio: 'finiti' });
    eventi.esito = [{ stato: 'boh' }]; expect((await chiedi({ azione: 'esito', codice: CODICE, biglietto: await B() })).http).toBe(502);
  });
  it('ritira il file dal nostro Space, qualunque indirizzo dica la risposta', async () => {
    const r = await manda({ azione: 'ritira', codice: CODICE, biglietto: await B() }); expect(r.status).toBe(200); expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array(MAGLIA));
    expect(chiamate.some((c) => c.url.includes('cattivo'))).toBe(false);
    for (const path of ['/etc/passwd', '/tmp/../etc/x.maglia', '/tmp/a/x.stl', 5]) { eventi.file = [{ path }]; expect((await manda({ azione: 'ritira', codice: CODICE, biglietto: await B() })).status).toBe(502); }
  });
});
it('un file che non finisce mai si ferma a 25 MB, anche senza dichiarare quanto è grande', async () => {
  let dati = 0; maglia = () => new Response(new ReadableStream({ pull(c) { dati += 1e6; c.enqueue(new Uint8Array(1e6)); } }));
  /* prima arrivava un file a metà, ora un errore */ const r = await manda({ azione: 'ritira', codice: CODICE, biglietto: await B() }); expect(r.status).toBe(502); expect((await r.arrayBuffer()).byteLength).toBeLessThan(500); expect(dati).toBeLessThan(30e6);
});
describe('maglia scritta da Officina 3D', () => {
  it('si legge uguale e si esporta', () => {
    const m = leggiMaglia(new Uint8Array(MAGLIA)); expect(misureDi(m).map(Math.round)).toEqual([40, 30, 60]); expect(m.triangoli.length).toBe(36);
    expect(misureDi(leggiStl(stl(m))).map(Math.round)).toEqual([40, 30, 60]);
  });
  it('rovinata o gonfiata si rifiuta', () => {
    const b = new Uint8Array(MAGLIA), testa = (v: number, t: number, n: number) => { const d = new Uint8Array(n); d.set([79, 51, 68, 49]); new DataView(d.buffer).setUint32(4, v, true); new DataView(d.buffer).setUint32(8, t, true); return gzipSync(d); };
    for (const x of [b.slice(0, 40), new Uint8Array(5), testa(9, 9, 20), testa(0, 0, 12), gzipSync(new Uint8Array(61e6))]) expect(() => leggiMaglia(x)).toThrow('rovinato');
    const d = new Uint8Array(12 + 12 + 12); d.set([79, 51, 68, 49]); const v = new DataView(d.buffer); v.setUint32(4, 1, true); v.setUint32(8, 1, true); v.setUint32(24, 7, true); expect(() => leggiMaglia(gzipSync(d))).toThrow('rovinato');
  });
});
describe('richiesta riconosciuta senza AI', () => {
  const foto: Allegato = { id: 'a1', tipo: 'immagine', nome: 'melograno.jpg', scheda: 'Immagine 10 x 10 pixel.' };
  it('oggetto intero', () => {
    for (const [t, h] of [['Fai il modello 3D di questa foto, alto 12 cm', 120], ['trasformala in 3D', 100], ['Crea una statuetta alta 80 mm', 80], ['Vorrei un modello tridimensionale di questo oggetto', 100], ['fammi una scultura a tutto tondo alta 7,5 cm', 75]] as const) {
      const r = comandoScultura(t, foto)!; expect(r, t).toBeTruthy(); const { opere } = leggiOpere(r); expect(opere).toHaveLength(1); expect(opere[0].tipo).toBe('scultura'); expect(leggiOrdine(opere[0].corpo)).toEqual({ altezza: h, dettaglio: 'normale', seme: 1 });
    }
  });
  it('ciò che l’app fa già sul dispositivo non manda la foto fuori', () => {
    for (const t of ['Fammi un STL del logo in rilievo', 'crea una litofania in 3D', 'bassorilievo 3D della foto', 'un portachiavi 3D con questa sagoma', 'estrudi il contorno in 3D', 'scatola 3D con questa scritta', 'Come si fa un modello 3D?', 'Cosa vedi?', 'modello 3D con un foro da 5 mm']) expect(comandoScultura(t, foto), t).toBeNull();
    expect(comandoScultura('crea un modello 3D', null)).toBeNull(); expect(comandoScultura('modello 3D', { ...foto, tipo: 'disegno' })).toBeNull();
  });
  it('nessuna AI può preparare o continuare questo riquadro', () => {
    const blocco = '<<<SCULTURA X\naltezza 10\n<<<FINE'; expect(operaGuasta(blocco)).toContain('solo l’app'); expect(capacitaDi(['fallo più bello'], blocco)).toBeNull();
    expect(leggiOrdine('altezza 1e9\ndettaglio boh\nvariante -3')).toEqual({ altezza: 100, dettaglio: 'normale', seme: 1 });
    expect(conAllegato('x', foto)).toContain('immagine');
  });
});
describe('un lavoro, una prenotazione, una spedizione', () => {
  const passa = () => { registro[CODICE].fino = 0; };
  it('dieci avvii insieme: spedisce uno solo, gli altri aspettano; poi nessuno rimanda la foto', async () => {
    lento = 80; const r = await Promise.all(Array.from({ length: 10 }, () => avvia())); expect(r.map((x) => x.stato).sort()).toEqual([...Array(9).fill('attesa'), 'lavoro']); expect(partite()).toHaveLength(1); expect(prenotazioni).toBe(1);
    chiamate = []; expect((await avvia()).biglietto).toBeTruthy(); expect(partite()).toHaveLength(0); expect(chiamate.length).toBeLessThanOrEqual(10);
  });
  it('errore dell’intermediario dopo che il motore ha accettato: si chiede al motore, senza rispedire', async () => {
    for (const http of [200, 500, 502, 504]) {
      registro = {}; prenotazioni = 0; chiamate = []; codici = { 'S/call/avvia': http }; expect((await avvia()).codice, String(http)).toBe('motore'); expect(registro[CODICE].stato).toBe('ignoto'); codici = {};
      expect((await avvia()).stato).toBe('attesa'); passa(); chiamate = []; eventi.esito = [{ stato: 'lavoro', secondi: 1 }]; expect((await avvia()).stato).toBe('lavoro'); expect(partite()).toHaveLength(0); expect(prenotazioni).toBe(1); expect(chiamate.length).toBeLessThanOrEqual(10);
    }
  });
  it('se il motore non ne sa nulla la foto riparte, una volta sola e senza un’altra prenotazione', async () => {
    codici = { 'S/call/avvia': 502 }; await avvia(); codici = {}; passa(); chiamate = []; eventi.esito = [{ stato: 'sconosciuto', secondi: 0 }];
    lento = 80; const r = await Promise.all([riprendi(), riprendi(), riprendi()]); expect(r.map((x) => x.stato).sort()).toEqual(['attesa', 'attesa', 'lavoro']); expect(partite()).toHaveLength(1); expect(prenotazioni).toBe(1);
  });
  it('la ripresa rifiutata dal motore restituisce i secondi, entro dieci richieste per volta; senza la prima tappa non parte nulla', async () => {
    codici = { 'S/call/avvia': 502 }; await avvia(); codici = {}; passa(); eventi.esito = [{ stato: 'sconosciuto', secondi: 0 }]; chiamate = []; const { continua } = await avvia(); expect(partite()).toHaveLength(0); expect(chiamate.length).toBeLessThanOrEqual(8);
    for (const x of [{ continua: 'x' }, { continua: 7 }, { continua, seme: 2 }, { continua, foto: FINTE.png }]) { chiamate = []; expect((await avvia(x)).stato).toBe('attesa'); expect(partite()).toHaveLength(0); expect(chiamate.some((c) => c.url.endsWith('segna_scultura'))).toBe(false); }
    chiamate = []; codici = { 'S/call/avvia': 422 }; expect((await avvia({ continua })).codice).toBe('rifiuto'); expect(chiamate.find((c) => c.url.endsWith('segna_scultura'))!.corpo).toMatchObject({ p_esito: 'rifiutato', p_secondi: 30 }); expect(registro[CODICE]).toBeUndefined(); expect(chiamate.length).toBeLessThanOrEqual(8); codici = {}; expect((await avvia()).stato).toBe('lavoro'); expect(prenotazioni).toBe(2);
    const ora = Date.now(); vi.spyOn(Date, 'now').mockImplementation(() => ora + 46_000); chiamate = []; expect((await avvia({ continua })).stato).toBe('attesa'); expect(partite()).toHaveLength(0);
  });
  // Rilievo di Dot sulla PR 44: la stessa tappa, ancora valida, arriva due volte.
  const tappa = async () => { codici = { 'S/call/avvia': 502 }; await avvia(); codici = {}; passa(); eventi.esito = [{ stato: 'sconosciuto', secondi: 0 }]; const { continua } = await avvia(); expect(typeof continua).toBe('string'); chiamate = []; return continua as string; };
  it('la stessa tappa mandata insieme da più schede spedisce una foto sola', async () => {
    const continua = await tappa(); lento = 80; const r = await Promise.all(Array.from({ length: 5 }, () => avvia({ continua }))); expect(r.map((x) => x.stato).sort()).toEqual([...Array(4).fill('attesa'), 'lavoro']); expect(partite()).toHaveLength(1); expect(prenotazioni).toBe(1); expect(registro[CODICE].stato).toBe('avviato');
  });
  for (const [come, http, stato] of [['un sì', 0, 'avviato'], ['un rifiuto con i secondi restituiti', 422, undefined], ['una risposta persa', 502, 'ignoto']] as const) it(`la stessa tappa ripetuta dopo ${come} non spedisce più e non tocca nulla`, async () => {
    const continua = await tappa(); codici = http ? { 'S/call/avvia': http } : {}; await avvia({ continua }); codici = {}; expect(registro[CODICE]?.stato).toBe(stato); expect(chiamate.length).toBeLessThanOrEqual(8);
    const era = JSON.stringify(registro); chiamate = []; expect((await avvia({ continua })).stato).toBe('attesa'); expect(partite()).toHaveLength(0); expect(chiamate.some((c) => c.url.endsWith('segna_scultura'))).toBe(false); expect(JSON.stringify(registro)).toBe(era);
  });
  it('la tappa vecchia non entra in una prenotazione nuova che sta spedendo', async () => {
    const continua = await tappa(); codici = { 'S/call/avvia': 422 }; await avvia({ continua }); codici = {}; chiamate = []; lento = 80; const nuova = avvia(); await new Promise((r) => setTimeout(r, 20)); const [a, b] = await Promise.all([nuova, avvia({ continua })]); expect([a.stato, b.stato]).toEqual(['lavoro', 'attesa']); expect(partite()).toHaveLength(1); expect(prenotazioni).toBe(2);
  });
  // Secondo rilievo di Dot: la tappa di prima, ancora valida, trovava aperta la ripresa di dopo e spediva mentre si chiedeva al motore.
  it('la tappa di un tentativo passato non consuma la ripresa di quello nuovo', async () => {
    const vecchia = await tappa(); codici = { 'S/call/avvia': 502 }; await avvia({ continua: vecchia }); codici = {}; expect(registro[CODICE].stato).toBe('ignoto'); registro[CODICE].fino = 0; chiamate = []; lento = 80;
    const seconda = avvia(); await vi.waitFor(() => expect(registro[CODICE].stato).toBe('invio')); expect((await avvia({ continua: vecchia })).stato).toBe('attesa'); expect(partite()).toHaveLength(0);
    const { continua } = await seconda; expect(typeof continua).toBe('string'); expect(registro[CODICE].ripresa).toBe(true); expect((await avvia({ continua })).stato).toBe('lavoro'); expect(partite()).toHaveLength(1); expect(prenotazioni).toBe(1);
  });
  it('se il motore conosceva già il lavoro, la tappa vecchia non rimanda la foto', async () => {
    const vecchia = await tappa(); codici = { 'S/call/avvia': 502 }; await avvia({ continua: vecchia }); codici = {}; registro[CODICE].fino = 0; chiamate = []; eventi.esito = [{ stato: 'lavoro', secondi: 1 }];
    // Il motore tarda a rispondere: è il momento in cui la tappa vecchia trovava aperta la ripresa nuova.
    const vera = globalThis.fetch; let rilascia!: () => void, chiesto = false; const ferma = new Promise<void>((r) => { rilascia = r; }); vi.stubGlobal('fetch', async (u: any, i: any) => { if (/\/call\/esito$/.test(String(u))) { chiesto = true; await ferma; } return vera(u, i); });
    const seconda = avvia(); await vi.waitFor(() => expect(chiesto).toBe(true)); expect(registro[CODICE]).toMatchObject({ stato: 'invio', ripresa: true }); expect((await avvia({ continua: vecchia })).stato).toBe('attesa'); rilascia(); expect((await seconda).stato).toBe('lavoro'); expect(partite()).toHaveLength(0);
  });
  it('l’esito tardivo di un tentativo passato non tocca quello di adesso', async () => {
    const vera = globalThis.fetch; let rilascia!: () => void; const ferma = new Promise<void>((r) => { rilascia = r; }); let primo = true; codici = { 'S/call/avvia': 422 };
    vi.stubGlobal('fetch', async (u: any, i: any) => { if (primo && String(u).endsWith('segna_scultura')) { primo = false; await ferma; } return vera(u, i); });
    const lenta = avvia(); await vi.waitFor(() => expect(primo).toBe(false)); codici = {}; registro[CODICE].fino = 0; eventi.esito = [{ stato: 'sconosciuto', secondi: 0 }]; const { continua } = await avvia(); const era = JSON.stringify(registro); rilascia(); await lenta; expect(JSON.stringify(registro)).toBe(era); expect((await avvia({ continua })).stato).toBe('lavoro');
  });
  it('una prenotazione senza il suo tentativo non è un sì', async () => {
    const vera = globalThis.fetch; for (const v of ['nuovo', 'nuovo:', 'nuovo:1', 'riprova', 'riprova:x', `altro:${crypto.randomUUID()}`, null, {}]) { vi.stubGlobal('fetch', (u: any, i: any) => (String(u).endsWith('prenota_scultura') ? Promise.resolve(Response.json(v)) : vera(u, i))); expect((await avvia()).http, JSON.stringify(v)).toBe(503); expect(partite()).toHaveLength(0); }
  });
  it('solo un sì chiaro del database fa spedire', async () => {
    const vera = globalThis.fetch; for (const v of [null, 'true', 1, {}, [true]]) { const continua = await tappa(); vi.stubGlobal('fetch', (u: any, i: any) => (String(u).endsWith('riprendi_scultura') ? Promise.resolve(Response.json(v)) : vera(u, i))); expect((await avvia({ continua })).stato, JSON.stringify(v)).toBe('attesa'); expect(partite()).toHaveLength(0); vi.stubGlobal('fetch', vera); registro = {}; vi.restoreAllMocks(); }
  });
  it('server caduto a metà: finché il turno è preso si aspetta, poi si chiede al motore', async () => {
    await avvia(); Object.assign(registro[CODICE], { stato: 'invio', fino: Date.now() + 9e4 }); expect((await avvia()).stato).toBe('attesa');
    passa(); chiamate = []; eventi.esito = [{ stato: 'lavoro', secondi: 1 }]; expect((await avvia()).stato).toBe('lavoro'); expect(partite()).toHaveLength(0); expect(registro[CODICE].stato).toBe('avviato');
  });
  it('se il motore non risponde alla domanda non si rispedisce', async () => {
    codici = { 'S/call/avvia': 502 }; await avvia(); passa(); chiamate = []; codici = { 'S/call/esito': 502 }; expect((await avvia()).http).toBeGreaterThanOrEqual(502); expect(partite()).toHaveLength(0);
  });
  it('stesso codice con un’altra foto o altre misure: rifiutato', async () => {
    await avvia(); chiamate = []; for (const x of [{ altezza_mm: 81 }, { seme: 2 }, { dettaglio: 'fine' }, { foto: FINTE.png }]) expect((await avvia(x)).codice, JSON.stringify(x).slice(0, 40)).toBe('diverso'); expect(partite()).toHaveLength(0);
  });
  it('se dopo l’avvio cambia qualcosa su Hugging Face, la chiave non raggiunge più lo Space', async () => {
    const b = (await avvia()).biglietto, giusti = { scheda, conto, spazio }, gira = (hardware?: object, stage = 'RUNNING') => ({ spazio: { stage, hardware } });
    const casi: [object, string][] = [[{ scheda: { ...scheda, private: false } }, 'riservatezza'], [{ scheda: { ...scheda, host: 'https://altro.example' } }, 'riservatezza'], [{ scheda: null }, 'riservatezza'], [{ conto: { ...conto, id: 'id-2' } }, 'riservatezza'], [{ conto: { ...conto, name: 'altro' } }, 'riservatezza'], [{ conto: null }, 'costo'], [{ conto: { ...conto, isPro: true } }, 'costo'], [{ conto: { ...conto, canPay: true } }, 'costo'], [{ spazio: null }, 'costo'], [gira(), 'costo'], [gira({ requested: 'zero-a10g' }), 'costo'], [gira({ current: 'zero-a10g', requested: 'a10g-small' }), 'costo'], [gira({ current: 'a10g-small', requested: 'zero-a10g' }), 'costo'], [gira({ current: 'zero-a10g' }), 'costo'], [gira({ current: null, requested: 'zero-a10g' }, 'SLEEPING'), 'motore']];
    for (const [x, codice] of casi) for (const azione of ['esito', 'ritira']) { ({ scheda, conto, spazio } = { ...giusti, ...x } as any); chiamate = []; expect((await chiedi({ azione, codice: CODICE, biglietto: b })).codice, JSON.stringify(x)).toBe(codice); expect(chiamate.some((c) => c.url.startsWith('S/'))).toBe(false); }
    ({ scheda, conto, spazio } = giusti); for (const azione of ['esito', 'ritira']) { chiamate = []; expect((await manda({ azione, codice: CODICE, biglietto: b })).status).toBe(200); expect(chiamate.length).toBeLessThanOrEqual(10); }
  });
});
describe('foto protette', () => {
  it('fuori misura, troncata, con pezzi sconosciuti o senza punti: rifiutata', () => {
    const jpg = Buffer.from(FOTO.split(',')[1], 'base64'), png = Buffer.from(FINTE.png.split(',')[1], 'base64'), J = (b: Buffer) => pulisciFoto(`data:image/jpeg;base64,${b.toString('base64')}`), P = (b: Buffer) => pulisciFoto(`data:image/png;base64,${b.toString('base64')}`);
    const misura = (l: number, h: number) => { const b = Buffer.from(jpg), i = b.indexOf(Buffer.from([0xff, 0xc0])); b.writeUInt16BE(h, i + 5); b.writeUInt16BE(l, i + 7); return b; };
    expect(J(misura(64, 80))).toBeTruthy(); for (const [l, h] of [[63, 80], [4097, 80], [80, 65_000], [0, 80]]) expect(J(misura(l, h)), `${l}x${h}`).toBeNull();
    for (const n of [20, 200, jpg.length - 2, jpg.length - 1]) expect(J(jpg.subarray(0, n)), String(n)).toBeNull();
    expect(J(Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xcc, 0, 4, 1, 1]), jpg.subarray(2)]))).toBeNull(); expect(J(Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xd9])]))).toBeNull();
    const rotto = Buffer.from(png); rotto[rotto.indexOf('IDAT') + 9] ^= 1; expect(P(rotto)).toBeNull(); expect(P(png.subarray(0, 300))).toBeNull(); expect(P(png)).toBeTruthy();
  });
  const testo = (f: string) => Buffer.from(f.split(',')[1], 'base64').toString('latin1');
  it('posizione, telefono e commenti non partono, l’immagine sì', async () => {
    expect(testo(FINTE.conDati)).toContain('TELEFONO-DI-GIAN'); expect(testo(FINTE.png)).toContain('CASA-DI-GIAN'); expect(testo(FINTE.conDati)).toContain('CODA-DI-GIAN');
    for (const f of [FINTE.conDati, FINTE.png]) { chiamate = []; registro = {}; expect((await avvia({ foto: f })).stato).toBe('lavoro'); const t = testo(partite()[0].corpo.data[1]); expect(t).not.toMatch(/GIAN|Exif|eXIf|ICC_|iCCP|JFIF/); expect(t.length).toBeGreaterThan(60); }
    expect(pulisciFoto(FOTO)).toBe(FOTO);
    for (const f of ['data:image/jpeg;base64,AAAA', 'data:image/png;base64,/9j/AAAA', FINTE.png.replace('png', 'jpeg'), FOTO.slice(0, 60)]) { chiamate = []; expect((await avvia({ foto: f })).http).toBe(400); expect(chiamate.every((c) => c.url.startsWith('http://db'))).toBe(true); }
  });
  it('chi chiede un modello 3D non fa vedere la foto alle AI della chat, qualunque cosa mandi l’app', async () => {
    const a: Allegato = { id: 'a1', tipo: 'immagine', nome: 'vaso.jpg', scheda: 'Immagine 10 x 10 pixel.' };
    for (const chi of ['io@x.it', 'amica@x.it']) for (const o of [{}, { modello: 'gemini-lite' }, { web: true, riservata: false }, { rifai: true, precedente: 'GPT-OSS 20B · Groq' }]) {
      email = chi; chiamate = []; const r = await CHAT(new Request('http://app/api/chat', { method: 'POST', body: JSON.stringify({ messaggi: [{ ruolo: 'user', testo: conAllegato('Fai il modello 3D di questa foto, alto 12 cm', a) }], immagine: FOTO, ...o }), headers: { authorization: 'Bearer t' } }));
      expect((await r.json()).testo).toBe(SCULTURA_SPENTA); expect(chiamate.map((c) => c.url)).toEqual(['http://db/auth/v1/user']);
    }
  });
  it('nel dubbio la foto non parte: le parole non bastano, serve il tasto', () => {
    const R = 'Fai il modello 3D di questa foto', lunga = `${'Ti racconto prima la storia di questo oggetto. '.repeat(8)}Vorrei stamparlo in 3D.`;
    for (const d of ['Questa foto è privata', 'Come si fa un modello 3D di questa foto?', 'Fai un modello di questo vaso, alto 12 cm', lunga, 'Quanto costa stamparlo in 3D?']) expect(destinoFoto([d]), d).toBe('chiedi');
    for (const d of ['Descrivi questa foto', 'Cosa vedi nell’immagine?', 'e questa foto com’è?', 'che cos’è?']) expect(destinoFoto([R, d]), d).toBe('chiedi');
    for (const d of ['fallo più alto', 'grazie, e che materiale mi consigli?']) expect(destinoFoto([R, d]), d).toBe('senza');
    // Il tasto vale per quella foto; un divieto scritto dopo torna a chiudere.
    const P = 'Questa foto è privata. Che cos’è?'; expect(destinoFoto([P])).toBe('chiedi'); expect(destinoFoto([P], 1)).toBe('libera'); expect(destinoFoto([P, 'e dove si trova?'], 1)).toBe('libera');
    expect(destinoFoto([P, 'ora non mandarla più a nessuno'], 1)).toBe('vietata'); expect(destinoFoto([P, 'ora non mandarla più a nessuno', 'grazie'], 1)).toBe('vietata'); expect(destinoFoto([P], 9)).toBe('chiedi');
    for (const d of ['Che fungo è?', 'Leggi lo scontrino', 'Traduci il cartello', 'Vettorializza questo logo']) { expect(destinoFoto([d]), d).toBe('chiedi'); expect(destinoFoto([d], 0, true), d).toBe('libera'); }
    expect(destinoFoto(['Che fungo è?', 'e dove cresce?'], 0, true)).toBe('libera'); expect(destinoFoto([P], 0, true)).toBe('chiedi');
  });
  it('un divieto scritto vince su tutto: tasto, permesso generale, stesso messaggio', () => {
    const V = ['Non inviare la foto ad altre AI', 'Questa foto è privata, tienila qui', 'Dimmi che fungo è ma senza mandarla a nessuno', 'Che cos’è? Non mandare questa foto a nessuno.', 'non condividerla', 'Non la mandare a Groq', 'Che fungo è? la foto non deve essere inviata', 'Nessuna AI deve vedere questa foto', 'non farla vedere a nessuno', 'deve restare sul mio telefono', 'mai caricarla da nessuna parte', 'Non voglio che la foto esca dal telefono', 'non usare altre ai', 'Don’t send it to anyone'];
    for (const d of V) for (const q of [[d], ['Che fungo è?', d], [d, 'e dove cresce?']]) for (const n of [0, 1, 2]) for (const s of [false, true]) expect(destinoFoto(q, n, s), JSON.stringify([q, n, s])).toBe('vietata');
    for (const d of ['Che fungo è? Non mandarmi un elenco lungo', 'Non riesco a caricare il file sul sito, cosa dice l’errore?', 'Non vedo bene il cartello, cosa c’è scritto?', 'Che cos’è? Non lo so', 'Descrivi la foto senza elenchi']) expect(destinoFoto([d], 1), d).toBe('libera');
  });
  it('il server applica la stessa regola, anche se l’app manda la foto lo stesso', async () => {
    const a: Allegato = { id: 'a1', tipo: 'immagine', nome: 'NOME-RISERVATO.jpg', scheda: 'SCHEDA-RISERVATA' }, chat = async (testi: string[], o = {}) => { chiamate = []; return (await CHAT(new Request('http://app/api/chat', { method: 'POST', body: JSON.stringify({ messaggi: testi.flatMap((t, i) => [...(i ? [{ ruolo: 'assistant', testo: 'NOME-RISERVATO: va bene.' }] : []), { ruolo: 'user', testo: i ? t : conAllegato(t, a) }]), immagine: FOTO, ...o }), headers: { authorization: 'Bearer t' } }))).json(); };
    for (const o of [{}, { guarda: 'altra:1' }, { guarda: true }, { modello: 'gemini-lite', riservata: false }]) { expect(await chat(['Questa foto è privata: che cos’è?'], o)).toMatchObject({ testo: FOTO_DA_CHIEDERE, chiediFoto: true }); expect(chiamate.map((c) => c.url)).toEqual(['http://db/auth/v1/user']); }
    // Il rilievo lo fa il dispositivo: nessuna AI, e non diventa un permesso.
    expect((await chat(['Fammi un bassorilievo 3D di questa foto'])).testo).toContain('<<<SOLIDO'); expect(chiamate).toHaveLength(1);
  });
});
it('account e guida ne parlano solo a chi ce l’ha', async () => {
  const chi = async () => (await (await ACCOUNT(new Request('http://a', { headers: { authorization: 'Bearer t' } }))).json()).scultura;
  expect(await chi()).toBe(true); email = 'amica@x.it'; expect(await chi()).toBe(false); email = 'io@x.it'; vi.stubEnv('HF_SPAZIO_3D', ''); expect(await chi()).toBe(false);
  expect(guidaApp('cosa sai fare?')).not.toContain('Hugging Face'); expect(guidaApp('cosa sai fare?')).toContain('il retro non si vede');
  expect(guidaApp('cosa sai fare?', true)).toContain('Hugging Face'); expect(guidaApp('cosa sai fare?', true)).not.toContain('il retro non si vede');
});
