// @vitest-environment node
/** Rilievi API40C-1…3 e API40D-1…5, API40E-1…4 (terza, quarta e quinta revisione di ChatGPT). Il contatore conta ogni richiesta esterna della rotta, database compreso. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Mondo, orologi, osservaUscite } from './aiuti/mondo-api';
import { PERMESSI } from '@/lib/consenso';
import { POST as CHIEDI } from '@/app/api/v1/chat/completions+api';
import { DELETE as ELIMINA } from '@/app/api/account+api';
import { DELETE as ANNULLA } from '@/app/api/chiavi+api';
import { eliminaUtente } from '@/server/contesto';
import { azzeraControlli, contoGratuito, contoRecente } from '@/server/costi';
import { Turno, TurnoScaduto, azzeraFerme, ferma } from '@/server/turno';
import { azzeraFreno, improntaChiave, nuovaChiave, vuoleWeb } from '@/server/esterna';

const V = new Date().toISOString().slice(0, 10), D = 'Scrivimi una frase gentile per un collega', CERCA = 'Cerca sul web il prezzo del burro';
type Uscita = { url: string; chi: string; corpo: any; /** Annullamento chiesto prima di questo invio. */ dopo: boolean; /** E già confermato: non deve succedere mai. */ fuori: boolean };
let uscite: { testo: string; fuori: boolean; dopo: boolean }[] = [], FETCH: typeof fetch;
let m: Mondo, chiave: string, conWeb: boolean, permessi: string[], ricordi: any, ordine: string[], db: { nome: string; corpo: any }[], fuori: Uscita[], fa: (x: Uscita, init: RequestInit) => Response | Promise<Response>;
const chiE = (u: string) => ['groq', 'cloudflare', 'openrouter', 'googleapis', 'sambanova', 'tavily'].find((x) => u.includes(x)) ?? 'archivio';
const dice = (t: string) => Response.json({ choices: [{ message: { content: t }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } }), stato = (n: number) => Response.json({}, { status: n });
const BUONA = 'Ti consiglio di scrivere poche righe cortesi, con un ringraziamento sincero e un saluto.', MONCA = 'Questa riga si ripete sempre uguale nella risposta.\n'.repeat(8);
const conto = () => Response.json({ data: { is_free_tier: true } }), pagine = () => Response.json({ results: [{ title: 'Pagina', url: 'https://esempio.it/pagina', content: 'Testo della pagina trovata sul web.' }] });
const normale = (x: Uscita) => x.url.endsWith('/key') ? conto() : x.chi === 'tavily' ? pagine() : x.chi === 'archivio' ? stato(500) : dice(BUONA);
const esterne = () => ordine.length;
/**
 * Ogni domanda al server ha il suo conto, il suo ordine e il suo mondo. Una fine può partire quando chi ha chiesto ha già letto l'errore e la prova è passata
 * alla domanda dopo: va messa sul conto di chi l'ha aperta, riconosciuta dal turno. Prima finiva su quello della domanda nuova (seme 863291, decima revisione).
 */
type Domanda = { ordine: string[]; m: Mondo }; const inCorso = new AsyncLocalStorage<Domanda>(), diTurno = new Map<string, Domanda>(); let tutte: Domanda[] = [];
/** Una domanda è fatta quando nessuna sua richiesta può più partire: tutte le sue fini sono arrivate. */
const sua = (a: any): Domanda | undefined => { const d = inCorso.getStore() ?? diTurno.get(a?.p_turno); if (d && a?.p_turno && !diTurno.has(a.p_turno)) diTurno.set(a.p_turno, d); return a?.p_turno ? diTurno.get(a.p_turno) ?? d : d; };

beforeEach(async () => {
  azzeraFerme(); vi.spyOn(console, 'info').mockImplementation(() => {}); azzeraFreno(); azzeraControlli(); chiave = nuovaChiave(); m = new Mondo(await improntaChiave(chiave)); conWeb = true; permessi = [...PERMESSI]; ricordi = null; ordine = []; db = []; fuori = []; fa = normale; vi.restoreAllMocks(); orologi(() => m);
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(Math, 'random').mockReturnValue(0.99);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), OPENROUTER_APIKEY: 'o', SAMBANOVA_KEY: 'n', TAVILY_KEY: 't', DESTINATARI_RISERVATI: '', RILETTURA_RISERVATA: '', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'openrouter', 'gemini', 'sambanova', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  tutte = []; diTurno.clear(); uscite = []; vi.unstubAllGlobals(); osservaUscite((testo) => uscite.push({ testo, fuori: m.confermata, dopo: m.chiesta }));
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const a = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    if (url.startsWith('http://db')) {
      const nome = url.split('/').at(-1)!, d = sua(a); if (d && d.m !== m) { d.ordine.push(nome); return d.m.rpc(nome, a); } (d?.ordine ?? ordine).push(nome); db.push({ nome, corpo: a });
      m.web = conWeb; m.ricordi = ricordi; m.permessi = permessi; return m.rpc(nome, a);
    }
    (inCorso.getStore()?.ordine ?? ordine).push(chiE(url)); const x = { url, chi: chiE(url), corpo: a, dopo: m.chiesta, fuori: m.confermata }; fuori.push(x); return fa(x, init);
  }); FETCH = globalThis.fetch;
});
const chiedi = (testo: string, stream = false) => { const d: Domanda = { ordine, m }; tutte.push(d); return inCorso.run(d, () => CHIEDI(new Request('http://app/api/v1/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: testo }], stream }), headers: { authorization: `Bearer ${chiave}`, 'x-real-ip': '203.0.113.7' } }))); };
const ricerche = () => db.filter((x) => x.nome.startsWith('prenota_ricerca')).length + fuori.filter((x) => x.chi === 'tavily' || x.chi === 'archivio' || x.corpo.tools).length;
it('una fine che parte quando è già cominciata la domanda dopo resta sul conto di chi l’ha aperta', async () => {
  const primo = m; let no = 1; m.prima = (n) => (n === 'fine_turno' && no-- > 0 ? stato(500) : null); const uno = ordine, r = await chiedi(D); m.passa(11_000); const letta = r.text().catch(() => ''); await letta;
  const fini = () => uno.filter((x) => x === 'fine_turno').length, gia = fini(); m = new Mondo(m.impronta); ordine = []; azzeraFreno(); await (await chiedi(D)).text(); await new Promise((si) => setTimeout(si, 20));
  expect(gia).toBe(1); expect(fini()).toBe(2); expect(ordine.filter((x) => x === 'fine_turno')).toHaveLength(1); expect(ordine[0]).toBe('apri_chiave'); expect([...primo.db.turni.values()].every((t: any) => t.finito)).toBe(true); expect(Math.max(uno.length, ordine.length)).toBeLessThanOrEqual(10);
});
const annulla = () => m.annulla(), ora = () => m.db.rigaUso('00000000-0000-4000-8000-0000000000aa', m.db.oggi())?.secondi ?? 0;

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

const SI = ['prenota_modello_chiave', 'prenota_ricerca_chiave', 'chiudi_api'] as const, chiediPer = (passo: string) => passo === 'prenota_ricerca_chiave' ? CERCA : D;
const finiti = () => [...m.db.turni.values()].every((t: any) => t.finito);

describe('API40D-1 e 2, API40E-3: la conferma arriva solo quando il server ha finito', () => {
  for (const stream of [false, true]) for (const passo of SI) {
    it(`${passo}, sse=${stream}: annullata fra il sì e la risposta. In attesa finché può uscire qualcosa, qualunque ora segnino gli orologi`, async () => {
      permessi = passo === 'prenota_ricerca_chiave' ? ['groq', 'web'] : ['groq']; const visti: string[] = [];
      // Il database corre avanti di minuti e di giorni, torna indietro; il server resta fermo; poi il contrario.
      m.dopo = (n) => { if (n !== passo || visti.length) return; visti.push(annulla()); for (const s of [40, 33 * 60, 86_400 * 3, -86_400 * 9]) { m.sfasato += s * 1_000; visti.push(annulla()); } m.passa(3_600_000); visti.push(annulla()); m.passa(-3_600_000); };
      const r = await chiedi(chiediPer(passo), stream), t = await r.text(); expect(visti).not.toContain('confermata'); expect(visti).toHaveLength(6);
      expect(fuori.filter((x) => x.dopo)).toHaveLength(passo === 'chiudi_api' ? 0 : 1); expect([...fuori, ...uscite].some((x) => x.fuori)).toBe(false); expect(t.includes('cortesi')).toBe(passo === 'chiudi_api');
      // Finita davvero, la conferma è immediata.
      expect(annulla()).toBe('confermata');
    });
    it(`${passo}, sse=${stream}: server sospeso fra il controllo e l'uscita`, async () => {
      permessi = passo === 'prenota_ricerca_chiave' ? ['groq', 'web'] : ['groq']; const visti: string[] = [], sospeso = () => { m.sfasato += 3_600_000; visti.push(annulla()); };
      // Il processo si ferma dopo il controllo e prima di spedire o consegnare: per il database passa un'ora.
      if (passo === 'chiudi_api') { const vera = TextEncoder.prototype.encode; let una = true; vi.spyOn(TextEncoder.prototype, 'encode').mockImplementation(function (this: TextEncoder, x?: string) { if (una && x?.includes('cortesi') && ordine.at(-1) === 'chiudi_api') { una = false; sospeso(); } return vera.call(this, x); }); }
      else { const vera = AbortSignal.timeout; vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => { if (ordine.at(-1) === passo && !visti.length) sospeso(); return vera.call(AbortSignal, ms); }); }
      await (await chiedi(chiediPer(passo), stream)).text(); expect(visti).toEqual(['muta']); expect([...fuori, ...uscite].some((x) => x.fuori)).toBe(false); expect(annulla()).toBe('confermata');
    });
  }
  it('un server che muore a metà non conferma mai: prima in attesa, poi muta, dopo giorni ancora muta', async () => {
    const vera = m.rpc.bind(m); m.rpc = (n, a) => /chiudi_api|fine_turno/.test(n) ? stato(500) : vera(n, a); await (await chiedi(D)).text(); expect(annulla()).toBe('attesa');
    m.sfasato += 599_000; expect(annulla()).toBe('attesa'); m.sfasato += 5_000; expect(annulla()).toBe('muta'); m.sfasato += 86_400_000 * 5; expect(annulla()).toBe('muta'); expect(m.db.elenca_chiavi({ p_utente: '00000000-0000-4000-8000-0000000000aa' }).chiavi).toMatchObject([{ stato: 'muta' }]);
    // Se torna, può solo dire di aver finito.
    m.rpc = vera; const [id] = [...m.db.turni.keys()]; expect(m.db.prenota_modello_chiave({ p_turno: id, p_candidati: [], p_pause: {} })).toBe('annullata'); m.db.fine_turno({ p_turno: id }); expect(annulla()).toBe('confermata');
  });
  it('ogni risposta persa del database: il turno si chiude lo stesso', async () => {
    for (const perso of ['apri_chiave', 'prenota_modello_chiave', 'chiudi_api']) for (const quando of ['prima', 'dopo'] as const) {
      azzeraFreno(); m = new Mondo(m.impronta); m[quando] = (n: string) => n === perso ? stato(500) : null; ordine = []; uscite = []; const r = await chiedi(D), t = JSON.stringify([perso, quando, ordine]); await r.text().catch(() => ''); expect(r.status, t).toBe(503); expect(finiti(), t).toBe(true); expect(ora(), t).toBe(0); expect(uscite, t).toEqual([]); expect(esterne(), t).toBeLessThanOrEqual(10); expect(annulla(), t).toBe('confermata');
    }
  });
  it('un sì vale per un solo invio, e il sì dopo ferma l’invio di prima', async () => {
    let n = 0; const segnali: AbortSignal[] = []; vi.stubGlobal('fetch', async (_: string, i: RequestInit) => { n++; segnali.push(i.signal!); return new Response('ok'); }); const t = new Turno();
    await expect(t.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto); await t.chiedi(async () => true, Boolean); await t.fetch('http://x'); await expect(t.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto); expect(n).toBe(1);
    expect(segnali[0].aborted).toBe(false); await t.chiedi(async () => false, Boolean); expect(segnali[0].aborted).toBe(true); await expect(t.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto);
    await t.chiedi(async () => true, Boolean); await t.chiedi(async () => { throw new Error('rete'); }, Boolean).catch(() => {}); await expect(t.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto); await t.chiedi(async () => true, Boolean); t.butta(); await expect(t.fetch('http://x')).rejects.toBeInstanceOf(TurnoScaduto); expect(n).toBe(1);
  });
  it('un’AI lenta si interrompe con il tempo vero', async () => {
    let interrotto = false; vi.stubGlobal('fetch', (_: string, i: RequestInit) => new Promise((_, no) => i.signal!.addEventListener('abort', () => { interrotto = true; no(new Error('fermo')); }))); const t = new Turno(); await t.chiedi(async () => true, Boolean, 0.1); await expect(t.fetch('http://x', { signal: AbortSignal.timeout(5_000) })).rejects.toThrow('fermo'); expect(interrotto).toBe(true);
  });
  for (const stream of [false, true]) {
    it(`sse=${stream}: nessuno preleva la risposta: finché può uscire si aspetta; chi se ne va la fa buttare`, async () => {
      const r = await chiedi(D, stream); expect(r.status).toBe(200); expect(annulla()).toBe('attesa'); expect(uscite).toEqual([]); await r.body!.cancel(); expect(annulla()).toBe('confermata'); expect(uscite).toEqual([]);
    });
    it(`sse=${stream}: prelevata troppo tardi: non esce e il turno finisce`, async () => { const r = await chiedi(D, stream); m.passa(11_000); await expect(r.text()).rejects.toThrow(); expect(uscite).toEqual([]); expect(finiti()).toBe(true); });
    it(`sse=${stream}: il testo esce prima che il server dica di aver finito`, async () => { let alla = -1; m.prima = (n) => { if (n === 'fine_turno') alla = uscite.length; }; expect(await (await chiedi(D, stream)).text()).toContain('cortesi'); expect(alla).toBe(1); expect(ordine.at(-1)).toBe('fine_turno'); });
  }
  it('nessuno preleva mai: dopo dieci secondi veri si butta da sola', async () => { await chiedi(D); expect(finiti()).toBe(false); await new Promise((r) => setTimeout(r, 10_300)); expect(finiti()).toBe(true); expect(uscite).toEqual([]); }, 15_000);
  it('chiudere o finire due volte non consegna e non restituisce due volte', async () => {
    await (await chiedi(D)).text(); const [id] = [...m.db.turni.keys()]; m.db.rigaUso('00000000-0000-4000-8000-0000000000aa', m.db.oggi()).secondi = 100; for (const si of [true, false]) { expect(m.db.chiudi_api({ p_turno: id, p_pause: {}, p_consegna: si })).toBe(false); m.db.fine_turno({ p_turno: id }); } expect(ora()).toBe(100);
  });
});

const conAuth = (auth: () => Response | Promise<Response>) => { vi.stubEnv('PROPRIETARIO_EMAIL', 'io@x.it'); const finto = globalThis.fetch; let via = 0; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => u.endsWith('/auth/v1/user') ? Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: 'x' }) : u.includes('/admin/users/') ? (via++, auth()) : finto(u, i)); return () => via; };
const bearer = { headers: { authorization: 'Bearer t' }, method: 'DELETE' }, elimina = () => ELIMINA(new Request('http://app/api/account', bearer)), via = async (id: string) => (await ANNULLA(new Request('http://app/api/chiavi', { ...bearer, body: JSON.stringify({ id }) })));
const crea = () => m.db.crea_chiave({ p_utente: '00000000-0000-4000-8000-0000000000aa', p_nome: 'n', p_impronta: 'f'.repeat(64), p_coda: 'abcd', p_ricordi: false, p_web: true });

describe('API40E-1: eliminazione dell’account', () => {
  for (const stream of [false, true]) it(`sse=${stream}: durante DELETE non nascono chiavi e non partono domande`, async () => {
    let creata = '', r!: Response; const volte = conAuth(async () => { creata = crea(); r = await chiedi(D, stream); m.db.cascata('00000000-0000-4000-8000-0000000000aa'); return Response.json({}); });
    expect((await elimina()).status).toBe(200); expect(volte()).toBe(1); expect(creata).toBe('eliminazione'); expect(r.status).toBe(401); expect(fuori).toEqual([]); expect(uscite).toEqual([]);
  });
  it('una domanda in corso la ferma, e intanto non resta nessun impedimento', async () => {
    const volte = conAuth(() => { m.db.cascata('00000000-0000-4000-8000-0000000000aa'); return Response.json({}); }), r = await chiedi(D); expect((await elimina()).status).toBe(409); expect(volte()).toBe(0); expect(m.db.eliminazioni.size).toBe(0); expect((await chiedi(D)).status).toBe(401);
    await r.text(); expect((await elimina()).status).toBe(200); expect(volte()).toBe(1);
  });
  it('rifiuto certo di Auth: si libera. Errore, silenzio o 404: l’impedimento resta e si può ripetere', async () => {
    for (const [n, libera] of [[401, true], [403, true], [422, true], [429, true], [404, false], [408, false], [500, false], [504, false], [0, false]] as const) { m = new Mondo(m.impronta); conAuth(() => { if (!n) throw new Error('rete'); return stato(n); }); expect((await elimina()).status, String(n)).toBe(502); expect(crea(), String(n)).toBe(libera ? 'ok' : 'eliminazione'); expect(m.db.chiavi.filter((k: any) => k.impronta === m.impronta && k.annullata === null)).toEqual([]); }
  });
  it('due tentativi insieme: il rifiuto dell’uno non toglie l’impedimento dell’altro', async () => {
    let n = 0, dentro = ''; conAuth(async () => { if (n++) return stato(403); expect((await elimina()).status).toBe(502); dentro = crea(); m.db.cascata('00000000-0000-4000-8000-0000000000aa'); return Response.json({}); }); expect((await elimina()).status).toBe(200); expect(dentro).toBe('eliminazione');
  });
  it('risposta vuota, strana, 404 o funzione che manca: non è una conferma e Auth non si chiama', async () => {
    for (const x of [null, 'vuota', 0, '0', false, {}, '', 'CONFERMATA', 404, 500]) { const volte = conAuth(() => Response.json({})), f = globalThis.fetch; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => /prepara_eliminazione|annulla_chiave/.test(u) ? typeof x === 'number' && x > 0 ? Response.json({ code: 'PGRST202' }, { status: x }) : x === 'vuota' ? new Response(null, { status: 204 }) : Response.json(x) : f(u, i)); expect((await elimina()).status, String(x)).toBe(503); expect((await via('11111111-1111-4111-8111-111111111111')).status, String(x)).toBe(503); expect(volte(), String(x)).toBe(0); }
  });
  it('le API dell’app dicono «confermata» solo quando lo è', async () => {
    conAuth(() => stato(500)); const id = '11111111-1111-4111-8111-111111111111'; m.k.id = id; const r = await chiedi(D), uno = await (await via(id)).json(); expect(uno).toMatchObject({ stato: 'attesa', chiavi: [{ id, stato: 'attesa' }] }); expect((await chiedi(D)).status).toBe(401); await r.text(); expect(await (await via(id)).json()).toMatchObject({ stato: 'confermata', chiavi: [] }); expect(await (await via(id)).json()).toMatchObject({ stato: 'confermata' });
  });
});

describe('API40E-2: un sì superato non si riusa', () => {
  const env = { OPENROUTER_APIKEY: 'o' }, SI1 = async () => conto(), NO1 = async () => Response.json({ data: { is_free_tier: false } });
  const brutte: [string, () => Promise<Response>][] = [['no', NO1], ['500', async () => stato(500)], ['rete', async () => { throw new Error('x'); }], ['vuota', async () => Response.json(null)], ['non JSON', async () => new Response('<html>')], ['stringa', async () => Response.json({ data: { is_free_tier: 'true' } })], ['senza campo', async () => Response.json({ data: {} })]];
  const chiama = (f: () => Promise<Response>, margine = 0) => contoGratuito('openrouter', env, f as any, margine);
  for (const [nome, brutta] of brutte) it(`dopo «${nome}» il sì di prima non vale più, nemmeno per la chat`, async () => { expect(await chiama(SI1)).toBe(true); m.passa(500_000); expect(await chiama(brutta, 120_000)).toBe(false); expect(contoRecente(env)).toBe(false); let n = 0; expect(await chiama(async () => { n++; return NO1(); })).toBe(false); expect(n).toBe(1); });
  it('esiti fuori ordine, in tutti gli ordini: un sì vale solo se nessun esito diverso è arrivato mentre era in viaggio', async () => {
    for (const [, brutta] of brutte.slice(0, 3)) for (const primo of ['si', 'no']) for (const arriva of ['si', 'no']) {
      azzeraControlli(); const code: Record<string, () => void> = {}, lancia = (k: string, f: () => Promise<Response>) => chiama(() => new Promise((si, no) => { code[k] = () => { f().then(si, no); }; }) as any);
      const p: Record<string, Promise<boolean>> = {}; for (const k of [primo, primo === 'si' ? 'no' : 'si']) p[k] = lancia(k, k === 'si' ? SI1 : brutta); code[arriva](); await p[arriva]; const altro = arriva === 'si' ? 'no' : 'si'; code[altro](); await p[altro]; expect(contoRecente(env), `${primo} ${arriva}`).toBe(false); if (arriva === 'no') expect(await p.si).toBe(false);
    }
  });
  it('la validità parte da quando si chiede, non da quando arriva la risposta; un’altra chiave non la eredita', async () => { await chiama(async () => { m.passa(4_000); return conto(); }); m.passa(596_001); expect(contoRecente(env)).toBe(false); azzeraControlli(); await chiama(SI1); expect(contoRecente({ OPENROUTER_APIKEY: 'altra' })).toBe(false); m.passa(-1_000); expect(contoRecente(env)).toBe(false); });
  it('conto a pagamento: la pausa arriva nel database per le altre copie; un errore no. Un costo in una risposta toglie il sì', async () => {
    for (const [brutta, ferma] of [[NO1, true], [async () => stato(500), false]] as const) { azzeraFreno(); azzeraControlli(); m = new Mondo(m.impronta); fa = (x) => x.url.endsWith('/key') ? brutta() : dice(BUONA); await (await chiedi(D)).text(); expect((m.db.modelli.get('fornitore:openrouter')?.pausa ?? 0) > m.db.ora()).toBe(ferma); expect(fuori.some((x) => x.chi === 'openrouter' && x.corpo.messages)).toBe(false); }
    azzeraFreno(); azzeraControlli(); permessi = ['openrouter']; vi.stubEnv('OPENROUTER_APIKEY', 'o'); m = new Mondo(m.impronta); fa = (x) => x.url.endsWith('/key') ? conto() : Response.json({ choices: [{ message: { content: BUONA } }], usage: { cost: 1 } }); await (await chiedi(D)).text(); expect(contoRecente(env)).toBe(false);
  });
  it('un no arrivato fra la prenotazione e l’invio ferma l’invio', async () => { permessi = ['openrouter']; await chiama(SI1); m.dopo = (n) => { if (n === 'prenota_modello_chiave') return void 0; }; const f = globalThis.fetch; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { const r = await f(u, i); if (u.endsWith('prenota_modello_chiave')) { m.passa(1); await chiama(NO1, 1e9); } return r; }); expect((await chiedi(D)).status).toBe(503); expect(fuori).toEqual([]); });
});

describe('API40D-3: il controllo del conto OpenRouter non cade mai fra prenotazione e invio', () => {
  it('il caso di ChatGPT: +599.500 ms, poi +1.000 ms al ritorno della prenotazione', async () => {
    permessi = ['openrouter']; await (await chiedi(D)).text(); m.passa(599_500); azzeraFreno(); ordine = []; fuori = []; m.dopo = (n) => { if (n === 'prenota_modello_chiave') m.passa(1_000); }; let chiavi = 0; fa = (x) => { if (x.url.endsWith('/key')) { chiavi++; expect(ordine).not.toContain('prenota_modello_chiave'); return conto(); } return dice(BUONA); };
    const r = await chiedi(D); expect(r.status).toBe(200); await r.text(); expect(chiavi).toBe(1); expect(ordine).toEqual(['apri_chiave', 'openrouter', 'prenota_modello_chiave', 'openrouter', 'chiudi_api', 'fine_turno']);
  });
  it('per ogni istante della validità: mai un /key dopo una prenotazione, mai un’inferenza senza controllo valido', async () => {
    permessi = ['openrouter'];
    for (const passati of [0, 1_000, 470_000, 479_999, 480_001, 599_000, 599_999, 600_000, 900_000]) for (const ritardo of [0, 1_000, 29_000]) for (const gratis of [true, false]) {
      azzeraFreno(); azzeraControlli(); m = new Mondo(m.impronta); fa = normale; await (await chiedi(D)).text(); m.passa(passati); ordine = []; fuori = []; m.dopo = (n) => { if (n === 'prenota_modello_chiave') m.passa(ritardo); }; let visto = passati < 600_000 ? Date.now() - passati - 100 : -Infinity;
      fa = (x) => { if (x.url.endsWith('/key')) { visto = gratis ? Date.now() : -Infinity; return Response.json({ data: { is_free_tier: gratis } }); } expect(Date.now() - visto).toBeLessThan(600_100); return dice(BUONA); };
      await (await chiedi(D)).text().catch(() => ''); const t = JSON.stringify([passati, ritardo, gratis, ordine]), k = fuori.findIndex((x) => x.url.endsWith('/key')); expect(k, t).toBeLessThanOrEqual(0); if (k === 0) expect(ordine.indexOf('openrouter'), t).toBe(1); if (k === 0 && !gratis) expect(fuori, t).toHaveLength(1);
    }
  });
  it('se il controllo scade comunque a metà domanda non si spedisce e non si controlla lì', async () => {
    permessi = ['openrouter']; await (await chiedi(D)).text(); m.passa(400_000); azzeraFreno(); ordine = []; fuori = []; const spia = Date.now; Date.now = () => spia() + (ordine.includes('prenota_modello_chiave') ? 300_000 : 0);
    try { expect((await chiedi(D)).status).toBe(503); expect(fuori).toEqual([]); } finally { Date.now = spia; }
  });
});

const secondiDiRoma = (t: number) => { const o = new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Europe/Rome' }).split(':').map(Number); return o[0] * 3_600 + o[1] * 60 + o[2]; };
describe('API40D-5: i secondi tornano alla prenotazione', () => {
  for (const altri of [0, 100]) it(`chiusa dopo mezzanotte, ${altri ? 'con' : 'senza'} consumi nel giorno nuovo`, async () => {
    m.sfasato += 86_400_000 - (secondiDiRoma(m.db.ora()) + 5) * 1_000; const ieri = m.db.oggi(); let n = 0; permessi = ['groq']; fa = () => { if (!n++) { m.passa(10_000); expect(m.db.oggi()).not.toBe(ieri); if (altri) m.db.prenota_uso({ p_utente: '00000000-0000-4000-8000-0000000000aa', p_secondi: altri }); } return stato(500); };
    expect((await chiedi(D)).status).toBe(503); expect(m.db.rigaUso('00000000-0000-4000-8000-0000000000aa', ieri).secondi).toBe(0); expect(m.db.rigaUso('00000000-0000-4000-8000-0000000000aa', m.db.oggi())?.secondi ?? 0).toBe(altri);
  });
  for (const durata of [3, 15, 200]) for (const dubbio of [false, true]) it(`voce di ${durata} secondi che finisce dopo mezzanotte${dubbio ? ', giorno incerto' : ''}`, async () => {
    const { POST: TRASCRIVI } = await import('@/app/api/trascrivi+api'); m.passa(86_400_000 - (secondiDiRoma(Date.now()) + (dubbio ? 1 : 20)) * 1_000 + (dubbio ? 0 : 0)); const ieri = m.db.oggi(), domani = new Date(Date.parse(ieri) + 86_400_000).toISOString().slice(0, 10); m.db.uso.set(`00000000-0000-4000-8000-0000000000aa|${domani}`, { secondi: 70, richieste: 1, ricerche: 0, minuto: -1, delMinuto: 0 }); permessi = [...PERMESSI];
    vi.stubGlobal('fetch', async (u: string, i: RequestInit = {}) => { if (u.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: 'x' }); if (u.includes('/audio/')) { m.passa(60_000); return Response.json({ text: 'Buongiorno a tutti quanti', duration: durata, segments: [] }, { headers: { 'x-ratelimit-limit-requests': '100' } }); } const nome = u.split('/').at(-1)!, a = JSON.parse(String(i.body)); if (nome === 'leggi_consenso') return Response.json(m.db.permessi.get('00000000-0000-4000-8000-0000000000aa')); if (nome === 'prenota_modello') return Response.json(m.db.prenota_modello(a)); const c = m.db.chiama(nome, a); return Response.json(c.corpo, { status: c.stato }); });
    m.permessi = permessi; const r = await TRASCRIVI(new Request('http://app/api/trascrivi', { method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'audio/webm' }, body: new Uint8Array(2_000) })); expect(r.status).toBe(200); await r.text();
    // Il giorno lo sa il database: anche a mezzanotte in punto torna quello della prenotazione.
    const [a, b] = [ieri, domani].map((g) => m.db.rigaUso('00000000-0000-4000-8000-0000000000aa', g).secondi); expect([a, b]).toEqual([durata, 70]);
  });
});

it('tremila storie a caso: ritardi, risposte perse, orologi che saltano, mezzanotte e revoche in ogni punto', async () => {
  let s = Number(process.env.SEME ?? 20261228); const dado = (n: number) => { s = (Math.imul(s, 1_103_515_245) + 12_345) >>> 0; return Math.floor((s / 4_294_967_296) * n); }; const uno = <T,>(l: readonly T[]) => l[dado(l.length)];
  const DOMANDE = [D, CERCA, 'Quanto fa 12 per 12?', 'Amanita phalloides è velenosa?', 'Cerca sul web gli studi su Boletus edulis', 'Cerca sul web cosa dicono su Instagram del burro', 'Cerca sul web com’era il sito repubblica.it nel 2005', `Riassumi: ${'parola '.repeat(1_600)}`]; const guai: string[] = []; let massimo = 0, revocate = 0, confermate = 0, buone = 0, dopoIlSi = 0, giorni = 0, salti = 0, ritardate = 0, inViaggio = 0;
  for (let i = 0; i < 3_000; i++) {
    azzeraFreno(); azzeraFerme(); m = new Mondo(m.impronta); if (dado(2)) azzeraControlli(); else m.passa(dado(700_000)); conWeb = dado(4) > 0; permessi = ['groq', 'cloudflare', 'openrouter', 'web', 'gemini'].filter(() => dado(4) > 0); ricordi = dado(2) ? [{ id: 1, tipo: 'fatto', testo: 'Ha un cane di nome Zorvex' }] : null; ordine = []; db = []; fuori = []; uscite = [];
    m.sfasato = (dado(24) - 12) * 3_600_000; if (!dado(4)) m.sfasato += 86_400_000 - (secondiDiRoma(m.db.ora()) + dado(30)) * 1_000;
    const giorno = (n: number) => new Date(Date.parse(m.db.oggi()) + n * 86_400_000).toISOString().slice(0, 10), base = new Map<string, number>(); for (const [n, x] of [[-1, 40], [0, 50], [1, 70]]) if (n === 0 || dado(2)) { base.set(`00000000-0000-4000-8000-0000000000aa|${giorno(n)}`, x); m.db.uso.set(`00000000-0000-4000-8000-0000000000aa|${giorno(n)}`, { secondi: x, richieste: 1, ricerche: 0, minuto: -1, delMinuto: 0 }); } const nasce = m.db.oggi();
    const quando = dado(3) ? 1 + dado(18) : 0, arrivo = quando && !dado(3) ? Math.max(1, quando - dado(6)) : 0; let fermata = false, dopoArrivo = 0, tarda: any = null, concesso: { chiesta: boolean } | null = null; const nuovi: string[] = []; let punto = 0, confermato: string[] = [], si = false, uscitaPersa = false; const guarda = (n: string) => { if (++punto === arrivo && m.k) { ferma(m.k.id); fermata = true; inViaggio++; } if (punto === quando) { annulla(); if (n === 'dopo') dopoIlSi++; } if (m.chiesta && dado(2)) confermato.push(annulla()); };
    // I due orologi si muovono ognuno per conto suo: il database può saltare di ore in avanti o indietro in qualunque punto.
    const lento = () => { if (!dado(6)) m.passa(dado(20_000)); if (!dado(8)) { m.sfasato += (dado(3) - 1) * dado(7_200_000); salti++; } };
    m.prima = (n, a) => { guarda('prima'); lento(); if (n === 'apri_chiave' && !dado(25)) { tarda = a; ritardate++; return stato(500); } if (!dado(30)) { if (n === 'fine_turno') uscitaPersa = true; return stato(500); } }; m.dopo = (n, v) => { if (SI.includes(n as any)) concesso = v && v !== 'annullata' && !v.annullata ? { chiesta: m.chiesta } : null; if (n === 'chiudi_api' && v === true) si = true; guarda('dopo'); lento(); if (!dado(30)) return stato(500); };
    // Ogni uscita si conta insieme alle altre e si confronta con il momento in cui era stata autorizzata.
    const esce = (cosa: string) => { if (fermata) dopoArrivo++; if (concesso?.chiesta) nuovi.push(cosa); };
    vi.unstubAllGlobals(); vi.stubGlobal('fetch', FETCH); osservaUscite((testo) => { esce('consegna'); uscite.push({ testo, fuori: m.confermata, dopo: m.chiesta }); });
    fa = (x) => { if (!x.url.endsWith('/key')) esce('invio'); guarda('fuori'); lento(); if (x.url.endsWith('/key')) return uno([conto, conto, () => stato(500), () => Response.json({ data: { is_free_tier: false } })])(); return uno([() => normale(x), () => normale(x), () => dice(MONCA), () => dice(''), () => dice('<<<WEB x'), () => stato(500), () => stato(429), () => stato(401), () => stato(402), () => stato(404), () => Response.json({ choices: [{ message: { content: BUONA } }], usage: { cost: 1 } }), () => { throw new Error('rete'); }])(); };
    const r = await chiedi(uno(DOMANDE), Boolean(dado(2))); if (!dado(4)) m.passa(dado(15_000)); if (!dado(5)) guarda('lettura'); if (dado(6)) await r.text().catch(() => ''); else await r.body?.cancel();
    // Chi chiede ha già il suo errore, ma il server può star ripetendo la fine: si aspetta che non ci sia più nulla in corso, così il conto è completo.
    await new Promise((si) => setImmediate(si));
    m.prima = () => null; m.dopo = () => null; if (tarda) { const e = m.db.chiama('apri_chiave', tarda).corpo; if (e?.utente && !uscitaPersa) nuovi.push('apertura arrivata tardi e accettata'); } const t: any = [...m.db.turni.values()][0], testo = uscite.length > 0;
    massimo = Math.max(massimo, esterne()); if (m.chiesta) revocate++; if (confermato.includes('confermata')) confermate++; if (testo) buone++; if (m.db.oggi() !== nasce) giorni++;
    // Ogni secondo associato a questa domanda: 30 se la risposta era pronta per chi l'ha chiesta, o se nessuna fine è mai arrivata al database. Nessun altro giorno cambia.
    const speso = t && (r.status === 200 || !t.finito && (si || !t.chiuso)) ? 30 : 0, conti = [...m.db.uso].filter(([k, v]: any) => v.secondi !== (base.get(k) ?? 0) + (t && k === `00000000-0000-4000-8000-0000000000aa|${t.giorno}` ? speso : 0));
    const male = [esterne() > 10 && 'più di dieci', [...fuori, ...uscite].some((x) => x.fuori) && 'uscita dopo la conferma', [...fuori, ...uscite].filter((x) => x.dopo).length > 1 && 'più di una uscita dopo la richiesta', nuovi.length && `non autorizzata prima: ${nuovi}`, dopoArrivo > 1 && 'più di una uscita dopo l’arrivo al server', conti.length && `conti ${JSON.stringify(conti)}`, uscite.length > 1 && 'due consegne', testo && !si && 'consegna senza sì', t && !t.finito && !uscitaPersa && 'turno rimasto aperto', fuori.some((x) => /googleapis|sambanova/.test(x.chi)) && 'fornitore vietato', m.chiesta && t?.finito && annulla() !== 'confermata' && 'conferma mancata', ordine.filter((x) => x === 'chiudi_api' || x === 'fine_turno').length > 3 && 'troppe chiusure'].filter(Boolean);
    if (male.length) guai.push(`${i} ${male} stato ${r.status} ${ordine.join(' ')}`);
  }
  if (process.env.SEME) process.stderr.write(`\nseme ${process.env.SEME}: massimo ${massimo}, revocate ${revocate}, dopo il sì ${dopoIlSi}, confermate durante la domanda ${confermate}, consegnate ${buone}, salti d’orologio ${salti}, giorno cambiato ${giorni}, annullamenti in viaggio ${inViaggio}, aperture arrivate tardi ${ritardate}\n`);
  // Rifatto alla fine, domanda per domanda: comprende anche ciò che fosse partito dopo.
  expect(tutte).toHaveLength(3_000); expect(Math.max(...tutte.map((d) => d.ordine.length))).toBeLessThanOrEqual(10); expect(tutte.every((d) => d.ordine.filter((x) => x === 'apri_chiave').length === 1)).toBe(true);
  expect(guai.slice(0, 5), `${guai.length} su 3000, massimo ${massimo}`).toEqual([]); expect(revocate).toBeGreaterThan(300); expect(buone).toBeGreaterThan(300); expect(dopoIlSi).toBeGreaterThan(100); expect(confermate).toBeGreaterThan(100); expect(giorni).toBeGreaterThan(50); expect(ritardate).toBeGreaterThan(50); expect(inViaggio).toBeGreaterThan(200);
}, 90_000);
