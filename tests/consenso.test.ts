import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as CHAT } from '@/app/api/chat+api';
import { GET, POST } from '@/app/api/consenso+api';
import { CONSENSO_A_VOCE, CONSENSO_DA_CHIEDERE, DESTINATARI, VERSIONE } from '@/lib/consenso';
import { improntaFoto } from '@/lib/impronta';
import { conAllegato, type Allegato } from '@/lib/opere';
import { FOTO_DA_CHIEDERE } from '@/lib/scultura-comando';
import { AUTORIZZATI, puoCercare, puoRispondere, qualcunoPuo } from '@/server/destinatari';
import { firmaPermesso, permessoValido } from '@/server/permesso-foto';
import { linkPrivato, oscuraLink } from '@/server/ricerca';
import { pulisciFoto } from '@/server/scultura';

/** Dati riservati, foto e link: ciò che esce si guarda qui, sulla rete finta. */
const FINTE = JSON.parse(readFileSync('tests/dati/foto.json', 'utf8')), FOTO: string = FINTE.pulita, oggi = new Date().toISOString().slice(0, 10);
let db: any, ricordi: any[], fuori: { url: string; corpo: string }[], uso: number, senza0009: boolean, esterne: number;
beforeEach(() => {
  db = {}; ricordi = [{ id: 1, tipo: 'fatto', testo: 'Vive in via Segreta' }]; fuori = []; uso = 0; senza0009 = false; esterne = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(Math, 'random').mockReturnValue(0.99);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', OPENROUTER_APIKEY: 'o', GEMINI_API_KEY: 'm', TAVILY_KEY: 't', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'openrouter', 'gemini', 'tavily'].map((f) => `${f}:${oggi}`).join() })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    esterne++; const a = init.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'u', email: 'io@x.it', email_confirmed_at: '2026-01-01' });
    if (url.includes('/ricordi?')) return Response.json(ricordi);
    if (url.endsWith('inizia_chat')) { uso += a.p_secondi; return Response.json({ esito: 'ok', classifica: [], ...(senza0009 ? {} : { consenso: db }) }); }
    if (url.endsWith('leggi_consenso')) return senza0009 ? Response.json({}, { status: 404 }) : Response.json(db);
    if (url.endsWith('correggi_uso')) { uso += a.p_delta; return new Response(null, { status: 204 }); }
    if (url.includes('/rest/v1/consensi')) { expect(new Headers(init.headers).get('prefer')).toContain('merge'); db = { ...db, ...a }; return new Response(null, { status: 201 }); }
    if (url.endsWith('prenota_modello')) return Response.json(a.p_candidati[0]?.id ?? null);
    if (url.endsWith('prenota_ricerca')) return Response.json({ id: a.p_candidati?.[0]?.id });
    if (url.startsWith('http://db')) return new Response(null, { status: 204 });
    fuori.push({ url, corpo: String(init.body) });
    if (url.includes('tavily')) return Response.json({ results: [{ title: 'x', url: 'https://x.it/a', content: 'testo' }] });
    return Response.json({ choices: [{ message: { content: 'Ecco la risposta.' } }] });
  });
});
const req = (corpo?: object) => new Request('http://app/api/x', { method: corpo ? 'POST' : 'GET', body: corpo && JSON.stringify(corpo), headers: { authorization: 'Bearer t' } });
const chat = async (testi: string[], o: object = {}) => { fuori = []; esterne = 0; const r = await CHAT(req({ messaggi: testi.flatMap((testo, i) => [...(i ? [{ ruolo: 'assistant', testo: 'va bene' }] : []), { ruolo: 'user', testo }]), web: true, riservata: false, ...o })); expect(esterne).toBeLessThanOrEqual(10); return r.json(); };
const premi = (dato = true, versione = VERSIONE) => POST(req({ dato, versione }));

describe('dati riservati', () => {
  it('finché la persona non preme non parte nulla, nemmeno per il proprietario, e l’uso torna indietro', async () => {
    const a: Allegato = { id: 'd1', tipo: 'disegno', nome: 'CASA-RISERVATA.dwg', scheda: 'Unità: m' };
    for (const c of [() => chat(['Spiegami come pianto la salvia']), () => chat(['Che film ci sono stasera in TV?']), () => chat([conAllegato('Sposta la porta', a)], { memoria: false }), () => chat(['ciao', 'e poi?'], { memoria: false })]) {
      const r = await c(); expect(r).toMatchObject({ testo: CONSENSO_DA_CHIEDERE, chiediConsenso: true }); expect(fuori).toEqual([]); expect(uso).toBe(0);
    }
    expect((await chat(['Spiegami come pianto la salvia'], { vocale: true })).testo).toBe(CONSENSO_A_VOCE); expect(fuori).toEqual([]);
  });
  it('senza la migrazione 0009, o con un sì a un testo vecchio, è come non averlo dato', async () => {
    senza0009 = true; expect((await chat(['Spiegami la fotosintesi'])).chiediConsenso).toBe(true); senza0009 = false;
    for (const x of [{ destinatari: ['groq'], versione: VERSIONE - 1 }, { destinatari: ['groq'] }, { destinatari: 'groq', versione: VERSIONE }, null]) { db = x; expect((await chat(['Spiegami la fotosintesi'])).chiediConsenso, JSON.stringify(x)).toBe(true); expect(fuori).toEqual([]); }
  });
  it('una chat senza dati riservati risponde senza chiedere', async () => {
    ricordi = []; const r = await chat(['Spiegami la fotosintesi']); expect(r.testo).toBe('Ecco la risposta.'); expect(r.chiediConsenso).toBeUndefined();
  });
  it('un tasto, poi risponde; tolto, smette subito', async () => {
    expect((await (await premi()).json()).dato).toBe(true); expect(db.destinatari).toEqual([...DESTINATARI]); expect((await (await GET(req())).json()).dato).toBe(true);
    expect((await chat(['Spiegami la fotosintesi'])).testo).toBe('Ecco la risposta.'); expect(fuori[0].corpo).toContain('via Segreta'); expect(fuori.some((f) => f.url.includes('google'))).toBe(false);
    await premi(false); expect((await (await GET(req())).json()).dato).toBe(false); expect((await chat(['Spiegami la fotosintesi'])).chiediConsenso).toBe(true); expect(fuori).toEqual([]);
  });
  it('il sì vale solo per il testo mostrato', async () => { for (const c of [{ dato: true }, { dato: true, versione: VERSIONE + 1 }, { dato: 'sì', versione: VERSIONE }, {}]) expect((await POST(req(c))).status).toBe(400); expect(db).toEqual({}); });
  it('ogni destinatario ha il suo sì: chi non c’è non riceve, e senza «web» non si cerca', async () => {
    const p = (destinatari: string[]) => ({ proprietario: true, chiuso: true, consenso: { destinatari, addestra: ['gemini'] } });
    expect(AUTORIZZATI.filter((n) => puoRispondere(n, p(['groq']), {}))).toEqual(['groq']); expect(puoRispondere('gemini', p([...DESTINATARI, 'gemini']), {})).toBe(false); expect(qualcunoPuo(p(['web']), {})).toBe(false); expect(puoCercare(p(['groq']))).toBe(false);
    db = { destinatari: ['openrouter'], versione: VERSIONE }; await chat(['Che film ci sono stasera in TV?']); expect(fuori.length).toBeGreaterThan(0); expect(fuori.every((f) => f.url.includes('openrouter'))).toBe(true);
    db = { destinatari: ['openrouter', 'web'], versione: VERSIONE }; await chat(['Che film ci sono stasera in TV?']); expect(fuori.some((f) => /tavily|groq/.test(f.url))).toBe(true);
    for (const f of fuori.filter((x) => /tavily|groq/.test(x.url))) expect(f.corpo).not.toContain('Segreta');
  });
  it('il testo dice tutti e soli i nomi autorizzati', () => { for (const n of ['Groq', 'Cloudflare', 'OpenRouter']) expect(CONSENSO_DA_CHIEDERE).toContain(n); expect(DESTINATARI.filter((d) => d !== 'web').sort()).toEqual([...AUTORIZZATI].sort()); });
});

describe('foto', () => {
  const a: Allegato = { id: 'f1', tipo: 'immagine', nome: 'x.jpg', scheda: '' }, D = conAllegato('Questa foto è privata: che cos’è?', a);
  beforeEach(() => { db = { destinatari: [...DESTINATARI], versione: VERSIONE }; });
  const permesso = async (foto = FOTO) => (await chat([D], { permetti: await improntaFoto(foto) })).permesso as string;
  it('chiedere il permesso non manda nulla; il permesso apre quella foto e solo quella', async () => {
    const p = await permesso(); expect(p).toMatch(/^1\.\d{13}\.[\w-]{43}$/); expect(fuori).toEqual([]);
    const r = await chat([D], { immagine: FOTO, guarda: p }); expect(r.testo).toBe('Ecco la risposta.'); expect(fuori[0].corpo).toContain(pulisciFoto(FOTO)!.slice(30, 90));
    expect(await chat([D], { immagine: FINTE.png, guarda: p })).toMatchObject({ testo: FOTO_DA_CHIEDERE }); expect(fuori).toEqual([]);
  });
  it('inventato, scaduto, di altri, di un’altra foto o di un’altra domanda: non vale', async () => {
    const q = ['a', 'b'], i = await improntaFoto(FOTO), t = Date.now(), p = await firmaPermesso('s', 'u', 'f1', i, q, t);
    expect(await permessoValido('s', 'u', 'f1', FOTO, q, p, t)).toBe(2); expect(await permessoValido('s', 'u', 'f1', FOTO, [...q, 'c'], p, t)).toBe(2);
    const no: Parameters<typeof permessoValido>[] = [['z', 'u', 'f1', FOTO, q, p, t], ['s', 'v', 'f1', FOTO, q, p, t], ['s', 'u', 'f2', FOTO, q, p, t], ['s', 'u', 'f1', FOTO + 'A', q, p, t], ['s', 'u', 'f1', undefined, q, p, t], ['s', 'u', 'f1', FOTO, ['a', 'c'], p, t], ['s', 'u', 'f1', FOTO, ['a'], p, t], ['s', 'u', 'f1', FOTO, q, p, t + 11 * 60_000], ['s', 'u', 'f1', FOTO, q, p.replace(/^2/, '1'), t], ['s', 'u', 'f1', FOTO, q, true, t], ['s', 'u', 'f1', FOTO, q, 'f1:2', t]];
    for (const x of no) expect(await permessoValido(...x), JSON.stringify([x[0], x[1], x[2], x[4], x[5]])).toBe(0);
  });
  it('un divieto scritto dopo lo annulla', async () => { const p = await permesso(); expect((await chat([D, 'ora non mandarla più a nessuno'], { immagine: FOTO, guarda: p })).testo).toBe(FOTO_DA_CHIEDERE); expect(fuori).toEqual([]); });
  it('l’impronta è uguale nell’app e nel server', async () => expect(await improntaFoto(FOTO)).toBe(createHash('sha256').update(FOTO).digest('base64url')));
});

describe('link privati', () => {
  const SI_ = ['https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit', 'https://x.it/a?token=abc', 'https://b.s3.amazonaws.com/f?X-Amz-Signature=1', 'https://u:p@x.it/', 'https://x.it/s/550e8400-e29b-41d4-a716-446655440000', 'https://drive.x.it/f?usp=sharing', 'https://x.it/p#k3y9A8b7C6d5E4f3G2h1J0'];
  const NO_ = ['https://www.ansa.it/emiliaromagna/notizie/2026/12/26/nuovo-ponte-a-modena-aperto-oggi.html', 'https://it.wikipedia.org/wiki/Amanita_phalloides', 'https://github.com/a/b/commit/ccca46659947037fbd21566807e83c683329b83c', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://x.it/ricerca?q=funghi&pagina=2'];
  it('si riconoscono, ovunque siano nel testo', () => { for (const u of SI_) { expect(linkPrivato(`vedi https://ok.it/a e ${u}.`), u).toBe(true); expect(oscuraLink(`vedi ${u} ora`), u).toMatch(/^vedi https:\/\/[\w.-]+\/\[link privato tolto\] ora$/); } for (const u of NO_) { expect(linkPrivato(u), u).toBe(false); expect(oscuraLink(u)).toBe(u); } });
  it('nessuno li riceve: né le AI né i motori', async () => {
    db = { destinatari: [...DESTINATARI], versione: VERSIONE, addestra: ['gemini'] };
    for (const memoria of [true, false]) for (const u of SI_) for (const t of [`Correggi questa mail: «il file è qui ${u}»`, `Cerca sul web ${u}`]) { await chat([t], { memoria }); expect(JSON.stringify(fuori), `${t} ${memoria}`).not.toContain(u.split('/').slice(3).join('/').slice(0, 40) || 'u:p@'); }
  });
});
