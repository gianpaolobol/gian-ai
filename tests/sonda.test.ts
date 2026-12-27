// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-ignore modulo di sola prova, senza tipi
import { DOMANDE, MODELLI, sonda, verificato } from './reali/gemini.sonda.mjs';

const oggi = new Date().toISOString().slice(0, 10), env = { GEMINI_API_KEY: 'finta', FORNITORI_GRATUITI_VERIFICATI: `gemini:${oggi}` };
const conta = (risposta: () => Response) => { const urls: string[] = []; return { urls, f: (async (u: any) => { urls.push(String(u)); return risposta(); }) as typeof fetch }; };

describe('prova dei modelli Gemini', () => {
  it('senza chiave o senza verifica scritta da Gian non parte nessuna richiesta', async () => {
    for (const e of [{}, { GEMINI_API_KEY: 'k' }, { ...env, GEMINI_API_KEY: '' }, { ...env, FORNITORI_GRATUITI_VERIFICATI: 'gemini:2020-01-01' }, { ...env, FORNITORI_GRATUITI_VERIFICATI: 'gemini:2099-01-01' }, { ...env, FORNITORI_GRATUITI_VERIFICATI: `groq:${oggi}` }]) {
      const c = conta(() => new Response('{}')); expect(await sonda(e, c.f, () => {}, 0)).toBeNull(); expect(c.urls).toHaveLength(0);
    }
    expect(verificato(env)).toBe(true);
  });
  it('resta nell’elenco chiuso e nel tetto, e non scrive le risposte nei registri', async () => {
    const c = conta(() => Response.json({ candidates: [{ content: { parts: [{ text: 'RISPOSTA-INTERA 240 euro, 19' }] } }] })), righe: string[] = [];
    await sonda(env, c.f, (r: string) => righe.push(r), 0);
    expect(c.urls).toHaveLength(MODELLI.length * DOMANDE.length); expect(c.urls.every((u) => u.startsWith('https://generativelanguage.googleapis.com/'))).toBe(true);
    expect(righe.join()).not.toContain('RISPOSTA-INTERA'); expect(righe.join()).not.toContain('finta'); expect(righe[0]).toContain('FUNZIONA');
  });
  it('al primo 402 si ferma; con 429 non insiste su quel modello', async () => {
    const paga = conta(() => new Response('{}', { status: 402 })); expect(await sonda(env, paga.f, () => {}, 0)).toBeNull(); expect(paga.urls).toHaveLength(1);
    const piena = conta(() => new Response('{}', { status: 429 })); await sonda(env, piena.f, () => {}, 0); expect(piena.urls).toHaveLength(MODELLI.length);
  });
});
