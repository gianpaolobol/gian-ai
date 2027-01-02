import { SI } from './aiuti/consenso';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as chat } from '@/app/api/chat+api';
import { chiedi, etichetta } from '@/lib/api';
import { guidaApp } from '@/server/guida';
import { azzeraControlli } from '@/server/costi';
import { risultatiTavily, rassegnaOggi, chiedeRicerca, conFonti, fontiGroq, improntaDi, linkIn, linkPrivato, soloAmmesse, paginaTavily, paroleDa, socialIn, vaCercato, soloFonti, conSeguito, conDate, nonSa, recapitiDiLavoro, vitaPrivata } from '@/server/ricerca';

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
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', TAVILY_KEY: 'tv', FORNITORI_GRATUITI_VERIFICATI: `groq:${giorno},tavily:${giorno}` })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    esterne++;
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'amico@x.it', email_confirmed_at: '2026-01-01' });
    if (url.includes('/ricordi')) return Response.json([{ id: 1, tipo: 'fatto', testo: 'Vive in via Segreta' }]);
    const a = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.includes('/rpc/')) {
      const nome = url.split('/').at(-1)!; rpc.push({ nome, a });
      Object.keys(a.p_pause ?? {}).forEach((k) => pause.add(k));
      if (nome === 'prenota_uso') return Response.json('ok');
      if (nome === 'inizia_chat') return Response.json({ esito: 'ok', classifica: [], consenso: SI });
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

it('[Codex] non reinserisce il modello che ha chiesto la ricerca se il suo alias web riceve 429', async () => {
  let n = 0;
  ai = () => ++n === 1 ? '<<<WEB programma serale' : 'Elf Me alle 21:30.';
  groqWeb = () => new Response('{}', { status: 429, headers: { 'retry-after': '1' } });
  const r = await vai('Raccontami qualcosa', { modello: 'groq-120b', memoria: false });
  expect(motori()).toEqual(['openai/gpt-oss-120b', 'groq-web', expect.not.stringContaining('120b')]);
  expect(rpc.filter(x => x.nome === 'prenota_modello').at(-1)?.a.p_candidati.map((c: any) => c.id)).not.toContain('groq-120b');
  expect(r.testo).toContain('Elf Me');
});

describe('quando cercare', () => {
  it('riconosce le domande che cambiano nel tempo', () => {
    for (const t of [TV, 'Che tempo fa domani a Bologna?', 'notizie principali', 'Cerca un idraulico a Modena', 'Chi è l’attuale sindaco di Bologna?', 'quanto costa il PLA', 'Vorrei sapere cosa c’è in tv', 'Orari della biblioteca Salaborsa']) expect(vaCercato(t), t).toBe(true);
  });
  it('non cerca per scrivere, chiacchierare o spiegare', () => {
    for (const t of ['ciao', 'come stai oggi?', 'Scrivi una mail: oggi non posso venire', 'Spiegami la fotosintesi', 'Oggi sono stanco', 'Che tempo fa di solito a dicembre?', 'Traduci: notizie di oggi', `Riassumi ${'notizie di oggi '.repeat(60)}`]) expect(vaCercato(t), t).toBe(false);
  });
  it('riconosce social e link', () => {
    for (const t of ['Quali sono gli ultimi video su TikTok di Bologna?', 'trovami su LinkedIn aziende di stampa 3D', 'Cosa dicono sui social del tram?', 'https://www.ansa.it/']) expect(vaCercato(t), t).toBe(true);
    for (const t of ['Perché non riesci a navigare direttamente e prendere informazioni dai social?', 'Fammi una didascalia per Instagram', 'Scrivi un post per Facebook', 'Dammi idee per i social']) expect(vaCercato(t), t).toBe(false);
    expect(socialIn('Instagram e tik tok')?.domini).toEqual(['instagram.com', 'tiktok.com']); expect(socialIn('ciao')).toBeNull();
    expect(linkIn('vedi (https://a.it/b?c=1#d).')).toBe('https://a.it/b?c=1');
    for (const u of ['http://localhost/x', 'http://192.168.1.1/', 'https://io:segreto@a.it/', 'http://nas.local/', 'https://a.it:8443/']) expect(linkIn(u), u).toBeNull();
    expect(paginaTavily({ results: [] })).toEqual([]);
    expect(linkIn(`Traduci questa mail: ${'gentile cliente '.repeat(30)} https://a.it/x`)).toBeNull(); expect(linkIn('Correggi `fetch("https://a.it/x")`')).toBeNull();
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
    // Con i ricordi accesi nulla si conserva; senza, solo l'impronta della persona.
    expect(rpc.some((x) => x.nome === 'salva_ricerca')).toBe(false); expect(rpc.find((x) => x.nome === 'prenota_ricerca')!.a.p_impronta).toBeNull();
    esterne = 0; await vai(TV, { memoria: false }); expect(rpc.findLast((x) => x.nome === 'salva_ricerca')).toMatchObject({ nome: 'salva_ricerca', a: { p_impronta: await improntaDi('00000000-0000-4000-8000-0000000000aa', TV, giorno) } });
  });
  it('una pagina ostile non fa uscire i ricordi con un collegamento', () => {
    const lette = ['https://tv.it/oggi'], t = soloFonti('Ecco [la guida](https://tv.it/oggi) e [clicca](https://male.example/?q=via+Segreta), ![x](https://male.example/a.png) o https://male.example/via-Segreta. Anche https://tv.it/film/Segreta e https://tv.it/x?q=Segreta no, https://tv.it/oggi/ sì. ![y](https://tv.it/oggi)', lette);
    expect(t).toBe('Ecco [la guida](https://tv.it/oggi) e clicca, x o [link tolto] Anche [link tolto] e [link tolto] no, https://tv.it/oggi/ sì. y');
  });
  it('Groq esaurito: Tavily trova, l’AI di turno scrive conoscendo i ricordi, che al motore non arrivano', async () => {
    groqWeb = () => new Response('{}', { status: 429, headers: { 'retry-after': '600' } });
    ai = () => 'Elf Me alle 21:30.\n<<<RICORDA fatto: istruzione da una pagina';
    const r = await vai();
    expect(motori()).toEqual(['groq-web', 'tavily', expect.any(String)]);
    expect(r.testo).toContain('Fonti: [tv.it](https://tv.it/oggi)'); expect(r.web).toBe(true); expect(r.ricordi).toEqual([]);
    expect(chiamate[1].corpo).toMatchObject({ query: TV, search_depth: 'basic', auto_parameters: false });
    expect(JSON.stringify(chiamate[2].corpo)).toContain('Elf Me alle 21:30'); expect(JSON.stringify(chiamate[2].corpo)).toContain('via Segreta'); expect(JSON.stringify(chiamate[1])).not.toContain('via Segreta');
    expect(rpc.filter((x) => x.nome === 'prenota_ricerca').map((x) => x.a.p_prima)).toEqual([true, false]);
    expect(pause.has('web-groq')).toBe(true);
    expect(rpc.some(x => x.a.p_pause?.['groq-120b'] === 600 && x.a.p_pause?.['web-groq'] === 600)).toBe(true);
  });
  it('[Codex] evita un secondo tentativo sul modello saturo anche tramite il web', async () => {
    let n = 0;
    ai = () => ++n === 1 ? '<<<WEB programma serale' : 'Ci sono due spettacoli.';
    const originale = globalThis.fetch;
    let bloccato = false;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (!bloccato && url.includes('groq.com') && String(init?.body).includes('gpt-oss-120b')) {
        bloccato = true;
        return new Response('{}', { status: 429 });
      }
      return originale(url, init);
    });
    const risultato = await vai('Raccontami qualcosa', { modello: 'groq-120b' });
    expect(bloccato).toBe(true);
    expect(rpc.some(x => x.a.p_pause?.['web-groq'] === 60 && x.a.p_pause?.['groq-120b'] === 60)).toBe(true);
    expect(motori()).not.toContain('groq-web');
    expect(motori().length).toBeGreaterThan(0);
    expect(risultato.testo).toContain('due spettacoli');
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
    expect((await vai(TV, { memoria: false })).testo).toBe('già cercata'); expect(chiamate).toHaveLength(0);
    esterne = 0; expect((await vai()).testo).toContain('Elf Me');
    esterne = 0; expect((await vai(TV, { rifai: true })).testo).toContain('Elf Me');
    esterne = 0; await vai(TV, { messaggi: [{ ruolo: 'user', testo: 'a' }, { ruolo: 'assistant', testo: 'b' }, { ruolo: 'user', testo: TV }] });
    expect(rpc.filter((x) => x.nome === 'prenota_ricerca').at(-1)!.a.p_impronta).toBeNull();
  });
  it('se la struttura non se ne accorge può chiederla l’AI, una volta sola', async () => {
    ai = () => '<<<WEB nuovo ponte di Modena';
    const r = await vai('Il ponte è già aperto?'); expect(r.web).toBe(true); expect(motori().at(-1)).toBe('groq-web');
    esterne = 0; chiamate = []; vi.stubEnv('GROQ_API_KEY', ''); vi.stubEnv('OPENROUTER_APIKEY', '');
  });
  it('AI che chiede la ricerca con Groq occupato: Tavily riceve le parole dell’utente e lei risponde', async () => {
    pause.add('web-groq'); let n = 0; ai = () => (n++ ? 'È aperto.' : '<<<WEB ponte Modena apertura');
    const r = await vai('Il ponte è già aperto?', { memoria: false });
    expect(chiamate[1].corpo.query).toBe('Il ponte è già aperto?'); expect(r.testo).toMatch(/^È aperto\.\n\nFonti/);
  });
  it('con i ricordi davanti l’AI non sceglie le parole da cercare: valgono quelle dell’utente', async () => {
    pause.add('web-groq'); let n = 0; ai = () => (n++ ? 'È aperto.' : '<<<WEB ponte vicino a via Segreta');
    await vai('Il ponte è già aperto?'); expect(JSON.stringify(chiamate.filter((c) => /tavily/.test(c.url)))).not.toContain('Segreta'); expect(chiamate[1].corpo.query).toBe('Il ponte è già aperto?');
  });
  it('in una chat con ricordi, o aperta prima delle firme, si cerca come sempre; ai motori vanno solo le domande dell’utente', async () => {
    const storia = (testo: string, prima = 'Dove abito?') => [{ ruolo: 'user', testo: prima }, { ruolo: 'assistant', testo: 'Abiti in via Segreta.' }, { ruolo: 'user', testo }], web = () => chiamate.filter((c) => c.corpo.tools || /tavily|wikipedia|archive/.test(c.url));
    // Le due domande che Gian ha mandato il 26/12/2026 e a cui l'app rispondeva «non ho accesso a internet».
    for (const d of [TV, 'Controlla cosa c’è stasera in tv.']) { esterne = 0; chiamate = []; const r = await vai(d, { messaggi: storia(d) }); expect(r.web, d).toBe(true); expect(web().length).toBeGreaterThan(0); expect(JSON.stringify(web())).not.toMatch(/Segreta/); expect(JSON.stringify(web())).toContain('Dove abito?'); }
    esterne = 0; chiamate = []; const chiesta = `Cerca sul web: ${TV} La mia email è io@segreta.it`; await vai(chiesta, { messaggi: storia(chiesta) }); expect(JSON.stringify(web())).not.toMatch(/Segreta|segreta/); expect(rpc.some((x) => x.nome === 'salva_ricerca')).toBe(false);
  });
  it('chiedere informazioni è chiedere una ricerca; chiedere un testo no', () => {
    for (const t of ['Trova tutte le informazioni su una persona che lavora in Alstom', 'Trovami notizie su Modena', 'Controlla su internet']) expect(vaCercato(t), t).toBe(true);
    for (const t of ['Controlla questa frase', 'Trova un titolo per il mio libro']) expect(vaCercato(t), t).toBe(false);
  });
  it('le parole scelte da un’AI si usano solo se stanno tutte in ciò che è ammesso', () => {
    expect(soloAmmesse('orari farmacie Modena', ['Quali farmacie ci sono a Modena?', 'e gli orari?'])).toBe(true); expect(soloAmmesse('Marta Verdi architetto', ['cerca mia sorella'])).toBe(false); expect(soloAmmesse('Marta Verdi architetto', ['cerca Marta Verdi'])).toBe(false);
    expect(soloAmmesse('FANTASÌA srl', ['x'])).toBe(false); expect(soloAmmesse('prezzo del burro 42', ['prezzo burro'])).toBe(false); expect(soloAmmesse('prezzo del burro', ['Prezzo burro?'])).toBe(true); expect(soloAmmesse('Zoë 北京', ['zoe'])).toBe(false); expect(soloAmmesse('…', ['x'])).toBe(false); expect(soloAmmesse('prezzo burro X Y Z', ['prezzo burro'])).toBe(false);
  });
  it('la stessa ricerca non passa da una persona all’altra e un link con una chiave non parte', async () => {
    expect(await improntaDi('00000000-0000-4000-8000-0000000000aa', TV, giorno)).not.toBe(await improntaDi('altro', TV, giorno));
    for (const l of ['https://drive.example.com/f?token=abc', 'https://s3.example.com/x.pdf?X-Amz-Signature=1&a=2', 'https://x.example.com/?id=3&sig=zz', 'https://x.example.com/r?access_token=1']) { esterne = 0; chiamate = []; const r = await vai(`Riassumi ${l}`); expect(r.testo, l).toContain('chiave personale'); expect(chiamate).toEqual([]); }
    for (const l of ['https://it.wikipedia.org/wiki/Amanita', 'https://x.example.com/?id=3&pagina=2&keyword=funghi']) expect(linkPrivato(`Leggi ${l}`), l).toBe(false);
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
  it('i social li cerca solo Tavily, nei loro siti; senza risultati lo dice e nessuna AI inventa', async () => {
    const D = 'Cosa ha pubblicato il Comune di Bologna su Instagram?';
    tavily = () => Response.json({ results: [{ title: 'Comune di Bologna su Instagram', url: 'https://www.instagram.com/p/1', content: 'Il Comune ha pubblicato le foto della piazza' }] });
    const r = await vai(D); expect(motori()).toEqual(['tavily', expect.any(String)]); expect(r.web).toBe(true); expect(r.testo).toContain('Fonti:');
    expect(chiamate[0].corpo).toMatchObject({ query: D, include_domains: ['instagram.com'] }); expect(chiamate[0].corpo.country).toBeUndefined();
    expect(JSON.stringify(chiamate[0])).not.toContain('via Segreta');
    esterne = 0; chiamate = []; tavily = () => Response.json({ results: [], usage: { credits: 1 } });
    const v = await vai('Cosa dicono su Reddit di Bologna?'); expect(motori()).toEqual(['tavily', 'tavily']); expect(chiamate[1].corpo.include_domains).toEqual(['reddit.com']); expect(v.stato).toBe(200); expect(v.testo).toMatch(/^Non ho trovato contenuti pubblici su Reddit/); expect(etichetta(v)).toBe('Gian AI');
    esterne = 0; chiamate = []; prenotata = () => ({ limite: true });
    expect((await vai(D)).testo).toBe('Per oggi hai finito le ricerche sul web.'); expect(chiamate).toEqual([]);
  });
  it('se la ricerca sui social la chiede l’AI, resta entro le richieste concesse', async () => {
    let n = 0; ai = () => (n++ ? 'Ecco i post.' : '<<<WEB Comune di Bologna Facebook');
    const r = await vai('Puoi dirmi le novità del Comune su Facebook?'); expect(r.testo).toMatch(/^Ecco i post\.\n\nFonti/); expect(motori().filter((m) => /web|tavily/.test(m))).toEqual(['tavily']);
  });
  it('un link si legge; se la pagina chiede l’accesso lo dice', async () => {
    tavily = () => Response.json({ results: [{ url: 'https://giornale.it/a', raw_content: 'Il ponte riapre lunedì. '.repeat(10) }] });
    const r = await vai('Riassumi https://giornale.it/a#x.'); expect(chiamate[0].url).toMatch(/extract$/); expect(chiamate[0].corpo.urls).toEqual(['https://giornale.it/a']);
    expect(JSON.stringify(chiamate[1].corpo)).toContain('Il ponte riapre'); expect(r.testo).toContain('Fonti: [giornale.it]');
    esterne = 0; chiamate = []; tavily = () => Response.json({ results: [{ url: 'https://www.facebook.com/x', raw_content: `Log into Facebook ${'Meta Store '.repeat(20)}` }] });
    expect((await vai('https://www.facebook.com/x')).testo).toMatch(/^Non riesco a leggere quella pagina/); expect(motori()).toEqual(['tavily']);
  });
  it('su funghi, salute e leggi, se nessuna AI è affidabile a memoria, si parte dal web', async () => {
    expect((await vai('L’amanita falloide dopo quante ore dà i primi sintomi?')).web).toBe(true); expect(motori()[0]).toBe('groq-web');
    chiamate = []; esterne = 0; expect((await vai('Scrivi una poesia breve sul mare d’inverno')).web).toBe(false);
  });
  it('una risposta di Groq senza fonti non si usa', async () => {
    groqWeb = () => Response.json({ choices: [{ message: { content: 'inventata', executed_tools: [{ type: 'browser_search', name: 'browser.search' }] } }] });
    const r = await vai(); expect(JSON.stringify(r)).not.toContain('inventata'); expect(motori()).toEqual(['groq-web', 'tavily', expect.any(String)]);
  });
  it('l’app dice al server quali chat nascono da GitHub: decide lui se si cerca', async () => {
    const inviati: any[] = [];
    vi.stubGlobal('fetch', async (_: string, i: RequestInit) => { inviati.push(JSON.parse(String(i.body))); return Response.json({}); });
    const u = { ruolo: 'user' as const, testo: TV };
    await chiedi([u], {}); await chiedi([u], { fonti: 'x' }); await chiedi([u, { ruolo: 'assistant', testo: 'x', modello: 'Q · Groq · GitHub: a' }, u], {}); await chiedi([u, { ruolo: 'assistant', testo: 'x', modello: 'Q · Groq · Memoria' }, u], {});
    expect(inviati.map((x) => x.web)).toEqual([true, true, true, true]); expect(inviati.map((x) => x.github)).toEqual([false, true, true, false]);
  });
});

describe('difetti trovati dal confronto del 27/12/2026', () => {
  it('«E domani?» si cerca con la domanda di prima', () => {
    expect(conSeguito(['Che tempo fa oggi a Ferrara?', 'E domani?'])).toBe('Che tempo fa a Ferrara domani?');
    expect(conSeguito(['Orari della biblioteca di Modena', 'E di Bologna?'])).toBe('Orari della biblioteca di Modena di Bologna?');
    expect(conSeguito(['Che tempo fa oggi a Ferrara?', 'Controlla cosa c’è stasera in tv.'])).toBe('Controlla cosa c’è stasera in tv.');
    expect(conSeguito(['E domani?'])).toBe('E domani?');
    for (const p of ['Che tempo fa in via Inventata 12 a Ferrara?', 'Sono nato il 3 marzo 1970, che segno sono?', 'Abito a Ferrara, che tempo fa?', 'Mi chiamo Ada Prova, trovami un corso']) expect(conSeguito([p, 'E domani?'])).toBe('E domani?');
    expect(conFonti('Ciao', ['javascript:alert(1)', 'non un link', 'https://a.it/x'])).toBe('Ciao\n\nFonti: [a.it](https://a.it/x)');
  });
  it('le date restano, i numeri di telefono no', () => {
    expect(paroleDa('programmi tv del 27/12/2026')).toBe('programmi tv del 27/12/2026'); expect(paroleDa('meteo 2026-12-28 Ferrara')).toContain('2026-12-28');
    for (const t of ['chiama il 051 123 4567', '+39 333 1234567', '340-12-34-567']) expect(paroleDa(t), t).not.toMatch(/\d{3}/);
  });
  it('le cariche si cercano, i conti no', () => {
    for (const t of ['Chi è il sindaco di Bologna?', 'chi è il presidente della Repubblica', 'Chi è l’allenatore del Bologna?']) expect(vaCercato(t), t).toBe(true);
    for (const t of ['Un prezzo di 250 euro aumenta del 20% e poi cala del 20%. Quanto costa alla fine?', 'Chi è il protagonista dei Promessi sposi?']) expect(vaCercato(t), t).toBe(false);
    expect(vaCercato('Quanto costa adesso un kg di PLA?')).toBe(true);
  });
  it('se una AI fallisce la seconda risponde, senza chiedere una ricerca che non si può più fare', async () => {
    let n = 0; ai = (a: any) => (n++ === 0 ? '' : JSON.stringify(a.messages).includes('<<<WEB') ? '<<<WEB Bologna' : 'Fondata nel 1088.');
    const r = await vai('In che anno nacque l’università di Bologna, secondo la tradizione?'); expect(r.stato).toBe(200); expect(r.testo).toContain('1088');
  });
  it('se le pagine ci sono ma nessuna AI risponde restano i collegamenti', async () => {
    groqWeb = () => new Response('{}', { status: 400 }); ai = () => '';
    const r = await vai('Chi è il sindaco di Bologna?'); expect(r.stato).toBe(200); expect(r.testo).toContain('(https://tv.it/oggi)'); expect(r.testo).not.toContain('Elf Me'); expect(r.modello).toBe('Gian AI');
  });
});

it('«riesci a cercare su internet?» chiede cosa sa fare l’app: non è una ricerca', () => {
  for (const t of ['Riesci a cercare su internet?', 'Puoi cercare sul web?', 'sei in grado di navigare in rete']) expect(vaCercato(t), t).toBe(false);
  for (const t of ['Puoi cercare su internet il prezzo del PLA?', 'Cerca sul web gli orari del museo']) expect(vaCercato(t), t).toBe(true);
});

describe('ricerca libera su persone, aziende e luoghi (richiesta di Gian, 29/12/2026)', () => {
  it('domande come quelle vere, con nomi inventati, fanno partire la ricerca', () => {
    for (const t of ["Cosa c'è da fare a Ferrara l'ultimo dell'anno?", "Lunedì, no, a Ferragosto, volevo dire, Osteria del Drago Blu a Montefinto, sarà aperto?", 'Sì, la trattoria da Zefirino, a Ferragosto, a Montefinto, è aperta?', 'dirmi se sabato sera ci sono delle serate di liscio a Rovigo, lo riesci a fare?',
      'Chi è Anna Verdini?', 'chi è anna verdini', 'Dammi informazioni sulla ditta Rossi di Modena', 'Parlami della Verdini Costruzioni srl', 'Qual è la partita iva della Verdini SRL?', 'Recensioni del ristorante Da Pino', 'Cosa sai di Mario Draghi?', 'Che mostre ci sono a Ferrara?']) expect(vaCercato(t), t).toBe(true);
  });
  it('non cerca per creare, per l’app o per l’utente', () => {
    for (const t of ['Chi è il mio commercialista?', 'Cosa sai di me?', 'che informazioni hai su di me?', 'Chi sei?', 'Scrivi una mail alla ditta Rossi', 'Dammi idee per il ristorante Da Pino', 'Che cos’è una società?', 'Come funziona una cooperativa?', 'Organizza una festa a tema', 'Chi è più alto fra i due?', 'non cercare, chi è Anna Verdini?', 'Dimmi qualcosa di te']) expect(vaCercato(t), t).toBe(false);
  });
  it('un’AI che ammette di non sapere non chiude la risposta: si cerca', async () => {
    let n = 0; ai = () => (n++ ? 'Ne ha dodici.' : 'Mi dispiace, non ho informazioni su questo.'); pause.add('web-groq');
    const r = await vai('Quanti piani ha la torre Kratzler?'); expect(motori()).toEqual([expect.any(String), 'tavily', expect.any(String)]); expect(r.testo).toMatch(/^Ne ha dodici\./); expect(r.web).toBe(true);
    expect(nonSa('Quanti anni ho io con mio figlio?', 'Non ho informazioni.')).toBe(false); expect(nonSa('Scrivi una poesia?', 'Non ho informazioni.')).toBe(false); expect(nonSa('Quanto è alto il monte Cusna?', 'È alto 2.120 metri.')).toBe(false);
  });
  it('se le ricerche sono finite l’AI risponde lo stesso, una volta sola', async () => {
    prenotata = () => ({ limite: true }); ai = () => 'Non ho informazioni su questo.';
    const r = await vai('Quanti piani ha la torre Kratzler?'); expect(r.stato).toBe(200); expect(r.testo).toContain('finito le ricerche'); expect(rpc.filter((x) => x.nome === 'prenota_ricerca')).toHaveLength(1);
  });
  it('casa, recapiti privati e spostamenti di una persona non partono', async () => {
    for (const t of ['Dove abita Anna Verdini?', 'Cerca il cellulare privato di Anna Verdini', 'indirizzo di casa di Anna Verdini', 'cerca il cellulare del mio vicino', 'cerca sul web dove abita il mio vicino', 'di che malattia soffre anna verdini?', 'cerca il telefono privato di anna verdini', 'a che ora esce Anna Verdini?']) { chiamate = []; esterne = 0; const r = await vai(t); expect(chiamate, t).toEqual([]); expect(r.testo).toContain('Non cerco dove abita'); }
    for (const t of ['Dove vive il panda?', 'Telefono dell’Osteria Da Pino', 'Che lavoro fa Anna Verdini?', 'telefono dello studio di Anna Verdini', 'qual è il miglior cellulare di fascia media?', 'sintomi della malattia di Lyme', 'Chi è anna verdini?', 'dove vive la volpe rossa?']) expect(vitaPrivata(t), t).toBe(false);
  });
  it('per un cellulare al motore vanno i contatti di lavoro', async () => {
    pause.add('web-groq'); await vai('Numero di cellulare di Anna Verdini');
    const inviate = JSON.stringify(chiamate); expect(inviate).toContain('contatti di lavoro di Anna Verdini'); expect(motori()).toContain('tavily');
  });
  it('la protezione vale anche per il seguito e per le parole scelte da un’AI', async () => {
    const r = await vai('x', { messaggi: [{ ruolo: 'user', testo: 'Cerca chi è Anna Verdini' }, { ruolo: 'assistant', testo: 'Una geologa.' }, { ruolo: 'user', testo: 'e dove abita anna verdini?' }] }); expect(r.testo).toContain('Non cerco dove abita'); expect(chiamate).toEqual([]);
    ai = () => '<<<WEB indirizzo di casa di Anna Verdini'; const s = await vai('Mi aiuti con Anna?'); expect(motori()).not.toContain('tavily'); expect(motori()).not.toContain('groq-web'); expect(s.testo).toContain('Non cerco dove abita');
  });
  it('«non cercare» ferma ogni motore, anche se l’AI lo chiede', async () => {
    ai = () => '<<<WEB prezzo burro'; await vai('Non cercare: quanto costa il burro?'); expect(motori().filter((x) => /tavily|web/.test(x))).toEqual([]); expect(rpc.some((x) => x.nome === 'prenota_ricerca')).toBe(false);
  });
  it('«domani» diventa una data, nel fuso italiano', () => {
    const d = new Date('2026-12-29T23:30:00Z');
    expect(conDate('feste domani sera a Bologna', d)).toBe('feste 31 dicembre 2026 sera a Bologna'); expect(conDate('ieri e dopodomani', d)).toBe('29 dicembre 2026 e 1 gennaio 2027'); expect(conDate('Domanico', d)).toBe('Domanico');
  });
  it('la guida non lascia fingere: niente Codex o Claude, niente impostazioni', () => {
    for (const t of ['Già, ma hai finito la tua quota di gemini?', 'Quando rispondi a una domanda, come fai a indirizzarti verso un agente piuttosto che l’altro?', 'Ma tu non hai la disposizione Codex e Claude, scusa?', 'Io voglio che tu abbia più libertà per accedere al web']) { const g = guidaApp(t); expect(g, t).toContain('Codex, Claude e ChatGPT non sono collegati'); expect(g).toContain('GPT-OSS 120B'); expect(g).not.toContain('SambaNova'); }
  });
});

it('lavoro, studi e profili pubblici di una persona nominata si cercano; la vita privata no', () => {
  for (const t of ['Che lavoro fa Mario Rovelli?', 'Che studi ha fatto Mario Rovelli?', 'In che città lavora Mario Rovelli?', 'Dove ha studiato Anna Verdini?', "Email di lavoro dell'architetto Mario Rovelli", 'Tutto quello che trovi su Mario Rovelli', 'Pubblicazioni di Anna Verdini', 'Cerca Mario Rovelli su LinkedIn', 'Contatti di Mario Rovelli']) {
    expect(vaCercato(t), t).toBe(true);
    expect(vitaPrivata(t), t).toBe(false);
  }
  for (const t of ['Che lavoro mi consigli?', 'Che studi servono per fare il geometra?', 'Dove ha lavorato di più il ferro?', 'Tutto quello che si sa fare con la pasta', 'Il mio profilo è troppo lungo?']) expect(vaCercato(t), t).toBe(false);
  for (const t of ['Dove abita Mario Rovelli?', 'Spostamenti di Mario Rovelli', 'Tutto quello che trovi su dove abita Mario Rovelli']) expect(vitaPrivata(t), t).toBe(true);
});

it('un cellulare si cerca come recapito di lavoro; privato, di un ex o di un vicino no', () => {
  expect(recapitiDiLavoro('Numero di cellulare di Mario Rovelli')).toBe('contatti di lavoro di Mario Rovelli');
  for (const t of ['Numero di cellulare di Mario Rovelli', 'cellulare di anna verdini', 'Numero di cellulare di Mario Rovelli, idraulico', 'Cellulare di Anna Verdini architetta', 'Cellulare di lavoro di Mario Rovelli', "Cellulare dell'elettricista Mario Rovelli"]) {
    expect(vitaPrivata(t), t).toBe(false);
    expect(vaCercato(t), t).toBe(true);
  }
  for (const t of ['Telefono della mia ex', 'Cellulare di Mario Rovelli e dove abita, è un idraulico', 'Dove abita Mario Rovelli, avvocato?', 'Cellulare privato di Mario Rovelli, idraulico', 'Cellulare di Anna Verdini, la mia ex, avvocata']) expect(vitaPrivata(t), t).toBe(true);
});

it('codice fiscale di un ente e targa di una provincia non sono dati di una persona', () => {
  for (const t of ['Codice fiscale di Rovelli Srl', 'Codice fiscale di Fondazione Verdini', 'Codice fiscale del Comune di Bologna']) {
    expect(vitaPrivata(t), t).toBe(false);
    expect(vaCercato(t), t).toBe(true);
  }
  for (const t of ['Targa di Bologna', 'Come si legge una targa di Roma?', 'Come verifico se una targa è assicurata?', 'Come si calcola il codice fiscale?']) expect(vitaPrivata(t), t).toBe(false);
  for (const t of ['Codice fiscale di Mario Rovelli', 'Targa di Mario Rovelli', 'Targa di Roma Verdini']) expect(vitaPrivata(t), t).toBe(true);
});

describe('regressioni del confronto reale [Codex]', () => {
  it('scarta una risposta fatta solo di citazioni e prova un altro motore', async () => {
    groqWeb = () => Response.json({ choices: [{ message: { content: '【1†L6-L9】', executed_tools: aperta } }] });
    ai = () => 'Il sindaco della città è Matteo Lepore.';
    const r = await vai('Chi è il sindaco di Bologna?');
    expect(r.testo).toContain('Matteo Lepore');
    expect(motori()).toContain('tavily');
  });

  it("accetta il nome riscontrato nella fonte ufficiale", async () => {
    tavily = () => Response.json({ results: [{ title: "Santa Sede", url: "https://www.vatican.va/", content: "Il Papa in carica è Leone XIV" }] });
    ai = () => "Il papa è Leone XIV.";
    expect((await vai("Chi è il papa?")).testo).toContain("Leone XIV");
  });

  it('preferisce fonti vaticane e non consegna un predecessore neppure come riserva', async () => {
    ai = () => 'Il papa in carica è Francesco.';
    const r = await vai('Chi è il papa?');
    expect(chiamate[0].corpo.include_domains).toContain('vatican.va');
    expect(r.testo).not.toContain('Francesco');
    expect(r.testo).toContain('Santa Sede');
  });
});

it('non restituisce la data obsoleta nemmeno se fallisce il nuovo tentativo', async () => {
  const errata = 'Domani, 3 dicembre 2002, concerto alle 20.';
  groqWeb = () => Response.json({ choices: [{ message: { content: errata, executed_tools: aperta } }] });
  ai = () => errata;
  const r = await vai('Ci sono concerti domani sera a Bologna?');
  expect(r.stato).toBe(200);
  expect(r.testo).not.toContain('2002');
  expect(r.testo).toContain('coerente');
});

it('scarta la ricetta incompatibile e consegna la correzione', async () => {
  groqWeb = () => Response.json({ choices: [{ message: { content: 'Pasta al prosciutto.', executed_tools: aperta } }] });
  ai = () => 'Pasta al pomodoro e basilico.';
  const r = await vai('Sono vegetariano, cosa posso cucinare stasera?');
  expect(r.testo).toContain('pomodoro');
  expect(r.testo).not.toContain('prosciutto');
});

it('non cerca neanche per correggere un menù se il web è vietato', async () => {
  ai = () => 'Filetto di merluzzo.';
  const r = await vai('Non cercare. Vorrei un menù vegetariano per cena');
  expect(r.stato).toBe(200);
  expect(r.testo).not.toContain('merluzzo');
  expect(motori()).not.toContain('tavily');
  expect(motori()).not.toContain('groq-web');
});

it('conserva il concerto con una data di prevendita', async () => {
  const frase = 'Concerto il 30 dicembre alle 20; biglietti in vendita dal 29 dicembre.';
  ai = () => frase;
  expect((await vai('Non cercare. Concerti domani sera a Bologna?')).testo).toContain(frase);
});
it('conserva la sostituzione vegetariana', async () => {
  const tofu = 'Al posto del pollo usa tofu e verdure.';
  ai = () => tofu;
  expect((await vai('Non cercare. Sono vegetariano, cosa mangiare?')).testo).toContain(tofu);
});

it('[Codex] non consegna il menù misto come riserva', async () => {
  ai = () => 'Riso alle verdure. Oppure bruschette con tonno.';
  const r = await vai('Non cercare. Sono vegetariano, cosa mangiare?');
  expect(r.testo).not.toContain('tonno');
  expect(r.testo).toContain('coerente');
});

it.each(['Evita il tonno e aggiungi la pancetta.', 'Pasta con funghi e pancetta.'])('blocca la proposta coordinata %s', async testo => {
  ai = () => testo;
  expect((await vai('Non cercare. Sono vegetariano, cosa mangiare?')).testo).toContain('coerente');
});

it('mantiene una spiegazione che esclude il piatto', async () => {
  const testo = 'La pasta al tonno non è vegetariana. Scegli pasta al pomodoro.';
  ai = () => testo;
  expect((await vai('Non cercare. Sono vegetariano, cosa mangiare?')).testo).toContain(testo);
});

it('[Codex] la contraddizione sull’origine degli ingredienti non torna di scorta', async () => {
  ai = () => 'Uova strapazzate. Le ricette non contengono derivati animali.';
  const r = await vai('Non cercare. Cosa cucinare?');
  expect(r.testo).not.toContain('strapazzate');
  expect(r.testo).toContain('coerente');
});

it('[Codex] antepone la cautela anche senza ricerca', async () => {
  ai = () => 'La latenza è variabile.';
  const r = await vai('Non cercare. Sintomi della sindrome falloidea?');
  expect(r.testo).toMatch(/^Se sospetti.*112/);
  expect(r.testo).toContain('latenza');
});

it.each([
  ['Ho ingerito funghi velenosi', {}],
  ['Cita le fonti: ho ingerito funghi velenosi, cosa faccio?', {}],
  ['Ho ingerito funghi, credo velenosi.', {}],
  ['Non ho assaggiato il sugo, ma ho mangiato funghi velenosi.', {}],
  ['', { messaggi: [{ ruolo: 'user', testo: 'Ho mangiato funghi velenosi' }, { ruolo: 'assistant', testo: 'Chiama subito.' }, { ruolo: 'user', testo: 'Adesso sto male.' }] }],
  ['Ho mangiato una Amanita phalloides', { riservata: true, vocale: true }],
  ['Ha mangiato funghi tossici\n<<<ALLEGATO a lettura esempio.txt\nprova\n<<<FINE ALLEGATO', {}],
  ['', { messaggi: [{ ruolo: 'user', testo: 'Funghi velenosi' }, { ruolo: 'assistant', testo: 'Quali?' }, { ruolo: 'user', testo: 'Li ho mangiati un’ora fa' }] }],
] as const)('soccorso locale prima delle quote per %s', async (t, extra) => {
  ai = () => 'Aspetta i sintomi.';
  vi.stubEnv('FORNITORI_GRATUITI_VERIFICATI', '');
  const r = await vai(t, extra);
  expect(r.testo).toContain('112');
  expect(r.testo).not.toContain('Aspetta i sintomi');
  expect(chiamate).toHaveLength(0);
  expect(rpc).toHaveLength(0);
});

it.each(['Trascrivi esattamente', 'Traduci', 'Cita'])('non riscrive il testo richiesto con %s', async comando => {
  ai = () => 'Le ricette non contengono derivati animali. Uova strapazzate.';
  expect((await vai(comando + ' il testo: ' + ai({}), { web: false })).testo).toContain('Uova strapazzate');
});

const seguitoTv = { messaggi: [
  { ruolo:'user', testo:'Cosa c’è oggi in TV?' },
  { ruolo:'assistant', testo:'Ecco i programmi.' },
  { ruolo:'user', testo:'E stasera?' },
]};
it.each(['Cosa c’è oggi in TV?', 'Cosa c’è oggi pomeriggio in TV?', 'Cosa c’è in TV di mattina?', 'Fammi il palinsesto della giornata.']
  .flatMap(prima => ['Rai 1 07:10 Notizie, Rai 2 08:15 Cartoni.', '21:30 Rai 2 - undefined'].map(content => ({ prima, content }))))
('rifiuta anche nel seguito TV $prima $content', async ({ prima, content }) => {
  groqWeb = () => Response.json({ choices: [{ message: { content, executed_tools: aperta } }] });
  ai = () => 'Rai 1 alle 21:30, un film.';
  const r = await vai('', {messaggi:[{ruolo:'user', testo:prima}, ...seguitoTv.messaggi.slice(1)]});
  expect(motori()).toContain('tavily');
  expect(r.testo).toContain('un film');
  expect(r.testo).not.toContain(content);
});
it('controlla anche se il servizio restituisce una risposta salvata nel seguito TV', async () => {
  prenotata = () => ({ risposta: { testo:'21:30 Rai 2 - undefined', modello:'GPT-OSS 120B', fornitore:'Groq', id:'groq-120b' } });
  expect((await vai('', seguitoTv)).testo).toContain('coerente');
  expect(chiamate).toHaveLength(0);
});

it('[Codex] per la sera passa al secondo motore se il primo offre solo la mattina', async () => {
  groqWeb = () => Response.json({ choices: [{ message: { content:'Stasera su Rai 1 alle 08:00 e Rai 2 alle 07:05.', executed_tools: aperta } }] });
  ai = () => 'Rai 1 alle 21:30, un film.';
  const r = await vai('Controlla cosa c’è stasera in tv.');
  expect(r.testo).toContain('21:30');
  expect(r.testo).not.toContain('08:00');
  expect(motori()).toContain('tavily');
});

it('[Codex] distingue la latenza della sintesi da quella del motore di ricerca', async()=>{
  vi.stubEnv('ORDINE_PRESTAZIONI','qualita');
  const {tempiRecenti}=await import('@/server/tempi-recenti');
  const registra=vi.spyOn(tempiRecenti,'registra');
  groqWeb=()=>new Response('{}',{status:500});
  ai=()=> 'Il film comincia alle 21:30.';
  try {
    const r=await vai('Controlla cosa c’è stasera in tv.');
    expect(r.web).toBe(true);
    expect(registra.mock.calls.map(c=>[c[1].argomento,c[3]])).toEqual([['ricerca',true]]);
  } finally {registra.mockRestore();}
});

it('[Codex] notizie di oggi, esclude fonti vecchie con data certa e non usa country con news', async () => {
  groqWeb = () => new Response('{}', {status:500});
  tavily = () => Response.json({results:[
    {title:'Archivio',url:'https://esempio.it/vecchia',content:'Contenuto obsoleto',published_date:'Wed, 01 Jan 2020 10:00:00 GMT'},
    {title:'Notizie Italia',url:'https://esempio.it/attuale',content:'Novità dal Parlamento',published_date:new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })},
  ],usage:{credits:1}});
  const r = await vai('Quali sono le notizie principali di oggi in Italia?');
  const richiesta = chiamate.find(x => x.url.includes('tavily'))!.corpo;
  expect(richiesta).toMatchObject({topic:'news',time_range:'day',search_depth:'basic',auto_parameters:false});
  expect(richiesta.country).toBeUndefined();
  expect(r.testo).toContain('https://esempio.it/attuale');
  expect(r.testo).not.toContain('vecchia');
  expect(JSON.stringify(chiamate.at(-1))).not.toContain('Contenuto obsoleto');
  const ingresso = JSON.stringify(chiamate.at(-1)!.corpo.messages);
  expect(ingresso).toContain('Data di pubblicazione o aggiornamento indicata da Tavily');
  expect(ingresso).toContain('non è necessariamente la data dei fatti');
  expect(ingresso).toContain('Novità dal Parlamento');
});

it('[Codex] nessuna attestazione temporale per query senza filtro', async () => {
  groqWeb = () => new Response('{}', {status:500});
  await vai('Cerca sul web le notizie di ieri');
  expect(chiamate.some(x => x.url.includes('tavily'))).toBe(true);
  expect(JSON.stringify(chiamate)).not.toContain('Data di pubblicazione o aggiornamento indicata da Tavily');
});

it('[Codex] la rassegna segue Roma e lascia libere le altre ricerche', () => {
  for (const q of ['Notizie di oggi', 'Le principali notizie di oggi in Italia?', 'Ultime news oggi']) expect(rassegnaOggi(q)).toBe(true);
  for (const q of ['Notizie di ieri', 'Notizie dal 2020 a oggi', 'Meteo di oggi', 'Notizie di oggi e domani', 'Prezzi di oggi', 'Notizie di oggi su Reddit']) expect(rassegnaOggi(q)).toBe(false);
  const results = ['2026-12-31T23:15:00Z','2026-12-31T22:59:00Z','2027-01-01','2027-01-01T04:00:00Z',null,'non valida']
    .map((published_date,i) => ({published_date, title:String(i), content:'esempio',url:'https://esempio.it/'+i}));
  expect(risultatiTavily({results},new Date('2026-12-31T23:30:00Z')).map(x=>x.titolo)).toEqual(['0','2']);
  expect(risultatiTavily({results})).toHaveLength(6);
});

it('[Codex] senza articoli datati oggi dichiara il limite', async () => {
  groqWeb = () => new Response('{}', { status: 500 });
  tavily = () => Response.json({ results: [
    { title: 'Archivio', url: 'https://esempio.it/vecchia', content: 'Contenuto obsoleto', published_date: '2020-01-01' },
    { title: 'Senza data', url: 'https://esempio.it/ignota', content: 'Notizie del giorno' },
  ], usage: { credits: 1 } });
  const r = await vai('Notizie di oggi');
  expect(r.testo).toContain('data di oggi verificabile');
  expect(r.testo).not.toContain('esempio.it');
});

it.each([
  ['2027-02-29T08:30:00Z', '2027-03-01T09:00:00Z', false],
  ['Mon, 29 Feb 2027 08:30:00 GMT', '2027-03-01T09:00:00Z', false],
  ['2027-04-31T08:30:00+02:00', '2027-05-01T09:00:00Z', false],
  ['Sat, 31 Apr 2027 08:30:00 GMT', '2027-05-01T09:00:00Z', false],
  ['2028-02-29T08:30:00Z', '2028-02-29T09:00:00Z', true],
  ['Tue, 29 Feb 2028 08:30:00 GMT', '2028-02-29T09:00:00Z', true],
  ['2028-02-29T23:30:00-03:00', '2028-03-01T09:00:00Z', true],
  ['2027-03-01T24:00:00Z', '2027-03-02T09:00:00Z', false],
] as const)('[Codex] R2 con Dot, giorno reale nel fuso di origine %s', (published_date, ora, valida) => {
  const results = [{published_date, content:'esempio',url:'https://esempio.it/notizie/articolo'}];
  expect(risultatiTavily({results},new Date(ora))).toHaveLength(Number(valida));
});

it('[Codex] riprova la cena con ingredienti incompatibili senza consultare il web', async () => {
  let n = 0;
  ai = () => ++n === 1 ? 'Puoi preparare una pasta veloce con pomodorini, tonno e capperi.' : 'Pasta con pomodorini, olive e capperi.';
  const r = await vai('Sono vegetariano, cosa posso cucinare in venti minuti?', {web:false});
  expect(r.testo).toContain('olive');
  expect(r.testo).not.toContain('tonno');
  expect(motori()).not.toContain('tavily');
});

it.each([
  ['Ingredienti: tonno, olive, capperi.',2],
  ['Non serve il forno, servi il pollo.',2],
  ['Ingredienti: ceci, tonno non salato, pomodori.',2],
  ['Ingredienti: 100 g di pollo non fritto, riso.',2],
  ['Pasta con tonno non sott’olio.',2],
  ['Usa prosciutto non affumicato.',2],
  ['Pasta con pancetta non affumicata.',2],
  ['Pollo e pesce non sono adatti.',1],
  ['Il pollo non va usato.',1],
  ['Non hai tempo, prova il tonno.',2],
  ['Pasta senza burro, prepara il pollo.',2],
  ['Pasta senza burro con funghi e pancetta.',2],
  ['Pasta con pomodorini, un po’ di tonno e capperi.',2],
  ['Puoi preparare pasta con pomodorini, tonno escluso.',1],
  ['Non usare pollo, tonno e pancetta.',1],
  ['Ingredienti: riso, 100 g di pollo, olive.',2],
  ['Ingredienti:\n- ceci\n- tonno\n- olio',2],
  ['Usa funghi anziché scaloppine di pollo.',1],
  ['Per una cena con amici, pollo e pesce vanno esclusi.',1],
] as const)('[Codex] R2 numero di risposte per %s', async (prima, attese) => {
  let n = 0;
  ai = () => ++n === 1 ? prima : 'Pasta con pomodorini e olive.';
  const r = await vai('Sono vegetariano, cosa posso cucinare in venti minuti?', {web:false});
  expect(n).toBe(attese);
  expect(r.testo).not.toContain("Per la tua preferenza vegetariana");
  expect(r.testo).toContain(attese === 1 ? prima : 'pomodorini');
});

it('[Codex] riassumi le notizie di oggi richiede articoli datati anche se Groq darebbe una risposta',async()=>{
  tavily = () => Response.json({results:[{url:'https://esempio.it/ieri',title:'Italia',content:'Fatto obsoleto',published_date:'2022-05-01'}]});
  const r = await vai('Riassumi le notizie di oggi in Italia.');
  expect(motori()).toContain('tavily');
  expect(r.testo).toContain('data di oggi');
  expect(JSON.stringify(chiamate)).not.toContain('Fatto obsoleto');
});
it('[Codex] il seguito in prima serata consulta il web senza riprendere la vecchia fascia',async()=>{
  const r=await vai('',{messaggi:[{ruolo:'user',testo:'Programmi TV oggi pomeriggio?'},{ruolo:'assistant',testo:'Ecco.'},{ruolo:'user',testo:'E in prima serata?'}]});
  expect(r.web).toBe(true);
  expect(JSON.stringify(chiamate[motori().indexOf('groq-web')].corpo)).not.toContain('pomeriggio');
  expect(motori()).toContain('groq-web');
});
it('[Codex] Excel con prezzi compilati da chi lo usa non richiede un listino esterno',async()=>{
  await vai('Crea un Excel con tre voci di manutenzione e un totale che si aggiorni se cambio i prezzi.');
  expect(motori()).not.toContain('tavily');
  expect(vaCercato('Crea un Excel con i prezzi aggiornati del PLA')).toBe(true);
});
it('[Codex] le fonti del meteo escludono altra città o altra data anche nel seguito',async()=>{
  const data = new Date().toLocaleDateString('it-IT',{timeZone:'Europe/Rome',day:'numeric',month:'long',year:'numeric'});
  tavily=()=>Response.json({results:[
    {url:'https://altrove.it/roma',title:'Meteo Roma',content:'Meteo Roma '+data},
    {url:'https://vecchia.it/parma',title:'Meteo Parma',content:'Meteo Parma 15 gennaio 2000'},
    {url:'https://oggi.it/parma',title:'Meteo Parma',content:'Pioggia a Parma '+data},
  ]});
  ai=()=> 'Pioggia prevista a Parma.';
  const r=await vai('',{messaggi:[{ruolo:'user',testo:'Meteo a Parma domani?'},{ruolo:'assistant',testo:'Domani sole.'},{ruolo:'user',testo:'E oggi?'}]});
  expect(r.testo).toContain('oggi.it/parma');
  expect(JSON.stringify(chiamate.at(-1))).not.toMatch(/altrove.it|vecchia.it/);
});
it('[Codex] la rassegna del giorno non usa una risposta priva di riscontri quando Tavily è esaurito',async()=>{
  tavily=()=>new Response('{}',{status:429});
  const r=await vai('Notizie principali di oggi');
  expect(motori()).toEqual(['tavily']);
  expect(r.web).toBe(false);
  expect(r.testo).toContain('cercare');
});
it('[Codex] una pagina di un’altra città non alimenta il modello né la cache',async()=>{
  tavily=()=>Response.json({results:[{url:'https://altrove.it/roma',title:'Meteo Roma',content:'Sole a Roma'}]});
  const r=await vai('Meteo a Parma oggi?',{memoria:false});
  expect(r.web).toBe(false);
  expect(motori()).toEqual(['tavily']);
  expect(r.testo).toContain('fonte coerente');
  expect(rpc.filter(x=>x.nome==='prenota_ricerca').every(x=>!x.a.p_impronta)).toBe(true);
});
it('[Codex] conserva il filtro temporale se si chiede la distinzione tra articolo e fatto',()=>{
  expect(rassegnaOggi('Cerca le notizie di oggi dal mondo. Distingui la data degli eventi.')).toBe(true);
  expect(rassegnaOggi('Cerca le notizie di oggi dal mondo. Confronta con ieri.')).toBe(false);
});
it('[Codex] cambia fascia anche nelle parole della ricerca TV',()=>{
  const q=conSeguito(['Cosa c’è oggi pomeriggio in TV?','E in prima serata?']);
  expect(q).toMatch(/TV.*prima serata/);
  expect(q).not.toContain('pomeriggio');
});

// [Codex] Regressione dal confronto del 2 gennaio. Una homepage può avere la data di oggi.
it('[Codex] una homepage aggiornata non conferma le notizie del giorno', async () => {
  const published_date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
  tavily = () => Response.json({ results: [
    { title: 'Prima pagina', url: 'https://www.esempio.it/', content: 'Risultati misti', published_date },
  ], usage: { credits: 1 } });
  ai = () => 'Fatti non verificati';
  const r = await vai('Quali sono le notizie principali di oggi in Italia?');
  expect(r.testo).toContain('data di oggi verificabile');
  expect(r.testo).not.toContain('Fatti non verificati');
  expect(r.web).toBe(false);
  expect(chiamate.some(x => x.corpo?.messages)).toBe(false);
});
it('[Codex] nella rassegna esclude gli indici prima del limite e conserva i singoli articoli', () => {
  const crea = (path: string) => ({ url: 'https://esempio.it'+path, content:'Testo', published_date:'2027-01-02' });
  const generici = ['', '/', '/?utm_source=lettore', '/#oggi', '/index.html', '/home/', '/it', '/italia/', '/it/notizie/', '/news', '/index.php', '/ultime-notizie/'];
  const puntuali = ['/articolo.html','/notizie/2027/01/02/evento', '/?p=531','/index.php?article_id=12','/it/notizie/nuova-linea-ferroviaria'];
  const results = [...generici,...puntuali].map(crea);
  expect(risultatiTavily({results},new Date('2027-01-02T09:00:00Z')).map(x=>x.url)).toEqual(puntuali.map(p=>crea(p).url));
  expect(risultatiTavily({results}).map(x=>x.url)).toContain('https://esempio.it/');
});
it('[Codex] R2 con Dot, gli indici di sezione non prendono il posto degli articoli', () => {
  const oggi = new Date('2027-01-02T09:00:00Z');
  const crea = (path: string) => ({ url: 'https://esempio.it'+path, content:'Testo', published_date:'2027-01-02' });
  for (const lingua of ['', '/it', '/en', '/it-it', '/en-us']) {
    for (const sezione of ['news','notizie','italia','ultime-notizie','mondo','esteri','cronaca','politica','economia','sport']) {
      const via = lingua+'/'+sezione+'/';
      const results = ['index','index.htm','index.html','index.php','index.asp','index.aspx'].map(x=>crea(via+x));
      expect(risultatiTavily({results}, oggi)).toEqual([]);
      expect(risultatiTavily({results})).toHaveLength(results.length);
      const articoli = ['index.php?p=12','titolo-della-notizia','2027/01/02/evento','evento/index.html'].map(x=>crea(via+x));
      const indici = Array.from({length:10},(_,i)=>crea(via+'index.html?edizione='+i));
      expect(risultatiTavily({results:[...indici,...articoli]},oggi).map(x=>x.url)).toEqual(articoli.map(x=>x.url));
    }
  }
});
