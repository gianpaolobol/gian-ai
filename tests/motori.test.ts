import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { puoCercare } from '@/server/destinatari';
import { MODELLI } from '@/server/modelli';
import { rispondi } from '@/server/orchestratore';
import { MOTORI, motoriAttivi } from '@/server/ricerca';

const oggi = new Date().toISOString().slice(0, 10), env = { GROQ_API_KEY: 'g', TAVILY_KEY: 't', FORNITORI_GRATUITI_VERIFICATI: `groq:${oggi},tavily:${oggi}` }, acceso = { ...env, WEB_GROQ_20B: 'acceso' };
const venti = MODELLI.find((m) => m.id === 'groq-20b')!;
describe('GPT-OSS 20B come terzo motore', () => {
  it('spento di partenza; acceso è l’ultimo e chat e ricerca usano lo stesso contatore di 100 richieste', () => {
    expect(motoriAttivi(env).map((m) => m.id)).toEqual(['web-groq', 'web-tavily']); expect(motoriAttivi(acceso).map((m) => m.id)).toEqual(['web-groq', 'web-tavily', 'groq-20b']);
    // Stesso id = stessa riga in uso_modelli: anche accendendolo a metà giornata, o con copie del server diverse, la somma non supera il limite.
    const m = MOTORI.find((x) => x.id === 'groq-20b')!; expect(m.id).toBe(venti.id); expect(m.giorno).toBe(venti.giorno); expect(venti.giorno).toBe(100);
  });
  it('con dati riservati segue lo stesso permesso di Groq', () => {
    const p = { proprietario: true, chiuso: true, consenso: ['web'] }; expect(puoCercare('groq-20b', p, {})).toBe(false); expect(puoCercare('groq-20b', { ...p, consenso: ['web', 'groq'] }, {})).toBe(true); expect(puoCercare('groq-20b', { ...p, consenso: ['web', 'groq'] }, { DESTINATARI_RISERVATI: 'tavily' })).toBe(false);
  });
  it('risponde quando gli altri due sono esauriti, con il suo nome', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {}); const usati: string[] = [], fermi = new Set<string>();
    const r = await rispondi([{ ruolo: 'user', testo: 'notizie principali di oggi' }], { prenota: async (c: any[]) => c[0]?.id ?? null, pausa: async () => {} } as any, { proprietario: false, consenso: [], riservata: false, env: acceso, esterne: 7,
      ricerca: { ambito: 'x', riusa: false, salva: async () => {}, prenota: async (c: any[], p: any) => { Object.keys(p).forEach((k) => fermi.add(k)); const m = c.find((x) => !fermi.has(x.id)); return m ? { id: m.id } : {}; } } as any,
      fetch: (async (u: string, i: any) => { const c = JSON.parse(i.body); usati.push(u.includes('tavily') ? 'tavily' : c.model); if (u.includes('tavily') || c.model.includes('120b')) return new Response('{}', { status: 429 }); return Response.json({ choices: [{ message: { content: 'Ecco.', executed_tools: [{ type: 'browser_search', name: 'browser.open', output: 'L0: x\nURL: https://esempio.it/a', search_results: { results: [{ title: 't', url: 'https://esempio.it/a', content: 'x' }] } }] } }] }); }) as any });
    expect(usati).toEqual(['openai/gpt-oss-120b', 'tavily', 'openai/gpt-oss-20b']); expect(r).toMatchObject({ web: true, modello: 'GPT-OSS 20B', id: 'groq-20b' });
  });
  it('lo strumento di confronto conta giusto e si ferma al primo 402', async () => {
    let n = 0; const s = createServer((q, a) => { q.resume(); q.on('end', () => { n++; a.writeHead(n > 3 ? 402 : 200, { 'content-type': 'application/json' }); a.end(JSON.stringify({ usage: { total_tokens: 1_000 }, choices: [{ message: { content: 'Sono 2.165 metri', executed_tools: [{}] } }] })); }); });
    await new Promise<void>((f) => s.listen(0, f)); const { stdout } = await promisify(execFile)('node', ['tests/motori/prova.mjs'], { env: { ...process.env, GROQ_API_KEY: 'finta', GROQ_BASE: `http://127.0.0.1:${(s.address() as any).port}`, ATTESA: '0' } }); s.close();
    expect(n).toBe(4); expect(stdout).toContain('402: ci si ferma'); expect(stdout).toContain('TOTALE openai/gpt-oss-120b: 1/6 giuste'); expect(stdout).not.toContain('metri');
  });
});
