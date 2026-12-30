// [Codex] La raccolta facoltativa non prende il posto della chiusura del turno.
import { afterEach, expect, it, vi } from 'vitest';
import { fineTurno } from '@/server/contesto';
import { Turno } from '@/server/turno';
import { leggiTavily, misura } from '@/server/monitor';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it.each([200, 404, 503, 0])('chiude e rimborsa prima del monitor con esito %i', async stato => {
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://db.invalid');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'p');
  vi.stubEnv('SUPABASE_SECRET_KEY', 's');
  const richieste: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const nome = url.split('/').at(-1)!;
    richieste.push(nome);
    if (nome === 'fine_turno') {
      expect(JSON.parse(String(init.body))).toMatchObject({ p_delta: -10, p_pause: { prova: 30 } });
      return new Response(null, { status: 204 });
    }
    if (!stato) throw Error('risposta persa');
    return new Response(null, { status: stato });
  });
  for (const n of [8, 9, 10]) {
    const t = new Turno();
    t.richieste = n;
    t.spazioMisure = true;
    t.misure.push(misura('groq-120b', performance.now())!);
    richieste.length = 0;
    await fineTurno(t, -10, { prova: 30 });
    await fineTurno(t);
    expect(richieste).toEqual(n === 8 ? ['fine_turno', 'registra_misure'] : ['fine_turno']);
  }
});
it('Tavily separa gli extra dal piano e riusa la lettura simultanea', async () => {
  const mock = vi.fn(async () => Response.json({
    account: { current_plan: 'Researcher', plan_usage: 100, plan_limit: 1000, paygo_usage: 25, paygo_limit: 100 },
    key: { limit: null },
  }));
  vi.stubGlobal('fetch', mock);
  const [a,b] = await Promise.all([leggiTavily('mock'),leggiTavily('mock')]);
  expect(mock).toHaveBeenCalledTimes(1);
  expect(a).toEqual(b);
  expect(a).toMatchObject({ paygoUso: 25, paygoLimite: 100, residui: 900 });
});
