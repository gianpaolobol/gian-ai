// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { rilevaCosto } from '@/server/costi';
import { puoRispondere } from '@/server/destinatari';
import { DI_PARTENZA } from '@/lib/consenso';
import { fornitoreAttivo } from '@/server/modelli';

const oggi = new Date().toISOString().slice(0, 10), n = 'sambanova' as const;
const base = { consenso: DI_PARTENZA, chiuso: false };

describe('SambaNova', () => {
  it('resta spento senza chiave o senza verifica del conto', () => {
    expect(fornitoreAttivo(n, { SAMBANOVA_API_KEY: 'k', FORNITORI_GRATUITI_VERIFICATI: `sambanova:${oggi}` })).toBe(true);
    for (const e of [{ SAMBANOVA_API_KEY: 'k' }, { FORNITORI_GRATUITI_VERIFICATI: `sambanova:${oggi}` }]) expect(fornitoreAttivo(n, e)).toBe(false);
  });
  it('risponde solo al proprietario: domande e ricordi sì, file e altre app no', () => {
    expect(puoRispondere(n, { ...base, proprietario: true }, {})).toBe(true);
    expect(puoRispondere(n, { ...base, proprietario: true, chiuso: true, soloMemoria: true }, {})).toBe(true);
    expect(puoRispondere(n, { ...base, proprietario: true, chiuso: true }, {})).toBe(false);
    expect(puoRispondere(n, { ...base, proprietario: false }, {})).toBe(false);
    expect(puoRispondere(n, { ...base, proprietario: false, chiuso: true, soloMemoria: true }, {})).toBe(false);
    expect(puoRispondere(n, { ...base, proprietario: true, chiuso: true, soloMemoria: true }, { DESTINATARI_RISERVATI: 'groq' })).toBe(false);
  });
  it('se al conto risulta collegato un pagamento si blocca', async () => {
    const prova = async (h: Record<string, string>, stato = 200) => { let bloccato = false; const c = await rilevaCosto(n, new Response('{}', { status: stato, headers: h }), {}, { prenota: async () => null, pausa: async () => { bloccato = true; } }); return [c, bloccato]; };
    expect(await prova({ 'x-ratelimit-limit-requests-day': '20' })).toEqual([false, false]);
    expect(await prova({ 'x-ratelimit-limit-requests-day': '12000' })).toEqual([true, true]);
    expect(await prova({}, 402)).toEqual([true, true]);
  });
});
