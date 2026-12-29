import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as CHAT } from '@/app/api/chat+api';
import { GET, POST } from '@/app/api/consenso+api';
import { GET as ACCOUNT } from '@/app/api/account+api';
import { POST as DIAGNOSI } from '@/app/api/diagnosi+api';
import { POST as TRASCRIVI } from '@/app/api/trascrivi+api';
import { CONSENSO_A_VOCE, CONSENSO_DA_CHIEDERE, DATI, DI_PARTENZA, PERMESSI, VERSIONE, WEB_DA_CHIEDERE } from '@/lib/consenso';
import { improntaFoto } from '@/lib/impronta';
import { conAllegato, type Allegato } from '@/lib/opere';
import { FOTO_DA_CHIEDERE, FOTO_VIETATA, domandeSullaFoto } from '@/lib/scultura-comando';
import { AUTORIZZATI, puoCercare, puoRispondere, puoTrascrivere, qualcunoPuo } from '@/server/destinatari';
import { firmaPermesso, permessoValido } from '@/server/permesso-foto';
import { corpoSicuro, redigi } from '@/server/invio';
import { linkPrivato, oscuraLink } from '@/server/ricerca';
import { pulisciFoto } from '@/server/scultura';

/** Dati riservati, foto e link: ciò che esce si guarda qui, sulla rete finta. */
const FINTE = JSON.parse(readFileSync('tests/dati/foto.json', 'utf8')), FOTO: string = FINTE.pulita, oggi = new Date().toISOString().slice(0, 10);
let db: any, ricordi: any[], fuori: { url: string; corpo: string }[], uso: number, senza0009: boolean, senza0010: boolean, esterne: number, email: string, abil: any[], rotti: number, lette: string[], classifica: any[], risposta: string;
beforeEach(() => {
  db = {}; ricordi = [{ id: 1, tipo: 'fatto', testo: 'Vive in via Segreta' }]; fuori = []; uso = 0; senza0010 = false; senza0009 = false; esterne = 0; email = 'io@x.it'; abil = []; rotti = 0; lette = []; classifica = []; risposta = 'Ecco la risposta.';
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(Math, 'random').mockReturnValue(0.99);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', OPENROUTER_APIKEY: 'o', GEMINI_API_KEY: 'm', TAVILY_KEY: 't', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'openrouter', 'gemini', 'tavily'].map((f) => `${f}:${oggi}`).join() })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    esterne++; const a = typeof init.body === 'string' ? JSON.parse(init.body) : {}; if (url.startsWith('http://db')) lette.push(url);
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' });
    if (url.includes('/ricordi?')) return Response.json(ricordi);
    if (url.endsWith('inizia_chat')) { uso += a.p_secondi; return Response.json({ esito: 'ok', classifica, abilita: abil, ...(senza0009 ? {} : { consenso: db }) }); }
    if (url.endsWith('leggi_consenso')) return senza0009 ? Response.json({}, { status: 404 }) : Response.json(db);
    if (/(correggi_uso|fine_turno)$/.test(url)) { uso += a.p_delta; return new Response(null, { status: 204 }); }
    // Come la funzione SQL: se la versione è cambiata si riparte da zero.
    if (url.endsWith('cambia_consenso')) { if (senza0010 && a.p_base) return Response.json({}, { status: 404 }); const prima = db.versione === a.p_versione ? db.permessi ?? [] : a.p_base ?? []; db = { permessi: [...new Set([...prima, ...a.p_concedi])].filter((x: any) => !a.p_togli.includes(x)), versione: a.p_versione }; return Response.json(db); }
    if (url.endsWith('prenota_uso')) { uso += a.p_secondi; return Response.json('ok'); }
    if (url.endsWith('prenota_modello')) return Response.json(a.p_candidati[0]?.id ?? null);
    if (url.endsWith('prenota_ricerca')) return Response.json({ id: a.p_candidati?.[0]?.id });
    if (url.startsWith('http://db')) return new Response(null, { status: 204 });
    fuori.push({ url, corpo: init.body instanceof FormData ? JSON.stringify([...(init.body as any).entries()].filter(([, v]: any) => typeof v === 'string')) : String(init.body) });
    if (url.endsWith('/transcriptions')) return Response.json({ text: 'ciao', duration: 2 }, { headers: { 'x-ratelimit-limit-requests': '100' } });
    if (rotti-- > 0) return Response.json({}, { status: 500 });
    if (url.includes('tavily')) return Response.json({ results: [{ title: 'x', url: 'https://x.it/a', content: 'testo' }] });
    return Response.json({ choices: [{ message: { content: risposta } }] });
  });
});
const req = (corpo?: object) => new Request('http://app/api/x', { method: corpo ? 'POST' : 'GET', body: corpo && JSON.stringify(corpo), headers: { authorization: 'Bearer t' } });
const chat = async (testi: string[], o: object = {}) => { fuori = []; esterne = 0; const r = await CHAT(req({ messaggi: testi.flatMap((testo, i) => [...(i ? [{ ruolo: 'assistant', testo: 'va bene' }] : []), { ruolo: 'user', testo }]), web: true, riservata: false, ...o })); expect(esterne).toBeLessThanOrEqual(10); return r.json(); };
const cambia = (c: object, versione = VERSIONE) => POST(req({ versione, ...c }));
const si = (...permessi: string[]) => ({ permessi, versione: VERSIONE });
const a1: Allegato = { id: 'd1', tipo: 'disegno', nome: 'CASA-RISERVATA.dwg', scheda: 'Unità: m' };
const audio = (memoria = 1) => TRASCRIVI(new Request(`http://app/api/trascrivi?memoria=${memoria}`, { method: 'POST', body: new Uint8Array(2_000), headers: { authorization: 'Bearer t', 'content-type': 'audio/webm' } }));

describe('spegnere una voce', () => {
  it('due tasti premuti insieme: nessuna voce spenta si riaccende, anche alla prima scelta', async () => {
    for (const prima of [{}, { permessi: ['gemini'], versione: 2 }]) {
      db = prima; await Promise.all([cambia({ togli: ['web'] }), cambia({ togli: ['voce'] })]);
      expect(db.permessi).not.toContain('web'); expect(db.permessi).not.toContain('voce'); expect(db.permessi).toContain('groq'); expect(db.versione).toBe(VERSIONE);
    }
  });
  it('senza la migrazione 0010 si continua come prima', async () => {
    senza0010 = true; expect((await cambia({ togli: ['web'] })).status).toBe(200); expect(db.permessi).not.toContain('web'); expect(db.permessi).toContain('voce');
  });
});
describe('dati riservati', () => {
  it('chi ha spento i dati riservati: non parte nulla, nemmeno per il proprietario, e l’uso torna indietro', async () => {
    for (const p of [si(), si('web', 'voce', 'foto', 'immagini', 'gemini')]) for (const c of [() => chat(['Spiegami come pianto la salvia']), () => chat(['Che film ci sono stasera in TV?']), () => chat([conAllegato('Sposta la porta', a1)], { memoria: false }), () => chat(['ciao', 'e poi?'], { memoria: false })]) {
      db = p; const r = await c(); expect(r).toMatchObject({ testo: CONSENSO_DA_CHIEDERE, chiediConsenso: 'dati' }); expect(fuori).toEqual([]); expect(uso).toBe(0);
    }
    expect((await chat(['Spiegami come pianto la salvia'], { vocale: true })).testo).toBe(CONSENSO_A_VOCE); expect(fuori).toEqual([]);
  });
  it('chi non ha mai scelto usa l’app senza nessuna richiesta: ricordi, web, voce', async () => {
    for (const p of [{}, { permessi: ['gemini'], versione: 2 }, { permessi: [], versione: 1 }]) {
      db = p; expect((await (await GET(req())).json()).permessi.filter((x: string) => x !== 'gemini')).toEqual([...DI_PARTENZA]);
      expect((await chat(['Spiegami la fotosintesi'])).testo).toBe('Ecco la risposta.'); expect(fuori[0].corpo).toContain('via Segreta');
      const r = await chat(['Che film ci sono stasera in TV?']); expect(r.chiediConsenso).toBeUndefined(); expect(fuori.some((f) => /tavily|browser_search/.test(f.url + f.corpo))).toBe(true); expect((await audio()).status).toBe(200);
    }
  });
  it('al secondo messaggio di una chat con ricordi si cerca ancora, e la chat resta «memoria», non «sconosciuta»', async () => {
    db = {}; const u1 = { ruolo: 'user', testo: 'Spiegami la fotosintesi' }, r1 = await chat([u1.testo]); expect(r1.prova).toMatch(/^m\./);
    for (const [d, o] of [['Controlla cosa c’è stasera in tv.', {}], ['Controlla cosa c’è stasera in tv.', { vocale: true }]] as const) {
      const r = await chat([], { messaggi: [u1, { ruolo: 'assistant', testo: r1.testo, prova: r1.prova }, { ruolo: 'user', testo: d }], riservata: true, ...o });
      expect(r.prova).toMatch(/^m\./); expect(fuori.some((f) => /tavily|browser_search/.test(f.url + f.corpo))).toBe(true); expect(r.memoria).toBeGreaterThan(0);
    }
    // Decisione di Gian del 27/12/2026: vale per i suoi ricordi, non per quelli degli invitati.
    vi.stubEnv('PROPRIETARIO_EMAIL', 'altri@x.it'); await chat([], { messaggi: [u1, { ruolo: 'assistant', testo: r1.testo, prova: r1.prova }, { ruolo: 'user', testo: 'Controlla cosa c’è stasera in tv.' }], riservata: true });
    const cercate = fuori.filter((f) => /tavily|browser_search/.test(f.url + f.corpo)); expect(cercate.length).toBeGreaterThan(0); expect(JSON.stringify(cercate)).not.toContain('Segreta'); vi.stubEnv('PROPRIETARIO_EMAIL', 'io@x.it');
    expect((await chat(['Ciao, tutto bene?'], { riservata: true, memoria: false })).prova).toMatch(/^\?/);
  });
  it('Gemini, che addestra, non è mai acceso di partenza; la scelta di prima resta', async () => {
    expect(DI_PARTENZA).not.toContain('gemini'); db = {}; expect((await (await GET(req())).json()).permessi).not.toContain('gemini'); db = { permessi: ['gemini'], versione: 2 }; expect((await (await GET(req())).json()).permessi).toContain('gemini');
  });
  it('se i permessi non si leggono non parte nulla di riservato', async () => {
    senza0009 = true; expect((await chat(['Spiegami la fotosintesi'])).chiediConsenso).toBe('dati'); expect(fuori).toEqual([]); senza0009 = false;
    for (const x of [{ permessi: [...PERMESSI] }, { permessi: 'groq', versione: VERSIONE }, { destinatari: ['groq'], versione: VERSIONE }, { permessi: [...PERMESSI], versione: VERSIONE + 1 }, null, []]) {
      db = x; expect((await chat(['Spiegami la fotosintesi'])).chiediConsenso, JSON.stringify(x)).toBe('dati'); expect((await audio()).status).toBe(403); expect(fuori).toEqual([]);
    }
  });
  it('la prima scelta non spegne il resto', async () => {
    for (const p of [{}, { permessi: ['gemini'], versione: 2 }]) { db = p; const prima = (await (await GET(req())).json()).permessi; expect((await (await cambia({ togli: ['voce'] })).json()).permessi.sort()).toEqual(prima.filter((x: string) => x !== 'voce').sort()); expect((await audio()).status).toBe(403); expect((await chat(['Spiegami la fotosintesi'])).testo).toBe('Ecco la risposta.'); }
  });
  it('una chat senza dati riservati risponde senza chiedere', async () => {
    ricordi = []; const r = await chat(['Spiegami la fotosintesi']); expect(r.testo).toBe('Ecco la risposta.'); expect(r.chiediConsenso).toBeUndefined();
  });
  it('un tasto, poi risponde; tolto, smette subito', async () => {
    db = si(); expect((await (await cambia({ concedi: DATI })).json()).permessi).toEqual([...DATI]);
    expect((await chat(['Spiegami la fotosintesi'])).testo).toBe('Ecco la risposta.'); expect(fuori[0].corpo).toContain('via Segreta'); expect(fuori.some((f) => f.url.includes('google'))).toBe(false);
    await cambia({ togli: DATI }); expect((await (await GET(req())).json()).permessi).toEqual([]); expect((await chat(['Spiegami la fotosintesi'])).chiediConsenso).toBe('dati'); expect(fuori).toEqual([]);
  });
  it('dare vale solo per il testo mostrato; togliere vale sempre; Gemini solo al proprietario', async () => {
    for (const c of [{ concedi: ['groq'], versione: undefined }, { concedi: ['groq'], versione: VERSIONE + 1 }, { concedi: ['altro'] }, { concedi: 'groq' }, { togli: ['altro'] }, {}]) expect((await cambia(c)).status, JSON.stringify(c)).toBe(400); expect(db).toEqual({});
    db = si('groq', 'gemini'); expect((await POST(req({ togli: ['gemini'] }))).status).toBe(200); expect(db.permessi).toEqual(['groq']);
    email = 'amica@x.it'; expect((await cambia({ concedi: ['gemini'] })).status).toBe(403); expect(db.permessi).toEqual(['groq']);
  });
  it('ogni destinatario ha il suo sì, uno per uno', async () => {
    const p = (consenso: string[]) => ({ proprietario: true, chiuso: true, consenso });
    for (const n of DATI) { expect(AUTORIZZATI.filter((x) => puoRispondere(x, p([n]), {}))).toEqual([n]); expect(AUTORIZZATI.filter((x) => puoRispondere(x, p(DATI.filter((y) => y !== n)), {}))).not.toContain(n); }
    expect(puoRispondere('gemini', p([...PERMESSI]), {})).toBe(false); expect(qualcunoPuo(p(['web', 'voce', 'foto', 'immagini', 'gemini']), {})).toBe(false);
    db = si('openrouter'); await chat(['Spiegami la fotosintesi']); expect(fuori.length).toBeGreaterThan(0); expect(fuori.every((f) => f.url.includes('openrouter'))).toBe(true);
    vi.stubEnv('DESTINATARI_RISERVATI', 'openrouter'); db = si(...DATI); await chat(['Spiegami la fotosintesi']); expect(fuori.every((f) => f.url.includes('openrouter'))).toBe(true); vi.stubEnv('DESTINATARI_RISERVATI', '');
  });
  it('il testo dice tutti e soli i nomi autorizzati', () => { for (const n of ['Groq', 'Cloudflare', 'OpenRouter']) expect(CONSENSO_DA_CHIEDERE).toContain(n); expect([...DATI].sort()).toEqual([...AUTORIZZATI].sort()); });
});

describe('ricerca nelle chat riservate', () => {
  const D = 'Che film ci sono stasera in TV?';
  it('senza il sì al web non parte nulla e si chiede; con il sì partono solo le domande degli invitati e anche i ricordi del proprietario', async () => {
    db = si(...DATI); expect(await chat([D])).toMatchObject({ testo: WEB_DA_CHIEDERE, chiediConsenso: 'web' }); expect(fuori).toEqual([]); expect(uso).toBe(0);
    db = si(...DATI, 'web'); await chat([D]); expect(fuori.find((x) => x.corpo.includes('browser_search'))!.corpo).toContain('Segreta'); vi.stubEnv('PROPRIETARIO_EMAIL', 'altri@x.it'); await chat([D]); const m = fuori.filter((x) => /tavily|groq/.test(x.url)); expect(m.length).toBeGreaterThan(0); expect(m[0].corpo).toContain('film'); expect(m[0].corpo).not.toContain('Segreta');
  });
  it('a voce risponde con ciò che sa, senza cercare', async () => { db = si(...DATI); const r = await chat([D], { vocale: true }); expect(r.testo).toBe('Ecco la risposta.'); expect(fuori.some((f) => /tavily|browser_search/.test(f.url + f.corpo))).toBe(false); });
  it('Groq, Tavily e archivi si decidono da soli', async () => {
    const p = (consenso: string[], chiuso = true) => ({ proprietario: true, chiuso, consenso }), W = ['web-groq', 'web-tavily', 'archivi'] as const, puo = (c: string[], env = {}) => W.filter((w) => puoCercare(w, p(c), env));
    expect(puo([])).toEqual([]); expect(puo([...DATI])).toEqual([]); expect(puo(['web'])).toEqual(['web-tavily', 'archivi']); expect(puo(['web', 'groq'])).toEqual([...W]);
    expect(puo(['web', 'groq'], { DESTINATARI_RISERVATI: 'groq' })).toEqual(['web-groq']); expect(puo(['web', 'groq'], { DESTINATARI_RISERVATI: 'openrouter,tavily' })).toEqual(['web-tavily']); expect(W.every((w) => puoCercare(w, p([], false), {}))).toBe(true);
    db = si('openrouter', 'web'); await chat([D]); expect(fuori.some((f) => f.url.includes('groq'))).toBe(false); expect(fuori.some((f) => f.url.includes('tavily'))).toBe(true);
    vi.stubEnv('DESTINATARI_RISERVATI', 'openrouter'); await chat([D]); expect(fuori.every((f) => f.url.includes('openrouter'))).toBe(true); vi.stubEnv('DESTINATARI_RISERVATI', '');
  });
});

describe('voce', () => {
  it('senza il suo sì la registrazione non parte e i ricordi non si leggono', async () => {
    for (const p of [si(), si(...DATI, 'web', 'gemini')]) { db = p; lette = []; const r = await audio(); expect(r.status).toBe(403); expect((await r.json()).codice).toBe('consenso_voce'); expect(fuori).toEqual([]); expect(lette.some((u) => u.includes('ricordi'))).toBe(false); }
    expect(uso).toBe(0); await cambia({ concedi: ['voce'] }); expect((await audio()).status).toBe(200); await cambia({ togli: ['voce'] }); fuori = []; expect((await audio()).status).toBe(403); expect(fuori).toEqual([]);
  });
  it('i nomi dei ricordi partono solo se Groq può avere i dati riservati', async () => {
    for (const [p, memoria, c] of [[si('voce'), 1, false], [si('voce', 'cloudflare'), 1, false], [si('voce', 'groq'), 0, false], [si('voce', 'groq'), 1, true]] as const) { db = p; fuori = []; lette = []; esterne = 0; expect(await (await audio(memoria)).json()).toEqual({ testo: 'ciao' }); expect(fuori[0].corpo.includes('Segreta')).toBe(c); expect(lette.some((u) => u.includes('ricordi'))).toBe(c); expect(esterne).toBeLessThanOrEqual(10); }
  });
  it('se Groq è escluso dall’amministratore non parte nemmeno l’audio', async () => { db = si('voce', 'groq'); expect(puoTrascrivere(db.permessi, { DESTINATARI_RISERVATI: 'cloudflare' })).toBe(false); vi.stubEnv('DESTINATARI_RISERVATI', 'cloudflare'); expect((await audio()).status).toBe(403); expect(fuori).toEqual([]); vi.stubEnv('DESTINATARI_RISERVATI', ''); });
});

describe('Gemini', () => {
  const nomi = async () => (await (await ACCOUNT(req())).json()).modelli.map((m: any) => m.fornitore.toLowerCase());
  it('tolto il sì non riceve più nulla e sparisce dall’elenco', async () => {
    ricordi = []; db = si('gemini'); expect(await nomi()).toContain('gemini'); await chat(['Spiegami la fotosintesi'], { modello: 'gemini-lite' }); expect(fuori.some((f) => f.url.includes('google'))).toBe(true);
    await cambia({ togli: ['gemini'] }); expect(await nomi()).not.toContain('gemini'); await chat(['Spiegami la fotosintesi'], { modello: 'gemini-lite' }); expect(fuori.length).toBeGreaterThan(0); expect(fuori.some((f) => f.url.includes('google'))).toBe(false);
    fuori = []; await DIAGNOSI(req({ modello: 'gemini-lite' })); expect(fuori.some((f) => f.url.includes('google'))).toBe(false);
  });
  it('mai a un invitato, qualunque cosa ci sia scritto', async () => { ricordi = []; email = 'amica@x.it'; db = si(...PERMESSI); expect(await nomi()).not.toContain('gemini'); await chat(['Spiegami la fotosintesi'], { modello: 'gemini-lite' }); expect(fuori.some((f) => f.url.includes('google'))).toBe(false); });
});

describe('segreti', () => {
  const K = `ghp_${'A1'.repeat(15)}`, P = 'Pippo2024x', S = 'La mia password è NuvolaVerde', L = 'https://x.it/a?token=zzTOKENzz', SOLI = `chiave ${K}, password: ${P}. ${S}`, TUTTO = `${SOLI}, file ${L}`, no = /A1A1A1|Pippo2024x|NuvolaVerde|zzTOKENzz/;
  const libero = 'Spiegami la fotosintesi';
  /** Ogni via d'ingresso, con il primo fornitore guasto: anche la riserva deve ricevere il testo pulito. */
  const VIE: [string, () => Promise<any>][] = [
    ['domanda', () => chat([`${libero} ${SOLI}`])],
    ['storia', () => chat([TUTTO, libero])],
    ['nome e scheda del file', () => chat([conAllegato('Cosa contiene?', { ...a1, nome: `${K}.dwg`, scheda: `Testi: ${TUTTO}` })])],
    ['ricordi', () => { ricordi = [{ id: 1, tipo: 'fatto', testo: `Fotosintesi: ${TUTTO}` }]; return chat([libero]); }],
    ['altre app', () => { abil = [{ id: 'orto', nome: 'Orto', istruzioni: `Usa ${TUTTO}`, del: '2026-12-26', voci: [{ titolo: 'Salvia', testo: TUTTO }] }]; return chat([libero]); }],
    ['GitHub', () => chat([libero], { fonti: `config.ts\n${TUTTO}`, web: false })],
  ];
  for (const [nome, fai] of VIE) it(`${nome}: né la prima AI né la riserva li ricevono`, async () => {
    db = si(...PERMESSI); rotti = 1; await fai(); expect(fuori.length).toBeGreaterThanOrEqual(2);
    for (const f of fuori) { expect(f.corpo).not.toMatch(no); expect(f.corpo).toContain('[segreto nascosto]'); }
  });
  it('nemmeno i motori di ricerca', async () => { ricordi = []; for (const chiavi of ['groq', 'tavily']) { vi.stubEnv('FORNITORI_GRATUITI_VERIFICATI', ['openrouter', chiavi].map((f) => `${f}:${oggi}`).join()); await chat([`Cerca sul web le notizie di oggi su ${SOLI}`]); expect(fuori.some((f) => f.url.includes(chiavi)), chiavi).toBe(true); expect(JSON.stringify(fuori)).not.toMatch(no); } });
  it('chi rilegge non li riceve, chi giudica dopo rinuncia', async () => {
    ricordi = []; vi.spyOn(Math, 'random').mockReturnValue(0); vi.stubEnv('FORNITORI_GRATUITI_VERIFICATI', ['groq', 'openrouter'].map((f) => `${f}:${oggi}`).join());
    const pulita = await chat([`${libero} alle superiori`]); expect(pulita.giudizio ?? (fuori.length > 1)).toBeTruthy();
    for (const t of [`${libero} alle superiori ${SOLI}`]) { const r = await chat([t]); expect(r.giudizio).toBeUndefined(); expect(JSON.stringify(fuori)).not.toMatch(no); }
    risposta = `La fotosintesi trasforma la luce. ${TUTTO}`; const r = await chat([`${libero} alle superiori`]); expect(r.giudizio).toBeUndefined(); for (const f of fuori) expect(f.corpo).not.toMatch(no);
  });
  it('riconosce le forme comuni e lascia stare il resto', () => {
    for (const t of [`hf_${'a'.repeat(30)}`, `tvly-dev-${'a'.repeat(20)}`, `sk-proj-${'a'.repeat(30)}`, `AIza${'b'.repeat(35)}`, 'La password è Casa2024!', 'pwd=abc123', S, 'la password è pippo.', 'password: "segretissima"', 'passphrase = cavallo-batteria', '"password": "abc123"', 'x.it/a?token=abcd']) expect(redigi(t), t).not.toBe(t);
    for (const t of ['password: string', 'getPassword()', 'Ho dimenticato la password: come la cambio?', 'src/lib/api.ts', 'and/or 3.5/2', 'x.it/articolo-lungo-con-molte-parole', 'Il PIN: è di 5 cifre?', 'La password è sbagliata.', 'la password è troppo corta', 'password: process.env.DB_PASS', 'password = getPassword()', 'password: z.string()', 'pin: rosso', 'La password è scaduta: come la cambio?', '<input type="password" name="x">', 'const password: string = leggi()']) expect(redigi(t), t).toBe(t);
    expect(corpoSicuro({ a: [{ image_url: { url: FOTO } }], b: K })).toBe(JSON.stringify({ a: [{ image_url: { url: FOTO } }], b: '[segreto nascosto]' })); expect(corpoSicuro({ url: K })).not.toContain(K);
    const t0 = Date.now(); redigi('a-'.repeat(18_000)); redigi('a.'.repeat(18_000)); expect(Date.now() - t0).toBeLessThan(1_500);
  });
});

describe('foto', () => {
  const a: Allegato = { id: 'f1', tipo: 'immagine', nome: 'x.jpg', scheda: '' }, D = conAllegato('Questa foto è privata: che cos’è?', a);
  beforeEach(() => { db = si(...DATI); });
  const permesso = async (foto = FOTO) => (await chat([D], { permetti: await improntaFoto(foto) })).permesso as string;
  it('chiedere il permesso non manda nulla; il permesso apre quella foto e solo quella', async () => {
    const p = await permesso(); expect(p).toMatch(/^1\.\d{13}\.[a-z+]+\.[\w-]{43}$/); expect(fuori).toEqual([]);
    const r = await chat([D], { immagine: FOTO, guarda: p }); expect(r.testo).toBe('Ecco la risposta.'); expect(fuori[0].corpo).toContain(pulisciFoto(FOTO)!.slice(30, 90));
    expect(await chat([D], { immagine: FINTE.png, guarda: p })).toMatchObject({ testo: FOTO_DA_CHIEDERE }); expect(fuori).toEqual([]);
  });
  it('inventato, scaduto, di altri, di un’altra foto o di un’altra domanda: non vale', async () => {
    const q = ['a', 'b'], i = await improntaFoto(FOTO), t = Date.now(), p = await firmaPermesso('s', '00000000-0000-4000-8000-0000000000aa', 'f1', i, q, ['groq', 'cloudflare'], t);
    expect(await permessoValido('s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, q, p, t)).toEqual({ n: 2, lettori: ['groq', 'cloudflare'] }); expect((await permessoValido('s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, [...q, 'c'], p, t))?.n).toBe(2);
    const no: Parameters<typeof permessoValido>[] = [['z', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, q, p, t], ['s', 'v', 'f1', FOTO, q, p, t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f2', FOTO, q, p, t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO + 'A', q, p, t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', undefined, q, p, t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, ['a', 'c'], p, t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, ['a'], p, t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, q, p, t + 11 * 60_000], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, q, p.replace(/^2/, '1'), t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, q, p.replace('cloudflare', 'openrouter'), t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, q, true, t], ['s', '00000000-0000-4000-8000-0000000000aa', 'f1', FOTO, q, 'f1:2', t]];
    for (const x of no) expect(await permessoValido(...x), JSON.stringify([x[0], x[1], x[2], x[4], x[5]])).toBeNull();
  });
  it('un divieto scritto dopo lo annulla', async () => { const p = await permesso(); expect((await chat([D, 'ora non mandarla più a nessuno'], { immagine: FOTO, guarda: p })).testo).toBe(FOTO_VIETATA); expect(fuori).toEqual([]); });
  it('con un divieto il permesso non nasce, e il permesso generale non lo supera', async () => {
    const V = conAllegato('Che cos’è? Non mandare questa foto a nessuno.', a), i = await improntaFoto(FOTO); db = si(...PERMESSI);
    for (const q of [[V], [D, 'non condividerla'], [V, 'e dove cresce?']]) { const r = await chat(q, { permetti: i }); expect(r.permesso).toBeUndefined(); expect(r.testo).toBe(FOTO_VIETATA); }
    // Anche con un permesso buono, firmato prima del divieto o per la stessa domanda.
    for (const [q, n] of [[[V], 1], [[D, 'non condividerla'], 1], [[D, 'non condividerla'], 2]] as [string[], number][]) { const p = await firmaPermesso('s', '00000000-0000-4000-8000-0000000000aa', 'f1', i, domandeSullaFoto(q)!.domande.slice(0, n), ['groq']); expect((await chat(q, { immagine: FOTO, guarda: p })).testo).toBe(FOTO_VIETATA); expect(fuori).toEqual([]); }
    // Allegata di nuovo: si riparte, e si chiede.
    db = si(...DATI); expect((await chat([V, conAllegato('Che cos’è?', { ...a, id: 'f2' })], { immagine: FOTO })).testo).toBe(FOTO_DA_CHIEDERE); expect(fuori).toEqual([]);
  });
  it('il permesso generale vale finché c’è, e solo senza dubbi', async () => {
    const N = conAllegato('Che cos’è?', a); expect((await chat([N], { immagine: FOTO })).testo).toBe(FOTO_DA_CHIEDERE); expect(fuori).toEqual([]);
    db = si(...DATI, 'foto'); expect((await chat([N], { immagine: FOTO })).testo).toBe('Ecco la risposta.'); expect(fuori[0].corpo).toContain('image_url'); expect((await chat([D], { immagine: FOTO })).testo).toBe(FOTO_DA_CHIEDERE);
    db = si('foto'); expect((await chat([N], { immagine: FOTO })).chiediConsenso).toBe('dati'); expect(fuori).toEqual([]);
    db = {}; expect((await chat([N], { immagine: FOTO })).testo).toBe('Ecco la risposta.'); expect((await chat([D], { immagine: FOTO })).testo).toBe(FOTO_DA_CHIEDERE); expect(fuori).toEqual([]);
  });
  it('la foto va solo a chi è scritto nel permesso e ha anche il sì ai dati riservati', async () => {
    const i = await improntaFoto(FOTO), N = [conAllegato('Che cos’è?', a)], p = await firmaPermesso('s', '00000000-0000-4000-8000-0000000000aa', 'f1', i, domandeSullaFoto(N)!.domande, ['cloudflare']);
    await chat(N, { immagine: FOTO, guarda: p }).catch(() => null); expect(JSON.stringify(fuori)).not.toContain('image_url');
    vi.stubEnv('DESTINATARI_RISERVATI', 'openrouter'); await chat(N, { permetti: i }).catch(() => null); const q = await firmaPermesso('s', '00000000-0000-4000-8000-0000000000aa', 'f1', i, domandeSullaFoto(N)!.domande, ['groq', 'cloudflare']); await chat(N, { immagine: FOTO, guarda: q }).catch(() => null); expect(JSON.stringify(fuori)).not.toContain('image_url'); vi.stubEnv('DESTINATARI_RISERVATI', '');
  });
  it('l’impronta è uguale nell’app e nel server', async () => expect(await improntaFoto(FOTO)).toBe(createHash('sha256').update(FOTO).digest('base64url')));
});

describe('link privati', () => {
  const SI_ = ['https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit', 'https://x.it/a?token=abc', 'https://b.s3.amazonaws.com/f?X-Amz-Signature=1', 'https://u:p@x.it/', 'https://x.it/s/550e8400-e29b-41d4-a716-446655440000', 'https://drive.x.it/f?usp=sharing', 'https://x.it/p#k3y9A8b7C6d5E4f3G2h1J0'];
  const NO_ = ['https://www.ansa.it/emiliaromagna/notizie/2026/12/26/nuovo-ponte-a-modena-aperto-oggi.html', 'https://it.wikipedia.org/wiki/Amanita_phalloides', 'https://github.com/a/b/commit/ccca46659947037fbd21566807e83c683329b83c', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://x.it/ricerca?q=funghi&pagina=2'];
  it('si riconoscono, ovunque siano nel testo', () => { for (const u of SI_) { expect(linkPrivato(`vedi https://ok.it/a e ${u}.`), u).toBe(true); expect(oscuraLink(`vedi ${u} ora`), u).toMatch(/^vedi https:\/\/[\w.-]+\/\[link privato tolto\] ora$/); } for (const u of NO_) { expect(linkPrivato(u), u).toBe(false); expect(oscuraLink(u)).toBe(u); } });
  it('nessuno li riceve: né le AI né i motori', async () => {
    db = si(...DATI, 'web', 'gemini');
    for (const memoria of [true, false]) for (const u of SI_) for (const t of [`Correggi questa mail: «il file è qui ${u}»`, `Cerca sul web ${u}`]) { await chat([t], { memoria }); expect(JSON.stringify(fuori), `${t} ${memoria}`).not.toContain(u.split('/').slice(3).join('/').slice(0, 40) || 'u:p@'); }
  });
});
