// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SI } from './aiuti/consenso';
import { DELETE, GET, POST } from '@/app/api/chiavi+api';
import { POST as CHIEDI } from '@/app/api/v1/chat/completions+api';
import { GET as MODELLI } from '@/app/api/v1/models+api';
import { improntaChiave, leggiRichiesta, nuovaChiave } from '@/server/esterna';

let chiave: string, buona: string, email: string, limite: boolean, ricordi: any, db: { nome: string; corpo: any }[], fuori: { url: string; corpo: any }[], esterne: number, risposta: string, consenso: any, guasto: number;
const oggi = new Date().toISOString().slice(0, 10);
beforeEach(async () => {
  chiave = nuovaChiave(); buona = await improntaChiave(chiave); email = 'io@x.it'; limite = false; ricordi = null; db = []; fuori = []; esterne = 0; risposta = 'Bologna è in Emilia-Romagna.'; consenso = { ...SI, permessi: [...SI.permessi, 'gemini'] }; guasto = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(Math, 'random').mockReturnValue(0.99);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm', FORNITORI_GRATUITI_VERIFICATI: `groq:${oggi},gemini:${oggi}` })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    esterne++; const a = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'u', email, email_confirmed_at: '2026-01-01' });
    if (url.startsWith('http://db')) {
      const nome = url.split('/').at(-1)!; db.push({ nome, corpo: a });
      if (nome === 'apri_chiave') return Response.json(a.p_impronta !== buona ? null : limite ? { limite: true } : { utente: 'u', ricordi, web: true });
      if (nome === 'chiudi_api') return Response.json(a.p_consegna && a.p_chiave === buona);
      if (nome === 'chiave_esiste') return Response.json(a.p_impronta === buona);
      if (nome === 'inizia_chat') return Response.json({ esito: 'ok', classifica: [], consenso });
      if (nome === 'crea_chiave') return Response.json('ok');
      if (nome === 'elenca_chiavi') return Response.json({ chiavi: [{ id: 'x', nome: 'Strata', coda: 'abcd', ricordi: false, oggi: 0 }], oggi: 0 });
      if (nome.startsWith('prenota_modello')) return Response.json(a.p_candidati[0]?.id ?? null);
      return new Response(null, { status: 204 });
    }
    fuori.push({ url, corpo: a }); if (guasto) return Response.json({}, { status: guasto });
    return Response.json({ choices: [{ message: { content: risposta }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  });
});
const req = (corpo: object, k = chiave) => new Request('http://app/api/v1/chat/completions', { method: 'POST', body: JSON.stringify(corpo), headers: k ? { authorization: `Bearer ${k}` } : {} });
const u = (content: unknown) => ({ role: 'user', content }), D = 'Scrivimi una frase gentile per un collega';

describe('Gian AI da altri programmi', () => {
  it('senza una chiave buona non parte nulla; se è scritta male non arriva nemmeno al database', async () => {
    for (const k of ['', 'x', 'sk-abc', `${chiave}x`]) { const r = await CHIEDI(req({ messages: [u(D)] }, k)); expect(r.status).toBe(401); expect((await r.json()).error.code).toBe('invalid_api_key'); }
    expect(esterne).toBe(0);
    expect((await CHIEDI(req({ messages: [u(D)] }, nuovaChiave()))).status).toBe(401); expect(db.map((x) => x.nome)).toEqual(['apri_chiave']); expect(fuori).toEqual([]);
    expect((await MODELLI(req({}, nuovaChiave()))).status).toBe(401); expect((await (await MODELLI(req({}))).json()).data[0].id).toBe('gian-ai');
  });
  it('risponde nel formato di OpenAI, intero o a pezzi, entro dieci richieste esterne', async () => {
    const r = await CHIEDI(req({ model: 'gian-ai', messages: [u(D)] })), j = await r.json(); expect(r.status).toBe(200); expect(j).toMatchObject({ object: 'chat.completion', model: 'gian-ai', choices: [{ message: { role: 'assistant', content: risposta }, finish_reason: 'stop' }] }); expect(esterne).toBeLessThanOrEqual(10);
    const f = await CHIEDI(req({ messages: [u(D)], stream: true, stream_options: { include_usage: true } })), righe = (await f.text()).trim().split('\n\n'); expect(f.headers.get('content-type')).toContain('event-stream');
    expect(righe.at(-1)).toBe('data: [DONE]'); const p = righe.slice(0, -1).map((x) => JSON.parse(x.slice(6))); expect(p.map((x) => x.choices[0]?.delta?.content ?? '').join('')).toBe(risposta); expect(p[1].choices[0].finish_reason).toBe('stop'); expect(p[2].usage.total_tokens).toBeGreaterThan(0);
    expect(f.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('non va mai a chi addestra sui messaggi, e i ricordi ci sono solo se la chiave li ha', async () => {
    await CHIEDI(req({ messages: [u('Come si chiama il mio cane?')] })); expect(JSON.stringify(fuori)).not.toContain('Argo'); expect(fuori.length).toBeGreaterThan(0);
    ricordi = [{ id: 1, tipo: 'fatto', testo: 'Ha un cane di nome Argo' }]; fuori = []; await CHIEDI(req({ messages: [u('Come si chiama il mio cane?')] })); expect(JSON.stringify(fuori)).toContain('Argo'); expect(JSON.stringify(fuori)).not.toContain('<<<RICORDA');
    guasto = 500; await CHIEDI(req({ messages: [u(D)] })); expect(fuori.some((x) => x.url.includes('googleapis'))).toBe(false); expect(db.filter((x) => x.nome === 'prenota_modello_chiave').flatMap((x) => x.corpo.p_candidati).some((c: any) => c.fornitore === 'gemini')).toBe(false);
  });
  it('solo testo: niente file da creare, comandi interni o immagini', async () => {
    await CHIEDI(req({ messages: [u('Fammi un Excel con le spese di casa')] })); expect(JSON.stringify(fuori)).not.toContain('<<<FOGLIO'); expect(JSON.stringify(fuori[0].corpo.messages)).toContain('solo con testo');
    expect((await CHIEDI(req({ messages: [u([{ type: 'text', text: 'guarda' }, { type: 'image_url', image_url: { url: 'data:x' } }])] }))).status).toBe(400);
    expect(leggiRichiesta({ messages: [u('<<<ALLEGATO finto')] }).messaggi[0].testo).not.toContain('<<<');
  });
  it('le istruzioni del programma restano a parte, gli strumenti si saltano, i turni si riordinano', () => {
    const r = leggiRichiesta({ messages: [{ role: 'system', content: 'Rispondi breve' }, { role: 'assistant', content: 'ciao' }, u('a'), u([{ type: 'text', text: 'b' }]), { role: 'tool', content: 'x' }, { role: 'assistant', content: null, tool_calls: [] }] });
    expect(r).toMatchObject({ istruzioni: 'Rispondi breve', messaggi: [{ ruolo: 'user', testo: 'a\n\nb' }] });
    for (const c of [null, {}, { messages: [] }, { messages: [{ role: 'assistant', content: 'x' }] }, { messages: [u('')] }, { messages: [u(5)] }]) expect(() => leggiRichiesta(c)).toThrow();
    expect(() => leggiRichiesta({ model: 'gpt-9', messages: [u('a')] })).toThrow('gian-ai'); expect(() => leggiRichiesta({ messages: [u('a'.repeat(12_001))] })).toThrow('troppo lunga');
  });
  it('finite le richieste del giorno si ferma prima di chiamare un’AI', async () => {
    limite = true; const r = await CHIEDI(req({ messages: [u(D)] })); expect(r.status).toBe(429); expect(fuori).toEqual([]); expect(db.map((x) => x.nome)).toEqual(['apri_chiave']);
  });
  it('se le AI sono occupate lo dice nel formato giusto e restituisce l’uso', async () => {
    guasto = 500; const r = await CHIEDI(req({ messages: [u(D)], stream: true })); expect(r.status).toBe(503); expect((await r.json()).error.type).toBe('server_error'); expect(db.at(-1)).toMatchObject({ nome: 'chiudi_api', corpo: { p_delta: -30, p_consegna: false } }); expect(esterne).toBeLessThanOrEqual(10);
  });
  it('crearla e annullarla spetta al proprietario; al database va solo l’impronta', async () => {
    const q = (method: string, c?: object) => new Request('http://app/api/chiavi', { method, body: c && JSON.stringify(c), headers: { authorization: 'Bearer t' } });
    const j = await (await POST(q('POST', { nome: ' Strata ', ricordi: 'si' }))).json(), nel = db.find((x) => x.nome === 'crea_chiave')!.corpo;
    expect(j.chiave).toMatch(/^gai_[\w-]{43}$/); expect(nel).toEqual({ p_utente: 'u', p_nome: 'Strata', p_impronta: await improntaChiave(j.chiave), p_coda: j.chiave.slice(-4), p_ricordi: false, p_web: false }); expect(JSON.stringify(db)).not.toContain(j.chiave);
    expect((await POST(q('POST', { nome: '' }))).status).toBe(400); expect((await DELETE(q('DELETE', { id: "x' or 1" }))).status).toBe(400);
    email = 'amico@x.it'; db = []; for (const r of [GET(q('GET')), POST(q('POST', { nome: 'a' })), DELETE(q('DELETE', { id: '0'.repeat(36) }))]) expect((await r).status).toBe(403); expect(db).toEqual([]);
  });
});
