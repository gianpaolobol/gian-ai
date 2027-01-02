import { TUTTI } from './aiuti/consenso';
import { NESSUNO } from '@/lib/consenso';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { azzeraControlli } from '@/server/costi';
import { MODELLI, fornitoreAttivo, gratuito, type Modello } from '@/server/modelli';
import { Esaurito, attesaDa, classifica, disponibili, ordina, sceltePer, rispondi, taglia, type Pause, type Quote } from '@/server/orchestratore';

vi.spyOn(console, 'warn').mockImplementation(() => {});

beforeEach(azzeraControlli);
const oggi = new Date().toISOString().slice(0, 10);
const verificati = (...n: string[]) => n.map((x) => `${x}:${oggi}`).join(',');
const env = {
  GROQ_API_KEY: 'g', GEMINI_API_KEY: 'x', OPENROUTER_APIKEY: 'o',
  FORNITORI_GRATUITI_VERIFICATI: verificati('groq', 'gemini', 'openrouter'),
};
const CONTO = '0123456789abcdef0123456789abcdef';
const cloudflare = { CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: CONTO };
const domanda = [{ ruolo: 'user' as const, testo: 'ciao' }];
const ok = (testo: string, extra = {}, headers = {}) => Response.json({ choices: [{ message: { content: testo } }], ...extra }, { headers });

function banco(risposte: (modello: string) => Response | Promise<Response>, conto: () => Response = () => Response.json({ data: { is_free_tier: true } })) {
  const chiamate: { modello: string; url: string; corpo: any }[] = [];
  const pause = new Map<string, number>();
  const registra = (nuove: Pause) => Object.entries(nuove).forEach(([k, v]) => pause.set(k, v));
  const quote: Quote = { 
    prenota: async (candidati, nuove) => {
      registra(nuove);
      return candidati.find((c) => !pause.has(c.id) && !pause.has(`fornitore:${c.fornitore}`))?.id ?? null;
    },
    pausa: async (nuove) => registra(nuove),
  };
  const finta = (async (url: string, init: RequestInit) => {
    if (url.endsWith('/key')) return conto();
    const corpo = JSON.parse(String(init.body));
    chiamate.push({ modello: corpo.model, url, corpo });
    return risposte(corpo.model);
  }) as unknown as typeof fetch;
  const vai = (o = {}) => rispondi(domanda, quote, { proprietario: false, consenso: TUTTI, env, fetch: finta, ...o });
  return { chiamate, pause, quote, vai, finta };
}

describe('costo zero', () => {
  it('OpenRouter passa solo in forma gratuita', () => {
    const m = MODELLI.find((x) => x.fornitore === 'openrouter')!;
    expect(gratuito(m)).toBe(true);
    expect(gratuito({ ...m, modello: 'anthropic/claude' } as Modello)).toBe(false);
  });
  it('una chiave senza conferma dell’account gratuito non basta', () => {
    const o = { proprietario: true, consenso: TUTTI };
    expect(disponibili({ ...o, env: { ...env, FORNITORI_GRATUITI_VERIFICATI: '' } })).toEqual([]);
    expect(new Set(disponibili({ ...o, env: { ...env, FORNITORI_GRATUITI_VERIFICATI: verificati('groq') } }).map((m) => m.fornitore))).toEqual(new Set(['groq']));
  });
  it('una verifica assente, scaduta, futura o non valida spegne il fornitore', () => {
    const con = (v: string) => fornitoreAttivo('groq', { ...env, FORNITORI_GRATUITI_VERIFICATI: v });
    const giorno = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
    expect(con(`groq:${giorno(-29)}`)).toBe(true);
    for (const v of ['', 'groq', 'groq:', 'groq:ieri', `groq:${giorno(-32)}`, `groq:${giorno(3)}`, `gemini:${oggi}`]) expect(con(v), v).toBe(false);
  });
  it('la somma dei modelli OpenRouter resta nella quota gratuita del conto', () => {
    const or = MODELLI.filter((m) => m.fornitore === 'openrouter');
    expect(or.reduce((n, m) => n + m.giorno, 0)).toBeLessThanOrEqual(50);
    expect(or.reduce((n, m) => n + m.minuto, 0)).toBeLessThanOrEqual(20);
  });
  it('Cloudflare resta spento senza un identificativo del conto valido', () => {
    const con = (conto?: string) => fornitoreAttivo('cloudflare', { CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: conto, FORNITORI_GRATUITI_VERIFICATI: verificati('cloudflare') });
    expect(con(CONTO)).toBe(true);
    for (const v of [undefined, '', 'abc', `${CONTO}/../altro`]) expect(con(v), v).toBe(false);
  });
  it('Cloudflare a quota finita si ferma tutto fino a mezzanotte UTC; affollato no', async () => {
    const solo = { env: { ...cloudflare, FORNITORI_GRATUITI_VERIFICATI: verificati('cloudflare') } };
    const errore = (code: number) => () => Response.json({ success: false, errors: [{ code, message: 'x' }] }, { status: 429 });
    const finita = banco(errore(3036));
    const e = await finita.vai(solo).catch((x) => x) as Esaurito;
    expect(finita.chiamate).toHaveLength(1);
    expect(finita.chiamate[0].url).toBe(`https://api.cloudflare.com/client/v4/accounts/${CONTO}/ai/v1/chat/completions`);
    expect(e.pause['fornitore:cloudflare']).toBeGreaterThan(0);
    expect(e.pause['fornitore:cloudflare']).toBeLessThanOrEqual(86_400);
    const affollato = banco(errore(3040));
    await affollato.vai(solo).catch(() => {});
    expect(affollato.chiamate.length).toBeGreaterThan(1);
    expect(affollato.pause.has('fornitore:cloudflare')).toBe(false);
  });
  it('un modello ritirato si mette da parte per un giorno', async () => {
    const b = banco((m) => (m === '@cf/openai/gpt-oss-20b' ? new Response('{}', { status: 410 }) : ok('eccomi')));
    expect((await b.vai({ env: { ...cloudflare, FORNITORI_GRATUITI_VERIFICATI: verificati('cloudflare') } })).fornitore).toBe('Cloudflare');
    expect(b.pause.get('cloudflare-20b')).toBe(86_400);
  });
  it('la stessa AI presso due fornitori è una scelta sola, e chi la sceglie la riceve anche se il primo è pieno', async () => {
    const scelte = sceltePer(MODELLI);
    expect(new Set(scelte.map((s) => s.etichetta)).size).toBe(scelte.length);
    expect(scelte[0]).toMatchObject({ id: 'groq-120b', fornitore: 'Groq, Cloudflare, SambaNova' });
    expect(ordina(MODELLI, 'veloce', 'groq-120b').slice(0, 2).map((m) => m.id)).toEqual(['groq-120b', 'cloudflare-120b']);
  });
  it('Cloudflare viene dopo lo stesso modello di Groq', () => {
    const ids = (t: 'veloce' | 'ragionamento') => ordina(MODELLI, t).slice(0, 2).map((m) => m.id);
    expect(ids('veloce')).toEqual(['groq-20b', 'cloudflare-20b']);
    expect(ids('ragionamento')).toEqual(['groq-120b', 'cloudflare-120b']);
  });
  it('il collaudo di un modello non ne usa altri', async () => {
    const b = banco(() => new Response('{}', { status: 500 }));
    await expect(b.vai({ soltanto: 'groq-qwen' })).rejects.toBeInstanceOf(Esaurito);
    expect(b.chiamate.map((c) => c.modello)).toEqual(['qwen/qwen3.8-27b']);
  });
  it('fornitore non verificato: zero chiamate', async () => {
    const b = banco(() => ok('x'));
    await expect(b.vai({ env: { ...env, FORNITORI_GRATUITI_VERIFICATI: '' } })).rejects.toBeInstanceOf(Esaurito);
    expect(b.chiamate).toHaveLength(0);
  });
  it('OpenRouter non parte se il conto ha acquistato crediti o non risponde', async () => {
    const solo = { env: { ...env, FORNITORI_GRATUITI_VERIFICATI: verificati('openrouter') } };
    for (const conto of [() => Response.json({ data: { is_free_tier: false } }), () => Response.json({}), () => new Response('', { status: 500 }), () => { throw new Error('rete'); }]) {
      const b = banco(() => ok('x'), conto);
      await expect(b.vai(solo)).rejects.toBeInstanceOf(Esaurito);
      expect(b.chiamate).toHaveLength(0);
    }
  });
  it('se compare un costo scarta la risposta e blocca il fornitore', async () => {
    const b = banco(() => ok('ciao', { usage: { cost: 0.001 } }));
    const solo = { env: { ...env, FORNITORI_GRATUITI_VERIFICATI: verificati('openrouter') } };
    await expect(b.vai(solo)).rejects.toBeInstanceOf(Esaurito);
    expect(b.pause.get('fornitore:openrouter')).toBeGreaterThan(86_400 * 365);
    await expect(b.vai(solo)).rejects.toBeInstanceOf(Esaurito);
    expect(b.chiamate).toHaveLength(1);
  });
  it('limiti da account a pagamento: risposta scartata, risponde un altro fornitore', async () => {
    const b = banco((m) => (/gpt-oss|qwen/.test(m) ? ok('da scartare', {}, { 'x-ratelimit-limit-requests': '500000' }) : ok('buona')));
    const r = await b.vai();
    expect(r.testo).toBe('buona');
    expect(b.chiamate.filter((c) => c.url.includes('groq'))).toHaveLength(1);
    expect(b.pause.has('fornitore:groq')).toBe(true);
  });
});

describe('riservatezza', () => {
  it('Gemini solo al proprietario; chi addestra solo con consenso', () => {
    const f = (o: object) => new Set(disponibili({ proprietario: false, consenso: NESSUNO, env, ...o }).map((m) => m.fornitore));
    expect(f({})).toEqual(new Set(['groq', 'openrouter']));
    expect(f({ consenso: TUTTI })).toEqual(new Set(['groq', 'openrouter']));
    expect(f({ proprietario: true, consenso: TUTTI }).has('gemini')).toBe(true);
    expect(f({ proprietario: true }).has('gemini')).toBe(false);
  });
  it('OpenRouter esclude chi raccoglie dati', () => {
    for (const m of MODELLI.filter((x) => x.fornitore === 'openrouter')) expect(m.parametri, m.id).toMatchObject({ provider: { data_collection: 'deny' } });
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
  it('resta sempre entro le 10 richieste esterne di EAS Hosting', async () => {
    for (const stato of [429, 500, 401, 200]) {
      let esterne = 3; // accesso, prenotazione dell'uso, correzione finale
      const b = banco(() => { esterne++; return stato === 200 ? ok('') : new Response('{}', { status: stato }); }, () => { esterne++; return Response.json({ data: { is_free_tier: true } }); });
      const { prenota, pausa } = b.quote;
      b.quote.prenota = (...a) => { esterne++; return prenota(...a); };
      b.quote.pausa = (...a) => { esterne++; return pausa(...a); };
      azzeraControlli();
      await expect(b.vai({ proprietario: true })).rejects.toBeInstanceOf(Esaurito);
      expect(esterne, `HTTP ${stato}`).toBeLessThanOrEqual(10);
    }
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
    const o = ordina(MODELLI, 'codice', 'openrouter-free');
    expect(o[0].id).toBe('openrouter-free');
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

describe('messaggi lunghissimi', () => {
  const testo = `INIZIO ${'parola '.repeat(5_100)} FINE`;
  const conCf = { env: { ...env, ...cloudflare, FORNITORI_GRATUITI_VERIFICATI: verificati('groq', 'openrouter', 'cloudflare') } };
  const manda = (b: ReturnType<typeof banco>, messaggi: { ruolo: 'user' | 'assistant'; testo: string }[]) => rispondi(messaggi, b.quote, { proprietario: false, consenso: NESSUNO, fetch: (async (u: string, i: RequestInit) => { if (u.endsWith('/key')) return Response.json({ data: { is_free_tier: true } }); const c = JSON.parse(String(i.body)); b.chiamate.push({ modello: c.model, url: u, corpo: c }); return u.includes('groq') || !guasti ? ok('Letto tutto con attenzione.') : new Response('{}', { status: 500 }); }) as unknown as typeof fetch, ...conCf });
  let guasti = false;
  beforeEach(() => { guasti = false; });
  it('li legge per intero chi può, mai Groq per primo', async () => {
    const b = banco(() => ok('x')); const r = await manda(b, [{ ruolo: 'user', testo }]);
    expect(b.chiamate[0].url).not.toContain('groq'); expect(b.chiamate[0].corpo.messages.at(-1).content).toBe(testo); expect(r.testo).toBe('Letto tutto con attenzione.');
  });
  it('il testo resta disponibile anche alla domanda dopo', async () => {
    const b = banco(() => ok('x')); await manda(b, [{ ruolo: 'user', testo }, { ruolo: 'assistant', testo: 'Ok.' }, { ruolo: 'user', testo: 'E il punto finale?' }]);
    expect(b.chiamate[0].corpo.messages.some((m: any) => m.content === testo)).toBe(true);
  });
  it('se resta solo Groq legge inizio e fine, e lo dice', async () => {
    guasti = true; const b = banco(() => ok('x')); const r = await manda(b, [{ ruolo: 'user', testo }]);
    const letto = b.chiamate.find((c) => c.url.includes('groq'))!.corpo.messages.at(-1).content; expect(letto.length).toBeLessThan(14_200); expect(letto).toMatch(/^INIZIO[\s\S]*non letta[\s\S]*FINE$/); expect(r.testo).toMatch(/solo l’inizio e la fine/);
  });
});

it('[Codex] con spazio per Tavily il 120B saturo non viene riprenotato dopo la ricerca', async () => {
  let n = 0;
  const b = banco(() => [
    ok('<<<WEB programma serale'),
    new Response('{}', { status: 429, headers: { 'retry-after': '1' } }),
    Response.json({ results: [{ title: 'Guida', url: 'https://tv.it/oggi', content: 'Elf Me alle 21:30' }] }),
    ok('Elf Me alle 21:30.'),
  ][n++]);
  const r = await b.vai({
    scelto: 'groq-120b', riservata: false, esterne: 8,
    env: { ...env, TAVILY_KEY: 'test', FORNITORI_GRATUITI_VERIFICATI: verificati('groq', 'gemini', 'tavily') },
    ricerca: { ambito: 'test', riusa: false, prenota: async (c: Modello[]) => ({ id: c[0].id }) },
  });
  expect(b.chiamate.map(c => c.modello)).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-120b', undefined, expect.not.stringContaining('120b')]);
  expect(r.testo).toContain('tv.it');
});

it('[Codex] dopo 429 usa l’ultima occasione su un altro fornitore disponibile senza bloccare gli altri modelli', async () => {
  const b = banco(m => m.includes('gemini') ? ok('Risposta alternativa') : new Response('{}', { status: 429 }));
  expect(classifica('Perché?')).toBe('ragionamento');
  expect(classifica('perchémai')).toBe('veloce');
  // Senza riordino, nella categoria ragionamento Qwen precede Gemini.
  const r = await rispondi([{ ruolo: 'user', testo: 'Perché?' }], b.quote, {
    esterne: 4, proprietario: true, riservata: false, consenso: TUTTI, env,
    fetch: b.finta,
  });
  expect(b.chiamate).toHaveLength(2);
  expect(r.fornitore).toBe('Gemini');
  expect(b.pause.has('fornitore:groq')).toBe(false);
  expect(b.pause.get('web-groq')).toBe(60);
  expect(b.pause.has('groq-qwen')).toBe(false);
});

it('[Codex] non riserva OpenRouter se manca una richiesta per verificare il conto gratuito', async () => {
  const b = banco(() => ok('Risposta senza controllo extra'));
  const r = await b.vai({ esterne: 2, scelto: 'openrouter-free', proprietario: true, riservata: false });
  expect(r.id).not.toBe('openrouter-free');
  expect(b.chiamate).toHaveLength(1);
});

// [Codex] Il monitor osserva gli invii esistenti senza modificare le risposte.
it('separa il 429 di Qwen dal ripiego riuscito e non conserva testi', async () => {
  const misure: import('@/server/monitor').Misura[] = [];
  let i = 0;
  const b = banco(() => !i++ ? Response.json({ error: { message: 'privato output tokens per minute' } }, { status: 429 }) :
    ok('Ciao, come posso aiutarti?', { usage: { prompt_tokens: 40, completion_tokens: 6 } }, { 'x-ratelimit-remaining-requests': '31', 'x-ratelimit-remaining-tokens': '4500' }));
  await b.vai({ misure, scelto: 'groq-qwen', env: { ...env, OPENROUTER_APIKEY: '' } });
  expect(b.chiamate).toHaveLength(2);
  expect(misure).toMatchObject([{ stato: 429, motivo: 1 }, { stato: 200, ingresso: 40, uscita: 6, richieste: 31, minuto: 4500 }]);
  expect(JSON.stringify(misure)).not.toMatch(/privato|Ciao|Bearer/);
});

it.each([502, 503, 504, 0])('[Codex] evita due tentativi consecutivi sul servizio in errore %i', async stato => {
  const b = banco(m => {
    if (m.includes('gemini')) return ok('Secondo servizio');
    if (!stato) throw Error('rete');
    return new Response('{}', { status: stato });
  });
  const r = await rispondi([{ ruolo: 'user', testo: 'Perché?' }], b.quote, {
    esterne: 6, proprietario: true, riservata: false, consenso: TUTTI, env: { ...env, OPENROUTER_APIKEY: '' }, fetch: b.finta,
  });
  expect(b.chiamate).toHaveLength(2);
  expect(r.fornitore).toBe('Gemini');
  expect(b.pause.has('fornitore:groq')).toBe(false);
});
it('[Codex] se manca un altro servizio resta la seconda AI del primo', async () => {
  let n = 0;
  const b = banco(() => n++ ? ok('recuperata') : new Response('{}', { status: 503 }));
  const r = await b.vai({ env: { ...env, OPENROUTER_APIKEY: '' } });
  expect(r.testo).toBe('recuperata');
  expect(r.fornitore).toBe('Groq');
});

describe('[Codex] tempi per tema nella chat',()=>{
  const impara={argomento:'conversazione',delicato:false,classifica:[],registra:async()=>{}};
  const ambiente={...env,ORDINE_PRESTAZIONI:'qualita'};
  it.each([{scelto:'groq-120b'},{vocale:true},{impara:{...impara,delicato:true}},{impara:{...impara,argomento:'natura'}},{impara:{...impara,rifatta:true}},{env}])('non interviene con vincoli o fuori prova %j',async opzioni=>{
    const {tempiRecenti}=await import('@/server/tempi-recenti');
    const ordina=vi.spyOn(tempiRecenti,'ordina'), misura=vi.spyOn(tempiRecenti,'registra');
    try{
      await banco(()=>ok('Ciao, dimmi pure.')).vai({impara,env:ambiente,...opzioni});
      expect(ordina).not.toHaveBeenCalled();
      expect(misura).not.toHaveBeenCalled();
    } finally {ordina.mockRestore();misura.mockRestore();}
  });
  it('osserva separatamente guasto e risposta consegnata senza richieste aggiunte',async()=>{
    const {tempiRecenti}=await import('@/server/tempi-recenti');
    const ordina=vi.spyOn(tempiRecenti,'ordina'), misura=vi.spyOn(tempiRecenti,'registra');
    let n=0;
    try{
      const r=await banco(()=>++n===1?new Response('{}',{status:503}):ok('Ciao, dimmi pure.')).vai({impara,env:ambiente});
      expect(r.testo).toBe('Ciao, dimmi pure.');
      expect(ordina).toHaveBeenCalledOnce();
      expect(n).toBe(2);
      expect(misura.mock.calls.map(c=>c[3])).toEqual([false,true]);
    }finally{ordina.mockRestore();misura.mockRestore();}
  });
});
it('[Codex] segnala la promozione solo se la prenotazione la conferma',async()=>{
  const {tempiRecenti}=await import('@/server/tempi-recenti');
  const ordina=vi.spyOn(tempiRecenti,'ordina').mockImplementation(ms=>[ms[1],ms[0],...ms.slice(2)]);
  const avviso=vi.spyOn(console,'warn').mockImplementation(()=>{});
  const o={impara:{argomento:'conversazione',delicato:false,classifica:[],registra:async()=>{}},env:{...env,OPENROUTER_APIKEY:undefined,ORDINE_PRESTAZIONI:'qualita'}};
  try {
    avviso.mockClear();
    const primo=banco(()=>ok('Ecco qui.'));
    await primo.vai(o);
    expect(avviso).toHaveBeenCalledWith('[tempi] promozione confermata');
    avviso.mockClear();
    const secondo=banco(()=>ok('Ecco qui.'));
    secondo.quote.prenota=async lista=>lista[1]?.id ?? null;
    await secondo.vai(o);
    expect(avviso).not.toHaveBeenCalledWith('[tempi] promozione confermata');
  } finally {ordina.mockRestore();avviso.mockClear();}
});
