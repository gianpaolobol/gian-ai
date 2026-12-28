import { conTurni } from './aiuti/turni';
import { SI } from './aiuti/consenso';
import { beforeEach, expect, it, vi } from 'vitest';
import { DELETE, GET, POST } from '@/app/api/inviti+api';
import { POST as chat } from '@/app/api/chat+api';

let email = 'io@x.it';
let richieste: { url: string; metodo: string; corpo?: string; chiave: string | null }[] = [];
let uso = 'ok';
beforeEach(() => {
  email = 'io@x.it'; richieste = []; uso = 'ok';
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it' })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', conTurni(async (url: string, init: RequestInit = {}) => {
    richieste.push({ url, metodo: init.method ?? 'GET', corpo: init.body as string, chiave: new Headers(init.headers).get('apikey') });
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' });
    if (url.endsWith('prenota_uso')) return Response.json(uso);
    if (url.endsWith('inizia_chat')) return Response.json(uso === 'ok' ? { esito: uso, classifica: [], consenso: SI } : { esito: uso });
    if (url.includes('/inviti') && (init.method ?? 'GET') === 'GET') return Response.json([{ email: 'amico@x.it' }]);
    return new Response(null, { status: url.includes('/inviti') && String(init.body).includes('doppio') ? 409 : 204 });
  }));
});
const req = (method: string, body?: object) => new Request('http://app/api/inviti', { method, body: body && JSON.stringify(body), headers: { authorization: 'Bearer t' } });

it('solo il proprietario vede e cambia gli inviti', async () => {
  email = 'amico@x.it';
  for (const r of [GET(req('GET')), POST(req('POST', { email: 'a@b.it' })), DELETE(req('DELETE', { email: 'a@b.it' }))]) expect((await r).status).toBe(403);
  expect(richieste.some((r) => r.url.includes('/inviti'))).toBe(false);
});
it('aggiunge in minuscolo, accetta un doppione e non tocca mai il proprietario', async () => {
  expect(await (await POST(req('POST', { email: ' Amico@X.it ' }))).json()).toEqual({ inviti: ['amico@x.it'] });
  expect(richieste.find((r) => r.metodo === 'POST')).toMatchObject({ corpo: '{"email":"amico@x.it"}', chiave: 's' });
  expect((await POST(req('POST', { email: 'doppio@x.it' }))).status).toBe(200);
  await DELETE(req('DELETE', { email: 'a+b@x.it' }));
  expect(richieste.find((r) => r.metodo === 'DELETE')!.url).toBe('http://db/rest/v1/inviti?proprietario=is.false&email=eq.a%2Bb%40x.it');
});
it('rifiuta indirizzi non validi', async () => {
  for (const e of ['', 'x', 'a@b', 'a@b.it,c@d.it', 5]) expect((await POST(req('POST', { email: e }))).status).toBe(400);
});
it('senza invito l’AI non parte', async () => {
  uso = 'non_invitato';
  const r = await chat(new Request('http://app/api/chat', { method: 'POST', body: JSON.stringify({ messaggi: [{ ruolo: 'user', testo: 'x' }] }), headers: { authorization: 'Bearer t' } }));
  expect(r.status).toBe(403);
  expect(richieste.some((x) => /completions|prenota_modello/.test(x.url))).toBe(false);
});
