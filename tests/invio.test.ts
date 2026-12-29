import { expect, it, vi } from 'vitest';
import { attesta, provenienza } from '@/server/provenienza';

/** L'app taglia le chat lunghe: il server deve poterle ancora riconoscere. */
const f = vi.hoisted(() => ({ corpi: [] as any[] }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } })); vi.mock('expo/fetch', () => ({ fetch: vi.fn() })); vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('@/lib/supabase', () => ({ supabase: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }) }));
it('di una chat di qualunque lunghezza arrivano al massimo 40 messaggi, e la storia resta dimostrabile', async () => {
  vi.stubGlobal('fetch', async (_: string, i: RequestInit) => { f.corpi.push(JSON.parse(String(i.body))); return Response.json({ testo: 'x' }); });
  const { chiedi } = await import('@/lib/api'), chat: any[] = [];
  for (let n = 0; n < 34; n++) {
    // Ogni tanto una domanda resta senza risposta: la rete cade davvero.
    chat.push({ ruolo: 'user', testo: `d${n}` }); if (n % 5 === 3) continue;
    const c = structuredClone(chat); await chiedi(c, {}); const { messaggi, seme } = f.corpi.at(-1); expect(messaggi.length).toBeLessThanOrEqual(40); expect(messaggi.at(-1).testo).toBe(`d${n}`);
    const storia = await provenienza('s', '00000000-0000-4000-8000-0000000000aa', messaggi, seme); expect([...storia.origini], `scambio ${n}`).toEqual(n ? ['m'] : []);
    chat.push({ ruolo: 'assistant', testo: `r${n}`, prova: await attesta('s', '00000000-0000-4000-8000-0000000000aa', storia, `r${n}`, n ? [] : ['m']) });
  }
  expect(chat.length).toBeGreaterThan(50); expect(f.corpi.at(-1).seme).toBeTruthy();
});
