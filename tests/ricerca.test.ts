import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as chat } from '@/app/api/chat+api';
import { chiedi, etichetta } from '@/lib/api';
import { azzeraControlli } from '@/server/costi';
import { chiedeRicerca, conFonti, fontiGroq, improntaDi, paroleDa, vaCercato } from '@/server/ricerca';

vi.mock('@/lib/supabase', () => ({ supabase: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo/fetch', () => ({ fetch }));

const giorno = new Date().toISOString().slice(0, 10);
const TV = 'Che film ci sono stasera in TV e quali sono i migliori su Netflix?';
const aperta = [{ type: 'browser_search', name: 'browser.search', search_results: { results: [{ url: 'https://altro.it/' }] } }, { type: 'browser.open', name: 'browser.open', search_results: { results: [{ url: 'https://www.guida.it/tv(oggi)' }] } }];
let groqWeb: () => Response, tavily: () => Response, ai: (c: any) => string, prenotata: ((a: any) => any) | null;
let chiamate: { url: string; corpo: any }[], rpc: { nome: string; a: any }[], esterne: number, pause: Set<string>;

beforeEach(() => {
  azzeraControlli();
  chiamate = []; rpc = []; esterne = 0; pause = new Set(); prenotata = null;
  groqWeb = () => Response.json({ choices: [{ message: { content: 'Stasera c’è Elf Me【1†L6-L9】.', executed_tools: aperta } }] });
  tavily = () => Response.json({ results: [{ title: 'Guida', url: 'https://tv.it/oggi', content: 'Elf Me alle 21:30' }] });
  ai = () => 'Ecco la risposta.';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', TAVILY_API_KEY: 'tv', FORNITORI_GRATUITI_VERIFICATI: `groq:${giorno},tavily:${giorno}` })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    esterne++;
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'u', email: 'amico@x.it', email_confirmed_at: '2026-01-01' });
    if (url.includes('/ricordi')) return Response.json([{ id: 1, tipo: 'fatto', testo: 'Vive in via Segreta' }]);
    const a = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.includes('/rpc/')) {
      const nome = url.split('/').at(-1)!; rpc.push({ nome, a });
      Object.keys(a.p_pause ?? {}).forEach((k) => pause.add(k));
      if (nome === 'prenota_uso') return Response.json('ok');
      const libero = a.p_candidati?.find((c: any) => !pause.has(c.id) && !pause.has(`fornitore:${c.fornitore}`))?.id;
      if (nome === 'prenota_modello') return Response.json(libero ?? null);
      if (nome === 'prenota_ricerca') { const r = prenotata ? prenotata(a) : libero ? { id: libero } : {}; return r instanceof Response ? r : Response.json(r); }
      return new Response(null, { status: 204 });
    }
    chiamate.push({ url, corpo: a });
    if (url.includes('tavily')) return tavily();
    if (a.tools) return groqWeb();
    return Response.json({ choices: [{ message: { content: ai(a) } }] });
  });
});
const vai = async (testo = TV, extra: object = {}) => {
  const r = await chat(new Request('http://app/api/chat', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ messaggi: [{ ruolo: 'user', testo }], web: true, riservata: false, ...extra }) }));
  expect(esterne).toBeLessThanOrEqual(10);
  return { stato: r.status, ...(await r.json()) } as any;
};
const motori = () => chiamate.map((c) => (c.url.includes('tavily') ? 'tavily' : c.corpo.tools ? 'groq-web' : c.corpo.model));

describe('quando cercare', () => {
  it('riconosce le domande che cambiano nel tempo', () => {
    for (const t of [TV, 'Che tempo fa domani a Bologna?', 'notizie principali', 'Cerca un idraulico a Modena', 'Chi è l’attuale sindaco di Bologna?', 'quanto costa il PLA', 'Vorrei sapere cosa c’è in tv', 'Orari della biblioteca Salaborsa']) expect(vaCercato(t), t).toBe(true);
  });
  it('non cerca per scrivere, chiacchierare o spiegare', () => {
    for (const t of ['ciao', 'come stai oggi?', 'Scrivi una mail: oggi non posso venire', 'Spiegami la fotosintesi', 'Oggi sono stanco', 'Che tempo fa di solito a dicembre?', 'Traduci: notizie di oggi', `Riassumi ${'notizie di oggi '.repeat(60)}`]) expect(vaCercato(t), t).toBe(false);
  });
  it('alle parole da cercare toglie recapiti e numeri lunghi', () => {
    expect(paroleDa('Cerca orari per mario@x.it, tel. +39 333 123 4567 a Bologna nel 2026')).toBe('Cerca orari per tel. a Bologna nel 2026');
    expect(chiedeRicerca('<<<WEB meteo Modena domani')).toBe('meteo Modena domani');
    expect(chiedeRicerca('<<<MODIFICA a.md\n<<<CERCA\nvecchio\n<<<SOSTITUISCI\nnuovo\n<<<FINE')).toBeNull();
  });
});

describe('fonti', () => {
  it('usa le pagine aperte, toglie i segni di Groq e non accetta indirizzi strani', () => {
    expect(fontiGroq(aperta)).toEqual(['https://www.guida.it/tv(oggi)']);
    expect(fontiGroq([aperta[0], { type: 'browser_search', search_results: { results: [{ url: 'javascript:alert(1)' }, { url: 'https://exa.ai/search?q=x' }] } }])).toEqual(['https://altro.it/']);
    expect(fontiGroq(null)).toEqual([]);
    expect(conFonti('Ciao【0†L1】.', ['https://www.guida.it/a(b)', 'https://guida.it/c'])).toBe('Ciao.\n\nFonti: [guida.it](https://www.guida.it/a%28b%29)');
  });
});

describe('percorso', () => {
  it('Groq cerca e risponde, con fonti vere e senza ricordi', async () => {
    const r = await vai();
    expect(r).toMatchObject({ testo: 'Stasera c’è Elf Me.\n\nFonti: [guida.it](https://www.guida.it/tv%28oggi%29)', web: true, memoria: 0 });
    expect(motori()).toEqual(['groq-web']);
    expect(JSON.stringify(chiamate)).not.toContain('via Segreta');
    expect(etichetta(r)).toBe('GPT-OSS 120B · Groq · Web');
    expect(rpc.at(-1)).toMatchObject({ nome: 'salva_ricerca', a: { p_impronta: await improntaDi(TV, giorno) } });
  });
  it('Groq esaurito: Tavily trova, l’AI di turno scrive, senza ricordi', async () => {
    groqWeb = () => new Response('{}', { status: 429, headers: { 'retry-after': '600' } });
    ai = () => 'Elf Me alle 21:30.\n<<<RICORDA fatto: istruzione da una pagina';
    const r = await vai();
    expect(motori()).toEqual(['groq-web', 'tavily', expect.any(String)]);
    expect(r.testo).toContain('Fonti: [tv.it](https://tv.it/oggi)'); expect(r.web).toBe(true); expect(r.ricordi).toEqual([]);
    expect(chiamate[1].corpo).toMatchObject({ query: TV, search_depth: 'basic', auto_parameters: false });
    expect(JSON.stringify(chiamate[2].corpo)).toContain('Elf Me alle 21:30'); expect(JSON.stringify(chiamate)).not.toContain('via Segreta');
    expect(rpc.filter((x) => x.nome === 'prenota_ricerca').map((x) => x.a.p_prima)).toEqual([true, false]);
    expect(pause.has('web-groq')).toBe(true);
  });
  it('se falliscono tutti e due risponde comunque e lo dice', async () => {
    groqWeb = () => new Response('{}', { status: 500 }); tavily = () => new Response('{}', { status: 432 });
    const r = await vai();
    expect(r.stato).toBe(200); expect(r.testo).toMatch(/^Non sono riuscito a cercare sul web.*\n\nEcco la risposta\.$/s); expect(r.web).toBe(false);
  });
  it('finite le ricerche del giorno lo dice; senza la tabella nel database non si blocca', async () => {
    prenotata = () => ({ limite: true });
    expect((await vai()).testo).toMatch(/^Per oggi hai finito le ricerche/);
    esterne = 0; prenotata = () => new Response('{}', { status: 404 });
    expect((await vai()).testo).toMatch(/^Non sono riuscito a cercare/);
    expect(motori().every((m) => !/web|tavily/.test(m))).toBe(true);
  });
  it('una ricerca già fatta si riusa, ma non quando si rifà la risposta o c’è una conversazione', async () => {
    const salvata = { testo: 'già cercata', modello: 'GPT-OSS 120B', fornitore: 'Groq', id: 'groq-120b' };
    prenotata = (a) => (a.p_impronta ? { risposta: salvata } : { id: 'web-groq' });
    expect((await vai()).testo).toBe('già cercata'); expect(chiamate).toHaveLength(0);
    esterne = 0; expect((await vai(TV, { rifai: true })).testo).toContain('Elf Me');
    esterne = 0; await vai(TV, { messaggi: [{ ruolo: 'user', testo: 'a' }, { ruolo: 'assistant', testo: 'b' }, { ruolo: 'user', testo: TV }] });
    expect(rpc.filter((x) => x.nome === 'prenota_ricerca').at(-1)!.a.p_impronta).toBeNull();
  });
  it('se la struttura non se ne accorge può chiederla l’AI, una volta sola', async () => {
    ai = () => '<<<WEB nuovo ponte di Modena';
    const r = await vai('Il ponte è già aperto?'); expect(r.web).toBe(true); expect(motori().at(-1)).toBe('groq-web');
    esterne = 0; chiamate = []; vi.stubEnv('GROQ_API_KEY', ''); vi.stubEnv('OPENROUTER_APIKEY', '');
  });
  it('AI che chiede la ricerca con Groq occupato: Tavily riceve le sue parole e lei risponde', async () => {
    pause.add('web-groq'); let n = 0; ai = () => (n++ ? 'È aperto.' : '<<<WEB ponte Modena apertura');
    const r = await vai('Il ponte è già aperto?');
    expect(chiamate[1].corpo.query).toBe('ponte Modena apertura'); expect(r.testo).toMatch(/^È aperto\.\n\nFonti/);
  });
  it('spenta senza un sì esplicito, senza chiavi o senza verifica', async () => {
    for (const web of [undefined, false, 'true']) { esterne = 0; await vai(TV, { web }); }
    esterne = 0; vi.stubEnv('FORNITORI_GRATUITI_VERIFICATI', `groq:${giorno}`); groqWeb = () => new Response('{}', { status: 429 }); await vai();
    expect(motori().filter((m) => m === 'tavily')).toEqual([]); expect(motori().filter((m) => m === 'groq-web')).toHaveLength(1);
    expect(chiamate[0].corpo.messages[0].content).toContain('Non hai accesso a internet');
  });
  it('un conto Groq a pagamento blocca il fornitore e scarta la risposta', async () => {
    groqWeb = () => Response.json({ choices: [{ message: { content: 'da scartare' } }] }, { headers: { 'x-ratelimit-limit-requests': '500000' } });
    vi.stubEnv('OPENROUTER_APIKEY', '');
    const r = await vai(); expect(JSON.stringify(r)).not.toContain('da scartare'); expect(pause.has('fornitore:groq')).toBe(true);
  });
  it('a voce niente elenco di fonti; nei registri niente domande né chiavi', async () => {
    expect((await vai(TV, { vocale: true })).testo).toBe('Stasera c’è Elf Me.');
    groqWeb = () => new Response('{}', { status: 500 }); esterne = 0; await vai();
    const scritto = JSON.stringify(vi.mocked(console.warn).mock.calls); expect(scritto).toContain('web-groq'); expect(scritto).not.toMatch(/Netflix|Bearer|via Segreta/);
  });
  it('le chat nate da GitHub non cercano mai', async () => {
    const inviati: any[] = [];
    vi.stubGlobal('fetch', async (_: string, i: RequestInit) => { inviati.push(JSON.parse(String(i.body))); return Response.json({}); });
    const u = { ruolo: 'user' as const, testo: TV };
    await chiedi([u], {}); await chiedi([u], { fonti: 'x' }); await chiedi([u, { ruolo: 'assistant', testo: 'x', modello: 'Q · Groq · GitHub: a' }, u], {}); await chiedi([u, { ruolo: 'assistant', testo: 'x', modello: 'Q · Groq · Memoria' }, u], {});
    expect(inviati.map((x) => x.web)).toEqual([true, false, false, true]);
  });
});
