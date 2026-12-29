// @vitest-environment node
/** API40F-1…5 (sesta revisione di ChatGPT), con le rotte vere. API40F-6 riguarda le prove stesse: `due-sessioni` ed `esterna-limiti`. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Mondo, orologi, osservaUscite } from './aiuti/mondo-api';
import { CONFERMATA, IN_VIAGGIO, testoStato } from '@/lib/chiavi-testi';
import { PERMESSI } from '@/lib/consenso';
import { DELETE as ELIMINA } from '@/app/api/account+api';
import { POST as CHAT } from '@/app/api/chat+api';
import { DELETE as ANNULLA, GET as ELENCA } from '@/app/api/chiavi+api';
import { POST as IMMAGINE } from '@/app/api/immagine+api';
import { POST as TRASCRIVI } from '@/app/api/trascrivi+api';
import { POST as CHIEDI } from '@/app/api/v1/chat/completions+api';
import { azzeraControlli, circuito, contoGratuito, contoRecente } from '@/server/costi';
import { azzeraFreno, improntaChiave, nuovaChiave } from '@/server/esterna';
import { azzeraFerme } from '@/server/turno';

const V = new Date().toISOString().slice(0, 10), ID = '11111111-1111-4111-8111-111111111111', BUONA = 'Ti consiglio di scrivere poche righe cortesi, con un ringraziamento sincero e un saluto.', D = 'Scrivimi una frase gentile per un collega';
let m: Mondo, chiave: string, uscite: string[], ordine: string[], tieni: (n: string) => Promise<void> | void, conto: () => Response, senza0011: boolean;
beforeEach(async () => {
  azzeraFreno(); azzeraControlli(); azzeraFerme(); chiave = nuovaChiave(); m = new Mondo(await improntaChiave(chiave)); m.k.id = ID; uscite = []; ordine = []; tieni = () => {}; senza0011 = false; conto = () => Response.json({ data: { is_free_tier: true } });
  vi.restoreAllMocks(); orologi(() => m); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'info').mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), OPENROUTER_APIKEY: '', PROPRIETARIO_EMAIL: 'io@x.it', DESTINATARI_RISERVATI: '', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'openrouter'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  vi.unstubAllGlobals(); osservaUscite((t) => uscite.push(t));
  vi.stubGlobal('fetch', async (u: string, i: RequestInit = {}) => {
    if (u.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: 'x' });
    if (u.includes('/admin/users/')) { ordine.push('AUTH'); m.db.cascata('00000000-0000-4000-8000-0000000000aa'); return Response.json({}); }
    if (u.includes('/rest/v1/ricordi')) return Response.json([]);
    if (u.startsWith('http://db')) {
      const n = u.split('/').at(-1)!, a = JSON.parse(String(i.body)); await tieni(n); ordine.push(n); m.permessi = [...PERMESSI];
      if (senza0011 && ('p_turno' in a || /turno|eliminazione/.test(n))) return Response.json({ code: 'PGRST202' }, { status: 404 });
      if (n === 'leggi_consenso') return Response.json(m.db.permessi.get('00000000-0000-4000-8000-0000000000aa')); return m.rpc(n, a);
    }
    if (u.endsWith('/key')) { ordine.push('/key'); return conto(); }
    ordine.push(u.includes('openrouter') ? 'openrouter' : 'AI');
    if (u.includes('/run/')) return Response.json({ result: { image: 'iVBORw0KGgo'.padEnd(1_200, 'A') }, success: true });
    if (u.includes('/audio/')) return Response.json({ text: 'Buongiorno a tutti quanti', duration: 40, segments: [] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
    return Response.json({ choices: [{ message: { content: BUONA }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  });
});
const h = { authorization: 'Bearer t' }, req = (corpo: object) => new Request('http://app/', { method: 'POST', headers: h, body: JSON.stringify(corpo) });
const chiedi = (stream = false) => CHIEDI(new Request('http://app/', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: D }], stream }), headers: { authorization: `Bearer ${chiave}`, 'x-real-ip': 'h' } }));
const elimina = async () => { const r = await ELIMINA(new Request('http://app/', { method: 'DELETE', headers: h })); return [r.status, (await r.json()).codice ?? 'ok']; }, annulla = async () => (await ANNULLA(new Request('http://app/', { method: 'DELETE', headers: h, body: JSON.stringify({ id: ID }) }))).json(), elenca = async () => (await ELENCA(new Request('http://app/', { headers: h }))).json();
const VIE: Record<string, () => Promise<Response>> = {
  programma: () => chiedi(), 'programma a pezzi': () => chiedi(true), chat: () => CHAT(req({ messaggi: [{ ruolo: 'user', testo: D }], memoria: false, web: false, riservata: false })), immagine: () => IMMAGINE(req({ descrizione: 'un gatto sul tetto', forma: 'quadrata', seme: 1 })),
  dettatura: () => TRASCRIVI(new Request('http://app/api/trascrivi', { method: 'POST', headers: { ...h, 'content-type': 'audio/webm' }, body: new Uint8Array(2_000) })),
};
const speso = () => m.db.rigaUso('00000000-0000-4000-8000-0000000000aa', m.db.oggi())?.secondi ?? 0;

describe('API40F-1: la parola «annullata» solo quando è confermato', () => {
  it('nessuno stato non confermato la contiene', () => { for (const t of [testoStato('attesa'), testoStato('muta'), IN_VIAGGIO]) expect(t).not.toMatch(/annullata/i); expect(CONFERMATA).toMatch(/annullata/); expect(testoStato('muta')).toContain('non confermato'); });
  it('una revoca muta resta nell’elenco dopo giorni, si può verificare di nuovo e si chiude solo con la fine vera', async () => {
    const r = await chiedi(); expect((await annulla()).stato).toBe('attesa'); m.sfasato += 660_000; expect((await annulla()).stato).toBe('muta'); m.sfasato += 86_400_000 * 40; expect((await elenca()).chiavi).toMatchObject([{ id: ID, stato: 'muta' }]);
    await r.text(); expect((await annulla())).toMatchObject({ stato: 'confermata', chiavi: [] });
  });
  it('fine non registrata: il server la ripete quando si guardano le chiavi', async () => {
    m.prima = (n) => n === 'fine_turno' ? Response.json({}, { status: 500 }) : null; await (await chiedi()).text(); expect(ordine.filter((x) => x === 'fine_turno')).toHaveLength(2); expect(m.annulla()).toBe('attesa');
    m.prima = () => null; expect((await elenca()).chiavi).toEqual([]); expect(m.annulla()).toBe('confermata');
  });
});

describe('API40F-2: non si elimina finché una risposta può ancora uscire', () => {
  for (const [nome, via] of Object.entries(VIE)) it(`${nome}: con il corpo non letto non parte nulla verso Auth, nemmeno se il database corre avanti`, async () => {
    const r = await via(); expect(r.status).toBe(200); expect(await elimina()).toEqual([409, 'attesa']); for (const s of [660_000, 86_400_000 * 30]) { m.sfasato += s; expect(await elimina()).toEqual([409, 'muta']); }
    expect(ordine).not.toContain('AUTH'); expect(m.db.eliminazioni.size).toBe(0); expect(uscite).toEqual([]); expect((await r.text()).length).toBeGreaterThan(20); expect(uscite).toHaveLength(1);
    expect(await elimina()).toEqual([200, 'ok']); expect(uscite).toHaveLength(1);
  });
  for (const [nome, via] of Object.entries(VIE)) it(`${nome}: via libera già dato, non comincia più nulla`, async () => {
    let durante!: Response; const f = globalThis.fetch; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { if (u.includes('/admin/users/')) { durante = await via(); } return f(u, i); }); const prima = ordine.length;
    expect(await elimina()).toEqual([200, 'ok']); expect([401, 409]).toContain(durante.status); expect(ordine.slice(prima)).not.toContain('AI'); expect(uscite).toEqual([]);
  });
  it('dopo un silenzio rifiutato l’account continua a funzionare', async () => { const r = await VIE.chat(); m.sfasato += 660_000; expect(await elimina()).toEqual([409, 'muta']); await r.text(); expect((await VIE.chat()).status).toBe(200); });
  it('chi se ne va prima di leggere: la risposta si butta, il turno finisce, i secondi restano contati', async () => { const r = await VIE.chat(); await r.body!.cancel(); expect(uscite).toEqual([]); expect(m.db.stato('00000000-0000-4000-8000-0000000000aa', null)).toBe('confermata'); expect(speso()).toBe(30); });
  // Cambiata con API40I-7: prima chiedeva che chat, voce e immagini funzionassero lo stesso, senza turno.
  it('senza la migrazione 0011 chat, voce e immagini restano ferme, e l’account non si elimina', async () => {
    senza0011 = true; for (const n of ['chat', 'immagine', 'dettatura']) { ordine = []; const r = await VIE[n](); expect(r.status, n).toBe(503); await r.text(); expect(ordine, n).not.toContain('AI'); expect(uscite, n).toEqual([]); expect(ordine.length + 1, n).toBeLessThanOrEqual(10); } expect(await elimina()).toEqual([503, 'contatori']); expect(ordine).not.toContain('AUTH');
  });
});

describe('API40F-3: una domanda nata dopo la richiesta', () => {
  const ferma = () => { let libera!: () => void, qui!: () => void; const b = new Promise<void>((r) => { libera = r; }), arrivata = new Promise<void>((r) => { qui = r; }); tieni = (n) => { if (n === 'annulla_chiave') { qui(); return b; } }; return { libera, arrivata }; };
  for (const s of [false, true]) it(`sse=${s}: la richiesta è al server, il database non la sa ancora: la domanda nuova non comincia e non costa`, async () => {
    const x = ferma(), d = annulla(); await x.arrivata; const r = await chiedi(s); expect(r.status).toBe(401); expect(ordine).not.toContain('AI'); expect(ordine, 'nemmeno una prenotazione').not.toContain('prenota_modello_chiave'); expect(speso()).toBe(0); x.libera(); expect((await d).stato).toBe('confermata'); expect(uscite).toEqual([]);
  });
  it('una domanda già in corso non riceve altri sì: conclude al massimo l’invio che aveva', async () => {
    const x = ferma(); let d!: Promise<any>; const f = globalThis.fetch; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { if (!u.startsWith('http://db') && !u.includes('/auth/') && !d) { d = annulla(); await x.arrivata; } return f(u, i); });
    const r = await chiedi(); expect(r.status).toBe(401); expect(ordine.filter((y) => y === 'AI')).toHaveLength(1); expect(uscite).toEqual([]); expect(speso()).toBe(0); x.libera(); expect((await d).stato).toBe('confermata');
  });
  it('registrazione non riuscita: questo server resta fermo e l’app non dice «annullata»; ripetendo si conclude', async () => {
    m.prima = (n) => n === 'annulla_chiave' ? Response.json({}, { status: 500 }) : null; expect((await annulla()).stato).toBeUndefined(); expect((await chiedi()).status).toBe(401); m.prima = () => null; expect((await annulla()).stato).toBe('confermata');
  });
  it('IL CONFINE accettato da Gian il 28/12/2026: un’altra copia del server, con i suoi moduli, accetta fino alla registrazione e mai dopo', async () => {
    const x = ferma(), d = annulla(); await x.arrivata; vi.resetModules(); const altra = (await import('@/app/api/v1/chat/completions+api')).POST;
    const da = () => altra(new Request('http://app/', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: D }] }), headers: { authorization: `Bearer ${chiave}`, 'x-real-ip': 'h' } }));
    const r = await da(); expect(r.status).toBe(200); expect((await chiedi()).status).toBe(401); x.libera(); expect((await d).stato).toBe('attesa');
    // Registrata: da qui nemmeno l'altra copia, anche se la risposta di prima non è ancora uscita. «Annullata» solo dopo.
    ordine = []; expect((await da()).status).toBe(401); expect(ordine).not.toContain('AI'); await r.text(); expect((await annulla()).stato).toBe('confermata'); expect(uscite).toHaveLength(1);
  });
});

describe('API40G-1: prima si registra l’annullamento, poi si recupera il resto', () => {
  const indietro = async () => { m.prima = (n) => n === 'fine_turno' ? Response.json({}, { status: 500 }) : null; await (await chiedi()).text(); m.prima = () => null; uscite = []; ordine = []; };
  const barriera = (nome: string) => { let libera!: () => void, qui!: () => void, una = true; const b = new Promise<void>((r) => { libera = r; }), arrivata = new Promise<void>((r) => { qui = r; }); tieni = (n) => { if (n === nome && una) { una = false; qui(); return b; } }; return { libera, arrivata }; };
  for (const passo of ['annulla_chiave', 'fine_turno', 'elenca_chiavi']) for (const s of [false, true]) it(`ferma su ${passo}, sse=${s}: una domanda nuova non entra mai`, async () => {
    await indietro(); const x = barriera(passo), d = annulla(); await x.arrivata; const r = await chiedi(s); expect(r.status).toBe(401); expect(ordine).not.toContain('AI'); x.libera();
    // Il recupero avviene nella stessa richiesta: la conferma arriva subito.
    expect(await d).toMatchObject({ stato: 'confermata', chiavi: [] }); expect(uscite).toEqual([]); if (passo !== 'annulla_chiave') /* lì il primo è della domanda appena rifiutata */ expect(ordine.indexOf('annulla_chiave')).toBeLessThan(ordine.indexOf('fine_turno')); expect(ordine.length).toBeLessThanOrEqual(9);
  });
  for (const passo of ['prepara_eliminazione', 'fine_turno']) it(`eliminazione ferma su ${passo}: un programma non entra`, async () => { await indietro(); const x = barriera(passo), d = elimina(); await x.arrivata; expect((await chiedi()).status).toBe(401); x.libera(); expect(await d).toEqual([200, 'ok']); expect(uscite).toEqual([]); });
});

describe('API40G-3: una risposta vuota o strana non è un no', () => {
  const STRANE: [string, () => Response][] = [['204', () => new Response(null, { status: 204 })], ['corpo vuoto', () => new Response('')], ['stringa', () => Response.json('true')], ['numero', () => Response.json(1)], ['oggetto', () => Response.json({})], ['elenco', () => Response.json([])], ['testo rotto', () => new Response('<html>')]];
  // Dove null non è una risposta prevista vale come le altre.
  const PASSI: Record<string, { via: string[]; con: [string, () => Response][] }> = { chiudi_api: { via: ['programma', 'programma a pezzi'], con: [...STRANE, ['null', () => Response.json(null)]] }, apri_chiave: { via: ['programma'], con: STRANE }, prenota_modello_chiave: { via: ['programma'], con: STRANE }, inizia_chat: { via: ['chat'], con: [...STRANE, ['null', () => Response.json(null)]] }, prenota_uso: { via: ['dettatura', 'immagine'], con: [...STRANE, ['null', () => Response.json(null)]] } };
  for (const [passo, { via, con }] of Object.entries(PASSI)) for (const nome of via) it(`${nome}, ${passo}: eseguito dal database, risposta illeggibile. Nessun turno aperto, nessun secondo, nessuna uscita`, async () => {
    for (const [come, f] of con) { azzeraFreno(); ordine = []; m.dopo = (n) => n === passo ? f() : null; const r = await VIE[nome](); await r.text(); m.dopo = () => null; expect(r.status, come).toBe(503); expect(uscite, come).toEqual([]); expect(speso(), come).toBe(0); expect(ordine.length + 1, come).toBeLessThanOrEqual(10); m.sfasato += 660_000; expect(m.db.stato('00000000-0000-4000-8000-0000000000aa', null), come).toBe('confermata'); }
    expect(await elimina()).toEqual([200, 'ok']);
  });
  it('un falso e un null detti dal database restano un no, senza richieste in più', async () => {
    m.prima = (n) => { if (n === 'chiudi_api') m.annulla(); }; expect((await chiedi()).status).toBe(401); expect(ordine).not.toContain('fine_turno'); expect(m.annulla()).toBe('confermata'); m.prima = () => null; ordine = []; expect((await chiedi()).status).toBe(401); expect(ordine).toEqual(['apri_chiave']);
  });
  it('un elenco illeggibile non fa credere che le chiavi siano sparite', async () => { for (const [, f] of STRANE) { m.dopo = (n) => n === 'elenca_chiavi' ? f() : null; expect((await elenca()).codice).toBe('contatori'); } });
});

describe('API40F-4: rinuncia prima dell’apertura', () => {
  it('l’apertura che arriva dopo la rinuncia non apre e non addebita, per i programmi e per l’app', () => {
    for (const f of [(T: string) => m.db.chiama('apri_chiave', { p_turno: T, p_impronta: m.impronta, p_massimo: 60, p_secondi: 30, p_argomento: 'cultura' }).corpo.esito, (T: string) => m.db.chiama('prenota_uso', { p_utente: '00000000-0000-4000-8000-0000000000aa', p_secondi: 30, p_turno: T }).corpo, (T: string) => m.db.chiama('inizia_chat', { p_utente: '00000000-0000-4000-8000-0000000000aa', p_secondi: 30, p_argomento: 'cultura', p_esiti: [], p_testo: null, p_turno: T }).corpo.esito]) { const T = crypto.randomUUID(); m.db.chiama('fine_turno', { p_turno: T }); expect(f(T)).toBe('rinunciato'); }
    expect(speso()).toBe(0); expect(m.db.turni.size).toBe(0); expect(m.annulla()).toBe('confermata');
  });
  for (const nome of Object.keys(VIE)) it(`${nome}: l’apertura è ancora in viaggio quando il server smette di aspettare`, async () => {
    let tarda!: () => any; const f = globalThis.fetch; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { const n = u.split('/').at(-1)!; if (/^(apri_chiave|inizia_chat|prenota_uso)$/.test(n)) { tarda = () => m.db.chiama(n, JSON.parse(String(i.body))); throw new DOMException('tempo', 'TimeoutError'); } return f(u, i); });
    expect((await VIE[nome]()).status).toBe(503); tarda(); expect(m.db.turni.size).toBe(0); expect(speso()).toBe(0); expect(await elimina()).toEqual([200, 'ok']);
  });
  it('sì alla consegna perso, e risposta pronta troppo tardi: non escono e non si pagano', async () => {
    m.dopo = (n) => n === 'chiudi_api' ? Response.json({}, { status: 500 }) : null; expect((await chiedi()).status).toBe(503); expect(speso()).toBe(0); m.dopo = (n) => { if (n === 'chiudi_api') m.passa(11_000); }; expect((await chiedi()).status).toBe(503); expect(speso()).toBe(0); expect(uscite).toEqual([]);
  });
});

describe('API40F-5: il sì di OpenRouter vale quando si spedisce', () => {
  const env = { OPENROUTER_APIKEY: 'o' }, con = (f: () => Response, margine = 0, ferma?: any) => contoGratuito('openrouter', env, (async () => f()) as any, margine, ferma), SI = () => Response.json({ data: { is_free_tier: true } });
  it('arrivato troppo tardi, con il margine finito o con l’orologio tornato indietro: non vale', async () => {
    for (const [salto, margine, vale] of [[610_000, 0, false], [599_000, 0, true], [500_000, 120_000, false], [-5_000, 0, false], [4_000, 120_000, true]] as const) { azzeraControlli(); expect(await con(() => { m.passa(salto); return SI(); }, margine), String(salto)).toBe(vale); expect(contoRecente(env, margine), String(salto)).toBe(vale); }
  });
  it('l’orologio di sistema torna indietro dopo il sì: decide quello che non salta', async () => {
    expect(await con(SI)).toBe(true); m.passa(700_000); const falsa = Date.now() - 690_000; vi.spyOn(Date, 'now').mockImplementation(() => falsa); expect(contoRecente(env)).toBe(false);
  });
  it('402 dice che c’è un pagamento: si propaga. Un guasto no, ma toglie il sì', async () => {
    for (const [f, si] of [[() => Response.json({}, { status: 402 }), true], [() => Response.json({ data: { is_free_tier: false } }), true], [() => Response.json({}, { status: 500 }), false], [() => { throw new Error('tempo'); }, false]] as const) { azzeraControlli(); await con(SI); m.passa(1); let p: any = null; expect(await con(f as any, 1e9, (x: any) => { p = x; })).toBe(false); expect(contoRecente(env)).toBe(false); expect(p).toEqual(si ? { [circuito('openrouter')]: 600 } : null); }
  });
  for (const nome of ['chat', 'programma']) it(`${nome}: salto durante il controllo, o 402: nessuna domanda parte e la pausa del 402 arriva alle altre copie`, async () => {
    vi.stubEnv('OPENROUTER_APIKEY', 'o'); vi.stubEnv('GROQ_API_KEY', ''); vi.stubEnv('CLOUDFLARE_TOKEN', '');
    conto = () => { m.passa(610_000); return SI(); }; expect((await VIE[nome]()).status).toBe(503); expect(ordine).not.toContain('openrouter');
    azzeraFreno(); azzeraControlli(); conto = () => Response.json({}, { status: 402 }); await VIE[nome](); expect(ordine).not.toContain('openrouter'); expect(m.db.modelli.get('fornitore:openrouter').pausa).toBeGreaterThan(m.db.ora() + 500_000);
    // Un'altra copia con un sì ancora in memoria: la prenotazione salta il fornitore.
    expect(m.db.prenota_modello({ p_candidati: [{ id: 'x', fornitore: 'openrouter', minuto: 9, giorno: 9 }], p_pause: {} })).toBeNull();
  });
});
