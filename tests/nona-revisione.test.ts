// @vitest-environment node
/** API40I-1…8 e API40J-1…4 (nona e decima revisione di ChatGPT): database fedele, servizi finti, codice vero del server e dell'app. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as app from '@/lib/api';
import { eliminaFinche } from '@/lib/eliminazione';
import { PERMESSI, VERSIONE } from '@/lib/consenso';
import { azzeraControlli } from '@/server/costi';
import { MODELLI } from '@/server/modelli';
import { azzeraFreno, improntaChiave, nuovaChiave } from '@/server/esterna';
import { azzeraFerme } from '@/server/turno';
import { Mondo, orologi } from './aiuti/mondo-api';

/** Le richieste esterne di ogni richiesta dell'app, contate a parte anche quando vanno insieme. */
const conto = new AsyncLocalStorage<{ n: number }>();
const sessione = vi.hoisted(() => ({ chi: '', sospesa: null as Promise<void> | null }));
vi.mock('@/lib/supabase', () => ({ supabase: () => ({ auth: { getSession: async () => { await sessione.sospesa; return { data: { session: { access_token: sessione.chi, user: { id: sessione.chi } } } }; } } }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } })); vi.mock('expo/fetch', () => ({ fetch: null }));

const A = '00000000-0000-4000-8000-0000000000aa', B = '00000000-0000-4000-8000-0000000000bb', K = '11111111-1111-4111-8111-111111111111', R = 'gianpaolobol/prova', D = 'Scrivimi una frase gentile per un collega';
const V = new Date().toISOString().slice(0, 10), b64 = (t: string) => Buffer.from(t).toString('base64'), aspetta = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Risposta = Response | void | null; type Passo = (dove: string, i: RequestInit) => Risposta | Promise<Risposta>;
let m: Mondo, chiave: string, ordine: string[], inVolo: number, resti: number[], su: Passo, dopo: Passo, tieni: (n: string) => Promise<void> | void, scheda: any, rami: Set<string>, pr: any[], perdi: () => boolean, daApp: { via: string; metodo: string; chi: string }[], turniDaApp: number[];
const invii = () => ordine.filter((x) => x.startsWith('→')), scritture = () => invii().filter((x) => /^→(POST|PUT)/.test(x)), speso = () => m.db.rigaUso(A, m.db.oggi())?.secondi ?? 0, stato = () => m.db.stato(A, null);
const rotta = async (via: string) => (await import(`@/app/api/${via}+api`)) as any;

beforeEach(async () => {
  // Dopo vi.resetModules la rotta dinamica usa una nuova istanza del contatore.
  (await import('@/server/esterna')).azzeraFreno();
  azzeraFreno(); azzeraControlli(); azzeraFerme(); sessione.chi = A; sessione.sospesa = null; chiave = nuovaChiave(); m = new Mondo(await improntaChiave(chiave)); m.k.id = K; ordine = []; inVolo = 0; resti = []; su = dopo = () => null; tieni = () => {}; rami = new Set(); pr = []; perdi = () => false; daApp = []; turniDaApp = [];
  scheda = { id: 7, private: true, default_branch: 'main', owner: { login: 'gianpaolobol' } };
  vi.restoreAllMocks(); orologi(() => m); for (const x of ['warn', 'info'] as const) vi.spyOn(console, x).mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), OPENROUTER_APIKEY: '', TAVILY_KEY: 't', PROPRIETARIO_EMAIL: 'io@x.it', DESTINATARI_RISERVATI: '', GITHUB_CONNETTORE: 'acceso', GITHUB_TOKEN_REPO: 'gh', GITHUB_REPO_AMMESSI: 'tutte', GITHUB_TOKEN_ABILITA: 'ab', MOTORE_3D: 'acceso', HF_TOKEN_3D: 'hf', HF_SPAZIO_3D: 'io/officina',
    FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'openrouter', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (u: string, i: RequestInit = {}) => {
    const metodo = i.method ?? 'GET';
    if (u.startsWith('/api/')) {
      const chi = String((i.headers as any).authorization).slice(7), via = u.slice(5), mio = { n: 0 }; daApp.push({ via, metodo, chi });
      const funzione = (await rotta(via))[metodo], { r, t } = await conto.run(mio, async () => { const r: Response = await funzione(new Request(`http://app${u}`, { method: metodo, body: i.body as string, headers: { authorization: `Bearer ${chi}` } })); return { r, t: await r.text() }; }); turniDaApp.push(mio.n);
      if (perdi()) throw new TypeError('rete'); return new Response(t, { status: r.status });
    }
    const c = conto.getStore(); if (c) c.n++;
    if (u.endsWith('/auth/v1/user')) return Response.json({ id: A, email: 'io@x.it', email_confirmed_at: 'x' });
    if (u.includes('/admin/users/')) { ordine.push('AUTH'); m.db.cascata(A); return Response.json({}); }
    if (u.includes('/rest/v1/ricordi')) { ordine.push('ricordi'); return archivio?.() ?? Response.json([]); } if (u.includes('/rest/v1/inviti')) return archivio?.() ?? Response.json([]);
    if (u.startsWith('http://db')) {
      const n = u.split('/').at(-1)!, a = JSON.parse(String(i.body)); await tieni(n); ordine.push(n); if (n === 'fine_turno' || (n === 'chiudi_api' && !a.p_consegna)) resti.push(inVolo); m.permessi = [...PERMESSI];
      if (n === 'leggi_consenso') return Response.json({ permessi: [...PERMESSI], versione: VERSIONE });
      if (n === 'prossima_abilita') return Response.json({ id: 'orto', vista: '', voci: 0, restano: 0 });
      if (n === 'prenota_scultura') return Response.json(`nuovo:${crypto.randomUUID()}`);
      if (/^(salva_abilita|trattieni_abilita|segna_scultura|registra_esiti)$/.test(n)) return new Response(null, { status: 204 });
      return m.rpc(n, a);
    }
    const via = new URL(u), p = via.pathname, dove = `→${metodo} ${p}`; ordine.push(dove); inVolo++;
    // Una richiesta finisce quando è finito il suo corpo, non quando arriva la prima riga.
    const chiudi = (r: Response) => { if (!r.body) { inVolo--; return r; } const l = r.body.getReader(); return new Response(new ReadableStream({ async pull(c) { const { done, value } = await l.read().catch((e) => { inVolo--; throw e; }); if (done) { inVolo--; c.close(); } else { await corpoLento(dove); c.enqueue(value); } }, cancel() { inVolo--; } }, { highWaterMark: 0 }), { status: r.status }); };
    try { const x = await su(dove, i); if (x) return chiudi(x); const r = servizi(via, p, metodo, i); return chiudi((await dopo(dove, i)) || r); } catch (e) { inVolo--; throw e; }
  });
});
/** Che cosa rispondono ricordi e inviti, se la prova lo decide. */
let archivio: (() => Response) | null = null; beforeEach(() => { archivio = null; });
let corpoLento: (dove: string) => Promise<void> | void = () => {}; beforeEach(() => { corpoLento = () => {}; });
function servizi(via: URL, p: string, metodo: string, i: RequestInit): Response {
  if (via.hostname === 'api.github.com') {
    if (/^\/repos\/[\w-]+\/[\w-]+$/.test(p)) return Response.json(scheda);
    if (p === '/graphql') return Response.json({ data: { repository: { databaseId: scheda.id, isPrivate: scheda.private, description: scheda.description ?? null, owner: scheda.owner, defaultBranchRef: { target: { oid: String(scheda.id).repeat(40) } } } } });
    if (p.endsWith('/git/refs')) { const { ref } = JSON.parse(String(i.body)); if (rami.has(ref)) return Response.json({ message: 'Reference already exists' }, { status: 422 }); rami.add(ref); return Response.json({}, { status: 201 }); }
    if (metodo === 'POST' && p.endsWith('/pulls')) { const { head } = JSON.parse(String(i.body)), x = { head, number: pr.length + 5, html_url: `https://github.com/${R}/pull/${pr.length + 5}` }; pr.push(x); return Response.json(x, { status: 201 }); }
    if (metodo !== 'GET') return Response.json({}, { status: 201 });
    if (p.includes('/git/ref/heads/')) return rami.has(`refs/heads/${decodeURIComponent(p.split('/git/ref/heads/')[1])}`) ? Response.json({ object: { sha: 'abc' } }) : Response.json({}, { status: 404 });
    if (p.includes('/git/trees/')) return Response.json({ tree: ['README.md', 'a.txt', 'b.txt', 'c.txt', 'd.txt'].map((path) => ({ path, type: 'blob', size: 10 })) });
    if (p.startsWith('/search')) return Response.json({ items: [{ path: 'a.txt' }] });
    if (p.endsWith('/pulls')) { const h = via.searchParams.get('head'); return Response.json(h ? pr.filter((x) => `gianpaolobol:${x.head}` === h) : []); }
    if (p.endsWith('/contents/abilita')) return Response.json([{ type: 'file', name: 'orto.json', sha: 'a'.repeat(40) }]);
    if (p.endsWith('/abilita/orto.json')) return Response.json({ nome: 'Orto', repo: 'gianpaolobol/orto', ramo: 'main', per: 'proprietario', quando: ['orto'], istruzioni: 'Usa.', minimo: 1, fonti: ['uno', 'due'].map((x) => ({ file: `${x}.md` })) });
    if (p.endsWith('/commits/main')) return new Response('c'.repeat(40)); if (p.endsWith('/commits')) return Response.json([{ sha: 'abc' }]);
    if (p.endsWith('.md')) return new Response('# Salvia\nFiori viola');
    return Response.json({ sha: 'f1', encoding: 'base64', content: b64('uno\nperché\ntre\n') });
  }
  if (p === '/api/whoami-v2') return Response.json({ name: 'io', id: 'x', isPro: false, canPay: false });
  if (p.endsWith('/runtime')) return Response.json({ stage: 'RUNNING', hardware: { current: 'zero-a10g', requested: 'zero-a10g' } });
  if (p === '/api/spaces/io/officina') return Response.json({ id: 'io/officina', private: true, host: 'https://io-officina.hf.space' });
  if (p.includes('/run/')) return Response.json({ result: { image: 'iVBORw0KGgo'.padEnd(1_200, 'A') }, success: true });
  if (p.includes('/audio/')) return Response.json({ text: 'Buongiorno a tutti quanti', duration: 40, segments: [] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  return Response.json({ choices: [{ message: { content: 'Ti consiglio di scrivere poche righe cortesi, con un ringraziamento sincero e un saluto.' }, finish_reason: 'stop' }] });
}
/** Una modifica porta il messaggio salvato da cui nasce: qui uno per giro. */
const manda = async (via: string, corpo: object, metodo = 'POST') => (await rotta(via))[metodo](new Request('http://app/', { method: metodo, headers: { authorization: 'Bearer t' }, body: metodo === 'GET' ? undefined : JSON.stringify(via === 'modifica' ? { approvazione: 100 + giro, ...corpo } : corpo) })) as Response;
const programma = async () => (await rotta('v1/chat/completions')).POST(new Request('http://app/', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: D }] }), headers: { authorization: `Bearer ${chiave}`, 'x-real-ip': 'h' } })) as Promise<Response>;
const chat = () => manda('chat', { messaggi: [{ ruolo: 'user', testo: D }], memoria: false, web: false, riservata: false });
const elimina = async () => { const r = await manda('account', {}, 'DELETE'); return [r.status, (await r.json()).codice ?? 'ok']; };
const MODIFICA = (n = 1) => ['a.txt', 'b.txt'].slice(0, n).map((file) => ({ file, cerca: 'perché', sostituisci: `però ${giro}` })); let giro = 0; beforeEach(() => { giro++; });

describe('I1: un rifiuto che contraddice il passo registrato non è un rifiuto', () => {
  for (const [nome, via, passo] of [['chat', chat, 'inizia_chat'], ['programma', programma, 'apri_chiave']] as const) for (const no of ['limite_giorno', 'limite_minuto', 'non_invitato', 'spento', 'eliminazione', 'rinunciato', 'limite_globale']) it(`${nome}: tutto come nel sì, ma esito «${no}»`, async () => {
    m.dopo = (n, v) => n === passo ? Response.json({ ...v, esito: no }) : null; const r = await via(); await r.text(); expect(r.status).toBe(503); expect(speso()).toBe(0); expect(stato()).toBe('confermata'); expect(invii()).toEqual([]); expect(ordine.at(-1)).toBe('fine_turno');
  });
  it('un sì con campi che non gli appartengono, o un rifiuto che quella funzione non dà, non vale', async () => {
    for (const x of [{ limite: true }, { annullata: true }, { altro: 1 }]) for (const [via, passo] of [[chat, 'inizia_chat'], [programma, 'apri_chiave']] as const) { azzeraFreno(); m.dopo = (n, v) => n === passo ? Response.json({ ...v, ...x }) : null; const r = await via(); await r.text(); expect(r.status, JSON.stringify(x)).toBe(503); }
    m.dopo = (n) => n === 'apri_lavoro' ? Response.json('limite_giorno') : null; expect((await manda('github', {}, 'GET')).status).toBe(503); expect(speso()).toBe(0); expect(stato()).toBe('confermata'); expect(invii()).toEqual([]);
  });
  it('un rifiuto vero, da solo, resta un rifiuto e non costa altre richieste', async () => { m.prima = (n) => n === 'inizia_chat' ? Response.json({ esito: 'limite_giorno' }) : n === 'apri_chiave' ? Response.json({ esito: 'limite_giorno' }) : null; for (const via of [chat, programma]) { ordine = []; expect((await via()).status).toBe(429); expect(ordine).toHaveLength(1); } });
});

describe('I2: persona e chiave sono UUID veri', () => {
  const STRANI = ['-'.repeat(36), 'a'.repeat(36), `${K} `, ` ${K}`, K.replace(/-/g, ''), `{${K}}`, K.slice(0, -1), `${K}0`, 'persona-diversa', '00000000-0000-0000-0000-000000000000', '11111111-1111-9111-8111-111111111111', '11111111-1111-4111-c111-111111111111', 7, [K]];
  for (const campo of ['utente', 'chiave'] as const) for (const v of STRANI) it(`${campo} = ${JSON.stringify(v)}, con l’annullamento già arrivato qui: non parte e non esce nulla`, async () => {
    let libera!: () => void, qui!: () => void; const b = new Promise<void>((r) => { libera = r; }), arrivata = new Promise<void>((r) => { qui = r; }); tieni = (n) => { if (n === 'annulla_chiave') { qui(); return b; } };
    const d = manda('chiavi', { id: K }, 'DELETE'); await arrivata; m.dopo = (n, x) => n === 'apri_chiave' ? Response.json({ ...x, [campo]: v }) : null; const r = await programma(), t = await r.text(); expect(r.status, t).toBe(503); expect(invii()).toEqual([]); m.dopo = () => null; libera(); expect((await (await d).json()).stato).toBe('confermata'); expect(speso()).toBe(0);
  });
  it('maiuscole: è la stessa chiave, da qualunque parte arrivino', async () => {
    for (const [dalTasto, dalDb] of [[K.replace(/1/g, 'a').replace(/^a{8}/, 'abcdefab').toUpperCase(), false], [null, true]] as const) {
      azzeraFerme(); azzeraFreno(); m = new Mondo(m.impronta); const id = 'abcdefab-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; m.k.id = id; ordine = []; let libera!: () => void, qui!: () => void; const b = new Promise<void>((r) => { libera = r; }), arrivata = new Promise<void>((r) => { qui = r; }); tieni = (n) => { if (n === 'annulla_chiave') { qui(); return b; } };
      const d = manda('chiavi', { id: dalTasto ? id.toUpperCase() : id }, 'DELETE'); await arrivata; if (dalDb) m.dopo = (n, x) => n === 'apri_chiave' ? Response.json({ ...x, chiave: x.chiave.toUpperCase() }) : null;
      const r = await programma(); await r.text(); expect(r.status).toBe(401); expect(invii()).toEqual([]); m.dopo = () => null; libera(); expect((await (await d).json()).stato).toBe('confermata');
    }
  });
});

describe('I3: l’eliminazione parte solo per chi l’ha chiesta, e solo se la vuole ancora', () => {
  /** Come la pagina Impostazioni. */
  const via = (a: AbortController) => { let partite = 0; const p = eliminaFinche((fermata) => (app as any).chiama('account', { method: 'DELETE', solo: { utente: A, fermata, partita: () => { partite++; } } }), a.signal, () => {}); return { p, get partite() { return partite; } }; };
  const cancellazioni = () => daApp.filter((x) => x.metodo === 'DELETE');
  for (const giroDopo of [false, true]) for (const [come, f] of [['Annulla', (a: AbortController) => a.abort()], ['entra un’altra persona', () => { sessione.chi = B; }], ['esce', () => { sessione.chi = ''; }]] as const) it(`${come} mentre si aspetta la sessione, ${giroDopo ? 'al secondo tentativo' : 'prima del primo'}: nessuna richiesta parte`, async () => {
    const a = new AbortController(); let libera!: () => void; const sospendi = () => { sessione.sospesa = new Promise((r) => { libera = r; }); };
    if (giroDopo) { m.db.apri_lavoro({ p_utente: A, p_turno: K }); } else sospendi();
    const x = via(a); if (giroDopo) { while (!cancellazioni().length) await aspetta(5); sospendi(); m.passa(0); await aspetta(2_100); } const prima = cancellazioni().length; expect(prima).toBe(giroDopo ? 1 : 0);
    f(a); libera(); expect(await x.p).toBe('fermato'); expect(cancellazioni()).toHaveLength(prima); expect(cancellazioni().every((c) => c.chi === A)).toBe(true); expect(x.partite).toBe(prima); expect(ordine).not.toContain('AUTH');
  }, 10_000);
  it('senza ripensamenti parte, una volta, con la sessione giusta', async () => { const x = via(new AbortController()); expect(await x.p).toBe('eliminato'); expect(cancellazioni()).toEqual([{ via: 'account', metodo: 'DELETE', chi: A }]); expect(x.partite).toBe(1); });
});

describe('I4: un’approvazione, una pull request, qualunque cosa succeda', () => {
  const una = () => { expect(pr).toHaveLength(1); expect(rami.size).toBe(1); expect(Math.max(...turniDaApp)).toBeLessThanOrEqual(10); };
  it('l’app chiama due volte insieme', async () => { const c = MODIFICA(2); await app.preparaModifica(R, c, 100 + giro); const v = await Promise.all([app.inviaModifica(R, 'Prova', c, 100 + giro), app.inviaModifica(R, 'Prova', c, 100 + giro)]); expect(v[0]).toEqual(v[1]); una(); expect(daApp.filter((x) => x.via === 'modifica'), 'un controllo e un invio solo').toHaveLength(2); });
  it('due schede dell’app, senza nulla in comune, insieme e poi ancora', async () => {
    const c = MODIFICA(2); vi.resetModules(); const altra = await import('@/lib/api'); const v = await Promise.all([app.inviaModifica(R, 'Prova', c, 100 + giro), altra.inviaModifica(R, 'Prova', c, 100 + giro)]); expect(v[0]).toEqual(v[1]); vi.resetModules(); expect(await (await import('@/lib/api')).inviaModifica(R, 'Prova', c, 100 + giro)).toEqual(v[0]); una();
  }, 15_000);
  it('risposta persa, poi l’app ha dimenticato tutto o il controllo è scaduto', async () => {
    for (const come of ['dimenticato', 'scaduto', 'ancora valido']) { giro++; pr = []; rami = new Set(); const c = MODIFICA(1); let n = 0; perdi = () => daApp.at(-1)!.via === 'modifica' && ++n === 2; await expect(app.inviaModifica(R, 'Prova', c, 100 + giro)).rejects.toThrow(); perdi = () => false; expect(pr).toHaveLength(1);
      if (come === 'scaduto') m.passa(700_000); let chi: typeof app = app; if (come === 'dimenticato') { vi.resetModules(); chi = await import('@/lib/api'); } expect((await chi.inviaModifica(R, 'Prova', c, 100 + giro)).numero, come).toBe(5); una(); }
  });
  it('GitHub apre la pull request e tace: dopo la scadenza la si ritrova, anche se il ramo è già stato unito e cancellato', async () => {
    for (const cancellato of [false, true]) { giro++; pr = []; rami = new Set(); const c = MODIFICA(1); dopo = (d) => { if (d.startsWith('→POST') && d.endsWith('/pulls')) throw new TypeError('rete'); }; await expect(app.inviaModifica(R, 'Prova', c, 100 + giro)).rejects.toThrow(); dopo = () => null; m.passa(700_000); if (cancellato) rami.clear(); expect((await app.inviaModifica(R, 'Prova', c, 100 + giro)).numero).toBe(5); expect(pr).toHaveLength(1); }
  });
  it('due approvazioni diverse della stessa modifica sono due richieste', async () => { const c = MODIFICA(1); await app.inviaModifica(R, 'Prova', c, 1); await app.inviaModifica(R, 'Prova', c, 2); expect(pr).toHaveLength(2); });
  it('un 422 per un altro motivo non passa per «già partita»', async () => { su = (d) => { if (d.endsWith('/git/refs')) return Response.json({ message: 'Altro' }, { status: 422 }); }; await expect(app.inviaModifica(R, 'Prova', MODIFICA(1), 100 + giro)).rejects.toThrow('non ha creato il ramo'); expect(pr).toEqual([]); expect(Math.max(...turniDaApp)).toBeLessThanOrEqual(10); });
  it('ramo già creato, qualunque sia il testo del 422', async () => { const c = MODIFICA(1); await app.inviaModifica(R, 'Prova', c, 100 + giro); su = (d) => { if (d.endsWith('/git/refs')) return Response.json({ message: 'altre parole' }, { status: 422 }); }; const t = (await (await manda('modifica', { repo: R, modifiche: c })).json()).continua; expect((await (await manda('modifica', { repo: R, titolo: 'Prova', modifiche: c, continua: t })).json()).numero).toBe(5); expect(pr).toHaveLength(1); });
});

/** La prima richiesta dice chi è la repo. Per pubblicare porta anche la versione, nella stessa risposta. */
const SCHEDA = /(repos\/gianpaolobol\/prova|\/graphql)$/, prima = (nome: string) => nome === 'pubblicazione' ? '→POST /graphql' : `→GET /repos/${R}`;
describe('I5 e I8: prima si sa che la repo è di Gian ed è ammessa, poi si chiede altro', () => {
  const LAVORI: Record<string, () => Promise<Response>> = { file: () => manda('github', { repo: R, domanda: 'come funziona il programma principale?' }), storia: () => manda('github', { repo: R, domanda: 'x', parte: 'storia' }), controllo: () => manda('modifica', { repo: R, modifiche: MODIFICA(2) }), pubblicazione: () => manda('cantiere', { azione: 'pubblica', repo: R }) };
  const NO: Record<string, () => void> = { 'di un altro': () => { scheda.owner.login = 'altri'; }, 'senza proprietario': () => { delete scheda.owner; }, 'proprietario vuoto': () => { scheda.owner = {}; }, 'proprietario non testo': () => { scheda.owner = { login: ['gianpaolobol'] }; }, 'senza ID': () => { delete scheda.id; }, 'rinviata': () => { su = (d) => { if (SCHEDA.test(d)) return new Response('{}', { status: 301 }); }; }, 'non trovata': () => { su = (d) => { if (SCHEDA.test(d)) return new Response('{}', { status: 404 }); }; } };
  for (const [nome, via] of Object.entries(LAVORI)) for (const modo of ['tutte', '7']) for (const [come, f] of Object.entries(NO)) it(`${nome}, ammessi=${modo}, ${come}: parte solo la scheda`, async () => { vi.stubEnv('GITHUB_REPO_AMMESSI', modo); f(); const r = await via(); await r.text(); expect(r.status).toBe(403); expect(invii()).toEqual([prima(nome)]); });
  for (const [nome, via] of Object.entries(LAVORI)) it(`${nome}: finché la scheda non è arrivata non parte altro`, async () => { let libera!: () => void; const b = new Promise<void>((r) => { libera = r; }); su = async (d) => { if (SCHEDA.test(d)) await b; }; scheda.private = false; const r = via(); await aspetta(40); expect(invii()).toEqual([prima(nome)]); libera(); await (await r).text(); expect(invii().length).toBeGreaterThan(1); });
  it('controllata e poi passata a un altro, anche con l’ID ammesso: non si legge e non si scrive', async () => {
    for (const modo of ['tutte', '7']) for (const f of [() => { scheda.owner.login = 'altri'; }, () => { delete scheda.owner; }, () => { scheda.id = 8; }]) { vi.stubEnv('GITHUB_REPO_AMMESSI', modo); scheda = { id: 7, private: true, default_branch: 'main', owner: { login: 'gianpaolobol' } }; giro++; const c = { repo: R, titolo: 'Prova', modifiche: MODIFICA(1) }, t = (await (await manda('modifica', c)).json()).continua; ordine = []; f(); const r = await manda('modifica', { ...c, continua: t }); expect([403, 409]).toContain(r.status); expect(invii()).toEqual([`→GET /repos/${R}`]); }
  });
  it('elenco: solo le repo di Gian, anche se un ID di altri è fra gli ammessi', async () => { vi.stubEnv('GITHUB_REPO_AMMESSI', '7,8'); su = (d) => { if (d.endsWith('/user/repos')) return Response.json([{ id: 7, full_name: R, owner: { login: 'gianpaolobol' } }, { id: 8, full_name: 'altri/x', owner: { login: 'altri' } }, { id: 7, full_name: 'x/y' }]); }; expect((await (await manda('github', {}, 'GET')).json()).repo.map((x: any) => x.nome)).toEqual([R]); });
  it('un’abilità legge solo le repo di Gian', async () => { su = (d) => { if (d.endsWith('/abilita/orto.json')) return Response.json({ nome: 'Orto', repo: 'altri/orto', quando: ['orto'], istruzioni: 'Usa.', fonti: [{ file: 'uno.md' }] }); }; const r = await (await manda('abilita', {})).json(); expect(r.esito).toBe('errore'); expect(invii().some((x) => x.includes('/altri/'))).toBe(false); });
});

describe('I6: la fine si dice quando non c’è più nulla in viaggio', () => {
  const GUASTI: Record<string, [() => Promise<Response>, string[]]> = {
    'lettura file': [() => manda('github', { repo: R, domanda: 'come funziona il programma principale?' }), ['/git/trees/HEAD', '/search/code', '/contents/README.md', '/contents/a.txt']], storia: [() => manda('github', { repo: R, domanda: 'x', parte: 'storia' }), ['/commits', '/pulls']],
    'controllo di una modifica': [() => manda('modifica', { repo: R, modifiche: MODIFICA(2) }), ['/commits', '/pulls', '/contents/a.txt', '/contents/b.txt']], abilità: [() => manda('abilita', {}), ['/contents/uno.md', '/contents/due.md']],
  };
  for (const [nome, [via, dove]] of Object.entries(GUASTI)) for (const rotto of dove) for (const come of ['rete', '401', '429', 'corpo'] as const) it(`${nome}: ${rotto} fallisce subito (${come}), gli altri sono lenti`, async () => {
    su = async (d) => { if (!dove.some((x) => d.endsWith(x))) return; if (!d.endsWith(rotto)) { await aspetta(25); return; } if (come === 'rete') throw new TypeError('rete'); if (come === 'corpo') return new Response(new ReadableStream({ start(c) { c.error(new TypeError('terminated')); } })); return new Response('{}', { status: Number(come) }); }; corpoLento = (d) => (dove.some((x) => d.endsWith(x)) && !d.endsWith(rotto) ? aspetta(15) as Promise<void> : undefined);
    const r = await via(); await r.text(); expect(resti).toEqual([0]); expect(stato()).toBe('confermata');
  });
  it('scrittura: ramo o rilettura che falliscono', async () => { for (const rotto of ['/git/refs', '/contents/a.txt', '/contents/b.txt']) { su = () => null; giro++; const c = { repo: R, titolo: 'Prova', modifiche: MODIFICA(2) }, t = (await (await manda('modifica', c)).json()).continua; resti = []; su = async (d) => { if (d.endsWith(rotto)) throw new TypeError('rete'); if (/refs$|\.txt$/.test(d)) await aspetta(25); }; const r = await manda('modifica', { ...c, continua: t }); await r.text(); expect(r.status, rotto).toBe(502); expect(resti, rotto).toEqual([0]); } });
  const foto3d = async () => JSON.parse((await import('node:fs')).readFileSync('tests/dati/foto.json', 'utf8')).pulita as string;
  const ALTRE: Record<string, () => Promise<Response>> = { chat, 'chat con il web': () => manda('chat', { messaggi: [{ ruolo: 'user', testo: 'Cerca sul web gli orari del museo di Bologna' }], memoria: true, web: true, riservata: false }), 'chat con una banca dati': () => manda('chat', { messaggi: [{ ruolo: 'user', testo: 'Trova un audiolibro di Pinocchio' }], memoria: false, web: true, riservata: false }), programma, immagine: () => manda('immagine', { descrizione: 'un gatto sul tetto', forma: 'quadrata', seme: 1 }), collaudo: () => manda('diagnosi', { modello: MODELLI.find((x) => x.fornitore === 'groq')!.id }), 'elenco repo': () => manda('github', {}, 'GET'), pubblicazione: () => { scheda.private = false; return manda('cantiere', { azione: 'pubblica', repo: R }); }, 'nuova repo': () => manda('cantiere', { azione: 'crea', nome: 'nuova' }), 'modello 3D': async () => manda('scultura', { azione: 'avvia', codice: 'a'.repeat(32), foto: await foto3d(), altezza_mm: 50, dettaglio: 'bozza', seme: 1 }),
    dettatura: async () => (await rotta('trascrivi')).POST(new Request('http://app/api/trascrivi', { method: 'POST', headers: { authorization: 'Bearer t', 'content-type': 'audio/webm' }, body: new Uint8Array(2_000) })) };
  for (const [nome, via] of Object.entries(ALTRE)) for (const cod of [200, 400, 429, 500]) it(`${nome}: le risposte ${cod} hanno un corpo lento`, async () => {
    corpoLento = () => aspetta(15) as Promise<void>; if (cod !== 200) su = () => new Response('{"error":{"message":"no"}}', { status: cod }); const r = await via(); await r.text(); expect(invii().length, 'la prova deve arrivare a spedire').toBeGreaterThan(0); expect(resti.length).toBeGreaterThan(0); expect(new Set(resti)).toEqual(new Set([0]));
  });
  it('verifica del motore 3D', async () => {
    const { pulita } = JSON.parse((await import('node:fs')).readFileSync('tests/dati/foto.json', 'utf8')); for (const rotto of ['/whoami-v2', '/runtime', '/spaces/io/officina']) { resti = []; su = async (d) => { if (d.endsWith(rotto)) throw new TypeError('rete'); await aspetta(25); }; const r = await manda('scultura', { azione: 'avvia', codice: 'a'.repeat(32), foto: pulita, altezza_mm: 50, dettaglio: 'bozza', seme: 1 }); await r.text(); expect(r.status, rotto).toBe(502); expect(resti, rotto).toEqual([0]); }
  });
});

describe('I7: senza turno non si comincia', () => {
  const manca = (n: string) => Response.json({ code: 'PGRST202', message: n }, { status: 404 });
  const VIE: Record<string, [() => Promise<Response>, string]> = { 'elenco repo': [() => manda('github', {}, 'GET'), 'apri_lavoro'], lettura: [() => manda('github', { repo: R, domanda: 'x' }), 'apri_lavoro'], modifica: [() => manda('modifica', { repo: R, modifiche: MODIFICA(1) }), 'apri_lavoro'], abilità: [() => manda('abilita', {}), 'apri_lavoro'], inviti: [() => manda('inviti', {}, 'GET'), 'apri_lavoro'], chat: [chat, 'inizia_chat'], immagine: [() => manda('immagine', { descrizione: 'un gatto sul tetto', forma: 'quadrata', seme: 1 }), 'prenota_uso'], programma: [programma, 'apri_chiave'] };
  for (const [nome, [via, passo]] of Object.entries(VIE)) it(`${nome}: solo ${passo} risponde 404, l’account è stato eliminato fra accesso e apertura`, async () => {
    m.prima = (n) => n === passo ? manca(n) : null; const f = globalThis.fetch; let fatto = false; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { const r = await f(u, i); if (u.endsWith('/auth/v1/user') && !fatto) { fatto = true; expect(await elimina()).toEqual([200, 'ok']); } return r; });
    const r = await via(), t = await r.text(); expect(r.status, t).toBe(503); expect(invii()).toEqual([]); expect(ordine.filter((x) => x === passo)).toHaveLength(1);
  });
});

const barriera = () => { let libera!: () => void, qui!: () => void; const b = new Promise<void>((r) => { libera = r; }), arrivata = new Promise<void>((r) => { qui = r; }); return { libera, arrivata, passa: () => { qui(); return b; } }; };

describe('J1: una risposta scambiata non è un sì, anche se gli UUID sono veri', () => {
  for (const campo of ['testo', 'tipo', 'id', 'consenso', 'ordine']) it('K3 ferma la risposta se cambia ' + campo, async () => {
    m.ricordi = [{ id: 1, tipo: 'fatto', testo: 'Caffè | "blu" 🌊' }, { id: 2, tipo: 'regola', testo: 'Breve' }];
    m.dopo = (nome, v) => {
      if (nome !== 'apri_chiave') return null;
      if (campo === 'consenso') v.consenso = {};
      else if (campo === 'ordine') v.ricordi.reverse();
      else v.ricordi[0][campo] = { testo: 'altro', tipo: 'regola', id: 3 }[campo];
      return Response.json(v);
    };
    const r = await programma();
    expect(r.status).toBe(503);
    expect(invii()).toEqual([]);
    expect(speso()).toBe(0);
  });
  const ALTRO: Record<string, unknown> = { utente: B, chiave: '22222222-2222-4222-8222-222222222222', web: false, ricordi: [], prova: 'a'.repeat(64) };
  for (const [quando, passo, via] of [['la chiave si sta annullando', 'annulla_chiave', () => manda('chiavi', { id: K }, 'DELETE')], ['l’account si sta eliminando', 'prepara_eliminazione', () => manda('account', {}, 'DELETE')]] as const) for (const campo of Object.keys(ALTRO)) it(`${quando}, e nella risposta cambia solo «${campo}»`, async () => {
    const x = barriera(); tieni = (n) => { if (n === passo) return x.passa(); }; const d = via(); await x.arrivata; m.dopo = (n, v) => n === 'apri_chiave' ? Response.json({ ...v, [campo]: ALTRO[campo] }) : null; ordine = [];
    const r = await programma(), t = await r.text(); expect(r.status, t).toBe(503); expect(invii()).toEqual([]); expect(t).not.toContain('cortesi'); expect(ordine).toEqual(['apri_chiave', 'fine_turno']); expect(speso()).toBe(0); expect(stato()).toBe('confermata'); m.dopo = () => null; x.libera(); expect((await d).status).toBe(200);
  });
  it('la risposta intera di un’altra domanda, valida per la stessa chiave: non vale per questa', async () => {
    let vecchia: any = null; m.dopo = (n, v) => { if (n !== 'apri_chiave') return null; if (!vecchia) { vecchia = v; return null; } return Response.json(vecchia); }; expect((await programma()).status).toBe(200); azzeraFreno(); ordine = []; const r = await programma(); await r.text(); expect(r.status).toBe(503); expect(invii()).toEqual([]);
  });
  it('risposta giusta: con l’annullamento in viaggio si ferma, senza passa', async () => {
    const x = barriera(); tieni = (n) => { if (n === 'annulla_chiave') return x.passa(); }; expect((await (await programma()).text())).toContain('cortesi'); azzeraFreno(); const d = manda('chiavi', { id: K }, 'DELETE'); await x.arrivata; ordine = []; expect((await programma()).status).toBe(401); expect(invii()).toEqual([]); x.libera(); await d;
  });
});

describe('J2 e J3: l’approvazione è il messaggio salvato, legata per sempre a una repo sola', () => {
  const N = 41, C = () => MODIFICA(2), nuova = async () => { vi.resetModules(); return (await import('@/lib/api')) as typeof app; }, GET = `→GET /repos/${R}`;
  /** La seconda risposta di `modifica` è quella della scrittura. */
  const perdiScrittura = () => { let n = 0; perdi = () => daApp.at(-1)!.via === 'modifica' && ++n === 2; };
  it('risposta persa, app riaperta: stesso messaggio, stessa pull request; un messaggio nuovo è una proposta nuova', async () => {
    const c = C(); perdiScrittura(); await expect(app.inviaModifica(R, 'Prova', c, N)).rejects.toThrow(); perdi = () => false; expect((await (await nuova()).inviaModifica(R, 'Prova', c, N)).numero).toBe(5); expect(pr).toHaveLength(1); expect(rami.size).toBe(1); expect((await app.inviaModifica(R, 'Prova', c, N + 1)).numero).toBe(6); expect(Math.max(...turniDaApp)).toBeLessThanOrEqual(10);
  });
  for (const come of ['subito', 'dopo la scadenza', 'app riaperta']) for (const persa of ['dopo la scrittura', 'prima della scrittura']) it(`${come}: un’altra repo di Gian con lo stesso nome non riceve nulla (risposta persa ${persa})`, async () => {
    const c = C(); if (persa === 'dopo la scrittura') perdiScrittura(); else su = (d) => { if (d.endsWith('/git/refs')) throw new TypeError('rete'); }; await expect(app.inviaModifica(R, 'Prova', c, N)).rejects.toThrow(); perdi = () => false; su = () => null; const prima = pr.length;
    scheda = { ...scheda, id: 8 }; if (come === 'dopo la scadenza') m.passa(700_000); const chi = come === 'app riaperta' ? await nuova() : app; ordine = []; await expect(chi.inviaModifica(R, 'Prova', c, N)).rejects.toThrow('altra repo con lo stesso nome'); expect(invii()).toEqual([GET]); expect(pr).toHaveLength(prima);
    // Tornata quella di prima, l'approvazione vale ancora, sullo stesso ramo.
    scheda = { ...scheda, id: 7 }; ordine = []; expect((await chi.inviaModifica(R, 'Prova', c, N)).numero).toBe(5); expect(pr).toHaveLength(1); expect(rami.size).toBe(1);
  });
  it('cambia l’elenco delle repo ammesse: né quella di prima né quella nuova', async () => {
    const c = C(); await app.preparaModifica(R, c, N); vi.stubEnv('GITHUB_REPO_AMMESSI', '8'); ordine = []; await expect((await nuova()).inviaModifica(R, 'Prova', c, N)).rejects.toThrow('non è fra quelle'); scheda = { ...scheda, id: 8 }; await expect((await nuova()).inviaModifica(R, 'Prova', c, N)).rejects.toThrow('altra repo'); expect(new Set(invii())).toEqual(new Set([GET])); expect(pr).toEqual([]);
  });
  it('la repo cambia fra la lettura che ha fatto nascere la proposta e il primo controllo', async () => { const { id } = await app.leggiGithub(R, 'come funziona?'); expect(id).toBe(7); scheda = { ...scheda, id: 8 }; ordine = []; await expect(app.inviaModifica(R, 'Prova', C(), N, id)).rejects.toThrow('altra repo'); expect(invii()).toEqual([GET]); });
  it('il commit di partenza resta quello del primo controllo, anche per due schede insieme', async () => {
    let n = 0; const partenze: string[] = []; su = (d, i) => { if (d.endsWith('/commits')) return Response.json([{ sha: `c${++n}` }]); if (d.endsWith('/git/refs')) partenze.push(JSON.parse(String(i.body)).sha); }; const c = C(), altra = await nuova();
    await Promise.all([app.preparaModifica(R, c, N), altra.preparaModifica(R, c, N)]); expect(n).toBe(2); await Promise.all([app.inviaModifica(R, 'Prova', c, N), altra.inviaModifica(R, 'Prova', c, N)]); expect(pr).toHaveLength(1); expect(new Set(partenze).size).toBe(1); await (await nuova()).preparaModifica(R, c, N); expect(n).toBe(2);
  }, 15_000);
  it('K4: se il proprietario diventa ospite fra le due tappe non scrive', async () => {
    const corpo = { repo: R, modifiche: C(), approvazione: N, titolo: 'Prova' };
    const { continua } = await (await manda('modifica', corpo)).json();
    expect(continua).toBeTruthy();
    m.db.persone.get(A).proprietario = false;
    ordine = [];
    expect((await manda('modifica', { ...corpo, continua })).status).toBe(403);
    expect(invii()).toEqual([]);
    expect(rami.size).toBe(0);
  });
  it('K4: una cancellazione dopo il controllo impedisce la scrittura anche con tappa valida', async () => {
    m.db.messaggi = new Map([[N, A]]);
    const corpo = { repo: R, modifiche: C(), approvazione: N, titolo: 'Prova' };
    const prima = await manda('modifica', corpo);
    const { continua } = await prima.json();
    expect(continua).toBeTruthy();
    m.db.messaggi.delete(N);
    ordine = [];
    const ultima = await manda('modifica', { ...corpo, continua });
    expect(ultima.status).toBe(409);
    expect(invii()).toEqual([]);
    expect(rami.size).toBe(0);
  });
  it('messaggio cancellato, di un’altra persona o con altre modifiche; numero mancante o strano: GitHub non sa nulla', async () => {
    m.db.messaggi = new Map([[N, A], [N + 1, B]]); await app.preparaModifica(R, C(), N); ordine = []; for (const id of [N + 1, N + 2]) await expect(app.inviaModifica(R, 'Prova', C(), id)).rejects.toThrow('non è più nella tua cronologia'); await expect(app.inviaModifica(R, 'Prova', MODIFICA(1), N)).rejects.toThrow('non è quella'); await expect(app.inviaModifica('gianpaolobol/altra', 'Prova', C(), N)).rejects.toThrow('non è quella');
    for (const approvazione of [undefined, null, 0, -1, 1.5, '41', 'x', 2 ** 60]) expect((await manda('modifica', { repo: R, modifiche: C(), approvazione })).status, String(approvazione)).toBe(400); expect(invii()).toEqual([]);
  });
  it('il database non risponde, o risponde in modo strano: non si scrive', async () => {
    for (const x of [{}, null, 'legata', { esito: 'legata' }, { esito: 'legata', dati: {} }, { esito: 'legata', dati: { id: 7 } }, { esito: 'nuova', dati: {} }, 500, 404]) { app.dimenticaRepo(); azzeraFreno(); m.dopo = (n) => n === 'approvazione_di' ? typeof x === 'number' ? Response.json({}, { status: x }) : Response.json(x) : null; await expect((await nuova()).inviaModifica(R, 'Prova', C(), N), JSON.stringify(x)).rejects.toThrow(); }
    expect(scritture()).toEqual([]); expect(invii().every((x) => x === GET)).toBe(true); expect(stato()).toBe('confermata');
  });
});

describe('J4: il corpo di ogni risposta del database, anche di errore, arriva prima della fine', () => {
  const lenta = (cod: number, x: ReturnType<typeof barriera>, testo = '{"message":"no"}') => new Response(new ReadableStream({ async pull(c) { await x.passa(); c.enqueue(new TextEncoder().encode(testo)); c.close(); } }, { highWaterMark: 0 }), { status: cod }), chiusure = () => ordine.filter((x) => x === 'chiudi_api' || x === 'fine_turno');
  const VIE: [string, string, () => Promise<Response>][] = [['programma', 'prenota_modello_chiave', programma], ['programma', 'apri_chiave', programma], ['chat', 'prenota_modello', chat], ['chat', 'inizia_chat', chat], ['controllo di una modifica', 'approvazione_di', () => manda('modifica', { repo: R, modifiche: MODIFICA(1) })], ['abilità', 'prossima_abilita', () => manda('abilita', {})]];
  for (const [nome, passo, via] of VIE) for (const cod of [400, 503]) it(`${nome}: ${passo} risponde ${cod} e il corpo tarda`, async () => {
    const x = barriera(); let una = true; m.prima = (n) => n === passo && una ? (una = false, lenta(cod, x)) : null; if (passo === 'prossima_abilita') { const f = globalThis.fetch; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { if (u.endsWith(passo)) { ordine.push(passo); return lenta(cod, x); } return f(u, i); }); }
    const r = via(); await x.arrivata; await aspetta(30); expect(chiusure()).toEqual([]); x.libera(); await (await r).text(); expect(chiusure().length).toBeGreaterThan(0); expect(ordine.length).toBeLessThanOrEqual(10); expect(stato()).toBe('confermata');
  });
  for (const cod of [200, 500]) it(`ricordi e inviti: risposta ${cod} con il corpo che tarda`, async () => {
    for (const via of [() => manda('chat', { messaggi: [{ ruolo: 'user', testo: D }], memoria: true, web: false, riservata: false }), () => manda('inviti', {}, 'GET')]) { const x = barriera(); archivio = () => lenta(cod, x, '[]'); ordine = []; const r = via(); await x.arrivata; await aspetta(30); expect(chiusure()).toEqual([]); x.libera(); await (await r).text(); expect(chiusure()).toEqual(['fine_turno']); expect(stato()).toBe('confermata'); }
  });
  it('un corpo che non arriva mai si annulla davvero allo scadere, poi si chiude; uno troppo grande si annulla subito', async () => {
    const vero = AbortSignal.timeout; vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => vero.call(AbortSignal, ms === 8_000 ? 60 : ms)); let annullato = 0;
    m.prima = (n) => n === 'prenota_modello_chiave' ? new Response(new ReadableStream({ cancel() { expect(chiusure()).toEqual([]); annullato++; } }), { status: 503 }) : null; const r = await programma(); await r.text(); expect(r.status).toBe(503); expect(annullato).toBe(1); expect(chiusure()).toEqual(['chiudi_api']); expect(stato()).toBe('confermata');
    const { intera } = await import('@/server/insieme'); let letti = 0; await expect(intera(new Response(new ReadableStream({ pull(c) { letti++; c.enqueue(new Uint8Array(1_000)); }, cancel() { annullato++; } })), null, 5_000)).rejects.toThrow('troppo grande'); expect(annullato).toBe(2); expect(letti).toBeLessThan(10);
    // Nemmeno un annullamento che non risponde tiene fermo tutto.
    const t = performance.now(); await expect(intera(new Response(new ReadableStream({ cancel: () => new Promise(() => {}) })), AbortSignal.abort(new Error('basta')))).rejects.toThrow('basta'); expect(performance.now() - t).toBeLessThan(3_000);
  });
  it('anche di un errore di un’AI o del conto di OpenRouter si legge tutto', async () => { corpoLento = () => aspetta(20) as Promise<void>; vi.stubEnv('OPENROUTER_APIKEY', 'o'); const scelta = () => manda('chat', { messaggi: [{ ruolo: 'user', testo: D }], memoria: false, web: false, riservata: false, modello: MODELLI.find((x) => x.fornitore === 'openrouter')!.id }); for (const via of [programma, scelta]) { azzeraControlli(); azzeraFreno(); m = new Mondo(m.impronta); ordine = []; resti = []; su = () => new Response('{"e":1}', { status: 500 }); await (await via()).text(); expect(invii().some((x) => x.endsWith('/key'))).toBe(true); expect(new Set(resti)).toEqual(new Set([0])); } });
});

/** Undicesima revisione: fra il controllo dell'identità e l'operazione, un nome può passare a un'altra repo. Il collegamento resta spento finché non si lega all'ID. */
describe('K1: GitHub è spento se non lo si accende apposta', () => {
  const LAVORI: Record<string, [string, () => object, string?]> = {
    'elenco delle repo': ['github', () => ({}), 'GET'], riassunto: ['github', () => ({ repo: '*', domanda: 'x' })], file: ['github', () => ({ repo: R, domanda: 'come funziona?' })], storia: ['github', () => ({ repo: R, domanda: 'x', parte: 'storia' })],
    'controllo di una modifica': ['modifica', () => ({ repo: R, modifiche: MODIFICA(2) })], 'nuova repo': ['cantiere', () => ({ azione: 'crea', nome: 'nuova' })], pubblicazione: ['cantiere', () => ({ azione: 'pubblica', repo: R })], 'stato di una pubblicazione': ['cantiere', () => ({ azione: 'stato', segno: '0123abcd' })],
  };
  const SPENTI = [undefined, '', 'spento', 'true', '1', 'Acceso', 'acceso?', 'non acceso'];
  const spegni = (v?: string) => vi.stubEnv('GITHUB_CONNETTORE', v as string), soloAccesso = () => ordine.filter((x) => x !== 'ricordi');
  for (const v of SPENTI) for (const [nome, [via, corpo, metodo]] of Object.entries(LAVORI)) it(`${nome}, con le chiavi presenti e l’interruttore ${JSON.stringify(v)}: né GitHub né database`, async () => {
    spegni(v); const r = await manda(via, corpo(), metodo), t = await r.json(); expect(r.status).toBe(503); expect(t.codice).toBe('github_spento'); expect(soloAccesso()).toEqual([]); expect(m.db.stato(A, null)).toBe('confermata');
  });
  it('un controllo riuscito quando era acceso non scrive più dopo lo spegnimento', async () => {
    const c = { repo: R, titolo: 'Prova', modifiche: MODIFICA(2) }, t = (await (await manda('modifica', c)).json()).continua; expect(t).toBeTruthy(); spegni(); ordine = []; const r = await manda('modifica', { ...c, continua: t }); expect(r.status).toBe(503); expect(ordine).toEqual([]); expect(pr).toEqual([]); expect(rami.size).toBe(0);
  });
  it('spento a metà di una scrittura: nessun invio nuovo', async () => {
    const c = { repo: R, titolo: 'Prova', modifiche: MODIFICA(2) }, t = (await (await manda('modifica', c)).json()).continua; ordine = []; resti = []; dopo = (d) => { if (d.endsWith(R)) spegni(); }; const r = await manda('modifica', { ...c, continua: t }); await r.text(); expect(r.ok).toBe(false); expect(invii()).toEqual([`→GET /repos/${R}`]); expect(resti).toEqual([0]);
  });
  it('abilità: non si aggiornano, nemmeno con una tappa già pronta; quelle lette prima restano', async () => {
    spegni(); expect(await (await manda('abilita', {})).json()).toEqual({ restano: 0 }); expect(await (await manda('abilita', { forza: 'orto' })).json()).toEqual({ restano: 0 }); expect(await (await manda('abilita', { continua: 'x' })).json()).toEqual({ restano: 0 }); expect(ordine).toEqual([]);
    const { prendi } = await import('@/server/abilita'); await expect(prendi('gianpaolobol/registro-delle-idee/contents/abilita', 'json')).rejects.toThrow('spento'); expect(ordine).toEqual([]);
  });
  it('l’app non mostra GitHub, e la chat risponde come sempre', async () => {
    const legge = async () => (await (await manda('account', {}, 'GET')).json()).github; expect(await legge()).toBe(true); spegni(); expect(await legge()).toBe(false); ordine = []; const r = await chat(); expect(r.status).toBe(200); await r.text(); expect(invii().some((x) => x.includes('/repos/') || x.includes('/user/repos'))).toBe(false); expect(speso()).toBeGreaterThanOrEqual(0);
  });
  it('sul server GitHub si raggiunge da due punti soli, entrambi dietro l’interruttore', async () => {
    const { readFileSync, readdirSync } = await import('node:fs'), file = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|tsx)$/.test(f) && readFileSync(`src/${f}`, 'utf8').includes('api.github.com')).sort(); expect(file).toEqual(['server/abilita.ts', 'server/github.ts']);
    for (const f of file) { const t = readFileSync(`src/${f}`, 'utf8'), righe = t.split('\n').filter((x) => x.includes('fetch(`${API}')); expect(righe, f).toHaveLength(1); expect(t.slice(t.lastIndexOf('export async function', t.indexOf(righe[0])), t.indexOf(righe[0])), f).toContain('esigiGithub();'); }
  });
  it('acceso: se il nome passa a un’altra repo dopo il controllo, si pubblica solo la versione della repo controllata', async () => {
    for (const quando of ['mai', 'prima', 'dopo']) {
      ordine = []; scheda.private = false; scheda.id = quando === 'prima' ? 8 : 7; let corpo: any; su = (d, i) => { if (d.endsWith('/dispatches')) corpo = JSON.parse(String(i.body)); }; dopo = (d) => { if (quando === 'dopo' && d.endsWith('/graphql')) scheda.id = 8; };
      vi.stubEnv('GITHUB_REPO_AMMESSI', '7'); const r = await manda('cantiere', { azione: 'pubblica', repo: R }); await r.text();
      if (quando === 'prima') { expect(r.status).toBe(403); expect(corpo).toBeUndefined(); continue; }
      expect(r.status).toBe(200); expect(corpo.inputs.commit).toBe('7'.repeat(40)); expect(invii()).toEqual(['→POST /graphql', '→POST /repos/gianpaolobol/gian-ai/actions/workflows/pubblica-app.yml/dispatches']);
    }
  });
  it('il workflow prende solo il commit chiesto, e il codice pubblicato è quello', async () => {
    const { readFileSync } = await import('node:fs'), w = readFileSync('.github/workflows/pubblica-app.yml', 'utf8');
    expect(w).toContain('fetch -q --depth 1 "https://github.com/$REPO.git" "$COMMIT"'); expect(w).toContain('checkout -q FETCH_HEAD'); expect(w).toContain('"$COMMIT" =~ ^[0-9a-f]{40}$');
  });
});
