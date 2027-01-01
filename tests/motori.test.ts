import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { puoCercare } from '@/server/destinatari';
import { MODELLI } from '@/server/modelli';
import { Esaurito, rispondi } from '@/server/orchestratore';
import { fontiGroq, risultatiTavily, MOTORI, motoriAttivi } from '@/server/ricerca';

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
  it.each([
    [200, 'https:///', 12], [200, 'https://?q=1', 12], [200, 'https://example.org:abc/test', 12],
    [200, 'https://exa.ai', 12], [200, 'https://EXA.AI/x', 12], [200, 'miste', 12],
    [402, '', 4], [429, '', 4], [400, 'altro', 4], [400, 'tool_use_failed', 12], [200, 'senza-fonti', 12], [200, 'troncata', 12], [200, 'vuota', 12], [200, '', 12],
  ] as const)('sonda HTTP %i %s', async (stato, codice, attese) => {
    let n = 0;
    const s = createServer((q, a) => {
      q.resume();
      q.on('end', () => {
        n++;
        const errore = n === 4 && stato !== 200;
        a.writeHead(errore ? stato : 200, { 'content-type': 'application/json' });
        const risultati = codice === 'senza-fonti' ? [] : [{url:'https://esempio.it/fonte'}];
        if (n === 4 && codice.startsWith('https:')) risultati.splice(0, 1, {url:codice});
        if (n === 4 && codice === 'miste') risultati.unshift({url:'https://EXA.AI/'});
        a.end(JSON.stringify(errore ? {error:{code:codice,message:'privato'}} : {
          choices: [{finish_reason: codice === 'troncata' ? 'length' : 'stop', message: {content: codice === 'vuota' ? '' : 'Sono 2.165 metri',executed_tools:[{search_results:{results:risultati}}]}}],
        }));
      });
    });
    await new Promise<void>(f => s.listen(0, '127.0.0.1', f));
    try {
      const risultato = await promisify(execFile)('node', [
        '--import', 'data:text/javascript,' + encodeURIComponent(`
          const attendi = setTimeout;
          globalThis.setTimeout = (cb, ms, ...args) => {
            if (ms === 61000) { console.log('PAUSA'); ms = 0; }
            return attendi(cb, ms, ...args);
          };`), 'tests/motori/prova.mjs'], { env: {
        NODE_ENV:'test', PATH:process.env.PATH, GROQ_API_KEY:'finta',
        GROQ_BASE:'http://127.0.0.1:' + (s.address() as import('node:net').AddressInfo).port,
      } }).then(r => ({stdout:r.stdout,code:0}), e => ({stdout:e.stdout,code:e.code}));
      expect(n).toBe(attese);
      expect(risultato.stdout.match(/PAUSA/g) ?? []).toHaveLength(attese / 2 - 1);
      expect(risultato.code).toBe(stato === 200 && (!codice || codice === 'miste') ? 0 : 1);
      expect(risultato.stdout).not.toMatch(/metri|privato/);
      if (codice === 'tool_use_failed') expect(risultato.stdout).toContain('HTTP 400 tool_use_failed');
      if (stato === 402) expect(risultato.stdout).toContain('402: ci si ferma');
      expect(risultato.stdout).toContain('TOTALE openai/gpt-oss-120b: ' + (['senza-fonti','vuota','troncata'].includes(codice) ? 0 : 1) + '/6 giuste');
    } finally { s.close(); }
  });
});

it.each([['tool_use_failed', false], ['altro', true]] as const)('Groq HTTP 400 %s passa al motore successivo', async (code, attesa) => {
  const pause: string[] = [], richieste: string[] = [];
  const avviso = vi.spyOn(console,'warn').mockImplementation(() => {});
  try {
    await rispondi([{ruolo:'user',testo:'notizie principali di oggi'}], {
      prenota:async () => null, pausa:async () => {},
    }, { proprietario:false, consenso:[], riservata:false, env, esterne:7,
      ricerca:{ ambito:'x', riusa:false, salva:async () => {}, prenota:async (c, p) => {
        pause.push(...Object.keys(p));
        return {id:c[0].id};
      }},
      fetch: async u => {
        richieste.push(String(u).includes('tavily') ? 'tavily' : 'groq');
        return richieste.length === 1 ? Response.json({error:{code}}, {status:400}) :
          Response.json({results:[{url:'https://esempio.it/notizie',title:'Notizie',content:'Oggi in Italia'}]});
      },
    }).catch(e => { if (!(e instanceof Esaurito)) throw e; });
    expect(richieste).toEqual(['groq','tavily']);
    expect(pause.includes('web-groq')).toBe(attesa);
  } finally { avviso.mockRestore(); }
});

it('[Codex] scarta URL non interpretabili e indirizzi intermedi in entrambi i motori', () => {
  const results = ['https:///', 'https://?q=1', 'https://example.org:abc/test', 'https://exa.ai', 'https://EXA.AI/x',
    'https://www.exa.ai.:443/x', 'https://utente:password@example.org/', 'https://example.org:8080/cronaca?q=1']
    .map(url => ({url,content:'testo'}));
  const valido = [results.at(-1)!.url];
  expect(fontiGroq([{search_results:{results}}])).toEqual(valido);
  expect(risultatiTavily({results}).map(x=>x.url)).toEqual(valido);
});
