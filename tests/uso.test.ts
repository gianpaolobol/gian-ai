// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DI_PARTENZA } from '@/lib/consenso';
import { MODELLI } from '@/server/modelli';
import { contaUso, type Riga } from '@/server/uso';

const ora = Date.parse('2026-12-27T21:58:00Z'), oggi = '2026-12-27', V = new Date().toISOString().slice(0, 10);
const env = { GROQ_API_KEY: 'g', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), OPENROUTER_APIKEY: 'o', GEMINI_API_KEY: 'm', SAMBANOVA_KEY: 's', TAVILY_KEY: 't', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'openrouter', 'gemini', 'sambanova', 'tavily'].map((x) => `${x}:${V}`).join(',') };
const riga = (modello: string, richieste_giorno: number, giorno = oggi, pausa_fino: string | null = null): Riga => ({ modello, giorno, richieste_giorno, pausa_fino });
const tetti = (...f: string[]) => MODELLI.filter((m) => f.includes(m.fornitore)).reduce((n, m) => n + m.giorno, 0), c = (r: Riga[], cercate = 0, consenso: readonly string[] = DI_PARTENZA, e: object = env) => contaUso(r, cercate, consenso, e as any, ora);

describe('uso reale di oggi', () => {
  it('il totale è la somma dei tetti delle AI accese, e solo quelle', () => {
    expect(c([]).ai).toEqual({ usate: 0, totale: tetti('groq', 'cloudflare', 'openrouter') });
    expect(c([], 0, [...DI_PARTENZA, 'gemini']).ai.totale).toBe(tetti('groq', 'cloudflare', 'openrouter', 'gemini'));
    expect(c([], 0, DI_PARTENZA, { ...env, CLOUDFLARE_TOKEN: '' }).ai.totale).toBe(tetti('groq', 'openrouter'));
    expect(c([], 0, DI_PARTENZA, { ...env, FORNITORI_GRATUITI_VERIFICATI: '' }).ai).toEqual({ usate: 0, totale: 0 });
  });
  it('conta ciò che il database ha contato oggi, non ieri', () => {
    expect(c([riga('groq-120b', 12), riga('cloudflare-20b', 3), riga('groq-20b', 80, '2026-12-26'), riga('web-groq', 9)]).ai.usate).toBe(15);
  });
  it('un fornitore fermo a lungo non è capacità disponibile; una pausa breve sì', () => {
    const tutto = c([]).ai.totale, r = c([riga('groq-120b', 12), riga('fornitore:groq', 0, oggi, '2026-12-28T10:00:00Z')]);
    expect(r.ai).toEqual({ usate: 12, totale: tetti('cloudflare', 'openrouter') + 12 }); expect(r.fermi).toEqual(['Groq']);
    expect(c([riga('groq-120b', 0, oggi, '2026-12-27T21:59:00Z')]).ai.totale).toBe(tutto); expect(c([riga('groq-120b', 5, oggi, '2026-12-28T21:00:00Z')]).ai.totale).toBe(tutto - 70 + 5);
  });
  it('ricerche: vale il limite più stretto fra persona e motori', () => {
    expect(contaUso([], 0, DI_PARTENZA, { ...env, RICERCA_0013: "applicata" }, ora).ricerche.totale).toBe(62);
    expect(c([]).ricerche).toEqual({ usate: 0, totale: 40 }); expect(c([], 4).ricerche).toEqual({ usate: 4, totale: 40 });
    expect(c([riga('web-groq', 30), riga('web-tavily', 27)], 4).ricerche).toEqual({ usate: 4, totale: 9 }); expect(c([], 0, ['groq']).ricerche.totale).toBe(0);
  });
  it('voce e immagini seguono i permessi; l’ora della ricarica è quella italiana', () => {
    expect(c([riga('groq-whisper-v3', 7), riga('cloudflare-flux2', 2)])).toMatchObject({ voce: { usate: 7, totale: 200 }, immagini: { usate: 2, totale: 25 }, ricarica: '01:00' }); expect(c([], 0, ['groq']).voce.totale).toBe(0);
    expect(contaUso([], 0, DI_PARTENZA, env as any, Date.parse('2027-07-01T10:00:00Z')).ricarica).toBe('02:00');
  });
});

it('separa i modelli e segnala la scadenza senza modificarla', () => {
  const quando = Date.parse(V + 'T00:00:00Z');
  const esito = contaUso([], 0, DI_PARTENZA, env, quando + 25 * 86400000);
  expect(esito.avvisi.some(x => x.includes('Groq'))).toBe(true);
  expect(esito.modelli.reduce((n, m) => n + m.totale, 0)).toBe(esito.ai.totale);
  expect(contaUso([], 0, DI_PARTENZA, env, quando).avvisi).toEqual([]);
});

// [Codex] I tetti locali e i saldi del fornitore non sono intercambiabili.
it('avverte a quattro quinti, mostra Tavily e dimentica il consumo di ieri', () => {
  const u = c([riga('groq-120b', 56), riga('web-tavily', 27), riga('gemini-lite', 50, '2026-12-26')]);
  expect(u.avvisi).toHaveLength(2);
  expect(u.web).toContainEqual({ id: 'web-tavily', nome: 'Tavily', usate: 27, totale: 32, pausa: false });
});
it('non inventa residui o crediti da metadati mancanti o non validi', async () => {
  const { misura } = await import('@/server/monitor');
  const r = new Response('', { status: 429, headers: { 'x-ratelimit-remaining-requests': '-2' } });
  expect(misura('groq-120b', 0, r, { error: { message: 'tokens per day' } })).toMatchObject({ motivo: 2, richieste: null, minuto: null });
  expect(misura('web-tavily', 0, r, { usage: { credits: 1 } })?.crediti).toBe(1);
  expect(misura('gemini-lite', 0)?.stato).toBe(0);
  expect(misura('dato privato', 0)).toBeNull();
});
it('Tavily usa solo GET, rispetta il limite della chiave e scarta piani incerti', async () => {
  const { leggiTavily } = await import('@/server/monitor');
  const account = { current_plan: 'Researcher', plan_usage: 198, plan_limit: 1000 };
  const leggi = (key: object) => leggiTavily('finta', async (url, init) => {
    expect(url).toBe('https://api.tavily.com/usage');
    expect(init?.method).toBe('GET');
    return Response.json({ key, account });
  });
  expect((await leggi({ limit: null }))?.residui).toBe(802);
  expect((await leggi({ limit: 50, usage: 45 }))?.residui).toBe(5);
  expect(await leggi({})).toBeNull();
  expect(await leggi({ limit: 50 })).toBeNull();
  account.current_plan = 'altro';
  expect(await leggi({ limit: null })).toBeNull();
});
