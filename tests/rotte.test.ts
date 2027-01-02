import { conTurni } from './aiuti/turni';
import { SI } from './aiuti/consenso';
import { beforeEach, expect, it, vi } from 'vitest';
import { POST as chat } from '@/app/api/chat+api';
import { GET as stato, POST as collaudo } from '@/app/api/diagnosi+api';
import { POST as trascrivi } from '@/app/api/trascrivi+api';

// Le rotte vere, con un solo fetch finto che fa da Supabase e da Groq.
const pause = new Set<string>();
let ai = 0;
let limiteGroq = '100';
let guasto: number | string | null = null;

beforeEach(() => {
  pause.clear(); ai = 0; guasto = null; limiteGroq = '100';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'http://db');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'p');
  vi.stubEnv('SUPABASE_SECRET_KEY', 's');
  vi.stubEnv('PROPRIETARIO_EMAIL', 'io@x.it');
  vi.stubEnv('GROQ_API_KEY', 'g');
  vi.stubEnv('FORNITORI_GRATUITI_VERIFICATI', `groq:${new Date().toISOString().slice(0, 10)}`);
  vi.stubGlobal('fetch', conTurni(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: '2026-01-01' });
    if (url.includes('/rpc/')) {
      const a = JSON.parse(String(init?.body)); if (url.endsWith('leggi_consenso')) return Response.json(SI);
      if (url.endsWith('prenota_uso')) return Response.json('ok'); if (url.endsWith('inizia_chat')) return Response.json({ esito: 'ok', classifica: [], consenso: SI });
      Object.keys(a.p_pause ?? {}).forEach((k) => pause.add(k));
      if (url.endsWith('prenota_modello')) {
        const libero = a.p_candidati.find((c: any) => !pause.has(c.id) && !pause.has(`fornitore:${c.fornitore}`));
        return Response.json(libero?.id ?? null);
      }
      return new Response(null, { status: 204 });
    }
    if (url.startsWith('http://db')) return Response.json([]);
    ai++;
    const h = { headers: { 'x-ratelimit-limit-requests': limiteGroq } };
    if (typeof guasto === 'number') return Response.json({}, { ...h, status: guasto });
    if (typeof guasto === 'string') return Response.json({ choices: [{ message: { content: guasto } }] }, h);
    return url.endsWith('/transcriptions') ? Response.json({ text: 'ciao', duration: 2 }, h) : Response.json({ choices: [{ message: { content: 'ciao' } }] }, h);
  }));
});

const req = (tipo: string, body?: BodyInit) => new Request('http://app/api/x', { method: body ? 'POST' : 'GET', body, headers: { authorization: 'Bearer t', 'content-type': tipo } });
const domanda = () => req('application/json', JSON.stringify({ messaggi: [{ ruolo: 'user', testo: 'ciao' }] }));
const audio = () => req('audio/webm', new Uint8Array(2_000));

it('con account gratuito chat e trascrizione funzionano', async () => {
  expect((await chat(domanda())).status).toBe(200);
  expect(await (await trascrivi(audio())).json()).toEqual({ testo: 'ciao' });
});

it('se la chat rileva un conto a pagamento si fermano anche trascrizione e collaudo', async () => {
  limiteGroq = '500000';
  expect((await chat(domanda())).status).toBe(503);
  expect(ai).toBe(1);
  limiteGroq = '100';
  expect((await trascrivi(audio())).status).toBe(503);
  const c = await (await collaudo(req('application/json', '{"modello":"groq-20b"}'))).json();
  expect(c.esito).toBe('nessuna risposta utilizzabile');
  expect(ai).toBe(1);
});

it('se la trascrizione rileva un conto a pagamento scarta il testo e ferma la chat', async () => {
  limiteGroq = '500000';
  const r = await trascrivi(audio());
  expect(r.status).toBe(503);
  expect(JSON.stringify(await r.json())).not.toContain('ciao');
  limiteGroq = '100';
  expect((await chat(domanda())).status).toBe(503);
  expect(ai).toBe(1);
});

it('la diagnosi in lettura non chiama nessun fornitore', async () => {
  const d = await (await stato(req('application/json'))).json();
  expect(d.modelli[0]).toEqual({ id: 'groq-120b', etichetta: 'GPT-OSS 120B', fornitore: 'Groq', attivo: true, esito: 'pronto' });
  expect(JSON.stringify(d.modelli)).not.toMatch(/mistral|spento/i);
  expect(ai).toBe(0);
});

// [Codex] Un 503 finale non dimostra che la quota del conto sia esaurita.
it.each(['   ', '', 503, 429])('evita diagnosi improprie dopo %j', async (caso) => {
  guasto = caso;
  const r = await chat(domanda());
  expect(r.status).toBe(503);
  expect(ai).toBeGreaterThan(0);
  const testo = await r.text();
  expect(testo).toContain('risposta utilizzabile');
  expect(testo).not.toMatch(/occupat|esaurit[ei]/i);
});
