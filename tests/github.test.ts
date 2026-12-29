import { aTappe, conTurni, turni } from './aiuti/turni';
import { SI } from './aiuti/consenso';
import { beforeEach, expect, it, vi } from 'vitest';
import { GET as elenco, POST as LEGGI } from '@/app/api/github+api';
import { POST as chat } from '@/app/api/chat+api';
import { chiedi, riconosciRepo } from '@/lib/api';
import { MAX_FONTI, completa, finestra, githubAttivo, leggibile, scegliFile, schedaAmmessa, senzaSegreti } from '@/server/github';

vi.mock('@/lib/supabase', () => ({ supabase: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo/fetch', () => ({ fetch }));

let richieste: { url: string; metodo: string }[] = [];
let email = 'io@x.it';
let ai: any[] = [];
const finto = 'ghp_' + 'a'.repeat(36);
beforeEach(() => {
  richieste = []; ai = []; email = 'io@x.it'; turni.n = 0; contate = [];
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', EMAIL_AUTORIZZATE: '', GITHUB_CONNETTORE: 'acceso', GITHUB_TOKEN_REPO: 't', GITHUB_REPO_AMMESSI: '7', GEMINI_API_KEY: 'x', GROQ_API_KEY: 'g', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'gemini'].map((n) => `${n}:${new Date().toISOString().slice(0, 10)}`).join() })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', conTurni(async (url: string, init: RequestInit = {}) => {
    richieste.push({ url, metodo: init.method ?? 'GET' });
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' });
    if (url.endsWith('prenota_uso')) return Response.json('ok'); if (url.endsWith('inizia_chat')) return Response.json({ esito: 'ok', classifica: [], consenso: SI });
    if (url.endsWith('prenota_modello')) { const c = JSON.parse(String(init.body)).p_candidati; ai.push(c); return Response.json(c[0].id); }
    if (url.includes('/chat/completions')) { ai.push(JSON.parse(String(init.body))); return Response.json({ choices: [{ message: { content: 'ok' } }] }); }
    if (url.includes('/user/repos')) return Response.json([{ id: 8, full_name: 'gianpaolobol/altra', owner: { login: 'gianpaolobol' }, private: true, pushed_at: '' }, { id: 7, full_name: 'gianpaolobol/penna-viva', owner: { login: 'gianpaolobol' }, private: true, description: 'Libri', pushed_at: '2026-12-01T00:00:00Z' }]);
    if (url.endsWith('/repos/gianpaolobol/penna-viva')) return Response.json({ id: 7, private: true, default_branch: 'main', owner: { login: 'gianpaolobol' } });
    if (url.endsWith('/repos/gianpaolobol/altra')) return Response.json({ id: 8, private: false, default_branch: 'main', owner: { login: 'gianpaolobol' } });
    if (url.includes('/git/trees/')) return Response.json({ tree: ['README.md', 'STATO.md', '.env', 'src/login.ts', 'src/a.ts', 'package-lock.json'].map((path) => ({ path, type: 'blob', size: 10 })) });
    if (url.includes('/commits')) return Response.json([{ commit: { message: 'primo\nsegue', author: { date: '2026-12-01T00:00:00Z' } } }]);
    if (url.includes('/pulls')) return Response.json([{ number: 7, title: 'Prova' }]);
    if (url.includes('/search/code')) return Response.json({ items: [{ repository: { id: 7 }, path: 'src/a.ts' }] });
    return new Response(`const k = '${finto}';\n` + 'x'.repeat(20_000));
  }));
});
let contate: number[] = [];
/** Come l'app: file e storia. Qui uno dopo l'altra, per contare le richieste di ognuna. */
const leggi = async (corpo: object) => {
  const una = (c: object) => aTappe((x) => LEGGI(req(x)), c, () => richieste.length, (n) => contate.push(n)), f = await una(corpo); if (!f.ok) return f;
  const s = await una({ ...corpo, parte: 'storia' }), v = await f.json(); return Response.json({ ...v, fonti: `${v.fonti}\n\n${(await s.json()).fonti}` });
};
const req = (body?: object) => new Request('http://app/api/x', { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { authorization: 'Bearer t' } });

it('solo il proprietario legge GitHub o usa le fonti', async () => {
  email = 'altro@x.it';
  expect((await elenco(req())).status).toBe(403);
  expect((await leggi({ repo: 'gianpaolobol/a', domanda: 'x' })).status).toBe(403);
  expect((await chat(req({ messaggi: [{ ruolo: 'user', testo: 'x' }], fonti: 'codice' }))).status).toBe(403);
  expect(richieste.some((r) => r.url.includes('github'))).toBe(false);
});

it('la lettura usa solo GET, entro 10 richieste, senza segreti e senza superare lo spazio', async () => {
  const r = await (await leggi({ repo: 'gianpaolobol/penna-viva', domanda: 'come funziona login.ts nella repo?' })).json();
  expect(contate).toHaveLength(2); expect(Math.max(...contate)).toBeLessThanOrEqual(10);
  expect(richieste.every((x) => x.metodo === 'GET')).toBe(true);
  expect(richieste.some(x => x.url.includes('/repositories/7/git/trees/'))).toBe(true);
  expect(richieste.some(x => x.url.includes('/repos/gianpaolobol/penna-viva/'))).toBe(false);
  expect(r.file).toContain('src/login.ts');
  expect(r.fonti).toContain('#7 Prova');
  expect(r.fonti).not.toContain(finto);
  expect(r.fonti).not.toContain('.env');
  expect(r.fonti.length).toBeLessThanOrEqual(MAX_FONTI);
});

it('rifiuta percorsi al posto del nome', async () => {
  for (const repo of ['../user', 'gianpaolobol/..', 'gianpaolobol/a/b', 'gianpaolobol/a?x=1', 'io']) expect((await leggi({ repo, domanda: 'x' })).status).toBe(400);
});

it('con fonti private Gemini è escluso anche per il proprietario', async () => {
  const corpo = { messaggi: [{ ruolo: 'user', testo: 'ciao' }], modello: 'gemini-lite', riservata: false };
  await chat(req(corpo)); expect(ai[0].some((c: any) => c.fornitore === 'gemini')).toBe(true);
  ai = [];
  expect((await chat(req({ ...corpo, fonti: 'codice privato' }))).status).toBe(200);
  expect(ai[0].some((c: any) => c.fornitore === 'gemini')).toBe(false);
  expect(ai[1].messages[1].content).toContain('codice privato');
  // Turni successivi senza fonti: resta esclusa. Se il segnale manca, si chiude.
  for (const riservata of [true, undefined, 'false']) {
    ai = [];
    await chat(req({ ...corpo, riservata }));
    expect(ai[0].some((c: any) => c.fornitore === 'gemini')).toBe(false);
  }
});

it('la conversazione resta riservata dopo riapertura, scollegamento e cambio di AI', async () => {
  const inviati: any[] = [];
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { inviati.push(JSON.parse(String(init.body))); return Response.json({}); });
  const storia = [{ ruolo: 'user' as const, testo: 'a' }, { ruolo: 'assistant' as const, testo: 'MARCATORE', modello: 'GPT-OSS 20B · Groq · GitHub: test' }, ...Array.from({ length: 60 }, () => ({ ruolo: 'user' as const, testo: 'b' }))];
  await chiedi(storia, { modello: 'gemini-lite' });
  await chiedi([{ ruolo: 'user', testo: 'a' }], {});
  expect(inviati.map((x) => x.riservata)).toEqual([true, false]);
});

it('legge solo le repo ammesse, anche se pubbliche; elenco vuoto = nessuna', async () => {
  expect((await (await elenco(req())).json()).repo.map((r: any) => r.nome)).toEqual(['gianpaolobol/penna-viva']);
  richieste = [];
  expect((await leggi({ repo: 'gianpaolobol/altra', domanda: 'x' })).status).toBe(403);
  expect(richieste.some((r) => /trees|contents|search/.test(r.url))).toBe(false);
  vi.stubEnv('GITHUB_REPO_AMMESSI', '');
  expect((await leggi({ repo: 'gianpaolobol/penna-viva', domanda: 'x' })).status).toBe(403);
});

it('«tutte» ammette ogni repo del proprietario, mai quelle di altri', async () => {
  vi.stubEnv('GITHUB_REPO_AMMESSI', 'tutte');
  const scheda = (login: string) => vi.stubGlobal('fetch', async (_: string) => Response.json({ id: 99, private: true, default_branch: 'main', owner: { login } }));
  scheda('gianpaolobol');
  expect(githubAttivo()).toBe(true);
  expect((await schedaAmmessa('gianpaolobol/nuova')).principale).toBe('main');
  scheda('estraneo');
  await expect(schedaAmmessa('estraneo/marcata')).rejects.toThrow('non è fra quelle collegate');
});

it('file riservati e segreti', () => {
  for (const p of ['.env', 'a/.env.local', 'x.pem', 'AuthKey.p8', 'google-services.json', 'node_modules/a.js']) expect(leggibile(p)).toBe(false);
  for (const p of ['.env.example', 'src/key.ts', 'README.md']) expect(leggibile(p)).toBe(true);
  expect(senzaSegreti(`a ${finto} b`)).toBe('a [segreto nascosto] b');
  expect(scegliFile(['README.md', 'b.ts'], 'ciao')).toEqual(['README.md']);
});

it('riconosce la repo nominata', () => {
  const r = ['gianpaolobol/digita', 'gianpaolobol/penna-viva'].map((nome) => ({ nome, privato: true, descrizione: '', aggiornato: '' }));
  expect(riconosciRepo('digita un testo', r)).toBeNull();
  expect(riconosciRepo('a che punto è la repo Penna Viva?', r)).toBe('gianpaolobol/penna-viva');
  expect(riconosciRepo('quali repo ho su GitHub?', r)).toBe('*');
  // Con l'elenco già aperto basta il nome; una domanda qualunque non cambia nulla.
  expect(riconosciRepo('aggiungi una riga al README di Penna Viva', r, true)).toBe('gianpaolobol/penna-viva'); expect(riconosciRepo('aggiungi una riga al README di Penna Viva', r)).toBeNull();
  expect(riconosciRepo('ma era questo l’accordo?', r, true)).toBeNull();
});

it('apre i file brevi di una repo piccola e dichiara quelli non aperti', async () => {
  const f = [{ path: 'README.md', size: 90 }, { path: 'fixtures/sample.txt', size: 300 }, { path: 'grande.md', size: 9_000 }];
  expect(completa(['README.md'], f, 4)).toEqual(['README.md', 'fixtures/sample.txt']);
  expect(completa(['README.md'], f, 1)).toEqual(['README.md']);
  expect(completa(['README.md'], Array.from({ length: 31 }, (_, i) => ({ path: `f${i}`, size: 5 })), 4)).toEqual(['README.md']);
  const r = await (await leggi({ repo: 'gianpaolobol/penna-viva', domanda: 'Quali moduli ha Luminaria?' })).json();
  expect(r.fonti).toMatch(/^File aperti: .*src\/a\.ts/);
  expect(contate).toHaveLength(2); expect(Math.max(...contate)).toBeLessThanOrEqual(10);
});

// Gian, 29/12/2026: con «tutte le repo» aperte due AI gli hanno risposto di non poter scrivere e di non poter vedere le cartelle.
it('con l’elenco aperto chi risponde sa che si può modificare, e come', async () => {
  for (const testo of ['Tu puoi scrivere e leggere su tutte le repo?', 'Ok, ma era questo l\'accordo? Io vorrei che tu scrivessi.']) {
    ai = []; const { fonti } = await (await LEGGI(req({ repo: '*', domanda: testo }))).json();
    expect(fonti).toMatch(/^Elenco delle repo GitHub/); expect(fonti).toContain('penna-viva');
    expect((await chat(req({ messaggi: [{ ruolo: 'user', testo }], fonti }))).status).toBe(200);
    const detto = JSON.stringify(ai.at(-1).messages); expect(detto).toContain('chiedigli in una riga quale repo'); expect(detto).toContain('che lui approva con un tasto'); expect(detto).not.toContain('<<<CERCA');
  }
  ai = []; const { fonti } = await leggi({ repo: 'gianpaolobol/penna-viva', domanda: 'modifica la repo' }).then((r) => r.json());
  await chat(req({ messaggi: [{ ruolo: 'user', testo: 'modifica la repo' }], fonti })); expect(JSON.stringify(ai.at(-1).messages)).toContain('<<<CERCA');
});
const nodo = (id: number, nome: string, di: string, entries: unknown) => ({ databaseId: id, nameWithOwner: `${di}/${nome}`, isPrivate: true, description: null, pushedAt: '2026-12-01T00:00:00Z', owner: { login: di }, object: entries && { entries } });
const conGrafo = (risposta: () => Response) => { const prima = fetch; vi.stubGlobal('fetch', async (u: string, i: RequestInit = {}) => { if (!String(u).endsWith('/graphql')) return prima(u, i); richieste.push({ url: u, metodo: 'GRAPHQL' }); return risposta(); }); };
it('le cartelle di tutte le repo arrivano in una richiesta, solo di quelle ammesse', async () => {
  vi.stubEnv('GITHUB_REPO_AMMESSI', 'tutte');
  const e = [{ name: 'src', type: 'tree' }, { name: 'README.md', type: 'blob' }];
  conGrafo(() => Response.json({ data: { repositoryOwner: { repositories: { nodes: [nodo(7, 'penna-viva', 'gianpaolobol', e), nodo(8, 'altra', 'gianpaolobol', e), nodo(7, 'finta', 'altri', e), null] } } } }));
  const { fonti } = await (await LEGGI(req({ repo: '*', domanda: 'Elenca le repo e le cartelle' }))).json();
  expect(fonti).toContain('gianpaolobol/penna-viva (privato): src'); expect(fonti).toContain('gianpaolobol/altra (privato): src'); expect(fonti).not.toMatch(/finta|README/);
  expect(richieste.filter((r) => r.url.includes('api.github.com'))).toHaveLength(1);
});
it('senza cartelle, o se GitHub non le dà, resta l’elenco', async () => {
  for (const no of [() => new Response('x', { status: 502 }), () => Response.json({ errors: [{}] }), () => new Response('non json'), () => Response.json({ data: { repositoryOwner: null } })]) {
    conGrafo(no); const { fonti } = await (await LEGGI(req({ repo: '*', domanda: 'le cartelle' }))).json(); expect(fonti).toContain('penna-viva'); expect(fonti).not.toContain('con le cartelle');
  }
});
it('molte repo: non si supera lo spazio e si dice quante mancano', async () => {
  vi.stubEnv('GITHUB_REPO_AMMESSI', 'tutte'); const e = Array.from({ length: 12 }, (_, i) => ({ name: `cartella-${i}`, type: 'tree' }));
  conGrafo(() => Response.json({ data: { repositoryOwner: { repositories: { nodes: Array.from({ length: 100 }, (_, i) => nodo(i + 1, `repo-${i}`, 'gianpaolobol', e)) } } } }));
  const { fonti } = await (await LEGGI(req({ repo: '*', domanda: 'cartelle' }))).json(); expect(fonti.length).toBeLessThanOrEqual(MAX_FONTI); expect(fonti).toMatch(/Altre \d+ repo non ci stanno/);
});

it('con l’elenco aperto una parola comune non apre una repo: serve un’intenzione', () => {
  const r = ['test', 'orto', 'orto-nuovo', 'serra'].map((n) => ({ nome: `gianpaolobol/${n}`, privato: true, descrizione: '', aggiornato: '' })), scegli = (t: string) => riconosciRepo(t, r, true)?.split('/')[1] ?? null;
  for (const t of ['facciamo un test senza aprire file', 'non aprire test', 'il test è andato bene', 'apri orto e serra', 'mostra un test', 'mi piace la serra', 'ciao']) expect(scegli(t), t).toBeNull();
  expect(scegli('test')).toBe('test'); expect(scegli('aggiungi una riga al README di test')).toBe('test'); expect(scegli('leggi serra')).toBe('serra'); expect(scegli('guarda orto nuovo')).toBe('orto-nuovo');
});
it('con un elenco ristretto di repo le cartelle non si chiedono nemmeno', async () => {
  vi.stubEnv('GITHUB_REPO_AMMESSI', '1,2'); let grafo = 0; const prima = globalThis.fetch; vi.stubGlobal('fetch', async (u: string, i?: RequestInit) => { if (String(u).endsWith('/graphql')) grafo++; return prima(u, i); });
  await LEGGI(req({ repo: '*', domanda: 'Elenca le cartelle' })); expect(grafo).toBe(0);
});
