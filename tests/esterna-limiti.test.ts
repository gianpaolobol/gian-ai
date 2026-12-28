// @vitest-environment node
/** Rilievi API40C-1…3 e API40D-1…5 (terza e quarta revisione di ChatGPT). Il contatore conta ogni richiesta esterna della rotta, database compreso. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Mondo, orologi } from './aiuti/mondo-api';
import { PERMESSI } from '@/lib/consenso';
import { POST as CHIEDI } from '@/app/api/v1/chat/completions+api';
import { DELETE as ELIMINA } from '@/app/api/account+api';
import { DELETE as ANNULLA } from '@/app/api/chiavi+api';
import { correggiUso, giornoRoma, prenotaUso } from '@/server/contesto';
import { azzeraControlli } from '@/server/costi';
import { CONSEGNA, DURATA, MARGINE, Turno, TurnoScaduto } from '@/server/turno';
import { azzeraFreno, improntaChiave, nuovaChiave, vuoleWeb } from '@/server/esterna';

const V = new Date().toISOString().slice(0, 10), D = 'Scrivimi una frase gentile per un collega', CERCA = 'Cerca sul web il prezzo del burro';
type Uscita = { url: string; chi: string; corpo: any; /** Annullamento chiesto prima di questo invio. */ dopo: boolean; /** E già confermato: non deve succedere mai. */ fuori: boolean };
let m: Mondo, chiave: string, conWeb: boolean, permessi: string[], ricordi: any, ordine: string[], db: { nome: string; corpo: any }[], fuori: Uscita[], fa: (x: Uscita, init: RequestInit) => Response | Promise<Response>;
const chiE = (u: string) => ['groq', 'cloudflare', 'openrouter', 'googleapis', 'sambanova', 'tavily'].find((x) => u.includes(x)) ?? 'archivio';
const dice = (t: string) => Response.json({ choices: [{ message: { content: t }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } }), stato = (n: number) => Response.json({}, { status: n });
const BUONA = 'Ti consiglio di scrivere poche righe cortesi, con un ringraziamento sincero e un saluto.', MONCA = 'Questa riga si ripete sempre uguale nella risposta.\n'.repeat(8);
const conto = () => Response.json({ data: { is_free_tier: true } }), pagine = () => Response.json({ results: [{ title: 'Pagina', url: 'https://esempio.it/pagina', content: 'Testo della pagina trovata sul web.' }] });
const normale = (x: Uscita) => x.url.endsWith('/key') ? conto() : x.chi === 'tavily' ? pagine() : x.chi === 'archivio' ? stato(500) : dice(BUONA);
const esterne = () => ordine.length;

beforeEach(async () => {
  azzeraFreno(); azzeraControlli(); chiave = nuovaChiave(); m = new Mondo(await improntaChiave(chiave)); conWeb = true; permessi = [...PERMESSI]; ricordi = null; ordine = []; db = []; fuori = []; fa = normale; vi.restoreAllMocks(); orologi(() => m);
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(Math, 'random').mockReturnValue(0.99);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), OPENROUTER_APIKEY: 'o', SAMBANOVA_KEY: 'n', TAVILY_KEY: 't', DESTINATARI_RISERVATI: '', RILETTURA_RISERVATA: '', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'openrouter', 'gemini', 'sambanova', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const a = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    if (url.startsWith('http://db')) {
      const nome = url.split('/').at(-1)!; ordine.push(nome); db.push({ nome, corpo: a });
      m.web = conWeb; m.ricordi = ricordi; m.permessi = permessi; return m.rpc(nome, a);
    }
    ordine.push(chiE(url)); const x = { url, chi: chiE(url), corpo: a, dopo: m.chiesta, fuori: m.confermata }; fuori.push(x); return fa(x, init);
  });
});
const chiedi = (testo: string, stream = false) => CHIEDI(new Request('http://app/api/v1/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: testo }], stream }), headers: { authorization: `Bearer ${chiave}`, 'x-real-ip': '203.0.113.7' } }));
const ricerche = () => db.filter((x) => x.nome.startsWith('prenota_ricerca')).length + fuori.filter((x) => x.chi === 'tavily' || x.chi === 'archivio' || x.corpo.tools).length;
const annulla = () => m.annulla(), ora = () => m.db.rigaUso('u', m.db.oggi())?.secondi ?? 0;

describe('API40C-1: una ricerca non parte mai per sbaglio', () => {
  const NO = [...['\r', '\n', '\r\n', '\u2028', '\u2029', '\u0085', '\u000b', '\u000c', '\u001c', '\u001e', '\u200b', '\u2060', '\ufeff', '\u202e', '\0', '\t'].map((s) => `Cerca sul web meteo${s}Nota Xantopo`), 'Cerca sul web: è il titolo da tradurre', 'Cerca sul web, dice il contratto Xantopo', 'Cerca sul web', 'Cerca sul web?', 'Cerca sul web — titolo', 'Cerca sul web «Xantopo»', 'Cerca sul web "Xantopo"', '“Cerca sul web Xantopo”', '> Cerca sul web Xantopo', '- Cerca sul web Xantopo', 'Cerca sul web https://intranet.it/xantopo', 'Cerca sul web intranet.it/xantopo', 'Cerca sul web xantopo@esempio.it', 'Cerca sul web Xantopo; allegato riservato', 'Cerca sul web burro. Il contratto Xantopo vale molto', `Cerca sul web ${'x'.repeat(200)}`, 'Traduci: cerca sul web Xantopo', 'Il documento è online', 'Ｃｅｒｃａ sul web Xantopo'];
  it('separatori, titoli, citazioni, link e documenti: nessuna prenotazione e nessuna chiamata', async () => {
    for (const q of NO) { ordine = []; db = []; fuori = []; await chiedi(q); expect(ricerche(), JSON.stringify(q)).toBe(0); expect(vuoleWeb(q), JSON.stringify(q)).toBe(false); }
    // Attaccato in fondo o davanti il separatore si toglie: resta l'ordine intero, senza altro testo.
    expect(vuoleWeb('\u2028Cerca sul web meteo')).toBe(false);
  });
  it('un ordine vero parte, ma solo con una chiave che può cercare', async () => {
    for (const q of [CERCA, 'cercami sul web orari del museo di Bologna', 'Per favore cerca sul web il prezzo del burro', 'Puoi cercare sul web il prezzo del burro?', 'Cerca sul web che tempo fa domani a Bologna?']) { azzeraFreno(); conWeb = true; ordine = []; db = []; fuori = []; await chiedi(q); expect(ricerche(), q).toBeGreaterThan(0); conWeb = false; ordine = []; db = []; fuori = []; const r = await chiedi(q); expect(ricerche(), q).toBe(0); expect((await r.json()).choices[0].message.content).toContain('questa chiave non può'); }
  });
  it('una chiave senza la voce «web» (vecchia o illeggibile) non cerca', async () => { for (const w of [undefined, null, 'true', 1]) { conWeb = w as any; db = []; fuori = []; await chiedi(CERCA); expect(ricerche()).toBe(0); } });
});

describe('API40C-2: dieci richieste in tutto, database compreso', () => {
  /** Il percorso descritto da ChatGPT: risposta tenuta di scorta, secondo tentativo fallito, ultimo negato, chiave annullata. */
  const peggiore = (ultima: () => Response) => { let n = 0; fa = (x) => { if (x.url.endsWith('/key')) return conto(); n++; return n === 1 ? dice(MONCA) : n === 2 ? stato(500) : ultima(); }; };
  for (const [nome, cod] of [['401', 401], ['403', 403], ['402', 402]] as const) for (const quando of ['mai', 'ultimo', 'controllo rotto'] as const) it(`scorta, errore, poi ${nome}; revoca: ${quando}`, async () => {
    permessi = ['groq', 'cloudflare', 'openrouter']; peggiore(() => { if (quando === 'ultimo') annulla(); return stato(cod); }); if (quando === 'controllo rotto') m.prima = (n) => n === 'chiudi_api' ? stato(500) : null;
    const r = await chiedi(D); expect(esterne(), ordine.join(' ')).toBeLessThanOrEqual(10); expect(r.status).toBe(quando === 'mai' ? 200 : quando === 'ultimo' ? 401 : 503);
  });
  it('la pausa del fornitore e la restituzione del credito viaggiano insieme al controllo finale', async () => {
    permessi = ['groq']; let n = 0; fa = () => ++n === 1 ? dice(MONCA) : stato(401); expect((await chiedi(D)).status).toBe(200); const f = db.filter((x) => x.nome === 'chiudi_api'); expect(f).toHaveLength(1); expect(f[0].corpo).toMatchObject({ p_consegna: true }); expect(ora()).toBe(30); expect(Object.keys(f[0].corpo.p_pause)).toContain('fornitore:groq'); expect(db.some((x) => /metti_in_pausa|correggi_uso/.test(x.nome))).toBe(false);
    db = []; azzeraFreno(); fa = () => stato(500); expect((await chiedi(D)).status).toBe(503); expect(db.at(-1)).toMatchObject({ nome: 'chiudi_api', corpo: { p_consegna: false } }); expect(ora()).toBe(30); // resta solo quella riuscita
  });
});

describe('API40C-3: dopo una revoca non parte più nulla', () => {
  it('fra un motore di ricerca e l’altro, prima degli archivi e durante la risposta', async () => {
    for (const p of [['groq', 'cloudflare', 'web'], ['cloudflare', 'openrouter', 'web']]) for (const q of [CERCA, 'Cerca sul web gli studi su Boletus edulis', 'Cerca sul web com’era il sito repubblica.it nel 2005', 'Cerca sul web cosa dicono su Instagram del burro']) for (const esito of [500, 429, 401, 200]) {
      azzeraFreno(); m = new Mondo(m.impronta); permessi = p; ordine = []; db = []; fuori = []; fa = (x) => { if (x.url.endsWith('/key')) return conto(); annulla(); return esito === 200 ? normale(x) : stato(esito); };
      const r = await chiedi(q), t = JSON.stringify([p, q, esito, ordine]); expect(r.status, t).toBe(401); expect(fuori.filter((x) => x.dopo), t).toEqual([]); expect(esterne(), t).toBeLessThanOrEqual(10);
    }
  });
  it('annullata prima di prenotare la ricerca', async () => { m.prima = (n) => { if (n.startsWith('prenota_ricerca')) annulla(); }; expect((await chiedi(CERCA)).status).toBe(401); expect(fuori.filter((x) => !x.url.endsWith('/key'))).toEqual([]); });
  it('annullata mentre si controlla il conto di OpenRouter: la domanda non parte', async () => { permessi = ['openrouter']; fa = (x) => { if (x.url.endsWith('/key')) { annulla(); return conto(); } return dice(BUONA); }; expect((await chiedi(D)).status).toBe(401); expect(fuori.filter((x) => x.corpo.messages)).toEqual([]); });
});

/** Aspetta come fa l'app: richiama finché il database non conferma. Restituisce quanto è durata. */
const finoAllaConferma = () => { let t = 0; for (;;) { const a = annulla(); if (!a) return t; t += a; m.passa(a * 1_000); if (t > 60) throw new Error('mai confermata'); } };

describe('API40D-1: fra il sì del database e l’invio', () => {
  for (const stream of [false, true]) for (const [passo, q, p] of [['prenota_modello_chiave', D, ['groq']], ['prenota_ricerca_chiave', CERCA, ['groq', 'web']], ['prenota_ricerca_chiave', CERCA, ['cloudflare', 'web']]] as const) {
    it(`${passo} (${p[0]}), sse=${stream}: annullata prima che arrivi la risposta, non si conferma finché l’invio può partire`, async () => {
      permessi = [...p]; const attese: number[] = []; let una = true; m.dopo = (n) => { if (n === passo && una) { una = false; attese.push(annulla()); } };
      const r = await chiedi(q, stream); expect(attese[0]).toBeGreaterThan(0); expect(r.status).toBe(401); expect(await r.text()).not.toContain('cortesi');
      // Un solo invio, quello già autorizzato, prima della conferma. Chiusa la domanda, la conferma è immediata.
      expect(fuori).toHaveLength(1); expect(fuori[0].fuori).toBe(false); expect(annulla()).toBe(0);
    });
    it(`${passo} (${p[0]}), sse=${stream}: il sì arriva in ritardo, dopo la conferma: non parte nulla`, async () => {
      permessi = [...p]; m.dopo = (n) => { if (n === passo && !m.chiesta) finoAllaConferma(); };
      const r = await chiedi(q, stream); expect(m.confermata).toBe(true); expect(r.status).toBe(401); expect(fuori).toEqual([]); expect(esterne()).toBeLessThanOrEqual(10);
    });
  }
  it('la conferma arriva al massimo dopo la durata del turno, anche se il server muore a metà', async () => {
    m.dopo = (n) => { if (n === 'prenota_modello_chiave') throw new Error('server caduto'); }; const vera = m.rpc.bind(m); m.rpc = (n, a) => n === 'chiudi_api' ? stato(500) : vera(n, a);
    await chiedi(D); expect(annulla()).toBeGreaterThan(25); expect(finoAllaConferma()).toBeLessThanOrEqual(DURATA + MARGINE);
  });
  it('un’AI lenta: il turno scade, l’invio si interrompe e solo dopo arriva la conferma', async () => {
    // Turni di un decimo di secondo, con il tempo vero: `fetch` riceve un segnale che scatta davvero.
    const { v, turno } = await Turno.chiedi(async () => 'x', (x) => x, 0.1); expect(v).toBe('x'); let interrotto = false;
    vi.stubGlobal('fetch', (_: string, i: RequestInit) => new Promise((_, no) => i.signal!.addEventListener('abort', () => { interrotto = true; no(new Error('fermo')); })));
    await expect(turno!.fetch('http://x', { signal: AbortSignal.timeout(5_000) })).rejects.toThrow('fermo'); expect(interrotto).toBe(true);
    await expect(turno!.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto);
  });
  it('un sì vale per un solo invio', async () => {
    let n = 0; vi.stubGlobal('fetch', async () => { n++; return new Response('ok'); }); const { turno } = await Turno.chiedi(async () => 'x', (x) => x);
    await turno!.fetch('http://x'); await expect(turno!.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto); expect(n).toBe(1);
    // Un no, un errore o una risposta persa tolgono anche il sì di prima.
    await turno!.rinnova(async () => true, Boolean); await turno!.rinnova(async () => false, Boolean); await expect(turno!.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto);
    await turno!.rinnova(async () => true, Boolean); await turno!.rinnova(async () => { throw new Error('rete'); }, Boolean).catch(() => {}); await expect(turno!.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto); expect(n).toBe(1);
  });
  it('gli orologi di server e database possono essere sfasati di ore', async () => {
    for (const h of [-13, -1, 1, 13]) { azzeraFreno(); m = new Mondo(m.impronta); m.sfasato = h * 3_600_000; m.dopo = (n) => { if (n === 'prenota_modello_chiave' && !m.chiesta) finoAllaConferma(); }; fuori = []; expect((await chiedi(D)).status).toBe(401); expect(fuori.filter((x) => x.corpo.messages)).toEqual([]); }
  });
});

describe('API40D-2: fra il sì del database e la consegna', () => {
  for (const stream of [false, true]) {
    it(`sse=${stream}: annullata dopo la chiusura, la conferma aspetta che la consegna non possa più avvenire`, async () => {
      let attesa = -1; m.dopo = (n) => { if (n === 'chiudi_api') attesa = annulla(); }; const r = await chiedi(D, stream); expect(attesa).toBeGreaterThan(0);
      // Consegnata prima della conferma: è già trasmessa. Dopo la conferma non si può più leggere.
      expect(m.confermata).toBe(false); expect(await r.text()).toContain('cortesi');
    });
    it(`sse=${stream}: il sì arriva dopo la conferma: niente risposta`, async () => {
      m.dopo = (n) => { if (n === 'chiudi_api') finoAllaConferma(); }; const r = await chiedi(D, stream); expect(m.confermata).toBe(true); expect(r.status).toBe(503); expect(await r.text()).not.toContain('cortesi');
    });
    it(`sse=${stream}: la risposta è pronta ma nessuno la preleva: dopo la conferma il testo non esce`, async () => {
      const r = await chiedi(D, stream); expect(r.status).toBe(200); expect(finoAllaConferma()).toBeLessThanOrEqual(CONSEGNA + MARGINE); const t = await r.text().catch((e) => `errore ${e.constructor.name}`); expect(t).not.toContain('cortesi'); expect(t).toContain('errore');
    });
  }
  it('chiudere due volte non consegna e non restituisce due volte', async () => {
    await chiedi(D); const [id] = [...m.db.turni.keys()]; m.db.rigaUso('u', m.db.oggi()).secondi = 100; const c = { p_turno: id, p_dura: 10, p_pause: {} };
    expect(m.db.chiudi_api({ ...c, p_consegna: true })).toBe(false); expect(m.db.chiudi_api({ ...c, p_consegna: false })).toBe(false); expect(ora()).toBe(100);
  });
  it('le API dell’app dicono quanto manca e confermano solo a zero', async () => {
    vi.stubEnv('PROPRIETARIO_EMAIL', 'io@x.it'); const finto = globalThis.fetch; vi.stubGlobal('fetch', (u: string, i: RequestInit) => u.endsWith('/auth/v1/user') ? Promise.resolve(Response.json({ id: 'u', email: 'io@x.it', email_confirmed_at: 'x' })) : finto(u, i));
    const id = 'a'.repeat(36), via = async () => (await ANNULLA(new Request('http://app/api/chiavi', { method: 'DELETE', body: JSON.stringify({ id }), headers: { authorization: 'Bearer t' } }))).json(); m.k.id = id;
    await chiedi(D); const uno = await via(); expect(uno.attesa).toBeGreaterThan(0); expect(uno.chiavi).toMatchObject([{ id, attesa: uno.attesa }]); expect((await chiedi(D)).status).toBe(401);
    m.passa(uno.attesa * 1_000); expect(await via()).toMatchObject({ attesa: 0, chiavi: [] }); expect(await via()).toMatchObject({ attesa: 0 });
  });
  it('una risposta vuota o strana del database non vale come conferma', async () => {
    vi.stubEnv('PROPRIETARIO_EMAIL', 'io@x.it'); let detto: any = null, via = 0; vi.stubGlobal('fetch', async (u: string) => u.endsWith('/auth/v1/user') ? Response.json({ id: 'u', email: 'io@x.it', email_confirmed_at: 'x' }) : u.includes('/admin/users/') ? (via++, Response.json({})) : u.endsWith('annulla_chiave') ? (detto === 'vuota' ? new Response(null, { status: 204 }) : Response.json(detto)) : Response.json({ chiavi: [], oggi: 0 }));
    for (const x of [null, 'vuota', '0', false, {}, -1]) { detto = x; const h = { headers: { authorization: 'Bearer t' }, method: 'DELETE' }; expect((await ANNULLA(new Request('http://app/', { ...h, body: JSON.stringify({ id: 'a'.repeat(36) }) }))).status, String(x)).toBe(503); expect((await ELIMINA(new Request('http://app/', h))).status, String(x)).not.toBe(200); }
    expect(via).toBe(0);
  });
  it('eliminare l’account aspetta la stessa conferma', async () => {
    vi.stubEnv('PROPRIETARIO_EMAIL', 'io@x.it'); const finto = globalThis.fetch; let via = 0, manca = false; vi.stubGlobal('fetch', (u: string, i: RequestInit) => u.endsWith('/auth/v1/user') ? Promise.resolve(Response.json({ id: 'u', email: 'io@x.it', email_confirmed_at: 'x' })) : u.includes('/admin/users/') ? (via++, Promise.resolve(Response.json({}))) : manca ? Promise.resolve(stato(404)) : finto(u, i));
    const elimina = () => ELIMINA(new Request('http://app/api/account', { method: 'DELETE', headers: { authorization: 'Bearer t' } }));
    await chiedi(D); const r = await elimina(); expect(r.status).toBe(409); expect((await r.json()).errore).toContain('secondi'); expect(via).toBe(0); expect((await chiedi(D)).status).toBe(401);
    m.passa(15_000); expect((await elimina()).status).toBe(200); expect(via).toBe(1); manca = true; expect((await elimina()).status).toBe(200); expect(via).toBe(2);
  });
});

describe('API40D-3: il controllo del conto OpenRouter non cade mai fra prenotazione e invio', () => {
  it('il caso di ChatGPT: +599.500 ms, poi +1.000 ms al ritorno della prenotazione', async () => {
    permessi = ['openrouter']; await chiedi(D); m.passa(599_500); azzeraFreno(); ordine = []; fuori = []; m.dopo = (n) => { if (n === 'prenota_modello_chiave') m.passa(1_000); }; let chiavi = 0; fa = (x) => { if (x.url.endsWith('/key')) { chiavi++; expect(ordine).not.toContain('prenota_modello_chiave'); return conto(); } return dice(BUONA); };
    expect((await chiedi(D)).status).toBe(200); expect(chiavi).toBe(1); expect(ordine).toEqual(['apri_chiave', 'inizia_api', 'openrouter', 'prenota_modello_chiave', 'openrouter', 'chiudi_api']);
  });
  it('per ogni istante della validità: mai un /key dopo una prenotazione, mai un’inferenza senza controllo valido', async () => {
    permessi = ['openrouter'];
    for (const passati of [0, 1_000, 470_000, 479_999, 480_001, 599_000, 599_999, 600_000, 900_000]) for (const ritardo of [0, 1_000, 29_000]) for (const gratis of [true, false]) {
      azzeraFreno(); azzeraControlli(); m = new Mondo(m.impronta); fa = normale; await chiedi(D); m.passa(passati); ordine = []; fuori = []; m.dopo = (n) => { if (n === 'prenota_modello_chiave') m.passa(ritardo); }; let visto = passati < 600_000 ? Date.now() - passati : -Infinity;
      fa = (x) => { if (x.url.endsWith('/key')) { if (gratis) visto = Date.now(); return Response.json({ data: { is_free_tier: gratis } }); } expect(Date.now() - visto).toBeLessThan(600_000); return dice(BUONA); };
      await chiedi(D); const t = JSON.stringify([passati, ritardo, gratis, ordine]), k = fuori.findIndex((x) => x.url.endsWith('/key')); expect(k, t).toBeLessThanOrEqual(0); if (k === 0) expect(ordine.indexOf('openrouter'), t).toBe(2); if (k === 0 && !gratis) expect(fuori, t).toHaveLength(1);
    }
  });
  it('se il controllo scade comunque a metà domanda non si spedisce e non si controlla lì', async () => {
    permessi = ['openrouter']; await chiedi(D); m.passa(400_000); azzeraFreno(); ordine = []; fuori = []; const spia = Date.now; Date.now = () => spia() + (ordine.includes('prenota_modello_chiave') ? 300_000 : 0);
    try { expect((await chiedi(D)).status).toBe(503); expect(fuori).toEqual([]); } finally { Date.now = spia; }
  });
});

describe('API40D-5: i secondi tornano alla prenotazione', () => {
  const aMezzanotte = (prima: number) => { const o = new Date(m.db.ora()).toLocaleTimeString('en-GB', { timeZone: 'Europe/Rome' }).split(':').map(Number); m.sfasato += 86_400_000 - (o[0] * 3_600 + o[1] * 60 + o[2] + prima) * 1_000; };
  for (const altri of [0, 100]) it(`chiusa dopo mezzanotte, ${altri ? 'con' : 'senza'} consumi nel giorno nuovo`, async () => {
    aMezzanotte(5); const ieri = m.db.oggi(); let n = 0; permessi = ['groq']; fa = () => { if (!n++) { m.passa(10_000); expect(m.db.oggi()).not.toBe(ieri); if (altri) m.db.prenota_uso({ p_utente: 'u', p_secondi: altri }); } return stato(500); };
    expect((await chiedi(D)).status).toBe(503); expect(m.db.rigaUso('u', ieri).secondi).toBe(0); expect(m.db.rigaUso('u', m.db.oggi())?.secondi ?? 0).toBe(altri);
  });
  it('nella chat e nella voce: di giorno la funzione di sempre, a cavallo quella con il giorno, nel dubbio nessun conto toccato', async () => {
    const o = new Date(Date.now()).toLocaleTimeString('en-GB', { timeZone: 'Europe/Rome' }).split(':').map(Number), manca = 86_400_000 - (o[0] * 3_600 + o[1] * 60 + o[2]) * 1_000; m.passa(manca + 12 * 3_600_000);
    vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { const nome = u.split('/').at(-1)!; db.push({ nome, corpo: JSON.parse(String(i.body)) }); return Response.json(nome === 'prenota_uso' ? 'ok' : null); });
    const g = await prenotaUso('u', 30); expect(g).toBe(giornoRoma()); await correggiUso('u', -30, {}, g); expect(db.at(-1)).toMatchObject({ nome: 'correggi_uso', corpo: { p_delta: -30 } });
    m.passa(12 * 3_600_000 - 10_000); const sera = await prenotaUso('u', 30); expect(sera).toBe(g); m.passa(20_000); await correggiUso('u', -30, { x: 1 }, sera); expect(db.at(-1)).toEqual({ nome: 'restituisci_uso', corpo: { p_utente: 'u', p_delta: -30, p_pause: { x: 1 }, p_giorno: g } });
    m.passa(86_400_000 - 10_500); const dubbio = await prenotaUso('u', 30); expect(dubbio).toBeNull(); await correggiUso('u', -30, { x: 1 }, dubbio); expect(db.at(-1)).toMatchObject({ nome: 'restituisci_uso', corpo: { p_delta: 0, p_pause: { x: 1 } } });
  });
});

it('tremila storie a caso: ritardi, risposte perse, orologi sfasati, mezzanotte e revoche in ogni punto', async () => {
  let s = Number(process.env.SEME ?? 20261228); const dado = (n: number) => { s = (Math.imul(s, 1_103_515_245) + 12_345) >>> 0; return Math.floor((s / 4_294_967_296) * n); }; const uno = <T,>(l: readonly T[]) => l[dado(l.length)];
  const DOMANDE = [D, CERCA, 'Quanto fa 12 per 12?', 'Amanita phalloides è velenosa?', 'Cerca sul web gli studi su Boletus edulis', 'Cerca sul web cosa dicono su Instagram del burro', 'Cerca sul web com’era il sito repubblica.it nel 2005', `Riassumi: ${'parola '.repeat(1_600)}`]; const guai: string[] = []; let massimo = 0, revocate = 0, confermate = 0, buone = 0, dopoIlSi = 0, mezzanotti = 0;
  for (let i = 0; i < 3_000; i++) {
    azzeraFreno(); m = new Mondo(m.impronta); if (dado(2)) azzeraControlli(); else m.passa(dado(700_000)); conWeb = dado(4) > 0; permessi = ['groq', 'cloudflare', 'openrouter', 'web', 'gemini'].filter(() => dado(4) > 0); ricordi = dado(2) ? [{ id: 1, tipo: 'fatto', testo: 'Ha un cane di nome Zorvex' }] : null; ordine = []; db = []; fuori = [];
    m.sfasato = (dado(24) - 12) * 3_600_000; if (!dado(4)) { const o = new Date(m.db.ora()).toLocaleTimeString('en-GB', { timeZone: 'Europe/Rome' }).split(':').map(Number); m.sfasato += 86_400_000 - (o[0] * 3_600 + o[1] * 60 + o[2] + dado(30)) * 1_000; }
    const nasce = m.db.oggi(), domani = new Date(Date.parse(nasce) + 86_400_000).toISOString().slice(0, 10), conDomani = dado(2); m.db.uso.set(`u|${nasce}`, { secondi: 50, richieste: 1, ricerche: 0, minuto: -1, delMinuto: 0 }); if (conDomani) m.db.uso.set(`u|${domani}`, { secondi: 70, richieste: 1, ricerche: 0, minuto: -1, delMinuto: 0 });
    // Il momento della revoca: un punto qualunque fra tutti i passi, prima o dopo la transazione, o durante un'AI.
    const quando = dado(3) ? 1 + dado(16) : 0; let punto = 0, chiusaMale = false; const tocca = (n: string) => { if (++punto === quando) { annulla(); if (n === 'dopo') dopoIlSi++; if (!dado(3)) finoAllaConferma(); } }; const lento = () => { if (!dado(6)) m.passa(dado(20_000)); };
    m.prima = (n) => { tocca('prima'); lento(); if (!dado(30)) { if (n === 'chiudi_api') chiusaMale = true; return stato(500); } }; m.dopo = (n, v) => { tocca('dopo'); lento(); if (n === 'chiudi_api' && v === true) chiusaMale = true; /* conto già chiuso come consegnato: se il sì arriva tardi i secondi restano spesi */ if (!dado(30)) { if (n === 'chiudi_api') chiusaMale = true; return stato(500); } };
    fa = (x) => { tocca('fuori'); lento(); if (x.url.endsWith('/key')) return uno([conto, conto, () => stato(500)])(); return uno([() => normale(x), () => normale(x), () => dice(MONCA), () => dice(''), () => dice('<<<WEB x'), () => stato(500), () => stato(429), () => stato(401), () => stato(402), () => stato(404), () => Response.json({ choices: [{ message: { content: BUONA } }], usage: { cost: 1 } }), () => { throw new Error('rete'); }])(); };
    const r = await chiedi(uno(DOMANDE), Boolean(dado(2))); m.prima = () => null; m.dopo = () => null; if (!dado(5)) m.passa(dado(15_000)); const gia = m.chiesta && m.confermata, testo = await r.text().catch(() => ''), uscita = r.status === 200 && testo.length > 0;
    massimo = Math.max(massimo, esterne()); if (m.chiesta) revocate++; if (gia) confermate++; if (uscita) buone++; if (m.db.oggi() !== nasce) mezzanotti++;
    // Consegnata o chiusa male: i secondi restano a questa domanda. In ogni altro caso i conti dei due giorni sono quelli di prima.
    const sec = [nasce, domani].map((g) => m.db.rigaUso('u', g)?.secondi ?? 0), base = [50, conDomani ? 70 : 0], di = sec[0] - base[0] + sec[1] - base[1], conto1 = r.status === 200 ? di === 30 : chiusaMale ? di === 30 || di === 0 : di === 0 && sec[0] === base[0];
    if (esterne() > 10 || fuori.some((x) => x.fuori) || fuori.filter((x) => x.dopo).length > 1 || (gia && uscita) || !conto1 || fuori.some((x) => /googleapis|sambanova/.test(x.chi)) || (ordine.filter((x) => x === 'chiudi_api').length !== 1 && ordine.includes('inizia_api'))) guai.push(`${i} stato ${r.status} richieste ${esterne()} confermata ${gia} secondi ${sec} ${JSON.stringify(fuori.map((x) => [x.chi, x.dopo, x.fuori]))} ${ordine.join(' ')}`);
  }
  if (process.env.SEME) process.stderr.write(`\nseme ${process.env.SEME}: massimo ${massimo}, revocate ${revocate}, dopo il sì ${dopoIlSi}, confermate prima di leggere ${confermate}, consegnate ${buone}, a cavallo di mezzanotte ${mezzanotti}\n`);
  expect(guai.slice(0, 5), `${guai.length} su 3000, massimo ${massimo}`).toEqual([]); expect(revocate).toBeGreaterThan(300); expect(buone).toBeGreaterThan(300); expect(dopoIlSi).toBeGreaterThan(200); expect(confermate).toBeGreaterThan(200); expect(mezzanotti).toBeGreaterThan(50);
}, 90_000);
