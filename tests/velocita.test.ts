// @vitest-environment node
/**
 * Quanto aspetta la persona per leggere una repo, approvare una modifica e aggiornare le abilità: codice vero dell'app e del server, rete finta con
 * tempi fissi. I tempi sono ipotesi uguali per ogni versione, non misure di GitHub: servono a confrontare. `VELOCITA=1` stampa la tabella.
 * Più le due osservazioni di Dot sulle due tappe: la repo si ricontrolla prima di scrivere, e un'approvazione apre una pull request sola.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import { DbApi } from './aiuti/db-api.mjs';

vi.mock('@/lib/supabase', () => ({ supabase: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } })); vi.mock('expo/fetch', () => ({ fetch: null }));

/** Millesimi: app↔server, database e accesso, GitHub in lettura, ricerca nel codice, GitHub in scrittura. */
const T = { app: 80, db: 50, leggi: 200, cerca: 450, scrivi: 400 }; let SCALA = 10;
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms / SCALA)), R = 'gianpaolobol/prova', b64 = (t: string) => Buffer.from(t).toString('base64');
const MODIFICA = (n = 2) => ['a.txt', 'b.txt'].slice(0, n).map((file) => ({ file, cerca: `perché ${giro}`, sostituisci: 'però' }));
let db: any, giro = 0, chiamate: string[], rami: Set<string>, pr: { head: string; number: number; html_url: string }[], scheda: any, stato: number, dopo: (dove: string) => Promise<Response | void> | Response | void, perdi: (via: string) => boolean, abilita: { id: string; file: number }[], inVolo: number, resti: number[], perRichiesta: number[], contesti: number;
const N = async (via: string) => (await import(`@/app/api/${via}+api`)) as any;
beforeEach(() => {
  SCALA = 10; giro++; chiamate = []; rami = new Set(); pr = []; scheda = { id: 7, private: true, default_branch: 'main', owner: { login: 'gianpaolobol' } }; stato = 200; dopo = () => {}; perdi = () => false; abilita = []; db = new DbApi(); inVolo = 0; resti = []; perRichiesta = []; contesti = 0;
  vi.restoreAllMocks(); for (const x of ['warn', 'info'] as const) vi.spyOn(console, x).mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GITHUB_CONNETTORE: 'acceso', GITHUB_TOKEN_REPO: 'gh', GITHUB_REPO_AMMESSI: 'tutte', GITHUB_TOKEN_ABILITA: 'ab' })) vi.stubEnv(k, v);
  let presi = 0;
  vi.stubGlobal('fetch', async (u: string, i: RequestInit = {}) => {
    const metodo = i.method ?? 'GET';
    if (u.startsWith('/api/')) {
      await pausa(T.app / 2); const via = u.slice(5), prima = chiamate.length; contesti++;
      const r: Response = await (await N(via))[metodo](new Request(`http://app${u}`, { method: metodo, body: i.body as string, headers: { authorization: 'Bearer t' } })), una = contesti === 1, l = r.body!.getReader(); let ritardo = pausa(T.app / 2);
      if (perdi(via)) { while (!(await l.read()).done); throw new TypeError('rete'); }
      // Ogni pezzo arriva quando parte, più il viaggio: così si vede anche chi aspetta la chiusura.
      return new Response(new ReadableStream({ async pull(c) { const { done, value } = await l.read(); await ritardo; ritardo = pausa(T.app / 2); if (done) { if (una) perRichiesta.push(chiamate.length - prima); c.close(); } else c.enqueue(value); } }), { status: r.status });
    }
    const via = new URL(u), p = via.pathname, dove = `${metodo} ${p}`; chiamate.push(dove);
    if (u.startsWith('http://db')) {
      if (p.endsWith('fine_turno')) resti.push(inVolo); await pausa(T.db);
      if (p.endsWith('/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: 'x' });
      if (p.endsWith('apri_lavoro')) return Response.json('ok');
      if (p.endsWith('approvazione_di')) return Response.json(db.chiama('approvazione_di', JSON.parse(String(i.body))).corpo);
      if (p.endsWith('prossima_abilita')) { const a = abilita[presi]; if (!a) return Response.json({}); presi++; return Response.json({ id: a.id, vista: '', voci: 0, restano: abilita.length - presi }); }
      return new Response(null, { status: 204 });
    }
    inVolo++;
    try {
      await pausa(metodo !== 'GET' ? T.scrivi : p.startsWith('/search') ? T.cerca : T.leggi); const altro = await dopo(dove); if (altro) return altro;
      if (p === '/user/repos') return Response.json([{ ...scheda, full_name: R, pushed_at: '' }]);
      if (p === `/repos/${R}`) return Response.json(scheda, { status: stato });
      if (p.endsWith('/git/refs')) { const { ref } = JSON.parse(String(i.body)); if (rami.has(ref)) return Response.json({ message: 'Reference already exists' }, { status: 422 }); rami.add(ref); return Response.json({}, { status: 201 }); }
      if (metodo === 'POST' && p.endsWith('/pulls')) { const { head } = JSON.parse(String(i.body)); const x = { head, number: pr.length + 5, html_url: `https://github.com/${R}/pull/${pr.length + 5}` }; pr.push(x); return Response.json(x, { status: 201 }); }
      if (metodo !== 'GET') return Response.json({}, { status: 201 });
      if (p.includes('/git/ref/')) return Response.json({ object: { sha: 'abc' } });
      if (p.includes('/git/trees/')) return Response.json({ tree: ['README.md', 'a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt'].map((path) => ({ path, type: 'blob', size: 10 })) });
      if (p.startsWith('/search')) return Response.json({ items: [{ path: 'a.txt' }] });
      if (p.endsWith('/pulls')) { const h = via.searchParams.get('head'); return Response.json(h ? pr.filter((x) => `gianpaolobol:${x.head}` === h) : [{ number: 3, title: 'Aperta' }]); }
      if (p.endsWith('/contents/abilita')) return Response.json(abilita.map((a) => ({ type: 'file', name: `${a.id}.json`, sha: 'a'.repeat(40) })));
      const m = /\/abilita\/(\w+)\.json$/.exec(p); if (m) return Response.json({ nome: m[1], repo: `gianpaolobol/${m[1]}`, ramo: 'main', per: 'proprietario', quando: ['orto'], istruzioni: 'Usa.', minimo: 1, fonti: Array.from({ length: abilita.find((a) => a.id === m[1])!.file }, (_, n) => ({ file: `f${n}.md` })) });
      if (p.endsWith('/commits/main')) return new Response('c'.repeat(40)); if (p.endsWith('/commits')) return Response.json([{ sha: 'abc', commit: { message: 'ultimo lavoro', author: { date: '2026-12-01' } } }]);
      if (/f\d\.md$/.test(p)) return new Response('# Salvia\nFiori viola');
      const c = `uno\nperché ${giro}\ntre\n`; return (i.headers as any).accept?.includes('raw') ? new Response(c) : Response.json({ sha: 'f1', encoding: 'base64', content: b64(c) });
    } finally { inVolo--; }
  });
});
const cronometro = async (f: () => Promise<unknown>) => { const t = performance.now(); await f(); return Math.round((performance.now() - t) * SCALA); };
const scritture = () => chiamate.filter((c) => /^(POST|PUT) \/repos/.test(c)), contenuti = () => chiamate.filter((c) => c.includes('/contents/'));

const PERCORSI: Record<string, () => Promise<number>> = {
  // Come fa la schermata: l'elenco delle repo si chiede all'apertura della chat. La versione di partenza lo chiedeva solo con la domanda.
  'prima domanda su una repo': async () => { vi.resetModules(); const a: typeof api = await import('@/lib/api'); if (!process.env.SENZA_ANTICIPO) { a.repoDisponibili().catch(() => {}); await pausa(3_000); } return cronometro(() => a.consultaGithub([{ ruolo: 'user', testo: 'come funziona la repo prova?' }], null)); },
  'leggere una repo': () => cronometro(() => api.leggiGithub(R, 'come funziona il programma principale?')),
  'approvare, 1 file': async () => { const m = MODIFICA(1); (api as any).preparaModifica?.(R, m, 100 + giro); await pausa(3_000); return cronometro(() => api.inviaModifica(R, 'Prova', m, 100 + giro)); },
  'approvare, 2 file': async () => { const m = MODIFICA(); (api as any).preparaModifica?.(R, m, 100 + giro); await pausa(3_000); return cronometro(() => api.inviaModifica(R, 'Prova', m, 100 + giro)); },
  'approvare subito, senza leggere': async () => { const m = MODIFICA(1); (api as any).preparaModifica?.(R, m, 100 + giro); return cronometro(() => api.inviaModifica(R, 'Prova', m, 100 + giro)); },
  '4 abilità cambiate': () => { abilita = [{ id: 'uno', file: 4 }, { id: 'due', file: 2 }, { id: 'tre', file: 4 }, { id: 'quattro', file: 1 }]; return cronometro(() => api.aggiornaAbilita(true)); },
};
it.skipIf(!process.env.VELOCITA)('tabella', async () => { for (const [nome, f] of Object.entries(PERCORSI)) { const v = []; for (let i = 0; i < 5; i++) { giro++; chiamate = []; rami.clear(); pr = []; vi.stubGlobal('x', i); v.push(await f()); if (nome.startsWith('4')) break; } process.stderr.write(`${nome.padEnd(34)} ${v.sort((a, b) => a - b)[Math.floor(v.length / 2)]} ms\n`); } }, 60_000);

/**
 * Quante attese una dietro l'altra, in ordine: se qualcuno rimette in fila ciò che oggi va insieme, qui si vede. Le soglie sono i tempi della versione di partenza.
 * Unica eccezione dichiarata, dal 28/12/2026: `leggere una repo` aveva 1.040. API40I-8 impone di sapere che la repo è ammessa prima di chiedere altro, e il turno
 * costa un passaggio nel database (50 ms) che la versione di partenza non faceva: la soglia è 1.040 + 50. Il tempo si recupera sulla prima domanda, con l'elenco già pronto.
 */
it('più veloce della versione di prima della revisione', async () => {
  const PRIMA = { 'prima domanda su una repo': 1_370, 'leggere una repo': 1_040 + 50, 'approvare, 1 file': 1_998, 'approvare, 2 file': 2_400, '4 abilità cambiate': 4_650 };
  // Tempi più lunghi: così la lentezza della macchina pesa poco.
  SCALA = 2; for (const [nome, ms] of Object.entries(PRIMA)) { const v: number[] = []; for (let i = 0; i < 2; i++) { giro++; chiamate = []; rami.clear(); pr = []; v.push(await PERCORSI[nome]()); if (nome.startsWith('4')) break; } expect(Math.min(...v), nome).toBeLessThan(ms); }
}, 30_000);

describe('letture insieme', () => {
  it('file e storia arrivano entrambi, ognuno entro dieci richieste, e alla fine del turno non resta nulla in viaggio', async () => {
    const r = await api.leggiGithub(R, 'come funziona il programma principale?'); expect(r.file).toHaveLength(4); expect(r.fonti).toContain('ultimo lavoro'); expect(r.fonti).toContain('#3 Aperta'); expect(r.fonti).toContain(`perché ${giro}`); expect(r.fonti.length).toBeLessThanOrEqual(9_000);
    await pausa(1_000); expect(chiamate.filter((c) => c.endsWith('fine_turno'))).toHaveLength(2); expect(chiamate.length).toBeLessThanOrEqual(16);
  });
  it('una sola richiesta alla volta: al massimo dieci', async () => { const { POST } = await N('github'); for (const parte of [undefined, 'storia']) { chiamate = []; await (await POST(new Request('http://app/', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ repo: R, domanda: 'come funziona il programma principale?', parte }) }))).text(); expect(chiamate.length).toBe(parte ? 6 : 10); } });
  it('senza la storia si risponde lo stesso e lo si dice; senza i file no', async () => {
    dopo = (d) => { if (/\/commits$|\/pulls$/.test(d)) return Response.json({}, { status: 500 }); }; expect((await api.leggiGithub(R, 'come funziona?')).fonti).toContain('non disponibili');
    dopo = (d) => { if (d.includes('/git/trees/')) return Response.json({}, { status: 500 }); }; await expect(api.leggiGithub(R, 'come funziona?')).rejects.toThrow('Non trovo');
  });
  it('repo non ammessa, di altri, rinominata: nessun file si apre e nulla esce, anche se la scheda arriva per ultima', async () => {
    const casi: [() => void, string][] = [[() => { scheda.owner.login = 'altri'; }, R], [() => { stato = 301; }, R], [() => { stato = 404; }, R], [() => {}, 'altri/prova']];
    for (const [f, repo] of casi) { chiamate = []; stato = 200; scheda.owner.login = 'gianpaolobol'; f(); dopo = async (d) => { if (d === `GET /repos/${R}`) await pausa(1_500); }; await expect(api.leggiGithub(repo, 'come funziona?')).rejects.toThrow('non è fra quelle'); expect(contenuti()).toEqual([]); await pausa(1_800);
      // Una richiesta sola: quando il server dice di aver finito non ha più nulla in viaggio verso GitHub.
      for (const lenta of [true, false]) { if (!lenta) dopo = () => {}; resti = []; expect((await (await N('github')).POST(new Request('http://app/', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ repo, domanda: 'come funziona?' }) }))).status).toBe(403); expect(resti).toEqual([0]); } }
    expect(chiamate.some((c) => /altri\/prova\/(git|contents)/.test(c))).toBe(false);
  });
  it('con gli ID si aspetta la scheda prima di tutto il resto', async () => { vi.stubEnv('GITHUB_REPO_AMMESSI', '8'); await expect(api.leggiGithub(R, 'come funziona?')).rejects.toThrow('non è fra quelle'); expect(chiamate.filter((c) => c.includes('/repos/') && c !== `GET /repos/${R}`)).toEqual([]); expect(chiamate.some((c) => c.includes('/search'))).toBe(false); });
});

describe('Dot 1: fra il controllo e la scrittura la repo può cambiare', () => {
  const CASI: Record<string, () => void> = { 'altra repo con lo stesso nome': () => { scheda.id = 99; }, 'passata a un altro': () => { scheda.owner = { login: 'altri' }; }, 'rinominata o trasferita, con un rinvio': () => { stato = 301; }, 'sparita': () => { stato = 404; }, 'permesso tolto': () => { vi.stubEnv('GITHUB_REPO_AMMESSI', ''); } };
  for (const [nome, f] of Object.entries(CASI)) it(nome, async () => {
    const m = MODIFICA(); await api.preparaModifica(R, m, 100 + giro); chiamate = []; f(); await expect(api.inviaModifica(R, 'Prova', m, 100 + giro)).rejects.toThrow(/non è fra quelle|è cambiata/); expect(contenuti()).toEqual([]); expect(scritture()).toEqual([]);
  });
  it('GitHub non segue mai un rinvio con la chiave', async () => { const f = globalThis.fetch, modi: unknown[] = []; vi.stubGlobal('fetch', (u: string, i: RequestInit) => { if (u.includes('api.github.com')) modi.push(i.redirect); return f(u, i); }); await api.inviaModifica(R, 'Prova', MODIFICA(), 100 + giro); abilita = [{ id: 'uno', file: 1 }]; await api.aggiornaAbilita(true); expect(modi.length).toBeGreaterThan(8); expect(new Set(modi)).toEqual(new Set(['manual'])); });
});

describe('Dot 2: un’approvazione, una pull request', () => {
  const manda = async (POST: any, m: object[], continua: string, titolo = 'Prova') => { const r = await POST(new Request('http://app/', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ repo: R, titolo, modifiche: m, approvazione: 100 + giro, continua }) })); return [r.status, await r.json()]; };
  it('due invii insieme, a due copie del server: un ramo, una pull request; ripetuta dopo, la stessa', async () => {
    const m = MODIFICA(), t = await api.preparaModifica(R, m, 100 + giro), una = (await N('modifica')).POST; vi.resetModules(); const altra = (await N('modifica')).POST; expect(altra).not.toBe(una);
    const v = await Promise.all([manda(una, m, t), manda(altra, m, t), manda(una, m, t, 'Altro titolo')]); expect(rami.size).toBe(1); expect(pr).toHaveLength(1); expect(v.filter(([s]) => s === 200)).toHaveLength(1); expect(v.filter(([, x]) => x.codice === 'in_corso')).toHaveLength(2);
    const scritte = scritture().filter((c) => !c.endsWith('/git/refs')).length; expect(scritte).toBe(3); chiamate = []; expect(await manda(altra, m, t)).toEqual([200, { numero: 5, url: pr[0].html_url }]); expect(scritture()).toHaveLength(1); expect(pr).toHaveLength(1); expect(chiamate.length).toBeLessThanOrEqual(10);
  });
  it('risposta persa: premendo di nuovo si ritrova la pull request già aperta', async () => {
    const m = MODIFICA(1); await api.preparaModifica(R, m, 100 + giro); perdi = (v) => v === 'modifica'; await expect(api.inviaModifica(R, 'Prova', m, 100 + giro)).rejects.toThrow(); perdi = () => false; expect(await api.inviaModifica(R, 'Prova', m, 100 + giro)).toEqual({ numero: 5, url: pr[0].html_url }); expect(pr).toHaveLength(1); expect(rami.size).toBe(1);
  });
  it('GitHub apre la pull request ma non risponde: ripetendo non se ne apre un’altra', async () => {
    const m = MODIFICA(1); await api.preparaModifica(R, m, 100 + giro); dopo = (d) => { if (d.startsWith('POST') && d.endsWith('/pulls')) { pr.push({ head: [...rami][0].replace('refs/heads/', ''), number: 5, html_url: 'x' }); throw new TypeError('rete'); } }; await expect(api.inviaModifica(R, 'Prova', m, 100 + giro)).rejects.toThrow('a metà'); dopo = () => {}; expect((await api.inviaModifica(R, 'Prova', m, 100 + giro)).numero).toBe(5); expect(pr).toHaveLength(1);
  });
  it('il controllo in anticipo non scrive nulla; scaduto si rifà da solo, una volta', async () => {
    const m = MODIFICA(1); await api.preparaModifica(R, m, 100 + giro); await api.preparaModifica(R, m, 100 + giro); expect(scritture()).toEqual([]); expect(chiamate.filter((c) => c.endsWith('apri_lavoro'))).toHaveLength(1);
    const vero = Date.now(); let salto = 0; vi.spyOn(Date, 'now').mockImplementation(() => vero + salto); const n = MODIFICA(1).map((x) => ({ ...x, sostituisci: 'altro' })); await api.preparaModifica(R, n, 200 + giro); salto = 500_000; const f = globalThis.fetch; let una = true; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { if (una && String(i?.body).includes('continua')) { una = false; salto = 700_000; } return f(u, i); });
    expect((await api.inviaModifica(R, 'Prova', n, 200 + giro)).numero).toBe(5); expect(pr).toHaveLength(1);
  });
});

describe('risposta letta appena completa', () => {
  const pezzi = (...p: (string | number)[]) => new Response(new ReadableStream({ async start(c) { for (const x of p) if (typeof x === 'number') await new Promise((r) => setTimeout(r, x)); else c.enqueue(new TextEncoder().encode(x)); c.close(); } }));
  it('non aspetta la chiusura, non si fida di una parte e legge tutto fino in fondo', async () => {
    const t = performance.now(); expect(await api.leggiSubito(pezzi('{"a":{"b":1}', '}', 400))).toEqual({ a: { b: 1 } }); expect(performance.now() - t).toBeLessThan(200);
    expect(await api.leggiSubito(pezzi('{"a":"}', 20, '","b":[1]', 20, '}'))).toEqual({ a: '}', b: [1] }); expect(await api.leggiSubito(pezzi('{"a":"perch', 5, 'é"}\n'))).toEqual({ a: 'perché' }); await expect(api.leggiSubito(pezzi('{"a":1'))).rejects.toThrow();
    let chiusa = false, interrotta = false; await api.leggiSubito(new Response(new ReadableStream({ pull(c) { if (!chiusa) { c.enqueue(new TextEncoder().encode('{}')); chiusa = true; } else setTimeout(() => c.close(), 20); }, cancel() { interrotta = true; } }))); await new Promise((r) => setTimeout(r, 60)); expect(interrotta).toBe(false);
  });
});
