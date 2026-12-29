import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rispondi } from '@/server/orchestratore';
import { ANTEPRIMA, TESTO_RISULTATI, brani, copre, debole, riformula, scegli, type Trovata } from '@/server/profondita';

const oggi = new Date().toISOString().slice(0, 10), D = 'Quanto costa l’abbonamento annuale alla piscina Verdini?';
const riempi = (n: number) => Array.from({ length: n }, (_, i) => `Paragrafo ${i} che racconta la storia del quartiere, dei portici e dei giardini senza dire altro di utile a chi legge.`).join('\n\n');
const pagina = `${riempi(60)}\n\nL’abbonamento annuale alla piscina costa 310 euro, ridotto 240.\n\n${riempi(60)}`;
const t = (x: Partial<Trovata>): Trovata => ({ titolo: '', url: 'https://x.it/a', testo: 'altro', intera: '', punti: 0, ...x });

describe('leggere le pagine giuste', () => {
  it('in una pagina lunga trova il brano che risponde, anche se sta in fondo', () => {
    const b = brani(pagina, D, 1_900); expect(b).toContain('310 euro'); expect(b.length).toBeLessThanOrEqual(1_900);
    expect(brani('breve', D, 100)).toBe('breve'); expect(brani(riempi(80), 'zanzara tigre', 500)).toBe(riempi(80).slice(0, 500));
    expect(brani('x'.repeat(500_000), D, 1_900).length).toBeLessThanOrEqual(1_900);
  });
  it('mette prima le pagine pertinenti, legge a fondo solo quelle e non ripete lo stesso indirizzo', () => {
    const f = scegli([...Array.from({ length: 9 }, (_, i) => t({ url: `https://altro.it/${i}`, testo: 'z'.repeat(1_200), intera: riempi(100), punti: 0.9 })), t({ url: 'https://piscina.it/tariffe', titolo: 'Tariffe', intera: pagina, punti: 0.1 }), t({ url: 'https://www.piscina.it/tariffe/?a=1', intera: pagina })], D);
    expect(f[0].url).toBe('https://piscina.it/tariffe'); expect(f[0].testo).toContain('310 euro'); expect(f.filter((x) => x.url.includes('piscina'))).toHaveLength(1);
    expect(f.slice(3).every((x) => x.testo.length <= ANTEPRIMA)).toBe(true); expect(f.reduce((n, x) => n + x.testo.length, 0)).toBeLessThanOrEqual(TESTO_RISULTATI);
  });
  it('riformula solo con parole dell’utente, e solo se cambia qualcosa', () => {
    expect(riformula(D)).toBe('costa abbonamento annuale piscina Verdini'); expect(riformula('orari piscina Verdini')).toBeNull(); expect(riformula('Come stai?')).toBeNull();
    expect(copre('Gli orari della piscina', 'orario piscine')).toBe(1); expect(debole([t({ testo: 'La piscina' })], D)).toBe(true); expect(debole([t({ intera: pagina, titolo: 'Verdini' })], D)).toBe(false);
  });
});

describe('seconda ricerca', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); }); afterEach(() => vi.restoreAllMocks());
  let query: string[], contate: boolean[];
  const cerca = async (domanda: string, risposte: (() => Response)[], esterne = 6, altro: object = {}) => {
    query = []; contate = []; let sistema = '', usate = 0;
    const r = await rispondi([{ ruolo: 'user', testo: domanda }], { prenota: async (c: any[]) => { usate++; return c[0]?.id ?? null; }, pausa: async () => { usate++; } } as any, { proprietario: false, consenso: [], riservata: false, esterne, env: { GROQ_API_KEY: 'g', TAVILY_KEY: 't', FORNITORI_GRATUITI_VERIFICATI: `groq:${oggi},tavily:${oggi}` },
      ricerca: { ambito: 'x', riusa: false, salva: async () => {}, prenota: async (c: any[], _p: any, _i: any, prima: boolean) => { usate++; contate.push(prima); const m = c.find((x) => x.id === 'web-tavily'); return m ? { id: m.id } : {}; } } as any,
      fetch: (async (u: string, i: any) => { usate++; const c = JSON.parse(i.body); if (u.includes('tavily')) { query.push(c.query); return risposte[query.length - 1](); } sistema = JSON.stringify(c.messages); return Response.json({ choices: [{ message: { content: 'Ecco.' } }] }); }) as any, ...altro });
    expect(usate).toBeLessThanOrEqual(esterne); return { r, sistema };
  };
  const da = (...results: object[]) => () => Response.json({ results, usage: { credits: 1 } }), Q = `Cerca sul web: ${D}`;
  const vaga = { title: 'Quartiere', url: 'https://altro.it/1', content: 'Storia del quartiere' }, buona = { title: 'Piscina Verdini, tariffe', url: 'https://piscina.it/t', content: 'Tariffe', raw_content: pagina, score: 0.8 };
  it('se la prima risponde non ne parte un’altra', async () => { const { r, sistema } = await cerca(Q, [da(buona)]); expect(query).toHaveLength(1); expect(sistema).toContain('310 euro'); expect(r.web).toBe(true); });
  it('se la prima non risponde riprova una volta con altre parole; per la persona conta una ricerca', async () => {
    const { r, sistema } = await cerca(Q, [da(vaga), da(buona)]); expect(query).toHaveLength(2); expect(query[1]).toBe('costa abbonamento annuale piscina Verdini'); expect(contate).toEqual([true, false]); expect(sistema).toContain('310 euro'); expect(r.testo).toContain('piscina.it');
    await cerca(Q, [da(vaga), da(vaga)]); expect(query).toHaveLength(2);
  });
  it('se la seconda si guasta usa ciò che aveva trovato la prima', async () => { const { r, sistema } = await cerca(Q, [da(vaga), () => new Response('{}', { status: 500 })]); expect(sistema).toContain('Storia del quartiere'); expect(r.web).toBe(true); });
  it('senza richieste di riserva non riprova', async () => { const { r } = await cerca(Q, [da(vaga)], 5); expect(query).toHaveLength(1); expect(r.web).toBe(true); });
  it('anche la seconda chiede i contatti di lavoro, mai il cellulare', async () => { await cerca('Numero di cellulare di Mario Rovelli', [da(vaga), da(vaga)]); expect(query.join(' ')).not.toMatch(/cellulare/i); expect(query[0]).toContain('contatti di lavoro'); });
});
