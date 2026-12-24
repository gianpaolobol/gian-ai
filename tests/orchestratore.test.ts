import { describe, expect, it, vi } from 'vitest';
import { MODELLI, gratuito, type Modello } from '@/server/modelli';
import { Esaurito, attesaDa, classifica, disponibili, ordina, rispondi, taglia, type Quote } from '@/server/orchestratore';

vi.spyOn(console, 'warn').mockImplementation(() => {});

const env = {
  GROQ_API_KEY: 'g', GEMINI_API_KEY: 'x', OPENROUTER_API_KEY: 'o', MISTRAL_API_KEY: 'm',
  FORNITORI_GRATUITI_VERIFICATI: 'groq, gemini,openrouter,mistral',
};
const domanda = [{ ruolo: 'user' as const, testo: 'ciao' }];
const ok = (testo: string, extra = {}, headers = {}) => Response.json({ choices: [{ message: { content: testo } }], ...extra }, { headers });

function banco(risposte: (modello: string) => Response | Promise<Response>) {
  const chiamate: { modello: string; url: string; corpo: any }[] = [];
  const pause = new Map<string, number>();
  const quote: Quote = { prenota: async (id) => !pause.has(id), pausa: async (id, s) => { pause.set(id, s); } };
  const finta = (async (url: string, init: RequestInit) => {
    const corpo = JSON.parse(String(init.body));
    chiamate.push({ modello: corpo.model, url, corpo });
    return risposte(corpo.model);
  }) as unknown as typeof fetch;
  const vai = (o = {}) => rispondi(domanda, quote, { proprietario: false, consensoDati: true, env, fetch: finta, ...o });
  return { chiamate, pause, quote, vai };
}

describe('costo zero', () => {
  it('OpenRouter passa solo in forma gratuita', () => {
    const m = MODELLI.find((x) => x.fornitore === 'openrouter')!;
    expect(gratuito(m)).toBe(true);
    expect(gratuito({ ...m, modello: 'anthropic/claude' } as Modello)).toBe(false);
  });
  it('una chiave senza conferma dell’account gratuito non basta', () => {
    const o = { proprietario: true, consensoDati: true };
    expect(disponibili({ ...o, env: { ...env, FORNITORI_GRATUITI_VERIFICATI: '' } })).toEqual([]);
    expect(new Set(disponibili({ ...o, env: { ...env, FORNITORI_GRATUITI_VERIFICATI: 'groq' } }).map((m) => m.fornitore))).toEqual(new Set(['groq']));
  });
  it('blocca OpenRouter se compare un costo', async () => {
    const b = banco(() => ok('ciao', { usage: { cost: 0.001 } }));
    await b.vai({ env: { ...env, FORNITORI_GRATUITI_VERIFICATI: 'openrouter' } });
    expect(b.pause.get('openrouter-free')).toBeGreaterThan(86_400 * 365);
  });
  it('blocca tutto Groq se i limiti sono da account a pagamento', async () => {
    const b = banco(() => ok('ciao', {}, { 'x-ratelimit-limit-requests': '500000' }));
    await b.vai();
    expect([...b.pause.keys()].filter((k) => k.startsWith('groq'))).toHaveLength(3);
  });
});

describe('riservatezza', () => {
  it('Gemini solo al proprietario; chi addestra solo con consenso', () => {
    const f = (o: object) => new Set(disponibili({ proprietario: false, consensoDati: false, env, ...o }).map((m) => m.fornitore));
    expect(f({})).toEqual(new Set(['groq', 'openrouter']));
    expect(f({ consensoDati: true })).toEqual(new Set(['groq', 'openrouter', 'mistral']));
    expect(f({ proprietario: true, consensoDati: true }).has('gemini')).toBe(true);
    expect(f({ proprietario: true }).has('gemini')).toBe(false);
  });
  it('non scrive nei log né testi né chiavi', async () => {
    const log = vi.mocked(console.warn); log.mockClear();
    const b = banco(() => new Response('segreto', { status: 500 }));
    await expect(b.vai()).rejects.toBeInstanceOf(Esaurito);
    const scritto = JSON.stringify(log.mock.calls);
    expect(log).toHaveBeenCalled();
    expect(scritto).not.toMatch(/ciao|segreto|Bearer/);
  });
});

describe('passaggio al modello successivo', () => {
  it('su 429 rispetta Retry-After e cambia modello', async () => {
    const b = banco((m) => (m === 'openai/gpt-oss-20b' ? new Response('{}', { status: 429, headers: { 'retry-after': '120' } }) : ok('eccomi')));
    expect((await b.vai()).testo).toBe('eccomi');
    expect(b.pause.get('groq-20b')).toBe(120);
    expect(b.chiamate).toHaveLength(2);
  });
  it('con chiave rifiutata salta l’intero fornitore', async () => {
    const b = banco((m) => (/gpt-oss|qwen/.test(m) ? new Response('{}', { status: 401 }) : ok('altro')));
    expect((await b.vai()).fornitore).not.toBe('Groq');
    expect(b.chiamate.filter((c) => c.url.includes('groq'))).toHaveLength(1);
  });
  it('supera errori di rete e risposte vuote', async () => {
    let n = 0;
    const b = banco(() => { n++; if (n === 1) throw new TypeError('rete'); return ok(n === 2 ? '<think>uhm</think>' : 'ok'); });
    expect((await b.vai()).testo).toBe('ok');
  });
  it('se sono tutti esauriti lo dice', async () => {
    const b = banco(() => new Response('{}', { status: 429 }));
    await expect(b.vai()).rejects.toBeInstanceOf(Esaurito);
  });
  it('se i contatori non rispondono non chiama nessuno', async () => {
    const b = banco(() => ok('x'));
    b.quote.prenota = async () => { throw new Error('contatori'); };
    await expect(b.vai()).rejects.toThrow('contatori');
    expect(b.chiamate).toHaveLength(0);
  });
});

describe('scelta', () => {
  it('riconosce il tipo di domanda', () => {
    expect(classifica('ciao')).toBe('veloce');
    expect(classifica('correggi questo script python')).toBe('codice');
    expect(classifica('Confronta le due soluzioni')).toBe('ragionamento');
    expect(classifica('Scrivi una lettera al comune')).toBe('scrittura');
    expect(classifica('Confronta', true)).toBe('veloce');
  });
  it('mette per primo il modello scelto, ma tiene gli altri di riserva', () => {
    const o = ordina(MODELLI, 'codice', 'mistral-small');
    expect(o[0].id).toBe('mistral-small');
    expect(o).toHaveLength(MODELLI.length);
  });
  it('taglia la cronologia tenendo l’ultima domanda', () => {
    const lunghi = Array.from({ length: 21 }, (_, i) => ({ ruolo: i % 2 ? ('assistant' as const) : ('user' as const), testo: `${i} `.padEnd(2_000, 'x') }));
    const t = taglia(lunghi);
    expect(t.at(-1)).toEqual(lunghi.at(-1));
    expect(t[0].ruolo).toBe('user');
    expect(t.reduce((s, m) => s + m.testo.length, 0)).toBeLessThanOrEqual(14_000);
  });
  it('interpreta Retry-After in secondi, come data o assente', () => {
    const r = (v?: string) => attesaDa(new Response(null, { headers: v ? { 'retry-after': v } : {} }));
    expect(r('2.4')).toBe(3);
    expect(r()).toBe(60);
    expect(r(new Date(Date.now() + 30_000).toUTCString())).toBeGreaterThan(25);
    expect(r('9999999')).toBe(86_400);
  });
});
